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
