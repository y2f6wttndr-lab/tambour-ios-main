/* TAMBOUR·5 — interface : FREDONNE → MIDI (vue 7 du SAMPLER). Module à part, accueilli par le sampler.
 * En haut, toujours visibles : ● ENREGISTRER, ▶ ÉCOUTER, ↶ ↷ (prises et corrections), → MOTIF, .MID ; puis l'état et
 * le niveau du micro. Dessous, trois onglets :
 *   BRIEF   ce qu'on va chanter : rôle (MÉLODIE, BASSE, BATTERIE), piste et son de base (SON ▸), racine, gamme, octave, longueur
 *   NOTES   les notes proposées (douteuses en orange), à corriger brique par brique : toucher une note, puis une touche du
 *           clavier, ±1, ±12, TONIQUE (repli sur la note de la tonalité) ou SUPPRIMER ; en batterie, GC / CC / CH.
 *           La note choisie a une VÉLOCITÉ (0,1 à 1) ; TOUT la transposition de l'ensemble ; BOUCLE rejoue la prise ;
 *           FICHIER ▸ exporte en .mid ou enregistre/ouvre un .json (notes et brief, sans l'audio).
 *   MICRO   entrée (AUTO = le micro externe s'il y en a un : USB, Bluetooth par un adaptateur), gain, vumètre et TESTER ;
 *           en batterie, l'étalonnage : une prise de grosses caisses, une de caisses claires, une de charlestons,
 *           et FREDONNE apprend vos sons
 * Prise : décompte d'une mesure, puis le micro enregistre (courbe en direct). Une prise faible est remise à niveau avant
 * l'analyse ; une prise saturée est signalée (éloignez-vous ou baissez le gain). Pendant la prise au micro externe, iOS envoie
 * le son vers la sortie casque de cet appareil (il ne sait pas « micro externe + haut-parleur »).
 * Moteur : moteur/fredonne-midi.js (TB_FREDONNE). Commandes CTRL « fre:… » (MIDI learn, SMC). Licence : GPL-3.0 (voir CREDITS.md).
 */
const FREDONNE = (() => {
  'use strict';
  const FM = () => window.TB_FREDONNE;
  const NP = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
  const ROLES = [['melodie', 'MÉLODIE'], ['basse', 'BASSE'], ['batterie', 'BATTERIE']];
  const GAMMES = [['auto', 'AUTO'], ['maj', 'MAJEUR'], ['min', 'MINEUR'], ['pmaj', 'PENTA MAJ'], ['pmin', 'PENTA MIN'], ['blues', 'BLUES'], ['chrom', 'CHROMA']];
  // batterie : grosse caisse sur T1 (KICK), caisse claire sur T3 (SNARE), charleston sur T4 (HATS)
  const FRAPPES = [{ n: 'GC', l: 'GROSSE CAISSE', piste: 0 }, { n: 'CC', l: 'CAISSE CLAIRE', piste: 2 }, { n: 'CH', l: 'CHARLESTON', piste: 3 }];
  // son de base proposé par rôle (le premier que la piste sait jouer)
  const SON_BASE = { melodie: ['fm', 'voix', 'nappe'], basse: ['bassline', 'acid', 'fm'] };
  const PLAGE = { melodie: [80, 1100], basse: [60, 700] };
  const MESURES = [1, 2, 4], GAINS = [1, 2, 4, 8, 16], ONGLETS = [['brief', 'BRIEF'], ['notes', 'NOTES'], ['micro', 'MICRO']];
  const INTERNE = /ipad|iphone|built-in|intégr|internal|micro de l/i;

  const B = () => {
    if (!ST.fre || typeof ST.fre !== 'object') ST.fre = {};
    const b = ST.fre;
    if (!ROLES.some((r) => r[0] === b.role)) b.role = 'melodie';
    b.piste = Math.max(4, Math.min(7, b.piste == null ? 5 : b.piste | 0));
    if (!GAMMES.some((g) => g[0] === b.gamme)) b.gamme = 'auto';
    b.racine = b.racine == null ? -1 : Math.max(-1, Math.min(11, b.racine | 0));
    b.oct = Math.max(-2, Math.min(2, b.oct == null ? 0 : b.oct | 0));
    if (!MESURES.includes(b.mesures)) b.mesures = 2;
    if (!GAINS.includes(b.gain)) b.gain = 1;
    if (typeof b.entree !== 'string') b.entree = 'auto';
    if (!ONGLETS.some((o) => o[0] === b.onglet)) b.onglet = 'brief';
    b.boucle = b.boucle ? 1 : 0;
    return b;
  };
  const batterie = () => B().role === 'batterie';
  const NOMS = () => TB.tonal.NOTES;
  const nomN = (n) => NOMS()[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
  const spb = () => 60 / (TB.S.bpm || 120);
  const grille = () => spb() / 4;                            // une double croche
  const duree = () => B().mesures * 4 * spb();

  // ---------- résultat en cours (pas gardé entre deux lancements) ----------
  // tr : transposition globale appliquée depuis l'analyse (0 = hauteurs d'origine), pour pouvoir revenir en arrière
  const R = { audio: null, sr: 48000, notes: [], key: 0, scale: 'maj', sel: -1, rec: null, ecoute: null, courbe: [], niveau: 0, crete: 0, msg: '', alerte: '', tr: 0 };

  // ---------- ↶ ↷ : prises, analyses et corrections ----------
  const H = { pile: [], refaire: [] };
  const photo = () => ({ audio: R.audio, sr: R.sr, notes: R.notes.map((n) => Object.assign({}, n)), key: R.key, scale: R.scale, sel: R.sel, msg: R.msg, alerte: R.alerte, tr: R.tr });
  const poser = (s) => { Object.assign(R, s, { notes: s.notes.map((n) => Object.assign({}, n)) }); };
  function memo(s) { H.pile.push(s || photo()); if (H.pile.length > 40) H.pile.shift(); H.refaire.length = 0; }
  function annuler() { if (!H.pile.length) { UI.toast('RIEN À ANNULER DANS FREDONNE'); return; } stopEcoute(); H.refaire.push(photo()); poser(H.pile.pop()); }
  function retablir() { if (!H.refaire.length) { UI.toast('RIEN À RÉTABLIR DANS FREDONNE'); return; } stopEcoute(); H.pile.push(photo()); poser(H.refaire.pop()); }

  // ---------- brief ----------
  function sonDeBase(i, role) {
    if (role === 'batterie') return;
    const T = TB.types(i).map((t) => t.id), kv = TB.S.kit.v[i];
    const v = (SON_BASE[role] || []).find((x) => T.includes(x));
    if (v && kv.type !== v) { TB.setType(i, v); TB.save(); UI.kitRev++; CTRL.emit('state', 'kit'); UI.toast('T' + (i + 1) + ' ← ' + TB.NAMES[i] + ' (SON DE BASE · SON ▸ POUR CHANGER)'); }
  }
  function sonSuivant() {
    const b = B(); if (b.role === 'batterie') return;
    const i = b.piste, T = TB.types(i); if (!T.length) return;
    const k = T.findIndex((t) => t.id === TB.S.kit.v[i].type), v = T[(k + 1) % T.length];
    TB.setType(i, v.id); TB.save(); UI.kitRev++; CTRL.emit('state', 'kit'); UI.toast('T' + (i + 1) + ' ← ' + v.n.toUpperCase());
  }

  // ---------- micro : entrée choisie (le micro externe d'abord), gain, vumètre ----------
  const M = { st: null, src: null, gain: null, an: null, buf: null, label: '', externe: false, test: false, ouverture: null, entrees: [] };
  function session(rec) { try { if (navigator.audioSession && 'type' in navigator.audioSession) navigator.audioSession.type = rec ? 'play-and-record' : 'playback'; } catch (e) { /* rien */ } }
  async function entrees() {
    try { const L = await navigator.mediaDevices.enumerateDevices(); M.entrees = L.filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, label: d.label || 'ENTRÉE AUDIO' })); }
    catch (e) { M.entrees = []; }
    return M.entrees;
  }
  // AUTO : un micro externe (USB, adaptateur Bluetooth…) plutôt que celui de l'iPad
  async function choix() {
    const b = B(), L = await entrees();
    if (b.entree !== 'auto') return L.some((d) => d.id === b.entree) ? b.entree : '';
    const x = L.find((d) => d.label && d.label !== 'ENTRÉE AUDIO' && !INTERNE.test(d.label) && d.id !== 'default' && d.id !== 'communications');
    return x ? x.id : '';
  }
  const gum = (id) => navigator.mediaDevices.getUserMedia({ audio: Object.assign({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }, id ? { deviceId: { exact: id } } : {}) });
  async function ouvrirMicro() {
    if (M.st) return true;
    if (M.ouverture) return M.ouverture;
    M.ouverture = (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { UI.toast('MICRO INDISPONIBLE ICI'); return false; }
      await TB.init(); const c = TB.ctx; if (c.state !== 'running') await c.resume().catch(() => {});
      session(true);
      let id = await choix(), st = null;
      try { st = await gum(id); } catch (e) { if (id) try { st = await gum(''); } catch (e2) { /* rien */ } }
      if (!st) { session(false); UI.toast('MICRO REFUSÉ OU ABSENT'); return false; }
      // première ouverture : les noms des entrées n'apparaissent qu'après l'autorisation ; on refait le choix
      if (!id && B().entree === 'auto') { const id2 = await choix(); if (id2) { try { const s2 = await gum(id2); st.getTracks().forEach((x) => x.stop()); st = s2; id = id2; } catch (e) { /* on garde le premier */ } } }
      const tr = st.getAudioTracks()[0];
      M.label = String((tr && tr.label) || 'MICRO').toUpperCase(); M.externe = !INTERNE.test(M.label);
      // micro externe : le module natif garde l'entrée sur lui (sinon iOS repasse sur le micro de l'iPad avec le haut-parleur)
      try { const P = NP(); if (P && P.entreeExterne) P.entreeExterne({ on: M.externe }); } catch (e) { /* app sans module natif */ }
      M.src = c.createMediaStreamSource(st); M.gain = c.createGain(); M.gain.gain.value = B().gain;
      M.an = c.createAnalyser(); M.an.fftSize = 2048; M.buf = new Float32Array(M.an.fftSize);
      M.src.connect(M.gain); M.gain.connect(M.an); M.st = st;
      return true;
    })();
    try { return await M.ouverture; } finally { M.ouverture = null; }
  }
  function fermerMicro() {
    if (!M.st) return;
    try { M.src.disconnect(); M.gain.disconnect(); } catch (e) { /* déjà débranché */ }
    M.st.getTracks().forEach((x) => x.stop()); M.st = null; M.an = null; M.test = false; R.niveau = 0; R.crete = 0;
    try { const P = NP(); if (P && P.entreeExterne) P.entreeExterne({ on: false }); } catch (e) { /* rien */ }
    session(false);
  }
  async function tester() { if (M.test) { M.test = false; if (!R.rec) fermerMicro(); return; } if (await ouvrirMicro()) M.test = true; }
  function mesurer() {
    if (!M.an) return;
    M.an.getFloatTimeDomainData(M.buf);
    let s = 0, pk = 0; for (let i = 0; i < M.buf.length; i++) { const v = M.buf[i]; s += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); }
    R.niveau = Math.sqrt(s / M.buf.length); R.crete = Math.max(pk, R.crete * 0.92);
  }
  function entreeSuivante() {
    const b = B(), ids = ['auto'].concat(M.entrees.map((d) => d.id)), k = ids.indexOf(b.entree);
    b.entree = ids[(k + 1) % ids.length];
    const d = M.entrees.find((x) => x.id === b.entree);
    UI.toast('ENTRÉE : ' + (b.entree === 'auto' ? 'AUTO (MICRO EXTERNE D’ABORD)' : String((d && d.label) || 'ENTRÉE').toUpperCase()));
    if (M.st && !R.rec) { const t = M.test; fermerMicro(); if (t) tester(); }
  }
  function nomEntree() {
    const b = B(); if (M.st) return M.label + (M.externe ? ' · EXTERNE' : ' · IPAD');
    if (b.entree === 'auto') return 'AUTO (MICRO EXTERNE D’ABORD)';
    const d = M.entrees.find((x) => x.id === b.entree); return String((d && d.label) || 'ENTRÉE CHOISIE').toUpperCase();
  }

  // ---------- prise : décompte, enregistrement (worklet tb-rec du moteur), courbe en direct ----------
  function clic(c, t, fort) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = fort ? 1500 : 1000; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.06);
  }
  async function enregistrer() {
    if (R.rec) { arreter(); return; }
    if (!FM()) { UI.toast('MOTEUR FREDONNE ABSENT'); return; }
    stopEcoute();
    if (!(await ouvrirMicro())) return;
    const c = TB.ctx;
    let nd;
    try { nd = new AudioWorkletNode(c, 'tb-rec', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit' }); }
    catch (e) { if (!M.test) fermerMicro(); UI.toast('ENREGISTREUR INDISPONIBLE : LANCEZ LE SON D’ABORD'); return; }
    const z = c.createGain(); z.gain.value = 0;
    M.gain.connect(nd); nd.connect(z); z.connect(c.destination);
    const debut = c.currentTime + 0.15, t0 = debut + 4 * spb(), sec = Math.min(30, duree());
    for (let k = 0; k < 4; k++) clic(c, debut + k * spb(), k === 0);
    R.rec = { nd, z, t0, sec, avant: photo() }; R.courbe = []; R.crete = 0; R.msg = 'DÉCOMPTE…'; R.alerte = '';   // ↶ revient à l'état d'avant la prise
    B().onglet = 'notes';
    nd.port.onmessage = (e) => { if (e.data && e.data.y === 'done') fin(e.data.L, c.sampleRate); };
    nd.port.postMessage({ y: 'go', t0, n: Math.round(sec * c.sampleRate) });
  }
  function arreter() { if (R.rec) R.rec.nd.port.postMessage({ y: 'end' }); }
  function fin(L, sr) {
    const r = R.rec; R.rec = null;
    if (r) { try { if (M.gain) M.gain.disconnect(r.nd); r.nd.disconnect(); r.z.disconnect(); } catch (e) { /* déjà débranché */ } }
    if (!M.test) fermerMicro();
    if (!L || L.length < sr * 0.2) { R.msg = 'PRISE TROP COURTE'; return; }
    const nv = FM().niveau(L);
    memo(r && r.avant);
    R.audio = FM().normaliser(L); R.sr = sr;
    R.alerte = nv.sature > 0.002 ? 'SATURE : ÉLOIGNEZ-VOUS DU MICRO OU BAISSEZ LE GAIN (ONGLET MICRO)' : nv.crete < 0.05 ? 'PRISE FAIBLE (REMISE À NIVEAU) : MONTEZ LE GAIN OU RAPPROCHEZ-VOUS' : '';
    analyser();
  }
  function enDirect() {
    const r = R.rec, c = TB.ctx; if (!r || !c || !M.buf) return;
    const t = c.currentTime - r.t0;
    if (t < 0) { R.msg = 'DÉCOMPTE · ' + Math.max(1, 4 - Math.floor((t + 4 * spb()) / spb())); return; }
    R.msg = 'ENREGISTREMENT · ' + t.toFixed(1) + ' / ' + r.sec.toFixed(1) + ' S';
    if (batterie() || R.niveau < 0.003) { R.courbe.push({ t, m: null }); return; }
    // hauteur en direct : le bloc du vumètre ramené vers 12 kHz, puis YIN (le niveau ne compte pas pour YIN)
    const fm = FM(), f = Math.max(1, Math.round(c.sampleRate / 12000)), y = fm.decimate(M.buf, f), srd = c.sampleRate / f, W = Math.round(srd * 0.025);
    const P = PLAGE[B().role] || PLAGE.melodie, p = y.length > W + srd / P[0] + 4 ? fm.yin(y, 0, W, srd, P[0], P[1]) : null;
    R.courbe.push({ t, m: p ? fm.f2m(p[0]) : null });
  }

  // ---------- analyse ----------
  function analyser() {
    const fm = FM(), b = B(); if (!fm || !R.audio) return;
    if (b.role === 'batterie') {
      R.notes = fm.drums(R.audio, R.sr, { grid: grille(), etalon: b.etalon }).filter((n) => n.t < duree());
      R.msg = R.notes.length + ' COUPS · ' + R.notes.filter((n) => n.doute).length + ' À VÉRIFIER' + (b.etalon ? ' · SONS APPRIS' : ' · SANS ÉTALONNAGE');
    } else {
      const P = PLAGE[b.role];
      const r = fm.transcribe(R.audio, R.sr, { lo: P[0], hi: P[1], key: b.racine < 0 ? null : b.racine, scale: b.gamme === 'auto' ? null : b.gamme, oct: b.oct, grid: grille() });
      R.notes = r.notes.filter((n) => n.t < duree()); R.key = r.key; R.scale = r.scale;
      R.msg = R.notes.length + ' NOTES · ' + NOMS()[r.key] + ' ' + (GAMMES.find((g) => g[0] === r.scale) || ['', r.scale])[1] + (b.racine < 0 || b.gamme === 'auto' ? ' (TROUVÉE)' : '') + ' · ' + R.notes.filter((n) => n.doute).length + ' À VÉRIFIER';
    }
    R.sel = R.notes.findIndex((n) => n.doute); R.tr = 0;   // nouvelle analyse : les hauteurs repartent de zéro
  }
  function reanalyser() { if (R.audio) { memo(); analyser(); } }

  // ---------- étalonnage du beatbox : la dernière prise ne contient qu'un seul son ----------
  function etalonner(k) {
    if (!R.audio) { UI.toast('FAITES D’ABORD UNE PRISE AVEC UN SEUL SON (' + FRAPPES[k].l + ')'); return; }
    const b = B(), r = FM().etalonner(R.audio, R.sr, k, b.etalon);
    if (!r.coups) { UI.toast('AUCUN COUP ENTENDU DANS LA PRISE'); return; }
    b.etalon = r.etalon; CTRL.saveSoon();
    UI.toast(r.coups + ' COUPS APPRIS : ' + FRAPPES[k].l + ' (' + r.etalon.n[k] + ' EN TOUT)');
    if (batterie()) reanalyser();
  }
  function oublierEtalon() { const b = B(); if (!b.etalon) { UI.toast('AUCUN SON APPRIS'); return; } delete b.etalon; CTRL.saveSoon(); UI.toast('SONS APPRIS OUBLIÉS'); if (batterie()) reanalyser(); }

  // ---------- correction, brique par brique ----------
  // vélocité d'une note : 0,85 par défaut (1 en batterie) ; elle part dans la pré-écoute, le motif et le fichier .mid
  const velOf = (n) => (n && n.v != null ? n.v : batterie() ? 1 : 0.85);
  function velocite(d) {
    const n = R.notes[R.sel]; if (!n) { UI.toast('TOUCHEZ D’ABORD UNE NOTE'); return; }
    memo(); n.v = Math.max(0.1, Math.min(1, Math.round((velOf(n) + d) * 100) / 100)); jouerUne(n);
  }
  // transposition de toutes les notes ; 0 = revenir aux hauteurs d'origine
  function transposer(d) {
    if (!R.notes.length) { UI.toast('RIEN À TRANSPOSER : ENREGISTREZ D’ABORD'); return; }
    if (batterie()) { UI.toast('BATTERIE : LES FRAPPES NE SE TRANSPOSENT PAS'); return; }
    if (!d && !R.tr) { UI.toast('PAS DE TRANSPOSITION EN COURS'); return; }
    memo();
    const k = d || -R.tr;
    for (const n of R.notes) n.p = Math.max(0, Math.min(127, n.p + k));
    R.tr += k;
    R.msg = 'TRANSPOSÉ ' + (R.tr > 0 ? '+' : '') + R.tr + ' DEMI-TON' + (Math.abs(R.tr) > 1 ? 'S' : '') + (R.tr ? '' : ' · HAUTEURS D’ORIGINE');
    jouerUne(R.notes[R.sel >= 0 ? R.sel : 0]);
  }
  function corriger(a) {
    const n = R.notes[R.sel]; if (!n) { UI.toast('TOUCHEZ D’ABORD UNE NOTE'); return; }
    memo();
    if (a === 'suppr') { R.notes.splice(R.sel, 1); R.sel = Math.min(R.sel, R.notes.length - 1); return; }
    if (batterie()) return;
    if (a === 'tonique') { const k = R.key; let best = n.p, bd = 99; for (let m = n.p - 6; m <= n.p + 6; m++) if (((m - k) % 12 + 12) % 12 === 0 && Math.abs(m - n.p) < bd) { bd = Math.abs(m - n.p); best = m; } n.p = best; }
    else n.p = Math.max(0, Math.min(127, n.p + (+a || 0)));
    n.doute = false; jouerUne(n);
  }
  function frappe(k) { const n = R.notes[R.sel]; if (!n || !batterie()) return; memo(); n.cls = k; n.p = [36, 38, 42][k]; n.doute = false; jouerUne(n); }
  function note(p) { const n = R.notes[R.sel]; if (!n || batterie() || n.p === p) return; memo(); n.p = p; n.doute = false; }
  function choisir(d) {
    if (!R.notes.length) return;
    if (d === 'doute') { const k = R.notes.findIndex((n, j) => j > R.sel && n.doute); R.sel = k >= 0 ? k : R.notes.findIndex((n) => n.doute); if (R.sel < 0) UI.toast('PLUS DE NOTE DOUTEUSE'); return; }
    R.sel = ((R.sel < 0 ? 0 : R.sel + (+d || 0)) % R.notes.length + R.notes.length) % R.notes.length; jouerUne(R.notes[R.sel]);
  }
  function jouerUne(n) {
    const c = TB.ctx; if (!c || !n) return; const t = c.currentTime + 0.02;
    if (batterie()) { TB.hit(FRAPPES[n.cls].piste, velOf(n), 0, t); return; }
    const i = B().piste; TB.noteOn(i, n.p, velOf(n), t); TB.noteOff(i, n.p, t + Math.min(0.6, Math.max(0.15, n.d)));
  }

  // ---------- pré-écoute : notes programmées sur l'horloge audio, 150 ms à l'avance (comme le séquenceur) ----------
  function pistesJouees() { return batterie() ? FRAPPES.map((f) => f.piste) : [B().piste]; }
  function ecouter() {
    if (R.ecoute) { stopEcoute(); return; }
    const c = TB.ctx; if (!c || !R.notes.length) { UI.toast('RIEN À ÉCOUTER : ENREGISTREZ D’ABORD'); return; }
    const garde = pistesJouees(), muets = [];
    if (TB.playing) for (let j = 0; j < 8; j++) if (!garde.includes(j)) { const T = TB.S.pat.t[j]; muets.push([j, T.mute]); T.mute = 1; }
    R.ecoute = { t0: c.currentTime + 0.12, k: 0, muets, liste: R.notes.slice().sort((a, b) => a.t - b.t), fin: c.currentTime + 0.12 + duree(), loop: !!B().boucle };
  }
  function programmer() {
    const e = R.ecoute, c = TB.ctx; if (!e || !c) return;
    while (e.k < e.liste.length && e.t0 + e.liste[e.k].t < c.currentTime + 0.15) {
      const n = e.liste[e.k++], t = e.t0 + n.t, v = velOf(n) * (n.doute ? 0.8 : 1);
      if (batterie()) TB.hit(FRAPPES[n.cls].piste, v, 0, t);
      else { const i = B().piste; TB.noteOn(i, n.p, v, t); TB.noteOff(i, n.p, t + n.d * 0.95); }
    }
    // [BOUCLE] la prise se rejoue tant qu'on ne l'arrête pas (le tour suivant est programmé à l'avance, comme la lecture)
    if (c.currentTime > e.fin + 0.3) {
      if (e.loop) { e.t0 += duree(); e.fin += duree(); e.k = 0; }
      else stopEcoute();
    }
  }
  function stopEcoute() {
    const e = R.ecoute; if (!e) return; R.ecoute = null;
    for (const [j, m] of e.muets) TB.S.pat.t[j].mute = m;
    if (!batterie() && TB.ctx) { const i = B().piste; for (const n of e.liste) TB.noteOff(i, n.p); }
  }

  // ---------- vers le motif de la piste, et fichier .mid ----------
  function versMotif() {
    if (!R.notes.length) { UI.toast('RIEN À ÉCRIRE : ENREGISTREZ D’ABORD'); return; }
    const b = B(), bpm = TB.S.bpm || 120;
    const ecrire = (i, liste, nt) => {
      const T = TB.S.pat.t[i], dur = 60 / bpm / 4 * CTRL.DIVS[T.div] / CTRL.MULS[T.mul];
      let perdus = 0; for (const st of T.s) st.on = 0;
      for (const n of liste) {
        const k = Math.round(n.t / dur); if (k >= T.s.length) { perdus++; continue; }
        Object.assign(T.s[k], { on: 1, acc: velOf(n) >= 0.85 ? 1 : 0, rat: 1, pr: 0, odds: 0, nt: nt(n), gt: Math.max(0.25, Math.round(n.d / dur * 4) / 4) });
      }
      T.len = Math.max(1, Math.min(T.s.length, Math.round(duree() / dur)));
      CTRL.emit('pattern', i); return perdus;
    };
    let perdus = 0;
    if (b.role === 'batterie') FRAPPES.forEach((f, k) => { perdus += ecrire(f.piste, R.notes.filter((n) => n.cls === k), () => 0); });
    else { const i = b.piste, kv = TB.S.kit.v[i]; perdus = ecrire(i, R.notes, (n) => n.p - kv.root - TB.transpose.get()); }
    TB.commit(); TB.save();
    UI.toast(R.notes.length - perdus + ' NOTES SUR ' + (b.role === 'batterie' ? 'T1, T3 ET T4' : 'LE MOTIF DE T' + (b.piste + 1)) + (perdus ? ' · ' + perdus + ' AU-DELÀ DE 64 PAS' : '') + ' · ↶ DU HAUT POUR ANNULER');
  }
  function b64(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  async function exporterMid() {
    if (!R.notes.length) { UI.toast('RIEN À EXPORTER : ENREGISTREZ D’ABORD'); return; }
    const b = B(), d = new Date(), z = (x) => String(x).padStart(2, '0');
    const nom = 'FREDONNE-' + b.role.toUpperCase() + '-' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + '.mid';
    const bytes = FM().encodeMidi(R.notes.map((n) => ({ t: n.t, d: n.d, p: n.p, v: velOf(n) })), TB.S.bpm || 120);
    const FS = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
    if (FS) {
      try { await FS.writeFile({ path: 'TAMBOUR/MIDI/' + nom, data: b64(bytes), directory: 'DOCUMENTS', recursive: true }); UI.toast('ENREGISTRÉ : TAMBOUR/MIDI/' + nom); }
      catch (e) { UI.toast('FICHIER IMPOSSIBLE : ' + String(e.message || e).toUpperCase()); }
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' })); a.download = nom;
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  // ---------- fichier .json : les notes et le brief, sans l'audio (léger, relisible ailleurs) ----------
  const FJ = { input: null };
  function jsonTxt() {
    const b = B();
    return JSON.stringify({
      format: 'tambour5-fredonne', version: 1, date: new Date().toISOString(), bpm: TB.S.bpm || 120,
      brief: { role: b.role, piste: b.piste, racine: b.racine, gamme: b.gamme, oct: b.oct, mesures: b.mesures },
      key: R.key, scale: R.scale,
      notes: R.notes.map((n) => Object.assign({ t: +n.t.toFixed(4), d: +n.d.toFixed(4), p: n.p },
        n.cls != null ? { cls: n.cls } : {}, n.v != null ? { v: n.v } : {}, n.doute ? { doute: 1 } : {}))
    }, null, 1);
  }
  async function exporterJson() {
    if (!R.notes.length) { UI.toast('RIEN À ENREGISTRER : ENREGISTREZ D’ABORD'); return; }
    const b = B(), d = new Date(), z = (x) => String(x).padStart(2, '0');
    const nom = 'FREDONNE-' + b.role.toUpperCase() + '-' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + '.json';
    const txt = jsonTxt();
    const FS = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
    if (FS) {
      try { await FS.writeFile({ path: 'TAMBOUR/FREDONNE/' + nom, data: b64(new TextEncoder().encode(txt)), directory: 'DOCUMENTS', recursive: true }); UI.toast('ENREGISTRÉ : TAMBOUR/FREDONNE/' + nom); }
      catch (e) { UI.toast('FICHIER IMPOSSIBLE : ' + String(e.message || e).toUpperCase()); }
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = nom;
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function importerJson(txt) {
    let j;
    try { j = JSON.parse(txt); } catch (e) { UI.toast('FICHIER .JSON ILLISIBLE'); return; }
    if (!j || j.format !== 'tambour5-fredonne' || !Array.isArray(j.notes)) { UI.toast('CE FICHIER N’EST PAS UN FREDONNE .JSON'); return; }
    stopEcoute(); memo();
    const b = B(), br = j.brief && typeof j.brief === 'object' ? j.brief : {};
    if (ROLES.some((r) => r[0] === br.role)) b.role = br.role;
    if (br.piste != null) b.piste = Math.max(4, Math.min(7, +br.piste | 0));
    if (br.racine != null) b.racine = Math.max(-1, Math.min(11, +br.racine | 0));
    if (GAMMES.some((g) => g[0] === br.gamme)) b.gamme = br.gamme;
    if (br.oct != null) b.oct = Math.max(-2, Math.min(2, +br.oct | 0));
    if (MESURES.includes(+br.mesures)) b.mesures = +br.mesures;
    R.key = Math.max(0, Math.min(11, +j.key | 0)); R.scale = GAMMES.some((g) => g[0] === j.scale) ? j.scale : 'maj';
    R.notes = j.notes.map((n) => {
      const o = { t: Math.max(0, +n.t || 0), d: Math.max(0.05, +n.d || 0.1), p: Math.max(0, Math.min(127, Math.round(+n.p || 0))) };
      if (n.cls != null) o.cls = Math.max(0, Math.min(2, +n.cls | 0));
      if (n.v != null) o.v = Math.max(0.1, Math.min(1, +n.v));
      if (n.doute) o.doute = 1;
      return o;
    });
    R.sel = R.notes.length ? 0 : -1; R.tr = 0; R.audio = null; R.courbe = []; R.alerte = '';
    R.msg = 'IMPORTÉ · ' + R.notes.length + ' NOTES · ' + NOMS()[R.key] + ' ' + (GAMMES.find((g) => g[0] === R.scale) || ['', R.scale])[1];
  }
  // un seul bouton FICHIER pour .mid et .json : la rangée du haut reste sur une ligne (le piano-roll garde sa hauteur)
  function menuFichier(anchor) {
    UI.pop(anchor, (p) => {
      const { h } = UI;
      p.append(h('div', { class: 'pop-t' }, 'FREDONNE · FICHIER'));
      p.append(h('div', { class: 'pop-s' }, 'LE .MID POUR UN AUTRE LOGICIEL ; LE .JSON GARDE LES NOTES ET LE BRIEF, SANS L’AUDIO.'));
      p.append(UI.pbtn('EXPORTER EN .MID', () => { UI.closePop(); CTRL.fire('fre:mid'); }));
      p.append(UI.pbtn('ENREGISTRER EN .JSON', () => { UI.closePop(); exporterJson(); }));
      p.append(UI.pbtn('OUVRIR UN FICHIER .JSON', () => { UI.closePop(); if (FJ.input) FJ.input.click(); else UI.toast('IMPORT IMPOSSIBLE ICI'); }));
    });
  }
  // transposition de toutes les notes : un seul bouton dans la rangée, les valeurs dans la bulle (la rangée reste sur une ligne)
  function menuTranspo(anchor) {
    UI.pop(anchor, (p) => {
      const { h } = UI;
      p.append(h('div', { class: 'pop-t' }, 'TRANSPOSER TOUTES LES NOTES'));
      p.append(h('div', { class: 'pop-s' }, R.tr ? 'TRANSPOSÉ DE ' + (R.tr > 0 ? '+' : '') + R.tr + ' DEMI-TONS' : 'HAUTEURS D’ORIGINE'));
      p.append(h('div', { class: 'pop-row' },
        UI.pbtn('−12', () => { UI.closePop(); CTRL.fire('fre:transp:-12'); }), UI.pbtn('−1', () => { UI.closePop(); CTRL.fire('fre:transp:-1'); }),
        UI.pbtn('+1', () => { UI.closePop(); CTRL.fire('fre:transp:+1'); }), UI.pbtn('+12', () => { UI.closePop(); CTRL.fire('fre:transp:+12'); })));
      p.append(UI.pbtn('REVENIR AUX HAUTEURS D’ORIGINE', () => { UI.closePop(); CTRL.fire('fre:transp:0'); }));
    });
  }

  // ---------- commandes CTRL « fre:… » ----------
  CTRL.ext('fre', {
    fire(r, on) {
      if (on === false) return;
      const n = r.arg, a = r.arg2, b = B();
      if (n === 'rec') enregistrer();
      else if (n === 'ecoute') ecouter();
      else if (n === 'annuler') annuler();
      else if (n === 'retablir') retablir();
      else if (n === 'motif') versMotif();
      else if (n === 'mid') exporterMid();
      else if (n === 'onglet') { if (ONGLETS.some((o) => o[0] === a)) b.onglet = a; }
      else if (n === 'role') { if (ROLES.some((x) => x[0] === a) && a !== b.role) { stopEcoute(); b.role = a; sonDeBase(b.piste, a); reanalyser(); } }
      else if (n === 'piste') { stopEcoute(); b.piste = Math.max(4, Math.min(7, +a | 0)); sonDeBase(b.piste, b.role); }
      else if (n === 'son') sonSuivant();
      else if (n === 'racine') { b.racine = a === 'auto' ? -1 : (((b.racine < 0 ? (R.key | 0) : b.racine) + (+a || 0)) % 12 + 12) % 12; if (!batterie()) reanalyser(); }
      else if (n === 'gamme') { if (GAMMES.some((x) => x[0] === a)) { b.gamme = a; if (!batterie()) reanalyser(); } }
      else if (n === 'oct') { b.oct = Math.max(-2, Math.min(2, b.oct + (+a || 0))); if (!batterie()) reanalyser(); }
      else if (n === 'mesures') { if (MESURES.includes(+a)) b.mesures = +a; }
      else if (n === 'gain') { const g = +a; if (GAINS.includes(g)) { b.gain = g; if (M.gain) M.gain.gain.value = g; } }
      else if (n === 'entree') entreeSuivante();
      else if (n === 'tester') tester();
      else if (n === 'etalon') { if (a === 'oubli') oublierEtalon(); else etalonner(Math.max(0, Math.min(2, +a | 0))); }
      else if (n === 'sel') choisir(a);
      else if (n === 'note') corriger(a);
      else if (n === 'frappe') frappe(Math.max(0, Math.min(2, +a | 0)));
      else if (n === 'vel') velocite(a === '+1' ? 0.1 : -0.1);
      else if (n === 'transp') transposer(+a || 0);
      else if (n === 'boucle') { b.boucle = b.boucle ? 0 : 1; if (R.ecoute) R.ecoute.loop = !!b.boucle; UI.toast('BOUCLE ' + (b.boucle ? 'OUI' : 'NON')); }
      else if (n === 'json') { if (a === 'open') { if (FJ.input) FJ.input.click(); else UI.toast('IMPORT IMPOSSIBLE ICI'); } else exporterJson(); }
    },
    label(r) {
      const n = r.arg, a = r.arg2;
      const L = { rec: 'ENREGISTRER / ARRÊTER', ecoute: 'ÉCOUTER', annuler: 'ANNULER', retablir: 'RÉTABLIR', motif: 'VERS LE MOTIF', mid: 'FICHIER .MID', son: 'SON SUIVANT DE LA PISTE', entree: 'ENTRÉE SUIVANTE', tester: 'TESTER LE MICRO' };
      if (L[n]) return 'FREDONNE · ' + L[n];
      if (n === 'onglet') return 'FREDONNE · ' + ((ONGLETS.find((x) => x[0] === a) || [0, a])[1]);
      if (n === 'role') return 'FREDONNE · RÔLE ' + ((ROLES.find((x) => x[0] === a) || [0, a])[1]);
      if (n === 'piste') return 'FREDONNE · PISTE T' + ((+a | 0) + 1);
      if (n === 'racine') return 'FREDONNE · RACINE ' + (a === 'auto' ? 'AUTO' : a === '+1' ? '+1' : '−1');
      if (n === 'gamme') return 'FREDONNE · GAMME ' + ((GAMMES.find((x) => x[0] === a) || [0, a])[1]);
      if (n === 'oct') return 'FREDONNE · OCTAVE ' + (+a > 0 ? '+' : '−');
      if (n === 'mesures') return 'FREDONNE · ' + a + ' MESURE(S)';
      if (n === 'gain') return 'FREDONNE · GAIN ×' + a;
      if (n === 'etalon') return 'FREDONNE · ' + (a === 'oubli' ? 'OUBLIER LES SONS APPRIS' : 'PRISE = ' + (FRAPPES[+a | 0] || FRAPPES[0]).l);
      if (n === 'sel') return 'FREDONNE · ' + (a === 'doute' ? 'NOTE DOUTEUSE SUIVANTE' : +a > 0 ? 'NOTE SUIVANTE' : 'NOTE PRÉCÉDENTE');
      if (n === 'note') return 'FREDONNE · NOTE ' + ({ tonique: 'TONIQUE', suppr: 'SUPPRIMER' }[a] || a);
      if (n === 'frappe') return 'FREDONNE · ' + (FRAPPES[+a | 0] || FRAPPES[0]).l;
      if (n === 'vel') return 'FREDONNE · VÉLOCITÉ ' + (a === '+1' ? '+' : '−');
      if (n === 'transp') return 'FREDONNE · TRANSPOSER ' + (a == null || a === '0' ? '(ORIGINE)' : a);
      if (n === 'boucle') return 'FREDONNE · BOUCLE';
      if (n === 'json') return 'FREDONNE · FICHIER .JSON';
      if (n === 'fichier') return 'FREDONNE · FICHIER .MID / .JSON';
      return 'FREDONNE';
    }
  });

  // ---------- dessin : forme d'onde, grille, notes (douteuses en orange), courbe en direct ----------
  function couleurs(el) { const s = getComputedStyle(el), v = (k, d) => (s.getPropertyValue(k) || '').trim() || d;
    return { fond: v('--tb-wave-bg', '#111'), ligne: v('--tb-line', '#444'), faint: v('--tb-faint', '#333'), ink: v('--tb-ink', '#eee'), ok: v('--tb-vert', '#7c6'), doute: v('--tb-orange', '#e84'), sel: v('--tb-jaune', '#ee4'), courbe: v('--tb-magenta', '#e4c'), onde: v('--tb-wave-off', '#555') }; }
  function dessiner(cv, C) {
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(10, Math.round(r.width * dpr)), H = Math.max(10, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'); if (!g) return;
    const D = duree(), X = (t) => t / D * W;
    g.fillStyle = C.fond; g.fillRect(0, 0, W, H);
    for (let k = 0; k <= B().mesures * 4; k++) { g.fillStyle = k % 4 ? C.faint : C.ligne; g.fillRect(Math.round(X(k * spb())), 0, k % 4 ? 1 : 2, H); }
    if (R.audio) {
      g.fillStyle = C.onde; const n = R.audio.length, per = Math.max(1, Math.floor(R.sr * D / W));
      for (let x = 0; x < W; x++) { const a = x * per; if (a >= n) break; let m = 0; for (let j = a; j < Math.min(n, a + per); j += 4) m = Math.max(m, Math.abs(R.audio[j])); const h = Math.min(1, m) * H * 0.45; g.fillRect(x, H / 2 - h, 1, 2 * h); }
    }
    const bat = batterie(), N = R.notes;
    let lo = 48, hi = 72;
    if (!bat && N.length) { lo = Math.min(...N.map((n) => n.p)) - 3; hi = Math.max(...N.map((n) => n.p)) + 3; }
    const Y = (p) => H - (p - lo + 0.5) / (hi - lo + 1) * H, rh = Math.max(8 * dpr, H / (hi - lo + 1));
    g.font = '700 ' + Math.round(14 * dpr) + 'px ' + (getComputedStyle(cv).fontFamily || 'monospace');
    N.forEach((n, j) => {
      const x = X(n.t), w = Math.max(5 * dpr, X(n.d) - 2), y = bat ? (2 - n.cls + 0.5) / 3 * H - rh / 2 : Y(n.p) - rh / 2;
      g.fillStyle = n.doute ? C.doute : C.ok; g.fillRect(x, y, w, rh);
      if (j === R.sel) { g.strokeStyle = C.sel; g.lineWidth = 3 * dpr; g.strokeRect(x - 2 * dpr, y - 2 * dpr, w + 4 * dpr, rh + 4 * dpr); }
      g.fillStyle = C.ink; g.fillText(bat ? FRAPPES[n.cls].n : nomN(n.p), x + 2 * dpr, Math.max(14 * dpr, y - 4 * dpr));
    });
    if (bat) { g.fillStyle = C.ink; FRAPPES.forEach((f, k) => g.fillText(f.n, 4 * dpr, (2 - k + 0.5) / 3 * H + 5 * dpr)); }
    if (R.rec && R.courbe.length) {
      const pts = R.courbe.filter((q) => q.m != null), cl = pts.length ? Math.min(...pts.map((q) => q.m)) - 3 : 48, ch = pts.length ? Math.max(...pts.map((q) => q.m)) + 3 : 72;
      g.strokeStyle = C.courbe; g.lineWidth = 3 * dpr; g.beginPath(); let up = true;
      for (const q of R.courbe) { if (q.m == null) { up = true; continue; } const x = X(q.t), y = H - (q.m - cl) / Math.max(1, ch - cl) * H; if (up) g.moveTo(x, y); else g.lineTo(x, y); up = false; }
      g.stroke();
    }
    const c = TB.ctx, cur = R.rec && c ? c.currentTime - R.rec.t0 : R.ecoute && c ? c.currentTime - R.ecoute.t0 : null;
    if (cur != null && cur >= 0) { g.fillStyle = C.sel; g.fillRect(Math.round(X(cur)), 0, 2 * dpr, H); }
    if (!R.audio && !R.rec) { g.fillStyle = C.ink; g.font = Math.round(16 * dpr) + 'px ' + (getComputedStyle(cv).fontFamily || 'monospace'); g.fillText('● ENREGISTRER : DÉCOMPTE D’UNE MESURE, PUIS CHANTEZ', 12 * dpr, H / 2); }
  }

  // ---------- la vue ----------
  function vue() {
    const { h } = UI;
    const lab = (t) => h('span', { class: 'fre-lab' }, t);
    const ligne = (...k) => h('div', { class: 'fre-l' }, ...k);
    // haut : actions, état, vumètre, onglets
    const actions = KIT.boutons([
      { n: '● ENREGISTRER', id: 'fre:rec', tap: () => CTRL.fire('fre:rec'), on: () => !!R.rec },
      { n: '▶ ÉCOUTER', id: 'fre:ecoute', tap: () => CTRL.fire('fre:ecoute'), on: () => !!R.ecoute },
      { n: '↶', aria: 'ANNULER (FREDONNE)', id: 'fre:annuler', tap: () => CTRL.fire('fre:annuler') },
      { n: '↷', aria: 'RÉTABLIR (FREDONNE)', id: 'fre:retablir', tap: () => CTRL.fire('fre:retablir') },
      { n: '→ MOTIF', aria: 'VERS LE MOTIF DE LA PISTE', id: 'fre:motif', tap: () => CTRL.fire('fre:motif') },
      { n: 'FICHIER ▸', aria: 'FICHIER .MID OU .JSON', id: 'fre:fichier', tap: (b) => menuFichier(b) }], { cls: 'fre-actions' });
    const etat = h('div', { class: 'fre-etat' }), alerte = h('div', { class: 'fre-alerte' });
    const vuIn = h('div', { class: 'fre-vu-in' }), vu = h('div', { class: 'fre-vu' }, vuIn);
    const onglets = KIT.puces(ONGLETS.map(([v, n]) => ({ n, v, id: 'fre:onglet:' + v })), () => B().onglet, (v) => CTRL.fire('fre:onglet:' + v), { cls: 'fre-onglets' });
    // BRIEF
    const roles = KIT.puces(ROLES.map(([v, n]) => ({ n, v, id: 'fre:role:' + v })), () => B().role, (v) => CTRL.fire('fre:role:' + v));
    const pistes = KIT.puces([4, 5, 6, 7].map((i) => ({ n: 'T' + (i + 1), v: i, id: 'fre:piste:' + i })), () => B().piste, (v) => CTRL.fire('fre:piste:' + v));
    const sonT = h('span', { class: 'fre-val' });
    const son = KIT.boutons([{ n: 'SON ▸', id: 'fre:son', tap: () => CTRL.fire('fre:son') }]);
    const racT = h('span', { class: 'fre-val' });
    const racine = KIT.boutons([{ n: '◀', id: 'fre:racine:-1', tap: () => CTRL.fire('fre:racine:-1') }, { n: '▶', id: 'fre:racine:+1', tap: () => CTRL.fire('fre:racine:+1') },
      { n: 'AUTO', id: 'fre:racine:auto', tap: () => CTRL.fire('fre:racine:auto'), on: () => B().racine < 0 }]);
    const gammes = KIT.puces(GAMMES.map(([v, n]) => ({ n, v, id: 'fre:gamme:' + v })), () => B().gamme, (v) => CTRL.fire('fre:gamme:' + v));
    const octT = h('span', { class: 'fre-val' });
    const oct = KIT.boutons([{ n: '−', aria: 'OCTAVE −', id: 'fre:oct:-1', tap: () => CTRL.fire('fre:oct:-1') }, { n: '+', aria: 'OCTAVE +', id: 'fre:oct:+1', tap: () => CTRL.fire('fre:oct:+1') }]);
    const mesures = KIT.puces(MESURES.map((m) => ({ n: String(m), v: m, id: 'fre:mesures:' + m })), () => B().mesures, (v) => CTRL.fire('fre:mesures:' + v));
    const bMel = [ligne(lab('PISTE'), pistes.el, sonT, son.el), ligne(lab('RACINE'), racT, racine.el, lab('OCTAVE'), octT, oct.el), ligne(lab('GAMME'), gammes.el)];
    const bBat = [ligne(lab('PISTES'), h('span', { class: 'fre-val fre-large' }, 'GROSSE CAISSE T1 · CAISSE CLAIRE T3 · CHARLESTON T4'))];
    const pBrief = h('div', { class: 'fre-p' }, ligne(lab('RÔLE'), roles.el), ...bMel, ...bBat, ligne(lab('MESURES'), mesures.el));
    // NOTES
    const cv = h('canvas', { class: 'fre-cv' });
    const corr = KIT.boutons([
      { n: '◀', id: 'fre:sel:-1', tap: () => CTRL.fire('fre:sel:-1') }, { n: '▶', id: 'fre:sel:+1', tap: () => CTRL.fire('fre:sel:+1') },
      { n: 'DOUTE ▸', aria: 'NOTE DOUTEUSE SUIVANTE', id: 'fre:sel:doute', tap: () => CTRL.fire('fre:sel:doute') },
      { n: '−1', id: 'fre:note:-1', tap: () => CTRL.fire('fre:note:-1') }, { n: '+1', id: 'fre:note:+1', tap: () => CTRL.fire('fre:note:+1') },
      { n: '−12', id: 'fre:note:-12', tap: () => CTRL.fire('fre:note:-12') }, { n: '+12', id: 'fre:note:+12', tap: () => CTRL.fire('fre:note:+12') },
      { n: 'TONIQUE', id: 'fre:note:tonique', tap: () => CTRL.fire('fre:note:tonique') }, { n: 'SUPPR.', aria: 'SUPPRIMER LA NOTE', id: 'fre:note:suppr', tap: () => CTRL.fire('fre:note:suppr') }], { cls: 'fre-corr' });
    const frappes = KIT.boutons([
      { n: '◀', id: 'fre:sel:-1', tap: () => CTRL.fire('fre:sel:-1') }, { n: '▶', id: 'fre:sel:+1', tap: () => CTRL.fire('fre:sel:+1') },
      { n: 'DOUTE ▸', aria: 'COUP DOUTEUX SUIVANT', id: 'fre:sel:doute', tap: () => CTRL.fire('fre:sel:doute') },
      ...FRAPPES.map((f, k) => ({ n: f.n, aria: f.l, id: 'fre:frappe:' + k, tap: () => CTRL.fire('fre:frappe:' + k), on: () => { const n = R.notes[R.sel]; return !!n && n.cls === k; } })),
      { n: 'SUPPR.', aria: 'SUPPRIMER LE COUP', id: 'fre:note:suppr', tap: () => CTRL.fire('fre:note:suppr') }], { cls: 'fre-corr' });
    const kb = KIT.clavier({ piste: () => B().piste, titre: () => 'T' + (B().piste + 1) + ' · LA TOUCHE JOUÉE CORRIGE LA NOTE CHOISIE', note: (p) => note(p) });
    // [VÉLOCITÉ / TOUT / BOUCLE] la note choisie a sa vélocité ; TOUT transpose l'ensemble ; BOUCLE rejoue la prise
    const velT = h('span', { class: 'fre-val' });
    const velB = KIT.boutons([{ n: '−', aria: 'BAISSER LA VÉLOCITÉ DE LA NOTE CHOISIE', id: 'fre:vel:-1', tap: () => CTRL.fire('fre:vel:-1') },
      { n: '+', aria: 'MONTER LA VÉLOCITÉ DE LA NOTE CHOISIE', id: 'fre:vel:+1', tap: () => CTRL.fire('fre:vel:+1') }]);
    const boucleB = KIT.boutons([{ n: 'BOUCLE', aria: 'REJOUER LA PRISE EN BOUCLE', id: 'fre:boucle', tap: () => CTRL.fire('fre:boucle'), on: () => !!B().boucle }]);
    const transpB = KIT.boutons([{ n: 'TRANSPO ▸', aria: 'TRANSPOSER TOUTES LES NOTES', id: 'fre:transp', tap: (b) => menuTranspo(b) }]);
    const regl = h('div', { class: 'fre-l' }, h('span', { class: 'fre-lab sm' }, 'VÉLOCITÉ'), velT, velB.el,
      boucleB.el, transpB.el);
    // fichier .json : l'entrée de fichier reste cachée ; le bouton .JSON du haut ouvre le choix
    const fj = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', 'aria-label': 'Ouvrir un fichier FREDONNE .json' });
    fj.addEventListener('change', () => {
      const f = fj.files && fj.files[0]; if (!f) return;
      const rd = new FileReader(); rd.onload = () => { importerJson(String(rd.result)); fj.value = ''; }; rd.readAsText(f);
    });
    FJ.input = fj;
    const pNotes = h('div', { class: 'fre-p fre-notes' }, cv, regl, corr.el, frappes.el, kb.el, fj);
    // MICRO
    const entT = h('span', { class: 'fre-val fre-large' });
    const entree = KIT.boutons([{ n: 'ENTRÉE ▸', id: 'fre:entree', tap: () => CTRL.fire('fre:entree') }, { n: 'TESTER', id: 'fre:tester', tap: () => CTRL.fire('fre:tester'), on: () => M.test }]);
    const gains = KIT.puces(GAINS.map((g) => ({ n: '×' + g, v: g, id: 'fre:gain:' + g })), () => B().gain, (v) => CTRL.fire('fre:gain:' + v));
    const etalT = h('span', { class: 'fre-val fre-large' });
    const etal = KIT.boutons([...FRAPPES.map((f, k) => ({ n: 'PRISE = ' + f.n, aria: 'LA DERNIÈRE PRISE NE CONTIENT QUE DES ' + f.l + 'S', id: 'fre:etalon:' + k, tap: () => CTRL.fire('fre:etalon:' + k) })),
      { n: 'OUBLIER', aria: 'OUBLIER LES SONS APPRIS', id: 'fre:etalon:oubli', tap: () => CTRL.fire('fre:etalon:oubli') }]);
    const lEtal = [ligne(lab('VOS SONS'), etalT), ligne(etal.el),
      h('div', { class: 'fre-aide' }, 'ÉTALONNAGE : FAITES UNE PRISE AVEC SEULEMENT DES GROSSES CAISSES, PUIS « PRISE = GC » ; PAREIL POUR LES CAISSES CLAIRES (CC) ET LES CHARLESTONS (CH). LES PRISES SUIVANTES SONT CLASSÉES D’APRÈS VOS SONS.')];
    const pMicro = h('div', { class: 'fre-p' }, ligne(lab('ENTRÉE'), entT), ligne(entree.el), ligne(lab('GAIN'), gains.el),
      h('div', { class: 'fre-aide' }, 'AUTO PREND LE MICRO EXTERNE (USB, BLUETOOTH PAR UN ADAPTATEUR) S’IL Y EN A UN. PENDANT LA PRISE AU MICRO EXTERNE, IOS ENVOIE LE SON VERS LA SORTIE CASQUE DE CET APPAREIL. LE VUMÈTRE DOIT RESTER DANS LE VERT : ROUGE = SATURATION.'),
      ...lEtal);
    const panneaux = { brief: pBrief, notes: pNotes, micro: pMicro };
    const el = h('div', { class: 'ech-v ech-v7 fre' }, actions.el, h('div', { class: 'fre-l fre-haut' }, etat, vu), alerte, onglets.el, pBrief, pNotes, pMicro);
    // toucher la toile : choisir la note la plus proche
    UI.press(cv, { tap: (e) => {
      if (!R.notes.length || !e) return; const rc = cv.getBoundingClientRect(), t = (e.clientX - rc.left) / rc.width * duree();
      let best = -1, bd = 1e9; R.notes.forEach((n, j) => { const d = t < n.t ? n.t - t : t > n.t + n.d ? t - n.t - n.d : 0; if (d < bd) { bd = d; best = j; } });
      R.sel = best; jouerUne(R.notes[best]);
    }, id: 'fre:sel:+1' });
    let C = null, sig = '';
    const all = [actions, onglets, roles, pistes, son, racine, gammes, oct, mesures, corr, frappes, kb, entree, gains, etal, velB, boucleB, transpB];
    entrees();
    return {
      el,
      sync() {
        if (!C) C = couleurs(el);
        if (M.an) mesurer();
        if (R.rec) enDirect(); if (R.ecoute) programmer();
        const b = B(), bat = b.role === 'batterie', o = b.onglet;
        const s = [bat ? 1 : 0, o].join('|');
        if (s !== sig) {
          sig = s;
          for (const k in panneaux) KIT.cls(panneaux[k], 'cache', k !== o);
          for (const x of bMel) KIT.cls(x, 'cache', bat); for (const x of bBat) KIT.cls(x, 'cache', !bat);
          for (const x of lEtal) KIT.cls(x, 'cache', !bat);
          KIT.cls(corr.el, 'cache', bat); KIT.cls(frappes.el, 'cache', !bat); KIT.cls(kb.el, 'cache', bat);
        }
        KIT.txt(etat, R.msg || 'BRIEF, PUIS ● ENREGISTRER · ' + Math.round(TB.S.bpm || 120) + ' BPM');
        KIT.txt(alerte, R.crete >= 0.98 && (R.rec || M.test) ? 'SATURE : ÉLOIGNEZ-VOUS DU MICRO OU BAISSEZ LE GAIN' : R.alerte);
        const lv = M.an ? Math.max(0, Math.min(1, (20 * Math.log10(Math.max(1e-5, R.niveau)) + 60) / 60)) : 0;
        vuIn.style.width = Math.round(lv * 100) + '%'; KIT.cls(vu, 'rouge', R.crete >= 0.98); KIT.cls(vu, 'eteint', !M.an);
        KIT.txt(sonT, TB.NAMES[b.piste]);
        { const nS = R.notes[R.sel]; KIT.txt(velT, nS ? Math.round(velOf(nS) * 100) + ' %' : '—'); }
        KIT.txt(racT, b.racine < 0 ? 'AUTO' + (R.audio && !bat ? ' (' + NOMS()[R.key] + ')' : '') : NOMS()[b.racine]);
        KIT.txt(octT, (b.oct > 0 ? '+' : '') + b.oct);
        KIT.txt(entT, nomEntree());
        const e = b.etalon, nn = e && e.n ? e.n : [0, 0, 0];
        KIT.txt(etalT, e ? FRAPPES.map((f, k) => f.n + ' ' + (nn[k] || 0)).join(' · ') + ' COUPS APPRIS' : 'AUCUN : CLASSEMENT PAR DÉFAUT');
        for (const x of all) x.sync();
        if (o === 'notes') dessiner(cv, C);
      },
      exit() { if (R.rec) arreter(); else if (M.test) { M.test = false; fermerMicro(); } stopEcoute(); kb.stopAll(); }   // la prise s'arrête et s'analyse quand même
    };
  }

  return { vue, get etat() { return R; }, analyser, get micro() { return M; }, get json() { return { texte: jsonTxt, lire: importerJson, enregistrer: exporterJson }; } };
})();
