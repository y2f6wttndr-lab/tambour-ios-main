/* TAMBOUR·5 — interface : MÉMOIRE (bouton de la barre du haut)
 * SONS : enregistrer le son d'une piste sous un nom, le recharger sur une piste du même type, le supprimer.
 *        La bibliothèque est commune à tous les projets de ce navigateur (et part avec l'export du projet).
 * SÉQUENCES : 16 emplacements (pas, courbes, gamme, transposition, shuffle). JOUER charge la séquence (à la mesure suivante
 *        pendant la lecture) ; la séquence en cours garde ses modifications quand on change. ENREGISTRER copie la séquence
 *        en cours dans un emplacement ; VIDER le libère.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const MEM = (() => {
  'use strict';
  const { h, pop, pbtn, seg, toast, clamp } = UI;
  const KEY = 'tambour5.sons.v1';
  const TYPES = { drum: 'BATTERIE', voix: 'VOIX', fm: 'FM', animal: 'ANIMAUX', nappe: 'NAPPES' };
  let lib = null;
  function load() { if (lib) return lib; try { lib = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { lib = {}; } return lib; }
  // [STOCKAGE] les SONS sont rangés dans le grand stockage du navigateur (IndexedDB, document « sons ») ; l'ancien rangement
  // (localStorage) n'est plus qu'une reprise : lu une fois, recopié, puis libéré. En mémoire, la bibliothèque reste synchrone.
  let big = false;
  function store() {
    if (big) { TB.lib.doc.put('sons', lib).catch(() => { big = false; store(); }); return true; }
    try { localStorage.setItem(KEY, JSON.stringify(lib)); return true; } catch (e) { toast('MÉMOIRE DU NAVIGATEUR PLEINE : EXPORTEZ LE PROJET'); return false; }
  }
  async function boot() {
    try { const d = await TB.lib.doc.get('sons'); const old = load();
      if (d && typeof d === 'object') { for (const t in old) d[t] = Object.assign({}, old[t], d[t] || {}); lib = d; }
      big = true; await TB.lib.doc.put('sons', lib); try { localStorage.removeItem(KEY); } catch (e) { /* rien */ }
    } catch (e) { big = false; }
    return big;
  }
  setTimeout(() => { boot(); }, 0);
  const names = (type) => Object.keys(load()[type] || {});
  // withMotif : le motif de la piste (pas, longueur, Div, Mult, sens) est rangé avec le son, dans _motif ; recharger le son rappelle aussi le motif
  function saveSound(i, name, withMotif) {
    const kv = TB.voice.get(i), t = kv.type; load();
    if (withMotif) { const T = TB.S.pat.t[i]; kv._motif = { s: JSON.parse(JSON.stringify(T.s)), len: T.len, div: T.div, mul: T.mul, mode: T.mode }; }
    (lib[t] || (lib[t] = {}))[name] = kv; store();
  }
  function loadSound(i, name) { const kv = TB.S.kit.v[i], o0 = (load()[kv.type] || {})[name]; if (!o0) return false; const o = Object.assign({}, o0), m = o._motif; delete o._motif; const ok = TB.voice.set(i, o);
    if (ok && m) { const T = TB.S.pat.t[i]; T.s = JSON.parse(JSON.stringify(m.s)); T.len = m.len; T.div = m.div; T.mul = m.mul; T.mode = m.mode; TB.seq.resync(i); TB.commit(); } if (ok) { TB.S.kit.v[i].preset = name; TB.save(); CTRL.emit('all'); } return ok; }
  function delSound(type, name) { load(); if (lib[type]) { delete lib[type][name]; store(); } }
  function merge(o) { if (!o || typeof o !== 'object') return; load(); for (const t in o) { if (!TYPES[t]) continue; lib[t] = Object.assign(lib[t] || {}, o[t]); } store(); }
  function freeName(i) {
    const kv = TB.S.kit.v[i], base = kv.preset || (kv.style ? kv.style.toUpperCase() : TB.NAMES[i]);
    const ex = new Set(names(kv.type)); let n = 1, nm = String(base).toUpperCase().slice(0, 18);
    while (ex.has(nm + ' ' + n)) n++; return nm + ' ' + n;
  }

  let loopBars = 4, tab = 0, mode = 0, track = null, delMode = false, confirmK = -1;
  function open(anchor) {
    if (track == null) track = ST.sel;
    pop(anchor, (p) => {
      p.classList.add('wide', 'xwide', 'mem');
      let sig = '';
      const body = h('div', { class: 'mem-b' });
      const head = h('div', { class: 'pop-row' }, h('span', { class: 'pop-t' }, 'MÉMOIRE'), seg(['SONS', 'KITS', 'PATTERNS', 'SONGS', 'BOUCLES', 'AMBIANCES'], tab, (v) => { tab = v; draw(); }));
      p.append(head, body);
      function draw() {
        body.textContent = ''; sig = '';
        if (tab === 0) drawSons(); else if (tab === 1) drawLib('kit'); else if (tab === 2) { drawSeqs(); drawLib('pattern'); } else if (tab === 3) drawLib('song'); else if (tab === 4) drawLoops(); else drawAmb();
      }
      // ---- boucles audio (voir sources/moteur/24-boucles.js) : enregistrées à la mesure, chargées dans les platines DJ (CHARGER) ----
      function drawLoops() {
        const st = h('div', { class: 'pop-v' }, ''), list = h('div', { class: 'pop-row' });
        body.append(h('div', { class: 'pop-s' }, 'ENREGISTRER LE SON DU LIVE · DÉPART UNE MESURE AVANT LA FIN DE LA PHRASE DE 4 · LA BOUCLE COMMENCE À LA PHRASE SUIVANTE'),
          h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'MESURES'), seg(['1', '2', '3', '4'].map((n) => ({ n, v: +n })), loopBars, (v) => { loopBars = v; }),
            pbtn('ENREGISTRER LA BOUCLE', () => { const r = TB.boucles.rec(loopBars); if (!r.ok) toast(r.err); }), pbtn('ANNULER', () => TB.boucles.cancel())),
          st, h('div', { class: 'pop-s' }, 'BANQUE DE BOUCLES (TOUCHER = EFFACER, EN DEUX FOIS)'), list);
        let conf = -1;
        const fill = async () => { list.textContent = ''; let L = []; try { L = await TB.boucles.list(); } catch (e) { list.append(h('div', { class: 'pop-v' }, 'Stockage indisponible sur cet appareil.')); return; }
          if (!L.length) list.append(h('div', { class: 'pop-v' }, 'Aucune boucle pour l’instant.'));
          L.forEach((b) => list.append(pbtn((conf === b.id ? 'EFFACER ? ' : '') + b.name, async () => { if (conf !== b.id) { conf = b.id; fill(); return; } await TB.boucles.del(b.id); conf = -1; fill(); }))); };
        fill();
        let lastSt = -1;
        const tick = () => { if (!st.isConnected) return; const S = TB.boucles.state();
          st.textContent = S.st === 1 ? 'EN ATTENTE · DÉPART DANS ' + S.wait.toFixed(1) + ' S' : S.st === 2 ? '● ENREGISTRE · ' + S.left.toFixed(1) + ' S' : S.st === 3 ? 'SAUVEGARDE…' : S.last ? 'DERNIÈRE : ' + S.last.name + ' (DJ › CHARGER)' : (TB.playing ? 'PRÊT' : 'LANCEZ LA LECTURE ▶ PUIS ENREGISTREZ');
          if (lastSt > 0 && S.st === 0) fill(); lastSt = S.st; setTimeout(tick, 150); };
        tick();
      }
      // ---- bibliothèque (sources/moteur/26-bibliotheque.js) : KITS, PATTERNS, SONGS par nom, dans le grand stockage du navigateur ----
      const LIBT = { kit: ['KIT', 'LES 8 SONS'], pattern: ['PATTERN', 'LA SÉQUENCE EN COURS + SES 8 SONS'], song: ['SONG', 'LE PROJET ENTIER : 16 PATTERNS AVEC LEURS SONS, TEMPO, MIDI'] };
      let libDel = false;
      function drawLib(kind) {
        const [T, what] = LIBT[kind], now = new Date(), def = T + ' ' + String(now.getDate()).padStart(2, '0') + '-' + String(now.getMonth() + 1).padStart(2, '0') + ' ' + String(now.getHours()).padStart(2, '0') + 'H' + String(now.getMinutes()).padStart(2, '0');
        const inp = h('input', { class: 'mem-in', type: 'text', maxlength: '32', value: def, 'aria-label': 'Nom' });
        const list = h('div', { class: 'mem-grid' });
        const doSave = async () => { const nm = (inp.value || '').trim(); if (!nm) { toast('DONNEZ UN NOM'); return; }
          try { const n = await TB.lib.save(kind, nm); toast(T + ' ENREGISTRÉ : ' + n); fill(); } catch (e) { toast('ENREGISTREMENT IMPOSSIBLE : ' + e.message); } };
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') doSave(); });
        body.append(h('div', { class: 'pop-s' }, 'ENREGISTRER ' + what), h('div', { class: 'pop-row' }, inp, pbtn('ENREGISTRER', doSave)),
          h('div', { class: 'pop-s' }, 'MES ' + T + 'S · ' + (libDel ? 'TOUCHEZ POUR SUPPRIMER' : 'TOUCHEZ POUR CHARGER')), list,
          h('div', { class: 'pop-row' }, pbtn(libDel ? 'TERMINER' : 'SUPPRIMER…', () => { libDel = !libDel; draw(); }, libDel ? 'on' : '')));
        const fill = async () => { list.textContent = ''; let L = [];
          try { L = await TB.lib.list(kind); } catch (e) { list.append(h('div', { class: 'pop-v' }, 'Stockage indisponible sur cet appareil.')); return; }
          if (!L.length) list.append(h('div', { class: 'pop-v' }, 'Rien d’enregistré pour l’instant.'));
          L.forEach((x) => list.append(pbtn(x.name + (x.bpm ? ' · ' + x.bpm : ''), async () => {
            if (libDel) { await TB.lib.del(kind, x.name); toast(T + ' SUPPRIMÉ : ' + x.name); fill(); return; }
            try { await TB.lib.load(kind, x.name); UI.kitRev++; CTRL.applyMutes(); CTRL.emit('state', 'all'); toast(T + ' CHARGÉ : ' + x.name); } catch (e) { toast('CHARGEMENT IMPOSSIBLE : ' + e.message); }
          }, libDel ? 'warn' : ''))); };
        fill();
        if (kind === 'song') body.append(h('div', { class: 'pop-s' }, 'TOUTE LA BIBLIOTHÈQUE (KITS, PATTERNS, SONGS) EN UN FICHIER'), h('div', { class: 'pop-row' },
          pbtn('EXPORTER', async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await TB.lib.export()], { type: 'application/json' })); a.download = 'tambour5-bibliotheque.json'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }),
          pbtn('IMPORTER', () => { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json';
            f.onchange = () => { const x = f.files && f.files[0]; if (!x) return; x.text().then((t) => TB.lib.import(t)).then(async (n) => { lib = null; await boot(); toast(n + ' ÉLÉMENTS AJOUTÉS'); fill(); }).catch((e) => toast('IMPORT IMPOSSIBLE : ' + e.message)); }; f.click(); })),
          h('div', { class: 'mem-n' }, 'Charger un song remplace le projet en cours (↶ pour revenir). Les boucles audio restent dans BOUCLES.'));
      }
      // ---- ambiances (presets intelligents, voir sources/moteur/22-ambiances.js) ----
      function drawAmb() {
        body.append(h('div', { class: 'pop-s' }, 'UNE AMBIANCE RÈGLE LE TEMPO, LE SHUFFLE ET LES SONS DU KIT (LA PISTE 5 GARDE LE SIEN) · LES PAS NE CHANGENT PAS · ANNULER ↶ REVIENT AUX SONS D’AVANT'));
        const go = (id) => {
          const r = TB.ambiance.apply(id), a = TB.ambiance.list.find((x) => x.id === r); TB.save(); UI.kitRev++; CTRL.emit('state', 'all');
          if (a) toast('AMBIANCE ' + a.n.toUpperCase() + ' · ' + a.bpm + ' BPM · GÉNÉRER (SÉQUENCEUR) POUR DES PAS NEUFS');
        };
        const row = h('div', { class: 'pop-row' });
        TB.ambiance.list.forEach((a) => row.append(pbtn(a.n.toUpperCase() + ' · ' + a.bpm + ' BPM', () => go(a.id))));
        row.append(pbtn('AU HASARD', () => go('')));
        body.append(row, h('div', { class: 'pop-s' }, 'L’ARPÈGE DE LA PISTE 6 (FM) EST PRÉPARÉ POUR CHAQUE AMBIANCE : ALLUMEZ-LE DANS CLAVIER › ARPÈGE.'));
      }
      // ---- sons ----
      function drawSons() {
        const i = track, kv = TB.S.kit.v[i], list = names(kv.type);
        body.append(h('div', { class: 'pop-s' }, 'PISTE'), seg([...Array(8)].map((_, k) => ({ n: 'T' + (k + 1) + ' ' + TB.NAMES[k], v: k })), i, (v) => { track = v; delMode = false; draw(); }));
        const inp = h('input', { class: 'mem-in', type: 'text', maxlength: '24', value: freeName(i), 'aria-label': 'Nom du son' });
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') doSave(); });
        const doSave = () => {
          const nm = (inp.value || '').trim().toUpperCase().slice(0, 24); if (!nm) { toast('DONNEZ UN NOM AU SON'); return; }
          const ex = names(kv.type).includes(nm); saveSound(i, nm); TB.S.kit.v[i].preset = nm; TB.save();
          toast((ex ? 'SON REMPLACÉ : ' : 'SON ENREGISTRÉ : ') + nm); draw();
        };
        body.append(h('div', { class: 'pop-s' }, 'ENREGISTRER LE SON DE T' + (i + 1) + ' ' + TB.NAMES[i] + ' (' + TYPES[kv.type] + ')'),
          h('div', { class: 'pop-row' }, inp, pbtn('ENREGISTRER', doSave)));
        body.append(h('div', { class: 'pop-s' }, 'MES SONS ' + TYPES[kv.type] + ' (' + list.length + ')' + (list.length ? (delMode ? ' · TOUCHEZ UN SON POUR LE SUPPRIMER' : ' · TOUCHEZ POUR CHARGER SUR T' + (i + 1)) : '')));
        if (!list.length) body.append(h('div', { class: 'pop-v' }, 'Aucun son enregistré pour ce type de piste. Les sons enregistrés se rechargent sur toutes les pistes du même type (BATTERIE : T1 à T4).'));
        else {
          const grid = h('div', { class: 'mem-grid' });
          for (const nm of list.sort()) grid.append(pbtn(nm + ((lib[kv.type] || {})[nm] && lib[kv.type][nm]._motif ? ' + MOTIF' : ''), () => {
            if (delMode) { delSound(kv.type, nm); toast('SON SUPPRIMÉ : ' + nm); draw(); return; }
            if (loadSound(i, nm)) { CTRL.audition(i); toast('T' + (i + 1) + ' ← ' + nm + ((lib[kv.type] || {})[nm]._motif ? ' (SON + MOTIF)' : '')); draw(); }
          }, (delMode ? 'warn ' : '') + (kv.preset === nm ? 'on' : '')));
          body.append(grid, h('div', { class: 'pop-row' }, pbtn(delMode ? 'TERMINER' : 'SUPPRIMER…', () => { delMode = !delMode; draw(); }, delMode ? 'on' : '')));
        }
        body.append(h('div', { class: 'mem-n' }, 'Les sons sont gardés dans le grand stockage de ce navigateur pour tous les projets. MÉMOIRE › SONGS › EXPORTER (bibliothèque) et RÉGLAGES → MÉMOIRE → EXPORTER (projet) les emportent aussi.'));
      }
      // ---- séquences ----
      const cells = [];
      function drawSeqs() {
        cells.length = 0;
        body.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'TOUCHER UN EMPLACEMENT POUR'),
          seg(['JOUER', 'ENREGISTRER ICI', 'VIDER'], mode, (v) => { mode = v; confirmK = -1; })));
        const grid = h('div', { class: 'slots' });
        for (let k = 0; k < 16; k++) {
          const b = h('button', { class: 'slot' }, h('b', {}, String(k + 1)), h('span', {}, ''));
          UI.press(b, { tap: () => tapSlot(k) });
          grid.append(b); cells.push(b);
        }
        body.append(grid);
        body.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'LES SONS SUIVENT LE PATTERN'), seg(['NON', 'OUI'], TB.bank.withKit ? 1 : 0, (v) => { TB.bank.setWithKit(v); toast(v ? 'CHAQUE PATTERN RAPPELLE SES 8 SONS' : 'LES 8 SONS RESTENT QUAND ON CHANGE DE PATTERN'); })));
        body.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'UN EMPLACEMENT VIDE DEVIENT'),
          seg(['UNE COPIE DE LA SÉQUENCE EN COURS', 'UNE SÉQUENCE VIDE'], TB.S.bankNew | 0, (v) => { TB.S.bankNew = v; TB.save(); })));
        body.append(h('div', { class: 'mem-n' }, 'Pendant la lecture, la séquence change à la mesure suivante. Les 16 touches les plus graves du CLAVIER (et d’un clavier MIDI) jouent aussi ces séquences. La séquence en cours garde ses modifications quand on passe à une autre.'));
      }
      function tapSlot(k) {
        const full = !!TB.bank.list[k];
        if (mode === 0) { TB.bank.load(k, false); CTRL.applyMutes(); toast(TB.playing ? 'SÉQUENCE ' + (k + 1) + ' À LA MESURE SUIVANTE' : 'SÉQUENCE ' + (k + 1) + (full ? '' : (TB.S.bankNew ? ' (NOUVELLE, VIDE)' : ' (COPIE)'))); return; }
        if (mode === 1) {
          if (full && confirmK !== k && TB.bank.slot !== k) { confirmK = k; toast('EMPLACEMENT ' + (k + 1) + ' PLEIN · TOUCHEZ ENCORE POUR REMPLACER'); return; }
          confirmK = -1; TB.bank.store(k); toast('SÉQUENCE EN COURS → EMPLACEMENT ' + (k + 1)); return;
        }
        if (!full) return;
        if (confirmK !== k) { confirmK = k; toast('TOUCHEZ ENCORE POUR VIDER L’EMPLACEMENT ' + (k + 1)); return; }
        confirmK = -1; TB.bank.clear(k); toast('EMPLACEMENT ' + (k + 1) + ' VIDÉ');
      }
      const tick = (now) => {
        if (!p.isConnected) return; requestAnimationFrame(tick);
        if (tab !== 2 || !cells.length) return;
        const L = TB.bank.list, cur = TB.bank.slot, pend = TB.bank.pending, bl = Math.floor(now / 250) % 2;
        const s = cur + '|' + pend + '|' + bl + '|' + L.map((x) => (x ? 1 : 0)).join('');
        if (s === sig) return; sig = s;
        cells.forEach((b, k) => {
          const x = L[k], len = x ? Math.max(...x.t.map((T) => T.len)) : 0, nAu = x ? x.t.reduce((a, T) => a + (T.au ? Object.keys(T.au).length : 0), 0) : 0;
          b.classList.toggle('full', !!x); b.classList.toggle('cur', k === cur); b.classList.toggle('pend', k === pend && !!bl);
          b.lastChild.textContent = k === pend ? 'ATTENTE' : x ? len + ' PAS' + (nAu ? ' · ∿' + nAu : '') : 'VIDE';
        });
      };
      requestAnimationFrame(tick);
      draw();
    });
  }
  return { open, boot, lib: () => load(), merge, saveSound, loadSound, names, freeName };
})();
