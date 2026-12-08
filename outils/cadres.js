#!/usr/bin/env node
/* TAMBOUR·5 — arrangeur de cadres pour l'écran d'un kit (hors app).
 *
 * Fabrique une page HTML autonome qui montre LA FENÊTRE DE L'ÉCRAN d'un kit (686 × 666 pour le kit
 * mixeur) sur une grille magnétique de 20 px — la même que l'éditeur PERSO de l'app — et laisse poser,
 * déplacer et redimensionner des cadres, un par module sonore. Les cadres attendent leur module :
 * tant qu'il n'est pas fourni, ils affichent « EN ATTENTE DU MODULE » ; quand il l'est, son interface
 * prend la place. Rien sur les boutons du boîtier : l'écran seulement.
 *
 *   node outils/cadres.js                 tous les kits de apercu/kits/ → apercu/cadres-<id>.html
 *   node outils/cadres.js --kit mixeur    un seul kit
 *   node outils/cadres.js --liste         les kits et les modules trouvés
 *
 * La page écrit sa disposition dans localStorage (try/catch) et l'exporte en JSON :
 *   { "kit": "mixeur", "grille": 20, "ecran": { "w": 686, "h": 666 },
 *     "cadres": [ { "m": "acid", "x": 1, "y": 1, "w": 16, "h": 15 } ] }
 * x, y, w, h sont en cases de 20 px, dans l'écran (0, 0 = coin haut-gauche).
 *
 * Un module fournit son contenu par window.CADRES.fournir('acid', noeud) ; window.CADRES.etat() rend
 * la disposition. Les modules listés dans le menu sont lus dans www/moteur/modules/module-*.js.
 *
 * Vérification en ligne de commande (Chrome headless) :
 *   chrome --headless=new --virtual-time-budget=3000 --dump-dom "…/cadres-mixeur.html#verifier"
 *   → <html … data-etat="cadres=… grille=20" data-essai="cadre=ok doigt=ok">
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const APERCU = path.join(RACINE, 'apercu');
const KITS = path.join(APERCU, 'kits');
const MODULES = path.join(RACINE, 'www', 'moteur', 'modules');
const G = 20;

const lire = (f) => fs.readFileSync(f, 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------------------------------------------------------------- kits et modules
function kits() {
  if (!fs.existsSync(KITS)) return [];
  return fs.readdirSync(KITS).sort()
    .map((id) => ({ id, dir: path.join(KITS, id) }))
    .filter((k) => fs.existsSync(path.join(k.dir, 'calques.json')))
    .map((k) => Object.assign(k, { calques: JSON.parse(lire(path.join(k.dir, 'calques.json'))) }));
}

function modules() {
  const out = [];
  if (fs.existsSync(MODULES)) {
    for (const f of fs.readdirSync(MODULES).sort()) {
      if (!/^module-.*\.js$/.test(f)) continue;
      const s = lire(path.join(MODULES, f));
      const m = /id:\s*'([^']+)'\s*,\s*n:\s*'([^']+)'\s*,\s*court:\s*'([^']+)'/.exec(s);
      if (m) out.push({ id: m[1], n: m[2], court: m[3] });
    }
  }
  return out;
}

// ---------------------------------------------------------------- la page
function page(kit, mods) {
  const S = kit.calques.screen;
  const w = Math.floor(S.width / G) * G, h = Math.floor(S.height / G) * G;
  const cols = Math.floor(w / G), rows = Math.floor(h / G);
  // disposition de départ : un cadre par module, deux par ligne
  const defaut = mods.map((m, i) => ({ m: m.id, x: 1 + (i % 2) * 17, y: 1 + Math.floor(i / 2) * 16, w: 16, h: 15 }));
  const options = mods.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.court + ' — ' + m.n) + '</option>').join('');

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>TAMBOUR — cadres de l’écran (${esc(kit.calques.kit || kit.id)})</title>
<style>
 html,body{margin:0;height:100%;background:#15120e;overflow:hidden;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
 #bar{position:fixed;top:0;left:0;right:0;height:46px;box-sizing:border-box;display:flex;gap:6px;align-items:center;padding:0 10px;background:#0f0d0a;border-bottom:1px solid #2a241c;font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#d8cbb4;z-index:20;white-space:nowrap;overflow:hidden}
 #bar b{color:#f0b45e;letter-spacing:.12em}
 #bar span{color:#8d8578;font-weight:400;overflow:hidden;text-overflow:ellipsis;min-width:0}
 #bar select,#bar button,#bar a{margin-left:auto;background:#221c14;color:#e8d9bd;border:1px solid #4a3c28;border-radius:6px;padding:6px 8px;font:inherit;font-weight:600;text-decoration:none;white-space:nowrap}
 #bar select{margin-left:0;color:#f0b45e}
 #bar select + button,#bar button + button,#bar button + a,#bar a + button{margin-left:0}
 #vue{position:absolute;left:0;right:0;top:46px;bottom:0;overflow:hidden}
 #ecran{position:absolute;top:0;left:0;transform-origin:0 0;background:#070604;box-shadow:0 0 0 2px #2a241c,0 0 60px rgba(240,140,0,.10) inset;border-radius:6px;overflow:hidden}
 #grille{position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(rgba(240,140,0,.10) 1px,transparent 1px),linear-gradient(90deg,rgba(240,140,0,.10) 1px,transparent 1px);background-size:${G}px ${G}px}
 .cadre{position:absolute;box-sizing:border-box;border:1px dashed rgba(240,140,0,.65);border-radius:4px;color:#f0b45e;background:rgba(240,140,0,.04);font:700 10px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;overflow:hidden;touch-action:none}
 .cadre.fourni{border-style:solid;border-color:rgba(240,140,0,.9)}
 .cadre .tete{display:flex;gap:6px;align-items:center;padding:5px 6px;background:rgba(240,140,0,.12);border-bottom:1px solid rgba(240,140,0,.25);cursor:move}
 .cadre .tete b{color:#ffd08a;letter-spacing:.14em}
 .cadre .tete i{font-style:normal;color:#8d8578;overflow:hidden;text-overflow:ellipsis}
 .cadre .sup{margin-left:auto;background:none;border:0;color:#b5765a;font:700 14px/1 monospace;cursor:pointer;padding:0 2px}
 .cadre .corps{position:absolute;left:0;right:0;top:22px;bottom:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:8px;color:#8d8578;font-weight:600}
 .cadre .corps .att{max-width:90%}
 .cadre .corps .att b{display:block;color:#b5765a;margin-bottom:4px}
 .cadre .rz{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,rgba(240,140,0,.5) 50%)}
 #io{position:fixed;inset:0;z-index:30;background:rgba(8,7,5,.88);display:none;flex-direction:column;padding:20px;box-sizing:border-box;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;color:#e8d9bd}
 #io.on{display:flex}
 #io h2{margin:0 0 8px;font-size:13px;letter-spacing:.14em;color:#f0b45e}
 #io textarea{flex:1;background:#0f0d0a;color:#e8d9bd;border:1px solid #4a3c28;border-radius:6px;padding:10px;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;resize:none}
 #io .r{display:flex;gap:8px;margin-top:10px}
 #io button,#io a{background:#221c14;color:#e8d9bd;border:1px solid #4a3c28;border-radius:6px;padding:8px 12px;font:inherit;font-weight:700;text-decoration:none}
 #io .ok{color:#3CCB5A}
</style></head>
<body>
<div id="bar"><b>TAMBOUR</b><span id="titre">CADRES · ${esc(kit.calques.kit || kit.id)}</span>
 <select id="mod" aria-label="Module du prochain cadre">${options || '<option value="">— AUCUN —</option>'}</select>
 <button id="add">+ CADRE</button><button id="range">RANGER</button><button id="sim">SIMULER</button>
 <button id="io-b">JSON…</button><a href="apercu.html">APERÇUS</a></div>
<div id="vue"><div id="ecran" style="width:${w}px;height:${h}px">
 <div id="grille"></div><div id="cadres"></div>
</div></div>
<div id="io"><h2>DISPOSITION DES CADRES</h2>
 <textarea id="json" spellcheck="false" aria-label="JSON de la disposition"></textarea>
 <div class="r"><button id="copier">COPIER</button><a id="telecharger" download="cadres-${esc(kit.id)}.json">TÉLÉCHARGER</a><button id="charger">CHARGER</button><button id="fermer">FERMER</button><span id="io-msg"></span></div>
</div>
<script>
(function () {
  'use strict';
  var G = ${G}, W = ${w}, H = ${h}, KIT = ${JSON.stringify(kit.id)};
  var COLS = Math.floor(W / G), ROWS = Math.floor(H / G);
  var MODS = ${JSON.stringify(mods)};
  var CLE = 'tambour5.cadres.' + KIT;
  var ecran = document.getElementById('ecran'), boite = document.getElementById('cadres');
  var vue = document.getElementById('vue'), sel = document.getElementById('mod');
  var simule = false, s = 1;

  function fit() {
    s = Math.min((vue.clientWidth - 24) / W, (vue.clientHeight - 24) / H);
    var dx = Math.round((vue.clientWidth - W * s) / 2), dy = Math.round((vue.clientHeight - H * s) / 2);
    ecran.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')';
  }
  addEventListener('resize', fit); fit();

  // ---- la disposition : lue dans localStorage, sinon un cadre par module ----
  var cadres = [];
  function lire() {
    try { var d = JSON.parse(localStorage.getItem(CLE) || 'null'); if (d && Array.isArray(d.cadres)) return d.cadres; } catch (e) { /* rien */ }
    return ${JSON.stringify(defaut)};
  }
  function garder() { try { localStorage.setItem(CLE, JSON.stringify(etat())); } catch (e) { /* plein ou absent */ } }
  function etat() { return { kit: KIT, grille: G, ecran: { w: W, h: H }, cadres: cadres.map(function (c) { return { m: c.m, x: c.x, y: c.y, w: c.w, h: c.h }; }) }; }
  function nom(id) { var m = MODS.filter(function (x) { return x.id === id; })[0]; return m ? m.court : (id || 'CADRE'); }
  function long(id) { var m = MODS.filter(function (x) { return x.id === id; })[0]; return m ? m.n : (id || 'AUCUN MODULE'); }

  // ---- dessiner un cadre ----
  function dessiner(c) {
    var el = document.createElement('div');
    el.className = 'cadre'; el.style.left = c.x * G + 'px'; el.style.top = c.y * G + 'px';
    el.style.width = c.w * G + 'px'; el.style.height = c.h * G + 'px';
    el.setAttribute('data-m', c.m || '');
    var tete = document.createElement('div'); tete.className = 'tete';
    var b = document.createElement('b'); b.textContent = nom(c.m);
    var i = document.createElement('i'); i.textContent = c.m ? c.w + '×' + c.h : 'LIBRE';
    var sup = document.createElement('button'); sup.className = 'sup'; sup.textContent = '×'; sup.title = 'Supprimer le cadre';
    tete.append(b, i, sup);
    var corps = document.createElement('div'); corps.className = 'corps';
    var rz = document.createElement('i'); rz.className = 'rz';
    el.append(tete, corps, rz);
    poserAttente(corps, c);
    sup.addEventListener('click', function (e) { e.stopPropagation(); cadres = cadres.filter(function (x) { return x !== c; }); el.remove(); garder(); });
    el._c = c; el._corps = corps; c._el = el;
    glisser(el, c, tete, false); glisser(el, c, rz, true);
    boite.append(el);
    return el;
  }
  function poserAttente(corps, c) {
    corps.textContent = '';
    if (simule) { corps.className = 'corps fourni'; var d = document.createElement('div'); d.className = 'att'; d.innerHTML = '<b>' + long(c.m) + '</b>MODULE FOURNI (ESSAI)'; corps.append(d); return; }
    corps.className = 'corps';
    var d = document.createElement('div'); d.className = 'att';
    d.innerHTML = '<b>' + nom(c.m) + '</b>EN ATTENTE DU MODULE';
    corps.append(d);
  }

  // ---- glisser / redimensionner, au pas de la grille ----
  function glisser(el, c, poignee, redim) {
    var g = null;
    poignee.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      g = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, cw: c.w, ch: c.h, bouge: false };
    });
    el.addEventListener('pointermove', function (e) {
      if (!g) return;
      var dx = Math.round((e.clientX - g.x) / s / G), dy = Math.round((e.clientY - g.y) / s / G);
      if (dx || dy) g.bouge = true;
      if (redim) { c.w = Math.max(2, Math.min(g.cw + dx, COLS - c.x)); c.h = Math.max(2, Math.min(g.ch + dy, ROWS - c.y)); }
      else { c.x = Math.max(0, Math.min(g.cx + dx, COLS - c.w)); c.y = Math.max(0, Math.min(g.cy + dy, ROWS - c.h)); }
      el.style.left = c.x * G + 'px'; el.style.top = c.y * G + 'px';
      el.style.width = c.w * G + 'px'; el.style.height = c.h * G + 'px';
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) {
      el.addEventListener(t, function () { if (g && g.bouge) garder(); g = null; });
    });
  }

  function redessiner() { boite.textContent = ''; cadres.forEach(dessiner); }
  cadres = lire(); redessiner();

  // ---- barre ----
  document.getElementById('add').addEventListener('click', function () {
    var m = sel.value || '';
    var c = { m: m, x: 1, y: 1, w: 16, h: 15 };
    libre(c); cadres.push(c); dessiner(c); garder();
  });
  // première place libre (de haut en bas, de gauche à droite)
  function libre(c) {
    var pris = function (x, y) { return cadres.some(function (o) { return x < o.x + o.w && x + c.w > o.x && y < o.y + o.h && y + c.h > o.y; }); };
    for (var y = 0; y + c.h <= ROWS; y++) for (var x = 0; x + c.w <= COLS; x++) if (!pris(x, y)) { c.x = x; c.y = y; return; }
  }
  document.getElementById('range').addEventListener('click', function () {
    // rangement en étagères : on remplit une ligne, puis la suivante
    var x = 0, y = 0, haut = 0;
    cadres.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (c) {
      if (x + c.w > COLS) { x = 0; y += haut + 1; haut = 0; }
      if (y + c.h > ROWS) { y = 0; x = 0; haut = 0; }
      c.x = x; c.y = y; x += c.w + 1; haut = Math.max(haut, c.h);
      c._el.style.left = c.x * G + 'px'; c._el.style.top = c.y * G + 'px';
    });
    garder();
  });
  document.getElementById('sim').addEventListener('click', function () {
    simule = !simule; this.style.color = simule ? '#3CCB5A' : '';
    cadres.forEach(function (c) { poserAttente(c._corps, c); });
  });

  // ---- JSON : exporter, importer ----
  var io = document.getElementById('io'), zone = document.getElementById('json'), msg = document.getElementById('io-msg');
  function texte() { return JSON.stringify(etat(), null, 1); }
  document.getElementById('io-b').addEventListener('click', function () {
    zone.value = texte(); io.classList.add('on'); msg.textContent = '';
    var lien = document.getElementById('telecharger');
    try { lien.href = URL.createObjectURL(new Blob([zone.value], { type: 'application/json' })); } catch (e) { lien.removeAttribute('href'); }
  });
  document.getElementById('fermer').addEventListener('click', function () { io.classList.remove('on'); });
  document.getElementById('copier').addEventListener('click', function () {
    zone.select(); var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(zone.value).then(function () { msg.textContent = 'COPIÉ'; msg.className = 'ok'; }, function () { msg.textContent = 'COPIE IMPOSSIBLE'; msg.className = ''; });
    else { msg.textContent = ok ? 'COPIÉ' : 'COPIE IMPOSSIBLE'; msg.className = ok ? 'ok' : ''; }
  });
  document.getElementById('charger').addEventListener('click', function () {
    try {
      var d = JSON.parse(zone.value);
      if (!d || !Array.isArray(d.cadres)) throw new Error('il manque « cadres »');
      cadres = d.cadres.map(function (c) {
        var x = Math.max(0, Math.min(c.x | 0, COLS - 2)), y = Math.max(0, Math.min(c.y | 0, ROWS - 2));
        return { m: String(c.m || ''), x: x, y: y, w: Math.max(2, Math.min(c.w | 0, COLS - x)), h: Math.max(2, Math.min(c.h | 0, ROWS - y)) };
      });
      redessiner(); garder(); msg.textContent = 'CHARGÉ'; msg.className = 'ok';
    } catch (e) { msg.textContent = 'JSON REFUSÉ : ' + e.message; msg.className = ''; }
  });

  // ---- ce que la page offre à un module ----
  window.CADRES = {
    etat: etat,
    fournir: function (m, noeud) {                  // remplit tous les cadres du module m
      var n = 0;
      cadres.forEach(function (c) {
        if (c.m !== m) return;
        c._corps.textContent = ''; c._corps.className = 'corps fourni';
        c._el.classList.add('fourni');
        if (noeud) c._corps.append(noeud.cloneNode(true));
        n++;
      });
      return n;
    },
    vider: function (m) { cadres.forEach(function (c) { if (!m || c.m === m) { c._el.classList.remove('fourni'); poserAttente(c._corps, c); } }); }
  };

  // ---- auto-contrôle (vérification en ligne de commande) ----
  setTimeout(function () {
    document.documentElement.setAttribute('data-etat', 'cadres=' + cadres.length + ' grille=' + G);
  }, 600);

  // ---- essai : un cadre ajouté, déplacé, atteint au doigt (#verifier) ----
  if (location.hash === '#verifier') setTimeout(function () {
    var res = [];
    var avant = cadres.length;
    document.getElementById('add').click();
    var c = cadres[cadres.length - 1], el = c._el;
    c.x = 0; c.y = 0; el.style.left = '0px'; el.style.top = '0px';
    var tete = el.querySelector('.tete'), r = el.getBoundingClientRect();
    var t = document.elementFromPoint(r.left + r.width / 2, r.top + 8);
    res.push('doigt=' + (t && el.contains(t) ? 'ok' : 'ko:' + (t && t.tagName)));
    tete.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 30, clientY: r.top + 8, pointerId: 3 }));
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + 30 + 3 * G * s, clientY: r.top + 8, pointerId: 3 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 30 + 3 * G * s, clientY: r.top + 8, pointerId: 3 }));
    res.push('cadre=' + (cadres.length === avant + 1 ? 'ok' : 'ko:nombre'));
    res.push('glisser=' + (c.x === 3 ? 'ok' : 'ko:' + c.x));
    document.documentElement.setAttribute('data-essai', res.join(' '));
  }, 900);
})();
</script>
</body></html>`;
}

// ---------------------------------------------------------------- commande
function construire(kit, mods) {
  const p = page(kit, mods);
  const dest = path.join(APERCU, 'cadres-' + kit.id + '.html');
  fs.writeFileSync(dest, p);
  return { id: kit.id, octets: p.length };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--kit');
  const choix = i >= 0 ? args[i + 1] : null;
  const tous = kits(), mods = modules();
  if (args.includes('--liste')) {
    for (const k of tous) console.log('kit ' + k.id.padEnd(12) + (k.calques.kit || ''));
    for (const m of mods) console.log('module ' + m.id.padEnd(12) + m.n);
    process.exit(0);
  }
  if (!tous.length) { console.error('Aucun kit dans apercu/kits/.'); process.exit(1); }
  const garder = tous.filter((k) => !choix || k.id === choix);
  if (!garder.length) { console.error('Kit inconnu « ' + choix + ' ». Kits : ' + tous.map((k) => k.id).join(', ') + '.'); process.exit(1); }
  const faits = garder.map((k) => construire(k, mods));
  // l'index des aperçus signale les pages de cadres
  try { require('./apercu.js').rafraichirIndex(); } catch (e) { /* l'index se refera au prochain apercu.js */ }
  console.log('cadres : ' + faits.map((f) => 'cadres-' + f.id + '.html (' + Math.round(f.octets / 1024) + ' Ko)').join(', ') + ' — ' + mods.length + ' module(s)');
}

module.exports = { page, construire, kits, modules };
