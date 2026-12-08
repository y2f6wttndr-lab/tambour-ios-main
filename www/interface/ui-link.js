/* TAMBOUR·5 — interface : ABLETON LINK (v3, étape 2). Dans l'app iPad seulement (module natif TambourNatif, LinkKit).
 * Une trentaine de fois par seconde : le tempo suit la session Link (et un changement de tempo ici part vers les autres),
 * le séquenceur se cale sur les temps et la mesure (quantum 4, 8 ou 16 temps), et, si la synchro lecture / arrêt est
 * activée dans les réglages Link, ▶ et ■ sont partagés. Un décalage (ms) compense la latence de chaque iPad.
 * Sur PC (Chrome), le module natif n'existe pas : LINK reste « indisponible ici », tout le reste marche.
 * Réglages : RÉGLAGES › SYNCHRO. Le voyant de l'afficheur BPM montre LINK et le nombre d'appareils.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const LINK = (() => {
  'use strict';
  const P = () => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif) || window.TAMBOUR_LINK_ESSAI || null;
  const L = { on: false, st: null, sent: 0, wasPlaying: false, linkPlaying: false, timer: 0, quantum: 4, offset: 0, err: '', busy: false };
  try { const o = JSON.parse(localStorage.getItem('tambour5.link') || '{}'); L.quantum = o.quantum || 4; L.offset = o.offset || 0; L.on = !!o.on; } catch (e) { /* rien */ }
  const keep = () => { try { localStorage.setItem('tambour5.link', JSON.stringify({ quantum: L.quantum, offset: L.offset, on: L.on })); } catch (e) { /* rien */ } };
  const wrap = (x, q) => { x = ((x % q) + q) % q; return x > q / 2 ? x - q : x; };

  async function enable(on) {
    const p = P(); if (!p) { L.err = 'Link n’existe que dans l’app iPad'; return false; }
    try { await p.linkEnable({ on: !!on, quantum: L.quantum }); } catch (e) { L.err = String(e.message || e); return false; }
    L.on = !!on; L.sent = TB.S.bpm; keep(); clearInterval(L.timer); if (L.on) L.timer = setInterval(tick, 33); else L.st = null;
    // [SYNCHRO] désactivé : plus d'autorité de tempo ; activé : l'état natif est confirmé au prochain tick
    if (!L.on) TB.sync.set('link', false); else tick();
    CTRL.emit('state', 'link'); return true;
  }
  async function tick() {
    if (L.busy) return;   // une seule lecture de l'état natif à la fois (pas d'appels en rafale)
    const p = P(); if (!p || !L.on) { TB.sync.set('link', false); return; }
    L.busy = true;
    try {
      let s; try { s = await p.linkState(); } catch (e) { return; } L.st = s;
      const peers = s ? (s.peers | 0) : 0;
      // [SYNCHRO] Ableton Link commande le tempo seulement quand la session est réellement partagée (au moins un pair) ;
      // en solo, l'app est seule maîtresse : TAMBOUR SUIT et le tempo local reprennent la main.
      TB.sync.set('link', L.on && !!(s && s.enabled) && peers > 0);
      if (!s || !s.active || !s.enabled) return;
      // ---- tempo, dans les deux sens (sans pairs, on n'écrase pas le tempo local) ----
      const bpm = TB.S.bpm;
      if (Math.abs(bpm - L.sent) > 0.004) { L.sent = bpm; p.linkSetTempo({ bpm }); }
      else if (peers > 0 && s.tempo && Math.abs(s.tempo - bpm) > 0.004) { TB.setBpm(s.tempo); L.sent = s.tempo; }
      // ---- lecture / arrêt partagés (option des réglages Link) ----
      if (s.startStop) {
        if (s.playing !== L.linkPlaying) { L.linkPlaying = s.playing; if (s.playing && !TB.playing) CTRL.fire('play'); else if (!s.playing && TB.playing) CTRL.fire('stop'); }
        else if (TB.playing !== L.wasPlaying) p.linkSetPlaying({ playing: TB.playing });
      }
      L.wasPlaying = TB.playing; if (!s.startStop) L.linkPlaying = s.playing;
      // ---- temps et mesure : correction de phase BORNÉE (zone morte 0,012 temps, gain 0,5, ±2,5 ms par tick de 33 ms) ----
      // au-delà d'un quart de temps on ne saute pas : la rampe part à la borne et converge ; rien si TAMBOUR ne joue pas.
      const b = TB.transport.beat();
      if (b == null || !TB.playing || !peers) return;
      const q = L.quantum, beatSec = 60 / TB.S.bpm, lp = s.phase + L.offset / 1000 / beatSec, diff = wrap(lp - (b % q), q);
      if (Math.abs(diff) < 0.012) return;
      TB.transport.shift(Math.max(-0.0025, Math.min(0.0025, -diff * beatSec * 0.5)));
    } finally { L.busy = false; }
  }
  async function settings() { const p = P(); if (!p) return false; try { await p.linkSettings(); return true; } catch (e) { return false; } }
  function setQuantum(q) { L.quantum = q; keep(); if (L.on) enable(true); }
  function setOffset(ms) { L.offset = Math.max(-200, Math.min(200, ms | 0)); keep(); }
  async function midiNet(on) { const p = P(); if (!p) return null; try { return await p.midiNetwork(on == null ? {} : { on }); } catch (e) { return null; } }
  // reprise au démarrage si Link était allumé
  setTimeout(() => { if (L.on && P()) enable(true); }, 1500);
  return {
    enable, settings, setQuantum, setOffset, midiNet, tick,
    get available() { return !!P(); }, get on() { return L.on; }, get state() { return L.st; }, get quantum() { return L.quantum; }, get offset() { return L.offset; }, get err() { return L.err; },
    // texte court pour le voyant de l'afficheur BPM
    get badge() { const s = L.st; if (!L.on || !s || !s.enabled) return ''; return 'LINK ' + (s.peers | 0); }
  };
})();
