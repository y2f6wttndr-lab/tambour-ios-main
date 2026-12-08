'use strict';
/* TAMBOUR·5 — essai du processeur AudioWorklet « tb-deck » (platine du module DJ) : PLL de phase sans saut de position.
 *
 * Le vrai moteur tourne dans un AudioWorkletGlobalScope. Ici, un bac « vm » fournit les globales du worklet
 * (sampleRate, currentTime, AudioWorkletProcessor, registerProcessor, self), évalue www/moteur/synthe-worklet.js,
 * puis pilote le processeur tb-deck par ses messages (grid, clk, sync, load, set, seek, shift, loop, ext) et par
 * des blocs de 128 échantillons, en faisant avancer currentTime.
 *
 * Ce qui est vérifié : la PLL recale la phase en assouplissant la vitesse (rate pour la source interne, corr pour le
 * vinyle) au lieu de déplacer la tête de lecture ; conditions de gel (pause, scratch, boucle courte) ; message st
 * enrichi (dq, phc) ; interprétation demi/double temps (mult = 0,5 ou 2).
 *
 * Aucune dépendance (module « vm » de Node seulement). Lancer : node outils/essai-worklet-platine.js
 * Licence : GPL-3.0 (voir CREDITS.md)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SR = 48000, N = 128, DT = N / SR;
const FICHIER = path.join(__dirname, '..', 'www', 'moteur', 'synthe-worklet.js');

let nbVerifs = 0, nbEchecs = 0;
function verif(ok, msg) { nbVerifs++; if (!ok) nbEchecs++; console.log((ok ? '✓' : '✗') + ' ' + msg); }
function f(x, n = 4) { return (Math.abs(x) < 1e-12 ? 0 : x).toFixed(n); }

// ---- bac AudioWorkletGlobalScope simulé ----
function bac() {
  const reg = {};
  class AudioWorkletProcessor {
    constructor() { const port = { posted: [], onmessage: null, postMessage(m) { port.posted.push(m); } }; this.port = port; }
  }
  const g = { sampleRate: SR, currentTime: 0, AudioWorkletProcessor, registerProcessor: (nom, c) => { reg[nom] = c; }, self: {}, console };
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(FICHIER, 'utf8'), g, { filename: 'synthe-worklet.js' });
  vm.runInContext('TB_SYNTH_WORKLET(null)', g, { filename: 'appel-worklet.js' });
  if (!reg['tb-deck']) throw new Error('le processeur tb-deck n\'est pas enregistré');
  return { ctx: g, deck: new reg['tb-deck'](), t: 0 };
}

// ---- morceau synthétique : sinus 220 Hz, 12 s par défaut ----
function morceau(duree = 12, sr = SR) {
  const n = Math.round(duree * sr), L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = .5 * Math.sin(2 * Math.PI * 220 * i / sr); L[i] = v; R[i] = v; }
  return { L, R };
}

function envoyer(h, m) { h.deck.port.onmessage({ data: m }); }

// platine prête : morceau chargé, source/pitch, grille, transport TAMBOUR
function platine(opt) {
  const h = bac(), sr = opt.sr || SR, m = morceau(opt.duree, sr);
  envoyer(h, { y: 'load', L: m.L, R: m.R, sr });
  envoyer(h, { y: 'set', o: { src: opt.src || 0, play: opt.play ? 1 : 0, rate: opt.rate == null ? 1 : opt.rate, corr: opt.corr == null ? 1 : opt.corr, ist: 1, vol: 1 } });
  envoyer(h, { y: 'grid', bpm: opt.bpm, b0: opt.b0, mult: opt.mult });
  envoyer(h, { y: 'sync', on: opt.sync == null ? 1 : opt.sync });
  envoyer(h, { y: 'clk', run: opt.run == null ? 1 : opt.run, bpm: opt.transportBpm || 120, t0: h.t });
  return h;
}

// position de la tête qui met la platine pile sur un temps de la grille, décalée de « decale » temps (en temps de platine)
function posAligne(h, decale) {
  const d = h.deck, beat = 60 / d.bpm, phT = (h.t - d.refT0) * (d.refBpm / 60) / d.mult;
  return (d.b0 + (phT + (decale || 0)) * beat) * d.sr;
}

// simule « duree » secondes de blocs de 128 échantillons ; rend les mesures utiles
function simuler(h, duree, opt) {
  opt = opt || {};
  const nb = Math.round(duree / DT), L = new Float32Array(N), R = new Float32Array(N);
  const res = {
    tMauvais: -1, maxDq: 0, maxDqFin: 0, maxPhc: 0, sp: 0, dq: 0, phc: 0, pos: 0,
    minRatio: 9, maxRatio: 0, maxSaut: 0, maxSortie: 0, minSp: 9, maxSp: -9, gel: 0, blocs: nb
  };
  const ign = opt.ignorer | 0;
  let posPrec = h.deck.pos, sortiePrec = 0;
  for (let b = 0; b < nb; b++) {
    h.ctx.currentTime = h.t;
    if (opt.avant) opt.avant(h, b, h.t);
    h.deck.process([[]], [[L, R]]);
    const d = h.deck, dp = d.pos - posPrec; posPrec = d.pos;
    const rs = d.sr / SR, nom = d.sp * rs * N;
    if (b >= ign && h.t > .5 && nom > 1e-9) {
      const ratio = dp / nom;
      if (ratio < res.minRatio) res.minRatio = ratio;
      if (ratio > res.maxRatio) res.maxRatio = ratio;
      const saut = Math.abs(dp - nom);
      if (saut > res.maxSaut) res.maxSaut = saut;
    }
    // continuité de la sortie : plus grand écart entre deux échantillons voisins (et entre deux blocs)
    let md = Math.abs(L[0] - sortiePrec);
    for (let j = 1; j < N; j++) { const a = Math.abs(L[j] - L[j - 1]); if (a > md) md = a; }
    if (b >= ign && h.t > .5 && md > res.maxSortie) res.maxSortie = md;
    sortiePrec = L[N - 1];
    const ad = Math.abs(d.dq);
    if (ad >= .01) res.tMauvais = h.t;
    if (ad > res.maxDq) res.maxDq = ad;
    if (opt.finDepuis != null && h.t >= opt.finDepuis && ad > res.maxDqFin) res.maxDqFin = ad;
    if (Math.abs(d.phC) > res.maxPhc) res.maxPhc = Math.abs(d.phC);
    if (d.sp < res.minSp) res.minSp = d.sp;
    if (d.sp > res.maxSp) res.maxSp = d.sp;
    if (d.dq === 0) res.gel++;
    res.sp = d.sp; res.dq = d.dq; res.phc = d.phC; res.pos = d.pos;
    if (opt.apres) opt.apres(h, b, res);
    h.t += DT;
  }
  return res;
}

// un seul bloc (pour vérifier qu'un message ne fait pas sauter la position au bloc suivant)
function unBloc(h) {
  h.ctx.currentTime = h.t;
  const L = new Float32Array(N), R = new Float32Array(N);
  h.deck.process([[]], [[L, R]]);
  h.t += DT;
  return { L, R };
}

function verifierSt(h, prefixe) {
  const sts = h.deck.port.posted.filter(m => m.y === 'st');
  let champs = true, finis = true, bornes = true;
  for (const s of sts) {
    for (const k of ['pos', 'sp', 'tc', 'hz', 'lev', 'ref', 'q', 't', 'dq', 'phc']) if (!(k in s)) champs = false;
    if (!Number.isFinite(s.pos) || !Number.isFinite(s.sp) || !Number.isFinite(s.t) || !Number.isFinite(s.dq) || !Number.isFinite(s.phc)) finis = false;
    if (Math.abs(s.dq) > .5 || Math.abs(s.phc) > .1) bornes = false;
  }
  verif(sts.length > 0, prefixe + ' messages st émis (' + sts.length + ')');
  verif(champs, prefixe + ' st contient pos, sp, tc, hz, lev, ref, q, t, dq, phc');
  verif(finis, prefixe + ' st : nombres finis');
  verif(bornes, prefixe + ' st : dq dans [−½, ½] temps et |phc| ≤ 0,1');
}

console.log('ESSAI WORKLET PLATINE — PLL de phase sans saut de position\n');

/* a) morceau 100 BPM, grille b0 = 0,3 s, transport 120 BPM : la vitesse effective doit valoir 1,2 et dq tendre vers 0. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: (.3 + .15) * h.deck.sr });          // 0,25 temps en avance
  const m = simuler(h, 6, { finDepuis: 3 });
  verif(m.tMauvais >= 0 && m.tMauvais < 3, 'a) |dq| < 0,01 temps à partir de ' + f(m.tMauvais, 2) + ' s (< 3 s)');
  verif(m.maxDqFin < .01, 'a) |dq| max après convergence (t ≥ 3 s) = ' + f(m.maxDqFin, 5) + ' temps');
  verif(Math.abs(m.dq) < .01, 'a) dq final = ' + f(m.dq, 4) + ' temps');
  verif(m.maxPhc <= .08 + 1e-9, 'a) |phc| max = ' + f(m.maxPhc, 4) + ' (≤ 0,08)');
  verif(Math.abs(m.sp - 1.2) < 2e-3, 'a) vitesse effective converge vers 1,2 (' + f(m.sp, 5) + ')');
  verif(m.minRatio >= .5 && m.maxRatio <= 1.5, 'a) continuité de position : Δpos/bloc dans [' + f(m.minRatio, 3) + ', ' + f(m.maxRatio, 3) + '] × sp·128/48000 (saut max ' + f(m.maxSaut, 2) + ' éch.)');
  verif(m.maxSaut < 2, 'a) aucun saut de position : |Δpos − sp·128/48000| max = ' + f(m.maxSaut, 3) + ' éch.');
  verif(m.maxSortie < .05, 'a) continuité de sortie : écart max entre échantillons voisins = ' + f(m.maxSortie, 4));
  verifierSt(h, 'a)');
}

/* b) grand écart de 0,4 temps : la PLL rattrape sans que la tête de lecture saute. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1 });
  simuler(h, 1);                                                  // platine calée
  envoyer(h, { y: 'seek', p: posAligne(h, .4) });                  // 0,4 temps en avance
  const avant = h.deck.pos;
  unBloc(h);
  const dp = h.deck.pos - avant, sp0 = h.deck.sp;
  verif(dp > .5 * sp0 * N && dp < 1.5 * sp0 * N, 'b) écart de 0,4 temps : la position ne saute pas au bloc suivant (+' + f(dp, 1) + ' éch.)');
  const m = simuler(h, 6, { ignorer: 8 });
  verif(Math.abs(m.dq) < .01, 'b) grand écart : dq final = ' + f(m.dq, 4) + ' temps (calé à ' + f(m.tMauvais, 2) + ' s)');
  verif(m.maxPhc <= .08 + 1e-9, 'b) grand écart : |phc| max = ' + f(m.maxPhc, 4) + ' (borné)');
  verif(m.minRatio >= .5 && m.maxRatio <= 1.5, 'b) grand écart : continuité de position [' + f(m.minRatio, 3) + ', ' + f(m.maxRatio, 3) + ']');
  verif(h.deck.phC === h.deck.phC && Math.abs(h.deck.phC) <= .1, 'b) grand écart : phc fini et borné en fin de course');
}

/* c) platine en pause : la correction est gelée, phc retombe à 0, aucune dérive de position. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: posAligne(h, .3) });
  simuler(h, .3);                                                 // la correction monte avant la pause
  verif(Math.abs(h.deck.phC) > .02, 'c) correction en cours avant la pause (phc = ' + f(h.deck.phC, 4) + ')');
  envoyer(h, { y: 'set', o: { play: 0 } });
  const m = simuler(h, 2, { ignorer: 1 });
  verif(m.maxDq === 0 && m.gel === m.blocs, 'c) pause : correction gelée (dq = 0 sur tous les blocs)');
  verif(Math.abs(m.phc) < 1e-3, 'c) pause : phc retombe à 0 (' + m.phc.toExponential(1) + ')');
  const pA = h.deck.pos;
  simuler(h, 1);
  verif(Math.abs(h.deck.pos - pA) < 2, 'c) pause : position stable, aucune dérive (' + f(Math.abs(h.deck.pos - pA), 2) + ' éch. sur 1 s)');
}

/* d) vinyle (module natif : messages ext) : PLL active à vitesse stable, gelée dès que la main fait varier la vitesse. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1, corr: 1.2, src: 1, sync: 1 });
  let tExt = -1;
  const stable = (h, b, t) => { if (t - tExt >= .01) { tExt = t; envoyer(h, { y: 'ext', on: 1, v: 1, hz: 1000, lev: .5, q: 2 }); } };
  simuler(h, 1.6, { avant: stable });                             // décodeur et vitesse lissée se posent
  envoyer(h, { y: 'seek', p: posAligne(h, .2) });
  const m1 = simuler(h, 2, { avant: stable });
  verif(m1.maxPhc > .02, 'd) vinyle stable : PLL active (|phc| max = ' + f(m1.maxPhc, 4) + ')');
  verif(Math.abs(m1.dq) < .01, 'd) vinyle stable : dq converge (' + f(m1.dq, 4) + ' temps)');
  // nouvelle avance de phase juste avant le scratch : la correction est vivante, elle devra décroître sans être combattue
  envoyer(h, { y: 'seek', p: posAligne(h, .2) });
  simuler(h, .3, { avant: stable });
  verif(Math.abs(h.deck.phC) > .02, 'd) vinyle : correction vivante avant le scratch (phc = ' + f(h.deck.phC, 4) + ')');
  // scratch : vitesses fortes et changeantes, bien plus rapides que le lissage 250 ms → la PLL doit lâcher
  let k = 0;
  const vals = [.4, 2.4, .2, 1.9, -.6, 2.8, .9, 2.2, .1, 1.6];
  const scratch = (h, b, t) => { if (t - tExt >= .01) { tExt = t; envoyer(h, { y: 'ext', on: 1, v: vals[(k++) % vals.length], hz: 1000, lev: .4, q: 2 }); } };
  const m2 = simuler(h, 1.2, { avant: scratch });
  verif(m2.gel / m2.blocs > .8, 'd) scratch : PLL gelée (' + f(100 * m2.gel / m2.blocs, 0) + ' % des blocs à dq = 0)');
  verif(m2.maxSp - m2.minSp > 1, 'd) scratch : la vitesse suit la main (sp de ' + f(m2.minSp, 2) + ' à ' + f(m2.maxSp, 2) + ')');
  envoyer(h, { y: 'ext', on: 0 });                                // main levée / aiguille levée : plus de timecode
  const m3 = simuler(h, .6);
  verif(m3.maxDq === 0, 'd) vinyle arrêté : dq = 0 (gel)');
  verif(Math.abs(m3.phc) < .01, 'd) vinyle arrêté : phc retombe (' + f(m3.phc, 4) + ')');
}

/* e) boucles : 4 temps (longueur entière) → PLL autorisée ; 1/8 de temps → gel. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: .3 * h.deck.sr });
  simuler(h, 1);
  const a = Math.round(h.deck.pos), b = a + Math.round(4 * .6 * h.deck.sr);
  envoyer(h, { y: 'loop', a, b });
  envoyer(h, { y: 'seek', p: posAligne(h, .1) });
  const m1 = simuler(h, 2.5);
  verif(m1.maxPhc > .01, 'e) boucle de 4 temps : PLL autorisée (|phc| max = ' + f(m1.maxPhc, 4) + ')');
  verif(Math.abs(m1.dq) < .01, 'e) boucle de 4 temps : dq converge (' + f(m1.dq, 4) + ' temps)');
  envoyer(h, { y: 'seek', p: posAligne(h, .2) });
  simuler(h, .3);
  verif(Math.abs(h.deck.phC) > .02, 'e) correction vivante avant la boucle courte (phc = ' + f(h.deck.phC, 4) + ')');
  envoyer(h, { y: 'loop', a, b: a + Math.round(.125 * .6 * h.deck.sr) });
  const m2 = simuler(h, 1);
  verif(m2.maxDq === 0, 'e) boucle de 1/8 de temps : PLL gelée (dq = 0)');
  verif(Math.abs(m2.phc) < .01, 'e) boucle de 1/8 de temps : phc retombe (' + f(m2.phc, 4) + ')');
}

/* f) grille changée en cours de route (b0) : aucune position ne saute, la PLL se recale. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: .3 * h.deck.sr });
  simuler(h, 1.5);
  const avant = h.deck.pos;
  envoyer(h, { y: 'grid', bpm: 100, b0: .4, mult: 1 });
  verif(h.deck.pos === avant, 'f) grille changée : la position ne saute pas (pos = ' + f(avant, 1) + ' éch.)');
  const m = simuler(h, 3);
  verif(Math.abs(m.dq) < .01, 'f) grille changée : la PLL se recale (dq final = ' + f(m.dq, 4) + ' temps)');
  verif(m.minRatio >= .5 && m.maxRatio <= 1.5, 'f) grille changée : continuité de position [' + f(m.minRatio, 3) + ', ' + f(m.maxRatio, 3) + ']');
  verif(m.maxPhc <= .08 + 1e-9, 'f) grille changée : |phc| max = ' + f(m.maxPhc, 4) + ' (borné)');
}

/* g) interprétation demi/double temps : mult = 2 (grille 87, transport 174) et mult = 0,5 (grille 120, transport 60). */
{
  const h = platine({ bpm: 87, b0: .3, mult: 2, transportBpm: 174, rate: 1, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: posAligne(h, .22) });
  const m = simuler(h, 5);
  verif(Math.abs(m.sp - 1) < 2e-3, 'g) mult = 2 (grille 87, transport 174) : lecture converge vers 1,0 (' + f(m.sp, 5) + ')');
  verif(Math.abs(m.dq) < .01, 'g) mult = 2 : dq converge vers 0 (' + f(m.dq, 4) + ' temps)');
  verif(m.maxPhc <= .08 + 1e-9, 'g) mult = 2 : |phc| borné (' + f(m.maxPhc, 4) + ')');
  verif(m.minRatio >= .5 && m.maxRatio <= 1.5, 'g) mult = 2 : continuité de position [' + f(m.minRatio, 3) + ', ' + f(m.maxRatio, 3) + ']');
  envoyer(h, { y: 'grid', bpm: 87, b0: .3, mult: 3 });
  verif(h.deck.mult === 1, 'g) mult invalide (3) : ramené à 1');
}
{
  const h = platine({ bpm: 120, b0: .3, mult: .5, transportBpm: 60, rate: 1, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: posAligne(h, .2) });
  const m = simuler(h, 5);
  verif(Math.abs(m.sp - 1) < 2e-3, 'g) mult = 0,5 (grille 120, transport 60) : lecture converge vers 1,0 (' + f(m.sp, 5) + ')');
  verif(Math.abs(m.dq) < .01, 'g) mult = 0,5 : dq converge vers 0 (' + f(m.dq, 4) + ' temps)');
  verif(m.maxPhc <= .08 + 1e-9, 'g) mult = 0,5 : |phc| borné (' + f(m.maxPhc, 4) + ')');
}

/* h) protocole : remises à zéro (seek/shift), arrêt de l'horloge, sync on/off non brutal. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1 });
  envoyer(h, { y: 'seek', p: posAligne(h, .3) });
  simuler(h, .5);
  verif(Math.abs(h.deck.phC) > .02, 'h) correction en cours avant le changement d\'horloge (phc = ' + f(h.deck.phC, 4) + ')');
  envoyer(h, { y: 'clk', run: 0, bpm: 120, t0: h.t });
  const m = simuler(h, .5);
  verif(m.maxDq === 0, 'h) clk run = 0 : correction gelée (dq = 0)');
  verif(Math.abs(m.phc) < 1e-3, 'h) clk run = 0 : phc retombe à 0 (' + m.phc.toExponential(1) + ')');
  const p = h.deck.phC;
  envoyer(h, { y: 'sync', on: 0 });
  envoyer(h, { y: 'sync', on: 1 });
  verif(h.deck.phC === p, 'h) sync on : phC n\'est pas remis à zéro brutalement');
  envoyer(h, { y: 'clk', run: 1, bpm: 120, t0: h.t });
  envoyer(h, { y: 'shift', d: 480 });
  verif(h.deck.phC === 0, 'h) shift : phC remis à 0 (la position, elle, a sauté de 480 éch.)');
  envoyer(h, { y: 'seek', p: 4800 });
  verif(h.deck.phC === 0, 'h) seek : phC remis à 0');
  envoyer(h, { y: 'tcreset' });
  verif(h.deck.phC === 0 && h.deck.bpm === 100 && h.deck.b0 === .3, 'h) tcreset : phC remis à 0, grille conservée');
}

/* i) morceau à 44,1 kHz dans une sortie à 48 kHz (cas réel d'un MP3 décodé) : la phase et les boucles restent justes. */
{
  const h = platine({ bpm: 100, b0: .3, mult: 1, transportBpm: 120, rate: 1.2, play: 1, sync: 1, sr: 44100 });
  envoyer(h, { y: 'seek', p: posAligne(h, .2) });
  const m = simuler(h, 4);
  verif(Math.abs(m.dq) < .01, 'i) fichier 44,1 kHz : dq converge (' + f(m.dq, 4) + ' temps)');
  verif(Math.abs(m.sp - 1.2) < 2e-3, 'i) fichier 44,1 kHz : vitesse effective 1,2 (' + f(m.sp, 5) + ')');
  verif(m.minRatio >= .5 && m.maxRatio <= 1.5, 'i) fichier 44,1 kHz : continuité de position [' + f(m.minRatio, 3) + ', ' + f(m.maxRatio, 3) + ']');
  const a = Math.round(h.deck.pos), b = a + Math.round(4 * .6 * 44100);   // 4 temps de 0,6 s, en échantillons du fichier
  envoyer(h, { y: 'loop', a, b });
  envoyer(h, { y: 'seek', p: posAligne(h, .1) });
  const m2 = simuler(h, 1.5);
  verif(m2.maxPhc > .01, 'i) fichier 44,1 kHz : boucle de 4 temps autorisée (|phc| max = ' + f(m2.maxPhc, 4) + ')');
  envoyer(h, { y: 'loop', a, b: a + Math.round(.125 * .6 * 44100) });
  const m3 = simuler(h, .8);
  verif(m3.maxDq === 0, 'i) fichier 44,1 kHz : boucle de 1/8 de temps gelée (dq = 0)');
}

console.log('');
if (nbEchecs) { console.log('✗ ' + nbEchecs + ' échec(s) sur ' + nbVerifs + ' vérifications'); process.exitCode = 1; }
else console.log('✓ ' + nbVerifs + ' vérifications : OK');
