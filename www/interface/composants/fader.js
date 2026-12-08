/* TAMBOUR·5 — nouvelle interface : FADER du kit (glissière verticale, libellé, valeur numérique, barre de progression).
 * Lié à une cible CTRL comme le potard (UI.drag : glisser, réglage fin, double tap, appui long = MIDI learn).
 * KIT.fader(id, libellé) : id = cible CTRL (ou fonction qui la rend). Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.fader = (id, label) => {
  'use strict';
  const { h, drag } = UI;
  const getId = typeof id === 'function' ? id : () => id;
  const fill = h('i', { class: 'kit-fad-fill' }), cap = h('i', { class: 'kit-fad-cap' }), v = h('span', { class: 'kit-fad-v' });
  const rail = h('div', { class: 'kit-fad-rail', role: 'slider', 'aria-label': label }, fill, cap);
  const el = h('div', { class: 'kit-fad' }, v, rail, h('span', { class: 'kit-fad-l' }, label));
  drag(rail, getId, { axis: 'y', range: 200 });
  let sig = '';
  return {
    el,
    sync() {
      const i = getId(), m = i && CTRL.meta(i);
      if (!m) { if (sig !== '–') { sig = '–'; KIT.txt(v, '—'); KIT.cls(el, 'off', true); } return; }
      const x = CTRL.get01(i), t = CTRL.text(i), s = x.toFixed(3) + t; if (s === sig) return; sig = s;
      el.style.setProperty('--x', x.toFixed(3)); KIT.txt(v, t); KIT.cls(el, 'off', false);
    }
  };
};
