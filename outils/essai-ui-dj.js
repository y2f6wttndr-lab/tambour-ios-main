#!/usr/bin/env node
/* TAMBOUR·5 — essai de bout en bout de l'ÉCRAN DJ (grille intelligente, quantisation, badges SYNC).
 *
 * Ce fichier sert DEUX FOIS, comme outils/essai-exemple.js :
 *
 *   1. LANCÉ PAR NODE      → `node outils/essai-ui-dj.js`
 *      il devient le lanceur : il démarre Chrome headless par le harnais (outils/essai-navigateur.js)
 *      et lui donne CE MÊME FICHIER comme scénario, puis affiche un bilan OK / KO.
 *
 *   2. EXÉCUTÉ DANS LA PAGE → `node outils/essai-navigateur.js --script outils/essai-ui-dj.js`
 *      seul le bloc « 2. SCÉNARIO » s'exécute : il pilote l'app RÉELLE (www/index.html en file://).
 *
 * Ce que l'essai prouve, sans dépendance et sans matériel :
 *   - l'écran DJ s'affiche sans exception ni console.error (règle du dépôt) ;
 *   - un morceau synthétique de 8 s à 120 BPM (WAV RIFF fabriqué en mémoire) se charge et s'analyse ;
 *   - DÉBUT (djstart), QUANT (djquant), ½ / ×2 (djhalf / djdouble), T1 (djbar), TAP (djtap) et les pas de BPM
 *     (djbpm) passent par les actions CTRL et changent bien l'état du moteur (TB.dj.deck) ;
 *   - les formes d'onde se dessinent (canvas non vide) et la grille se redessine quand le temps fort change ;
 *   - le MIDI learn d'une action de grille fonctionne (MIDI.inject, sans appareil réel) ;
 *   - l'autorité du tempo (LINK) s'affiche et une tentative de TAMBOUR SUIT est refusée par un toast ;
 *   - l'aimantation du toucher (seekQ) colle à la grille, le seek brut (seek) reste libre.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

/* =====================================================================================
 * 1. QUAND CE FICHIER EST LANCÉ PAR NODE : lanceur du harnais.
 * ===================================================================================== */
if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const { lancer } = require('./essai-navigateur.js');

  lancer({
    page: 'www/index.html',
    script: __filename,
    geste: true,
    timeout: 120000
  }).then((bilan) => {
    const M = bilan.resultat && bilan.resultat.mesures;
    let echecs = 0;
    const verifier = (condition, nom, detail) => {
      console.log((condition ? 'OK   ' : 'KO   ') + nom + (detail ? ' · ' + detail : ''));
      if (!condition) echecs++;
    };

    console.log('');
    console.log('=== essai-ui-dj — ' + (bilan.ok ? 'RÉUSSI' : 'ÉCHEC') + ' en ' + bilan.duree + ' ms ===');
    verifier(bilan.ok, 'bilan du harnais (aucune exception, aucun console.error)', bilan.erreur || '');
    verifier(!!M, 'le scénario renvoie ses mesures');
    if (M) {
      verifier(!!M.ecran, 'écran DJ affiché', M.ecran);
      verifier(!!M.charge && M.charge.charge, 'morceau synthétique chargé', M.charge ? M.charge.bpm + ' BPM · conf ' + M.charge.conf + ' · ' + M.charge.dur + ' s' : '');
      verifier(!!M.charge && M.charge.tempoOk, 'tempo analysé autour de 120 BPM', M.charge ? M.charge.bpm + ' BPM' : '');
      verifier(!!M.entete && M.entete.ok, 'en-tête : BPM + confiance affichés', M.entete ? M.entete.nombre + ' · ' + M.entete.conf + ' · ' + M.entete.point : '');
      verifier(!!M.bulle && M.bulle.ouverte && M.bulle.segments === 5 && M.bulle.fermee && M.bulle.actions && M.bulle.action && M.bulle.actionFermee,
        'bulle GRILLE : toucher le bouton et action djgrid:k, 5 quantisations nommées', M.bulle ? M.bulle.segments + ' segments · ' + (M.bulle.noms || []).join(' / ') : '');
      verifier(!!M.debut && M.debut.change, 'DÉBUT (djstart:0) déplace le début de mesure', M.debut ? 'b0 ' + M.debut.avant + ' → ' + M.debut.apres : '');
      verifier(!!M.quant && M.quant.change, 'QUANT (djquant:0:2) passe à 1 mesure', M.quant ? M.quant.avant + ' → ' + M.quant.apres : '');
      verifier(!!M.demi && M.demi.divise && M.demi.restaure, '½ (djhalf:0) divise le BPM, ×2 (djdouble:0) le rétablit', M.demi ? M.demi.avant + ' → ' + M.demi.moitie + ' → ' + M.demi.retour : '');
      verifier(!!M.bar && M.bar.change, 'T1 (djbar:0:1) décale le temps fort', M.bar ? 'bar ' + M.bar.avant + ' → ' + M.bar.apres : '');
      verifier(!!M.pas && M.pas.ok && M.pas.bouton && M.pas.bouton.ok, 'pas de BPM (action djbpm et toucher +.1)', M.pas ? M.pas.avant + ' → ' + M.pas.plus + ' → ' + M.pas.retour + ' · toucher ' + (M.pas.bouton ? M.pas.bouton.avant + ' → ' + M.pas.bouton.apres : '') : '');
      verifier(!!M.touche && M.touche.ok && M.touche.presse && M.touche.presse.ok, '◀ / ▶ (djnudge) en tenue puis relâchés (bend 0)', M.touche ? 'bend ' + M.touche.tenu + ' → ' + M.touche.relache + ' · toucher ' + (M.touche.presse ? M.touche.presse.tenu + ' → ' + M.touche.presse.relache : '') : '');
      verifier(!!M.tap && M.tap.pres, 'TAP (3 appuis) : tempo estimé', M.tap ? M.tap.avant + ' → ' + M.tap.apres + ' BPM' : '');
      verifier(!!M.midiLearn && M.midiLearn.appris && M.midiLearn.change, 'MIDI learn d’une action de grille (note → djquant:0:3)', M.midiLearn ? 'quant ' + M.midiLearn.avant + ' → ' + M.midiLearn.apres : '');
      verifier(!!M.forme && M.forme.grande > 0 && M.forme.apercu > 0, 'grande forme d’onde et vue d’ensemble dessinées', M.forme ? M.forme.grande + ' / ' + M.forme.apercu + ' blocs' : '');
      verifier(!!M.forme && M.forme.grille, 'la grille se redessine quand le temps fort change', M.forme ? 'signature ' + M.forme.avant + ' → ' + M.forme.apres : '');
      verifier(!!M.aimant && M.aimant.ok, 'seekQ aimanté / seek brut libre (moteur)', M.aimant ? 'seekQ ' + M.aimant.q + ' · seek ' + M.aimant.brut : '');
      verifier(!!M.toucher && M.toucher.ovOk && M.toucher.cvOk && M.toucher.glisseOk, 'toucher : vue d’ensemble et grande forme aimantées, glissé libre',
        M.toucher ? 'vue ' + M.toucher.ov + ' · grande ' + M.toucher.cv + ' · glissé ' + M.toucher.glisse : '');
      verifier(!!M.vide && M.vide.ok, 'platine B vide : « BPM ? » et nombre grisé', M.vide ? M.vide.nombre : '');
      verifier(!!M.autorite && M.autorite.affiche && M.autorite.toast && M.autorite.suiviInchange, 'autorité LINK affichée et TAMBOUR SUIT refusé', M.autorite ? M.autorite.affiche + ' · « ' + M.autorite.toast + ' »' : '');
      verifier(!!M.autorite && M.autorite.okMidi, 'autorité MIDI affichée et TAMBOUR SUIT refusé', M.autorite ? M.autorite.afficheMidi + ' · « ' + M.autorite.toastMidi + ' »' : '');
      verifier(!!M.libelles && /TAP LE TEMPO/.test(M.libelles.djtap) && /QUANTISATION/.test(M.libelles.quant), 'libellés CTRL en français', M.libelles ? M.libelles.djtap + ' · ' + M.libelles.quant : '');
      verifier(!!M.actions && M.actions.manquantes.length === 0, 'toutes les actions de l’écran DJ ont un nom CTRL', M.actions ? M.actions.manquantes.join(', ') || 'aucune manquante' : '');
      verifier(!!M.sync && M.sync.ok, 'SYNC : tempo réel, % de vitesse, phase et interprétation ×1', M.sync ? M.sync.ligne + ' · ' + M.sync.ligne2 + ' · phase ' + M.sync.phase : '');
      verifier(!!M.sync && M.sync.demi && M.sync.demi.ok, 'SYNC en demi-temps : badge ½, pas d’écart de tempo faux', M.sync && M.sync.demi ? M.sync.demi.ligne + ' · ' + M.sync.demi.ligne2 : '');
    }
    for (const texte of bilan.exceptions) console.log('EXCEPTION · ' + texte);
    for (const texte of bilan.erreursConsole) console.log('CONSOLE.ERROR · ' + texte);
    console.log('');
    console.log('Mesures : ' + JSON.stringify(M));
    process.exitCode = bilan.ok && echecs === 0 ? 0 : 1;
  }).catch((e) => {
    console.error('essai-ui-dj : le lanceur a échoué : ' + (e && e.stack || e));
    process.exitCode = 1;
  });
}

/* =====================================================================================
 * 2. QUAND CE FICHIER EST EXÉCUTÉ DANS LA PAGE : le scénario de test.
 *    Le contenu est glissé dans une fonction async : await est permis, TB / UI / CTRL / MIDI
 *    et document sont ceux de la page (www/index.html chargée en file://).
 * ===================================================================================== */
if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    // ---------- petits outils ----------
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const arrondi = (x, n = 3) => (typeof x === 'number' && isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : x);
    const qs = (s) => document.querySelector(s);
    const attendre = async (predicat, delai, quoi) => {
      const fin = performance.now() + delai;
      while (performance.now() < fin) {
        try { const v = predicat(); if (v) return v; } catch (e) { /* on réessaie */ }
        await dormir(60);
      }
      throw new Error('délai dépassé (' + delai + ' ms) : ' + quoi);
    };
    const mesures = {};
    // TB, UI, CTRL et MIDI sont des déclarations lexicales globales de la page (pas des propriétés de window) :
    // le scénario les lit directement, comme le ferait un script de l'app.
    // un vrai doigt : PointerEvent complet, comme press()/drag() de l'interface les écoutent
    const evt = (type, x, y, id) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', button: 0, isPrimary: true, clientX: x, clientY: y });
    const tapBouton = (el, id) => { el.dispatchEvent(evt('pointerdown', 1, 1, id)); el.dispatchEvent(evt('pointerup', 1, 1, id)); };

    // ---------- 0. le moteur et l'écran DJ existent ----------
    if (!TB || !TB.dj) throw new Error('TB.dj absent : la page n’a pas chargé le moteur DJ');
    if (!TB.dj.on) throw new Error('module DJ coupé (TB.dj.on = false) : l’écran DJ n’existe pas dans ce cas');
    for (const nom of ['grid', 'quant', 'setQuant', 'startMarker', 'bar', 'gridReset', 'tempoX', 'seekQ', 'seek', 'info', 'load', 'deck', 'tap']) {
      if (typeof TB.dj[nom] !== 'function') throw new Error('TB.dj.' + nom + '() absent du moteur assemblé');
    }
    if (!(TB.dj.QUANTS && TB.dj.QUANTS.length === 5 && TB.dj.QN && TB.dj.QN.length === 5)) throw new Error('TB.dj.QUANTS / TB.dj.QN absents');
    await attendre(() => TB.ctx && TB.ctx.state === 'running', 30000, 'AudioContext en marche');

    // ---------- 1. l'écran DJ s'affiche sans exception ----------
    UI.show('dj');
    await attendre(() => qs('.scr.dj') && !qs('.scr.dj').classList.contains('hidden'), 5000, 'écran DJ visible');
    await dormir(200);
    const boiteEcran = qs('.scr.dj').getBoundingClientRect();
    mesures.ecran = 'visible · ' + Math.round(boiteEcran.width) + ' × ' + Math.round(boiteEcran.height) + ' px · platine A vide';

    // ---------- 2. morceau synthétique : 8 s, 120 BPM, 4/4 (clics + grosse caisse sur le temps 1) ----------
    // WAV RIFF PCM16 mono fabriqué en mémoire, décodé par TB.dj.load comme un fichier déposé sur la platine.
    const SR = 44100, DUREE = 8, N = SR * DUREE, pcm = new Float32Array(N);
    for (let b = 0; b < DUREE * 2; b++) {
      const t0 = Math.round(b * 0.5 * SR), accent = b % 4 === 0, amp = accent ? 1 : 0.6, len = Math.round(0.09 * SR);
      for (let i = 0; i < len && t0 + i < N; i++) {
        const e = Math.exp(-i / (accent ? 240 : 140));
        const bruit = (Math.random() * 2 - 1) * Math.exp(-i / 40);
        const grave = Math.sin(2 * Math.PI * (accent ? 62 : 98) * i / SR) * e;
        const aigu = Math.sin(2 * Math.PI * 1800 * i / SR) * Math.exp(-i / 28) * 0.35;
        pcm[t0 + i] += amp * (grave + bruit * 0.45 + aigu) * 0.55;
      }
    }
    const wav = (() => {
      const octets = N * 2, ab = new ArrayBuffer(44 + octets), v = new DataView(ab);
      const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      txt(0, 'RIFF'); v.setUint32(4, 36 + octets, true); txt(8, 'WAVE'); txt(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
      v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      txt(36, 'data'); v.setUint32(40, octets, true);
      for (let i = 0; i < N; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
      return ab;
    })();
    const rr = await TB.dj.load(0, wav, 'ESSAI 120');
    if (!rr || !(rr.dur > 0)) throw new Error('TB.dj.load() n’a rien chargé : ' + JSON.stringify(rr));
    await dormir(250);
    const d0 = TB.dj.deck(0);
    mesures.charge = {
      charge: d0.n > 0, bpm: arrondi(d0.bpm, 2), conf: arrondi(d0.conf, 2), bar: d0.bar | 0, alt: !!d0.alt,
      b0: arrondi(d0.b0, 3), dur: arrondi(d0.dur, 2), tempoOk: d0.bpm >= 110 && d0.bpm <= 130 && d0.conf >= 0.2
    };

    // ---------- 3. en-tête : BPM + confiance (point vert / orange / rouge) ----------
    const entN = qs('.dj-bpmn'), entC = qs('.dj-bpct'), entD = qs('.dj-cdot');
    mesures.entete = { nombre: entN.textContent, conf: entC.textContent, point: entD.className, quant: qs('.dj-gridq') ? qs('.dj-gridq').textContent : '', altVisible: qs('.dj-altb') && qs('.dj-altb').offsetWidth > 0 };
    const pointOk = /(^|\s)(ok|warn|bad)(\s|$)/.test(entD.className);
    mesures.entete.ok = /^\d+[.,]\d+$/.test(entN.textContent.trim()) && /\d+ %/.test(entC.textContent) && pointOk && mesures.entete.quant === 'Q1';

    // ---------- 4. toutes les actions DJ ont un nom CTRL (règle 8) et un libellé français ----------
    const IDS = ['djtap:0', 'djbpm:0:-0.1', 'djbpm:0:-0.01', 'djbpm:0:0.01', 'djbpm:0:0.1', 'djnudge:0:-1', 'djnudge:0:1',
      'djstart:0', 'djbar:0:-1', 'djbar:0:1', 'djquant:0:0', 'djquant:0:1', 'djquant:0:2', 'djquant:0:3', 'djquant:0:4',
      'djhalf:0', 'djdouble:0', 'djgrid:0', 'djgridreset:0'];
    mesures.actions = {
      manquantes: IDS.filter((id) => { const r = CTRL.resolve(id); return !r || r.kind !== 'act'; }),
      sansLibelle: IDS.filter((id) => { const l = CTRL.label(id); return !l || l === '—' || l === id; })
    };

    // ---------- 5. bulle GRILLE : un VRAI toucher sur le bouton GRILLE (press + id) l'ouvre, l'action djgrid:k aussi ----------
    const gkB = qs('.dj-deck .dj-gridb');
    tapBouton(gkB, 25); await dormir(140);
    const bulle = qs('.pop');
    mesures.bulle = {
      ouverte: !!(bulle && /GRILLE · PLATINE A/.test(bulle.textContent)),
      segments: bulle ? bulle.querySelectorAll('.seg .sbtn').length : 0
    };
    if (bulle) {   // les 5 quantisations sont nommées : chacune a son action CTRL
      mesures.bulle.noms = [...bulle.querySelectorAll('.seg .sbtn')].map((b) => b.textContent);
      mesures.bulle.actions = [0, 1, 2, 3, 4].every((i) => { const r = CTRL.resolve('djquant:0:' + i); return r && r.kind === 'act'; });
    }
    tapBouton(gkB, 26); await dormir(100);
    mesures.bulle.fermee = !qs('.pop');
    // l'action (MIDI, SMC, interface perso) ouvre aussi la bulle
    CTRL.fire('djgrid:0'); await dormir(120);
    mesures.bulle.action = !!qs('.pop');
    CTRL.fire('djgrid:0'); await dormir(80);
    mesures.bulle.actionFermee = !qs('.pop');

    // ---------- 6. DÉBUT : le point de lecture devient un début de mesure ----------
    TB.dj.seek(0, 2.37); await dormir(60);
    const b0a = TB.dj.deck(0).b0;
    CTRL.fire('djstart:0'); await dormir(80);
    const b0b = TB.dj.deck(0).b0;
    mesures.debut = { avant: arrondi(b0a, 3), apres: arrondi(b0b, 3), change: Math.abs(b0b - b0a) > 1e-3 };

    // ---------- 7. QUANT : cycle par l'action djquant (index 2 = 1 mesure = 4 temps) ----------
    const qa = TB.dj.deck(0).quant;
    CTRL.fire('djquant:0:2'); await dormir(60);
    const qb = TB.dj.deck(0).quant;
    mesures.quant = { avant: qa, apres: qb, change: qb === TB.dj.QUANTS[2] };
    CTRL.fire('djquant:0:1'); await dormir(40);

    // ---------- 8. ½ / ×2 : l'interprétation du tempo (temps fort conservé) ----------
    const ba = TB.dj.deck(0).bpm;
    CTRL.fire('djhalf:0'); await dormir(80);
    const bh = TB.dj.deck(0).bpm;
    CTRL.fire('djdouble:0'); await dormir(80);
    const bd = TB.dj.deck(0).bpm;
    mesures.demi = { avant: arrondi(ba, 2), moitie: arrondi(bh, 2), retour: arrondi(bd, 2), divise: Math.abs(bh - ba / 2) < 0.05, restaure: Math.abs(bd - ba) < 0.05 };

    // ---------- 9. T1 : le temps fort de la mesure se décale d'un temps ----------
    const barA = TB.dj.deck(0).bar | 0;
    CTRL.fire('djbar:0:1'); await dormir(60);
    const barB = TB.dj.deck(0).bar | 0;
    mesures.bar = { avant: barA, apres: barB, change: barB === ((barA + 1) % 4 + 4) % 4 };

    // ---------- 10. pas de BPM ±0.1 / ±0.01 (actions djbpm, tenues hors du MIDI) ----------
    const bpA = TB.dj.deck(0).bpm;
    CTRL.fire('djbpm:0:0.1'); await dormir(50);
    const bpB = TB.dj.deck(0).bpm;
    CTRL.fire('djbpm:0:-0.1'); await dormir(50);
    const bpC = TB.dj.deck(0).bpm;
    mesures.pas = { avant: arrondi(bpA, 2), plus: arrondi(bpB, 2), retour: arrondi(bpC, 2), ok: Math.abs(bpB - bpA - 0.1) < 1e-6 && Math.abs(bpC - bpA) < 1e-6 };
    // un VRAI toucher sur « +.1 » (press + id) passe par la même action, sans appel direct au moteur
    const btPlus = qs('.dj-deck .dj-bpmrow').querySelectorAll('.dj-bb')[3];   // 0 −.1 · 1 −.01 · 2 +.01 · 3 +.1 · 4 TAP
    const bpT0 = TB.dj.deck(0).bpm;
    tapBouton(btPlus, 51); await dormir(70);
    const bpT1 = TB.dj.deck(0).bpm;
    mesures.pas.bouton = { avant: arrondi(bpT0, 2), apres: arrondi(bpT1, 2), ok: Math.abs(bpT1 - bpT0 - 0.1) < 1e-6 };
    CTRL.fire('djbpm:0:-0.1'); await dormir(40);

    // ---------- 11. ◀ / ▶ : la platine accélère tant qu'on tient, reprend au relâcher (djnudge) ----------
    CTRL.fire('djnudge:0:1', true); await dormir(60);
    const bendTenu = TB.dj.deck(0).bend || 0;
    CTRL.fire('djnudge:0:1', false); await dormir(60);
    const bendRelache = TB.dj.deck(0).bend || 0;
    // toucher tenu sur la touche ◀ : même action, la PLL sait que le disque est retenu puis relâché
    const btNud = qs('.dj-deck .dj-bpmrow').querySelectorAll('.dj-nud')[0];
    btNud.dispatchEvent(evt('pointerdown', 1, 1, 52)); await dormir(70);
    const bendPresse = TB.dj.deck(0).bend || 0;
    btNud.dispatchEvent(evt('pointerup', 1, 1, 52)); await dormir(70);
    const bendRelache2 = TB.dj.deck(0).bend || 0;
    mesures.touche = {
      tenu: arrondi(bendTenu, 3), relache: arrondi(bendRelache, 3), ok: bendTenu > 0 && bendRelache === 0,
      presse: { tenu: arrondi(bendPresse, 3), relache: arrondi(bendRelache2, 3), ok: bendPresse < 0 && bendRelache2 === 0 }
    };

    // ---------- 12. TAP : trois appuis espacés de 0,5 s → autour de 120 BPM ----------
    const bpmAvantTap = TB.dj.deck(0).bpm;
    for (let i = 0; i < 3; i++) { CTRL.fire('djtap:0'); await dormir(500); }
    const bpmTap = TB.dj.deck(0).bpm;
    mesures.tap = { avant: arrondi(bpmAvantTap, 2), apres: arrondi(bpmTap, 2), appels: 3, pres: Math.abs(bpmTap - 120) < 25 };

    // ---------- 13. MIDI learn : une note apprise déclenche une action de la grille (sans appareil réel) ----------
    MIDI.learnStart('djquant:0:3');
    const virtuel = { key: 'essai-ui-dj', name: 'ESSAI UI DJ', label: 'ESSAI UI DJ', phys: 'essai-ui-dj', jouer: 0 };
    MIDI.inject([0x90, 62, 100], virtuel);
    await dormir(40);
    const appris = (MIDI.mapsFor('djquant:0:3') || []).length > 0;
    const qm0 = TB.dj.deck(0).quant;
    MIDI.inject([0x90, 62, 100], virtuel);
    await dormir(80);
    const qm1 = TB.dj.deck(0).quant;
    mesures.midiLearn = { appris, avant: qm0, apres: qm1, change: qm1 === TB.dj.QUANTS[3] };
    CTRL.fire('djquant:0:1'); await dormir(40);

    // ---------- 14. formes d'onde : canvas non vide + grille redessinée quand le temps fort change ----------
    await dormir(200);
    const cv = qs('.dj-cv'), ov = qs('.dj-ov');
    const compter = (c) => { const im = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < im.length; i += 16) if (im[i] || im[i + 1] || im[i + 2] || im[i + 3]) n++; return n; };
    const signature = (c) => { const im = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < im.length; i += 200) h = (h * 31 + im[i]) | 0; return h; };
    const grandeAvant = signature(cv);
    CTRL.fire('djbar:0:1'); await dormir(220);
    const grandeApres = signature(cv);
    mesures.forme = { grande: compter(cv), apercu: compter(ov), avant: grandeAvant, apres: grandeApres, grille: grandeAvant !== grandeApres };

    // ---------- 15. aimantation : seekQ colle à la grille, seek brut reste libre ----------
    TB.dj.setQuant(0, 2); await dormir(40);   // 1 mesure
    const G = TB.dj.grid(0);
    const d0mes = G.debut, pasMes = 4 * G.beat;
    const aimanter = (t) => d0mes + Math.round((t - d0mes) / pasMes) * pasMes;
    TB.dj.seekQ(0, 1.37); await dormir(50);
    const posQ = TB.dj.info(0).pos;
    TB.dj.seek(0, 1.37); await dormir(50);
    const posBrut = TB.dj.info(0).pos;
    mesures.aimant = {
      q: arrondi(posQ, 3), attendu: arrondi(aimanter(1.37), 3), brut: arrondi(posBrut, 3),
      ok: Math.abs(posQ - aimanter(1.37)) < 0.03 && Math.abs(posBrut - 1.37) < 0.03
    };

    // ---------- 16. le TAP des formes d'onde est aimanté, le GLISSÉ reste libre ----------
    // (le toucher reproduit un doigt réel : vrais PointerEvent sur les canvas de l'app)
    const ZOOM = 6;   // secondes visibles dans la grande forme d'onde (valeur par défaut de waves(), sans molette)
    const ovr = qs('.dj-ov').getBoundingClientRect(), cvr = qs('.dj-cv').getBoundingClientRect();
    const ovC = qs('.dj-ov'), cvC = qs('.dj-cv');
    ovC.dispatchEvent(evt('pointerdown', ovr.left + ovr.width * 0.37, ovr.top + ovr.height / 2, 31));
    await dormir(100);
    const posOv = TB.dj.info(0).pos;
    const ovOk = Math.abs(posOv - aimanter(0.37 * d0.dur)) < 0.04;
    const posAvantCv = TB.dj.info(0).pos;
    cvC.dispatchEvent(evt('pointerdown', cvr.left + cvr.width * 0.72, cvr.top + cvr.height * 0.2, 32));
    cvC.dispatchEvent(evt('pointerup', cvr.left + cvr.width * 0.72, cvr.top + cvr.height * 0.2, 32));
    await dormir(100);
    const posCv = TB.dj.info(0).pos, cvBrut = posAvantCv - ZOOM / 2 + 0.72 * ZOOM;
    const cvOk = Math.abs(posCv - aimanter(cvBrut)) < 0.04;
    // glissé : la position suit le doigt, sans aimantation (scratch)
    const posAvantGlisse = TB.dj.info(0).pos;
    cvC.dispatchEvent(evt('pointerdown', cvr.left + cvr.width * 0.5, cvr.top + cvr.height * 0.2, 33));
    cvC.dispatchEvent(evt('pointermove', cvr.left + cvr.width * 0.5 + 60, cvr.top + cvr.height * 0.2, 33));
    cvC.dispatchEvent(evt('pointerup', cvr.left + cvr.width * 0.5 + 60, cvr.top + cvr.height * 0.2, 33));
    await dormir(100);
    const posGlisse = TB.dj.info(0).pos, glisseAttendu = posAvantGlisse - 60 * ZOOM / cvr.width;
    const ecartGrille = ((posGlisse - d0mes) % pasMes + pasMes) % pasMes;
    const glisseOk = Math.abs(posGlisse - glisseAttendu) < 0.05 && Math.min(ecartGrille, pasMes - ecartGrille) > 0.05;
    mesures.toucher = { ov: arrondi(posOv, 3), ovOk, cv: arrondi(posCv, 3), cvOk, glisse: arrondi(posGlisse, 3), glisseOk };
    TB.dj.setQuant(0, 1); await dormir(40);

    // ---------- 17. platine B vide : « BPM ? » et nombre grisé ----------
    const bVide = [...document.querySelectorAll('.dj-deck')][1];
    mesures.vide = {
      nombre: bVide.querySelector('.dj-bpmn').textContent,
      grise: /unk/.test(bVide.querySelector('.dj-bpm').className),
      ok: bVide.querySelector('.dj-bpmn').textContent === 'BPM ?' && /unk/.test(bVide.querySelector('.dj-bpm').className)
    };

    // ---------- 18. autorité du tempo : LINK affiché, TAMBOUR SUIT refusé par un toast ----------
    TB.sync.set('link', true);
    await dormir(220);
    const affiche = qs('.dj-fowner').textContent;
    const suiviAvant = TB.dj.followed;
    const boutonsFol = qs('.dj-fol') ? qs('.dj-fol').querySelectorAll('.sbtn') : [];
    if (boutonsFol[1]) tapBouton(boutonsFol[1], 41);   // toucher A : press() écoute les vrais PointerEvent
    await dormir(120);
    const toastTxt = document.getElementById('toast') ? document.getElementById('toast').textContent : '';
    const suiviApres = TB.dj.followed;
    TB.sync.set('link', false);
    await dormir(150);
    // horloge MIDI : même autorité, autre nom (le cas LINK absent des pages PC ne casse rien : on n'y touche pas)
    TB.sync.set('midi', true); await dormir(200);
    const afficheMidi = qs('.dj-fowner').textContent;
    if (boutonsFol[1]) tapBouton(boutonsFol[1], 42);
    await dormir(120);
    const toastMidi = document.getElementById('toast') ? document.getElementById('toast').textContent : '';
    TB.sync.set('midi', false); await dormir(150);
    mesures.autorite = {
      affiche, toast: toastTxt, suiviInchange: suiviAvant === suiviApres, ok: /LINK/.test(affiche) && /COMMANDE LE TEMPO/.test(toastTxt),
      afficheMidi, toastMidi, okMidi: /MIDI/.test(afficheMidi) && /COMMANDE LE TEMPO/.test(toastMidi)
    };

    // ---------- 19. SYNC : interprétation ×1 / ½ près de la touche, tempo réel / vitesse / phase sous SYNC ----------
    // On fait jouer la platine A avec SYNC : le fil audio (PLL) fournit la phase, le tempo réel doit être affiché.
    TB.setBpm(120); TB.dj.sync(0, true); TB.dj.play(0, true);
    await TB.play(); await dormir(700);
    const I = TB.dj.info(0), metre = qs('.dj-m');
    const ligne = metre ? metre.children[1].textContent : '', ligne2 = metre ? metre.children[3].textContent : '';
    mesures.sync = {
      badge: qs('.dj-kmult') ? qs('.dj-kmult').textContent : '', ligne, ligne2,
      tempo: arrondi(I ? I.tempo : 0, 2), vitesse: arrondi(I ? I.speed * 100 : 0, 1), phase: I ? arrondi(I.dPh, 3) : null, mult: I ? I.mult : 0,
      ok: !!I && I.tempo > 100 && /BPM/.test(ligne) && /VIT\./.test(ligne2) && /PH /.test(ligne2) && /×1/.test(ligne)
    };
    // SYNC en demi-temps : l'affichage passe en ½ et ne montre pas d'écart de tempo trompeur (aucun Δ affiché)
    TB.setBpm(60); await dormir(700);
    const I5 = TB.dj.info(0), metre2 = qs('.dj-m');
    mesures.sync.demi = {
      mult: I5 ? I5.mult : 0, badge: qs('.dj-kmult') ? qs('.dj-kmult').textContent : '',
      ligne: metre2 ? metre2.children[1].textContent : '', ligne2: metre2 ? metre2.children[3].textContent : '',
      ok: !!I5 && I5.mult === 0.5 && /½/.test(metre2.children[1].textContent) && !/Δ/.test(metre2.children[3].textContent)
    };
    TB.setBpm(120); await dormir(400);
    TB.dj.play(0, false); TB.dj.sync(0, false); TB.stop(); await dormir(120);
    // libellés MIDI : chaque commande a un nom CTRL français (pour l'apprentissage et l'interface perso)
    mesures.libelles = {
      djtap: CTRL.label('djtap:0'), quant: CTRL.label('djquant:0:2'), debut: CTRL.label('djstart:0'),
      bar: CTRL.label('djbar:0:1'), demi: CTRL.label('djhalf:0'), grille: CTRL.label('djgrid:0')
    };

    // ---------- bilan (tout est sérialisable) ----------
    return {
      ok: true,
      scenario: 'essai-ui-dj : grille, quantisation, ½ / ×2, TAP, MIDI learn, formes d’onde, autorité du tempo',
      horodatage: new Date().toISOString(),
      mesures
    };
  })();
}
