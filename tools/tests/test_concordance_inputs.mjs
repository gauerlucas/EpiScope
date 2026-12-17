// node tools/tests/test_concordance_inputs.mjs — v2.2.0 : données de la phase 1 et des bilans pour le tableau de concordance
// (cartes 10-20 → systèmes, localisation d'un bilan : suggestion d'après le texte, normalisation)
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

// ---------------------------------------------------------------- carte 10-20 → systèmes
const m = S.eegMapSystems({ C4: 2, T4: 1, F8: 1, P4: 1 });
assert.equal(m['central:R'].v, 2, 'C4 (++) : central droit, principal');
assert.equal(m['premotor:R'].v, 1, 'C4 : prémoteur, voisin, plafonné à 1');
assert.deepEqual(m['lateral_temporal:R'].els.sort(), ['F8', 'T4']);
assert.ok(!Object.keys(m).some(k => k.endsWith(':L')), 'électrodes paires : côté droit seulement');
const z = S.eegMapSystems({ Cz: 3 });
assert.ok(z['central:L'] && z['central:R'] && z['central:L'].v === 3, 'électrode médiane : les deux côtés');
assert.deepEqual(S.eegMapSystems({ Fp1: 0, X9: 2 }), {}, 'valeur nulle, électrode inconnue : rien');
assert.ok(S.eegMapSystems({ Fp1: 1 })['orbitofrontal:L'], 'Fp1 : orbitofrontal gauche (préfixe Fp)');

// ---------------------------------------------------------------- localisation d'un bilan : suggestion d'après le texte
const sug = c => S.examLocSuggest({ conclusion: c });
assert.deepEqual(sug('Hypersignal T2 AMS droite'), ['premotor'], 'AMS → prémoteur (et T2 n’est pas une région)');
assert.deepEqual(sug('Sclérose hippocampique gauche'), ['mesial_temporal']);
assert.deepEqual(sug('Hypométabolisme temporal droit'), ['lateral_temporal'], '« temporal » sans précision → latéral');
assert.deepEqual(sug('Dysplasie du fond du sillon frontal supérieur, opercule'), [
  'insulo_opercular',
  'prefrontal_lateral',
]);
assert.deepEqual(sug('Lésion pariétale inférieure et précunéus'), ['parietal_lateral', 'posterior_medial']);
assert.deepEqual(sug(''), []);
assert.deepEqual(
  S.examLocSuggest({ domains: { memory: 'déficit de la mémoire verbale, profil temporal interne' } }),
  ['mesial_temporal'],
  'domaines de la neuropsychologie lus'
);

// ---------------------------------------------------------------- champ x.loc : création et anciens dossiers
const d = S.newDossier({ pseudo: 'T' }),
  x = S.addExam(d, { kind: 'mri', conclusion: 'AMS droite', side: 'R' });
assert.deepEqual(x.loc, [], 'nouveau bilan : localisation vide (la suggestion n’est jamais appliquée seule)');
const old = JSON.parse(JSON.stringify(d));
delete old.exams[0].loc;
old.exams.push({ id: 'X2', kind: 'pet', loc: ['premotor', 'nimporte', 3] });
const n = S.normalize(old);
assert.deepEqual(n.exams[0].loc, []);
assert.deepEqual(n.exams[1].loc, ['premotor'], 'valeurs inconnues retirées');
assert.equal(Object.keys(S.V.systems).length, 12);
// ---------------------------------------------------------------- plusieurs régions, chacune son côté ; hémisphérique (14 décembre)
const y = {
  loc: ['parietal_lateral', 'lateral_temporal', 'bidon'],
  side: 'R',
  locSide: { lateral_temporal: 'L', bidon: 'L', occipital: 'X' },
};
S.normalizeExamLoc(y);
assert.deepEqual(y.loc, ['parietal_lateral', 'lateral_temporal']);
assert.deepEqual(y.locSide, { lateral_temporal: 'L' }, 'côtés propres des seules régions gardées');
const ys = S.examLocSites(y);
assert.deepEqual(
  ys.map(s => [s.k, s.sides.join(''), s.own]),
  [
    ['parietal_lateral', 'R', true],
    ['lateral_temporal', 'L', true],
  ]
);
assert.deepEqual(
  S.examLocSites({ loc: ['central'], side: 'N' })[0].sides,
  ['L', 'R'],
  'sans côté : les deux, en faveur'
);
assert.equal(S.examLocSideCycle(y, 'parietal_lateral'), 'B', 'droite (du bilan) → des deux côtés');
assert.equal(S.examLocSideCycle(y, 'parietal_lateral'), 'L');
const h = S.examLocSites({ loc: ['hemi'], locSide: { hemi: 'L' } });
assert.equal(h.length, 12, 'hémisphérique : tous les systèmes du côté');
assert.ok(h.every(s => s.hemi && s.sides.join('') === 'L'));
assert.ok(S.examLocSuggest({ conclusion: 'déficit hémisphérique gauche' }).includes('hemi'));
const n2 = S.normalize({
  ...JSON.parse(JSON.stringify(d)),
  exams: [{ id: 'X3', kind: 'neuropsy', loc: ['hemi'], locSide: {} }],
});
assert.deepEqual(n2.exams[0].loc, ['hemi']);
assert.ok(!('locSide' in n2.exams[0]), 'pas de côté propre : champ absent');
console.log('OK concordance_inputs');
