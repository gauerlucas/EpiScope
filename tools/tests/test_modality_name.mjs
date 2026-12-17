// Nom libre d'une image (ASL, TEP-DOPA, DTI faisceau pyramidal…) : champ du modèle, libellé affiché, libellé de l'image refait,
// suggestions, séquences reconnues à l'import. node tools/tests/test_modality_name.mjs
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['core', 'provenance', ...STORE_SRC.map(x => x.slice(0, -3)), 'bids'])
  vm.runInThisContext(fs.readFileSync(`src/${f}.js`, 'utf8'));
const S = globalThis.SV.Store,
  B = globalThis.SV.BIDS,
  d = S.newDossier({ pseudo: 'MOD' });
const t1 = S.addImaging(d, {
  modality: 'T1',
  date: '2024-01-10',
  label: B.imagingLabel({ modality: 'T1', timepoint: 'preop', date: '2024-01-10' }),
});
assert.equal(t1.modalityName, '', 'champ créé par le modèle');
assert.equal(S.modalityText(t1), 'T1');
const asl = S.addImaging(d, {
  modality: 'other',
  date: '2024-01-10',
  label: B.imagingLabel({ modality: 'other', timepoint: 'preop', date: '2024-01-10' }),
});
assert.equal(S.modalityText(asl), 'Autre');
S.setImagingField(asl, 'modalityName', '  DTI   faisceau pyramidal ');
assert.equal(asl.modalityName, 'DTI faisceau pyramidal', 'nom nettoyé');
assert.equal(S.modalityText(asl), 'DTI faisceau pyramidal');
assert.equal(
  asl.label,
  'DTI faisceau pyramidal · preop · 2024-01-10',
  'libellé composé par l’application : refait avec le nom'
);
const pet = S.addImaging(d, { modality: 'PET', date: '2024-02-01', label: 'TEP du service' });
S.setImagingField(pet, 'modalityName', 'TEP-DOPA');
assert.equal(pet.modality, 'PET', 'le type reste TEP : ses outils aussi');
assert.equal(S.modalityText(pet), 'TEP-DOPA');
assert.equal(pet.label, 'TEP du service', 'libellé écrit par l’utilisateur : gardé');
S.setImagingField(asl, 'date', '2024-03-05');
assert.equal(asl.label, 'DTI faisceau pyramidal · preop · 2024-03-05');
S.setImagingField(asl, 'modalityName', '');
assert.equal(asl.label, 'other · preop · 2024-03-05');
assert.equal(S.modalityText(asl), 'Autre');
S.setImagingField(asl, 'modalityName', 'ASL');
const N = S.modalityNames(d);
assert.deepEqual(N.slice(0, 2), ['ASL', 'TEP-DOPA'], 'noms du dossier d’abord');
assert.ok(N.includes('SWI') && N.filter(x => x === 'ASL').length === 1, 'puis les noms usuels, sans doublon');
assert.deepEqual(S.modalityGuess('sub01_pcasl_2024'), { modality: 'other', modalityName: 'ASL' });
assert.deepEqual(S.modalityGuess('pet_fdopa_brain'), { modality: 'PET', modalityName: 'TEP-DOPA' });
assert.equal(S.modalityGuess('t1_mprage_sag'), null);
assert.equal(S.modalityGuess('ep2d_dti_30dir').modalityName, 'DTI');
// ancien dossier : champ créé à la lecture ; le nom survit à l'aller-retour
const raw = JSON.parse(JSON.stringify(S.recordOf ? S.recordOf(d) : d));
for (const im of raw.imaging) if (im.id === t1.id) delete im.modalityName;
const d2 = S.normalize(raw);
assert.equal(d2.imaging.find(x => x.id === t1.id).modalityName, '');
assert.equal(S.modalityText(d2.imaging.find(x => x.id === pet.id)), 'TEP-DOPA');
console.log('OK nom libre d’une image');
