# CRÉDITS ET LICENCES

TAMBOUR·5 — l'application et son code sont sous **GPL-3.0** (texte dans `LICENSE`).
Les composants ci-dessous gardent **leur propre licence** ; ils ne sont pas couverts par la GPL du dépôt.

## Ableton Link — `LinkKit.xcframework`

© 2018 Ableton AG, Berlin. Tous droits réservés (en-têtes du framework).

LinkKit est distribué par Ableton sous **double licence** : GPLv2 ou ultérieure, ou licence propriétaire Ableton.
Ce dépôt l'utilise sous la branche **GPLv2+**, compatible avec la GPLv3 de TAMBOUR.
Le texte de la licence Ableton n'est pas reproduit dans ce dépôt : il doit accompagner toute redistribution du
framework. **L'App Store est exclu** (Ableton indique que la GPL est incompatible avec les conditions d'Apple) ;
l'installation prévue est un IPA non signé via Sideloadly, avec le code source disponible dans ce dépôt.

## Mixfader SDK — `MixfaderSDK_iOS.framework`

© 2016 Djit SAS (Jean-Baptiste Fabre). **Apache License 2.0** — texte dans
`MixfaderSDK_iOS.framework/LICENSE.txt`. Compatible GPLv3.
Le binaire est re-signé à l'installation : `outils/ios-preparer.sh` retire `_CodeSignature`.

## Moteur sonore

Architecture des moteurs VOIX et ANIMAUX d'après **JIANT** (juanjiant-bit) et **Felucca** (Hügelton Instruments) ;
le moteur de formants s'inspire de **klattsch** (Tony Gies, MIT). Tables de formants d'après **Klatt (1980)** et
**Hillenbrand et al. (1995)**. Le code a été réécrit : il reprend les comportements décrits, pas les sources.

## Polices — `www/fonts/`

Barlow Semi Condensed (© The Barlow Project Authors), Doto (© The Doto Project Authors),
Press Start 2P (© The Press Start 2P Project Authors), Share Tech Mono (© Carrois Type Design / Ralph du Carrois),
VT323 (© The VT323 Project Authors). **SIL Open Font License 1.1** — texte dans `www/fonts/LICENCE-OFL.txt`.

## Dépendances npm

`@capacitor/core`, `@capacitor/ios`, `@capacitor/cli`, `@capacitor/filesystem` (MIT) ;
`@eugabrielsilva/capacitor-midi-device` (MIT) ; `tambour-natif` (ce dépôt, GPL-3.0).
Versions exactes : `package-lock.json`.

## Divers

Kits, textures et rendus d'interface : productions du projet (voir `apercu/LISEZMOI.md`).
