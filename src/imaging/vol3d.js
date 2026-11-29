/* EpiScope — imaging/vol3d.js (v3.6.0) : volumes binaires dessinés ou dérivés, sans DOM (testable sous Node, utilisable en
 * worker).
 *
 *   SV.Vol3D.interpolate(dims, planes, o) : volume défini par des coupes peintes sur des plans orthogonaux (« pinceau 3D », dans
 *     l'esprit du SmartBrush) — enveloppe visuelle : un voxel est dedans s'il se projette dans le dessin de chaque axe peint
 *     (plusieurs coupes d'un même axe : réunion), puis arrondie (lissage gaussien 3D σ en voxels, seuil 0,5) et limitée au masque
 *     de contrainte (o.within : cerveau segmenté de l'hémisphère, « aimant » de la surface piale) ;
 *     planes = [{ axis: 'i' | 'j' | 'k', mask }] — axe normal au plan dans la grille de l'image : k = coupe axiale (mask[i + nx·j]),
 *     j = coronale (mask[i + nx·k]), i = sagittale (mask[j + ny·k]) ;
 *   SV.Vol3D.paint(mask2d, w, h, x, y, r, value, within2d) : disque de pinceau sur un plan (contrainte 2D facultative) ;
 *   SV.Vol3D.slice(vol, dims, axis, index) : plan d'un masque 3D (pour l'affichage et la reprise d'un dessin) ;
 *   SV.Vol3D.dilate / erode (rayon en voxels, boule), count, ml(mask, pixdim), bbox, largest (plus grande composante 26-connexe),
 *     subtract ; hemiMask(seg, dims, affine, side) : cerveau (étiquettes > 0) d'un hémisphère d'après l'abscisse monde ;
 *   SV.Vol3D.hemiEnvelope(lab, dims, r) : enveloppe piale (sillons comblés) des hémisphères gauche (1) et droit (2) ;
 *   SV.Vol3D.chamfer(dims, seeds, mask, bb) : distances à travers un masque (Dijkstra, pas 1 / √2 / √3) ;
 *   SV.Vol3D.geoConstrain(vol, seeds, dims, o) : contrainte géodésique (un volume ne saute pas un sillon vers le lobe voisin). */
(function (factory) {
  const G = typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {});
  factory(G); (G._factories = G._factories || {}).vol3d = factory;
})(function (SV) {
  'use strict';

  function idxPlane(axis, dims, i, j, k) { const [nx, ny] = dims; return axis === 'k' ? i + nx * j : axis === 'j' ? i + nx * k : j + ny * k; }
  function planeSize(axis, dims) { const [nx, ny, nz] = dims; return axis === 'k' ? [nx, ny] : axis === 'j' ? [nx, nz] : [ny, nz]; }

  /** lissage gaussien séparable (σ en voxels) d'un champ float32 */
  function blur(f, dims, sigma) {
    if (!(sigma > 0)) return f; const [nx, ny, nz] = dims, r = Math.max(1, Math.ceil(2.5 * sigma)), w = new Float32Array(2 * r + 1); let s = 0;
    for (let t = -r; t <= r; t++) { w[t + r] = Math.exp(-t * t / (2 * sigma * sigma)); s += w[t + r]; } for (let t = 0; t < w.length; t++) w[t] /= s;
    let a = f, b = new Float32Array(f.length);
    const pass = (n, stride, outer) => { for (const base of outer) for (let p = 0; p < n; p++) { let acc = 0; for (let t = -r; t <= r; t++) { const q = p + t; if (q < 0 || q >= n) continue; acc += w[t + r] * a[base + q * stride]; } b[base + p * stride] = acc; } const c = a; a = b; b = c; };
    const ox = [], oy = [], oz = []; for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) ox.push(nx * (j + ny * k)); for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) oy.push(i + nx * ny * k); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) oz.push(i + nx * j);
    pass(nx, 1, ox); pass(ny, nx, oy); pass(nz, nx * ny, oz); return a;
  }
  /** volume à partir de plans peints (voir l'en-tête) ; o = { sigma (1,5), within (Uint8Array), minAxes (2) } */
  function interpolate(dims, planes, o) {
    o = o || {}; const [nx, ny, nz] = dims, n = nx * ny * nz, by = {};
    for (const P of planes || []) { if (!P || !P.mask) continue; const [w, h] = planeSize(P.axis, dims); if (P.mask.length !== w * h) throw new Error('plan ' + P.axis + ' : taille ' + P.mask.length + ' ≠ ' + w * h);
      const U = by[P.axis] || (by[P.axis] = new Uint8Array(w * h)); for (let t = 0; t < U.length; t++) if (P.mask[t]) U[t] = 1; }
    const axes = Object.keys(by); if (axes.length < (o.minAxes || 2)) throw new Error('il faut dessiner sur deux plans orthogonaux au moins');
    let out = new Uint8Array(n);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let inside = true; for (const ax of axes) if (!by[ax][idxPlane(ax, dims, i, j, k)]) { inside = false; break; }
      if (inside) out[i + nx * (j + ny * k)] = 1;
    }
    const sg = o.sigma == null ? 1.5 : o.sigma;
    // arrondi : lissage dans la boîte englobante élargie seulement (grilles de 256³ : quelques dizaines de millisecondes)
    if (sg > 0) { const bb = bbox(out, dims); if (bb) { const pad = Math.ceil(3 * sg) + 1, lo = bb.lo.map(v => Math.max(0, v - pad)), hi = bb.hi.map((v, c) => Math.min(dims[c] - 1, v + pad)), sd = [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1], sub = new Float32Array(sd[0] * sd[1] * sd[2]);
      for (let k = 0; k < sd[2]; k++) for (let j = 0; j < sd[1]; j++) for (let i = 0; i < sd[0]; i++) sub[i + sd[0] * (j + sd[1] * k)] = out[(i + lo[0]) + nx * ((j + lo[1]) + ny * (k + lo[2]))];
      const f = blur(sub, sd, sg); out = new Uint8Array(n);
      for (let k = 0; k < sd[2]; k++) for (let j = 0; j < sd[1]; j++) for (let i = 0; i < sd[0]; i++) if (f[i + sd[0] * (j + sd[1] * k)] >= 0.5) out[(i + lo[0]) + nx * ((j + lo[1]) + ny * (k + lo[2]))] = 1; } }
    if (o.within) for (let t = 0; t < n; t++) if (!o.within[t]) out[t] = 0;
    return out;
  }
  /** disque de pinceau (rayon r pixels) ; value 1 = peindre, 0 = gommer ; within2d : pixels autorisés */
  function paint(m, w, h, x, y, r, value, within2d) {
    const v = value == null ? 1 : value, x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.ceil(y + r)); let c = 0;
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { if ((xx - x) * (xx - x) + (yy - y) * (yy - y) > r * r) continue; const t = xx + w * yy; if (v && within2d && !within2d[t]) continue; if (m[t] !== v) { m[t] = v; c++; } }
    return c;
  }
  function slice(vol, dims, axis, index) {
    const [nx, ny, nz] = dims, [w, h] = planeSize(axis, dims), m = new Uint8Array(w * h);
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { const i = axis === 'k' ? a : axis === 'j' ? a : index, j = axis === 'k' ? b : axis === 'j' ? index : a, k = axis === 'k' ? index : b; if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue; m[a + w * b] = vol[i + nx * (j + ny * k)] ? 1 : 0; }
    return m;
  }
  function ball(r) { const o = [], R = Math.ceil(r); for (let z = -R; z <= R; z++) for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y + z * z <= r * r + 1e-9) o.push([x, y, z]); return o; }
  function dilate(m, dims, r) {
    if (!(r > 0)) return Uint8Array.from(m); const [nx, ny, nz] = dims, out = new Uint8Array(m.length), B = ball(r);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!m[i + nx * (j + ny * k)]) continue;
      for (const [a, b, c] of B) { const x = i + a, y = j + b, z = k + c; if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue; out[x + nx * (y + ny * z)] = 1; } }
    return out;
  }
  function erode(m, dims, r) { const inv = new Uint8Array(m.length); for (let t = 0; t < m.length; t++) inv[t] = m[t] ? 0 : 1; const d = dilate(inv, dims, r), out = new Uint8Array(m.length); for (let t = 0; t < m.length; t++) out[t] = d[t] ? 0 : 1; return out; }
  const count = m => { let c = 0; for (let t = 0; t < m.length; t++) if (m[t]) c++; return c; };
  const ml = (m, pixdim) => count(m) * Math.abs((pixdim[0] || 1) * (pixdim[1] || 1) * (pixdim[2] || 1)) / 1000;
  function bbox(m, dims) { const [nx, ny] = dims; let lo = [Infinity, Infinity, Infinity], hi = [-1, -1, -1];
    for (let t = 0; t < m.length; t++) if (m[t]) { const i = t % nx, j = Math.floor(t / nx) % ny, k = Math.floor(t / (nx * ny)); if (i < lo[0]) lo[0] = i; if (j < lo[1]) lo[1] = j; if (k < lo[2]) lo[2] = k; if (i > hi[0]) hi[0] = i; if (j > hi[1]) hi[1] = j; if (k > hi[2]) hi[2] = k; }
    return hi[0] < 0 ? null : { lo, hi }; }
  /** plus grande composante 26-connexe */
  function largest(m, dims) {
    const [nx, ny, nz] = dims, lab = new Int32Array(m.length), sizes = [0]; let cur = 0; const st = [];
    for (let t = 0; t < m.length; t++) { if (!m[t] || lab[t]) continue; cur++; let sz = 0; st.push(t); lab[t] = cur;
      while (st.length) { const p = st.pop(); sz++; const i = p % nx, j = Math.floor(p / nx) % ny, k = Math.floor(p / (nx * ny));
        for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b, z = k + c; if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue; const q = x + nx * (y + ny * z); if (m[q] && !lab[q]) { lab[q] = cur; st.push(q); } } }
      sizes.push(sz); }
    if (!cur) return new Uint8Array(m.length); let best = 1; for (let c = 2; c <= cur; c++) if (sizes[c] > sizes[best]) best = c;
    const out = new Uint8Array(m.length); for (let t = 0; t < m.length; t++) if (lab[t] === best) out[t] = 1; return out;
  }
  function subtract(a, b) { const out = new Uint8Array(a.length); for (let t = 0; t < a.length; t++) out[t] = a[t] && !b[t] ? 1 : 0; return out; }
  /** cerveau d'un hémisphère : étiquettes > 0 (hors 0) du côté demandé de la ligne médiane (x monde, abscisse x0 = 0 par défaut) */
  function hemiMask(seg, dims, affine, side, x0) {
    const [nx, ny, nz] = dims, A = affine, out = new Uint8Array(nx * ny * nz), mid = x0 || 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const t = i + nx * (j + ny * k); if (!(seg[t] > 0)) continue; const x = A[0] * i + A[1] * j + A[2] * k + A[3]; if (side === 'L' ? x < mid : side === 'R' ? x > mid : true) out[t] = 1; }
    return out;
  }
  /** enveloppe piale de chaque hémisphère : lab = étiquettes 0 (dehors), 1 (gauche), 2 (droit) → même codage, sillons comblés.
   *  Fermeture morphologique en 6-connexité sur r voxels, partagée entre les hémisphères : croissance simultanée des deux
   *  (un voxel libre rejoint l'hémisphère majoritaire parmi ses voisins ; la scissure est coupée en son milieu), puis érosion
   *  contre le dehors seulement (pas contre l'autre hémisphère) sur r voxels (croissance r + 1 : embouchures des sillons
   *  refermées, l'enveloppe peut dépasser le cortex d'un voxel) ; les voxels d'origine restent acquis. */
  function hemiEnvelope(lab, dims, r) {
    const [nx, ny, nz] = dims, n = nx * ny * nz, sxy = nx * ny; let G = Uint8Array.from(lab), H = new Uint8Array(n);
    const nb = (A, t, i, j, k, out) => { out[0] = out[1] = out[2] = 0; if (i > 0) out[A[t - 1]]++; if (i < nx - 1) out[A[t + 1]]++; if (j > 0) out[A[t - nx]]++; if (j < ny - 1) out[A[t + nx]]++; if (k > 0) out[A[t - sxy]]++; if (k < nz - 1) out[A[t + sxy]]++; };
    const c = [0, 0, 0];
    for (let it = 0; it <= r; it++) {
      H.set(G);
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0, t = nx * (j + ny * k); i < nx; i++, t++) { if (G[t]) continue; nb(G, t, i, j, k, c); if (c[1] || c[2]) H[t] = c[2] > c[1] ? 2 : 1; }
      const T = G; G = H; H = T;
    }
    // érosion : un voxel ajouté reste s'il n'est pas à moins de r pas d'un voxel du dehors (G = 0)
    let out = Uint8Array.from(G);
    for (let it = 0; it < r; it++) {
      H.set(out);
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0, t = nx * (j + ny * k); i < nx; i++, t++) { if (!out[t]) continue; nb(out, t, i, j, k, c); const edge = i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1; if (c[0] || edge) H[t] = 0; }
      const T = out; out = H; H = T;
    }
    for (let t = 0; t < n; t++) if (lab[t]) out[t] = lab[t];
    return out;
  }
  /** distances de chanfrein (pas 1, √2, √3 voxels, 26-connexité) depuis les graines, à travers les voxels de mask (null :
   *  partout), dans la boîte bb { lo, hi } (toute la grille par défaut) ; Float32Array, Infinity hors de portée (Dijkstra) */
  function chamfer(dims, seeds, mask, bb) {
    const [nx, ny, nz] = dims, n = nx * ny * nz, D = new Float32Array(n).fill(Infinity), lo = bb ? bb.lo : [0, 0, 0], hi = bb ? bb.hi : [nx - 1, ny - 1, nz - 1];
    const NB = []; for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b || c) NB.push([a, b, c, Math.sqrt(a * a + b * b + c * c)]);
    // tas binaire (indices, distances)
    let hp = new Int32Array(1024), hd = new Float32Array(1024), hn = 0;
    const push = (t, d) => { if (hn === hp.length) { const p2 = new Int32Array(hn * 2), d2 = new Float32Array(hn * 2); p2.set(hp); d2.set(hd); hp = p2; hd = d2; } let i = hn++; while (i > 0) { const q = (i - 1) >> 1; if (hd[q] <= d) break; hp[i] = hp[q]; hd[i] = hd[q]; i = q; } hp[i] = t; hd[i] = d; };
    const pop = () => { const t = hp[0], lt = hp[--hn], ld = hd[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hd[c + 1] < hd[c]) c++; if (hd[c] >= ld) break; hp[i] = hp[c]; hd[i] = hd[c]; i = c; } hp[i] = lt; hd[i] = ld; return t; };
    for (let t = 0; t < n; t++) if (seeds[t] && (!mask || mask[t])) { const i = t % nx, j = Math.floor(t / nx) % ny, k = Math.floor(t / (nx * ny)); if (i < lo[0] || j < lo[1] || k < lo[2] || i > hi[0] || j > hi[1] || k > hi[2]) continue; D[t] = 0; push(t, 0); }
    while (hn) {
      const dd = hd[0], t = pop(); if (dd > D[t]) continue; const i = t % nx, j = Math.floor(t / nx) % ny, k = Math.floor(t / (nx * ny));
      for (const [a, b, c, w] of NB) { const x = i + a, y = j + b, z = k + c; if (x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2]) continue; const q = x + nx * (y + ny * z); if (mask && !mask[q]) continue; const nd = dd + w; if (nd < D[q]) { D[q] = nd; push(q, nd); } }
    }
    return D;
  }
  /** contrainte géodésique d'un volume (pas de saut de sillon) : un voxel de vol est gardé s'il est atteint depuis les graines
   *  (voxels peints) à travers vol, par un chemin au plus ratio × la distance en ligne droite + slack (voxels) ; un lobe voisin
   *  pris dans l'enveloppe, séparé par du LCR, n'est atteint que par un long détour (ou pas du tout) et tombe.
   *  o = { ratio (1,3), slack (3) } ; retourne un Uint8Array */
  function geoConstrain(vol, seeds, dims, o) {
    o = o || {}; const ratio = o.ratio == null ? 1.3 : o.ratio, slack = o.slack == null ? 3 : o.slack, b = bbox(vol, dims), out = new Uint8Array(vol.length); if (!b) return out;
    const bb = { lo: b.lo.map(v => Math.max(0, v - 2)), hi: b.hi.map((v, c) => Math.min(dims[c] - 1, v + 2)) };
    const g = chamfer(dims, seeds, vol, bb), e = chamfer(dims, seeds, null, bb);
    for (let t = 0; t < vol.length; t++) if (vol[t] && g[t] <= ratio * e[t] + slack) out[t] = 1;
    return out;
  }
  SV.Vol3D = { interpolate, paint, slice, planeSize, idxPlane, blur, dilate, erode, count, ml, bbox, largest, subtract, hemiMask, hemiEnvelope, chamfer, geoConstrain };
});
