// Ligne v4 — ce qu'on lit dans une exploration, rangé de la même façon pour l'intercritique et les crises (retours de
// l'auteur du 15 décembre, second lot) : périodes datées (une nuit entre deux jours), tracés qui les couvrent, foyers
// intercritiques et types de crises, éléments « représentatifs », synthèse par type et par foyer, cartes d'avant converties.
// Données synthétiques.
//   node tools/tests/test_lectures.mjs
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

// ---------------------------------------------------------------- une phase 1 de scalp
const d = S.newDossier({ pseudo: 'LECTURES' });
const ex = S.addExploration(d, { kind: 'phase1', start: '2025-05-02' });
S.normalize(d);
assert.deepEqual(ex.foci, [], 'foyers créés par le modèle');
assert.deepEqual(ex.szTypes, [], 'types de crises créés par le modèle');

// période sans tracé : une nuit, d'un jour au lendemain
const p1 = S.addPeriod(d, ex, { start: '2025-05-03T22:00', end: '2025-05-04T07:00', vig: 'S' });
assert.equal(p1.start, '2025-05-03T22:00');
assert.equal(p1.end, '2025-05-04T07:00');
assert.equal(p1.rep, false);
assert.deepEqual(p1.foci, {});
assert.equal(S.periodWhenText(ex, p1), '03/05 22:00 → 04/05 07:00');
const p2 = S.addPeriod(d, ex, { day: '2025-05-05', vig: 'V' });
assert.equal(p2.start, '2025-05-05', 'le jour d’avant devient le début');
assert.equal(S.periodWhenText(ex, p2), '05/05');
const p3 = S.addPeriod(d, ex, { start: '2025-05-06T10:00', end: '2025-05-06T11:30', vig: 'V' });
assert.equal(S.periodWhenText(ex, p3), '06/05 10:00 → 11:30', 'même jour : l’heure de fin seule');
assert.equal(S.periodWhenText(ex, S.addPeriod(d, ex, {})), 'jour non précisé');
ex.periods.pop();

// un tracé importé après coup qui couvre la nuit
const rec = S.bindRec({
  id: 'R1',
  title: 'Nuit 1 · run 01',
  duration: 4 * 3600,
  files: {},
  clock: { start: '2025-05-04T01:00:00.000', fs: 256 },
});
const rec2 = S.bindRec({
  id: 'R2',
  title: 'Jour 4 · run 01',
  duration: 1800,
  files: {},
  clock: { start: '2025-05-07T09:00:00.000', fs: 256 },
});
ex.recordings.push(rec, rec2);
assert.deepEqual(
  S.periodCoverRecs(ex, p1).map(r => r.id),
  ['R1'],
  'le tracé qui recouvre la nuit est proposé'
);
assert.deepEqual(S.periodCoverRecs(ex, p2), [], 'jour sans tracé');
// lier une période à un tracé importé après coup : une plage d'après ses heures, une seule ligne
{
  const pn = S.addPeriod(d, ex, { start: '2025-05-04T02:00', end: '2025-05-04T03:30', vig: 'S', text: 'lu ailleurs' });
  S.periodLinkRec(ex, pn, rec);
  assert.equal(pn.recId, 'R1');
  assert.equal(pn.t0, 3600);
  assert.equal(pn.t1, 9000);
  assert.equal(pn.text, 'lu ailleurs', 'la lecture reste');
  assert.deepEqual(S.periodSpan(ex, pn), { start: '2025-05-04T02:00', end: '2025-05-04T03:30', exact: true });
  const pw = S.addPeriod(d, ex, { start: '2025-05-03T22:00', end: '2025-05-04T07:00' });
  S.periodLinkRec(ex, pw, rec);
  assert.equal(pw.t0, null, 'la nuit couvre le tracé : tracé entier');
  assert.equal(pw.t1, null);
  ex.periods.splice(ex.periods.indexOf(pn), 1);
  ex.periods.splice(ex.periods.indexOf(pw), 1);
}
// une période posée sur un tracé : ses bornes sont celles de la plage
const p4 = S.addPeriod(d, ex, { recId: 'R2', t0: 60, t1: 660, vig: 'V' });
assert.deepEqual(S.periodSpan(ex, p4), { start: '2025-05-07T09:01', end: '2025-05-07T09:11', exact: true });

// foyers : couleur propre, cartes par période, cycle + → ++ → +++ → rien
const fA = S.addFocus(ex, { kind: 'spikes', label: 'Pointes T3' });
const fB = S.addFocus(ex, { kind: 'slow', label: 'Lent temporal G' });
assert.notEqual(fA.color, fB.color, 'une couleur par foyer');
assert.match(fA.color, /^#[0-9a-f]{6}$/i);
assert.equal(S.periodFocusCycle(p1, fA.id, 'T3'), 1);
assert.equal(S.periodFocusCycle(p1, fA.id, 'T3'), 2);
S.periodFocusCycle(p1, fA.id, 'F7');
S.periodFocusCycle(p2, fA.id, 'T3');
S.periodFocusCycle(p2, fB.id, 'T5');
S.periodFocusCycle(p3, fB.id, 'T3');
for (let i = 0; i < 4; i++) S.periodFocusCycle(p3, fA.id, 'O1');
assert.equal(p3.foci[fA.id], undefined, 'une carte vidée disparaît');

// synthèse par foyer : toutes les périodes tant qu'aucune n'est représentative
let F = S.fociSynth(d, ex);
assert.equal(F.length, 2);
assert.equal(F[0].focus, fA);
assert.equal(F[0].flagged, false);
assert.deepEqual(F[0].S, { T3: 2, F7: 1 }, 'sommeil : la nuit');
assert.deepEqual(F[0].W, { T3: 1 }, 'veille : le 05/05');
assert.deepEqual(F[1].W, { T5: 1, T3: 1 });
// une période représentative : la synthèse ne se fait plus que sur elle (par foyer)
p2.rep = true;
F = S.fociSynth(d, ex);
assert.equal(F[0].flagged, true);
assert.deepEqual(F[0].S, {}, 'la nuit n’est plus retenue');
assert.deepEqual(F[0].W, { T3: 1 });
let G = S.fociMapsSuggest(d, ex);
assert.deepEqual(G.spikesW, { T3: 1 });
assert.deepEqual(G.slowW, { T5: 1 });
assert.equal(G.n, 1);
p2.rep = false;
G = S.fociMapsSuggest(d, ex);
assert.deepEqual(G.spikesS, { T3: 2, F7: 1 });
assert.equal(G.n, 3);

// un foyer retiré passe par la corbeille ; ses cartes restent dans les périodes
S.removeFocus(d, ex, fB);
assert.equal(ex.foci.length, 1);
assert.ok(p2.foci[fB.id], 'la carte du foyer retiré reste (restaurée avec lui)');
assert.ok(
  (d.trash || []).some(t => t.kind === 'focus'),
  'le foyer est dans la corbeille'
);

// ---------------------------------------------------------------- crises : types, lecture, cartes, représentatives
const tA = S.addSzType(ex, { label: 'Crises temporales' });
const tB = S.addSzType(ex, { label: 'Crises hypermotrices' });
assert.notEqual(tA.color, tB.color);
const z1 = S.addSeizure(d, ex.id, { datetime: '2025-05-03T23:10', vigilance: 'sleep', stage: 'N2', typeId: tA.id });
const z2 = S.addSeizure(d, ex.id, { datetime: '2025-05-04T10:00', vigilance: 'wake', typeId: tA.id });
const z3 = S.addSeizure(d, ex.id, { datetime: '2025-05-05T03:00', vigilance: 'sleep', typeId: tB.id });
const z4 = S.addSeizure(d, ex.id, { datetime: '2025-05-05T05:00', stage: 'N3' });
assert.equal(z1.readSemio, '');
assert.equal(z1.readEeg, '');
assert.equal(z1.rep, false);
assert.deepEqual(z1.scalp.body, {}, 'cartes du corps de crise et du post-critique créées avec la crise');
assert.deepEqual(z1.scalp.post, {});
assert.equal(S.seizureVigText(z1), 'sommeil N2');
assert.equal(S.seizureVigText(z2), 'veille');
assert.equal(z4.stage, '', 'pas de stade de sommeil sans sommeil');
S.scalpOnsetCycle(z1, 'T3');
S.scalpOnsetCycle(z2, 'F7');
S.seizureMapCycle(z1, 'body', 'T5');
S.seizureMapCycle(z1, 'body', 'T5');
S.seizureMapCycle(z2, 'post', 'T3');
let T = S.seizureTypeSynth(d, ex);
assert.deepEqual(
  T.map(x => (x.type ? x.type.label : null)),
  ['Crises temporales', 'Crises hypermotrices', null],
  'types dans leur ordre, « sans type » en dernier'
);
assert.equal(T[0].all.length, 2);
assert.equal(T[0].flagged, false);
assert.deepEqual(Object.keys(T[0].maps.onset).sort(), ['F7', 'T3']);
assert.deepEqual(T[0].maps.body, { T5: 2 });
assert.deepEqual(T[0].maps.post, { T3: 1 });
assert.deepEqual(T[0].vig, { 'sommeil N2': 1, veille: 1 });
z2.rep = true;
T = S.seizureTypeSynth(d, ex);
assert.deepEqual(T[0].used, [z2], 'une crise représentative : le type se résume sur elle');
assert.deepEqual(Object.keys(T[0].maps.onset), ['F7']);
let O = S.onsetMapSuggest(d, ex);
assert.equal(O.flagged, true);
assert.deepEqual(Object.keys(O.map), ['F7']);
z2.rep = false;
O = S.onsetMapSuggest(d, ex);
assert.equal(O.n, 2);

// un type retiré par la corbeille : les crises gardent leur type (retrouvé à la restauration)
S.removeSzType(d, ex, tB);
assert.equal(z3.typeId, tB.id);
T = S.seizureTypeSynth(d, ex);
assert.ok(T.find(x => !x.type).all.includes(z3), 'sa crise passe dans « sans type »');

// ---------------------------------------------------------------- cartes d'avant : foyers « Pointes » / « Ondes lentes »
const d2 = S.newDossier({ pseudo: 'ANCIEN' });
const e2 = S.addExploration(d2, { kind: 'phase1', start: '2024-01-10' });
e2.periods = [
  { id: 'K1', day: '2024-01-11', vig: 'V', map: { spikes: { T4: 2 }, slow: { T6: 1 } } },
  { id: 'K2', day: '2024-01-12', vig: 'S', map: { spikes: { T4: 3, F8: 1 }, slow: {} } },
];
delete e2.foci;
S.normalize(d2);
assert.equal(e2.foci.length, 2, 'deux foyers créés d’après les cartes d’avant');
const leg = k => e2.foci.find(f => f.legacy === k);
assert.equal(leg('spikes').label, 'Pointes');
assert.equal(leg('slow').kind, 'slow');
assert.deepEqual(e2.periods[0].foci[leg('spikes').id], { T4: 2 });
assert.deepEqual(e2.periods[1].foci[leg('spikes').id], { T4: 3, F8: 1 });
assert.deepEqual(e2.periods[0].map.spikes, {}, 'la carte d’avant est vidée');
assert.equal(e2.periods[0].start, '2024-01-11');
const snap = JSON.stringify(e2);
S.normalize(d2);
assert.equal(JSON.stringify(e2), snap, 'conversion idempotente');

// ---------------------------------------------------------------- SEEG : groupes pointés sans période
const d3 = S.newDossier({ pseudo: 'SEEG' });
const e3 = S.addExploration(d3, { kind: 'seeg', start: '2024-03-01' });
e3.recordings.push(S.bindRec({ id: 'RS', title: 'Veille J2', duration: 600, files: {} }));
e3.inter = {
  groups: [
    { id: 'g1', contacts: ['A1', 'A2'], vig: 'V', recId: 'RS' },
    { id: 'g2', contacts: ['B1'], vig: 'S', when: '2024-03-03' },
    { id: 'g3', contacts: ['B2'], vig: 'S', when: '2024-03-03' },
  ],
};
S.normalize(d3);
const G3 = e3.inter.groups;
assert.ok(
  G3.every(g => g.periodId),
  'chaque groupe a sa période'
);
const pr = S.periodOf(e3, G3[0].periodId);
assert.equal(pr.recId, 'RS', 'groupe d’un tracé → période de ce tracé');
assert.equal(G3[1].periodId, G3[2].periodId, 'même jour et même vigilance → même période');
assert.equal(S.periodOf(e3, G3[1].periodId).start, '2024-03-03');
const n3 = e3.periods.length;
S.normalize(d3);
assert.equal(e3.periods.length, n3, 'idempotent');

// ---------------------------------------------------------------- ce qui s'enregistre
const R = JSON.stringify(S.recordOf(d));
assert.ok(R.includes('"foci"') && R.includes('"szTypes"') && R.includes('"readSemio"'));
console.log('OK lectures : périodes datées, foyers et types, représentatifs, synthèse, cartes d’avant converties');
