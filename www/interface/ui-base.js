/* TAMBOUR·5 — interface : outils communs (éléments, gestes tactiles, menus, MIDI learn, boucle d'affichage, barre du haut)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
// [iPad] app native : écran sans mélange de calques (mix-blend-mode) ni scintillement permanent ; chaque toucher redessinait
// ces calques et privait le son de processeur (craquements au toucher alors que la charge de l'interface restait basse)
try { const C = window.Capacitor; if (C && C.isNativePlatform && C.isNativePlatform() && C.getPlatform() === 'ios') document.documentElement.classList.add('ios'); } catch (e) {}
// [ÉCO] interface allégée : plus d'ombres ni d'animations CSS, affichage à 30 images / s (moins de travail pour le fil principal)
try { if (TB.eco.on) { document.documentElement.classList.add('eco'); const raf = window.requestAnimationFrame.bind(window); let ft = -1, ok = true; const B = (t) => Math.floor(t / 33.3); window.requestAnimationFrame = (f) => raf(function g(t) { if (t !== ft) { ok = B(t) !== B(ft); ft = t; } if (ok) f(t); else raf(g); }); } } catch (e) { /* moteur absent */ }
const UI = (() => {
  'use strict';
  const IMG = 'interface/img/';
  const COL = ['#C9614F', '#D98A3A', '#D2AE45', '#7FA86A', '#9A82BE', '#5F95BF', '#5FA899', '#C47A9E'];
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  // version en un seul fichier : les images sont dans window.TB_IMAGES (nom → data:)
  // skin généré (outils/skin.py) : ses images remplacent celles du dossier img/ (window.TB_PACK, posé par SKIN)
  const src = (name) => (window.TB_IMAGES && window.TB_IMAGES[name]) || (window.TB_PACK && window.TB_PACK.has(name) ? window.TB_PACK.base + name : IMG + name);
  const U = { scale: 1, W: 1180, H: 820, app: null, screens: {}, q: [], dirty: true, kitRev: 0, beat: 0, IMG, COL, clamp, src };

  // ---------- fabrication d'éléments ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  }
  const img = (name, style, cls) => h('img', { src: src(name), alt: '', draggable: 'false', 'aria-hidden': 'true', class: cls, style });
  // touche dessinée : image rendue 10 px plus grande de chaque côté (ombre et rebord), étiquette par-dessus
  function key(w, hh, off, on, label, opt = {}) {
    const b = h('button', { class: 'key m-' + off + ' ' + (opt.cls || ''), style: `width:${w}px;height:${hh}px;${opt.style || ''}`, 'aria-label': opt.aria || (typeof label === 'string' ? label : '') });
    const im = img(off + '.png', `left:-10px;top:-10px;width:${w + 20}px;height:${hh + 20}px`);
    const sp = h('span', { class: opt.icon ? 'ico' : '' }, label);
    b.append(im, sp);
    b._on = false;
    b.setOn = (v) => { v = !!v; if (b._on === v) return; b._on = v; if (on) im.src = src((v ? on : off) + '.png'); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); };
    b.setLabel = (t) => { if (sp.textContent !== t) sp.textContent = t; };
    return b;
  }
  function preload(names) { for (const n of names) { const i = new Image(); i.src = src(n); } }

  // ---------- coordonnées dans l'appareil (1180 × 820) ----------
  function local(el) {
    const r = el.getBoundingClientRect(), a = U.app.getBoundingClientRect(), s = U.scale;
    return { x: (r.left - a.left) / s, y: (r.top - a.top) / s, w: r.width / s, h: r.height / s };
  }
  // l'appareil fait 1180 × 820 (paysage) ; en MODE 4 PISTES (ui-quatre.js) il passe en 820 × 1180 (portrait) : U.W × U.H
  let fitKey = '';
  function fit() {
    const W = window.innerWidth, H = window.innerHeight, s = Math.min(W / U.W, H / U.H);
    // [STABILITÉ] n'écrire la transformation que si elle change : chaque écriture refait rastériser toute la surface
    // (les rendus 3D se décalent alors d'un pixel). iOS envoie parfois plusieurs « resize » avec les mêmes dimensions.
    const key = W + '×' + H + '×' + U.W + '×' + U.H + '×' + s.toFixed(4);
    if (key === fitKey) return;
    fitKey = key;
    U.scale = s;
    U.app.style.transform = `translate(${Math.round((W - U.W * s) / 2)}px, ${Math.round((H - U.H * s) / 2)}px) scale(${s})`;
  }

  // ---------- gestes ----------
  // appui simple : tap (relâché sans bouger), down/up immédiats, appui long → menu (MIDI learn…)
  function press(el, o) {
    let st = null, lt = 0;
    if (o.tip) el._tip = o.tip; else if (o.id && !el._tip) el._tip = () => idTip(typeof o.id === 'function' ? o.id() : o.id);
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      // MODE APPRENTISSAGE : toucher un bouton qui a une cible MIDI la propose à l'apprentissage au lieu d'agir
      if (ST.learnMode && o.id) { const id = typeof o.id === 'function' ? o.id() : o.id; if (id) { MIDI.learnStart(id); return; } }
      // appui précédent jamais relâché (doigt perdu) : on le relâche d'abord (sinon un bouton « tenir » resterait enfoncé)
      if (st && st.id !== e.pointerId) { clearTimeout(lt); el.classList.remove('down'); st = null; if (o.up) o.up(e); }
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, long: false, moved: false };
      el.classList.add('down');
      if (o.down) o.down(e);
      if (o.long) { clearTimeout(lt); lt = setTimeout(() => { if (st && !st.moved) { st.long = true; el.classList.remove('down'); o.long(e); } }, 520); }
    });
    el.addEventListener('pointermove', (e) => { if (st && e.pointerId === st.id && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10 * U.scale) { st.moved = true; clearTimeout(lt); } });
    const end = (e, cancel) => {
      if (!st || e.pointerId !== st.id) return;
      clearTimeout(lt); el.classList.remove('down');
      const s = st; st = null;
      if (o.up) o.up(e);
      if (!cancel && !s.long && !s.moved && o.tap) o.tap(e);
    };
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
    el.addEventListener('lostpointercapture', (e) => end(e, true));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // réglage continu : glisser (vertical par défaut), 2e doigt ou Maj = réglage fin, double tap = valeur par défaut, appui long = menu
  function drag(el, getId, o = {}) {
    const range = o.range || 160;
    if (!el._tip) el._tip = () => { const id = getId(); return id ? knobTip(id) : null; };
    let st = null, lt = 0, lastTap = 0, fingers = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      // geste précédent jamais terminé (doigt perdu par le système) : on le termine au lieu de bloquer le potard
      if (st && st.pid !== e.pointerId && !(el.hasPointerCapture && el.hasPointerCapture(st.pid))) { clearTimeout(lt); el.classList.remove('touch'); const s0 = st; st = null; fingers = 0; if (s0.moved) CTRL.gestureEnd(); }
      fingers++;
      if (st) { st.fine = true; return; }
      const id = getId(); if (!id) return;
      if (ST.learnMode) { fingers = Math.max(0, fingers - 1); MIDI.learnStart(id); return; }
      st = { pid: e.pointerId, id, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, v0: CTRL.get01(id), acc: 0, moved: false, fine: e.shiftKey };
      el.classList.add('touch');
      clearTimeout(lt);
      lt = setTimeout(() => { if (st && !st.moved) { const s = st; st = null; el.classList.remove('touch'); menu(el, s.id, o.menu); } }, 520);
    });
    el.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.pid) return;
      const s = U.scale, dy = (st.ly - e.clientY) / s, dx = (e.clientX - st.lx) / s;
      st.lx = e.clientX; st.ly = e.clientY;
      if (!st.moved && Math.hypot(e.clientX - st.x0, e.clientY - st.y0) / s > 5) { st.moved = true; clearTimeout(lt); }
      if (!st.moved) return;
      const fine = st.fine || e.shiftKey;
      const d = (o.axis === 'x' ? dx : o.axis === 'y' ? dy : dy + dx * 0.6) / range * (fine ? 0.12 : 1);
      st.acc += d;
      CTRL.set01(st.id, clamp(st.v0 + st.acc), 'ui');
      if (o.onMove) o.onMove();
    });
    const end = (e) => {
      fingers = Math.max(0, fingers - 1);
      if (!st || e.pointerId !== st.pid) return;
      clearTimeout(lt); el.classList.remove('touch');
      const s = st; st = null;
      if (s.moved) { CTRL.gestureEnd(); return; }
      const now = performance.now();
      if (now - lastTap < 330) { lastTap = 0; CTRL.reset(s.id); toast(CTRL.label(s.id) + ' · VALEUR PAR DÉFAUT'); }
      else { lastTap = now; if (o.tap) o.tap(); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', (e) => { if (st && e.pointerId === st.pid) end(e); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { const id = getId(); if (!id) return; e.preventDefault(); CTRL.set01(id, clamp(CTRL.get01(id) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.02)), 'ui'); CTRL.gestureEnd(); }, { passive: false });
  }

  // ---------- bulles d'aide (RÉGLAGES → AIDE, ou « ? » sous les onglets) ----------
  // souris : la bulle vient au survol ; doigt : elle s'affiche 2,5 s à chaque toucher, sans empêcher le geste
  function idTip(id) {
    if (!id) return null; const maps = typeof MIDI !== 'undefined' ? MIDI.mapsFor(id) : [];
    return CTRL.label(id) + (maps.length ? '\nMIDI : ' + maps.map((m) => MIDI.sigText(m)).join(' · ') : '') + '\nAppui long : APPRENDRE MIDI';
  }
  function knobTip(id) {
    const m = CTRL.meta(id); if (!m) return null; const maps = typeof MIDI !== 'undefined' ? MIDI.mapsFor(id) : [];
    return CTRL.label(id) + ' · ' + CTRL.text(id) + '\nGlisser vers le haut ou le bas · deux doigts (ou Maj) : réglage fin · double tap : valeur par défaut · appui long : MIDI learn' + (maps.length ? '\nMIDI : ' + maps.map((x) => MIDI.sigText(x)).join(' · ') : '');
  }
  function tipText(el) {
    for (let e = el; e && e !== U.app && e.nodeType === 1; e = e.parentElement) {
      if (e._tip) { const t = typeof e._tip === 'function' ? e._tip() : e._tip; if (t) return t; }
      if (e.dataset && e.dataset.tip) return e.dataset.tip;
      const a = e.getAttribute('aria-label'); if (a && !e.classList.contains('scr')) return a;
      if (e.classList.contains('scr')) return null;
    }
    return null;
  }
  let tipEl = null, tipHide = 0, hovT = 0, tipOn = null;
  function showTip(el, ms) {
    const t = tipText(el); if (!t) { hideTip(); return; }
    if (!tipEl) { tipEl = h('div', { class: 'tipb lcd', role: 'tooltip' }); U.app.append(tipEl); }
    tipEl.textContent = ''; t.split('\n').forEach((line, k) => tipEl.append(h(k ? 'span' : 'b', {}, line)));
    tipEl.classList.add('vis'); tipOn = el;
    const a = local(el), w = tipEl.offsetWidth, hh = tipEl.offsetHeight;
    let y = a.y + a.h + 8; if (y + hh > U.H - 8) y = a.y - hh - 8; if (y < 6) y = 6;
    tipEl.style.left = Math.round(clamp(a.x + a.w / 2 - w / 2, 8, U.W - 8 - w)) + 'px'; tipEl.style.top = Math.round(y) + 'px';
    clearTimeout(tipHide); if (ms) tipHide = setTimeout(hideTip, ms);
  }
  function hideTip() { clearTimeout(tipHide); clearTimeout(hovT); tipOn = null; if (tipEl) tipEl.classList.remove('vis'); }
  function tipsInit() {
    U.app.addEventListener('pointerover', (e) => { if (!ST.tips || e.pointerType !== 'mouse') return; clearTimeout(hovT); const el = e.target; hovT = setTimeout(() => showTip(el, 0), 450); });
    U.app.addEventListener('pointerout', (e) => { if (!ST.tips || e.pointerType !== 'mouse') return; clearTimeout(hovT); if (tipOn && !(e.relatedTarget && tipOn.contains(e.relatedTarget))) hideTip(); });
    U.app.addEventListener('pointerdown', (e) => { if (!ST.tips) return; if (e.pointerType === 'mouse') { hideTip(); return; } setTimeout(() => showTip(e.target, 2600), 0); }, true);
  }

  // ---------- menus (bulles) ----------
  let popEl = null;
  function closePop() { if (popEl) { popEl.remove(); popEl = null; } }
  function pop(anchor, build, o = {}) {
    closePop();
    const p = h('div', { class: 'pop ' + (o.cls || ''), role: 'dialog' });
    build(p);
    U.app.append(p); popEl = p;
    const a = anchor ? local(anchor) : { x: U.W / 2, y: U.H * 0.37, w: 0, h: 0 };
    // placée puis replacée à chaque changement de taille : certaines bulles se remplissent après coup (liste des entrées audio…)
    // et ne doivent jamais sortir de l'écran ; trop hautes, elles défilent (max-height dans style.css)
    const place = () => {
      if (!p.isConnected) return;
      const pw = p.offsetWidth, ph = p.offsetHeight;
      let x = a.x + a.w / 2 - pw / 2, y = a.y + a.h + 8;
      if (y + ph > U.H - 8) y = a.y - ph - 8;
      if (y < 8) y = Math.max(8, Math.min(U.H - 8 - ph, U.H / 2 - ph / 2));
      p.style.left = Math.round(clamp(x, 8, U.W - 8 - pw)) + 'px'; p.style.top = Math.round(Math.max(8, y)) + 'px';
    };
    place();
    if (window.ResizeObserver) new ResizeObserver(place).observe(p); else setTimeout(place, 300);
    return p;
  }
  // menu d'un réglage : MIDI learn, oubli, valeur par défaut
  function menu(anchor, id, extra) {
    pop(anchor, (p) => {
      const act = CTRL.isAction(id);
      p.append(h('div', { class: 'pop-t' }, CTRL.label(id)));
      if (!act) p.append(h('div', { class: 'pop-v' }, CTRL.text(id)));
      const maps = MIDI.mapsFor(id);
      for (const m of maps) p.append(h('div', { class: 'pop-m' }, '◂ ' + MIDI.sigText(m)));
      const row = h('div', { class: 'pop-row' });
      row.append(pbtn('APPRENDRE MIDI', () => { closePop(); MIDI.learnStart(id); }));
      if (extra && extra.slot != null) row.append(pbtn('APPRENDRE LA MOLETTE ' + (extra.slot + 1), () => { closePop(); MIDI.learnStart('slot:' + extra.slot); }));
      if (maps.length) row.append(pbtn('OUBLIER MIDI', () => { closePop(); MIDI.forget(id); toast('AFFECTATION MIDI SUPPRIMÉE'); }));
      if (!act) row.append(pbtn('PAR DÉFAUT', () => { CTRL.reset(id); closePop(); }));
      p.append(row);
      if (extra && extra.more) extra.more(p);
    });
  }
  const pbtn = (label, fn, cls) => { const b = h('button', { class: 'pbtn ' + (cls || '') }, label); press(b, { tap: fn }); return b; };
  // rangée de choix (segment) dans une bulle
  function seg(opts, cur, fn) {
    const r = h('div', { class: 'seg' });
    opts.forEach((o, k) => { const v = o.v != null ? o.v : k; const b = h('button', { class: 'sbtn' + (v === cur ? ' on' : '') }, o.n != null ? o.n : o); press(b, { tap: () => { fn(v); [...r.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); } }); r.append(b); });
    return r;
  }
  let toastT = 0;
  function toast(t) {
    const el = document.getElementById('toast'); if (!el) return;
    el.textContent = t; el.classList.add('vis'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('vis'), 1600);
  }

  // ---------- bandeau MIDI learn ----------
  let lbSig = '';
  function learnBanner() {
    const b = document.getElementById('learn'); const L = MIDI.learning;
    if (!L && !ST.learnMode) { if (lbSig) { b.classList.remove('vis'); lbSig = ''; } return; }
    const no = !navigator.requestMIDIAccess;
    const t = no ? 'MIDI LEARN IMPOSSIBLE ICI : CE NAVIGATEUR N’A PAS LE MIDI (UTILISEZ CHROME SUR ORDINATEUR)'
      : L ? 'MIDI LEARN · ' + CTRL.label(L.target) + ' · BOUGEZ UN BOUTON, UN FADER OU JOUEZ UNE NOTE'
        : 'MODE APPRENTISSAGE · PAGE ' + PAGES.name(PAGES.cur()) + ' · TOUCHEZ UN RÉGLAGE OU UN BOUTON, PUIS BOUGEZ LE CONTRÔLE MIDI';
    const sm = L ? 'TOUCHER ICI POUR ANNULER' : 'TOUCHER ICI POUR SORTIR';
    if (t + sm === lbSig) return; lbSig = t + sm;
    b.classList.add('vis'); b.classList.toggle('mode', !L); b.firstChild.textContent = t; b.lastChild.textContent = sm;
  }

  // ---------- barre du haut ----------
  // ligne 1 : les 8 PAGES (les mêmes que sur le SMC : ⏪ puis ■1–■8) · métronome · mémoire · ⏵ · ∿● (à la volée, tenir) · ● · ↶ · tempo
  // ligne 2 : ce que font les boutons du SMC dans la page, et ▲ ▼ ◀ ▶ ⏩ à toucher (pour jouer sans SMC)
  function topbar() {
    const top = h('header', { class: 'top' });
    const tabs = PAGES.LIST.map((id, k) => {
      const b = key(74, 40, 'tab_8p_off', 'tab_8p_on', PAGES.name(id), { cls: 'pgk', aria: 'Page ' + PAGES.name(id) + ' (■' + (k + 1) + ' sur le SMC)' });
      b.append(h('i', { class: 'navg' }, '■' + (k + 1))); b.dataset.pg = id;
      press(b, { tap: () => PAGES.go(id), tip: () => { const I = PAGES.info(id); return '■' + I.k + ' ' + I.n + ' — sur le SMC : ⏪ puis le carré ■' + I.k + '\n' + I.rows.map((r) => r[0] + ' ' + r[1]).join(' · ') + '\nMOLETTES ' + I.v + ' · FADERS ' + I.f + '\n◀ ▶ ' + I.le + ' / ' + I.ri + ' · ⏩ ' + I.ff; } });
      return b;
    });
    const tr = (n, icon, aria, cls) => key(40, 40, n, null, icon, { cls: 'tr ' + (cls || ''), icon: true, aria });
    const play = tr('tr_play', '▶', 'Lecture / arrêt'), vol = tr('tr_loop', '∿●', 'Enregistrement à la volée : tenir pour enregistrer les gestes, relâcher pour les réentendre', 'rec vol'),
      rec = tr('tr_rec', '●', 'Enregistrement (armé : ▶ ou une note le lance)', 'rec'), und = tr('tr_stop', '↶', 'Annuler');
    press(play, { tap: () => CTRL.fire('playstop'), long: () => menu(play, 'playstop'), id: 'playstop' });
    // métronome : toucher = allumer / éteindre ; appui long = mode et volume
    const met = key(44, 40, 'k_small', 'k_small_on', 'MÉTRO', { cls: 'metk', aria: 'Métronome' });
    press(met, { tap: () => CTRL.fire('metro'), long: () => metroPop(met), id: 'metro' });
    press(vol, { down: () => CTRL.fire('recv', true), up: () => CTRL.fire('recv', false), id: 'recv' });
    press(rec, { tap: () => CTRL.fire('rec'), long: () => menu(rec, 'rec'), id: 'rec' });
    press(und, { tap: () => CTRL.fire('undo'), long: () => menu(und, 'undo'), id: 'undo' });
    const mem = key(54, 40, 'k_small', 'k_small_on', 'MÉMOIRE', { cls: 'memk', aria: 'Mémoire : sons et séquences' });
    press(mem, { tap: () => MEM.open(mem), tip: 'MÉMOIRE : SONS, KITS, PATTERNS (16 du song), SONGS, BOUCLES, AMBIANCES (aussi page RÉGLAGES ■8 du SMC)' });
    // [DJ] écran DJ (platines, pads, crossfader) : toucher = y aller ou revenir à la page en cours
    const djk = key(40, 40, 'k_small', 'k_small_on', 'DJ', { cls: 'djk', aria: 'Écran DJ : platines, pads, crossfader' });
    if (!TB.dj.on) djk.style.display = 'none';   // [MODULE DJ] coupé : pas de touche DJ
    press(djk, { tap: () => { if (ST.tab === 'dj') { const D = PAGES.D[PAGES.cur()]; show(D ? D.sc : 'pistes'); } else show('dj'); }, tip: 'DJ : deux platines (morceaux, vinyle timecode), pads HOT CUE / BOUCLE / ROLL, crossfader, SYNC avec TAMBOUR' });
    // [PADS] écran PADS façon Koala (4 banques de 16 pads)
    const pdk = key(46, 40, 'k_small', 'k_small_on', 'PADS', { cls: 'djk padk', aria: 'Écran SAMPLER : 4 banques de 16 pads (échantillonneur)' });
    press(pdk, { tap: () => { if (ST.tab === 'sampler' || ST.tab === 'pads') { const D = PAGES.D[PAGES.cur()]; show(D ? D.sc : 'pistes'); } else show('sampler'); }, tip: 'SAMPLER : 4 banques de 16 pads, forme d’onde, accordage, matrice 2 × 2 à 8 × 8, clavier (ancien écran PADS : vue PAD › ANCIEN ÉCRAN)' });
    // [PERSO] écran d'interface perso (montré si le rôle le demande)
    const psk = key(50, 40, 'k_small', 'k_small_on', 'PERSO', { cls: 'djk persok', aria: 'Écran PERSO : votre interface' }); psk.style.display = 'none';
    press(psk, { tap: () => { if (ST.tab === 'perso') { const D = PAGES.D[PAGES.cur()]; show(D ? D.sc : 'pistes'); } else show('perso'); } });
    const bpmV = h('span', { class: 'v' }, '120'), bpmK = h('span', { class: 'k' }, 'BPM'), beat = h('i', { class: 'beat' });
    const bpm = h('div', { class: 'bpm lcd', role: 'slider', 'aria-label': 'Tempo' }, bpmK, bpmV, beat, h('div', { class: 'glare' }));
    drag(bpm, () => 'bpm', { range: 400, axis: 'y' });
    // [RÔLES] appui long sur le BPM : choisir le rôle de cet iPad
    { let lt = null; bpm.addEventListener('pointerdown', () => { clearTimeout(lt); lt = setTimeout(() => { if (typeof ROLE === 'undefined') return; pop(bpm, (p) => { p.classList.add('wide'); p.append(h('div', { class: 'pop-t' }, 'RÔLE DE CET iPAD')); const r = h('div', { class: 'pop-row' }); ROLE.list().forEach((R) => r.append(pbtn(R.n, () => { closePop(); ROLE.apply(R.id); }, ROLE.cur() === R.id ? 'on' : ''))); p.append(r, h('div', { class: 'pop-v' }, 'Copier et modifier un rôle : RÉGLAGES › RÔLE.')); }); }, 900); });
      for (const ev of ['pointerup', 'pointercancel', 'pointermove']) bpm.addEventListener(ev, (e) => { if (ev !== 'pointermove' || Math.abs(e.movementY) > 2) clearTimeout(lt); }); }
    const smcLed = h('i', { class: 'smc-led', title: 'SMC-Mixer détecté' });
    // ligne d'aide : page, rôle des rangées, puis les boutons de navigation (touchables)
    const chip = (txt, fn, aria, id) => { const c = h('button', { class: 'lgc', 'aria-label': aria || txt }, txt); press(c, { tap: fn, id, tip: aria || null }); return c; };
    const pgTag = h('span', { class: 'lg-pg' }), rowsT = h('span', { class: 'lg-rows' });
    const cUp = chip('▲', () => PAGES.navFire('up'), 'Piste précédente', 'sel:-1'), cDn = chip('▼', () => PAGES.navFire('dn'), 'Piste suivante', 'sel:+1');
    const trk = h('span', { class: 'lg-trk' });
    const cLe = chip('', () => PAGES.navFire('le'), 'Bouton ◀ du SMC'), cRi = chip('', () => PAGES.navFire('ri'), 'Bouton ▶ du SMC'), lrT = h('span', { class: 'lg-lr' });
    const cFf = chip('', () => PAGES.navFire('ff'), 'Bouton ⏩ du SMC');
    const cLearn = chip('LEARN', () => { ST.learnMode = !ST.learnMode; if (!ST.learnMode && MIDI.learning) MIDI.learnCancel(); }, 'Mode apprentissage MIDI : touchez un réglage ou un bouton, puis bougez le contrôle MIDI ; vos affectations faites sur le SMC ne valent que pour la page');
    const cTip = chip('?', () => { ST.tips = !ST.tips; CTRL.saveSoon(); hideTip(); toast(ST.tips ? 'BULLES D’AIDE : SURVOLEZ OU TOUCHEZ UN BOUTON' : 'BULLES D’AIDE ÉTEINTES'); }, 'Bulles d’aide : allumer ou éteindre');
    const legend = h('div', { class: 'legend lcd' }, pgTag, rowsT, h('div', { class: 'lg-nav' }, cUp, trk, cDn, cLe, lrT, cRi, cFf, cLearn, cTip), h('div', { class: 'glare' }));
    top.append(h('div', { class: 'r1' }, h('div', { class: 'pgtabs', role: 'tablist', 'aria-label': 'Pages (les mêmes sur le SMC : ⏪ puis un carré)' }, ...tabs),
      h('div', { class: 'transport' }, smcLed, met, mem, djk, pdk, psk, play, vol, rec, und, bpm)), legend);
    let lastB = '', lastK = '', lgSig = '';
    const strip = (t) => t.replace(/ ?[◀▶]$/, '');
    U.top = {
      el: top,
      frame(now) {
        const cur = PAGES.cur(), pick = PAGES.anyMode();
        tabs.forEach((b, k) => { b.setOn(PAGES.LIST[k] === cur); b.classList.toggle('pick', pick); });
        smcLed.classList.toggle('on', MIDI.smcSeen);
        djk.setOn(ST.tab === 'dj'); pdk.setOn(ST.tab === 'pads' || ST.tab === 'sampler'); psk.setOn(ST.tab === 'perso'); play.classList.toggle('lit', typeof NET !== 'undefined' && NET.remote ? !!NET.distant.lecture : !!TB.playing);
        // télécommande : la lecture de l'autre iPad
        vol.classList.toggle('lit', !!ST.recHold); met.setOn(!!ST.metro.mode);
        met.classList.toggle('tick', !!ST.metro.mode && TB.playing && now - U.beat < 90); TB.metro.rec(ST.rec || ST.recHold);
        rec.classList.toggle('lit', !!ST.rec); rec.classList.toggle('blink', !!ST.rec && !TB.playing);
        const b = String(Math.round(TB.S.bpm)); if (b !== lastB) { bpmV.textContent = b; lastB = b; }
        { const lk = typeof LINK !== 'undefined' ? LINK.badge : ''; const t = lk || 'BPM'; if (bpmK.textContent !== t) { bpmK.textContent = t; bpm.classList.toggle('link', !!lk); } }
        { const sl = TB.bank.slot, pd = TB.bank.pending, t = pd >= 0 ? 'S' + (sl >= 0 ? sl + 1 : '–') + '→' + (pd + 1) : sl >= 0 ? 'BPM·S' + (sl + 1) : 'BPM'; if (t !== lastK) { bpmK.textContent = t; lastK = t; } bpmK.classList.toggle('pend', pd >= 0); }
        beat.classList.toggle('on', TB.playing && now - U.beat < 90);
        // ligne d'aide
        const I = PAGES.info(), same = strip(I.le) === strip(I.ri);
        const sig = [cur, I.rows.join(), I.v, I.f, I.le, I.ri, I.ff, ST.sel, TB.NAMES[ST.sel]].join('|');
        if (sig !== lgSig) {
          lgSig = sig; pgTag.textContent = '■' + I.k + ' ' + I.n;
          rowsT.textContent = I.rows.filter((r) => r[1]).map((r) => r[0] + ' ' + r[1]).join(' · ') + ' · MOLETTES ' + I.v + ' · FADERS ' + I.f;
          trk.textContent = 'T' + (ST.sel + 1) + ' ' + TB.NAMES[ST.sel];
          if (same) { cLe.textContent = '◀'; cRi.textContent = '▶'; lrT.textContent = strip(I.le); lrT.hidden = false; }
          else { cLe.textContent = '◀ ' + strip(I.le); cRi.textContent = '▶ ' + strip(I.ri); lrT.hidden = true; }
          cFf.textContent = '⏩ ' + I.ff; cFf.hidden = !I.ff;
        }
        cLe.classList.toggle('on', I.leOn); cRi.classList.toggle('on', I.riOn); cFf.classList.toggle('on', I.ffOn); cLearn.classList.toggle('on', !!ST.learnMode); cTip.classList.toggle('on', !!ST.tips);
        banner(now); modePop();
      }
    };
    return top;
  }
  function metroPop(anchor) {
    pop(anchor, (p) => {
      const M = ST.metro, set = () => { TB.metro.set(M); CTRL.saveSoon(); };
      p.append(h('div', { class: 'pop-t' }, 'MÉTRONOME'),
        h('div', { class: 'pop-k' }, 'QUAND'), seg([{ n: 'ARRÊT', v: 0 }, { n: 'TOUJOURS', v: 1 }, { n: 'EN ENREGISTREMENT', v: 2 }], M.mode, (v) => { M.mode = v; if (v) M.pref = v; set(); }),
        h('div', { class: 'pop-k' }, 'VOLUME'), seg([{ n: 'BAS', v: 0.25 }, { n: 'MOYEN', v: 0.5 }, { n: 'FORT', v: 0.8 }, { n: 'MAX', v: 1 }], M.vol, (v) => { M.vol = v; set(); TB.metro.test(); }),
        h('div', { class: 'pop-v' }, 'Clic sur chaque temps, plus aigu sur le premier temps de la mesure. Il ne passe ni dans les effets ni dans l’export WAV. SHIFT + ▶ l’allume ou l’éteint aussi.'));
    });
  }
  // choix de la page sur le SMC (⏪ puis un carré) : l'écran montre les 8 carrés et leurs pages
  let mpEl = null, mpSig = '';
  function modePop() {
    if (!mpEl) { mpEl = h('div', { class: 'mode-pop lcd', role: 'status', 'aria-live': 'polite' }); U.app.append(mpEl); }
    const on = PAGES.anyMode(); mpEl.classList.toggle('vis', on); if (!on) { mpSig = ''; return; }
    const cur = PAGES.cur(); if (cur === mpSig) return; mpSig = cur; mpEl.textContent = '';
    mpEl.append(h('div', { class: 'mp-t' }, 'SMC · CHOISISSEZ LA PAGE : APPUYEZ SUR UN CARRÉ ■ (⏪ ANNULE)'),
      h('div', { class: 'mp-g' }, ...PAGES.LIST.map((id, k) => h('div', { class: 'mp-c' + (id === cur ? ' cur' : '') }, h('b', {}, '■' + (k + 1)), h('span', {}, PAGES.name(id))))));
  }
  // bandeau de l'enregistrement à la volée
  let banEl = null, banSig = '';
  function banner() {
    if (!banEl) { banEl = h('div', { class: 'layer-ban lcd', role: 'status' }); U.app.append(banEl); }
    const t = ST.recHold ? '● ENREGISTREMENT À LA VOLÉE · RELÂCHEZ POUR RÉENTENDRE' : '';
    if (t !== banSig) { banSig = t; banEl.textContent = ''; banEl.append(h('b', {}, t)); }
    banEl.classList.toggle('vis', !!t); banEl.classList.toggle('rec', !!t);
  }
  function show(tab) {
    if (!U.screens[tab]) return;
    const prev = ST.tab; if (prev !== tab && U.screens[prev] && U.screens[prev].exit) U.screens[prev].exit();
    ST.tab = tab; for (const k in U.screens) U.screens[k].el.classList.toggle('hidden', k !== tab);
    closePop(); if (U.screens[tab] && U.screens[tab].enter) U.screens[tab].enter();
    if (typeof PAGES !== 'undefined') PAGES.fromScreen(tab);   // la page (et le SMC) suit l'écran
  }

  // ---------- boucle ----------
  function onEngine(e) {
    if (e.type === 'pos') { CTRL.onPos(e); U.q.push(e); }
    else if (e.type === 'slot') { if (e.swap) { CTRL.applyMutes(); U.kitRev++; } U.dirty = true; }
    else if (e.type === 'hit' || e.type === 'on' || e.type === 'beat') { U.q.push(e); if (e.arp) CTRL.recordArp(e); }
    else if (e.type === 'kit') U.kitRev++;
    else if (e.type === 'pfx') U.dirty = true;
    if (U.q.length > 4000) U.q.splice(0, U.q.length - 2000);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (U.drawPause) return;   // [TEST] affichage coupé par l’essai « écran par accoups » (RÉGLAGES › DÉVELOPPEUR)
    if (TB.ctx) {
      const ct = TB.ctx.currentTime - (TB.ctx.outputLatency || 0);
      if (U.q.length) {
        const keep = [];
        for (const e of U.q) {
          if (e.t > ct) { keep.push(e); continue; }
          if (e.type === 'pos') ST.pos[e.v] = e.pos;
          else if (e.type === 'beat') U.beat = now;
          else ST.flash[e.v] = now;
        }
        U.q = keep;
      }
    }
    if (!TB.playing && ST.pos[0] !== -1) ST.pos.fill(-1);
    if (typeof QUATRE !== 'undefined') QUATRE.check();   // [MODE 4 PISTES] portrait ou paysage
    U.top.frame(now);
    const s = U.screens[ST.tab]; if (s) s.frame(now);
    // CLAVIER ÉPINGLÉ : bandeau du kit sous l'écran en cours (pas sur l'écran CLAVIER, ni sur une vue du sampler qui a déjà son clavier)
    const pin = !!ST.kbPin && ST.tab !== 'clavier' && !(ST.tab === 'sampler' && U.screens.sampler && U.screens.sampler.aClavier());
    if (pin !== U.pinOn) { U.pinOn = pin; U.main.classList.toggle('avec-bande', pin); if (!pin) U.bande.stopAll(); }
    if (pin) U.bande.sync();
    learnBanner();
    U.dirty = false; MIDI.syncLeds();
  }

  // ---------- démarrage ----------
  async function start() {
    const ov = document.getElementById('start');
    // [TÉLÉCOMMANDE] aucun son ici : le moteur audio ne démarre pas ; seul le MIDI s'ouvre (les gestes partent vers l'autre iPad)
    if (typeof NET !== 'undefined' && NET.remote) {
      ov.classList.add('gone'); setTimeout(() => ov.remove(), 600);
      if (navigator.requestMIDIAccess && localStorage.getItem('tambour5.midi') !== 'non') await MIDI.enable();
      toast(NET.pret() ? 'TÉLÉCOMMANDE · AUCUN SON ICI · VOS GESTES PARTENT PAR MIDI' : 'TÉLÉCOMMANDE · AUCUNE SORTIE MIDI · RÉGLAGES › MIDI › PILOTER PAR'); return;
    }
    ov.querySelector('.st2').textContent = 'DÉMARRAGE DU MOTEUR…';
    try {
      // [NIVEAU] la mesure de l'iPad se fait hors ligne, sans son, avant le moteur : on ne la coupe pas au milieu
      if (typeof MODULES !== 'undefined' && MODULES.attendre) { ov.querySelector('.st2').textContent = 'MESURE DE L’iPAD…'; await MODULES.attendre(); ov.querySelector('.st2').textContent = 'DÉMARRAGE DU MOTEUR…'; }
      // [CACHE] tampon réellement accordé la fois précédente : s'il était trop court, on démarre directement allégé.
      // La qualité est relue par le moteur au moment de TB.init() (04-audio.js) : aucun rechargement n'est nécessaire.
      try {
        const vu = parseFloat(localStorage.getItem('tambour5.tampon.vu'));
        const ms0 = TAMPON_MS[TB.latency.get()] || 0;
        if (ms0 >= TAMPON_MIN_MS && vu >= 0 && vu < TAMPON_MIN_MS && TB.qualite.idx() !== 0) {
          TB.qualite.set(0);
          if (typeof DEV !== 'undefined') DEV.note('son', 'tampon vu ' + vu.toFixed(1) + ' ms : démarrage en qualité BASSE (24 kHz)');
        }
      } catch (e) { /* rien */ }
      // [TAMPON] la préférence se pose SESSION INACTIVE, avant toute activation (QA1631). WebKit l'écrase de toute façon
      // à l'ouverture du contexte (128 échantillons) : c'est la demande FORCÉE d'après qui emporte la décision.
      ov.querySelector('.st2').textContent = 'RÉGLAGE DU TAMPON…';
      await tampon();
      // [MODULE DJ] la session iOS démarre TOUJOURS en lecture seule : au repos en « enregistrement + lecture », iOS
      // peut router vers le récepteur (absent sur iPad : plus de son) et le mode silencieux coupe le haut-parleur ;
      // au casque, le son reste audible, et débrancher interrompt la lecture.
      // L'entrée ne s'ouvre qu'au moment où une platine en a besoin (djSess(1) avant l'ouverture, tcOpen côté natif).
      if (TB.dj.on) { const NP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif; if (NP && NP.djSession) await NP.djSession({ rec: false }).catch(() => {}); }
      if (navigator.audioSession) try { navigator.audioSession.type = TB.dj && TB.dj.sessionType ? TB.dj.sessionType() : 'playback'; } catch (e) { /* rien */ }
      ov.querySelector('.st2').textContent = 'DÉMARRAGE DU MOTEUR…';
      await TB.init();
      if (TB.ctx.state !== 'running') await TB.ctx.resume().catch(() => {});
    } catch (e) { ov.querySelector('.st2').textContent = 'ERREUR AUDIO : ' + e.message; return; }
    // [TAMPON] WebKit pose SA préférence (128 échantillons) à l'ouverture du contexte : on relit le tampon RÉEL et,
    // s'il n'a pas suivi, on FORCE une reconfiguration de l'E/S (désactivation + réactivation de la session).
    // Si même forcé il reste sous TAMPON_MIN_MS, le moteur repart en 24 kHz (qualité BASSE) au prochain lancement.
    tampon().then((r) => {
      let ms = 0; try { ms = TAMPON_MS[TB.latency.get()] || 0; } catch (e) { /* rien */ }
      if (ms && r && r.tamponMs != null && r.tamponMs < ms * 0.95) setTimeout(() => tampon(true, true), 1500);
    });
    setTimeout(() => tampon(), 1500);
    TB.ctx.addEventListener('statechange', () => { if (TB.ctx.state === 'running') setTimeout(tampon, 400); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => { tampon(); sessFix(); }, 600); });
    // [MODULE DJ] filet : iOS peut rester en « enregistrement » alors qu'aucune entrée ne sert (haut-parleur muet,
    // son seulement au casque). On vérifie une fois le moteur lancé, puis à chaque retour dans l'app.
    setTimeout(sessFix, 1200);
    economie();
    ov.classList.add('gone'); setTimeout(() => ov.remove(), 600);
    if (navigator.requestMIDIAccess && localStorage.getItem('tambour5.midi') !== 'non') MIDI.enable();
    if (typeof ROLE !== 'undefined' && ROLE.proposer) setTimeout(() => ROLE.proposer(), 700);   // [NIVEAUX] iPad de niveau B : proposer 4 PISTES
  }
  // [MODULE DJ] filet de sécurité : une session restée en « enregistrement + lecture » sans entrée ouverte n'a pas de
  // sortie utile sur iPad (le récepteur n'existe pas) : le son ne sort qu'au casque et le mode silencieux le coupe.
  // On ne touche à rien si une entrée sert, ni si la sortie est déjà un appareil externe (platine, casque, ligne).
  function sessFix() {
    const NP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
    if (!NP || !NP.audioRoute || !NP.djSession || !TB.dj.on || TB.dj.inputOn) return Promise.resolve(null);
    return NP.audioRoute().then((r) => {
      if (!r || !/PlayAndRecord/.test(String(r.category))) return null;
      const outs = (r.outputs || []).map((o) => String((o && o.type) || ''));
      const usb = (r.available || []).some((i) => /USB/i.test(String((i && i.type) || '')));
      const recv = !outs.length || outs.includes('Receiver') || (outs.includes('Speaker') && !usb);
      if (!recv) return null;
      if (typeof DEV !== 'undefined') DEV.note('son', 'session « ' + r.category + ' » sans entrée ni sortie : retour en lecture');
      return NP.djSession({ rec: false }).then(() => {
        if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch (e) { /* rien */ }
        tampon();
      });
    }).catch(() => null);
  }
  // [TAMPON] le tampon de sortie d'iOS suit RÉGLAGES › AUDIO › LATENCE. Le moteur web d'iOS 15 impose sinon 128 échantillons
  // (2,9 ms) : trop court pour un vieil iPad, le son décroche en rafale et sonne saturé. Le module natif fait la demande à iOS.
  // « force » : iOS n'applique la préférence qu'à une reconfiguration de l'E/S : le natif désactive puis réactive la session.
  // « repli » : si même forcé le tampon reste sous TAMPON_MIN_MS, qualité BASSE (24 kHz) au prochain lancement, une seule fois.
  const TAMPON_MS = { min: 0, normale: 6, stable: 12, large: 23 }, TAMPON_MIN_MS = 8;
  U.tamponInfo = null;
  function tampon(force, repli) {
    const NP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
    if (!NP || !NP.audioBuffer) return Promise.resolve(null);
    let ms = 0; try { ms = TAMPON_MS[TB.latency.get()] || 0; } catch (e) { /* rien */ }
    return NP.audioBuffer({ ms, force: !!force }).then((r) => {
      U.tamponInfo = { demande: ms, obtenu: r && r.tamponMs, frequence: r && r.frequence };
      if (typeof DEV !== 'undefined') DEV.note('son', 'tampon demandé ' + (ms || 'par iOS') + (ms ? ' ms' : '') + (force ? ' · FORCÉ' : '') + ' · obtenu ' + (r && r.tamponMs != null ? r.tamponMs.toFixed(1) + ' ms' : '?'));
      // [CACHE] le tampon réellement accordé est gardé pour le prochain démarrage : le décider avant TB.init()
      // évite tout rechargement (voir la lecture du cache dans start()).
      if (TB.ctx && TB.ctx.state === 'running' && r && r.tamponMs != null) {
        try { localStorage.setItem('tambour5.tampon.vu', String(r.tamponMs)); } catch (e) { /* rien */ }
      }
      // [REPLI] iOS n'a pas accordé un tampon tenable même forcé : qualité BASSE (24 kHz) pour le PROCHAIN démarrage.
      // Pas de rechargement : la session en cours reste telle quelle, le moteur relira la qualité au prochain TB.init().
      if (repli && force && ms >= TAMPON_MIN_MS && r && r.tamponMs != null && r.tamponMs < TAMPON_MIN_MS) {
        try {
          TB.qualite.set(0);
          if (typeof DEV !== 'undefined') DEV.note('son', 'tampon refusé par iOS : prochain démarrage en qualité BASSE (24 kHz)');
          if (!U.tamponAverti) { U.tamponAverti = 1; toast('TAMPON REFUSÉ PAR iOS : RELANCEZ L’APP, ELLE DÉMARRERA ALLÉGÉE (24 KHZ)'); }
        } catch (e) { /* rien */ }
      }
      return r;
    }).catch(() => null);
  }
  // mode économie d'énergie : la puce ralentit, le son peut craquer sur les iPad anciens
  function economie() {
    const NP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
    if (!NP || !NP.devInfo) return;
    NP.devInfo().then((d) => { if (d && d.economieEnergie) setTimeout(() => toast('MODE ÉCONOMIE D’ÉNERGIE ALLUMÉ : LE SON PEUT CRAQUER'), 1500); }).catch(() => {});
  }
  function boot() {
    U.app = document.getElementById('app');
    CTRL.loadUI(); CTRL.applyEcran();
    try { TB.restoreLocal(); } catch (e) { console.warn(e); }
    if (TB.S.midi.mode === 0) TB.S.midi.target = ST.sel;
    CTRL.applyMutes();
    if (ST.light) document.body.classList.add('leger');
    // [TEST] sans surcouches 3D (RÉGLAGES › DÉVELOPPEUR) : le réglage est gardé d'un lancement à l'autre
    try { document.documentElement.classList.toggle('sans-deco', localStorage.getItem('tambour5.sansdeco') === 'oui'); } catch (e) { /* rien */ }
    document.body.classList.toggle('barre-bas', ST.barBas !== false);   // pages et transport en bas, comme sur le SMC-Mixer
    preload(['tab_seq_on.png', 'tab_8p_off.png', 'tab_reg_on.png', 'smc_ecr_off.png', 'smc_br_on.png', 'k_edit_on.png', 'k_mute_on.png', 'k_solo_on.png', 'k_rec_on.png', 'k_sel_on.png',
      'k_small_on.png', 'key_wide_on.png', 'pad_warm.png', 'pad_red.png', 'sq_on.png', 'sq_acc.png', 'sq_dim.png', 'sq_off.png', 'bulb_on.png', 'fader_sel.png']);
    const main = h('main', { class: 'screen' });
    U.app.prepend(topbar(), main);
    U.screens.pistes = PISTES.build(); U.screens.seq = SEQ.build(); U.screens.clavier = KEYS.build(); U.screens.effets = EFFETS.build(); U.screens.pas = PAS.build(); U.screens.reglages = REG.build(); if (TB.dj.on) U.screens.dj = DJUI.build();   // [MODULE DJ] coupé : pas d'écran DJ
    U.screens.pads = PADS.build(); U.screens.perso = PERSO.build();
    U.screens.sampler = SAMPLER.build();   // [NOUVELLE INTERFACE] sampler bâti avec les composants du kit
    for (const k in U.screens) main.append(U.screens[k].el);
    // [NOUVELLE INTERFACE] bandeau CLAVIER ÉPINGLÉ (composant clavier du kit) : joue la piste choisie, sous tous les écrans
    U.main = main; U.bande = KIT.clavier({ piste: () => (ST.tab === 'sampler' ? SAMPLER.piste() : ST.sel) }); U.pinOn = false; main.append(KIT.dalle('kit-bande', U.bande.el));
    if (typeof CRT !== 'undefined') CRT.apply();   // style d'écran CRT 80 (calques posés sur l'écran d'édition)
    ST.layer = 'mix'; ST.shift = 0; ST.recHold = 0; ST.learnMode = false;
    if (ST.metro) TB.metro.set(ST.metro);
    PAGES.init();   // la page d'avant, son écran et ce que font les boutons du SMC
    if (typeof ROLE !== 'undefined') ROLE.boot();   // [RÔLES] pages, boutons et écran de départ de cet iPad
    if (typeof MODULES !== 'undefined' && MODULES.mesureAuto) MODULES.mesureAuto();   // [NIVEAU] mesure de l'iPad, une fois, sans son
    fit();
    // la rotation de l'iPad déclenche une rafale de « resize » : on regroupe (90 ms) au lieu de recalculer à chaque événement
    let fitT = 0; window.addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fit, 90); });
    TB.on(onEngine);
    ST.listeners.push((what) => { U.dirty = true; if (what === 'all') U.kitRev++; });
    // tout geste relance l'audio si le navigateur l'a mis en pause ; un tap hors d'une bulle la ferme
    U.app.addEventListener('pointerdown', (e) => {
      if (TB.ctx && TB.ctx.state !== 'running' && !(typeof NET !== 'undefined' && NET.remote)) TB.ctx.resume().catch(() => {});
      if (popEl && !popEl.contains(e.target)) closePop();
    }, true);
    SONS.dropZone(U.app); tipsInit();   // fichiers ou dossier glissés sur l'écran → banque d'échantillons sur la piste choisie
    document.getElementById('learn').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (MIDI.learning) MIDI.learnCancel(); else ST.learnMode = false; });
    document.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { closePop(); if (MIDI.learning) MIDI.learnCancel(); else ST.learnMode = false; }
      else if (e.code === 'Space') { e.preventDefault(); CTRL.fire('playstop'); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); CTRL.fire(e.shiftKey ? 'redo' : 'undo'); }
      else if (!e.metaKey && !e.ctrlKey && !e.altKey && /^Digit[1-8]$/.test(e.code)) PAGES.go(PAGES.LIST[+e.code.slice(5) - 1]);   // touches 1–8 = pages
    });
    window.addEventListener('blur', () => { if (ST.recHold) CTRL.fire('recv', false); });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('pagehide', () => { TB.save(); CTRL.saveUI(); try { MIDI.ledsOff(); } catch (e) { /* rien */ } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { TB.save(); CTRL.saveUI(); } });
    const ov = document.getElementById('start');
    ov.addEventListener('pointerup', start, { once: true });
    requestAnimationFrame(frame);
  }
  return Object.assign(U, { h, img, key, press, drag, pop, closePop, menu, pbtn, seg, toast, local, show, boot, hideTip, fit, tampon });
})();
