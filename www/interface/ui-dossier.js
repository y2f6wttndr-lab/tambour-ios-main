/* TAMBOUR·5 — interface : DOSSIER TAMBOUR (v2 point 8, v3 « fichiers »). Dans l'app iPad : Documents › TAMBOUR, visible dans
 * l'app Fichiers et dans Finder / iTunes (partage de fichiers). Module officiel @capacitor/filesystem.
 *   TAMBOUR/SONGS  KITS  PATTERNS   un fichier .json par élément de la bibliothèque
 *           SONS  ROLES  CONTROLEURS  SKINS   les bibliothèques de l'interface (un fichier chacune)
 *           BOUCLES                   les boucles enregistrées, en .wav
 *           PROJETS                   le projet en cours (et ceux qu'on y dépose)
 * RANGER écrit tout ; REPRENDRE lit ce qu'on y a déposé (fichiers .json de TAMBOUR) et l'ajoute à la bibliothèque.
 * Sur PC, le module n'existe pas : MÉMOIRE › SONGS › EXPORTER / IMPORTER fait le même travail en un fichier.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const STORE = (() => {
  'use strict';
  const FS = () => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) || window.TAMBOUR_FS_ESSAI || null;
  const D = 'DOCUMENTS', ROOT = 'TAMBOUR';
  const DIR = { song: 'SONGS', kit: 'KITS', pattern: 'PATTERNS' }, DOC = { sons: 'SONS', roles: 'ROLES', interfaces: 'ROLES', controleurs: 'CONTROLEURS', skins: 'SKINS' };
  const safe = (n) => String(n).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);
  const put = (path, data, bin) => FS().writeFile(Object.assign({ path: ROOT + '/' + path, data, directory: D, recursive: true }, bin ? {} : { encoding: 'utf8' }));
  function b64(ab) { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  async function exportAll() {
    if (!FS()) return 0; let n = 0;
    const lib = JSON.parse(await TB.lib.export());
    for (const it of lib.items) {
      if (it.kind === 'doc') { const d = DOC[it.name]; if (!d) continue; await put(d + '/' + safe(it.name) + '.json', JSON.stringify({ format: 'tambour5-lib', version: 1, items: [it] })); n++; continue; }
      const d = DIR[it.kind]; if (!d) continue; await put(d + '/' + safe(it.name) + '.json', JSON.stringify({ format: 'tambour5-lib', version: 1, items: [it] })); n++;
    }
    try { for (const b of await TB.boucles.list()) { const r = await TB.boucles.get(b.id); const wav = r && (r.wav || r.data); if (wav) { await put('BOUCLES/' + safe(b.name) + '.wav', b64(wav instanceof Blob ? await wav.arrayBuffer() : wav), true); n++; } } } catch (e) { /* pas de boucles */ }
    await put('PROJETS/projet-en-cours.json', CTRL.projectJSON()); n++;
    return n;
  }
  async function importAll() {
    if (!FS()) return 0; let n = 0;
    for (const d of ['SONGS', 'KITS', 'PATTERNS', 'SONS', 'ROLES', 'CONTROLEURS', 'SKINS', 'PROJETS']) {
      let L = []; try { L = (await FS().readdir({ path: ROOT + '/' + d, directory: D })).files || []; } catch (e) { continue; }
      for (const f of L) {
        const name = typeof f === 'string' ? f : f.name; if (!/\.json$/i.test(name)) continue;
        try {
          const j = JSON.parse((await FS().readFile({ path: ROOT + '/' + d + '/' + name, directory: D, encoding: 'utf8' })).data);
          if (j.format === 'tambour5-lib') n += await TB.lib.import(j);
          else if (j.format === 'tambour5-projet' || j.format === 'tambour5') { await TB.lib.import({ format: 'tambour5-lib', items: [{ kind: 'song', name: safe(name.replace(/\.json$/i, '')).toUpperCase(), data: j.moteur || j }] }); n++; }
        } catch (e) { console.warn('fichier illisible', name, e); }
      }
    }
    if (typeof MEM !== 'undefined' && MEM.boot) await MEM.boot();
    return n;
  }
  return { exportAll, importAll, get available() { return !!FS(); } };
})();
