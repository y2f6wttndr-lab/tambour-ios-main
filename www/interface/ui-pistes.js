/* TAMBOUR·5 — interface : écran 8 PISTES (écran d'édition + 8 tranches, SMC à l'écran ou SMC branché)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PISTES = (() => {
  'use strict';
  const { h, img, key, press, drag, menu, pop, pbtn, seg, toast, clamp, COL } = UI;
  const D = Math.PI / 180;
  // effets globaux : ST.fxMode vaut true (bouton GLOBAL, page FX GLOB.) — avant, l'écran attendait 1 et ses molettes restaient vides
  const GLOB = () => !!ST.fxMode && ST.fxMode !== 2;
  let E = null; // écran d'édition
  const S = []; // tranches

  // ---------- molettes ambre de l'écran d'édition ----------
  function arcPath(a, b, r = 17, c = 23) {
    if (Math.abs(b - a) < 0.004) return '';
    const lo = Math.min(a, b), hi = Math.max(a, b), A0 = (-135 + 270 * lo) * D, A1 = (-135 + 270 * hi) * D;
    const p = (q) => (c + r * Math.sin(q)).toFixed(1) + ' ' + (c - r * Math.cos(q)).toFixed(1);
    return `M${p(A0)} A${r} ${r} 0 ${270 * (hi - lo) > 180 ? 1 : 0} 1 ${p(A1)}`;
  }
  function amberKnob(k) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 46 46'); svg.setAttribute('width', '58'); svg.setAttribute('height', '58'); svg.setAttribute('class', 'ak-svg');
    const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, a[x]); svg.append(e); return e; };
    // couleur par CSS : elle suit la couleur de l'écran (et, en 8 BITS, celle de la case où la molette est posée)
    mk('circle', { cx: 23, cy: 23, r: 17, fill: 'none', style: 'stroke: rgba(var(--amb-rgb), .22)', 'stroke-width': 3 });
    const arc = mk('path', { fill: 'none', style: 'stroke: var(--amb)', 'stroke-width': 3, 'stroke-linecap': 'round' });
    const tick = mk('path', { style: 'stroke: var(--amb)', 'stroke-width': 2.5, 'stroke-linecap': 'round' });
    const gh = mk('circle', { r: 2.6, fill: '#BFE7FF', opacity: 0 });
    const lab = h('div', { class: 'ak-l' }), val = h('div', { class: 'ak-v' }), vp = h('span', { class: 'ak-vp' });
    const cell = h('div', { class: 'ak', role: 'slider' }, svg, h('div', { class: 'ak-lr' }, vp, lab), val);
    cell._k = k; cell._last = null;
    drag(cell, () => cell._id, { range: 170, menu: { slot: k } });
    cell.sync = () => {
      const id = cell._id;
      if (!id) { if (cell._last !== 'x') { cell._last = 'x'; arc.setAttribute('d', ''); tick.setAttribute('d', ''); lab.textContent = ''; val.textContent = ''; cell.classList.add('empty'); } return; }
      const x = CTRL.get01(id), t = CTRL.text(id), g = MIDI.ghost(id), sig = x.toFixed(4) + t + (g == null ? '' : g.toFixed(3));
      if (sig === cell._last) return; cell._last = sig; cell.classList.remove('empty');
      const m = CTRL.meta(id), bip = m && m.min < 0 && m.max > 0;
      arc.setAttribute('d', arcPath(bip ? 0.5 : 0, x));
      const a = (-135 + 270 * x) * D; tick.setAttribute('d', `M23 23 L${(23 + 9 * Math.sin(a)).toFixed(1)} ${(23 - 9 * Math.cos(a)).toFixed(1)}`);
      if (g != null) { const b = (-135 + 270 * g) * D; gh.setAttribute('cx', (23 + 17 * Math.sin(b)).toFixed(1)); gh.setAttribute('cy', (23 - 17 * Math.cos(b)).toFixed(1)); gh.setAttribute('opacity', 1); }
      else gh.setAttribute('opacity', 0);
      val.textContent = t;
    };
    cell.setMeta = (id, label) => { cell._id = id; cell._last = null; lab.textContent = label || ''; };
    cell.setVpot = (on) => { vp.textContent = on ? 'V' + (k + 1) + ' ' : ''; };
    return cell;
  }

  // ---------- écran d'édition ----------
  function buildEdit() {
    const chip = h('button', { class: 'chip solid' }, 'ÉDITION');
    const pageL = h('button', { class: 'chip-a', 'aria-label': 'Page précédente' }, '◀'), pageR = h('button', { class: 'chip-a', 'aria-label': 'Page suivante' }, '▶');
    const pageT = h('span', { class: 'lcdt' }, 'PAGE 1 / 3');
    const fx = h('button', { class: 'chip', 'aria-label': 'Effets globaux (delay, réverb, master)' }, 'GLOBAL'), tfx = h('button', { class: 'chip', 'aria-label': 'Effets de la piste' }, 'FX');
    // une seule image : le son (calque du fond) et, par-dessus, la courbe de la page et ses poignées (calque du haut, transparent)
    const scope = h('canvas', { class: 'scope', width: 832, height: 432 });
    const envT = h('span', { class: 'chip ed-envt' }, 'ENVELOPPE');
    const env = h('canvas', { class: 'env', width: 832, height: 432 });
    // grille 8×8 : les 64 pas de la piste choisie
    const pat = h('canvas', { class: 'pat', width: 432, height: 432 });
    const GM = ['MOTIF', 'SEQ', 'MÉMOIRE', 'CHAÎNE', 'COUCHES'];
    // [COUCHES] ST.edLay > 0 : la grille MOTIF dessine et modifie les pas de cette couche (et non la base)
    const LY = () => ST.edLay | 0, SS = (i) => (LY() ? TB.couches.get(i, LY()).s : TB.S.pat.t[i].s);
    const patT = h('button', { class: 'chip solid', 'aria-label': 'Mode de la matrice 8×8' }, GM[ST.edGrid | 0] || 'MOTIF'), patL = h('button', { class: 'lcdt', 'aria-label': 'Longueur / chaîne' }, '16 PAS');
    // infos du son, du tempo, du pattern et du song, en haut à gauche de l'image
    const info = h('div', { class: 'ed-info' });
    const xyB = h('button', { class: 'chip', 'aria-label': 'Molettes ou pad XY' }, 'XY');
    press(xyB, { tap: () => { ST.knobXY = !ST.knobXY; CTRL.saveSoon(); } });
    const knobs = [...Array(8)].map((_, k) => amberKnob(k));
    const projT = h('span', { class: 'lcdt ed-proj' }, '');
    const edPages = h('div', { class: 'ed-pages' }, tfx, fx, pageL, pageT, pageR, xyB), head = h('div', { class: 'ed-head' }, chip, projT, edPages);
    const edImg = h('div', { class: 'ed-img' }, scope, env, envT, info), gh = h('div', { class: 'ed-gh' }, patT, patL);
    const left = h('div', { class: 'ed-left' }, head, edImg);
    const mid = h('div', { class: 'ed-grid' }, gh, pat);
    // [XY] à la place des 8 molettes : un pad façon Kaoss. X et Y = deux des 8 réglages de la page (toucher l'étiquette pour changer) ;
    // lâcher = retour aux valeurs d'avant, sauf HOLD. Bouton XY (en haut) : molettes ⇄ pad.
    const xyCv = h('canvas', { class: 'kx-cv', width: 680, height: 400 }), xyc = xyCv.getContext('2d');
    const xL = h('button', { class: 'kx-l kx-x' }), yL = h('button', { class: 'kx-l kx-y' }), xyHold = h('button', { class: 'kx-l kx-h' }, 'HOLD');
    const kaoss = h('div', { class: 'kx' }, xyCv, xL, yL, xyHold); kaoss.style.display = 'none';
    if (!Array.isArray(ST.xyA)) ST.xyA = [0, 1];
    const xyId = (a) => knobs[ST.xyA[a]] && knobs[ST.xyA[a]]._id;
    const nextK = (a) => { for (let d = 1; d <= 8; d++) { const n = (ST.xyA[a] + d) % 8; if (knobs[n]._id && n !== ST.xyA[1 - a]) { ST.xyA[a] = n; break; } } CTRL.saveSoon(); };
    press(xL, { tap: () => nextK(0) }); press(yL, { tap: () => nextK(1) }); press(xyHold, { tap: () => { ST.xyHold = !ST.xyHold; CTRL.saveSoon(); } });
    let xyP = null; const trail = [];
    const xySet = (e) => { const r = xyCv.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width), y = clamp(1 - (e.clientY - r.top) / r.height), a = xyId(0), b = xyId(1);
      if (a) CTRL.set01(a, x, 'ui'); if (b) CTRL.set01(b, y, 'ui'); trail.push({ x, y, t: performance.now() }); if (trail.length > 40) trail.shift(); };
    xyCv.style.touchAction = 'none';
    xyCv.addEventListener('pointerdown', (e) => { e.preventDefault(); try { xyCv.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      const a = xyId(0), b = xyId(1); xyP = { a, b, va: a ? CTRL.get01(a) : 0, vb: b ? CTRL.get01(b) : 0 }; xySet(e); });
    xyCv.addEventListener('pointermove', (e) => { if (xyP) xySet(e); });
    const xyUp = () => { if (!xyP) return; if (!ST.xyHold) { if (xyP.a) CTRL.set01(xyP.a, xyP.va, 'ui'); if (xyP.b) CTRL.set01(xyP.b, xyP.vb, 'ui'); } xyP = null; CTRL.commitSoon(400); };
    xyCv.addEventListener('pointerup', xyUp); xyCv.addEventListener('pointercancel', xyUp);
    function drawXY(now) {
      const c = xyc, W = xyCv.width, H = xyCv.height, a = xyId(0), b = xyId(1);
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#12052a'); g.addColorStop(1, '#03101f'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(120,200,255,.10)'; c.lineWidth = 1; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(i * W / 8, 0); c.lineTo(i * W / 8, H); c.stroke(); } for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(0, i * H / 5); c.lineTo(W, i * H / 5); c.stroke(); }
      for (const p of trail) { const age = (now - p.t) / 700; if (age > 1) continue; c.fillStyle = 'rgba(255,60,200,' + (0.35 * (1 - age)).toFixed(3) + ')'; c.beginPath(); c.arc(p.x * W, (1 - p.y) * H, 26 * (1 - age) + 4, 0, 7); c.fill(); }
      const x = a ? CTRL.get01(a) : 0.5, y = b ? CTRL.get01(b) : 0.5, px = x * W, py = (1 - y) * H;
      const rg = c.createRadialGradient(px, py, 0, px, py, xyP ? 70 : 40); rg.addColorStop(0, xyP ? 'rgba(80,255,240,.95)' : 'rgba(80,255,240,.55)'); rg.addColorStop(1, 'rgba(80,255,240,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(px, py, xyP ? 70 : 40, 0, 7); c.fill();
      c.strokeStyle = 'rgba(80,255,240,.35)'; c.beginPath(); c.moveTo(px, 0); c.lineTo(px, H); c.moveTo(0, py); c.lineTo(W, py); c.stroke();
      const lx = 'X · ' + (a ? CTRL.meta(a).lbl + ' ' + CTRL.text(a) : '—'), ly = 'Y · ' + (b ? CTRL.meta(b).lbl + ' ' + CTRL.text(b) : '—');
      if (xL.textContent !== lx) xL.textContent = lx; if (yL.textContent !== ly) yL.textContent = ly; xyHold.classList.toggle('on', !!ST.xyHold);
    }
    const grid = h('div', { class: 'ed-knobs' }, knobs, kaoss);
    const inner = h('div', { class: 'ed-inner' }, left, mid, grid);
    // vitre et lunette du tube : un rendu 3D posé par-dessus la dalle (il ne bloque aucun geste)
    const el = h('div', { class: 'edit' }, inner, img('3d/ecran-crt.webp', '', 'ed-glass'), img('bezel.webp', '', 'ed-bezel'));
    el._proj = projT;
    // ---------- [MODE 4 PISTES] le même écran rangé en carré (ui-quatre.js) : les mêmes éléments changent de place ----------
    const modeB = GM.map((n, k) => { const b = h('button', { class: 'p4m', 'aria-label': 'Matrice : ' + n }, n);
      press(b, { tap: () => { ST.edGrid = k; ST.page = 0; patT.textContent = GM[k]; patSig = ''; CTRL.saveSoon(); } }); return b; });
    let slotConf = -1;
    const slots = [...Array(16)].map((_, k) => {
      const b = h('button', { class: 'p4s', 'aria-label': 'Séquence ' + (k + 1) + ' du song' }, String(k + 1));
      press(b, {
        tap: () => { if (typeof NET !== 'undefined' && NET.remote) { NET.send('seqslot:' + k, true); toast('SÉQUENCE ' + (k + 1) + ' SUR L’AUTRE iPAD'); return; }
          if (!TB.bank.list[k]) { toast('SÉQUENCE ' + (k + 1) + ' VIDE · APPUI LONG : Y RANGER LA SÉQUENCE EN COURS'); return; }
          TB.bank.load(k, false); CTRL.applyMutes(); toast(TB.playing ? 'SÉQUENCE ' + (k + 1) + ' À LA MESURE SUIVANTE' : 'SÉQUENCE ' + (k + 1)); },
        long: () => { if (TB.bank.list[k] && TB.bank.slot !== k && slotConf !== k) { slotConf = k; toast('SÉQUENCE ' + (k + 1) + ' PLEINE · APPUI LONG ENCORE POUR REMPLACER'); return; }
          slotConf = -1; TB.bank.store(k); TB.save(); toast('SÉQUENCE EN COURS → ' + (k + 1)); }
      });
      return b;
    });
    const songT = h('span', { class: 'lcdt' }, ''), fxBox = h('div', { class: 'p4fb' });
    const titre = (t, extra) => h('div', { class: 'p4h' }, h('span', { class: 'chip solid' }, t), extra || null);
    // en haut de l'écran : quelles pistes (toucher = 1–4 ⇄ 5–8), le tempo (glisser), la mémoire
    const bankC = h('button', { class: 'chip p4-bank', 'aria-label': 'Pistes à l’écran : toucher pour changer (1–4 / 5–8)' }, 'PISTES 1–4');
    // pistes à l'écran : 1–4 ⇄ 5–8 ; en 4 PISTES, le choix des pistes qui tournent et de leur moteur
    press(bankC, { tap: () => { if (QUATRE.quatre()) QUATRE.choix(bankC); else QUATRE.banque((ST.p4b | 0) ? 0 : 1); }, long: () => QUATRE.choix(bankC) });
    const bpmT = h('span', { class: 'lcdt p4-bpm', role: 'slider', 'aria-label': 'Tempo (glisser vers le haut ou le bas)' }, '120 BPM');
    drag(bpmT, () => 'bpm', { range: 400, axis: 'y' });
    const memC = h('button', { class: 'chip', 'aria-label': 'Mémoire : sons et séquences' }, 'MÉMOIRE'); press(memC, { tap: () => MEM.open(memC) });
    const p4head = h('div', { class: 'p4-head' }), p4info = h('div', { class: 'p4cel p4-info' }), p4mat = h('div', { class: 'p4cel p4-mat' });
    const p4xy = h('div', { class: 'p4cel p4-xy' }, titre('XY', h('span', { class: 'lcdt' }, 'PAD')));
    const kg1 = h('div', { class: 'p4kg' }), kg2 = h('div', { class: 'p4kg' });
    const p4 = h('div', { class: 'p4e' }, p4head, h('div', { class: 'p4-g' },
      h('div', { class: 'p4-col' }, p4info, h('div', { class: 'p4cel p4-mode' }, titre('MODE MATRICE'), h('div', { class: 'p4mg' }, ...modeB))),
      h('div', { class: 'p4-col' }, p4mat, h('div', { class: 'p4cel p4-song' }, titre('MON MORCEAU', songT), h('div', { class: 'p4sg' }, ...slots)),
        h('div', { class: 'p4-row' }, p4xy, h('div', { class: 'p4cel p4-fx' }, titre('FX'), fxBox, h('p', { class: 'p4n' }, 'SUR LES BLOCS 1 ET 2')))),
      h('div', { class: 'p4-col' }, h('div', { class: 'p4cel p4-bloc' }, titre('BLOC 1', h('span', { class: 'lcdt' }, '1 – 4')), kg1),
        h('div', { class: 'p4cel p4-bloc' }, titre('BLOC 2', h('span', { class: 'lcdt' }, '5 – 8')), kg2))));
    let p4on = false;
    el._p4 = (on) => {
      on = !!on; if (on === p4on) return; p4on = on;
      if (on) {
        p4head.append(chip, projT, bankC, bpmT, memC, pageL, pageT, pageR); p4info.append(edImg); p4mat.append(gh, pat); p4xy.append(kaoss); fxBox.append(tfx, fx);
        kg1.append(...knobs.slice(0, 4)); kg2.append(...knobs.slice(4));
        left.remove(); mid.remove(); grid.remove(); inner.append(p4);
      } else {
        edPages.append(tfx, fx, pageL, pageT, pageR, xyB); head.append(chip, projT, edPages);
        left.append(head, edImg); mid.append(gh, pat); grid.append(...knobs, kaoss);
        p4.remove(); inner.append(left, mid, grid);
      }
      sig = ''; envSig = ''; patSig = '';
    };
    function p4frame(now) {
      const gm = ST.edGrid | 0; modeB.forEach((b, k) => b.classList.toggle('on', k === gm));
      const L = TB.bank.list, cur = TB.bank.slot, pd = TB.bank.pending, bl = Math.floor(now / 250) % 2;
      slots.forEach((b, k) => { b.classList.toggle('full', !!L[k]); b.classList.toggle('cur', cur === k); b.classList.toggle('pend', pd === k && !!bl); });
      const t = (cur >= 0 ? 'SÉQ. ' + (cur + 1) : 'SÉQ. –') + (pd >= 0 ? ' → ' + (pd + 1) : '') + ' · ' + L.filter((x) => x).length + '/16';
      if (songT.textContent !== t) songT.textContent = t;
      const b = ST.p4b | 0, bt = QUATRE.quatre() ? '4 PISTES · ' + TB.pistes.actives.map((x, i) => (x ? 'T' + (i + 1) : '')).filter(Boolean).join(' ') : 'PISTES ' + (b * 4 + 1) + '–' + (b * 4 + 4); if (bankC.textContent !== bt) bankC.textContent = bt;
      const v = Math.round(TB.S.bpm) + ' BPM'; if (bpmT.textContent !== v) bpmT.textContent = v;
    }
    press(chip, { tap: () => sounds(chip, ST.sel), long: () => sounds(chip, ST.sel) });
    patT._tip = 'MATRICE 8×8 : MOTIF (64 pas) · SEQ (toucher = choisir le pas, molettes = ses réglages) · MÉMOIRE (64 mémoires motif + son) · CHAÎNE (enchaînement des mémoires)';
    press(patT, { tap: () => { ST.edGrid = ((ST.edGrid | 0) + 1) % GM.length; ST.page = 0; patT.textContent = GM[ST.edGrid]; patSig = ''; CTRL.saveSoon(); toast('MATRICE : ' + GM[ST.edGrid]); } });
    press(patL, { tap: () => { if ((ST.edGrid | 0) !== 3) return; const g = TB.motif.get(ST.sel); TB.motif.chainOn(ST.sel, g.chainOn ? 0 : 1); TB.save(); patSig = ''; toast(g.chainOn ? 'CHAÎNE COUPÉE' : 'CHAÎNE EN LECTURE'); } });
    press(pageL, { tap: () => CTRL.fire('page:-1'), long: () => menu(pageL, 'page:-1') });
    press(pageR, { tap: () => CTRL.fire('page:+1'), long: () => menu(pageR, 'page:+1') });
    press(pageT, { tap: () => CTRL.fire('page:+1') });
    press(fx, { tap: () => CTRL.fire('fxmode'), long: () => menu(fx, 'fxmode') });
    press(tfx, { tap: () => CTRL.fire('trkfx:sel'), long: () => menu(tfx, 'trkfx:sel') });
    const sx = scope.getContext('2d'), ex = env.getContext('2d');
    const hist = new Float32Array(240); let hp = 0, sig = '', envSig = '';
    function relabel() {
      // [MATRICE] en SEQ et CHAÎNE, les molettes prennent les pages de séquence (même défilement ◀ ▶ qu'en ÉDITION)
      const gm = ST.edGrid | 0, seqK = !ST.fxMode && (gm === 1 || gm === 3);
      const SQP = [{ n: 'PISTE · PAS', k: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => '@sq:' + n) }, { n: 'NOTES DE LA RANGÉE', k: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => '@sn:' + n) }];
      const LYP = [{ n: 'COUCHE ' + ((ST.edLay | 0) + 1) + ' · T' + (ST.sel + 1), k: ['@ly:0', '@ly:1', '@ly:2'] }];
      const i = ST.sel, pgs = !ST.fxMode && gm === 4 ? LYP : seqK ? SQP : ST.fxMode === 2 ? PARAMS.trackFxPages(i) : ST.fxMode ? PARAMS.FXPAGES : PARAMS.pages(i); ST.page = Math.min(ST.page, pgs.length - 1);
      const pg = pgs[ST.page]; ST.pageN = pgs.length;
      chip.textContent = ST.fxMode === 2 ? 'FX · T' + (i + 1) + ' ' + TB.NAMES[i] : ST.fxMode ? 'EFFETS GLOBAUX' : 'T' + (i + 1) + ' ' + TB.NAMES[i];
      fx.classList.toggle('solid', GLOB()); tfx.classList.toggle('solid', ST.fxMode === 2);
      pageT.textContent = (ST.page + 1) + '/' + pgs.length + ' ' + pg.n.replace(/^EFFETS PISTE · /, '');
      knobs.forEach((c, k) => {
        const key = pg.k[k];
        if (!key) { c.setMeta(null, ''); return; }
        const id = key[0] === '@' ? key.slice(1) : GLOB() ? 'fx:' + key : 'p:' + i + ':' + key, m = CTRL.meta(id);
        c.setMeta(m ? id : null, m ? m.lbl : '');
      });
      envSig = '';
    }
    // ---- grand écran : PORTRAIT DU SON (rendu réel de la piste choisie : le coup de batterie, ou une note de synthé),
    // recalculé dès qu'un réglage bouge, avec un fondu de l'ancien au nouveau ; le son en cours de lecture passe par-dessus ;
    // le réglage qu'on vient de toucher s'affiche en grand. En EFFETS GLOBAUX : le niveau de sortie.
    const PW = 420, PD = 320;
    const P = { env: new Float32Array(PW), envT: new Float32Array(PW), det: new Float32Array(PD), detT: new Float32Array(PD), sig: '', busy: false, want: true, last: 0, dur: 0.7, ok: true, note: '', cost: 0 };
    const portraitSig = () => { const kv = TB.S.kit.v[ST.sel]; return ST.sel + '|' + kv.type + '|' + kv.algo + '|' + kv.mode + '|' + kv.filt + '|' + kv.root + '|' + JSON.stringify(kv.p); };
    function analyse(d, sr, kv) {
      let pk = 1e-6, end = d.length;
      for (let k = 0; k < d.length; k++) { const v = Math.abs(d[k]); if (v > pk) pk = v; }
      if (kv.type === 'drum') {
        // filtre et drive de la tranche (ils ne sont pas dans le rendu du coup)
        const p = kv.p, fc = 20 * Math.pow(1000, p.cutoff == null ? 1 : p.cutoff), a = 1 - Math.exp(-2 * Math.PI * Math.min(fc, sr * 0.45) / sr), ft = kv.filt | 0, dr = 1 + (p.drive || 0) * 8;
        let l1 = 0, l2 = 0; const o = new Float32Array(d.length); pk = 1e-6;
        for (let k = 0; k < d.length; k++) { l1 += (d[k] - l1) * a; l2 += (l1 - l2) * a; let y = ft === 2 ? d[k] - l2 : ft === 1 ? l1 - l2 : l2; if (dr > 1.01) y = Math.tanh(y * dr); o[k] = y; const v = Math.abs(y); if (v > pk) pk = v; }
        d = o; const th = pk * 0.001; while (end > sr * 0.12 && Math.abs(d[end - 1]) < th) end--; end = Math.min(d.length, Math.max(Math.round(sr * 0.12), end + Math.round(sr * 0.02)));
      }
      for (let c = 0; c < PW; c++) { const a = Math.floor(c * end / PW), b = Math.max(a + 1, Math.floor((c + 1) * end / PW)); let m = 0; for (let k = a; k < b && k < d.length; k++) { const v = Math.abs(d[k]); if (v > m) m = v; } P.envT[c] = m / pk; }
      const one = kv.type === 'drum' || (kv.type === 'sample' && ST.sel < 4);
      const f0 = one ? 0 : 440 * Math.pow(2, (TB.tonal.stepNote(ST.sel, 0) - 69) / 12), span = Math.max(16, f0 ? Math.min(end * 0.5, sr / f0 * 3) : Math.min(end * 0.5, sr * 0.03)), s0 = one ? 0 : Math.floor(end * 0.22);
      let dp = 1e-6; for (let k = 0; k < span; k++) dp = Math.max(dp, Math.abs(d[s0 + k] || 0));
      for (let c = 0; c < PD; c++) { const x = s0 + c * span / PD, k = Math.floor(x), f = x - k; P.detT[c] = ((d[k] || 0) * (1 - f) + (d[k + 1] || 0) * f) / dp; }
      P.dur = end / sr; P.note = f0 ? PARAMS.note(TB.tonal.stepNote(ST.sel, 0)) : '';
    }
    async function renderPortrait() {
      P.busy = true; P.want = false; P.last = performance.now(); const i = ST.sel, kv = TB.S.kit.v[i];
      const t0 = performance.now();
      try { const r = await TB.preview(i, { sr: TB.KIND[i] === 'drum' ? 12000 : 11025, sec: 0.7 }); if (i === ST.sel) { analyse(r.d, r.sr, kv); P.dirty = true; } }
      catch (e) { P.ok = false; console.warn('portrait du son indisponible', e); }
      finally { P.busy = false; P.cost = performance.now() - t0; }
    }
    // trait lumineux sans flou (le flou des canevas coûtait la moitié du temps de l'écran)
    function glow(c, w) { c.save(); c.globalAlpha = 0.22; c.lineWidth = w * 3; c.stroke(); c.restore(); c.lineWidth = w; c.stroke(); }
    function drawLevel() {
      const W = scope.width, H = scope.height, c = sx;
      const pk = TB.ctx ? Math.pow(10, TB.meter() / 20) * 1.4 : 0;
      hist[hp] = Math.min(1, Math.pow(pk, 0.6)); hp = (hp + 1) % hist.length;
      c.clearRect(0, 0, W, H);
      const mid = H / 2, n = hist.length, sxk = W / (n - 1);
      c.beginPath(); c.moveTo(0, mid);
      for (let k = 0; k < n; k++) c.lineTo(k * sxk, mid - hist[(hp + k) % n] * mid * 0.92);
      for (let k = n - 1; k >= 0; k--) c.lineTo(k * sxk, mid + hist[(hp + k) % n] * mid * 0.92);
      c.closePath(); c.fillStyle = CTRL.rgba('.20'); c.fill();
      c.strokeStyle = CTRL.amb(); c.beginPath(); for (let k = 0; k < n; k++) { const y = mid - hist[(hp + k) % n] * mid * 0.92; k ? c.lineTo(k * sxk, y) : c.moveTo(0, y); } glow(c, 3);
    }
    // calque du portrait : redessiné seulement quand il change
    const pc = document.createElement('canvas'); pc.width = scope.width; pc.height = scope.height; const px = pc.getContext('2d');
    function drawPortraitLayer() {
      const W = pc.width, H = pc.height, c = px, mid = H / 2, x0 = 8, xE = W - 8, sx = (xE - x0) / (PW - 1);
      c.clearRect(0, 0, W, H);
      c.strokeStyle = CTRL.rgba('.12'); c.lineWidth = 2; c.beginPath();
      for (let k = 1; k < 10; k++) { const x = x0 + (xE - x0) * k / 10; c.moveTo(x, 8); c.lineTo(x, H - 8); } c.moveTo(x0, mid); c.lineTo(xE, mid); c.stroke();
      c.beginPath(); c.moveTo(x0, mid);
      for (let k = 0; k < PW; k++) c.lineTo(x0 + k * sx, mid - P.env[k] * mid * 0.9);
      for (let k = PW - 1; k >= 0; k--) c.lineTo(x0 + k * sx, mid + P.env[k] * mid * 0.9);
      // planche GA-1 : l'enveloppe du son en trait ambre foncé (#C07D16), un voile très léger dessous
      c.closePath(); c.fillStyle = 'rgba(192,125,22,.12)'; c.fill();
      c.strokeStyle = 'rgba(192,125,22,.85)'; c.beginPath(); for (let k = 0; k < PW; k++) { const y = mid - P.env[k] * mid * 0.9, x = x0 + k * sx; k ? c.lineTo(x, y) : c.moveTo(x, y); } glow(c, 2.2);
      c.font = '20px "Share Tech Mono", monospace'; c.fillStyle = 'rgba(255,190,110,.75)';
      c.fillText(P.dur < 1 ? Math.round(P.dur * 1000) + ' ms' : P.dur.toFixed(2).replace('.', ',') + ' s', 12, H - 12);
      if (P.note) { c.textAlign = 'right'; c.fillText(P.note, W - 34, H - 12); c.textAlign = 'left'; }
    }
    let seenT = -1, seenSel = -1, seenRev = -1, chgT = 0, liveWas = false, ovWas = false, busyWas = false;
    function drawScope(now) {
      const W = scope.width, H = scope.height, c = sx;
      if (GLOB() || !P.ok) { drawLevel(); overlay(now); P.dirty = true; return; }
      // nouveau portrait seulement quand l'utilisateur change le son (pas pendant la lecture des automations)
      const L = ST.lastTouch, lt = L ? L.t : 0;
      if (lt !== seenT || ST.sel !== seenSel || UI.kitRev !== seenRev) {
        seenT = lt; seenRev = UI.kitRev; if (ST.sel !== seenSel) { seenSel = ST.sel; P.sig = ''; }
        const s = portraitSig(); if (s !== P.sig) { P.sig = s; P.want = true; chgT = now; }
      }
      const drum = TB.KIND[ST.sel] === 'drum', playing = !!(TB.ctx && TB.playing);
      // [stabilité] l'aperçu est rendu hors de l'écran (Worker) et rythmé selon ce qu'il coûte : à l'arrêt, il suit le geste aussi vite
      // que l'appareil le permet ; pendant la lecture, il laisse la priorité au son (au plus 1/7 d'un cœur) et la forme d'onde en direct suit le geste
      const gap = playing ? Math.max(drum ? 150 : 400, P.cost * (drum ? 4 : 6)) : Math.max(drum ? 50 : 80, P.cost * 1.5);
      if (P.want && !P.busy && (now - P.last > gap || (now - chgT > 250 && now - P.last > P.cost * 2))) renderPortrait();
      let mv = 0; for (let k = 0; k < PW; k++) { const d = P.envT[k] - P.env[k]; P.env[k] += d * 0.28; mv += Math.abs(d); } for (let k = 0; k < PD; k++) { const d = P.detT[k] - P.det[k]; P.det[k] += d * 0.28; mv += Math.abs(d); }
      const anim = mv > 0.02;
      if (anim || P.dirty) { drawPortraitLayer(); P.dirty = anim; }
      const a = TB.ctx && TB.playing ? TB.scope(ST.sel) : null; let pk = 0; if (a) for (let k = 0; k < a.length; k += 4) { const v = Math.abs(a[k]); if (v > pk) pk = v; }
      const live = !!a && pk > 0.003, ov = !!L && now - L.t < 1500, busy = P.busy;
      // rien ne bouge : on garde l'image telle quelle
      if (!anim && !live && !liveWas && !ov && !ovWas && busy === busyWas && !drawScope.force) return;
      // [stabilité] le son qui joue seul : la forme d'onde en direct est redessinée à chaque image, et seulement sa partie de l'écran (un tiers des pixels)
      drawScope.force = false; liveWas = live; ovWas = ov; busyWas = busy;
      const mid = H / 2, x2 = 8, w2 = W - 16;
      c.clearRect(0, 0, W, H); c.drawImage(pc, 0, 0);
      if (live) {
        // fenêtre : 3 périodes de la note (synthé) ou 30 ms (batterie), calée sur un passage par zéro montant → l'image tient en place
        const sr = TB.ctx.sampleRate, f0 = drum ? 0 : 440 * Math.pow(2, (TB.tonal.stepNote(ST.sel, 0) - 69) / 12);
        const span = Math.round(Math.max(sr * 0.004, Math.min(a.length * 0.5, f0 ? sr / f0 * 3 : sr * 0.03)));
        let k0 = 0; for (let k = 1; k < a.length - span; k++) if (a[k - 1] < 0 && a[k] >= 0) { k0 = k; break; }
        let pw = 0; for (let k = k0; k < k0 + span; k++) { const v = Math.abs(a[k]); if (v > pw) pw = v; }
        c.fillStyle = 'rgba(12,8,4,.5)'; c.fillRect(0, 0, W, H);
        const g = 0.9 / Math.max(0.05, pw), stp = Math.max(1, Math.ceil(span / 320));
        c.beginPath(); for (let k = 0; k <= span; k += stp) { const x = x2 + (k / span) * w2, y = mid - a[k0 + k] * g * mid * 0.82; k ? c.lineTo(x, y) : c.moveTo(x, y); }
        // planche GA-1 : la forme d'onde principale en ambre vif (#F5A623) avec son halo lumineux
        c.save(); c.strokeStyle = '#F5A623'; c.globalAlpha = 0.18; c.lineWidth = 12; c.stroke(); c.globalAlpha = 0.35; c.lineWidth = 6; c.stroke(); c.restore();
        c.strokeStyle = '#FFC45C'; c.lineWidth = 3.2; c.stroke();
        c.font = '18px "Share Tech Mono", monospace'; c.fillStyle = 'rgba(255,200,120,.8)'; c.fillText('DIRECT', 150, H - 12);
      }
      if (busy || anim) { c.fillStyle = CTRL.rgba('.85'); c.beginPath(); c.arc(W - 18, H - 18, 5, 0, 7); c.fill(); }
      overlay(now);
    }
    drawScope.force = true;
    // le réglage qu'on vient de toucher (écran, MIDI, SMC) : en grand pendant une seconde
    function overlay(now) {
      const L = ST.lastTouch; if (!L) return; const age = now - L.t; if (age > 1500) return;
      const r = CTRL.resolve(L.id); if (!r || (r.kind === 'p' && r.i !== ST.sel)) return;
      const a = age < 900 ? 1 : 1 - (age - 900) / 600, c = sx, W = scope.width;
      const lab = CTRL.label(L.id).replace(/^T\d \S+ · /, ''), val = CTRL.text(L.id);
      c.save(); c.globalAlpha = a; c.fillStyle = 'rgba(12,8,4,.78)'; c.fillRect(6, 6, Math.min(W * 0.58, 30 + (lab.length + val.length + 3) * 19), 52);
      c.font = '34px "Share Tech Mono", monospace'; c.fillStyle = '#FFC56A'; c.fillText(lab + '  ' + val, 18, 44); c.restore();
    }
    // ---- courbe de droite : elle montre ce que règle la page affichée, et se redessine dès qu'un de ces réglages bouge ----
    // ADSR (FILTRE · ENV, VOIX, MIX, principal des synthés) · enveloppes des opérateurs FM · LFO + enveloppe 2 (MODULATION)
    // DECAY de la batterie (decay, click, punch, courbure, bruit, saturation, crush) · FILTRE (MIX batterie) · RÉVERB, DELAY, COMPRESSEUR (EFFETS)
    // ADSR et opérateurs : les trois poignées se tirent au doigt (attaque, decay + sustain, relâche).
    const tw = (t) => clamp(Math.log10(Math.max(0, t) * 1000 + 1) / Math.log10(6001));
    const twInv = (a) => (Math.pow(6001, clamp(a)) - 1) / 1000;
    let view = null, handles = [];
    function curveView() {
      const i = ST.sel, kv = TB.S.kit.v[i];
      if (ST.fxMode === 2) return { v: 'ins', t: ST.page ? 'GRAIN · DRIVE · COMP' : 'EQ · FILTRE' };
      if (ST.fxMode) {
        const n = PARAMS.FXPAGES[Math.min(ST.page, PARAMS.FXPAGES.length - 1)].n;
        if (n.startsWith('MASTERING')) { const P = TB.mastering.presets[TB.S.kit.mstr.pre | 0]; return { v: 'mstr', t: 'MASTERING · ' + (P ? P.n : '') }; }
        if (n.startsWith('ENVOIS')) return { v: 'sends', t: n };
        return { v: n.startsWith('DELAY') ? 'delay' : n.startsWith('BUS') ? 'bus' : 'rev', t: n.startsWith('DELAY') ? 'DELAY' : n.startsWith('BUS') ? 'COMPRESSEUR BUS' : 'RÉVERB · COMP' };
      }
      const pg = PARAMS.pages(i)[ST.page] || { k: [] }, ks = pg.k;
      if (kv.type === 'drum') return ks.includes('cutoff') ? { v: 'dfilt', t: 'FILTRE' } : { v: 'drum', t: 'DECAY' };
      const op = ks.map((k) => /^op(\d)\./.exec(k || '')).find((m) => m);
      if (kv.type === 'fm' && op) { const n = ks[0] && /^op\d\./.test(ks[0]) ? +op[1] : 0; return { v: 'ops', n, t: n ? 'OPÉRATEUR ' + n : 'OPÉRATEURS', keys: n ? ['a', 'd', 's', 'r'].map((x) => 'op' + n + '.' + x) : null }; }
      if (ks.includes('lfoRate')) return { v: 'mod', t: 'LFO · ENV 2' };
      return { v: 'adsr', t: 'ENVELOPPE', keys: ['atk', 'dec', 'sus', 'rel'], filt: ks.includes('cut') };
    }
    function sigOf(V) {
      const kv = TB.S.kit.v[ST.sel], K = TB.S.kit;
      if (ST.fxMode === 2) return V.v + V.t + ST.sel + JSON.stringify(kv.fx || {});
      if (ST.fxMode && V.v === 'mstr') { const m = TB.mastering.state; return V.v + JSON.stringify(K.mstr) + (m ? [m.lu, m.ag, m.lr, m.gr].map((x) => Math.round(x * 2)).join(',') + m.g.map((x) => Math.round(x * 4)).join(',') : '-'); }
      if (ST.fxMode && V.v === 'sends') return V.v + K.pfxs.join('');
      if (ST.fxMode) return V.v + JSON.stringify(V.v === 'delay' ? K.bbd : V.v === 'bus' ? K.bus : [K.rev, K.mst]);
      return V.v + (V.n || '') + ST.sel + kv.algo + '|' + kv.mode + '|' + kv.filt + JSON.stringify(kv.p);
    }
    // une enveloppe ADSR → 4 points (x, y) sur 0..1
    function adsrPts(a, d, su, r, lv = 1) {
      const ta = 0.04 + tw(a) * 0.26, td = ta + 0.03 + tw(d) * 0.27, ts = 0.7, tr = Math.min(1, ts + 0.03 + tw(r) * 0.27);
      return [[0, 0], [ta, lv], [td, su * lv], [ts, su * lv], [tr, 0]];
    }
    function drawEnv() {
      const V = curveView(), s = sigOf(V) + (document.body.classList.contains('leger') ? 'L' : '');
      if (envT.textContent !== V.t) envT.textContent = V.t;
      if (s === envSig) return; envSig = s; view = V; handles = [];
      const i = ST.sel, kv = TB.S.kit.v[i], p = kv.p || {}, K = TB.S.kit;
      const W = env.width, H = env.height, c = ex, pad = 16, lt = document.body.classList.contains('leger');
      const X = (u) => pad + u * (W - 2 * pad), Y = (v) => H - pad - v * (H - 2 * pad);
      c.clearRect(0, 0, W, H);   // calque transparent posé sur le son : pas de quadrillage à lui
      const line = (pts, o = {}) => {
        if (!pts.length) return;
        c.save(); c.beginPath(); pts.forEach(([u, v], k) => (k ? c.lineTo(X(u), Y(v)) : c.moveTo(X(u), Y(v))));
        if (o.fill) { const q = pts[pts.length - 1]; c.lineTo(X(q[0]), Y(0)); c.lineTo(X(pts[0][0]), Y(0)); c.closePath(); c.fillStyle = o.fill; c.fill(); c.beginPath(); pts.forEach(([u, v], k) => (k ? c.lineTo(X(u), Y(v)) : c.moveTo(X(u), Y(v)))); }
        if (o.dash) c.setLineDash(o.dash);
        c.strokeStyle = o.col || CTRL.amb(); c.lineWidth = o.w || 3.5; c.globalAlpha = o.a == null ? 1 : o.a;
        if (!o.thin && !lt) { c.save(); c.globalAlpha = 0.22; c.lineWidth = (o.w || 3) * 3; c.stroke(); c.restore(); }
        c.stroke(); c.restore();
      };
      const fn = (f, n = 90) => { const a = []; for (let k = 0; k <= n; k++) { const u = k / n; a.push([u, clamp(f(u), -0.02, 1.05)]); } return a; };
      const knob = (pts, keys, idx) => { c.save(); c.fillStyle = CTRL.amb(); for (const k of idx) { c.beginPath(); c.arc(X(pts[k][0]), Y(pts[k][1]), 8, 0, 7); c.fill(); handles.push({ k, x: X(pts[k][0]), y: Y(pts[k][1]) }); } c.restore(); view.keys = keys; };
      const txt = (t, x, y) => { c.save(); c.font = '20px "Share Tech Mono", monospace'; c.fillStyle = 'rgba(255,190,110,.75)'; c.fillText(t, x, y); c.restore(); };
      const filterResp = (fc, res, type, o) => line(fn((u) => {
        const f = 20 * Math.pow(1000, u), r = f / Math.max(20, fc), q = 0.7 + res * 7;
        const lp = 1 / Math.sqrt(Math.pow(1 - r * r, 2) + Math.pow(r / q, 2)), hp = r * r * lp, bp = (r / q) * lp;
        const m = type === 1 ? hp : type === 2 ? bp * q * 0.7 : type === 6 ? lp * lp : lp;
        return 0.62 + Math.log10(Math.max(1e-4, m)) * 0.28;
      }, 120), o);
      switch (V.v) {
        case 'adsr': {
          if (V.filt) filterResp(p.cut || 18000, p.res || 0, p.ftype | 0, { w: 2, a: 0.45, thin: true, dash: [6, 6] });
          const pts = adsrPts(p.atk == null ? 0.005 : p.atk, p.dec == null ? 0.3 : p.dec, p.sus == null ? 1 : p.sus, p.rel == null ? 0.3 : p.rel);
          line(pts, { fill: CTRL.rgba('.2') }); knob(pts, V.keys, [1, 2, 4]);
          if (V.filt) txt('FILTRE', W - 96, 78);
          break;
        }
        case 'ops': {
          const ops = p.ops || [];
          ops.forEach((o, k) => {
            const on = !V.n || V.n === k + 1, pts = adsrPts(o.a, o.d, o.s, o.r, clamp(o.lvl == null ? 0.8 : o.lvl));
            line(pts, { w: on && V.n ? 3.5 : 2.2, a: on ? 1 : 0.28, thin: !on, fill: on && V.n ? CTRL.rgba('.2') : null });
            if (!V.n) txt(String(k + 1), X(pts[1][0]) - 5, Y(pts[1][1]) - 8);
            if (V.n === k + 1) knob(pts, V.keys, [1, 2, 4]);
          });
          break;
        }
        case 'mod': {
          const e2 = adsrPts(p.a2 == null ? 0.01 : p.a2, p.d2 == null ? 0.4 : p.d2, p.s2 || 0, p.r2 == null ? 0.3 : p.r2, Math.abs(p.envAmt || 0));
          line(e2, { w: 2.2, a: 0.55, thin: true, dash: [8, 6] });
          const rate = p.lfoRate || 5, cyc = clamp(rate * 1.2, 0.4, 28, 0), dep = p.lfoDepth || 0, fade = (p.lfoFade || 0) / 2.4, wv = p.lfoWave | 0;
          let sh = 0, last = -1;
          const wave = (dd, gf) => fn((u) => {
            const ph = u * cyc, f = ph - Math.floor(ph), k = Math.floor(ph);
            if (k !== last) { last = k; const r = Math.sin(k * 12.9898 + 4.1) * 43758.5453; sh = (r - Math.floor(r)) * 2 - 1; }
            const w = [Math.sin(2 * Math.PI * f), 1 - 4 * Math.abs(f - 0.5), 2 * f - 1, f < 0.5 ? 1 : -1, sh, Math.sin(2 * Math.PI * f) * 0.6 + sh * 0.4][wv] || 0;
            const g = gf && fade > 0 ? clamp(u / fade) : 1;
            return 0.5 + w * dd * g * 0.45;
          }, 240);
          line(wave(1, false), { w: 1.5, a: 0.22, thin: true }); last = -1;
          line(wave(dep, true), { w: 3 });
          break;
        }
        case 'drum': {
          const d = 0.06 + (p.decay || 0) * 0.9, pc = 0.45 + (p.pcurve == null ? 0.5 : p.pcurve) * 1.3, cl = p.click || 0, pu = p.punch || 0, st = p.sat || 0, cr = p.crush || 0;
          const lv = cr > 0.02 ? Math.max(3, Math.round(Math.pow(2, 7 - cr * 5.2))) : 0;
          const amp = (u) => {
            let y = u < 0.012 ? u / 0.012 : Math.pow(Math.exp(-(u - 0.012) / (d * 0.4)), pc);
            y *= 1 + pu * 0.35 * Math.exp(-u / 0.06);
            y += cl * 0.5 * Math.exp(-u / 0.008);
            if (st > 0) y = Math.tanh(y * (1 + st * 3)) / Math.tanh(1 + st * 3);
            y = y * 0.82;
            if (lv) y = Math.round(y * lv) / lv;
            return y;
          };
          if ((p.noise || 0) > 0.01) line(fn((u) => (p.noise || 0) * 0.7 * Math.exp(-u / (0.03 + (p.ndec || 0.3) * 0.5)) * (0.75 + 0.25 * Math.sin(u * 230))), { w: 2, a: 0.5, thin: true });
          if ((p.var || 0) > 0.02) for (const o of [-1, 1]) line(fn((u) => amp(u * (1 + o * p.var * 0.25))), { w: 1.5, a: 0.3, thin: true });
          line(fn(amp, 120), { fill: CTRL.rgba('.2') });
          const A = TB.ALGOS[kv.algo], pe = A && A.p ? A.p.findIndex((n) => /pitch/i.test(n)) : -1;
          if (pe >= 0) { const amt = p[pe ? 'p2' : 'p1'] || 0; line(fn((u) => 0.35 + amt * 0.6 * Math.exp(-u / 0.05)), { w: 2, a: 0.6, thin: true, dash: [6, 5] }); txt('PITCH', W - 86, 78); }
          break;
        }
        case 'dfilt': {
          const fc = 20 * Math.pow(1000, p.cutoff == null ? 1 : p.cutoff);
          filterResp(fc, 0.15, [0, 2, 1][kv.filt | 0] | 0, { fill: CTRL.rgba('.18') });
          txt(fc >= 1000 ? (fc / 1000).toFixed(1) + ' kHz' : Math.round(fc) + ' Hz', 22, 30);
          break;
        }
        case 'rev': {
          const r = K.rev, d = 0.08 + r.size * 0.85, p0 = r.pre * 0.22, g = 0.35 + r.ret * 0.6;
          line(fn((u) => (u < p0 ? 0 : g * Math.exp(-(u - p0) / (d * 0.4)) * (1 - r.damp * 0.3 * Math.min(1, (u - p0) * 3)))), { fill: CTRL.rgba('.2') });
          const m = K.mst, th = -m.thr * 40, ra = 1 + m.amt * 11;
          c.save(); c.strokeStyle = CTRL.rgba('.35'); c.lineWidth = 1.5; c.strokeRect(W - 132, 12, 118, 118); c.restore();
          const ix = (u) => W - 132 + u * 118, iy = (v) => 130 - v * 118;
          c.save(); c.beginPath(); for (let k = 0; k <= 40; k++) { const db = -48 + k * 1.2, o = db < th ? db : th + (db - th) / ra, u = k / 40, v = clamp((o + 48) / 48); k ? c.lineTo(ix(u), iy(v)) : c.moveTo(ix(u), iy(v)); }
          c.strokeStyle = CTRL.amb(); c.lineWidth = 2.5; c.stroke(); c.restore();
          break;
        }
        case 'mstr': {
          // haut : correction d'EQ du mastering (4 bandes, ±12 dB) ; bas : sonie visée et mesurée, gain auto, compression, limiteur ; à droite : sonie de sortie
          const m = TB.mastering.state, M = TB.S.kit.mstr, P = TB.mastering.params(), on = M.on && m;
          const g = on ? m.g : [0, 0, 0, 0], R0 = W - 40, top = 18, bot = H * 0.5, Xf = (f) => pad + Math.log(f / 20) / Math.log(1000) * (R0 - pad), Yd = (d) => (top + bot) / 2 - d / 12 * (bot - top) / 2;
          const resp = (f) => { const r1 = f / 100, r4 = f / 8000, b2 = Math.log2(f / 300), b3 = Math.log2(f / 2500);
            return g[0] / (1 + r1 * r1) + g[3] * (r4 * r4) / (1 + r4 * r4) + g[1] * Math.exp(-b2 * b2 / 0.9) + g[2] * Math.exp(-b3 * b3 / 1.1); };
          c.save(); c.strokeStyle = CTRL.rgba('.35'); c.setLineDash([6, 6]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(pad, Yd(0)); c.lineTo(R0, Yd(0)); c.stroke(); c.restore();
          c.save(); c.beginPath(); for (let k = 0; k <= 100; k++) { const f = 20 * Math.pow(1000, k / 100), x = Xf(f), y = Yd(resp(f)); k ? c.lineTo(x, y) : c.moveTo(x, y); }
          c.strokeStyle = CTRL.amb(); c.lineWidth = 3.5; c.globalAlpha = on ? 1 : 0.35; c.stroke(); c.restore();
          [['100', 100], ['300', 300], ['2,5k', 2500], ['8k', 8000]].forEach(([t, f]) => txt(t, Xf(f) - 14, bot + 26));
          if (!M.on) { txt('MASTERING ARRÊTÉ', pad, bot + 80); txt('V1 = MARCHE', pad, bot + 112); break; }
          const f1 = (x) => (x > 0 ? '+' : '') + x.toFixed(1);
          txt('VISÉ ' + P.lu.toFixed(1) + ' LUFS', pad, bot + 70);
          txt('MIX  ' + (m ? m.lu.toFixed(1) : '—') + '  GAIN ' + (m ? f1(m.ag) : '—'), pad, bot + 102);
          txt('COMP ' + (m ? '-' + m.gr.toFixed(1) : '—') + '  LIM ' + (m ? '-' + m.lr.toFixed(1) : '—'), pad, bot + 134);
          if (m) { const v = clamp((m.out + 30) / 30); c.save(); c.fillStyle = CTRL.rgba('.2'); c.fillRect(W - 28, top, 14, H - 2 * top); c.fillStyle = CTRL.amb(); c.fillRect(W - 28, top + (H - 2 * top) * (1 - v), 14, (H - 2 * top) * v); c.restore(); }
          break;
        }
        case 'sends': {
          // pistes envoyées aux effets de jeu (pleines) ou directes (vides)
          const n = 9, bw = (W - 2 * pad) / n;
          for (let k = 0; k < n; k++) {
            const on = !!TB.S.kit.pfxs[k], x = pad + k * bw + 6, w = bw - 12, y = 34, h = H - 80;
            c.save(); c.strokeStyle = CTRL.amb(); c.lineWidth = 2.5; c.globalAlpha = on ? 1 : 0.4; c.strokeRect(x, y, w, h);
            if (on) { c.fillStyle = CTRL.rgba('.3'); c.fillRect(x, y, w, h); }
            c.restore(); txt(k < 8 ? String(k + 1) : 'R', x + w / 2 - 6, H - 18);
          }
          break;
        }
        case 'delay': {
          const b = K.bbd, sp = 0.06 + b.time * 0.3, fb = b.fb * 0.9;
          let a = 0.35 + b.ret * 0.6;
          c.save(); c.lineCap = 'round';
          c.strokeStyle = CTRL.amb(); c.lineWidth = 6; c.globalAlpha = 0.95; c.beginPath(); c.moveTo(X(0.02), Y(0)); c.lineTo(X(0.02), Y(0.95)); c.stroke();
          for (let k = 1, u = 0.02 + sp; u < 1 && a > 0.01; k++, u += sp * (1 + Math.sin(k * 1.7) * b.mdepth * 0.08)) {
            c.globalAlpha = 0.85; c.lineWidth = 5; c.strokeStyle = `rgba(255,${Math.round(140 + b.tone * 60)},61,1)`;
            c.beginPath(); c.moveTo(X(u), Y(0)); c.lineTo(X(u), Y(a)); c.stroke(); a *= fb * (0.75 + b.tone * 0.25);
          }
          c.restore();
          break;
        }
        case 'ins': {
          const F = Object.assign({}, TB.FXDEF, kv.fx || {});
          if (ST.page === 0) {
            const fm = 200 * Math.pow(25, F.mf), fl = F.flt, fc = fl < 0 ? 20000 * Math.pow(60 / 20000, -fl) : 20 * Math.pow(400, fl), q = 0.7 + F.res * 11;
            const db = (f) => { const r1 = f / 150, r3 = f / 5000, lm = Math.log2(f / fm); let g = F.lo * 18 / (1 + r1 * r1) + F.hi * 18 * (r3 * r3) / (1 + r3 * r3) + F.mid * 18 * Math.exp(-lm * lm / 0.5);
              if (Math.abs(fl) > 0.01) { const r = f / fc, lp = 1 / Math.sqrt(Math.pow(1 - r * r, 2) + Math.pow(r / q, 2)); g += 20 * Math.log10(Math.max(1e-4, fl < 0 ? lp : r * r * lp)); } return g; };
            line([[0, 0.5], [1, 0.5]], { w: 1.5, a: 0.35, thin: true, dash: [6, 6] });
            line(fn((u) => clamp(0.5 + db(20 * Math.pow(1000, u)) / 48, 0, 1), 140), { fill: CTRL.rgba('.18') });
            if (Math.abs(F.lfd) > 0.01 && Math.abs(fl) > 0.01) txt('LFO', W - 70, 78);
          } else {
            const g = Math.pow(10, F.drv * 36 / 20), q = F.bits > 0.01 ? Math.pow(2, Math.round(23 - 21 * F.bits) / 4) : 0;
            line([[0, 0], [1, 1]], { w: 1.5, a: 0.35, thin: true, dash: [6, 6] });
            line(fn((u) => { let y = u * 2 - 1; if (q) y = Math.round(y * q) / q; if (F.drv > 0.01) y = Math.tanh(y * g) / Math.tanh(g); return clamp((y + 1) / 2); }, 160), { fill: CTRL.rgba('.14') });
            if (F.cmp > 0.01) txt('COMP ' + Math.round(F.cmp * 100) + ' %', 16, 30);
            if (F.sr > 0.01) txt(PARAMS.fmt(PARAMS.INS['fx.sr'], F.sr), 16, H - 18);
          }
          break;
        }
        case 'bus': {
          const B = K.bus, th = -B.thr * 36, ra = 1 + B.amt * 7;
          line(fn((u) => { const db = -48 + u * 48, o = db < th ? db : th + (db - th) / ra; return clamp((o + 48) / 48); }), { fill: CTRL.rgba('.14') });
          line([[0, 0], [1, 1]], { w: 1.5, a: 0.35, thin: true, dash: [6, 6] });
          break;
        }
      }
    }
    // poignées de l'enveloppe : glisser au doigt
    {
      let g = null;
      const pt = (e) => { const r = env.getBoundingClientRect(); return { x: (e.clientX - r.left) * env.width / r.width, y: (e.clientY - r.top) * env.height / r.height }; };
      env.style.touchAction = 'none';
      env.addEventListener('pointerdown', (e) => {
        if (!view || !view.keys || !handles.length) return;
        const q = pt(e); let best = null, bd = 60;
        for (const hd of handles) { const d = Math.hypot(hd.x - q.x, hd.y - q.y); if (d < bd) { bd = d; best = hd; } }
        if (!best) return; e.preventDefault(); e.stopPropagation();
        try { env.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
        g = { id: e.pointerId, k: best.k, keys: view.keys.slice() };
      });
      env.addEventListener('pointermove', (e) => {
        if (!g || e.pointerId !== g.id) return;
        const q = pt(e), pad = 16, u = clamp((q.x - pad) / (env.width - 2 * pad)), v = clamp((env.height - pad - q.y) / (env.height - 2 * pad));
        const i = ST.sel, kv = TB.S.kit.v[i], ids = g.keys.map((k) => 'p:' + i + ':' + k);
        const get = (k) => { const m = /^op(\d)\.(\w)$/.exec(k); return m ? kv.p.ops[+m[1] - 1][m[2]] : kv.p[k]; };
        const lvl = (() => { const m = /^op(\d)\./.exec(g.keys[0]); return m ? clamp(kv.p.ops[+m[1] - 1].lvl || 0.8) : 1; })();
        const setv = (n, val) => { const m = CTRL.meta(ids[n]); if (m) CTRL.set01(ids[n], PARAMS.to01(m, val), 'ui'); };
        const ta = 0.04 + tw(get(g.keys[0])) * 0.26;
        if (g.k === 1) setv(0, Math.max(0.001, twInv((u - 0.04) / 0.26)));
        else if (g.k === 2) { setv(1, Math.max(0.01, twInv((u - ta - 0.03) / 0.27))); setv(2, clamp(v / Math.max(0.05, lvl))); }
        else if (g.k === 4) setv(3, Math.max(0.01, twInv((u - 0.73) / 0.27)));
      });
      const up = (e) => { if (g && e.pointerId === g.id) { g = null; CTRL.gestureEnd(); } };
      env.addEventListener('pointerup', up); env.addEventListener('pointercancel', up);
    }
    // ---- grille 8×8 : les 64 pas de la piste choisie (rangée 1 = pas 1–8 … rangée 8 = pas 57–64) ----
    // toucher : allumer / éteindre (au-delà de la longueur, la piste s'allonge) · glisser : peindre · appui long : accent
    const pgx = pat.getContext('2d'); let patSig = '';
    // pas allumés en couleurs vives, une teinte par rangée (comme les pads RVB d'un contrôleur) : ils ressortent sur l'ambre de l'écran
    const ROWC = ['#FF4040', '#FF8A1E', '#FFD21C', '#46E04A', '#1FD6EA', '#3D7DFF', '#A55CFF', '#FF4FB8'];
    pat._tip = () => 'MOTIF DE LA PISTE : 64 pas, 8 rangées de 8\nToucher : allumer / éteindre · glisser : peindre plusieurs pas · appui long : accent';
    function setStep(i, k, on, audition) {
      if (LY()) { TB.couches.step(i, LY(), k, on); if (on && audition && !TB.playing) CTRL.audition(i); CTRL.emit('pattern', i); CTRL.commitSoon(300); patSig = ''; return; }
      const T = TB.S.pat.t[i], st = T.s[k];
      if (on && k >= T.len) { T.len = Math.min(64, Math.ceil((k + 1) / 8) * 8); TB.seq.resync(i); toast('LONGUEUR T' + (i + 1) + ' → ' + T.len + ' PAS'); }
      st.on = on ? 1 : 0; if (!on) st.acc = 0;
      if (typeof NET !== 'undefined' && NET.remote) NET.send('pas:' + i + ':' + k, !!on);   // [TÉLÉCOMMANDE] le pas part vers l'autre iPad
      ST.stepLast = k; if (on && audition && !TB.playing) MODES.auditionStep(i, k);
      CTRL.emit('pattern', i); CTRL.commitSoon(300);
    }
    function stepAcc(i, k) {
      if (LY()) { const st = SS(i)[k]; TB.couches.step(i, LY(), k, 1, !st.acc); toast('COUCHE ' + (LY() + 1) + ' · PAS ' + (k + 1) + (st.acc ? ' · ACCENT' : ' · SANS ACCENT')); patSig = ''; CTRL.commitSoon(300); return; }
      const T = TB.S.pat.t[i]; if (k >= T.len) return; const st = T.s[k];
      if (!st.on) { st.on = 1; st.acc = 1; } else st.acc = st.acc ? 0 : 1;
      if (typeof NET !== 'undefined' && NET.remote) NET.send('pasacc:' + i + ':' + k, !!st.acc);
      toast('PAS ' + (k + 1) + (st.acc ? ' · ACCENT' : ' · SANS ACCENT')); CTRL.emit('pattern', i); CTRL.commitSoon(300);
    }
    {
      let g = null;
      const cellAt = (e) => { const r = pat.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; return x < 0 || y < 0 || x >= 1 || y >= 1 ? -1 : Math.floor(y * 8) * 8 + Math.floor(x * 8); };
      pat.style.touchAction = 'none';
      pat.addEventListener('pointerdown', (e) => {
        if (e.button > 0 || g) return; const k = cellAt(e); if (k < 0) return; e.preventDefault();
        try { pat.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
        const i = ST.sel, gm = ST.edGrid | 0;
        if (gm) { // SEQ / MÉMOIRE / CHAÎNE : toucher et appui long, pas de peinture
          g = { id: e.pointerId, i, k, gm, moved: true, long: false, done: new Set([k]) };
          g.t = setTimeout(() => { if (g) { g.long = true; gridLong(g.i, g.k, g.gm); } }, 480); return; }
        g = { id: e.pointerId, i, k, val: SS(i)[k].on ? 0 : 1, moved: false, long: false, done: new Set([k]) };
        g.t = setTimeout(() => { if (g && !g.moved) { g.long = true; stepAcc(g.i, g.k); } }, 480);
      });
      pat.addEventListener('pointermove', (e) => {
        if (!g || e.pointerId !== g.id || g.long || g.gm) return; const k = cellAt(e); if (k < 0 || g.done.has(k)) return;
        if (!g.moved) { g.moved = true; clearTimeout(g.t); setStep(g.i, g.k, g.val); }
        g.done.add(k); setStep(g.i, k, g.val);
      });
      const end = (e) => {
        if (!g || e.pointerId !== g.id) return; clearTimeout(g.t);
        if (g.gm && !g.long && e.type === 'pointerup') gridTap(g.i, g.k, g.gm);
        else if (!g.gm && !g.moved && !g.long && e.type === 'pointerup') setStep(g.i, g.k, g.val, true);
        g = null;
      };
      pat.addEventListener('pointerup', end); pat.addEventListener('pointercancel', end);
      pat.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    // ---- modes de la matrice ----
    // SEQ : toucher = choisir le pas (molettes page PISTE · PAS, ou NOTES de sa rangée) ; appui long = l'allumer / l'éteindre
    // MÉMOIRE : toucher = rappeler la mémoire (motif + son) ; appui long = enregistrer ici
    // CHAÎNE : rangées 1–2 = les 16 cases de la chaîne (toucher = y mettre la mémoire choisie, appui long = vider) ;
    //          rangées 3–8 = mémoires 1–48 (toucher = la choisir) ; toucher l'étiquette en haut = chaîne en lecture / coupée
    let pick = 0;
    // COUCHES : rangée = piste, colonne = couche (1 = BASE) · toucher = ON / OFF (selon LANCEMENT) · appui long = éditer cette couche en MOTIF
    function drawLay() {
      const c = pgx, W = pat.width, gap = 6, cs = (W - gap * 7) / 8, bl = Math.floor(performance.now() / 250) % 2;
      let s = 'L' + bl + ST.sel + LY() + TB.couches.filling; const A = TB.couches.all();
      for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) { const L = A[r][q]; s += (L.want ? 1 : 0) + '' + (L.at ? 1 : 0) + (q && TB.couches.has(r, q) ? 1 : 0) + L.w; }
      if (s === patSig) return; patSig = s;
      const lt = 'COUCHES'; if (patL.textContent !== lt) patL.textContent = lt;
      c.clearRect(0, 0, W, W); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 ' + Math.round(cs * 0.2) + 'px ' + getComputedStyle(document.body).getPropertyValue('--lcd');
      for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) {
        const L = A[r][q], x = q * (cs + gap), y = r * (cs + gap), has = q === 0 || TB.couches.has(r, q), on = L.at ? !!bl : !!L.want;
        c.fillStyle = has ? (on ? ROWC[r] : CTRL.rgba('.22')) : CTRL.rgba('.06'); c.fillRect(x, y, cs, cs);
        c.fillStyle = on && has ? '#140c05' : CTRL.amb(); c.fillText(q ? (has ? TB.couches.W[L.w] : '') : 'BASE', x + cs / 2, y + cs / 2);
        const sel = r === ST.sel && q === LY(); c.lineWidth = sel ? 4 : 2; c.strokeStyle = sel ? '#7FD8FF' : CTRL.rgba('.3'); c.strokeRect(x + c.lineWidth / 2, y + c.lineWidth / 2, cs - c.lineWidth, cs - c.lineWidth);
      }
    }
    function gridTap(i, k, gm) {
      if (gm === 4) { const r = k >> 3, q = k & 7, on = TB.couches.toggle(r, q); ST.sel = r; ST.edLay = q; TB.save(); patSig = ''; toast('T' + (r + 1) + ' · ' + (q ? 'COUCHE ' + (q + 1) : 'BASE') + (on ? ' ON' : ' OFF') + (TB.playing ? ' · ' + TB.dj.LAUNCH[TB.dj.launch] : '')); return; }
      if (gm === 1) { ST.stepLast = k; ST.stepRow = k >> 3; const st = TB.S.pat.t[i].s[k]; if (st.on && !TB.playing) MODES.auditionStep(i, k); patSig = ''; CTRL.emit('pattern', i); return; }
      if (gm === 2) { if (TB.motif.load(i, k)) { TB.save(); UI.kitRev++; CTRL.emit('pattern', i); toast('T' + (i + 1) + ' ← MÉMOIRE ' + (k + 1) + ' (MOTIF + SON)'); } else toast('MÉMOIRE ' + (k + 1) + ' VIDE · APPUI LONG = ENREGISTRER ICI'); patSig = ''; return; }
      if (k >= 16) { pick = k - 16; toast('MÉMOIRE ' + (pick + 1) + ' CHOISIE · TOUCHEZ UNE CASE DE LA CHAÎNE'); patSig = ''; return; }
      const c = TB.motif.get(i).chain; c[k] = pick + 1; TB.motif.chain(i, c); TB.save(); patSig = '';
    }
    function gridLong(i, k, gm) {
      if (gm === 4) { ST.sel = k >> 3; ST.edLay = k & 7; ST.edGrid = 0; patT.textContent = GM[0]; patSig = ''; CTRL.saveSoon(); toast(ST.edLay ? 'ÉDITION DE LA COUCHE ' + (ST.edLay + 1) + ' DE T' + (ST.sel + 1) + ' · REVENIR À LA BASE : APPUI LONG SUR BASE (COUCHES)' : 'ÉDITION DE LA BASE DE T' + (ST.sel + 1)); return; }
      if (gm === 1) { setStep(i, k, !TB.S.pat.t[i].s[k].on); patSig = ''; return; }
      if (gm === 2) { TB.motif.store(i, k); TB.save(); toast('MÉMOIRE ' + (k + 1) + ' ← T' + (i + 1) + ' (MOTIF + SON)'); patSig = ''; return; }
      if (k < 16) { const c = TB.motif.get(i).chain; c[k] = 0; TB.motif.chain(i, c); TB.save(); patSig = ''; }
    }
    function drawGridAlt(gm) {
      const i = ST.sel, G = TB.motif.get(i), c = pgx, W = pat.width, gap = 6, cs = (W - gap * 7) / 8;
      const s = gm + '|' + i + '|' + G.slot + '|' + G.chainOn + '|' + G.pos + '|' + pick + '|' + G.chain.join() + '|' + G.slots.map((x) => (x ? 1 : 0)).join('');
      if (s === patSig) return; patSig = s;
      const lt = gm === 2 ? 'MÉM. ' + ((G.slot | 0) + 1) : G.chainOn ? 'CHAÎNE ON' : 'CHAÎNE OFF'; if (patL.textContent !== lt) patL.textContent = lt;
      c.clearRect(0, 0, W, W); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 ' + Math.round(cs * 0.36) + 'px ' + getComputedStyle(document.body).getPropertyValue('--lcd');
      for (let k = 0; k < 64; k++) {
        const x = (k % 8) * (cs + gap), y = (k >> 3) * (cs + gap);
        let fill = CTRL.rgba('.08'), txt = '', col = CTRL.amb(), hot = false;
        if (gm === 2) { if (G.slots[k]) { fill = ROWC[k >> 3]; txt = String(k + 1); col = '#140c05'; } hot = (G.slot | 0) === k; }
        else if (k < 16) { const v = G.chain[k]; if (v) { fill = ROWC[(v - 1) >> 3]; txt = String(v); col = '#140c05'; } else fill = CTRL.rgba('.16'); hot = G.chainOn && G.pos === k; }
        else { const j = k - 16; if (G.slots[j]) { fill = CTRL.rgba('.35'); txt = String(j + 1); } hot = pick === j; }
        c.fillStyle = fill; c.fillRect(x, y, cs, cs);
        if (txt) { c.fillStyle = col; c.fillText(txt, x + cs / 2, y + cs / 2 + 1); }
        c.lineWidth = hot ? 4 : 2; c.strokeStyle = hot ? '#FFF2D6' : CTRL.rgba('.3'); c.strokeRect(x + c.lineWidth / 2, y + c.lineWidth / 2, cs - c.lineWidth, cs - c.lineWidth);
      }
    }
    // redessinée seulement quand un pas, la longueur ou la tête de lecture change
    function drawPat() {
      const gm = ST.edGrid | 0; if (gm === 2 || gm === 3) { drawGridAlt(gm); return; } if (gm === 4) { drawLay(); return; }
      const SX = SS(ST.sel);
      const i = ST.sel, T = TB.S.pat.t[i], len = T.len, pos = TB.playing ? ST.pos[i] : -1;
      let s = gm + '|' + (gm ? ST.stepLast : '') + '|' + i + '|' + len + '|' + pos + '|' + LY() + '|'; for (let k = 0; k < 64; k++) { const st = SX[k]; s += st.on ? (st.acc ? 'A' : 'o') : '.'; }
      if (s === patSig) return; patSig = s;
      const lt = LY() ? 'COUCHE ' + (LY() + 1) : len + ' PAS'; if (patL.textContent !== lt) patL.textContent = lt;
      const c = pgx, W = pat.width, gap = 6, cs = (W - gap * 7) / 8;
      c.clearRect(0, 0, W, W);
      for (let k = 0; k < 64; k++) {
        const x = (k % 8) * (cs + gap), y = (k >> 3) * (cs + gap), st = SX[k], inL = k < len, here = k === pos;
        if (inL) { c.fillStyle = (k % 4 === 0) ? CTRL.rgba('.16') : CTRL.rgba('.09'); c.fillRect(x, y, cs, cs); }
        if (st.on) {
          // pas allumé : couleur de sa rangée, avec un halo ; accent : cœur blanc ; hors longueur : couleur éteinte
          const col = ROWC[k >> 3];
          if (inL) { c.globalAlpha = 0.35; c.fillStyle = col; c.fillRect(x - 5, y - 5, cs + 10, cs + 10); c.globalAlpha = 1; }
          c.globalAlpha = inL ? 1 : 0.3; c.fillStyle = here ? '#FFFFFF' : col; c.fillRect(x, y, cs, cs); c.globalAlpha = 1;
          if (inL && st.acc && !here) { c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(x + cs * 0.28, y + cs * 0.28, cs * 0.44, cs * 0.44); }
        }
        const selk = gm === 1 && k === ST.stepLast;
        c.lineWidth = here || selk ? 4 : 2; c.strokeStyle = selk ? '#7FD8FF' : here ? '#FFF2D6' : inL ? CTRL.rgba('.38') : CTRL.rgba('.12');
        c.strokeRect(x + c.lineWidth / 2, y + c.lineWidth / 2, cs - c.lineWidth, cs - c.lineWidth);
      }
    }
    let fr = 0;
    E = {
      el,
      frame() {
        const kv = TB.S.kit.v[ST.sel];
        const s = [ST.sel, ST.page, ST.fxMode, kv.type, kv.algo, kv.p && kv.p.mode, kv.p && kv.p.lang, UI.kitRev, ST.edGrid | 0, ST.edLay | 0, ST.projet].join('|');
        fx.classList.toggle('solid', GLOB()); tfx.classList.toggle('solid', ST.fxMode === 2);
        if (s !== sig) { sig = s; relabel(); }
        // en MODE 4 PISTES, molettes et pad XY sont tous deux à l'écran
        const br = ST.smc === 'branche', kxy = !!ST.knobXY && !p4on, kd = kxy ? 'none' : '', xd = ST.knobXY || p4on ? '' : 'none';
        knobs.forEach((c) => { c.setVpot(br); c.sync(); if (c.style.display !== kd) c.style.display = kd; });
        if (kaoss.style.display !== xd) { kaoss.style.display = xd; grid.classList.toggle('xy', kxy); xyB.classList.toggle('solid', !!ST.knobXY); }
        if (ST.knobXY || p4on) drawXY(performance.now());
        if (p4on) p4frame(performance.now());
        fr++; if (!document.body.classList.contains('leger') || fr % 2) drawScope(performance.now());
        drawEnv(); drawPat();
        { const kv2 = TB.S.kit.v[ST.sel], G = TB.motif.get(ST.sel), sl = TB.bank.slot, pd = TB.bank.pending;
          const t = String(kv2.preset || kv2.style || TB.NAMES[ST.sel]).toUpperCase() + (ST.edLay ? ' · COUCHE ' + (ST.edLay + 1) : '') + ' · ' + Math.round(TB.S.bpm * 10) / 10 + ' BPM · PATTERN ' + (sl >= 0 ? sl + 1 : '–') + (pd >= 0 ? ' → ' + (pd + 1) : '') + ' · MÉM. ' + ((G.slot | 0) + 1) + (G.chainOn ? ' · CHAÎNE ' + (G.pos + 1) : '') + ' · SONG ' + TB.bank.list.filter((x) => x).length + '/16';
          const tt = 'PROJET ' + (ST.projet || 'SANS NOM') + ' · ' + t; if (info.textContent !== tt) info.textContent = tt; }
      }
    };
    return el;
  }

  // ---------- choix des sons (styles, caractères, presets) ----------
  function sounds(anchor, i) {
    const kv = TB.S.kit.v[i], st = TB.styles(i);
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'SONS · T' + (i + 1) + ' ' + TB.NAMES[i]), h('div', { class: 'pop-v' }, CTRL.presetName(i)));
      // moteur de la piste (modules compris) et banques d'échantillons (ui-sons.js)
      const reopen = () => setTimeout(() => sounds(anchor, i), 30);
      SONS.engineRow(p, i, reopen); SONS.bankUI(p, i, reopen);
      if (st.styles.length) p.append(h('div', { class: 'pop-s' }, 'STYLE'), seg([{ n: 'TOUS', v: '' }].concat(st.styles.map((x) => ({ n: x.n.toUpperCase(), v: x.id }))), ST.styles[i] || '', (v) => { ST.styles[i] = v; CTRL.saveSoon(); }));
      if (st.caracteres) {
        p.append(h('div', { class: 'pop-s' }, 'CARACTÈRE'));
        p.append(seg([{ n: 'LIBRE', v: '' }].concat(st.caracteres.map((x) => ({ n: x.n.toUpperCase(), v: x.id }))), ST.chars[i] || '', (v) => { ST.chars[i] = v; CTRL.saveSoon(); }));
      }
      const list = TB.preset.list(kv.type);
      if (list.length) {
        p.append(h('div', { class: 'pop-s' }, 'PRESETS'));
        p.append(seg(list.map((n) => ({ n, v: n })), kv.preset || '', (n) => { if (kv.type === 'voix') TB.preset.voix(i, n); else if (kv.type === 'animal') TB.preset.animal(i, n); else TB.preset.module(i, n); CTRL.audition(i); UI.kitRev++; }));
      }
      if (kv.type === 'voix' || kv.type === 'tts') {
        const inp = h('input', { class: 'txt', type: 'text', value: kv.p.text || '', placeholder: kv.type === 'tts' ? 'texte dit par la voix (PHRASE = TEXTE LIBRE)' : 'texte chanté (langue ES / EN / JA, paroles = TEXTE)', maxlength: 120 });
        inp.addEventListener('change', () => { TB.setParam(i, 'text', inp.value); TB.commit(); TB.save(); });
        p.append(h('div', { class: 'pop-s' }, 'TEXTE'), inp);
      }
      const row = h('div', { class: 'pop-row' });
      // [PISTE] enregistrer d'un coup le son ET le motif de cette piste (rappelés ensemble depuis MÉMOIRE › SONS)
      p.append(h('div', { class: 'pop-row' }, pbtn('ENREGISTRER SON + MOTIF', () => { const nm = MEM.freeName ? MEM.freeName(i) : 'T' + (i + 1); MEM.saveSound(i, nm, true); toast('SON + MOTIF ENREGISTRÉS : ' + nm); })));
      row.append(pbtn('SON DANS LE STYLE', () => { CTRL.fire('rstyle:' + i); UI.kitRev++; }), pbtn('SON ALÉATOIRE', () => { CTRL.fire('rfull:' + i); UI.kitRev++; }),
        pbtn('◀ PRESET', () => { CTRL.fire('preset:' + i + ':-1'); UI.kitRev++; }), pbtn('PRESET ▶', () => { CTRL.fire('preset:' + i + ':+1'); UI.kitRev++; }));
      p.append(row);
    });
  }

  // ---------- tranches ----------
  // touches de tranche à l'écran : exactement les boutons du SMC dans la page en cours (pages.js) ; appui long = MIDI learn de la cible
  const ROWEL = { SEL: 0, M: 1, S: 2, R: 3 };
  function chanKey(b, row, i) {
    let B = null;
    const idOf = () => { const R = PAGES.rowDef(null, row); return R && R.id ? R.id(i) : null; };
    // une touche qui a un menu (page MORPHING) agit au relâché, pour que l'appui long ouvre le menu sans déclencher l'action
    press(b, {
      down: () => { B = PAGES.rowDef(null, row); if (B && B.down && !B.tap) B.down(i); CTRL.emit('state', 'btn'); },
      up: () => { if (B && B.up) B.up(i); B = null; },
      tap: () => { const R = PAGES.rowDef(null, row); if (R && R.tap) { R.tap(i); CTRL.emit('state', 'btn'); } },
      long: () => { const R = PAGES.rowDef(null, row); if (R && R.menu) { R.menu(b, i); return; } const id = idOf(); if (id) menu(b, id); },
      id: idOf,
      tip: () => { const R = PAGES.rowDef(null, row); return R ? (row === 'SEL' ? '■' : row) + ' (bouton ' + (row === 'SEL' ? 'carré' : row) + ' de la tranche ' + (i + 1) + ' du SMC) · ' + R.t + ' · page ' + PAGES.name(PAGES.cur()) + (R.id ? '\nAppui long : APPRENDRE MIDI' : '') : null; }
    });
  }
  function keyView(k, row, i, pg) {
    const R = PAGES.rowDef(pg, row); k.setOn(!!(R && R.on && R.on(i))); const t = R ? String(R.l(i)) : '';
    k.setLabel(t); k.classList.toggle('sm', t.length > 5); k.classList.toggle('xs', t.length > 8);
  }
  // nom de la piste, en tête de l'écran de la tranche (le point s'allume à chaque coup) ; toucher = choisir la piste
  function oname(i) {
    const dot = h('i', { class: 'odot', style: '--c:' + COL[i] }), nm = h('span', { class: 'onm' }, 'T' + (i + 1) + ' ' + TB.NAMES[i]);
    const el = h('div', { class: 'oname' }, dot, nm); el._dot = dot;
    // le nom suit le moteur de la piste (TB.NAMES change avec TB.setType, une ambiance ou un son rappelé)
    el._sync = () => { const t = 'T' + (i + 1) + ' ' + TB.NAMES[i]; if (nm.textContent !== t) nm.textContent = t; };
    return el;
  }
  function stripEcran(i) {
    const on = oname(i);
    // fader rendu en 3D : platine peinte (fente traversante), lumière de la fente (couleur de la piste, suit le niveau), chapeau alu
    const led = h('div', { class: 'fled' }), spill = h('div', { class: 'fspill' });
    const fimg = img('3d/fader-platine.webp', '', 'fplate'), cap = img('3d/fader-chapeau.webp', '', 'fcap'), gh = h('div', { class: 'fghost' });
    const fz = h('div', { class: 'fzone', role: 'slider', 'aria-label': 'Niveau T' + (i + 1), style: '--led:' + COL[i] }, led, fimg, spill, gh, cap);
    const fid = () => PAGES.faderId(PAGES.cur(), i), knid = () => PAGES.stripKnob(null, i);
    drag(fz, fid, { range: 142, axis: 'y' });
    const kE = key(58, 44, 'k_edit', 'k_edit_on', 'EDIT'), kM = key(58, 44, 'k_mute', 'k_mute_on', 'MUTE'), kS = key(58, 44, 'k_solo', 'k_solo_on', 'SOLO'), kR = key(58, 44, 'k_rec', 'k_rec_on', 'FX');
    chanKey(kE, 'SEL', i); chanKey(kM, 'M', i); chanKey(kS, 'S', i); chanKey(kR, 'R', i);
    const spark = h('canvas', { width: 116, height: 28, class: 'spark' }), lv = h('span', { class: 'otx' });
    const oled = h('div', { class: 'oled small2', role: 'button', 'aria-label': 'Choisir T' + (i + 1) }, on, h('div', { class: 'orow' }, spark, lv), h('div', { class: 'pix' }));
    press(oled, { tap: () => CTRL.fire('sel:' + i), long: () => menu(oled, 'sel:' + i) });
    const rot = h('div', { class: 'rotor' }, h('i')), kn = h('div', { class: 'k62', role: 'slider', 'aria-label': 'Filtre T' + (i + 1) }, img('knob.png', '', ''), rot);
    drag(kn, knid, { range: 170 });
    const kv = h('span', { class: 'kv' }), kl = h('span', { class: 'kl' }, 'FILTRE');
    const el = h('div', { class: 'strip ecran' }, oled, fz, h('div', { class: 'k4' }, kE, kM, kS, kR), h('div', { class: 'kfil' }, kn, h('div', {}, kl, kv)));
    let last = '', sel = null, sp = new Float32Array(29), sk = 0, fr = i;
    const sx = spark.getContext('2d');
    return {
      el, i,
      frame(now) {
        on._dot.classList.toggle('hit', now - ST.flash[i] < 110); on._sync();
        const isSel = ST.sel === i; if (isSel !== sel) { sel = isSel; el.classList.toggle('sel', isSel); }
        const pg = PAGES.cur();
        keyView(kE, 'SEL', i, pg); keyView(kM, 'M', i, pg); keyView(kS, 'S', i, pg); keyView(kR, 'R', i, pg);
        el.classList.toggle('soloed-out', CTRL.anySolo() && !ST.solo[i]); el.classList.toggle('dort', !TB.pistes.ok(i));
        const f = fid(), kid = knid(), mo = f.startsWith('morph'), x = CTRL.get01(f), c = CTRL.get01(kid), g = MIDI.ghost(f), kt = CTRL.text(kid), s = f + x.toFixed(4) + kid + c.toFixed(4) + g + kt;
        if (s !== last) {
          // course du chapeau : centre de y 22 (haut) à y 164 (bas) ; l'image du chapeau fait 80 × 60, chapeau au centre
          last = s; cap.style.top = (22 + (1 - x) * 142 - 30).toFixed(1) + 'px';
          gh.style.display = g == null ? 'none' : 'block'; if (g != null) gh.style.top = (22 + (1 - g) * 142).toFixed(1) + 'px';
          lv.textContent = mo ? 'MORPH ' + CTRL.text('morph:' + i) : Math.round(x * 100) + ' %';
          rot.style.transform = 'rotate(' + (-135 + 270 * c).toFixed(1) + 'deg)'; kv.textContent = kt; kl.textContent = PAGES.stripKnobLabel(pg);
        }
        if (++fr % 4 === 0) {
          sp[sk] = TB.ctx ? clamp((TB.level(i) + 54) / 48) : 0; fz.style.setProperty('--ledk', sp[sk].toFixed(2)); sk = (sk + 1) % sp.length;
          sx.clearRect(0, 0, 116, 28); sx.strokeStyle = '#DDF6FF'; sx.lineWidth = 2.4; sx.beginPath();
          for (let k = 0; k < sp.length; k++) { const y = 25 - sp[(sk + k) % sp.length] * 22; k ? sx.lineTo(k * 4, y) : sx.moveTo(0, y); } sx.stroke();
        }
      }
    };
  }
  // MACRO : une molette qui règle d'un coup un ou plusieurs réglages de la piste (chacun entre un minimum et un maximum).
  // Appui long : APPRENDRE MIDI (affecter un bouton du contrôleur) et ASSIGNER (choisir ce qu'elle règle).
  function macroKnob(i, k) {
    const id = 'mac:' + i + ':' + k, rot = h('div', { class: 'rotor' }, h('i')), kn = h('div', { class: 'k62 mk', role: 'slider', 'aria-label': 'Macro ' + (k + 1) + ' T' + (i + 1) }, img('knob.png', '', ''), rot);
    const lab = h('span', { class: 'mkl' }), val = h('span', { class: 'mkv' });
    drag(kn, () => id, { range: 150, menu: { more: (p) => MACRO.editor(p, i, k) } });
    const el = h('div', { class: 'mac' }, kn, lab, val); let last = '';
    return { el, frame() { const x = CTRL.get01(id), n = MACRO.name(i, k), s = x.toFixed(3) + n; if (s === last) return; last = s; rot.style.transform = 'rotate(' + (-135 + 270 * x).toFixed(1) + 'deg)'; lab.textContent = n; val.textContent = Math.round(x * 100) + ' %'; } };
  }
  function pad(label) {
    const off = img('pad_off.png', ''), warm = img('pad_warm.png', '', 'pw'), red = img('pad_red.png', '', 'pr');
    const el = h('button', { class: 'pad', 'aria-label': label }, off, warm, red, h('span', {}, label));
    el._st = ''; el.set = (s) => { if (s === el._st) return; el._st = s; el.classList.toggle('warm', s === 'warm'); el.classList.toggle('red', s === 'red'); };
    return el;
  }
  function stripBranche(i) {
    const on = oname(i);
    // voyants des 4 boutons de la tranche du SMC (M orange, S bleu, R rouge, ■ blanc), dans la page en cours
    const lamps = ['M', 'S', 'R', 'SEL'].map((r) => h('i', { class: 'olamp l' + r }));
    const l1 = h('div', { class: 'otx' }), l2 = h('div', { class: 'otx' }), l3 = h('div', { class: 'otx pre' });
    const oled = h('div', { class: 'oled big', role: 'button', 'aria-label': 'Choisir T' + (i + 1) }, on, h('div', { class: 'olamps' }, ...lamps), l1, l2, l3, h('div', { class: 'pix' }));
    press(oled, { tap: () => CTRL.fire('sel:' + i), long: () => menu(oled, 'sel:' + i) });
    const pJ = pad('JOUER'), pS = pad('STYLE'), pA = pad('ALÉA'), pM = pad('MOTIF');
    const hitT = [0, 0, 0, 0];
    let held = false;
    press(pJ, { down: () => { held = true; CTRL.fire('trig:' + i); }, up: () => { held = false; CTRL.fire('trig:' + i, false); }, long: () => menu(pJ, 'trig:' + i) });
    press(pS, { tap: () => { hitT[1] = performance.now(); CTRL.fire('rstyle:' + i); UI.kitRev++; }, long: () => sounds(pS, i) });
    press(pA, { tap: () => { hitT[2] = performance.now(); CTRL.fire('rfull:' + i); UI.kitRev++; }, long: () => menu(pA, 'rfull:' + i) });
    press(pM, { tap: () => { hitT[3] = performance.now(); CTRL.fire('rpat:' + i); }, long: () => menu(pM, 'rpat:' + i) });
    const tray = h('div', { class: 'tray' }, img('tray_paper.png', 'display:block;width:122px;height:120px'), pJ, pS, pA, pM);
    const macs = [0, 1, 2, 3].map((k) => macroKnob(i, k));
    const cB = key(58, 44, 'cap_blue', null, '◀', { cls: 'cap', icon: true, aria: 'Preset précédent' }), cT = key(58, 44, 'cap_teal', null, '▶', { cls: 'cap', icon: true, aria: 'Preset suivant' });
    press(cB, { tap: () => { CTRL.fire('preset:' + i + ':-1'); UI.kitRev++; }, long: () => menu(cB, 'preset:' + i + ':-1') });
    press(cT, { tap: () => { CTRL.fire('preset:' + i + ':+1'); UI.kitRev++; }, long: () => menu(cT, 'preset:' + i + ':+1') });
    const el = h('div', { class: 'strip branche' }, oled, tray,
      h('div', { class: 'pres' }, h('span', { class: 'kl' }, 'PRESET'), h('div', { class: 'k2' }, cB, cT)),
      h('div', { class: 'macs' }, ...macs.map((m) => m.el)));
    let last = '';
    return {
      el, i,
      frame(now) {
        on._dot.classList.toggle('hit', now - ST.flash[i] < 110); on._sync();
        for (const m of macs) m.frame();
        el.classList.toggle('sel', ST.sel === i);
        el.classList.toggle('soloed-out', CTRL.anySolo() && !ST.solo[i]);
        pJ.set(ST.arm[i] ? 'red' : held || now - ST.flash[i] < 130 ? 'warm' : '');
        pS.set(now - hitT[1] < 260 ? 'warm' : ''); pA.set(now - hitT[2] < 260 ? 'warm' : ''); pM.set(now - hitT[3] < 260 ? 'warm' : '');
        const pg = PAGES.cur(); lamps.forEach((el2, k) => { const R = PAGES.rowDef(pg, ['M', 'S', 'R', 'SEL'][k]); el2.classList.toggle('on', !!(R && R.on && R.on(i))); });
        const fid = PAGES.faderId(pg, i), kid = PAGES.stripKnob(pg, i), x = CTRL.get01(fid), g = MIDI.ghost(fid), pn = CTRL.presetName(i), kl = PAGES.stripKnobLabel(pg);
        const s = fid + x.toFixed(3) + g + kid + CTRL.text(kid) + pn + ST.userMute[i] + ST.solo[i];
        if (s !== last) {
          last = s;
          l1.textContent = (fid.startsWith('morph') ? 'MORPH ' + CTRL.text(fid) : 'NIV ' + Math.round(x * 100) + ' %') + (g != null ? ' ◂' + Math.round(g * 100) : '') + (ST.userMute[i] ? ' MUTE' : ST.solo[i] ? ' SOLO' : '');
          const sk = { FILTRE: 'FILT', 'ENVOI FX': 'ENV', NIVEAU: 'NIV', PANO: 'PANO' }[kl] || (kid.startsWith('mac:') ? MACRO.name(i, +kid.split(':')[2]).slice(0, 6) : kl.slice(0, 6));
          l2.textContent = sk + ' ' + CTRL.text(kid);
          l3.textContent = pn.length > 17 ? pn.slice(0, 16) + '…' : pn;
        }
      }
    };
  }

  // pistes masquées (RÉGLAGES › PAGES DU SMC › PISTES AFFICHÉES) : on les retire de la grille, leurs boutons restent dans l'état
  // [MODE 4 PISTES] seulement les 4 pistes de la banque (1–4 ou 5–8) ; [4 PISTES] quand des pistes ne tournent pas, seulement celles qui tournent
  let hideSig = '';
  function applyHide() {
    const p4 = typeof QUATRE !== 'undefined' && QUATRE.actif(), b = ST.p4b | 0, A = TB.pistes.actives, act = A.some((x) => !x);
    const H = act && (!p4 || A.filter(Boolean).length <= 4) ? A.map((x) => !x) : p4 ? S.map((_, i) => Math.floor(i / 4) !== b) : (ST.hideT || []), vis = S.filter((s, i) => !H[i]);
    const sig = (p4 ? 'p4' + b : '') + (act ? 'a' : '') + H.map((x) => (x ? 1 : 0)).join('') + S.length;
    if (sig === hideSig) return; hideSig = sig;
    S.forEach((s, i) => { s.el.style.display = H[i] ? 'none' : ''; s.el.classList.remove('nb'); });
    if (vis.length) vis[0].el.classList.add('nb');
    const cols = S[0] && S[0].el.parentNode; if (cols) cols.style.gridTemplateColumns = 'repeat(' + Math.max(1, vis.length) + ', minmax(0, 1fr))';
  }

  function build() {
    const edit = buildEdit();
    const title = h('span', { class: 'sec-t' });
    const cols = h('div', { class: 'cols' });
    const el = h('section', { class: 'scr pistes' }, edit, h('div', { class: 'bottom' }, cols));
    let mode = null;
    function rebuild() {
      mode = ST.smc; cols.textContent = ''; S.length = 0; hideSig = '';
      for (let i = 0; i < 8; i++) { const s = mode === 'branche' ? stripBranche(i) : stripEcran(i); S.push(s); cols.append(s.el); }
      title.textContent = mode === 'branche' ? 'EXTENSION DU SMC BRANCHÉ · LES FADERS ET LES V-POTS SONT SUR LE BOÎTIER (V1–V8 = MOLETTES DE L’ÉCRAN)' : 'TRANCHES · LE SMC À L’ÉCRAN';
      el.classList.toggle('mode-branche', mode === 'branche');
    }
    rebuild();
    return {
      el,
      frame(now) {
        if (mode !== ST.smc) rebuild();
        const pj = edit._proj, pw = 'PROJET · ' + (ST.projet || 'SANS NOM'); if (pj && pj.textContent !== pw) pj.textContent = pw;
        edit.classList.toggle('grille-grande', ST.grille === 'grande'); edit.classList.toggle('sans-onde', ST.onde === 'non');
        const pg = PAGES.cur(); el.classList.toggle('pg-edit', pg === 'edit'); el.classList.toggle('pg-morph', pg === 'morph'); el.classList.toggle('pg-mix', pg === 'mix');
        E.frame(now); for (const s of S) s.frame(now);
        applyHide();
      },
      enter() { }
    };
  }
  return { build, sounds, p4: (on) => { if (E && E.el && E.el._p4) E.el._p4(on); hideSig = ''; } };
})();
