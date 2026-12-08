/* TAMBOUR·5 — interface : description des réglages (plages, noms, pages)
 * Chaque réglage est décrit une fois ici. L'écran d'édition, les molettes, les tranches et le MIDI learn s'en servent.
 * Types : lin (min..max), log (min..max, échelle logarithmique), int (entier), enum (liste de valeurs).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PARAMS = (() => {
  'use strict';
  const lin = (min, max, lbl, fmt) => ({ type: 'lin', min, max, lbl, fmt });
  const log = (min, max, lbl, fmt) => ({ type: 'log', min, max, lbl, fmt });
  const int = (min, max, lbl, fmt) => ({ type: 'int', min, max, lbl, fmt });
  const en = (opts, lbl, vals) => ({ type: 'enum', opts, vals, lbl });
  const pct = (x) => Math.round(x * 100) + ' %';
  const bip = (x) => (x > 0 ? '+' : '') + Math.round(x * 100);
  const sec = (x) => (x < 1 ? Math.round(x * 1000) + ' ms' : x.toFixed(2) + ' s');
  const hz = (x) => (x < 1000 ? Math.round(x) + ' Hz' : (x / 1000).toFixed(1) + ' kHz');
  const st = (x) => (x > 0 ? '+' : '') + (Math.round(x * 10) / 10) + ' dt';
  const NOTES = ['DO', 'DO#', 'RÉ', 'RÉ#', 'MI', 'FA', 'FA#', 'SOL', 'SOL#', 'LA', 'LA#', 'SI'];
  const note = (n) => NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);

  // ---- batterie (pistes 1 à 4) : réglages 0..1 sauf indication ----
  const DRUM = {
    algo: { type: 'enum', lbl: 'ALGO', dyn: 'algo' },
    mode: { type: 'enum', lbl: 'MODE', dyn: 'mode' },
    tune: lin(0, 1, 'HAUTEUR', pct), decay: lin(0, 1, 'DECAY', pct),
    p1: { type: 'lin', min: 0, max: 1, lbl: 'P1', dyn: 'p1', fmt: pct }, p2: { type: 'lin', min: 0, max: 1, lbl: 'P2', dyn: 'p2', fmt: pct },
    click: lin(0, 1, 'CLIC', pct), noise: lin(0, 1, 'BRUIT', pct), punch: lin(0, 1, 'PUNCH', pct), pcurve: lin(0, 1, 'CHUTE', pct),
    sat: lin(0, 1, 'SATURATION', pct), crush: lin(0, 1, 'LO-FI', pct), var: lin(0, 1, 'VARIATION', pct), velb: lin(0, 1, 'VÉL→BRILL.', pct),
    ndec: lin(0, 1, 'BRUIT DECAY', pct), ncol: lin(0, 1, 'BRUIT COUL.', pct),
    cutoff: lin(0, 1, 'FILTRE', pct), filt: en(['PASSE-BAS', 'PASSE-BANDE', 'PASSE-HAUT'], 'TYPE FILTRE'),
    drive: lin(0, 1, 'DRIVE', pct), send: lin(0, 1, 'ENVOI FX', pct), level: lin(0, 1, 'NIVEAU', pct), pan: lin(-1, 1, 'PANO', bip),
    choke: en(['—', '1', '2', '3', '4'], 'ÉTOUFFEMENT'), poly: int(1, 8, 'COUPS SUPERP.', (x) => x)
  };
  // ---- réglages communs des pistes 5 à 8 (comme sur JIANT) ----
  const COMMON = {
    gain: lin(0, 2, 'GAIN', pct), tune: lin(-24, 24, 'ACCORD', st), pan: lin(-1, 1, 'PANO', bip), img: lin(0, 1, 'IMAGE', pct), vel: lin(0, 1, 'VÉLOCITÉ', pct),
    atk: log(0.001, 4, 'ATTAQUE', sec), dec: log(0.01, 4, 'DECAY', sec), sus: lin(0, 1, 'SUSTAIN', pct), rel: log(0.01, 6, 'RELÂCHE', sec),
    envDest: en(['CUT', 'PITCH', 'A'], 'ENV →'), envAmt: lin(-1, 1, 'ENV QTÉ', bip),
    a2: log(0.001, 4, 'ATT. 2', sec), d2: log(0.01, 4, 'DEC. 2', sec), s2: lin(0, 1, 'SUS. 2', pct), r2: log(0.01, 6, 'REL. 2', sec),
    lfoRate: log(0.05, 30, 'LFO VIT.', (x) => x.toFixed(2) + ' Hz'), lfoWave: en(['SINUS', 'TRIANGLE', 'SCIE', 'CARRÉ', 'S&H', 'DRIFT'], 'LFO FORME'),
    lfoMode: en(['TRIG', 'FREE'], 'LFO MODE'), lfoFade: lin(0, 4, 'LFO FONDU', sec),
    lfoDest: en(['—', 'PITCH', 'CUT', 'AMP', 'A', 'B', 'PANO'], 'LFO →'), lfoDepth: lin(0, 1, 'LFO QTÉ', pct),
    ftype: en(['LP', 'HP', 'BP', 'COMB', 'COMB-', 'MS20', 'LP24'], 'TYPE FILTRE'), cut: log(20, 20000, 'CUT', hz), res: lin(0, 0.99, 'RÉSO', pct),
    keytrk: int(0, 3, 'SUIVI CLAV.', (x) => ['0', '½', '1', '1'][x]),
    vmode: en(['POLY', 'MONO', 'LEGATO', 'UNISSON'], 'VOIX'), poly: int(1, 8, 'POLYPHONIE', (x) => x), glide: lin(0, 1, 'GLISSÉ', sec),
    prio: en(['DERNIÈRE', 'GRAVE', 'AIGUË'], 'PRIORITÉ'), uniN: int(2, 8, 'UNISSON N', (x) => x), uniDet: lin(0, 50, 'UNI. DÉSACC.', (x) => Math.round(x) + ' ct'),
    lev: Object.assign(lin(0, 1, 'NIVELEUR', pct), { def: 1 })
  };
  const MIX = {
    'mix.level': lin(0, 1, 'NIVEAU', pct), 'mix.send': lin(0, 1, 'ENVOI FX', pct), 'mix.drive': lin(0, 1, 'DRIVE', pct),
    root: int(24, 96, 'NOTE DE BASE', note)
  };
  const VOIX = {
    vowel: lin(0, 1, 'VOYELLE', pct), vowel2: lin(0, 1, 'VOYELLE 2', pct), talk: lin(0, 1, 'PAROLE', pct), shift: lin(-1, 1, 'DÉCALAGE', bip),
    buzz: lin(0, 1, 'BUZZ', pct), breath: lin(0, 1, 'SOUFFLE', pct), reso: lin(0, 1, 'RÉSONANCE', pct), rand: lin(0, 1, 'HASARD', pct),
    lang: en(['OFF', 'ES', 'EN', 'JA'], 'LANGUE'), lyric: en(['TEXTE', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'], 'PAROLES'),
    cons: lin(0, 1, 'CONSONNES', pct), pos: int(0, 127, 'POSITION', (x) => (x ? x : 'AUTO')), artic: lin(0, 1, 'ARTICULATION', pct),
    loop: en(['LIBRE', '1', '2', '4', '8'], 'BOUCLE', [0, 1, 2, 4, 8]), theme: int(0, 9, 'THÈME', (x) => x)
  };
  const ANIMAL = {
    mode: en(['CMOS', 'PULSE', 'WHSTL', 'WING', 'GLOTT'], 'MODE'), press: lin(0, 1, 'PRESSION', pct), chaos: lin(0, 1, 'CHAOS', pct),
    size: int(-24, 24, 'TAILLE', (x) => (x > 0 ? '+' : '') + x), sweep: lin(-1, 1, 'BALAYAGE', bip), rate: log(0.05, 40, 'RYTHME', (x) => x.toFixed(2)),
    group: en(['HOLD', 'TRILL', '1+1', '1+2', '1+3', '2+2', '2+4', '3+3', '3+9', '4+4', '6+6', '8+8', '16+16', '32+32'], 'GROUPE'),
    temp: lin(5, 40, 'TEMPÉRATURE', (x) => Math.round(x) + ' °C'), touch: lin(0, 1, 'TOUCHER', pct), couple: lin(0, 1, 'COUPLAGE', pct),
    cap: lin(0, 1, 'CAPACITÉ', pct), hyst: lin(-1, 1, 'HYSTÉRÉSIS', bip), fm: lin(0, 100, 'FM', (x) => Math.round(x)), cgroup: lin(0, 1, 'GROUPE CMOS', pct),
    click: lin(0, 1, 'CLIC', pct), q: lin(0, 1, 'Q', pct), detune: lin(0, 1, 'DÉSACCORD', pct), buzz: lin(0, 1, 'BOURDON', pct), drift: lin(0, 1, 'DÉRIVE', pct),
    dopplr: lin(0, 1, 'DOPPLER', pct), mouth: lin(0, 1, 'BOUCHE', pct), rough: lin(0, 1, 'RUGOSITÉ', pct), air: lin(0, 1, 'AIR', pct)
  };
  const NAPPE = {
    eng: en(['SUPERSAW', 'CORDES PWM', 'CRISTAL', 'DRONE'], 'MOTEUR'), chord: { type: 'enum', lbl: 'ACCORD', dyn: 'chord' },
    inv: int(0, 3, 'RENVERSEMENT', (x) => x), spread: lin(0, 1, 'ÉCART', pct), uni: int(1, 9, 'VOIX', (x) => x), det: lin(0, 50, 'DÉSACCORD', (x) => Math.round(x) + ' ct'),
    width: lin(0, 1, 'LARGEUR', pct), sub: lin(0, 1, 'SUB', pct), mid: lin(0, 1, 'MÉDIUM', pct), tex: lin(0, 1, 'TEXTURE', pct),
    evo: lin(0, 1, 'ÉVOLUTION', pct), evoAmt: lin(0, 1, 'ÉVOL. QTÉ', pct), fbreath: lin(0, 1, 'RESPIRATION', pct), chorus: lin(0, 1, 'CHORUS', pct)
  };
  const FM = {
    alg: en(['4→3→2→1', '(3+4)→2→1', '4→3→1+2→1', '4→(2,3)→1', '2→1 + 4→3', '4→(1,2,3)', '4→3 + 1 + 2', 'ORGUE'], 'ALGORITHME'),
    bright: lin(0, 2, 'BRILLANCE', pct), ks: lin(0, 1, 'SUIVI CLAV.', pct)
  };
  const OPK = {
    ratio: log(0.25, 16, 'RATIO', (x) => x.toFixed(2)), lvl: lin(0, 1, 'NIVEAU', pct), a: log(0.001, 4, 'ATT.', sec), d: log(0.01, 4, 'DEC.', sec),
    s: lin(0, 1, 'SUS.', pct), r: log(0.01, 6, 'REL.', sec), fb: lin(0, 1, 'FEEDBACK', pct), vel: lin(0, 1, 'VÉL.', pct),
    wave: en(['SINUS', 'DEMI', 'ABS', 'QUART'], 'FORME'), det: lin(-50, 50, 'DÉSACC.', (x) => Math.round(x) + ' ct'),
    fix: en(['NON', 'OUI'], 'FIXE'), fhz: log(20, 8000, 'FRÉQ. FIXE', hz)
  };
  for (let o = 1; o <= 4; o++) for (const k in OPK) FM['op' + o + '.' + k] = Object.assign({}, OPK[k], { lbl: 'OP' + o + ' ' + OPK[k].lbl });
  const FX = {
    'bbd.time': lin(0, 1, 'DELAY TEMPS', pct), 'bbd.fb': lin(0, 1, 'DELAY RÉINJ.', pct), 'bbd.tone': lin(0, 1, 'DELAY TON', pct), 'bbd.ret': lin(0, 1, 'DELAY RETOUR', pct),
    'bbd.mrate': lin(0, 1, 'DELAY MOD VIT.', pct), 'bbd.mdepth': lin(0, 1, 'DELAY MOD QTÉ', pct), 'bbd.sync': en(['LIBRE', 'TEMPO'], 'DELAY SYNC'),
    'rev.size': lin(0, 1, 'RÉVERB TAILLE', pct), 'rev.damp': lin(0, 1, 'RÉVERB AMORT.', pct), 'rev.pre': lin(0, 1, 'RÉVERB PRÉ-DÉL.', pct), 'rev.ret': lin(0, 1, 'RÉVERB RETOUR', pct),
    'mst.thr': lin(0, 1, 'COMP SEUIL', pct), 'mst.amt': lin(0, 1, 'COMP QTÉ', pct), 'mst.drive': lin(0, 1, 'DRIVE MASTER', pct), 'mst.vol': lin(0, 1, 'VOL. SORTIE', pct),
    'bus.thr': lin(0, 1, 'BUS BATT. SEUIL', pct), 'bus.amt': lin(0, 1, 'BUS BATT. QTÉ', pct),
    // mastering intelligent : préréglage de mixage + 4 macros dont le nom (et le rôle) dépend du préréglage
    'mstr.on': en(['ARRÊT', 'MARCHE'], 'MASTERING'),
    'mstr.pre': en(((typeof TB !== 'undefined' && TB.mastering) ? TB.mastering.presets : []).map((p) => p.n), 'PRÉRÉGLAGE')
  };
  for (let k = 0; k < 4; k++) {
    const m = { type: 'lin', min: 0, max: 1, def: 0.5, fmt: pct };
    Object.defineProperty(m, 'lbl', { enumerable: true, get: () => { const P = TB.mastering && TB.mastering.presets[TB.S.kit.mstr.pre | 0]; return P ? P.m[k] : 'MACRO ' + (k + 1); } });
    FX['mstr.m' + k] = m;
  }
  // envoi aux effets de jeu (STRAWBERRY / VANILLA) : 8 pistes + retours delay/réverb
  for (let k = 0; k < 9; k++) FX['pfxs.' + k] = en(['DIRECT', 'EFFETS'], k < 8 ? 'ENVOI FX T' + (k + 1) : 'ENVOI FX RETOURS');
  // jeu des effets de jeu : dosage sec/mouillé, douceur d'entrée/sortie, humanisation, grille qui suit le shuffle
  Object.assign(FX, { 'pfxp.mix': Object.assign(lin(0, 1, 'MIX', pct), { def: 0.8 }), 'pfxp.att': Object.assign(lin(0, 1, 'DOUCEUR', (x) => Math.round((0.008 + x * 0.25) * 1000) + ' ms'), { def: 0.35 }),
    'pfxp.hum': Object.assign(lin(0, 1, 'HUMAIN', pct), { def: 0.5 }), 'pfxp.sw': en(['DROIT', 'SHUFFLE'], 'GROOVE') });
  // ---- insert de chaque piste (touche R du SMC, FX de la tranche) : EQ → filtre + LFO → grain → drive → compresseur → sortie ----
  const db18 = (x) => (x > 0.005 ? '+' : '') + (Math.abs(x) < 0.005 ? '0' : (x * 18).toFixed(1)) + ' dB';
  const LFDL = ['1/16', '1/8', '1/4', '1/2', '1 MES.', '2 MES.', '4 MES.'];
  const INS = {
    'fx.lo': lin(-1, 1, 'GRAVE', db18), 'fx.mid': lin(-1, 1, 'MÉDIUM', db18), 'fx.mf': lin(0, 1, 'FRÉQ. MÉD.', (x) => hz(200 * Math.pow(25, x))), 'fx.hi': lin(-1, 1, 'AIGU', db18),
    'fx.flt': lin(-1, 1, 'FILTRE', (x) => (x < -0.01 ? 'PB ' + hz(20000 * Math.pow(60 / 20000, -x)) : x > 0.01 ? 'PH ' + hz(20 * Math.pow(400, x)) : 'NEUTRE')),
    'fx.res': lin(0, 1, 'FILTRE RÉSO', pct), 'fx.lfr': en(LFDL, 'LFO VIT.', [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1]), 'fx.lfd': lin(-1, 1, 'LFO QTÉ', bip),
    'fx.bits': lin(0, 1, 'BITS', (x) => (x < 0.01 ? '24 (—)' : String(Math.round(24 - 21 * x)))), 'fx.sr': lin(0, 1, 'ÉCHANTILLON.', (x) => (x < 0.01 ? '— ' : hz(48000 * Math.pow(800 / 48000, x)))),
    'fx.drv': lin(0, 1, 'DRIVE', (x) => Math.round(x * 36) + ' dB'), 'fx.cmp': lin(0, 1, 'COMPRESSION', pct), 'fx.crel': lin(0, 1, 'COMP. RELÂCHE', (x) => Math.round(20 + x * 780) + ' ms'),
    'fx.out': Object.assign(lin(0, 1, 'SORTIE', (x) => db18((x - 0.5) * 2)), { def: 0.5 })
  };
  const TABLE = { drum: Object.assign({}, DRUM, INS), voix: Object.assign({}, COMMON, VOIX, MIX, INS), animal: Object.assign({}, COMMON, ANIMAL, MIX, INS),
    nappe: Object.assign({}, COMMON, NAPPE, MIX, INS), fm: Object.assign({}, COMMON, FM, MIX, INS) };
  // ---- modules sonores (moteur/module-*.js) : leurs réglages s'ajoutent aux réglages communs ----
  const H = { lin, log, int, en, pct, bip, sec, hz, st, note };
  const MODS = (typeof TB !== 'undefined' && TB.modules) || {};
  for (const id in MODS) TABLE[id] = Object.assign({}, COMMON, MODS[id].ui ? MODS[id].ui(H) : {}, MIX, INS);
  function trackFxPages(i) {
    const drum = TB.S.kit.v[i].type === 'drum';
    return [{ n: 'EFFETS PISTE · EQ · FILTRE', k: ['fx.lo', 'fx.mid', 'fx.mf', 'fx.hi', 'fx.flt', 'fx.res', 'fx.lfr', 'fx.lfd'] },
      { n: 'EFFETS PISTE · GRAIN · COMP', k: ['fx.bits', 'fx.sr', 'fx.drv', 'fx.cmp', 'fx.crel', 'fx.out', drum ? 'send' : 'mix.send', drum ? 'level' : 'mix.level'] }];
  }
  // ---- effets de jeu (16, sur tout le mix) : type de barre et étiquettes ----
  // up = glisser vers le haut augmente · bi = deux effets autour du milieu · st = sections calées sur le tempo
  const PFX = [
    { n: 'CRUSH', t: 'up', f: (x) => hz(16000 * Math.pow(500 / 16000, x)) }, { n: 'PITCH', t: 'bi', hi: '+12', lo: '−12', f: (x) => { const d = (x - 0.5) * 2, m = Math.abs(d) < 0.04 ? 0 : Math.sign(d) * (Math.abs(d) - 0.04) / 0.96 * 12; return (m > 0 ? '+' : '') + m.toFixed(1) + ' dt'; } },
    { n: 'REVERB', t: 'up', f: (x) => 'TAILLE ' + Math.round(x * 100) }, { n: 'STUTTER', t: 'st', L: ['1/2', '1/4', '1/8', '1/16', '1/32', '1/64'] },
    { n: 'FILTER', t: 'bi', hi: 'PASSE-HAUT', lo: 'PASSE-BAS', f: (x) => { const d = (x - 0.5) * 2, m = Math.abs(d) < 0.04 ? 0 : (Math.abs(d) - 0.04) / 0.96; return m ? (d > 0 ? 'PH ' + hz(20 * Math.pow(500, m)) : 'PB ' + hz(20000 * Math.pow(90 / 20000, m))) : 'NEUTRE'; } },
    { n: 'REVERSE', t: 'up', f: (x) => { const l = Math.pow(2, x * 4); return l >= 16 ? '1 MES.' : l >= 8 ? '1/2' : l >= 4 ? '1/4' : l >= 2 ? '1/8' : '1/16'; } },
    { n: 'DIRTY', t: 'up', f: (x) => Math.round(x * 100) + ' %' }, { n: 'COMPRESSOR', t: 'up', f: (x) => Math.round(-12 - x * 28) + ' dB' },
    { n: 'COMB', t: 'up', f: (x) => (1 + x * 19).toFixed(1) + ' ms' }, { n: 'RING', t: 'up', f: (x) => hz(30 * Math.pow(2000 / 30, x)) },
    { n: 'CUTTER', t: 'st', L: ['1 MES.', '1/2', '1/4', '1/8', '1/16', '1/32', '1/64'] }, { n: 'TALKBOX', t: 'up', f: (x) => 'AEIOU'[Math.min(4, Math.round(x * 4))] },
    { n: 'VIBROFLANGE', t: 'bi', hi: 'FLANGER', lo: 'WOBBLE', f: (x) => Math.round(Math.abs(x - 0.5) * 200) + ' %' }, { n: 'DUB', t: 'st', L: ['1/8', '3/16', '1/4', '3/8', '1/2'] },
    { n: 'TEMPO DELAY', t: 'st', L: ['1/16', '1/8', '3/16', '1/4', '3/8', '1/2'] }, { n: 'GATE', t: 'up', f: (x) => 'SEUIL ' + Math.round(-54 + x * 46) + ' dB' }];
  const pfxText = (k, x) => { const d = PFX[k]; return d.t === 'st' ? d.L[Math.min(d.L.length - 1, Math.floor(x * d.L.length))] : d.f(x); };
  // ---- résolutions du pas (quantisation) : durée d'un pas de la piste = 1/16 × DIV / MUL ----
  const RESL = [{ n: '1/64', div: 0, mul: 3 }, { n: '1/32', div: 0, mul: 1 }, { n: '1/24', div: 3, mul: 1 }, { n: '1/16', div: 0, mul: 0 }, { n: '1/12', div: 3, mul: 0 }, { n: '1/8', div: 1, mul: 0 }, { n: '1/4', div: 2, mul: 0 }];
  const DV = [1, 2, 4, 4 / 3, 3 / 2], ML = [1, 2, 3, 4, 8];
  function resOf(T) { const d = DV[T.div] / ML[T.mul]; let b = 0, bd = 1e9; RESL.forEach((r, k) => { const e = Math.abs(Math.log((DV[r.div] / ML[r.mul]) / d)); if (e < bd) { bd = e; b = k; } }); return b; }

  // ---- pages de l'écran d'édition (8 réglages par page) ----
  const P_FILT = ['ftype', 'cut', 'res', 'keytrk', 'atk', 'dec', 'sus', 'rel'];
  const P_MOD = ['envDest', 'envAmt', 'lfoRate', 'lfoWave', 'lfoMode', 'lfoFade', 'lfoDest', 'lfoDepth'];
  const P_VOICE = ['vmode', 'poly', 'glide', 'prio', 'uniN', 'uniDet', 'vel', 'lev'];
  const P_MIX = ['mix.level', 'mix.send', 'mix.drive', 'pan', 'gain', 'img', 'tune', 'root'];
  const opPage = (o) => ['ratio', 'lvl', 'a', 'd', 's', 'r', 'fb', 'vel'].map((k) => 'op' + o + '.' + k);
  function pages(i) {
    const kv = TB.S.kit.v[i], lab = TB.labels(i), main = lab[0].concat(lab[1]);
    if (MODS[kv.type] && MODS[kv.type].pages) return MODS[kv.type].pages({ main, FILT: P_FILT, MOD: P_MOD, VOICE: P_VOICE, MIX: P_MIX });
    switch (kv.type) {
      case 'drum': return [
        { n: 'PRINCIPAL', k: main },
        { n: 'COUCHES', k: ['punch', 'pcurve', 'sat', 'crush', 'var', 'velb', 'ndec', 'ncol'] },
        { n: 'MIX', k: ['cutoff', 'filt', 'drive', 'send', 'level', 'pan', 'choke', 'poly'] }];
      case 'voix': return [{ n: 'PRINCIPAL', k: main }, { n: 'MOTS', k: ['lang', 'lyric', 'cons', 'pos', 'artic', 'loop', 'theme', 'shift'] },
        { n: 'FILTRE · ENV', k: P_FILT }, { n: 'MODULATION', k: P_MOD }, { n: 'VOIX', k: P_VOICE }, { n: 'MIX', k: P_MIX }];
      case 'animal': return [{ n: 'PRINCIPAL', k: main }, { n: 'FILTRE · ENV', k: P_FILT }, { n: 'MODULATION', k: P_MOD }, { n: 'VOIX', k: P_VOICE }, { n: 'MIX', k: P_MIX }];
      case 'nappe': return [{ n: 'PRINCIPAL', k: main }, { n: 'TIMBRE', k: ['inv', 'spread', 'width', 'sub', 'mid', 'tex', 'evoAmt', 'fbreath'] },
        { n: 'FILTRE · ENV', k: P_FILT }, { n: 'MODULATION', k: P_MOD }, { n: 'VOIX', k: P_VOICE }, { n: 'MIX', k: P_MIX }];
      default: return [{ n: 'PRINCIPAL', k: main }, { n: 'OPÉRATEUR 1', k: opPage(1) }, { n: 'OPÉRATEUR 2', k: opPage(2) }, { n: 'OPÉRATEUR 3', k: opPage(3) },
        { n: 'OPÉRATEUR 4', k: opPage(4) }, { n: 'FILTRE · ENV', k: P_FILT }, { n: 'MODULATION', k: P_MOD }, { n: 'MIX', k: P_MIX }];
    }
  }
  const FXPAGES = [
    { n: 'MASTERING', k: ['mstr.on', 'mstr.pre', 'mstr.m0', 'mstr.m1', 'mstr.m2', 'mstr.m3', 'mst.vol', null] },
    { n: 'DELAY BBD', k: ['bbd.time', 'bbd.fb', 'bbd.tone', 'bbd.ret', 'bbd.mrate', 'bbd.mdepth', 'bbd.sync', null] },
    { n: 'RÉVERB · MASTER', k: ['rev.size', 'rev.damp', 'rev.pre', 'rev.ret', 'mst.thr', 'mst.amt', 'mst.drive', 'mst.vol'] },
    { n: 'BUS BATTERIE · RETOURS', k: ['bus.thr', 'bus.amt', 'pfxs.8', null, null, null, null, null] },
    { n: 'ENVOIS AUX EFFETS DE JEU', k: ['pfxs.0', 'pfxs.1', 'pfxs.2', 'pfxs.3', 'pfxs.4', 'pfxs.5', 'pfxs.6', 'pfxs.7'] },
    { n: 'ENVOIS · JEU DES EFFETS', k: ['pfxp.mix', 'pfxp.att', 'pfxp.hum', 'pfxp.sw', null, null, null, null] }];

  // ---- description d'un réglage d'une piste (avec les noms qui dépendent de l'algorithme) ----
  function meta(i, k) {
    const kv = TB.S.kit.v[i], T = TABLE[kv.type], base = T && T[k];
    if (!base) return null;
    const m = Object.assign({}, base);
    if (m.dyn === 'algo') { m.opts = TB.ALGOS.map((a) => a.n.toUpperCase()); }
    else if (m.dyn === 'mode') { m.opts = TB.ALGOS[kv.algo].modes.map((s) => s.toUpperCase()); }
    else if (m.dyn === 'p1' || m.dyn === 'p2') { m.lbl = TB.ALGOS[kv.algo].p[m.dyn === 'p1' ? 0 : 1].toUpperCase(); }
    else if (m.dyn === 'chord') { m.opts = TB.CHORDS_N.map((s) => s.toUpperCase()); }
    if (kv.type === 'animal' && k === 'mode') m.opts = TB.AMODES;
    if (m.dynf) { m.opts = m.dynf(kv); if (!m.opts || !m.opts.length) m.opts = ['—']; }
    return m;
  }
  function fxMeta(path) { return FX[path] || null; }
  // ---- conversions valeur <-> position 0..1 ----
  function count(m) { return m.type === 'enum' ? (m.vals ? m.vals.length : m.opts.length) : m.max - m.min + 1; }
  function to01(m, v) {
    if (v == null || isNaN(v)) v = m.def != null ? m.def : m.type === 'enum' ? 0 : m.min;
    if (m.type === 'enum') { const idx = m.vals ? Math.max(0, m.vals.indexOf(v)) : v; return count(m) > 1 ? idx / (count(m) - 1) : 0; }
    if (m.type === 'log') return Math.log(Math.max(m.min, v) / m.min) / Math.log(m.max / m.min);
    return (v - m.min) / (m.max - m.min);
  }
  function from01(m, x) {
    x = Math.max(0, Math.min(1, x));
    if (m.type === 'enum') { const idx = Math.round(x * (count(m) - 1)); return m.vals ? m.vals[idx] : idx; }
    if (m.type === 'int') return Math.round(m.min + x * (m.max - m.min));
    if (m.type === 'log') return m.min * Math.pow(m.max / m.min, x);
    return m.min + x * (m.max - m.min);
  }
  function fmt(m, v) {
    if (v == null) { if (m.def == null) return '—'; v = m.def; }
    if (m.type === 'enum') { const idx = m.vals ? m.vals.indexOf(v) : v; return (m.opts[idx] != null ? m.opts[idx] : String(v)); }
    return m.fmt ? String(m.fmt(v)) : String(Math.round(v * 100) / 100);
  }
  return { pages, FXPAGES, trackFxPages, meta, fxMeta, to01, from01, fmt, count, note, TABLE, FX, INS, PFX, pfxText, RESL, resOf };
})();
