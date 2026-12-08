// On attend que le DOM soit prêt
document.addEventListener('DOMContentLoaded', async () => {
    const statusEl = document.getElementById('status');
    const valueDisplay = document.getElementById('valueDisplay');
    const faderThumb = document.getElementById('faderThumb');
    const logEl = document.getElementById('log');

    function log(msg) {
        console.log(msg);
        const p = document.createElement('div');
        p.textContent = msg;
        logEl.appendChild(p);
        logEl.scrollTop = logEl.scrollHeight;
    }

    // 1. Demander l'accès MIDI
    if (!navigator.requestMIDIAccess) {
        statusEl.textContent = "Erreur : Web MIDI non supporté par ce navigateur.";
        return;
    }

    try {
        const midiAccess = await navigator.requestMIDIAccess();
        statusEl.textContent = "MIDI Activé ! En attente du Mixfader...";
        log("Accès MIDI accordé.");

        // 2. Chercher les entrées MIDI
        function setupInputs() {
            for (const input of midiAccess.inputs.values()) {
                log(`Périphérique trouvé : ${input.name}`);
                input.onmidimessage = onMIDIMessage;
            }
        }

        // 3. Traiter les messages
        function onMIDIMessage(message) {
            const [status, data1, data2] = message.data;

            // On ne traite que les Control Change (0xB0 = 176)
            // Le Mixfader envoie des CC
            if ((status & 0xF0) === 0xB0) {
                // On affiche le CC et sa valeur
                const ccNumber = data1;
                const ccValue = data2;
                
                // Mise à jour de l'interface visuelle
                const percent = (ccValue / 127) * 100;
                faderThumb.style.left = percent + '%';
                valueDisplay.textContent = `${ccValue} (CC ${ccNumber})`;
                
                // On log un peu moins souvent pour ne pas spammer
                if (ccValue % 10 === 0 || ccValue === 0 || ccValue === 127) {
                    log(`CC ${ccNumber} : ${ccValue}`);
                }
            }
            
            // On traite aussi les Note On/Off (au cas où)
            if ((status & 0xF0) === 0x90) {
                log(`Note On : ${data1} (Vel: ${data2})`);
            }
        }

        // 4. Mettre à jour si on branche/débranche
        midiAccess.onstatechange = (e) => {
            log(`Changement d'état MIDI : ${e.port.name} - ${e.port.state}`);
            setupInputs();
        };

        // 5. Premier lancement
        setupInputs();

        // 6. Si aucune entrée n'est trouvée au début, on attend un peu
        setTimeout(() => {
            if (midiAccess.inputs.size === 0) {
                statusEl.textContent = "Aucun périphérique MIDI trouvé. Connecte le Mixfader et appuie sur une touche.";
            } else {
                statusEl.textContent = "Prêt ! Bouge le Mixfader.";
            }
        }, 1000);

    } catch (err) {
        statusEl.textContent = "Erreur d'accès MIDI : " + err.message;
        log(err.message);
    }
});