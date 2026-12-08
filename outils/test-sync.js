#!/usr/bin/env node
/* TAMBOUR·5 — essai · grille DJ, aimantation, choix demi/double temps et détection de tempo (www/moteur/dj-sync.js).
 * Aucune dépendance, aucun navigateur : « node outils/test-sync.js ».
 * On fabrique des courbes d'attaques synthétiques (clics à tempo connu, temps fort accentué, bruit) et on vérifie
 * que la détection et les calculs de grille sont justes. Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

// ---------- charge le module pur tel quel (il ne dépend de rien) ----------
const RACINE = path.join(__dirname, '..');
const ctx = vm.createContext({ setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(path.join(RACINE, 'www', 'moteur', 'dj-sync.js'), 'utf8'), ctx, { filename: 'dj-sync.js' });
const S = vm.runInContext('TB_SYNC', ctx);

let echecs = 0, total = 0;
function verifie(nom, cond, detail) {
  total++;
  if (cond) console.log('  ✓ ' + nom + (detail ? ' — ' + detail : ''));
  else { echecs++; console.log('  ✗ ' + nom + (detail ? ' — ' + detail : '')); }
}
const proche = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------- fabrique une courbe d'attaques : clics à tempo connu ----------
// bpm, b0 (s), sec, bps ; accents sur le 1er temps de chaque mesure ; croches à .35 ; bruit léger
let graine = 12345; const alea = () => ((graine = (graine * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
function attaques(bpm, b0, sec, bps, opt) {
  opt = opt || {};
  const n = Math.ceil(sec * bps), on = new Float32Array(n), per = 60 / bpm;
  const crans = [];
  for (let t = b0; t < sec; t += per) crans.push([t, 1]);
  if (opt.croches) for (let t = b0; t < sec; t += per / 2) crans.push([t, .35]);
  for (const [t, v] of crans) on[Math.round(t * bps)] = Math.max(on[Math.round(t * bps)], v);
  if (opt.accent) for (let k = 0; b0 + k * per < sec; k++) if (k % 4 === 0) { const i = Math.round((b0 + k * per) * bps); on[i] = 1.8; }
  if (opt.bruit) for (let i = 0; i < n; i++) on[i] += alea() * opt.bruit;
  return on;
}
(async () => {
  console.log('TB_SYNC — grille et quantisation');
  // aimantation sur les temps et les mesures
  verifie('aimant 1 temps', proche(S.aimant(0.71, 120, .2, 0, 1), .7, 1e-9));
  verifie('aimant 1 mesure (bar=1)', proche(S.aimant(2.0, 120, .2, 1, 4), 2.7, 1e-9), 'début de mesure 0,7 s');
  verifie('aimant q=0 ne change rien', S.aimant(1.234, 120, 0, 0, 0) === 1.234);
  const g = S.grille(2.7, 120, .2, 1);
  verifie('grille mesure/time', g.mesure === 2 && g.dans === 0 && g.n === 4, `mesure ${g.mesure}, dans ${g.dans}`);
  // choix demi / double temps : on ne change la vitesse que si c'est nécessaire
  let m = S.tempoMatch(120, 100);
  verifie('120 ↔ 100 : ×1, +20 %', m.mult === 1 && proche(m.ratio, 1.2, 1e-9), `mult ${m.mult}, ratio ${m.ratio.toFixed(3)}`);
  m = S.tempoMatch(174, 87);
  verifie('174 ↔ 87 : ×2, vitesse 1', m.mult === 2 && proche(m.ratio, 1, 1e-9), `mult ${m.mult}, ratio ${m.ratio}`);
  m = S.tempoMatch(120, 240);
  verifie('120 ↔ 240 : ×½, vitesse 1', m.mult === .5 && proche(m.ratio, 1, 1e-9), `mult ${m.mult}, ratio ${m.ratio}`);
  m = S.tempoMatch(120, 90);
  verifie('120 ↔ 90 : ×1, hors plage', m.mult === 1 && m.horsPlage === true, `ratio ${m.ratio.toFixed(3)}`);
  m = S.tempoMatch(60, 120);
  verifie('60 ↔ 120 : ×½, vitesse 1', m.mult === .5 && proche(m.ratio, 1, 1e-9), `mult ${m.mult}, ratio ${m.ratio}`);
  verifie('tempoDeck', proche(S.tempoDeck(100, 1.2, 1), 120, 1e-9));
  // octave (correction manuelle du BPM)
  const o = S.octave(120, .2, 1, .5);
  verifie('octave ÷2 garde le temps fort', o.bpm === 60 && proche(o.b0, .7, 1e-9) && o.bar === 0);
  verifie('médiane', S.mediane([1, 2, 100, 3, 2]) === 2);

  console.log('\nTB_SYNC — détection de tempo (courbes d’attaques synthétiques)');
  const cas = [
    { nom: '128 BPM, b0 0,25 s, temps fort accentué', bpm: 128, b0: .25, sec: 24, opt: { accent: true } },
    { nom: '90 BPM, b0 0,40 s, croches', bpm: 90, b0: .4, sec: 30, opt: { croches: true } },
    { nom: '140 BPM, b0 0,10 s', bpm: 140, b0: .1, sec: 20, opt: {} },
    { nom: '174 BPM → 87 (replié)', bpm: 174, b0: .2, sec: 24, opt: {} },
    { nom: '75 BPM → 150 (replié)', bpm: 75, b0: .3, sec: 24, opt: {} },
    { nom: '200 BPM → 100 (replié)', bpm: 200, b0: .15, sec: 24, opt: {} },
    { nom: '60 BPM → 120 (replié)', bpm: 60, b0: .5, sec: 30, opt: {} },
    { nom: '45 BPM → 90 (replié)', bpm: 45, b0: .2, sec: 40, opt: {} },
  ];
  for (const c of cas) {
    const on = attaques(c.bpm, c.b0, c.sec, 150, c.opt);
    const r = await S.tempo(on, 150);
    const attendu = c.bpm >= 78 && c.bpm < 160 ? c.bpm : (c.bpm < 78 ? c.bpm * 2 : c.bpm / 2);
    const perA = 60 / attendu, perR = 60 / (r.bpm || 1);
    const ecartB0 = r.bpm > 0 ? Math.abs((r.b0 - c.b0) - Math.round((r.b0 - c.b0) / perA) * perA) : 9;
    const b0ok = ecartB0 <= .03;
    verifie(c.nom, proche(r.bpm, attendu, .2) && b0ok,
      `bpm ${r.bpm} (attendu ~${attendu}), b0 ${r.b0.toFixed(3)} (attendu ${c.b0}), conf ${r.conf.toFixed(2)}, bar ${r.bar}/${r.barConf.toFixed(2)}`);
    if (c.opt.accent) verifie('  temps fort (bar=0)', r.bar === 0 && r.barConf > .2, `bar ${r.bar}, barConf ${r.barConf.toFixed(2)}`);
    verifie('  confiance haute', r.conf > .5, `conf ${r.conf.toFixed(2)}`);
  }
  // silence / bruit : pas de tempo crédible
  const rnd = new Float32Array(150 * 20); for (let i = 0; i < rnd.length; i++) rnd[i] = alea();
  const rb = await S.tempo(rnd, 150);
  verifie('bruit : pas de tempo', rb.bpm === 0 || rb.conf < .45, `bpm ${rb.bpm}, conf ${rb.conf.toFixed(2)}`);
  const vide = await S.tempo(new Float32Array(150 * 5), 150);
  verifie('silence : bpm 0', vide.bpm === 0, `bpm ${vide.bpm}`);
  // moitié moins de mémoire : la détection tient sur un extrait court
  const court = attaques(126, .1, 8, 150, { accent: true });
  const rc = await S.tempo(court, 150);
  verifie('extrait de 8 s', proche(rc.bpm, 126, .3), `bpm ${rc.bpm}, conf ${rc.conf.toFixed(2)}`);
  // morceau très court de 2 s : le tempo peut être imprécis, mais la confiance doit le dire
  const tresCourt = attaques(128, .05, 2, 150, {});
  const rtc = await S.tempo(tresCourt, 150);
  verifie('extrait de 2 s : confiance prudente', rtc.bpm === 0 || rtc.conf < .8 || proche(rtc.bpm, 128, 2), `bpm ${rtc.bpm}, conf ${rtc.conf.toFixed(2)}`);
  // nappe tenue (presque aucune attaque) : pas de BPM inventé
  const nappe = new Float32Array(150 * 30); for (let i = 0; i < nappe.length; i++) nappe[i] = Math.max(0, Math.sin(i / 900)) * .05;
  const rn = await S.tempo(nappe, 150);
  verifie('nappe : pas de tempo', rn.bpm === 0 || rn.conf < .45, `bpm ${rn.bpm}, conf ${rn.conf.toFixed(2)}`);

  console.log(`\n${total - echecs}/${total} vérifications passent.`);
  if (echecs) { console.error(echecs + ' échec(s).'); process.exit(1); }
})();

