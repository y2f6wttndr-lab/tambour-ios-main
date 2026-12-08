#!/usr/bin/env node
/* TAMBOUR·5 — essai « effets DJ calés sur la synchro » : horloge postClk() → tb-pfx / tb-ins / tb-deck.
 *
 * Deux volets dans un seul fichier, lancé depuis la racine du dépôt :
 *   node outils/essai-sync-fx.js
 *
 *   A. UNITAIRE (sans navigateur, module vm de Node seulement)
 *      www/moteur/synthe-worklet.js est évalué dans un bac AudioWorkletGlobalScope simulé
 *      (sampleRate, currentTime, AudioWorkletProcessor factice, registerProcessor qui capture
 *      les classes), comme le fait déjà outils/essai-worklet-platine.js. On instancie TBPfx,
 *      on lui envoie {y:'cfg'}, {y:'clk'} et {y:'fx'} par son port, puis on déroule des blocs
 *      de 128 échantillons en avançant currentTime :
 *        · CUTTER (k=10, x=0,5 → LEN[3]=2 doubles croches) : période du portail, durée
 *          d'ouverture, profondeur de coupe (RMS fermé ≪ RMS ouvert) ;
 *        · décalage de t0 en cours de route (+0,125 s = 0,25 temps à 120 BPM, puis +0,03 s) :
 *          la prochaine ouverture doit se décaler exactement du même montant ;
 *        · à 128 BPM : la période devient 15/128 = 0,1171875 s par double croche ;
 *        · STUTTER (k=3, x=0,5 puis 0,2) : les répétitions commencent sur la grille (t0) et la
 *          longueur de tranche change à une frontière (1 double croche → 4), sans NaN.
 *      Ce volet prouve que le worklet applique bien une nouvelle grille dès qu'il reçoit un
 *      {y:'clk'} avec un nouveau t0 : c'est le contrat que djShiftTransport() doit respecter.
 *
 *   B. INTÉGRATION PAGE (outils/essai-navigateur.js, Chrome headless)
 *      Avec geste:false, le scénario remplace window.AudioWorkletNode par un Proxy qui
 *      mémorise le nom du processeur et tous les messages de port, PUIS déclenche lui-même
 *      le geste sur #start. Il crée les deux platines (TB.dj.fx(k,1)) et vérifie :
 *        1. au démarrage de la lecture (TB.play()), chaque tb-pfx (2 : jeu + DJ), chaque
 *           tb-ins (8) et chaque tb-deck (2) reçoit un {y:'clk'} ;
 *        2. TB.transport.shift(0,02) → un nouveau clk avec t0 décalé de +0,02 s ±0,0005 ;
 *        3. TB.setBpm(128) → un clk bpm=128 arrive, t0 cohérent entre tous ;
 *        4. TB.stop() → un clk run=0 arrive ;
 *        5. aucune exception / console.error, TB.render(1,{pattern:1}) → nan=0.
 *
 * Sortie : lignes « OK » / « KO » avec les chiffres mesurés ; code de sortie 0 si tout passe,
 * 1 sinon. En cas d'échec, aucun fichier du moteur n'est modifié : la mesure et la cause
 * probable sont imprimées dans le rapport.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

/* =====================================================================================
 * 1. QUAND CE FICHIER EST LANCÉ PAR NODE : volet A, puis lanceur du harnais pour le volet B.
 * ===================================================================================== */
if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const vm = require('vm');

  const RACINE = path.join(__dirname, '..');
  const FICHIER_WORKLET = path.join(RACINE, 'www', 'moteur', 'synthe-worklet.js');
  const FICHIER_PAGE = 'www/index.html';
  const SR = 48000;                       // taux du bac vm (le worklet lit la globale sampleRate)
  const N = 128;                          // taille de bloc Web Audio
  const DT_BLOC = N / SR;                 // 2,666666… ms
  const TOL = DT_BLOC;                    // tolérance imposée : ±1 bloc

  let nbVerifs = 0;
  let nbEchecs = 0;
  function verif(ok, nom, detail) {
    nbVerifs++;
    if (!ok) nbEchecs++;
    console.log((ok ? '  OK   ' : '  KO   ') + nom + (detail ? '  ·  ' + detail : ''));
  }
  // affichage à la française : décimale à virgule
  const fr = (x, n = 6) => (typeof x === 'number' && isFinite(x) ? x.toFixed(n).replace('.', ',') : String(x));
  const frSci = (x) => (typeof x === 'number' && isFinite(x) ? x.toExponential(2).replace('.', ',') : String(x));
  const frMs = (x, n = 3) => fr(x * 1000, n) + ' ms';
  const moyenne = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
  const ecartMax = (a, cible) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v - cible)); return m; };
  const estFini = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };

  // ---- bac AudioWorkletGlobalScope simulé (même technique que outils/essai-worklet-platine.js) ----
  function creerBac() {
    if (!fs.existsSync(FICHIER_WORKLET)) throw new Error('worklet introuvable : ' + FICHIER_WORKLET);
    const classes = {};
    class AudioWorkletProcessor {
      constructor() {
        const port = { posted: [], onmessage: null, postMessage(m) { port.posted.push(m); } };
        this.port = port;
      }
    }
    const contexte = {
      sampleRate: SR,
      currentTime: 0,
      AudioWorkletProcessor,
      registerProcessor: (nom, c) => { classes[nom] = c; },
      self: {},
      console
    };
    vm.createContext(contexte);
    // le fichier est une fonction TB_SYNTH_WORKLET(MODS) qui appelle registerProcessor : on l'évalue puis on l'appelle
    vm.runInContext(fs.readFileSync(FICHIER_WORKLET, 'utf8'), contexte, { filename: 'synthe-worklet.js' });
    vm.runInContext('TB_SYNTH_WORKLET(null)', contexte, { filename: 'appel-worklet.js' });
    if (!classes['tb-pfx']) throw new Error('le processeur tb-pfx n\'est pas enregistré par synthe-worklet.js');
    return { contexte, classes };
  }
  const bac = creerBac();
  const ctxVirtuel = bac.contexte;
  const envoyer = (p, m) => p.port.onmessage({ data: m });

  // enverra la configuration commune du « jeu humain » : MIX plein, aucune attaque/humain, pas de shuffle
  const CFG_SEC = { mix: 1, att: 0, hum: 0, sw: 1, shuf: 0 };

  // ---- détection des ouvertures/fermetures de la porte CUTTER, au niveau échantillon ----
  // Les deux fronts sont pris au même seuil (0,25) pour que le lissage 1,5 ms du CUTTER
  // retarde autant l'ouverture que la fermeture : la durée d'ouverture mesurée est alors juste.
  function detecterPorte(sortie) {
    const montants = [];
    const descendants = [];
    let etat = sortie.length && sortie[0] > 0.25 ? 1 : 0;
    let bas = 0;
    for (let i = 0; i < sortie.length; i++) {
      const v = sortie[i];
      if (v < 0.1) bas++;
      if (etat === 0) {
        if (v > 0.25 && bas > 1000) { etat = 1; montants.push(i); bas = 0; }
      } else if (v < 0.25) {
        etat = 0;
        descendants.push(i);
      }
    }
    return { montants, descendants };
  }

  function periodesEnSecondes(idx) {
    const out = [];
    for (let i = 1; i < idx.length; i++) out.push((idx[i] - idx[i - 1]) / SR);
    return out;
  }

  // ---- simulation d'un TBPfxCUTTER : entrée constante 0,5, blocs de 128, currentTime avance ----
  // opt = { bpm, duree, avant(envoyer, echantillon, bloc) } ; t0 initial = 0.
  function simulerCutter(opt) {
    const p = new bac.classes['tb-pfx']();
    const envoi = (m) => envoyer(p, m);
    envoi({ y: 'cfg', cf: CFG_SEC });
    envoi({ y: 'clk', bpm: opt.bpm, t0: 0, run: 1, shuf: 0 });
    envoi({ y: 'fx', k: 10, on: 1, x: 0.5 });          // CUTTER, x=0,5 → LEN[3] = 2 doubles croches
    const nbBlocs = Math.round(opt.duree / DT_BLOC);
    const sortie = new Float32Array(nbBlocs * N);
    const entree = new Float32Array(N).fill(0.5);
    const L = new Float32Array(N);
    const R = new Float32Array(N);
    for (let b = 0; b < nbBlocs; b++) {
      if (opt.avant) opt.avant(envoi, b * N, b);
      ctxVirtuel.currentTime = b * DT_BLOC;
      L.fill(0); R.fill(0);
      p.process([[entree, entree]], [[L, R]]);
      sortie.set(L, b * N);
    }
    const { montants, descendants } = detecterPorte(sortie);
    // RMS par bloc (bornes basses/hautes de la coupe)
    let rmsMax = 0, rmsMin = Infinity;
    for (let b = 0; b < nbBlocs; b++) {
      let s = 0;
      for (let i = 0; i < N; i++) { const v = sortie[b * N + i]; s += v * v; }
      const r = Math.sqrt(s / N);
      if (r > rmsMax) rmsMax = r;
      if (r < rmsMin) rmsMin = r;
    }
    return { p, sortie, montants, descendants, rmsMax, rmsMin, nbBlocs };
  }

  // durée d'ouverture : chaque montant est apparié au descendant suivant
  function ouverturesEnSecondes(montants, descendants) {
    const out = [];
    for (const m of montants) {
      const d = descendants.find((x) => x > m);
      if (d != null) out.push((d - m) / SR);
    }
    return out;
  }

  // ================================ VOLET A ================================
  console.log('ESSAI SYNCHRO DES EFFETS — tb-pfx / tb-ins / tb-deck');
  console.log('Date : ' + new Date().toISOString());
  console.log('');
  console.log('A. HORLOGE DES EFFETS DANS LE WORKLET (bac vm, ' + SR + ' Hz, blocs de ' + N + ' éch. = ' + frMs(DT_BLOC) + ')');
  try {
    // ---- A1. CUTTER à 120 BPM : 2 doubles croches = 0,25 s de cycle, ouverture d'une double croche = 0,125 s ----
    {
      const bpm = 120;
      const sim = simulerCutter({ bpm, duree: 4.0 });
      const cycleAttendu = 2 * 15 / bpm;            // LEN[3] = 2 doubles croches ; 1 double croche = 15/BPM s
      const ouvertureAttendue = 15 / bpm;            // la porte est ouverte pendant la première moitié du cycle
      const cycles = periodesEnSecondes(sim.montants);
      const ouvertures = ouverturesEnSecondes(sim.montants, sim.descendants);
      const cycle = moyenne(cycles);
      const ouverture = moyenne(ouvertures);
      verif(sim.montants.length >= 6, 'CUTTER 120 BPM · ouvertures détectées', sim.montants.length + ' ouvertures sur ' + fr(sim.nbBlocs * DT_BLOC, 3) + ' s');
      verif(Math.abs(cycle - cycleAttendu) <= TOL,
        'CUTTER 120 BPM · cycle complet (2 doubles croches) = ' + fr(cycle) + ' s',
        'attendu ' + fr(cycleAttendu) + ' s · écart max ' + frMs(ecartMax(cycles, cycleAttendu)));
      verif(Math.abs(ouverture - ouvertureAttendue) <= TOL,
        'CUTTER 120 BPM · ouverture (1 double croche) = ' + fr(ouverture) + ' s',
        'attendu ' + fr(ouvertureAttendue) + ' s · écart max ' + frMs(ecartMax(ouvertures, ouvertureAttendue)));
      verif(sim.rmsMax > 0.45 && sim.rmsMin < 0.01 && sim.rmsMax / Math.max(sim.rmsMin, 1e-300) > 100,
        'CUTTER 120 BPM · coupe franche : RMS ouvert ' + fr(sim.rmsMax, 4) + ' / fermé ' + frSci(sim.rmsMin),
        'rapport ' + fr(sim.rmsMax / Math.max(sim.rmsMin, 1e-300), 0) + ' · sortie finie : ' + estFini(sim.sortie));
      verif(estFini(sim.sortie), 'CUTTER 120 BPM · aucune sortie NaN/Inf');
    }

    // ---- A2. décalage de t0 de +0,25 temps (= 0,125 s) en cours de route : la phase doit suivre ----
    {
      const bpm = 120;
      const blocShift = 190;                       // t = 190 × 2,667 ms = 0,5067 s, juste après une ouverture (0,5 s)
      const tShift = blocShift * DT_BLOC;
      const sim = simulerCutter({
        bpm, duree: 2.4,
        avant: (envoi, echantillon, bloc) => { if (bloc === blocShift) envoi({ y: 'clk', bpm, t0: 0.125, run: 1, shuf: 0 }); }
      });
      const avant = sim.montants.filter((i) => i / SR < tShift);
      const apres = sim.montants.filter((i) => i / SR > tShift + DT_BLOC);
      const dernierAvant = avant.length ? avant[avant.length - 1] / SR : NaN;
      const premierApres = apres.length ? apres[0] / SR : NaN;
      const cycleAvant = moyenne(periodesEnSecondes(avant));
      const decalage = premierApres - dernierAvant;      // l'ouverture vue juste avant doit réapparaître décalée de t0
      const cycle = 2 * 15 / bpm;                        // 0,25 s
      const erreurGrille = Math.abs(premierApres - (0.125 + Math.round((premierApres - 0.125) / cycle) * cycle));
      verif(Number.isFinite(dernierAvant) && Number.isFinite(premierApres) &&
        Math.abs(decalage - 0.125) <= TOL && erreurGrille <= TOL,
        'décalage t0 +0,125 s (0,25 temps à 120 BPM) · prochaine ouverture après le message = ' + fr(premierApres) + ' s',
        'ouverture de ' + fr(dernierAvant) + ' s → ' + fr(premierApres) + ' s : décalage mesuré ' + fr(decalage) + ' s (attendu +0,125 s ±1 bloc) · grille t0=0,125 : écart ' + fr(erreurGrille, 6) + ' s');
      verif(Number.isFinite(cycleAvant) && Math.abs(cycleAvant - cycle) <= TOL,
        'décalage t0 +0,125 s · le cycle reste 0,25 s avant le message', fr(cycleAvant) + ' s');
    }

    // ---- A3. décalage de t0 de +0,03 s (petit, donc sans ambiguïté de demi-période) : la prochaine ouverture suit ----
    {
      const bpm = 120;
      const blocShift = 190;
      const tShift = blocShift * DT_BLOC;
      const sim = simulerCutter({
        bpm, duree: 2.4,
        avant: (envoi, echantillon, bloc) => { if (bloc === blocShift) envoi({ y: 'clk', bpm, t0: 0.03, run: 1, shuf: 0 }); }
      });
      const avant = sim.montants.filter((i) => i / SR < tShift);
      const apres = sim.montants.filter((i) => i / SR > tShift + DT_BLOC);
      const dernierAvant = avant.length ? avant[avant.length - 1] / SR : NaN;
      const premierApres = apres.length ? apres[0] / SR : NaN;
      const cycleMesure = moyenne(periodesEnSecondes(avant));
      const decalage = premierApres - dernierAvant;                   // l'ouverture vue juste avant, décalée de t0
      const cycle = 2 * 15 / bpm;
      const erreurGrille = Math.abs(premierApres - (0.03 + Math.round((premierApres - 0.03) / cycle) * cycle));
      verif(Number.isFinite(cycleMesure) && Number.isFinite(decalage) &&
        Math.abs(decalage - 0.03) <= TOL && erreurGrille <= TOL,
        'décalage t0 +0,03 s · prochaine ouverture après le message = ' + fr(premierApres) + ' s',
        'ouverture de ' + fr(dernierAvant) + ' s → ' + fr(premierApres) + ' s : décalage mesuré ' + fr(decalage, 5) + ' s (attendu +0,03 s ±1 bloc) · écart grille ' + fr(erreurGrille, 6) + ' s');
    }

    // ---- A4. à 128 BPM, la double croche vaut 15/128 = 0,1171875 s (cycle 0,234375 s) ----
    {
      const bpm = 128;
      const sim = simulerCutter({ bpm, duree: 4.0 });
      const cycleAttendu = 2 * 15 / bpm;
      const ouvertureAttendue = 15 / bpm;
      const cycles = periodesEnSecondes(sim.montants);
      const ouvertures = ouverturesEnSecondes(sim.montants, sim.descendants);
      const cycle = moyenne(cycles);
      const ouverture = moyenne(ouvertures);
      verif(Math.abs(cycle - cycleAttendu) <= TOL,
        'CUTTER 128 BPM · cycle complet = ' + fr(cycle) + ' s',
        'attendu ' + fr(cycleAttendu) + ' s · écart max ' + frMs(ecartMax(cycles, cycleAttendu)));
      verif(Math.abs(ouverture - ouvertureAttendue) <= TOL,
        'CUTTER 128 BPM · ouverture = ' + fr(ouverture, 7) + ' s',
        'attendu 0,1171875 s (= 15/128) · écart max ' + frMs(ecartMax(ouvertures, ouvertureAttendue)));
      verif(estFini(sim.sortie), 'CUTTER 128 BPM · aucune sortie NaN');
    }

    // ---- A5. STUTTER : répétitions calées sur la grille, puis longueur changée à une frontière de tranche ----
    {
      const bpm = 120;
      const blocsAvant = 40;                 // ~0,107 s à l'arrêt : l'historique se remplit
      const blocsCourt = 375;                // 1 s avec la tranche d'une double croche
      const blocsLong = 750;                 // 2 s avec la tranche de 4 doubles croches
      const blocChange = blocsAvant + blocsCourt;
      const nbBlocs = blocsAvant + blocsCourt + blocsLong;
      const p = new bac.classes['tb-pfx']();
      const envoi = (m) => envoyer(p, m);
      envoi({ y: 'cfg', cf: CFG_SEC });
      envoi({ y: 'clk', bpm, t0: 0, run: 1, shuf: 0 });
      const sortie = new Float32Array(nbBlocs * N);
      const L = new Float32Array(N);
      const R = new Float32Array(N);
      const entree = new Float32Array(N);
      for (let b = 0; b < nbBlocs; b++) {
        if (b === blocsAvant) envoi({ y: 'fx', k: 3, on: 1, x: 0.5 });      // STUTTER, tranche de 1 double croche
        if (b === blocChange) envoi({ y: 'fx', k: 3, x: 0.2, on: 1 });      // tranche de 4 doubles croches
        const t = b * DT_BLOC;
        for (let i = 0; i < N; i++) entree[i] = 0.3 + 0.2 * Math.sin(2 * Math.PI * 3 * (t + i / SR));
        ctxVirtuel.currentTime = t;
        L.fill(0); R.fill(0);
        p.process([[entree, entree]], [[L, R]]);
        sortie.set(L, b * N);
      }
      // une répétition commence par un fondu depuis 0 : la sortie passe sous 0,02 alors que l'entrée (0,1 à 0,5) non
      const dips = [];
      for (let i = 2; i < sortie.length - 2; i++) {
        const a = Math.abs(sortie[i]);
        if (a < 0.02 && Math.abs(sortie[i - 1]) < 0.05 && Math.abs(sortie[i + 1]) < 0.05) {
          if (!dips.length || i - dips[dips.length - 1] > 50) dips.push(i);
          else if (a < Math.abs(sortie[dips[dips.length - 1]])) dips[dips.length - 1] = i;
        }
      }
      const echantillonChange = blocChange * N;
      const LsCourt = Math.round(15 / bpm * SR);       // 1 double croche = 6000 échantillons
      const LsLong = Math.round(4 * 15 / bpm * SR);    // 4 doubles croches = 24000 échantillons
      // les répétitions d'ancienne longueur vont jusqu'à la tranche de 54000 (juste après le message) ;
      // la première tranche de nouvelle longueur démarre à 72000 (= 3 × 24000/…, multiple de LsLong)
      const seuil = echantillonChange + 2 * LsCourt;
      const avant = dips.filter((i) => i < seuil);
      const apres = dips.filter((i) => i >= seuil);
      const espAvant = [];
      for (let i = 1; i < avant.length; i++) espAvant.push(avant[i] - avant[i - 1]);
      const espApres = [];
      for (let i = 1; i < apres.length; i++) espApres.push(apres[i] - apres[i - 1]);
      const errGrille = (liste, pas) => { let m = 0; for (const i of liste) m = Math.max(m, Math.abs(i - Math.round(i / pas) * pas)); return m; };
      verif(avant.length >= 8 && apres.length >= 3,
        'STUTTER · répétitions détectées avant/après changement de longueur', avant.length + ' avant, ' + apres.length + ' après');
      verif(espAvant.length > 0 && ecartMax(espAvant, LsCourt) <= N,
        'STUTTER x=0,5 · tranches de 1 double croche = ' + fr(LsCourt / SR) + ' s',
        'espacement moyen ' + fr(moyenne(espAvant) / SR) + ' s (attendu ' + fr(15 / bpm) + ' s ±1 bloc)');
      verif(avant.length > 0 && Math.abs(avant[0] - LsCourt) <= N && errGrille(avant, LsCourt) <= N,
        'STUTTER x=0,5 · répétitions qui commencent sur la grille (t0)',
        'première à ' + fr(avant[0] / SR) + ' s (' + fr(avant[0] / SR / (15 / bpm), 4) + ' double croche) · écart grille max ' + fr(errGrille(avant, LsCourt), 3) + ' éch.');
      verif(espApres.length > 0 && ecartMax(espApres, LsLong) <= N,
        'STUTTER x=0,2 · la longueur change à une frontière : tranches de 4 doubles croches = ' + fr(LsLong / SR) + ' s',
        'espacement moyen ' + fr(moyenne(espApres) / SR) + ' s (attendu ' + fr(4 * 15 / bpm) + ' s ±1 bloc)');
      verif(apres.length > 0 && errGrille(apres, LsLong) <= N && apres[0] >= 2 * LsLong,
        'STUTTER x=0,2 · nouvelles tranches alignées sur la grille (multiples de 4 doubles croches)',
        'première à ' + fr(apres[0] / SR) + ' s = ' + fr(apres[0] / LsLong, 4) + ' × ' + fr(LsLong / SR) + ' s · écart grille max ' + fr(errGrille(apres, LsLong), 3) + ' éch.');
      let pic = 0;
      for (let i = 0; i < sortie.length; i++) { const a = Math.abs(sortie[i]); if (a > pic) pic = a; }
      verif(estFini(sortie), 'STUTTER · aucune sortie NaN/Inf (pic ' + fr(pic, 4) + ')');
    }
  } catch (e) {
    verif(false, 'volet A interrompu par une exception', e && e.stack || e);
  }

  // ================================ VOLET B ================================
  // Le MÊME fichier sert de scénario dans la page (bloc 2) ; le harnais lit son contenu et
  // remplace window.AudioWorkletNode AVANT le geste de démarrage.
  function verifierVoletB(bilan) {
    console.log('');
    console.log('B. INTÉGRATION PAGE (www/index.html, Chrome headless, window.AudioWorkletNode espionné avant le geste)');
    const mesures = bilan.resultat && bilan.resultat.mesures;
    verif(!!bilan.ok, 'bilan du harnais Chrome headless', bilan.erreur || ('durée ' + Math.round(bilan.duree) + ' ms'));
    for (const texte of bilan.exceptions) console.log('  EXCEPTION · ' + texte);
    for (const texte of bilan.erreursConsole) console.log('  CONSOLE.ERROR · ' + texte);
    if (!mesures) {
      verif(false, 'le scénario remonte ses mesures', 'resultat vide');
      return;
    }
    const compteurs = mesures.groupes || {};
    const nPfx = compteurs['tb-pfx'] || 0;
    const nIns = compteurs['tb-ins'] || 0;
    const nDeck = compteurs['tb-deck'] || 0;
    const attendus = nPfx + nIns + nDeck;
    verif(nPfx === 2, 'processeurs tb-pfx (effets de jeu + effets DJ)', nPfx + ' instance(s)');
    verif(nIns === 8, 'processeurs tb-ins (inserts des 8 pistes)', nIns + ' instance(s)');
    verif(nDeck === 2, 'processeurs tb-deck (2 platines DJ créées par TB.dj.fx)', nDeck + ' instance(s)');

    // 1. au démarrage de la lecture
    const play = mesures.play || {};
    const clkPlay = play.clk || [];
    const t0Play = clkPlay.length ? clkPlay[0].t0 : NaN;
    const t0PlayMax = clkPlay.length ? ecartMax(clkPlay.map((x) => x.t0), t0Play) : NaN;
    verif(play.joue === true, 'TB.play() · le transport joue');
    verif(play.recus === attendus && attendus > 0,
      'TB.play() · {y:\'clk\'} reçu par les ' + attendus + ' processeurs',
      String(play.recus) + '/' + attendus + ' · run ' + (clkPlay[0] ? clkPlay[0].run : '?') + ' · bpm ' + (clkPlay[0] ? clkPlay[0].bpm : '?') + ' · t0 ' + fr(t0Play, 6) + ' s');
    const cohérentPlay = clkPlay.length === attendus &&
      clkPlay.every((x) => x.run === 1 && x.bpm === 120 && Number.isFinite(x.t0)) &&
      t0PlayMax <= 1e-9;
    verif(cohérentPlay, 'TB.play() · horloge cohérente pour tous (bpm 120, run 1, même t0)',
      'écart max t0 ' + fr(t0PlayMax, 12) + ' s');

    // 2. décalage du transport pendant la lecture
    const shift = mesures.shift || [];
    const deltas = shift.map((x) => x.delta);
    verif(shift.length === attendus && attendus > 0,
      'TB.transport.shift(0,02) · un nouveau clk pour les ' + attendus + ' processeurs',
      shift.length + '/' + attendus + ' · Δt0 min ' + fr(Math.min(...deltas), 6) + ' / max ' + fr(Math.max(...deltas), 6) + ' s');
    verif(deltas.length === attendus && ecartMax(deltas, 0.02) <= 0.0005,
      'TB.transport.shift(0,02) · t0 décalé de +0,02 s ±0,0005',
      'écart max à +0,02 s : ' + fr(ecartMax(deltas, 0.02), 6) + ' s · t0 après ' + fr(shift[0] ? shift[0].t0 : NaN, 6) + ' s');

    // 3. changement de tempo
    const bpmClk = mesures.bpm || [];
    const t0Bpm = bpmClk.length ? bpmClk[0].t0 : NaN;
    const t0BpmMax = bpmClk.length ? ecartMax(bpmClk.map((x) => x.t0), t0Bpm) : NaN;
    const horloge = mesures.bpmHorloge || null;
    verif(bpmClk.length === attendus && attendus > 0 && bpmClk.every((x) => x.bpm === 128),
      'TB.setBpm(128) · clk bpm 128 pour les ' + attendus + ' processeurs',
      bpmClk.length + '/' + attendus + ' · t0 ' + fr(t0Bpm, 6) + ' s');
    verif(bpmClk.length === attendus && t0BpmMax <= 1e-9 && horloge && Math.abs(horloge.t0 - t0Bpm) <= 1e-9,
      'TB.setBpm(128) · t0 cohérent (même valeur pour tous et DJ.clk)',
      'écart max entre processeurs ' + fr(t0BpmMax, 12) + ' s · DJ.clk t0 ' + fr(horloge ? horloge.t0 : NaN, 6) + ' s');

    // 4. arrêt de la lecture
    const stop = mesures.stop || [];
    verif(stop.length === attendus && attendus > 0 && stop.every((x) => x.run === 0),
      'TB.stop() · clk run=0 pour les ' + attendus + ' processeurs',
      stop.length + '/' + attendus + ' · run ' + (stop[0] ? stop[0].run : '?'));

    // 5. aucune erreur console, rendu hors ligne non régressé
    verif(bilan.exceptions.length === 0 && bilan.erreursConsole.length === 0,
      'aucune exception ni console.error dans la page',
      bilan.exceptions.length + ' exception(s) · ' + bilan.erreursConsole.length + ' console.error');
    const rendu = mesures.rendu || {};
    verif(rendu.nan === 0, 'TB.render(1,{pattern:1}) · nan = 0',
      'peak ' + fr(rendu.peak, 4) + ' · RMS ' + fr(rendu.rmsDb, 2) + ' dB');
    verif(rendu.nan === 0 && rendu.peak > 0.001, 'TB.render(1,{pattern:1}) · rendu audible (peak > 0,001)');
    verif(bilan.duree < 60000, 'essai complet en moins de 60 s', Math.round(bilan.duree) + ' ms');

    console.log('');
    console.log('  Compteurs de messages clk : ' + String(mesures.journalClk) + ' clk sur ' + String(mesures.journalTotal) + ' messages de port au total');
    console.log('  Détail des processeurs suivis : ' + String(mesures.nomsNoeuds));
  }

  function bilanFinal() {
    console.log('');
    if (nbEchecs) {
      console.log('✗ ' + nbEchecs + ' échec(s) sur ' + nbVerifs + ' vérifications.');
      console.log('Rappel : ce fichier d\'essai est le seul modifié — en cas de KO, la mesure ci-dessus et la cause probable sont à rapporter, pas à corriger ici.');
      process.exitCode = 1;
    } else {
      console.log('✓ ' + nbVerifs + ' vérifications : OK');
      process.exitCode = 0;
    }
  }

  try {
    const { lancer } = require('./essai-navigateur.js');
    lancer({
      page: FICHIER_PAGE,
      script: __filename,        // ce même fichier : son bloc « 2. PAGE » devient le scénario
      geste: false,              // le scénario installe l'espion PUIS envoie le geste sur #start
      timeout: 90000
    }).then((bilan) => {
      try { verifierVoletB(bilan); }
      catch (e) { verif(false, 'lecture du bilan du volet B', e && e.stack || e); }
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

/* =====================================================================================
 * 2. QUAND CE FICHIER EST EXÉCUTÉ DANS LA PAGE : le scénario du volet B.
 *    Il dispose des globaux de l'app (TB, document, AudioWorkletNode…) et peut await.
 *    Il pose son résultat sur globalThis.__TB_RESULTAT, que le harnais attend.
 * ===================================================================================== */
if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    const debutScenario = performance.now();
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const attendre = async (predicat, delai, quoi) => {
      const fin = performance.now() + delai;
      while (performance.now() < fin) {
        if (predicat()) return true;
        await dormir(50);
      }
      throw new Error('délai dépassé (' + delai + ' ms) : ' + quoi);
    };

    // ---- 0. espion AudioWorkletNode installé AVANT le moindre démarrage du moteur ----
    // Un Proxy garde le constructeur natif intact (Reflect.construct) et enveloppe seulement
    // port.postMessage : chaque nœud mémorise son nom de processeur et tous ses messages.
    const journal = [];
    const noeuds = [];
    const Origine = window.AudioWorkletNode;
    if (typeof Origine !== 'function') throw new Error('AudioWorkletNode absent de la page');
    window.AudioWorkletNode = new Proxy(Origine, {
      construct(cible, args) {
        const noeud = Reflect.construct(cible, args);
        const rec = { nom: String(args[1]), messages: [] };
        noeuds.push(rec);
        const port = noeud.port;
        const envoi = port.postMessage.bind(port);
        port.postMessage = (m, transfert) => {
          rec.messages.push(m);
          journal.push({ nom: rec.nom, m });
          return transfert !== undefined ? envoi(m, transfert) : envoi(m);
        };
        return noeud;
      }
    });

    // ---- 1. geste de démarrage, comme un doigt sur l'écran ----
    const ov = document.getElementById('start');
    if (!ov) throw new Error('#start introuvable');
    ov.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, composed: true,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0
    }));
    await attendre(() => !!(window.TB && window.TB.ctx && window.TB.ctx.state === 'running'), 30000, 'AudioContext en marche après le geste');
    const M = window.TB;                     // jamais de « const TB » locale : le prédicat ci-dessus a besoin du TB global
    const mesures = { groupes: {}, noeudsVus: noeuds.length };

    // ---- 2. préparation : deux platines (leur nœud tb-deck n'existe qu'à la demande) ----
    if (!M.dj || !M.dj.on) throw new Error('module DJ inactif : impossible de créer les deux platines');
    M.dj.fx(0, 1);                           // crée le nœud tb-deck de la platine A (et envoie ses messages d'init)
    M.dj.fx(1, 1);                           // idem platine B
    await dormir(100);
    for (let k = 0; k < 2; k++) if (!M.dj.deck(k).node) throw new Error('tb-deck ' + k + ' non créé par TB.dj.fx');
    M.setBpm(120);
    if (M.playing) M.stop();
    await dormir(50);

    const groupes = { 'tb-pfx': [], 'tb-ins': [], 'tb-deck': [] };
    for (const rec of noeuds) if (groupes[rec.nom]) groupes[rec.nom].push(rec);
    mesures.groupes = { 'tb-pfx': groupes['tb-pfx'].length, 'tb-ins': groupes['tb-ins'].length, 'tb-deck': groupes['tb-deck'].length };
    mesures.nomsNoeuds = noeuds.map((r) => r.nom).join(', ');
    const dernierClk = (rec) => { for (let i = rec.messages.length - 1; i >= 0; i--) if (rec.messages[i].y === 'clk') return rec.messages[i]; return null; };
    const nbClk = (rec) => { let n = 0; for (const m of rec.messages) if (m.y === 'clk') n++; return n; };

    // ---- 3. au démarrage de la lecture : chaque processeur suivi doit recevoir un {y:'clk'} ----
    const avantPlay = new Map(noeuds.map((r) => [r, nbClk(r)]));
    const tDebutPlay = performance.now();
    await M.play();
    const clkPlay = [];
    for (const r of noeuds) {
      const nouveaux = nbClk(r) - avantPlay.get(r);
      if (nouveaux > 0) clkPlay.push({ nom: r.nom, n: nouveaux, clk: dernierClk(r) });
    }
    mesures.play = {
      joue: !!M.playing,
      ms: performance.now() - tDebutPlay,
      recus: clkPlay.length,
      clk: clkPlay.map((x) => ({ nom: x.nom, n: x.n, run: x.clk.run, bpm: x.clk.bpm, t0: x.clk.t0 }))
    };

    // ---- 4. pendant la lecture : TB.transport.shift(0,02) doit poster un clk à TOUS avec t0 +0,02 ----
    const avantShift = new Map(noeuds.map((r) => [r, dernierClk(r)]));
    M.transport.shift(0.02);
    const shift = [];
    for (const r of noeuds) {
      const a = avantShift.get(r);
      const b = dernierClk(r);
      if (a && b && b !== a) shift.push({ nom: r.nom, delta: b.t0 - a.t0, t0: b.t0 });
    }
    mesures.shift = shift;

    // ---- 5. TB.setBpm(128) doit poster un clk bpm 128 (et t0 cohérent) ----
    const avantBpm = new Map(noeuds.map((r) => [r, dernierClk(r)]));
    M.setBpm(128);
    const bpmClk = [];
    for (const r of noeuds) {
      const b = dernierClk(r);
      if (b && avantBpm.get(r) !== b) bpmClk.push({ nom: r.nom, bpm: b.bpm, t0: b.t0 });
    }
    mesures.bpm = bpmClk;
    mesures.bpmHorloge = M.transport.clock();      // DJ.clk : dernière horloge POSTÉE (posée par postClkDj)

    // ---- 6. TB.stop() doit poster un clk run=0 ----
    const avantStop = new Map(noeuds.map((r) => [r, dernierClk(r)]));
    M.stop();
    const stop = [];
    for (const r of noeuds) {
      const b = dernierClk(r);
      if (b && avantStop.get(r) !== b) stop.push({ nom: r.nom, run: b.run });
    }
    mesures.stop = stop;

    // ---- 7. compteurs et non-régression du rendu hors ligne ----
    mesures.journalClk = journal.filter((x) => x.m.y === 'clk').length;
    mesures.journalTotal = journal.length;
    const tampon = await M.render(1, { pattern: 1 });
    const stats = M.stats(tampon);
    mesures.rendu = { nan: stats.nan, peak: stats.peak, rmsDb: stats.rmsDb, duree: tampon.duration };
    mesures.dureeScenarioMs = performance.now() - debutScenario;
    return { ok: true, mesures };
  })();
}
