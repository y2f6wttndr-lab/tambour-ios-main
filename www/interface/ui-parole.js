/* TAMBOUR·5 — interface : TEXTE-PAROLE (vue 8 du SAMPLER). Module à part, accueilli par le sampler.
 * Une piste T5 à T8 dit le texte tapé (moteur module-tts.js, Text to speech). On écrit au clavier AZERTY de l'écran (il sert
 * seulement à écrire : il ne joue aucune note et n'enregistre rien ; le clavier de l'iPad marche aussi), on choisit une voix
 * (PAROLE, ROBOT, FANTÔME, ALERTE, ou une voix à soi), on règle débit, souffle, résonance… puis :
 *   ▶ ÉCOUTER        la piste dit la phrase
 *   ● ENREGISTRER SUR LE PAD   la phrase rendue devient l'échantillon du pad choisi du sampler (jouée ensuite au clavier ou aux pads)
 *   GARDER LA VOIX   réglages et texte deviennent une voix à soi, rappelée par sa puce (gardée dans le navigateur)
 * Si la piste n'est pas en Text to speech, le premier geste l'y passe (↶ pour annuler).
 * Les commandes ont un nom CTRL « parole:… » (MIDI learn, SMC). Licence : GPL-3.0 (voir CREDITS.md).
 */
const PAROLE = (() => {
  'use strict';
  const KEY = 'tambour5.parole.voix';
  const VOIX = ['PAROLE', 'ROBOT', 'FANTÔME', 'ALERTE'];
  const REGL = [['decay', 'DÉBIT'], ['breath', 'SOUFFLE'], ['formant_q', 'RÉSONANCE'], ['buzz', 'VOIX'], ['cons', 'CONSONNES'], ['dist', 'DISTORSION']];
  const CLES = ['buzz', 'breath', 'formant_q', 'decay', 'cons', 'dist'];
  const RANGS = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN', 'ÉÈÀÇ\'?!'];

  const B = () => {
    if (!ST.parole || typeof ST.parole !== 'object') ST.parole = {};
    const b = ST.parole; b.piste = Math.max(4, Math.min(7, b.piste == null ? 6 : b.piste | 0)); return b;
  };
  const kv = () => TB.S.kit.v[B().piste];
  const estTts = () => kv().type === 'tts';
  const texte = () => String((estTts() && kv().p.text) || '');

  // ---------- voix à soi (navigateur ; jamais d'erreur si le stockage manque) ----------
  function mesVoix() { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function garderVoix(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }

  // ---------- la piste ----------
  function assurer() {
    const i = B().piste; if (estTts()) return true;
    if (!TB.types(i).some((t) => t.id === 'tts')) { UI.toast('T' + (i + 1) + ' NE SAIT PAS PARLER'); return false; }
    TB.setType(i, 'tts'); TB.save(); UI.kitRev++; CTRL.emit('state', 'kit'); UI.toast('T' + (i + 1) + ' ← TEXT TO SPEECH · ↶ POUR ANNULER'); return true;
  }
  function ecrire(t) {
    if (!assurer()) return; const i = B().piste;
    t = String(t).slice(0, 120); TB.setParam(i, 'text', t);
    if (t && (kv().p.phrase | 0) !== 0) TB.setParam(i, 'phrase', 0);   // TEXTE LIBRE : la piste dit le texte tapé
    CTRL.commitSoon();
  }
  function voix(nom) {
    if (!assurer()) return; const i = B().piste, t = texte();
    if (VOIX.includes(nom)) TB.preset.module(i, nom);
    else { const v = mesVoix()[nom]; if (!v) return; for (const k of CLES) if (v[k] != null) TB.setParam(i, k, v[k]); if (v.text != null) TB.setParam(i, 'text', v.text); }
    const t2 = texte() || t; if (t2) { TB.setParam(i, 'text', t2); TB.setParam(i, 'phrase', 0); }
    B().voix = nom; TB.commit(); TB.save();
  }
  function garder() {
    if (!assurer()) return; const p = kv().p, toutes = mesVoix();
    let nom = (texte().trim().toUpperCase().slice(0, 14) || 'MA VOIX').replace(/\s+/g, ' ');
    if (VOIX.includes(nom)) nom += ' 2';
    const v = { text: texte() }; for (const k of CLES) v[k] = p[k];
    toutes[nom] = v;
    if (garderVoix(toutes)) { B().voix = nom; UI.toast('VOIX GARDÉE : ' + nom); } else UI.toast('VOIX NON GARDÉE (STOCKAGE INDISPONIBLE)');
  }
  function oublier() {
    const nom = B().voix, toutes = mesVoix(); if (!nom || !toutes[nom]) { UI.toast('CHOISISSEZ D’ABORD UNE VOIX À VOUS'); return; }
    delete toutes[nom]; garderVoix(toutes); B().voix = ''; UI.toast('VOIX SUPPRIMÉE : ' + nom);
  }
  // durée de la phrase : chaque voyelle dure selon le DÉBIT (80 à 400 ms), chaque consonne un peu
  function dureePhrase() {
    const t = texte().toLowerCase(), d = kv().p.decay == null ? 0.4 : +kv().p.decay;
    const nv = (t.match(/[aeiouyàâäéèêëîïôöùûü]+/g) || []).length, nc = (t.match(/[bcdfghjklmnpqrstvwxzç]/g) || []).length;
    return Math.max(0.6, Math.min(10, 0.3 + nv * (0.08 + d * 0.32) + nc * 0.05));
  }
  async function ecouter() {
    if (!assurer()) return; await TB.init(); const c = TB.ctx; if (!c) return; if (c.state !== 'running') await c.resume().catch(() => {});
    const i = B().piste, n = TB.tonal.stepNote(i, 0), t = c.currentTime + 0.03;
    TB.noteOn(i, n, 0.85, t); TB.noteOff(i, n, t + dureePhrase());
  }
  function trim(r) {
    const d = r.ch[0], n = d.length, th = 0.004; let a = 0, b = n - 1; while (a < n && Math.abs(d[a]) < th) a++; while (b > a && Math.abs(d[b]) < th) b--;
    a = Math.max(0, a - 64); b = Math.min(n, b + 256); if (b - a < 64) return r; return { ch: r.ch.map((x) => x.slice(a, b)), sr: r.sr };
  }
  async function surPad(host) {
    if (!assurer()) return; const p = host && host.pad && host.pad(); if (!p || !p.B) { UI.toast('AUCUN PAD CHOISI'); return; }
    try {
      await TB.init(); const i = B().piste, sr = Math.max(22050, TB.ctx.sampleRate);
      const o = await TB.preview(i, { sec: Math.min(14, dureePhrase() / 0.62 + 0.3), sr });   // la note du rendu tient 62 % de la durée
      const d = o && (o.d || o.data || o); if (!d || !d.length) throw new Error('rendu vide');
      const nom = (texte().trim().toUpperCase().slice(0, 20) || 'PHRASE T' + (i + 1));
      await SMP.padSet(p.B, p.k, trim({ ch: [Float32Array.from(d)], sr: o.sr || sr }), nom);
      if (host.apres) host.apres();
      UI.toast('PAD ' + p.nom + ' ← « ' + nom + ' » · JOUEZ-LE AUX PADS OU AU CLAVIER');
    } catch (e) { UI.toast('PHRASE IMPOSSIBLE : ' + String(e.message || e).toUpperCase()); }
  }

  // ---------- commandes CTRL « parole:… » ----------
  let host = null;
  CTRL.ext('parole', {
    fire(r, on) {
      if (on === false) return;
      const n = r.arg, a = r.arg2;
      if (n === 'lettre') ecrire(texte() + String.fromCharCode(+a | 0).toLowerCase());
      else if (n === 'espace') ecrire(texte() + ' ');
      else if (n === 'retour') ecrire(texte().slice(0, -1));
      else if (n === 'vider') ecrire('');
      else if (n === 'piste') B().piste = Math.max(4, Math.min(7, +a | 0));
      else if (n === 'onglet') B().onglet = a === 'regl' ? 'regl' : 'texte';
      else if (n === 'voix') voix(decodeURIComponent(a || ''));
      else if (n === 'ecoute') ecouter();
      else if (n === 'pad') surPad(host);
      else if (n === 'garder') garder();
      else if (n === 'oublier') oublier();
    },
    label(r) {
      const n = r.arg, a = r.arg2;
      if (n === 'lettre') return 'TEXTE-PAROLE · LETTRE ' + String.fromCharCode(+a | 0);
      if (n === 'piste') return 'TEXTE-PAROLE · PISTE T' + ((+a | 0) + 1);
      if (n === 'onglet') return 'TEXTE-PAROLE · ' + (a === 'regl' ? 'RÉGLAGES' : 'TEXTE');
      if (n === 'voix') return 'TEXTE-PAROLE · VOIX ' + decodeURIComponent(a || '');
      return 'TEXTE-PAROLE · ' + ({ espace: 'ESPACE', retour: 'EFFACER UNE LETTRE', vider: 'TOUT EFFACER', ecoute: 'ÉCOUTER', pad: 'ENREGISTRER SUR LE PAD', garder: 'GARDER LA VOIX', oublier: 'SUPPRIMER LA VOIX' }[n] || n);
    }
  });

  // ---------- la vue : actions en haut, puis onglets TEXTE (saisie + AZERTY) et RÉGLAGES ----------
  function vue(o) {
    host = o || null;
    const { h } = UI;
    const lab = (s) => h('span', { class: 'fre-lab' }, s);
    const actions = KIT.boutons([
      { n: '▶ ÉCOUTER', id: 'parole:ecoute', tap: () => CTRL.fire('parole:ecoute') },
      { n: '● ENREGISTRER SUR LE PAD', aria: 'LA PHRASE DEVIENT L’ÉCHANTILLON DU PAD CHOISI', id: 'parole:pad', tap: () => CTRL.fire('parole:pad') }], { cls: 'fre-actions' });
    const voixAct = KIT.boutons([{ n: 'GARDER', aria: 'GARDER LA VOIX (RÉGLAGES ET TEXTE)', id: 'parole:garder', tap: () => CTRL.fire('parole:garder') },
      { n: 'SUPPR.', aria: 'SUPPRIMER LA VOIX À SOI CHOISIE', id: 'parole:oublier', tap: () => CTRL.fire('parole:oublier') }]);
    const etat = h('div', { class: 'fre-etat' });
    const pistes = KIT.puces([4, 5, 6, 7].map((i) => ({ n: 'T' + (i + 1), v: i, id: 'parole:piste:' + i })), () => B().piste, (v) => CTRL.fire('parole:piste:' + v));
    const voixBox = h('div', { class: 'par-voix' });
    let voixP = null, sigV = '';
    const refaireVoix = () => {
      const noms = VOIX.concat(Object.keys(mesVoix())), s = noms.join('|'); if (s === sigV && voixP) return; sigV = s;
      voixP = KIT.puces(noms.map((n) => ({ n, v: n, id: 'parole:voix:' + encodeURIComponent(n) })), () => B().voix || '', (v) => CTRL.fire('parole:voix:' + encodeURIComponent(v)));
      voixBox.replaceChildren(voixP.el);
    };
    const onglets = KIT.puces([['texte', 'TEXTE'], ['regl', 'RÉGLAGES']].map(([v, n]) => ({ n, v, id: 'parole:onglet:' + v })), () => (B().onglet === 'regl' ? 'regl' : 'texte'), (v) => CTRL.fire('parole:onglet:' + v), { cls: 'fre-onglets' });
    const inp = h('input', { class: 'par-txt', type: 'text', maxlength: 120, placeholder: 'TAPEZ LA PHRASE', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    inp.addEventListener('input', () => ecrire(inp.value));
    inp.addEventListener('change', () => { TB.commit(); TB.save(); });
    // clavier AZERTY de l'écran : il écrit seulement
    const az = h('div', { class: 'par-az' });
    for (const r of RANGS) az.append(KIT.boutons([...r].map((ch) => ({ n: ch, id: 'parole:lettre:' + ch.charCodeAt(0), tap: () => CTRL.fire('parole:lettre:' + ch.charCodeAt(0)) })), { cls: 'par-rang' }).el);
    az.append(KIT.boutons([{ n: 'ESPACE', id: 'parole:espace', tap: () => CTRL.fire('parole:espace') }, { n: '⌫', aria: 'EFFACER UNE LETTRE', id: 'parole:retour', tap: () => CTRL.fire('parole:retour') },
      { n: 'TOUT EFFACER', id: 'parole:vider', tap: () => CTRL.fire('parole:vider') }], { cls: 'par-rang' }).el);
    const lignes = REGL.map(([k, n]) => KIT.ligne(() => (estTts() ? 'p:' + B().piste + ':' + k : null), n));
    const pTexte = h('div', { class: 'fre-p' }, inp, az), pRegl = h('div', { class: 'fre-p par-regl' }, ...lignes.map((l) => l.el));
    const el = h('div', { class: 'ech-v ech-v8 par fre' }, actions.el, etat,
      h('div', { class: 'fre-l' }, lab('PISTE'), pistes.el), h('div', { class: 'fre-l' }, lab('VOIX'), voixBox, voixAct.el), onglets.el, pTexte, pRegl);
    refaireVoix();
    let sig = '';
    return {
      el,
      sync() {
        refaireVoix();
        const i = B().piste, p = host && host.pad && host.pad(), regl = B().onglet === 'regl';
        if (sig !== String(regl)) { sig = String(regl); KIT.cls(pTexte, 'cache', regl); KIT.cls(pRegl, 'cache', !regl); }
        KIT.txt(etat, (estTts() ? 'T' + (i + 1) + ' PARLE' : 'T' + (i + 1) + ' : ' + TB.NAMES[i] + ' (PASSERA EN TEXT TO SPEECH)') + (p ? ' · LA PHRASE IRA SUR LE PAD ' + p.nom + ' (CHOISI À DROITE OU EN BANQUE)' : ''));
        if (document.activeElement !== inp && inp.value !== texte()) inp.value = texte();
        pistes.sync(); voixP.sync(); actions.sync(); voixAct.sync(); onglets.sync(); for (const l of lignes) l.sync();
      },
      exit() { if (document.activeElement === inp) inp.blur(); }
    };
  }

  return { vue };
})();
