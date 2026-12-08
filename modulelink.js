// module-link.js
const LINK = {
  tempo: 120,
  isConnected: false,
  enabled: false,
  
  async enable() {
    // Appelle le plugin natif
    const res = await Capacitor.Plugins.Link.enable();
    this.enabled = true;
    return res;
  },
  
  async sync() {
    // Récupère le tempo du réseau Link
    const data = await Capacitor.Plugins.Link.getTempo();
    this.tempo = data.tempo;
    
    // Met à jour le tempo de Tambour
    if (typeof TB !== 'undefined') {
      TB.setBpm(this.tempo);
    }
    return this.tempo;
  }
};

// On l'enregistre comme "module" (même s'il ne fait pas de son)
// Ça permet à ton interface de le trouver
if (typeof TB_MODULE !== 'undefined') {
  TB_MODULE({
    id: 'link',
    n: 'ABLETON LINK',
    pistes: 'aucune', // Ce n'est pas un son, donc on ne l'assigne à aucune piste
    // ... on peut ajouter des labels pour l'interface
  });
}