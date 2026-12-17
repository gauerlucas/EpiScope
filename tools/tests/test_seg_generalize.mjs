// node tools/tests/test_seg_generalize.mjs — retours du 15 décembre au soir (données synthétiques) : correction de la
// segmentation peinte sur quelques coupes, généralisée en volume par SV.Vol3D.generalize.
//  - deux coupes axiales parallèles peintes : les coupes d'entre elles reçoivent la forme interpolée ;
//  - la région contestée (l'étiquette que les traits ont remplacée) est reprise autour des traits, dans la portée ;
//  - ni la région voisine non contestée, ni la substance blanche, ni le fond, ni l'autre hémisphère, ni les voxels loin des
//    traits, ni ceux déjà corrigés à la main ne changent ; deux plans orthogonaux donnent leur enveloppe.
import fs from 'fs';
import vm from 'vm';
import assert from 'assert/strict';
globalThis.window = globalThis;
globalThis.SV = globalThis.SV || {};
for (const f of ['src/core.js', 'src/imaging/vol3d.js'])
  vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const V3 = SV.Vol3D;
let n = 0;
const ok = (c, m) => {
  assert.ok(c, m);
  n++;
};
const N = 48,
  dims = [N, N, N],
  at = (i, j, k) => i + N * (j + N * k);
// étiquettes : 5 = cortex mal placé (gauche, i < 24), 6 = cortex voisin (gauche, i ≥ 24), 2 = substance blanche (j < 12),
// 9 = cortex de l'autre hémisphère (k ≥ 40), 0 = fond (bord)
const src = new Uint8Array(N * N * N);
for (let k = 1; k < N - 1; k++)
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) src[at(i, j, k)] = k >= 40 ? 9 : j < 12 ? 2 : i < 24 ? 5 : 6;
const classOf = new Uint8Array(256),
  hemiOf = new Int8Array(256);
classOf[5] = classOf[6] = classOf[7] = classOf[9] = 1;
classOf[2] = 2;
hemiOf[5] = hemiOf[6] = hemiOf[7] = -1;
hemiOf[9] = 1;
hemiOf[2] = -1;
// traits : région 7 peinte en disque (rayon 4) sur les coupes axiales k = 10 et k = 16, centrée en (12, 20)
const lab = Uint8Array.from(src),
  disc = (k, r) => {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) if ((i - 12) ** 2 + (j - 20) ** 2 <= r * r) lab[at(i, j, k)] = 7;
  };
disc(10, 4);
disc(16, 4);
// une correction à la main ailleurs, qui doit rester : (14, 20, 13) remis en 6
lab[at(14, 20, 13)] = 6;
const strokes = [
  { axis: 2, index: 10, value: 7 },
  { axis: 2, index: 16, value: 7 },
];
const R = V3.generalize(lab, src, dims, { strokes, classOf, hemiOf, reach: 3 });
const out = Uint8Array.from(lab);
for (let a = 0; a < R.idx.length; a++) out[R.idx[a]] = R.val[a];
ok(R.idx.length > 0 && R.byValue[7] === R.idx.length, 'des voxels changent, tous vers la région peinte');
for (let k = 11; k <= 15; k++) ok(out[at(12, 20, k)] === 7, `coupe ${k} d'entre les traits remplie au centre`);
ok(out[at(12, 23, 13)] === 7, 'coupe intermédiaire : forme interpolée (bord du disque)');
ok(out[at(14, 20, 13)] === 6, 'correction à la main gardée');
ok(out[at(12, 20, 8)] === 7, 'propagation sous le trait inférieur (2 voxels)');
ok(out[at(12, 20, 5)] === 5, 'hors de portée : inchangé');
ok(out[at(12, 26, 13)] === 7, 'propagation latérale dans la région contestée');
ok(out[at(12, 30, 13)] === 5, 'loin des traits : la région contestée reste');
ok(out[at(25, 20, 13)] === 6, 'région voisine non contestée : intacte');
ok(out[at(12, 11, 13)] === 2, 'substance blanche intacte');
ok(out[at(12, 20, 0)] === 0, 'fond intact');
let other = 0;
for (let k = 40; k < N; k++)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (out[at(i, j, k)] === 7) other++;
ok(other === 0, "l'autre hémisphère n'est pas touché");
// rien à généraliser : traits effacés (annulés) → aucun changement
const R0 = V3.generalize(src, src, dims, { strokes, classOf, hemiOf });
ok(R0.idx.length === 0, 'traits annulés : rien ne change');
// deux plans orthogonaux (axial k = 20, coronal j = 20) : enveloppe dans la région contestée, propagation nulle
const lab2 = Uint8Array.from(src);
for (let j = 16; j <= 24; j++) for (let i = 8; i <= 16; i++) lab2[at(i, j, 20)] = 7;
for (let k = 16; k <= 24; k++) for (let i = 8; i <= 16; i++) lab2[at(i, 20, k)] = 7;
const R2 = V3.generalize(lab2, src, dims, {
  strokes: [
    { axis: 2, index: 20, value: 7 },
    { axis: 1, index: 20, value: 7 },
  ],
  classOf,
  hemiOf,
  reach: 0,
});
const out2 = Uint8Array.from(lab2);
for (let a = 0; a < R2.idx.length; a++) out2[R2.idx[a]] = R2.val[a];
ok(out2[at(12, 17, 17)] === 7, 'enveloppe des plans orthogonaux remplie hors des plans');
ok(out2[at(12, 17, 28)] === 5, 'hors de l’enveloppe : inchangé');
console.log(`test_seg_generalize : ${n} vérifications, toutes bonnes`);
