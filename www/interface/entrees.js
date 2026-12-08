/* TAMBOUR·5 — interface : ENTRÉES VIRTUELLES (appareils sans MIDI rendus apprenables).
 * Chaque appareil devient un « appareil MIDI » pour midi.js (MIDI.inject) : le MIDI learn, les affectations, le nom et l'export de
 * surface (RÉGLAGES › MIDI) marchent pour lui comme pour un vrai contrôleur.
 *   CLAVIER USB   les touches du pavé numérique (petits claviers à touches et boutons rotatifs, ex. HCY-K016), Entrée, F13–F24 :
 *                 notes 36 et plus sur le canal 1 (appui = note, relâché = fin de note). Ignoré quand on écrit dans un champ.
 *                 Le pavé numérique n'a pas d'autre rôle dans l'app (les pages sont sur la rangée de chiffres du haut).
 *   MANETTE …     une par manette vue par la page (API Gamepad) : boutons = notes 60 et plus (canal 2), sticks = CC 20–23,
 *                 gâchettes analogiques = CC 28 et 29.
 *   MOUVEMENT …   une par manette dont iOS donne le mouvement (manette Pro de la Switch, par le module natif) : rotation (gyroscope)
 *                 = CC 24–26, accélération (ou gravité) = CC 27, 30, 31 ; 30 lectures par seconde, seulement si l'option est cochée.
 * Options (RÉGLAGES › MIDI › ENTRÉES SANS MIDI) : ST.entrees = { clavier, manettes, mouvement } (les deux premières oui, la dernière non).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const ENTREES = (() => {
  'use strict';
  const NP = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
  const O = () => { if (!ST.entrees || typeof ST.entrees !== 'object') ST.entrees = {}; const o = ST.entrees;
    if (o.clavier == null) o.clavier = true; if (o.manettes == null) o.manettes = true; if (o.mouvement == null) o.mouvement = false; return o; };
  const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
  const appareil = (key, name, jouer) => ({ key, phys: key, name, label: name, jouer });
  const c7 = (v) => Math.max(0, Math.min(127, Math.round(v)));
  const vus = { clavier: 0, manettes: {}, mouvement: {} };     // derniers gestes, pour l'affichage

  // ---------- clavier USB : pavé numérique, Entrée, F13–F24 ----------
  const TOUCHES = ['Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9',
    'NumpadDecimal', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadEnter', 'Enter',
    'F13', 'F14', 'F15', 'F16', 'F17', 'F18', 'F19', 'F20', 'F21', 'F22', 'F23', 'F24'];
  const NOTE_CLAVIER = (code) => { const k = TOUCHES.indexOf(code); return k < 0 ? -1 : code === 'NumpadEnter' ? 51 : k > 16 ? 52 + (k - 17) : 36 + Math.min(k, 15); };
  const CLAVIER = appareil('clavier-usb', 'CLAVIER USB (PAVÉ NUMÉRIQUE)', true);
  const tenues = new Set();
  function touche(e) {
    if (!O().clavier || typeof MIDI === 'undefined') return;
    const t = e.target; if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = NOTE_CLAVIER(e.code); if (n < 0) return;
    e.preventDefault();
    if (e.type === 'keydown') { if (e.repeat || tenues.has(n)) return; tenues.add(n); MIDI.inject([0x90, n, 100], CLAVIER); vus.clavier = performance.now(); }
    else if (tenues.delete(n)) MIDI.inject([0x80, n, 0], CLAVIER);
  }
  window.addEventListener('keydown', touche);
  window.addEventListener('keyup', touche);
  window.addEventListener('blur', () => { for (const n of tenues) MIDI.inject([0x80, n, 0], CLAVIER); tenues.clear(); });

  // ---------- manettes vues par la page (API Gamepad) ----------
  const P = {};   // index de manette → { app, b: [appuyés], a: [CC envoyés] }
  let boucle = 0;
  function lireManettes() {
    boucle = 0;
    if (!O().manettes || !navigator.getGamepads || typeof MIDI === 'undefined') return;
    let l = []; try { l = [...navigator.getGamepads()].filter(Boolean); } catch (e) { return; }
    for (const g of l) {
      let p = P[g.index];
      if (!p || p.id !== g.id) {
        const nom = String(g.id).replace(/\s*\(.*\)\s*$/, '').replace(/\s*Extended Gamepad$/i, '').trim().toUpperCase() || 'MANETTE';
        // même manette rebranchée = même appareil (mêmes affectations) ; deux manettes identiques : la seconde porte « 2 »
        const double = Object.keys(P).some((k) => +k !== g.index && P[k].id === g.id);
        p = P[g.index] = { id: g.id, app: appareil('manette-' + slug(g.id) + (double ? '-2' : ''), 'MANETTE · ' + nom + (double ? ' 2' : ''), false), b: [], a: [] };
      }
      g.buttons.forEach((x, i) => {
        const on = !!x.pressed;
        if (on !== !!p.b[i]) { p.b[i] = on; MIDI.inject(on ? [0x91, 60 + i, 100] : [0x81, 60 + i, 0], p.app); vus.manettes[p.app.key] = performance.now(); }
        if ((i === 6 || i === 7) && x.value != null) {   // gâchettes analogiques ; au repos, rien n'est envoyé avant le premier geste
          const v = c7(x.value * 127), cc = i === 6 ? 28 : 29;
          if (v !== p.a[cc]) { if (p.a[cc] != null || v > 3) MIDI.inject([0xB1, cc, v], p.app); p.a[cc] = v; }
        }
      });
      g.axes.slice(0, 4).forEach((x, i) => {
        const v = c7((x + 1) * 63.5), cc = 20 + i;
        if (p.a[cc] == null || Math.abs(v - p.a[cc]) >= 1) { if (p.a[cc] != null || Math.abs(x) > 0.1) { MIDI.inject([0xB1, cc, v], p.app); vus.manettes[p.app.key] = performance.now(); } p.a[cc] = v; }
      });
    }
    if (l.length) boucle = requestAnimationFrame(lireManettes);
  }
  const lancer = () => { if (!boucle) boucle = requestAnimationFrame(lireManettes); };
  window.addEventListener('gamepadconnected', lancer);
  window.addEventListener('gamepaddisconnected', (e) => {
    const p = P[e.gamepad.index]; if (!p) return;
    p.b.forEach((on, i) => { if (on) MIDI.inject([0x81, 60 + i, 0], p.app); });   // boutons tenus relâchés
    delete P[e.gamepad.index];
  });

  // ---------- mouvement des manettes (module natif, GameController) ----------
  const MV = {};   // nom de manette → { app, cc: [] }
  let sonde = 0, enCours = false, allumes = false;
  async function lireMouvement() {
    const N = NP(); if (enCours || !N || !N.manettesEtat) return;
    enCours = true;
    try {
      const l = (await N.manettesEtat({ mouvement: true })).liste || []; allumes = true;
      for (const m of l) {
        if (!m.mesure) continue;
        let o = MV[m.nom]; if (!o) o = MV[m.nom] = { app: appareil('mouvement-' + slug(m.nom), 'MOUVEMENT · ' + String(m.nom).toUpperCase(), false), cc: [] };
        const r = m.mesure.rotation || [], a = m.mesure.gravite || m.mesure.acceleration || [];
        const vals = [[24, r[0], 6], [25, r[1], 6], [26, r[2], 6], [27, a[0], 1.5], [30, a[1], 1.5], [31, a[2], 1.5]];   // rad/s ±6, g ±1,5
        for (const [cc, x, pleine] of vals) {
          if (x == null) continue;
          const v = c7(63.5 + Math.max(-1, Math.min(1, x / pleine)) * 63.5);
          if (v !== o.cc[cc]) { o.cc[cc] = v; MIDI.inject([0xB1, cc, v], o.app); vus.mouvement[o.app.key] = performance.now(); }
        }
      }
    } catch (e) { /* module natif ancien : pas de mouvement */ }
    enCours = false;
  }
  function mouvement() {
    const on = O().mouvement && !document.hidden && !!NP() && !!NP().manettesEtat;
    if (on && !sonde) sonde = setInterval(lireMouvement, 33);
    if (!on && sonde) { clearInterval(sonde); sonde = 0; if (allumes) { allumes = false; try { NP().manettesArreter(); } catch (e) { /* rien */ } } }
  }
  document.addEventListener('visibilitychange', mouvement);
  setTimeout(mouvement, 2000);   // après le chargement des réglages gardés (UI.boot)

  // ---------- options (RÉGLAGES › MIDI) ----------
  function regler(k, v) {
    const o = O(); o[k] = !!v; CTRL.saveSoon();
    if (k === 'manettes' && v) lancer();
    if (k === 'mouvement') mouvement();
  }

  return { regler, get options() { return O(); }, get vus() { return vus; }, NOTE_CLAVIER, appareils: { clavier: CLAVIER } };
})();
