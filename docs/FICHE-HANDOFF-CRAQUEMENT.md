# FICHE DE TRAVAIL — HANDOFF · Correctifs anti-craquement (iPad)

Date : 2026-12-08 · Branche : `v2` · État : **modifications faites, NON commitées** (voir `git status`).

À lire quand on « apporte les modifications à la fin » : tout est déjà écrit et vérifié côté JS ;
il ne reste qu'à committer, pousser (la compilation iPad part sur `main`), installer et tester.

---

## 1. Le problème

- Sur certains iPad : craquement continu sur le **haut-parleur intégré**.
- Sur l'iPad 7 (iOS 26.5.2) : le même moteur ne craque pas (son au casque) ; au démarrage, le son ne sortait
  que du casque, rien au haut-parleur, et débrancher coupait la lecture.
- Cause retenue (audit par 3 agents + relecture du code) — ce n'est pas une surcharge du moteur :
  1. **Tampon** : WebKit pose 128 échantillons (≈2,9 ms) à l'ouverture du contexte et les re-demandes de la page
     sont ignorées tant que l'E/S n'est pas reconfigurée. Sur casque/USB, le changement de route reconfigure l'E/S
     et le tampon demandé finit par s'appliquer ; sur le haut-parleur, jamais → sous-échantillons = craquements.
  2. **Session « voix »** : `play-and-record` avec micro intégré + haut-parleur forcé → iOS engage son traitement
     voix (AGC/écho) sur la sortie → son pompé/dégradé ; et une boucle de reconfiguration existait avec un DAC
     USB de sortie seule.
  3. **Bugs déterministes des worklets** : `sleep` qui ne remettait pas la sortie à zéro (bourdonnement en
     4 PISTES), DUB/STUTTER qui lisaient au-delà de la capacité de leur retard (flutter), gardes NaN qui
     allouaient dans le fil audio, allocations par note (voix volées, nappes, VOIX).

---

## 2. Modifications par fichier

### `plugins/tambour-natif/ios/Sources/TambourNatifPlugin/TambourNatifPlugin.swift` (natif, à recompiler)
1. `audioBuffer` + `applyBuffer(force:)` : nouveau paramètre `force` → `setActive(false)` → préférence → `setActive(true)`
   (seule façon de faire prendre le tampon à une unité déjà en marche). Résolution du relevé à +0,8 s si forcé.
2. `audioRouteChanged` : n'annonce plus « usb » sur un changement de catégorie (coupait la boucle) ; tampon redemandé
   à +0,15 s et +0,8 s après tout changement de route.
3. `applyRoute` : le haut-parleur n'est forcé que si l'entrée n'est pas le micro intégré ; sinon retour à `.none`
   (supprime le traitement « voix » sur la sortie).
4. `deckOut` : ne retient plus qu'un port dont le nom correspond à l'entrée USB (un casque filaire n'est plus confondu
   avec la platine).
5. `usbPresent` : ne lit plus `currentRoute.outputs` (que notre propre override modifiait → bascule en boucle).
6. `tcStop` : `scheduleRoute()` après l'arrêt du vinyle (le son revient au haut-parleur au lieu de rester sur la platine).
7. `tcOpen` : passe toujours en mode `.measurement` si WebKit a posé `playAndRecord` en mode `default` (timecode propre).
8. `djSession` : options `rec:true` + `.allowBluetoothA2DP` (Bluetooth en qualité normale, plus seulement HFP).

### `sources/moteur/04-audio.js` (moteur — assemblable)
- `init()` : relit `QUAL/ECO/MOY` au moment du démarrage audio (et plus seulement au chargement) : le repli qualité
  posé avant `TB.init()` s'applique sans recharger la page.
- `applyParams()` : le type du filtre batterie n'est réassigné que s'il change (moins de reconfigurations de nœuds).

### `sources/moteur/25-dj.js` (moteur)
- `djOpen` : quand l'entrée ne peut pas s'ouvrir, retour **systématique** en lecture seule (le micro intégré ne reste
  plus ouvert en « play-and-record »). `djPlug` retentera au prochain `devicechange`.

### `www/interface/ui-base.js` (interface)
- `start()` : ordre corrigé — `tampon()` AVANT `djSession` (préférence posée session inactive, QA1631).
- `start()` : **cache du tampon** (`tambour5.tampon.vu`) lu avant `TB.init()` : si la dernière session a été refusée
  (< 8 ms) alors qu'on demande TRÈS STABLE et que la qualité n'est pas BASSE → qualité BASSE (24 kHz) directement.
- `start()` : après `TB.init()`, relit le tampon RÉEL ; s'il n'a pas suivi, demande **forcée** à +1,5 s.
- `tampon(force, repli)` : écrit le tampon réellement accordé dans le cache dès que l'unité tourne ; si même forcé le
  tampon reste < 8 ms → persiste qualité BASSE + toast « RELANCEZ L'APP » (plus AUCUN rechargement automatique).
- `sessFix()` : filet élargi — retour en lecture seule aussi quand la catégorie est `PlayAndRecord` avec sortie
  haut-parleur sans aucun appareil USB (le cas « voix »), plus seulement en sortie Receiver.
- `djSession({rec:false})` au démarrage (déjà corrigé en amont de cette fiche) : la session ne part plus en
  enregistrement.

### `www/moteur/synthe-worklet.js` (worklet — source, puis assembler)
- `TBSynth.process` et `TBIns.process` : `sleep` remet les sorties à zéro (bug du bloc rejoué en boucle).
- `Track.noteOn/noteOff/susOff` : plus de `filter(...)` ni d'objet `pend` par note volée (champs `pn/pv/pt` + drapeau).
- `noteOff` unisson : plus de `slice()` par relâchement (boucle directe).
- `VOIX` : `seg` réutilisé (`length=0` + poussées en boucle), `T3` préalloué dans `init`.
- `NAPPE` : les tables de phases ne sont reconstruites que si l'accord/l'unisson change.
- Garde-fou voix invalide : tue la voix sans `K.init` (les modules réinitialisent `V.m` au prochain `noteOn`).
- `TBIns` : réinitialisation de l'état des SVF sans allocation en cas de NaN.
- `FDN.clear()` (réverb) : réinitialisation sans allocation ; utilisée par le garde-fou de `tb-pfx`.
- `tb-pfx` : STUTTER borné à `H>>1` et DUB à `(1<<17)/1.013 − 1` (plus de lecture repliée du retard circulaire).
- `TBDyn` : assainit l'entrée (NaN → 0) dans le gain ET dans la détection de crête.
- `TBMst` : assainit l'entrée ; `qpush` force un gain 1 sur NaN ; garde-fou de sortie qui réinitialise `env/box` ;
  objet de message réutilisé pour le relevé 10 Hz (plus d'allocations périodiques dans `process`).
- `TBRec` : `N = a.length` au lieu de 128 codé en dur.

### Fichiers FABRIQUÉS (ne jamais modifier à la main — déjà régénérés)
- `www/moteur/moteur.js` ← `sources/moteur/`
- `www/moteur/tb-synth-module.js` ← `www/moteur/synthe-worklet.js` + modules

---

## 3. Ordre pour « apporter les modifications à la fin »

1. Sur le PC : `node outils/assembler.js --verifier` (doit dire « à jour »), `npm run verifier`, `npm test`.
2. Committer sur la branche `v2` (petits commits, messages proposés) :
   - `session iOS : tampon forcé + fin du traitement « voix » (craquements haut-parleur)`
   - `moteur : relit la qualité au démarrage, worklets sans allocation, gardes NaN, sleep remis à zéro`
   - `interface : cache du tampon accordé, repli 24 kHz sans rechargement, sessFix élargi`
3. **Ne pas pousser sur `main` sans l'accord de l'auteur** (un push sur `main` lance la compilation iPad).
4. Pousser sur `main` → GitHub Actions compile l'ipa (le Swift n'est vérifié/compilé qu'à cette étape).
5. Installer via Sideloadly sur les iPad de test.

---

## 4. Protocole de test sur iPad (à cocher)

- [ ] iPad qui craquait, module DJ allumé, haut-parleur : son propre, sans craquement, en jouant et en touchant l'écran.
- [ ] RÉGLAGES › DÉVELOPPEUR : `tampon demandé 23 ms · obtenu …` → ~23 ms espéré. Si < 8 ms même « FORCÉ » :
      toast de repli, relancer → l'app démarre en qualité BASSE (24 kHz) et tient.
- [ ] iPad 7 (iOS 26.5.2) : le son sort du **haut-parleur sans casque** ; brancher/débrancher un casque ne coupe
      plus la lecture ; le casque joue normalement.
- [ ] Vinyle : timecode stéréo OK, écoute par la platine pendant la lecture, **retour au haut-parleur à l'arrêt**.
- [ ] Source VINYLE/THRU sans platine : refus propre, `devInfo` montre `category = Playback` (plus de micro ouvert).
- [ ] Module DJ = NON : comportement inchangé.
- [ ] Mode 4 PISTES : aucune piste inactive ne bourdonne (bug `sleep`).
- [ ] DUB/STUTTER à bas BPM (≈40) : pas de flutter ni de peigne.
- [ ] MIDI / SMC-Mixer / voyants : intacts (aucune ligne du pont MIDI ni de `controle.js`/`pages.js` n'a été touchée).
- [ ] Économie d'énergie allumée → toast d'avertissement (comportement existant).
- [ ] LATENCE MIN sur vieil iPad : craquement possible (c'est voulu : aucune demande) — TRÈS STABLE doit être propre.

---

## 5. Points d'attention / risques

- La demande **forcée** (désactivation + réactivation de la session) ne part qu'au démarrage, et seulement si le
  relevé réel montre que le tampon n'a pas suivi : brève coupure possible (~0,2 s) sur ces seuls appareils.
- Le repli persiste la qualité BASSE ; pour revenir : RÉGLAGES › AUDIO › QUALITÉ › HAUTE (+ relance).
- Le cache `tambour5.tampon.vu` se met à jour à chaque lancement : si la route/iOS s'améliore, la qualité pleine
  revient toute seule.
- Le vinyle garde son tampon court (5 ms) : `applyBuffer` s'abstient tant que `tcEngine` tourne (inchangé).
- Compilation de secours sans le module natif (workflow) : l'app fonctionnera, mais sans ces correctifs natifs —
  vérifier que l'étape « Projet Xcode avec le module natif » est verte.

## 6. Ce qui n'a PAS été fait (suite possible, si le craquement persiste)

- Pool de nœuds pour les coups de batterie (`06-batterie-lecture.js`) : éviter `createBufferSource`/`createGain` par
  coup (proposé par l'audit, plus lourd à valider).
- `bqc` du mastering écrit dans un tampon réutilisé (allocation occasionnelle restante).
- Préallocation du tampon COMB de `Filt.set` (D10 de l'audit).
- `midi-ios.js` pose encore `audioSession.type='playback'` au chargement : laissé en place (neutre avec le reste).
- `checkRoute()` (spkFail) : toujours jamais appelé ; `usbState` continue de le lire.

## 7. Vérifications déjà faites (à la date de cette fiche)

- `node outils/assembler.js` + `--verifier` : moteur et module de secours régénérés, à jour.
- `node --check` sur tous les `.js` de `www/` : 0 erreur.
- `npm test` (FREDONNE) : tout passe.
- Smoke test Node des processeurs modifiés (tb-synth, tb-ins, tb-dyn, tb-pfx avec DUB/réverb + NaN, tb-mst avec NaN,
  tb-rec) : **tous les tests passent**.
- NON vérifié ici (pas de Mac/iPad) : compilation Swift, comportement réel iOS 15/16/26, rendu navigateur complet
  (le test Chrome headless sous temps virtuel ne conclut pas — à refaire en ouvrant `www/index.html` normalement).
