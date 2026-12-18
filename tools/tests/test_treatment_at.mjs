// node tools/tests/test_treatment_at.mjs — audit P32 : le « Traitement à l'admission » d'une exploration se reprend du
// dossier (traitement en cours à la date de début), sans être ressaisi. Synthétique.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

const d = S.newDossier({ pseudo: 'T' });
assert.equal(S.treatmentAt(d, '2026-03-01'), null, 'dossier sans traitement');
d.patient.aeds = 'molécule A 100 mg × 2';
d.patient.aedsSince = '2025-06';
S.addAed(d, { date: '2023', end: '2024-02', text: 'molécule B' });
S.addAed(d, { date: '2024-02', end: '2025-06', text: 'molécule C' });
let T = S.treatmentAt(d, '2026-03-01');
assert.equal(T.from, 'current');
assert.equal(T.text, 'molécule A 100 mg × 2');
assert.equal(T.since, '2025-06');
T = S.treatmentAt(d, '2024-11-15');
assert.equal(T.from, 'history', 'avant le traitement actuel : l’historique');
assert.equal(T.text, 'molécule C');
assert.equal(S.treatmentAt(d, '2023-05-02').text, 'molécule B');
assert.equal(S.treatmentAt(d, '2022-01-01'), null, 'avant tout traitement daté');
assert.equal(S.treatmentAt(d, '').from, 'current', 'sans date : le traitement actuel');
d.patient.aedsSince = '';
assert.equal(S.treatmentAt(d, '2020-01-01').from, 'current', 'traitement actuel sans date de début : retenu');
console.log('test_treatment_at : ok');
