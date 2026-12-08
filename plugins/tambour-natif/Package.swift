// swift-tools-version: 5.9
// Module natif de TAMBOUR (Capacitor 8, Swift Package Manager).
// LinkKit.xcframework est copié ici par la compilation (.github/workflows/main.yml), avec ses module.modulemap.
import PackageDescription

let package = Package(
    name: "TambourNatif",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "TambourNatif", targets: ["TambourNatifPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .binaryTarget(name: "LinkKit", path: "LinkKit.xcframework"),
        // Mixfader : SDK de Djit (Apache 2.0), copié ici par outils/ios-preparer.sh ; pont en Objective-C
        .binaryTarget(name: "MixfaderSDK_iOS", path: "MixfaderSDK_iOS.xcframework"),
        .target(
            name: "MixfaderPont",
            dependencies: ["MixfaderSDK_iOS"],
            path: "ios/Sources/MixfaderPont",
            publicHeadersPath: "include",
            linkerSettings: [.linkedFramework("CoreBluetooth")]
        ),
        .target(
            name: "TambourNatifPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                "LinkKit",
                "MixfaderPont"
            ],
            path: "ios/Sources/TambourNatifPlugin",
            linkerSettings: [
                .linkedLibrary("c++"),
                .linkedFramework("CoreMIDI"),
                .linkedFramework("AudioToolbox"),
                .linkedFramework("GameController")
            ]
        )
    ]
)
