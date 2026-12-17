// Ligne v4 — plages intercritiques, synthèse de l'intercritique, début d'une crise de scalp sur le 10-20 (auteur, 5 décembre).
// Un tracé long porte plusieurs plages intercritiques à côté de ses crises, chacune avec ses résultats ; une période est un
// objet de l'exploration ; la synthèse se fait à part. Données synthétiques.
//   node tools/tests/test_periods.mjs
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

const d = S.newDossier({ pseudo: 'PERIODES' });
d.subject = { label: 'HFAR0061', site: 'HFAR', n: 61 };
const ex = S.addExploration(d, { kind: 'seeg', start: '2025-03-10' });
assert.deepEqual(ex.periods, [], 'le champ des périodes est créé par le modèle');
ex.electrodes.push({ id: 'el1', name: 'A’', n: 10 }, { id: 'el2', name: 'B', n: 12 });
// un tracé de 6 h : une crise à 3 h, et trois plages intercritiques
const rec = S.bindRec({
  id: 'R1',
  title: 'Nuit 2 · run 01',
  kind: 'ictal',
  duration: 21600,
  files: {},
  clock: { start: '2025-03-11T22:00:00.000', fs: 512 },
});
ex.recordings.push(rec);
const sz = S.addSeizure(d, ex.id, { datetime: '2025-03-12T01:00' });
S.recSetSeizure(rec, sz.id);
rec.marks.onset = 10800;
rec.marks.end = 10890;
rec.ei = { last: { at: 'x' }, params: { start: 10800 } };
const before0 = JSON.stringify(S.recordOf(d).explorations[0].recordings[0]);
assert.ok(!/"per"|periodId/.test(before0), 'un tracé sans plage : rien de plus dans ce qui s’enregistre');

const p1 = S.addPeriod(d, ex, { recId: 'R1', t0: 0, t1: 1200, vig: 'S', treat: 'weaned' }); // 3 h avant la crise
const p2 = S.addPeriod(d, ex, { recId: 'R1', t0: 9600, t1: 10500, vig: 'S' }); // 5 min avant
const p3 = S.addPeriod(d, ex, { recId: 'R1', t0: 14490, t1: 15000, vig: 'V', label: 'Après la crise, au réveil' });
const p4 = S.addPeriod(d, ex, { day: '2025-03-10', vig: 'V', treat: 'full' }); // lue sur l'écran de l'unité
assert.ok(S.isUid(p1.id) && p1.map && p1.text === '', 'période complète dès sa création');
assert.deepEqual(
  S.periodsOfRec(ex, 'R1').map(p => p.id),
  [p1.id, p2.id, p3.id]
);
assert.deepEqual(S.periodAbs(ex, p1), { start: '2025-03-11T22:00:00.000', end: '2025-03-11T22:20:00.000' });
assert.equal(S.periodDay(ex, p3), '2025-03-12', 'jour d’une plage : celui de l’heure réelle');
assert.equal(S.periodDay(ex, p4), '2025-03-10');
S.stampAll(d);
assert.equal(sz.onsetAbs, '2025-03-12T01:00:00.000');
{
  const R = S.periodRelation(d, ex, p1);
  assert.deepEqual([R.sz.id, R.rel, R.s], [sz.id, 'before', 9600]);
  assert.deepEqual([S.periodRelation(d, ex, p3).rel, S.periodRelation(d, ex, p3).s], ['after', 3690]);
  assert.equal(S.periodRelation(d, ex, p4), null);
}
assert.equal(S.periodText(d, ex, p1), 'sommeil · après sevrage · 2,7 h avant Crise 1');
assert.equal(S.periodText(d, ex, p2), 'sommeil · 5 min avant Crise 1');
assert.equal(S.periodText(d, ex, p3), 'Après la crise, au réveil');
assert.equal(S.periodText(d, ex, p4), 'veille · traitement complet');
assert.equal(S.periodRangeText(p2), '2:40:00 → 2:55:00');
assert.equal(S.periodRangeText(p4), 'tracé entier');
{
  const P = S.addPeriod(d, ex, { recId: 'R1', t0: 500, t1: 100, vig: 'zz', treat: 'x' });
  assert.deepEqual([P.t0, P.t1, P.vig, P.treat], [100, 500, '', ''], 'bornes remises dans l’ordre, listes fermées');
  ex.periods.pop();
}

// rangement d'une plage dans le tracé : ses résultats sont à elle, ceux de la crise ne bougent pas
assert.equal(S.recSetPeriod(rec, p1.id), true);
assert.equal(rec.seizureId, null);
assert.equal(rec.periodId, p1.id);
assert.equal(rec.ei, null, 'la plage n’a pas l’EI de la crise');
assert.deepEqual(rec.marks, { onset: null, end: null, user: [] });
rec.hfo = { last: { at: 'h1', rows: 3 }, params: { start: 0, end: 1200 } };
rec.quantIds.hfo = 'q-hfo-1';
S.recSetPeriod(rec, p2.id);
assert.equal(rec.hfo, null);
rec.hfo = { last: { at: 'h2', rows: 5 }, params: { start: 9600, end: 10500 } };
rec.quantIds.hfo = 'q-hfo-2';
assert.equal(S.recSetPeriod(rec, p2.id), false, 'déjà active');
S.recSetSeizure(rec, sz.id);
assert.equal(rec.periodId, null);
assert.equal(rec.marks.onset, 10800);
assert.equal(rec.ei.last.at, 'x');
assert.equal(rec.hfo, null);
assert.ok(S.seizureTrace(d, ex, sz).state === 'linked');
S.recSetPeriod(rec, p1.id);
assert.equal(rec.hfo.last.at, 'h1');
assert.equal(rec.quantIds.hfo, 'q-hfo-1');
assert.ok(S.seizureTrace(d, ex, sz).state === 'linked', 'la crise reste portée par le tracé');
S.recSetPeriod(rec, null);
assert.equal(rec.periodId, null);
assert.equal(rec.hfo, null, 'tracé entier : son propre rangement');
// une crise choisie pendant qu'une plage est active ne reprend pas le rangement « tracé entier »
{
  const r2 = S.bindRec({ id: 'R9', title: 't', kind: 'ictal', files: {} });
  r2.hfo = { last: { at: 'libre' } };
  S.recSetPeriod(r2, 'Kx');
  S.recSetSeizure(r2, 'Cx');
  assert.equal(r2.free.hfo.last.at, 'libre');
  assert.equal(r2.hfo, null);
}
assert.deepEqual(
  S.recSlots(rec)
    .map(x => x[0] + ':' + x[1])
    .sort(),
  ['free:', 'per:' + p1.id, 'per:' + p2.id, 'sz:' + sz.id].sort()
);
// ce qui s'enregistre : les rangements des plages, sans leurs réglages d'affichage ; l'état d'affichage les reprend
S.recSetPeriod(rec, p2.id);
{
  const R = S.recordOf(d).explorations[0].recordings[0];
  assert.deepEqual(Object.keys(R.per).sort(), [p1.id, p2.id].sort());
  assert.equal(R.per[p1.id].hfo.params, undefined);
  assert.equal(R.per[p1.id].hfo.last.at, 'h1');
  assert.equal(R.periodId, undefined, 'plage active : état d’affichage, hors du dossier enregistré');
  const view = S.viewOf(d),
    slots = view.ex[ex.id].rec.R1.slots;
  assert.equal(view.ex[ex.id].rec.R1.per, p2.id, 'plage active rangée avec l’affichage');
  assert.deepEqual(slots['per.' + p1.id + '.hfo'], { p: { start: 0, end: 1200 } });
  const back = S.normalize(JSON.parse(JSON.stringify(S.recordOf(d))));
  S.applyView(back, JSON.parse(JSON.stringify(view)));
  const r = back.explorations[0].recordings[0];
  assert.equal(r.periodId, p2.id);
  assert.equal(r.hfo.last.at, 'h2');
  assert.deepEqual(r.per[p1.id].hfo.params, { start: 0, end: 1200 });
  assert.equal(back.explorations[0].periods.length, 4);
}

// lectures par période : groupes de plots pointés, jeux ; périodes rendues dans l'ordre des jours puis du tracé
const g1 = S.addInterGroup(ex, { periodId: p1.id, contacts: ['A’1', 'A’2'] }),
  g2 = S.addInterGroup(ex, { periodId: p2.id, contacts: ['A’1-2', 'B3'] }),
  g3 = S.addInterGroup(ex, { periodId: p4.id, contacts: ['B3'] });
const rh = S.addInterGroup(ex, { type: 'rhythm', periodId: p2.id, course: 'permanent', contacts: ['B7', 'B8'] });
assert.equal(rh.course, 'permanent');
assert.equal(g1.course, undefined);
ex.quant.push(
  { id: 'q-hfo-1', ieeg: 'R1', periodId: p1.id, values: {} },
  { id: 'q-hfo-2', ieeg: 'R1', periodId: p2.id, values: {} },
  { id: 'q-ei', ieeg: 'R1', seizureId: sz.id, values: {} }
);
{
  const P = S.interPeriods(d, ex);
  assert.deepEqual(
    P.map(p => p.key),
    ['per:' + p4.id, 'per:' + p1.id, 'per:' + p2.id, 'per:' + p3.id],
    'jour, puis place dans le tracé ; pas de ligne « tracé entier » vide'
  );
  const by = Object.fromEntries(P.map(p => [p.id, p]));
  assert.deepEqual(
    by[p1.id].groups.map(g => g.id),
    [g1.id]
  );
  assert.deepEqual(
    by[p2.id].groups.map(g => g.id),
    [g2.id, rh.id]
  );
  assert.deepEqual(
    by[p1.id].sets.map(q => q.id),
    ['q-hfo-1']
  );
  assert.deepEqual(
    by[p2.id].sets.map(q => q.id),
    ['q-hfo-2']
  );
  assert.equal(by[p1.id].rec.id, 'R1');
  assert.equal(by[p4.id].rec, null);
  assert.equal(by[p1.id].j, 2);
  assert.equal(by[p3.id].j, 3);
  assert.equal(by[p1.id].vigText, 'sommeil');
}
// une période sans tracé reprise par un tracé importé après coup
{
  const r3 = S.bindRec({
    id: 'R3',
    title: 'Veille J1',
    kind: 'inter',
    duration: 1200,
    files: {},
    clock: { start: '2025-03-10T10:00:00.000', fs: 512 },
  });
  ex.recordings.push(r3);
  const C = S.interPeriodCandidates(d, ex, 'per:' + p4.id);
  assert.deepEqual(
    C.map(c => [c.rec.id, c.sameDay]),
    [
      ['R3', true],
      ['R1', false],
    ]
  );
  assert.equal(S.interPeriodAttach(d, ex, 'per:' + p4.id, 'R3'), 1);
  assert.equal(p4.recId, 'R3');
  assert.equal(S.interPeriods(d, ex).find(p => p.id === p4.id).rec.id, 'R3');
}

// synthèse de l'intercritique : proposée d'après les lectures, retenue par l'utilisateur, citée par le rapport
{
  const before = S.interSummary(ex);
  assert.equal(before.synth, false);
  assert.match(before.lesional, /permanent sur B7-8/);
  assert.match(before.irritative, /A’1-2/);
  const G = S.interSynthSuggest(ex);
  assert.deepEqual(G.irritative, { 'A’1': 2, 'A’2': 2, B3: 2 });
  assert.deepEqual(G.lesional, { B7: 1, B8: 1 });
  assert.equal(G.periods, 3);
  assert.equal(S.interSynthTake(ex, 2), 3);
  assert.deepEqual(Object.keys(ex.inter.synth.irritative).sort(), ['A’1', 'A’2', 'B3']);
  assert.deepEqual(ex.inter.synth.lesional, {});
  assert.equal(S.toggleInterSynth(ex, 'lesional', 'B7'), true);
  assert.equal(S.toggleInterSynth(ex, 'irritative', 'B3'), false);
  ex.inter.synth.text = 'Pointes hippocampiques majorées au sommeil.';
  const after = S.interSummary(ex);
  assert.deepEqual(after, {
    synth: true,
    lesional: 'Zone lésionnelle électrique : B7.',
    irritative: 'Zone irritative : A’1-2. Pointes hippocampiques majorées au sommeil.',
  });
}
// la synthèse suit l'électrode : renommée, retirée, restaurée
{
  assert.ok(S.renameElectrode(d, ex, ex.electrodes[1], 'BM') > 0);
  assert.deepEqual(Object.keys(ex.inter.synth.lesional), ['BM7']);
  ex.electrodes[1].name = 'BM';
  const T = S.discard(d, {
    kind: 'electrode',
    list: 'explorations',
    id: ex.id,
    field: 'electrodes',
    item: ex.electrodes[1],
  });
  assert.deepEqual(ex.inter.synth.lesional, {});
  S.restoreTrash(d, T.id);
  assert.deepEqual(Object.keys(ex.inter.synth.lesional), ['BM7']);
}

// retirer une période : par la corbeille ; ses groupes et son rangement restent, reliés à un objet de la corbeille
{
  const n0 = S.linkCheck(d).dangling.length;
  const T = S.removePeriod(d, ex, p2);
  assert.ok(T && ex.periods.length === 3);
  assert.ok(rec.per[p2.id], 'le rangement du tracé reste');
  const P = S.interPeriods(d, ex);
  assert.ok(!P.some(p => p.id === p2.id));
  assert.equal(S.linkCheck(d).dangling.length, n0, 'un lien vers la corbeille n’est pas un lien rompu');
  S.restoreTrash(d, T.id);
  assert.equal(ex.periods.length, 4);
  assert.deepEqual(
    S.interPeriods(d, ex)
      .find(p => p.id === p2.id)
      .groups.map(g => g.id),
    [g2.id, rh.id]
  );
}

// début d'une crise de scalp sur les électrodes du 10-20
const p1x = S.addExploration(d, { kind: 'phase1', start: '2024-11-04' });
const za = S.addSeizure(d, p1x.id, {}),
  zb = S.addSeizure(d, p1x.id, {});
assert.deepEqual(za.scalp, { onset: {}, body: {}, post: {} });
assert.equal(za.seeg, undefined);
assert.equal(sz.scalp, undefined, 'une crise SEEG n’a pas de début de scalp');
assert.equal(S.scalpOnsetCycle(za, 'F7'), 'onset');
assert.equal(S.scalpOnsetCycle(za, 'T3'), 'onset');
assert.equal(S.scalpOnsetCycle(za, 'T3'), 'early');
S.scalpOnsetCycle(zb, 'T3');
S.scalpOnsetCycle(zb, 'T5');
S.scalpOnsetCycle(zb, 'T5');
S.scalpOnsetCycle(zb, 'T5');
assert.deepEqual(S.scalpOnsetMap(za), { F7: 3, T3: 2 });
assert.deepEqual(S.scalpOnsetMap(zb), { T3: 3, T5: 1 });
assert.deepEqual(S.scalpOnsetSuggest(d, p1x), { map: { F7: 3, T3: 3, T5: 1 }, n: 2 });
assert.equal(S.scalpOnsetCycle(zb, 'T5'), null);
assert.deepEqual(zb.scalp.onset, { T3: 'onset' });
{
  const old = S.normalize(
    JSON.parse(
      JSON.stringify(
        Object.assign({}, S.recordOf(d), {
          seizures: d.seizures.map(z => {
            const c = Object.assign({}, z);
            delete c.scalp;
            return c;
          }),
        })
      )
    )
  );
  assert.deepEqual(
    old.seizures.find(z => z.id === zb.id).scalp,
    { onset: {}, body: {}, post: {} },
    'créé à la lecture d’un dossier d’avant'
  );
}
// périodes de scalp : cartes 10-20 par période, synthèse proposée par vigilance
{
  const a = S.addPeriod(d, p1x, { day: '2024-11-04', vig: 'V' }),
    b = S.addPeriod(d, p1x, { day: '2024-11-05', vig: 'S' });
  S.periodMapCycle(a, 'spikes', 'F7');
  S.periodMapCycle(b, 'spikes', 'F7');
  S.periodMapCycle(b, 'spikes', 'F7');
  S.periodMapCycle(b, 'slow', 'T3');
  assert.deepEqual(S.periodMapsSuggest(p1x), {
    spikesW: { F7: 1 },
    spikesS: { F7: 2 },
    slowW: {},
    slowS: { T3: 1 },
    n: 2,
  });
  assert.deepEqual(p1x.eeg.map.spikesW, {}, 'rien n’est écrit seul');
}

// rangement en fichiers : aller-retour identique
{
  const rt = Y.roundTrip(S.recordOf(d));
  assert.ok(rt.ok, 'découpe et réunion : ' + JSON.stringify(rt.diff || rt).slice(0, 300));
}
console.log('OK plages intercritiques, synthèse, début de scalp');
// export : les plages d'un tracé sont des évènements de sa table BIDS, sans texte libre
{
  require(path.join(ROOT, 'src', 'bids.js'));
  require(path.join(ROOT, 'src', 'research.js'));
  const R = SV.Research;
  if (R && R.libraryTables) {
    rec.files = { edf: 'ses-seeg1/ieeg/sub-HFAR0061_ses-seeg1_task-seizure_run-01_ieeg.edf' };
    rec.channels = [{ name: 'A’1' }, { name: 'A’2' }];
    const T = R.libraryTables(d).files.find(f => /_events\.tsv$/.test(f.path));
    assert.ok(T, 'table des évènements écrite');
    assert.match(T.text, /\n0\t1200\tinterictal_period\tS weaned\t/);
    assert.match(T.text, /\n9600\t900\tinterictal_period\tS\t/);
    assert.ok(!/Après la crise, au réveil/.test(T.text), 'le titre libre d’une période ne sort pas');
    assert.match(T.text, /\n10800\t90\tseizure\tsz-0001\tsz-0001\n/);
  }
}
console.log('OK export des plages');
