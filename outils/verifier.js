#!/usr/bin/env node
/* TAMBOUR·5 — vérification avant de rendre (la même que la compilation iPad, mais depuis Windows).
 *
 *   node outils/verifier.js
 *
 *  1. les deux fichiers fabriqués (moteur.js, tb-synth-module.js) correspondent-ils à leurs sources ? (assembler --verifier)
 *  2. chaque fichier .js de www/ se compile-t-il ? (node --check)
 *  3. chaque .js de www/ est-il appelé par index.html (sauf les fichiers fabriqués, chargés à part) ?
 *
 * Sans dépendance : Node 18 ou plus suffit. Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const RACINE = path.join(__dirname, '..'), WWW = path.join(RACINE, 'www');
let soucis = 0;
const ko = (m) => { console.error('✗ ' + m); soucis++; };

// ---------- 1. moteur assemblé ----------
const asm = spawnSync(process.execPath, [path.join(__dirname, 'assembler.js'), '--verifier'], { cwd: RACINE, encoding: 'utf8' });
process.stdout.write(asm.stdout || '');
if (asm.status !== 0) { console.error((asm.stderr || '').trim()); ko('le moteur assemblé ne correspond plus à ses morceaux'); }

// ---------- 2. syntaxe ----------
const fichiers = [];
(function marcher(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { marcher(p); continue; }
    if (f.endsWith('.js')) fichiers.push(p);
  }
})(WWW);
for (const f of fichiers) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) ko(`${path.relative(RACINE, f)} : ${(r.stderr || '').split('\n')[0]}`);
}

// ---------- 3. fichiers appelés par la page ----------
// tb-synth-module.js est le secours du moteur temps réel : le moteur le charge lui-même, pas index.html
const FABRIQUES = new Set(['moteur/tb-synth-module.js']);
const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
const appels = new Set([...html.matchAll(/<script src="([^"]+\.js)"/g)].map((m) => m[1].replace(/\\/g, '/')));
for (const f of fichiers) {
  const rel = path.relative(WWW, f).replace(/\\/g, '/');
  if (!FABRIQUES.has(rel) && !appels.has(rel)) ko(`${rel} n'est appelé ni par index.html ni par le moteur`);
}
for (const a of appels) if (!fs.existsSync(path.join(WWW, a))) ko(`index.html appelle ${a}, qui n'existe pas`);

if (soucis) { console.error(`\n${soucis} problème(s).`); process.exit(1); }
console.log(`✓ ${fichiers.length} fichiers JavaScript, ${appels.size} appels dans index.html : tout est bon.`);
