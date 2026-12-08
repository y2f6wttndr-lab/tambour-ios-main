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
