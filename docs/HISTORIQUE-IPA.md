# Historique des compilations IPA

Une ligne par compilation. Le **numéro de build** est celui de GitHub Actions
(`CURRENT_PROJECT_VERSION` = numéro de run) ; la version courte vient de `package.json` / Capacitor.

## Où ranger les fichiers

- `C:\Users\azerty\Downloads\ipa compile\{old,New,stable}` : les IPA téléchargées (hors dépôt).
- `C:\Users\azerty\Downloads\patchv2` : les patchs et versions (hors dépôt).
- GitHub : archives zip du code par commit et artefacts IPA des runs (liens plus bas).

## Builds

| Build | Date (local) | Commit | Version | Natif | Artefact IPA | Statut |
|---|---|---|---|---|---|---|
| **3** | 2026-12-08 13:38 | `163e6e2` | 1.0 (3) | oui | `TAMBOUR-ipa-3-natif-oui` · 5 795 770 o | **stable 3** — ancienne référence |
| **4** | 2026-12-08 14:05 | `340d225` | 1.0 (4) | oui | `TAMBOUR-ipa-4-natif-oui` · 5 454 060 o | bêta 4 — pages retirées + CSS, **avant** le learn |
| **5** | 2026-12-08 14:56 | `f8b4111` | 1.0 (5) | oui | `TAMBOUR-ipa-5-natif-oui` · 5 456 351 o | **bêta 5** — learn + cible libre + historique, à tester |

### Build 3 — détail

- Dépôt : `y2f6wttndr-lab/tambour-ios-main`, run `48031250518`.
- Commit coché : `163e6e2aaf520b4dc5c1ecf1509c6efecf5e9939` (« outils : le harnais d'essai… »).
- `CFBundleIdentifier` : `com.symphonikla.tambour` · `CFBundleShortVersionString` : `1.0` · `CFBundleVersion` : `3`.
- iOS minimum 15.0 · Xcode 26.6 (SDK `iphoneos26.5`) · paysage uniquement.
- IPA **non signée** (aucun `_CodeSignature`, aucun `mobileprovision`) : installation par Sideloadly.
- 219 entrées, 9 117 971 o décompressés, binaire `App` de 1 798 128 o.
- SHA-256 de l'IPA locale : `e04cb0379b6fdb81bb7c296bedbf58279261365cb192b9492df76f616c916807`.
- Journal : **BUILD SUCCEEDED**, `NATIF: oui`. Une seule ligne `error:` — `strings: failed to flush output` —
  bénigne : le `grep -q TambourNatif` ferme le tuyau avant que `strings` ait fini ; le module natif est bien là.

### Builds 4 et 5

- Build 4 : run `48035520469`, artefact `16156736548`, commit `340d225` (retrait des pages + CSS, sans le learn).
  L'IPA descend de 5,80 à 5,45 Mo : les images d'onglets et le code des deux écrans ont disparu.
- Build 5 : run `48044570918`, artefact `16160511118`, commit `f8b4111` (learn, brique INFO, cible libre,
  historique IPA). +2 Ko environ par rapport au build 4 : c'est du code d'interface.
- Les deux sont `natif-oui`, non signés, Xcode 26.6, iOS 15+ ; versions `1.0 (4)` et `1.0 (5)`.

## Liens en ligne

Archives zip du code (publiques, sans connexion) :

- branche `main` : <https://github.com/y2f6wttndr-lab/tambour-ios-main/archive/refs/heads/main.zip>
- build 3 : <https://github.com/y2f6wttndr-lab/tambour-ios-main/archive/163e6e2.zip>
- build 4 : <https://github.com/y2f6wttndr-lab/tambour-ios-main/archive/340d225.zip>
- build 5 : <https://github.com/y2f6wttndr-lab/tambour-ios-main/archive/f8b4111.zip>

Runs et artefacts IPA (téléchargement avec une session GitHub) :

- build 3 : <https://github.com/y2f6wttndr-lab/tambour-ios-main/actions/runs/48031250518/artifacts/16154611447>
- build 4 : <https://github.com/y2f6wttndr-lab/tambour-ios-main/actions/runs/48035520469/artifacts/16156736548>
- build 5 : <https://github.com/y2f6wttndr-lab/tambour-ios-main/actions/runs/48044570918/artifacts/16160511118>

## Ce que l'on compare (build 3 → build 5)

1. **Journal** : `BUILD SUCCEEDED`, commit coché, `NATIF`, erreurs et avertissements.
2. **IPA** : version/build, taille, SHA-256, module natif présent, signature (aucune attendue).
3. **Code** : `git diff --stat 163e6e2..f8b4111` — 6 commits, 43 fichiers, +368 / −1 875 lignes
   (retrait des pages SÉQUENCEUR et PAS À PAS et de leur CSS, learn et brique INFO dans MON INTERFACE,
   cible libre, ménage des fichiers morts, historique IPA).
4. **Fonctionnel** (à l'iPad) : 6 pages (plus de SÉQUENCEUR ni PAS À PAS), MON INTERFACE avec LEARN et
   brique INFO, cible libre, COUCHES toujours là, audio/MIDI inchangés.

## Règle de promotion

- Une compilation fraîche va dans `New/`, statut **bêta**.
- Après test sur l'iPad (audio, MIDI, learn, pages), si tout est bon : déplacer dans `stable/`,
  statut **stable**, et remplacer `old/` par l'ancienne stable.
- En cas de régression : garder la compilation dans `old/` et corriger sur une nouvelle bêta.
