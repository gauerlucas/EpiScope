// node tools/tests/test_quick_seizures.mjs — saisie rapide des crises d'une SEEG (audit P34) : heure tapée seule, jour
// de la crise précédente (lendemain après minuit), « J3 », « JJ/MM » ; crise « comme » une autre ; décharge infraclinique.
// Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

const R = { start: '2026-04-06', last: '2026-04-08T23:40' };
assert.equal(S.quickWhen('23:55', R), '2026-04-08T23:55', 'même jour que la précédente');
assert.equal(S.quickWhen('0012', R), '2026-04-09T00:12', 'après minuit : lendemain');
assert.equal(S.quickWhen('7h05', R), '2026-04-09T07:05', '« 7h05 »');
assert.equal(S.quickWhen('23:41:30', R), '2026-04-08T23:41:30', 'secondes gardées');
assert.equal(S.quickWhen('J3 14:32', R), '2026-04-08T14:32', '3e jour du séjour');
assert.equal(S.quickWhen('12/04 14:32', R), '2026-04-12T14:32', 'jour et mois, année du séjour');
assert.equal(S.quickWhen('12/04/2025 14:32', R), '2025-04-12T14:32', 'date complète');
assert.equal(S.quickWhen('14:32', { start: '2026-04-06' }), '2026-04-06T14:32', 'première crise : jour du début');
for (const bad of ['', '25:00', '14:61', 'demain 14:00', 'J0 10:00', '31/13 10:00'])
  assert.equal(S.quickWhen(bad, R), null, 'refusé : ' + bad);

const d = S.newDossier({ pseudo: 'Q' }),
  ex = S.addExploration(d, { kind: 'seeg', start: '2026-04-06' }),
  a = S.addSeizure(d, ex.id, { datetime: '2026-04-07T10:00', habitual: 'yes' });
a.events = [
  { id: 1, sign_id: 's1', t: 0 },
  { id: 2, sign_id: 's2', t: 5 },
];
a.typeId = 'T1';
const b = S.addSeizureLike(d, ex.id, { datetime: '2026-04-07T10:20', like: a.id });
assert.equal(b.label, 'Crise 2');
assert.equal(b.events.length, 2, 'sémiologie reprise');
assert.equal(b.typeId, 'T1', 'type repris');
assert.equal(b.habitual, 'yes', 'habituelle reprise');
assert.equal(b.semioFrom, a.id);
const c = S.addSeizureLike(d, ex.id, { datetime: '2026-04-07T11:00', clinical: 'subclinical' });
assert.equal(c.clinical, 'subclinical');
assert.equal(c.events.length, 0);
assert.equal(c.habitual, '?');
// ancien dossier : valeur inconnue effacée, champ absent laissé absent
const e = JSON.parse(JSON.stringify(d));
e.seizures[0].clinical = 'xx';
S.normalize(e);
assert.equal(e.seizures[0].clinical, '');
assert.ok(!('clinical' in e.seizures[1]));
console.log('OK saisie rapide des crises');
