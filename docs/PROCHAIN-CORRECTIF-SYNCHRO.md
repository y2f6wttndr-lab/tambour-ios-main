# PROCHAIN CORRECTIF — Synchro DJ (après le test sur setup réel)

File de travail pour la session qui reprend après la livraison `sync/dj-hybride`.
À lire avec `docs/HANDOFF-SYNCHRO-REEL.md` (état + protocole réel) et `docs/SYNCHRO-DJ.md` (architecture).

Règle : on ne réécrit pas cette liste en bloc ; on coche, on ajoute un test, on relance les suites
(`outils/essai-synchro-reelle.js`, `essai-sync-*`) et on commit par petit morceau.

---

## 0. Décision à prendre à la reprise

Les résultats du test réel décident de l'ordre :

| si le test réel montre… | commencer par |
|---|---|
| coupures/ralentissements au branchement USB, après changement de route, retour d'arrière-plan | **P0-1** (réancrage session) |
| un périphérique MIDI qui dérive ou repart de zéro | **P0-2** (SPP + horodatage) |
| Ableton qui n'est « pas tout à fait » calé (phase stable mais décalée) | **P0-3** (LinkKit hostMs/RTT) |
| le SYNC qui ne tient pas en mono ou qui « rame » au vinyle | **P0-4** (mono DVS) |
| tout tient mais des clics au ◀/▶ ou au hot cue sans SYNC | **P1-1** (fondu du shift) |
| un morceau qui se cale sur un contretemps / mauvaise mesure | **P1-2** (temps fort) |

---

## P0 — à traiter avant de considérer la synchro « finie »

### P0-1. Réancrer le transport après une interruption de session audio (iOS)

- **Symptôme probable** : au branchement/débranchement de la platine USB, au changement de route (casque), ou au
  retour d'arrière-plan, l'AudioContext iOS se suspend ou change d'unité. WebKit peut faire avancer `ctx.currentTime`
  pendant la coupure : le séquenceur programme alors des pas « dans le passé » (rafale) ou laisse un trou ; les
  horloges `clk` des effets/platines restent sur l'ancienne origine. En headless, une simple suspension/reprise
  passe (le temps est gelé) ; **le cas « le temps saute » n'est pas couvert**.
- **Fichiers** : `sources/moteur/04-audio.js` (`init`, point d'ajout d'un écouteur `statechange`),
  `sources/moteur/11-transport.js` (`postClk`, `sched`), `sources/moteur/25-dj.js` (`djTick`, `djShiftTransport`).
- **Correctif proposé** : une seule fonction `reancrer(dt)` appelée sur `statechange → running`, `resume()` et
  `visibilitychange` (retour) :
  1. mémoriser `ctl.last = ctx.currentTime` à chaque `sched` (ou via `djTick`) ;
  2. au retour, `dt = ctx.currentTime − last` ; si `playing` et `dt > 0,05 s`, décaler
     `master.next`, `trk[].next`, `ARPS[].next` de `dt` (même mécanisme que `djShiftTransport`, plus
     `master.c0`/`EXT.p0` si horloge externe) ;
  3. `postClk()` (déjà centralisé) pour ré-originer les effets et les platines ;
  4. ne pas déplacer la position des platines (le son n'a pas avancé) : la PLL repart avec `refT0` à jour ;
  5. éventuellement un `toast('SESSION AUDIO REPRISE')` et une note DEV.
- **Essai d'acceptation** : nouveau scénario headless qui force un décalage d'horloge (injection : appeler
  `reancrer(dt)` sur un dt connu) et vérifie 0 rafale (`DEVST.late` stable), `beat()` continu, `TB.transport.clock().t0`
  cohérent ; à confirmer sur iPad en débranchant/rebranchant la platine pendant la lecture.
- **Risque** : manipuler le transport pendant une coupure ne doit pas produire un double saut si iOS gèle déjà le
  temps (dt ≈ 0 → ne rien faire).

### P0-2. Horloge MIDI sortante : SPP au démarrage en cours de lecture, et horodatage natif sur iPad

- **Symptôme** : si HORLOGE SORTIE est activée alors que TAMBOUR est déjà à la mesure 3, on envoie FA sans
  position (`F2`) : le récepteur repart à zéro. Sur iPad, `midi-ios.js` transforme le timestamp en `setTimeout`
  (gigue de quelques ms) : l'horloge n'est pas « studio ».
- **Fichiers** : `www/interface/midi.js` (`clockOut`), `www/midi-ios.js` (pont), éventuellement plugin natif
  `plugins/tambour-natif` (envoi CoreMIDI horodaté).
- **Correctif proposé** : (a) page : envoyer `0xF2` (position en doubles croches = `floor(beat*4)`, 14 bits) juste
  avant `0xFA` quand la lecture est déjà en cours ; (b) iPad : exposer dans le plugin natif un envoi `MIDISend`
  horodaté (host time) pour l'horloge, ou au minimum mesurer et compenser la latence du pont.
- **Essai d'acceptation** : dans `essai-sync-midi.js`, recevoir FA alors que `beat > 2` et vérifier qu'un F2 la
  précède avec la bonne position ; sur iPad, enregistrer l'horloge dans un appareil qui affiche la position.
- **Note** : ne pas toucher au flux FA/FC actuel quand la lecture part de 0.

### P0-3. Ableton Link : utiliser `hostMs` / le RTT du natif, et caler le ▶ sur le quantum

- **Symptôme** : la phase Link est mesurée dans le natif puis renvoyée au tick suivant ; le temps d'aller-retour
  Capacitor (et la latence de sortie) n'est pas compensé. La correction actuelle est bornée (2,5 ms/tick), donc
  stable, mais peut laisser un décalage systématique de quelques ms. Un ▶ lancé « maintenant » démarre à la phase 0
  de TAMBOUR et met plusieurs ticks à rejoindre Link.
- **Fichiers** : `www/interface/ui-link.js`, `plugins/tambour-natif/.../TambourNatifPlugin.swift` (`linkState` renvoie
  déjà `hostMs`/`beat`).
- **Correctif proposé** : lire `hostMs` + `beat` et extrapoler `phase` à l'heure locale de réception ; mesurer le
  RTT (`performance.now()` autour de `linkState`) et l'ajouter au décalage (ou l'afficher pour le réglage manuel
  existant) ; au ▶ depuis l'interface, si Link est maître, attendre le prochain temps fort Link (utiliser
  `nextBar`/quantum) avant `begin()`.
- **Essai d'acceptation** : `essai-sync-link.js` : simuler un `linkState` en retard de 30 ms et vérifier que la
  correction converge sans décalage résiduel > 5 ms ; deux iPad + Ableton en réel.
- **Risque** : `hostMs` peut varier selon l'appel ; clamper et filtrer (comme l'offset MIDI).

### P0-4. DVS mono : rendre la limitation explicite et borner le SYNC

- **Symptôme** : en mono (WebKit qui ne donne qu'un canal), le décodeur ne donne que la vitesse, pas la direction ;
  la vitesse est en escalier à chaque période de porteuse. Aujourd'hui la PLL se gèle souvent (bien), mais l'écran
  n'explique pas pourquoi le SYNC « ne tient pas » ; la détection de stabilité de `djTick` peut réinterpréter une
  main lente comme un pitch et faire bouger `corr`.
- **Fichiers** : `sources/moteur/25-dj.js` (`djTick`, `djPll`, `djInfo`), `www/interface/ui-dj.js`.
- **Correctif proposé** : mettre un drapeau `D.mono` (q=1) ; dans ce mode : corr temporel oui, correction de phase
  non (ou très lente), afficher « MONO · VITESSE SEULE · SYNC LIMITÉ » près du badge ; ne pas laisser `stable`
  piloter `corr` sur les à-coups de période.
- **Essai d'acceptation** : `essai-sync-dvs.js` : scénario mono → `pll` doit être 0, `corr` stable, `info.mono`
  vrai ; scénario stéréo inchangé.

---

## P1 — qualité DJ

### P1-1. Supprimer le clic du recalage manuel (`shift`) hors SYNC

- **Symptôme** : `TB.dj.nudge` (boutons ◀/▶ hors SYNC) et d'éventuels seek décalent `pos` d'un coup : discontinuïté
  d'onde (clic) sur du grave.
- **Fichiers** : `sources/moteur/25-dj.js` (`djNudge`), `www/moteur/synthe-worklet.js` (`TBDeck`, message `shift`).
- **Correctif proposé** : dans `TBDeck`, sur `shift`, poser un petit crossfade (2–3 ms) : mémoriser l'ancienne position
  et fondre la lecture entre ancienne et nouvelle, ou décrémenter un compteur de fondu qui remet la sortie à zéro
  brièvement. Coût : quelques lignes, aucun état lourd.
- **Essai d'acceptation** : test déterministe dans le bac vm : un `shift` de N échantillons ne doit pas produire de
  saut > X dans les échantillons voisins (comparer max|Δsample| avant/après).
- **Alternative** : transformer le nudge en bend court (comme le SYNC), sans changer la position.

### P1-2. Temps fort de la mesure : heuristique et persistance

- **Symptôme** : le temps fort (`bar`) est choisi par énergie des quatre phases ; sur des batteries synthétiques il
  tombe souvent sur 2/4 ou 3/4 (mesuré : `bar=3` sur des morceaux de test) ; `barConf` faible. L'utilisateur peut
  corriger avec T1, mais le choix par défaut devrait être « b0 = temps 1 » (comme Serato : le premier temps posé est
  le 1) plutôt qu'un temps fort énergétique arbitraire, ou au minimum ne pas décaler la grille quand `barConf` est faible.
- **Fichiers** : `www/moteur/dj-sync.js` (`tempo`), `sources/moteur/25-dj.js` (`djLoad`).
- **Correctif proposé** : si `barConf < 0,25`, forcer `bar=0` (grille à partir de b0) ; exposer `barAuto` pour
  l'interface ; persister le choix manuel par morceau (nom + durée + bpm) dans IndexedDB/localStorage.
- **Essai** : `test-sync.js` : cas sans accent → `bar=0` attendu ; cas accentué → temps fort correct ; `essai-ui-dj`
  vérifie l'affichage T1.

### P1-3. Persistance de la grille et de la quantisation

- **Symptôme** : recharger un morceau perd marqueur de début, temps fort, quantisation (et le BPM détecté est
  recalculé). Sur scène, on veut retrouver la grille réglée la veille.
- **Fichiers** : `sources/moteur/25-dj.js` (`djLoad`), éventuellement `23-sauvegarde.js`/IndexedDB.
- **Correctif proposé** : clé stable (nom + durée + bpm) → `{b0,bar,quant,bpm,conf}` ; charger en priorité, sinon
  analyse ; bouton « oublier la grille ».
- **Essai** : charger un morceau, régler la grille, recharger, vérifier b0/bar/quant identiques.

### P1-4. Compensation de latence DVS (sortie) et réglage fin

- **Symptôme** : le timecode donne la position sous l'aiguille maintenant ; la sortie audio part avec la latence de
  sortie (5–23 ms selon l'iPad). Sur un SYNC sur TAMBOUR, la platine peut sembler « en retard » de cette latence.
  Les DJ logiciels proposent un décalage par platine.
- **Fichiers** : `TBDeck` (un `lat` en secondes à retirer de la position), API `TB.dj.setLatency(k, ms)`, UI (popup
  ENTRÉE), et un décalage symétrique pour TAMBOUR SUIT.
- **Essai** : injecter un retard connu dans le timecode synthétique et vérifier que la compensation remet `dPh` à 0.

### P1-5. Analyse et confiance sur un vrai répertoire

- **Symptôme** : la détection est très bonne sur des clics synthétiques, moins sur de la musique dense ; la confiance
  affichée n'a pas été calibrée sur de vrais morceaux. Coût sur iPad (analyse 4–10 min de morceau) et blocage
  éventuel du fil principal pendant 0,2–1 s.
- **Fichiers** : `www/moteur/dj-sync.js` (`tempo`), `sources/moteur/25-dj.js` (`djAnalyse`).
- **Correctif proposé** : analyser par tranches de 30–60 s au lieu du morceau entier (plus rapide, plus robuste sur
  intros) ; rendre l'analyse annulable (jeton déjà en place) ; afficher le temps d'analyse ; recaler les seuils de
  `conf` sur un corpus réel (noter `conf` vs correction manuelle).
- **Essai** : charger 5–10 morceaux réels sur iPad et comparer BPM détecté / BPM réel / conf ; ajouter des cas
  synthétiques « réalistes » dans `test-sync.js` (déjà amorcé).

### P1-6. Politique de perte d'horloge MIDI

- **Symptôme** : si le maître MIDI s'arrête sans FC, TAMBOUR continue à l'ancien tempo indéfiniment (voulu pour ne pas
  couper), mais rien ne l'annonce.
- **Fichiers** : `sources/moteur/11-transport.js` (`EXT`, `extPulse`), `www/interface/midi.js`, RÉGLAGES.
- **Correctif proposé** : badge « HORLOGE MIDI PERDUE » après 300 ms sans impulsion, option « ARRÊT SI HORLOGE
  PERDUE », et journal DEV de l'événement.
- **Essai** : `essai-sync-midi.js` (déjà couvert en partie) + option.

### P1-7. Quantisation différée (au prochain temps / à la mesure)

- **Symptôme** : un hot cue ou une boucle déclenché juste avant un temps est aimanté immédiatement ; en DJ, on
  attend souvent le temps suivant pour les boucles.
- **Fichiers** : `sources/moteur/25-dj.js` (`djPad`), UI.
- **Correctif proposé** : pour les boucles et le roll, programmer le début de boucle dans le futur (le vocodeur le
  gère déjà) quand l'action tombe dans les 10 % du temps précédent ; afficher « ATTENTE TEMPS ». Les hot cues restent
  immédiats (le vocodeur ne sait pas programmer un seek).
- **Essai** : vérifier `D.loop.a` programmé et le déclenchement effectif au temps prévu.

---

## P2 — au-delà du geste

- **Beat map / tempo variable** : marqueurs multiples (Ableton warp) — aujourd'hui une seule pente, refus au-delà de
  2 %. Gros chantier, à ne pas ouvrir avant les P0/P1.
- **Horloge MIDI native CoreMIDI horodatée** et **endpoint MIDI virtuel** (midi inter-app sur le même iPad).
- **Panneau DEV « SYNCHRO »** dans RÉGLAGES : owner, dq/phc par platine, corr, écart MIDI (ms), RTT Link, dernier
  `clk` des 2 `tb-pfx` — pour les tests terrain sans Mac.
- **Diagnostic de clics** : détecteur de discontinuités dans `tb-deck`/master (compter les sauts d'échantillons),
  affiché dans le journal DEV.
- **Cache d'analyse par morceau** (nom + durée) et sauvegarde de la grille.
- **Suites headless en CI** : le harnais trouve Chrome sous Windows, macOS et Linux ; reste à le brancher dans la CI
  (les essais navigateur sont encore manuels : le geste, l’écoute et le matériel réel resteront manuels).
- **DVS : détection automatique du type de timecode** (Serato 1 kHz / Traktor 2 kHz) par mesure de `hz`, au lieu du
  calibrage manuel ou des boutons.
- **Métronome/SYNC** : vérifier que le métronome et les click du séquenceur restent calés quand le transport est
  décalé par TAMBOUR SUIT/MIDI (non testé).

---

## Tests de non-régression à relancer après chaque correctif

```powershell
node outils/assembler.js --verifier
node outils/verifier.js
node outils/test-sync.js
node outils/essai-worklet-platine.js
node outils/essai-sync-dvs.js
node outils/essai-sync-fx.js
node outils/essai-sync-midi.js
node outils/essai-sync-link.js
node outils/essai-ui-dj.js
node outils/essai-synchro-reelle.js
node outils/essai-exemple.js
npm test
```

À chaque correctif touchant le moteur : modifier `sources/moteur/`, `node outils/assembler.js`, puis vérifier.
Ne jamais pousser sur `main` sans l'accord de l'auteur (déclenche la compilation iPad).
