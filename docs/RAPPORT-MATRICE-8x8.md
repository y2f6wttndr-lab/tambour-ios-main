# Matrice 8×8 et séquenceur — ce qui reste, ce qui manque

Rapport établi le 8 décembre 2026, après le retrait des pages **SÉQUENCEUR** et **PAS À PAS** de
l'interface (le moteur de séquence, lui, n'a pas été touché).

## 1. Ce qui a été retiré, ce qui reste

| Retiré | Gardé |
|---|---|
| Les pages `seq` et `pas` de `pages.js` (rangées M/S/R/■, molettes, navigation) | Le moteur `sources/moteur/09-sequenceur.js` : 64 pas, Div/Mult, sens, proba, odds, ratchet, locks, groove, shuffle, gate |
| Les écrans `ui-seq.js` et `ui-pas.js` (grille 8 pistes × 64 pas, courbes, cases du pas à pas) | `TB.seq` (lecture, `resync`, `double`, `clear`, `demo`), `TB.bank` (16 séquences), `TB.motif` (64 mémoires et chaîne) |
| Les onglets et les raccourcis clavier des pages 3 et 4 (il y a maintenant **6 pages**) | `AUTOMATION` : l'enregistrement à la volée (∿● tenu, ● armé) et la relecture des courbes |
| L'édition des courbes d'automation (elle n'existait que sur la page SÉQUENCEUR) | La sauvegarde, l'export WAV, le MIDI, la synchro, les 8 pistes |

La barre passe donc à six pages : **■1 MIXEUR · ■2 ÉDITION · ■3 CLAVIER · ■4 EFFETS · ■5 MORPHING ·
■6 RÉGLAGES**. Les carrés ■7 et ■8 du SMC ne correspondent plus à rien (le mode ⏪ n'en montre que six).

## 2. La matrice 8×8, rappel

C'est la grille de l'écran **ÉDITION** (`ui-pistes.js`) : 64 cases = 64 pas de la piste choisie, une
couleur par rangée, la tête de lecture en blanc. Le bouton au-dessus fait défiler cinq modes :

| Mode | Ce qu'on y fait |
|---|---|
| **MOTIF** | toucher = allumer/éteindre · glisser = peindre · appui long = accent · toucher au-delà de la longueur allonge la piste |
| **SEQ** | toucher = choisir le pas (molettes = ses réglages) · appui long = l'allumer/éteindre |
| **MÉMOIRE** | 64 mémoires de motif + son : toucher = rappeler, appui long = enregistrer |
| **CHAÎNE** | 16 cases de chaîne + 48 mémoires : toucher = placer, appui long = vider ; libellé = chaîne en lecture / coupée |
| **COUCHES** | 8 pistes × 8 couches : toucher = ON/OFF, appui long = éditer la couche |

En modes SEQ et CHAÎNE, les molettes quittent les réglages du son et prennent deux pages :
**PISTE · PAS** (longueur, résolution, sens, décalage, puis probabilité, ratchet, durée, accent du
dernier pas touché) et **NOTES DE LA RANGÉE** (les 8 notes de la rangée du dernier pas touché).
C'est exactement le jeu de réglages qu'offrait le PAS À PAS.

## 3. Couverture, fonction par fonction

### 3.1 Page SÉQUENCEUR

| Fonction | Où elle était | Dans la matrice 8×8 | Verdict |
|---|---|---|---|
| Voir les 8 pistes × 64 pas d'un coup | 8 lignes, 4 pages de 16 | une piste à la fois | **perdu** (vue d'ensemble) |
| Allumer / éteindre un pas | tap | MOTIF : tap | couvert |
| Peindre plusieurs pas | glisser le long de la rangée | MOTIF : glisser | couvert |
| Accent | glisser vertical / popup | MOTIF : appui long | couvert (geste différent) |
| Régler un pas (note, accent, ratchet, proba, condition, durée, verrous) | appui long → bulle | SEQ + molettes : note, accent, ratchet, proba, durée | **partiel** |
| Condition « joue N fois sur M passages » (`odds`) | bulle du pas | rien | **absent** |
| Verrous de pas (`lk`) | bulle du pas | rien | **absent** |
| Remettre un pas par défaut | bulle du pas | rien | **absent** |
| Longueur de piste (1–64) | molette + bulle | molette LONGUEUR ; toucher au-delà allonge | couvert |
| Division (1/16, 1/8, 1/4, 1/12, 3/32) | bulle de piste | RÉSOLUTION (7 combinaisons) | **partiel** (3/32 absente) |
| Multiplication (×1 à ×8) | bulle de piste | RÉSOLUTION seulement | **partiel** (×3 et ×8 inatteignables) |
| Sens (→ ← ↔ ?) | bulle de piste | molette SENS | couvert |
| Groove par piste (`T.grv`) | bulle de piste | rien | **absent** |
| Décaler la piste | bulle / molette | molette DÉCALAGE | couvert |
| Générer un motif (piste) | bouton GÉNÉRER / bulle | plus de bouton ; reste l'action MIDI `rpat:<p>` | **partiel** |
| Générer toutes les pistes / POLY (longueurs différentes) | boutons GÉNÉRER / POLY | rien | **absent** |
| Effacer la piste | bulle de piste | rien | **absent** |
| Effacer tous les pas | bouton EFFACER | rien (le moteur `TB.seq.clear` existe) | **absent** |
| Doubler les motifs (×2) | bouton ×2 | action MIDI `double` | **partiel** |
| Sourdine / solo | rangées M et S | page MIXEUR, tranches | ailleurs |
| Niveau des pistes | faders | page MIXEUR, tranches | ailleurs |
| Annuler / rétablir | boutons ↶ ↷ | barre du haut, Ctrl+Z | ailleurs |
| Shuffle et groove globaux | molettes de la page | molettes de la page RÉGLAGES | ailleurs |
| Algorithme de groove (GRV A–D) | bouton GRV | rien | **absent** |
| Tonalité / gamme | bouton GAMME | panneau du CLAVIER | ailleurs |
| Suivre la lecture (page qui défile) | bouton SUIT | sans objet (64 pas visibles) | obsolète |
| Pages 1–16 / 17–32 / 33–48 / 49–64 | 4 boutons | sans objet (64 pas visibles) | obsolète |
| **Lister les automations d'une piste** | bouton ∿ | rien | **absent** |
| **Afficher / dessiner une courbe au doigt** | vue COURBES | rien | **absent** |
| **Lisser, gommer, effacer le tracé, supprimer une courbe** | bulle COURBES | rien | **absent** |
| **Ajouter une courbe à dessiner** | bulle COURBES | rien | **absent** |
| Séquences 1–16 : jouer, état vide/pleine, attente de la mesure | rangées R et ■ | MÉMOIRE › SÉQUENCES ; MON MORCEAU (mode 4 PISTES) | ailleurs |

### 3.2 Page PAS À PAS

| Fonction | Où elle était | Dans la matrice 8×8 | Verdict |
|---|---|---|---|
| 32 cases avec numéro, note, badges (accent, proba, ratchet) et tenue | cases du pas à pas | 64 cases en couleur, cœur blanc pour l'accent | **partiel** (pas de texte) |
| Toucher = allumer / éteindre | tap | MOTIF : tap | couvert |
| Glisser vers le haut / le bas = changer la note | geste vertical | rien (molettes NOTES DE LA RANGÉE) | **absent** (geste) |
| Appui long = accent | appui long | MOTIF : appui long ; SEQ : bascule le pas | couvert |
| Fenêtre 1–32 / 33–64 | boutons | sans objet (64 pas visibles) | obsolète |
| Molettes = note des 8 pas de la rangée | mode NOTES | page NOTES DE LA RANGÉE | couvert |
| Molettes = longueur, résolution, sens, décalage, proba, ratchet, durée, accent | mode RÉGLAGES | page PISTE · PAS | couvert (sauf résolution/multiplication, cf. 3.1) |
| Octave − / + (transposition ±12) | boutons | page RÉGLAGES (TRANSPOSER), MIDI | ailleurs |
| Durée en mesures et transposition affichées | bandeau d'info | rien (l'info montre BPM, pattern, mémoire) | **absent** (confort) |
| Saisie des pas sur les 32 boutons du SMC | rangées M/S/R/■ | rien : le SMC pilote les pages | **absent** (matériel) |
| Écoute du pas au toucher | oui | oui (MOTIF et SEQ) | couvert |

## 4. Les manques, par ordre d'importance

1. **L'édition des courbes d'automation a disparu.** C'est la perte la plus lourde : on peut toujours
   enregistrer et rejouer les courbes (∿● / ●), mais plus les voir, les dessiner, les lisser, les
   gommer ni les supprimer. Les fonctions existent dans `automation.js` (`list`, `add`, `setRange`,
   `smooth`, `clearLane`, `remove`) : il ne leur manque qu'un écran.
2. **Condition (`odds`) et verrous (`lk`) par pas.** Le moteur les joue (09-sequenceur.js, 02-defauts.js) ;
   plus aucune interface ne les règle. C'était deux réglages de la bulle du pas.
3. **Groove par piste et multiplication ×3/×8.** Le moteur accepte `T.mul` de 0 à 4 et `T.grv` ; la
   molette RÉSOLUTION ne propose que sept combinaisons et rien ne règle `T.grv`.
4. **Générer tout, POLY, effacer tout.** Les trois boutons de la page SÉQUENCEUR n'ont pas d'équivalent.
   `TB.random.all` et `TB.seq.clear` sont toujours dans le moteur.
5. **La saisie des pas sur le SMC.** Sur le PAS À PAS, les 32 boutons du SMC étaient les 32 pas. La
   matrice ne leur donne pas de rôle dans le motif.
6. **Le geste « glisser la note ».** Remplacé par les molettes NOTES DE LA RANGÉE (moins direct).
7. **La vue d'ensemble des 8 pistes.** La matrice est une vue par piste (par choix de conception) ;
   on perd le contrôle « toutes les pistes en même temps » du séquenceur.
8. **Le confort** : valeurs écrites sur chaque pas (proba, ratchet, durée, note), durée de la piste en
   mesures, remise à zéro d'un pas.

## 5. Ce qui n'a pas bougé

- Le moteur : pas, Division/Multiplication, sens, proba, odds, ratchet, locks, groove, shuffle, gate,
  swing, motifs et chaîne.
- L'enregistrement des gestes et des notes (à la volée, piste armée, arpège) et leur relecture.
- Les 16 séquences (`TB.bank`) : sauvegarde dans RÉGLAGES (SAUV 1–16), chargement dans MÉMOIRE ›
  SÉQUENCES et dans MON MORCEAU (4 PISTES), changement par MIDI (Program Change, zone séquences).
- Les 64 mémoires de motif + son et la chaîne (matrice, modes MÉMOIRE et CHAÎNE).
- Les couches (mode COUCHES), le morphing, le DJ, le sampler.

## 6. Pistes proposées

| Priorité | Proposition |
|---|---|
| 1 | Ajouter un mode **AUTOMATISATION** à la matrice : la grille montre les pas de la piste et, par-dessus, la courbe de la cible choisie ; gestes dessiner / gommer / lisser ; une puce pour choisir la cible, une pour supprimer la courbe. À défaut, réintroduire un écran « courbes ». |
| 2 | Menu d'appui long d'un pas en SEQ (réutiliser l'ancienne bulle) pour CONDITION, VERROUS, PAS PAR DÉFAUT. |
| 3 | Ajouter GROOVE (par piste) et MULTIPLICATION aux pages de molettes de la matrice, ou une troisième page « PISTE · AVANCÉ ». |
| 4 | Remettre GÉNÉRER / POLY / EFFACER dans le menu de la matrice (ou dans RÉGLAGES › DÉVELOPPEUR), avec les cibles MIDI existantes. |
| 5 | Si le SMC compte pour la saisie : en mode SEQ, faire des 32 boutons du SMC les 32 premiers pas de la piste choisie. |
| 6 | En SEQ, écrire les badges (proba, ratchet, durée, note) sur les cases, comme le pas à pas. |
| 7 | ~~Nettoyer le CSS devenu inutile~~ : fait. Les blocs `séquenceur`, `srow`, `pas-*`, `pc-*`, `pe-*`, `sb`, `bulb`, `pl`, `cbar` ont été retirés de `style.css` et des feuilles de matières ; les 11 feuilles se lisent toujours (1269 règles). |

## 7. Vérifications

Après le retrait, tout passe :

| Commande | Résultat |
|---|---|
| `node outils/assembler.js --verifier` | moteur à jour (32 morceaux, 374 noms) |
| `node outils/verifier.js` | 54 fichiers JavaScript, 53 appels dans `index.html` |
| `node outils/test-sync.js` | 34/34 |
| `node outils/essai-worklet-platine.js` | 57/57 |
| `node outils/test-fredonne.js` | tout passe |
| `node outils/essai-exemple.js` | démarrage, transport, rendu : réussi |
| `node outils/essai-sync-dvs.js` | 55/55 |
| `node outils/essai-sync-fx.js` | 33/33 |
| `node outils/essai-sync-midi.js` | 36/36 |
| `node outils/essai-sync-link.js` | 58/58 |
| `node outils/essai-ui-dj.js` | réussi |
| `node outils/essai-synchro-reelle.js` | réussi (aucun NaN) |

Un scénario navigateur dédié a en outre vérifié dans la vraie page : `PAGES.LIST` = 6, six onglets
visibles, aucun écran `seq` ni `pas`, matrice 8×8 présente, aucune erreur de console. Après le
nettoyage du CSS : 11 feuilles de style lues, 1269 règles, aucune feuille vide.

**À lancer seul.** Les suites navigateur ouvrent chacune leur Chrome ; deux suites en parallèle
peuvent décaler les timestamps de l'horloge MIDI sortante et faire échouer 1 à 3 contrôles sur 36
(la même suite repasse seule, avant comme après le retrait). Ce n'est pas une régression : c'est la
gigue du harnais sous charge.

