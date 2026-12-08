/* TAMBOUR·5 — interface : PADS façon Koala (bouton PADS de la barre du haut).
 * 4 banques (A à D) de 16 pads. Chaque banque est une banque ÉCHANTILLONS (module-echantillons.js, SMP.padsNew) : les pads sont les
 * notes 36 à 51. Une piste (T5 à T8) joue la banque : pads, clavier (avec l'arpège), séquenceur et MIDI passent par elle.
 * Par pad : début / fin, boucle, à l'envers, pitch, volume, pan, attaque, release, filtre, groupe de coupure.
 * Remplir un pad : IMPORTER un fichier, ENREGISTRER (le live ou l'entrée), PHRASE TTS (la phrase d'une piste Text to speech),
 * puis DÉCOUPER sur les pads suivants (grille de 2 à 32 morceaux, ou par attaques).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PADS = (() => {
  'use strict';
  const { h, key, press, seg, pop, pbtn, toast, clamp } = UI;
  const BK = 'ABCD', COLS = ['#E8343B', '#F28C28', '#F5D03B', '#46C35A', '#33C8D8', '#3F7CF0', '#9B5CF0', '#E85CB4'];
  let bank = 0, sel = 0, track = 7, banks = [null, null, null, null], ready = null, recMax = 8, recSrc = 'live';

  // les 4 banques de pads, créées au premier passage
  function ensure() {
    if (ready) return ready;
    ready = (async () => {
      await SMP.load();
      for (let b = 0; b < 4; b++) {
        const nm = 'PADS ' + BK[b];
        banks[b] = SMP.list().find((x) => x.pads && x.name === nm) || await SMP.padsNew(nm);
      }
    })();
    return ready;
  }
  const B = () => banks[bank];
  const Z = () => (B() ? B().zones[sel] : null);
  const linked = () => { const kv = TB.S.kit.v[track]; return kv.type === 'sample' && B() && kv.p.bank === B().id; };
  function link() {
    if (!B()) return;
    if (TB.S.kit.v[track].type !== 'sample') TB.setType(track, 'sample');
    TB.setParam(track, 'bank', B().id); TB.setParam(track, 'map', 1); TB.setParam(track, 'mode', 0); TB.setParam(track, 'poly', 16);
    TB.commit(); TB.save(); UI.kitRev++; CTRL.emit('state', 'kit');
    toast('T' + (track + 1) + ' JOUE LA BANQUE ' + BK[bank] + ' · PADS = NOTES 36 À 51 (CLAVIER, SÉQUENCEUR, MIDI)');
  }
  const save = () => { if (B()) SMP.padsSave(B()); };
  function hit(k, on) {
    if (!linked()) { if (on) toast('TOUCHEZ « JOUER SUR T' + (track + 1) + ' » POUR ENTENDRE LA BANQUE'); return; }
    if (on) TB.noteOn(track, SMP.PADN + k, 1); else TB.noteOff(track, SMP.PADN + k);
  }

  function build() {
    // ---- pads ----
    const pads = [], padBox = h('div', { class: 'pd-pads' });
    for (let k = 0; k < 16; k++) {
      const r = 3 - (k >> 2), c = k & 3, b = h('button', { class: 'pd-pad', 'aria-label': 'Pad ' + (k + 1) }, h('b', {}, String(k + 1)), h('span', {}, ''));
      b.style.gridRow = String(r + 1); b.style.gridColumn = String(c + 1); b.style.setProperty('--c', COLS[k >> 1]);
      press(b, { down: () => { sel = k; hit(k, true); b.classList.add('down'); }, up: () => { hit(k, false); b.classList.remove('down'); } });
      pads.push(b); padBox.append(b);
    }
    const bankBox = h('div', {}), trkBox = h('div', {}), linkB = key(150, 36, 'k_sel', 'k_sel_on', 'JOUER SUR T8', { aria: 'Faire jouer cette banque par la piste choisie' });
    press(linkB, { tap: link });
    const left = h('div', { class: 'pd-left kb-scr' }, h('div', { class: 'pd-row' }, h('span', { class: 'kb-t' }, 'BANQUE'), bankBox), padBox,
      h('div', { class: 'pd-row' }, h('span', { class: 'kb-t' }, 'PISTE'), trkBox, linkB), h('div', { class: 'rglass' }));

    // ---- pad choisi : forme d'onde (début / fin), réglages, actions ----
    const nm = h('div', { class: 'pd-nm' }, ''), wv = h('canvas', { class: 'pd-wv', width: 640, height: 120 }), wx = wv.getContext('2d');
    wv.style.touchAction = 'none';
    let wd = null;
    const wpos = (e) => { const r = wv.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
    wv.addEventListener('pointerdown', (e) => { const z = Z(); if (!z || !(z.smp >= 0)) return; e.preventDefault(); try { wv.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      const x = wpos(e); wd = Math.abs(x - z.a) < Math.abs(x - z.b) ? 'a' : 'b'; z[wd] = wd === 'a' ? Math.min(x, z.b - 0.005) : Math.max(x, z.a + 0.005); sig = ''; });
    wv.addEventListener('pointermove', (e) => { if (!wd) return; const z = Z(), x = wpos(e); z[wd] = wd === 'a' ? Math.min(x, z.b - 0.005) : Math.max(x, z.a + 0.005); sig = ''; });
    const wup = () => { if (wd) { wd = null; save(); } }; wv.addEventListener('pointerup', wup); wv.addEventListener('pointercancel', wup);
    // réglages du pad : [clé, libellé, min, max, pas, texte] ; RACINE = note à laquelle le son sort à sa hauteur d'origine
    const NOM = ['DO', 'DO#', 'RÉ', 'RÉ#', 'MI', 'FA', 'FA#', 'SOL', 'SOL#', 'LA', 'LA#', 'SI'];
    const P = [['tune', 'PITCH', -2400, 2400, 100, (v) => (v >= 0 ? '+' : '') + Math.round(v / 100) + ' DT'], ['gain', 'VOLUME', 0, 4, 0.01, (v) => Math.round(v * 100) + ' %'],
      ['pan', 'PAN', -1, 1, 0.01, (v) => (v === 0 ? 'C' : (v < 0 ? 'G ' : 'D ') + Math.round(Math.abs(v) * 100))], ['atk', 'ATTAQUE', 0.001, 1, 0.001, (v) => Math.round(v * 1000) + ' ms'],
      ['rel', 'RELEASE', 0.005, 3, 0.005, (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s')], ['cut', 'FILTRE', 0, 1, 0.01, (v) => (v >= 0.99 ? 'OUVERT' : Math.round(40 * Math.pow(500, v)) + ' Hz')],
      ['grp', 'GROUPE', 0, 6, 1, (v) => (v ? 'G' + v : 'AUCUN')], ['root', 'RACINE', 0, 127, 1, (v) => NOM[v % 12] + (Math.floor(v / 12) - 1)]];
    const ctl = P.map(([k, l, mn, mx, st, f]) => {
      const inp = h('input', { type: 'range', min: mn, max: mx, step: st, class: 'pd-rg', 'aria-label': l }), v = h('span', { class: 'pd-v' });
      inp.addEventListener('input', () => { const z = Z(); if (!z) return; z[k] = +inp.value; v.textContent = f(+inp.value); });
      inp.addEventListener('change', save);
      return { k, inp, v, f, el: h('label', { class: 'pd-c' }, h('span', { class: 'pd-l' }, l), inp, v) };
    });
    const togBox = h('div', { class: 'pd-row' });
    const act = h('div', { class: 'pd-row pd-act' },
      pbtn('IMPORTER', () => file.click()),
      pbtn('ENREGISTRER…', () => recPop(act)),
      pbtn('PHRASE TTS', () => ttsFreeze()),
      pbtn('DÉCOUPER…', () => slicePop(act)),
      pbtn('NORMALISER', async () => { if (!B()) return; const g = await SMP.padNormalize(B(), sel); sig = ''; toast('PAD ' + (sel + 1) + ' · GAIN ' + Math.round(g * 100) + ' %'); }),
      pbtn('RACINE AUTO', async () => { if (!B()) return; const r = await SMP.padDetectRoot(B(), sel); sig = ''; toast(r ? 'PAD ' + (sel + 1) + ' · RACINE ' + NOM[r.note % 12] + (Math.floor(r.note / 12) - 1) : 'PAD ' + (sel + 1) + ' · PAS DE HAUTEUR DÉTECTÉE'); }),
      pbtn('RECADRER', async () => { if (!B()) return; await SMP.padCrop(B(), sel); sig = ''; toast('PAD ' + (sel + 1) + ' RECADRÉ'); }),
      pbtn('ÉTIRER…', () => stretchPop(act)),
      pbtn('AU CLAVIER', () => kbOne()),
      pbtn('EFFACER', async () => { if (!B()) return; await SMP.padClear(B(), sel); sig = ''; toast('PAD ' + (sel + 1) + ' VIDÉ'); }));
    const file = h('input', { type: 'file', accept: 'audio/*,.wav,.aif,.aiff,.mp3,.m4a,.flac,.ogg', style: 'display:none' });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0]; file.value = ''; if (!f || !B()) return;
      try { await TB.init(); const buf = await TB.ctx.decodeAudioData(await f.arrayBuffer()); await SMP.padSet(B(), sel, buf, f.name.replace(/\.[^.]+$/, '')); sig = ''; toast('PAD ' + (sel + 1) + ' ← ' + f.name.toUpperCase()); }
      catch (e) { toast('LECTURE IMPOSSIBLE : FORMAT NON PRIS EN CHARGE'); }
    });
    const right = h('div', { class: 'pd-right kb-scr' }, nm, wv, h('div', { class: 'pd-ctl' }, ctl.map((c) => c.el)), togBox, act, file, h('div', { class: 'rglass' }));
    const el = h('section', { class: 'scr pads hidden' }, h('div', { class: 'pd-main' }, left, right));

    // ---- enregistrer : le live ou l'entrée ; arrêter avant la fin en touchant ARRÊTER ----
    function recPop(anchor) {
      pop(anchor, (p) => {
        p.classList.add('wide');
        const st = h('div', { class: 'pop-v' }, '');
        p.append(h('div', { class: 'pop-t' }, 'ENREGISTRER SUR LE PAD ' + (sel + 1)),
          h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'SOURCE'), seg([{ n: 'LE LIVE', v: 'live' }, { n: 'L’ENTRÉE (THRU)', v: 'in' }], recSrc, (v) => { recSrc = v; })),
          h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'AU PLUS'), seg([2, 4, 8, 16, 30].map((n) => ({ n: n + ' S', v: n })), recMax, (v) => { recMax = v; })),
          h('div', { class: 'pop-row' }, pbtn('● DÉPART', async () => {
            const k = sel, b = B(); if (!b) return;
            try { await TB.init(); const t = setInterval(() => { const S = TB.srec.state(); st.textContent = S.st ? '● ' + S.sec.toFixed(1) + ' / ' + S.max + ' S' : ''; if (!S.st || !st.isConnected) clearInterval(t); }, 100);
              const r = await TB.srec.start(recSrc, recMax); await SMP.padSet(b, k, trim(r), 'REC ' + new Date().toTimeString().slice(0, 5)); sig = ''; toast('PAD ' + (k + 1) + ' ENREGISTRÉ'); }
            catch (e) { toast(String(e.message || e).toUpperCase()); }
          }), pbtn('■ ARRÊTER', () => TB.srec.stop())), st);
      });
    }
    // retire le silence du début et de la fin
    function trim(r) {
      const d = r.ch[0], n = d.length, th = 0.004; let a = 0, b = n - 1; while (a < n && Math.abs(d[a]) < th) a++; while (b > a && Math.abs(d[b]) < th) b--;
      a = Math.max(0, a - 64); b = Math.min(n, b + 256); if (b - a < 64) return r; return { ch: r.ch.map((x) => x.slice(a, b)), sr: r.sr };
    }
    // ---- phrase TTS figée : la phrase d'une piste Text to speech devient l'échantillon du pad ----
    async function ttsFreeze() {
      const tr = [4, 5, 6, 7].find((i) => TB.S.kit.v[i].type === 'tts');
      if (tr == null) { toast('AUCUNE PISTE TEXT TO SPEECH (T5 À T8)'); return; }
      try { await TB.init(); const o = await TB.preview(tr, { sec: 4, sr: Math.max(22050, TB.ctx.sampleRate) });
        const d = o && (o.d || o.data || o); if (!d || !d.length) throw new Error('rendu vide');
        await SMP.padSet(B(), sel, trim({ ch: [Float32Array.from(d)], sr: o.sr || TB.ctx.sampleRate }), 'PHRASE T' + (tr + 1)); sig = '';
        toast('PAD ' + (sel + 1) + ' ← PHRASE DE T' + (tr + 1) + ' · JOUEZ-LA AU CLAVIER SUR T' + (track + 1) + ' (CLAVIER › CHROMATIQUE)'); }
      catch (e) { toast('PHRASE IMPOSSIBLE : ' + String(e.message || e).toUpperCase()); }
    }
    // ---- découper sur les pads suivants ----
    function stretchPop(anchor) {
      const z = Z(); if (!z || !(z.smp >= 0)) { toast('PAD VIDE'); return; }
      pop(anchor, (p) => {
        const go = async (mode, f) => { UI.closePop(); toast('ÉTIREMENT EN COURS…'); const s = await SMP.padStretch(B(), sel, f, mode); sig = ''; toast('PAD ' + (sel + 1) + ' ÉTIRÉ (' + s.toFixed(1) + ' S)'); };
        p.append(h('div', { class: 'pop-t' }, 'ÉTIRER LE PAD ' + (sel + 1) + ' (HAUTEUR CONSERVÉE)'),
          h('div', { class: 'pop-row' }, pbtn('HQ ×0,5', () => go('pv', 0.5)), pbtn('HQ ×2', () => go('pv', 2))),
          h('div', { class: 'pop-row' }, pbtn('EXTRÊME ×2', () => go('ps', 2)), pbtn('EXTRÊME ×4', () => go('ps', 4))),
          h('div', { class: 'pop-v' }, 'HQ : vocodeur de phase, net. EXTRÊME : nappes, très étiré. Le son d’origine reste intact.'));
      });
    }
    function slicePop(anchor) {
      const z = Z(); if (!z || !(z.smp >= 0)) { toast('PAD VIDE'); return; }
      pop(anchor, (p) => {
        const go = async (mode, n) => { UI.closePop(); const c = await SMP.padSlice(B(), sel, mode, n); sig = ''; toast(c + ' MORCEAUX SUR LES PADS ' + (sel + 1) + ' À ' + (sel + c)); };
        p.append(h('div', { class: 'pop-t' }, 'DÉCOUPER LE PAD ' + (sel + 1) + ' (SUR LES PADS ' + (sel + 1) + ' À 16)'),
          h('div', { class: 'pop-row' }, ...[2, 4, 8, 16, 32].map((n) => pbtn('GRILLE ' + n, () => go('grille', n))), pbtn('PAR ATTAQUES', () => go('attaques', 16))),
          h('div', { class: 'pop-v' }, 'Avec 32, seuls les morceaux qui ont un pad libre devant eux sont gardés.'));
      });
    }

    // AU CLAVIER : la piste joue ce seul pad à toutes les hauteurs (CLAVIER, arpège) ; retoucher = retour aux 16 pads
    function kbOne() {
      if (!linked()) link(); const one = (TB.S.kit.v[track].p.map | 0) === 1; TB.setParam(track, 'map', one ? 0 : 1); if (one) TB.setParam(track, 'smp', sel); TB.save(); UI.kitRev++; sig = '';
      toast(one ? 'T' + (track + 1) + ' JOUE LE PAD ' + (sel + 1) + ' À TOUTES LES HAUTEURS (NOTE ' + (SMP.PADN + sel) + ' = HAUTEUR D’ORIGINE)' : 'T' + (track + 1) + ' JOUE LES 16 PADS');
    }
    let sig = '', wsig = '';
    function drawWave(z) {
      const W = wv.width, H = wv.height; wx.fillStyle = '#0c0906'; wx.fillRect(0, 0, W, H);
      if (!z || !(z.smp >= 0)) { wx.fillStyle = CTRL.rgba('.5'); wx.font = '700 14px sans-serif'; wx.fillText('PAD VIDE : IMPORTER, ENREGISTRER OU PHRASE TTS', 16, H / 2); return; }
      const S = B().samples[z.smp], d = S.buf.getChannelData(0), s0 = z.s0, w = z.e0 - z.s0;
      wx.fillStyle = CTRL.rgba('.9');
      for (let x = 0; x < W; x++) { const a = Math.floor(s0 + w * x / W), b = Math.max(a + 1, Math.floor(s0 + w * (x + 1) / W)); let m = 0; for (let j = a; j < b; j += Math.max(1, (b - a) >> 6)) { const v = Math.abs(d[j] || 0); if (v > m) m = v; } const hh = Math.max(1, m * H * 0.48); wx.fillRect(x, H / 2 - hh, 1, hh * 2); }
      wx.fillStyle = 'rgba(0,0,0,.6)'; wx.fillRect(0, 0, z.a * W, H); wx.fillRect(z.b * W, 0, W - z.b * W, H);
      wx.fillStyle = '#7FD8FF'; wx.fillRect(z.a * W - 1, 0, 3, H); wx.fillRect(z.b * W - 2, 0, 3, H);
    }
    return {
      el,
      enter() { ensure().then(() => { sig = ''; }); },
      frame() {
        if (!B()) { ensure(); return; }
        const z = Z(), s = [bank, sel, track, linked(), SMP.rev, B().zones.map((x) => (x.smp >= 0 ? 1 : 0)).join(''), z && [z.a, z.b, z.lp, z.md, z.rev, z.n].join()].join('|');
        if (s === sig) return; sig = s;
        bankBox.textContent = ''; bankBox.append(seg(BK.split('').map((n, v) => ({ n, v })), bank, (v) => { bank = v; sig = ''; }));
        trkBox.textContent = ''; trkBox.append(seg([4, 5, 6, 7].map((v) => ({ n: 'T' + (v + 1), v })), track, (v) => { track = v; sig = ''; }));
        linkB.setLabel('JOUER SUR T' + (track + 1)); linkB.setOn(linked());
        pads.forEach((b, k) => { const x = B().zones[k], full = x.smp >= 0; b.classList.toggle('full', full); b.classList.toggle('sel', k === sel); b.lastChild.textContent = full ? x.n : ''; });
        nm.textContent = 'PAD ' + (sel + 1) + ' · BANQUE ' + BK[bank] + (z && z.smp >= 0 ? ' · ' + z.n : ' · VIDE') + ' · NOTE ' + (SMP.PADN + sel);
        ctl.forEach((c) => { const v = z ? (z[c.k] == null ? 0 : z[c.k]) : 0; c.inp.value = v; c.v.textContent = c.f(+v); });
        togBox.textContent = ''; if (z) togBox.append(h('span', { class: 'pd-l' }, 'LECTURE'), seg(['ONE-SHOT', 'TENU', 'BOUCLE'], z.md != null ? z.md : (z.lp ? 2 : 1), (v) => { z.md = v; z.lp = v === 2 ? 1 : 0; save(); sig = ''; }), h('span', { class: 'pd-l' }, 'À L’ENVERS'), seg(['NON', 'OUI'], z.rev | 0, (v) => { z.rev = v; save(); sig = ''; }));
        const ws = s; if (ws !== wsig) { wsig = ws; drawWave(z); }
      }
    };
  }
  return { build, ensure, get banks() { return banks; } };
})();
