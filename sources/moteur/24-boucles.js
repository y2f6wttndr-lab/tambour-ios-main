/* TAMBOUR·5 — moteur · Boucles audio : enregistrer 1 à 4 mesures du live, banque de boucles (IndexedDB), chargement dans une platine DJ.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [BOUCLES] ENREGISTREMENT À LA MESURE ============================ */
// Les mesures sont comptées par phrases de 4 depuis le départ de la lecture. L'enregistrement démarre UNE MESURE AVANT la fin de la phrase
// en cours (pré-roll) ; la boucle commence pile au début de la phrase suivante et dure 1 à 4 mesures. On enregistre aussi 1/8 de mesure
// après la fin : ces queues de son sont fondues sur le début de la boucle, qui se referme ainsi sans coupure.
// La boucle (WAV 16 bits + tempo, mesures, date) est rangée dans la banque (IndexedDB « tambour5 », magasin « boucles »).
const LOOP={node:null,st:0,meta:null,t0:0,t1:0,last:null,n:0};
function loopNode(){if(LOOP.node)return LOOP.node;if(!LIVE)return null;const c=LIVE.c,nd=new AudioWorkletNode(c,'tb-rec',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:'explicit'});
 const z=c.createGain();z.gain.value=0;LIVE.an.connect(nd);nd.connect(z);z.connect(c.destination);
 nd.port.onmessage=e=>{if(e.data.y==='done')loopDone(e.data.L,e.data.R).catch(x=>{LOOP.st=0;emit({type:'loop',st:0,err:String(x)});});};
 LOOP.node=nd;return nd;}
function loopRec(bars){if(!ctx||!playing)return{ok:false,err:'LANCEZ LA LECTURE'};if(LOOP.st)return{ok:false,err:'ENREGISTREMENT DÉJÀ EN COURS'};
 bars=clamp(bars|0,1,4);const sr=ctx.sampleRate,bar=16*base16(),g0=master.next-master.tick*base16(),now=ctx.currentTime;
 let k=Math.max(0,Math.ceil((now+.05-g0)/bar));while(k%4!==3)k++;          // k = 4e mesure de la phrase : le pré-roll
 const tPre=g0+k*bar,len=bars*bar,xf=bar/8;
 LOOP.meta={bars,bpm:S.bpm,sr,pre:Math.round(bar*sr),len:Math.round(len*sr),xf:Math.round(xf*sr)};
 const nd=loopNode();if(!nd)return{ok:false,err:'MOTEUR AUDIO ABSENT'};
 nd.port.postMessage({y:'go',t0:tPre,n:LOOP.meta.pre+LOOP.meta.len+LOOP.meta.xf+128});
 LOOP.st=1;LOOP.t0=tPre;LOOP.t1=tPre+bar+len+xf;emit({type:'loop',st:1});return{ok:true,start:tPre+bar,end:tPre+bar+len};}
function loopCancel(){if(LOOP.node)LOOP.node.port.postMessage({y:'stop'});LOOP.st=0;emit({type:'loop',st:0});}
// état : 0 libre · 1 en attente (pré-roll pas commencé) · 2 enregistre · 3 sauvegarde ; reste = secondes avant la fin
function loopState(){const now=ctx?ctx.currentTime:0;if(LOOP.st===1&&now>=LOOP.t0)LOOP.st=2;return{st:LOOP.st,wait:Math.max(0,LOOP.t0-now),left:Math.max(0,LOOP.t1-now),meta:LOOP.meta,last:LOOP.last};}
async function loopDone(Lr,Rr){LOOP.st=3;const M=LOOP.meta,n=M.len,b=ctx.createBuffer(2,n,M.sr);
 for(const[src,ch]of[[Lr,0],[Rr,1]]){const o=b.getChannelData(ch);for(let i=0;i<n;i++)o[i]=src[M.pre+i]||0;
  for(let i=0;i<M.xf;i++){const w=i/M.xf;o[i]=o[i]*w+(src[M.pre+n+i]||0)*(1-w);}}     // fondu des queues sur le début
 const ab=await wav(b).arrayBuffer(),d=new Date(),hh=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
 LOOP.n=(await loopCount())+1;
 const rec={name:'REC '+LOOP.n+' · '+M.bars+' MES · '+Math.round(M.bpm*10)/10+' BPM · '+hh,bars:M.bars,bpm:M.bpm,dur:n/M.sr,date:d.getTime(),wav:ab};
 const id=await idbPut(rec);LOOP.last={id,name:rec.name};LOOP.st=0;emit({type:'loop',st:0,id,name:rec.name});return id;}
// ---- banque (IndexedDB) ----
let IDB=null;
function idb(){if(IDB)return IDB;IDB=new Promise((ok,ko)=>{if(typeof indexedDB==='undefined'){ko(new Error('Stockage indisponible'));return;}
 const r=indexedDB.open('tambour5',2);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains('boucles'))db.createObjectStore('boucles',{keyPath:'id',autoIncrement:true});if(!db.objectStoreNames.contains('lib'))db.createObjectStore('lib',{keyPath:'id'});};
 r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error);});return IDB;}
function idbTx(mode,fn,store){const sn=store||'boucles';return idb().then(db=>new Promise((ok,ko)=>{const t=db.transaction(sn,mode),st=t.objectStore(sn),q=fn(st);t.oncomplete=()=>ok(q&&q.result);t.onerror=()=>ko(t.error);}));}
const idbPut=rec=>idbTx('readwrite',st=>st.add(rec));
const loopCount=()=>idbTx('readonly',st=>st.count()).catch(()=>0);
async function loopList(){const all=await idbTx('readonly',st=>st.getAll());return(all||[]).map(r=>({id:r.id,name:r.name,bars:r.bars,bpm:r.bpm,dur:r.dur,date:r.date})).sort((a,b)=>b.date-a.date);}
const loopGet=id=>idbTx('readonly',st=>st.get(id));
const loopDel=id=>idbTx('readwrite',st=>st.delete(id));
// charge une boucle de la banque dans une platine : tempo exact, premier temps au début, boucle sur toute la durée
async function loopToDeck(k,id){const r=await loopGet(id);if(!r)return null;return djLoad(k,r.wav.slice(0),r.name,{bpm:r.bpm,b0:0,loop:1});}
