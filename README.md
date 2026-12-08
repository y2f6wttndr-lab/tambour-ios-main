# TAMBOUR·5 — iPad

Boîte à rythmes 8 pistes **et** module DJ (2 platines, vinyle timecode, SYNC, Ableton Link, MIDI) dans une
enveloppe [Capacitor 8](https://capacitorjs.com) pour iPad. Le moteur audio est en Web Audio (AudioWorklet) ;
l'interface est en HTML/CSS/JS classiques, sans dépendance, sans CDN, et fonctionne hors ligne.

## Prérequis

Node 22 ou plus (aucune dépendance npm pour les outils et les tests). Xcode 26 uniquement pour compiler l'app iOS.

## Vérifier et tester (sans navigateur)

```powershell
node outils/verifier.js              # moteur assemblé + syntaxe + câblage de index.html
node outils/test-sync.js             # grille DJ, quantisation, détection de tempo (34 vérifications)
node outils/essai-worklet-platine.js # PLL de phase des platines (57 vérifications)
node outils/test-fredonne.js         # transcription voix → MIDI (FREDONNE)
```

`npm test` ne lance que FREDONNE ; les suites DJ sont celles ci-dessus (détail dans `outils/LISEZMOI-essais.md`).

Essais dans la vraie page (Chrome ou Edge installé) :

```powershell
node outils/essai-exemple.js         # fumée : démarrage, transport, rendu hors ligne
node outils/essai-sync-dvs.js        # tambour + vinyle DVS + synchro
node outils/essai-ui-dj.js           # écran DJ
```

## Compiler l'IPA

`.github/workflows/main.yml` compile sur `macos-26` à chaque envoi sur `main` (ou manuellement), sans signature,
et publie `TAMBOUR.ipa` en artefact (14 jours). Le nom de l'artefact finit par `natif-oui` ou `natif-non` :
`natif-non` signifie que le module natif (Link, MIDI réseau, Mixfader) n'a pas compilé et que l'app est amputée.
Installation : Sideloadly avec un identifiant Apple gratuit.

## Modifier le moteur

Le moteur s'écrit en morceaux dans `sources/moteur/` (un fichier par partie). `www/moteur/moteur.js` et
`www/moteur/tb-synth-module.js` sont **fabriqués** :

```powershell
node outils/assembler.js             # après chaque modification d'un morceau
node outils/assembler.js --verifier  # ne modifie rien, échoue si un fichier fabriqué est périmé
```

Ne jamais modifier les fichiers fabriqués à la main. Voir `sources/moteur/LISEZMOI.md`.

## Carte du dépôt

| chemin | rôle |
|---|---|
| `www/` | l'application : `index.html`, `moteur/` (dont deux fichiers fabriqués), `interface/`, `fonts/` |
| `sources/moteur/` | le moteur, en 32 morceaux assemblés dans `www/moteur/moteur.js` |
| `plugins/tambour-natif/` | module natif iOS : Link (LinkKit), MIDI réseau, session audio, vinyle natif, Mixfader |
| `outils/` | assemblage, vérification, harnais Chrome headless et suites d'essais, préparation iOS |
| `docs/` | architecture de la synchro DJ, passations, file des correctifs |
| `apercu/` | maquettes d'interface et kits (générées par `outils/apercu.js`) |
| `LinkKit.xcframework/`, `MixfaderSDK_iOS.framework/` | binaires tiers (voir `CREDITS.md`) |

## Documentation

- `sources/moteur/LISEZMOI.md` — règles du moteur en morceaux.
- `outils/LISEZMOI-essais.md` — harnais d'essai et scénarios.
- `docs/SYNCHRO-DJ.md` — grille, quantisation, PLL, Link et MIDI.
- `docs/HANDOFF-SYNCHRO-REEL.md` — protocole de test sur matériel réel.
- `docs/PROCHAIN-CORRECTIF-SYNCHRO.md` — file de correctifs.
- `docs/RAPPORT-MATRICE-8x8.md` — ce que la matrice 8×8 couvre du séquenceur retiré, et ce qui manque.

## Licence

Code GPL-3.0 (`LICENSE`). Composants tiers sous leurs licences propres — Ableton LinkKit, Mixfader (Apache 2.0),
moteurs inspirés de JIANT/Felucca/klattsch, polices OFL : voir `CREDITS.md`.
