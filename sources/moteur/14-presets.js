/* TAMBOUR·5 — moteur · Presets : animaux, voix, modules.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ PRESETS ============================ */
function presetAnimal(i,name,noPush){const kv=S.kit.v[i],pr=STY.APRE[name];if(!pr||kv.type!='animal')return false;const p=DEFS.animal();for(const k in pr){if(k=='root')kv.root=pr.root;else p[k]=pr[k];}kv.p=p;kv.preset=name;if(!noPush)pushParams(i);return true;}
function presetVoix(i,name){const kv=S.kit.v[i],pr=STY.VPRE[name];if(!pr||kv.type!='voix')return false;kv.p=Object.assign(DEFS.voix(),pr);kv.preset=name;pushParams(i);return true;}
function presets(kind){const m=modOf(kind);if(m)return Object.keys(m.presets||{});return kind=='animal'?Object.keys(STY.APRE):kind=='voix'?Object.keys(STY.VPRE):[];}
function presetModule(i,name){const kv=S.kit.v[i],m=modOf(kv.type),pr=m&&m.presets&&m.presets[name];if(!pr)return false;Object.assign(kv.p,clone(pr));kv.preset=name;pushParams(i);emit({type:'kit',v:i});return true;}
