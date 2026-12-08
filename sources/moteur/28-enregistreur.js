/* TAMBOUR·5 — moteur · Enregistreur d'échantillons (pour les PADS) : le live (rééchantillonnage) ou l'entrée audio (vinyle THRU).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * smpRec(src, maxSec) démarre tout de suite et rend une promesse { ch:[L,R], sr } ; smpRecStop() arrête avant la fin.
 */
/* ============================ [PADS] ENREGISTREUR ============================ */
const SREC={node:null,st:0,t0:0,max:0,src:''};
function smpRec(src,maxSec){if(!LIVE||!ctx)return Promise.reject(new Error('Lancez le son d’abord'));if(SREC.st)return Promise.reject(new Error('Déjà en cours'));
 const from=src==='in'?DJ.inp:LIVE.an;if(!from)return Promise.reject(new Error('Branchez l’entrée (DJ › ENTRÉE)'));
 const c=LIVE.c,nd=new AudioWorkletNode(c,'tb-rec',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:'explicit'}),z=c.createGain();z.gain.value=0;
 from.connect(nd);nd.connect(z);z.connect(c.destination);SREC.node=nd;SREC.st=1;SREC.src=src;SREC.t0=c.currentTime;SREC.max=clamp(maxSec||8,.2,30);
 return new Promise(res=>{nd.port.onmessage=e=>{if(e.data.y!=='done')return;try{from.disconnect(nd);}catch(x){}try{nd.disconnect();z.disconnect();}catch(x){}
   SREC.node=null;SREC.st=0;emit({type:'srec',st:0});res({ch:[e.data.L,e.data.R],sr:c.sampleRate});};
  nd.port.postMessage({y:'go',t0:c.currentTime+.01,n:Math.round(SREC.max*c.sampleRate)});emit({type:'srec',st:1});});}
function smpRecStop(){if(SREC.node)SREC.node.port.postMessage({y:'end'});}
const smpRecState=()=>({st:SREC.st,src:SREC.src,sec:SREC.st&&ctx?ctx.currentTime-SREC.t0:0,max:SREC.max});
