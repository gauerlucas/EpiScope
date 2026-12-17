// node tools/tests/test_seizure_trace.mjs — ligne v4 (lot 3i) : le tracé d'une crise dans le déroulé (rattaché, importé après coup, absent).
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['core', 'provenance', ...STORE_SRC.map(x => x.slice(0, -3))])
  vm.runInThisContext(fs.readFileSync(`src/${f}.js`, 'utf8'));
const S = globalThis.SV.Store,
  d = S.newDossier({ pseudo: 'TR' }),
  ex = S.addExploration(d, { kind: 'seeg', start: '2025-03-01' });
const z1 = S.addSeizure(d, ex.id, { datetime: '2025-03-02T04:52', label: 'Crise 1' }),
  z2 = S.addSeizure(d, ex.id, { datetime: '2025-03-02T05:10', label: 'Crise 2' }),
  z3 = S.addSeizure(d, ex.id, { datetime: '2025-03-05T11:00', label: 'Crise 3' }),
  z4 = S.addSeizure(d, ex.id, { datetime: '2025-03-02', label: 'Crise sans heure' });
assert.equal(S.seizureTrace(d, ex, z1).state, 'none', 'aucun tracé importé');
// un tracé d'une heure, importé après coup : 04:30 → 05:30
const rec = S.bindRec({
  id: 'recA',
  title: 'nuit du 2',
  duration: 3600,
  clock: { start: '2025-03-02T04:30:00', blocks: [{ t0: 0, t1: 3600, r0: 0 }] },
});
ex.recordings = [rec];
let t = S.seizureTrace(d, ex, z1);
assert.equal(t.state, 'covering');
assert.equal(t.rec, rec);
assert.equal(t.t, 22 * 60, 'l’heure de la crise dans le temps du tracé');
assert.equal(S.seizureTrace(d, ex, z2).t, 40 * 60);
assert.equal(S.seizureTrace(d, ex, z3).state, 'none', 'crise hors du tracé');
assert.equal(S.seizureTrace(d, ex, z4).state, 'none', 'crise sans heure : rien à proposer');
// rattachée : le début est celui du tracé ; une autre crise du même tracé reste « à rattacher »
S.recSetSeizure(rec, z1.id);
rec.marks = rec.marks || { user: [] };
t = S.seizureTrace(d, ex, z1);
assert.equal(t.state, 'linked');
assert.equal(t.onset, null, 'début à marquer');
rec.marks.onset = 1320;
assert.equal(S.seizureTrace(d, ex, z1).onset, 1320);
assert.equal(S.seizureTrace(d, ex, z2).state, 'covering');
S.recSetSeizure(rec, z2.id);
rec.marks = rec.marks || { user: [] };
rec.marks.onset = 2400;
assert.equal(S.seizureTrace(d, ex, z2).onset, 2400);
assert.equal(S.seizureTrace(d, ex, z1).onset, 1320, 'la première crise garde son début, rangé dans le tracé');
const before = JSON.stringify(S.recordOf ? S.recordOf(d) : d);
S.seizureTrace(d, ex, z3);
assert.equal(JSON.stringify(S.recordOf ? S.recordOf(d) : d), before, 'regarder n’écrit rien');
// lot 3j — périodes intercritiques : un jour et une vigilance, avec ou sans tracé ; rien n'est rangé de plus
{
  const D = S.newDossier({ pseudo: 'IP' }),
    E = S.addExploration(D, { kind: 'seeg', start: '2025-03-01' });
  assert.deepEqual(S.interPeriods(D, E), []);
  const night = S.bindRec({
      id: 'rN',
      title: 'nuit J3',
      duration: 1200,
      vigil: 'nrem',
      clock: { start: '2025-03-03T02:00:00', blocks: [{ t0: 0, t1: 1200, r0: 0 }] },
    }),
    ict = S.bindRec({
      id: 'rI',
      title: 'crise',
      duration: 300,
      clock: { start: '2025-03-02T04:50:00', blocks: [{ t0: 0, t1: 300, r0: 0 }] },
    });
  E.recordings = [ict, night];
  S.recSetSeizure(ict, S.addSeizure(D, E.id, { label: 'Crise 1' }).id);
  S.addInterGroup(E, { recId: 'rN', vig: 'S' });
  S.addInterGroup(E, { when: '2025-03-02', vig: 'V' });
  S.addInterGroup(E, { when: '2025-03-02', vig: 'V' });
  S.addInterGroup(E, { when: 'avant l’implantation', vig: 'VS' });
  E.quant = [
    { id: 'qh', name: 'HFO', ieeg: 'rN' },
    { id: 'qe', name: 'EI', ieeg: 'rI', seizureId: 'x' },
  ];
  S.addGalleryItem(D, { explorationId: E.id, kind: 'interictal', date: '2025-03-02', title: 'pointes' });
  S.addGalleryItem(D, { explorationId: E.id, kind: 'ictal', date: '2025-03-02' });
  const P = S.interPeriods(D, E);
  assert.deepEqual(
    P.map(p => [
      p.j,
      p.day,
      p.vigText,
      p.rec ? p.rec.title : null,
      p.groups.length,
      p.sets.length,
      p.captures.length,
      p.when,
    ]),
    [
      [2, '2025-03-02', 'veille', null, 2, 0, 1, ''],
      [3, '2025-03-03', 'sommeil lent', 'nuit J3', 1, 1, 0, ''],
      [null, '', 'veille et sommeil', null, 1, 0, 0, 'avant l’implantation'],
    ],
    'le tracé d’une crise courte n’est pas une période ; la capture critique n’en fait pas partie'
  );
  const b0 = JSON.stringify(D);
  S.interPeriods(D, E);
  assert.equal(JSON.stringify(D), b0);
  // un tracé importé après coup reprend les groupes d'une période sans tracé
  const day2 = S.bindRec({
    id: 'rD',
    title: 'veille J2',
    duration: 2400,
    vigil: 'wake',
    clock: { start: '2025-03-02T10:00:00', blocks: [{ t0: 0, t1: 2400, r0: 0 }] },
  });
  E.recordings.push(day2);
  const free = S.interPeriods(D, E).find(p => !p.rec && p.day === '2025-03-02');
  assert.deepEqual(
    S.interPeriodCandidates(D, E, free.key).map(c => [c.rec.id, c.sameDay]),
    [
      ['rD', true],
      ['rN', false],
    ],
    'tracés hors crise, celui du jour d’abord'
  );
  assert.deepEqual(S.interPeriodCandidates(D, E, 'rec:rN'), [], 'une période qui a son tracé n’en cherche pas');
  assert.equal(S.interPeriodAttach(D, E, free.key, 'rI_absent'), 0);
  assert.equal(S.interPeriodAttach(D, E, free.key, 'rD'), 2);
  const P2 = S.interPeriods(D, E);
  assert.deepEqual(
    P2.map(p => [p.day, p.rec ? p.rec.id : null, p.groups.length]),
    [
      ['2025-03-02', 'rD', 2],
      ['2025-03-03', 'rN', 1],
      ['', null, 1],
    ],
    'la période sans tracé a rejoint celle du tracé'
  );
  assert.ok(
    E.inter.groups.filter(g => g.recId === 'rD').every(g => g.when === '2025-03-02' && g.vig === 'V'),
    'jour et vigilance saisis gardés'
  );
}
console.log('OK tracé d’une crise (rattaché, à rattacher, absent) ; périodes intercritiques');
