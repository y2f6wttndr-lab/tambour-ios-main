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
