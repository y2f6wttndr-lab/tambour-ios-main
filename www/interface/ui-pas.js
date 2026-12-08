/* TAMBOUR·5 — interface : écran PAS À PAS (page ■4 : onglet PAS À PAS, ou ⏪ puis ■4 sur le SMC)
 * La grille reprend les 32 boutons du SMC : rangée M = pas 1–8, S = 9–16, R = 17–24, carré = 25–32 (fenêtre 33–64 ensuite).
 * Chaque case montre la note du pas. Toucher = allumer / éteindre ; glisser vers le haut ou le bas = changer la note (le pas s'allume) ;
 * appui long = accent. Les 8 molettes du bas (et celles du SMC) règlent la NOTE des 8 pas de la rangée active ;
 * MOLETTES : RÉGLAGES (bouton de l'écran ou ⏩ du SMC) : longueur, résolution, sens, décalage de la piste, puis probabilité, ratchet, durée, accent du dernier pas.
 * Rien d'autre ne se mélange au pas à pas : on en sort en changeant de page.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PAS = (() => {
  'use strict';
  const { h, key, press, clamp } = UI;
  const ROWS = [['M', '1–8'], ['S', '9–16'], ['R', '17–24'], ['■', '25–32']];
  const PRS = ['', '90 %', '50 %', '25 %', '10 %'];

  function cell(k) {
    const num = h('span', { class: 'pc-n' }), nt = h('span', { class: 'pc-nt' }), info = h('span', { class: 'pc-i' }), gate = h('i', { class: 'pc-g' });
    const el = h('div', { class: 'pc', role: 'button' }, num, nt, info, gate);
    el.style.touchAction = 'none';
    el._tip = () => 'PAS ' + ((ST.stepWin | 0) * 32 + k + 1) + ' · bouton ' + ['M', 'S', 'R', '■'][k >> 3] + (k % 8 + 1) + ' du SMC\nToucher : allumer / éteindre · glisser vers le haut ou le bas : note · appui long : accent';
    let st = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || st) return; e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      const T = TB.S.pat.t[ST.sel], idx = MODES.rowIdx(0) - ((ST.stepRow | 0) * 8) + k;
      st = { id: e.pointerId, y: e.clientY, idx, nt0: idx < 64 ? T.s[idx].nt || 0 : 0, drag: false, long: false };
      ST.stepRow = k >> 3;
      st.t = setTimeout(() => { if (st && !st.drag) { st.long = true; MODES.stepAccent(k); } }, 520);
    });
    el.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id || st.long) return;
      const dy = (st.y - e.clientY) / UI.scale; if (!st.drag && Math.abs(dy) < 10) return;
      if (!st.drag) { st.drag = true; clearTimeout(st.t); }
      const T = TB.S.pat.t[ST.sel], s = T.s[st.idx]; if (!s) return;
      const nt = clamp(st.nt0 + Math.round(dy / 14), -24, 24);
      if (nt !== (s.nt || 0) || !s.on) {
        s.nt = nt; if (!s.on) { if (st.idx >= T.len) { T.len = Math.min(64, Math.ceil((st.idx + 1) / 8) * 8); TB.seq.resync(ST.sel); } s.on = 1; }
        ST.stepLast = st.idx; if (!TB.playing) MODES.auditionStep(ST.sel, st.idx); CTRL.emit('pattern', ST.sel);
      }
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return; clearTimeout(st.t);
      if (!st.drag && !st.long && e.type === 'pointerup') MODES.stepToggle(k);
      else if (st.drag) { TB.commit(); TB.save(); }
      st = null;
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return { el, num, nt, info, gate, sig: '' };
  }

  function encCell(n) {
    const lab = h('span', { class: 'pe-l' }), val = h('span', { class: 'pe-v' }), arc = h('i', { class: 'pe-a' });
    const el = h('div', { class: 'pe lcd', role: 'slider' }, h('span', { class: 'pe-k' }, 'V' + (n + 1)), lab, val, h('div', { class: 'pe-bar' }, arc), h('div', { class: 'glare' }));
    el.style.touchAction = 'none';
    let st = null, lastTap = 0;
    el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } st = { id: e.pointerId, y: e.clientY, acc: 0 };
      const now = performance.now(); if (now - lastTap < 300) MODES.stepEncReset(n, !!ST.stepEnc); lastTap = now; });
    el.addEventListener('pointermove', (e) => { if (!st || e.pointerId !== st.id) return; const dy = (st.y - e.clientY) / UI.scale; st.y = e.clientY; st.acc += dy;
      while (Math.abs(st.acc) >= 12) { const s = Math.sign(st.acc); st.acc -= s * 12; MODES.stepEnc(n, s * 3, !!ST.stepEnc); } });
    const end = (e) => { if (st && e.pointerId === st.id) st = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    return { el, lab, val, arc, sig: '' };
  }

  function build() {
    const trk = h('span', { class: 'chip solid' }, 'T1');
    const tl = key(44, 40, 'k_small', 'k_small_on', '◀', { aria: 'Piste précédente' }), tr = key(44, 40, 'k_small', 'k_small_on', '▶', { aria: 'Piste suivante' });
    press(tl, { tap: () => CTRL.fire('sel:-1') }); press(tr, { tap: () => CTRL.fire('sel:+1') });
    const w1 = key(92, 40, 'k_sel', 'k_sel_on', 'PAS 1–32'), w2 = key(92, 40, 'k_sel', 'k_sel_on', 'PAS 33–64');
    press(w1, { tap: () => CTRL.fire('win:-1') }); press(w2, { tap: () => CTRL.fire('win:+1') });
    const info = h('div', { class: 'pas-info lcd' }, h('span', {}, ''), h('div', { class: 'glare' }));
    const oct = [key(56, 40, 'k_small', 'k_small_on', 'OCT −'), key(56, 40, 'k_small', 'k_small_on', 'OCT +')];
    press(oct[0], { tap: () => CTRL.fire('transp:-12') }); press(oct[1], { tap: () => CTRL.fire('transp:+12') });
    const out = key(150, 40, 'k_sel', 'k_sel_on', 'MOLETTES : NOTES', { aria: 'Molettes : notes des pas ou réglages de la piste (⏩ sur le SMC)' });
    press(out, { tap: () => PAGES.navFire('ff') });
    const head = h('div', { class: 'pas-head' }, trk, tl, tr, w1, w2, info, ...oct, out);
    const cells = [], rows = [];
    for (let r = 0; r < 4; r++) {
      const lab = h('div', { class: 'pr-l' }, h('b', {}, ROWS[r][0]), h('span', {}, ROWS[r][1]));
      const row = h('div', { class: 'pr' }, lab); rows.push({ el: row, lab });
      for (let c = 0; c < 8; c++) { const C = cell(r * 8 + c); cells.push(C); row.append(C.el); }
    }
    const grid = h('div', { class: 'pas-grid' }, ...rows.map((r) => r.el));
    const encs = [...Array(8)].map((_, n) => encCell(n));
    const encT = h('div', { class: 'pas-enct' }, '');
    const encRow = h('div', { class: 'pas-enc' }, ...encs.map((e) => e.el));
    const el = h('section', { class: 'scr pas' }, head, grid, h('div', { class: 'pas-foot' }, encT, encRow));
    let hsig = '';
    return {
      el,
      frame() {
        const i = ST.sel, T = TB.S.pat.t[i], base = (ST.stepWin | 0) * 32, pos = TB.playing ? ST.pos[i] : -1, drum = TB.KIND[i] === 'drum', sp = MODES.span(i);
        const hs = i + '|' + T.len + '|' + ST.stepWin + '|' + sp.n + '|' + TB.transpose.get();
        if (hs !== hsig) {
          hsig = hs; trk.textContent = 'T' + (i + 1) + ' ' + TB.NAMES[i];
          const tp = TB.transpose.get();
          info.firstChild.textContent = 'PAS ' + (base + 1) + '–' + (base + 32) + ' · PAS DE ' + sp.n + ' · 32 PAS = ' + (sp.bars >= 1 ? +sp.bars.toFixed(2) + ' MES.' : +(sp.bars * 4).toFixed(2) + ' TEMPS') + ' · LONGUEUR ' + T.len + (tp ? ' · TRANSP. ' + (tp > 0 ? '+' : '') + tp : '');
        }
        w1.setOn(!(ST.stepWin | 0)); w2.setOn((ST.stepWin | 0) === 1);
        rows.forEach((r, k) => r.el.classList.toggle('act', (ST.stepRow | 0) === k));
        for (let k = 0; k < 32; k++) {
          const C = cells[k], idx = base + k, s = T.s[idx], inLen = idx < T.len, on = !!s.on && inLen;
          const sig = idx + '|' + on + '|' + (s.nt || 0) + '|' + s.acc + '|' + s.pr + '|' + s.rat + '|' + s.gt + '|' + inLen + '|' + (idx === pos) + '|' + (idx === ST.stepLast) + '|' + drum + TB.transpose.get();
          if (sig === C.sig) continue; C.sig = sig;
          C.num.textContent = idx + 1; C.nt.textContent = MODES.noteText(i, s.nt || 0);
          C.info.textContent = [(s.acc ? '>' : ''), PRS[s.pr | 0], s.rat > 1 ? '×' + s.rat : ''].filter(Boolean).join(' ');
          C.gate.style.width = (drum ? 0 : Math.min(100, (s.gt || 1) * 25)) + '%';
          C.el.classList.toggle('on', on); C.el.classList.toggle('out', !inLen); C.el.classList.toggle('ph', idx === pos); C.el.classList.toggle('last', idx === ST.stepLast); C.el.classList.toggle('acc', on && !!s.acc);
        }
        const sh = !!ST.stepEnc, V = MODES.encView(sh);
        out.setOn(sh); out.setLabel(sh ? 'MOLETTES : RÉGLAGES' : 'MOLETTES : NOTES');
        encT.textContent = sh ? 'MOLETTES : PISTE ET DERNIER PAS TOUCHÉ · ⏩ OU LE BOUTON MOLETTES : RETOUR AUX NOTES' : 'MOLETTES : NOTE DES PAS ' + (MODES.rowIdx(0) + 1) + '–' + (MODES.rowIdx(7) + 1) + ' (RANGÉE ' + ROWS[ST.stepRow | 0][0] + ') · ⏩ : RÉGLAGES DE LA PISTE';
        encs.forEach((E, n) => { const s = V[n][0] + '|' + V[n][1] + '|' + MODES.stepRing(n, sh).toFixed(3); if (s === E.sig) return; E.sig = s; E.lab.textContent = V[n][0]; E.val.textContent = V[n][1]; E.arc.style.width = (MODES.stepRing(n, sh) * 100).toFixed(1) + '%'; });
      },
      enter() { hsig = ''; for (const C of cells) C.sig = ''; for (const E of encs) E.sig = ''; }
    };
  }
  return { build };
})();
