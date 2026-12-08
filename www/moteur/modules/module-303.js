/* TAMBOUR·5 — module TB-303 (basse acide), pour les pistes 5 à 8.
 * Oscillateur scie ou carré (sans repliement), filtre passe-bas à échelle 4 pôles saturé, résonance jusqu'à l'auto-oscillation,
 * graves amincis quand la résonance monte (passe-haut dans la boucle de retour, comme sur le 303), enveloppe de filtre (ENV MOD, DECAY),
 * ACCENT (pas accentué : plus fort, filtre plus ouvert, decay court, et l'effet « wow » qui s'accumule sur des accents rapprochés),
 * SLIDE : voix mono legato, la note glisse quand deux pas se chevauchent (durée du pas ≥ 2) — GLISSÉ règle le temps,
 * DISTORSION en sortie. Les réglages communs (enveloppe d'amplitude, LFO, matrice, mix, effets de piste) restent disponibles.
 * Le code est écrit pour TAMBOUR·5 d'après le comportement connu de la machine, pas d'après un code existant.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
TB_MODULE({
  id: 'acid', n: 'TB-303', court: '303', pistes: 'synthe', root: 36,
  mix: { drive: 0.1, send: 0.12, level: 0.62 },
  defaults: () => ({ wave: 0, acut: 0.3, ares: 0.72, envm: 0.55, adec: 0.38, acc: 0.65, dist: 0.18, glide: 0.06, vmode: 2, poly: 1, prio: 0,
    atk: 0.002, dec: 1.8, sus: 0.5, rel: 0.012, vel: 0.2, cut: 20000, res: 0, ftype: 0, gain: 1 }),
  labels: [['wave', 'acut', 'ares', 'envm'], ['adec', 'acc', 'glide', 'dist']],
  ui: (H) => ({
    wave: H.en(['SCIE', 'CARRÉ'], 'ONDE'),
    acut: H.lin(0, 1, 'CUTOFF', (x) => H.hz(30 * Math.pow(2, x * 8.2))),
    ares: H.lin(0, 1, 'RÉSONANCE', H.pct), envm: H.lin(0, 1, 'ENV MOD', H.pct),
    adec: H.lin(0, 1, 'DECAY', (x) => H.sec(0.18 * Math.pow(14, x))), acc: H.lin(0, 1, 'ACCENT', H.pct),
    dist: H.lin(0, 1, 'DISTORSION', H.pct), glide: H.lin(0, 0.3, 'SLIDE', H.sec)
  }),
  pages: (P) => [{ n: 'PRINCIPAL', k: ['wave', 'acut', 'ares', 'envm', 'adec', 'acc', 'glide', 'dist'] },
    { n: 'AMPLI · JEU', k: ['atk', 'dec', 'sus', 'rel', 'vel', 'vmode', 'tune', 'gain'] }, { n: 'MODULATION', k: P.MOD }, { n: 'MIX', k: P.MIX }],
  alias: { cut: 'acut', res: 'ares' },
  macros: [{ n: 'CUTOFF', d: [['acut', 0.08, 0.85]] }, { n: 'RÉSO', d: [['ares', 0.2, 0.96]] }, { n: 'ENV', d: [['envm', 0.1, 1], ['adec', 0.15, 0.7]] }, { n: 'DISTO', d: [['dist', 0, 0.9]] }],
  styles: { acid: { n: 'Acid house' }, squelch: { n: 'Squelch' }, ronde: { n: 'Basse ronde' }, hard: { n: 'Hardfloor' }, nuit: { n: 'Nuit' } },
  random(kv, style, w, R) {
    const p = kv.p, u = (a, b) => a + R() * (b - a), j = (x, d) => Math.max(0, Math.min(1, x + (R() * 2 - 1) * d * (w || 1)));
    const S = {
      acid: { acut: 0.28, ares: 0.75, envm: 0.6, adec: 0.35, acc: 0.7, dist: 0.2, wave: 0 },
      squelch: { acut: 0.18, ares: 0.92, envm: 0.85, adec: 0.25, acc: 0.85, dist: 0.3, wave: 0 },
      ronde: { acut: 0.38, ares: 0.35, envm: 0.3, adec: 0.55, acc: 0.4, dist: 0.05, wave: 1 },
      hard: { acut: 0.24, ares: 0.85, envm: 0.75, adec: 0.45, acc: 0.8, dist: 0.65, wave: 0 },
      nuit: { acut: 0.2, ares: 0.6, envm: 0.45, adec: 0.7, acc: 0.5, dist: 0.12, wave: 1 } }[style] || null;
    if (S) { for (const k in S) p[k] = k === 'wave' ? (R() < 0.8 ? S.wave : 1 - S.wave) : j(S[k], 0.12); }
    else Object.assign(p, { wave: R() < 0.65 ? 0 : 1, acut: u(0.1, 0.55), ares: u(0.3, 0.96), envm: u(0.2, 1), adec: u(0.1, 0.8), acc: u(0.3, 1), dist: R() < 0.5 ? u(0, 0.7) : u(0, 0.2) });
    p.glide = u(0.04, 0.09); kv.style = style || '';
    return kv;
  },
  presets: {
    'ACID 1': { wave: 0, acut: 0.28, ares: 0.78, envm: 0.62, adec: 0.34, acc: 0.7, dist: 0.2 },
    'SQUELCH': { wave: 0, acut: 0.15, ares: 0.94, envm: 0.88, adec: 0.22, acc: 0.9, dist: 0.32 },
    'CARRÉ ROND': { wave: 1, acut: 0.36, ares: 0.4, envm: 0.35, adec: 0.6, acc: 0.45, dist: 0.06 },
    'HARDFLOOR': { wave: 0, acut: 0.22, ares: 0.86, envm: 0.78, adec: 0.44, acc: 0.8, dist: 0.7 },
    'SOUS-MARIN': { wave: 1, acut: 0.12, ares: 0.7, envm: 0.4, adec: 0.8, acc: 0.5, dist: 0.1 } },

  // ---- le son, dans le worklet (texte autonome : n'utilise que E) ----
  dsp: function (E) {
    const SR = E.SR, blep = E.blep, OS = 2;
    return {
      init(V) { V.m = { ph: 0, z1: 0, z2: 0, z3: 0, z4: 0, hp: 0, fe: 0, wow: 0, ac: 0, g: 0.1, k: 0, hpk: 0.02, dr: 1 }; return V.m; },
      noteOn(V, tr, leg) {
        const s = V.m || this.init(V), ac = V.vel > 0.85 ? 1 : 0;
        // glissé (legato) : l'enveloppe de filtre n'est pas relancée, l'accent garde son état
        if (!leg || !s.fe) { s.ac = ac; s.fe = 1; if (ac) s.wow = Math.min(1.6, s.wow * 0.65 + 1); }
      },
      noteOff() {},
      ctrl(V, tr, dt) {
        const s = V.m || this.init(V), p = tr.p;
        const dec = s.ac ? 0.2 : 0.18 * Math.pow(14, p.adec);   // accent : decay court et fixe
        s.fe *= Math.exp(-dt / (dec * 0.32)); s.wow *= Math.exp(-dt / 0.45);
        const oct = p.envm * s.fe * 4.8 + (s.ac ? p.acc * (s.fe * 2.2 + s.wow * 0.9) : 0) + (V.mCut || 0) * 4 + 0.35 * (V.semi - 48) / 12;
        const fc = Math.min(30 * Math.pow(2, p.acut * 8.2 + oct), SR * 0.42);
        s.g = 1 - Math.exp(-2 * Math.PI * fc / (SR * OS));
        s.k = Math.min(0.99, Math.max(0, p.ares + (V.mRes || 0) * 0.5)) * 4.1;
        s.hpk = 1 - Math.exp(-2 * Math.PI * 140 / (SR * OS));
        const d = 1 + p.dist * 10; s.dr = d; s.dn = 1 / Math.tanh(d);
      },
      tick(V, tr, f) {
        const s = V.m, p = tr.p, dt = Math.min(0.45, f / SR);
        let q = s.ph + dt; if (q >= 1) q -= 1; s.ph = q;
        let x;
        if (p.wave | 0) { let r = q + 0.5; if (r >= 1) r -= 1; x = ((2 * q - 1 - blep(q, dt)) - (2 * r - 1 - blep(r, dt))) * 0.85; }
        else x = 2 * q - 1 - blep(q, dt);
        const g = s.g, k = s.k;
        // échelle 4 pôles saturée, suréchantillonnée ×2 ; la boucle de retour passe par un passe-haut (graves amincis avec la résonance)
        for (let o = 0; o < OS; o++) {
          s.hp += s.hpk * (s.z4 - s.hp);
          const u = Math.tanh(1.15 * (x - k * (s.z4 - s.hp)));
          s.z1 += g * (u - s.z1); s.z2 += g * (s.z1 - s.z2); s.z3 += g * (s.z2 - s.z3); s.z4 += g * (s.z3 - s.z4);
        }
        let y = s.z4 * (1 + k * 0.32) * (1 + (s.ac ? p.acc * 0.85 : 0));
        if (p.dist > 0.001) y = Math.tanh(y * s.dr) * s.dn * (0.55 + 0.45 / Math.sqrt(s.dr));
        return y * 0.95;
      }
    };
  }
});
