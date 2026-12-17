/* EpiScope — brain_sheet.js (v3.6.0) : planches 2D au trait tirées des surfaces du gabarit MNI (même coordonnées que la 3D).
 *
 * Remplace la planche dessinée et sa projection de Talairach recalée (déformations, trajectoires courbes) : chaque vue est
 * une projection orthogonale du pial du gabarit (MNI ICBM 152 2009b, assets/brain_meshes.json), rastérisée avec un tampon de
 * profondeur (seule la surface vue est dessinée), puis vectorisée :
 *   - contour : bord de la surface vue (carrés marchants sur la couverture lissée) ;
 *   - sillons et plis : une ligne par sillon — squelette (Zhang et Suen) de la bande visible où la profondeur sulcale est
 *     forte, des creux de la surface vue et des ruptures de profondeur (un pli en masque un autre), courtes barbes retirées, lissé et simplifié (Ramer-Douglas-Peucker) ;
 *   - mur médian (face mésiale) : corps calleux, fornix, thalamus, d'après le volume d'étiquettes du gabarit (o.labelAt) ;
 *   - sillons nommés (o.lines) : axe de la région VEP d'un sillon projetée entière (cachée au fond du sillon), ou frontière
 *     entre deux ensembles de régions vues ;
 *   - insula : schéma (triangle arrondi du sillon circulaire, limen antéro-inférieur, 3 gyri courts et 2 gyri longs) calé sur
 *     l'emprise de l'insula du gabarit sans la queue du planum temporale ; sillon central placé à la part des gyri courts ;
 *   - structures profondes (o.subs, ex. amygdale et hippocampes) : silhouettes, pour la face latérale en transparence.
 *   - o.pro (src/sheet_pro.js) : planche au trait de la vue (tracé rempli, en MNI : tools/make_sheet_ink.py) ; elle remplace
 *     le dessin calculé (contour, sillons, mur médian, insula), projetée comme le reste (rien n'est déformé de l'app) ;
 *   - o.ghost : second tracé rempli en MNI dessiné en filigrane (insula sur la face latérale), sans effet sur le cadre ;
 *   - o.raw : tampons de profondeur et de sulc de la vue (outils hors ligne).
 * Vues : 'lat' (de dehors), 'med' (de dedans, en miroir : antérieur du même côté que la latérale), 'ins' (insula de dehors),
 * 'inf' (d'en bas, antérieur en haut, ligne médiane du côté de l'autre hémisphère). Hémisphère gauche : antérieur à gauche.
 * Résultat : { key, W, H, s, uv(p) → [u, v] (px), depth(u, v) (profondeur vue, mm, vers l'observateur), enter(a, b) (point où le
 * segment a → b passe sous la surface vue, en px), paths: { outline, sulci, wall, ins, pro, ghost, deep: [{ index, name, d }] } }.
 * Sans DOM (testable sous Node) ; calcul unique par hémisphère et par vue (cache). */
(function (factory) {
  const G = typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {});
  factory(G);
})(function (SV) {
  'use strict';
  const cache = new WeakMap();

  /** projection d'une vue : u, v (px) et profondeur vers l'observateur (mm) d'un point MNI */
  function projector(view, side, s, box) {
    const L = side === 'L';
    if (view === 'inf') {
      // d'en bas : u = |x| (ligne médiane à gauche pour le gauche, à droite pour le droit), v = antérieur en haut
      return {
        u: p => (L ? Math.abs(p[0]) - box.a0 : box.a1 - Math.abs(p[0])) * s,
        v: p => (box.b1 - p[1]) * s,
        d: p => -p[2],
      };
    }
    const dsgn = (L ? -1 : 1) * (view === 'med' ? -1 : 1);
    return { u: p => (L ? box.a1 - p[1] : p[1] - box.a0) * s, v: p => (box.b1 - p[2]) * s, d: p => dsgn * p[0], dsgn };
  }
  /** carrés marchants : polylignes de l'isovaleur `lev` d'un champ W × H (px) */
  function isolines(F, W, H, lev) {
    const segs = new Map(),
      id = (x, y, dir) => (y * W + x) * 2 + dir; // arête horizontale (dir 0) ou verticale (dir 1) issue de (x, y)
    const pt = new Map(),
      add = (e, x, y) => {
        if (!pt.has(e)) pt.set(e, [x, y]);
      };
    const link = (a, b) => {
      (segs.get(a) || segs.set(a, []).get(a)).push(b);
      (segs.get(b) || segs.set(b, []).get(b)).push(a);
    };
    const ix = (x, y, x2, y2) => {
      const a = F[y * W + x] - lev,
        b = F[y2 * W + x2] - lev,
        t = a / (a - b);
      return [x + (x2 - x) * t, y + (y2 - y) * t];
    };
    for (let y = 0; y < H - 1; y++)
      for (let x = 0; x < W - 1; x++) {
        const c =
          (F[y * W + x] > lev ? 1 : 0) |
          (F[y * W + x + 1] > lev ? 2 : 0) |
          (F[(y + 1) * W + x + 1] > lev ? 4 : 0) |
          (F[(y + 1) * W + x] > lev ? 8 : 0);
        if (c === 0 || c === 15) continue;
        const eT = id(x, y, 0),
          eB = id(x, y + 1, 0),
          eL = id(x, y, 1),
          eR = id(x + 1, y, 1);
        const P = {
          T: () => {
            add(eT, ...ix(x, y, x + 1, y));
            return eT;
          },
          B: () => {
            add(eB, ...ix(x, y + 1, x + 1, y + 1));
            return eB;
          },
          L: () => {
            add(eL, ...ix(x, y, x, y + 1));
            return eL;
          },
          R: () => {
            add(eR, ...ix(x + 1, y, x + 1, y + 1));
            return eR;
          },
        };
        const pairs = {
          1: ['L', 'T'],
          2: ['T', 'R'],
          3: ['L', 'R'],
          4: ['R', 'B'],
          5: ['L', 'T', 'R', 'B'],
          6: ['T', 'B'],
          7: ['L', 'B'],
          8: ['B', 'L'],
          9: ['B', 'T'],
          10: ['T', 'R', 'B', 'L'],
          11: ['B', 'R'],
          12: ['R', 'L'],
          13: ['R', 'T'],
          14: ['T', 'L'],
        }[c];
        for (let k = 0; k < pairs.length; k += 2) link(P[pairs[k]](), P[pairs[k + 1]]());
      }
    const seen = new Set(),
      out = [];
    for (const [e0, nb] of segs) {
      if (seen.has(e0) || nb.length !== 1) continue;
      out.push(walk(e0));
    }
    for (const e0 of segs.keys())
      if (!seen.has(e0)) {
        const l = walk(e0);
        l.closed = true;
        out.push(l);
      }
    return out;
    function walk(e0) {
      const line = [];
      let prev = -1,
        cur = e0;
      while (cur != null && !seen.has(cur)) {
        seen.add(cur);
        line.push(pt.get(cur));
        const nx = (segs.get(cur) || []).find(e => e !== prev && !seen.has(e));
        prev = cur;
        cur = nx;
      }
      return line;
    }
  }
  /** trous d'un masque (composantes du fond, 4-connexes, sans contact avec le bord) plus petits que maxArea px : comblés */
  function fillHoles(M, W, H, maxArea) {
    const lab = new Int32Array(W * H),
      st = [];
    let id = 0;
    for (let i0 = 0; i0 < W * H; i0++) {
      if (M[i0] || lab[i0]) continue;
      id++;
      const comp = [];
      let border = false;
      st.push(i0);
      lab[i0] = id;
      while (st.length) {
        const i = st.pop();
        comp.push(i);
        const x = i % W,
          y = (i / W) | 0;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
          if (j >= 0 && !M[j] && !lab[j]) {
            lab[j] = id;
            st.push(j);
          }
      }
      if (!border && comp.length < maxArea) for (const i of comp) M[i] = 1;
    }
    return M;
  }
  /** amincissement de Zhang et Suen (masque binaire W × H, en place) */
  function thin(M, W, H) {
    let changed = true;
    const del = [];
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : M[y * W + x]);
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        del.length = 0;
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            if (!M[y * W + x]) continue;
            const p2 = at(x, y - 1),
              p3 = at(x + 1, y - 1),
              p4 = at(x + 1, y),
              p5 = at(x + 1, y + 1),
              p6 = at(x, y + 1),
              p7 = at(x - 1, y + 1),
              p8 = at(x - 1, y),
              p9 = at(x - 1, y - 1);
            const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
            if (B < 2 || B > 6) continue;
            const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
            let A = 0;
            for (let k = 0; k < 8; k++) if (!seq[k] && seq[k + 1]) A++;
            if (A !== 1) continue;
            if (pass === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
            del.push(y * W + x);
          }
        if (del.length) {
          changed = true;
          for (const i of del) M[i] = 0;
        }
      }
    }
    return M;
  }
  /** squelette → polylignes : marche de pixel en pixel (voisins directs d'abord) depuis les extrémités, puis le reste ; une
   *  marche qui bute sur un pixel déjà tracé s'y raccroche ; barbes et brins isolés plus courts que minLen retirés */
  function traceSkeleton(M, W, H, minLen) {
    const N4 = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ],
      ND = [
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ],
      seen = new Uint8Array(W * H),
      lines = [];
    const nbs = (i, list) => {
      const x = i % W,
        y = (i / W) | 0,
        o = [];
      for (const [dx, dy] of list) {
        const X = x + dx,
          Y = y + dy;
        if (X >= 0 && Y >= 0 && X < W && Y < H && M[Y * W + X]) o.push(Y * W + X);
      }
      return o;
    };
    const count = i => nbs(i, N4).length + nbs(i, ND).length;
    const walk = s0 => {
      const line = [s0];
      seen[s0] = 1;
      let cur = s0,
        prev = -1;
      while (true) {
        let nx = nbs(cur, N4).find(j => !seen[j]);
        if (nx == null) nx = nbs(cur, ND).find(j => !seen[j]);
        if (nx == null) {
          const back = nbs(cur, N4)
            .concat(nbs(cur, ND))
            .find(j => j !== prev && seen[j] && !line.includes(j));
          if (back != null) {
            line.push(back);
            line.joined = true;
          }
          break;
        }
        seen[nx] = 1;
        line.push(nx);
        prev = cur;
        cur = nx;
      }
      return line;
    };
    for (let i = 0; i < M.length; i++)
      if (M[i] && !seen[i] && count(i) === 1) {
        const l = walk(i);
        l.fromEnd = true;
        lines.push(l);
      }
    for (let i = 0; i < M.length; i++) if (M[i] && !seen[i]) lines.push(walk(i));
    return lines
      .filter(l => l.length >= minLen || (l.joined && !l.fromEnd && l.length >= 3))
      .map(l => l.map(i => [i % W, (i / W) | 0]));
  }
  /** squelette → un tracé par composante connexe : le plus long chemin (diamètre du graphe des pixels, deux parcours en
   *  largeur) ; les composantes plus courtes que minLen sont retirées */
  function mainPaths(M, W, H, minLen) {
    const seen = new Uint8Array(W * H),
      out = [],
      N8 = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ];
    const nb = i => {
      const x = i % W,
        y = (i / W) | 0,
        o = [];
      for (const [dx, dy] of N8) {
        const X = x + dx,
          Y = y + dy;
        if (X >= 0 && Y >= 0 && X < W && Y < H && M[Y * W + X]) o.push(Y * W + X);
      }
      return o;
    };
    const bfs = (s0, comp) => {
      const dist = new Map([[s0, 0]]),
        prev = new Map(),
        q = [s0];
      let far = s0;
      for (let h = 0; h < q.length; h++) {
        const i = q[h];
        for (const j of nb(i))
          if (!dist.has(j)) {
            dist.set(j, dist.get(i) + 1);
            prev.set(j, i);
            q.push(j);
            if (dist.get(j) > dist.get(far)) far = j;
          }
      }
      if (comp) for (const i of q) comp.push(i);
      return { far, prev, dist };
    };
    for (let i0 = 0; i0 < W * H; i0++) {
      if (!M[i0] || seen[i0]) continue;
      const comp = [];
      const A = bfs(i0, comp);
      for (const i of comp) seen[i] = 1;
      if (comp.length < minLen) continue;
      const B = bfs(A.far),
        path = [];
      let c = B.far;
      while (c != null) {
        path.push(c);
        c = B.prev.get(c);
      }
      if (path.length >= minLen) out.push(path.map(i => [i % W, (i / W) | 0]));
    }
    return out;
  }
  /** lissage fort d'une polyligne ouverte (moyenne glissante de ±k points, extrémités gardées), puis simplification */
  function smoothLine(l, k, tol) {
    if (l.length < 5) return l;
    const n = l.length,
      o = l.map((p, i) => {
        let sx = 0,
          sy = 0,
          c = 0;
        for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) {
          sx += l[j][0];
          sy += l[j][1];
          c++;
        }
        return [sx / c, sy / c];
      });
    o[0] = l[0];
    o[n - 1] = l[n - 1];
    return tidy(o, tol, false);
  }
  /** lissage (moyenne glissante) puis simplification de Ramer-Douglas-Peucker */
  function tidy(line, tol, closed) {
    if (line.length < 3) return line;
    const n = line.length,
      sm = line.map((p, i) => {
        if (!closed && (i === 0 || i === n - 1)) return p;
        const a = line[(i - 1 + n) % n],
          c = line[(i + 1) % n];
        return [(a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4];
      });
    const keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const rdp = (i, j) => {
      let md = 0,
        mk = -1;
      const [x1, y1] = sm[i],
        [x2, y2] = sm[j],
        L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
      for (let k = i + 1; k < j; k++) {
        const d = Math.abs((y2 - y1) * sm[k][0] - (x2 - x1) * sm[k][1] + x2 * y1 - y2 * x1) / L;
        if (d > md) {
          md = d;
          mk = k;
        }
      }
      if (md > tol && mk > 0) {
        keep[mk] = 1;
        rdp(i, mk);
        rdp(mk, j);
      }
    };
    rdp(0, n - 1);
    return sm.filter((p, i) => keep[i]);
  }
  const pathOf = (lines, closedZ) =>
    lines
      .filter(l => l.length > 1)
      .map(l => 'M' + l.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + (closedZ && l.closed ? 'Z' : ''))
      .join('');
  /** flou gaussien séparable (σ px) d'un champ W × H */
  function blur2(F, W, H, sg) {
    const r = Math.max(1, Math.ceil(2.5 * sg)),
      w = [];
    let s = 0;
    for (let k = -r; k <= r; k++) {
      w.push(Math.exp((-k * k) / (2 * sg * sg)));
      s += w[w.length - 1];
    }
    for (let k = 0; k < w.length; k++) w[k] /= s;
    const T = new Float32Array(F.length),
      O = new Float32Array(F.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let a = 0;
        for (let k = -r; k <= r; k++) {
          const X = Math.min(W - 1, Math.max(0, x + k));
          a += w[k + r] * F[y * W + X];
        }
        T[y * W + x] = a;
      }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let a = 0;
        for (let k = -r; k <= r; k++) {
          const Y = Math.min(H - 1, Math.max(0, y + k));
          a += w[k + r] * T[Y * W + x];
        }
        O[y * W + x] = a;
      }
    return O;
  }
  /** rastérisation : triangles (positions P, faces F, filtre keep(face)) → profondeur, couverture, attributs interpolés */
  function raster(P, F, n, pr, W, H, keepFace, attr) {
    const U = new Float32Array(n),
      Vv = new Float32Array(n),
      D = new Float32Array(n);
    for (let v = 0; v < n; v++) {
      const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
      U[v] = pr.u(p);
      Vv[v] = pr.v(p);
      D[v] = pr.d(p);
    }
    const dep = new Float32Array(W * H).fill(-1e9),
      val = attr ? new Float32Array(W * H) : null,
      vid = new Int32Array(W * H).fill(-1);
    for (let f = 0; f < F.length; f += 3) {
      const a = F[f],
        b = F[f + 1],
        c = F[f + 2];
      if (keepFace && !keepFace(a, b, c)) continue;
      const den = (Vv[b] - Vv[c]) * (U[a] - U[c]) + (U[c] - U[b]) * (Vv[a] - Vv[c]);
      if (Math.abs(den) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(U[a], U[b], U[c]))),
        x1 = Math.min(W - 1, Math.ceil(Math.max(U[a], U[b], U[c]))),
        y0 = Math.max(0, Math.floor(Math.min(Vv[a], Vv[b], Vv[c]))),
        y1 = Math.min(H - 1, Math.ceil(Math.max(Vv[a], Vv[b], Vv[c])));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const w0 = ((Vv[b] - Vv[c]) * (x - U[c]) + (U[c] - U[b]) * (y - Vv[c])) / den,
            w1 = ((Vv[c] - Vv[a]) * (x - U[c]) + (U[a] - U[c]) * (y - Vv[c])) / den,
            w2 = 1 - w0 - w1;
          if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
          const z = w0 * D[a] + w1 * D[b] + w2 * D[c],
            i = x + W * y;
          if (z <= dep[i]) continue;
          dep[i] = z;
          vid[i] = w0 >= w1 && w0 >= w2 ? a : w1 >= w2 ? b : c;
          if (val) val[i] = w0 * attr[a] + w1 * attr[b] + w2 * attr[c];
        }
    }
    return { dep, val, vid };
  }
  /** vue d'un hémisphère : Hm = { n, pial, faces, sulc, labels } (gabarit) ; o = { side, view, s (px/mm, 3,5), clip (|x| max
   *  de l'insula, 45), insBox (boîte y, z de l'insula), isIns(label), subs: [{ index, name, vertices, faces }], margin (mm, 5) } */
  function view(Hm, o) {
    o = o || {};
    const side = o.side || 'L',
      vw = o.view || 'lat',
      s = o.s || 3.5,
      mg = o.margin == null ? 5 : o.margin;
    const ck =
      vw +
      ':' +
      side +
      ':' +
      s +
      ':' +
      (o.clip || '') +
      ':' +
      (o.subs || []).map(x => x.index).join(',') +
      ':' +
      JSON.stringify(o.lines || null) +
      (o.pro ? ':P' + o.pro.length : '') +
      (o.ghost ? ':G' + o.ghost.length : '') +
      (o.raw ? ':R' : '');
    let C = cache.get(Hm);
    if (!C) cache.set(Hm, (C = new Map()));
    if (C.has(ck)) return C.get(ck);
    const P = Hm.pial,
      F = Hm.faces,
      n = Hm.n,
      Lb = Hm.labels,
      isIns = o.isIns || (() => false);
    // faces gardées : tout ; insula : sommets dans la boîte de l'insula et sous |x| = clip (opercules retirés)
    let keep = null,
      box = null;
    if (vw === 'ins') {
      // cortex insulaire seul (les opercules qui le masquent sont retirés), sans le mur médian
      const inI = v => isIns(Lb[v]) && Math.abs(P[v * 3]) >= (o.insMin || 22) && Math.abs(P[v * 3]) <= (o.clip || 48);
      keep = (a, b, c) => inI(a) && inI(b) && inI(c);
    }
    // boîte de la vue (mm) : a = axe horizontal (y, ou |x| vu d'en bas), b = axe vertical (z, ou y vu d'en bas)
    {
      let a0 = 1e9,
        a1 = -1e9,
        b0 = 1e9,
        b1 = -1e9;
      const use = new Uint8Array(n);
      for (let f = 0; f < F.length; f += 3) {
        const a = F[f],
          b = F[f + 1],
          c = F[f + 2];
        if (keep && !keep(a, b, c)) continue;
        use[a] = use[b] = use[c] = 1;
      }
      for (let v = 0; v < n; v++) {
        if (!use[v]) continue;
        const A = vw === 'inf' ? Math.abs(P[v * 3]) : P[v * 3 + 1],
          Bv = vw === 'inf' ? P[v * 3 + 1] : P[v * 3 + 2];
        if (A < a0) a0 = A;
        if (A > a1) a1 = A;
        if (Bv < b0) b0 = Bv;
        if (Bv > b1) b1 = Bv;
      }
      if (vw === 'inf') a0 = Math.min(a0, 0);
      if (o.pro && vw === 'ins') {
        a0 = b0 = 1e9;
        a1 = b1 = -1e9;
      } // insula : cadre de la seule planche (le cortex insulaire du gabarit déborde)
      if (o.pro) {
        const q = (o.pro.match(/-?\d+(?:\.\d+)?/g) || []).map(Number); // emprise de la planche (MNI : a, b)
        for (let i = 0; i + 1 < q.length; i += 2) {
          if (q[i] < a0) a0 = q[i];
          if (q[i] > a1) a1 = q[i];
          if (q[i + 1] < b0) b0 = q[i + 1];
          if (q[i + 1] > b1) b1 = q[i + 1];
        }
      }
      box = { a0: a0 - mg, a1: a1 + mg, b0: b0 - mg, b1: b1 + mg };
    }
    const W = Math.ceil((box.a1 - box.a0) * s) + 1,
      H = Math.ceil((box.b1 - box.b0) * s) + 1,
      pr = projector(vw, side, s, box);
    const sulc = Float32Array.from(Hm.sulc || new Int8Array(n));
    const R = raster(P, F, n, pr, W, H, keep, sulc),
      cov = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) if (R.dep[i] > -1e8) cov[i] = 1;
    const paths = {};
    // contour : bord de la surface vue
    paths.outline = pathOf(
      isolines(blur2(cov, W, H, 0.9), W, H, 0.5).map(l => Object.assign(tidy(l, 0.5, l.closed), { closed: l.closed })),
      true
    );
    // face mésiale : mur médian (corps calleux, fornix, thalamus) — pixels dont le point vu recouvre, 3 à 5 mm plus en dehors,
    // de la substance blanche, du LCR ou un noyau gris dans le volume d'étiquettes du gabarit (o.labelAt, MNI)
    let wallM = null;
    if (vw === 'med' && o.labelAt) {
      wallM = new Float32Array(W * H);
      const sx = side === 'L' ? -1 : 1,
        iu = (x, y) => [box.a1 - x / s, box.b1 - y / s];
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = x + W * y;
          if (!cov[i]) continue;
          const xs = R.dep[i] / pr.dsgn,
            q = side === 'L' ? iu(x, y) : [box.a0 + x / s, box.b1 - y / s];
          let hit = 0;
          for (const dx of [3, 5]) {
            const l = o.labelAt(xs + sx * dx, q[0], q[1]);
            if (l === 200 || l === 201 || l === 202 || (l >= 145 && l <= 162 && l !== 153 && l !== 162)) hit++;
          }
          if (hit === 2) wallM[i] = 1;
        }
      const keepBig = ls => ls.filter(l => l.length > 18 * s);
      paths.wall = pathOf(
        keepBig(isolines(blur2(wallM, W, H, 1.1 * s), W, H, 0.5)).map(l =>
          Object.assign(tidy(l, 1.0, l.closed), { closed: l.closed })
        ),
        true
      );
      wallM = blur2(wallM, W, H, 1.5);
    }
    // sillons nommés (o.lines) : axe de la région VEP d'un sillon (partie vue), ou frontière entre deux ensembles de régions
    // (scissure sylvienne, sillon cingulaire…) ; sinon (o.lines absent) : sillons repérés par la profondeur sulcale
    const lab = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) if (R.vid[i] >= 0) lab[i] = Lb[R.vid[i]] || 0;
    const maskOf = set => {
      const S0 = new Set(set),
        m = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) if (cov[i] && S0.has(lab[i])) m[i] = 1;
      return m;
    };
    if (o.lines) {
      const out = { sul: [], fis: [] };
      for (const Ln of o.lines) {
        if (Ln.axis) {
          // région sulcale projetée entière (cachée au fond du sillon sur le pial) : sa bande suit le sillon, l'axe donne la ligne
          const S0 = new Set(Ln.axis),
            Rs = raster(P, F, n, pr, W, H, (a, b, c) => S0.has(Lb[a]) + S0.has(Lb[b]) + S0.has(Lb[c]) >= 2, null),
            m0 = new Float32Array(W * H);
          for (let i = 0; i < W * H; i++) if (Rs.dep[i] > -1e8 && cov[i]) m0[i] = 1;
          const m = blur2(m0, W, H, 0.7 * s),
            M = new Uint8Array(W * H);
          for (let i = 0; i < W * H; i++) if (m[i] > 0.35) M[i] = 1;
          fillHoles(M, W, H, Math.round(40 * s * s));
          thin(M, W, H);
          // extrémités prolongées de la demi-largeur de la bande (l'amincissement les raccourcit), dans le dessin
          const ext = (l, d) => {
            if (l.length < 6) return l;
            const e = (p0, p1) => {
              const dx = p0[0] - p1[0],
                dy = p0[1] - p1[1],
                n0 = Math.hypot(dx, dy) || 1,
                q = [p0[0] + (dx / n0) * d, p0[1] + (dy / n0) * d],
                xi = Math.round(q[0]),
                yi = Math.round(q[1]);
              return xi >= 0 && yi >= 0 && xi < W && yi < H && cov[xi + W * yi] ? q : p0;
            };
            const k = Math.min(l.length - 1, 5);
            return [e(l[0], l[k])].concat(l.slice(1, -1), [e(l[l.length - 1], l[l.length - 1 - k])]);
          };
          for (const l of mainPaths(M, W, H, Math.round((Ln.min || 8) * s)))
            out[Ln.cls || 'sul'].push(ext(smoothLine(l, Math.round(1.6 * s), 0.7), (Ln.ext || 3) * s));
        } else if (Ln.a && Ln.b) {
          const sg = (Ln.sigma || 1.4) * s,
            A0 = blur2(maskOf(Ln.a), W, H, sg),
            B0 = blur2(maskOf(Ln.b), W, H, sg),
            F = new Float32Array(W * H);
          for (let i = 0; i < W * H; i++) F[i] = A0[i] - B0[i];
          const ok = (x, y) => {
            const i = Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)));
            return A0[i] > 0.12 && B0[i] > 0.12 && A0[i] + B0[i] > 0.55;
          };
          for (const l of isolines(F, W, H, 0)) {
            let cur = [];
            const flush = () => {
              if (cur.length > (Ln.min || 8) * s) out[Ln.cls || 'sul'].push(smoothLine(cur, Math.round(1.2 * s), 0.7));
              cur = [];
            };
            for (const q of l) {
              if (ok(q[0], q[1])) cur.push(q);
              else flush();
            }
            flush();
          }
        }
      }
      paths.sulci = pathOf(out.sul);
      paths.fis = pathOf(out.fis);
    } else {
      // sillons : bande visible de forte profondeur sulcale, ou creux de la surface vue (berges jointives du pial : la
      // profondeur sulcale visible s'interrompt, le creux reste), recollée puis réduite à une ligne
      {
        const vals = [];
        for (let i = 0; i < W * H; i += 3) if (cov[i]) vals.push(R.val[i]);
        vals.sort((a, b) => a - b);
        const thr = vals.length ? vals[Math.floor(vals.length * (o.sulcQ || 0.6))] : 0,
          med = vals.length ? vals[Math.floor(vals.length * 0.45)] : 0,
          sm = blur2(
            Float32Array.from(R.val, (v, i) => (cov[i] ? v : -128)),
            W,
            H,
            1.4
          );
        let dmin = 1e9;
        for (let i = 0; i < W * H; i++) if (cov[i] && R.dep[i] < dmin) dmin = R.dep[i];
        const dz0 = Float32Array.from(R.dep, (v, i) => (cov[i] ? v : dmin)),
          dz = blur2(dz0, W, H, 0.7 * s),
          bd = blur2(dz0, W, H, (o.valleyMm || 2.2) * s),
          er = blur2(cov, W, H, 1.6); // pas de sillon collé au contour
        const B = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++)
          if (
            cov[i] &&
            er[i] > 0.98 &&
            !(wallM && wallM[i] > 0.2) &&
            (sm[i] > thr || (sm[i] > med && bd[i] - dz[i] > (o.valley || 0.8)))
          )
            B[i] = 1;
        // ruptures de profondeur (un pli en masque un autre : pôle temporal sur la base frontale vue d'en bas) : côté éloigné
        // paroi vue en rasant : la profondeur varie de plus de jumpMm sur ±k px (pente > ~3)
        const k = Math.max(2, Math.round(0.9 * s)),
          J = o.jumpMm || (2.8 * (2 * k)) / s,
          erJ = blur2(cov, W, H, 1.6 * s);
        for (let y = k; y < H - k; y++)
          for (let x = k; x < W - k; x++) {
            const i = x + W * y;
            if (!cov[i] || erJ[i] < 0.99) continue;
            const a = i - k,
              b2 = i + k,
              c = i - k * W,
              d2 = i + k * W;
            if (
              (cov[a] && cov[b2] && Math.abs(R.dep[b2] - R.dep[a]) > J) ||
              (cov[c] && cov[d2] && Math.abs(R.dep[d2] - R.dep[c]) > J)
            )
              B[i] = 1;
          }
        const Bb = blur2(B, W, H, 1.0),
          M = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) if (Bb[i] > 0.42) M[i] = 1;
        fillHoles(M, W, H, Math.round((o.holeMm2 || 60) * s * s));
        thin(M, W, H);
        paths.sulci = pathOf(traceSkeleton(M, W, H, Math.round(5 * s)).map(l => tidy(l, 0.8, false)));
      }
      // mur médian (cortex sans étiquette) et bord de l'insula
      const regionPath = test => {
        const m = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++) if (R.vid[i] >= 0 && test(Lb[R.vid[i]])) m[i] = 1;
        return pathOf(
          isolines(blur2(m, W, H, 1.0), W, H, 0.5)
            .filter(l => l.length > 6)
            .map(l => Object.assign(tidy(l, 0.6, l.closed), { closed: l.closed })),
          true
        );
      };
      // face mésiale : renfoncement du mur médian (corps calleux, thalamus) — courbe de niveau de la profondeur à |x| = 9 mm
    }
    // insula : emprise sans la queue (ouverture morphologique : le prolongement fin vers le planum temporale tombe), puis
    // schéma lisse calé sur cette emprise (pas de déformation : les plots restent placés par projection vraie)
    if (vw === 'ins' && o.insBrevi) {
      const r = Math.round(3.2 * s),
        K = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) K[i] = cov[i] ? 1 : 0;
      const er = blur2(Float32Array.from(K), W, H, r * 0.75),
        core = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) if (er[i] > 0.9) core[i] = 1;
      // plus grande composante du cœur, puis regonflée et lissée
      {
        const lab2 = new Int32Array(W * H);
        let best = 0,
          bn = 0,
          id = 0;
        for (let i0 = 0; i0 < W * H; i0++) {
          if (!core[i0] || lab2[i0]) continue;
          id++;
          let n2 = 0;
          const st = [i0];
          lab2[i0] = id;
          while (st.length) {
            const i = st.pop();
            n2++;
            const x = i % W,
              y = (i / W) | 0;
            for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
              if (j >= 0 && core[j] && !lab2[j]) {
                lab2[j] = id;
                st.push(j);
              }
          }
          if (n2 > bn) {
            bn = n2;
            best = id;
          }
        }
        for (let i = 0; i < W * H; i++) core[i] = lab2[i] === best ? 1 : 0;
      }
      // emprise de l'insula sans la queue (cœur regonflé), part des gyri courts le long de l'axe antéro-postérieur
      const grow = blur2(Float32Array.from(core), W, H, r * 0.9);
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      const colB = new Float64Array(W),
        colA = new Float64Array(W);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = x + W * y;
          if (!(cov[i] && grow[i] > 0.15)) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          colA[x]++;
          if (o.insBrevi(lab[i])) colB[x]++;
        }
      // insula schématique (côté gauche : u = 0 en avant, v = 0 en haut) : sillon circulaire en triangle arrondi, limen
      // antéro-inférieur ; le sillon central de l'insula sépare les gyri courts (2 sillons, 3 gyri) des gyri longs (1 sillon,
      // 2 gyri), placé à la part des gyri courts de l'atlas
      const toPx = (u, v) => [side === 'L' ? x0 + u * (x1 - x0) : x1 - u * (x1 - x0), y0 + v * (y1 - y0)];
      let tot = 0,
        cum = 0,
        fB = 0;
      for (let x = 0; x < W; x++) tot += colA[x];
      let totB = 0;
      for (let x = 0; x < W; x++) totB += colB[x];
      fB = tot ? totB / tot : 0.5;
      let uc = 0.5;
      {
        const xs = side === 'L' ? [...Array(W).keys()] : [...Array(W).keys()].reverse();
        for (const x of xs) {
          cum += colA[x];
          if (cum >= fB * tot) {
            uc = side === 'L' ? (x - x0) / Math.max(1, x1 - x0) : (x1 - x) / Math.max(1, x1 - x0);
            break;
          }
        }
      }
      uc = Math.max(0.35, Math.min(0.7, uc));
      const cat = (P0, closed, n) => {
        const out2 = [],
          m2 = P0.length;
        for (let k = 0; k < (closed ? m2 : m2 - 1); k++) {
          const p0 = P0[(k - 1 + m2) % m2],
            p1 = P0[k],
            p2 = P0[(k + 1) % m2],
            p3 = P0[(k + 2) % m2],
            q0 = closed || k > 0 ? p0 : p1,
            q3 = closed || k < m2 - 2 ? p3 : p2;
          for (let t = 0; t < n; t++) {
            const T = t / n,
              T2 = T * T,
              T3 = T2 * T;
            out2.push(
              [0, 1].map(
                c =>
                  0.5 *
                  (2 * p1[c] +
                    (-q0[c] + p2[c]) * T +
                    (2 * q0[c] - 5 * p1[c] + 4 * p2[c] - q3[c]) * T2 +
                    (-q0[c] + 3 * p1[c] - 3 * p2[c] + q3[c]) * T3)
              )
            );
          }
        }
        if (!closed) out2.push(P0[m2 - 1]);
        return out2;
      };
      // contour : profils haut et bas de l'insula (emprise sans la queue), par colonne, fortement lissés (proportions gardées)
      const NU = 40,
        vt = new Float64Array(NU + 1).fill(NaN),
        vb = new Float64Array(NU + 1).fill(NaN);
      for (let y = 0; y < H; y++)
        for (let x = x0; x <= x1; x++) {
          const i = x + W * y;
          if (!(cov[i] && grow[i] > 0.15)) continue;
          const u = side === 'L' ? (x - x0) / Math.max(1, x1 - x0) : (x1 - x) / Math.max(1, x1 - x0),
            k = Math.round(u * NU),
            v = (y - y0) / Math.max(1, y1 - y0);
          if (!(v >= vt[k])) vt[k] = isNaN(vt[k]) ? v : Math.min(vt[k], v);
          if (!(v <= vb[k])) vb[k] = isNaN(vb[k]) ? v : Math.max(vb[k], v);
        }
      const fillSm = (A, w) => {
        for (let k = 0; k <= NU; k++)
          if (isNaN(A[k])) {
            let j = 1;
            while (j <= NU && isNaN(A[k - j]) && isNaN(A[k + j])) j++;
            A[k] = !isNaN(A[k - j]) ? A[k - j] : A[k + j];
          }
        const o2 = new Float64Array(NU + 1);
        for (let k = 0; k <= NU; k++) {
          let s2 = 0,
            c = 0;
          for (let j = -w; j <= w; j++)
            if (k + j >= 0 && k + j <= NU) {
              s2 += A[k + j];
              c++;
            }
          o2[k] = s2 / c;
        }
        return o2;
      };
      const VT = fillSm(fillSm(vt, 4), 4),
        VB = fillSm(fillSm(vb, 4), 4);
      for (let k = 0; k <= NU; k++)
        if (VB[k] - VT[k] < 0.12) {
          const m3 = (VB[k] + VT[k]) / 2;
          VT[k] = m3 - 0.06;
          VB[k] = m3 + 0.06;
        }
      const at2 = (A, u) => {
        const f = Math.max(0, Math.min(NU, u * NU)),
          k0 = Math.floor(f),
          k1 = Math.min(NU, k0 + 1),
          t = f - k0;
        return A[k0] * (1 - t) + A[k1] * t;
      };
      const OUTL = [];
      for (let k = 1; k <= 9; k++) OUTL.push([k / 10, at2(VT, k / 10)]);
      OUTL.push([0.99, (at2(VT, 0.99) + at2(VB, 0.99)) / 2]);
      for (let k = 9; k >= 1; k--) OUTL.push([k / 10, at2(VB, k / 10)]);
      OUTL.push([0.01, (at2(VT, 0.01) + at2(VB, 0.01)) / 2]);
      const ol = cat(OUTL, true, 8).map(([u, v]) => toPx(u, v));
      ol.closed = true;
      paths.outline = pathOf([ol], true);
      // sillons de l'insula : d'en bas (près du limen, en avant) vers le sillon circulaire supérieur
      const ln = { sul: [], fis: [] },
        seg = (ub, ue, k) => {
          const a2 = [ub, at2(VB, ub) - 0.07 * (at2(VB, ub) - at2(VT, ub)) - 0.04],
            b2 = [ue, at2(VT, ue) + 0.03];
          ln[k].push(cat([a2, [(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2], b2], false, 8).map(([u, v]) => toPx(u, v)));
        };
      seg(0.12, 0.06 + (uc - 0.06) * 0.3, 'sul');
      seg(0.18, 0.06 + (uc - 0.06) * 0.66, 'sul');
      seg(0.26, uc, 'fis');
      seg(0.22 + uc * 0.55, uc + (1 - uc) * 0.6, 'sul');
      paths.sulci = pathOf(ln.sul);
      paths.fis = pathOf(ln.fis);
      paths.ins = '';
    }
    // structures profondes : silhouettes (projection seule, sans masquage par le cortex)
    paths.deep = (o.subs || [])
      .map(S => {
        const m = S.vertices.length / 3,
          Rs = raster(S.vertices, S.faces, m, pr, W, H, null, null),
          c = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++) if (Rs.dep[i] > -1e8) c[i] = 1;
        return {
          index: S.index,
          name: S.name,
          d: pathOf(
            isolines(blur2(c, W, H, 0.9), W, H, 0.5)
              .filter(l => l.length > 4)
              .map(l => Object.assign(tidy(l, 0.5, true), { closed: true })),
            true
          ),
        };
      })
      .filter(x => x.d);
    const uv = p => [pr.u(p), pr.v(p)];
    // planche au trait en MNI (sheet_pro.js) : projetée par la même vue (a, b → px) ; elle remplace le dessin calculé,
    // la géométrie du gabarit reste celle des calculs (profondeur, entrées, structures profondes)
    if (o.pro) {
      const pp = vw === 'inf' ? (a, b) => [a, b, 0] : (a, b) => [0, a, b];
      paths.pro = o.pro.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (m, a, b) => {
        const q = uv(pp(+a, +b));
        return q[0].toFixed(1) + ' ' + q[1].toFixed(1);
      });
      paths.outline = '';
      paths.sulci = '';
      paths.fis = '';
      paths.wall = '';
      paths.ins = '';
    }
    // dessin en filigrane (insula sur la face latérale), même projection, sans effet sur le cadre
    if (o.ghost) {
      const pp = vw === 'inf' ? (a, b) => [a, b, 0] : (a, b) => [0, a, b];
      paths.ghost = o.ghost.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (m, a, b) => {
        const q = uv(pp(+a, +b));
        return q[0].toFixed(1) + ' ' + q[1].toFixed(1);
      });
    }
    const depth = (u, v) => {
      const x = Math.round(u),
        y = Math.round(v);
      return x < 0 || y < 0 || x >= W || y >= H ? -1e9 : R.dep[x + W * y];
    };
    // entrée sous la surface vue : premier point du segment a → b (mm) dont la profondeur passe sous celle de la surface vue
    const enter = (a, b) => {
      const L0 = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        N = Math.max(2, Math.ceil(L0 * 2));
      for (let k = 0; k <= N; k++) {
        const t = k / N,
          p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
          q = uv(p),
          ds = depth(q[0], q[1]);
        if (ds > -1e8 && pr.d(p) <= ds + 0.5) return q;
      }
      return null;
    };
    const out = { key: vw, side, W, H, s, box, uv, depth, enter, paths };
    if (o.raw) out.raw = { dep: R.dep, sulc: R.val };
    C.set(ck, out);
    return out;
  }
  SV.BrainSheet = { view, isolines, thin, traceSkeleton, tidy };
});
