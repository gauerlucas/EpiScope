// node tools/tests/test_shell.mjs — ligne v4 : cadre des vues (SV.Shell) — disposition par utilisateur et par poste.
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync('src/shell.js', 'utf8'));
const H = globalThis.SV.Shell;
// disposition d'origine : grand écran tout ouvert ; petit écran, panneaux d'analyse repliés, sauf quand ils sont la tâche
assert.deepEqual(H.preset('semioSeeg', 1920), { left: false, right: false, bottom: false });
assert.deepEqual(H.preset('semioSeeg', 1366), { left: false, right: true, bottom: false });
assert.deepEqual(
  H.preset('stim', 1366),
  { left: false, right: false, bottom: false },
  'stimulations : le panneau de droite est la tâche'
);
assert.deepEqual(H.zonesOf('stim'), ['right']);
assert.deepEqual(H.zonesOf('semio'), ['left', 'right', 'bottom']);
// gardée par utilisateur et par poste
let st = {};
assert.deepEqual(H.arrangement(st, 'LG', 'semioSeeg', 1920), { left: false, right: false, bottom: false, own: false });
st = H.fold(st, 'LG', 'semioSeeg', 'left', true, 1920);
st = H.fold(st, 'LG', 'semioSeeg', 'bottom', null, 1920);
assert.deepEqual(H.arrangement(st, 'LG', 'semioSeeg', 1920), { left: true, right: false, bottom: true, own: true });
assert.equal(H.arrangement(st, 'LG', 'stim', 1920).own, false, 'un autre poste garde sa disposition');
assert.equal(H.arrangement(st, 'AB', 'semioSeeg', 1920).own, false, 'un autre utilisateur garde la sienne');
assert.deepEqual(
  H.arrangement(JSON.parse(JSON.stringify(st)), 'LG', 'semioSeeg', 1366),
  { left: true, right: false, bottom: true, own: true },
  'disposition gardée : la même sur un autre écran'
);
// revenir à la disposition d'origine : par le bouton, ou en redéfaisant ses replis
st = H.fold(st, 'LG', 'semioSeeg', 'left', false, 1920);
st = H.fold(st, 'LG', 'semioSeeg', 'bottom', false, 1920);
assert.equal(H.arrangement(st, 'LG', 'semioSeeg', 1920).own, false);
assert.deepEqual(st.users.LG, {});
st = H.fold(st, 'LG', 'semioSeeg', 'right', false, 1366);
assert.deepEqual(
  H.arrangement(st, 'LG', 'semioSeeg', 1366),
  { left: false, right: false, bottom: false, own: true },
  'petit écran : panneaux rouverts, gardé'
);
st = H.reset(st, 'LG', 'semioSeeg');
assert.deepEqual(H.arrangement(st, 'LG', 'semioSeeg', 1366), { left: false, right: true, bottom: false, own: false });
assert.deepEqual(H.fold({}, '', '', 'ailleurs', true, 1920), {}, 'zone inconnue : rien');
console.log('OK cadre des vues');
