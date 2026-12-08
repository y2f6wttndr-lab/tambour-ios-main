/* TAMBOUR·5 — interface : courbes d'automation (tout ce qu'on touche pendant l'enregistrement, rejoué ensuite)
 * Chaque ligne du séquenceur (piste) garde ses courbes dans le motif : TB.S.pat.t[i].au = { cible: [256 valeurs] }
 *   4 points par pas (64 pas), valeur 0..1 (position du réglage), −1 = pas de courbe à cet endroit (le réglage garde sa valeur).
 * Ce qui s'enregistre : tous les réglages (molettes, faders, MIDI, SMC ; les réglages à crans comme l'algorithme compris),
 *   la sourdine et le solo des pistes, les effets de jeu (appui + position). Les notes, elles, s'écrivent dans les pas.
 * Quand : pendant la lecture, tant que l'enregistrement à la volée est tenu (bouton ∿●, ⏸ du SMC), ou avec ● (armé) ou la piste armée.
 *   Au relâché du bouton à la volée, l'enregistrement s'arrête et ce qui vient d'être fait est rejoué tout de suite.
 *   Molette tenue au doigt : la valeur continue de s'écrire ; contrôle MIDI : 0,35 s sans mouvement et la courbe reprend la main.
 *   Sourdine, solo, effets de jeu : la valeur touchée reste écrite jusqu'à la fin de l'enregistrement.
 * Lecture : réglages des synthés programmés à l'avance dans chaque pas (précis, aussi dans l'export WAV) ; réglages du son des
 *   batteries (et algorithme, mode) en verrous du coup ; sourdine au pas près ; le reste suit la lecture à l'écran.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const AUTO = (() => {
  'use strict';
  const RES = 4, N = 64 * RES;
  const held = new Map();          // cible → { i, last, lv, t, src, rec, latch }
  const applied = new Map();       // cible → dernière valeur appliquée en direct
  const sched = new Map();         // cible → dernière valeur programmée (synthés)
  const hist = Array.from({ length: 8 }, () => []);
  const parsed = new Map();
  let ver = 0;
  const q3 = (x) => Math.round(Math.max(0, Math.min(1, x)) * 1000) / 1000;
  const ACT = /^(mute|solo|pfx):(\d+)$/;

  function parse(id) {
    let p = parsed.get(id); if (p) return p;
    const a = ACT.exec(id);
    if (a) {
      p = { id, act: a[1], n: +a[2], stepped: true, m: { type: 'act', lbl: a[1] === 'mute' ? 'SOURDINE' : a[1] === 'solo' ? 'SOLO' : 'FX ' + TB.pfx.names[+a[2]] } };
      parsed.set(id, p); return p;
    }
    const r = CTRL.resolve(id); p = { id, r, m: CTRL.meta(id) };
    if (r && r.kind === 'mc') p.i = r.i;
    if (r && r.kind === 'p') {
      p.i = r.i; p.key = r.key;
      const drum = TB.S.kit.v[r.i].type === 'drum';
      p.lock = drum && (TB.RK.includes(r.key) || r.key === 'algo' || r.key === 'mode');
      p.timed = !drum && !r.key.startsWith('mix.') && !r.key.startsWith('fx.') && r.key !== 'root';
    }
    p.stepped = !!p.m && (p.m.type === 'enum' || p.m.type === 'int');
    parsed.set(id, p); return p;
  }
  // identifiant stable d'une cible (sans « sel », « slot », « cut:… »)
  function canon(r) {
    if (!r) return null;
    if (r.kind === 'p') return 'p:' + r.i + ':' + r.key;
    if (r.kind === 'fx') return 'fx:' + r.path;
    if (r.kind === 'g' && r.key !== 'bpm') return r.key;
    if (r.kind === 'mc') return 'mac:' + r.i + ':' + r.k;
    return null;
  }
  function automatable(id) {
    if (!id) return false; if (ACT.test(id)) return true;
    const m = CTRL.meta(id); return !!m && ['lin', 'log', 'enum', 'int'].includes(m.type) && id !== 'bpm' && !/^p:\d+:(text|mods)$/.test(id);
  }
  function ownerOf(r) {
    if (r && (r.kind === 'p' || r.kind === 'mc')) return r.i;
    if (ST.rec || ST.recHold || ST.arm[ST.sel]) return ST.sel;
    const a = ST.arm.findIndex((x) => x); return a >= 0 ? a : ST.sel;
  }
  const recording = (i) => !!TB.playing && !!TB.ctx && (!!ST.rec || !!ST.recHold || !!ST.arm[i]);

  // ---------- position de lecture (pas fractionnaire) ----------
  function onPos(e) { const h = hist[e.v]; h.push(e); if (h.length > 48) h.shift(); }
  function posNow(i, now) {
    const h = hist[i]; let k = -1;
    for (let n = h.length - 1; n >= 0; n--) if (h[n].t <= now) { k = n; break; }
    if (k < 0) return null;
    const e = h[k], T = TB.S.pat.t[i], f = Math.max(0, Math.min(0.999, (now - e.t) / (e.d || 0.125)));
    let dir = 1;
    if (T.mode === 1) dir = -1; else if (T.mode === 2 && k > 0 && h[k - 1].pos > e.pos) dir = -1;
    const L = Math.max(1, T.len);
    return Math.min(L - 1e-6, dir > 0 ? e.pos + f : e.pos + 1 - f);
  }
  function clearHist() { for (const h of hist) h.length = 0; }

  // ---------- données ----------
  // [COUCHES] ST.edLay > 0 : les courbes s'écrivent dans cette couche (couche d'automation) ; à la lecture, chaque couche allumée
  // remplace, pour ses cibles, les courbes de la base
  const holder = (i) => { const k = ST.edLay | 0; return k > 0 && TB.couches ? TB.couches.get(i, k) : TB.S.pat.t[i]; };
  function lanes(i) { return holder(i).au || null; }
  function playLanes(i) {
    const base = TB.S.pat.t[i].au; if (!TB.couches || !TB.S.lay) return base || null;
    let out = base || null; const L = TB.S.lay[i];
    if (L) for (let k = 1; k < 8; k++) { const C = L[k]; if (C && C.au && (C.at ? C.on : C.want) && (C.w !== 7 || TB.couches.filling)) { if (out === base) out = Object.assign({}, base || {}); Object.assign(out, C.au); } }
    return out;
  }
  function ensure(i, id, fill) {
    const T = holder(i); if (!T.au) T.au = {};
    if (!T.au[id]) { T.au[id] = new Array(N).fill(fill == null ? -1 : q3(fill)); ver++; }
    return T.au[id];
  }
  function list(i) { const a = lanes(i); return a ? Object.keys(a) : []; }
  function count(i) { return list(i).length; }
  function sample(a, p, len, stepped) {
    const L = Math.max(1, len) * RES, x = p * RES, k = Math.floor(x) % L, f = x - Math.floor(x), v0 = a[k];
    if (!(v0 >= 0)) return -1; if (stepped) return v0;
    const v1 = a[(k + 1) % L]; return v1 >= 0 ? v0 + (v1 - v0) * f : v0;
  }
  function write(i, id, x, p, h, stepped) {
    const a = ensure(i, id), T = TB.S.pat.t[i], L = Math.max(1, T.len) * RES, idx = Math.floor(p * RES) % L;
    x = q3(x);
    if (h && h.last >= 0 && h.last < L) {
      const n = (idx - h.last + L) % L;
      if (n > 0 && n <= L / 2) { for (let s = 1; s <= n; s++) a[(h.last + s) % L] = stepped ? (s < n ? h.lv : x) : q3(h.lv + (x - h.lv) * s / n); }
      else a[idx] = x;
    } else a[idx] = x;
    if (h) { h.last = idx; h.lv = x; }
    ver++;
  }

  // ---------- enregistrement ----------
  function touch(id0, r, x, src) {
    const id = canon(r); if (!id || !automatable(id)) return;
    const now = performance.now();
    let h = held.get(id);
    if (!h) { h = { i: ownerOf(r), last: -1, lv: x, rec: false }; held.set(id, h); }
    h.t = now; h.src = src || 'ui';
    if (!recording(h.i)) return;
    const p = posNow(h.i, TB.ctx.currentTime); if (p == null) return;
    if (!h.rec) { h.rec = true; if (!lanes(h.i) || !lanes(h.i)[id]) ST.auLane[h.i] = id; }
    write(h.i, id, x, p, h, parse(id).stepped);
  }
  // sourdine, solo, effets de jeu : la valeur reste écrite jusqu'à la fin de l'enregistrement
  const actVal = (id) => { const P = parse(id); if (P.act === 'mute') return ST.userMute[P.n] ? 1 : 0; if (P.act === 'solo') return ST.solo[P.n] ? 1 : 0; return TB.pfx.on[P.n] ? 0.02 + 0.98 * TB.pfx.x[P.n] : 0; };
  function latchTouch(id, i) {
    let h = held.get(id);
    if (!h) { h = { i, last: -1, lv: actVal(id), rec: false, latch: true }; held.set(id, h); }
    h.t = performance.now(); h.src = 'latch';
    if (!recording(h.i)) return;
    const p = posNow(h.i, TB.ctx.currentTime); if (p == null) return;
    if (!h.rec) { h.rec = true; if (!lanes(h.i) || !lanes(h.i)[id]) ST.auLane[h.i] = id; }
    write(h.i, id, actVal(id), p, h, true);
  }
  const touchAct = (id, i) => latchTouch(id, i);
  const touchPfx = (k) => latchTouch('pfx:' + k, ownerOf(null));
  function finish(id, h) {
    held.delete(id); applied.delete(id); sched.delete(id);
    if (h.rec) { CTRL.emit('pattern', h.i); CTRL.commitSoon(250); }
  }
  function release() { for (const [id, h] of held) if (h.src === 'ui') finish(id, h); }
  // fin de l'enregistrement (bouton à la volée relâché, ● arrêté) : tout ce qui vient d'être fait est rejoué
  function endRec() { for (const [id, h] of held) { if (h.src === 'ui') { if (h.rec) { h.rec = false; h.last = -1; CTRL.emit('pattern', h.i); CTRL.commitSoon(250); } } else finish(id, h); } }

  // ---------- lecture ----------
  // appelé par le moteur à chaque pas de chaque piste (en avance, avec l'heure du pas)
  function hook(i, pos, t, dur) {
    const a = playLanes(i); if (!a) return null;
    let lock = null;
    for (const id in a) {
      if (held.has(id)) continue;
      const P = parse(id); if (P.act || P.i !== i || !P.m) continue;
      const arr = a[id], v = arr[pos * RES];
      if (P.lock) { if (v >= 0) (lock || (lock = {}))[P.key] = PARAMS.from01(P.m, v); continue; }
      if (!P.timed) continue;
      for (let s = 0; s < RES; s++) {
        const x = arr[pos * RES + s]; if (!(x >= 0)) continue;
        const val = PARAMS.from01(P.m, x); if (sched.get(id) === val) continue;
        sched.set(id, val); TB.setParam(i, P.key, val, t + s * dur / RES);
      }
    }
    return lock;
  }
  // sourdine enregistrée : appliquée au pas près par le moteur
  function muteHook(i, pos) {
    const a = playLanes(i); if (!a) return null; const id = 'mute:' + i, arr = a[id];
    if (!arr || held.has(id)) return null; const v = arr[pos * RES]; if (!(v >= 0)) return null;
    return v >= 0.5 || (CTRL.anySolo() && !ST.solo[i]) ? 1 : 0;
  }
  function applyAct(P, v) {
    if (P.act === 'mute' || P.act === 'solo') { const on = v >= 0.5 ? 1 : 0, A = P.act === 'mute' ? ST.userMute : ST.solo; if (A[P.n] !== on) { A[P.n] = on; CTRL.applyMutes(); CTRL.emit('state', P.act); } return; }
    const on = v >= 0.01; if (on) TB.pfx.set(P.n, 1, (v - 0.02) / 0.98); else if (TB.pfx.on[P.n]) TB.pfx.set(P.n, 0);
  }
  function tick() {
    const pnow = performance.now();
    if (!TB.playing) { if (sched.size) sched.clear(); if (applied.size) applied.clear(); }
    for (const [id, h] of held) {
      if (h.src === 'midi' && pnow - h.t > 350) finish(id, h);
      else if (h.src === 'latch' && (h.rec ? !recording(h.i) : pnow - h.t > 350)) finish(id, h);
    }
    if (!TB.playing || !TB.ctx) { if (held.size) for (const [id, h] of held) if (h.rec) { h.rec = false; h.last = -1; CTRL.emit('pattern', h.i); } return; }
    const now = TB.ctx.currentTime;
    // molette tenue au doigt, sourdine / solo / effet touchés : la valeur continue de s'écrire
    for (const [id, h] of held) {
      if (!recording(h.i)) continue;
      const p = posNow(h.i, now); if (p == null) continue;
      const P = parse(id); if (!P.m) continue;
      if (h.src === 'latch') { if (h.rec) write(h.i, id, actVal(id), p, h, true); continue; }
      write(h.i, id, CTRL.get01(id), p, h, P.stepped); h.rec = true;
    }
    for (let i = 0; i < 8; i++) {
      const a = playLanes(i); if (!a) continue;
      let p = null;
      for (const id in a) {
        if (held.has(id)) continue;
        const P = parse(id); if (!P.m || P.timed) continue;
        if (p == null) { p = posNow(i, now); if (p == null) break; }
        const v = sample(a[id], p, TB.S.pat.t[i].len, P.stepped); if (v < 0) continue;
        const o = applied.get(id); if (o != null && Math.abs(o - v) < 0.002) continue;
        applied.set(id, v);
        if (P.act) { applyAct(P, v); continue; }
        if (P.lock) { const val = PARAMS.from01(P.m, v); if (P.key === 'algo' || P.key === 'mode') TB.S.kit.v[i][P.key] = val; else TB.S.kit.v[i].p[P.key] = val; continue; }  // affichage : le son vient du verrou du coup
        CTRL.set01(id, v, 'auto');
      }
    }
  }

  // ---------- édition des courbes (outils ; l'écran qui les affichait a été retiré) ----------
  function setRange(i, id, k0, k1, v0, v1) {
    const a = ensure(i, id), lo = Math.min(k0, k1), hi = Math.max(k0, k1), st = parse(id).stepped;
    for (let k = lo; k <= hi; k++) { const f = hi === lo ? 1 : (k - k0) / (k1 - k0); let v = v0 < 0 ? -1 : q3(v0 + (v1 - v0) * f); if (st && v >= 0) v = v1; a[Math.max(0, Math.min(N - 1, k))] = v; }
    ver++;
  }
  function clearLane(i, id) { const a = lanes(i); if (a && a[id]) { a[id].fill(-1); ver++; } }
  function remove(i, id) { const a = lanes(i); if (a && a[id]) { delete a[id]; if (!Object.keys(a).length) delete holder(i).au; ver++; } applied.delete(id); sched.delete(id); }
  function smooth(i, id) {
    const a = lanes(i) && lanes(i)[id]; if (!a || parse(id).stepped) return;
    const L = Math.max(1, TB.S.pat.t[i].len) * RES, b = a.slice();
    for (let k = 0; k < L; k++) { if (!(a[k] >= 0)) continue; let s = 0, n = 0; for (let d = -2; d <= 2; d++) { const x = a[(k + d + L) % L]; if (x >= 0) { s += x; n++; } } b[k] = q3(s / n); }
    for (let k = 0; k < L; k++) a[k] = b[k]; ver++;
  }
  function add(i, id) { ensure(i, id, ACT.test(id) ? null : CTRL.get01(id)); return id; }
  function label(id) {
    const P = parse(id); if (!P.m) return id;
    if (P.act) return P.m.lbl;
    return (P.r.kind === 'fx' ? 'FX ' : '') + P.m.lbl;
  }
  // points écrits d'une courbe (pour la liste)
  function filled(i, id) { const a = lanes(i) && lanes(i)[id]; if (!a) return 0; const L = Math.max(1, TB.S.pat.t[i].len) * RES; let n = 0; for (let k = 0; k < L; k++) if (a[k] >= 0) n++; return n / L; }
  function valText(id, v) { const P = parse(id); if (P.act === 'mute' || P.act === 'solo') return v >= 0.5 ? 'OUI' : 'NON'; if (P.act) return v >= 0.01 ? PARAMS.pfxText(P.n, (v - 0.02) / 0.98) : 'ARRÊT'; return P.m ? PARAMS.fmt(P.m, PARAMS.from01(P.m, v)) : ''; }

  setInterval(tick, 15);
  TB.setAutoHook(hook); TB.setMuteHook(muteHook);
  return { RES, N, touch, touchAct, touchPfx, release, endRec, onPos, posNow, clearHist, lanes, list, count, sample, setRange, clearLane, remove, smooth, add, label, canon, automatable, parse, filled, valText,
    recording, get ver() { return ver; }, held: (id) => held.has(id), isRecording: () => [...held.values()].some((h) => h.rec) };
})();
