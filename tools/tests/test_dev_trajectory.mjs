// node tools/tests/test_dev_trajectory.mjs — retour du 15 décembre : trajectoire développementale par domaine (étapes et
// cotations sur un même graphique), étapes « acquises, âge non connu », cotation « à l'âge ». Données synthétiques.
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

// étapes : nettoyage (âge connu, non acquise, constatée acquise), anciennes entrées gardées
assert.deepEqual(S.cleanMilestone({ months: 54, no: false }), { months: 54, no: false });
assert.deepEqual(S.cleanMilestone({ months: '', no: false, seen: '2026-12' }), {
  months: '',
  no: false,
  seen: '2026-12',
});
assert.deepEqual(
  S.cleanMilestone({ months: 12, seen: '2026-12' }),
  { months: 12, no: false },
  'âge connu : constat inutile'
);
assert.equal(S.cleanMilestone({ months: '', no: false }), null, 'étape vide');
assert.equal(S.cleanMilestone({ months: '', seen: 'hier' }), null, 'date illisible');

const d = S.newDossier({ pseudo: 'T' }),
  C = d.patient.clin;
C.milestones = { walk: { months: 54, no: false }, sit: { months: 11, no: false }, junk: { months: '', no: false } };
S.setMilestoneSeen(C, 'run', '2026-12');
S.setMilestoneSeen(C, 'hop', '2026-12');
S.normalize(d);
assert.ok(!C.milestones.junk, 'étape vide retirée à la normalisation');
assert.equal(C.milestones.run.seen, '2026-12');
S.setMilestoneSeen(C, 'hop', '');
assert.ok(!C.milestones.hop, 'constat retiré');
S.setMilestoneSeen(C, 'hop', '2026-12');

// évaluation « à l'âge » (niveau `norm`) ; « à l'âge » d'avant (`norm: true`) relu comme ce niveau
const x = S.addDevPoint(C, { date: '2026-12', dom: { gross: { norm: true }, lang: { age: 60 } } });
assert.deepEqual(x.dom.gross, { age: null, level: 'norm', trend: '' });
assert.deepEqual(S.setDevCell(x, 'fine', 'norm', true), { age: null, level: 'norm', trend: '' });
assert.deepEqual(S.setDevCell(x, 'fine', 'norm', false), null, 'constat retiré : case vide');
assert.equal(S.devTrajectory(C).gross[0].level, 'norm');
S.addDevPoint(C, { date: '2026-12', dom: { fine: 'm' } });

// points : enfant né en 2018-11 (âge réel en mois d'après une date)
const born = Date.UTC(2018, 10, 15),
  ageAt = t => {
    const s = String(t),
      p = s.length === 4 ? s + '-07-01' : s.length === 7 ? s + '-15' : s;
    return (Date.parse(p + 'T12:00:00Z') - born) / 864e5 / 30.4375;
  };
const PT = G.devPoints(C, ageAt);
const gross = PT.gross.map(p => p.kind);
assert.deepEqual(gross, ['ms', 'ms', 'seen', 'norm'], 'motricité : assis, marche, constat, à l’âge — par âge réel');
const walk = PT.gross[1];
assert.equal(walk.x, 54);
assert.equal(walk.y, 12, 'marche : âge habituel (médiane OMS)');
assert.ok(walk.late, 'marche à 54 mois : tardive');
const seen = PT.gross[2];
assert.ok(seen.min, 'constat : borne basse');
assert.equal(seen.y, 60, 'constat : l’étape la plus avancée de la date (cloche-pied, 60 mois)');
const nrm = PT.gross[3];
assert.ok(Math.abs(nrm.x - nrm.y) < 1e-9 && nrm.x > 90, 'à l’âge : sur la diagonale, vers 8 ans');
assert.equal(PT.lang[0].kind, 'cot');
assert.equal(PT.lang[0].y, 60);
assert.equal(PT.fine[0].kind, 'lvl', 'retard modéré : âge tiré du niveau');
assert.ok(Math.abs(PT.fine[0].y - PT.fine[0].x * 0.6) < 0.1);
assert.ok(!PT.cog, 'domaine sans rien : absent');
assert.equal(G.devAges(C.milestones).gross, 60, 'âge de développement indicatif : les constats comptent');
console.log('test_dev_trajectory : ok');
