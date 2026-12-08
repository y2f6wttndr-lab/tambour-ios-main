# Le moteur de TAMBOUR·5, en morceaux

Le moteur (`TB`) s'écrit ici, un fichier par partie, numérotés dans l'ordre de lecture. Le fichier que l'app charge,
`www/moteur/moteur.js`, est **fabriqué** à partir de ces morceaux : ne pas le modifier à la main.

```
node outils/assembler.js              # après chaque modification : refait moteur.js (et le secours tb-synth-module.js)
node outils/assembler.js --verifier   # ne touche à rien, dit si tout est à jour (la compilation iPad le fait aussi)
```

## Règles

- **Les morceaux partagent tout.** Ils sont recollés dans une seule fonction, comme avant le découpage : une partie peut
  appeler n'importe quelle fonction ou lire n'importe quel état (`S`, `G`, `ctx`…) d'une autre, sans `import`.
- **Un nom n'est déclaré qu'une fois** dans tout le moteur. L'assemblage refuse un doublon et dit dans quels morceaux il est.
- **Chaque morceau commence et finit au premier niveau** (jamais une fonction coupée en deux). Une accolade oubliée est
  signalée avec le nom du morceau.
- **L'ordre compte seulement pour ce qui s'exécute au chargement** (par ex. `let S = { kit: defKit(), … }` dans
  `02-defauts.js` a besoin de `defKit`, défini avant). Pour une nouvelle partie, prendre un numéro libre à la bonne place.
- Le dernier morceau, `29-api.js`, finit par `return { … }` : c'est la liste de ce que l'interface voit (`TB.play`, `TB.motif.store`…).
  Une nouvelle fonction utile à l'interface s'ajoute là.
- Si l'assemblage échoue, **rien n'est écrit** : l'ancien `moteur.js` reste en place et l'app continue de marcher.

## Les autres fichiers du moteur (`www/moteur/`)

| fichier | rôle |
|---|---|
| `batterie.js` | synthèse des sons de batterie (`TB_DRUM_DSP`), aussi exécutée dans un Web Worker |
| `synthe-worklet.js` | moteur temps réel des pistes 5–8 (`TB_SYNTH_WORKLET`), exécuté dans l'AudioWorklet |
| `aleatoire.js` | tables des styles et presets (`TB_STYLES`) |
| `modules.js` | registre des modules sonores (`TB_MODULE`) |
| `modules/module-*.js` | un module sonore par fichier (303, Bassline, Text to speech, Échantillons…), appelé dans `index.html` |
| `dj-sync.js` | **pour DJ** : grille (tempo, premier temps, temps fort), quantisation, choix demi/double temps, détection de tempo (`TB_SYNC`). Pur, sans audio : chargé par `index.html` AVANT `moteur.js`, utilisé par `25-dj.js` et testé par `outils/test-sync.js`. |
| `moteur.js`, `tb-synth-module.js` | **fabriqués** par `outils/assembler.js` |

Un module sonore se suffit à lui-même : sa fonction `dsp(E)` est copiée telle quelle dans le worklet, elle ne doit
utiliser aucune variable extérieure. Après l'ajout d'un module dans `index.html`, relancer l'assemblage (le secours
`tb-synth-module.js` doit le contenir).
