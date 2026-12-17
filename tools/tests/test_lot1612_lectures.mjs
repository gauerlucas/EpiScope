// Ligne v4 — retours de l'auteur du 16 décembre, lectures et synthèse : ★ d'une capture propre à son exploration, cartes 10-20
// du compte rendu d'avant remplacées (en lecture) par les foyers et les crises retenus, textes à reprendre des lectures
// retenues, crise d'un type déjà défini préremplie (« Idem crise du … »). Données synthétiques.
//   node tools/tests/test_lot1612_lectures.mjs
import { STORE_SRC } from './store_files.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url),
  ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.window = globalThis;
globalThis.SV = {};
for (const f of ['core.js', ...STORE_SRC]) require(path.join(ROOT, 'src', f));
const S = SV.Store;

const d = S.newDossier({ pseudo: 'LOT1612' });
const A = S.addExploration(d, { kind: 'phase1', start: '2025-03-01' }),
  B = S.addExploration(d, { kind: 'phase1', start: '2025-09-01' });
S.normalize(d);

// ---------------------------------------------------------------- ★ d'une capture : propre à son exploration
const g1 = S.addGalleryItem(d, { explorationId: A.id, title: 'synth A' }),
  g2 = S.addGalleryItem(d, { explorationId: B.id, title: 'synth B' });
S.setCaptureKept(d, g1, true);
S.setCaptureKept(d, g2, true);
assert.deepEqual(
  S.keptCaptures(d, A.id).map(g => g.id),
  [g1.id],
  'la synthèse de A ne reprend pas la capture retenue de B'
);
assert.deepEqual(
  S.keptCaptures(d, B.id).map(g => g.id),
  [g2.id]
);
// une capture qui change d'exploration perd son ★, sa crise et sa période
const p0 = S.addPeriod(d, A, { start: '2025-03-02', vig: 'V' });
g1.periodId = p0.id;
S.setCaptureExploration(g1, B.id);
assert.equal(g1.explorationId, B.id);
assert.equal(g1.keep, false, '★ remis à zéro en changeant d’exploration');
assert.equal(g1.periodId, null, 'la période de A ne suit pas');
assert.deepEqual(S.keptCaptures(d, A.id), []);
S.setCaptureExploration(g1, 'amb');
assert.equal(g1.explorationId, null);
assert.equal(g1.stage, 'amb');
S.setCaptureExploration(g1, A.id);
assert.equal(g1.stage, undefined);

// ---------------------------------------------------------------- cartes 10-20 lues : foyers et crises retenus d'abord
A.eeg.map.spikesW = { F8: 2 };
A.eeg.map.ictal = { T4: 3 };
let M = S.eegMapsOf(d, A);
assert.equal(M.src.inter, 'cr', 'sans foyer : la carte d’avant');
assert.deepEqual(M.spikesW, { F8: 2 });
assert.equal(M.src.ictal, 'cr');
assert.deepEqual(M.ictal, { T4: 3 });
const f = S.addFocus(A, { kind: 'spikes', label: 'Foyer synthétique' });
const p1 = S.addPeriod(d, A, { start: '2025-03-03T10:00', end: '2025-03-03T11:00', vig: 'S' });
S.periodFocusCycle(p1, f.id, 'C3');
S.periodFocusCycle(p1, f.id, 'C3');
M = S.eegMapsOf(d, A);
assert.equal(M.src.inter, 'lectures', 'un foyer noté remplace la carte d’avant');
assert.deepEqual(M.spikesS, { C3: 2 });
assert.deepEqual(M.spikesW, {}, 'la carte d’avant ne se mélange pas aux foyers');
assert.deepEqual(A.eeg.map.spikesW, { F8: 2 }, 'rien n’est écrit dans le compte rendu');
const z1 = S.addSeizure(d, A.id, { datetime: '2025-03-04T17:55' });
S.scalpOnsetCycle(z1, 'P3');
M = S.eegMapsOf(d, A);
assert.equal(M.src.ictal, 'lectures');
assert.ok(M.ictal.P3 > 0 && !M.ictal.T4, 'début des crises : les crises pointées');
assert.equal(S.eegMapsOf(d, B).src.inter, '', 'exploration vide : aucune carte');

// ---------------------------------------------------------------- crise d'un type déjà défini : préremplie
const T = S.addSzType(A, { label: 'Type synthétique' });
z1.typeId = T.id;
S.seizureMapCycle(z1, 'body', 'O1');
z1.readSemio = 'sémiologie synthétique';
z1.readEeg = 'décharge synthétique';
const z0 = S.addSeizure(d, A.id, { datetime: '2025-03-05T08:05' }),
  z2 = S.addSeizure(d, A.id, { datetime: '2025-03-06T09:10' });
z2.readEeg = 'déjà lue';
z2.typeId = T.id;
let F = S.seizureFillFromType(d, A, z2);
assert.equal(F.ref, z1, 'référence : la première crise du type dans le temps');
assert.equal(z2.readSemio, 'Idem crise du 04/03 à 17h55');
assert.equal(z2.readEeg, 'déjà lue', 'un texte écrit n’est pas remplacé');
assert.deepEqual(z2.scalp.body, { O1: 1 }, 'carte du corps reprise');
assert.deepEqual(z2.scalp.onset, z1.scalp.onset, 'carte du début reprise');
assert.notEqual(z2.scalp.body, z1.scalp.body, 'copie, pas la même carte');
assert.equal(F.n, 3);
assert.equal(S.seizureFillFromType(d, A, z2).n, 0, 'idempotent');
assert.equal(S.seizureFillFromType(d, A, z0).n, 0, 'sans type : rien');
z1.datetime = '';
assert.equal(S.szShortWhen(z1), '');
const z3 = S.addSeizure(d, A.id, { datetime: '2025-03-07' });
z3.typeId = T.id;
S.seizureFillFromType(d, A, z3);
assert.ok(/^Idem /.test(z3.readSemio));
z1.datetime = '2025-03-04T17:55';

// ---------------------------------------------------------------- textes des lectures retenues
p1.text = 'période synthétique lue';
const p2 = S.addPeriod(d, A, { start: '2025-03-08', vig: 'V' });
p2.text = 'autre période';
let L = S.lectureTexts(d, A, 'inter');
assert.deepEqual(
  L.map(x => x.text),
  ['période synthétique lue', 'autre période'],
  'aucune ★ : toutes, dans l’ordre du séjour'
);
p2.rep = true;
L = S.lectureTexts(d, A, 'inter');
assert.deepEqual(
  L.map(x => x.text),
  ['autre période'],
  'les représentatives seules'
);
assert.ok(L[0].rep && /veille/.test(L[0].label));
L = S.lectureTexts(d, A, 'eeg');
assert.deepEqual(
  L.map(x => x.text),
  ['décharge synthétique', 'déjà lue'],
  'les renvois « Idem… » et les vides sont laissés'
);
assert.equal(L[0].type, 'Type synthétique');
z2.rep = true;
assert.deepEqual(
  S.lectureTexts(d, A, 'eeg').map(x => x.text),
  ['déjà lue'],
  'par type : la représentative seule'
);
assert.deepEqual(
  S.lectureTexts(d, A, 'semio').map(x => x.text),
  []
);

console.log('test_lot1612_lectures : OK');
