// 4.0 — outils de volume sans segmentation et corrections d'étiquettes (SV.Vol3D, sans DOM) sur un fantôme synthétique :
// cerveau (SB 110, SG 70), cavité de LCR (20) entourée d'un liseré gliotique (45) ; aimant au signal, trous, fermeture,
// remplissage en miroir d'une lésion, composante d'étiquette, îlots.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.window = globalThis;
globalThis.SV = {};
for (const f of ['src/core.js', 'src/imaging/vol3d.js'])
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
const V = SV.Vol3D,
  N = 48,
  dims = [N, N, N],
  n = N * N * N,
  at = (i, j, k) => i + N * (j + N * k);
const img = new Float32Array(n),
  truth = { cav: new Uint8Array(n), rim: new Uint8Array(n) };
for (let k = 0; k < N; k++)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const t = at(i, j, k),
        r = Math.hypot(i - 24, j - 24, k - 24),
        rc = Math.hypot(i - 14, j - 24, k - 24);
      img[t] = r > 20 ? 2 : r > 17 ? 70 : 110;
      if (rc < 5) {
        img[t] = 20;
        truth.cav[t] = 1;
      } else if (rc < 7) {
        img[t] = 45;
        truth.rim[t] = 1;
      }
      img[t] += ((i * 7 + j * 13 + k * 17) % 5) - 2;
    }
const disc = (c, r) => {
  const o = [];
  for (let k = -r; k <= r; k++)
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) if (i * i + j * j + k * k <= r * r) o.push(at(c[0] + i, c[1] + j, c[2] + k));
  return o;
};
// aimant : un clic dans la cavité la remplit sans déborder dans le liseré ni le cerveau
const a = V.magnet(img, dims, disc([14, 24, 24], 1), { tol: 2.5, reach: 30 });
let inC = 0,
  out = 0;
for (let t = 0; t < n; t++)
  if (a.mask[t]) {
    if (truth.cav[t]) inC++;
    else out++;
  }
assert.ok(
  inC / V.count(truth.cav) > 0.95 && out === 0,
  `aimant dans la cavité : ${inC}/${V.count(truth.cav)} voxels, ${out} dehors`
);
// second clic sur le liseré gliotique : le liseré, pas la substance blanche voisine
const b = V.magnet(img, dims, disc([14, 24, 30], 0).concat(disc([14, 24, 18], 0)), { tol: 2.5, reach: 30 });
let inR = 0,
  outR = 0;
for (let t = 0; t < n; t++)
  if (b.mask[t]) {
    if (truth.rim[t]) inR++;
    else if (!truth.cav[t]) outR++;
  }
assert.ok(
  inR / V.count(truth.rim) > 0.8 && outR < 0.05 * V.count(truth.rim),
  `aimant sur le liseré : ${inR}/${V.count(truth.rim)}, ${outR} hors liseré`
);
// portée : la croissance s'arrête à reach voxels des graines
const c = V.magnet(img, dims, disc([24, 24, 30], 1), { tol: 3, reach: 4 });
let far = 0;
for (let k = 0; k < N; k++)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      if (c.mask[at(i, j, k)] && Math.abs(i - 24) + Math.abs(j - 24) + Math.abs(k - 30) > 4 + 3) far++;
assert.equal(far, 0, 'aimant borné par la portée');
assert.equal(V.magnet(img, dims, [], {}).mask, null, 'sans graine : rien');
// trous comblés, fermeture
const shellOnly = V.subtract(V.dilate(truth.cav, dims, 1), truth.cav),
  filled = V.fillHoles(shellOnly, dims);
assert.ok(V.count(filled) >= V.count(shellOnly) + 0.95 * V.count(truth.cav), 'trou intérieur comblé');
assert.ok(V.count(V.close(truth.cav, dims, 1)) >= V.count(truth.cav), 'fermeture : rien de perdu');
// remplissage en miroir : la cavité (côté i < 24) prend le signal symétrique (cerveau sain, 110 ou 70)
assert.equal(V.lrAxis([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 0);
assert.equal(V.lrAxis([0, 0, -1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]), 2);
const les = V.dilate(truth.cav, dims, 2),
  mf = V.mirrorFill(img, dims, les, { axis: 0 });
let mean = 0;
for (let t = 0; t < n; t++) if (les[t]) mean += mf.data[t];
mean /= V.count(les);
assert.ok(
  mf.mirrored === mf.n && mean > 80 && Math.abs(mf.center - 23.5) < 1.5,
  `lésion remplie en miroir : ${mf.mirrored}/${mf.n}, moyenne ${mean.toFixed(0)}, centre ${mf.center.toFixed(1)}`
);
const both = Uint8Array.from(les);
for (let t = 0; t < n; t++)
  if (les[t]) {
    const i = t % N;
    both[t + (47 - 2 * i)] = 1;
  }
const mb = V.mirrorFill(img, dims, both, { axis: 0, center: 23.5 });
assert.ok(
  mb.mirrored === 0 && Math.abs(mb.mean - mb.data[at(14, 24, 24)]) < 1e-3,
  'lésion bilatérale : moyenne autour de la lésion'
);
// étiquettes : composante (3D, puis limitée au plan), îlots
const lab = new Uint8Array(n);
for (let t = 0; t < n; t++) lab[t] = truth.cav[t] ? 5 : truth.rim[t] ? 6 : 0;
lab[at(40, 40, 40)] = 5;
lab[at(41, 40, 40)] = 5;
assert.equal(V.component(lab, dims, at(14, 24, 24)).length, V.count(truth.cav), 'composante 3D de l’étiquette cliquée');
const pl = V.component(lab, dims, at(14, 24, 24), 2);
assert.ok(
  pl.length > 0 && pl.length < V.count(truth.cav) && [...pl].every(t => ((t / (N * N)) | 0) === 24),
  'composante limitée au plan'
);
assert.deepEqual(
  [...V.islands(lab, dims, 5, 10)].sort((x, y) => x - y),
  [at(40, 40, 40), at(41, 40, 40)],
  'îlot de 2 voxels de l’étiquette 5'
);
console.log('OK outils de lésion et de correction (aimant, trous, miroir, composantes, îlots)');
