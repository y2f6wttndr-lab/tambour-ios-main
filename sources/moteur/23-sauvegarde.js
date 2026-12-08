/* TAMBOUR·5 — moteur · Sauvegarde : JSON, localStorage.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ SAUVEGARDE ============================ */
const KEY='tambour5.v1';
function toJSON(){bankFix();return JSON.stringify({format:'tambour5',version:1,bpm:S.bpm,quant:S.quant,kit:S.kit,pat:S.pat,midi:S.midi,bank:S.bank,slot:S.slot,bankNew:S.bankNew|0,bankKit:S.bankKit===0?0:1,launch:S.launch==null?2:S.launch,djfx:S.djfx||null,lay:S.lay||null,act:S.act||null});}
function load(str){const j=typeof str=='string'?JSON.parse(str):str;if(!j||!j.kit||!j.pat)throw new Error('Fichier invalide');S.bpm=j.bpm||120;S.quant=j.quant||0;S.kit=fixKit(j.kit);S.pat=j.pat;S.bank=j.bank||null;S.slot=j.slot==null?-1:j.slot;S.bankNew=j.bankNew|0;S.bankKit=j.bankKit===0?0:1;S.launch=j.launch==null?2:j.launch|0;S.lay=Array.isArray(j.lay)?j.lay:null;S.act=Array.isArray(j.act)?j.act:null;if(LIVE)actApply();if(Array.isArray(j.djfx)&&j.djfx.length===16){S.djfx=j.djfx;DJFX.slot=j.djfx.slice();}bankFix();pend=-1;if(j.midi)S.midi=Object.assign(S.midi,j.midi);pushAllParams();applyParams();commit();}
function save(){try{localStorage.setItem(KEY,toJSON());return true;}catch(e){return false;}}
function restoreLocal(){try{const s=localStorage.getItem(KEY);if(s){load(s);return true;}}catch(e){}return false;}
