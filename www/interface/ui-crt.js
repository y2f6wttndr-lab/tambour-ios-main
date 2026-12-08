/* TAMBOUR·5 — interface : STYLE D'ÉCRAN « CRT 80 » (vieux tube cathodique sous un verre épais).
 * Le verre bombé, sa lunette et ses reflets viennent du rendu 3D img/3d/ecran-crt.webp posé par-dessus l'écran
 * (en MODE 4 PISTES, étiré en 9 morceaux pour l'écran carré : coins, lunette et reflet gardent leurs proportions).
 * Par-dessus, un calque renforce le verre sur tout son contour carré : arête vive, lueur qui fait le tour du bord,
 * bande de réfraction, deuxième arête à l'intérieur, coins qui accrochent la lumière.
 * Sous le verre, des calques fixes : lignes de balayage (ou pixels en 8 BITS), bords du tube assombris, franges de couleur,
 * bande de balayage qui descend lentement. Rien à recalculer pendant le jeu.
 * Réglage : RÉGLAGES › PAGES DU SMC › STYLE DE L'ÉCRAN.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const CRT = (() => {
  'use strict';
  function apply() {
    const R = document.documentElement, crt = ST.ecranStyle !== 'classique';
    R.classList.toggle('crt80', crt); R.classList.toggle('e8', ST.ecran === '8 BITS');
    // bande de balayage : un calque par écran d'édition (il ne bloque aucun geste)
    if (crt) document.querySelectorAll('.ed-inner').forEach((el) => { if (!el.querySelector(':scope > .ed-roll')) { const b = document.createElement('div'); b.className = 'ed-roll'; el.append(b); } });
    // épaisseur du verre, bord bombé et grand reflet : par-dessus le rendu 3D
    if (crt) document.querySelectorAll('.edit').forEach((el) => { if (!el.querySelector(':scope > .ed-verre')) { const v = document.createElement('div'); v.className = 'ed-verre'; el.append(v); } });
  }
  return { apply };
})();
