/* TAMBOUR·5 — moteur · Mastering intelligent : préréglages et macros.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ MASTERING INTELLIGENT ============================ */
// préréglages de mixage : cibles d'équilibre (dB par bande, relatives aux médiums), 4 macros propres à chaque préréglage → réglages du DSP tb-mst
const MPRE=[
 {n:'ÉQUILIBRÉ',m:['INTENSITÉ','CHALEUR','AIR','SONIE'],f:(a,b,c,d)=>({tB:[1,-1,0,-5],auto:.25+.55*a,rng:3+4*a,st:[0,(b-.5)*3,0,(c-.5)*6],thr:-10-12*a,ra:1.5+1.5*a,at:.02,rl:.2,kn:6,cmix:.55+.3*a,schp:90,drv:.05+.45*b,smix:.6,wid:1+.3*(c-.5),mono:120,monoA:.8,lu:-16+9*d,ceil:-1,lrl:.08})},
 {n:'PUNCH',m:['PUNCH','GRAVE','CLAQUE','SONIE'],f:(a,b,c,d)=>({tB:[2,-1.5,.5,-6],auto:.45,rng:5,st:[(b-.5)*8,0,(c-.5)*6,(c-.5)*2],thr:-14-8*a,ra:2+2.5*a,at:.03+.02*a,rl:.12,kn:4,cmix:.5+.35*a,schp:110,drv:.15+.2*a,smix:.5,wid:1.05,mono:130,monoA:.9,lu:-16+9*d,ceil:-1,lrl:.06})},
 {n:'CLUB',m:['SUB','PRESSION','LARGEUR','BRILLANCE'],f:(a,b,c,d)=>({tB:[3,-2,0,-4],auto:.5,rng:5,st:[(a-.5)*8,-1,0,(d-.5)*6],thr:-14-10*b,ra:2.5+2.5*b,at:.01,rl:.08,kn:4,cmix:.7+.25*b,schp:120,drv:.1+.3*d,smix:.5,wid:1+.6*c,mono:90+110*a,monoA:1,lu:-12+5*b,ceil:-.8,lrl:.05})},
 {n:'LO-FI CHAUD',m:['CHALEUR','USURE','POMPE','SONIE'],f:(a,b,c,d)=>({tB:[1,1.5,0,-10],auto:.4,rng:6,st:[0,1.5*b,0,-10*b],thr:-16-8*c,ra:2.5+5*c,at:.005,rl:.2+.4*c,kn:6,cmix:.45+.45*c,schp:60,drv:.3+.6*a,smix:.6+.3*a,wid:1-.5*b,mono:150,monoA:.6+.4*b,lu:-18+9*d,ceil:-1.2,lrl:.12})},
 {n:'AMBIENT',m:['ESPACE','DOUCEUR','PROFONDEUR','DYNAMIQUE'],f:(a,b,c,d)=>({tB:[0,-1,-.5,-4],auto:.35,rng:4,st:[(c-.5)*6,(c-.5)*3,-3*b,-4*b],thr:-24+8*d,ra:1.2+1.8*(1-d),at:.04,rl:.35,kn:10,cmix:.3+.5*(1-d),schp:80,drv:.05,smix:.3,wid:1+.8*a,mono:80,monoA:.5,lu:-16-4*d,ceil:-1,lrl:.15})},
 {n:'RADIO',m:['FORCE','CLARTÉ','GRAVE','LIMITE'],f:(a,b,c,d)=>({tB:[1,-2,1,-4],auto:.55,rng:5,st:[(c-.5)*6,-2*b,(b-.5)*6,(b-.5)*3],thr:-16-8*a,ra:3+3*a,at:.008,rl:.1,kn:4,cmix:.8+.15*a,schp:100,drv:.2+.3*a,smix:.6,wid:1.1,mono:140,monoA:.9,lu:-11+4*d,ceil:-1,lrl:.05})}];
const MSTR={st:null};
function mstrParams(){const M=Object.assign(mstrDef(),S.kit.mstr||{}),P=MPRE[M.pre|0]||MPRE[0],o=P.f(clamp(M.m0),clamp(M.m1),clamp(M.m2),clamp(M.m3));o.on=M.on?1:0;o.ag=1;return o;}
let mstSig='';
function postMst(){if(!G||!G.mst)return;const o=mstrParams(),s=JSON.stringify(o);if(!O&&s===mstSig&&G===LIVE)return;if(G===LIVE)mstSig=s;G.mst.port.postMessage({y:'P',p:o});}
