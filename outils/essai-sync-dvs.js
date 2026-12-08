#!/usr/bin/env node
/* TAMBOUR·5 — essai de bout en bout : tambour + vinyle DVS + synchro interne, dans Chrome headless.
 *
 * Ce fichier sert DEUX FOIS, comme outils/essai-exemple.js :
 *
 *   1. LANCÉ PAR NODE → `node outils/essai-sync-dvs.js`
 *      il devient le lanceur : il démarre Chrome headless par le harnais
 *      (outils/essai-navigateur.js) et lui donne CE MÊME FICHIER comme scénario.
 *
 *   2. EXÉCUTÉ DANS LA PAGE → le bloc « 2. SCÉNARIO » pilote l'application RÉELLE
 *      (www/index.html chargée en file://) et mesure le moteur, pas une réplique.
 *
 * Ce qui est testé, avec des seuils explicites (OK/KO imprimés par le lanceur) :
 *   1. synchro interne : morceau 100 BPM sur TAMBOUR 120, écart de phase d'un demi-temps,
 *      convergence |dPh| < 0,02 temps, pas de message {'y':'shift'} (l'ancien correcteur
 *      sautait la position), position continue sur les messages 'st' ;
 *   2. décodage DVS synthétique : timecode stéréo en quadrature 1 kHz → q = 2, hz ≈ 1000,
 *      tc ≈ 1 ; vitesse 0,5× → tc ≈ 0,5 ; silence → tc ≈ 0, q = 0 ; signal mono → q = 1 ;
 *   3. synchro DVS : corr → 1,20, |dPh| < 0,02, tempo ≈ 120, aucun shift ; TAMBOUR → 128 :
 *      la platine suit (corr → 1,28) et se recale en moins de 3 s ;
 *   4. demi/double temps : 174 BPM analysé 87 avec TAMBOUR 174 → mult = 2, vitesse 1,0,
 *      tempo 174 ; morceau 100 avec TAMBOUR 60 → mult = 0,5, tempo 60 ;
 *   5. scratch simulé par playbackRate (1 → 0,5 → 1,6 → 1) : q reste 2, pas de NaN,
 *      |phc| borné, retour au calage < 3 s ;
 *   6. quantisation : seekQ aimanté sur la mesure, marqueur de début aimanté sur le temps,
 *      décalage du temps fort (bar) ;
 *   7. deux chargements rapides en parallèle sur la même platine : jeton d'analyse, le
 *      dernier chargement gagne, état cohérent.
 *
 * Aucune dépendance npm. SIMULATION, PAS UNE VRAIE PLATINE : le timecode est un sinus en
 * quadrature fabriqué en mémoire, branché par TB.dj.inputNode() (MediaDevices n'existe pas
 * en headless) ; le scratch est un changement de playbackRate, pas une main sur le disque ;
 * la sortie audio n'est pas écoutée (Chrome headless n'a pas de haut-parleur) : on mesure
 * l'état du moteur, du worklet tb-deck et de l'horloge réelle.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

/* =====================================================================================
 * 1. QUAND CE FICHIER EST LANCÉ PAR NODE : lanceur du harnais.
 *    Le scénario est exécuté DANS la page (bloc 2) ; il renvoie ses contrôles et ses
 *    mesures brutes, que l'on imprime ici. Code de sortie 0 seulement si tout passe.
 * ===================================================================================== */
if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const { lancer } = require('./essai-navigateur.js');
  const TITRE = 'TAMBOUR·5 — essai scénario : tambour + vinyle DVS + synchro interne';

  const arrondi = (x, n) => (typeof x === 'number' && isFinite(x) ? Math.round(x * 10 ** (n == null ? 2 : n)) / 10 ** (n == null ? 2 : n) : x);
  const nfr = (x, n) => (typeof x === 'number' && isFinite(x) ? String(arrondi(x, n)).replace('.', ',') : '—');

  lancer({
    page: 'www/index.html',
    script: __filename,   // ce même fichier : seul le bloc « 2. SCÉNARIO » s'exécute dans la page
    geste: true,          // le harnais envoie le vrai geste sur #start puis attend l'AudioContext
    timeout: 150000
  }).then((bilan) => {
    const r = bilan.resultat || {};
    const tests = Array.isArray(r.tests) ? r.tests : [];
    let ok = 0, ko = 0;

    console.log(TITRE);
    console.log('='.repeat(78));
    if (r.audio) {
      console.log('AudioContext ' + r.audio.etat + ' · ' + nfr(r.audio.frequence, 0) + ' Hz'
        + ' · transport ' + (r.audio.bpm != null ? nfr(r.audio.bpm, 1) + ' BPM' : '—')
        + ' · durée du scénario ' + (r.tempsMs || 0) + ' ms');
    }
    if (r.erreur) console.log('KO   scénario interrompu · ' + r.erreur);

    for (const t of tests) {
      console.log('');
      console.log('── ' + t.titre + (t.duree ? '  (' + t.duree + ' ms)' : ''));
      if (t.resume) console.log('   mesures · ' + t.resume);
      for (const c of (t.controles || [])) {
        console.log((c.ok ? 'OK   ' : 'KO   ') + c.nom + (c.detail ? ' · ' + c.detail : ''));
        if (c.ok) ok++; else ko++;
      }
      if (t.erreur) console.log('EXCEPTION · ' + t.erreur);
    }

    for (const texte of (bilan.exceptions || [])) console.log('EXCEPTION PAGE · ' + texte);
    for (const texte of (bilan.erreursConsole || [])) console.log('CONSOLE.ERROR · ' + texte);

    console.log('');
    console.log('='.repeat(78));
    const total = ok + ko;
    console.log(total + ' contrôle(s) : ' + ok + ' OK · ' + ko + ' KO'
      + ' · ' + tests.length + '/7 groupes exécutés');
    if (bilan.erreur) console.log('harnais · ' + bilan.erreur);
    const reussi = bilan.ok && !r.erreur && ko === 0 && total > 0 && tests.length === 7;
    console.log('RÉSULTAT : ' + (reussi ? 'RÉUSSI' : 'ÉCHEC'));
    console.log('Durée totale : ' + bilan.duree + ' ms');
    process.exitCode = reussi ? 0 : 1;
  }).catch((e) => {
    console.error('essai-sync-dvs : le lanceur a échoué : ' + ((e && e.stack) || e));
    process.exitCode = 1;
  });
}

/* =====================================================================================
 * 2. QUAND CE FICHIER EST EXÉCUTÉ DANS LA PAGE : le scénario.
 *    Tout ce qui suit est le corps d'une fonction async exécutée par le harnais.
 *    Globaux disponibles : TB (le vrai moteur), AudioContext, document, performance…
 *    Le résultat est posé sur globalThis.__TB_RESULTAT (convention du harnais).
 * ===================================================================================== */
if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    'use strict';

    const TB = window.TB;
    const debutScenario = performance.now();

    /* ------------------------------- petits outils ------------------------------- */
    const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const fini = (x) => typeof x === 'number' && isFinite(x);
    const arrondi = (x, n) => {
      const p = 10 ** (n == null ? 4 : n);
      return fini(x) ? Math.round(x * p) / p : x;
    };
    const nfr = (x, n) => (fini(x) ? String(arrondi(x, n)).replace('.', ',') : '—');
    // moyenne des n dernières valeurs finies d'un champ
    const moyenneChamp = (serie, champ, n) => {
      const a = serie.filter((p) => fini(p[champ])).slice(-(n || 5));
      return a.length ? a.reduce((s, p) => s + p[champ], 0) / a.length : NaN;
    };
    // plus grand |valeur| d'un champ (à partir de t >= depuis si fourni)
    const maxAbsChamp = (serie, champ, depuis) => {
      let m = 0;
      for (const p of serie) {
        if (depuis != null && p.t < depuis - 1e-9) continue;
        if (fini(p[champ])) m = Math.max(m, Math.abs(p[champ]));
      }
      return m;
    };
    // premier indice à partir duquel |champ| reste strictement sous le seuil jusqu'à la fin
    const premierStable = (serie, champ, seuil) => {
      for (let i = 0; i < serie.length; i++) {
        if (!fini(serie[i][champ])) continue;
        let ok = true;
        for (let j = i; j < serie.length; j++) {
          if (!fini(serie[j][champ]) || Math.abs(serie[j][champ]) >= seuil) { ok = false; break; }
        }
        if (ok) return i;
      }
      return -1;
    };

    /* ------------------------------- collecte ---------------------------------- */
    const resultat = { ok: false, audio: null, tests: [], tempsMs: 0, erreur: null };
    const tests = resultat.tests;
    const espions = [];
    let courant = null;

    function verif(nom, condition, detail) {
      if (!courant) return;
      courant.controles.push({ nom, ok: !!condition, detail: detail || '' });
    }

    async function groupe(titre, fn) {
      const t = { titre, controles: [], mesures: {}, resume: '', erreur: null, duree: 0 };
      tests.push(t);
      courant = t;
      const debut = performance.now();
      try {
        await fn(t);
      } catch (e) {
        t.erreur = String((e && e.message) || e);
        verif('exécution du groupe', false, t.erreur);
      } finally {
        for (const e of espions.splice(0)) { try { e.fermer(); } catch (err) { /* rien */ } }
        courant = null;
        t.duree = Math.round(performance.now() - debut);
      }
      return t;
    }

    /* --------------------------- fabrique de morceaux --------------------------- */
    // WAV PCM 16 bits mono, clics de grosse caisse (sinus 70 Hz amorti) à `bpm`, à partir de t0.
    // Le premier clic à t0 = 0,1 s est bien détecté par l'analyse (attaque du log d'énergie).
    const SR_WAV = 44100;
    function fabriquerWav(bpm, t0, duree) {
      const sr = SR_WAV, sec = duree || 20, depart = t0 == null ? 0.1 : t0;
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
    }

    /* ------------------------ simulacre de platine vinyle ------------------------ */
    // Deux sources bouclées, chacune avec son gain (l'entrée du tb-deck est commune aux
    // platines) : « quadrature » pour le vrai DVS stéréo, « mono » pour le mode mono.
    // playbackRate du BufferSource = vitesse du disque ; gain = 0 = disque à l'arrêt.
    function creerEntreeTimecode(mode, freq) {
      const ctx = TB.ctx, sr = ctx.sampleRate, f0 = freq || 1000;
      const buf = ctx.createBuffer(2, Math.round(sr * 2), sr);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      for (let i = 0; i < L.length; i++) {
        const p = 2 * Math.PI * f0 * i / sr;
        if (mode === 'mono') { const v = 0.5 * Math.sin(p); L[i] = v; R[i] = v; }
        else { L[i] = 0.5 * Math.sin(p); R[i] = 0.5 * Math.cos(p); }
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const gain = ctx.createGain(); gain.gain.value = 1;
      src.connect(gain);
      src.start();
      return { src, gain };
    }

    /* --------------------------- espion de la platine --------------------------- */
    // Écoute les messages SORTANTS (main → worklet : shift, seek, set, grid, clk…) et ENTRANTS
    // (worklet → main : st). On vérifie qu'aucun {'y':'shift'} n'est envoyé (l'ancien correcteur
    // sautait la position) et que la position des messages 'st' reste continue : Δpos doit
    // rester dans [0,7 ; 1,5] × sp·Δt attendu. marquerSeek() fait ignorer le premier 'st'
    // qui suit (le saut volontaire de seekQ/seek n'est pas une rupture de continuité).
    function espionner(k) {
      const D = TB.dj.deck(k);
      const nd = D && D.node;
      if (!nd) throw new Error('platine ' + k + ' sans nœud tb-deck : impossible d\'espionner');
      const e = {
        k, envoyes: [], st: [], shift: 0, ignorer: 0, origOn: nd.port.onmessage,
        ratioMin: NaN, ratioMax: NaN, nRatios: 0, ratioKo: 0, poster: null
      };
      const poster = nd.port.postMessage.bind(nd.port);
      e.poster = poster;
      nd.port.postMessage = (m, transfert) => {
        if (m) { e.envoyes.push(m.y); if (m.y === 'shift') e.shift++; }
        return poster(m, transfert);
      };
      nd.port.onmessage = (ev) => {
        const m = ev.data;
        if (m && m.y === 'st') {
          if (e.ignorer > 0) {
            e.ignorer--;   // 'st' autour d'un seek volontaire : on ne mesure pas ce saut
          } else if (e.st.length) {
            const a = e.st[e.st.length - 1];
            const dt = m.t - a.t, dp = m.pos - a.pos, sp = (a.sp + m.sp) / 2;
            if (dt > 0 && sp > 0.1) {
              // avance attendue : sp (échantillons du morceau par échantillon de sortie) × D.sr × dt
              const attendu = sp * D.sr * dt;
              const ratio = dp / attendu;
              if (e.nRatios === 0) { e.ratioMin = ratio; e.ratioMax = ratio; }
              else { e.ratioMin = Math.min(e.ratioMin, ratio); e.ratioMax = Math.max(e.ratioMax, ratio); }
              e.nRatios++;
              if (!(ratio >= 0.7 && ratio <= 1.5)) e.ratioKo++;
            }
          }
          e.st.push({ pos: m.pos, sp: m.sp, t: m.t, dq: m.dq, phc: m.phc });
        }
        if (e.origOn) e.origOn(ev);
      };
      // Ignore 3 messages 'st' : le seek est posté entre deux blocs audio ; selon la
      // latence de livraison, le saut peut apparaître au 1er ou au 2e 'st' reçu.
      e.marquerSeek = () => { e.ignorer = 3; };
      e.fermer = () => { nd.port.onmessage = e.origOn; };
      espions.push(e);
      return e;
    }

    /* ------------------------- remise à zéro entre les groupes ------------------------- */
    async function calme() {
      TB.stop();
      for (let k = 0; k < 2; k++) { TB.dj.sync(k, 0); TB.dj.play(k, 0); }
      await dormir(150);
    }

    /* -------------------- échantillonnage de l'état d'une platine -------------------- */
    // Toutes les `ms` millisecondes : dPh/dBpm/tempo/mult/corr/speed (TB.dj.info) et
    // sp/phc/q/tc/hz/lev (objet vivant de la platine).
    async function echantillonner(k, n, ms) {
      const serie = [];
      for (let i = 0; i < n; i++) {
        await dormir(ms);
        const t = (i + 1) * ms / 1000;
        const I = TB.dj.info(k) || {};
        const D = TB.dj.deck(k) || {};
        serie.push({
          t: arrondi(t, 3),
          dPh: I.dPh, dBpm: I.dBpm, tempo: I.tempo, mult: I.mult, corr: I.corr, speed: I.speed,
          sp: D.sp, phc: D.phc, q: D.q, tc: D.tc, hz: D.hz, lev: D.lev
        });
      }
      return serie;
    }

    /* ---------------------------- recalage initial ---------------------------- */
    // Cale la phase de la platine sur celle du transport TAMBOUR par un seek (ce que fait
    // SYNC quand on le presse) : position = début de grille + fraction de temps voulue,
    // replacée au milieu du morceau. Sert à mesurer la PLL en régime établi ; pour la
    // source interne, l'essai 1 fait au contraire un écart d'un demi-temps sans alignement.
    function alignerDeck(k) {
      const D = TB.dj.deck(k);
      if (!D || !(D.bpm > 0) || !D.n) return null;
      const beat = 60 / D.bpm, mult = D.syncM || 1;
      const phT = TB.transport.beat();
      if (!fini(phT)) return null;
      const grille = phT / mult;
      const frac = grille - Math.floor(grille);
      let pos = D.b0 + frac * beat;
      const marge = Math.min(2, D.dur * 0.2);
      const cible = Math.max(marge, Math.min(D.dur - marge, 2.5));
      let tours = Math.round((cible - pos) / beat);
      if (tours < 0) tours = 0;
      pos += tours * beat;
      while (pos > D.dur - marge) pos -= beat;
      while (pos < 0) pos += beat;
      TB.dj.seek(k, pos);
      return { pos, frac, beat, mult, phT };
    }

    /* ============================================================================
     * PRÉPARATION : l'app doit être démarrée (le harnais a envoyé le geste) et le
     * module DJ actif. Sinon on s'arrête là avec un message clair.
     * ============================================================================ */
    let tc = null;
    try {
      if (!TB) throw new Error('TB absent : www/moteur/moteur.js n\'est pas chargé');
      if (!TB.ctx || TB.ctx.state !== 'running') throw new Error('AudioContext pas en marche (geste de démarrage absent ?)');
      if (!TB.dj || typeof TB.dj.load !== 'function') throw new Error('TB.dj absent : module DJ non chargé');
      if (!TB.dj.on) throw new Error('module DJ coupé (localStorage « tambour5.dj » = non)');
      resultat.audio = {
        etat: TB.ctx.state,
        frequence: TB.ctx.sampleRate,
        bpm: TB.S && TB.S.bpm
      };
      // Une SEULE entrée audio, branchée sur les platines par TB.dj.inputNode() : rappeler
      // inputNode() avec le même nœud le déconnecte sans le rebrancher (djWire ne rebranche
      // que si le nœud change). On garde donc ce nœud maître branché et on commute les
      // sources par leurs gains : quadrature (stéréo), mono, silence (disque à l'arrêt).
      await TB.init();
      const quad = creerEntreeTimecode('quadrature');
      const mono = creerEntreeTimecode('mono');
      const maitre = TB.ctx.createGain();
      maitre.gain.value = 1;
      quad.gain.connect(maitre);
      mono.gain.connect(maitre);
      mono.gain.gain.value = 0;                              // mode quadrature par défaut
      TB.dj.inputNode(maitre);
      const tc = {
        src: quad.src,
        mode: (m) => {
          quad.gain.gain.value = m === 'quadrature' ? 1 : 0;
          mono.gain.gain.value = m === 'mono' ? 1 : 0;
        }
      };

      /* ==========================================================================
       * 1. SYNCHRO INTERNE — morceau 100 BPM, TAMBOUR 120 BPM, écart d'un demi-temps.
       *    On vérifie la PLL du worklet : la phase revient sous 0,02 temps SANS
       *    message 'shift' (aucun saut de position), la vitesse se stabilise, le
       *    tempo affiché vaut 120, et la position avance de façon continue.
       * ======================================================================== */
      await groupe('1. Synchro interne — morceau 100 BPM sur TAMBOUR 120 BPM, écart d\'un demi-temps', async (t) => {
        await calme();
        TB.dj.src(0, 0);
        const charge = await TB.dj.load(0, fabriquerWav(100, 0.1), 'talon-100');
        t.mesures.chargement = charge;
        verif('morceau 100 BPM analysé',
          !!charge && Math.abs(charge.bpm - 100) <= 0.5,
          charge ? 'bpm ' + nfr(charge.bpm, 2) + ' · b0 ' + nfr(charge.b0, 3) + ' s · conf ' + nfr(charge.conf, 2) : 'aucun tempo détecté');

        TB.setBpm(120);
        TB.dj.sync(0, 1);
        TB.dj.play(0, 1);
        const e = espionner(0);
        await TB.play();
        // Écart de phase volontaire d'un demi-temps : à 100 BPM un temps dure 0,6 s,
        // donc +0,3 s de position = +0,5 temps de grille (le correcteur doit le rattraper
        // en changeant la vitesse, pas en déplaçant la tête de lecture).
        e.marquerSeek();
        TB.dj.seek(0, TB.dj.deck(0).b0 + 0.3);
        const serie = await echantillonner(0, 25, 200);   // 5 s de mesures à 200 ms
        t.mesures.serie = serie;
        t.mesures.espion = { shift: e.shift, envoyes: e.envoyes.length, st: e.st.length, nRatios: e.nRatios, ratioMin: arrondi(e.ratioMin), ratioMax: arrondi(e.ratioMax), ratioKo: e.ratioKo };

        const iPhase = premierStable(serie, 'dPh', 0.02);
        verif('|dPh| passe sous 0,02 temps et y reste (mesures à 200 ms)',
          iPhase >= 0,
          iPhase >= 0 ? 'stable à partir de ' + nfr(serie[iPhase].t, 2) + ' s · dPh = ' + nfr(serie[iPhase].dPh, 4) + ' temps' : 'jamais sous 0,02 temps');
        verif('convergence de phase en ≤ 4 s',
          iPhase >= 0 && serie[iPhase].t <= 4.05,
          iPhase >= 0 ? 'convergence à ' + nfr(serie[iPhase].t, 2) + ' s' : 'non convergé');

        // Fenêtre de stabilité : à partir de 4 s (le tempo revient à ±1 BPM ~0,8 s après
        // la phase, la correction étant bornée à ±8 % de vitesse).
        const stable = serie.filter((p) => p.t >= 4.0 - 1e-9);
        const dBpmMax = maxAbsChamp(stable, 'dBpm');
        const tempoMoy = moyenneChamp(stable, 'tempo', stable.length);
        verif('|dBpm| < 1 après stabilisation (t ≥ 4 s)',
          stable.length >= 4 && dBpmMax < 1,
          '|dBpm| max = ' + nfr(dBpmMax, 3) + ' BPM sur ' + stable.length + ' mesures · tempo moyen ' + nfr(tempoMoy, 3));
        verif('tempo affiché = 120 ±1 BPM',
          Math.abs(tempoMoy - 120) <= 1,
          'tempo moyen (t ≥ 4 s) = ' + nfr(tempoMoy, 3) + ' BPM');

        const shiftEnvoyes = e.envoyes.filter((y) => y === 'shift').length;
        verif('aucun message {\'y\':\'shift\'} envoyé à la platine',
          e.shift === 0 && shiftEnvoyes === 0,
          e.shift + ' shift sur ' + e.envoyes.length + ' messages sortants (' + e.st.length + ' st reçus)');

        verif('position continue sur les messages \'st\' (Δpos ∈ [0,7 ; 1,5] × sp·Δt)',
          e.nRatios >= 100 && e.ratioKo === 0,
          'Δpos/(sp·Δt) ∈ [' + nfr(e.ratioMin, 3) + ' ; ' + nfr(e.ratioMax, 3) + '] sur ' + e.nRatios + ' intervalles (' + e.ratioKo + ' hors bornes)');

        verif('aucune valeur non finie (dPh, dBpm, tempo, sp)',
          serie.every((p) => fini(p.dPh) && fini(p.dBpm) && fini(p.tempo) && fini(p.sp)),
          'NaN/Infinity : ' + serie.filter((p) => !(fini(p.dPh) && fini(p.dBpm) && fini(p.tempo) && fini(p.sp))).length);

        t.resume = 'dPh (25 × 200 ms) = ' + serie.map((p) => nfr(p.dPh, 3)).join(' ')
          + ' | dPh final = ' + nfr(serie[serie.length - 1].dPh, 4) + ' temps'
          + ' · dBpm final = ' + nfr(serie[serie.length - 1].dBpm, 3) + ' BPM'
          + ' · tempo final = ' + nfr(serie[serie.length - 1].tempo, 3) + ' BPM'
          + ' · shift = ' + e.shift
          + ' · Δpos/(sp·Δt) ∈ [' + nfr(e.ratioMin, 3) + ' ; ' + nfr(e.ratioMax, 3) + ']';
      });

      /* ==========================================================================
       * 2. DÉCODAGE DVS — timecode stéréo en quadrature 1 kHz (sinus L, cosinus R).
       *    q = 2 (vraie stéréo), hz ≈ 1000, tc ≈ 1 ; vitesse 0,5× ; silence ; mono.
       * ======================================================================== */
      await groupe('2. Décodage DVS — timecode quadrature 1 kHz, vitesse, silence, mode mono', async (t) => {
        await calme();
        tc.mode('quadrature');
        tc.src.playbackRate.value = 1;
        TB.dj.src(1, 1);
        await TB.dj.load(1, fabriquerWav(100, 0.1), 'dvs-decodage');
        await dormir(1500);
        const D = TB.dj.deck(1);
        t.mesures.repos = { q: D.q, hz: arrondi(D.hz, 2), tc: arrondi(D.tc), lev: arrondi(D.lev, 4) };
        verif('timecode quadrature reconnu (q = 2)', D.q === 2, 'q = ' + D.q);
        verif('porteuse ≈ 1000 Hz', Math.abs(D.hz - 1000) <= 20, 'hz = ' + nfr(D.hz, 2) + ' Hz');
        verif('vitesse ≈ 1,0', Math.abs(D.tc - 1) <= 0.05, 'tc = ' + nfr(D.tc, 4));
        verif('niveau > 0', D.lev > 0, 'lev = ' + nfr(D.lev, 4));

        tc.src.playbackRate.value = 0.5;
        await dormir(600);
        t.mesures.demi = { q: D.q, tc: arrondi(D.tc), hz: arrondi(D.hz, 2) };
        verif('vitesse 0,5× → tc ≈ 0,5', Math.abs(D.tc - 0.5) <= 0.05, 'tc = ' + nfr(D.tc, 4));
        verif('q reste 2 à 0,5×', D.q === 2, 'q = ' + D.q);

        tc.src.playbackRate.value = 1;
        await dormir(400);
        tc.mode('silence');                                      // disque arrêté : silence à l'entrée
        await dormir(600);
        t.mesures.silence = { q: D.q, tc: arrondi(D.tc, 6), lev: arrondi(D.lev, 6) };
        verif('silence → tc ≈ 0 (disque à l\'arrêt)', Math.abs(D.tc) <= 0.02, 'tc = ' + nfr(D.tc, 6));
        verif('silence → q = 0 (plus de timecode)', D.q === 0, 'q = ' + D.q);

        tc.mode('mono');                                         // même sinus sur L et R
        await dormir(1200);
        t.mesures.mono = { q: D.q, tc: arrondi(D.tc), hz: arrondi(D.hz, 2), lev: arrondi(D.lev, 4) };
        verif('signal mono (même sinus L/R) → q = 1', D.q === 1, 'q = ' + D.q);
        verif('vitesse lue en mono ≈ 1,0', Math.abs(D.tc - 1) <= 0.05, 'tc = ' + nfr(D.tc, 4));

        // retour au timecode stéréo pour les essais suivants
        tc.mode('quadrature');
        await dormir(400);

        t.resume = 'quadrature : q ' + t.mesures.repos.q + ' · hz ' + nfr(t.mesures.repos.hz, 2) + ' Hz · tc ' + nfr(t.mesures.repos.tc, 4) + ' · lev ' + nfr(t.mesures.repos.lev, 4)
          + ' | 0,5× : q ' + t.mesures.demi.q + ' · tc ' + nfr(t.mesures.demi.tc, 4)
          + ' | silence : tc ' + nfr(t.mesures.silence.tc, 6) + ' · q ' + t.mesures.silence.q
          + ' | mono : q ' + t.mesures.mono.q + ' · tc ' + nfr(t.mesures.mono.tc, 4) + ' · hz ' + nfr(t.mesures.mono.hz, 2);
      });

      /* ==========================================================================
       * 3. SYNCHRO DVS — le vinyle suit TAMBOUR (corr = 1,20), puis TAMBOUR 120 → 128
       *    et la platine suit (corr → 1,28) en se recalant en moins de 3 s.
       * ======================================================================== */
      await groupe('3. Synchro DVS — la platine suit TAMBOUR 120 puis 128 BPM', async (t) => {
        await calme();
        tc.mode('quadrature');
        tc.src.playbackRate.value = 1;
        TB.dj.src(1, 1);
        await TB.dj.load(1, fabriquerWav(100, 0.1), 'dvs-sync');
        await dormir(500);

        TB.setBpm(120);
        TB.dj.sync(1, 1);
        const e = espionner(1);
        await TB.play();
        await dormir(400);
        alignerDeck(1);                       // recalage initial (comme un SYNC pressé)
        await dormir(400);
        const serie = await echantillonner(1, 15, 200);   // 3 s
        t.mesures.serie120 = serie;
        const corr120 = moyenneChamp(serie, 'corr', 5);
        const tempo120 = moyenneChamp(serie, 'tempo', 5);
        const dPh120 = maxAbsChamp(serie, 'dPh');
        verif('corr → 1,20 ±0,02 sur TAMBOUR 120', Math.abs(corr120 - 1.2) <= 0.02, 'corr final = ' + nfr(corr120, 4));
        verif('|dPh| < 0,02 temps sur TAMBOUR 120', dPh120 < 0.02, '|dPh| max = ' + nfr(dPh120, 4) + ' temps');
        verif('tempo affiché ≈ 120 ±1 BPM', Math.abs(tempo120 - 120) <= 1, 'tempo final = ' + nfr(tempo120, 3) + ' BPM');

        TB.setBpm(128);
        const serie128 = await echantillonner(1, 15, 200);   // 3 s
        t.mesures.serie128 = serie128;
        const corr128 = moyenneChamp(serie128, 'corr', 5);
        const tempo128 = moyenneChamp(serie128, 'tempo', 5);
        const iPh128 = premierStable(serie128, 'dPh', 0.03);
        verif('TAMBOUR 120 → 128 : la platine suit (corr → 1,28 ±0,02)',
          Math.abs(corr128 - 1.28) <= 0.02,
          'corr final = ' + nfr(corr128, 4) + ' · tempo final = ' + nfr(tempo128, 3) + ' BPM');
        verif('|dPh| < 0,03 temps en moins de 3 s après le changement de tempo',
          iPh128 >= 0 && serie128[iPh128].t <= 3.0,
          iPh128 >= 0 ? 'recalée à ' + nfr(serie128[iPh128].t, 2) + ' s · |dPh| max sur la fin = ' + nfr(maxAbsChamp(serie128, 'dPh', 3.0), 4) : 'jamais sous 0,03 temps');
        verif('aucun message {\'y\':\'shift\'} (les deux phases)',
          e.shift === 0,
          e.shift + ' shift sur ' + e.envoyes.length + ' messages sortants');

        t.resume = '120 : corr final ' + nfr(corr120, 4) + ' · |dPh| max ' + nfr(dPh120, 4)
          + ' · tempo ' + nfr(tempo120, 3) + ' BPM | 128 : corr final ' + nfr(corr128, 4)
          + ' · tempo ' + nfr(tempo128, 3) + ' BPM · recalée à ' + (iPh128 >= 0 ? nfr(serie128[iPh128].t, 2) : '—') + ' s'
          + ' · shift = ' + e.shift;
      });

      /* ==========================================================================
       * 4. DEMI / DOUBLE TEMPS — 174 BPM analysé 87 (alt.double 174) avec TAMBOUR 174
       *    → mult = 2, vitesse 1,0, tempo 174 ; puis 100 BPM avec TAMBOUR 60
       *    → mult = 0,5, tempo 60.
       * ======================================================================== */
      await groupe('4. Demi/double temps — 174 BPM replié à 87 et 100 BPM à TAMBOUR 60', async (t) => {
        await calme();
        TB.dj.src(0, 0);
        const charge = await TB.dj.load(0, fabriquerWav(174, 0.1), 'talon-174');
        const I0 = TB.dj.info(0) || {};
        const b0_174 = TB.dj.deck(0).b0;
        t.mesures.charge174 = { bpm: I0.bpm, alt: I0.alt, b0: arrondi(b0_174, 4), conf: arrondi(I0.conf, 3) };
        verif('morceau 174 BPM : analyse repliée à 87 BPM',
          !!I0.bpm && Math.abs(I0.bpm - 87) <= 0.5,
          'bpm = ' + nfr(I0.bpm, 2) + ' (b0 ' + nfr(b0_174, 3) + ' s)');
        verif('alternative double = 174 BPM',
          !!(I0.alt && I0.alt.double) && Math.abs(I0.alt.double - 174) <= 1,
          'alt.double = ' + (I0.alt ? nfr(I0.alt.double, 2) : '—') + ' · alt.half = ' + (I0.alt ? nfr(I0.alt.half, 2) : '—'));

        TB.setBpm(174);
        TB.dj.sync(0, 1);
        TB.dj.play(0, 1);
        const e = espionner(0);
        await TB.play();
        await dormir(300);
        alignerDeck(0);
        await dormir(300);
        const serie = await echantillonner(0, 20, 200);   // 4 s
        t.mesures.serie174 = serie;
        const D = TB.dj.deck(0);
        const syncM174 = D.syncM;
        const vitesse = moyenneChamp(serie, 'speed', 5);
        const tempo = moyenneChamp(serie, 'tempo', 5);
        const dPh = maxAbsChamp(serie, 'dPh', 3.0);
        verif('interprétation mult = 2 (TAMBOUR 174 / morceau 87)',
          D.syncM === 2 && TB.dj.mult(0) === 2,
          'syncM = ' + D.syncM + ' · mult() = ' + TB.dj.mult(0));
        verif('vitesse de lecture ≈ 1,0', Math.abs(vitesse - 1) <= 0.02, 'speed final = ' + nfr(vitesse, 4));
        verif('tempo affiché ≈ 174 ±1 BPM', Math.abs(tempo - 174) <= 1, 'tempo final = ' + nfr(tempo, 3) + ' BPM');
        verif('|dPh| < 0,03 temps après 4 s', dPh < 0.03, '|dPh| max (t ≥ 3 s) = ' + nfr(dPh, 4) + ' temps');

        // ---- morceau 100 BPM, TAMBOUR 60 BPM : demi-temps (mult = 0,5) ----
        TB.stop();
        TB.dj.sync(0, 0);
        TB.dj.play(0, 0);
        const charge2 = await TB.dj.load(0, fabriquerWav(100, 0.1), 'talon-100-slow');
        verif('morceau 100 BPM rechargé pour le demi-temps',
          !!charge2 && Math.abs(charge2.bpm - 100) <= 0.5,
          charge2 ? 'bpm ' + nfr(charge2.bpm, 2) : 'chargement impossible');
        TB.setBpm(60);
        TB.dj.sync(0, 1);
        TB.dj.play(0, 1);
        await TB.play();
        await dormir(300);
        alignerDeck(0);
        await dormir(300);
        const serie2 = await echantillonner(0, 15, 200);   // 3 s
        t.mesures.serie60 = serie2;
        const D2 = TB.dj.deck(0);
        const syncM60 = D2.syncM;
        const vitesse2 = D2.sp;
        const tempo2 = moyenneChamp(serie2, 'tempo', 5);
        const dPh2 = maxAbsChamp(serie2, 'dPh', 2.0);
        verif('interprétation mult = 0,5 (TAMBOUR 60 / morceau 100)',
          D2.syncM === 0.5 && TB.dj.mult(0) === 0.5,
          'syncM = ' + D2.syncM + ' · vitesse de lecture = ' + nfr(D2.sp, 4));
        verif('tempo affiché ≈ 60 ±1 BPM', Math.abs(tempo2 - 60) <= 1, 'tempo final = ' + nfr(tempo2, 3) + ' BPM');
        verif('|dPh| < 0,03 temps', dPh2 < 0.03, '|dPh| max (t ≥ 2 s) = ' + nfr(dPh2, 4) + ' temps');
        verif('aucun message {\'y\':\'shift\'} (les deux phases)', e.shift === 0, e.shift + ' shift');

        t.resume = '174 : bpm analysé ' + nfr(I0.bpm, 2) + ' · alt.double ' + (I0.alt ? nfr(I0.alt.double, 2) : '—')
          + ' · mult ' + syncM174 + ' · vitesse ' + nfr(vitesse, 4) + ' · tempo ' + nfr(tempo, 3) + ' · dPh max ' + nfr(dPh, 4)
          + ' | 60 : mult ' + syncM60 + ' · vitesse ' + nfr(vitesse2, 4) + ' · tempo ' + nfr(tempo2, 3) + ' · dPh max ' + nfr(dPh2, 4)
          + ' · shift = ' + e.shift;
      });

      /* ==========================================================================
       * 5. SCRATCH SIMULÉ — en DVS sync, playbackRate 1 → 0,5 (1 s) → 1,6 (0,6 s) → 1.
       *    La PLL doit lâcher pendant le geste (pas de lutte), q rester 2, aucune
       *    valeur non finie, |phc| borné, puis se recaler < 3 s.
       * ======================================================================== */
      await groupe('5. Scratch simulé — playbackRate 1 → 0,5 → 1,6 → 1 en DVS sync', async (t) => {
        await calme();
        tc.mode('quadrature');
        tc.src.playbackRate.value = 1;
        TB.dj.src(1, 1);
        await TB.dj.load(1, fabriquerWav(100, 0.1), 'dvs-scratch');
        await dormir(600);
        TB.setBpm(120);
        TB.dj.sync(1, 1);
        const e = espionner(1);
        await TB.play();
        await dormir(400);
        alignerDeck(1);
        await dormir(400);
        const D = TB.dj.deck(1);
        const I0 = TB.dj.info(1) || {};
        const tcAvant = D.tc;
        t.mesures.avant = { q: D.q, tc: arrondi(D.tc), dPh: arrondi(I0.dPh, 4), phc: arrondi(D.phc, 4) };

        const pendant = [];
        const lire = (phase) => {
          const I = TB.dj.info(1) || {};
          pendant.push({
            phase, q: D.q, tc: arrondi(D.tc, 4), hz: arrondi(D.hz, 1),
            dPh: arrondi(I.dPh, 4), phc: arrondi(D.phc, 4), corr: arrondi(I.corr, 4), tempo: arrondi(I.tempo, 2)
          });
        };
        // main qui ralentit le disque : 0,5× pendant 1 s
        tc.src.playbackRate.value = 0.5;
        for (let i = 0; i < 5; i++) { await dormir(200); lire('0,5×'); }
        // main qui pousse : 1,6× pendant 0,6 s
        tc.src.playbackRate.value = 1.6;
        for (let i = 0; i < 3; i++) { await dormir(200); lire('1,6×'); }
        // retour à la vitesse normale
        tc.src.playbackRate.value = 1;
        const retour = [];
        for (let i = 0; i < 16; i++) {
          await dormir(200);
          const I = TB.dj.info(1) || {};
          retour.push({
            t: arrondi((i + 1) * 0.2, 2), q: D.q, tc: arrondi(D.tc, 4),
            dPh: I.dPh, phc: D.phc, corr: I.corr, tempo: I.tempo
          });
        }
        t.mesures.pendant = pendant;
        t.mesures.retour = retour;
        t.mesures.espion = { shift: e.shift, envoyes: e.envoyes.length };

        const tous = pendant.concat(retour);
        verif('aucune exception pendant le scratch', true, 'aucune levée de TB.dj.*');
        verif('aucune valeur non finie (tc, q, dPh, phc, corr)',
          tous.every((p) => fini(p.tc) && fini(p.q) && fini(p.dPh) && fini(p.phc) && fini(p.corr)),
          'valeurs non finies : ' + tous.filter((p) => !(fini(p.tc) && fini(p.q) && fini(p.dPh) && fini(p.phc) && fini(p.corr))).length);
        verif('q reste 2 pendant tout le scratch (timecode toujours décodé)',
          tous.every((p) => p.q === 2),
          'q = ' + tous.map((p) => p.q).join(' '));
        const phcMax = Math.max(...tous.map((p) => Math.abs(fini(p.phc) ? p.phc : 0)));
        verif('|phc| borné (≤ 0,1) : la PLL ne lutte pas', phcMax <= 0.1, '|phc| max = ' + nfr(phcMax, 4));
        const iRetour = premierStable(retour, 'dPh', 0.03);
        verif('|dPh| < 0,03 temps dans les 3 s après retour à 1,0×',
          iRetour >= 0 && retour[iRetour].t <= 3.0,
          iRetour >= 0 ? 'recalée à ' + nfr(retour[iRetour].t, 2) + ' s après le retour · dPh final = ' + nfr(retour[retour.length - 1].dPh, 4) : 'non recalée');
        verif('aucun message {\'y\':\'shift\'} pendant le scratch', e.shift === 0, e.shift + ' shift');

        const corrRetour = retour.map((p) => p.corr).filter(fini);
        t.resume = 'avant : tc ' + nfr(tcAvant, 4) + ' · dPh ' + nfr(I0.dPh, 4)
          + ' | 0,5× : q ' + pendant.slice(0, 5).map((p) => p.q).join('') + ' tc ' + nfr(pendant[2].tc, 4)
          + ' | 1,6× : tc ' + nfr(pendant[7].tc, 4)
          + ' | retour : dPh = ' + retour.map((p) => nfr(p.dPh, 3)).join(' ')
          + ' · corr après retour = ' + nfr(Math.min(...corrRetour), 3) + ' → ' + nfr(corrRetour[corrRetour.length - 1], 4)
          + ' · |phc| max ' + nfr(phcMax, 4) + ' · shift = ' + e.shift;
      });

      /* ==========================================================================
       * 6. QUANTISATION — seekQ aimante sur la mesure depuis le début de grille,
       *    startMarker aimante le début sur un temps, bar décale le temps fort.
       * ======================================================================== */
      await groupe('6. Quantisation — seekQ sur la mesure, marqueur de début sur le temps, temps fort', async (t) => {
        await calme();
        TB.dj.src(0, 0);
        // premier clic à t = 0 : la grille de 100 BPM doit passer par 0. b0 est une PHASE, définie modulo le temps
        // (TB_SYNC.tempo la replie dans [0, un temps[) : 0 s et 0,6 s sont la même grille, à un temps près.
        await TB.dj.load(0, fabriquerWav(100, 0), 'talon-grille');
        await dormir(1200);                                  // vitesse de la platine retombée à 0
        const D = TB.dj.deck(0);
        const I = TB.dj.info(0) || {};
        const beat = 60 / D.bpm;
        const b0Anal = D.b0;
        t.mesures.grille = { bpm: I.bpm, b0: arrondi(D.b0, 4), bar: D.bar, debut: arrondi(I.debut, 4) };
        const ecartGrille = Math.abs(D.b0 - Math.round(D.b0 / beat) * beat);   // distance au temps le plus proche
        verif('grille 100 BPM posée : le premier temps tombe sur la grille (b0 ≡ un multiple d’un temps)',
          Math.abs(D.bpm - 100) <= 0.1 && ecartGrille <= 0.02,
          'b0 = ' + nfr(D.b0, 4) + ' s · écart au temps = ' + nfr(ecartGrille, 4) + ' s · bpm = ' + nfr(D.bpm, 2));

        TB.dj.setQuant(0, 2);                                 // 1 MESURE (4 temps)
        verif('setQuant(0; 2) → quantisation d\'une mesure (4 temps)',
          TB.dj.quant(0) === 4 && D.quant === 4,
          'quant() = ' + TB.dj.quant(0) + ' · D.quant = ' + D.quant);
        // quantisation active : le seek doit tomber sur une mesure de la grille
        TB.dj.seekQ(0, 3.31);
        const pos = D.pos / D.sr;
        const debut = I.debut;
        const pas = 4 * beat;
        const attendu = debut + Math.round((3.31 - debut) / pas) * pas;
        t.mesures.seekQ = { demande: 3.31, pos: arrondi(pos, 6), debut: arrondi(debut, 6), pas: arrondi(pas, 6), attendu: arrondi(attendu, 6), ecart: arrondi(pos - attendu, 9) };
        verif('seekQ(0; 3,31) tombe sur un multiple de mesure depuis le début de grille (±1 ms)',
          Math.abs(pos - attendu) <= 0.001,
          'pos = ' + nfr(pos, 4) + ' s · attendu = ' + nfr(attendu, 4) + ' s · écart = ' + nfr(pos - attendu, 9) + ' s');

        // marqueur de début : le point de lecture devient un temps de la grille
        TB.dj.seek(0, 0.6);
        TB.dj.startMarker(0);
        const bSeed = D.b0;
        verif('startMarker au playhead 0,6 s → b0 posé ≈ 0,6 s', Math.abs(bSeed - 0.6) <= 0.02, 'b0 = ' + nfr(bSeed, 4) + ' s');
        TB.dj.seek(0, 2.2);
        TB.dj.startMarker(0);
        const attenduB = bSeed + Math.round((2.2 - bSeed) / beat) * beat;
        t.mesures.marqueur = { avant: arrondi(bSeed, 6), b0: arrondi(D.b0, 6), attendu: arrondi(attenduB, 6), ecart: arrondi(D.b0 - attenduB, 9) };
        verif('startMarker au playhead 2,2 s → b0 aimanté sur un temps (±1 ms)',
          Math.abs(D.b0 - attenduB) <= 0.001,
          'b0 = ' + nfr(D.b0, 4) + ' s · attendu = ' + nfr(attenduB, 4) + ' s · écart = ' + nfr(D.b0 - attenduB, 9) + ' s');

        // temps fort : bar(0; +1) décale le début de mesure d'un temps
        const debutBar = (TB.dj.info(0) || {}).debut;
        const posAvantBar = D.pos;
        TB.dj.bar(0, 1);
        const debutApres = (TB.dj.info(0) || {}).debut;
        t.mesures.bar = { avant: D.bar, debutAvant: arrondi(debutBar, 6), debutApres: arrondi(debutApres, 6), attendu: arrondi(debutBar + beat, 6) };
        verif('bar(0; +1) décale le temps fort d\'un temps',
          D.bar === 1 && Math.abs(debutApres - (debutBar + beat)) <= 0.001,
          'bar = ' + D.bar + ' · début = ' + nfr(debutApres, 4) + ' s (attendu ' + nfr(debutBar + beat, 4) + ' s)');
        verif('le décalage du temps fort ne déplace pas la tête de lecture', D.pos === posAvantBar, 'pos inchangée');
        TB.dj.bar(0, 3);
        const debutRetour = (TB.dj.info(0) || {}).debut;
        verif('bar(0; +3) ramène le temps fort d\'origine',
          D.bar === 0 && Math.abs(debutRetour - debutBar) <= 0.001,
          'bar = ' + D.bar + ' · début = ' + nfr(debutRetour, 4) + ' s');

        t.resume = 'b0 grille ' + nfr(b0Anal, 4) + ' s · seekQ(3,31) → ' + nfr(pos, 4) + ' s (attendu ' + nfr(attendu, 4) + ', écart ' + nfr(pos - attendu, 9) + ' s)'
          + ' · marqueur 2,2 s → b0 ' + nfr(t.mesures.marqueur.b0, 4) + ' s (écart ' + nfr(t.mesures.marqueur.ecart, 9) + ' s)'
          + ' · bar 0 → 1 → 0 (' + nfr(debutBar, 4) + ' → ' + nfr(debutApres, 4) + ' s)';
      });

      /* ==========================================================================
       * 7. DEUX CHARGEMENTS RAPIDES — jeton d'analyse (DJ.anTok) : le dernier gagne,
       *    l'état de la platine reste cohérent, aucune exception.
       * ======================================================================== */
      await groupe('7. Deux chargements rapides en parallèle sur la même platine', async (t) => {
        await calme();
        TB.dj.src(0, 0);
        let ra = null, rb = null, erreur = null;
        try {
          const pA = TB.dj.load(0, fabriquerWav(90, 0.1, 8), 'RAPIDE-A', { bpm: 90, b0: 0 });
          const pB = TB.dj.load(0, fabriquerWav(140, 0.1, 8), 'RAPIDE-B', { bpm: 140, b0: 0 });
          const [a, b] = await Promise.all([pA, pB]);
          ra = a; rb = b;
        } catch (e) {
          erreur = String((e && e.message) || e);
        }
        const D = TB.dj.deck(0);
        const I = TB.dj.info(0) || {};
        t.mesures = { ra, rb, nom: D.name, bpm: D.bpm, n: D.n, dur: D.dur, info: { bpm: I.bpm, dur: I.dur, tempo: I.tempo, pos: I.pos } };
        verif('les deux chargements se terminent sans exception', !erreur, erreur || 'Promise.all sans rejet');
        verif('le dernier chargement gagne (nom)', D.name === 'RAPIDE-B', 'nom = ' + D.name);
        verif('le dernier chargement gagne (BPM = 140)', Math.abs(D.bpm - 140) < 1e-9, 'bpm = ' + D.bpm);
        verif('le premier chargement est annulé par le jeton d\'analyse', ra === null, 'résultat A = ' + JSON.stringify(ra));
        verif('état cohérent (durée, échantillons, nœud audio)',
          D.n > 0 && Math.abs(D.dur - 8) <= 1e-3 && !!D.node,
          'n = ' + D.n + ' · dur = ' + nfr(D.dur, 3) + ' s · nœud = ' + (D.node ? 'présent' : 'ABSENT'));
        verif('TB.dj.info() reste exploitable (nombres finis, bpm 140)',
          fini(I.bpm) && fini(I.dur) && fini(I.tempo) && Math.abs(I.bpm - 140) < 1e-9,
          'bpm = ' + nfr(I.bpm, 2) + ' · dur = ' + nfr(I.dur, 3) + ' s · tempo = ' + nfr(I.tempo, 3));

        t.resume = 'nom = ' + D.name + ' · bpm = ' + nfr(D.bpm, 2) + ' · n = ' + D.n + ' · dur = ' + nfr(D.dur, 3) + ' s · A annulé = ' + (ra === null);
      });

      // arrêt propre (le harnais ferme la page juste après, mais restons nets)
      await calme();
      try { tc.src.stop(); } catch (e) { /* déjà arrêtée */ }
      resultat.ok = true;
      resultat.tempsMs = Math.round(performance.now() - debutScenario);
      return resultat;
    } catch (e) {
      resultat.erreur = String((e && (e.stack || e.message)) || e);
      resultat.tempsMs = Math.round(performance.now() - debutScenario);
      return resultat;
    }
  })();
}
