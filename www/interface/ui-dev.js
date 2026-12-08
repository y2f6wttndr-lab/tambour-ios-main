/* TAMBOUR·5 — interface : OUTILS DÉVELOPPEUR (RÉGLAGES › DÉVELOPPEUR). Tests de stabilité du moteur audio sur l'iPad,
 * journal, rapport à envoyer. Rien ici ne change le son : on mesure seulement.
 *   SONDE    un petit processeur du fil audio (tb-sonde) chronomètre chaque paquet de blocs : charge et paquets en retard.
 *   JOURNAL  erreurs, états du son, passages en arrière-plan, retards vus par la sonde ; gardé dans l'appareil (1 500 lignes).
 *   TESTS    appareil, banc d'essai hors ligne, processeurs, 30 s de lecture sans toucher, 30 s en touchant, montée en charge.
 *   RAPPORT  enregistré tout seul dans Fichiers › TAMBOUR › TESTS (app iPad), partagé, copié, ou téléchargé (PC).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const DEV = (() => {
  'use strict';
  const JK = 'tambour5.dev.journal', SK = 'tambour5.dev.surveille', MAXJ = 1500;
  const NP = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
  const FS = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
  const pct = (x) => (x == null || x < 0 ? null : Math.round(x * 100));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const surv = () => { try { return localStorage.getItem(SK) === 'oui'; } catch (e) { return false; } };

  // ---------- journal ----------
  let J = [];
  try { J = JSON.parse(localStorage.getItem(JK) || '[]'); if (!Array.isArray(J)) J = []; } catch (e) { J = []; }
  let jT = 0;
  const saveJ = () => { try { localStorage.setItem(JK, JSON.stringify(J)); } catch (e) { /* stockage plein */ } };
  function note(type, msg, data) {
    const e = { t: new Date().toISOString(), type, msg: String(msg == null ? '' : msg).slice(0, 300) };
    if (data !== undefined) e.d = data;
    J.push(e); if (J.length > MAXJ) J.splice(0, J.length - MAXJ);
    if (!jT) jT = setTimeout(() => { jT = 0; saveJ(); }, 1500);
  }
  window.addEventListener('error', (e) => note('erreur', (e.message || 'erreur') + (e.filename ? ' · ' + String(e.filename).split('/').pop() + ':' + e.lineno : '')));
  window.addEventListener('unhandledrejection', (e) => note('erreur', 'promesse : ' + ((e.reason && (e.reason.message || e.reason)) || '?')));
  document.addEventListener('visibilitychange', () => note('app', document.hidden ? 'en arrière-plan' : 'au premier plan'));
  note('app', 'lancement');
  // le moteur démarre après le premier toucher : on le guette pour noter ses changements d'état (suspendu, interrompu par iOS…)
  let ctxSeen = null;
  setInterval(() => {
    const c = typeof TB !== 'undefined' && TB.ctx;
    if (!c || c === ctxSeen || (typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext)) return;   // les rendus hors ligne (export, banc d'essai) ne comptent pas
    ctxSeen = c;
    note('son', 'moteur démarré', { frequence: c.sampleRate, latenceBaseMs: c.baseLatency ? +(c.baseLatency * 1000).toFixed(1) : null });
    c.addEventListener('statechange', () => note('son', 'état : ' + c.state));
    if (surv()) sonde.start();
  }, 2000);

  // ---------- sonde du fil audio ----------
  const sonde = (() => {
    let node = null, sink = null, last = null; const subs = new Set();
    function start() {
      const c = typeof TB !== 'undefined' && TB.ctx; if (!c || node) return !!node;
      try {
        node = new AudioWorkletNode(c, 'tb-sonde', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
        sink = c.createGain(); sink.gain.value = 0; node.connect(sink); sink.connect(c.destination);
        // journal : un bilan toutes les 10 s (au lieu d'une ligne par seconde) ; le seuil utile est un trou
        // de plus de 6 ms ou un paquet trop long — les écarts de 2-3 ms sont le bruit de fond du scheduler iOS
        let acc = null;
        const budgetMs = () => (typeof TB !== 'undefined' && TB.ctx ? 128000 / TB.ctx.sampleRate : 2.9);
        node.port.onmessage = (e) => {
          const m = e.data; if (!m || m.y !== 'st') return; last = m;
          if (surv()) {
            if (!acc) acc = { gp: 0, gm: 0, l100: 0, n: 0 };
            acc.n++; acc.gp += m.gp; acc.l100 += m.l100; if (m.gm > acc.gm) acc.gm = m.gm;
            if (acc.n >= 10) {
              if (acc.gp || acc.l100) note('retard', 'trous ' + acc.gp + ' en 10 s · écart max ' + (acc.gm * budgetMs()).toFixed(1) + ' ms' + (acc.l100 ? ' · paquets trop longs : ' + acc.l100 : ''), { ecartMs: +(acc.gm * budgetMs()).toFixed(1), trous: acc.gp, paquetsTropLongs: acc.l100 });
              acc = null;
            }
          }
          subs.forEach((f) => f(m));
        };
        return true;
      } catch (e) { note('erreur', 'sonde : ' + e.message); node = null; return false; }
    }
    function stop() { if (!node) return; try { node.disconnect(); sink.disconnect(); } catch (e) { /* rien */ } node = null; sink = null; last = null; }
    return { start, stop, on: (f) => { subs.add(f); return () => subs.delete(f); }, get last() { return last; }, get running() { return !!node; } };
  })();

  // ---------- appareil et réglages ----------
  async function appareil() {
    const c = TB.ctx, ua = navigator.userAgent, m = ua.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))?/);
    const A = { systemeUA: m ? m.slice(1).filter(Boolean).join('.') : '', ecran: screen.width + '×' + screen.height + ' @' + (window.devicePixelRatio || 1),
      fenetre: window.innerWidth + '×' + window.innerHeight, orientation: window.innerHeight > window.innerWidth ? 'portrait' : 'paysage',
      coeursJS: navigator.hardwareConcurrency || 0, appNative: !!NP(), frequence: c ? c.sampleRate : 0,
      latenceBaseMs: c && c.baseLatency ? +(c.baseLatency * 1000).toFixed(1) : null, latenceSortieMs: c && c.outputLatency ? +(c.outputLatency * 1000).toFixed(1) : null, ua };
    const N = NP();
    if (N && N.devInfo) { try { Object.assign(A, await N.devInfo()); } catch (e) { A.natifErreur = (e && e.message) || String(e); } }
    return A;
  }
  function reglages() {
    const g = (f) => { try { return f(); } catch (e) { return null; } };
    return { latence: g(() => TB.latency.get()), qualite: g(() => ['basse', 'moyenne', 'haute'][TB.qualite.idx()]), moduleDJ: g(() => TB.dj.on),
      role: g(() => localStorage.getItem('tambour5.role') || 'rythme'), pistesActives: g(() => TB.pistes.actives.slice()), moteurs: g(() => TB.S.kit.v.map((v) => v.type)),
      bpm: g(() => TB.S.bpm), demasquage: g(() => TB.dmq.get()), telecommande: g(() => !!(typeof NET !== 'undefined' && NET.remote)),
      orientation: window.innerHeight > window.innerWidth ? 'portrait' : 'paysage', fenetre: window.innerWidth + '×' + window.innerHeight,
      mode4pistes: !!(typeof QUATRE !== 'undefined' && QUATRE.actif()),
      surcouches: document.documentElement.classList.contains('sans-deco') ? 'non' : 'oui',
      skin: (Array.from(document.documentElement.classList).filter((x) => /^sk-/.test(x)).join(',') || 'photo') };
  }

  // ---------- tests ----------
  // banc d'essai : le motif rendu hors ligne (comme l'export WAV) ; « × temps réel » = combien de fois plus vite que la lecture
  async function banc(say) {
    if (TB.playing) TB.stop();
    const tm = async (o) => { let best = 1e9; for (let k = 0; k < 2; k++) { const t0 = performance.now(); await TB.render(8, o); best = Math.min(best, performance.now() - t0); } return best / 1000; };
    say('BANC D’ESSAI : LE MOTIF RENDU HORS LIGNE…'); const p = await tm({ pattern: true });
    say('BANC D’ESSAI : LE GRAPHE AU REPOS…'); const r = await tm({});
    return { motifXTempsReel: +(8 / p).toFixed(2), motifChargeEstimee: pct(p / 8), reposXTempsReel: +(8 / r).toFixed(2), reposChargeEstimee: pct(r / 8) };
  }
  // processeurs : le code exact du fil audio, chronométré ici (fil de l'interface, même moteur JavaScript que le fil audio)
  function processeurs(say) {
    say('PROCESSEURS : CHRONOMÉTRAGE (L’ÉCRAN PEUT SE FIGER 2 OU 3 SECONDES)…');
    const raw = '(' + TB_SYNTH_WORKLET.toString() + ')(' + (typeof TB_MODULES_DSP == 'function' ? TB_MODULES_DSP() : 'null') + ');';
    if (/\.current(Time|Frame)\b/.test(raw)) return [{ nom: 'processeurs', erreur: 'code non mesurable ici' }];
    const SRb = TB.ctx ? TB.ctx.sampleRate : 48000, N = 128, Q = 1200, T = { t: 0, f: 0 }, P = {};
    class AWP { constructor() { this.port = { postMessage() { /* rien */ }, onmessage: null }; } }
    try { new Function('sampleRate', 'AudioWorkletProcessor', 'registerProcessor', '__T', raw.replace(/\bcurrentTime\b/g, '__T.t').replace(/\bcurrentFrame\b/g, '__T.f'))(SRb, AWP, (n, c) => { P[n] = c; }, T); }
    catch (e) { return [{ nom: 'processeurs', erreur: e.message }]; }
    const IN = [new Float32Array(N), new Float32Array(N)]; for (const a of IN) for (let i = 0; i < N; i++) a[i] = (Math.random() * 2 - 1) * 0.3;
    const send = (nd, m) => { if (nd.port.onmessage) nd.port.onmessage({ data: m }); };
    const prm = (o) => { const r = {}; for (const k in o) r[k] = new Float32Array([o[k]]); return r; };
    const run = (nom, nd, withIn, params) => {
      const outs = [[new Float32Array(N), new Float32Array(N)]], ins = withIn ? [IN] : [[]], pp = params || {};
      T.t = 0; T.f = 0;
      for (let q = 0; q < 150; q++) { outs[0][0].fill(0); outs[0][1].fill(0); nd.process(ins, outs, pp); T.t += N / SRb; T.f += N; }
      const t0 = performance.now();
      for (let q = 0; q < Q; q++) { outs[0][0].fill(0); outs[0][1].fill(0); nd.process(ins, outs, pp); T.t += N / SRb; T.f += N; }
      const ms = (performance.now() - t0) / Q;
      return { nom, usParBloc: +(ms * 1000).toFixed(1), partDuBloc: +(100 * ms / (N / SRb * 1000)).toFixed(2) };
    };
    const S = TB.S, L = [], add = (nom, f) => { try { L.push(f(nom)); } catch (e) { L.push({ nom, erreur: e.message }); } };
    for (let i = 0; i < S.kit.v.length; i++) {
      const kv = S.kit.v[i]; if (kv.type === 'drum') continue;
      for (const nn of [1, 4]) add('T' + (i + 1) + ' ' + kv.type + ' · ' + nn + (nn > 1 ? ' notes' : ' note'), (nom) => {
        const nd = new P['tb-synth']({ processorOptions: { kind: kv.type, params: JSON.parse(JSON.stringify(kv.p)) } });
        [60, 64, 67, 71].slice(0, nn).forEach((n) => send(nd, { y: 'on', n, v: 0.9, t: 0 }));
        return run(nom, nd, false);
      });
    }
    const dyn = prm({ threshold: -20, knee: 8, ratio: 4, attack: 0.01, release: 0.2 });
    add('effets de piste T1', (nom) => run(nom, new P['tb-ins']({ processorOptions: { p: JSON.parse(JSON.stringify(S.kit.v[0].fx || TB.FXDEF)), bpm: S.bpm, t0: 0 } }), true));
    add('compresseur', (nom) => run(nom, new P['tb-dyn']({ processorOptions: {} }), true, dyn));
    add('limiteur', (nom) => run(nom, new P['tb-dyn']({ processorOptions: { clip: true } }), true, dyn));
    add('effets de jeu éteints', (nom) => run(nom, new P['tb-pfx']({ processorOptions: { bpm: S.bpm } }), true));
    add('effets de jeu, 4 allumés', (nom) => run(nom, new P['tb-pfx']({ processorOptions: { bpm: S.bpm, on: [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }), true));
    add('mastering', (nom) => run(nom, new P['tb-mst']({ processorOptions: {} }), true));
    return L;
  }
  // lecture du motif en cours pendant `sec` secondes : sonde, horloge de l'interface (minuteur de 25 ms comme le séquenceur), notes en retard
  async function lecture(sec, say, label) {
    if (!TB.ctx) return { erreur: 'pas de moteur audio ici (télécommande ?)' };
    const own = !sonde.running; if (!sonde.start()) return { erreur: 'sonde indisponible' };
    const g = { s: 0, n: 0, qn: 0, l: 0, nl: 0, lm: 0, l90: 0, l100: 0, gp: 0, gm: 0, hr: 0 };
    const off = sonde.on((m) => { g.s++; g.n += m.n; g.qn += m.q * m.n; if (m.l >= 0) { g.l += m.l; g.nl++; } g.lm = Math.max(g.lm, m.lm); g.l90 += m.l90; g.l100 += m.l100; g.gp += m.gp; g.gm = Math.max(g.gm, m.gm); g.hr = m.hr; });
    let prev = performance.now(), hMax = 0, h60 = 0, h120 = 0;
    const it = setInterval(() => { const n = performance.now(), d = n - prev; prev = n; if (d > hMax) hMax = d; if (d > 60) h60++; if (d > 120) h120++; }, 25);
    let touches = 0; const tch = () => { touches++; }; document.addEventListener('pointerdown', tch, true);
    const late0 = TB.devst.late, ev0 = TB.devst.ev, was = TB.playing; let tamponPendant = null;
    try {
      if (!was) await TB.play();
      for (let s = sec; s > 0; s--) { say(label + ' · ' + s + ' s'); await wait(1000); if (s === Math.ceil(sec / 2)) tamponPendant = await tamponNatif(); }
    } finally {
      document.removeEventListener('pointerdown', tch, true); clearInterval(it); off();
      if (!was) TB.stop(); if (own && !surv()) sonde.stop();
    }
    return { secondes: sec, paquetsMesures: g.n, blocsParPaquet: g.n ? +(g.qn / g.n).toFixed(1) : 0, chargeMoyenne: g.nl ? pct(g.l / g.nl) : null, chargeMax: g.nl ? pct(g.lm) : null, chargeMesurable: g.nl > 0,
      paquetsAuDessusDe90: g.l90, paquetsEnRetard: g.l100, reveilsEnRetard: g.gp, trousParSeconde: +(g.gp / sec).toFixed(1), ecartMax: +g.gm.toFixed(2), horlogeFine: !!g.hr, tamponPendantMs: tamponPendant,
      horlogeInterfaceMaxMs: Math.round(hMax), horlogeAuDelaDe60ms: h60, horlogeAuDelaDe120ms: h120,
      notesJouees: TB.devst.ev - ev0, notesEnRetard: TB.devst.late - late0, touchers: touches };
  }
  // tampon de sortie réellement accordé par iOS à cet instant (app iPad seulement)
  async function tamponNatif() { const N = NP(); if (!N || !N.devInfo) return null; try { const d = await N.devInfo(); return d && d.tamponMs != null ? +d.tamponMs.toFixed(1) : null; } catch (e) { return null; } }
  // coupe le tactile : l'interface ne reçoit plus aucun doigt (le navigateur continue de livrer le toucher à la page,
  // mais aucun composant n'est touché). Sert à mesurer la même charge avec puis sans interaction.
  function couperTactile(off) {
    const app = document.getElementById('app');
    if (app) app.style.pointerEvents = off ? 'none' : '';
  }
  // montée en charge : 4 notes tenues de plus toutes les 4 s ; chaque palier = 2 s tactile (vous touchez) puis 2 s tactile coupé.
  // Les deux moitiés sont mesurées séparément : c'est la comparaison qui dit si c'est le toucher ou la polyphonie qui coûte.
  async function montee(say) {
    if (!TB.ctx) return { erreur: 'pas de moteur audio ici' };
    const syn = TB.S.kit.v.map((v, i) => i).filter((i) => TB.S.kit.v[i].type !== 'drum' && TB.pistes.actives[i]);
    if (!syn.length) return { erreur: 'aucune piste de synthé active' };
    const own = !sonde.running; if (!sonde.start()) return { erreur: 'sonde indisponible' };
    // on garde TOUS les bilans de la sonde (un par seconde) : ne garder que le dernier faisait perdre la charge
    // quand ce bilan-là tombait sur un paquet d'un seul bloc (l = -1, cas normal sur iPad avec un tampon de 128)
    let msgs = []; const off = sonde.on((m) => { msgs.push(m); });
    const was = TB.playing, held = [], paliers = []; let limite = null, k = 0, prevBad = false;
    try {
      if (!was) await TB.play();
      for (let step = 1; step <= 8 && limite == null; step++) {
        for (let j = 0; j < 4; j++) { const i = syn[k % syn.length], n = 48 + ((k * 7) % 36); TB.noteOn(i, n, 0.8); held.push([i, n]); k++; }
        const moitie = [];
        let lm = 0, l100 = 0, gp = 0, l = 0, c = 0;
        for (let h = 0; h < 2; h++) {
          const tactile = h === 0;
          couperTactile(!tactile);
          let hlm = 0, hl100 = 0, hgp = 0, hl = 0, hc = 0, touches = 0;
          const tch = () => { touches++; };
          document.addEventListener('pointerdown', tch, true);
          try {
            for (let s = 2; s > 0; s--) {
              say('MONTÉE · ' + held.length + ' NOTES · ' + (tactile ? 'TOUCHEZ L’ÉCRAN' : 'TACTILE COUPÉ, MAINS EN L’AIR') + ' · ' + s + ' s');
              msgs = []; await wait(1000);
              for (const m of msgs) { hlm = Math.max(hlm, m.lm); hl100 += m.l100; hgp += m.gp; if (m.l >= 0) { hl += m.l; hc++; } }
            }
          } finally {
            document.removeEventListener('pointerdown', tch, true);
            couperTactile(false);
          }
          moitie.push({ tactile, chargeMoyenne: hc ? pct(hl / hc) : null, chargeMax: hc ? pct(hlm) : null, chargeMesurable: hc > 0, paquetsEnRetard: hl100, reveilsEnRetard: hgp, touchers: touches });
          lm = Math.max(lm, hlm); l100 += hl100; gp += hgp; l += hl; c += hc;
        }
        // charge : seulement quand la sonde a pu la mesurer (plus d'un bloc par paquet) ; sinon null, jamais 0
        const mesure = c > 0;
        paliers.push({ notes: held.length, chargeMoyenne: mesure ? pct(l / c) : null, chargeMax: mesure ? pct(lm) : null, chargeMesurable: mesure, paquetsEnRetard: l100, reveilsEnRetard: gp, moitie });
        // charge mesurée : on surveille lm ; sinon (iPad à un bloc par paquet) : les trous doublent par rapport au premier palier
        // (deux paliers de suite, pour ne pas prendre un hoquet passager pour la limite)
        const g0 = paliers[0].reveilsEnRetard, bad = l100 > 2 || (mesure && lm > 1.15) || (!mesure && step > 1 && gp >= 20 && gp >= 2 * Math.max(5, g0));
        if (bad && prevBad) limite = held.length - 4; prevBad = bad;
      }
    } finally {
      couperTactile(false);
      for (const [i, n] of held) TB.noteOff(i, n);
      off(); if (!was) TB.stop(); if (own && !surv()) sonde.stop();
    }
    return { limiteNotes: limite, paliers, methode: 'motif en lecture, 4 notes tenues de plus toutes les 4 s ; chaque palier : 2 s tactile (touchez) puis 2 s tactile coupé' };
  }

  // écran par accoups : l'affichage (boucle d'image + rendu) est coupé 2 s puis rendu 2 s, en boucle, pendant que le motif
  // joue. Sert à voir si c'est l'interface/les rendus qui font décrocher le son, ou le moteur audio seul.
  function couperAffichage(off) {
    const app = document.getElementById('app');
    if (app) app.style.visibility = off ? 'hidden' : '';
    if (typeof UI !== 'undefined') UI.drawPause = !!off;
  }
  async function ecran(say) {
    if (!TB.ctx) return { erreur: 'pas de moteur audio ici' };
    const own = !sonde.running; if (!sonde.start()) return { erreur: 'sonde indisponible' };
    let msgs = []; const off = sonde.on((m) => msgs.push(m));
    const was = TB.playing, phases = [];
    try {
      if (!was) await TB.play();
      for (let p = 0; p < 10; p++) {
        const visible = p % 2 === 0;
        couperAffichage(!visible);
        let lm = 0, l100 = 0, gp = 0, l = 0, c = 0;
        for (let s = 2; s > 0; s--) {
          say('ÉCRAN ' + (visible ? 'ALLUMÉ' : 'COUPÉ') + ' · ' + s + ' s (' + (p + 1) + '/10)');
          msgs = []; await wait(1000);
          for (const m of msgs) { lm = Math.max(lm, m.lm); l100 += m.l100; gp += m.gp; if (m.l >= 0) { l += m.l; c++; } }
        }
        phases.push({ visible, chargeMoyenne: c ? pct(l / c) : null, chargeMax: c ? pct(lm) : null, chargeMesurable: c > 0, paquetsEnRetard: l100, reveilsEnRetard: gp });
      }
    } finally {
      couperAffichage(false);
      off(); if (!was) TB.stop(); if (own && !surv()) sonde.stop();
    }
    return { secondes: 20, phases, methode: 'motif en lecture, écran allumé 2 s puis coupé 2 s, dix phases' };
  }

  // ---------- déroulé, résumé, rapport ----------
  let busy = false, rapport = null, etape = '', ban = null;
  function say(t) {
    etape = t;
    if (!ban) { ban = document.createElement('div'); ban.className = 'dev-ban'; document.body.append(ban); }
    ban.textContent = t; ban.style.display = t ? '' : 'none';
  }
  async function deroule(complet) {
    if (busy) return null; busy = true; const t0 = Date.now();
    const R = { format: 'tambour5-test', version: 1, type: complet ? 'complet' : 'rapide', date: new Date().toISOString(), appareil: null, reglages: reglages(), tests: {} };
    const pas = async (nom, f) => { try { R.tests[nom] = await f(); } catch (e) { R.tests[nom] = { erreur: e.message }; note('erreur', nom + ' : ' + e.message); } };
    try {
      if (!TB.ctx) { try { await TB.init(); } catch (e) { /* télécommande : pas de son */ } }
      say('APPAREIL…'); R.appareil = await appareil();
      await pas('banc', () => banc(say));
      await wait(300); await pas('processeurs', () => processeurs(say));
      await pas('lectureAuRepos', () => lecture(30, say, 'LECTURE · NE TOUCHEZ À RIEN'));
      if (complet) {
        await pas('lectureEnTouchant', () => lecture(30, say, 'LECTURE · TOUCHEZ, GLISSEZ, CHANGEZ D’ÉCRAN, TOURNEZ DES POTARDS'));
        await pas('monteeEnCharge', () => montee(say));
        await pas('ecranParAccoups', () => ecran(say));
      }
      const A2 = await appareil(); R.appareilFin = { thermique: A2.thermique, economieEnergie: A2.economieEnergie, tamponMs: A2.tamponMs };
    } finally {
      R.dureeSecondes = Math.round((Date.now() - t0) / 1000); R.journal = J.slice(-300);
      rapport = R; busy = false; say('');
      note('test', 'tests ' + R.type + ' terminés', { resume: resume(R) });
    }
    try { R.fichier = await enregistrer(R); } catch (e) { R.fichier = 'non enregistré : ' + e.message; }
    return R;
  }
  const v = (x, u) => (x == null ? '—' : x + (u || ''));
  // une lecture : trous (décrochages probables), charge seulement si l'horloge du fil audio est fine, tampon accordé
  const ligne = (r) => r.erreur ? r.erreur : 'trous ' + v(r.reveilsEnRetard) + ' (' + v(r.trousParSeconde) + '/s)' + (r.chargeMesurable ? ' · charge ' + v(r.chargeMoyenne, ' %') + ' (max ' + v(r.chargeMax, ' %') + ')' : ' · charge non mesurée (1 bloc par paquet)')
    + ' · retards ' + v(r.paquetsEnRetard) + ' · tampon ' + v(r.tamponPendantMs, ' ms') + ' · notes en retard ' + v(r.notesEnRetard) + ' · horloge max ' + v(r.horlogeInterfaceMaxMs, ' ms');
  function resume(R) {
    const A = R.appareil || {}, T = R.tests || {}, b = T.banc || {}, a = T.lectureAuRepos || {}, t = T.lectureEnTouchant, m = T.monteeEnCharge, E = T.ecranParAccoups;
    const L = [
      (A.modele || 'appareil ?') + ' · ' + (A.systeme || ('iOS ' + (A.systemeUA || '?'))) + ' · ' + v(A.frequenceMaterielle || A.frequence, ' Hz') + ' · tampon ' + (A.tamponMs != null ? A.tamponMs.toFixed(1) + ' ms' : '—') + (A.thermique ? ' · ' + A.thermique : '') + (A.economieEnergie ? ' · économie d’énergie' : '') + (A.orientation ? ' · ' + A.orientation : '') + (R.reglages.mode4pistes ? ' · 4 PISTES' : '') + (R.reglages.surcouches === 'non' ? ' · sans surcouches' : ''),
      'réglages : latence ' + v(R.reglages.latence) + ' · qualité ' + v(R.reglages.qualite) + ' · module DJ ' + (R.reglages.moduleDJ ? 'oui' : 'non') + ' · rôle ' + v(R.reglages.role),
      'banc : motif ×' + v(b.motifXTempsReel) + ' temps réel (charge ~' + v(b.motifChargeEstimee, ' %') + ') · repos ×' + v(b.reposXTempsReel),
      'sans toucher : ' + ligne(a)
    ];
    if (t) L.push('en touchant : ' + ligne(t) + ' · ' + v(t.touchers) + ' touchers');
    if (m) L.push('montée en charge (2 s tactile + 2 s coupé par palier) : ' + (m.erreur ? m.erreur : (m.limiteNotes == null ? 'aucun retard jusqu’à 32 notes' : 'premiers retards à ' + m.limiteNotes + ' notes') + (m.paliers && m.paliers.every((p) => !p.chargeMesurable) ? ' · charge non mesurée (1 bloc par paquet)' : '')));
    if (m && !m.erreur && m.paliers && m.paliers.some((p) => p.moitie)) {
      const st = m.paliers.reduce((a, p) => a + (p.moitie && p.moitie[0] ? p.moitie[0].reveilsEnRetard : 0), 0);
      const sc = m.paliers.reduce((a, p) => a + (p.moitie && p.moitie[1] ? p.moitie[1].reveilsEnRetard : 0), 0);
      L.push('tactile : ' + st + ' trous avec le doigt · ' + sc + ' sans (mêmes notes tenues)');
    }
    if (E && !E.erreur && E.phases) {
      const sv = E.phases.filter((p) => p.visible).reduce((x, p) => x + p.reveilsEnRetard, 0);
      const sh = E.phases.filter((p) => !p.visible).reduce((x, p) => x + p.reveilsEnRetard, 0);
      L.push('écran par accoups : ' + sv + ' trous écran allumé · ' + sh + ' coupé (2 s / 2 s)');
    }
    return L.join('\n');
  }
  const nomFichier = (R) => 'test-' + (String((R.appareil && R.appareil.modele) || 'appareil').replace(/[^A-Za-z0-9,_-]+/g, '') || 'appareil') + '-' + R.date.slice(0, 16).replace(/[:T]/g, '-') + '.json';
  async function enregistrer(R) {
    const txt = JSON.stringify(R, null, 1), name = nomFichier(R), F = FS();
    if (F) { await F.writeFile({ path: 'TAMBOUR/TESTS/' + name, data: txt, directory: 'DOCUMENTS', recursive: true, encoding: 'utf8' }); return 'Fichiers › Sur mon iPad › TAMBOUR › TESTS › ' + name; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return 'téléchargé : ' + name;
  }
  async function partager(R) {
    const txt = JSON.stringify(R, null, 1), name = nomFichier(R);
    try { const f = new File([txt], name, { type: 'application/json' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return 'PARTAGÉ'; } }
    catch (e) { if (e && e.name === 'AbortError') return 'ANNULÉ'; }
    await navigator.clipboard.writeText(resume(R) + '\n\n' + txt); return 'RAPPORT COPIÉ : COLLEZ-LE DANS LA CONVERSATION AVEC CLAUDE';
  }
  // journal seul (sans tests) : pour envoyer ce qui s'est passé pendant une séance
  async function rapportJournal() { return { format: 'tambour5-journal', version: 1, date: new Date().toISOString(), appareil: await appareil().catch(() => ({})), reglages: reglages(), journal: J.slice() }; }

  // ---------- panneau de RÉGLAGES › DÉVELOPPEUR ----------
  function panel(K) {
    const { h, seg, toast } = UI;
    const etat = h('span', { class: 'rtxt' }, '');
    const res = h('pre', { class: 'dev-res' }, rapport ? resume(rapport) + (rapport.fichier ? '\n\n' + rapport.fichier : '') : 'AUCUN TEST POUR L’INSTANT');
    const direct = h('span', { class: 'rtxt' }, '');
    const jl = h('pre', { class: 'dev-res dev-journal' });
    const showJ = () => { jl.textContent = J.slice(-60).reverse().map((e) => e.t.slice(5, 19).replace('T', ' ') + '  ' + e.type.toUpperCase() + '  ' + e.msg).join('\n') || 'JOURNAL VIDE'; };
    showJ();
    const lancer = (complet) => {
      if (busy) { toast('TESTS EN COURS'); return; }
      if (!TB.ctx && typeof NET !== 'undefined' && NET.remote) { toast('TÉLÉCOMMANDE : PAS DE SON ICI, RIEN À MESURER'); return; }
      toast(complet ? 'TESTS COMPLETS : ~4 MINUTES · SUIVEZ LE BANDEAU EN HAUT' : 'TEST RAPIDE : ~1 MINUTE');
      deroule(complet).then((R) => { if (!R) return; res.textContent = resume(R) + '\n\n' + R.fichier; showJ(); toast('TESTS TERMINÉS · RAPPORT ENREGISTRÉ'); });
    };
    const share = K.btn('PARTAGER / COPIER', async () => { if (!rapport) { toast('LANCEZ D’ABORD LES TESTS'); return; } try { toast(await partager(rapport)); } catch (e) { toast('ÉCHEC : ' + e.message); } });
    K.live(() => {
      const t = busy ? etape : 'PRÊT'; if (etat.textContent !== t) etat.textContent = t;
      const m = sonde.last, d = sonde.running && m ? 'TROUS ' + m.gp + '/s' + (m.hr ? ' · CHARGE ' + v(pct(m.l), ' %') + ' · MAX ' + v(pct(m.lm), ' %') + ' · RETARDS ' + m.l100 : '') + ' · ' + m.q.toFixed(1) + ' BLOC(S) PAR PAQUET' : 'SONDE ARRÊTÉE';
      if (direct.textContent !== d) direct.textContent = d;
    });
    return [
      K.line('TESTS', K.btn('LANCER TOUS LES TESTS', () => lancer(true)), K.btn('TEST RAPIDE', () => lancer(false)),
        h('span', { class: 'rnote' }, 'TOUS LES TESTS (~4 MIN 30) : APPAREIL · BANC D’ESSAI · PROCESSEURS · 30 s DE LECTURE SANS TOUCHER · 30 s EN TOUCHANT L’ÉCRAN · MONTÉE EN CHARGE (CHAQUE PALIER = 2 s TACTILE PUIS 2 s TACTILE COUPÉ) · ÉCRAN PAR ACCOUPS (2 s ALLUMÉ / 2 s COUPÉ, 20 s). TEST RAPIDE (~1 MIN) : SANS LES TROIS DERNIERS. LE MOTIF EN COURS EST JOUÉ : GARDEZ LE MÊME POUR COMPARER LES iPAD.')),
      K.line('ÉTAPE', etat),
      K.line('RÉSULTAT', res),
      K.line('RAPPORT', share, K.btn('COPIER LE RÉSUMÉ', async () => { if (!rapport) { toast('LANCEZ D’ABORD LES TESTS'); return; } try { await navigator.clipboard.writeText(resume(rapport)); toast('RÉSUMÉ COPIÉ'); } catch (e) { toast('ÉCHEC : ' + e.message); } }),
        K.btn('ENVOYER LE JOURNAL SEUL', async () => { try { const R = await rapportJournal(); toast(await partager(R)); } catch (e) { toast('ÉCHEC : ' + e.message); } }),
        h('span', { class: 'rnote' }, 'LE RAPPORT EST AUSSI ENREGISTRÉ TOUT SEUL DANS FICHIERS › SUR MON iPAD › TAMBOUR › TESTS')),
      K.line('SURVEILLANCE', seg(['OUI', 'NON'], surv() ? 0 : 1, (x) => { try { localStorage.setItem(SK, x === 0 ? 'oui' : 'non'); } catch (e) { /* rien */ } if (x === 0) { if (!sonde.start()) toast('SONDE : DÉMARREZ LE SON D’ABORD'); } else if (!busy) sonde.stop(); }), direct,
        h('span', { class: 'rnote' }, 'OUI = LA SONDE TOURNE EN PERMANENCE ET NOTE CHAQUE RETARD DANS LE JOURNAL, MÊME EN JOUANT NORMALEMENT (UN TOUT PETIT PEU DE CALCUL EN PLUS)')),
      K.line('SURCOUCHES UI', seg(['OUI', 'NON'], document.documentElement.classList.contains('sans-deco') ? 1 : 0, (x) => {
        const off = x === 1;
        document.documentElement.classList.toggle('sans-deco', off);
        try { localStorage.setItem('tambour5.sansdeco', off ? 'oui' : 'non'); } catch (e) { /* rien */ }
        note('app', 'surcouches UI ' + (off ? 'coupées' : 'remises'));
      }), h('span', { class: 'rnote' }, 'NON MASQUE LA VITRE, LA LUNETTE, LA VIGNETTE, LA FAÇADE PHOTO ET LES REFLETS : À COMPARER AVEC OUI POUR MESURER LEUR COÛT. LE CHOIX EST GARDÉ ET NOTÉ DANS LE RAPPORT.')),
      K.line('JOURNAL', K.btn('ACTUALISER', showJ), K.btn('VIDER', () => { J = []; saveJ(); note('app', 'journal vidé'); showJ(); })),
      jl
    ];
  }

  return { panel, note, sonde, get rapport() { return rapport; }, tests: { deroule, banc, processeurs, lecture, montee, appareil, resume } };
})();
