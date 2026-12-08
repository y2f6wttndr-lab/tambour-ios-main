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
