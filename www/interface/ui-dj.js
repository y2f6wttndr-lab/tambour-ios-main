/* TAMBOUR·5 — interface : écran DJ (bouton DJ de la barre du bas). Le moteur est dans sources/moteur/25-dj.js (TB.dj).
 * Formes d'onde à la Serato : les deux platines défilent sous une tête de lecture fixe (graves rouges, médiums verts, aigus bleus),
 *   grille des temps, hot cues numérotés, boucle en surbrillance ; sous chaque platine, le morceau entier (toucher = aller à cet endroit).
 * Chaque platine : CHARGER un morceau (MP3, WAV, AAC…), INTERNE (▶ CUE, pitch) ou VINYLE (la platine USB et son vinyle timecode),
 *   SYNC (la platine suit TAMBOUR), volume, et 8 pads : HOT CUE (toucher = poser, puis sauter ; appui long = effacer), BOUCLE (1/8 → 16 temps),
 *   ROLL (boucle tant que le pad est tenu, puis la lecture reprend comme si de rien n'était).
 * Centre : TAMBOUR SUIT A / B (le séquenceur prend le tempo et les temps de la platine), écarts de tempo et de phase, crossfader
 *   (courbe réglable en continu, de DOUCE à SCRATCH, et inversion HAMSTER : les deux sont apprenables au MIDI ; le Mixfader s'y
 *   branche par LEARN), ENTRÉE (choix de l'entrée audio, calibrage du timecode).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const DJUI = (() => {
  'use strict';
  const { h, key, press, drag, pop, closePop, pbtn, seg, toast, clamp } = UI;
  const AB = 'AB', COLS = ['#E8343B', '#F28C28', '#F5D03B', '#46C35A', '#33C8D8', '#3F7CF0', '#9B5CF0', '#E85CB4'];
  const GM = [null, null];   // [GRILLE] ouverture de la bulle de grille de chaque platine (touche GRILLE ou action MIDI djgrid:k)
  // une bulle ouverte est fermée par le premier toucher hors d'elle (ui-base) : on retient son état AVANT ce toucher pour que
  // la touche GRILLE puisse servir à la refermer (sans ce cliché, le toucher fermerait la bulle puis la rouvrirait aussitôt)
  const POPG = [null, null], OUVG = [false, false];
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pointerdown', () => {
    for (let i = 0; i < 2; i++) OUVG[i] = !!(POPG[i] && POPG[i].isConnected);
  }, true);
  const PMODES = ['HOT CUE', 'BOUCLE', 'ROLL', 'PATTERNS', 'CLAVIER', 'FX', 'COUCHES'], SRCS = ['MORCEAU', 'VINYLE', 'THRU', 'TAMBOUR'];
  const PREF = 'tambour5.dj.v1';
  // [VINYLE] app iPad : le timecode est lu par le module natif (entrée USB en stéréo, sans le traitement de la voix de WebKit)
  (() => {
    const NP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
    if (!TB.dj.on || !NP || !NP.tcStart || !NP.addListener || !TB.dj.useNative) return;   // [MODULE DJ] coupé : ni timecode ni platine USB
    try { NP.addListener('tc', (e) => TB.dj.ext(e)); NP.addListener('tcerr', (e) => TB.dj.extErr(e)); } catch (e) { return; }
    // platine branchée : la page passe en « play-and-record » pour que le module natif ramène le son sur le haut-parleur
    if (NP.usbState) { try { NP.addListener('usb', (e) => TB.dj.setUsbOut(!!(e && e.on))); } catch (e) { /* rien */ }
      NP.usbState().then((r) => TB.dj.setUsbOut(!!(r && r.on)), () => {}); }
    // ancienne app sans cette fonction : on retombe sur l'entrée de la page (fallback)
    const old = (e) => e && (e.code === 'UNIMPLEMENTED' || /not implemented|unimplemented|n.est pas implément/i.test(e.message || ''));
    TB.dj.useNative({
      start: (o) => NP.tcStart(o).then((r) => ({ ok: true, label: r.input, ch: r.channels }), (e) => ({ ok: false, err: (e && e.message) || String(e), fallback: old(e) })),
      stop: () => NP.tcStop().catch(() => {}),
      set: (o) => NP.tcSet(o).catch(() => {}),
    });
  })();
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch (e) { return {}; } })();
  const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) { /* rien */ } };
  const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
  const fr = (x, d) => x.toFixed(d).replace('.', ',');
  const lenTxt = (b) => (b < 1 ? '1/' + Math.round(1 / b) : String(b));

  // ---------- une platine : en-tête, source, transport, réglages, pads ----------
  // une molette : glisser = régler, MIDI learn quand le mode apprentissage est ouvert
  const knob = (id, lab) => {
    const rot = h('div', { class: 'rotor' }, h('i')), kn = h('div', { class: 'k62' }, UI.img('knob.png', '', ''), rot), v = h('span', { class: 'kv' });
    drag(kn, () => id, { range: 170 });
    const el = h('div', { class: 'kfil' }, kn, h('div', {}, h('span', { class: 'kl' }, lab), v));
    let last = ''; el.sync = () => { const x = CTRL.get01(id), t = CTRL.text(id); if (t + x === last) return; last = t + x; rot.style.transform = 'rotate(' + (-135 + 270 * x).toFixed(1) + 'deg)'; v.textContent = t; };
    return el;
  };
  function deck(k) {
    const D = () => TB.dj.deck(k);
    const file = h('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.aif,.aiff,.m4a,.aac,.flac,.ogg', style: 'display:none' });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0]; file.value = ''; if (!f) return;
      toast('PLATINE ' + AB[k] + ' · ANALYSE DE « ' + f.name.toUpperCase() + ' »…');
      try { const r = await TB.dj.load(k, await f.arrayBuffer(), f.name.replace(/\.[^.]+$/, '')); toast('PLATINE ' + AB[k] + ' · ' + (r.bpm ? fr(r.bpm, 2) + ' BPM' : 'TEMPO NON TROUVÉ') + ' · ' + fmtT(r.dur)); }
      catch (e) { toast('LECTURE IMPOSSIBLE : FORMAT NON PRIS EN CHARGE PAR CET APPAREIL'); }
    });
    const nm = h('div', { class: 'dj-nm' }, 'PLATINE ' + AB[k] + ' · VIDE'), sub = h('div', { class: 'dj-sub' }, '');
    // [GRILLE] le nombre est le tempo RÉELLEMENT ENTENDU (interprétation ×2 / ½ comprise) ; la ligne dessous dit la confiance
    // de l'analyse (point vert / orange / rouge + « 82 % ») ou « BPM ? » quand le tempo reste inconnu
    const bpmN = h('span', { class: 'dj-bpmn' }, '—'), bpmDot = h('i', { class: 'dj-cdot' }), bpmPct = h('span', { class: 'dj-bpct' }, '');
    const bpm = h('div', { class: 'dj-bpm lcd' }, bpmN, h('span', { class: 'dj-bpms' }, bpmDot, bpmPct));
    const load = key(84, 40, 'k_sel', 'k_sel_on', 'CHARGER', { aria: 'Charger un morceau sur la platine ' + AB[k] });
    // CHARGER : au choix, un fichier ou une boucle enregistrée (MÉMOIRE › BOUCLES)
    press(load, { tap: () => pop(load, async (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'CHARGER SUR LA PLATINE ' + AB[k]), h('div', { class: 'pop-row' }, pbtn('UN FICHIER (MP3, WAV…)', () => { UI.closePop(); file.click(); })));
      // SONGS (MÉMOIRE › SONGS) : le projet est remplacé, la platine passe en TAMBOUR (pads = les 16 patterns)
      const sbox = h('div', { class: 'pop-row' }); p.append(h('div', { class: 'pop-s' }, 'SONGS (LE LIVE DE TAMBOUR SUR CETTE PLATINE)'), sbox);
      let SL = []; try { SL = await TB.lib.list('song'); } catch (e) { /* rien */ }
      if (!SL.length) sbox.append(h('div', { class: 'pop-v' }, 'Aucun song : MÉMOIRE › SONGS pour en enregistrer.'));
      SL.slice(0, 24).forEach((x) => sbox.append(pbtn(x.name + (x.bpm ? ' · ' + x.bpm : ''), async () => { UI.closePop();
        try { await TB.lib.load('song', x.name); UI.kitRev++; CTRL.applyMutes(); CTRL.emit('state', 'all'); TB.dj.src(k, 3); toast('PLATINE ' + AB[k] + ' · SONG ' + x.name + ' · PADS = SES 16 PATTERNS'); } catch (e) { toast('CHARGEMENT IMPOSSIBLE : ' + e.message); } })));
      const box = h('div', {}); p.append(h('div', { class: 'pop-s' }, 'BOUCLES ENREGISTRÉES'), box);
      let L = []; try { L = await TB.boucles.list(); } catch (e) { /* rien */ }
      if (!L.length) { box.append(h('div', { class: 'pop-v' }, 'Aucune boucle : MÉMOIRE › BOUCLES pour en enregistrer pendant la lecture.')); return; }
      const row = h('div', { class: 'pop-row' }); box.append(row);
      L.slice(0, 24).forEach((b) => row.append(pbtn(b.name, async () => { UI.closePop(); const r = await TB.boucles.toDeck(k, b.id); if (r) toast('PLATINE ' + AB[k] + ' · ' + b.name); })));
    }) });
    const srcBox = h('div', { class: 'dj-src' });
    const play = key(52, 40, 'k_sel', 'k_sel_on', '▶', { icon: true, aria: 'Lecture platine ' + AB[k] }), cue = key(52, 40, 'k_sel', 'k_sel_on', 'CUE', { aria: 'Cue platine ' + AB[k] }),
      syn = key(60, 40, 'k_sel', 'k_sel_on', 'SYNC', { aria: 'SYNC : la platine ' + AB[k] + ' suit le tempo et les temps de TAMBOUR' }),
      fxk = key(48, 40, 'k_sel', 'k_sel_on', 'FX', { aria: 'Envoyer la platine ' + AB[k] + ' dans les effets STRAWBERRY / VANILLA' });
    press(fxk, { tap: () => { TB.dj.fx(k); toast('PLATINE ' + AB[k] + (TB.dj.deck(k).fx ? ' → EFFETS STRAWBERRY / VANILLA' : ' : SANS EFFETS')); } });
    press(play, { tap: () => CTRL.fire('djplay:' + k), id: 'djplay:' + k }); press(cue, { tap: () => CTRL.fire('djcue:' + k), id: 'djcue:' + k }); press(syn, { tap: () => CTRL.fire('djsync:' + k), id: 'djsync:' + k });
    // [GRILLE] ×1 / ×2 / ½ de l'interprétation en cours, dans le coin de la touche SYNC (info.mult)
    const synM = h('i', { class: 'dj-kmult' }, ''); syn.append(synM);
    const kp = knob('dj:pitch:' + k, 'PITCH'), kv = knob('dj:vol:' + k, 'VOLUME');
    const modeBox = h('div', { class: 'dj-pm' });
    const pads = [], padBox = h('div', { class: 'dj-pads' }); let padConf = -1;
    for (let i = 0; i < 16; i++) {
      const b = h('button', { class: 'dj-pad', 'aria-label': 'Pad ' + (i + 1) + ' platine ' + AB[k] }, h('b', {}, String(i + 1)), h('span', {}, ''));
      // FX : la hauteur du doigt sur le pad règle l'intensité de l'effet (en haut = fort)
      b.addEventListener('pointermove', (e) => { if (D().pm !== 5 || !e.buttons) return; const r = b.getBoundingClientRect(); TB.pfx.set(i, null, clamp(1 - (e.clientY - r.top) / r.height)); });
      // PATTERNS : toucher = lancer (au lâcher), appui long = enregistrer le pattern en cours ici (deux appuis longs si le pad est plein)
      press(b, { down: () => { b._long = false; if (D().pm !== 3) CTRL.fire('djpad:' + k + ':' + i, true); },
        up: () => { if (D().pm === 3) { if (!b._long) CTRL.fire('djpad:' + k + ':' + i, true); return; } CTRL.fire('djpad:' + k + ':' + i, false); }, id: 'djpad:' + k + ':' + i,
        long: () => { b._long = true;
          if (D().pm === 3) { const full = !!TB.bank.list[i]; if (full && padConf !== i && TB.bank.slot !== i) { padConf = i; toast('PATTERN ' + (i + 1) + ' PLEIN · APPUI LONG ENCORE POUR REMPLACER'); return; } padConf = -1; TB.bank.store(i); toast('PATTERN EN COURS → ' + (i + 1)); return; } if (D().pm === 0 && D().cues[i] != null) { TB.dj.cueClear(k, i); toast('HOT CUE ' + (i + 1) + ' EFFACÉ'); } } });
      pads.push(b); padBox.append(b);
    }
    // COUCHES : la matrice 8×8 (rangée = piste, colonne = couche, 1 = BASE) ; toucher = ON / OFF selon LANCEMENT ; FILL tenu = couches « FILL »
    const lays = [], layGrid = h('div', { class: 'dj-lay' }), fillK = key(70, 30, 'k_sel', 'k_sel_on', 'FILL', { aria: 'Tenir pour jouer les couches FILL' });
    press(fillK, { down: () => { TB.couches.fill(true); fillK.setOn(true); }, up: () => { TB.couches.fill(false); fillK.setOn(false); } });
    for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) { const b = h('button', { class: 'dj-lc', 'aria-label': 'Piste ' + (r + 1) + ' couche ' + (q + 1) }, q ? '' : 'T' + (r + 1)); b.style.setProperty('--c', COLS[r]);
      press(b, { tap: () => { TB.couches.toggle(r, q); TB.save(); } }); lays.push(b); layGrid.append(b); }
    const layBox = h('div', { class: 'dj-layb' }, layGrid, fillK); layBox.style.display = 'none';
    // forme d'onde du morceau entier (dessinée une fois au chargement) : toucher = aller à cet endroit
    const ov = h('canvas', { class: 'dj-ov', width: 520, height: 26 }), ovx = ov.getContext('2d'); let ovImg = null, ovSig = '', ovGrid = null;
    // vue d'ensemble : un appui va à cet endroit, AIMANTÉ sur la grille (le glissé de la grande forme d'onde, lui, reste brut)
    ov.addEventListener('pointerdown', (e) => { const d = D(); if (!d.n) return; const r = ov.getBoundingClientRect(); TB.dj.seekQ(k, clamp((e.clientX - r.left) / r.width) * d.dur); });
    // BPM : saisie fine, TAP, flèches de calage ; l'avertissement apparaît quand le tempo n'a pas été trouvé.
    // Chaque touche porte un nom CTRL (règle 8) : press(...) avec id → MIDI learn, SMC et interface perso.
    const bv = h('span', { class: 'dj-bv' }, '—'), bwarn = h('span', { class: 'dj-bwarn' }, 'BPM NON TROUVÉ · TAP OU SAISIE');
    const ab = (t, id, lab) => { const b = h('button', { class: 'dj-bb', type: 'button', 'aria-label': lab || t }, t); press(b, { tap: () => CTRL.fire(id), id }); return b; };
    // ◀ retenir le disque, ▶ le pousser : la platine ralentit ou accélère tant qu'on garde le doigt dessus (action tenue)
    const nud = (t, s, lab) => { const id = 'djnudge:' + k + ':' + s, b = h('button', { class: 'dj-bb dj-nud', type: 'button', 'aria-label': lab }, t);
      press(b, { down: () => { b.classList.add('on'); CTRL.fire(id, true); }, up: () => { b.classList.remove('on'); CTRL.fire(id, false); }, id }); return b; };
    // [GRILLE] ½ / ×2 (l'alternative trouvée par l'analyse) et la bulle des réglages de grille, sur la ligne de la vue d'ensemble
    const altH = h('button', { class: 'dj-bb dj-altb', type: 'button', 'aria-label': 'Interpréter le morceau en demi-temps' }, '½');
    const altD = h('button', { class: 'dj-bb dj-altb', type: 'button', 'aria-label': 'Interpréter le morceau en double temps' }, '×2');
    const gridQ = h('i', { class: 'dj-gridq' }, 'Q1');
    const gridK = h('button', { class: 'dj-bb dj-gridb', type: 'button', 'aria-label': 'Grille : début de mesure, temps fort, quantisation' }, h('span', { class: 'dj-gridl' }, 'GRILLE'), gridQ);
    press(altH, { tap: () => CTRL.fire('djhalf:' + k), id: 'djhalf:' + k }); press(altD, { tap: () => CTRL.fire('djdouble:' + k), id: 'djdouble:' + k });
    press(gridK, { tap: () => { gridTapAt = performance.now(); CTRL.fire('djgrid:' + k); }, id: 'djgrid:' + k });
    altH.style.display = altD.style.display = 'none';   // montrés seulement quand l'analyse propose une alternative
    GM[k] = gridPopToggle;
    const ovRow = h('div', { class: 'dj-ovrow' }, ov, altH, altD, gridK);
    const bpmRow = h('div', { class: 'dj-bpmrow' }, ab('−.1', 'djbpm:' + k + ':-0.1'), ab('−.01', 'djbpm:' + k + ':-0.01'), bv,
      ab('+.01', 'djbpm:' + k + ':0.01'), ab('+.1', 'djbpm:' + k + ':0.1'), ab('TAP', 'djtap:' + k, 'TAP : le tempo au rythme des appuis'),
      nud('◀', -1, 'Retenir le disque (tenir)'), nud('▶', 1, 'Pousser le disque (tenir)'), bwarn);
    const el = h('div', { class: 'dj-deck kb-scr' }, h('div', { class: 'dj-hd' }, h('span', { class: 'dj-l' }, AB[k]), h('div', { class: 'dj-id' }, nm, sub), bpm, load), ovRow,
      h('div', { class: 'dj-ctl' }, play, cue, syn, fxk, kp, kv), bpmRow, h('div', { class: 'dj-modes' }, srcBox, modeBox), padBox, layBox, file, h('div', { class: 'rglass' }));
    let sig = '';
    // [GRILLE] la grille de la vue d'ensemble (barres de mesure + marqueur de début) est dessinée à part et gardée en cache :
    // elle ne se refait que si la grille change (bpm, b0, temps fort, durée), pas à chaque image
    function bakeOvGrid(d) {
      if (!ovGrid) { ovGrid = document.createElement('canvas'); ovGrid.width = ov.width; ovGrid.height = ov.height; }
      const g = ovGrid.getContext('2d'), W0 = ovGrid.width, H0 = ovGrid.height;
      g.clearRect(0, 0, W0, H0);
      if (!(d.bpm > 0) || !(d.dur > 0)) return;
      const bt = 60 / d.bpm, mes = 4 * bt, pas = mes / d.dur * W0;
      if (pas >= 4) {   // barres de mesure, seulement si l'espacement les rend lisibles
        g.fillStyle = 'rgba(255,255,255,.3)';
        for (let m = Math.ceil(-d.b0 / mes); ; m++) {
          const t = d.b0 + m * mes; if (t > d.dur) break;
          if (t >= 0) g.fillRect(Math.round(t / d.dur * W0), 0, 2, H0);
        }
      }
      // marqueur de début : fanion orange à b0
      const xb = d.b0 / d.dur * W0;
      if (xb >= 0 && xb <= W0) {
        g.fillStyle = 'rgba(255,177,61,.6)'; g.fillRect(Math.round(xb), 0, 2, H0);
        g.fillStyle = '#FFB13D'; g.beginPath(); g.moveTo(xb, 0); g.lineTo(xb + 13, 5); g.lineTo(xb, 10); g.closePath(); g.fill();
      }
    }
    function drawOv(d) {
      const W = ov.width, H = ov.height, wf = d.wf; ovx.clearRect(0, 0, W, H);
      if (!wf) return;
      const img = ovx.createImageData(W, H), px = new Uint32Array(img.data.buffer);
      for (let x = 0; x < W; x++) {
        const b0 = Math.floor(x / W * wf.n), b1 = Math.max(b0 + 1, Math.floor((x + 1) / W * wf.n)); let a = 0, l = 0, m = 0, hh = 0;
        for (let b = b0; b < b1; b++) { if (wf.a[b] > a) a = wf.a[b]; l += wf.lo[b]; m += wf.mi[b]; hh += wf.hi[b]; }
        const mx = Math.max(l, m, hh, 1), c = (255 << 24) | (Math.round(hh / mx * 255) << 16) | (Math.round(m / mx * 220) << 8) | Math.round(l / mx * 255);
        const hgt = Math.round(a / 255 * (H - 2) / 2), cy = H >> 1;
        for (let y = cy - hgt; y <= cy + hgt; y++) px[y * W + x] = c;
      }
      ovImg = img;
      bakeOvGrid(d);
    }
    // [GRILLE] la bulle des réglages de grille (touche GRILLE, ou action CTRL djgrid:k depuis le MIDI).
    // Tout ce qu'elle contient passe par les actions CTRL (début, temps fort, quantisation, ½ / ×2, grille d'origine).
    // « gridTapAt » distingue le toucher de la touche (où l'état d'ouverture est celui d'AVANT le toucher, déjà fermé par
    // ui-base) d'un appel direct par l'action (MIDI, SMC) : sans lui, la touche aurait rouvert la bulle qu'elle vient de fermer.
    let gridTapAt = 0;
    function gridPopToggle() {
      const parToucher = performance.now() - gridTapAt < 80;
      gridTapAt = 0;
      const ouverte = parToucher ? OUVG[k] : !!(POPG[k] && POPG[k].isConnected);
      OUVG[k] = false; POPG[k] = null;
      if (ouverte) { closePop(); return; }
      POPG[k] = pop(gridK, (p) => {
        p.classList.add('wide');
        p.append(h('div', { class: 'pop-t' }, 'GRILLE · PLATINE ' + AB[k]));
        const dd = D();
        const pbA = (lab, id) => { const b = h('button', { class: 'pbtn' }, lab); press(b, { tap: () => { CTRL.fire(id); closePop(); }, id }); return b; };
        if (dd.alt && dd.bpm > 0) p.append(h('div', { class: 'pop-s' }, 'INTERPRÉTATION DU TEMPO'), h('div', { class: 'pop-row' },
          pbA('½ DEMI-TEMPS', 'djhalf:' + k), pbA('×2 DOUBLE TEMPS', 'djdouble:' + k)));
        // début de mesure : le point de lecture devient le premier temps fort d'une mesure ; retour à la grille trouvée
        p.append(h('div', { class: 'pop-s' }, 'DÉBUT DE MESURE'), h('div', { class: 'pop-row' },
          pbA('DÉBUT AU POINT DE LECTURE', 'djstart:' + k), pbA('GRILLE TROUVÉE PAR L’ANALYSE', 'djgridreset:' + k)));
        // temps fort : on le décale d'un temps sans toucher au son
        p.append(h('div', { class: 'pop-s' }, 'TEMPS FORT DE LA MESURE'), h('div', { class: 'pop-row' },
          pbA('◂ T1', 'djbar:' + k + ':-1'), pbA('T1 ▸', 'djbar:' + k + ':1')));
        // quantisation : sauts des pads et du toucher aimantés sur la grille (NON, 1 temps, 1 mesure, 2, 4 mesures)
        p.append(h('div', { class: 'pop-s' }, 'QUANTISATION (DÉBUTS, HOT CUES, BOUCLES)'));
        const sg = h('div', { class: 'seg' });
        TB.dj.QN.forEach((n, i) => { const b = h('button', { class: 'sbtn' + (TB.dj.QUANTS[i] === dd.quant ? ' on' : '') }, n);
          press(b, { tap: () => { CTRL.fire('djquant:' + k + ':' + i); [...sg.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); }, id: 'djquant:' + k + ':' + i }); sg.append(b); });
        p.append(sg, h('div', { class: 'pop-v' }, 'Le début de mesure et les temps forts se voient sur les formes d’onde (M1, M2…). QUANT : les sauts tombent sur la grille du morceau.'));
      });
    }
    return {
      el,
      sync() {
        const d = D(), I = TB.dj.info(k);
        const s = [d.n, d.name, d.src, d.pm, d.sync, TB.bank.slot, TB.bank.pending, TB.bank.list.map((x) => (x ? 1 : 0)).join(''), TB.pfx ? TB.pfx.on.join('') : '', TB.dj.kbTrack, Math.floor(performance.now() / 250) % 2, d.cues.map((c) => (c == null ? 0 : 1)).join(''), d.loop ? d.loop.i + ':' + (d.loop.roll ? 1 : 0) : -1, TB.dj.followed].join('|');
        if (s !== sig) {
          sig = s;
          nm.textContent = d.n ? d.name.toUpperCase() : 'PLATINE ' + AB[k] + ' · VIDE';
          srcBox.textContent = ''; srcBox.append(seg(SRCS, d.src, (v) => { TB.dj.src(k, v); if ((v === 1 || v === 2) && !TB.dj.inputOn) { toast(SRCS[v] + ' : OUVERTURE DE L’ENTRÉE USB…'); TB.dj.autoInput().then((r) => toast(r.ok ? 'ENTRÉE : ' + (r.label || 'PAR DÉFAUT').toUpperCase() + (r.ch === 1 ? ' · MONO : LE TIMECODE DEMANDE LA STÉRÉO' : '') : 'ENTRÉE REFUSÉE (' + r.err + ') · BRANCHEZ LA PLATINE EN USB ET AUTORISEZ LE MICRO')); } if (v === 3) toast('PLATINE ' + AB[k] + ' = TAMBOUR EN DIRECT · LE CROSSFADER RÈGLE SON NIVEAU · PADS = LES 16 PATTERNS'); }));
          modeBox.textContent = ''; modeBox.append(seg(PMODES, d.pm, (v) => CTRL.fire('djmode:' + k + ':' + v)));
          if (d.pm === 4) modeBox.append(seg([...Array(8)].map((_, j) => ({ n: 'T' + (j + 1), v: j })), TB.dj.kbTrack, (v) => { TB.dj.setKbTrack(v); sig = ''; }));
          padBox.classList.toggle('p16', d.pm >= 3); padBox.style.display = d.pm === 6 ? 'none' : ''; layBox.style.display = d.pm === 6 ? '' : 'none';
          const L = TB.bank.list, cur = TB.bank.slot, pnd = TB.bank.pending, bl = Math.floor(performance.now() / 250) % 2, PN = TB.pfx ? TB.pfx.names : [];
          pads.forEach((b, i) => {
            let t = '', on = false, col = '';
            b.style.display = i < 8 || d.pm >= 3 ? '' : 'none';
            if (d.pm === 3) { t = i === pnd ? 'ATTENTE' : L[i] ? 'PLEIN' : 'VIDE'; on = i === cur || (i === pnd && !!bl); col = L[i] ? COLS[i >> 1] : '#555'; b.style.opacity = L[i] || i === cur ? 1 : 0.55; }
            else if (d.pm === 4) { t = ''; on = false; col = '#46C35A'; b.style.opacity = 1; }
            else if (d.pm === 5) { t = PN[i] || ''; on = !!(TB.pfx && TB.pfx.on[i]); col = i < 8 ? '#E85CB4' : '#F5E6C8'; b.style.opacity = 1; }
            else if (d.pm === 0) { b.style.opacity = 1; t = d.cues[i] == null ? '' : fmtT(d.cues[i]); on = d.cues[i] != null; col = COLS[i]; }
            else if (d.pm === 1) { b.style.opacity = 1; t = lenTxt(TB.dj.LOOPS[i]); on = !!(d.loop && !d.loop.roll && d.loop.i === i); col = '#33C8D8'; }
            else { b.style.opacity = 1; t = lenTxt(TB.dj.ROLLS[i]); on = !!(d.loop && d.loop.roll && d.loop.i === i); col = '#F28C28'; }
            b.lastChild.textContent = t; b.classList.toggle('on', on); b.style.setProperty('--c', col);
          });
          play.style.opacity = d.src ? 0.45 : 1; cue.style.opacity = d.src === 2 || d.src === 3 ? 0.45 : 1;
          if (d.src >= 2) { nm.textContent = d.src === 2 ? 'THRU · SON DE L’ENTRÉE (VRAI DISQUE)' : 'TAMBOUR EN DIRECT'; }
        }
        // [GRILLE] la vue d'ensemble se redessine dès que la grille change (bpm, b0, temps fort, confiance), hors du bloc
        // ci-dessus : un décalage de temps fort doit se voir tout de suite, pas au prochain clignotement
        if (d.wf) { const os = [d.name, d.n, d.bpm, d.b0, d.bar, d.conf].join('|'); if (ovSig !== os) { ovSig = os; drawOv(d); } }
        syn.setOn(!!d.sync); play.setOn(!!d.play); fxk.setOn(!!d.fx);
        { const mt = I ? (I.mult === 2 ? '×2' : I.mult === 0.5 ? '½' : '×1') : ''; if (synM.textContent !== mt) synM.textContent = mt; }
        if (d.pm === 6) { const A = TB.couches.all(), bl = Math.floor(performance.now() / 250) % 2;
          lays.forEach((b, j) => { const L = A[j >> 3][j & 7], q = j & 7, has = q === 0 || TB.couches.has(j >> 3, q), on = has && (L.at ? !!bl : !!L.want);
            if (b._s !== on + '' + has) { b._s = on + '' + has; b.classList.toggle('on', on); b.classList.toggle('has', has); } }); }
        // [GRILLE] BPM réellement entendu + confiance de l'analyse ; « BPM ? » et nombre grisé quand le tempo est inconnu
        { const conf = I ? (I.conf || 0) : 0, bpmNow = I ? (I.bpm || 0) : 0, okBpm = bpmNow > 0 && conf >= 0.2;
          const num = okBpm ? fr(I.tempo > 0 ? I.tempo : bpmNow, 1) : 'BPM ?';
          if (bpmN.textContent !== num) bpmN.textContent = num;
          const cl = 'dj-bpm lcd' + (okBpm ? '' : ' unk'); if (bpm.className !== cl) bpm.className = cl;
          const pct = okBpm ? Math.round(conf * 100) + ' %' + (conf >= 0.7 ? ' ANALYSÉ' : '') : 'TEMPO ?';
          if (bpmPct.textContent !== pct) bpmPct.textContent = pct;
          const cd = 'dj-cdot ' + (!okBpm ? 'off' : conf >= 0.7 ? 'ok' : conf >= 0.45 ? 'warn' : 'bad'); if (bpmDot.className !== cd) bpmDot.className = cd;
          // ½ / ×2 seulement quand l'analyse a trouvé une alternative (alt) et que la platine a un tempo
          const hasAlt = !!(d.alt && d.n && d.bpm > 0), disp = hasAlt ? '' : 'none';
          if (altH.style.display !== disp) { altH.style.display = disp; altD.style.display = disp; }
          // quantisation en cours, en clair sur la touche GRILLE (Q– = NON, Q1 = 1 temps, Q4 = 1 mesure…)
          const qi = TB.dj.QUANTS.indexOf(d.quant | 0), qTxt = ['Q–', 'Q1', 'Q4', 'Q8', 'Q16'][qi < 0 ? 0 : qi];
          if (gridQ.textContent !== qTxt) gridQ.textContent = qTxt;
        }
        const st = d.src === 3 ? 'PATTERN ' + (TB.bank.slot >= 0 ? TB.bank.slot + 1 : '–') + (TB.bank.pending >= 0 ? ' → ' + (TB.bank.pending + 1) : '') + ' · ' + Math.round(TB.S.bpm * 10) / 10 + ' BPM · LANCEMENT ' + TB.dj.LAUNCH[TB.dj.launch] : d.src === 2 ? (TB.dj.inputOn ? 'ENTRÉE BRANCHÉE · VOLUME ET CROSSFADER ACTIFS' : (TB.dj.inputOpening ? 'OUVERTURE DE L’ENTRÉE USB…' : 'ENTRÉE FERMÉE · BRANCHEZ LA PLATINE EN USB')) : d.src === 1 && !TB.dj.inputOn ? (TB.dj.inputOpening ? 'OUVERTURE DE L’ENTRÉE USB…' : 'ENTRÉE FERMÉE · BRANCHEZ LA PLATINE EN USB') : I ? fmtT(I.pos) + ' / ' + fmtT(I.dur) + ' · ' + (d.bpm ? fr(d.bpm, 2) + ' BPM' : 'TEMPO ?') + ' · ' + (d.src ? 'VIT. ' + fr(I.speed * 100, 1) + ' %' : 'PITCH ' + (d.pitch >= 0 ? '+' : '') + fr(d.pitch * 100, 1) + ' %') : 'CHARGER UN MORCEAU';
        if (sub.textContent !== st) sub.textContent = st;
        kp.sync(); kv.sync();
        { const bd = D(); const bt2 = bd.bpm ? bd.bpm.toFixed(2) : '—'; if (bv.textContent !== bt2) bv.textContent = bt2; const wv2 = bd.n && !bd.bpm ? '' : 'none'; if (bwarn.style.display !== wv2) bwarn.style.display = wv2; }
        // position sur le morceau entier + grille (barres de mesure, marqueur de début) dessinée en cache
        if (ovImg) { ovx.putImageData(ovImg, 0, 0); if (ovGrid) ovx.drawImage(ovGrid, 0, 0); if (I) { const x = I.pos / I.dur * ov.width; ovx.fillStyle = '#fff'; ovx.fillRect(x - 1, 0, 2, ov.height); d.cues.forEach((c, i) => { if (c != null) { ovx.fillStyle = COLS[i]; ovx.fillRect(c / I.dur * ov.width, 0, 2, 7); } }); } }
      }
    };
  }

  // ---------- formes d'onde qui défilent (les deux platines), tête de lecture au milieu ----------
  function waves() {
    const W = 1108, H = 250, LH = 118, cv = h('canvas', { class: 'dj-cv', width: W, height: H }), cx = cv.getContext('2d');
    const img = cx.createImageData(W, H), px = new Uint32Array(img.data.buffer);
    let zoom = 6;   // secondes visibles
    const geo = [null, null];   // position de chaque platine dans la grande forme d'onde (mise à jour à chaque dessin)
    let drag = null, lblFont = '';
    const police = () => lblFont || (lblFont = getComputedStyle(document.body).getPropertyValue('--lbl'));
    const toT = (e) => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height, k = y < LH + 7 ? 0 : 1, g = geo[k]; return g ? { k, x, t: g.t0 + x / g.pps, pos: g.I.pos, pps: g.pps } : null; };
    // toucher la grande forme d'onde : un APPUI va à cet endroit, aimanté sur la grille (seekQ) ; un GLISSÉ déplace la platine
    // comme un doigt sur le disque (seek brut, sans aimantation : le scratch doit rester libre)
    cv.addEventListener('pointerdown', (e) => { const p = toT(e); if (!p) return; e.preventDefault(); drag = { k: p.k, x0: p.x, pos0: p.pos, pps: p.pps, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, dx = x - drag.x0; if (Math.abs(dx) > 3) drag.moved = true; if (drag.moved) TB.dj.seek(drag.k, drag.pos0 - dx / drag.pps); });
    const endDrag = (e) => { if (!drag) return; if (!drag.moved && e.type === 'pointerup') { const p = toT(e); if (p) TB.dj.seekQ(p.k, p.t); } drag = null; };
    cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('wheel', (e) => { zoom = clamp(zoom * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 2, 24); e.preventDefault(); }, { passive: false });
    function lane(k, y0) {
      const d = TB.dj.deck(k), I = TB.dj.info(k), cy = y0 + LH / 2, bg = 0xFF0E0A07;
      for (let y = y0; y < y0 + LH; y++) px.fill(bg, y * W, y * W + W);
      if (!d.wf || !I) return null;
      const wf = d.wf, bps = TB.dj.BPS, pps = W / zoom, t0 = I.pos - W / 2 / pps;
      for (let x = 0; x < W; x++) {
        const b = Math.floor((t0 + x / pps) * bps); if (b < 0 || b >= wf.n) continue;
        const l = wf.lo[b], m = wf.mi[b], hh = wf.hi[b], mx = Math.max(l, m, hh, 1), a = wf.a[b] / 255;
        const past = x < W / 2 ? 0.55 : 1, r = Math.round(l / mx * 255 * past), g = Math.round(m / mx * 210 * past), bl = Math.round(hh / mx * 255 * past);
        const c = (255 << 24) | (bl << 16) | (g << 8) | r, hg = Math.round(a * (LH / 2 - 4));
        for (let y = cy - hg; y <= cy + hg; y++) px[y * W + x] = c;
      }
      return { d, I, pps, t0, cy, y0 };
    }
    function marks(L, k) {
      if (!L) return;
      const { d, pps, t0, y0 } = L, X = (t) => (t - t0) * pps;
      // [GRILLE] temps, temps forts, débuts de mesure et numéros de mesure : l'origine est b0 et le temps fort de la mesure
      // vaut b0 + (bar + 4k) × durée d'un temps — plus de « n % 4 » codé en dur (le temps fort se décale, la grille suit).
      const bt = d.bpm > 0 ? 60 / d.bpm : 0;
      if (bt > 0) {
        const bar = (d.bar | 0) || 0, n0 = Math.ceil((t0 - d.b0) / bt) - 1, n1 = Math.floor((t0 + W / pps - d.b0) / bt) + 1;
        for (let n = n0; n <= n1; n++) {
          const x = X(d.b0 + n * bt); if (x < -2 || x > W + 2) continue;
          const pos = ((n - bar) % 4 + 4) % 4;
          if (pos === 0) { cx.fillStyle = 'rgba(255,255,255,.55)'; cx.fillRect(x, y0, 2, LH); }                     // début de mesure
          else if (pos === 2) { cx.fillStyle = 'rgba(255,255,255,.34)'; cx.fillRect(x, y0, 1, 16); cx.fillRect(x, y0 + LH - 16, 1, 16); }   // temps fort (temps 3)
          else { cx.fillStyle = 'rgba(255,255,255,.2)'; cx.fillRect(x, y0, 1, 8); cx.fillRect(x, y0 + LH - 8, 1, 8); }   // temps
        }
        // numéros de mesure (M1, M2…) là où la place le permet
        if (4 * bt * pps >= 34) {
          cx.font = '700 10px ' + police(); cx.fillStyle = 'rgba(255,236,200,.78)';
          const m0 = Math.floor(((t0 - d.b0) / bt - bar) / 4), m1 = Math.ceil(((t0 + W / pps - d.b0) / bt - bar) / 4);
          for (let m = m0; m <= m1; m++) {
            if (m < 0) continue;   // avant le marqueur de début : pas de numéro
            const x = X(d.b0 + (bar + 4 * m) * bt); if (x < 30 || x > W - 8) continue;
            cx.strokeStyle = 'rgba(0,0,0,.85)'; cx.lineWidth = 3; cx.strokeText('M' + (m + 1), x + 4, y0 + 25);
            cx.fillText('M' + (m + 1), x + 4, y0 + 25);
          }
        }
        // marqueur de début : ligne + fanion triangulaire à b0
        const xb = X(d.b0);
        if (xb >= -10 && xb <= W + 10) {
          cx.fillStyle = 'rgba(255,177,61,.5)'; cx.fillRect(xb, y0, 2, LH);
          cx.fillStyle = '#FFB13D'; cx.beginPath(); cx.moveTo(xb, y0); cx.lineTo(xb + 11, y0 + 5); cx.lineTo(xb, y0 + 10); cx.closePath(); cx.fill();
        }
      }
      if (d.loop) { cx.fillStyle = d.loop.roll ? 'rgba(242,140,40,.22)' : 'rgba(51,200,216,.2)'; const a = X(d.loop.a), b = X(d.loop.b); cx.fillRect(a, y0, b - a, LH); cx.fillStyle = d.loop.roll ? '#F28C28' : '#33C8D8'; cx.fillRect(a, y0, 2, LH); cx.fillRect(b - 2, y0, 2, LH); }
      d.cues.forEach((c, i) => { if (c == null) return; const x = X(c); if (x < -20 || x > W + 20) return; cx.fillStyle = COLS[i]; cx.fillRect(x, y0, 2, LH); cx.fillRect(x, y0, 16, 14); cx.fillStyle = '#111'; cx.font = '700 11px ' + police(); cx.fillText(String(i + 1), x + 4, y0 + 11); });
      cx.fillStyle = CTRL.rgba('.9'); cx.font = '800 13px ' + police(); cx.fillText(AB[k] + (d.n ? ' · ' + d.name.toUpperCase().slice(0, 48) : ' · CHARGER UN MORCEAU'), 8, y0 + LH - 12);
    }
    return {
      el: cv, sig: '',
      draw() {
        // la signature comprend la grille (bpm, b0, temps fort, confiance) : elle se redessine quand la grille change,
        // et pas à chaque image quand rien ne bouge (la position, elle, suffit quand ça joue)
        const s = [0, 1].map((k) => { const d = TB.dj.deck(k), I = TB.dj.info(k); return I ? [I.pos.toFixed(3), d.n, d.name, d.cues.join(), d.loop ? d.loop.a + ':' + d.loop.b : '', d.bpm, d.b0, d.bar, d.conf].join('|') : '-'; }).join('|') + zoom;
        if (s === this.sig) return; this.sig = s;
        const A = lane(0, 0), B = lane(1, LH + 14);
        geo[0] = A; geo[1] = B;
        for (let y = LH; y < LH + 14; y++) px.fill(0xFF050403, y * W, y * W + W);
        cx.putImageData(img, 0, 0); marks(A, 0); marks(B, 1);
        cx.fillStyle = '#fff'; cx.fillRect(W / 2 - 1, 0, 2, H); cx.fillStyle = 'rgba(255,60,40,.9)'; cx.fillRect(W / 2 - 1, 0, 2, 6); cx.fillRect(W / 2 - 1, H - 6, 2, 6);
      }
    };
  }

  // ---------- entrée audio et timecode ----------
  function inputPop(anchor) {
    pop(anchor, (p) => {
      p.classList.add('wide');
      const body = h('div', {}), live = h('div', { class: 'pop-s dj-live' }, ''), routeEl = h('div', { class: 'pop-s' }, '');
      p.append(h('div', { class: 'pop-t' }, 'ENTRÉE · VINYLE TIMECODE'), live, routeEl, body);
      // app iPad : la route choisie par iOS (d'où vient l'entrée, où part la sortie), relue en direct
      const NP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
      let rT = 0;
      const route = async () => { if (!NP || !NP.audioRoute) return; try { const r = await NP.audioRoute(), nm2 = (l) => (l && l.length ? l.map((x) => x.name + ' (' + String(x.type || '').replace(/^AVAudioSessionPort/, '') + ')').join(', ') : '—').toUpperCase();
        routeEl.textContent = 'iOS · ENTRÉE ' + nm2(r.inputs) + ' · SORTIE ' + nm2(r.outputs) + (TB.dj.inputNative ? ' · PENDANT LE VINYLE, iOS ENVOIE LE SON VERS LA PLATINE : ÉCOUTE AU CASQUE BRANCHÉ SUR ELLE' : ''); } catch (e) { /* module natif absent */ } };
      const draw = async () => {
        body.textContent = '';
        const devs = await TB.dj.devices();
        const sel = h('select', { class: 'mem-in' }, h('option', { value: '' }, 'AUTOMATIQUE (PLATINE USB EN PRIORITÉ)'), ...devs.map((d) => h('option', { value: d.id }, d.label)));
        sel.value = prefs.dev && devs.some((d) => d.id === prefs.dev) ? prefs.dev : '';
        const go = async () => { prefs.dev = sel.value; savePrefs(); const r = await TB.dj.input(sel.value || 'auto'); toast(r.ok ? 'ENTRÉE BRANCHÉE' + (r.label ? ' : ' + r.label.toUpperCase() : '') + (r.ch === 1 ? ' · MONO : LE TIMECODE DEMANDE LES DEUX CANAUX (STÉRÉO)' : '') : 'ENTRÉE REFUSÉE (' + r.err + ')'); draw(); };
        body.append(h('div', { class: 'pop-row' }, sel, pbtn(TB.dj.inputOn ? 'REBRANCHER' : 'BRANCHER', go), TB.dj.inputOn ? pbtn('DÉBRANCHER', async () => { await TB.dj.input(false); draw(); }) : ''),
          h('div', { class: 'pop-s' }, TB.dj.inputOn ? 'EN COURS : ' + (TB.dj.inputLabel || 'ENTRÉE PAR DÉFAUT').toUpperCase() + ' · ' + (TB.dj.inputCh || '?') + ' CANAUX' : 'AUCUNE ENTRÉE OUVERTE'),
          h('div', { class: 'pop-s' }, 'TIMECODE : PORTEUSE ' + Math.round(TB.dj.f0) + ' HZ · SENS ' + (TB.dj.dir > 0 ? 'NORMAL' : 'INVERSÉ')),
          h('div', { class: 'pop-row' },
            pbtn('CALIBRER (VINYLE À 33 TOURS, PITCH À 0, 2 S)', () => { if (!TB.dj.inputOn) { toast('BRANCHEZ D’ABORD L’ENTRÉE'); return; } TB.dj.calibrate(0); toast('CALIBRAGE… LAISSEZ TOURNER LE VINYLE'); setTimeout(() => { prefs.f0 = TB.dj.f0; prefs.dir = TB.dj.dir; savePrefs(); draw(); }, 1800); }),
            pbtn('SERATO 1 KHZ', () => { TB.dj.carrier(1000); prefs.f0 = 1000; savePrefs(); draw(); }), pbtn('TRAKTOR 2 KHZ', () => { TB.dj.carrier(2000); prefs.f0 = 2000; savePrefs(); draw(); }),
            pbtn('INVERSER LE SENS', () => { TB.dj.carrier(0, -TB.dj.dir); prefs.dir = TB.dj.dir; savePrefs(); draw(); })),
          h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'DÉMARRAGE INSTANTANÉ'),
            seg(['OUI', 'NON'], TB.dj.instant ? 0 : 1, (v) => { TB.dj.setInstant(v === 0); prefs.inst = v === 0 ? 1 : 0; savePrefs(); })),
          h('div', { class: 'pop-s' }, 'PASSEZ LA PLATINE A OU B EN « VINYLE » : L’ENTRÉE S’OUVRE SEULE SUR LA PLATINE USB. ELLE DOIT ARRIVER EN STÉRÉO, SANS TRAITEMENT.'));
      };
      draw();
      const Q = ['PAS DE TIMECODE', 'MONO : VITESSE SEULEMENT, PAS DE MARCHE ARRIÈRE', 'STÉRÉO : AVANT ET ARRIÈRE'];
      const tick = () => { if (!p.isConnected) return;
        const kk = TB.dj.deck(0).src !== 1 && TB.dj.deck(1).src === 1 ? 1 : 0, d = TB.dj.deck(kk), db = d.lev > 0 ? 10 * Math.log10(d.lev) : -99;
        live.textContent = TB.dj.inputOn ? 'PLATINE ' + AB[kk] + ' · ' + Q[d.q | 0] + ' · ' + Math.round(Math.abs(d.hz || 0)) + ' HZ · NIVEAU ' + (db > -90 ? Math.round(db) + ' DB' : '—') + ' · VITESSE ' + fr((d.tc || 0) * 100, 1) + ' %' + (TB.dj.calibrating ? ' · CALIBRAGE…' : '') : 'ENTRÉE NON BRANCHÉE';
        const now = performance.now(); if (now - rT > 1500) { rT = now; route(); }
        setTimeout(tick, 120); };
      setTimeout(tick, 0);   // la bulle n'est dans la page qu'après sa construction
    });
  }

  // ---------- effets STRAWBERRY / VANILLA (à la place des formes d'onde, bouton EFFETS) ----------
  // toucher le NOM = allumer / éteindre sans changer le réglage ; appui long sur le nom = choisir l'effet de la case ;
  // la BARRE : la hauteur du doigt règle l'intensité et allume l'effet, lâcher l'éteint (sauf HOLD)
  function fxPanel() {
    const F = () => TB.dj.FX, N = TB.pfx.names, cols = [];
    const block = (b) => {
      const row = h('div', { class: 'djfx-row' });
      for (let j = 0; j < 8; j++) {
        const k = b * 8 + j, nm = h('button', { class: 'djfx-nm' }, ''), fill = h('i'), bar = h('div', { class: 'djfx-bar' }, fill);
        press(nm, { tap: () => { if (F().slot[k] < 0) return; const on = !F().on[k]; TB.dj.FX.set(k, on); if (on && !F().on[k]) toast('8 EFFETS MAX · EN COUPER UN D’ABORD'); }, long: () => pop(nm, (p) => {
          p.classList.add('wide'); p.append(h('div', { class: 'pop-t' }, 'CASE ' + (j + 1) + ' · ' + (b ? 'VANILLA' : 'STRAWBERRY')));
          const r = h('div', { class: 'pop-row' }); N.forEach((n, e) => r.append(pbtn(n, () => { TB.dj.FX.place(k, e); UI.closePop(); }, F().slot[k] === e ? 'on' : '')));
          r.append(pbtn('VIDE', () => { TB.dj.FX.place(k, -1); UI.closePop(); })); p.append(r); }) });
        let dn = false;
        const setY = (e) => { const r = bar.getBoundingClientRect(); TB.dj.FX.set(k, 1, clamp(1 - (e.clientY - r.top) / r.height)); };
        bar.addEventListener('pointerdown', (e) => { if (F().slot[k] < 0) return; e.preventDefault(); dn = true; try { bar.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } setY(e); });
        bar.addEventListener('pointermove', (e) => { if (dn) setY(e); });
        const up = () => { if (!dn) return; dn = false; if (!F().hold) TB.dj.FX.set(k, 0); };
        bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
        cols.push({ k, nm, fill }); row.append(h('div', { class: 'djfx-c' }, nm, bar));
      }
      return h('div', { class: 'djfx-b ' + (b ? 'van' : 'str') }, h('div', { class: 'djfx-t' }, b ? 'VANILLA' : 'STRAWBERRY'), row);
    };
    const hold = key(80, 34, 'k_sel', 'k_sel_on', 'HOLD', { aria: 'Garder les effets allumés au lâcher' }), kill = key(80, 34, 'k_sel', 'k_sel_on', 'COUPER', { aria: 'Éteindre tous les effets DJ' });
    press(hold, { tap: () => TB.dj.FX.setHold(!F().hold) }); press(kill, { tap: () => TB.dj.FX.kill() });
    const el = h('div', { class: 'djfx' }, block(0), block(1), h('div', { class: 'djfx-side' }, hold, kill, h('div', { class: 'djfx-n' }, 'FX SUR UNE PLATINE = SA SOURCE PASSE ICI')));
    let sig = '';
    return { el, sync() {
      const f = F(), s = f.slot.join() + '|' + f.on.join('') + '|' + f.x.map((x) => Math.round(x * 50)).join() + '|' + f.hold;
      if (s === sig) return; sig = s; hold.setOn(!!f.hold);
      cols.forEach((c) => { const e = f.slot[c.k]; c.nm.textContent = e >= 0 ? N[e] : '—'; c.nm.classList.toggle('on', !!f.on[c.k]); c.fill.style.height = (f.x[c.k] * 100).toFixed(0) + '%'; c.fill.style.opacity = f.on[c.k] ? 1 : 0.3; });
    } };
  }
  function build() {
    // [COURBE] largeur de la coupure du crossfader (DJ.cut) : 0 = DOUCE, 1 = SCRATCH ; gardée d'une séance à l'autre
    if (prefs.cut != null) TB.dj.setCut(prefs.cut); else if (prefs.curve != null) TB.dj.setCurve(prefs.curve);
    if (prefs.f0 || prefs.dir) TB.dj.carrier(prefs.f0 || 0, prefs.dir || 0);
    if (prefs.inst != null) TB.dj.setInstant(!!prefs.inst);
    const wv = waves(), A = deck(0), B = deck(1);
    const fp = fxPanel(); fp.el.style.display = 'none'; let fxView = false;
    const wbox = h('div', { class: 'kb-scr dj-wbox' }, wv.el, fp.el, h('div', { class: 'rglass' }));
    const fxV = key(96, 40, 'k_sel', 'k_sel_on', 'EFFETS', { aria: 'Afficher les effets STRAWBERRY / VANILLA à la place des formes d’onde' });
    press(fxV, { tap: () => { fxView = !fxView; fp.el.style.display = fxView ? '' : 'none'; wv.el.style.display = fxView ? 'none' : ''; fxV.setOn(fxView); } });
    // centre : TAMBOUR SUIT, écarts, crossfader, entrée
    // [GRILLE] sous TAMBOUR SUIT : qui commande le tempo (TAMBOUR, LINK ou l'horloge MIDI) ; les platines montrent leur tempo
    // réel, leur interprétation ×1 / ×2 / ½, leur % de vitesse et leur phase (dPh, du fil audio quand la PLL est active)
    const folBox = h('div', { class: 'dj-fol' }), folOwner = h('div', { class: 'dj-fowner' }, 'TEMPO : TAMBOUR');
    const meters = [0, 1].map((k) => h('div', { class: 'dj-m' }, h('b', {}, AB[k]), h('span', { class: 'dj-mt' }, '—'), h('i', { class: 'dj-mb' }, h('u')), h('span', { class: 'dj-mx' }, '')));
    const xfT = h('div', { class: 'dj-xft' }), xfK = h('div', { class: 'dj-xfk' }), xf = h('div', { class: 'dj-xf', role: 'slider', 'aria-label': 'Crossfader' }, xfT, xfK);
    xf._tip = 'CROSSFADER · LEARN puis bougez le Mixfader (ou un fader du SMC) pour l’y brancher';
    const setX = (e) => { const r = xf.getBoundingClientRect(); CTRL.set01('dj:xf', clamp((e.clientX - r.left - 14) / (r.width - 28)), 'ui'); };
    let drg = false;
    xf.addEventListener('pointerdown', (e) => { e.preventDefault(); if (ST.learnMode) { MIDI.learnStart('dj:xf'); return; } drg = true; try { xf.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } setX(e); });
    xf.addEventListener('pointermove', (e) => { if (drg) setX(e); });
    xf.addEventListener('pointerup', () => { drg = false; }); xf.addEventListener('pointercancel', () => { drg = false; });
    // [COURBE] réglage continu, de DOUCE à SCRATCH : petit curseur horizontal, apprenable au MIDI (« COURBE DU CROSSFADER »)
    const cvT = h('div', { class: 'dj-crt' }), cvH = h('div', { class: 'dj-crk' }), cvV = h('span', { class: 'dj-crvv' }, '—');
    const cv = h('div', { class: 'dj-crv', role: 'slider', 'aria-label': 'Courbe du crossfader' },
      h('span', { class: 'dj-crl' }, 'COURBE'), h('div', { class: 'dj-crs' }, cvT, cvH), cvV);
    const setC = (e) => { const r = cvT.getBoundingClientRect(); CTRL.set01('dj:curve', clamp((e.clientX - r.left) / Math.max(1, r.width)), 'ui'); };
    let cdrg = false;
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); if (ST.learnMode) { MIDI.learnStart('dj:curve'); return; } cdrg = true; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } setC(e); });
    cv.addEventListener('pointermove', (e) => { if (cdrg) setC(e); });
    cv.addEventListener('pointerup', () => { cdrg = false; }); cv.addEventListener('pointercancel', () => { cdrg = false; });
    const lnBox = h('div', {}), hamK = key(92, 40, 'k_sel', 'k_sel_on', 'HAMSTER', { aria: 'Inverser le crossfader' });
    press(hamK, { tap: () => CTRL.fire('djinv'), id: 'djinv' });
    // MIXFADER (SDK natif, Bluetooth LE, appli iPad seulement) : son fader pilote le crossfader, comme la souris.
    // Connexion automatique au lancement ; la touche s'allume une fois connecté, un appui relance la recherche.
    const MFX = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TambourNatif;
    const MFT = { bluetooth: 'BLUETOOTH ÉTEINT OU PAS PRÊT', recherche: 'RECHERCHE… (FERMEZ MIXFADER DJ)', connexion: 'CONNEXION…', connecte: 'CONNECTÉ AU CROSSFADER', deconnecte: 'DÉCONNECTÉ, NOUVEL ESSAI…', echec: 'ÉCHEC, NOUVEL ESSAI… (FERMEZ MIXFADER DJ)', absent: 'INTROUVABLE, NOUVEL ESSAI… (ALLUMEZ-LE)' };
    const mfK = key(92, 40, 'k_sel', 'k_sel_on', 'MIXFADER', { aria: 'Mixfader Bluetooth sur le crossfader' });
    let mfS = '', mfAsk = 0;
    const mfGo = () => { try { MFX.mixfaderStart(); } catch (e) { toast('MIXFADER : MODULE NATIF ABSENT'); } };
    if (MFX && MFX.addListener) {
      try {
        // le SDK donne 1 quand le fader est à gauche (exemple de Djit) : 1 − valeur = 0 à gauche, comme le crossfader
        MFX.addListener('mixfader', (e) => CTRL.set01('dj:xf', clamp(1 - e.value), 'ui'));
        MFX.addListener('mixfaderState', (e) => {
          const st = e.state; if (st === mfS) return; mfS = st; mfK.setOn(st === 'connecte');
          if (st === 'connecte' || st === 'deconnecte' || Date.now() - mfAsk < 30000) toast('MIXFADER : ' + (MFT[st] || st.toUpperCase()));
        });
        mfGo();
      } catch (e) { /* rien */ }
    }
    press(mfK, { tap: () => {
      if (!MFX || !MFX.addListener) { toast('MIXFADER : SEULEMENT DANS L’APPLI iPAD'); return; }
      mfAsk = Date.now(); toast('MIXFADER : ' + (mfS ? MFT[mfS] || mfS.toUpperCase() : 'RECHERCHE…'));
      if (mfS !== 'connecte') { mfS = ''; mfGo(); }
    } });
    const inK = key(96, 40, 'k_sel', 'k_sel_on', 'ENTRÉE', { aria: 'Entrée audio et timecode' });
    press(inK, { tap: () => inputPop(inK) });
    const mid = h('div', { class: 'dj-mid kb-scr' }, h('div', { class: 'kb-t' }, 'TAMBOUR SUIT'), folOwner, folBox, ...meters,
      h('div', { class: 'kb-t' }, 'CROSSFADER'), xf, cv, h('div', { class: 'dj-xfk2' }, hamK, mfK),
      h('div', { class: 'dj-lnrow' }, h('span', { class: 'kb-t' }, 'LANCEMENT'), lnBox), fxV, inK, h('div', { class: 'rglass' }));
    const el = h('section', { class: 'scr dj hidden' }, wbox, h('div', { class: 'dj-row' }, A.el, mid, B.el));
    let cSig = '';
    return {
      el,
      frame() {
        if (fxView) fp.sync(); else wv.draw(); A.sync(); B.sync();
        const s = TB.dj.followed + '|' + TB.dj.inputOn + '|' + TB.dj.hamster + '|' + TB.dj.launch + '|' + (TB.sync ? TB.sync.owner : '');
        if (s !== cSig) {
          cSig = s;
          // [GRILLE] autorité du tempo : LINK ou l'horloge MIDI commande → le moteur ignore TAMBOUR SUIT (le segment reste visible)
          const ow = (TB.sync && TB.sync.owner) || '';
          const ot = 'TEMPO : ' + (ow ? ow.toUpperCase() : 'TAMBOUR');
          if (folOwner.textContent !== ot) folOwner.textContent = ot;
          folOwner.classList.toggle('ext', !!ow); folBox.classList.toggle('ext', !!ow);
          folBox.textContent = ''; folBox.append(seg([{ n: 'NON', v: -1 }, { n: 'A', v: 0 }, { n: 'B', v: 1 }], TB.dj.followed, (v) => {
            const own = (TB.sync && TB.sync.owner) || '';
            if (own) { toast((own === 'link' ? 'LINK' : 'MIDI') + ' COMMANDE LE TEMPO · TAMBOUR SUIT IGNORÉ'); return; }
            TB.dj.follow(v); if (v >= 0) toast('TAMBOUR SUIT LA PLATINE ' + AB[v] + ' : TEMPO ET TEMPS (LANCEZ ▶ POUR CALER LES TEMPS)');
          }));
          inK.setOn(TB.dj.inputOn); hamK.setOn(!!TB.dj.hamster);
          lnBox.textContent = ''; const ln = h('select', { class: 'dj-sel', 'aria-label': 'Lancement des patterns' }, ...TB.dj.LAUNCH.map((n, j) => h('option', { value: j }, n))); ln.value = TB.dj.launch; ln.addEventListener('change', () => { TB.dj.setLaunch(+ln.value); toast('LANCEMENT DES PATTERNS : ' + TB.dj.LAUNCH[+ln.value]); }); lnBox.append(ln);
        }
        // [COURBE] le curseur suit DJ.cut (y compris quand le MIDI ou le SMC la règle) ; la valeur est gardée pour la prochaine séance
        cvH.style.left = 'calc(' + (TB.dj.cut * 100).toFixed(1) + '% - 6px)';
        { const t = CTRL.text('dj:curve'); if (cvV.textContent !== t) cvV.textContent = t; }
        if (prefs.cut !== TB.dj.cut) { prefs.cut = TB.dj.cut; savePrefs(); }
        // [SYNC] tempo réellement entendu (interprétation ×2 / ½ comprise), % de vitesse et phase issue de dPh
        // (elle vient du fil audio quand la PLL est active). On n'affiche pas un écart de tempo faux : c'est le tempo
        // réel qui est montré, pas un Δ qui deviendrait trompeur quand le SYNC interprète en ½ ou ×2.
        meters.forEach((m, k) => {
          const I = TB.dj.info(k), ds = TB.dj.deck(k);
          let t = '—', x = '';
          if (I) {
            const mult = I.mult === 2 ? '×2' : I.mult === 0.5 ? '½' : '×1';
            t = (ds.sync ? 'SYNC ' : '') + (I.tempo > 0 ? fr(I.tempo, 1) + ' BPM' : '—') + ' ' + mult;
            x = 'VIT. ' + fr((I.speed || 0) * 100, 1) + ' %' + (I.dPh != null ? ' · PH ' + (I.dPh >= 0 ? '+' : '') + fr(I.dPh, 2) + ' T' : '');
          }
          if (m.children[1].textContent !== t) m.children[1].textContent = t;
          if (m.children[3].textContent !== x) m.children[3].textContent = x;
          const ph = I && I.dPh != null ? I.dPh : 0; m.children[2].firstChild.style.transform = 'translateX(' + (ph * 100).toFixed(1) + '%)';
          m.classList.toggle('ok', !!I && I.dPh != null && Math.abs(I.dPh) < 0.03 && Math.abs(I.dBpm) < 0.1);
        });
        xfK.style.left = 'calc(' + (TB.dj.xf * 100).toFixed(2) + '% - ' + (TB.dj.xf * 28 - 14 + 14).toFixed(1) + 'px + 0px)';
      }
    };
  }
  return { build, gridMenu: (k) => { const f = GM[k | 0]; if (f) f(); } };
})();
