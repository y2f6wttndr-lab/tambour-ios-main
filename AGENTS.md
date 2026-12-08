# Règles du dépôt (agents et relecteurs)

- **Français** pour les commentaires et les libellés.
- **Scripts classiques** : pas d'`import`/`export`, pas de CDN. L'app doit marcher hors ligne, ouverte en `file://`.
- Tout fichier `.js` de `www/` doit être **appelé par `www/index.html`** (sauf les fichiers fabriqués) et passer
  `node --check`. `node outils/verifier.js` le vérifie.
- Le moteur se modifie **dans `sources/moteur/`**, puis `node outils/assembler.js`. Ne jamais éditer
  `www/moteur/moteur.js` ni `www/moteur/tb-synth-module.js` à la main.
- Un nom n'est déclaré **qu'une fois** dans le moteur ; chaque morceau commence et finit au premier niveau.
- Avant de rendre : `node outils/assembler.js --verifier`, `node outils/verifier.js`, puis les suites de `outils/`
  (voir `outils/LISEZMOI-essais.md`). Un `console.error` dans la page fait échouer les essais navigateur : c'est voulu.
- **Ne pas pousser sur `main` sans l'accord de l'auteur** : un envoi sur `main` déclenche la compilation iPad.
- Toute modification de comportement met à jour la documentation correspondante (`docs/`, `LISEZMOI`, `README`).
