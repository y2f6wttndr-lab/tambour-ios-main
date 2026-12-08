/* TAMBOUR·5 — nouvelle interface : CLAVIER du kit (deux octaves et une note), maquettes validées.
 * Sert au bandeau CLAVIER ÉPINGLÉ (sous tous les écrans), à l'écran 3 (accordage) et à l'écran 6 (clavier plein) du sampler.
 * Plusieurs doigts, glissando (le doigt qui glisse change de note) ; la note passe par la gamme de la piste si la tonalité
 * est allumée (racine maîtresse de la piste) ; elle s'enregistre dans les pas comme au clavier (CTRL.record).
 * Touches de la gamme marquées en magenta, touches jouées allumées. OCTAVE − / + : cibles CTRL « kboct:-1 » et « kboct:+1 ».
 * KIT.clavier({ piste, titre, note }) : piste() → piste jouée (0–7) ; titre() → texte de l'en-tête (facultatif) ;
 * note(n, vel) → appelée à chaque touche jouée (facultatif : FREDONNE s'en sert pour corriger la note choisie).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
KIT.clavier = (o) => {
  'use strict';
  const { h, press, clamp } = UI;
  const WHITE = [0, 2, 4, 5, 7, 9, 11], N = () => TB.tonal.NOTES;
  const nom = (n) => N()[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
  const base = () => 48 + 12 * (ST.kbOct | 0);
  // 25 touches : 15 blanches, 10 noires posées à cheval sur deux blanches
  const kb = h('div', { class: 'kit-kb' }), keys = [];
  let wi = 0;
  for (let off = 0; off <= 24; off++) {
    const pc = off % 12, white = WHITE.includes(pc), lab = h('span', { class: 'kit-kb-n' });
    const e = h('div', { class: 'kit-key ' + (white ? 'w' : 'b'), 'data-off': off }, lab);
    if (white) { e.style.left = (wi * 100 / 15) + '%'; wi++; } else e.style.left = 'calc(' + (wi * 100 / 15) + '% - ' + (100 / 15 * 0.31) + '%)';
    kb.append(e); keys.push({ e, off, white, lab });
  }
  const tl = h('span', { class: 'kit-kb-t' }), oct = h('span', { class: 'kit-kb-o' });
  const om = h('button', { class: 'kit-btn' }, 'OCT −'), op = h('button', { class: 'kit-btn' }, 'OCT +');
  press(om, { tap: () => CTRL.fire('kboct:-1'), id: 'kboct:-1' }); press(op, { tap: () => CTRL.fire('kboct:+1'), id: 'kboct:+1' });
  const el = h('div', { class: 'kit-clavier' }, h('div', { class: 'kit-kb-h' }, tl, om, oct, op), kb);

  // ---- jeu : un doigt = une note ; le doigt qui glisse passe d'une touche à l'autre ----
  const act = new Map();   // pointerId → { i, n, rec, off }
  const keyAt = (x, y) => { const t = document.elementFromPoint(x, y); const k = t && t.closest && t.closest('.kit-key'); return k && kb.contains(k) ? +k.dataset.off : null; };
  function start(pid, off, y) {
    if (!TB.ctx || off == null) return;
    const i = o.piste(), kv = TB.S.kit.v[i], raw = base() + off, n = TB.tonal.get().on && !TB.tonal.fixe(i) ? TB.tonal.snap(raw, kv.mr) : raw;
    const r = kb.getBoundingClientRect(), vel = clamp(0.55 + 0.45 * (y - r.top) / Math.max(1, r.height), 0.3, 1);
    let rec = null;
    if (TB.KIND[i] === 'drum') { TB.hit(i, vel, n - 60); CTRL.record(i, n, vel); }
    else { TB.noteOn(i, n, vel); rec = CTRL.record(i, n, vel); }
    act.set(pid, { i, n, rec, off }); sig = '';
    if (o.note) o.note(n, vel);
  }
  function stop(pid) {
    const a = act.get(pid); if (!a) return; act.delete(pid); sig = '';
    if (TB.KIND[a.i] !== 'drum') { TB.noteOff(a.i, a.n); if (a.rec) CTRL.recordEnd(a.rec); }
  }
  kb.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return; e.preventDefault(); e.stopPropagation();
    try { kb.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
    if (TB.ctx && TB.ctx.state !== 'running') TB.ctx.resume().catch(() => {});
    start(e.pointerId, keyAt(e.clientX, e.clientY), e.clientY);
  });
  kb.addEventListener('pointermove', (e) => { const a = act.get(e.pointerId); if (!a) return; const off = keyAt(e.clientX, e.clientY); if (off != null && off !== a.off) { stop(e.pointerId); start(e.pointerId, off, e.clientY); } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) kb.addEventListener(ev, (e) => stop(e.pointerId));
  kb.addEventListener('contextmenu', (e) => e.preventDefault());

  let sig = '';
  return {
    el,
    stopAll() { for (const pid of [...act.keys()]) stop(pid); },
    sync() {
      const i = o.piste(), b = base(), T = TB.tonal.get(), kv = TB.S.kit.v[i];
      KIT.txt(tl, o.titre ? o.titre() : 'CLAVIER · T' + (i + 1) + ' ' + TB.NAMES[i]); KIT.txt(oct, nom(b) + '–' + nom(b + 24));
      const pr = new Set(); for (const a of act.values()) pr.add(a.off);
      const s = [i, b, T.on, T.root, T.sc, kv.mr, [...pr].join(',')].join('|'); if (s === sig) return; sig = s;
      // gamme de LA piste : racine maîtresse de la piste si elle en a une, sinon la racine de la séquence
      const sc = (TB.tonal.SCALES[T.sc] || TB.tonal.SCALES[0]).i, R = kv.mr == null ? T.root | 0 : kv.mr;
      for (const k of keys) {
        const n = b + k.off;
        KIT.cls(k.e, 'gamme', !!T.on && sc.includes(((n - R) % 12 + 12) % 12)); KIT.cls(k.e, 'on', pr.has(k.off));
        KIT.txt(k.lab, k.white && n % 12 === 0 ? nom(n) : '');
      }
    }
  };
};
// octave des claviers du kit (toutes les instances), apprenable au MIDI
CTRL.ext('kboct', {
  fire(r, on) { if (on === false) return; ST.kbOct = Math.max(-3, Math.min(3, (ST.kbOct | 0) + (+r.arg || 0))); },
  label: (r) => 'CLAVIER · OCTAVE ' + (+r.arg > 0 ? '+' : '−')
});
