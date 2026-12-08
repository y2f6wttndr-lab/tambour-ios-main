#!/usr/bin/env node
/* TAMBOUR·5 — aperçu autonome d'un kit d'interface (calques.json + SVG + textures).
 *
 * Fabrique une page HTML qui empile les calques d'un kit, sans réseau et sans serveur : on l'ouvre
 * directement (double-clic, ou depuis l'app Fichiers sur l'iPad). Les états se touchent, les potards et
 * les faders se glissent : c'est la maquette du kit, pas l'app (elle ne sonne pas).
 *
 *   node outils/apercu.js               tous les kits de apercu/kits/ → apercu/apercu-<id>.html + apercu/apercu.html
 *   node outils/apercu.js --kit mixeur  un seul kit (garde l'index des autres)
 *   node outils/apercu.js --liste       les kits trouvés, sans rien écrire
 *
 * Un kit = un dossier de apercu/kits/ avec calques.json, ses SVG et ses textures. Le format des calques
 * est celui des kits d'interface : viewBox (la grille), screen (la fenêtre du moniteur), stack (les couches,
 * de bas en haut), keys / faders / screenKnobs (ce qui se touche), states (ce que chaque état change).
 *
 * Vérification en ligne de commande (Chrome headless) :
 *   chrome --headless=new --virtual-time-budget=3000 --dump-dom "…/apercu-mixeur.html#verifier"
 *   → <html data-etat="svg=… images=…/… cles=…" data-essai="onglet=ok fader=ok">
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const APERCU = path.join(RACINE, 'apercu');
const KITS = path.join(APERCU, 'kits');

const lire = (f) => fs.readFileSync(f, 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (s) => String(s).split(path.sep).join('/');
const estTexture = (id) => /trame|balayage|grille/.test(id);

// ---------------------------------------------------------------- les kits
function lister() {
  const out = [];
  if (!fs.existsSync(KITS)) return out;
  for (const id of fs.readdirSync(KITS).sort()) {
    const dir = path.join(KITS, id);
    if (!fs.statSync(dir).isDirectory() || !fs.existsSync(path.join(dir, 'calques.json'))) continue;
    out.push({ id, dir, calques: JSON.parse(lire(path.join(dir, 'calques.json'))), manquants: [] });
  }
  return out;
}

// lit les SVG, contrôle que chaque couche a son fichier
function preparer(kit) {
  const C = kit.calques;
  const vb = Array.isArray(C.viewBox) ? C.viewBox : [0, 0, 848, 1264];
  kit.W = +vb[2] || 848;
  kit.H = +vb[3] || 1264;
  kit.S = C.screen;
  if (!kit.S || !(kit.S.width > 0) || !(kit.S.height > 0)) {
    throw new Error(kit.id + ' : calques.json n’a pas de « screen » utilisable (x, y, width, height).');
  }
  kit.svg = {};
  const dossierSvg = path.join(kit.dir, 'svg');
  if (fs.existsSync(dossierSvg)) {
    for (const f of fs.readdirSync(dossierSvg)) {
      if (f.toLowerCase().endsWith('.svg')) kit.svg[f] = lire(path.join(dossierSvg, f));
    }
  }
  for (const c of C.stack || []) {
    if (c.kind === 'css-mask' || !c.file || /<[^>]*>/.test(c.file)) continue;   // « lumiere-<classe> » est un gabarit
    if (!fs.existsSync(path.join(kit.dir, c.file))) kit.manquants.push(c.file);
  }
  if (kit.manquants.length) {
    throw new Error(kit.id + ' : fichier(s) manquant(s) — ' + kit.manquants.join(', '));
  }
  return kit;
}

// ---------------------------------------------------------------- la page
function couches(kit) {
  const C = kit.calques, S = kit.S, base = 'kits/' + kit.id;
  const tex = [];
  let zTex = 0;
  const l = [];
  (C.stack || []).forEach((c, i) => {
    const z = i + 1;
    const op = c.opacity != null ? c.opacity : 1;
    const fusion = c.blend && c.blend !== 'normal' ? 'mix-blend-mode:' + esc(c.blend) + ';' : '';
    if (c.kind === 'css-mask') return;   // ces lumières sont déjà dessinées dans la façade (art-<id>)
    if (c.kind === 'svg-inline' || c.kind === 'svg') {
      const s = kit.svg[path.basename(c.file)];
      if (s) l.push('<div class="l" style="opacity:' + op + ';' + fusion + 'z-index:' + z + '">' + s + '</div>');
    } else if (estTexture(c.id)) {
      if (!zTex) zTex = z;
      tex.push('<div class="tex" data-x="' + (-S.x) + '" data-y="' + (-S.y) + '" data-src="' + esc(base + '/' + c.file) +
        '" data-blend="' + esc(c.blend || 'normal') + '" data-op="' + op + '"' +
        ' style="width:' + kit.W + 'px;height:' + kit.H + 'px;background-size:' + kit.W + 'px ' + kit.H + 'px"></div>');
    } else {
      l.push('<img class="l" src="' + esc(base + '/' + c.file) + '" alt="" style="opacity:' + op + ';' + fusion + 'z-index:' + z + '">');
    }
  });
  // la fenêtre du moniteur : elle découpe les textures ; posée à la place de la première d'entre elles
  const crt = zTex
    ? '<div class="crt" id="crt" style="z-index:' + zTex + ';left:' + S.x + 'px;top:' + S.y + 'px;width:' + S.width +
      'px;height:' + S.height + 'px;border-radius:' + (S.radius || 0) + 'px"></div>'
    : '';
  return { crt, l: l.join('\n'), tex: tex.join('\n') };
}

function page(kit) {
  const C = kit.calques, { crt, l, tex } = couches(kit);
  const faders = (C.faders || []).map((f) => ({ id: f.id, x: f.x, top: f.top, bottom: f.bottom, value: f.value, track: f.track }));
  const lcds = C.lcds || [];
  for (const f of faders) {
    const L = lcds.find((x) => x.track === f.track);
    f.levelW = L && L.levelW ? L.levelW : 92;
  }
  const knobs = (C.screenKnobs || []).map((k) => ({ id: k.id, value: k.value }));
  const rayon = Array.isArray(C.knobRange) ? C.knobRange : [-135, 270];   // les kits listent l'angle vrai d'une aiguille
  const W = kit.W, H = kit.H;

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<title>TAMBOUR — aperçu ${esc(C.kit || kit.id)}</title>
<style>
 html,body{margin:0;height:100%;background:#15120e;overflow:hidden;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
 #bar{position:fixed;top:0;left:0;right:0;height:44px;box-sizing:border-box;display:flex;gap:8px;align-items:center;padding:0 10px;background:#0f0d0a;border-bottom:1px solid #2a241c;font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#d8cbb4;z-index:10;white-space:nowrap;overflow:hidden}
 #bar b{color:#f0b45e;letter-spacing:.12em}
 #bar span{color:#8d8578;font-weight:400;overflow:hidden;text-overflow:ellipsis;min-width:0}
 #bar button,#bar a{margin-left:auto;background:#221c14;color:#e8d9bd;border:1px solid #4a3c28;border-radius:6px;padding:6px 9px;font:inherit;font-weight:600;text-decoration:none;white-space:nowrap}
 #bar button + button,#bar a + button{margin-left:0}
 #vue{position:absolute;left:0;right:0;top:44px;bottom:0;overflow:hidden}
 #scene{position:absolute;top:0;left:0;transform-origin:0 0;background:#070606;isolation:isolate}
 /* les calques ne sont que des images : seule une zone tactile (.tb-hit) prend le doigt */
 #scene > .l,#scene > img.l,.crt,.tex{pointer-events:none}
 #scene > .l{position:absolute;inset:0}
 #scene > div.l > svg{display:block;width:100%;height:100%}
 #scene > img.l{display:block;width:100%;height:100%}
 .crt{position:absolute;overflow:hidden}
 .tex{position:absolute;background-repeat:no-repeat}
</style></head>
<body>
<div id="bar"><b>TAMBOUR</b><span>${esc(C.kit || kit.id)}</span>
 <button id="demo">DÉMO</button><button id="off">TOUT ÉTEINDRE</button><a id="retour" href="apercu.html">APERÇUS</a></div>
<div id="vue"><div id="scene" style="width:${W}px;height:${H}px">${crt}${l}${tex}</div></div>
<script>
(function () {
  'use strict';
  var W = ${W}, H = ${H};
  var FADERS = ${JSON.stringify(faders)};
  var KNOBS = ${JSON.stringify(knobs)};
  var ANGLE = ${JSON.stringify(rayon)};
  var scene = document.getElementById('scene'), vue = document.getElementById('vue');

  // ---- mise à l'échelle : la page tient entière, sans défilement ----
  function fit() {
    var s = Math.min(vue.clientWidth / W, vue.clientHeight / H);
    var dx = Math.round((vue.clientWidth - W * s) / 2), dy = Math.round((vue.clientHeight - H * s) / 2);
    scene.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')';
  }
  addEventListener('resize', fit); fit();

  // ---- les textures du tube : posées dans la fenêtre du moniteur ----
  var crt = document.getElementById('crt');
  if (crt) [].forEach.call(scene.querySelectorAll('.tex'), function (t) {
    t.style.left = t.getAttribute('data-x') + 'px';
    t.style.top = t.getAttribute('data-y') + 'px';
    t.style.backgroundImage = 'url("' + t.getAttribute('data-src') + '")';
    t.style.mixBlendMode = t.getAttribute('data-blend') || 'normal';
    t.style.opacity = t.getAttribute('data-op') || 1;
    crt.appendChild(t);
  });

  // ---- touches : appui = allumée / éteinte ; groupes exclusifs (onglets, LCD, mode) ----
  // Les zones tactiles du kit (layer-hit) n'ont pas d'état : c'est la couche « art-<id> » qui en porte un.
  function cible(el) {
    if (el && el.getAttribute && el.getAttribute('data-state') != null) return el;
    var id = el && el.id;
    return id ? scene.querySelector('#art-' + id) : null;
  }
  function etat(el, on) { el.setAttribute('data-state', on ? 'on' : 'off'); }
  function allumer(el, on) {
    etat(el, on);
    var g = el.getAttribute('data-group');
    if (g) [].forEach.call(scene.querySelectorAll('[data-group="' + g + '"]'), function (o) { if (o !== el) etat(o, false); });
    var m = /^art-(mode|song|lcd)-/.exec(el.id || '');
    if (m) [].forEach.call(scene.querySelectorAll('[id^="art-' + m[1] + '-"], [id^="label-' + m[1] + '-"]'), function (o) { if (o !== el) etat(o, false); });
  }
  scene.addEventListener('pointerdown', function (e) {
    var t = e.target;
    if (t.id && /^((fader|sknob)-)/.test(t.id)) return;          // les faders et les potards se glissent
    var el = (t.closest && t.closest('[data-state]')) || cible(t);
    if (!el) return;
    e.preventDefault();
    allumer(el, el.getAttribute('data-state') !== 'on');
    el.setAttribute('data-pressed', '');
    setTimeout(function () { el.removeAttribute('data-pressed'); }, 120);
  }, { passive: false });

  // ---- potards de l'écran : glisser tourne l'aiguille et remplit l'arc ----
  function svgPoint(svg, e) { var p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
  var POSEURS = [];
  [].forEach.call(scene.querySelectorAll('[id^="sknob-"]'), function (h) {
    var nom = h.id.slice(6), g = scene.querySelector('#art-sknob-' + nom);
    if (!g) return;
    var cx = +h.getAttribute('cx'), cy = +h.getAttribute('cy');
    var aiguille = g.querySelector('#needle-' + nom), arc = g.querySelector('.tb-sknob-value');
    var svg = g.ownerSVGElement, drag = false;
    function poser(v) {
      v = Math.max(0, Math.min(1, v));
      if (aiguille) aiguille.setAttribute('transform', 'rotate(' + (ANGLE[0] + ANGLE[1] * v).toFixed(1) + ' ' + cx + ' ' + cy + ')');
      if (arc) arc.setAttribute('stroke-dashoffset', (100 - 100 * v).toFixed(1));
    }
    POSEURS.push(poser);
    function depuis(e) {
      var p = svgPoint(svg, e), a = Math.atan2(p.x - cx, cy - p.y) * 180 / Math.PI;
      poser((a - ANGLE[0]) / ANGLE[1]);
    }
    h.addEventListener('pointerdown', function (e) { e.preventDefault(); drag = true; try { h.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } depuis(e); });
    h.addEventListener('pointermove', function (e) { if (drag) depuis(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { h.addEventListener(t, function () { drag = false; }); });
    var k = KNOBS.filter(function (x) { return x.id === 'sknob-' + nom; })[0];
    if (k && k.value != null) poser(k.value);                 // la valeur du calques.json, pour rester d'accord avec le dessin
  });

  // ---- faders : glisser le long de la course 0 → 10 ----
  var FAD = [];
  FADERS.forEach(function (f) {
    var h = scene.querySelector('#' + f.id), g = scene.querySelector('#art-' + f.id);
    if (!h || !g) return;
    var svg = g.ownerSVGElement;
    var niveau = scene.querySelector('#art-level-' + f.track), etiq = scene.querySelector('#label-level-' + f.track);
    function poser(v) {
      v = Math.max(0, Math.min(1, v));
      g.setAttribute('transform', 'translate(' + f.x + ' ' + (f.bottom - v * (f.bottom - f.top)).toFixed(1) + ')');
      if (niveau) niveau.setAttribute('width', (v * f.levelW).toFixed(1));
      if (etiq) etiq.textContent = Math.round(v * 100) + ' %';
      f.value = v;
    }
    var drag = false;
    function depuis(e) {
      var p = svgPoint(svg, e);
      poser((f.bottom - p.y) / (f.bottom - f.top));
    }
    h.addEventListener('pointerdown', function (e) { e.preventDefault(); drag = true; try { h.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } depuis(e); });
    h.addEventListener('pointermove', function (e) { if (drag) depuis(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { h.addEventListener(t, function () { drag = false; }); });
    if (f.value != null) poser(f.value);
    FAD.push({ f: f, poser: poser, get drag() { return drag; } });
  });

  // ---- barre ----
  document.getElementById('off').addEventListener('click', function () {
    [].forEach.call(scene.querySelectorAll('[data-state]'), function (o) { etat(o, false); });
  });
  document.getElementById('demo').addEventListener('click', function () {
    [].forEach.call(scene.querySelectorAll('[id^="art-step-"]'), function (o) { etat(o, Math.random() < 0.32); });
    [].forEach.call(scene.querySelectorAll('[id^="art-t5-"], [id^="art-t6-"], [id^="art-t7-"], [id^="art-t8-"], [id^="art-btn-"]'), function (o) { etat(o, Math.random() < 0.35); });
    var ong = scene.querySelectorAll('[data-group="tab"]'); if (ong.length) allumer(ong[Math.floor(Math.random() * ong.length)], true);
    var lcd = scene.querySelectorAll('[data-group="lcd"]'); if (lcd.length) allumer(lcd[Math.floor(Math.random() * lcd.length)], true);
    FAD.forEach(function (o) { o.poser(0.2 + Math.random() * 0.75); });
    POSEURS.forEach(function (p) { p(Math.random()); });
  });

  // ---- auto-contrôle (vérification en ligne de commande) ----
  setTimeout(function () {
    var im = [].filter.call(document.images, function (i) { return i.complete && i.naturalWidth > 0; }).length;
    document.documentElement.setAttribute('data-etat', 'svg=' + scene.querySelectorAll('svg').length + ' images=' + im + '/' + document.images.length + ' cles=' + scene.querySelectorAll('[data-state]').length);
  }, 900);

  // ---- essai : le doigt atteint les zones, un onglet, un fader (#verifier) ----
  if (location.hash === '#verifier') setTimeout(function () {
    var res = [];
    function auDoigt(sel) {                     // la zone tactile reçoit-elle bien le doigt (rien ne la couvre) ?
      var h = scene.querySelector(sel); if (!h) return null;
      var r = h.getBoundingClientRect();
      var t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { h: h, t: t, ok: !!t && (t === h || !!(h.contains && h.contains(t))) };
    }
    var tab = auDoigt('#tab-edition');
    if (tab) {
      var r = tab.h.getBoundingClientRect();
      tab.h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1 }));
      var premier = scene.querySelector('#art-tab-mixeur'), g = scene.querySelector('#art-tab-edition');
      res.push('doigt=' + (tab.ok ? 'ok' : 'ko:' + (tab.t && tab.t.tagName)) +
        ' onglet=' + (g.getAttribute('data-state') === 'on' && (!premier || premier.getAttribute('data-state') === 'off') ? 'ok' : 'ko'));
    }
    var pas = auDoigt('#step-r0-c3');
    if (pas) res.push('pas=' + (pas.ok ? 'ok' : 'ko:' + (pas.t && pas.t.tagName)));
    var o = FAD[0];
    if (o) {
      var fh = scene.querySelector('#' + o.f.id), fr = fh.getBoundingClientRect();
      fh.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: fr.left + fr.width / 2, clientY: fr.top + 6, pointerId: 2 }));
      var m = /translate\\(([-0-9.]+)[ ,]+([-0-9.]+)\\)/.exec(scene.querySelector('#art-' + o.f.id).getAttribute('transform') || '');
      res.push('fader=' + (m && Math.abs(+m[2] - o.f.top) < 3 ? 'ok' : 'ko:' + (m ? m[2] : '?')));
    }
    document.documentElement.setAttribute('data-essai', res.join(' '));
  }, 1100);
})();
</script>
</body></html>`;
}

// ---------------------------------------------------------------- l'index
function index(faits) {
  const liens = faits.map((f) => {
    const dims = f.W + ' × ' + f.H;
    return '<a class="b" href="apercu-' + f.id + '.html"><b>' + esc(f.nom) + '</b><span>' + esc(f.id) + ' · ' + dims +
      ' · ' + f.couches + ' couches · ' + Math.round(f.octets / 1024) + ' Ko</span></a>';
  }).join('\n');
  const cadres = faits.filter((f) => fs.existsSync(path.join(APERCU, 'cadres-' + f.id + '.html')))
    .map((f) => '<a class="b" href="cadres-' + f.id + '.html"><b>CADRES — ' + esc(f.nom) + '</b><span>l’écran seulement · poser, glisser, redimensionner les cadres des modules · export JSON</span></a>')
    .join('\n');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TAMBOUR — aperçus des kits</title><style>
 body{margin:0;min-height:100%;background:#15120e;color:#e8d9bd;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:32px;box-sizing:border-box}
 h1{font-size:18px;letter-spacing:.14em;color:#f0b45e;margin:0 0 6px}
 h2{font-size:13px;letter-spacing:.14em;color:#f0b45e;margin:28px 0 10px;font-weight:700}
 p{color:#9a9080;margin:0 0 24px;max-width:60ch}
 a.b{display:block;text-decoration:none;color:inherit;border:1px solid #4a3c28;border-radius:10px;padding:16px 18px;margin:0 0 12px;background:#1c1710}
 a.b b{display:block;letter-spacing:.12em;color:#f0b45e}
 a.b span{display:block;font-size:13px;color:#9a9080;margin-top:4px}
</style></head><body><h1>TAMBOUR — APERÇUS</h1>
<p>Ouvre un kit pour le voir à l'échelle de l'iPad : touche les touches, les pas, les onglets ; glisse les potards et les faders.
Aucun réseau, aucun serveur : la page s'ouvre par double-clic, ou depuis l'app Fichiers sur l'iPad.</p>
${liens}${cadres ? '\n<h2>CADRES DE L’ÉCRAN</h2>\n' + cadres : ''}</body></html>`;
}

// reconstruit apercu.html avec les kits présents et les fichiers déjà fabriqués
function ecrireIndex(tous, faits) {
  const tousFaits = tous.map((k) => {
    const connu = (faits || []).find((f) => f.id === k.id);
    if (connu) return connu;
    const f = path.join(APERCU, 'apercu-' + k.id + '.html');
    return { id: k.id, nom: k.calques.kit || k.id, W: k.W, H: k.H, couches: (k.calques.stack || []).length, octets: fs.existsSync(f) ? fs.statSync(f).size : 0 };
  }).sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(path.join(APERCU, 'apercu.html'), index(tousFaits));
  return tousFaits;
}

function rafraichirIndex() { return ecrireIndex(lister().map(preparer), []); }

// ---------------------------------------------------------------- commande
function construire(kit) {
  const p = page(kit);
  const dest = path.join(APERCU, 'apercu-' + kit.id + '.html');
  fs.writeFileSync(dest, p);
  return { id: kit.id, nom: kit.calques.kit || kit.id, W: kit.W, H: kit.H, couches: (kit.calques.stack || []).length, octets: p.length };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const veut = (n) => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] || '') : null; };
  if (args.includes('--liste')) {
    for (const k of lister()) console.log(k.id.padEnd(16) + (k.calques.kit || ''));
    process.exit(0);
  }
  if (!fs.existsSync(APERCU)) fs.mkdirSync(APERCU, { recursive: true });
  const choix = veut('--kit');
  const tous = lister().map(preparer);
  const garder = tous.filter((k) => !choix || k.id === choix);
  if (choix && !garder.length) {
    console.error('Kit inconnu « ' + choix + ' ». Kits présents : ' + (tous.map((k) => k.id).join(', ') || 'aucun') + '.');
    process.exit(1);
  }
  if (!garder.length) {
    console.error('Aucun kit dans ' + path.relative(RACINE, KITS) + ' (il faut un dossier avec calques.json).');
    process.exit(1);
  }
  const faits = garder.map(construire);
  // l'index reprend aussi les kits déjà générés qui n'étaient pas demandés
  ecrireIndex(tous, faits);
  console.log('aperçus : ' + faits.map((f) => 'apercu-' + f.id + '.html (' + Math.round(f.octets / 1024) + ' Ko)').join(', ') + ' + apercu.html');
}

module.exports = { page, construire, lister, preparer, index, rafraichirIndex };
