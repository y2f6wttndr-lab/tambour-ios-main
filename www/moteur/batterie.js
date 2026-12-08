/* TAMBOUR·5 — moteur de batterie (partie A, pistes 1 à 4)
 * Repris de TAMBOUR·4 (mêmes algorithmes, même rendu), plus :
 *  - tous les algorithmes disponibles sur les 4 pistes (17 au lieu de 3 par voix),
 *  - nouveaux algorithmes : clap, snap, métal, bois, foley, beatbox (formants), perc synth,
 *  - couches communes : clic d'attaque, couche de bruit (corps / bruit), punch, courbe de chute
 *    de hauteur, saturation, lo-fi, variation par coup.
 * Tout le rendu est hors ligne (one-shot calculé en JS), donc utilisable dans un Worker.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
function TB_DRUM_DSP(){
'use strict';
let SR=48000;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x;
const rnd=()=>Math.random()*2-1;
const TP=2*Math.PI;
const sinW=p=>Math.sin(TP*p),triW=p=>4*Math.abs(p-.5)-1,sawW=p=>2*p-1,sqW=p=>p<.5?1:-1;
function tri(x){const t=(x-1)/4;return 1-4*Math.abs(t-Math.round(t));}
function BQ(type,f,Q){f=Math.min(Math.max(f,10),SR*.45);const w=TP*f/SR,c=Math.cos(w),s=Math.sin(w),al=s/(2*Q);let b0,b1,b2;const a0=1+al;
 if(type=='lp'){b0=(1-c)/2;b1=1-c;b2=b0}else if(type=='hp'){b0=(1+c)/2;b1=-(1+c);b2=b0}else{b0=al;b1=0;b2=-al}
 b0/=a0;b1/=a0;b2/=a0;const a1=-2*c/a0,a2=(1-al)/a0;let x1=0,x2=0,y1=0,y2=0;
 return x=>{const y=b0*x+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=x;y2=y1;y1=y;return y};}
// résonateur à 2 pôles (mode propre d'un objet frappé)
function RES(f,dec){const r=Math.exp(-1/(Math.max(.0005,dec)*SR)),w=TP*Math.min(f,SR*.45)/SR,b1=2*r*Math.cos(w),b2=-r*r;let y1=0,y2=0;
 return x=>{const y=x+b1*y1+b2*y2;y2=y1;y1=y;return y;};}
function blep(t,dt){if(t<dt){t/=dt;return t+t-t*t-1;}if(t>1-dt){t=(t-1)/dt;return t*t+t+t+1;}return 0;}
const env=(t,a,tau)=>Math.min(1,t/a)*Math.exp(-Math.max(0,t-a)/tau);
function frame(fn){const N=2048,a=new Float32Array(N);for(let h=1;h<=24;h++){const A=fn(h);if(!A)continue;const w=TP*h/N;for(let i=0;i<N;i++)a[i]+=A*Math.sin(w*i);}let p=0;for(let i=0;i<N;i++)p=Math.max(p,Math.abs(a[i]));for(let i=0;i<N;i++)a[i]/=p||1;return a;}
const tab=f=>[0,1,2,3].map(k=>frame(h=>f(h,k)));
const WT=[[tab((h,k)=>h<=8?1/Math.pow(h,4-k):0),tab((h,k)=>(1/h)*(.55+.45*Math.cos(h*(k+1)*.55))),tab((h,k)=>h%2?1/h:k/4/h)],
 [tab((h,k)=>Math.sin(Math.PI*h*(.5-k*.13))/h),tab((h,k)=>Math.exp(-((h-(2+k*4))**2)/6)+.25/h),tab((h,k)=>((h*h)%5==1?1:.3)*(k+1)/4/Math.sqrt(h)+(h==1?.6:0))]];
const RAT=[1,1.4471,1.617,1.9265,2.5028,2.6637];
const snapHz=f=>440*Math.pow(2,Math.round(12*Math.log2(f/440))/12);
const tauOf=d=>.012*Math.pow(2,d*8.2);

/* -------- liste unifiée des algorithmes (n'importe lequel sur n'importe quelle piste) -------- */
const ALGOS=[
 {id:'fold',   n:'Fold drum',      fam:'kick',  modes:['Sans transitoire','Transitoire bruit','Transitoire pulse'],p:['Fold','Pitch env'],rg:[28,700]},
 {id:'wt',     n:'Wavetable',      fam:'kick',  modes:['Table 1','Table 2','Table 3','Table 4','Table 5','Table 6'],p:['Surf','Pitch env'],rg:[28,700]},
 {id:'simple', n:'Simple drum',    fam:'kick',  modes:['Sinus','Triangle','Carré'],p:['Env decay','Pitch env'],rg:[28,400]},
 {id:'complex',n:'Complex drum',   fam:'tom',   modes:['Sin/sin','Tri/tri','Saw/carré'],p:['Mod freq','Pitch env'],rg:[45,700]},
 {id:'reso',   n:'Resonant',       fam:'snare', modes:['Snare','Bass drum','Noise/tone'],p:['Noise tone','Noise decay'],rg:[80,900]},
 {id:'slap',   n:'Slap',           fam:'snare', modes:['Léger','Moyen','Lourd'],p:['Reverb','Crunch'],rg:[80,900]},
 {id:'karplus',n:'Karplus',        fam:'perc',  modes:['Doux','Standard','Drum'],p:['Edge','Twang'],rg:[80,900]},
 {id:'nhat',   n:'Noise hat',      fam:'hat',   modes:['White','Metallic','Pulse stack'],p:['Env amt','Attack'],mul:1},
 {id:'ntone',  n:'Noise/tone',     fam:'hat',   modes:['Cloche','Cluster','FM'],p:['Env amt','Mix'],mul:1},
 {id:'achat',  n:'Acoustic hats',  fam:'hat',   modes:['Closed','Open','Ride'],p:['Sample rate','Attack'],mul:1},
 {id:'clap',   n:'Clap',           fam:'clap',  modes:['808','Mains','Foule'],p:['Salves','Écart'],rg:[500,2600]},
 {id:'snap',   n:'Snap',           fam:'snap',  modes:['Doigts','Langue','Rim'],p:['Brillance','Corps'],rg:[700,4500]},
 {id:'metal',  n:'Métal',          fam:'metal', modes:['Cloche','Tôle','Ressort','Gong'],p:['Inharm.','Brillance'],rg:[70,1800]},
 {id:'bois',   n:'Bois',           fam:'bois',  modes:['Wood block','Claves','Marimba','Log drum'],p:['Dureté','Résonance'],rg:[120,2400]},
 {id:'foley',  n:'Foley',          fam:'foley', modes:['Papier','Goutte','Cliquetis','Souffle'],p:['Texture','Grain'],rg:[150,4000]},
 {id:'bbox',   n:'Beatbox (formants)',fam:'beatbox',modes:['B · kick','D · kick sec','Pf · snare','K · rim','Ts · hat','Ch · hat ouvert','T · tick','Hm · basse'],p:['Voyelle','Consonne'],rg:[45,320]},
 {id:'zap',    n:'Perc synth',     fam:'synth', modes:['Zap','Blip','Laser','Bulle'],p:['Sweep','Forme'],rg:[50,2200]}];
const AI={};ALGOS.forEach((a,i)=>AI[a.id]=i);
function hzA(a,t,q){const A=ALGOS[a],[lo,hi]=A.rg||[200,2000],f=lo*Math.pow(hi/lo,t);return q?snapHz(f):f;}
function mulOf(t,q){const m=Math.pow(2,(t-.5)*3);return q?Math.pow(2,Math.round(12*Math.log2(m))/12):m;}

/* ---------------- algorithmes de TAMBOUR·4 (inchangés) ---------------- */
function foldDrum(o,n,m,P,tau,f0,peT){const g=1+P.p1*7,pe=P.p2*8;let ph=0;
 for(let i=0;i<n;i++){const t=i/SR;ph+=f0*(1+pe*Math.exp(-t/peT))/SR;ph-=ph|0;
  let s=tri(Math.sin(TP*ph)*g)*Math.exp(-t/tau);
  if(m==1)s+=rnd()*Math.exp(-t/.005)*.9;else if(m==2)s+=(((t*1600)%1)<.5?.9:-.9)*Math.exp(-t/.0035);
  o[i]=s;}}
function wtDrum(o,n,P,tau,f0,tb,peT){const pos=P.p1*2.999,fi=pos|0,fr=pos-fi,A=tb[fi],B=tb[fi+1],pe=P.p2*8;let ph=0;
 for(let i=0;i<n;i++){const t=i/SR;ph+=f0*(1+pe*Math.exp(-t/peT))/SR;ph-=ph|0;const x=ph*2048,j=x|0,k=(j+1)&2047,u=x-j;
  const a=A[j]+(A[k]-A[j])*u,b=B[j]+(B[k]-B[j])*u;o[i]=(a+(b-a)*fr)*Math.exp(-t/tau);}}
function simpleDrum(o,n,m,P,tau,f0,pk){const peT=.004*Math.pow(75,P.p1)*pk,pe=P.p2*14;let ph=0;
 for(let i=0;i<n;i++){const t=i/SR;ph+=f0*(1+pe*Math.exp(-t/peT))/SR;ph-=ph|0;const s=Math.sin(TP*ph);
  o[i]=(m==0?s:m==1?triW(ph):Math.tanh(5*s))*Math.exp(-t/tau);}}
function complexDrum(o,n,m,P,tau,f0,pk){const r=.5*Math.pow(16,P.p1),pe=P.p2*8,W=[[sinW,sinW],[triW,triW],[sawW,sqW]][m];let pc=0,pm=0;
 for(let i=0;i<n;i++){const t=i/SR,f=f0*(1+pe*Math.exp(-t/(.03*pk)));pm+=f*r/SR;pm-=pm|0;
  const I=2.2*Math.exp(-t/(tau*.5+.01))+.25;const inc=f*(1+I*W[1](pm)*.5)/SR;pc+=inc;pc-=Math.floor(pc);o[i]=(m==2?2*pc-1-blep(pc,Math.min(.45,Math.abs(inc))):W[0](pc))*Math.exp(-t/tau);}}
function resonant(o,n,m,P,tau,f0){const nd=.01*Math.pow(40,P.p2),nt=P.p1,lp=BQ('lp',500*Math.pow(36,nt),.7),hp=BQ('hp',150+nt*2500,.7),bp=BQ('bp',f0*2.7,3);let a=0,b=0;
 for(let i=0;i<n;i++){const t=i/SR,w=rnd();let s;
  if(m==0){a+=f0*(1+.4*Math.exp(-t/.01))/SR;b+=f0*1.47/SR;a-=a|0;b-=b|0;s=(Math.sin(TP*a)*.75+Math.sin(TP*b)*.35)*Math.exp(-t/Math.min(tau,.3))+hp(lp(w))*Math.exp(-t/nd)*.9;s*=Math.exp(-t/(tau*1.6));}
  else if(m==1){a+=f0*.3*(1+2.5*Math.exp(-t/.018))/SR;a-=a|0;s=Math.sin(TP*a)*Math.exp(-t/(tau*1.5))+lp(w)*Math.exp(-t/(nd*.25))*.45;}
  else{a+=f0/SR;a-=a|0;s=(Math.sin(TP*a)*.55*Math.exp(-t/(tau*.7))+lp(bp(w))*2.2*Math.exp(-t/nd))*Math.exp(-t/(tau*1.6));}
  o[i]=s;}}
function slap(o,n,m,P,tau,f0){const nb=[1,3,4][m],gap=.0105,rv=P.p1,cr=P.p2*(1+m*.6),bp=BQ('bp',f0*2.2,1.3),hp=BQ('hp',300,.7);
 const Dl=[.0231,.0297,.0371,.0411].map(d=>Math.round(d*SR)),C=Dl.map(d=>new Float32Array(d)),ci=[0,0,0,0],fbk=.5+rv*.42,kd=1+cr*14,kn=Math.tanh(kd);
 for(let i=0;i<n;i++){const t=i/SR;let e=0;for(let b=0;b<nb;b++){const tb=t-b*gap;if(tb>=0)e+=b==nb-1?Math.exp(-tb/(.01+tau*.5)):Math.exp(-tb/.005)*.8;}
  const x=hp(bp(rnd()))*1.8*e+Math.sin(TP*f0*t)*.4*Math.exp(-t/.02);let wet=0;
  for(let k=0;k<4;k++){const y=C[k][ci[k]];C[k][ci[k]]=x+y*fbk;ci[k]=(ci[k]+1)%Dl[k];wet+=y;}
  let y=Math.tanh((x+wet*.3*rv)*kd)/kn;if(m==2)y=Math.round(y*12)/12;o[i]=y;}}
function karplus(o,n,m,P,tau,f0){const N0=SR/f0,size=Math.ceil(N0)+8,buf=new Float32Array(size),a=.04+P.p1*.96,tw=P.p2;let l=0,w=0;
 for(let i=0;i<size;i++){l+=a*(rnd()-l);buf[i]=l;}
 const rd=p=>{p%=size;if(p<0)p+=size;const i0=p|0,u=p-i0;return buf[i0]+(buf[(i0+1)%size]-buf[i0])*u;};
 for(let i=0;i<n;i++){const t=i/SR,N=N0/(1+tw*1.2*Math.exp(-t/.07)),g=Math.exp(-(N/SR)/tau),x0=rd(w-N),x1=rd(w-N+1);
  let y=m==1?x0*.7+x1*.3:(x0+x1)*.5;if(m==2&&Math.random()<.5)y=-y;y*=g;buf[w]=y;w=(w+1)%size;o[i]=y;}}
function hatEnv(t,T,att,amt){return(att>0?Math.min(1,t/att):1)*Math.pow(Math.exp(-t/T),.35+1.65*amt);}
function noiseHat(o,n,m,P,tau,mu){const T=tau*.6,att=P.p2*.08,amt=P.p1,base=320*mu,f=Math.min(16000,6500*Math.sqrt(mu)),h1=BQ('hp',f,.7),h2=BQ('hp',f,.7),ph=new Float64Array(6),ST=[1,2,3,5,8];
 for(let i=0;i<n;i++){const t=i/SR;let x=0;
  if(m==0)x=rnd();
  else if(m==1){for(let k=0;k<6;k++){ph[k]+=base*RAT[k]/SR;ph[k]-=ph[k]|0;x+=ph[k]<.5?1:-1;}x=x/6+rnd()*.25;}
  else{for(let k=0;k<5;k++){ph[k]+=base*1.9*ST[k]/SR;ph[k]-=ph[k]|0;x+=(ph[k]<.3?1:-1)/(k+1);}}
  o[i]=h2(h1(x))*hatEnv(t,T,att,amt);}}
function noiseTone(o,n,m,P,tau,mu){const T=tau*.8,mix=P.p2,amt=P.p1,h=BQ('hp',4000,.7),ph=new Float64Array(6);
 for(let i=0;i<n;i++){const t=i/SR;let tone=0;
  if(m==0){ph[0]+=860*mu/SR;ph[1]+=2150*mu/SR;ph[0]-=ph[0]|0;ph[1]-=ph[1]|0;tone=Math.sin(TP*ph[0])*.6+Math.sin(TP*ph[1])*.5;}
  else if(m==1){for(let k=0;k<6;k++){ph[k]+=410*mu*RAT[k]/SR;ph[k]-=ph[k]|0;tone+=ph[k]<.5?1:-1;}tone/=6;}
  else{ph[1]+=1530*mu/SR;ph[1]-=ph[1]|0;const md=Math.sin(TP*ph[1])*3*Math.exp(-t/(T*.5+.005));ph[0]+=980*mu/SR;ph[0]-=ph[0]|0;tone=Math.sin(TP*ph[0]+md);}
  o[i]=(tone*(1-mix)+h(rnd())*mix)*hatEnv(t,T,.002,amt);}}
const acT=(m,tau)=>m==0?Math.min(tau,.15)*.5+.01:m==1?tau*1.2+.05:tau*2+.3;
function acHat(o,n,m,P,tau,mu){const T=acT(m,tau),att=P.p2*.05,hold=1+Math.floor((1-P.p1)*16),
 F=(m==2?[2400,3900,5300,7600,9800]:[3200,4800,6400,8900,11300]).map(f=>BQ('bp',Math.min(f*mu,18000),m==2?6:3.5)),hp=BQ('hp',m==2?1500:2600,.7),ph=new Float64Array(3),BELL=[512,1287,2033];let held=0;
 for(let i=0;i<n;i++){const t=i/SR,w=rnd();let x=0;for(const f of F)x+=f(w);x=hp(x)*.6+w*(m==0?.12:.07);
  if(m==2)for(let k=0;k<3;k++){ph[k]+=BELL[k]*mu/SR;ph[k]-=ph[k]|0;x+=Math.sin(TP*ph[k])*.18*Math.exp(-t/(T*1.4));}
  if(i%hold==0)held=x*(att>0?Math.min(1,t/att):1)*Math.exp(-t/T);o[i]=held;}}

/* ---------------- nouveaux algorithmes ---------------- */
// CLAP : plusieurs salves de bruit filtré décalées de quelques ms, puis une queue
function clap(o,n,m,P,tau,f0){const nb=m==2?0:2+Math.round(P.p1*5),gap=.004+P.p2*.018,tail=.012+tau*.55;
 if(m<2){const bp=BQ('bp',f0,m?1.1:1.6),hp=BQ('hp',f0*.45,.7),off=[];for(let b=0;b<nb;b++)off.push(b*gap*(m?1+.6*rnd():1));
  for(let i=0;i<n;i++){const t=i/SR;let e=0;for(let b=0;b<nb;b++){const tb=t-off[b];if(tb<0)continue;e+=b==nb-1?Math.exp(-tb/tail):Math.exp(-tb/.0032)*(m?.6+.4*Math.abs(Math.sin(b*7.1)):.85);}
   o[i]=hp(bp(rnd()))*e;}}
 else{const N=6+Math.round(P.p1*14),cl=[];for(let k=0;k<N;k++)cl.push({t:Math.random()*(.015+P.p2*.06),f:BQ('bp',f0*(.7+Math.random()*.7),1.3),g:.5+Math.random()*.5});
  for(let i=0;i<n;i++){const t=i/SR,w=rnd();let s=0;for(const c of cl){const tb=t-c.t;if(tb<0)continue;s+=c.f(w)*c.g*(Math.exp(-tb/.004)*.7+Math.exp(-tb/tail)*.35);}o[i]=s;}}}
// SNAP : claquement de doigts / clic de langue / rim
function snap(o,n,m,P,tau,f0){const br=P.p1,bo=P.p2;
 if(m==0){const bp=BQ('bp',f0*(.7+br*.8),3.5),bp2=BQ('bp',f0*2.1,5),lp=BQ('lp',420,.8),T=.006+tau*.08;
  for(let i=0;i<n;i++){const t=i/SR,w=rnd();o[i]=(bp(w)*1.4+bp2(w)*br*.6)*Math.exp(-t/T)+lp(w)*bo*2.5*Math.exp(-t/.012);}}
 else if(m==1){const r=RES(f0*.55,.012+tau*.05),r2=RES(f0*.55*2.3,.006+tau*.02);
  for(let i=0;i<n;i++){const t=i/SR,x=i<3?1:0,w=rnd()*Math.exp(-t/.0015)*.3*br;o[i]=(r(x+w)*.05+r2(x)*.03*bo);}}
 else{const r=RES(f0*.45,.02+tau*.06),r2=RES(f0*.45*1.63,.012+tau*.04),hp=BQ('hp',1800,.7);
  for(let i=0;i<n;i++){const t=i/SR,x=i<2?1:0,w=hp(rnd())*Math.exp(-t/.002);o[i]=r(x)*.04+r2(x)*.03*(.5+bo)+w*(.4+br*.8);}}}
// MÉTAL : synthèse modale à partiels inharmoniques
const METR=[[1,2,2.76,5.4,8.93,13.3],[1,1.47,1.83,2.34,2.95,3.61,4.2,5.3],[1,2.1,3.3,4.6,6.1,7.7],[1,1.52,2.22,2.75,3.37,4.1,5.2]];
function metal(o,n,m,P,tau,f0){const R=METR[m],st=1+P.p1*.35,br=P.p2,ph=new Float64Array(R.length),fr=R.map(r=>f0*Math.pow(r,st)),
 dec=R.map((r,k)=>tau*(m==3?2.2:1.2)/Math.pow(r,.5+(1-br)*.8)),amp=R.map((r,k)=>Math.pow(.75+br*.2,k)*(k?1:.8));
 for(let i=0;i<n;i++){const t=i/SR;let s=0;
  for(let k=0;k<R.length;k++){let f=fr[k];if(m==2)f*=1+.08*Math.exp(-t/.03)-.015*t;else if(m==3)f*=1+.012*(1-Math.exp(-t/.4));
   if(f>=SR*.45)continue;ph[k]+=f/SR;ph[k]-=ph[k]|0;s+=Math.sin(TP*ph[k])*amp[k]*Math.exp(-t/dec[k]);}
  if(m==2)s+=rnd()*Math.exp(-t/.02)*.15;o[i]=s*Math.min(1,t/.0006);}}
// BOIS : modes peu nombreux, excitation par mailloche
const WOODR=[[1,2.57,4.4],[1,2.7,5.2],[1,3.93,9.5],[1,1.5,2.63]];
function bois(o,n,m,P,tau,f0){const R=WOODR[m],hard=P.p1,res=.25+P.p2*1.6,lp=BQ('lp',1500+hard*12000,.7),
 rs=R.map((r,k)=>RES(f0*r,(m==2?.6:m==3?.35:.05)*res*tau/.1/Math.pow(r,.7))),g=R.map((r,k)=>[1,.5,.25][k]),mT=.0004+(1-hard)*.003;
 for(let i=0;i<n;i++){const t=i/SR,ex=lp(rnd())*Math.exp(-t/mT)+(i==0?1:0)*hard;let s=0;for(let k=0;k<R.length;k++)s+=rs[k](ex)*g[k];o[i]=s;}}
// FOLEY : papier froissé, goutte d'eau, cliquetis, souffle
function foley(o,n,m,P,tau,f0){const tx=P.p1,gr=P.p2;
 if(m==0){const rate=80+tx*900,bp=BQ('bp',f0*(.6+gr*2),.9),hp=BQ('hp',400,.7);let g=0;
  for(let i=0;i<n;i++){const t=i/SR;if(Math.random()<rate/SR)g=.4+Math.random()*.6;g*=.9965;o[i]=hp(bp(rnd()))*g*Math.exp(-t/(tau*1.3));}}
 else if(m==1){let ph=0;const T=.006+tau*.06,sw=1.5+tx*3;
  for(let i=0;i<n;i++){const t=i/SR,f=f0*(1+(sw-1)*(1-Math.exp(-t/(.004+gr*.02))));ph+=f/SR;ph-=ph|0;o[i]=Math.sin(TP*ph)*Math.exp(-t/T)*Math.min(1,t/.0004);}}
 else if(m==2){const N=3+Math.round(tx*12),cl=[];for(let k=0;k<N;k++)cl.push({t:Math.random()*(.02+tau*.6),r:RES(f0*(1.5+Math.random()*3)*(1+gr),.004+Math.random()*.01)});
  for(let i=0;i<n;i++){const t=i/SR;let s=0;for(const c of cl){const d=Math.abs(t-c.t)<.5/SR?1:0;s+=c.r(d)*.03;}o[i]=s;}}
 else{const bp=BQ('bp',f0*(.5+gr*2),.6+tx*2),A=.01+tau*.4;
  for(let i=0;i<n;i++){const t=i/SR;o[i]=bp(rnd())*Math.min(1,t/A)*Math.exp(-Math.max(0,t-A)/(tau*.7));}}}
// BEATBOX : sons de bouche par formants (voyelle + consonnes), comme en beatbox
const BVOW=[[300,870,2240],[450,1000,2400],[730,1090,2440],[530,1840,2480],[270,2290,3010]];
function bvow(x){x=clamp(x)*4;const i=Math.min(3,Math.floor(x)),u=x-i;return BVOW[i].map((a,k)=>a+(BVOW[i+1][k]-a)*u);}
function BPf(f,Q){return BQ('bp',f,Q);}
function bbox(o,n,m,P,tau,f0){const V=bvow(P.p1),cs=.4+P.p2*1.6;
 const glott=(f,t)=>{const p=(f*t)%1;return p<.6?Math.sin(Math.PI*p/.6)**2:0;};
 const voiced=(f,t,F,g)=>{let s=glott(f,t)-.3;return s*g;};
 const F=V.map((f,k)=>BPf(f,f/[80,100,140][k]));
 if(m==0||m==1||m==7){ // B, D : lèvres / langue + corps grave ; Hm : nasale grave tenue
  let ph=0;const pe=m==7?0:(m==0?2.2:1.2),peT=m==0?.035:.018,T=m==7?tau*1.4:tau*(m==0?1:.7),lp=BQ('lp',m==1?2500:900,.7),nas=BQ('bp',260,3);
  for(let i=0;i<n;i++){const t=i/SR,f=f0*(1+pe*Math.exp(-t/peT));ph+=f/SR;ph-=ph|0;
   let s=Math.sin(TP*ph)*Math.exp(-t/T);
   if(m==7){const g=glott(f0,t)-.3;s=s*.6+nas(g)*2.5*Math.min(1,t/.02)*Math.exp(-t/T);}
   else{const pop=lp(rnd())*Math.exp(-t/(.004*cs))*(m==0?1.2:.8);const vx=(F[0](glott(f0*1.5,t)-.3)*.8)*Math.exp(-t/(.05*cs));s+=pop+vx*.6;}
   o[i]=s;}}
 else{ // plosives et fricatives
  const cfg=[null,null,{b:1200,q:.8,bt:.006,fr:[3000,1.2],fT:.06},{b:1900,q:2,bt:.005,fr:null,vow:1},{b:4800,q:1.5,bt:.003,fr:[7200,2.2],fT:.05},{b:2900,q:1.5,bt:.004,fr:[3300,1.6],fT:.22},{b:4200,q:2.5,bt:.0025,fr:null}][m];
  const bb=BPf(cfg.b,cfg.q),ff=cfg.fr?BPf(cfg.fr[0],cfg.fr[1]):null,fT=cfg.fr?cfg.fT*cs*(tau/.15):0,body=BQ('lp',220,.7);let ph=0;
  for(let i=0;i<n;i++){const t=i/SR,w=rnd();let s=bb(w)*Math.exp(-t/cfg.bt)*2.2;
   if(ff){const a=Math.min(1,t/.006);s+=ff(w)*a*Math.exp(-t/fT)*1.4;}
   if(cfg.vow){const g=glott(f0*1.4,t)-.3;s+=(F[0](g)+F[1](g)*.6)*Math.exp(-Math.max(0,t-.01)/(.04*cs))*(t>.008?1:0)*.9;}
   if(m==2){ph+=f0*.9/SR;ph-=ph|0;s+=Math.sin(TP*ph)*.35*Math.exp(-t/.03);}
   o[i]=s;}}}
// PERC SYNTH : zap, blip, laser, bulle
function zap(o,n,m,P,tau,f0){const sw=P.p1,sh=P.p2;let ph=0;
 for(let i=0;i<n;i++){const t=i/SR;let f;
  if(m==0)f=f0*(1+(4+sw*28)*Math.exp(-t/(.004+sw*.02)));
  else if(m==1)f=f0*(t<.012+sw*.03?2:1);
  else if(m==2)f=f0*(1+(3+sw*6)*Math.exp(-t/(.03+sw*.15)));
  else f=f0*(1+sw*2.5*(1-Math.exp(-t/(.01+tau*.2))));
  ph+=Math.min(f,SR*.45)/SR;ph-=ph|0;const s=Math.sin(TP*ph),q=ph<.5?1:-1,saw=2*ph-1;
  const wv=m==2?saw*(1-sh)+q*sh:s*(1-sh)+q*sh*.7;o[i]=wv*Math.exp(-t/tau)*Math.min(1,t/.0005);}}

/* ---------------- durée, rendu, couches ---------------- */
function lenFor(P,tau){const id=ALGOS[P.algo].id,m=P.mode;let s=tau*7+.03;
 if(id=='slap')s+=P.p1*1.5;
 else if(id=='nhat')s=tau*.6*7+.03;else if(id=='ntone')s=tau*.8*7+.03;
 else if(id=='achat')s=acT(m,tau)*(m==2?1.4:1)*5+.03+P.p2*.05;
 else if(id=='metal')s=tau*(m==3?2.2:1.2)*6+.05;
 else if(id=='bois')s=Math.max(.08,tau*(m==2?6:m==3?4:1.5)*1.6)+.03;
 else if(id=='clap')s=(.02+P.p2*.1)+(.012+tau*.55)*6;
 else if(id=='bbox')s=tau*(m==5?3:m==7?2:1.5)*5+.05;
 if(P.noise>0)s=Math.max(s,tauOf(P.ndec)*.5*7+.02);
 return Math.min(4,Math.max(.03,s));}
const OSX=id=>id=='fold'||id=='complex'||id=='slap'||id=='nhat'||id=='ntone'||id=='zap';
const HB=(()=>{const N=47,h=new Float32Array(N),c=(N-1)/2;let s=0;for(let i=0;i<N;i++){const k=i-c,x=k/2,sn=k==0?1:Math.sin(Math.PI*x)/(Math.PI*x),w=.42-.5*Math.cos(TP*i/(N-1))+.08*Math.cos(4*Math.PI*i/(N-1));h[i]=sn*w;s+=h[i];}for(let i=0;i<N;i++)h[i]/=s;return h;})();
function synth(o,n,P,tau){const a=P.algo,id=ALGOS[a].id,m=Math.min(P.mode,ALGOS[a].modes.length-1),st=Math.pow(2,(P.nt||0)/12),q=P.q;
 const f=ALGOS[a].mul?0:hzA(a,P.tune,q)*st,mu=mulOf(P.tune,q)*st,pk=Math.pow(2,(.5-(P.pcurve==null?.5:P.pcurve))*3),peT=(f<90?.045:f<200?.03:.022)*pk;
 switch(id){
  case 'fold':return foldDrum(o,n,m,P,tau,f,peT);
  case 'wt':return wtDrum(o,n,P,tau,f,WT[m<3?0:1][m%3],peT*.9);
  case 'simple':return simpleDrum(o,n,m,P,tau,f,pk);
  case 'complex':return complexDrum(o,n,m,P,tau,f,pk);
  case 'reso':return resonant(o,n,m,P,tau,f);
  case 'slap':return slap(o,n,m,P,tau,f);
  case 'karplus':return karplus(o,n,m,P,tau,f);
  case 'nhat':return noiseHat(o,n,m,P,tau,mu);
  case 'ntone':return noiseTone(o,n,m,P,tau,mu);
  case 'achat':return acHat(o,n,m,P,tau,mu);
  case 'clap':return clap(o,n,m,P,tau,f);
  case 'snap':return snap(o,n,m,P,tau,f);
  case 'metal':return metal(o,n,m,P,tau,f);
  case 'bois':return bois(o,n,m,P,tau,f);
  case 'foley':return foley(o,n,m,P,tau,f);
  case 'bbox':return bbox(o,n,m,P,tau,f);
  case 'zap':return zap(o,n,m,P,tau,f);}}
// couches communes ajoutées au son principal
function layers(o,n,P){let pk=0;for(let i=0;i<n;i++){const x=Math.abs(o[i]);if(x>pk)pk=x;}if(pk>0&&isFinite(pk))for(let i=0;i<n;i++)o[i]/=pk;else o.fill(0);
 if(P.noise>0){const T=tauOf(P.ndec)*.5,fc=300*Math.pow(2,P.ncol*6),bp=BQ(P.ncol>.75?'hp':'bp',fc,.8),g=P.noise*1.1;
  for(let i=0;i<n;i++){const t=i/SR,e=Math.exp(-t/T);if(e<1e-4)break;o[i]+=bp(rnd())*e*g*Math.min(1,t/.0008);}}
 if(P.click>0){const hp=BQ('hp',2500,.7),g=P.click*1.3,N=Math.min(n,Math.ceil(SR*.006));
  for(let i=0;i<N;i++){const t=i/SR;o[i]+=(hp(rnd())*.7+(((t*3200)%1)<.5?.6:-.6))*Math.exp(-t/.0009)*g;}}
 if(P.punch>0){const k=P.punch*2.2;for(let i=0;i<n;i++){const t=i/SR;o[i]*=1+k*Math.exp(-t/.014)-k*.35*Math.min(1,t/.03)*Math.exp(-t/.25);}}
 if(P.sat>0){const d=1+P.sat*9,dn=Math.tanh(d);for(let i=0;i<n;i++)o[i]=Math.tanh(o[i]*d)/dn;}
 if(P.crush>0){const hold=1+Math.floor(P.crush*P.crush*24),bits=Math.round(16-P.crush*12),Q=Math.pow(2,bits-1);let h=0;
  for(let i=0;i<n;i++){if(i%hold==0)h=Math.round(o[i]*Q)/Q;o[i]=h;}}}
const TGT={kick:-12,tom:-13,snare:-14,perc:-14,hat:-18,clap:-14,snap:-15,metal:-16,bois:-15,foley:-16,beatbox:-14,synth:-14};
function render(P,sr){if(sr)SR=sr;P=Object.assign({mode:0,tune:.5,decay:.4,p1:.5,p2:.5,nt:0,q:0,click:0,punch:0,pcurve:.5,sat:0,noise:0,ndec:.3,ncol:.6,crush:0},P);
 P.algo=Math.max(0,Math.min(ALGOS.length-1,P.algo|0));
 const tau=P.decay>.97?60:tauOf(P.decay),n=Math.ceil(lenFor(P,tau)*SR),id=ALGOS[P.algo].id;let o;
 if(OSX(id)){const SR0=SR,n2=n*2,o2=new Float32Array(n2);SR=SR0*2;try{synth(o2,n2,P,tau);}finally{SR=SR0;}
  o=new Float32Array(n);const N=HB.length,c=(N-1)>>1;for(let i=0;i<n;i++){let s=0;const b=2*i-c;for(let j=0;j<N;j++){const k=b+j;if(k>=0&&k<n2)s+=HB[j]*o2[k];}o[i]=s;}}
 else{o=new Float32Array(n);synth(o,n,P,tau);}
 layers(o,n,P);
 for(let i=0;i<Math.min(n,16);i++)o[i]*=i/16;
 const fe=Math.min(n,Math.floor(SR*.02));for(let i=0;i<fe;i++)o[n-1-i]*=i/fe;
 let pk=0,s2=0;for(let i=0;i<n;i++){const x=Math.abs(o[i]);if(x>pk)pk=x;}
 let end=0;for(let i=n-1;i>=0;i--)if(Math.abs(o[i])>pk*.03){end=i;break;}
 const nb=Math.max(1,Math.min(end+1,Math.floor(SR*.3)));for(let i=0;i<nb;i++)s2+=o[i]*o[i];
 const rms=Math.sqrt(s2/nb),tg=TGT[ALGOS[P.algo].fam]||-14;
 if(pk>0&&isFinite(pk)&&rms>0){const g=Math.min(.944/pk,Math.pow(10,tg/20)/rms);for(let i=0;i<n;i++)o[i]*=g;}else o.fill(0);
 return o;}
return{render,ALGOS,AI,tauOf,lenFor,setSR(x){SR=x;}};}
if(typeof self!=='undefined')self.TB_DRUM_DSP=TB_DRUM_DSP;
