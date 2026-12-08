/* TAMBOUR·5 — moteur · Séquenceur : lecture des pas de chaque piste (stepTrack).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ SÉQUENCEUR ============================ */
const trk=Array.from({length:NV},()=>({tick:0,next:0,lk:null,cp:0,cs:0,cyc:0,con:0})),master={tick:0,next:0,c0:0,cyc:0};let timer=null,playing=0,auHook=null,muHook=null;
const base16=()=>60/S.bpm/4;
const listeners=[];function emit(e){for(const f of listeners)try{f(e)}catch(x){}}
// [MOTIFS] longueur de la chaîne active (cases jusqu'au premier 0), 0 si la chaîne est coupée ou vide
function chainLen(T){if(!T.chainOn||!Array.isArray(T.chain)||!Array.isArray(T.slots))return 0;const z=T.chain.findIndex(x=>!x);return z<0?T.chain.length:z;}
function stepTrack(i,T,r){
 // [MOTIFS] chaîne active : la piste lit le motif de la case en cours (pas + longueur) ; motif vide → grille de la piste
 const cn=chainLen(T);let steps=T.s,L=T.len,sl=-1;
 if(cn){if(!r.con||r.cp>=cn||r.cs>r.tick){r.cp=0;r.cs=r.tick;r.cyc=0;}const id=T.chain[r.cp]|0,m=T.slots[id-1];if(m&&Array.isArray(m.s)&&m.s.length){steps=m.s;L=m.len||T.len;sl=id-1;}}
 r.con=cn?1:0;
 const lt=cn?r.tick-r.cs:r.tick;
 const dur=base16()*DIVS[T.div]/MULS[T.mul],len=Math.max(1,Math.min(L,steps.length)),k=lt%len;let pos;
 if(T.mode==0)pos=k;else if(T.mode==1)pos=len-1-k;else if(T.mode==2){const per=Math.max(1,2*len-2),q=lt%per;pos=q<len?q:per-q;}else pos=Math.floor(R()*len);
 const pass=cn?r.cyc:Math.floor(r.tick/len);let t=r.next;if(r.tick%2==1)t+=S.pat.shuf*.5*dur;
 const st=steps[pos];emit({t,type:'pos',v:i,pos,d:dur,slot:sl,chain:cn?r.cp:-1});
 // [interface] courbes d'automation : le crochet programme les réglages des synthés dans le pas et rend les verrous des batteries
 const al=auHook?auHook(i,pos,t,dur):null,mh=muHook?muHook(i,pos):null,muted=(mh==null?T.mute:mh)||!actOK(i);
 if(S.lay)layHits(i,pos,t,dur,pass,muted);
 if(st.on&&!muted&&layBase(i,t)){const[N,Dd]=ODDS[st.odds];
  if(pass%Dd<N&&R()*100<PROBS[st.pr]){let vel=st.acc?1:.72;
   if(T.grv&&S.pat.grv>0){const g=S.pat.galgo==3?R():GROOVE[S.pat.galgo][pos%16];vel*=1-S.pat.grv*(1-g)*.8;}
   if(KIND[i]=='drum'){const lk=al?Object.assign(al,st.lk||{}):st.lk;curLock[i]=lk;const dn=stepNote(i,S.kit.v[i],st.nt||0);for(let j=0;j<st.rat;j++)drumHit(i,t+j*dur/st.rat,vel*(j?.85:1),lk,dn);}
   else{const kv=S.kit.v[i],n=stepNote(i,kv,st.nt||0);
    // locks : valeurs envoyées au début du pas, puis rétablies au pas suivant
    if(r.lk){for(const x in r.lk)post(i,{y:'p',k:x,v:getByPath(kv.p,x),t:t-.0005});r.lk=null;}
    if(st.lk){for(const x in st.lk)post(i,{y:'p',k:x,v:st.lk[x],t:t-.0004});r.lk=st.lk;}
    const gd=Math.max(.02,(st.gt||1)*dur*.92);
    for(let j=0;j<st.rat;j++){const tj=t+j*dur/st.rat;post(i,{y:'on',n,v:vel*(j?.85:1),t:tj});post(i,{y:'off',n,t:tj+(st.rat>1?dur/st.rat*.8:gd)});}
    emit({t,type:'on',v:i,n});}}}
 r.tick++;r.next+=dur;
 // [MOTIFS] fin du motif (aller-retour compris) : case suivante ; au bout de la chaîne, on repart de la première (r.cyc compte les tours, pour les odds)
 if(cn){const span=T.mode==2?Math.max(1,2*len-2):len;if(r.tick-r.cs>=span){r.cs=r.tick;r.cp++;if(r.cp>=cn){r.cp=0;r.cyc++;}}}}
