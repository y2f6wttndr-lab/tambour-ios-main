#!/usr/bin/env python3
"""TAMBOUR·5 — générateur de skins (« packs d'images »).

Un skin généré repeint TOUTES les images de l'interface (www/interface/img et img/3d) dans une palette :
mêmes noms, mêmes tailles, mêmes formes, mêmes ombres, même transparence. Le relief des rendus 3D est gardé :
chaque pixel garde sa lumière, seule la matière change (carte de dégradé sur la luminosité + métal brossé).
Les vitres et reflets transparents ne sont pas touchés, seulement les parties pleines (lunettes, cadres).

Un skin peut aussi choisir l'écran : sa couleur (« ecran » : AMBRE, VERT, BLEU, BLANC, ROSE, 8 BITS ou #RRGGBB)
et son style (« ecranStyle » : crt80 ou classique) ; l'app les pose quand on choisit le skin.

Seules les images visibles avec le skin photoréaliste sont repeintes (les autres et les vitres restent celles d'origine) :
un skin pèse ainsi 2 à 3 Mo.

Le skin est rangé dans www/interface/skins/<id>/img/… et inscrit dans www/interface/skins/packs.js ;
il apparaît dans RÉGLAGES › SKIN de l'app, sans rien d'autre à changer (aucun CSS à écrire : l'app redirige
elle-même les images de ses feuilles de style vers le pack).

Usage (depuis la racine du dépôt ; il faut Pillow et numpy : pip install pillow numpy) :
  python3 outils/skin.py --liste                    les styles fournis
  python3 outils/skin.py laiton                     génère le style fourni « laiton »
  python3 outils/skin.py --style mon-skin.json      génère un style à vous (modèle : --modele)
  python3 outils/skin.py --modele > mon-skin.json   écrit un modèle de style à modifier
  python3 outils/skin.py laiton --planche a.png     génère et pose toutes les images sur une planche
  python3 outils/skin.py --aleatoire 6              6 skins aux couleurs tirées au hasard (et --graine N pour les refaire)
  python3 outils/skin.py --supprimer laiton         enlève un skin généré
  python3 outils/skin.py --index                    refait la liste des skins (packs.js)

Licence : GPL-3.0 (voir CREDITS.md).
"""
import argparse, colorsys, hashlib, json, os, random, re, shutil, sys

try:
    import numpy as np
    from PIL import Image
except ImportError:
    sys.exit('Il faut Pillow et numpy : pip install pillow numpy')

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INTERFACE = os.path.join(RACINE, 'www', 'interface')
IMG = os.path.join(INTERFACE, 'img')
SKINS = os.path.join(INTERFACE, 'skins')
RESERVES = {'photo', 'nuit', 'plat', 'cyber'}          # skins fournis par l'app
EXTS = ('.png', '.webp', '.jpg', '.jpeg')

# ---------------------------------------------------------------- styles fournis
# fond : métal des touches et de la façade (bas → haut du dégradé) ; allume : touche allumée ;
# grave : creux et gravures ; reflet : arêtes qui prennent la lumière ; brosse : force du brossage (0 = lisse) ;
# couleurs : part de leur couleur que gardent les touches de couleur (transport, EDIT/MUTE/SOLO/REC, accent des pas).
STYLES = {
    'laiton': {
        'nom': 'LAITON',
        'description': 'Laiton brossé, touches allumées or : toute la façade en métal chaud.',
        'fond': ['#A87C4F', '#C89B5E'],
        'allume': ['#FFB347', '#FFD700'],
        'grave': '#6B4E2E',
        'reflet': '#FFF0C8',
        'brosse': 1.0,
        'couleurs': 0.55,
        'variables': {'--encre': '#2A1C0E'},
        'ecran': 'AMBRE', 'ecranStyle': 'crt80',
    },
    'graphite': {
        'nom': 'GRAPHITE',
        'description': 'Acier noir satiné, touches allumées bleu glacier : pour la scène.',
        'fond': ['#2F3236', '#4A4F55'],
        'allume': ['#3FA9F5', '#BDF0FF'],
        'grave': '#121416',
        'reflet': '#C9D3DC',
        'brosse': 0.7,
        'couleurs': 0.6,
        'variables': {'--encre': '#E6EAEE', '--touche-txt': '#E6EAEE', '--touche-ico': '#F2F5F8', '--touche-ombre': 'rgba(0,0,0,.5)'},
        'ecran': 'BLEU', 'ecranStyle': 'crt80',
    },
}

# ---------------------------------------------------------------- recettes par famille d'images
# rampe : quelle palette ; pos : où tombe la luminosité médiane de l'image sur la rampe (0 → 1) ;
# k : contraste (écart à la médiane × k) ; couleur : garde la couleur d'origine (× style « couleurs ») ;
# brosse : brossage (× style « brosse ») ; trait : longueur des traits de brosse (fraction de la largeur) ;
# cadre : ne repeindre que les pixels pleins (les vitres et reflets transparents restent tels quels) ; garder : copie telle quelle.
GARDER = {'garder': True}
# images qu'on ne voit pas avec le skin photoréaliste (touches dessinées en 3D par-dessus, façade 3D, ancien fader…) :
# pas repeintes, le skin reste léger
INUTILES = r'^(panel\.jpg|fader\.png|fader_sel\.png|knob\.png|(tab|k|key|smc|cap|tr)_\w+\.png)$'
RECETTES = [
    (INUTILES, GARDER),
    # les vitres et le verre 3D de l'écran restent ceux d'origine (le style d'écran CRT 80 s'appuie dessus)
    (r'^(glass\.webp|tubes\.png|3d/vitre-petit-ecran\.webp|3d/ecran-crt\.webp|bezel\.webp)$', GARDER),
    (r'^(3d/facade-creme\.webp|panel\.jpg)$', {'rampe': 'fond', 'pos': .58, 'k': 2.6, 'brosse': 1.6, 'trait': .06}),
    (r'^(papier\.jpg|seqpaper\.jpg|tray_paper\.png)$', {'rampe': 'papier', 'pos': .74, 'k': 1.5, 'brosse': 0}),
    (r'^3d/fader-platine\.webp$', {'rampe': 'sombre', 'pos': .12, 'k': 1.0, 'brosse': .6}),
    (r'^(fader|fader_sel)\.png$', {'rampe': 'metal', 'pos': .62, 'k': 1.4, 'brosse': .8}),
    (r'^plate\.png$', {'rampe': 'sombre', 'pos': .15, 'k': 1.2, 'brosse': .5}),
    (r'^(3d/potard\.webp|knob\.png|3d/fader-chapeau\.webp|fcap\.png|3d/vis-torx\.webp)$', {'rampe': 'metal', 'pos': .55, 'k': 1.4, 'brosse': .6}),
    # pas du séquenceur et pads : éteint sombre, allumé or, accent qui garde son rouge
    (r'^(3d/pad-off\.webp|pad_off\.png|sq_off\.png)$', {'rampe': 'sombre', 'pos': .32, 'k': 1.3, 'brosse': .3}),
    (r'^(3d/pad-dim\.webp|sq_dim\.png)$', {'rampe': 'allume', 'pos': .36, 'k': 1.2, 'brosse': .2}),
    (r'^(3d/pad-acc\.webp|pad_red\.png|sq_acc\.png)$', {'rampe': 'allume', 'pos': .6, 'k': 1.2, 'couleur': 1.0, 'brosse': .2}),
    (r'^(3d/pad-on\.webp|pad_warm\.png|sq_on\.png)$', {'rampe': 'allume', 'pos': .62, 'k': 1.2, 'brosse': .2}),
    # touches de couleur : la couleur reste reconnaissable, la matière change
    (r'^3d/touche-tr_\w+-on\.webp$', {'rampe': 'allume', 'pos': .62, 'k': 1.3, 'couleur': 1.0, 'brosse': .3}),
    (r'^(3d/touche-tr_\w+\.webp|tr_\w+\.png)$', {'rampe': 'metal', 'pos': .6, 'k': 1.4, 'couleur': 1.0, 'brosse': .8}),
    (r'^(3d/touche-k_\w+-on\.webp|k_(edit|mute|solo|rec)_on\.png)$', {'rampe': 'allume', 'pos': .62, 'k': 1.3, 'couleur': .7, 'brosse': .3}),
    (r'^(3d/touche-k_\w+\.webp|k_(edit|mute|solo|rec)\.png)$', {'rampe': 'metal', 'pos': .6, 'k': 1.4, 'couleur': .7, 'brosse': .8}),
    (r'^(3d/touche-cap_\w+\.webp|cap_\w+\.png)$', {'rampe': 'metal', 'pos': .6, 'k': 1.4, 'couleur': .8, 'brosse': .8}),
    # tout ce qui est allumé (touches crème, onglets, SMC, ampoules)
    (r'(-on\.webp|_on\.png)$', {'rampe': 'allume', 'pos': .66, 'k': 1.3, 'brosse': .3}),
    (r'.*', {'rampe': 'metal', 'pos': .62, 'k': 1.4, 'brosse': .8}),
]


def recette(nom):
    for motif, r in RECETTES:
        if re.search(motif, nom):
            return r
    return RECETTES[-1][1]


# ---------------------------------------------------------------- couleurs
def rgb(h):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32) / 255


def mix(a, b, t):
    return a * (1 - t) + b * t


def rampes(S):
    f0, f1 = rgb(S['fond'][0]), rgb(S['fond'][1])
    a0, a1 = rgb(S['allume'][0]), rgb(S['allume'][1])
    g, r, blanc, noir = rgb(S['grave']), rgb(S['reflet']), np.ones(3, np.float32), np.zeros(3, np.float32)
    return {
        'metal': [(0, mix(g, noir, .55)), (.25, g), (.5, f0), (.75, f1), (1, r)],
        'fond': [(0, mix(g, noir, .3)), (.4, f0), (.68, f1), (1, r)],
        'allume': [(0, mix(a0, noir, .65)), (.3, mix(a0, noir, .3)), (.6, a0), (.85, a1), (1, mix(r, blanc, .5))],
        'papier': [(0, g), (.5, mix(f1, blanc, .35)), (.8, mix(f1, blanc, .62)), (1, mix(r, blanc, .7))],
        'sombre': [(0, mix(g, noir, .78)), (.4, mix(g, noir, .45)), (.75, f0), (1, r)],
    }


def appliquer_rampe(v, rampe):
    xs = [p for p, _ in rampe]
    out = np.empty(v.shape + (3,), np.float32)
    for c in range(3):
        out[..., c] = np.interp(v, xs, [col[c] for _, col in rampe])
    return out


def rgb_vers_hsv(x):
    r, g, b = x[..., 0], x[..., 1], x[..., 2]
    mx, mn = x.max(-1), x.min(-1)
    d = mx - mn
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) / 6
    return np.where(d > 1e-6, h, 0), s, mx


def hsv_vers_rgb(h, s, v):
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    choix = [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]
    out = np.zeros(h.shape + (3,), np.float32)
    for k, (a, b, c) in enumerate(choix):
        m = i == k
        out[m, 0], out[m, 1], out[m, 2] = a[m], b[m], c[m]
    return out


def brosse(h, w, longueur, graine):
    """Métal brossé : bruit étiré à l'horizontale (moyenne glissante le long des lignes), écart-type 1."""
    rng = np.random.default_rng(graine)
    n = rng.standard_normal((h, w + longueur)).astype(np.float32)
    c = np.cumsum(n, axis=1)
    n = (c[:, longueur:] - c[:, :-longueur]) / longueur
    n += rng.standard_normal((h, w)).astype(np.float32) * .25       # grain fin par-dessus
    return n / max(float(n.std()), 1e-6)


# ---------------------------------------------------------------- une image
def repeindre(chemin, nom, S, R):
    rec = recette(nom)
    im = Image.open(chemin)
    if rec.get('garder'):
        return None
    x = np.asarray(im.convert('RGBA'), dtype=np.float32) / 255
    rgbx, alpha = x[..., :3], x[..., 3]
    L = rgbx @ np.array([.299, .587, .114], np.float32)
    plein = alpha > .5
    med = float(np.median(L[plein])) if plein.any() else float(np.median(L))
    v = np.clip(rec['pos'] + (L - med) * rec['k'], 0, 1)
    out = appliquer_rampe(v, R[rec['rampe']])
    t = rec.get('couleur', 0) * S.get('couleurs', .5)
    if t > 0:                                   # garder la teinte d'origine, la lumière vient de la rampe
        h0, s0, _ = rgb_vers_hsv(rgbx)
        _, s1, v1 = rgb_vers_hsv(out)
        teinte = hsv_vers_rgb(h0, np.minimum(s0, .78), v1)
        out = mix(out, teinte, t)
    b = rec.get('brosse', .8) * S.get('brosse', 1)
    if b > 0:
        hh, ww = L.shape
        lg = max(3, int(ww * rec.get('trait', .12)))
        graine = int(hashlib.md5(nom.encode()).hexdigest()[:8], 16)
        out = out + brosse(hh, ww, lg, graine)[..., None] * (.022 * b)
    out = np.clip(out, 0, 1)
    if rec.get('cadre'):                         # vitres et reflets : seulement les parties pleines changent
        w = np.clip((alpha - .82) / .16, 0, 1)[..., None]
        out = mix(rgbx, out, w)
    res = np.concatenate([out, alpha[..., None]], -1)
    res = Image.fromarray((res * 255 + .5).astype(np.uint8), 'RGBA')
    if 'A' not in im.getbands():
        res = res.convert('RGB')
    return res


def enregistrer(im, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    ext = os.path.splitext(dest)[1].lower()
    if ext == '.webp':
        im.save(dest, 'WEBP', quality=82 if im.width * im.height > 400000 else 88, method=6)
    elif ext in ('.jpg', '.jpeg'):
        im.convert('RGB').save(dest, 'JPEG', quality=86, optimize=True, progressive=True)
    else:
        im.save(dest, 'PNG', optimize=True)


def images_sources():
    out = []
    for dossier, _, fichiers in os.walk(IMG):
        for f in fichiers:
            if f.lower().endswith(EXTS):
                out.append(os.path.relpath(os.path.join(dossier, f), IMG).replace(os.sep, '/'))
    return sorted(out)


# ---------------------------------------------------------------- un skin
def verifier(S, ident):
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,30}', ident):
        sys.exit(f'Identifiant « {ident} » refusé : minuscules, chiffres et tirets seulement.')
    if ident in RESERVES:
        sys.exit(f'« {ident} » est un skin fourni par l\'app : choisissez un autre identifiant.')
    for cle in ('fond', 'allume', 'grave', 'reflet'):
        if cle not in S:
            sys.exit(f'Il manque « {cle} » dans le style.')
    for h in list(S['fond']) + list(S['allume']) + [S['grave'], S['reflet']]:
        if not re.fullmatch(r'#?[0-9a-fA-F]{6}|#?[0-9a-fA-F]{3}', str(h)):
            sys.exit(f'Couleur « {h} » refusée (format #RRGGBB).')


def generer(ident, S, planche=None):
    verifier(S, ident)
    R = rampes(S)
    dossier = os.path.join(SKINS, ident)
    if os.path.isdir(dossier):
        shutil.rmtree(dossier)
    noms, faits = images_sources(), []
    for i, nom in enumerate(noms):
        im = repeindre(os.path.join(IMG, nom), nom, S, R)
        if im is None:
            continue                                    # gardée telle quelle : l'app prend celle d'origine
        enregistrer(im, os.path.join(dossier, 'img', nom))
        faits.append(nom)
        print(f'  [{i + 1:2d}/{len(noms)}] {nom}')
    man = {
        'id': ident,
        'n': str(S.get('nom', ident)).upper()[:28],
        'd': str(S.get('description', 'Skin généré.')),
        'vars': {k: v for k, v in (S.get('variables') or {}).items() if re.fullmatch(r'--[a-z0-9-]+', k)},
        'ecran': S.get('ecran') if re.fullmatch(r'AMBRE|VERT|BLEU|BLANC|ROSE|8 BITS|#[0-9A-Fa-f]{6}', str(S.get('ecran', ''))) else None,
        'ecranStyle': S.get('ecranStyle') if S.get('ecranStyle') in ('crt80', 'classique') else None,
        'files': faits,
        'style': S,
    }
    with open(os.path.join(dossier, 'skin.json'), 'w', encoding='utf8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    index()
    taille = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(dossier) for f in fs)
    print(f'Skin « {man["n"]} » : {len(faits)} images, {taille // 1024} Ko, dans {os.path.relpath(dossier, RACINE)}')
    if planche:
        faire_planche(dossier, faits, planche)


def index():
    """Écrit www/interface/skins/packs.js : la liste des skins générés, lue par l'app (RÉGLAGES › SKIN)."""
    os.makedirs(SKINS, exist_ok=True)
    packs = []
    for d in sorted(os.listdir(SKINS)):
        p = os.path.join(SKINS, d, 'skin.json')
        if os.path.isfile(p):
            with open(p, encoding='utf8') as f:
                m = json.load(f)
            packs.append({k: m.get(k) for k in ('id', 'n', 'd', 'vars', 'ecran', 'ecranStyle', 'files')})
    js = ('/* TAMBOUR·5 — skins générés par outils/skin.py (ne pas modifier à la main : relancer le script).\n'
          ' * Licence : GPL-3.0 (voir CREDITS.md). */\n'
          'window.TB_PACKS = ' + json.dumps(packs, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with open(os.path.join(SKINS, 'packs.js'), 'w', encoding='utf8') as f:
        f.write(js)
    print(f'packs.js : {len(packs)} skin(s) généré(s)' + (' : ' + ', '.join(p['id'] for p in packs) if packs else ''))


def faire_planche(dossier, noms, dest):
    """Toutes les images du skin sur une planche (les grandes réduites), pour juger d'un coup d'œil."""
    vignettes = []
    for n in noms:
        im = Image.open(os.path.join(dossier, 'img', n)).convert('RGBA')
        im.thumbnail((260, 180))
        vignettes.append(im)
    col, cw, ch = 6, 270, 190
    rangs = (len(vignettes) + col - 1) // col
    fond = Image.new('RGBA', (col * cw, rangs * ch), (226, 222, 214, 255))
    for i, im in enumerate(vignettes):
        x, y = (i % col) * cw + (cw - im.width) // 2, (i // col) * ch + (ch - im.height) // 2
        fond.alpha_composite(im, (x, y))
    fond.convert('RGB').save(dest)
    print(f'Planche : {dest}')


def supprimer(ident):
    d = os.path.join(SKINS, ident)
    if ident in RESERVES or not os.path.isfile(os.path.join(d, 'skin.json')):
        sys.exit(f'Pas de skin généré « {ident} ».')
    shutil.rmtree(d)
    index()


# ---------------------------------------------------------------- styles tirés au hasard
NOMS = [(15, ['CORAIL', 'CERISE']), (40, ['CUIVRE', 'SAFRAN']), (65, ['MIEL', 'LAITON']), (100, ['LICHEN', 'OLIVE']),
        (160, ['MENTHE', 'JADE']), (200, ['LAGON', 'GLACIER']), (250, ['COBALT', 'OUTREMER']), (290, ['AMÉTHYSTE', 'AUBERGINE']),
        (340, ['FUCHSIA', 'ORCHIDÉE']), (361, ['GRENAT', 'RUBIS'])]


def hx(h, s, l):
    r, g, b = colorsys.hls_to_rgb((h % 360) / 360, min(1, max(0, l)), min(1, max(0, s)))
    return '#%02X%02X%02X' % (round(r * 255), round(g * 255), round(b * 255))


def style_au_hasard(rng):
    h = rng.uniform(0, 360)
    sombre = rng.random() < .45                         # façade sombre ou claire
    s = rng.uniform(.12, .55)
    l0, l1 = (rng.uniform(.14, .22), rng.uniform(.26, .36)) if sombre else (rng.uniform(.36, .46), rng.uniform(.55, .68))
    h2 = h + rng.choice([180, 150, -150, 35, -35, 0])   # couleur des touches allumées
    ecr = rng.random()
    ecran = rng.choice(['AMBRE', 'VERT', 'BLEU', 'BLANC', 'ROSE', '8 BITS']) if ecr < .6 else hx(h2 + rng.choice([0, 180, 90]), 1, .66)
    mot = next(n for lim, n in NOMS if h % 360 < lim)[rng.randrange(2)]
    adj = rng.choice(['NOIR', 'DE NUIT', 'FUMÉ'] if sombre else (['NÉON', 'VIF'] if s > .4 else ['BROSSÉ', 'MAT', 'POUDRÉ']))
    return {
        'nom': mot + ' ' + adj,
        'description': 'Tiré au hasard : façade ' + ('sombre' if sombre else 'claire') + ', touches allumées ' + hx(h2, .95, .6)
                       + ', écran ' + (ecran if not ecran.startswith('#') else 'couleur ' + ecran) + '.',
        'fond': [hx(h, s, l0), hx(h, s, l1)],
        'allume': [hx(h2, .9, .5), hx(h2 + 15, .95, .72)],
        'grave': hx(h, s * .8, .1 if sombre else .18),
        'reflet': hx(h, .3, .9),
        'brosse': round(rng.uniform(.15, 1.3), 2),
        'couleurs': round(rng.uniform(.35, .85), 2),
        'variables': {'--encre': hx(h, .15, .9) if sombre else hx(h, .3, .12)} | ({'--touche-txt': hx(h, .2, .88), '--touche-ico': hx(h, .2, .92), '--touche-ombre': 'rgba(0,0,0,.5)'} if sombre else {}),
        'ecran': ecran,
        'ecranStyle': 'crt80' if rng.random() < .75 else 'classique',
    }


def slug(t):
    t = t.lower()
    for a, b in (('é', 'e'), ('è', 'e'), ('ê', 'e'), ('à', 'a'), ('ç', 'c'), ('î', 'i'), ('ô', 'o')):
        t = t.replace(a, b)
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')[:30]


def aleatoire(n, graine):
    rng = random.Random(graine)
    for _ in range(n):
        S = style_au_hasard(rng)
        ident, k = slug(S['nom']), 2
        while ident in RESERVES or os.path.isdir(os.path.join(SKINS, ident)):
            ident = slug(S['nom'])[:27] + '-' + str(k); k += 1
        print(f'— {S["nom"]} ({ident})')
        generer(ident, S)


MODELE = {
    'id': 'mon-skin',
    'nom': 'MON SKIN',
    'description': 'Ma façade.',
    'fond': ['#A87C4F', '#C89B5E'],
    'allume': ['#FFB347', '#FFD700'],
    'grave': '#6B4E2E',
    'reflet': '#FFF0C8',
    'brosse': 1.0,
    'couleurs': 0.55,
    'variables': {'--encre': '#2A1C0E'},
    'ecran': '8 BITS',
    'ecranStyle': 'crt80',
}


def main():
    ap = argparse.ArgumentParser(description='Générateur de skins TAMBOUR·5')
    ap.add_argument('style', nargs='?', help='nom d\'un style fourni (voir --liste)')
    ap.add_argument('--style', dest='fichier', help='fichier JSON d\'un style à vous')
    ap.add_argument('--liste', action='store_true')
    ap.add_argument('--modele', action='store_true')
    ap.add_argument('--index', action='store_true')
    ap.add_argument('--supprimer')
    ap.add_argument('--planche', help='écrit aussi une planche PNG de toutes les images')
    ap.add_argument('--aleatoire', type=int, help='génère N skins aux couleurs tirées au hasard')
    ap.add_argument('--graine', type=int, help='graine du hasard (pour retrouver les mêmes skins)')
    a = ap.parse_args()
    if a.liste:
        for k, S in STYLES.items():
            print(f'{k:10s} {S["nom"]:12s} {S["description"]}')
        return
    if a.modele:
        print(json.dumps(MODELE, ensure_ascii=False, indent=2))
        return
    if a.index:
        index()
        return
    if a.supprimer:
        supprimer(a.supprimer)
        return
    if a.aleatoire:
        aleatoire(max(1, min(20, a.aleatoire)), a.graine if a.graine is not None else random.randrange(1 << 30))
        return
    if a.fichier:
        with open(a.fichier, encoding='utf8') as f:
            S = json.load(f)
        generer(str(S.get('id') or os.path.splitext(os.path.basename(a.fichier))[0]).lower(), S, a.planche)
    elif a.style:
        if a.style not in STYLES:
            sys.exit(f'Style inconnu « {a.style} ». Styles fournis : ' + ', '.join(STYLES))
        generer(a.style, STYLES[a.style], a.planche)
    else:
        ap.print_help()


if __name__ == '__main__':
    main()
