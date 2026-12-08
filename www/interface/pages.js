/* TAMBOUR·5 — interface : les 8 PAGES du SMC-Mixer (et de l'écran)
 *
 * Une page = une façon de se servir du SMC. La page est la même sur le SMC et sur l'iPad :
 *   toucher un onglet en haut de l'écran change ce que font les boutons du SMC ; choisir une page sur le SMC change l'écran.
 *   Sans SMC, tout marche pareil au doigt (onglets, ligne d'aide sous les onglets, touches des tranches).
 *
 *   ■1 MIXEUR · ■2 ÉDITION · ■3 SÉQUENCEUR · ■4 PAS À PAS · ■5 CLAVIER · ■6 EFFETS · ■7 MORPHING · ■8 RÉGLAGES
 *
 * Sur le SMC : ⏪ = MODE (les carrés ■1–■8 montrent les pages, celle en cours clignote ; un carré choisit, ⏪ annule) ;
 *   « » = page précédente / suivante. Partout pareil : ⏵ lecture / arrêt · ⏸ enregistrement à la volée (tenir) · ⏺ enregistrement ·
 *   ▲ ▼ piste précédente / suivante · faders = niveaux (sauf MORPHING : son A → son B) · V-pot poussé = valeur par défaut.
 *   ◀ ▶ et ⏩ : selon la page (écrit sous les onglets).
 * Pas de SHIFT (celui du SMC n'envoie rien en MIDI), pas d'appui long : chaque bouton fait une seule chose dans une page.
 *
 * Chaque page est un petit tableau à part (ci-dessous) : rangées de boutons M, S, R, ■ (SEL), molettes, faders, ◀ ▶ ⏩.
 *   rangée : { t: résumé, l(n): étiquette du bouton, on(n): voyant, down(n), up(n), id(n): cible MIDI learn }
 *   molettes : { t, l(n), id(n): cible réglée (relatif), d(n, pas): geste à part (renvoie false si non géré), ring(n): couronne 0–1, push(n) }
 *   nav : { le, ri, ff : { l, a(), on() } }
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PAGES = (() => {
  'use strict';
  const toast = (t) => { if (typeof UI !== 'undefined' && UI.toast) UI.toast(t); };
  const fire = (a, on) => CTRL.fire(a, on);
  const now = () => performance.now();
  const blink = () => now() % 520 < 260;
  const fast = () => now() % 240 < 120;
  const kit = () => { if (typeof UI !== 'undefined') UI.kitRev++; };
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const LIST = ['mix', 'edit', 'seq', 'pas', 'clav', 'fx', 'morph', 'reg'];
  const ROWS = ['M', 'S', 'R', 'SEL'];          // de haut en bas sur le SMC
  const BASE = { R: 0, S: 8, M: 16, SEL: 24 };   // notes Mackie des rangées
  const D = {};
  const row = (t, l, on, down, up, id) => ({ t, l, on, down, up, id });
  const acc = {};
  // accumulateur des molettes (certains réglages veulent plusieurs crans par pas)
  function ticks(k, s, need) { acc[k] = (acc[k] || 0) + s; if (Math.abs(acc[k]) < need) return 0; const d = Math.sign(acc[k]); acc[k] = 0; return d; }
  let saveT = 0;
  const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(() => { TB.commit(); TB.save(); }, 350); };

  // ================= ■1 MIXEUR =================
  // molettes : FILTRE, PANO, ENVOI FX, MACRO 1–4 (◀ ▶ change)
  const MIXB = [{ n: 'FILTRE', id: (n) => 'cut:' + n }, { n: 'PANO', id: (n) => 'p:' + n + ':pan' }, { n: 'ENVOI FX', id: (n) => 'send:' + n }]
    .concat([0, 1, 2, 3].map((k) => ({ n: 'MACRO ' + (k + 1), id: (n) => 'mac:' + n + ':' + k, l: (n) => MACRO.name(n, k) })));
  const mixB = () => MIXB[((ST.mixBank | 0) % MIXB.length + MIXB.length) % MIXB.length];
  const faderLvl = (n) => (ST.smc === 'branche' && ST.smcSwap ? 'send:' + n : 'lvl:' + n);
  D.mix = {
    n: 'MIXEUR', sc: 'pistes',
    rows: {
      M: row('SOURDINE', () => 'MUTE', (n) => !!ST.userMute[n], (n) => fire('mute:' + n), null, (n) => 'mute:' + n),
      S: row('SOLO', () => 'SOLO', (n) => !!ST.solo[n], (n) => fire('solo:' + n), null, (n) => 'solo:' + n),
      R: row('ARMER L’ENREG.', () => 'REC', (n) => !!ST.arm[n], (n) => fire('arm:' + n), null, (n) => 'arm:' + n),
      SEL: row('CHOISIR LA PISTE', () => 'EDIT', (n) => ST.sel === n, (n) => fire('sel:' + n), null, (n) => 'sel:' + n)
    },
    vpot: { t: () => mixB().n, l: (n) => (mixB().l ? mixB().l(n) : mixB().n), id: (n) => mixB().id(n) },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'MOLETTES ◀', a: () => { ST.mixBank = ((ST.mixBank | 0) + MIXB.length - 1) % MIXB.length; toast('MOLETTES : ' + mixB().n); } },
      ri: { l: 'MOLETTES ▶', a: () => { ST.mixBank = ((ST.mixBank | 0) + 1) % MIXB.length; toast('MOLETTES : ' + mixB().n); } },
      ff: { l: 'TOUT RÉTABLIR', on: () => ST.userMute.some((x) => x) || ST.solo.some((x) => x),
        a: () => { ST.userMute.fill(0); ST.solo.fill(0); CTRL.applyMutes(); CTRL.commitSoon(); toast('SOURDINES ET SOLOS ENLEVÉS'); } }
    }
  };

  // ================= ■2 ÉDITION =================
  const epages = () => (ST.fxMode === 2 ? PARAMS.trackFxPages(ST.sel) : ST.fxMode ? PARAMS.FXPAGES : PARAMS.pages(ST.sel));
  const ES = [
    { l: 'SON', on: () => !ST.fxMode, a: () => { ST.fxMode = 0; ST.page = 0; } },
    { l: 'FX PISTE', on: () => ST.fxMode === 2, a: () => { ST.fxMode = 2; ST.page = 0; } },
    { l: 'FX GLOB.', on: () => !!ST.fxMode && ST.fxMode !== 2, a: () => { ST.fxMode = true; ST.page = 0; } },
    { l: 'STYLE', a: () => { fire('rstyle:sel'); kit(); } },
    { l: 'ALÉA', a: () => { fire('rfull:sel'); kit(); } },
    { l: 'MOTIF', a: () => fire('rpat:sel') },
    { l: '◀ PRESET', a: () => { fire('preset:sel:-1'); kit(); } },
    { l: 'PRESET ▶', a: () => { fire('preset:sel:+1'); kit(); } }];
  const sounding = (n) => now() - ST.flash[n] < 140;
  const short = (t) => t.replace('EFFETS PISTE · ', '').replace('OPÉRATEUR ', 'OP ').replace('BATTERIE', 'BATT.').split(' · ')[0].slice(0, 10);
  D.edit = {
    n: 'ÉDITION', sc: 'pistes',
    rows: {
      M: row('PAGE D’ÉDITION', (n) => { const p = epages()[n]; return p ? short(p.n) : '—'; }, (n) => ST.page === n,
        (n) => { if (n < epages().length) { ST.page = n; CTRL.emit('state', 'page'); } }),
      S: row('SON · FX · SONS', (n) => ES[n].l, (n) => !!(ES[n].on && ES[n].on()), (n) => { ES[n].a(); CTRL.emit('state', 'page'); }),
      R: row('JOUER (TENIR)', () => 'JOUER', sounding, (n) => fire('trig:' + n, true), (n) => fire('trig:' + n, false), (n) => 'trig:' + n),
      SEL: row('CHOISIR LA PISTE', () => 'EDIT', (n) => ST.sel === n, (n) => fire('sel:' + n), null, (n) => 'sel:' + n)
    },
    vpot: { t: () => { const p = epages()[Math.min(ST.page, epages().length - 1)]; return 'RÉGLAGES · ' + (p ? p.n : ''); }, l: (n) => { const m = CTRL.meta('slot:' + n); return m ? m.lbl : '—'; }, id: (n) => 'slot:' + n },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'PAGE ◀', a: () => fire('page:-1') }, ri: { l: 'PAGE ▶', a: () => fire('page:+1') },
      ff: { l: 'SON ⇄ FX PISTE', on: () => ST.fxMode === 2, a: () => fire('trkfx:sel') }
    }
  };

  // ================= ■3 SÉQUENCEUR =================
  // M, S = sourdine, solo · R = séquences 1–8 · ■ = séquences 9–16 (allumé = enregistrée, clignote = en cours, rapide = à la mesure suivante)
  function launch(k) { if (!TB.bank.list[k]) { toast('SÉQUENCE ' + (k + 1) + ' VIDE · ENREGISTREZ-LA DANS LA PAGE RÉGLAGES (■8)'); return; } fire('seqslot:' + k); }
  const slotLed = (k) => (TB.bank.pending === k ? fast() : TB.bank.slot === k ? blink() : !!TB.bank.list[k]);
  function lenBy(n, s) { const T = TB.S.pat.t[n]; T.len = clamp(T.len + s, 1, 64); TB.seq.resync(n); CTRL.emit('pattern', n); saveSoon(); }
  D.seq = {
    n: 'SÉQUENCEUR', sc: 'seq',
    rows: {
      M: row('SOURDINE', () => 'MUTE', (n) => !!ST.userMute[n], (n) => fire('mute:' + n), null, (n) => 'mute:' + n),
      S: row('SOLO', () => 'SOLO', (n) => !!ST.solo[n], (n) => fire('solo:' + n), null, (n) => 'solo:' + n),
      R: row('SÉQUENCES 1–8', (n) => 'SÉQ ' + (n + 1), (n) => slotLed(n), (n) => launch(n), null, (n) => 'seqslot:' + n),
      SEL: row('SÉQUENCES 9–16', (n) => 'SÉQ ' + (n + 9), (n) => slotLed(n + 8), (n) => launch(n + 8), null, (n) => 'seqslot:' + (n + 8))
    },
    vpot: { t: 'LONGUEUR DE CHAQUE PISTE', l: () => 'LONGUEUR', d: (n, s) => { const d = ticks('len' + n, s, 2); if (d) lenBy(n, d); }, ring: (n) => (TB.S.pat.t[n].len - 1) / 63,
      push: (n) => { TB.S.pat.t[n].len = 16; TB.seq.resync(n); CTRL.emit('pattern', n); saveSoon(); }, v: (n) => TB.S.pat.t[n].len + ' PAS' },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'PAGE ◀', a: () => fire('seqpage:-1') }, ri: { l: 'PAGE ▶', a: () => fire('seqpage:+1') },
      ff: { l: 'SUIVRE LA LECTURE', on: () => !!ST.follow, a: () => { ST.follow = !ST.follow; toast(ST.follow ? 'L’ÉCRAN SUIT LA LECTURE' : 'L’ÉCRAN NE SUIT PLUS'); } }
    }
  };

  // ================= ■4 PAS À PAS (piste choisie) =================
  // 32 boutons = 32 pas : M = 1–8, S = 9–16, R = 17–24, ■ = 25–32 (◀ ▶ : pas 33–64)
  function stepLed(k) {
    const i = ST.sel, T = TB.S.pat.t[i], idx = (ST.stepWin | 0) * 32 + k, on = idx < T.len && !!T.s[idx].on, pos = TB.playing ? ST.pos[i] : -1;
    return idx === pos ? !on : on;
  }
  const pasRow = (k0) => row('PAS', (n) => String((ST.stepWin | 0) * 32 + k0 + n + 1), (n) => stepLed(k0 + n), (n) => MODES.stepToggle(k0 + n));
  const encB = () => !!ST.stepEnc;
  D.pas = {
    n: 'PAS À PAS', sc: 'pas', layer: 'pas',
    enter() { ST.stepLast = -1; ST.stepRow = 0; const T = TB.S.pat.t[ST.sel]; ST.stepWin = clamp(ST.stepWin | 0, 0, T.len > 32 ? 1 : 0); },
    rows: { M: Object.assign(pasRow(0), { t: 'PAS 1–8' }), S: Object.assign(pasRow(8), { t: 'PAS 9–16' }), R: Object.assign(pasRow(16), { t: 'PAS 17–24' }), SEL: Object.assign(pasRow(24), { t: 'PAS 25–32' }) },
    vpot: { t: () => (encB() ? 'RÉGLAGES DE LA PISTE ET DU DERNIER PAS' : 'NOTE DES 8 PAS DE LA RANGÉE TOUCHÉE'), l: (n) => MODES.encView(encB())[n][0],
      d: (n, s) => MODES.stepEnc(n, s, encB()), ring: (n) => MODES.stepRing(n, encB()), push: (n) => MODES.stepEncReset(n, encB()) },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'PAS 1–32', on: () => !(ST.stepWin | 0), a: () => fire('win:-1') }, ri: { l: 'PAS 33–64', on: () => (ST.stepWin | 0) === 1, a: () => fire('win:+1') },
      ff: { l: 'MOLETTES : NOTES ⇄ RÉGLAGES', on: encB, a: () => { ST.stepEnc = ST.stepEnc ? 0 : 1; toast(ST.stepEnc ? 'MOLETTES : LONGUEUR · RÉSOLUTION · SENS · DÉCALAGE · PROBA · RATCHET · DURÉE · ACCENT' : 'MOLETTES : NOTES DES PAS'); } }
    }
  };

  // ================= ■5 CLAVIER (piste choisie) =================
  // 4 rangées = 4 octaves de la gamme (■ en bas = la plus grave) ; voyant allumé = tonique (inversé quand on appuie)
  const held = new Set();
  function scale() { const t = TB.tonal.get(); return t.on ? { r: t.root | 0, i: TB.tonal.SCALES[t.sc].i } : { r: 0, i: [0, 2, 4, 5, 7, 9, 11] }; }
  const KROW = { SEL: 0, R: 1, S: 2, M: 3 };
  function kNote(rw, c) {
    const S = scale(), L = S.i.length, d = KROW[rw] * L + c, base = typeof KEYS !== 'undefined' && KEYS.baseOf ? KEYS.baseOf(ST.sel) : 48;
    return { n: base + S.r + 12 * Math.floor(d / L) + S.i[d % L], root: d % L === 0 };
  }
  const kRow = (rw, t) => row(t, (c) => PARAMS.note(kNote(rw, c).n), (c) => held.has(rw + c) !== kNote(rw, c).root,
    (c) => { held.add(rw + c); if (typeof KEYS !== 'undefined' && KEYS.start) KEYS.start('smc' + rw + c, kNote(rw, c).n, 0.85); },
    (c) => { held.delete(rw + c); if (typeof KEYS !== 'undefined' && KEYS.stop) KEYS.stop('smc' + rw + c); });
  D.clav = {
    n: 'CLAVIER', sc: 'clavier',
    exit() { for (const k of [...held]) { held.delete(k); if (typeof KEYS !== 'undefined' && KEYS.stop) KEYS.stop('smc' + k); } },
    rows: { M: kRow('M', 'OCTAVE 4 (AIGU)'), S: kRow('S', 'OCTAVE 3'), R: kRow('R', 'OCTAVE 2'), SEL: kRow('SEL', 'OCTAVE 1 (GRAVE)') },
    vpot: { t: () => { const p = PARAMS.pages(ST.sel)[Math.min(ST.page, PARAMS.pages(ST.sel).length - 1)]; return 'SON DE LA PISTE · ' + (p ? p.n : ''); }, l: (n) => { const m = CTRL.meta('slot:' + n); return m ? m.lbl : '—'; }, id: (n) => 'slot:' + n },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'OCTAVE −', a: () => { if (typeof KEYS !== 'undefined' && KEYS.oct) KEYS.oct(-1); } }, ri: { l: 'OCTAVE +', a: () => { if (typeof KEYS !== 'undefined' && KEYS.oct) KEYS.oct(1); } },
      ff: { l: 'ARMER LA PISTE', on: () => !!ST.arm[ST.sel], a: () => fire('arm:' + ST.sel) }
    }
  };

  // ================= ■6 EFFETS (effets de jeu sur tout le mix) =================
  const pk = (n) => (ST.pfxPage | 0) * 8 + n;
  D.fx = {
    n: 'EFFETS', sc: 'effets',
    rows: {
      M: row('ENVOI AUX EFFETS', () => 'ENVOI', (n) => !!TB.S.kit.pfxs[n], (n) => fire('pfxs:' + n), null, (n) => 'pfxs:' + n),
      S: row('SOURDINE', () => 'MUTE', (n) => !!ST.userMute[n], (n) => fire('mute:' + n), null, (n) => 'mute:' + n),
      R: row('MAINTENIR L’EFFET', () => 'HOLD', (n) => PFXC.isLatched(pk(n)), (n) => PFXC.latch(pk(n))),
      SEL: row('JOUER L’EFFET (TENIR)', (n) => TB.pfx.names[pk(n)], (n) => !!TB.pfx.on[pk(n)], (n) => PFXC.press(pk(n)), (n) => PFXC.release(pk(n)))
    },
    vpot: { t: 'RÉGLAGE DE CHAQUE EFFET', l: (n) => TB.pfx.names[pk(n)], id: (n) => 'pfxx:' + pk(n), push: (n) => CTRL.set01('pfxx:' + pk(n), 0.5, 'midi') },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'STRAWBERRY', on: () => !(ST.pfxPage | 0), a: () => fire('pfxpage:0') }, ri: { l: 'VANILLA', on: () => (ST.pfxPage | 0) === 1, a: () => fire('pfxpage:1') },
      ff: { l: 'TOUT COUPER', on: () => TB.pfx.on.some((x) => x), a: () => fire('pfxkill') }
    }
  };

  // ================= ■7 MORPHING (son A → son B, piste par piste) =================
  D.morph = {
    n: 'MORPHING', sc: 'pistes', layer: 'morph',
    enter() { MORPH.enter(); }, exit() { MORPH.exit(); },
    rows: {
      M: row('ÉCHANGER A ⇄ B', () => 'A⇄B', (n) => MORPH.get(n) > 0.5, (n) => MORPH.swap(n)),
      S: row('SON B AU HASARD', () => 'B ?', (n) => { const x = MORPH.get(n); return x > 0.02 && x < 0.98; }, (n) => MORPH.randB(n)),
      R: row('PRENDRE B', () => 'B', (n) => MORPH.has(n)[1], (n) => MORPH.capB(n)),
      SEL: row('PRENDRE A', () => 'A', (n) => MORPH.has(n)[0], (n) => MORPH.capA(n))
    },
    vpot: { t: 'NIVEAU', l: () => 'NIVEAU', id: (n) => 'lvl:' + n },
    fader: { t: 'SON A → SON B', id: (n) => 'morph:' + n },
    nav: {
      le: { l: 'TOUT SUR A', a: () => { for (let i = 0; i < 8; i++) MORPH.set(i, 0); toast('TOUTES LES PISTES SUR LE SON A (FADERS : REPRISE AU PASSAGE)'); } },
      ri: { l: 'TOUT SUR B', a: () => { for (let i = 0; i < 8; i++) if (MORPH.has(i)[1]) MORPH.set(i, 1); toast('TOUTES LES PISTES SUR LE SON B'); } },
      ff: { l: 'GARDER LE MÉLANGE', a: () => { MORPH.exit(); for (let i = 0; i < 8; i++) MORPH.capA(i); TB.commit(); TB.save(); toast('MÉLANGE GARDÉ : IL DEVIENT LE SON A DE CHAQUE PISTE'); } }
    }
  };

  // ================= ■8 RÉGLAGES (mémoire, tempo, général) =================
  // M, S = enregistrer la séquence 1–8, 9–16 (deux appuis : le voyant clignote, on confirme) · R = enregistrer le son de la piste
  const armS = new Map();
  function saveSeq(k) {
    const t = armS.get(k);
    if (t && now() - t < 2500) { armS.delete(k); MODES.saveSlot(k); return; }
    armS.clear(); armS.set(k, now()); toast('SÉQUENCE ' + (k + 1) + (TB.bank.list[k] ? ' (PLEINE)' : '') + ' : APPUYEZ ENCORE POUR ENREGISTRER');
  }
  const saveLed = (k) => { const t = armS.get(k); return t && now() - t < 2500 ? fast() : !!TB.bank.list[k]; };
  let taps = [], tapT = 0;
  function tap() {
    const t = now(); tapT = t; taps = taps.filter((x) => t - x < 2500); taps.push(t);
    if (taps.length < 2) { toast('TAP TEMPO : TAPEZ EN RYTHME'); return; }
    const d = (taps[taps.length - 1] - taps[0]) / (taps.length - 1), b = clamp(Math.round(60000 / d), 40, 240);
    CTRL.setValue('bpm', b); toast('TEMPO ' + b);
  }
  const regOpen = (s) => { if (typeof REG !== 'undefined' && REG.open) REG.open(s); };
  const RS = [
    { l: 'MÉTRO', on: () => !!(ST.metro && ST.metro.mode), a: () => fire('metro') },
    { l: 'ANNULER', a: () => fire('undo') }, { l: 'RÉTABLIR', a: () => fire('redo') },
    { l: 'TAP', on: () => now() - tapT < 110, a: tap },
    { l: 'TRANSP. 0', on: () => !!TB.transpose.get(), a: () => fire('transp:0') },
    { l: 'PANIQUE', a: () => { MIDI.panic(); toast('TOUTES LES NOTES SONT COUPÉES'); } },
    { l: 'AUDIO', on: () => ST.regSection === 'audio', a: () => regOpen('audio') },
    { l: 'MIDI', on: () => ST.regSection === 'midi', a: () => regOpen('midi') }];
  const RV = [['bpm', 'TEMPO'], ['shuf', 'SHUFFLE'], ['grv', 'GROOVE'], ['fx:mst.vol', 'VOLUME'], ['fx:rev.ret', 'RÉVERB'], ['fx:bbd.ret', 'DELAY'], ['fx:mst.drive', 'DRIVE'], [null, 'TRANSPOSER']];
  D.reg = {
    n: 'RÉGLAGES', sc: 'reglages',
    rows: {
      M: row('ENREG. SÉQUENCE 1–8', (n) => 'SAUV ' + (n + 1), (n) => saveLed(n), (n) => saveSeq(n)),
      S: row('ENREG. SÉQUENCE 9–16', (n) => 'SAUV ' + (n + 9), (n) => saveLed(n + 8), (n) => saveSeq(n + 8)),
      R: row('ENREG. LE SON DE LA PISTE', () => 'SON', (n) => !!(ST.savedFlash && ST.savedFlash[0] === n && now() - ST.savedFlash[1] < 700), (n) => MODES.saveSound(n)),
      SEL: row('MÉTRO · ANNULER · TAP…', (n) => RS[n].l, (n) => !!(RS[n].on && RS[n].on()), (n) => RS[n].a())
    },
    vpot: { t: 'TEMPO · SHUFFLE · GROOVE · VOLUME · RÉVERB · DELAY · DRIVE · TRANSPOSER', l: (n) => RV[n][1], id: (n) => RV[n][0],
      d: (n, s) => { if (n !== 7) return false; const d = ticks('tr', s, 3); if (d) { TB.transpose.by(d); TB.save(); const v = TB.transpose.get(); toast('TRANSPOSITION ' + (v > 0 ? '+' : '') + v); } return true; },
      ring: (n) => (n === 7 ? (TB.transpose.get() + 24) / 48 : null), push: (n) => (n === 7 ? fire('transp:0') : CTRL.reset(RV[n][0])) },
    fader: { t: 'NIVEAU', id: faderLvl },
    nav: {
      le: { l: 'SECTION ◀', a: () => { if (typeof REG !== 'undefined' && REG.step) REG.step(-1); } }, ri: { l: 'SECTION ▶', a: () => { if (typeof REG !== 'undefined' && REG.step) REG.step(1); } },
      ff: { l: 'MÉTRONOME', on: () => !!(ST.metro && ST.metro.mode), a: () => fire('metro') }
    }
  };

  // ================= changement de page =================
  const cur = () => (D[ST.mpage] ? ST.mpage : 'mix');
  function enter(id) { ST.layer = D[id].layer || 'mix'; if (D[id].enter) D[id].enter(); }
  function go(id, opt) {
    opt = opt || {};
    if (id === '+1' || id === '-1') { const d = id === '+1' ? 1 : -1; let k = LIST.indexOf(cur()); for (let g = 0; g < LIST.length; g++) { k = (k + d + LIST.length) % LIST.length; if (typeof ROLE === 'undefined' || ROLE.pageOK(LIST[k])) break; } id = LIST[k]; }
    if (!D[id]) return;
    const old = cur();
    if (old !== id || opt.force) {
      if (old !== id && D[old].exit) D[old].exit();
      ST.mpage = id; enter(id); CTRL.saveSoon();
      if (!opt.quiet && old !== id) toast('■' + (LIST.indexOf(id) + 1) + ' · ' + D[id].n);
    }
    if (!opt.noShow && typeof UI !== 'undefined' && UI.show && ST.tab !== D[id].sc) UI.show(D[id].sc);
    CTRL.emit('state', 'page');
  }
  // l'écran a changé autrement (action « tab: », bouton d'un autre écran) : la page suit
  function fromScreen(tab) { if (D[cur()].sc === tab) return; const id = LIST.find((p) => D[p].sc === tab); if (id) go(id, { noShow: true, quiet: true }); }
  // au démarrage : on revient à la page d'avant (sauf MORPHING, dont les sons A et B ne sont pas gardés)
  function init() { let id = cur(); if (id === 'morph') id = 'mix'; ST.mpage = id; enter(id); if (typeof UI !== 'undefined' && UI.show) UI.show(D[id].sc); }

  // ================= sélection de page sur un SMC (⏪ MODE puis ■1–■8) =================
  const msel = new Map();   // appareil → { pick, t }
  function modeToggle(dk, pick) { if (msel.has(dk)) msel.delete(dk); else msel.set(dk, { pick, t: now() }); CTRL.emit('state', 'mode'); }
  const modeOn = (dk) => { const m = msel.get(dk); if (m && now() - m.t > 10000) { msel.delete(dk); return false; } return !!m; };

  // ================= événements du SMC (appelés par midi.js) =================
  const rowOf = (n) => (n <= 7 ? 'R' : n <= 15 ? 'S' : n <= 23 ? 'M' : 'SEL');
  // bouton de tranche (note 0–31)
  function button(page, n, on, dk) {
    if (modeOn(dk)) { if (on && n >= 24) { const m = msel.get(dk); msel.delete(dk); m.pick(LIST[n - 24]); CTRL.emit('state', 'mode'); } return; }
    const B = (D[page] || D.mix).rows[rowOf(n)]; if (!B) return;
    if (on) { if (B.down) B.down(n & 7); } else if (B.up) B.up(n & 7);
    CTRL.emit('state', 'btn');
  }
  // molette : renvoie la cible à régler (en relatif) ou null si la page l'a traitée elle-même
  function vpot(page, n, s) { const V = (D[page] || D.mix).vpot; if (V.d && V.d(n, s) !== false) return null; return V.id ? V.id(n) : null; }
  function push(page, n) { const V = (D[page] || D.mix).vpot; if (V.push) { V.push(n); return; } const id = V.id && V.id(n); if (id) CTRL.reset(id); }
  const faderId = (page, n) => { const F = (D[page] || D.mix).fader; return F ? F.id(n) : 'lvl:' + n; };
  function ring(page, n) { const V = (D[page] || D.mix).vpot; if (V.ring) { const r = V.ring(n); if (r != null) return clamp(r, 0, 1); } const id = V.id && V.id(n); return id && CTRL.meta(id) ? CTRL.get01(id) : null; }
  // boutons du bas : mode, bl/br (page), up/dn (piste), le/ri/ff (selon la page)
  function nav(page, nm, on, dk, pick) {
    const P = D[page] || D.mix, c = P.nav && P.nav[nm];
    if (!on) { if (c && c.up) c.up(); return; }
    if (nm === 'mode') { modeToggle(dk, pick); return; }
    if (nm === 'up' || nm === 'dn') { fire(nm === 'up' ? 'sel:-1' : 'sel:+1'); return; }
    if (nm === 'bl' || nm === 'br') { if (modeOn(dk)) msel.delete(dk); pick(LIST[(LIST.indexOf(page) + (nm === 'br' ? 1 : -1) + LIST.length) % LIST.length]); return; }
    if (c && c.a) { c.a(); CTRL.emit('state', 'nav'); }
  }
  // voyants des 32 boutons (index = note Mackie)
  function leds(page, dk) {
    const W = new Array(32).fill(false);
    if (modeOn(dk)) { const b = blink(); LIST.forEach((p, k) => { W[24 + k] = p === page ? b : true; }); return W; }
    const P = D[page] || D.mix;
    for (const r of ROWS) { const B = P.rows[r]; if (!B || !B.on) continue; for (let n = 0; n < 8; n++) W[BASE[r] + n] = !!B.on(n); }
    return W;
  }
  function navLed(page, nm, dk) {
    if (nm === 'mode') return modeOn(dk) ? blink() : false;
    const c = ((D[page] || D.mix).nav || {})[nm]; return !!(c && c.on && c.on());
  }

  // ================= textes (écran) =================
  const txt = (x) => (typeof x === 'function' ? x() : x || '');
  function info(page) {
    const P = D[page || cur()] || D.mix, nv = P.nav || {};
    return { id: page || cur(), n: P.n, k: LIST.indexOf(page || cur()) + 1, rows: ROWS.map((r) => [r === 'SEL' ? '■' : r, P.rows[r] ? P.rows[r].t : '']), v: txt(P.vpot.t), f: txt(P.fader.t),
      le: nv.le ? nv.le.l : '', ri: nv.ri ? nv.ri.l : '', ff: nv.ff ? nv.ff.l : '', ffOn: !!(nv.ff && nv.ff.on && nv.ff.on()), leOn: !!(nv.le && nv.le.on && nv.le.on()), riOn: !!(nv.ri && nv.ri.on && nv.ri.on()) };
  }
  const rowDef = (page, r) => (D[page || cur()] || D.mix).rows[r] || null;
  const label = (page, r, n) => { const B = rowDef(page, r); return B ? String(B.l(n)) : ''; };
  const vlabel = (page, n) => { const V = (D[page || cur()] || D.mix).vpot; return V.l ? String(V.l(n)) : ''; };
  function navFire(nm) { nav(cur(), nm, true, 'ecran', (id) => go(id)); }
  return {
    LIST, ROWS, BASE, D, go, init, fromScreen, cur, info, rowDef, label, vlabel, navFire,
    button, vpot, push, faderId, ring, nav, leds, navLed, modeOn, anyMode: () => { for (const k of [...msel.keys()]) modeOn(k); return msel.size > 0; },
    name: (id) => (D[id] ? D[id].n : ''), stripKnob: (page, n) => { const p = page || cur(); return p === 'mix' ? mixB().id(n) : p === 'morph' ? 'lvl:' + n : 'cut:' + n; },
    stripKnobLabel: (page) => { const p = page || cur(); return p === 'mix' ? mixB().n : p === 'morph' ? 'NIVEAU' : 'FILTRE'; }
  };
})();
