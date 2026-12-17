// node tools/tests/test_lot1612_dev.mjs — retours du 16 décembre (développement) : étapes dans le calcul de l'évolution, âge
// de développement à l'âge de l'acquisition, repères posés sur les courbes, mesures datées au mois. Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['src/core.js', 'src/stats.js', 'src/growth_data.js', 'src/growth_cdc.js', 'src/growth.js'])
  vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store,
  G = globalThis.SV.Growth;

// enfant synthétique né le 15/01/2015 ; âge réel (mois) d'une date partielle
const born = Date.UTC(2015, 0, 15),
  ageAt = t => {
    const s = String(t),
      p = s.length === 4 ? s + '-07-01' : s.length === 7 ? s + '-15' : s;
    return (Date.parse(p + 'T12:00:00Z') - born) / 864e5 / 30.4375;
  };
const d = S.newDossier({ pseudo: 'T' }),
  C = d.patient.clin;
assert.deepEqual(C.devMarks, [], 'nouveau dossier : liste des repères');

// étapes : marche seule à 18 mois (repère 12), tient assis à 7 mois (5,9) ; « court » acquis à 18 mois aussi mais plus tôt
// dans la vie habituelle que rien d'autre : la plus avancée l'emporte au même âge
C.milestones = {
  sit: { months: 7, no: false },
  walk: { months: 18, no: false },
  standAlone: { months: 20, no: false },
};
const E = G.msEvoPoints(C, ageAt);
assert.deepEqual(
  E.gross.map(p => [p.x, p.y]),
  [
    [7, 5.9],
    [18, 12],
  ],
  'debout seul à 20 mois (10,8) n’apporte rien après la marche (12)'
);
const DA = G.devAgesAt(C, ageAt);
assert.equal(DA.gross.y, 12);
assert.equal(DA.gross.x, 18, 'âge de développement de 12 mois À 18 mois, pas à l’âge actuel');
assert.equal(DA.lang, null);
// étape constatée acquise, âge non connu : borne basse à l'âge du constat
S.setMilestoneSeen(C, 'hop', '2026-01');
const DA2 = G.devAgesAt(C, ageAt);
assert.ok(DA2.gross.min && DA2.gross.y === 60 && Math.round(DA2.gross.x) === 132, 'cloche-pied constaté à 11 ans');
S.setMilestoneSeen(C, 'hop', '');

// évolution : les étapes entrent dans le calcul, rangées avec les évaluations par âge réel
S.addDevPoint(C, { date: '2017-01', dom: { gross: 'l' } }); // 24 mois, retard léger → ≈ 18,5 mois
const T = S.devAssess(C, ageAt).gross;
assert.deepEqual(
  T.map(p => (p.ms ? 'ms' : 'ev')),
  ['ms', 'ms', 'ev'],
  'deux étapes puis l’évaluation'
);
assert.equal(T[1].x, 18);
assert.equal(T[1].y, 12);
assert.ok(T[1].calc, 'évolution calculée entre deux étapes');
assert.ok(T[2].calc, 'évolution de l’évaluation calculée depuis la marche');
const sum = S.devSummary(C, ageAt).gross;
assert.ok(sum.dq0 != null && Math.abs(sum.dq0 - 5.9 / 7) < 1e-6, 'QD de départ : première étape');
// sans date de naissance : évaluations seules, comme avant
assert.ok(S.devAssess(C, null).gross.every(p => !p.ms));
assert.ok(!/marche/.test(S.devTrackText(C, null, ageAt)), 'texte du compte rendu : évaluations seules');
// courbe : l'étape de la marche porte l'évolution (reliée aux évaluations), sans point en double
const PT = G.devPoints(C, ageAt).gross;
assert.equal(PT.filter(p => p.kind === 'ms').length, 3, 'trois étapes dessinées');
assert.equal(PT.filter(p => p.evo).length, 2, 'deux étapes dans l’évolution');

// repères : un temps, une période, âge ou date
const P1 = S.parseDevWhen('3 ans');
assert.deepEqual(P1, { from: '', fromAge: 36, to: '', toAge: null });
assert.deepEqual(S.parseDevWhen('de 5 à 8 ans'), { from: '', fromAge: 60, to: '', toAge: 96 });
assert.deepEqual(S.parseDevWhen('5-8 ans'), { from: '', fromAge: 60, to: '', toAge: 96 });
assert.deepEqual(S.parseDevWhen('11/2025'), { from: '2025-11', fromAge: null, to: '', toAge: null });
assert.deepEqual(S.parseDevWhen('11/2025 – 03/2026'), { from: '2025-11', fromAge: null, to: '2026-03', toAge: null });
assert.deepEqual(S.parseDevWhen('18 m'), { from: '', fromAge: 18, to: '', toAge: null });
assert.equal(S.parseDevWhen('18'), undefined, 'nombre seul ambigu : refusé');
assert.equal(S.parseDevWhen('bientôt'), undefined);
const m1 = S.addDevMark(C, Object.assign({ label: 'Premières crises' }, P1)),
  m2 = S.addDevMark(C, Object.assign({ label: 'Corticothérapie' }, S.parseDevWhen('5 a – 8 a'))),
  m3 = S.addDevMark(C, Object.assign({ label: 'Arrêt d’un traitement' }, S.parseDevWhen('11/2025')));
assert.equal(S.devMarkWhen(m1), 'à 3 ans');
assert.equal(S.devMarkWhen(m2), 'de 5 ans à 8 ans');
assert.equal(S.devMarkWhen(m3), 'en 11/2025');
assert.deepEqual(S.devMarkSpan(m2, ageAt), { x0: 60, x1: 96, period: true });
assert.equal(S.devMarkSpan(m3, null), null, 'date sans naissance : non située');
assert.ok(Math.abs(S.devMarkSpan(m3, ageAt).x0 - ageAt('2025-11')) < 1e-9);
assert.equal(S.setDevMark(m1, { when: 'n’importe' }), undefined, '« quand » illisible : rien changé');
assert.equal(m1.fromAge, 36);
S.setDevMark(m1, { label: ' Premières crises focales ', when: '3 a 6 m' });
assert.equal(m1.label, 'Premières crises focales');
assert.equal(m1.fromAge, 42);
// déplacer : âges au dixième de mois, dates au mois
S.shiftDevMark(m2, 6.04);
assert.deepEqual([m2.fromAge, m2.toAge], [66, 102]);
S.shiftDevMark(m3, -2.4);
assert.equal(m3.from, '2025-09');
S.shiftDevMark(m3, 5);
assert.equal(m3.from, '2026-02');
// normalisation : repère sans borne retiré, objet gardé
C.devMarks.push({ label: 'vide' }, null, { label: 'x', fromAge: 'abc' });
S.normalize(d);
const C2 = d.patient.clin;
assert.equal(C2.devMarks.length, 3);
assert.ok(C2.devMarks[0] === m1, 'repères gardés en place');
// retrait par la corbeille
S.discard(d, { kind: 'devMark', label: 'repère', list: 'patient.clin.devMarks', item: m3 });
assert.equal(C2.devMarks.length, 2);
assert.ok(
  (d.trash || []).some(t => t.kind === 'devMark'),
  'repère dans la corbeille du dossier'
);

// mesures datées au mois ou à l'année : âge calculé (date partielle)
d.patient.birthDate = '2015-01-15';
assert.ok(Math.abs(G.ageDays(d.patient, '2025-11') - (Date.UTC(2025, 10, 15) - born) / 864e5) < 1);
assert.ok(G.ageDays(d.patient, '2025') > 0);
// courbe de croissance : repères et naissance distincte
const svg = G.whoChart(
  'wt',
  'F',
  [
    { d: 0, y: 3.2, id: 'birth' },
    { d: 400, y: 9 },
  ],
  {
    marks: [
      { id: 'a', label: 'Premières crises', d0: 365, d1: 365 },
      { id: 'b', label: 'Traitement', d0: 500, d1: 900 },
    ],
  }
);
assert.ok(/class="gr-pt birth"/.test(svg), 'naissance : point distinct');
assert.ok(/data-mk="a"/.test(svg) && /gr-mk per" data-mk="b"/.test(svg), 'repères dessinés');
console.log('test_lot1612_dev : ok');
