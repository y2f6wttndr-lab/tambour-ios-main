/* TAMBOUR·5 — moteur · API publique : TB.… (ce fichier finit par « return { … } » : il ne se lit qu’assemblé).
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
// [modules] ce que voit un module « player » : contexte et graphe en cours (direct ou rendu hors ligne), état, signal des notes
const API={get ctx(){return ctx},get G(){return G},get S(){return S},get O(){return !!O},emit,clamp,get playing(){return playing}};
syncKinds();commit();
return{get S(){return S},get ctx(){return ctx},get playing(){return playing},NAMES,KIND,ALGOS:ALG,FTYPES,GROUPS,AMODES,CHORDS_N:['Unisson','Octave','Quinte','Majeur','Mineur','Sus2','Sus4','7','Maj7','m7','9','m9','add9','Quartes','Quinte+oct'],
 init,play,stop,setBpm,noteOn,noteOff,allOff,hit:(i,vel=1,nt=0,t)=>{if(ctx)drumHit(i,t==null?ctx.currentTime:t,vel,null,nt);},
 setParam,getParam,setFx,labels,styles,on:f=>listeners.push(f),
 random:{clone:randClone,style:(i,s,c)=>act(()=>randStyle(i,s,c)),full:(i,s,c)=>act(()=>randFull(i,s,c)),kit:(g,s,c)=>act(()=>randKit(g,s,c)),pattern:(i)=>act(()=>genTrack(i)),all:(poly,g)=>act(()=>genAll(poly,g))},
 preset:{animal:(i,n)=>act(()=>presetAnimal(i,n)),voix:(i,n)=>act(()=>presetVoix(i,n)),module:(i,n)=>act(()=>presetModule(i,n)),list:presets},
 arp:{MODES:ARP_MODES,RATES:ARP_RATES.map(r=>r.n),get:i=>clone(arpCfg(i)),set:(i,o)=>act(()=>arpSet(i,o)),held:i=>ARPS[i].held.slice(),running:i=>!!ARPS[i].run},
 ambiance:{list:AMB.map(a=>({id:a.id,n:a.n,bpm:a.bpm})),apply:id=>act(()=>ambiance(id))},
 devst:DEVST,dj:{on:DJ_ON,setOn:setDjOn,fx:djFx,setBpm:djSetBpm,tap:djTap,nudge:djNudge,bend:djBend,FX:{get slot(){return DJFX.slot},get on(){return DJFX.on},get x(){return DJFX.x},get hold(){return DJFX.hold},setHold:b=>{DJFX.hold=b?1:0;emit({type:'djfx'});},set:djfxSet,place:djfxPlace,kill:djfxKill},LAUNCH:LAUNCH_N,get launch(){return S.launch==null?2:S.launch},setLaunch:m=>{S.launch=clamp(m|0,0,5);save();emit({type:'dj'});},get hamster(){return DJ.ham},ham:djHam,get kbTrack(){return DJ.kbT},setKbTrack:i=>{DJ.kbT=clamp(i|0,0,7);},LOOPS:DJ_LOOPS,ROLLS:DJ_ROLLS,BPS:DJ_BPS,deck:k=>DJ.d[k],info:djInfo,load:djLoad,play:djPlay,cue:djCue,seek:djSeek,src:djSrc,pitch:djPitch,sync:djSync,follow:djFollow,
  pad:djPad,padMode:djPadMode,cueClear:djCueClear,loopOff:djLoopOff,vol:(k,v)=>{DJ.d[k].vl=clamp(v);djXf();},
  // [GRILLE] quantisation, marqueur de début, temps fort, interprétation ½/×2 : la grille de chaque platine, éditable
  QUANTS:DJ_QUANTS,QN:DJ_QN,quant:k=>DJ.d[k].quant,setQuant:djQuant,grid:djGrid,startMarker:djStart,bar:djSetBar,gridReset:djGridReset,tempoX:djTempoX,
  seekQ:(k,t)=>djSeek(k,t,1),mult:k=>djMult(DJ.d[k]),get tmps(){return DJ.d.map(djTempo)},get owner(){return synOwner()},
  get xf(){return DJ.xf},setXf:x=>{DJ.xf=clamp(x);djXf();},get curve(){return DJ.curve},setCurve:c=>{DJ.curve=c?1:0;DJ.cut=c?(DJ.cut||1):0;djXf();},get cut(){return DJ.cut},setCut:k=>{DJ.cut=Math.max(0,Math.min(1,+k||0));DJ.curve=DJ.cut>0?1:0;djXf();},get range(){return DJ.range},setRange:r=>{DJ.range=r;},
  get followed(){return DJ.follow},input:djInput,autoInput:djAuto,inputNode:djInputNode,devices:djDevices,get inputOn(){return !!DJ.inp||!!DJ.natOn},get inputNative(){return !!DJ.natOn},get instant(){return DJ.inst==null?1:DJ.inst},setInstant:djInstant,setUsbOut:djUsbOut,sessionType:()=>djSessType(!!(DJ.natOn||DJ.stream)),useNative:djNative,ext:djExt,extErr:djExtErr,get inputLabel(){return DJ.label||""},get inputOpening(){return !!DJ.opening},get inputCh(){return DJ.ch},
  calibrate:djCalibrate,get calibrating(){return !!DJ.cal},carrier:djCarrier,get f0(){return DJ.f0},get dir(){return DJ.dir}},
 couches:{W:LAY_W,all:()=>layFix(),get:(i,k)=>layFix()[i][k],has:layHas,toggle:layToggle,set:laySet,step:layStep,clear:layClear,fill:on=>{LAYS.fill=on?1:0;emit({type:'lay'});},get filling(){return LAYS.fill}},
 // [LINK] position du transport (en temps, à l'heure de rendu) et décalage du transport (secondes, positif = plus tard)
 transport:{beat:()=>playing&&ctx?(ctx.currentTime-(master.next-master.tick*base16()))/(4*base16()):null,shift:djShiftTransport,clock:()=>DJ.clk?Object.assign({},DJ.clk):null},
 // [SYNCHRO] qui commande le tempo : Ableton Link, horloge MIDI externe, ou TAMBOUR (TAMBOUR SUIT ne force alors pas le tempo)
 sync:{set:synSet,get owner(){return synOwner()}},
ext:{follow:extFollow,pulse:extPulse,start:extStart,cont:extCont,stop:extStop,spp:extSpp},
 pistes:{get actives(){return S.act?S.act.slice():Array(NV).fill(1)},set:actSet,ok:actOK},
 srec:{start:smpRec,stop:smpRecStop,state:smpRecState},
 lib:{KINDS:LIB_KINDS,list:libList,save:libSave,load:libLoad,del:libDel,get:libGet,export:libExport,import:libImport,doc:{get:docGet,put:docPut}},
 boucles:{rec:loopRec,cancel:loopCancel,state:loopState,list:loopList,get:loopGet,del:loopDel,toDeck:loopToDeck},
 motif:{store:(i,k)=>act(()=>motifStore(i,k)),load:(i,k)=>act(()=>motifLoad(i,k)),clear:(i,k)=>act(()=>motifClear(i,k)),
  chain:(i,a)=>act(()=>chainSet(i,a)),chainOn:(i,on)=>act(()=>chainOnSet(i,on)),get:motifGet},
 seq:{double:()=>act(doubleSeq),clear:()=>act(clearAll),resync:resyncTrack,newStep,demo:()=>act(()=>{S.pat=demoPat();})},
 tonal:{SCALES:TONAL,NOTES:NOTES_FR,get:()=>TON(),set:o=>act(()=>setTonal(o)),snap:snapAbs,
  setMR:(i,v)=>act(()=>{const kv=S.kit.v[i];if(v==null)delete kv.mr;else kv.mr=((v|0)%12+12)%12;if(kv.type=='drum'&&TON().on)tuneDrums();emit({type:'ton'});}),inKey,tuneDrums:()=>act(tuneDrums),stepNote:(i,nt)=>stepNote(i,S.kit.v[i],nt),fixe:i=>noteFixe(S.kit.v[i])},
 latency:{get:latPref,set:setLatPref},qualite:{get:()=>QN[QUAL],idx:()=>QUAL,set:(n)=>setQual(typeof n==='number'?n:QN.indexOf(n))},eco:{get on(){return ECO},set:setEco,get load(){return LOAD.v},get src(){return LOAD.src}},
 transpose:{get:TR,by:d=>act(()=>transpose(d)),reset:()=>act(()=>transpose(-TR()))},
 bank:{get list(){bankFix();return S.bank},get slot(){return S.slot},get pending(){return pend},store:k=>{storeSlot(k);save();},load:(k,go)=>{loadSlot(k,go);save();},clear:k=>{clearSlot(k);save();},get withKit(){return S.bankKit!==0},setWithKit:b=>{S.bankKit=b?1:0;save();},nextBar:()=>playing?nextBar():null},
 voice:{get:i=>clone(S.kit.v[i]),set:(i,o)=>act(()=>{const kv=S.kit.v[i];if(!o||(o.type!==kv.type&&!typesOf(i).some(x=>x.id===o.type)))return false;S.kit.v[i]=clone(o);S.kit.v[i].fx=Object.assign(fxDef(),o.fx||{});syncKinds();pushParams(i);applyParams();emit({type:'kit',v:i});return true;})},
 types:typesOf,setType:(i,t)=>act(()=>setType(i,t)),modules:MODS,
 setAutoHook:f=>{auHook=f;},setMuteHook:f=>{muHook=f;},
 metro:{set:o=>{if(o.mode!=null)METRO.mode=o.mode|0;if(o.vol!=null)METRO.vol=clamp(o.vol);},get:()=>({mode:METRO.mode,vol:METRO.vol}),rec:b=>{recFlag=b?1:0;},test:()=>click(ctx?ctx.currentTime+.02:0,true)},RK,FXDEF,
 pfx:{names:PFXN,set:pfxSet,kill:pfxKill,get on(){return PFX.on},get x(){return PFX.x},get sends(){return S.kit.pfxs},send:(i,on)=>{S.kit.pfxs[i]=on?1:0;applyParams();emit({type:'pfxs',k:i});}},preview,morphSet,hasNotes,base16:()=>base16(),
 dmq:{F:DMQ_F,get:()=>clone(dmqCfg()),set:o=>act(()=>dmqSet(o)),get coll(){return DMQ.coll.slice()},get gains(){return DMQ.g.map(a=>Array.from(a))},get niveaux(){return DMQ.e.map(a=>Array.from(a))},get actif(){return DMQ.on}},
 mastering:{presets:MPRE.map(p=>({n:p.n,m:p.m})),get state(){return MSTR.st},params:mstrParams,reset:()=>{if(G&&G.mst)G.mst.port.postMessage({y:'reset'});}},
 undo,redo,commit,save,load,toJSON,restoreLocal,midi,render,wav,stats,meter,scope,level,ctl,defaults:{kit:defKit,pat:demoPat},DSP};
