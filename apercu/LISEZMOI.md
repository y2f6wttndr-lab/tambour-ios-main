# TAMBOUR — aperçus des kits d'interface

`outils/apercu.js` fabrique une page HTML autonome par kit : elle empile les calques du kit
(`calques.json` + SVG + textures) et laisse essayer ses états, **sans réseau, sans serveur, sans l'app**.
C'est une maquette pour juger le dessin et les zones tactiles ; elle ne sonne pas.

## Générer

```
node outils/apercu.js               tous les kits de apercu/kits/ → apercu/apercu-<id>.html + apercu/apercu.html
node outils/apercu.js --kit mixeur  un seul kit (l'index reprend les autres)
node outils/apercu.js --liste       les kits trouvés, sans rien écrire
```

Un kit = un dossier de `apercu/kits/` avec `calques.json`, ses `svg/` et ses `textures/`.
Les pages fabriquées (`apercu-*.html`) sont à livre avec le kit : elles ne contiennent que du texte
(les SVG sont inline), les images restant à côté, dans `kits/<id>/`.

## Ouvrir

- **Sur PC** : double-clic sur `apercu/apercu.html`, puis sur le kit (ou directement `apercu-mixeur.html`).
  Aucun serveur, aucun `file://` bloqué : tout est relatif.
- **Sur iPad** : copier le dossier `apercu/` dans l'app Fichiers, puis ouvrir `apercu.html` (Fichiers →
  « Ouvrir dans Safari » si l'aperçu reste dans Fichiers). La page tient à l'écran et se met à l'échelle.

## Ce qui se touche

| geste | effet |
|---|---|
| toucher une touche, un onglet, un pas, un LCD | allumé / éteint ; les familles exclusives (onglets, LCD, mode, morceau) s'éteignent entre elles |
| glisser un potard de l'écran | l'aiguille tourne et l'arc se remplit |
| glisser un fader | le capuchon suit la course 0 → 10 ; la barre de niveau et le pourcentage du LCD suivent |
| DÉMO | pas, touches, onglets, faders et potards au hasard |
| TOUT ÉTEINDRE | toutes les lumières s'éteignent |
| APERÇUS | retour à l'index |

Les zones tactiles du kit sont les rectangles transparents de `layer-hit` ; c'est la couche
`art-<id>` (même nom, préfixé) qui porte `data-state`. Une zone tactile sans état n'agit pas.

## Cadres : arranger l'écran (pas les boutons)

`outils/cadres.js` fabrique une seconde page, `apercu/cadres-<kit>.html`, qui ne montre que **la fenêtre de
l'écran** du kit (686 × 666 pour le kit mixeur), sur la grille magnétique de **20 px** de l'éditeur PERSO :

```
node outils/cadres.js               tous les kits → apercu/cadres-<id>.html (et l'index les signale)
node outils/cadres.js --kit mixeur  un seul kit
node outils/cadres.js --liste       les kits et les modules sonores trouvés
```

On choisit un module (TB-303, BASSLINE, ÉCHANTILLONS, TTS, lus dans `www/moteur/modules/`), on pose un
cadre, on le glisse par sa barre de titre, on le redimensionne par le coin bas-droit (au pas de 20 px),
RANGER range tout en étagères. Un cadre **attend son module** : il affiche « EN ATTENTE DU MODULE » tant
que le module n'a pas fourni son contenu ; SIMULER montre des cadres remplis pour juger la composition.

La disposition s'écrit dans le `localStorage` du navigateur (`tambour5.cadres.<kit>`, en `try/catch`) et
s'exporte par **JSON…** (copier ou télécharger) :

```json
{ "kit": "mixeur", "grille": 20, "ecran": { "w": 680, "h": 660 },
  "cadres": [ { "m": "acid", "x": 1, "y": 1, "w": 16, "h": 15 } ] }
```

`x`, `y`, `w`, `h` sont en cases de 20 px dans l'écran ; `m` est l'identifiant du module (`acid`,
`bassline`, `sample`, `tts`, vide pour un cadre libre). Un module fournit son contenu à la page par
`window.CADRES.fournir('acid', noeud)` ; `window.CADRES.etat()` rend la disposition, `window.CADRES.vider()`
remet les cadres en attente.

La page a le même auto-contrôle : `…/cadres-mixeur.html#verifier` → `data-essai="doigt=ok cadre=ok glisser=ok"`.

## Le format d'un kit

`calques.json` :

- `viewBox` : la grille, `[0, 0, largeur, hauteur]` (848 × 1264 pour l'iPad).
- `screen` : la fenêtre du moniteur (`x`, `y`, `width`, `height`, `radius`) ; les textures y sont découpées.
- `stack` : les couches, de bas en haut. `kind` : `svg` / `svg-inline` (inséré dans la page),
  `png` (posé en `<img>`), `css-mask` (ignoré : ces lumières sont déjà dessinées dans la façade).
  Les couches dont l'`id` contient `trame`, `balayage` ou `grille` sont les textures du tube.
- `keys`, `faders`, `screenKnobs` : ce qui se touche (position, course, valeur de départ).
- `knobRange` (facultatif) : `[angle de départ, course]` d'une aiguille de potard ; défaut `[-135, 270]`,
  qui est l'angle des kits d'interface (l'ancien `apercu.js` du dépôt TAMBOUR-MINI supposait `[-140, 280]`,
  faux pour ce kit).
- `states` : la documentation des états (lue par personne, utile à l'auteur du kit).

Les variables CSS du kit (`--tb-key-<id>`, `--tb-accent`, palette de l'écran…) ont leur valeur de repli
dans les SVG : la page n'a rien à leur passer. Pour changer une couleur, modifier `calques.json` puis
relancer `node outils/apercu.js`.

## Vérifier sans ouvrir de fenêtre

La page porte un auto-contrôle : `<html data-etat="svg=… images=…/… cles=…">`. Avec `#verifier` en plus,
elle simule un appui sur un onglet, un appui sur un pas et un glissement de fader, et l'écrit dans
`data-essai` :

```
chrome --headless=new --virtual-time-budget=4000 --dump-dom \
  "file:///…/apercu/apercu-mixeur.html#verifier"
→ <html … data-etat="svg=5 images=2/2 cles=125" data-essai="doigt=ok onglet=ok pas=ok fader=ok">
```

`doigt=ok` vérifie qu'aucun calque ne couvre la zone tactile (`document.elementFromPoint`) : c'est le
défaut qui rendait l'ancien aperçu inerte, la photo et les textures étant posées au-dessus des zones.

## Le kit livré

`kits/mixeur` : TAMBOUR iPad, kit mixeur (848 × 1264, crème, écran à points, accent orange), repris du
dépôt TAMBOUR-MINI (`ui/tambour-kit-ipad-mixeur/`). Ses deux documents d'origine sont joints :

- `A-VALIDER.md` : ce qui reste à confirmer sur un iPad réel (netteté de la photo, coût des fusions,
  zones au doigt).
- `PROMPT.md` : le protocole visuel du kit (couches, ids, couleurs), pour qui branchera ce dessin dans
  l'app.

Limites connues : la police **Doto** n'est pas embarquée (repli monospace) ; la photo du boîtier est en
848 × 1264 et s'agrandit sur les grands iPad ; les lumières des touches sont vectorielles (les textures
`lumiere-*`/`halo-*` ne sont pas utilisées).

Licence : GPL-3.0 (voir CREDITS.md).
