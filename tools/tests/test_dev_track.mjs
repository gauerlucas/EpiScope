// node tools/tests/test_dev_track.mjs — développement revu de zéro (retour du 15 déc. au soir) : évaluations datées par
// domaine (âge de développement ou niveau), saisie rapide, évolution calculée d'une évaluation à la suivante (progresse,
// rattrape, ralentit, stagne, régresse) et corrigeable, jugement par domaine, anciens dossiers convertis sans perte,
// retrait par la corbeille. Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

// saisie rapide d'une case
const P = S.devParseCell;
assert.deepEqual(P('18'), { age: 18, level: '' });
assert.deepEqual(P('18 m'), { age: 18, level: '' });
assert.deepEqual(P('7,5 mois'), { age: 7.5, level: '' });
assert.deepEqual(P('2 a 6 m'), { age: 30, level: '' });
assert.deepEqual(P('3 ans'), { age: 36, level: '' });
assert.deepEqual(P('n'), { age: null, level: 'norm' });
assert.deepEqual(P('='), { age: null, level: 'norm' });
assert.deepEqual(P('M'), { age: null, level: 'moderate' });
assert.deepEqual(P('sévère'), { age: null, level: 'severe' });
assert.equal(P(''), null);
assert.equal(P('-'), null);
assert.equal(P('bof'), undefined, 'illisible');
assert.equal(S.devCellText({ age: 30 }), '2 a 6 m');
assert.equal(S.devCellText({ age: 14 }), '14 m');
assert.equal(S.devCellText({ age: null, level: 'mild' }, true), 'léger');
assert.equal(S.devCellText({ age: null, level: 'norm' }, true), 'à l’âge');

const d = S.newDossier({ pseudo: 'T' }),
  C = d.patient.clin;
assert.deepEqual(C.devTrack, [], 'nouveau dossier : liste vide créée par le modèle');
// enfant né en 2020-01 : âge réel en mois d'après une date
const born = Date.UTC(2020, 0, 15),
  ageAt = t => {
    const s = String(t),
      p = s.length === 4 ? s + '-07-01' : s.length === 7 ? s + '-15' : s;
    return (Date.parse(p + 'T12:00:00Z') - born) / 864e5 / 30.4375;
  };
// 8 consultations saisies après coup (dans le désordre), textes de saisie rapide
const E = [
  ['2021-01', { lang: '12', gross: '12', fine: 'n' }],
  ['2021-07', { lang: '17', gross: '18', fine: 'n' }],
  ['2022-01', { lang: '18', gross: '24', fine: 'l' }],
  ['2022-07', { lang: '12', gross: '29', fine: 'l' }],
  ['2023-01', { lang: '20', gross: '36', fine: 'm' }],
  ['2023-07', { lang: '30', gross: '38', fine: 'm' }],
  ['2024-01', { lang: '31', gross: '39' }],
  ['2024-07', { lang: '40', gross: '40' }],
];
for (const [date, dom] of E.slice().reverse()) S.addDevPoint(C, { date, dom, source: 'consult' });
assert.equal(C.devTrack.length, 8);
const T = S.devAssess(C, ageAt);
assert.deepEqual(
  T.lang.map(p => p.calc),
  ['', 'up', 'flat', 'down', 'catchup', 'catchup', 'flat', 'up'],
  'langage : progresse, stagne, régresse, rattrape (deux fois), stagne, reprend — ' + T.lang.map(p => p.calc)
);
assert.deepEqual(
  T.gross.map(p => p.calc),
  ['', 'up', 'up', 'up', 'up', 'slow', 'flat', 'flat'],
  'motricité globale : ralentit puis stagne — ' + T.gross.map(p => p.calc)
);
assert.deepEqual(
  T.fine.map(p => p.calc),
  ['', 'up', 'slow', 'up', 'slow', 'up'],
  'niveaux : plus mauvais = ralentit'
);
assert.ok(
  T.fine[2].est && Math.abs(T.fine[2].y - ageAt('2022-01') * 0.77) < 0.1,
  'âge tiré d’un niveau (QD indicatif)'
);
assert.ok(
  T.lang.every(p => !p.manual),
  'rien de corrigé'
);
// correction d'une évolution, puis retour au calcul
const x6 = C.devTrack.find(x => x.date === '2023-07');
S.setDevCell(x6, 'gross', 'trend', 'up');
let T2 = S.devAssess(C, ageAt);
const g6 = T2.gross.find(p => p.id === x6.id);
assert.ok(g6.manual && g6.trend === 'up' && g6.calc === 'slow' && !g6.auto, 'correction gardée, calcul montré à côté');
S.setDevCell(x6, 'gross', 'trend', '');
assert.ok(!S.devAssess(C, ageAt).gross.find(p => p.id === x6.id).manual);
// jugement par domaine
const SUM = S.devSummary(C, ageAt);
assert.equal(SUM.gross.trend, 'flat');
assert.equal(SUM.gross.since, '2023-07', 'stagne depuis l’évaluation d’avant le premier arrêt');
assert.ok(/stagne depuis 07\/2023 \(QD \d+ → \d+ %\)/.test(SUM.gross.text), SUM.gross.text);
assert.ok(/retard modéré/.test(SUM.fine.text), SUM.fine.text);
assert.deepEqual(
  S.devConcerns(C, ageAt).map(c => c.k),
  ['gross']
);
// sans date de naissance : les âges dits se comparent quand même (pas de quotient)
const T3 = S.devAssess(C);
assert.deepEqual(T3.lang.map(p => p.calc).slice(0, 4), ['', 'up', 'flat', 'down']);
assert.ok(T3.lang.every(p => p.x == null));
// case : texte, niveau, retrait
const x1 = C.devTrack.find(x => x.date === '2021-01');
assert.deepEqual(S.setDevCell(x1, 'cog', 'text', '2 a'), { age: 24, level: '', trend: '' });
assert.deepEqual(S.setDevCell(x1, 'cog', 'text', 's'), { age: null, level: 'severe', trend: '' });
assert.equal(S.setDevCell(x1, 'cog', 'text', 'n’importe'), undefined, 'illisible : rien de changé');
assert.deepEqual(x1.dom.cog, { age: null, level: 'severe', trend: '' });
assert.equal(S.setDevCell(x1, 'cog', 'text', ''), null);
assert.ok(!('cog' in x1.dom), 'case vide retirée');
assert.equal(S.setDevCell(x1, 'nimporte', 'age', 3), null, 'domaine inconnu refusé');
const txt = S.devTrackText(C, null, ageAt);
assert.ok(/langage : 12 m \(2021-01\) → 17 m \(2021-07\), progresse/.test(txt), txt);
// retrait d'une évaluation : corbeille du dossier, restaurée
const n0 = C.devTrack.length,
  e = S.discard(d, { kind: 'devEval', list: 'patient.clin.devTrack', item: x1 });
assert.ok(e && C.devTrack.length === n0 - 1, 'évaluation dans la corbeille');
S.restoreTrash(d, e.id);
assert.equal(C.devTrack.length, n0, 'évaluation restaurée');
// anciens dossiers : champ absent ; cases d'avant (évolution dite, « à l'âge » `norm`) ; évaluations en texte daté
const old = JSON.parse(JSON.stringify(d));
delete old.patient.clin.devTrack;
let n = S.normalize(old);
assert.deepEqual(n.patient.clin.devTrack, []);
const bad = JSON.parse(JSON.stringify(d));
bad.patient.clin.devTrack = [
  {
    id: 'DVx',
    date: 2024,
    dom: { lang: { age: -2, trend: 'zz' }, cog: { age: '6', trend: 'up' }, gross: { norm: true }, xx: { age: 3 } },
  },
  null,
];
bad.patient.clin.devEvals = [{ id: 'EVa', date: '2022-03', text: 'Brunet-Lézine : QD global 72' }, { text: '' }];
n = S.normalize(bad);
assert.deepEqual(n.patient.clin.devTrack, [
  {
    id: 'DVx',
    date: '2024',
    source: '',
    note: '',
    dom: { gross: { age: null, level: 'norm', trend: '' }, cog: { age: 6, level: '', trend: 'up' } },
  },
  { id: 'EVa', date: '2022-03', source: 'bilan', note: 'Brunet-Lézine : QD global 72', dom: {} },
]);
assert.deepEqual(n.patient.clin.devEvals, [], 'évaluations en texte reprises une fois');
const again = JSON.stringify(S.normalize(n).patient.clin.devTrack);
assert.equal(again, JSON.stringify(n.patient.clin.devTrack), 'normalisation idempotente');
console.log('OK développement : évaluations datées, saisie rapide, évolution calculée et corrigée, anciens dossiers');
