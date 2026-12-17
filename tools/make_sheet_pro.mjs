// EpiScope — planche de l'équipe recalée sur les vues du gabarit MNI (v3.6.0), partie Node de tools/make_sheet_pro.py
// (seule l'insula en est gardée dans src/sheet_pro.js, par tools/make_sheet_ink.py).
//
//   node tools/make_sheet_pro.mjs export <vues.json>        contours de la projection orthogonale du gabarit (hémisphère
//                                                           gauche, brain_sheet.js) pour les vues lat, med, inf, ins
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [mode, a1, a2] = process.argv.slice(2);
if (mode === 'export') {
  globalThis.SV = globalThis.SV || {};
  await import(path.join(ROOT, 'src', 'brain_sheet.js'));
  const mesh = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'brain_meshes.json'), 'utf8')),
    vj = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'vep_volume.json'), 'utf8'));
  const b = (s, T) => {
    const u = Buffer.from(s, 'base64');
    return new T(u.buffer, u.byteOffset, u.byteLength / T.BYTES_PER_ELEMENT);
  };
  const H = mesh.hemis.lh,
    Hm = {
      n: H.n_vertices,
      pial: b(H.pial, Float32Array),
      faces: b(H.faces, Uint16Array),
      sulc: b(H.sulc, Int8Array),
      labels: b(H.labels, Uint8Array),
    };
  const name = l => (mesh.regions[l] || {}).family || '';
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
    vox = vj.voxel_mm || 2,
    labelAt = (x, y, z) => {
      const i = Math.round((128 - x) / vox) - off[0],
        j = Math.round((128 - z) / vox) - off[1],
        k = Math.round((y + 128) / vox) - off[2];
      return i < 0 || j < 0 || k < 0 || i >= VD[0] || j >= VD[1] || k >= VD[2] ? 0 : vd[(i * VD[1] + j) * VD[2] + k];
    };
  const pts = d =>
    (d.match(/-?\d+(?:\.\d+)?/g) || [])
      .map(Number)
      .reduce((a, v, i, A) => (i % 2 ? a : a.concat([[A[i], A[i + 1]]])), []);
  const out = {};
  for (const view of ['lat', 'med', 'inf', 'ins']) {
    const V = SV.BrainSheet.view(Hm, {
      side: 'L',
      view,
      labelAt,
      isIns: l => /Insula/.test(name(l)),
      insBrevi: l => /brevi/.test(name(l)),
    });
    // contour en coordonnées MNI de la planche : [y, z] (lat, med, ins) ou [|x|, y] (inf)
    const toMni = ([u, v]) =>
      view === 'inf' ? [V.box.a0 + u / V.s, V.box.b1 - v / V.s] : [V.box.a1 - u / V.s, V.box.b1 - v / V.s];
    out[view] = {
      outline: pts(V.paths.outline)
        .map(toMni)
        .map(p => p.map(v => +v.toFixed(2))),
    };
  }
  fs.writeFileSync(a1, JSON.stringify(out));
  console.log('écrit', a1);
} else {
  console.error('usage : export <vues.json>');
  process.exit(1);
}
