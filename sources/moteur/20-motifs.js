/* TAMBOUR·5 — moteur · Motifs par piste et chaîne.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [MOTIFS] MOTIFS PAR PISTE + CHAÎNE ============================ */
// T.slots : 64 motifs par piste ({ s: pas, len }), T.slot : dernier motif rangé ou rappelé, T.chain : 16 cases (numéro de motif 1–64, 0 = fin), T.chainOn.
// Les champs sont créés à la demande : les anciennes sauvegardes et les 16 séquences restent valables telles quelles.
function mfix(T){if(!Array.isArray(T.slots)||T.slots.length!==64)T.slots=Array.from({length:64},(_,k)=>(T.slots&&T.slots[k])||null);
 if(!Array.isArray(T.chain)||T.chain.length!==16)T.chain=Array.from({length:16},(_,k)=>(T.chain&&T.chain[k])|0);
 T.chainOn=T.chainOn?1:0;if(T.slot==null)T.slot=0;return T;}
const mk64=k=>{k=k|0;return k>=0&&k<64?k:-1;};
function motifStore(i,k){k=mk64(k);if(k<0)return false;const T=mfix(S.pat.t[i]);T.slots[k]={s:clone(T.s),len:T.len,div:T.div,mul:T.mul,mode:T.mode,kv:clone(S.kit.v[i])};T.slot=k;emit({type:'motif',v:i,k});return true;}   // [MATRICE 8×8] motif + son de la piste
function motifLoad(i,k){k=mk64(k);if(k<0)return false;const T=mfix(S.pat.t[i]),m=T.slots[k];if(!m)return false;
 T.s=Array.from({length:64},(_,j)=>m.s[j]?clone(m.s[j]):newStep());T.len=clamp(m.len|0||16,1,64);if(m.div!=null){T.div=m.div;T.mul=m.mul;T.mode=m.mode;}T.slot=k;
 if(m.kv&&(i<4)===(m.kv.type==='drum')){S.kit.v[i]=clone(m.kv);S.kit.v[i].fx=Object.assign(fxDef(),m.kv.fx||{});syncKinds();pushParams(i);applyParams();emit({type:'kit',v:i});}resyncTrack(i);emit({type:'motif',v:i,k});return true;}
function motifClear(i,k){k=mk64(k);if(k<0)return false;const T=mfix(S.pat.t[i]);T.slots[k]=null;emit({type:'motif',v:i,k});return true;}
function chainSet(i,a){const T=mfix(S.pat.t[i]);T.chain=Array.from({length:16},(_,j)=>clamp((a&&a[j])|0,0,64));emit({type:'motif',v:i});return T.chain.slice();}
function chainOnSet(i,on){const T=mfix(S.pat.t[i]);T.chainOn=on?1:0;trk[i].con=0;emit({type:'motif',v:i});return T.chainOn;}
function motifGet(i){const T=S.pat.t[i],sl=Array.isArray(T.slots)?T.slots:[];
 return{slots:Array.from({length:64},(_,k)=>{const m=sl[k];return m?{len:m.len,notes:m.s.slice(0,m.len).filter(x=>x&&x.on).length}:null;}),
  slot:T.slot|0,chain:Array.isArray(T.chain)?T.chain.slice():Array(16).fill(0),chainOn:T.chainOn?1:0,pos:chainLen(T)?trk[i].cp:-1};}
