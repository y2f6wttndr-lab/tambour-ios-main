/* TAMBOUR·5 — génération aléatoire : « aléatoire complet » ou « aléatoire dans un style »
 * Chaque style est une plage de valeurs par paramètre (données, pas de code en dur).
 * Batterie : 14 styles de son + 6 caractères (sec, rond, électro, vintage, lo-fi, acoustique).
 * Voix, animaux, nappes, FM : styles propres à chaque module.
 * Les noms de presets ANIMAL reprennent ceux de JIANT ; les valeurs sont les nôtres (réglées à l'oreille).
 */
const TB_STYLES=(()=>{
const R=Math.random,rr=(a,b)=>a+R()*(b-a),pick=a=>a[R()*a.length|0],ri=(a,b)=>Math.floor(rr(a,b+1));
// valeur d'une plage : [a,b] = tirage entre a et b ; liste de plus de 2 éléments = choix ; {p:[...]} = choix
const INTK=new Set(['uni','uniN','eng','chord','inv','lang','lyric','vmode','alg','group','mode','poly']);
// tirage élargi (w > 1) : la plage du style est agrandie de part et d'autre de son milieu, dans les bornes naturelles du réglage
const wval=(v,k,w)=>{if(!(w>1)||!Array.isArray(v)||v.length!==2||typeof v[0]!='number')return val(v,k);const[a,b]=v,m=(a+b)/2,unit=a>=-1&&b<=1;
 const hw=Math.max((b-a)/2*w,(unit?.07:Math.abs(m)*.12)*(w-1));let x=rr(m-hw,m+hw);
 if(a>=0)x=Math.max(unit?0:a*.35,x);if(unit)x=Math.max(-1,Math.min(1,x));if(a>=0&&b<=1)x=Math.min(1,x);if(b>1&&a>=0)x=Math.min(x,b*1.8);return INTK.has(k)?Math.round(x):x;};
const val=(v,k)=>{if(v&&v.p)return pick(v.p);if(!Array.isArray(v))return v;if(typeof v[0]=='string'||v.length>2||typeof v[0]=='object')return pick(v);const x=rr(v[0],v[1]);return INTK.has(k)?Math.round(x):x;};
/* ---------------- BATTERIE ---------------- */
// a : [algorithme, modes possibles] ; r : plages des paramètres (0..1)
const DRUM={
 kick:   {n:'Kick',a:[['fold',[0,1,2]],['simple',[0,1,2]],['wt',[0,1,2]],['reso',[1]]],r:{tune:[.08,.3],decay:[.3,.6],p1:[0,.6],p2:[.3,.8],click:[0,.5],punch:[.1,.6],pcurve:[.3,.8],sat:[0,.35],noise:0,crush:0,filt:0,cutoff:[.8,1]}},
 snare:  {n:'Snare',a:[['reso',[0,2]],['slap',[0,1]],['karplus',[2]]],r:{tune:[.3,.6],decay:[.25,.5],p1:[.3,.8],p2:[.25,.6],noise:[0,.6],ndec:[.2,.45],ncol:[.55,.8],click:[0,.3],punch:[0,.5],sat:[0,.3]}},
 clap:   {n:'Clap',a:[['clap',[0,1,2]],['slap',[1,2]]],r:{tune:[.25,.6],decay:[.25,.5],p1:[.3,.9],p2:[.1,.5],noise:0,click:0,punch:[0,.3]}},
 hit:    {n:'Hit',a:[['ntone',[0,2]],['metal',[0,1]],['fold',[2]],['zap',[1]]],r:{tune:[.3,.8],decay:[.1,.35],p1:[.2,.8],p2:[.2,.8],click:[.2,.7],punch:[.3,.8],sat:[0,.4]}},
 tom:    {n:'Tom',a:[['complex',[0,1]],['fold',[0,1]],['simple',[0,1]],['wt',[3,4,5]]],r:{tune:[.25,.55],decay:[.35,.6],p1:[.1,.5],p2:[.2,.5],pcurve:[.2,.6],click:[0,.3]}},
 hat:    {n:'Hat',a:[['nhat',[0,1,2]],['achat',[0,1]],['ntone',[1]]],r:{tune:[.35,.75],decay:[.05,.35],p1:[.3,.9],p2:[0,.2],filt:2,cutoff:[.4,.7]}},
 snap:   {n:'Snap (doigts)',a:[['snap',[0]]],r:{tune:[.35,.7],decay:[.1,.35],p1:[.3,.9],p2:[.1,.6]}},
 beatbox:{n:'Beatbox',a:[['bbox',[0,1,2,3,4,5,6,7]]],r:{tune:[.1,.6],decay:[.2,.5],p1:[0,1],p2:[.2,.8],sat:[0,.2]}},
 metal:  {n:'Métal',a:[['metal',[0,1,2,3]],['ntone',[1,2]]],r:{tune:[.2,.8],decay:[.35,.75],p1:[.1,.9],p2:[.3,.9],send:[.1,.4]}},
 bois:   {n:'Bois',a:[['bois',[0,1,2,3]]],r:{tune:[.2,.7],decay:[.2,.55],p1:[.3,1],p2:[.2,.8]}},
 rim:    {n:'Rim',a:[['snap',[2]],['bois',[1]],['karplus',[1]]],r:{tune:[.4,.75],decay:[.05,.25],p1:[.3,.9],p2:[.2,.7],click:[.1,.5]}},
 perc:   {n:'Perc',a:[['karplus',[0,1,2]],['bois',[0,3]],['complex',[2]],['snap',[1]]],r:{tune:[.3,.8],decay:[.15,.45],p1:[.2,.8],p2:[.2,.8]}},
 foley:  {n:'Foley',a:[['foley',[0,1,2,3]]],r:{tune:[.2,.8],decay:[.2,.6],p1:[.1,.9],p2:[.1,.9]}},
 synth:  {n:'Perc synth',a:[['zap',[0,1,2,3]],['complex',[2]],['fold',[2]]],r:{tune:[.15,.7],decay:[.15,.5],p1:[.1,.9],p2:[0,1],sat:[0,.5],crush:[0,.25]}}};
const CHAR={
 sec:       {n:'Sec',f:p=>{p.decay*=.6;p.punch=Math.max(p.punch,.4);p.send=0;}},
 rond:      {n:'Rond',f:p=>{p.click=0;p.pcurve=Math.min(p.pcurve,.35);p.sat*=.3;p.punch*=.5;}},
 electro:   {n:'Électro',f:p=>{p.sat=Math.max(p.sat,rr(.2,.5));p.click=Math.max(p.click,.25);p.noise*=.5;}},
 vintage:   {n:'Vintage',f:p=>{p.crush=rr(.12,.3);p.cutoff=Math.min(p.cutoff,rr(.6,.8));p.sat=Math.max(p.sat,.15);}},
 lofi:      {n:'Lo-fi',f:p=>{p.crush=rr(.35,.7);p.cutoff=Math.min(p.cutoff,rr(.45,.7));p.var=Math.max(p.var,.3);}},
 acoustique:{n:'Acoustique',f:p=>{p.sat*=.2;p.crush=0;p.noise=Math.max(p.noise,rr(.1,.35));p.var=Math.max(p.var,rr(.2,.45));p.send=Math.max(p.send,rr(.05,.25));}}};
function genDrum(kv,style,ch,ALG,w){const AI={};ALG.forEach((a,i)=>AI[a.id]=i);const p=kv.p;
 const base={tune:.5,decay:.4,p1:.5,p2:.5,click:0,punch:0,pcurve:.5,sat:0,noise:0,ndec:.3,ncol:.6,crush:0,var:0,cutoff:1,drive:p.drive,send:p.send};
 if(!style||!DRUM[style]){// aléatoire complet
  kv.algo=R()*ALG.length|0;kv.mode=R()*ALG[kv.algo].modes.length|0;
  Object.assign(p,{tune:R(),decay:rr(.1,.75),p1:R(),p2:R(),click:R()<.4?rr(0,.6):0,punch:R()<.5?rr(0,.7):0,pcurve:R(),sat:R()<.4?rr(0,.5):0,
   noise:R()<.35?rr(0,.6):0,ndec:rr(.1,.5),ncol:rr(.3,.95),crush:R()<.2?rr(0,.6):0,var:R()<.4?rr(0,.4):0,cutoff:rr(.55,1),drive:R()<.6?rr(0,.35):rr(.35,.7)});
  kv.filt=R()<.8?0:R()<.5?1:2;}
 else{const S=DRUM[style],[id,ms]=pick(S.a);kv.algo=AI[id];kv.mode=pick(ms);Object.assign(p,base);
  for(const k in S.r){if(k=='filt'){kv.filt=S.r.filt;continue;}p[k]=wval(S.r[k],k,w);}
  if(w>1.6){if(R()<.35)p.sat=Math.max(p.sat,rr(.1,.5));if(R()<.25)p.crush=rr(.05,.4);if(R()<.3)p.noise=Math.max(p.noise,rr(.05,.4));if(R()<.4)p.pcurve=R();if(R()<.3)p.var=rr(.1,.5);}
  if(S.r.filt==null)kv.filt=0;}
 if(ch&&CHAR[ch])CHAR[ch].f(p);
 for(const k in p)if(typeof p[k]=='number')p[k]=Math.max(0,Math.min(1,p[k]));
 kv.style=style||'';kv.char=ch||'';return kv;}

/* ---------------- ANIMAUX : presets (noms JIANT, valeurs TAMBOUR·5) ---------------- */
// MODE 0 CMOS · 1 PULSE · 2 WHSTL · 3 WING · 4 GLOTT ; GROUP : 0 HOLD, 1 TRILL, 2 1+1, 3 1+2, 4 1+3, 5 2+2, 6 2+4, 7 3+3, 8 3+9, 9 4+4, 10 6+6, 11 8+8 ...
const APRE={
 'CMOS BIRD':  {mode:0,fm:20,rate:4,cap:.25,hyst:.35,touch:0,couple:0,cgroup:0,root:72},
 'CMOS TRILL': {mode:0,fm:12,rate:18,cap:.5,hyst:.25,touch:.05,couple:.1,cgroup:0,root:74},
 'CMOS MONKEY':{mode:0,fm:26,rate:3,cap:.6,hyst:-.4,touch:.15,couple:.4,cgroup:.8,root:67},
 'CMOS BUG':   {mode:0,fm:6,rate:22,cap:.2,hyst:.1,touch:.3,couple:.6,cgroup:.3,root:79},
 'CRICKET':    {mode:1,click:1,q:.92,detune:.05,rate:24,group:8,temp:22,size:0,sweep:0,root:96},
 'TREE CRICKT':{mode:1,click:1,q:.95,detune:.03,rate:40,group:1,temp:22,size:0,sweep:0,root:91},
 'KATYDID':    {mode:1,click:.5,q:.3,detune:.4,rate:12,group:7,temp:22,size:0,sweep:0,root:98},
 'CICADA':     {mode:1,click:.83,q:.5,detune:.6,rate:30,group:0,temp:28,size:0,sweep:.05,root:88},
 'TREEFROG':   {mode:1,click:.83,q:.55,detune:.15,rate:10,group:4,temp:22,size:0,sweep:0,root:74},
 'TOAD':       {mode:1,click:.66,q:.35,detune:.25,rate:14,group:1,temp:18,size:0,sweep:0,root:55},
 'BULLFROG':   {mode:1,click:.5,q:.4,detune:.3,rate:5,group:3,temp:20,size:-5,sweep:-.1,root:60},
 'CANARY':     {mode:2,press:.85,chaos:.08,size:0,sweep:.25,rate:14,group:1,temp:22,root:88},
 'CARDINAL':   {mode:2,press:.8,chaos:.05,size:0,sweep:-.5,rate:5,group:6,temp:22,root:84},
 'DOVE':       {mode:2,press:.55,chaos:.03,size:0,sweep:-.12,rate:1.6,group:3,temp:22,root:60},
 'OWL':        {mode:2,press:.6,chaos:.06,size:0,sweep:-.1,rate:1.3,group:5,temp:22,root:60},
 'PEEPER':     {mode:2,press:.75,chaos:.04,size:0,sweep:.35,rate:2.5,group:4,temp:20,root:86},
 'BAT':        {mode:2,press:.9,chaos:.1,size:12,sweep:-.6,rate:9,group:9,temp:22,root:96},
 'MOSQUITO':   {mode:3,buzz:.7,drift:.4,dopplr:.4,rate:.25,group:0,temp:22,size:0,root:90},
 'BEE':        {mode:3,buzz:.5,drift:.3,dopplr:.6,rate:.4,group:0,temp:22,size:0,root:69},
 'FLY':        {mode:3,buzz:.6,drift:.7,dopplr:.8,rate:.6,group:2,temp:22,size:0,root:79},
 'WOLF':       {mode:4,mouth:.45,rough:.05,air:.2,sweep:.25,rate:.35,group:0,size:-6,root:67},
 'DOG BARK':   {mode:4,mouth:.8,rough:.6,air:.35,sweep:.15,rate:3.5,group:5,size:-2,root:57},
 'ROAR':       {mode:4,mouth:.9,rough:.85,air:.5,sweep:-.1,rate:.6,group:0,size:-14,root:48},
 'PURR':       {mode:4,mouth:.2,rough:.5,air:.45,sweep:0,rate:24,group:1,size:-8,root:36}};
const ASTY={
 oiseau:{n:'Oiseau',pre:['CMOS BIRD','CMOS TRILL','CANARY','CARDINAL','DOVE','OWL','PEEPER']},
 insecte:{n:'Insecte',pre:['CRICKET','TREE CRICKT','KATYDID','CICADA','CMOS BUG']},
 grenouille:{n:'Grenouille',pre:['TREEFROG','TOAD','BULLFROG','PEEPER']},
 mammifere:{n:'Mammifère',pre:['WOLF','DOG BARK','ROAR','PURR','CMOS MONKEY']},
 vol:{n:'En vol',pre:['MOSQUITO','BEE','FLY','BAT']},
 machine:{n:'Machine CMOS',pre:['CMOS BIRD','CMOS TRILL','CMOS MONKEY','CMOS BUG'],j:.5}};
/* ---------------- VOIX ---------------- */
const WORDS={1:['sol','luna','mar','cielo','amor','noche','fuego','camino','sueño','viento','agua','flor','canto','alma'],2:['love','night','sea','sky','road','dream','fire','light','home','rain','gold','time'],3:['sora','umi','yume','hikari','kaze','hana','tsuki','kokoro','ame','yoru']};
const VSTY={
 voyelle:{n:'Voyelle',r:{lang:0,vowel:[0,1],vowel2:[0,1],talk:[0,.3],buzz:[.3,.7],breath:[0,.25],reso:[.3,.8],rand:[0,.3],shift:[-.3,.3],vmode:0}},
 parle:  {n:'Parlé',r:{lang:0,vowel:[0,1],vowel2:[0,1],talk:[.55,.95],buzz:[.3,.6],breath:[.1,.3],reso:[.4,.7],rand:[.2,.5],shift:[-.3,.3],vmode:0}},
 choeur: {n:'Chœur',r:{lang:0,vowel:[.3,.9],vowel2:[.3,.9],talk:[0,.25],buzz:[.25,.5],breath:[.1,.3],reso:[.4,.8],rand:[.3,.6],vmode:3,uniN:[3,6],uniDet:[6,18],img:[.7,1],atk:[.1,.4],rel:[.4,1]}},
 chuchote:{n:'Chuchoté',r:{lang:0,vowel:[0,1],vowel2:[0,1],talk:[0,.6],buzz:[0,.2],breath:[.8,1],reso:[.5,.9],rand:[0,.3]}},
 robot:  {n:'Robot',r:{lang:2,lyric:0,buzz:[.9,1],breath:[0,.1],reso:[.6,.9],rand:0,artic:[.8,1],shift:[-.2,.2],vmode:1,glide:0}},
 chant:  {n:'Chant (mots)',r:{lang:[1,2,3],lyric:0,buzz:[.35,.65],breath:[.05,.2],reso:[.4,.7],artic:[.5,.9],cons:[.3,.7],shift:[-.3,.3],vmode:2,glide:[.03,.12]}},
 scat:   {n:'Scat',r:{lang:2,lyric:[1,2,3,4,5,6,7,8],buzz:[.4,.7],breath:[.05,.2],artic:[.6,1],cons:[.2,.5],vmode:0}},
 enfant: {n:'Enfant',r:{lang:0,shift:[.4,.85],vowel:[0,1],vowel2:[0,1],talk:[.2,.7],buzz:[.4,.7],breath:[.1,.3]}},
 geant:  {n:'Géant',r:{lang:0,shift:[-.9,-.45],vowel:[.4,1],vowel2:[.4,1],talk:[0,.4],buzz:[.5,.85],breath:[.05,.2],reso:[.5,.9]}}};
const VPRE={// presets de mots (noms JIANT, valeurs TAMBOUR·5)
 'CANTOR ES':{lang:1,text:'canto la noche y el mar',shift:-.15,buzz:.5,breath:.08,reso:.55,artic:.7,vmode:2,glide:.06},
 'CANTORA ES':{lang:1,text:'luna luna sol de amor',shift:.3,buzz:.45,breath:.12,reso:.55,artic:.7,vmode:2,glide:.06},
 'SINGER EN':{lang:2,text:'love is in the night',shift:0,buzz:.5,breath:.1,reso:.5,artic:.7,vmode:2,glide:.05},
 'UTA JA':{lang:3,text:'sora no hikari',shift:.15,buzz:.45,breath:.1,reso:.55,artic:.75,vmode:2,glide:.05},
 'WORD CHOIR':{lang:1,text:'a-mor e-ter-no',buzz:.35,breath:.18,reso:.6,vmode:3,uniN:5,uniDet:12,atk:.15,rel:.6},
 'SCAT EN':{lang:2,lyric:1,buzz:.55,breath:.1,artic:.85,cons:.35,vmode:0},
 'ROBOT EN':{lang:2,text:'i am a robot',buzz:1,breath:0,rand:0,reso:.8,artic:1,vmode:1},
 'WHISPER JA':{lang:3,text:'kaze no koe',buzz:.05,breath:.95,reso:.7,artic:.8}};
/* ---------------- NAPPES ---------------- */
const NSTY={
 supersaw:{n:'Supersaw',r:{eng:0,uni:[5,9],det:[12,28],width:[.7,1],mid:[.1,.4],sub:[0,.3],chord:[0,1,3,4,7,9],cut:[2500,9000],res:[.05,.3],atk:[.03,.2],rel:[.3,.7],chorus:[0,.3]}},
 cordes:{n:'Cordes',r:{eng:1,uni:[2,4],det:[6,14],width:[.6,.9],tex:[.3,.7],chord:[3,4,8,9,12],cut:[1500,5000],res:[.05,.25],atk:[.25,.8],rel:[.5,1.2],chorus:[.3,.7]}},
 cristal:{n:'Cristal',r:{eng:2,uni:[1,3],det:[3,10],width:[.6,1],tex:[.4,.9],chord:[0,1,2,5,12,14],cut:[5000,14000],res:[0,.2],atk:[.05,.4],rel:[.8,2],chorus:[.2,.5]}},
 drone:{n:'Drone évolutif',r:{eng:3,uni:[3,6],det:[8,22],tex:[.3,.8],evo:[.1,.4],evoAmt:[.5,1],fbreath:[.3,.7],chord:[0,1,2,14],cut:[600,2500],res:[.2,.5],atk:[.8,2],rel:[1.5,3],sub:[.2,.6]}},
 sombre:{n:'Sombre',r:{eng:[0,1,3],uni:[3,6],det:[8,18],chord:[4,9,11],cut:[400,1400],res:[.15,.4],atk:[.3,1],rel:[.8,1.6],sub:[.2,.5],fbreath:[.1,.3]}},
 brillante:{n:'Brillante',r:{eng:{p:[0,2]},uni:[5,8],det:[15,25],chord:[3,8,12,13],cut:[7000,15000],res:[0,.15],atk:[.02,.15],rel:[.4,.9],chorus:[.3,.6]}},
 evolutive:{n:'Évolutive',r:{eng:[0,1,2,3],uni:[3,7],evo:[.3,.7],evoAmt:[.5,1],fbreath:[.4,.8],cut:[1000,4000],res:[.2,.45],atk:[.4,1.2],rel:[1,2.5]}}};
/* ---------------- FM ---------------- */
const op=(o)=>Object.assign({ratio:1,fix:0,fhz:440,det:0,lvl:.8,a:.002,d:.5,s:.5,r:.3,fb:0,vel:.3,wave:0},o);
const FSTY={
 cloche:{n:'Cloche',f:()=>({alg:pick([0,4]),ops:[op({ratio:1,a:.001,d:rr(1.5,3),s:0,r:rr(1,2.5)}),op({ratio:pick([3.5,4,5,7]),lvl:rr(.3,.6),a:.001,d:rr(.8,2),s:0,r:1}),op({ratio:1,lvl:.6,a:.001,d:rr(1,2.5),s:0,r:1.5}),op({ratio:pick([1.41,2.76,3.5]),lvl:rr(.3,.55),a:.001,d:rr(.5,1.5),s:0,r:1})],rel:2,sus:1}),root:72},
 basse:{n:'Basse',f:()=>({alg:pick([0,1,2]),ops:[op({ratio:1,a:.001,d:rr(.3,.8),s:rr(.4,.8),r:.12}),op({ratio:pick([1,.5,2]),lvl:rr(.4,.75),a:.001,d:rr(.08,.3),s:rr(.1,.35),r:.1,vel:.6}),op({ratio:1,lvl:rr(.2,.5),a:.001,d:.2,s:.2,r:.1}),op({ratio:pick([1,2]),lvl:rr(.1,.4),fb:rr(0,.4),a:.001,d:.15,s:.1,r:.1})],rel:.12,vmode:pick([0,1]),glide:pick([0,.04])}),root:36},
 metal:{n:'Métal',f:()=>({alg:pick([0,3]),ops:[op({ratio:1,a:.001,d:rr(.4,1.2),s:0,r:.6}),op({ratio:rr(1.3,3.7),lvl:rr(.5,.8),a:.001,d:rr(.3,.9),s:.1,r:.4}),op({ratio:rr(2.1,6.3),lvl:rr(.4,.7),a:.001,d:.5,s:.1,r:.4}),op({ratio:rr(.6,9.1),lvl:rr(.4,.8),fb:rr(.3,.8),a:.001,d:.4,s:.1,r:.4})],rel:.6}),root:60},
 orgue:{n:'Orgue',f:()=>({alg:7,ops:[op({ratio:.5,lvl:rr(.5,.8),a:.005,d:1,s:1,r:.08}),op({ratio:1,lvl:rr(.5,.8),a:.005,d:1,s:1,r:.08}),op({ratio:2,lvl:rr(.3,.6),a:.005,d:1,s:1,r:.08}),op({ratio:pick([3,4,6]),lvl:rr(.2,.45),fb:rr(0,.25),a:.005,d:1,s:1,r:.08})],rel:.08,lfoDest:1,lfoDepth:rr(0,.01),lfoRate:6}),root:60},
 cuivre:{n:'Cuivre',f:()=>({alg:pick([0,1]),ops:[op({ratio:1,a:rr(.03,.08),d:.4,s:.8,r:.15}),op({ratio:1,lvl:rr(.5,.75),a:rr(.04,.12),d:.3,s:rr(.4,.7),r:.15,vel:.7}),op({ratio:1,lvl:rr(.2,.4),a:.06,d:.3,s:.5,r:.15}),op({ratio:1,lvl:rr(.1,.3),fb:rr(.2,.6),a:.05,d:.3,s:.5,r:.15})],rel:.15}),root:55},
 pluck:{n:'Pluck',f:()=>({alg:pick([0,2,4]),ops:[op({ratio:1,a:.001,d:rr(.2,.6),s:0,r:.2}),op({ratio:pick([1,2,3]),lvl:rr(.5,.8),a:.001,d:rr(.05,.2),s:0,r:.1,vel:.7}),op({ratio:pick([1,2]),lvl:rr(.3,.6),a:.001,d:.3,s:0,r:.2}),op({ratio:pick([3,5,7]),lvl:rr(.2,.5),a:.001,d:.08,s:0,r:.1})],rel:.25}),root:60},
 epiano:{n:'Piano électrique',f:()=>({alg:4,ops:[op({ratio:1,a:.001,d:rr(1.2,2.5),s:.15,r:.4}),op({ratio:pick([1,14]),lvl:rr(.35,.6),a:.001,d:rr(.3,.8),s:0,r:.3,vel:.8}),op({ratio:1,lvl:.55,a:.001,d:rr(1,2),s:.1,r:.4}),op({ratio:1,lvl:rr(.2,.4),fb:rr(.1,.3),a:.001,d:.6,s:0,r:.3,vel:.7})],rel:.4}),root:60},
 drone:{n:'Drone FM',f:()=>({alg:pick([1,3,5]),ops:[op({ratio:1,a:rr(.5,1.5),d:2,s:1,r:2}),op({ratio:pick([1.01,2.003,.499]),lvl:rr(.3,.6),a:rr(1,3),d:3,s:.7,r:2}),op({ratio:pick([1.5,2,3]),lvl:rr(.3,.6),a:rr(.5,2),d:2,s:.8,r:2}),op({ratio:pick([.5,1,7]),lvl:rr(.2,.5),fb:rr(.2,.5),a:2,d:2,s:.6,r:2})],rel:2,lfoDest:4,lfoDepth:rr(.2,.5),lfoRate:rr(.05,.3)}),root:48},
 percfm:{n:'Percussion FM',f:()=>({alg:pick([0,4]),ops:[op({ratio:1,a:.001,d:rr(.08,.3),s:0,r:.1}),op({fix:1,fhz:rr(200,3000),lvl:rr(.5,.9),a:.001,d:rr(.02,.1),s:0,r:.05}),op({ratio:1,lvl:.5,a:.001,d:.15,s:0,r:.1}),op({ratio:rr(1,9),lvl:rr(.3,.7),fb:rr(.3,.9),a:.001,d:.05,s:0,r:.05})],rel:.1}),root:48}};
return{INTK,DRUM,CHAR,genDrum,wval,APRE,ASTY,VSTY,VPRE,WORDS,NSTY,FSTY,op,rr,pick,ri,val};})();
if(typeof self!=='undefined')self.TB_STYLES=TB_STYLES;
