#!/usr/bin/env python3
"""Dessin pro du schéma d'implantation recalé sur les vues du gabarit MNI de l'application (v3.6.0).

Principe : on ne déforme jamais les données de l'app (électrodes, structures, coordonnées MNI) ; c'est la planche dessinée de
l'équipe qui est amenée dans l'espace MNI des vues de l'app, puis les données s'y placent par projection orthogonale.

Entrées (jamais dans le dépôt) : le PDF où l'auteur a tracé, de mêmes couleurs, des sillons repères sur le dessin pro (à
gauche) et sur la vue correspondante de l'app (à droite : vues 3D latérale, mésiale, inférieure du gabarit ; coupe sagittale MNI
x = −40 pour l'insula, réticule en y = −3,9, z = −1,4). Le dessin vectorisé de la planche (src/implant_sheet.js, v3.4.1,
repris de l'historique Git) est l'objet déformé.

Étapes, pour chaque vue :
  1. traits colorés extraits du PDF (ligne médiane de chaque ruban, rastérisé puis squelettisé), rangés par côté et couleur ;
  2. page → planche vectorisée : affine par ICP entre les pixels noirs du dessin de la page et ceux de la planche rastérisée ;
  3. page → MNI : vues 3D — affine par ICP du contour rouge sur le contour de la projection orthogonale du gabarit
     (tools/make_sheet_pro.mjs export) ; insula — réticule de la coupe et échelle cherchée par corrélation avec la coupe x = −40
     du T1 MNI (assets/template_t1.json) ;
  4. appariement des traits de même couleur (le plus proche après un premier calage affine), points correspondants à abscisse
     curviligne égale (contours : point le plus proche) ;
  5. spline de plaque mince régularisée planche → MNI (scipy RBFInterpolator), appliquée aux points du tracé vectorisé.
Sortie : JSON des tracés en MNI (lat, med, ins : y, z ; inf : |x|, y). Seule l'insula est gardée dans src/sheet_pro.js
(tools/make_sheet_ink.py) : les faces latérale, mésiale et inférieure sont dessinées directement depuis la surface du gabarit,
plus nettes qu'une planche déformée.

    node tools/make_sheet_pro.mjs export /tmp/vues.json
    python3 tools/make_sheet_pro.py <repères.pdf> <implant_sheet.js> /tmp/vues.json <sortie.json> [dossier de contrôle]
    python3 tools/make_sheet_ink.py /tmp/ink /tmp/ink/ink.json - <sortie.json>"""
import sys, os, re, json, base64, gzip, tempfile, subprocess
import numpy as np
import pymupdf as fitz
from PIL import Image, ImageDraw
from skimage.morphology import skeletonize
from scipy.spatial import cKDTree
from scipy.interpolate import RBFInterpolator
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nifti_min import nii_read

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PAGES = {1: 'lat', 2: 'med', 3: 'inf', 4: 'ins'}
COLORS = {'red': (0.91, 0.07, 0.14), 'yellow': (1.0, 0.76, 0.08), 'blue': (0.2, 0.8, 1.0), 'green': (0.4, 0.8, 0.0)}
Z = 4.0   # rendu des pages : px par point
K = 8.0   # rastérisation d'un trait coloré : px par point

# ligne médiane d'un trait coloré du PDF (ruban rempli) : rastérisé, squelette, tronçons sans barbes
def polys(d):
    """contours d'un ruban rempli (lignes et courbes de Bézier aplaties)"""
    out, cur = [], []
    for it in d['items']:
        if it[0] == 'l':
            a, b = it[1], it[2]
            if cur and (abs(cur[-1][0] - a.x) > 1e-3 or abs(cur[-1][1] - a.y) > 1e-3): out.append(cur); cur = []
            if not cur: cur.append((a.x, a.y))
            cur.append((b.x, b.y))
        elif it[0] == 'c':
            p0, p1, p2, p3 = it[1], it[2], it[3], it[4]
            if cur and (abs(cur[-1][0] - p0.x) > 1e-3 or abs(cur[-1][1] - p0.y) > 1e-3): out.append(cur); cur = []
            if not cur: cur.append((p0.x, p0.y))
            for t in np.linspace(0, 1, 8)[1:]:
                u = 1 - t; cur.append((u**3 * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t**3 * p3.x, u**3 * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t**3 * p3.y))
        elif it[0] == 're':
            r = it[1]; out.append([(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)])
    if cur: out.append(cur)
    return out

def centerline(d):
    r = d['rect']; x0, y0 = r.x0 - 2, r.y0 - 2; W, H = int((r.x1 - x0 + 2) * K) + 1, int((r.y1 - y0 + 2) * K) + 1
    im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im)
    for P in polys(d):
        if len(P) > 2: dr.polygon([((x - x0) * K, (y - y0) * K) for x, y in P], fill=255)
    m = np.array(im) > 127
    if m.sum() < 4: return None
    sk = skeletonize(m); ys, xs = np.nonzero(sk)
    if len(xs) < 3: return None
    idx = {(y, x): i for i, (y, x) in enumerate(zip(ys, xs))}
    nb = lambda i: [idx[(ys[i] + dy, xs[i] + dx)] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx) and (ys[i] + dy, xs[i] + dx) in idx]
    # tronçons du squelette : d'une extrémité ou d'un embranchement à l'autre (une boucle seule : son tour complet) ;
    # barbes (tronçon court qui finit en extrémité) retirées
    deg = [len(nb(i)) for i in range(len(xs))]; used = set(); chains = []
    key = lambda a, b: (min(a, b), max(a, b))
    def run(a, b):
        line = [a, b]; used.add(key(a, b)); prev, cur = a, b
        while deg[cur] == 2:
            nx = [j for j in nb(cur) if j != prev and key(cur, j) not in used]
            if not nx: break
            used.add(key(cur, nx[0])); prev, cur = cur, nx[0]; line.append(cur)
        return line
    for i in range(len(xs)):
        if deg[i] != 2:
            for j in nb(i):
                if key(i, j) not in used: chains.append(run(i, j))
    for i in range(len(xs)):
        for j in nb(i):
            if key(i, j) not in used: chains.append(run(i, j))
    spur = 3.0 * K
    keep = [c for c in chains if len(c) >= spur or (deg[c[0]] > 2 and deg[c[-1]] > 2)]
    if not keep: keep = [max(chains, key=len)]
    return [smooth_pts([(xs[i] / K + x0, ys[i] / K + y0) for i in c]) for c in keep]

def smooth_pts(pts):
    out = [pts[0]]
    for p in pts[1:]:
        if np.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= 0.5: out.append(p)
    if len(out) > 4:
        A = np.array(out); S = A.copy()
        for k in range(1, len(A) - 1): S[k] = (A[k - 1] + 2 * A[k] + A[k + 1]) / 4
        out = S.tolist()
    return [[round(x, 2), round(y, 2)] for x, y in out]


def color_of(c):
    if not c: return None
    best = min(COLORS, key=lambda k: sum((a - b) ** 2 for a, b in zip(c, COLORS[k])))
    return best if sum((a - b) ** 2 for a, b in zip(c, COLORS[best])) < 0.05 else None

def affine_fit(P, Q):
    A = np.c_[P, np.ones(len(P))]; M, *_ = np.linalg.lstsq(A, Q, rcond=None); return M   # Q ≈ [P 1] M
def apply(M, P): P = np.asarray(P, float); return np.c_[P, np.ones(len(P))] @ M
def bbox_affine(P, Q, sg=(1, 1)):
    """P (page ou planche, y vers le bas) → Q, axe par axe ; sg = signes (−1 : axe retourné, ex. y de la page → z du MNI)"""
    p0, p1, q0, q1 = P.min(0), P.max(0), Q.min(0), Q.max(0); s = (q1 - q0) / np.maximum(p1 - p0, 1e-9) * np.asarray(sg, float)
    c = (q0 + q1) / 2 - (p0 + p1) / 2 * s
    return np.array([[s[0], 0], [0, s[1]], [c[0], c[1]]])

def icp(P, Q, M, iters=40, start=0.06, floor=0.012, trim=None):
    """affine P → Q (nuages), départ M ; seuil de distance décroissant (fraction de la diagonale de Q)"""
    T = cKDTree(Q); diag = np.linalg.norm(Q.max(0) - Q.min(0)); thr = start * diag; err = None
    for _ in range(iters):
        X = apply(M, P); d, i = T.query(X); k = d < thr
        if trim: k &= d <= np.quantile(d, trim)
        if k.sum() < 12: break
        M = affine_fit(P[k], Q[i[k]]); err = float(np.sqrt((d[k] ** 2).mean())); thr = max(floor * diag, min(thr, 3.5 * err))
    return M, err

def dark_points(page, bbox, step=1):
    pix = page.get_pixmap(matrix=fitz.Matrix(Z, Z), clip=fitz.Rect(*bbox)); a = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3].astype(int)
    m = (a.max(2) < 110) & (a.max(2) - a.min(2) < 40); ys, xs = np.nonzero(m)
    return np.c_[bbox[0] + xs[::step] / Z, bbox[1] + ys[::step] / Z]

def sheet_points(d, W, H):
    with tempfile.TemporaryDirectory() as t:
        open(f'{t}/s.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W * 2}" height="{H * 2}"><path d="{d}" fill="#000"/></svg>')
        subprocess.run(['rsvg-convert', '-b', 'white', f'{t}/s.svg', '-o', f'{t}/s.png'], check=True)
        a = np.array(Image.open(f'{t}/s.png').convert('L')); ys, xs = np.nonzero(a < 128)
    return np.c_[xs / 2.0, ys / 2.0]

def resample(P, n):
    P = np.asarray(P, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    if L[-1] < 1e-9: return np.repeat(P[:1], n, 0)
    t = np.linspace(0, L[-1], n); return np.c_[np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])]
def length(P): P = np.asarray(P, float); return float(np.linalg.norm(np.diff(P, axis=0), axis=1).sum()) if len(P) > 1 else 0.0

def insula_page_to_mni(page, bbox, strokes_r, qc=None):
    """coupe sagittale MNI (x = −40) de l'app : réticule (y = −3,9 ; z = −1,4) et échelle par corrélation avec le T1 MNI"""
    pix = page.get_pixmap(matrix=fitz.Matrix(Z, Z), clip=fitz.Rect(*bbox)); a = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3].astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; gray = a.mean(2)
    # réticule bleu clair du panneau sagittal (au-dessus de la limite des panneaux du bas, près des traits)
    S = np.vstack([np.asarray(s) for s in strokes_r]); sx = (S[:, 0] - bbox[0]) * Z; sy = (S[:, 1] - bbox[1]) * Z
    # réticule : bleu pâle semi-transparent (b − r de +15 à +70), à distinguer des traits saturés de l'auteur
    cyan = (b - r > 15) & (b - r < 70) & (b - g < 40)
    top = int(sy.max() + 0.25 * (pix.h - sy.max())) if sy.max() < pix.h else pix.h
    sat = (a.max(2) - a.min(2)) > 90; cyan &= ~sat
    cols = cyan[:top].sum(0).astype(float); rows = cyan[:top].sum(1).astype(float)
    m = int(0.04 * pix.w); cols[:m] = cols[-m:] = 0; rows[:m] = 0
    cx = int(np.argmax(cols)); cy = int(np.argmax(rows))
    # T1 MNI à 1 mm, coupe x = −40
    tj = json.load(open(os.path.join(ROOT, 'assets', 'template_t1.json')))
    with tempfile.NamedTemporaryFile(suffix='.nii.gz', delete=False) as f: f.write(base64.b64decode(tj['t1'])); fn = f.name
    vol, A = nii_read(fn); os.unlink(fn); Ai = np.linalg.inv(A)
    colored = (a.max(2) - a.min(2)) > 25
    ys, xs = np.mgrid[0:top:3, 0:pix.w:3]; keep = ~colored[ys, xs]; ys, xs = ys[keep], xs[keep]; G = gray[ys, xs]
    def sample(k, dx=0, dy=0):
        yy = -3.9 - (xs - cx - dx) / k; zz = -1.4 - (ys - cy - dy) / k; V = Ai @ np.vstack([np.full_like(yy, -40.0), yy, zz, np.ones_like(yy)])
        i, j, l = np.round(V[0]).astype(int), np.round(V[1]).astype(int), np.round(V[2]).astype(int); ok = (i >= 0) & (j >= 0) & (l >= 0) & (i < vol.shape[0]) & (j < vol.shape[1]) & (l < vol.shape[2])
        out = np.full(len(yy), np.nan); out[ok] = vol[i[ok], j[ok], l[ok]]; return out
    def ncc(k, dx=0, dy=0):
        T = sample(k, dx, dy); m = ~np.isnan(T)
        if m.sum() < 500: return -1
        u, v = T[m] - T[m].mean(), G[m] - G[m].mean(); return float((u * v).sum() / np.sqrt((u * u).sum() * (v * v).sum() + 1e-9))
    ks = np.geomspace(2, 40, 120); sc = [ncc(k) for k in ks]; k0 = ks[int(np.argmax(sc))]
    for kk in np.linspace(k0 * 0.93, k0 * 1.07, 15):
        if ncc(kk) > ncc(k0): k0 = kk
    print(f'  insula : réticule ({cx}, {cy}) px, échelle {k0 / Z:.2f} pt/mm, corrélation {ncc(k0):.3f}')
    # page (pt) → MNI (y, z)
    return lambda P: np.c_[-3.9 - ((np.asarray(P)[:, 0] - bbox[0]) * Z - cx) / k0, -1.4 - ((np.asarray(P)[:, 1] - bbox[1]) * Z - cy) / k0]

def smooth(P, k=2):
    if len(P) < 2 * k + 2: return P
    Q = P.copy()
    for i in range(k, len(P) - k): Q[i] = P[i - k:i + k + 1].mean(0)
    return Q

def silhouette(page, bbox):
    """contour du cerveau sur la capture de l'app (fond sombre), traits colorés écartés puis comblés"""
    from scipy import ndimage as ndi
    pix = page.get_pixmap(matrix=fitz.Matrix(Z, Z), clip=fitz.Rect(*bbox)); a = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3].astype(int)
    m = (a.mean(2) > 55) & (a.max(2) - a.min(2) < 40); m = ndi.binary_closing(m, iterations=8)
    lab, n = ndi.label(m); m = lab == (np.argmax(np.bincount(lab.ravel())[1:]) + 1); m = ndi.binary_fill_holes(m)
    ys, xs = np.nonzero(m & ~ndi.binary_erosion(m)); return np.c_[bbox[0] + xs[::2] / Z, bbox[1] + ys[::2] / Z]

def path_xy(d): return [(float(x), float(y)) for x, y in re.findall(r'(-?\d*\.?\d+)[ ,](-?\d*\.?\d+)', d)]
def transform_path(d, f):
    toks = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d); out = []; nums = []
    def flush():
        P = np.array(nums, float).reshape(-1, 2); Q = f(P); out.extend(f'{q[0]:.2f} {q[1]:.2f}' for q in Q); nums.clear()
    for t in toks:
        if t.isalpha(): flush(); out.append(t)
        else: nums.append(t)
    flush(); return ' '.join(out).replace(' Z', 'Z')

def main(pdf, sheetjs, vuesjson, dst, qcdir=None):
    js = open(sheetjs, encoding='utf-8').read(); i0 = js.index('SV.ImplantSheet = ') + len('SV.ImplantSheet = '); SHEET = json.JSONDecoder().raw_decode(js[i0:])[0]
    VUES = json.load(open(vuesjson)); doc = fitz.open(pdf); res = {}
    for pn, key in PAGES.items():
        page = doc[pn]; imgs = sorted(page.get_image_info(), key=lambda i: (i['bbox'][0] + i['bbox'][2]) / 2)
        bl, br = imgs[0]['bbox'], imgs[-1]['bbox']
        inside = lambda c, bx: bx[0] <= np.mean([p[0] for p in c]) <= bx[2] and bx[1] <= np.mean([p[1] for p in c]) <= bx[3]
        L, R = [], []
        for d in page.get_drawings():
            col = color_of(d.get('fill')) or color_of(d.get('color'))
            if not col or d['rect'].width > 700: continue
            for c in centerline(d) or []:
                if len(c) < 3: continue
                (L if inside(c, bl) else R if inside(c, br) else []).append((col, np.asarray(c, float)))
        SG = (1, -1) if key == 'inf' else (-1, -1)
        V = SHEET[key]; print(key, len(L), 'traits sur le dessin,', len(R), 'sur la vue de l’app')
        # 2. page → planche vectorisée ; traits du dessin aimantés sur ses lignes noires (précision du dessin, pas de la souris)
        Pp = dark_points(page, bl, 2); Ps = sheet_points(V['d'], V['W'], V['H']); TS = cKDTree(Ps)
        ML, eL = icp(Pp, Ps, bbox_affine(Pp, Ps), trim=0.9); print(f'  dessin page → planche : erreur {eL:.2f} px de planche')
        def snap(P):
            d, i = TS.query(P); Q = P.copy(); k = d < 4; Q[k] = Ps[i[k]]; return smooth(Q)
        Ls = [(c, snap(apply(ML, s))) for c, s in L]
        # 3. page → MNI ; contour cible O (MNI)
        if key == 'ins':
            toM = insula_page_to_mni(page, br, [s for _, s in R]); Rs = [(c, toM(s)) for c, s in R]
            from scipy.spatial import ConvexHull
            Rr = np.vstack([s for c, s in Rs if c == 'red']); h = ConvexHull(Rr); O = Rr[np.r_[h.vertices, h.vertices[:1]]]
        else:
            O = np.asarray(VUES[key]['outline'], float); B = silhouette(page, br); Rr = np.vstack([t for c, t in R if c == 'red'])
            B = B[cKDTree(Rr).query(B)[0] < 14]
            M0, _ = icp(Rr, O, bbox_affine(Rr, O, SG)); MR, eR = icp(B, O, M0, start=0.03, trim=0.9); print(f'  silhouette de la vue de l’app → contour du gabarit : erreur {eR:.2f} mm')
            toM = lambda P, M=MR: apply(M, P); Rs = [(c, toM(s)) for c, s in R]
        Od = resample(O, max(200, int(length(O) / 0.4))); TO = cKDTree(Od)
        isOut = lambda r: key == 'ins' and True or TO.query(r)[0].mean() < 3.5
        # 4. premier calage affine planche → MNI (traits rouges), appariement par couleur
        Lr = np.vstack([s for c, s in Ls if c == 'red']); Rr2 = np.vstack([s for c, s in Rs if c == 'red'])
        C, eC = icp(Lr, Rr2, bbox_affine(Lr, Rr2, SG), start=0.08); print(f'  calage affine planche → MNI : erreur {eC:.2f} mm')
        pairs = []
        for col, s in Ls:
            sm = apply(C, s); ls = length(sm)
            if ls < 4: continue
            cand = [r for c, r in Rs if c == col]
            if not cand: continue
            def score(r):
                Tr = cKDTree(resample(r, max(10, int(length(r) / 1.5)))); Ts = cKDTree(resample(sm, max(10, int(ls / 1.5))))
                return 0.5 * (Tr.query(resample(sm, 30))[0].mean() + Ts.query(resample(r, 30))[0].mean())
            sc = [score(r) for r in cand]; j = int(np.argmin(sc)); r = cand[j]
            if sc[j] > 12: continue
            lr = length(r); out = col == 'red' and isOut(r)
            if not out and 0.6 < lr / ls < 1.6 and max(lr, ls) < 90:
                n = max(8, int(ls / 3)); a, b, b2 = resample(s, n), resample(r, n), resample(r[::-1], n)
                b = b if np.linalg.norm(apply(C, a) - b, axis=1).mean() <= np.linalg.norm(apply(C, a) - b2, axis=1).mean() else b2
                pairs.append(('arc', a, b))
            else:
                pairs.append(('near', resample(s, max(8, int(ls / 2))), resample(r, max(20, int(lr / 0.5))), out))
        if key == 'ins':
            # insula : enveloppe du dessin ↔ enveloppe de l'insula sur la coupe, à abscisse curviligne égale (formes voisines)
            from scipy.spatial import ConvexHull
            pairs = [pr for pr in pairs if not (pr[0] == 'near' and pr[3])]
            Lh = Lr[ConvexHull(Lr).vertices]; Rh = O[:-1]
            area = lambda P: 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
            LhM = apply(C, Lh)
            if np.sign(area(LhM)) != np.sign(area(Rh)): Lh, LhM = Lh[::-1], LhM[::-1]
            i0 = int(np.argmin(np.linalg.norm(LhM - Rh[0], axis=1))); Lh = np.roll(Lh, -i0, 0)
            n = 72; pairs.append(('arc', resample(np.r_[Lh, Lh[:1]], n + 1)[:-1], resample(np.r_[Rh, Rh[:1]], n + 1)[:-1]))
        # 5. spline de plaque mince régularisée planche → MNI, cibles des contours recalculées (3 passes)
        f = lambda P: apply(C, P); lam = {'ins': 1.5}.get(key, 0.5)
        for it in range(4):
            src, tgt = [], []
            for pr in pairs:
                if pr[0] == 'arc': src.append(pr[1]); tgt.append(pr[2]); continue
                _, a, rr, out = pr; X = f(a)
                if key == 'ins' and out: dd, ii = TO.query(X); k = dd < 10; src.append(a[k]); tgt.append(Od[ii[k]]); continue
                dd, ii = cKDTree(rr).query(X); T = rr[ii]
                if out:
                    d2, i2 = TO.query(T); T = np.where((d2 < 4)[:, None], Od[i2], T)
                k = dd < 8; src.append(a[k]); tgt.append(T[k])
            S, T = np.vstack(src), np.vstack(tgt)
            f = RBFInterpolator(S, T, kernel='thin_plate_spline', smoothing=float(len(S)) * lam)
        print(f'  {len(S)} points correspondants')
        g = np.mgrid[0:V['W']:6, 0:V['H']:6].reshape(2, -1).T.astype(float); h = 0.5
        J = np.linalg.det(np.stack([(f(g + [h, 0]) - f(g - [h, 0])) / (2 * h), (f(g + [0, h]) - f(g - [0, h])) / (2 * h)], 2)) * np.sign(np.linalg.det(C[:2]))
        inside = TS.query(g)[0] < 40
        resid = np.linalg.norm(f(S) - T, axis=1); print(f'  résidu médian {np.median(resid):.2f} mm, 90 % {np.quantile(resid, 0.9):.2f} mm ; plis {100 * (J[inside] <= 0).mean():.2f} % (dans le dessin)')
        res[key] = {'d': transform_path(V['d'], f)}
        if qcdir:
            os.makedirs(qcdir, exist_ok=True); O = np.asarray(VUES[key]['outline'], float)
            json.dump({'d': res[key]['d'], 'outline': O.tolist(), 'S': f(S).tolist(), 'T': T.tolist(), 'R': [[c, s.tolist()] for c, s in Rs]}, open(f'{qcdir}/{key}.json', 'w'))
    json.dump(res, open(dst, 'w')); print('écrit', dst)

if __name__ == '__main__':
    main(*sys.argv[1:6])
