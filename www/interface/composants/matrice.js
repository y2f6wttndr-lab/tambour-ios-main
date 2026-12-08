/* TAMBOUR·5 — nouvelle interface : MATRICE de pads (2 × 2 à 8 × 8), maquettes validées.
 * Une couleur par rangée (palette du kit) ; pad plein = couleur pleine et halo ; pad vide = presque noir, contour pointillé ;
 * pad choisi = cadre blanc ; pad joué = point blanc. Les 64 cases sont créées une fois ; changer de taille ne fait que
 * montrer ou cacher des cases. Une seule implémentation pour la banque (écran 1), la matrice plein écran (écran 5) et
 * les pads des autres écrans.
 * KIT.matrice({ n, etat, down, up, long, id }) :
 *   n()        → côté de la matrice (2, 3, 4, 6 ou 8)
 *   etat(k)    → { plein, sel, joue, nom, couleur? } pour la case k (rangée par rangée, en partant du haut à gauche) ;
 *                couleur (CSS) remplace la couleur de la rangée (modes de jeu : gamme, niveaux…)
 *   down(k, vel) / up(k) / long(k) → gestes ; vel = vélocité au toucher (haut du pad = fort, bas = doux) ;
 *   id(k) → cible CTRL de la case (MIDI learn)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.matrice = (o) => {
  'use strict';
  const { h, press } = UI;
  const el = h('div', { class: 'kit-mat' }), cells = [];
  for (let k = 0; k < 64; k++) {
    const nm = h('span', { class: 'kit-pad-n' }), b = h('button', { class: 'kit-pad', 'aria-label': 'Pad ' + (k + 1) }, nm);
    // vélocité au toucher : la hauteur du doigt dans le pad (haut = 1, bas = 0,3), comme une pression
    const vel = (e) => { if (!e || e.clientY == null) return 1; const r = b.getBoundingClientRect(); return Math.max(0.3, Math.min(1, 1 - 0.7 * (e.clientY - r.top) / Math.max(1, r.height))); };
    press(b, { down: (e) => o.down(k, vel(e)), up: () => o.up(k), long: o.long ? () => o.long(k, b) : null, id: o.id ? () => o.id(k) : null });
    el.append(b); cells.push({ b, nm, sig: '' });
  }
  // la matrice reste carrée et tient dans sa boîte (.kit-mat-box) : taille recalculée quand la boîte change de taille
  let ro = null, fw = 0;
  function fit() {
    const p = el.parentElement; if (!p) return; const s = Math.floor(Math.min(p.clientWidth, p.clientHeight)); if (s <= 0 || s === fw) return; fw = s;
    el.style.width = s + 'px'; el.style.height = s + 'px';
  }
  let nSig = 0;
  return {
    el, cells, fit,
    sync() {
      if (!ro && el.parentElement) { if (window.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(el.parentElement); } else ro = 1; }
      if (!fw || ro === 1) fit();
      const n = Math.max(2, Math.min(8, o.n() | 0));
      if (n !== nSig) {
        nSig = n; el.style.setProperty('--n', n); KIT.cls(el, 'petite', n <= 4);
        cells.forEach((c, k) => { const on = k < n * n; c.b.style.display = on ? '' : 'none'; c.def = KIT.col(Math.floor(k / n)); c.sig = ''; });
      }
      for (let k = 0; k < n * n; k++) {
        const c = cells[k], e = o.etat(k), s = (e.plein ? 1 : 0) + '' + (e.sel ? 1 : 0) + (e.joue ? 1 : 0) + (e.nom || '') + '|' + (e.couleur || '');
        if (s === c.sig) continue; c.sig = s; c.b.style.setProperty('--c', e.couleur || c.def);
        KIT.cls(c.b, 'plein', e.plein); KIT.cls(c.b, 'sel', e.sel); KIT.cls(c.b, 'joue', e.joue); KIT.txt(c.nm, n <= 4 ? e.nom || '' : '');
      }
    }
  };
};
