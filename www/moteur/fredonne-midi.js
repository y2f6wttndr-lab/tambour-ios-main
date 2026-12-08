/* Licence : GPL-3.0 (voir CREDITS.md)
 * FREDONNE → MIDI : moteur de détection de notes, sans DOM ni audio.
 * Script classique (pas d'import, pas de bundler). Expose window.TB_FREDONNE,
 * ou module.exports sous Node pour les tests.
 *
 * Pipeline : piste audio mono → hauteurs (YIN) → segments de notes
 *            → tonalité (Krumhansl-Schmuckler) → aimantation sur la gamme
 *            → grille rythmique → fichier .mid (format 0, 480 ticks/noire).
 * transcribe() fait tout le chemin pour une voix et marque les notes douteuses ;
 * drums() transforme un beatbox en coups (grosse caisse, caisse claire, charleston).
 */
(function (root) {
'use strict';

const NAMES = ['Do','Do#','Ré','Ré#','Mi','Fa','Fa#','Sol','Sol#','La','La#','Si'];
const SCALES = {
  chrom: [0,1,2,3,4,5,6,7,8,9,10,11],
  maj:   [0,2,4,5,7,9,11],
  min:   [0,2,3,5,7,8,10],
  pmaj:  [0,2,4,7,9],
  pmin:  [0,3,5,7,10],
  blues: [0,3,5,6,7,10]
};
/* Profils de Krumhansl-Schmuckler (tonalité majeure / mineure) */
const MAJOR_PROFILE = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const MINOR_PROFILE = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const PPQ = 480;

const pc = m => ((m % 12) + 12) % 12;
const nn = m => NAMES[pc(m)] + (Math.floor(m / 12) - 1);
const m2f = m => 440 * Math.pow(2, (m - 69) / 12);
const f2m = f => 69 + 12 * Math.log(f / 440) / Math.LN2;

function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/* Canal le plus énergique (évite l'annulation de phase d'une moyenne
   quand les deux canaux sont opposés). */
function toMono(channels) {
  if (channels.length === 1) return channels[0];
  let best = 0, bestE = -1;
  channels.forEach((c, i) => {
    let e = 0;
    for (let j = 0; j < c.length; j += 4) e += c[j] * c[j];
    if (e > bestE) { bestE = e; best = i; }
  });
  return channels[best];
}

/* Décimation simple (moyenne par paquets) */
function decimate(x, f) {
  if (f <= 1) return x;
  const n = Math.floor(x.length / f), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < f; k++) s += x[i * f + k];
    y[i] = s / f;
  }
  return y;
}

/* YIN : différence cumulée normalisée, seuil 0.15, interpolation parabolique.
   Rend [fréquence, clarté] ou null. */
function yin(y, off, W, sr, lo, hi) {
  const tMin = Math.max(2, Math.floor(sr / hi));
  const tMax = Math.min(Math.ceil(sr / lo), y.length - off - W - 2);
  if (tMax <= tMin + 1) return null;
  const d = new Float32Array(tMax + 2);
  let run = 0;
  d[0] = 1;
  for (let t = 1; t <= tMax + 1; t++) {
    let s = 0;
    for (let j = 0; j < W; j++) { const v = y[off + j] - y[off + j + t]; s += v * v; }
    run += s;
    d[t] = run > 0 ? s * t / run : 1;
  }
  let best = -1;
  for (let t = tMin; t <= tMax; t++) {
    if (d[t] < 0.15) {
      while (t + 1 <= tMax && d[t + 1] < d[t]) t++;
      best = t;
      break;
    }
  }
  if (best < 0) {
    let mv = 1;
    for (let t = tMin; t <= tMax; t++) if (d[t] < mv) { mv = d[t]; best = t; }
    if (mv > 0.35) return null;
  }
  const a = d[best - 1], b = d[best], c = d[best + 1];
  const den = a - 2 * b + c;
  const tt = den ? best + 0.5 * (a - c) / den : best;
  return [sr / tt, 1 - b];
}

/* Suivi de hauteur : une trame toutes les 10 ms. Rend [{t, m}] (m = MIDI flottant ou null). */
function track(data, sr, lo, hi) {
  const f = Math.max(1, Math.round(sr / 11025));
  const y = decimate(data, f), srd = sr / f;
  const W = Math.round(srd * 0.035), hop = Math.round(srd * 0.01);
  const tm = Math.ceil(srd / lo) + 3;
  const rs = [], out = [];
  for (let i = 0; i + W + tm < y.length; i += hop) {
    let s = 0;
    for (let j = 0; j < W; j++) s += y[i + j] * y[i + j];
    rs.push(Math.sqrt(s / W));
  }
  const so = rs.slice().sort((a, b) => a - b);
  const ref = so[Math.floor(so.length * 0.95)] || 0;
  const thr = Math.max(0.004, ref * 0.12);
  for (let i = 0, k = 0; i + W + tm < y.length; i += hop, k++) {
    let m = null;
    if (rs[k] > thr) {
      const p = yin(y, i, W, srd, lo, hi);
      if (p) m = f2m(p[0]);
    }
    out.push({ t: i / srd, m: m });
  }
  /* médiane glissante sur 5 trames centrée (lissage) */
  const sm = out.map((o, i) => {
    if (o.m == null) return null;
    const w = [];
    for (let j = i - 2; j <= i + 2; j++) if (out[j] && out[j].m != null) w.push(out[j].m);
    return median(w);
  });
  out.forEach((o, i) => { o.m = sm[i]; });
  return out;
}

/* Trames → notes (segments stables). minD en secondes. */
function segment(frames, minD) {
  const res = [];
  const hop = frames.length > 1 ? frames[1].t - frames[0].t : 0.01;
  let cur = null, gap = 0;
  const close = () => {
    if (cur) {
      if (cur.e - cur.s >= minD) res.push({ t: cur.s, d: cur.e - cur.s, raw: median(cur.v) });
      cur = null;
    }
  };
  frames.forEach(f => {
    if (f.m == null) { if (cur && ++gap > 2) close(); return; }
    gap = 0;
    if (cur) {
      if (Math.abs(f.m - median(cur.v.slice(-6))) < 0.75) {
        cur.v.push(f.m); cur.e = f.t + hop; return;
      }
      close();
    }
    cur = { s: f.t, e: f.t + hop, v: [f.m] };
  });
  close();
  return res;
}

/* Aimante une hauteur (flottante) sur la note de gamme la plus proche (±3 demi-tons). */
function snap(r, key, scale) {
  const c = Math.round(r);
  let best = c, bd = 1e9;
  for (let m = c - 3; m <= c + 3; m++) {
    if (scale.indexOf(pc(m - key)) < 0) continue;
    const d = Math.abs(m - r);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

function correlate(x, p) {
  const n = x.length;
  let sX = 0, sP = 0, sXP = 0, sX2 = 0, sP2 = 0;
  for (let i = 0; i < n; i++) {
    sX += x[i]; sP += p[i];
    sXP += x[i] * p[i]; sX2 += x[i] * x[i]; sP2 += p[i] * p[i];
  }
  const num = n * sXP - sX * sP;
  const den = Math.sqrt((n * sX2 - sX * sX) * (n * sP2 - sP * sP));
  return den ? num / den : 0;
}

/* Les 5 meilleures tonalités, avec score de corrélation (0..1). */
function detectKeys(raw) {
  if (!raw.length) return [];
  const w = new Array(12).fill(0);
  raw.forEach(n => { w[pc(Math.round(n.raw))] += n.d; });
  const total = w.reduce((a, b) => a + b, 0);
  if (total === 0) return [];
  const norm = w.map(v => v / total);
  const res = [];
  ['maj', 'min'].forEach(type => {
    const prof = type === 'maj' ? MAJOR_PROFILE : MINOR_PROFILE;
    for (let k = 0; k < 12; k++) {
      const rot = [];
      for (let i = 0; i < 12; i++) rot.push(norm[(i + k) % 12]);   // i demi-tons au-dessus de la tonique k
      res.push({
        key: k, type: type,
        score: correlate(rot, prof),
        name: NAMES[k] + (type === 'maj' ? ' majeur' : ' mineur')
      });
    }
  });
  res.sort((a, b) => b.score - a.score);
  return res.slice(0, 5);
}

/* Notes brutes → notes de sortie {t, d, p} : grille, aimantation, octave, pas de chevauchement.
   opts : { key, scale ('maj'…), oct (demi-octaves ×12 ajoutés), grid (secondes, 0 = libre) } */
function quantize(raw, opts) {
  const sc = SCALES[opts.scale] || SCALES.chrom;
  const g = opts.grid || 0;
  const oc = (opts.oct || 0) * 12;
  const out = raw.map(n => {
    let t = n.t, d = n.d;
    if (g) {
      const s = Math.round(t / g) * g, e = Math.round((t + d) / g) * g;
      t = s; d = Math.max(g, e - s);
    }
    return { t: t, d: d, p: snap(n.raw + oc, opts.key, sc) };
  });
  const m = [];
  out.forEach(n => {
    const l = m[m.length - 1];
    if (l) {
      if (n.t <= l.t + 1e-6) return;
      if (n.t < l.t + l.d) l.d = n.t - l.t;
      if (l.p === n.p && n.t - (l.t + l.d) < 0.04) { l.d = n.t + n.d - l.t; return; }
    }
    m.push(n);
  });
  return m;
}

/* Fichier .mid (SMF format 0) à partir de notes {t, d, p} en secondes. Rend Uint8Array. */
function encodeMidi(notes, bpm) {
  const ev = [], tr = [];
  const tk = s => Math.round(s * bpm / 60 * PPQ);
  notes.forEach(n => {
    const p = Math.max(0, Math.min(127, Math.round(n.p)));
    const on = tk(n.t), off = Math.max(on + 1, tk(n.t + n.d));
    // vélocité : 0–1 dans n.v, 100 par défaut (l'ancien réglage) ; le fichier .mid garde donc le même son si n.v est absent
    const v = n.v == null ? 100 : Math.max(1, Math.min(127, Math.round(n.v * 127)));
    ev.push([on, 0x90, p, v]);
    ev.push([off, 0x80, p, 0]);
  });
  /* à égalité de temps, extinction avant allumage */
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const vlq = v => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
  const us = Math.round(60000000 / bpm);
  tr.push(0, 0xFF, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255);
  tr.push(0, 0xFF, 0x58, 4, 4, 2, 24, 8);
  let last = 0;
  ev.forEach(e => {
    vlq(e[0] - last).forEach(b => tr.push(b));
    last = e[0];
    tr.push(e[1], e[2], e[3]);
  });
  tr.push(0, 0xFF, 0x2F, 0);
  const L = tr.length;
  const head = [0x4D,0x54,0x68,0x64, 0,0,0,6, 0,0, 0,1, (PPQ >> 8) & 255, PPQ & 255,
                0x4D,0x54,0x72,0x6B, (L >>> 24) & 255, (L >> 16) & 255, (L >> 8) & 255, L & 255];
  return new Uint8Array(head.concat(tr));
}

/* ---------- Transcription complète d'une voix (mélodie, basse) ----------
   o : { lo, hi (Hz), key (0–11, ou null = trouvée), scale ('maj'…, ou null = trouvée), oct (octaves ajoutées),
         grid (secondes, 0 = libre), minD (durée minimale d'une note, s) }.
   Rend { notes: [{ t, d, p, raw, doute }], key, scale, keys } : « doute » = la voix était entre deux notes, ou la
   note a été déplacée pour entrer dans la gamme. Ces notes sont à vérifier (repli : la tonique). */
function transcribe(mono, sr, o) {
  o = o || {};
  const raw = segment(track(mono, sr, o.lo || 70, o.hi || 1100), o.minD || 0.08);
  const keys = raw.length ? detectKeys(raw) : [];
  let key = o.key, scale = o.scale;
  if (key == null) key = keys[0] ? keys[0].key : 0;
  if (!scale) scale = keys[0] ? keys[0].type : 'maj';
  const oct = o.oct || 0, oc = oct * 12, sc = SCALES[scale] || SCALES.chrom;
  const out = [];
  raw.forEach(n => {
    const r = n.raw + oc, q = quantize([n], { key: key, scale: scale, oct: oct, grid: o.grid || 0 })[0];
    const doute = Math.abs(r - Math.round(r)) > 0.3 || Math.abs(r - snap(r, key, sc)) > 0.6;
    const l = out[out.length - 1];
    if (l) {
      if (q.t <= l.t + 1e-6) return;
      if (q.t < l.t + l.d) l.d = q.t - l.t;
      if (l.p === q.p && q.t - (l.t + l.d) < 0.04) { l.d = q.t + q.d - l.t; l.doute = l.doute || doute; return; }
    }
    out.push({ t: q.t, d: q.d, p: q.p, raw: r, doute: doute });
  });
  return { notes: out, key: key, scale: scale, keys: keys };
}

/* ---------- Beatbox : attaques, puis classe de chaque coup ----------
   Attaques : montée brusque de l'énergie (trames de 5 ms) au-dessus du fond. Rend les instants en secondes. */
function onsets(x, sr, o) {
  o = o || {};
  const hop = Math.max(1, Math.round(sr * 0.005)), W = hop * 2, e = [];
  for (let i = 0; i + W <= x.length; i += hop) {
    let s = 0;
    for (let j = 0; j < W; j++) s += x[i + j] * x[i + j];
    e.push(Math.sqrt(s / W));
  }
  const so = e.slice().sort((a, b) => a - b);
  const thr = Math.max(0.01, (so[Math.floor(so.length * 0.95)] || 0) * 0.15);
  const gap = Math.round((o.minGap || 0.08) / 0.005), res = [];
  let last = -1e9;
  // k = 0 compte aussi : on attaque souvent pile sur le premier temps, juste après le décompte
  for (let k = 0; k < e.length; k++) {
    let b = 0, nb = 0;
    for (let j = Math.max(0, k - 8); j <= k - 3; j++) { b += e[j]; nb++; }
    b = nb ? b / nb : 0;
    if (e[k] > thr && e[k] > 2.5 * b + 0.002 && (k === 0 || e[k] >= e[k - 1]) && k - last >= gap) { res.push(k * hop / sr); last = k; }
  }
  return res;
}

/* Traits d'un coup, sur ses 60 premières ms : « grave » = part de l'énergie sous 200 Hz ; « fz » = fréquence moyenne vue par
   les passages à zéro ; « aigu » = part de l'énergie qui change d'un échantillon à l'autre (le souffle, le « ts »). */
function hitFeatures(x, sr, t) {
  const a = Math.max(0, Math.round(t * sr)), b = Math.min(x.length, a + Math.round(sr * 0.06));
  const k = 1 - Math.exp(-2 * Math.PI * 200 / sr);
  let lp = 0, eL = 0, eT = 0, eH = 0, z = 0, prev = 0;
  for (let i = a; i < b; i++) {
    const v = x[i], d = v - prev;
    lp += k * (v - lp); eL += lp * lp; eT += v * v; eH += d * d;
    if ((v >= 0) !== (prev >= 0)) z++;
    prev = v;
  }
  const n = Math.max(1, b - a);
  return { grave: eT ? eL / eT : 0, fz: z * sr / (2 * n), aigu: eT ? Math.min(1, eH / (4 * eT)) : 0 };
}
const vecteur = f => [f.grave / 0.25, Math.log2(Math.max(50, f.fz) / 1000), f.aigu / 0.25];

/* Classe d'un coup : 0 grosse caisse, 1 caisse claire, 2 charleston.
   Sans étalon : seuils fixes (grave > 0,45 → grosse caisse ; fz > 6 kHz → charleston ; sinon caisse claire).
   Avec un étalon (les sons de la personne, appris par etalonner()) : la classe dont les sons appris sont les plus proches.
   doute : le coup est près d'une frontière entre deux classes. */
function hitClass(x, sr, t, etalon) {
  const f = hitFeatures(x, sr, t);
  const c = etalon && etalon.c ? etalon.c : null;
  if (c && c.filter(Boolean).length >= 2) {
    const v = vecteur(f), d = c.map(m => (m ? Math.hypot(v[0] - m[0], v[1] - m[1], v[2] - m[2]) : Infinity));
    const o = [0, 1, 2].sort((p, q) => d[p] - d[q]);
    return { cls: o[0], doute: d[o[1]] < Infinity && d[o[0]] / Math.max(1e-6, d[o[1]]) > 0.75, grave: f.grave, fz: f.fz, aigu: f.aigu };
  }
  const cls = f.grave > 0.45 ? 0 : f.fz > 6000 ? 2 : 1;
  const doute = Math.abs(f.grave - 0.45) < 0.1 || Math.abs(f.fz - 6000) < 1500;
  return { cls: cls, doute: doute, grave: f.grave, fz: f.fz, aigu: f.aigu };
}

/* Étalonnage : une prise ne contenant qu'un seul son (que des grosses caisses, par exemple) apprend ce son pour la classe cls.
   Rend un nouvel étalon { c: [moyenne par classe ou null], n: [nombre de coups appris] } ; l'ancien est complété, pas remplacé. */
function etalonner(x, sr, cls, etalon) {
  const e = etalon && etalon.c ? { c: etalon.c.slice(), n: (etalon.n || [0, 0, 0]).slice() } : { c: [null, null, null], n: [0, 0, 0] };
  const vs = onsets(x, sr).map(t => vecteur(hitFeatures(x, sr, t)));
  if (!vs.length) return { etalon: e, coups: 0 };
  const m = [0, 1, 2].map(j => vs.reduce((s, v) => s + v[j], 0) / vs.length);
  const n0 = e.n[cls] || 0, n1 = n0 + vs.length;
  e.c[cls] = e.c[cls] ? e.c[cls].map((v, j) => (v * n0 + m[j] * vs.length) / n1) : m;
  e.n[cls] = n1;
  return { etalon: e, coups: vs.length };
}

/* Niveau d'une prise : crête, part des échantillons saturés (|x| ≥ 0,98). */
function niveau(x) {
  let pk = 0, sat = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; if (a >= 0.98) sat++; }
  return { crete: pk, sature: x.length ? sat / x.length : 0 };
}
/* Remise à niveau d'une prise trop faible : crête ramenée à 0,9 (gain plafonné à ×64). La prise d'origine n'est pas touchée. */
function normaliser(x, cible) {
  const pk = niveau(x).crete, g = pk > 1e-5 ? Math.min(64, (cible || 0.9) / pk) : 1;
  if (g <= 1.05) return x;
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * g;
  return y;
}

/* Beatbox → coups sur la grille : [{ t, d, cls, p (36, 38, 42), doute }]. o : { grid (s), etalon (facultatif) }. */
function drums(x, sr, o) {
  o = o || {};
  const g = o.grid || 0, P = [36, 38, 42], out = [];
  onsets(x, sr, o).forEach(t0 => {
    const c = hitClass(x, sr, t0, o.etalon), t = g ? Math.round(t0 / g) * g : t0;
    if (out.some(h => Math.abs(h.t - t) < 1e-6 && h.cls === c.cls)) return;
    out.push({ t: t, d: g || 0.1, cls: c.cls, p: P[c.cls], doute: c.doute });
  });
  return out;
}

const FM = {
  NAMES, SCALES, PPQ,
  nn, m2f, f2m, pc, median,
  toMono, decimate, yin, track, segment, snap,
  detectKeys, quantize, encodeMidi,
  transcribe, onsets, hitFeatures, hitClass, drums, etalonner, niveau, normaliser
};

root.TB_FREDONNE = FM;
if (typeof module !== 'undefined' && module.exports) module.exports = FM;

})(typeof window !== 'undefined' ? window : globalThis);
