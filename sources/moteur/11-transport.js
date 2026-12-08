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
