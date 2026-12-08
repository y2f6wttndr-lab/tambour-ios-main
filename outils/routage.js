/* TAMBOUR·5 — outil · fabrique docs/routage.html : le schéma du routage complet (5 panneaux SVG + tableaux).
 * À lancer depuis la racine du dépôt : « node outils/routage.js ».
 * Le schéma suit le code : graphe de 04-audio.js, worklet synthe-worklet.js, interface midi.js / controle.js / pages.js.
 * Après une modification du routage (un nœud, un bus, un branchement), mettre à jour le panneau concerné ici,
 * puis relancer l'outil : le HTML est autonome (aucune police, aucun script, aucune ressource extérieure).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const fs = require('fs');
const path = require('path');

const C = {
  bg: '#0E0B09', panel: '#191410', panel2: '#211A15', line: '#3A3129', grid: '#241E19',
  txt: '#F1E9DE', dim: '#A99C8C', mono: '#8A7F71',
  src: '#E9B44C', trk: '#D9A44E', bus: '#6FD3F2', fx: '#B98CFF', glue: '#7CF59A',
  master: '#FFB13D', dj: '#FF8FBE', out: '#DCE9FF', send: '#5AC8B4', meas: '#FF6B5E',
};

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const MONO = "'Cascadia Mono', Consolas, monospace";
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------- boîtes ---------- */
function box(o) {
  const { x, y, w, h } = o;
  const c = C[o.tone] || C.trk;
  const dash = o.dash ? ' stroke-dasharray="5 4"' : '';
  let s = `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${o.fill || C.panel}" stroke="${C.line}"${dash}/>`;
  s += `<rect x="${x}" y="${y + 10}" width="4" height="${Math.max(6, h - 20)}" rx="2" fill="${c}"/>`;
  const tx = x + 13;
  if (o.tag) s += `<text x="${x + w - 10}" y="${y + 15}" text-anchor="end" font-family="${MONO}" font-size="8.5" fill="${c}" opacity=".9">${esc(o.tag)}</text>`;
  s += `<text x="${tx}" y="${y + 20}" font-family="${FONT}" font-size="${o.ts || 12.6}" font-weight="700" letter-spacing=".55" fill="${C.txt}">${esc(o.t)}</text>`;
  const sub = o.s ? (Array.isArray(o.s) ? o.s : [o.s]) : [];
  sub.forEach((l, i) => {
    s += `<text x="${tx}" y="${y + 36 + i * 12}" font-family="${FONT}" font-size="9.6" fill="${C.dim}">${esc(l)}</text>`;
  });
  if (o.code) s += `<text x="${x + w - 10}" y="${y + h - 7}" text-anchor="end" font-family="${MONO}" font-size="8.4" fill="${C.mono}">${esc(o.code)}</text>`;
  return s + `</g>`;
}

/* ---------- flèches ---------- */
function markers() {
  let s = '';
  for (const k of Object.keys(C)) {
    s += `<marker id="ar-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${C[k]}"/></marker>`;
  }
  return s;
}
function wire(pts, color, o = {}) {
  const c = C[color] || color;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : '';
  const mk = o.arrow === false ? '' : ` marker-end="url(#ar-${color in C ? color : 'trk'})"`;
  let s = `<path d="${d}" fill="none" stroke="${c}" stroke-width="${o.w || 1.6}" stroke-linejoin="round" stroke-linecap="round"${dash}${mk}/>`;
  if (o.l) {
    const p = o.lp || pts[Math.floor(pts.length / 2)];
    const wl = o.l.length * 5.15 + 10;
    s += `<g><rect x="${p[0] - wl / 2}" y="${p[1] - 8}" width="${wl}" height="15" rx="4" fill="${C.bg}" stroke="${c}" stroke-opacity=".45"/>` +
      `<text x="${p[0]}" y="${p[1] + 3}" text-anchor="middle" font-family="${FONT}" font-size="8.6" letter-spacing=".3" fill="${c}">${esc(o.l)}</text></g>`;
  }
  return s;
}
function bracket(x, y1, y2, color, ticks) {
  const c = C[color];
  let s = `<path d="M${x} ${y1} L${x} ${y2}" stroke="${c}" stroke-width="2" stroke-opacity=".65" fill="none"/>`;
  for (const y of ticks) s += `<path d="M${x - 22} ${y} L${x} ${y}" stroke="${c}" stroke-width="1.2" stroke-opacity=".55" fill="none"/>`;
  return s;
}
function label(x, y, t, o = {}) {
  return `<text x="${x}" y="${y}" font-family="${o.mono ? MONO : FONT}" font-size="${o.fs || 9.4}" letter-spacing="${o.ls || '.5'}" fill="${o.c ? (C[o.c] || o.c) : C.dim}" ${o.anchor ? `text-anchor="${o.anchor}"` : ''} ${o.b ? 'font-weight="700"' : ''}>${esc(t)}</text>`;
}
function cluster(o) {
  const c = C[o.tone] || C.line;
  let s = `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="14" fill="rgba(25,20,16,.55)" stroke="${c}" stroke-opacity=".33" stroke-dasharray="2 5"/>`;
  s += `<text x="${o.x + 16}" y="${o.y + 24}" font-family="${FONT}" font-size="10.5" font-weight="700" letter-spacing="1.6" fill="${c}" opacity=".95">${esc(o.t)}</text>`;
  if (o.s) s += `<text x="${o.x + 16}" y="${o.y + 40}" font-family="${FONT}" font-size="9" fill="${C.dim}">${esc(o.s)}</text>`;
  return s;
}
function dot(x, y, color, r = 3.4) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${C[color]}" stroke="${C.bg}" stroke-width="1.6"/>`;
}
function head(W, H) { return `<rect x="0" y="0" width="${W}" height="${H}" fill="${C.bg}"/>`; }

/* ---------- PANNEAU 1 : pistes, bus, effets, retours, master ---------- */
function panel1() {
  const W = 1900, H = 1000;
  let s = head(W, H);

  s += cluster({ x: 40, y: 96, w: 336, h: 686, t: '8 TRANCHES', s: 'une par piste · détail au panneau 5', tone: 'trk' });
  const tr = [
    ['T1 · KICK', 'BATTERIE · grosse caisse', 'BATTERIE', 0], ['T2 · TOM', 'BATTERIE', 'BATTERIE', 0],
    ['T3 · SNARE', 'BATTERIE', 'BATTERIE', 0], ['T4 · HATS', 'BATTERIE · charley', 'BATTERIE', 0],
    ['T5 · VOIX', 'SYNTHÉ · tb-synth', 'SYNTHÉ', 1], ['T6 · FM', 'SYNTHÉ · tb-synth', 'SYNTHÉ', 1],
    ['T7 · ANIMAUX', 'SYNTHÉ · tb-synth', 'SYNTHÉ', 1], ['T8 · NAPPES', 'SYNTHÉ · tb-synth', 'SYNTHÉ', 1],
  ];
  const ys = [132, 196, 260, 324, 404, 468, 532, 596];
  tr.forEach((t, i) => s += box({ x: 60, y: ys[i], w: 296, h: 52, t: t[0], s: t[1], tone: t[3] ? 'src' : 'trk', tag: t[2] }));

  // sorties de groupe (crochets)
  s += bracket(382, 132, 350, 'trk', [158, 222, 286, 350]);
  s += bracket(382, 404, 648, 'src', [430, 494, 558, 622]);
  s += label(60, 700, 'CHAQUE TRANCHE A 4 SORTIES (détail panneau 5) :', { c: 'dim', fs: 9.4 });
  s += label(60, 716, 'SEC → bus · EFFETS → busF/fxIn · ENVOI → BBD · VU → analyseur', { c: 'mono', fs: 8.8, mono: 1 });

  // BUS BATTERIE
  s += box({ x: 470, y: 130, w: 170, h: 70, t: 'BUS BATTERIE', s: ['somme des 4 pistes batterie', 'drive, insert, niveau déjà faits'], tone: 'bus', code: 'G.bus' });
  s += box({ x: 700, y: 130, w: 170, h: 70, t: 'COMP BUS', s: ['tb-dyn · 6 ms / 120 ms', 'knee 4 · rattrapage auto'], tone: 'glue', code: 'G.bcomp → bmk' });
  s += wire([[382, 165], [470, 165]], 'trk', { l: 'SEC ×4', lp: [426, 165], w: 2.4 });
  s += wire([[640, 165], [700, 165]], 'bus');

  // SOMME
  s += box({ x: 900, y: 130, w: 175, h: 74, t: 'SOMME (MIX)', s: ['synthés + bus batterie', '+ retours BBD / réverb'], tone: 'bus', code: 'G.sum' });
  s += wire([[870, 165], [900, 165]], 'glue');

  // BUS FX
  s += box({ x: 470, y: 250, w: 170, h: 70, t: 'BUS BATTERIE FX', s: ['pistes batterie passées', 'DANS les effets de jeu'], tone: 'fx', code: 'G.busF' });
  s += box({ x: 700, y: 250, w: 170, h: 70, t: 'COMP BUS FX', s: ['mêmes réglages que le bus', 'batterie (secours du wet)'], tone: 'fx', code: 'G.bcompF → bmkF' });
  s += wire([[382, 285], [470, 285]], 'fx', { l: 'EFFETS ×4', lp: [426, 285], w: 2.4 });
  s += wire([[640, 285], [700, 285]], 'fx');

  // ENTREE FX + PFX
  s += box({ x: 900, y: 250, w: 150, h: 70, t: 'ENTRÉE FX', s: ['pistes envoyées', '+ retours (si choisi)'], tone: 'fx', code: 'G.fxIn' });
  s += wire([[870, 285], [900, 285]], 'fx');
  s += box({ x: 1090, y: 250, w: 230, h: 70, t: 'EFFETS DE JEU · tb-pfx', s: ['16 effets EN SÉRIE (contournés éteints)', 'STRAWBERRY 0–7 · VANILLA 8–15'], tone: 'fx', code: 'G.pfx' });
  s += wire([[1050, 285], [1090, 285]], 'fx');

  // synth dry + wet
  s += wire([[382, 540], [860, 540], [860, 230], [940, 230], [940, 204]], 'src', { l: 'SEC ×4 synthés', lp: [560, 540], w: 2.4 });
  s += wire([[382, 620], [1000, 620], [1000, 320]], 'fx', { l: 'EFFETS ×4 synthés', lp: [700, 620], w: 2.4 });

  // COMP MASTER + MK
  s += box({ x: 1120, y: 130, w: 170, h: 70, t: 'COMP MASTER', s: ['tb-dyn · colle du mix', 'seuil / knee / ratio du kit'], tone: 'glue', code: 'G.comp' });
  s += wire([[1075, 165], [1120, 165]], 'bus');
  s += box({ x: 1340, y: 130, w: 170, h: 70, t: 'MK · GAIN DE SORTIE', s: ['rattrapage du compresseur', 'reçoit aussi les effets'], tone: 'glue', code: 'G.mk' });
  s += wire([[1290, 165], [1340, 165]], 'glue');
  s += wire([[1370, 320], [1400, 320], [1400, 200]], 'fx', { l: 'FX → MK', lp: [1400, 288] });

  // MASTER vertical
  const mx = 1580;
  const mw = 180;
  s += box({ x: mx, y: 130, w: mw, h: 70, t: 'DRIVE MASTER', s: ['entrée des platines · niveau TAMBOUR', 'saturation (WaveShaper ×2), secours si 0'], tone: 'master', code: 'G.md' });
  s += wire([[1510, 165], [mx, 165]], 'glue');
  s += box({ x: mx, y: 250, w: mw, h: 70, t: 'MASTERING · tb-mst', s: ['EQ 4 bandes · colle · saturation', 'mono graves · sonie · limiteur'], tone: 'master', code: 'G.mst' });
  s += box({ x: mx, y: 370, w: mw, h: 70, t: 'VOLUME GÉNÉRAL', s: ['carré de la valeur', '(courbe de l’oreille)'], tone: 'master', code: 'G.vol' });
  s += box({ x: mx, y: 490, w: mw, h: 70, t: 'LIMITEUR', s: ['tb-dyn clip · −1,5 dBFS', 'ratio 20 · sans anticipation'], tone: 'master', code: 'G.lim' });
  s += box({ x: mx, y: 610, w: mw, h: 70, t: 'ANALYSEUR MASTER', s: ['VU du master (dB)', 'source des captures'], tone: 'meas', code: 'G.an' });
  s += box({ x: mx, y: 730, w: mw, h: 70, t: 'SORTIE', s: ['destination du navigateur', 'casque · HP · sortie système'], tone: 'out', code: 'c.destination' });
  [[200], [320], [440], [560], [680], [800]].forEach(([y]) => { s += wire([[mx + mw / 2, y], [mx + mw / 2, y + 50]], 'master'); });
  s += wire([[mx + mw / 2, 800], [mx + mw / 2, 832]], 'out');

  // RETOURS
  s += box({ x: 470, y: 760, w: 130, h: 62, t: 'ENVOI BBD', s: ['post-insert', 'pré-fader'], tone: 'send', code: 'G.V[i].send → bin' });
  s += wire([[370, 716], [430, 716], [430, 791], [470, 791]], 'send', { l: 'ENVOI ×8', lp: [430, 700], w: 2.2 });

  s += box({ x: 660, y: 700, w: 300, h: 170, t: 'BBD STÉRÉO', s: ['LFO lent · retard 10 ms → 2,4 s · sync tempo', '2 lignes : pan −0,55 / +0,55'], tone: 'send', code: 'G.dl · G.fb · G.ret' });
  s += wire([[600, 791], [660, 791]], 'send');
  // chaîne interne du BBD
  [['HP 90', 676], ['DL', 734], ['LP', 792], ['SAT', 850], ['RET', 908]].forEach(([t, x], i) => {
    s += `<g><rect x="${x}" y="768" width="50" height="26" rx="5" fill="${C.panel2}" stroke="${C.send}" stroke-opacity=".55"/><text x="${x + 25}" y="785" text-anchor="middle" font-family="${MONO}" font-size="8.4" fill="${C.send}">${t}</text></g>`;
    if (i < 4) s += wire([[x + 50, 781], [x + 58, 781]], 'send');
  });
  s += wire([[875, 794], [875, 812], [759, 812], [759, 794]], 'send', { l: 'réinjection', lp: [817, 812] });
  s += label(676, 840, 'ligne L et ligne R : mêmes réglages, LFO en opposition de phase', { fs: 8.8, c: 'dim' });

  s += box({ x: 1010, y: 700, w: 240, h: 110, t: 'RÉVERB', s: ['passe-haut 120 Hz · pré-retard 0–75 ms', 'réponse impulsionnelle (convolution)', 'taille 0,3–5,5 s · amortissement'], tone: 'send', code: 'G.conv · G.rret' });
  s += wire([[600, 776], [620, 776], [620, 660], [1130, 660], [1130, 700]], 'send', { l: 'BIN → les deux', lp: [900, 660] });

  s += box({ x: 1290, y: 780, w: 100, h: 70, t: 'RETOURS', s: ['somme BBD + réverb'], tone: 'send', code: 'G.rb' });
  s += wire([[930, 870], [1262, 870], [1262, 820], [1290, 820]], 'send', { l: 'BBD → retours', lp: [1150, 870] });
  s += wire([[1250, 755], [1270, 755], [1270, 795], [1290, 795]], 'send');

  s += wire([[1390, 810], [1530, 810], [1530, 225], [980, 225], [980, 204]], 'send');
  s += label(1516, 704, 'retour SEC → SOMME', { c: 'send', fs: 8.8, anchor: 'end' });
  s += label(1516, 716, '(passe par le compresseur master)', { c: 'dim', fs: 8, anchor: 'end' });
  s += wire([[1290, 835], [965, 835], [965, 320]], 'send', { l: 'retour FX → EFFETS (après le compresseur)', lp: [1090, 835] });
  s += dot(1290, 810, 'send'); s += dot(1290, 835, 'send');

  // note dans le vide
  s += cluster({ x: 540, y: 350, w: 292, h: 150, t: 'UNE PISTE, DEUX DESTINATIONS', s: '', tone: 'trk' });
  s += label(556, 388, '· SEC : batterie → bus · synthés → somme', { fs: 9 });
  s += label(556, 406, '· EFFETS : batterie → busF · synthés → fxIn', { fs: 9 });
  s += label(556, 424, '· ENVOI : BBD, toujours en parallèle', { fs: 9 });
  s += label(556, 442, '  (pris avant le fader)', { fs: 9, c: 'dim' });
  s += label(556, 460, '· VU : analyseur, après le pan', { fs: 9 });
  s += label(556, 482, 'wet et dry ne sont jamais à 1 ensemble.', { fs: 8.6, c: 'fx' });

  // mesure par piste
  s += label(60, 786, 'VU PAR PISTE · analyseur scp (après le pan)', { c: 'meas', fs: 9.4, b: 1 });
  s += label(60, 800, 'niveaux affichés + analyse du démasquage', { c: 'mono', fs: 8.6, mono: 1 });

  s += label(40, 936, "Les blocs sont des nœuds Web Audio réels ; le nom en bas à droite est celui du moteur (G.*). Les retours BBD/réverb forment une boucle : la réinjection est dosée par G.fb.", { fs: 9.6, c: 'dim' });
  s += label(40, 952, 'Latence : compresseurs tb-dyn sans anticipation (0 ms) · mastering tb-mst 1,5 ms fixe · le reste 0 ms.', { fs: 9.6, c: 'dim' });
  return `<svg viewBox="0 74 ${W} ${H - 74}" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}"><defs>${markers()}</defs>${s}</svg>`;
}

/* ---------- PANNEAU 2 : DJ + CAPTURES ---------- */
function panel2() {
  const W = 1900, H = 780;
  let s = head(W, H);

  s += cluster({ x: 40, y: 92, w: 1180, h: 420, t: 'MODULE DJ', s: 'deux platines · crossfader · second bloc d’effets', tone: 'dj' });

  s += box({ x: 70, y: 150, w: 190, h: 70, t: 'ENTRÉE AUDIO', s: ['carte son / platine USB / vinyle', 'getUserMedia (ou natif iPad)'], tone: 'src', code: 'DJ.inp' });
  s += box({ x: 300, y: 150, w: 180, h: 66, t: 'PLATINE A · tb-deck', s: ['MORCEAU / VINYLE / THRU', 'vitesse, boucle, scratch'], tone: 'dj', code: 'DJ.d[0].node' });
  s += box({ x: 300, y: 260, w: 180, h: 66, t: 'PLATINE B · tb-deck', s: ['MORCEAU / VINYLE / THRU', 'sortie stéréo'], tone: 'dj', code: 'DJ.d[1].node' });
  s += wire([[260, 182], [300, 182]], 'dj', { l: 'entrée', lp: [280, 182] });
  s += wire([[260, 182], [280, 182], [280, 293], [300, 293]], 'dj');

  s += box({ x: 520, y: 150, w: 140, h: 66, t: 'VOLUME A', s: ['carré de la valeur'], tone: 'dj', code: 'vg' });
  s += box({ x: 520, y: 260, w: 140, h: 66, t: 'VOLUME B', s: ['carré de la valeur'], tone: 'dj', code: 'vg' });
  s += wire([[480, 182], [520, 182]], 'dj');
  s += wire([[480, 293], [520, 293]], 'dj');

  s += box({ x: 700, y: 190, w: 170, h: 96, t: 'CROSSFADER', s: ['DOUCE (puissance constante)', 'ou SCRATCH (coupure franche)', 'HAMSTER : inversé'], tone: 'dj', code: 'xg · DJ.xf' });
  s += wire([[660, 182], [680, 182], [680, 220], [700, 220]], 'dj');
  s += wire([[660, 293], [680, 293], [680, 256], [700, 256]], 'dj');

  s += box({ x: 900, y: 140, w: 130, h: 64, t: 'SEC (dry)', s: ['sans effet de platine'], tone: 'dj', code: 'D.dry' });
  s += box({ x: 900, y: 300, w: 130, h: 64, t: 'FX (wet)', s: ['bouton FX de la platine'], tone: 'fx', code: 'D.fxs' });
  s += wire([[870, 210], [885, 210], [885, 172], [900, 172]], 'dj');
  s += wire([[870, 264], [885, 264], [885, 332], [900, 332]], 'fx');

  s += box({ x: 1440, y: 130, w: 200, h: 80, t: 'ARRIVÉE PLATINES', s: ['somme A + B + DJ FX', 'entrent dans le drive (G.md.i)'], tone: 'dj', code: 'G.djb' });
  s += wire([[1030, 172], [1440, 172]], 'dj', { l: 'SEC A + B', lp: [1230, 172] });

  s += box({ x: 1070, y: 300, w: 180, h: 64, t: 'ENTRÉE DJ FX', s: ['platines avec FX', '+ TAMBOUR si sur une platine'], tone: 'fx', code: 'G.djfxIn' });
  s += wire([[1030, 332], [1070, 332]], 'fx');
  s += box({ x: 1290, y: 300, w: 180, h: 70, t: 'DJ FX · tb-pfx', s: ['16 emplacements (8 au plus)', 'un x : 0–1 par effet'], tone: 'fx', code: 'G.djfx' });
  s += wire([[1250, 332], [1290, 332]], 'fx');
  s += wire([[1470, 335], [1530, 335], [1530, 240], [1530, 210]], 'fx', { l: 'DJ FX → arrivée', lp: [1530, 280] });

  // TAMBOUR sur une platine
  s += box({ x: 70, y: 400, w: 190, h: 66, t: 'TAMBOUR (live)', s: ['sortie du mixeur : gain tam'], tone: 'bus', code: 'G.tam' });
  s += box({ x: 300, y: 400, w: 200, h: 66, t: 'SEC / FX TAMBOUR', s: ['le crossfader dose G.tam', 'FX de platine : second bloc'], tone: 'dj', code: 'G.tdry · G.tfx' });
  s += wire([[260, 433], [300, 433]], 'bus');
  s += wire([[500, 433], [1262, 433], [1262, 195], [1440, 195]], 'dj', { l: 'TAMBOUR → arrivée', lp: [900, 433] });

  s += box({ x: 1690, y: 140, w: 180, h: 60, t: '→ DRIVE MASTER', s: ['panneau 1, nœud G.md'], tone: 'master', code: 'G.md.i' });
  s += wire([[1640, 170], [1690, 170]], 'dj');

  s += label(70, 496, 'Source 3 : TAMBOUR suit le côté du crossfader et le volume de la platine ; il ne passe PAS par tb-deck.', { fs: 8.8, c: 'dim' });
  s += label(40, 536, 'Sources d’une platine : 0 MORCEAU (interne) · 1 VINYLE (timecode) · 2 THRU (entrée) · 3 TAMBOUR. Le timecode est décodé dans tb-deck (vitesse, sens, scratch) ; SYNC cale la platine sur le tempo.', { fs: 9.4, c: 'dim' });

  // captures
  s += cluster({ x: 40, y: 556, w: 1180, h: 190, t: 'CAPTURES', s: 'enregistrer ce qui sort, sans arrêter la musique', tone: 'meas' });
  s += box({ x: 70, y: 600, w: 220, h: 66, t: 'ÉCHANTILLON · PADS', s: ['tb-rec · 0,2 à 30 s', 'master → pads'], tone: 'meas', code: 'TB.smpRec("out")' });
  s += box({ x: 320, y: 600, w: 220, h: 66, t: 'BOUCLES 1–4 MES', s: ['pré-roll d’une mesure', 'fondu 1/8 · banque IndexedDB'], tone: 'meas', code: 'TB.loopRec(bars)' });
  s += box({ x: 580, y: 600, w: 190, h: 66, t: '→ PLATINE', s: ['la boucle se recharge', 'dans tb-deck'], tone: 'dj', code: 'djLoad' });
  s += box({ x: 810, y: 600, w: 240, h: 66, t: 'WAV / RENDU HORS LIGNE', s: ['OfflineAudioContext, même graphe', 'TB.render(sec) → TB.wav'], tone: 'out', code: '19-rendu.js' });
  s += box({ x: 70, y: 686, w: 220, h: 52, t: 'ENTRÉE → PADS', s: 'le vinyle (THRU) · DJ.inp', tone: 'meas', ts: 11, code: 'TB.smpRec("in")' });
  s += wire([[540, 633], [580, 633]], 'meas');

  s += label(70, 776, 'Les captures branchées sur G.an (master) passent par un gain à 0 : elles n’ajoutent rien au son. Le métronome et le rendu hors ligne ne passent pas par le limiteur.', { fs: 9.4, c: 'dim' });

  // encadré
  s += cluster({ x: 1280, y: 420, w: 580, h: 300, t: 'CE QUI CHANGE QUAND LE MODULE DJ EST COUPÉ', s: '', tone: 'dj' });
  s += label(1300, 470, 'RÉGLAGES › AUDIO › MODULE DJ = NON :', { fs: 10.5, c: 'txt', b: 1 });
  s += label(1300, 492, '· aucun nœud de platine, pas de second bloc tb-pfx, pas d’entrée vinyle ;', { fs: 9.8 });
  s += label(1300, 510, '· le compresseur de TAMBOUR va droit au drive master (plus de gain tam/djb) ;', { fs: 9.8 });
  s += label(1300, 528, '· le crossfader, les pads DJ et la session iOS « enregistrement » disparaissent.', { fs: 9.8 });
  s += label(1300, 566, 'À SAVOIR', { fs: 10.5, c: 'txt', b: 1 });
  s += label(1300, 588, '· les platines traversent le drive, le mastering, le volume et le limiteur ;', { fs: 9.8 });
  s += label(1300, 606, '· elles ne traversent pas le compresseur de mix ni son gain de rattrapage ;', { fs: 9.8 });
  s += label(1300, 624, '· le DJ FX est un second tb-pfx indépendant des 16 effets de TAMBOUR ;', { fs: 9.8 });
  s += label(1300, 642, '· le retour DJ FX se fait sur l’arrivée platines, donc dans G.djb.', { fs: 9.8 });
  return `<svg viewBox="0 74 ${W} ${H - 74}" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}"><defs>${markers()}</defs>${s}</svg>`;
}

/* ---------- PANNEAU 3 : MIDI, commande, synchro ---------- */
function panel3() {
  const W = 1900, H = 900;
  let s = head(W, H);

  s += cluster({ x: 40, y: 92, w: 380, h: 340, t: 'APPAREILS', s: 'ce qui envoie', tone: 'src' });
  const dev = [
    ['MIDI USB / BLUETOOTH', 'clavier, pads, contrôleur'],
    ['SMC-MIXER', '8 faders · 8 V-pot · boutons'],
    ['MIDI RÉSEAU (RTP)', 'iPad ↔ ordinateur'],
    ['CLAVIER USB (pavé)', 'touches numériques'],
    ['MANETTES / MOUVEMENT', 'Gamepad · capteurs'],
    ['TÉLÉCOMMANDE', 'autre iPad · NRPN'],
  ];
  dev.forEach((d, i) => s += box({ x: 60, y: 130 + i * 48, w: 340, h: 40, t: d[0], s: d[1], tone: 'src', ts: 11.2 }));

  s += box({ x: 470, y: 120, w: 190, h: 92, t: 'midi-ios.js', s: ['iPad : CoreMIDI → Web MIDI', 'Chrome : Web MIDI natif', 'pas de SysEx · ports réunis'], tone: 'src', code: 'www/midi-ios.js' });
  s += box({ x: 470, y: 240, w: 190, h: 80, t: 'ENTREES.js', s: ['appareils virtuels', '→ MIDI.inject'], tone: 'src', code: 'interface/entrees.js' });
  s += box({ x: 470, y: 348, w: 190, h: 70, t: 'NET.js', s: ['télécommande : table', 'ch15 étendue / ch16 fixe'], tone: 'src', code: 'interface/ui-reseau.js' });

  s += wire([[400, 149], [430, 149], [430, 160], [470, 160]], 'src');
  s += wire([[400, 197], [430, 197], [430, 176], [470, 176]], 'src');
  s += wire([[400, 245], [430, 245], [430, 192], [470, 192]], 'src');
  s += wire([[400, 293], [445, 293], [445, 270], [470, 270]], 'src');
  s += wire([[400, 341], [445, 341], [445, 292], [470, 292]], 'src');
  s += wire([[400, 389], [460, 389], [460, 370], [470, 370]], 'src');

  s += cluster({ x: 700, y: 92, w: 340, h: 440, t: 'MIDI.js — ORDRE DE TRAITEMENT', s: 'un message = un seul chemin, dans cet ordre', tone: 'src' });
  const st = [
    ['1 · HORLOGE & SYSTÈME', 'F8/FA/FB/FC · F2 · F3 → TB.ext'],
    ['2 · APPRENTISSAGE', 'le geste est capturé, pas joué'],
    ['3 · AFFECTATIONS APPRISES', 'appareil + canal + numéro → nom CTRL'],
    ['4 · SMC-MIXER', 'la page en cours décide (PAGES)'],
    ['5 · JEU', 'notes · sustain · pitch · molette'],
  ];
  st.forEach((t, i) => {
    s += box({ x: 720, y: 140 + i * 76, w: 300, h: 62, t: t[0], s: t[1], tone: i === 3 ? 'glue' : 'src', ts: 11.5 });
    if (i < 4) s += wire([[870, 202 + i * 76], [870, 216 + i * 76]], 'src');
  });
  s += wire([[660, 166], [720, 166]], 'src');
  s += wire([[660, 280], [690, 280], [690, 166], [720, 166]], 'src', { l: 'inject', lp: [690, 230] });

  s += box({ x: 1110, y: 150, w: 300, h: 200, t: 'CTRL — LE NOM DES CHOSES', s: ['resolve(id) → réglage (borne, libellé)', 'get01 / set01 · fire(action)', 'actLabel · MIDI learn · écran'], tone: 'master', ts: 12, code: 'interface/controle.js' });
  s += label(1130, 246, 'p: piste param · lvl: · cut: · send:', { fs: 9.2, mono: 1, c: 'dim' });
  s += label(1130, 262, 'fx: · pfxx: · mac: · morph: · dj:', { fs: 9.2, mono: 1, c: 'dim' });
  s += label(1130, 278, 'bpm · fre: · act:nom:arg', { fs: 9.2, mono: 1, c: 'dim' });
  s += wire([[1040, 300], [1110, 300]], 'src', { l: 'nom + valeur', lp: [1075, 300] });

  s += box({ x: 1460, y: 120, w: 400, h: 150, t: 'MOTEUR TB (29-api.js)', s: ['noteOn / noteOff / hit · setParam / getParam', 'play / stop / setBpm · setType · pfx · bank', 'commit / undo / save · render / wav · midi'], tone: 'bus', ts: 12, code: 'www/moteur/moteur.js' });
  s += wire([[1410, 210], [1460, 200]], 'master', { l: 'appels', lp: [1435, 202] });

  s += box({ x: 1460, y: 300, w: 400, h: 80, t: 'ÉTAT S (kit · patterns · couches · MIDI)', s: ['localStorage + IndexedDB · annuler / rétablir'], tone: 'glue', ts: 12, code: 'S' });
  s += wire([[1660, 270], [1660, 300]], 'glue');
  s += box({ x: 1460, y: 410, w: 400, h: 80, t: 'ÉCRANS DE L’INTERFACE', s: ['6 pages · toucher, glisser, pads · rendu à chaque image'], tone: 'out', ts: 12, code: 'interface/ui-*.js' });
  s += wire([[1460, 450], [1435, 450], [1435, 340], [1410, 340]], 'out', { dash: '4 4' });
  s += label(1438, 408, 'toucher', { fs: 8.2, c: 'out', anchor: 'end' });

  s += cluster({ x: 40, y: 520, w: 1820, h: 320, t: 'RETOURS — ce que le moteur renvoie', s: '', tone: 'glue' });
  s += box({ x: 70, y: 570, w: 270, h: 80, t: 'MIDI OUT', s: ['voyants de boutons (note-on 127/0)', 'position des faders (pitch bend)', 'horloge 24 impulsions / noire'], tone: 'glue', code: 'interface/midi.js' });
  s += box({ x: 390, y: 570, w: 270, h: 80, t: 'SMC / ÉCRAN', s: ['mêmes pages, mêmes voyants', 'toucher ↔ MIDI dans les deux sens'], tone: 'glue' });
  s += box({ x: 710, y: 570, w: 270, h: 80, t: 'NET (retour)', s: ['lecture, tempo, séquence', 'vers l’iPad télécommande'], tone: 'glue' });
  s += box({ x: 1030, y: 570, w: 270, h: 80, t: 'LINK', s: ['tempo et temps partagés', 'quantum 4 / 8 / 16'], tone: 'glue' });
  s += box({ x: 1350, y: 570, w: 270, h: 80, t: 'AFFICHAGE (ÉCRAN)', s: ['BPM, lecture, enregistrement', 'niveau, page, voyants de piste'], tone: 'glue' });

  s += label(70, 692, 'HORLOGE ENTRANTE (mode TEMPO + POSITION) : 24 impulsions par noire → TB.ext.pulse() · start/stop → TB.ext.start/stop · SPP → position · F3 → séquence.', { fs: 9.6, c: 'dim' });
  s += label(70, 712, 'HORLOGE SORTANTE : TB.transport.beat() × 24 → FA + F8… + FC vers toutes les sorties sauf le SMC.', { fs: 9.6, c: 'dim' });
  s += label(70, 738, 'Un appareil qui a deux ports (SMC-Mixer sous Windows) est UN appareil : mêmes réglages, mêmes voyants ; le premier port qui envoie un geste le garde.', { fs: 9.6, c: 'dim' });
  s += label(70, 758, 'Les appareils virtuels (clavier, manette, mouvement) ne jouent que si « JOUER » est coché : une manette ne doit pas jouer une note par surprise.', { fs: 9.6, c: 'dim' });
  s += label(70, 782, 'FREDONNE (la voix → des notes) n’est pas un appareil MIDI : l’écran appelle TB.hit / TB.noteOn directement.', { fs: 9.6, c: 'fx' });
  return `<svg viewBox="0 74 ${W} ${H - 74}" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}"><defs>${markers()}</defs>${s}</svg>`;
}

/* ---------- PANNEAU 4 : temps, séquence, automatisation ---------- */
function panel4() {
  const W = 1900, H = 720;
  let s = head(W, H);

  s += cluster({ x: 40, y: 92, w: 330, h: 280, t: 'TEMPO', s: 'd’où vient le tempo', tone: 'master' });
  s += box({ x: 60, y: 140, w: 290, h: 42, t: 'BPM · TAP', s: 'molette / pavé / SMC', tone: 'master', ts: 11 });
  s += box({ x: 60, y: 190, w: 290, h: 42, t: 'LINK (iPad)', s: 'session partagée, quantum', tone: 'master', ts: 11 });
  s += box({ x: 60, y: 240, w: 290, h: 42, t: 'HORLOGE MIDI', s: 'TB.ext · 24 impulsions / noire', tone: 'master', ts: 11 });
  s += box({ x: 60, y: 290, w: 290, h: 42, t: 'TAMBOUR SUIT A / B', s: 'tempo de la platine (vinyle compris)', tone: 'master', ts: 11 });
  s += bracket(395, 161, 311, 'master', [161, 211, 261, 311]);
  s += wire([[395, 236], [410, 236]], 'master');

  // fenêtre de programmation
  s += cluster({ x: 40, y: 396, w: 330, h: 170, t: 'FENÊTRE DE PROGRAMMATION', s: '', tone: 'bus' });
  s += wire([[70, 470], [344, 470]], 'bus', { arrow: false });
  s += wire([[70, 462], [70, 478]], 'bus');
  s += wire([[344, 440], [344, 500]], 'bus', { dash: '3 3', arrow: false });
  s += label(70, 494, 'maintenant', { fs: 8.4, c: 'dim' });
  s += label(344, 434, '+160 ms', { fs: 8.4, c: 'bus', anchor: 'end' });
  s += label(56, 526, 'toutes les 25 ms, le séquenceur écrit les pas qui tombent avant', { fs: 8.8 });
  s += label(56, 542, 'l’horizon (+160 ms) : le fil audio ne dépend jamais d’un setTimeout.', { fs: 8.8 });

  s += box({ x: 410, y: 160, w: 250, h: 110, t: 'HORLOGE DU MOTEUR', s: ['master.next sur ctx.currentTime', 'réveil 25 ms · avance 160 ms', 'base16() : durée d’un pas'], tone: 'bus', ts: 12, code: '11-transport.js' });
  s += wire([[535, 270], [535, 330]], 'bus', { l: 'chaque pas', lp: [535, 300] });

  s += cluster({ x: 410, y: 330, w: 690, h: 240, t: 'SÉQUENCE — 8 PISTES × 64 PAS', s: '16 patterns, 8 couches, chaînes, division / multiplication, shuffle, gravité', tone: 'src' });
  s += box({ x: 440, y: 380, w: 200, h: 66, t: 'PATTERN EN COURS', s: ['16 motifs · banque · LANCEMENT', 'au prochain temps / mesure'], tone: 'src', ts: 11.5 });
  s += box({ x: 660, y: 380, w: 200, h: 66, t: 'COUCHES 0–7', s: ['base + roulements / fills', 'quand : toujours, 1/2…1/16, fill'], tone: 'src', ts: 11.5 });
  s += box({ x: 880, y: 380, w: 200, h: 66, t: 'ARPÈGE', s: ['notes tenues → motif', 'latch, octaves, vitesse'], tone: 'src', ts: 11.5 });
  s += box({ x: 440, y: 490, w: 310, h: 66, t: 'DÉCLENCHEMENTS', s: ['noteOn / noteOff · hit · post(vitesse)', 'le pas peut avoir : accent, raté, hasard, note'], tone: 'bus', ts: 11.5 });
  s += box({ x: 790, y: 490, w: 290, h: 66, t: 'AUTOMATISATION & LFO', s: ['lanes par piste (64 pas × 4)', 'LFO batterie · morphing · macros'], tone: 'fx', ts: 11.5 });
  s += wire([[640, 446], [640, 490]], 'src');
  s += wire([[540, 446], [540, 468], [560, 468], [560, 490]], 'src');

  s += box({ x: 1150, y: 380, w: 250, h: 66, t: 'MOTEURS DE PISTE', s: ['batterie : buffer DSP (worker)', 'synthé : tb-synth · sampler : player'], tone: 'trk', ts: 11.5 });
  s += wire([[750, 523], [770, 523], [770, 452], [1120, 452], [1120, 413], [1150, 413]], 'bus', { l: 'par piste', lp: [950, 452] });

  s += box({ x: 1150, y: 490, w: 250, h: 66, t: 'PARAMÈTRES', s: ['setParam → post({y:"p"})', 'inserts, niveaux, effets, mastering'], tone: 'fx', ts: 11.5 });
  s += wire([[1080, 523], [1150, 523]], 'fx');

  s += box({ x: 1450, y: 400, w: 400, h: 110, t: '→ ENTRÉE DE TRANCHE (V.inp)', s: ['le son entre dans le graphe du panneau 1', 'le reste (bus, effets, master) ne dépend pas du temps'], tone: 'bus', ts: 12, code: '04-audio.js' });
  s += wire([[1400, 413], [1450, 440]], 'trk');
  s += wire([[1400, 523], [1450, 470]], 'fx');

  s += label(40, 616, 'GRAIN DE PROGRAMMATION : chaque piste a sa division (1/1 … 1/8) et sa multiplication ; le pas est une durée, pas une horloge. Un pas peut être décalé (shuffle) sans changer le tempo.', { fs: 9.6, c: 'dim' });  s += label(40, 636, 'PENDANT UN RENDU HORS LIGNE, le même code programme dans l’OfflineAudioContext : les notes sont écrites dans la file du worklet avant startRendering (t = 0), d’où un résultat identique.', { fs: 9.6, c: 'dim' });
  s += label(40, 656, 'LES 4 PISTES (RÉGLAGES › AUDIO) : une piste inactive ne joue rien et ses processeurs dorment (synthé + insert) — son motif avance quand même.', { fs: 9.6, c: 'dim' });
  return `<svg viewBox="0 74 ${W} ${H - 74}" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}"><defs>${markers()}</defs>${s}</svg>`;
}

/* ---------- PANNEAU 5 : détail d'une tranche ---------- */
function panel5() {
  const W = 1900, H = 520;
  let s = head(W, H);
  s += box({ x: 40, y: 368, w: 190, h: 60, t: 'BBD STÉRÉO', s: ['→ G.bin · voir panneau 1'], tone: 'send', ts: 11.5, code: 'send²' });

  s += box({ x: 40, y: 130, w: 170, h: 92, t: 'SOURCE', s: ['batterie : buffer DSP (worker)', 'synthé : tb-synth / module', 'sampler : player du module'], tone: 'trk', ts: 11.5, code: 'noteOn / hit' });
  s += box({ x: 240, y: 130, w: 120, h: 92, t: 'ENTRÉE', s: ['gain de la tranche', '', 'à 0 : rien ne rentre'], tone: 'trk', ts: 11.5, code: 'V.inp' });
  s += box({ x: 390, y: 130, w: 130, h: 92, t: 'FILTRE', s: ['BATTERIE SEULE', 'LP / BP / HP · Q 0,707', 'suivi par le LFO'], tone: 'trk', ts: 11.5, code: 'V.flt (T1–T4)' });
  s += box({ x: 550, y: 130, w: 150, h: 92, t: 'DRIVE DE TRANCHE', s: ['WaveShaper tanh ×2', 'branche saturée seulement', 'si drive > 0'], tone: 'trk', ts: 11.5, code: 'V.dr' });
  s += box({ x: 730, y: 108, w: 330, h: 136, t: 'INSERT tb-ins', s: ['EQ 3 bandes → filtre + LFO calé au tempo →', 'grain (sous-échantillonnage, bits) → drive →', 'compresseur → sortie (out)'], tone: 'fx', ts: 12, code: 'V.ins · S.kit.v[i].fx' });
  s += box({ x: 1090, y: 130, w: 120, h: 92, t: 'NIVEAU', s: ['carré de la valeur', '0 → 1,2 en gain'], tone: 'trk', ts: 11.5, code: 'V.lvl' });
  s += box({ x: 1240, y: 130, w: 120, h: 92, t: 'PANORAMIQUE', s: ['placement fixe', '0 · −0,22 · +0,06 · +0,28'], tone: 'trk', ts: 11.5, code: 'V.pan' });
  s += box({ x: 1390, y: 130, w: 150, h: 92, t: 'DÉMASQUAGE', s: ['6 cloches 63 Hz–2,5 kHz', 'retirées si éteint'], tone: 'fx', ts: 11.5, code: 'V.dmq (facultatif)' });
  s += box({ x: 1580, y: 130, w: 120, h: 92, t: 'WET', s: ['1 = la piste passe', 'DANS les effets'], tone: 'fx', ts: 11.5, code: 'V.wet' });
  s += box({ x: 1580, y: 250, w: 120, h: 76, t: 'DRY', s: ['1 = vers bus / somme'], tone: 'bus', ts: 11.5, code: 'V.dry' });

  s += wire([[210, 176], [240, 176]], 'trk');
  s += wire([[360, 176], [390, 176]], 'trk');
  s += wire([[520, 176], [550, 176]], 'trk');
  s += wire([[700, 176], [730, 176]], 'trk', { l: 'batterie', lp: [715, 176] });
  s += wire([[1060, 176], [1090, 176]], 'fx');
  s += wire([[1210, 176], [1240, 176]], 'trk');
  s += wire([[1360, 176], [1390, 176]], 'trk');
  s += wire([[1540, 176], [1558, 176]], 'trk');
  s += dot(1558, 176, 'trk');
  s += wire([[1558, 176], [1580, 176]], 'fx');
  s += wire([[1558, 176], [1558, 288], [1580, 288]], 'bus');

  s += box({ x: 1730, y: 130, w: 130, h: 92, t: 'BUS FX', s: ['batterie : busF', 'synthé : fxIn'], tone: 'fx', ts: 11.5, code: 'S.kit.pfxs[i]' });
  s += box({ x: 1730, y: 250, w: 130, h: 76, t: 'BUS / SOMME', s: ['batterie : bus', 'synthé : sum'], tone: 'bus', ts: 11.5, code: 'KIND[i]' });
  s += wire([[1700, 176], [1730, 176]], 'fx');
  s += wire([[1700, 288], [1730, 288]], 'bus');

  // envoi : après l'insert, avant niveau/pan
  s += wire([[895, 244], [895, 320], [95, 320], [95, 368]], 'send', { l: 'ENVOI (post-insert, pré-fader)', lp: [500, 320] });

  // mesure : après le pan
  s += wire([[1300, 222], [1300, 330]], 'meas', { dash: '4 4', arrow: false });
  s += dot(1300, 222, 'meas');
  s += box({ x: 1230, y: 330, w: 210, h: 62, t: 'VU + DÉMASQUAGE', s: ['analyseur après le pan', 'AVANT la correction'], tone: 'meas', code: 'V.scp' });

  s += cluster({ x: 40, y: 440, w: 900, h: 66, t: 'CE QUI BOUGE CES GAINS', s: '', tone: 'master' });
  s += label(60, 478, 'batterie : cutoff · drive · send · niveau suivis en continu (LFO batterie, lk de la note) → applyCont', { fs: 9.8 });
  s += label(60, 494, 'synthés : mix.drive · mix.send · mix.level au repos (applyParams) · insert : messages « p » / « P » au worklet', { fs: 9.8 });

  s += cluster({ x: 990, y: 440, w: 870, h: 66, t: 'PIÈGES ET CHOIX', s: '', tone: 'meas' });
  s += label(1010, 478, 'L’envoi BBD est pré-fader : baisser le niveau ne baisse pas le delay. Le wet, lui, coupe le sec : ce n’est pas un envoi.', { fs: 9.8 });
  s += label(1010, 494, 'Le drive de tranche existe sur les 8 pistes, mais son réglage n’est appliqué qu’aux synthés ; la batterie a son drive (p.drive) via le LFO.', { fs: 9.8 });
  return `<svg viewBox="0 74 ${W} ${H - 74}" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}"><defs>${markers()}</defs>${s}</svg>`;
}

/* ---------- assemblage HTML ---------- */
const panels = [
  { id: 'p1', n: '1', svg: panel1(), t: 'Tranches, bus et retours — du son joué au mixeur', d: 'Chaque piste traverse sa tranche, puis part en SEC (dry) ou dans les EFFETS DE JEU (wet). Les croisements sans point ne se connectent pas.' },
  { id: 'p2', n: '2', svg: panel2(), t: 'Module DJ et captures', d: 'Les platines entrent dans le master APRÈS le compresseur de TAMBOUR (dans le drive master). Module DJ = NON : tout ce panneau disparaît.' },
  { id: 'p3', n: '3', svg: panel3(), t: 'MIDI, commande et synchro', d: 'Un seul chemin pour tous les gestes : appareil → interface → CTRL → moteur. Les entrées sans MIDI fabriquent des messages et suivent le même chemin.' },
  { id: 'p4', n: '4', svg: panel4(), t: 'Le temps : horloge, séquence, automatisation', d: 'Le séquenceur programme à l’avance sur l’horloge audio (jamais setTimeout pour le rythme) : 25 ms de réveil, 160 ms d’avance.' },
  { id: 'p5', n: '5', svg: panel5(), t: 'Détail d’une tranche — le chemin exact, réglage par réglage', d: 'Toutes les pistes ont la même tranche ; seules les différences batterie / synthé sont marquées. Les gains sont des AudioParam (G.*), pas des multiplications JS.' },
];

const css = `
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0E0B09;color:#F1E9DE;font-family:${FONT};-webkit-font-smoothing:antialiased}
.wrap{max-width:1960px;margin:0 auto;padding:28px 28px 80px}
header.top{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;border-bottom:1px solid #3A3129;padding-bottom:18px;margin-bottom:22px}
h1{margin:0;font-size:30px;letter-spacing:2px;font-weight:800}
h1 small{display:block;font-size:12px;letter-spacing:3px;color:#FFB13D;font-weight:700;margin-bottom:6px}
.meta{color:#A99C8C;font-size:12px;line-height:1.6;text-align:right}
.lede{font-size:13.5px;line-height:1.65;color:#C9BDAE;max-width:1100px;margin:0 0 18px}
.lede b{color:#F1E9DE}
.legend{display:flex;flex-wrap:wrap;gap:10px 22px;margin:0 0 26px;padding:14px 18px;border:1px solid #3A3129;border-radius:12px;background:#191410}
.legend span{display:flex;align-items:center;gap:8px;font-size:11.5px;color:#C9BDAE}
.legend i{width:11px;height:11px;border-radius:3px;display:inline-block}
.legend em{font-style:normal;color:#8A7F71;font-family:${MONO};font-size:10.5px}
section.panel{margin:0 0 34px;border:1px solid #3A3129;border-radius:16px;overflow:hidden;background:#120E0B}
section.panel h2{margin:0;padding:18px 22px 4px;font-size:17px;letter-spacing:1.4px;font-weight:800;text-transform:uppercase}
section.panel h2 b{color:#FFB13D;margin-right:10px}
section.panel p.note{margin:0;padding:0 20px 14px;color:#A99C8C;font-size:12px;line-height:1.55}
section.panel .svgbox{padding:6px 8px 12px}
section.panel svg{display:block;width:100%;height:auto}
h2.sec{font-size:13px;letter-spacing:2px;color:#FFB13D;margin:38px 0 12px;font-weight:800}
table{width:100%;border-collapse:collapse;font-size:12px;background:#14100D;border:1px solid #3A3129;border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid #2A231D;vertical-align:top}
th{font-size:10.5px;letter-spacing:1.4px;color:#A99C8C;text-transform:uppercase;font-weight:700;background:#191410}
td code,p code,li code{font-family:${MONO};font-size:11px;color:#E9B44C;background:#201A15;padding:1px 5px;border-radius:4px;white-space:nowrap}
tr:last-child td{border-bottom:0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.card{border:1px solid #3A3129;border-radius:12px;padding:16px 18px;background:#14100D}
.card h3{margin:0 0 8px;font-size:11px;letter-spacing:1.6px;color:#FFB13D}
.card p,.card li{font-size:12px;line-height:1.6;color:#C9BDAE;margin:6px 0}
.card ul{margin:6px 0 0;padding-left:18px}
@media print{
  body{background:#fff;color:#111}
  .wrap{max-width:none;padding:0}
  header.top{border-color:#999}
  section.panel{page-break-after:always;border:0;background:#fff}
  section.panel svg{width:100%}
  .legend,table,.card{background:#fff;border-color:#bbb}
  th{background:#eee;color:#333}
  h1,h2{color:#111}
}
`;

function page() {
  const legend = [
    ['src', 'sources & entrées', 'noteOn · MIDI'],
    ['trk', 'tranche / piste', 'V[i].*'],
    ['bus', 'somme et bus', 'G.sum · G.bus'],
    ['fx', 'effets (jeu, insert, DJ)', 'tb-pfx · tb-ins'],
    ['glue', 'compression / rattrapage', 'tb-dyn'],
    ['master', 'mastering et commande', 'tb-mst · CTRL'],
    ['send', 'envois et retours', 'BBD · réverb'],
    ['dj', 'module DJ', 'tb-deck'],
    ['meas', 'mesure et capture', 'analyseurs · tb-rec'],
    ['out', 'sorties', 'destination'],
  ].map(([k, n, c]) => `<span><i style="background:${C[k]}"></i>${n} <em>${c}</em></span>`).join('');

  const secs = panels.map((p) => `<section class="panel" id="${p.id}"><h2><b>${p.n}</b>${p.t.toUpperCase()}</h2><p class="note">${p.d}</p><div class="svgbox">${p.svg}</div></section>`).join('');

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>TAMBOUR·5 — schéma du routage complet</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head>
<body><div class="wrap">
<header class="top"><h1><small>TAMBOUR·5 · DOCUMENT DE TRAVAIL</small>SCHÉMA DU ROUTAGE COMPLET</h1>
<div class="meta">source : <code>sources/moteur/</code> · <code>www/interface/</code><br>graphe audio : <code>buildGraph()</code> · commande : <code>CTRL</code><br>5 panneaux · imprimable en paysage</div></header>
<p class="lede">Tout ce qui entre, tout ce qui sort, et dans quel ordre. Le graphe audio est celui du code réel (<b>04-audio.js</b>) : chaque bloc porte le nom du nœud ou du gain qu’il désigne. Les panneaux 1 et 2 se lisent de gauche à droite ; le panneau 3 est le chemin d’un geste ; le panneau 4 celui du temps ; le panneau 5 zoome une tranche. <b>Les croisements sans point ne se connectent pas.</b></p>
<div class="legend">${legend}</div>
${secs}

<h2 class="sec">LIRE LE SCHÉMA SANS SE TROMPER</h2>
<div class="two">
<div class="card"><h3>LES DEUX SORTIES D’UNE PISTE</h3><p><b>SEC</b> et <b>EFFETS</b> s’excluent : quand la piste est envoyée dans les effets de jeu, <code>wet = 1</code> et <code>dry = 0</code>. Ce n’est donc pas un envoi, mais un aiguillage. C’est pour cela qu’il existe <b>deux</b> compresseurs de bus batterie (un avant la somme, un avant le bus FX).</p><p>L’<b>envoi BBD</b>, lui, est un vrai envoi parallèle, pris après l’insert et avant le niveau : baisser le fader ne baisse pas le delay.</p></div>
<div class="card"><h3>LES DEUX RETOURS</h3><p>Le BBD et la réverb se rejoignent dans <code>G.rb</code>. De là : <b>SEC</b> → <code>G.sum</code> (donc dans le compresseur master) ou <b>VIA FX</b> → <code>G.fxIn</code> (donc après le compresseur, dans les effets de jeu). Le choix est par kit : <code>S.kit.pfxs[8]</code>.</p></div>
<div class="card"><h3>LE MODULE DJ</h3><p>Les platines entrent sur <code>G.md.i</code> : elles traversent le drive, le mastering, le volume et le limiteur, mais <b>pas</b> le compresseur de mix. TAMBOUR, quand il tient une platine, est dosé par le crossfader via <code>G.tam</code>.</p></div>
<div class="card"><h3>CE QUI N’EST PAS DANS LE MASTER</h3><p>Le <b>métronome</b> va droit à <code>ctx.destination</code> (jamais enregistré). Le <b>rendu hors ligne</b> a son propre graphe, sans limiteur de sortie. L’analyseur de chaque piste est un point de mesure : il ne change pas le son.</p></div>
</div>

<h2 class="sec">TABLE DE CORRESPONDANCE — NŒUD / CODE / FICHIER</h2>
<table><thead><tr><th>Nœud du schéma</th><th>Code</th><th>Où</th><th>Rôle exact</th></tr></thead><tbody>
<tr><td>Entrée de tranche</td><td><code>G.V[i].inp</code></td><td>04-audio.js</td><td>Reçoit tb-synth, la lecture batterie ou le lecteur d’échantillons.</td></tr>
<tr><td>Filtre batterie</td><td><code>G.V[i].flt</code></td><td>04-audio.js · 07</td><td>Biquad LP/BP/HP, Q 0,707 ; coupure = 20 × 1000^cutoff, suivie par le LFO.</td></tr>
<tr><td>Drive de tranche</td><td><code>G.V[i].dr</code></td><td>04-audio.js</td><td>WaveShaper tanh ×2 ; branche saturée connectée seulement si drive &gt; 0.</td></tr>
<tr><td>Insert de piste</td><td><code>tb-ins</code></td><td>synthe-worklet.js</td><td>EQ 3 bandes → filtre + LFO → grain → drive → compresseur → sortie.</td></tr>
<tr><td>Envoi BBD</td><td><code>G.V[i].send</code></td><td>04-audio.js</td><td>Gain = <code>mix.send²</code>, pris après l’insert, avant niveau et pan.</td></tr>
<tr><td>Niveau / pan</td><td><code>G.V[i].lvl</code> · <code>pan</code></td><td>04 · 07</td><td><code>level² × 1,2</code> ; pan fixe par piste (T1 0 · T2 −0,22 · T3 +0,06 · T4 +0,28).</td></tr>
<tr><td>Démasquage</td><td><code>G.V[i].dmq</code></td><td>28-demasquage.js</td><td>6 cloches entre pan et dry/wet, retirées du chemin quand il est éteint.</td></tr>
<tr><td>Bus batterie</td><td><code>G.bus</code> → <code>bcomp</code> → <code>bmk</code></td><td>04-audio.js</td><td>Compresseur de bus 6 ms / 120 ms, knee 4, gain de rattrapage.</td></tr>
<tr><td>Bus batterie FX</td><td><code>G.busF</code> → <code>bcompF</code></td><td>04-audio.js</td><td>Mêmes réglages, mais pour les pistes batterie envoyées dans les effets.</td></tr>
<tr><td>Somme</td><td><code>G.sum</code></td><td>04-audio.js</td><td>Pistes synthé + bus batterie + retour BBD/réverb direct.</td></tr>
<tr><td>Effets de jeu</td><td><code>tb-pfx</code></td><td>synthe-worklet.js</td><td>16 effets en série, chacun sec/effet ; renvoie sur <code>G.mk</code> (après le compresseur).</td></tr>
<tr><td>Compresseur master</td><td><code>G.comp</code></td><td>04-audio.js</td><td>tb-dyn, seuil et ratio depuis <code>S.kit.mst</code> ; attack 15 ms, release 350 ms.</td></tr>
<tr><td>Gain de sortie</td><td><code>G.mk</code></td><td>04-audio.js</td><td>Somme du compresseur et des effets ; dernier gain avant le drive master (et le niveau TAMBOUR <code>G.tam</code> du module DJ).</td></tr>
<tr><td>Drive master</td><td><code>G.md</code></td><td>04-audio.js</td><td>Saturation de la sortie ; secours non saturé si drive = 0.</td></tr>
<tr><td>Mastering</td><td><code>tb-mst</code></td><td>synthe-worklet.js</td><td>EQ adaptative, colle, saturation, image stéréo, sonie, limiteur 1,5 ms.</td></tr>
<tr><td>Volume / limiteur</td><td><code>G.vol</code> · <code>G.lim</code></td><td>04-audio.js</td><td>Volume général puis limiteur tb-dyn clip (−1,5 dBFS, ratio 20).</td></tr>
<tr><td>Analyseur master</td><td><code>G.an</code></td><td>04-audio.js</td><td>Niveau du master ; source des captures et des boucles.</td></tr>
<tr><td>Platines</td><td><code>tb-deck</code></td><td>synthe-worklet.js</td><td>Lecture à vitesse variable, timecode vinyle, boucle, scratch, SYNC.</td></tr>
<tr><td>Arrivée platines</td><td><code>G.djb</code></td><td>04-audio.js</td><td>Somme des platines et du DJ FX, branchée sur <code>G.md.i</code>.</td></tr>
<tr><td>Second bloc d’effets</td><td><code>G.djfx</code></td><td>04-audio.js</td><td>tb-pfx indépendant : 16 emplacements, 8 allumés au plus.</td></tr>
<tr><td>Enregistreur</td><td><code>tb-rec</code></td><td>synthe-worklet.js</td><td>Copie master ou entrée dans un buffer (pads, boucles), gain 0 vers la sortie.</td></tr>
</tbody></table>

<h2 class="sec">L’ORDRE EXACT (AUDIO)</h2>
<table><thead><tr><th>#</th><th>Chemin</th><th>Ce qui s’y applique</th></tr></thead><tbody>
<tr><td>1</td><td><code>V[i].inp</code> → filtre (batterie) → drive → <code>tb-ins</code> → envoi BBD</td><td>Le son de la piste, son insert, son envoi.</td></tr>
<tr><td>2</td><td><code>tb-ins</code> → niveau → pan → démasquage → sec / effets</td><td>Fader, placement, correction entre pistes, aiguillage.</td></tr>
<tr><td>3a</td><td>sec batterie → <code>bus</code> → <code>bcomp</code> → <code>bmk</code> → <code>sum</code></td><td>Compression du bus batterie.</td></tr>
<tr><td>3b</td><td>effets batterie → <code>busF</code> → <code>bcompF</code> → <code>fxIn</code></td><td>Même compression, avant les effets.</td></tr>
<tr><td>3c</td><td>sec synthé → <code>sum</code> · effets synthé → <code>fxIn</code></td><td>Pas de compresseur de bus pour les synthés.</td></tr>
<tr><td>4</td><td><code>sum</code> → <code>comp</code> → <code>mk</code> ← <code>pfx</code> ← <code>fxIn</code></td><td>Colle du mix ; les effets reviennent après le compresseur.</td></tr>
<tr><td>5</td><td><code>mk</code> → <code>tam</code>/<code>tdry</code> → <code>md</code> ← <code>djb</code></td><td>Crossfader TAMBOUR / platines (si module DJ).</td></tr>
<tr><td>6</td><td><code>md</code> → <code>mst</code> → <code>vol</code> → <code>lim</code> → <code>an</code> → destination</td><td>Drive, mastering, volume, limiteur, mesure, sortie.</td></tr>
</tbody></table>

<div class="two" style="margin-top:18px">
<div class="card"><h3>POINTS DE MESURE</h3><ul><li><code>G.V[i].scp</code> — analyseur par piste, après le pan : niveaux affichés et analyse du démasquage.</li><li><code>G.an</code> — analyseur master : niveau, sources des captures.</li><li><code>tb-mst</code> → message 10 fois par seconde (bandes, sonie, réduction, gain auto).</li><li><code>LOAD</code> — charge audio (renderCapacity) ou retard de l’interface.</li></ul></div>
<div class="card"><h3>LATENCE</h3><ul><li>Compresseurs <code>tb-dyn</code> : aucune anticipation, 0 ms (remplace DynamicsCompressorNode et ses 6 ms).</li><li><code>tb-mst</code> : 1,5 ms fixes, que le mastering soit allumé ou non.</li><li>Le reste du graphe : 0 ms ; la latence de sortie vient du tampon du navigateur (<code>latencyHint</code>).</li><li>Traitement par blocs de 128 échantillons dans les worklets.</li></ul></div>
</div>

<footer style="margin-top:36px;padding-top:16px;border-top:1px solid #3A3129;color:#8A7F71;font-size:11px">Schéma établi en lisant le code : <code>sources/moteur/04-audio.js</code> (graphe), <code>05-mastering.js</code>, <code>06-batterie-lecture.js</code>, <code>07-lfo-batterie.js</code>, <code>08-synthes.js</code>, <code>09-sequenceur.js</code>, <code>11-transport.js</code>, <code>17-effets-jeu.js</code>, <code>18-apercu.js</code>, <code>19-rendu.js</code>, <code>24-boucles.js</code>, <code>25-dj.js</code>, <code>27-dj-effets.js</code>, <code>28-*.js</code>, <code>www/moteur/synthe-worklet.js</code>, <code>www/interface/midi.js</code>, <code>pages.js</code>, <code>controle.js</code>, <code>entrees.js</code>.</footer>
</div></body></html>`;
}

const out = path.resolve(process.argv[2] || 'docs/routage.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page(), 'utf8');
console.log('écrit ' + out);

if (process.argv[3] === '--previews') {
  const dir = path.dirname(out);
  panels.forEach((p) => {
    fs.writeFileSync(path.join(dir, `preview-${p.id}.html`), `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0E0B09}svg{display:block;width:1900px;height:auto}</style></head><body>${p.svg}</body></html>`);
  });
  console.log('aperçus écrits');
}
