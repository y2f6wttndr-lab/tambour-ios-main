/* TAMBOUR·5 — moteur · Pistes synthé : notes, réglages, moteur de chaque piste (setType).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ PISTES SYNTHÉ ============================ */
function noteOn(i,note,vel=1,t){if(!ctx)return;const live=t==null;t=live?ctx.currentTime:t;
 if(KIND[i]=='drum'){drumHit(i,t,vel,null,note-60);return;}
 if(live&&arpNoteOn(i,note,clamp(vel)))return;   // [ARPÈGE] la note tenue nourrit l'arpège au lieu de sonner
 post(i,{y:'on',n:note,v:clamp(vel),t});emit({t,type:'on',v:i,n:note});}
function noteOff(i,note,t){if(!ctx||KIND[i]=='drum')return;if(t==null&&arpNoteOff(i,note))return;post(i,{y:'off',n:note,t:t==null?ctx.currentTime:t});}
function allOff(){for(let i=4;i<NV;i++)post(i,{y:'all'});for(const id in MODS){const pl=MODS[id].player;if(pl&&pl.allOff&&ctx)pl.allOff(API);}}
function setByPath(o,k,v){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m){o.ops[+m[1]-1][ks[1]]=v;return;}o[ks[0]][ks[1]]=v;return;}o[k]=v;}
function getByPath(o,k){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m)return o.ops[+m[1]-1][ks[1]];return o[ks[0]][ks[1]];}return o[k];}
function setParam(i,k,v,t){const kv=S.kit.v[i];
 if(k.startsWith('fx.')){if(!kv.fx)kv.fx=fxDef();const f=k.slice(3);kv.fx[f]=v;const V=G&&G.V[i];if(V&&V.ins&&!O){V.ins.port.postMessage({y:'p',k:f,v});V.fxs=JSON.stringify(kv.fx);}return;}
 if(kv.type=='drum'){if(['algo','mode','filt','choke','poly'].includes(k))kv[k]=v;else kv.p[k]=v;applyParamsSoon();return;}
 if(k.startsWith('mix.')){kv.mix[k.slice(4)]=v;applyParamsSoon();return;}
 if(k=='root'){kv.root=v;return;}
 setByPath(kv.p,k,v);if(k=='mods')post(i,{y:'P',p:clone(kv.p)});else post(i,t!=null?{y:'p',k,v,t}:{y:'p',k,v});}
function getParam(i,k){const kv=S.kit.v[i];if(k.startsWith('fx.'))return(kv.fx||FXDEF)[k.slice(3)];if(kv.type=='drum')return k in kv?kv[k]:kv.p[k];if(k.startsWith('mix.'))return kv.mix[k.slice(4)];if(k=='root')return kv.root;return getByPath(kv.p,k);}
function pushParams(i){if(KIND[i]!='drum')post(i,{y:'P',p:clone(S.kit.v[i].p)});}
function pushAllParams(){syncKinds();for(let i=4;i<NV;i++)pushParams(i);}
// [modules] moteur de chaque piste : KIND (famille), NAMES (nom des pistes 5–8) et nœud du worklet suivent le son de la piste
function syncKinds(){for(let i=0;i<NV;i++){const kv=S.kit.v[i];if(i>=4){KIND[i]=kv.type;NAMES[i]=TNAMES[kv.type]||(modOf(kv.type)&&(modOf(kv.type).court||modOf(kv.type).n))||kv.type.toUpperCase();}syncNode(i);}}
function syncNode(i){if(!ctx||O||!LIVE||G!==LIVE||i<4)return;const kv=S.kit.v[i],wk=!playerOf(i),n=nodes[i];
 if(n&&(!wk||n._kind!==kv.type)){try{n.port.postMessage({y:'all'});n.disconnect();}catch(e){}nodes[i]=null;}
 if(wk&&!nodes[i])mkNode(i);}
// moteurs possibles pour une piste : batterie (1–4) ou synthés (5–8), plus les modules qui y vont
function typesOf(i){const drum=i<4,L=drum?[{id:'drum',n:'BATTERIE'}]:['voix','fm','animal','nappe'].map(id=>({id,n:TNAMES[id]}));
 for(const id in MODS){const m=MODS[id],pz=m.pistes||'synthe';if(pz=='toutes'||(drum?pz=='batterie':pz=='synthe'))L.push({id,n:m.n});}return L;}
function setType(i,type){const kv=S.kit.v[i];if(kv.type===type||!typesOf(i).some(x=>x.id===type))return false;
 let nk;const lvl=kv.type=='drum'?{drive:kv.p.drive||0,send:kv.p.send||0,level:kv.p.level==null?.7:kv.p.level}:clone(kv.mix||{drive:0,send:0,level:.7});
 if(type=='drum'){nk=clone(defKit().v[i]);Object.assign(nk.p,{drive:lvl.drive,send:lvl.send,level:lvl.level});}
 else{const m=modOf(type),mix=kv.type=='drum'?Object.assign({drive:0},m&&m.mix||{},{level:lvl.level,send:lvl.send}):lvl;nk=synthDef(type,m&&m.root!=null?m.root:ROOTS[type]||60,mix);}
 nk.fx=Object.assign(fxDef(),kv.fx||{});const pl=playerOf(i);if(pl&&pl.allOff&&ctx)pl.allOff(API,i);
 S.kit.v[i]=nk;syncKinds();pushParams(i);applyParams();emit({type:'kit',v:i});return true;}
function setFx(path,v){const[a,b]=path.split('.');S.kit[a][b]=v;applyParamsSoon();}
// noms des boutons selon le mode (pour la future interface et les contrôleurs)
function labels(i){const kv=S.kit.v[i],m=modOf(kv.type);if(m&&m.labels)return typeof m.labels=='function'?m.labels(kv):m.labels;if(kv.type=='animal')return ALABELS[AMODES[kv.p.mode|0]];if(kv.type=='voix')return kv.p.lang>0?VLABELS.words:VLABELS.off;
 if(kv.type=='drum')return[['algo','mode','tune','decay'],['p1','p2','click','noise']];if(kv.type=='fm')return[['alg','op1.ratio','op2.ratio','op2.lvl'],['op3.lvl','op4.lvl','op4.fb','bright']];return[['eng','chord','det','uni'],['cut','res','evo','chorus']];}
