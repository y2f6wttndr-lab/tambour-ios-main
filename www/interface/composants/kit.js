/* TAMBOUR·5 — nouvelle interface : base commune des composants (KIT). Grammaire de l'écran du kit (maquettes validées du
 * sampler) : fond noir chaud, police à points Doto, puces pointillées (choix), boutons à filet (outils), lignes « libellé,
 * barre, valeur » pour les réglages. Chaque composant :
 *   - se construit une fois (aucun redessin au toucher) ;
 *   - se met à jour par sync() en comparant une signature, et ne touche au DOM que si elle a changé ;
 *   - passe ses gestes par UI.press / UI.drag avec un identifiant CTRL (MIDI learn, SMC, bulles d'aide) ;
 *   - ne crée jamais de page SMC (seul pages.js le fait) ;
 *   - prend ses couleurs dans matieres/jetons.css (variables --tb-*).
 * Les autres composants (bandeau-piste.js, tiers-onde.js, matrice.js, rangee-boutons.js, potard.js, fader.js, clavier.js)
 * s'ajoutent à KIT. Licence : GPL-3.0 (voir CREDITS.md).
 */
const KIT = (() => {
  'use strict';
  const { h, press, drag, clamp } = UI;
  // palette des rangées (une couleur par rangée de pads, ordre du kit)
  const PAL = ['magenta', 'orange', 'jaune', 'vert', 'bleu', 'violet', 'rose', 'creme'];
  const col = (r) => 'var(--tb-' + PAL[((r % 8) + 8) % 8] + ')';
  // écrire un texte ou une classe seulement si ça change (pas de travail de mise en page inutile)
  const txt = (el, t) => { t = String(t); if (el.textContent !== t) el.textContent = t; };
  const cls = (el, c, on) => { on = !!on; if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
  const titre = (t) => h('div', { class: 'kit-t' }, t);
  const sec = (t) => h('div', { class: 'kit-sec' }, t);

  // puces : une rangée de choix (un seul allumé). opts = [{ n, v, id? }] ; get() = valeur en cours ; set(v) = choisir
  function puces(opts, get, set, o = {}) {
    const el = h('div', { class: 'kit-puces ' + (o.cls || '') });
    const bs = opts.map((op) => {
      const b = h('button', { class: 'kit-puce', 'aria-label': op.aria || String(op.n) }, op.n);
      press(b, { tap: () => set(op.v), id: op.id || null });
      el.append(b); return { b, v: op.v };
    });
    let sig = null;
    return { el, sync() { const v = get(); if (v === sig) return; sig = v; for (const x of bs) cls(x.b, 'on', x.v === v); }, bs };
  }
  // boutons d'outils : [{ n, id, tap, on? }] ; un bouton peut rester allumé (on())
  function boutons(list, o = {}) {
    const el = h('div', { class: 'kit-btns ' + (o.cls || '') });
    const bs = list.map((x) => {
      const b = h('button', { class: 'kit-btn', 'aria-label': x.aria || x.n }, x.n);
      press(b, { tap: (e) => x.tap(b, e), id: x.id || null });
      el.append(b); return { b, x };
    });
    let sig = '';
    return { el, sync() { const s = bs.map(({ x }) => (x.on && x.on() ? 1 : 0)).join(''); if (s === sig) return; sig = s; bs.forEach(({ b, x }) => cls(b, 'on', x.on && x.on())); } };
  }
  // ligne de réglage : libellé · barre · valeur ; la barre se règle en glissant (horizontal), appui long = MIDI learn
  function ligne(id, label, o = {}) {
    const fill = h('i'), bar = h('div', { class: 'kit-bar', role: 'slider', 'aria-label': label }, fill), v = h('span', { class: 'kit-v' });
    const el = h('div', { class: 'kit-ligne' }, h('span', { class: 'kit-k' }, label), bar, v);
    const getId = typeof id === 'function' ? id : () => id;
    drag(bar, getId, { axis: 'x', range: o.range || 220 });
    let sig = '';
    return {
      el,
      sync() {
        const i = getId(), m = i && CTRL.meta(i);
        if (!m) { if (sig !== '–') { sig = '–'; fill.style.width = '0%'; txt(v, '—'); cls(el, 'off', true); } return; }
        const x = CTRL.get01(i), t = CTRL.text(i), s = x.toFixed(3) + t; if (s === sig) return; sig = s;
        fill.style.width = (clamp(x) * 100).toFixed(1) + '%'; txt(v, t); cls(el, 'off', false);
      }
    };
  }
  // dalle d'écran : le panneau noir du kit (fond, police, filet)
  const dalle = (cls2, ...kids) => h('div', { class: 'kit-dalle ' + (cls2 || '') }, ...kids);
  return { PAL, col, txt, cls, titre, sec, puces, boutons, ligne, dalle, clamp };
})();
