/* TAMBOUR·5 — moteur · Tonalité : gammes, note racine, transposition.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ TONALITÉ ============================ */
// une note racine (0 = do … 11 = si) et une gamme ; à la lecture, chaque note des pistes mélodiques est ramenée sur la gamme
const TONAL=[{n:'Majeur',s:'MAJ',i:[0,2,4,5,7,9,11]},{n:'Mineur',s:'MIN',i:[0,2,3,5,7,8,10]},{n:'Mineur harm.',s:'MIN H',i:[0,2,3,5,7,8,11]},{n:'Dorien',s:'DOR',i:[0,2,3,5,7,9,10]},
 {n:'Phrygien',s:'PHRY',i:[0,1,3,5,7,8,10]},{n:'Lydien',s:'LYD',i:[0,2,4,6,7,9,11]},{n:'Mixolydien',s:'MIXO',i:[0,2,4,5,7,9,10]},{n:'Penta maj.',s:'PENT+',i:[0,2,4,7,9]},{n:'Penta min.',s:'PENT−',i:[0,3,5,7,10]},
 {n:'Blues',s:'BLUES',i:[0,3,5,6,7,10]},{n:'Hijaz',s:'HIJAZ',i:[0,1,4,5,7,8,10]},{n:'Japonaise',s:'JAP',i:[0,1,5,7,8]},{n:'Par tons',s:'TONS',i:[0,2,4,6,8,10]},{n:'Chromatique',s:'CHROM',i:[0,1,2,3,4,5,6,7,8,9,10,11]}];
const NOTES_FR=['DO','DO♯','RÉ','MI♭','MI','FA','FA♯','SOL','LA♭','LA','SI♭','SI'];
const TON=()=>{const p=S.pat;if(!p.ton)p.ton={on:0,root:0,sc:0,drums:1};return p.ton;};
// note la plus proche dans la gamme (à égalité : la plus grave)
// R = racine maîtresse de la piste (kv.mr) ; absente → racine globale de la séquence
function snapAbs(n,R){const T=TON();if(!T.on)return n;const sc=(TONAL[T.sc]||TONAL[0]).i,r=(R==null?T.root:R)|0,rel=n-r,o=Math.floor(rel/12),pc=rel-o*12;
 let best=0,bd=99;for(const d of sc.concat([12]))for(const x of[d,d-12]){const dd=Math.abs(pc-x);if(dd<bd){bd=dd;best=x;}}return r+o*12+best;}
const inKey=n=>{const T=TON();if(!T.on)return true;const sc=(TONAL[T.sc]||TONAL[0]).i,pc=((n-(T.root|0))%12+12)%12;return sc.includes(pc);};
// hauteur de base d'une piste de batterie (note MIDI, avec décimales)
function drumNote(i){const kv=S.kit.v[i];if(kv.type!='drum')return 60;const A=ALG[kv.algo],[lo,hi]=A.rg||[200,2000],f=lo*Math.pow(hi/lo,kv.p.tune);return 69+12*Math.log2(f/440);}
// accorde les batteries : leur hauteur de base passe sur la note de la gamme la plus proche (à la demande, annulable)
function tuneDrums(){if(!TON().on)return;for(let i=0;i<NV;i++){const kv=S.kit.v[i];if(kv.type!='drum'||ALG[kv.algo].mul)continue;
 const A=ALG[kv.algo],[lo,hi]=A.rg||[200,2000],m=snapAbs(Math.round(drumNote(i)),kv.mr),f=440*Math.pow(2,(m-69)/12);kv.p.tune=clamp(Math.log(f/lo)/Math.log(hi/lo));}applyParams();}
function setTonal(o){const T=TON();Object.assign(T,o||{});T.root=((T.root|0)%12+12)%12;T.sc=clamp(T.sc|0,0,TONAL.length-1);if(T.on&&T.drums&&o&&('root' in o||'sc' in o||'on' in o||'drums' in o))tuneDrums();emit({type:'ton'});return T;}
// note jouée par un pas : piste mélodique → gamme ; batterie → décalage ramené sur la gamme à partir de sa hauteur de base
// transposition de toute la séquence (pistes 5 à 8), en demi-tons ; avec la tonalité, la note racine suit
const TR=()=>S.pat.tr|0;
function transpose(d){d=Math.round(d)|0;const v=clamp(TR()+d,-48,48),dd=v-TR();if(!dd)return v;S.pat.tr=v;const T=TON();if(T.on&&dd%12)setTonal({root:T.root+dd});emit({type:'ton'});return v;}
// [PADS] piste qui joue une banque de pads au clavier (chaque note = un pad) : ses notes ne bougent ni avec la gamme ni avec la transposition
function noteFixe(kv){const md=MODS[kv.type];return !!(md&&md.fixe&&md.fixe(kv));}
function stepNote(i,kv,nt){if(KIND[i]!='drum'&&noteFixe(kv))return kv.root+nt;if(!TON().on)return KIND[i]=='drum'?nt:kv.root+nt+TR();
 if(KIND[i]=='drum'){if(!nt)return 0;const b=Math.round(drumNote(i));return snapAbs(b+nt,kv.mr)-b;}return snapAbs(kv.root+nt+TR(),kv.mr);}
