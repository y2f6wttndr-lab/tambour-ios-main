/* TAMBOUR·5 — MODULES SONORES : on ajoute un moteur de son au moteur TAMBOUR·5 sans rien réécrire.
 *
 * Chaque module est un fichier (moteur/modules/module-*.js, appelé dans index.html) qui appelle TB_MODULE({...}). Le moteur et l'interface le trouvent tout seuls :
 *   id        identifiant rangé dans le son de la piste (kv.type)
 *   n, court  nom affiché (choix du moteur) et nom court de la piste (synthés)
 *   pistes    'synthe' (pistes 5–8), 'batterie' (pistes 1–4) ou 'toutes'
 *   root      note de base · mix : niveau, envoi, drive par défaut · defaults() : réglages par défaut (complètent les réglages communs)
 *   labels    les 8 réglages de la page PRINCIPAL (ou fonction (kv) → [[4], [4]])
 *   ui(H)     description des réglages pour l'écran et le MIDI (H = outils de params.js : lin, log, int, en, pct, hz, sec, st…)
 *   pages(P)  pages de l'écran d'édition (P = pages communes : FILT, MOD, VOICE, MIX)
 *   alias     cibles des molettes générales des tranches ({ cut: 'acut' } : la molette FILTRE règle le cutoff du module)
 *   macros    les 4 macros par défaut · styles, random(kv, style, largeur, R) : tirage au hasard · presets : { nom: réglages }
 *   Le son :  dsp(E)  — fonction exécutée DANS LE WORKLET (texte autonome, sans variable extérieure), renvoie { init, noteOn, noteOff, ctrl?, tick }
 *                       comme les moteurs VOIX, FM… : tick(voix, piste, fréquence) rend un échantillon mono, avant le filtre et l'enveloppe communs.
 *             player  — lecture dans le fil principal (échantillons) : { hit, msg, preview, allOff } (voir module-echantillons.js).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const TB_MODULES = {};
function TB_MODULE(m) { TB_MODULES[m.id] = m; return m; }
if (typeof self !== 'undefined') { self.TB_MODULES = TB_MODULES; self.TB_MODULE = TB_MODULE; }
// texte des moteurs de son des modules, pour le worklet : { id: fonction }
function TB_MODULES_DSP() {
  return '{' + Object.keys(TB_MODULES).filter((k) => typeof TB_MODULES[k].dsp === 'function').map((k) => JSON.stringify(k) + ':(' + TB_MODULES[k].dsp.toString() + ')').join(',') + '}';
}
