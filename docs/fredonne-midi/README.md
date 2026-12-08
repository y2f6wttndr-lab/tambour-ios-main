# FREDONNE → MIDI (module pour TAMBOUR)

## Ce que c'est

Un module séparé de TAMBOUR qui transforme la voix (fredonnement, beatbox, sifflement) en notes MIDI.
L'utilisateur chante, le module trouve les notes, propose une tonalité, laisse corriger les notes sur un
piano-roll en papier millimétré, puis exporte un fichier `.mid` qui peut alimenter les pistes de TAMBOUR.

Ce n'est pas un instrument sonore : il ne joue rien dans TAMBOUR et n'a pas de piste propre.
Il produit des données (des notes), que TAMBOUR ou un autre logiciel peut lire.

## Flux utilisateur

accorder → chanter → corriger → exporter

1. **Accorder** : tenir une note grave et une note aiguë pour fixer la tessiture ; un accordeur affiche l'écart en cents.
2. **Chanter** : enregistrer au micro (60 s max) ou importer un fichier audio.
3. **Corriger** : les notes s'affichent en piano-roll ; on les déplace, les allonge, les raccourcit, les supprime, on ajoute une note par double-touche.
4. **Exporter** : fichier `.mid` (format 0, 480 ticks par noire) au tempo choisi.

## Découpage du code

- `www/moteur/fredonne-midi.js` (global `TB_FREDONNE`) : **moteur**, sans DOM ni audio. Suivi de hauteur (YIN), découpage en notes,
  tonalité (Krumhansl-Schmuckler), aimantation sur la gamme, grille rythmique, export `.mid`.
- `outils/test-fredonne.js` (lancer : `node outils/test-fredonne.js`) : test du moteur sur un signal synthétique de hauteurs connues.

Fait depuis (décembre 2026) :
- `www/interface/ui-fredonne.js` : écran piano-roll, accordeur, brief, prise, corrections (vue 7 du SAMPLER).
- La capture micro et la lecture vivent dans le même fichier : le worklet `tb-rec` du moteur enregistre, l'écran
  dessine la courbe et la pré-écoute. Pas de fichier `fredonne-capture.js` séparé.
- Branché dans `www/index.html` (après `moteur.js`, avant les écrans), comme le demande `AGENTS.md`.

## Règles héritées du dépôt TAMBOUR

- Français pour les commentaires et les libellés.
- Scripts classiques, pas d'`import`, pas de CDN, fonctionne hors ligne.
- Chaque fichier JS doit être appelé dans `www/index.html` et passer `node --check`.
- Pas d'envoi sur `main` sans accord (un envoi déclenche la compilation iPad).

## Concept : l'algorithme part d'un prompt

Le module ne se contente pas de transcrire. Il travaille à partir d'une **consigne** donnée avant l'enregistrement
(le prompt) : rôle de la partie (rythme, mélodie, harmonie, ambiance), source (beatbox, sifflement, fredonnement),
son visé (quatuor à cordes, piano, batterie, nappe), tempo et tonalité.

Boucle de travail, brique par brique :

1. L'utilisateur fredonne, siffle ou chante une idée (une mélodie en tête, pas forcément le style).
2. L'algorithme propose une transcription selon la consigne.
3. Si une partie n'est pas reconnue (notes incertaines, rythme flou), il le dit et propose une **note tonale** de repli
   (la tonique de la tonalité choisie) au lieu d'inventer.
4. Des outils dans le module permettent d'avancer pas à pas : corriger une note, changer de tonalité, refaire une
   seule partie, changer le son visé, régénérer une voix à partir de la même prise.
5. Le résultat sort en pistes MIDI adaptées au style demandé (quatuor, mélodie de piano, boucle de batterie).

Référence : les commandes Convert Melody / Harmony / Drums d'Ableton Live fonctionnent en audio vers MIDI.
Le sens inverse (MIDI vers son) reste à définir : rendu de la piste dans un instrument du module.

## Dans l'app (décembre 2026)

Les deux modules s'ouvrent dans le SAMPLER, comme des vues : **7 FREDONNE** et **8 PAROLE**. Chacun est codé à part.

- `www/moteur/fredonne-midi.js` (TB_FREDONNE) : moteur sans DOM. `transcribe()` fait tout le chemin pour une voix et marque les notes douteuses ; `drums()` transforme un beatbox en coups (grosse caisse, caisse claire, charleston).
- `www/interface/ui-fredonne.js` : la vue 7. Brief (rôle, piste, son de base, racine, gamme, octave, mesures), décompte d'une mesure, prise au micro avec la courbe en direct, notes à corriger (clavier, ±1, ±12, TONIQUE, SUPPRIMER ; GC, CC, CH en batterie), pré-écoute par le son de la piste, VERS LE MOTIF, fichier .mid (TAMBOUR/MIDI sur iPad).
- `www/interface/ui-parole.js` : la vue 8. Texte au clavier AZERTY de l'écran (écriture seulement), voix (PAROLE, ROBOT, FANTÔME, ALERTE ou une voix à soi), réglages, écoute, phrase posée sur le pad choisi.
- Micro : AUTO prend le micro externe (USB, ou Bluetooth par un adaptateur Lightning). Pendant la prise, le module natif (`entreeExterne`) garde l'entrée sur lui ; iOS envoie alors le son vers la sortie casque de cet appareil, il ne sait pas faire « micro externe + haut-parleur ». Gain ×1 à ×16, vumètre, alerte de saturation, prise faible remise à niveau avant l'analyse.
- Beatbox : étalonnage par trois prises (seulement des grosses caisses, puis des caisses claires, puis des charlestons) ; les prises suivantes sont classées d'après ces sons (`etalonner()`, `hitClass(…, etalon)`).
- ↶ ↷ propres à FREDONNE : prises, analyses et corrections. Le ↶ du haut de l'app annule l'écriture dans le motif.
- Commandes CTRL : `fre:…` et `parole:…` (MIDI learn, SMC).
- Test : `node outils/test-fredonne.js`.

## Hors périmètre pour l'instant

Fait en décembre 2026 : vélocité par note, transposition globale (TRANSPO ▸), boucle de lecture,
sauvegarde/ouverture `.json` (notes et brief, sans l'audio) et export `.mid` avec la vélocité.

Encore hors périmètre : zoom du piano-roll, copier-coller, détection automatique du tempo, swing ou ternaire,
métronome pendant l'écoute, mode plein écran.
