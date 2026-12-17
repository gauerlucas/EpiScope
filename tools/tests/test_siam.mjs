// node tools/tests/test_siam.mjs — depuis la racine du dépôt (Node ≥ 22)
// Import des segmentations SIAM (src/imaging/siam.js, branché dans SegAtlas.fromImport) — aucune donnée patient :
// cartes SIAM synthétiques (sphères étiquetées sur une grille RAS 1 mm) ramenées sur un T1 conformé fantôme.
//   1. tables : 365 (AssN) / 371 (Allen) étiquettes, chaque gyrus a des régions de Desikan qui existent dans le modèle ;
//   2. carte regroupée All_lab_AssN nommée : structures imposées (hippocampe, amygdale, ventricule, SB du bon côté),
//      gyrus du cortex et régions possibles, anomalie laissée sans étiquette et comptée ;
//   3. même carte sans nom parlant : reconnue (valeurs > 300), variante AssN déduite des volumes ; variante Allen
//      (étiquettes décalées) déduite des volumes, hippocampe toujours au bon endroit ;
//   4. refine : étiquette du gabarit gardée si compatible avec le gyrus, sinon la région possible la plus fréquente ;
//   5. carte des 8 tissus (siamV04_*) → tissus du modèle ; un aseg ordinaire n'est pas pris pour SIAM.
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
globalThis.window = undefined;
const loadSrc = f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
for (const f of [
  'src/nifti.js',
  'src/work.js',
  'src/imaging/coreg.js',
  'src/imaging/meshnet.js',
  'src/imaging/siam.js',
  'src/imaging/segatlas.js',
])
  loadSrc(f);
const M4 = SV.Mat4,
  SA = SV.SegAtlas,
  SI = SV.Siam,
  N = 256,
  N3 = N ** 3;
const MDL = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/models/model21_104class.json'), 'utf8')),
  meta = { names: MDL.labels, fsCodes: MDL.fsCodes, hemi: MDL.hemi },
  idx = n => meta.names.indexOf(n);
let nOk = 0,
  nFail = 0;
const ok = (c, msg) => {
  console.log((c ? '  ok    ' : '  ÉCHEC  ') + msg);
  c ? nOk++ : nFail++;
};
const hdr = s => console.log('\n' + s);

// ---------------------------------------------------------------- 1. tables
hdr('1. tables d’étiquettes');
{
  for (const v of ['assn', 'allen']) {
    const t = SI.table(v);
    let gm = 0,
      bad = [];
    for (const [, e] of t) {
      const x = SI.target(e.name, e.group);
      if (e.group !== 'GM' || !x.ctx) continue;
      gm++;
      for (const n of x.ctx) if (idx('ctx-lh-' + n) < 1 || idx('ctx-rh-' + n) < 1) bad.push(n);
      if (!x.ctx.length) bad.push(e.name);
    }
    ok(
      t.size === (v === 'assn' ? 365 : 371) && gm >= 98 && !bad.length,
      `${v} : ${t.size} étiquettes, ${gm} gyrus, régions de Desikan connues du modèle${bad.length ? ' — inconnues : ' + bad.join(', ') : ''}`
    );
  }
}

// ---------------------------------------------------------------- fantôme : T1 conformé et carte SIAM
const conf = {
  dims: [N, N, N],
  pixdim: [1, 1, 1],
  data: new Uint8Array(N3),
  affine: M4.from([-1, 0, 0, 128, 0, 0, 1, -128, 0, -1, 0, 128, 0, 0, 0, 1]), // LIA conformé
  slope: 1,
  inter: 0,
};
{
  const iA = M4.inv(conf.affine);
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const p = M4.apply(conf.affine, i, j, k);
        if (p[0] ** 2 / 70 ** 2 + p[1] ** 2 / 90 ** 2 + p[2] ** 2 / 70 ** 2 <= 1) conf.data[i + N * (j + N * k)] = 100;
      }
  void iA;
}
const byName = (v, n) => {
  for (const [l, e] of SI.table(v)) if (e.name === n) return l;
  throw new Error('étiquette absente : ' + n);
};
const ras = { dims: [160, 200, 160], affine: M4.from([1, 0, 0, -80, 0, 1, 0, -100, 0, 0, 1, -80, 0, 0, 0, 1]) };
/** carte SIAM d'une variante : sphères (mm, monde RAS) */
function siamMap(v) {
  const L = n => byName(v, v === 'allen' ? n.replace('sup_frontal_gyrus', 'superior_frontal_gyrus') : n),
    S = [
      // [centre, rayon, étiquette] — de la plus grande à la plus petite (les suivantes écrasent)
      [[0, 0, 0], 62, [L('R_sup_frontal_gyrus'), L('L_sup_frontal_gyrus')]],
      [[0, 0, 0], 55, [L('R_WM'), L('L_WM')]],
      [[0, 0, 10], 8, [L('R_body_of_lateral_ventricle'), L('L_body_of_lateral_ventricle')]],
      [[-28, -20, -18], 9, L('L_body_of_hippocampus')],
      [[28, -2, -20], 6, L('R_amygdaloid_complex')],
      [[30, 30, 30], 5, L('Tumor_core')],
    ],
    data = new Int16Array(160 * 200 * 160);
  for (let k = 0; k < 160; k++)
    for (let j = 0; j < 200; j++)
      for (let i = 0; i < 160; i++) {
        const x = i - 80,
          y = j - 100,
          z = k - 80;
        for (const [c, r, l] of S)
          if ((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2 <= r * r)
            data[i + 160 * (j + 200 * k)] = Array.isArray(l) ? l[x >= 0 ? 0 : 1] : l;
      }
  return { dims: ras.dims, affine: ras.affine, data };
}
const at = (x, y, z) => {
  const v = M4.apply(M4.inv(conf.affine), x, y, z).map(Math.round);
  return v[0] + N * (v[1] + N * v[2]);
};

// ---------------------------------------------------------------- 2. carte AssN nommée
hdr('2. carte regroupée All_lab_AssN (nom parlant)');
const mapA = siamMap('assn');
{
  const bytes = await SV.Nifti.encodeGz(mapA);
  const I = await SA.fromImport([{ name: 'All_lab_AssN_sub-01_T1w.nii.gz', bytes }], conf, meta);
  ok(I.kind === 'siam' && I.info.variant === 'assn' && I.info.variantBy === 'nom', `reconnue : ${I.info.source}`);
  ok(I.labelsIn[at(-28, -20, -18)] === idx('Left-Hippocampus'), 'hippocampe gauche imposé');
  ok(I.labelsIn[at(28, -2, -20)] === idx('Right-Amygdala'), 'amygdale droite imposée');
  ok(
    I.labelsIn[at(4, 0, 10)] === idx('Right-Lateral-Ventricle') && I.tissue[at(4, 0, 10)] === 1,
    'ventricule latéral droit, tissu LCR'
  );
  ok(
    I.labelsIn[at(-30, 0, 0)] === idx('Left-Cerebral-White-Matter') && I.tissue[at(-30, 0, 0)] === 3,
    'SB gauche, tissu SB'
  );
  const o = at(0.5 + 30, 0, 52),
    s = I.cortex[o];
  ok(
    s === byName('assn', 'R_sup_frontal_gyrus') && I.tissue[o] === 2 && I.cand[s][0] === idx('ctx-rh-superiorfrontal'),
    'cortex : gyrus frontal supérieur droit → ctx-rh-superiorfrontal possible'
  );
  ok(
    !I.tissue[at(30, 30, 30)] && !I.labelsIn[at(30, 30, 30)] && I.info.lesionCm3 > 0.4,
    `anomalie (Tumor_core) laissée sans étiquette : ${I.info.lesionCm3} cm³`
  );
  ok(I.info.inHead > 0.9, `dans la tête du T1 : ${(100 * I.info.inHead).toFixed(0)} %`);
}

// ---------------------------------------------------------------- 3. sans nom ; Allen
hdr('3. variantes déduites des volumes');
{
  const I = await SA.fromImport([{ name: 'seg.nii.gz', bytes: await SV.Nifti.encodeGz(mapA) }], conf, meta);
  ok(I.kind === 'siam' && I.info.variant === 'assn' && I.info.variantBy === 'volumes', 'sans nom : AssN reconnue');
  const mapL = siamMap('allen');
  const J = await SA.fromImport([{ name: 'seg.nii.gz', bytes: await SV.Nifti.encodeGz(mapL) }], conf, meta);
  ok(
    J.kind === 'siam' && J.info.variant === 'allen' && J.labelsIn[at(-28, -20, -18)] === idx('Left-Hippocampus'),
    'Allen (étiquettes décalées) reconnue, hippocampe gauche au bon endroit'
  );
  const K = await SA.fromImport([{ name: 'All_lab_Allen_x.nii.gz', bytes: await SV.Nifti.encodeGz(mapL) }], conf, meta);
  ok(K.info.variant === 'allen' && K.info.variantBy === 'nom', 'Allen nommée');
}

// ---------------------------------------------------------------- 4. refine
hdr('4. régions de Desikan dans les gyrus de SIAM');
{
  const sfg = byName('assn', 'R_middle_frontal_gyrus'),
    rmf = idx('ctx-rh-rostralmiddlefrontal'),
    cmf = idx('ctx-rh-caudalmiddlefrontal'),
    pre = idx('ctx-rh-precentral');
  const cand = { [sfg]: [rmf, cmf] },
    cortex = new Uint16Array(10).fill(sfg),
    labels = Uint8Array.from([rmf, rmf, cmf, cmf, cmf, pre, pre, 0, cmf, rmf]);
  const r = SI.refine(labels, cortex, cand);
  ok(
    r.kept === 7 && r.moved === 2 && r.filled === 1 && labels[5] === cmf && labels[7] === cmf && labels[0] === rmf,
    'compatible gardée (7), incompatible ou vide → région la plus fréquente du gyrus (3)'
  );
}

// ---------------------------------------------------------------- 5. tissus ; aseg
hdr('5. carte des tissus SIAM, aseg ordinaire');
{
  const T = { dims: ras.dims, affine: ras.affine, data: new Uint8Array(160 * 200 * 160) };
  for (let o = 0; o < T.data.length; o++) {
    const v = mapA.data[o];
    T.data[o] = !v ? 0 : v === 153 || v === 154 ? 4 : v >= 193 && v <= 214 ? 6 : 1;
  }
  const I = await SA.fromImport([{ name: 'siamV04_sub-01_T1w.nii.gz', bytes: await SV.Nifti.encodeGz(T) }], conf, meta);
  ok(
    I.kind === 'tissue' &&
      I.tissue[at(-30, 0, 0)] === 3 &&
      I.tissue[at(4, 0, 10)] === 1 &&
      I.tissue[at(30, 0, 52)] === 2,
    'tissus SIAM → SB / LCR / SG du modèle'
  );
  const A = { dims: ras.dims, affine: ras.affine, data: new Int16Array(160 * 200 * 160) };
  for (let o = 0; o < A.data.length; o++) {
    const v = mapA.data[o];
    A.data[o] = !v ? 0 : v === 153 ? 41 : v === 154 ? 2 : v === 304 ? 17 : 3;
  }
  const J = await SA.fromImport([{ name: 'aseg.nii.gz', bytes: await SV.Nifti.encodeGz(A) }], conf, meta);
  ok(J.kind === 'aseg', 'aseg FreeSurfer : toujours lu comme aseg');
}

console.log(`\n${nOk} ok, ${nFail} échec(s)`);
process.exit(nFail ? 1 : 0);
