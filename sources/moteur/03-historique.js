/* TAMBOUR·5 — moteur · Historique : annuler / rétablir.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ HISTORIQUE ============================ */
const H={u:[],r:[],cur:null};
const hsnap=()=>JSON.stringify({kit:S.kit,pat:S.pat});
function commit(){const s=hsnap();if(H.cur==null){H.cur=s;return;}if(s===H.cur)return;H.u.push(H.cur);if(H.u.length>80)H.u.shift();H.r=[];H.cur=s;}
function act(fn){commit();const r=fn();commit();return r;}
function restore(str){const o=JSON.parse(str);S.kit=fixKit(o.kit);S.pat=o.pat;H.cur=str;pushAllParams();applyParams();}
function undo(){commit();if(!H.u.length)return false;H.r.push(H.cur);restore(H.u.pop());return true;}
function redo(){commit();if(!H.r.length)return false;H.u.push(H.cur);restore(H.r.pop());return true;}
