# Historique des compilations IPA

Une ligne par compilation. Le **numéro de build** est celui de GitHub Actions
(`CURRENT_PROJECT_VERSION` = numéro de run) ; la version courte vient de `package.json` / Capacitor.

## Où ranger les fichiers (hors dépôt)

Dossier `C:\Users\azerty\Downloads\ipa compile\` :

| Dossier | Rôle |
|---|---|
| `old/` | compilation précédente, gardée comme référence (`TAMBOUR.ipa` + `logipa 1.txt`) |
| `New/` | compilation à tester (bêta du moment) |
| `stable/` | dernière compilation validée (stable) |

## Builds

| Build | Date | Commit | Version | Natif | Taille IPA | Statut | Notes |
|---|---|---|---|---|---|---|---|
| **3** | 2026-12-08 13:38 (local) | `163e6e2` | 1.0 (3) | oui | 5 832 459 o | bêta 1 — ancienne | référence **avant** le ménage, le retrait des pages et le learn |
| **4** | à venir (prochain push de `main`) | `85df6e7` | 1.0 (4) | à vérifier | à mesurer | bêta 2 — à comparer | learn + brique INFO + cible libre ; à promouvoir en stable si le test passe |

### Build 3 — détail

- Dépôt : `y2f6wttndr-lab/tambour-ios-main`, run `48031250518`, artefact `TAMBOUR-ipa-3-natif-oui`.
- Commit coché : `163e6e2aaf520b4dc5c1ecf1509c6efecf5e9939` (« outils : le harnais d'essai… »).
- `CFBundleIdentifier` : `com.symphonikla.tambour` · `CFBundleShortVersionString` : `1.0` · `CFBundleVersion` : `3`.
- iOS minimum 15.0 · Xcode 26.6 (SDK `iphoneos26.5`) · paysage uniquement.
- IPA **non signée** (aucun `_CodeSignature`, aucun `mobileprovision`) : installation par Sideloadly.
- 219 entrées, 9 117 971 o décompressés, binaire `App` de 1 798 128 o.
- SHA-256 de l'IPA : `e04cb0379b6fdb81bb7c296bedbf58279261365cb192b9492df76f616c916807`.
- Journal : **BUILD SUCCEEDED**, `NATIF: oui`. Une seule ligne `error:` — `strings: failed to flush output` —
  bénigne : le `grep -q TambourNatif` ferme le tuyau avant que `strings` ait fini ; le module natif est bien là.
  Avertissements : dépréciations Node, `AppIntents` sans framework, et les `echo "::warning::"` du script.

## Ce que l'on compare (build 3 → build 4)

1. **Journal** : `BUILD SUCCEEDED`, commit coché, `NATIF`, erreurs et avertissements.
2. **IPA** : version/build, taille, SHA-256, module natif présent, signature (aucune attendue).
3. **Code** : `git diff --stat 163e6e2..85df6e7` — 5 commits, 42 fichiers, +368 / −1 875 lignes
   (retrait des pages SÉQUENCEUR et PAS À PAS et de leur CSS, learn et brique INFO dans MON INTERFACE,
   cible libre, ménage des fichiers morts).
4. **Fonctionnel** (à l'iPad) : 6 pages (plus de SÉQUENCEUR ni PAS À PAS), MON INTERFACE avec LEARN et
   brique INFO, cible libre, COUCHES toujours là, audio/MIDI inchangés.

## Règle de promotion

- Une compilation fraîche va dans `New/`, statut **bêta**.
- Après test sur l'iPad (audio, MIDI, learn, pages), si tout est bon : déplacer dans `stable/`,
  statut **stable**, et remplacer `old/` par l'ancienne stable.
- En cas de régression : garder la compilation dans `old/` et corriger sur une nouvelle bêta.
