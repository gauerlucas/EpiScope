// node tools/tests/test_reading.mjs — ligne v4 : lecture en paires (bipolaire) ou en plots (référentiel).
//   Début de crise noté sur des paires ou des plots et reporté d'une lecture à l'autre ; valeur placée sur le plot ou entre
//   les deux plots ; tracé SEEG enregistré en bipolaire : aucun autre montage, et refus des méthodes qui demandent les
//   plots en référence commune. Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
globalThis.SV = {};
globalThis.EPISCOPE_BRAND = { version: '4.0.0-rc.1' };
for (const f of ['src/provenance.js', ...STORE, 'src/ieeg.js'])
  vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = SV.Store,
  IE = SV.IEEG,
  P = SV.Prov;

// ---- sites
assert.deepEqual(S.siteParse('NA1'), { e: 'NA', k: 1, pair: false, key: 'NA1' });
assert.deepEqual(S.siteParse("B'10"), { e: 'B’', k: 10, pair: false, key: 'B’10' });
assert.deepEqual(S.siteParse('NA1-2'), { e: 'NA', k1: 1, k2: 2, pair: true, key: 'NA1-2' });
// voies enregistrées en bipolaire : la paire est reconnue quel que soit le rang des plots (avant : « A’12-13 » n'était pas une paire)
for (const n of ['A’', 'TB', 'OR’'])
  for (let k = 1; k < 18; k++)
    for (const key of [n + k + '-' + (k + 1), n + k + '-' + n + (k + 1), n + ' ' + k + ' - ' + n + ' ' + (k + 1)]) {
      const p = IE.parsePair(key);
      assert.ok(p && p.elec === n && p.k1 === k && p.k2 === k + 1, 'voie ' + key);
    }
assert.equal(IE.parsePair('A’12-B’13'), null);
assert.equal(
  IE.recordedAs(
    ['A’9-10', 'A’10-11', 'A’11-12', 'A’12-13', 'B’9-10', 'B’10-11', 'B’11-12', 'B’12-13'].map(name => ({ name }))
  ).kind,
  'bip',
  'tracé bipolaire reconnu sur ses seuls plots profonds'
);
// paires dont un plot a deux chiffres : toutes reconnues (avant : aucune au-delà de 8-9), sur toute la longueur d'une électrode
for (const n of ['A’', "B'", 'CE’', 'TB', 'NA'])
  for (let k = 1; k < 18; k++) {
    const key = S.pairKey(n, k),
      p = S.siteParse(key);
    assert.ok(p && p.pair && p.k1 === k && p.k2 === k + 1 && p.key === key.replace("'", '’'), 'paire ' + key);
  }
assert.deepEqual(S.siteParse('B’12-B’13'), { e: 'B’', k1: 12, k2: 13, pair: true, key: 'B’12-13' });
assert.equal(S.siteParse('B’13-12').key, 'B’12-13');
assert.equal(S.siteParse('B’12-C’13'), null, 'deux électrodes : pas une paire');
{
  const z = { seeg: { onset: {} } };
  assert.equal(S.onsetCycle(z, 'A’12-13'), 'onset');
  assert.equal(S.onsetCycle(z, 'A’9-10'), 'onset');
  assert.deepEqual(Object.keys(z.seeg.onset), ['A’12-13', 'A’9-10']);
  const v = S.onsetView(z.seeg.onset, 'bipolar', [{ name: 'A’', nContacts: 15 }]);
  assert.deepEqual(v['A’12-13'], { role: 'onset', via: 'direct' });
  assert.deepEqual(Object.keys(S.onsetView(z.seeg.onset, 'ref', [{ name: 'A’', nContacts: 15 }])).sort(), [
    'A’10',
    'A’12',
    'A’13',
    'A’9',
  ]);
}
assert.equal(S.siteParse('B’3-B’2').key, 'B’2-3', 'paire écrite en entier, dans un sens ou dans l’autre');
assert.equal(S.siteParse('B’1-A’2'), null, 'deux électrodes différentes : pas une paire');
assert.equal(S.siteParse('B’'), null);
assert.equal(S.siteParse(''), null);
assert.equal(S.pairKey('NA', 1), 'NA1-2');

// ---- début de crise : l'exemple de l'auteur — NA1 noté en référentiel marque NA1-2 en bipolaire
const els = [
  { name: 'NA', nContacts: 5 },
  {
    name: 'B’',
    real: {
      contacts: [
        [0, 0, 0],
        [3.5, 0, 0],
        [7, 0, 0],
        [10.5, 0, 0],
      ],
    },
  },
];
let v = S.onsetView({ NA1: 'onset' }, 'bipolar', els);
assert.deepEqual(v, { 'NA1-2': { role: 'onset', via: 'plot' } }, 'NA1 → NA1-2, marque reportée');
v = S.onsetView({ NA3: 'early' }, 'bipolar', els);
assert.deepEqual(
  Object.keys(v).sort(),
  ['NA2-3', 'NA3-4'],
  'un plot du milieu marque les deux paires qui le contiennent'
);
v = S.onsetView({ NA5: 'late' }, 'bipolar', els);
assert.deepEqual(Object.keys(v), ['NA4-5'], 'dernier plot : pas de paire au-delà de l’électrode');
// lecture bipolaire, vue en référentiel : une paire marque ses deux plots
v = S.onsetView({ 'B’1-2': 'onset' }, 'ref', els);
assert.deepEqual(v, { 'B’1': { role: 'onset', via: 'paire' }, 'B’2': { role: 'onset', via: 'paire' } });
// mélange : le rôle le plus précoce l'emporte, la marque directe prime à rôle égal
v = S.onsetView({ NA1: 'late', 'NA1-2': 'onset', NA2: 'onset', 'NA2-3': 'early' }, 'bipolar', els);
assert.deepEqual(v['NA1-2'], { role: 'onset', via: 'direct' });
assert.deepEqual(v['NA2-3'], { role: 'onset', via: 'plot' }, 'NA2 (début) l’emporte sur la paire notée « précoce »');
v = S.onsetView({ NA1: 'late', 'NA1-2': 'onset' }, 'ref', els);
assert.deepEqual(v.NA1, { role: 'onset', via: 'paire' });
assert.deepEqual(v.NA2, { role: 'onset', via: 'paire' });
assert.deepEqual(S.onsetView({ x: 'onset', NA1: 'rien' }, 'ref', els), {}, 'clés ou rôles inconnus ignorés');
// par plot, pour ce qui se place sur un plot (3D, régions) ; lecture d'une crise ; marque suivante
const sz = { seeg: { onset: { 'B’1-2': 'onset', NA4: 'early' } } };
assert.deepEqual(S.onsetByContact(sz, els), { 'B’1': 'onset', 'B’2': 'onset', NA4: 'early' });
assert.equal(S.onsetReading(sz), 'bipolar');
assert.equal(S.onsetReading({ seeg: { onset: { NA1: 'onset' } } }), 'ref');
assert.equal(S.onsetReading({ seeg: { onset: {} } }), null);
const z = {};
assert.equal(S.onsetCycle(z, 'NA1-2'), 'onset');
assert.equal(S.onsetCycle(z, 'NA2-NA1'), 'early', 'même paire, autre écriture');
assert.equal(S.onsetCycle(z, 'NA1-2'), 'late');
assert.equal(S.onsetCycle(z, 'NA1-2'), null);
assert.deepEqual(z.seeg.onset, {});
// ---- où se place une valeur : sur le plot (référentiel), entre les deux plots (bipolaire)
assert.deepEqual(S.sitePosition(els, 'B’2'), { kind: 'plot', p: [3.5, 0, 0] });
assert.deepEqual(S.sitePosition(els, 'B’2-3'), { kind: 'paire', p: [5.25, 0, 0] });
assert.equal(S.sitePosition(els, 'NA1'), null, 'électrode non reconstruite');
assert.equal(S.sitePosition(els, 'B’9'), null);

// ---- tracé enregistré en référence commune ou en bipolaire
const ch = names => names.map(n => ({ name: n, type: 'SEEG', status: 'good' }));
const ref = ch(['A1', 'A2', 'A3', 'A4', 'B’1', 'B’2', 'B’3', 'ECG']),
  bip = ch(['A1-A2', 'A2-A3', 'A3-A4', "B'1-B'2", 'B’2-3', 'ECG']);
assert.deepEqual(IE.parsePair('A1-A2'), { elec: 'A', k1: 1, k2: 2 });
assert.deepEqual(IE.parsePair("TB'10 - TB'11"), { elec: 'TB’', k1: 10, k2: 11 });
assert.deepEqual(IE.parsePair('A1-2'), { elec: 'A', k1: 1, k2: 2 });
for (const n of ['A1', 'A-1', 'Fp1-F7', 'A1-B2', 'ECG'])
  assert.equal(IE.parsePair(n), null, n + ' : pas une paire de plots');
assert.equal(IE.recordedAs(ref).kind, 'ref');
assert.equal(IE.recordedAs(bip).kind, 'bip');
assert.deepEqual(IE.montagesOf(ref), ['bipolar', 'mono', 'car', 'ref']);
assert.deepEqual(IE.montagesOf(bip), ['bipolar'], 'enregistré en bipolaire : aucun autre montage');
const Dr = IE.montage(ref, 'bipolar').filter(d => d.seeg);
assert.deepEqual(
  Dr.map(d => [d.elec, d.k1, d.k2]),
  [
    ['A', 1, 2],
    ['A', 2, 3],
    ['A', 3, 4],
    ['B’', 1, 2],
    ['B’', 2, 3],
  ]
);
for (const kind of ['bipolar', 'mono', 'car', 'ref:A1']) {
  const D = IE.montage(bip, kind).filter(d => d.seeg);
  assert.deepEqual(
    D.map(d => [d.name, d.elec, d.k1, d.k2, d.b]),
    [
      ['A1-A2', 'A', 1, 2, -1],
      ['A2-A3', 'A', 2, 3, -1],
      ['A3-A4', 'A', 3, 4, -1],
      ['B’1-B’2', 'B’', 1, 2, -1],
      ['B’2-B’3', 'B’', 2, 3, -1],
    ],
    `montage « ${kind} » demandé sur un tracé bipolaire : voies telles qu'enregistrées`
  );
}
assert.equal(
  IE.montage(bip, 'mono')
    .filter(d => !d.seeg)
    .map(d => d.name)
    .join(),
  'ECG'
);
// ---- ce qu'une méthode exige du tracé
for (const m of ['src', 'esp', 'esz']) {
  assert.equal(P.needsOf(m), 'ref');
  const g = P.readingCheck(m, 'bip');
  assert.ok(!g.ok && /bipolaire/.test(g.why) && /référence commune/.test(g.why), m + ' refusée, avec son motif');
  assert.ok(P.readingCheck(m, 'ref').ok);
}
for (const m of ['ei', 'cei', 'pei', 'h2', 'fp', 'em', 'hfo', 'hfo:cross'])
  assert.ok(P.readingCheck(m, 'bip').ok && P.readingCheck(m, 'ref').ok, m + ' : sur les voies du montage affiché');
console.log('OK lecture en paires ou en plots, tracé enregistré en bipolaire, exigences des méthodes');
