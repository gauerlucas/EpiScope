// EpiScope — planches 2D « au trait » tirées des surfaces du gabarit (v3.6.0), partie Node de tools/make_sheet_ink.py.
//   node tools/make_sheet_ink.mjs export <dossier>      tampons de profondeur (8 px/mm) des vues lat, med, inf, ins de
//                                                       l'hémisphère gauche + mur médian calculé (MNI), pour le script Python
//   node tools/make_sheet_ink.mjs write <ink.json> [src/sheet_pro.js]   écrit l'asset (tracés remplis en MNI)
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
    (d || '')
      .split('M')
      .filter(Boolean)
      .map(sp =>
        (sp.match(/-?\d+(?:\.\d+)?/g) || [])
          .map(Number)
          .reduce((a, v, i, A) => (i % 2 ? a : a.concat([[A[i], A[i + 1]]])), [])
      );
  fs.mkdirSync(a1, { recursive: true });
  const meta = {};
  for (const view of ['lat', 'med', 'inf', 'ins']) {
    const o = { side: 'L', view, labelAt, isIns: l => /Insula/.test(name(l)), insBrevi: l => /brevi/.test(name(l)) };
    const V = SV.BrainSheet.view(Hm, Object.assign({ s: 8, raw: true, margin: 6 }, o)),
      V0 = SV.BrainSheet.view(Hm, Object.assign({ s: 3.5 }, o));
    fs.writeFileSync(path.join(a1, view + '_dep.f32'), Buffer.from(V.raw.dep.buffer));
    fs.writeFileSync(path.join(a1, view + '_sulc.f32'), Buffer.from(V.raw.sulc.buffer));
    const toMni = ([u, v]) =>
      view === 'inf' ? [V0.box.a0 + u / V0.s, V0.box.b1 - v / V0.s] : [V0.box.a1 - u / V0.s, V0.box.b1 - v / V0.s];
    meta[view] = { W: V.W, H: V.H, s: V.s, box: V.box, wall: pts(V0.paths.wall).map(l => l.map(toMni)) };
    console.log(view, V.W, 'x', V.H);
  }
  fs.writeFileSync(path.join(a1, 'meta.json'), JSON.stringify(meta));
} else if (mode === 'write') {
  const P = JSON.parse(fs.readFileSync(a1, 'utf8')),
    dst = a2 || path.join(ROOT, 'src', 'sheet_pro.js');
  const js = `/* EpiScope — sheet_pro.js (v3.6.0) : planches 2D « au trait » du schéma d'implantation, tirées des surfaces du gabarit MNI
 * de l'application (pial ICBM 152 2009b, assets/brain_meshes.json) — mêmes projections orthogonales que brain_sheet.js, donc
 * aucune déformation : ni du dessin, ni des données. Contour lisse et épais ; sillons = creux de la surface vue (profondeur
 * lissée − profondeur), encrés à largeur variable (plus larges au fond, effilés aux extrémités) ; corps calleux d'après le
 * volume d'étiquettes ; retouches de l'auteur sur une capture annotée (traits ajoutés, traits retirés). Insula : planche dessinée de l'équipe recalée sur la coupe sagittale MNI x = −40 (seul le dessin est
 * déformé, tools/make_sheet_pro.py). Tracés remplis en MNI (mm) : faces latérale, mésiale, insula : (y, z) ; face inférieure : (|x|, y) ;
 * hémisphère gauche (le droit en miroir). Fichier produit par tools/make_sheet_ink.py (+ make_sheet_pro.py pour l'insula) : ne pas modifier à la main. */
(function (SV) {
  SV.SheetPro = ${JSON.stringify(P)};
})(window.SV = window.SV || {});
`;
  fs.writeFileSync(dst, js);
  console.log('écrit', path.relative(ROOT, dst), (js.length / 1024).toFixed(0), 'ko');
} else {
  console.error('usage : export <dossier> | write <ink.json> [sortie.js]');
  process.exit(1);
}
