/* TAMBOUR·5 — nouvelle interface : BANDEAU PISTE (en-tête commun des écrans de piste, maquettes validées).
 * Une ligne : PIÈCE (puce pleine magenta : « PAD 3 », « T6 »…), MODE (puce pointillée : TENU…), RACINE et transposition,
 * puis à droite BANQUE et BPM. Les textes viennent d'une fonction get() qui rend { piece, mode, racine, banque, bpm } ;
 * sync() ne touche au DOM que si un texte change. Toucher une case peut lancer une action (o.tap.piece, o.tap.mode…).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.bandeau = (get, o) => {
  'use strict';
  const { h, press } = UI;
  const f = {
    piece: h('span', { class: 'kit-bd-piece' }), mode: h('span', { class: 'kit-bd-mode' }), racine: h('span', { class: 'kit-bd-txt' }),
    banque: h('span', { class: 'kit-bd-txt kit-bd-d' }), bpm: h('span', { class: 'kit-bd-txt' })
  };
  o = o || {}; const tap = o.tap || {};
  for (const k in f) if (tap[k]) { f[k].classList.add('kit-bd-tap'); press(f[k], { tap: tap[k], id: (o.id && o.id[k]) || null }); }
  const el = h('div', { class: 'kit-bandeau' }, f.piece, f.mode, f.racine, f.banque, f.bpm);
  return {
    el,
    sync() {
      const v = get();
      for (const k in f) { const t = v[k] == null ? '' : String(v[k]); KIT.txt(f[k], t); KIT.cls(f[k], 'vide', !t); }
    }
  };
};
