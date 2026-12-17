// node tools/tests/test_feedback_edit.mjs — visionneuse des retours (retours du 16 déc.), partie sans DOM de feedback.js :
// champs modifiables validés (F.patch), état gardé dans le navigateur (localOf), plage de sélection (rangeIds), nom dans
// la corbeille (trashName). Données synthétiques.
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { fileURLToPath } from 'url';
const src = f => fileURLToPath(new URL('../../src/' + f, import.meta.url));
vm.runInThisContext(fs.readFileSync(src('feedback.js'), 'utf8'), { filename: 'feedback.js' });
const F = globalThis.SV.Feedback;

const r = F.build({ kind: 'bug', severity: 'annoy', text: 'Première ligne\nsuite', now: '2026-12-16T10:00:00' });
assert.equal(r.title, 'Première ligne');
// champ inconnu, valeurs hors liste : ignorés ; priorité bornée
let out = F.patch(
  r,
  { kind: 'zz', severity: 'block', status: 'xx', priority: 9, console: [], app: {} },
  '2026-12-16T11:00:00'
);
assert.deepEqual(Object.keys(out).sort(), ['edited', 'priority', 'severity']);
assert.equal(r.priority, 3);
assert.equal(r.kind, 'bug');
assert.equal(r.status, 'nouveau');
assert.equal(r.edited, new Date('2026-12-16T11:00:00').toISOString(), 'modifié daté');
// état, priorité, note seuls : pas « modifié »
const r2 = F.build({ text: 'x' });
out = F.patch(r2, { status: 'envoyer', priority: '2', note: 'à regrouper' });
assert.ok(!('edited' in out) && r2.status === 'envoyer' && r2.priority === 2 && r2.note === 'à regrouper');
// texte changé : le titre tiré de l'ancien texte suit ; un titre écrit à la main reste
out = F.patch(r, { text: '  Nouveau texte\nautre  ' });
assert.equal(r.text, 'Nouveau texte\nautre');
assert.equal(r.title, 'Nouveau texte');
F.patch(r, { title: 'Titre choisi' });
F.patch(r, { text: 'Encore autre chose' });
assert.equal(r.title, 'Titre choisi', 'titre écrit à la main gardé');
F.patch(r, { user: ' Testeur B ' });
assert.equal(r.user, 'Testeur B');
assert.equal(F.patch(r, { user: '   ' }).user, 'poste');
assert.deepEqual(F.patch(r, { kind: 'bug' }), {}, 'valeur inchangée : rien');
// état gardé dans le navigateur : champs modifiables, lot, suppression ; jamais le journal
r.deleted = '2026-12-16T12:00:00Z';
const L = F.localOf(r);
assert.ok(L.deleted && L.title === 'Titre choisi' && !('console' in L) && !('trail' in L) && !('app' in L));
// sélection par plage
const order = ['a', 'b', 'c', 'd', 'e'];
assert.deepEqual(F.rangeIds(order, 'b', 'd'), ['b', 'c', 'd']);
assert.deepEqual(F.rangeIds(order, 'e', 'c'), ['c', 'd', 'e']);
assert.deepEqual(F.rangeIds(order, 'zz', 'c'), ['c']);
assert.deepEqual(F.rangeIds(order, 'a', 'zz'), []);
// corbeille : nom du répertoire, sans écraser
assert.equal(F.trashName('retours/2026-12-16_100000_A_r1'), '2026-12-16_100000_A_r1');
assert.equal(F.trashName('retours/x/', ['x', 'x_2']), 'x_3');
assert.ok(F.EDITABLE.includes('expected') && !F.EDITABLE.includes('console'));
console.log('test_feedback_edit : tout est ok');
