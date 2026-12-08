#!/usr/bin/env node
/* TAMBOUR·5 — assemblage du moteur.
 *
 *   node outils/assembler.js             refait les deux fichiers fabriqués (s'ils ont changé) :
 *        www/moteur/moteur.js            ← sources/moteur/NN-*.js, dans l'ordre des numéros, dans une seule fonction (même portée qu'avant)
 *        www/moteur/tb-synth-module.js   ← moteur temps réel + modules sonores appelés dans www/index.html (secours si blob: et data: sont refusés)
 *   node outils/assembler.js --verifier  ne modifie rien ; échoue si un fichier fabriqué n'est plus à jour (utilisé par la compilation iPad)
 *
 * Les deux fichiers fabriqués s'écrivent en LF, même sous Windows : la vérification compare donc le même texte sur le PC et sur le Mac.
 *
 * Contrôles : chaque morceau doit déclarer des noms qui lui sont propres, le moteur assemblé doit se compiler,
 * et une erreur est rapportée avec le nom du morceau et sa ligne, pas avec la ligne de moteur.js.
 * Sans dépendance : Node 18 ou plus suffit.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const RACINE = path.join(__dirname, '..'), WWW = path.join(RACINE, 'www'), SRC = path.join(RACINE, 'sources', 'moteur');
const VERIF = process.argv.includes('--verifier');
let erreurs = 0;
const echec = (m) => { console.error('✗ ' + m); erreurs++; };
// les deux fichiers fabriqués s'écrivent en LF, quel que soit le système : la vérification compare ainsi le même texte partout
const toLF = (t) => String(t).replace(/\r\n/g, '\n');

/* ---------- 1. moteur.js ---------- */
const parts = fs.readdirSync(SRC).filter((f) => /^\d\d-[\w-]+\.js$/.test(f)).sort();
if (!parts.length) { console.error('✗ aucun morceau dans sources/moteur/'); process.exit(1); }
const ENTETE = '/* FICHIER FABRIQUÉ — NE PAS MODIFIER À LA MAIN.\n' +
  ' * Le moteur est écrit en morceaux dans sources/moteur/ (un fichier par partie) ; après une modification, lancer :\n' +
  ' *   node outils/assembler.js\n' +
  ' * La compilation iPad (GitHub Actions) refuse un moteur.js qui ne correspond plus à ses morceaux.\n' +
  ' * Licence : GPL-3.0 (voir CREDITS.md).\n */\n';
let out = ENTETE + 'const TB=(()=>{\n\'use strict\';\n';
const carte = [];          // [première ligne dans moteur.js, morceau]
const decl = new Map();    // nom déclaré au premier niveau → morceau
const RE_DECL = /^(?:async\s+)?(?:function\s*\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/;
for (const f of parts) {
  let txt = fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\r\n/g, '\n');
  if (!txt.endsWith('\n')) txt += '\n';
  carte.push([out.split('\n').length, f]);
  // chaque morceau commence et finit au premier niveau du moteur : seul, dans une fonction, il doit déjà se compiler
  // (une accolade oubliée est ainsi signalée dans son morceau, et pas à la fin du moteur)
  try { new vm.Script('(function(){\n' + txt + '\n})', { filename: f, lineOffset: -1 }); }
  catch (e) { const m = String(e.stack).match(new RegExp(f.replace(/[.-]/g, '\\$&') + ':(\\d+)')); echec(`sources/moteur/${f}` + (m ? `, ligne ${m[1]}` : '') + ` : ${e.message}`); }
  txt.split('\n').forEach((l, k) => {
    const m = l.match(RE_DECL);
    if (!m) return;
    if (decl.has(m[1]) && decl.get(m[1]) !== f) echec(`« ${m[1]} » est déclaré deux fois : ${decl.get(m[1])} et ${f} (ligne ${k + 1})`);
    decl.set(m[1], f);
  });
  out += txt;
}
out += '})();\nif(typeof self!==\'undefined\')self.TB=TB;\n';
const ouEst = (ligne) => { let r = null; for (const [l0, f] of carte) if (ligne >= l0) r = [f, ligne - l0 + 1]; return r; };
try { new vm.Script(out, { filename: 'moteur.js' }); }
catch (e) {
  const m = String(e.stack).match(/moteur\.js:(\d+)/), o = m && ouEst(+m[1]);
  echec(`le moteur assemblé ne se compile pas : ${e.message}` + (o ? ` — dans sources/moteur/${o[0]}, ligne ${o[1]}` : ''));
}

/* ---------- 2. tb-synth-module.js (secours du moteur temps réel) ---------- */
// mêmes modules et même ordre que la page : on lit les <script src="moteur/modules/…"> de www/index.html
const index = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
const mods = [...index.matchAll(/<script src="(moteur\/modules\/[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
const ctx = { console, Math, Date, JSON, Object, Array, String, Number, Boolean, Map, Set, WeakMap, Float32Array, Float64Array, Int32Array, Uint8Array, Error, isFinite, isNaN, parseFloat, parseInt };
ctx.self = ctx; ctx.window = undefined;
vm.createContext(ctx);
const charger = (rel) => {
  try { vm.runInContext(fs.readFileSync(path.join(WWW, rel), 'utf8'), ctx, { filename: rel }); }
  catch (e) { echec(`${rel} : ${e.message}`); }
};
['moteur/synthe-worklet.js', 'moteur/modules.js', ...mods].forEach(charger);
let worklet = '';
try {
  const src = vm.runInContext("'('+TB_SYNTH_WORKLET.toString()+')('+(typeof TB_MODULES_DSP=='function'?TB_MODULES_DSP():'null')+');'", ctx);
  // toLF : Function.toString() rend les fins de ligne du fichier lu (CRLF sous Windows) ; les fichiers fabriqués
  // s'écrivent toujours en LF, sinon la vérification comparait deux textes qui ne pouvaient pas être égaux.
  worklet = toLF('// Fichier fabriqué par outils/assembler.js — ne pas modifier à la main.\n' + src + '\n');
  new vm.Script(worklet, { filename: 'tb-synth-module.js' });
  const ids = vm.runInContext("Object.keys(TB_MODULES).filter(k=>typeof TB_MODULES[k].dsp==='function').join(', ')", ctx);
  console.log(`• modules sonores dans le worklet : ${ids || 'aucun'}`);
} catch (e) { echec(`moteur temps réel : ${e.message}`); }

/* ---------- 3. écriture ou vérification ---------- */
const cibles = [['www/moteur/moteur.js', toLF(out)], ['www/moteur/tb-synth-module.js', worklet]];
if (erreurs) { console.error(`\n${erreurs} erreur(s) : rien n'a été écrit.`); process.exit(1); }
let perimes = 0;
for (const [rel, txt] of cibles) {
  const f = path.join(RACINE, rel), avant = fs.existsSync(f) ? toLF(fs.readFileSync(f, 'utf8')) : null;
  if (avant === txt) { console.log(`• ${rel} : à jour`); continue; }
  if (VERIF) { perimes++; console.error(`✗ ${rel} ne correspond plus à ses sources.`); continue; }
  fs.writeFileSync(f, txt);
  console.log(`• ${rel} : refait (${(txt.length / 1024).toFixed(1)} Ko)`);
}
if (perimes) {
  console.error('\nSoit un morceau de sources/moteur/ (ou un module) a changé sans relancer « node outils/assembler.js »,\n' +
    'soit le fichier fabriqué a été modifié à la main : reporter la modification dans sources/moteur/, puis relancer l\'assemblage.');
  process.exit(1);
}
console.log(`✓ moteur : ${parts.length} morceaux, ${decl.size} noms`);
