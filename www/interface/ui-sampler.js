/* TAMBOUR·5 — interface : SAMPLER (nouvelle interface, maquettes validées du cahier des charges sampler-ui).
 * Écran bâti uniquement avec les composants du kit (interface/composants/). Mêmes banques que l'écran PADS : 4 banques
 * (A à D) de 16 pads, notes 36 à 51, jouées par une piste T5 à T8 (module ÉCHANTILLONS, SMP).
 * Vues (cahier, section 2) :
 *   1 BANQUE      forme d'onde au tiers haut, matrice dessous
 *   2 PAD         réglages du pad choisi (lecture, accord, gain, pano, attaque, relâche, racine, filtre, groupe) et outils
 *   3 ACCORDAGE   forme d'onde, racine maîtresse de la piste, gamme, transposer, clavier épinglé et pads
 *   5 MATRICE     matrice plein écran, 2 × 2 à 8 × 8
 *   6 CLAVIER     clavier plein écran (deux octaves et une note)
 *   7 FREDONNE    FREDONNE → MIDI, module à part (ui-fredonne.js) : brief, voix au micro, notes à corriger, motif, .mid
 *   8 PAROLE      TEXTE-PAROLE, module à part (ui-parole.js) : texte, voix, écoute, phrase sur le pad choisi
 *   (4 : non défini, à demander)
 * En paysage, la vue 2 reste à droite des autres ; en portrait (mode 4 pistes), une vue à la fois.
 * La matrice 8 × 8 montre les 64 pads (banques A à D, deux rangées par banque) ; plus petite, elle part de la banque choisie.
 * Jouer un pad d'une autre banque fait jouer cette banque par la piste (comme le choix de banque d'une MPC).
 * Grille (vues 1 et 5) : modes PADS, 16 LEVELS, GAMME, ACCORD, ARPÈGE et FULL LEVEL (composants/jeu-grille.js) ; vélocité
 * au toucher (hauteur du doigt dans le pad) et depuis les contrôleurs MIDI (pads appris).
 * Tout se pilote par des cibles CTRL (MIDI learn, SMC) : smp:<réglage> pour le pad choisi, ech:<action> pour le reste.
 * Moteur (module-echantillons.js) : PING-PONG, FONDU de boucle, PLAY THRU, DECAY, groupes 1 à 6, découpe jusqu'à 64,
 * déclenchement par banque (NOTE, VÉLOCITÉ, HASARD, SUIVANT), MONO, pad en SORTIE MIDI ; VERS LE MOTIF écrit les tranches
 * d'un son découpé sur le motif de la piste, dans l'ordre d'origine (64 pas au plus).
 * Ouvrir cet écran ne crée aucune page du SMC. Licence : GPL-3.0 (voir CREDITS.md).
 */
const SAMPLER = (() => {
  'use strict';
  const { h, pop, pbtn, seg, toast, clamp } = UI;
  const BK = 'ABCD', VUES = [[1, 'BANQUE'], [2, 'PAD'], [3, 'ACCORDAGE'], [5, 'MATRICE'], [6, 'CLAVIER'], [7, 'FREDONNE'], [8, 'PAROLE']], TAILLES = [2, 3, 4, 6, 8];
  const LECT = ['ONE-SHOT', 'TENU', 'BOUCLE'];
  const E = () => { if (!ST.ech || typeof ST.ech !== 'object') ST.ech = {}; const e = ST.ech;
    if (![1, 2, 3, 5, 6, 7, 8].includes(e.vue)) e.vue = 1; if (!TAILLES.includes(e.n)) e.n = 8; e.bank = clamp(e.bank | 0, 0, 3); e.sel = clamp(e.sel | 0, 0, 63); e.track = clamp(e.track == null ? 7 : e.track | 0, 4, 7); return e; };
  const banks = () => PADS.banks;
  const gZ = (g) => { const b = banks()[g >> 4]; return b ? b.zones[g & 15] : null; };
  const Zsel = () => gZ(E().sel), Bsel = () => banks()[E().sel >> 4];
  const nomN = (n) => TB.tonal.NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
  const plein = (z) => !!z && z.smp >= 0;
  // case k de la matrice → pad 0–63
  const padOf = (k) => { const e = E(); return e.n >= 8 ? k : (e.bank * 16 + k) % 64; };
  const kvT = () => TB.S.kit.v[E().track];
  const linkedTo = (b) => { const kv = kvT(), x = banks()[b]; return kv.type === 'sample' && !!x && kv.p.bank === x.id; };
  const joueSampler = () => { const kv = kvT(); return kv.type === 'sample' && banks().some((x) => x && x.id === kv.p.bank); };
  function link(b, quiet) {
    const x = banks()[b], i = E().track; if (!x) return;
    if (TB.S.kit.v[i].type !== 'sample') TB.setType(i, 'sample');
    TB.setParam(i, 'bank', x.id); TB.setParam(i, 'map', 1); TB.setParam(i, 'mode', 0); TB.setParam(i, 'poly', 16);
    TB.commit(); TB.save(); UI.kitRev++; CTRL.emit('state', 'kit');
    toast(quiet ? 'T' + (i + 1) + ' JOUE LA BANQUE ' + BK[b] : 'T' + (i + 1) + ' JOUE LA BANQUE ' + BK[b] + ' · PADS = NOTES 36 À 51 (CLAVIER, SÉQUENCEUR, MIDI)');
  }
  // enregistrement différé : padsSave recopie tous les sons de la banque, on ne le fait pas à chaque pas d'un geste
  const saveT = [0, 0, 0, 0];
  const save = (b) => { b = b == null ? E().sel >> 4 : b; clearTimeout(saveT[b]); saveT[b] = setTimeout(() => { const x = banks()[b]; if (x) SMP.padsSave(x); }, 700); };

  // ---- pads en SORTIE MIDI : le moteur appelle SMP.sortie ; on envoie à l'heure prévue (le séquenceur joue en avance) ----
  let dernierMidi = '';
  SMP.sortie = (m, ctx) => {
    const ts = performance.now() + Math.max(0, m.t - ctx.currentTime) * 1000;
    const n = typeof MIDI !== 'undefined' ? MIDI.envoyer(m.dev, [(m.on ? 0x90 : 0x80) | m.ch, m.n, m.v], ts) : 0;
    if (m.on) dernierMidi = 'NOTE ON ' + nomN(m.n) + ' (' + m.n + ') CH ' + (m.ch + 1) + ' VEL ' + m.v + (n ? '' : ' · AUCUNE SORTIE MIDI');
  };
  // sorties possibles d'un pad MIDI : '' (toutes sauf le SMC) puis chaque sortie
  const sorties = () => [''].concat(typeof MIDI !== 'undefined' ? (MIDI.outs || []).filter((o) => !/smc/i.test(o.name)).map((o) => o.key) : []);
  const nomSortie = (k) => { if (!k) return 'TOUTES'; const o = (MIDI.outs || []).find((x) => x.key === k); return (o ? o.label : k).toUpperCase().slice(0, 18); };

  // ---- jouer un pad (écran, rangée de boutons, MIDI appris) ----
  const held = new Map();   // pad → { rec }
  let jeu = null;            // jeu de la grille (posé par build)
  const MELO = (m) => m === 'gamme' || m === 'accord' || m === 'arpege';
  function hit(g, on, vel) {
    const e = E(), b = g >> 4, k = g & 15, i = e.track;
    if (on) { e.sel = g; CTRL.saveSoon(); }
    if (!TB.ctx || !banks()[b]) return;
    if (on && !linkedTo(b)) { if (joueSampler()) link(b, true); else { toast('TOUCHEZ « JOUER SUR T' + (i + 1) + ' » (VUE PAD) POUR ENTENDRE LA BANQUE'); return; } }
    const v = vel == null ? 1 : vel;
    if (on) { if (held.has(g)) hit(g, false); TB.noteOn(i, SMP.PADN + k, v); held.set(g, { rec: CTRL.record(i, SMP.PADN + k, v) }); }
    else { const x = held.get(g); if (!x) return; held.delete(g); TB.noteOff(i, SMP.PADN + k); if (x.rec) CTRL.recordEnd(x.rec); }
  }

  // ---- réglages du pad choisi : cibles smp:<clé> (MIDI learn, SMC, potards et lignes) ----
  const P = {
    tune: { lbl: 'ACCORD', type: 'int', min: -24, max: 24, def: 0, get: (z) => Math.round((z.tune || 0) / 100), set: (z, v) => { z.tune = v * 100 + ((z.tune || 0) - Math.round((z.tune || 0) / 100) * 100); }, fmt: (v) => (v > 0 ? '+' : '') + v + ' DT' },
    fin: { lbl: 'FIN', type: 'int', min: -50, max: 50, def: 0, get: (z) => (z.tune || 0) - Math.round((z.tune || 0) / 100) * 100, set: (z, v) => { z.tune = Math.round((z.tune || 0) / 100) * 100 + v; }, fmt: (v) => (v > 0 ? '+' : '') + v + ' CENTS' },
    gain: { lbl: 'GAIN', type: 'lin', min: 0, max: 4, def: 1, fmt: (v) => Math.round(v * 100) + ' %' },
    pan: { lbl: 'PANO', type: 'lin', min: -1, max: 1, def: 0, fmt: (v) => (Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'G ' : 'D ') + Math.round(Math.abs(v) * 100)) },
    atk: { lbl: 'ATTAQUE', type: 'log', min: 0.001, max: 1, def: 0.001, fmt: (v) => Math.round(v * 1000) + ' ms' },
    rel: { lbl: 'RELÂCHE', type: 'log', min: 0.005, max: 3, def: 0.05, fmt: (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2).replace('.', ',') + ' s') },
    root: { lbl: 'RACINE', type: 'int', min: 0, max: 127, fmt: (v) => nomN(v) },
    cut: { lbl: 'FILTRE', type: 'lin', min: 0, max: 1, def: 1, fmt: (v) => (v >= 0.99 ? 'OUVERT' : Math.round(40 * Math.pow(500, v)) + ' Hz') },
    grp: { lbl: 'GROUPE', type: 'int', min: 0, max: 6, def: 0, fmt: (v) => (v ? 'G' + v : 'AUCUN') },
    // boucle (LECTURE BOUCLE) : fondu de la fin dans le début ; DECAY : le son s'éteint tout seul (0 = jamais)
    xf: { lbl: 'FONDU BOUCLE', type: 'lin', min: 0, max: 0.5, def: 0, fmt: (v) => (v < 0.005 ? 'AUCUN' : Math.round(v * 100) + ' %') },
    dk: { lbl: 'DECAY', type: 'lin', min: 0, max: 2, def: 0, fmt: (v) => (v < 0.005 ? 'AUCUN' : v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2).replace('.', ',') + ' s') },
    // pad en SORTIE MIDI : canal et note envoyés
    mch: { lbl: 'CANAL MIDI', type: 'int', min: 1, max: 16, def: 1, fmt: (v) => 'CH ' + v },
    mnote: { lbl: 'NOTE MIDI', type: 'int', min: 0, max: 127, get: (z) => (z.mnote == null ? z.root | 0 : z.mnote), fmt: (v) => nomN(v) + ' (' + v + ')' }
  };
  const pval = (k) => { const z = Zsel(), d = P[k]; if (!z) return d.def != null ? d.def : d.min; if (d.get) return d.get(z); const v = z[k]; return v == null ? (d.def != null ? d.def : d.min) : v; };
  CTRL.ext('smp', {
    meta: (a) => { const d = P[a[1]]; if (!d) return null; const e = E(); return { type: d.type, min: d.min, max: d.max, def: a[1] === 'root' ? SMP.PADN + (e.sel & 15) : d.def, lbl: 'PAD ' + BK[e.sel >> 4] + ((e.sel & 15) + 1) + ' · ' + d.lbl, fmt: d.fmt }; },
    get: (a) => pval(a[1]),
    set: (a, v) => { const z = Zsel(), d = P[a[1]]; if (!z || !d) return; if (d.set) d.set(z, v); else z[a[1]] = v; save(); }
  });

  // ---- actions : ech:<nom>:<arg> ----
  let outils = null;   // fonctions des outils (posées par build)
  CTRL.ext('ech', {
    fire(r, on, vel) {
      const e = E(), n = r.name === 'ech' ? r.arg : '', a = r.arg2;
      if (n === 'pad') { hit(clamp(+a | 0, 0, 63), on !== false, vel); return; }
      // case k de la grille (vues 1 et 5) : suit le mode de jeu, la taille et la banque, comme les pads d'une MPC
      if (n === 'case') { if (!jeu) return; const k = clamp(+a | 0, 0, 63); if (on === false) jeu.up(k); else jeu.down(k, vel); return; }
      // rangée de boutons : en PADS, la rangée de pads du pad choisi ; dans les autres modes, la rangée du bas de la grille
      if (n === 'rang') {
        const j = clamp(+a | 0, 0, 7);
        if (!jeu || jeu.J().mode === 'pads') { hit((e.sel - (e.sel % 8)) + j, on !== false, vel); return; }
        if (j >= e.n) return; const k = (e.n - 1) * e.n + j; if (on === false) jeu.up(k); else jeu.down(k, vel); return;
      }
      if (on === false) return;
      if (n === 'vue') e.vue = +a | 0;
      else if (n === 'taille') e.n = +a | 0;
      else if (n === 'banque') { e.bank = a === '+1' ? (e.bank + 1) % 4 : a === '-1' ? (e.bank + 3) % 4 : clamp(+a | 0, 0, 3); if (e.n < 8) e.sel = e.bank * 16 + (e.sel & 15); }
      else if (n === 'piste') e.track = clamp(+a | 0, 4, 7);
      // banque du pad choisi : DÉCLENCHEMENT (NOTE, VÉLOCITÉ, HASARD, SUIVANT) et MONO
      else if (n === 'trig' || n === 'mono') { const B = Bsel(); if (!B) return; if (n === 'trig') B.trig = clamp(+a | 0, 0, 3); else B.mono = B.mono ? 0 : 1; save(e.sel >> 4);
        toast('BANQUE ' + BK[e.sel >> 4] + ' · ' + (n === 'trig' ? 'DÉCLENCHEMENT ' + SMP.TRIG[B.trig] : B.mono ? 'MONO' : 'POLY')); }
      // pad choisi : PING-PONG, PLAY THRU, SORTIE MIDI
      else if (n === 'pp' || n === 'thru' || n === 'mo') { const z = Zsel(); if (!z) return; z[n] = z[n] ? 0 : 1; save(); if (n === 'mo') toast('PAD ' + BK[e.sel >> 4] + ((e.sel & 15) + 1) + (z.mo ? ' · SORTIE MIDI (MUET)' : ' · SON')); }
      else if (n === 'mdev') { const z = Zsel(); if (!z) return; const L = sorties(), k = Math.max(0, L.indexOf(z.mdev || '')); z.mdev = L[(k + 1) % L.length]; save(); }
      else if (n === 'jouer') link(e.sel >> 4, false);
      else if (n === 'lecture') { const z = Zsel(); if (!z) return; const v = a === '+1' ? ((z.md != null ? z.md : (z.lp ? 2 : 1)) + 1) % 3 : clamp(+a | 0, 0, 2); z.md = v; z.lp = v === 2 ? 1 : 0; save(); }
      else if (n === 'mr') { TB.tonal.setMR(e.track, +a < 0 ? null : +a); TB.save(); CTRL.emit('state', 'ton'); }
      else if (n === 'gamme') { if (a === 'on') TB.tonal.set({ on: !TB.tonal.get().on }); else TB.tonal.set({ on: true, sc: clamp(+a | 0, 0, TB.tonal.SCALES.length - 1) }); TB.save(); CTRL.emit('state', 'ton'); }
      else if (n === 'outil' && outils && outils[a]) outils[a](null);
      CTRL.saveSoon();
    },
    label(r) {
      const n = r.arg, a = r.arg2;
      if (n === 'pad') return 'SAMPLER · PAD ' + BK[(+a | 0) >> 4] + (((+a | 0) & 15) + 1);
      if (n === 'case') return 'SAMPLER · CASE ' + ((+a | 0) + 1) + ' DE LA GRILLE';
      if (n === 'rang') return 'SAMPLER · BOUTON ' + ((+a | 0) + 1) + ' DE LA RANGÉE';
      if (n === 'vue') { const v = VUES.find((x) => x[0] === (+a | 0)); return 'SAMPLER · VUE ' + (v ? v[0] + ' ' + v[1] : a); }
      if (n === 'taille') return 'SAMPLER · MATRICE ' + a + ' × ' + a;
      if (n === 'banque') return 'SAMPLER · BANQUE ' + (a === '+1' ? 'SUIVANTE' : a === '-1' ? 'PRÉCÉDENTE' : BK[+a | 0]);
      if (n === 'piste') return 'SAMPLER · PISTE T' + ((+a | 0) + 1);
      if (n === 'jouer') return 'SAMPLER · JOUER LA BANQUE SUR LA PISTE';
      if (n === 'trig') return 'SAMPLER · DÉCLENCHEMENT ' + (SMP.TRIG[+a | 0] || '');
      if (n === 'mono') return 'SAMPLER · BANQUE MONO / POLY';
      if (n === 'pp') return 'SAMPLER · BOUCLE PING-PONG';
      if (n === 'thru') return 'SAMPLER · PLAY THRU';
      if (n === 'mo') return 'SAMPLER · PAD EN SORTIE MIDI';
      if (n === 'mdev') return 'SAMPLER · SORTIE MIDI DU PAD (SUIVANTE)';
      if (n === 'lecture') return 'SAMPLER · LECTURE ' + (a === '+1' ? 'SUIVANTE' : LECT[+a | 0]);
      if (n === 'mr') return 'SAMPLER · RACINE MAÎTRESSE ' + (+a < 0 ? 'GLOBALE' : TB.tonal.NOTES[+a | 0]);
      if (n === 'gamme') return a === 'on' ? 'TONALITÉ ALLUMÉE / COUPÉE' : 'GAMME ' + (TB.tonal.SCALES[+a | 0] || { n: '' }).n.toUpperCase();
      if (n === 'outil') return 'SAMPLER · ' + String(a || '').toUpperCase();
      return 'SAMPLER';
    }
  });

  function build() {
    E();   // état du sampler (ST.ech) prêt dès la construction
    // ---------- composants communs ----------
    const bandeau = KIT.bandeau(() => {
      const e = E(), z = Zsel(), b = e.sel >> 4;
      return { piece: 'PAD ' + BK[b] + ((e.sel & 15) + 1), mode: z ? LECT[z.md != null ? z.md : (z.lp ? 2 : 1)] : '', racine: z ? 'RACINE ' + nomN(z.root) + ' · ' + P.tune.fmt(P.tune.get(z)) : '',
        banque: 'BANQUE ' + BK[e.n >= 8 ? b : e.bank] + ' · T' + (e.track + 1), bpm: Math.round(TB.S.bpm) + ' BPM' };
    }, { tap: { piece: () => CTRL.fire('ech:vue:2'), mode: () => CTRL.fire('ech:lecture:+1'), banque: () => CTRL.fire('ech:banque:+1') }, id: { piece: 'ech:vue:2', mode: 'ech:lecture:+1', banque: 'ech:banque:+1' } });
    const vues = KIT.puces(VUES.map(([v, n]) => ({ n: v + ' ' + n, v, id: 'ech:vue:' + v })), () => E().vue, (v) => CTRL.fire('ech:vue:' + v), { cls: 'ech-vues' });
    const onde = () => KIT.onde({
      get: () => { const e = E(), z = Zsel(), B = Bsel(), t = 'ÉDITION WAVE · PAD ' + BK[e.sel >> 4] + ((e.sel & 15) + 1);
        if (!plein(z) || !B.samples[z.smp]) return { titre: t + (z && z.mo ? ' · SORTIE MIDI' : ' · VIDE') };
        return { buf: B.samples[z.smp].buf, s0: z.s0 || 0, e0: z.e0 || B.samples[z.smp].buf.length, a: z.a || 0, b: z.b == null ? 1 : z.b, titre: t + ' · ' + z.n }; },
      move: (w, x) => { const z = Zsel(); if (z) z[w] = x; },
      fin: () => save()
    });
    // pads (mode PADS) : case k → pad 0–63
    const padEtat = (g) => { const z = gZ(g), mo = !!(z && z.mo); return { plein: plein(z) || mo, sel: g === E().sel, joue: held.has(g), nom: mo ? 'MIDI ' + (z.mch || 1) : plein(z) ? z.n : '' }; };
    // 16 LEVELS : le pad choisi, joué avec la valeur du niveau (accord ou filtre posés le temps de déclencher la note)
    const niv = new Map();
    function niveauOn(k, quoi, vel, val) {
      const e = E(), g = e.sel, z = gZ(g), b = g >> 4, i = e.track; if (!TB.ctx || !plein(z)) return;
      if (!linkedTo(b)) { if (joueSampler()) link(b, true); else { toast('TOUCHEZ « JOUER SUR T' + (i + 1) + ' » (VUE PAD) POUR ENTENDRE LA BANQUE'); return; } }
      const t0 = z.tune, c0 = z.cut, note = SMP.PADN + (g & 15);
      if (quoi === 'tune') z.tune = (z.tune || 0) + val * 100; else if (quoi === 'cut') z.cut = val;
      try { TB.noteOn(i, note, vel); } finally { z.tune = t0; z.cut = c0; }
      niv.set(k, { i, note });
    }
    function niveauOff(k) { const x = niv.get(k); if (!x) return; niv.delete(k); TB.noteOff(x.i, x.note); }
    // GAMME, ACCORD, ARPÈGE sur une piste de pads : la piste joue le pad choisi à toutes les hauteurs (AU CLAVIER),
    // et revient aux 16 pads en repassant en PADS ou 16 LEVELS
    function avant(m, prev) {
      const e = E(), i = e.track, kv = TB.S.kit.v[i];
      if (MELO(m) && !MELO(prev) && joueSampler() && (kv.p.map | 0) === 1) {
        if (!linkedTo(e.sel >> 4)) link(e.sel >> 4, true);
        TB.setParam(i, 'map', 0); TB.setParam(i, 'smp', e.sel & 15); ST.jeu.mapAuto = 1; TB.save(); UI.kitRev++;
      } else if (!MELO(m) && MELO(prev) && ST.jeu.mapAuto) { TB.setParam(i, 'map', 1); ST.jeu.mapAuto = 0; TB.save(); UI.kitRev++; }
    }
    jeu = KIT.jeu({
      piste: () => E().track, n: () => E().n, avant,
      pad: { etat: (k) => padEtat(padOf(k)), down: (k, v) => hit(padOf(k), true, v), up: (k) => hit(padOf(k), false) },
      niveau: { on: (k, L, quoi, vel, val) => niveauOn(k, quoi, vel, val), off: niveauOff, couleur: () => KIT.col(Math.floor(E().sel / 8)), plein: () => plein(Zsel()) }
    });
    const matrice = (nFn) => KIT.matrice({
      n: nFn, id: (k) => 'ech:case:' + k,
      etat: (k) => jeu.etat(k), down: (k, v) => jeu.down(k, v), up: (k) => jeu.up(k),
      long: (k, b) => { if (jeu.J().mode === 'pads') menuPad(b); }
    });
    // pads 4 × 4 de la vue 3 : toujours des pads (la banque choisie)
    const pad4 = (k) => E().bank * 16 + k;
    const matrice4 = () => KIT.matrice({ n: () => 4, id: (k) => 'ech:pad:' + pad4(k), etat: (k) => padEtat(pad4(k)), down: (k, v) => hit(pad4(k), true, v), up: (k) => hit(pad4(k), false), long: (k, b) => menuPad(b) });
    const tailles = KIT.puces(TAILLES.map((n) => ({ n: n + '×' + n, v: n, id: 'ech:taille:' + n })), () => E().n, (v) => CTRL.fire('ech:taille:' + v));
    const bankP = KIT.puces([0, 1, 2, 3].map((b) => ({ n: BK[b], v: b, id: 'ech:banque:' + b })), () => E().bank, (v) => CTRL.fire('ech:banque:' + v));
    const transp = () => { const el = h('div', { class: 'ech-transp' }), v = h('span', { class: 'ech-tv' });
      el.append(h('span', { class: 'kit-k' }, 'TRANSPOSER'), KIT.boutons([{ n: '−1', id: 'transp:-1', tap: () => CTRL.fire('transp:-1') }, { n: '+1', id: 'transp:+1', tap: () => CTRL.fire('transp:+1') }, { n: '0', id: 'transp:0', tap: () => CTRL.fire('transp:0') }]).el, v);
      return { el, sync() { const t = TB.transpose.get(), T = TB.tonal.get(), kv = kvT(), R = kv.mr == null ? T.root | 0 : kv.mr; KIT.txt(v, (t > 0 ? '+' : '') + t + ' DT' + (T.on ? ' · ' + TB.tonal.NOTES[((R + t) % 12 + 12) % 12] + ' ' + TB.tonal.SCALES[T.sc].n.toUpperCase() : '')); } }; };

    // ---------- vue 1 : banque ----------
    const o1 = onde(), m1 = matrice(() => E().n), j1 = jeu.barre();
    const v1 = h('div', { class: 'ech-v ech-v1' }, h('div', { class: 'ech-tiers' }, o1.el), j1.el, h('div', { class: 'kit-mat-box' }, m1.el));
    // ---------- vue 3 : forme d'onde et accordage ----------
    const o3 = onde();
    const T13 = ['GLOBALE'].concat(TB.tonal.NOTES.map((x) => x));
    const mrP = KIT.puces(T13.map((n, k) => ({ n, v: k - 1, id: 'ech:mr:' + (k - 1) })), () => { const m = kvT().mr; return m == null ? -1 : m; }, (v) => CTRL.fire('ech:mr:' + v), { cls: 'ech-mr' });
    const scP = KIT.puces([{ n: 'COUPÉE', v: -1, id: 'ech:gamme:on' }].concat(TB.tonal.SCALES.map((s, k) => ({ n: s.n.toUpperCase(), v: k, id: 'ech:gamme:' + k }))),
      () => (TB.tonal.get().on ? TB.tonal.get().sc : -1), (v) => CTRL.fire(v < 0 ? 'ech:gamme:on' : 'ech:gamme:' + v), { cls: 'ech-sc' });
    const notes = h('div', { class: 'ech-notes' }), noteE = TB.tonal.NOTES.map((n) => { const s = h('span', { class: 'kit-puce' }, n); notes.append(s); return s; });
    let nSig = '';
    const syncNotes = () => { const T = TB.tonal.get(), kv = kvT(), R = kv.mr == null ? T.root | 0 : kv.mr, sc = (TB.tonal.SCALES[T.sc] || TB.tonal.SCALES[0]).i, s = [T.on, R, T.sc].join('|'); if (s === nSig) return; nSig = s;
      noteE.forEach((el, k) => KIT.cls(el, 'on', !!T.on && sc.includes(((k - R) % 12 + 12) % 12))); };
    const kb3 = KIT.clavier({ piste: () => E().track, titre: () => 'CLAVIER · ÉPINGLÉ · T' + (E().track + 1) }), m3 = matrice4(), tr3 = transp();
    const acTitre = h('div', { class: 'kit-t ech-act' });
    const v3 = h('div', { class: 'ech-v ech-v3' }, h('div', { class: 'ech-quart' }, o3.el), acTitre,
      KIT.sec('RACINE MAÎTRESSE DE LA PISTE'), mrP.el, KIT.sec('GAMME'), scP.el, KIT.sec('NOTES DE LA GAMME'), notes,
      h('div', { class: 'ech-bas' }, kb3.el, h('div', { class: 'ech-p4' }, KIT.sec('PADS · 4 × 4'), h('div', { class: 'kit-mat-box' }, m3.el))), tr3.el);
    // ---------- vue 5 : matrice plein écran ----------
    const m5 = matrice(() => E().n), j5 = jeu.barre(), t5 = h('div', { class: 'kit-t' }), pied5 = h('div', { class: 'kit-sec ech-pied' });
    const v5 = h('div', { class: 'ech-v ech-v5' }, h('div', { class: 'ech-l' }, t5, h('span', { class: 'kit-sec ech-dr' }, 'NOMBRE DE PADS')), h('div', { class: 'ech-l' }, tailles.el, bankP.el),
      j5.el, h('div', { class: 'kit-mat-box' }, m5.el), pied5);
    // ---------- vue 6 : clavier plein écran ----------
    const kb6 = KIT.clavier({ piste: () => E().track, titre: () => 'T' + (E().track + 1) + ' ' + TB.NAMES[E().track] + ' · 2 OCTAVES + 1' }), tr6 = transp();
    const v6 = h('div', { class: 'ech-v ech-v6' }, h('div', { class: 'kit-t' }, 'CLAVIER · PLEIN ÉCRAN'), kb6.el, tr6.el);
    // ---------- vue 2 : réglages du pad ----------
    const t2 = h('div', { class: 'kit-t' });
    const pisteP = KIT.puces([4, 5, 6, 7].map((i) => ({ n: 'T' + (i + 1), v: i, id: 'ech:piste:' + i })), () => E().track, (v) => CTRL.fire('ech:piste:' + v));
    const jouer = KIT.boutons([{ n: 'JOUER SUR LA PISTE', id: 'ech:jouer', tap: () => CTRL.fire('ech:jouer'), on: () => linkedTo(E().sel >> 4) }]);
    const lectP = KIT.puces(LECT.map((n, k) => ({ n, v: k, id: 'ech:lecture:' + k })), () => { const z = Zsel(); return z ? (z.md != null ? z.md : (z.lp ? 2 : 1)) : -1; }, (v) => CTRL.fire('ech:lecture:' + v));
    const lectB = KIT.boutons([{ n: 'PING-PONG', id: 'ech:pp', tap: () => CTRL.fire('ech:pp'), on: () => { const z = Zsel(); return !!(z && z.pp); } },
      { n: 'PLAY THRU', id: 'ech:thru', tap: () => CTRL.fire('ech:thru'), on: () => { const z = Zsel(); return !!(z && z.thru); } }]);
    const trigP = KIT.puces(['NOTE', 'VÉLOCITÉ', 'HASARD', 'SUIVANT'].map((n, k) => ({ n, v: k, id: 'ech:trig:' + k })), () => { const B = Bsel(); return B ? B.trig | 0 : -1; }, (v) => CTRL.fire('ech:trig:' + v));
    const monoB = KIT.boutons([{ n: 'MONO', id: 'ech:mono', tap: () => CTRL.fire('ech:mono'), on: () => { const B = Bsel(); return !!(B && B.mono); } }]);
    const banqueT = h('span', { class: 'kit-sec' });
    const midiB = KIT.boutons([{ n: 'PAD MIDI', id: 'ech:mo', tap: () => CTRL.fire('ech:mo'), on: () => { const z = Zsel(); return !!(z && z.mo); } }]);
    const devB = h('button', { class: 'kit-btn' }); UI.press(devB, { tap: () => CTRL.fire('ech:mdev'), id: 'ech:mdev' });
    const midiL = ['mch', 'mnote'].map((k) => KIT.ligne('smp:' + k, k === 'mch' ? 'CANAL' : 'NOTE'));
    const midiT = h('div', { class: 'kit-sec ech-midi' });
    const lignes = ['tune', 'fin', 'gain', 'pan', 'atk', 'rel', 'dk', 'root', 'cut', 'grp', 'xf'].map((k) => KIT.ligne('smp:' + k, k === 'xf' ? 'FONDU' : P[k].lbl));
    const file = h('input', { type: 'file', accept: 'audio/*,.wav,.aif,.aiff,.mp3,.m4a,.flac,.ogg', style: 'display:none' });
    const outilsB = KIT.boutons([
      { n: 'IMPORTER', id: 'ech:outil:importer', tap: (b) => outils.importer(b) }, { n: 'ENREGISTRER…', id: 'ech:outil:enregistrer', tap: (b) => outils.enregistrer(b) },
      { n: 'DÉCOUPER…', id: 'ech:outil:decouper', tap: (b) => outils.decouper(b) }, { n: 'NORMALISER', id: 'ech:outil:normaliser', tap: (b) => outils.normaliser(b) },
      { n: 'RACINE AUTO', id: 'ech:outil:racine', tap: (b) => outils.racine(b) }, { n: 'RECADRER', id: 'ech:outil:recadrer', tap: (b) => outils.recadrer(b) },
      { n: 'ÉTIRER…', id: 'ech:outil:etirer', tap: (b) => outils.etirer(b) }, { n: 'À L’ENVERS', id: 'ech:outil:envers', tap: (b) => outils.envers(b), on: () => { const z = Zsel(); return !!(z && z.rev); } },
      { n: 'AU CLAVIER', id: 'ech:outil:clavier', tap: (b) => outils.clavier(b), on: () => { const kv = kvT(); return linkedTo(E().sel >> 4) && (kv.p.map | 0) === 0; } },
      { n: 'EFFACER', id: 'ech:outil:effacer', tap: (b) => outils.effacer(b) }, { n: 'VERS LE MOTIF', id: 'ech:outil:motif', tap: (b) => outils.motif(b) },
      { n: 'ANCIEN ÉCRAN', tap: () => UI.show('pads') }
    ]);
    const d2 = KIT.dalle('ech-d', t2, h('div', { class: 'ech-l' }, KIT.sec('PISTE'), pisteP.el, jouer.el), KIT.sec('LECTURE'), h('div', { class: 'ech-l' }, lectP.el, lectB.el), KIT.sec('RÉGLAGES'), ...lignes.map((l) => l.el),
      h('div', { class: 'ech-l ech-bq' }, banqueT, trigP.el, monoB.el),
      KIT.sec('SORTIE MIDI DU PAD'), h('div', { class: 'ech-l' }, midiB.el, devB), ...midiL.map((l) => l.el), midiT,
      KIT.sec('DÉCOUPE · ÉTIRAGE'), outilsB.el, file);

    // ---------- outils (mêmes appels que l'écran PADS : SMP.pad…) ----------
    const sel = () => E().sel & 15;
    const need = () => { const z = Zsel(); if (!plein(z)) { toast('PAD VIDE'); return false; } return true; };
    const nomPad = () => BK[E().sel >> 4] + (sel() + 1);
    outils = {
      importer: () => file.click(),
      enregistrer: (b) => recPop(b),
      decouper: (b) => { if (need()) slicePop(b); },
      etirer: (b) => { if (need()) stretchPop(b); },
      normaliser: async () => { if (!need()) return; const g = await SMP.padNormalize(Bsel(), sel()); toast('PAD ' + nomPad() + ' · GAIN ' + Math.round(g * 100) + ' %'); },
      racine: async () => { if (!need()) return; const r = await SMP.padDetectRoot(Bsel(), sel()); toast(r ? 'PAD ' + nomPad() + ' · RACINE ' + nomN(r.note) : 'PAD ' + nomPad() + ' · PAS DE HAUTEUR DÉTECTÉE'); },
      recadrer: async () => { if (!need()) return; await SMP.padCrop(Bsel(), sel()); o1.redraw(); o3.redraw(); toast('PAD ' + nomPad() + ' RECADRÉ'); },
      envers: () => { const z = Zsel(); if (!z) return; z.rev = z.rev ? 0 : 1; save(); toast('PAD ' + nomPad() + (z.rev ? ' À L’ENVERS' : ' À L’ENDROIT')); },
      clavier: () => { const b = E().sel >> 4, i = E().track; if (!linkedTo(b)) link(b, true); const one = (TB.S.kit.v[i].p.map | 0) === 1; TB.setParam(i, 'map', one ? 0 : 1); if (one) TB.setParam(i, 'smp', sel()); TB.save(); UI.kitRev++;
        toast(one ? 'T' + (i + 1) + ' JOUE LE PAD ' + nomPad() + ' À TOUTES LES HAUTEURS' : 'T' + (i + 1) + ' JOUE LES 16 PADS'); },
      effacer: async () => { if (!Bsel()) return; await SMP.padClear(Bsel(), sel()); toast('PAD ' + nomPad() + ' VIDÉ'); },
      // EXTRACT PATTERN : les tranches du son du pad choisi (pads de la même banque), dans l'ordre d'origine, sur le motif de la
      // piste ; chaque tranche tombe sur le pas de son heure dans le son (64 pas au plus), avec sa durée ; annulable (↶)
      motif: () => {
        if (!need()) return; const e = E(), b = e.sel >> 4, B = Bsel(), S = Zsel().smp, i = e.track;
        const sl = B.zones.map((z, k) => ({ z, k })).filter((x) => x.z.smp === S && !x.z.mo).sort((p, q) => p.z.s0 - q.z.s0);
        const sr = B.samples[S].buf.sampleRate, a0 = sl[0].z.s0, fin = Math.max(...sl.map((x) => x.z.e0));
        if (!linkedTo(b)) link(b, true); if ((TB.S.kit.v[i].p.map | 0) !== 1) TB.setParam(i, 'map', 1);
        const T = TB.S.pat.t[i], kv = TB.S.kit.v[i], dur = 60 / TB.S.bpm / 4 * CTRL.DIVS[T.div] / CTRL.MULS[T.mul];
        let perdus = 0; for (const st of T.s) st.on = 0;
        for (const x of sl) {
          const k = Math.round((x.z.s0 - a0) / sr / dur); if (k >= T.s.length) { perdus++; continue; }
          Object.assign(T.s[k], { on: 1, acc: 0, rat: 1, pr: 0, odds: 0, nt: SMP.PADN + x.k - kv.root, gt: Math.max(0.25, Math.round((x.z.e0 - x.z.s0) / sr / dur * 4) / 4) });
        }
        T.len = Math.max(1, Math.min(T.s.length, Math.round((fin - a0) / sr / dur)));
        TB.commit(); TB.save(); CTRL.emit('pattern', i);
        toast(sl.length - perdus + ' TRANCHES SUR LE MOTIF DE T' + (i + 1) + ' · ' + T.len + ' PAS' + (perdus ? ' · ' + perdus + ' AU-DELÀ DE 64 PAS (TEMPO TROP LENT ?)' : '') + ' · ↶ POUR ANNULER');
      }
    };
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0]; file.value = ''; const B = Bsel(); if (!f || !B) return;
      try { await TB.init(); const buf = await TB.ctx.decodeAudioData(await f.arrayBuffer()); await SMP.padSet(B, sel(), buf, f.name.replace(/\.[^.]+$/, '').toUpperCase()); toast('PAD ' + nomPad() + ' ← ' + f.name.toUpperCase()); }
      catch (e) { toast('LECTURE IMPOSSIBLE : FORMAT NON PRIS EN CHARGE'); }
    });
    let recSrc = 'live', recMax = 8;
    function recPop(anchor) {
      pop(anchor, (p) => {
        p.classList.add('wide'); const st = h('div', { class: 'pop-v' }, '');
        p.append(h('div', { class: 'pop-t' }, 'ENREGISTRER SUR LE PAD ' + nomPad()),
          h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'SOURCE'), seg([{ n: 'LE LIVE', v: 'live' }, { n: 'L’ENTRÉE (THRU)', v: 'in' }], recSrc, (v) => { recSrc = v; })),
          h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'AU PLUS'), seg([2, 4, 8, 16, 30].map((n) => ({ n: n + ' S', v: n })), recMax, (v) => { recMax = v; })),
          h('div', { class: 'pop-row' }, pbtn('● DÉPART', async () => {
            const k = sel(), B = Bsel(); if (!B) return;
            try { await TB.init(); const t = setInterval(() => { const S = TB.srec.state(); st.textContent = S.st ? '● ' + S.sec.toFixed(1) + ' / ' + S.max + ' S' : ''; if (!S.st || !st.isConnected) clearInterval(t); }, 100);
              const r = await TB.srec.start(recSrc, recMax); await SMP.padSet(B, k, trim(r), 'REC ' + new Date().toTimeString().slice(0, 5)); toast('PAD ' + nomPad() + ' ENREGISTRÉ'); }
            catch (e) { toast(String(e.message || e).toUpperCase()); }
          }), pbtn('■ ARRÊTER', () => TB.srec.stop())), st);
      });
    }
    function trim(r) {
      const d = r.ch[0], n = d.length, th = 0.004; let a = 0, b = n - 1; while (a < n && Math.abs(d[a]) < th) a++; while (b > a && Math.abs(d[b]) < th) b--;
      a = Math.max(0, a - 64); b = Math.min(n, b + 256); if (b - a < 64) return r; return { ch: r.ch.map((x) => x.slice(a, b)), sr: r.sr };
    }
    function slicePop(anchor) {
      pop(anchor, (p) => {
        // les morceaux vont sur les pads suivants, puis sur les banques suivantes (A → B → C → D), jusqu'à 64
        const g0 = E().sel, suite = banks().slice((g0 >> 4) + 1), place = 64 - g0;
        const go = async (mode, n) => { UI.closePop(); const c = await SMP.padSlice(Bsel(), sel(), mode, n, suite); const g1 = g0 + c - 1;
          o1.redraw(); toast(c + ' MORCEAUX · PADS ' + BK[g0 >> 4] + ((g0 & 15) + 1) + ' À ' + BK[g1 >> 4] + ((g1 & 15) + 1)); };
        p.append(h('div', { class: 'pop-t' }, 'DÉCOUPER LE PAD ' + nomPad() + ' EN PARTS ÉGALES OU PAR ATTAQUES'),
          h('div', { class: 'pop-row' }, ...[2, 4, 8, 16, 32, 64].map((n) => pbtn('EQUAL ' + n, () => go('grille', n))), pbtn('PAR ATTAQUES', () => go('attaques', 64))),
          h('div', { class: 'pop-v' }, 'Les morceaux vont sur les pads suivants puis sur les banques suivantes : ' + place + ' pads libres d’ici à D16. Au-delà, ils ne sont pas gardés.'));
      });
    }
    function stretchPop(anchor) {
      pop(anchor, (p) => {
        const go = async (mode, f) => { UI.closePop(); toast('ÉTIREMENT EN COURS…'); const s = await SMP.padStretch(Bsel(), sel(), f, mode); o1.redraw(); o3.redraw(); toast('PAD ' + nomPad() + ' ÉTIRÉ (' + s.toFixed(1) + ' S)'); };
        p.append(h('div', { class: 'pop-t' }, 'ÉTIRER LE PAD ' + nomPad() + ' (HAUTEUR CONSERVÉE)'),
          h('div', { class: 'pop-row' }, pbtn('HQ ×0,5', () => go('pv', 0.5)), pbtn('HQ ×2', () => go('pv', 2))),
          h('div', { class: 'pop-row' }, pbtn('EXTRÊME ×2', () => go('ps', 2)), pbtn('EXTRÊME ×4', () => go('ps', 4))),
          h('div', { class: 'pop-v' }, 'HQ : vocodeur de phase, net. EXTRÊME : nappes, très étiré. Le son d’origine reste intact.'));
      });
    }
    // appui long sur un pad : ses outils
    function menuPad(anchor) {
      pop(anchor, (p) => {
        p.append(h('div', { class: 'pop-t' }, 'PAD ' + nomPad()), h('div', { class: 'pop-row' },
          pbtn('IMPORTER', () => { UI.closePop(); outils.importer(); }), pbtn('ENREGISTRER…', () => outils.enregistrer(anchor)),
          pbtn('DÉCOUPER…', () => outils.decouper(anchor)), pbtn('RÉGLAGES', () => { UI.closePop(); CTRL.fire('ech:vue:2'); }), pbtn('EFFACER', () => { UI.closePop(); outils.effacer(); })));
      });
    }

    // ---------- rangée de huit boutons poussoirs (sous l'écran) et potards (portrait) ----------
    const rangee = KIT.rangee({
      etat: (j) => {
        const e = E();
        if (jeu.J().mode !== 'pads') { if (j >= e.n) return { couleur: '', plein: false }; const x = jeu.etat((e.n - 1) * e.n + j); return { couleur: x.couleur || KIT.col(e.n - 1), plein: x.plein, sel: false, joue: x.joue }; }
        const g = (e.sel - (e.sel % 8)) + j, z = gZ(g); return { couleur: KIT.col(Math.floor(g / 8)), plein: plein(z), sel: g === e.sel, joue: held.has(g) };
      },
      down: (j) => CTRL.fire('ech:rang:' + j, true, 1), up: (j) => CTRL.fire('ech:rang:' + j, false), id: (j) => 'ech:rang:' + j
    });
    const pots = ['tune', 'gain', 'pan', 'atk', 'rel', 'root', 'cut', 'grp'].map((k) => KIT.potard('smp:' + k, P[k].lbl));
    const potsEl = KIT.dalle('ech-pots', ...pots.map((x) => x.el));

    // ---------- modules à part, accueillis ici : FREDONNE → MIDI (vue 7) et TEXTE-PAROLE (vue 8) ----------
    const m7 = typeof FREDONNE !== 'undefined' ? FREDONNE.vue() : null;
    const m8 = typeof PAROLE !== 'undefined' ? PAROLE.vue({ pad: () => ({ B: Bsel(), k: sel(), nom: nomPad() }), apres: () => { o1.redraw(); o3.redraw(); } }) : null;
    const v7 = m7 ? m7.el : h('div', { class: 'ech-v ech-v7' }, h('div', { class: 'kit-t' }, 'FREDONNE ABSENT')), v8 = m8 ? m8.el : h('div', { class: 'ech-v ech-v8' }, h('div', { class: 'kit-t' }, 'TEXTE-PAROLE ABSENT'));

    // ---------- mise en page : gauche (vue), droite (vue 2) ----------
    const vEls = { 1: v1, 3: v3, 5: v5, 6: v6, 7: v7, 8: v8 };
    const corps = h('div', { class: 'ech-corps' }, h('div', { class: 'ech-l ech-tete' }, vues.el), v1, v3, v5, v6, v7, v8);
    const g = h('div', { class: 'ech-g' }, KIT.dalle('ech-ecran', bandeau.el, corps), rangee.el);
    const dcol = h('div', { class: 'ech-dcol' }, d2, potsEl);
    const el = h('section', { class: 'scr ech hidden' }, g, dcol);
    const all = [bandeau, vues, tailles, bankP, mrP, scP, pisteP, jouer, lectP, lectB, trigP, monoB, midiB, outilsB, rangee, ...lignes, ...midiL, ...pots];
    let lastV = 0, por = null;
    return {
      el,
      aClavier: () => [3, 6].includes(E().vue) && el.offsetParent !== null,
      enter() { PADS.ensure().then(() => { o1.redraw(); o3.redraw(); }); },
      exit() { kb3.stopAll(); kb6.stopAll(); jeu.stopAll(); for (const x of [...held.keys()]) hit(x, false); if (m7) m7.exit(); if (m8) m8.exit(); },
      frame() {
        if (!banks()[0]) { PADS.ensure(); return; }
        const e = E(), p = UI.W < UI.H;
        // portrait : la vue 2 entre dans l'écran (une vue à la fois, sous la rangée de vues) ; paysage : elle revient à droite
        if (p !== por) { por = p; KIT.cls(el, 'portrait', p); lastV = 0; if (p) corps.append(d2); else dcol.prepend(d2); }
        // vue 2 : en paysage elle est toujours à droite ; en portrait elle remplace la vue de gauche
        const v = e.vue === 2 && !p ? 1 : e.vue;
        if (v !== lastV) { if (lastV === 7 && m7) m7.exit(); if (lastV === 8 && m8) m8.exit(); }   // vue quittée : écoute arrêtée, micro rendu
        if (v !== lastV || e.vue === 2) { lastV = v; for (const k in vEls) KIT.cls(vEls[k], 'on', +k === v); KIT.cls(el, 'vue2', e.vue === 2); }
        for (const c of all) c.sync();
        // modes mélodiques sur une piste de pads : la piste suit le pad choisi
        if (ST.jeu && ST.jeu.mapAuto && jeu.melodique()) { const kv = kvT(), b = banks()[e.sel >> 4]; if (b && kv.type === 'sample' && ((kv.p.smp | 0) !== (e.sel & 15) || kv.p.bank !== b.id)) { TB.setParam(e.track, 'bank', b.id); TB.setParam(e.track, 'smp', e.sel & 15); } }
        if (v === 1) { o1.sync(); j1.sync(); m1.sync(); }
        else if (v === 3) { o3.sync(); m3.sync(); kb3.sync(); tr3.sync(); syncNotes(); KIT.txt(acTitre, 'ACCORDAGE · PISTE ' + (e.track + 1) + ' ' + TB.NAMES[e.track]); }
        else if (v === 5) {
          j5.sync(); m5.sync(); const jm = jeu.J().mode, T = TB.tonal.get(), kv = kvT(), R = kv.mr == null ? T.root | 0 : kv.mr;
          KIT.txt(t5, jm === 'pads' ? 'MATRICE PADS · ' + (e.n >= 8 ? 'BANQUES A À D' : 'BANQUE ' + BK[e.bank]) : jm === 'niv' ? '16 LEVELS · PAD ' + nomPad() : 'GRILLE · T' + (e.track + 1) + ' · ' + TB.tonal.NOTES[R] + ' ' + (TB.tonal.SCALES[T.sc] || TB.tonal.SCALES[0]).n.toUpperCase());
          KIT.txt(pied5, (jm === 'pads' ? (e.n * e.n) + ' PADS · APPUI LONG : OUTILS DU PAD' : 'DU BAS À GAUCHE VERS LE HAUT') + ' · HAUT DU PAD = FORT, BAS = DOUX' + (jeu.J().full ? ' · FULL LEVEL' : ''));
        }
        else if (v === 6) { kb6.sync(); tr6.sync(); }
        else if (v === 7) { if (m7) m7.sync(); }
        else if (v === 8) { if (m8) m8.sync(); }
        KIT.txt(t2, 'PAD ' + nomPad() + ' · ' + (plein(Zsel()) ? Zsel().n : 'VIDE')); KIT.txt(banqueT, 'BANQUE ' + BK[e.sel >> 4] + ' · DÉCLENCHEMENT');
        { const z = Zsel(); KIT.txt(devB, 'SORTIE ' + nomSortie(z && z.mdev)); KIT.txt(midiT, dernierMidi || 'DERNIER MESSAGE : —'); }
      }
    };
  }
  return { build, hit, piste: () => E().track };
})();
