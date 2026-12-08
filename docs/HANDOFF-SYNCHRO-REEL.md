# HANDOFF — Synchro DJ : de l'essai automatique au setup réel

Date : 2026-12-08 · Auteur : passe « stabilisation synchro DJ » · Branche : **`sync/dj-hybride`**
(5 commits, non poussée) · Dépôt : `C:\Users\azerty\Documents\GitHub\tambour-ios`.

À lire dans l'ordre : ce document (état + protocole), puis `docs/SYNCHRO-DJ.md` (architecture et API),
puis `docs/PROCHAIN-CORRECTIF-SYNCHRO.md` (la file de corrections pour la prochaine session).

Tout ce qui est annoncé « mesuré » ci-dessous l'a été **en Chrome headless** (Node 24.19, Chrome 158,
Windows), pas sur iPad. La section 4 est le protocole à faire **en premier** sur le matériel réel.

---

## 1. État du travail

| point | état |
|---|---|
| Branche | `sync/dj-hybride`, 5 commits depuis `v2`, **rien n'est poussé sur `main`** (un push sur `main` lance la compilation iPad : à faire seulement avec l'accord de l'auteur). |
| Tests automatiques | 8 suites, **toutes vertes** (voir §2). |
| Vérifications dépôt | `node outils/assembler.js --verifier` et `node outils/verifier.js` : OK (moteur assemblé, 56 fichiers JS, 55 appels dans `index.html`). `npm test` (FREDONNE) : OK. |
| Non testé | iPad/iOS réel, platine USB + vinyle + aiguille, Ableton Live/LinkKit réel, CoreMIDI réel, écoute (les mesures sont des états moteur). |
| Reste à faire | **tester le setup réel** (§4), puis traiter la file de `docs/PROCHAIN-CORRECTIF-SYNCHRO.md`. |

### Fichiers principaux de cette passe

- `www/moteur/dj-sync.js` — **nouveau** `TB_SYNC` (grille, quantisation, tempoMatch, détection de tempo).
- `www/moteur/synthe-worklet.js` — `TBDeck` : PLL de phase (plus de saut), messages `grid/clk/sync`, `dq/phc`.
- `sources/moteur/25-dj.js` — grille par platine, quantisation, SYNC ½/×2, TAMBOUR SUIT borné, calibrage DVS.
- `sources/moteur/11-transport.js` — `postClk` → platines, horloge MIDI entrante horodatée et robuste.
- `sources/moteur/29-api.js` — `TB.dj.grid/setQuant/startMarker/bar/tempoX/seekQ/…`, `TB.sync`, `TB.transport.clock`.
- `www/interface/{ui-dj,controle,style,midi,ui-link}.js` — grille visible, noms CTRL, autorité Link/MIDI, horloges.
- `outils/` — harnais Chrome headless + 8 suites (dont `essai-synchro-reelle.js`, nouveau).
- Docs : `docs/SYNCHRO-DJ.md`, `outils/LISEZMOI-essais.md`.

---

## 2. Ce qui est validé automatiquement

Commandes (à lancer depuis la racine) :

```powershell
node outils/test-sync.js                 # 34/34  calculs purs (grille, aimantation, tempoMatch, détection)
node outils/essai-worklet-platine.js     # 57/57  PLL déterministe en bac vm
node outils/essai-sync-dvs.js            # 55/55  tambour + vinyle DVS (Chrome)
node outils/essai-sync-fx.js             # 33/33  effets DJ calés (Chrome + bac vm)
node outils/essai-sync-midi.js           # 36/36  horloge MIDI inter-app (Chrome)
node outils/essai-sync-link.js           # 58/58  Ableton Link simulé (Chrome)
node outils/essai-ui-dj.js               # 26/26  écran DJ (Chrome)
node outils/essai-synchro-reelle.js      # 10/10  setup réel simulé : charge live, analyse, interruption
node outils/essai-exemple.js             # fumée : démarrage, transport, TB.render
```

Résultats à retenir :

- **plus aucun saut de position** : 0 message `shift` envoyé aux platines en régime synchro (avant : 30 sauts / 2,5 s,
  142 ms cumulés). La phase est tenue par la PLL audio : écart ¼ temps recollé en 0,7 s, ½ temps en ~3 s, sans clic.
- **DVS** : timecode synthétique q=2, 1 000 Hz, tc=1 → 0,5×/1,6× suivi ; SYNC corr 1,2 (120 BPM) et 1,28 (128 BPM),
  |dPh| ≤ 0,005 ; scratch puis retour < 0,03 temps en 1,8 s ; **0 shift**.
- **½/×2** : 174 vs 174 → mult 2, vitesse 1 ; 100 vs 60 → mult 0,5 ; tempo affiché juste.
- **effets DJ** : après `TB.transport.shift(0,02)`, les 12 processeurs concernés (2 `tb-pfx`, 8 `tb-ins`, 2 `tb-deck`)
  reçoivent un `clk` avec Δt0 = **+0,020000 s** ; CUTTER/STUTTER restent sur la grille à 120 et 128 BPM.
- **MIDI** : entrée 120 BPM ±3 ms → bpm 120,00 ±0,2, σ 0,059 BPM ; impulsion manquée → erreur de phase médiane
  −0,44 ms (était 18 ms) ; 120→130 en 1,42 temps ; sortie horodatée : **σ 0,059 ms** (avant 5,5 ms), 24 impulsions/temps,
  FA/FC, SMC exclu.
- **Link simulé** : correction bornée à 2,5 ms/tick (avant jusqu'à ±quantum/2), convergence 0,1 temps en 575 ms,
  autorité unique, start/stop une seule bascule, conflit TAMBOUR SUIT géré.
- **setup réel simulé** (`essai-synchro-reelle.js`, nouveau) : 2 morceaux stéréo 40 s (100 et 128 BPM), platine A
  interne + platine B vinyle synthétique, motifs + effets + hot cues + boucles + scratch + coups de charge de 45 ms du
  fil principal + chargement/analyse d'un morceau pendant la lecture + suspension/reprise de l'AudioContext :
  calage établi |dPh| ≤ 0,0013, calage retrouvé à 0 après chaque perturbation, **0 shift**, analyse pendant la
  lecture : B reste à dPh 0 (235–238 ms d'analyse), reprise après interruption dPh 0,0029, rendu sans NaN.

---

## 3. Ce qui n'est PAS validé (et pourquoi c'est le sujet du prochain test)

1. **iPad réel** : le moteur iPad démarre en « grand tampon » (23 ms) et, pour le vinyle, en session
   `play-and-record` / `measurement`. Les tests headless tournent à 48 kHz avec le tampon de Chrome : le
   comportement de la PLL et des horloges doit être confirmé sur iPad.
2. **Platine USB + vrai vinyle timecode** : timecode réel (Serato 1 kHz / Traktor 2 kHz), aiguille, scratch à la main,
   changement de face, platine qui s'arrête, câble débranché/rebranché.
3. **Ableton Link réel** : LinkKit natif, Wi-Fi local, pairs, quantum, latence, start/stop partagés.
4. **CoreMIDI réel** : l'horloge entrante du pont `midi-ios.js` n'a pas d'horodatage CoreMIDI (le `timeStamp` est celui
   de l'arrivée en JS) et l'horloge sortante passe par des `setTimeout` (gigue de quelques ms) : la précision
   « studio » n'est pas garantie sur iPad (voir file de corrections).
5. **Écoute** : aucun test headless n'entend les clics, les glissandos de la PLL ou les rotations de vinyle. Le test
   réel est le seul juge pour « ça sonne propre ».

---

## 4. Protocole de test sur setup réel (à faire en premier)

### 4.1 Matériel et préparation

- iPad avec l'app installée (build de la branche : pousser `main` **avec l'accord de l'auteur** déclenche la
  compilation GitHub Actions, ou compiler localement ; le Swift natif de l'arbre a été modifié par le handoff
  anti-craquement et doit être recompilé).
- Platine USB (ou carte son) + vinyle timecode Serato/Traktor, sortie de la platine vers le hub USB, casque branché
  sur la platine si iOS route vers elle.
- Un second appareil : Ableton Live (Link) et/ou une boîte à rythmes / interface MIDI (horloge MIDI).
- Réglages app : **MODULE DJ = OUI** ; RÉGLAGES › AUDIO : LATENCE « TRÈS STABLE » (ou « LARGE ») et QUALITÉ HAUTE
  au premier essai ; RÉGLAGES › MIDI : HORLOGE MIDI selon le test.
- Pour lire les mesures : écran **DJ** (BPM réel, `dBpm`, phase, badge ×1/×2/½, autorité TEMPO : TAMBOUR/LINK/MIDI),
  bulle **ENTRÉE** de la platine (Q MONO/STÉRÉO, Hz, niveau, vitesse), RÉGLAGES › DÉVELOPPEUR (journal, sonde).

### 4.2 Fiche 1 — DVS seul (pas de synchro) : le décodeur et l'entrée

1. Charger un morceau connu sur la platine A (fichier local ou boucle TAMBOUR).
2. A › ENTRÉE : choisir la platine USB, **CALIBRER** (vinyle 33 tours, pitch 0, ~2 s, sans toucher).
3. Passer A en **VINYLE**. Attendu : Q = **STÉRÉO**, Hz ≈ 1 000 (Serato) ou 2 000 (Traktor), vitesse 100 % au
   pitch 0, le morceau avance avec le disque.
4. Scratch avant/arrière, freinage, aiguille levée puis reposée, changement de sens. Attendu : aucune valeur
   aberrante, pas de saut du morceau quand l'aiguille se lève (le son s'arrête, la position ne court pas).
5. **Écouter** : pas de clic/claquement pendant le scratch ; la calibration ne doit pas échouer si le disque tourne
   régulièrement (message `cal:0` sinon — noter le motif).

### 4.3 Fiche 2 — Tambour + vinyle DVS avec SYNC (le cœur de la demande)

1. Platine A en MORCEAU (morceau à 100 BPM par exemple) ; platine B en VINYLE (autre morceau à 128 BPM).
2. TAMBOUR : lancer le motif, 120 BPM. A › **SYNC**, B › **SYNC**.
3. Attendu : les deux platines se calent en quelques secondes ; `dBpm` ≈ 0 (±0,2), phase < 0,03 temps ; **aucun
   saut audible** (la PLL glisse la vitesse, jamais la position).
4. Pendant la lecture : poser/sauter des hot cues, boucles (1 temps, 4 temps), roll, scratch de B, aiguille levée,
   puis relâcher. Attendu : retour au calage sans clic ; une boucle de 1/8 de temps peut laisser la phase « geler »
   (voulu), une boucle ≥ 1 temps reste calée.
5. Changer le tempo TAMBOUR de 120 à 128 puis 100 : les platines suivent (vitesse corrigée ±8 % au plus).
6. Hot cue sur un morceau dont l'analyse a donné **87 BPM** avec TAMBOUR à 174 : attendu SYNC **×2**, vitesse 1
   (pas d'octave chantée) ; à l'inverse morceau 100 / TAMBOUR 60 → SYNC **½**.
7. **TAMBOUR SUIT A** : couper SYNC de A, choisir TAMBOUR SUIT A ; attendu : tempo de TAMBOUR suit la platine
   (smoothed) et les temps se calent. Avec Link/MIDI maître actif, TAMBOUR SUIT doit être ignoré (badge).
8. **Mesurer** : relever à la main (ou via le journal DEV, voir 4.6) `dBpm`, phase, BPM réel des deux platines
   pendant 60 s. À noter : dérive éventuelle, temps de retour au calage après scratch.

### 4.4 Fiche 3 — MIDI inter-app

1. Brancher la boîte à rythmes / l'interface MIDI. RÉGLAGES › MIDI › **HORLOGE MIDI = TEMPO + POSITION**.
2. Envoyer départ/arrêt depuis le maître MIDI. Attendu : TAMBOUR démarre/arrête, tempo suit, owner =
   « TEMPO : MIDI » ; les platines SYNC suivent ce tempo.
3. Inversement : RÉGLAGES › **HORLOGE SORTIE = OUI**, lancer TAMBOUR ; vérifier côté appareil : 24 impulsions/temps,
   démarrage/arrêt, et **pas de perte** pendant 2 minutes. Écouter si le périphérique reste calé (dérive = problème).
4. Débrancher le câble MIDI pendant la lecture : la lecture doit continuer (pas de blocage), owner repasse à
   TAMBOUR ; rebrancher : reprise.
5. Noter : gigue ressentie, dérive sur 1–2 min, comportement au start/stop.

### 4.5 Fiche 4 — Ableton Link (2 iPad ou iPad + Ableton Live)

1. Même Wi-Fi. Activer Link dans TAMBOUR (bouton LINK) et dans Ableton. Vérifier le badge « LINK n ».
2. Changer le tempo dans Ableton : TAMBOUR suit ; changer dans TAMBOUR : Ableton suit ; owner = LINK.
3. Lancer TAMBOUR en cours de session : vérifier le calage des temps (la correction est bornée à 2,5 ms par tick ;
   un écart important met jusqu'à ~10 s à se résorber — c'est voulu, pas de trou).
4. start/stop partagés (si activés dans les réglages LinkKit), quantum 4 et 16, décalage ms.
5. Désactiver Link : le tempo local reprend, owner redevient TAMBOUR ; TAMBOUR SUIT peut reprendre.
6. Avec Link actif et TAMBOUR SUIT demandé : attendu « LINK COMMANDE LE TEMPO · TAMBOUR SUIT IGNORÉ ».

### 4.6 Fiche 5 — Effets DJ calés sur la synchro

1. Platine A en SYNC, FX allumé (bouton FX de la platine), EFFETS : STUTTER, CUTTER, DUB, TEMPO DELAY.
2. Changer le tempo TAMBOUR, déclencher un hot cue, laisser une correction Link/MIDI agir.
   Attendu : les effets restent **sur la grille** (STUTTER/CUTTER tombent sur les temps) — le `clk` est renvoyé
   après chaque correction (vérifié en headless, à confirmer à l'oreille).
3. TAMBOUR à l'arrêt : les effets tournent librement (pas de grille) — comportement connu, à ne pas considérer
   comme un bug.

### 4.7 Journal DEV (facultatif, pour rapporter des chiffres)

Ouvrir RÉGLAGES › DÉVELOPPEUR. Dans la console Web Inspector (Mac) on peut journaliser sans modifier l'app :

```js
setInterval(() => {
  const a = TB.dj.info(0), b = TB.dj.info(1);
  DEV.note('sync', 'A ' + (a && a.tempo.toFixed(2)) + ' BPM dPh ' + (a && a.dPh) +
    ' · B ' + (b && b.tempo.toFixed(2)) + ' BPM dPh ' + (b && b.dPh) +
    ' · owner ' + (TB.sync && TB.sync.owner) + ' · BPM ' + TB.S.bpm.toFixed(2));
}, 500);
```

Le journal se partage depuis DÉVELOPPEUR (« ENVOYER LE JOURNAL SEUL »). Sur iPad sans Mac, seuls les écrans DJ
et le journal du DÉVELOPPEUR donnent les valeurs.

---

## 5. Ce qu'il faut rapporter de la session réelle

- Modèle d'iPad, version d'iOS, réglages LATENCE/QUALITÉ, platine/carte son, vinyle timecode (Serato/Traktor),
  version d'Ableton et quantum, interface MIDI.
- Pour chaque fiche : OK/KO, chiffres relevés (BPM, dBpm, phase), durée avant calage, comportement après
  scratch/aiguille/plug-débranchage, et **ressenti d'écoute** (clics, glissandos, dérive).
- Si un KO : capture de l'écran DJ + journal DEV (texte). Les suspects prioritaires sont listés dans
  `docs/PROCHAIN-CORRECTIF-SYNCHRO.md` (session iOS, SPP MIDI, LinkKit, monophonie DVS, marge de la PLL).

---

## 6. Pour reprendre la session suivante

1. Ouvrir `docs/PROCHAIN-CORRECTIF-SYNCHRO.md` : la file est ordonnée ; commencer par le premier point
   confirmé par les tests réels.
2. Les tests automatiques restent la garde-fou : relancer `node outils/essai-synchro-reelle.js` et les autres suites
   avant/après chaque correctif.
3. Ne pas modifier `www/moteur/moteur.js` à la main ; modifier `sources/moteur/`, puis `node outils/assembler.js`.
4. Pour toute mesure de synchro, préférer le harnais (`outils/essai-navigateur.js`) à une console ad hoc : le
   résultat est reproductible et rejouable.
