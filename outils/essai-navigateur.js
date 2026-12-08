#!/usr/bin/env node
/* TAMBOUR·5 — harnais d'essai : pilote Chrome headless par le protocole DevTools (CDP).
 *
 * Aucune dépendance npm : http/fs/os/net/child_process de Node 22 ou plus, et le
 * WebSocket GLOBAL de Node 22+ pour parler à Chrome. Rien à installer.
 *
 *   En ligne de commande :
 *     node outils/essai-navigateur.js                                   (démarre l'app, vérifie qu'elle tourne)
 *     node outils/essai-navigateur.js --script outils/essai-exemple.js  (scénario dans un fichier)
 *     node outils/essai-navigateur.js --page www/index.html --script outils/mon-scenario.js \
 *          --attente "!!(window.TB && TB.ctx && TB.ctx.state==='running')" --timeout 120000
 *   → affiche sur stdout le résultat en JSON ; code de sortie 0 si ok, 1 sinon.
 *
 *   Depuis un autre script Node (comme outils/essai-exemple.js) :
 *     const { lancer } = require('./outils/essai-navigateur.js');
 *     const r = await lancer({ page: 'www/index.html', script: 'outils/mon-scenario.js' });
 *     // r = { ok, resultat, erreursConsole, exceptions, duree, erreur? }
 *
 * DÉMARRAGE DE L'APP — à savoir avant d'écrire un scénario :
 *   www/index.html ne démarre pas toute seule : le moteur audio attend un GESTE
 *   (règle des navigateurs), posé sur l'écran « TOUCHER POUR DÉMARRER » (#start).
 *   Par défaut le harnais envoie lui-même ce geste (PointerEvent('pointerup') sur
 *   #start), puis attend le prédicat « attente ». Avec { geste: false } (ou
 *   --sans-geste), c'est au scénario de le faire :
 *       const ov = document.getElementById('start');
 *       if (ov) ov.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
 *   et il doit alors attendre lui-même TB.ctx.state === 'running'.
 *   Le geste synthétique n'ouvre PAS de demande de permission : c'est le drapeau
 *   --autoplay-policy=no-user-gesture-required qui laisse le son démarrer.
 *
 * CONDITIONS RÉELLES (file://) :
 *   - la page est chargée en file:///<chemin absolu encodé> ; le drapeau
 *     --allow-file-access-from-files est passé, le moteur charge son AudioWorklet
 *     via des URL blob: puis data: (voir sources/moteur/04-audio.js) ;
 *   - AudioContext, AudioWorklet, MediaDevices, localStorage existent dans Chrome
 *     headless, mais localStorage est propre à chaque profil : le harnais crée un
 *     profil TEMPORAIRE neuf à chaque lancement (donc un état neuf, rejouable) ;
 *   - le module DJ est actif par défaut (TB.dj.on === true) ; l'entrée vinyle
 *     (MediaDevices) n'est PAS ouverte tant qu'une platine ne la demande pas ;
 *   - requestMIDIAccess peut exister sans appareil : ne pas dépendre du MIDI réel
 *     dans un scénario (utiliser TB.midi.inject / MIDI.inject côté page).
 *
 * SÉCURITÉ D'EXÉCUTION : le script de scénario est le CONTENU d'une fonction
 *   async exécutée DANS la page : il peut utiliser TB, UI, TB.dj, document,
 *   AudioContext… et attendre avec await. Il renvoie sa valeur avec return.
 *   Variante pour un fichier qui sert à la fois de lanceur Node et de scénario :
 *   affecter globalThis.__TB_RESULTAT = (async () => { … })() ; le harnais attend
 *   cette promesse et prend sa valeur.
 *
 * NETTOYAGE : garanti par try/finally — WebSocket fermé, Chrome tué
 *   (child.kill puis taskkill /PID /T /F sous Windows), profil temporaire
 *   supprimé (best effort). Port de débogage tiré au hasard entre 9400 et 9800
 *   ET vérifié libre : deux harnais peuvent tourner en parallèle.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
'use strict';

const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL, fileURLToPath } = require('node:url');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

// Racine du dépôt : le harnais vit dans outils/, la page par défaut est www/index.html.
const RACINE = path.resolve(__dirname, '..');
const PAGE_DEFAUT = 'www/index.html';
const ATTENTE_DEFAUT = "!!(window.TB && TB.ctx && TB.ctx.state === 'running')";

// Chrome d'abord (installation utilisateur, Program Files), puis Edge ; chemins macOS et Linux pour les Macs et la CI.
const CHEMINS_NAVIGATEURS = (process.platform === 'win32'
  ? [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ]
  : process.platform === 'darwin'
    ? [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    ]
    : [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge'
    ]).filter(Boolean);

// Enfants Chrome en cours : filet de sécurité si le processus Node meurt brutalement.
const ENFANTS = new Set();
process.on('exit', () => { for (const enfant of ENFANTS) tuerChrome(enfant); });

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function messageErreur(e) {
  if (!e) return 'erreur inconnue';
  if (typeof e === 'string') return e;
  return e.message || String(e);
}

// Chemin d'une page : relatif au DÉPÔT (pas au dossier courant).
function resoudrePage(page) {
  const demande = page || PAGE_DEFAUT;
  const absolu = path.isAbsolute(demande) ? demande : path.resolve(RACINE, demande);
  if (!fs.existsSync(absolu)) throw new Error('page introuvable : ' + absolu);
  if (!fs.statSync(absolu).isFile()) throw new Error('la page n\'est pas un fichier : ' + absolu);
  return absolu;
}

// Chemin d'un script : relatif au dépôt d'abord, puis au dossier courant.
function resoudreScript(script) {
  const essais = path.isAbsolute(script)
    ? [script]
    : [path.resolve(RACINE, script), path.resolve(process.cwd(), script)];
  const trouve = essais.find((p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
  if (!trouve) throw new Error('script introuvable : ' + script + ' (essayé : ' + essais.join(' , ') + ')');
  return trouve;
}

function resoudreNavigateur(force) {
  const choisi = force || process.env.TB_CHROME;
  if (choisi) {
    if (!fs.existsSync(choisi)) throw new Error('navigateur introuvable : ' + choisi + ' (TB_CHROME ou option navigateur)');
    return choisi;
  }
  for (const p of CHEMINS_NAVIGATEURS) { try { if (fs.existsSync(p)) return p; } catch (e) { /* rien */ } }
  throw new Error('Chrome ou Edge introuvable. Installez Chrome, ou définissez TB_CHROME=chemin du navigateur');
}

function trouverNavigateur(force) { return resoudreNavigateur(force); }

// Un port TCP libre sur la boucle locale : évite la collision entre deux harnais.
function portLibre(port) {
  return new Promise((resolve) => {
    const serveur = net.createServer();
    serveur.once('error', () => resolve(false));
    serveur.listen({ host: '127.0.0.1', port, exclusive: true }, () => serveur.close(() => resolve(true)));
  });
}

async function choisirPort() {
  for (let essai = 0; essai < 40; essai++) {
    const port = 9400 + Math.floor(Math.random() * 401);   // 9400..9800 comme demandé
    if (await portLibre(port)) return port;
  }
  throw new Error('aucun port de débogage libre entre 9400 et 9800');
}

function httpJson(port, chemin, delai = 2000) {
  return new Promise((resolve, reject) => {
    const requete = http.get({ host: '127.0.0.1', port, path: chemin, timeout: delai }, (reponse) => {
      let donnees = '';
      reponse.setEncoding('utf8');
      reponse.on('data', (morceau) => { donnees += morceau; });
      reponse.on('end', () => {
        try { resolve(JSON.parse(donnees)); } catch (e) { reject(new Error('réponse CDP illisible sur ' + chemin)); }
      });
    });
    requete.on('timeout', () => requete.destroy(new Error('délai HTTP dépassé')));
    requete.on('error', reject);
  });
}

// ---------- texte lisible pour les erreurs de la page ----------
function urlCourte(url) {
  if (!url || !url.startsWith('file:')) return url || '';
  try {
    const absolu = fileURLToPath(url);
    const relatif = path.relative(RACINE, absolu).replace(/\\/g, '/');
    return relatif.startsWith('..') ? absolu.replace(/\\/g, '/') : relatif;   // hors dépôt : chemin complet
  } catch (e) { return url; }
}

function texteException(details) {
  if (!details) return 'exception inconnue';
  const objet = details.exception || {};
  let texte = objet.description || details.text || 'exception';
  if (details.url) {
    const ligne = typeof details.lineNumber === 'number' ? details.lineNumber + 1 : '?';
    texte += ' [' + urlCourte(details.url) + ':' + ligne + ']';
  }
  return texte;
}

function texteArgument(objet) {
  if (!objet) return '?';
  if (objet.type === 'string') return String(objet.value);
  if (objet.type === 'number' || objet.type === 'boolean') return String(objet.value);
  if (objet.type === 'undefined') return 'undefined';
  if (objet.subtype === 'null') return 'null';
  if (objet.description) return objet.description;
  if (objet.unserializableValue) return objet.unserializableValue;
  if (objet.value !== undefined) {
    try { return typeof objet.value === 'object' ? JSON.stringify(objet.value) : String(objet.value); } catch (e) { return objet.type; }
  }
  return objet.type || '?';
}

// ================================ client CDP ================================
class CDP {
  static async ouvrir(url, delai = 10000) {
    if (typeof WebSocket !== 'function') throw new Error('WebSocket global absent : Node 22 ou plus est nécessaire');
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      let fini = false;
      const minuteur = setTimeout(() => {
        if (fini) return;
        fini = true;
        try { ws.close(); } catch (e) { /* rien */ }
        reject(new Error('délai dépassé en attendant le WebSocket CDP (' + delai + ' ms)'));
      }, delai);
      ws.addEventListener('open', () => { if (fini) return; fini = true; clearTimeout(minuteur); resolve(); }, { once: true });
      ws.addEventListener('error', () => { if (fini) return; fini = true; clearTimeout(minuteur); reject(new Error('WebSocket CDP impossible : ' + url)); }, { once: true });
    });
    return new CDP(ws);
  }

  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.enAttente = new Map();
    this.ecoutes = new Map();
    this.ferme = false;
    ws.addEventListener('message', (ev) => this._message(ev));
    ws.addEventListener('close', () => {
      this.ferme = true;
      for (const [, attente] of this.enAttente) attente.rej(new Error('WebSocket CDP fermé'));
      this.enAttente.clear();
    });
    ws.addEventListener('error', () => { /* la fermeture remonte l'erreur utile */ });
  }

  _message(ev) {
    if (typeof ev.data !== 'string') return;
    let message;
    try { message = JSON.parse(ev.data); } catch (e) { return; }
    if (message.id != null) {
      const attente = this.enAttente.get(message.id);
      if (!attente) return;
      this.enAttente.delete(message.id);
      if (message.error) {
        attente.rej(new Error('CDP ' + attente.methode + ' : ' + (message.error.message || JSON.stringify(message.error))));
      } else {
        attente.res(message.result);
      }
      return;
    }
    const liste = this.ecoutes.get(message.method);
    if (!liste) return;
    for (const fn of liste.slice()) {
      try { fn(message.params || {}); } catch (e) { /* un écouteur ne doit pas casser le harnais */ }
    }
  }

  envoyer(methode, parametres = {}, delai = 30000) {
    if (this.ferme) return Promise.reject(new Error('WebSocket CDP fermé'));
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const minuteur = setTimeout(() => {
        this.enAttente.delete(id);
        reject(new Error('délai CDP dépassé (' + methode + ') après ' + delai + ' ms'));
      }, delai);
      this.enAttente.set(id, {
        methode,
        res: (valeur) => { clearTimeout(minuteur); resolve(valeur); },
        rej: (erreur) => { clearTimeout(minuteur); reject(erreur); }
      });
      try { this.ws.send(JSON.stringify({ id, method: methode, params: parametres })); }
      catch (e) { this.enAttente.delete(id); clearTimeout(minuteur); reject(new Error('envoi CDP impossible : ' + messageErreur(e))); }
    });
  }

  // Runtime.evaluate : awaitPromise et returnByValue par défaut (script async + valeur sérialisable).
  evaluer(expression, options = {}) {
    return this.envoyer('Runtime.evaluate', {
      expression,
      awaitPromise: options.awaitPromise !== false,
      returnByValue: options.returnByValue !== false,
      userGesture: options.userGesture !== false
    }, options.delai || 30000);
  }

  sur(methode, fn) {
    const liste = this.ecoutes.get(methode) || [];
    liste.push(fn);
    this.ecoutes.set(methode, liste);
    return () => this.retirer(methode, fn);
  }

  retirer(methode, fn) {
    const liste = this.ecoutes.get(methode);
    if (!liste) return;
    const i = liste.indexOf(fn);
    if (i >= 0) liste.splice(i, 1);
  }

  attendreEvenement(methode, delai) {
    return new Promise((resolve, reject) => {
      let fini = false;
      const retirer = () => { this.retirer(methode, fn); clearTimeout(minuteur); };
      const minuteur = setTimeout(() => {
        if (fini) return;
        fini = true;
        retirer();
        reject(new Error('événement CDP « ' + methode + ' » attendu en vain (' + delai + ' ms)'));
      }, delai);
      const fn = (parametres) => { if (fini) return; fini = true; retirer(); resolve(parametres); };
      this.sur(methode, fn);
    });
  }

  fermer() {
    if (this.ferme) return;
    this.ferme = true;
    for (const [, attente] of this.enAttente) attente.rej(new Error('WebSocket CDP fermé'));
    this.enAttente.clear();
    try { this.ws.close(); } catch (e) { /* rien */ }
  }
}

// ============================ lancement du navigateur ============================
function argumentsChrome(port, profil) {
  return [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profil,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--autoplay-policy=no-user-gesture-required',
    '--allow-file-access-from-files',
    // page non visible : on empêche Chrome de freiner les minuteurs du scénario
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    'about:blank'
  ];
}

function tuerChrome(enfant) {
  if (!enfant || enfant.__tué) return;
  enfant.__tué = true;
  // Sous Windows, taskkill /T /F tue aussi les processus enfants (GPU, renderers).
  if (process.platform === 'win32' && enfant.pid && enfant.exitCode === null) {
    try { spawnSync('taskkill', ['/PID', String(enfant.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) { /* rien */ }
  }
  try { enfant.kill(); } catch (e) { /* rien */ }
}

function supprimerProfil(profil) {
  if (!profil) return;
  try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch (e) { /* best effort */ }
}

async function attendreDevTools(port, contexte, delai) {
  const debut = Date.now();
  while (Date.now() - debut < delai) {
    if (contexte.erreur) throw new Error('lancement du navigateur impossible : ' + contexte.erreur);
    if (contexte.statut !== null) {
      throw new Error('le navigateur s\'est arrêté (code ' + contexte.statut + ')'
        + (contexte.stderr ? ' : ' + contexte.stderr.slice(-1500) : ''));
    }
    try { return await httpJson(port, '/json/version', 1500); } catch (e) { /* pas encore prêt */ }
    await dormir(150);
  }
  throw new Error('Chrome n\'a pas ouvert /json/version sur le port ' + port + ' en ' + delai + ' ms');
}

async function attendreCiblePage(port, contexte, delai) {
  const debut = Date.now();
  while (Date.now() - debut < delai) {
    if (contexte.erreur) throw new Error('lancement du navigateur impossible : ' + contexte.erreur);
    if (contexte.statut !== null) throw new Error('le navigateur s\'est arrêté (code ' + contexte.statut + ')');
    try {
      const liste = await httpJson(port, '/json/list', 1500);
      const page = (liste || []).find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) { /* pas encore prêt */ }
    await dormir(100);
  }
  throw new Error('aucune cible « page » dans /json/list après ' + delai + ' ms');
}

// ================================ navigation ================================
async function attendrePredicat(cdp, expression, delai, journal, etiquette = 'attente') {
  const debut = Date.now();
  let dernierJournal = debut;
  etiquette = etiquette || 'attente';
  while (Date.now() - debut < delai) {
    let reponse;
    try {
      reponse = await cdp.evaluer(expression, { delai: Math.min(Math.max(1000, delai), 15000) });
    } catch (e) {
      // page en cours de navigation / cible occupée : on réessaie jusqu'au délai global
      await dormir(250);
      continue;
    }
    if (reponse.exceptionDetails) {
      throw new Error('« ' + etiquette + ' » a levé une exception : ' + texteException(reponse.exceptionDetails));
    }
    if (reponse.result && reponse.result.value) return true;
    if (Date.now() - dernierJournal > 10000) {
      dernierJournal = Date.now();
      journal('« ' + etiquette + ' » pas encore vraie (' + Math.round((Date.now() - debut) / 1000) + ' s)…');
    }
    await dormir(250);   // polling 250 ms comme demandé
  }
  return false;
}

async function naviguer(cdp, url, delai, journal) {
  // .catch ici : si Page.navigate échoue, la promesse du load ne doit pas finir en rejet non géré
  const chargement = cdp.attendreEvenement('Page.loadEventFired', delai).catch((e) => e);
  const reponse = await cdp.envoyer('Page.navigate', { url }, delai);
  if (reponse && reponse.errorText) {
    throw new Error('navigation impossible vers ' + url + ' : ' + reponse.errorText);
  }
  const resultatChargement = await chargement;
  if (resultatChargement instanceof Error) {
    // filet : certains documents n'émettent pas load ; readyState complete suffit
    const pret = await attendrePredicat(cdp, 'document.readyState === "complete"', 3000, journal, 'readyState');
    if (!pret) throw resultatChargement;
  }
  const pret = await attendrePredicat(cdp, 'document.readyState === "complete"', 5000, journal, 'readyState');
  if (!pret) throw new Error('la page n\'a jamais atteint readyState === "complete"');
}

// Geste de démarrage : l'app n'ouvre son AudioContext qu'après « TOUCHER POUR DÉMARRER ».
const EXPRESSION_GESTE = `(() => {
  const ov = document.getElementById('start');
  if (!ov) return false;
  ov.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0
  }));
  return true;
})()`;

async function gesteDemarrage(cdp) {
  const reponse = await cdp.evaluer(EXPRESSION_GESTE, { delai: 5000 });
  return !!(reponse.result && reponse.result.value);
}

// ================================ exécution du scénario ================================
async function executerScript(cdp, source, nom, delai, exceptions, journal) {
  // convention de repli : le script peut poser globalThis.__TB_RESULTAT (valeur ou promesse)
  try { await cdp.evaluer('globalThis.__TB_RESULTAT = undefined', { delai: 5000 }); } catch (e) { /* rien */ }

  const expression = '(async () => {\n' + source + '\n})()\n//# sourceURL=' + nom.replace(/\\/g, '/');
  let reponse;
  try {
    reponse = await cdp.envoyer('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    }, delai);
  } catch (e) {
    exceptions.push('script ' + nom + ' : ' + messageErreur(e));
    return { resultat: null, erreur: 'le script n\'a pas pu être exécuté : ' + messageErreur(e) };
  }

  if (reponse.exceptionDetails) {
    const texte = texteException(reponse.exceptionDetails);
    exceptions.push('script ' + nom + ' : ' + texte);
    return { resultat: null, erreur: 'le script a levé une exception : ' + texte };
  }

  let resultat = reponse.result ? reponse.result.value : null;
  const type = reponse.result && reponse.result.type;
  if (type === 'undefined') {
    // Fichier qui sert à la fois de lanceur Node et de scénario : il a posé __TB_RESULTAT.
    let alt = null;
    try {
      alt = await cdp.evaluer('globalThis.__TB_RESULTAT', { delai: Math.max(15000, delai) });
    } catch (e) { /* pas de valeur de repli */ }
    if (alt && alt.exceptionDetails) {
      const texte = texteException(alt.exceptionDetails);
      exceptions.push('script ' + nom + ' (résultat) : ' + texte);
      return { resultat: null, erreur: 'le résultat du script a levé : ' + texte };
    }
    if (alt && alt.result && alt.result.type !== 'undefined') resultat = alt.result.value;
  }
  return { resultat, erreur: null };
}

// ==================================== lancer ====================================
/**
 * Lance Chrome headless, charge une page file://, attend `attente`, exécute `script`
 * dans la page, renvoie le bilan. Ne lève pas : les erreurs vont dans le résultat.
 *
 * @param {object} [opts]
 * @param {string} [opts.page='www/index.html']  page, chemin relatif au dépôt
 * @param {string} [opts.script]                 fichier .js dont le CONTENU est exécuté dans la page
 * @param {string} [opts.code]                   code du scénario directement (alternative à script)
 * @param {string} [opts.attente]                expression JS vraie quand la page est prête
 * @param {number} [opts.timeout=120000]         délai maximum en ms
 * @param {boolean} [opts.silencieux=false]      ne rien écrire sur stderr
 * @param {boolean} [opts.geste=true]            envoyer le PointerEvent('pointerup') sur #start
 * @param {string} [opts.navigateur]             chemin forcé de chrome.exe / msedge.exe
 * @returns {Promise<{ok:boolean, resultat:*, erreursConsole:string[], exceptions:string[], duree:number, erreur?:string}>}
 */
async function lancer(opts) {
  const options = Object.assign({
    page: PAGE_DEFAUT,
    script: null,
    code: null,
    attente: ATTENTE_DEFAUT,
    timeout: 120000,
    silencieux: false,
    geste: true,
    navigateur: null
  }, opts || {});

  const debut = Date.now();
  const journal = (...morceaux) => {
    if (!options.silencieux) process.stderr.write('[essai] ' + morceaux.join(' ') + '\n');
  };
  const delaiRestant = (minimum = 1000) => Math.max(minimum, options.timeout - (Date.now() - debut));

  const erreursConsole = [];
  const exceptions = [];
  let resultat = null;
  let erreur = null;
  let scriptOk = true;
  let predicateOk = false;
  let enfant = null;
  let profil = null;
  let cdp = null;
  let contexteChrome = null;

  const surSignal = () => {
    try { if (enfant) tuerChrome(enfant); } catch (e) { /* rien */ }
    supprimerProfil(profil);
    process.exit(130);
  };

  try {
    if (typeof options.timeout !== 'number' || !isFinite(options.timeout) || options.timeout <= 0) {
      throw new Error('timeout invalide : ' + options.timeout);
    }

    // ---- source du scénario ----
    let source = null;
    let nomScript = '(code en ligne)';
    if (options.code != null && options.script) throw new Error('donnez soit « script », soit « code », pas les deux');
    if (options.code != null) {
      source = String(options.code);
    } else if (options.script) {
      const fichier = resoudreScript(options.script);
      source = fs.readFileSync(fichier, 'utf8');
      nomScript = path.relative(RACINE, fichier).replace(/\\/g, '/') || path.basename(fichier);
    }
    if (source != null) {
      // le contenu est glissé DANS une fonction : un shebang n'y est pas un commentaire valide
      if (source.charCodeAt(0) === 0xFEFF) source = source.slice(1);   // BOM éventuel
      if (source.startsWith('#!')) source = source.slice(source.indexOf('\n') + 1);
    }

    // ---- préparation ----
    const pageAbsolue = resoudrePage(options.page);
    const url = pathToFileURL(pageAbsolue).href;
    const navigateur = resoudreNavigateur(options.navigateur);
    const port = await choisirPort();
    journal('navigateur : ' + navigateur);
    journal('port de débogage : ' + port);
    if (source) journal('scénario : ' + nomScript);

    profil = fs.mkdtempSync(path.join(os.tmpdir(), 'tambour-essai-'));
    journal('profil temporaire : ' + profil);

    contexteChrome = { statut: null, erreur: null, stderr: '' };
    enfant = spawn(navigateur, argumentsChrome(port, profil), { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    ENFANTS.add(enfant);
    enfant.stderr.on('data', (morceau) => {
      contexteChrome.stderr += morceau;
      if (contexteChrome.stderr.length > 6000) contexteChrome.stderr = contexteChrome.stderr.slice(-3000);
    });
    enfant.on('error', (e) => { contexteChrome.erreur = messageErreur(e); });
    enfant.on('exit', (code, signal) => { contexteChrome.statut = signal || code; });
    process.once('SIGINT', surSignal);
    process.once('SIGTERM', surSignal);

    await attendreDevTools(port, contexteChrome, 30000);
    journal('Chrome prêt (/json/version)');
    const cible = await attendreCiblePage(port, contexteChrome, 15000);
    journal('cible : ' + (cible.url || 'about:blank'));

    cdp = await CDP.ouvrir(cible.webSocketDebuggerUrl, 10000);

    // ---- collecte des erreurs de la page : tout échec à la fin ----
    cdp.sur('Runtime.exceptionThrown', (p) => {
      exceptions.push(texteException(p.exceptionDetails));
    });
    cdp.sur('Runtime.consoleAPICalled', (p) => {
      if (p.type !== 'error') return;
      const texte = (p.args || []).map(texteArgument).join(' ');
      erreursConsole.push(texte);
    });

    await cdp.envoyer('Page.enable', {}, 10000);
    await cdp.envoyer('Runtime.enable', {}, 10000);

    // ---- navigation + chargement ----
    journal('navigation vers ' + url);
    await naviguer(cdp, url, delaiRestant(), journal);
    journal('page chargée');

    // ---- démarrage de l'app : geste puis attente ----
    if (options.geste !== false) {
      const envoye = await gesteDemarrage(cdp);
      journal(envoye ? 'geste de démarrage envoyé sur #start' : 'pas de #start sur cette page (déjà démarrée ?)');
      const attente = delaiRestant();
      predicateOk = await attendrePredicat(cdp, options.attente, attente, journal, 'attente');
      if (!predicateOk) {
        throw new Error('condition « attente » jamais vraie en ' + Math.round(attente / 1000) + ' s : ' + options.attente);
      }
      journal('attente satisfaite');
    }

    // ---- scénario ----
    if (source) {
      journal('exécution du scénario dans la page…');
      const bilan = await executerScript(cdp, source, nomScript, delaiRestant(5000), exceptions, journal);
      resultat = bilan.resultat;
      if (bilan.erreur) { scriptOk = false; erreur = bilan.erreur; }
      else journal('scénario terminé');
    }

    // avec geste:false, le scénario a démarré l'app : on vérifie quand même l'attente
    if (!predicateOk && scriptOk) {
      const attente = delaiRestant();
      journal('attente de la condition après le scénario : ' + options.attente);
      predicateOk = await attendrePredicat(cdp, options.attente, attente, journal, 'attente');
      if (!predicateOk) {
        throw new Error('condition « attente » jamais vraie en ' + Math.round(attente / 1000) + ' s : ' + options.attente);
      }
    }
  } catch (e) {
    erreur = messageErreur(e);
    journal('échec : ' + erreur);
  } finally {
    process.removeListener('SIGINT', surSignal);
    process.removeListener('SIGTERM', surSignal);
    try { if (cdp) cdp.fermer(); } catch (e) { /* rien */ }
    if (enfant) { tuerChrome(enfant); ENFANTS.delete(enfant); }
    if (profil) {
      await dormir(300);           // laisse à Chrome le temps de relâcher le profil
      supprimerProfil(profil);
      if (fs.existsSync(profil)) journal('profil non supprimé (best effort) : ' + profil);
    }
  }

  const ok = !erreur && scriptOk && predicateOk && exceptions.length === 0 && erreursConsole.length === 0;
  const bilan = { ok, resultat: resultat === undefined ? null : resultat, erreursConsole, exceptions, duree: Date.now() - debut };
  if (erreur) bilan.erreur = erreur;
  if (!options.silencieux) {
    journal((ok ? 'RÉUSSI' : 'ÉCHEC') + ' en ' + bilan.duree + ' ms'
      + (exceptions.length ? ' · ' + exceptions.length + ' exception(s)' : '')
      + (erreursConsole.length ? ' · ' + erreursConsole.length + ' console.error' : ''));
  }
  return bilan;
}

// ===================================== CLI =====================================
function usage() {
  process.stderr.write([
    'TAMBOUR·5 — essai de l\'app dans Chrome headless (CDP, sans dépendance)',
    '',
    '  node outils/essai-navigateur.js [options]',
    '',
    '  --page <chemin>      page à charger, relative au dépôt (défaut : www/index.html)',
    '  --script <chemin>    fichier .js dont le CONTENU est exécuté dans la page (fonction async)',
    '  --code <code>        code du scénario passé directement (au lieu de --script)',
    '  --attente <code>     expression JS qui doit devenir vraie (défaut : le moteur TB tourne)',
    '  --timeout <ms>       délai maximum (défaut : 120000)',
    '  --sans-geste         ne pas envoyer le geste sur #start : le scénario doit le faire',
    '  --silencieux         pas de journal de progression (stdout garde le JSON seul)',
    '  --aide               affiche cette aide',
    '',
    'Sortie : le bilan en JSON sur stdout ; code de sortie 0 si ok, 1 sinon.',
    'Variables : TB_CHROME=chemin\\chrome.exe pour forcer le navigateur.',
    ''
  ].join('\n'));
}

function lireArguments(argv) {
  const options = {};
  const valeur = (i, nom) => {
    if (i >= argv.length) throw new Error('option ' + nom + ' : valeur manquante');
    return argv[i];
  };
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === '--page') { options.page = valeur(++i, '--page'); }
    else if (argument === '--script') { options.script = valeur(++i, '--script'); }
    else if (argument === '--code') { options.code = valeur(++i, '--code'); }
    else if (argument === '--attente') { options.attente = valeur(++i, '--attente'); }
    else if (argument === '--timeout') {
      const nombre = Number(valeur(++i, '--timeout'));
      if (!isFinite(nombre) || nombre <= 0) throw new Error('--timeout attend un nombre de millisecondes');
      options.timeout = nombre;
    }
    else if (argument === '--sans-geste') { options.geste = false; }
    else if (argument === '--silencieux') { options.silencieux = true; }
    else if (argument === '--aide' || argument === '-h' || argument === '--help') { options.aide = true; }
    else throw new Error('option inconnue : ' + argument);
  }
  return options;
}

if (require.main === module) {
  let options;
  try {
    options = lireArguments(process.argv.slice(2));
  } catch (e) {
    process.stderr.write('erreur : ' + messageErreur(e) + '\n\n');
    usage();
    process.exit(2);
  }
  if (options.aide) { usage(); process.exit(0); }
  lancer(options)
    .then((bilan) => {
      process.stdout.write(JSON.stringify(bilan, null, 2) + '\n');
      process.exitCode = bilan.ok ? 0 : 1;
    })
    .catch((e) => {
      // lancer() ne devrait pas lever ; filet pour le code de sortie
      process.stdout.write(JSON.stringify({
        ok: false, resultat: null, erreursConsole: [], exceptions: [], duree: 0, erreur: messageErreur(e)
      }, null, 2) + '\n');
      process.exitCode = 1;
    });
}

module.exports = { lancer, ATTENTE_DEFAUT, PAGE_DEFAUT, CHEMINS_NAVIGATEURS, trouverNavigateur };
