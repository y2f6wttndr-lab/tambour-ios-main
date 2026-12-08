/* TAMBOUR·5 — moteur · MIDI du moteur : entrées, apprentissage, horloge.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ MIDI ============================ */
const midi={acc:null,status:'MIDI inactif',inputs:[],log:null,learn:null,
 async enable(){if(!navigator.requestMIDIAccess){midi.status='Web MIDI indisponible ici (Chrome, Edge, Opera : oui · Safari, iPad, iPhone : non)';return false;}
  try{midi.acc=await navigator.requestMIDIAccess({sysex:false});}catch(e){midi.status='Accès MIDI refusé ('+(e&&e.name||e)+')';return false;}
  midi.acc.onstatechange=midi.bind;midi.bind();midi.status='MIDI actif';return true;},
 bind(){if(!midi.acc)return;midi.inputs=[];midi.acc.inputs.forEach(inp=>{inp.onmidimessage=e=>midi.on(e.data,inp.name);midi.inputs.push(inp.name);});if(midi.log)midi.log('Entrées : '+(midi.inputs.join(', ')||'aucune'));},
 // routage : canal 10 = batterie GM ; mode 0 (Omni) → piste cible ; mode 1 → canal n = piste n
 route(ch,note){const M=S.midi;if(ch==M.drumCh&&NOTEMAP[note]!=null)return{i:NOTEMAP[note],gm:1};if(M.mode==1&&ch>=1&&ch<=NV)return{i:ch-1};return{i:M.target};},
 on(d,src){const st=d[0]&0xF0,ch=(d[0]&15)+1;if(midi.log)midi.log(`${src} · ch${ch} · ${[...d].map(x=>x.toString(16).padStart(2,'0')).join(' ')}`);
  if(!ctx)return;if(ctx.state!='running')ctx.resume();
  if(st==0x90&&d[2]>0){const r=midi.route(ch,d[1]),vel=Math.pow(d[2]/127,S.midi.vcurve);
   if(r.gm){if(KIND[r.i]=='drum')drumHit(r.i,ctx.currentTime,vel,null,0);else noteOn(r.i,S.kit.v[r.i].root,vel);}else noteOn(r.i,d[1],vel);return;}
  if(st==0x80||(st==0x90&&d[2]==0)){const r=midi.route(ch,d[1]);if(!r.gm)noteOff(r.i,d[1]);else if(KIND[r.i]!='drum')noteOff(r.i,S.kit.v[r.i].root);return;}
  const r=midi.route(ch,-1),i=r.i,kv=S.kit.v[i];
  if(st==0xE0){const v=((d[2]<<7)|d[1])/8192-1;post(i,{y:'pb',v:v*S.midi.pbr});return;}
  if(st==0xB0){const c=d[1],x=d[2]/127;
   if(midi.learn){midi.learn(c,x);return;}
   if(c==1)post(i,{y:'mw',v:x});else if(c==64)post(i,{y:'sus',v:x>=.5?1:0});
   else if(c==7){if(kv.type=='drum')setParam(i,'level',x);else setParam(i,'mix.level',x);}
   else if(c==74){if(kv.type=='drum')setParam(i,'cutoff',x);else setParam(i,'cut',20*Math.pow(1000,x));}
   else if(c==71){if(kv.type!='drum')setParam(i,'res',x*.95);}
   else if(c==120||c==123)allOff();}}};
