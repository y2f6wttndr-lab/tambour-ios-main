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
