// node tools/tests/test_plan_docs.mjs — retours du 15 décembre (soir 2) : schéma prévu d'une SEEG joint sur papier (image, PDF),
// rangé dans ex.planDocs (forme des pièces jointes d'un bilan), nom neutre, normalisation, corbeille. Synthétique.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert/strict';
globalThis.window = globalThis;
globalThis.SV = globalThis.SV || {};
for (const f of ['src/core.js', ...STORE]) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = SV.Store;

{
  const d = S.newDossier({ pseudo: 'PD' }),
    ex = S.addExploration(d, { kind: 'seeg', start: '2025-02-01' });
  assert.deepEqual(ex.planDocs, [], 'une SEEG neuve porte une liste vide');
  const out = S.addPlanDocs(d, ex, [
    { file: 'attachments/F1.pdf', mime: 'application/pdf', size: 1200, by: 'LG' },
    { file: 'attachments/F2.jpg', mime: 'image/jpeg', size: 800 },
    { mime: 'image/png' },
  ]);
  assert.equal(out.length, 2, 'une pièce sans fichier écrit est ignorée');
  assert.equal(ex.planDocs[0].name, 'Schéma prévu 1 (PDF)', 'nom neutre, jamais le nom d’origine');
  assert.equal(ex.planDocs[1].name, 'Schéma prévu 2 (image)');
  assert.ok(
    ex.planDocs.every(a => a.id && a.added),
    'identifiant et date'
  );
  // retrait par la corbeille, puis restauration
  const a = ex.planDocs[0];
  S.removePlanDoc(d, ex, a);
  assert.equal(ex.planDocs.length, 1, 'retirée de la liste');
  const t = (d.trash || []).find(e => e.kind === 'attachment');
  assert.ok(t, 'rangée dans la corbeille');
  const r = S.restoreTrash(d, t.id);
  assert.ok(r.ok && ex.planDocs.some(x => x.id === a.id), 'restaurée');
  // normalisation : ancien dossier sans champ, entrée abîmée
  delete ex.planDocs;
  const d2 = S.normalize(JSON.parse(JSON.stringify(d)));
  const ex2 = d2.explorations.find(e => e.kind === 'seeg');
  assert.deepEqual(ex2.planDocs, [], 'ancien dossier : liste créée par normalize');
  ex2.planDocs = [null, { file: 'attachments/F9.pdf', mime: 'application/pdf' }];
  const d3 = S.normalize(JSON.parse(JSON.stringify(d2)));
  const p3 = d3.explorations.find(e => e.kind === 'seeg').planDocs;
  assert.equal(p3.length, 1, 'entrée vide écartée');
  assert.ok(p3[0].id && /PDF/.test(p3[0].name), 'identifiant et nom neutre complétés');
  const d4 = S.normalize(JSON.parse(JSON.stringify(d3)));
  assert.deepEqual(d4.explorations.find(e => e.kind === 'seeg').planDocs, p3, 'normalize idempotente');
  assert.equal(S.planDocs(null).length, 0);
}
console.log('test_plan_docs : ok');
