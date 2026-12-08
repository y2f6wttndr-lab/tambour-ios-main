// Fichier fabriqué par outils/assembler.js — ne pas modifier à la main.
(function TB_SYNTH_WORKLET(MODS){
'use strict';
const SR=sampleRate,TP=2*Math.PI,CR=16;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x;
const rnd=()=>Math.random()*2-1;
const st2r=s=>Math.pow(2,s/12);
function blep(t,dt){if(t<dt){t/=dt;return t+t-t*t-1;}if(t>1-dt){t=(t-1)/dt;return t*t+t+t+1;}return 0;}
const coef=t=>1-Math.exp(-4.6/(Math.max(.0005,t)*SR));
// ---- enveloppe ADSR ----
class ADSR{constructor(){this.v=0;this.s=0;}
 on(leg){if(!leg||this.s==0||this.s==4)this.s=1;}
 off(){if(this.s)this.s=4;}
 tick(a,d,s,r){switch(this.s){
  case 1:this.v+=1/(Math.max(.0005,a)*SR);if(this.v>=1){this.v=1;this.s=2;}break;
  case 2:if(d!==this.dk){this.dk=d;this.dc=coef(d);}this.v+=(s-this.v)*this.dc;if(Math.abs(this.v-s)<1e-4){this.v=s;this.s=3;}break;
  case 3:this.v=s;break;
  case 4:if(r!==this.rk){this.rk=r;this.rc=coef(r);}this.v+=(0-this.v)*this.rc;if(this.v<1e-4){this.v=0;this.s=0;}break;}
  return this.v;}}
// ---- filtre d'état variable (TPT) + modes de JIANT ----
const FTYPES=['LP','HP','BP','COMB','COMB-','MS20','LP24'];
class Filt{constructor(){this.i1=0;this.i2=0;this.j1=0;this.j2=0;this.g=.5;this.k=1.4;this.a1=0;this.a2=0;this.a3=0;this.buf=null;this.w=0;this.cl=0;this.N=100;this.fb=0;this.d=.5;}
 set(type,fc,res,f0){this.type=type;fc=Math.min(Math.max(fc,16),SR*.45);
  if(type==3||type==4){this.N=Math.min(SR/20,Math.max(2,SR/f0));this.fb=(type==3?1:-1)*Math.min(.985,res*.99);this.d=Math.min(.99,fc/(SR*.25));if(!this.buf){this.buf=new Float32Array(Math.ceil(SR/20)+4);}return;}
  this.g=Math.tan(Math.PI*fc/SR);this.k=type==5?2-1.97*res:2-1.96*res;
  this.a1=1/(1+this.g*(this.g+this.k));this.a2=this.g*this.a1;this.a3=this.g*this.a2;
  if(type==6){const k2=1.414,a1=1/(1+this.g*(this.g+k2));this.b1=a1;this.b2=this.g*a1;this.b3=this.g*this.b2;this.k=2-1.6*res;this.a1=1/(1+this.g*(this.g+this.k));this.a2=this.g*this.a1;this.a3=this.g*this.a2;}}
 run(x){const t=this.type;
  if(t==3||t==4){const L=this.buf.length,N=this.N,rp=this.w-N;let r=rp;while(r<0)r+=L;const i0=r|0,u=r-i0,y0=this.buf[i0%L],y1=this.buf[(i0+1)%L],dl=y0+(y1-y0)*u;
   this.cl+=this.d*(dl-this.cl);const y=x+this.fb*this.cl;this.buf[this.w]=y;this.w=(this.w+1)%L;return y*.6;}
  if(t==5)x=Math.tanh(x*1.4);
  let v3=x-this.i2,v1=this.a1*this.i1+this.a2*v3,v2=this.i2+this.a2*this.i1+this.a3*v3;this.i1=2*v1-this.i1;this.i2=2*v2-this.i2;
  if(t==5){this.i1=Math.tanh(this.i1);return v2;}
  if(t==1)return x-this.k*v1-v2;if(t==2)return v1*this.k*.8;
  if(t==6){let w3=v2-this.j2,w1=this.b1*this.j1+this.b2*w3,w2=this.j2+this.b2*this.j1+this.b3*w3;this.j1=2*w1-this.j1;this.j2=2*w2-this.j2;return w2;}
  return v2;}}
// ---- LFO ----
function lfoWave(w,ph,st){const f=ph-Math.floor(ph);
 switch(w){case 0:return Math.sin(TP*f);case 1:return 1-4*Math.abs(f-.5);case 2:return 2*f-1;case 3:return f<.5?1:-1;
  case 4:{const k=Math.floor(ph);if(st.k!==k){st.k=k;st.sh=rnd();}return st.sh;}
  default:{const k=Math.floor(ph);if(st.k!==k){st.k=k;st.a=st.b==null?rnd():st.b;st.b=rnd();}const u=f*f*(3-2*f);return st.a+(st.b-st.a)*u;}}}

/* =================================== VOIX (JIANT VOICE) =================================== */
function kres(){return{a:0,b:0,c:0,y1:0,y2:0};}
function kset(r,f,bw){f=Math.min(f,SR*.45);const e=Math.exp(-Math.PI*bw/SR);r.c=-e*e;r.b=2*e*Math.cos(TP*f/SR);r.a=1-r.b-r.c;}
function krun(r,x){const y=r.a*x+r.b*r.y1+r.c*r.y2;r.y2=r.y1;r.y1=y;return y;}
function kanti(){return{a:1,b:0,c:0,x1:0,x2:0};}
function kaset(r,f,bw){const e=Math.exp(-Math.PI*bw/SR),c=-e*e,b=2*e*Math.cos(TP*f/SR),a=1-b-c;r.a=1/a;r.b=-b/a;r.c=-c/a;}
function karun(r,x){const y=r.a*x+r.b*r.x1+r.c*r.x2;r.x2=r.x1;r.x1=x;return y;}
// diagramme des voyelles du bouton VOWEL : i, e, è, a, o ouvert, o, ou (F1 F2 F3, voix d'homme)
const VCHART=[[270,2290,3010],[400,2100,2650],[580,1800,2600],[750,1250,2550],[600,950,2550],[450,850,2450],[320,850,2300]];
function chart(x){return chartInto(x,[0,0,0]);}
// [stabilité] même calcul, écrit dans un tampon réutilisé (aucune allocation dans le fil audio)
function chartInto(x,o){x=clamp(x)*(VCHART.length-1);const i=Math.min(VCHART.length-2,Math.floor(x)),u=x-i,A=VCHART[i],B=VCHART[i+1];for(let k=0;k<3;k++)o[k]=A[k]+(B[k]-A[k])*u;return o;}
const NOPH=Object.freeze({}),VBW=[60,90,150,200,260];
// phonèmes (46 dans JIANT ; ici le même jeu, valeurs d'après les tables publiées de Klatt 1980 / Hillenbrand 1995)
const PH={
 a:{t:'V',f:[750,1250,2550]},e:{t:'V',f:[450,1900,2550]},i:{t:'V',f:[280,2250,2950]},o:{t:'V',f:[460,850,2450]},u:{t:'V',f:[310,800,2300]},
 U:{t:'V',f:[330,1300,2400]},ih:{t:'V',f:[400,1900,2550]},eh:{t:'V',f:[580,1800,2600]},ae:{t:'V',f:[660,1700,2400]},aa:{t:'V',f:[750,1100,2450]},
 ao:{t:'V',f:[600,900,2450]},uh:{t:'V',f:[450,1050,2300]},ah:{t:'V',f:[620,1200,2550]},er:{t:'V',f:[480,1350,1650]},ax:{t:'V',f:[500,1450,2500]},
 p:{t:'S',v:0,f:[400,900,2300],b:[1100,1],asp:1},b:{t:'S',v:1,f:[400,900,2300],b:[1100,1]},
 t:{t:'S',v:0,f:[400,1700,2700],b:[3800,1.5],asp:1},d:{t:'S',v:1,f:[400,1700,2700],b:[3800,1.5]},
 k:{t:'S',v:0,f:[300,2100,2500],b:[2100,2],asp:1},g:{t:'S',v:1,f:[300,2100,2500],b:[2100,2]},
 ch:{t:'A',v:0,f:[350,2000,2700],fr:[3100,1.6],a:1},ts:{t:'A',v:0,f:[350,1800,2700],fr:[6200,2.2],a:1},j:{t:'A',v:1,f:[350,2000,2700],fr:[2900,1.6],a:.7},
 s:{t:'F',v:0,f:[350,1700,2700],fr:[6000,2.5],a:1},sh:{t:'F',v:0,f:[350,1900,2600],fr:[3000,1.8],a:1},f:{t:'F',v:0,f:[350,1000,2300],fr:[5200,.5],a:.35},
 z:{t:'F',v:1,f:[350,1700,2700],fr:[5800,2.3],a:.7},th:{t:'F',v:0,f:[350,1400,2600],fr:[5000,.5],a:.25},x:{t:'F',v:0,f:[350,1300,2400],fr:[1500,1],a:.55},
 h:{t:'H',v:0,f:null},m:{t:'N',f:[250,1000,2200]},n:{t:'N',f:[250,1700,2600]},ny:{t:'N',f:[250,2000,2800]},ng:{t:'N',f:[250,2200,2600]},
 l:{t:'L',f:[360,1300,2800]},r:{t:'T',f:[450,1500,1900]},rr:{t:'R',f:[450,1500,1900]},y:{t:'G',f:[280,2250,3000]},w:{t:'G',f:[300,700,2200]},
 '-':{t:'HOLD'}};
const isV=p=>PH[p]&&PH[p].t=='V';
// --- texte → phonèmes, par langue ---
function g2pES(w){const o=[];w=w.replace(/ny/g,'ñ');for(let i=0;i<w.length;i++){const c=w[i],n=w[i+1]||'',n2=w[i+2]||'';
 if('aeiouáéíóú'.includes(c)){o.push({á:'a',é:'e',í:'i',ó:'o',ú:'u'}[c]||c);continue;}
 if(c=='ü'){o.push('u');continue;}
 if(c=='c'&&n=='h'){o.push('ch');i++;continue;}
 if(c=='l'&&n=='l'){o.push('y');i++;continue;}
 if(c=='r'&&n=='r'){o.push('rr');i++;continue;}
 if(c=='r'){o.push(i==0||'lns'.includes(w[i-1]||'')?'rr':'r');continue;}
 if(c=='q'&&n=='u'){o.push('k');i++;continue;}
 if(c=='g'&&n=='u'&&'ei'.includes(n2)){o.push('g');i++;continue;}
 if(c=='g'&&'ei'.includes(n)){o.push('x');continue;}
 if(c=='c'&&'ei'.includes(n)){o.push('s');continue;}
 if(c=='c'){o.push('k');continue;}
 if(c=='z'){o.push('s');continue;}if(c=='j'){o.push('x');continue;}if(c=='h')continue;if(c=='v'){o.push('b');continue;}
 if(c=='ñ'){o.push('ny');continue;}if(c=='x'){o.push('k','s');continue;}
 if(c=='y'){o.push(i==w.length-1?'i':'y');continue;}
 if(PH[c])o.push(c);}
 // voyelles faibles (i, u) collées à une voyelle forte → semi-voyelles (diphtongues)
 for(let i=0;i<o.length;i++){const p=o[i];if(p!='i'&&p!='u')continue;const pr=o[i-1],nx=o[i+1];
  if((nx=='a'||nx=='e'||nx=='o')||(pr=='a'||pr=='e'||pr=='o'))o[i]=p=='i'?'y':'w';}
 return o;}
function g2pJA(w){const o=[];let i=0;const V='aeiou';
 while(i<w.length){const c=w[i],n=w[i+1]||'';
  if(V.includes(c)){o.push(c=='u'?'U':c);i++;continue;}
  if(c==n&&c!='n'){o.push('-c');i++;continue;}
  const tri=w.substr(i,3),bi=w.substr(i,2);
  if(tri=='shi'){o.push('sh','i');i+=3;continue;}if(tri=='chi'){o.push('ch','i');i+=3;continue;}if(tri=='tsu'){o.push('ts','U');i+=3;continue;}
  if(bi=='fu'){o.push('f','U');i+=2;continue;}if(bi=='sh'||bi=='ch'){o.push(bi);i+=2;continue;}
  if(c=='n'&&!V.includes(n)&&n!='y'){o.push('n','#');i++;continue;}
  if(n=='y'){o.push(c=='r'?'r':c,'y');i+=2;continue;}
  if(c=='r'){o.push('r');i++;continue;}if(c=='j'){o.push('j');i++;continue;}
  if(PH[c])o.push(c);i++;}return o;}
function g2pEN(w){const o=[];const R=[['tion',['sh','ax','n']],['igh',['aa','i']],['ough',['ao']],['th',['th']],['sh',['sh']],['ch',['ch']],['ph',['f']],['ck',['k']],['ng',['ng']],['qu',['k','w']],['wh',['w']],
 ['ee',['i']],['ea',['i']],['oo',['u']],['ou',['ah','u']],['ow',['o','u']],['ai',['e','i']],['ay',['e','i']],['oy',['o','i']],['oi',['o','i']],['er',['er']],['ir',['er']],['ur',['er']],['ar',['aa','r']],['or',['ao','r']]];
 const magic=/^[aeiou][bcdfgklmnprstvz]e$/;
 for(let i=0;i<w.length;){let hit=0;for(const[s,p]of R)if(w.startsWith(s,i)){o.push(...p);i+=s.length;hit=1;break;}if(hit)continue;
  const c=w[i],m3=w.substr(i,3);
  if('aeiou'.includes(c)){if(magic.test(m3)&&i+3==w.length){o.push({a:'e',e:'i',i:'aa',o:'o',u:'u'}[c]);if(c=='i')o.push('i');o.push(m3[1]=='c'?'s':m3[1]=='g'?'j':m3[1]);i+=3;continue;}
   o.push({a:'ae',e:'eh',i:'ih',o:'aa',u:'ah'}[c]);i++;continue;}
  if(c=='y'){o.push(i==0?'y':'i');i++;continue;}if(c=='c'){o.push('eiy'.includes(w[i+1]||'')?'s':'k');i++;continue;}
  if(c=='x'){o.push('k','s');i++;continue;}if(c=='e'&&i==w.length-1){i++;continue;}
  if(c=='r'){o.push('r');i++;continue;}if(c=='j'){o.push('j');i++;continue;}if(PH[c])o.push(c);i++;}
 return o;}
const SCAT=['du ba du ba','shu bi du wa','ba da ba da','du wap du wap','ski ba di bop','da di la da','bop shu wa','zu bi du bi'];
function syllabify(ph){const out=[];let cur={on:[],v:null,co:[]},pend=[];
 const push=()=>{if(cur.v)out.push(cur);cur={on:[],v:null,co:[]};};
 for(let i=0;i<ph.length;i++){const p=ph[i];
  if(p=='|'){if(cur.v){cur.co.push(...pend);pend=[];push();}continue;}
  if(p=='-'){push();out.push({on:[],v:'-',co:[]});continue;}
  if(p=='#'){if(cur.v){cur.co.push(...pend);pend=[];push();}continue;}
  if(p=='-c'){if(cur.v){cur.co.push('t');}continue;}
  if(isV(p)){if(cur.v){// consonnes entre deux voyelles : la dernière (ou un groupe valide) va à la syllabe suivante
    let k=pend.length;if(k>=2){const cl=pend[k-2]+pend[k-1];k=/^(p|b|t|d|k|g|f)(l|r)$/.test(cl)?k-2:k-1;}else k=k?k-1:0;
    cur.co.push(...pend.slice(0,k));const on=pend.slice(k);push();cur.on=on;}else cur.on=pend.slice();
   pend=[];cur.v=p;continue;}
  pend.push(p);}
 if(cur.v){cur.co.push(...pend);push();}return out;}
function lyricToSyl(text,lang){text=(text||'').toLowerCase().replace(/[^a-zñáéíóúü_\- ]/g,' ');const ph=[];
 for(const word of text.split(/\s+/).filter(Boolean)){const parts=word.split('_');parts.forEach((w,j)=>{
  const chunks=w.split(/(-)/);for(const c of chunks){if(c=='-'){ph.push('-');continue;}if(!c)continue;ph.push(...(lang==3?g2pJA(c):lang==2?g2pEN(c):g2pES(c)));}});ph.push('|');}
 return syllabify(ph);}
// durées de base (s) de chaque phase de consonne
function consPhases(p,lang,sc){const P=PH[p];if(!P)return[];const d=x=>x*sc;
 switch(P.t){
  case 'S':return[{k:'clo',p,dur:d(.045),v:P.v},{k:'bur',p,dur:d(.008)},...(P.asp?[{k:'asp',p,dur:d(lang==2?.04:.012)}]:[])];
  case 'A':return[{k:'clo',p,dur:d(.035),v:P.v},{k:'fri',p,dur:d(.07)}];
  case 'F':return[{k:'fri',p,dur:d(.085)}];
  case 'H':return[{k:'asp',p,dur:d(.06)}];
  case 'N':return[{k:'nas',p,dur:d(.06)}];
  case 'L':return[{k:'liq',p,dur:d(.05)}];
  case 'G':return[{k:'liq',p,dur:d(.04)}];
  case 'T':return[{k:'tap',p,dur:d(.025)}];
  case 'R':return[{k:'tap',p,dur:d(.022)},{k:'liq',p,dur:d(.02)},{k:'tap',p,dur:d(.022)},{k:'liq',p,dur:d(.02)},{k:'tap',p,dur:d(.022)}];}
 return[];}
const VOIX={
 init(V){const s=V.m={R:[kres(),kres(),kres(),kres(),kres()],NP:kres(),NZ:kanti(),F1:kres(),F2:kres(),gp:Math.random(),lu:0,tl:0,jit:1,shim:1,
  F:[500,1500,2500,3500,4500],AV:0,AF:0,AH:0,AN:0,burst:0,fr:[5000,2],seg:[],si:0,st:0,tg:null,rv:rnd(),rf:rnd(),rp:rnd(),prevV:null,vib:0,T3:new Float64Array(3)};return s;},
 noteOn(V,tr,leg){const s=V.m||VOIX.init(V),p=tr.p;s.rv=rnd();s.rf=rnd();s.rp=rnd();
  if(!leg){s.gp=Math.random();V.vt=0;}
  if(p.lang>0){const syl=tr.curSyl(V.t0);s.seg.length=0;s.si=0;s.st=0;
   const sc=(.45+p.cons*1.5)*(leg?.6:1);
   if(syl){if(syl.v!='-')for(const c of syl.on){const ph=consPhases(c,p.lang,sc);for(let q=0;q<ph.length;q++)s.seg.push(ph[q]);}s.vow=syl.v=='-'?(s.vow||'a'):syl.v;s.coda=syl.co;}
   else{s.vow='a';s.coda=[];}
   s.seg.push({k:'vow',p:s.vow,dur:1e9});}
  else{s.seg.length=0;}},
 noteOff(V,tr){const s=V.m;if(tr.p.lang>0&&s){const sc=.45+tr.p.cons*1.5;const rest=[];for(const c of(s.coda||[])){const ph=consPhases(c,tr.p.lang,sc);for(let q=0;q<ph.length;q++)rest.push(ph[q]);}
   if(rest.length){s.seg=s.seg.slice(0,s.si+1);s.seg[s.si].dur=s.st;for(let q=0;q<rest.length;q++)s.seg.push(rest[q]);s.seg.push({k:'end',dur:1e9});V.relDelay=rest.reduce((a,b)=>a+b.dur,0);}}},
 // calcul des cibles (toutes les 16 échantillons)
 ctrl(V,tr,dt){const s=V.m,p=tr.p,shift=clamp(p.shift+(V.mB||0)*.5,-1,1),sc=Math.pow(2,shift*.42)*(1+s.rf*p.rand*.06),
  bwk=1.75-1.35*p.reso,artic=p.artic,T3=s.T3;let F,AV=1-p.breath*.55,AF=0,AH=p.breath*.9,AN=0,fr=s.fr,burst=0;
  if(p.lang>0&&s.seg.length){let g=s.seg[s.si];s.st+=dt;while(g&&s.st>=g.dur&&s.si<s.seg.length-1){s.st-=g.dur;s.si++;g=s.seg[s.si];if(g.k=='bur')s.burst=1;}
   const P=PH[g.p]||NOPH;if(P.f)F=P.f;else{F=T3;for(let k=0;k<3;k++)T3[k]=s.F[k]/sc;}
   switch(g.k){
    case 'vow':F=PH[g.p].f;break;
    case 'clo':AV=g.v?.18:0;AH=0;T3[0]=200;T3[1]=P.f[1];T3[2]=P.f[2];F=T3;break;
    case 'bur':AV=g.v?.5:0;AF=.9;fr=P.b;break;
    case 'asp':AV=0;AH=.7+p.breath*.3;F=(PH[s.vow]||PH.a).f;break;
    case 'fri':AV=P.v?.55:0;AF=P.a;fr=P.fr;AH=P.v?0:.08;break;
    case 'nas':AV=.85;AN=1;break;
    case 'liq':AV=.9;break;
    case 'tap':AV=.35;break;
    case 'end':AV=0;AH=0;for(let k=0;k<3;k++)T3[k]=s.F[k]/sc;F=T3;break;}
   if(V.machine)AH*=.5;}
  else{// LANG OFF : VOWEL → VOWEL2 selon TALK
   const t=V.vt,tk=p.talk;let m=0;
   if(tk>0&&tk<=.5)m=1-Math.exp(-t*tk*14);
   else if(tk>.5){const r=1+(tk-.5)*14;s.tph=(s.tph||0)+dt*r*(1+.25*Math.sin(t*1.7+s.rv*3));m=.5-.5*Math.cos(TP*s.tph);}
   const x=clamp(p.vowel+(V.mA||0)*.5+s.rv*p.rand*.25),x2=clamp(p.vowel2+s.rv*p.rand*.25);F=chartInto(x+(x2-x)*m,T3);}
  const tf=.006+(1-artic)*.05,ta=.003+(1-artic)*.02,kf=1-Math.exp(-dt/tf),ka=1-Math.exp(-dt/ta);
  for(let k=0;k<5;k++){const tg=(k<3?F[k]:k==3?3500:4500)*sc;s.F[k]+=(tg-s.F[k])*kf;}
  s.AV+=(AV-s.AV)*ka;s.AF+=(AF-s.AF)*ka*1.6;s.AH+=(AH-s.AH)*ka;s.AN+=(AN-s.AN)*ka;s.fr=fr;
  for(let k=0;k<5;k++)kset(s.R[k],s.F[k],VBW[k]*bwk);
  kset(s.NP,270,100);kaset(s.NZ,450,100);kset(s.F1,fr[0],fr[0]/(fr[1]*2.2));kset(s.F2,fr[0]*1.45,fr[0]/(fr[1]*2.6));
  s.OQ=.68-p.buzz*.3;s.tc=.22+p.buzz*.7;},
 tick(V,tr,f){const s=V.m,p=tr.p;
  // vibrato ≈5,5 Hz ±20 ct après ≈0,3 s, aucun pendant un glissé ; BUZZ en haut : ni vibrato ni jitter (son machine)
  const mach=p.buzz>.88;if(!mach&&!V.gliding){const a=clamp((V.vt-.3)/.3);f*=1+.0116*a*Math.sin(TP*5.5*V.vt+s.rp);}
  f*=1+s.rp*p.rand*.015;
  const dt=f*s.jit/SR;s.gp+=dt;if(s.gp>=1){s.gp-=1;s.jit=mach?1:1+rnd()*.006*(1+p.rand*2);s.shim=mach?1:1+rnd()*.06;}
  const ph=s.gp,OQ=s.OQ,tpk=OQ*.62;let u=ph<tpk?.5*(1-Math.cos(Math.PI*ph/tpk)):ph<OQ?Math.cos(.5*Math.PI*(ph-tpk)/(OQ-tpk)):0;
  let du=(u-s.lu)/(dt*6+1e-9);s.lu=u;du=du>2?2:du<-2?-2:du;s.tl+=s.tc*(du-s.tl);
  const nz=rnd();let x=s.tl*s.AV*s.shim*.6+nz*s.AH*(.25+.75*u)*.35;
  if(s.AN>.01){const nx=karun(s.NZ,krun(s.NP,x));x=x+(nx-x)*s.AN;}
  let y=x;for(let k=0;k<5;k++)y=krun(s.R[k],y);
  let fz=0;if(s.AF>.002||s.burst>.002){const n2=rnd();fz=(krun(s.F1,n2)*.8+krun(s.F2,n2)*.45)*s.AF*.9+n2*s.burst*.6;s.burst*=.993;}
  return(y*1.6+fz)*.42;}};

/* =================================== ANIMAUX (JIANT ANIMAL) =================================== */
const GROUPS=['HOLD','TRILL','1+1','1+2','1+3','2+2','2+4','3+3','3+9','4+4','6+6','8+8','16+16','32+32'];
const GN=GROUPS.map(g=>{const m=g.match(/^(\d+)\+(\d+)$/);return m?[+m[1],+m[2]]:null;});
const tempK=T=>Math.max(.05,(T-2.57)/(22-2.57));  // loi de Dolbear : ≈2,4× plus rapide à 30 °C qu'à 14 °C
function BPn(){return{b0:0,b2:0,a1:0,a2:0,x1:0,x2:0,y1:0,y2:0};}
function bpset(r,f,Q){f=Math.min(Math.max(f,20),SR*.45);const w=TP*f/SR,al=Math.sin(w)/(2*Q),a0=1+al;r.b0=al/a0;r.b2=-al/a0;r.a1=-2*Math.cos(w)/a0;r.a2=(1-al)/a0;}
function bprun(r,x){const y=r.b0*x+r.b2*r.x2-r.a1*r.y1-r.a2*r.y2;r.x2=r.x1;r.x1=x;r.y2=r.y1;r.y1=y;return y;}
function rcOsc(){return{v:.4,o:1,lo:NaN,hi:NaN,Lc:0,Ld:0,kF:NaN,kC:NaN,kc:0,kd:0};}
// oscillateur RC à trigger de Schmitt (40106/4093) : charge et décharge exponentielles entre deux seuils
// [stabilité] mêmes formules ; chaque résultat est gardé tant que ses entrées restent identiques
function rcStep(r,F,cap,lo,hi,extra){if(r.lo!==lo||r.hi!==hi){r.lo=lo;r.hi=hi;r.Lc=Math.log((1-lo)/(1-hi));r.Ld=Math.log(hi/lo);r.kF=NaN;}
 if(r.kF!==F||r.kC!==cap){r.kF=F;r.kC=cap;const d=.08+.84*cap;r.kc=1-Math.exp(-r.Lc*F/(d*SR));r.kd=1-Math.exp(-r.Ld*F/((1-d)*SR));}const kc=r.kc,kd=r.kd;
 if(r.o){r.v+=(1-r.v)*kc+(extra||0);if(r.v>=hi)r.o=0;}else{r.v+=(0-r.v)*kd+(extra||0);if(r.v<=lo)r.o=1;}return r.o;}
const ANIMAL={
 init(V){V.m={cm:{f:rcOsc(),s:rcOsc(),g:rcOsc(),c:rcOsc(),dc:0,lp:0,tn:0},pu:{pc:0,cyc:0,bp:BPn(),dc:0},wh:{x:.001,y:0,cn:0,pn:0},
  wi:{ph:0,dr:0,drt:0,dt2:0,lp:0,lp2:0,dc:0},cc:0,gl:{ph:0,k:0,lx:.4,F1:BPn(),F2:BPn(),amp:1,per:1,lp:0,lsK:NaN,ls:1},ar:{t:0,k:0,tt:0,u:0},nz:0,szK:NaN,szR:1};return V.m;},
 noteOn(V,tr,leg){if(!V.m)ANIMAL.init(V);const a=V.m.ar;if(!leg){a.t=0;a.k=0;a.tt=0;}},
 noteOff(){},
 ctrl(){},
 // rythme d'appel commun (tous les modes sauf CMOS)
 // [stabilité] rend l'enveloppe ; la position dans l'appel est rangée dans a.u (avant : un tableau neuf à chaque échantillon)
 rhythm(V,p,re){const a=V.m.ar,g=p.group|0;a.tt+=1/SR;
  if(g==0){a.u=Math.min(1,a.tt*3);return 1;}
  a.t+=re/SR;if(a.t>=1){a.t-=1;a.k++;}const u=a.t;a.u=u;
  if(g==1)return Math.pow(Math.sin(Math.PI*u),.6);
  const G=GN[g],n=G[0],m=G[1],slot=a.k%(n+m);if(slot>=n)return 0;return u<.8?Math.pow(Math.sin(Math.PI*u/.8),.5):0;},
 hook(p,u,re){const nar=Math.min(1,16/Math.max(.01,re));return st2r(p.sweep*24*Math.exp(-u*5)*nar);},
 one(md,V,tr,f,pr){const p=tr.p,M=V.m;
  switch(md){
  case 0:{// CMOS : oscillateur RC une octave au-dessus de la note, déclenché et balayé par des oscillateurs lents
   const c=M.cm,h=p.hyst,w=.14+.3*Math.abs(h),ce=.5+h*.12,lo=Math.max(.04,ce-w/2),hi=Math.min(.96,ce+w/2);
   const rate=p.rate,gs=rcStep(c.s,rate,p.cap,.33,.66);
   let g3=1;if(p.cgroup>0){const o3=rcStep(c.g,Math.max(.03,rate*.06),.5,.33,.66);g3=o3?1:1-p.cgroup;}
   const fm=p.fm,span=fm/100*5,dir=h<0?-1:1,sw=(c.s.v-.5)/.33;
   c.tn+=.002*(rnd()-c.tn);const touch=1+p.touch*(c.tn*2.5+.05*Math.sin(TP*50*V.vt));
   const F=2*f*Math.pow(2,dir*span*sw*.5)*touch;
   const oc=p.couple>0?rcStep(c.c,F*1.5,.5,.33,.66):0;
   const of=rcStep(c.f,F,.5,lo,hi,p.couple>0?(oc?1:-1)*p.couple*.03:0);
   const gate=fm<30?1:Math.max(0,1-(fm-30)/10),gg=gate*(gs?1:0)+(1-gate);
   let s=(of?1:-1)*gg*g3*pr;c.dc+=.002*(s-c.dc);s-=c.dc;c.lp+=.45*(s-c.lp);return c.lp*.45;}
  case 1:{// PULSE : impulsions dans un résonateur accordé sur la note
   const q=M.pu,re=p.rate*tempK(p.temp),e=ANIMAL.rhythm(V,p,re),u=M.ar.u,fz=f*ANIMAL.hook(p,u,re),k=Math.max(1,Math.round(Math.pow(2,(1-p.click)*6)));
   q.pc+=fz*(1+p.detune*.04*rnd())/SR;let x=0;if(q.pc>=1){q.pc-=1;q.cyc++;if(q.cyc%k==0)x=1+p.detune*rnd()*.6;}
   const Q=1.2+p.q*p.q*60;if((M.cc&15)==0)bpset(q.bp,fz*(1+p.detune*.03),Q);
   const y=bprun(q.bp,x*e*pr),G=(SR/fz)*k*1.3/(1+40/Q);return Math.tanh(y*G);}
  case 2:{// WHSTL : syrinx à oscillateur de Hopf, le son naît au-dessus d'un seuil de pression
   const w=M.wh,re=p.rate*tempK(p.temp),e=ANIMAL.rhythm(V,p,re),u=M.ar.u;w.cn+=.003*(rnd()-w.cn);
   const press=pr*e*(p.press*1.2)+p.chaos*.35*w.cn,mu=(press-.3)*3,fz=f*ANIMAL.hook(p,u,re)*(1+p.chaos*.02*w.cn);
   const r2=w.x*w.x+w.y*w.y,kk=1+(900/SR)*(mu-r2);let x=w.x*kk,y=w.y*kk;const om=TP*fz/SR,co=Math.cos(om),si=Math.sin(om);
   w.x=x*co-y*si;w.y=x*si+y*co;if(r2<1e-8){w.x+=1e-4;}
   const amp=Math.sqrt(w.x*w.x+w.y*w.y)+1e-9;return(w.x+p.chaos*.4*(w.x*w.x-w.y*w.y)/amp)*.45;}
  case 3:{// WING : impulsion à bande limitée au battement d'ailes, dérive lente et effet Doppler
   const q=M.wi,re=p.rate*tempK(p.temp),e=ANIMAL.rhythm(V,p,re),u=M.ar.u;q.drt+=1/SR;if(q.drt>.25){q.drt=0;q.dt2=rnd();}q.dr+=.00008*((q.dt2||0)-q.dr);
   const dop=(p.group|0)==0?1:1+p.dopplr*.06*-Math.tanh((u-.5)*6),fz=f*st2r(q.dr*p.drift*2)*dop;
   const dt=Math.min(.45,fz/SR);q.ph+=dt;if(q.ph>=1)q.ph-=1;let pw=.28,s=(q.ph<pw?1:-1)-(blep(q.ph,dt))+blep((q.ph-pw+1)%1,dt);
   const c=1-Math.exp(-TP*Math.min(SR*.4,fz*(2+p.buzz*40))/SR);q.lp+=c*(s-q.lp);q.lp2+=c*(q.lp-q.lp2);q.dc+=.0015*(q.lp2-q.dc);return(q.lp2-q.dc)*e*pr*.8;}
  case 4:{// GLOTT : impulsion glottique dans deux formants (doublement de période puis chaos)
   const g=M.gl,re=p.rate,e=ANIMAL.rhythm(V,p,re),u=M.ar.u,fz=f*ANIMAL.hook(p,u,re),r=p.rough;
   g.ph+=fz/(SR*g.per);if(g.ph>=1){g.ph-=1;g.k++;
    if(r<=.5){g.amp=g.k%2?1-r*2:1;g.per=g.k%2?1+r*.3:1-r*.3;}
    else{const L=3.57+(r-.5)*.86;g.lx=L*g.lx*(1-g.lx);g.amp=.6+g.lx*.6;g.per=1+(g.lx-.5)*.5*(r-.5)*2;}}
   const x=g.ph<.55?Math.sin(Math.PI*g.ph/.55)**2:0,src=(x-.3)*g.amp;g.lp+=.5*(src-g.lp);
   if(g.lsK!==p.size){g.lsK=p.size;g.ls=Math.pow(2,p.size/24);}const ls=g.ls,m=p.mouth,F1=(300+m*500)*ls,F2=(700+m*550)*ls;
   if((M.cc&15)==0){bpset(g.F1,F1,6);bpset(g.F2,F2,8);}
   const nz=rnd()*p.air*.6,ex=g.lp+nz;return(bprun(g.F1,ex)*2.2+bprun(g.F2,ex)*1.4)*e*pr*.8;}}
  return 0;},
 tick(V,tr,f){V.m.cc=(V.m.cc+1)|0;const p=tr.p,pr=clamp(.35+.65*V.vel)*clamp(p.press*1.15+(V.mA||0)*.5,0,1.4)/1.15;
  const M=V.m;if(M.szK!==p.size){M.szK=p.size;M.szR=st2r(p.size);}const fz=p.mode==4?f:f*M.szR;
  if(tr.mx<1&&tr.pmode!=null&&tr.pmode!=p.mode){const a=tr.mx;const f0=tr.pmode==4?f:f*M.szR;return ANIMAL.one(tr.pmode,V,tr,f0,p.mode==0?1:pr)*(1-a)*AGAIN[tr.pmode|0]+ANIMAL.one(p.mode,V,tr,fz,p.mode==0?1:pr)*a*AGAIN[p.mode|0];}
  return ANIMAL.one(p.mode,V,tr,fz,p.mode==0?(.5+.5*V.vel):pr)*AGAIN[p.mode|0];}};
const AGAIN=[.6,1.8,1.4,.7,3];

/* =================================== NAPPES =================================== */
const CHORDS=[[0],[0,12],[0,7],[0,4,7],[0,3,7],[0,2,7],[0,5,7],[0,4,7,10],[0,4,7,11],[0,3,7,10],[0,4,7,10,14],[0,3,7,10,14],[0,4,7,14],[0,5,10,15],[0,7,12,19]];
const USPR=n=>n==1?[0]:Array.from({length:n},(_,i)=>-1+2*i/(n-1));
function chordNotes(p){let c=CHORDS[p.chord|0].slice();for(let k=0;k<(p.inv|0)&&c.length>1;k++){c.push(c.shift()+12);}
 if(p.spread>0)c=c.map((s,i)=>s+(i%2?Math.round(p.spread*2)*12:0));return c;}
const CRH=[1,2,3,4.07,5.1,6.3];
const NAPPE={
 init(V){V.m={ph:[],ev:Math.random()*TP,sub:0,lp:[0,0]};return V.m;},
 noteOn(V,tr,leg){if(!V.m)NAPPE.init(V);const s=V.m,p=tr.p;if(leg&&s.ph.length)return;s.dm=null;s.mul=null;
  s.cn=chordNotes(p);const U=Math.max(1,p.uni|0);s.U=U;
  // [stabilité] les tableaux de phases ne sont reconstruits que si l'accord (taille) ou l'unisson change : avant, trois cartographies par accord
  const nb=s.cn.length;
  if(s.ph.length!=nb||s.pp.length!=nb||s.ad.length!=nb||s.ph[0].length!=U+1||s.pp[0].length!=U*2){
   s.ph=Array.from({length:nb},()=>Array.from({length:U+1},()=>Math.random()));s.pp=Array.from({length:nb},()=>Array.from({length:U*2},()=>Math.random()));
   s.ad=Array.from({length:nb},()=>new Float32Array(8).map(()=>Math.random()*TP));}},
 noteOff(){},
 ctrl(V,tr,dt){const s=V.m,p=tr.p;s.ev+=dt*TP*(.02+p.evo*p.evo*2);const e=Math.sin(s.ev);V.cutMod=e*p.fbreath*2.2;s.e=e;
  // valeurs précalculées pour le bloc de contrôle (évite pow et allocations à chaque échantillon)
  const U=s.U,sp=s.sp&&s.sp.length==U?s.sp:(s.sp=USPR(U)),det=p.det*(1+.5*e*p.evoAmt)*(1+(V.mA||0)),wd=p.width*tr.img;
  if(!s.mul||s.mul.length!=s.cn.length)s.mul=new Float64Array(s.cn.length);for(let k=0;k<s.cn.length;k++)s.mul[k]=st2r(s.cn[k]);
  if(!s.dm||s.dm.length!=U){s.dm=new Float64Array(U);s.pl=new Float64Array(U);s.pr=new Float64Array(U);}
  for(let j=0;j<U;j++){s.dm[j]=1+sp[j]*det/1200*.693;const pn=sp[j]*wd;s.pl[j]=(1-pn)*.5;s.pr[j]=(1+pn)*.5;}
  s.cr=det;s.wd=wd;s.pw=s.pw||0;},
 tick(V,tr,f){const s=V.m,p=tr.p,U=s.U,eng=p.eng|0,t=V.vt,dm=s.dm,pl=s.pl,pr=s.pr;if(!dm)NAPPE.ctrl(V,tr,0);let L=0,R=0;
  for(let k=0;k<s.cn.length;k++){const fk=f*s.mul[k],ph=s.ph[k];
   if(eng==0||eng==3){for(let j=0;j<U;j++){const fr=fk*s.dm[j],dt=fr<SR*.45?fr/SR:.45;let q=ph[j]+dt;if(q>=1)q-=1;ph[j]=q;
     let v=2*q-1-blep(q,dt);if(eng==3){const sq=q<.5?1:-1;const m=.5+.5*Math.sin(s.ev*.7+j+k);v=v*(1-m*p.tex)+sq*m*p.tex*.7;v*=.7+.3*Math.sin(s.ad[k][j%8]+t*(.3+j*.11));}
     L+=v*s.pl[j];R+=v*s.pr[j];}
    if(p.mid>0){const dt=Math.min(.45,fk/SR);let q=ph[U]+dt;if(q>=1)q-=1;ph[U]=q;const v=(2*q-1-blep(q,dt))*p.mid*U*.4;L+=v*.5;R+=v*.5;}}
   else if(eng==1){const pp=s.pp[k],pwm=.4*p.tex;for(let j=0;j<U;j++){const pw=.5+pwm*Math.sin(TP*.6*t+j*1.3+k),fr=fk*s.dm[j],dt=fr<SR*.45?fr/SR:.45;
     let q=pp[j]+dt;if(q>=1)q-=1;pp[j]=q;let r=q+pw;if(r>=1)r-=1;const v=(2*q-1-blep(q,dt))-(2*r-1-blep(r,dt));L+=v*s.pl[j]*.8;R+=v*s.pr[j]*.8;}}
   else{const H=CRH,a=s.ad[k],dd=s.cr/1200*.3,wd=s.wd*.8;for(let h=0;h<6;h++){const fr=fk*H[h]*(1+(h%2?dd:-dd));if(fr>SR*.45)continue;
     a[h]+=TP*fr/SR;if(a[h]>TP)a[h]-=TP;const g=(1-p.tex*.85*(.5+.5*Math.sin(TP*(.15+h*.13)*t+h+k+s.ev)))/(h+1.5);const v=Math.sin(a[h])*g*2.2,pn=(h%2?1:-1)*wd;L+=v*(1-pn)*.5;R+=v*(1+pn)*.5;}}}
  if(p.sub>0){s.sub+=f*.5/SR;if(s.sub>=1)s.sub-=1;const v=Math.sin(TP*s.sub)*p.sub*1.4;L+=v;R+=v;}
  const nn=1/Math.sqrt(s.cn.length*Math.max(1,U*.6));V.oL=L*nn;V.oR=R*nn;return 0;}};

/* =================================== FM (4 opérateurs) =================================== */
// MOD[a][i] = opérateurs qui modulent l'opérateur i ; CAR[a] = porteuses
const FMALG=[
 {n:'4→3→2→1',mod:[[1],[2],[3],[]],car:[0]},
 {n:'(3+4)→2→1',mod:[[1],[2,3],[],[]],car:[0]},
 {n:'4→3→1 + 2→1',mod:[[1,2],[],[3],[]],car:[0]},
 {n:'4→(2,3)→1',mod:[[1,2],[3],[3],[]],car:[0]},
 {n:'2→1 + 4→3',mod:[[1],[],[3],[]],car:[0,2]},
 {n:'4→(1,2,3)',mod:[[3],[3],[3],[]],car:[0,1,2]},
 {n:'4→3 + 1 + 2',mod:[[],[],[3],[]],car:[0,1,2]},
 {n:'1+2+3+4 (orgue)',mod:[[],[],[],[]],car:[0,1,2,3]}];
const FMW=[x=>Math.sin(x),x=>{const s=Math.sin(x);return s>0?s:0;},x=>Math.abs(Math.sin(x)),x=>{const s=Math.sin(x);return Math.cos(x)>0?s:0;}];
const FM={
 init(V){V.m={ph:new Float64Array(4),o:new Float64Array(4),fb:[[0,0],[0,0],[0,0],[0,0]],env:[new ADSR(),new ADSR(),new ADSR(),new ADSR()],isC:new Uint8Array(4),dr:new Float64Array(4),drOk:0};return V.m;},
 noteOn(V,tr,leg){if(!V.m)FM.init(V);const s=V.m;if(!leg)for(let i=0;i<4;i++){s.env[i].v=0;}for(let i=0;i<4;i++)s.env[i].on(leg);},
 noteOff(V){const s=V.m;if(s)for(let i=0;i<4;i++)s.env[i].off();},
 ctrl(V,tr){const s=V.m,p=tr.p,A=FMALG[p.alg|0],C=A.car;s.ks=Math.pow(2,-(p.ks||0)*(V.note-60)/24);
  for(let i=0;i<4;i++){let c=0;for(let j=0;j<C.length;j++)if(C[j]===i){c=1;break;}s.isC[i]=c;const o=p.ops[i];s.dr[i]=Math.pow(2,o.det/1200)*o.ratio;}s.drOk=1;},
 tick(V,tr,f){const s=V.m,p=tr.p,A=FMALG[p.alg|0],ops=p.ops,bA=1+(V.mA||0),bB=clamp((V.mB||0)+1,0,2);if(!s.drOk)FM.ctrl(V,tr);const ks=s.ks;
  for(let i=3;i>=0;i--){const op=ops[i],e=s.env[i].tick(op.a*ks,op.d*ks,op.s,op.r*ks),fr=op.fix?op.fhz:f*s.dr[i];
   s.ph[i]+=TP*fr/SR;if(s.ph[i]>TP*1e3)s.ph[i]-=TP*1e3;
   let m=0;const MI=A.mod[i];for(let q=0;q<MI.length;q++)m+=s.o[MI[q]]*7;
   const fbv=op.fb*bB*(s.fb[i][0]+s.fb[i][1])*.5*3.2;
   const lv=op.lvl*(1-op.vel+op.vel*V.vel)*(s.isC[i]?1:bA*p.bright);
   const y=FMW[op.wave|0](s.ph[i]+m+fbv)*e*lv;s.fb[i][1]=s.fb[i][0];s.fb[i][0]=y;s.o[i]=y;}
  let out=0;const C=A.car;for(let q=0;q<C.length;q++)out+=s.o[C[q]];return out/Math.sqrt(C.length);},
 done(V){const s=V.m;if(!s)return true;const C=FMALG[V.tr.p.alg|0].car;for(let q=0;q<C.length;q++)if(s.env[C[q]].s!=0)return false;return true;}};

const KINDS={voix:VOIX,animal:ANIMAL,nappe:NAPPE,fm:FM};
// [modules] moteurs de son ajoutés (moteur/module-*.js) : chacun reçoit les outils communs et rend { init, noteOn, noteOff, ctrl?, tick }
if(MODS)for(const k in MODS){try{KINDS[k]=MODS[k]({SR,TP,CR,clamp,rnd,st2r,blep,coef,ADSR,Filt});}catch(e){}}

/* =================================== VOIX DE POLYPHONIE =================================== */
// [interface] chaque note est comptée : un note-off du séquenceur ne coupe plus une note tenue au clavier (même numéro).
// [stabilité] constantes des calculs de contrôle (avant : recréées toutes les 16 échantillons)
const LFOD=[-1,0,1,3,4,5,6],KTRK=[0,.5,1,1],MDI=Object.assign(Object.create(null),{pitch:0,cut:1,res:2,amp:3,A:4,B:5,pan:6});
function chRd(B,N,w,d){let r=w-d;while(r<0)r+=N;const i0=r|0,u=r-i0;return B[i0%N]+(B[(i0+1)%N]-B[i0%N])*u;}
class Voice{constructor(tr,i){this.tr=tr;this.i=i;this.act=0;this.gate=0;this.note=60;this.vel=1;this.age=0;this.env=new ADSR();this.env2=new ADSR();
 this.fl=new Filt();this.fr=new Filt();this.lfo={ph:0,st:{}};this.cs=0;this.pan=0;this.det=0;this.vt=0;this.semi=60;this.from=60;this.gt=0;this.gd=0;this.gliding=0;this.m=null;this.rnd=0;this.oL=0;this.oR=0;this.mA=0;this.mB=0;this.cutMod=0;this.fade=0;this.pend=null;this.relDelay=0;}}
class Track{
 constructor(kind,p){this.kind=kind;this.K=KINDS[kind]||KINDS.fm;this.p=p;this.v=Array.from({length:8},(_,i)=>new Voice(this,i));this.stack=[];this.sus=0;this.held=new Set();this.cnt=new Map();this.pb=0;this.mw=0;
  this.lfo={ph:0,st:{}};this.img=1;this.mx=1;this.pmode=p.mode;this.syl=null;this.sylKey='';this.sylI=-1;this.sylT=-1;this.age=0;
  this.ch={b:new Float32Array(Math.ceil(SR*.05)),w:0,ph:0};this.src=new Float64Array(7);this.md=new Float64Array(7);}
 setP(k,v){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m){this.p.ops[+m[1]-1][ks[1]]=v;return;}}
  if(k=='mode'&&this.kind=='animal'&&v!==this.p.mode){this.pmode=this.p.mode;this.mx=0;}
  this.p[k]=v;}
 // syllabe courante (même syllabe pour toutes les notes d'un accord → chœur)
 curSyl(t){const p=this.p,key=p.lang+'|'+p.lyric+'|'+p.text;
  if(key!==this.sylKey){this.sylKey=key;const txt=p.lyric>0?SCAT[(p.lyric-1)%8]:(p.text||'');this.syl=lyricToSyl(txt||(p.lang==3?'ra ra ra':p.lang==2?'la la la':'la la la'),p.lang);this.sylI=-1;}
  if(!this.syl.length)return null;
  if(p.pos>0)return this.syl[(p.pos-1)%this.syl.length];
  if(Math.abs(t-this.sylT)>.004){this.sylI=(this.sylI+1)%this.syl.length;this.sylT=t;}return this.syl[this.sylI];}
 alloc(){const n=Math.max(1,Math.min(this.maxPoly||8,this.p.poly|0));let best=null;
  for(let i=0;i<n;i++){const v=this.v[i];if(!v.act)return v;}
  for(let i=0;i<n;i++){const v=this.v[i];if(!v.gate&&(!best||v.age<best.age||best.gate))best=v;}
  if(best)return best;for(let i=0;i<n;i++){const v=this.v[i];if(!best||v.age<best.age)best=v;}return best;}
 start(v,note,vel,t,leg,det=0,pan=0){const p=this.p;this.age++;
  v.age=this.age;v.note=note;v.vel=vel;v.gate=1;v.det=det;v.pan=pan;v.t0=t;v.relDelay=0;
  const gl=p.glide>0&&v.act&&(leg||p.vmode==1),voxLeg=this.kind=='voix'&&p.lang>0&&leg&&v.act;
  if(gl||voxLeg){v.from=v.semi;v.gt=0;v.gd=Math.max(gl?p.glide:0,voxLeg?.06:0);v.gliding=1;}else{v.semi=note;v.from=note;v.gd=0;v.gliding=0;}
  if(!v.act||!leg){v.vt=0;v.env.on(false);v.env2.on(false);if(p.lfoMode==0){v.lfo.ph=p.lfoPhase||0;}v.lt=0;}
  else{v.env.on(true);v.env2.on(true);}
  v.act=1;v.rnd=Math.random();this.K.noteOn(v,this,leg&&v.act);}
 noteOn(note,vel,t){const p=this.p;this.cnt.set(note,(this.cnt.get(note)||0)+1);this.held.add(note);const k=this.stack.indexOf(note);if(k>=0)this.stack.splice(k,1);this.stack.push(note);
  const vm=p.vmode|0;
  if(vm==0){const v=this.alloc();if(v.act&&v.gate){v.pn=note;v.pv=vel;v.pt=t;v.pend=1;v.fade=1;return;}this.start(v,note,vel,t,false);return;}
  const tgt=this.pick(),leg=vm==2&&this.stack.length>1;
  if(vm==3){const U=Math.max(2,Math.min(8,p.uniN|0)),sp=USPR(U);for(let j=0;j<U;j++)this.start(this.v[j],tgt,vel,t,leg&&this.v[j].act,sp[j]*p.uniDet,sp[j]*this.img);for(let j=U;j<8;j++)if(this.v[j].act){this.v[j].gate=0;this.v[j].env.off();}return;}
  this.start(this.v[0],tgt,vel,t,(vm==2&&this.v[0].gate)||false);}
 pick(){const s=this.stack,pr=this.p.prio|0;if(!s.length)return 60;if(pr==1)return Math.min(...s);if(pr==2)return Math.max(...s);return s[s.length-1];}
 noteOff(note,t){const nc=(this.cnt.get(note)||0)-1;if(nc>0){this.cnt.set(note,nc);return;}this.cnt.delete(note);this.held.delete(note);if(this.sus)return;const k=this.stack.indexOf(note);if(k>=0)this.stack.splice(k,1);const vm=this.p.vmode|0;
  if(vm==0){for(const v of this.v)if(v.act&&v.gate&&v.note==note)this.rel(v);return;}
  if(this.stack.length){const n=this.pick(),U=vm==3?Math.max(2,this.p.uniN|0):1;for(let vi=0;vi<8;vi++){if(vm!=3&&vi>0)break;const v=this.v[vi];if(v.act&&v.note!==n){const vel=v.vel;this.start(v,n,vel,t,true,v.det,v.pan);}}return;}
  for(const v of this.v)if(v.act&&v.gate)this.rel(v);}
 rel(v){v.gate=0;this.K.noteOff(v,this);if(v.relDelay>0){v.relT=v.relDelay;}else{v.env.off();v.env2.off();}}
 susOff(){this.sus=0;for(const v of this.v)if(v.act&&v.gate&&!this.held.has(v.note)){const k=this.stack.indexOf(v.note);if(k>=0)this.stack.splice(k,1);this.rel(v);}}
 allOff(){this.held.clear();this.cnt.clear();this.stack=[];for(const v of this.v){v.act=0;v.gate=0;v.env.s=0;v.env.v=0;v.pend=0;}}
 render(L,R,i0,i1,T){const p=this.p,K=this.K,kind=this.kind;
  if(this.mx<1)this.mx=Math.min(1,this.mx+(i1-i0)/(SR*.6));
  // LFO de piste (FREE)
  const lr=p.lfoRate,lfoFree=p.lfoMode==1;
  const VV=this.v;for(let vi=0;vi<VV.length;vi++){const v=VV[vi];if(!v.act)continue;
   for(let i=i0;i<i1;i++){
    if(v.cs<=0){v.cs=CR;const dt=CR/SR;
     // fondu de vol de voix
     if(v.fade>0&&v.pend){v.fade-=.25;if(v.fade<=0){this.start(v,v.pn,v.pv,v.pt,false);v.pend=0;v.fade=0;}}
     if(v.relT>0){v.relT-=dt;if(v.relT<=0){v.relT=0;v.env.off();v.env2.off();}}
     // glissé (en S pour la voix, linéaire ailleurs)
     if(v.gd>0){v.gt+=dt;let u=Math.min(1,v.gt/v.gd);if(kind=='voix')u=u*u*(3-2*u);v.semi=v.from+(v.note-v.from)*u;if(u>=1){v.gd=0;v.gliding=0;}}else v.semi=v.note;
     // LFO
     let lph;if(lfoFree){lph=this.lfo.ph;}else{v.lfo.ph+=lr*dt;lph=v.lfo.ph;}
     const fade=p.lfoFade>0?clamp(v.vt/p.lfoFade):1,lv=lfoWave(p.lfoWave|0,lph,lfoFree?this.lfo.st:v.lfo.st)*fade;
     const e2=v.env2.v;
     // matrice : sources → destinations
     // [stabilité] sources et destinations dans deux tampons de la piste (avant : un tableau et un objet neufs toutes les 16 échantillons)
     const SRC=this.src,MD=this.md;SRC[0]=0;SRC[1]=lv;SRC[2]=e2;SRC[3]=v.vel;SRC[4]=(v.note-60)/24;SRC[5]=v.rnd*2-1;SRC[6]=this.mw;MD.fill(0);
     const lfoD=LFOD[p.lfoDest|0];if(lfoD>=0)MD[lfoD]+=lv*p.lfoDepth;
     const mods=p.mods;if(mods)for(let q=0;q<mods.length;q++){const s=mods[q];if(!s||!s.src||!s.dst)continue;const di=MDI[s.dst];if(di===undefined)continue;MD[di]+=SRC[s.src]*s.amt;}
     const edi=p.envDest|0;
     v.mA=MD[4]+(edi===2?v.env.v*p.envAmt:0);v.mB=MD[5];
     // hauteur : profondeur 1 = ±12 demi-tons (LFO, matrice), ±24 pour l'enveloppe
     v.pMod=MD[0]*12+(edi===1?v.env.v*p.envAmt*24:0);
     v.aMod=MD[3];v.panM=MD[6];v.mCut=MD[1];v.mRes=MD[2];
     if(K.ctrl)K.ctrl(v,this,dt);
     const ft=p.ftype|0,kt=KTRK[p.keytrk|0]*(v.semi-60)/12,oct=kt+MD[1]*4+(edi===0?v.env.v*p.envAmt*6:0)+(v.cutMod||0),
      fc=p.cut*Math.pow(2,oct),res=clamp(p.res+MD[2]*.5,0,.99),f0=440*st2r(v.semi-69+this.pb);
     v.fl.set(ft,fc,res,f0);if(kind=='nappe')v.fr.set(ft,fc,res,f0);
     const pn=clamp(v.pan+p.pan+(v.panM||0),-1,1);v.gl=Math.cos((pn+1)*Math.PI/4);v.gr=Math.sin((pn+1)*Math.PI/4);
     v.vg=(1-p.vel+p.vel*v.vel);}
    v.cs--;v.vt+=1/SR;
    // [stabilité] Math.pow seulement quand la hauteur change (avant : à chaque échantillon, un cinquième du temps des synthés)
    const fx=v.semi-69+this.pb+(v.pMod||0)+p.tune+v.det/100;if(fx!==v.fx){v.fx=fx;v.fq=440*st2r(fx);}const f=v.fq;
    const e=v.env.tick(p.atk,p.dec,p.sus,p.rel);v.env2.tick(p.a2,p.d2,p.s2,p.r2);
    let fadeG=v.pend?Math.max(0,v.fade):1;
    const g=e*v.vg*(1+(v.aMod||0))*fadeG*p.gain;
    let sl,sr;
    if(kind=='nappe'){K.tick(v,this,f);sl=v.fl.run(v.oL)*g;sr=v.fr.run(v.oR)*g;}
    else{const s=v.fl.run(K.tick(v,this,f))*g;sl=s*v.gl;sr=s*v.gr;}
    // garde-fou : une valeur invalide tue la voix au lieu de la bloquer (les modules réinitialisent V.m au prochain noteOn)
    if(sl!==sl||sr!==sr||Math.abs(sl)>1e4){v.fl=new Filt();v.fr=new Filt();v.m=null;v.act=0;v.gate=0;v.env.s=0;v.env.v=0;v.pend=0;break;}
    L[i]+=sl;R[i]+=sr;
    if(v.env.s==0&&!v.pend&&!(v.relT>0)){if(kind!='fm'||K.done(v)){v.act=0;v.gate=0;break;}}
    if(kind=='fm'&&!v.gate&&v.env.s==0&&K.done(v)){v.act=0;break;}}}
  if(lfoFree)this.lfo.ph+=lr*(i1-i0)/SR;
  // chorus intégré des nappes
  if(kind=='nappe'&&p.chorus>0){const c=this.ch,B=c.b,N=B.length,mx=p.chorus;
   for(let i=i0;i<i1;i++){c.ph+=.35/SR;const m=(L[i]+R[i])*.5;B[c.w]=m;
    const d1=SR*(.009+.004*Math.sin(TP*c.ph)),d2=SR*(.011+.004*Math.sin(TP*c.ph+2.1));
    L[i]+=chRd(B,N,c.w,d1)*mx*.7;R[i]+=chRd(B,N,c.w,d2)*mx*.7;c.w=(c.w+1)%N;}}}}

/* =================================== PROCESSEUR =================================== */
class TBSynth extends AudioWorkletProcessor{
 constructor(o){super();const op=o.processorOptions||{};this.tr=new Track(op.kind,op.params);if(op.eco)this.tr.maxPoly=4;if(op.maxPoly)this.tr.maxPoly=op.maxPoly;this.pw=Math.pow(10,-1.8);this.lg=1;this.tr.img=op.params.img==null?1:op.params.img;this.ev=[];
  (op.events||[]).forEach(e=>this.ev.push(e));this.ev.sort((a,b)=>a.t-b.t);this.cnt=0;
  this.port.onmessage=e=>{const d=e.data,arr=Array.isArray(d)?d:[d];for(const m of arr){if(m.t!=null)this.ev.push(m);else this.apply(m);}this.ev.sort((a,b)=>a.t-b.t);};}
 apply(m){const T=this.tr;switch(m.y){
  case 'on':T.noteOn(m.n,m.v==null?1:m.v,m.t||currentTime);break;
  case 'off':T.noteOff(m.n,m.t||currentTime);break;
  case 'p':T.setP(m.k,m.v);if(m.k=='img')T.img=m.v;break;
  case 'P':T.p=m.p;T.img=m.p.img==null?1:m.p.img;break;
  case 'pb':T.pb=m.v;break;case 'mw':T.mw=m.v;break;
  case 'sus':if(m.v)T.sus=1;else T.susOff();break;
  case 'all':T.allOff();break;
  case 'syl':T.sylI=(m.i|0)-1;T.sylT=-1;break;
  case 'sleep':this.sleep=!!m.v;if(this.sleep)T.allOff();break;}}
 process(ins,outs){if(this.sleep){this.ev.length=0;const O=outs[0];if(O){O[0].fill(0);if(O[1])O[1].fill(0);}return true;}const out=outs[0],L=out[0],R=out[1]||out[0],n=L.length,t0=currentTime,dtb=n/SR;
  let i0=0;while(this.ev.length&&this.ev[0].t<t0+dtb){const e=this.ev.shift();const i=Math.max(0,Math.min(n,Math.round((e.t-t0)*SR)));if(i>i0){this.tr.render(L,R,i0,i,t0);i0=i;}this.apply(e);}
  if(i0<n)this.tr.render(L,R,i0,n,t0);
  // niveleur toujours actif (comme sur JIANT) : chaque son reste à un volume régulier
  const lev=this.tr.p.lev==null?1:this.tr.p.lev;
  if(lev>0){let s2=0;for(let i=0;i<n;i++)s2+=L[i]*L[i]+R[i]*R[i];const pw=s2/(2*n),tg=Math.pow(10,-1.8);
   if(pw>1e-7)this.pw+=(pw-this.pw)*(pw>this.pw*this.lg*this.lg?.06:.004);
   let g=Math.sqrt(tg/Math.max(this.pw,1e-9));g=g<.5?.5:g>3?3:g;g=1+(g-1)*lev;const g0=this.lg;this.lg+=(g-this.lg)*(g<this.lg?.08:.01);
   for(let i=0;i<n;i++){const k=g0+(this.lg-g0)*i/n;L[i]*=k;R[i]*=k;}}
  for(let i=0;i<n;i++){const a=L[i],b=R[i];L[i]=a>1.5?1.5:a<-1.5?-1.5:a;R[i]=b>1.5?1.5:b<-1.5?-1.5:b;if(a!==a){L[i]=0;R[i]=0;}}
  return true;}}
registerProcessor('tb-synth',TBSynth);
/* ============ COMPRESSEUR / LIMITEUR SANS ANTICIPATION (latence nulle) ============
 * Remplace DynamicsCompressorNode, qui retarde tout le signal de 6 ms (anticipation fixe) : trois en série = 18 ms.
 * Mêmes réglages (threshold, knee, ratio, attack, release) et gain de rattrapage automatique (0,5 × réduction à 0 dB, proche du niveau d’avant).
 * Option clip : écrêtage doux au-dessus de −1 dB (sécurité du limiteur, puisqu'il n'anticipe pas les crêtes). */
class TBDyn extends AudioWorkletProcessor{
 static get parameterDescriptors(){const k='k-rate';return[{name:'threshold',defaultValue:-24,minValue:-100,maxValue:0,automationRate:k},{name:'knee',defaultValue:30,minValue:0,maxValue:40,automationRate:k},
  {name:'ratio',defaultValue:12,minValue:1,maxValue:20,automationRate:k},{name:'attack',defaultValue:.003,minValue:0,maxValue:1,automationRate:k},{name:'release',defaultValue:.25,minValue:0,maxValue:1,automationRate:k}];}
 constructor(o){super();const op=o.processorOptions||{};this.clip=!!op.clip;this.e=0;this.red=0;this.port.onmessage=()=>this.port.postMessage(this.red);}
 static gr(x,th,kn,ra){const d=x-th;if(kn>0&&2*Math.abs(d)<=kn)return(1-1/ra)*(d+kn/2)*(d+kn/2)/(2*kn);return 2*d<-kn?0:(1-1/ra)*d;}
 process(ins,outs,P){const I=ins[0],O=outs[0],oL=O[0],oR=O[1]||O[0],n=oL.length;
  if(!I||!I.length){if(this.e<.01){oL.fill(0);if(O[1])oR.fill(0);return true;}}
  const L=I&&I[0]?I[0]:null,R=I&&I[1]?I[1]:L,th=P.threshold[0],kn=P.knee[0],ra=Math.max(1,P.ratio[0]);
  const at=Math.exp(-1/(Math.max(5e-5,P.attack[0])*sampleRate)),rl=Math.exp(-1/(Math.max(1e-3,P.release[0])*sampleRate));
  // détection par blocs de 8 échantillons (crête du bloc), gain interpolé : 8 fois moins de log/pow, même comportement
  const mk=Math.pow(10,.5*TBDyn.gr(0,th,kn,ra)/20),at8=Math.pow(at,8),rl8=Math.pow(rl,8);let e=this.e,mx=0,g0=this.g0==null?Math.pow(10,-e/20)*mk:this.g0,g1=g0;
  for(let i=0;i<n;i++){let a=L?L[i]:0,b=R?R[i]:0;if(a!==a)a=0;if(b!==b)b=0;
   if((i&7)===0){let x=0;for(let j=i;j<i+8&&j<n;j++){let u=L?(L[j]<0?-L[j]:L[j]):0,v=R?(R[j]<0?-R[j]:R[j]):0;if(u!==u)u=0;if(v!==v)v=0;if(u>x)x=u;if(v>x)x=v;}
    const xd=x>1e-6?20*Math.log10(x):-120,t=TBDyn.gr(xd,th,kn,ra);e=t>e?at8*e+(1-at8)*t:rl8*e+(1-rl8)*t;if(e>mx)mx=e;g0=g1;g1=Math.pow(10,-e/20)*mk;}
   const g=g0+(g1-g0)*((i&7)+1)/8;let y=a*g,z=b*g;
   if(this.clip){const c=.89,w=1-c;if(y>c)y=c+w*Math.tanh((y-c)/w);else if(y<-c)y=-c-w*Math.tanh((-y-c)/w);if(z>c)z=c+w*Math.tanh((z-c)/w);else if(z<-c)z=-c-w*Math.tanh((-z-c)/w);}
   oL[i]=y;if(O[1])oR[i]=z;}
  this.e=e;this.g0=g1;this.red=mx;return true;}}
registerProcessor('tb-dyn',TBDyn);
/* =========================== OUTILS DE FILTRAGE (insert de piste et effets de jeu) =========================== */
// biquad RBJ : 0 = plateau grave, 1 = cloche, 2 = plateau aigu → [b0, b1, b2, a1, a2]
function bqc(t,f,q,g){const w=2*Math.PI*Math.min(Math.max(f,10),SR*.45)/SR,cs=Math.cos(w),sn=Math.sin(w),A=Math.pow(10,g/40);let b0,b1,b2,a0,a1,a2;
 if(t==1){const al=sn/(2*q);b0=1+al*A;b1=-2*cs;b2=1-al*A;a0=1+al/A;a1=-2*cs;a2=1-al/A;}
 else{const al=sn/2*Math.SQRT2,sq=2*Math.sqrt(A)*al;
  if(t==0){b0=A*((A+1)-(A-1)*cs+sq);b1=2*A*((A-1)-(A+1)*cs);b2=A*((A+1)-(A-1)*cs-sq);a0=(A+1)+(A-1)*cs+sq;a1=-2*((A-1)+(A+1)*cs);a2=(A+1)+(A-1)*cs-sq;}
  else{b0=A*((A+1)+(A-1)*cs+sq);b1=-2*A*((A-1)+(A+1)*cs);b2=A*((A+1)+(A-1)*cs-sq);a0=(A+1)-(A-1)*cs+sq;a1=2*((A-1)-(A+1)*cs);a2=(A+1)-(A-1)*cs-sq;}}
 return[b0/a0,b1/a0,b2/a0,a1/a0,a2/a0];}
// filtre à variables d'état (TPT) : modulable sans craquement ; s = [ic1, ic2]
class SVF{constructor(){this.a=0;this.b=0;this.g=.1;this.k=1;this.a1=0;this.a2=0;this.a3=0;}
 set(f,q){const g=Math.tan(Math.PI*Math.min(Math.max(f,15),SR*.46)/SR),k=1/Math.max(.5,q);this.g=g;this.k=k;this.a1=1/(1+g*(g+k));this.a2=g*this.a1;this.a3=g*this.a2;}
 run(x){const v3=x-this.b,v1=this.a1*this.a+this.a2*v3,v2=this.b+this.a2*this.a+this.a3*v3;this.a=2*v1-this.a;this.b=2*v2-this.b;this.lp=v2;this.bp=v1;this.hp=x-this.k*v1-v2;return v2;}}
// ligne à retard circulaire avec lecture interpolée
class Dly{constructor(n){this.n=1;while(this.n<n)this.n<<=1;this.m=this.n-1;this.b=new Float32Array(this.n);this.w=0;}
 put(x){this.b[this.w]=x;this.w=(this.w+1)&this.m;}
 get(d){const p=this.w-1-d,i=Math.floor(p),f=p-i,a=this.b[i&this.m],c=this.b[(i+1)&this.m];return a+(c-a)*f;}
 clear(){this.b.fill(0);}}
const sdb=(x)=>x>1e-6?20*Math.log10(x):-120;
// écrêtage doux au-dessus de 0,9
const sc=(y)=>{const a=y<0?-y:y;return a<.9?y:(y<0?-1:1)*(.9+.1*Math.tanh((a-.9)/.1));};

/* ================ INSERT DE PISTE : EQ 3 bandes → filtre + LFO → grain (échantillonnage, bits) → drive → compresseur → sortie ================
 * Réglages 0..1 (ou −1..1) envoyés par le moteur : lo mid mf hi · flt res lfr lfd · sr bits · drv · cmp crel · out.
 * Tout réglage au neutre est contourné (aucun calcul). Aucune anticipation : latence nulle. */
const LFDIV=[1,2,4,8,16,32,64];
class TBIns extends AudioWorkletProcessor{
 constructor(o){super();const op=o.processorOptions||{};this.p=Object.assign({lo:0,mid:0,mf:.5,hi:0,flt:0,res:.25,lfr:.5,lfd:0,bits:0,sr:0,drv:0,cmp:0,crel:.35,out:.5},op.p||{});
  this.bpm=op.bpm||120;this.t0=op.t0||0;this.eq=null;this.sig='';this.z=new Float64Array(12);this.f=[new SVF(),new SVF()];this.hp=0;this.hv=[0,0];this.e=0;this.og=1;
  this.eqd=true;this.port.onmessage=(e)=>{const m=e.data;if(m.y=='p'){this.p[m.k]=m.v;this.eqd=true;}else if(m.y=='P'){Object.assign(this.p,m.p);this.eqd=true;}else if(m.y=='clk'){this.bpm=m.bpm;this.t0=m.t0;}else if(m.y=='sleep'){this.sleep=!!m.v;}};}
 process(ins,outs){if(this.sleep){const O=outs[0];if(O){O[0].fill(0);if(O[1])O[1].fill(0);}return true;}const I=ins[0],O=outs[0],oL=O[0],oR=O[1]||O[0],n=oL.length,p=this.p;
  const iL=I&&I[0]?I[0]:null,iR=I&&I[1]?I[1]:iL;
  if(!iL){oL.fill(0);if(O[1])oR.fill(0);return true;}
  for(let i=0;i<n;i++){oL[i]=iL[i];oR[i]=iR[i];}
  // EQ
  if(this.eqd){this.eqd=false;this.eqOn=Math.abs(p.lo)>.004||Math.abs(p.mid)>.004||Math.abs(p.hi)>.004;this.eq=[bqc(0,150,.7,p.lo*18),bqc(1,200*Math.pow(25,p.mf),.9,p.mid*18),bqc(2,5000,.7,p.hi*18)];}
  if(this.eqOn){const z=this.z;for(let b=0;b<3;b++){const c=this.eq[b],b0=c[0],b1=c[1],b2=c[2],a1=c[3],a2=c[4];
   for(let ch=0;ch<2;ch++){const X=ch?oR:oL,o=b*4+ch*2;let z1=z[o],z2=z[o+1];for(let i=0;i<n;i++){const x=X[i],y=b0*x+z1;z1=b1*x-a1*y+z2;z2=b2*x-a2*y;X[i]=y;}z[o]=z1;z[o+1]=z2;}}}
  // filtre (négatif = passe-bas, positif = passe-haut) + LFO calé sur le tempo
  if(Math.abs(p.flt)>.01){const d=p.flt,base=d<0?20000*Math.pow(60/20000,-d):20*Math.pow(8000/20,d),hp=d>0,q=.7+p.res*11;
   const per=LFDIV[Math.max(0,Math.min(6,Math.round(p.lfr*6)))]*15/this.bpm;
   for(let i0=0;i0<n;i0+=16){let f=base;
    if(Math.abs(p.lfd)>.01){const t=currentTime+i0/SR-this.t0,ph=t/per;f*=Math.pow(2,p.lfd*3*Math.sin(2*Math.PI*(ph-Math.floor(ph))));}
    this.f[0].set(f,q);this.f[1].set(f,q);const e=Math.min(n,i0+16);
    for(let ch=0;ch<2;ch++){const X=ch?oR:oL,F=this.f[ch];for(let i=i0;i<e;i++){F.run(X[i]);X[i]=hp?F.hp:F.lp;}}}}
  // grain : échantillonnage (sr) puis bits
  if(p.sr>.01||p.bits>.01){const R=p.sr>.01?SR*Math.pow(800/SR,p.sr):SR,st=R/SR,q=p.bits>.01?Math.pow(2,23-21*p.bits):0;
   for(let i=0;i<n;i++){this.hp+=st;if(this.hp>=1){this.hp-=Math.floor(this.hp);this.hv[0]=oL[i];this.hv[1]=oR[i];}
    let a=this.hv[0],b=this.hv[1];if(q){a=Math.round(a*q)/q;b=Math.round(b*q)/q;}oL[i]=a;oR[i]=b;}}
  // drive
  if(p.drv>.01){const g=Math.pow(10,p.drv*36/20),k=1/Math.sqrt(g);for(let i=0;i<n;i++){oL[i]=Math.tanh(oL[i]*g)*k;oR[i]=Math.tanh(oR[i]*g)*k;}}
  // compresseur (attaque 3 ms, relâche 20–800 ms, rattrapage automatique)
  if(p.cmp>.01){const th=-p.cmp*36,ra=1+p.cmp*7,at=Math.exp(-1/(.003*SR)),rl=Math.exp(-1/((.02+p.crel*.78)*SR)),mk=Math.pow(10,-th*(1-1/ra)*.5/20);let e=this.e;
   for(let i=0;i<n;i++){const x=Math.max(Math.abs(oL[i]),Math.abs(oR[i])),xd=sdb(x),t=xd>th?(xd-th)*(1-1/ra):0;e=t>e?at*e+(1-at)*t:rl*e+(1-rl)*t;const g=Math.pow(10,-e/20)*mk;oL[i]=sc(oL[i]*g);oR[i]=sc(oR[i]*g);}this.e=e;}
  // sortie
  const tg=Math.pow(10,(p.out-.5)*36/20);if(Math.abs(tg-1)>1e-4||Math.abs(this.og-1)>1e-4){const g0=this.og;for(let i=0;i<n;i++){const g=g0+(tg-g0)*i/n;oL[i]*=g;oR[i]*=g;}this.og=tg;}
  for(let i=0;i<n;i++){if(oL[i]!==oL[i]||oR[i]!==oR[i]){oL.fill(0);oR.fill(0);this.z.fill(0);this.f[0].a=this.f[0].b=this.f[1].a=this.f[1].b=0;this.hp=0;this.hv[0]=this.hv[1]=0;this.e=0;break;}}
  return true;}}
registerProcessor('tb-ins',TBIns);

/* ================ EFFETS DE JEU : 16 effets en série sur le bus des effets de jeu (pistes envoyées, voir le moteur) ================
 * Page STRAWBERRY : 0 CRUSH · 1 PITCH · 2 REVERB · 3 STUTTER · 4 FILTER · 5 REVERSE · 6 DIRTY · 7 COMPRESSOR
 * Page VANILLA    : 8 COMB · 9 RING · 10 CUTTER · 11 TALKBOX · 12 VIBROFLANGE · 13 DUB · 14 TEMPO DELAY · 15 GATE
 * Chaque effet a un réglage x (0..1, position du doigt) et une quantité qui monte ou descend en 8 ms (pas de clic).
 * Les réglages continus sont lissés (≈20 ms) : glisser le doigt ne fait plus craquer (filtre, pitch, ring, talkbox…).
 * STUTTER, CUTTER, TEMPO DELAY et DUB suivent le tempo (et la grille du séquenceur pendant la lecture).
 * REVERB (réseau de 8 lignes à rétroaction, diffusion d'entrée, amortissement), DUB et TEMPO DELAY gardent leur queue.
 * GATE : vrai gate à seuil (x = seuil de −54 à −8 dB, hystérésis 6 dB, attaque 0,3 ms, maintien 25 ms, relâche 160 → 40 ms).
 * Un effet arrêté ne calcule rien (sauf l'historique de STUTTER/REVERSE et les queues). L'ordre de traitement va de 0 à 15.
 * Jeu « humain » (réglages communs, message cfg) : MIX = dosage sec/mouillé de tous les effets ; DOUCEUR = durée d'entrée (8 → 260 ms)
 * et de sortie (×1,6), en courbe douce ; HUMAIN = glissé du doigt plus long, légère dérive des effets continus, bords adoucis,
 * répétitions du STUTTER qui s'estompent, CUTTER qui respire (durée et profondeur variables) ; GROOVE = la grille suit le shuffle du séquenceur. */
const VOW=[[730,1090,2440],[530,1840,2480],[270,2290,3010],[570,840,2410],[300,870,2240]];
const PFXCONT=[1,1,1,0,1,0,1,1,1,1,0,1,1,0,0,1],PFXTAIL=[0,0,1,0,0,0,0,0,0,0,0,0,0,1,1,0];
const LN2=Math.log(2),lch=(u)=>{const a=u<0?-u:u;return a+Math.log1p(Math.exp(-2*a))-LN2;};   // primitive de tanh (anti-repliement)
// réverb : réseau de 8 lignes (matrice de Householder), 4 passe-tout de diffusion, amortissement par ligne
class FDN{constructor(){const s=SR/44100,L=[1031,1327,1523,1801,2069,2297,2503,2777],AP=[142,107,379,277];
  this.d=L.map((l)=>new Float32Array(Math.round(l*s)));this.i=new Int32Array(8);this.lp=new Float32Array(8);this.g=new Float32Array(8);this.y=new Float32Array(8);
  this.ap=AP.map((l)=>({b:new Float32Array(Math.round(l*s)),i:0}));this.rt=-1;this.dc=.5;this.ol=0;this.or=0;}
 set(rt,dc){if(Math.abs(rt-this.rt)>1e-3){this.rt=rt;for(let j=0;j<8;j++)this.g[j]=Math.pow(10,-3*this.d[j].length/(rt*SR));}this.dc=dc;}
 run(x){for(let k=0;k<4;k++){const a=this.ap[k],b=a.b[a.i],y=b-.7*x;a.b[a.i]=x+.7*y;a.i=a.i+1>=a.b.length?0:a.i+1;x=y;}
  const y=this.y,dc=this.dc;let s=0;
  for(let j=0;j<8;j++){const D=this.d[j],v=D[this.i[j]];this.lp[j]+=(v-this.lp[j])*dc;const w=this.lp[j]*this.g[j];y[j]=w;s+=w;}
  s*=.25;
  for(let j=0;j<8;j++){const D=this.d[j];D[this.i[j]]=y[j]-s+x*(j&1?-.35:.35);this.i[j]=this.i[j]+1>=D.length?0:this.i[j]+1;}
  this.ol=(y[0]+y[1]-y[2]-y[3]+y[4]+y[5]-y[6]-y[7])*.42;this.or=(y[0]-y[1]+y[2]-y[3]-y[4]+y[5]-y[6]+y[7])*.42;}
  // [stabilité] réinitialisation SANS allocation (un incident dans le fil audio ne doit rien construire)
  clear(){for(const d of this.d)d.fill(0);this.i.fill(0);this.lp.fill(0);this.g.fill(0);this.y.fill(0);for(const a of this.ap){a.b.fill(0);a.i=0;}this.ol=0;this.or=0;}}
const PX_ST=[8,4,2,1,.5,.25],PX_CUT=[16,8,4,2,1,.5,.25],PX_TKG=[1,.65,.4],PX_DUB=[.5,.75,1,1.5,2],PX_TD=[.25,.5,.75,1,1.5,2];
class TBPfx extends AudioWorkletProcessor{
 constructor(o){super();const op=(o&&o.processorOptions)||{};this.on=new Float32Array(16);this.x=new Float32Array(16).fill(.5);this.xs=new Float32Array(16).fill(.5);this.a=new Float32Array(16);this.live=new Float32Array(16);this.qz=new Float32Array(16);
  this.bpm=op.bpm||120;this.t0=op.t0||0;this.run=op.run|0;this.n=0;this.da=1/(.008*SR);
  this.cf={mix:.8,att:.35,hum:.5,sw:1,shuf:0};if(op.cf)Object.assign(this.cf,op.cf);this.dr=new Float32Array(16);this.drv=new Float32Array(16);this.ct=0;
  if(op.on)for(let k=0;k<16;k++){this.on[k]=op.on[k]?1:0;this.a[k]=this.on[k];}if(op.x)for(let k=0;k<16;k++)this.x[k]=this.xs[k]=op.x[k];
  const H=1<<18;this.H=H;this.sh=[new Float32Array(H),new Float32Array(H)];this.rh=[new Float32Array(H),new Float32Array(H)];
  this.cr={ph:0,l:0,r:0};this.ps=[new Dly(8192),new Dly(8192)];this.pp=0;
  this.fdn=new FDN();this.pre=new Dly(4096);
  this.st={s0:0,L:1,k:-1};this.rs={s0:0,L:1};this.fl=[new SVF(),new SVF()];this.fl2=[new SVF(),new SVF()];this.dy={e:0};this.cb=[new Dly(2048),new Dly(2048)];this.rg=0;this.cg=1;
  this.dir={u:[0,0],t:[0,0]};this.gt={env:0,o:0,h:0,g:1};
  this.tk=[[new SVF(),new SVF(),new SVF()],[new SVF(),new SVF(),new SVF()]];this.vf=[new Dly(2048),new Dly(2048)];this.vph=0;this.vfb=[0,0];
  this.db=[new Dly(1<<17),new Dly(1<<17)];this.dt=0;this.dlp=[0,0];this.dhp=[0,0];this.tdl=[new Dly(1<<17),new Dly(1<<17)];this.tdt=0;
  this.port.onmessage=(e)=>{const m=e.data;
   if(m.y=='fx'){if(m.x!=null)this.x[m.k]=m.x;if(m.on!=null){const was=this.on[m.k];this.on[m.k]=m.on?1:0;if(m.on&&!was)this.engage(m.k);}}
   else if(m.y=='clk'){this.bpm=m.bpm;this.t0=m.t0;this.run=m.run|0;if(m.shuf!=null)this.cf.shuf=m.shuf;}
   else if(m.y=='cfg')Object.assign(this.cf,m.cf);
   else if(m.y=='kill')this.on.fill(0);};}
 // position sur la grille (en doubles croches) d'un échantillon absolu ; avec GROOVE, la grille suit le shuffle du séquenceur
 // (les doubles croches impaires arrivent en retard de shuffle × ½ pas, comme les notes)
 g16(s){const p=(currentTime+(s-this.n)/SR-this.t0)*this.bpm/15,w=this.cf.sw?this.cf.shuf*.5:0;if(w<=0)return p;
  const m=Math.floor(p/2)*2,f=p-m,c=1+w;return m+(f<c?f/c:1+(f-c)/(1-w));}
 // hasard reproductible pour un numéro (cycle, répétition) : −1..1
 hz(k){const x=Math.sin(k*12.9898+78.233)*43758.5453;return(x-Math.floor(x))*2-1;}
 // une queue s'arrête après un silence plus long que son plus grand retard (sinon on la couperait entre deux échos)
 quiet(k,tg,a,q,n,lim){if(tg===0&&a===0&&q){this.qz[k]+=n;if(this.qz[k]>lim)this.live[k]=0;}else this.qz[k]=0;}
 // un effet qui démarre part de la position du doigt (pas de balayage depuis l'ancienne valeur)
 engage(k){if(!this.run)this.t0=currentTime;if(this.a[k]===0)this.xs[k]=this.x[k];if(k==3)this.st.k=-1;if(k==5)this.rs.s0=-1;if(k==15){this.gt.o=0;this.gt.g=1;this.gt.env=0;}}
 process(ins,outs){const I=ins[0],O=outs[0],L=O[0],R=O[1]||O[0],n=L.length,H=this.H,M=H-1;
  const iL=I&&I[0]?I[0]:null,iR=I&&I[1]?I[1]:iL;
  if(iL)for(let i=0;i<n;i++){L[i]=iL[i];R[i]=iR[i];}else{L.fill(0);if(O[1])R.fill(0);}
  if(!this.A||this.A.length<n)this.A=new Float32Array(n);const A=this.A,s0=this.n,cf=this.cf,hum=cf.hum,mix=cf.mix;let any=false;
  const ta=.008+cf.att*.25,du=1/(ta*SR),dd=1/(ta*1.6*SR),xa=1-Math.exp(-n/((.02+hum*.1)*SR));
  // dérive lente des réglages continus (HUMAIN) : marche au hasard filtrée, ±1,5 % au plus
  this.ct+=n;const dc=1-Math.exp(-n/(.6*SR));
  for(let k=0;k<16;k++){
   let a=this.a[k];const tg=this.on[k],tail=PFXTAIL[k];
   // arrêté et sans queue : aucun calcul (STUTTER et REVERSE gardent leur historique)
   if(a===0&&tg===0&&k!=3&&k!=5&&!(tail&&this.live[k]>0))continue;
   for(let i=0;i<n;i++){a+=a<tg?Math.min(du,tg-a):-Math.min(dd,a-tg);A[i]=a*a*(3-2*a)*mix;}this.a[k]=a;
   if(tail){if(tg>0||a>0){this.live[k]=SR*12;this.qz[k]=0;}else this.live[k]-=n;}
   const x=this.x[k];let xs=x;if(PFXCONT[k]){xs=this.xs[k]+(x-this.xs[k])*xa;this.xs[k]=xs;
    if(hum>0&&k!==7&&k!==15){this.drv[k]+=(Math.random()*2-1-this.drv[k])*dc;this.dr[k]+=(this.drv[k]-this.dr[k])*dc;xs=Math.max(0,Math.min(1,xs+this.dr[k]*.015*hum));}}else this.xs[k]=x;
   any=true;
   switch(k){
    case 0:{// CRUSH : glisser vers le haut = moins d'échantillons et de bits
     const st=16000*Math.pow(500/16000,xs)/SR,q=Math.pow(2,11-8*xs),c=this.cr;
     for(let i=0;i<n;i++){c.ph+=st;if(c.ph>=1){c.ph-=Math.floor(c.ph);c.l=Math.round(L[i]*q)/q;c.r=Math.round(R[i]*q)/q;}const w=A[i];L[i]+=(c.l-L[i])*w;R[i]+=(c.r-R[i])*w;}break;}
    case 1:{// PITCH : milieu = 0, haut = jusqu'à +12, bas = jusqu'à −12 demi-tons (deux têtes de lecture fondues)
     const d=(xs-.5)*2,st2=Math.abs(d)<.04?0:Math.sign(d)*(Math.abs(d)-.04)/.96*12,r=Math.pow(2,st2/12),W=.06*SR,sp=(1-r)/W;
     for(let i=0;i<n;i++){const w=A[i];for(let ch=0;ch<2;ch++){const X=ch?R:L,D=this.ps[ch];D.put(X[i]);}
      this.pp+=sp;this.pp-=Math.floor(this.pp);const p1=this.pp,p2=(p1+.5)%1,g1=Math.sin(Math.PI*p1),g2=Math.sin(Math.PI*p2),G1=g1*g1,G2=g2*g2;
      for(let ch=0;ch<2;ch++){const X=ch?R:L,D=this.ps[ch],y=D.get(p1*W+1)*G1+D.get(p2*W+1)*G2;X[i]+=(y-X[i])*w;}}break;}
    case 2:{// REVERB : glisser vers le haut = plus grande et plus longue (0,7 → 8 s), plus sombre ; la queue continue après le relâché
     const F=this.fdn,P=this.pre,pd=Math.round(.012*SR);F.set(.7*Math.pow(12,xs),.62-.3*xs);let e=0;
     for(let i=0;i<n;i++){P.put((L[i]+R[i])*.5*A[i]);F.run(P.b[(P.w-1-pd)&P.m]);L[i]+=F.ol;R[i]+=F.or;e+=(F.ol<0?-F.ol:F.ol)+(F.or<0?-F.or:F.or);}
     this.quiet(k,tg,a,e<2e-5*n,n,.35*SR);break;}
    case 3:{// STUTTER : répète la dernière tranche calée sur la grille (½ mesure → 1/64)
     const T=this.sh;for(let i=0;i<n;i++){T[0][(s0+i)&M]=L[i];T[1][(s0+i)&M]=R[i];}
     if(a===0&&tg===0)break;
     const LEN=PX_ST,idx=Math.min(5,Math.floor(x*6)),len=LEN[idx],Ls=Math.max(32,Math.min(H>>1,Math.round(len*15/this.bpm*SR))),S=this.st;
     // nouvelle longueur : prise au début (ou à la fin de la répétition en cours), pas au milieu d'une tranche → pas de saccade
     const fresh=S.k<0||!(tg>0&&a>0);
     if((S.k!==idx||S.L!==Ls)&&(fresh||((s0-S.s0)%S.L)<n||(s0-S.s0)<S.L)){const g=this.g16(s0),start=Math.floor(g/len)*len,ss=s0-Math.round((g-start)*15/this.bpm*SR);S.s0=Math.max(s0-H+Ls+n,ss);S.L=Ls;S.k=idx;}
     const F=Math.min(96+Math.round(hum*600),S.L>>2),dk=1-hum*.1;
     for(let i=0;i<n;i++){const s=s0+i,w=A[i];if(s<S.s0+S.L)continue;const d=s-S.s0,rep=Math.floor(d/S.L),off=d-rep*S.L,src=S.s0+off;let g=1;if(off<F)g=off/F;else if(off>S.L-F)g=(S.L-off)/F;
      g*=Math.max(.45,Math.pow(dk,rep));const y0=T[0][src&M]*g,y1=T[1][src&M]*g;L[i]+=(y0-L[i])*w;R[i]+=(y1-R[i])*w;}break;}
    case 4:{// FILTER : milieu = neutre, haut = passe-haut, bas = passe-bas (4 pôles, résonance sur le 2e étage)
     const d=(xs-.5)*2,m=Math.abs(d)<.04?0:(Math.abs(d)-.04)/.96,hp=d>0,f=hp?20*Math.pow(500,m):20000*Math.pow(90/20000,m),q=.9+m*2.6,mm=Math.min(1,m*25);
     for(let ch=0;ch<2;ch++){this.fl[ch].set(f,.6);this.fl2[ch].set(f,q);}
     for(let i=0;i<n;i++){const w=A[i]*mm;for(let ch=0;ch<2;ch++){const X=ch?R:L,F1=this.fl[ch],F2=this.fl2[ch];F1.run(X[i]);F2.run(hp?F1.hp:F1.lp);const y=hp?F2.hp:F2.lp;X[i]+=(y-X[i])*w;}}break;}
    case 5:{// REVERSE : rejoue à l'envers la tranche qui vient de passer (glisser vers le haut = tranche plus longue)
     const T=this.rh;for(let i=0;i<n;i++){T[0][(s0+i)&M]=L[i];T[1][(s0+i)&M]=R[i];}
     if(a===0&&tg===0)break;
     const len=Math.pow(2,x*4),Ls=Math.max(64,Math.min(H>>1,Math.round(len*15/this.bpm*SR))),S=this.rs;if(S.s0<0){S.s0=s0;S.L=Ls;}
     for(let i=0;i<n;i++){const s=s0+i;if(s>=S.s0+S.L){S.s0=s;S.L=Ls;}const off=s-S.s0,src=S.s0-1-off,F=Math.min(240+Math.round(hum*900),S.L>>2);let g=1;if(off<F)g=off/F;else if(off>S.L-F)g=(S.L-off)/F;
      const w=A[i];L[i]+=(T[0][src&M]*g-L[i])*w;R[i]+=(T[1][src&M]*g-R[i])*w;}break;}
    case 6:{// DIRTY : saturation tanh sans repliement (ADAA), adoucie par un passe-bas qui descend avec le drive
     const g=1+xs*39,k2=.2+.4/Math.sqrt(g),tc=1-Math.exp(-2*Math.PI*(14000-xs*8000)/SR),D=this.dir;
     for(let i=0;i<n;i++){const w=A[i];for(let ch=0;ch<2;ch++){const X=ch?R:L,u=X[i]*g,u1=D.u[ch],du=u-u1,y=(du<1e-4&&du>-1e-4)?Math.tanh((u+u1)*.5):(lch(u)-lch(u1))/du;
       D.u[ch]=u;D.t[ch]+=(y*k2-D.t[ch])*tc;X[i]+=(D.t[ch]-X[i])*w;}}break;}
    case 7:{// COMPRESSOR : écrasé, effet de pompe
     const th=-12-xs*28,mk=Math.pow(10,-th*.45/20),at=Math.exp(-1/(.001*SR)),rl=Math.exp(-1/(.12*SR));let e=this.dy.e;
     for(let i=0;i<n;i++){const v=Math.max(Math.abs(L[i]),Math.abs(R[i])),xd=sdb(v),t=xd>th?(xd-th)*.95:0;e=t>e?at*e+(1-at)*t:rl*e+(1-rl)*t;const g=Math.pow(10,-e/20)*mk,w=A[i];L[i]+=(sc(L[i]*g)-L[i])*w;R[i]+=(sc(R[i]*g)-R[i])*w;}this.dy.e=e;break;}
    case 8:{// COMB : filtre en peigne (glisser vers le haut = retard plus long)
     const D=(.001+xs*.019)*SR;for(let i=0;i<n;i++){const w=A[i];for(let ch=0;ch<2;ch++){const X=ch?R:L,B=this.cb[ch],y=X[i]+B.get(D-1)*.82;B.put(y);X[i]+=(y*.7-X[i])*w;}}break;}
    case 9:{// RING : modulation en anneau (glisser vers le haut = plus rapide)
     const f=30*Math.pow(2000/30,xs),dp=2*Math.PI*f/SR;for(let i=0;i<n;i++){this.rg+=dp;if(this.rg>6.283185307)this.rg-=6.283185307;const m=Math.sin(this.rg),w=A[i];L[i]+=(L[i]*m-L[i])*w;R[i]+=(R[i]*m-R[i])*w;}break;}
    case 10:{// CUTTER : coupe en rythme (1 mesure → 1/64)
     const LEN=PX_CUT,len=LEN[Math.min(6,Math.floor(x*7))],c=1-Math.exp(-1/((.0015+hum*.012)*SR)),fl=hum*.18;
     for(let i=0;i<n;i++){const g=this.g16(s0+i)/len,cy=Math.floor(g),du=.5+hum*.12*this.hz(cy),o=(g-cy)<du?1:fl*(.5+.5*this.hz(cy+.5));this.cg+=(o-this.cg)*c;const m=1-A[i]+A[i]*this.cg;L[i]*=m;R[i]*=m;}break;}
    case 11:{// TALKBOX : voyelles a → e → i → o → u
     const v=xs*4,i0=Math.min(3,Math.floor(v)),fr=v-i0,F=this.tkF||(this.tkF=new Float64Array(3)),G=PX_TKG;for(let j=0;j<3;j++)F[j]=VOW[i0][j]+(VOW[i0+1][j]-VOW[i0][j])*fr;
     for(let ch=0;ch<2;ch++){const T=this.tk[ch];for(let j=0;j<T.length;j++)T[j].set(F[j],7+j*3);}
     for(let i=0;i<n;i++){const w=A[i];for(let ch=0;ch<2;ch++){const X=ch?R:L,u=X[i]*1.6;let y=0;for(let j=0;j<3;j++){const f=this.tk[ch][j];f.run(u);y+=f.bp*f.k*G[j];}X[i]+=(y*5-X[i])*w;}}break;}
    case 12:{// VIBROFLANGE : haut = flanger, bas = wobble (vibrato)
     const d=(xs-.5)*2,m=Math.abs(d),fl=d>=0,rate=fl?.12+m*2.2:2+m*7,dp=2*Math.PI*rate/SR;
     for(let i=0;i<n;i++){this.vph+=dp;if(this.vph>6.283185307)this.vph-=6.283185307;const s=Math.sin(this.vph),w=A[i];
      for(let ch=0;ch<2;ch++){const X=ch?R:L,B=this.vf[ch],sc=ch?Math.cos(this.vph):s;
       if(fl){const dl=(.003+.0025*sc*(.4+m*.6))*SR,y=B.get(dl);B.put(X[i]+y*(.35+m*.4));X[i]+=((X[i]+y)*.6-X[i])*w;}
       else{B.put(X[i]);const dl=(.006+.005*sc*(.2+m*.8))*SR,y=B.get(dl);X[i]+=(y-X[i])*w;}}}break;}
    case 13:{// DUB : écho à bande calé sur le tempo (glisser vers le haut = plus lent, plus long) ; la queue continue
     const CAP=1<<17,TT=PX_DUB,tgt=Math.min(CAP/1.013-1,TT[Math.min(4,Math.floor(x*5))]*60/this.bpm*SR),fb=.45+x*.47,cl=1-Math.exp(-1/(.08*SR)),lpc=1-Math.exp(-2*Math.PI*2600/SR),hpc=1-Math.exp(-2*Math.PI*140/SR);
     if(!this.dt)this.dt=tgt;let e=0;
     for(let i=0;i<n;i++){this.dt+=(tgt-this.dt)*cl;const w=A[i];
      for(let ch=0;ch<2;ch++){const X=ch?R:L,B=this.db[ch],y=B.get(this.dt*(ch?1.013:1));this.dlp[ch]+=(y-this.dlp[ch])*lpc;this.dhp[ch]+=(this.dlp[ch]-this.dhp[ch])*hpc;const z=this.dlp[ch]-this.dhp[ch];
       B.put(Math.tanh((X[i]*w+z*fb)*1.1)/1.1);X[i]+=z*.8;e+=z<0?-z:z;}}
     this.quiet(k,tg,a,e<1e-5*n,n,this.dt*1.05+.1*SR);break;}
    case 14:{// TEMPO DELAY : écho stéréo en ping-pong (glisser vers le haut = écart plus long) ; la queue continue
     const TT=PX_TD,tgt=Math.min(130000,TT[Math.min(5,Math.floor(x*6))]*60/this.bpm*SR),cl=1-Math.exp(-1/(.03*SR));if(!this.tdt)this.tdt=tgt;let e=0;
     for(let i=0;i<n;i++){this.tdt+=(tgt-this.tdt)*cl;const w=A[i],yl=this.tdl[0].get(this.tdt),yr=this.tdl[1].get(this.tdt);
      this.tdl[0].put((L[i]+R[i])*.5*w+yr*.5);this.tdl[1].put(yl*.5);L[i]+=yl*.75;R[i]+=yr*.75;e+=Math.abs(yl)+Math.abs(yr);}
     this.quiet(k,tg,a,e<1e-5*n,n,this.tdt*1.05+.1*SR);break;}
    case 15:{// GATE : vrai gate à seuil ; ce qui reste sous le seuil est coupé (queues de réverb, souffle, sons faibles)
     const thO=Math.pow(10,(-54+xs*46)/20),thC=thO*.5,hold=Math.round(.025*SR),ca=1-Math.exp(-1/(.0003*SR)),cr=1-Math.exp(-1/((.16-xs*.12)*SR)),ce=Math.exp(-1/(.004*SR)),Gt=this.gt;
     for(let i=0;i<n;i++){const l=L[i]<0?-L[i]:L[i],r=R[i]<0?-R[i]:R[i],v=l>r?l:r;Gt.env=v>Gt.env?v:Gt.env*ce;
      if(Gt.env>=thO){Gt.o=1;Gt.h=hold;}else if(Gt.o&&Gt.env<thC){if(--Gt.h<=0)Gt.o=0;}
      const t=Gt.o?1:1e-4;Gt.g+=(t-Gt.g)*(t>Gt.g?ca:cr);const m=1-A[i]+A[i]*Gt.g;L[i]*=m;R[i]*=m;}break;}
   }
  }
  this.n+=n;
  if(any)for(let i=0;i<n;i++){if(L[i]!==L[i]||R[i]!==R[i]){L.fill(0);R.fill(0);this.fdn.clear();this.pre.clear();this.dlp[0]=this.dlp[1]=0;this.dhp[0]=this.dhp[1]=0;this.gt.env=0;this.cg=1;this.rg=0;break;}}
  return true;}}
registerProcessor('tb-pfx',TBPfx);

/* ================ MASTERING INTELLIGENT (fin de chaîne, avant le volume général) ================
 * Analyse le mix (4 bandes, sonie pondérée K ≈ LUFS court terme) et le rapproche du préréglage choisi :
 *  1. EQ adaptative 4 bandes (plateau 100 Hz, cloches 300 Hz et 2,5 kHz, plateau 8 kHz), lente (≈2 s), figée dans le silence ;
 *  2. compresseur de colle (détection RMS filtrée par un passe-haut, genou doux, mélange parallèle) ;
 *  3. saturation douce (tanh sans repliement) ; 4. image stéréo (graves en mono sous une fréquence, largeur au-dessus) ;
 *  5. gain automatique vers la sonie visée (≈2,5 s, ±12 dB) ; 6. limiteur à anticipation de 1,5 ms (plafond en dBFS, sans clic).
 * Le moteur calcule les réglages à partir du préréglage et de ses 4 macros ; les mesures repartent 10 fois par seconde.
 * Économe : la colle est calculée tous les 8 échantillons (gain interpolé), la saturation est polynomiale (pas d'exp/log).
 * Latence fixe de 1,5 ms, que le mastering soit en marche ou non (aucun saut quand on l'allume). */
class Bq{constructor(){this.b0=1;this.b1=0;this.b2=0;this.a1=0;this.a2=0;this.z1=0;this.z2=0;}
 set(c){this.b0=c[0];this.b1=c[1];this.b2=c[2];this.a1=c[3];this.a2=c[4];}
 run(x){const y=this.b0*x+this.z1;this.z1=this.b1*x-this.a1*y+this.z2;this.z2=this.b2*x-this.a2*y;return y;}}
// passe-haut / passe-bas RBJ → [b0, b1, b2, a1, a2]
function bqhl(hp,f,q){const w=2*Math.PI*f/SR,cs=Math.cos(w),al=Math.sin(w)/(2*q),a0=1+al;
 return hp?[(1+cs)/2/a0,-(1+cs)/a0,(1+cs)/2/a0,-2*cs/a0,(1-al)/a0]:[(1-cs)/2/a0,(1-cs)/a0,(1-cs)/2/a0,-2*cs/a0,(1-al)/a0];}
const MBAND=[[60,.7],[280,.8],[1500,.6],[7500,.7]],MEQ=[[0,100,.7],[1,300,.9],[1,2500,.8],[2,8000,.7]];
class TBMst extends AudioWorkletProcessor{
 constructor(o){super();
  this.p={on:0,tB:[1,-1,0,-5],auto:.5,rng:4,st:[0,0,0,0],thr:-18,ra:2,at:.02,rl:.2,kn:6,cmix:.7,schp:90,drv:.1,smix:.5,wid:1,mono:120,monoA:.8,lu:-13,ag:1,ceil:-1,lrl:.08};
  this.w=0;this.an=MBAND.map(([f,q])=>{const s=new SVF();s.set(f,q);return s;});this.ms=new Float64Array(4).fill(1e-7);this.acc=new Float64Array(4);
  this.eqL=MEQ.map(()=>new Bq());this.eqR=MEQ.map(()=>new Bq());this.G=new Float32Array(4);this.Gs=new Float32Array(4).fill(99);
  const k1=bqc(2,1681,.707,4),k2=bqhl(1,38,.5);this.kf=[0,1].map(()=>{const a=new Bq(),b=new Bq();a.set(k1);b.set(k2);return[a,b];});
  this.kms=1e-9;this.kacc=0;this.inacc=0;this.lufs=-70;this.e=0;this.rms=0;this.hpz=0;this.su=[0,0];this.slp=new SVF();this.slpf=0;this.ag=0;this.agl=1;
  const LA=Math.max(8,Math.round(.0015*SR));this.LA=LA;this.dl=[new Float32Array(LA),new Float32Array(LA)];this.dd=[new Float32Array(LA),new Float32Array(LA)];this.di=0;
  const Q=LA+2;this.Q=Q;this.qv=new Float32Array(Q);this.qx=new Float64Array(Q);this.qh=0;this.qt=0;this.cnt=0;
  this.env=1;this.box=new Float32Array(LA).fill(1);this.bi=0;this.bs=LA;this.rep=0;this.grm=0;this.lrm=0;
  const op=(o&&o.processorOptions)||{};if(op.p){Object.assign(this.p,op.p);this.w=this.p.on?1:0;}
  this.port.onmessage=(e)=>{const m=e.data;if(m.y=='P')Object.assign(this.p,m.p);else if(m.y=='reset'){this.ag=0;this.agl=1;this.G.fill(0);this.ms.fill(1e-7);}};}
 // minimum glissant (file monotone) des gains demandés par le limiteur, sur LA échantillons
 qpush(v){if(v!==v)v=1;const Q=this.Q;let t=this.qt;while(t!==this.qh){const b=(t-1+Q)%Q;if(this.qv[b]>=v)t=b;else break;}this.qv[t]=v;this.qx[t]=this.cnt;this.qt=(t+1)%Q;
  while(this.qx[this.qh]<=this.cnt-this.LA)this.qh=(this.qh+1)%Q;return this.qv[this.qh];}
 process(ins,outs){const I=ins[0],O=outs[0],oL=O[0],oR=O[1]||O[0],n=oL.length,p=this.p,LA=this.LA;
  const iL=I&&I[0]?I[0]:null,iR=I&&I[1]?I[1]:iL;
  const tw=p.on?1:0,dw=1/(.02*SR);
  // ---- réglages du bloc ----
  if(this.w>0||tw>0){
   const bc=1-Math.exp(-n/(2*SR)),gc=1-Math.exp(-n/(1.6*SR)),silent=this.lufs<-55;
   const ref=this.ms[2];
   for(let b=0;b<4;b++){let t=p.st[b]||0;if(b!==2&&!silent){const rel=10*Math.log10(this.ms[b]/ref);t+=Math.max(-p.rng,Math.min(p.rng,(p.tB[b]-rel)*p.auto));}else if(b!==2)t=this.G[b]-(this.G[b]-t)*0;
    if(!silent||b===2)this.G[b]+=(t-this.G[b])*gc;
    if(Math.abs(this.G[b]-this.Gs[b])>.04){this.Gs[b]=this.G[b];const[ty,f,q]=MEQ[b],c=bqc(ty,f,q,this.G[b]);this.eqL[b].set(c);this.eqR[b].set(c);}}
   if(this.slpf!==p.mono){this.slpf=p.mono;this.slp.set(Math.max(20,p.mono),.6);}
  }
  const hpc=1-Math.exp(-2*Math.PI*Math.max(20,p.schp)/SR),rc=1-Math.exp(-1/(.006*SR)),th=p.thr,kn=p.kn,ra=Math.max(1,p.ra);
  const at=Math.exp(-1/(Math.max(1e-4,p.at)*SR)),rl=Math.exp(-1/(Math.max(.01,p.rl)*SR)),at8=Math.pow(at,8),rl8=Math.pow(rl,8),dg=1+p.drv*6;let cg0=this.cg1==null?1:this.cg1,cg1=cg0;
  const ceil=Math.pow(10,p.ceil/20),lrc=1-Math.exp(-1/(Math.max(.01,p.lrl)*SR)),mA=p.monoA,wd=p.wid;
  const ag0=this.agl,ag1=Math.pow(10,this.ag/20);this.agl=ag1;
  let w=this.w,e=this.e,rms=this.rms,env=this.env,bs=this.bs,bi=this.bi,di=this.di,grm=this.grm,lrm=this.lrm;
  const acc=this.acc,an=this.an,eqL=this.eqL,eqR=this.eqR,kf=this.kf,box=this.box,dL=this.dl[0],dR=this.dl[1],xL=this.dd[0],xR=this.dd[1];
  let kacc=0,inacc=0;
  for(let i=0;i<n;i++){
   let il=iL?iL[i]:0,ir=iR?iR[i]:0;if(il!==il)il=0;if(ir!==ir)ir=0;w+=w<tw?Math.min(dw,tw-w):-Math.min(dw,w-tw);
   const xl=xL[di],xr=xR[di];xL[di]=il;xR[di]=ir;   // signal d'origine retardé (pour le contournement)
   if(w<=0&&tw===0){dL[di]=il;dR[di]=ir;oL[i]=xl;if(O[1])oR[i]=xr;di=di+1>=LA?0:di+1;continue;}
   let l=il,r=ir;const m=(l+r)*.5;inacc+=m*m;
   for(let b=0;b<4;b++){const s=an[b];s.run(m);const y=s.bp*s.k;acc[b]+=y*y;}
   for(let b=0;b<4;b++){l=eqL[b].run(l);r=eqR[b].run(r);}
   // colle : détection RMS (5 ms) sur le mono filtré, genou doux, attaque/relâche en dB, mélange parallèle
   const sm=(l+r)*.5;this.hpz+=(sm-this.hpz)*hpc;const sh=sm-this.hpz;rms+=(sh*sh-rms)*rc;
   if((i&7)===0){const xd=rms>1e-12?10*Math.log10(rms)+3:-120,t=TBDyn.gr(xd,th,kn,ra);e=t>e?at8*e+(1-at8)*t:rl8*e+(1-rl8)*t;if(e>grm)grm=e;cg0=cg1;cg1=1-p.cmix+p.cmix*Math.pow(10,-e/20);}
   const cg=cg0+(cg1-cg0)*((i&7)+1)/8;l*=cg;r*=cg;
   // saturation douce (courbe cubique, gain unité pour les petits signaux)
   if(p.smix>0&&p.drv>0){const ul=l*dg,ur=r*dg,yl=ul>1.5?1:ul<-1.5?-1:ul-.1481481*ul*ul*ul,yr=ur>1.5?1:ur<-1.5?-1:ur-.1481481*ur*ur*ur;l+=(yl/dg-l)*p.smix;r+=(yr/dg-r)*p.smix;}
   // image : graves en mono, largeur au-dessus
   const M=(l+r)*.5,S=(l-r)*.5;this.slp.run(S);const Sl=this.slp.lp,S2=Sl*(1-mA)+(S-Sl)*wd;l=M+S2;r=M-S2;
   // sonie (pondération K) mesurée avant le gain automatique
   const kl=kf[0][1].run(kf[0][0].run(l)),kr=kf[1][1].run(kf[1][0].run(r));kacc+=kl*kl+kr*kr;
   const g=ag0+(ag1-ag0)*i/n;l*=g;r*=g;
   // limiteur à anticipation : minimum glissant des gains demandés, relâche, moyenne glissante (rampe linéaire, sans clic)
   const pk=Math.max(l<0?-l:l,r<0?-r:r),req=pk>ceil?ceil/pk:1;this.cnt++;const mn=this.qpush(req);
   env=mn<env?mn:env+(mn-env)*lrc;bs+=env-box[bi];box[bi]=env;bi=bi+1>=LA?0:bi+1;const lg=bs/LA;if(1-lg>lrm)lrm=1-lg;
   const yl=dL[di],yr=dR[di];dL[di]=l;dR[di]=r;di=di+1>=LA?0:di+1;
   let ol=yl*lg,or=yr*lg;if(ol!==ol||or!==or){ol=0;or=0;this.env=1;this.bs=this.LA;this.box.fill(1);}const cc=ceil*1.012;if(ol>cc)ol=cc;else if(ol<-cc)ol=-cc;if(or>cc)or=cc;else if(or<-cc)or=-cc;
   oL[i]=xl+(ol-xl)*w;if(O[1])oR[i]=xr+(or-xr)*w;
  }
  if((bi===0)){let s=0;for(let k=0;k<LA;k++)s+=box[k];bs=s;}
  this.w=w;this.e=e;this.cg1=cg1;this.rms=rms;this.env=env;this.bs=bs;this.bi=bi;this.di=di;this.grm=grm;this.lrm=lrm;
  if(w>0||tw>0){
   // énergies lentes des bandes, sonie (≈1,5 s), gain automatique (≈2,5 s, ±12 dB, figé dans le silence)
   const bc=1-Math.exp(-n/(2*SR)),inms=inacc/n;
   if(inms>1e-8)for(let b=0;b<4;b++){this.ms[b]+=(acc[b]/n-this.ms[b])*bc;}
   acc.fill(0);
   const kc=1-Math.exp(-n/(1.5*SR));this.kms+=(kacc/n-this.kms)*kc;this.lufs=-.691+10*Math.log10(this.kms+1e-12);
   if(p.ag&&this.lufs>-50){const tgt=Math.max(-12,Math.min(12,p.lu-this.lufs));this.ag+=(tgt-this.ag)*(1-Math.exp(-n/(2.5*SR)));}
   else if(!p.ag)this.ag+=(0-this.ag)*(1-Math.exp(-n/(.3*SR)));
  }
  this.rep+=n;
  if(this.rep>=SR*.1){this.rep=0;const ref=this.ms[2];
   // [stabilité] objet de message réutilisé : postMessage sérialise à l'envoi, le fil principal reçoit une copie
   const stm=this.stm||(this.stm={b:[0,0,0,0],g:[0,0,0,0],lu:0,ag:0,out:0,gr:0,lr:0,on:0});
   for(let b=0;b<4;b++)stm.b[b]=10*Math.log10(this.ms[b]/ref);
   for(let b=0;b<4;b++)stm.g[b]=this.G[b];
   stm.lu=this.lufs;stm.ag=this.ag;stm.out=this.lufs+this.ag;stm.gr=this.grm;stm.lr=-20*Math.log10(Math.max(1e-4,1-this.lrm));stm.on=w;
   this.port.postMessage(stm);
   this.grm=0;this.lrm=0;}
  return true;}}
registerProcessor('tb-mst',TBMst);

// ============ [DJ] PLATINE : un morceau lu à vitesse variable (avant, arrière, scratch), boucles, moteur interne ou vinyle timecode ============
// src 0 = moteur interne (PLAY : démarrage et freinage progressifs comme une platine, vitesse = rate) ;
// src 1 = vinyle timecode sur l'entrée (mode relatif : seules la vitesse et le sens comptent, quel que soit le format du timecode).
//   Décodage : les deux canaux du timecode sont deux sinus en quadrature ; la phase atan2(G, D) tourne à f0 × vitesse.
//   f0 (fréquence de la porteuse à 33 tours, pitch à 0) et dir (sens) viennent du calibrage (1000 Hz Serato, 2000 Hz Traktor).
//   iOS (WebKit) ne garantit pas la stéréo : canal gauche seul, ou le même signal sur les deux. Les deux canaux sont comparés
//   (corrélation, équilibre) ; sans vraie quadrature, la vitesse vient de la période de la porteuse (passages par zéro) : mode MONO,
//   vitesse et arrêt seulement, pas de marche arrière. Le bruit (micro, aiguille levée) ne fait pas bouger le morceau : niveau minimal
//   et périodes régulières exigés. q : 0 pas de timecode, 1 mono, 2 stéréo.
// corr multiplie la vitesse (SYNC : la platine suit le tempo de TAMBOUR, même au vinyle) ; shift recale la position (phase).
// [PLL] le calage de phase du SYNC se fait DANS le fil audio, sans sauter la tête de lecture : la vitesse est assouplie (this.phC,
// ±8 % au plus) tant que la source est stable (platine qui tourne, vinyle à main levée) et que la boucle est un nombre entier de temps.
// Messages : grid {bpm, b0, mult} (grille du morceau), clk {run, bpm, t0} (horloge du transport TAMBOUR), sync {on} ; seek, shift et
// tcreset remettent la correction à zéro. st renvoie dq (écart de phase, en temps) et phc (correction courante) pour l'affichage.
class TBDeck extends AudioWorkletProcessor{
 constructor(){super();this.L=null;this.R=null;this.n=0;this.sr=SR;this.pos=0;this.mot=0;this.rate=1;this.play=0;this.src=0;this.corr=1;this.lp=null;this.vol=1;
  this.f0=1000;this.dir=1;this.k=0;this.end=0;this.ist=1;this.lr=1;this.tcReset();
  // [SYNC] grille du morceau (bpm, temps du premier temps de la grille en secondes du morceau, interprétation demi/double temps) et
  // horloge du transport TAMBOUR : temps de grille = (currentTime − refT0) × refBpm/60. phC : correction de phase courante (fraction de
  // vitesse). tcs : vitesse vinyle lissée (test de stabilité, une main sur le disque ne doit pas être combattue).
  this.bpm=0;this.b0=0;this.mult=1;this.syncOn=0;this.refBpm=0;this.refT0=0;this.refRun=0;this.phC=0;this.tcs=0;this.dq=0;
  this.port.onmessage=(e)=>{const m=e.data;
   if(m.y==='load'){this.L=m.L;this.R=m.R||m.L;this.n=this.L.length;this.sr=m.sr;this.pos=0;this.lp=null;this.end=0;}
   else if(m.y==='set')Object.assign(this,m.o);
   // [SYNC] grille du morceau et horloge du transport TAMBOUR (mult : 2 = deux temps de platine par temps de TAMBOUR, 0.5 = l'inverse)
   else if(m.y==='grid'){this.bpm=+m.bpm||0;this.b0=Math.max(0,+m.b0||0);const mu=+m.mult;this.mult=mu===.5||mu===2?mu:1;}
   else if(m.y==='clk'){this.refRun=m.run?1:0;this.refBpm=+m.bpm||0;this.refT0=+m.t0||0;}
   else if(m.y==='sync')this.syncOn=m.on?1:0;                                  // pas de remise à zéro brutale : la correction glisse vers 0
   else if(m.y==='seek'){this.pos=clamp(m.p,0,Math.max(0,this.n-2));this.end=0;this.phC=0;}
   else if(m.y==='shift'){this.pos=clamp(this.pos+m.d,0,Math.max(0,this.n-2));this.phC=0;}
   else if(m.y==='loop')this.lp=m.a==null?null:{a:m.a,b:m.b};
   else if(m.y==='tcreset'){this.tcReset();this.phC=0;}                        // tête de lecture réinitialisée : la PLL repart de zéro
   // timecode lu ailleurs (module natif de l'iPad) : la vitesse arrive toute faite, ~100 fois par seconde
   else if(m.y==='ext'){this.ext=m.on?1:0;if(m.on){this.xv=+m.v||0;this.xhz=+m.hz||0;this.xlev=+m.lev||0;this.xq=m.q|0;this.xt=currentTime;}else this.tc=0;}};}
 // décodeur remis à zéro (entrée branchée, débranchée ou changée) ; ~40 ms sans décoder, le temps que le signal se pose
 tcReset(){this.ph=0;this.tc=0;this.hz=0;this.hl=0;this.hr=0;this.el=1e-6;this.er=1e-6;this.xc=0;this.qs=.5;this.ref=1e-6;this.lev=0;this.q=0;
  this.ix=0;this.zs=0;this.zt=0;this.zp=0;this.arm=0;this.mv=0;this.hold=Math.round(SR*.04);this.ext=0;this.xv=0;this.xt=0;
  this.bo=0;this.obs=0;this.bm=0;this.bc=0;this.still=SR;}
 // [VINYLE] démarrage instantané (ist) : un plateau à courroie met jusqu'à une seconde à prendre sa vitesse. Le disque part de l'arrêt
 // (arrêté depuis 150 ms) : on observe 15 ms ; s'il accélère comme un moteur (moins de 6 fois sa vitesse par seconde), le morceau part
 // tout de suite à la vitesse de jeu habituelle (lr), puis suit le disque dès qu'il l'a rattrapée. Une main va bien plus vite qu'un moteur,
 // recule ou relâche : elle garde le disque, le scratch n'est pas touché.
 istep(m){
  if(this.bo){this.bc++;if(m<.02||m>=.97*this.lr||m>1.12*this.lr||m<this.bm-.04||m>.15+6*this.lr*this.bc/SR||this.bc>SR*2)this.bo=0;else{if(m>this.bm)this.bm=m;return this.lr;}}
  if(this.obs){if(m<=0){this.obs=0;return m;}if(--this.obs===0&&m>.02&&m<.15*this.lr){this.bo=1;this.bm=m;this.bc=Math.round(SR*.015);return this.lr;}return m;}
  const a=Math.abs(m);if(a<.03){this.still++;return m;}
  if(this.ist&&this.still>SR*.15&&m>0)this.obs=Math.round(SR*.015);
  this.still=0;if(a>.85&&a<1.2)this.lr+=2e-5*(a-this.lr);return m;}
 process(ins,outs){const O=outs[0],oL=O[0],oR=O[1]||O[0],I=ins[0],N=oL.length,L=this.L,R=this.R,n=this.n;
  const iL=I&&I[0],iR=I&&(I[1]||I[0]),vext=this.src===1&&!!this.ext,vin=this.src===1&&!vext&&!!iL,kx=1-Math.exp(-1/(SR*.012)),xg=currentTime-this.xt<.2?this.xv:0;
  const ka=1-Math.exp(-1/(SR*(this.play?.12:.22))),kt=1-Math.exp(-1/(SR*.003)),kh=1-Math.exp(-2*Math.PI*40/SR),ke=1-Math.exp(-1/(SR*.01)),kr=1-Math.exp(-1/(SR*4)),rs=this.sr/SR,w=2*Math.PI*this.f0/SR;
  // [PLL] recalage de phase sans sauter la position : la vitesse est assouplie (±8 %). Tout est calculé UNE fois par bloc (aucun exp
  // par échantillon) ; this.phC > 0 accélère, < 0 ralentit. dq = écart de phase du bloc (en temps), 0 quand la correction est gelée.
  const dtb=N/SR,kp=1-Math.exp(-dtb/.08);let gel=1;                                  // lissage 80 ms de la correction
  if(!(this.phC>=-.1&&this.phC<=.1))this.phC=this.phC===this.phC?clamp(this.phC,-.1,.1):0;   // garde-fou : |phC| ≤ 10 %, NaN → 0
  if(this.syncOn&&this.bpm>0&&this.refBpm>0&&this.refRun&&this.n>0){
   const beat=60/this.bpm;gel=0;                                                    // durée d'un temps de la grille, en secondes du morceau
   if(this.src===1){// vinyle : corriger seulement une vitesse stable (une main sur le disque, un freinage, une aiguille levée : gel)
    this.tcs+=(this.tc-this.tcs)*(1-Math.exp(-dtb/.25));                            // vitesse vinyle lissée sur ~250 ms
    if(!(Math.abs(this.tc-this.tcs)<.03+.02*Math.abs(this.tc)&&Math.abs(this.tc)>.4))gel=1;}
   else if(!this.play)gel=1;                                                        // source interne : seulement quand la platine tourne
   const lp=this.lp;
   // boucle : sa longueur doit être un nombre entier de temps, sinon la phase saute à chaque tour (boucles courtes : gel)
   if(!gel&&lp){const lb=lp.b>lp.a?(lp.b-lp.a)/(this.sr*beat):0;if(Math.abs(lb-Math.round(lb))>.01*Math.max(1,lb))gel=1;}
   if(gel)this.phC-=this.phC*kp;
   else{const phT=(currentTime-this.refT0)*(this.refBpm/60)/this.mult;let err=(this.pos/this.sr-this.b0)/beat-phT;err-=Math.round(err);
    this.phC+=(clamp(-err*1.2,-.08,.08)-this.phC)*kp;this.dq=err;}                  // écart ramené dans [−½, +½ temps], cible ±8 %
  }
  else this.phC-=this.phC*kp;                                                       // arrêt, SYNC coupé, grille inconnue : retombée douce
  if(gel)this.dq=0;
  const pMul=1+this.phC;
  for(let j=0;j<N;j++){let sp;
   // vitesse externe lissée sur ~12 ms (les valeurs arrivent toutes les 10 ms) ; plus rien depuis 200 ms : arrêt
   // (le fil principal peut être occupé 80-150 ms par une analyse de morceau : on ne coupe plus le disque pour autant)
   if(vext){this.tc+=kx*(xg-this.tc);this.hz=this.xhz;this.lev=this.xlev;this.q=this.xq;sp=this.istep(this.tc)*this.corr;}
   else if(vin){// timecode : passe-haut, niveau de chaque canal, phase, vitesse instantanée lissée ; en dessous du seuil (aiguille levée, platine arrêtée) : vitesse 0
    let l=iL[j],r=iR[j];this.hl+=kh*(l-this.hl);this.hr+=kh*(r-this.hr);l-=this.hl;r-=this.hr;
    this.el+=ke*(l*l-this.el);this.er+=ke*(r*r-this.er);this.xc+=ke*(l*r-this.xc);const e=this.el+this.er;this.ref=Math.max(e,this.ref+(e-this.ref)*kr);
    const ph=Math.atan2(l/Math.sqrt(this.el+1e-12),r/Math.sqrt(this.er+1e-12));let d=ph-this.ph;if(d>Math.PI)d-=2*Math.PI;else if(d<-Math.PI)d+=2*Math.PI;this.ph=ph;
    // vraie stéréo : canaux décorrélés (quadrature) et de niveaux voisins
    const cr=Math.abs(this.xc)/Math.sqrt(this.el*this.er+1e-24),bl=Math.min(this.el,this.er)/(Math.max(this.el,this.er)+1e-24);
    this.qs+=ke*((cr<.5&&bl>.1?1:0)-this.qs);const st=this.qs>.5;
    // mono : passages par zéro montants (hystérésis à 25 % du niveau) sur le canal le plus fort ; deux périodes voisines exigées
    const x=this.el>=this.er?l:r,a=.25*Math.sqrt(Math.max(this.el,this.er));this.ix++;if(x<-a)this.arm=1;
    if(this.arm&&this.zs<=0&&x>0){const t=this.ix-1+this.zs/(this.zs-x),per=t-this.zt;this.zt=t;this.arm=0;
     if(per>1.5){const ok=this.zp>0&&Math.abs(per-this.zp)<.2*this.zp,f=SR/per;this.zp=per;if(ok)this.mv=f<3*this.f0&&f>.05*this.f0?f/this.f0:0;}}
    if(this.ix-this.zt>SR/(.05*this.f0)){this.mv=0;this.zp=0;}this.zs=x;
    if(this.hold>0)this.hold--;
    const on=!this.hold&&e>this.ref*3e-4&&e>2e-6,v=st?d/w*this.dir:this.mv,f=st?d*SR/(2*Math.PI):this.mv*this.f0;
    this.tc+=kt*((on?v:0)-this.tc);this.hz+=ke*((on?f:0)-this.hz);this.lev=e;this.q=on?(st?2:this.mv?1:0):0;sp=this.istep(this.tc)*this.corr;}
   // VINYLE sans entrée (débranchée) : la platine est à l'arrêt, sans glisser
   else if(this.src===1){this.mot=0;this.tc=0;sp=0;}
   else{this.mot+=ka*((this.play?this.rate:0)-this.mot);sp=this.mot*this.corr;}
   // [PLL] la correction de phase multiplie la vitesse (valeur du bloc, constante sur les 128 échantillons) : la tête ne saute pas
   sp*=pMul;
   let y0=0,y1=0;
   if(L&&n>3){let p=this.pos;
    // boucle : la tête revient au début (en avant) ou à la fin (en arrière)
    const lp=this.lp;if(lp){const lb=Math.min(lp.b,n-2),len=lb-lp.a;if(len>2){if(sp>0&&p>=lb)p-=len*Math.ceil((p-lb+1e-9)/len);else if(sp<0&&p<lp.a&&p>lp.a-len)p+=len;}}
    if(p<0)p=0;if(p>n-2){p=n-2;if(!vin&&this.play&&!this.end){this.end=1;this.play=0;this.port.postMessage({y:'end'});}}
    const i=p|0,f=p-i,g=Math.min(1,Math.abs(sp)*40);
    if(g>0){const a0=i>0?i-1:0,a2=i+1<n?i+1:i,a3=i+2<n?i+2:a2;
     let xm=L[a0],x0=L[i],x1=L[a2],x2=L[a3],c=(x1-xm)*.5,v=x0-x1,ww=c+v,a=ww+v+(x2-x0)*.5,b=ww+a;y0=(((a*f-b)*f+c)*f+x0)*g;
     xm=R[a0];x0=R[i];x1=R[a2];x2=R[a3];c=(x1-xm)*.5;v=x0-x1;ww=c+v;a=ww+v+(x2-x0)*.5;b=ww+a;y1=(((a*f-b)*f+c)*f+x0)*g;}
    this.pos=p+sp*rs;}
   oL[j]=y0*this.vol;oR[j]=y1*this.vol;this.sp=sp;}
  if(++this.k>=8){this.k=0;this.port.postMessage({y:'st',pos:this.pos,sp:this.sp,tc:this.tc,hz:this.hz,lev:this.lev,ref:this.ref,q:this.q,t:currentTime,dq:this.dq,phc:this.phC});}
  return true;}}
registerProcessor('tb-deck',TBDeck);

// ============ [BOUCLES] ENREGISTREUR : copie la sortie de TAMBOUR à partir d'un instant précis (t0, horloge audio), sur n échantillons ============
class TBRec extends AudioWorkletProcessor{
 constructor(){super();this.on=0;this.f0=0;this.n=0;this.i=0;this.L=null;this.R=null;
  this.port.onmessage=(e)=>{const m=e.data;if(m.y==='go'){this.f0=Math.round(m.t0*SR);this.n=m.n|0;this.L=new Float32Array(this.n);this.R=new Float32Array(this.n);this.i=0;this.on=1;}
   else if(m.y==='end'&&this.on){this.on=0;const L=this.L.slice(0,this.i),R=this.R.slice(0,this.i);this.port.postMessage({y:'done',L,R},[L.buffer,R.buffer]);this.L=this.R=null;}
   else if(m.y==='stop'){this.on=0;this.L=this.R=null;}};}
 process(ins){if(this.on){const I=ins[0],a=I&&I[0],b=I&&(I[1]||I[0]),N=a?a.length:128;
   for(let j=0;j<N&&this.i<this.n;j++){if(currentFrame+j<this.f0)continue;this.L[this.i]=a?a[j]:0;this.R[this.i]=b?b[j]:0;this.i++;}
   if(this.i>=this.n){this.on=0;this.port.postMessage({y:'done',L:this.L,R:this.R},[this.L.buffer,this.R.buffer]);this.L=this.R=null;}}
  return true;}}
registerProcessor('tb-rec',TBRec);

// ============ [DÉVELOPPEUR] SONDE : charge du fil audio et paquets en retard (outil de mesure, ne touche pas au son) ============
// Le fil audio calcule les blocs de 128 échantillons par paquets (un paquet = un tampon de la sortie). La sonde note l'heure de
// chaque bloc : écart court = même paquet, écart long = paquet suivant. Charge d'un paquet = temps passé à le calculer / durée
// qu'il représente (au-delà de 100 %, le son arrive en retard : craquement probable). Écart entre deux paquets plus de deux fois
// leur durée : le fil audio a été réveillé en retard. Bilan envoyé à la page une fois par seconde.
class TBSonde extends AudioWorkletProcessor{
 constructor(){super();const P=typeof performance!=='undefined'&&performance&&typeof performance.now==='function';this.hr=P?1:0;
  this.clk=P?()=>performance.now():()=>Date.now();this.prev=-1;this.b0=0;this.q=0;this.t1=0;this.z();}
 z(){this.n=0;this.nl=0;this.qs=0;this.ls=0;this.lm=0;this.l90=0;this.l100=0;this.gp=0;this.gm=0;}
 process(){const t=this.clk(),Q=128000/sampleRate;
  if(this.prev<0){this.prev=t;this.b0=t;this.q=1;this.t1=t;return true;}
  if(t-this.prev>Q*.5){const q=this.q,bud=q*Q,g=(t-this.b0)/bud;this.n++;this.qs+=q;
   if(q>1){const l=(this.prev-this.b0)*q/(q-1)/bud;this.nl++;this.ls+=l;if(l>this.lm)this.lm=l;if(l>.9)this.l90++;if(l>1)this.l100++;}
   if(g>this.gm)this.gm=g;if(g>2)this.gp++;this.b0=t;this.q=1;}
  else this.q++;
  this.prev=t;
  if(t-this.t1>=1000){this.port.postMessage({y:'st',hr:this.hr,n:this.n,q:this.n?this.qs/this.n:0,l:this.nl?this.ls/this.nl:-1,lm:this.lm,l90:this.l90,l100:this.l100,gp:this.gp,gm:this.gm,dt:t-this.t1});this.t1=t;this.z();}
  return true;}}
registerProcessor('tb-sonde',TBSonde);
})({"acid":(function (E) {
    const SR = E.SR, blep = E.blep, OS = 2;
    return {
      init(V) { V.m = { ph: 0, z1: 0, z2: 0, z3: 0, z4: 0, hp: 0, fe: 0, wow: 0, ac: 0, g: 0.1, k: 0, hpk: 0.02, dr: 1 }; return V.m; },
      noteOn(V, tr, leg) {
        const s = V.m || this.init(V), ac = V.vel > 0.85 ? 1 : 0;
        // glissé (legato) : l'enveloppe de filtre n'est pas relancée, l'accent garde son état
        if (!leg || !s.fe) { s.ac = ac; s.fe = 1; if (ac) s.wow = Math.min(1.6, s.wow * 0.65 + 1); }
      },
      noteOff() {},
      ctrl(V, tr, dt) {
        const s = V.m || this.init(V), p = tr.p;
        const dec = s.ac ? 0.2 : 0.18 * Math.pow(14, p.adec);   // accent : decay court et fixe
        s.fe *= Math.exp(-dt / (dec * 0.32)); s.wow *= Math.exp(-dt / 0.45);
        const oct = p.envm * s.fe * 4.8 + (s.ac ? p.acc * (s.fe * 2.2 + s.wow * 0.9) : 0) + (V.mCut || 0) * 4 + 0.35 * (V.semi - 48) / 12;
        const fc = Math.min(30 * Math.pow(2, p.acut * 8.2 + oct), SR * 0.42);
        s.g = 1 - Math.exp(-2 * Math.PI * fc / (SR * OS));
        s.k = Math.min(0.99, Math.max(0, p.ares + (V.mRes || 0) * 0.5)) * 4.1;
        s.hpk = 1 - Math.exp(-2 * Math.PI * 140 / (SR * OS));
        const d = 1 + p.dist * 10; s.dr = d; s.dn = 1 / Math.tanh(d);
      },
      tick(V, tr, f) {
        const s = V.m, p = tr.p, dt = Math.min(0.45, f / SR);
        let q = s.ph + dt; if (q >= 1) q -= 1; s.ph = q;
        let x;
        if (p.wave | 0) { let r = q + 0.5; if (r >= 1) r -= 1; x = ((2 * q - 1 - blep(q, dt)) - (2 * r - 1 - blep(r, dt))) * 0.85; }
        else x = 2 * q - 1 - blep(q, dt);
        const g = s.g, k = s.k;
        // échelle 4 pôles saturée, suréchantillonnée ×2 ; la boucle de retour passe par un passe-haut (graves amincis avec la résonance)
        for (let o = 0; o < OS; o++) {
          s.hp += s.hpk * (s.z4 - s.hp);
          const u = Math.tanh(1.15 * (x - k * (s.z4 - s.hp)));
          s.z1 += g * (u - s.z1); s.z2 += g * (s.z1 - s.z2); s.z3 += g * (s.z2 - s.z3); s.z4 += g * (s.z3 - s.z4);
        }
        let y = s.z4 * (1 + k * 0.32) * (1 + (s.ac ? p.acc * 0.85 : 0));
        if (p.dist > 0.001) y = Math.tanh(y * s.dr) * s.dn * (0.55 + 0.45 / Math.sqrt(s.dr));
        return y * 0.95;
      }
    };
  }),"bassline":(function (E) {
    const SR = E.SR, blep = E.blep, OS = 2, TP = 2 * Math.PI;
    return {
      init(V) { V.m = { ph: 0, z1: 0, z2: 0, z3: 0, z4: 0, hp: 0, fe: 0, wow: 0, ac: 0, g: 0.1, k: 0, hpk: 0.02, dr: 1, dn: 1 }; return V.m; },
      noteOn(V, tr, leg) {
        const s = V.m || this.init(V), ac = V.vel > 0.85 ? 1 : 0;
        // glissé (legato) : l'enveloppe de filtre n'est pas relancée, l'accent garde son état
        if (!leg || !s.fe) { s.ac = ac; s.fe = 1; if (ac) s.wow = Math.min(1.6, s.wow * 0.65 + 1); }
      },
      noteOff() {},
      ctrl(V, tr, dt) {
        const s = V.m || this.init(V), p = tr.p;
        const dec = s.ac ? 0.2 : 0.18 * Math.pow(14, p.adec);
        s.fe *= Math.exp(-dt / (dec * 0.32)); s.wow *= Math.exp(-dt / 0.45);
        const oct = p.envm * s.fe * 4.8 + (s.ac ? p.acc * (s.fe * 2.2 + s.wow * 0.9) : 0) + (V.mCut || 0) * 4 + 0.35 * (V.semi - 48) / 12;
        const fc = Math.min(30 * Math.pow(2, p.acut * 8.2 + oct), SR * 0.42);
        s.g = 1 - Math.exp(-TP * fc / (SR * OS));
        s.k = Math.min(0.99, Math.max(0, p.ares + (V.mRes || 0) * 0.5)) * 4.1;
        s.hpk = 1 - Math.exp(-TP * 140 / (SR * OS));
        const d = 1 + p.dist * 10; s.dr = d; s.dn = 1 / Math.tanh(d);
      },
      tick(V, tr, f) {
        const s = V.m, p = tr.p, dt = Math.min(0.45, f / SR);
        let q = s.ph + dt; if (q >= 1) q -= 1; s.ph = q;
        let x;
        if (p.wave | 0) {
          // impulsion = différence de deux dents de scie décalées de la largeur : sans repliement (blep) et sans composante continue
          const w = 0.05 + 0.9 * Math.max(0, Math.min(1, p.pulse_width));
          let r = q + w; if (r >= 1) r -= 1;
          x = ((2 * q - 1 - blep(q, dt)) - (2 * r - 1 - blep(r, dt))) * 0.85;
        } else x = Math.sin(TP * q) * 1.15;
        const g = s.g, k = s.k;
        for (let o = 0; o < OS; o++) {
          s.hp += s.hpk * (s.z4 - s.hp);
          const u = Math.tanh(1.15 * (x - k * (s.z4 - s.hp)));
          s.z1 += g * (u - s.z1); s.z2 += g * (s.z1 - s.z2); s.z3 += g * (s.z2 - s.z3); s.z4 += g * (s.z3 - s.z4);
        }
        let y = s.z4 * (1 + k * 0.32) * (1 + (s.ac ? p.acc * 0.85 : 0));
        if (p.dist > 0.001) y = Math.tanh(y * s.dr) * s.dn * (0.55 + 0.45 / Math.sqrt(s.dr));
        return y * 0.95;
      }
    };
  }),"tts":(function (E) {
    const SR = E.SR, blep = E.blep, TP = 2 * Math.PI;
    const PHRASES = ['', 'a e i o u', 'bonjour', 'moteur', 'synthé', 'robot', 'alerte', 'tambour'];
    // segment : [type, F1, F2, durée (−1 = voyelle : suit le DÉBIT), voix, bruit, centre du bruit, Q du bruit]
    // types : 0 voyelle · 1 fricative · 2 occlusive · 3 sonante · 4 pause
    const V0 = { a: [700, 1220], e: [400, 2000], E: [380, 1500], i: [280, 2250], o: [450, 800], u: [300, 870] };
    const C = {
      s: [1, 0, 0, .075, 0, 1, 6000, 3], S: [1, 0, 0, .085, 0, 1, 3000, 2.5], f: [1, 0, 0, .07, 0, .7, 2000, 1],
      z: [1, 0, 0, .07, .35, .8, 6000, 3], v: [1, 0, 0, .065, .35, .6, 2000, 1], j: [1, 0, 0, .075, .35, .8, 3000, 2.5],
      p: [2, 0, 0, .065, 0, 1, 900, 1.2], t: [2, 0, 0, .06, 0, 1, 4000, 1.5], k: [2, 0, 0, .065, 0, 1, 2000, 1.5],
      b: [2, 0, 0, .06, .3, .7, 900, 1.2], d: [2, 0, 0, .055, .3, .7, 4000, 1.5], g: [2, 0, 0, .06, .3, .7, 2000, 1.5],
      m: [3, 250, 1100, .06, .7, 0, 0, 1], n: [3, 250, 1600, .055, .7, 0, 0, 1],
      l: [3, 380, 1300, .05, .9, 0, 0, 1], r: [3, 450, 1200, .05, .8, .15, 1500, 1], h: [1, 0, 0, .05, 0, .5, 1500, .7]
    };
    const cache = new Map();
    function parse(txt) {
      txt = String(txt || '').toLowerCase().slice(0, 120);
      if (cache.has(txt)) return cache.get(txt);
      let s = txt.replace(/[éèêë]/g, 'e').replace(/[àâä]/g, 'a').replace(/[îï]/g, 'i').replace(/[ôö]/g, 'o').replace(/[ùûü]/g, 'u').replace(/ç/g, 's')
        .replace(/eau|au/g, 'o').replace(/ou/g, 'u').replace(/eu|œu/g, 'E').replace(/oi/g, 'ua').replace(/qu/g, 'k').replace(/ph/g, 'f')
        .replace(/ch/g, 'S').replace(/gn/g, 'n').replace(/th/g, 't').replace(/x/g, 'ks').replace(/y/g, 'i').replace(/c/g, 'k').replace(/q/g, 'k').replace(/w/g, 'u');
      const out = [];
      for (const ch of s) {
        if (V0[ch]) out.push([0, V0[ch][0], V0[ch][1], -1, 1, 0, 0, 1]);
        else if (C[ch]) out.push(C[ch].slice());
        else if (/[\s,.;:!?'-]/.test(ch)) { if (out.length && out[out.length - 1][0] !== 4) out.push([4, 0, 0, .07, 0, 0, 0, 1]); }
      }
      while (out.length && out[out.length - 1][0] === 4) out.pop();
      if (!out.length) out.push([0, 700, 1220, -1, 1, 0, 0, 1]);
      // consonnes sourdes : les formants partent déjà vers la voyelle suivante (coarticulation)
      for (let k = 0; k < out.length; k++) if (!out[k][1]) {
        let n = k + 1; while (n < out.length && !out[n][1]) n++;
        const src = out[n] || out[k - 1] || [0, 500, 1500];
        out[k][1] = src[1] || 500; out[k][2] = src[2] || 1500;
      }
      if (cache.size > 64) cache.clear();
      cache.set(txt, out);
      return out;
    }
    // filtre d'état (TPT) : coefficients au rythme de contrôle, passe-bande au rythme audio
    const coef = (c, f, q) => { const g = Math.tan(Math.PI * Math.min(f, SR * 0.45) / SR), k = 1 / q; c.a1 = 1 / (1 + g * (g + k)); c.a2 = g * c.a1; c.a3 = g * c.a2; };
    const bp = (c, x) => { const v3 = x - c.z2, v1 = c.a1 * c.z1 + c.a2 * v3, v2 = c.z2 + c.a2 * c.z1 + c.a3 * v3; c.z1 = 2 * v1 - c.z1; c.z2 = 2 * v2 - c.z2; return v1; };
    const flt = () => ({ a1: 1, a2: 0, a3: 0, z1: 0, z2: 0 });
    return {
      init(V) {
        V.m = { ph: 0, L: null, seg: 0, st: 0, f1: 700, f2: 1220, va: 0, na: 0, nf: 3000, nq: 1, F1: flt(), F2: flt(), FN: flt() };
        return V.m;
      },
      noteOn(V, tr, leg) {
        const s = V.m || this.init(V), p = tr.p, ph = p.phrase | 0;
        s.L = parse(ph > 0 ? PHRASES[ph] || PHRASES[1] : (p.text || PHRASES[1]));
        s.seg = 0; s.st = 0;
        if (!leg) { s.f1 = s.L[0][1]; s.f2 = s.L[0][2]; s.va = 0; s.na = 0; }
      },
      noteOff() {},
      ctrl(V, tr, dt) {
        const s = V.m || this.init(V), p = tr.p;
        if (!s.L) s.L = parse(PHRASES[1]);
        const L = s.L, vd = 0.08 + p.decay * 0.32, last = s.seg >= L.length - 1;
        let g = L[s.seg], d = g[3] < 0 ? vd : g[3] * (0.7 + 0.6 * p.decay);
        s.st += dt;
        if (s.st >= d && !last) { s.seg++; s.st = 0; g = L[s.seg]; d = g[3] < 0 ? vd : g[3] * (0.7 + 0.6 * p.decay); }
        const held = s.seg >= L.length - 1 && (g[0] === 0 || g[0] === 3), over = !held && s.seg >= L.length - 1 && s.st >= d;
        let va = g[4], na = g[5];
        if (g[0] === 2) { const cl = d * 0.65; if (s.st < cl) na = 0; else { va = 0; na *= Math.exp(-(s.st - cl) / 0.012); } }
        if (g[0] === 4 || over) { va = 0; na = 0; }
        const ka = 1 - Math.exp(-dt / 0.008), kf = 1 - Math.exp(-dt / 0.03);
        s.va += (va - s.va) * ka; s.na += (na - s.na) * ka;
        s.f1 += (g[1] - s.f1) * kf; s.f2 += (g[2] - s.f2) * kf;
        if (g[6]) { s.nf = g[6]; s.nq = g[7]; }
        const sh = Math.pow(2, (V.mCut || 0) * 0.5), q = 2 + p.formant_q * 14;
        coef(s.F1, s.f1 * sh, q); coef(s.F2, s.f2 * sh, q * 1.3); coef(s.FN, s.nf, s.nq);
      },
      tick(V, tr, f) {
        const s = V.m, p = tr.p, dt = Math.min(0.45, f / SR);
        let q = s.ph + dt; if (q >= 1) q -= 1; s.ph = q;
        const saw = 2 * q - 1 - blep(q, dt), nz = Math.random() * 2 - 1;
        const src = (saw * p.buzz + nz * p.breath * 0.6) * s.va;
        const voiced = bp(s.F1, src) * 1.1 + bp(s.F2, src) * 0.75;
        const cons = bp(s.FN, nz) * s.na * p.cons * 1.6;
        let y = voiced + cons;
        if (p.dist > 0.01) { const dr = 1 + p.dist * 12; y = Math.tanh(y * dr) / Math.sqrt(dr); }
        return y * 0.9;
      }
    };
  })});
