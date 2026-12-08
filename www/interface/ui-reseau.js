/* TAMBOUR·5 — interface : TÉLÉCOMMANDE. Un iPad (rôle TÉLÉCOMMANDE ou TÉLÉCOMMANDE iPAD MINI) pilote un autre TAMBOUR par MIDI
 * (câble, Bluetooth ou MIDI réseau Wi-Fi). Rien à apprendre : les deux côtés parlent la même langue.
 *   Canal 16 · TABLE FIXE « TAMBOUR RÉSEAU » (aussi pour un contrôleur ordinaire) :
 *     contrôles (CC)  : niveaux, filtres, résonances, envois des 8 pistes, crossfader et platines, tempo, shuffle, effets DJ
 *     actions (notes) : lecture, enregistrement, métronome, annuler, sourdines, solos, les 16 patterns, platines, effets DJ, couches
 *   Canal 15 · TABLE ÉTENDUE : TOUT réglage ou bouton qui a un nom CTRL (potards du grand écran, pad XY, macros, effets, sampler…).
 *     Chaque nom reçoit un numéro, annoncé avant usage (NRPN 99/98 = numéro, CC 102 = un caractère du nom, CC 103 = fin du nom),
 *     puis la valeur passe en NRPN 14 bits (CC 6 puis CC 38). Le nom est réannoncé toutes les 4 s (l'autre iPad a pu redémarrer).
 *     Action : valeur 0 = relâché, sinon appuyé (la valeur porte la vélocité). Pas de SysEx (le pont CoreMIDI ne le prend pas).
 *   Retour : l'iPad piloté renvoie au même appareil, sur le canal 15, la lecture (etat:lecture), le tempo et la séquence en cours ;
 *   la télécommande les affiche (touche ▶ allumée, tempo).
 * Côté télécommande : AUCUN SON. Le moteur audio n'est pas démarré (ui-base.js) ; lecture, enregistrement et métronome ne partent
 * que vers l'autre iPad ; les autres gestes s'appliquent aussi ici, pour que l'écran montre les valeurs.
 * Recevoir : RÉGLAGES › MIDI › TÉLÉCOMMANDE REÇUE (OUI par défaut). Piloter : rôle TÉLÉCOMMANDE, ou RÉGLAGES › MIDI › PILOTER PAR.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const NET = (() => {
  'use strict';
  const CH = 15;    // canal 16 : table fixe
  const CHX = 14;   // canal 15 : table étendue et retour
  const CC = {}, NOTE = {};
  const cc = (id, n) => { CC[id] = n; }, nt = (id, n) => { NOTE[id] = n; };
  for (let i = 0; i < 8; i++) { cc('lvl:' + i, 1 + i); cc('cut:' + i, 9 + i); cc('res:' + i, 17 + i); cc('send:' + i, 25 + i); }
  cc('dj:xf', 33); cc('dj:vol:0', 34); cc('dj:vol:1', 35); cc('dj:pitch:0', 36); cc('dj:pitch:1', 37); cc('bpm', 38); cc('shuf', 39); cc('grv', 40);
  for (let k = 0; k < 16; k++) cc('djfxx:' + k, 41 + k);            // intensité des cases STRAWBERRY / VANILLA
  ['playstop', 'rec', 'metro', 'undo'].forEach((a, k) => nt(a, k));
  for (let i = 0; i < 8; i++) { nt('mute:' + i, 4 + i); nt('solo:' + i, 12 + i); }
  for (let k = 0; k < 16; k++) nt('seqslot:' + k, 20 + k);
  nt('djplay:0', 36); nt('djplay:1', 37); nt('djcue:0', 38); nt('djcue:1', 39); nt('djsync:0', 40); nt('djsync:1', 41);
  for (let k = 0; k < 16; k++) nt('djfx:' + k, 42 + k);              // case d'effet DJ : marche / arrêt
  for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) if (60 + i * 8 + k < 128) nt('lay:' + i + ':' + k, 60 + i * 8 + k);
  const ccId = Object.fromEntries(Object.entries(CC).map(([a, b]) => [b, a])), ntId = Object.fromEntries(Object.entries(NOTE).map(([a, b]) => [b, a]));
  // ce qui ne part pas : la vue de cet écran (page, écran, défilement), pas l'état de l'autre iPad
  const VUE = /^(tab|pg|page|fxmode|seqpage|layer|kbpin|kboct|win|shift|pfxpage)(:|$)|^ech:(vue|taille):/;
  // ce qui ne joue pas ici en télécommande : le transport (sinon le moteur démarrerait, avec le son)
  const TRANSPORT = /^(playstop|play|stop|rec|recv|metro)$/;

  let mode = false;   // vrai : cet iPad est une télécommande (aucun son, les gestes partent)
  let target = '';    // sortie choisie ('' = toutes les sorties sauf le SMC)
  const distant = { lecture: false, bpm: 0, seq: -1, t: 0 };
  const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));
  function outs() {
    const L = (typeof MIDI !== 'undefined' && MIDI.outs) || [];
    return target ? L.filter((o) => o.key === target || o.name === target) : L.filter((o) => !/smc/i.test(o.name));
  }
  function emit(msgs, list) { const L = list || outs(); for (const o of L) for (const m of msgs) { try { o.port.send(m); } catch (e) { /* sortie fermée */ } } return L.length; }

  // ---- table étendue : numéro par nom, annoncé avant usage ----
  const X = { num: new Map(), dit: new Map(), next: 1 };
  const nrpn = (n) => [[0xB0 | CHX, 99, (n >> 7) & 127], [0xB0 | CHX, 98, n & 127]];
  function messagesX(id, v01, dit) {
    let n = X.num.get(id); if (n == null) { n = X.next++ & 0x3FFF; X.num.set(id, n); }
    const m = [], now = performance.now();
    if (now - (dit.get(id) || -1e9) > 4000) { m.push(...nrpn(n)); for (const ch of id) m.push([0xB0 | CHX, 102, ch.charCodeAt(0) & 127]); m.push([0xB0 | CHX, 103, 0]); dit.set(id, now); }
    const v = Math.round(clamp01(v01) * 16383);
    m.push(...nrpn(n), [0xB0 | CHX, 6, v >> 7], [0xB0 | CHX, 38, v & 127]);
    return m;
  }
  // ---- envoi : la table fixe si le nom y est, sinon la table étendue ----
  function send(id, v) {
    if (id in CC) return emit([[0xB0 | CH, CC[id], Math.round(clamp01(v == null ? 1 : v) * 127)]]) > 0;
    if (id in NOTE) { const on = v !== false && v !== 0; return emit([[on ? 0x90 | CH : 0x80 | CH, NOTE[id], on ? 100 : 0]]) > 0; }
    const val = v === false ? 0 : v === true || v == null ? 1 : Math.max(1 / 16383, clamp01(v));
    return emit(messagesX(id, val, X.dit)) > 0;
  }

  // ---- réception (appelée par midi.js avec l'entrée x) : true = message pris ----
  const R = new Map();   // par appareil : { n, msb, buf, defs: Map(numéro → nom) }
  let retour = null;     // appareil qui nous pilote (pour lui renvoyer l'état)
  function recv(data, x) {
    const ch = data[0] & 15, st = data[0] & 0xF0, d1 = data[1] | 0, d2 = data[2] | 0;
    if (ch === CHX && st === 0xB0) {
      const key = (x && x.phys) || '?'; let r = R.get(key); if (!r) { r = { n: 0, msb: 0, buf: '', defs: new Map() }; R.set(key, r); }
      if (d1 === 99) { r.n = (d2 << 7) | (r.n & 127); r.buf = ''; return true; }
      if (d1 === 98) { r.n = (r.n & ~127) | d2; return true; }
      if (d1 === 102) { if (r.buf.length < 64) r.buf += String.fromCharCode(d2); return true; }
      if (d1 === 103) { if (r.buf) r.defs.set(r.n, r.buf); r.buf = ''; return true; }
      if (d1 === 6) { r.msb = d2; return true; }
      if (d1 === 38) { const id = r.defs.get(r.n); if (id) recvX(id, ((r.msb << 7) | d2) / 16383, x); return true; }
      return false;
    }
    if (ch !== CH || ST.netIn === false || mode) return false;
    if (st === 0xB0 && ccId[d1]) { noterPilote(x); apply(ccId[d1], d2 / 127); return true; }
    if ((st === 0x90 || st === 0x80) && ntId[d1]) { noterPilote(x); act(ntId[d1], st === 0x90 && d2 > 0); return true; }
    return false;
  }
  function recvX(id, v, x) {
    // côté télécommande : l'état renvoyé par l'iPad piloté
    if (mode) {
      if (id === 'etat:lecture') distant.lecture = v > 0.5; else if (id === 'etat:seq') distant.seq = Math.round(v * 16) - 1;
      else if (id === 'bpm') { distant.bpm = 40 + v * 200; CTRL.set01('bpm', v, 'net'); }
      distant.t = performance.now(); return;
    }
    if (ST.netIn === false || id.startsWith('etat:')) return;
    noterPilote(x);
    const r = CTRL.resolve(id); if (!r) return;
    if (r.kind === 'act') { if (v <= 0) CTRL.fire(id, false); else CTRL.fire(id, true, v); }
    else if (CTRL.meta(id)) CTRL.set01(id, v, 'net');
  }
  function apply(id, v) {
    if (id.startsWith('djfxx:')) { TB.dj.FX.set(+id.split(':')[1], 1, v); return; }
    CTRL.set01(id, v, 'midi');
  }
  function act(id, on) {
    if (id.startsWith('djfx:')) { if (on) { const k = +id.split(':')[1]; TB.dj.FX.set(k, !TB.dj.FX.on[k]); } return; }
    if (id.startsWith('lay:')) { if (on) { const [, i, k] = id.split(':'); TB.couches.toggle(+i, +k); } return; }
    if (on) CTRL.fire(id, true); else if (/^(recv)$/.test(id)) CTRL.fire(id, false);
  }

  // ---- retour vers la télécommande : lecture, tempo, séquence (au changement, et toutes les 2 s) ----
  const RD = new Map(); let rSig = '', rT = 0;
  function noterPilote(x) { if (x && x.phys) retour = { phys: x.phys, t: performance.now() }; }
  function renvoyer() {
    if (mode || !retour || performance.now() - retour.t > 60000) return;
    const L = ((typeof MIDI !== 'undefined' && MIDI.outs) || []).filter((o) => o.phys === retour.phys); if (!L.length) return;
    const lec = TB.playing ? 1 : 0, bpm = CTRL.get01('bpm'), seq = TB.bank ? TB.bank.slot : -1, s = lec + '|' + bpm.toFixed(4) + '|' + seq, now = performance.now();
    if (s === rSig && now - rT < 2000) return; rSig = s; rT = now;
    emit([...messagesX('etat:lecture', lec, RD), ...messagesX('bpm', bpm, RD), ...messagesX('etat:seq', (seq + 1) / 16, RD)], L);
  }
  setInterval(renvoyer, 100);

  // ---- en télécommande, chaque geste part vers l'iPad piloté ----
  const o1 = CTRL.set01, o2 = CTRL.fire, o3 = CTRL.reset, o4 = CTRL.setValue;
  CTRL.set01 = function (id, x, src) { const r = o1.apply(this, arguments); if (mode && src !== 'net' && src !== 'auto' && !VUE.test(id)) send(id, x); return r; };
  CTRL.fire = function (id, on, vel) {
    if (mode && !VUE.test(id)) { send(id, on === false ? false : vel == null ? true : vel); if (TRANSPORT.test(id)) { CTRL.emit('state', id); return; } }
    return o2.apply(this, arguments);
  };
  // valeur par défaut (double tap) et valeur posée directement : on envoie la valeur obtenue
  CTRL.reset = function (id) { const r = o3.apply(this, arguments); if (mode && !VUE.test(id) && CTRL.meta(id)) send(id, CTRL.get01(id)); return r; };
  CTRL.setValue = function (id) { const r = o4.apply(this, arguments); if (mode && !VUE.test(id) && CTRL.meta(id)) send(id, CTRL.get01(id)); return r; };

  // ---- pas du motif venus d'une télécommande : pas:<piste>:<pas> (valeur = allumé), pasacc:<piste>:<pas> (valeur = accent) ----
  function pas(r, on, acc) {
    const i = Math.max(0, Math.min(7, +r.arg | 0)), k = Math.max(0, Math.min(63, +r.arg2 | 0)), T = TB.S.pat.t[i], st = T.s[k];
    if (acc) { if (on !== false) { st.on = 1; st.acc = 1; } else st.acc = 0; }
    else { if (on !== false && k >= T.len) { T.len = Math.min(64, Math.ceil((k + 1) / 8) * 8); TB.seq.resync(i); } st.on = on !== false ? 1 : 0; if (!st.on) st.acc = 0; }
    CTRL.emit('pattern', i); CTRL.commitSoon(300);
  }
  CTRL.ext('pas', { fire: (r, on) => pas(r, on, false), label: (r) => 'PAS ' + ((+r.arg2 | 0) + 1) + ' DE T' + ((+r.arg | 0) + 1) });
  CTRL.ext('pasacc', { fire: (r, on) => pas(r, on, true), label: (r) => 'ACCENT DU PAS ' + ((+r.arg2 | 0) + 1) + ' DE T' + ((+r.arg | 0) + 1) });

  // ---- mode télécommande : le son est coupé ici (s'il avait démarré) ; sans télécommande, il revient ----
  function setMode(on) {
    on = !!on; if (on === mode) return; mode = on; X.dit.clear();
    if (TB.ctx) { if (on) TB.ctx.suspend().catch(() => {}); else TB.ctx.resume().catch(() => {}); }
    else if (!on && !document.getElementById('start')) TB.init().then(() => TB.ctx && TB.ctx.resume()).catch(() => {});   // le son démarre en quittant la télécommande
    CTRL.emit('state', 'net');
  }
  function setTarget(k) { target = k || ''; ST.netOut = target; CTRL.saveSoon(); CTRL.emit('state', 'net'); }
  // une sortie existe-t-elle pour piloter ?
  const pret = () => outs().length > 0;
  return { CC, NOTE, CHX, can: (id) => id in CC || id in NOTE, send, recv, setMode, setTarget, pret, distant,
    get target() { return target; }, get remote() { return mode; }, get pilote() { return !!retour && performance.now() - retour.t < 60000; } };
})();
