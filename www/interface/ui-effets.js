/* TAMBOUR·5 — interface : écran EFFETS
 * ENVOI : chaque piste (T1–T8) et les retours delay/réverb (RET) passent par les effets de jeu ou vont en direct (toucher = basculer).
 * Pages STRAWBERRY (CRUSH, PITCH, REVERB, STUTTER, FILTER, REVERSE, DIRTY, COMPRESSOR)
 *    et VANILLA (COMB, RING, CUTTER, TALKBOX, VIBROFLANGE, DUB, TEMPO DELAY, GATE) : 8 barres.
 *   Poser le doigt sur une barre lance l'effet, la hauteur du doigt le règle, lever le doigt l'arrête (sauf HOLD).
 *   Plusieurs doigts = plusieurs effets à la fois. STUTTER, CUTTER, DUB, TEMPO DELAY se calent sur le tempo ;
 *   PITCH, FILTER et VIBROFLANGE ont deux effets autour du milieu ; GATE = seuil. Tout ce qu'on joue ici s'enregistre en courbe (∿● ou ●).
 * MIX · DOUCEUR · HUMAIN · GROOVE (en-tête) : dosage sec/mouillé de tous les effets, entrée et sortie progressives,
 *   jeu moins mécanique (glissé, dérive, bords adoucis, répétitions qui s'estompent), grille qui suit le shuffle du séquenceur.
 * Page MOTEUR : les effets du moteur à portée de main — MASTERING (préréglage + 4 macros), DELAY BBD, RÉVERB · MASTER, BUS · RETOURS.
 * Un doigt « perdu » par le système (geste iOS, changement d'écran, appli en arrière-plan) relâche l'effet : plus de barre figée.
 * Sur le SMC (page ■6 EFFETS) : M = envoi de la piste, S = sourdine, R = maintenir, carré = jouer (tenir), molette = réglage,
 *   ◀ ▶ = STRAWBERRY / VANILLA, ⏩ = tout couper.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const EFFETS = (() => {
  'use strict';
  const { h, key, press, drag, toast, clamp } = UI;
  const PAD = 14, D = Math.PI / 180;
  const bars = [];

  // ---------- barres des effets de jeu ----------
  function bar(n) {
    const fill = h('div', { class: 'fxb-fill' }), mark = h('div', { class: 'fxb-mark' }), secs = h('div', { class: 'fxb-secs' });
    const name = h('div', { class: 'fxb-name' }), val = h('div', { class: 'fxb-val' }), led = h('i', { class: 'fxb-led' }), hi = h('span', { class: 'fxb-hi' }), lo = h('span', { class: 'fxb-lo' });
    const glass = h('div', { class: 'fxb-glass lcd' }, secs, fill, mark, hi, lo, h('div', { class: 'glare' }));
    const el = h('div', { class: 'fxb', role: 'slider' }, h('div', { class: 'fxb-top' }, led, val), glass, name);
    const B = { n, el, k: -1, sig: '' };
    el._tip = () => { const k = (ST.pfxPage | 0) * 8 + n, d = PARAMS.PFX[k]; return d.n + ' · ' + (d.t === 'bi' ? 'haut : ' + d.hi + ', bas : ' + d.lo : d.t === 'st' ? 'sections calées sur le tempo' : 'plus haut = plus fort') + '\nDoigt posé = effet, hauteur = réglage, doigt levé = arrêt (sauf HOLD) · SMC page EFFETS : carré ' + (n + 1) + ' = jouer, R = maintenir, molette ' + (n + 1) + ' = réglage'; };
    const kOf = () => (ST.pfxPage | 0) * 8 + n;
    const yToX = (e) => { const r = glass.getBoundingClientRect(); return clamp(1 - (e.clientY - r.top - PAD * UI.scale) / (r.height - 2 * PAD * UI.scale)); };
    let pid = null;
    // relâche l'effet tenu par cette barre (doigt levé, annulé ou perdu)
    B.drop = () => { if (pid == null) return; pid = null; PFXC.release(B.k); };
    glass.style.touchAction = 'none';
    glass.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      // un doigt précédent jamais relâché (iOS l'a perdu) : on le libère au lieu de bloquer la barre
      if (pid != null) { if (pid !== e.pointerId && glass.hasPointerCapture && glass.hasPointerCapture(pid)) return; B.drop(); }
      e.preventDefault(); e.stopPropagation();
      try { glass.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      const k = kOf();
      // effet maintenu (HOLD) : un toucher l'arrête
      if (PFXC.isLatched(k) && TB.pfx.on[k]) { PFXC.latch(k); return; }
      pid = e.pointerId; B.k = k; PFXC.press(k, yToX(e));
    });
    glass.addEventListener('pointermove', (e) => { if (e.pointerId !== pid) return; PFXC.move(B.k, yToX(e)); });
    const end = (e) => { if (e.pointerId === pid) B.drop(); };
    glass.addEventListener('pointerup', end); glass.addEventListener('pointercancel', end); glass.addEventListener('lostpointercapture', end);
    glass.addEventListener('contextmenu', (e) => e.preventDefault());
    B.frame = () => {
      const k = kOf(), d = PARAMS.PFX[k], on = !!TB.pfx.on[k], x = TB.pfx.x[k], lat = PFXC.isLatched(k);
      const sig = k + '|' + on + '|' + x.toFixed(3) + '|' + lat;
      if (sig === B.sig) return; const pageChanged = B.k0 !== k; B.sig = sig; B.k0 = k;
      if (pageChanged) {
        name.textContent = d.n; secs.textContent = ''; hi.textContent = d.t === 'bi' ? '▲ ' + d.hi : ''; lo.textContent = d.t === 'bi' ? '▼ ' + d.lo : '';
        el.classList.toggle('bi', d.t === 'bi'); el.classList.toggle('st', d.t === 'st');
        if (d.t === 'st') d.L.forEach((l, j) => secs.append(h('div', { class: 'fxb-sec', style: `bottom:${(j / d.L.length * 100).toFixed(2)}%;height:${(100 / d.L.length).toFixed(2)}%` }, h('span', {}, l))));
      }
      el.classList.toggle('on', on); el.classList.toggle('held', lat);
      const y = (x * 100).toFixed(2);
      if (d.t === 'bi') { const a = Math.min(x, 0.5), b = Math.max(x, 0.5); fill.style.bottom = (a * 100).toFixed(2) + '%'; fill.style.height = ((b - a) * 100).toFixed(2) + '%'; }
      else { fill.style.bottom = '0'; fill.style.height = y + '%'; }
      mark.style.bottom = y + '%';
      val.textContent = PARAMS.pfxText(k, x);
      if (d.t === 'st') [...secs.children].forEach((s, j) => s.classList.toggle('cur', j === Math.min(d.L.length - 1, Math.floor(x * d.L.length))));
    };
    return B;
  }
  // tous les doigts posés sur les barres sont relâchés (écran quitté, appli en arrière-plan)
  function dropAll() { for (const B of bars) B.drop(); }

  // ---------- potard (page MOTEUR) ----------
  function arcPath(a, b, r = 17, c = 23) {
    if (Math.abs(b - a) < 0.002) return '';
    const s = (-135 + 270 * Math.min(a, b)) * D, e = (-135 + 270 * Math.max(a, b)) * D, L = e - s > Math.PI ? 1 : 0;
    return `M${(c + r * Math.sin(s)).toFixed(2)} ${(c - r * Math.cos(s)).toFixed(2)} A${r} ${r} 0 ${L} 1 ${(c + r * Math.sin(e)).toFixed(2)} ${(c - r * Math.cos(e)).toFixed(2)}`;
  }
  function knob(size, cls) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), sz = String(size || 74);
    svg.setAttribute('viewBox', '0 0 46 46'); svg.setAttribute('width', sz); svg.setAttribute('height', sz); svg.setAttribute('class', 'ak-svg');
    const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, a[x]); svg.append(e); return e; };
    mk('circle', { cx: 23, cy: 23, r: 17, fill: 'none', stroke: CTRL.rgba('.22'), 'stroke-width': 3 });
    const arc = mk('path', { fill: 'none', stroke: CTRL.amb(), 'stroke-width': 3, 'stroke-linecap': 'round' }), tick = mk('path', { stroke: CTRL.amb(), 'stroke-width': 2.5, 'stroke-linecap': 'round' });
    const lab = h('div', { class: 'fxk-l' }), val = h('div', { class: 'fxk-v' });
    const cell = h('div', { class: 'fxk ' + (cls || ''), role: 'slider' }, lab, svg, val);
    cell._id = null; cell._last = null;
    // potard : glisser ; réglage à choix (MARCHE, préréglage, envoi…) : un toucher passe au choix suivant
    drag(cell, () => cell._id, { range: 190, tap: () => { const id = cell._id, m = id && CTRL.meta(id); if (m && m.type === 'enum') { const n = PARAMS.count(m), x = CTRL.get01(id), i = Math.round(x * (n - 1)); CTRL.set01(id, ((i + 1) % n) / Math.max(1, n - 1), 'ui'); CTRL.gestureEnd(); } } });
    cell.set = (id) => { cell._id = id; cell._last = null; };
    cell.sync = () => {
      const id = cell._id;
      if (!id) { if (cell._last !== 'x') { cell._last = 'x'; arc.setAttribute('d', ''); tick.setAttribute('d', ''); lab.textContent = ''; val.textContent = ''; cell.classList.add('empty'); } return; }
      const x = CTRL.get01(id), t = CTRL.text(id), l = CTRL.meta(id) ? CTRL.meta(id).lbl : '', sig = x.toFixed(4) + t + l;
      if (sig === cell._last) return; cell._last = sig; cell.classList.remove('empty');
      arc.setAttribute('d', arcPath(0, x)); const a = (-135 + 270 * x) * D; tick.setAttribute('d', `M23 23 L${(23 + 9 * Math.sin(a)).toFixed(1)} ${(23 - 9 * Math.cos(a)).toFixed(1)}`);
      lab.textContent = l; val.textContent = t;
    };
    return cell;
  }

  function build() {
    // ---- en-tête : pages, HOLD, TOUT COUPER, effets en cours ----
    const pg = [key(126, 44, 'k_sel', 'k_sel_on', 'STRAWBERRY', { aria: 'Page STRAWBERRY' }), key(126, 44, 'k_sel', 'k_sel_on', 'VANILLA', { aria: 'Page VANILLA' })];
    pg.forEach((b, k) => press(b, { tap: () => { ST.fxView = 'bars'; CTRL.fire('pfxpage:' + k); }, long: () => UI.menu(b, 'pfxpage:' + k) }));
    const eng = key(126, 44, 'k_sel', 'k_sel_on', 'MOTEUR', { aria: 'Effets du moteur : mastering, delay, réverb, bus' });
    press(eng, { tap: () => { ST.fxView = ST.fxView === 'moteur' ? 'bars' : 'moteur'; ST.dirty = true; } });
    const hold = key(86, 44, 'k_sel', 'k_sel_on', 'HOLD', { aria: 'HOLD : les effets restent lancés après le relâché' });
    press(hold, { tap: () => CTRL.fire('pfxhold'), long: () => UI.menu(hold, 'pfxhold') });
    const kill = key(120, 44, 'k_sel', 'k_sel_on', 'TOUT COUPER', { aria: 'Arrêter tous les effets de jeu' });
    press(kill, { tap: () => CTRL.fire('pfxkill'), long: () => UI.menu(kill, 'pfxkill') });
    const info = h('div', { class: 'fx-info lcd' }, h('span', {}, ''), h('div', { class: 'glare' }));
    // jeu des effets : MIX (sec/mouillé), DOUCEUR (entrée/sortie), HUMAIN, GROOVE (shuffle)
    const play = ['pfxp.mix', 'pfxp.att', 'pfxp.hum', 'pfxp.sw'].map((k) => { const c = knob(40, 'fxm'); c.set('fx:' + k); return c; });
    const head = h('div', { class: 'fx-head' }, ...pg, eng, hold, kill, h('div', { class: 'fx-play' }, ...play), info);

    // ---- envois : chaque piste (et les retours) passe par les effets de jeu ou va en direct ----
    const sends = [...Array(9)].map((_, k) => {
      const b = h('button', { class: 'chip fx-send', 'aria-label': k < 8 ? 'Envoi de la piste ' + (k + 1) + ' aux effets de jeu' : 'Envoi des retours delay et réverb aux effets de jeu' });
      press(b, { tap: () => CTRL.fire('pfxs:' + k), long: () => UI.menu(b, 'pfxs:' + k), id: 'pfxs:' + k });
      b._tip = () => (k < 8 ? 'T' + (k + 1) + ' ' + TB.NAMES[k] : 'RETOURS DELAY · RÉVERB') + ' : plein = passe par les effets de jeu, vide = direct (les effets ne la touchent pas)';
      return b;
    });
    const sendRow = h('div', { class: 'fx-sends' }, h('span', { class: 'fx-sends-l' }, 'ENVOI AUX EFFETS'), ...sends,
      h('button', { class: 'chip fx-send-all', 'aria-label': 'Toutes les pistes aux effets' }, 'TOUT'));
    press(sendRow.lastChild, { tap: () => { const all = TB.S.kit.pfxs.slice(0, 8).every((x) => x); for (let k = 0; k < 8; k++) TB.pfx.send(k, !all); CTRL.commitSoon(); toast(all ? 'AUCUNE PISTE AUX EFFETS' : 'TOUTES LES PISTES AUX EFFETS'); } });

    // ---- barres ----
    const row = h('div', { class: 'fx-bars' });
    for (let n = 0; n < 8; n++) { const B = bar(n); bars.push(B); row.append(B.el); }

    // ---- page MOTEUR : 4 onglets, 8 potards, mesures du mastering ----
    const ETABS = [{ n: 'MASTERING', p: 0 }, { n: 'DELAY BBD', p: 1 }, { n: 'RÉVERB · MASTER', p: 2 }, { n: 'BUS · RETOURS', p: 3 }];
    const etabs = ETABS.map((t, k) => { const b = h('button', { class: 'chip fx-etab' }, t.n); press(b, { tap: () => { ST.fxEng = k; ST.dirty = true; } }); return b; });
    const knobs = [...Array(8)].map(() => knob());
    const meas = h('div', { class: 'fx-meas lcd' }, h('span', {}, ''), h('div', { class: 'glare' }));
    const presets = h('div', { class: 'fx-presets' });
    TB.mastering.presets.forEach((p, k) => { const b = h('button', { class: 'chip fx-pre' }, p.n); press(b, { tap: () => { CTRL.set01('fx:mstr.pre', k / (TB.mastering.presets.length - 1), 'ui'); CTRL.gestureEnd(); toast('MASTERING · ' + p.n + ' · MACROS : ' + p.m.join(', ')); } }); presets.append(b); });
    const engine = h('div', { class: 'fx-eng' }, h('div', { class: 'fx-etabs' }, ...etabs), presets, h('div', { class: 'fx-knobs' }, ...knobs), meas);

    const el = h('section', { class: 'scr fx' }, head, sendRow, row, engine);
    let last = '', lastSend = '', lastMeas = '';
    const pageKeys = (k) => PARAMS.FXPAGES[[0, 1, 2, 3][k]].k;
    window.addEventListener('blur', dropAll);
    document.addEventListener('visibilitychange', () => { if (document.hidden) dropAll(); });
    return {
      el,
      frame() {
        const moteur = ST.fxView === 'moteur';
        pg[0].setOn(!moteur && !(ST.pfxPage | 0)); pg[1].setOn(!moteur && (ST.pfxPage | 0) === 1); eng.setOn(moteur); hold.setOn(!!ST.pfxHold);
        el.classList.toggle('vanilla', (ST.pfxPage | 0) === 1); el.classList.toggle('moteur', moteur);
        const act = TB.pfx.on.map((o, k) => (o ? TB.pfx.names[k] : null)).filter(Boolean).join(' + ') || 'AUCUN EFFET';
        if (act !== last) { last = act; info.firstChild.textContent = act; }
        const ss = TB.S.kit.pfxs.join('') + TB.NAMES.join('');
        for (const c of play) c.sync();
        if (ss !== lastSend) { lastSend = ss; sends.forEach((b, k) => { b.textContent = k < 8 ? 'T' + (k + 1) + ' ' + TB.NAMES[k] : 'RETOURS'; b.classList.toggle('solid', !!TB.S.kit.pfxs[k]); }); }
        if (!moteur) { for (const B of bars) B.frame(); return; }
        const e = (ST.fxEng | 0) % 4, ks = pageKeys(e);
        etabs.forEach((b, k) => b.classList.toggle('solid', k === e));
        presets.style.display = e === 0 ? '' : 'none';
        [...presets.children].forEach((b, k) => b.classList.toggle('solid', (TB.S.kit.mstr.pre | 0) === k));
        knobs.forEach((c, k) => { const id = ks[k] ? 'fx:' + ks[k] : null; if (c._id !== id) c.set(id); c.sync(); });
        let mt = '';
        if (e === 0) {
          const m = TB.mastering.state, M = TB.S.kit.mstr, P = TB.mastering.params(), f1 = (x) => (x > 0 ? '+' : '') + x.toFixed(1);
          mt = !M.on ? 'MASTERING ARRÊTÉ · LE MIX SORT TEL QUEL' : !m ? 'MASTERING EN ATTENTE DU SON…'
            : 'VISÉ ' + P.lu.toFixed(1) + ' LUFS · MIX ' + m.lu.toFixed(1) + ' · GAIN AUTO ' + f1(m.ag) + ' dB · COMP −' + m.gr.toFixed(1) + ' · LIMITEUR −' + m.lr.toFixed(1) + ' dB · EQ ' + m.g.map(f1).join(' / ');
        } else if (e === 3) mt = 'RETOURS : ' + (TB.S.kit.pfxs[8] ? 'PAR LES EFFETS DE JEU' : 'DIRECTS') + ' · BUS BATTERIE : PISTES 1–4';
        else mt = PARAMS.FXPAGES[e].n;
        if (mt !== lastMeas) { lastMeas = mt; meas.firstChild.textContent = mt; }
      },
      enter() { for (const B of bars) B.sig = ''; },
      exit: dropAll
    };
  }
  return { build, dropAll };
})();
