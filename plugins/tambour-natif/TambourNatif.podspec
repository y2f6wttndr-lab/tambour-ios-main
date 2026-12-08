# Même module pour CocoaPods (si le projet iOS est créé avec CocoaPods au lieu de Swift Package Manager).
Pod::Spec.new do |s|
  s.name = 'TambourNatif'
  s.version = '1.0.0'
  s.summary = 'TAMBOUR : Ableton Link et MIDI réseau'
  s.license = 'GPL-3.0'
  s.homepage = 'https://github.com/y2f6wttndr-lab/tambour-ios'
  s.author = 'TAMBOUR'
  s.source = { :git => 'https://github.com/y2f6wttndr-lab/tambour-ios.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.{swift,h,m}'
  s.ios.deployment_target = '15.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.9'
  s.vendored_frameworks = 'LinkKit.xcframework'
  s.frameworks = 'CoreMIDI', 'AudioToolbox', 'GameController'
  s.libraries = 'c++'
end
