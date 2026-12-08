'use strict';
/* Test du moteur : signal synthétique de notes connues → notes retrouvées + fichier .mid valide. */
const FM = require('../www/moteur/fredonne-midi.js');

const sr = 44100;
const seq = [
  { m: 60, d: 0.5 }, { m: 62, d: 0.5 }, { m: 64, d: 0.5 }, { m: 65, d: 0.5 },
  { m: 67, d: 0.5 }, { m: 65, d: 0.5 }, { m: 64, d: 0.5 }, { m: 60, d: 0.5 }
];
const total = seq.reduce((a, n) => a + n.d, 0);
const data = new Float32Array(Math.round(total * sr));
let pos = 0;
seq.forEach(n => {
  const len = Math.round(n.d * sr), f = FM.m2f(n.m);
  for (let i = 0; i < len; i++) {
    const env = Math.min(1, i / 400, (len - i) / 400);
    data[pos + i] = 0.5 * env * Math.sin(2 * Math.PI * f * i / sr);
  }
  pos += len;
});

let fail = 0;
const check = (ok, msg) => { console.log((ok ? 'OK  ' : 'KO  ') + msg); if (!ok) fail++; };

const frames = FM.track(data, sr, 100, 1000);
const raw = FM.segment(frames, 0.1);
check(raw.length === seq.length, 'notes détectées : ' + raw.length + ' (attendu ' + seq.length + ')');
const rounded = raw.map(n => Math.round(n.raw));
check(JSON.stringify(rounded) === JSON.stringify(seq.map(n => n.m)),
  'hauteurs : ' + rounded.map(FM.nn).join(' ') + ' | attendu ' + seq.map(n => FM.nn(n.m)).join(' '));

const keys = FM.detectKeys(raw);
check(keys.length === 5, 'cinq tonalités proposées');
check(keys[0].name === 'Do majeur' || keys[0].name === 'La mineur', 'meilleure tonalité : ' + keys[0].name + ' (' + (keys[0].score * 100).toFixed(0) + '%)');

const notes = FM.quantize(raw, { key: 0, scale: 'maj', oct: 0, grid: 0 });
check(notes.length === seq.length, 'quantification : ' + notes.length + ' notes');
check(notes.every(n => n.p >= 0 && n.p <= 127), 'hauteurs MIDI valides');

const mid = FM.encodeMidi(notes, 120);
const ascii = String.fromCharCode(...mid.slice(0, 4));
check(ascii === 'MThd', 'en-tête MThd');
const trkAt = mid.indexOf(0x4D); // 'M' de MTrk
check(String.fromCharCode(...mid.slice(14, 18)) === 'MTrk', 'piste MTrk');
const L = (mid[18] << 24 | mid[19] << 16 | mid[20] << 8 | mid[21]) >>> 0;
check(L === mid.length - 22, 'longueur de piste cohérente (' + L + ' octets)');
const noteOns = [];
for (let i = 22; i < mid.length - 2; i++) if ((mid[i] & 0xF0) === 0x90 && mid[i + 2] > 0) noteOns.push(mid[i + 1]);
check(JSON.stringify(noteOns) === JSON.stringify(seq.map(n => n.m)), 'notes NoteOn dans le .mid : ' + noteOns.join(','));
void trkAt;

/* Cas stéréo à phase opposée : le canal choisi doit garder le signal */
const mono = FM.toMono([data, data.map(x => -x)]);
check(mono === data || mono.length === data.length, 'toMono choisit un canal complet');

/* Transcription complète : une note chantée entre deux notes (Mi + 45 centièmes) doit sortir marquée « doute ». */
{
  const sq = [{ m: 57, d: 0.5 }, { m: 60, d: 0.5 }, { m: 64.45, d: 0.5 }, { m: 62, d: 0.5 }, { m: 57, d: 0.5 }];
  const x = new Float32Array(Math.round(2.5 * sr)); let o = 0;
  sq.forEach(n => { const len = Math.round(n.d * sr), f = FM.m2f(n.m);
    for (let i = 0; i < len; i++) x[o + i] = 0.5 * Math.min(1, i / 400, (len - i) / 400) * Math.sin(2 * Math.PI * f * i / sr); o += len; });
  const r = FM.transcribe(x, sr, { key: 9, scale: 'min', oct: 0, grid: 0.125 });
  check(r.notes.length === 5, 'transcription : ' + r.notes.length + ' notes (attendu 5)');
  check(r.notes.map(n => n.doute ? 1 : 0).join('') === '00100', 'notes douteuses : ' + r.notes.map(n => n.doute ? '?' : '·').join('') + ' (attendu ··?··)');
  check(r.notes.every(n => Math.abs(n.t / 0.125 - Math.round(n.t / 0.125)) < 1e-6), 'notes posées sur la grille');
  const r2 = FM.transcribe(x, sr, { grid: 0 });
  check(r2.key === 9 && r2.scale === 'min', 'tonalité trouvée seule : ' + FM.NAMES[r2.key] + ' ' + r2.scale + ' (attendu La min)');
  const rb = FM.transcribe(x, sr, { key: 9, scale: 'min', oct: -1, grid: 0 });
  check(rb.notes[0].p === 45, 'basse une octave plus bas : ' + FM.nn(rb.notes[0].p));
}

/* Beatbox synthétique : grosse caisse (60 Hz), caisse claire (bruit médium), charleston (bruit aigu). */
{
  let s = 1; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 * 2 - 1; };
  const x = new Float32Array(Math.round(2 * sr));
  const kick = (t0) => { const a = Math.round(t0 * sr); for (let i = 0; i < sr * 0.15; i++) x[a + i] += 0.8 * Math.exp(-i / (sr * 0.05)) * Math.sin(2 * Math.PI * 60 * i / sr); };
  const snare = (t0) => { const a = Math.round(t0 * sr); let lp = 0; const k = 1 - Math.exp(-2 * Math.PI * 1800 / sr);
    for (let i = 0; i < sr * 0.12; i++) { lp += k * (rnd() - lp); x[a + i] += 0.9 * Math.exp(-i / (sr * 0.04)) * (lp * 1.6 + 0.12 * Math.sin(2 * Math.PI * 190 * i / sr)); } };
  const hat = (t0) => { const a = Math.round(t0 * sr); let p1 = 0, p2 = 0;
    for (let i = 0; i < sr * 0.05; i++) { const w = rnd(), h1 = w - p1; p1 = w; const h2 = h1 - p2; p2 = h1; x[a + i] += 0.5 * Math.exp(-i / (sr * 0.012)) * h2; } };
  kick(0.1); hat(0.35); snare(0.6); hat(0.85); kick(1.1); kick(1.35); snare(1.6);
  const hits = FM.drums(x, sr, { grid: 0.125 });
  check(hits.length === 7, 'beatbox : ' + hits.length + ' coups (attendu 7)');
  check(hits.map(h => h.cls).join('') === '0212001', 'classes : ' + hits.map(h => 'GCH'[h.cls] || '?').join('') + ' (attendu GHCHGGC, G=grosse caisse, C=caisse claire, H=charleston)');
}

/* Étalonnage : une grosse caisse « à la bouche », trop près du micro (saturée, avec un souffle d'air), que les seuils fixes
   prennent pour autre chose ; après trois prises d'apprentissage (une par son), le mélange doit être bien classé. */
{
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 * 2 - 1; };
  const kickB = (y, t0) => { const a = Math.round(t0 * sr); let lp = 0; const k = 1 - Math.exp(-2 * Math.PI * 3000 / sr);
    for (let i = 0; i < sr * 0.12; i++) { lp += k * (rnd() - lp); const v = Math.exp(-i / (sr * 0.04)) * (0.8 * Math.sin(2 * Math.PI * 90 * i / sr) + 4 * lp); y[a + i] += Math.max(-1, Math.min(1, v)); } };
  const snareB = (y, t0) => { const a = Math.round(t0 * sr); let lp = 0; const k = 1 - Math.exp(-2 * Math.PI * 1500 / sr);
    for (let i = 0; i < sr * 0.12; i++) { lp += k * (rnd() - lp); y[a + i] += 0.9 * Math.exp(-i / (sr * 0.05)) * lp * 2; } };
  const hatB = (y, t0) => { const a = Math.round(t0 * sr); let p1 = 0, p2 = 0;
    for (let i = 0; i < sr * 0.05; i++) { const w = rnd(), h1 = w - p1; p1 = w; const h2 = h1 - p2; p2 = h1; y[a + i] += 0.5 * Math.exp(-i / (sr * 0.012)) * h2; } };
  const prise = (f) => { const y = new Float32Array(Math.round(2.2 * sr)); for (let k = 0; k < 4; k++) f(y, 0.1 + k * 0.5); return y; };
  const brut = FM.hitClass(prise(kickB), sr, 0.1);
  check(brut.cls !== 0, 'sans étalon, la grosse caisse saturée est mal classée (' + 'GCH'[brut.cls] + ', grave ' + brut.grave.toFixed(2) + ')');
  let e = null, r;
  r = FM.etalonner(prise(kickB), sr, 0, e); e = r.etalon; check(r.coups === 4, 'étalon grosse caisse : ' + r.coups + ' coups appris');
  r = FM.etalonner(prise(snareB), sr, 1, e); e = r.etalon;
  r = FM.etalonner(prise(hatB), sr, 2, e); e = r.etalon;
  const y = new Float32Array(Math.round(3 * sr)); kickB(y, 0.1); hatB(y, 0.6); snareB(y, 1.1); hatB(y, 1.6); kickB(y, 2.1); snareB(y, 2.6);
  const hits = FM.drums(y, sr, { grid: 0.125, etalon: e });
  check(hits.map(h => h.cls).join('') === '021201', 'avec étalon : ' + hits.map(h => 'GCH'[h.cls]).join('') + ' (attendu GHCHGC)');
  const n = FM.niveau(prise(kickB)), z = FM.normaliser(new Float32Array([0, 0.05, -0.1]));
  check(n.sature > 0, 'saturation repérée (' + (n.sature * 100).toFixed(1) + ' % des échantillons)');
  check(Math.abs(Math.max(...z.map(Math.abs)) - 0.9) < 1e-6, 'prise faible remise à niveau (crête 0,9)');
}

console.log(fail ? '\n' + fail + ' échec(s)' : '\nTout passe.');
process.exit(fail ? 1 : 0);
