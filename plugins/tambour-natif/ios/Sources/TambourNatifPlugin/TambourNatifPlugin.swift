// TAMBOUR — module natif pour iPad (Capacitor 8).
//  • Ableton Link (LinkKit) : tempo, temps et phase, lecture / arrêt partagés entre les iPad du même Wi-Fi.
//    La page lit l'état (linkState) une trentaine de fois par seconde et cale le séquenceur dessus (www/interface/ui-link.js).
//  • MIDI réseau : la session CoreMIDI « réseau » est ouverte au démarrage ; elle apparaît comme un appareil MIDI ordinaire
//    (rôle TÉLÉCOMMANDE, table TAMBOUR RÉSEAU sur le canal 16).
//  • Manettes (GameController) : essai de ce qu'iOS voit des manettes (Joy-Con…), état lu par la page à intervalles réguliers
//    (RÉGLAGES › ESSAI MANETTES, www/interface/ui-manettes.js). Diagnostic : rien n'est affecté.
// Licence : GPL-3.0. LinkKit : licence d'Ableton (à vérifier avant toute diffusion de l'app).
import Foundation
import UIKit
import CoreMIDI
import AVFoundation
import Capacitor
import GameController
import LinkKit
import MixfaderPont

@objc(TambourNatifPlugin)
public class TambourNatifPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TambourNatifPlugin"
    public let jsName = "TambourNatif"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "linkEnable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "linkState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "linkSetTempo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "linkSetPlaying", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "linkSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "midiNetwork", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioRoute", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tcStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tcStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tcSet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "usbState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "djSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "devInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioBuffer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mixfaderStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mixfaderStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manettes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manettesEtat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manettesArreter", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entreeExterne", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "veille", returnType: CAPPluginReturnPromise)
    ]

    private var link: ABLLinkRef?
    private var quantum: Double = 4
    private var routePending = false
    // iOS a refusé « haut-parleur + entrée platine » (il a pris le micro) : la sortie reste sur la platine, jusqu'au prochain branchement
    private var spkFail = false
    // [VINYLE] lecture native du timecode
    private var tcEngine: AVAudioEngine?
    private var tcTimer: DispatchSourceTimer?
    private var mfx: TBMixfader?
    private var tcWanted = false
    private var micExterne = false   // [FREDONNE] prise au micro externe en cours : l'entrée reste sur l'appareil externe
    private var tcLastStart = Date.distantPast
    private var wantedBuffer: Double = 0   // [TAMPON] secondes, demandé par la page (RÉGLAGES › AUDIO › LATENCE) ; 0 = laisser iOS
    private let tcDec = TCDecoder()
    // [MANETTES] essai : manettes dont nous avons allumé les capteurs de mouvement (éteints à l'arrêt)
    private var manCapteurs = Set<ObjectIdentifier>()

    override public func load() {
        // MIDI réseau ouvert d'office : les autres iPad (et les Mac) peuvent s'y connecter
        let s = MIDINetworkSession.default()
        s.isEnabled = true
        s.connectionPolicy = .anyone
        // [MODULE DJ] la session iOS n'est plus touchée au lancement : la page appelle djSession() seulement si le module DJ est allumé
        NotificationCenter.default.addObserver(self, selector: #selector(audioRouteChanged(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(tcConfigChanged(_:)), name: .AVAudioEngineConfigurationChange, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(audioInterrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
    }

    // ============ [TAMPON] taille du tampon de sortie ============
    // Le moteur web d'iOS 15 demande 128 échantillons (2,9 ms) quoi que dise la page : trop court pour un vieil iPad, le son
    // décroche des dizaines de fois par seconde (on l'entend comme de la saturation). On redemande le tampon voulu, et on le
    // redemande après chaque reprise (interruption, changement de sortie, fin du vinyle), car WebKit remet le sien en repartant.
    @objc func audioBuffer(_ call: CAPPluginCall) {
        let ms = call.getDouble("ms") ?? 0
        let force = call.getBool("force") ?? false
        DispatchQueue.main.async {
            self.wantedBuffer = max(0, min(0.1, ms / 1000))
            self.applyBuffer(force: force)
            DispatchQueue.main.asyncAfter(deadline: .now() + (force ? 0.8 : 0.4)) {
                let av = AVAudioSession.sharedInstance()
                call.resolve(["tamponMs": av.ioBufferDuration * 1000, "frequence": av.sampleRate])
            }
        }
    }

    // Sans « force » : demande simple, utile juste avant ou autour d'une reconfiguration naturelle de l'E/S (branchement,
    // reprise, fin du vinyle). Avec « force » : iOS n'applique la préférence qu'à une (ré)configuration de l'E/S ; tant que
    // l'unité de WebKit tourne sur le haut-parleur intégré, la demande reste lettre morte (WebKit a posé la sienne à
    // l'ouverture du contexte : 128 échantillons). On désactive puis réactive la session : l'E/S repart et prend la dernière
    // préférence posée (ordre d'Apple, QA1631 : préférence posée session inactive, puis activation, puis VÉRIFIER la valeur).
    private func applyBuffer(force: Bool = false) {
        guard wantedBuffer > 0, tcEngine == nil else { return }   // le vinyle garde son tampon court tant qu'il tourne
        let av = AVAudioSession.sharedInstance()
        if !force {
            let got = av.ioBufferDuration
            if got > wantedBuffer * 0.9 && got < wantedBuffer * 1.1 { return }   // déjà accordé : ne pas relancer WebKit
            try? av.setPreferredIOBufferDuration(wantedBuffer)
            return
        }
        try? av.setActive(false)
        try? av.setPreferredIOBufferDuration(wantedBuffer)
        try? av.setActive(true)
    }

    @objc private func audioInterrupted(_ n: Notification) {
        let raw = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) ?? 0
        if AVAudioSession.InterruptionType(rawValue: raw) == .ended {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.applyBuffer() }
        }
    }

    // [FREDONNE] prise au micro externe (USB, ou micro Bluetooth par un adaptateur Lightning) : comme pour le vinyle, iOS ne sait
    // pas « entrée externe + haut-parleur ». Pendant la prise, l'entrée reste sur l'appareil externe ; la sortie suit iOS.
    @objc func entreeExterne(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.micExterne = on
            self.applyRoute()
            let av = AVAudioSession.sharedInstance()
            call.resolve([
                "entrees": (av.availableInputs ?? []).map { $0.portType.rawValue + " · " + $0.portName },
                "entree": av.currentRoute.inputs.map { $0.portName }.joined(separator: ", ")
            ])
        }
    }

    // écran gardé allumé tant que l'app est ouverte (la veille de l'iPad arrête le jeu) ; RÉGLAGES › AUDIO › ÉCRAN ALLUMÉ
    @objc func veille(_ call: CAPPluginCall) {
        let bloquee = call.getBool("bloquee") ?? true
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = bloquee
            call.resolve()
        }
    }

    // [DÉVELOPPEUR] l'appareil et la session audio réelle (tampon, fréquence, sorties), pour les rapports de test
    @objc func devInfo(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var u = utsname()
            uname(&u)
            let modele = Mirror(reflecting: u.machine).children.reduce("") { acc, e in
                guard let v = e.value as? Int8, v != 0 else { return acc }
                return acc + String(UnicodeScalar(UInt8(bitPattern: v)))
            }
            let av = AVAudioSession.sharedInstance(), pi = ProcessInfo.processInfo
            call.resolve([
                "modele": modele,
                "systeme": UIDevice.current.systemName + " " + UIDevice.current.systemVersion,
                "memoireMo": Int(pi.physicalMemory / 1_048_576),
                "coeurs": pi.activeProcessorCount,
                "thermique": ["normal", "chaud", "très chaud", "critique"][min(3, pi.thermalState.rawValue)],
                "economieEnergie": pi.isLowPowerModeEnabled,
                "frequenceMaterielle": av.sampleRate,
                "tamponMs": av.ioBufferDuration * 1000,
                "latenceSortieMs": av.outputLatency * 1000,
                "categorie": av.category.rawValue,
                "mode": av.mode.rawValue,
                "sorties": av.currentRoute.outputs.map { $0.portType.rawValue + " · " + $0.portName },
                "entrees": av.currentRoute.inputs.map { $0.portType.rawValue + " · " + $0.portName }
            ])
        }
    }

    // [MODULE DJ] session de départ du DJ ; la page la change ensuite : « playback » au repos, « play-and-record » quand l'entrée vinyle sert
    // rec = false : lecture seule, micro fermé (iOS 15 : la page ne sait pas remettre « playback » ; le vinyle rouvrira l'entrée)
    @objc func djSession(_ call: CAPPluginCall) {
        let rec = call.getBool("rec") ?? true
        DispatchQueue.main.async {
            let av = AVAudioSession.sharedInstance()
            if rec { try? av.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .mixWithOthers]) }
            else { try? av.setCategory(.playback, mode: .default, options: [.mixWithOthers]) }
            try? av.setActive(true)
            self.scheduleRoute()
            call.resolve()
        }
    }

    // on n'agit qu'à l'arrivée ou au départ d'un appareil ; un changement de catégorie (provoqué par la page ou par nous)
    // ne re-annonce pas « usb » : l'état renvoyé dépendait de la route que notre override venait de changer (boucle).
    // Le chemin vinyle garde sa réévaluation de route (scheduleRoute), et le tampon est redemandé tôt puis re-vérifié.
    @objc private func audioRouteChanged(_ n: Notification) {
        let raw = (n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt) ?? 0
        let reason = AVAudioSession.RouteChangeReason(rawValue: raw) ?? .unknown
        if reason == .newDeviceAvailable || reason == .oldDeviceUnavailable {
            spkFail = false
            DispatchQueue.main.async { self.notifyListeners("usb", data: ["on": self.usbPresent()]) }
            scheduleRoute()
        } else if reason == .categoryChange {
            scheduleRoute()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.applyBuffer() }   // [TAMPON]
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8)  { self.applyBuffer() }
    }

    // regroupé et appliqué un peu après : WebKit règle d'abord sa propre session (ouverture de l'entrée), on passe derrière lui
    private func scheduleRoute() {
        DispatchQueue.main.async {
            if self.routePending { return }
            self.routePending = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.routePending = false; self.applyRoute() }
        }
    }

    // sortie de la platine : iOS l'annonce en « USB », ou en « casque » / « sortie ligne » quand la carte son de la platine
    // se déclare ainsi. On ne retient QUE le port dont le nom correspond à celui de l'entrée USB : un casque filaire
    // de l'utilisateur n'est pas la platine (sinon on forçait le haut-parleur pendant qu'il écoute son casque).
    private func deckOut() -> Bool {
        let av = AVAudioSession.sharedInstance()
        guard let usbIn = av.availableInputs?.first(where: { $0.portType == .usbAudio }) else { return false }
        return av.currentRoute.outputs.contains { o in
            if o.portType == .usbAudio { return true }
            return (o.portType == .headphones || o.portType == .lineOut) && o.portName == usbIn.portName
        }
    }

    private func usbPresent() -> Bool {
        let av = AVAudioSession.sharedInstance()
        // [BOUCLE] ne plus lire currentRoute.outputs : l'override de la sortie modifie cette route, ce qui faisait
        // repartir l'événement « usb » (bascule play-and-record ↔ playback en boucle avec un DAC de sortie seule)
        return av.currentRoute.inputs.contains { $0.portType == .usbAudio }
            || (av.availableInputs?.contains { $0.portType == .usbAudio } ?? false)
    }

    // platine USB branchée : iOS envoie aussi le son vers elle (elle a une sortie), d'où le son coupé. En « play-and-record »
    // (la page y passe dès qu'un appareil USB est là), on ramène la sortie sur le haut-parleur :
    //  • platine non lue : haut-parleur forcé, SAUF si iOS engage le micro intégré (traitement « voix » sur la sortie : on revient) ;
    //  • platine lue (vinyle) : iOS ne sait pas « entrée platine + haut-parleur » (le haut-parleur entraîne le micro de l'iPad) :
    //    on ne force rien, l'écoute se fait par la sortie casque de la platine.
    private func applyRoute() {
        let av = AVAudioSession.sharedInstance()
        guard av.category == .playAndRecord else { return }
        let usbIn = av.availableInputs?.first(where: { $0.portType == .usbAudio })
        let usbOut = deckOut()
        if tcWanted || micExterne {
            // vinyle lu (ou prise FREDONNE au micro externe) : iOS lie le haut-parleur au micro de l'iPad (forcer le haut-parleur
            // = son pris au micro de l'iPad). L'entrée reste sur l'appareil externe, la sortie suit iOS (sa prise casque).
            let ext = usbIn ?? (micExterne ? av.availableInputs?.first(where: { $0.portType == .bluetoothHFP || $0.portType == .headsetMic }) : nil)
            if let p = ext, av.preferredInput?.uid != p.uid { try? av.setPreferredInput(p) }
            try? av.overrideOutputAudioPort(.none)
        } else if usbOut {
            // [VOIX] forcer le haut-parleur peut engager le micro intégré (entrée + sortie « voix » → AGC/écho sur la sortie,
            // son pompé/craqué). On ne force que si l'entrée n'est pas le micro intégré, et on revient sinon.
            try? av.overrideOutputAudioPort(.speaker)
            if av.currentRoute.inputs.contains(where: { $0.portType == .builtInMic }) {
                try? av.overrideOutputAudioPort(.none)
            }
        } else if !usbPresent() {
            try? av.overrideOutputAudioPort(.none)
        }
    }

    private func checkRoute() {
        let av = AVAudioSession.sharedInstance()
        guard tcWanted, !spkFail else { return }
        if !av.currentRoute.inputs.contains(where: { $0.portType == .usbAudio }) {
            spkFail = true
            try? av.overrideOutputAudioPort(.none)
            if let p = av.availableInputs?.first(where: { $0.portType == .usbAudio }) { try? av.setPreferredInput(p) }
        }
    }

    @objc func usbState(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["on": self.usbPresent(), "speakerRefused": self.spkFail]) }
    }

    // route audio du moment, pour la fenêtre ENTRÉE (diagnostic platine USB)
    @objc func audioRoute(_ call: CAPPluginCall) {
        let av = AVAudioSession.sharedInstance()
        func ports(_ list: [AVAudioSessionPortDescription]) -> [[String: String]] {
            return list.map { p in ["type": p.portType.rawValue, "name": p.portName] }
        }
        call.resolve([
            "category": av.category.rawValue,
            "inputs": ports(av.currentRoute.inputs),
            "outputs": ports(av.currentRoute.outputs),
            "available": ports(av.availableInputs ?? []),
            "speakerRefused": spkFail
        ])
    }

    private func ensure() -> ABLLinkRef {
        if let l = link { return l }
        let l = ABLLinkNew(120)!
        link = l
        return l
    }

    // heure « maintenant » au sens de Link (horloge machine) ; la page ajoute sa propre latence
    private func now() -> UInt64 { return mach_absolute_time() }

    @objc func linkEnable(_ call: CAPPluginCall) {
        let l = ensure()
        quantum = call.getDouble("quantum") ?? quantum
        ABLLinkSetActive(l, call.getBool("on") ?? true)
        call.resolve(["enabled": ABLLinkIsEnabled(l), "connected": ABLLinkIsConnected(l)])
    }

    @objc func linkState(_ call: CAPPluginCall) {
        guard let l = link else { call.resolve(["active": false]); return }
        let st = ABLLinkCaptureAppSessionState(l)
        // lecture seule, mais la capture doit être rendue : sans cela, chaque appel (30 fois par seconde) fuit une session
        defer { ABLLinkCommitAppSessionState(l, st) }
        let t = now()
        var info = mach_timebase_info_data_t()
        mach_timebase_info(&info)
        let hostMs = Double(t) * Double(info.numer) / Double(info.denom) / 1_000_000.0
        call.resolve([
            "active": true,
            "enabled": ABLLinkIsEnabled(l),
            "connected": ABLLinkIsConnected(l),
            "peers": ABLLinkNumPeers(l),
            "tempo": ABLLinkGetTempo(st),
            "beat": ABLLinkBeatAtTime(st, t, quantum),
            "phase": ABLLinkPhaseAtTime(st, t, quantum),
            "playing": ABLLinkIsPlaying(st),
            "startStop": ABLLinkIsStartStopSyncEnabled(l),
            "quantum": quantum,
            "hostMs": hostMs
        ])
    }

    @objc func linkSetTempo(_ call: CAPPluginCall) {
        let l = ensure()
        let st = ABLLinkCaptureAppSessionState(l)
        ABLLinkSetTempo(st, call.getDouble("bpm") ?? 120, now())
        ABLLinkCommitAppSessionState(l, st)
        call.resolve()
    }

    @objc func linkSetPlaying(_ call: CAPPluginCall) {
        let l = ensure()
        let st = ABLLinkCaptureAppSessionState(l)
        ABLLinkSetIsPlaying(st, call.getBool("playing") ?? false, now())
        ABLLinkCommitAppSessionState(l, st)
        call.resolve()
    }

    // réglages Link d'Ableton (activer Link, synchro lecture / arrêt) : LinkKit demande que l'utilisateur l'active ici
    @objc func linkSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let l = self.ensure()
            guard let vc = ABLLinkSettingsViewController.instance(l), let host = self.bridge?.viewController else {
                call.reject("Réglages Link indisponibles"); return
            }
            let nav = UINavigationController(rootViewController: vc)
            vc.navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(self.closeSettings))
            nav.modalPresentationStyle = .formSheet
            host.present(nav, animated: true)
            call.resolve()
        }
    }

    @objc private func closeSettings() {
        DispatchQueue.main.async { self.bridge?.viewController?.dismiss(animated: true) }
    }

    @objc func midiNetwork(_ call: CAPPluginCall) {
        let s = MIDINetworkSession.default()
        if let on = call.getBool("on") { s.isEnabled = on }
        call.resolve(["enabled": s.isEnabled, "name": s.networkName, "connections": s.connections().count])
    }

    // ============ [MIXFADER] position du fader par le SDK Bluetooth LE (pas le MIDI) ============
    @objc func mixfaderStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.mfx?.stop()
            let b = TBMixfader()
            b.onFader = { [weak self] v in DispatchQueue.main.async { self?.notifyListeners("mixfader", data: ["value": Double(v)]) } }
            b.onState = { [weak self] s in DispatchQueue.main.async { self?.notifyListeners("mixfaderState", data: ["state": s]) } }
            self.mfx = b
            b.start()
            call.resolve()
        }
    }

    @objc func mixfaderStop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.mfx?.stop(); self.mfx = nil; call.resolve() }
    }

    // ============ [MANETTES] ESSAI : CE QUE GAMECONTROLLER VOIT DES MANETTES ============
    // Diagnostic seulement (RÉGLAGES › ESSAI MANETTES). La page lit l'état une vingtaine de fois par seconde : aucun
    // gestionnaire n'est posé sur les manettes, donc rien ne gêne ceux de WebKit (API Gamepad de la page).
    private func manInfo(_ c: GCController) -> [String: Any] {
        var d: [String: Any] = [:]
        d["nom"] = c.vendorName ?? "?"
        d["categorie"] = c.productCategory
        d["profil"] = c.extendedGamepad != nil ? "etendu" : (c.microGamepad != nil ? "micro" : "autre")
        d["elements"] = c.physicalInputProfile.allElements.count
        d["mouvement"] = c.motion != nil
        if let m = c.motion {
            d["gravite"] = m.hasGravityAndUserAcceleration
            d["rotation"] = m.hasRotationRate
            d["attitude"] = m.hasAttitude
            d["activationManuelle"] = m.sensorsRequireManualActivation
        }
        return d
    }

    @objc func manettes(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["liste": GCController.controllers().map { self.manInfo($0) }])
        }
    }

    // état du moment : boutons appuyés, axes hors du repos, mesures du mouvement (capteurs allumés si « mouvement » est vrai)
    @objc func manettesEtat(_ call: CAPPluginCall) {
        let avecMouvement = call.getBool("mouvement") ?? false
        DispatchQueue.main.async {
            var liste: [[String: Any]] = []
            for c in GCController.controllers() {
                var d = self.manInfo(c)
                let p = c.physicalInputProfile
                var appuyes: [String] = []
                for (nom, b) in p.buttons where b.isPressed { appuyes.append(nom) }
                d["appuyes"] = appuyes.sorted()
                var axes: [String: Any] = [:]
                for (nom, a) in p.axes where abs(a.value) > 0.05 { axes[nom] = Double(a.value) }
                d["axes"] = axes
                if let m = c.motion {
                    if avecMouvement && m.sensorsRequireManualActivation && !m.sensorsActive {
                        m.sensorsActive = true
                        self.manCapteurs.insert(ObjectIdentifier(c))
                    }
                    var mes: [String: Any] = [:]
                    if m.hasGravityAndUserAcceleration {
                        mes["gravite"] = [m.gravity.x, m.gravity.y, m.gravity.z]
                        mes["acceleration"] = [m.userAcceleration.x, m.userAcceleration.y, m.userAcceleration.z]
                    } else {
                        mes["acceleration"] = [m.acceleration.x, m.acceleration.y, m.acceleration.z]
                    }
                    if m.hasRotationRate { mes["rotation"] = [m.rotationRate.x, m.rotationRate.y, m.rotationRate.z] }
                    d["mesure"] = mes
                }
                liste.append(d)
            }
            call.resolve(["liste": liste])
        }
    }

    @objc func manettesArreter(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            for c in GCController.controllers() where self.manCapteurs.contains(ObjectIdentifier(c)) {
                c.motion?.sensorsActive = false
            }
            self.manCapteurs.removeAll()
            call.resolve()
        }
    }

    // ============ [VINYLE] TIMECODE LU EN NATIF ============
    // WebKit (getUserMedia) n'est pas fiable pour un timecode sur iOS : traitement de la voix, mono, micro de l'iPad gardé.
    // Ici l'entrée USB est ouverte directement (AVAudioEngine, mode « measurement » : sans traitement), en stéréo, décodée
    // dans le fil audio ; la page reçoit la vitesse 100 fois par seconde (événement « tc »), ou « tcerr » si l'entrée tombe.
    @objc func tcStart(_ call: CAPPluginCall) {
        tcDec.f0 = call.getDouble("f0") ?? tcDec.f0
        tcDec.dir = call.getDouble("dir") ?? tcDec.dir
        DispatchQueue.main.async {
            self.tcWanted = true
            do { call.resolve(try self.tcOpen()) } catch {
                self.tcWanted = false
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func tcStop(_ call: CAPPluginCall) {
        // [ROUTE] la fin du vinyle doit réévaluer la sortie (sinon elle restait sur la platine jusqu'au prochain événement)
        DispatchQueue.main.async { self.tcWanted = false; self.tcClose(); self.scheduleRoute(); call.resolve() }
    }

    @objc func tcSet(_ call: CAPPluginCall) {
        if let f = call.getDouble("f0") { tcDec.f0 = f }
        if let d = call.getDouble("dir") { tcDec.dir = d }
        call.resolve()
    }

    private func tcClose() {
        tcTimer?.cancel(); tcTimer = nil
        if let e = tcEngine { e.stop() }
        tcEngine = nil
        applyBuffer()   // [TAMPON] le vinyle avait demandé 5 ms : on rend le tampon voulu par la page
    }

    private func tcOpen() throws -> [String: Any] {
        tcClose()
        tcLastStart = Date()
        let av = AVAudioSession.sharedInstance()
        // la page (WebKit) est déjà passée en « play-and-record » : on n'y touche que s'il le faut (chaque changement relance WebKit).
        // Le timecode exige « measurement » (sans traitement de voix) : si WebKit a posé play-and-record en mode « default », on repasse.
        if av.category != .playAndRecord || av.mode != .measurement {
            try av.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetoothA2DP, .mixWithOthers])
        }
        try? av.setPreferredSampleRate(48000)
        try? av.setPreferredIOBufferDuration(0.005)
        try av.setActive(true)
        guard let usb = av.availableInputs?.first(where: { $0.portType == .usbAudio }) else {
            throw NSError(domain: "TAMBOUR", code: 1, userInfo: [NSLocalizedDescriptionKey: "PLATINE USB NON TROUVÉE"])
        }
        try? av.overrideOutputAudioPort(.none)   // haut-parleur forcé = micro de l'iPad en entrée : on le lâche d'abord
        try av.setPreferredInput(usb)
        try? av.setPreferredInputNumberOfChannels(min(2, av.maximumInputNumberOfChannels))
        let eng = AVAudioEngine()
        let input = eng.inputNode
        let fmt = input.outputFormat(forBus: 0)
        guard fmt.sampleRate > 0, fmt.channelCount > 0 else {
            throw NSError(domain: "TAMBOUR", code: 2, userInfo: [NSLocalizedDescriptionKey: "ENTRÉE USB SANS FORMAT"])
        }
        let dec = tcDec
        dec.sr = fmt.sampleRate
        dec.reset()
        // fil audio : rien d'autre que du calcul (pas d'allocation, pas de verrou)
        let sink = AVAudioSinkNode { _, frames, abl -> OSStatus in
            let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: abl))
            guard list.count > 0, let p0 = list[0].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
            let n = Int(frames)
            if list.count > 1, let p1 = list[1].mData?.assumingMemoryBound(to: Float.self) {
                dec.process(UnsafePointer(p0), UnsafePointer(p1), n, 1)
            } else if list[0].mNumberChannels >= 2 {
                let st = Int(list[0].mNumberChannels)
                dec.process(UnsafePointer(p0), UnsafePointer(p0 + 1), n, st)
            } else {
                dec.process(UnsafePointer(p0), UnsafePointer(p0), n, 1)
            }
            return noErr
        }
        eng.attach(sink)
        eng.connect(input, to: sink, format: fmt)
        try eng.start()
        tcEngine = eng
        scheduleRoute()   // sortie ramenée sur le haut-parleur si iOS le permet (voir applyRoute)
        let t = DispatchSource.makeTimerSource(queue: DispatchQueue.main)
        t.schedule(deadline: .now() + .milliseconds(10), repeating: .milliseconds(10))
        t.setEventHandler { [weak self] in
            self?.notifyListeners("tc", data: ["v": dec.v, "q": dec.q, "hz": dec.hz, "lev": dec.lev])
        }
        t.resume()
        tcTimer = t
        return ["input": usb.portName, "channels": Int(fmt.channelCount), "sr": fmt.sampleRate]
    }

    // la page change la session (WebKit), la platine est débranchée ou rebranchée : le moteur s'arrête ; on le relance
    @objc private func tcConfigChanged(_ n: Notification) {
        guard let e = n.object as? AVAudioEngine, e === tcEngine else { return }
        // relance reportée (au moins 0,6 s après le démarrage précédent) plutôt qu'abandonnée : pas de boucle, pas de coupure définitive
        let wait = max(0.25, 0.6 - Date().timeIntervalSince(tcLastStart))
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
            guard self.tcWanted, self.tcEngine === e else { return }
            do { _ = try self.tcOpen() } catch {
                self.tcWanted = false
                self.tcClose()
                self.notifyListeners("tcerr", data: ["err": error.localizedDescription])
            }
        }
    }
}

// décodeur du timecode, même méthode que le worklet tb-deck (www/moteur/synthe-worklet.js) :
// stéréo en quadrature (avant, arrière) ; sinon mono, vitesse par la période de la porteuse. Valeurs lues par la minuterie.
final class TCDecoder {
    var sr: Double = 48000, f0: Double = 1000, dir: Double = 1
    var v: Double = 0, hz: Double = 0, lev: Double = 0, q: Int = 0
    private var ph = 0.0, hl = 0.0, hr = 0.0, el = 1e-6, er = 1e-6, xc = 0.0, qs = 0.5, ref = 1e-6, tc = 0.0, fh = 0.0
    private var ix = 0.0, zs = 0.0, zt = 0.0, zp = 0.0, arm = false, mv = 0.0, hold = 2048

    func reset() {
        ph = 0; hl = 0; hr = 0; el = 1e-6; er = 1e-6; xc = 0; qs = 0.5; ref = 1e-6; tc = 0; fh = 0
        ix = 0; zs = 0; zt = 0; zp = 0; arm = false; mv = 0; hold = Int(sr * 0.04)
        v = 0; hz = 0; lev = 0; q = 0
    }

    func process(_ pl: UnsafePointer<Float>, _ pr: UnsafePointer<Float>, _ n: Int, _ st: Int) {
        let SR = sr, f0 = self.f0
        let kt = 1 - exp(-1 / (SR * 0.003)), kh = 1 - exp(-2 * Double.pi * 40 / SR)
        let ke = 1 - exp(-1 / (SR * 0.01)), kr = 1 - exp(-1 / (SR * 4)), w = 2 * Double.pi * f0 / SR
        var qq = 0
        for j in 0..<n {
            var l = Double(pl[j * st]), r = Double(pr[j * st])
            hl += kh * (l - hl); hr += kh * (r - hr); l -= hl; r -= hr
            el += ke * (l * l - el); er += ke * (r * r - er); xc += ke * (l * r - xc)
            let e = el + er
            ref = max(e, ref + (e - ref) * kr)
            let p = atan2(l / (el + 1e-12).squareRoot(), r / (er + 1e-12).squareRoot())
            var d = p - ph
            if d > Double.pi { d -= 2 * Double.pi } else if d < -Double.pi { d += 2 * Double.pi }
            ph = p
            let cr = abs(xc) / (el * er + 1e-24).squareRoot(), bl = min(el, er) / (max(el, er) + 1e-24)
            qs += ke * ((cr < 0.5 && bl > 0.1 ? 1 : 0) - qs)
            let stereo = qs > 0.5
            let x = el >= er ? l : r, a = 0.25 * max(el, er).squareRoot()
            ix += 1
            if x < -a { arm = true }
            if arm && zs <= 0 && x > 0 {
                let t = ix - 1 + zs / (zs - x), per = t - zt
                zt = t; arm = false
                if per > 1.5 {
                    let ok = zp > 0 && abs(per - zp) < 0.2 * zp, f = SR / per
                    zp = per
                    if ok { mv = (f < 3 * f0 && f > 0.05 * f0) ? f / f0 : 0 }
                }
            }
            if ix - zt > SR / (0.05 * f0) { mv = 0; zp = 0 }
            zs = x
            if hold > 0 { hold -= 1 }
            let on = hold == 0 && e > ref * 3e-4 && e > 2e-6
            let vv = stereo ? d / w * dir : mv, ff = stereo ? d * SR / (2 * Double.pi) : mv * f0
            tc += kt * ((on ? vv : 0) - tc)
            fh += ke * ((on ? ff : 0) - fh)
            qq = on ? (stereo ? 2 : (mv != 0 ? 1 : 0)) : 0
        }
        v = tc; hz = fh; lev = el + er; q = qq
    }
}
