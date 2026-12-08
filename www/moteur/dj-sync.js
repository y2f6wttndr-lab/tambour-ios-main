/* TAMBOUR·5 — moteur · grille DJ, quantisation et synchro : calculs purs (sans audio, sans DOM, sans réseau).
 * Ce fichier est chargé par index.html AVANT moteur.js : le moteur (sources/moteur/25-dj.js) et l'interface s'en servent,
 * et les essais Node (outils/test-sync.js) le lisent tel quel. Il ne déclare que TB_SYNC.
 *
 *  1. grille d'un morceau : tempo, premier temps b0, temps fort de mesure (« bar » = index 0..3 du temps fort par rapport à b0),
 *     début de mesure, position d'un instant dans la grille (temps, numéro de mesure) ;
 *  2. aimantation : temps t → multiple de 1, 4, 8 ou 16 temps depuis le début de mesure (quantisation façon Serato/Ableton) ;
 *  3. synchronisation : choix demi / normal / double temps (on ne ralentit ou n'accélère une platine que si c'est nécessaire),
 *     accord du tempo d'une platine sur une référence ;
 *  4. détection du tempo à partir de la courbe d'attaques (djAnalyse) : candidats, confiance, alternative ½ / ×2, temps fort.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const TB_SYNC = (() => {
  'use strict';
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const MESURE = 4;                                        // temps par mesure (la mesure DJ est en 4/4)
  const MULTES = [1, 2, .5];                               // interprétations possibles d'un morceau : normal, double temps, demi-temps
  const wrap = (x) => x - Math.round(x);                   // écart de phase ramené dans [−½, +½)
  const beat = (bpm) => bpm > 0 ? 60 / bpm : 0;            // durée d'un temps (s)
  const debut = (bpm, b0, bar) => b0 + (bar | 0) * beat(bpm);   // temps du premier temps fort de la grille (s)
  // position d'un instant t (s) dans la grille : temps n depuis b0 (peut être négatif), mesure 1… et temps dans la mesure 0..3
  function grille(t, bpm, b0, bar) {
    const bt = beat(bpm);
    if (!(bt > 0)) return { bt: 0, d0: 0, n: 0, mesure: 0, dans: 0 };
    const d0 = debut(bpm, b0, bar), n = Math.floor((t - d0) / bt + 1e-9);
    return { bt, d0, n, mesure: Math.floor(n / MESURE) + 1, dans: ((n % MESURE) + MESURE) % MESURE };
  }
  // aimantation : q = 0 (aucune), 1, 4, 8, 16 temps ; l'origine est le début de mesure (b0 + bar temps)
  function aimant(t, bpm, b0, bar, q) {
    if (!(bpm > 0) || !(q > 0)) return t;
    const bt = beat(bpm), d0 = debut(bpm, b0, bar), pas = q * bt;
    return d0 + Math.round((t - d0) / pas) * pas;
  }
  // choix de l'interprétation d'un morceau pour le caler sur une référence : on garde celle qui demande le moins de
  // changement de vitesse (ratio le plus proche de 1). rendu : mult (0.5/1/2), ratio (vitesse de lecture), eff (tempo interprété),
  // dist (octaves d'écart), horsPlage (au-delà de la plage de pitch réglée)
  function tempoMatch(ref, trk, plage) {
    if (!(ref > 0) || !(trk > 0)) return { mult: 1, ratio: 1, eff: 0, dist: 9, ecart: 0, horsPlage: false };
    let best = null;
    for (const m of MULTES) {
      const eff = trk * m, lg = Math.log2(eff / ref), dist = Math.abs(lg);
      if (!best || dist < best.dist) best = { mult: m, eff, ratio: ref / eff, dist, lg };
    }
    best.ecart = best.ratio - 1;
    best.horsPlage = Math.abs(best.ecart) > (plage || .08) + 1e-9;
    return best;
  }
  // tempo interprété d'une platine (pour TAMBOUR SUIT) : tempo du morceau × vitesse réelle × interprétation
  const tempoDeck = (trk, vitesse, mult) => trk * Math.abs(vitesse || 0) * (mult || 1);
  // médiane d'une liste (anti-pic pour l'estimation de tempo MIDI) : ne modifie pas la liste
  function mediane(liste) {
    const a = Array.prototype.filter.call(liste, (x) => isFinite(x)).sort((x, y) => x - y);
    const n = a.length; if (!n) return 0;
    return n & 1 ? a[(n - 1) >> 1] : (a[(n >> 1) - 1] + a[n >> 1]) * .5;
  }
  // ---------- détection du tempo sur la courbe d'attaques ----------
  // on : énergie d'attaque par colonne (DJ_BPS colonnes/s) ; bps : colonnes par seconde ; opt : {seuil}
  // rend {bpm, b0, conf, bar, barConf, alt:{half,double}, nb}. asynchrone : rend la main pendant le calcul (long morceau).
  async function tempo(on, bps, opt) {
    opt = opt || {};
    const nb = on.length, seuil = opt.seuil == null ? .85 : opt.seuil;
    if (!(bps > 0) || nb < 16) return { bpm: 0, b0: 0, conf: 0, bar: 0, barConf: 0, alt: null, nb: 0 };
    const tri = Float32Array.from(on).sort();
    const th = tri[Math.floor(nb * seuil)] || 0;
    const idx = [];
    for (let b = 0; b < nb; b++) if (on[b] > th && on[b] > 0) idx.push(b);
    if (idx.length < 8) return { bpm: 0, b0: 0, conf: 0, bar: 0, barConf: 0, alt: null, nb: idx.length };
    let sommePics = 0; for (const b of idx) sommePics += on[b];
    const wOf = (bpm) => 2 * Math.PI * bpm / 60 / bps;
    // somme complexe des attaques à la phase des temps : l'amplitude dit la régularité, l'angle donne la place des temps
    const sc = (bpm, tous) => {
      const w = wOf(bpm); let re = 0, im = 0;
      if (tous) { for (let b = 0; b < nb; b++) { const o = on[b]; if (o) { re += o * Math.cos(w * b); im += o * Math.sin(w * b); } } }
      else for (let j = 0; j < idx.length; j++) { const b = idx[j], o = on[b]; re += o * Math.cos(w * b); im += o * Math.sin(w * b); }
      return { m: Math.hypot(re, im), a: Math.atan2(im, re) };
    };
    // 1. balayage de 60 à 200 BPM par pas de ¼, avec une préférence douce pour 120 (un morceau à 90 reste à 90)
    let best = 120, bm = -1, n = 0; const cands = [];
    for (let t = 60; t <= 200; t += .25) {
      const m = sc(t, false).m, s = m * Math.exp(-.5 * Math.pow(Math.log2(t / 120) / 1.2, 2));
      cands.push({ t, s });
      if (s > bm) { bm = s; best = t; }
      if ((++n & 63) === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (!(bm > 0)) return { bpm: 0, b0: 0, conf: 0, bar: 0, barConf: 0, alt: null, nb: idx.length };
    // 2. meilleur candidat éloigné d'au moins 20 % (pour la confiance : deux tempos plausibles = doute)
    let second = 0;
    for (const c of cands) if (Math.abs(Math.log2(c.t / best)) > Math.log2(1.2) && c.s > second) second = c.s;
    // 3. affinage fin autour du meilleur
    let fb = best, fm = -1; n = 0;
    for (let t = best - .4; t <= best + .4; t += .01) {
      const m = sc(t, true).m; if (m > fm) { fm = m; fb = t; }
      if ((++n & 31) === 0) await new Promise((r) => setTimeout(r, 0));
    }
    let per = 60 / fb, b0 = ((sc(fb, true).a / (2 * Math.PI)) % 1 + 1) % 1 * per;
    // 4. affinage temps par temps : chaque temps prévu est recalé sur l'attaque la plus forte à ±⅛ de temps, puis une droite
    // (moindres carrés pondérés) passe par tous ces temps : la pente donne le tempo exact, même sur un extrait court.
    const duree = nb / bps, W = Math.max(1, Math.round(per * bps / 8)), seuilPic = on[idx[Math.floor(idx.length / 2)]] * .5;
    let sw = 0, sk = 0, st = 0, skk = 0, skt = 0, trouves = 0, total = 0;
    for (let k = 0; b0 + k * per < duree; k++) {
      total++;
      const c = Math.round((b0 + k * per) * bps); let bi = -1, bv = seuilPic;
      for (let b = Math.max(1, c - W); b <= Math.min(nb - 2, c + W); b++) if (on[b] > bv) { bv = on[b]; bi = b; }
      if (bi < 0) continue;
      trouves++;
      const y0 = on[bi - 1], y2 = on[bi + 1], dn = y0 - 2 * bv + y2;
      const tt = (bi + (dn ? .5 * (y0 - y2) / dn : 0)) / bps;
      sw += bv; sk += bv * k; st += bv * tt; skk += bv * k * k; skt += bv * k * tt;
    }
    const den = sw * skk - sk * sk;
    if (sw > 0 && den > 0) {
      const p2 = (sw * skt - sk * st) / den;
      if (Math.abs(p2 / per - 1) < .02) { per = p2; b0 = ((st - p2 * sk) / sw % per + per) % per; fb = 60 / per; }
    }
    // 5. choix de l'octave (ou du tiers) : une grille qui tombe sur TOUTES les attaques est plus plausible qu'une grille
    // qui n'en attrape qu'une sur deux ou une sur trois (ex. un morceau à 45 BPM : 135 « colle » aussi, mais un temps sur trois).
    const couv = (c) => {
      const perC = 60 / c, phC = ((sc(c, true).a / (2 * Math.PI)) % 1 + 1) % 1 * perC, W2 = Math.max(1, Math.round(perC * bps / 8));
      let hits = 0, tot = 0;
      for (let t = phC; t < duree; t += perC) {
        tot++;
        const cc = Math.round(t * bps); let mx = 0;
        for (let b = Math.max(0, cc - W2); b <= Math.min(nb - 1, cc + W2); b++) if (on[b] > mx) mx = on[b];
        if (mx >= seuilPic) hits++;
      }
      return tot ? hits / tot : 0;
    };
    let choix = fb, scoreMax = -1, magMax = 0;
    for (const div of [1 / 3, 1 / 2, 1, 2, 3]) {
      const c = fb * div;
      if (!(c >= 40 && c <= 200)) continue;
      const mg = sc(c, true).m, sco = mg * (.55 + .45 * couv(c));
      if (sco > scoreMax) { scoreMax = sco; choix = c; magMax = mg; }
    }
    if (magMax >= fm * .35 && Math.abs(choix / fb - 1) > 1e-6) { fb = choix; per = 60 / fb; b0 = ((sc(fb, true).a / (2 * Math.PI)) % 1 + 1) % 1 * per; }
    // 6. plage DJ : 78 à 160 BPM (un morceau à 174 s'affiche à 87, un temps sur deux reste un temps)
    while (fb < 78) { fb *= 2; per /= 2; b0 %= per; }
    const phase = (x) => { let a = 0; for (let t = x; t < duree; t += per) { const c = Math.round(t * bps); for (let b = Math.max(0, c - 1); b <= Math.min(nb - 1, c + 1); b++) a += on[b]; } return a; };
    // un tempo divisé par deux : des deux temps possibles, garder celui où frappent les attaques les plus fortes (la grosse caisse)
    while (fb >= 160) { fb /= 2; per *= 2; if (phase(b0 + per / 2) > phase(b0)) b0 += per / 2; b0 %= per; }
    fb = Math.round(fb * 100) / 100;
    // 6. confiance : netteté des attaques sur la grille (0..1), écart avec le 2e tempo plausible, régularité de la grille
    const mc = sc(fb, false).m / (sommePics || 1);
    const marge = bm > 0 ? clamp(1 - second / bm, 0, 1) : 0;
    const regu = total ? trouves / total : 0;
    const conf = clamp(.45 * Math.min(1, mc / .6) + .3 * Math.min(1, marge * 2.5) + .25 * regu, 0, 1);
    // 7. temps fort (début de mesure) : des quatre positions possibles dans la mesure, celle qui porte le plus d'attaques
    const E = [0, 0, 0, 0];
    for (let k = 0; b0 + k * per < duree; k++) {
      const c = Math.round((b0 + k * per) * bps); let a = 0;
      for (let b = Math.max(0, c - 2); b <= Math.min(nb - 1, c + 2); b++) if (on[b] > a) a = on[b];
      E[((k % MESURE) + MESURE) % MESURE] += a;
    }
    let bar = 0, eMax = E[0];
    for (let r = 1; r < MESURE; r++) if (E[r] > eMax) { eMax = E[r]; bar = r; }
    const eTot = E[0] + E[1] + E[2] + E[3], eMoy = eTot / MESURE;
    const barConf = eMoy > 0 ? clamp((eMax - eMoy) / eMoy, 0, 1) : 0;
    return { bpm: fb, b0, conf, bar, barConf, alt: { half: Math.round(fb * 50) / 100, double: Math.round(fb * 200) / 100 }, nb: idx.length, regu, trouves, total };
  }
  // changement d'interprétation du tempo d'un morceau (×½ / ×2) : garde le temps fort là où il est
  function octave(bpm, b0, bar, sens) {
    const d0 = debut(bpm, b0, bar), b2 = bpm * sens;
    return { bpm: Math.round(b2 * 100) / 100, b0: d0, bar: 0 };
  }
  return { MESURE, MULTES, clamp, wrap, beat, debut, grille, aimant, tempoMatch, tempoDeck, mediane, tempo, octave };
})();
