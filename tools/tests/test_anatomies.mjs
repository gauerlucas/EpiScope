// node tools/tests/test_anatomies.mjs — ligne v4 : bibliothèque d'anatomies (une en service, les autres gardées, époques,
// mise en service, retrait par la corbeille et restauration, changement de référence, rangement en fichiers).
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['core', 'nifti', 'provenance', ...STORE_SRC.map(x => x.slice(0, -3)), 'layout'])
  vm.runInThisContext(fs.readFileSync(`src/${f}.js`, 'utf8'));
const S = globalThis.SV.Store,
  M4 = globalThis.SV.Mat4,
  d = S.newDossier({ pseudo: 'ANL' });
d.patient.birthYear = '2008';
const t1 = S.addImaging(d, { modality: 'T1', label: 'T1 SEEG', date: '2025-03-01', ref: true, timepoint: 'preop' }),
  old = S.addImaging(d, { modality: 'T1', label: 'T1 enfance', date: '2014-05-02', timepoint: 'preop' });
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  tr = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
// l'ancien T1 est recalé sur la référence (translation de 5 mm en x)
old.coreg = { T: tr(5, 0, 0), refId: t1.id, validated: true, date: '2025-03-02' };
const mk = (src, date, code) => ({
  status: 'done',
  date,
  refImagingId: src.id,
  refLabel: src.label,
  toTemplate: I.slice(),
  toDisplay: I.slice(),
  brainCenter: [0, 0, 0],
  files: S.anatomyFiles('derivatives/anat/sub-ANL', code),
  segmentation: { method: 'net', name: 'réseau' },
});
// une anatomie d'avant la bibliothèque (sans id ni code) : la normalisation lui en donne, de façon stable
d.anatomy = mk(t1, '2025-03-05T10:00:00.000Z');
delete d.anatomy.files;
d.anatomy.files = { surf: 'derivatives/anat/sub-ANL_space-display_surfaces.episcope' };
S.normalize(d);
assert.equal(d.anatomy.id, 'A20250305100000', 'identifiant tiré de la date (même résultat à chaque lecture)');
assert.equal(d.anatomy.code, 'anat-0001');
assert.equal(d.anatomy.sourceImagingId, t1.id);
assert.deepEqual(d.anatomyKept, []);
S.normalize(d);
assert.equal(d.anatomy.id, 'A20250305100000', 'stable');
// noms de fichiers : la première garde ceux d'avant, les suivantes portent leur numéro
assert.equal(S.anatomyFiles('b', 'anat-0001').seg, 'b_desc-aparcaseg_dseg.nii.gz');
assert.equal(S.anatomyFiles('b', 'anat-0003').surf, 'b_run-03_space-display_surfaces.episcope');
// une anatomie de l'ancien T1 : calculée dans son monde, placée dans celui de la référence (passage rigide), gardée à côté
const code2 = S.nextAnatomyCode(d);
assert.equal(code2, 'anat-0002');
const a2 = mk(old, '2025-03-06T09:00:00.000Z', code2);
a2.code = code2;
a2.sourceImagingId = old.id;
a2.brainCenter = [1, 2, 3];
const mp = S.referenceMap(d, old, t1);
assert.ok(mp, 'passage rigide ancien T1 → référence');
assert.ok(S.expressAnatomy(a2, mp.M, old, t1, mp.validated, '2025-03-06'));
assert.equal(a2.refImagingId, t1.id);
assert.equal(a2.frame.imageId, old.id);
assert.deepEqual(a2.brainCenter, [6, 2, 3], 'centre placé dans le monde de la référence');
assert.deepEqual(
  M4.apply(M4.from(a2.toDisplay), 6, 2, 3).map(v => Math.round(v * 1e6) / 1e6),
  [1, 2, 3],
  'toDisplay part du monde de la référence'
);
S.installAnatomy(d, a2, { service: false });
a2.epoch = 'avant lobectomie frontale (enfance)';
let L = S.anatomyList(d);
assert.deepEqual(
  L.map(r => [r.an.code, r.service, r.onRef]),
  [
    ['anat-0001', true, true],
    ['anat-0002', false, true],
  ]
);
assert.equal(L[1].epoch.label, 'avant lobectomie frontale (enfance)');
assert.equal(L[1].epoch.date, '2014-05-02', 'date de l’époque = celle du T1 à défaut');
S.setWhen(a2, 'epochDate', S.when('2014-04', 'month'));
assert.equal(S.anatomyEpoch(d, a2).date, '2014-04');
assert.equal(L[0].epoch.label, 'pré-opératoire · T1 SEEG', 'sans libellé : temps et nom du T1');
// une nouvelle anatomie en service : l'ancienne est gardée, jamais perdue
const a3 = mk(t1, '2025-03-07T09:00:00.000Z', 'anat-0003');
S.installAnatomy(d, a3, { service: true });
assert.equal(d.anatomy, a3);
assert.equal(a3.code, 'anat-0003');
assert.deepEqual(
  S.anatomyList(d).map(r => r.an.code),
  ['anat-0003', 'anat-0001', 'anat-0002'],
  'en service, puis gardées de la plus récente époque à la plus ancienne'
);
// mise en service d'une gardée
let R = S.useAnatomy(d, a2.id);
assert.ok(R.ok);
assert.equal(d.anatomy, a2);
assert.ok(d.anatomyKept.includes(a3));
assert.equal(S.useAnatomy(d, a2.id).why, 'déjà en service');
// changement de référence : toutes les anatomies écrites dans le monde de l'ancienne la suivent
const t1b = S.addImaging(d, { modality: 'T1', label: 'T1 post-op', date: '2026-01-10' });
t1b.coreg = { T: tr(0, 10, 0), refId: t1.id, validated: true };
const rx = S.reexpress(d, t1, t1b, S.referenceMap(d, t1, t1b));
assert.ok(rx.anatomy);
for (const r of S.anatomyList(d)) assert.equal(r.an.refImagingId, t1b.id, r.an.code + ' suit la référence');
assert.deepEqual(a2.brainCenter, [6, -8, 3], 'passages composés');
assert.equal(a2.frame.imageId, old.id, 'fichiers toujours dans le monde de l’ancien T1');
S.reexpress(d, t1b, t1, S.referenceMap(d, t1b, t1));
assert.deepEqual(a2.brainCenter, [6, 2, 3], 'aller-retour');
assert.equal(a3.frame, undefined, 'revenue sur son T1 : plus de passage');
// une anatomie sans passage vers la référence ne peut pas être mise en service
const lone = S.addImaging(d, { modality: 'T1', label: 'T1 seul', date: '2020-01-01' }),
  a4 = mk(lone, '2025-03-08T09:00:00.000Z');
S.installAnatomy(d, a4, { service: false });
assert.equal(S.anatomyList(d).find(r => r.an === a4).onRef, false);
assert.ok(!S.useAnatomy(d, a4.id).ok);
// retrait par la corbeille, restauration parmi les gardées ; celle en service laisse la place vide
const nT = d.trash.length;
assert.ok(S.dropAnatomy(d, a4.id));
assert.ok(!d.anatomyKept.includes(a4));
assert.equal(d.trash.length, nT + 1);
assert.equal(d.trash.at(-1).kind, 'anatomy');
S.restoreTrash(d, d.trash.at(-1).id);
assert.ok(d.anatomyKept.includes(a4), 'restaurée parmi les gardées');
S.dropAnatomy(d, a2.id);
assert.equal(d.anatomy, null, 'plus d’anatomie en service');
assert.ok(!S.anatomyList(d).some(r => r.service));
S.restoreTrash(d, d.trash.at(-1).id);
assert.ok(d.anatomyKept.includes(a2));
assert.ok(S.useAnatomy(d, a2.id).ok);
// produits gardés : une ligne par anatomie
const K = S.keptProducts(d).filter(x => x.kind === 'anat');
assert.equal(K.length, 4);
assert.equal(K.filter(x => x.active).length, 1);
assert.ok(K.find(x => x.id === 'anat:' + a4.id).stale, 'sans passage : signalée');
// rangement en fichiers : les gardées vont avec l'anatomie en service
const parts = SV.Layout.split(S.recordOf ? S.recordOf(d) : d),
  f = Object.keys(parts.files || parts).find(k => /anatomy/.test(k));
assert.ok(f, 'fichier de l’anatomie');
const fj = (parts.files || parts)[f],
  txt = typeof fj === 'string' ? fj : JSON.stringify(fj);
assert.ok(txt.includes('anatomyKept') && txt.includes('anat-0004'), 'gardées dans le même fichier');
// régions exclues : une anatomie corrigée à la main garde celles de l'anatomie dont elle descend (même corrigée deux fois)
{
  const dd = {
    anatomy: { code: 'anat-0003', segmentation: { method: 'edit', edit: { from: 'anat-0002' } }, lesion: null },
    anatomyKept: [
      { code: 'anat-0001', lesion: { names: ['cavité'], cm3: 42.5, mirrored: 1, removed: 900, key: 'k1' } },
      { code: 'anat-0002', segmentation: { method: 'edit', edit: { from: 'anat-0001' } } },
      { code: 'anat-0009', segmentation: { method: 'edit', edit: { from: 'anat-0009' } } },
    ],
  };
  const L = S.anatomyLesion(dd, dd.anatomy);
  assert.equal(L.key, 'k1');
  assert.equal(L.from, 'anat-0001');
  assert.equal(S.anatomyLesion(dd, dd.anatomyKept[0]).from, '');
  assert.equal(S.anatomyLesion(dd, dd.anatomyKept[2]), null, 'boucle sans fin évitée');
  assert.equal(S.anatomyLesion(dd, { code: 'x' }), null);
}
console.log(
  'OK bibliothèque d’anatomies (codes, époques, en service / gardées, corbeille, changement de référence, fichiers)'
);
