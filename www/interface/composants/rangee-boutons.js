/* TAMBOUR·5 — nouvelle interface : RANGÉE de huit boutons poussoirs à voyant RGB (sous l'écran, maquettes validées).
 * Capuchons crème numérotés 1 à 8, un petit voyant au-dessus de chacun. Le voyant prend la couleur du pad (éteint = pad vide,
 * blanc = pad choisi, clignote = pad joué). Chaque bouton a une cible CTRL : il s'apprend au MIDI comme le reste.
 * KIT.rangee({ etat, down, up, id }) : etat(j) → { couleur (CSS), plein, sel, joue } ; down(j) / up(j) ; id(j) → cible CTRL.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.rangee = (o) => {
  'use strict';
  const { h, press } = UI;
  const el = h('div', { class: 'kit-rangee' }), bs = [];
  for (let j = 0; j < 8; j++) {
    const led = h('i', { class: 'kit-led' }), b = h('button', { class: 'kit-pous', 'aria-label': 'Bouton ' + (j + 1) }, String(j + 1));
    press(b, { down: () => o.down(j), up: () => o.up(j), id: o.id ? () => o.id(j) : null });
    el.append(h('div', { class: 'kit-pous-c' }, led, b)); bs.push({ b, led, sig: '' });
  }
  return {
    el,
    sync() {
      for (let j = 0; j < 8; j++) {
        const x = bs[j], e = o.etat(j), s = [e.couleur, e.plein ? 1 : 0, e.sel ? 1 : 0, e.joue ? 1 : 0].join('|'); if (s === x.sig) continue; x.sig = s;
        x.led.style.setProperty('--c', e.couleur || 'transparent'); KIT.cls(x.led, 'plein', e.plein); KIT.cls(x.led, 'sel', e.sel); KIT.cls(x.led, 'joue', e.joue);
      }
    }
  };
};
