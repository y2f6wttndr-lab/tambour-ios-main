/* TAMBOUR·5 — module ÉCHANTILLONS : lecteur d'échantillons multiformat et banques de sons, sur n'importe quelle piste.
 *
 * Formats lus :
 *   fichiers son   WAV (8, 16, 24, 32 bits, flottant ; boucle et note de base du bloc « smpl »), AIFF / AIFC (aussi sous Chrome, avec boucle INST/MARK),
 *                  et tout ce que le navigateur sait décoder : MP3, OGG, OPUS, FLAC, M4A / AAC, WEBM…
 *   banques        SoundFont 2 (.sf2 : un preset = une banque, zones de notes et de vélocité, boucles, accord, panoramique, atténuation),
 *                  SFZ (.sfz avec ses fichiers, dans un dossier ou un ZIP), ZIP (tout ce qui précède à l'intérieur),
 *                  plusieurs fichiers ou un dossier : un KIT (un son par fichier) ou un INSTRUMENT si les noms portent des notes (« Piano C4.wav », « 60.wav »).
 * Les banques sont gardées dans le navigateur (IndexedDB) : elles restent d'une séance à l'autre ; le son de la piste ne garde que leur identifiant.
 * Lecture : dans le fil principal (une source par note), comme les batteries ; même chemin vers l'insert de piste, l'envoi et le mix,
 *   aussi pendant l'export WAV (rendu hors ligne). Pistes 1–4 : un coup par pas (la note du pas transpose) ; pistes 5–8 : notes tenues,
 *   CLAVIER (zones de la banque) ou UN ÉCHANTILLON transposé ; ONE-SHOT, TENU ou BOUCLE ; à l'envers ; début, fin ; enveloppe, filtre, polyphonie.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const SMP = (() => {
  'use strict';
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const BANKS = new Map();          // id → { id, name, kind: 'kit'|'instrument', samples: [{ n, buf }], zones: [...], size }
  const subs = []; let rev = 0, loading = null;
  const changed = () => { rev++; for (const f of subs) { try { f(); } catch (e) { /* rien */ } } };
  const str = (v, o, n) => { let s = ''; for (let i = 0; i < n && o + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(o + i)); return s; };
  const uid = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ================= stockage (IndexedDB) =================
  // [ALLÈGEMENT] version 2 : les sons sont rangés à part (magasin « sons », un enregistrement par son) ; une banque de pads ne
  // garde que ses réglages et les numéros de ses sons. Toucher un réglage de pad n'écrit plus tout l'audio de la banque, et un son
  // partagé par plusieurs banques (découpe sur A à D) n'est rangé qu'une fois. Les banques de la version 1 (sons dedans) se lisent
  // toujours ; elles passent au nouveau format à leur prochain enregistrement.
  const DBN = 'tambour5-echantillons', STO = 'banques', SONS = 'sons';
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') { rej(new Error('stockage indisponible')); return; }
      const r = indexedDB.open(DBN, 2);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(STO)) d.createObjectStore(STO, { keyPath: 'id' }); if (!d.objectStoreNames.contains(SONS)) d.createObjectStore(SONS, { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  const req = (q) => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  async function dbAll() { const d = await db(); return req(d.transaction(STO).objectStore(STO).getAll()); }
  async function dbPut(rec) { const d = await db(); return req(d.transaction(STO, 'readwrite').objectStore(STO).put(rec)); }
  async function dbDel(id) { const d = await db(); return req(d.transaction(STO, 'readwrite').objectStore(STO).delete(id)); }
  async function dbSons() { const d = await db(); return req(d.transaction(SONS).objectStore(SONS).getAll()); }
  async function dbPutSon(rec) { const d = await db(); return req(d.transaction(SONS, 'readwrite').objectStore(SONS).put(rec)); }
  async function dbDelSon(id) { const d = await db(); return req(d.transaction(SONS, 'readwrite').objectStore(SONS).delete(id)); }

  // ================= tampons =================
  // les tampons n'ont pas besoin d'un contexte audio ; en dessous de 22 050 Hz on suréchantillonne (Safari refuse les fréquences basses)
  function mkBuf(ch, sr) {
    let k = 1; while (sr * k < 22050) k++;
    if (k > 1) ch = ch.map((d) => { const o = new Float32Array(d.length * k); for (let i = 0; i < o.length; i++) { const x = i / k, j = x | 0, u = x - j; o[i] = d[j] + ((d[j + 1] || 0) - d[j]) * u; } return o; });
    const len = Math.max(1, ch[0].length), opt = { numberOfChannels: ch.length, length: len, sampleRate: sr * k };
    let b; try { b = new AudioBuffer(opt); } catch (e) { const C = window.OfflineAudioContext || window.webkitOfflineAudioContext; b = new C(1, 1, 44100).createBuffer(opt.numberOfChannels, len, opt.sampleRate); }
    ch.forEach((d, c) => { if (b.copyToChannel) b.copyToChannel(d, c); else b.getChannelData(c).set(d); });
    b._k = k; return b;
  }
  function revBuf(S) { if (S.rbuf) return S.rbuf; const b = S.buf, ch = []; for (let c = 0; c < b.numberOfChannels; c++) ch.push(b.getChannelData(c).slice().reverse()); S.rbuf = mkBuf(ch, b.sampleRate); return S.rbuf; }
  // [BOUCLES] tampon de boucle tout prêt, de a à b (en images) : une source Web Audio ne sait boucler qu'en avant et d'un coup sec.
  //   'pp' : PING-PONG, aller puis retour (sans répéter les extrémités), bouclé en entier ;
  //   'xf' : FONDU DE BOUCLE, la fin de la boucle se fond (puissance constante) dans son début sur xf × longueur (au plus la moitié) ;
  //          le premier passage garde l'attaque d'origine (début de boucle = F, fin = N).
  // Rend { ch, ls, le } (début et fin de boucle en images, dans le nouveau tampon). Fonction pure : testable sans audio.
  function boucle(chs, a, b, mode, xf) {
    const N = b - a;
    if (N < 8) return { ch: chs.map((d) => d.slice(a, Math.max(a + 1, b))), ls: 0, le: Math.max(1, N) };
    if (mode === 'pp') {
      const M = N + N - 2;
      return { ch: chs.map((d) => { const o = new Float32Array(M); o.set(d.subarray(a, b)); for (let j = 0; j < N - 2; j++) o[N + j] = d[b - 2 - j]; return o; }), ls: 0, le: M };
    }
    const F = Math.max(1, Math.min(Math.floor(N / 2) - 1, Math.round(N * clamp(+xf || 0, 0, 0.5))));
    return { ch: chs.map((d) => { const o = new Float32Array(N); o.set(d.subarray(a, b - F));
      for (let j = 0; j < F; j++) { const u = 0.5 * Math.PI * j / F; o[N - F + j] = d[b - F + j] * Math.cos(u) + d[a + j] * Math.sin(u); } return o; }), ls: F, le: N };
  }
  // tampons de boucle gardés par son (les 8 derniers), refaits seulement si la boucle change
  function loopBuf(S, RV, a, b, mode, xf) {
    const src = RV ? revBuf(S) : S.buf, key = [RV ? 1 : 0, a | 0, b | 0, mode, mode === 'xf' ? Math.round(xf * 1000) : 0].join('|');
    if (!S.lps) S.lps = new Map(); let L = S.lps.get(key); if (L) return L;
    const chs = []; for (let c = 0; c < src.numberOfChannels; c++) chs.push(src.getChannelData(c));
    const r = boucle(chs, a | 0, b | 0, mode, xf), sr = src.sampleRate, buf = mkBuf(r.ch, sr), k = buf._k || 1;
    L = { buf, ls: r.ls * k / buf.sampleRate, le: r.le * k / buf.sampleRate };
    if (S.lps.size >= 8) S.lps.delete(S.lps.keys().next().value); S.lps.set(key, L); AUDIT.boucles++; return L;
  }

  // ================= fichiers son =================
  function parseWav(ab) {
    const v = new DataView(ab); let p = 12, fmt = null, data = null, smpl = null, inst = null;
    while (p + 8 <= v.byteLength) {
      const id = str(v, p, 4), sz = v.getUint32(p + 4, true), b = p + 8;
      if (id === 'fmt ') fmt = { tag: v.getUint16(b, true), nc: v.getUint16(b + 2, true), sr: v.getUint32(b + 4, true), bits: v.getUint16(b + 14, true), sub: sz >= 26 ? v.getUint16(b + 24, true) : 0 };
      else if (id === 'data') data = { o: b, n: Math.min(sz, v.byteLength - b) };
      else if (id === 'smpl' && sz >= 36) smpl = { note: v.getUint32(b + 12, true), frac: v.getUint32(b + 16, true), n: v.getUint32(b + 28, true), s: sz >= 60 ? v.getUint32(b + 44, true) : 0, e: sz >= 60 ? v.getUint32(b + 48, true) : 0 };
      else if (id === 'inst' && sz >= 7) inst = { note: v.getUint8(b), fine: v.getInt8(b + 1), lo: v.getUint8(b + 3), hi: v.getUint8(b + 4) };
      if (sz > v.byteLength) break;
      p = b + sz + (sz & 1);
    }
    if (!fmt || !data) return null;
    const tag = fmt.tag === 0xFFFE ? fmt.sub : fmt.tag, nc = fmt.nc, bits = fmt.bits, bps = bits >> 3, fr = Math.floor(data.n / (bps * nc));
    if (!(tag === 1 || tag === 3) || !nc || !fr || ![8, 16, 24, 32, 64].includes(bits)) return null;
    const ch = []; for (let c = 0; c < nc; c++) ch.push(new Float32Array(fr));
    let o = data.o;
    for (let i = 0; i < fr; i++) for (let c = 0; c < nc; c++) {
      let x;
      if (tag === 3) x = bits === 64 ? v.getFloat64(o, true) : v.getFloat32(o, true);
      else if (bits === 8) x = (v.getUint8(o) - 128) / 128;
      else if (bits === 16) x = v.getInt16(o, true) / 32768;
      else if (bits === 24) x = (v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16)) / 8388608;
      else x = v.getInt32(o, true) / 2147483648;
      ch[c][i] = x; o += bps;
    }
    const root = smpl && smpl.note > 0 && smpl.note < 128 ? smpl.note : inst ? inst.note : null;
    return { ch, sr: fmt.sr, root, tune: inst ? inst.fine : smpl ? Math.round(smpl.frac / 4294967296 * 100) : 0, loop: smpl && smpl.n > 0 && smpl.e > smpl.s ? [smpl.s, smpl.e + 1] : null };
  }
  function ext80(v, o) {
    const e = v.getUint16(o) & 0x7FFF, s = v.getUint16(o) & 0x8000 ? -1 : 1, hi = v.getUint32(o + 2), lo = v.getUint32(o + 6);
    if (!e && !hi && !lo) return 0; return s * (hi * 4294967296 + lo) * Math.pow(2, e - 16383 - 63);
  }
  function parseAiff(ab) {
    const v = new DataView(ab), aifc = str(v, 8, 4) === 'AIFC'; let p = 12, comm = null, ssnd = null, inst = null; const marks = {};
    while (p + 8 <= v.byteLength) {
      const id = str(v, p, 4), sz = v.getUint32(p + 4), b = p + 8;
      if (id === 'COMM') comm = { nc: v.getInt16(b), fr: v.getUint32(b + 2), bits: v.getInt16(b + 6), sr: ext80(v, b + 8), comp: aifc && sz >= 22 ? str(v, b + 18, 4) : 'NONE' };
      else if (id === 'SSND') ssnd = { o: b + 8 + v.getUint32(b) };
      else if (id === 'MARK') { let q = b + 2; const n = v.getUint16(b); for (let k = 0; k < n && q + 7 <= b + sz; k++) { const L = v.getUint8(q + 6); marks[v.getInt16(q)] = v.getUint32(q + 2); q += 7 + L + ((L + 1) & 1); } }
      else if (id === 'INST' && sz >= 14) inst = { note: v.getInt8(b), det: v.getInt8(b + 1), mode: v.getInt16(b + 8), s: v.getInt16(b + 10), e: v.getInt16(b + 12) };
      if (sz > v.byteLength) break;
      p = b + sz + (sz & 1);
    }
    if (!comm || !ssnd) return null;
    const le = comm.comp === 'sowt', fl = /^fl(32|64)$/i.test(comm.comp), bits = fl ? (/64/.test(comm.comp) ? 64 : 32) : comm.bits, bps = Math.ceil(bits / 8), nc = comm.nc;
    if (!['NONE', 'sowt', 'twos', 'fl32', 'FL32', 'fl64', 'FL64', 'in24', 'in32'].includes(comm.comp) && comm.comp !== 'NONE') return null;
    const fr = Math.min(comm.fr, Math.floor((v.byteLength - ssnd.o) / (bps * nc))); if (!fr || !nc) return null;
    const ch = []; for (let c = 0; c < nc; c++) ch.push(new Float32Array(fr));
    let o = ssnd.o;
    for (let i = 0; i < fr; i++) for (let c = 0; c < nc; c++) {
      let x;
      if (fl) x = bits === 64 ? v.getFloat64(o, le) : v.getFloat32(o, le);
      else if (bps === 1) x = v.getInt8(o) / 128;
      else if (bps === 2) x = v.getInt16(o, le) / 32768;
      else if (bps === 3) x = le ? (v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16)) / 8388608 : ((v.getInt8(o) << 16) | (v.getUint8(o + 1) << 8) | v.getUint8(o + 2)) / 8388608;
      else x = v.getInt32(o, le) / 2147483648;
      ch[c][i] = x; o += bps;
    }
    const loop = inst && inst.mode > 0 && marks[inst.s] != null && marks[inst.e] > marks[inst.s] ? [marks[inst.s], marks[inst.e]] : null;
    return { ch, sr: Math.round(comm.sr) || 44100, root: inst && inst.note > 0 ? inst.note : null, tune: inst ? inst.det : 0, loop };
  }
  let DC = null;
  async function decode(ab) {
    const v = new DataView(ab), a = str(v, 0, 4), b = str(v, 8, 4);
    try {
      if (a === 'RIFF' && b === 'WAVE') { const r = parseWav(ab); if (r) return r; }
      if (a === 'FORM' && (b === 'AIFF' || b === 'AIFC')) { const r = parseAiff(ab); if (r) return r; }
    } catch (e) { /* on essaie le décodeur du navigateur */ }
    if (!DC) { const C = window.OfflineAudioContext || window.webkitOfflineAudioContext; DC = new C(1, 1, 48000); }
    const buf = await new Promise((res, rej) => { const q = DC.decodeAudioData(ab.slice(0), res, rej); if (q && q.then) q.then(res, rej); });
    const ch = []; for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c).slice());
    return { ch, sr: buf.sampleRate, root: null, tune: 0, loop: null };
  }

  // ================= noms de notes =================
  const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  function noteName(s) {
    const m = String(s).trim().match(/^([a-g])(#|♯|b|♭)?(-?\d+)$/i); if (m) return (parseInt(m[3], 10) + 1) * 12 + PC[m[1].toLowerCase()] + (m[2] ? (/[#♯]/.test(m[2]) ? 1 : -1) : 0);
    const n = parseInt(s, 10); return isNaN(n) ? null : n;
  }
  // note dans un nom de fichier : « Piano C4 », « Str_A#2 », « bass-48 » (do4 = 60)
  function noteInName(name) {
    const b = name.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '');
    let m = b.match(/(?:^|[^a-z])([a-g])(#|♯|b|♭|s)?(-?[0-8])(?![0-9])/i);
    if (m) return (parseInt(m[3], 10) + 1) * 12 + PC[m[1].toLowerCase()] + (m[2] ? (/[#♯s]/i.test(m[2]) ? 1 : -1) : 0);
    m = b.match(/(?:^|[^0-9])(\d{2,3})(?:[^0-9]|$)/); if (m && +m[1] >= 21 && +m[1] <= 108) return +m[1];
    return null;
  }
  const base = (n) => n.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '');

  // ================= ZIP =================
  async function unzip(ab) {
    const v = new DataView(ab), u8 = new Uint8Array(ab); let e = -1;
    for (let i = ab.byteLength - 22; i >= Math.max(0, ab.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('ZIP illisible');
    const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = [], td = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const meth = v.getUint16(p + 10, true), csz = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      if (name.endsWith('/') || /(^|\/)__MACOSX\//.test(name) || /(^|\/)\._/.test(name)) continue;
      const d = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
      out.push({ name, get: async () => {
        const raw = u8.subarray(d, d + csz);
        if (meth === 0) return raw.slice().buffer;
        if (meth !== 8) throw new Error('compression ZIP ' + meth + ' non lue');
        if (typeof DecompressionStream === 'undefined') throw new Error('ce navigateur ne décompresse pas les ZIP');
        return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      } });
    }
    return out;
  }

  // ================= SFZ =================
  function parseSfz(text) {
    text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const parts = text.split(/(<[a-z_]+>)/i), L = { control: {}, global: {}, master: {}, group: {} }, regions = []; let cur = null;
    for (const t of parts) {
      const h = t.match(/^<([a-z_]+)>$/i);
      if (h) {
        const k = h[1].toLowerCase();
        if (k === 'region') { cur = {}; regions.push({ o: cur, c: Object.assign({}, L.control), g: Object.assign({}, L.global, L.master, L.group) }); }
        else if (L[k]) { if (k === 'group') L.group = {}; if (k === 'master') { L.master = {}; L.group = {}; } cur = L[k]; }
        else cur = null;
        continue;
      }
      if (!cur) continue;
      const re = /([a-z0-9_]+)=([\s\S]*?)(?=\s+[a-z0-9_]+=|\s*$)/gi; let m; const s = t.trim();
      while ((m = re.exec(s))) cur[m[1].toLowerCase()] = m[2].trim();
    }
    return regions.map((r) => ({ c: r.c, o: Object.assign({}, r.g, r.o) }));
  }

  // ================= SoundFont 2 =================
  function parseSf2(ab) {
    const v = new DataView(ab);
    if (str(v, 0, 4) !== 'RIFF' || str(v, 8, 4) !== 'sfbk') throw new Error('SoundFont illisible');
    const C = {}; let p = 12;
    while (p + 8 <= v.byteLength) {
      const id = str(v, p, 4), sz = v.getUint32(p + 4, true);
      if (id === 'LIST') { let q = p + 12; const end = Math.min(v.byteLength, p + 8 + sz); while (q + 8 <= end) { const cid = str(v, q, 4), cs = v.getUint32(q + 4, true); C[cid] = { o: q + 8, n: cs }; q += 8 + cs + (cs & 1); } }
      p += 8 + sz + (sz & 1);
    }
    const rec = (id, size, f) => { const c = C[id], o = []; if (!c) return o; for (let q = c.o; q + size <= c.o + c.n; q += size) o.push(f(q)); return o; };
    const nm = (o) => { let s = ''; for (let i = 0; i < 20; i++) { const b = v.getUint8(o + i); if (!b) break; s += String.fromCharCode(b); } return s.trim(); };
    const gen = (o) => ({ op: v.getUint16(o, true), a: v.getInt16(o + 2, true), u: v.getUint16(o + 2, true), lo: v.getUint8(o + 2), hi: v.getUint8(o + 3) });
    const phdr = rec('phdr', 38, (o) => ({ n: nm(o), pre: v.getUint16(o + 20, true), bank: v.getUint16(o + 22, true), bag: v.getUint16(o + 24, true) }));
    const pbag = rec('pbag', 4, (o) => v.getUint16(o, true)), pgen = rec('pgen', 4, gen);
    const inst = rec('inst', 22, (o) => ({ n: nm(o), bag: v.getUint16(o + 20, true) })), ibag = rec('ibag', 4, (o) => v.getUint16(o, true)), igen = rec('igen', 4, gen);
    const shdr = rec('shdr', 46, (o) => ({ n: nm(o), s: v.getUint32(o + 20, true), e: v.getUint32(o + 24, true), ls: v.getUint32(o + 28, true), le: v.getUint32(o + 32, true), sr: v.getUint32(o + 36, true), key: v.getUint8(o + 40), corr: v.getInt8(o + 41), type: v.getUint16(o + 44, true) }));
    const sm = C.smpl;
    const zones = (bags, gens, a, b) => { const z = []; for (let k = a; k < b && k + 1 < bags.length + 1; k++) { const m = {}; for (let g = bags[k]; g < (bags[k + 1] == null ? gens.length : bags[k + 1]); g++) if (gens[g]) m[gens[g].op] = gens[g]; z.push(m); } return z; };
    const presets = phdr.slice(0, -1).map((h, k) => ({ k, n: h.n || 'PRESET ' + (k + 1), bank: h.bank, pre: h.pre })).sort((a, b) => a.bank - b.bank || a.pre - b.pre);
    function build(k) {
      const P = phdr[k], pz = zones(pbag, pgen, P.bag, phdr[k + 1].bag), pg = pz.length && pz[0][41] == null ? pz.shift() : {};
      const samples = [], smap = new Map(), out = [];
      const val = (G, PG, op) => (G[op] ? G[op].a : 0) + (PG[op] ? PG[op].a : 0);
      for (const z of pz) {
        if (!z[41]) continue; const ii = z[41].u, I = inst[ii]; if (!I || !inst[ii + 1]) continue;
        const iz = zones(ibag, igen, I.bag, inst[ii + 1].bag), ig = iz.length && iz[0][53] == null ? iz.shift() : {};
        const PG = Object.assign({}, pg, z);
        for (const q of iz) {
          if (!q[53]) continue; const G = Object.assign({}, ig, q), sh = shdr[G[53].u]; if (!sh || sh.e <= sh.s || !sm) continue;
          const kr = [Math.max(G[43] ? G[43].lo : 0, PG[43] ? PG[43].lo : 0), Math.min(G[43] ? G[43].hi : 127, PG[43] ? PG[43].hi : 127)];
          const vr = [Math.max(G[44] ? G[44].lo : 0, PG[44] ? PG[44].lo : 0), Math.min(G[44] ? G[44].hi : 127, PG[44] ? PG[44].hi : 127)];
          if (kr[0] > kr[1] || vr[0] > vr[1]) continue;
          let si = smap.get(G[53].u);
          if (si == null) {
            const n = sh.e - sh.s, d = new Float32Array(n), o = sm.o + sh.s * 2;
            for (let i = 0; i < n && o + i * 2 + 1 < v.byteLength; i++) d[i] = v.getInt16(o + i * 2, true) / 32768;
            si = samples.length; samples.push({ n: sh.n, ch: [d], sr: sh.sr || 44100 }); smap.set(G[53].u, si);
          }
          const off = (op, co) => (G[op] ? G[op].a : 0) + 32768 * (G[co] ? G[co].a : 0);
          const s0 = Math.max(0, off(0, 4)), e0 = sh.e - sh.s + off(1, 12), ls = sh.ls - sh.s + off(2, 45), le = sh.le - sh.s + off(3, 50);
          const mode = G[54] ? G[54].u & 3 : 0, root = G[58] && G[58].a >= 0 && G[58].a < 128 ? G[58].a : sh.key < 128 ? sh.key : 60;
          out.push({ n: sh.n, smp: si, root, lo: kr[0], hi: kr[1], vlo: vr[0], vhi: vr[1], tune: val(G, PG, 51) * 100 + val(G, PG, 52) + sh.corr,
            loop: (mode === 1 || mode === 3) && le > ls ? [ls, le] : null, s0, e0: Math.max(s0 + 16, e0), gain: Math.pow(10, -Math.max(0, val(G, PG, 48)) / 200), pan: clamp(val(G, PG, 17) / 500, -1, 1) });
        }
      }
      return { name: P.n, kind: 'instrument', samples, zones: out };
    }
    return { presets, build };
  }

  // ================= construire une banque =================
  function zoneOf(r, i, n) { return { n: n || base(r.name || 'son ' + (i + 1)), smp: i, root: r.root != null ? r.root : 60, lo: 0, hi: 127, vlo: 0, vhi: 127, tune: r.tune || 0, loop: r.loop || null, s0: 0, e0: r.ch[0].length, gain: 1, pan: 0 }; }
  // plusieurs fichiers : un instrument si les noms portent des notes, sinon un kit
  function fromFiles(list, name) {
    const samples = list.map((r) => ({ n: base(r.name), ch: r.ch, sr: r.sr })), zones = list.map((r, i) => zoneOf(r, i));
    const notes = list.map((r) => (r.root != null ? r.root : noteInName(r.name)));
    const inst = list.length > 1 && notes.filter((x) => x != null).length >= list.length * 0.66 && new Set(notes.filter((x) => x != null)).size > 1;
    if (inst) {
      const zs = zones.map((z, i) => Object.assign(z, { root: notes[i] != null ? notes[i] : 60 })).sort((a, b) => a.root - b.root);
      zs.forEach((z, k) => { z.lo = k ? Math.floor((zs[k - 1].root + z.root) / 2) + 1 : 0; z.hi = k < zs.length - 1 ? Math.floor((z.root + zs[k + 1].root) / 2) : 127; });
      return { name, kind: 'instrument', samples, zones: zs };
    }
    return { name, kind: 'kit', samples, zones };
  }
  async function fromSfz(text, sfzPath, files) {
    const R = parseSfz(text), dir = sfzPath.includes('/') ? sfzPath.slice(0, sfzPath.lastIndexOf('/') + 1) : '';
    const find = (rel) => {
      const p = (dir + rel.replace(/\\/g, '/')).split('/').reduce((a, x) => { if (x === '..') a.pop(); else if (x && x !== '.') a.push(x); return a; }, []).join('/').toLowerCase();
      return files.find((f) => f.name.toLowerCase() === p) || files.find((f) => f.name.toLowerCase().endsWith('/' + base(rel).toLowerCase() + rel.slice(rel.lastIndexOf('.')).toLowerCase())) || files.find((f) => base(f.name).toLowerCase() === base(rel).toLowerCase());
    };
    const samples = [], smap = new Map(), zones = [];
    for (const r of R) {
      const o = r.o; if (!o.sample || o.trigger === 'release') continue;
      const rel = (r.c.default_path || '') + o.sample, f = find(rel); if (!f) continue;
      let si = smap.get(f.name), d = si != null ? samples[si] : null;
      if (si == null) { const a = await decode(await f.get()); si = samples.length; d = { n: base(f.name), ch: a.ch, sr: a.sr, a }; samples.push(d); smap.set(f.name, si); }
      const key = o.key != null ? noteName(o.key) : null, lo = o.lokey != null ? noteName(o.lokey) : key != null ? key : 0, hi = o.hikey != null ? noteName(o.hikey) : key != null ? key : 127;
      const root = o.pitch_keycenter != null ? noteName(o.pitch_keycenter) : key != null ? key : d.a.root != null ? d.a.root : 60, len = d.ch[0].length;
      const lm = o.loop_mode || (d.a.loop ? 'loop_continuous' : 'no_loop'), ls = o.loop_start != null ? +o.loop_start : d.a.loop ? d.a.loop[0] : 0, le = o.loop_end != null ? +o.loop_end + 1 : d.a.loop ? d.a.loop[1] : len;
      zones.push({ n: base(o.sample), smp: si, root: root == null ? 60 : root, lo, hi, vlo: o.lovel != null ? +o.lovel : 0, vhi: o.hivel != null ? +o.hivel : 127,
        tune: (+o.tune || 0) + 100 * (+o.transpose || 0), loop: /loop_(continuous|sustain)/.test(lm) && le > ls ? [ls, le] : null,
        s0: +o.offset || 0, e0: o.end != null ? Math.min(len, +o.end + 1) : len, gain: Math.pow(10, (+o.volume || 0) / 20), pan: clamp((+o.pan || 0) / 100, -1, 1) });
    }
    samples.forEach((s) => delete s.a);
    if (!zones.length) throw new Error('SFZ : aucun fichier son trouvé (importez le dossier ou le ZIP entier)');
    return { name: base(sfzPath), kind: 'instrument', samples, zones };
  }

  // ================= banques : mémoire + stockage =================
  // sons : numéro → { ch, sr } (magasin « sons ») ; partage : numéro → objet son déjà créé (le même pour toutes les banques)
  function live(rec, sons, partage) {
    const son = (s) => {
      if (!s.sid) return { n: s.n, buf: mkBuf(s.ch, s.sr) };
      if (partage && partage.has(s.sid)) return partage.get(s.sid);
      const r = sons && sons.get(s.sid), S = r ? { n: s.n, sid: s.sid, saved: true, buf: mkBuf(r.ch, r.sr) } : { n: s.n, sid: s.sid, saved: true, manque: 1, buf: mkBuf([new Float32Array(16)], 44100) };
      if (partage) partage.set(s.sid, S); return S;
    };
    const B = { id: rec.id, name: rec.name, kind: rec.kind, pads: rec.pads | 0, trig: rec.trig | 0, mono: rec.mono | 0, zones: rec.zones, samples: rec.samples.map(son), size: 0, date: rec.date };
    B.size = B.samples.reduce((a, S) => a + S.buf.length * S.buf.numberOfChannels * 4, 0);
    // positions en images du tampon (suréchantillonné si besoin)
    B.samples.forEach((s, i) => { const k = s.buf._k || 1; if (k > 1) for (const z of B.zones) if (z.smp === i) { z.s0 *= k; z.e0 *= k; if (z.loop) z.loop = [z.loop[0] * k, z.loop[1] * k]; } });
    return B;
  }
  async function add(bank) {
    const rec = { id: uid(), name: bank.name || 'BANQUE', kind: bank.kind, pads: bank.pads | 0, date: Date.now(), zones: bank.zones, samples: bank.samples.map((s) => ({ n: s.n, ch: s.ch, sr: s.sr })) };
    const B = live(Object.assign({}, rec, { zones: rec.zones.map((z) => Object.assign({}, z, { loop: z.loop ? z.loop.slice() : null })) }));
    BANKS.set(B.id, B); changed();
    try { await dbPut(rec); } catch (e) { B.temp = true; }
    return B;
  }
  function load() {
    if (loading) return loading;
    loading = Promise.all([dbAll(), dbSons().catch(() => [])]).then(([all, sl]) => {
      const sons = new Map((sl || []).map((r) => [r.id, r])), partage = new Map(), vus = new Set();
      for (const r of all || []) { for (const x of r.samples || []) if (x.sid) vus.add(x.sid); if (!BANKS.has(r.id)) { try { BANKS.set(r.id, live(r, sons, partage)); } catch (e) { console.warn('banque illisible', r.name, e); } } }
      // sons que plus aucune banque n'utilise : retirés du stockage
      for (const id of sons.keys()) if (!vus.has(id)) dbDelSon(id).catch(() => {});
      changed();
    }).catch(() => { /* pas de stockage : banques de la séance seulement */ });
    return loading;
  }
  async function remove(id) { BANKS.delete(id); changed(); try { await dbDel(id); } catch (e) { /* rien */ } }
  async function rename(id, name) { const B = BANKS.get(id); if (!B) return; B.name = name; changed(); try { const all = await dbAll(); const r = all.find((x) => x.id === id); if (r) { r.name = name; await dbPut(r); } } catch (e) { /* rien */ } }

  // ================= import =================
  // files : objets File (ou { name, get() → ArrayBuffer }) ; renvoie les banques créées. SF2 : onPreset(list) → index du preset (ou tableau d'index)
  const AUD = /\.(wav|wave|aif|aiff|aifc|mp3|ogg|oga|opus|flac|m4a|mp4|aac|caf|webm)$/i;
  async function importFiles(input, opt = {}) {
    let files = [...input].map((f) => (f.get ? f : { name: f.webkitRelativePath || f.name, get: () => f.arrayBuffer() }));
    const out = [], say = opt.progress || (() => {});
    // ZIP : on les ouvre et on garde leurs fichiers
    for (const z of files.filter((f) => /\.zip$/i.test(f.name))) { say('ZIP · ' + base(z.name)); const inner = await unzip(await z.get()); files = files.filter((f) => f !== z).concat(inner); }
    for (const f of files.filter((x) => /\.sf2$/i.test(x.name))) {
      say('SOUNDFONT · ' + base(f.name)); const sf = parseSf2(await f.get());
      let pick = opt.onPreset ? await opt.onPreset(sf.presets, base(f.name)) : 0; if (pick == null) continue; if (!Array.isArray(pick)) pick = [pick];
      for (const k of pick) { const P = sf.presets.find((x) => x.k === k) || sf.presets[0]; if (!P) continue; const b = sf.build(P.k); if (b.zones.length) out.push(await add(Object.assign(b, { name: P.n }))); }
    }
    const sfz = files.filter((x) => /\.sfz$/i.test(x.name));
    for (const f of sfz) { say('SFZ · ' + base(f.name)); out.push(await add(await fromSfz(new TextDecoder().decode(await f.get()), f.name, files))); }
    if (!sfz.length) {
      const aud = files.filter((x) => AUD.test(x.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (aud.length) {
        const list = [];
        for (const f of aud) { say('LECTURE · ' + base(f.name) + ' (' + (list.length + 1) + ' / ' + aud.length + ')'); try { list.push(Object.assign(await decode(await f.get()), { name: f.name })); } catch (e) { console.warn('illisible', f.name, e); } }
        if (list.length) { const dir = aud[0].name.includes('/') ? aud[0].name.split('/').slice(-2, -1)[0] : ''; out.push(await add(fromFiles(list, opt.name || (list.length === 1 ? base(list[0].name) : dir || base(list[0].name) + ' +' + (list.length - 1))))); }
      }
    }
    if (!out.length) throw new Error('aucun son lisible dans ' + (files.length === 1 ? files[0].name : files.length + ' fichiers'));
    return out;
  }
  // kit → pistes 1–4 : on cherche dans les noms grosse caisse, tom, caisse claire, charleston
  const KITRX = [/kick|bd|bass ?drum|grosse|kik/i, /tom|perc|conga|bongo|low|rim/i, /snare|sd|clap|caisse|rim|snr/i, /hat|hh|cym|ride|shak|tamb|crash/i];
  function kitOrder(B) { const used = new Set(), r = []; for (let t = 0; t < 4; t++) { let k = B.zones.findIndex((z, j) => !used.has(j) && KITRX[t].test(z.n)); if (k < 0) k = B.zones.findIndex((z, j) => !used.has(j)); if (k < 0) k = t % B.zones.length; used.add(k); r.push(k); } return r; }

  // ================= lecture =================
  const VO = new WeakMap(), PB = new Float32Array(8), SUS = [0, 0, 0, 0, 0, 0, 0, 0];
  // [DÉCLENCHEMENT] banque de pads jouée au clavier (map 1) : 0 NOTE (le pad de la note), 1 VÉLOCITÉ (la force choisit le pad),
  // 2 HASARD, 3 SUIVANT (les pads pleins, dans l'ordre ; le compteur repart au changement de banque). Le pad sort à sa hauteur.
  const TRIG = ['NOTE', 'VÉLOCITÉ', 'HASARD', 'SUIVANT'], NX = [];
  function pickPad(i, B, vel) {
    const full = []; B.zones.forEach((z, k) => { if (z.smp >= 0 || z.mo) full.push(k); }); if (!full.length) return -1;
    const m = B.trig | 0, n = full.length;
    if (m === 1) return full[Math.min(n - 1, Math.floor(clamp(vel, 0, 1) * n))];
    if (m === 2) return full[Math.floor(Math.random() * n) % n];
    let c = NX[i]; if (!c || c.id !== B.id) c = NX[i] = { id: B.id, k: 0 };
    const k = full[c.k % n]; c.k = (c.k + 1) % n; return k;
  }
  function vl(c, i) { let a = VO.get(c); if (!a) { a = Array.from({ length: 8 }, () => []); VO.set(c, a); } return a[i]; }
  function zonesFor(B, p, note, vel, drum) {
    if (!B || !B.zones.length) return [];
    if (!drum && (p.map | 0) === 1) {
      const v = Math.round(vel * 127); let z = B.zones.filter((x) => note >= x.lo && note <= x.hi && v >= x.vlo && v <= x.vhi);
      if (!z.length) z = B.zones.filter((x) => note >= x.lo && note <= x.hi);
      if (!z.length) { let best = null, bd = 1e9; for (const x of B.zones) { const d = Math.abs(x.root - note); if (d < bd) { bd = d; best = x; } } z = best ? [best] : []; }
      return z;
    }
    return [B.zones[((p.smp | 0) % B.zones.length + B.zones.length) % B.zones.length]];
  }
  // bornes jouées d'une zone, en images du tampon (à l'envers : en images du tampon retourné) : le même calcul pour jouer et pour
  // préparer les tampons de boucle à l'avance
  function bornes(z, Z, len, p, RV) {
    let z0 = clamp(z.s0 || 0, 0, len - 1), z1 = clamp(z.e0 || len, z0 + 1, len);
    if (Z) { const w = z1 - z0; z1 = z0 + w * clamp(Z.b == null ? 1 : Z.b, 0, 1); z0 = z0 + w * clamp(Z.a || 0, 0, 1); if (z1 - z0 < 16) z1 = Math.min(len, z0 + 16); }
    const span = z1 - z0;
    let a = z0 + span * clamp(p.start || 0, 0, 1), b = z0 + span * clamp(p.end == null ? 1 : p.end, 0, 1); if (b - a < 16) b = Math.min(len, a + 16);
    if (Z && Z.thru) b = len;   // PLAY THRU : la tranche continue jusqu'à la fin du son d'origine
    if (RV) { const ra = len - b; b = len - a; a = ra; }
    return [a, b];
  }
  // [ALLÈGEMENT] tampons à l'envers et de boucle préparés après l'enregistrement d'une banque, hors du chemin des notes :
  // la première note d'un pad en PING-PONG, FONDU ou À L'ENVERS ne fabrique plus rien
  function preparer(B) {
    setTimeout(() => {
      for (const z of B.zones) {
        const S = z.smp >= 0 ? B.samples[z.smp] : null; if (!S || !S.buf) continue;
        const RV = !!z.rev, buf = RV ? revBuf(S) : S.buf, md = z.md != null ? z.md | 0 : (z.lp ? 2 : 1);
        if (md === 2 && (z.pp || z.xf > 0)) { const ab = bornes(z, z, buf.length, { start: 0, end: 1 }, RV); loopBuf(S, RV, Math.round(ab[0]), Math.round(ab[1]), z.pp ? 'pp' : 'xf', z.xf); }
      }
    }, 0);
  }
  // [ALLÈGEMENT] relevés : voix (en cours, pic, plafond), voix volées, notes en retard ou ignorées, sons écrits, durée du dernier
  // enregistrement, tampons de boucle fabriqués (lus par RÉGLAGES › AUDIO)
  const AUDIT = { voix: 0, pic: 0, cap: 0, volees: 0, retard: 0, ignorees: 0, sons: 0, sauve: 0, boucles: 0 };
  let ctxVif = null;   // contexte audio de l'écoute (pour compter les voix en cours)
  const RETARD_MAX = 0.06;   // une note du séquenceur arrivée plus de 60 ms en retard (fil principal bloqué) n'est pas jouée : pas de rafale
  const capVoix = () => (typeof TB !== 'undefined' && TB.eco && TB.eco.on ? 12 : 32);   // plafond de voix, toutes pistes confondues
  function envAt(V, t) { const e = V.e; if (t <= V.t) return 0; if (t < V.t + e.atk) return e.peak * (t - V.t) / e.atk; return e.peak * e.sus + (e.peak - e.peak * e.sus) * Math.exp(-(t - V.t - e.atk) / e.dk); }
  function release(V, t, r) {
    if (V.rel) return; V.rel = 1; const g = V.g.gain;
    try { if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(envAt(V, t), t); } } catch (e) { /* rien */ }
    g.setTargetAtTime(0, t, Math.max(0.002, r) / 4);
    for (const s of V.src) { try { s.stop(t + r * 1.6 + 0.03); } catch (e) { /* déjà arrêtée */ } }
  }
  // [PAD MIDI] un pad en SORTIE MIDI ne sonne pas : il envoie NOTE ON / OFF (canal, note, sortie du pad) par SMP.sortie,
  // posé par l'interface (ui-sampler.js). Rien n'est envoyé pendant un rendu hors temps réel (export WAV).
  const MV = Array.from({ length: 8 }, () => []);   // notes MIDI tenues, par piste
  function midiMsg(on, x, vel, t, ctx) { if (typeof SMP.sortie === 'function') { try { SMP.sortie({ on, ch: x.ch, n: x.n, v: on ? Math.max(1, Math.round(clamp(vel, 0, 1) * 127)) : 0, dev: x.dev, t }, ctx); } catch (e) { /* rien */ } } }
  function midiPad(i, Z, note, vel, t, A, EM) {
    const c = A.ctx; if (typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext) return null;
    const x = { note, ch: clamp((Z.mch || 1) - 1, 0, 15), n: clamp(Z.mnote == null ? Z.root | 0 : Z.mnote | 0, 0, 127), dev: Z.mdev || '' };
    midiMsg(true, x, vel, t, c);
    if (EM === 0) midiMsg(false, x, 0, t + 0.1, c); else MV[i].push(x);   // ONE-SHOT : note courte ; TENU et BOUCLE : jusqu'au relâchement
    return null;
  }
  function midiOff(i, note, t, c) { const L = MV[i]; for (let k = L.length - 1; k >= 0; k--) if (note == null || L[k].note === note) { midiMsg(false, L[k], 0, t, c); L.splice(k, 1); } }
  function play(i, note, vel, t, drum, A) {
    const c = A.ctx, G = A.G; if (!c || !G) return null;
    const kv = A.S.kit.v[i], p = kv.p, B = BANKS.get(p.bank); let zs = zonesFor(B, p, note, vel, drum), nat = false;
    if (B && B.pads && !drum && (p.map | 0) === 1 && (B.trig | 0) > 0) { const k = pickPad(i, B, vel); if (k >= 0) { zs = [B.zones[k]]; nat = true; } }
    if (!zs.length) return null;
    // [PADS] banque de pads : chaque pad a ses réglages (début / fin, à l'envers, boucle, attaque, release, filtre, groupe de coupure)
    const Z = B.pads ? zs[0] : null;
    if (Z && Z.mo) return midiPad(i, Z, note, vel, t, A, Z.md != null ? Z.md | 0 : (Z.lp ? 2 : 1));
    if (Z && !(Z.smp >= 0)) return null;
    const L = vl(c, i), poly = B.pads && B.mono ? 1 : Math.max(1, p.poly | 0);   // MONO de la banque : une voix à la fois
    if (Z && Z.grp > 0) for (const o of L.slice()) if (o.grp === Z.grp) release(o, t, 0.008);
    while (L.length >= poly) { const o = L.shift(); release(o, t, 0.006); }
    // [ALLÈGEMENT] plafond de voix sur toutes les pistes (12 en ÉCO, 32 sinon) : la voix la plus ancienne cède sa place
    if (!(typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext)) {
      const all = VO.get(c), cap = capVoix(); let tot = 0; for (const x of all) tot += x.length; AUDIT.cap = cap; ctxVif = c;
      while (tot >= cap) { let oi = -1, ot = Infinity; all.forEach((x, k) => { if (x.length && x[0].t < ot) { ot = x[0].t; oi = k; } }); if (oi < 0) break; release(all[oi].shift(), t, 0.006); AUDIT.volees++; tot--; }
      AUDIT.voix = tot + 1; if (AUDIT.voix > AUDIT.pic) AUDIT.pic = AUDIT.voix;
    }
    const peak = (1 - p.vel + p.vel * clamp(vel, 0, 1.5)) * (p.gain == null ? 1 : p.gain), atk = Math.max(0.001, Z ? Z.atk || 0.001 : p.atk || 0.001);
    // mode de lecture : par pad (md : 0 ONE-SHOT, 1 TENU, 2 BOUCLE) ; par défaut TENU (pas de boucle qui part toute seule) ; sans md, on garde l'ancien réglage lp
    const EM = Z ? (Z.md != null ? Z.md | 0 : (Z.lp ? 2 : 1)) : (p.mode | 0);
    // DECAY du pad (Z.dk, en secondes) : le son s'éteint tout seul après l'attaque, quelle que soit la durée de la note
    const DK = Z && Z.dk > 0 ? Math.max(0.01, +Z.dk) : 0;
    const V = { note, t, src: [], nodes: [], rel: 0, rl: EM !== 0, grp: Z ? Z.grp | 0 : 0, lp: Z ? Z.lp | 0 : 0, relT: Z ? Z.rel : null, e: { peak, atk, sus: DK ? 0 : clamp(p.sus == null ? 1 : p.sus, 0, 1), dk: DK ? DK / 3 : Math.max(0.005, p.dec || 1) / 3 } };
    const g = c.createGain(); V.g = g; let out = g;
    if (Z && Z.cut < 0.99) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 40 * Math.pow(500, clamp(Z.cut, 0, 1)); f.Q.value = 0.9; g.connect(f); out = f; V.nodes.push(f); }
    else if ((p.ftype | 0) > 0 || (p.cut || 20000) < 19000) { const f = c.createBiquadFilter(); f.type = ['lowpass', 'highpass', 'bandpass'][p.ftype | 0] || 'lowpass'; f.frequency.value = clamp(p.cut || 20000, 20, c.sampleRate * 0.45); f.Q.value = 0.7 + (p.res || 0) * 18; g.connect(f); out = f; V.nodes.push(f); }
    out.connect(G.V[i].inp);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk); g.gain.setTargetAtTime(peak * V.e.sus, t + atk, V.e.dk);   // (DECAY : sus 0)
    const loopOK = !drum && (Z ? EM === 2 : (p.mode | 0) === 2), RV = Z ? !!Z.rev : !!p.rev;
    let left = 0;
    for (const z of zs) {
      const S = B.samples[z.smp]; if (!S || !S.buf) continue;
      const buf = RV ? revBuf(S) : S.buf, len = buf.length, sr = buf.sampleRate;
      const ab = bornes(z, Z, len, p, RV), a = ab[0], b = ab[1];
      // boucle du pad en PING-PONG ou avec FONDU : tampon de boucle tout prêt (il faut le choisir avant de créer la source)
      const LB = loopOK && Z && (Z.pp || Z.xf > 0) ? loopBuf(S, RV, Math.round(a), Math.round(b), Z.pp ? 'pp' : 'xf', Z.xf) : null;
      const src = c.createBufferSource(); src.buffer = LB ? LB.buf : buf;
      const semis = (drum ? note : nat ? 0 : note - z.root) + (p.tune || 0) + (z.tune || 0) / 100;
      src._r = Math.pow(2, semis / 12); src.playbackRate.value = src._r * Math.pow(2, PB[i] / 12);
      const zg = c.createGain(); zg.gain.value = z.gain == null ? 1 : z.gain; src.connect(zg);
      const pan = clamp((z.pan || 0) + (p.pan || 0), -1, 1);
      if (pan && c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = pan; zg.connect(pn); pn.connect(g); V.nodes.push(pn); } else zg.connect(g);
      if (LB) { src.loop = true; src.loopStart = LB.ls; src.loopEnd = LB.le; src.start(t, 0); }
      else if (loopOK) { src.loop = true; const lp = !RV && !Z && z.loop && z.loop[1] > z.loop[0] ? z.loop : [a, b]; src.loopStart = lp[0] / sr; src.loopEnd = lp[1] / sr; src.start(t, a / sr); }
      else src.start(t, a / sr, (b - a) / sr);
      if (DK) { try { src.stop(t + atk + DK * 1.6 + 0.02); } catch (e) { /* rien */ } }
      left++; src.onended = () => { if (--left > 0) return; const k = L.indexOf(V); if (k >= 0) L.splice(k, 1); for (const n of [g, ...V.nodes, ...V.src]) { try { n.disconnect(); } catch (e) { /* rien */ } } };
      V.src.push(src); V.nodes.push(zg);
    }
    if (!V.src.length) { try { g.disconnect(); } catch (e) { /* rien */ } return null; }
    L.push(V); return V;
  }
  function allOff(A, i) { const c = A && A.ctx; if (!c) return; const a = VO.get(c); if (!a) return; a.forEach((L, k) => { if (i != null && k !== i) return; for (const V of L.slice()) release(V, c.currentTime, 0.02); }); }
  const player = {
    init(A) { load(); },
    hit(i, t, vel, nt, A) { play(i, nt || 0, vel, t, true, A); },
    msg(i, m, A) {
      const c = A.ctx; if (!c) return; const t = m.t == null ? c.currentTime : Math.max(m.t, c.currentTime), kv = A.S.kit.v[i];
      // [ALLÈGEMENT] note du séquenceur arrivée en retard : jouée tout de suite (moins de 60 ms), sinon ignorée (pas de rafale)
      if (m.y === 'on' && m.t != null && m.t < c.currentTime - 0.002) { if (c.currentTime - m.t > RETARD_MAX) { AUDIT.ignorees++; return; } AUDIT.retard++; }
      switch (m.y) {
        case 'on': play(i, m.n, m.v == null ? 1 : m.v, t, false, A); break;
        case 'off': if (MV[i].length) midiOff(i, m.n, t, c); if (SUS[i]) { for (const V of vl(c, i)) if (V.note === m.n) V.held = 1; break; } for (const V of vl(c, i)) if (V.note === m.n && !V.rel && V.t <= t + 1e-4 && V.rl) release(V, t, Math.max(0.005, V.relT != null ? V.relT : kv.p.rel || 0.08)); break;
        case 'all': allOff(A, i); if (MV[i].length) midiOff(i, null, t, c); break;
        case 'pb': PB[i] = m.v || 0; for (const V of vl(c, i)) for (const s of V.src) s.playbackRate.setTargetAtTime(s._r * Math.pow(2, PB[i] / 12), c.currentTime, 0.01); break;
        case 'sus': SUS[i] = m.v ? 1 : 0; if (!SUS[i]) for (const V of vl(c, i)) if (V.held) release(V, c.currentTime, Math.max(0.005, kv.p.rel || 0.08)); break;
      }
    },
    allOff,
    // portrait du son : l'échantillon de la zone jouée (de DÉBUT à FIN), ramené à la fréquence demandée
    preview(i, o, A) {
      const kv = A.S.kit.v[i], p = kv.p, B = BANKS.get(p.bank), z = zonesFor(B, p, kv.root || 60, 0.85, i < 4)[0];
      if (!z) return { d: new Float32Array(Math.ceil(o.sec * o.sr)), sr: o.sr };
      const buf = B.samples[z.smp].buf, src = buf.getChannelData(0), sr = buf.sampleRate, z0 = z.s0 || 0, z1 = Math.min(buf.length, z.e0 || buf.length), span = z1 - z0;
      let a = z0 + span * clamp(p.start || 0, 0, 1), b = z0 + span * clamp(p.end == null ? 1 : p.end, 0, 1); if (b <= a) b = a + 1;
      const n = Math.min(Math.ceil(o.sec * o.sr), Math.ceil((b - a) / sr * o.sr)), d = new Float32Array(Math.ceil(o.sec * o.sr)), st = sr / o.sr;
      for (let k = 0; k < n; k++) { const x = p.rev ? b - k * st : a + k * st; d[k] = src[x | 0] || 0; }
      return { d, sr: o.sr };
    }
  };
  load();
  // ================= [PADS] façon Koala : banques « kit » de 16 pads (notes 36 à 51), réglages par pad =================
  const PADN = 36;
  const padZone = (k) => ({ n: 'PAD ' + (k + 1), md: 1, smp: -1, root: PADN + k, lo: PADN + k, hi: PADN + k, vlo: 0, vhi: 127, tune: 0, loop: null, s0: 0, e0: 0, gain: 1, pan: 0, a: 0, b: 1, rev: 0, lp: 0, atk: 0.001, rel: 0.05, cut: 1, grp: 0, pp: 0, xf: 0, thru: 0, dk: 0, mo: 0 });
  async function padsNew(name) { return add({ name, kind: 'kit', pads: 1, samples: [], zones: Array.from({ length: 16 }, (_, k) => padZone(k)) }); }
  // enregistre la banque (les échantillons qui ne servent plus sont retirés)
  async function padsSave(B) {
    const t0 = performance.now();
    const used = [...new Set(B.zones.map((z) => z.smp).filter((x) => x >= 0))], map = new Map(used.map((x, j) => [x, j]));
    B.samples = used.map((x) => B.samples[x]); B.zones.forEach((z) => { if (z.smp >= 0) z.smp = map.get(z.smp); });
    B.size = B.samples.reduce((a, S) => a + S.buf.length * S.buf.numberOfChannels * 4, 0); changed();
    // l'audio d'un son ne s'écrit qu'une fois (son neuf, ou banque de la version 1)
    for (const S of B.samples) {
      if (!S.sid) S.sid = uid(); if (S.saved) continue;
      try { await dbPutSon({ id: S.sid, sr: S.buf.sampleRate, ch: Array.from({ length: S.buf.numberOfChannels }, (_, c) => S.buf.getChannelData(c).slice()) }); S.saved = true; AUDIT.sons++; }
      catch (e) { B.temp = true; }
    }
    const rec = { id: B.id, name: B.name, kind: 'kit', pads: 1, trig: B.trig | 0, mono: B.mono | 0, date: B.date || Date.now(), zones: B.zones.map((z) => Object.assign({}, z)),
      samples: B.samples.map((S) => ({ n: S.n, sid: S.sid })) };
    try { await dbPut(rec); } catch (e) { B.temp = true; }
    AUDIT.sauve = Math.round(performance.now() - t0); preparer(B);
    return B;
  }
  // met un son (AudioBuffer, ou { ch:[Float32Array…], sr }) sur le pad k
  async function padSet(B, k, src, name) {
    const buf = src instanceof AudioBuffer ? src : mkBuf(src.ch, src.sr); B.samples.push({ n: name || 'SON', buf });
    Object.assign(B.zones[k], padZone(k), { n: (name || 'SON').toUpperCase().slice(0, 24), smp: B.samples.length - 1, s0: 0, e0: buf.length });
    return padsSave(B);
  }
  // DÉTECTION DE LA RACINE : hauteur fondamentale du passage central (autocorrélation normalisée, 40 Hz – 2 kHz),
  // prend la plus courte période forte (évite l'octave du dessous) → note MIDI la plus proche. null si son non tonal.
  function detectRoot(chs, sr, s0, e0) {
    const len = e0 - s0; if (!sr || !chs.length || len < 2048) return null;
    const N = Math.min(8192, len >> 1), st = s0 + ((len - N) >> 1), x = new Float32Array(N);
    for (const c of chs) for (let i = 0; i < N; i++) x[i] += c[st + i] / chs.length;
    let e = 0; for (let i = 0; i < N; i++) e += x[i] * x[i]; if (e < 1e-6) return null;
    const lo = Math.max(2, Math.floor(sr / 2000)), hi = Math.min(N >> 1, Math.ceil(sr / 40)), r = new Float32Array(hi + 2);
    let best = 0;
    for (let l = lo; l <= hi; l++) {
      let a = 0, eh = 0, et = 0;
      for (let i = 0; i + l < N; i++) { const u = x[i], v = x[i + l]; a += u * v; eh += u * u; et += v * v; }
      r[l] = eh > 0 && et > 0 ? a / Math.sqrt(eh * et) : 0; if (r[l] > best) best = r[l];
    }
    if (best < 0.8) return null;
    for (let l = lo + 1; l < hi; l++) if (r[l] >= 0.9 * best && r[l] >= r[l - 1] && r[l] >= r[l + 1]) {
      const f = sr / l, note = Math.max(0, Math.min(127, Math.round(69 + 12 * Math.log2(f / 440))));
      return { note, f, conf: best };
    }
    return null;
  }
  // RACINE AUTO : règle la racine du pad (RACINE) sur la hauteur détectée ; le pad se transpose en conséquence
  async function padDetectRoot(B, k) {
    const z = B.zones[k], S = z && B.samples[z.smp]; if (!S || !S.buf) return null;
    const d = S.buf, chs = []; for (let c = 0; c < d.numberOfChannels; c++) chs.push(d.getChannelData(c));
    const r = detectRoot(chs, d.sampleRate, z.s0 || 0, z.e0 || d.length);
    if (r) { z.root = r.note; await padsSave(B); }
    return r;
  }
  // NORMALISER : règle le gain du pad pour que son pic (dans la zone, entre rognage et fin) soit à −0,4 dB ; plafond 4 (×4)
  async function padNormalize(B, k) {
    const z = B.zones[k], S = z && B.samples[z.smp]; if (!S || !S.buf) return 0;
    const d = S.buf, w = (z.e0 || d.length) - (z.s0 || 0), a = Math.round((z.s0 || 0) + w * (z.a || 0)), b = Math.round((z.s0 || 0) + w * (z.b == null ? 1 : z.b));
    let pk = 0; for (let c = 0; c < d.numberOfChannels; c++) { const x = d.getChannelData(c); for (let i = a; i < b; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; } }
    if (pk < 1e-6) return z.gain == null ? 1 : z.gain;
    z.gain = Math.min(4, 0.95 / pk); await padsSave(B); return z.gain;
  }
  // RECADRER : le début et la fin choisis sur la forme d'onde deviennent les vraies bornes du pad (sans toucher au son)
  async function padCrop(B, k) {
    const z = B.zones[k]; if (!(z && z.smp >= 0)) return false;
    const s0 = z.s0 || 0, w = (z.e0 || 0) - s0, a = z.a || 0, b = z.b == null ? 1 : z.b;
    z.s0 = Math.round(s0 + w * a); z.e0 = Math.round(s0 + w * b); z.a = 0; z.b = 1;
    await padsSave(B); return true;
  }
  // ---- ÉTIREMENT (hors ligne) : durée × f sans changer la hauteur. HQ = vocodeur de phase (N 2048) ; EXTRÊME = gros FFT à phases aléatoires (esprit PaulStretch, N 8192) ----
  const FTAB = {};
  function fftTab(n) { if (!FTAB[n]) { const c = new Float64Array(n / 2), s = new Float64Array(n / 2); for (let k = 0; k < n / 2; k++) { c[k] = Math.cos(2 * Math.PI * k / n); s[k] = Math.sin(2 * Math.PI * k / n); } FTAB[n] = { c, s }; } return FTAB[n]; }
  function fft(re, im, inv) {
    const n = re.length, T = fftTab(n), sg = inv ? 1 : -1;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) { const half = len >> 1, st = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
        const wr = T.c[k * st], wi = sg * T.s[k * st], a = i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  const hann = (N) => Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const pause = () => new Promise((r) => setTimeout(r, 0));
  // vocodeur de phase : analyse à pas Ha, synthèse à pas Ha × f ; les phases avancent au rythme de la fréquence réelle de chaque raie
  async function stretchPV(x, f) {
    const N = 2048, Ha = N / 4, Hs = Math.max(1, Math.round(Ha * f)), W = hann(N), half = N / 2 + 1;
    const frames = Math.max(1, Math.floor((x.length - N) / Ha) + 1), out = new Float64Array(frames * Hs + N), nrm = new Float64Array(frames * Hs + N);
    let prev = new Float64Array(half), syn = new Float64Array(half), first = true;
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let j = 0; j < frames; j++) {
      const p = j * Ha; for (let i = 0; i < N; i++) { re[i] = (x[p + i] || 0) * W[i]; im[i] = 0; }
      fft(re, im, false);
      const mag = new Float64Array(half), ph = new Float64Array(half);
      for (let k = 0; k < half; k++) { mag[k] = Math.hypot(re[k], im[k]); ph[k] = Math.atan2(im[k], re[k]); }
      for (let k = 0; k < half; k++) {
        if (first) { syn[k] = ph[k]; continue; }
        let d = ph[k] - prev[k] - 2 * Math.PI * k * Ha / N; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        syn[k] += (2 * Math.PI * k * Ha / N + d) * (Hs / Ha);
      }
      first = false; prev = ph;
      for (let k = 0; k < half; k++) { re[k] = mag[k] * Math.cos(syn[k]); im[k] = mag[k] * Math.sin(syn[k]); if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; } }
      fft(re, im, true);
      const o = j * Hs; for (let i = 0; i < N; i++) { out[o + i] += re[i] * W[i]; nrm[o + i] += W[i] * W[i]; }
      if (j % 200 === 199) await pause();
    }
    // normalisation : au début et à la fin, le recouvrement est faible ; on plafonne le diviseur (0,5) pour ne pas exploser
    const res = new Float64Array(out.length); for (let i = 0; i < res.length; i++) res[i] = out[i] / Math.max(nrm[i], 0.5);
    return res;
  }
  // PaulStretch : gros FFT (8192), chaque trame lit la source plus lentement et garde son spectre avec des phases aléatoires
  async function stretchPS(x, f) {
    const N = 8192, Hs = N / 4, W = hann(N), outLen = Math.round(x.length * f), frames = Math.max(1, Math.ceil(outLen / Hs));
    const out = new Float64Array(frames * Hs + N), nrm = new Float64Array(frames * Hs + N), re = new Float64Array(N), im = new Float64Array(N);
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let j = 0; j < frames; j++) {
      const p = Math.round(j * Hs / f);
      for (let i = 0; i < N; i++) { re[i] = (x[p + i] || 0) * W[i]; im[i] = 0; }
      fft(re, im, false);
      for (let k = 1; k < N / 2; k++) { const m = Math.hypot(re[k], im[k]), a = 2 * Math.PI * rnd(); re[k] = m * Math.cos(a); im[k] = m * Math.sin(a); re[N - k] = re[k]; im[N - k] = -im[k]; }
      im[0] = 0; im[N / 2] = 0;
      fft(re, im, true);
      const o = j * Hs; for (let i = 0; i < N; i++) { out[o + i] += re[i] * W[i]; nrm[o + i] += W[i] * W[i]; }
      if (j % 100 === 99) await pause();
    }
    const res = new Float64Array(outLen); for (let i = 0; i < outLen; i++) res[i] = out[i] / Math.max(nrm[i], 0.5); return res;
  }
  // ÉTIRER LE PAD : crée un nouveau son (la zone recadrée, étirée) et le donne au pad ; le son d'origine reste intact
  async function padStretch(B, k, f, mode) {
    const z = B.zones[k], S = z && B.samples[z.smp]; if (!S || !S.buf) return 0;
    const d = S.buf, sr = d.sampleRate, s0 = z.s0 || 0, w = (z.e0 || d.length) - s0;
    const a = Math.round(s0 + w * (z.a || 0)), b = Math.round(s0 + w * (z.b == null ? 1 : z.b));
    const outCh = []; for (let c = 0; c < d.numberOfChannels; c++) outCh.push(mode === 'ps' ? await stretchPS(d.getChannelData(c).subarray(a, b), f) : await stretchPV(d.getChannelData(c).subarray(a, b), f));
    const len = outCh[0].length, base = (z.n || 'SON').replace(/ ×.*$/, '');
    B.samples.push({ n: base.slice(0, 18) + ' ×' + f, buf: mkBuf(outCh.map((x) => Float32Array.from(x)), sr) });
    Object.assign(z, { smp: B.samples.length - 1, s0: 0, e0: len, a: 0, b: 1, loop: null });
    await padsSave(B); return len / sr;
  }
  async function padClear(B, k) { Object.assign(B.zones[k], padZone(k)); return padsSave(B); }
  // découpe le son du pad k sur les pads k, k+1… : mode 'grille' (n morceaux égaux) ou 'attaques' (au plus n morceaux)
  function onsets(d, a, b, sr, max) {
    const hop = Math.max(64, Math.round(sr * 0.01)), E = []; for (let i = a; i < b; i += hop) { let s = 0; for (let j = i; j < Math.min(b, i + hop); j++) s += d[j] * d[j]; E.push(Math.sqrt(s / hop)); }
    const pk = Math.max(...E, 1e-9), out = [a], gap = Math.round(0.06 * sr / hop); let last = 0;
    for (let i = 2; i < E.length; i++) { const prev = (E[i - 1] + E[i - 2]) / 2 + pk * 0.02; if (E[i] > prev * 2 && E[i] > pk * 0.12 && i - last >= gap) { out.push(a + i * hop); last = i; } }
    return out.slice(0, max);
  }
  // suite : banques qui prennent la suite quand les pads de B ne suffisent pas (découpe EQUAL jusqu'à 64 : banques B, C, D…)
  async function padSlice(B, k, mode, n, suite) {
    const z = B.zones[k]; if (!(z.smp >= 0)) return 0; const S = B.samples[z.smp], d = S.buf.getChannelData(0), sr = S.buf.sampleRate;
    const pos = []; for (let j = k; j < B.zones.length; j++) pos.push([B, j]);
    for (const X of suite || []) if (X && X !== B && X.pads) for (let j = 0; j < X.zones.length; j++) pos.push([X, j]);
    const w = z.e0 - z.s0, a = Math.round(z.s0 + w * (z.a || 0)), b = Math.round(z.s0 + w * (z.b == null ? 1 : z.b)), room = Math.min(64, pos.length), m = Math.min(Math.max(1, n | 0), room);
    let cuts = mode === 'attaques' ? onsets(d, a, b, sr, Math.min(n || 16, room)) : Array.from({ length: m }, (_, j) => Math.round(a + (b - a) * j / m));
    if (!cuts.length) cuts = [a];
    const base = z.n.replace(/ · \d+$/, ''), touched = new Set();
    cuts.forEach((c0, j) => {
      const [X, q] = pos[j], c1 = j + 1 < cuts.length ? cuts[j + 1] : b;
      let si = X.samples.indexOf(S); if (si < 0) { X.samples.push(S); si = X.samples.length - 1; }   // le même son, partagé
      Object.assign(X.zones[q], padZone(q), { n: base.slice(0, 18) + ' · ' + (j + 1), smp: si, s0: c0, e0: Math.max(c0 + 16, c1) }); touched.add(X);
    });
    for (const X of touched) await padsSave(X);
    return cuts.length;
  }
  return {
    player, boucle, TRIG, get audit() { const a = ctxVif && VO.get(ctxVif); return Object.assign({}, AUDIT, { voix: a ? a.reduce((n, x) => n + x.length, 0) : 0 }); }, importFiles, padsNew, padsSave, padSet, padClear, padSlice, padNormalize, padDetectRoot, detectRoot, padCrop, padStretch, PADN, mkBuf, remove, rename, load, kitOrder, noteInName, parseWav, parseAiff, parseSf2, parseSfz, unzip, decode,
    get rev() { return rev; }, on: (f) => subs.push(f),
    list: () => [...BANKS.values()].sort((a, b) => (b.date || 0) - (a.date || 0)), get: (id) => BANKS.get(id) || null,
    names: (id) => { const B = BANKS.get(id); return B ? B.zones.map((z) => z.n) : []; }
  };
})();
if (typeof self !== 'undefined') self.SMP = SMP;

TB_MODULE({
  id: 'sample', n: 'ÉCHANTILLONS', court: 'SAMPLES', pistes: 'toutes', root: 60,
  mix: { drive: 0, send: 0.05, level: 0.75 },
  defaults: () => ({ bank: '', smp: 0, map: 0, mode: 0, start: 0, end: 1, rev: 0, tune: 0, atk: 0.001, dec: 1, sus: 1, rel: 0.08, cut: 20000, res: 0, ftype: 0, vel: 0.7, gain: 1, pan: 0, poly: 8 }),
  labels: [['smp', 'start', 'end', 'tune'], ['atk', 'rel', 'cut', 'res']],
  ui: (H) => ({
    smp: Object.assign(H.en(['—'], 'ÉCHANTILLON'), { dynf: (kv) => { const n = SMP.names(kv.p.bank); return n.length ? n.map((x) => x.toUpperCase().slice(0, 18)) : ['—']; } }),
    map: H.en(['1 SON', 'CLAVIER'], 'JEU'), mode: H.en(['ONE-SHOT', 'TENU', 'BOUCLE'], 'LECTURE'),
    start: H.lin(0, 1, 'DÉBUT', H.pct), end: Object.assign(H.lin(0, 1, 'FIN', H.pct), { def: 1 }), rev: H.en(['NON', 'OUI'], 'À L’ENVERS'),
    ftype: H.en(['PASSE-BAS', 'PASSE-HAUT', 'PASSE-BANDE'], 'TYPE FILTRE'), poly: H.int(1, 16, 'POLYPHONIE', (x) => x),
    dec: H.log(0.01, 10, 'DECAY', H.sec), sus: Object.assign(H.lin(0, 1, 'SUSTAIN', H.pct), { def: 1 })
  }),
  pages: (P) => [{ n: 'ÉCHANTILLON', k: ['smp', 'map', 'mode', 'start', 'end', 'rev', 'tune', 'vel'] }, { n: 'ENVELOPPE · FILTRE', k: ['atk', 'dec', 'sus', 'rel', 'cut', 'res', 'ftype', 'poly'] }, { n: 'MIX', k: P.MIX }],
  macros: [{ n: 'FILTRE', d: [['cut', 0.3, 1]] }, { n: 'ACCORD', d: [['tune', 0.35, 0.65]] }, { n: 'LONGUEUR', d: [['end', 0.08, 1]] }, { n: 'ESPACE', d: [['mix.send', 0, 0.8]] }],
  styles: {},
  random(kv, style, w, R) { const p = kv.p, n = SMP.names(p.bank).length; if (n) p.smp = R() * n | 0; p.tune = Math.round((R() * 2 - 1) * 5 * Math.min(2, w || 1)); p.rev = R() < 0.12 ? 1 : 0; p.start = R() < 0.2 ? R() * 0.2 : 0; return kv; },
  // ◀ ▶ PRESET : échantillon précédent / suivant de la banque
  step(kv, d) { const n = SMP.names(kv.p.bank).length; if (n) kv.p.smp = ((kv.p.smp | 0) + d + n) % n; return n > 0; },
  // [PADS] une banque de pads jouée au clavier (JEU CLAVIER) : chaque note est un pad ; ni la gamme ni la transposition ne les déplacent
  fixe(kv) { const B = SMP.get(kv.p.bank); return !!(B && B.pads && (kv.p.map | 0) === 1); },
  desc(kv) { const B = SMP.get(kv.p.bank); if (!B) return 'AUCUNE BANQUE · TOUCHEZ Tn'; const z = B.zones[(kv.p.smp | 0) % Math.max(1, B.zones.length)]; return (kv.p.map === 1 ? B.name + ' · CLAVIER' : z ? z.n : B.name).toUpperCase(); },
  player: SMP.player
});
