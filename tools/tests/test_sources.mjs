// Ligne v4, lot 4i — jeux de sources (dipôles, cartes) : un dérivé relié à un tracé et, pour des pointes, à un jeu de pointes.
// Retirer le tracé ou refaire la détection ne retire pas le jeu ; `S.sourceParent` dit ce qui manque. Données synthétiques.
//   node tools/tests/test_sources.mjs
import { STORE_SRC } from './store_files.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url),
  ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.window = globalThis;
globalThis.SV = {};
for (const f of ['core.js', ...STORE_SRC, 'layout.js']) require(path.join(ROOT, 'src', f));
const S = SV.Store,
  Y = SV.Layout;

const d = S.newDossier({ pseudo: 'SOURCES' });
d.subject = { label: 'HFAR0051', site: 'HFAR', n: 51 };
const ex = S.addExploration(d, { kind: 'phase1', start: '2025-02-03' });
assert.deepEqual(ex.esi, [], 'le champ des jeux de sources est créé par le modèle');
const rec = S.bindRec({
  id: 'R1',
  title: 'Intercritique · run 01',
  kind: 'inter',
  files: {},
  esp: {
    last: {
      at: '2025-02-04T10:00:00.000Z',
      n: 40,
      clusters: [
        { idx: Array.from({ length: 26 }, (_, i) => i) },
        { idx: Array.from({ length: 14 }, (_, i) => 26 + i) },
      ],
      events: [],
    },
  },
});
const recZ = S.bindRec({ id: 'R2', title: 'Crise · run 02', kind: 'ictal', files: {} });
ex.recordings.push(rec, recZ);
// jeu de sources de pointes : parents notés à l'enregistrement (tracé, détection, groupe, effectif)
const sp = S.stampSource(
  ex,
  {
    id: 'esi1',
    kind: 'spike',
    modality: 'scalp',
    recId: 'R1',
    title: 'Pointes 2 · Intercritique · run 01',
    meta: { n: 14 },
    summary: {},
  },
  1
);
ex.esi.push(sp);
const ic = S.stampSource(ex, {
  id: 'esi2',
  kind: 'ictal',
  modality: 'scalp',
  recId: 'R2',
  seizureId: null,
  title: 'Début de crise',
  meta: { win: [0, 2] },
  summary: {},
});
ex.esi.push(ic);
assert.deepEqual(sp.parent, {
  recId: 'R1',
  recTitle: 'Intercritique · run 01',
  spikes: { at: '2025-02-04T10:00:00.000Z', k: 1, n: 14 },
});
assert.deepEqual(ic.parent, { recId: 'R2', recTitle: 'Crise · run 02', spikes: null });
assert.deepEqual(S.sourceParent(ex, sp), { rec: 'ok', spikes: 'ok', recTitle: 'Intercritique · run 01', text: '' });
assert.equal(S.sourceParent(ex, ic).spikes, null);
// la détection est refaite : le jeu reste, dit d'où il vient
const last0 = rec.esp.last;
rec.esp.last = Object.assign({}, last0, { at: '2025-03-01T09:00:00.000Z' });
assert.equal(S.sourceParent(ex, sp).spikes, 'changed');
assert.match(S.sourceParent(ex, sp).text, /pointes redétectées/);
// le jeu de pointes est retiré : le jeu de sources reste
rec.esp.last = null;
assert.equal(S.sourceParent(ex, sp).spikes, 'gone');
assert.equal(S.sourceParent(ex, sp).text, 'jeu de pointes supprimé');
rec.esp.last = last0;
assert.equal(S.sourceParent(ex, sp).spikes, 'ok');
// le tracé est retiré (corbeille) : rien d'autre ne part, le jeu est dit orphelin, avec le nom du tracé gardé
const n0 = ex.esi.length;
S.discard(d, { kind: 'recording', list: 'explorations', id: ex.id, field: 'recordings', item: rec });
assert.equal(ex.esi.length, n0, 'retirer le tracé ne retire pas ses jeux de sources');
assert.ok(!ex.recordings.includes(rec));
const P = S.sourceParent(ex, sp);
assert.deepEqual([P.rec, P.spikes], ['gone', 'gone']);
assert.equal(P.text, 'tracé parent supprimé (« Intercritique · run 01 »)');
assert.deepEqual(
  S.sourceSets(ex, { orphan: true }).map(x => x.r.id),
  ['esi1']
);
assert.deepEqual(
  S.sourceSets(ex, { kind: 'ictal' }).map(x => [x.r.id, x.parent.rec]),
  [['esi2', 'ok']]
);
assert.equal(S.sourceSets(ex).length, 2);
// le tracé est restauré : le lien revient seul (il tient à l'identifiant)
const t = d.trash[d.trash.length - 1];
assert.ok(t && JSON.stringify(t).includes('"R1"'));
S.restoreTrash(d, t.id);
assert.equal(S.sourceParent(ex, sp).rec, 'ok');
// jeu d'avant le lot 4i (pas de parent noté) : complété à la lecture, reconnu à l'effectif d'un groupe
const old = { id: 'esi0', kind: 'spike', recId: 'R1', title: 'ancien', meta: { n: 26 }, summary: {} };
ex.esi.push(old);
S.normalize(d);
const ex2 = d.explorations[0];
assert.deepEqual(ex2.esi.find(r => r.id === 'esi0').parent, { recId: 'R1', recTitle: '', spikes: null });
assert.equal(
  S.sourceParent(
    ex2,
    ex2.esi.find(r => r.id === 'esi0')
  ).spikes,
  'ok'
);
ex2.esi.find(r => r.id === 'esi0').meta.n = 5;
assert.equal(
  S.sourceParent(
    ex2,
    ex2.esi.find(r => r.id === 'esi0')
  ).spikes,
  'changed'
);
// un jeu de sources ne part que par lui-même, à la corbeille
S.discard(d, {
  kind: 'imagerie de source',
  list: 'explorations',
  id: ex2.id,
  field: 'esi',
  item: ex2.esi.find(r => r.id === 'esi0'),
});
assert.equal(ex2.esi.length, 2);
assert.ok(JSON.stringify(d.trash[d.trash.length - 1]).includes('"esi0"'));
// rangement en fichiers : les jeux de sources ont leur fichier, dans le dossier de l'imagerie de source
const recd = JSON.parse(JSON.stringify(S.recordOf(d))),
  F = Y.split(recd).files,
  sp1 = Object.keys(F).find(p => /_sources\.json$/.test(p));
assert.match(
  sp1,
  /^derivatives\/episcope-eeg-esi\/sub-HFAR0051\/ses-[a-z0-9]+\/sub-HFAR0051_ses-[a-z0-9]+_sources\.json$/
);
assert.equal(F[sp1].data.esi.length, 2);
assert.ok(!('esi' in Object.values(F).find(f => f.kind === 'exploration').data.record));
assert.equal(JSON.stringify(Y.join(F)), JSON.stringify(recd), 'reconstitution à l’identique');
assert.equal(Y.what(sp1, 'sources').split(' (')[0], 'jeux de sources');
// lot 4 (fin) : plusieurs calculs gardés par jeu de sources — même tracé, même détection, même groupe = même jeu
{
  const d2 = S.newDossier({ pseudo: 'S2' }),
    e2 = S.addExploration(d2, { kind: 'phase1', start: '2025-02-03' });
  const r1 = S.bindRec({
    id: 'R1',
    title: 'Intercritique',
    kind: 'inter',
    files: {},
    esp: { last: { at: 'det-1', clusters: [{ idx: [0, 1, 2] }, { idx: [3, 4] }] } },
  });
  e2.recordings.push(r1);
  const mk = (id, k, at) =>
    S.stampSource(
      e2,
      {
        id,
        kind: 'spike',
        modality: 'scalp',
        recId: 'R1',
        title: 'Pointes ' + (k + 1),
        at,
        meta: { n: 3 },
        summary: {},
      },
      k
    );
  const a = mk('a', 0, '2025-02-04T10:00');
  assert.deepEqual(S.keepSource(e2, a), { beside: false, n: 1 });
  e2.esi.push(a);
  assert.equal(a.use, true);
  const b = mk('b', 0, '2025-02-04T11:00');
  assert.deepEqual(S.keepSource(e2, b), { beside: false, n: 2 });
  e2.esi.push(b);
  assert.deepEqual([a.use, b.use], [false, true], 'le nouveau calcul entre en service, le précédent reste gardé');
  const o = mk('o', 1, '2025-02-04T11:30');
  assert.deepEqual(S.keepSource(e2, o), { beside: false, n: 1 }, 'autre groupe de pointes : autre jeu');
  e2.esi.push(o);
  b.keep = true;
  const c = mk('c', 0, '2025-02-04T12:00');
  assert.deepEqual(S.keepSource(e2, c), { beside: true, n: 3 });
  e2.esi.push(c);
  assert.deepEqual([a.use, b.use, c.use], [false, true, false], 'calcul retenu (★) : le nouveau se range à côté');
  const G = S.sourceGroups(e2);
  assert.equal(G.length, 2);
  assert.deepEqual(
    G[0].items.map(x => x.id),
    ['a', 'b', 'c']
  );
  assert.deepEqual(
    G[0].inUse.map(x => x.id),
    ['b']
  );
  assert.deepEqual(S.sourceGroups(e2, { kind: 'ictal' }), []);
  S.useSource(e2, 'c');
  assert.deepEqual([a.use, b.use, c.use, o.use], [false, false, true, true]);
  const T = S.removeSource(d2, e2, c);
  assert.ok(T);
  assert.deepEqual(
    e2.esi.map(x => x.id),
    ['a', 'b', 'o']
  );
  assert.deepEqual([a.use, b.use], [false, true], 'le calcul en service retiré : le plus récent gardé prend sa place');
  S.restoreTrash(d2, T.id);
  assert.equal(e2.esi.length, 4);
  // jeux d'avant (ni emplacement ni numéro) : tous en service, numérotés à la première fois qu'un calcul les rejoint
  const d3 = S.newDossier({}),
    e3 = S.addExploration(d3, { kind: 'seeg' });
  e3.recordings.push(S.bindRec({ id: 'R7', title: 'Crise', kind: 'ictal', files: {} }));
  e3.esi.push(
    { id: 'old1', kind: 'ictal', modality: 'seeg', recId: 'R7', seizureId: 'Cz', title: 'avant', at: '2025-01-01' },
    { id: 'old2', kind: 'ictal', modality: 'seeg', recId: 'R7', seizureId: 'Cz', title: 'avant 2', at: '2025-01-02' }
  );
  e3.esi.forEach(S.completeSource);
  assert.equal(S.sourceGroups(e3)[0].inUse.length, 2);
  const nw = S.stampSource(e3, {
    id: 'new',
    kind: 'ictal',
    modality: 'seeg',
    recId: 'R7',
    seizureId: 'Cz',
    title: 'après',
    at: '2025-03-01',
  });
  assert.deepEqual(S.keepSource(e3, nw), { beside: false, n: 3 });
  e3.esi.push(nw);
  assert.deepEqual(
    e3.esi.map(x => [x.n, x.use]),
    [
      [1, false],
      [2, false],
      [3, true],
    ]
  );
}
// tableau des résultats : une colonne par plage intercritique d'un tracé ; produits gardés : post-traitements d'imagerie numérotés
{
  const d4 = S.newDossier({}),
    e4 = S.addExploration(d4, { kind: 'seeg', start: '2025-03-10' }),
    r = S.bindRec({
      id: 'R1',
      title: 'Nuit',
      kind: 'ictal',
      duration: 7200,
      files: {},
      clock: { start: '2025-03-11T22:00:00.000', fs: 512 },
    });
  e4.recordings.push(r);
  const z = S.addSeizure(d4, e4.id, { datetime: '2025-03-11T23:00' }),
    p = S.addPeriod(d4, e4, { recId: 'R1', t0: 0, t1: 600, vig: 'S' });
  e4.quant.push(
    { id: 'q1', ieeg: 'R1', seizureId: z.id, method: 'ei', values: {} },
    { id: 'q2', ieeg: 'R1', periodId: p.id, method: 'hfo', values: {} },
    { id: 'q3', ieeg: 'R1', method: 'hfo', values: {} }
  );
  const B = S.resultsBoard(d4, e4);
  assert.deepEqual(
    B.cols.map(c => [c.key.split(':')[0], c.label]),
    [
      ['sz', 'Crise 1'],
      ['per', 'Intercritique'],
      ['rec', 'Intercritique'],
    ]
  );
  assert.match(B.cols[1].when, /sommeil · 50 min avant Crise 1/);
  assert.match(B.cols[1].rec, /Nuit · 00:00 → 10:00/);
  const hfo = B.rows.find(x => x.method === 'hfo');
  assert.deepEqual(
    hfo.cells.map(c => c && c.map(x => x.q.id)),
    [[], ['q2'], ['q3']]
  );
  const t1 = S.addImaging(d4, { modality: 'T1', ref: true }),
    pet = S.addImaging(d4, { modality: 'PET' });
  for (const [i, dt] of ['2025-01-02', '2025-01-01'].entries())
    S.addImaging(d4, {
      modality: 'PET',
      label: 'asym ' + i,
      derived: { kind: 'asym', short: 'AI', from: pet.id, date: dt },
    });
  const K = S.keptProducts(d4).filter(x => x.kind === 'post');
  assert.deepEqual(
    K.map(x => [x.n, x.of, /calcul 0\d · AI/.test(x.detail)]),
    [
      [1, 2, true],
      [2, 2, true],
    ]
  );
  assert.match(K[0].label, /^Asymétrie · /);
  assert.equal(S.byId(d4.imaging, K[0].id).label, 'asym 1', 'numérotés dans l’ordre des dates');
}
console.log(
  'OK jeux de sources (parents notés, tracé ou pointes retirés : le jeu reste et le dit ; fichier à part ; plusieurs calculs par jeu)'
);
