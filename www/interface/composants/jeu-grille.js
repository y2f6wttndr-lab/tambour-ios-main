/* TAMBOUR·5 — nouvelle interface : JEU DE LA GRILLE (modes des pads, façon MPC / Maschine).
 *   PADS       chaque case joue un pad (l'écran hôte dit lequel)
 *   16 LEVELS  le pad choisi réparti sur 16 niveaux : VÉLOCITÉ, ACCORD (−8 à +7 demi-tons) ou FILTRE
 *   GAMME      chaque case joue une note de la gamme de la piste (racine maîtresse de la piste, sinon celle de la séquence)
 *   ACCORD     chaque case joue l'accord du degré (triade ou accord de 7e, dans la gamme)
 *   ARPÈGE     comme ACCORD, mais l'arpège de la piste égrène l'accord tenu (TB.arp : sens et vitesse)
 *   FULL LEVEL (bouton à part) : vélocité maximale, quel que soit le doigt ou le contrôleur MIDI.
 * Disposition des modes mélodiques et des niveaux : en partant du bas à gauche ; une rangée plus haut = 3 degrés plus haut
 * (une quarte) sur les grilles de 6 et 8, la rangée suivante sur les grilles de 2 à 4.
 * KIT.jeu({ piste, n, pad: { etat, down, up }, niveau: { on, off, couleur, plein }, avant }) :
 *   piste() → piste jouée ; n() → côté de la grille ; pad.* : mode PADS (écran hôte) ; niveau.on(k, L, quoi, vel) / off(k) :
 *   16 LEVELS (l'hôte joue son pad choisi avec la valeur du niveau) ; avant(mode, ancien) : l'hôte prépare la piste.
 * Réglages dans ST.jeu ; cibles CTRL « jeu:… » (apprenables). Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.jeu = (o) => {
  'use strict';
  const MODES = [['pads', 'PADS'], ['niv', '16 LEVELS'], ['gamme', 'GAMME'], ['accord', 'ACCORD'], ['arpege', 'ARPÈGE']];
  const NIV = [['vel', 'VÉLOCITÉ'], ['tune', 'ACCORD'], ['cut', 'FILTRE']];
  const MELO = (m) => m === 'gamme' || m === 'accord' || m === 'arpege';
  const J = () => { if (!ST.jeu || typeof ST.jeu !== 'object') ST.jeu = {}; const j = ST.jeu;
    if (!MODES.some((x) => x[0] === j.mode)) j.mode = 'pads'; if (!NIV.some((x) => x[0] === j.niv)) j.niv = 'vel'; if (j.acc !== 4) j.acc = 3; j.full = j.full ? 1 : 0; return j; };
  const vel = (v) => (J().full ? 1 : Math.max(0.05, Math.min(1, v == null ? 1 : v)));
  // ---- géométrie : case k (rangée par rangée depuis le haut) → position depuis le bas à gauche ----
  const rb = (k, n) => n - 1 - Math.floor(k / n), col = (k, n) => k % n;
  const idx = (k, n) => rb(k, n) * n + col(k, n);
  const deg = (k, n) => rb(k, n) * (n <= 4 ? n : 3) + col(k, n);
  const level = (k, n) => { const N = n * n; return N >= 16 ? Math.floor(idx(k, n) * 16 / N) : Math.round(idx(k, n) * 15 / Math.max(1, N - 1)); };
  const lvlVal = (L, quoi) => (quoi === 'vel' ? (L + 1) / 16 : quoi === 'tune' ? L - 8 : 0.15 + 0.85 * L / 15);
  const lvlTxt = (L, quoi) => { const v = lvlVal(L, quoi); return quoi === 'vel' ? 'V ' + Math.round(v * 127) : quoi === 'tune' ? (v > 0 ? '+' : '') + v + ' DT' : 'F ' + Math.round(v * 100); };
  // ---- gamme de la piste ----
  function gamme() {
    const T = TB.tonal.get(), kv = TB.S.kit.v[o.piste()], sc = (TB.tonal.SCALES[T.sc] || TB.tonal.SCALES[0]).i;
    return { sc, R: kv.mr == null ? T.root | 0 : kv.mr };
  }
  const noteDeg = (d, G) => { const L = G.sc.length; return 12 * (4 + (ST.kbOct | 0)) + G.R + G.sc[((d % L) + L) % L] + 12 * Math.floor(d / L); };
  const notesOf = (d, G) => (J().mode === 'gamme' ? [noteDeg(d, G)] : (J().acc === 4 ? [0, 2, 4, 6] : [0, 2, 4]).map((x) => noteDeg(d + x, G)));
  const NN = () => TB.tonal.NOTES;
  const nom = (n) => NN()[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
  function nomAccord(ns) {
    const a = ns[1] - ns[0], b = ns[2] - ns[0], c = ns[3] != null ? ns[3] - ns[0] : null;
    let q = a === 4 && b === 7 ? '' : a === 3 && b === 7 ? 'm' : a === 3 && b === 6 ? '°' : a === 4 && b === 8 ? '+' : 'sus';
    if (c != null) q += c === 11 ? (q === 'm' ? '(M7)' : 'M7') : c === 10 ? (q === '°' ? 'ø' : '7') : c === 9 ? '7' : '';
    return NN()[ns[0] % 12] + q;
  }
  // ---- jouer ----
  const held = new Map();   // case → { quoi, i, notes, rec }
  function down(k, v) {
    const m = J().mode, n = o.n(), vv = vel(v);
    if (held.has(k)) up(k);
    if (m === 'pads') { o.pad.down(k, vv); held.set(k, { quoi: 'pad' }); return; }
    if (m === 'niv') { const L = level(k, n); o.niveau.on(k, L, J().niv, J().niv === 'vel' && !J().full ? lvlVal(L, 'vel') : vv, lvlVal(L, J().niv)); held.set(k, { quoi: 'niv' }); return; }
    const i = o.piste(); if (!TB.ctx) return;
    if (TB.KIND[i] === 'drum') { UI.toast('GAMME, ACCORD, ARPÈGE : CHOISIR UNE PISTE SYNTHÉ OU SAMPLER (T5 À T8)'); return; }
    const notes = notesOf(deg(k, n), gamme());
    for (const x of notes) TB.noteOn(i, x, vv);
    held.set(k, { quoi: 'note', i, notes, rec: CTRL.record(i, notes[0], vv) });   // un pas ne garde qu'une note : la fondamentale
  }
  function up(k) {
    const h = held.get(k); if (!h) return; held.delete(k);
    if (h.quoi === 'pad') o.pad.up(k); else if (h.quoi === 'niv') o.niveau.off(k);
    else { for (const x of h.notes) TB.noteOff(h.i, x); if (h.rec) CTRL.recordEnd(h.rec); }
  }
  function stopAll() { for (const k of [...held.keys()]) up(k); }
  // ---- changer de mode : l'arpège de la piste s'allume en ARPÈGE et revient comme avant en sortant ----
  function setMode(m) {
    const j = J(), prev = j.mode; if (m === prev) return; stopAll();
    const i = o.piste();
    if (prev === 'arpege' && TB.KIND[i] !== 'drum') TB.arp.set(i, { on: j.arpAvant ? 1 : 0 });
    if (m === 'arpege' && TB.KIND[i] !== 'drum') { j.arpAvant = TB.arp.get(i).on ? 1 : 0; TB.arp.set(i, { on: 1 }); }
    j.mode = m; if (o.avant) o.avant(m, prev);
    UI.toast('GRILLE : ' + MODES.find((x) => x[0] === m)[1] + (MELO(m) ? ' · T' + (i + 1) + ' ' + TB.NAMES[i] : ''));
  }
  // ---- cibles CTRL : jeu:mode:<m> jeu:full jeu:niv:<q> jeu:acc:<3|4> jeu:arpm:<k> jeu:arpr:<k> ----
  CTRL.ext('jeu', {
    fire(r, on) {
      if (on === false) return; const j = J(), a = r.arg, b = r.arg2, i = o.piste();
      if (a === 'mode') setMode(b);
      else if (a === 'full') { j.full = j.full ? 0 : 1; UI.toast(j.full ? 'FULL LEVEL : VÉLOCITÉ MAXIMALE' : 'FULL LEVEL COUPÉ : VÉLOCITÉ DU DOIGT ET DU CONTRÔLEUR'); }
      else if (a === 'niv') { stopAll(); j.niv = b; }
      else if (a === 'acc') { stopAll(); j.acc = +b === 4 ? 4 : 3; }
      else if ((a === 'arpm' || a === 'arpr') && TB.KIND[i] !== 'drum') {
        const L = a === 'arpm' ? TB.arp.MODES : TB.arp.RATES, key = a === 'arpm' ? 'mode' : 'rate', cur = TB.arp.get(i)[key] | 0;
        const v = b === '+1' ? (cur + 1) % L.length : b === '-1' ? (cur + L.length - 1) % L.length : Math.max(0, Math.min(L.length - 1, +b | 0));
        TB.arp.set(i, { [key]: v });
      }
      CTRL.saveSoon();
    },
    label(r) {
      const a = r.arg, b = r.arg2;
      if (a === 'mode') return 'GRILLE · ' + (MODES.find((x) => x[0] === b) || ['', b])[1];
      if (a === 'full') return 'GRILLE · FULL LEVEL';
      if (a === 'niv') return 'GRILLE · 16 LEVELS : ' + (NIV.find((x) => x[0] === b) || ['', b])[1];
      if (a === 'acc') return 'GRILLE · ' + (+b === 4 ? 'ACCORDS DE 7E' : 'TRIADES');
      if (a === 'arpm') return 'ARPÈGE · SENS ' + (b === '+1' ? 'SUIVANT' : b === '-1' ? 'PRÉCÉDENT' : TB.arp.MODES[+b | 0] || '');
      if (a === 'arpr') return 'ARPÈGE · VITESSE ' + (b === '+1' ? 'SUIVANTE' : b === '-1' ? 'PRÉCÉDENTE' : TB.arp.RATES[+b | 0] || '');
      return 'GRILLE';
    }
  });
  // ---- barre de réglages du jeu (une par vue qui montre la grille) ----
  function barre() {
    const { h } = UI, i = () => o.piste();
    const modes = KIT.puces(MODES.map(([v, n]) => ({ n, v, id: 'jeu:mode:' + v })), () => J().mode, (v) => CTRL.fire('jeu:mode:' + v));
    const full = KIT.boutons([{ n: 'FULL LEVEL', id: 'jeu:full', tap: () => CTRL.fire('jeu:full'), on: () => !!J().full }]);
    const niv = KIT.puces(NIV.map(([v, n]) => ({ n, v, id: 'jeu:niv:' + v })), () => J().niv, (v) => CTRL.fire('jeu:niv:' + v));
    const acc = KIT.puces([{ n: 'TRIADES', v: 3, id: 'jeu:acc:3' }, { n: '7E', v: 4, id: 'jeu:acc:4' }], () => J().acc, (v) => CTRL.fire('jeu:acc:' + v));
    // sens et vitesse de l'arpège : un bouton qui fait défiler (la ligne garde la même hauteur, la grille ne bouge pas)
    const cyc = (a, lbl) => { const b = h('button', { class: 'kit-btn' }); UI.press(b, { tap: () => CTRL.fire('jeu:' + a + ':+1'), id: 'jeu:' + a + ':+1' }); return { el: b, sync() { const x = TB.KIND[i()] === 'drum' ? null : TB.arp.get(i()); KIT.txt(b, lbl + ' ' + (x ? (a === 'arpm' ? TB.arp.MODES[x.mode | 0] : TB.arp.RATES[x.rate | 0]) : '—')); } }; };
    const arpm = cyc('arpm', 'SENS'), arpr = cyc('arpr', 'VITESSE');
    const sous = h('div', { class: 'kit-jeu-sous' }, niv.el, acc.el, arpm.el, arpr.el);
    const el = h('div', { class: 'kit-jeu' }, h('div', { class: 'kit-jeu-l' }, modes.el, full.el), sous);
    let sig = '';
    return {
      el,
      sync() {
        modes.sync(); full.sync();
        const m = J().mode; if (m !== sig) { sig = m; niv.el.style.display = m === 'niv' ? '' : 'none'; acc.el.style.display = m === 'accord' || m === 'arpege' ? '' : 'none';
          arpm.el.style.display = arpr.el.style.display = m === 'arpege' ? '' : 'none'; KIT.cls(sous, 'vide', m === 'pads' || m === 'gamme'); }
        if (m === 'niv') niv.sync(); else if (m === 'accord') acc.sync(); else if (m === 'arpege') { acc.sync(); arpm.sync(); arpr.sync(); }
      }
    };
  }
  return {
    MODES, J, barre, down, up, stopAll, setMode, melodique: () => MELO(J().mode),
    // affichage d'une case
    etat(k) {
      const m = J().mode, n = o.n(), joue = held.has(k);
      if (m === 'pads') return o.pad.etat(k);
      if (m === 'niv') { const L = level(k, n); return { plein: o.niveau.plein(), couleur: o.niveau.couleur(), sel: false, joue, nom: lvlTxt(L, J().niv) }; }
      const G = gamme(), d = deg(k, n), L = G.sc.length, ns = notesOf(d, G);
      return { plein: true, sel: false, joue, couleur: ((d % L) + L) % L === 0 ? 'var(--tb-magenta)' : 'var(--tb-violet)', nom: m === 'gamme' ? nom(ns[0]) : nomAccord(ns) };
    }
  };
};
