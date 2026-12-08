/* FICHIER FABRIQUÉ — NE PAS MODIFIER À LA MAIN.
 * Le moteur est écrit en morceaux dans sources/moteur/ (un fichier par partie) ; après une modification, lancer :
 *   node outils/assembler.js
 * La compilation iPad (GitHub Actions) refuse un moteur.js qui ne correspond plus à ses morceaux.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const TB=(()=>{
'use strict';
/* TAMBOUR·5 — moteur sans interface
 * Pistes 1–4 : batterie (rendu hors ligne, cache, Web Worker) — repris de TAMBOUR·4.
 * Pistes 5–8 : VOIX, FM, ANIMAUX, NAPPES en temps réel (AudioWorklet), polyphoniques, jouables au clavier MIDI.
 * Modules sonores (moteur/modules.js) : TB-303 (pistes 5–8), ÉCHANTILLONS (toutes les pistes) ; chaque piste choisit son moteur (TB.setType).
 * Effets de TAMBOUR·4 : BBD stéréo, réverb à convolution, compresseur/drive/limiteur master, + compresseur de bus batterie.
 * Effets de jeu (STRAWBERRY / VANILLA) sur un bus à part : chaque piste (et les retours delay/réverb) y est envoyée ou non (S.kit.pfxs).
 * Mastering intelligent (S.kit.mstr) : préréglage + 4 macros → EQ adaptative, colle, saturation, image, sonie visée, limiteur.
 * Séquenceur de TAMBOUR·4 (Div, Mult, longueurs, modes, proba, odds, ratchets, locks, groove, shuffle) + durée de gate par pas.
 * [MOTIFS] chaque piste garde jusqu'à 64 motifs et peut les enchaîner (chaîne de 16 cases) : TB.motif.store / load / clear / chain / chainOn / get.
 * API : TB.init(), TB.noteOn(piste, note, vélocité), TB.noteOff(piste, note), TB.setParam(piste, nom, valeur), TB.play(), TB.stop(),
 *       TB.random.style(piste, style), TB.random.full(piste), TB.midi.enable(), TB.render(secondes) → AudioBuffer, TB.wav(buffer) → Blob.
 * Licence : GPL-3.0 (voir CREDITS.md).
/* TAMBOUR·5 — moteur · Constantes : nombre de pistes, familles, divisions, probabilités, groove, noms des réglages.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
const DSP=TB_DRUM_DSP(),ALG=DSP.ALGOS,AI=DSP.AI,STY=TB_STYLES;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x,clone=o=>JSON.parse(JSON.stringify(o)),R=Math.random,rr=(a,b)=>a+R()*(b-a),pick=a=>a[R()*a.length|0];
const NV=8,KIND=['drum','drum','drum','drum','voix','fm','animal','nappe'],NAMES=['KICK','TOM','SNARE','HATS','VOIX','FM','ANIMAUX','NAPPES'];
const DIVS=[1,2,4,4/3,3/2],MULS=[1,2,3,4,8],PROBS=[100,90,50,25,10],ODDS=[[1,1],[1,2],[1,3],[1,4],[3,4],[7,8],[1,8]];
const GROOVE=[[1,.55,.75,.55,.9,.55,.75,.6,1,.55,.75,.55,.9,.6,.8,.65],[.6,.8,1,.75,.6,.85,1,.75,.6,.8,1,.75,.6,.85,1,.8],[1,.6,.7,1,.6,.7,1,.6,.8,.6,1,.6,.7,1,.6,.85]];
const BBDDIV=[1/8,1/4,3/8,1/2,3/4,1,1.5,2],LFOS=[8,4,2,1,.5,.25,.125];
const DPN=['tune','decay','p1','p2','cutoff','drive','send','level'];
const NOTEMAP={35:0,36:0,41:1,43:1,45:1,47:1,48:1,50:1,37:2,38:2,39:2,40:2,42:3,44:3,46:3,49:3,51:3,52:4,53:5,54:6,55:7};
const FTYPES=['LP','HP','BP','COMB','COMB-','MS20','LP24'];
const GROUPS=['HOLD','TRILL','1+1','1+2','1+3','2+2','2+4','3+3','3+9','4+4','6+6','8+8','16+16','32+32'];
const AMODES=['CMOS','PULSE','WHSTL','WING','GLOTT'];
// noms des boutons ANIMAL selon le mode (pages CREATURE / HABITS de JIANT)
const ALABELS={CMOS:[['mode','touch','couple','cap'],['hyst','rate','cgroup','fm']],PULSE:[['mode','click','q','size'],['detune','rate','group','temp']],
 WHSTL:[['mode','press','chaos','size'],['sweep','rate','group','temp']],WING:[['mode','buzz','drift','size'],['dopplr','rate','group','temp']],GLOTT:[['mode','mouth','rough','size'],['sweep','rate','group','air']]};
const VLABELS={off:[['vowel','vowel2','talk','shift'],['buzz','breath','reso','rand']],words:[['pos','theme','artic','shift'],['buzz','breath','reso','loop']]};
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
/* TAMBOUR·5 — moteur · Contexte audio : worklet, graphe (tranches, bus, BBD, réverb, master), application des réglages, init.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ CONTEXTE AUDIO ============================ */
let ctx=null,G=null,SR=48000,LIVE=null,O=null,wkReady=new WeakMap();
const nodes=Array(NV).fill(null);
// le module est fabriqué à partir du texte de la fonction : blob (https, localhost) puis data: (fichier ouvert en local, file://)
let WKSRC=null,WKURL=null;
function wkSrc(){return WKSRC||(WKSRC='('+TB_SYNTH_WORKLET.toString()+')('+(typeof TB_MODULES_DSP=='function'?TB_MODULES_DSP():'null')+');');}
async function loadWorklet(c){if(wkReady.get(c))return;if(!c.audioWorklet)throw new Error('AudioWorklet indisponible (navigateur trop ancien ou page non sécurisée)');
 // [interface] le module est préparé une seule fois (les aperçus du son en créent un contexte à chaque fois)
 const src=wkSrc();let err=null;
 if(!WKURL)WKURL=URL.createObjectURL(new Blob([src],{type:'application/javascript'}));
 try{await c.audioWorklet.addModule(WKURL);wkReady.set(c,1);}catch(e){err=e;}
 if(!wkReady.get(c)){try{await c.audioWorklet.addModule('data:application/javascript;charset=utf-8,'+encodeURIComponent(src));wkReady.set(c,1);}catch(e){err=e;}}
 // [interface] dernier recours : le même module en fichier (pages hébergées dont la politique de sécurité refuse blob: et data:)
 if(!wkReady.get(c)){const f=(typeof self!='undefined'&&self.TB_WORKLET_URL)||'moteur/tb-synth-module.js';try{await c.audioWorklet.addModule(f);wkReady.set(c,1);}catch(e){throw new Error('Chargement du moteur temps réel impossible : '+(err&&err.message)+' / '+e.message);}}}
// [stabilité] un réglage identique n'est pas renvoyé : chaque envoi modifie la file d'automation que lit le fil audio
function sp(p,v,tc){tc=tc||.012;if(p._tv===v&&p._tc===tc)return;p._tv=v;p._tc=tc;const t=ctx.currentTime;try{if(p.cancelAndHoldAtTime)p.cancelAndHoldAtTime(t);else{const x=p.value;p.cancelScheduledValues(t);p.setValueAtTime(x,t);}}catch(e){}p.setTargetAtTime(v,t,tc);}
function curve(k){const n=2048,c=new Float32Array(n),d=Math.tanh(k);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(k*x)/d;}return c;}
// [stabilité] la branche saturée (WaveShaper suréchantillonné ×2) n'est branchée que quand le drive sert : 9 tranches × 2 de calcul en moins au repos
function mkDrive(c){const i=c.createGain(),dry=c.createGain(),pre=c.createGain(),sh=c.createWaveShaper(),wet=c.createGain(),o=c.createGain();
 sh.curve=curve(3);sh.oversample=ECO?'none':'2x';wet.gain.value=0;i.connect(dry);dry.connect(o);pre.connect(sh);sh.connect(wet);wet.connect(o);
 let on=false,offT=0;
 return{i,o,set(d){if(d>.0005){if(offT){clearTimeout(offT);offT=0;}if(!on){on=true;i.connect(pre);}}
  sp(dry.gain,1-d);sp(pre.gain,(1+d*12)/3);sp(wet.gain,d*.8);
  if(d<=.0005&&on&&!offT){if(O){on=false;try{i.disconnect(pre);}catch(e){}}else offT=setTimeout(()=>{offT=0;if(on&&wet.gain._tv<=.0005*.8){on=false;try{i.disconnect(pre);}catch(e){}}},300);}}};}
// compresseur sans anticipation (worklet tb-dyn) : mêmes AudioParams que DynamicsCompressorNode, sans les 6 ms de retard
function mkDyn(c,clip){const n=new AudioWorkletNode(c,'tb-dyn',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{clip:!!clip}});
 for(const k of['threshold','knee','ratio','attack','release'])n[k]=n.parameters.get(k);return n;}
// [MODULE DJ] interrupteur lu au démarrage de l'app (RÉGLAGES › AUDIO › MODULE DJ) : NON = TAMBOUR seul, sans platines, effets DJ,
// entrée vinyle, Mixfader ni session iOS « enregistrement + lecture » ; sert aussi à vérifier d'où viennent les craquements
const DJK='tambour5.dj',DJ_ON=(()=>{try{return localStorage.getItem(DJK)!=='non';}catch(e){return true;}})();
function setDjOn(b){try{localStorage.setItem(DJK,b?'oui':'non');}catch(e){}}
function buildGraph(c){const g=()=>c.createGain(),sum=g(),comp=mkDyn(c),mk=g(),md=mkDrive(c),vol=g(),an=c.createAnalyser();
 comp.attack.value=.015;comp.release.value=.35;comp.knee.value=8;an.fftSize=1024;
 const lim=mkDyn(c,true);lim.threshold.value=-1.5;lim.knee.value=0;lim.ratio.value=20;lim.attack.value=.002;lim.release.value=.12;
 // [interface] effets de jeu (16) : bus à part ; seules les pistes envoyées (et les retours, si demandé) y passent ; le retour rejoint le mixeur APRÈS son compresseur (sur mk), pas dans sum
 const fxIn=g(),pfx=new AudioWorkletNode(c,'tb-pfx',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{on:Array.from(PFX.on),x:Array.from(PFX.x),bpm:S.bpm,cf:pfxCfg()}});fxIn.connect(pfx);pfx.connect(mk);
 // mastering intelligent après le compresseur et le drive master ; le volume général vient ensuite (il ne fausse pas la sonie visée)
 const mst=new AudioWorkletNode(c,'tb-mst',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{p:mstrParams()}});
 mst.port.onmessage=(e)=>{if(G&&G.mst===mst)MSTR.st=e.data;};
 // [DJ] tam = niveau de TAMBOUR (crossfader quand une platine a la source TAMBOUR) ; djb = arrivée des platines, après le compresseur de TAMBOUR
 // [MODULE DJ] coupé (RÉGLAGES › AUDIO) : aucun nœud DJ, le compresseur de TAMBOUR va droit au drive master
 let tam=null,djb=null,tdry=null,tfx=null,djfxIn=null,djfx=null;sum.connect(comp);comp.connect(mk);
 if(!DJ_ON)mk.connect(md.i);
 else{tam=g();djb=g();tdry=g();tfx=g();tfx.gain.value=0;mk.connect(tam);tam.connect(tdry);tdry.connect(md.i);djb.connect(md.i);
 // [DJ] effets STRAWBERRY / VANILLA : un second bloc d'effets de jeu, nourri par les platines (bouton FX) et par TAMBOUR quand il est sur une platine
 djfxIn=g();djfx=new AudioWorkletNode(c,'tb-pfx',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{on:Array(16).fill(0),x:Array(16).fill(.5),bpm:S.bpm,cf:pfxCfg()}});
 tam.connect(tfx);tfx.connect(djfxIn);djfxIn.connect(djfx);djfx.connect(djb);}
 md.o.connect(mst);mst.connect(vol);vol.connect(lim);lim.connect(an);an.connect(c.destination);
 // bus batterie : compresseur dédié aux pistes 1–4 ; un second, aux mêmes réglages, pour celles qui passent par les effets de jeu
 const bus=g(),bcomp=mkDyn(c),bmk=g();bcomp.attack.value=.006;bcomp.release.value=.12;bcomp.knee.value=4;bus.connect(bcomp);bcomp.connect(bmk);bmk.connect(sum);
 const busF=g(),bcompF=mkDyn(c),bmkF=g();bcompF.attack.value=.006;bcompF.release.value=.12;bcompF.knee.value=4;busF.connect(bcompF);bcompF.connect(bmkF);bmkF.connect(fxIn);
 // retours delay + réverb : directs ou par les effets de jeu
 const rb=g(),retD=g(),retF=g();rb.connect(retD);retD.connect(sum);rb.connect(retF);retF.connect(fxIn);
 // BBD stéréo
 const bin=g(),bhp=c.createBiquadFilter(),dl=c.createDelay(3),lp=c.createBiquadFilter(),sat=c.createWaveShaper(),fb=g(),ret=g(),mo=c.createOscillator(),mg=g();
 bhp.type='highpass';bhp.frequency.value=90;lp.type='lowpass';sat.curve=curve(.6);
 const pL=c.createStereoPanner(),pR=c.createStereoPanner(),dl2=c.createDelay(3),lp2=c.createBiquadFilter(),sat2=c.createWaveShaper(),fb2=g(),mg2=g(),ret2=g();
 pL.pan.value=-.55;pR.pan.value=.55;lp2.type='lowpass';sat2.curve=curve(.6);
 bin.connect(bhp);bhp.connect(dl);dl.connect(lp);lp.connect(sat);sat.connect(fb);fb.connect(dl);sat.connect(ret);ret.connect(pL);pL.connect(rb);
 bhp.connect(dl2);dl2.connect(lp2);lp2.connect(sat2);sat2.connect(fb2);fb2.connect(dl2);sat2.connect(ret2);ret2.connect(pR);pR.connect(rb);
 mo.connect(mg);mg.connect(dl.delayTime);mo.connect(mg2);mg2.connect(dl2.delayTime);mo.start();
 // pistes
 // pistes : la tranche de la piste, puis sortie directe (dry) ou vers les effets de jeu (wet)
 const V=Array.from({length:NV},(_,i)=>{const inp=g(),dr=mkDrive(c),send=g(),lvl=g(),pan=c.createStereoPanner(),scp=c.createAnalyser(),dry=g(),wet=g();scp.fftSize=2048;let flt=null;
  wet.gain.value=0;
  if(KIND[i]=='drum'){flt=c.createBiquadFilter();flt.Q.value=.707;inp.connect(flt);flt.connect(dr.i);}else inp.connect(dr.i);
  const ins=new AudioWorkletNode(c,'tb-ins',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{p:clone((S.kit.v[i]&&S.kit.v[i].fx)||FXDEF),bpm:S.bpm,t0:0}});
  pan.pan.value=[0,-.22,.06,.28,0,0,0,0][i];dr.o.connect(ins);ins.connect(send);send.connect(bin);ins.connect(lvl);lvl.connect(pan);pan.connect(dry);pan.connect(wet);dry.connect(KIND[i]=='drum'?bus:sum);wet.connect(KIND[i]=='drum'?busF:fxIn);pan.connect(scp);
  return{inp,flt,dr,ins,send,lvl,pan,scp,dry,wet,cur:[],fxs:''};});
 const rpre=c.createDelay(.5),conv=c.createConvolver(),rhp=c.createBiquadFilter(),rret=g();rhp.type='highpass';rhp.frequency.value=120;
 bin.connect(rhp);rhp.connect(rpre);rpre.connect(conv);conv.connect(rret);rret.connect(rb);
 return{c,sum,comp,mk,tam,djb,tdry,tfx,djfxIn,djfx,md,vol,pfx,fxIn,mst,an,lim,bcomp,bmk,bcompF,bmkF,retD,retF,dl,lp,fb,ret,mo,mg,dl2,lp2,fb2,mg2,pR,ret2,rpre,conv,rret,irk:'',V,last:Array.from({length:NV},()=>({}))};}
function use(g){G=g;ctx=g.c;SR=ctx.sampleRate;}
// [DÉVELOPPEUR] notes parties en retard (heure prévue déjà passée quand elles arrivent au moteur) : lu par RÉGLAGES › DÉVELOPPEUR
const DEVST={late:0,ev:0};function devLate(t){if(!ctx||O||t==null)return;DEVST.ev++;if(t<ctx.currentTime-.002)DEVST.late++;}
const revLen=x=>.3+x*x*5.2;
function makeIR(size,damp,c=ctx,sr=SR){const SR=sr,L=(ECO||MOY)&&typeof OfflineAudioContext!=='undefined'&&!(c instanceof OfflineAudioContext)?Math.min(ECO?1.6:3,revLen(size)):revLen(size),n=Math.ceil(L*SR),b=c.createBuffer(2,n,SR);
 for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);let lp=0;for(let i=0;i<n;i++){const t=i/n,a=.08+.9*Math.pow(1-damp,.7)*(1-t*damp);lp+=Math.max(.02,a)*((R()*2-1)-lp);d[i]=lp*Math.pow(1-t,2.2+size*.6)*(i<SR*.004?i/(SR*.004):1);}}
 return b;}
// [stabilité] fabriquer la réverb (des centaines de milliers d'échantillons) bloque l'écran : pendant un geste, on attend qu'il s'arrête
let irT=0;function irSoon(){clearTimeout(irT);irT=setTimeout(()=>{irT=0;const g=LIVE;if(!g)return;const R3=S.kit.rev,k=Math.round(R3.size*50)+','+Math.round(R3.damp*50);
 if(k!==g.irk){g.irk=k;g.conv.buffer=makeIR(R3.size,R3.damp,g.c,g.c.sampleRate);}},200);}
function bbdTime(){const B=S.kit.bbd;return clamp(B.sync?BBDDIV[Math.min(7,Math.floor(B.time*8))]*60/S.bpm:.02*Math.pow(100,B.time),.01,2.4);}
// [stabilité] pendant un geste, applyParams est appelé à chaque mouvement du doigt : on regroupe (au plus une fois toutes les 16 ms)
let apT=0;function applyParamsSoon(){if(O||!G||G!==LIVE){applyParams();return;}if(apT)return;apT=setTimeout(()=>{apT=0;applyParams();},16);}
function applyParams(){if(apT&&!O&&G===LIVE){clearTimeout(apT);apT=0;}if(!G)return;const K=S.kit,B=K.bbd,ms=K.mst,T=ctx.currentTime,R2=K.rev;
 sp(G.rret.gain,R2.ret*R2.ret*1.6);sp(G.rpre.delayTime,R2.pre*.25);const k=Math.round(R2.size*50)+','+Math.round(R2.damp*50);if(k!==G.irk){if(O||!G.conv.buffer){G.irk=k;G.conv.buffer=makeIR(R2.size,R2.damp);}else irSoon();}
 K.v.forEach((kv,i)=>{const V=G.V[i];if(V.flt){const ty=kv.type=='drum'?['lowpass','bandpass','highpass'][kv.filt||0]:'lowpass';if(V.flt.type!==ty)V.flt.type=ty;if(kv.type!='drum')sp(V.flt.frequency,Math.min(20000,SR*.45));}
  if(kv.type!='drum'){V.dr.set(kv.mix.drive);sp(V.send.gain,kv.mix.send*kv.mix.send);sp(V.lvl.gain,kv.mix.level*kv.mix.level*1.2);}
  if(V.ins&&kv.fx){const f=JSON.stringify(kv.fx);if(f!==V.fxs){V.fxs=f;V.ins.port.postMessage({y:'P',p:kv.fx});}}
  const se=K.pfxs[i]?1:0;if(O){V.wet.gain.value=se;V.dry.gain.value=1-se;}else{sp(V.wet.gain,se);sp(V.dry.gain,1-se);}});
 {const se=K.pfxs[8]?1:0;if(O){G.retF.gain.value=se;G.retD.gain.value=1-se;}else{sp(G.retF.gain,se);sp(G.retD.gain,1-se);}}
 sp(G.dl.delayTime,bbdTime());sp(G.dl2.delayTime,Math.min(2.9,bbdTime()*1.012+.013));sp(G.fb.gain,B.fb*.9);sp(G.fb2.gain,B.fb*.9);
 sp(G.lp.frequency,600*Math.pow(15,B.tone));sp(G.lp2.frequency,600*Math.pow(15,B.tone)*.92);sp(G.ret.gain,B.ret*1.1);sp(G.ret2.gain,B.ret*1.1);
 sp(G.mo.frequency,.05*Math.pow(160,B.mrate));sp(G.mg.gain,B.mdepth*.006);sp(G.mg2.gain,-B.mdepth*.006);
 const r=1+ms.amt*11;sp(G.comp.threshold,-ms.thr*40,.02);sp(G.comp.ratio,r,.02);
 sp(G.mk.gain,Math.pow(10,ms.thr*40*(1-1/r)*.45/20));G.md.set(ms.drive);sp(G.vol.gain,ms.vol*ms.vol*1.1);
 const bu=K.bus,br=1+bu.amt*7;for(const[bc,bm]of[[G.bcomp,G.bmk],[G.bcompF,G.bmkF]]){sp(bc.threshold,-bu.thr*36,.02);sp(bc.ratio,br,.02);sp(bm.gain,Math.pow(10,bu.thr*36*(1-1/br)*.4/20));}
 postMst();postPfxCfg();
 G.last.forEach(l=>{for(const x in l)delete l[x]});applyCont(ctx.currentTime);}
// latence demandée : 'min' (le plus petit tampon que le navigateur accepte), 'normale' ('interactive'), 'stable' ('balanced', par défaut),
// 'large' ('playback', le plus grand tampon : pour les iPad qui craquent encore). [stabilité] STABLE par défaut ; nouvelle clé de rangement
// iPad (app native) : grand tampon par défaut, sinon le son craque dès qu'on touche l'écran (v3 : nouveau défaut pour tous les iPad)
const IOSAPP=(()=>{try{const C=window.Capacitor;return!!(C&&C.isNativePlatform&&C.isNativePlatform()&&C.getPlatform()==='ios');}catch(e){return false;}})();
const LATK='tambour5.latence.v3',LATH={min:0,normale:'interactive',stable:'balanced',large:'playback'},LATD=IOSAPP?'large':'stable';
function latPref(){try{const v=localStorage.getItem(LATK);return v in LATH?v:LATD;}catch(e){return LATD;}}
function setLatPref(v){try{localStorage.setItem(LATK,v);}catch(e){}}
// [ÉCO] mode léger pour les iPad qui crépitent (iPad mini, Air 2) : moteur à 24 kHz, grand tampon, drive sans suréchantillonnage,
// réverbe de 1,6 s au plus, 4 voix par synthé au plus. Lu au démarrage du son (il faut relancer). Les rendus WAV restent en qualité pleine.
// [QUALITÉ] trois niveaux, du plus léger au plus lourd : 0 BASSE (= ÉCO), 1 MOYENNE, 2 HAUTE. Lu au démarrage du son (il faut relancer).
const ECOK='tambour5.eco',QK='tambour5.qualite',QN=['basse','moyenne','haute'];
function qualPref(){try{const v=localStorage.getItem(QK);const i=QN.indexOf(v);if(i>=0)return i;if(localStorage.getItem(ECOK)==='1')return 0;}catch(e){}return 2;}
let QUAL=qualPref();let ECO=QUAL===0,MOY=QUAL===1;
function setQual(q){q=Math.max(0,Math.min(2,q|0));try{localStorage.setItem(QK,QN[q]);}catch(e){}}// s'applique au prochain démarrage du son
function setEco(b){setQual(b?0:2);}
// charge : la part du temps disponible que le rendu audio utilise (renderCapacity quand le navigateur la donne),
// sinon le retard du fil principal (interface + séquenceur), qui précède le plus souvent les craquements.
const LOAD={v:0,src:'',lag:0};
(function loadWatch(){let t=performance.now();setInterval(()=>{const n=performance.now(),lag=Math.max(0,n-t-250);t=n;LOAD.lag+= (lag-LOAD.lag)*(lag>LOAD.lag?.5:.15);
 if(!LOAD.rc){LOAD.v=Math.min(1,LOAD.lag/120);LOAD.src='interface';}},250);})();
function loadRC(c){try{if(c&&c.renderCapacity&&c.renderCapacity.start){c.renderCapacity.addEventListener('update',e=>{LOAD.rc=1;LOAD.v=Math.max(e.averageLoad||0,0);LOAD.src='audio';});c.renderCapacity.start({updateInterval:.5});}}catch(e){}}
async function init(){if(LIVE)return TB;
 // [CACHE] la qualité se relit ICI (et plus seulement au chargement du moteur) : un repli posé juste avant le démarrage
 // (tampon refusé la fois précédente, lu dans le cache par l'interface) s'applique à cette session, sans recharger la page.
 // Les rendus hors ligne (render) n'appellent pas init() : ils gardent la valeur du chargement, comme avant.
 QUAL=qualPref();ECO=QUAL===0;MOY=QUAL===1;
 const AC=window.AudioContext||window.webkitAudioContext;let c;const lh=latPref();try{c=new AC(ECO?{latencyHint:'playback',sampleRate:24000}:{latencyHint:LATH[lh]});}catch(e){try{c=new AC({latencyHint:'balanced'});}catch(e2){c=new AC();}}
 loadRC(c);await loadWorklet(c);LIVE=buildGraph(c);use(LIVE);lfoSt.t=ctx.currentTime;syncKinds();for(let i=0;i<NV;i++)if(KIND[i]!='drum'&&!playerOf(i))mkNode(i);applyParams();actApply();
 for(const id in MODS)if(MODS[id].player&&MODS[id].player.init)try{MODS[id].player.init(API);}catch(e){console.warn(e);}
 dmqDemarre();   // [DÉMASQUAGE] EQ entre les pistes (28-demasquage.js), si le kit l'a allumée
 if(ctx.state!='running')await ctx.resume().catch(()=>{});return TB;}
function mkNode(i,events){const kv=S.kit.v[i];const n=new AudioWorkletNode(ctx,'tb-synth',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{kind:kv.type,params:clone(kv.p),events:events||[],eco:ECO&&!O,maxPoly:MOY&&!O?8:0}});
 n.connect(G.V[i].inp);n._kind=kv.type;if(!O){nodes[i]=n;if(!actOK(i))n.port.postMessage({y:'sleep',v:1});}return n;}
// [modules] un module « player » (échantillons) reçoit les messages des notes au lieu du worklet, aussi pendant un rendu hors ligne
function post(i,m){if(m&&m.t!=null)devLate(m.t);const pl=playerOf(i);if(pl){if(ctx)pl.msg(i,O&&m.t==null?Object.assign({},m,{t:0}):m,API);return;}if(O){if(m.t==null)m=Object.assign({},m,{t:0});O.ev[i].push(m);return;}const n=nodes[i];if(n)n.port.postMessage(m);}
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
/* TAMBOUR·5 — moteur · Batterie : rendu des sons, cache, Web Worker, déclenchement (drumHit).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ BATTERIE : rendu et cache ============================ */
const CACHE=new Map(),LAST=new Map(),PEND=new Set();let WK=null;
try{if(typeof Worker!='undefined'&&typeof Blob!='undefined'){const src='const D=('+TB_DRUM_DSP.toString()+')();onmessage=e=>{const d=e.data;let o;try{o=D.render(d.P,d.sr);}catch(err){o=new Float32Array(1);}postMessage({key:d.key,v:d.v,nt:d.P.nt||0,sr:d.sr,o},[o.buffer]);};';
 WK=new Worker(URL.createObjectURL(new Blob([src],{type:'application/javascript'})));
 WK.onmessage=e=>{const d=e.data;PEND.delete(d.key);putBuf(d.key,d.v,d.nt,d.o,d.sr);};WK.onerror=()=>{WK=null;PEND.clear();};}}catch(e){WK=null;}
function mkBuf(d,sr){const b=new AudioBuffer({numberOfChannels:1,length:Math.max(1,d.length),sampleRate:sr});b.copyToChannel(d,0);return b;}
function putBuf(key,v,nt,d,sr){const b=mkBuf(d,sr);CACHE.set(key,b);if(CACHE.size>400)CACHE.delete(CACHE.keys().next().value);if(v!=null&&!O)LAST.set(v,{b,nt});return b;}
const RK=['tune','decay','p1','p2','click','punch','pcurve','sat','noise','ndec','ncol','crush'];
function getBuf(v,P,async){const id=ALG[P.algo].id,noisy=!['fold','wt','simple','complex','zap','bbox'].includes(id)||P.noise>0;
 const key=[SR,P.algo,P.mode,P.q,...RK.map(k=>Math.round((P[k]||0)*400)),P.nt||0,noisy?(R()*2|0):0].join(',');
 let b=CACHE.get(key);if(b){CACHE.delete(key);CACHE.set(key,b);if(!O)LAST.set(v,{b,nt:P.nt||0});return{b,r:1};}
 if(async&&WK&&!O){const L=LAST.get(v);if(L){if(!PEND.has(key)){PEND.add(key);WK.postMessage({key,v,P,sr:SR});}return{b:L.b,r:Math.pow(2,((P.nt||0)-L.nt)/12)};}}
 return{b:putBuf(key,v,P.nt||0,DSP.render(P,SR),SR),r:1};}
const VAR=[[0,0,0],[.6,.4,-.08],[-.5,-.3,.05],[.25,-.5,-.12]];
function drumHit(v,t,vel,lk,nt=0){devLate(t);const kv=S.kit.v[v];
 if(kv.type!='drum'){const pl=playerOf(v);t=Math.max(t,ctx.currentTime);if(pl)pl.hit(v,t,vel,nt,API);emit({t,type:'hit',v});return;}
 const L=S.kit.lfo,P={algo:kv.algo,mode:kv.mode,nt,q:S.quant};
 for(const k of RK){let x=(lk&&lk[k]!=null)?lk[k]:kv.p[k];const di=DPN.indexOf(k);if(di>=0&&L.dest[v]==di+1)x+=lfoVal(t)*L.depth[v]*.5;P[k]=clamp(x);}
 if(lk&&lk.algo!=null){P.algo=lk.algo;P.mode=lk.mode||0;}
 if(kv.p.var>0){const o=VAR[R()*4|0],w=kv.p.var;P.tune=clamp(P.tune+o[0]*w*.03);P.decay=clamp(P.decay+o[1]*w*.08);vel*=1+o[2]*w*1.5;}
 const gb=getBuf(v,P,!!(playing&&!O)),src=ctx.createBufferSource(),g=ctx.createGain();t=Math.max(t,ctx.currentTime);
 src.buffer=gb.b;if(gb.r!==1)src.playbackRate.value=gb.r;g.gain.value=clamp(vel,0,1.5);src.connect(g);
 let out=g;if(kv.p.velb>0){const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=800*Math.pow(24,1-kv.p.velb*(1-clamp(vel)));g.connect(f);out=f;}
 if(kv.p.pan){const pn=ctx.createStereoPanner();pn.pan.value=kv.p.pan;out.connect(pn);out=pn;}
 out.connect(G.V[v].inp);src.start(t);
 const cur=G.V[v].cur,poly=Math.max(1,kv.poly|0),cut=(c,rl)=>{c.g.gain.setTargetAtTime(0,t,rl);try{c.src.stop(t+rl*8)}catch(e){}};
 while(cur.length>=poly)cut(cur.shift(),.004);
 if(kv.choke)for(let j=0;j<4;j++)if(j!=v&&S.kit.v[j].choke==kv.choke){const cj=G.V[j].cur;while(cj.length)cut(cj.shift(),.006);}
 cur.push({src,g});src.onended=()=>{const k=cur.findIndex(x=>x.src===src);if(k>=0)cur.splice(k,1);};
 emit({t,type:'hit',v});}
/* TAMBOUR·5 — moteur · LFO des pistes batterie.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ LFO (pistes batterie) ============================ */
const lfoSt={ph:0,t:0};
function lfoHz(){const L=S.kit.lfo;return L.sync?(S.bpm/60)/LFOS[Math.min(6,Math.floor(L.rate*7))]:.1*Math.pow(200,L.rate);}
function lfoAdvance(now){lfoSt.ph+=(now-lfoSt.t)*lfoHz();lfoSt.t=now;}
function lfoVal(t){const ph=lfoSt.ph+(t-lfoSt.t)*lfoHz(),f=ph-Math.floor(ph),s=S.kit.lfo.shape*4,i=Math.floor(s),fr=s-i;
 const h=Math.sin(Math.floor(ph)*12.9898)*43758.5453,sh=(h-Math.floor(h))*2-1,W=[Math.sin(2*Math.PI*f),1-4*Math.abs(f-.5),2*f-1,f<.5?1:-1,sh];
 return i>=4?sh:W[i]*(1-fr)+W[i+1]*fr;}
const curLock=Array(NV).fill(null);
function effP(v,p,t){const lk=curLock[v];let x=(lk&&lk[p]!=null)?lk[p]:S.kit.v[v].p[p];const L=S.kit.lfo;if(L.dest[v]==DPN.indexOf(p)+1)x+=lfoVal(t)*L.depth[v]*.5;return clamp(x);}
function applyCont(now){if(!G)return;for(let v=0;v<4;v++){if(S.kit.v[v].type!='drum')continue;const V=G.V[v],L=G.last[v],c=20*Math.pow(1000,effP(v,'cutoff',now)),d=effP(v,'drive',now),s=effP(v,'send',now),l=effP(v,'level',now);
 if(L.c==null||Math.abs(L.c-c)>.5){O?V.flt.frequency.setValueAtTime(Math.min(c,SR*.45),now):sp(V.flt.frequency,Math.min(c,SR*.45));L.c=c;}
 if(L.d!==d){V.dr.set(d);L.d=d;}if(L.s!==s){sp(V.send.gain,s*s);L.s=s;}if(L.l!==l){sp(V.lvl.gain,l*l*1.2);L.l=l;}}}
/* TAMBOUR·5 — moteur · Pistes synthé : notes, réglages, moteur de chaque piste (setType).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ PISTES SYNTHÉ ============================ */
function noteOn(i,note,vel=1,t){if(!ctx)return;const live=t==null;t=live?ctx.currentTime:t;
 if(KIND[i]=='drum'){drumHit(i,t,vel,null,note-60);return;}
 if(live&&arpNoteOn(i,note,clamp(vel)))return;   // [ARPÈGE] la note tenue nourrit l'arpège au lieu de sonner
 post(i,{y:'on',n:note,v:clamp(vel),t});emit({t,type:'on',v:i,n:note});}
function noteOff(i,note,t){if(!ctx||KIND[i]=='drum')return;if(t==null&&arpNoteOff(i,note))return;post(i,{y:'off',n:note,t:t==null?ctx.currentTime:t});}
function allOff(){for(let i=4;i<NV;i++)post(i,{y:'all'});for(const id in MODS){const pl=MODS[id].player;if(pl&&pl.allOff&&ctx)pl.allOff(API);}}
function setByPath(o,k,v){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m){o.ops[+m[1]-1][ks[1]]=v;return;}o[ks[0]][ks[1]]=v;return;}o[k]=v;}
function getByPath(o,k){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m)return o.ops[+m[1]-1][ks[1]];return o[ks[0]][ks[1]];}return o[k];}
function setParam(i,k,v,t){const kv=S.kit.v[i];
 if(k.startsWith('fx.')){if(!kv.fx)kv.fx=fxDef();const f=k.slice(3);kv.fx[f]=v;const V=G&&G.V[i];if(V&&V.ins&&!O){V.ins.port.postMessage({y:'p',k:f,v});V.fxs=JSON.stringify(kv.fx);}return;}
 if(kv.type=='drum'){if(['algo','mode','filt','choke','poly'].includes(k))kv[k]=v;else kv.p[k]=v;applyParamsSoon();return;}
 if(k.startsWith('mix.')){kv.mix[k.slice(4)]=v;applyParamsSoon();return;}
 if(k=='root'){kv.root=v;return;}
 setByPath(kv.p,k,v);if(k=='mods')post(i,{y:'P',p:clone(kv.p)});else post(i,t!=null?{y:'p',k,v,t}:{y:'p',k,v});}
function getParam(i,k){const kv=S.kit.v[i];if(k.startsWith('fx.'))return(kv.fx||FXDEF)[k.slice(3)];if(kv.type=='drum')return k in kv?kv[k]:kv.p[k];if(k.startsWith('mix.'))return kv.mix[k.slice(4)];if(k=='root')return kv.root;return getByPath(kv.p,k);}
function pushParams(i){if(KIND[i]!='drum')post(i,{y:'P',p:clone(S.kit.v[i].p)});}
function pushAllParams(){syncKinds();for(let i=4;i<NV;i++)pushParams(i);}
// [modules] moteur de chaque piste : KIND (famille), NAMES (nom des pistes 5–8) et nœud du worklet suivent le son de la piste
function syncKinds(){for(let i=0;i<NV;i++){const kv=S.kit.v[i];if(i>=4){KIND[i]=kv.type;NAMES[i]=TNAMES[kv.type]||(modOf(kv.type)&&(modOf(kv.type).court||modOf(kv.type).n))||kv.type.toUpperCase();}syncNode(i);}}
function syncNode(i){if(!ctx||O||!LIVE||G!==LIVE||i<4)return;const kv=S.kit.v[i],wk=!playerOf(i),n=nodes[i];
 if(n&&(!wk||n._kind!==kv.type)){try{n.port.postMessage({y:'all'});n.disconnect();}catch(e){}nodes[i]=null;}
 if(wk&&!nodes[i])mkNode(i);}
// moteurs possibles pour une piste : batterie (1–4) ou synthés (5–8), plus les modules qui y vont
function typesOf(i){const drum=i<4,L=drum?[{id:'drum',n:'BATTERIE'}]:['voix','fm','animal','nappe'].map(id=>({id,n:TNAMES[id]}));
 for(const id in MODS){const m=MODS[id],pz=m.pistes||'synthe';if(pz=='toutes'||(drum?pz=='batterie':pz=='synthe'))L.push({id,n:m.n});}return L;}
function setType(i,type){const kv=S.kit.v[i];if(kv.type===type||!typesOf(i).some(x=>x.id===type))return false;
 let nk;const lvl=kv.type=='drum'?{drive:kv.p.drive||0,send:kv.p.send||0,level:kv.p.level==null?.7:kv.p.level}:clone(kv.mix||{drive:0,send:0,level:.7});
 if(type=='drum'){nk=clone(defKit().v[i]);Object.assign(nk.p,{drive:lvl.drive,send:lvl.send,level:lvl.level});}
 else{const m=modOf(type),mix=kv.type=='drum'?Object.assign({drive:0},m&&m.mix||{},{level:lvl.level,send:lvl.send}):lvl;nk=synthDef(type,m&&m.root!=null?m.root:ROOTS[type]||60,mix);}
 nk.fx=Object.assign(fxDef(),kv.fx||{});const pl=playerOf(i);if(pl&&pl.allOff&&ctx)pl.allOff(API,i);
 S.kit.v[i]=nk;syncKinds();pushParams(i);applyParams();emit({type:'kit',v:i});return true;}
function setFx(path,v){const[a,b]=path.split('.');S.kit[a][b]=v;applyParamsSoon();}
// noms des boutons selon le mode (pour la future interface et les contrôleurs)
function labels(i){const kv=S.kit.v[i],m=modOf(kv.type);if(m&&m.labels)return typeof m.labels=='function'?m.labels(kv):m.labels;if(kv.type=='animal')return ALABELS[AMODES[kv.p.mode|0]];if(kv.type=='voix')return kv.p.lang>0?VLABELS.words:VLABELS.off;
 if(kv.type=='drum')return[['algo','mode','tune','decay'],['p1','p2','click','noise']];if(kv.type=='fm')return[['alg','op1.ratio','op2.ratio','op2.lvl'],['op3.lvl','op4.lvl','op4.fb','bright']];return[['eng','chord','det','uni'],['cut','res','evo','chorus']];}
/* TAMBOUR·5 — moteur · Séquenceur : lecture des pas de chaque piste (stepTrack).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ SÉQUENCEUR ============================ */
const trk=Array.from({length:NV},()=>({tick:0,next:0,lk:null,cp:0,cs:0,cyc:0,con:0})),master={tick:0,next:0,c0:0,cyc:0};let timer=null,playing=0,auHook=null,muHook=null;
const base16=()=>60/S.bpm/4;
const listeners=[];function emit(e){for(const f of listeners)try{f(e)}catch(x){}}
// [MOTIFS] longueur de la chaîne active (cases jusqu'au premier 0), 0 si la chaîne est coupée ou vide
function chainLen(T){if(!T.chainOn||!Array.isArray(T.chain)||!Array.isArray(T.slots))return 0;const z=T.chain.findIndex(x=>!x);return z<0?T.chain.length:z;}
function stepTrack(i,T,r){
 // [MOTIFS] chaîne active : la piste lit le motif de la case en cours (pas + longueur) ; motif vide → grille de la piste
 const cn=chainLen(T);let steps=T.s,L=T.len,sl=-1;
 if(cn){if(!r.con||r.cp>=cn||r.cs>r.tick){r.cp=0;r.cs=r.tick;r.cyc=0;}const id=T.chain[r.cp]|0,m=T.slots[id-1];if(m&&Array.isArray(m.s)&&m.s.length){steps=m.s;L=m.len||T.len;sl=id-1;}}
 r.con=cn?1:0;
 const lt=cn?r.tick-r.cs:r.tick;
 const dur=base16()*DIVS[T.div]/MULS[T.mul],len=Math.max(1,Math.min(L,steps.length)),k=lt%len;let pos;
 if(T.mode==0)pos=k;else if(T.mode==1)pos=len-1-k;else if(T.mode==2){const per=Math.max(1,2*len-2),q=lt%per;pos=q<len?q:per-q;}else pos=Math.floor(R()*len);
 const pass=cn?r.cyc:Math.floor(r.tick/len);let t=r.next;if(r.tick%2==1)t+=S.pat.shuf*.5*dur;
 const st=steps[pos];emit({t,type:'pos',v:i,pos,d:dur,slot:sl,chain:cn?r.cp:-1});
 // [interface] courbes d'automation : le crochet programme les réglages des synthés dans le pas et rend les verrous des batteries
 const al=auHook?auHook(i,pos,t,dur):null,mh=muHook?muHook(i,pos):null,muted=(mh==null?T.mute:mh)||!actOK(i);
 if(S.lay)layHits(i,pos,t,dur,pass,muted);
 if(st.on&&!muted&&layBase(i,t)){const[N,Dd]=ODDS[st.odds];
  if(pass%Dd<N&&R()*100<PROBS[st.pr]){let vel=st.acc?1:.72;
   if(T.grv&&S.pat.grv>0){const g=S.pat.galgo==3?R():GROOVE[S.pat.galgo][pos%16];vel*=1-S.pat.grv*(1-g)*.8;}
   if(KIND[i]=='drum'){const lk=al?Object.assign(al,st.lk||{}):st.lk;curLock[i]=lk;const dn=stepNote(i,S.kit.v[i],st.nt||0);for(let j=0;j<st.rat;j++)drumHit(i,t+j*dur/st.rat,vel*(j?.85:1),lk,dn);}
   else{const kv=S.kit.v[i],n=stepNote(i,kv,st.nt||0);
    // locks : valeurs envoyées au début du pas, puis rétablies au pas suivant
    if(r.lk){for(const x in r.lk)post(i,{y:'p',k:x,v:getByPath(kv.p,x),t:t-.0005});r.lk=null;}
    if(st.lk){for(const x in st.lk)post(i,{y:'p',k:x,v:st.lk[x],t:t-.0004});r.lk=st.lk;}
    const gd=Math.max(.02,(st.gt||1)*dur*.92);
    for(let j=0;j<st.rat;j++){const tj=t+j*dur/st.rat;post(i,{y:'on',n,v:vel*(j?.85:1),t:tj});post(i,{y:'off',n,t:tj+(st.rat>1?dur/st.rat*.8:gd)});}
    emit({t,type:'on',v:i,n});}}}
 r.tick++;r.next+=dur;
 // [MOTIFS] fin du motif (aller-retour compris) : case suivante ; au bout de la chaîne, on repart de la première (r.cyc compte les tours, pour les odds)
 if(cn){const span=T.mode==2?Math.max(1,2*len-2):len;if(r.tick-r.cs>=span){r.cs=r.tick;r.cp++;if(r.cp>=cn){r.cp=0;r.cyc++;}}}}
/* TAMBOUR·5 — moteur · 16 séquences : ranger, rappeler, changer à la mesure.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ 16 SÉQUENCES ============================ */
// S.bank[k] : motif complet (pas, courbes, gamme, transposition, shuffle) ; S.slot : séquence en cours (−1 = aucune)
// Les modifications de la séquence en cours sont gardées dans son emplacement quand on change de séquence.
let pend=-1;
function bankFix(){if(!Array.isArray(S.bank)||S.bank.length!==16)S.bank=Array.from({length:16},(_,k)=>S.bank&&S.bank[k]||null);if(S.slot==null)S.slot=-1;}
// [PATTERNS] chaque emplacement garde aussi ses 8 sons (kit) : lancer un pattern change la séquence ET les sons (S.bankKit = 0 : les sons restent)
const bankEntry=()=>{const e=clone(S.pat);e.kit=clone(S.kit);return e;};
function storeSlot(k){bankFix();S.bank[k]=bankEntry();S.slot=k;emit({type:'slot',k});}
// prépare les sons de batterie d'un pattern en attente (Web Worker) : au changement de mesure, ils sont déjà rendus, rien ne craque
function primeEntry(e){if(!e||!e.kit||!ctx||O)return;for(let v=0;v<4;v++){const kv=e.kit.v[v];if(!kv||kv.type!='drum')continue;const T=e.t[v],st=T.s.slice(0,T.len).find(x=>x.on);if(!st)continue;
 const P={algo:kv.algo,mode:kv.mode,nt:st.nt||0,q:S.quant};for(const k of RK)P[k]=clamp(kv.p[k]);try{getBuf(v,P,true);}catch(x){}}}
function clearSlot(k){bankFix();S.bank[k]=null;if(S.slot===k)S.slot=-1;if(pend===k)pend=-1;emit({type:'slot',k});}
function blankFrom(p){const n=newPat();n.ton=clone(p.ton||n.ton);n.tr=p.tr|0;n.shuf=p.shuf;n.grv=p.grv;n.galgo=p.galgo;n.t.forEach((T,i)=>{const o=p.t[i];T.len=o.len;T.div=o.div;T.mul=o.mul;T.mode=o.mode;T.grv=o.grv;});return n;}
function swapPat(k){bankFix();if(S.slot>=0)S.bank[S.slot]=bankEntry();const src=S.bank[k]||(S.bankNew==1?blankFrom(S.pat):S.pat),np=clone(src),kit=np.kit;delete np.kit;
 np.t.forEach((T,i)=>{T.mute=S.pat.t[i].mute;});S.pat=np;
 if(kit&&S.bankKit!==0){S.kit=fixKit(kit);syncKinds();pushAllParams();applyParams();emit({type:'kit',v:-1});}
 if(!S.bank[k])S.bank[k]=bankEntry();S.slot=k;
 H.u=[];H.r=[];H.cur=hsnap();emit({type:'slot',k,swap:1});}
function loadSlot(k,go){bankFix();if(playing){pend=k;primeEntry(S.bank[k]);emit({type:'slot',k,pend:1});return;}swapPat(k);if(go)play();}
/* TAMBOUR·5 — moteur · Transport : programmation (sched), lecture, arrêt, horloge des effets, tempo.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
function nextBar(){const q=master.tick%16;return master.next+(q?16-q:0)*base16();}
// [LANCEMENT] quand le pattern demandé part : 0 LIBRE (au pas suivant, sans revenir au début), 1 au temps suivant (sans revenir au début),
// 2 / 3 / 4 = à la prochaine mesure, 2 mesures, 4 mesures (le pattern repart du début), 5 = à la fin du pattern en cours
const LAUNCH_N=['LIBRE','1 TEMPS','1 MESURE','2 MESURES','4 MESURES','FIN DU PATTERN'];
function launchAt(){const m=S.launch==null?2:S.launch|0,cyc=16*Math.ceil(Math.max(...S.pat.t.map(x=>x.len))/16),q=[1,4,16,32,64,cyc][m]||16,
 rel=m===5?master.c0:0,r=((master.tick-rel)%q+q)%q;return master.next+(r?q-r:0)*base16();}
function onCycle(t){master.cyc++;const kv=S.kit.v[4];if(kv.p.lang>0&&kv.p.loop>0&&master.cyc%kv.p.loop==0)post(4,{y:'syl',i:0,t});}
function sched(hz){hz=hz==null?ctx.currentTime+.16:hz;if(!O)postPfxCfg();
 if(pend>=0){const tb=launchAt();if(tb<hz){schedTo(tb);const k=pend;pend=-1;swapPat(k);if((S.launch==null?2:S.launch|0)>=2){trk.forEach(r=>{r.tick=0;r.next=tb;r.lk=null;r.cp=0;r.cs=0;r.cyc=0;r.con=0});master.c0=master.tick;master.cyc=0;}emit({type:'slot',k,t:tb});}}
 schedTo(hz);}
function schedTo(hz){
 while(master.next<hz){const cyc=16*Math.ceil(Math.max(...S.pat.t.map(x=>x.len))/16);
  const mt=master.tick-master.c0;if(mt>0&&mt%cyc==0)onCycle(master.next);if(master.tick%4==0){emit({t:master.next,type:'beat'});if(!O&&METRO.mode&&(METRO.mode==1||recFlag))click(master.next,master.tick%16==0);}master.tick++;master.next+=base16();}
 S.pat.t.forEach((T,i)=>{const r=trk[i];let guard=0;while(r.next<hz&&guard++<4096)stepTrack(i,T,r);});
 if(!O){lfoAdvance(ctx.currentTime);applyCont(ctx.currentTime);arpSched(hz);}}
function begin(t0){trk.forEach(r=>{r.tick=0;r.next=t0;r.lk=null;r.cp=0;r.cs=0;r.cyc=0;r.con=0});master.tick=0;master.c0=0;master.cyc=0;master.next=t0;
 lfoAdvance(ctx.currentTime);if(S.kit.lfo.sync)lfoSt.ph=-(t0-lfoSt.t)*lfoHz();}
function prime(){for(let v=0;v<4;v++){if(LAST.has(v)||S.kit.v[v].type!='drum')continue;const T=S.pat.t[v],st=T.s.slice(0,T.len).find(x=>x.on);if(!st)continue;const kv=S.kit.v[v],P={algo:kv.algo,mode:kv.mode,nt:st.nt||0,q:S.quant};for(const k of RK)P[k]=clamp(kv.p[k]);getBuf(v,P,false);}}
async function play(){await init();if(playing)stop();prime();begin(ctx.currentTime+.08);playing=1;arpResync();timer=setInterval(()=>sched(),25);sched();postClk();}
function stop(){playing=0;clearInterval(timer);timer=null;allOff();curLock.fill(null);if(pend>=0){const k=pend;pend=-1;swapPat(k);}postClk();arpEnsure();}
// [interface] tempo et origine de la grille pour les effets calés sur le tempo (effets de jeu, LFO des inserts)
const pfxCfg=()=>Object.assign(pfxpDef(),S.kit.pfxp||{},{shuf:S.pat.shuf||0});let pfxSig='';
function postPfxCfg(){if(!G||!G.pfx)return;const c=pfxCfg(),s=JSON.stringify(c);if(G===LIVE&&s===pfxSig)return;if(G===LIVE)pfxSig=s;G.pfx.port.postMessage({y:'cfg',cf:c});if(G.djfx)G.djfx.port.postMessage({y:'cfg',cf:c});}
function postClk(){if(!G||O||!ctx)return;const run=playing?1:0,t0=run?master.next-master.tick*base16():ctx.currentTime,m={y:'clk',bpm:S.bpm,t0,run,shuf:S.pat.shuf||0};
 if(G.pfx)G.pfx.port.postMessage(m);if(G.djfx)G.djfx.port.postMessage(m);for(const V of G.V)if(V.ins)V.ins.port.postMessage(m);
 // les platines DJ reçoivent la même horloge (PLL de phase du worklet tb-deck) : appel à 25-dj.js (même portée, déclaration hissée)
 postClkDj();}
function resyncTrack(i){if(!playing)return;const T=S.pat.t[i],r=trk[i],k=DIVS[T.div]/MULS[T.mul],p=master.tick-master.c0;r.tick=Math.max(0,Math.ceil(p/k-1e-6));r.next=master.next+(r.tick*k-p)*base16();r.cs=r.tick;}
function setBpm(b){S.bpm=clamp(b,20,420);applyParamsSoon();postClk();}
// [HORLOGE MIDI] suivre un maître : F8 = 24 impulsions par noire · FA départ · FB reprise · FC arrêt · F2 position (double croches)
// Les impulsions arrivent HORODATÉES par le pilote (e.timeStamp, même base que performance.now()) : le tempo se mesure sur cet
// horodatage (sans la gigue des minuteurs), la phase se ramène sur l'horloge audio. À chaque double croche (6 impulsions) on mesure
// l'écart de phase et on le rattrape par de petites corrections bornées (jamais de saut) ; au-delà d'un quart de temps on ré-ancre.
const EXT={on:0,wait:0,cont:0,n:0,p0:0,lastAt:0,per:[],pos:0,posSet:0,err:[],bpmSet:0,bpmE:0,bpmB:0,offB:[],offI:0,off:0,tsMode:-1,anc:0,trans:0,transN:0};
const extMed=(a)=>{const s=a.slice().sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
function extVide(){EXT.wait=0;EXT.per=[];EXT.err=[];EXT.lastAt=0;EXT.bpmSet=0;EXT.bpmE=0;EXT.bpmB=0;EXT.offB=[];EXT.offI=0;EXT.off=0;EXT.tsMode=-1;EXT.anc=0;EXT.trans=0;EXT.transN=0;}
function extFollow(on){on=on?1:0;if(EXT.on===on)return;EXT.on=on;extVide();}
function extSpp(v){EXT.pos=Math.max(0,v|0);EXT.posSet=1;}
function extStart(){if(!EXT.on)return;init();if(playing)stop();EXT.cont=0;EXT.n=0;extVide();EXT.wait=1;}
function extCont(){if(!EXT.on||playing)return;init();EXT.cont=1;EXT.n=0;extVide();EXT.wait=1;}
function extStop(){if(!EXT.on)return;EXT.wait=0;if(playing)stop();}
// la lecture part (ou repart) sur cette impulsion ; une position reçue par F2 avant le départ est prise en compte
function extRun(tp){
 if(!EXT.cont){prime();begin(tp);}
 if(EXT.posSet){master.tick=EXT.pos|0;EXT.posSet=0;}
 playing=1;master.next=tp;EXT.p0=master.tick;
 S.pat.t.forEach((T,i)=>resyncTrack(i));arpResync();
 clearInterval(timer);timer=setInterval(()=>sched(),25);sched();postClk();
}
// t = DOMHighResTimeStamp du pilote MIDI (performance.now) ; sans t : heure d'arrivée (ctx.currentTime), comportement d'avant.
function extPulse(t){
 if(!EXT.on||!ctx)return;
 // heure audio de la phase : l'horodatage du pilote est ramené sur ctx.currentTime. currentTime est rafraîchi par blocs (≈10 ms
 // ici) : « performance.now() − currentTime × 1000 » oscille donc ; on en garde le minimum récent, la vraie correspondance des
 // deux horloges (acquise sur les 16 premières impulsions, puis suivie à pas minuscules). Sans cela la conversion ajouterait
 // une gigue de plusieurs ms à chaque impulsion.
 const now=ctx.currentTime,perf=performance.now();let when,hasT=t!=null;
 if(hasT){const raw=perf-now*1000,B=EXT.offB;
  if(B.length<32)B.push(raw);else{B[EXT.offI]=raw;EXT.offI=(EXT.offI+1)%32;}
  let off=EXT.off;
  if(!off&&B.length>=16){off=Infinity;for(let i=0;i<B.length;i++){const v=B[i];if(v<off)off=v;}EXT.off=off;}
  else if(off){let m=Infinity;for(let i=0;i<B.length;i++){const v=B[i];if(v<m)m=v;}
   // la correspondance dérive très lentement : on la suit à pas minuscules (jamais de saut qui fausserait les intervalles)
   EXT.off=off+(m-off)*.002;off=EXT.off;}
  // avant que la correspondance soit connue : formule simple (l'heure d'arrivée audio sert de repli)
  when=off?clamp((t-off)/1000,now-.25,now+.05):clamp(now-(perf-t)/1000,now-.25,now+.05);
 }else when=now;
 // la conversion n'est fiable qu'une fois la correspondance acquise : l'historique de tempo et la phase attendent ce moment
 const pret=!hasT||!!EXT.off;
 // instant de référence du tempo : horodatage du pilote (monotone) quand il existe, sinon heure d'arrivée audio
 const at=hasT?t/1000:when;
 if(EXT.tsMode!==hasT){EXT.tsMode=hasT;EXT.per=[];EXT.err=[];EXT.lastAt=0;EXT.bpmSet=0;EXT.bpmE=0;EXT.anc=0;EXT.trans=0;EXT.transN=0;EXT.bpmB=0;}
 // plus d'une seconde sans impulsion (station arrêtée sans FC, câble) : on repart de l'historique, sans arrêter la lecture
 if(EXT.lastAt&&at-EXT.lastAt>1){EXT.per=[];EXT.err=[];EXT.lastAt=0;EXT.bpmSet=0;EXT.bpmE=0;EXT.anc=0;EXT.trans=0;EXT.transN=0;EXT.bpmB=0;}
 let pas=1;                                              // impulsions attendues depuis la précédente (2+ si une a été manquée)
 if(pret){
  // intervalle : doublons/rafales (<2 ms) et valeurs à plus de 30 % de la médiane écartés. Un intervalle de 2×, 3× ou 4× la
  // médiane signale une impulsion PERDUE : on avance d'autant le compteur de phase (sinon la cible de phase restait une
  // impulsion en retard, d'où ~20 ms d'écart permanent après chaque perte).
  if(EXT.lastAt){const d=at-EXT.lastAt,med=EXT.per.length>=3?extMed(EXT.per):0;
   if(d>=.002&&d<.5){
    if(med&&d>med*1.5){const m=Math.round(d/med);if(m>=2&&m<=4&&Math.abs(d-med*m)<=med*.3)pas=m;}
    if(!med||Math.abs(d-med)<=med*.3){EXT.per.push(d);if(EXT.per.length>24)EXT.per.shift();}}}
  EXT.lastAt=at;
  // tempo : moyenne des 24 derniers intervalles filtrés, arrondie à 0,05 BPM. Le bruit de gigue du pilote (±3 ms) ne doit pas
  // devenir un changement de tempo : on lisse (0,04 par impulsion). Un écart franc (>1,6 BPM) ouvre un suivi rapide (0,65 par
  // impulsion) qui saute d'abord la moitié de l'écart, jusqu'au retour à moins de 0,10 BPM : rapide à rattraper, calme ensuite.
  if(EXT.per.length>=24){const avg=EXT.per.reduce((a,b)=>a+b,0)/EXT.per.length,b=clamp(Math.round(60/(avg*24)*20)/20,20,420);
   if(!EXT.bpmSet)EXT.bpmE=b;
   else{const bAv=EXT.bpmB?EXT.bpmB+(b-EXT.bpmB)*.25:b;EXT.bpmB=bAv;
    if(EXT.trans){EXT.bpmE+=(bAv-EXT.bpmE)*.65;if(Math.abs(bAv-EXT.bpmE)<.1){if(++EXT.transN>=2)EXT.trans=0;}else EXT.transN=0;}
    else{EXT.bpmE+=(b-EXT.bpmE)*.04;if(Math.abs(b-S.bpm)>1.6){EXT.trans=1;EXT.transN=0;EXT.bpmE+=(bAv-EXT.bpmE)*.45;}}}
   const nb=clamp(Math.round(EXT.bpmE*20)/20,20,420);
   if(!EXT.bpmSet||Math.abs(nb-S.bpm)>.08){EXT.bpmSet=1;if(Math.abs(nb-S.bpm)>.0001)setBpm(nb);}}
 }
 if(EXT.wait){EXT.wait=0;extRun(when);EXT.n=1;return;}
 if(!playing)return;
 const n=EXT.n;EXT.n+=pas;
 if(n%6)return;
 if(!pret){EXT.anc=0;return;}
 const kk=master.tick+(when-master.next)/base16(),tgt=EXT.p0+n/6,d=kk-tgt;
 // première mesure fiable : on prend la phase telle quelle (la correspondance des horloges vient d'être acquise)
 if(!EXT.anc){EXT.anc=1;EXT.p0=Math.round(kk)-n/6;EXT.err=[];return;}
 // plus d'un quart de temps d'écart (d est en doubles croches) : impulsion manquée ou transport décalé → on ré-ancre, on ne saute pas
 if(Math.abs(d)>1){EXT.p0=Math.round(kk)-n/6;EXT.err=[];return;}
 // erreur en secondes, moyenne des 3 dernières mesures, zone morte 1,5 ms, correction bornée à ±1,5 ms par correction
 EXT.err.push(d*base16());if(EXT.err.length>3)EXT.err.shift();
 const e=EXT.err.reduce((a,b)=>a+b,0)/EXT.err.length;
 if(Math.abs(e)<=.0015)return;
 djShiftTransport(clamp(e*.5,-.0015,.0015));
}
/* TAMBOUR·5 — moteur · Tonalité : gammes, note racine, transposition.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ TONALITÉ ============================ */
// une note racine (0 = do … 11 = si) et une gamme ; à la lecture, chaque note des pistes mélodiques est ramenée sur la gamme
const TONAL=[{n:'Majeur',s:'MAJ',i:[0,2,4,5,7,9,11]},{n:'Mineur',s:'MIN',i:[0,2,3,5,7,8,10]},{n:'Mineur harm.',s:'MIN H',i:[0,2,3,5,7,8,11]},{n:'Dorien',s:'DOR',i:[0,2,3,5,7,9,10]},
 {n:'Phrygien',s:'PHRY',i:[0,1,3,5,7,8,10]},{n:'Lydien',s:'LYD',i:[0,2,4,6,7,9,11]},{n:'Mixolydien',s:'MIXO',i:[0,2,4,5,7,9,10]},{n:'Penta maj.',s:'PENT+',i:[0,2,4,7,9]},{n:'Penta min.',s:'PENT−',i:[0,3,5,7,10]},
 {n:'Blues',s:'BLUES',i:[0,3,5,6,7,10]},{n:'Hijaz',s:'HIJAZ',i:[0,1,4,5,7,8,10]},{n:'Japonaise',s:'JAP',i:[0,1,5,7,8]},{n:'Par tons',s:'TONS',i:[0,2,4,6,8,10]},{n:'Chromatique',s:'CHROM',i:[0,1,2,3,4,5,6,7,8,9,10,11]}];
const NOTES_FR=['DO','DO♯','RÉ','MI♭','MI','FA','FA♯','SOL','LA♭','LA','SI♭','SI'];
const TON=()=>{const p=S.pat;if(!p.ton)p.ton={on:0,root:0,sc:0,drums:1};return p.ton;};
// note la plus proche dans la gamme (à égalité : la plus grave)
// R = racine maîtresse de la piste (kv.mr) ; absente → racine globale de la séquence
function snapAbs(n,R){const T=TON();if(!T.on)return n;const sc=(TONAL[T.sc]||TONAL[0]).i,r=(R==null?T.root:R)|0,rel=n-r,o=Math.floor(rel/12),pc=rel-o*12;
 let best=0,bd=99;for(const d of sc.concat([12]))for(const x of[d,d-12]){const dd=Math.abs(pc-x);if(dd<bd){bd=dd;best=x;}}return r+o*12+best;}
const inKey=n=>{const T=TON();if(!T.on)return true;const sc=(TONAL[T.sc]||TONAL[0]).i,pc=((n-(T.root|0))%12+12)%12;return sc.includes(pc);};
// hauteur de base d'une piste de batterie (note MIDI, avec décimales)
function drumNote(i){const kv=S.kit.v[i];if(kv.type!='drum')return 60;const A=ALG[kv.algo],[lo,hi]=A.rg||[200,2000],f=lo*Math.pow(hi/lo,kv.p.tune);return 69+12*Math.log2(f/440);}
// accorde les batteries : leur hauteur de base passe sur la note de la gamme la plus proche (à la demande, annulable)
function tuneDrums(){if(!TON().on)return;for(let i=0;i<NV;i++){const kv=S.kit.v[i];if(kv.type!='drum'||ALG[kv.algo].mul)continue;
 const A=ALG[kv.algo],[lo,hi]=A.rg||[200,2000],m=snapAbs(Math.round(drumNote(i)),kv.mr),f=440*Math.pow(2,(m-69)/12);kv.p.tune=clamp(Math.log(f/lo)/Math.log(hi/lo));}applyParams();}
function setTonal(o){const T=TON();Object.assign(T,o||{});T.root=((T.root|0)%12+12)%12;T.sc=clamp(T.sc|0,0,TONAL.length-1);if(T.on&&T.drums&&o&&('root' in o||'sc' in o||'on' in o||'drums' in o))tuneDrums();emit({type:'ton'});return T;}
// note jouée par un pas : piste mélodique → gamme ; batterie → décalage ramené sur la gamme à partir de sa hauteur de base
// transposition de toute la séquence (pistes 5 à 8), en demi-tons ; avec la tonalité, la note racine suit
const TR=()=>S.pat.tr|0;
function transpose(d){d=Math.round(d)|0;const v=clamp(TR()+d,-48,48),dd=v-TR();if(!dd)return v;S.pat.tr=v;const T=TON();if(T.on&&dd%12)setTonal({root:T.root+dd});emit({type:'ton'});return v;}
// [PADS] piste qui joue une banque de pads au clavier (chaque note = un pad) : ses notes ne bougent ni avec la gamme ni avec la transposition
function noteFixe(kv){const md=MODS[kv.type];return !!(md&&md.fixe&&md.fixe(kv));}
function stepNote(i,kv,nt){if(KIND[i]!='drum'&&noteFixe(kv))return kv.root+nt;if(!TON().on)return KIND[i]=='drum'?nt:kv.root+nt+TR();
 if(KIND[i]=='drum'){if(!nt)return 0;const b=Math.round(drumNote(i));return snapAbs(b+nt,kv.mr)-b;}return snapAbs(kv.root+nt+TR(),kv.mr);}
/* TAMBOUR·5 — moteur · Aléatoire : sons et séquences au hasard.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ ALÉATOIRE ============================ */
const SCALES=[[0,3,5,7,10],[0,2,3,5,7,8,10],[0,2,4,7,9],[0,2,3,7,8]];
function applyRanges(i,r,keepBase,w){const kv=S.kit.v[i];const p=keepBase?kv.p:Object.assign(DEFS[kv.type](),{});
 for(const k in r){const x=STY.wval(r[k],k,w);if(k=='root'){kv.root=x;continue;}setByPath(p,k,x);}kv.p=p;}
function styles(i){const md=modOf(S.kit.v[i].type);if(md)return{styles:Object.keys(md.styles||{}).map(k=>({id:k,n:md.styles[k].n}))};const t=KIND[i];const m=t=='drum'?STY.DRUM:t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY;
 const o=Object.keys(m).map(k=>({id:k,n:m[k].n}));return t=='drum'?{styles:o,caracteres:Object.keys(STY.CHAR).map(k=>({id:k,n:STY.CHAR[k].n}))}:{styles:o};}
// style : clé du style (vide = un style au hasard) · w : élargissement des plages (1 = le style tel quel, 2+ = très varié mais reconnaissable)
function randStyle(i,style,ch,w){const kv=S.kit.v[i],t=kv.type;w=w||1.35;
 const md=modOf(t);if(md){if(md.random){const ks=Object.keys(md.styles||{});md.random(kv,style&&md.styles&&md.styles[style]?style:(ks.length?pick(ks):''),w,R);}pushParams(i);emit({type:'kit',v:i});return kv;}
 if(t=='drum'){STY.genDrum(kv,style,ch,ALG,w);applyParams();emit({type:'kit',v:i});return kv;}
 const M=t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY;if(!M[style])style=pick(Object.keys(M));
 if(t=='voix'){const s=STY.VSTY[style];applyRanges(i,s.r,false,w);
  if(kv.p.lang>0&&kv.p.lyric==0){const W=STY.WORDS[kv.p.lang];kv.p.text=Array.from({length:2+R()*3|0},()=>pick(W)).join(' ');}}
 else if(t=='animal'){const s=STY.ASTY[style],name=pick(s.pre);presetAnimal(i,name,true);
  const p=kv.p,j=(s.j||.25)*w;for(const k of['press','chaos','sweep','cap','touch','couple','q','detune','buzz','drift','dopplr','mouth','rough','air'])if(typeof p[k]=='number')p[k]=k=='sweep'||k=='hyst'?clamp(p[k]+(R()*2-1)*j*.4,-1,1):clamp(p[k]+(R()*2-1)*j*.3);
  p.rate*=Math.pow(2,(R()*2-1)*j);p.size=Math.round(p.size+(R()*2-1)*j*8);if(p.mode==0)p.fm=clamp(p.fm+(R()*2-1)*j*10,0,100);kv.style=style;}
 else if(t=='nappe'){const s=STY.NSTY[style];applyRanges(i,s.r,false,w);if(w>1.6){kv.p.chord=R()*15|0;kv.p.inv=R()*3|0;if(R()<.4)kv.p.spread=R();}}
 else{const s=STY.FSTY[style];const o=s.f();kv.p=Object.assign(DEFS.fm(),o);kv.p.ops=o.ops;if(s.root)kv.root=s.root;
  if(w>1.1){const f=w-1;for(const q of kv.p.ops){q.lvl=clamp(q.lvl*rr(1-.45*f,1+.45*f));q.d=Math.max(.01,q.d*Math.pow(2,(R()*2-1)*f*1.2));q.r=Math.max(.01,q.r*Math.pow(2,(R()*2-1)*f));q.det=clamp((q.det||0)+(R()*2-1)*6*f,-20,20);
   if(R()<.25*f)q.ratio=pick([.5,1,2,3,4,5,7,1.41,2.76,3.5]);if(R()<.2*f)q.fb=clamp((q.fb||0)+R()*.5);}kv.p.ops[0].lvl=Math.max(.6,kv.p.ops[0].lvl);kv.p.bright=clamp(rr(.7,1.4),.5,1.5);}}
 kv.style=style||'';pushParams(i);emit({type:'kit',v:i});return kv;}
function randFull(i,style,ch){const kv=S.kit.v[i],t=kv.type;
 if(modOf(t)){const md=modOf(t);if(md.random)md.random(kv,style||'',2.3,R);pushParams(i);emit({type:'kit',v:i});return kv;}
 if(t=='drum'){const fam=ALG[kv.algo].fam,st=style||(STY.DRUM[kv.style]?kv.style:STY.DRUM[fam]?fam:'');
  if(st)return randStyle(i,st,ch||(R()<.45?pick(Object.keys(STY.CHAR)):''),2.3);return randStyle(i,null,ch);}
 const M=t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY,st=style||(M[kv.style]?kv.style:'');
 if(st)return randStyle(i,st,null,2.3);
 const p=DEFS[t]();const u=(a,b)=>rr(a,b);
 if(t=='voix')Object.assign(p,{vowel:R(),vowel2:R(),talk:R(),shift:u(-1,1),buzz:R(),breath:R()*.8,reso:R(),rand:R(),lang:R()<.4?1+(R()*3|0):0,lyric:R()<.3?1+(R()*8|0):0,artic:R(),cons:R(),vmode:R()*4|0,uniN:2+(R()*4|0),uniDet:u(4,25),glide:R()<.4?u(0,.2):0,atk:u(.005,.3),rel:u(.1,1)});
 else if(t=='animal')Object.assign(p,{mode:R()*5|0,press:u(.4,1),chaos:R()*.6,size:Math.round(u(-12,12)),sweep:u(-1,1),rate:.05*Math.pow(800,R()),group:R()*14|0,temp:u(10,35),touch:R()*.5,couple:R()*.6,cap:R(),hyst:u(-1,1),fm:u(0,50),cgroup:R()<.4?R():0,click:R(),q:R(),detune:R()*.6,buzz:R(),drift:R(),dopplr:R(),mouth:R(),rough:R(),air:R()*.7});
 else if(t=='nappe')Object.assign(p,{eng:R()*4|0,chord:R()*15|0,inv:R()*3|0,spread:R()<.3?R():0,uni:1+(R()*8|0),det:u(0,35),width:R(),sub:R()<.4?R()*.6:0,mid:R()*.5,tex:R(),evo:R(),evoAmt:R(),fbreath:R()*.7,chorus:R()*.7,atk:u(.01,1.5),rel:u(.2,2.5),cut:200*Math.pow(70,R()),res:R()*.6,envAmt:u(-.3,.6),ftype:R()<.75?0:pick([1,2,5,6])});
 else{Object.assign(p,{alg:R()*8|0,bright:u(.5,1.5),ks:R()*.6});p.ops=p.ops.map(o=>op({ratio:pick([.5,1,1,2,3,4,5,7,1.41,2.76]),det:u(-10,10),lvl:u(.1,.9),a:R()<.8?.001:u(.01,.5),d:u(.05,2),s:R()*.8,r:u(.05,1),fb:R()<.4?R()*.7:0,vel:R()*.8,wave:R()<.7?0:R()*4|0}));p.ops[0].lvl=u(.7,1);}
 kv.p=p;kv.style='';pushParams(i);emit({type:'kit',v:i});return kv;}
// [interface] son tiré au hasard dans le style, rendu sans toucher la piste ni l'historique (son B du morphing)
function randClone(i,style,ch){const keep=clone(S.kit.v[i]);randStyle(i,style||S.kit.v[i].style||null,ch,1.7);const out=clone(S.kit.v[i]);S.kit.v[i]=keep;pushParams(i);applyParams();return out;}
function randKit(group,style,ch){const lo=group==1?4:0,hi=group==1?8:group==0?4:8;for(let i=lo;i<hi;i++)style?randStyle(i,style,ch):randFull(i);}
// motif aléatoire : chaque tirage choisit un caractère (grille, euclidien, épars, dense, cassé) et une densité très variable,
// pour que deux tirages ne se ressemblent pas ; les notes viennent de la gamme choisie (ou d'une gamme au hasard)
const FEEL=['grille','grille','euclide','epars','dense','casse'];
function euclid(k,n,rot){const a=[];for(let j=0;j<n;j++)a.push((Math.floor((j+1)*k/n)-Math.floor(j*k/n))?1:0);return a.map((_,j)=>a[((j+rot)%n+n)%n]);}
function tonalScale(){const T=TON();return T.on?(TONAL[T.sc]||TONAL[0]).i.slice():null;}
function genTrack(v,sc,dens,feel,genre){const T=S.pat.t[v];sc=sc||tonalScale()||pick(SCALES);dens=dens==null?rr(.4,1.6):dens;feel=feel||pick(FEEL);genre=genre||pick(GENRES);
 T.s=Array.from({length:64},newStep);const len=T.len,nt=k=>sc[((k%sc.length)+sc.length)%sc.length]+12*Math.floor(k/sc.length);
 const E=feel=='euclide'?euclid(Math.max(1,Math.round(len*rr(.12,v==3?.75:.5))),len,R()*len|0):null;
 const mot=Array.from({length:4},()=>R()*sc.length*1.6|0);// petite cellule mélodique répétée et variée
 const D=feel=='epars'?dens*.45:feel=='dense'?dens*1.7:feel=='casse'?dens*1.1:dens;
 for(let j=0;j<len;j++){const q=j%16,beat=q%4==0,e8=q%2==0,st=T.s[j];let p=0;
  if(E)p=E[j]?1:0;
  else switch(v){
   case 0:p=genre=='quatre'?(beat?1:q==14?.25:.06):genre=='casse'?([0,10].includes(q)?1:[3,6,11,14].includes(q)?.35:.06):genre=='lent'?(q==0?1:q==11?.6:.05):(q==0?1:beat?.5:e8?.2:.12);break;
   case 1:p=beat?.12:e8?.22:.18;break;
   case 2:p=genre=='lent'?(q==8?1:.05):(q==4||q==12)?.95:(q==14||q==7||q==9||q==15)?.25:.06;break;
   case 3:p=genre=='lent'?(e8?.6:.25):e8?.85:.5;break;
   case 4:p=beat?.25:.12;break;case 5:p=beat?.55:e8?.38:.28;break;case 6:p=beat?.1:.06;break;
   case 7:p=q==0?(j%32==0?1:.6):q==8?.18:0;break;}
  if(feel=='casse'&&R()<.25)p=1-p;
  if(R()>=Math.min(1,p*(E?1:D)))continue;st.on=1;
  if(v==0)st.acc=q==0&&R()<.6?1:0;
  else if(v==2){st.acc=(q==4||q==12)?1:0;st.pr=(q==4||q==12)?0:(R()<.5?2:0);st.rat=R()<.1?2:1;}
  else if(v==3){st.acc=q%4==2&&R()<.6?1:0;st.rat=R()<.12?pick([2,3,4]):1;st.pr=!e8&&R()<.35?pick([1,2]):0;}
  else if(v==1){st.nt=pick([0,0,3,5,7,-5,12]);st.rat=R()<.08?2:1;}
  else if(v==4){st.nt=nt(R()<.6?mot[j%4]:R()*sc.length*1.5|0);st.pr=R()<.3?2:0;st.gt=pick([1,1,2,3]);}
  else if(v==5){st.nt=nt(R()<.55?mot[(j>>1)%4]:R()*sc.length*1.3|0)+(R()<.15?-12:R()<.12?12:0);st.acc=beat&&R()<.5?1:0;st.gt=pick([.5,.8,1,2]);}
  else if(v==6){st.pr=R()<.5?2:0;st.gt=pick([1,2,4]);st.nt=R()<.4?nt(R()*sc.length|0):0;}
  else if(v==7){st.nt=pick([0,0,sc[2]||5,sc[3]||7,-(12-(sc[sc.length-1]||10))]);st.gt=q==0?pick([7.5,15.5]):3.5;}}
 if(!T.s.slice(0,len).some(x=>x.on)){const j=v==2&&len>4?4:v==6||v==4?(len>8?8:0):0;T.s[j].on=1;}}
const GENRES=['droit','quatre','casse','lent'];
const POLY=[16,16,16,12,8,6,5,7,10,32,24];
function genAll(poly,grp){const sc=tonalScale()||pick(SCALES),d=rr(.45,1.5),ge=pick(GENRES),fe=R()<.3?'euclide':null;for(let v=0;v<NV;v++){if(grp!=null&&Math.floor(v/4)!=grp)continue;const T=S.pat.t[v];if(poly)T.len=v==0?16:pick(POLY);genTrack(v,sc,d*rr(.65,1.4),fe||(R()<.6?'grille':pick(FEEL)),ge);T.mute=0;}if(poly)for(let i=0;i<NV;i++)resyncTrack(i);}
function doubleSeq(){for(let v=0;v<NV;v++){const T=S.pat.t[v],L=T.len;if(L>=64)continue;const nl=Math.min(64,L*2);for(let j=L;j<nl;j++)T.s[j]=clone(T.s[j-L]);
 if(T.au)for(const id in T.au){const a=T.au[id],q=a.length/64;for(let j=L*q;j<nl*q;j++)a[j]=a[j-L*q];}T.len=nl;}for(let i=0;i<NV;i++)resyncTrack(i);}
function clearAll(){for(let v=0;v<NV;v++)S.pat.t[v].s=Array.from({length:64},newStep);}
/* TAMBOUR·5 — moteur · Presets : animaux, voix, modules.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ PRESETS ============================ */
function presetAnimal(i,name,noPush){const kv=S.kit.v[i],pr=STY.APRE[name];if(!pr||kv.type!='animal')return false;const p=DEFS.animal();for(const k in pr){if(k=='root')kv.root=pr.root;else p[k]=pr[k];}kv.p=p;kv.preset=name;if(!noPush)pushParams(i);return true;}
function presetVoix(i,name){const kv=S.kit.v[i],pr=STY.VPRE[name];if(!pr||kv.type!='voix')return false;kv.p=Object.assign(DEFS.voix(),pr);kv.preset=name;pushParams(i);return true;}
function presets(kind){const m=modOf(kind);if(m)return Object.keys(m.presets||{});return kind=='animal'?Object.keys(STY.APRE):kind=='voix'?Object.keys(STY.VPRE):[];}
function presetModule(i,name){const kv=S.kit.v[i],m=modOf(kv.type),pr=m&&m.presets&&m.presets[name];if(!pr)return false;Object.assign(kv.p,clone(pr));kv.preset=name;pushParams(i);emit({type:'kit',v:i});return true;}
/* TAMBOUR·5 — moteur · MIDI du moteur : entrées, apprentissage, horloge.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ MIDI ============================ */
const midi={acc:null,status:'MIDI inactif',inputs:[],log:null,learn:null,
 async enable(){if(!navigator.requestMIDIAccess){midi.status='Web MIDI indisponible ici (Chrome, Edge, Opera : oui · Safari, iPad, iPhone : non)';return false;}
  try{midi.acc=await navigator.requestMIDIAccess({sysex:false});}catch(e){midi.status='Accès MIDI refusé ('+(e&&e.name||e)+')';return false;}
  midi.acc.onstatechange=midi.bind;midi.bind();midi.status='MIDI actif';return true;},
 bind(){if(!midi.acc)return;midi.inputs=[];midi.acc.inputs.forEach(inp=>{inp.onmidimessage=e=>midi.on(e.data,inp.name);midi.inputs.push(inp.name);});if(midi.log)midi.log('Entrées : '+(midi.inputs.join(', ')||'aucune'));},
 // routage : canal 10 = batterie GM ; mode 0 (Omni) → piste cible ; mode 1 → canal n = piste n
 route(ch,note){const M=S.midi;if(ch==M.drumCh&&NOTEMAP[note]!=null)return{i:NOTEMAP[note],gm:1};if(M.mode==1&&ch>=1&&ch<=NV)return{i:ch-1};return{i:M.target};},
 on(d,src){const st=d[0]&0xF0,ch=(d[0]&15)+1;if(midi.log)midi.log(`${src} · ch${ch} · ${[...d].map(x=>x.toString(16).padStart(2,'0')).join(' ')}`);
  if(!ctx)return;if(ctx.state!='running')ctx.resume();
  if(st==0x90&&d[2]>0){const r=midi.route(ch,d[1]),vel=Math.pow(d[2]/127,S.midi.vcurve);
   if(r.gm){if(KIND[r.i]=='drum')drumHit(r.i,ctx.currentTime,vel,null,0);else noteOn(r.i,S.kit.v[r.i].root,vel);}else noteOn(r.i,d[1],vel);return;}
  if(st==0x80||(st==0x90&&d[2]==0)){const r=midi.route(ch,d[1]);if(!r.gm)noteOff(r.i,d[1]);else if(KIND[r.i]!='drum')noteOff(r.i,S.kit.v[r.i].root);return;}
  const r=midi.route(ch,-1),i=r.i,kv=S.kit.v[i];
  if(st==0xE0){const v=((d[2]<<7)|d[1])/8192-1;post(i,{y:'pb',v:v*S.midi.pbr});return;}
  if(st==0xB0){const c=d[1],x=d[2]/127;
   if(midi.learn){midi.learn(c,x);return;}
   if(c==1)post(i,{y:'mw',v:x});else if(c==64)post(i,{y:'sus',v:x>=.5?1:0});
   else if(c==7){if(kv.type=='drum')setParam(i,'level',x);else setParam(i,'mix.level',x);}
   else if(c==74){if(kv.type=='drum')setParam(i,'cutoff',x);else setParam(i,'cut',20*Math.pow(1000,x));}
   else if(c==71){if(kv.type!='drum')setParam(i,'res',x*.95);}
   else if(c==120||c==123)allOff();}}};
/* TAMBOUR·5 — moteur · Métronome.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [interface] MÉTRONOME ============================ */
// mode 0 = arrêt, 1 = toujours, 2 = pendant l'enregistrement ; clic direct vers la sortie (ni effets ni export WAV), accent sur le 1er temps
const METRO={mode:0,vol:.6};let recFlag=0,CLK=null;
function clickBufs(){const mk=(f,len)=>{const n=Math.round(SR*len),b=ctx.createBuffer(1,n,SR),d=b.getChannelData(0);for(let i=0;i<n;i++){const t=i/SR;d[i]=Math.sin(2*Math.PI*f*t)*Math.exp(-t*90)*(i<24?i/24:1);}return b;};CLK=[mk(1200,.05),mk(2100,.06)];}
function click(t,acc){if(!ctx||!ctx.destination)return;if(!CLK)clickBufs();const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=CLK[acc?1:0];g.gain.value=METRO.vol*(acc?1:.7)*.8;s.connect(g);g.connect(ctx.destination);s.start(t);s.onended=()=>{s.disconnect();g.disconnect();};}
/* TAMBOUR·5 — moteur · Effets de jeu (STRAWBERRY / VANILLA).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [interface] EFFETS DE JEU ============================ */
const PFXN=['CRUSH','PITCH','REVERB','STUTTER','FILTER','REVERSE','DIRTY','COMPRESSOR','COMB','RING','CUTTER','TALKBOX','VIBROFLANGE','DUB','TEMPO DELAY','GATE'];
const PFX={on:Array(16).fill(0),x:Array(16).fill(.5)};
function pfxSet(k,on,x){k=k|0;if(k<0||k>15)return;const m={y:'fx',k};if(x!=null){PFX.x[k]=clamp(x);m.x=PFX.x[k];}if(on!=null){PFX.on[k]=on?1:0;m.on=PFX.on[k];}
 if(G&&G.pfx&&!O)G.pfx.port.postMessage(m);emit({type:'pfx',k});}
function pfxKill(){PFX.on.fill(0);if(G&&G.pfx&&!O)G.pfx.port.postMessage({y:'kill'});emit({type:'pfx',k:-1});}
/* TAMBOUR·5 — moteur · Aperçu d’un son (portrait de l’écran d’édition).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [interface] APERÇU D'UN SON (portrait pour l'écran d'édition) ============================ */
// batterie : rendu direct du coup ; synthés : une note de 0,7 s rendue hors ligne (n'interrompt pas la lecture)
// [stabilité] le code du worklet tourne aussi dans un Worker (compilé une seule fois) : un aperçu ne crée plus de contexte audio hors ligne,
// qui prenait le processeur au son en direct, et le rendu d'un coup de batterie ne bloque plus l'écran
let PVW=null,PVN=0;const PVQ=new Map();
function pvWorker(){if(PVW!==null)return PVW;PVW=false;
 try{if(typeof Worker=='undefined'||typeof Blob=='undefined')return PVW;
  const src='const D=('+TB_DRUM_DSP.toString()+')();const WS='+JSON.stringify(wkSrc())+';const REGS={};\n'+
   'function reg(sr){if(REGS[sr])return REGS[sr];self.sampleRate=sr;self.currentTime=0;self.currentFrame=0;'+
   'self.AudioWorkletProcessor=class{constructor(){this.port={postMessage(){},onmessage:null};}};const R={};self.registerProcessor=(n,c)=>{R[n]=c;};(0,eval)(WS);return REGS[sr]=R;}\n'+
   'function synth(d){const R=reg(d.sr),P=new R["tb-synth"]({processorOptions:{kind:d.kind,params:d.params,events:d.events}}),n=Math.ceil(d.sec*d.sr),o=new Float32Array(n),L=new Float32Array(128),Rr=new Float32Array(128),outs=[[L,Rr]],ins=[[]];'+
   'for(let i=0;i<n;i+=128){self.sampleRate=d.sr;self.currentTime=i/d.sr;self.currentFrame=i;L.fill(0);Rr.fill(0);P.process(ins,outs,{});const m=Math.min(128,n-i);for(let k=0;k<m;k++)o[i+k]=(L[k]+Rr[k])*.5;}return o;}\n'+
   'onmessage=e=>{const d=e.data;try{const o=d.y=="drum"?D.render(d.P,d.sr):synth(d);postMessage({id:d.id,o,sr:d.sr},[o.buffer]);}catch(err){postMessage({id:d.id,err:String(err&&err.message||err)});}};';
  const w=new Worker(URL.createObjectURL(new Blob([src],{type:'application/javascript'})));
  w.onmessage=e=>{const d=e.data,q=PVQ.get(d.id);if(!q)return;PVQ.delete(d.id);if(d.err){console.warn('aperçu (Worker) : '+d.err);PVW=false;q.fb();}else q.res({d:d.o,sr:d.sr});};
  w.onerror=e=>{PVW=false;for(const q of PVQ.values())q.fb();PVQ.clear();};PVW=w;}catch(e){PVW=false;}return PVW;}
async function preview(i,o={}){const kv=S.kit.v[i],sr=o.sr||22050,sec=o.sec||.7,pl=playerOf(i);
 if(pl&&pl.preview)return pl.preview(i,{sr,sec},API);
 const w=pvWorker();if(w){const nt=o.note||kv.root,id=++PVN,m=kv.type=='drum'?{id,y:'drum',sr,P:Object.assign({algo:kv.algo,mode:kv.mode,nt:0,q:S.quant},Object.fromEntries(RK.map(k=>[k,clamp(kv.p[k])])))}:
  {id,y:'synth',sr,sec,kind:kv.type,params:clone(kv.p),events:[{y:'on',n:nt,v:.85,t:0},{y:'off',n:nt,t:sec*.62}]};
  return new Promise((res,rej)=>{PVQ.set(id,{res,fb:()=>previewOld(i,{sr,sec,note:o.note}).then(res,rej)});w.postMessage(m);});}
 return previewOld(i,o);}
async function previewOld(i,o={}){const kv=S.kit.v[i],sr=o.sr||22050,sec=o.sec||.7;
 if(kv.type=='drum'){const P={algo:kv.algo,mode:kv.mode,nt:0,q:S.quant};for(const k of RK)P[k]=clamp(kv.p[k]);return{d:DSP.render(P,sr),sr};}
 const c=new OfflineAudioContext(1,Math.ceil(sec*sr),sr);await loadWorklet(c);const nt=o.note||kv.root;
 const nd=new AudioWorkletNode(c,'tb-synth',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{kind:kv.type,params:clone(kv.p),events:[{y:'on',n:nt,v:.85,t:0},{y:'off',n:nt,t:sec*.62}]}});
 nd.connect(c.destination);const b=await c.startRendering();return{d:b.getChannelData(0),sr};}
// morphing : réglages appliqués sans entrée d'historique (le geste se valide à la fin)
function morphSet(i,o){const kv=S.kit.v[i];if(!o||o.type!==kv.type)return;
 if(kv.type=='drum'){for(const k of['algo','mode','filt'])if(o[k]!=null)kv[k]=o[k];Object.assign(kv.p,o.p);}
 else{kv.p=o.p;if(o.mix)Object.assign(kv.mix,o.mix);if(o.root!=null)kv.root=o.root;pushParams(i);}
 if(o.fx)kv.fx=Object.assign(kv.fx||fxDef(),o.fx);applyParamsSoon();}
function hasNotes(i){const T=S.pat.t[i];for(let k=0;k<T.len;k++)if(T.s[k].on)return true;return false;}
/* TAMBOUR·5 — moteur · Rendu hors ligne, WAV, mesures.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ RENDU HORS LIGNE + WAV ============================ */
// TB.render(secondes, {pattern:true|false, fn:(api)=>{...}, sr}) → AudioBuffer. Aucun besoin d'interface.
async function render(sec,opt={}){const sr=opt.sr||48000,c=new OfflineAudioContext(2,Math.ceil(sec*sr),sr);await loadWorklet(c);
 const prevG=G,prevPlaying=playing,saveT=trk.map(r=>({...r})),saveM={...master},saveL={...lfoSt};
 const g=buildGraph(c);use(g);dmqRendu(g);O={ev:Array.from({length:NV},()=>[])};lfoSt.t=0;lfoSt.ph=0;
 try{applyParams();
  if(opt.pattern){begin(.05);playing=1;sched(sec);playing=prevPlaying;}
  if(opt.fn)opt.fn({noteOn:(i,n,v,t)=>noteOn(i,n,v,t),noteOff:(i,n,t)=>noteOff(i,n,t),hit:(i,t,v=1,nt=0)=>drumHit(i,t,v,null,nt),setParam:(i,k,v,t)=>setParam(i,k,v,t),post:(i,m)=>post(i,m)});
  for(let i=0;i<NV;i++)if(KIND[i]!='drum'&&!playerOf(i)){const ev=O.ev[i].slice().sort((a,b)=>a.t-b.t);mkNode(i,ev);}
  O=null;const buf=await c.startRendering();return buf;}
 finally{O=null;if(prevG)use(prevG);else{G=null;ctx=null;}trk.forEach((r,i)=>Object.assign(r,saveT[i]));Object.assign(master,saveM);Object.assign(lfoSt,saveL);}}
function wav(buf){const ch=buf.numberOfChannels,n=buf.length,sr=buf.sampleRate,b=new ArrayBuffer(44+n*ch*2),v=new DataView(b);let o=0;
 const w=s=>{for(let i=0;i<s.length;i++)v.setUint8(o++,s.charCodeAt(i));},u32=x=>{v.setUint32(o,x,true);o+=4;},u16=x=>{v.setUint16(o,x,true);o+=2;};
 w('RIFF');u32(36+n*ch*2);w('WAVE');w('fmt ');u32(16);u16(1);u16(ch);u32(sr);u32(sr*ch*2);u16(ch*2);u16(16);w('data');u32(n*ch*2);
 const D=[...Array(ch)].map((_,k)=>buf.getChannelData(k));for(let i=0;i<n;i++)for(let k=0;k<ch;k++){const x=Math.max(-1,Math.min(1,D[k][i]));v.setInt16(o,x<0?x*32768:x*32767,true);o+=2;}
 return new Blob([b],{type:'audio/wav'});}
function meter(){if(!G)return-120;const a=new Float32Array(G.an.fftSize);G.an.getFloatTimeDomainData(a);let s=0;for(const x of a)s+=x*x;return 10*Math.log10(s/a.length+1e-12);}
// [interface] analyse par piste : forme d'onde et niveau (dB) de la piste i
const SCB=new Float32Array(2048);
function scope(i,arr){if(!G||!G.V[i].scp)return null;const a=arr||SCB;G.V[i].scp.getFloatTimeDomainData(a);return a;}
function level(i){const a=scope(i);if(!a)return-120;let s=0;for(let k=0;k<a.length;k++)s+=a[k]*a[k];return 10*Math.log10(s/a.length+1e-12);}
// [interface] commande directe d'une piste synthé : 'pb' (demi-tons), 'mw' (0..1), 'sus' (0/1), 'all'
function ctl(i,y,v){if(KIND[i]=='drum')return;post(i,{y,v});}
function stats(buf){let pk=0,s2=0,nan=0,n=0;for(let k=0;k<buf.numberOfChannels;k++){const d=buf.getChannelData(k);for(let i=0;i<d.length;i++){const x=d[i];if(x!==x){nan++;continue;}const a=Math.abs(x);if(a>pk)pk=a;s2+=x*x;n++;}}
 return{peak:+pk.toFixed(3),rmsDb:+(10*Math.log10(s2/Math.max(1,n)+1e-12)).toFixed(1),nan};}
/* TAMBOUR·5 — moteur · Motifs par piste et chaîne.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [MOTIFS] MOTIFS PAR PISTE + CHAÎNE ============================ */
// T.slots : 64 motifs par piste ({ s: pas, len }), T.slot : dernier motif rangé ou rappelé, T.chain : 16 cases (numéro de motif 1–64, 0 = fin), T.chainOn.
// Les champs sont créés à la demande : les anciennes sauvegardes et les 16 séquences restent valables telles quelles.
function mfix(T){if(!Array.isArray(T.slots)||T.slots.length!==64)T.slots=Array.from({length:64},(_,k)=>(T.slots&&T.slots[k])||null);
 if(!Array.isArray(T.chain)||T.chain.length!==16)T.chain=Array.from({length:16},(_,k)=>(T.chain&&T.chain[k])|0);
 T.chainOn=T.chainOn?1:0;if(T.slot==null)T.slot=0;return T;}
const mk64=k=>{k=k|0;return k>=0&&k<64?k:-1;};
function motifStore(i,k){k=mk64(k);if(k<0)return false;const T=mfix(S.pat.t[i]);T.slots[k]={s:clone(T.s),len:T.len,div:T.div,mul:T.mul,mode:T.mode,kv:clone(S.kit.v[i])};T.slot=k;emit({type:'motif',v:i,k});return true;}   // [MATRICE 8×8] motif + son de la piste
function motifLoad(i,k){k=mk64(k);if(k<0)return false;const T=mfix(S.pat.t[i]),m=T.slots[k];if(!m)return false;
 T.s=Array.from({length:64},(_,j)=>m.s[j]?clone(m.s[j]):newStep());T.len=clamp(m.len|0||16,1,64);if(m.div!=null){T.div=m.div;T.mul=m.mul;T.mode=m.mode;}T.slot=k;
 if(m.kv&&(i<4)===(m.kv.type==='drum')){S.kit.v[i]=clone(m.kv);S.kit.v[i].fx=Object.assign(fxDef(),m.kv.fx||{});syncKinds();pushParams(i);applyParams();emit({type:'kit',v:i});}resyncTrack(i);emit({type:'motif',v:i,k});return true;}
function motifClear(i,k){k=mk64(k);if(k<0)return false;const T=mfix(S.pat.t[i]);T.slots[k]=null;emit({type:'motif',v:i,k});return true;}
function chainSet(i,a){const T=mfix(S.pat.t[i]);T.chain=Array.from({length:16},(_,j)=>clamp((a&&a[j])|0,0,64));emit({type:'motif',v:i});return T.chain.slice();}
function chainOnSet(i,on){const T=mfix(S.pat.t[i]);T.chainOn=on?1:0;trk[i].con=0;emit({type:'motif',v:i});return T.chainOn;}
function motifGet(i){const T=S.pat.t[i],sl=Array.isArray(T.slots)?T.slots:[];
 return{slots:Array.from({length:64},(_,k)=>{const m=sl[k];return m?{len:m.len,notes:m.s.slice(0,m.len).filter(x=>x&&x.on).length}:null;}),
  slot:T.slot|0,chain:Array.isArray(T.chain)?T.chain.slice():Array(16).fill(0),chainOn:T.chainOn?1:0,pos:chainLen(T)?trk[i].cp:-1};}
/* TAMBOUR·5 — moteur · Arpégiateur des pistes synthé (5 à 8).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [ARPÈGE] ARPÉGIATEUR ============================ */
// Réglages : S.kit.arp[i] = { on, mode, rate, oct, gate, latch } (défauts : arpDef, 02-defauts.js).
// Quand l'arpège d'une piste est allumé, les notes jouées en direct (clavier de l'écran, clavier MIDI, SMC) ne sonnent plus :
// elles forment l'accord que l'arpège égrène. Le séquenceur, lui, joue toujours ses pas normalement.
// Horloge : pendant la lecture, la grille du séquenceur (premier pas sur la division suivante, shuffle compris) ;
// à l'arrêt, une minuterie à part qui démarre à la première touche et s'arrête quand plus rien n'est tenu.
// MAINTIEN (latch) : l'accord reste après qu'on a lâché les touches ; la main suivante le remplace.
// Chaque note de l'arpège a son note-off (durée = vitesse × GATE).
const ARP_MODES=['HAUT','BAS','HAUT-BAS','BAS-HAUT','HASARD','CONVERGE','ORDRE JOUÉ','ACCORD'];
const ARP_RATES=[{n:'1/4',m:4},{n:'1/8',m:2},{n:'1/8T',m:4/3},{n:'1/16',m:1},{n:'1/16T',m:2/3},{n:'1/32',m:.5}];
const ARPS=Array.from({length:NV},()=>({held:[],vel:new Map(),keys:0,run:0,next:0,k:0}));
let arpTimer=null;
function arpCfg(i){if(!Array.isArray(S.kit.arp)||S.kit.arp.length!==NV)fixKit(S.kit);return S.kit.arp[i];}
function arpOn(i){return !O&&i>=4&&KIND[i]!=='drum'&&!!arpCfg(i).on;}
function arpDur(i){const C=arpCfg(i);return base16()*ARP_RATES[clamp(C.rate|0,0,ARP_RATES.length-1)].m;}
function arpClear(i){const A=ARPS[i];A.held=[];A.vel.clear();A.keys=0;A.run=0;}
// note jouée en direct : true si l'arpège la prend (elle ne sonne pas directement)
function arpNoteOn(i,n,vel){if(!arpOn(i))return false;const A=ARPS[i],C=arpCfg(i);
 if(C.latch&&A.keys===0){A.held=[];A.vel.clear();}
 A.keys++;if(!A.held.includes(n))A.held.push(n);A.vel.set(n,vel);
 if(!A.run)arpStart(i);return true;}
function arpNoteOff(i,n){if(!arpOn(i))return false;const A=ARPS[i];A.keys=Math.max(0,A.keys-1);
 if(!arpCfg(i).latch){const k=A.held.indexOf(n);if(k>=0)A.held.splice(k,1);A.vel.delete(n);}
 return true;}
function arpStart(i){if(!ctx)return;const A=ARPS[i],d=arpDur(i),now=ctx.currentTime+.01;A.run=1;
 if(playing){const g0=master.next-master.tick*base16(),k=Math.max(0,Math.ceil((now-g0)/d-1e-6));A.k=k;A.next=g0+k*d;}
 // à l'arrêt : premier pas 30 ms plus tard, pour qu'un accord plaqué (touches à quelques ms d'écart) soit pris en entier
 else{A.k=0;A.next=now+.03;}
 arpEnsure();}
// au départ de la lecture : les arpèges en cours se recalent sur la grille
function arpResync(){for(let i=4;i<NV;i++)if(ARPS[i].run)arpStart(i);}
// à l'arrêt, une minuterie fait tourner les arpèges qui ont des notes ; pendant la lecture, c'est sched() (11-transport.js)
function arpEnsure(){if(playing||arpTimer||!ARPS.some(A=>A.run))return;
 arpTimer=setInterval(()=>{if(!ctx||playing||!ARPS.some(A=>A.run)){clearInterval(arpTimer);arpTimer=null;return;}arpSched(ctx.currentTime+.1);},25);}
// notes du pas k : l'accord tenu (trié, ou dans l'ordre joué), étendu sur les octaves ; chaque note garde la vélocité de sa touche
function arpNotes(C,A){const ord=C.mode==6?A.held.slice():A.held.slice().sort((a,b)=>a-b),oc=clamp(C.oct|0,1,4),k=A.k;
 const base=ord.map(n=>({n,v:A.vel.get(n)||.8}));
 if(C.mode==7){const o=(k%oc)*12;return base.map(x=>({n:x.n+o,v:x.v}));}
 const L=[];for(let o=0;o<oc;o++)for(const x of base)L.push({n:x.n+12*o,v:x.v});
 const len=L.length;if(len<2)return L;let j;
 switch(C.mode|0){
  case 1:j=len-1-k%len;break;                                    // BAS
  case 2:{const c=2*len-2,p=k%c;j=p<len?p:c-p;break;}            // HAUT-BAS (sans répéter les extrêmes)
  case 3:{const c=2*len-2,p=k%c;j=p<len?len-1-p:p-len+1;break;}  // BAS-HAUT
  case 4:j=R()*len|0;break;                                      // HASARD
  case 5:{const p=k%len;j=p%2?len-1-(p>>1):p>>1;break;}          // CONVERGE (extérieur → intérieur)
  default:j=k%len;}                                              // HAUT, ORDRE JOUÉ
 return[L[j]];}
function arpSched(hz){for(let i=4;i<NV;i++){const A=ARPS[i];if(!A.run)continue;const C=arpCfg(i);
  if(!C.on||KIND[i]==='drum'||!A.held.length){A.run=0;continue;}
  let g=0;while(A.next<hz&&g++<64){const d=arpDur(i),r=C.rate|0;let t=Math.max(A.next,ctx.currentTime);
   // shuffle du séquenceur sur les pas impairs, pour les vitesses binaires (1/8, 1/16, 1/32)
   if(playing&&A.k%2===1&&(r===1||r===3||r===5))t+=(S.pat.shuf||0)*.5*d;
   const gd=Math.max(.015,d*clamp(C.gate,.05,1.5));
   // arp:1 : l'interface écrit ces notes dans les pas quand l'enregistrement tourne (vélocité et durée comprises)
   for(const x of arpNotes(C,A)){post(i,{y:'on',n:x.n,v:clamp(x.v),t});post(i,{y:'off',n:x.n,t:t+gd});emit({t,type:'on',v:i,n:x.n,arp:1,vel:clamp(x.v),g:gd});}
   A.k++;A.next+=d;}}}
// réglages : TB.arp.set(i, { on, mode, rate, oct, gate, latch })
function arpSet(i,o){const C=arpCfg(i);if(!o)return clone(C);
 if(o.on!=null)C.on=o.on?1:0;if(o.mode!=null)C.mode=clamp(o.mode|0,0,ARP_MODES.length-1);if(o.rate!=null)C.rate=clamp(o.rate|0,0,ARP_RATES.length-1);
 if(o.oct!=null)C.oct=clamp(o.oct|0,1,4);if(o.gate!=null)C.gate=clamp(+o.gate,.05,1.5);if(o.latch!=null)C.latch=o.latch?1:0;
 const A=ARPS[i];
 if(!C.on){if(A.run&&ctx)post(i,{y:'all'});arpClear(i);}
 else if(o.latch!=null&&!C.latch&&A.keys===0){A.held=[];A.vel.clear();}
 emit({type:'arp',v:i});return clone(C);}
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
/* TAMBOUR·5 — moteur · Sauvegarde : JSON, localStorage.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ SAUVEGARDE ============================ */
const KEY='tambour5.v1';
function toJSON(){bankFix();return JSON.stringify({format:'tambour5',version:1,bpm:S.bpm,quant:S.quant,kit:S.kit,pat:S.pat,midi:S.midi,bank:S.bank,slot:S.slot,bankNew:S.bankNew|0,bankKit:S.bankKit===0?0:1,launch:S.launch==null?2:S.launch,djfx:S.djfx||null,lay:S.lay||null,act:S.act||null});}
function load(str){const j=typeof str=='string'?JSON.parse(str):str;if(!j||!j.kit||!j.pat)throw new Error('Fichier invalide');S.bpm=j.bpm||120;S.quant=j.quant||0;S.kit=fixKit(j.kit);S.pat=j.pat;S.bank=j.bank||null;S.slot=j.slot==null?-1:j.slot;S.bankNew=j.bankNew|0;S.bankKit=j.bankKit===0?0:1;S.launch=j.launch==null?2:j.launch|0;S.lay=Array.isArray(j.lay)?j.lay:null;S.act=Array.isArray(j.act)?j.act:null;if(LIVE)actApply();if(Array.isArray(j.djfx)&&j.djfx.length===16){S.djfx=j.djfx;DJFX.slot=j.djfx.slice();}bankFix();pend=-1;if(j.midi)S.midi=Object.assign(S.midi,j.midi);pushAllParams();applyParams();commit();}
function save(){try{localStorage.setItem(KEY,toJSON());return true;}catch(e){return false;}}
function restoreLocal(){try{const s=localStorage.getItem(KEY);if(s){load(s);return true;}}catch(e){}return false;}
/* TAMBOUR·5 — moteur · Boucles audio : enregistrer 1 à 4 mesures du live, banque de boucles (IndexedDB), chargement dans une platine DJ.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [BOUCLES] ENREGISTREMENT À LA MESURE ============================ */
// Les mesures sont comptées par phrases de 4 depuis le départ de la lecture. L'enregistrement démarre UNE MESURE AVANT la fin de la phrase
// en cours (pré-roll) ; la boucle commence pile au début de la phrase suivante et dure 1 à 4 mesures. On enregistre aussi 1/8 de mesure
// après la fin : ces queues de son sont fondues sur le début de la boucle, qui se referme ainsi sans coupure.
// La boucle (WAV 16 bits + tempo, mesures, date) est rangée dans la banque (IndexedDB « tambour5 », magasin « boucles »).
const LOOP={node:null,st:0,meta:null,t0:0,t1:0,last:null,n:0};
function loopNode(){if(LOOP.node)return LOOP.node;if(!LIVE)return null;const c=LIVE.c,nd=new AudioWorkletNode(c,'tb-rec',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:'explicit'});
 const z=c.createGain();z.gain.value=0;LIVE.an.connect(nd);nd.connect(z);z.connect(c.destination);
 nd.port.onmessage=e=>{if(e.data.y==='done')loopDone(e.data.L,e.data.R).catch(x=>{LOOP.st=0;emit({type:'loop',st:0,err:String(x)});});};
 LOOP.node=nd;return nd;}
function loopRec(bars){if(!ctx||!playing)return{ok:false,err:'LANCEZ LA LECTURE'};if(LOOP.st)return{ok:false,err:'ENREGISTREMENT DÉJÀ EN COURS'};
 bars=clamp(bars|0,1,4);const sr=ctx.sampleRate,bar=16*base16(),g0=master.next-master.tick*base16(),now=ctx.currentTime;
 let k=Math.max(0,Math.ceil((now+.05-g0)/bar));while(k%4!==3)k++;          // k = 4e mesure de la phrase : le pré-roll
 const tPre=g0+k*bar,len=bars*bar,xf=bar/8;
 LOOP.meta={bars,bpm:S.bpm,sr,pre:Math.round(bar*sr),len:Math.round(len*sr),xf:Math.round(xf*sr)};
 const nd=loopNode();if(!nd)return{ok:false,err:'MOTEUR AUDIO ABSENT'};
 nd.port.postMessage({y:'go',t0:tPre,n:LOOP.meta.pre+LOOP.meta.len+LOOP.meta.xf+128});
 LOOP.st=1;LOOP.t0=tPre;LOOP.t1=tPre+bar+len+xf;emit({type:'loop',st:1});return{ok:true,start:tPre+bar,end:tPre+bar+len};}
function loopCancel(){if(LOOP.node)LOOP.node.port.postMessage({y:'stop'});LOOP.st=0;emit({type:'loop',st:0});}
// état : 0 libre · 1 en attente (pré-roll pas commencé) · 2 enregistre · 3 sauvegarde ; reste = secondes avant la fin
function loopState(){const now=ctx?ctx.currentTime:0;if(LOOP.st===1&&now>=LOOP.t0)LOOP.st=2;return{st:LOOP.st,wait:Math.max(0,LOOP.t0-now),left:Math.max(0,LOOP.t1-now),meta:LOOP.meta,last:LOOP.last};}
async function loopDone(Lr,Rr){LOOP.st=3;const M=LOOP.meta,n=M.len,b=ctx.createBuffer(2,n,M.sr);
 for(const[src,ch]of[[Lr,0],[Rr,1]]){const o=b.getChannelData(ch);for(let i=0;i<n;i++)o[i]=src[M.pre+i]||0;
  for(let i=0;i<M.xf;i++){const w=i/M.xf;o[i]=o[i]*w+(src[M.pre+n+i]||0)*(1-w);}}     // fondu des queues sur le début
 const ab=await wav(b).arrayBuffer(),d=new Date(),hh=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
 LOOP.n=(await loopCount())+1;
 const rec={name:'REC '+LOOP.n+' · '+M.bars+' MES · '+Math.round(M.bpm*10)/10+' BPM · '+hh,bars:M.bars,bpm:M.bpm,dur:n/M.sr,date:d.getTime(),wav:ab};
 const id=await idbPut(rec);LOOP.last={id,name:rec.name};LOOP.st=0;emit({type:'loop',st:0,id,name:rec.name});return id;}
// ---- banque (IndexedDB) ----
let IDB=null;
function idb(){if(IDB)return IDB;IDB=new Promise((ok,ko)=>{if(typeof indexedDB==='undefined'){ko(new Error('Stockage indisponible'));return;}
 const r=indexedDB.open('tambour5',2);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains('boucles'))db.createObjectStore('boucles',{keyPath:'id',autoIncrement:true});if(!db.objectStoreNames.contains('lib'))db.createObjectStore('lib',{keyPath:'id'});};
 r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error);});return IDB;}
function idbTx(mode,fn,store){const sn=store||'boucles';return idb().then(db=>new Promise((ok,ko)=>{const t=db.transaction(sn,mode),st=t.objectStore(sn),q=fn(st);t.oncomplete=()=>ok(q&&q.result);t.onerror=()=>ko(t.error);}));}
const idbPut=rec=>idbTx('readwrite',st=>st.add(rec));
const loopCount=()=>idbTx('readonly',st=>st.count()).catch(()=>0);
async function loopList(){const all=await idbTx('readonly',st=>st.getAll());return(all||[]).map(r=>({id:r.id,name:r.name,bars:r.bars,bpm:r.bpm,dur:r.dur,date:r.date})).sort((a,b)=>b.date-a.date);}
const loopGet=id=>idbTx('readonly',st=>st.get(id));
const loopDel=id=>idbTx('readwrite',st=>st.delete(id));
// charge une boucle de la banque dans une platine : tempo exact, premier temps au début, boucle sur toute la durée
async function loopToDeck(k,id){const r=await loopGet(id);if(!r)return null;return djLoad(k,r.wav.slice(0),r.name,{bpm:r.bpm,b0:0,loop:1});}
/* TAMBOUR·5 — moteur · Module DJ : 2 platines (morceau, forme d'onde, BPM), crossfader, pads (hot cue, boucle, roll), SYNC, vinyle timecode.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [DJ] PLATINES ============================ */
// Platine A = 0, B = 1. Le son : nœud tb-deck (synthe-worklet.js) → volume → crossfader → master (avec les pistes de TAMBOUR).
// Source INTERNE (▶ et pitch) ou VINYLE (timecode sur l'entrée audio : la platine USB donne la vitesse et le sens, donc le scratch).
// Au chargement : forme d'onde en 3 bandes (graves, médiums, aigus : couleurs à la Serato), BPM et premier temps (grille des temps).
// SYNC (par platine) : la platine suit le tempo et les temps de TAMBOUR, aussi au vinyle (correction de vitesse, le scratch reste libre).
// TAMBOUR SUIT A ou B : le séquenceur prend le tempo de la platine (vitesse du vinyle comprise) et se cale sur ses temps.
const DJ_BPS=150;                                        // colonnes de forme d'onde (et d'analyse) par seconde
const DJ_LOOPS=[1/8,1/4,1/2,1,2,4,8,16],DJ_ROLLS=[1/32,1/16,1/8,1/4,1/2,1,2,4];   // longueurs des pads BOUCLE et ROLL, en temps
const DJ_QUANTS=[0,1,4,8,16];                             // quantisation (en temps) : NON, 1 temps, 1 mesure, 2 mesures, 4 mesures
const DJ_QN=['NON','1 TEMPS','1 MESURE','2 MESURES','4 MESURES'];
const djNew=()=>({node:null,vg:null,xg:null,name:'',sr:48000,n:0,dur:0,bpm:0,b0:0,b0a:0,bpa:0,bara:0,confa:0,bar:0,barConf:0,
 conf:0,alt:null,wf:null,pos:0,sp:0,tc:0,hz:0,lev:0,ref:0,t:0,
 src:0,thru:null,fx:0,dry:null,fxs:null,play:0,pitch:0,vl:1,sync:0,syncM:1,quant:1,cue:0,cues:Array(8).fill(null),pm:0,loop:null,roll:null,corr:1,ss:0,rate:1,dq:null,phc:0});
const DJ={d:[djNew(),djNew()],xf:.5,curve:1,cut:1,ham:0,kbT:5,range:.08,follow:-1,inp:null,stream:null,ch:0,f0:1000,dir:1,timer:null,cal:null,lastBpm:0,clk:null,dirLock:0};
const SYN={link:0,midi:0};                               // qui commande le tempo : Ableton Link, horloge MIDI externe, ou TAMBOUR
const synOwner=()=>SYN.link?'link':SYN.midi?'midi':'';
function synSet(nom,on){if(nom!=='link'&&nom!=='midi')return;const v=on?1:0;if(SYN[nom]===v)return;SYN[nom]=v;emit({type:'sync'});}
const djBeat=D=>D.bpm>0?60/D.bpm:.5;                    // durée d'un temps, en secondes du morceau
const djNow=D=>D.n?clamp(D.pos/D.sr+(ctx?ctx.currentTime-D.t:0)*D.sp*(D.t?1:0),0,D.dur):0;   // position estimée maintenant (s)
const djMult=D=>D.syncM||1;                             // interprétation en cours : 1, 2 (double temps) ou ½ (demi-temps)
const djMatch=D=>TB_SYNC.tempoMatch(S.bpm,D.bpm,DJ.range);   // interprétation qui demande le moins de changement de vitesse
const djTempo=D=>D.bpm?D.bpm*Math.abs(D.src===1?D.ss*(D.corr||1):D.sp)*djMult(D):0;   // tempo réellement entendu (BPM)
const djAimant=(k,t)=>{const D=DJ.d[k];return D.bpm>0?TB_SYNC.aimant(t,D.bpm,D.b0,D.bar,D.quant):t;};
const djDebut=D=>TB_SYNC.debut(D.bpm,D.b0,D.bar);       // temps du début de mesure de la grille
function djSend(k,o){const D=DJ.d[k];if(D.node)D.node.port.postMessage({y:'set',o});}
function djRate(k){const D=DJ.d[k];const b=D.sync&&D.bpm?djMatch(D).ratio:1+D.pitch;return b*(1+(D.bend||0));}
// la PLL de phase (dans le fil audio, tb-deck) n'est active que si la platine doit suivre TAMBOUR : pas pendant un bend
// manuel, et pas sur une boucle plus courte qu'un temps (la position y saute à chaque tour)
function djPll(D){if(!D.sync||!(D.bpm>0)||!D.n||D.bendS)return 0;
 if(D.loop){const lb=(D.loop.b-D.loop.a)/djBeat(D);if(!(Math.abs(lb-Math.round(lb))<.01))return 0;}return 1;}
function djGridSend(k){const D=DJ.d[k];if(D.node)D.node.port.postMessage({y:'grid',bpm:D.bpm,b0:D.b0,mult:djMult(D)});}
function djSyncSend(k){const D=DJ.d[k];if(D.node)D.node.port.postMessage({y:'sync',on:djPll(D)});}
// horloge du transport pour les platines (PLL de phase dans le fil audio) : temps de grille = (currentTime − t0) × bpm/60
// (DJ.clk garde la dernière horloge POSTÉE : diagnostic lisible par l'interface et les essais)
function postClkDj(){if(!ctx)return;const run=playing?1:0,t0=run?master.next-master.tick*base16():ctx.currentTime;
 DJ.clk={bpm:S.bpm,t0,run,at:ctx.currentTime};
 for(let k=0;k<2;k++){const D=DJ.d[k];if(D.node)D.node.port.postMessage({y:'clk',run,bpm:S.bpm,t0});}}
function djNode(k){if(!DJ_ON)return null;const D=DJ.d[k];if(D.node)return D.node;if(!ctx||!LIVE)return null;const c=LIVE.c;
 const nd=new AudioWorkletNode(c,'tb-deck',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',channelInterpretation:'discrete'});
 const vg=c.createGain(),xg=c.createGain(),th=c.createGain();th.gain.value=0;nd.connect(vg);th.connect(vg);vg.connect(xg);const dry=c.createGain(),fxs=c.createGain();fxs.gain.value=0;xg.connect(dry);dry.connect(LIVE.djb||LIVE.sum);xg.connect(fxs);if(LIVE.djfxIn)fxs.connect(LIVE.djfxIn);D.thru=th;D.dry=dry;D.fxs=fxs;
 nd.port.onmessage=e=>{const m=e.data;if(m.y==='st'){D.pos=m.pos;D.sp=m.sp;D.tc=m.tc;D.hz=m.hz;D.lev=m.lev;D.ref=m.ref;D.q=m.q|0;D.t=m.t;if(m.dq!=null)D.dq=m.dq;if(m.phc!=null)D.phc=m.phc;}
  else if(m.y==='end'){D.play=0;emit({type:'dj',k,end:1});}};
 D.node=nd;D.vg=vg;D.xg=xg;vg.gain.value=D.vl;
 nd.port.postMessage({y:'set',o:{f0:DJ.f0,dir:DJ.dir,src:D.src===1?1:0,rate:djRate(k),corr:D.corr,play:D.play,ist:DJ.inst==null?1:DJ.inst}});
 djGridSend(k);djSyncSend(k);postClkDj();
 if(DJ.inp)djWire(k);djXf();
 if(!DJ.timer)DJ.timer=setInterval(djTick,25);
 return nd;}
// ---- chargement et analyse d'un morceau ----
async function djLoad(k,ab,name,opt){if(!DJ_ON)return null;await init();const D=DJ.d[k];opt=opt||{};
 const tok=D.an=(D.an||0)+1;                            // un chargement plus récent sur CETTE platine annule l'analyse du précédent
 const buf=await ctx.decodeAudioData(ab);
 if(tok!==D.an)return null;
 const A=await djAnalyse(buf,!!opt.bpm);
 if(tok!==D.an)return null;
 if(opt.bpm){A.bpm=Math.round(opt.bpm*100)/100;A.b0=opt.b0||0;A.conf=1;A.bar=0;A.barConf=0;A.alt=null;}   // boucle de TAMBOUR : tempo connu exactement
 const L=new Float32Array(buf.getChannelData(0)),R=buf.numberOfChannels>1?new Float32Array(buf.getChannelData(1)):null;
 djNode(k);if(D.node)D.node.port.postMessage({y:'load',L,R,sr:buf.sampleRate},R?[L.buffer,R.buffer]:[L.buffer]);
 Object.assign(D,{name:name||'',sr:buf.sampleRate,n:buf.length,dur:buf.duration,bpm:A.bpm,b0:A.b0,b0a:A.b0,bpa:A.bpm,bara:A.bar||0,confa:A.conf||0,
  bar:A.bar||0,barConf:A.barConf||0,conf:A.conf||0,alt:A.alt||null,wf:A.wf,pos:0,t:0,play:0,cue:A.b0,cues:Array(8).fill(null),loop:null,roll:null,ss:0,corr:1,rate:djRate(k),syncM:1,dq:null});
 djGridSend(k);djSyncSend(k);
 djSend(k,{play:0,rate:djRate(k)});
 if(opt.loop){D.loop={i:-1,a:0,b:buf.duration};D.node.port.postMessage({y:'loop',a:0,b:buf.length});}
 emit({type:'dj',k,load:1});
 return{bpm:A.bpm,b0:A.b0,dur:buf.duration,conf:A.conf,bar:A.bar,alt:A.alt};}
// forme d'onde (RMS par bande, 150 colonnes/s) ; BPM : courbe d'attaques → TB_SYNC.tempo (www/moteur/dj-sync.js).
// sauter : le tempo est déjà connu (boucle de TAMBOUR) — on ne fait alors que la forme d'onde, bien plus vite.
async function djAnalyse(buf,sauteur){const sr=buf.sampleRate,L=buf.getChannelData(0),R=buf.numberOfChannels>1?buf.getChannelData(1):L,n=L.length,hop=Math.max(1,Math.round(sr/DJ_BPS)),nb=Math.ceil(n/hop);
 const lo=new Float32Array(nb),mi=new Float32Array(nb),hi=new Float32Array(nb);
 const a1=1-Math.exp(-2*Math.PI*200/sr),a2=1-Math.exp(-2*Math.PI*2500/sr);let z1=0,z2=0;
 for(let b=0;b<nb;b++){let sl=0,sm=0,sh=0;const i0=b*hop,e=Math.min(n,i0+hop);
  for(let i=i0;i<e;i++){const x=(L[i]+R[i])*.5;z1+=a1*(x-z1);z2+=a2*(x-z2);const m=z2-z1,hh=x-z2;sl+=z1*z1;sm+=m*m;sh+=hh*hh;}
  const c=Math.max(1,e-i0);lo[b]=Math.sqrt(sl/c);mi[b]=Math.sqrt(sm/c);hi[b]=Math.sqrt(sh/c);
  if((b&8191)===8191)await new Promise(r=>setTimeout(r,0));}
 // couleurs : chaque bande ramenée à son 99e centile, sur 0..255
 const q99=a=>{const s=Float32Array.from(a.filter((_,i)=>i%7===0)).sort();return s[Math.floor(s.length*.99)]||1e-9;};
 const u8=(a,m)=>{const o=new Uint8Array(a.length);for(let i=0;i<a.length;i++)o[i]=Math.min(255,a[i]/m*255);return o;};
 const tot=new Float32Array(nb);for(let b=0;b<nb;b++)tot[b]=lo[b]+mi[b]+hi[b];
 const wf={n:nb,lo:u8(lo,q99(lo)),mi:u8(mi,q99(mi)),hi:u8(hi,q99(hi)),a:u8(tot,q99(tot))};
 // attaques : montée du log de l'énergie, graves comptés davantage (grosse caisse), moyenne locale retirée
 const on=new Float32Array(nb);let pl=0,pm=0;
 for(let b=0;b<nb;b++){const el=Math.log(1e-5+lo[b]),em=Math.log(1e-5+mi[b]+hi[b]);on[b]=Math.max(0,el-pl)*1.6+Math.max(0,em-pm);pl=el;pm=em;}
 {const W=Math.round(DJ_BPS*.5),c=new Float32Array(nb+1);for(let b=0;b<nb;b++)c[b+1]=c[b]+on[b];for(let b=0;b<nb;b++){const a=Math.max(0,b-W),z=Math.min(nb,b+W);on[b]=Math.max(0,on[b]-(c[z]-c[a])/(z-a));}}
 // tempo, premier temps, confiance, temps fort et alternative ½/×2 : calcul pur (www/moteur/dj-sync.js), testé à part
 const T=sauteur?{bpm:0,b0:0,conf:0,bar:0,barConf:0,alt:null}:await TB_SYNC.tempo(on,DJ_BPS);
 return{wf,bpm:T.bpm,b0:T.b0,conf:T.conf,bar:T.bar,barConf:T.barConf,alt:T.alt};}
// ---- crossfader et volumes ----
// courbe 0 = DOUCE (puissance constante) · 1 = SCRATCH (coupure franche dans les 3 derniers % de chaque côté)
// sources : 0 MORCEAU (lecture interne), 1 VINYLE (timecode), 2 THRU (le son de l'entrée tel quel : un vrai disque), 3 TAMBOUR (le live)
// HAMSTER : le crossfader est inversé. TAMBOUR sur une platine : son niveau suit le côté de cette platine et son volume.
const djW=()=>.03+.97*(1-DJ.cut)*(1-DJ.cut);   // largeur de la coupure : 0,03 (SCRATCH, cut 1) à 1 (cut proche de 0)
function djXf(){const x=clamp(DJ.ham?1-DJ.xf:DJ.xf),g=DJ.curve?[clamp((1-x)/djW()),clamp(x/djW())]:[Math.cos(x*Math.PI/2),Math.sin(x*Math.PI/2)],tc=DJ.curve?.0015:.01;
 let tm=1;DJ.d.forEach((D,k)=>{if(D.src===3)tm=g[k]*D.vl*D.vl;if(D.xg)sp(D.xg.gain,D.src===3?0:g[k],tc);if(D.vg)sp(D.vg.gain,D.vl*D.vl,.01);if(D.thru)sp(D.thru.gain,D.src===2?1:0,.01);});
 DJ.d.forEach(D=>{if(D.dry){sp(D.dry.gain,D.fx?0:1,.01);sp(D.fxs.gain,D.fx?1:0,.01);}});
 if(LIVE&&LIVE.tam){sp(LIVE.tam.gain,tm,tc);const tf=DJ.d.some(D=>D.src===3&&D.fx)?1:0;if(LIVE.tfx){sp(LIVE.tfx.gain,tf,.01);sp(LIVE.tdry.gain,1-tf,.01);}}}
// bouton FX d'une platine : sa source (morceau, vinyle, THRU ou TAMBOUR) passe par les effets STRAWBERRY / VANILLA
function djFx(k,on){const D=DJ.d[k];D.fx=on==null?(D.fx?0:1):(on?1:0);if(!D.node)djNode(k);djXf();emit({type:'dj',k});}
// ---- transport de chaque platine ----
// q = 1 : le point d'arrivée est aimanté sur la grille (quantisation) ; q = 0 : au doigt, exactement (glissé sur la forme d'onde)
function djSeek(k,sec,q){const D=DJ.d[k];if(!D.n)return;sec=clamp(sec,0,D.dur);if(q)sec=djAimant(k,sec);D.pos=sec*D.sr;D.t=ctx?ctx.currentTime:0;if(D.node)D.node.port.postMessage({y:'seek',p:sec*D.sr});}
function djPlay(k,on){const D=DJ.d[k];if(!D.n)return;D.play=on==null?(D.play?0:1):(on?1:0);djSend(k,{play:D.play,rate:djRate(k)});djSyncSend(k);emit({type:'dj',k});}
// CUE : à l'arrêt, pose le point de cue ici (aimanté sur la grille) ; en lecture (ou au vinyle), revient au point de cue
function djCue(k){const D=DJ.d[k];if(!D.n)return;
 // vinyle : le disque ne se déplace pas par logiciel, CUE pose le point à la position de l'aiguille
 if(D.src===1){D.cue=djAimant(k,djNow(D));}
 else if(D.src===0&&!D.play){D.cue=djAimant(k,djNow(D));}else{djSeek(k,D.cue);if(D.src===0)djPlay(k,0);}emit({type:'dj',k});}
function djSrc(k,s){const D=DJ.d[k];s=clamp(s|0,0,3);if(s===3)DJ.d.forEach((E,j)=>{if(j!==k&&E.src===3)E.src=0;});D.src=s;if(D.src)D.play=0;if(s===3&&D.pm<3)D.pm=3;if(!D.node)djNode(k);
 if(D.sync&&D.bpm){const M=djMatch(D);D.syncM=M.mult;if(s===1)D.corr=M.ratio;else D.corr=1;}else D.corr=1;
 djSend(k,{src:D.src===1?1:0,play:D.play,rate:djRate(k),corr:D.corr});djGridSend(k);djSyncSend(k);djXf();emit({type:'dj',k});djAuto();}
function djHam(on){DJ.ham=on==null?(DJ.ham?0:1):(on?1:0);djXf();emit({type:'dj'});}
function djPitch(k,p){const D=DJ.d[k];D.pitch=clamp(p,-DJ.range,DJ.range);djSend(k,{rate:djRate(k)});}
function djSync(k,on){const D=DJ.d[k];D.sync=on==null?(D.sync?0:1):(on?1:0);if(D.sync&&DJ.follow===k)DJ.follow=-1;
 if(D.sync&&D.bpm){const M=djMatch(D);D.syncM=M.mult;if(D.src===1)D.corr=M.ratio;}
 if(!D.sync){D.corr=1;D.syncM=1;djSend(k,{corr:1});}
 djSend(k,{rate:djRate(k)});djGridSend(k);djSyncSend(k);emit({type:'dj',k});}
function djFollow(k){DJ.follow=k===DJ.follow||k==null||k<0?-1:k;if(DJ.follow>=0&&DJ.d[DJ.follow].sync)djSync(DJ.follow,0);emit({type:'dj',k:DJ.follow});}
// ---- grille et quantisation ----
// quantisation (DJ_QUANTS) : 0 NON · 1 UN TEMPS · 2 UNE MESURE · 3 DEUX MESURES · 4 QUATRE MESURES
function djQuant(k,i){const D=DJ.d[k];i=clamp(i|0,0,4);D.quant=DJ_QUANTS[i];emit({type:'dj',k});}
// temps fort de la mesure : on le décale d'un temps (dir = +1 ou −1) sans toucher au son
function djSetBar(k,dir){const D=DJ.d[k];if(!D.n||!(D.bpm>0))return;D.bar=(((D.bar||0)+(dir||1))%4+4)%4;djGridSend(k);emit({type:'dj',k});}
// marqueur de début : le point de lecture devient le premier temps fort d'une mesure (la grille repart de là).
// On l'aimante sur le TEMPS le plus proche (pas sur la quantisation, qui décale de plusieurs mesures).
function djStart(k){const D=DJ.d[k];if(!D.n)return;const t=D.bpm>0?TB_SYNC.aimant(djNow(D),D.bpm,D.b0,D.bar,1):djNow(D);D.b0=Math.max(0,t);D.bar=0;D.conf=1;djGridSend(k);emit({type:'dj',k,grid:1});}
// retour à la grille trouvée à l'analyse (le marqueur manuel est perdu)
function djGridReset(k){const D=DJ.d[k];if(!D.n)return;D.bpm=D.bpa;D.b0=D.b0a;D.bar=D.bara;D.conf=D.confa;djGridSend(k);emit({type:'dj',k,grid:1});}
// changer l'interprétation du tempo (×½ ou ×2) en gardant le temps fort à la même place
function djTempoX(k,sens){const D=DJ.d[k];if(!D.n||!(D.bpm>0))return;const o=TB_SYNC.octave(D.bpm,D.b0,D.bar,sens);
 if(!(o.bpm>=40&&o.bpm<=250))return;D.bpm=o.bpm;D.b0=o.b0;D.bar=o.bar;D.conf=1;
 if(D.sync){const M=djMatch(D);D.syncM=M.mult;if(D.src===1)D.corr=M.ratio;}
 djSend(k,{rate:djRate(k),corr:D.corr});djGridSend(k);djSyncSend(k);emit({type:'dj',k,grid:1});}
// ce que l'interface montre de la grille (position courante, numéro de mesure, confiance, alternative)
function djGrid(k){const D=DJ.d[k];if(!D.n)return null;const bt=djBeat(D),d0=djDebut(D),n=bt>0?Math.floor((djNow(D)-d0)/bt+1e-9):0;
 return{bpm:D.bpm,b0:D.b0,bar:D.bar||0,debut:d0,beat:bt,conf:D.conf||0,barConf:D.barConf||0,alt:D.alt||null,quant:D.quant||0,mult:djMult(D),n,mesure:bt>0?Math.floor(n/4)+1:0,dans:bt>0?((n%4)+4)%4:0,auto:{bpm:D.bpa,b0:D.b0a,bar:D.bara||0}};}
// ---- pads (8 par platine) : mode 0 = HOT CUE, 1 = BOUCLE, 2 = ROLL ----
// pads 3 PATTERNS (16 = les 16 patterns du song, lancés selon LANCEMENT), 4 CLAVIER (16 notes de la gamme sur la piste DJ.kbT ; tenues, elles nourrissent l'arpège),
// 5 FX (16 = les 16 effets de jeu de TAMBOUR, toucher = allumer / éteindre)
function djPadT(k,i,on){const D=DJ.d[k];if(i<0||i>15)return;
 if(D.pm===3){if(on!==false)loadSlot(i,false);}
 else if(D.pm===4){const T=TON(),sc=(T.on?TONAL[T.sc]||TONAL[0]:TONAL[0]).i,d=(3-(i>>2))*4+(i&3),tr=DJ.kbT|0,kv=S.kit.v[tr];
  const nt=((kv&&kv.root)||48)+12*Math.floor(d/sc.length)+sc[d%sc.length];
  if(KIND[tr]==='drum'){if(on!==false&&ctx)drumHit(tr,ctx.currentTime,1,null,nt-48);}else if(on===false)noteOff(tr,nt);else noteOn(tr,nt,1);}
 else if(D.pm===5){if(on!==false)pfxSet(i,!PFX.on[i]);}
 emit({type:'dj',k});}
function djPad(k,i,on){const D=DJ.d[k];if(D.pm===6)return;if(D.pm>=3){djPadT(k,i,on);return;}if(!D.n||i<0||i>7)return;const now=djNow(D),bt=djBeat(D);
 if(D.pm===0){if(on===false)return;
  // hot cue : posé aimanté sur la grille (si QUANT n'est pas NON) ; saut immédiat au doigt.
  // Avec SYNC, on saute sur le temps de la grille qui EST EN PHASE avec TAMBOUR (comme Serato) : la platine reste calée,
  // au lieu de laisser la PLL rattraper pendant plusieurs secondes.
  if(D.cues[i]==null)D.cues[i]=djAimant(k,now);
  else{let t=D.cues[i];if(D.sync&&D.bpm&&playing&&ctx){const g0=master.next-master.tick*base16(),tb=4*base16(),phT=(ctx.currentTime-g0)/tb,bt=djBeat(D),m=djMult(D);
    const base=D.b0+(((phT/m)%1+1)%1)*bt;t=base+Math.round((t-base)/bt)*bt;}
   djSeek(k,t);if(D.src===0&&!D.play)djPlay(k,1);if(D.src===0)djSyncSend(k);emit({type:'dj',k});}}
 else if(D.pm===1){if(on===false)return;
  if(D.loop&&D.loop.i===i){D.loop=null;D.node.port.postMessage({y:'loop'});}
  else{const L=DJ_LOOPS[i]*bt,q=Math.min(L,bt),a=Math.max(0,D.b0+Math.floor((now-D.b0)/q+1e-6)*q);D.loop={i,a,b:a+L};D.node.port.postMessage({y:'loop',a:a*D.sr,b:(a+L)*D.sr});}
  djSyncSend(k);}
 else{// ROLL : boucle tant que le pad est tenu, puis la lecture reprend là où elle serait arrivée (glissement)
  if(on!==false){const L=DJ_ROLLS[i]*bt,q=Math.min(L,bt/4),a=Math.max(0,D.b0+Math.floor((now-D.b0)/q+1e-6)*q);
   D.roll={i,t0:ctx.currentTime,p0:now,v:D.src===1?(D.ss||1):D.play?djRate(k):0};D.loop={i,a,b:a+L,roll:1};D.node.port.postMessage({y:'loop',a:a*D.sr,b:(a+L)*D.sr});}
  else if(D.roll&&D.roll.i===i){const r=D.roll;D.roll=null;D.loop=null;D.node.port.postMessage({y:'loop'});djSeek(k,r.p0+(ctx.currentTime-r.t0)*r.v);}
  djSyncSend(k);}
 emit({type:'dj',k});}
function djPadMode(k,m){const D=DJ.d[k];if(D.roll)djPad(k,D.roll.i,false);D.pm=clamp(m|0,0,6);emit({type:'dj',k});}
function djCueClear(k,i){const D=DJ.d[k];if(i==null)D.cues.fill(null);else D.cues[i]=null;emit({type:'dj',k});}
function djLoopOff(k){const D=DJ.d[k];D.loop=null;D.roll=null;if(D.node)D.node.port.postMessage({y:'loop'});djSyncSend(k);emit({type:'dj',k});}
// BPM à la main : saisie (centièmes), TAP (moyenne des 8 derniers appuis, la grille est recalée sur l'instant), et flèches pour caler au toucher
const DJTAP=[[],[]];
function djSetBpm(k,b){const D=DJ.d[k];if(!D.n)return;b=Math.round(clamp(b,40,250)*100)/100;if(!D.bpm)D.b0=djNow(D);D.bpm=b;D.conf=1;
 if(D.sync){const M=djMatch(D);D.syncM=M.mult;if(D.src===1)D.corr=M.ratio;}
 djSend(k,{rate:djRate(k),corr:D.corr});djGridSend(k);djSyncSend(k);emit({type:'dj',k});}
function djTap(k){const D=DJ.d[k];if(!D.n)return;const t=performance.now()/1000,L=DJTAP[k];if(L.length&&t-L[L.length-1]>2)L.length=0;L.push(t);if(L.length>8)L.shift();if(L.length<2)return;
 const b=clamp(Math.round(60/((L[L.length-1]-L[0])/(L.length-1))*100)/100,40,250),now=djNow(D),bt=60/b;
 D.b0=D.bpm?now-Math.round((now-D.b0)/bt)*bt:now;D.bpm=b;D.conf=1;if(D.b0<0)D.b0=((D.b0%bt)+bt)%bt;
 if(D.sync){const M=djMatch(D);D.syncM=M.mult;if(D.src===1)D.corr=M.ratio;}
 djSend(k,{rate:djRate(k),corr:D.corr});djGridSend(k);djSyncSend(k);emit({type:'dj',k});}
// flèches ◀ ▶ : retenir ou pousser le disque, comme la main sur le plateau. Tant qu'on appuie, la platine ralentit ou accélère
// (2 % tout de suite, jusqu'à 8 % en gardant appuyé) ; au relâché, elle reprend sa vitesse. La PLL de phase est suspendue pendant
// le geste (elle ne doit pas annuler le calage à la main) et reprend ensuite. Avec SYNC, le calage obtenu devient la référence.
function djBend(k,s){const D=DJ.d[k];if(!D)return;s=s<0?-1:s>0?1:0;if(s===(D.bendS||0))return;
 if(s){D.bendT=ctx?ctx.currentTime:0;D.bend=s*.02;}
 else{if(D.sync&&D.bpm&&playing&&ctx){const g0=master.next-master.tick*base16(),phT=(ctx.currentTime-g0)/(4*base16()),phD=(djNow(D)-D.b0)/djBeat(D);D.b0+=TB_SYNC.wrap(phD-phT/djMult(D))*djBeat(D);if(D.b0<0)D.b0=((D.b0%djBeat(D))+djBeat(D))%djBeat(D);djGridSend(k);}D.bend=0;}
 D.bendS=s;if(D.node){D.rate=djRate(k);djSend(k,{rate:D.rate});if(D.src===1)djSend(k,{corr:(D.corr||1)*(1+D.bend)});}djSyncSend(k);emit({type:'dj',k});}
function djNudge(k,s){const D=DJ.d[k];if(!D.n)return;const d=s*.005;if(D.sync&&D.bpm){D.b0+=d;djGridSend(k);}else if(D.node)D.node.port.postMessage({y:'shift',d:d*D.sr});emit({type:'dj',k});}
// ---- SYNC dans les deux sens (toutes les 25 ms) ----
// décale tout le transport de TAMBOUR de dt secondes (positif = plus tard) : séquenceur, arpèges, horloge des effets.
// postClk() est indispensable après un décalage : sans lui, les effets DJ (STUTTER, DUB, DELAY, CUTTER) et les platines
// restaient calés sur l'ancienne grille et dérivaient à chaque correction.
function djShiftTransport(dt){if(!playing||!dt)return;master.next+=dt;for(const r of trk)r.next+=dt;for(const A of ARPS)if(A.run)A.next+=dt;postClk();}
function djTick(){if(!ctx)return;const now=ctx.currentTime;
 // calibrage du timecode : fréquence de la porteuse mesurée pendant ~1,6 s de lecture normale (33 tours, pitch à 0).
 // On refuse une mesure instable (plat scratchée, aiguille qui saute) et on ne force le sens QUE si le décodage est
 // vraiment stéréo (en mono, la fréquence est toujours positive) et que le sens n'a pas été posé à la main.
 if(DJ.cal){const C=DJ.cal,D=DJ.d[C.k];C.s+=D.hz;C.m++;
   if(C.m===1){C.lo=D.hz;C.hi=D.hz;}else{if(D.hz<C.lo)C.lo=D.hz;if(D.hz>C.hi)C.hi=D.hz;}
   if(D.q===2)C.st=(C.st||0)+1;
   if(now-C.t0>1.6){const f=C.s/Math.max(1,C.m),ecart=C.hi-C.lo,bon=Math.abs(f)>250&&Math.abs(f)<6000&&ecart<Math.max(2,Math.abs(f)*.02);DJ.cal=null;
     if(bon){DJ.f0=Math.abs(f);if(!DJ.dirLock&&C.st>4)DJ.dir=f<0?-1:1;
       for(let j=0;j<2;j++)djSend(j,{f0:DJ.f0,dir:DJ.dir});djNatSet();emit({type:'dj',cal:1,f0:DJ.f0,dir:DJ.dir});}
     else emit({type:'dj',cal:0,f:f,ecart:ecart});}}
 const g0=master.next-master.tick*base16(),tb=4*base16(),phT=(now-g0)/tb;
 for(let k=0;k<2;k++){const D=DJ.d[k];if(!D.node||!D.n)continue;
  // vitesse « à la main » (sans la correction du SYNC), lissée ~0,3 s ; stable = pas de scratch en cours
  // BEND au vinyle : on ne peut pas ralentir le disque, mais on peut moduler la vitesse de lecture (c'est le geste du DJ).
  if(D.bendS){const b=D.bendS*Math.min(.08,.02+(now-D.bendT)*.06);if(Math.abs(b-D.bend)>.001){D.bend=b;
    if(D.src===1)djSend(k,{corr:(D.corr||1)*(1+b)});else{D.rate=djRate(k);djSend(k,{rate:D.rate});}}}
  // vitesse de base (sans la correction de phase de la PLL, qui fait ±8 % pendant un recalage) : c'est elle qui dit
  // si la platine tourne régulièrement ; la vitesse effective (D.sp, PLL comprise) reste celle qu'on entend.
  const base=D.src===1?D.tc:D.sp/((D.corr||1)*(1+(D.phc||0)));D.ss+=(base-D.ss)*.08;
  const stable=Math.abs(base-D.ss)<.02+.02*Math.abs(D.ss)&&Math.abs(D.ss)>.4;
  // tempo : la platine prend le tempo le plus proche (demi ou double temps si c'est plus juste), la phase est tenue
  // par la PLL du fil audio (tb-deck) : plus aucun saut de position, le scratch n'est pas combattu.
  if(D.sync&&D.bpm){const M=djMatch(D);
   if(M.mult!==D.syncM){D.syncM=M.mult;djGridSend(k);}
   if(D.src===0){const r=M.ratio*(1+(D.bend||0));if(Math.abs(r-D.rate)>1e-6){D.rate=r;djSend(k,{rate:r});}}
   else if(stable){const want=clamp(M.ratio/(D.ss||1),.25,4);if(Math.abs(want-D.corr)>1e-5){D.corr+=(want-D.corr)*.25;djSend(k,{corr:D.corr*(1+(D.bend||0))});}}}
  else if(D.syncM!==1)D.syncM=1;
  // TAMBOUR SUIT la platine (sauf si Ableton Link ou l'horloge MIDI commande déjà le tempo : une seule autorité)
  if(DJ.follow===k&&D.bpm&&stable&&D.ss>.4&&!D.bendS&&!synOwner()){
   const T=clamp(TB_SYNC.tempoDeck(D.bpm,D.ss,djMult(D)),20,420);
   if(Math.abs(T-S.bpm)>.02&&now-DJ.lastBpm>.2){DJ.lastBpm=now;setBpm(S.bpm+(T-S.bpm)*(Math.abs(T-S.bpm)>3?1:.5));}
   if(playing){const lb=D.loop?(D.loop.b-D.loop.a)/djBeat(D):1,entier=Math.abs(lb-Math.round(lb))<.01;
    if(entier){const d=TB_SYNC.wrap(phT-djMult(D)*((djNow(D)-D.b0)/djBeat(D)));
     if(Math.abs(d)>.004)djShiftTransport(clamp(d*tb*.25,-.0015,.0015));}}}}
}
// écart avec TAMBOUR, pour aider à caler la platine à l'oreille : tempo réel (interprétation comprise) et phase (temps, + = la platine avance)
function djInfo(k){const D=DJ.d[k];if(!D.n)return null;const now=ctx?ctx.currentTime:0,g0=master.next-master.tick*base16(),tb=4*base16(),bt=djBeat(D);
 const tempo=djTempo(D),dPh=playing&&D.bpm?(D.sync&&D.dq!=null&&!D.bendS?D.dq:TB_SYNC.wrap((djNow(D)-D.b0)/bt-(now-g0)/tb)):null;
 return{bpm:D.bpm,tempo,pos:djNow(D),dur:D.dur,speed:D.src===1?(D.ss||0)*(D.corr||1):D.sp,ss:D.ss,corr:D.corr,pitch:D.pitch,
  dBpm:tempo-S.bpm,dPh,mult:djMult(D),quant:D.quant,conf:D.conf,bar:D.bar,barConf:D.barConf,alt:D.alt,debut:djDebut(D),pll:djPll(D)};}
// ---- entrée audio (platine USB, carte son) et calibrage du timecode ----
async function djDevices(){try{const L=await navigator.mediaDevices.enumerateDevices();return L.filter(d=>d.kind==='audioinput').map(d=>({id:d.deviceId,label:d.label||'Entrée audio'}));}catch(e){return[];}}
// [VINYLE] iOS : la page tourne en session « playback » (son gardé en mode silencieux), qui interdit l'enregistrement.
// Le temps que l'entrée sert, on passe en « play-and-record », puis on revient en « playback ».
// app iPad : un appareil USB branché (platine) prend aussi la sortie ; en « play-and-record », le module natif peut la ramener sur le haut-parleur
function djSessType(rec){return rec||DJ.usbOut?'play-and-record':'playback';}
function djSess(rec){if(!DJ_ON)return;try{if(navigator.audioSession&&'type' in navigator.audioSession)navigator.audioSession.type=djSessType(rec);}catch(e){}}
function djUsbOut(on){if(!DJ_ON)return;on=on?1:0;if(DJ.usbOut===on)return;DJ.usbOut=on;djSess(!!(DJ.natOn||DJ.stream||DJ.opening));}
// [VINYLE] choix automatique : la platine USB (ou la carte son) plutôt que le micro de l'iPad
const DJMIC=/micro|built-in|intégr|ipad|iphone|headset|casque/i;
async function djPick(){const L=await djDevices();const u=L.find(d=>/usb|codec|turntable|platine/i.test(d.label))||L.find(d=>d.label&&d.label!=='Entrée audio'&&!DJMIC.test(d.label)&&d.id!=='default'&&d.id!=='communications');return u?u.id:'';}
// décodeurs timecode remis à zéro quand l'entrée change : sans cela, le morceau chargé saute au rebranchement
function djTcReset(){DJ.d.forEach(D=>{if(D.node)D.node.port.postMessage({y:'tcreset'});});}
// [VINYLE] app iPad : le module natif lit la platine USB lui-même (getUserMedia de WebKit : traitement de la voix, mono, micro gardé).
// Fournisseur : {start({f0,dir}) → Promise<{ok,label,ch,err,fallback}>, stop(), set({f0,dir})} ; la vitesse arrive par djExt (~100 Hz).
// démarrage instantané du vinyle (voir istep, tb-deck) : allumé par défaut
function djInstant(on){DJ.inst=on?1:0;for(let k=0;k<2;k++)djSend(k,{ist:DJ.inst});emit({type:'dj'});}
function djNative(pv){DJ.nat=pv||null;}
function djExtSend(m){DJ.d.forEach(D=>{if(D.node)D.node.port.postMessage(m);});}
function djExt(e){if(!DJ.natOn||!e)return;const m={y:'ext',on:1,v:+e.v||0,q:e.q|0,hz:+e.hz||0,lev:+e.lev||0};DJ.d.forEach(D=>{if(D.node&&D.src===1)D.node.port.postMessage(m);});}
function djExtErr(e){if(!DJ.natOn)return;DJ.natOn=false;DJ.label='';DJ.ch=0;djExtSend({y:'ext',on:0});djSess(0);emit({type:'dj',err:(e&&e.err)||'ENTRÉE PERDUE'});djPlug();}
function djNatSet(){if(DJ.natOn&&DJ.nat&&DJ.nat.set)try{DJ.nat.set({f0:DJ.f0,dir:DJ.dir});}catch(e){}}
function djNeed(){return DJ.d.some(E=>E.src===1||E.src===2);}
// une platine passe en VINYLE ou THRU : l'entrée s'ouvre seule ; plus aucune n'en a besoin : elle se ferme (le son revient en « playback »)
function djAuto(){if(!DJ_ON)return;if(djNeed()){if(!DJ.inp&&!DJ.natOn)return DJ.opening||djInput(DJ.dev||'auto');return Promise.resolve({ok:true,ch:DJ.ch,label:DJ.label||''});}
 if(DJ.stream||DJ.natOn)djInput(false);return Promise.resolve({ok:true,off:1});}
function djInput(dev){if(!DJ_ON)return Promise.resolve({ok:false,err:'MODULE DJ COUPÉ'});const tok=DJ.inTok=(DJ.inTok||0)+1;const pr=djOpen(dev,tok);if(dev!==false&&dev!=null){DJ.opening=pr;pr.then(()=>{if(DJ.opening===pr)DJ.opening=null;});}return pr;}
async function djOpen(dev,tok){if(DJ.natOn){DJ.natOn=false;try{DJ.nat.stop();}catch(e){}djExtSend({y:'ext',on:0});}if(DJ.stream){DJ.stream.getTracks().forEach(t=>{t.onended=null;t.stop();});DJ.stream=null;}if(DJ.inp){try{DJ.inp.disconnect();}catch(e){}DJ.inp=null;}DJ.ch=0;DJ.label='';djTcReset();
 if(dev===false||dev==null){DJ.dev='';djSess(0);emit({type:'dj'});return{ok:true,off:1};}
 await init();if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return{ok:false,err:'Entrée audio indisponible ici'};
 if(!DJ.dcOn){DJ.dcOn=1;try{navigator.mediaDevices.addEventListener('devicechange',djPlug);}catch(e){}}
 djSess(1);
 // app iPad : lecture native en automatique ; si le module natif n'a pas cette fonction (ancienne app), on passe par getUserMedia
 if(DJ.nat&&(dev==='auto'||dev==='')){await new Promise(r=>setTimeout(r,150));let r;try{r=await DJ.nat.start({f0:DJ.f0,dir:DJ.dir});}catch(e){r={ok:false,err:(e&&e.message)||String(e)};}
  if(tok!==DJ.inTok){if(r&&r.ok)try{DJ.nat.stop();}catch(e){}return{ok:false,err:'remplacée'};}
  if(r&&r.ok){DJ.natOn=true;DJ.label=(r.label||'PLATINE USB')+' · NATIF';DJ.ch=r.ch|0;emit({type:'dj'});return{ok:true,ch:DJ.ch,label:DJ.label,natif:1};}
  // [VOIX] l'entrée n'a pas pu s'ouvrir : la session repart TOUJOURS en lecture seule, même si une platine attend encore
  // (sinon « play-and-record » + micro intégré + haut-parleur = traitement de voix sur la sortie, son dégradé) ; djPlug retentera.
  if(!(r&&r.fallback)){djSess(0);return{ok:false,err:(r&&r.err)||'PLATINE USB NON TROUVÉE'};}}
 const base={channelCount:{ideal:2},echoCancellation:false,noiseSuppression:false,autoGainControl:false};
 const get=async(id)=>navigator.mediaDevices.getUserMedia({audio:id?Object.assign({deviceId:{exact:id}},base):base});
 let st=null,err=null,auto=dev==='auto'||dev==='';
 // un appareil retenu qui n'est plus là (identifiant périmé, platine débranchée) : on retombe sur le choix automatique
 if(!auto&&dev){try{st=await get(dev);}catch(e){err=e;auto=true;}}
 if(auto){const id=await djPick();try{st=await get(id||'');}catch(e){err=e;if(id)try{st=await get('');}catch(e2){err=e2;}}
  // première ouverture : les noms des appareils n'apparaissent qu'après l'autorisation ; on refait le choix et on bascule sur la platine si besoin
  if(st&&!id){const id2=await djPick(),t0=st.getAudioTracks()[0],cur=t0&&t0.getSettings?t0.getSettings().deviceId:'';if(id2&&id2!==cur){try{const s2=await get(id2);st.getTracks().forEach(t=>t.stop());st=s2;}catch(e){}}}}
 // automatique : jamais le micro de l'iPad (ou de l'ordinateur) : il ne porte pas de timecode, et il reprend le son des enceintes (larsen)
 if(st&&auto){const lab=(st.getAudioTracks()[0]||{}).label||'';
  if(DJMIC.test(lab)&&!/usb|codec|turntable|platine/i.test(lab)){const L=await djDevices(),o=L.find(d=>d.label&&d.label!=='Entrée audio'&&!DJMIC.test(d.label)&&d.id!=='default'&&d.id!=='communications');
   if(o)try{const s2=await get(o.id);st.getTracks().forEach(t=>t.stop());st=s2;}catch(e){}
   if(DJMIC.test((st.getAudioTracks()[0]||{}).label||'')){st.getTracks().forEach(t=>t.stop());st=null;err={name:'PLATINE USB NON TROUVÉE : SEUL LE MICRO RÉPOND'};}}}
 if(tok!==DJ.inTok){if(st)st.getTracks().forEach(t=>t.stop());return{ok:false,err:'remplacée'};}
 // [VOIX] entrée impossible : retour systématique en lecture seule (le micro intégré ne doit jamais rester ouvert)
 if(!st){djSess(0);return{ok:false,err:(err&&err.name)||String(err)};}
 DJ.stream=st;if(!auto&&dev)DJ.dev=dev;
 // branchement d'une platine USB : iOS change la session audio (enregistrement) et peut suspendre le moteur ; on le relance dès qu'il s'arrête
 if(!ctx._tbRes){ctx._tbRes=1;ctx.addEventListener('statechange',()=>{if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});});}
 if(ctx.state!=='running')ctx.resume().catch(()=>{});
 djTcReset();DJ.inp=ctx.createMediaStreamSource(st);for(let k=0;k<2;k++){if(!DJ.d[k].node)djNode(k);else djWire(k);}
 const tr=st.getAudioTracks()[0],se=tr&&tr.getSettings?tr.getSettings():{};DJ.ch=se.channelCount||DJ.inp.channelCount||0;DJ.label=tr?tr.label:'';
 // platine débranchée : l'entrée se ferme ; elle se rouvrira seule quand un appareil revient (djPlug)
 if(tr)tr.onended=()=>{if(DJ.stream!==st)return;try{DJ.inp.disconnect();}catch(e){}DJ.inp=null;DJ.stream=null;DJ.ch=0;DJ.label='';djTcReset();emit({type:'dj'});djPlug();};
 emit({type:'dj'});return{ok:true,ch:DJ.ch,label:DJ.label};}
// un appareil audio arrive ou part : si une platine attend l'entrée, on rouvre sur le meilleur appareil (sans rien refaire s'il est déjà pris)
function djPlug(){if(!DJ_ON)return;clearTimeout(DJ.plT);DJ.plT=setTimeout(async()=>{if(!djNeed()||DJ.opening||DJ.natOn)return;const id=await djPick(),t=DJ.stream&&DJ.stream.getAudioTracks()[0];
 if(t&&t.readyState==='live'&&(!id||(t.getSettings&&t.getSettings().deviceId===id)))return;djInput(DJ.dev||'auto');},600);}
function djCalibrate(k){if(!ctx)return false;DJ.cal={k:k|0,t0:ctx.currentTime,s:0,m:0,lo:1e9,hi:-1e9,st:0};return true;}
function djCarrier(f0,dir){if(f0)DJ.f0=f0;if(dir){DJ.dir=dir<0?-1:1;DJ.dirLock=1;}for(let k=0;k<2;k++)djSend(k,{f0:DJ.f0,dir:DJ.dir});djNatSet();emit({type:'dj'});}
// branchement de l'entrée sur une platine : une seule fois par (platine, entrée) — sans ça, l'entrée se sommait deux fois en THRU
function djWire(k){const D=DJ.d[k];if(!D.node)return;if(D.wired===DJ.inp)return;
 if(D.wired){try{D.wired.disconnect(D.node);}catch(e){}try{D.wired.disconnect(D.thru);}catch(e){}}
 D.wired=DJ.inp;if(DJ.inp){DJ.inp.connect(D.node);DJ.inp.connect(D.thru);}}
// pour les tests et les sources internes : brancher un nœud audio à la place de l'entrée
function djInputNode(nd){if(!DJ_ON)return;if(DJ.inp){try{DJ.inp.disconnect();}catch(e){}}DJ.inp=nd;DJ.ch=2;for(let k=0;k<2;k++){if(!DJ.d[k].node)djNode(k);else djWire(k);}}
/* TAMBOUR·5 — moteur · Bibliothèque : KITS, PATTERNS et SONGS rangés par nom dans IndexedDB (bien plus grand que localStorage).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * Niveaux : KIT = les 8 sons · PATTERN = la séquence + son kit · SONG = le projet entier (16 patterns avec leurs sons).
 * Les boucles audio restent dans le magasin « boucles » (24-boucles.js). Export / import = un fichier JSON « tambour5-lib ».
 */
/* ============================ BIBLIOTHÈQUE ============================ */
const LIB_KINDS=['kit','pattern','song'];
function libPut(kind,name,data){if(!LIB_KINDS.includes(kind))return Promise.reject(new Error('Type inconnu'));name=String(name||'').trim().toUpperCase().slice(0,32);if(!name)return Promise.reject(new Error('Nom vide'));
 return idbTx('readwrite',st=>st.put({id:kind+'/'+name,kind,name,date:Date.now(),bpm:Math.round(S.bpm),data}),'lib').then(()=>name);}
function libGet(kind,name){return idbTx('readonly',st=>st.get(kind+'/'+name),'lib');}
function libDel(kind,name){return idbTx('readwrite',st=>st.delete(kind+'/'+name),'lib');}
function libAll(){return idbTx('readonly',st=>st.getAll(),'lib').then(a=>a||[]);}
function libList(kind){return libAll().then(a=>a.filter(x=>x.kind!=='doc'&&(!kind||x.kind===kind)).map(x=>({kind:x.kind,name:x.name,date:x.date,bpm:x.bpm})).sort((a,b)=>a.name<b.name?-1:1));}
function libSnap(kind){bankFix();return kind==='kit'?clone(S.kit):kind==='pattern'?{pat:clone(S.pat),kit:clone(S.kit),bpm:S.bpm}:JSON.parse(toJSON());}
function libSave(kind,name){return libPut(kind,name,libSnap(kind));}
function libApply(kind,d){
 if(kind==='song'){load(d);return true;}
 if(kind==='pattern'){S.pat=clone(d.pat);if(d.kit)S.kit=fixKit(clone(d.kit));if(!playing&&d.bpm)S.bpm=d.bpm;}
 else S.kit=fixKit(clone(d));
 syncKinds();pushAllParams();applyParams();emit({type:'kit',v:-1});commit();return true;}
function libLoad(kind,name){return libGet(kind,name).then(x=>{if(!x)throw new Error('Introuvable');libApply(kind,x.data);save();return true;});}
// documents libres (par ex. la bibliothèque des SONS de l'interface) : id « doc/<nom> »
function docGet(k){return idbTx('readonly',st=>st.get('doc/'+k),'lib').then(x=>x?x.data:null);}
function docPut(k,data){return idbTx('readwrite',st=>st.put({id:'doc/'+k,kind:'doc',name:k,date:Date.now(),data}),'lib');}
function libExport(){return libAll().then(items=>JSON.stringify({format:'tambour5-lib',version:1,date:Date.now(),items}));}
function libImport(str){const j=typeof str=='string'?JSON.parse(str):str;if(!j||j.format!=='tambour5-lib'||!Array.isArray(j.items))return Promise.reject(new Error('Fichier de bibliothèque invalide'));
 const it=j.items.filter(x=>x&&(LIB_KINDS.includes(x.kind)||x.kind==='doc')&&x.name&&x.data);
 return idbTx('readwrite',st=>{for(const x of it)st.put({id:x.kind+'/'+x.name,kind:x.kind,name:x.name,date:x.date||Date.now(),bpm:x.bpm,data:x.data});return null;},'lib').then(()=>it.length);}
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
/* TAMBOUR·5 — moteur · Couches : 8 couches par piste, rangées dans le projet (elles restent quand on change de pattern).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * Couche 0 = la BASE (les pas de la piste) : ON / OFF seulement. Couches 1–7 = des pas en plus (roulement, fill, variation),
 * lus à la même position que la piste. Chaque couche : ON / OFF (appliqué selon LANCEMENT) et QUAND :
 * 0 TOUJOURS · 1/2/3/4 = toutes les 2/4/8/16 mesures (sur la dernière du cycle) · 5 = 1 tour sur N · 6 = AU HASARD (%) · 7 = quand on tient FILL.
 */
/* ============================ [COUCHES] ============================ */
const LAY_W=['TOUJOURS','/2 MES','/4 MES','/8 MES','/16 MES','1 SUR N','HASARD','FILL'];
const LAYS={fill:0};
const layNew=b=>({on:b?1:0,want:b?1:0,at:0,w:0,n:2,p:50,s:Array.from({length:64},()=>({on:0,acc:0,nt:0}))});
function layFix(){if(!Array.isArray(S.lay)||S.lay.length!==NV)S.lay=Array.from({length:NV},()=>null);
 for(let i=0;i<NV;i++){let L=S.lay[i];if(!Array.isArray(L)||L.length!==8)L=S.lay[i]=Array.from({length:8},(_,k)=>layNew(k===0));
  L.forEach((x,k)=>{if(!x||!Array.isArray(x.s))L[k]=layNew(k===0);});}return S.lay;}
const layHas=(i,k)=>{const L=S.lay&&S.lay[i]&&S.lay[i][k];return!!(L&&(L.s.some(x=>x&&x.on)||(L.au&&Object.keys(L.au).length)));};
// état ON / OFF à l'instant t (le changement demandé part au moment fixé par LANCEMENT)
function layOn(L,t){if(L.at&&t>=L.at){L.on=L.want;L.at=0;}return L.at?L.on:L.want;}
function layToggle(i,k,on){layFix();const L=S.lay[i][k];L.want=on==null?(L.want?0:1):(on?1:0);L.at=playing?launchAt():0;if(!playing)L.on=L.want;emit({type:'lay',i,k});return L.want;}
function laySet(i,k,o){layFix();const L=S.lay[i][k];if(o.w!=null)L.w=clamp(o.w|0,0,7);if(o.n!=null)L.n=clamp(o.n|0,2,16);if(o.p!=null)L.p=clamp(o.p|0,0,100);emit({type:'lay',i,k});}
function layStep(i,k,p,on,acc){layFix();if(k<1||p<0||p>63)return;const x=S.lay[i][k].s[p];x.on=on==null?(x.on?0:1):(on?1:0);if(acc!=null)x.acc=acc?1:0;emit({type:'lay',i,k,p});}
function layClear(i,k){layFix();if(k<1)return;S.lay[i][k].s.forEach(x=>{x.on=0;x.acc=0;x.nt=0;});emit({type:'lay',i,k});}
// la couche joue-t-elle sur ce pas ? (mesure absolue, tour de la piste)
function layWhen(L,t,pass){const g0=master.next-master.tick*base16(),bar=Math.floor((t-g0)/(16*base16())+1e-6);
 switch(L.w){case 0:return true;case 1:case 2:case 3:case 4:{const N=[0,2,4,8,16][L.w];return((bar%N)+N)%N===N-1;}
  case 5:return pass%Math.max(2,L.n)===Math.max(2,L.n)-1;
  case 6:if(L._b!==bar){L._b=bar;L._ok=R()*100<L.p;}return L._ok;
  case 7:return!!LAYS.fill;}return true;}
const layBase=(i,t)=>!S.lay||!S.lay[i]?true:!!layOn(S.lay[i][0],t);
function layHits(i,pos,t,dur,pass,muted){const L=S.lay&&S.lay[i];if(!L||muted)return;
 for(let k=1;k<8;k++){const C=L[k];if(!C||!layOn(C,t))continue;const st=C.s[pos];if(!st||!st.on||!layWhen(C,t,pass))continue;const vel=st.acc?1:.72;
  if(KIND[i]=='drum')drumHit(i,t,vel,null,stepNote(i,S.kit.v[i],st.nt||0));
  else{const n=stepNote(i,S.kit.v[i],st.nt||0);post(i,{y:'on',n,v:vel,t});post(i,{y:'off',n,t:t+dur*.85});emit({t,type:'on',v:i,n});}}}
/* TAMBOUR·5 — moteur · DÉMASQUAGE (complète le mastering) : EQ intelligente entre les pistes.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * Licence : GPL-3.0 (voir CREDITS.md).
 *
 * Le mastering (05-mastering.js, DSP tb-mst) règle l'équilibre du mélange ENTIER. Le démasquage règle les pistes ENTRE ELLES :
 * quand deux pistes remplissent la même bande de fréquences (grosse caisse et basse dans le grave, caisse claire et voix dans le
 * bas-médium…), la piste de moindre priorité est creusée dans cette bande, d'autant plus que les deux y sont fortes.
 *   - 6 bandes d'une octave (63 Hz à 2,5 kHz) ; une cloche par bande et par piste : des filtres natifs (BiquadFilterNode), posés
 *     entre le panoramique de la piste et ses sorties (directe et effets de jeu) ; aucun calcul JS dans le fil audio ;
 *   - l'analyse lit l'analyseur de chaque piste (déjà là, AVANT la correction : pas de boucle), toutes les 100 ms, sur le fil
 *     principal, sans rien allouer après le premier passage ;
 *   - les corrections glissent (setTargetAtTime, 0,12 s) et ne dépassent jamais 6 dB × la quantité choisie ;
 *   - priorités par piste (1 à 5) : par défaut T1 grosse caisse 5, T3 caisse claire 4, T5 et T6 3, les autres 2 ;
 *   - éteint, les filtres sont retirés du chemin (rien ne tourne) ; à l'export (rendu hors temps réel), les corrections du
 *     moment sont figées dans le rendu.
 * Réglages rangés avec le kit (S.kit.dmq = { on, q, prio[8] }) : ils suivent le projet et passent par annuler / rétablir.
 * Hypothèses à mesurer à l'oreille et sur iPad : seuil −50 dB, plafond 6 dB, lissage 0,8, période 100 ms, Q 1,4.
 */
/* ============================ [DÉMASQUAGE] ============================ */
const DMQ_F=[63,125,250,500,1000,2500],DMQ_NB=6,DMQ_THR=-50,DMQ_MAX=6;
const DMQ={g:Array.from({length:NV},()=>new Float32Array(DMQ_NB)),e:Array.from({length:NV},()=>new Float32Array(DMQ_NB).fill(-120)),
 t:Array.from({length:NV},()=>new Float32Array(DMQ_NB)),fft:null,coll:[],on:false,timer:null};
function dmqDef(){return{on:0,q:.6,prio:[5,2,4,2,3,3,2,2]};}
function dmqCfg(){const k=S.kit;if(!k.dmq||typeof k.dmq!=='object')k.dmq=dmqDef();const d=k.dmq;if(!Array.isArray(d.prio)||d.prio.length!==NV)d.prio=dmqDef().prio;return d;}
// pose les cloches d'une piste entre pan et dry/wet (fige = gains de départ, pour un rendu hors temps réel)
function dmqPose(g,fige){const c=g.c;
 for(let i=0;i<NV;i++){const V=g.V[i];if(V.dmq)continue;
  const bq=DMQ_F.map((f,k)=>{const b=c.createBiquadFilter();b.type='peaking';b.frequency.value=f;b.Q.value=1.4;b.gain.value=fige?DMQ.g[i][k]:0;return b;});
  for(let k=0;k<DMQ_NB-1;k++)bq[k].connect(bq[k+1]);
  try{V.pan.disconnect(V.dry);}catch(e){}try{V.pan.disconnect(V.wet);}catch(e){}
  V.pan.connect(bq[0]);bq[DMQ_NB-1].connect(V.dry);bq[DMQ_NB-1].connect(V.wet);V.dmq=bq;}}
// retire les cloches : pan reprend son chemin direct
function dmqRetire(g){for(let i=0;i<NV;i++){const V=g.V[i];if(!V.dmq)continue;
 try{V.pan.disconnect(V.dmq[0]);}catch(e){}for(const b of V.dmq){try{b.disconnect();}catch(e){}}
 V.pan.connect(V.dry);V.pan.connect(V.wet);V.dmq=null;}
 for(const a of DMQ.g)a.fill(0);DMQ.coll=[];}
// rendu hors temps réel : mêmes corrections qu'à l'écoute, figées
function dmqRendu(g){if(dmqCfg().on)dmqPose(g,true);}
// analyse : énergie moyenne par bande (dB), lissée ; puis collisions et corrections
function dmqTick(){
 const C=dmqCfg(),L=LIVE;if(!L||G!==L||!ctx)return;
 if(!!C.on!==DMQ.on){DMQ.on=!!C.on;if(DMQ.on)dmqPose(L,false);else dmqRetire(L);emit({type:'dmq'});}
 if(!DMQ.on||ctx.state!=='running')return;
 const n=L.V[0].scp.frequencyBinCount,hz=SR/(2*n);if(!DMQ.fft||DMQ.fft.length!==n)DMQ.fft=new Float32Array(n);
 for(let i=0;i<NV;i++){const E=DMQ.e[i];
  if(!actOK(i)||(S.pat.t[i]&&S.pat.t[i].mute)){E.fill(-120);continue;}
  L.V[i].scp.getFloatFrequencyData(DMQ.fft);
  for(let k=0;k<DMQ_NB;k++){const a=Math.max(1,Math.floor(DMQ_F[k]/1.414/hz)),b=Math.min(n-1,Math.ceil(DMQ_F[k]*1.414/hz));let p=0;
   for(let j=a;j<=b;j++){const x=DMQ.fft[j];if(x>-200)p+=Math.pow(10,x/10);}
   // énergie de la bande : somme des cases (pas la moyenne)
   const v=p>0?10*Math.log10(p):-120;E[k]=E[k]*.8+Math.max(-120,v)*.2;}}
 // collisions : deux pistes au-dessus du seuil dans la même bande → la moins prioritaire est creusée
 const T=DMQ.t,q=clamp(+C.q||0,0,1),P=C.prio;for(const a of T)a.fill(0);
 let nc=0;DMQ.coll.length=0;
 for(let k=0;k<DMQ_NB;k++)for(let a=0;a<NV;a++){const ea=DMQ.e[a][k];if(ea<DMQ_THR)continue;
  for(let b=a+1;b<NV;b++){const eb=DMQ.e[b][k];if(eb<DMQ_THR)continue;
   let dom=a,sub=b;if((P[b]|0)>(P[a]|0)||((P[b]|0)===(P[a]|0)&&eb>ea)){dom=b;sub=a;}
   const ed=DMQ.e[dom][k],es=DMQ.e[sub][k],ov=clamp((es-DMQ_THR)/24,0,1)*clamp((ed-DMQ_THR)/24,0,1);
   const att=DMQ_MAX*q*ov*((P[dom]|0)===(P[sub]|0)?.5:1);
   if(att>T[sub][k])T[sub][k]=att;
   if(att>.5&&nc<24){DMQ.coll.push({dom,sub,f:DMQ_F[k],db:-att});nc++;}}}
 // corrections : seulement quand elles bougent de plus de 0,25 dB
 const now=ctx.currentTime;
 for(let i=0;i<NV;i++){const V=L.V[i];if(!V.dmq)continue;
  for(let k=0;k<DMQ_NB;k++){const want=-T[i][k];if(Math.abs(want-DMQ.g[i][k])<.25)continue;DMQ.g[i][k]=want;try{V.dmq[k].gain.setTargetAtTime(want,now,.12);}catch(e){}}}}
function dmqDemarre(){if(DMQ.timer)return;DMQ.timer=setInterval(dmqTick,100);dmqTick();}
// réglages : TB.dmq.set({ on, q, prio })
function dmqSet(o){const C=dmqCfg();if(!o)return clone(C);
 if(o.on!=null)C.on=o.on?1:0;if(o.q!=null)C.q=clamp(+o.q,0,1);
 if(Array.isArray(o.prio)&&o.prio.length===NV)C.prio=o.prio.map(x=>clamp(x|0,1,5));
 dmqTick();emit({type:'dmq'});return clone(C);}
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
/* TAMBOUR·5 — moteur · API publique : TB.… (ce fichier finit par « return { … } » : il ne se lit qu’assemblé).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
// [modules] ce que voit un module « player » : contexte et graphe en cours (direct ou rendu hors ligne), état, signal des notes
const API={get ctx(){return ctx},get G(){return G},get S(){return S},get O(){return !!O},emit,clamp,get playing(){return playing}};
syncKinds();commit();
return{get S(){return S},get ctx(){return ctx},get playing(){return playing},NAMES,KIND,ALGOS:ALG,FTYPES,GROUPS,AMODES,CHORDS_N:['Unisson','Octave','Quinte','Majeur','Mineur','Sus2','Sus4','7','Maj7','m7','9','m9','add9','Quartes','Quinte+oct'],
 init,play,stop,setBpm,noteOn,noteOff,allOff,hit:(i,vel=1,nt=0,t)=>{if(ctx)drumHit(i,t==null?ctx.currentTime:t,vel,null,nt);},
 setParam,getParam,setFx,labels,styles,on:f=>listeners.push(f),
 random:{clone:randClone,style:(i,s,c)=>act(()=>randStyle(i,s,c)),full:(i,s,c)=>act(()=>randFull(i,s,c)),kit:(g,s,c)=>act(()=>randKit(g,s,c)),pattern:(i)=>act(()=>genTrack(i)),all:(poly,g)=>act(()=>genAll(poly,g))},
 preset:{animal:(i,n)=>act(()=>presetAnimal(i,n)),voix:(i,n)=>act(()=>presetVoix(i,n)),module:(i,n)=>act(()=>presetModule(i,n)),list:presets},
 arp:{MODES:ARP_MODES,RATES:ARP_RATES.map(r=>r.n),get:i=>clone(arpCfg(i)),set:(i,o)=>act(()=>arpSet(i,o)),held:i=>ARPS[i].held.slice(),running:i=>!!ARPS[i].run},
 ambiance:{list:AMB.map(a=>({id:a.id,n:a.n,bpm:a.bpm})),apply:id=>act(()=>ambiance(id))},
 devst:DEVST,dj:{on:DJ_ON,setOn:setDjOn,fx:djFx,setBpm:djSetBpm,tap:djTap,nudge:djNudge,bend:djBend,FX:{get slot(){return DJFX.slot},get on(){return DJFX.on},get x(){return DJFX.x},get hold(){return DJFX.hold},setHold:b=>{DJFX.hold=b?1:0;emit({type:'djfx'});},set:djfxSet,place:djfxPlace,kill:djfxKill},LAUNCH:LAUNCH_N,get launch(){return S.launch==null?2:S.launch},setLaunch:m=>{S.launch=clamp(m|0,0,5);save();emit({type:'dj'});},get hamster(){return DJ.ham},ham:djHam,get kbTrack(){return DJ.kbT},setKbTrack:i=>{DJ.kbT=clamp(i|0,0,7);},LOOPS:DJ_LOOPS,ROLLS:DJ_ROLLS,BPS:DJ_BPS,deck:k=>DJ.d[k],info:djInfo,load:djLoad,play:djPlay,cue:djCue,seek:djSeek,src:djSrc,pitch:djPitch,sync:djSync,follow:djFollow,
  pad:djPad,padMode:djPadMode,cueClear:djCueClear,loopOff:djLoopOff,vol:(k,v)=>{DJ.d[k].vl=clamp(v);djXf();},
  // [GRILLE] quantisation, marqueur de début, temps fort, interprétation ½/×2 : la grille de chaque platine, éditable
  QUANTS:DJ_QUANTS,QN:DJ_QN,quant:k=>DJ.d[k].quant,setQuant:djQuant,grid:djGrid,startMarker:djStart,bar:djSetBar,gridReset:djGridReset,tempoX:djTempoX,
  seekQ:(k,t)=>djSeek(k,t,1),mult:k=>djMult(DJ.d[k]),get tmps(){return DJ.d.map(djTempo)},get owner(){return synOwner()},
  get xf(){return DJ.xf},setXf:x=>{DJ.xf=clamp(x);djXf();},get curve(){return DJ.curve},setCurve:c=>{DJ.curve=c?1:0;DJ.cut=c?(DJ.cut||1):0;djXf();},get cut(){return DJ.cut},setCut:k=>{DJ.cut=Math.max(0,Math.min(1,+k||0));DJ.curve=DJ.cut>0?1:0;djXf();},get range(){return DJ.range},setRange:r=>{DJ.range=r;},
  get followed(){return DJ.follow},input:djInput,autoInput:djAuto,inputNode:djInputNode,devices:djDevices,get inputOn(){return !!DJ.inp||!!DJ.natOn},get inputNative(){return !!DJ.natOn},get instant(){return DJ.inst==null?1:DJ.inst},setInstant:djInstant,setUsbOut:djUsbOut,sessionType:()=>djSessType(!!(DJ.natOn||DJ.stream)),useNative:djNative,ext:djExt,extErr:djExtErr,get inputLabel(){return DJ.label||""},get inputOpening(){return !!DJ.opening},get inputCh(){return DJ.ch},
  calibrate:djCalibrate,get calibrating(){return !!DJ.cal},carrier:djCarrier,get f0(){return DJ.f0},get dir(){return DJ.dir}},
 couches:{W:LAY_W,all:()=>layFix(),get:(i,k)=>layFix()[i][k],has:layHas,toggle:layToggle,set:laySet,step:layStep,clear:layClear,fill:on=>{LAYS.fill=on?1:0;emit({type:'lay'});},get filling(){return LAYS.fill}},
 // [LINK] position du transport (en temps, à l'heure de rendu) et décalage du transport (secondes, positif = plus tard)
 transport:{beat:()=>playing&&ctx?(ctx.currentTime-(master.next-master.tick*base16()))/(4*base16()):null,shift:djShiftTransport,clock:()=>DJ.clk?Object.assign({},DJ.clk):null},
 // [SYNCHRO] qui commande le tempo : Ableton Link, horloge MIDI externe, ou TAMBOUR (TAMBOUR SUIT ne force alors pas le tempo)
 sync:{set:synSet,get owner(){return synOwner()}},
ext:{follow:extFollow,pulse:extPulse,start:extStart,cont:extCont,stop:extStop,spp:extSpp},
 pistes:{get actives(){return S.act?S.act.slice():Array(NV).fill(1)},set:actSet,ok:actOK},
 srec:{start:smpRec,stop:smpRecStop,state:smpRecState},
 lib:{KINDS:LIB_KINDS,list:libList,save:libSave,load:libLoad,del:libDel,get:libGet,export:libExport,import:libImport,doc:{get:docGet,put:docPut}},
 boucles:{rec:loopRec,cancel:loopCancel,state:loopState,list:loopList,get:loopGet,del:loopDel,toDeck:loopToDeck},
 motif:{store:(i,k)=>act(()=>motifStore(i,k)),load:(i,k)=>act(()=>motifLoad(i,k)),clear:(i,k)=>act(()=>motifClear(i,k)),
  chain:(i,a)=>act(()=>chainSet(i,a)),chainOn:(i,on)=>act(()=>chainOnSet(i,on)),get:motifGet},
 seq:{double:()=>act(doubleSeq),clear:()=>act(clearAll),resync:resyncTrack,newStep,demo:()=>act(()=>{S.pat=demoPat();})},
 tonal:{SCALES:TONAL,NOTES:NOTES_FR,get:()=>TON(),set:o=>act(()=>setTonal(o)),snap:snapAbs,
  setMR:(i,v)=>act(()=>{const kv=S.kit.v[i];if(v==null)delete kv.mr;else kv.mr=((v|0)%12+12)%12;if(kv.type=='drum'&&TON().on)tuneDrums();emit({type:'ton'});}),inKey,tuneDrums:()=>act(tuneDrums),stepNote:(i,nt)=>stepNote(i,S.kit.v[i],nt),fixe:i=>noteFixe(S.kit.v[i])},
 latency:{get:latPref,set:setLatPref},qualite:{get:()=>QN[QUAL],idx:()=>QUAL,set:(n)=>setQual(typeof n==='number'?n:QN.indexOf(n))},eco:{get on(){return ECO},set:setEco,get load(){return LOAD.v},get src(){return LOAD.src}},
 transpose:{get:TR,by:d=>act(()=>transpose(d)),reset:()=>act(()=>transpose(-TR()))},
 bank:{get list(){bankFix();return S.bank},get slot(){return S.slot},get pending(){return pend},store:k=>{storeSlot(k);save();},load:(k,go)=>{loadSlot(k,go);save();},clear:k=>{clearSlot(k);save();},get withKit(){return S.bankKit!==0},setWithKit:b=>{S.bankKit=b?1:0;save();},nextBar:()=>playing?nextBar():null},
 voice:{get:i=>clone(S.kit.v[i]),set:(i,o)=>act(()=>{const kv=S.kit.v[i];if(!o||(o.type!==kv.type&&!typesOf(i).some(x=>x.id===o.type)))return false;S.kit.v[i]=clone(o);S.kit.v[i].fx=Object.assign(fxDef(),o.fx||{});syncKinds();pushParams(i);applyParams();emit({type:'kit',v:i});return true;})},
 types:typesOf,setType:(i,t)=>act(()=>setType(i,t)),modules:MODS,
 setAutoHook:f=>{auHook=f;},setMuteHook:f=>{muHook=f;},
 metro:{set:o=>{if(o.mode!=null)METRO.mode=o.mode|0;if(o.vol!=null)METRO.vol=clamp(o.vol);},get:()=>({mode:METRO.mode,vol:METRO.vol}),rec:b=>{recFlag=b?1:0;},test:()=>click(ctx?ctx.currentTime+.02:0,true)},RK,FXDEF,
 pfx:{names:PFXN,set:pfxSet,kill:pfxKill,get on(){return PFX.on},get x(){return PFX.x},get sends(){return S.kit.pfxs},send:(i,on)=>{S.kit.pfxs[i]=on?1:0;applyParams();emit({type:'pfxs',k:i});}},preview,morphSet,hasNotes,base16:()=>base16(),
 dmq:{F:DMQ_F,get:()=>clone(dmqCfg()),set:o=>act(()=>dmqSet(o)),get coll(){return DMQ.coll.slice()},get gains(){return DMQ.g.map(a=>Array.from(a))},get niveaux(){return DMQ.e.map(a=>Array.from(a))},get actif(){return DMQ.on}},
 mastering:{presets:MPRE.map(p=>({n:p.n,m:p.m})),get state(){return MSTR.st},params:mstrParams,reset:()=>{if(G&&G.mst)G.mst.port.postMessage({y:'reset'});}},
 undo,redo,commit,save,load,toJSON,restoreLocal,midi,render,wav,stats,meter,scope,level,ctl,defaults:{kit:defKit,pat:demoPat},DSP};
})();
if(typeof self!=='undefined')self.TB=TB;
