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
