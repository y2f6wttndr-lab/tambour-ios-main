# Mixfader dans TAMBOUR (SDK iOS)

- Le SDK est celui de Djit SAS (Mixfader), sous licence Apache 2.0 : la mention de copyright reste dans le framework.
- Le dossier `MixfaderSDK_iOS.framework` (copié depuis `MixfaderSampleIOS/Pods/MixfaderSDKCocoa/` du dépôt
  MixfaderSDKSample) doit être à la RACINE du dépôt, à côté de `LinkKit.xcframework`.
- `outils/ios-preparer.sh` en garde l'arm64 et en fait un xcframework dans `plugins/tambour-natif/`.
- Le pont est en Objective-C (`ios/Sources/MixfaderPont/`) : il appelle le SDK avec ses noms exacts, attend que le
  Bluetooth soit prêt avant de chercher, active l'envoi de la position du fader, et se reconnecte tout seul.
- Le Mixfader n'est pas un appareil MIDI : il n'apparaît ni dans les réglages Bluetooth d'iOS ni dans le MIDI.
  Une seule app à la fois peut s'y connecter : fermer Mixfader DJ (balayer l'app vers le haut).
- Module DJ, touche MIXFADER (sous HAMSTER) : allumée = connecté ; un appui affiche l'état et relance la recherche.
- Position envoyée à la page (événement « mixfader ») puis inversée (le SDK donne 1 à gauche) : 0 à gauche, 1 à droite.
- Si la compilation du module natif échoue, le workflow produit quand même l'app SANS module natif (avertissement
  jaune « Module natif TAMBOUR non compilé ») : alors ni Link ni Mixfader ne marchent.
