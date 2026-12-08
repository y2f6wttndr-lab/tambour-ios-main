/* TAMBOUR·5 — moteur · Mode 4 PISTES (pour les iPad les plus faibles) : seules les pistes choisies tournent.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * S.act = 8 booléens (null = toutes). Une piste inactive ne joue rien (comme en sourdine, son motif avance quand même) et ses
 * processeurs audio dorment (synthé et insert de piste) : ils ne calculent plus rien. Chaque piste active garde son moteur au choix
 * (batterie, synthé, échantillons…) : RÉGLAGES › AUDIO › PISTES ACTIVES.
 */
/* ============================ [4 PISTES] ============================ */
const actOK=i=>!S.act||!!S.act[i];
function actApply(){if(!LIVE)return;for(let i=0;i<NV;i++){const on=actOK(i);if(nodes[i])nodes[i].port.postMessage({y:'sleep',v:!on});const V=LIVE.V[i];if(V&&V.ins)V.ins.port.postMessage({y:'sleep',v:!on});}}
function actSet(a){S.act=Array.isArray(a)&&a.length===NV&&!a.every(Boolean)?a.map(x=>x?1:0):null;actApply();save();emit({type:'act'});}
