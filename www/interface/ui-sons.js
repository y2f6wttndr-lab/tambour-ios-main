/* TAMBOUR·5 — interface : MOTEUR DE SON de chaque piste et banques d'ÉCHANTILLONS
 * Dans la bulle SONS (toucher Tn sur l'écran d'édition, ou appui long sur STYLE) :
 *   MOTEUR    pistes 1–4 : BATTERIE ou ÉCHANTILLONS · pistes 5–8 : VOIX, FM, ANIMAUX, NAPPES, TB-303, ÉCHANTILLONS (et tout module ajouté)
 *   BANQUE    les banques gardées dans le navigateur · IMPORTER DES FICHIERS… (sons, .sf2, .sfz, .zip) · IMPORTER UN DOSSIER…
 *   ÉCHANTILLON  le son joué (KIT) ; JEU : UN ÉCHANTILLON ou CLAVIER (zones de la banque) · KIT → PISTES 1–4
 * On peut aussi glisser des fichiers ou un dossier sur l'écran : ils vont sur la piste choisie.
 * RÉGLAGES → MÉMOIRE : la liste des banques (taille, renommer, supprimer).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const SONS = (() => {
  'use strict';
  const ACCEPT = 'audio/*,.wav,.wave,.aif,.aiff,.aifc,.mp3,.ogg,.oga,.opus,.flac,.m4a,.aac,.caf,.webm,.sf2,.sfz,.zip';
  const toast = (t) => UI.toast(t);
  const mb = (b) => (b / 1048576 < 0.1 ? '<0,1' : (b / 1048576).toFixed(1).replace('.', ',')) + ' Mo';
  let busy = false;

  // ---------- choisir un preset dans une SoundFont ----------
  function presetPicker(list, name) {
    return new Promise((res) => {
      let done = false; const fin = (v) => { if (done) return; done = true; UI.closePop(); res(v); };
      UI.pop(null, (p) => {
        p.classList.add('wide', 'sf2pick');
        p.append(UI.h('div', { class: 'pop-t' }, 'SOUNDFONT · ' + name.toUpperCase()), UI.h('div', { class: 'pop-v' }, list.length + ' PRESETS · CHOISISSEZ CELUI À IMPORTER (UN PRESET = UNE BANQUE)'));
        const g = UI.h('div', { class: 'pk-g sfl' });
        for (const P of list) g.append(UI.pbtn(String(P.bank).padStart(3, '0') + ':' + String(P.pre).padStart(3, '0') + ' ' + P.n.toUpperCase(), () => fin(P.k)));
        p.append(g, UI.h('div', { class: 'pop-row' }, list.length > 1 ? UI.pbtn('LES ' + Math.min(16, list.length) + ' PREMIERS', () => fin(list.slice(0, 16).map((x) => x.k))) : null, UI.pbtn('ANNULER', () => fin(null))));
      });
      const iv = setInterval(() => { if (done) { clearInterval(iv); return; } if (!document.querySelector('.sf2pick')) { clearInterval(iv); fin(null); } }, 400);
    });
  }

  // ---------- importer puis mettre sur une piste ----------
  async function importTo(files, i) {
    if (busy) { toast('IMPORT EN COURS…'); return null; }
    busy = true;
    try {
      const out = await SMP.importFiles(files, { progress: (t) => toast(t), onPreset: presetPicker });
      const B = out[0]; if (i != null && B) assign(i, B);
      toast(out.length > 1 ? out.length + ' BANQUES IMPORTÉES' : 'BANQUE « ' + B.name.toUpperCase() + ' » · ' + B.zones.length + ' SON' + (B.zones.length > 1 ? 'S' : '') + (i != null ? ' → T' + (i + 1) : ''));
      return out;
    } catch (e) { toast('IMPORT IMPOSSIBLE : ' + String(e.message || e).toUpperCase()); console.warn(e); return null; }
    finally { busy = false; }
  }
  function assign(i, B, smp) {
    if (TB.S.kit.v[i].type !== 'sample') TB.setType(i, 'sample');
    const inst = B.kind === 'instrument';
    TB.setParam(i, 'bank', B.id); TB.setParam(i, 'smp', smp == null ? 0 : smp);
    if (i >= 4) { TB.setParam(i, 'map', inst ? 1 : 0); TB.setParam(i, 'mode', inst ? 1 : 0); }
    TB.commit(); TB.save(); UI.kitRev++; CTRL.emit('state', 'kit');
  }
  // KIT → pistes 1–4 : grosse caisse, tom, caisse claire, charleston d'après les noms
  function kitToDrums(B) { const ord = SMP.kitOrder(B); for (let t = 0; t < 4; t++) assign(t, B, ord[t]); toast('KIT « ' + B.name.toUpperCase() + ' » SUR LES PISTES 1–4'); }
  function pick(dir, i) {
    const inp = UI.h('input', { type: 'file', multiple: true, accept: dir ? null : ACCEPT, style: 'display:none' });
    if (dir) { inp.webkitdirectory = true; inp.setAttribute('webkitdirectory', ''); }
    inp.addEventListener('change', () => { const f = [...inp.files]; inp.remove(); if (f.length) importTo(f, i); });
    document.body.append(inp); inp.click();
  }
  const canDir = () => 'webkitdirectory' in document.createElement('input') && !/iPad|iPhone|iPod/.test(navigator.userAgent);

  // ---------- dans la bulle SONS ----------
  function engineRow(p, i, reopen) {
    const kv = TB.S.kit.v[i], T = TB.types(i);
    p.append(UI.h('div', { class: 'pop-s' }, 'MOTEUR'), UI.seg(T.map((t) => ({ n: t.n, v: t.id })), kv.type, (v) => { if (v === TB.S.kit.v[i].type) return; TB.setType(i, v); UI.kitRev++; CTRL.emit('state', 'kit'); CTRL.audition(i); reopen(); }));
  }
  function bankUI(p, i, reopen) {
    const kv = TB.S.kit.v[i]; if (kv.type !== 'sample') return;
    const L = SMP.list(), B = SMP.get(kv.p.bank);
    p.append(UI.h('div', { class: 'pop-s' }, 'BANQUE'));
    if (L.length) p.append(UI.seg(L.map((b) => ({ n: b.name.toUpperCase().slice(0, 22) + ' · ' + b.zones.length, v: b.id })), kv.p.bank || '', (v) => { assign(i, SMP.get(v)); CTRL.audition(i); reopen(); }));
    else p.append(UI.h('div', { class: 'pop-v' }, 'Aucune banque. Importez des sons (WAV, AIFF, MP3, OGG, FLAC, M4A…), une SoundFont (.sf2), un SFZ ou un ZIP — ou glissez-les sur l’écran.'));
    p.append(UI.h('div', { class: 'pop-row' }, UI.pbtn('IMPORTER DES FICHIERS…', () => { UI.closePop(); pick(false, i); }), canDir() ? UI.pbtn('IMPORTER UN DOSSIER…', () => { UI.closePop(); pick(true, i); }) : null,
      B && B.kind === 'kit' && B.zones.length > 1 ? UI.pbtn('KIT → PISTES 1–4', () => { kitToDrums(B); reopen(); }) : null));
    if (!B) return;
    if (i >= 4) p.append(UI.h('div', { class: 'pop-s' }, 'JEU'), UI.seg([{ n: 'UN ÉCHANTILLON (TRANSPOSÉ)', v: 0 }, { n: 'CLAVIER (ZONES DE LA BANQUE)', v: 1 }], kv.p.map | 0, (v) => { TB.setParam(i, 'map', v); TB.commit(); UI.kitRev++; }));
    if (B.zones.length > 1 && !(i >= 4 && kv.p.map === 1)) {
      p.append(UI.h('div', { class: 'pop-s' }, 'ÉCHANTILLON'));
      const g = UI.h('div', { class: 'pk-g smpl' });
      B.zones.slice(0, 128).forEach((z, k) => { const b = UI.pbtn(z.n.toUpperCase().slice(0, 18), () => { TB.setParam(i, 'smp', k); TB.commit(); UI.kitRev++; CTRL.audition(i); [...g.children].forEach((c, j) => c.classList.toggle('on', j === k)); }); b.classList.toggle('on', (kv.p.smp | 0) === k); g.append(b); });
      p.append(g);
    }
  }

  // ---------- glisser-déposer des fichiers ou d'un dossier sur l'écran ----------
  async function entries(items) {
    const out = [];
    const walk = (en, path) => new Promise((res) => {
      if (en.isFile) en.file((f) => { out.push({ name: path + f.name, get: () => f.arrayBuffer() }); res(); }, () => res());
      else if (en.isDirectory) { const r = en.createReader(), all = []; const rd = () => r.readEntries(async (es) => { if (!es.length) { for (const e of all) await walk(e, path + en.name + '/'); res(); } else { all.push(...es); rd(); } }, () => res()); rd(); }
      else res();
    });
    for (const it of items) { const en = it.webkitGetAsEntry && it.webkitGetAsEntry(); if (en) await walk(en, ''); else { const f = it.getAsFile && it.getAsFile(); if (f) out.push(f); } }
    return out;
  }
  function dropZone(el) {
    el.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', (e) => { if (e.target === el) el.classList.remove('drop'); });
    el.addEventListener('drop', async (e) => {
      if (!e.dataTransfer) return; e.preventDefault(); el.classList.remove('drop');
      const items = [...(e.dataTransfer.items || [])].filter((x) => x.kind === 'file');
      const files = items.length ? await entries(items) : [...e.dataTransfer.files];
      if (files.length) importTo(files, ST.sel);
    });
  }

  // ---------- RÉGLAGES → MÉMOIRE : banques ----------
  function manager() {
    const box = UI.h('div', { class: 'banks' }); let sig = '';
    const rb = (t, fn, c) => { const b = UI.h('button', { class: 'rbtn ' + (c || '') }, t); UI.press(b, { tap: fn }); return b; };
    const draw = () => {
      const L = SMP.list(), s = SMP.rev + '|' + L.length; if (s === sig) return; sig = s; box.textContent = '';
      box.append(UI.h('div', { class: 'rl' }, UI.h('span', { class: 'rk' }, 'ÉCHANTILLONS'), UI.h('div', { class: 'rv' },
        rb('IMPORTER DES FICHIERS…', () => pick(false, null)), canDir() ? rb('IMPORTER UN DOSSIER…', () => pick(true, null)) : null,
        UI.h('span', { class: 'rnote' }, L.length ? L.length + ' banque' + (L.length > 1 ? 's' : '') + ' · ' + mb(L.reduce((a, b) => a + b.size, 0)) + ' dans ce navigateur' : 'aucune banque'))));
      for (const B of L) {
        const used = TB.S.kit.v.map((kv, k) => (kv.type === 'sample' && kv.p.bank === B.id ? 'T' + (k + 1) : null)).filter(Boolean).join(' ');
        box.append(UI.h('div', { class: 'mrow bank' }, UI.h('span', { class: 'src' }, B.name.toUpperCase()), UI.h('span', { class: 'tg' }, (B.kind === 'kit' ? 'KIT' : 'INSTRUMENT') + ' · ' + B.zones.length + ' SON' + (B.zones.length > 1 ? 'S' : '') + ' · ' + mb(B.size) + (used ? ' · ' + used : '') + (B.temp ? ' · NON GARDÉE' : '')),
          rb('→ T' + (ST.sel + 1), () => { assign(ST.sel, B); toast('« ' + B.name.toUpperCase() + ' » → T' + (ST.sel + 1)); }),
          B.kind === 'kit' && B.zones.length > 1 ? rb('KIT → T1–T4', () => kitToDrums(B)) : UI.h('span', {}, ''),
          rb('SUPPRIMER', () => UI.pop(null, (p) => { p.append(UI.h('div', { class: 'pop-t' }, 'SUPPRIMER « ' + B.name.toUpperCase() + ' » ?'), UI.h('div', { class: 'pop-v' }, used ? 'Les pistes ' + used + ' n’auront plus de son.' : 'La banque est effacée de ce navigateur.'),
            UI.h('div', { class: 'pop-row' }, UI.pbtn('SUPPRIMER', () => { SMP.remove(B.id); UI.closePop(); }, 'warn'), UI.pbtn('NON', UI.closePop))); }), 'warn')));
      }
      box.append(UI.h('p', { class: 'rpara' }, 'Les banques restent dans ce navigateur (le fichier projet ne garde que leur nom : sur un autre appareil, réimportez-les). Formats : WAV, AIFF, MP3, OGG, OPUS, FLAC, M4A… ; SoundFont .sf2 (un preset par banque) ; SFZ avec ses fichiers (dossier ou ZIP) ; ZIP. Plusieurs sons dont les noms portent une note (« Piano C4.wav ») deviennent un instrument jouable au clavier ; sinon un kit.'));
    };
    draw(); return { el: box, frame: draw };
  }
  return { engineRow, bankUI, importTo, assign, kitToDrums, pick, dropZone, manager, presetPicker };
})();
