/* TAMBOUR·5 — moteur · Bibliothèque : KITS, PATTERNS et SONGS rangés par nom dans IndexedDB (bien plus grand que localStorage).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 * Niveaux : KIT = les 8 sons · PATTERN = la séquence + son kit · SONG = le projet entier (16 patterns avec leurs sons).
 * Les boucles audio restent dans le magasin « boucles » (24-boucles.js). Export / import = un fichier JSON « tambour5-lib ».
 */
/* ============================ BIBLIOTHÈQUE ============================ */
const LIB_KINDS=['kit','pattern','song'];
function libPut(kind,name,data){if(!LIB_KINDS.includes(kind))return Promise.reject(new Error('Type inconnu'));name=String(name||'').trim().toUpperCase().slice(0,32);if(!name)return Promise.reject(new Error('Nom vide'));
 return idbTx('readwrite',st=>st.put({id:kind+'/'+name,kind,name,date:Date.now(),bpm:Math.round(S.bpm),data}),'lib').then(()=>name);}
function libGet(kind,name){return idbTx('readonly',st=>st.get(kind+'/'+name),'lib');}
function libDel(kind,name){return idbTx('readwrite',st=>st.delete(kind+'/'+name),'lib');}
function libAll(){return idbTx('readonly',st=>st.getAll(),'lib').then(a=>a||[]);}
function libList(kind){return libAll().then(a=>a.filter(x=>x.kind!=='doc'&&(!kind||x.kind===kind)).map(x=>({kind:x.kind,name:x.name,date:x.date,bpm:x.bpm})).sort((a,b)=>a.name<b.name?-1:1));}
function libSnap(kind){bankFix();return kind==='kit'?clone(S.kit):kind==='pattern'?{pat:clone(S.pat),kit:clone(S.kit),bpm:S.bpm}:JSON.parse(toJSON());}
function libSave(kind,name){return libPut(kind,name,libSnap(kind));}
function libApply(kind,d){
 if(kind==='song'){load(d);return true;}
 if(kind==='pattern'){S.pat=clone(d.pat);if(d.kit)S.kit=fixKit(clone(d.kit));if(!playing&&d.bpm)S.bpm=d.bpm;}
 else S.kit=fixKit(clone(d));
 syncKinds();pushAllParams();applyParams();emit({type:'kit',v:-1});commit();return true;}
function libLoad(kind,name){return libGet(kind,name).then(x=>{if(!x)throw new Error('Introuvable');libApply(kind,x.data);save();return true;});}
// documents libres (par ex. la bibliothèque des SONS de l'interface) : id « doc/<nom> »
function docGet(k){return idbTx('readonly',st=>st.get('doc/'+k),'lib').then(x=>x?x.data:null);}
function docPut(k,data){return idbTx('readwrite',st=>st.put({id:'doc/'+k,kind:'doc',name:k,date:Date.now(),data}),'lib');}
function libExport(){return libAll().then(items=>JSON.stringify({format:'tambour5-lib',version:1,date:Date.now(),items}));}
function libImport(str){const j=typeof str=='string'?JSON.parse(str):str;if(!j||j.format!=='tambour5-lib'||!Array.isArray(j.items))return Promise.reject(new Error('Fichier de bibliothèque invalide'));
 const it=j.items.filter(x=>x&&(LIB_KINDS.includes(x.kind)||x.kind==='doc')&&x.name&&x.data);
 return idbTx('readwrite',st=>{for(const x of it)st.put({id:x.kind+'/'+x.name,kind:x.kind,name:x.name,date:x.date||Date.now(),bpm:x.bpm,data:x.data});return null;},'lib').then(()=>it.length);}
