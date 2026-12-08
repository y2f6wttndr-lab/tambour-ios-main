/* TAMBOUR·5 — moteur · Effets DJ modulaires STRAWBERRY / VANILLA.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * Deux blocs de 8 cases (0–7 STRAWBERRY, 8–15 VANILLA). Chaque case reçoit un des 16 effets de jeu (PFXN), chacun au plus une fois ;
 * une case vide = -1. Seuls les effets allumés calculent. Le son vient des platines dont le bouton FX est allumé (djFx).
 * Allumer / éteindre garde l'intensité ; la barre règle l'intensité (l'interface éteint au lâcher, sauf HOLD).
 */
/* ============================ [DJ] EFFETS STRAWBERRY / VANILLA ============================ */
const DJFX={slot:[0,4,2,3,14,13,5,10, 1,6,7,8,9,15,11,12],on:Array(16).fill(0),x:Array(16).fill(.5),hold:0};
// [EFFETS DJ] huit effets allumés au plus à la fois : le bloc est partagé, un effet n'a qu'un réglage (deux pistes sur le GATE = le même gate)
const DJFXMAX=8;
function djfxPost(e){if(e<0||!LIVE||!LIVE.djfx)return;const k=DJFX.slot.indexOf(e);LIVE.djfx.port.postMessage({y:'fx',k:e,on:k>=0&&DJFX.on[k]?1:0,x:k>=0?DJFX.x[k]:.5});}
function djfxSet(k,on,x){k=k|0;if(k<0||k>15)return;if(x!=null)DJFX.x[k]=clamp(x);
 if(on!=null){const v=on?1:0;if(v&&!DJFX.on[k]&&DJFX.on.reduce((a,b,j)=>a+(b&&DJFX.slot[j]>=0?1:0),0)>=DJFXMAX){emit({type:'djfx',k,full:1});return;}DJFX.on[k]=v;}
 djfxPost(DJFX.slot[k]);emit({type:'djfx',k});}
// place l'effet e (0–15, ou -1 pour vider) dans la case k ; s'il était déjà dans une autre case, les deux cases s'échangent
function djfxPlace(k,e){k=k|0;e=e==null?-1:e|0;if(k<0||k>15)return;const old=DJFX.slot[k],j=e>=0?DJFX.slot.indexOf(e):-1;
 if(j>=0&&j!==k){DJFX.slot[j]=old;const o=DJFX.on[j];DJFX.on[j]=DJFX.on[k];DJFX.on[k]=o;}else if(old>=0){DJFX.on[k]=0;}
 DJFX.slot[k]=e;djfxPost(old);djfxPost(e);S.djfx=DJFX.slot.slice();emit({type:'djfx',k});}
function djfxKill(){DJFX.on.fill(0);if(LIVE&&LIVE.djfx)LIVE.djfx.port.postMessage({y:'kill'});emit({type:'djfx',k:-1});}
