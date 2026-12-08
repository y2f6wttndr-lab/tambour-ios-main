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
