/* TAMBOUR·5 — interface : MIXFADER (Test navigateur)
 * Écoute le Mixfader en Web MIDI et permet de l'assigner à une piste (Volume, Filtre, etc.)
 */
const MIXFADER = (() => {
  'use strict';
  
  const M = {
    active: false,
    input: null,
    ccNumber: null, // Le CC envoyé par le Mixfader
    targetTrack: 0, // Piste cible (0 = T1, 7 = T8)
    targetParam: 'level', // 'level', 'cutoff', 'mix.level'
    value: 0
  };

  // ---- 1. Activation MIDI ----
  async function enable() {
    if (!navigator.requestMIDIAccess) {
      console.warn("Web MIDI non supporté (utilise Chrome/Edge pour tester).");
      return false;
    }

    try {
      const midiAccess = await navigator.requestMIDIAccess();
      console.log("MIXFADER : Accès MIDI accordé.");
      
      // On cherche une entrée qui ressemble à un Mixfader
      for (const input of midiAccess.inputs.values()) {
        console.log("Périphérique trouvé :", input.name);
        input.onmidimessage = onMIDIMessage;
        M.input = input;
      }
      
      // Si on branche/débranche
      midiAccess.onstatechange = (e) => {
        console.log("Changement MIDI :", e.port.name, e.port.state);
        for (const input of midiAccess.inputs.values()) {
          input.onmidimessage = onMIDIMessage;
        }
      };

      M.active = true;
      return true;
    } catch (err) {
      console.error("Erreur MIDI :", err);
      return false;
    }
  }

  // ---- 2. Réception des messages ----
  function onMIDIMessage(message) {
    const [status, data1, data2] = message.data;
    
    // On ne traite que les Control Change (0xB0 = 176)
    if ((status & 0xF0) === 0xB0) {
      const cc = data1;
      const val = data2;
      
      // Si c'est le premier CC qu'on voit, on l'apprend automatiquement
      if (M.ccNumber === null) {
        M.ccNumber = cc;
        console.log("MIXFADER : CC appris =", cc);
        UI.toast("MIXFADER : CC " + cc + " appris !");
      }
      
      // Si c'est le bon CC, on applique la valeur à la piste
      if (cc === M.ccNumber) {
        M.value = val / 127; // Normalisé 0..1
        applyToEngine();
      }
    }
  }

  // ---- 3. Envoi au moteur Tambour ----
  function applyToEngine() {
    // On utilise le moteur TB
    if (typeof TB === 'undefined') return;
    
    const i = M.targetTrack;
    const kv = TB.S.kit.v[i];
    
    // Selon le paramètre choisi
    if (M.targetParam === 'level') {
      if (kv.type === 'drum') {
        TB.setParam(i, 'level', M.value);
      } else {
        TB.setParam(i, 'mix.level', M.value);
      }
    } else if (M.targetParam === 'cutoff') {
      if (kv.type === 'drum') {
        TB.setParam(i, 'cutoff', M.value);
      } else {
        TB.setParam(i, 'cut', 20 * Math.pow(1000, M.value));
      }
    }
    
    // On met à jour l'interface (le fader visuel de la tranche)
    if (typeof PISTES !== 'undefined') {
      // Force le rafraîchissement du fader de la tranche
      const strip = PISTES._strips ? PISTES._strips[i] : null;
      // Note : PISTES ne garde pas les strips en public, mais le moteur va rafraîchir
    }
  }

  // ---- 4. Configuration de la cible ----
  function setTarget(track, param) {
    M.targetTrack = Math.max(0, Math.min(7, track));
    M.targetParam = param || 'level';
    console.log("MIXFADER : cible = T" + (M.targetTrack + 1) + " · " + M.targetParam);
  }

  // ---- 5. Interface de test (à ajouter dans l'écran RÉGLAGES) ----
  function buildUI() {
    // Petit panneau de contrôle pour le Mixfader
    const el = document.createElement('div');
    el.className = 'mixfader-panel';
    el.style.cssText = 'padding: 20px; background: #222; border-radius: 8px; margin: 10px; color: #eee; font-family: monospace;';
    
    el.innerHTML = `
      <h3 style="margin-top:0; color:#FFB13D;">MIXFADER</h3>
      <div style="margin-bottom:10px;">
        <span>Statut : </span>
        <span id="mf-status" style="color:${M.active ? '#4CAF50' : '#f44336'};">${M.active ? 'Actif' : 'Inactif'}</span>
      </div>
      <button id="mf-enable" style="padding:8px 16px; background:#FFB13D; border:none; border-radius:4px; cursor:pointer; margin-bottom:10px;">
        Activer le Mixfader
      </button>
      <div style="margin-bottom:10px;">
        <label>Piste cible : </label>
        <select id="mf-track" style="padding:4px;">
          ${[0,1,2,3,4,5,6,7].map(i => `<option value="${i}">T${i+1} ${TB.NAMES[i]}</option>`).join('')}
        </select>
      </div>
      <div style="margin-bottom:10px;">
        <label>Paramètre : </label>
        <select id="mf-param" style="padding:4px;">
          <option value="level">Volume</option>
          <option value="cutoff">Filtre</option>
        </select>
      </div>
      <div style="margin-top:10px; font-size:12px; color:#888;">
        CC appris : <span id="mf-cc">${M.ccNumber !== null ? M.ccNumber : 'En attente...'}</span><br>
        Valeur : <span id="mf-value">${Math.round(M.value * 100)}%</span>
      </div>
    `;
    
    // Bouton d'activation
    el.querySelector('#mf-enable').onclick = async () => {
      const ok = await enable();
      el.querySelector('#mf-status').textContent = ok ? 'Actif' : 'Inactif';
      el.querySelector('#mf-status').style.color = ok ? '#4CAF50' : '#f44336';
    };
    
    // Choix de la piste
    el.querySelector('#mf-track').onchange = (e) => {
      M.targetTrack = parseInt(e.target.value);
    };
    
    // Choix du paramètre
    el.querySelector('#mf-param').onchange = (e) => {
      M.targetParam = e.target.value;
    };
    
    return el;
  }

  // ---- API publique ----
  return {
    enable,
    setTarget,
    buildUI,
    get state() { return M; }
  };
})();

// Si on est dans le navigateur, on tente une activation automatique
if (typeof window !== 'undefined') {
  // À mettre dans la console pour tester :
  // MIXFADER.enable()
}