/*
 * midi-ios.js — Web MIDI pour TAMBOUR dans l'app iOS (Capacitor 8)
 *
 * Safari et toutes les WebViews iOS n'ont pas Web MIDI. Ce fichier recrée
 * navigator.requestMIDIAccess() par-dessus le module natif
 * @eugabrielsilva/capacitor-midi-device (CoreMIDI), pour que le code MIDI
 * de TAMBOUR (MIDI learn, SMC-Mixer) fonctionne sans modification.
 *
 *  - Dans Chrome / Edge (Web MIDI natif) : ne fait rien.
 *  - Dans l'app iOS : installe le remplaçant.
 *
 * À charger AVANT les scripts de TAMBOUR :
 *   <script src="midi-ios.js"></script>
 *
 * Diagnostic : window.TambourMIDI.log (tableau de messages)
 *
 * Limites connues (dues au module natif) :
 *  - les messages de toutes les entrées ouvertes arrivent mélangés
 *    (le module ne dit pas de quelle entrée vient un message) ;
 *  - le module ne liste que les entrées : les sorties sont supposées
 *    dans le même ordre (cas du SMC-Mixer, qui a une entrée et une sortie) ;
 *  - pas de SysEx.
 */
(function () {
  'use strict';

  var T = (window.TambourMIDI = window.TambourMIDI || {});
  T.log = T.log || [];
  T.version = '1.0';
  function note(msg) {
    T.log.push(new Date().toISOString().slice(11, 19) + ' ' + msg);
    if (T.log.length > 80) T.log.shift();
    if (typeof T.onlog === 'function') { try { T.onlog(msg); } catch (e) {} }
  }

  // Session audio "lecture" : le son n'est pas coupé par le mode silencieux.
  try {
    if (navigator.audioSession && 'type' in navigator.audioSession) {
      navigator.audioSession.type = 'playback';
      note('Session audio : playback');
    }
  } catch (e) {}

  if (typeof navigator.requestMIDIAccess === 'function') {
    T.mode = 'natif';
    note('Web MIDI natif présent, pont inactif');
    return;
  }

  var Cap = window.Capacitor;
  var isNative = !!Cap && (
    (typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform()) ||
    Cap.isNative === true ||
    Cap.platform === 'ios' ||
    (typeof Cap.getPlatform === 'function' && Cap.getPlatform() === 'ios')
  );
  if (!isNative) {
    T.mode = 'aucun';
    note('Ni Web MIDI ni app native : MIDI indisponible');
    return;
  }

  /* ---------- Accès au module natif ---------- */

  function findPluginName() {
    var i, names = [];
    var headers = Cap.PluginHeaders || [];
    for (i = 0; i < headers.length; i++) names.push(headers[i].name);
    if (Cap.Plugins) names = names.concat(Object.keys(Cap.Plugins));
    for (i = 0; i < names.length; i++) {
      if (/midi/i.test(names[i])) return names[i];
    }
    note('Modules natifs vus : ' + (names.join(', ') || '(aucun)'));
    return null;
  }

  function makePlugin(name) {
    var p = Cap.Plugins && Cap.Plugins[name];
    if (p && typeof p.listMIDIDevices === 'function') return p;
    if (typeof Cap.registerPlugin === 'function') return Cap.registerPlugin(name);
    if (typeof Cap.nativePromise === 'function') {
      // Appel direct du pont natif (sans @capacitor/core).
      var call = function (method) {
        return function (opts) { return Cap.nativePromise(name, method, opts || {}); };
      };
      return {
        listMIDIDevices: call('listMIDIDevices'),
        openDevice: call('openDevice'),
        sendMIDIMessage: call('sendMIDIMessage'),
        initConnectionListener: call('initConnectionListener'),
        addListener: function (eventName, fn) {
          var id = Cap.nativeCallback(name, 'addListener', { eventName: eventName }, fn);
          return Promise.resolve({
            remove: function () {
              return Promise.resolve(id).then(function (cid) {
                return Cap.nativePromise(name, 'removeListener', { callbackId: cid, eventName: eventName });
              });
            }
          });
        }
      };
    }
    return null;
  }

  var pluginName = findPluginName();
  var plugin = pluginName ? makePlugin(pluginName) : null;
  T.pluginName = pluginName;
  if (!plugin) {
    T.mode = 'erreur';
    note('Module MIDI natif introuvable');
    navigator.requestMIDIAccess = function () {
      return Promise.reject(new Error('Module MIDI natif introuvable'));
    };
    return;
  }
  T.plugin = plugin;
  T.mode = 'pont';
  note('Module MIDI : ' + pluginName);

  /* ---------- Petit EventTarget ---------- */

  function Emitter() { this._ls = {}; }
  Emitter.prototype.addEventListener = function (type, fn) {
    (this._ls[type] = this._ls[type] || []).push(fn);
    if (type === 'midimessage' && this._wantOpen) this._wantOpen();
  };
  Emitter.prototype.removeEventListener = function (type, fn) {
    var l = this._ls[type]; if (!l) return;
    var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
  };
  Emitter.prototype.dispatchEvent = function (ev) {
    var self = this, l = (this._ls[ev.type] || []).slice();
    ev.target = ev.currentTarget = self;
    var h = self['on' + ev.type];
    if (typeof h === 'function') { try { h.call(self, ev); } catch (e) { console.error(e); } }
    l.forEach(function (fn) { try { fn.call(self, ev); } catch (e) { console.error(e); } });
    return true;
  };
  Emitter.prototype._hasMidiListener = function () {
    return typeof this._onmidi === 'function' || (this._ls.midimessage || []).length > 0;
  };

  /* ---------- Ports ---------- */

  function makeInput(name, index) {
    var port = new Emitter();
    port.id = 'in-' + name;
    port.name = name;
    port.manufacturer = '';
    port.version = '';
    port.type = 'input';
    port.state = 'connected';
    port.connection = 'closed';
    port.index = index;
    port._onmidi = null;
    Object.defineProperty(port, 'onmidimessage', {
      get: function () { return this._onmidi; },
      set: function (fn) { this._onmidi = fn; if (fn) openInput(this); },
      enumerable: true
    });
    port._wantOpen = function () { openInput(port); };
    port.open = function () { return openInput(port).then(function () { return port; }); };
    port.close = function () { port.connection = 'closed'; return Promise.resolve(port); };
    return port;
  }

  function makeOutput(name, index) {
    var port = new Emitter();
    port.id = 'out-' + name;
    port.name = name;
    port.manufacturer = '';
    port.version = '';
    port.type = 'output';
    port.state = 'connected';
    port.connection = 'open';
    port.index = index;
    port.send = function (data, timestamp) {
      var bytes = Array.prototype.slice.call(data, 0);
      var doSend = function () {
        if (port.state !== 'connected') return;
        plugin.sendMIDIMessage({ data: bytes, deviceNumber: port.index })
          .catch(function (e) { note('Erreur envoi ' + port.name + ' : ' + (e && e.message)); });
      };
      var delay = timestamp ? timestamp - performance.now() : 0;
      if (delay > 1) setTimeout(doSend, delay); else doSend();
    };
    port.clear = function () {};
    port.open = function () { return Promise.resolve(port); };
    port.close = function () { return Promise.resolve(port); };
    return port;
  }

  /* ---------- MIDIAccess ---------- */

  var access = new Emitter();
  access.inputs = new Map();
  access.outputs = new Map();
  access.sysexEnabled = false;
  T.access = access;

  var opened = [];       // entrées demandées par l'appli
  var openChain = Promise.resolve();
  var pendingFlush = null;

  // Les sources virtuelles (session réseau…) sont ouvertes en premier :
  // si le module n'écoute qu'une entrée à la fois, c'est l'appareil réel
  // (ex. SMC-Mixer) qui est ouvert en dernier et reste actif.
  function isVirtual(name) { return /network|réseau|session|virtual|iac/i.test(name) ? 1 : 0; }
  function sortOpened() {
    opened.sort(function (a, b) { return isVirtual(b.name) - isVirtual(a.name); });
  }

  // Les demandes d'ouverture faites dans la même boucle (ex.
  // inputs.forEach(i => i.onmidimessage = f)) sont regroupées puis
  // exécutées dans l'ordre trié.
  function openInput(port) {
    if (opened.indexOf(port) < 0) opened.push(port);
    sortOpened();
    if (!pendingFlush) {
      pendingFlush = new Promise(function (resolve) {
        setTimeout(function () { pendingFlush = null; resolve(flushOpen()); }, 0);
      });
    }
    return pendingFlush;
  }

  function flushOpen() {
    opened.forEach(function (p) {
      if (p._nativeOpen) return;
      p._nativeOpen = true;
      openChain = openChain.then(function () {
        if (p.state !== 'connected') return;
        return plugin.openDevice({ deviceNumber: p.index }).then(function () {
          p.connection = 'open';
          note('Entrée ouverte : ' + p.name + ' (#' + p.index + ')');
        });
      }).catch(function (e) {
        p._nativeOpen = false;
        note('Erreur ouverture ' + p.name + ' : ' + (e && e.message));
      });
    });
    return openChain;
  }

  // Après un branchement/débranchement, les numéros changent : on rouvre tout.
  function reopenAll() {
    opened.forEach(function (p) { p._nativeOpen = false; });
    if (opened.length) openInput(opened[0]);
  }

  function syncPorts(names) {
    names = names || [];
    var changed = [];
    var seen = {};
    names.forEach(function (name, i) {
      seen[name] = true;
      var inp = access.inputs.get('in-' + name);
      if (!inp) {
        inp = makeInput(name, i);
        access.inputs.set(inp.id, inp);
        changed.push(inp);
      } else {
        inp.index = i;
        if (inp.state !== 'connected') { inp.state = 'connected'; changed.push(inp); }
      }
      if (T.outputsMirrorInputs !== false) {
        var out = access.outputs.get('out-' + name);
        if (!out) {
          out = makeOutput(name, i);
          access.outputs.set(out.id, out);
          changed.push(out);
        } else {
          out.index = i;
          if (out.state !== 'connected') { out.state = 'connected'; changed.push(out); }
        }
      }
    });
    [access.inputs, access.outputs].forEach(function (map) {
      Array.from(map.values()).forEach(function (p) {
        if (!seen[p.name]) {
          p.state = 'disconnected';
          p.connection = 'closed';
          map.delete(p.id);
          changed.push(p);
        }
      });
    });
    opened = opened.filter(function (p) { return p.state === 'connected'; });
    changed.forEach(function (p) {
      var ev = { type: 'statechange', port: p };
      access.dispatchEvent(ev);
      p.dispatchEvent({ type: 'statechange', port: p });
    });
    return changed.length;
  }

  /* ---------- Messages entrants ---------- */

  var TYPES = {
    noteoff: 0x80, noteon: 0x90, polyaftertouch: 0xa0, controlchange: 0xb0,
    programchange: 0xc0, channelaftertouch: 0xd0, pitchbend: 0xe0
  };

  function toBytes(m) {
    if (!m) return null;
    if (m.data && m.data.length) return Uint8Array.from(m.data);
    var t = TYPES[String(m.type || '').toLowerCase()];
    if (t === undefined) return null;
    var ch = ((m.channel || 1) - 1) & 15;
    var s = t | ch;
    switch (t) {
      case 0x80: case 0x90: return Uint8Array.of(s, m.note & 127, m.velocity & 127);
      case 0xa0: return Uint8Array.of(s, m.note & 127, m.pressure & 127);
      case 0xb0: return Uint8Array.of(s, m.controller & 127, m.value & 127);
      case 0xc0: return Uint8Array.of(s, m.program & 127);
      case 0xd0: return Uint8Array.of(s, m.pressure & 127);
      case 0xe0: { var v = (m.pitchBend | 0) + 8192; return Uint8Array.of(s, v & 127, (v >> 7) & 127); }
    }
    return null;
  }

  // Le module ne dit pas de quelle entrée vient le message : on le remet
  // UNE seule fois, à la dernière entrée ouverte qui a un écouteur.
  function onNativeMessage(m) {
    var bytes = toBytes(m);
    if (!bytes) return;
    T.received = (T.received || 0) + 1;
    var target = null;
    for (var i = opened.length - 1; i >= 0; i--) {
      if (opened[i].state === 'connected' && opened[i]._hasMidiListener()) { target = opened[i]; break; }
    }
    if (!target) return;
    target.dispatchEvent({ type: 'midimessage', data: bytes, timeStamp: performance.now(), receivedTime: performance.now() });
  }

  /* ---------- Démarrage ---------- */

  var ready = null;
  function start() {
    if (ready) return ready;
    ready = Promise.resolve()
      .then(function () { return plugin.addListener('MIDI_MSG_EVENT', onNativeMessage); })
      .then(function () {
        return plugin.addListener('MIDI_CON_EVENT', function (r) {
          note('Changement de connexion');
          if (syncPorts(r && r.value)) reopenAll();
        });
      })
      .then(function () {
        if (typeof plugin.initConnectionListener === 'function') {
          return plugin.initConnectionListener().catch(function (e) {
            note('initConnectionListener : ' + (e && e.message));
          });
        }
      })
      .then(function () { return plugin.listMIDIDevices(); })
      .then(function (r) {
        var names = (r && r.value) || [];
        note('Entrées : ' + (names.join(', ') || '(aucune)'));
        syncPorts(names);
        return access;
      })
      .catch(function (e) {
        note('Erreur démarrage : ' + (e && e.message));
        ready = null;
        throw e;
      });
    return ready;
  }

  T.refresh = function () {
    return plugin.listMIDIDevices().then(function (r) {
      if (syncPorts(r && r.value)) reopenAll();
      return access;
    });
  };
  // Pour forcer l'écoute d'une seule entrée (si le module n'en gère qu'une).
  T.openOnly = function (index) {
    return plugin.openDevice({ deviceNumber: index }).then(function () {
      note('Entrée forcée : #' + index);
    });
  };

  navigator.requestMIDIAccess = function (options) {
    if (options && options.sysex) note('SysEx demandé : non pris en charge');
    return start();
  };

  note('Pont Web MIDI iOS installé');
})();
