/* TAMBOUR·5 — moteur · Réglages par défaut : sons, kit, pistes, séquence de démonstration, état S.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ PARAMÈTRES PAR DÉFAUT ============================ */
function common(){return{gain:1,tune:0,pan:0,img:1,vel:.8,atk:.005,dec:.3,sus:1,rel:.3,envDest:0,envAmt:0,a2:.01,d2:.4,s2:0,r2:.3,
 lfoRate:5,lfoWave:0,lfoMode:0,lfoFade:0,lfoDest:0,lfoDepth:0,lfoPhase:0,ftype:0,cut:18000,res:0,keytrk:0,
 vmode:0,poly:8,glide:0,prio:0,uniN:4,uniDet:12,mods:[{src:0,dst:'',amt:0},{src:0,dst:'',amt:0}]};}
const op=STY.op;
const DEFS={
 voix:()=>Object.assign(common(),{vowel:.45,vowel2:.1,talk:0,shift:0,buzz:.5,breath:.1,reso:.5,rand:.2,lang:0,lyric:0,text:'',cons:.5,pos:0,artic:.7,loop:0,theme:0,atk:.02,rel:.25}),
 animal:()=>Object.assign(common(),{mode:0,press:.7,chaos:.1,size:0,sweep:0,rate:4,group:0,temp:22,touch:0,couple:0,cap:.25,hyst:.35,fm:20,cgroup:0,
  click:1,q:.7,detune:.1,buzz:.5,drift:.3,dopplr:.3,mouth:.5,rough:.1,air:.2,atk:.005,rel:.12}),
 nappe:()=>Object.assign(common(),{eng:0,chord:3,inv:0,spread:0,uni:5,det:16,width:.85,sub:0,mid:.2,tex:.4,evo:.3,evoAmt:.4,fbreath:.25,chorus:.3,
  atk:.08,dec:.6,sus:.9,rel:.5,cut:5000,res:.15,envAmt:.25,poly:4}),
 fm:()=>Object.assign(common(),{alg:0,bright:1,ks:.3,atk:.001,dec:1,sus:1,rel:.3,
  ops:[op({ratio:1,lvl:.9,d:.8,s:.5}),op({ratio:2,lvl:.5,d:.3,s:.2,vel:.6}),op({ratio:3,lvl:.3,d:.4,s:.2}),op({ratio:1,lvl:.25,fb:.3,d:.3,s:.1})]})};
// [modules] réglages par défaut des modules : réglages communs + ceux du module
const MODS=(typeof TB_MODULES!='undefined')?TB_MODULES:{};
for(const id in MODS)DEFS[id]=()=>Object.assign(common(),MODS[id].defaults?MODS[id].defaults():{});
const ROOTS={voix:57,fm:48,animal:72,nappe:60},TNAMES={voix:'VOIX',fm:'FM',animal:'ANIMAUX',nappe:'NAPPES'};
const modOf=t=>MODS[t]||null,playerOf=i=>{const m=MODS[S.kit.v[i].type];return m&&m.player?m.player:null;};
// hauteur d'un algorithme de batterie → valeur du potard Tune
const tuneOfHz=(a,hz)=>{const[lo,hi]=ALG[a].rg||[200,2000];return clamp(Math.log(hz/lo)/Math.log(hi/lo));};
// [interface] insert de chaque piste (EQ, filtre + LFO, grain, drive, compresseur, sortie) : valeurs 0..1 ou −1..1, neutres par défaut
const FXDEF={lo:0,mid:0,mf:.5,hi:0,flt:0,res:.25,lfr:.5,lfd:0,bits:0,sr:0,drv:0,cmp:0,crel:.35,out:.5},fxDef=()=>Object.assign({},FXDEF);
// envoi aux effets de jeu (8 pistes + retours delay/réverb), mastering, jeu des effets : ajoutés aux anciens kits ;
// les sons B d'un essai de morphing audio (abandonné : trop lourd pour l'iPad) sont retirés des sauvegardes
const mstrDef=()=>({on:1,pre:0,m0:.5,m1:.5,m2:.5,m3:.5}),pfxpDef=()=>({mix:.8,att:.35,hum:.5,sw:1});
// [ARPÈGE] réglages de l'arpège de chaque piste (voir 21-arpege.js) : rangés dans le kit, ils suivent l'annulation et les sauvegardes
const arpDef=()=>({on:0,mode:0,rate:3,oct:1,gate:.6,latch:0});
function fixKit(k){if(k&&k.v){k.v.forEach(kv=>{kv.fx=Object.assign(fxDef(),kv.fx||{});});
 const ps=Array.isArray(k.pfxs)?k.pfxs:[];k.pfxs=Array.from({length:9},(_,j)=>ps[j]==null?1:ps[j]);k.mstr=Object.assign(mstrDef(),k.mstr||{});
 delete k.mb;delete k.mx;k.pfxp=Object.assign(pfxpDef(),k.pfxp||{});
 const ar=Array.isArray(k.arp)?k.arp:[];k.arp=Array.from({length:NV},(_,j)=>Object.assign(arpDef(),ar[j]||{}));}return k;}
function drumDef(id,mode,filt,p){return{type:'drum',algo:AI[id],mode,filt,choke:0,poly:1,style:'',char:'',fx:fxDef(),
 p:Object.assign({tune:.5,decay:.4,p1:.5,p2:.5,click:0,punch:0,pcurve:.5,sat:0,noise:0,ndec:.3,ncol:.6,crush:0,var:0,velb:0,pan:0,cutoff:1,drive:0,send:0,level:.8},p)};}
function synthDef(kind,root,mix){return{type:kind,root,mix:Object.assign({drive:0,send:0,level:.7},mix),p:DEFS[kind](),fx:fxDef()};}
const defKit=()=>({v:[
 drumDef('fold',1,0,{tune:tuneOfHz(AI.fold,57.7),decay:.42,p1:.25,p2:.45,cutoff:1,drive:.2,send:0,level:.85}),
 drumDef('complex',0,0,{tune:.42,decay:.35,p1:.3,p2:.35,cutoff:.9,drive:.1,send:.3,level:.7}),
 drumDef('reso',0,0,{tune:.5,decay:.32,p1:.6,p2:.4,cutoff:1,drive:.15,send:.15,level:.75}),
 drumDef('nhat',1,2,{tune:.5,decay:.22,p1:.6,p2:0,cutoff:.55,drive:0,send:.1,level:.6}),
 synthDef('voix',57,{send:.3,level:.65}),synthDef('fm',48,{drive:.25,send:.05,level:.7}),
 synthDef('animal',72,{send:.35,level:.55}),synthDef('nappe',60,{send:.4,level:.5})],
 bbd:{time:.45,fb:.4,tone:.5,ret:.6,mrate:.3,mdepth:.2,sync:1},rev:{size:.45,damp:.5,pre:.15,ret:.35},
 mst:{thr:.3,amt:.35,drive:.1,vol:.8},bus:{thr:.25,amt:.3},
 lfo:{rate:.45,shape:0,sync:1,dest:[0,0,0,5,0,0,0,0],depth:[0,0,0,.3,0,0,0,0]},
 pfxs:[1,1,1,1,1,1,1,1,1],mstr:mstrDef(),pfxp:pfxpDef(),arp:Array.from({length:NV},arpDef)});
const newStep=()=>({on:0,acc:0,rat:1,pr:0,odds:0,lk:null,nt:0,gt:1});
const newTrack=()=>({s:Array.from({length:64},newStep),mode:0,div:0,mul:0,len:16,mute:0,grv:1});
const newPat=()=>({t:Array.from({length:NV},newTrack),shuf:0,grv:0,galgo:0,ton:{on:0,root:0,sc:0,drums:1}});
function demoPat(){const p=newPat(),on=(t,i,o={})=>Object.assign(p.t[t].s[i],{on:1},o);
 [0,4,8,12].forEach(i=>on(0,i));on(0,10,{pr:2});on(0,14,{odds:1});
 on(1,3,{rat:2});on(1,7);on(1,10,{acc:1,rat:3,pr:2});p.t[1].len=12;
 on(2,4,{acc:1});on(2,12,{acc:1});on(2,15,{pr:3});
 for(let i=0;i<16;i++)on(3,i,i%2?{pr:3}:(i%4==2?{acc:1}:{}));
 on(4,6,{nt:0,gt:2});on(4,14,{nt:3,pr:1,gt:2});
 [[0,0],[3,0],[6,12],[8,0],[11,7],[14,10]].forEach(([i,n])=>on(5,i,{nt:n,acc:i%8==0?1:0,gt:.8}));
 on(6,9,{pr:2,gt:4});on(7,0,{nt:0,gt:7.5});on(7,8,{nt:5,gt:7.5});
 p.shuf=.12;p.grv=.35;return p;}
let S={bpm:120,quant:0,kit:defKit(),pat:demoPat(),midi:{mode:0,target:4,drumCh:10,pbr:2,vcurve:1,zone:1,zb:36},bank:null,slot:-1,bankNew:0};
