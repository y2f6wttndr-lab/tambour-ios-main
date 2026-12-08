/* TAMBOUR·5 — interface : ESSAI MANETTES (RÉGLAGES › ESSAI MANETTES). Étape 0 du module contrôles externes :
 * on regarde ce que l'appareil voit des manettes (Joy-Con…) et des petits claviers USB (HCY-K016) avant d'écrire le vrai module.
 * Rien ici ne change le son ni les affectations : on observe seulement.
 *   MANETTES iOS     ce que voit GameController, par le module natif : nom, profil, mouvement (accéléromètre, gyroscope) oui ou non,
 *                    puis (SUIVRE) l'état lu 20 fois par seconde : boutons appuyés, axes, mesures du mouvement.
 *   MANETTES PAGE    ce que voit la page par l'API Gamepad (navigator.getGamepads) : boutons et axes.
 *   CLAVIER          chaque touche reçue (key, code). Pendant l'écoute, les touches ne commandent plus l'app (1–6, espace…) ;
 *                    l'écoute s'arrête toute seule dès qu'on quitte la section.
 *   MIDI             les appareils MIDI vus et les derniers messages (résumé du moniteur de RÉGLAGES › MIDI).
 *   RAPPORT          tout ce qui a été vu, en texte, à copier et à coller dans la conversation.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const MANETTES = (() => {
  'use strict';
  const NP = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
  const ABSENT = 'MODULE NATIF ABSENT (PC, OU APP PAS ENCORE RECOMPILÉE)';
  const MAXL = 40;
  const R = { natif: null, natifErreur: '', suivi: false, entrees: [], axesVus: [], mouvement: null, nbMouvement: 0, pads: {}, touches: [], evenements: [] };
  const push = (a, x) => { a.push(x); if (a.length > MAXL) a.splice(0, a.length - MAXL); };
  const heure = () => new Date().toISOString().slice(11, 19);
  const r3 = (x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x);
  const ouiNon = (x) => (x == null ? '—' : x ? 'OUI' : 'NON');
  let vu = 0;                                            // dernière image où la section était à l'écran
  const visible = () => performance.now() - vu < 600;

  // ---------- clavier : écoute en phase de capture, avant les raccourcis de l'app ----------
  let ecoute = false;
  function touche(e) {
    if (!ecoute) return;
    if (!visible()) { ecoute = false; return; }          // section quittée : l'app retrouve ses touches
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'keydown' && e.repeat) return;
    const mod = (e.metaKey ? 'CMD ' : '') + (e.ctrlKey ? 'CTRL ' : '') + (e.altKey ? 'ALT ' : '') + (e.shiftKey ? 'MAJ' : '');
    push(R.touches, { t: heure(), quoi: e.type === 'keydown' ? 'APPUI' : 'LÂCHER', key: e.key, code: e.code, keyCode: e.keyCode, mod: mod.trim() });
  }
  window.addEventListener('keydown', touche, true);
  window.addEventListener('keyup', touche, true);

  // ---------- manettes vues par la page (API Gamepad) ----------
  window.addEventListener('gamepadconnected', (e) => push(R.evenements, heure() + ' PAGE : MANETTE BRANCHÉE · ' + e.gamepad.id));
  window.addEventListener('gamepaddisconnected', (e) => push(R.evenements, heure() + ' PAGE : MANETTE DÉBRANCHÉE · ' + e.gamepad.id));
  function lirePads() {
    if (!navigator.getGamepads) return 'API GAMEPAD ABSENTE DE CETTE PAGE';
    let l = [];
    try { l = [...navigator.getGamepads()].filter(Boolean); } catch (e) { return 'API GAMEPAD : ' + e.message; }
    if (!l.length) return 'AUCUNE MANETTE VUE PAR LA PAGE · APPUYEZ SUR UN BOUTON DE LA MANETTE';
    return l.map((g) => {
      const P = R.pads[g.id] || (R.pads[g.id] = { id: g.id, mapping: g.mapping || '', boutons: g.buttons.length, axes: g.axes.length, appuyes: [], axesBouges: [] });
      const b = [];
      g.buttons.forEach((x, i) => { if (x.pressed) { b.push(i); if (!P.appuyes.includes(i)) P.appuyes.push(i); } });
      g.axes.forEach((x, i) => { if (Math.abs(x) > 0.5 && !P.axesBouges.includes(i)) P.axesBouges.push(i); });
      return g.id + ' · ' + (g.mapping || 'SANS PROFIL STANDARD') + ' · ' + g.buttons.length + ' BOUTONS · ' + g.axes.length + ' AXES'
        + '\n  APPUYÉS : ' + (b.join(' ') || '—') + '  (DÉJÀ VUS : ' + (P.appuyes.join(' ') || '—') + ')'
        + '\n  AXES : ' + g.axes.map((x) => x.toFixed(2)).join('  ');
    }).join('\n');
  }

  // ---------- manettes vues par iOS (module natif, GameController) : la page lit l'état 20 fois par seconde ----------
  let sonde = 0, enCours = false, avant = {};
  function majListe(l) {
    const a = (R.natif || []).map((m) => m.nom), n = l.map((m) => m.nom);
    if (R.natif) {
      n.filter((x) => !a.includes(x)).forEach((x) => push(R.evenements, heure() + ' iOS : MANETTE BRANCHÉE · ' + x));
      a.filter((x) => !n.includes(x)).forEach((x) => push(R.evenements, heure() + ' iOS : MANETTE DÉBRANCHÉE · ' + x));
    }
    R.natif = l;
  }
  function lireEtat(l) {
    majListe(l);
    for (const m of l) {
      const a = avant[m.nom] || [], n = m.appuyes || [];
      n.filter((b) => !a.includes(b)).forEach((b) => push(R.entrees, heure() + ' ' + m.nom + ' · ' + b + ' APPUI'));
      a.filter((b) => !n.includes(b)).forEach((b) => push(R.entrees, heure() + ' ' + m.nom + ' · ' + b + ' LÂCHÉ'));
      avant[m.nom] = n;
      Object.keys(m.axes || {}).forEach((k) => { const x = m.nom + ' · ' + k; if (!R.axesVus.includes(x)) R.axesVus.push(x); });
      if (m.mesure) { R.mouvement = Object.assign({ nom: m.nom }, m.mesure); R.nbMouvement++; }
    }
  }
  async function lister() {
    const P = NP();
    if (!P || !P.manettes) { R.natifErreur = ABSENT; return; }
    try { majListe((await P.manettes()).liste || []); R.natifErreur = ''; } catch (e) { R.natifErreur = e.message || String(e); }
  }
  async function suivre(on) {
    const P = NP();
    if (!P || !P.manettesEtat) { R.natifErreur = ABSENT; return false; }
    clearInterval(sonde); sonde = 0;
    if (!on) {
      R.suivi = false; avant = {};
      try { await P.manettesArreter(); } catch (e) { /* rien à éteindre */ }
      return true;
    }
    R.suivi = true; R.natifErreur = '';
    sonde = setInterval(async () => {
      if (!visible()) { suivre(false); return; }                 // section quittée : on arrête de lire et on éteint les capteurs
      if (enCours) return;
      enCours = true;
      try { lireEtat((await P.manettesEtat({ mouvement: true })).liste || []); }
      catch (e) { R.natifErreur = e.message || String(e); suivre(false); }
      enCours = false;
    }, 50);
    return true;
  }
  function entreesTexte() {
    const etat = R.suivi ? (R.natif || []).map((m) => m.nom + ' · APPUYÉS : ' + ((m.appuyes || []).join(', ') || '—')
      + ' · AXES : ' + (Object.entries(m.axes || {}).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', ') || '—')) : [];
    const l = etat.concat(R.entrees.slice(-10).reverse());
    return l.join('\n') || (R.suivi ? 'APPUYEZ SUR LES BOUTONS, BOUGEZ LES STICKS' : 'SUIVI ARRÊTÉ');
  }
  function natifTexte() {
    if (R.natifErreur) return R.natifErreur;
    if (!R.natif) return 'TOUCHEZ LISTER';
    if (!R.natif.length) return 'AUCUNE MANETTE VUE PAR iOS · APPAIREZ-LA D’ABORD DANS RÉGLAGES iPAD › BLUETOOTH';
    return R.natif.map((m) => m.nom + ' · ' + m.categorie + ' · PROFIL ' + String(m.profil).toUpperCase() + ' · ' + m.elements + ' ÉLÉMENTS'
      + '\n  MOUVEMENT : ' + ouiNon(m.mouvement)
      + (m.mouvement ? ' · GRAVITÉ ' + ouiNon(m.gravite) + ' · GYROSCOPE ' + ouiNon(m.rotation) + ' · ATTITUDE ' + ouiNon(m.attitude) + ' · ACTIVATION MANUELLE ' + ouiNon(m.activationManuelle) : '')).join('\n');
  }
  function mouvementTexte() {
    const m = R.mouvement;
    if (!m) return R.suivi ? 'AUCUNE MESURE DE MOUVEMENT : iOS NE LA DONNE PAS POUR CETTE MANETTE' : 'SUIVI ARRÊTÉ';
    const v = (a) => (Array.isArray(a) ? a.map((x) => x.toFixed(2)).join('  ') : '—');
    return m.nom + ' · ' + R.nbMouvement + ' LECTURES'
      + '\n  ACCÉLÉRATION  ' + v(m.acceleration) + '\n  GRAVITÉ       ' + v(m.gravite) + '\n  ROTATION      ' + v(m.rotation);
  }

  // ---------- MIDI (lecture seule) ----------
  function appareilsMidi() { try { return (typeof MIDI !== 'undefined' && MIDI.devices) || []; } catch (e) { return []; } }
  function midiTexte() {
    if (typeof MIDI === 'undefined') return 'MIDI ABSENT';
    const d = appareilsMidi().map((x) => x.name + ' · ' + x.ins + ' ENTRÉE(S) · ' + x.outs + ' SORTIE(S)' + (x.smc ? ' · SMC' : ''));
    const m = (MIDI.mon || []).slice(-8).reverse().map((x) => x.pk + '  CANAL ' + x.ch + '  ' + x.t);
    return (d.length ? d.join('\n') : MIDI.ok ? 'AUCUN APPAREIL MIDI' : 'MIDI INACTIF · ACTIVEZ-LE DANS RÉGLAGES › MIDI')
      + (m.length ? '\n\nDERNIERS MESSAGES :\n' + m.join('\n') : '');
  }

  // ---------- rapport ----------
  function rapport() {
    return JSON.stringify({
      format: 'tambour5-essai-manettes', version: 1, date: new Date().toISOString(), appareil: navigator.userAgent,
      ios: { manettes: R.natif, erreur: R.natifErreur || null, entrees: R.entrees.slice(-20), axesVus: R.axesVus, mouvement: R.mouvement, lecturesMouvement: R.nbMouvement },
      page: { apiGamepad: !!navigator.getGamepads, manettes: Object.values(R.pads) },
      clavier: R.touches,
      midi: { appareils: appareilsMidi(), derniers: typeof MIDI !== 'undefined' && MIDI.mon ? MIDI.mon.slice(-20) : [] },
      evenements: R.evenements
    }, null, 1);
  }

  function panel(K) {
    const { h, seg, toast } = UI;
    const pre = () => h('pre', { class: 'dev-res' }, '');
    const tNat = pre(), tEnt = pre(), tMvt = pre(), tPad = pre(), tKey = pre(), tMidi = pre(), tEvt = pre(), tRap = pre();
    const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    let tick = 0;
    vu = performance.now();
    K.live(() => {
      const now = performance.now(); vu = now;
      if (now - tick < 100) return; tick = now;                   // 10 mises à jour par seconde suffisent
      set(tNat, natifTexte());
      set(tEnt, entreesTexte());
      set(tMvt, mouvementTexte());
      set(tPad, lirePads());
      set(tKey, R.touches.slice(-12).reverse().map((k) => k.t + '  ' + k.quoi + '  KEY ' + JSON.stringify(k.key) + '  CODE ' + (k.code || '—') + '  ' + k.keyCode + (k.mod ? '  ' + k.mod : '')).join('\n')
        || (ecoute ? 'APPUYEZ SUR CHAQUE TOUCHE, TOURNEZ CHAQUE BOUTON ROTATIF' : 'ÉCOUTE ARRÊTÉE'));
      set(tMidi, midiTexte());
      set(tEvt, R.evenements.slice(-8).reverse().join('\n') || '—');
    });
    const copier = async () => {
      const t = rapport(); tRap.textContent = t;
      try { await navigator.clipboard.writeText(t); toast('RAPPORT COPIÉ · COLLEZ-LE DANS LA CONVERSATION'); }
      catch (e) { toast('COPIE IMPOSSIBLE : SÉLECTIONNEZ LE TEXTE SOUS LE BOUTON'); }
      if (typeof DEV !== 'undefined') DEV.note('app', 'essai manettes : rapport copié');
    };
    const effacer = () => { R.entrees = []; R.axesVus = []; avant = {}; R.touches = []; R.evenements = []; R.pads = {}; R.mouvement = null; R.nbMouvement = 0; tRap.textContent = ''; };
    return [
      h('p', { class: 'rpara' }, 'ÉTAPE 0 DU MODULE MANETTES ET CLAVIERS : ON REGARDE CE QUE L’APPAREIL VOIT, RIEN N’EST AFFECTÉ. À LA FIN, COPIEZ LE RAPPORT ET COLLEZ-LE DANS LA CONVERSATION.'),
      K.line('MANETTES iOS', K.btn('LISTER', () => { lister(); }),
        seg(['SUIVRE', 'ARRÊTER'], R.suivi ? 0 : 1, (x) => { suivre(x === 0).then((ok) => { if (!ok) toast(R.natifErreur || 'ÉCHEC'); }); }),
        h('span', { class: 'rnote' }, 'CE QUE VOIT iOS : NOM, PROFIL, ET SURTOUT SI LE MOUVEMENT (ACCÉLÉROMÈTRE, GYROSCOPE) EST DISPONIBLE. APPAIREZ D’ABORD LA MANETTE DANS RÉGLAGES iPAD › BLUETOOTH.')),
      tNat,
      K.line('ENTRÉES iOS', tEnt),
      K.line('MOUVEMENT iOS', tMvt),
      K.line('MANETTES PAGE', h('span', { class: 'rnote' }, 'CE QUE VOIT LA PAGE (API GAMEPAD) : APPUYEZ SUR UN BOUTON DE LA MANETTE POUR LA RÉVEILLER')),
      tPad,
      K.line('CLAVIER', seg(['ÉCOUTER', 'ARRÊTER'], ecoute ? 0 : 1, (x) => { ecoute = x === 0; vu = performance.now(); }),
        h('span', { class: 'rnote' }, 'BRANCHEZ LE CLAVIER EN USB-C, APPUYEZ UNE FOIS SUR CHAQUE TOUCHE, PUIS TOURNEZ CHAQUE BOUTON ROTATIF DANS LES DEUX SENS. PENDANT L’ÉCOUTE, LES TOUCHES NE COMMANDENT PLUS L’APP.')),
      tKey,
      K.line('MIDI', h('span', { class: 'rnote' }, 'SI LE CLAVIER EST UN APPAREIL MIDI, IL APPARAÎT ICI (ACTIVEZ D’ABORD LE MIDI DANS RÉGLAGES › MIDI)')),
      tMidi,
      K.line('ÉVÈNEMENTS', tEvt),
      K.line('RAPPORT', K.btn('COPIER LE RAPPORT', copier), K.btn('TOUT EFFACER', effacer)),
      tRap
    ];
  }

  return { panel, rapport, get etat() { return R; } };
})();
