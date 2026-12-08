# Essais de l'app dans Chrome headless — `outils/essai-navigateur.js`

Harnais d'essai **sans aucune dépendance npm** : il lance Chrome (ou Edge) en mode
headless, charge la vraie page `www/index.html` en `file://`, attend que le moteur
tourne, exécute un scénario JavaScript **dans la page**, puis renvoie un bilan JSON.
Il parle au navigateur par le protocole DevTools (CDP) avec le `WebSocket` global de
Node 22+ ; rien à installer, pas de `node_modules`.

- Prérequis : **Node 22 ou plus** (testé avec Node 24.19), Chrome installé.
  Chrome est cherché dans `Program Files`, `Program Files (x86)` et l'installation
  utilisateur ; repli sur Edge (`msedge.exe`). Pour forcer :
  `set TB_CHROME=C:\chemin\chrome.exe` (cmd) ou `$env:TB_CHROME="C:\…\chrome.exe"` (PowerShell).
- Licence : GPL-3.0 (voir `CREDITS.md`).

## Démarrage rapide

```powershell
# 1. fumer l'app : démarre, vérifie que TB.ctx.state === 'running'
node outils/essai-navigateur.js

# 2. exemple complet : geste de démarrage, transport 0,5 s, rendu hors ligne 1 s
node outils/essai-exemple.js

# 3. un scénario dans un fichier (le contenu du fichier est exécuté DANS la page)
node outils/essai-navigateur.js --script outils/essai-exemple.js
```

Chaque essai prend ~1,5 à 2,5 s au total. Sur stdout : le bilan en JSON ; code de
sortie 0 si tout est bon, 1 sinon. Le journal de progression va sur stderr (le
silencer avec `--silencieux`).

## API — `lancer(opts)`

```js
const { lancer } = require('./outils/essai-navigateur.js');
const bilan = await lancer({
  page: 'www/index.html',     // chemin relatif au DÉPÔT (défaut)
  script: 'outils/scenario.js', // fichier .js dont le CONTENU est exécuté dans la page
  attente: "!!(window.TB && TB.ctx && TB.ctx.state === 'running')", // défaut
  timeout: 120000,            // ms, délai maximum (défaut)
  silencieux: false,          // true : pas de journal sur stderr
  geste: true,                // false : c'est le scénario qui envoie le geste de démarrage
  code: null,                 // alternative à script : le code du scénario directement
  navigateur: null            // chemin forcé de chrome.exe / msedge.exe
});
```

Retour :

```js
{
  ok: true,                     // false si le script a levé, si la page a produit une
                                // exception ou un console.error, ou si l'attente a échoué
  resultat: { … },              // valeur renvoyée par le script (sérialisable en JSON)
  erreursConsole: ['…'],        // textes des console.error de la page
  exceptions: ['…'],            // exceptions non rattrapées de la page (+ celles du script)
  duree: 1888,                  // ms
  erreur: '…'                   // EN PLUS, seulement en cas d'échec du harnais lui-même
}
```

`lancer()` ne lève pas : tout échec est dans le bilan. Un `console.error` de la page
suffit à faire échouer l'essai même si le script renvoie `{ ok: true }` : c'est voulu
(règle du dépôt : aucune erreur dans la console).

## Ligne de commande

```
node outils/essai-navigateur.js [--page chemin] [--script chemin] [--attente code]
                                [--timeout ms] [--sans-geste] [--code code]
                                [--silencieux] [--aide]
```

`--script` : le fichier est lu et son contenu exécuté dans la page. Ce n'est **pas**
un module Node : pas de `require`, mais un `return` final est permis (le contenu est
glissé dans une fonction `async`).

## Écrire un scénario

Un scénario est le contenu d'une fonction `async` exécutée dans la page : il dispose
des globaux de l'app (`TB`, `UI`, `TB.dj`, `document`, `AudioContext`…) et peut
`await`. Il renvoie un objet sérialisable en JSON.

```js
/* outils/essai-scenario.js — exécuté DANS la page par le harnais. */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. DÉMARRER L'APP : un VRAI geste sur #start, sinon l'audio reste suspendu.
if (!(TB.ctx && TB.ctx.state === 'running')) {
  const ov = document.getElementById('start');
  if (!ov) throw new Error('#start introuvable');
  ov.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
}
const fin = performance.now() + 30000;
while (!(TB.ctx && TB.ctx.state === 'running')) {
  if (performance.now() > fin) throw new Error('AudioContext jamais démarré');
  await dormir(100);
}

// 2. EXERCER L'APP (ici : 0,5 s de transport à 120 BPM).
TB.setBpm(120);
await TB.play();
await dormir(500);
const beat = TB.transport.beat();
TB.stop();

// 3. CONSTAT (peak/RMS d'un rendu hors ligne, positions DJ, etc.).
const tampon = await TB.render(1, { pattern: 1 });
const stats = TB.stats(tampon);
if (stats.nan !== 0) throw new Error('rendu : ' + stats.nan + ' NaN');

return { ok: true, mesures: { beat, stats } };
```

Bon à savoir pour les scénarios :

- **Démarrage par geste.** L'app affiche « TOUCHER POUR DÉMARRER » (#start) et
  n'ouvre l'`AudioContext` qu'après un `PointerEvent('pointerup')` sur cet écran.
  Par défaut le harnais envoie ce geste lui-même puis attend le prédicat `attente` ;
  avec `geste: false` (ou `--sans-geste`), le scénario doit le faire lui-même.
- **Attente.** L'option `attente` est une expression JS évaluée toutes les 250 ms
  jusqu'à être vraie (par défaut : moteur `TB` en marche). Un scénario qui démarre
  l'app lui-même peut laisser `attente` par défaut : elle est revérifiée après le
  scénario.
- **Pas de dépendance MIDI réelle.** `navigator.requestMIDIAccess` peut exister sans
  appareil : ne pas dépendre du MIDI physique ; injecter des événements côté page
  (`MIDI.inject`, `TB.midi`).
- **État neuf à chaque essai.** Le harnais crée un profil Chrome temporaire neuf :
  `localStorage` est vide et le module DJ est actif (`TB.dj.on === true`). La page
  est rejouable ; pour simuler un réglage déjà enregistré, le scénario peut écrire
  dans `localStorage` avant de lancer l'app.
- **Résultat.** `return { … }` remonte dans `bilan.resultat`. Variante pour un fichier
  qui sert aussi de lanceur Node (comme `essai-exemple.js`) : affecter
  `globalThis.__TB_RESULTAT = (async () => { … })()` ; le harnais attend cette
  promesse et en prend la valeur.
- **Un scénario par essai.** Le harnais ne gère qu'une page à la fois. Plusieurs
  essais peuvent tourner en parallèle dans des **processus** différents : le port de
  débogage est tiré au hasard entre 9400 et 9800 et vérifié libre, le profil est
  unique.

## Nettoyage

Garanti par `try/finally` : WebSocket fermé, Chrome tué
(`child.kill()` + `taskkill /PID … /T /F` sous Windows, ce qui tue aussi les
processus GPU/renderer), profil temporaire supprimé après un court délai
(best effort ; un profil verrouillé est signalé mais ne fait pas échouer l'essai).

## Limites connues

- **Pas un iPad.** Chrome headless n'a pas de sortie audio réelle : les mesures
  fiables sont celles du moteur (rendu hors ligne `TB.render`, `TB.stats`, état des
  platinies/DJ/MIDI…), pas une écoute. Tester le geste réel, le son et le MIDI
  physique sur l'iPad reste indispensable.
- Entrées audio (vinyle DVS, micro) : MediaDevices n'existe qu'avec des périphériques
  réels (ou des drapeaux de test Chrome non passés par défaut) ; les scénarios DVS
  doivent alimenter le moteur par les API (`TB.dj.inputNode`, fichiers, etc.).
- Les chemins de navigateur cherchés sont ceux de Windows ; ailleurs, forcer
  `TB_CHROME` (ou l'option `navigateur`).
- Le contenu exécuté dans la page ne voit pas `require`/`process` : c'est du
  navigateur, pas du Node.
- Pas de connexion à un Chrome déjà ouvert : le harnais lance **son** Chrome.
- Un `console.error` de la page fait échouer l'essai : si un message est volontaire,
  ne pas utiliser `console.error` dans le scénario (utiliser `console.log`).

## Dépannage

| Symptôme | Cause probable / remède |
| --- | --- |
| `Chrome ou Edge introuvable` | Installer Chrome, ou `set TB_CHROME=C:\…\chrome.exe` (cmd) / `$env:TB_CHROME="C:\…\chrome.exe"` (PowerShell). |
| `condition « attente » jamais vraie` | L'app n'a pas démarré : geste absent, erreur audio, mauvaise page. Relancer sans `--silencieux` pour lire le journal. |
| `console.error` inattendu | Le journal stderr donne le texte ; corriger l'app ou le scénario. |
| Processus Chrome qui traîne | Ne devrait pas arriver ; vérifier `taskkill /IM chrome.exe /T /F` (le harnais ne tue que son propre processus). |
| Le bilan dit `profil non supprimé` | Chrome tenait encore un fichier ; sans gravité, le dossier est sous `%TEMP%\tambour-essai-*`. |

## Essais de synchro DJ (passe décembre 2026)

Ces essais couvrent la grille, la quantisation, la PLL des platines et les quatre situations de
synchronisation demandées. Ils sont rejouables un par un, sans `node_modules` (Chrome requis pour
les scénarios qui chargent l'app) :

```powershell
node outils/test-sync.js               # calculs purs : grille, aimantation, tempoMatch, détection de tempo
node outils/essai-worklet-platine.js   # PLL du worklet tb-deck (bac vm Node, déterministe)
node outils/essai-sync-dvs.js          # tambour + vinyle DVS + synchro interne (Chrome)
node outils/essai-sync-fx.js           # effets DJ calés sur la synchro (Chrome + bac vm)
node outils/essai-sync-midi.js         # horloge MIDI inter-app, entrante et sortante (Chrome)
node outils/essai-sync-link.js         # Ableton Link simulé (faux plugin window.TAMBOUR_LINK_ESSAI)
node outils/essai-ui-dj.js             # écran DJ : grille, marqueurs, quantisation, badges
node outils/essai-synchro-reelle.js    # setup réel simulé : 2 morceaux stéréo, charge live, analyse,
                                       # scratch, suspension AudioContext, 0 saut de position
node outils/essai-exemple.js           # fumée : démarrage, transport, TB.render
```

Chacun affiche OK/KO avec les mesures (BPM, erreur de phase en ms, gigue, nombre de sauts…) et sort 0
seulement si tout passe. Le détail de l'architecture et des limites est dans `docs/SYNCHRO-DJ.md`.

