#!/usr/bin/env python3
"""Planches 2D « au trait » du schéma d'implantation, tirées des surfaces du gabarit MNI de l'application (v3.6.0).

Ni planche recalée ni données déformées : chaque vue est la projection orthogonale du pial du gabarit, celle de brain_sheet.js
(mêmes coordonnées que la 3D), dessinée comme une planche d'anatomie :
  - contour : bord de la surface vue, lissé, en trait épais régulier ;
  - sillons : creux de la surface vue — profondeur lissée (convolution normalisée, σ ≈ 2 mm) moins profondeur —, ce qui
    assombrit aussi le rendu 3D ; squelette, tronçons courts et barbes retirés, lissage le long du trait ; encre à largeur
    variable (plus large au fond du creux) effilée aux extrémités libres (pas aux embranchements) ;
Les traits sont réunis en polygones (shapely) et écrits en MNI : faces latérale, mésiale, insula : (y, z) ; face inférieure :
(|x|, y) ; hémisphère gauche (le droit en miroir à l'affichage).
Insula : la vue de la surface (opercules retirés) garde la queue du planum temporale ; on reprend la planche de l'équipe
recalée sur la coupe sagittale MNI x = −40 (tools/make_sheet_pro.py), qui tombe sur les gyri du T1 du gabarit.

    node tools/make_sheet_ink.mjs export /tmp/ink
    python3 tools/make_sheet_pro.py <repères.pdf> <implant_sheet.js> <vues.json> /tmp/pro.json      (insula)
    python3 tools/make_sheet_ink.py /tmp/ink /tmp/ink/ink.json [dossier de contrôle | -] [/tmp/pro.json] [insula annotée.png] [faces annotées.png]
Annotations de l'auteur sur des captures, hors du dépôt : insula (traits à garder en vert) ; faces latérale et mésiale (une
capture, latérale au-dessus : traits à ajouter en vert, croix rouges sur les traits à retirer).
    node tools/make_sheet_ink.mjs write /tmp/ink/ink.json"""
import sys, os, json
import numpy as np
from scipy import ndimage as ndi
from skimage.morphology import skeletonize, disk
from skimage.measure import find_contours
from shapely.geometry import Polygon, LineString, MultiPolygon
from shapely.ops import unary_union
from shapely.geometry.polygon import orient

# réglages par vue (mm) : σ du creux, seuil du creux, longueur minimale d'un trait, largeur d'encre min / max, contour
CFG = {   # échelles des vallées (mm), centiles bas / haut de l'hystérésis, longueur minimale d'un trait, encre min / max et pente, contour, bande au bord
    'lat': dict(scales=(1.2, 2.0), lo=81, hi=93, minlen=9, w0=0.55, w1=1.5, k=0.25, out=1.35, band=1.0),
    'med': dict(scales=(1.2, 2.0), lo=83, hi=94, minlen=9, w0=0.55, w1=1.5, k=0.25, out=1.35, band=1.0),
    'inf': dict(scales=(1.2, 2.0), lo=78, hi=91, minlen=8, w0=0.55, w1=1.5, k=0.25, out=1.35, band=1.0),
}

def chains_of(sk):
    """tronçons d'un squelette : (indices des pixels, degré du début, degré de la fin)"""
    ys, xs = np.nonzero(sk); idx = {(y, x): i for i, (y, x) in enumerate(zip(ys, xs))}
    nb = [[idx[(ys[i] + dy, xs[i] + dx)] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx) and (ys[i] + dy, xs[i] + dx) in idx] for i in range(len(xs))]
    deg = [len(n) for n in nb]; used = set(); key = lambda a, b: (min(a, b), max(a, b)); out = []
    def run(a, b):
        line = [a, b]; used.add(key(a, b)); prev, cur = a, b
        while deg[cur] == 2:
            nx = [j for j in nb[cur] if j != prev and key(cur, j) not in used]
            if not nx: break
            used.add(key(cur, nx[0])); prev, cur = cur, nx[0]; line.append(cur)
        return line
    for i in range(len(xs)):
        if deg[i] != 2:
            for j in nb[i]:
                if key(i, j) not in used: out.append(run(i, j))
    for i in range(len(xs)):
        for j in nb[i]:
            if key(i, j) not in used: out.append(run(i, j))
    return [(np.c_[xs[c], ys[c]].astype(float), deg[c[0]], deg[c[-1]]) for c in out]

def resample(P, step):
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    if L[-1] < step: return P[[0, -1]] if len(P) > 1 else P
    t = np.linspace(0, L[-1], max(2, int(L[-1] / step) + 1)); return np.c_[np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])]

def smooth1(P, sg, fix=True):
    if len(P) < 4: return P
    Q = np.c_[ndi.gaussian_filter1d(P[:, 0], sg, mode='nearest'), ndi.gaussian_filter1d(P[:, 1], sg, mode='nearest')]
    if fix: Q[0], Q[-1] = P[0], P[-1]
    return Q

def ribbon(P, w):
    """polygone d'un trait de largeur variable w (mêmes unités que P)"""
    T = np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9); N = np.c_[-T[:, 1], T[:, 0]]
    A, B = P + N * (w[:, None] / 2), P - N * (w[:, None] / 2)
    g = Polygon(np.r_[A, B[::-1]]).buffer(0)
    caps = [LineString([P[0], P[0]]).buffer(w[0] / 2) if w[0] > 0.05 else None, LineString([P[-1], P[-1]]).buffer(w[-1] / 2) if w[-1] > 0.05 else None]
    return unary_union([g] + [c for c in caps if c is not None and not c.is_empty])

def regularize(d, qc=None, S=20.0, wl=0.36, wo=0.8, annot=None):
    """trait « vectoriel » d'un dessin rempli (MNI : a, b) : lignes du dessin gardées (squelette), barbes et éclats retirés,
    lissées, ré-encrées à largeur régulière — plus épaisse sur le pourtour —, effilées aux bouts libres.
    annot : capture du dessin où l'auteur a repassé en vert les traits à garder ; capture calée sur le dessin (affine par ICP
    des traits noirs), seuls les traits longés par le vert sont gardés ; un trait vert entre deux traits noirs (sillon dessiné
    en double) devient un seul trait, au milieu"""
    import re, subprocess, tempfile
    from PIL import Image
    q = np.array([float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', d)]).reshape(-1, 2); a0, b0 = q.min(0) - 3; a1, b1 = q.max(0) + 3
    W, H = int((a1 - a0) * S) + 1, int((b1 - b0) * S) + 1
    dp = re.sub(r'(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)', lambda m: f'{(a1 - float(m.group(1))) * S:.1f} {(b1 - float(m.group(2))) * S:.1f}', d)
    with tempfile.TemporaryDirectory() as t:
        open(f'{t}/i.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><rect width="100%" height="100%" fill="#fff"/><path d="{dp}" fill="#000" stroke="#000" stroke-width="{0.08 * S:.1f}"/></svg>')
        subprocess.run(['rsvg-convert', f'{t}/i.svg', '-o', f'{t}/i.png'], check=True); ink = np.array(Image.open(f'{t}/i.png').convert('L')) < 128
    region = ndi.binary_fill_holes(ndi.binary_closing(np.pad(ink, 90), structure=disk(int(3.5 * S))))[90:-90, 90:-90]
    edge = ndi.distance_transform_edt(region)   # distance au pourtour (px)
    sk = skeletonize(ndi.binary_closing(ink, structure=disk(2)))
    for _ in range(3):
        kill = np.zeros_like(sk)
        for P, e0, e1 in chains_of(sk):
            L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
            if (e0 == 1) != (e1 == 1) and L < 1.6 * S:
                for x, y in P.astype(int)[(1 if e0 > 2 else 0):(len(P) - 1 if e1 > 2 else len(P))]: kill[y, x] = True
        sk = skeletonize(sk & ~kill)
    comp, _ = ndi.label(sk, structure=np.ones((3, 3))); clen = ndi.sum(sk, comp, index=np.arange(1, comp.max() + 1))
    polys = []; chains = chains_of(sk)
    if annot:
        return regularize_annot(d, qc, S, wl, wo, annot, ink, region, edge, sk, chains, comp, clen, a1, b1, W, H, dp)
    for P, e0, e1 in chains:
        if clen[comp[int(P[0, 1]), int(P[0, 0])] - 1] < 2.5 * S: continue
        Q = smooth1(resample(P, 0.25 * S), 4.0, fix=False)
        if e0 > 2: Q[0] = P[0]
        if e1 > 2: Q[-1] = P[-1]
        if len(Q) < 2: continue
        de = ndi.map_coordinates(edge, [Q[:, 1], Q[:, 0]], order=1) / S
        w = np.where(de < 0.9, wo, wl) * S; w = ndi.gaussian_filter1d(w.astype(float), 4, mode='nearest')
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))] / S; tl = min(2.5, 0.3 * L[-1]); tp = np.ones(len(Q))
        if e0 == 1: tp = np.minimum(tp, np.clip(L / tl, 0.2, 1) ** 0.7)
        if e1 == 1: tp = np.minimum(tp, np.clip((L[-1] - L) / tl, 0.2, 1) ** 0.7)
        polys.append(ribbon(Q, w * tp))
    G = unary_union(polys).simplify(0.03 * S); G = G if isinstance(G, MultiPolygon) else MultiPolygon([G])
    parts = []
    for g in G.geoms:
        g = orient(g, 1.0)
        for ring in [g.exterior] + list(g.interiors):
            R = np.asarray(ring.coords)[:-1]; Q = np.c_[a1 - R[:, 0] / S, b1 - R[:, 1] / S]
            if len(Q) >= 3: parts.append('M' + ' '.join(f'{x:.2f} {y:.2f}' for x, y in Q) + 'Z')
    if qc:
        os.makedirs(qc, exist_ok=True)
        dpx = ''.join('M' + ' '.join(f'{x:.1f} {y:.1f}' for x, y in np.asarray(r.coords)[:-1]) + 'Z' for g in G.geoms for r in [orient(g, 1.0).exterior] + list(orient(g, 1.0).interiors))
        open(f'{qc}/ins.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><rect width="100%" height="100%" fill="#fff"/><path d="{dpx}" fill="#1b1d21"/></svg>'); subprocess.run(['rsvg-convert', f'{qc}/ins.svg', '-o', f'{qc}/ins.png'])
        open(f'{qc}/ins0.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><rect width="100%" height="100%" fill="#fff"/><path d="{dp}" fill="#1b1d21"/></svg>'); subprocess.run(['rsvg-convert', f'{qc}/ins0.svg', '-o', f'{qc}/ins0.png'])
    print(f'ins : trait régularisé, {len(parts)} anneaux')
    return ''.join(parts)

def affine_fit(P, Q):
    M, *_ = np.linalg.lstsq(np.c_[P, np.ones(len(P))], Q, rcond=None); return M
def aff(M, P): return np.c_[P, np.ones(len(P))] @ M
def icp(P, Q, M, iters=60, trim=0.85):
    from scipy.spatial import cKDTree
    T = cKDTree(Q); err = None
    for _ in range(iters):
        dd, ii = T.query(aff(M, P)); k = dd <= np.quantile(dd, trim); M = affine_fit(P[k], Q[ii[k]]); err = float(np.sqrt((dd[k] ** 2).mean()))
    return M, err

def emit(G, a1, b1, S):
    G = G if isinstance(G, MultiPolygon) else MultiPolygon([G]); parts = []
    for g in G.geoms:
        g = orient(g, 1.0)
        for ring in [g.exterior] + list(g.interiors):
            R = np.asarray(ring.coords)[:-1]; Q = np.c_[a1 - R[:, 0] / S, b1 - R[:, 1] / S]
            if len(Q) >= 3: parts.append('M' + ' '.join(f'{x:.2f} {y:.2f}' for x, y in Q) + 'Z')
    return parts, G

def regularize_annot(d, qc, S, wl, wo, annot, ink, region, edge, sk, chains, comp, clen, a1, b1, W, H, dp):
    from PIL import Image
    from scipy.spatial import cKDTree
    im = np.array(Image.open(annot).convert('RGB')).astype(int); r, g, b = im[..., 0], im[..., 1], im[..., 2]
    green = (g > 150) & (r < 140) & (b < 120); black = (im.max(2) < 90) & ~ndi.binary_dilation(green, iterations=2)
    # capture → dessin (px à S px/mm) : affine par ICP des squelettes noirs, départ par les boîtes englobantes
    yb, xb = np.nonzero(skeletonize(black)); Pb = np.c_[xb, yb].astype(float); ys, xs = np.nonzero(sk); Ps = np.c_[xs, ys].astype(float)
    s0 = (Ps.max(0) - Ps.min(0)) / (Pb.max(0) - Pb.min(0)); M0 = np.array([[s0[0], 0], [0, s0[1]], list(Ps.min(0) - Pb.min(0) * s0)])
    M, e = icp(Pb, Ps, M0); print(f'  insula : capture annotée calée sur le dessin, erreur {e / S:.2f} mm')
    yg, xg = np.nonzero(skeletonize(ndi.binary_closing(green, iterations=2))); Pg = aff(M, np.c_[xg, yg].astype(float))
    gm = np.zeros((H, W), bool); ok = (Pg[:, 0] >= 0) & (Pg[:, 0] < W) & (Pg[:, 1] >= 0) & (Pg[:, 1] < H); gm[Pg[ok, 1].astype(int), Pg[ok, 0].astype(int)] = True
    gm = skeletonize(ndi.binary_closing(ndi.binary_dilation(gm, structure=disk(int(0.35 * S))), structure=disk(int(0.4 * S))))
    Tb = cKDTree(Ps); polys = []
    for P, e0, e1 in chains_of(gm):
        if len(P) < 1.5 * S: continue
        Q = smooth1(resample(P, 0.25 * S), 6.0, fix=False); out = []
        for q in Q:
            # trait noir le plus proche ; s'il y en a un autre de l'autre côté (double trait), le milieu ; sinon aimanté s'il est près
            idx = Tb.query_ball_point(q, 1.6 * S)
            if not idx: out.append(q); continue
            C = Ps[idx]; dd = np.linalg.norm(C - q, axis=1); p1 = C[np.argmin(dd)]; v = p1 - q
            opp = C[(C - q) @ v < -0.1 * S * np.linalg.norm(v) if np.linalg.norm(v) > 1e-6 else np.zeros(len(C), bool)]
            if len(opp) and np.linalg.norm(v) < 1.2 * S: p2 = opp[np.argmin(np.linalg.norm(opp - q, axis=1))]; out.append((p1 + p2) / 2)
            elif np.linalg.norm(v) < 0.9 * S: out.append(p1)
            else: out.append(q)
        Q = smooth1(np.asarray(out), 5.0, fix=False)
        if e0 == 1 and e1 == 1 and len(P) < 3 * S: continue
        # embranchements : bout prolongé le long de sa tangente (les tronçons se rejoignent sans brèche)
        for end, e in ((0, e0), (-1, e1)):
            if e > 2 or np.linalg.norm(P[end] - Q[end]) > 0.3 * S:
                j = 1 if end == 0 else -2; t = Q[end] - Q[j]; t /= max(np.linalg.norm(t), 1e-9)
                ext = Q[end] + t * 0.7 * S; Q = np.r_[ext[None], Q] if end == 0 else np.r_[Q, ext[None]]
        de = ndi.map_coordinates(edge, [Q[:, 1], Q[:, 0]], order=1) / S
        w = ndi.gaussian_filter1d(np.where(de < 0.9, wo, wl) * S, 6, mode='nearest')
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))] / S; tl = min(2.5, 0.3 * L[-1]); tp = np.ones(len(Q))
        if e0 == 1 and de[0] > 0.9: tp = np.minimum(tp, np.clip(L / tl, 0.25, 1) ** 0.7)
        if e1 == 1 and de[-1] > 0.9: tp = np.minimum(tp, np.clip((L[-1] - L) / tl, 0.25, 1) ** 0.7)
        polys.append(ribbon(Q, w * tp))
    G = unary_union(polys).simplify(0.03 * S); parts, G = emit(G, a1, b1, S)
    if qc:
        import subprocess; os.makedirs(qc, exist_ok=True)
        dpx = ''.join('M' + ' '.join(f'{x:.1f} {y:.1f}' for x, y in np.asarray(rr.coords)[:-1]) + 'Z' for gg in G.geoms for rr in [orient(gg, 1.0).exterior] + list(orient(gg, 1.0).interiors))
        open(f'{qc}/ins.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><rect width="100%" height="100%" fill="#fff"/><path d="{dp}" fill="#c33" fill-opacity="0.35"/><path d="{dpx}" fill="#1b1d21"/></svg>'); subprocess.run(['rsvg-convert', f'{qc}/ins.svg', '-o', f'{qc}/ins.png'])
    print(f'ins : trait régularisé d’après l’annotation, {len(parts)} anneaux')
    return ''.join(parts)

def panels(im):
    """bandes horizontales d'une capture qui contiennent un dessin (lignes sombres), de haut en bas"""
    dark = (im.max(2) < 90).sum(1) > 0; segs = []; y = 0
    while y < len(dark):
        if dark[y]:
            y0 = y
            while y < len(dark) and (dark[y] or dark[y:y + 15].any()): y += 1
            segs.append((y0, y))
        y += 1
    segs = sorted(sorted(segs, key=lambda t: t[1] - t[0])[-2:])
    return segs

def faces_annot(key, polys, path, crev, vis, cov, c, s, W, H):
    """annotation de l'auteur sur une capture des faces (latérale en haut, mésiale en bas) : croix rouges = trait retiré,
    vert = trait ajouté (aimanté sur une vallée de la surface s'il y en a une près, pas redoublé là où un trait existe)"""
    from PIL import Image, ImageDraw
    from scipy.spatial import cKDTree
    im = np.array(Image.open(path).convert('RGB')).astype(int); y0, y1 = panels(im)[0 if key == 'lat' else 1]; im = im[y0:y1]
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    green = (g > 150) & (r < 150) & (b < 120); red = (r > 190) & (g < 110) & (b < 110)
    black = (im.max(2) < 90) & ~ndi.binary_dilation(green | red, iterations=2)
    def raster(geoms):
        # chaque polygone à trous (contour) dans sa propre image : son trou n'efface pas les traits déjà posés
        I = Image.new('L', (W, H), 0); D = ImageDraw.Draw(I); out = np.zeros((H, W), bool)
        for gg in geoms:
            for p in (gg.geoms if hasattr(gg, 'geoms') else [gg]):
                if p.is_empty: continue
                if not p.interiors: D.polygon([tuple(q) for q in np.asarray(p.exterior.coords)], fill=255); continue
                J = Image.new('L', (W, H), 0); DJ = ImageDraw.Draw(J); DJ.polygon([tuple(q) for q in np.asarray(p.exterior.coords)], fill=255)
                for h in p.interiors: DJ.polygon([tuple(q) for q in np.asarray(h.coords)], fill=0)
                out |= np.array(J) > 0
        return np.ascontiguousarray(out | (np.array(I) > 0))
    mine = raster([gg for _, gg in polys]); ys, xs = np.nonzero(skeletonize(mine)); Ps = np.c_[xs, ys].astype(float)
    yb, xb = np.nonzero(skeletonize(black)); Pb = np.c_[xb, yb].astype(float)
    s0 = (Ps.max(0) - Ps.min(0)) / (Pb.max(0) - Pb.min(0)); M0 = np.array([[s0[0], 0], [0, s0[1]], list(Ps.min(0) - Pb.min(0) * s0)])
    M, e = icp(Pb, Ps, M0); print(f'  {key} : capture annotée calée sur le dessin, erreur {e / s:.2f} mm')
    # croix rouges : traits retirés (jamais le contour)
    lab, n = ndi.label(ndi.binary_dilation(red, iterations=2)); X = aff(M, np.array(ndi.center_of_mass(red, lab, range(1, n + 1)))[:, ::-1]) if n else np.zeros((0, 2))
    from shapely.geometry import Point
    keep = [(k, gg) for k, gg in polys if k == 'out' or not any(gg.distance(Point(*x)) < 1.8 * s for x in X)]
    # éperons orphelins : petit trait qui touchait un trait retiré
    gone = [gg for k, gg in polys if not any(gg is g2 for _, g2 in keep)]
    if gone:
        Ug = unary_union(gone); keep = [(k, gg) for k, gg in keep if k == 'out' or not (gg.distance(Ug) < 0.4 * s and gg.length < 14 * s)]
    print(f'  {key} : {len(X)} croix, {len(polys) - len(keep)} traits retirés')
    # vert : traits ajoutés
    yg, xg = np.nonzero(skeletonize(ndi.binary_closing(green, iterations=2))); Pg = aff(M, np.c_[xg, yg].astype(float))
    gm = np.zeros((H, W), bool); ok = (Pg[:, 0] >= 0) & (Pg[:, 0] < W) & (Pg[:, 1] >= 0) & (Pg[:, 1] < H); gm[Pg[ok, 1].astype(int), Pg[ok, 0].astype(int)] = True
    gm = skeletonize(ndi.binary_closing(ndi.binary_dilation(gm, structure=disk(int(0.5 * s))), structure=disk(int(0.6 * s))))
    cand = skeletonize((crev > np.percentile(crev[vis], 60)) & ndi.binary_erosion(cov, iterations=int(0.6 * s))); yc, xc = np.nonzero(cand); Tc = cKDTree(np.c_[xc, yc])
    E = raster([gg for _, gg in keep]); Ed = ndi.distance_transform_edt(~E) / s   # mm au trait existant le plus proche
    nadd = 0
    for P, e0, e1 in chains_of(gm):
        if len(P) < 3 * s: continue
        Q = smooth1(resample(P, 0.5 * s), 6.0, fix=False); dd, ii = Tc.query(Q)
        Q = np.where((dd < 1.2 * s)[:, None], np.c_[xc[ii], yc[ii]], Q); Q = smooth1(Q, 4.0, fix=False)
        near = ndi.map_coordinates(Ed, [Q[:, 1], Q[:, 0]], order=1) < 0.9
        # un trait vert n'est coupé que là où il longe un trait existant sur plus de 4 mm (pas de tirets)
        i = 0
        while i < len(near):
            if not near[i]: i += 1; continue
            j = i
            while j < len(near) and near[j]: j += 1
            if (j - i) * 0.5 < 4.0: near[i:j] = False
            i = j
        # tronçons hors des traits existants, chacun prolongé d'un point dans le trait qu'il rejoint
        i = 0
        while i < len(Q):
            if near[i]: i += 1; continue
            j = i
            while j < len(Q) and not near[j]: j += 1
            a, z = max(0, i - 1), min(len(Q), j + 1); R = Q[a:z]
            if len(R) >= 2 and np.linalg.norm(np.diff(R, axis=0), axis=1).sum() >= 2.5 * s:
                v = ndi.map_coordinates(crev, [R[:, 1], R[:, 0]], order=1)
                w = np.maximum(np.clip(c['w0'] + c['k'] * (v - c['thr']), c['w0'], c['w1']), c['w0'] + 0.45 * (c['w1'] - c['w0']))   # épaisseur des sillons voisins
                w = ndi.gaussian_filter1d(w, 3, mode='nearest')
                L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=1))] / s; tl = min(3.0, 0.3 * L[-1]); tp = np.ones(len(R))
                if a == i: tp = np.minimum(tp, np.clip(L / tl, 0.05, 1) ** 0.8)
                if z == j: tp = np.minimum(tp, np.clip((L[-1] - L) / tl, 0.05, 1) ** 0.8)
                keep.append(('add', ribbon(R, w * tp * s))); nadd += 1
            i = j
    print(f'  {key} : {nadd} traits ajoutés')
    if os.environ.get('INK_QC'):
        import subprocess
        def dd(gs): return ''.join('M' + ' '.join(f'{x:.1f} {y:.1f}' for x, y in np.asarray(r.coords)[:-1]) + 'Z' for g in gs for p in (g.geoms if hasattr(g, 'geoms') else [g]) for r in [orient(p, 1.0).exterior] + list(orient(p, 1.0).interiors))
        rem = [gg for k, gg in polys if not any(gg is g2 for _, g2 in keep)]
        f = os.environ['INK_QC'] + f'/annot_{key}'
        open(f + '.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W // 2}" height="{H // 2}"><rect width="100%" height="100%" fill="#fff"/><path d="{dd([g for k, g in keep if k != "add"])}" fill="#222"/><path d="{dd(rem)}" fill="#e00"/><path d="{dd([g for k, g in keep if k == "add"])}" fill="#1a1"/></svg>')
        subprocess.run(['rsvg-convert', f + '.svg', '-o', f + '.png'])
    return keep

def main(src, dst, qc=None, ins=None, annot=None, faces=None):
    meta = json.load(open(os.path.join(src, 'meta.json'))); res = {}
    if ins: res['ins'] = {'d': regularize(json.load(open(ins))['ins']['d'], qc, annot=annot)}   # insula : planche de l'équipe recalée (make_sheet_pro.py), trait régularisé
    for key, M in meta.items():
        if key not in CFG: continue
        c = CFG[key]; W, H, s, box = M['W'], M['H'], M['s'], M['box']
        dep = np.fromfile(os.path.join(src, key + '_dep.f32'), np.float32).reshape(H, W)
        cov = ndi.binary_fill_holes(dep > -1e8); cov = ndi.binary_opening(cov, iterations=2)
        lab, n = ndi.label(cov); cov = lab == (np.argmax(np.bincount(lab.ravel())[1:]) + 1) if n else cov
        # vallées de la profondeur vue : plus grande valeur propre de la hessienne (σ 1,2 et 2 mm, normalisée) — un sillon est
        # concave à travers, la silhouette convexe (ignorée) ; fond comblé par la valeur la plus proche
        from skimage.feature import hessian_matrix, hessian_matrix_eigvals
        vis = dep > -1e8; ii = ndi.distance_transform_edt(~vis, return_distances=False, return_indices=True); D = dep[ii[0], ii[1]].astype(float)
        crev = 0
        for sg in c['scales']:
            l1, _ = hessian_matrix_eigvals(hessian_matrix(D, sigma=sg * s, order='rc', use_gaussian_derivatives=True)); crev = np.maximum(crev, np.maximum(l1, 0) * (sg * s) ** 2)
        crev = np.where(vis, crev, 0); thr = np.percentile(crev[vis], c['lo']); c = dict(c, thr=thr)
        inner = ndi.binary_erosion(cov, iterations=int(c['band'] * s))
        # hystérésis : graines au-dessus du centile haut, prolongées le long de la vallée jusqu'au centile bas
        from skimage.filters import apply_hysteresis_threshold
        ink = apply_hysteresis_threshold(np.where(inner, crev, 0), thr, np.percentile(crev[vis], c['hi']))
        ink = ndi.binary_closing(ink, iterations=2)
        sk = skeletonize(ink)
        # tronçons : barbes (bout libre court) retirées en deux passes, puis tronçons trop courts
        for _ in range(2):
            ch = chains_of(sk); kill = np.zeros_like(sk)
            for P, d0, d1 in ch:
                L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
                if (d0 == 1) != (d1 == 1) and L < 3.0 * s:
                    for x, y in P.astype(int)[(1 if d0 > 2 else 0):(len(P) - 1 if d1 > 2 else len(P))]: kill[y, x] = True
            sk = skeletonize(sk & ~kill)
        polys = []; nstroke = 0
        # longueur d'un trait = longueur de sa composante (tronçons reliés) : un petit sillon isolé est retiré, une branche gardée
        comp, _ = ndi.label(sk, structure=np.ones((3, 3)))
        clen = ndi.sum(sk, comp, index=np.arange(1, comp.max() + 1))
        for P, d0, d1 in chains_of(sk):
            ci = comp[int(P[0, 1]), int(P[0, 0])]
            if clen[ci - 1] < c['minlen'] * s * 0.9: continue
            Q = smooth1(resample(P, 0.5 * s), 4.0, fix=False)
            if len(Q) < 2: continue
            if d0 > 2: Q[0] = P[0]
            if d1 > 2: Q[-1] = P[-1]
            v = ndi.map_coordinates(crev, [Q[:, 1], Q[:, 0]], order=1)
            w = np.clip(c['w0'] + c['k'] * (v - c['thr']), c['w0'], c['w1']); w = ndi.gaussian_filter1d(w, 3, mode='nearest')
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))] / s; tl = min(4.0, 0.3 * L[-1])
            tp = np.ones_like(w)
            if d0 == 1: tp = np.minimum(tp, np.clip(L / tl, 0, 1) ** 0.8)
            if d1 == 1: tp = np.minimum(tp, np.clip((L[-1] - L) / tl, 0, 1) ** 0.8)
            polys.append(('sulc', ribbon(Q, np.maximum(w * tp, 0.02) * s))); nstroke += 1
        # contour : bord lissé de la surface vue, trait régulier
        cs = find_contours(ndi.gaussian_filter(cov.astype(float), 0.9 * s), 0.5)
        O = max(cs, key=len)[:, ::-1]; O = smooth1(resample(O, 0.5 * s), 1.5, fix=False)
        Po = Polygon(O).buffer(0); w = c['out'] * s
        polys.append(('out', Po.buffer(w / 2, join_style=1).difference(Po.buffer(-w / 2, join_style=1))))
        # mur médian (face mésiale) : corps calleux et thalamus (grandes courbes fermées centrales de brain_sheet.js, volume
        # d'étiquettes à 2 mm), fortement lissés
        for l in M.get('wall', []):
            Pm = np.asarray(l, float)
            if len(Pm) < 8 or abs(Pm[:, 1].mean()) > 40 or np.linalg.norm(np.diff(Pm, axis=0), axis=1).sum() < 60: continue
            Px = resample(np.c_[(box['a1'] - Pm[:, 0]) * s, (box['b1'] - Pm[:, 1]) * s], 0.5 * s)
            Px = np.c_[ndi.gaussian_filter1d(Px[:, 0], 7, mode='wrap'), ndi.gaussian_filter1d(Px[:, 1], 7, mode='wrap')]
            polys.append(('wall', LineString(np.r_[Px, Px[:1]]).buffer(c['w0'] * 1.2 * s / 2, cap_style=1, join_style=1)))
        if faces and key in ('lat', 'med'): polys = faces_annot(key, polys, faces, crev, vis, cov, c, s, W, H)
        G = unary_union([g for _, g in polys]).simplify(0.04 * s); G = G if isinstance(G, MultiPolygon) else MultiPolygon([G]) if not G.is_empty else MultiPolygon()
        # px → MNI (vue gauche) : lat, med, ins : y = a1 − u/s, z = b1 − v/s ; inf : |x| = a0 + u/s, y = b1 − v/s
        toM = (lambda P: np.c_[box['a0'] + P[:, 0] / s, box['b1'] - P[:, 1] / s]) if key == 'inf' else (lambda P: np.c_[box['a1'] - P[:, 0] / s, box['b1'] - P[:, 1] / s])
        parts = []
        for g in G.geoms:
            g = orient(g, 1.0)
            for ring in [g.exterior] + list(g.interiors):
                Q = toM(np.asarray(ring.coords)[:-1])
                if len(Q) >= 3: parts.append('M' + ' '.join(f'{x:.2f} {y:.2f}' for x, y in Q) + 'Z')
        res[key] = {'d': ''.join(parts)}
        print(f'{key} : {nstroke} traits, {len(parts)} anneaux, {len(res[key]["d"]) / 1024:.0f} ko')
        if qc:
            os.makedirs(qc, exist_ok=True); import subprocess
            dpx = ''.join('M' + ' '.join(f'{x:.1f} {y:.1f}' for x, y in np.asarray(r.coords)[:-1]) + 'Z' for g in G.geoms for r in [orient(g, 1.0).exterior] + list(orient(g, 1.0).interiors))
            open(f'{qc}/{key}.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W // 2}" height="{H // 2}"><rect width="100%" height="100%" fill="#fff"/><path d="{dpx}" fill="#1b1d21"/></svg>')
            subprocess.run(['rsvg-convert', f'{qc}/{key}.svg', '-o', f'{qc}/{key}.png'])
    json.dump(res, open(dst, 'w')); print('écrit', dst)

if __name__ == '__main__':
    a = sys.argv[1:]; main(a[0], a[1], a[2] if len(a) > 2 and a[2] != '-' else None, a[3] if len(a) > 3 else None, a[4] if len(a) > 4 else None, a[5] if len(a) > 5 else None)
