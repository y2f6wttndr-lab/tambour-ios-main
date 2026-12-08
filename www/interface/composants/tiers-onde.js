/* TAMBOUR·5 — nouvelle interface : TIERS ONDE (forme d'onde du tiers haut, maquettes validées).
 * Barres magenta dans la zone jouée (entre DÉBUT et FIN), sombres en dehors ; zone teintée ; marqueur DÉBUT (vert) et FIN
 * (orange) à déplacer au doigt ; échelle en millisecondes dessous.
 * KIT.onde({ get, move, fin }) :
 *   get()            → null (pad vide) ou { buf: AudioBuffer, s0, e0 (bornes du son en échantillons), a, b (0–1 dans s0–e0), titre }
 *   move(quoi, x)    → quoi = 'a' ou 'b', x de 0 à 1 (déjà borné : DÉBUT reste avant FIN)
 *   fin()            → fin du geste (enregistrer)
 * Le calcul des crêtes (une valeur par barre) est mis en cache par son et par bornes : déplacer un marqueur ne relit pas le son.
 * C'est le seul calcul de forme d'onde de la nouvelle interface. Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.onde = (o) => {
  'use strict';
  const { h, clamp } = UI;
  const cv = h('canvas', { class: 'kit-onde-cv', width: 600, height: 180 }), cx = cv.getContext('2d');
  const tl = h('div', { class: 'kit-onde-t' }), rule = h('div', { class: 'kit-onde-r' });
  const el = h('div', { class: 'kit-onde' }, tl, h('div', { class: 'kit-onde-box' }, cv), rule);
  cv.style.touchAction = 'none';
  const ids = new WeakMap(); let nid = 1;
  const idOf = (b) => { let i = ids.get(b); if (!i) { i = nid++; ids.set(b, i); } return i; };
  let C = null;   // couleurs lues dans les jetons (une fois l'élément dans la page)
  const colors = () => {
    const s = getComputedStyle(el), g = (n, d) => (s.getPropertyValue(n) || '').trim() || d;
    return { bg: g('--tb-wave-bg', '#0C0C0B'), on: g('--tb-magenta', '#E8156F'), off: g('--tb-wave-off', '#5A1F3D'), deb: g('--tb-debut', '#12C043'), fin: g('--tb-fin', '#F08C00'), dim: g('--tb-faint', '#8A8A84') };
  };
  // crêtes : N barres sur s0–e0, valeur absolue maximale de tous les canaux
  let pk = null, pkSig = '';
  function peaks(buf, s0, e0, N) {
    const s = idOf(buf) + '|' + s0 + '|' + e0 + '|' + N; if (s === pkSig) return pk; pkSig = s;
    const out = new Float32Array(N), w = Math.max(1, e0 - s0), chs = []; for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    for (let k = 0; k < N; k++) {
      const a = Math.floor(s0 + w * k / N), b = Math.max(a + 1, Math.floor(s0 + w * (k + 1) / N)), st = Math.max(1, (b - a) >> 7);
      let m = 0; for (const d of chs) for (let j = a; j < b; j += st) { const v = Math.abs(d[j] || 0); if (v > m) m = v; }
      out[k] = m > 1 ? 1 : m;
    }
    pk = out; return out;
  }
  let sig = '', cur = null;
  function draw() {
    const W = cv.width, H = cv.height, z = cur; if (!C) C = colors();
    cx.fillStyle = C.bg; cx.fillRect(0, 0, W, H);
    if (!z || !z.buf) { cx.fillStyle = C.dim; cx.font = '700 ' + Math.round(H * 0.1) + 'px monospace'; cx.textAlign = 'center'; cx.fillText('PAD VIDE · IMPORTER OU ENREGISTRER', W / 2, H / 2); cx.textAlign = 'left'; return; }
    const s0 = z.s0 || 0, e0 = z.e0 || z.buf.length, a = z.a || 0, b = z.b == null ? 1 : z.b;
    const N = Math.max(40, Math.round(W / 5)), bw = W / N, P = peaks(z.buf, s0, e0, N), mid = H / 2, amp = H / 2 - H * 0.04;
    cx.fillStyle = C.on; cx.globalAlpha = 0.08; cx.fillRect(a * W, 0, (b - a) * W, H); cx.globalAlpha = 1;
    for (let k = 0; k < N; k++) { const x = k / N, hh = Math.max(1, P[k] * amp); cx.fillStyle = x >= a && x <= b ? C.on : C.off; cx.fillRect(k * bw, mid - hh, Math.max(1, bw - 2), hh * 2); }
    const lw = Math.max(2, Math.round(W / 320)), fs = Math.max(20, Math.round(H * 0.075));
    cx.fillStyle = C.deb; cx.fillRect(a * W - lw / 2, 0, lw, H); cx.fillStyle = C.fin; cx.fillRect(b * W - lw / 2, 0, lw, H);
    cx.font = '700 ' + fs + 'px monospace';
    cx.fillStyle = C.deb; cx.fillText('DÉBUT', Math.min(a * W + lw * 2, W - fs * 3.5), fs * 1.3);
    cx.fillStyle = C.fin; cx.fillText('FIN', Math.max(0, b * W - fs * 2.2), fs * 1.3);
  }
  function ruler(z) {
    if (!z || !z.buf) { KIT.txt(rule, ''); return; }
    const ms = ((z.e0 || z.buf.length) - (z.s0 || 0)) / z.buf.sampleRate * 1000, sec = ms >= 2000;
    const t = [0, 1, 2, 3, 4, 5].map((k) => { const v = ms * k / 5; return sec ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + (k === 5 || k === 0 ? ' s' : '') : Math.round(v) + (k === 5 || k === 0 ? ' ms' : ''); });
    KIT.txt(rule, t.join(' · '));
  }
  // marqueurs au doigt : le plus proche du doigt suit
  let wd = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
  const place = (x) => { const z = cur; if (!z) return; const a = z.a || 0, b = z.b == null ? 1 : z.b; o.move(wd, wd === 'a' ? Math.min(x, b - 0.005) : Math.max(x, a + 0.005)); sig = ''; };
  cv.addEventListener('pointerdown', (e) => {
    const z = cur; if (!z || !z.buf || e.button > 0) return; e.preventDefault(); e.stopPropagation();
    try { cv.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
    const x = pos(e), a = z.a || 0, b = z.b == null ? 1 : z.b; wd = Math.abs(x - a) <= Math.abs(x - b) ? 'a' : 'b'; place(x);
  });
  cv.addEventListener('pointermove', (e) => { if (wd) place(pos(e)); });
  const up = () => { if (wd) { wd = null; if (o.fin) o.fin(); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  return {
    el,
    sync() {
      if (!el.isConnected || !el.offsetParent) return;   // caché : rien à dessiner
      const W = Math.round(cv.clientWidth * 2), H = Math.round(cv.clientHeight * 2);
      if (W > 0 && H > 0 && (cv.width !== W || cv.height !== H)) { cv.width = W; cv.height = H; sig = ''; }
      const z = o.get(); cur = z;
      KIT.txt(tl, (z && z.titre) || '');
      const s = z && z.buf ? [idOf(z.buf), z.s0, z.e0, z.a, z.b, cv.width, cv.height].join('|') : 'vide|' + cv.width;
      if (s === sig) return; sig = s; draw(); ruler(z);
    },
    redraw() { sig = ''; }
  };
};
