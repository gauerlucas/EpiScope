// node tools/tests/test_procedure_images.mjs — retour du 15 décembre : images d'une intervention situées par rapport à SA
// date (une intervention ancienne n'a souvent aucune IRM d'avant ; le T1 de référence lui est alors postérieur). Synthétique.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

const d = S.newDossier({ pseudo: 'T' });
const add = (modality, date, timepoint) =>
  S.addImaging(d, { modality, date, timepoint, file: `sub-x/anat/${modality}_${date}.nii.gz` });
const t1 = add('T1', '2026-10-08', 'preop'),
  gd = add('T1c', '2026-10-08', 'preop'),
  old = add('T1', '2018-12-01', 'preop'),
  nd = add('FLAIR', '', 'followup');
S.setReference(d, t1);
const p1 = { id: 'P1', type: 'resection', date: '2019-03-25' },
  p2 = { id: 'P2', type: 'resection', date: '2027-01-10' };
let R = S.procedureImages(d, p1);
assert.deepEqual(
  R.before.map(x => x.id),
  [old.id],
  'avant 2019 : l’IRM de 2018 seulement'
);
assert.deepEqual(R.after.map(x => x.id).sort(), [t1.id, gd.id, nd.id].sort(), 'après : 2026, et la sans-date de suivi');
assert.ok(R.refAfter, 'T1 de référence postérieur à l’intervention ancienne');
R = S.procedureImages(d, p2);
assert.ok(!R.refAfter, 'intervention à venir : le T1 de référence est pré-opératoire');
assert.deepEqual(
  R.after.map(x => x.id),
  [nd.id]
);
assert.equal(R.side(gd), 'before');
const dv = S.addImaging(d, {
  modality: 'other',
  date: '2026-10-08',
  file: 'derivatives/x.nii.gz',
  derived: { kind: 'roi' },
});
assert.ok(!S.procedureImages(d, p1).after.includes(dv), 'images dérivées écartées');

// même séance d'IRM : la transformation d'un T1 injecté recalé se reprend pour une SWI du même jour (aucun calcul)
const swi = add('other', '2026-10-08', 'preop');
swi.modalityName = 'SWI';
const ct = add('CT', '2026-10-08', 'postimplant');
assert.deepEqual(S.sessionRegSources(d, swi), [], 'rien de recalé encore');
S.addRegVersion(d, gd, { T: [1, 0, 0, 2, 0, 1, 0, -3, 0, 0, 1, 4, 0, 0, 0, 1], refId: t1.id, method: 'rigide' });
assert.deepEqual(
  S.sessionRegSources(d, swi).map(x => x.id),
  [gd.id],
  'le T1 injecté du même jour'
);
assert.deepEqual(S.sessionRegSources(d, ct), [], 'scanner : pas une séquence de la même IRM');
assert.deepEqual(S.sessionRegSources(d, old), [], 'autre date : non');
const g = S.reuseSessionReg(d, swi, gd);
assert.ok(g && g.session === gd.id && swi.coreg === g, 'version reprise, en service');
assert.deepEqual(g.T, gd.coreg.T, 'même transformation');
assert.equal(S.regVersions(d, swi)[0].label, 'recalée (même séance)');
assert.deepEqual(
  S.sessionRegSources(d, add('T2', '2026-10-08', 'preop')).map(x => x.id),
  [gd.id],
  'une version reprise n’est pas reprise à son tour'
);
assert.equal(S.reuseSessionReg(d, swi, old), null, 'source hors séance refusée');
console.log('test_procedure_images : ok');
