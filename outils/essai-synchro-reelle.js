#!/usr/bin/env node
/* TAMBOUR·5 — essai « setup réel simulé » : la synchro tient-elle sous la charge d'un vrai live ?
 *
 * Ce fichier sert DEUX FOIS (comme outils/essai-exemple.js) :
 *   1. `node outils/essai-synchro-reelle.js` : lanceur Node → Chrome headless, scénario ci-dessous.
 *   2. exécuté DANS la page (harnais outils/essai-navigateur.js) : le scénario lui-même.
 *
 * Ce que l'essai reproduit (le plus près possible sans iPad ni platine) :
 *   - réglages « iPad » : LATENCE = LARGE et QUALITÉ = HAUTE avant le démarrage du moteur ;
 *   - deux morceaux STÉRÉO réalistes (grosse caisse, caisse claire, charley, basse, 40 s) à 100 et 128 BPM ;
 *   - platine A en MORCEAU (interne) SYNCHRONISÉE sur TAMBOUR 120, platine B en VINYLE (timecode stéréo
 *     synthétique 1 kHz) SYNCHRONISÉE aussi : c'est le setup hybride tambour + DVS ;
 *   - motif TAMBOUR joué, deux effets de jeu et un effet DJ allumés, hot cues, boucles, scratch simulé ;
 *   - coups de charge du fil principal (45 ms de calcul bloquant toutes les 2 s) comme une analyse ou un geste ;
 *   - chargement d'un morceau sur A PENDANT que B joue (analyse + waveform sur le fil principal) ;
 *   - interruption de l'AudioContext (suspension 0,7 s puis reprise) comme un changement de session iOS.
 *
 * Ce qu'il mesure : l'écart de phase (dPh, en temps) de chaque platine, le tempo réel, la vitesse, la
 * correction PLL (phc), les messages 'shift' envoyés (doit rester 0 : plus de saut de position),
 * et la reprise après chaque perturbation. Écoute impossible en headless : on mesure l'état du moteur.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

if (typeof window === 'undefined' && typeof require === 'function' && require.main === module) {
  const { lancer } = require('./essai-navigateur.js');
  lancer({ page: 'www/index.html', script: __filename, geste: false, timeout: 180000 }).then((bilan) => {
    const m = bilan.resultat && bilan.resultat.mesures;
    let echecs = 0;
    const v = (c, nom, d) => { console.log((c ? 'OK   ' : 'KO   ') + nom + (d ? ' · ' + d : '')); if (!c) echecs++; };
    console.log('');
    console.log('=== essai-synchro-reelle — ' + (bilan.ok ? 'RÉUSSI' : 'ÉCHEC') + ' en ' + bilan.duree + ' ms ===');
    v(bilan.ok, 'bilan du harnais', bilan.erreur || '');
    v(!!m, 'mesures remontées');
    if (m) {
      v(m.charge && m.charge.ok, 'deux morceaux chargés + timecode branché', m.charge ? 'A ' + m.charge.a + ' BPM · B ' + m.charge.b + ' BPM · tc q=' + m.charge.q : '');
      v(m.etablie && m.etablie.maxDPhA < 0.03 && m.etablie.maxDPhB < 0.03, 'calage établi (< 0,03 temps)', m.etablie ? 'A max ' + m.etablie.maxDPhA + ' · B max ' + m.etablie.maxDPhB : '');
      v(m.chargeLive && m.chargeLive.finalA < 0.04 && m.chargeLive.finalB < 0.04, 'calage retrouvé après charge live', m.chargeLive ? 'final A ' + m.chargeLive.finalA + ' · B ' + m.chargeLive.finalB : '');
      v(m.chargeLive && m.chargeLive.shiftTotal === 0, 'aucun saut de position (0 message shift)', m.chargeLive ? 'shifts ' + m.chargeLive.shiftTotal : '');
      v(m.analyse && m.analyse.dPhB < 0.05, 'chargement/analyse pendant la lecture : B reste calée', m.analyse ? 'dPh B ' + m.analyse.dPhB + ' · ' + m.analyse.ms + ' ms' : '');
      v(m.interruption && m.interruption.reprise < 0.05, 'reprise après interruption AudioContext', m.interruption ? 'dPh ' + m.interruption.reprise + ' après 2 s' : '');
      v(m.rendu && m.rendu.nan === 0, 'rendu hors ligne sans NaN', m.rendu ? 'peak ' + m.rendu.peak : '');
      v(m.nan === 0, 'aucune valeur NaN/Inf dans les mesures live', 'nan ' + m.nan);
    }
    for (const t of bilan.exceptions) console.log('EXCEPTION · ' + t);
    for (const t of bilan.erreursConsole) console.log('CONSOLE.ERROR · ' + t);
    console.log('');
    console.log('Mesures : ' + JSON.stringify(m));
    process.exitCode = bilan.ok && echecs === 0 ? 0 : 1;
  }).catch((e) => { console.error('essai-synchro-reelle : ' + (e && e.stack || e)); process.exitCode = 1; });
}

if (typeof window !== 'undefined') {
  globalThis.__TB_RESULTAT = (async () => {
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const arrondi = (x, n = 4) => typeof x === 'number' && isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : x;
    // ---- morceau stéréo réaliste : GC (55 Hz), CC (bruit filtré), CH (bruit aigu), basse (dents de scie) ----
    function wavStereo(sec, bpm, sr) {
      const n = Math.round(sec * sr), per = 60 / bpm, b = new ArrayBuffer(44 + n * 4), v = new DataView(b);
      let o = 0; const w = (s) => { for (let i = 0; i < s.length; i++) v.setUint8(o++, s.charCodeAt(i)); };
      w('RIFF'); v.setUint32(o, 36 + n * 4, true); o += 4; w('WAVE'); w('fmt '); v.setUint32(o, 16, true); o += 4;
      v.setUint16(o, 1, true); o += 2; v.setUint16(o, 2, true); o += 2; v.setUint32(o, sr, true); o += 4;
      v.setUint32(o, sr * 4, true); o += 4; v.setUint16(o, 4, true); o += 2; v.setUint16(o, 16, true); o += 2;
      w('data'); v.setUint32(o, n * 4, true); o += 4;
      let ph = 0, lp = 0, hp = 0, bl = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = Math.floor(t / per), ph2 = t - k * per;
        const gc = Math.sin(6.2831853 * 55 * ph2) * Math.exp(-ph2 * 35) * .85;
        const cc = (Math.random() * 2 - 1) * Math.exp(-ph2 * 18) * .35;
        lp += .08 * (cc - lp);
        const ch = (Math.random() * 2 - 1) * Math.exp(-ph2 * 90) * .18 - hp; hp += .3 * (ch + hp);
        const note = [55, 55, 65.4, 73.4][k % 4]; bl += .00002 * (Math.sign(Math.sin(6.2831853 * note * t)) - bl);
        const g = (k % 4 === 0) ? 1 : .55;                       // accent sur le temps 1 de chaque mesure
        const L = Math.max(-1, Math.min(1, gc * .8 * g + lp * 1.2 + bl * .25 + ch * .4));
        const R = Math.max(-1, Math.min(1, gc * .8 * g + lp * 1.2 + bl * .25 - ch * .4));
        v.setInt16(o + i * 4, L * 32767, true); v.setInt16(o + i * 4 + 2, R * 32767, true);
      }
      return b;
    }
    const sr = 48000;
    // ---- réglages d'un iPad réel : grand tampon + qualité haute, AVANT le démarrage du moteur ----
    try { localStorage.setItem('tambour5.latence.v3', 'large'); localStorage.setItem('tambour5.qualite', 'haute'); } catch (e) { /* rien */ }
    if (!(TB.ctx && TB.ctx.state === 'running')) {
      const ov = document.getElementById('start'); if (!ov) throw new Error('#start introuvable');
      ov.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, composed: true }));
    }
    const fin = performance.now() + 30000;
    while (!(TB.ctx && TB.ctx.state === 'running')) { if (performance.now() > fin) throw new Error('AudioContext jamais démarré'); await dormir(100); }
    const M = { nan: 0 };
    const charge = {};
    // ---- charge les deux morceaux (analyse comprise) ----
    const t0 = performance.now();
    const ra = await TB.dj.load(0, wavStereo(40, 100, sr), 'A 100 STEREO');
    const rb = await TB.dj.load(1, wavStereo(40, 128, sr), 'B 128 STEREO');
    charge.msAnalyse = Math.round(performance.now() - t0);
    charge.a = ra && ra.bpm; charge.b = rb && rb.bpm;
    charge.aConf = ra && ra.conf; charge.bConf = rb && rb.conf;
    charge.aBar = ra && ra.bar; charge.bBar = rb && rb.bar;
    // ---- platine A : morceau interne, SYNC sur TAMBOUR 120 ----
    TB.setBpm(120);
    TB.dj.src(0, 0); TB.dj.play(0, true); TB.dj.sync(0, true);
    // ---- platine B : vinyle timecode 1 kHz en quadrature, SYNC aussi ----
    const c = TB.ctx, n = sr * 10, tb = c.createBuffer(2, n, sr), l = tb.getChannelData(0), r = tb.getChannelData(1);
    for (let i = 0; i < n; i++) { const ph = 6.2831853 * 1000 * i / sr; l[i] = Math.sin(ph) * .3; r[i] = Math.cos(ph) * .3; }
    const vol = c.createGain(); vol.gain.value = 1;
    const src = c.createBufferSource(); src.buffer = tb; src.loop = true; src.connect(vol); src.start();
    TB.dj.inputNode(vol); TB.dj.src(1, 1); TB.dj.sync(1, true);
    await dormir(1200);
    charge.q = TB.dj.deck(1).q; charge.hz = Math.round(TB.dj.deck(1).hz);
    charge.ok = !!(charge.a && charge.b);
    M.charge = charge;
    // ---- espions : messages envoyés aux platines (sauts 'shift' interdits en régime synchro) ----
    const sp = [0, 1].map((k) => { const D = TB.dj.deck(k), nd = D.node, p = nd.port.postMessage.bind(nd.port), s = { shift: 0, n: 0 }; nd.port.postMessage = (m) => { if (m && m.y) { s.n++; if (m.y === 'shift') s.shift++; } return p(m); }; return { s, p, nd }; });
    const shifts = () => sp[0].s.shift + sp[1].s.shift;
    // ---- effets : deux effets de jeu sur les pistes 1-2, un effet DJ sur la platine A ----
    try { TB.pfx.send(0, true); TB.pfx.set(0, true); TB.pfx.send(1, true); TB.pfx.set(3, true); } catch (e) { /* rien */ }
    try { TB.dj.fx(0, 1); TB.dj.FX.set(0, 1); } catch (e) { /* rien */ }
    TB.play();
    // ---- échantillonnage ----
    const echantillon = () => {
      const o = {};
      for (const k of [0, 1]) {
        const I = TB.dj.info(k);
        if (!I) { o['a' + k] = null; continue; }
        if (!isFinite(I.tempo) || !isFinite(I.pos) || !isFinite(I.dPh == null ? 0 : I.dPh)) M.nan++;
        o['d' + k] = I.dPh == null ? null : arrondi(I.dPh, 4);
        o['t' + k] = arrondi(I.tempo, 2); o['m' + k] = I.mult; o['p' + k] = arrondi(I.speed, 3);
      }
      o.phA = arrondi(TB.dj.deck(0).phc, 4); o.phB = arrondi(TB.dj.deck(1).phc, 4);
      o.S = arrondi(TB.S.bpm, 2); o.shift = shifts();
      return o;
    };
    const maxAbs = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x == null ? 0 : x)), 0);
    // ---- 1. calage établi (4 s) ----
    await dormir(4000);
    const e1 = []; for (let i = 0; i < 20; i++) { e1.push(echantillon()); await dormir(200); }
    M.etablie = { maxDPhA: arrondi(maxAbs(e1.map((x) => x.d0))), maxDPhB: arrondi(maxAbs(e1.map((x) => x.d1))), fin: e1[e1.length - 1] };
    // ---- 2. charge live (12 s) : hot cues, boucles, scratch, effets, coups de charge du fil principal ----
    TB.dj.padMode(0, 0); TB.dj.pad(0, 1, true); TB.dj.pad(0, 2, true);   // deux hot cues posés une fois
    TB.dj.padMode(0, 1);
    const e2 = []; const shiftAvant = shifts();
    for (let i = 0; i < 60; i++) {
      if (i === 10) TB.dj.pad(0, 2, true);                    // boucle 1/2 temps sur A
      if (i === 20) TB.dj.pad(0, 2, true);                    // relâche
      if (i === 24) { TB.dj.padMode(0, 0); TB.dj.pad(0, 1, true); TB.dj.padMode(0, 1); }  // saut hot cue A
      if (i === 32) { src.playbackRate.value = 0.5; }         // main sur le disque (B)
      if (i === 36) { src.playbackRate.value = 1.6; }
      if (i === 40) { src.playbackRate.value = 1.0; }
      if (i === 44) { TB.dj.FX.set(0, TB.dj.FX.on[0] ? 0 : 1); }
      if (i === 48) { const f = performance.now() + 45; while (performance.now() < f) { /* coup de charge */ } }
      if (i === 52) { const f = performance.now() + 45; while (performance.now() < f) { /* coup de charge */ } }
      e2.push(echantillon()); await dormir(200);
    }
    const fin2 = e2[e2.length - 1];
    M.chargeLive = {
      maxDPhA: arrondi(maxAbs(e2.map((x) => x.d0))), maxDPhB: arrondi(maxAbs(e2.map((x) => x.d1))),
      finalA: arrondi(Math.abs(fin2.d0 || 0)), finalB: arrondi(Math.abs(fin2.d1 || 0)),
      shiftTotal: shifts() - shiftAvant, tempoA: fin2.t0, tempoB: fin2.t1, phMax: arrondi(Math.max(maxAbs(e2.map((x) => x.phA)), maxAbs(e2.map((x) => x.phB))))
    };
    // ---- 3. chargement + analyse d'un morceau pendant que B joue (charge du fil principal) ----
    const ta = performance.now();
    await TB.dj.load(0, wavStereo(30, 124, sr), 'A2 124 PENDANT LIVE');
    const msAnalyse = Math.round(performance.now() - ta);
    TB.dj.play(0, true); TB.dj.sync(0, true);
    await dormir(1500);
    M.analyse = { ms: msAnalyse, dPhB: arrondi(Math.abs(TB.dj.info(1).dPh || 0)), dPhA: arrondi(Math.abs(TB.dj.info(0).dPh || 0)), bpmA: arrondi(TB.dj.info(0).tempo, 2) };
    // ---- 4. interruption de l'AudioContext (session iOS) : suspension 0,7 s puis reprise ----
    const reprise = {};
    try {
      await c.suspend(); await dormir(700); await c.resume(); await dormir(2000);
      reprise.reprise = arrondi(Math.max(Math.abs(TB.dj.info(0).dPh || 0), Math.abs(TB.dj.info(1).dPh || 0)));
      reprise.etat = c.state; reprise.bpm = arrondi(TB.S.bpm, 2);
    } catch (e) { reprise.erreur = String(e && e.message || e); reprise.reprise = 9; }
    M.interruption = reprise;
    // ---- 5. rendu hors ligne final (aucun NaN) ----
    TB.stop(); TB.dj.sync(0, false); TB.dj.sync(1, false); TB.dj.play(0, false);
    const tampon = await TB.render(1, { pattern: 1 });
    M.rendu = TB.stats(tampon);
    return { ok: true, mesures: M };
  })();
}
