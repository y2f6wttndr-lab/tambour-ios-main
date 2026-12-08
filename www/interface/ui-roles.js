/* TAMBOUR·5 — interface : RÔLES (v3, étape 1). Un rôle = ce que montre cet iPad : les pages de la barre du bas, les boutons
 * MÉMOIRE / DJ / PADS, l'écran de départ, le mode ÉCO. Rôles fournis (copiables) et rôles perso, rangés dans le grand stockage
 * (document « roles ») ; le rôle en cours est retenu par l'appareil (localStorage) et repris au démarrage.
 * Choisir : RÉGLAGES › RÔLE, ou appui long sur l'afficheur BPM. Les rôles fournis sont les modules de modules.js.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const ROLE = (() => {
  'use strict';
  const KEY = 'tambour5.role';
  // les rôles fournis viennent du registre des modules (modules.js) : un seul endroit dit ce qu'un iPad fait
  const ALL = MODULES.ALL;
  // start : une page (mix, edit…) ou un écran à part (dj, pads, perso, sampler)
  const BUILT = MODULES.roles();
  let mine = [], cur = 'rythme', ready = false;
  const all = () => BUILT.concat(mine);
  const get = (id) => all().find((r) => r.id === id) || BUILT[0];
  const curId = () => cur;
  const isMine = (id) => mine.some((r) => r.id === id);

  async function boot() {
    try { cur = localStorage.getItem(KEY) || 'rythme'; } catch (e) { cur = 'rythme'; }
    try { const d = await TB.lib.doc.get('roles'); if (Array.isArray(d)) mine = d; } catch (e) { /* pas de stockage */ }
    ready = true; apply(cur, { boot: true });
  }
  const persist = () => { TB.lib.doc.put('roles', mine).catch(() => {}); };

  function apply(id, opt = {}) {
    let R = get(id);
    // [4 PISTES] pas sur un iPad de niveau C (télécommande, sans son) : ça se règle sur l'iPad piloté
    if (R.quatre && typeof MODULES !== 'undefined' && MODULES.niveau() === 'C') {
      if (!opt.boot) UI.toast('4 PISTES : PAS SUR CET iPAD (NIVEAU C, TÉLÉCOMMANDE SANS SON) · À RÉGLER SUR L’iPAD PILOTÉ'); if (opt.boot) R = get('mini'); else return;
    }
    cur = R.id; try { localStorage.setItem(KEY, cur); } catch (e) { /* rien */ }
    // [4 PISTES] le rôle allume ses 4 pistes (si toutes tournaient) ; en le quittant, les 8 pistes reviennent
    if (R.quatre && !TB.pistes.actives.some((x) => !x)) { TB.pistes.set([0, 1, 2, 3, 4, 5, 6, 7].map((i) => (R.quatre.includes(i) ? 1 : 0))); ST.quatreAuto = 1; CTRL.saveSoon(); }
    else if (!R.quatre && ST.quatreAuto) { TB.pistes.set(null); ST.quatreAuto = 0; CTRL.saveSoon(); }
    ST.rolePages = R.pages.slice();
    const tabs = document.querySelectorAll('.pgk');
    tabs.forEach((b, k) => { b.style.display = R.pages.includes(ALL[k]) ? '' : 'none'; });
    const show = (sel, on) => { const e = document.querySelector(sel); if (e) e.style.display = on ? '' : 'none'; };
    show('.memk', R.keys.includes('mem')); show('.djk:not(.padk):not(.persok)', R.keys.includes('dj') && TB.dj.on); show('.padk', R.keys.includes('pads')); show('.persok', R.keys.includes('perso'));
    // ÉCO : se règle au démarrage du son (il faut relancer)
    if (!!R.eco !== !!TB.eco.on) {
      TB.eco.set(!!R.eco);
      if (!opt.boot) UI.toast('RÔLE ' + R.n + ' : MODE ÉCO ' + (R.eco ? 'ALLUMÉ' : 'ÉTEINT') + ' AU PROCHAIN DÉMARRAGE (RÉGLAGES › AUDIO › RELANCER)');
    }
    if (R.skin && typeof SKIN !== 'undefined') SKIN.apply(R.skin);
    // [TÉLÉCOMMANDE] rôle télécommande (ou PILOTER PAR choisi à la main) : aucun son ici, les gestes partent par MIDI
    if (typeof NET !== 'undefined') { if (opt.boot) NET.setTarget(ST.netOut || ''); NET.setMode(!!R.remote || !!ST.netMode);
      if (R.remote && !opt.boot && !NET.pret()) UI.toast('TÉLÉCOMMANDE : AUCUNE SORTIE MIDI · RÉGLAGES › MIDI › PILOTER PAR'); }
    if (R.ui && typeof PERSO !== 'undefined' && UI.screens.perso) UI.screens.perso.use(R.ui);
    // [MODULE DJ] coupé : un rôle qui partait sur l'écran DJ part sur le mixeur
    const start = UI.screens[R.start] || PAGES.LIST.includes(R.start) ? R.start : 'mix';
    if (!PAGES.LIST.includes(start) && UI.screens[start]) UI.show(start);
    else if (PAGES.LIST.includes(start)) PAGES.go(start, { quiet: true });
    if (!opt.boot) UI.toast('RÔLE : ' + R.n);
    CTRL.emit('state', 'role');
  }
  function copy(id, name) {
    const R = get(id), n = String(name || R.n + ' (COPIE)').toUpperCase().slice(0, 28);
    const C = Object.assign({}, R, { id: 'r' + Date.now().toString(36), n, d: 'Rôle perso, copié de ' + R.n + '.', pages: R.pages.slice(), keys: R.keys.slice() });
    mine.push(C); persist(); return C;
  }
  function edit(id, o) { const R = mine.find((r) => r.id === id); if (!R) return; Object.assign(R, o); persist(); if (cur === id) apply(id, { boot: true }); }
  function del(id) { mine = mine.filter((r) => r.id !== id); persist(); if (cur === id) apply('rythme'); }
  // pages visibles pour le défilement (SMC ◀ ▶ des pages, ⏪ ■n)
  const pageOK = (id) => !ST.rolePages || ST.rolePages.includes(id);
  // [NIVEAUX] premier démarrage du son sur un iPad de niveau B (estimé ou choisi) : on PROPOSE le mode 4 pistes, une seule fois
  function proposer() {
    try { if (localStorage.getItem('tambour5.p4propose')) return; } catch (e) { return; }
    if (typeof MODULES === 'undefined' || MODULES.niveau() !== 'B' || cur === 'quatre' || (typeof NET !== 'undefined' && NET.remote)) return;
    const dit = (v) => { try { localStorage.setItem('tambour5.p4propose', v); } catch (e) { /* rien */ } UI.closePop(); };
    UI.pop(null, (p) => {
      p.classList.add('wide');
      p.append(UI.h('div', { class: 'pop-t' }, 'CET iPAD : NIVEAU ' + MODULES.NOMS.B), UI.h('div', { class: 'pop-v' }, 'Pour éviter les craquements, TAMBOUR peut ne faire tourner que 4 pistes, chacune avec le moteur de votre choix (batterie, synthé, échantillons…), en mode ÉCO. Rien n’est imposé : vous pourrez changer dans RÉGLAGES › RÔLE.'),
        UI.h('div', { class: 'pop-row' }, UI.pbtn('PASSER EN 4 PISTES', () => { dit('oui'); apply('quatre'); }), UI.pbtn('GARDER LES 8 PISTES', () => dit('non'))));
    });
  }
  return { ALL, BUILT, boot, apply, proposer, copy, edit, del, list: all, get, cur: curId, isMine, pageOK, get ready() { return ready; } };
})();
