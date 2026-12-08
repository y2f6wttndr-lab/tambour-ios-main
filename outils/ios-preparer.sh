#!/bin/bash
# Prépare le projet iOS (régénéré à chaque compilation) : module natif TAMBOUR, Info.plist.
# Usage : bash outils/ios-preparer.sh [avec|sans]   (« sans » : sans le module natif Link / MIDI réseau, si sa compilation échoue)
set -euo pipefail
MODE="${1:-avec}"
if [ "$MODE" = "sans" ]; then
  node -e "const f='package.json',j=require('./'+f);delete j.dependencies['tambour-natif'];require('fs').writeFileSync(f,JSON.stringify(j,null,2))"
  rm -rf node_modules/tambour-natif
else
  # Mixfader (SDK Apache 2.0) : MixfaderSDK_iOS.framework à la racine du dépôt ; on garde l'arm64 et on en fait un xcframework
  rm -rf plugins/tambour-natif/MixfaderSDK_iOS.xcframework
  test -d MixfaderSDK_iOS.framework || { echo "::error::MixfaderSDK_iOS.framework absent de la racine du dépôt"; exit 1; }
  rm -rf /tmp/mfx && mkdir -p /tmp/mfx && cp -R MixfaderSDK_iOS.framework /tmp/mfx/
  rm -rf /tmp/mfx/MixfaderSDK_iOS.framework/_CodeSignature
  lipo -thin arm64 /tmp/mfx/MixfaderSDK_iOS.framework/MixfaderSDK_iOS -output /tmp/mfx/MixfaderSDK_iOS.framework/MixfaderSDK_iOS
  xcodebuild -create-xcframework -framework /tmp/mfx/MixfaderSDK_iOS.framework -output plugins/tambour-natif/MixfaderSDK_iOS.xcframework
  # LinkKit (Ableton) dans le module natif, avec la carte de module qui le rend visible depuis Swift
  rm -rf plugins/tambour-natif/LinkKit.xcframework
  cp -R LinkKit.xcframework plugins/tambour-natif/
  for H in plugins/tambour-natif/LinkKit.xcframework/*/Headers; do
    printf 'module LinkKit {\n  header "ABLLink.h"\n  header "ABLLinkUtils.h"\n  header "ABLLinkSettingsViewController.h"\n  export *\n}\n' > "$H/module.modulemap"
  done
fi
# installation reproductible quand le verrou est là (le mode « sans » modifie package.json : le verrou ne vaut plus)
if [ -f package-lock.json ] && [ "$MODE" != "sans" ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
rm -rf ios
npx cap add ios
npx cap sync ios
P=ios/App/App/Info.plist

# plutil -replace n'écrase qu'une clé EXISTANTE : sur le modèle Capacitor 8 (SPM), la plupart des clés
# ci-dessous sont absentes. On insère donc si la clé manque, et on vérifie après écriture.
setplist() { # clé, puis type et valeur (voir plutil)
  local cle="$1"; shift
  if plutil -extract "$cle" raw "$P" >/dev/null 2>&1; then
    plutil -replace "$cle" "$@" "$P"
  else
    plutil -insert "$cle" "$@" "$P"
  fi
}
verifie_plist() { # une clé absente fait échouer la compilation tout de suite, avec son nom
  plutil -extract "$1" raw "$P" >/dev/null 2>&1 || { echo "::error::Info.plist : la clé $1 n'a pas été écrite"; exit 1; }
}

setplist CFBundleDisplayName -string "TAMBOUR"
setplist UIBackgroundModes -json '["audio"]'
setplist UIRequiresFullScreen -bool YES
setplist UIStatusBarHidden -bool YES
setplist UIViewControllerBasedStatusBarAppearance -bool NO
# ORIENTATION : l'app est dessinée en 1180 × 820 (paysage). Verrouiller évite la rotation d'iOS, qui rescale toute la page
# et fait bouger les couches (rendus 3D, vitre, fond). Un build « télécommande iPad mini » se fait avec ORIENTATION=portrait.
if [ "${ORIENTATION:-paysage}" = "portrait" ]; then
  ORIENTS='["UIInterfaceOrientationPortrait"]'
else
  ORIENTS='["UIInterfaceOrientationLandscapeLeft","UIInterfaceOrientationLandscapeRight"]'
fi
setplist UISupportedInterfaceOrientations -json "$ORIENTS"
setplist "UISupportedInterfaceOrientations~ipad" -json "$ORIENTS"
setplist NSBluetoothAlwaysUsageDescription -string "TAMBOUR utilise le Bluetooth pour les contrôleurs MIDI et le Mixfader."
setplist NSMicrophoneUsageDescription -string "TAMBOUR écoute l'entrée audio (platine USB et vinyle timecode) pour le module DJ."
# Dossier TAMBOUR visible dans l'app Fichiers et dans Finder / iTunes
setplist UIFileSharingEnabled -bool YES
setplist LSSupportsOpeningDocumentsInPlace -bool YES
# Ableton Link et MIDI réseau : réseau local (Wi-Fi)
setplist NSLocalNetworkUsageDescription -string "TAMBOUR se synchronise avec les autres appareils du Wi-Fi (Ableton Link, MIDI réseau)."
# Link découvre les autres appareils par Bonjour (_ableton-link._udp) : sans ce service, aucun pair n'est vu ni ne voit TAMBOUR
setplist NSBonjourServices -json '["_apple-midi._udp","_ableton-link._udp"]'
# nom affiché aux autres appareils dans la session Link (sans cette clé, Link affiche « Link App »)
setplist ABLLinkPeerName -string "TAMBOUR"
# sans cette clé, LinkKit n'expose pas la synchro lecture/arrêt : ABLLinkIsStartStopSyncEnabled() reste faux
setplist ABLLinkStartStopSyncSupported -bool YES

# les clés dont l'absence casse une fonction (crash Bluetooth, micro muet, Link sans pairs) sont vérifiées
for CLE in UIBackgroundModes NSBluetoothAlwaysUsageDescription NSMicrophoneUsageDescription NSLocalNetworkUsageDescription NSBonjourServices; do
  verifie_plist "$CLE"
done
plutil -lint "$P"
