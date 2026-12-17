// node tools/tests/test_when.mjs — ligne v4 : dates connues ou estimées (S.when…), gestes datés (stimulations), alertes de séjour.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;
// ---- une seule forme ; la précision se lit dans la valeur
assert.deepEqual(S.when('2019-03'), { value: '2019-03', certainty: 'known', source: 'typed' });
assert.deepEqual(S.when(''), { value: '', certainty: 'known', source: 'typed' });
assert.deepEqual(S.when({ value: '2016', certainty: 'estimated', source: 'x' }), {
  value: '2016',
  certainty: 'estimated',
  source: 'typed',
});
assert.deepEqual(
  ['2016', '2019-03', '2021-06-03', '2021-06-03T10:14', '2021-06-03T10:14:20', '', 'pas une date'].map(S.whenGrain),
  ['year', 'month', 'day', 'minute', 'second', '', '']
);
assert.equal(S.whenValue('2021-06-03T10:14:20.123Z'), '2021-06-03T10:14:20');
assert.equal(S.whenValue('2021-02-30'), '');
assert.equal(S.whenValue('2021-13'), '');
assert.equal(S.whenValue('2021-06-03 10:14'), '2021-06-03T10:14');
// ---- saisie
const P = (t, o) => {
  const w = S.whenParse(t, o);
  return w && (w.certainty === 'estimated' ? '~' : '') + w.value;
};
assert.deepEqual(
  ['2016', '03/2019', '3/6/2021', '03062021', '032019', '3.6.2021', '2021-06-03', '2021-6-3', '3/6/21'].map(t => P(t)),
  ['2016', '2019-03', '2021-06-03', '2021-06-03', '2019-03', '2021-06-03', '2021-06-03', '2021-06-03', '2021-06-03']
);
assert.deepEqual(
  ['~2016', 'env. 03/2019', 'vers 2019', '03/2019 ?', '≈ 3/6/2021'].map(t => P(t)),
  ['~2016', '~2019-03', '~2019', '~2019-03', '~2021-06-03']
);
assert.deepEqual(
  [
    '3/6/2021 10:14',
    '03/06/2021 10h14',
    '03/06/2021 à 10:14:20',
    '2021-06-03T10:14',
    '03/06/2021 1014',
    '~03/06/2021 9h05',
  ].map(t => P(t)),
  [
    '2021-06-03T10:14',
    '2021-06-03T10:14',
    '2021-06-03T10:14:20',
    '2021-06-03T10:14',
    '2021-06-03T10:14',
    '~2021-06-03T09:05',
  ]
);
assert.deepEqual(
  ['31/02/2020', 'abc', '13/2019', '2019 10:14', '03/2019 10:14', '1/1/1700', '03/06/2021 25:00'].map(t => P(t)),
  [null, null, null, null, null, null, null],
  'saisies refusées'
);
assert.equal(P(''), '', 'vide : date inconnue');
assert.equal(P('2016', { certainty: 'estimated' }), '~2016');
assert.equal(S.whenParse('2016', { source: 'file' }).source, 'file');
// ---- affichage
assert.deepEqual(
  [
    S.whenText('2016'),
    S.whenText('2019-03'),
    S.whenText('2021-06-03T10:14'),
    S.whenText({ value: '2019-03', certainty: 'estimated' }),
    S.whenText('2021-06-03T10:14', { time: false }),
    S.whenText({ value: '2016', certainty: 'estimated' }, { plain: true }),
    S.whenText(''),
  ],
  ['2016', '03/2019', '03/06/2021 10:14', '~03/2019', '03/06/2021', '2016', '']
);
// ---- intervalles, ordre, séjour
const day = 864e5;
assert.equal(S.whenSpan('2016')[1] - S.whenSpan('2016')[0], 366 * day);
assert.equal(S.whenSpan('2019-02')[1] - S.whenSpan('2019-02')[0], 28 * day);
assert.equal(S.whenSpan('2021-06-03T10:14')[1] - S.whenSpan('2021-06-03T10:14')[0], 60000);
assert.equal(S.whenSpan(''), null);
assert.deepEqual(['2021-06-03', '', '2016', '2021-06', '2021-06-03T08:00'].sort(S.whenCompare), [
  '2016',
  '2021-06',
  '2021-06-03',
  '2021-06-03T08:00',
  '',
]);
const In = (w, a, b) => S.whenInside(w, a, b);
assert.deepEqual(
  [
    In('2021-06-03', '2021-06-01', '2021-06-10'),
    In('2021-06-10T23:30', '2021-06-01', '2021-06-10'),
    In('2021-06-11', '2021-06-01', '2021-06-10'),
    In('2021-05-31T23:59', '2021-06-01', '2021-06-10'),
    In('2021-06', '2021-06-01', '2021-06-10'),
    In('2020', '2021-06-01', '2021-06-10'),
    In('2022-01-01', '2021-06-01', null),
  ],
  ['in', 'in', 'out', 'out', 'in', 'out', 'in']
);
assert.equal(
  In({ value: '2020', certainty: 'estimated' }, '2021-06-01', '2021-06-10'),
  'unknown',
  'une date estimée ne déclenche pas d’alerte'
);
assert.equal(In('', '2021-06-01', '2021-06-10'), 'unknown');
assert.equal(In('2020', '', ''), 'unknown');
assert.equal(
  In('2021-05-20', { value: '2021-06', certainty: 'estimated' }, '2021-06-10'),
  'in',
  'séjour au début estimé : pas d’alerte de ce côté'
);
// ---- décalages
assert.equal(S.whenShift('2021-06-03T23:50', 20).value, '2021-06-04T00:10');
assert.equal(S.whenShift('2021-06-03', 1440).value, '2021-06-04');
assert.equal(S.whenShift('2021-06', 1440).value, '2021-06');
assert.equal(S.whenShift({ value: '2021-06-03T10:00:30', certainty: 'estimated' }, -1).certainty, 'estimated');
assert.equal(S.whenShift('2021-06-03T10:00:30', -1).value, '2021-06-03T09:59:30');
assert.equal(S.whenSetDay('2021-06-03T10:14', '2021-06-05').value, '2021-06-05T10:14');
assert.equal(S.whenSetDay('2021-06', '2021-06-05').value, '2021-06-05');
// ---- champ d'un objet : la valeur reste à sa place, le reste à côté seulement s'il le faut
{
  const o = { datetime: '2021-06-03T10:14' };
  assert.deepEqual(S.whenOf(o, 'datetime'), { value: '2021-06-03T10:14', certainty: 'known', source: 'typed' });
  assert.ok(!S.isEstimated(o, 'datetime'));
  S.setWhen(o, 'datetime', S.whenParse('~2016'));
  assert.deepEqual(o, { datetime: '2016', dates: { datetime: { certainty: 'estimated' } } });
  assert.ok(S.isEstimated(o, 'datetime'));
  S.setWhen(o, 'start', S.when('2021-06-01', { source: 'file' }));
  assert.deepEqual(o.dates.start, { source: 'file' });
  S.setWhen(o, 'datetime', '2021-06-03');
  S.setWhen(o, 'start', '');
  assert.deepEqual(o, { datetime: '2021-06-03', start: '' }, 'connue et saisie : rien à côté');
}
// ---- stimulations : performed, entered (posé une fois), marqueur d'un tracé
{
  const s = S.completeGesture({ id: 's1', t: '2021-06-03T15:02:11.000Z' });
  assert.equal(s.entered, '2021-06-03T15:02:11.000Z');
  assert.deepEqual(
    s.performed,
    { value: '2021-06-03', certainty: 'estimated', source: 'typed' },
    'ligne d’avant : ce jour-là, estimé, à confirmer'
  );
  assert.equal(s.eventId, null);
  s.t = '2022-01-01T00:00:00.000Z';
  S.completeGesture(s);
  assert.equal(s.entered, '2021-06-03T15:02:11.000Z', 'entered ne change plus');
  S.gestureFromMarker(s, '2021-06-02T10:14:20', 'ev12');
  assert.deepEqual(
    [s.performed, s.performedTyped.value, s.eventId],
    [{ value: '2021-06-02T10:14:20', certainty: 'known', source: 'marker' }, '2021-06-03', 'ev12'],
    'le marqueur l’emporte, la valeur saisie est gardée'
  );
  const L = [1, 2, 3, 4, 5].map(i => S.completeGesture({ id: 'x' + i, t: '2021-06-03T15:0' + i + ':00.000Z' }));
  L.push(s);
  assert.equal(S.gesturesSetDay(L, '2021-06-02'), 5);
  assert.deepEqual(
    L.slice(0, 5).map(x => x.performed.value + x.performed.certainty),
    Array(5).fill('2021-06-02known')
  );
  assert.equal(s.performed.value, '2021-06-02T10:14:20', 'geste daté par un marqueur : pas déplacé');
  assert.equal(S.gesturesSpread(L, '2021-06-02T10:00', '2021-06-02T11:00'), 5);
  assert.deepEqual(
    L.slice(0, 5).map(x => (x.performed.certainty === 'estimated' ? '~' : '') + x.performed.value.slice(11)),
    ['10:00', '~10:15', '~10:30', '~10:45', '11:00']
  );
  assert.equal(S.gesturesShift(L, 90), 5);
  assert.equal(L[4].performed.value, '2021-06-02T12:30');
  assert.equal(S.gesturesSpread(L, '2021-06-02', '2021-06-03'), 0, 'répartir demande deux heures');
}
// ---- dans le dossier : complété à la lecture et au rangement, alertes de séjour, compte des dates estimées
{
  const d = S.newDossier({ pseudo: 'DATES' }),
    ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = [{ id: 'eA', name: 'A' }];
  const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' }),
    z2 = S.addSeizure(d, ex.id, { datetime: '2021-07-03T03:12' }),
    z3 = S.addSeizure(d, ex.id, {});
  S.setWhen(z3, 'datetime', S.whenParse('~2020'));
  ex.stims = [
    { id: 's1', eid: 'eA', elec: 'A', c1: 1, c2: 2, t: '2021-06-04T09:00:00.000Z' },
    { id: 's2', eid: 'eA', elec: 'A', c1: 2, c2: 3, t: '2021-08-01T09:00:00.000Z' },
  ];
  ex.thermo = [{ id: 't1', eid: 'eA', elec: 'A', c1: 1, c2: 2, date: '2021-06-20' }];
  S.normalize(d);
  assert.deepEqual(
    ex.stims.map(x => [x.entered, x.performed.value, x.performed.certainty]),
    [
      ['2021-06-04T09:00:00.000Z', '2021-06-04', 'estimated'],
      ['2021-08-01T09:00:00.000Z', '2021-08-01', 'estimated'],
    ]
  );
  assert.equal(ex.thermo[0].entered, '', 'thermocoagulation d’avant : heure de saisie inconnue, pas inventée');
  let C = S.dateChecks(d, ex);
  assert.deepEqual(
    [C.out.map(o => o.kind + ':' + o.id), C.estimated],
    [['seizure:' + z2.id, 'thermocoagulation:t1'], 3],
    'hors du séjour : la crise de juillet et la thermocoagulation ; les dates estimées se comptent sans alerter'
  );
  S.gesturesSetDay([ex.stims[1]], '2021-08-01');
  C = S.dateChecks(d, ex);
  assert.deepEqual([C.out.length, C.estimated], [3, 2], 'stimulation confirmée hors du séjour : alerte');
  const before = JSON.stringify(ex.stims);
  S.normalize(d);
  assert.equal(JSON.stringify(ex.stims), before, 'idempotent');
  assert.equal(S.linkCheck(d).dangling.length, 0);
}
console.log('OK dates connues ou estimées');
