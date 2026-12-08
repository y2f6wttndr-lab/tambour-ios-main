/* TAMBOUR·5 — interface : écran SÉQUENCEUR (8 pistes × 64 pas en 4 pages de 16, touches carrées sur papier perforé rétroéclairé)
 * Pas carrés de 52 px (cible de 56 × 72 px au doigt), groupés par 4. Chaque ligne bascule entre NOTES et COURBES (∿) :
 * les courbes sont les mouvements de réglages enregistrés (REC à la volée ou piste armée), modifiables au doigt.
 * Gestes sur les pas : tap = allumer/éteindre · glisser le long de la rangée = peindre · glisser vers le haut = accent, vers le bas = sans accent
 *                      appui long = réglages du pas (accent, ratchet, proba, condition, note, durée, verrous)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const SEQ = (() => {
  'use strict';
  const { h, img, key, press, drag, menu, pop, pbtn, seg, toast, clamp, COL } = UI;
  const NPG = 16, NPAGES = 4, PITCH = 56, GROUP = 241, X0 = 0, SZ = 52;
  const cx = (c) => X0 + Math.floor(c / 4) * GROUP + (c % 4) * PITCH + PITCH / 2;
  const PROBS = ['100 %', '90 %', '50 %', '25 %', '10 %'], ODDS = ['1:1', '1:2', '1:3', '1:4', '3:4', '7:8', '1:8'];
  const DIVL = ['1/16', '1/8', '1/4', '1/12', '3/32'], MULL = ['×1', '×2', '×3', '×4', '×8'], MODEL = ['→', '←', '↔', '?'];
  const GAL = ['GRV A', 'GRV B', 'GRV C', 'GRV ALÉA'];
  const R = [];
  const save = () => { TB.commit(); TB.save(); };

  function colAt(el, e) {
    const L = UI.local(el), x = (e.clientX - el.getBoundingClientRect().left) / UI.scale - X0;
    const g = clamp(Math.floor(x / GROUP), 0, NPG / 4 - 1), j = clamp(Math.floor((x - g * GROUP) / PITCH), 0, 3);
    return g * 4 + j + (L ? 0 : 0);
  }
  function stepText(st) {
    const t = [];
    if (st.odds) t.push(ODDS[st.odds]); else if (st.pr) t.push(PROBS[st.pr].replace(' ', ''));
    if (st.rat > 1) t.push('×' + st.rat);
    if (st.nt) t.push((st.nt > 0 ? '+' : '') + st.nt);
    if (st.lk && Object.keys(st.lk).length) t.push('L');
    return t.slice(0, 2).join(' ');
  }

  // ---------- une ligne : vue NOTES (pas carrés) ou vue COURBES (automation de la piste) ----------
  const RES = AUTO.RES, AH = 72, AP = 7;
  const colLeft = (c) => X0 + Math.floor(c / 4) * GROUP + (c % 4) * PITCH;
  function subAt(el, e) {   // point de courbe (0..255) sous le doigt, à la page affichée
    const x = (e.clientX - el.getBoundingClientRect().left) / UI.scale - X0;
    const g = clamp(Math.floor(x / GROUP), 0, NPG / 4 - 1), r = x - g * GROUP, j = clamp(Math.floor(r / PITCH), 0, 3);
    const f = clamp((r - j * PITCH) / PITCH, 0, 0.999);
    return (ST.seqPage * NPG + g * 4 + j) * RES + Math.floor(f * RES);
  }
  const valAt = (el, e) => clamp(1 - ((e.clientY - el.getBoundingClientRect().top) / UI.scale - AP) / (AH - 2 * AP));
  function curLane(i) { const L = AUTO.list(i); if (!L.length) return null; if (!L.includes(ST.auLane[i])) ST.auLane[i] = L[0]; return ST.auLane[i]; }

  function row(i) {
    const bon = img('bulb_on.png', '', 'bulb-on'), bulb = h('div', { class: 'bulb' }, img('bulb_off.png', ''), bon);
    const pl = h('div', { class: 'pl' }, 'T' + (i + 1) + ' ' + TB.NAMES[i]);
    const info = h('span', { class: 'rinfo' });
    const gear = key(38, 34, 'k_small', 'k_small_on', '⚙', { icon: true, aria: 'Réglages de la piste ' + (i + 1) });
    const auK = key(46, 34, 'k_small', 'k_small_on', '∿', { cls: 'auk', aria: 'Vue des courbes de la piste ' + (i + 1) });
    const left = h('div', { class: 'rleft' }, h('div', { class: 'shead' }, bulb, h('div', { class: 'snm' }, pl, h('div', { class: 'cbar', style: 'background:' + COL[i] }))), h('div', { class: 'rinf' }, info, gear, auK));
    press(left.firstChild, { tap: () => { CTRL.fire('sel:' + i); CTRL.audition(i); }, long: () => menu(left.firstChild, 'sel:' + i) });
    press(gear, { tap: () => (ST.auView[i] ? lanePop(gear, i) : trackPop(gear, i)) });
    press(info, { tap: () => { if (!ST.auView[i]) { trackPop(info, i); return; } const L = AUTO.list(i); if (L.length > 1) ST.auLane[i] = L[(L.indexOf(curLane(i)) + 1) % L.length]; else lanePop(info, i); } });
    // ∿ : la liste des automations enregistrées sur la piste ; en choisir une affiche sa courbe sur la ligne (∿ à nouveau = retour aux notes)
    press(auK, { tap: () => { if (ST.auView[i]) { ST.auView[i] = 0; CTRL.saveSoon(); } else autoList(auK, i); } });
    const steps = h('div', { class: 'steps' });
    const cells = [];
    for (let c = 0; c < NPG; c++) {
      const im = img('sq_off.png', `left:${cx(c) - SZ / 2}px`, 'sb'), tx = h('span', { class: 'stx', style: `left:${cx(c) - 27}px` });
      steps.append(im, tx); cells.push({ im, tx, k: '', t: '' });
    }
    // calque des courbes
    const cv = h('canvas', { class: 'aucv', width: 948 * 2, height: AH * 2 }), cx2 = cv.getContext('2d');
    const ph = h('div', { class: 'auph' }), hint = h('div', { class: 'auhint' }, ''), vtx = h('div', { class: 'auval' }, '');
    const layer = h('div', { class: 'aulayer' }, cv, ph, hint, vtx);
    steps.append(layer);
    const el = h('div', { class: 'srow' }, left, steps);

    // gestes sur les pas (vue NOTES) et dessin (vue COURBES)
    let g = null, lt = 0;
    steps.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; e.preventDefault();
      try { steps.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      if (ST.auView[i]) {
        const id = curLane(i);
        if (!id) { lanePop(steps, i); return; }
        const k = subAt(steps, e), v = valAt(steps, e), T = TB.S.pat.t[i];
        if (k >= T.len * RES) { toast('AU-DELÀ DE LA LONGUEUR (' + T.len + ' PAS)'); return; }
        g = { pid: e.pointerId, au: true, id, k, v };
        AUTO.setRange(i, id, k, k, ST.auTool ? -1 : v, v); return;
      }
      const c = colAt(steps, e), k = ST.seqPage * NPG + c, T = TB.S.pat.t[i];
      g = { pid: e.pointerId, c0: c, k0: k, x0: e.clientX, y0: e.clientY, mode: null, last: c, val: !T.s[k].on, T };
      clearTimeout(lt);
      lt = setTimeout(() => { if (g && !g.mode) { g.mode = 'long'; stepPop(cells[c].im, i, k); } }, 460);
    });
    steps.addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.pid) return;
      if (g.au) {
        const T = TB.S.pat.t[i], k = Math.min(subAt(steps, e), T.len * RES - 1), v = valAt(steps, e);
        if (k === g.k && !ST.auTool) { AUTO.setRange(i, g.id, k, k, v, v); g.v = v; return; }
        AUTO.setRange(i, g.id, g.k, k, ST.auTool ? -1 : g.v, v); g.k = k; g.v = v; return;
      }
      const dx = (e.clientX - g.x0) / UI.scale, dy = (e.clientY - g.y0) / UI.scale;
      if (!g.mode) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.4) { g.mode = 'acc'; clearTimeout(lt); }
        else if (Math.abs(dx) > 14) { g.mode = 'paint'; clearTimeout(lt); paint(g, g.c0); }
      }
      if (g.mode === 'paint') { const c = colAt(steps, e); if (c !== g.last) { const a = Math.min(c, g.last), b = Math.max(c, g.last); for (let q = a; q <= b; q++) paint(g, q); g.last = c; } }
      if (g.mode === 'acc') g.dy = dy;
    });
    function paint(G, c) { const k = ST.seqPage * NPG + c; if (k >= G.T.len) return; const st = G.T.s[k]; st.on = G.val ? 1 : 0; if (!G.val) st.acc = 0; }
    const end = (e, cancel) => {
      if (!g || e.pointerId !== g.pid) return; clearTimeout(lt);
      const G = g; g = null;
      if (G.au) { save(); return; }
      if (cancel) return;
      const T = G.T, st = T.s[G.k0];
      if (G.mode === 'long') return;
      if (G.k0 >= T.len && G.mode !== 'paint') { toast('AU-DELÀ DE LA LONGUEUR (' + T.len + ' PAS) · ⚙ POUR L’ALLONGER'); return; }
      if (!G.mode) { st.on = st.on ? 0 : 1; if (!st.on) st.acc = 0; else if (!TB.playing) CTRL.audition(i); }
      else if (G.mode === 'acc') { if (G.dy < 0) { st.on = 1; st.acc = 1; } else st.acc = 0; }
      save();
    };
    steps.addEventListener('pointerup', (e) => end(e, false));
    steps.addEventListener('pointercancel', (e) => end(e, true));
    steps.addEventListener('contextmenu', (e) => e.preventDefault());

    function drawCurves(id) {
      const W = cv.width, H = cv.height, c = cx2, T = TB.S.pat.t[i], base = ST.seqPage * NPG, sx = 2, lt2 = document.body.classList.contains('leger');
      const Y = (v) => (AP + (1 - v) * (AH - 2 * AP)) * sx;
      c.clearRect(0, 0, W, H);
      // fond : verre fumé, grille des pas
      for (let q = 0; q < NPG / 4; q++) {
        const x0 = colLeft(q * 4) * sx, w = 4 * PITCH * sx;
        c.fillStyle = 'rgba(16,11,7,.86)'; c.fillRect(x0, 0, w, H);
        c.strokeStyle = CTRL.rgba('.13'); c.lineWidth = 1;
        c.beginPath(); for (let j = 1; j < 4; j++) { c.moveTo(x0 + j * PITCH * sx + .5, 0); c.lineTo(x0 + j * PITCH * sx + .5, H); }
        for (const v of [0.25, 0.5, 0.75]) { c.moveTo(x0, Y(v) + .5); c.lineTo(x0 + w, Y(v) + .5); } c.stroke();
        for (let j = 0; j < 4; j++) if (base + q * 4 + j >= T.len) { c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x0 + j * PITCH * sx, 0, PITCH * sx, H); }
      }
      const L = AUTO.list(i), A = AUTO.lanes(i);
      const path = (arr, k0) => {
        const pts = [];
        for (let c2 = 0; c2 < NPG; c2++) {
          const k = base + c2; if (k >= T.len) break;
          for (let s2 = 0; s2 < RES; s2++) { const v = arr[k * RES + s2]; pts.push(v >= 0 ? [(colLeft(c2) + (s2 + 0.5) * PITCH / RES) * sx, Y(v), v] : null); }
        }
        return pts;
      };
      const stroke = (pts, o) => {
        c.save(); c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = o.col; c.lineWidth = o.w; c.globalAlpha = o.a;
        let open = false; c.beginPath();
        for (const p of pts) { if (!p) { open = false; continue; } if (!open) { c.moveTo(p[0], p[1]); open = true; } else c.lineTo(p[0], p[1]); }
        if (o.glow && !lt2) { c.save(); c.globalAlpha = 0.22; c.lineWidth = o.w * 3; c.stroke(); c.restore(); }
        c.stroke(); c.restore();
      };
      for (const o of L) if (o !== id) stroke(path(A[o]), { col: '#F2C27A', w: 2, a: 0.28 });
      if (id) {
        const pts = path(A[id]);
        // remplissage sous la courbe
        c.save(); c.fillStyle = CTRL.rgba('.16');
        let run = [];
        const flush = () => { if (run.length > 1) { c.beginPath(); c.moveTo(run[0][0], H); for (const p of run) c.lineTo(p[0], p[1]); c.lineTo(run[run.length - 1][0], H); c.closePath(); c.fill(); } run = []; };
        for (const p of pts) { if (p) run.push(p); else flush(); } flush(); c.restore();
        stroke(pts, { col: CTRL.amb(), w: 4, a: 1, glow: true });
        // points isolés (une seule valeur)
        c.fillStyle = CTRL.amb(); pts.forEach((p, n) => { if (p && !pts[n - 1] && !pts[n + 1]) { c.beginPath(); c.arc(p[0], p[1], 4, 0, 7); c.fill(); } });
      }
    }

    let lastInfo = '', auSig = '';
    return {
      el, i,
      frame(now) {
        bon.style.opacity = now - ST.flash[i] < 110 ? 1 : 0;
        el.classList.toggle('sel', ST.sel === i);
        el.classList.toggle('muted', !!TB.S.pat.t[i].mute);
        el.classList.toggle('pas', ST.layer === 'pas' && ST.sel === i);
        const T = TB.S.pat.t[i], pos = ST.pos[i], base = ST.seqPage * NPG, av = !!ST.auView[i], n = AUTO.count(i);
        el.classList.toggle('auv', av);
        auK.setOn(av); auK.setLabel(n ? '∿' + n : '∿'); auK.classList.toggle('has', n > 0);
        if (av) {
          const id = curLane(i);
          const inf = id ? AUTO.label(id) : 'AUCUNE COURBE';
          if (inf !== lastInfo) { lastInfo = inf; info.textContent = inf; }
          gear.setLabel('≡');
          const sig = [AUTO.ver, ST.seqPage, id, n, T.len, document.body.classList.contains('leger')].join('|');
          if (sig !== auSig) { auSig = sig; drawCurves(id); }
          hint.textContent = n ? '' : (ST.rec || ST.recHold || ST.arm[i] ? 'PENDANT LA LECTURE, TOURNEZ UN BOUTON DE T' + (i + 1) + ' : LA COURBE S’ENREGISTRE' : 'TENEZ ∿● (OU ⏸ DU SMC) ET TOURNEZ UN BOUTON · OU ≡ POUR DESSINER UNE COURBE');
          const p = TB.playing && TB.ctx ? AUTO.posNow(i, TB.ctx.currentTime - (TB.ctx.outputLatency || 0)) : null;
          if (p != null && Math.floor(p / NPG) === ST.seqPage) {
            const c = Math.floor(p) - base, x = colLeft(c) + (p - Math.floor(p)) * PITCH;
            ph.style.transform = 'translateX(' + x.toFixed(1) + 'px)'; ph.style.opacity = 1;
          } else ph.style.opacity = 0;
          const vt = id ? CTRL.text(id) : '';
          if (vtx.textContent !== vt) vtx.textContent = vt;
          vtx.classList.toggle('rec', !!(id && AUTO.held(id) && AUTO.isRecording()));
          return;
        }
        gear.setLabel('⚙');
        const inf = T.len + ' PAS\n' + DIVL[T.div] + (T.mul ? ' ' + MULL[T.mul] : '') + ' ' + MODEL[T.mode];
        if (inf !== lastInfo) { lastInfo = inf; info.textContent = inf; }
        for (let c = 0; c < NPG; c++) {
          const k = base + c, st = T.s[k], C = cells[c], inLen = k < T.len, ph2 = k === pos;
          C.im.classList.toggle('last', ST.layer === 'pas' && ST.sel === i && k === ST.stepLast);
          const name = !inLen ? 'off' : st.on ? (st.acc || ph2 ? 'acc' : 'on') : ph2 ? 'dim' : 'off';
          const ky = name + (inLen ? '' : 'x') + (ph2 ? 'p' : '');
          if (ky !== C.k) { C.k = ky; C.im.src = UI.src('sq_' + name + '.png'); C.im.dataset.s = name; C.im.classList.toggle('out', !inLen); C.im.classList.toggle('ph', ph2 && st.on); }
          const t = inLen && st.on ? stepText(st) : '';
          if (t !== C.t) { C.t = t; C.tx.textContent = t; }
        }
      }
    };
  }

  // ---------- bulle : liste des automations enregistrées sur une ligne ----------
  function mini(i, id) {
    const cv = h('canvas', { class: 'aul-c', width: 240, height: 52 }), c = cv.getContext('2d'), a = AUTO.lanes(i)[id], T = TB.S.pat.t[i], L = Math.max(1, T.len) * RES;
    c.strokeStyle = CTRL.rgba('.25'); c.strokeRect(0.5, 0.5, 239, 51);
    c.strokeStyle = CTRL.amb(); c.lineWidth = 3; c.beginPath(); let open = false;
    for (let k = 0; k < L; k++) { const v = a[k], x = 4 + k * 232 / Math.max(1, L - 1); if (!(v >= 0)) { open = false; continue; } const y = 47 - v * 42; if (!open) { c.moveTo(x, y); open = true; } else c.lineTo(x, y); }
    c.stroke(); return cv;
  }
  function autoList(anchor, i) {
    const L = AUTO.list(i);
    if (!L.length) { lanePop(anchor, i); return; }
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'T' + (i + 1) + ' ' + TB.NAMES[i] + ' · AUTOMATIONS ENREGISTRÉES (' + L.length + ')'),
        h('div', { class: 'pop-v' }, 'Touchez une automation pour voir sa courbe sur la ligne et la modifier au doigt.'));
      const list = h('div', { class: 'aulist' });
      for (const id of L) {
        const b = h('button', { class: 'aul' + (id === curLane(i) ? ' on' : '') }, mini(i, id), h('span', { class: 'aul-n' }, AUTO.label(id)), h('span', { class: 'aul-p' }, Math.round(AUTO.filled(i, id) * 100) + ' % DE LA BOUCLE'));
        press(b, { tap: () => { ST.auLane[i] = id; ST.auView[i] = 1; CTRL.saveSoon(); UI.closePop(); } });
        list.append(b);
      }
      p.append(list, h('div', { class: 'pop-row' }, pbtn('AJOUTER / OUTILS…', () => lanePop(anchor, i))));
    });
  }

  // ---------- bulle : courbes d'une ligne ----------
  function lanePop(anchor, i) {
    pop(anchor, (p) => {
      p.classList.add('wide');
      const draw = () => {
        p.textContent = '';
        const L = AUTO.list(i), id = curLane(i);
        p.append(h('div', { class: 'pop-t' }, 'T' + (i + 1) + ' ' + TB.NAMES[i] + ' · COURBES (' + L.length + ')'));
        if (L.length) {
          p.append(h('div', { class: 'pop-s' }, 'COURBE AFFICHÉE'), seg(L.map((x) => ({ n: AUTO.label(x), v: x })), id, (v) => { ST.auLane[i] = v; draw(); }));
          p.append(h('div', { class: 'pop-s' }, 'OUTIL AU DOIGT'), seg(['DESSIN', 'GOMME'], ST.auTool ? 1 : 0, (v) => { ST.auTool = v; }));
          p.append(h('div', { class: 'pop-row' },
            pbtn('LISSER', () => { AUTO.smooth(i, id); save(); }),
            pbtn('EFFACER LE TRACÉ', () => { AUTO.clearLane(i, id); save(); }),
            pbtn('SUPPRIMER LA COURBE', () => { AUTO.remove(i, id); save(); draw(); }, 'warn')));
        } else p.append(h('div', { class: 'pop-v' }, 'Aucune automation sur cette ligne. Pour en enregistrer : dans 8 PISTES, tenez ∿● (ou ⏸ sur le SMC) et tournez des boutons, coupez une piste, lancez un effet… Tout ce que vous touchez devient une courbe, rejouée dès que vous relâchez. ● (armé) enregistre aussi, jusqu’à ce qu’on le réappuie.'));
        // ajouter une courbe à dessiner : réglages de la piste, page par page
        p.append(h('div', { class: 'pop-s' }, 'AJOUTER UNE COURBE À DESSINER'));
        const pages = PARAMS.pages(i), wrap = h('div', { class: 'addl' }), seen = new Set();
        for (const pg of pages) {
          const ks = pg.k.filter((k) => k && !seen.has(k) && AUTO.automatable('p:' + i + ':' + k) && !L.includes('p:' + i + ':' + k));
          ks.forEach((k) => seen.add(k));
          if (!ks.length) continue;
          wrap.append(h('div', { class: 'addl-r' }, h('span', { class: 'addl-n' }, pg.n), ...ks.map((k) => pbtn(PARAMS.meta(i, k).lbl, () => { ST.auLane[i] = AUTO.add(i, 'p:' + i + ':' + k); ST.auView[i] = 1; save(); draw(); }))));
        }
        p.append(wrap);
      };
      draw();
    });
  }

  // ---------- bulle : réglages de piste ----------
  function trackPop(anchor, i) {
    const T = TB.S.pat.t[i];
    const resync = () => { TB.seq.resync(i); save(); };
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'PISTE T' + (i + 1) + ' ' + TB.NAMES[i]));
      const lenV = h('span', { class: 'pop-big' }, String(T.len));
      const setLen = (n) => { T.len = clamp(Math.round(n), 1, 64); lenV.textContent = T.len; resync(); };
      p.append(h('div', { class: 'pop-s' }, 'LONGUEUR'), h('div', { class: 'pop-row' }, pbtn('−', () => setLen(T.len - 1)), lenV, pbtn('+', () => setLen(T.len + 1)),
        seg([4, 8, 12, 16, 24, 32, 48, 64].map((n) => ({ n: String(n), v: n })), T.len, setLen)));
      p.append(h('div', { class: 'pop-s' }, 'DIVISION (DURÉE D’UN PAS)'), seg(DIVL, T.div, (v) => { T.div = v; resync(); }));
      p.append(h('div', { class: 'pop-s' }, 'MULTIPLICATION (VITESSE)'), seg(MULL, T.mul, (v) => { T.mul = v; resync(); }));
      p.append(h('div', { class: 'pop-s' }, 'SENS DE LECTURE'), seg(['AVANT →', 'ARRIÈRE ←', 'PING-PONG ↔', 'HASARD ?'], T.mode, (v) => { T.mode = v; save(); }));
      p.append(h('div', { class: 'pop-s' }, 'GROOVE GÉNÉRAL SUR CETTE PISTE'), seg(['NON', 'OUI'], T.grv ? 1 : 0, (v) => { T.grv = v; save(); }));
      const rot = (d) => { const L = T.len, a = T.s.slice(0, L); T.s.splice(0, L, ...a.map((_, k) => a[(k - d + L) % L])); save(); };
      p.append(h('div', { class: 'pop-row' },
        pbtn('◀ DÉCALER', () => rot(-1)), pbtn('DÉCALER ▶', () => rot(1)),
        pbtn('GÉNÉRER', () => CTRL.fire('rpat:' + i)),
        pbtn('EFFACER', () => { T.s = Array.from({ length: 64 }, TB.seq.newStep); save(); }),
        pbtn(ST.userMute[i] ? 'RÉACTIVER' : 'SOURDINE', () => { CTRL.fire('mute:' + i); UI.closePop(); })));
    });
  }
  // ---------- bulle : réglages d'un pas ----------
  function stepPop(anchor, i, k) {
    const T = TB.S.pat.t[i], st = T.s[k], kv = TB.S.kit.v[i], syn = kv.type !== 'drum';
    const ch = () => { save(); };
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'T' + (i + 1) + ' ' + TB.NAMES[i] + ' · PAS ' + (k + 1) + (k >= T.len ? ' (HORS LONGUEUR)' : '')));
      p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'ACTIF'), seg(['NON', 'OUI'], st.on ? 1 : 0, (v) => { st.on = v; ch(); }),
        h('span', { class: 'pop-s' }, 'ACCENT'), seg(['NON', 'OUI'], st.acc ? 1 : 0, (v) => { st.acc = v; if (v) st.on = 1; ch(); })));
      p.append(h('div', { class: 'pop-s' }, 'RATCHET (RÉPÉTITIONS DANS LE PAS)'), seg(['1', '2', '3', '4'], st.rat - 1, (v) => { st.rat = v + 1; ch(); }));
      p.append(h('div', { class: 'pop-s' }, 'PROBABILITÉ'), seg(PROBS, st.pr, (v) => { st.pr = v; ch(); }));
      p.append(h('div', { class: 'pop-s' }, 'CONDITION (JOUE N FOIS SUR M PASSAGES)'), seg(ODDS, st.odds, (v) => { st.odds = v; ch(); }));
      const nv = h('span', { class: 'pop-big' }, (st.nt > 0 ? '+' : '') + st.nt);
      const setN = (n) => {
        st.nt = clamp(n, -24, 24); nv.textContent = (st.nt > 0 ? '+' : '') + st.nt; ch();
        if (TB.ctx) { if (syn) { const n2 = TB.tonal.stepNote(i, st.nt); TB.noteOn(i, n2, 0.8); setTimeout(() => TB.noteOff(i, n2), 300); } else TB.hit(i, 0.9, TB.tonal.stepNote(i, st.nt)); }
      };
      p.append(h('div', { class: 'pop-s' }, syn ? 'NOTE (DEMI-TONS AU-DESSUS DE LA NOTE DE BASE ' + PARAMS.note(kv.root) + ')' : 'HAUTEUR (DEMI-TONS)'),
        h('div', { class: 'pop-row' }, pbtn('−12', () => setN(st.nt - 12)), pbtn('−1', () => setN(st.nt - 1)), nv, pbtn('+1', () => setN(st.nt + 1)), pbtn('+12', () => setN(st.nt + 12)), pbtn('0', () => setN(0))));
      if (syn) { const G = [0.25, 0.5, 1, 2, 4, 8, 16]; p.append(h('div', { class: 'pop-s' }, 'DURÉE DE LA NOTE (EN PAS)'), seg(G.map((x) => ({ n: String(x).replace('.', ','), v: x })), st.gt || 1, (v) => { st.gt = v; ch(); })); }
      const n = st.lk ? Object.keys(st.lk).length : 0;
      if (n) p.append(h('div', { class: 'pop-row' }, pbtn('EFFACER LES VERROUS (' + n + ')', () => { st.lk = null; ch(); UI.closePop(); })));
      p.append(h('div', { class: 'pop-row' }, pbtn('PAS PAR DÉFAUT', () => { Object.assign(st, TB.seq.newStep()); ch(); UI.closePop(); })));
    });
  }

  function build() {
    const pgs = [];
    for (let n = 0; n < NPAGES; n++) {
      const b = key(48, 40, 'k_small', 'k_small_on', (n * NPG + 1) + '–' + (n * NPG + NPG), { cls: 'pgk', aria: 'Pas ' + (n * NPG + 1) + ' à ' + (n * NPG + NPG) });
      b.append(h('i', { class: 'pgled' }));
      press(b, { tap: () => CTRL.fire('seqpage:' + n), long: () => menu(b, 'seqpage:' + n) }); pgs.push(b);
    }
    const fol = key(44, 40, 'k_small', 'k_small_on', 'SUIT');
    const ton = key(76, 44, 'k_sel', 'k_sel_on', 'GAMME', { aria: 'Tonalité et gamme' });
    press(ton, { tap: () => KEYS.tonalPop(ton) });
    press(fol, { tap: () => { ST.follow = !ST.follow; } });
    const mini = (id, lab) => {
      const rot = h('div', { class: 'rotor' }, h('i')), kn = h('div', { class: 'k62' }, img('knob.png', '', ''), rot), v = h('span', { class: 'kv' });
      drag(kn, () => id, { range: 170 });
      const el = h('div', { class: 'kfil' }, kn, h('div', {}, h('span', { class: 'kl' }, lab), v));
      let last = '';
      el.sync = () => { const x = CTRL.get01(id), t = CTRL.text(id); if (t + x === last) return; last = t + x; rot.style.transform = 'rotate(' + (-135 + 270 * x).toFixed(1) + 'deg)'; v.textContent = t; };
      return el;
    };
    const shuf = mini('shuf', 'SHUFFLE'), grv = mini('grv', 'GROOVE');
    const gal = key(58, 44, 'k_sel', 'k_sel_on', 'GRV A');
    press(gal, { tap: () => { TB.S.pat.galgo = (TB.S.pat.galgo + 1) % 4; save(); } });
    const act = (label, fn, aria, id, w) => { const b = key(w || 58, 44, 'k_sel', 'k_sel_on', label, { aria }); press(b, { tap: fn, long: id ? () => menu(b, id) : null }); return b; };
    const bGen = act('GÉNÉRER', () => TB.random.all(false), 'Générer toutes les pistes', null, 70);
    const bPoly = act('POLY', () => TB.random.all(true), 'Générer avec des longueurs différentes (polyrythmie)', null, 52);
    const bDbl = act('×2', () => { TB.seq.double(); TB.save(); }, 'Doubler les motifs', null, 42);
    const bClr = act('EFFACER', () => { pop(bClr, (p) => { p.append(h('div', { class: 'pop-t' }, 'EFFACER TOUS LES PAS ?'), h('div', { class: 'pop-row' }, pbtn('OUI, EFFACER', () => { TB.seq.clear(); TB.save(); UI.closePop(); }, 'warn'), pbtn('NON', UI.closePop))); }); }, 'Effacer tous les pas', null, 70);
        const bU = act('↶', () => CTRL.fire('undo'), 'Annuler', 'undo', 40), bR = act('↷', () => CTRL.fire('redo'), 'Rétablir', 'redo', 40);
    const head = h('div', { class: 'seq-head' }, h('span', { class: 'sec-t' }, 'PAGE'), ...pgs, fol, h('div', { class: 'vsep' }), shuf, grv, gal, ton, h('div', { class: 'vsep' }), bGen, bPoly, bDbl, bClr, bU, bR);
    const ruler = h('div', { class: 'ruler' });
    for (let c = 0; c < NPG; c++) ruler.append(h('span', { class: c % 4 ? 'm' : '', style: `left:${cx(c) - SZ / 2}px` }, ''));
    const rows = h('div', { class: 'rows' });
    for (let i = 0; i < 8; i++) { const r = row(i); R.push(r); rows.append(r.el); }
    const body = h('div', { class: 'seq-body' }, h('div', { class: 'paper' }), h('div', { class: 'ruler-row' }, h('span', { class: 'sec-t' }, 'PISTES'), ruler), rows);
    const el = h('section', { class: 'scr seq' }, head, body);
    let lastPage = -1;
    return {
      el,
      frame(now) {
        const ps = ST.pos[ST.sel], pp = TB.playing && ps >= 0 ? Math.floor(ps / NPG) : -1;
        if (ST.follow && pp >= 0) ST.seqPage = pp;
        const L = TB.S.pat.t[ST.sel].len;
        pgs.forEach((b, n) => { b.setOn(ST.seqPage === n); b.classList.toggle('play', pp === n); b.classList.toggle('vide', n * NPG >= L); });
        fol.setOn(!!ST.follow);
        const T0 = TB.tonal.get(), tr0 = TB.transpose.get(); ton.setLabel((T0.on ? TB.tonal.NOTES[T0.root] + ' ' + TB.tonal.SCALES[T0.sc].s : 'GAMME') + (tr0 ? ' ' + (tr0 > 0 ? '+' : '') + tr0 : '')); ton.setOn(!!T0.on || !!tr0);
        if (lastPage !== ST.seqPage) { lastPage = ST.seqPage; [...ruler.children].forEach((s, c) => { s.textContent = String(ST.seqPage * NPG + c + 1); }); }
        shuf.sync(); grv.sync(); gal.setLabel(GAL[TB.S.pat.galgo | 0]); gal.setOn(TB.S.pat.grv > 0);
        for (const r of R) r.frame(now);
      },
      enter() { }
    };
  }
  return { build };
})();
