// node tools/tests/test_edit_trust.mjs — ligne v4 : portées de modification (S.edit, garde) et marques de confiance (SV.Trust).
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['provenance.js', ...STORE_SRC, 'trust.js']) vm.runInThisContext(fs.readFileSync('src/' + f, 'utf8'));
const S = globalThis.SV.Store,
  T = globalThis.SV.Trust,
  P = globalThis.SV.Prov;
// ================================================================ portées de modification
{
  const d = S.newDossier({ pseudo: 'PORTEES' }),
    ex = S.addExploration(d, { kind: 'seeg' });
  S.editDev(true);
  S.editReset(d);
  const j0 = d.journal.length;
  const r = S.edit(d, { kind: 'exploration', id: ex.id, text: 'centre renseigné' }, () => {
    ex.center = 'Centre synthétique';
    return 42;
  });
  assert.equal(r, 42);
  assert.ok(
    d.journal.length >= j0 && /centre renseigné/.test(JSON.stringify(d.journal[d.journal.length - 1])),
    'une ligne de journal par portée'
  );
  assert.equal(S.undeclaredEdits().length, 0);
  // portées emboîtées : une seule compte ; log: false → pas de ligne
  S.edit(d, { kind: 'patient', id: '', text: 'deux champs' }, () => {
    ex.notes = 'a';
    S.edit(d, { kind: 'x', text: 'dedans' }, () => {
      ex.label = 'SEEG A';
    });
  });
  S.edit(d, { kind: 'exploration', id: ex.id, text: 'sans journal', log: false }, () => {
    ex.notes = 'b';
  });
  assert.ok(
    /deux champs/.test(JSON.stringify(d.journal[d.journal.length - 1])) &&
      !/sans journal|dedans/.test(JSON.stringify(d.journal)),
    'la portée la plus large écrit sa ligne ; log: false n’en écrit pas'
  );
  let L = S.editTake(d);
  assert.deepEqual(
    L.map(e => e.text),
    ['centre renseigné', 'deux champs', 'sans journal']
  );
  assert.equal(S.editTake(d).length, 0);
  // déclaration après coup (touch d'avant) : acceptée, marquée
  ex.status = 'done';
  S.declare(d, { kind: 'exploration', id: ex.id, text: 'statut' });
  assert.deepEqual(
    S.editTake(d).map(e => [e.text, !!e.declared]),
    [['statut', true]]
  );
  assert.equal(S.undeclaredEdits().length, 0);
  // écriture hors portée : relevée à l'entrée de la portée suivante, avec le chemin ; rien n'est bloqué
  ex.center = 'écrit en douce';
  S.edit(d, { kind: 'exploration', id: ex.id, text: 'suite' }, () => {
    ex.notes = 'c';
  });
  const U = S.undeclaredEdits();
  assert.equal(U.length, 1);
  assert.deepEqual(U[0].paths, ['explorations[0].center']);
  assert.ok(/suite/.test(U[0].where));
  assert.equal(ex.notes, 'c');
  // le journal et l'état d'affichage ne comptent pas comme des écritures du dossier
  S.log(d, 'edit', 'x', '', 'ligne seule');
  d.ui = Object.assign({}, d.ui, { lastCtx: { explorationId: ex.id } });
  assert.equal(S.guardCheck(d, 'contrôle'), true);
  assert.equal(S.undeclaredEdits().length, 1);
  // une erreur dans la portée la referme
  assert.throws(() =>
    S.edit(d, { text: 'casse' }, () => {
      throw new Error('x');
    })
  );
  S.edit(d, { kind: 'x', text: 'après' }, () => {});
  assert.deepEqual(
    S.editTake(d).map(e => e.text),
    ['suite', 'après']
  );
  S.editDev(false);
  ex.center = 'sans garde';
  S.edit(d, { text: 'garde éteinte' }, () => {});
  assert.equal(S.undeclaredEdits().length, 1, 'hors mode développement : aucun relevé, aucun coût');
}
// ================================================================ marques de confiance
// ---- niveau des méthodes : tout le registre est classé, rien n'est « vérifiée » sans test de comparaison
for (const [k, m] of Object.entries(P.METHODS))
  if (k !== 'import') {
    assert.ok(m.level in T.LEVEL, 'niveau de ' + k);
    assert.ok(m.levelWhy, 'motif du niveau de ' + k);
    assert.notEqual(
      m.level,
      'verified',
      k + ' : « vérifiée » demande un test de comparaison avec la référence dans le dépôt'
    );
  }
assert.equal(T.methodLevel('import'), null);
assert.equal(T.of.method('em').level, 'variant');
assert.ok(/variante EpiScope/.test(T.chip(T.of.method('em'))) && !/tm-check|tm-stale/.test(T.chip(T.of.method('em'))));
{
  const d = S.newDossier({ pseudo: 'CONFIANCE' }),
    ex = S.addExploration(d, { kind: 'seeg' }),
    t1 = S.addImaging(d, { modality: 'T1', ref: true });
  const real = o =>
    Object.assign(
      {
        contacts: [
          [0, 0, 0],
          [3.5, 0, 0],
        ],
        n: 2,
        source: 'ct',
        refId: t1.id,
      },
      o
    );
  ex.electrodes = [
    { id: 'e1', name: 'A’', auto: true },
    { id: 'e2', name: 'B’' },
    { id: 'e3', name: 'C’', real: real({}) },
    { id: 'e4', name: 'D’', real: real({ status: 'ok', checked: true }) },
    { id: 'e5', name: 'E’', real: real({ status: 'fix' }) },
    { id: 'e6', name: 'F’', real: real({ source: 'manual' }) },
    { id: 'e7', name: 'G’', real: real({ status: 'ok', refId: 'autre' }) },
  ];
  const M = ex.electrodes.map(e => T.of.electrode(d, ex, e));
  assert.deepEqual(
    M.map(m => [m.status, m.evidence]),
    [
      ['auto', 'atlas'],
      [null, 'atlas'],
      ['auto', 'measured'],
      ['validated', 'measured'],
      ['check', 'measured'],
      ['check', 'measured'],
      ['stale', 'measured'],
    ],
    'électrodes : prévue proposée, prévue saisie, détectée, vérifiée, à corriger, à la main, autre référence'
  );
  // régions des plots
  S.stampContactRegions(
    d,
    ex.electrodes[3],
    [
      { code: 145, name: 'Hippocampe' },
      { code: 200, name: 'SB' },
    ],
    {}
  );
  assert.deepEqual(
    [T.of.regions(d, ex.electrodes[3]).status, T.of.regions(d, ex.electrodes[3]).evidence],
    ['auto', 'measured']
  );
  ex.electrodes[3].real.contacts.push([7, 0, 0]);
  assert.equal(T.of.regions(d, ex.electrodes[3]).status, 'check', 'un plot de plus : régions à recalculer');
  assert.equal(T.of.regions(d, ex.electrodes[0]).status, null);
  // jeux d'analyses : d'après l'état de provenance
  const q = { id: 'q1', name: 'EI crise 1', method: 'ei', values: {} };
  assert.deepEqual(
    [
      T.of.quant(d, q, { state: 'current', reasons: [], r: { method: 'ei' } }).status,
      T.of.quant(d, q, { state: 'stale', reasons: ['le montage a changé'], r: { method: 'ei' } }).status,
      T.of.quant(d, q, { state: 'current', reasons: [], r: { method: 'em' } }).level,
      T.of.quant(d, { id: 'q2', name: 'saisi', values: {} }, { state: 'none', reasons: [] }).status,
    ],
    ['check', 'stale', 'variant', null]
  );
  // recalage
  assert.deepEqual(
    [
      T.of.registration(d, null, {
        label: 'recalée',
        ref: true,
        validated: true,
        kind: 'rigid',
        obj: { validatedBy: 'LG', validatedAt: '2026-11-30T10:00:00Z' },
      }).status,
      T.of.registration(d, null, { label: 'recalée', ref: true, validated: false, kind: 'rigid', obj: {} }).status,
      T.of.registration(d, null, { label: 'recalée', ref: false, validated: true, kind: 'rigid', obj: {} }).status,
    ],
    ['validated', 'check', 'stale']
  );
  // compte d'un écran et mention
  ex.quant = [q];
  const all = T.ofExploration(d, ex),
    su = T.sum(all);
  assert.deepEqual(
    [su.stale, su.check, su.auto, su.validated],
    [1, 4, 2, 1],
    'périmé : G’ ; à vérifier : E’, F’, régions de D’, jeu EI ; automatique : A’, C’ ; validé : D’'
  );
  const note = T.note(su);
  assert.ok(/1 périmé</.test(note) && /4 à vérifier/.test(note) && /G’/.test(note));
  assert.equal(T.note(T.sum([])), '');
  const chip = T.chip(M[3]);
  assert.ok(/tm-validated[^>]*>validé</.test(chip) && /mesuré/.test(chip));
  assert.deepEqual(T.columns(M[6]), { status: 'stale', evidence: 'measured', method_level: '' });
  assert.equal(T.of.ilae().status, 'auto');
}
console.log('OK portées de modification et marques de confiance');
