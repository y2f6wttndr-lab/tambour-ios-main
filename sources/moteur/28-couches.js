/* TAMBOUR·5 — moteur · Couches : 8 couches par piste, rangées dans le projet (elles restent quand on change de pattern).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * Couche 0 = la BASE (les pas de la piste) : ON / OFF seulement. Couches 1–7 = des pas en plus (roulement, fill, variation),
 * lus à la même position que la piste. Chaque couche : ON / OFF (appliqué selon LANCEMENT) et QUAND :
 * 0 TOUJOURS · 1/2/3/4 = toutes les 2/4/8/16 mesures (sur la dernière du cycle) · 5 = 1 tour sur N · 6 = AU HASARD (%) · 7 = quand on tient FILL.
 */
/* ============================ [COUCHES] ============================ */
const LAY_W=['TOUJOURS','/2 MES','/4 MES','/8 MES','/16 MES','1 SUR N','HASARD','FILL'];
const LAYS={fill:0};
const layNew=b=>({on:b?1:0,want:b?1:0,at:0,w:0,n:2,p:50,s:Array.from({length:64},()=>({on:0,acc:0,nt:0}))});
function layFix(){if(!Array.isArray(S.lay)||S.lay.length!==NV)S.lay=Array.from({length:NV},()=>null);
 for(let i=0;i<NV;i++){let L=S.lay[i];if(!Array.isArray(L)||L.length!==8)L=S.lay[i]=Array.from({length:8},(_,k)=>layNew(k===0));
  L.forEach((x,k)=>{if(!x||!Array.isArray(x.s))L[k]=layNew(k===0);});}return S.lay;}
const layHas=(i,k)=>{const L=S.lay&&S.lay[i]&&S.lay[i][k];return!!(L&&(L.s.some(x=>x&&x.on)||(L.au&&Object.keys(L.au).length)));};
// état ON / OFF à l'instant t (le changement demandé part au moment fixé par LANCEMENT)
function layOn(L,t){if(L.at&&t>=L.at){L.on=L.want;L.at=0;}return L.at?L.on:L.want;}
function layToggle(i,k,on){layFix();const L=S.lay[i][k];L.want=on==null?(L.want?0:1):(on?1:0);L.at=playing?launchAt():0;if(!playing)L.on=L.want;emit({type:'lay',i,k});return L.want;}
function laySet(i,k,o){layFix();const L=S.lay[i][k];if(o.w!=null)L.w=clamp(o.w|0,0,7);if(o.n!=null)L.n=clamp(o.n|0,2,16);if(o.p!=null)L.p=clamp(o.p|0,0,100);emit({type:'lay',i,k});}
function layStep(i,k,p,on,acc){layFix();if(k<1||p<0||p>63)return;const x=S.lay[i][k].s[p];x.on=on==null?(x.on?0:1):(on?1:0);if(acc!=null)x.acc=acc?1:0;emit({type:'lay',i,k,p});}
function layClear(i,k){layFix();if(k<1)return;S.lay[i][k].s.forEach(x=>{x.on=0;x.acc=0;x.nt=0;});emit({type:'lay',i,k});}
// la couche joue-t-elle sur ce pas ? (mesure absolue, tour de la piste)
function layWhen(L,t,pass){const g0=master.next-master.tick*base16(),bar=Math.floor((t-g0)/(16*base16())+1e-6);
 switch(L.w){case 0:return true;case 1:case 2:case 3:case 4:{const N=[0,2,4,8,16][L.w];return((bar%N)+N)%N===N-1;}
  case 5:return pass%Math.max(2,L.n)===Math.max(2,L.n)-1;
  case 6:if(L._b!==bar){L._b=bar;L._ok=R()*100<L.p;}return L._ok;
  case 7:return!!LAYS.fill;}return true;}
const layBase=(i,t)=>!S.lay||!S.lay[i]?true:!!layOn(S.lay[i][0],t);
function layHits(i,pos,t,dur,pass,muted){const L=S.lay&&S.lay[i];if(!L||muted)return;
 for(let k=1;k<8;k++){const C=L[k];if(!C||!layOn(C,t))continue;const st=C.s[pos];if(!st||!st.on||!layWhen(C,t,pass))continue;const vel=st.acc?1:.72;
  if(KIND[i]=='drum')drumHit(i,t,vel,null,stepNote(i,S.kit.v[i],st.nt||0));
  else{const n=stepNote(i,S.kit.v[i],st.nt||0);post(i,{y:'on',n,v:vel,t});post(i,{y:'off',n,t:t+dur*.85});emit({t,type:'on',v:i,n});}}}
