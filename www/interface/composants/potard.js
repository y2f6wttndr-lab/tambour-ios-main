/* TAMBOUR·5 — nouvelle interface : POTARD du kit (bouton rotatif avec arc de valeur, libellé, valeur numérique).
 * Lié à une cible CTRL : glisser (vertical) règle, deux doigts ou Maj = fin, double tap = valeur par défaut, appui long =
 * MIDI learn (UI.drag). L'arc et la valeur ne se redessinent que si la valeur change.
 * KIT.potard(id, libellé) : id = cible CTRL (ou fonction qui la rend). Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.potard = (id, label) => {
  'use strict';
  const { h, drag } = UI;
  const getId = typeof id === 'function' ? id : () => id;
  const arc = h('i', { class: 'kit-pot-arc' }), cap = h('i', { class: 'kit-pot-cap' }), v = h('span', { class: 'kit-pot-v' });
  const knob = h('div', { class: 'kit-pot-k', role: 'slider', 'aria-label': label }, arc, cap);
  const el = h('div', { class: 'kit-pot' }, knob, h('span', { class: 'kit-pot-l' }, label), v);
  drag(knob, getId, { axis: 'y', range: 160 });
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
