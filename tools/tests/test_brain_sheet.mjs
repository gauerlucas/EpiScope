// EpiScope — test de brain_sheet.js (v3.6.0) : planches 2D au trait tirées des surfaces du gabarit MNI.
// Faces latérale, mésiale, insula, inférieure : contour, sillons nommés (régions VEP), mur médian, insula schématique ;
// projection orthogonale (un point MNI se place sans déformation) et entrée d'une trajectoire sous la surface vue.
//   node tools/tests/test_brain_sheet.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import assert from 'assert/strict';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.SV = globalThis.SV || {};
await import(pathToFileURL(path.join(ROOT, 'src', 'brain_sheet.js')).href);
const J = n => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', n), 'utf8'));
const mesh = J('brain_meshes.json'),
  vj = J('vep_volume.json');
const b = (s, T) => {
  const u = Buffer.from(s, 'base64');
  return new T(u.buffer, u.byteOffset, u.byteLength / T.BYTES_PER_ELEMENT);
};
let n = 0;
const ok = (c, m) => {
  assert.ok(c, m);
  n++;
};

// volume d'étiquettes du gabarit (même lecture que SV.Electrodes.Volume)
const rv = b(vj.rle_values, Uint8Array),
  rn = b(vj.rle_lengths, Uint16Array),
  VD = vj.dims,
  vd = new Uint8Array(VD[0] * VD[1] * VD[2]);
{
  let p = 0;
  for (let i = 0; i < rv.length; i++) {
    vd.fill(rv[i], p, p + rn[i]);
    p += rn[i];
  }
}
const off = vj.offset_vox,
  vox = vj.voxel_mm || 2;
const labelAt = (x, y, z) => {
  const i = Math.round((128 - x) / vox) - off[0],
    j = Math.round((128 - z) / vox) - off[1],
    k = Math.round((y + 128) / vox) - off[2];
  return i < 0 || j < 0 || k < 0 || i >= VD[0] || j >= VD[1] || k >= VD[2] ? 0 : vd[(i * VD[1] + j) * VD[2] + k];
};
const fam = side => new Map(mesh.regions.filter(r => r.index && r.hemi === side).map(r => [r.family, r.index]));

for (const side of ['L', 'R']) {
  const H = mesh.hemis[side === 'L' ? 'lh' : 'rh'],
    F = fam(side),
    Hm = {
      n: H.n_vertices,
      pial: b(H.pial, Float32Array),
      faces: b(H.faces, Uint16Array),
      sulc: b(H.sulc, Int8Array),
      labels: b(H.labels, Uint8Array),
    };
  const name = l => (mesh.regions[l] || {}).family || '',
    isIns = l => /Insula/.test(name(l)),
    insBrevi = l => /brevi/.test(name(l));
  const subs = mesh.subcortical
    .filter(s => (side === 'L' ? [145, 146, 147] : [154, 155, 156]).includes(s.region_index))
    .map(s => ({
      index: s.region_index,
      name: s.name,
      vertices: b(s.vertices, Float32Array),
      faces: b(s.faces, Uint16Array),
    }));
  const lat = SV.BrainSheet.view(Hm, {
    side,
    view: 'lat',
    subs,
    lines: [
      { axis: [F.get('Central-sulcus-head-face'), F.get('Central-sulcus-upper-limb')], cls: 'fis' },
      { axis: [F.get('STS-anterior'), F.get('STS-posterior')] },
    ],
  });
  const med = SV.BrainSheet.view(Hm, {
    side,
    view: 'med',
    labelAt,
    lines: [{ axis: [F.get('Calcarine-sulcus')], cls: 'fis' }],
  });
  const ins = SV.BrainSheet.view(Hm, { side, view: 'ins', isIns, insBrevi });
  const inf = SV.BrainSheet.view(Hm, { side, view: 'inf' });
  const len = d => (d || '').length,
    segs = d => ((d || '').match(/M/g) || []).length;
  ok(
    len(lat.paths.outline) > 500 && len(med.paths.outline) > 500 && len(inf.paths.outline) > 300,
    `${side} : contours des faces latérale, mésiale, inférieure`
  );
  ok(
    segs(lat.paths.fis) >= 1 && segs(lat.paths.sulci) >= 1,
    `${side} : sillon central et STS tracés depuis leurs régions VEP (${segs(lat.paths.fis)}, ${segs(lat.paths.sulci)})`
  );
  ok(
    lat.paths.deep.length === 3 && lat.paths.deep.every(d => len(d.d) > 50),
    `${side} : amygdale et hippocampes antérieur / postérieur sur la face latérale`
  );
  ok(
    len(med.paths.wall) > 100 && segs(med.paths.fis) >= 1,
    `${side} : face mésiale — mur médian (corps calleux, thalamus) et sillon calcarin`
  );
  ok(
    len(ins.paths.outline) > 200 && segs(ins.paths.sulci) === 3 && segs(ins.paths.fis) === 1 && ins.W < lat.W,
    `${side} : insula schématique — 2 sillons des gyri courts, sillon central, 1 sillon des gyri longs`
  );
  // orientation : gauche — antérieur à gauche sur la latérale ; droit — antérieur à droite ; haut en haut
  const a = lat.uv([side === 'L' ? -40 : 40, 50, 0]),
    p = lat.uv([side === 'L' ? -40 : 40, -80, 0]),
    up = lat.uv([side === 'L' ? -40 : 40, 0, 60]),
    dn = lat.uv([side === 'L' ? -40 : 40, 0, -20]);
  ok(
    side === 'L' ? a[0] < p[0] : a[0] > p[0],
    `${side} : face latérale, antérieur ${side === 'L' ? 'à gauche' : 'à droite'}`
  );
  ok(up[1] < dn[1], `${side} : face latérale, supérieur en haut`);
  // projection orthogonale : la profondeur ne change pas la position ; 3,5 px par mm
  const q1 = lat.uv([side === 'L' ? -10 : 10, 0, 20]),
    q2 = lat.uv([side === 'L' ? -60 : 60, 0, 20]),
    q3 = lat.uv([side === 'L' ? -60 : 60, 10, 20]);
  ok(
    Math.abs(q1[0] - q2[0]) < 1e-9 && Math.abs(q1[1] - q2[1]) < 1e-9 && Math.abs(Math.abs(q3[0] - q2[0]) - 35) < 1e-6,
    `${side} : projection orthogonale, échelle 3,5 px/mm`
  );
  // entrée d'une trajectoire latérale horizontale sous la surface vue : au point de la projection, près du bord latéral
  const e = lat.enter([side === 'L' ? -90 : 90, -10, 30], [side === 'L' ? -20 : 20, -10, 30]),
    qe = lat.uv([side === 'L' ? -50 : 50, -10, 30]);
  ok(
    e && Math.abs(e[0] - qe[0]) < 1e-6 && Math.abs(e[1] - qe[1]) < 1e-6 && lat.depth(e[0], e[1]) > 40,
    `${side} : entrée dans le cortex au bord latéral (profondeur ${e && lat.depth(e[0], e[1]).toFixed(1)} mm)`
  );
  // cache : même vue, même objet
  ok(SV.BrainSheet.view(Hm, { side, view: 'inf' }) === inf, `${side} : vue gardée en cache`);
}
// planches au trait en MNI (src/sheet_pro.js) : quatre vues, emprise du gabarit, projetées sans déformation des données
// (miroir exact à droite), elles remplacent le dessin calculé et gardent les structures profondes
{
  globalThis.window = globalThis;
  const code = fs.readFileSync(path.join(ROOT, 'src', 'sheet_pro.js'), 'utf8');
  new Function('window', code)(globalThis);
  const T = SV.SheetPro,
    num = d => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  ok(
    T &&
      ['lat', 'med', 'inf', 'ins'].every(k => T[k] && /^M/.test(T[k].d) && /Z$/.test(T[k].d) && T[k].d.length > 2000) &&
      ['lat', 'med', 'inf'].every(k => (T[k].d.match(/Z/g) || []).length >= 5),
    'planche : quatre vues, tracés fermés'
  );
  const ext = k => {
    const q = num(T[k].d),
      A = q.filter((_, i) => i % 2 === 0),
      B = q.filter((_, i) => i % 2);
    return [Math.min(...A), Math.max(...A), Math.min(...B), Math.max(...B)];
  };
  const H = mesh.hemis.lh,
    Hm = {
      n: H.n_vertices,
      pial: b(H.pial, Float32Array),
      faces: b(H.faces, Uint16Array),
      sulc: b(H.sulc, Int8Array),
      labels: b(H.labels, Uint8Array),
    };
  const P = Hm.pial;
  let y0 = 1e9,
    y1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let v = 0; v < Hm.n; v++) {
    y0 = Math.min(y0, P[v * 3 + 1]);
    y1 = Math.max(y1, P[v * 3 + 1]);
    z0 = Math.min(z0, P[v * 3 + 2]);
    z1 = Math.max(z1, P[v * 3 + 2]);
  }
  const el = ext('lat');
  ok(
    Math.abs(el[0] - y0) < 12 && Math.abs(el[1] - y1) < 8 && el[3] - z1 < 8 && el[3] - z1 > -8,
    `planche : face latérale aux proportions du gabarit (y ${el[0].toFixed(0)}…${el[1].toFixed(0)} contre ${y0.toFixed(0)}…${y1.toFixed(0)} ; vertex ${el[3].toFixed(0)} contre ${z1.toFixed(0)})`
  );
  const ei = ext('ins');
  ok(
    ei[0] > -45 && ei[1] < 35 && ei[2] > -30 && ei[3] < 30 && ei[1] - ei[0] > 35,
    `planche : insula dans l’emprise de l’insula du gabarit (y ${ei[0].toFixed(0)}…${ei[1].toFixed(0)}, z ${ei[2].toFixed(0)}…${ei[3].toFixed(0)})`
  );
  const sub = [
    {
      index: 145,
      name: 'Hippocampus-ant',
      vertices: new Float32Array([-30, -10, -20, -25, -14, -18, -30, -16, -14, -34, -12, -16]),
      faces: new Uint16Array([0, 1, 2, 0, 2, 3, 0, 1, 3, 1, 2, 3]),
    },
  ];
  const V = SV.BrainSheet.view(Hm, { side: 'L', view: 'lat', pro: T.lat.d, subs: sub }),
    V0 = SV.BrainSheet.view(Hm, { side: 'L', view: 'lat' });
  ok(
    V.paths.pro && !V.paths.outline && !V.paths.sulci && V0.paths.outline && V.paths.deep.length === 1,
    'planche : elle remplace le dessin calculé, les structures profondes restent'
  );
  const q = num(V.paths.pro);
  ok(
    q.every((x, i) => (i % 2 ? x >= -1 && x <= V.H + 1 : x >= -1 && x <= V.W + 1)),
    'planche : dans le cadre de la vue'
  );
  const R = SV.BrainSheet.view(
      { n: Hm.n, pial: P.map((x, i) => (i % 3 ? x : -x)), faces: Hm.faces, sulc: Hm.sulc, labels: Hm.labels },
      { side: 'R', view: 'lat', pro: T.lat.d }
    ),
    qr = num(R.paths.pro);
  ok(
    R.W === V.W &&
      qr.every((x, i) => (i % 2 ? Math.abs(x - q[i]) < 0.15 : Math.abs(x + q[i] - (V.box.a1 - V.box.a0) * V.s) < 0.15)),
    'planche : hémisphère droit en miroir exact'
  );
  const m = V.uv([-40, 0, 10]),
    m0 = SV.BrainSheet.view(Hm, { side: 'L', view: 'lat', pro: T.lat.d }).uv([-40, 0, 10]);
  ok(
    Math.abs(m[0] - (V.box.a1 - 0) * 3.5) < 1e-6 && Math.abs(m[0] - m0[0]) < 1e-9,
    'planche : un point MNI se place par la seule projection'
  );
}
console.log(`OK brain_sheet (${n} vérifications)`);
