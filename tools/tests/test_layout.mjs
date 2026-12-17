// node tools/tests/test_layout.mjs — ligne v4 (lot 6a) : rangement d'un sujet en fichiers — découpe, reconstitution à l'identique,
// fichiers touchés par une modification. Données fabriquées.
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['core', 'provenance', ...STORE_SRC.map(x => x.slice(0, -3)), 'bids', 'layout'])
  vm.runInThisContext(fs.readFileSync(`src/${f}.js`, 'utf8'));
const S = globalThis.SV.Store,
  P = globalThis.SV.Prov,
  Y = globalThis.SV.Layout;
const d = S.newDossier({ pseudo: 'RANG' });
d.subject = S.makeSubject('HFAR', 42);
d.identity = Object.assign(d.identity || {}, {
  lastName: 'NOM-FABRIQUÉ',
  firstName: 'Prénom',
  birthDate: '2010-05-06',
});
const p1 = S.addExploration(d, { kind: 'phase1', start: '2024-11-04' }),
  sg = S.addExploration(d, { kind: 'seeg', start: '2025-03-10' }),
  sg2 = S.addExploration(d, { kind: 'seeg', start: '2026-01-10' });
const z1 = S.addSeizure(d, p1.id, { label: 'Crise 1', datetime: '2024-11-05T03:10' }),
  z2 = S.addSeizure(d, sg.id, { label: 'Crise 2', datetime: '2025-03-12T04:52' }),
  z3 = S.addSeizure(d, null, { label: 'Crise rapportée' });
S.addImaging(d, { modality: 'T1', label: 'T1', date: '2024-10-01', ref: true });
S.addExam(d, { kind: 'neuropsy', date: '2024-10-10', title: 'Bilan', conclusion: 'RAS' });
sg.electrodes = [
  {
    id: 'e1',
    name: 'A',
    hemi: 'L',
    plan: { tip: [0, 0, 0], entry: [0, 0, 50] },
    real: {
      tip: [1, 0, 0],
      entry: [1, 0, 40],
      n: 2,
      contacts: [
        [1, 0, 0],
        [1, 0, 3.5],
      ],
    },
  },
];
S.addLocVersion(d, sg, 'LG');
sg.stims = [
  { id: 's1', eid: 'e1', a: 1, b: 2, mA: 1, mode: 'shock' },
  { id: 's2', eid: 'e1', a: 1, b: 2, mA: 2, mode: 'shock' },
];
sg.thermo = [{ id: 't1', eid: 'e1', a: 1, b: 2 }];
sg.recordings = [S.bindRec({ id: 'recA', title: 'tracé A', seizureId: z2.id })];
const q = { id: 'qEI', name: 'EI · tracé A', ieeg: 'recA', seizureId: z2.id, method: 'ei', values: { 'A1-2': 0.7 } };
sg.quant = [q];
const r = P.make({
  method: 'ei',
  by: 'LG',
  label: q.name,
  params: { lambda: 8 },
  scope: { explorationId: sg.id, recordingId: 'recA', seizureId: z2.id, slot: q.id },
  outputs: { values: q.values },
});
S.keepComputation(d, q, r);
S.addInterGroup(sg, { when: '2025-03-11', vig: 'S' });
const m1 = S.addMeeting(d, { date: '2025-04-01', kind: 'post_seeg', explorationId: sg.id }),
  m2 = S.addMeeting(d, { date: '2025-04-01', kind: 'post_seeg', explorationId: sg.id });
S.addGalleryItem(d, { explorationId: sg.id, title: 'capture' });
S.discard(d, { kind: 'stimulation', label: 's', list: 'explorations', id: sg.id, field: 'stims', item: sg.stims[0] });
const rec = JSON.parse(JSON.stringify(S.recordOf(d)));

// 1. découpe : l'arbre du plan, un fichier par entité
const { sub, files } = Y.split(rec),
  paths = Object.keys(files).sort();
assert.equal(sub, 'sub-HFAR0042');
const has = re => paths.some(p => re.test(p)),
  count = re => paths.filter(p => re.test(p)).length;
assert.ok(has(/^sourcedata\/sub-HFAR0042\/sub-HFAR0042_identity\.json$/));
assert.ok(has(/^derivatives\/episcope-clinical\/sub-HFAR0042\/sub-HFAR0042_record\.json$/));
assert.equal(
  count(/^derivatives\/episcope-semiology\/sub-HFAR0042\/sub-HFAR0042_sz-\d{4}_seizure\.json$/),
  3,
  'une crise par fichier, nommée par son code'
);
assert.equal(count(/_exploration\.json$/), 3);
assert.ok(has(/episcope-clinical\/sub-HFAR0042\/ses-seeg1\/sub-HFAR0042_ses-seeg1_implantation\.json$/));
assert.ok(
  has(/ses-seeg1_stimulations\.json$/) &&
    has(/ses-seeg1_thermocoagulations\.json$/) &&
    has(/ses-seeg1_interictal\.json$/) &&
    has(/ses-seeg1_recordings\.json$/)
);
assert.ok(
  has(/^derivatives\/episcope-ieeg\/sub-HFAR0042\/ses-seeg1\/sub-HFAR0042_ses-seeg1_sets\.json$/) &&
    has(
      /^derivatives\/episcope-ieeg\/sub-HFAR0042\/ses-seeg1\/ieeg\/sub-HFAR0042_ses-seeg1_sz-0002_desc-ei01_quant\.json$/
    )
);
assert.ok(
  !paths.some(p =>
    /ses-(?!seeg1)[a-z0-9]+_(implantation|stimulations|thermocoagulations|interictal|sets)\.json$/.test(p)
  ),
  'pas de fichier pour une partie vide : ni implantation, ni stimulations, ni thermocoagulations pour un EEG de scalp ou une SEEG sans rien ' +
    paths.filter(p => /_(implantation|stimulations|thermocoagulations)\.json$/.test(p)).join(' ')
);
{
  const dq = JSON.parse(JSON.stringify(rec));
  dq.explorations[0].quant = [{ id: 'qScalp', name: 'Pointes', values: { F7: 3 } }];
  const fq = Y.split(dq).files;
  assert.ok(
    Object.keys(fq).some(p => /^derivatives\/episcope-eeg\/.*_sets\.json$/.test(p)),
    'jeux d’une exploration de scalp dans episcope-eeg'
  );
  assert.equal(JSON.stringify(Y.join(fq)), JSON.stringify(dq));
}
assert.equal(count(/_staff-20250401b?\.json$/), 2, 'deux staffs du même jour : deux fichiers');
assert.ok(has(/^derivatives\/episcope-anat\/sub-HFAR0042\/sub-HFAR0042_imaging\.json$/));
assert.ok(has(/^\.episcope\/trash\/sub-HFAR0042\/sub-HFAR0042_trash\.json$/));
// 2. l'identité n'est que dans sourcedata ; aucun nom de fichier ne la porte
for (const [p, f] of Object.entries(files)) {
  assert.ok(!/NOM-FABRIQU|Prénom/.test(p));
  if (!p.startsWith('sourcedata/'))
    assert.ok(!/NOM-FABRIQUÉ/.test(JSON.stringify(f)), 'identité hors de sourcedata : ' + p);
}
// 3. reconstitution à l'identique (ordre des listes et des champs compris)
assert.equal(JSON.stringify(Y.join(files)), JSON.stringify(rec));
assert.ok(Y.roundTrip(rec).ok);
assert.equal(
  JSON.stringify(Y.join(JSON.parse(JSON.stringify(files)))),
  JSON.stringify(rec),
  'après un passage par le disque (JSON)'
);
assert.equal(JSON.stringify(S.recordOf(d)), JSON.stringify(rec), 'découper ne modifie pas le dossier');
// 4. un enregistrement par fichier ne réécrirait que le fichier de l'entité modifiée
const d2 = JSON.parse(JSON.stringify(rec));
d2.explorations[1].thermo[0].b = 3;
let ch = Y.changed(files, Y.split(d2).files);
assert.deepEqual(
  ch.map(c => [c[0].replace(/.*_/, ''), c[1]]),
  [['thermocoagulations.json', 'changé']]
);
d2.seizures[1].label = 'Crise 2 bis';
ch = Y.changed(files, Y.split(d2).files);
assert.deepEqual(
  ch.map(c => c[0].replace(/.*sub-HFAR0042_/, '')),
  ['ses-seeg1_thermocoagulations.json', 'sz-0002_seizure.json']
);
d2.seizures.push(Object.assign({}, d2.seizures[0], { id: 'Znew', code: 'sz-0009' }));
ch = Y.changed(files, Y.split(d2).files);
assert.ok(
  ch.some(c => c[1] === 'ajouté' && /sz-0009_seizure/.test(c[0])) && ch.some(c => /_record\.json$/.test(c[0])),
  'nouvelle crise : son fichier, et la fiche (ordre des crises)'
);
// 4b. un nouveau calcul = un nouveau fichier ; celui d'avant n'est pas réécrit sauf pour dire qu'il est remplacé
const r2 = P.make({
  method: 'ei',
  by: 'LG',
  label: q.name,
  params: { lambda: 10 },
  scope: { explorationId: sg.id, recordingId: 'recA', seizureId: z2.id, slot: q.id },
  outputs: { values: { 'A1-2': 0.5 } },
});
S.keepComputation(d, q, r2);
const f3 = Y.split(JSON.parse(JSON.stringify(S.recordOf(d)))).files;
ch = Y.changed(files, f3);
assert.ok(
  ch.some(c => c[1] === 'ajouté' && /sz-0002_desc-ei02_quant\.json$/.test(c[0])),
  'desc-ei02 ajouté'
);
assert.ok(
  !ch.some(c => /_exploration\.json$|_seizure\.json$|_staff-/.test(c[0])),
  'ni la fiche de l’exploration, ni les crises, ni les staffs'
);
assert.ok(Y.roundTrip(JSON.parse(JSON.stringify(S.recordOf(d)))).ok);
assert.ok(Y.longest(f3).length < 150, 'chemins courts (Windows)');
// 5. résumé par dossier ; dossier vide ; fiche absente refusée
const D = Y.describe(files);
assert.deepEqual(
  D.map(x => x.root),
  Y.FOLDERS.map(f => f[0])
);
assert.equal(
  D.reduce((s, x) => s + x.n, 0),
  paths.length,
  'chaque fichier est dans un des dossiers du plan'
);
assert.ok(D.find(x => x.root === 'derivatives/episcope-semiology').n === 3);
const e0 = JSON.parse(JSON.stringify(S.recordOf(S.newDossier({ pseudo: 'VIDE' }))));
assert.ok(Y.roundTrip(e0).ok, 'dossier neuf');
assert.throws(() => Y.join({ 'x.json': { kind: 'seizure', data: {} } }));
// ---- lot 6h : un calcul = une table des valeurs (.tsv) et sa fiche (.json)
{
  const qp = paths.find(p => /_sz-0002_desc-ei01_quant\.json$/.test(p)),
    tp = qp.replace(/\.json$/, '.tsv');
  assert.ok(files[tp], 'table des valeurs à côté de la fiche du calcul');
  assert.equal(files[qp].data.outputs.values, '@tsv', 'la fiche ne répète pas les valeurs');
  const txt = Y.text(files[tp]);
  assert.equal(txt, 'name\tvalue\nA1-2\t0.7\n');
  assert.deepEqual(Y.parse(tp, txt), files[tp], 'relue à l’identique');
  assert.equal(Y.hash(Y.parse(tp, txt)), Y.hash(files[tp]));
  assert.deepEqual(Y.parse(qp, Y.text(files[qp])), files[qp]);
  const back = {};
  for (const [p, f] of Object.entries(files)) back[p] = Y.parse(p, Y.text(f));
  assert.equal(JSON.stringify(Y.join(back)), JSON.stringify(rec), 'tout le sujet, par le texte de chaque fichier');
  const noTab = Object.assign({}, files);
  delete noTab[tp];
  assert.throws(() => Y.join(noTab), /table des valeurs absente/);
  assert.throws(() => Y.parse(tp, 'voie\tvaleur\nA\t1\n'), /illisible/);
  // des valeurs qui ne sont pas une table simple restent dans la fiche ; un dossier rangé avant le lot 6h (valeurs dans la fiche) se relit
  const odd = JSON.parse(JSON.stringify(rec));
  odd.results[0].outputs.values = { 'A1-2': 0.7, 'A2-3': null };
  const fo = Y.split(odd).files;
  assert.ok(!Object.keys(fo).some(p => /\.tsv$/.test(p)));
  assert.equal(JSON.stringify(Y.join(fo)), JSON.stringify(odd));
  const old = Object.assign({}, files);
  delete old[tp];
  old[qp] = JSON.parse(JSON.stringify(files[qp]));
  old[qp].data.outputs.values = { 'A1-2': 0.7 };
  assert.equal(JSON.stringify(Y.join(old)), JSON.stringify(rec), 'découpe d’avant : valeurs dans la fiche');
  assert.match(Y.what(tp, 'values'), /^valeurs du calcul ei01 \(ses-seeg1\)$/);
}
// ---- lot 6f : fusion de deux enregistrements du même sujet (base = l'état lu, ici, ailleurs)
{
  const C = o => JSON.parse(JSON.stringify(o)),
    base = C(rec),
    EX = (r, id) => r.explorations.find(e => e.id === id);
  // a. chacun son objet : ici une stimulation modifiée, ailleurs une crise modifiée et un bilan ajouté — tout est réuni
  const mine = C(base),
    theirs = C(base);
  EX(mine, sg.id).stims[0].mA = 3;
  mine.journal.push({ t: '2099-05-01T10:00:00.000Z', user: 'A', action: 'edit', kind: 'stim', id: 's2', text: 'ici' });
  theirs.seizures.find(z => z.id === z2.id).label = 'Crise 2 (revue)';
  theirs.exams.push({ id: 'xNew', kind: 'eeg', date: '2025-04-20', title: 'EEG de contrôle' });
  theirs.journal.push({
    t: '2099-05-01T09:00:00.000Z',
    user: 'B',
    action: 'edit',
    kind: 'seizure',
    id: z2.id,
    text: 'ailleurs',
  });
  theirs.revision = (base.revision || 0) + 1;
  theirs.updated = '2025-05-01T09:00:01.000Z';
  const R = Y.mergeRecords(base, mine, theirs);
  assert.ok(R.ok, 'objets différents : fusion sans conflit ' + JSON.stringify(R.conflicts));
  assert.equal(EX(R.record, sg.id).stims[0].mA, 3);
  assert.equal(R.record.seizures.find(z => z.id === z2.id).label, 'Crise 2 (revue)');
  assert.ok(R.record.exams.some(x => x.id === 'xNew'));
  assert.deepEqual(
    R.record.journal.slice(-2).map(j => j.text),
    ['ailleurs', 'ici'],
    'journal : les lignes des deux, par heure'
  );
  assert.ok(Y.roundTrip(R.record).ok);
  const parts = Y.mergedParts(R);
  assert.ok(
    parts.includes('crise sz-0002') && parts.includes('bilans') && !parts.some(x => /journal|fiche du sujet/.test(x)),
    'parties reprises, en clair : ' + parts.join(', ')
  );
  // b. le même fichier, deux entités : deux stimulations différentes de la même exploration
  const m2 = C(base),
    t2 = C(base);
  EX(m2, sg.id).stims[0].mA = 3;
  EX(t2, sg.id).stims.push({ id: 's9', eid: 'e1', a: 1, b: 2, mA: 4, mode: 'train' });
  EX(t2, sg.id).note = 'note d’ailleurs';
  const R2 = Y.mergeRecords(base, m2, t2);
  assert.ok(R2.ok);
  assert.deepEqual(
    EX(R2.record, sg.id).stims.map(x => [x.id, x.mA]),
    [
      ['s2', 3],
      ['s9', 4],
    ],
    'même fichier, entités différentes : les deux'
  );
  assert.equal(EX(R2.record, sg.id).note, 'note d’ailleurs');
  // c. la même entité, deux champs : fusion ; le même champ, deux valeurs : conflit nommé, rien n'est fusionné
  const m3 = C(base),
    t3 = C(base);
  EX(m3, sg.id).stims[0].mA = 3;
  EX(t3, sg.id).stims[0].mode = 'train';
  const R3 = Y.mergeRecords(base, m3, t3);
  assert.ok(R3.ok);
  assert.deepEqual([EX(R3.record, sg.id).stims[0].mA, EX(R3.record, sg.id).stims[0].mode], [3, 'train']);
  const t4 = C(base);
  EX(t4, sg.id).stims[0].mA = 5;
  const R4 = Y.mergeRecords(base, m3, t4);
  assert.ok(!R4.ok && !R4.record);
  assert.equal(R4.conflicts.length, 1);
  assert.match(R4.conflicts[0].what, /^stimulations \(ses-seeg1\)/);
  assert.match(R4.conflicts[0].at, /stims\.s2\.mA$/);
  // d. une liste sans identifiants (positions des plots) n'est jamais mélangée : changée des deux côtés = conflit
  const m5 = C(base),
    t5 = C(base);
  EX(m5, sg.id).electrodes[0].real.contacts[0] = [2, 0, 0];
  EX(t5, sg.id).electrodes[0].real.contacts[1] = [1, 0, 4];
  const R5 = Y.mergeRecords(base, m5, t5);
  assert.ok(!R5.ok, 'positions des plots : pas de mélange');
  assert.match(R5.conflicts[0].what, /^implantation \(ses-seeg1\) : A/);
  // e. retiré ici, modifié ailleurs : conflit ; retiré ici, intact ailleurs : retiré ; ajouté des deux côtés : les deux
  const m6 = C(base),
    t6 = C(base);
  EX(m6, sg.id).stims = [];
  EX(t6, sg.id).stims[0].mA = 9;
  const R6 = Y.mergeRecords(base, m6, t6);
  assert.ok(!R6.ok);
  assert.ok(
    R6.conflicts.some(c => /^stimulations \(ses-seeg1\)/.test(c.what)),
    'toutes retirées ici, une modifiée ailleurs'
  );
  {
    const m6b = C(base),
      t6b = C(base);
    EX(m6b, sg.id).stims = EX(m6b, sg.id).stims.concat([{ id: 's7', eid: 'e1', a: 1, b: 2, mA: 1, mode: 'shock' }]);
    m6b.exams[0].title = 'Bilan (ici)';
    t6b.exams = [];
    const R6b = Y.mergeRecords(base, m6b, t6b);
    assert.ok(
      !R6b.ok && R6b.conflicts.some(c => /^bilans/.test(c.what) && /retiré ailleurs/.test(c.why || '')),
      'modifié ici, retiré ailleurs'
    );
  }
  const m7 = C(base),
    t7 = C(base);
  m7.exams = [];
  t7.lesions = (t7.lesions || []).concat([{ id: 'lNew', type: 'FCD' }]);
  m7.seizures.push({ id: 'zMine', label: 'ici', code: 'sz-0091' });
  t7.seizures.push({ id: 'zTheirs', label: 'ailleurs', code: 'sz-0092' });
  m7.counters.sz = 91;
  t7.counters.sz = 92;
  const R7 = Y.mergeRecords(base, m7, t7);
  assert.ok(R7.ok, JSON.stringify(R7.conflicts));
  assert.equal((R7.record.exams || []).length, 0);
  assert.ok(R7.record.lesions.some(l => l.id === 'lNew'));
  assert.deepEqual(
    R7.record.seizures
      .slice(-2)
      .map(z => z.id)
      .sort(),
    ['zMine', 'zTheirs']
  );
  assert.equal(R7.record.counters.sz, 92, 'compteur : le plus avancé');
  // f. deux crises nouvelles du même code (créées chacune de son côté) : celle de ce poste est renumérotée à la suite, plus de conflit
  const m8 = C(base),
    t8 = C(base);
  m8.seizures.push({ id: 'zA', label: 'ici', code: 'sz-0050' });
  t8.seizures.push({ id: 'zB', label: 'ailleurs', code: 'sz-0050' });
  {
    const R8 = Y.mergeRecords(base, m8, t8);
    assert.ok(R8.ok, 'même code des deux côtés : fusion ' + JSON.stringify(R8.conflicts || []));
    const Z = Object.fromEntries(R8.record.seizures.filter(z => ['zA', 'zB'].includes(z.id)).map(z => [z.id, z.code]));
    assert.deepEqual(Z, { zA: 'sz-0051', zB: 'sz-0050' }, 'la crise de l’autre poste garde son code');
    assert.deepEqual(R8.renumbered, [{ kind: 'seizure', id: 'zA', from: 'sz-0050', to: 'sz-0051' }]);
    assert.ok(R8.record.counters.sz >= 51, 'compteur avancé');
    const m9 = C(base),
      t9 = C(base);
    m9.results = (m9.results || []).concat([
      { id: 'rA', method: 'ei', scope: { slot: 'qX' }, n: 4, outputs: { values: { a: 1 } } },
    ]);
    t9.results = (t9.results || []).concat([
      { id: 'rB', method: 'ei', scope: { slot: 'qX' }, n: 4, outputs: { values: { a: 2 } } },
    ]);
    assert.deepEqual(
      Y.renumberMine(base, m9, t9),
      [{ kind: 'result', id: 'rA', from: 4, to: 5 }],
      'deux calculs du même numéro dans un jeu : celui de ce poste passe à la suite'
    );
    assert.deepEqual(Y.renumberMine(base, C(base), C(base)), []);
  }
  // g. rien de changé ailleurs, ou la même modification des deux côtés : le dossier d'ici, sans conflit
  const R9 = Y.mergeRecords(base, m3, C(m3));
  assert.ok(R9.ok && !R9.theirs.length);
  assert.equal(JSON.stringify(R9.record), JSON.stringify(m3));
}
console.log(`OK rangement en fichiers (${paths.length} fichiers, reconstitution à l'identique)`);
