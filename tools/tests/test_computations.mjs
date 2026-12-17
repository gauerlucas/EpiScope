// node tools/tests/test_computations.mjs — ligne v4 (lot 4a) : calculs gardés côte à côte, un seul en service, « Choisir »,
// corbeille d'un calcul, ligne de source, tableau des résultats. Données fabriquées.
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['core', 'provenance', ...STORE_SRC.map(x => x.slice(0, -3)), 'trust'])
  vm.runInThisContext(fs.readFileSync(`src/${f}.js`, 'utf8'));
const S = globalThis.SV.Store,
  P = globalThis.SV.Prov,
  T = globalThis.SV.Trust;
const d = S.newDossier({ pseudo: 'CALC' }),
  ex = S.addExploration(d, { kind: 'seeg', start: '2025-03-01' });
const z1 = S.addSeizure(d, ex.id, { datetime: '2025-03-02T04:52', label: 'Crise 1' }),
  z2 = S.addSeizure(d, ex.id, { datetime: '2025-03-04T11:10', label: 'Crise 2' });
ex.recordings = [
  { id: 'recA', title: 'tracé A', seizureId: z1.id },
  { id: 'recB', title: 'tracé B', seizureId: z2.id },
  { id: 'recC', title: 'tracé C' },
];
ex.quant = ex.quant || [];
let tick = 0;
const compute = (q, method, values, by, extra) => {
  Object.assign(q, { values, method, source: 'calcul ' + ++tick }, extra || {});
  const r = P.make({
    method,
    by,
    label: q.name,
    note: q.source,
    params: { n: tick },
    scope: { explorationId: ex.id, recordingId: q.ieeg, seizureId: q.seizureId || null, slot: q.id },
    outputs: { values },
  });
  r.created = new Date(Date.UTC(2025, 2, 5, 10, tick)).toISOString();
  return S.keepComputation(d, q, r);
};
const q = { id: 'qEI1', name: 'EI · tracé A', ieeg: 'recA', seizureId: z1.id, cmap: 'inferno', mode: 'both' };
ex.quant.push(q);

// 1. premier calcul : en service, pas « retenu »
let k = compute(q, 'ei', { "A'1-2": 0.8, "B'3-4": 0.2 }, 'LG', { thr: 0.3 });
assert.equal(k.beside, false);
assert.equal(k.n, 1);
let C = S.computations(d, q);
assert.deepEqual(
  C.map(c => [c.n, c.inUse, c.chosen]),
  [[1, true, false]]
);
assert.equal(q.resultId, k.r.id);
assert.equal(T.of.quant(d, q).status, 'check', 'calculé, pas encore retenu par un clinicien');

// 2. sans choix d'une personne, un nouveau calcul entre en service ; le précédent reste gardé, avec ses valeurs
const r1 = k.r;
k = compute(q, 'ei', { "A'1-2": 0.5, "B'3-4": 0.6 }, 'MB', { thr: 0.4 });
const r2 = k.r;
assert.equal(k.beside, false);
assert.equal(k.n, 2);
C = S.computations(d, q);
assert.deepEqual(
  C.map(c => [c.n, c.inUse, c.r.status]),
  [
    [1, false, 'superseded'],
    [2, true, 'current'],
  ]
);
assert.deepEqual(r1.outputs.values, { "A'1-2": 0.8, "B'3-4": 0.2 }, 'le calcul remplacé garde ses valeurs');

// 3. « Choisir » le premier : le jeu reprend ses valeurs et ses champs, il est « retenu »
S.chooseComputation(d, q, r1.id, 'LG');
assert.deepEqual(q.values, { "A'1-2": 0.8, "B'3-4": 0.2 });
assert.equal(q.thr, 0.3, 'champs du calcul repris');
assert.equal(q.source, 'calcul 1');
assert.equal(q.resultId, r1.id);
assert.equal(q.cmap, 'inferno', 'réglages d’affichage du jeu intacts');
assert.equal(q.choice.by, 'LG');
assert.equal(q.valuesHash, P.hashJSON(q.values));
C = S.computations(d, q);
assert.deepEqual(
  C.map(c => [c.n, c.inUse, c.chosen, c.r.status]),
  [
    [1, true, true, 'current'],
    [2, false, false, 'kept'],
  ]
);
assert.equal(T.of.quant(d, q).status, 'validated', 'un calcul retenu par une personne est « validé »');
assert.ok(
  d.journal.some(j => j.action === 'choose' && j.id === r1.id),
  'le choix est au journal'
);

// 4. le calcul en service est retenu : un nouveau calcul se range à côté, le jeu ne change pas
k = compute(q, 'ei', { "A'1-2": 0.1, "B'3-4": 0.9 }, 'LG', { thr: 0.9 });
const r3 = k.r;
assert.equal(k.beside, true);
assert.equal(k.n, 3);
assert.equal(q.resultId, r1.id);
assert.deepEqual(q.values, { "A'1-2": 0.8, "B'3-4": 0.2 });
assert.equal(q.thr, 0.3);
assert.equal(q.source, 'calcul 1');
assert.deepEqual(r3.outputs.values, { "A'1-2": 0.1, "B'3-4": 0.9 });
assert.equal(r3.outputs.set.thr, 0.9, 'le nouveau calcul garde ses propres champs');
assert.equal(r3.status, 'kept');
C = S.computations(d, q);
assert.deepEqual(
  C.map(c => [c.n, c.inUse]),
  [
    [1, true],
    [2, false],
    [3, false],
  ]
);
assert.equal(r1.status, 'current', 'le calcul retenu n’est pas remplacé');

// 5. corbeille : les numéros ne se décalent pas ; restaurable. Le calcul en service se retire aussi (auteur, 5 décembre) :
//    le calcul gardé le plus récent prend sa place, sans être « retenu » ; le seul calcul d'un jeu ne se retire pas seul.
{
  const q9 = { id: 'q-seul', name: 'jeu à un calcul', values: {} },
    d9 = S.newDossier({}),
    e9 = S.addExploration(d9, { kind: 'seeg' });
  e9.quant.push(q9);
  const r9 = {
    id: 'r-seul',
    method: 'ei',
    methodVersion: '1',
    created: '2025-01-01T00:00:00Z',
    status: 'current',
    scope: { slot: q9.id },
    outputs: { values: { a: 1 } },
  };
  S.keepComputation(d9, q9, r9);
  assert.equal(S.trashComputation(d9, q9, r9.id), null, 'le seul calcul d’un jeu ne part pas seul à la corbeille');
  const r10 = {
    id: 'r-deux',
    method: 'ei',
    methodVersion: '1',
    created: '2025-01-02T00:00:00Z',
    status: 'current',
    scope: { slot: q9.id },
    outputs: { values: { a: 2 } },
  };
  q9.values = { a: 2 };
  S.keepComputation(d9, q9, r10);
  S.chooseComputation(d9, q9, r10.id, 'LG');
  const t9 = S.trashComputation(d9, q9, r10.id);
  assert.ok(t9, 'le calcul en service part à la corbeille');
  assert.equal(q9.resultId, r9.id);
  assert.deepEqual(q9.values, { a: 1 });
  assert.equal(q9.choice, null);
  assert.equal(r9.status, 'current');
  assert.deepEqual(
    S.computations(d9, q9).map(c => [c.n, c.inUse, c.chosen]),
    [[1, true, false]]
  );
  assert.ok(S.restoreTrash(d9, t9.id).ok);
  assert.deepEqual(
    S.computations(d9, q9).map(c => [c.n, c.inUse, c.r.status]),
    [
      [1, true, 'current'],
      [2, false, 'kept'],
    ],
    'restauré : gardé à côté'
  );
}
const tr = S.trashComputation(d, q, r2.id);
assert.ok(tr && tr.kind === 'result');
C = S.computations(d, q);
assert.deepEqual(
  C.map(c => c.n),
  [1, 3],
  'numéros figés'
);
assert.ok(!d.results.includes(r2));
assert.ok(S.restoreTrash(d, tr.id).ok);
assert.deepEqual(
  S.computations(d, q).map(c => c.n),
  [1, 2, 3]
);
S.chooseComputation(d, q, r3.id, 'MB');
assert.equal(q.thr, 0.9);
assert.deepEqual(
  S.computations(d, q).map(c => [c.n, c.inUse, c.r.status]),
  [
    [1, false, 'kept'],
    [2, false, 'kept'],
    [3, true, 'current'],
  ]
);

// 6. ligne de source : la même partout
let L = S.sourceLine(d, q);
assert.equal(L.method, 'EI');
assert.ok(L.where.startsWith('Crise 1'));
assert.equal(L.rec, 'tracé A');
assert.ok(/^calcul 03 du 05\/03\/2025$/.test(L.calc), L.calc);
assert.equal(L.by, 'LG');
assert.ok(L.text.startsWith('EI · Crise 1') && L.text.endsWith('· LG'), L.text);
assert.ok(/^calcul 01 /.test(S.sourceLine(d, q, r1).calc));
assert.equal(S.sourceLine(d, { id: 'x', name: 'saisi' }).calc, 'saisi, sans calcul enregistré');

// 7. jeu d'avant (résultat « antérieur », clé sans identifiant de jeu) puis recalculé : les deux calculs sont ceux du jeu
const old = {
  id: 'qOld',
  name: 'cEI · tracé B',
  ieeg: 'recB',
  seizureId: z2.id,
  method: 'cei',
  values: { "A'1-2": 0.3 },
};
ex.quant.push(old);
const leg = P.legacy(old, ex);
d.results.push(leg);
old.resultId = leg.id;
assert.deepEqual(
  S.computations(d, old).map(c => [c.n, c.inUse]),
  [[1, true]]
);
const kOld = compute(old, 'cei', { "A'1-2": 0.7 }, 'LG');
assert.deepEqual(
  S.computations(d, old).map(c => [c.n, c.inUse, !!c.r.legacy]),
  [
    [1, false, true],
    [2, true, false],
  ],
  'le résultat antérieur reste le calcul 01'
);
assert.equal(kOld.r.supersedes || leg.id, leg.id);

// 8. tableau des résultats : méthodes en lignes ; crises, tracés hors crise et exploration en colonnes
const hfo = { id: 'qH', name: 'HFO · tracé C', ieeg: 'recC' };
ex.quant.push(hfo);
compute(hfo, 'hfo', { "A'1": 4 }, 'MB');
const mx = { id: 'qM', name: 'EImax' };
ex.quant.push(mx);
compute(mx, 'max:ei', { "A'1-2": 0.8 }, 'LG');
const man = { id: 'qS', name: 'saisi à la main', values: { "A'1": 1 } };
ex.quant.push(man);
const B = S.resultsBoard(d, ex);
assert.deepEqual(
  B.cols.map(c => [c.kind, c.label, c.rec]),
  [
    ['sz', 'Crise 1', 'tracé A'],
    ['sz', 'Crise 2', 'tracé B'],
    ['rec', 'Intercritique', 'tracé C'],
    ['ex', 'Exploration', ''],
  ]
);
assert.equal(B.cols[0].when, 'J2 · 02/03/2025');
assert.deepEqual(
  B.rows.map(r => r.method),
  ['ei', 'cei', 'hfo', 'max', 'import']
);
const row = m => B.rows.find(r => r.method === m),
  shape = r => r.cells.map(c => (c === null ? null : c.map(x => x.comps.length)));
assert.deepEqual(
  shape(row('ei')),
  [[3], [], null, []],
  'EI : trois calculs pour la crise 1, rien pour la crise 2, sans objet hors crise'
);
assert.deepEqual(shape(row('cei')), [[], [2], null, []]);
assert.deepEqual(shape(row('hfo')), [null, null, [1], []], 'HFO : sans objet sur une crise');
assert.deepEqual(shape(row('max')), [[], [], [], [1]]);
assert.deepEqual(shape(row('import')), [[], [], [], [0]], 'jeu saisi : présent, sans calcul');
assert.equal(row('ei').level, 'reimpl');
assert.equal(row('ei').label, 'EI');

// 9. regarder n'écrit rien : computations, sourceLine et resultsBoard ne changent pas le dossier
const before = JSON.stringify(d);
S.computations(d, q);
S.sourceLine(d, q);
S.resultsBoard(d, ex);
S.heldResult(d, q);
assert.equal(JSON.stringify(d), before);
// 10. les liens du dossier restent entiers (q.choice.resultId, r.supersedes)
if (S.linkCheck) {
  const lc = S.linkCheck(d);
  assert.equal(lc.dangling.length, 0, JSON.stringify(lc.dangling).slice(0, 300));
}

// 11. lot 4b — un jeu retiré emporte ses calculs ; ils reviennent avec lui
assert.equal(S.orphanResults(d).length, 0);
const nRes = d.results.length,
  nQ = S.computations(d, q).length,
  tq = S.discard(d, {
    kind: 'jeu d’analyses',
    label: q.name,
    list: 'explorations',
    id: ex.id,
    field: 'quant',
    item: q,
  });
assert.ok(tq);
assert.ok(!ex.quant.includes(q));
assert.equal(d.results.length, nRes - nQ, 'les calculs du jeu sont partis avec lui');
assert.equal(S.orphanResults(d).length, 0);
assert.ok(!S.resultsBoard(d, ex).rows.some(r => r.method === 'ei'), 'plus de ligne EI au tableau');
assert.ok(S.restoreTrash(d, tq.id).ok);
assert.ok(ex.quant.includes(q));
assert.equal(d.results.length, nRes);
assert.deepEqual(
  S.computations(d, q).map(c => [c.n, c.inUse]),
  [
    [1, false],
    [2, false],
    [3, true],
  ]
);
// 12. calculs sans jeu (dossiers d'avant) : jeu à la corbeille sans ses calculs, et jeu disparu pour de bon
const qa = { id: 'qA', name: 'PEI · tracé A', ieeg: 'recA', seizureId: z1.id },
  qb = { id: 'qB', name: 'EM · tracé B', ieeg: 'recB', seizureId: z2.id };
ex.quant.push(qa, qb);
compute(qa, 'pei', { "A'1-2": 1 }, 'LG');
compute(qa, 'pei', { "A'1-2": 2 }, 'LG');
compute(qb, 'em', { "A'1-2": 3 }, 'LG');
const keepA = S.computations(d, qa).map(c => c.r),
  keepB = S.computations(d, qb).map(c => c.r);
const ta = S.discard(d, {
  kind: 'jeu d’analyses',
  label: qa.name,
  list: 'explorations',
  id: ex.id,
  field: 'quant',
  item: qa,
});
d.results.push(...keepA); // comme avant le lot 4b : le jeu part, ses calculs restent
ex.quant.splice(ex.quant.indexOf(qb), 1); // jeu disparu sans trace
let O = S.orphanResults(d);
assert.equal(O.length, 3);
assert.equal(
  O.filter(x => x.entry === ta).length,
  2,
  'les deux calculs du jeu à la corbeille sont rattachés à son entrée, le remplacé compris'
);
assert.equal(O.filter(x => !x.entry).length, 1);
const nT = d.trash.length,
  st = S.settleLinks(d);
assert.equal(st.results, 3);
assert.equal(S.orphanResults(d).length, 0);
assert.equal(d.trash.length, nT + 1, 'une entrée pour les calculs du jeu disparu');
assert.ok(!d.results.some(r => keepA.includes(r) || keepB.includes(r)));
assert.ok(S.restoreTrash(d, ta.id).ok);
assert.ok(ex.quant.includes(qa));
assert.deepEqual(
  S.computations(d, qa).map(c => c.n),
  [1, 2],
  'le jeu restauré retrouve ses deux calculs'
);
if (S.linkCheck) {
  const lc = S.linkCheck(d);
  assert.equal((lc.dangling || []).length, 0, JSON.stringify(lc.dangling || []).slice(0, 300));
}

// 12 bis. lot 4d — réglages d'un calcul en clair
assert.equal(
  P.paramText({ params: { lambda: 8, tau: 1, band: [60, 90], auto: true, inconnu: 3, objet: { a: 1 }, vide: null } }),
  'seuil λ 8 · τ 1 s · bande 60–90 Hz · seuil automatique oui · inconnu 3'
);
assert.equal(P.paramText({ params: null }), '');
// 13. lot 4c — produits calculés une fois et réutilisés : recalages, passage au MNI, anatomie, volumes
{
  const D = S.newDossier({ pseudo: 'PROD' });
  assert.deepEqual(S.keptProducts(D), []);
  const t1 = S.addImaging(D, { modality: 'T1', label: 'T1 2025', ref: true }),
    ct = S.addImaging(D, { modality: 'CT', label: 'Scanner post-implantation' });
  S.addRegVersion(D, ct, { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: t1.id, method: 'rapide' });
  const v2 = S.addRegVersion(D, ct, {
    T: [1, 0, 0, 2, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    refId: t1.id,
    method: 'repères',
    manual: true,
  });
  S.addVolume(D, { kind: 'cavity', label: 'Cavité', from: t1.id, ml: 12.34, method: 'cavity2' });
  D.anatomy = {
    status: 'done',
    date: '2025-03-01',
    method: 'atlas',
    segmentation: { file: 'derivatives/anat/seg.nii.gz' },
    toTemplate: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  };
  const K = S.keptProducts(D),
    by = k => K.filter(x => x.kind === k);
  assert.equal(by('reg').length, 2);
  assert.equal(by('reg').filter(x => x.active).length, 1, 'un seul recalage en service');
  assert.ok(by('reg').every(x => x.label === 'Recalage Scanner post-implantation → T1 2025'));
  assert.ok(/position des plots/.test(by('reg').find(x => x.active).uses));
  assert.equal(by('reg').find(x => !x.active).uses, 'gardé, pas en service');
  assert.deepEqual(
    by('mni').map(x => [x.detail, x.active]),
    [['affine', true]]
  );
  assert.equal(by('anat').length, 1);
  assert.deepEqual(
    by('vol').map(x => x.detail),
    ['Cavité · 12.3 mL · cavity2']
  );
  // lot 4e : fichiers de calcul rangés à côté d'un tracé (pas le tracé lui-même)
  const E2 = S.addExploration(D, { kind: 'seeg' }),
    zz = S.addSeizure(D, E2.id, { label: 'Crise 1' }),
    rr = S.bindRec({ id: 'recZ', title: 'tracé Z', files: ['ieeg/recZ/sub-x_ieeg.vhdr', 'ieeg/recZ/sub-x_ieeg.eeg'] });
  E2.recordings = [rr];
  S.recSetSeizure(rr, zz.id);
  rr.sz[zz.id].ei = { erCache: { bipolar: { path: 'ieeg/recZ/er_bipolar.bin', key: 'k' } } };
  rr.sz[zz.id].fp = { last: { path: 'ieeg/recZ/fp_bipolar.bin' } };
  const sig = S.keptProducts(D).filter(x => x.kind === 'signal');
  assert.deepEqual(
    sig.map(x => [x.label, x.detail, x.id]),
    [
      ['Calcul du signal · EI', 'tracé Z · Crise 1', 'ieeg/recZ/er_bipolar.bin'],
      ['Calcul du signal · Empreinte', 'tracé Z · Crise 1', 'ieeg/recZ/fp_bipolar.bin'],
    ]
  );
  const before2 = JSON.stringify(D);
  S.keptProducts(D);
  assert.equal(JSON.stringify(D), before2, 'lister n’écrit rien');
  void v2;
}
// valeurs d'une électrode retirée : masquées dans la carte du jeu, gardées dans le jeu
{
  const qq = { values: { 'A’1-2': 1, 'A’2': 0.5, 'B1-2': 0.3, 'moyenne': 2 } },
    L = S.quantLive(qq, [{ name: 'A’' }]);
  assert.deepEqual(L.keys, ['A’1-2', 'A’2', 'moyenne']);
  assert.equal(L.hidden, 1);
  assert.equal(S.quantLive(qq, []).hidden, 0, 'exploration sans électrode : rien de masqué');
  assert.equal(Object.keys(qq.values).length, 4, 'le jeu garde ses valeurs');
}
console.log('OK calculs gardés, choix, ligne de source, tableau des résultats');
