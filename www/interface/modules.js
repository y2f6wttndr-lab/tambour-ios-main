/* TAMBOUR·5 — interface : REGISTRE DES MODULES (nouvelle interface). Un seul endroit dit ce qu'un iPad fait.
 * Un module réunit : un moteur (ou aucun : télécommande), des écrans, les pages du SMC qu'il montre (■1–■8 de pages.js,
 * jamais de page vierge), les touches de la barre (MÉMOIRE, DJ, PADS, PERSO), l'écran de départ, et les niveaux d'iPad
 * auxquels il convient :
 *   A = complet (iPad récent : 8 pistes, tous les écrans)
 *   B = allégé (iPad mini 4, Air 2, 5e–7e génération : ÉCO, 4 pistes au plus)
 *   C = télécommande (vieil iPad : aucun son, tout part en MIDI)
 * Le niveau ne bloque rien : il PROPOSE un module. Le rôle (ui-roles.js) lit ce registre ; il n'a plus sa propre liste.
 * Le niveau se règle dans RÉGLAGES › RÔLE ; sans choix, il est MESURÉ au premier lancement (rendu hors ligne chronométré,
 * sans son) et, si la mesure n'a pas pu se faire, estimé par les cœurs et la mémoire de l'appareil.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const MODULES = (() => {
  'use strict';
  const KEY = 'tambour5.niveau';
  const ALL = ['mix', 'edit', 'seq', 'pas', 'clav', 'fx', 'morph', 'reg'];
  // ecrans : écrans que le module utilise (U.screens) ; pages : pages du SMC montrées ; touches : mem, dj, pads, perso
  const LIST = [
    { id: 'rythme', n: 'BOÎTE À RYTHMES', d: 'Tout TAMBOUR : 8 pistes, SMC, toutes les pages.', niveaux: ['A'], moteur: 1,
      ecrans: ['pistes', 'seq', 'clavier', 'effets', 'pas', 'reglages', 'dj', 'sampler'], pages: ALL, touches: ['mem', 'dj', 'pads'], depart: 'mix', eco: 0 },
    // [4 PISTES] iPad plus ancien : 4 pistes tournent (les autres ne calculent rien), chacune avec son moteur ; ÉCO ; écran portrait.
    // Pas sur un iPad de niveau C (TÉLÉCOMMANDE iPAD MINI) : il n'a pas de son, le mode 4 pistes se règle sur l'iPad piloté.
    { id: 'quatre', n: '4 PISTES', d: 'iPad plus ancien : 4 pistes au choix tournent, les autres ne calculent rien (moins de craquements). Le moteur de chaque piste se choisit (batterie, synthé, échantillons…). Écran portrait : 10 touches, grand écran, 4 pistes.', niveaux: ['B'], moteur: 1,
      ecrans: ['pistes', 'seq', 'pas', 'effets', 'reglages', 'sampler'], pages: ['mix', 'edit', 'seq', 'pas', 'fx', 'reg'], touches: ['mem', 'pads'], depart: 'mix', eco: 1, quatre: [0, 1, 4, 7] },
    { id: 'sampler', n: 'SAMPLER', d: '4 banques de 16 pads, forme d’onde, accordage, matrice 2 × 2 à 8 × 8, clavier.', niveaux: ['A', 'B'], moteur: 1,
      ecrans: ['sampler', 'pistes', 'clavier', 'effets', 'reglages'], pages: ['edit', 'clav', 'fx', 'reg'], touches: ['mem', 'pads'], depart: 'sampler', eco: 0 },
    { id: 'padsxy', n: 'PADS + XY', d: 'Pads (patterns, couches) et effets STRAWBERRY / VANILLA de l’écran DJ.', niveaux: ['A', 'B'], moteur: 1,
      ecrans: ['dj', 'effets', 'reglages'], pages: ['fx', 'reg'], touches: ['mem', 'dj'], depart: 'dj', eco: 0 },
    { id: 'dj', n: 'DJ', d: '2 platines, formes d’onde, pads, crossfader, entrée timecode / THRU.', niveaux: ['A', 'B'], moteur: 1,
      ecrans: ['dj', 'pistes', 'reglages'], pages: ['mix', 'reg'], touches: ['mem', 'dj'], depart: 'dj', eco: 0 },
    { id: 'perso', n: 'MON INTERFACE', d: 'Votre interface (écran PERSO), avec la barre réduite à RÉGLAGES.', niveaux: ['A', 'B', 'C'], moteur: 1,
      ecrans: ['perso', 'reglages'], pages: ['reg'], touches: ['mem', 'perso'], depart: 'perso', eco: 0 },
    { id: 'telecommande', n: 'TÉLÉCOMMANDE', d: 'Aucun son ici : vos gestes (écran PERSO et tous les écrans) pilotent un autre TAMBOUR par MIDI (câble, Bluetooth, MIDI réseau), sur le canal 16.', niveaux: ['B', 'C'], moteur: 0,
      ecrans: ['perso', 'pistes', 'reglages'], pages: ['mix', 'reg'], touches: ['perso'], depart: 'perso', eco: 1, remote: 1 },
    // [MODE 4 PISTES] l'écran seul, en portrait, sans pistes ni son : un iPad mini (même sous iOS 12) qui pilote le gros iPad
    { id: 'mini', n: 'TÉLÉCOMMANDE iPAD MINI', d: 'Aucun son ici : les 10 touches et le grand écran du mode 4 pistes, en portrait, sans les pistes. Tout part en MIDI vers le gros iPad (câble, Bluetooth, MIDI réseau), sur le canal 16.', niveaux: ['C'], moteur: 0,
      ecrans: ['pistes', 'reglages'], pages: ['mix', 'edit', 'seq', 'pas', 'fx', 'reg'], touches: [], depart: 'mix', eco: 1, remote: 1, ecranSeul: 1 },
    { id: 'clavier', n: 'CLAVIER', d: 'Clavier, arpège, gamme, et l’édition du son.', niveaux: ['A', 'B'], moteur: 1,
      ecrans: ['clavier', 'pistes', 'reglages'], pages: ['edit', 'clav', 'reg'], touches: ['mem'], depart: 'clav', eco: 0 }
  ];
  // module proposé par niveau (jamais imposé)
  const PROPOSE = { A: 'rythme', B: 'quatre', C: 'mini' };
  const get = (id) => LIST.find((m) => m.id === id) || null;
  // rôle (format de ui-roles.js) tiré d'un module
  const role = (m) => ({ id: m.id, n: m.n, d: m.d, pages: m.pages.slice(), keys: m.touches.slice(), start: m.depart, eco: m.eco, remote: m.remote || 0, ecranSeul: m.ecranSeul || 0, niveaux: m.niveaux.slice(), quatre: m.quatre ? m.quatre.slice() : null });
  const roles = () => LIST.map(role);

  // ---- niveau de l'iPad ----
  function choisi() { try { const v = localStorage.getItem(KEY); return v === 'A' || v === 'B' || v === 'C' ? v : null; } catch (e) { return null; } }
  // estimation provisoire : sans AudioWorklet = télécommande ; peu de cœurs ou peu de mémoire = allégé ; sinon complet
  function estime() {
    try {
      if (typeof AudioWorkletNode === 'undefined') return 'C';
      const c = navigator.hardwareConcurrency || 4, m = navigator.deviceMemory || 4;
      return c <= 2 || m <= 2 ? 'B' : 'A';
    } catch (e) { return 'A'; }
  }
  // [MESURE] un rendu hors ligne silencieux dit ce que l'appareil sait faire : s'il rend 3 s de musique au moins trois
  // fois plus vite que le temps réel (×3 = un tiers du budget audio), il tient le niveau complet ; plus lent, on propose
  // le niveau allégé. Le résultat est gardé et ne remplace jamais un choix fait à la main. Aucune mesure ne propose C :
  // C = pas d'AudioWorklet, donc pas de son du tout.
  const MK = 'tambour5.niveau.mesure';
  let MEM = null, MEMLU = false, MESURE = null;
  function mesure() {
    if (MEMLU) return MEM;
    MEMLU = true;
    try { const j = JSON.parse(localStorage.getItem(MK) || 'null'); MEM = j && typeof j === 'object' ? j : null; } catch (e) { MEM = null; }
    return MEM;
  }
  function setMesure(n, f, echec) {
    MEM = { n: n || '', f: Math.round((+f || 0) * 10) / 10, e: echec ? 1 : 0, t: Date.now() }; MEMLU = true;
    try { localStorage.setItem(MK, JSON.stringify(MEM)); } catch (e) { /* stockage absent ou plein */ }
  }
  // rendu de 3 s de musique hors ligne : silencieux, sans toucher au son en cours (refusé si le moteur tourne déjà)
  function mesurer() {
    if (MESURE) return MESURE;
    if (typeof TB === 'undefined' || !TB.render || typeof OfflineAudioContext === 'undefined') return Promise.resolve(null);
    if (TB.ctx) return Promise.resolve(null);
    const sec = 3;
    MESURE = (async () => {
      try {
        const t0 = performance.now();
        await TB.render(sec, { pattern: 1 });
        const dt = Math.max(1, performance.now() - t0), f = (sec * 1000) / dt, n = f >= 3 ? 'A' : 'B';
        setMesure(n, f, 0);
        return { n, f };
      } catch (e) { setMesure('', 0, 1); return null; }
      finally { MESURE = null; }
    })();
    return MESURE;
  }
  // une seule fois, au démarrage, et seulement si l'utilisateur n'a rien choisi et qu'aucune mesure n'existe déjà
  function mesureAuto() {
    const M = mesure();
    if (choisi() || (M && (M.n || M.e))) return;
    setTimeout(() => { if (!TB.ctx) mesurer(); }, 600);
  }
  const niveau = () => choisi() || (mesure() && mesure().n) || estime();
  function setNiveau(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* rien */ } }
  const pour = (niv) => LIST.filter((m) => m.niveaux.includes(niv));
  const NOMS = { A: 'A · COMPLET', B: 'B · ALLÉGÉ', C: 'C · TÉLÉCOMMANDE' };
  // le démarrage attend la fin d'une mesure en cours (elle rend hors ligne, sans son)
  const attendre = () => MESURE || Promise.resolve();
  return { LIST, ALL, PROPOSE, NOMS, get, roles, niveau, estime, choisi, setNiveau, pour, propose: () => PROPOSE[niveau()], mesure, mesurer, mesureAuto, setMesure, attendre };
})();
