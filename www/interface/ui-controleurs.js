/* TAMBOUR·5 — interface : PROFILS DE CONTRÔLEURS (v3, étape 1). Un profil = les affectations MIDI Learn d'un appareil,
 * enregistrées sous un nom et réutilisables. Brancher un appareil dont le nom correspond à un profil le charge tout seul
 * (s'il n'a encore aucune affectation). Rangés dans le grand stockage (document « controleurs ») : ils partent avec l'export
 * de la bibliothèque. Réglages : RÉGLAGES › MES AFFECTATIONS.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const CTLR = (() => {
  'use strict';
  let profs = [], loaded = false;
  const done = new Set();
  const low = (s) => String(s || '').toLowerCase();
  const devOf = (key) => (MIDI.devices || []).find((d) => d.key === key);
  // une affectation appartient à l'appareil si son port est la clé de l'appareil (ou son nom)
  const mine = (m, d) => m.port !== '*' && (m.port === d.key || low(m.port).includes(low(d.name)) || low(d.name).includes(low(m.port)));
  const persist = () => TB.lib.doc.put('controleurs', profs).catch(() => {});
  async function boot() {
    try { const d = await TB.lib.doc.get('controleurs'); if (Array.isArray(d)) profs = d; } catch (e) { /* pas de stockage */ }
    loaded = true; check();
  }
  function save(key, name) {
    const d = devOf(key); if (!d) return null;
    const maps = MIDI.exportMaps().filter((m) => mine(m, d)).map((m) => Object.assign({}, m, { port: '@' }));
    if (!maps.length) return null;
    const n = String(name || d.name).toUpperCase().slice(0, 32), P = { n, match: low(d.name), maps, date: Date.now() };
    profs = profs.filter((x) => x.n !== n).concat([P]); persist(); return P;
  }
  function load(n, key) {
    const P = profs.find((x) => x.n === n), d = devOf(key); if (!P || !d) return 0;
    const keep = MIDI.exportMaps().filter((m) => !mine(m, d));
    MIDI.importMaps(keep.concat(P.maps.map((m) => Object.assign({}, m, { port: d.key })))); CTRL.saveSoon();
    return P.maps.length;
  }
  function del(n) { profs = profs.filter((x) => x.n !== n); persist(); }
  // reconnaissance : un appareil nouveau, sans affectations, dont le nom contient celui d'un profil → profil chargé
  function check() {
    if (!loaded || typeof MIDI === 'undefined') return;
    for (const d of MIDI.devices || []) {
      if (done.has(d.key)) continue; done.add(d.key);
      if (MIDI.exportMaps().some((m) => mine(m, d) && !m.builtin)) continue;
      const P = profs.find((x) => low(d.name).includes(x.match) || x.match.includes(low(d.name)));
      if (P && load(P.n, d.key)) UI.toast('CONTRÔLEUR ' + d.name.toUpperCase() + ' : PROFIL « ' + P.n + ' » CHARGÉ');
    }
  }
  ST.listeners.push((what) => { if (what === 'midi' || what === 'learn') check(); });
  setTimeout(boot, 0);
  return { boot, save, load, del, check, list: () => profs.slice() };
})();
