/* TAMBOUR·5 — interface : MON INTERFACE (v4).
 * Un écran « PERSO » fait de briques posées sur une grille magnétique de 20 px, sur une ou plusieurs pages.
 * Chaque brique est reliée par son NOM de commande (le même qu'au MIDI Learn : p:5:cut, lvl:3, dj:xf, playstop, djpad:0:2…).
 * LEARN : en jeu, on touche une brique, puis on choisit ce qu'elle pilote (ou ce qu'elle affiche, brique INFO) dans la
 * liste complète des réglages et actions, rangée par catégorie. C'est l'utilisateur qui fait tout son mapping.
 * JOUER : les briques pilotent TAMBOUR. ÉDITER : glisser = déplacer, coin bas-droit = redimensionner, toucher = la fiche
 * (ce qu'elle pilote, libellé, couleur, supprimer) ; + BRIQUE ouvre le catalogue ; pages : + PAGE, renommer, supprimer.
 * Rangé dans le grand stockage (document « interfaces ») ; un rôle choisit son interface (RÉGLAGES › RÔLE).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PERSO = (() => {
  'use strict';
  const { h, key, press, seg, pop, pbtn, toast, clamp, closePop } = UI;
  const G = 20, W = 1100, H = 600, COLS = [CTRL.amb(), '#E8343B', '#46C35A', '#33C8D8', '#3F7CF0', '#9B5CF0', '#E85CB4', '#F5E6C8'];
  // catalogue : type, nom, taille par défaut (en cases de 20 px), réglages par défaut
  const CAT = [
    ['knob', 'MOLETTE', 4, 5, { id: 'lvl:0' }], ['fader', 'FADER', 3, 10, { id: 'lvl:0' }], ['hfader', 'FADER HORIZONTAL', 12, 3, { id: 'dj:xf' }],
    ['xy', 'PAD XY', 12, 10, { id: 'p:5:cut', id2: 'p:5:res', hold: 0 }], ['btn', 'BOUTON', 5, 3, { id: 'playstop', mode: 'tap' }],
    ['pads', 'GRILLE 4×4', 12, 12, { kind: 'patterns', track: 7 }], ['bank8', '8 MOLETTES (PISTE CHOISIE)', 20, 6, { page: 0 }],
    ['fxbar', 'BARRE D’EFFET', 3, 10, { slot: 0 }], ['seqrow', 'LIGNE DE PAS', 32, 3, { track: 0 }], ['keys', 'CLAVIER', 28, 6, { track: 5, oct: 4 }],
    ['transport', 'TRANSPORT + BPM', 12, 3, {}], ['wave', 'FORME D’ONDE (PLATINE)', 20, 4, { deck: 0 }], ['ecran', 'ÉCRAN AMBRE (INFOS)', 16, 4, {}], ['meter', 'INDICATEUR', 3, 8, { what: 'niveau' }], ['label', 'TEXTE', 8, 2, { text: 'TITRE' }],
    ['info', 'INFO (VALEUR D’UN RÉGLAGE)', 6, 3, { id: 'bpm' }]
  ];
  const CATN = Object.fromEntries(CAT.map((c) => [c[0], c[1]]));
  // briques dont on peut apprendre la cible : un geste (molette, fader, pad XY, bouton) ou une info à afficher
  const MAPPABLE = /^(knob|fader|hfader|xy|btn|info)$/;
  const ACTS = ['playstop', 'rec', 'metro', 'undo', 'recv', 'djplay:0', 'djplay:1', 'djcue:0', 'djcue:1', 'djsync:0', 'djsync:1', 'mute:0', 'mute:1', 'mute:2', 'mute:3', 'mute:4', 'mute:5', 'mute:6', 'mute:7', 'solo:0', 'seqslot:0', 'seqslot:1', 'seqslot:2', 'seqslot:3'];
  let LAY = [], cur = null, page = 0, edit = false, learn = false, ready = false;
  const persist = () => TB.lib.doc.put('interfaces', LAY).catch(() => {});
  const newLay = (n) => ({ id: 'i' + Date.now().toString(36), n: n || 'MON INTERFACE', pages: [{ n: 'PAGE 1', b: [] }] });
  const L = () => cur, P = () => (cur ? cur.pages[clamp(page, 0, cur.pages.length - 1)] : null);
  async function boot() {
    try { const d = await TB.lib.doc.get('interfaces'); if (Array.isArray(d)) LAY = d; } catch (e) { /* rien */ }
    if (!LAY.length) LAY = [demo()];
    cur = LAY.find((x) => x.id === ST.persoId) || LAY[0]; ready = true; rebuild && rebuild();
  }
  // interface d'exemple : une page « live » qui montre toutes les sortes de briques
  function demo() {
    const D = newLay('EXEMPLE LIVE'), b = D.pages[0].b, add = (t, x, y, w, hh, o) => b.push(Object.assign({ t, x, y, w, h: hh, lbl: '', col: '' }, o));
    add('transport', 0, 0, 12, 3, {}); add('label', 13, 0, 14, 3, { text: 'TAMBOUR LIVE' });
    add('pads', 0, 4, 12, 12, { kind: 'patterns' }); add('xy', 13, 4, 14, 12, { id: 'p:5:cut', id2: 'p:5:res', lbl: 'FILTRE T6' });
    for (let k = 0; k < 4; k++) add('fader', 28 + k * 4, 4, 3, 12, { id: 'lvl:' + k });
    for (let k = 0; k < 3; k++) add('fxbar', 44 + k * 3, 4, 3, 12, { slot: k });
    add('seqrow', 0, 17, 32, 3, { track: 0 }); add('hfader', 33, 17, 12, 3, { id: 'dj:xf', lbl: 'CROSSFADER' }); add('meter', 53, 4, 2, 12, {});
    add('bank8', 0, 21, 28, 6, { page: 0 }); add('keys', 29, 21, 26, 6, { track: 5, oct: 4 });
    return D;
  }

  let rebuild = null;
  function build() {
    const tabs = h('div', { class: 'ps-tabs' }), canvas = h('div', { class: 'ps-cv' });
    const modeB = key(110, 34, 'k_sel', 'k_sel_on', 'ÉDITER', { aria: 'Passer en édition / en jeu' }), addB = key(110, 34, 'k_sel', 'k_sel_on', '+ BRIQUE'), menuB = key(110, 34, 'k_sel', 'k_sel_on', 'INTERFACES…');
    const learnB = key(110, 34, 'k_sel', 'k_sel_on', 'LEARN', { aria: 'Apprendre : touchez une brique puis choisissez ce qu’elle pilote ou affiche' });
    press(modeB, { tap: () => { learn = false; edit = !edit; draw(); } });
    press(addB, { tap: () => { if (edit) catalog(addB); } });
    press(menuB, { tap: () => layMenu(menuB) });
    press(learnB, { tap: () => { learn = !learn; if (learn) edit = false; toast(learn ? 'LEARN : TOUCHEZ UNE BRIQUE, PUIS CHOISISSEZ SA CIBLE' : 'LEARN COUPÉ · INTERFACE EN JEU'); draw(); } });
    const el = h('section', { class: 'scr perso hidden' }, h('div', { class: 'ps-top kb-scr' }, tabs, h('div', { class: 'ps-sp' }), addB, menuB, learnB, modeB, h('div', { class: 'rglass' })), canvas);
    const live = [];   // fonctions d'affichage des briques (à chaque image)
    function draw() {
      canvas.textContent = ''; live.length = 0; tabs.textContent = ''; modeB.setLabel(edit ? 'JOUER' : 'ÉDITER'); modeB.setOn(edit); addB.style.display = edit && !learn ? '' : 'none'; learnB.setOn(learn);
      canvas.classList.toggle('edit', edit); canvas.classList.toggle('learn', learn);
      if (!cur) return;
      cur.pages.forEach((p, k) => { const b = h('button', { class: 'ps-tab' + (k === page ? ' on' : '') }, p.n); press(b, { tap: () => { page = k; draw(); }, long: () => { if (edit) pageMenu(b, k); } }); tabs.append(b); });
      if (edit) { const b = h('button', { class: 'ps-tab' }, '+ PAGE'); press(b, { tap: () => { cur.pages.push({ n: 'PAGE ' + (cur.pages.length + 1), b: [] }); page = cur.pages.length - 1; persist(); draw(); } }); tabs.append(b); }
      for (const B of P().b) canvas.append(brick(B));
    }
    rebuild = draw;

    // ---------- une brique ----------
    function brick(B) {
      const el = h('div', { class: 'ps-b ps-' + B.t }); el.style.left = B.x * G + 'px'; el.style.top = B.y * G + 'px'; el.style.width = B.w * G + 'px'; el.style.height = B.h * G + 'px';
      if (B.col) el.style.setProperty('--c', B.col);
      if (learn && MAPPABLE.test(B.t)) {
        (KINDS[B.t] || KINDS.label)(B, el);   // la brique reste lisible pendant le learn
        const ov = h('div', { class: 'ps-learn' });
        ov.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); learnBrick(ov, B); });
        el.append(ov); return el;
      }
      if (edit) {
        el.append(h('span', { class: 'ps-et' }, (B.lbl || CATN[B.t]) + (B.id ? ' · ' + B.id : '')));
        const rz = h('i', { class: 'ps-rz' }); el.append(rz);
        let g = null;
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } g = { x: e.clientX, y: e.clientY, bx: B.x, by: B.y, bw: B.w, bh: B.h, rz: e.target === rz, moved: false }; });
        el.addEventListener('pointermove', (e) => { if (!g) return; const s = UI.scale || 1, dx = Math.round((e.clientX - g.x) / s / G), dy = Math.round((e.clientY - g.y) / s / G); if (dx || dy) g.moved = true;
          if (g.rz) { B.w = clamp(g.bw + dx, 2, W / G); B.h = clamp(g.bh + dy, 2, H / G); } else { B.x = clamp(g.bx + dx, 0, W / G - B.w); B.y = clamp(g.by + dy, 0, H / G - B.h); }
          el.style.left = B.x * G + 'px'; el.style.top = B.y * G + 'px'; el.style.width = B.w * G + 'px'; el.style.height = B.h * G + 'px'; });
        el.addEventListener('pointerup', () => { if (!g) return; const m = g.moved; g = null; if (m) persist(); else sheet(el, B); });
        return el;
      }
      (KINDS[B.t] || KINDS.label)(B, el);
      return el;
    }
    const lbl = (B, id) => B.lbl || (id ? CTRL.label(id) : CATN[B.t]);
    // ---------- les sortes de briques (en jeu) ----------
    const vdrag = (el, id, axis) => { el.style.touchAction = 'none'; let on = false;
      const set = (e) => { const r = el.getBoundingClientRect(); const v = axis === 'x' ? (e.clientX - r.left) / r.width : 1 - (e.clientY - r.top) / r.height; CTRL.set01(id, clamp(v, 0, 1), 'ui'); };
      el.addEventListener('pointerdown', (e) => { on = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } set(e); });
      el.addEventListener('pointermove', (e) => { if (on) set(e); }); el.addEventListener('pointerup', () => { on = false; CTRL.commitSoon(400); }); };
    const KINDS = {
      knob(B, el) {
        const ring = h('div', { class: 'ps-ring' }, h('i')), t = h('b', {}, ''), l = h('span', {}, lbl(B, B.id)); el.append(ring, l, t);
        UI.drag(ring, () => B.id, { range: 170 });
        live.push(() => { const x = CTRL.get01(B.id); ring.firstChild.style.transform = 'rotate(' + (-135 + 270 * x) + 'deg)'; ring.style.setProperty('--x', x); t.textContent = CTRL.text(B.id); });
      },
      fader(B, el) { const f = h('i', { class: 'ps-fill' }), l = h('span', {}, lbl(B, B.id)), t = h('b', {}, ''); el.append(f, l, t); vdrag(el, B.id, 'y'); live.push(() => { f.style.height = CTRL.get01(B.id) * 100 + '%'; t.textContent = CTRL.text(B.id); }); },
      hfader(B, el) { const f = h('i', { class: 'ps-fill' }), l = h('span', {}, lbl(B, B.id)); el.append(f, l); vdrag(el, B.id, 'x'); live.push(() => { f.style.width = CTRL.get01(B.id) * 100 + '%'; }); },
      xy(B, el) {
        const dot = h('i', { class: 'ps-dot' }), l = h('span', {}, 'X ' + lbl({}, B.id) + ' · Y ' + lbl({}, B.id2)); el.append(dot, l); el.style.touchAction = 'none';
        let st = null; const set = (e) => { const r = el.getBoundingClientRect(); CTRL.set01(B.id, clamp((e.clientX - r.left) / r.width, 0, 1), 'ui'); CTRL.set01(B.id2, clamp(1 - (e.clientY - r.top) / r.height, 0, 1), 'ui'); };
        el.addEventListener('pointerdown', (e) => { st = [CTRL.get01(B.id), CTRL.get01(B.id2)]; try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } set(e); });
        el.addEventListener('pointermove', (e) => { if (st) set(e); });
        el.addEventListener('pointerup', () => { if (st && !B.hold) { CTRL.set01(B.id, st[0], 'ui'); CTRL.set01(B.id2, st[1], 'ui'); } st = null; CTRL.commitSoon(400); });
        live.push(() => { dot.style.left = CTRL.get01(B.id) * 100 + '%'; dot.style.top = (1 - CTRL.get01(B.id2)) * 100 + '%'; });
      },
      btn(B, el) {
        const l = h('span', {}, lbl(B, B.id)); el.append(l);
        press(el, B.mode === 'hold' ? { down: () => CTRL.fire(B.id, true), up: () => CTRL.fire(B.id, false) } : { tap: () => CTRL.fire(B.id) });
        live.push(() => { const r = /^(play|playstop)$/.test(B.id) ? TB.playing : /^mute:(\d)/.test(B.id) ? !!TB.S.pat.t[+B.id.split(':')[1]].mute : /^metro/.test(B.id) ? !!(ST.metro && ST.metro.mode) : false; el.classList.toggle('on', !!r); });
      },
      pads(B, el) {
        const g = h('div', { class: 'ps-pads' }), cells = []; el.append(g);
        for (let k = 0; k < 16; k++) { const c = h('button', { class: 'ps-pad' }, h('b', {}, String(k + 1))); c.style.gridRow = String(4 - (k >> 2)); c.style.gridColumn = String((k & 3) + 1); cells.push(c); g.append(c);
          press(c, { down: () => { if (B.kind === 'notes') TB.noteOn(B.track | 0, 36 + k, 1); else if (B.kind === 'fx') TB.pfx.set(k, !TB.pfx.on[k]); else if (B.kind === 'couches') { TB.couches.toggle(k >> 1, (k & 1) + 1); if (typeof NET !== 'undefined' && NET.remote) NET.send('lay:' + (k >> 1) + ':' + ((k & 1) + 1), true); } else CTRL.fire('seqslot:' + k); },
            up: () => { if (B.kind === 'notes') TB.noteOff(B.track | 0, 36 + k); } }); }
        live.push(() => { const L = TB.bank.list, bl = Math.floor(performance.now() / 250) % 2; cells.forEach((c, k) => {
          const on = B.kind === 'fx' ? !!TB.pfx.on[k] : B.kind === 'patterns' ? k === TB.bank.slot || (k === TB.bank.pending && bl) : B.kind === 'couches' ? !!TB.couches.get(k >> 1, (k & 1) + 1).want : false;
          c.classList.toggle('on', on); c.classList.toggle('full', B.kind === 'patterns' ? !!L[k] : true); }); });
      },
      bank8(B, el) {
        const row = h('div', { class: 'ps-row8' }), ks = []; el.append(row);
        for (let n = 0; n < 8; n++) { const ring = h('div', { class: 'ps-ring' }, h('i')), l = h('span', {}, ''), t = h('b', {}, ''), c = h('div', { class: 'ps-k8' }, ring, l, t); row.append(c);
          const idOf = () => { const pg = PARAMS.pages(ST.sel)[B.page | 0] || PARAMS.pages(ST.sel)[0], kk = pg && pg.k[n]; return kk ? 'p:' + ST.sel + ':' + kk : null; };
          UI.drag(ring, idOf, { range: 170 }); ks.push({ ring, l, t, idOf }); }
        live.push(() => ks.forEach((k) => { const id = k.idOf(); if (!id) { k.l.textContent = ''; k.t.textContent = ''; return; } const x = CTRL.get01(id); k.ring.firstChild.style.transform = 'rotate(' + (-135 + 270 * x) + 'deg)'; k.ring.style.setProperty('--x', x); const m = CTRL.meta(id); k.l.textContent = m ? m.lbl : ''; k.t.textContent = CTRL.text(id); }));
      },
      fxbar(B, el) {
        const nm = h('button', { class: 'ps-fxn' }, ''), bar = h('div', { class: 'ps-fxb' }, h('i')); el.append(nm, bar); bar.style.touchAction = 'none';
        press(nm, { tap: () => { const F = TB.dj.FX; if (F.slot[B.slot] >= 0) F.set(B.slot, !F.on[B.slot]); if (typeof NET !== 'undefined' && NET.remote) NET.send('djfx:' + B.slot, true); } });
        let dn = false; const set = (e) => { const r = bar.getBoundingClientRect(); const v = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); TB.dj.FX.set(B.slot, 1, v); if (typeof NET !== 'undefined' && NET.remote) NET.send('djfxx:' + B.slot, v); };
        bar.addEventListener('pointerdown', (e) => { dn = true; try { bar.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } set(e); });
        bar.addEventListener('pointermove', (e) => { if (dn) set(e); }); bar.addEventListener('pointerup', () => { dn = false; if (!TB.dj.FX.hold) TB.dj.FX.set(B.slot, 0); });
        live.push(() => { const F = TB.dj.FX, e = F.slot[B.slot]; nm.textContent = e >= 0 ? TB.pfx.names[e] : '—'; nm.classList.toggle('on', !!F.on[B.slot]); bar.firstChild.style.height = F.x[B.slot] * 100 + '%'; });
      },
      seqrow(B, el) {
        const row = h('div', { class: 'ps-seq' }), cells = []; el.append(row);
        for (let k = 0; k < 16; k++) { const c = h('button', { class: 'ps-st' }); press(c, { tap: () => { const s = TB.S.pat.t[B.track | 0].s[k]; s.on = s.on ? 0 : 1; CTRL.emit('pattern', B.track | 0); CTRL.commitSoon(300); } }); cells.push(c); row.append(c); }
        live.push(() => { const T = TB.S.pat.t[B.track | 0], pos = TB.playing ? ST.pos[B.track | 0] : -1; cells.forEach((c, k) => { c.classList.toggle('on', !!T.s[k].on); c.classList.toggle('here', k === pos % 16); }); });
      },
      keys(B, el) {
        // 2 octaves : touches blanches côte à côte, noires posées à cheval
        const row = h('div', { class: 'ps-keys' }); el.append(row); const base = 12 * ((B.oct | 0) + 1), BLK = [1, 3, 6, 8, 10];
        const nW = [...Array(24)].filter((_, n) => !BLK.includes(n % 12)).length; let w = 0;
        for (let n = 0; n < 24; n++) { const blk = BLK.includes(n % 12), c = h('button', { class: 'ps-key' + (blk ? ' blk' : '') });
          if (blk) { c.style.left = (w / nW * 100 - 100 / nW * 0.3) + '%'; c.style.width = (100 / nW * 0.6) + '%'; } else { c.style.left = (w / nW * 100) + '%'; c.style.width = (100 / nW) + '%'; w++; }
          row.append(c); press(c, { down: () => TB.noteOn(B.track | 0, base + n, 0.9), up: () => TB.noteOff(B.track | 0, base + n) }); }
      },
      transport(B, el) {
        const pl = h('button', { class: 'ps-tb' }, '▶'), bp = h('b', { class: 'ps-bpm' }, ''); el.append(pl, bp);
        press(pl, { tap: () => CTRL.fire('playstop') }); UI.drag(bp, () => 'bpm', { range: 400, axis: 'y' });
        live.push(() => { pl.classList.toggle('on', !!TB.playing); bp.textContent = Math.round(TB.S.bpm * 10) / 10 + ' BPM'; });
      },
      meter(B, el) { const f = h('i', { class: 'ps-fill' }); el.append(f); live.push(() => { const db = TB.meter(); f.style.height = clamp((db + 60) / 60, 0, 1) * 100 + '%'; }); },
      label(B, el) { el.append(h('span', { class: 'ps-txt' }, B.text || B.lbl || '')); },
      // information d'un réglage ou d'une action : libellé + valeur, sans geste (learn pour choisir la cible)
      info(B, el) {
        const l = h('b', {}, ''), v = h('span', {}, '');
        el.append(h('div', { class: 'ps-idd' }, l, v));
        const etat = (id) => {
          if (/^(play|playstop|stop)$/.test(id)) return TB.playing ? 'MARCHE' : 'ARRÊT';
          if (/^mute:(\d+)/.test(id)) return TB.S.pat.t[+id.split(':')[1]].mute ? 'MUTÉ' : 'SON';
          if (/^solo:(\d+)/.test(id)) return ST.solo[+id.split(':')[1]] ? 'SOLO' : '—';
          if (/^arm:(\d+)/.test(id)) return ST.arm[+id.split(':')[1]] ? 'ARMÉ' : '—';
          if (/^metro/.test(id)) return ST.metro && ST.metro.mode ? 'ALLUMÉ' : 'ÉTEINT';
          if (/^rec$/.test(id)) return ST.rec ? 'ARMÉ' : '—';
          return '';
        };
        live.push(() => {
          if (!B.id) { l.textContent = '—'; v.textContent = ''; return; }
          const m = CTRL.meta(B.id);
          l.textContent = B.lbl || (m ? m.lbl : CTRL.label(B.id));
          v.textContent = m ? CTRL.text(B.id) : etat(B.id);
        });
      },
      // forme d'onde du morceau entier d'une platine, tête de lecture ; toucher = aller à cet endroit
      wave(B, el) {
        const cv = h('canvas', { class: 'ps-wv', width: B.w * G * 2, height: B.h * G * 2 }), cx = cv.getContext('2d'); el.append(cv); let img = null, sig = '';
        cv.addEventListener('pointerdown', (e) => { const d = TB.dj.deck(B.deck | 0); if (!d.n) return; const r = cv.getBoundingClientRect(); TB.dj.seek(B.deck | 0, clamp((e.clientX - r.left) / r.width, 0, 1) * d.dur); });
        live.push(() => { const d = TB.dj.deck(B.deck | 0), W = cv.width, H = cv.height;
          if (d.wf && sig !== d.name + d.n) { sig = d.name + d.n; cx.fillStyle = '#0c0906'; cx.fillRect(0, 0, W, H); const wf = d.wf;
            for (let x = 0; x < W; x++) { const b0 = Math.floor(x / W * wf.n), b1 = Math.max(b0 + 1, Math.floor((x + 1) / W * wf.n)); let a = 0, l = 0, m = 0, hh = 0;
              for (let b = b0; b < b1; b++) { if (wf.a[b] > a) a = wf.a[b]; l += wf.lo[b]; m += wf.mi[b]; hh += wf.hi[b]; }
              const mx = Math.max(l, m, hh, 1); cx.fillStyle = 'rgb(' + Math.round(l / mx * 255) + ',' + Math.round(m / mx * 220) + ',' + Math.round(hh / mx * 255) + ')'; const g2 = a / 255 * H / 2; cx.fillRect(x, H / 2 - g2, 1, g2 * 2); }
            img = cx.getImageData(0, 0, W, H); }
          if (!img) { if (sig !== '-') { sig = '-'; cx.fillStyle = '#0c0906'; cx.fillRect(0, 0, W, H); cx.fillStyle = CTRL.rgba('.6'); cx.font = '700 22px sans-serif'; cx.fillText('PLATINE ' + 'AB'[B.deck | 0] + ' VIDE', 16, H / 2); } return; }
          cx.putImageData(img, 0, 0); const I = TB.dj.info(B.deck | 0); if (I) { cx.fillStyle = '#fff'; cx.fillRect(I.pos / I.dur * W - 2, 0, 4, H); } });
      },
      // l'écran ambre en petit : son, tempo, pattern, song
      ecran(B, el) {
        const a = h('div', { class: 'ps-lcd' }), b = h('div', { class: 'ps-lcd s' }); el.append(a, b);
        live.push(() => { const kv = TB.S.kit.v[ST.sel], sl = TB.bank.slot, pd = TB.bank.pending, t1 = 'T' + (ST.sel + 1) + ' ' + String(kv.preset || kv.style || TB.NAMES[ST.sel]).toUpperCase(),
            t2 = Math.round(TB.S.bpm * 10) / 10 + ' BPM · PATTERN ' + (sl >= 0 ? sl + 1 : '–') + (pd >= 0 ? ' → ' + (pd + 1) : '') + ' · SONG ' + TB.bank.list.filter((x) => x).length + '/16' + (TB.playing ? ' · ▶' : '');
          if (a.textContent !== t1) a.textContent = t1; if (b.textContent !== t2) b.textContent = t2; });
      }
    };

    // ---------- LEARN : choisir la cible d'une brique dans tout le catalogue ----------
    function learnBrick(anchor, B) {
      if (B.t === 'xy') {
        pop(anchor, (p) => {
          p.append(h('div', { class: 'pop-t' }, 'PAD XY · CE QUE PILOTE…'),
            h('div', { class: 'pop-row' },
              pbtn('AXE X', () => { closePop(); pickTarget(anchor, B, (id) => bind(B, 'id', id)); }),
              pbtn('AXE Y', () => { closePop(); pickTarget(anchor, B, (id) => bind(B, 'id2', id)); })));
        });
        return;
      }
      pickTarget(anchor, B, (id) => bind(B, 'id', id));
    }
    function bind(B, slot, id) { B[slot] = id; persist(); toast('BRIQUE : ' + CTRL.label(id) + ' (' + id + ')'); draw(); }
    // catalogue complet, par catégorie ; la piste choisie s'applique aux catégories « PISTE »
    function pickTarget(anchor, B, cb) {
      pop(anchor, (p) => {
        p.classList.add('wide', 'xwide');
        const st = { cat: 'son', ti: ST.sel, q: '' };
        const tabs = h('div', { class: 'pop-row' }), trk = h('div', { class: 'pop-row' }), list = h('div', { class: 'ps-pick' });
        const search = h('input', { class: 'mem-in', type: 'text', placeholder: 'RECHERCHER UN RÉGLAGE OU UNE ACTION…', 'aria-label': 'Rechercher' });
        search.addEventListener('keydown', (e) => e.stopPropagation());
        search.addEventListener('input', () => { st.q = search.value.trim().toLowerCase(); fill(); });
        const libre = h('input', { class: 'mem-in', type: 'text', placeholder: 'CIBLE LIBRE : p:5:cut, smp:…, playstop…', 'aria-label': 'Cible libre' });
        libre.addEventListener('keydown', (e) => e.stopPropagation());
        const libreB = pbtn('AFFECTER', () => { const id = libre.value.trim(); if (!id) return; cb(id); closePop(); });
        const CATS = [['son', 'PISTE · SON'], ['insert', 'PISTE · EFFETS'], ['base', 'PISTE · BASE'], ['fx', 'EFFETS'], ['jeu', 'JEU'], ['dj', 'DJ'], ['global', 'GLOBAL'], ['act', 'ACTIONS']];
        const tab = {};
        for (const [k, n] of CATS) { const b = pbtn(n, () => { st.cat = k; sync(); }); tab[k] = b; tabs.append(b); }
        p.append(h('div', { class: 'pop-t' }, 'CE QUE PILOTE CETTE BRIQUE'), tabs, trk, h('div', { class: 'pop-row' }, search), h('div', { class: 'pop-row' }, libre, libreB), list);
        function sync() {
          for (const k in tab) tab[k].classList.toggle('on', k === st.cat);
          const surPiste = st.cat === 'son' || st.cat === 'insert' || st.cat === 'base';
          trk.textContent = ''; trk.style.display = surPiste ? '' : 'none';
          if (surPiste) for (let i = 0; i < 8; i++) trk.append(pbtn('T' + (i + 1), () => { st.ti = i; sync(); }, i === st.ti ? 'on' : ''));
          fill();
        }
        function items() {
          const i = st.ti, out = [];
          if (st.cat === 'base') {
            out.push(['PISTE', 'NIVEAU', 'lvl:' + i], ['PISTE', 'FILTRE', 'cut:' + i], ['PISTE', 'ENVOI FX', 'send:' + i], ['PISTE', 'PANO', 'p:' + i + ':pan'], ['PISTE', 'MORPH A → B', 'morph:' + i]);
            for (let k = 0; k < 4; k++) out.push(['MACROS', 'MACRO ' + (k + 1) + ' · ' + MACRO.name(i, k), 'mac:' + i + ':' + k]);
          }
          if (st.cat === 'son' || st.cat === 'insert') for (const pg of (st.cat === 'son' ? PARAMS.pages(i) : PARAMS.trackFxPages(i))) for (const k of pg.k) if (k) { const m = PARAMS.meta(i, k); if (m) out.push([pg.n, m.lbl, 'p:' + i + ':' + k]); }
          if (st.cat === 'fx') for (const k in PARAMS.FX) out.push(['EFFETS', PARAMS.FX[k].lbl, 'fx:' + k]);
          if (st.cat === 'jeu') {
            TB.pfx.names.forEach((n, k) => { out.push(['JEU · LANCER', n, 'pfx:' + k], ['JEU · RÉGLER', n, 'pfxx:' + k], ['JEU · ENVOI', n, 'pfxs:' + k]); });
            out.push(['JEU', 'HOLD', 'pfxhold'], ['JEU', 'TOUT COUPER', 'pfxkill'], ['JEU', 'PAGE 1', 'pfxpage:0'], ['JEU', 'PAGE 2', 'pfxpage:1']);
          }
          if (st.cat === 'dj') {
            out.push(['DJ · PLATINES', 'CROSSFADER', 'dj:xf'], ['DJ · PLATINES', 'COURBE', 'dj:curve'], ['DJ · PLATINES', 'PITCH A', 'dj:pitch:0'], ['DJ · PLATINES', 'PITCH B', 'dj:pitch:1'], ['DJ · PLATINES', 'VOLUME A', 'dj:vol:0'], ['DJ · PLATINES', 'VOLUME B', 'dj:vol:1']);
            out.push(['DJ · ACTIONS', 'LECTURE A', 'djplay:0'], ['DJ · ACTIONS', 'LECTURE B', 'djplay:1'], ['DJ · ACTIONS', 'CUE A', 'djcue:0'], ['DJ · ACTIONS', 'CUE B', 'djcue:1'], ['DJ · ACTIONS', 'SYNC A', 'djsync:0'], ['DJ · ACTIONS', 'SYNC B', 'djsync:1'], ['DJ · ACTIONS', 'SUIVRE A', 'djfollow:0'], ['DJ · ACTIONS', 'SUIVRE B', 'djfollow:1'], ['DJ · ACTIONS', 'HAMSTER', 'djinv']);
            for (let k = 0; k < 16; k++) out.push(['DJ · PADS', 'PAD ' + (k + 1), 'djpad:0:' + k]);
          }
          if (st.cat === 'global') out.push(['GLOBAL', 'TEMPO', 'bpm'], ['GLOBAL', 'SHUFFLE', 'shuf'], ['GLOBAL', 'GROOVE', 'grv'], ['GLOBAL', 'MÉTRONOME', 'metro'], ['GLOBAL', 'TRANSPOSITION 0', 'transp:0']);
          if (st.cat === 'act') {
            ACTS.forEach((a) => out.push(['ACTIONS', CTRL.label(a), a]));
            for (let i2 = 0; i2 < 8; i2++) out.push(['PISTES', 'T' + (i2 + 1) + ' · SOURDINE', 'mute:' + i2], ['PISTES', 'T' + (i2 + 1) + ' · SOLO', 'solo:' + i2], ['PISTES', 'T' + (i2 + 1) + ' · ARMER', 'arm:' + i2], ['PISTES', 'T' + (i2 + 1) + ' · JOUER', 'trig:' + i2]);
            for (let k = 0; k < 16; k++) out.push(['SÉQUENCES', 'SÉQUENCE ' + (k + 1), 'seqslot:' + k]);
          }
          return out;
        }
        function fill() {
          list.textContent = ''; let g = ''; const q = st.q;
          for (const [grp, n, id] of items()) {
            if (q && !(n.toLowerCase().includes(q) || id.toLowerCase().includes(q) || grp.toLowerCase().includes(q))) continue;
            if (grp !== g) { g = grp; list.append(h('div', { class: 'ps-pick-g' }, grp)); }
            list.append(pbtn(n, () => { cb(id); closePop(); }));
          }
          if (!list.children.length) list.append(h('div', { class: 'pop-v' }, 'AUCUN RÉSULTAT'));
        }
        sync();
      });
    }

    // ---------- la fiche d'une brique (en édition) ----------
    function sheet(anchor, B) {
      pop(anchor, (p) => {
        p.classList.add('wide');
        p.append(h('div', { class: 'pop-t' }, CATN[B.t]));
        const field = (name, key0, val) => { const i = h('input', { class: 'mem-in', type: 'text', value: val == null ? '' : val, 'aria-label': name }); i.addEventListener('keydown', (e) => e.stopPropagation()); i.addEventListener('change', () => { B[key0] = i.value.trim(); persist(); draw(); }); p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, name), i)); };
        const bindRow = (k0, title) => {
          const t = h('div', { class: 'pop-v' }, 'PILOTE : ' + (B[k0] ? CTRL.label(B[k0]) + ' (' + B[k0] + ')' : '—'));
          p.append(h('div', { class: 'pop-s' }, title), h('div', { class: 'pop-row' },
            pbtn(B[k0] ? 'CHANGER…' : 'APPRENDRE / CHOISIR…', () => pickTarget(p, B, (id) => { B[k0] = id; persist(); closePop(); draw(); })), t));
        };
        if (/^(knob|fader|hfader)$/.test(B.t)) bindRow('id', 'CE QU’ELLE PILOTE');
        if (B.t === 'xy') { bindRow('id', 'AXE X'); bindRow('id2', 'AXE Y'); p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'AU LÂCHER'), seg(['RETOUR', 'HOLD'], B.hold ? 1 : 0, (v) => { B.hold = v; persist(); }))); }
        if (B.t === 'btn') { bindRow('id', 'ACTION'); p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'MODE'), seg([{ n: 'TOUCHER', v: 'tap' }, { n: 'TENU', v: 'hold' }], B.mode || 'tap', (v) => { B.mode = v; persist(); }))); }
        if (B.t === 'info') bindRow('id', 'CE QU’ELLE AFFICHE');
        if (B.t === 'pads') p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'PADS'), seg([{ n: 'PATTERNS', v: 'patterns' }, { n: 'COUCHES', v: 'couches' }, { n: 'NOTES', v: 'notes' }, { n: 'EFFETS', v: 'fx' }], B.kind, (v) => { B.kind = v; persist(); draw(); })));
        if (/^(pads|seqrow|keys)$/.test(B.t)) p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'PISTE'), seg([...Array(8)].map((_, i) => ({ n: 'T' + (i + 1), v: i })), B.track | 0, (v) => { B.track = v; persist(); draw(); })));
        if (B.t === 'wave') p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'PLATINE'), seg([{ n: 'A', v: 0 }, { n: 'B', v: 1 }], B.deck | 0, (v) => { B.deck = v; persist(); draw(); })));
        if (B.t === 'keys') p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'OCTAVE'), seg([1, 2, 3, 4, 5, 6].map((v) => ({ n: String(v), v })), B.oct | 0, (v) => { B.oct = v; persist(); })));
        if (B.t === 'bank8') p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'PAGE DU SON'), seg([1, 2, 3, 4, 5].map((v) => ({ n: String(v), v: v - 1 })), B.page | 0, (v) => { B.page = v; persist(); })));
        if (B.t === 'fxbar') p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'CASE'), seg([...Array(16)].map((_, i) => ({ n: (i < 8 ? 'S' : 'V') + ((i & 7) + 1), v: i })), B.slot | 0, (v) => { B.slot = v; persist(); })));
        if (B.t === 'label') field('TEXTE', 'text', B.text); else field('LIBELLÉ', 'lbl', B.lbl);
        field('NOM DE COMMANDE', 'id', B.id);
        p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'COULEUR'), ...COLS.map((c) => { const b = pbtn('■', () => { B.col = c; persist(); draw(); }); b.style.color = c; return b; }), pbtn('AUCUNE', () => { B.col = ''; persist(); draw(); })),
          h('div', { class: 'pop-row' }, pbtn('DUPLIQUER', () => { P().b.push(Object.assign({}, B, { x: Math.min(B.x + 1, W / G - B.w), y: Math.min(B.y + 1, H / G - B.h) })); persist(); closePop(); draw(); }),
            pbtn('SUPPRIMER', () => { P().b = P().b.filter((x) => x !== B); persist(); closePop(); draw(); }, 'warn')));
      });
    }
    function catalog(anchor) {
      pop(anchor, (p) => {
        p.classList.add('wide'); p.append(h('div', { class: 'pop-t' }, 'CATALOGUE DE BRIQUES'));
        const r = h('div', { class: 'pop-row' }); p.append(r);
        CAT.forEach(([t, n, w, hh, o]) => r.append(pbtn(n, () => { const B = Object.assign({ t, x: 0, y: 0, w, h: hh, lbl: '', col: '' }, JSON.parse(JSON.stringify(o))); free(B); P().b.push(B); persist(); closePop(); draw(); })));
      });
    }
    // première place libre (de gauche à droite, de haut en bas)
    function free(B) {
      const hit = (x, y) => P().b.some((o) => x < o.x + o.w && x + B.w > o.x && y < o.y + o.h && y + B.h > o.y);
      for (let y = 0; y + B.h <= H / G; y++) for (let x = 0; x + B.w <= W / G; x++) if (!hit(x, y)) { B.x = x; B.y = y; return; }
    }
    function pageMenu(anchor, k) {
      pop(anchor, (p) => {
        const i = h('input', { class: 'mem-in', type: 'text', value: cur.pages[k].n }); i.addEventListener('keydown', (e) => e.stopPropagation());
        p.append(h('div', { class: 'pop-t' }, 'PAGE'), h('div', { class: 'pop-row' }, i, pbtn('RENOMMER', () => { cur.pages[k].n = i.value.trim().toUpperCase() || cur.pages[k].n; persist(); closePop(); draw(); })),
          h('div', { class: 'pop-row' }, pbtn('SUPPRIMER LA PAGE', () => { if (cur.pages.length < 2) { toast('IL FAUT AU MOINS UNE PAGE'); return; } cur.pages.splice(k, 1); page = 0; persist(); closePop(); draw(); }, 'warn')));
      });
    }
    function layMenu(anchor) {
      pop(anchor, (p) => {
        p.classList.add('wide'); p.append(h('div', { class: 'pop-t' }, 'INTERFACES'));
        const r = h('div', { class: 'pop-row' }); LAY.forEach((x) => r.append(pbtn(x.n, () => { use(x.id); closePop(); }, x === cur ? 'on' : ''))); p.append(r);
        const i = h('input', { class: 'mem-in', type: 'text', value: 'MON INTERFACE' }); i.addEventListener('keydown', (e) => e.stopPropagation());
        p.append(h('div', { class: 'pop-row' }, i, pbtn('NOUVELLE', () => { const x = newLay(i.value.trim().toUpperCase()); LAY.push(x); persist(); use(x.id); closePop(); edit = true; draw(); }),
          pbtn('COPIER CELLE-CI', () => { const x = JSON.parse(JSON.stringify(cur)); x.id = 'i' + Date.now().toString(36); x.n = (i.value.trim() || cur.n + ' (COPIE)').toUpperCase(); LAY.push(x); persist(); use(x.id); closePop(); })),
          h('div', { class: 'pop-row' }, pbtn('SUPPRIMER CELLE-CI', () => { if (LAY.length < 2) { toast('IL FAUT AU MOINS UNE INTERFACE'); return; } LAY = LAY.filter((x) => x !== cur); persist(); use(LAY[0].id); closePop(); }, 'warn')));
      });
    }
    function use(id) { cur = LAY.find((x) => x.id === id) || LAY[0]; ST.persoId = cur.id; page = 0; CTRL.saveSoon(); draw(); }
    return {
      el,
      enter() { if (!ready) boot(); else draw(); },
      frame() { if (!edit) for (const f of live) f(); },
      use
    };
  }
  setTimeout(boot, 0);
  return { build, boot, CAT, get layouts() { return LAY; }, get current() { return cur; } };
})();
