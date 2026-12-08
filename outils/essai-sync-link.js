#!/usr/bin/env node
/* TAMBOUR·5 — essai de la SYNCHRO ABLETON LINK (module natif SIMULÉ) dans Chrome headless.
 *
 * Un seul fichier, deux vies :
 *
 *   1. LANCÉ PAR NODE     → `node outils/essai-sync-link.js`
 *      Il démarre Chrome headless par le harnais outils/essai-navigateur.js et lui
 *      donne CE MÊME FICHIER comme scénario (geste:false : c'est le scénario qui
 *      envoie lui-même le PointerEvent('pointerup') sur #start, après avoir posé
 *      son faux module natif et son espion AudioWorkletNode).
 *
 *   2. EXÉCUTÉ DANS LA PAGE → le bloc « 2. SCÉNARIO » pilote l'app RÉELLE
 *      (www/index.html chargée en file://), avec www/interface/ui-link.js tel quel.
 *
 * CE QUI EST SIMULÉ : window.TAMBOUR_LINK_ESSAI. ui-link.js utilise ce repli quand
 * le module natif Capacitor n'existe pas (c'est le cas dans Chrome). Le faux module
 * expose le contrat exact lu par ui-link.js :
 *   linkEnable({on, quantum}) → Promise<{enabled, connected}>
 *   linkState()               → Promise<{active, enabled, peers, tempo, beat, phase,
 *                                        playing, startStop, quantum, hostMs}>
 *   linkSetTempo({bpm})       → Promise (journalise la demande)
 *   linkSetPlaying({playing}) → Promise (journalise la demande)
 *   linkSettings()            → Promise<true>
 * L'horloge de session est VIRTUELLE : phase = fmod(temps_écoulé × bpm/60 + décalage,
 * quantum), le temps étant lu sur performance.now(). Le tempo d'un « autre pair »
 * se change en écrivant dans l'état SIM, la phase s'injecte par SIM.decalage.
 *
 * ESSAIS (voir les seuils dans chaque contrôle ; OK/KO + chiffres bruts) :
 *   1. TEMPO     · pairs=1, tempo 128 → TB.S.bpm → 128 ±0,05 en < 2 s, owner 'link' ;
 *                  boucle tick ≈ 30 Hz ; aucun linkSetTempo parasite.
 *   2. TEMPO     · changement natif 128 → 126 suivi ±0,05 en < 2 s ; tempo local changé
 *                  par une autre source → publié (linkSetTempo) ; pas d'oscillation.
 *   3. PHASE     · écart injecté 0,1 temps corrigé par shifts ≤ 2,5 ms, convergence
 *                  < 8 s ; gros écart 0,4 temps → aucune correction > 2,5 ms, pas de saut.
 *   4. PEERS 0   · tempo natif 90 non écrasé, autorité levée (owner non-link, écart connu
 *                  si ui-link la garde sur enabled), puis pairs=2 → reprise.
 *   5. START/STOP· l'état playing Link (false→true puis true→false) démarre puis arrête
 *                  TAMBOUR UNE SEULE FOIS (transitions de TB.playing comptées).
 *   6. CONFLIT   · platine 100 BPM en lecture + TB.dj.follow(0) : sous Link le BPM reste
 *                  128 (TAMBOUR SUIT ignoré via owner) ; après LINK.enable(false), le
 *                  suivi reprend (≈100 BPM ±2 en 3 s).
 *   7. EFFETS    · chaque correction Link poste un clk aux 2 nœuds tb-pfx (espion
 *                  AudioWorkletNode posé avant le geste) et TB.transport.clock().t0
 *                  a changé du même delta que le shift.
 *   8. DÉSACTIVATION · plus aucun linkState() après LINK.enable(false), owner '',
 *                  aucune exception, aucun console.error.
 *
 * MESURES BRUTES affichées : BPM successifs, écarts de phase, amplitudes max et
 * nombre des shifts, nombre de clk, transitions play/stop, owner à chaque étape.
 *
 * LIMITES : Link est simulé (pas de LinkKit réel, pas d'horloge réseau, pas de
 * latence Wi-Fi) ; Chrome headless n'a pas de sortie audio réelle. Ce fichier ne
 * modifie QUE lui-même : en cas de KO, il rapporte la mesure et la cause probable,
 * il ne corrige ni ui-link.js ni le moteur.
 *
 * Usage :
 *   node outils/essai-sync-link.js                       (recommandé : lanceur + scénario)
 *   node outils/essai-navigateur.js --sans-geste --script outils/essai-sync-link.js
 *     (--sans-geste est obligatoire : le scénario installe faux Link et espion AVANT le geste)
 *   node --check outils/essai-sync-link.js
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

/* =====================================================================================
 * 1. QUAND CE FICHIER EST LANCÉ PAR NODE : lanceur du harnais + bilan.
 * ===================================================================================== */
if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const { lancer } = require('./essai-navigateur.js');

  // affichage à la française : décimale à virgule
  const fr = (x, n = 3) => (typeof x === 'number' && Number.isFinite(x) ? x.toFixed(n).replace('.', ',') : String(x));
  const frMs = (x, n = 1) => fr(x, n) + ' ms';
  const liste = (a, n = 2) => (Array.isArray(a) && a.length ? a.map((x) => fr(x, n)).join(' → ') : '—');
  const millisecondes = (s) => (typeof s === 'number' && Number.isFinite(s) ? fr(s * 1000, 3) + ' ms' : '—');

  let verifs = 0;
  let echecs = 0;
  function verif(ok, nom, detail) {
    verifs++;
    if (!ok) echecs++;
    console.log((ok ? '  OK   ' : '  KO   ') + nom + (detail ? ' · ' + detail : ''));
  }

  // ---------------------------------------------------------------------------
  // Mesures brutes : les chiffres demandés par le cahier de l'essai, sans filtre.
  // ---------------------------------------------------------------------------
  function mesuresBrutes(mesures, resultat) {
    const m = mesures || {};
    const moteur = m.moteur || {};
    const noeuds = m.noeuds || {};
    const tempo = m.tempo || {};
    const phase = m.phase || {};
    const peers = m.peers || {};
    const startStop = m.startStop || {};
    const conflit = m.conflit || {};
    const desac = m.desactivation || {};

    console.log('  Moteur              : ' + (moteur.tb ? 'TB chargé' : 'TB ?') + ' · AudioContext ' +
      String(moteur.audio || '?') + ' · ' + String(moteur.echantillonsParSeconde || '?') + ' Hz · module DJ ' +
      (moteur.dj ? 'actif' : 'inactif') + ' · ' + String(moteur.pistes == null ? '?' : moteur.pistes) + ' pistes actives');
    console.log('  Espion AudioWorklet : ' + String(noeuds.total || 0) + ' nœuds · ' + String(noeuds.pfx || 0) +
      ' nœuds tb-pfx · ' + String(noeuds.liste || '—'));
    const fl = m.fauxLink || {};
    console.log('  Faux Link           : linkState ' + String(fl.appelsState || 0) + ' appels · linkSetTempo ' +
      String(fl.linkSetTempo || 0) + ' appels · linkSetPlaying ' + String(fl.linkSetPlaying || 0) + ' appels');
    if (m.tick) {
      console.log('  Boucle tick         : ' + String(m.tick.appels) + ' linkState en ' + frMs(m.tick.fenetreMs, 0) +
        ' → ' + fr(m.tick.hz, 1) + ' appels/s (théorique ≈ 30/s à 33 ms)');
    }

    // --- tempo ---
    if (tempo.adoption) {
      console.log('  Tempo · adoption    : départ ' + fr(tempo.depart, 2) + ' BPM · BPM successifs ' +
        liste((tempo.adoption.echantillons || []).map((e) => e.bpm), 2) + ' · convergence ' +
        frMs(tempo.adoption.convergenceMs, 0) + ' · owner ' + String(tempo.adoption.owner || '?'));
    }
    if (tempo.changementNatif) {
      console.log('  Tempo · natif 126   : BPM ' + fr(tempo.changementNatif.bpmAvant, 2) + ' → ' +
        fr(tempo.changementNatif.bpmFinal, 2) + ' en ' + frMs(tempo.changementNatif.convergenceMs, 0) +
        ' · linkSetTempo pendant la réception : ' + String(tempo.changementNatif.publicationsPendant) +
        ' · BPM successifs ' + liste(tempo.changementNatif.echantillons || [], 2));
    }
    if (tempo.publicationLocale) {
      console.log('  Tempo · local→Link  : TB.setBpm(' + fr(tempo.publicationLocale.bpm, 2) + ') → linkSetTempo ' +
        String(tempo.publicationLocale.appels.length) + ' appel(s) ' +
        liste((tempo.publicationLocale.appels || []).map((a) => a.bpm), 2) +
        ' · tempo de la session ' + fr(tempo.publicationLocale.tempoSession, 2) +
        ' · publications pendant 1 s de stabilité : ' + String(tempo.publicationLocale.publicationsStabilite) +
        ' · changements de BPM : ' + String(tempo.publicationLocale.changementsBpm));
    }
    if (Array.isArray(tempo.journalLinkSetTempo)) {
      console.log('  linkSetTempo (tous) : ' + (tempo.journalLinkSetTempo.length
        ? tempo.journalLinkSetTempo.map((a) => fr(a.bpm, 2) + ' à ' + frMs(a.ms, 0)).join(' · ')
        : 'aucun appel (l\'app reçoit le tempo de la session, elle ne le publie pas)'));
    }

    // --- phase ---
    for (const cle of ['petit', 'gros']) {
      const p = phase[cle];
      if (!p) continue;
      const stats = p.stats || {};
      console.log('  Phase · ' + (cle === 'petit' ? 'écart 0,1' : 'écart 0,4') + '     : injecté ' +
        fr(p.injecte, 4) + ' temps · final ' + fr(p.final, 4) + ' temps · convergence ' +
        (p.convergenceOk ? frMs(p.convergenceMs, 0) : 'ÉCHEC (' + frMs(p.convergenceMs, 0) + ')') +
        ' · ' + String(stats.nb || 0) + ' corrections · amplitude max ' + millisecondes(stats.max) +
        ' · intervalle min entre corrections ' + (stats.minGap == null ? '—' : frMs(stats.minGap, 1)) +
        ' · échantillons ' + String((p.echantillons || []).length));
      if (cle === 'petit' && Array.isArray(p.echantillons)) {
        console.log('      écart de phase (ms → temps) : ' +
          p.echantillons.slice(0, 30).map((e) => e[0] + ':' + fr(e[1], 3)).join('  '));
      }
    }

    // --- effets ---
    if (phase.effets) {
      const e = phase.effets;
      console.log('  Effets · clk        : ' + String(e.nbShifts) + ' corrections Link → ' + String(e.clkTotal) +
        ' messages clk sur ' + String(e.nbPfx) + ' nœuds tb-pfx · bpm des clk [' + String((e.bpmsClk || []).join(', ')) + ']' +
        ' · max |Δ t0 − shift| = ' + millisecondes(e.ecartT0) + ' · max |Δ DJ.clk.t0 − shift| = ' + millisecondes(e.ecartDJ) +
        ' · corrections complètes ' + String(e.nbBons) + '/' + String(e.nbShifts));
    }

    // --- peers ---
    if (peers.mesure) {
      console.log('  Peers 0             : tempo natif 90 · BPM local successifs ' +
        liste(peers.mesure.bpmEchantillons || [], 2) + ' · écart max au local 128 = ' +
        fr(peers.mesure.deviationMax, 4) + ' BPM · owner mesuré ' + String(peers.mesure.owner || '(vide)') +
        ' · corrections pendant la fenêtre : ' + String(peers.mesure.shifts) +
        ' · reprise pairs=2 → ' + fr(peers.reprise.bpmFinal, 2) + ' BPM en ' + frMs(peers.reprise.convergenceMs, 0));
    }

    // --- start / stop ---
    if (startStop.transitions) {
      console.log('  Start/Stop          : transitions de TB.playing ' +
        (startStop.transitions.length
          ? startStop.transitions.map((t) => (t.joue ? 'false→true' : 'true→false') + ' à ' + frMs(t.ms, 0)).join(' · ')
          : 'aucune') +
        ' · linkSetPlaying journalisés [' + (startStop.journalLinkSetPlaying || []).join(', ') + ']' +
        ' · TAMBOUR jouait entre les deux : ' + (startStop.aJoue ? 'oui' : 'non'));
    }

    // --- conflit ---
    if (conflit.mesure) {
      console.log('  Conflit             : platine A ' + fr(conflit.mesure.bpmPlatine, 2) + ' BPM (ss ' +
        fr(conflit.mesure.ss, 3) + ') · TB.dj.follow(0) · owner avant ' + String(conflit.mesure.ownerAvant || '(vide)') +
        ' · BPM sous Link ' + liste(conflit.mesure.bpmEchantillons || [], 2) +
        ' (écart max à 128 : ' + fr(conflit.mesure.deviationMax, 4) + ') · owner après LINK.enable(false) ' +
        String(conflit.mesure.ownerApres || '(vide)') + ' · reprise ' + fr(conflit.mesure.bpmReprise, 2) +
        ' BPM en ' + frMs(conflit.mesure.repriseMs, 0) + ' · corrections pendant la fenêtre sous Link : ' +
        String(conflit.mesure.shiftsSousLink));
    }

    // --- désactivation ---
    if (desac.ownerFinal != null) {
      console.log('  Désactivation       : owner final ' + String(desac.ownerFinal || '(vide)') + ' · LINK.on ' +
        String(desac.on) + ' · LINK.state ' + String(desac.state) + ' · linkState avant extinction ' +
        String(desac.appelsAvantExtinction) + ' appels en ' + frMs(desac.fenetreAvantMs, 0) +
        ' · linkState après extinction ' + String(desac.appelsApresExtinction) + ' appels en ' +
        frMs(desac.fenetreApresMs, 0));
    }

    // --- durées ---
    if (Array.isArray(m.groupes) && m.groupes.length) {
      console.log('  Durées des groupes  : ' + m.groupes.map((g) => g.nom.split('.')[0] + ' → ' + frMs(g.ms, 0)).join(' · '));
    }
    if (resultat && resultat.dureeScenarioMs != null) {
      console.log('  Durée du scénario   : ' + frMs(resultat.dureeScenarioMs, 0));
    }
  }

  // ---------------------------------------------------------------------------
  // Bilan : contrôles du scénario + propreté du harnais (exceptions, console.error).
  // ---------------------------------------------------------------------------
  function verifier(bilan) {
    const resultat = (bilan && bilan.resultat) || null;
    const controles = resultat && Array.isArray(resultat.controles) ? resultat.controles : [];
    const mesures = (resultat && resultat.mesures) || {};

    console.log('--- CONTRÔLES ---');
    if (!controles.length) {
      verif(false, 'le scénario a renvoyé ses contrôles',
        'aucun contrôle' + (bilan && bilan.erreur ? ' · erreur du harnais : ' + bilan.erreur : '') +
        (bilan && bilan.exceptions && bilan.exceptions.length ? ' · ' + bilan.exceptions.join(' ; ') : ''));
    }
    for (const c of controles) verif(c.ok, c.nom, c.detail);

    console.log('');
    console.log('--- BILAN ---');
    const exceptions = (bilan && bilan.exceptions) || [];
    const erreursConsole = (bilan && bilan.erreursConsole) || [];
    verif(!!(bilan && bilan.ok), 'bilan du harnais (aucune exception, aucun console.error)',
      (bilan && bilan.erreur ? 'erreur : ' + bilan.erreur + ' · ' : '') +
      exceptions.length + ' exception(s) · ' + erreursConsole.length + ' console.error');
    for (const t of exceptions) console.log('         EXCEPTION · ' + t);
    for (const t of erreursConsole) console.log('         CONSOLE.ERROR · ' + t);
    verif(!!(resultat && resultat.ok === true), 'le scénario s\'est déroulé sans erreur fatale',
      resultat && resultat.erreur ? String(resultat.erreur) : '');
    verif(!!(bilan && bilan.duree < 90000), 'essai complet en moins de 90 s',
      (bilan ? Math.round(bilan.duree) : '?') + ' ms');

    console.log('');
    console.log('--- MESURES BRUTES ---');
    mesuresBrutes(mesures, resultat);
  }

  console.log('TAMBOUR·5 — ESSAI SYNCHRO ABLETON LINK (module natif simulé, Chrome headless)');
  console.log('Date : ' + new Date().toISOString());
  console.log('Harnais : outils/essai-navigateur.js · page www/index.html · geste de démarrage envoyé par le scénario');
  console.log('');

  lancer({
    page: 'www/index.html',
    script: __filename,   // ce même fichier : son bloc « 2. SCÉNARIO » devient l'essai
    geste: false,         // le scénario installe faux Link + espion PUIS envoie le geste
    timeout: 90000
  }).then((bilan) => {
    try {
      verifier(bilan);
    } catch (e) {
      verif(false, 'lecture du bilan du scénario', (e && e.stack) || e);
    }
    console.log('');
    if (echecs === 0) {
      console.log('✓ ' + verifs + ' vérifications : OK');
      process.exitCode = 0;
    } else {
      console.log('✗ ' + echecs + ' échec(s) sur ' + verifs + ' vérifications.');
      console.log('Rappel : seul outils/essai-sync-link.js est écrit. En cas de KO, la mesure ci-dessus et la');
      console.log('cause probable sont à rapporter — ui-link.js et le moteur ne sont pas corrigés par cet essai.');
      process.exitCode = 1;
    }
  }).catch((e) => {
    verif(false, 'le harnais Chrome headless a échoué', (e && e.message) || e);
    console.log('');
    console.log('✗ 1 échec sur ' + verifs + ' vérifications.');
    process.exitCode = 1;
  });
}

/* =====================================================================================
 * 2. QUAND CE FICHIER EST EXÉCUTÉ DANS LA PAGE : le scénario de l'essai.
 *    Le contenu est le corps d'une fonction async : await permis, globaux de la page
 *    (TB, LINK, CTRL, document, AudioWorkletNode…) disponibles. Aucune écriture dans
 *    l'app : on n'installe que window.TAMBOUR_LINK_ESSAI (repli prévu par ui-link.js)
 *    et on remplace window.AudioWorkletNode le temps du scénario (espion).
 * ===================================================================================== */
if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    const T_DEBUT = performance.now();

    // ---------------------------------------------------------------------------------
    // Outils généraux (mêmes conventions que outils/essai-exemple.js)
    // ---------------------------------------------------------------------------------
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const fr = (x, n = 3) => (typeof x === 'number' && Number.isFinite(x) ? x.toFixed(n).replace('.', ',') : String(x));
    const msFr = (x, n = 1) => (typeof x === 'number' && Number.isFinite(x) ? fr(x, n) + ' ms' : '—');        // x en millisecondes
    const secMs = (x, n = 3) => (typeof x === 'number' && Number.isFinite(x) ? fr(x * 1000, n) + ' ms' : '—');  // x en secondes
    const arrondi = (x, n = 4) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);
    const liste = (a, n = 2) => (Array.isArray(a) && a.length ? a.map((x) => fr(x, n)).join(' → ') : '—');
    const ecartMax = (arr, cible) => {
      let max = 0;
      for (const v of arr) if (Number.isFinite(v)) max = Math.max(max, Math.abs(v - cible));
      return max;
    };
    // attend un prédicat ; rend { ok, ms } — ne lève jamais : le contrôle dit ce qui manque
    const attendreCondition = async (predicat, delai, pas) => {
      const debut = performance.now();
      for (;;) {
        let v = null;
        try { v = predicat(); } catch (e) { v = null; }
        if (v) return { ok: true, ms: performance.now() - debut };
        if (performance.now() - debut >= delai) return { ok: false, ms: performance.now() - debut };
        await dormir(pas || 20);
      }
    };

    const controles = [];
    const verif = (nom, condition, detail) => {
      const ok = !!condition;
      controles.push({ nom, ok, detail: detail == null ? '' : String(detail) });
      return ok;
    };
    const mesures = {
      date: new Date().toISOString(),
      groupes: [], moteur: {}, fauxLink: {}, noeuds: {}, tick: {},
      tempo: {}, phase: {}, peers: {}, startStop: {}, conflit: {}, desactivation: {}
    };
    const groupe = async (nom, fn) => {
      const debut = performance.now();
      try {
        await fn();
      } catch (e) {
        verif(nom + ' · exécution', false, 'exception : ' + ((e && (e.stack || e.message)) || e));
      }
      mesures.groupes.push({ nom, ms: Math.round(performance.now() - debut) });
    };

    // état du faux module natif, manipulé par le scénario comme le ferait le réseau Link
    const SIM = {
      on: false, enabled: false, active: true, peers: 1, tempo: 128, playing: false, startStop: false,
      quantum: 4, beats: 0, dernier: performance.now(), decalage: 0,
      appelsState: 0, journalTempo: [], journalPlaying: []
    };
    // horloge VIRTUELLE : phase = position réelle dans le quantum, en temps, qui avance au tempo
    const avancer = () => {
      const t = performance.now();
      SIM.beats += (t - SIM.dernier) / 1000 * (SIM.tempo / 60);
      SIM.dernier = t;
    };
    const horloge = () => {
      avancer();
      const q = SIM.quantum;
      const b = SIM.beats + SIM.decalage;
      return { beat: b, phase: ((b % q) + q) % q };
    };

    // ---------------------------------------------------------------------------------
    // État partagé du scénario (rempli par les groupes, lu par le nettoyage final)
    // ---------------------------------------------------------------------------------
    let M = null;            // window.TB
    let LIEN = null;         // LINK de www/interface/ui-link.js
    let FauxLink = null;     // window.TAMBOUR_LINK_ESSAI
    let VraiNode = null;     // constructeur AudioWorkletNode d'origine
    let vraiShift = null;    // TB.transport.shift d'origine
    let noeudsPfx = [];      // espions des 2 nœuds tb-pfx
    const shifts = [];       // journal de toutes les corrections de transport observées
    const shiftsPhase = { petit: [], gros: [] };

    // ---------------------------------------------------------------------------------
    // Espion AudioWorkletNode : installé AVANT le geste (le graphe audio est construit
    // par TB.init() pendant le geste). Chaque nœud note son nom de processeur (__nom)
    // et TOUS les messages de son port (dont les {y:'clk'} de postClk()).
    // ---------------------------------------------------------------------------------
    try {
      VraiNode = window.AudioWorkletNode;
      if (typeof VraiNode !== 'function') throw new Error('AudioWorkletNode absent de la page');
      const journalNoeuds = [];
      window.AudioWorkletNode = new Proxy(VraiNode, {
        construct(cible, args) {
          const noeud = Reflect.construct(cible, args);
          const rec = { nom: String(args[1]), messages: [] };
          journalNoeuds.push(rec);
          try { noeud.__nom = rec.nom; } catch (e) { /* propriété refusée : le journal suffit */ }
          const port = noeud.port;
          const envoi = port.postMessage.bind(port);
          port.postMessage = (m, transfert) => {
            rec.messages.push(m);
            return transfert !== undefined ? envoi(m, transfert) : envoi(m);
          };
          return noeud;
        }
      });
      // exposé pour les groupes (variable de portée du scénario)
      globalThis.__NOEUDS_ESSAI_LINK = journalNoeuds;
    } catch (e) {
      verif('espion AudioWorkletNode installé avant le geste', false, String((e && e.message) || e));
    }

    // ---------------------------------------------------------------------------------
    // Faux module natif Ableton Link — installé AVANT LINK.enable (ui-link lit P() à
    // chaque appel ; window.TAMBOUR_LINK_ESSAI est son repli quand Capacitor est absent).
    // ---------------------------------------------------------------------------------
    FauxLink = {
      async linkEnable(opt) {
        SIM.on = !!(opt && opt.on);
        SIM.enabled = SIM.on;
        if (opt && opt.quantum) SIM.quantum = opt.quantum;
        if (SIM.on) { SIM.beats = 0; SIM.decalage = 0; SIM.dernier = performance.now(); }
        return { enabled: SIM.enabled, connected: SIM.peers > 0 };
      },
      async linkState() {
        SIM.appelsState++;
        const h = horloge();
        return {
          active: SIM.on && SIM.active,
          enabled: SIM.enabled,
          connected: SIM.peers > 0,
          peers: SIM.peers,
          tempo: SIM.tempo,
          beat: h.beat,
          phase: h.phase,
          playing: SIM.playing,
          startStop: SIM.startStop,
          quantum: SIM.quantum,
          hostMs: performance.now()
        };
      },
      async linkSetTempo(opt) {
        const bpm = +(opt && opt.bpm);
        SIM.tempo = bpm;                      // publier le tempo change vraiment la session
        SIM.journalTempo.push({ bpm, ms: Math.round(performance.now() - T_DEBUT) });
      },
      async linkSetPlaying(opt) {
        SIM.journalPlaying.push(!!(opt && opt.playing));
      },
      async linkSettings() { return true; }
    };
    try { window.TAMBOUR_LINK_ESSAI = FauxLink; } catch (e) {
      verif('faux module window.TAMBOUR_LINK_ESSAI installé', false, String((e && e.message) || e));
    }

    // ---------------------------------------------------------------------------------
    // Lecture de l'écart de phase (même formule que ui-link.js) et injection d'un écart
    // connu en décalant la phase NATIVE (SIM.decalage, en temps).
    // ---------------------------------------------------------------------------------
    const wrapQ = (x, q) => { x = ((x % q) + q) % q; return x > q / 2 ? x - q : x; };
    const ecartPhase = () => {
      if (!M || !SIM) return NaN;
      const b = M.transport.beat();
      if (b == null) return NaN;
      const h = horloge();
      const q = SIM.quantum;
      const beatSec = 60 / (M.S.bpm || 120);
      const offset = (LIEN && LIEN.offset) || 0;
      return wrapQ(h.phase + offset / 1000 / beatSec - (b % q), q);
    };
    const injecterEcart = (cible) => {
      for (let k = 0; k < 2; k++) {
        const d = ecartPhase();
        if (!Number.isFinite(d)) return NaN;
        const delta = cible - d;
        if (Math.abs(delta) < 1e-7) break;
        SIM.decalage += delta;
      }
      return ecartPhase();
    };
    // attend que l'écart mesuré reste 3 échantillons de suite sous le seuil (zone morte 0,012 + bruit de lecture)
    const mesurerConvergence = async (delaiMs, seuil) => {
      const debut = performance.now();
      const echantillons = [];
      let suite = 0;
      while (performance.now() - debut < delaiMs) {
        await dormir(25);
        const e = ecartPhase();
        echantillons.push([Math.round(performance.now() - debut), arrondi(e, 4)]);
        if (Number.isFinite(e) && Math.abs(e) < (seuil || 0.03)) {
          if (++suite >= 3) return { ok: true, ms: performance.now() - debut, final: e, echantillons };
        } else suite = 0;
      }
      return { ok: false, ms: delaiMs, final: ecartPhase(), echantillons };
    };
    // statistiques d'une fenêtre de corrections : bornes, clk postés aux tb-pfx, t0 cohérent
    const statsShifts = (arr) => {
      const st = { nb: arr.length, max: 0, minGap: null, clkTotal: 0, ecartT0: 0, ecartDJ: 0, nbBons: 0, runsKo: 0, bpms: {} };
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        st.max = Math.max(st.max, Math.abs(s.dt));
        if (i) {
          const gap = s.t - arr[i - 1].t;
          st.minGap = st.minGap == null ? gap : Math.min(st.minGap, gap);
        }
        let bon = s.pfx.length === 2;
        for (const p of s.pfx) {
          st.clkTotal += p.nouveaux;
          if (p.nouveaux !== 1) bon = false;
          if (p.run !== 1) { bon = false; st.runsKo++; }
          if (p.bpm != null) st.bpms[p.bpm] = (st.bpms[p.bpm] || 0) + 1; else bon = false;
          if (p.deltaT0 != null) st.ecartT0 = Math.max(st.ecartT0, Math.abs(p.deltaT0 - s.dt));
          else bon = false;
        }
        if (s.dj && s.dj.deltaT0 != null) st.ecartDJ = Math.max(st.ecartDJ, Math.abs(s.dj.deltaT0 - s.dt));
        else bon = false;
        if (bon) st.nbBons++;
      }
      return st;
    };

    // WAV PCM16 mono synthétique (clics de grosse caisse au tempo demandé), pour TB.dj.load.
    const SR_WAV = 44100;
    const fabriquerWav = (bpm, departT, duree) => {
      const sr = SR_WAV, sec = duree || 12, depart = departT == null ? 0.1 : departT;
      const n = Math.round(sec * sr);
      const tampon = new ArrayBuffer(44 + n * 2);
      const dv = new DataView(tampon);
      const texte = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
      texte(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); texte(8, 'WAVE'); texte(12, 'fmt ');
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
      texte(36, 'data'); dv.setUint32(40, n * 2, true);
      const periode = 60 / bpm;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = Math.floor((t - depart) / periode);
        let v = 0;
        if (k >= 0) {
          const d = t - (depart + k * periode);
          if (d < 0.06) v = 0.8 * Math.exp(-d / 0.02) * Math.sin(2 * Math.PI * 70 * d);
        }
        dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true);
      }
      return tampon;
    };

    // =================================================================================
    // DÉROULÉ DES ESSAIS
    // =================================================================================
    try {
      // -------------------------------------------------------------------------------
      // 0. Installation (déjà faite) + geste de démarrage de l'app.
      // -------------------------------------------------------------------------------
      await groupe('0. Installation du faux Link, espion et démarrage de l\'app', async () => {
        verif('espion AudioWorkletNode en place avant tout nœud du moteur',
          typeof VraiNode === 'function' && Array.isArray(globalThis.__NOEUDS_ESSAI_LINK));
        verif('faux module TAMBOUR_LINK_ESSAI en place avant LINK.enable', !!window.TAMBOUR_LINK_ESSAI &&
          typeof window.TAMBOUR_LINK_ESSAI.linkState === 'function');

        // geste réel : PointerEvent('pointerup') sur #start, comme un doigt sur l'écran
        const ov = document.getElementById('start');
        if (!ov) throw new Error('#start introuvable : impossible de démarrer l\'app');
        ov.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, composed: true,
          pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0
        }));
        const demarrage = await attendreCondition(
          () => !!(window.TB && window.TB.ctx && window.TB.ctx.state === 'running'), 30000, 50);
        if (!demarrage.ok) throw new Error('AudioContext jamais démarré après le geste');
        verif('geste sur #start : AudioContext en marche', true, 'en ' + msFr(demarrage.ms, 1));

        M = window.TB;
        if (typeof LINK === 'undefined' || !LINK || typeof LINK.enable !== 'function') {
          throw new Error('LINK absent : www/interface/ui-link.js n\'est pas chargé');
        }
        LIEN = LINK;
        mesures.moteur = {
          tb: true, audio: M.ctx.state, echantillonsParSeconde: M.ctx.sampleRate,
          dj: !!(M.dj && M.dj.on), pistes: M.pistes ? M.pistes.actives.length : null, bpmDepart: M.S.bpm
        };
        verif('moteur TB chargé (S, transport, sync, dj)', !!M.S && typeof M.transport.shift === 'function' &&
          !!(M.sync && typeof M.sync.set === 'function') && !!(M.dj && M.dj.on));

        // ui-link.js relance Link au chargement par setTimeout(…, 1500) SI localStorage disait allumé ;
        // profil Chrome neuf → rien ne se passe, mais on attend la fenêtre pour qu'il ne réveille pas
        // Link au milieu de l'essai 1.
        await dormir(1600);
        verif('Link éteint au départ (on=false, owner vide, état natif inconnu)', LIEN.on === false &&
          M.sync.owner === '' && LIEN.state === null, 'owner mesuré « ' + M.sync.owner + ' »');
        verif('réglages Link neufs : quantum 4, décalage 0 ms', LIEN.quantum === 4 && LIEN.offset === 0,
          'quantum ' + LIEN.quantum + ' · décalage ' + LIEN.offset + ' ms');
        verif('faux module choisi par P() (LINK.available)', LIEN.available === true);

        const journalNoeuds = globalThis.__NOEUDS_ESSAI_LINK || [];
        noeudsPfx = journalNoeuds.filter((r) => r.nom === 'tb-pfx');
        const noms = journalNoeuds.map((r) => r.nom);
        const uniques = noms.filter((n, i) => noms.indexOf(n) === i);
        mesures.noeuds = { total: journalNoeuds.length, pfx: noeudsPfx.length, liste: uniques.join(', ') };
        verif('2 nœuds tb-pfx construits par le moteur (effets de jeu + effets DJ)',
          noeudsPfx.length === 2, noeudsPfx.length + ' trouvé(s) · nœuds : ' + uniques.join(', '));
        mesures.fauxLink = {
          appelsState: SIM.appelsState, linkSetTempo: SIM.journalTempo.length,
          linkSetPlaying: SIM.journalPlaying.length
        };
      });

      // -------------------------------------------------------------------------------
      // 1. TEMPO : la session Link (1 pair, 128 BPM) impose son tempo à TAMBOUR.
      // -------------------------------------------------------------------------------
      await groupe('1. Tempo · adoption du tempo de la session (128)', async () => {
        if (M.playing) M.stop();
        M.setBpm(120);
        SIM.peers = 1; SIM.tempo = 128; SIM.playing = false; SIM.startStop = false;
        const appels0 = SIM.appelsState;
        const pubs0 = SIM.journalTempo.length;
        const t0 = performance.now();
        const actif = await LIEN.enable(true);
        verif('LINK.enable(true) accepté par le faux module natif', actif === true);
        const conv = await attendreCondition(() => Math.abs(M.S.bpm - 128) <= 0.05, 2000, 20);
        const ms = performance.now() - t0;
        verif('TEMPO · pairs=1, tempo 128 → TB.S.bpm = 128 ±0,05 en < 2 s',
          conv.ok && Math.abs(M.S.bpm - 128) <= 0.05 && ms < 2000,
          'BPM ' + fr(M.S.bpm, 3) + ' · convergence ' + msFr(ms, 1));
        verif('SYNC · owner = « link » après activation', M.sync.owner === 'link',
          'owner = « ' + M.sync.owner + ' »');

        const echantillons = [];
        for (let i = 0; i < 6; i++) {
          echantillons.push({ ms: Math.round(performance.now() - t0), bpm: arrondi(M.S.bpm, 2) });
          await dormir(100);
        }
        const appels = SIM.appelsState - appels0;
        const fenetreMs = performance.now() - t0;
        const hz = appels / (fenetreMs / 1000);
        mesures.tick = { appels, fenetreMs: Math.round(fenetreMs), hz: arrondi(hz, 1) };
        verif('LINK.enable(true) démarre la boucle tick (≈ 33 ms → ≈ 30 linkState/s)',
          appels >= 3 && hz > 10 && hz < 60, appels + ' linkState en ' + Math.round(fenetreMs) + ' ms → ' + fr(hz, 1) + '/s');
        verif('TEMPO · aucun linkSetTempo parasite pendant l\'adoption (pas d\'oscillation)',
          SIM.journalTempo.length === pubs0, (SIM.journalTempo.length - pubs0) + ' appel(s) linkSetTempo');
        verif('LINK.state relu par ui-link (peers, tempo, phase, playing, startStop)',
          !!LIEN.state && LIEN.state.peers === 1 && Math.abs(LIEN.state.tempo - 128) <= 1e-9 &&
          typeof LIEN.state.phase === 'number' && typeof LIEN.state.playing === 'boolean' &&
          typeof LIEN.state.startStop === 'boolean');
        mesures.tempo.depart = 120;
        mesures.tempo.adoption = {
          convergenceMs: Math.round(ms), bpmFinal: arrondi(M.S.bpm, 4), echantillons,
          owner: M.sync.owner, appelsLinkState: appels, hz: arrondi(hz, 1)
        };
        verif('voyant LINK de l\'afficheur BPM (badge « LINK 1 »)', LIEN.badge === 'LINK 1', 'badge = « ' + LIEN.badge + ' »');
      });

      // -------------------------------------------------------------------------------
      // 2. TEMPO : changement décidé par un AUTRE pair (128 → 126), puis tempo local
      //    changé par une autre source, qui doit être PUBLIÉ vers Link, sans oscillation.
      // -------------------------------------------------------------------------------
      await groupe('2. Tempo · changement Link 128 → 126, puis tempo local publié', async () => {
        // a) la session change de tempo : TAMBOUR doit suivre, sans publier en retour
        const pubs0 = SIM.journalTempo.length;
        const ech = [];
        const t0 = performance.now();
        SIM.tempo = 126;
        const conv = await attendreCondition(() => Math.abs(M.S.bpm - 126) <= 0.05, 2000, 20);
        const ms = performance.now() - t0;
        for (let i = 0; i < 5; i++) { ech.push(arrondi(M.S.bpm, 2)); await dormir(100); }
        const bpmReception = M.S.bpm;
        const pubsPendantReception = SIM.journalTempo.length - pubs0;
        verif('TEMPO · changement natif 128 → 126 suivi à ±0,05 en < 2 s',
          conv.ok && Math.abs(bpmReception - 126) <= 0.05 && ms < 2000,
          'BPM ' + fr(bpmReception, 3) + ' · convergence ' + msFr(ms, 1) + ' · BPM successifs ' + liste(ech, 2));
        verif('TEMPO · aucune publication (linkSetTempo) pendant la réception du tempo',
          pubsPendantReception === 0, pubsPendantReception + ' appel(s) parasite(s)');

        // b) le tempo local change par une autre source : ui-link doit le publier vers Link
        const pubs1 = SIM.journalTempo.length;
        M.setBpm(126.5);
        await dormir(180);
        const appels = SIM.journalTempo.slice(pubs1);
        const tempoSessionPublie = SIM.tempo;
        verif('TEMPO · tempo local changé (126,5) publié vers Link (linkSetTempo)',
          appels.length === 1 && Math.abs((appels[0] && appels[0].bpm) - 126.5) <= 1e-9,
          appels.length + ' appel(s) : ' + appels.map((a) => fr(a.bpm, 2)).join(', '));
        verif('TEMPO · le tempo publié devient celui de la session Link',
          Math.abs(tempoSessionPublie - 126.5) <= 1e-9, 'tempo session ' + fr(tempoSessionPublie, 2));

        // c) sur 1 s, plus aucune publication et aucun mouvement de BPM : pas d'oscillation
        const pubs2 = SIM.journalTempo.length;
        let prec = M.S.bpm;
        const changements = [];
        const t1 = performance.now();
        while (performance.now() - t1 < 1000) {
          await dormir(100);
          if (Math.abs(M.S.bpm - prec) > 0.004) { changements.push([arrondi(prec, 3), arrondi(M.S.bpm, 3)]); prec = M.S.bpm; }
        }
        verif('TEMPO · pas d\'oscillation : 0 publication et BPM stable sur 1 s',
          SIM.journalTempo.length === pubs2 && changements.length === 0,
          (SIM.journalTempo.length - pubs2) + ' publication(s) · ' + changements.length + ' changement(s) de BPM');

        // d) retour à 128 par la session (préparation des essais suivants)
        SIM.tempo = 128;
        const conv2 = await attendreCondition(() => Math.abs(M.S.bpm - 128) <= 0.05, 2000, 20);
        verif('TEMPO · retour à 128 par la session (préparation)', conv2.ok, 'BPM ' + fr(M.S.bpm, 3));

        mesures.tempo.changementNatif = {
          bpmAvant: 128, bpmFinal: arrondi(bpmReception, 4), convergenceMs: Math.round(ms),
          publicationsPendant: pubsPendantReception, echantillons: ech
        };
        mesures.tempo.publicationLocale = {
          bpm: 126.5, appels: appels, tempoSession: arrondi(tempoSessionPublie, 4),
          publicationsStabilite: SIM.journalTempo.length - pubs2, changementsBpm: changements.length
        };
        mesures.tempo.journalLinkSetTempo = SIM.journalTempo.slice();
        mesures.fauxLink.linkSetTempo = SIM.journalTempo.length;
      });

      // -------------------------------------------------------------------------------
      // 3. PHASE : correction BORNÉE (±2,5 ms par tick, zone morte 0,012 temps), petits
      //    et gros écarts, sans saut. On espionne TB.transport.shift pour tout mesurer.
      // -------------------------------------------------------------------------------
      await groupe('3. Phase · correction bornée (petit écart 0,1 puis gros 0,4)', async () => {
        if (M.playing) M.stop();
        SIM.peers = 1; SIM.tempo = 128; SIM.playing = false; SIM.startStop = false;
        M.setBpm(128);
        await attendreCondition(() => Math.abs(M.S.bpm - 128) <= 0.05, 2000, 20);

        noeudsPfx = (globalThis.__NOEUDS_ESSAI_LINK || []).filter((r) => r.nom === 'tb-pfx');
        const dernierClk = (rec) => {
          for (let i = rec.messages.length - 1; i >= 0; i--) if (rec.messages[i].y === 'clk') return rec.messages[i];
          return null;
        };
        const nbClk = (rec) => {
          let n = 0;
          for (const msg of rec.messages) if (msg.y === 'clk') n++;
          return n;
        };
        // espion du décalage de transport : avant/après, on relève les clk des 2 tb-pfx
        vraiShift = M.transport.shift;
        M.transport.shift = (dt) => {
          const avantClk = noeudsPfx.map((r) => dernierClk(r));
          const avantN = noeudsPfx.map((r) => nbClk(r));
          const avantDj = M.transport.clock();
          vraiShift(dt);
          const rec = { t: Math.round(performance.now()), dt, pfx: [], dj: null };
          for (let i = 0; i < noeudsPfx.length; i++) {
            const apres = dernierClk(noeudsPfx[i]);
            rec.pfx.push({
              nouveaux: nbClk(noeudsPfx[i]) - avantN[i],
              deltaT0: apres && avantClk[i] ? apres.t0 - avantClk[i].t0 : null,
              run: apres ? apres.run : null,
              bpm: apres ? apres.bpm : null
            });
          }
          const apresDj = M.transport.clock();
          rec.dj = avantDj && apresDj ? { deltaT0: apresDj.t0 - avantDj.t0, bpm: apresDj.bpm, run: apresDj.run } : null;
          shifts.push(rec);
        };

        await M.play();
        await dormir(500);           // laisse le transport démarrer et le tick se poser
        verif('PHASE · lecture TAMBOUR en cours pour mesurer la phase',
          !!M.playing && M.transport.beat() != null);
        shifts.length = 0;           // on ne mesure que les corrections provoquées ci-dessous

        // ---- 3a. petit écart : 0,1 temps ----
        const avantPetit = injecterEcart(0.1);
        const convPetit = await mesurerConvergence(8000, 0.03);
        const fenetrePetit = shifts.slice(0, shifts.length);
        shiftsPhase.petit = fenetrePetit;
        const statsPetit = statsShifts(fenetrePetit);
        verif('PHASE · écart de phase injecté ≈ 0,1 temps (phase native décalée)',
          Number.isFinite(avantPetit) && Math.abs(avantPetit - 0.1) <= 0.02,
          'écart mesuré après injection ' + fr(avantPetit, 4) + ' temps');
        verif('PHASE · petit écart : AUCUNE correction > 2,5 ms (jamais de saut)',
          statsPetit.nb > 0 && statsPetit.max <= 0.0025 + 1e-9,
          statsPetit.nb + ' corrections · amplitude max ' + secMs(statsPetit.max, 4));
        verif('PHASE · petit écart corrigé en < 8 s (convergence vers la zone morte)',
          convPetit.ok && convPetit.ms < 8000,
          'convergence ' + msFr(convPetit.ms, 1) + ' · écart final ' + fr(convPetit.final, 4) + ' temps');
        verif('PHASE · pas de rafale de corrections (jamais plusieurs shifts simultanés)',
          statsPetit.minGap == null || statsPetit.minGap >= 5,
          'intervalle minimal ' + (statsPetit.minGap == null ? '—' : msFr(statsPetit.minGap, 1)) +
          ' (un tick de ui-link fait au plus une correction)');
        const petitFinal = ecartPhase();

        // ---- 3b. gros écart : 0,4 temps — la rampe part à la borne, sans saut ----
        const shiftsAvantGros = shifts.length;
        const avantGros = injecterEcart(0.4);
        const convGros = await mesurerConvergence(8000, 0.03);
        const fenetreGros = shifts.slice(shiftsAvantGros);
        shiftsPhase.gros = fenetreGros;
        const statsGros = statsShifts(fenetreGros);
        verif('PHASE · gros écart 0,4 temps : AUCUNE correction > 2,5 ms',
          Number.isFinite(avantGros) && Math.abs(avantGros - 0.4) <= 0.02 && statsGros.nb > 0 &&
          statsGros.max <= 0.0025 + 1e-9,
          'corrections ' + statsGros.nb + ' · amplitude max ' + secMs(statsGros.max, 4) +
          ' · écart injecté ' + fr(avantGros, 4) + ' temps');
        const grosFinal = ecartPhase();

        M.stop();
        const shiftsApresStop = shifts.length;
        await dormir(200);           // plusieurs ticks de ui-link : transport arrêté → aucune phase calculée
        verif('PHASE · aucun shift après l\'arrêt du transport (phase seulement si TB.playing)',
          shifts.length === shiftsApresStop, (shifts.length - shiftsApresStop) + ' shift(s) après l\'arrêt');
        mesures.phase.quantum = SIM.quantum;
        mesures.phase.petit = {
          injecte: arrondi(avantPetit, 4), final: arrondi(petitFinal, 4),
          convergenceMs: Math.round(convPetit.ms), convergenceOk: convPetit.ok,
          stats: statsPetit, echantillons: convPetit.echantillons
        };
        mesures.phase.gros = {
          injecte: arrondi(avantGros, 4), final: arrondi(grosFinal, 4),
          convergenceMs: Math.round(convGros.ms), convergenceOk: convGros.ok,
          stats: statsGros, echantillons: convGros.echantillons
        };
        // le nombre de shifts est aussi une mesure : une correction de 0,1 temps à
        // 2,5 ms max par tick demande une vingtaine de ticks (≈ 0,7 s à 128 BPM).
        mesures.phase.effets = {
          nbPfx: noeudsPfx.length, nbShifts: statsPetit.nb + statsGros.nb,
          clkTotal: statsPetit.clkTotal + statsGros.clkTotal,
          ecartT0: Math.max(statsPetit.ecartT0, statsGros.ecartT0),
          ecartDJ: Math.max(statsPetit.ecartDJ, statsGros.ecartDJ),
          nbBons: statsPetit.nbBons + statsGros.nbBons
        };
      });

      // -------------------------------------------------------------------------------
      // 4. PEERS 0 : sans autre appareil, le tempo local n'est PAS écrasé par la session,
      //    et l'autorité doit être levée (cahier) ; pairs=2 → reprise du tempo Link.
      // -------------------------------------------------------------------------------
      await groupe('4. Sans pairs · tempo local préservé, autorité, reprise', async () => {
        if (M.playing) M.stop();
        SIM.startStop = false; SIM.playing = false; SIM.peers = 0; SIM.tempo = 90;
        M.setBpm(128);
        await dormir(150);                       // au moins un tick avec pairs=0
        const shiftsAvant = shifts.length;
        const bpmEch = [];
        const t0 = performance.now();
        while (performance.now() - t0 < 1200) {
          bpmEch.push(arrondi(M.S.bpm, 2));
          await dormir(100);
        }
        const deviation = ecartMax(bpmEch, 128);
        verif('PEERS 0 · tempo natif 90 : le tempo local (128) n\'est pas écrasé',
          Math.abs(M.S.bpm - 128) <= 0.05 && deviation <= 0.05,
          'BPM successifs ' + liste(bpmEch, 2) + ' · écart max à 128 ' + fr(deviation, 4) + ' BPM');
        verif('PEERS 0 · le tempo local n\'est pas remplacé par celui de la session (90)',
          bpmEch.every((b) => Math.abs(b - 90) > 1), 'aucun échantillon proche de 90');
        verif('PEERS 0 · aucune correction de phase à l\'arrêt', shifts.length === shiftsAvant,
          (shifts.length - shiftsAvant) + ' shift(s)');
        const ownerPeers0 = M.sync.owner;
        verif('PEERS 0 · autorité du tempo levée (owner vide ou non-link, cahier des essais)',
          ownerPeers0 !== 'link', 'owner mesuré « ' + ownerPeers0 + ' »' +
          (ownerPeers0 === 'link' ? ' (ui-link le garde sur enabled, sans regarder les pairs)' : ''));

        // pairs=2 : la session redevient maîtresse du tempo → TAMBOUR adopte 90
        SIM.peers = 2; SIM.tempo = 90;
        const t1 = performance.now();
        const conv = await attendreCondition(() => Math.abs(M.S.bpm - 90) <= 0.05, 2000, 20);
        const ms = performance.now() - t1;
        verif('PEERS 2 · reprise : tempo Link 90 adopté à ±0,05 en < 2 s',
          conv.ok && Math.abs(M.S.bpm - 90) <= 0.05 && ms < 2000,
          'BPM ' + fr(M.S.bpm, 3) + ' · convergence ' + msFr(ms, 1));

        mesures.peers = {
          mesure: {
            tempoNatif: 90, bpmEchantillons: bpmEch, deviationMax: arrondi(deviation, 4),
            owner: ownerPeers0, shifts: shifts.length - shiftsAvant
          },
          reprise: { bpmFinal: arrondi(M.S.bpm, 4), convergenceMs: Math.round(ms) }
        };
      });

      // -------------------------------------------------------------------------------
      // 5. START/STOP : l'état playing de la session déclenche play/stop UNE SEULE FOIS
      //    (on compte les transitions de TB.playing, pas les appels).
      // -------------------------------------------------------------------------------
      await groupe('5. StartStop · lecture et arrêt partagés, une seule transition', async () => {
        if (M.playing) M.stop();
        SIM.peers = 1; SIM.tempo = 128; SIM.startStop = false; SIM.playing = false;
        SIM.tempo = 128;
        await attendreCondition(() => Math.abs(M.S.bpm - 128) <= 0.05, 2000, 20);
        SIM.startStop = true;
        await dormir(150);                       // ui-link constate l'option sans rien déclencher
        verif('START/STOP · TAMBOUR à l\'arrêt avant le départ Link', !M.playing);

        const transitions = [];
        let dernier = !!M.playing;
        const t0 = performance.now();
        const minuterie = setInterval(() => {
          const v = !!M.playing;
          if (v !== dernier) { transitions.push({ joue: v, ms: Math.round(performance.now() - t0) }); dernier = v; }
        }, 5);
        const echo0 = SIM.journalPlaying.length;

        SIM.playing = true;                       // la session Link envoie « lecture »
        const demarre = await attendreCondition(() => !!M.playing, 3000, 10);
        await dormir(150);
        const aJoue = !!M.playing;
        SIM.playing = false;                      // la session Link envoie « arrêt »
        const arrete = await attendreCondition(() => !M.playing, 3000, 10);
        await dormir(150);
        clearInterval(minuterie);

        const departs = transitions.filter((t) => t.joue).length;
        const arrets = transitions.filter((t) => !t.joue).length;
        verif('START/STOP · playing Link false→true démarre TAMBOUR UNE SEULE FOIS',
          demarre.ok && aJoue && departs === 1,
          departs + ' transition(s) false→true (TAMBOUR a joué : ' + (aJoue ? 'oui' : 'non') + ')');
        verif('START/STOP · playing Link true→false arrête TAMBOUR UNE SEULE FOIS',
          arrete.ok && arrets === 1, arrets + ' transition(s) true→false');
        verif('START/STOP · l\'écho linkSetPlaying de TAMBOUR est journalisé',
          SIM.journalPlaying.length > echo0, 'linkSetPlaying reçus : [' + SIM.journalPlaying.join(', ') + ']');

        mesures.startStop = {
          transitions, aJoue, departs, arrets,
          journalLinkSetPlaying: SIM.journalPlaying.slice()
        };
        SIM.startStop = false;
        SIM.playing = false;
      });

      // -------------------------------------------------------------------------------
      // 6. CONFLIT D'AUTORITÉ : sous Link, TAMBOUR SUIT (platine 100 BPM) est ignoré ;
      //    après LINK.enable(false), le suivi de la platine reprend.
      // -------------------------------------------------------------------------------
      await groupe('6. Conflit d\'autorité · TAMBOUR SUIT ignoré sous Link puis reprise', async () => {
        if (M.playing) M.stop();
        SIM.peers = 1; SIM.tempo = 128; SIM.startStop = false; SIM.playing = false;
        await attendreCondition(() => Math.abs(M.S.bpm - 128) <= 0.05, 2000, 20);
        M.setBpm(128);
        verif('CONFLIT · préparation : Link actif, owner link, BPM 128',
          M.sync.owner === 'link' && Math.abs(M.S.bpm - 128) <= 0.05,
          'owner « ' + M.sync.owner + ' » · BPM ' + fr(M.S.bpm, 2));

        // platine A : morceau synthétique dont le tempo est connu exactement (100 BPM)
        const charge = await M.dj.load(0, fabriquerWav(100, 0.1, 12), 'talon-100', { bpm: 100, b0: 0 });
        verif('CONFLIT · platine A chargée à 100 BPM exactement',
          !!charge && Math.abs(charge.bpm - 100) <= 1e-9, charge ? 'bpm ' + fr(charge.bpm, 2) : 'chargement nul');
        M.dj.src(0, 0);
        M.dj.play(0, 1);
        const stabilisation = await attendreCondition(() => {
          const D = M.dj.deck(0);
          return !!D && D.n > 0 && D.ss > 0.4 && Math.abs(1 - D.ss) < 0.01;
        }, 5000, 50);
        if (!stabilisation.ok) throw new Error('la platine A ne se stabilise pas (ss ≈ 1) : ' +
          'le tempo de platine n\'est pas exploitable');
        const info = M.dj.info(0) || {};
        M.dj.follow(0);
        verif('CONFLIT · TAMBOUR SUIT la platine A (follow(0))', M.dj.followed === 0);

        // sous Link : aucune bascule de tempo, aucune correction de phase
        const ownerAvant = M.sync.owner;
        const shiftsAvant = shifts.length;
        const bpmEch = [];
        const t0 = performance.now();
        while (performance.now() - t0 < 1500) {
          bpmEch.push(arrondi(M.S.bpm, 2));
          await dormir(100);
        }
        const deviation = ecartMax(bpmEch, 128);
        verif('CONFLIT · sous Link, TAMBOUR SUIT est ignoré : BPM reste 128',
          ownerAvant === 'link' && Math.abs(M.S.bpm - 128) <= 0.05 && deviation <= 0.05,
          'BPM successifs ' + liste(bpmEch, 2) + ' · écart max à 128 ' + fr(deviation, 4));
        verif('CONFLIT · aucune correction de phase pendant la fenêtre (TAMBOUR arrêté)',
          shifts.length === shiftsAvant, (shifts.length - shiftsAvant) + ' shift(s)');

        // désactivation : le suivi de la platine peut reprendre
        const t1 = performance.now();
        const coupe = await LIEN.enable(false);
        const ownerApres = M.sync.owner;
        verif('CONFLIT · LINK.enable(false) → owner vide', coupe === true && ownerApres === '',
          'owner « ' + ownerApres + ' »');
        const reprise = await attendreCondition(() => Math.abs(M.S.bpm - 100) <= 2, 3000, 50);
        const msReprise = performance.now() - t1;
        const bpmReprise = M.S.bpm;
        verif('CONFLIT · après Link, TAMBOUR SUIT la platine : BPM ≈ 100 ±2 en < 3 s',
          reprise.ok && Math.abs(bpmReprise - 100) <= 2 && msReprise < 3000,
          'BPM ' + fr(bpmReprise, 3) + ' · reprise en ' + msFr(msReprise, 1));

        mesures.conflit.mesure = {
          bpmPlatine: info.bpm, ss: arrondi(info.ss, 4), dbpm: arrondi(info.dBpm, 3),
          ownerAvant, bpmEchantillons: bpmEch, deviationMax: arrondi(deviation, 4),
          shiftsSousLink: shifts.length - shiftsAvant, ownerApres,
          bpmReprise: arrondi(bpmReprise, 4), repriseMs: Math.round(msReprise)
        };

        // arrêt propre de la platine et du suivi (l'essai 8 réallume Link brièvement)
        M.dj.follow(-1);
        M.dj.play(0, 0);
        M.dj.src(0, 0);
        if (M.playing) M.stop();
      });

      // -------------------------------------------------------------------------------
      // 7. EFFETS : chaque correction Link (shift) poste un nouveau clk aux 2 nœuds
      //    tb-pfx et DJ.clk/t0 suit exactement le même delta (analyse des shifts de 3).
      // -------------------------------------------------------------------------------
      await groupe('7. Effets · clk posté aux 2 tb-pfx à chaque correction Link', async () => {
        const tous = shiftsPhase.petit.concat(shiftsPhase.gros);
        const st = statsShifts(tous);
        const bpmClk = Object.keys(st.bpms);
        mesures.phase.effets = {
          nbPfx: noeudsPfx.length, nbShifts: st.nb, clkTotal: st.clkTotal,
          ecartT0: st.ecartT0, ecartDJ: st.ecartDJ, nbBons: st.nbBons, runsKo: st.runsKo,
          bpmsClk: bpmClk,
          exemple: tous.slice(0, 3).map((s) => ({
            dt: arrondi(s.dt, 6),
            pfx: s.pfx.map((p) => ({ nouveaux: p.nouveaux, deltaT0: arrondi(p.deltaT0, 6), run: p.run, bpm: p.bpm })),
            dj: s.dj ? { deltaT0: arrondi(s.dj.deltaT0, 6), bpm: s.dj.bpm, run: s.dj.run } : null
          }))
        };
        verif('EFFETS · 2 nœuds tb-pfx suivis par l\'espion AudioWorkletNode', noeudsPfx.length === 2,
          noeudsPfx.length + ' nœud(s)');
        verif('EFFETS · chaque correction Link poste 1 clk aux 2 nœuds tb-pfx',
          st.nb > 0 && st.nbBons === st.nb && st.clkTotal === 2 * st.nb,
          st.nb + ' corrections · ' + st.clkTotal + ' clk pour 2 × ' + st.nb + ' attendus' +
          (st.nbBons !== st.nb ? ' · corrections incomplètes : ' + (st.nb - st.nbBons) : ''));
        verif('EFFETS · le clk porte run=1 et bpm=128 (bpm du transport pendant la lecture)',
          st.runsKo === 0 && bpmClk.length === 1 && bpmClk[0] === '128',
          st.runsKo + ' clk avec run≠1 · bpm vus : ' + (bpmClk.length ? bpmClk.join(', ') : 'aucun'));
        verif('EFFETS · nouveau t0 = ancien t0 + delta du shift (≤ 1 µs d\'écart)',
          st.nb > 0 && st.ecartT0 <= 1e-6,
          'écart max ' + secMs(st.ecartT0, 6) + ' pour des shifts ≤ ' + secMs(st.max, 3));
        verif('EFFETS · TB.transport.clock().t0 décalé du même delta que le shift',
          st.nb > 0 && st.ecartDJ <= 1e-6, 'écart max ' + secMs(st.ecartDJ, 6));
      });

      // -------------------------------------------------------------------------------
      // 8. DÉSACTIVATION : plus aucun linkState(), owner '', aucune exception.
      // -------------------------------------------------------------------------------
      await groupe('8. Désactivation · plus de linkState, owner vide, aucune exception', async () => {
        if (M.playing) M.stop();
        SIM.startStop = false; SIM.playing = false; SIM.peers = 1; SIM.tempo = 128;
        verif('DÉSACTIVATION · Link est bien éteint après l\'essai 6 (owner vide)', LIEN.on === false && M.sync.owner === '');
        const rallume = await LIEN.enable(true);
        await dormir(250);
        const ownerActif = M.sync.owner;
        const appels0 = SIM.appelsState;
        await dormir(350);
        const appelsPendantAvant = SIM.appelsState - appels0;
        verif('DÉSACTIVATION · préparation : Link rallumé et actif (owner link, linkState appelé)',
          rallume === true && ownerActif === 'link' && appelsPendantAvant > 0,
          'owner « ' + ownerActif + ' » · ' + appelsPendantAvant + ' linkState en 350 ms');

        const coupe = await LIEN.enable(false);
        const ownerFinal = M.sync.owner;
        await dormir(200);                       // laisse finir un éventuel tick déjà lancé
        const avant = SIM.appelsState;
        await dormir(500);
        const apres = SIM.appelsState - avant;
        verif('DÉSACTIVATION · LINK.enable(false) rend la main (owner vide)', coupe === true && ownerFinal === '',
          'owner « ' + ownerFinal + ' »');
        verif('DÉSACTIVATION · plus AUCUN appel à linkState() après extinction',
          apres === 0, apres + ' appel(s) linkState dans les 500 ms qui suivent');
        verif('DÉSACTIVATION · état d\'ui-link remis à zéro (on=false, state=null)',
          LIEN.on === false && LIEN.state === null, 'on=' + LIEN.on + ' · state=' + String(LIEN.state));
        verif('DÉSACTIVATION · TRANSPORT arrêté et moteur intact (aucune exception levée)',
          !M.playing && !!M.ctx && M.ctx.state === 'running');

        mesures.desactivation = {
          ownerFinal, on: LIEN.on, state: LIEN.state,
          appelsAvantExtinction: appelsPendantAvant, fenetreAvantMs: 350,
          appelsApresExtinction: apres, fenetreApresMs: 500
        };
      });
    } catch (e) {
      verif('exécution générale du scénario', false, 'exception fatale : ' + ((e && (e.stack || e.message)) || e));
    } finally {
      // arrêt propre : transport, Link, espions (le harnais ferme la page juste après)
      try { if (M && M.playing) M.stop(); } catch (e) { /* rien */ }
      try { if (M && M.dj) { M.dj.follow(-1); M.dj.play(0, 0); } } catch (e) { /* rien */ }
      try { if (LIEN && LIEN.on) await LIEN.enable(false); } catch (e) { /* rien */ }
      try { if (M && vraiShift) M.transport.shift = vraiShift; } catch (e) { /* rien */ }
      try { if (VraiNode) window.AudioWorkletNode = VraiNode; } catch (e) { /* rien */ }
      try { delete window.TAMBOUR_LINK_ESSAI; } catch (e) { /* rien */ }
    }

    mesures.fauxLink = {
      appelsState: SIM.appelsState,
      linkSetTempo: SIM.journalTempo.length,
      linkSetPlaying: SIM.journalPlaying.length,
      journalTempo: SIM.journalTempo.slice(),
      journalPlaying: SIM.journalPlaying.slice()
    };
    const dureeScenarioMs = Math.round(performance.now() - T_DEBUT);
    return {
      ok: true,
      scenario: 'Sync Ableton Link simulée : tempo, phase bornée, pairs, start/stop, conflit, effets, désactivation',
      dureeScenarioMs,
      controles,
      mesures
    };
  })();
}
