/* TAMBOUR·5 — moteur · Aléatoire : sons et séquences au hasard.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ ALÉATOIRE ============================ */
const SCALES=[[0,3,5,7,10],[0,2,3,5,7,8,10],[0,2,4,7,9],[0,2,3,7,8]];
function applyRanges(i,r,keepBase,w){const kv=S.kit.v[i];const p=keepBase?kv.p:Object.assign(DEFS[kv.type](),{});
 for(const k in r){const x=STY.wval(r[k],k,w);if(k=='root'){kv.root=x;continue;}setByPath(p,k,x);}kv.p=p;}
function styles(i){const md=modOf(S.kit.v[i].type);if(md)return{styles:Object.keys(md.styles||{}).map(k=>({id:k,n:md.styles[k].n}))};const t=KIND[i];const m=t=='drum'?STY.DRUM:t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY;
 const o=Object.keys(m).map(k=>({id:k,n:m[k].n}));return t=='drum'?{styles:o,caracteres:Object.keys(STY.CHAR).map(k=>({id:k,n:STY.CHAR[k].n}))}:{styles:o};}
// style : clé du style (vide = un style au hasard) · w : élargissement des plages (1 = le style tel quel, 2+ = très varié mais reconnaissable)
function randStyle(i,style,ch,w){const kv=S.kit.v[i],t=kv.type;w=w||1.35;
 const md=modOf(t);if(md){if(md.random){const ks=Object.keys(md.styles||{});md.random(kv,style&&md.styles&&md.styles[style]?style:(ks.length?pick(ks):''),w,R);}pushParams(i);emit({type:'kit',v:i});return kv;}
 if(t=='drum'){STY.genDrum(kv,style,ch,ALG,w);applyParams();emit({type:'kit',v:i});return kv;}
 const M=t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY;if(!M[style])style=pick(Object.keys(M));
 if(t=='voix'){const s=STY.VSTY[style];applyRanges(i,s.r,false,w);
  if(kv.p.lang>0&&kv.p.lyric==0){const W=STY.WORDS[kv.p.lang];kv.p.text=Array.from({length:2+R()*3|0},()=>pick(W)).join(' ');}}
 else if(t=='animal'){const s=STY.ASTY[style],name=pick(s.pre);presetAnimal(i,name,true);
  const p=kv.p,j=(s.j||.25)*w;for(const k of['press','chaos','sweep','cap','touch','couple','q','detune','buzz','drift','dopplr','mouth','rough','air'])if(typeof p[k]=='number')p[k]=k=='sweep'||k=='hyst'?clamp(p[k]+(R()*2-1)*j*.4,-1,1):clamp(p[k]+(R()*2-1)*j*.3);
  p.rate*=Math.pow(2,(R()*2-1)*j);p.size=Math.round(p.size+(R()*2-1)*j*8);if(p.mode==0)p.fm=clamp(p.fm+(R()*2-1)*j*10,0,100);kv.style=style;}
 else if(t=='nappe'){const s=STY.NSTY[style];applyRanges(i,s.r,false,w);if(w>1.6){kv.p.chord=R()*15|0;kv.p.inv=R()*3|0;if(R()<.4)kv.p.spread=R();}}
 else{const s=STY.FSTY[style];const o=s.f();kv.p=Object.assign(DEFS.fm(),o);kv.p.ops=o.ops;if(s.root)kv.root=s.root;
  if(w>1.1){const f=w-1;for(const q of kv.p.ops){q.lvl=clamp(q.lvl*rr(1-.45*f,1+.45*f));q.d=Math.max(.01,q.d*Math.pow(2,(R()*2-1)*f*1.2));q.r=Math.max(.01,q.r*Math.pow(2,(R()*2-1)*f));q.det=clamp((q.det||0)+(R()*2-1)*6*f,-20,20);
   if(R()<.25*f)q.ratio=pick([.5,1,2,3,4,5,7,1.41,2.76,3.5]);if(R()<.2*f)q.fb=clamp((q.fb||0)+R()*.5);}kv.p.ops[0].lvl=Math.max(.6,kv.p.ops[0].lvl);kv.p.bright=clamp(rr(.7,1.4),.5,1.5);}}
 kv.style=style||'';pushParams(i);emit({type:'kit',v:i});return kv;}
function randFull(i,style,ch){const kv=S.kit.v[i],t=kv.type;
 if(modOf(t)){const md=modOf(t);if(md.random)md.random(kv,style||'',2.3,R);pushParams(i);emit({type:'kit',v:i});return kv;}
 if(t=='drum'){const fam=ALG[kv.algo].fam,st=style||(STY.DRUM[kv.style]?kv.style:STY.DRUM[fam]?fam:'');
  if(st)return randStyle(i,st,ch||(R()<.45?pick(Object.keys(STY.CHAR)):''),2.3);return randStyle(i,null,ch);}
 const M=t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY,st=style||(M[kv.style]?kv.style:'');
 if(st)return randStyle(i,st,null,2.3);
 const p=DEFS[t]();const u=(a,b)=>rr(a,b);
 if(t=='voix')Object.assign(p,{vowel:R(),vowel2:R(),talk:R(),shift:u(-1,1),buzz:R(),breath:R()*.8,reso:R(),rand:R(),lang:R()<.4?1+(R()*3|0):0,lyric:R()<.3?1+(R()*8|0):0,artic:R(),cons:R(),vmode:R()*4|0,uniN:2+(R()*4|0),uniDet:u(4,25),glide:R()<.4?u(0,.2):0,atk:u(.005,.3),rel:u(.1,1)});
 else if(t=='animal')Object.assign(p,{mode:R()*5|0,press:u(.4,1),chaos:R()*.6,size:Math.round(u(-12,12)),sweep:u(-1,1),rate:.05*Math.pow(800,R()),group:R()*14|0,temp:u(10,35),touch:R()*.5,couple:R()*.6,cap:R(),hyst:u(-1,1),fm:u(0,50),cgroup:R()<.4?R():0,click:R(),q:R(),detune:R()*.6,buzz:R(),drift:R(),dopplr:R(),mouth:R(),rough:R(),air:R()*.7});
 else if(t=='nappe')Object.assign(p,{eng:R()*4|0,chord:R()*15|0,inv:R()*3|0,spread:R()<.3?R():0,uni:1+(R()*8|0),det:u(0,35),width:R(),sub:R()<.4?R()*.6:0,mid:R()*.5,tex:R(),evo:R(),evoAmt:R(),fbreath:R()*.7,chorus:R()*.7,atk:u(.01,1.5),rel:u(.2,2.5),cut:200*Math.pow(70,R()),res:R()*.6,envAmt:u(-.3,.6),ftype:R()<.75?0:pick([1,2,5,6])});
 else{Object.assign(p,{alg:R()*8|0,bright:u(.5,1.5),ks:R()*.6});p.ops=p.ops.map(o=>op({ratio:pick([.5,1,1,2,3,4,5,7,1.41,2.76]),det:u(-10,10),lvl:u(.1,.9),a:R()<.8?.001:u(.01,.5),d:u(.05,2),s:R()*.8,r:u(.05,1),fb:R()<.4?R()*.7:0,vel:R()*.8,wave:R()<.7?0:R()*4|0}));p.ops[0].lvl=u(.7,1);}
 kv.p=p;kv.style='';pushParams(i);emit({type:'kit',v:i});return kv;}
// [interface] son tiré au hasard dans le style, rendu sans toucher la piste ni l'historique (son B du morphing)
function randClone(i,style,ch){const keep=clone(S.kit.v[i]);randStyle(i,style||S.kit.v[i].style||null,ch,1.7);const out=clone(S.kit.v[i]);S.kit.v[i]=keep;pushParams(i);applyParams();return out;}
function randKit(group,style,ch){const lo=group==1?4:0,hi=group==1?8:group==0?4:8;for(let i=lo;i<hi;i++)style?randStyle(i,style,ch):randFull(i);}
// motif aléatoire : chaque tirage choisit un caractère (grille, euclidien, épars, dense, cassé) et une densité très variable,
// pour que deux tirages ne se ressemblent pas ; les notes viennent de la gamme choisie (ou d'une gamme au hasard)
const FEEL=['grille','grille','euclide','epars','dense','casse'];
function euclid(k,n,rot){const a=[];for(let j=0;j<n;j++)a.push((Math.floor((j+1)*k/n)-Math.floor(j*k/n))?1:0);return a.map((_,j)=>a[((j+rot)%n+n)%n]);}
function tonalScale(){const T=TON();return T.on?(TONAL[T.sc]||TONAL[0]).i.slice():null;}
function genTrack(v,sc,dens,feel,genre){const T=S.pat.t[v];sc=sc||tonalScale()||pick(SCALES);dens=dens==null?rr(.4,1.6):dens;feel=feel||pick(FEEL);genre=genre||pick(GENRES);
 T.s=Array.from({length:64},newStep);const len=T.len,nt=k=>sc[((k%sc.length)+sc.length)%sc.length]+12*Math.floor(k/sc.length);
 const E=feel=='euclide'?euclid(Math.max(1,Math.round(len*rr(.12,v==3?.75:.5))),len,R()*len|0):null;
 const mot=Array.from({length:4},()=>R()*sc.length*1.6|0);// petite cellule mélodique répétée et variée
 const D=feel=='epars'?dens*.45:feel=='dense'?dens*1.7:feel=='casse'?dens*1.1:dens;
 for(let j=0;j<len;j++){const q=j%16,beat=q%4==0,e8=q%2==0,st=T.s[j];let p=0;
  if(E)p=E[j]?1:0;
  else switch(v){
   case 0:p=genre=='quatre'?(beat?1:q==14?.25:.06):genre=='casse'?([0,10].includes(q)?1:[3,6,11,14].includes(q)?.35:.06):genre=='lent'?(q==0?1:q==11?.6:.05):(q==0?1:beat?.5:e8?.2:.12);break;
   case 1:p=beat?.12:e8?.22:.18;break;
   case 2:p=genre=='lent'?(q==8?1:.05):(q==4||q==12)?.95:(q==14||q==7||q==9||q==15)?.25:.06;break;
   case 3:p=genre=='lent'?(e8?.6:.25):e8?.85:.5;break;
   case 4:p=beat?.25:.12;break;case 5:p=beat?.55:e8?.38:.28;break;case 6:p=beat?.1:.06;break;
   case 7:p=q==0?(j%32==0?1:.6):q==8?.18:0;break;}
  if(feel=='casse'&&R()<.25)p=1-p;
  if(R()>=Math.min(1,p*(E?1:D)))continue;st.on=1;
  if(v==0)st.acc=q==0&&R()<.6?1:0;
  else if(v==2){st.acc=(q==4||q==12)?1:0;st.pr=(q==4||q==12)?0:(R()<.5?2:0);st.rat=R()<.1?2:1;}
  else if(v==3){st.acc=q%4==2&&R()<.6?1:0;st.rat=R()<.12?pick([2,3,4]):1;st.pr=!e8&&R()<.35?pick([1,2]):0;}
  else if(v==1){st.nt=pick([0,0,3,5,7,-5,12]);st.rat=R()<.08?2:1;}
  else if(v==4){st.nt=nt(R()<.6?mot[j%4]:R()*sc.length*1.5|0);st.pr=R()<.3?2:0;st.gt=pick([1,1,2,3]);}
  else if(v==5){st.nt=nt(R()<.55?mot[(j>>1)%4]:R()*sc.length*1.3|0)+(R()<.15?-12:R()<.12?12:0);st.acc=beat&&R()<.5?1:0;st.gt=pick([.5,.8,1,2]);}
  else if(v==6){st.pr=R()<.5?2:0;st.gt=pick([1,2,4]);st.nt=R()<.4?nt(R()*sc.length|0):0;}
  else if(v==7){st.nt=pick([0,0,sc[2]||5,sc[3]||7,-(12-(sc[sc.length-1]||10))]);st.gt=q==0?pick([7.5,15.5]):3.5;}}
 if(!T.s.slice(0,len).some(x=>x.on)){const j=v==2&&len>4?4:v==6||v==4?(len>8?8:0):0;T.s[j].on=1;}}
const GENRES=['droit','quatre','casse','lent'];
const POLY=[16,16,16,12,8,6,5,7,10,32,24];
function genAll(poly,grp){const sc=tonalScale()||pick(SCALES),d=rr(.45,1.5),ge=pick(GENRES),fe=R()<.3?'euclide':null;for(let v=0;v<NV;v++){if(grp!=null&&Math.floor(v/4)!=grp)continue;const T=S.pat.t[v];if(poly)T.len=v==0?16:pick(POLY);genTrack(v,sc,d*rr(.65,1.4),fe||(R()<.6?'grille':pick(FEEL)),ge);T.mute=0;}if(poly)for(let i=0;i<NV;i++)resyncTrack(i);}
function doubleSeq(){for(let v=0;v<NV;v++){const T=S.pat.t[v],L=T.len;if(L>=64)continue;const nl=Math.min(64,L*2);for(let j=L;j<nl;j++)T.s[j]=clone(T.s[j-L]);
 if(T.au)for(const id in T.au){const a=T.au[id],q=a.length/64;for(let j=L*q;j<nl*q;j++)a[j]=a[j-L*q];}T.len=nl;}for(let i=0;i<NV;i++)resyncTrack(i);}
function clearAll(){for(let v=0;v<NV;v++)S.pat.t[v].s=Array.from({length:64},newStep);}
