#!/usr/bin/env node
/* TAMBOUR·5 — essai « horloge MIDI inter-app » : Web MIDI simulé, horloge entrante (24 ppq), horloge sortante.
 *
 * Lancement (depuis la racine du dépôt) :
 *   node outils/essai-sync-midi.js
 *
 * Le fichier sert DEUX FOIS, comme outils/essai-exemple.js :
 *   1. lancé par Node, il devient le lanceur : il démarre Chrome headless par le harnais
 *      outils/essai-navigateur.js et lui donne CE MÊME FICHIER comme scénario ;
 *   2. exécuté DANS la page (www/index.html en file://), il installe un faux
 *      navigator.requestMIDIAccess AVANT le geste de démarrage, puis pilote la vraie
 *      application.
 *
 * Aucun matériel MIDI n'est nécessaire : les messages entrants sont fabriqués
 * (port.onmidimessage({ data, timeStamp })) et les sorties sont des faux ports qui
 * journalisent send(msg, ts). Les horodatages sont donc SIMULÉS ; la gigue est
 * déterministe (générateur à graine fixe) pour que l'essai soit rejouable à l'identique.
 *
 * Ce qui est vérifié (voir les seuils dans le rapport) :
 *   1. faux MIDI installé et branché par MIDI.enable()/le démarrage (onmidimessage posé) ;
 *   2. HORLOGE ENTRANTE : 24 impulsions par temps à 120 BPM pendant 8 temps, gigue
 *      déterministe ±3 ms → BPM final 120 ±0,2, erreur de phase < 15 ms juste après
 *      une impulsion (hors événements de correction), écart-type des BPM < 0,1 ;
 *      une impulsion F8 sautée → erreur de phase < 10 ms après rattrapage, BPM stable ;
 *      changement brutal 120 → 130 BPM → convergence < 2 temps ; FC → arrêt ;
 *      F2 (position en doubles croches) avant FA → position à ±1/48 temps ;
 *      une horloge qui s'arrête 1,2 s sans FC ne bloque pas la lecture, puis reprise à
 *      100 BPM → re-verrouillage 100 ±0,2 ;
 *   3. HORLOGE SORTANTE : ST.clockOut, TB.play() → 24 impulsions par temps, intervalles
 *      d'horodatage 20,833 ms à 120 BPM (moyenne ±0,1 ms, écart-type < 1 ms, max < 4 ms),
 *      FA au départ, FC à l'arrêt, aucun message d'horloge vers une sortie « SMC »,
 *      puis 19,531 ms après TB.setBpm(128), plus rien après TB.stop() ;
 *   4. AUTORITÉ : ST.clockIn=2 → owner « midi » et TAMBOUR SUIT ne force pas le tempo ;
 *      ST.clockIn=0 → owner '' ; débranchement simulé → owner '' ;
 *   5. EFFETS : TB.transport.clock() repostée après TB.transport.shift(0,02) (t0 +0,02 s).
 *
 * Si un seuil échoue, l'essai ne corrige RIEN : il affiche la mesure, et la cause probable
 * (fichier:ligne) est à rapporter sans toucher au moteur ni à www/interface/midi.js.
 * Il se termine par « ✓ » et exit 0 seulement si TOUS les seuils passent.
 *
 * Limites : pas de matériel MIDI réel, pas de pilote CoreMIDI/USB ; les timestamps sont
 * simulés dans la base performance.now() comme le ferait Chrome ; Chrome headless n'a pas
 * de sortie audio réelle (les mesures sont celles du moteur, pas une écoute). L'iPad réel
 * (horloge CoreMIDI, latence de sortie, app en arrière-plan) reste à vérifier sur place.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

/* =====================================================================================
 * 0. OUTILS DE COMPTE RENDU (utilisés par le lanceur Node)
 * ===================================================================================== */
let nbVerifs = 0;
let nbEchecs = 0;
function verif(ok, nom, detail) {
  nbVerifs++;
  if (!ok) nbEchecs++;
  console.log((ok ? '  OK   ' : '  KO   ') + nom + (detail ? '  ·  ' + detail : ''));
}
// affichage à la française : décimale à virgule
const fr = (x, n = 3) => (typeof x === 'number' && isFinite(x) ? x.toFixed(n).replace('.', ',') : String(x));
const frMs = (x, n = 2) => fr(x, n) + ' ms';
const moyenne = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const ecartType = (a) => {
  if (!a || a.length < 2) return NaN;
  const m = moyenne(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / a.length);
};
const mediane = (a) => {
  if (!a || !a.length) return NaN;
  const s = a.slice().sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const ecartMax = (a, cible) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v - cible)); return m; };
const absMax = (a) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
const proche = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= tol;
// intervalles mesurés entre des timestamps (ms) de send() : les doublons/rafales ne comptent pas
function intervalles(ts) {
  const out = [];
  for (let i = 1; i < ts.length; i++) {
    const d = ts[i] - ts[i - 1];
    if (Number.isFinite(d) && d > 0) out.push(d);
  }
  return out;
}

/* =====================================================================================
 * 1. LANCEUR NODE : Chrome headless + ce fichier comme scénario.
 * ===================================================================================== */
if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const { lancer } = require('./essai-navigateur.js');

  try {
    lancer({
      page: 'www/index.html',
      script: __filename,   // ce même fichier : son bloc « 2. SCÉNARIO » est exécuté dans la page
      geste: false,         // le scénario installe le faux MIDI AVANT d'envoyer le geste sur #start
      timeout: 90000
    }).then((bilan) => {
      try { rapport(bilan); }
      catch (e) { verif(false, 'lecture du bilan de l\'essai', e && e.stack || e); }
      bilanFinal();
    }).catch((e) => {
      verif(false, 'le harnais Chrome headless a échoué', e && e.message || e);
      bilanFinal();
    });
  } catch (e) {
    verif(false, 'harnais outils/essai-navigateur.js introuvable', e && e.message || e);
    bilanFinal();
  }
}

function bilanFinal() {
  console.log('');
  if (nbEchecs) {
    console.log('✗ ' + nbEchecs + ' échec(s) sur ' + nbVerifs + ' vérifications.');
    console.log('Rappel : cet essai n\'a modifié AUCUN fichier de l\'application. Les mesures ci-dessus et leur cause probable');
    console.log('sont à rapporter telles quelles (aucune correction du moteur ni de www/interface/midi.js depuis ce fichier).');
    process.exitCode = 1;
  } else {
    console.log('✓ ' + nbVerifs + ' vérifications : OK');
    process.exitCode = 0;
  }
}

// -------------------------------------------------------------------------------------
// Analyse du bilan : les seuils sont ici, côté Node, pour que le scénario se contente de
// MESURER (il renvoie les valeurs brutes et le rapport décide OK/KO).
// -------------------------------------------------------------------------------------
function rapport(bilan) {
  const mesures = bilan.resultat && bilan.resultat.mesures;
  console.log('');
  console.log('HORLOGE MIDI INTER-APP — TAMBOUR·5 (Chrome headless, Web MIDI simulé)');
  console.log('Date : ' + new Date().toISOString());
  console.log('');
  verif(!!bilan.ok, 'bilan du harnais Chrome headless', bilan.erreur || ('durée ' + Math.round(bilan.duree) + ' ms'));
  for (const texte of bilan.exceptions) console.log('  EXCEPTION · ' + texte);
  for (const texte of bilan.erreursConsole) console.log('  CONSOLE.ERROR · ' + texte);
  if (!mesures) {
    verif(false, 'le scénario remonte ses mesures', 'resultat vide');
    return;
  }

  // ---------- 1. faux Web MIDI ----------
  console.log('');
  console.log('1. FAUX WEB MIDI (installé avant le geste de démarrage)');
  const fm = mesures.fauxMIDI || {};
  verif(fm.installe === true, 'faux navigator.requestMIDIAccess installé avant le geste',
    fm.avaitMIDI ? 'le vrai existait et a été remplacé' : 'le vrai était absent');
  const md = mesures.midi || {};
  verif(md.ok === true && md.entreeBranchee === true, 'MIDI.enable() branche l\'entrée (onmidimessage posé)',
    'MIDI.ok ' + (md.ok ? 'oui' : 'non') + ' · entrée ' + (md.entreeBranchee ? 'branchée' : 'NON branchée') +
    ' · branchement par ' + (md.brancheParDemarrage ? 'le démarrage' : 'MIDI.enable() du scénario') +
    ' · status « ' + String(md.status || '') + ' »');
  verif((md.ins || []).length === 1 && (md.outs || []).length === 2,
    'les ports du faux MIDI sont vus par l\'app (1 entrée, 2 sorties)',
    (md.ins || []).length + ' entrée(s) · ' + (md.outs || []).length + ' sortie(s) : ' + (md.outs || []).join(', '));
  verif(fm.sorties && fm.sorties.indexOf('SMC-Mixer') >= 0, 'une sortie factice « SMC-Mixer » est présente',
    (fm.sorties || []).join(', '));

  // ---------- 2. horloge entrante ----------
  console.log('');
  console.log('2. HORLOGE ENTRANTE (24 impulsions par temps, MASTER simulé)');
  const ent = mesures.entrante || {};
  const ech = ent.echantillons || [];
  verif(ech.length >= 150, '8 temps à 120 BPM : impulsions traitées par le moteur',
    ech.length + ' impulsions mesurées · joue ' + (ent.joue ? 'oui' : 'NON') + ' · ST.clockIn ' + String(ent.clockIn));
  verif(proche(ent.bpmFinal, 120, 0.2), 'TB.S.bpm final = 120 ±0,2', 'bpm ' + fr(ent.bpmFinal, 3));
  // erreur de phase : impulsions après verrouillage, hors événements de correction (n%6=0).
  // La mesure compense la quantification de ctx.currentTime (voir « horlogeAudio » dans la page) ;
  // « brut » garde la lecture directe de TB.transport.beat() pour information.
  const verrou = ech.filter((x) => x && x.p >= 48 && x.p % 6 !== 0);
  const errs = verrou.map((x) => x.err);
  const errsBruts = verrou.map((x) => x.errBrut).filter((x) => Number.isFinite(x));
  const errMax = absMax(errs);
  const errMed = mediane(errs);
  const iErrMax = errs.map((x) => Math.abs(x)).indexOf(errMax);
  const pire = iErrMax >= 0 && verrou[iErrMax] ? verrou[iErrMax].p : '?';
  verif(verrou.length >= 80 && errMax < 15, 'erreur de phase max < 15 ms juste après une impulsion (hors corrections)',
    'max ' + frMs(errMax) + ' · médiane ' + frMs(errMed) + ' · brut max ' + frMs(absMax(errsBruts)) +
    ' · ' + verrou.length + ' mesures (p≥48, p%6≠0) · pire impulsion n°' + pire);
  // stabilité : BPM échantillonné à chaque impulsion après verrouillage (p≥96, soit 4 temps = 96 impulsions)
  const bpmEch = ech.filter((x) => x && x.p >= 96).map((x) => x.bpm);
  const bpmStd = ecartType(bpmEch);
  verif(bpmEch.length >= 60 && bpmStd < 0.1, 'stabilité : écart-type des BPM échantillonnés < 0,1 après verrouillage',
    'σ ' + fr(bpmStd, 4) + ' BPM · min ' + fr(Math.min.apply(null, bpmEch), 3) + ' · max ' + fr(Math.max.apply(null, bpmEch), 3)
    + ' · ' + bpmEch.length + ' échantillons');

  // impulsion manquante
  const man = mesures.manquante || {};
  const echMan = man.echantillons || [];
  verif(proche(man.bpmApres, 120, 0.2), 'impulsion manquante : BPM inchangé (120 ±0,2)', 'bpm après rattrapage ' + fr(man.bpmApres, 3));
  // erreur au plateau : les 45 dernières impulsions reçues (hors événements de correction), une fois la correction absorbée
  const finMan = echMan.filter((x) => x && x.p >= (man.pFinMesure || 0) - 45 && x.p % 6 !== 0);
  const errManVals = finMan.map((x) => x.err);
  const errManMax = absMax(errManVals);
  const errManMed = mediane(errManVals);
  const uneImpulsionMs = 60000 / 120 / 24;               // 1 impulsion d'horloge à 120 BPM = 20,833 ms
  verif(finMan.length >= 10 && errManMax < 10, 'impulsion manquante : erreur de phase < 10 ms après rattrapage',
    'plateau médian ' + frMs(errManMed) + ' · max ' + frMs(errManMax) + ' · ' + finMan.length + ' impulsions (impulsion n°' +
    String(man.pSautee) + ' sautée, 1 impulsion = ' + frMs(uneImpulsionMs) + ')');

  // changement brutal de tempo
  const chg = mesures.changement || {};
  const finChg = chg.trace || [];
  const bpmFinChg = finChg.length ? finChg[finChg.length - 1].bpm : NaN;
  const bpmApres = (p) => { const x = finChg.find((y) => y && y.p === p); return x ? x.bpm : NaN; };
  verif(proche(bpmFinChg, 130, 0.2), 'changement 120→130 : BPM final = 130 ±0,2', 'bpm ' + fr(bpmFinChg, 3));
  const iConv = finChg.findIndex((x) => x && x.p >= chg.pChangement && proche(x.bpm, 130, 0.2));
  const impulsionsConv = iConv >= 0 ? finChg[iConv].p - chg.pChangement : Infinity;
  verif(impulsionsConv < 48, 'changement 120→130 : convergence en moins de 2 temps (48 impulsions)',
    (iConv >= 0 ? impulsionsConv + ' impulsions = ' + fr(impulsionsConv / 24, 2) + ' temps' : 'jamais convergé')
    + ' · bpm avant changement ' + fr(chg.bpmAvant, 3)
    + ' · à 1 temps ' + fr(bpmApres(chg.pChangement + 24), 2) + ' · à 2 temps ' + fr(bpmApres(chg.pChangement + 48), 2));
  const ctrl = (chg.controleSansGigue && chg.controleSansGigue.trace) || [];
  if (ctrl.length) {
    const ic = ctrl.findIndex((x) => x && x.p >= chg.pChangement && proche(x.bpm, 130, 0.2));
    const ctrBpm2 = (ctrl.find((x) => x && x.p === chg.pChangement + 48) || {}).bpm;
    console.log('  INFO  contrôle sans gigue (même transition) : convergence ' +
      (ic >= 0 ? (ctrl[ic].p - chg.pChangement) + ' impulsions = ' + fr((ctrl[ic].p - chg.pChangement) / 24, 2) + ' temps' : 'jamais') +
      ' · bpm à 2 temps ' + fr(ctrBpm2, 2) + ' (diagnostic : la gigue ±3 ms est la différence principale)');
  }
  verif(chg.premierArretJoue === false, 'FC reçu : TB.stop() arrête la lecture',
    'TB.playing après FC ' + (chg.premierArretJoue ? 'ENCORE VRAI' : 'faux'));

  // F2 (position avant FA) : mesure DIFFÉRENTIELLE (départ sans F2 vs départ avec F2), le biais
  // de lecture de ctx.currentTime s'annule ; on vérifie que F2 avance bien le départ de 2 temps.
  const f2 = mesures.positionF2 || {};
  const paires = f2.paires || [];
  const deltas = paires.map((p) => p && p.delta).filter((x) => Number.isFinite(x));
  const deltaMax = deltas.length ? Math.max.apply(null, deltas.map(Math.abs)) : NaN;
  const tolF2 = (1 / 48) * (60000 / 120);                // 1/48 de temps à 120 BPM = 10,42 ms
  verif(paires.length >= 2 && deltaMax < tolF2,
    'F2 (position 8 doubles croches = 2 temps) avant FA : position à ±1/48 temps',
    'S2 = ' + String(f2.valeurSpp) + ' double(s) croche(s) → écart mesuré par différence : ' +
    paires.map((p) => frMs(p.delta)).join(' / ') + ' · max ' + frMs(deltaMax) + ' · tolérance ' + frMs(tolF2) +
    ' · position absolue lue ' + paires.map((p) => frMs(p.avec && p.avec.mediane)).join(' / ') +
    ' (contient le biais de lecture de ctx.currentTime ~' + frMs(Math.abs(paires[0] ? paires[0].sans.mediane : NaN)) + ')');

  // arrêt sans FC puis reprise à 100 BPM
  const sans = mesures.arretSansFC || {};
  verif(sans.jouePendantTrou === true && sans.avance > 1, 'horloge muette 1,2 s sans FC : TB reste en lecture, le transport avance',
    'lecture ' + (sans.jouePendantTrou ? 'oui' : 'NON') + ' · avance ' + fr(sans.avance, 2) + ' temps en ' +
    fr(sans.trouSecondes, 3) + ' s à ' + fr(sans.bpmAvant, 2) + ' BPM');
  verif(proche(sans.bpmFinal, 100, 0.2), 'reprise à 100 BPM : re-verrouillage 100 ±0,2',
    'bpm final ' + fr(sans.bpmFinal, 3) + ' après ' + String(sans.impulsionsReprise) + ' impulsions');

  // ---------- 3. horloge sortante ----------
  console.log('');
  console.log('3. HORLOGE SORTANTE (ST.clockOut → faux ports)');
  const hs = mesures.horlogeSortante || {};
  const s120 = hs.a120 || {};
  verif(s120.fa === true && s120.faAvantPremiere === true, 'FA (départ) envoyé au départ de la lecture, avant la première impulsion',
    'FA ' + (s120.fa ? 'présent' : 'ABSENT') + ' · avant la première impulsion : ' + (s120.faAvantPremiere ? 'oui' : 'non'));
  verif(s120.n >= 60, '24 impulsions par temps : impulsions envoyées pendant 1,5 s',
    String(s120.n) + ' impulsions F8 · ' + fr(s120.impulsionsParTemps, 3) + ' impulsions/temps');
  verif(proche(s120.intervalleMoyen, 20.8333, 0.1), 'à 120 BPM, intervalle moyen des timestamps ≈ 20,833 ms',
    'moyenne ' + fr(s120.intervalleMoyen, 4) + ' ms · écart-type ' + fr(s120.ecartType, 4) + ' ms · max |écart| ' + fr(s120.ecartMax, 3) + ' ms');
  verif(s120.ecartType < 1 && s120.ecartMax < 4, 'timestamps réguliers (écart-type < 1 ms, |écart| max < 4 ms)',
    'σ ' + fr(s120.ecartType, 4) + ' ms · max ' + fr(s120.ecartMax, 3) + ' ms sur ' + String(s120.nbIntervalles) + ' intervalles');
  verif(s120.tousTimestamper === true, 'tous les F8 portent un timestamp Web MIDI', String(s120.n) + ' F8 horodatés : ' + (s120.tousTimestamper ? 'oui' : 'non'));
  const s128 = hs.a128 || {};
  verif(proche(s128.intervalleMoyen, 19.53125, 0.1), 'après TB.setBpm(128), intervalle ≈ 19,531 ms',
    'moyenne ' + fr(s128.intervalleMoyen, 4) + ' ms · ' + String(s128.n) + ' impulsions');
  verif(hs.smcF8 === 0 && hs.smcTotal === 0, 'aucune impulsion d\'horloge vers la sortie « SMC-Mixer »',
    'sortie SMC : ' + String(hs.smcTotal) + ' message(s) au total, ' + String(hs.smcF8) + ' F8');
  verif(hs.fc === true && hs.f8ApresFC === 0, 'FC (arrêt) envoyé après TB.stop(), puis plus aucune impulsion',
    'FC : ' + (hs.fc ? 'oui' : 'non') + ' · F8 après FC : ' + String(hs.f8ApresFC));

  // ---------- 4. autorité ----------
  console.log('');
  console.log('4. AUTORITÉ DU TEMPO (TB.sync.owner)');
  const au = mesures.autorite || {};
  verif(au.ownerApresF8 === 'midi', 'ST.clockIn=2 puis un F8 : owner = « midi »', 'owner « ' + String(au.ownerApresF8) + ' »');
  verif(au.ownerApresClockIn0 === '', 'ST.clockIn=0 puis un message : owner = « »', 'owner « ' + String(au.ownerApresClockIn0) + ' »');
  const ts = au.tambourSuit || {};
  verif(ts.bpmPendant === ts.bpmAvant || proche(ts.bpmPendant, ts.bpmAvant, 0.2),
    'TAMBOUR SUIT n\'est pas forcé quand owner = « midi » : S.bpm reste ~120 (platine à 100 BPM)',
    'bpm ' + fr(ts.bpmAvant, 2) + ' → ' + fr(ts.bpmPendant, 2) + ' en ' + String(ts.attenteMs) + ' ms');
  verif(proche(ts.bpmControle, 100, 0.5), 'contrôle inverse : owner vidé, TAMBOUR SUIT reprend la main (S.bpm → 100)',
    'bpm après contrôle ' + fr(ts.bpmControle, 2) + ' (platine à 100 BPM)');
  verif(au.ownerApresDebranchement === '', 'débranchement simulé (état disconnected + MIDI.bind()) : owner = « »',
    'owner après débranchement « ' + String(au.ownerApresDebranchement) + ' »');
  verif(au.entreeReconnectee === true && au.ownerAvantDebranchement === 'midi',
    'la source d\'horloge était bien l\'entrée simulée avant le débranchement', 'owner avant « ' + String(au.ownerAvantDebranchement) + ' »');

  // ---------- 5. effets ----------
  console.log('');
  console.log('5. HORLOGE DES EFFETS (TB.transport.clock)');
  const ef = mesures.effets || {};
  verif(!!ef.avant && !!ef.apres, 'une horloge postée existe avant/après le décalage',
    ef.avant ? 't0 avant ' + fr(ef.avant.t0, 6) + ' s · run ' + String(ef.avant.run) : 'horloge absente');
  verif(proche(ef.delta, 0.02, 0.0005), 'TB.transport.shift(0,02) : t0 de l\'horloge des effets décalé de +0,02 s ±0,0005',
    'Δt0 ' + fr(ef.delta, 6) + ' s · t0 ' + fr(ef.avant && ef.avant.t0, 6) + ' → ' + fr(ef.apres && ef.apres.t0, 6) + ' s');

  // ---------- 6. bilan général ----------
  console.log('');
  const rest = mesures.restauration || {};
  verif(rest.clockIn === rest.clockInAvant && rest.clockOut === rest.clockOutAvant && rest.joue === false,
    'état rendu : ST.clockIn/ST.clockOut restaurés, lecture arrêtée',
    'clockIn ' + String(rest.clockInAvant) + ' → ' + String(rest.clockIn) + ' · clockOut ' +
    String(rest.clockOutAvant) + ' → ' + String(rest.clockOut) + ' · lecture ' + (rest.joue ? 'ENCORE EN COURS' : 'arrêtée'));
  verif(bilan.exceptions.length === 0 && bilan.erreursConsole.length === 0,
    'aucune exception ni console.error dans la page',
    bilan.exceptions.length + ' exception(s) · ' + bilan.erreursConsole.length + ' console.error');
  verif(rest.dureeScenarioMs < 75000, 'scénario rejouable et court (< 75 s de scénario)', Math.round(rest.dureeScenarioMs) + ' ms de scénario · ' + Math.round(bilan.duree) + ' ms au total');
}

/* =====================================================================================
 * 2. SCÉNARIO : tout ce qui suit est exécuté DANS la page (fonction async, await permis).
 *    Le moteur et l'interface sont réels ; seuls le Web MIDI et les timestamps sont simulés.
 *    Le résultat est posé sur globalThis.__TB_RESULTAT (le harnais l'attend).
 * ===================================================================================== */
if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const arrondi = (x, n = 3) => (typeof x === 'number' && isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : x);
    const attendre = async (predicat, delai, quoi) => {
      const fin = performance.now() + delai;
      let derniere = null;
      while (performance.now() < fin) {
        try { const v = predicat(); if (v) return v; } catch (e) { derniere = e; }
        await dormir(25);
      }
      throw new Error('délai dépassé (' + delai + ' ms) : ' + quoi + (derniere ? ' · ' + derniere.message : ''));
    };
    const T0_SCENARIO = performance.now();

    const mesures = { date: new Date().toISOString() };

    // =================================================================================
    // 0. FAUX WEB MIDI — installé AVANT le geste de démarrage.
    //    Entrée : port.onmidimessage appelé à la main avec { data, timeStamp }.
    //    Sorties : send(msg, ts) journalise ; une sortie s'appelle « SMC-Mixer » et ne doit
    //    jamais recevoir l'horloge (contrat de clockOut : SMC exclu).
    // =================================================================================
    const journalMIDI = [];
    const entree = {
      id: 'entree-essai-1', name: 'HORLOGE-TEST', state: 'connected', type: 'input',
      manufacturer: 'TAMBOUR essai', version: '1', onmidimessage: null
    };
    function sortieFactice(nom) {
      return {
        id: 'sortie-' + nom, name: nom, state: 'connected', type: 'output',
        manufacturer: 'TAMBOUR essai', version: '1',
        send(msg, ts) {
          journalMIDI.push({
            i: journalMIDI.length, sortie: nom,
            msg: Array.from(msg || []), ts: typeof ts === 'number' ? ts : null, t: performance.now()
          });
        }
      };
    }
    const sortiePrincipale = sortieFactice('TB-SORTIE');
    const sortieSMC = sortieFactice('SMC-Mixer');
    const accMIDI = { inputs: [entree], outputs: [sortiePrincipale, sortieSMC], sysexEnabled: false, onstatechange: null, addEventListener() {}, removeEventListener() {} };
    const appelsMIDI = [];
    const fauxRequest = function (options) { appelsMIDI.push({ options: options || null, t: performance.now() }); return Promise.resolve(accMIDI); };
    const avaitMIDI = typeof navigator.requestMIDIAccess === 'function';
    let installe = false;
    try { navigator.requestMIDIAccess = fauxRequest; installe = navigator.requestMIDIAccess === fauxRequest; } catch (e) { /* repli ci-dessous */ }
    if (!installe) {
      try { Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, writable: true, value: fauxRequest }); } catch (e) { /* rien */ }
      installe = navigator.requestMIDIAccess === fauxRequest;
    }
    if (!installe) throw new Error('impossible de remplacer navigator.requestMIDIAccess par le faux');
    mesures.fauxMIDI = { avaitMIDI, installe, sorties: accMIDI.outputs.map((o) => o.name), entrees: accMIDI.inputs.length };

    // =================================================================================
    // 1. GESTE DE DÉMARRAGE (le faux MIDI est déjà en place), attente du moteur.
    // =================================================================================
    const ov = document.getElementById('start');
    if (!ov) throw new Error('#start introuvable');
    ov.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, composed: true,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0
    }));
    await attendre(() => !!(window.TB && window.TB.ctx && window.TB.ctx.state === 'running'), 30000, 'AudioContext en marche après le geste');
    const TB = window.TB;
    if (!TB.S || typeof TB.S !== 'object') throw new Error('TB.S absent');
    if (!TB.transport || typeof TB.transport.beat !== 'function' || typeof TB.transport.shift !== 'function' || typeof TB.transport.clock !== 'function') throw new Error('TB.transport incomplet');
    if (!TB.sync || typeof TB.sync.set !== 'function') throw new Error('TB.sync absent');
    if (!TB.ext || typeof TB.ext.pulse !== 'function') throw new Error('TB.ext absent');
    if (typeof MIDI === 'undefined' || typeof MIDI.enable !== 'function') throw new Error('MIDI (www/interface/midi.js) absent');

    // l'app elle-même appelle MIDI.enable() à la fin de son démarrage : on l'attend, et on
    // n'appelle nous-mêmes enable() que si elle ne l'a pas fait (le test le dit dans le rapport).
    let brancheParDemarrage = false;
    try {
      await attendre(() => MIDI.ok === true && typeof entree.onmidimessage === 'function', 5000, 'MIDI.enable() du démarrage');
      brancheParDemarrage = true;
    } catch (e) { /* on branche nous-mêmes juste après */ }
    if (!brancheParDemarrage) {
      const okEnable = await MIDI.enable();
      if (!okEnable) throw new Error('MIDI.enable() a échoué avec le faux requestMIDIAccess');
      await attendre(() => typeof entree.onmidimessage === 'function', 3000, 'entrée MIDI branchée après enable()');
    }
    mesures.midi = {
      ok: MIDI.ok, entreeBranchee: typeof entree.onmidimessage === 'function', brancheParDemarrage,
      ins: (MIDI.ins || []).map((x) => x.label || x.name),
      outs: (MIDI.outs || []).map((o) => o.label || o.name),
      status: MIDI.status, appelsMIDI: appelsMIDI.length
    };
    if (appelsMIDI.length === 0) throw new Error('le faux requestMIDIAccess n\'a jamais été appelé');
    const stAvant = { clockIn: ST.clockIn | 0, clockOut: !!ST.clockOut };

    // =================================================================================
    // Outils d'horloge MIDI simulée.
    // =================================================================================
    const GIGUE_MS = 3;   // amplitude de la gigue déterministe
    // générateur à graine fixe : la même suite de valeurs à chaque exécution (rejouable)
    function creeGigue(graine) {
      let s = graine >>> 0;
      return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return ((s / 4294967296) * 2 - 1) * GIGUE_MS;
      };
    }
    function envoyerMIDI(data, ts) {
      if (typeof entree.onmidimessage !== 'function') throw new Error('onmidimessage non branché sur le faux port d\'entrée');
      entree.onmidimessage({ data: new Uint8Array(data), timeStamp: ts });
    }
    // attend un instant performance.now avec une précision de ~0,1 ms (dormir puis attente active ≤2 ms)
    async function attendreInstant(t) {
      for (;;) {
        const d = t - performance.now();
        if (d <= 0) return;
        if (d > 2) { await dormir(d - 1.5); continue; }
        while (performance.now() < t) { /* attente active courte, bornée à 2 ms */ }
        return;
      }
    }
    // envoie « nombre » impulsions F8 sur une grille idéale de 24 impulsions par temps, à partir
    // du temps performance t0 (impulsion n° première). Chaque impulsion est datée et délivrée à
    // t_grille + gigue(ms), comme le ferait un pilote MIDI. Renvoie l'instant (ms) de grille suivant.
    // onPulse(p, tc, envoye) est appelé immédiatement après l'envoi (ou après le saut).
    async function suiteHorloge(opt) {
      const spb = 60000 / opt.bpm / 24;                  // intervalle entre impulsions (ms)
      let t = opt.t0;
      for (let k = 0; k < opt.nombre; k++) {
        const p = opt.premiere + k;
        const envoye = !(opt.sauter && opt.sauter(p));
        if (envoye) {
          const gigue = opt.gigue ? opt.gigue() : 0;    // ms
          const tc = t + gigue;                        // instant réel ET timeStamp (base performance.now, ms)
          await attendreInstant(tc);
          envoyerMIDI([0xF8], tc);
          if (opt.onPulse) opt.onPulse(p, tc, true);
        } else if (opt.onPulse) {
          opt.onPulse(p, t, false);
        }
        t += spb;
      }
      return t;
    }
    // correspondance performance.now() ↔ ctx.currentTime, comme extPulse() : currentTime est rafraîchi
    // par blocs (~10 ms), donc « performance − currentTime × 1000 » oscille ; on garde le minimum récent.
    // Sans cela, lire TB.transport.beat() juste après une impulsion ajouterait jusqu'à ~10 ms de retard
    // de lecture à l'erreur de phase mesurée (artefact de MESURE, pas de la synchro).
    const horlogeAudio = {
      B: [], I: 0, off: 0,
      maj() {
        const raw = performance.now() - TB.ctx.currentTime * 1000;
        if (this.B.length < 32) this.B.push(raw);
        else { this.B[this.I] = raw; this.I = (this.I + 1) % 32; }
        let m = Infinity;
        for (let i = 0; i < this.B.length; i++) if (this.B[i] < m) m = this.B[i];
        this.off = m;
        return this.off;
      },
      when(tMs) { return (tMs - this.off) / 1000; }
    };
    // erreur de phase en ms : position du transport ramenée à l'heure audio de l'impulsion
    // (grille idéale = baseBeat + p/24 temps). errBrut garde la lecture brute de TB.transport.beat().
    function mesurePhase(p, baseBeat, tMs) {
      const beat = TB.transport.beat();
      if (beat == null) return null;
      const bpm = TB.S.bpm || 120;
      horlogeAudio.maj();
      const now = TB.ctx.currentTime;
      const when = horlogeAudio.when(tMs);
      const beatCorrige = beat + (when - now) * (bpm / 60);   // beat projeté à l'heure audio du timestamp
      const attendu = baseBeat + p / 24;
      return {
        p, bpm, beat: arrondi(beat, 6),
        err: (beatCorrige - attendu) * (60000 / bpm),         // erreur de phase vraie (ms)
        errBrut: (beat - attendu) * (60000 / bpm)             // lecture brute (contient le retard de currentTime)
      };
    }

    // =================================================================================
    // 2. HORLOGE ENTRANTE — 24 ppq à 120 BPM pendant 8 temps, gigue déterministe ±3 ms.
    // =================================================================================
    TB.setBpm(120);
    if (TB.playing) TB.stop();
    ST.clockIn = 2;
    envoyerMIDI([0xFC]);                                   // état propre (sans effet si rien ne joue)
    await dormir(20);
    envoyerMIDI([0xFA]);                                   // départ
    const gigueB = creeGigue(0xb17e5eed);
    const echantillonsB = [];
    const t0B = performance.now() + 60;
    const tFinB = await suiteHorloge({
      t0: t0B, bpm: 120, premiere: 0, nombre: 192, gigue: gigueB,
      onPulse(p, tc) {
        if (!TB.playing) return;
        const m = mesurePhase(p, 0, tc);
        if (m) echantillonsB.push(m);
      }
    });
    mesures.entrante = {
      clockIn: ST.clockIn | 0, joue: !!TB.playing, bpmFinal: arrondi(TB.S.bpm, 3),
      echantillons: echantillonsB
    };

    // ---- impulsion manquante : on saute la n° 200, puis on laisse la correction se résorber ----
    const P_SAUT = 200;
    const pFinB = 192 + 156;                               // 156 impulsions après le saut (6,5 temps) : plateau atteint
    const echMan = [];
    await suiteHorloge({
      t0: tFinB, bpm: 120, premiere: 192, nombre: 156, gigue: creeGigue(0x5a17e5ed),
      sauter: (p) => p === P_SAUT,
      onPulse(p, tc, envoye) {
        if (!TB.playing || !envoye) return;
        const m = mesurePhase(p, 0, tc);
        if (m) { m.sautee = p > P_SAUT; echMan.push(m); }
      }
    });
    mesures.manquante = {
      pSautee: P_SAUT, pFinMesure: pFinB, bpmApres: arrondi(TB.S.bpm, 3),
      echantillons: echMan.map((x) => ({ p: x.p, bpm: x.bpm, beat: x.beat, err: x.err }))
    };
    envoyerMIDI([0xFC]);                                   // arrêt
    await dormir(30);

    // =================================================================================
    // 3. CHANGEMENT BRUTAL 120 → 130 BPM (2 temps à 120, puis 2 temps à 130).
    // =================================================================================
    envoyerMIDI([0xFA]);
    const gigueC = creeGigue(0xc0ffee01);
    const traceC = [];
    let tC = performance.now() + 60;
    tC = await suiteHorloge({
      t0: tC, bpm: 120, premiere: 0, nombre: 48, gigue: gigueC,
      onPulse(p) { if (TB.playing) traceC.push({ p, bpm: TB.S.bpm, beat: arrondi(TB.transport.beat(), 6) }); }
    });
    const bpmAvantChg = TB.S.bpm;
    tC = await suiteHorloge({
      t0: tC, bpm: 130, premiere: 48, nombre: 72, gigue: gigueC,
      onPulse(p) { if (TB.playing) traceC.push({ p, bpm: TB.S.bpm, beat: arrondi(TB.transport.beat(), 6) }); }
    });
    mesures.changement = { pChangement: 48, bpmAvant: arrondi(bpmAvantChg, 3), bpmApres: arrondi(TB.S.bpm, 3), trace: traceC };
    envoyerMIDI([0xFC]);
    await dormir(30);
    mesures.changement.premierArretJoue = !!TB.playing;

    // contrôle (diagnostic) : la MÊME transition avec des timestamps idéaux, sans gigue.
    // Il sépare ce qui vient de l'estimateur (fenêtre + lissage) de ce que la gigue ajoute.
    TB.setBpm(120);
    envoyerMIDI([0xFA]);
    const traceCtrl = [];
    let tCtrl = performance.now() + 60;
    tCtrl = await suiteHorloge({
      t0: tCtrl, bpm: 120, premiere: 0, nombre: 48,
      onPulse(p) { if (TB.playing) traceCtrl.push({ p, bpm: TB.S.bpm }); }
    });
    await suiteHorloge({
      t0: tCtrl, bpm: 130, premiere: 48, nombre: 72,
      onPulse(p) { if (TB.playing) traceCtrl.push({ p, bpm: TB.S.bpm }); }
    });
    envoyerMIDI([0xFC]);
    await dormir(30);
    mesures.changement.controleSansGigue = { trace: traceCtrl };

    // =================================================================================
    // 4. POSITION F2 (8 doubles croches = 2 temps) AVANT LE DÉPART FA.
    //    ctx.currentTime est rafraîchi par blocs (~10 ms) : une position lue isolément est
    //    ambiguë de plusieurs ms — autant que la tolérance 1/48 de temps (10,4 ms à 120 BPM).
    //    On mesure donc le DÉCALAGE entre un départ SANS F2 (position 0) et un départ AVEC
    //    F2 (position 2 temps) : le biais de lecture de l'horloge, identique dans les deux
    //    cas, s'annule. Mesure sur les 6 premières impulsions (avant la première correction, p=6).
    // =================================================================================
    const medianePage = (a) => { const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    async function positionDepart(avecF2, baseBeat, graine) {
      if (TB.playing) TB.stop();
      await dormir(20);
      TB.setBpm(120);                                      // tempo du transport = tempo des impulsions
      if (avecF2) envoyerMIDI([0xF2, 8 & 127, (8 >> 7) & 127]);   // Song Position Pointer : 8 doubles croches = 2 temps
      envoyerMIDI([0xFA]);
      const ech = [];
      await suiteHorloge({
        t0: performance.now() + 40, bpm: 120, premiere: 0, nombre: 6, gigue: creeGigue(graine),
        onPulse(p, tc) {
          if (!TB.playing) return;
          const m = mesurePhase(p, baseBeat, tc);
          if (m) ech.push(m);
        }
      });
      envoyerMIDI([0xFC]);
      await dormir(20);
      const errs = ech.map((x) => x.err).filter((x) => Number.isFinite(x));
      return {
        mediane: medianePage(errs),
        max: errs.length ? Math.max.apply(null, errs.map(Math.abs)) : NaN,
        n: errs.length, bpm: arrondi(TB.S.bpm, 3)
      };
    }
    const pairesF2 = [];
    for (let r = 0; r < 2; r++) {
      const sans = await positionDepart(false, 0, 0x1111 + r * 7919);
      const avec = await positionDepart(true, 2, 0x2222 + r * 7919);
      pairesF2.push({ sans, avec, delta: arrondi(avec.mediane - sans.mediane, 3) });
    }
    mesures.positionF2 = { valeurSpp: 8, attenduBeat: 2, paires: pairesF2 };

    // =================================================================================
    // 5. HORLOGE QUI S'ARRÊTE 1,2 s SANS FC, PUIS REPRISE À 100 BPM.
    // =================================================================================
    TB.setBpm(120);                                        // même raison : transport à 120 pour la première phase
    envoyerMIDI([0xFA]);
    const gigueE = creeGigue(0xe0e0e0e0);
    const tE = performance.now() + 60;
    await suiteHorloge({
      t0: tE, bpm: 120, premiere: 0, nombre: 48, gigue: gigueE,
      onPulse() { /* on laisse le transport se verrouiller */ }
    });
    const bpmAvantTrou = TB.S.bpm;
    const beatDebutTrou = TB.transport.beat();
    const tDebutTrou = performance.now();
    await dormir(1200);                                    // muet : aucun message pendant 1,2 s (pas de FC)
    const beatFinTrou = TB.transport.beat();
    const tFinTrou = performance.now();
    const jouePendantTrou = !!TB.playing;
    const bpmPendantTrou = TB.S.bpm;
    const echReprise = [];
    const P_REPRISE = 48;
    await suiteHorloge({
      t0: performance.now() + 50, bpm: 100, premiere: P_REPRISE, nombre: 120, gigue: creeGigue(0x100b00b5),
      onPulse(p, tc) {
        if (!TB.playing) return;
        const m = mesurePhase(p, 0, tc);
        if (m) echReprise.push(m);
      }
    });
    mesures.arretSansFC = {
      bpmAvant: arrondi(bpmAvantTrou, 3),
      trouSecondes: arrondi((tFinTrou - tDebutTrou) / 1000, 3),
      beatDebut: arrondi(beatDebutTrou, 3), beatFin: arrondi(beatFinTrou, 3),
      avance: arrondi((beatFinTrou - beatDebutTrou), 3),
      jouePendantTrou, bpmPendantTrou: arrondi(bpmPendantTrou, 3),
      impulsionsReprise: 120, bpmFinal: arrondi(TB.S.bpm, 3),
      echantillons: echReprise.slice(-40)
    };
    envoyerMIDI([0xFC]);
    await dormir(30);
    // l'horloge externe n'intervient plus dans les volets suivants
    ST.clockIn = 0;
    envoyerMIDI([0xF8]);                                   // owner '', EXT remis à zéro

    // =================================================================================
    // 6. HORLOGE SORTANTE — ST.clockOut, TB.play(), analyse du journal des send().
    // =================================================================================
    if (TB.playing) TB.stop();
    await dormir(60);
    ST.clockOut = true;
    TB.setBpm(120);
    const marqueDebut = journalMIDI.length;
    await TB.play();
    await attendre(() => !!TB.playing, 3000, 'TB.play() a démarré la lecture');
    await dormir(1500);                                    // 3 temps à 120 BPM
    const marque120 = journalMIDI.length;
    TB.setBpm(128);                                        // l'intervalle doit passer à 19,531 ms
    await dormir(250);                                     // impulsions déjà planifiées (lookahead ~20 ms)
    const marque128 = journalMIDI.length;
    await dormir(600);
    const marqueFin128 = journalMIDI.length;
    TB.stop();
    await dormir(200);                                     // FC au prochain tick de clockOut (8 ms)
    await dormir(150);                                     // aucune impulsion ne doit plus partir
    const marqueApres = journalMIDI.length;
    ST.clockOut = false;

    const journal = journalMIDI.slice(marqueDebut);
    const princ = journal.filter((r) => r.sortie === 'TB-SORTIE');
    const smc = journal.filter((r) => r.sortie === 'SMC-Mixer');
    const F8 = (r) => r.msg[0] === 0xF8;
    const FA = (r) => r.msg[0] === 0xFA;
    const FC = (r) => r.msg[0] === 0xFC;
    const fenetre120 = princ.filter((r) => r.i < marque120 && F8(r));
    const ts120 = fenetre120.map((r) => r.ts).filter((x) => typeof x === 'number');
    const it120 = intervalles(ts120);
    const n120 = fenetre120.length;
    const parTemps = (n120 > 1 && ts120.length > 1) ? (n120 - 1) / (((ts120[ts120.length - 1] - ts120[0]) / 1000) / 0.5) : NaN;
    const faRecord = princ.filter((r) => r.i < marque120 && FA(r))[0] || null;
    const faAvantPremiere = !!(faRecord && fenetre120.length && faRecord.i < fenetre120[0].i);
    const fenetre128 = princ.filter((r) => r.i >= marque128 && r.i < marqueFin128 && F8(r));
    const ts128 = fenetre128.map((r) => r.ts).filter((x) => typeof x === 'number');
    const it128 = intervalles(ts128);
    const fcRecord = princ.filter((r) => r.i >= marqueFin128 && r.i < marqueApres && FC(r))[0] || null;
    const f8ApresFC = princ.filter((r) => fcRecord && r.i > fcRecord.i && F8(r)).length;
    mesures.horlogeSortante = {
      a120: {
        n: n120, fa: !!faRecord, faAvantPremiere, tsPremier: ts120.length ? arrondi(ts120[0], 3) : null,
        nbIntervalles: it120.length,
        intervalleMoyen: arrondi(moyenne(it120), 4), ecartType: arrondi(ecartType(it120), 4),
        ecartMax: arrondi(ecartMax(it120, 60 / 120 / 24 * 1000), 4),
        impulsionsParTemps: arrondi(parTemps, 4),
        tousTimestamper: fenetre120.length > 0 && fenetre120.every((r) => typeof r.ts === 'number')
      },
      a128: {
        n: fenetre128.length, nbIntervalles: it128.length,
        intervalleMoyen: arrondi(moyenne(it128), 4), ecartType: arrondi(ecartType(it128), 4),
        ecartMax: arrondi(ecartMax(it128, 60 / 128 / 24 * 1000), 4)
      },
      smcTotal: smc.length, smcF8: smc.filter(F8).length,
      fc: !!fcRecord, f8ApresFC,
      messageApresFC: princ.filter((r) => fcRecord && r.i > fcRecord.i).map((r) => r.msg[0])
    };

    // =================================================================================
    // 7. AUTORITÉ : owner « midi », TAMBOUR SUIT bloqué, ST.clockIn=0, débranchement.
    // =================================================================================
    if (TB.playing) TB.stop();
    TB.setBpm(120);
    await dormir(40);
    ST.clockIn = 0;
    envoyerMIDI([0xF8]);                                   // aucun maître → owner ''
    const ownerNeutre = TB.sync.owner;
    ST.clockIn = 2;
    envoyerMIDI([0xF8]);                                   // l'horloge MIDI prend l'autorité
    const ownerApresF8 = TB.sync.owner;

    // une platine simulée à 100 BPM en lecture : TAMBOUR SUIT doit être ignoreé tant que owner = midi
    let ts = { platine: null };
    if (!(TB.dj && TB.dj.on)) throw new Error('module DJ inactif : impossible de simuler TAMBOUR SUIT');
    TB.dj.fx(0, 1);                                        // crée le nœud et démarre le minuteur djTick (25 ms)
    await dormir(80);
    const D = TB.dj.deck(0);
    if (!D) throw new Error('TB.dj.deck(0) absent');
    // la platine factice ne doit pas être écrasée par les messages st du worklet
    if (D.node && D.node.port) { try { D.node.port.onmessage = null; } catch (e) { /* rien */ } }
    Object.assign(D, {
      n: 48000 * 10, dur: 10, sr: 48000, bpm: 100, b0: 0, bar: 0, barConf: 0, pos: 0,
      t: TB.ctx.currentTime, play: 0, src: 0, sp: 1, ss: 1, corr: 1, phc: 0, tc: 0,
      bend: 0, bendS: 0, pitch: 0, sync: 0, syncM: 1, quant: 1, conf: 1, bpa: 100, b0a: 0, bara: 0, confa: 1
    });
    TB.dj.follow(0);
    const bpmAvantSuit = TB.S.bpm;
    await dormir(1200);
    const bpmPendantSuit = TB.S.bpm;
    ST.clockIn = 0;
    envoyerMIDI([0xF8]);                                   // owner vidé : TAMBOUR SUIT reprend la main
    const ownerApresClockIn0 = TB.sync.owner;
    await dormir(800);
    const bpmControle = TB.S.bpm;
    TB.dj.follow();                                        // plus de platine suivie
    TB.setBpm(120);
    ts = { bpmAvant: arrondi(bpmAvantSuit, 3), bpmPendant: arrondi(bpmPendantSuit, 3), attenteMs: 1200, bpmControle: arrondi(bpmControle, 3) };

    // débranchement simulé : l'entrée passe « disconnected » puis MIDI.bind() (comme un devicechange)
    ST.clockIn = 2;
    envoyerMIDI([0xF8]);                                   // owner midi + source d'horloge mémorisée
    const ownerAvantDeb = TB.sync.owner;
    entree.state = 'disconnected';
    MIDI.bind();
    const ownerDeb = TB.sync.owner;
    entree.state = 'connected';
    MIDI.bind();
    const reBranchee = typeof entree.onmidimessage === 'function';
    mesures.autorite = {
      ownerNeutre, ownerApresF8, ownerApresClockIn0, ownerApresDebranchement: ownerDeb,
      ownerAvantDebranchement: ownerAvantDeb, entreeReconnectee: reBranchee, tambourSuit: ts
    };

    // =================================================================================
    // 8. HORLOGE DES EFFETS : TB.transport.clock() doit être repostée après un shift.
    // =================================================================================
    if (TB.playing) TB.stop();
    TB.setBpm(120);
    await dormir(50);
    await TB.play();
    await attendre(() => !!TB.playing, 3000, 'lecture pour l\'horloge des effets');
    await dormir(150);
    const horlogeAvant = TB.transport.clock();
    TB.transport.shift(0.02);                              // +0,02 s
    const horlogeApres = TB.transport.clock();
    if (TB.playing) TB.stop();
    mesures.effets = {
      avant: horlogeAvant ? { bpm: horlogeAvant.bpm, t0: horlogeAvant.t0, run: horlogeAvant.run } : null,
      apres: horlogeApres ? { bpm: horlogeApres.bpm, t0: horlogeApres.t0, run: horlogeApres.run } : null,
      delta: horlogeAvant && horlogeApres ? arrondi(horlogeApres.t0 - horlogeAvant.t0, 6) : null
    };

    // =================================================================================
    // 9. REMISE EN ÉTAT (comme demandé : ST.clockIn/clockOut rendus, lecture arrêtée).
    // =================================================================================
    if (TB.playing) TB.stop();
    try { TB.dj.follow(); } catch (e) { /* rien */ }
    ST.clockIn = stAvant.clockIn;
    ST.clockOut = stAvant.clockOut;
    if (typeof entree.onmidimessage === 'function') {
      try { envoyerMIDI([0xF8]); } catch (e) { /* rien */ } // owner/EXT remis selon le réglage d'origine
    }
    await dormir(30);
    mesures.restauration = {
      clockInAvant: stAvant.clockIn, clockIn: ST.clockIn | 0,
      clockOutAvant: stAvant.clockOut, clockOut: !!ST.clockOut,
      joue: !!TB.playing, dureeScenarioMs: Math.round(performance.now() - T0_SCENARIO)
    };

    return { ok: true, scenario: 'horloge MIDI inter-app : entrante (24 ppq), sortante, autorité, effets', mesures };
  })();
}
