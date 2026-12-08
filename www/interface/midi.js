/* TAMBOUR·5 — interface : MIDI (entrées, routage polyphonique, MIDI learn, SMC-Mixer)
 *
 * L'interface ouvre elle-même l'accès MIDI : elle n'appelle pas TB.midi.enable(), pour qu'un message ne soit jamais traité deux fois.
 * Appareils : un même appareil peut avoir plusieurs ports (sous Windows le SMC-Mixer a « SMC-Mixer » et « MIDIIN2 (SMC-Mixer) »).
 *   Ses ports sont réunis en UN appareil (mêmes réglages, mêmes voyants, même page) ; si deux ports envoient le même geste,
 *   seul le premier qui l'a envoyé est écouté (sinon une sourdine serait basculée deux fois). Les voyants partent sur toutes ses sorties
 *   (le SMC ne les accepte que sur la deuxième).
 * Ordre de traitement d'un message :
 *   1. horloge et messages système (0xF8…) : jamais journalisés un par un ; start/stop suivis si l'option est cochée
 *   2. apprentissage en cours : le message est capturé et n'est pas joué
 *   3. affectations apprises (elles passent avant tout le reste ; une affectation apprise sur un SMC ne vaut que pour la page où on l'a apprise)
 *   4. SMC-Mixer (protocole Mackie, mode DAW du boîtier) : la page en cours décide (pages.js)
 *   5. jeu : notes, sustain, pitch bend, molette, panique (vers la piste choisie, ou la piste fixée pour cet appareil)
 *
 * Notes tenues : chaque note jouée est notée avec sa piste (appareil + canal + numéro → piste, note).
 * Le note-off va toujours à la piste qui a reçu le note-on, même si la piste choisie a changé entre-temps.
 * Sustain, pitch bend et molette sont suivis par source ; changer de piste remet l'ancienne piste à zéro et reporte l'état sur la nouvelle.
 * [ENTRÉES VIRTUELLES] un appareil qui ne parle pas MIDI (clavier USB, manette, mouvement d'une manette : entrees.js) passe par
 *   MIDI.inject(données, appareil) : ses messages fabriqués suivent le même chemin qu'un vrai appareil (apprentissage, affectations, jeu).
 *   Ces appareils restent dans la liste quand les ports MIDI sont relus ; non affectés, ils ne jouent que si « JOUER » est coché.
 * Chaque appareil peut recevoir un nom (cfg.nom), affiché partout à la place du nom du port ; les affectations n'en dépendent pas.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const MIDI = (() => {
  'use strict';
  const NOTEMAP = { 35: 0, 36: 0, 41: 1, 43: 1, 45: 1, 47: 1, 48: 1, 50: 1, 37: 2, 38: 2, 39: 2, 40: 2, 42: 3, 44: 3, 46: 3, 49: 3, 51: 3, 52: 4, 53: 5, 54: 6, 55: 7 };
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const M = {
    acc: null, ok: false, status: navigator.requestMIDIAccess ? 'MIDI inactif · touchez ACTIVER' : 'Web MIDI indisponible sur ce navigateur (Safari, iPad, iPhone). Tout reste jouable au doigt.',
    ins: [], outs: [], maps: [], learn: null, tail: null, mon: [], monRev: 0, clock: 0, act: {}, smcSeen: false, navLearn: null, clkSrc: ''
  };
  const owner = new Map();        // 'entrée:canal:note' → { i, n }
  const src = new Map();          // 'entrée:canal' → { sus, susT:Set, pb, mw, pbT:Set, mwT:Set }
  const SMC = { fader: [], vpot: [] };
  for (let n = 0; n < 8; n++) { SMC.fader.push({ type: 'pb', mode: 'abs', min: 0, max: 1, pickup: true }); SMC.vpot.push({ type: 'cc', mode: 'rel1', min: 0, max: 1, acc: 0 }); }

  // ---------- accès aux ports ----------
  async function enable() {
    if (!navigator.requestMIDIAccess) { M.status = 'Web MIDI indisponible sur ce navigateur (Safari, iPad, iPhone). Tout reste jouable au doigt.'; CTRL.emit('midi'); return false; }
    if (M.acc) { bind(); return true; }
    try { M.acc = await navigator.requestMIDIAccess({ sysex: false }); }
    catch (e) { M.status = 'Accès MIDI refusé (' + (e && e.name || e) + ')'; CTRL.emit('midi'); return false; }
    M.acc.onstatechange = () => bind();
    M.ok = true; bind(); return true;
  }
  // ---------- ports et appareils ----------
  // nom de l'appareil sans le numéro de port : « MIDIIN2 (SMC-Mixer) », « SMC-Mixer Port 2 », « SMC-Mixer MIDI 2 », « SMC-Mixer:SMC-Mixer MIDI 1 20:0 » → smc-mixer
  const norm = (n) => String(n || '').replace(/^MIDI(IN|OUT)\d*\s*\(/i, '').replace(/\)$/, '').replace(/\s+\d+:\d+$/, '').replace(/^([^:]+):\s*\1/, '$1')
    .replace(/\s*(port|midi)\s*\d+$/i, '').replace(/\s*(IN|OUT|INPUT|OUTPUT)$/i, '').trim().toLowerCase();
  const clean = (n) => String(n || '').replace(/^MIDI(IN|OUT)\d*\s*\(/i, '').replace(/\)$/, '').trim();
  function keyed(list) {
    const seen = {};
    return list.map((p) => {
      const n = p.name || 'MIDI'; seen[n] = (seen[n] || 0) + 1; const dup = seen[n] > 1 ? ' #' + seen[n] : '';
      return { port: p, key: n + dup, name: n, phys: norm(n) + dup, label: clean(n) + dup };
    });
  }
  function isSmcName(name) { const o = ST.smcNames && ST.smcNames[name]; return o != null ? !!o : /smc/i.test(name); }
  function bind() {
    if (!M.acc) return;
    const ins = [], outs = [];
    M.acc.inputs.forEach((p) => { if (p.state !== 'disconnected') ins.push(p); });
    M.acc.outputs.forEach((p) => { if (p.state !== 'disconnected') outs.push(p); });
    M.ins = keyed(ins); M.outs = keyed(outs);
    // [SYNCHRO] l'appareil qui fournissait l'horloge MIDI vient d'être débranché : plus personne ne commande le tempo
    if (M.clkSrc && !M.ins.some((x) => x.phys === M.clkSrc)) { M.clkSrc = ''; TB.ext.follow(false); TB.sync.set('midi', false); }
    const seen = new Set();
    for (const x of M.ins) {
      if (ST.ctrls && ST.ctrls[x.key] && !ST.ctrls[x.phys]) ST.ctrls[x.phys] = ST.ctrls[x.key];   // réglages d'avant (rangés par port)
      cfg(x.phys); dev(x); seen.add(x.phys);
      x.port.onmidimessage = (e) => onMsg(e.data, x, e.timeStamp);
    }
    for (const k of [...devs.keys()]) if (!seen.has(k) && !devs.get(k).virtuel) devs.delete(k);   // appareils virtuels gardés
    for (const d of devs.values()) {
      d.ins = M.ins.filter((x) => x.phys === d.key); d.outs = M.outs.filter((o) => o.phys === d.key);
      d.smc = isSmcDev(d.key); d.own.clear(); d.leds.clear();
    }
    const had = M.smcSeen; M.smcSeen = [...devs.values()].some((d) => d.smc && cfg(d.key).on);
    if (!had && M.smcSeen && ST.smcProfile && (ST.ledMode || 'notes') === 'notes' && typeof UI !== 'undefined' && UI.toast)
      setTimeout(() => UI.toast('SMC-MIXER BRANCHÉ · BOUGEZ CHAQUE FADER UNE FOIS : SON VOYANT CLIGNOTERA À CHAQUE NOTE DE LA PISTE'), 600);
    if (ST.autoSmc && had !== M.smcSeen) { ST.smc = M.smcSeen ? 'branche' : 'ecran'; CTRL.emit('state', 'smc'); }
    const nd = [...devs.values()].filter((d) => !d.virtuel).length;
    M.status = 'MIDI actif · ' + (nd ? nd + ' appareil' + (nd > 1 ? 's' : '') : 'aucun appareil branché');
    // les notes des appareils débranchés sont relâchées (clé : appareil:canal:note)
    for (const [k, o] of owner) { const dk = k.split(':').slice(0, -2).join(':'), dv = devs.get(dk); if (!seen.has(dk) && !(dv && dv.virtuel)) { TB.noteOff(o.i, o.n); owner.delete(k); } }
    syncLeds(); CTRL.emit('midi');
  }

  // ---------- routage (comme le moteur) ----------
  function route(ch, note, tg) {
    const Mi = TB.S.midi;
    if (ch === Mi.drumCh && NOTEMAP[note] != null) return { i: NOTEMAP[note], gm: 1 };
    if (tg != null && tg >= 0 && tg < 8) return { i: tg };
    if (Mi.mode === 1 && ch >= 1 && ch <= 8) return { i: ch - 1 };
    return { i: Mi.target };
  }
  function state(k) { let s = src.get(k); if (!s) { s = { sus: 0, susT: new Set(), pb: 0, mw: 0, pbT: new Set(), mwT: new Set() }; src.set(k, s); } return s; }

  // ---------- réception ----------
  function onMsg(data, x, ts) {
    const s = data[0];
    // horloge : mode 2 (TEMPO + POSITION) = le moteur suit le tempo et la position ; mode 1 = départ/arrêt seulement
    const follow = (ST.clockIn | 0) >= 2;
    if (follow) TB.ext.follow(true); else TB.ext.follow(false);
    // [SYNCHRO] l'horloge MIDI ne prend l'autorité du tempo que si le mode la suit (sinon Ableton Link / TAMBOUR restent maîtres)
    TB.sync.set('midi', follow);
    if (s >= 0xF8) {
      // F8 : l'instant du pilote (e.timeStamp) est passé au moteur ; sans horodatage il prend l'heure d'arrivée
      if (s === 0xF8) { M.clock++; if (x && x.phys) M.clkSrc = x.phys; if (follow) TB.ext.pulse(ts); }
      else if (s === 0xFA) { if (follow) TB.ext.start(); else if (ST.clockIn && !TB.playing) CTRL.fire('play'); }
      else if (s === 0xFB) { if (follow) TB.ext.cont(); else if (ST.clockIn && !TB.playing) CTRL.fire('play'); }
      else if (s === 0xFC) { if (follow) TB.ext.stop(); else if (ST.clockIn && TB.playing) CTRL.fire('stop'); }
      return;
    }
    // position de morceau (F2, en double croches) et choix de séquence (F3, 1–16) : seulement en mode horloge suivie
    if (follow && s === 0xF2 && data.length >= 3) { TB.ext.spp(((data[2] & 127) << 7) | (data[1] & 127)); return; }
    if (follow && s === 0xF3 && data.length >= 2 && (data[1] & 127) < 16) { CTRL.fire('seqslot:' + (data[1] & 127)); return; }
    if (s >= 0xF0 || data.length < 2) return;
    if (typeof NET !== 'undefined' && NET.recv(data, x)) return;   // [TÉLÉCOMMANDE] table TAMBOUR RÉSEAU (canal 16), table étendue et retour (canal 15)
    const d = dev(x), pk = d.key, c = cfg(pk), isSmc = isSmcDev(pk);
    const st = s & 0xF0, ch = (s & 15) + 1, d1 = data[1] | 0, d2 = data.length > 2 ? data[2] | 0 : 0;
    // deux ports du même appareil : le premier port qui envoie un contrôle le garde (pas de double bascule)
    const sig = st === 0xE0 ? 'p' + ch : st === 0xB0 ? 'c' + ch + '.' + d1 : st === 0x90 || st === 0x80 ? 'n' + ch + '.' + d1 : null;
    if (sig) { const o = d.own.get(sig); if (o === undefined) d.own.set(sig, x.key); else if (o !== x.key) return; }
    let ev = null;
    if (st === 0x90 && d2 > 0) ev = { type: 'note', on: true, num: d1, val: d2 / 127, raw: d2 };
    else if (st === 0x80 || st === 0x90) ev = { type: 'note', on: false, num: d1, val: 0, raw: 0 };
    else if (st === 0xB0) ev = { type: 'cc', num: d1, val: d2 / 127, raw: d2 };
    else if (st === 0xE0) { const r = (d2 << 7) | d1; ev = { type: 'pb', num: 0, val: isSmc ? Math.min(1, r / 16256) : r / 16383, raw: r }; } // fader du SMC : 0 → 16256
    log(nomDe(d), ch, st, d1, d2);
    if (!ev || !c.on) return;
    ev.pk = pk; ev.ch = ch; ev.smc = isSmc; ev.tg = c.target;
    const smcOn = isSmc && ST.smcProfile, page = smcOn ? pageOf(d) : null; ev.page = page;
    M.act[pk] = performance.now();
    if (TB.ctx && TB.ctx.state !== 'running') TB.ctx.resume().catch(() => {});
    // 2. apprentissage
    if (M.tail && sameSig(M.tail.map, ev) && performance.now() < M.tail.until) { M.tail.vals.push(ev.raw); return; }
    if (M.navLearn && navLearnCapture(pk, ev)) return;
    if (M.learn) { if (capture(ev)) return; }
    // 3. affectations apprises
    const m = findMap(ev, page);
    if (m) { apply(m, ev, m.target); return; }
    // 4. SMC : la page décide
    if (smcOn && smc(d, ev, page)) { syncLeds(); return; }  // retour immédiat des voyants, sans attendre l'image suivante
    // 5. jeu (un appareil virtuel ne joue que si on l'a demandé : une manette ne doit pas jouer de notes par surprise)
    if (d.virtuel && !c.jouer) return;
    perform(ev);
  }

  // [ENTRÉES VIRTUELLES] x = { key, name, label, phys, jouer } ; données = un message MIDI (note, CC) fabriqué par entrees.js
  function inject(data, x) {
    const d = dev(x), c = cfg(d.key);
    if (!d.virtuel) { d.virtuel = true; if (c.jouer == null) c.jouer = x.jouer ? 1 : 0; CTRL.emit('midi'); }
    onMsg(data, x);
  }

  function perform(ev) {
    const sk = ev.pk + ':' + ev.ch;
    if (ev.type === 'note') {
      const k = sk + ':' + ev.num;
      // zone séquences : les 16 notes à partir de la note de départ lancent les séquences 1 à 16 (pas sur le canal batterie GM)
      const Mi = TB.S.midi;
      if (M.zoneLearn && ev.on) { M.zoneLearn = false; Mi.zb = Math.max(0, Math.min(112, ev.num)); Mi.zone = 1; TB.save(); CTRL.emit('state', 'zone'); if (typeof UI !== 'undefined') UI.toast('ZONE SÉQUENCES : ' + PARAMS.note(Mi.zb) + ' → ' + PARAMS.note(Mi.zb + 15)); return; }
      if (Mi.zone && ev.ch !== Mi.drumCh && ev.num >= (Mi.zb | 0) && ev.num < (Mi.zb | 0) + 16) { if (ev.on) CTRL.fire('seqslot:' + (ev.num - (Mi.zb | 0))); return; }
      if (ev.on) {
        const prev = owner.get(k); if (prev) { owner.delete(k); TB.noteOff(prev.i, prev.n); }
        if (!TB.ctx) return;
        const r = route(ev.ch, ev.num, ev.tg), vel = Math.pow(ev.val, TB.S.midi.vcurve || 1);
        if (TB.KIND[r.i] === 'drum') { TB.hit(r.i, vel, r.gm ? 0 : ev.num - 60); CTRL.record(r.i, r.gm ? null : ev.num, vel); return; }
        const n = r.gm ? TB.S.kit.v[r.i].root : ev.num;
        TB.noteOn(r.i, n, vel); owner.set(k, { i: r.i, n, rec: CTRL.record(r.i, r.gm ? null : n, vel) });
      } else {
        const o = owner.get(k); if (o) { owner.delete(k); TB.noteOff(o.i, o.n); if (o.rec) CTRL.recordEnd(o.rec); }
      }
      return;
    }
    const s = state(sk), i = route(ev.ch, -1, ev.tg).i;
    if (ev.type === 'pb') {
      s.pb = ev.raw / 8192 - 1; if (Math.abs(s.pb) < 0.002) s.pb = 0;
      TB.ctl(i, 'pb', s.pb * (TB.S.midi.pbr || 2)); if (s.pb) s.pbT.add(i); else s.pbT.delete(i);
      return;
    }
    if (ev.type !== 'cc') return;
    if (ev.num === 1) { s.mw = ev.val; TB.ctl(i, 'mw', s.mw); if (s.mw) s.mwT.add(i); return; }
    if (ev.num === 64) {
      const on = ev.raw >= 64;
      if (on && !s.sus) { s.susT.add(i); TB.ctl(i, 'sus', 1); }
      else if (!on && s.sus) { for (const t of s.susT) TB.ctl(t, 'sus', 0); s.susT.clear(); }
      s.sus = on ? 1 : 0; return;
    }
    if (ev.num === 120 || ev.num === 123) { releaseSource(sk); TB.allOff(); return; }
  }
  function releaseSource(sk) {
    for (const [k, o] of owner) if (k.startsWith(sk + ':')) { TB.noteOff(o.i, o.n); owner.delete(k); }
    const s = src.get(sk); if (s) { for (const t of s.susT) TB.ctl(t, 'sus', 0); s.susT.clear(); s.sus = 0; }
  }
  // changement de piste en mode OMNI : les notes tenues restent à leur piste, l'état des contrôles suit la nouvelle piste
  function retarget(old, nw) {
    const pbr = TB.S.midi.pbr || 2;
    for (const s of src.values()) {
      if (s.sus) { TB.ctl(nw, 'sus', 1); s.susT.add(nw); }
      if (s.pb) { for (const t of s.pbT) TB.ctl(t, 'pb', 0); s.pbT.clear(); TB.ctl(nw, 'pb', s.pb * pbr); s.pbT.add(nw); }
      if (s.mw) { for (const t of s.mwT) TB.ctl(t, 'mw', 0); s.mwT.clear(); TB.ctl(nw, 'mw', s.mw); s.mwT.add(nw); }
    }
  }
  function panic() {
    for (const o of owner.values()) TB.noteOff(o.i, o.n);
    owner.clear();
    for (const s of src.values()) { s.sus = 0; s.susT.clear(); s.pb = 0; s.pbT.clear(); s.mw = 0; s.mwT.clear(); }
    for (let i = 4; i < 8; i++) { TB.ctl(i, 'sus', 0); TB.ctl(i, 'pb', 0); TB.ctl(i, 'mw', 0); }
    TB.allOff();
  }

  // ---------- affectations (MIDI learn) ----------
  const sameSig = (m, ev) => m.type === ev.type && m.num === ev.num && (m.ch === 0 || m.ch === ev.ch) && (m.port === '*' || m.port === ev.pk || norm(m.port) === ev.pk);
  // une affectation apprise sur un SMC ne vaut que pour sa page (m.page) ; sans page, elle vaut partout
  // les affectations apprises passent avant les réglages d'origine (CC 7, 71, 74 valent partout) : sans cela, un CC appris sur autre chose restait muet
  function findMap(ev, page) {
    let fallback = null;
    for (const m of M.maps) if (sameSig(m, ev) && (!m.page || m.page === page)) { if (!m.builtin) return m; if (!fallback) fallback = m; }
    return fallback;
  }
  function concrete(target, ch) {
    if (target.indexOf(':ch') < 0) return target;
    return target.replace(/:ch(?=$|:)/, ':' + route(ch, -1).i);
  }
  function keyOf(id) {
    const r = CTRL.resolve(id); if (!r) return '';
    if (r.kind === 'p') return 'p:' + r.i + ':' + r.key;
    if (r.kind === 'fx') return 'fx:' + r.path;
    if (r.kind === 'g') return r.key;
    return id;
  }
  function apply(m, ev, target) {
    const tgt = concrete(target, ev.ch);
    if (CTRL.isAction(tgt)) {
      // la vélocité du contrôleur suit l'action (pads appris, JOUER…), avec la courbe de vélocité de RÉGLAGES › MIDI
      if (ev.type === 'note') { CTRL.fire(tgt, ev.on, ev.on ? Math.pow(ev.val, TB.S.midi.vcurve || 1) : 0); return; }
      const on = ev.val >= 0.5;
      if (on && !m.st) CTRL.fire(tgt, true, ev.val); else if (!on && m.st) CTRL.fire(tgt, false);
      m.st = on; return;
    }
    const meta = CTRL.meta(tgt); if (!meta) return;
    const lo = m.min == null ? 0 : m.min, hi = m.max == null ? 1 : m.max;
    if (ev.type === 'note') {
      if (m.mode === 'momentary') CTRL.set01(tgt, ev.on ? hi : lo, 'midi');
      else if (ev.on) CTRL.set01(tgt, Math.abs(CTRL.get01(tgt) - hi) < 0.01 ? lo : hi, 'midi');
      return;
    }
    if (m.mode === 'rel1' || m.mode === 'rel2') {
      const r = ev.raw, d = m.mode === 'rel1' ? (r < 64 ? r : -(r - 64)) : (r < 64 ? r : r - 128);
      if (!d) return;
      const a = Math.min(lo, hi), b = Math.max(lo, hi), steps = meta.type === 'enum' || meta.type === 'int' ? PARAMS.count(meta) : 0;
      if (steps && steps <= 32) {
        m.acc = (m.acc || 0) + d; const need = 3;
        if (Math.abs(m.acc) < need) return;
        const dir = Math.sign(m.acc); m.acc = 0;
        CTRL.set01(tgt, clamp(CTRL.get01(tgt) + dir / (steps - 1), a, b), 'midi'); return;
      }
      const speed = Math.abs(d) > 1 ? Math.abs(d) * 1.6 : 1;
      CTRL.set01(tgt, clamp(CTRL.get01(tgt) + Math.sign(d) * speed * (b - a) / 200, a, b), 'midi'); return;
    }
    const x = lo + ev.val * (hi - lo);
    if (m.pickup && !caught(m, tgt, x)) return;
    CTRL.set01(tgt, x, 'midi');
  }
  // reprise douce : la valeur ne bouge qu'une fois que le contrôle physique a rejoint (ou croisé) la valeur actuelle
  function caught(m, tgt, x) {
    const k = keyOf(tgt);
    if (m.ck !== k) { m.ck = k; m.caught = false; m.prev = null; }
    if (!m.caught) {
      const cur = CTRL.get01(tgt);
      if (Math.abs(x - cur) < 0.04 || (m.prev != null && (m.prev - cur) * (x - cur) <= 0)) m.caught = true;
      m.prev = x; m.ghost = x;
      if (!m.caught) { CTRL.emit('ghost', tgt); return false; }
    }
    m.prev = x; return true;
  }
  function uncatch(r) {
    const k = r.kind === 'p' ? 'p:' + r.i + ':' + r.key : r.kind === 'fx' ? 'fx:' + r.path : r.key;
    for (const m of M.maps) if (m.ck === k) m.caught = false;
    for (const m of SMC.fader) if (m.ck === k) m.caught = false;
    for (const m of SMC.vpot) if (m.ck === k) m.caught = false;
  }
  function ghost(id) {
    const k = keyOf(id);
    for (const m of SMC.fader) if (m.ck === k && !m.caught && m.prev != null) return m.prev;
    for (const m of M.maps) if (m.ck === k && !m.caught && m.prev != null) return m.prev;
    return null;
  }
  function learnStart(target) {
    M.tail = null; M.learn = { target, t0: performance.now() };
    if (!M.ok) enable();
    CTRL.emit('learn');
  }
  function learnCancel() { M.learn = null; CTRL.emit('learn'); }
  function capture(ev) {
    if (ev.type === 'note' && !ev.on) return false;
    if (ev.type === 'cc' && ev.num >= 120) return false;
    if (ev.type === 'pb' && Math.abs(ev.raw - 8192) < 300 && !ev.smc) return false; // un pitch bend au repos n'est pas un geste
    const target = M.learn.target;
    const act = CTRL.isAction(target);
    const pg = ev.page || null;
    let m = M.maps.find((x) => (x.port === ev.pk || norm(x.port) === ev.pk) && x.type === ev.type && x.ch === ev.ch && x.num === ev.num && (x.page || null) === pg);
    if (!m) { m = { port: ev.pk, type: ev.type, ch: ev.ch, num: ev.num }; if (pg) m.page = pg; M.maps.push(m); }
    Object.assign(m, { target, min: 0, max: 1, mode: ev.type === 'note' ? (act || /^trig/.test(target) ? 'momentary' : 'toggle') : 'abs', pickup: ev.type !== 'note' && !act, caught: false, ck: null, prev: null, st: false, builtin: false });
    // reprise douce seulement pour les faders du SMC (position physique connue) ; un potard appris répond tout de suite
    if (!ev.smc || ev.type === 'note') m.pickup = false;
    M.learn = null;
    // molettes du SMC (CC 16–23) : toujours relatives
    if (ev.smc && ev.type === 'cc' && ev.num >= 16 && ev.num <= 23) { m.mode = 'rel1'; m.pickup = false; }
    else if (ev.type === 'cc') { M.tail = { map: m, vals: [ev.raw], until: performance.now() + 700 }; setTimeout(() => finishLearn(m), 720); }
    CTRL.emit('learn', target); CTRL.saveSoon();
    return true;
  }
  // un codeur sans fin envoie toujours les mêmes petites valeurs (1, 65, 127…) : il passe en mode relatif
  function finishLearn(m) {
    const t = M.tail; if (!t || t.map !== m) return; M.tail = null;
    if (m.type !== 'cc') return;
    const v = t.vals, uniq = [...new Set(v)];
    const relLike = v.length >= 3 && uniq.length <= 3 && uniq.every((x) => (x >= 1 && x <= 7) || (x >= 57 && x <= 71) || x >= 121);
    if (relLike) { m.mode = uniq.some((x) => x >= 121) ? 'rel2' : 'rel1'; m.pickup = false; }
    CTRL.emit('learn', m.target); CTRL.saveSoon();
  }
  function forget(target) {
    const k = keyOf(target), before = M.maps.length;
    M.maps = M.maps.filter((m) => !(m.target === target || (!/:sel|slot|:ch/.test(m.target) && keyOf(m.target) === k)));
    if (M.maps.length !== before) { CTRL.emit('learn'); CTRL.saveSoon(); }
  }
  function mapsFor(target) { const k = keyOf(target); return M.maps.filter((m) => m.target === target || (!/:sel|slot|:ch/.test(m.target) && keyOf(m.target) === k)); }
  function sigText(m) {
    const t = m.type === 'cc' ? 'CC ' + m.num : m.type === 'note' ? 'NOTE ' + m.num : 'PITCH BEND';
    const dv = devs.get(m.port) || devs.get(norm(m.port));
    return t + ' · ' + (m.ch ? 'CANAL ' + m.ch : 'TOUS CANAUX') + ' · ' + (m.port === '*' ? 'TOUS APPAREILS' : dv ? dv.name : clean(m.port)) + (m.page && typeof PAGES !== 'undefined' ? ' · PAGE ' + PAGES.name(m.page) : '');
  }
  function defaults() {
    return [
      { port: '*', type: 'cc', ch: 0, num: 7, target: 'lvl:ch', min: 0, max: 1, mode: 'abs', pickup: false, builtin: true },
      { port: '*', type: 'cc', ch: 0, num: 74, target: 'cut:ch', min: 0, max: 1, mode: 'abs', pickup: false, builtin: true },
      { port: '*', type: 'cc', ch: 0, num: 71, target: 'res:ch', min: 0, max: 1, mode: 'abs', pickup: false, builtin: true }];
  }
  M.maps = defaults();
  const exportMaps = () => M.maps.map((m) => Object.assign({ port: m.port, type: m.type, ch: m.ch, num: m.num, target: m.target, min: m.min, max: m.max, mode: m.mode, pickup: !!m.pickup, builtin: !!m.builtin }, m.page ? { page: m.page } : {}));
  function importMaps(a) { if (!Array.isArray(a)) return; M.maps = a.filter((m) => m && m.type && m.target).map((m) => Object.assign({}, m)); CTRL.emit('learn'); }

  // ---------- appareils : réglages par appareil (RÉGLAGES → MIDI) ----------
  // ST.ctrls[appareil] = { on, type: 'auto'|'smc'|'clavier', role: 'auto'|'principal'|'second', page2: page du second SMC, target: −1 (piste choisie) | 0..7, nav: { nom: note } }
  // Boutons du bas du SMC (mode DAW) : ⏵ 94 · ⏸ 93 · ⏺ 95 · ⏪ 91 = MODE · ⏩ 92 · « 46 (ou 48) · » 47 (ou 49) · ▲ 96 · ▼ 97 · ◀ 98 · ▶ 99.
  // SHIFT et BT n'envoient rien en MIDI ; « », ▲ ▼ ◀ ▶ s'allument seuls quand on les tient (leur voyant ne se commande pas).
  const NAVDEF = { play: 94, pause: 93, rec: 95, mode: 91, ff: 92, bl: 46, br: 47, up: 96, dn: 97, le: 98, ri: 99 };
  const NAVALT = { 48: 'bl', 49: 'br' };
  const NAVNAMES = ['play', 'pause', 'rec', 'mode', 'ff', 'bl', 'br', 'up', 'dn', 'le', 'ri'];
  const NAVLBL = { play: 'LECTURE ⏵', pause: 'PAUSE ⏸', rec: 'ENREGISTREMENT ⏺', mode: 'MODE (⏪)', ff: 'AVANCE ⏩', bl: '«', br: '»', up: '▲', dn: '▼', le: '◀', ri: '▶' };
  const devs = new Map();   // appareil → { key, name, ins, outs, smc, press, leds, own, fpos, fT, fsT, fsV, fsent, ledT, meterT }
  const kOf = (a) => (typeof a === 'string' ? a : a.phys || a.key);
  function cfg(key) { const C = ST.ctrls || (ST.ctrls = {}); let c = C[key]; if (!c) c = C[key] = { on: 1, type: 'auto', role: 'auto', page2: 'pas', target: -1 }; return c; }
  function isSmcDev(a) { const k = kOf(a), c = cfg(k), d = devs.get(k); return c.type === 'smc' || (c.type === 'auto' && isSmcName(d ? d.name : a.label || a.name || k)); }
  function roleOf(a) {
    // tout SMC suit la page choisie à l'écran (MIXEUR, SÉQUENCEUR…) ; un SMC n'a sa propre page que s'il est réglé à la main en « second »
    // (avant : le 2e port nommé « SMC » — USB + Bluetooth, ou 2 ports sur iPad — devenait « second », bloqué sur PAS À PAS)
    const c = cfg(kOf(a)); return c.role === 'second' ? 'second' : 'principal';
  }
  // page d'un SMC : le principal suit la page commune (écran) ; un second SMC garde la sienne (choisie avec son propre ⏪)
  function pageOf(a) { const k = kOf(a); if (roleOf(k) === 'principal') return PAGES.cur(); const p = cfg(k).page2; return PAGES.D[p] ? p : 'pas'; }
  const pickFor = (d) => (roleOf(d.key) === 'principal' ? (id) => PAGES.go(id)
    : (id) => { cfg(d.key).page2 = id; CTRL.saveSoon(); d.leds.clear(); if (typeof UI !== 'undefined') UI.toast('SMC 2 · ■' + (PAGES.LIST.indexOf(id) + 1) + ' ' + PAGES.name(id)); CTRL.emit('state', 'page'); });
  function navOf(d) { const c = cfg(d.key).nav || {}, o = Object.assign({}, NAVDEF, c); if (c.rew != null && c.mode == null) o.mode = c.rew; delete o.rew; delete o.shift; return o; }
  function navName(nav, n) { for (const k of NAVNAMES) if (nav[k] === n) return k; return NAVALT[n] && !Object.values(nav).includes(n) ? NAVALT[n] : null; }
  const A8 = () => new Array(8);
  function dev(x) {
    const k = kOf(x); let d = devs.get(k);
    if (!d) {
      d = { key: k, name: x.label || clean(x.name || k), ins: [], outs: [], smc: false, press: new Map(), leds: new Map(), own: new Map(), ledT: 0, meterT: 0,
        fpos: A8().fill(null), fT: A8().fill(-1e9), fsT: A8().fill(-1e9), fsV: A8().fill(-1), fsent: A8().fill(false) };
      devs.set(k, d);
    }
    if (x.label && !/^MIDI(IN|OUT)/i.test(x.name || '')) d.name = x.label;
    return d;
  }
  const nomDe = (d) => { const n = String(cfg(d.key).nom || '').trim(); return n || d.name; };
  function devList() { return [...devs.values()].map((d) => { const smc = isSmcDev(d.key); return { key: d.key, name: nomDe(d), port: d.name, virtuel: !!d.virtuel, smc, role: smc ? roleOf(d.key) : null, page: smc ? pageOf(d.key) : null, ins: d.ins.length, outs: d.outs.length }; }); }

  // ---------- SMC-Mixer (protocole Mackie Control, mode DAW du boîtier) ----------
  // Table vérifiée sur deux relevés faits avec le boîtier (MIDI learn « M-Wave SMC-Mixer Broadcast Mapping » et
  // le mapping officiel de Mixxx 2.5.1, MVave-SMC-Mixer) :
  //   faders        : pitch bend canaux 1–8 (E0–E7), 0 → 16256 (l'octet bas vaut toujours 0)
  //   molettes      : CC 16–23 (0x10–0x17), relatives : 1 = un cran à droite, 65 (0x41) = un cran à gauche, sans accélération
  //   boutons       : R 0–7 · S 8–15 · M 16–23 · ■ 24–31 (note-on 127 à l'appui, note-off 0x80 au relâché)
  //   bas           : ⏪ 91 · ⏩ 92 · ⏸ 93 · ⏵ 94 · ⏺ 95 · « 46 · » 47 · ▲ 96 · ▼ 97 · ◀ 98 · ▶ 99
  //   voyants       : note-on 127 / note-on 0 (le SMC ignore les note-off) ; « » ◀ ▶ ▲ ▼ s'allument seuls
  //   voyant de tranche (au-dessus du fader) : il CLIGNOTE tant que la valeur renvoyée par le logiciel (pitch bend)
  //                   n'est pas la position du fader ; le micrologiciel ne sait pas encore l'allumer fixe.
  //   le SMC n'a ni couronnes de LED autour des molettes ni vu-mètres : on ne leur envoie rien.
  // Tolérés au cas où (autres boîtiers Mackie) : V-pot poussé 32–39 · capteurs des faders 104–112 · molette CC 60 → tempo
  function smc(d, ev, page) {
    const nav = navOf(d);
    if (ev.type === 'pb') {
      const n = ev.ch - 1; if (n < 0 || n > 7) return false;
      const t = performance.now();
      if (t - d.fsT[n] < 80 && ev.raw === d.fsV[n]) return true;   // écho de ce qu'on vient d'envoyer au voyant du fader : ignoré
      d.fpos[n] = ev.raw; d.fT[n] = t;
      apply(SMC.fader[n], ev, PAGES.faderId(page, n)); return true;
    }
    if (ev.type === 'cc') {
      if (ev.num >= 16 && ev.num <= 23) {
        const n = ev.num - 16, s = ev.raw < 64 ? ev.raw : -(ev.raw - 64), id = PAGES.vpot(page, n, s);
        if (id) apply(SMC.vpot[n], ev, id);
        return true;
      }
      if (ev.num === 60) { const dl = ev.raw < 64 ? ev.raw : -(ev.raw - 64); CTRL.setValue('bpm', Math.round(TB.S.bpm + dl)); return true; }
      return false;
    }
    if (ev.type !== 'note') return false;
    const n = ev.num;
    if (n >= 104 && n <= 112) return true; // capteurs tactiles des faders
    // certains SMC allument eux-mêmes le voyant d'un bouton à l'appui (ou au relâché) : on réimpose l'état réel juste après
    reassert(d, n);
    const nm = navName(nav, n);
    if (nm) {
      if (nm === 'play') { if (ev.on) CTRL.fire('playstop'); }
      else if (nm === 'pause') CTRL.fire('recv', !!ev.on);
      else if (nm === 'rec') { if (ev.on) CTRL.fire('rec'); }
      else PAGES.nav(page, nm, ev.on, d.key, pickFor(d));
      return true;
    }
    if (n <= 31) { PAGES.button(page, n, ev.on, d.key); return true; }
    if (n <= 39) { if (ev.on) PAGES.push(page, n - 32); return true; }
    return false;
  }

  // ---------- voyants ----------
  // Boutons : note-on vers TOUTES les sorties de l'appareil (127 = allumé, 0 = éteint ; le SMC ignore les note-off).
  // Appelé à chaque image : seul ce qui a changé est envoyé ; les boutons sont tous renvoyés toutes les 3 s (SMC rebranché…).
  const send = (d, msg) => { for (const o of d.outs) { try { o.port.send(msg); } catch (e) { /* sortie fermée */ } } };
  // ---------- horloge de sortie (ST.clockOut) : TAMBOUR envoie départ, impulsions (24 par noire) et arrêt aux appareils qui ne sont pas le SMC ----------
  // Les impulsions sont calées sur l'horloge audio (ctx.currentTime) et envoyées AVEC un horodatage Web MIDI (base performance.now) :
  // le port les émet à l'instant juste (Chrome), le pont midi-ios.js les planifie, au lieu de la gigue du setInterval.
  const CK = { on: false, n: 0 };
  function clockOut() {
    // sorties de tous les appareils sauf le SMC (une sortie compte même si son entrée n'est pas branchée)
    const outs = M.acc && ST.clockOut ? M.outs.filter((o) => !isSmcDev(o.phys)) : [];
    if (!outs.length) { CK.on = false; return; }
    // repli sans horodatage si une sortie refuse le second argument (ou est déjà fermée)
    const all = (msg, ts) => outs.forEach((o) => {
      try { if (ts != null) o.port.send(msg, ts); else o.port.send(msg); }
      catch (e) { try { o.port.send(msg); } catch (e2) { /* sortie fermée */ } }
    });
    const ctx = TB.ctx, b = TB.transport.beat(), play = !!TB.playing && !!ctx && b != null;
    // départ : FA tout de suite ; la première impulsion sera le temps 0 (si déjà en lecture, on repart de la position)
    if (play && !CK.on) { CK.on = true; CK.n = b > 0 ? Math.floor(b * 24) : -1; all([0xFA]); }
    else if (!play && CK.on) { CK.on = false; all([0xFC]); return; }
    if (!play) return;
    const bpm = TB.S.bpm, spb = 60 / bpm, now = ctx.currentTime;
    // Horodatage Web MIDI = base performance.now(). On y projette l'instant audio : getOutputTimestamp donne la correspondance
    // exacte (celle du son réellement entendu) ; currentTime seul est rafraîchi par blocs de ~10 ms, d'où une gigue de 4 ms.
    // Repli sans getOutputTimestamp : performance.now() + (t − ctx.currentTime) × 1000.
    let base = performance.now() - now * 1000;
    try { const ot = ctx.getOutputTimestamp && ctx.getOutputTimestamp(); if (ot && ot.performanceTime > 0 && ot.contextTime > 0) { const o = ot.performanceTime - ot.contextTime * 1000; if (Math.abs(o - base) < 250) base = o; } } catch (e) { /* repli */ }
    const want = Math.floor(b * 24 + 1e-6);
    if (Math.abs(want - CK.n) > 48) CK.n = want;   // onglet rendu en arrière-plan : on ne rattrape pas une rafale d'impulsions
    // instant audio de l'impulsion n : t = ctx.currentTime + (n/24 − position) × durée d'un temps ; on n'envoie que [maintenant, +20 ms]
    let n = CK.n + 1, guard = 0;
    while (guard++ < 64) {
      const t = now + (n / 24 - b) * spb, ahead = (t - now) * 1000;
      if (ahead > 20) break;
      all([0xF8], base + t * 1000);
      CK.n = n; n++;
    }
  }
  setInterval(clockOut, 8);
  // ---------- envoi d'un message (pads MIDI du sampler…) : dev = clé d'une sortie, ou '' = toutes les sorties sauf le SMC ----------
  // ts : heure performance.now() de l'envoi (le séquenceur programme à l'avance) ; rend le nombre de sorties qui ont reçu le message
  function envoyer(dev, msg, ts) {
    if (!M.acc) return 0; let n = 0;
    for (const o of M.outs) { if (dev ? o.key !== dev : isSmcDev(o.phys)) continue; try { if (ts != null) o.port.send(msg, ts); else o.port.send(msg); n++; } catch (e) { /* sortie fermée */ } }
    return n;
  }
  const LIT = 130;   // durée (ms) du voyant de piste après une note
  function ledWant(d) {
    const W = new Map(), page = pageOf(d), nav = navOf(d), now = performance.now(), L = PAGES.leds(page, d.key);
    const carre = ST.ledMode === 'carre' && !PAGES.modeOn(d.key) && (page === 'mix' || page === 'edit' || page === 'morph');   // pages où ■ = la piste
    for (let n = 0; n < 32; n++) W.set(n, carre && n >= 24 && now - ST.flash[n - 24] < LIT ? !L[n] : L[n]);
    for (let n = 32; n < 40; n++) W.set(n, false);
    W.set(nav.play, !!TB.playing); W.set(nav.pause, !!ST.recHold); W.set(nav.rec, ST.rec ? (TB.playing ? 1 : (now % 520) < 260) : 0);
    W.set(nav.mode, PAGES.navLed(page, 'mode', d.key)); W.set(nav.ff, PAGES.navLed(page, 'ff', d.key));
    return W;
  }
  // Voyant de chaque tranche (au-dessus du fader). Le SMC le fait clignoter tant que la dernière valeur reçue (pitch bend)
  // n'est pas la position de son fader. TAMBOUR·5 renvoie donc la position exacte du fader dès qu'il bouge (voyant éteint,
  // comme le ferait un logiciel de MAO), et pour faire clignoter le voyant à chaque note de la piste il envoie un court
  // instant une valeur à l'opposé, puis de nouveau la position exacte.
  //   'notes'   : un éclat à chaque note de la piste (il faut que la position du fader soit connue : il a bougé au moins une fois)
  //   'reprise' : on renvoie la valeur réglée : le voyant clignote tant que le fader ne l'a pas rejointe (reprise douce)
  //   'carre'   : c'est le voyant du carré ■ de la piste qui s'allume à chaque note ; 'eteint' : rien
  // Une position inconnue n'est jamais devinée : envoyer une valeur au hasard ferait clignoter le voyant sans fin.
  const FTOP = 16256;
  const holdOf = () => { const v = +ST.ledHold; return v >= 40 && v <= 600 ? v : 150; };
  function sendFader(d, n, raw, now) { d.fsV[n] = raw; d.fsT[n] = now; d.fsent[n] = true; d.leds.set('f' + n, raw); send(d, [0xE0 | n, raw & 127, raw >> 7]); }
  function faderWant(d, page, n, now, mode) {
    const pos = d.fpos[n];
    if (mode === 'reprise') {
      if (now - d.fT[n] < 300) return null;   // fader en mouvement : on ne le contrarie pas
      return Math.round(CTRL.get01(PAGES.faderId(page, n)) * 127) << 7;
    }
    if (pos == null) return null;
    if (mode === 'notes' && now - d.fT[n] > 120 && now - ST.flash[n] < holdOf()) return pos >= 8128 ? 0 : FTOP;   // éclat de note
    return pos;
  }
  function faderSync(d, page, now) {
    const mode = ST.ledMode || 'notes';
    for (let n = 0; n < 8; n++) {
      const v = faderWant(d, page, n, now, mode);
      if (v == null || d.leds.get('f' + n) === v) continue;
      if (now - d.fT[n] < 300 && now - d.fsT[n] < 30) continue;   // pendant un geste : un écho toutes les 30 ms suffit
      sendFader(d, n, v, now);
    }
  }
  function syncLeds() {
    if (!M.acc) return;
    const now = performance.now();
    for (const d of devs.values()) {
      if (!d.smc || !cfg(d.key).on || !d.outs.length) continue;
      if (!ST.smcProfile) { if (d.leds.size) ledsOffDev(d); continue; }
      if (now - d.ledT > 3000) { d.ledT = now; for (const k of [...d.leds.keys()]) if (typeof k === 'number') d.leds.delete(k); }
      for (const [note, on] of ledWant(d)) { if (note == null) continue; const v = on ? 127 : 0; if (d.leds.get(note) === v) continue; d.leds.set(note, v); send(d, [0x90, note, v]); }
      faderSync(d, pageOf(d), now);
    }
  }
  function reassert(d, n) {
    setTimeout(() => {
      if (!d.outs.length || !ST.smcProfile) return;
      const w = ledWant(d); if (!w.has(n)) return;
      const v = w.get(n) ? 127 : 0; d.leds.set(n, v); send(d, [0x90, n, v]);
    }, 25);
  }
  function ledsOffDev(d) {
    const now = performance.now();
    for (let n = 0; n < 32; n++) send(d, [0x90, n, 0]);
    for (const n of [91, 92, 93, 94, 95]) send(d, [0x90, n, 0]);
    for (let n = 0; n < 8; n++) if (d.fpos[n] != null && d.fsent[n]) sendFader(d, n, d.fpos[n], now);   // le voyant s'arrête de clignoter
    d.leds.clear();
  }
  function ledsOff() { for (const d of devs.values()) if (d.smc) ledsOffDev(d); }
  // essai du voyant de tranche : une chenille 1 → 8 (deux tours) ; renvoie les faders dont la position n'est pas encore connue
  function unknownFaders() {
    const u = new Set();
    for (const d of devs.values()) if (d.smc && d.outs.length && cfg(d.key).on) for (let n = 0; n < 8; n++) if (d.fpos[n] == null) u.add(n + 1);
    return [...u].sort((a, b) => a - b);
  }
  function testMeter() {
    for (let k = 0; k < 16; k++) setTimeout(() => { ST.flash[k % 8] = performance.now(); }, k * Math.max(220, holdOf() + 80));
    return unknownFaders();
  }
  // apprentissage des boutons du bas : on appuie sur chaque bouton dans l'ordre proposé
  function navLearnStart(key) { M.navLearn = { key, k: 0 }; CTRL.emit('learn'); }
  function navLearnSkip() { const L = M.navLearn; if (!L) return; L.k++; if (L.k >= NAVNAMES.length) M.navLearn = null; CTRL.emit('learn'); }
  function navLearnCapture(pk, ev) {
    const L = M.navLearn; if (!L || L.key !== pk || ev.type !== 'note' || !ev.on) return false;
    if (ev.num <= 39 || (ev.num >= 104 && ev.num <= 112)) { if (typeof UI !== 'undefined') UI.toast('CE BOUTON EST UN BOUTON DE TRANCHE (NOTE ' + ev.num + ') : APPUYEZ SUR ' + NAVLBL[NAVNAMES[L.k]]); return true; }
    const c = cfg(pk); c.nav = Object.assign({}, c.nav || {}); delete c.nav.rew; delete c.nav.shift;
    for (const k in c.nav) if (c.nav[k] === ev.num) delete c.nav[k]; c.nav[NAVNAMES[L.k]] = ev.num;
    L.k++; if (L.k >= NAVNAMES.length) { M.navLearn = null; if (typeof UI !== 'undefined') UI.toast('BOUTONS DU BAS APPRIS'); }
    CTRL.saveSoon(); CTRL.emit('learn'); return true;
  }

  // ---------- moniteur ----------
  const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function log(pk, ch, st, d1, d2) {
    let t;
    switch (st) {
      case 0x90: t = d2 ? 'NOTE ON  ' + NN[d1 % 12] + (Math.floor(d1 / 12) - 1) + ' (' + d1 + ') VÉL ' + d2 : 'NOTE OFF ' + d1; break;
      case 0x80: t = 'NOTE OFF ' + d1; break;
      case 0xB0: t = 'CC ' + d1 + ' = ' + d2; break;
      case 0xE0: t = 'PITCH BEND ' + (((d2 << 7) | d1) - 8192); break;
      case 0xC0: t = 'PROGRAMME ' + d1; break;
      case 0xD0: t = 'AFTERTOUCH ' + d1; break;
      case 0xA0: t = 'AFTERTOUCH NOTE ' + d1 + ' = ' + d2; break;
      default: t = st.toString(16);
    }
    M.mon.push({ pk, ch, t }); if (M.mon.length > 80) M.mon.splice(0, M.mon.length - 80); M.monRev++;
  }
  const active = (pk) => performance.now() - (M.act[pk] || -1e9) < 160;

  return {
    get status() { return M.status; }, get ok() { return M.ok; }, get ins() { return M.ins; }, get outs() { return M.outs; }, get maps() { return M.maps; },
    get learning() { return M.learn; }, get mon() { return M.mon; }, get monRev() { return M.monRev; }, get clock() { return M.clock; }, get smcSeen() { return M.smcSeen; },
    enable, bind, route, retarget, panic, envoyer, inject, learnStart, learnCancel, forget, mapsFor, sigText, uncatch, ghost, keyOf, syncLeds, ledsOff, active,
    cfg, isSmcDev, roleOf, pageOf, testMeter, unknownFaders, navLearnStart, navLearnSkip, get navLearn() { return M.navLearn; }, NAVNAMES, NAVLBL, NAVDEF, get devices() { return devList(); },
    zoneLearnStart() { M.zoneLearn = true; },
    exportMaps, importMaps, resetMaps() { M.maps = defaults(); CTRL.emit('learn'); CTRL.saveSoon(); },
    removeMap(m) { M.maps = M.maps.filter((x) => x !== m); CTRL.emit('learn'); CTRL.saveSoon(); },
    isSmcName, setSmcName(name, on) { ST.smcNames = Object.assign({}, ST.smcNames, { [name]: on }); bind(); CTRL.saveSoon(); },
    test: { onMsg, owner, src, devs, ledWant, dev, faderWant } // pour les essais automatiques
  };
})();
