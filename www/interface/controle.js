/* TAMBOUR·5 — interface : état de l'interface et cibles réglables
 * Tout ce qui se règle (au doigt, au MIDI, au SMC-Mixer) passe par CTRL, avec un identifiant de cible :
 *   p:<piste|sel>:<réglage>   un réglage d'une piste (sel = piste sélectionnée)
 *   lvl:<piste|sel>  cut:<…>  send:<…>  res:<…>   niveau, filtre, envoi, résonance (batterie ou synthé)
 *   slot:<0..7>      le n-ième réglage de la page affichée de la piste sélectionnée
 *   fx:<chemin>      effets (bbd.time, rev.size, mst.vol…)   bpm  shuf  grv   réglages généraux
 *   morph:<p>        position du morphing A → B de la piste · pfxx:<0..15> réglage d'un effet de jeu
 *   actions : play stop playstop rec (● armé, latché) recv (enregistrement à la volée tant qu'on appuie) undo redo  mute:<p> solo:<p> arm:<p> sel:<p|+1|-1> trig:<p>
 *             edit:<p> (piste + son) trkfx:<p|sel> (effets de la piste) tab:<écran> pg:<mix|edit|seq|pas|clav|fx|morph|reg|+1|-1> (page commune écran + SMC, voir pages.js)
 *             transp:<+1|-1|+12|-12|0>  seqslot:<0..15> (jouer une des 16 séquences)
 *             rstyle:<p> rfull:<p> rpat:<p> preset:<p>:<+1|-1> page:<+1|-1> seqpage:<0..3|+1|-1> fxmode reset:<cible>
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const ST = {
  tab: 'pistes', sel: 5, smc: 'ecran', page: 0, fxMode: false, seqPage: 0,
  userMute: [0, 0, 0, 0, 0, 0, 0, 0], solo: [0, 0, 0, 0, 0, 0, 0, 0], arm: [0, 0, 0, 0, 0, 0, 0, 0],
  rec: 0, recHold: 0, shift: 0, layer: 'mix', fxView: 'bars', fxEng: 0, barBas: true, stepWin: 0, stepLast: -1, pfxPage: 0, pfxHold: false, ctrls: {}, ledMode: 'notes', ledHold: 150, stepRow: 0, metro: { mode: 0, vol: 0.6, pref: 1 },
  mpage: 'mix', stepEnc: 0, mixBank: 0, learnMode: false, tips: false,
  kbZone: 1, kbPin: 0, auTool: 0, auView: [0, 0, 0, 0, 0, 0, 0, 0], auLane: [null, null, null, null, null, null, null, null],
  styles: [], chars: [], smcNames: {}, light: false, autoSmc: true, smcProfile: true, smcSwap: false, clockIn: 0, clockOut: false,
  pos: [-1, -1, -1, -1, -1, -1, -1, -1], flash: [0, 0, 0, 0, 0, 0, 0, 0], regSection: 'midi',
  listeners: [], dirty: false
};
const CTRL = (() => {
  'use strict';
  let DEF = null;
  const DIVS = [1, 2, 4, 4 / 3, 3 / 2], MULS = [1, 2, 3, 4, 8];
  const G = {
    bpm: { type: 'int', min: 40, max: 240, lbl: 'TEMPO', fmt: (x) => Math.round(x) + ' BPM' },
    shuf: { type: 'lin', min: 0, max: 1, lbl: 'SHUFFLE', fmt: (x) => Math.round(x * 100) + ' %' },
    grv: { type: 'lin', min: 0, max: 1, lbl: 'GROOVE', fmt: (x) => Math.round(x * 100) + ' %' }
  };
  const emit = (what, id) => { for (const f of ST.listeners) try { f(what, id); } catch (e) { console.error(e); } };
  const track = (a) => (a === 'sel' || a == null ? ST.sel : +a);
  // cibles ajoutées par les écrans de la nouvelle interface : préfixe → { meta(a), get(a), set(a, v) } ou { fire(r, on), label(r) }
  const EXT = Object.create(null);
  function resolve(id) {
    if (!id) return null;
    const a = String(id).split(':');
    switch (a[0]) {
      case 'p': return { kind: 'p', i: track(a[1]), key: a.slice(2).join(':') };
      case 'lvl': case 'cut': case 'send': case 'res': {
        // « res:-1 » / « res:+1 » ne sont pas des réglages de piste mais les ACTIONS « RÉSOLUTION ◀ / ▶ » (modes.js) :
        // sans ce garde, resolve() lisait une piste inexistante (kit.v[-1].type) et levait une TypeError à chaque image.
        if (a[0] === 'res' && /^[+-]/.test(String(a[1] == null ? '' : a[1]))) return { kind: 'act', name: 'res', arg: a[1], arg2: a[2], a };
        const i = track(a[1]), kv = TB.S.kit.v[i];
        if (!kv) return null;                       // piste inexistante (identifiant périmé) : cible ignorée au lieu de lever
        const drum = kv.type === 'drum', md = TB.modules && TB.modules[kv.type], al = (md && md.alias) || {};
        const key = { lvl: drum ? 'level' : 'mix.level', cut: drum ? 'cutoff' : al.cut || 'cut', send: drum ? 'send' : 'mix.send', res: drum ? null : al.res || 'res' }[a[0]];
        return key ? { kind: 'p', i, key } : null;
      }
      case 'slot': {
        if (ST.fxMode === 2) { const pg = PARAMS.trackFxPages(ST.sel), key = pg[Math.min(ST.page, pg.length - 1)].k[+a[1]]; return key ? { kind: 'p', i: ST.sel, key } : null; }
        if (ST.fxMode) { const pg = PARAMS.FXPAGES[Math.min(ST.page, PARAMS.FXPAGES.length - 1)], k = pg.k[+a[1]]; return k ? { kind: 'fx', path: k } : null; }
        const pgs = PARAMS.pages(ST.sel), pg = pgs[Math.min(ST.page, pgs.length - 1)], key = pg.k[+a[1]];
        return key ? { kind: 'p', i: ST.sel, key } : null;
      }
      case 'fx': return { kind: 'fx', path: a[1] };
      // [ÉCRAN AMBRE] molettes de séquence : sq:0–7 = longueur, résolution, sens, décalage de la piste, puis proba, ratchet, durée, accent du dernier pas touché
      case 'ly': return { kind: 'ly', n: Math.max(0, Math.min(2, +a[1] | 0)) };
      case 'sq': case 'sn': return typeof MODES !== 'undefined' && MODES.encSet ? { kind: 'sq', set: a[0] === 'sq', n: Math.max(0, Math.min(7, +a[1] | 0)) } : null;
      // [DJ] crossfader, sa courbe, pitch et volume des platines (dj:xf, dj:curve, dj:pitch:0|1, dj:vol:0|1) : apprenables au MIDI (Mixfader, SMC…)
      case 'dj': return ['xf', 'curve', 'pitch', 'vol'].includes(a[1]) && TB.dj ? { kind: 'dj', key: a[1], k: a[2] == null ? 0 : Math.max(0, Math.min(1, +a[2] | 0)) } : null;
      case 'bpm': case 'shuf': case 'grv': return { kind: 'g', key: a[0] };
      case 'morph': return { kind: 'm', i: track(a[1]) };
      case 'pfxx': return { kind: 'pf', k: Math.max(0, Math.min(15, +a[1] | 0)) };
      case 'mac': return { kind: 'mc', i: track(a[1]), k: Math.max(0, Math.min(3, +a[2] | 0)) };
      default: {
        // [NOUVELLE INTERFACE] cibles déclarées par un écran (CTRL.ext) : réglages (meta/get/set) ou actions (fire)
        const X = EXT[a[0]];
        if (X) return X.meta ? { kind: 'x', x: X, a, key: String(id) } : { kind: 'act', name: a[0], arg: a[1], arg2: a[2], x: X, a };
        return { kind: 'act', name: a[0], arg: a[1], arg2: a[2] };
      }
    }
  }
  function meta(r) {
    if (!r) return null;
    if (r.kind === 'p') return PARAMS.meta(r.i, r.key);
    if (r.kind === 'fx') return PARAMS.fxMeta(r.path);
    if (r.kind === 'g') return G[r.key];
    if (r.kind === 'm') return { type: 'lin', min: 0, max: 1, lbl: 'MORPH A → B', fmt: (x) => (x < 0.02 ? 'A' : x > 0.98 ? 'B' : Math.round(x * 100) + ' %') };
    if (r.kind === 'pf') return { type: 'lin', min: 0, max: 1, lbl: 'FX ' + TB.pfx.names[r.k], fmt: (x) => PARAMS.pfxText(r.k, x) };
    if (r.kind === 'ly') { const L = TB.couches.get(ST.sel, ST.edLay | 0); return r.n > 2 ? null : { type: 'lin', min: 0, max: 1, lbl: ['QUAND', '1 TOUR SUR N', 'HASARD'][r.n], fmt: () => [TB.couches.W[L.w], 'N = ' + L.n, L.p + ' %'][r.n] }; }
    if (r.kind === 'sq') { const E = MODES.encSet(r.set)[r.n]; return E ? { type: 'lin', min: 0, max: 1, lbl: E.l(), fmt: () => E.v() } : null; }
    if (r.kind === 'dj') { const D = 'AB'[r.k];
      if (r.key === 'xf') return { type: 'lin', min: 0, max: 1, lbl: 'CROSSFADER', fmt: (x) => (x < 0.02 ? 'A' : x > 0.98 ? 'B' : Math.round(x * 100) + ' %'), def: 0.5 };
      // [COURBE] largeur de la coupure : 0 = DOUCE (puissance constante), 1 = SCRATCH (coupure nette, comme avant)
      if (r.key === 'curve') return { type: 'lin', min: 0, max: 1, lbl: 'COURBE DU CROSSFADER', fmt: (x) => (x < 0.005 ? 'DOUCE' : x > 0.995 ? 'SCRATCH' : Math.round(x * 100) + ' %'), def: 1 };
      if (r.key === 'pitch') { const R = TB.dj.range; return { type: 'lin', min: -R, max: R, lbl: 'PITCH ' + D, fmt: (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + ' %', def: 0 }; }
      return { type: 'lin', min: 0, max: 1, lbl: 'VOLUME ' + D, fmt: (x) => Math.round(x * 100) + ' %', def: 1 }; }
    if (r.kind === 'mc') return { type: 'lin', min: 0, max: 1, lbl: 'MACRO ' + (r.k + 1) + ' ' + MACRO.name(r.i, r.k), fmt: (x) => Math.round(x * 100) + ' %', def: 0.5 };
    if (r.kind === 'x') return r.x.meta(r.a);
    return null;
  }
  function getV(r) {
    if (r.kind === 'p') return TB.getParam(r.i, r.key);
    if (r.kind === 'fx') { const [x, y] = r.path.split('.'); return TB.S.kit[x][y]; }
    if (r.kind === 'm') return MORPH.get(r.i);
    if (r.kind === 'pf') return TB.pfx.x[r.k];
    if (r.kind === 'mc') return MACRO.get(r.i, r.k);
    if (r.kind === 'ly') { const L = TB.couches.get(ST.sel, ST.edLay | 0); return [L.w / 7, (L.n - 2) / 14, L.p / 100][r.n] || 0; }
    if (r.kind === 'sq') { const E = MODES.encSet(r.set)[r.n]; return E ? Math.max(0, Math.min(1, E.x())) : 0; }
    if (r.kind === 'dj') return r.key === 'xf' ? TB.dj.xf : r.key === 'curve' ? TB.dj.cut : r.key === 'pitch' ? TB.dj.deck(r.k).pitch : TB.dj.deck(r.k).vl;
    if (r.kind === 'x') return r.x.get(r.a);
    if (r.key === 'bpm') return TB.S.bpm;
    if (r.key === 'shuf') return TB.S.pat.shuf;
    if (r.key === 'grv') return TB.S.pat.grv;
  }
  function setV(r, v) {
    if (r.kind === 'p') {
      TB.setParam(r.i, r.key, v);
      if (r.key === 'algo') { const kv = TB.S.kit.v[r.i]; if (kv.mode >= TB.ALGOS[v].modes.length) TB.setParam(r.i, 'mode', 0); }
      return;
    }
    if (r.kind === 'fx') { TB.setFx(r.path, v); return; }
    if (r.kind === 'm') { MORPH.set(r.i, v); return; }
    if (r.kind === 'pf') { PFXC.move(r.k, v); return; }
    if (r.kind === 'mc') { MACRO.set(r.i, r.k, v); return; }
    if (r.kind === 'ly') { const o = [{ w: Math.round(v * 7) }, { n: Math.round(2 + v * 14) }, { p: Math.round(v * 100) }][r.n]; if (o) TB.couches.set(ST.sel, ST.edLay | 0, o); return; }
    if (r.kind === 'sq') { const E = MODES.encSet(r.set)[r.n]; if (!E) return; let g = 0, x = E.x(); while (g++ < 64 && Math.abs(v - x) > 0.5 / 64) { E.d(v > x ? 1 : -1); const y = E.x(); if (y === x) break; if ((v - y) * (v - x) < 0) { if (Math.abs(v - y) > Math.abs(v - x)) E.d(v > y ? 1 : -1); break; } x = y; } CTRL.emit('pattern', ST.sel); return; }
    if (r.kind === 'dj') { if (r.key === 'xf') TB.dj.setXf(v); else if (r.key === 'curve') TB.dj.setCut(v); else if (r.key === 'pitch') TB.dj.pitch(r.k, v); else TB.dj.vol(r.k, v); return; }
    if (r.kind === 'x') { r.x.set(r.a, v); return; }
    if (r.key === 'bpm') TB.setBpm(v); else if (r.key === 'shuf') TB.S.pat.shuf = v; else if (r.key === 'grv') TB.S.pat.grv = v;
  }
  function getPath(o, k) { const ks = k.split('.'); if (ks.length === 2) { const m = ks[0].match(/^op(\d)$/); if (m) return o.ops[+m[1] - 1][ks[1]]; return o[ks[0]][ks[1]]; } return o[k]; }
  function defaultOf(r) {
    if (!DEF) DEF = TB.defaults.kit();
    if (r.kind === 'p') { const kv = DEF.v[r.i]; if (kv.type === 'drum') return r.key in kv ? kv[r.key] : kv.p[r.key]; if (r.key.startsWith('mix.')) return kv.mix[r.key.slice(4)]; if (r.key === 'root') return kv.root; return getPath(kv.p, r.key); }
    if (r.kind === 'fx') { const [x, y] = r.path.split('.'); return DEF[x][y]; }
    return { bpm: 120, shuf: 0, grv: 0 }[r.key];
  }
  // ---- validation des modifications (annuler / rétablir) ----
  let commitT = 0;
  function commitSoon(ms) { clearTimeout(commitT); commitT = setTimeout(() => { TB.commit(); TB.save(); saveSoon(); }, ms == null ? 450 : ms); }
  const api = {
    resolve, meta: (id) => meta(resolve(id)),
    isAction: (id) => { const r = resolve(id); return !!r && r.kind === 'act'; },
    get: (id) => { const r = resolve(id); return r && r.kind !== 'act' ? getV(r) : null; },
    get01(id) { const r = resolve(id), m = meta(r); if (!m) return 0; return PARAMS.to01(m, getV(r)); },
    set01(id, x, src) {
      const r = resolve(id), m = meta(r); if (!m) return;
      const v = PARAMS.from01(m, x); if (v === getV(r)) return;
      setV(r, v);
      if (src !== 'auto' && typeof AUTO !== 'undefined' && r.kind !== 'm' && r.kind !== 'pf' && r.kind !== 'x') AUTO.touch(id, r, PARAMS.to01(m, v), src);
      if (src !== 'auto') ST.lastTouch = { id, t: performance.now() };
      if (src !== 'midi' && typeof MIDI !== 'undefined') MIDI.uncatch(r);
      emit('value', id); if (src === 'midi') commitSoon(600);
    },
    setValue(id, v) { const r = resolve(id); if (!r || r.kind === 'act') return; setV(r, v); emit('value', id); commitSoon(); },
    nudge(id, d) { this.set01(id, this.get01(id) + d, 'midi'); },
    text(id) { const r = resolve(id), m = meta(r); return m ? PARAMS.fmt(m, getV(r)) : ''; },
    label(id) {
      const r = resolve(id); if (!r) return '—';
      if (r.kind === 'act') return actLabel(r);
      const m = meta(r); if (!m) return '—';
      return (r.kind === 'p' || r.kind === 'mc' ? 'T' + (r.i + 1) + ' ' + TB.NAMES[r.i] + ' · ' : '') + m.lbl;
    },
    reset(id) { const r = resolve(id); if (!r || r.kind === 'act') return; let d = defaultOf(r); if (d == null) { const m = meta(r); d = m && m.def; } if (d == null) return; setV(r, d); emit('value', id); commitSoon(); },
    gestureEnd() { if (typeof AUTO !== 'undefined') AUTO.release(); commitSoon(80); },
    // déclarer des cibles (réglages ou actions) pour le MIDI learn et le SMC : CTRL.ext('smp', { meta, get, set }) ou CTRL.ext('ech', { fire, label })
    ext(prefix, def) { EXT[prefix] = def; },
    fire, emit, commitSoon, DIVS, MULS
  };
  function actLabel(r) {
    if (r.x) return r.x.label ? r.x.label(r) : r.name.toUpperCase();
    const t = r.arg != null && !isNaN(+r.arg) ? ' T' + (+r.arg + 1) : '';
    const L = { play: 'LECTURE', stop: 'STOP', playstop: 'LECTURE / STOP', rec: 'ENREGISTREMENT ● (ARMÉ)', recv: 'ENREGISTREMENT À LA VOLÉE (TENIR)', metro: 'MÉTRONOME', shift: 'SHIFT', edit: 'CARRÉ : PISTE + SON', trkfx: 'EFFETS DE LA PISTE', tab: 'ÉCRAN',
      layer: 'PAGE', pg: 'PAGE', win: 'FENÊTRE DU PAS À PAS', res: 'RÉSOLUTION DU PAS', rot: 'DÉCALER LA PISTE', len: 'LONGUEUR', double: 'DOUBLER LES MOTIFS', pfxpage: 'PAGE DES EFFETS DE JEU', pfxs: 'ENVOI AUX EFFETS DE JEU', pfxhold: 'HOLD DES EFFETS', pfxkill: 'COUPER LES EFFETS', mem: 'MÉMOIRE', transp: 'TRANSPOSER', seqslot: 'SÉQUENCE', undo: 'ANNULER', redo: 'RÉTABLIR', mute: 'SOURDINE', solo: 'SOLO',
      arm: 'ENREGISTREMENT', kbpin: 'CLAVIER ÉPINGLÉ', sel: 'SÉLECTION', trig: 'JOUER', rstyle: 'SON DANS LE STYLE', rfull: 'SON ALÉATOIRE', rpat: 'MOTIF ALÉATOIRE', preset: 'PRESET',
      page: 'PAGE D’ÉDITION', seqpage: 'PAGE DU SÉQUENCEUR', fxmode: 'PAGE EFFETS', reset: 'VALEUR PAR DÉFAUT' };
    if (r.name === 'seqslot') return r.arg === '+1' || r.arg === '-1' ? 'SÉQUENCE ' + (r.arg === '+1' ? 'SUIVANTE' : 'PRÉCÉDENTE') : 'JOUER LA SÉQUENCE ' + ((+r.arg | 0) + 1);
    if (r.name === 'tab') return 'ÉCRAN ' + String(r.arg || '').toUpperCase();
    // [COURBE] action du bouton HAMSTER de l'écran DJ, apprenable comme les autres
    if (r.name === 'djinv') return 'INVERSER LE CROSSFADER';
    if (/^dj/.test(r.name)) { const D = ' ' + 'AB'[+r.arg | 0];
      if (r.name === 'djpad') return 'PAD ' + ((+r.arg2 | 0) + 1) + D; if (r.name === 'djmode') return 'MODE DES PADS ' + ['HOT CUE', 'BOUCLE', 'ROLL', 'PATTERNS', 'CLAVIER', 'FX', 'COUCHES'][+r.arg2 | 0] + D;
      // [GRILLE] les commandes de la grille intelligente de chaque platine (noms CTRL de la règle 8)
      if (r.name === 'djtap') return 'TAP LE TEMPO' + D;
      if (r.name === 'djbpm') { const db = parseFloat(r.arg2) || 0; return 'TEMPO ' + (db > 0 ? '+' : '') + String(db).replace('.', ',') + ' BPM' + D; }
      if (r.name === 'djnudge') return ((+r.arg2 | 0) < 0 ? 'RETENIR LE DISQUE (TENIR)' : 'POUSSER LE DISQUE (TENIR)') + D;
      if (r.name === 'djstart') return 'DÉBUT DE MESURE (MARQUEUR)' + D;
      if (r.name === 'djbar') return 'TEMPS FORT DE LA MESURE ' + ((+r.arg2 | 0) < 0 ? '−1' : '+1') + D;
      if (r.name === 'djquant') return 'QUANTISATION ' + ((TB.dj && TB.dj.QN) ? (TB.dj.QN[+r.arg2 | 0] || '') : (+r.arg2 | 0)) + D;
      if (r.name === 'djhalf') return 'TEMPO ×½ (DEMI-TEMPS)' + D;
      if (r.name === 'djdouble') return 'TEMPO ×2 (DOUBLE TEMPS)' + D;
      if (r.name === 'djgrid') return 'GRILLE : DÉBUT, TEMPS FORT, QUANTISATION' + D;
      if (r.name === 'djgridreset') return 'GRILLE DE L’ANALYSE' + D;
      return { djplay: 'LECTURE', djcue: 'CUE', djsync: 'SYNC', djsrc: 'SOURCE VINYLE / INTERNE', djfollow: 'TAMBOUR SUIT LA PLATINE' }[r.name] + D; }
    if (r.name === 'pfxs') return +r.arg === 8 ? 'ENVOI DES RETOURS AUX EFFETS DE JEU' : 'ENVOI AUX EFFETS DE JEU' + t;
    if (r.name === 'pfx') return 'EFFET DE JEU ' + (TB.pfx.names[+r.arg | 0] || '') + ' (TENIR)';
    if (r.name === 'layer') return { pas: 'PAGE PAS À PAS', save: 'PAGE RÉGLAGES', morph: 'PAGE MORPHING' }[r.arg] || 'PAGE';
    if (r.name === 'pg') return r.arg === '+1' ? 'PAGE SUIVANTE' : r.arg === '-1' ? 'PAGE PRÉCÉDENTE' : 'PAGE ' + (typeof PAGES !== 'undefined' ? PAGES.name(r.arg) : r.arg);
    if (r.name === 'transp') return 'TRANSPOSER ' + (r.arg === '0' ? '(ANNULER)' : r.arg);
    return (L[r.name] || r.name.toUpperCase()) + t + (r.name === 'preset' || r.name === 'page' ? ' ' + (r.arg2 || r.arg) : '');
  }
  // ---- actions (boutons) ----
  const held = new Map();
  // vel : vélocité (0–1) d'une note MIDI apprise ou d'un pad touché ; absente = jeu par défaut
  function fire(id, on, vel) {
    const r = resolve(id); if (!r || r.kind !== 'act') return;
    const i = r.arg != null && !isNaN(+r.arg) ? +r.arg : ST.sel;
    if (r.x) { r.x.fire(r, on, vel); if (on !== false) { emit('state', id); saveSoon(); } return; }
    if (on === false) {
      if (r.name === 'trig') release(i);
      else if (r.name === 'recv') { ST.recHold = 0; if (typeof AUTO !== 'undefined') AUTO.endRec(); emit('state', id); }
      else if (r.name === 'shift') { ST.shift = 0; emit('state', id); }
      else if (r.name === 'pfx' && typeof PFXC !== 'undefined') { PFXC.release(Math.max(0, Math.min(15, +r.arg | 0))); emit('state', id); }
      else if (r.name === 'djpad') TB.dj.pad(+r.arg | 0, +r.arg2 | 0, false);   // [DJ] ROLL : relâcher le pad reprend la lecture
      else if (r.name === 'djnudge') TB.dj.bend(+r.arg | 0, 0);   // [GRILLE] ◀ / ▶ relâchés : la platine reprend sa vitesse
      return;
    }
    if (typeof MODES !== 'undefined' && MODES.act(r, on)) { emit('state', id); saveSoon(); return; }
    switch (r.name) {
      case 'recv': ST.recHold = 1; if (!TB.playing) { TB.play(); } break;
      case 'metro': { const M = ST.metro; M.mode = M.mode ? 0 : (M.pref || 1); TB.metro.set(M); if (typeof UI !== 'undefined') UI.toast(M.mode ? 'MÉTRONOME ' + (M.mode === 2 ? 'PENDANT L’ENREGISTREMENT' : 'ALLUMÉ') : 'MÉTRONOME ÉTEINT'); break; }
      case 'shift': ST.shift = on === 'toggle' ? (ST.shift ? 0 : 1) : 1; break;
      case 'tab': if (typeof UI !== 'undefined') UI.show(r.arg); break;
      case 'edit': select(i); ST.fxMode = 0; ST.page = 0; if (ST.tab === 'reglages' && typeof UI !== 'undefined') UI.show('pistes'); break;
      case 'trkfx': { const was = ST.fxMode === 2 && ST.sel === i; select(i); ST.fxMode = was ? 0 : 2; ST.page = 0; if (!was && typeof UI !== 'undefined') UI.toast('EFFETS DE LA PISTE T' + (i + 1) + ' ' + TB.NAMES[i] + ' · LES 8 MOLETTES LES RÈGLENT'); break; }
      case 'play': TB.play(); break;
      case 'stop': TB.stop(); ST.pos.fill(-1); if (typeof AUTO !== 'undefined') AUTO.clearHist(); break;
      case 'playstop': if (TB.playing) { TB.stop(); ST.pos.fill(-1); if (typeof AUTO !== 'undefined') AUTO.clearHist(); } else TB.play(); break;
      case 'rec': ST.rec = ST.rec ? 0 : 1; if (!ST.rec && typeof AUTO !== 'undefined') AUTO.endRec();
        if (typeof UI !== 'undefined') UI.toast(ST.rec ? (TB.playing ? '● ENREGISTREMENT : NOTES ET GESTES' : '● ARMÉ · ▶ OU UNE NOTE LANCE L’ENREGISTREMENT') : 'ENREGISTREMENT ARRÊTÉ'); break;
      case 'transp': { if (r.arg === '0') TB.transpose.reset(); else TB.transpose.by(+r.arg || 0); TB.save(); const v = TB.transpose.get(); if (typeof UI !== 'undefined') UI.toast('TRANSPOSITION ' + (v > 0 ? '+' : '') + v); break; }
      case 'seqslot': TB.bank.load(Math.max(0, Math.min(15, +r.arg | 0)), true); syncMutesFromUI(); break;
      case 'undo': if (TB.undo()) { syncFromPattern(); TB.save(); } break;
      case 'redo': if (TB.redo()) { syncFromPattern(); TB.save(); } break;
      case 'mute': ST.userMute[i] = ST.userMute[i] ? 0 : 1; applyMutes(); commitSoon(); if (typeof AUTO !== 'undefined') AUTO.touchAct('mute:' + i, i, ST.userMute[i]); break;
      case 'solo': ST.solo[i] = ST.solo[i] ? 0 : 1; applyMutes(); if (typeof AUTO !== 'undefined') AUTO.touchAct('solo:' + i, i, ST.solo[i]); break;
      case 'arm': ST.arm[i] = ST.arm[i] ? 0 : 1; break;
      // CLAVIER (bouton physique) : le clavier en bandeau sur tous les écrans, sans page à part
      case 'kbpin': ST.kbPin = ST.kbPin ? 0 : 1; if (typeof UI !== 'undefined') UI.toast(ST.kbPin ? 'CLAVIER ÉPINGLÉ' : 'CLAVIER RANGÉ'); break;
      // ▲ ▼ : piste suivante / précédente ; en 4 PISTES, seulement parmi les pistes qui tournent
      case 'sel': { const A = TB.pistes.actives, d = r.arg === '+1' ? 1 : r.arg === '-1' ? 7 : 0; let n = d ? (ST.sel + d) % 8 : i;
        if (d) for (let g = 0; g < 8 && !A[n]; g++) n = (n + d) % 8; select(n); break; }
      case 'trig': trigger(i, vel); break;
      case 'rstyle': TB.random.style(i, ST.styles[i], ST.chars[i]); audition(i); break;
      case 'rfull': TB.random.full(i, ST.styles[i], ST.chars[i]); audition(i); break;
      case 'rpat': TB.random.pattern(i); break;
      case 'preset': presetStep(i, r.arg2 === '-1' ? -1 : 1); break;
      case 'page': { const n = ST.pageN ? ST.pageN : ST.fxMode === 2 ? PARAMS.trackFxPages(ST.sel).length : ST.fxMode ? PARAMS.FXPAGES.length : PARAMS.pages(ST.sel).length; ST.page = (ST.page + (r.arg === '-1' ? -1 : 1) + n) % n; break; }
      case 'seqpage': ST.seqPage = r.arg === '+1' ? (ST.seqPage + 1) % 4 : r.arg === '-1' ? (ST.seqPage + 3) % 4 : Math.max(0, Math.min(3, +r.arg | 0)); ST.follow = false; break;
      case 'fxmode': ST.fxMode = !ST.fxMode; ST.page = 0; break;
      case 'pfxs': { const k = Math.max(0, Math.min(8, +r.arg | 0)), on = !TB.S.kit.pfxs[k]; TB.pfx.send(k, on); commitSoon();
        if (typeof UI !== 'undefined') UI.toast((k < 8 ? 'T' + (k + 1) + ' ' + TB.NAMES[k] : 'RETOURS DELAY · RÉVERB') + (on ? ' → EFFETS DE JEU' : ' : DIRECT (SANS EFFETS DE JEU)')); break; }
      case 'reset': api.reset(id.slice(6)); return;
      // [DJ] platines A (0) et B (1) : lecture, cue, sync, source, pads (djpad:platine:pad), mode des pads, TAMBOUR SUIT
      case 'djplay': TB.dj.play(+r.arg | 0); break;
      case 'djinv': TB.dj.ham(); if (typeof UI !== 'undefined') UI.toast(TB.dj.hamster ? 'CROSSFADER INVERSÉ (HAMSTER)' : 'CROSSFADER NORMAL'); break;
      case 'djcue': TB.dj.cue(+r.arg | 0); break;
      case 'djsync': TB.dj.sync(+r.arg | 0); break;
      case 'djsrc': { const k = +r.arg | 0; TB.dj.src(k, TB.dj.deck(k).src ? 0 : 1); break; }
      case 'djfollow': TB.dj.follow(+r.arg | 0); break;
      case 'djpad': TB.dj.pad(+r.arg | 0, +r.arg2 | 0, true); break;
      case 'djmode': TB.dj.padMode(+r.arg | 0, +r.arg2 | 0); break;
      // [GRILLE] la grille intelligente de chaque platine : TAP, ±BPM, ◀ / ▶ (tenue), début de mesure, temps fort,
      // quantisation, interprétation ½ / ×2, bulle GRILLE, retour à la grille de l'analyse. Tout est nommé (règle 8).
      case 'djtap': TB.dj.tap(+r.arg | 0); break;
      case 'djbpm': { const k = +r.arg | 0, d = TB.dj.deck(k), db = parseFloat(r.arg2); if (d.n && isFinite(db)) TB.dj.setBpm(k, (d.bpm || 120) + db); break; }
      case 'djnudge': TB.dj.bend(+r.arg | 0, (+r.arg2 | 0) < 0 ? -1 : 1); break;
      case 'djstart': { const k = +r.arg | 0; TB.dj.startMarker(k); if (typeof UI !== 'undefined') UI.toast('PLATINE ' + 'AB'[k] + ' · DÉBUT DE MESURE AU POINT DE LECTURE'); break; }
      case 'djbar': TB.dj.bar(+r.arg | 0, (+r.arg2 | 0) < 0 ? -1 : 1); break;
      case 'djquant': { const k = +r.arg | 0, q = Math.max(0, Math.min(4, +r.arg2 | 0)); TB.dj.setQuant(k, q); if (typeof UI !== 'undefined') UI.toast('PLATINE ' + 'AB'[k] + ' · QUANTISATION ' + TB.dj.QN[q]); break; }
      case 'djhalf': TB.dj.tempoX(+r.arg | 0, 0.5); break;
      case 'djdouble': TB.dj.tempoX(+r.arg | 0, 2); break;
      case 'djgrid': if (typeof DJUI !== 'undefined' && DJUI.gridMenu) DJUI.gridMenu(+r.arg | 0); break;
      case 'djgridreset': { const k = +r.arg | 0; TB.dj.gridReset(k); if (typeof UI !== 'undefined') UI.toast('PLATINE ' + 'AB'[k] + ' · GRILLE DE L’ANALYSE'); break; }
    }
    emit('state', id); saveSoon();
  }
  function select(n) {
    const old = ST.sel; if (n === old) return;
    ST.sel = n; ST.page = 0; ST.fxMode = false;
    if (TB.S.midi.mode === 0) { TB.S.midi.target = n; if (typeof MIDI !== 'undefined') MIDI.retarget(old, n); }
  }
  function syncMutesFromUI() { applyMutes(); }
  function applyMutes() {
    const anySolo = ST.solo.some((x) => x);
    TB.S.pat.t.forEach((T, i) => { T.mute = ST.userMute[i] || (anySolo && !ST.solo[i]) ? 1 : 0; });
  }
  function syncFromPattern() {
    // après annuler / chargement : les sourdines du motif redeviennent les sourdines de l'interface
    ST.solo.fill(0); TB.S.pat.t.forEach((T, i) => { ST.userMute[i] = T.mute ? 1 : 0; });
    emit('all');
  }
  function audition(i) {
    const kv = TB.S.kit.v[i]; if (!TB.ctx) return;
    if (kv.type === 'drum') TB.hit(i, 0.95); else { const n = TB.tonal.stepNote(i, 0); TB.noteOn(i, n, 0.85); setTimeout(() => TB.noteOff(i, n), 650); }
  }
  // JOUER une piste : avec la vélocité du contrôleur MIDI quand il y en a une
  function trigger(i, vel) {
    const kv = TB.S.kit.v[i]; if (!TB.ctx) return;
    if (kv.type === 'drum') { const v = vel == null ? 0.95 : vel; TB.hit(i, v); record(i, null, v, true); }
    else { const v = vel == null ? 0.85 : vel; if (held.has(i)) TB.noteOff(i, held.get(i)); const n = TB.tonal.stepNote(i, 0); held.set(i, n); TB.noteOn(i, n, v); record(i, null, v, true); }
  }
  function release(i) { if (held.has(i)) { TB.noteOff(i, held.get(i)); held.delete(i); } }
  function presetStep(i, dir) {
    const kv = TB.S.kit.v[i], md = TB.modules && TB.modules[kv.type];
    // modules : ◀ ▶ PRESET = échantillon suivant (ÉCHANTILLONS) ou preset suivant (TB-303…)
    if (md) {
      if (md.step) { TB.commit(); if (md.step(kv, dir)) { TB.commit(); TB.save(); audition(i); } return; }
      const L = TB.preset.list(kv.type); if (!L.length) return; const n = L[(L.indexOf(kv.preset) + dir + L.length) % L.length]; TB.preset.module(i, n); audition(i); return;
    }
    if (kv.type === 'drum') { const n = TB.ALGOS.length, a = (kv.algo + dir + n) % n; TB.setParam(i, 'algo', a); TB.setParam(i, 'mode', 0); TB.commit(); audition(i); return; }
    if (kv.type === 'voix' || kv.type === 'animal') {
      const list = TB.preset.list(kv.type), k = list.indexOf(kv.preset), n = list[(k + dir + list.length) % list.length];
      if (kv.type === 'voix') TB.preset.voix(i, n); else TB.preset.animal(i, n); audition(i); return;
    }
    if (kv.type === 'fm') { TB.setParam(i, 'alg', (((kv.p.alg | 0) + dir) % 8 + 8) % 8); TB.commit(); audition(i); return; }
    TB.setParam(i, 'eng', (((kv.p.eng | 0) + dir) % 4 + 4) % 4); TB.commit(); audition(i);
  }
  api.presetName = (i) => {
    const kv = TB.S.kit.v[i], md = TB.modules && TB.modules[kv.type];
    if (md) return md.desc ? md.desc(kv) : (kv.preset || md.n + (kv.style ? ' · ' + kv.style.toUpperCase() : ''));
    if (kv.type === 'drum') return TB.ALGOS[kv.algo].n.toUpperCase() + ' · ' + (TB.ALGOS[kv.algo].modes[kv.mode] || '').toUpperCase();
    if (kv.type === 'voix' || kv.type === 'animal') return kv.preset || (kv.style ? 'STYLE ' + kv.style.toUpperCase() : (kv.type === 'animal' ? TB.AMODES[kv.p.mode | 0] : 'VOIX LIBRE'));
    if (kv.type === 'fm') return 'FM · ALGO ' + ((kv.p.alg | 0) + 1);
    return ['SUPERSAW', 'CORDES PWM', 'CRISTAL', 'DRONE'][kv.p.eng | 0] + ' · ' + TB.CHORDS_N[kv.p.chord | 0].toUpperCase();
  };
  api.presetStep = presetStep; api.select = select; api.applyMutes = applyMutes; api.syncFromPattern = syncFromPattern; api.audition = audition;
  api.anySolo = () => ST.solo.some((x) => x);
  api.mutedNow = (i) => !!TB.S.pat.t[i].mute;

  // ---- enregistrement en direct dans les pas (pistes armées, pendant la lecture) ----
  const hist = Array.from({ length: 8 }, () => []);
  api.onPos = (e) => { const h = hist[e.v]; h.push({ pos: e.pos, t: e.t }); if (h.length > 32) h.shift(); if (typeof AUTO !== 'undefined') AUTO.onPos(e); };
  // demi-tons pour un pas : relatif à la racine de la piste et à la transposition, SANS plafond (un plafond à ±24 transposait les notes hors plage)
  // piste de pads (TB.tonal.fixe) : la note écrite est le pad, sans la transposition
  const ntOf = (kv, note, i) => Math.round(kv.type === 'drum' ? note - 60 : note - kv.root - (i != null && TB.tonal.fixe && TB.tonal.fixe(i) ? 0 : TB.transpose.get()));
  function record(i, note, vel, fromPad) {
    if (!TB.ctx || !(ST.arm[i] || ST.rec || ST.recHold)) return;
    // [ARPÈGE] arpège allumé : la touche tenue ne s'écrit pas, ce sont les notes de l'arpège qui s'écrivent (recordArp)
    const arp = TB.KIND[i] !== 'drum' && TB.arp && TB.arp.get(i).on;
    if (!TB.playing) {
      if (!ST.rec) return;
      // ● armé : la note lance la lecture et s'écrit au premier pas
      TB.play(); if (arp) return; const T = TB.S.pat.t[i], st = T.s[0], kv = TB.S.kit.v[i], dur = 60 / TB.S.bpm / 4 * DIVS[T.div] / MULS[T.mul];
      st.on = 1; st.acc = vel > 0.86 ? 1 : 0; if (note != null) st.nt = ntOf(kv, note, i); if (kv.type !== 'drum') st.gt = 1;
      emit('pattern', i); commitSoon(300); return { i, k: 0, t: TB.ctx.currentTime, dur, st };
    }
    if (arp) return;
    const h = hist[i]; if (!h.length) return;
    const now = TB.ctx.currentTime; let best = h[0];
    for (const x of h) if (Math.abs(x.t - now) < Math.abs(best.t - now)) best = x;
    const T = TB.S.pat.t[i], dur = 60 / TB.S.bpm / 4 * DIVS[T.div] / MULS[T.mul], len = Math.max(1, T.len);
    const k = ((best.pos + Math.round((now - best.t) / dur)) % len + len) % len, st = T.s[k], kv = TB.S.kit.v[i];
    st.on = 1; st.acc = vel > 0.86 ? 1 : 0;
    if (note != null) st.nt = ntOf(kv, note, i);
    if (kv.type !== 'drum') st.gt = 1;
    emit('pattern', i); commitSoon(300);
    return { i, k, t: now, dur, st };
  }
  // fin d'une note enregistrée : sa durée tenue devient la durée du pas (synthés)
  const GTS = [0.25, 0.5, 1, 2, 3, 4, 8, 16];
  function recordEnd(r) {
    if (!r || !TB.ctx || TB.KIND[r.i] === 'drum') return;
    const n = (TB.ctx.currentTime - r.t) / r.dur; let best = 1, bd = 1e9;
    for (const g of GTS) { const d = Math.abs(Math.log(Math.max(0.05, n) / g)); if (d < bd) { bd = d; best = g; } }
    r.st.gt = best; emit('pattern', r.i); commitSoon(300);
  }
  // [ARPÈGE] chaque note de l'arpège s'écrit sur le pas le plus proche de son heure, avec sa vélocité et sa durée (GATE).
  // Un arpège plus rapide que la grille de la piste (1/32 sur des pas en 1/16) ne garde qu'une note par pas.
  function recordArp(e) {
    const i = e.v;
    if (!TB.ctx || !TB.playing || !(ST.arm[i] || ST.rec || ST.recHold)) return;
    const h = hist[i]; if (!h.length) return;
    let best = h[0];
    for (const x of h) if (Math.abs(x.t - e.t) < Math.abs(best.t - e.t)) best = x;
    const T = TB.S.pat.t[i], kv = TB.S.kit.v[i], dur = 60 / TB.S.bpm / 4 * DIVS[T.div] / MULS[T.mul], len = Math.max(1, T.len);
    const k = ((best.pos + Math.round((e.t - best.t) / dur)) % len + len) % len, st = T.s[k];
    // les octaves de l'arpège peuvent dépasser ±24 demi-tons : la note est ramenée par octaves dans la plage des pas
    let nt = e.n - kv.root - TB.transpose.get(); while (nt > 24) nt -= 12; while (nt < -24) nt += 12;
    st.on = 1; st.acc = (e.vel || 0.8) > 0.86 ? 1 : 0; st.nt = nt;
    const n = (e.g || dur) / dur; let g = 1, bd = 1e9;
    for (const x of GTS) { const d = Math.abs(Math.log(Math.max(0.05, n) / x)); if (d < bd) { bd = d; g = x; } }
    st.gt = g;
    emit('pattern', i); commitSoon(300);
  }
  api.record = record; api.recordEnd = recordEnd; api.recordArp = recordArp;

  // ---- sauvegarde de l'interface (le motif et les sons sont sauvés par le moteur) ----
  const KEY = 'tambour5.interface.v1';
  let saveT = 0;
  function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveUI, 800); }
  function saveUI() {
    try {
      const o = { sel: ST.sel, smc: ST.smc, smcNames: ST.smcNames, styles: ST.styles, chars: ST.chars, light: ST.light, autoSmc: ST.autoSmc, smcProfile: ST.smcProfile, smcSwap: ST.smcSwap,
        clockIn: ST.clockIn, clockOut: ST.clockOut, userMute: ST.userMute, kbZone: ST.kbZone, kbPin: ST.kbPin, auView: ST.auView, ctrls: ST.ctrls, ledMode: ST.ledMode, ledHold: ST.ledHold, pfxPage: ST.pfxPage, metro: ST.metro,
        mpage: ST.mpage, mixBank: ST.mixBank, stepEnc: ST.stepEnc, tips: ST.tips, barBas: ST.barBas, hideT: ST.hideT, projet: ST.projet, ecran: ST.ecran, grille: ST.grille, onde: ST.onde, fxView: ST.fxView, fxEng: ST.fxEng, netIn: ST.netIn, netOut: ST.netOut, persoId: ST.persoId, knobXY: ST.knobXY, xyA: ST.xyA, xyHold: ST.xyHold, p4mode: ST.p4mode, p4b: ST.p4b, ecranStyle: ST.ecranStyle, ech: ST.ech, kbOct: ST.kbOct, jeu: ST.jeu, netMode: ST.netMode, quatreAuto: ST.quatreAuto,
        entrees: ST.entrees, follow: ST.follow, veille: ST.veille,   // options SANS MIDI, écran qui suit la lecture, veille de l'iPad
        maps: typeof MIDI !== 'undefined' ? MIDI.exportMaps() : [] };
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch (e) { /* stockage indisponible : on continue sans */ }
  }
  function loadUI() {
    try {
      const s = localStorage.getItem(KEY); if (!s) return false; const o = JSON.parse(s);
      for (const k of ['sel', 'smc', 'smcNames', 'styles', 'chars', 'light', 'autoSmc', 'smcProfile', 'smcSwap', 'clockIn', 'clockOut', 'userMute', 'kbZone', 'kbPin', 'auView', 'ctrls', 'ledMode', 'ledHold', 'pfxPage', 'metro', 'mpage', 'mixBank', 'stepEnc', 'tips', 'barBas', 'hideT', 'projet', 'ecran', 'grille', 'onde', 'fxView', 'fxEng', 'netIn', 'netOut', 'persoId', 'knobXY', 'xyA', 'xyHold', 'p4mode', 'p4b', 'ecranStyle', 'ech', 'kbOct', 'jeu', 'netMode', 'quatreAuto', 'entrees', 'follow', 'veille']) if (o[k] != null) ST[k] = o[k];
      if (ST.metro) TB.metro.set(ST.metro);
      if (!['notes', 'carre', 'reprise', 'eteint'].includes(ST.ledMode)) ST.ledMode = 'notes';
      if (o.maps && typeof MIDI !== 'undefined') MIDI.importMaps(o.maps);
      return true;
    } catch (e) { return false; }
  }
  api.saveSoon = saveSoon; api.saveUI = saveUI; api.loadUI = loadUI;
  // couleur de l'écran : l'ambre des écrans et des témoins devient la couleur choisie (variables CSS)
  const ECRANS = { AMBRE: ['#FFB13D', '255,177,61'], VERT: ['#7CF59A', '124,245,154'], BLEU: ['#7FD8FF', '127,216,255'], BLANC: ['#EEF4FF', '238,244,255'], ROSE: ['#FF9EC7', '255,158,199'], '8 BITS': ['#29ADFF', '41,173,255'] };
  api.ECRANS = ECRANS;
  // une couleur de la liste, ou #RRGGBB (posée par un skin généré) ; sans choix enregistré : l'écran 8 BITS
  const coul = (n) => ECRANS[n] || (/^#[0-9a-f]{6}$/i.test(n || '') ? [n, [1, 3, 5].map((k) => parseInt(n.slice(k, k + 2), 16)).join(',')] : null);
  api.amb = () => (coul(ST.ecran) || ECRANS['8 BITS'])[0];
  api.rgba = (a) => 'rgba(' + (coul(ST.ecran) || ECRANS['8 BITS'])[1] + ',' + a + ')';
  api.applyEcran = (n) => {
    if (n) ST.ecran = n;
    if (!coul(ST.ecran)) ST.ecran = '8 BITS';
    const c = coul(ST.ecran), r = document.documentElement.style;
    r.setProperty('--amb', c[0]); r.setProperty('--amb-rgb', c[1]);
    if (typeof CRT !== 'undefined') CRT.apply();   // style de l'écran (CRT 80, 8 BITS)
  };
  api.projectJSON = () => JSON.stringify({ format: 'tambour5-projet', version: 1, nom: ST.projet, moteur: JSON.parse(TB.toJSON()),
    interface: { styles: ST.styles, chars: ST.chars, maps: typeof MIDI !== 'undefined' ? MIDI.exportMaps() : [], sons: typeof MEM !== 'undefined' ? MEM.lib() : null } }, null, 1);
  api.loadProject = (str) => {
    const j = JSON.parse(str);
    if (j.format === 'tambour5-projet') { if (j.nom) ST.projet = j.nom; TB.load(j.moteur); if (j.interface) { if (j.interface.styles) ST.styles = j.interface.styles; if (j.interface.sons && typeof MEM !== 'undefined') MEM.merge(j.interface.sons); if (j.interface.chars) ST.chars = j.interface.chars; if (j.interface.maps && typeof MIDI !== 'undefined') MIDI.importMaps(j.interface.maps); } }
    else TB.load(j);
    syncFromPattern(); saveUI();
  };
  return api;
})();
