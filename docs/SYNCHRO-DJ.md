# SYNCHRO DJ — grille, quantisation, PLL et synchronisation hybride

Document de travail de la passe « stabilisation du module DJ / synchro DVS ↔ tambour ».
Branche `v2`, arbre de travail (voir `git status`). À lire avec `AGENTS.md` et `sources/moteur/LISEZMOI.md`.

## 1. Ce que fait le module maintenant

### 1.1 Grille par platine (`TB.dj.grid(k)`, `TB.dj.deck(k)`)

Chaque platine a une grille éditable :

| champ | sens |
|---|---|
| `bpm` | tempo de la grille (replié dans 78–160 BPM comme avant) |
| `b0` | **marqueur de début** : instant (s du morceau) du temps 0 de la grille |
| `bar` | index 0..3 du **temps fort de la mesure** : temps fort = `b0 + (bar + 4n) × 60/bpm` |
| `conf` | confiance de l'analyse (0..1) ; `barConf` pour le temps fort |
| `alt` | alternative `½` / `×2` proposée par l'analyse (`{half, double}`) |
| `quant` | quantisation en temps : `0, 1, 4, 8, 16` (NON, 1 temps, 1 mesure, 2, 4 mesures) |
| `mult` | interprétation en cours du morceau : `1`, `2` (double temps) ou `0.5` (demi-temps) |

Commandes : `TB.dj.startMarker(k)` (poser le marqueur de début au point de lecture, aimanté au temps),
`TB.dj.bar(k, ±1)` (décaler le temps fort), `TB.dj.setQuant(k, i)`, `TB.dj.tempoX(k, .5|2)`,
`TB.dj.gridReset(k)` (revenir à la grille de l'analyse), `TB.dj.seekQ(k, t)` (seek aimanté).

Actions aimantées : pose des hot cues, CUE, tap sur les formes d'onde, boucles et rolls (déjà alignés
sur leur longueur). Non aimantées : le glissé sur la grande forme d'onde, le scratch, le pitch, le crossfader.

### 1.2 Détection du tempo (`www/moteur/dj-sync.js`, `TB_SYNC`)

- calcul pur, chargé avant `moteur.js`, testé sans navigateur (`outils/test-sync.js`) ;
- à partir de la courbe d'attaques : balayage 60–200 BPM, affinage fin, moindres carrés temps par temps,
  choix d'octave (ou de tiers) par couverture de grille, repli DJ 78–160, confiance, temps fort, alternatives ;
- rend la main pendant le calcul (morceaux longs) ; le chargement d'un nouveau morceau annule proprement
  l'analyse du précédent **sur la même platine** ;
- `djLoad(..., {bpm, b0})` (boucles de TAMBOUR, tempo exact connu) **saute** la recherche de tempo.

### 1.3 Synchronisation hybride

- **SYNC platine → TAMBOUR** : `TB.dj.sync(k, on)`. Le tempo est pris au plus proche avec choix automatique
  `×1`, `×2` ou `½` (`TB_SYNC.tempoMatch` : c'est l'interprétation qui demande le moins de changement de vitesse).
  Source interne : `rate` ; vinyle : `corr` (la vitesse de lecture est corrigée, le disque n'est pas touché).
- **Phase** : PLL dans le fil audio, classe `TBDeck` (voir §3). Plus aucun saut de position ; la vitesse est
  assouplie ±8 % au plus, pour un écart de phase ≤ ½ temps. Gel pendant un scratch, une pause, un bend manuel,
  une boucle non entière en temps, et quand l'horloge du transport n'est pas disponible.
- **TAMBOUR SUIT la platine** : tempo et phase (corrections bornées à ±1,5 ms par pas de 25 ms). Ignoré si une
  autorité externe (`TB.sync.owner` = `link` ou `midi`) commande le tempo.
- **BPM réellement entendu** : `TB.dj.info(k).tempo` tient compte de la vitesse et de l'interprétation
  (`×½/×2`) ; l'écart `dBpm` et la phase `dPh` (issue de la PLL) sont affichés dans l'écran DJ.

### 1.4 Horloge et effets

- `postClk()` envoie `{y:'clk', bpm, t0, run, shuf}` aux effets de jeu (`tb-pfx`), aux effets DJ (`tb-djfx`),
  aux inserts (`tb-ins`) **et aux platines** (`tb-deck`, via `postClkDj()`).
- `djShiftTransport(dt)` (correction TAMBOUR SUIT, MIDI, Link) appelle `postClk()` : les effets DJ restent
  calés sur la grille après chaque correction (STUTTER, CUTTER, DUB, TEMPO DELAY, LFO des inserts).
- Le transport reste programmé à l'avance (25/160 ms) ; les corrections de phase ne dépassent pas
  ±1,5–2,5 ms par pas pour ne pas créer de trou ni de rafale.

### 1.5 Ableton Link et MIDI inter-app

- **Autorité unique** : `TB.sync.set('link'|'midi', on)` / `TB.sync.owner`. Link prend la main quand il est
  activé ; l'horloge MIDI quand `RÉGLAGES › HORLOGE MIDI = TEMPO + POSITION` ; sinon TAMBOUR SUIT ; sinon TAMBOUR.
- **MIDI entrant** : `event.timeStamp` du pilote ramené sur l'horloge audio (offset filtré), tempo sur 24
  intervalles filtrés avec lissage, corrections de phase bornées ±1,5 ms, ré-ancrage au-delà d'un quart de temps.
- **MIDI sortant** : impulsions calées sur `ctx.currentTime` et envoyées avec un timestamp Web MIDI
  (`getOutputTimestamp` pour la correspondance audio ↔ `performance.now`) ; FA/FC, SMC exclu.
- **Link** : une seule lecture `linkState()` à la fois, correction de phase bornée ±2,5 ms par tick de 33 ms,
  zone morte 0,012 temps, pas de tempo imposé sans pairs.

## 2. Fichiers touchés

| fichier | rôle |
|---|---|
| `www/moteur/dj-sync.js` | **nouveau** : `TB_SYNC` (grille, quantisation, tempoMatch, détection de tempo) |
| `www/moteur/synthe-worklet.js` | `TBDeck` : PLL de phase (grid/clk/sync, `dq`/`phc` dans `st`), robustesse vinyle |
| `sources/moteur/25-dj.js` | grille par platine, quantisation, sync ½/×2, PLL côté page, calibrage DVS, câblage entrée |
| `sources/moteur/11-transport.js` | `postClk` → platines ; horloge MIDI entrante horodatée et robuste |
| `sources/moteur/29-api.js` | `TB.dj.grid/setQuant/startMarker/bar/tempoX/…`, `TB.sync`, `TB.transport.clock` |
| `sources/moteur/LISEZMOI.md` | carte du module `dj-sync.js` |
| `www/index.html` | charge `moteur/dj-sync.js` avant `moteur.js` |
| `www/interface/ui-dj.js` | grille, marqueurs, quantisation, badges SYNC, confiance BPM, vue d'ensemble |
| `www/interface/controle.js` | noms CTRL : `djtap`, `djbpm`, `djnudge`, `djstart`, `djbar`, `djquant`, `djhalf`, `djdouble`, `djgrid`, `djgridreset` |
| `www/interface/style.css` | styles de la grille / confiance / autorité |
| `www/interface/midi.js` | horloge MIDI entrante horodatée, autorité, horloge sortante horodatée |
| `www/interface/ui-link.js` | autorité Link, correction de phase bornée, anti-réentrance |
| `outils/test-sync.js` | **nouveau** : essais purs de `TB_SYNC` (34 vérifications) |
| `outils/essai-worklet-platine.js` | **nouveau** : essais déterministes de la PLL `TBDeck` (57 vérifications) |
| `outils/essai-sync-dvs.js` | **nouveau** : scénario tambour + vinyle DVS (55 contrôles) |
| `outils/essai-sync-fx.js` | **nouveau** : scénario effets DJ calés (33 vérifications) |
| `outils/essai-sync-midi.js` | **nouveau** : scénario horloge MIDI inter-app |
| `outils/essai-sync-link.js` | **nouveau** : scénario Ableton Link simulé |
| `outils/essai-ui-dj.js` | **nouveau** : essai de l'écran DJ (26 vérifications) |
| `outils/essai-navigateur.js`, `outils/essai-exemple.js`, `outils/LISEZMOI-essais.md` | **nouveaux** : harnais Chrome headless (voir §5) |

## 3. Protocole worklet `tb-deck`

| message | sens |
|---|---|
| `grid {bpm, b0, mult}` | grille du morceau ; `mult` = 2 (deux temps de platine par temps TAMBOUR) ou 0.5 |
| `clk {run, bpm, t0}` | horloge du transport : phase = `(currentTime − t0) × bpm / 60` (temps TAMBOUR) |
| `sync {on}` | active/désactive la PLL (l'état réel — scratch, pause, boucle — est filtré dans le worklet) |
| `seek`, `shift`, `tcreset` | remettent la correction de phase à zéro (saut volontaire de position) |
| `st {…, dq, phc}` | `dq` = écart de phase du bloc (en temps, 0 si gelé), `phc` = correction courante (±8 %) |

PLL (une fois par bloc, aucun `exp`/`pow` par échantillon) :
`err = (pos/sr − b0)/beat − ((currentTime − t0) × bpm/60)/mult`, ramené dans [−½, +½[ ;
cible `clamp(−err × 1,2, ±0,08)`, lissage 80 ms ; `sp × (1 + phc)`.

## 4. Côté page

- `djTick` (25 ms) : tempo (`rate`/`corr`), choix ½/×2, TAMBOUR SUIT (borné), calibrage DVS (contrôle de stabilité,
  sens stéréo respecté).
- La correction de phase **n'est plus** un message `shift` : `djTick` ne saute plus la position (les `shift` ne
  servent plus qu'aux gestes explicites : ◀/▶ hors SYNC).
- `djInfo` : `dBpm` tient compte de `corr` et `mult` (avant, le vinyle synché affichait −20 BPM en permanence) ;
  `dPh` vient du worklet quand la PLL est active.

## 5. Essais

```powershell
# calculs purs (aucun navigateur)
node outils/test-sync.js

# PLL du worklet (Node, bac vm)
node outils/essai-worklet-platine.js

# scénarios dans l'app réelle (Chrome headless)
node outils/essai-sync-dvs.js      # tambour + vinyle DVS
node outils/essai-sync-fx.js       # effets DJ calés sur la synchro
node outils/essai-sync-midi.js     # horloge MIDI inter-app
node outils/essai-sync-link.js     # Ableton Link simulé
node outils/essai-ui-dj.js         # écran DJ (grille, marqueurs, quantisation)

# vérifications du dépôt
node outils/assembler.js --verifier
node outils/verifier.js
```

*(résultats mesurés sur l'arbre de travail, Chrome 158 headless, Node 24.19 — voir §5.1.)*

### 5.1 Résultats mesurés (passe décembre 2026)

| essai | résultat |
|---|---|
| `test-sync.js` | **34/34**. Détection 45→90, 60→120, 75→150, 90, 128, 140, 174→87, 200→100 BPM ; `b0` à ±30 ms ; confiance > 0,55 sur les rythmes nets, < 0,45 sur nappe/bruit (bpm 0) ; 2 s d'extrait → bpm 0 (refus) ; 8 s → 126 ± 0,3. |
| `essai-worklet-platine.js` | **57/57**. PLL : écart de ¼ temps recollé en **0,71 s** sans saut (Δpos/bloc = 1,000 × sp·128/48000) ; ½ temps en 3,8 s ; vitesse finale 1,20000 ; pause/vinyle instable/boucle 1/8 → gel ; boucle 4 temps → active ; `mult` 2 et 0,5 → vitesse 1,00000 ; fichier 44,1 kHz lu en 48 kHz → OK. |
| `essai-sync-dvs.js` | **55/55**. Synchro interne 100→120 : écart ½ temps → |dPh| < 0,02 en **3,2 s**, |dBpm| ≤ 0,19, **0 message `shift`** (147 messages espionnés), position continue. DVS synthétique : q=2, 1 000,01 Hz, tc=1,0000 ; 0,5× → 0,5001 ; silence → 0 ; mono → q=1. DVS + SYNC : corr 1,2000 (120) puis 1,2800 (128) en 0,2 s, |dPh| ≤ 0,0053. 174 vs 174 → mult 2, tempo 174,002 ; 100 vs 60 → mult 0,5, tempo 60,000. Scratch simulé : retour |dPh| < 0,03 en 1,8 s, |phc| ≤ 0,08, 0 NaN. Quantisation : seekQ 3,31 → 3,0000, marqueur → b0 2,3999, `bar` 0→1. |
| `essai-sync-fx.js` | **33/33**. CUTTER à 120 BPM : cycle 0,250000 s (ouverture 0,125001 s), 128 BPM : 0,234374 s ; un décalage de `t0` de +0,125 s décale l'ouverture de **+0,125000 s** ; STUTTER sur la grille, 0 NaN. Intégration : **12/12** processeurs (2 `tb-pfx`, 8 `tb-ins`, 2 `tb-deck`) reçoivent `clk` (même t0) ; `shift(0,02)` → Δt0 = **+0,020000 s** sur les 12 ; `setBpm(128)` → bpm 128 ; `stop` → run=0. |
| `essai-sync-midi.js` | **36/36**. Entrée 120 BPM ±3 ms : bpm final **120,000**, phase max 4,99 ms (médian −0,25), σ(BPM) **0,059** ; impulsion manquée : bpm 120,000, erreur de phase médiane **−0,44 ms** (max 2,76) ; 120→130 en **1,42 temps** ; F2 avant FA OK ; sortie : 24,0 impulsions/temps, intervalle 20,8341 ms, **σ 0,059 ms**, max 0,156 ms, tous horodatés, FA/FC, SMC exclu. Autorité MIDI (owner) et effets (Δt0 = 0,020000 s) vérifiés. |
| `essai-sync-link.js` | **58/58**. Tempo 128 adopté, 126 suivi en 43 ms sans oscillation ; correction d'un écart de 0,1 temps en **575 ms**, 17 corrections, **amplitude max 2,500 ms** ; gros écart 0,4 temps → 2,3 s, 70 corrections ≤ 2,5 ms ; **174 clk** envoyés aux effets, Δt0 exact ; start/stop une seule transition ; conflit TAMBOUR SUIT : bpm 128 conservé, suivi repris à 99,996 en 65 ms après désactivation ; peers=0 → tempo local intact ; désactivation → owner ''. |
| `essai-ui-dj.js` | **26/26**. Badge BPM + confiance, bulle GRILLE, `djstart`/`djquant`/`djhalf`/`djdouble`/`djbar`, TAP/±BPM/◀▶ nommés et apprenables, formes d'onde redessinées quand la grille change, `seekQ` au toucher (3,398) vs glissé brut (4,885), autorité LINK/MIDI affichée, aucun `console.error`. |

### 5.2 Avant / après

| point | avant | après |
|---|---|---|
| recalage de phase d'une platine synchée | messages `shift` qui sautent la position : 30 sauts / 2,5 s, 142 ms cumulés, jusqu'à 5,5 ms d'un coup | PLL audio : 0 saut, la vitesse glisse (≤ 8 %), écart de ¼ temps recollé en 0,7 s |
| horloge des effets après correction Link/MIDI | `t0` jamais renvoyé → STUTTER/CUTTER décalés | `postClk` après chaque `djShiftTransport` : Δt0 exact, vérifié sur 12 processeurs |
| correction Link | jusqu'à ±quantum/2 temps d'un coup (jusqu'à 4 s) | bornée à ±2,5 ms par tick, zone morte 3,7 ms, aucune rafale |
| SYNC demi/double | rapport brut `S.bpm/D.bpm` (+100 % possible, cas 100 vs 50 jamais calé) | choix ×1/×2/½ au moindre changement de vitesse, phase tenue dans les trois cas |
| BPM affiché au vinyle synché | `dBpm` faux (−20 BPM en permanence) | `tempo` réel (corr + interprétation), phase issue de la PLL |
| horloge MIDI sortante | gigue σ 5,5 ms, max 12,8 ms, sans timestamp | σ **0,059 ms**, max 0,156 ms, 100 % horodatées |
| impulsion MIDI perdue | cible de phase en retard d'une impulsion (~21 ms) | compteur avancé de 2 : erreur médiane −0,44 ms |
| entrée audio | connectée deux fois à la platine (+6 dB en THRU) | câblée une fois (`djWire`) |
| analyse d'un morceau | recherche de tempo systématique, même si le tempo est connu | sautée quand `bpm` est fourni (boucles TAMBOUR) ; interface rendue pendant l'analyse ; chargement concurrent géré |

## 6. Limites connues / à vérifier sur iPad

- **Pas de matériel réel ici** : le timecode DVS est synthétique (sin/cos 1 kHz), le scratch est simulé par
  `playbackRate`, Link est un faux plugin, le MIDI est un faux `requestMIDIAccess`. Le geste, l'aiguille, le vrai
  scratch, la latence et la gigue réelles restent à vérifier.
- **`linkState()` natif** : le plugin `TambourNatif` doit être testé sur iPad (quantum, latence Wi-Fi, pairs).
- **Horloge MIDI sur iPad** : le pont `midi-ios.js` planifie les timestamps par `setTimeout` (gigue JS de
  quelques ms) ; une horloge « studio » exigerait un envoi natif CoreMIDI horodaté (hors périmètre).
- **Mono DVS** : pas de marche arrière et vitesse moins stable ; le SYNC est limité (l'écran ENTRÉE l'indique).
- **Morceaux à tempo variable** : une seule pente ; au-delà de 2 % la droite est refusée (pas de beat map).
- **Calibrage** : 1,6 s de moyenne, refuse une mesure instable, ne force le sens que si le décodage est stéréo.
- **Boucles < 1 temps** : la PLL est gelée (la phase saute à chaque tour) ; boucles entières : PLL normale.
- **Réglages non persistés** : quantisation, marqueur de début et temps fort vivent avec la platine (pas sauvegardés).

## 7. Suites possibles

- Beat map / marqueurs multiples (tempo variable) et sauvegarde de la grille par morceau.
- Quantisation différée « au prochain temps / à la mesure suivante » pour les boucles.
- Horloge MIDI native horodatée (CoreMIDI) et endpoint MIDI virtuel inter-app sur iPad.
- Réglage « maître du tempo » explicite (AUTO / MIDI / LINK / PLATINE / INTERNE) dans RÉGLAGES.

## 8. Passation

- **État et protocole de test sur matériel réel** : `docs/HANDOFF-SYNCHRO-REEL.md` (fiches DVS, tambour+DVS,
  MIDI, Link, effets ; ce qu'il faut rapporter).
- **File des prochains correctifs** (session/iOS, SPP MIDI, LinkKit, mono DVS, clic du nudge, temps fort,
  persistance, latence DVS, analyse réelle…) : `docs/PROCHAIN-CORRECTIF-SYNCHRO.md`.
