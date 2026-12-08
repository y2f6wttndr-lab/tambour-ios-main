/* TAMBOUR·5 — module TEXT TO SPEECH (voix de robot qui prononce une phrase), pour les pistes 5 à 8.
 * Chaque note dit la phrase depuis le début, à la hauteur jouée (en accord, la phrase est dite en harmonie) ; la dernière voyelle tient
 * tant que la note est tenue. Synthèse par formants : une source (dent de scie + souffle) passe dans deux filtres de voyelle (F1, F2),
 * et les consonnes ajoutent un bruit filtré : fricatives (s, ch, f, z, v, j), occlusives (p, t, k, b, d, g : silence puis petit éclat),
 * sonantes (m, n, l, r). Lecture « à la française » simplifiée : ou, eu, au/eau, on/an/en, ch, qu, ph, gn ; les accents sont acceptés.
 * PHRASE choisit une phrase toute faite ; TEXTE LIBRE dit le texte tapé dans la fiche de la piste (TB.setParam(piste, 'text', '...')).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
TB_MODULE({
  id: 'tts', n: 'Text to speech', court: 'TTS', pistes: 'synthe', root: 48,
  mix: { drive: 0.1, send: 0.25, level: 0.7 },
  defaults: () => ({ phrase: 1, text: '', buzz: 0.8, breath: 0.15, formant_q: 0.6, decay: 0.4, cons: 0.6, dist: 0.15,
    atk: 0.005, dec: 0.3, sus: 1, rel: 0.12, vel: 0.3 }),
  labels: [['phrase', 'buzz', 'breath', 'formant_q'], ['decay', 'cons', 'dist', 'gain']],
  ui: (H) => ({
    phrase: H.en(['TEXTE LIBRE', 'A E I O U', 'BONJOUR', 'MOTEUR', 'SYNTHÉ', 'ROBOT', 'ALERTE', 'TAMBOUR'], 'PHRASE'),
    buzz: H.lin(0, 1, 'VOIX', H.pct), breath: H.lin(0, 1, 'SOUFFLE', H.pct),
    formant_q: H.lin(0, 1, 'RÉSONANCE', H.pct),
    decay: H.lin(0, 1, 'DÉBIT', (x) => Math.round(0.08 * 1000 + x * 320) + ' ms'),
    cons: H.lin(0, 1, 'CONSONNES', H.pct), dist: H.lin(0, 1, 'DISTORSION', H.pct)
  }),
  pages: (P) => [{ n: 'PRINCIPAL', k: ['phrase', 'buzz', 'breath', 'formant_q', 'decay', 'cons', 'dist', 'gain'] },
    { n: 'AMPLI · JEU', k: ['atk', 'dec', 'sus', 'rel', 'vel', 'vmode', 'glide', 'tune'] }, { n: 'MODULATION', k: P.MOD }, { n: 'MIX', k: P.MIX }],
  macros: [{ n: 'DÉBIT', d: [['decay', 0, 1]] }, { n: 'SOUFFLE', d: [['breath', 0, 1], ['buzz', 1, 0.2]] },
    { n: 'RÉSO', d: [['formant_q', 0.1, 0.95]] }, { n: 'DISTO', d: [['dist', 0, 0.9]] }],
  styles: { robot: { n: 'Robot' }, chuchote: { n: 'Chuchoté' }, radio: { n: 'Radio' } },
  random(kv, style, w, R) {
    const p = kv.p, u = (a, b) => a + R() * (b - a), j = (x, d) => Math.max(0, Math.min(1, x + (R() * 2 - 1) * d * (w || 1)));
    const S = {
      robot: { buzz: 0.9, breath: 0.05, formant_q: 0.85, decay: 0.3, cons: 0.6, dist: 0.5 },
      chuchote: { buzz: 0.1, breath: 0.85, formant_q: 0.5, decay: 0.55, cons: 0.8, dist: 0 },
      radio: { buzz: 0.75, breath: 0.2, formant_q: 0.7, decay: 0.4, cons: 0.6, dist: 0.75 } }[style] || null;
    if (S) { for (const k in S) p[k] = j(S[k], 0.12); }
    else Object.assign(p, { buzz: u(0.2, 1), breath: u(0, 0.7), formant_q: u(0.3, 0.95), decay: u(0.1, 0.8), cons: u(0.3, 0.9), dist: R() < 0.5 ? u(0, 0.7) : 0 });
    if (!p.text) p.phrase = 1 + Math.floor(R() * 7);
    kv.style = style || '';
    return kv;
  },
  presets: {
    'PAROLE': { phrase: 2, buzz: 0.8, breath: 0.15, formant_q: 0.6, decay: 0.4, cons: 0.6, dist: 0.1 },
    'ROBOT': { phrase: 5, buzz: 0.95, breath: 0, formant_q: 0.9, decay: 0.25, cons: 0.5, dist: 0.7 },
    'FANTÔME': { phrase: 7, buzz: 0.15, breath: 0.85, formant_q: 0.5, decay: 0.7, cons: 0.8, dist: 0 },
    'ALERTE': { phrase: 6, buzz: 0.9, breath: 0.1, formant_q: 0.75, decay: 0.2, cons: 0.7, dist: 0.45 } },

  // ---- le son, dans le worklet (texte autonome : n'utilise que E) ----
  dsp: function (E) {
    const SR = E.SR, blep = E.blep, TP = 2 * Math.PI;
    const PHRASES = ['', 'a e i o u', 'bonjour', 'moteur', 'synthé', 'robot', 'alerte', 'tambour'];
    // segment : [type, F1, F2, durée (−1 = voyelle : suit le DÉBIT), voix, bruit, centre du bruit, Q du bruit]
    // types : 0 voyelle · 1 fricative · 2 occlusive · 3 sonante · 4 pause
    const V0 = { a: [700, 1220], e: [400, 2000], E: [380, 1500], i: [280, 2250], o: [450, 800], u: [300, 870] };
    const C = {
      s: [1, 0, 0, .075, 0, 1, 6000, 3], S: [1, 0, 0, .085, 0, 1, 3000, 2.5], f: [1, 0, 0, .07, 0, .7, 2000, 1],
      z: [1, 0, 0, .07, .35, .8, 6000, 3], v: [1, 0, 0, .065, .35, .6, 2000, 1], j: [1, 0, 0, .075, .35, .8, 3000, 2.5],
      p: [2, 0, 0, .065, 0, 1, 900, 1.2], t: [2, 0, 0, .06, 0, 1, 4000, 1.5], k: [2, 0, 0, .065, 0, 1, 2000, 1.5],
      b: [2, 0, 0, .06, .3, .7, 900, 1.2], d: [2, 0, 0, .055, .3, .7, 4000, 1.5], g: [2, 0, 0, .06, .3, .7, 2000, 1.5],
      m: [3, 250, 1100, .06, .7, 0, 0, 1], n: [3, 250, 1600, .055, .7, 0, 0, 1],
      l: [3, 380, 1300, .05, .9, 0, 0, 1], r: [3, 450, 1200, .05, .8, .15, 1500, 1], h: [1, 0, 0, .05, 0, .5, 1500, .7]
    };
    const cache = new Map();
    function parse(txt) {
      txt = String(txt || '').toLowerCase().slice(0, 120);
      if (cache.has(txt)) return cache.get(txt);
      let s = txt.replace(/[éèêë]/g, 'e').replace(/[àâä]/g, 'a').replace(/[îï]/g, 'i').replace(/[ôö]/g, 'o').replace(/[ùûü]/g, 'u').replace(/ç/g, 's')
        .replace(/eau|au/g, 'o').replace(/ou/g, 'u').replace(/eu|œu/g, 'E').replace(/oi/g, 'ua').replace(/qu/g, 'k').replace(/ph/g, 'f')
        .replace(/ch/g, 'S').replace(/gn/g, 'n').replace(/th/g, 't').replace(/x/g, 'ks').replace(/y/g, 'i').replace(/c/g, 'k').replace(/q/g, 'k').replace(/w/g, 'u');
      const out = [];
      for (const ch of s) {
        if (V0[ch]) out.push([0, V0[ch][0], V0[ch][1], -1, 1, 0, 0, 1]);
        else if (C[ch]) out.push(C[ch].slice());
        else if (/[\s,.;:!?'-]/.test(ch)) { if (out.length && out[out.length - 1][0] !== 4) out.push([4, 0, 0, .07, 0, 0, 0, 1]); }
      }
      while (out.length && out[out.length - 1][0] === 4) out.pop();
      if (!out.length) out.push([0, 700, 1220, -1, 1, 0, 0, 1]);
      // consonnes sourdes : les formants partent déjà vers la voyelle suivante (coarticulation)
      for (let k = 0; k < out.length; k++) if (!out[k][1]) {
        let n = k + 1; while (n < out.length && !out[n][1]) n++;
        const src = out[n] || out[k - 1] || [0, 500, 1500];
        out[k][1] = src[1] || 500; out[k][2] = src[2] || 1500;
      }
      if (cache.size > 64) cache.clear();
      cache.set(txt, out);
      return out;
    }
    // filtre d'état (TPT) : coefficients au rythme de contrôle, passe-bande au rythme audio
    const coef = (c, f, q) => { const g = Math.tan(Math.PI * Math.min(f, SR * 0.45) / SR), k = 1 / q; c.a1 = 1 / (1 + g * (g + k)); c.a2 = g * c.a1; c.a3 = g * c.a2; };
    const bp = (c, x) => { const v3 = x - c.z2, v1 = c.a1 * c.z1 + c.a2 * v3, v2 = c.z2 + c.a2 * c.z1 + c.a3 * v3; c.z1 = 2 * v1 - c.z1; c.z2 = 2 * v2 - c.z2; return v1; };
    const flt = () => ({ a1: 1, a2: 0, a3: 0, z1: 0, z2: 0 });
    return {
      init(V) {
        V.m = { ph: 0, L: null, seg: 0, st: 0, f1: 700, f2: 1220, va: 0, na: 0, nf: 3000, nq: 1, F1: flt(), F2: flt(), FN: flt() };
        return V.m;
      },
      noteOn(V, tr, leg) {
        const s = V.m || this.init(V), p = tr.p, ph = p.phrase | 0;
        s.L = parse(ph > 0 ? PHRASES[ph] || PHRASES[1] : (p.text || PHRASES[1]));
        s.seg = 0; s.st = 0;
        if (!leg) { s.f1 = s.L[0][1]; s.f2 = s.L[0][2]; s.va = 0; s.na = 0; }
      },
      noteOff() {},
      ctrl(V, tr, dt) {
        const s = V.m || this.init(V), p = tr.p;
        if (!s.L) s.L = parse(PHRASES[1]);
        const L = s.L, vd = 0.08 + p.decay * 0.32, last = s.seg >= L.length - 1;
        let g = L[s.seg], d = g[3] < 0 ? vd : g[3] * (0.7 + 0.6 * p.decay);
        s.st += dt;
        if (s.st >= d && !last) { s.seg++; s.st = 0; g = L[s.seg]; d = g[3] < 0 ? vd : g[3] * (0.7 + 0.6 * p.decay); }
        const held = s.seg >= L.length - 1 && (g[0] === 0 || g[0] === 3), over = !held && s.seg >= L.length - 1 && s.st >= d;
        let va = g[4], na = g[5];
        if (g[0] === 2) { const cl = d * 0.65; if (s.st < cl) na = 0; else { va = 0; na *= Math.exp(-(s.st - cl) / 0.012); } }
        if (g[0] === 4 || over) { va = 0; na = 0; }
        const ka = 1 - Math.exp(-dt / 0.008), kf = 1 - Math.exp(-dt / 0.03);
        s.va += (va - s.va) * ka; s.na += (na - s.na) * ka;
        s.f1 += (g[1] - s.f1) * kf; s.f2 += (g[2] - s.f2) * kf;
        if (g[6]) { s.nf = g[6]; s.nq = g[7]; }
        const sh = Math.pow(2, (V.mCut || 0) * 0.5), q = 2 + p.formant_q * 14;
        coef(s.F1, s.f1 * sh, q); coef(s.F2, s.f2 * sh, q * 1.3); coef(s.FN, s.nf, s.nq);
      },
      tick(V, tr, f) {
        const s = V.m, p = tr.p, dt = Math.min(0.45, f / SR);
        let q = s.ph + dt; if (q >= 1) q -= 1; s.ph = q;
        const saw = 2 * q - 1 - blep(q, dt), nz = Math.random() * 2 - 1;
        const src = (saw * p.buzz + nz * p.breath * 0.6) * s.va;
        const voiced = bp(s.F1, src) * 1.1 + bp(s.F2, src) * 0.75;
        const cons = bp(s.FN, nz) * s.na * p.cons * 1.6;
        let y = voiced + cons;
        if (p.dist > 0.01) { const dr = 1 + p.dist * 12; y = Math.tanh(y * dr) / Math.sqrt(dr); }
        return y * 0.9;
      }
    };
  }
});
