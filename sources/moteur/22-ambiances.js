/* TAMBOUR·5 — moteur · Ambiances (presets intelligents) : tempo, shuffle et sons de tout le kit d'un coup.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [AMBIANCES] PRESETS INTELLIGENTS ============================ */
// Une ambiance règle le tempo et le shuffle, tire les 4 batteries dans un style avec un caractère commun, et donne un son
// aux pistes 6 (FM), 7 (texture : animal ou voix) et 8 (nappe). La piste 5 garde son son, la séquence n'est pas touchée
// (GÉNÉRER s'en charge). L'arpège de la piste FM est préparé (mode, vitesse, octaves) mais reste éteint.
// Batteries, dans l'ordre des pistes : KICK, TOM (perc), SNARE, HATS — noms des styles de aleatoire.js (DRUM, CHAR, FSTY, NSTY, APRE, VPRE).
const AMB=[
 {id:'lofi',n:'Lo-fi hip hop',bpm:85,shuf:.36,char:'lofi',drums:['kick','perc','snare','hat'],fm:'epiano',tex:{type:'animal',style:'machine',preset:'CMOS BUG'},pad:'sombre',arp:{mode:2,rate:1,oct:1}},
 {id:'cyberpunk',n:'Cyberpunk / synthwave',bpm:110,shuf:0,char:'electro',drums:['kick','synth','clap','hat'],fm:'basse',tex:{type:'voix',style:'robot',preset:'ROBOT EN'},pad:'supersaw',arp:{mode:0,rate:3,oct:2}},
 {id:'organique',n:'Ambiance organique',bpm:95,shuf:.12,char:'acoustique',drums:['tom','foley','rim','snap'],fm:'drone',tex:{type:'animal',style:'oiseau',preset:'DOVE'},pad:'evolutive',arp:{mode:4,rate:3,oct:2}},
 {id:'cinematique',n:'Cinématique sombre',bpm:70,shuf:0,char:'rond',drums:['kick','foley','tom','metal'],fm:'cloche',tex:{type:'voix',style:'choeur',preset:'WORD CHOIR'},pad:'drone',arp:{mode:5,rate:1,oct:3}},
 {id:'retro8bit',n:'Rétro 8-bit',bpm:130,shuf:0,char:'sec',drums:['kick','metal','snare','hat'],fm:'orgue',tex:{type:'animal',style:'insecte',preset:'CRICKET'},pad:'cristal',arp:{mode:0,rate:5,oct:2}}];
// id d'une ambiance, ou '' / 'hasard' pour en tirer une ; renvoie l'id appliqué
function ambiance(id){const A=AMB.find(x=>x.id===id)||(!id||id==='hasard'?pick(AMB):null);if(!A)return null;
 setBpm(A.bpm);S.pat.shuf=A.shuf;
 A.drums.forEach((st,i)=>{if(S.kit.v[i].type!=='drum')setType(i,'drum');randStyle(i,st,A.char);});
 if(S.kit.v[5].type!=='fm')setType(5,'fm');randStyle(5,A.fm);
 const tt=A.tex.type;if(S.kit.v[6].type!==tt)setType(6,tt);
 const ok=tt==='animal'?presetAnimal(6,A.tex.preset):presetVoix(6,A.tex.preset);if(!ok)randStyle(6,A.tex.style);
 if(S.kit.v[7].type!=='nappe')setType(7,'nappe');randStyle(7,A.pad);
 Object.assign(arpCfg(5),A.arp);
 applyParams();emit({type:'ambiance',id:A.id});emit({type:'arp',v:5});return A.id;}
