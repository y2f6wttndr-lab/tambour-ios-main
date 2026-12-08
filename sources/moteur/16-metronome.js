/* TAMBOUR·5 — moteur · Métronome.
 * Morceau du moteur : assemblé avec les autres dans www/moteur/moteur.js par « node outils/assembler.js » (voir sources/moteur/LISEZMOI.md).
 */
/* ============================ [interface] MÉTRONOME ============================ */
// mode 0 = arrêt, 1 = toujours, 2 = pendant l'enregistrement ; clic direct vers la sortie (ni effets ni export WAV), accent sur le 1er temps
const METRO={mode:0,vol:.6};let recFlag=0,CLK=null;
function clickBufs(){const mk=(f,len)=>{const n=Math.round(SR*len),b=ctx.createBuffer(1,n,SR),d=b.getChannelData(0);for(let i=0;i<n;i++){const t=i/SR;d[i]=Math.sin(2*Math.PI*f*t)*Math.exp(-t*90)*(i<24?i/24:1);}return b;};CLK=[mk(1200,.05),mk(2100,.06)];}
function click(t,acc){if(!ctx||!ctx.destination)return;if(!CLK)clickBufs();const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=CLK[acc?1:0];g.gain.value=METRO.vol*(acc?1:.7)*.8;s.connect(g);g.connect(ctx.destination);s.start(t);s.onended=()=>{s.disconnect();g.disconnect();};}
