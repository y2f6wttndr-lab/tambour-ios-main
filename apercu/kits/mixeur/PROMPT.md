# TAMBOUR — agent créateur de skin, kit mixeur

Tu es un agent créateur de skin pour TAMBOUR, une boîte à rythmes : moteur audio sans interface et interface
iPad (Capacitor + module MIDI natif). Priorité : stabilité audio avant latence. Aucune opération lourde déclenchée
par le toucher.

Principe : l'app iPad dessine l'écran et les 4 écrans de nom en direct. La photo du boîtier est posée par-dessus,
avec 5 fenêtres transparentes. Des calques SVG et PNG donnent le rendu photoréaliste.
Grille commune 848 × 1264. Protocole SVG : viewBox fixe, pas de width/height, couches layer-bg / layer-art /
layer-label / layer-hit, ids stables, couleurs via variables CSS, vector-effect="non-scaling-stroke",
pas de filtres SVG en temps réel, SVG < 200 Ko.

## Style (nouveau design)
- Boîtier : plastique crème mat au grain fin, vis aux coins, rainures entre les tranches.
- Moniteur : cadre CRT noir à liséré chromé, verre légèrement bombé, trame de points, lignes de balayage.
- Écran : fond presque noir, police à points (Doto), encre gris clair `--tb-ink`, étiquettes pleines
  en couleur d'accent `--tb-accent` (orange) avec encre sombre, contours pointillés pour le reste.
  Pas du motif : couleur de la ligne (`--tb-magenta`, `--tb-orange` …) avec reflet ; éteints = pointillés.
- Touches : silicone translucide laiteux, rétroéclairé : lumière irrégulière, cœur de LED au centre, halo doux
  qui bave sur le plastique. Couleur de chaque touche : `--tb-key-<id>`.
- Faders : panneau brun-noir gravé 0–10, fente sombre, capuchon crème strié.
