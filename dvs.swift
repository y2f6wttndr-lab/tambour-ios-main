import Foundation
import Capacitor
import AVFoundation

@objc(DVSPlugin)
public class DVSPlugin: CAPPlugin {
    private var audioEngine = AVAudioEngine()
    
    @objc func startListening(_ call: CAPPluginCall) {
        let inputNode = audioEngine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        
        // On installe un "tap" sur l'entrée audio (ta platine via le hub USB)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { (buffer, time) in
            // 1. Analyser le buffer (signal sinusoïdal timecode)
            // 2. Calculer la vitesse et la position (FFT avec Accelerate)
            // 3. Envoyer la valeur à ton interface JS
            self.notifyListeners("dvsUpdate", data: [
                "position": 12.34, // Exemple
                "speed": 1.0       // Exemple
            ])
        }
        
        do {
            try audioEngine.start()
            call.resolve()
        } catch {
            call.reject("Erreur de démarrage audio: \(error)")
        }
    }
}