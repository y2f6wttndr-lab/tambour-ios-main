#!/usr/bin/env node
/* TAMBOUR·5 — exemple d'essai de bout en bout du harnais (aucune dépendance).
 *
 * Ce fichier sert DEUX FOIS, et c'est volontaire :
 *
 *   1. LANCÉ PAR NODE      → `node outils/essai-exemple.js`
 *      il devient le lanceur : il démarre Chrome headless par le harnais
 *      (outils/essai-navigateur.js) et lui donne CE MÊME FICHIER comme scénario.
 *
 *   2. EXÉCUTÉ DANS LA PAGE → `node outils/essai-navigateur.js --script outils/essai-exemple.js`
 *      (ou depuis un autre lanceur Node : lancer({ script: 'outils/essai-exemple.js' }))
 *      seul le bloc « 2. SCÉNARIO » s'exécute : il pilote l'app RÉELLE
 *      (www/index.html chargée en file://) dans Chrome.
 *
 * Le scénario prouve la chaîne complète :
 *   - la page charge le moteur (TB, TB.S, TB.dj) ;
 *   - le geste de démarrage (PointerEvent('pointerup') sur #start) ouvre l'audio ;
 *   - TB.play() fait avancer TB.transport.beat() pendant 0,5 s ;
 *   - TB.render(1, { pattern: 1 }) fabrique 1 s hors ligne et TB.stats() → nan: 0.
 *
 * MODÈLE POUR LES FUTURS SCÉNARIOS (vinyle DVS, MIDI, Link, effets DJ…) :
 *   un scénario est le CONTENU d'une fonction async exécutée dans la page : il
 *   utilise TB, UI, document, AudioContext… comme le ferait un doigt sur l'iPad,
 *   puis renvoie `return { ok: true, mesures }` (valeur sérialisable en JSON).
 *   Un fichier de scénario ordinaire n'a donc besoin QUE du bloc « 2. SCÉNARIO » :
 *   il se lance avec `node outils/essai-navigateur.js --script outils/mon-scenario.js`.
 *   Le bloc « 1. LANCEUR » en tête n'existe ici que pour montrer comment un
 *   scénario peut aussi se lancer tout seul (`node outils/essai-exemple.js`) ;
 *   dans ce cas il pose son résultat sur globalThis.__TB_RESULTAT.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

/* =====================================================================================
 * 1. QUAND CE FICHIER EST LANCÉ PAR NODE : lanceur du harnais.
 *    On passe geste: false pour montrer le cas où c'est le SCÉNARIO qui envoie
 *    lui-même le PointerEvent('pointerup') sur #start (et attend l'audio).
 * ===================================================================================== */
if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const { lancer } = require('./essai-navigateur.js');

  lancer({
    page: 'www/index.html',
    script: __filename,   // ce même fichier : son bloc « 2. SCÉNARIO » devient le test
    geste: false,         // le scénario déclenche le geste lui-même (modèle « manuel »)
    timeout: 120000
  }).then((bilan) => {
    const mesures = bilan.resultat && bilan.resultat.mesures;
    let echecs = 0;
    const verifier = (condition, nom, detail) => {
      console.log((condition ? 'OK   ' : 'KO   ') + nom + (detail ? ' · ' + detail : ''));
      if (!condition) echecs++;
    };

    console.log('');
    console.log('=== essai-exemple — ' + (bilan.ok ? 'RÉUSSI' : 'ÉCHEC') + ' en ' + bilan.duree + ' ms ===');
    verifier(bilan.ok, 'bilan du harnais', bilan.erreur || '');
    verifier(!!mesures, 'le scénario renvoie ses mesures');
    if (mesures) {
      verifier(!!mesures.audio && mesures.audio.etat === 'running', 'AudioContext en marche',
        mesures.audio ? mesures.audio.echantillonsParSeconde + ' Hz' : '');
      verifier(!!mesures.transport && mesures.transport.delta > 0.1, 'TB.transport.beat() avance',
        mesures.transport ? 'Δ ' + mesures.transport.delta + ' temps en ' + mesures.transport.secondes + ' s' : '');
      verifier(!!mesures.rendu && mesures.rendu.nan === 0, 'TB.render(1,{pattern:1}) sans NaN',
        mesures.rendu ? 'peak ' + mesures.rendu.peak + ' · RMS ' + mesures.rendu.rmsDb + ' dB' : '');
      verifier(!!mesures.rendu && mesures.rendu.peak > 0.001, 'rendu audible (peak > 0,001)');
      verifier(!!mesures.rendu && Math.abs(mesures.rendu.secondes - 1) < 1e-6, 'rendu de 1,000 s exactement',
        mesures.rendu ? mesures.rendu.echantillons + ' échantillons · ' + mesures.rendu.ms + ' ms' : '');
    }
    for (const texte of bilan.exceptions) console.log('EXCEPTION · ' + texte);
    for (const texte of bilan.erreursConsole) console.log('CONSOLE.ERROR · ' + texte);
    console.log('');
    console.log('Résultat du scénario : ' + JSON.stringify(bilan.resultat));
    process.exitCode = bilan.ok && echecs === 0 ? 0 : 1;
  }).catch((e) => {
    console.error('essai-exemple : le lanceur a échoué : ' + (e && e.stack || e));
    process.exitCode = 1;
  });
}

/* =====================================================================================
 * 2. QUAND CE FICHIER EST EXÉCUTÉ DANS LA PAGE : le scénario de test.
 *    Tout ce qui suit est le contenu d'une fonction async : await y est permis,
 *    les globaux de la page (TB, UI, document, AudioContext…) sont disponibles.
 * ===================================================================================== */
if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    // ---------- petits outils repris par les futurs scénarios ----------
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const arrondi = (x, n = 3) => (typeof x === 'number' ? Math.round(x * 10 ** n) / 10 ** n : x);
    // attend un prédicat (100 ms) et échoue avec un message qui dit quoi attendre
    const attendre = async (predicat, delai, quoi) => {
      const fin = performance.now() + delai;
      let derniere = null;
      while (performance.now() < fin) {
        try { const valeur = predicat(); if (valeur) return valeur; } catch (e) { derniere = e; }
        await dormir(100);
      }
      throw new Error('délai dépassé (' + delai + ' ms) : ' + quoi + (derniere ? ' · ' + derniere.message : ''));
    };

    const mesures = {};
    const TB = window.TB;

    // ---------- 1. l'app réelle a bien chargé son moteur ----------
    if (!TB) throw new Error('TB absent : la page n\'a pas chargé www/moteur/moteur.js');
    if (!TB.S || typeof TB.S !== 'object') throw new Error('TB.S absent');
    if (!TB.dj || typeof TB.dj !== 'object') throw new Error('TB.dj absent');
    for (const nom of ['play', 'stop', 'render', 'stats', 'setBpm']) {
      if (typeof TB[nom] !== 'function') throw new Error('TB.' + nom + '() absent');
    }
    mesures.moteur = {
      pistes: TB.pistes.actives.length,
      bpm: TB.S.bpm,
      moduleDJ: TB.dj.on,
      noms: Array.isArray(TB.NAMES) ? TB.NAMES.length : null
    };

    // ---------- 2. démarrage par un GESTE, comme un doigt sur l'écran ----------
    // (sans geste, Chrome garde l'AudioContext suspendu ; le harnais a
    //  --autoplay-policy=no-user-gesture-required pour que le test soit rejouable)
    if (!(TB.ctx && TB.ctx.state === 'running')) {
      const ov = document.getElementById('start');
      if (!ov) throw new Error('#start introuvable : impossible de déclencher le démarrage');
      ov.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0
      }));
    }
    await attendre(() => TB.ctx && TB.ctx.state === 'running', 30000, 'AudioContext en marche après le geste');
    mesures.audio = {
      etat: TB.ctx.state,
      echantillonsParSeconde: TB.ctx.sampleRate,
      latenceMs: arrondi((TB.ctx.baseLatency || 0) * 1000, 2)
    };

    // ---------- 3. le transport joue 0,5 s et TB.transport.beat() avance ----------
    TB.setBpm(120);
    if (TB.playing) TB.stop();
    await TB.play();
    await attendre(() => TB.playing && typeof TB.transport.beat() === 'number', 5000, 'transport démarré par TB.play()');
    const t0 = performance.now();
    const beat0 = TB.transport.beat();
    await dormir(500);                                   // 0,5 s de jeu réel, comme demandé
    const beat1 = TB.transport.beat();
    const t1 = performance.now();
    TB.stop();
    const secondes = (t1 - t0) / 1000;
    const delta = beat1 - beat0;
    mesures.transport = {
      bpm: TB.S.bpm,
      beatDepart: arrondi(beat0),
      beatFin: arrondi(beat1),
      delta: arrondi(delta),
      secondes: arrondi(secondes, 3),
      bpmMesure: arrondi(60 * delta / secondes, 1),       // doit tourner autour de 120
      arret: !TB.playing
    };
    if (!(delta > 0.1)) throw new Error('TB.transport.beat() n\'avance pas : ' + beat0 + ' → ' + beat1 + ' en ' + secondes + ' s');

    // ---------- 4. rendu hors ligne : 1 s du motif 1, tous les échantillons valides ----------
    const avantRendu = performance.now();
    const tampon = await TB.render(1, { pattern: 1 });
    const msRendu = performance.now() - avantRendu;
    const stats = TB.stats(tampon);
    mesures.rendu = {
      secondes: arrondi(tampon.duration, 6),
      echantillons: tampon.length,
      canaux: tampon.numberOfChannels,
      frequence: tampon.sampleRate,
      nan: stats.nan,
      peak: stats.peak,
      rmsDb: stats.rmsDb,
      ms: Math.round(msRendu)
    };
    if (stats.nan !== 0) throw new Error('rendu hors ligne : ' + stats.nan + ' échantillon(s) NaN');
    if (!(stats.peak > 0.001)) throw new Error('rendu hors ligne silencieux (peak ' + stats.peak + ' ; le motif est-il chargé ?)');
    if (TB.playing) throw new Error('TB.render() a laissé le transport en marche');

    // ---------- 5. bilan du scénario (sérialisable : le harnais le remonte en JSON) ----------
    return {
      ok: true,
      scenario: 'essai-exemple : démarrage par geste, transport 0,5 s, rendu hors ligne 1 s',
      horodatage: new Date().toISOString(),
      mesures
    };
  })();
}
