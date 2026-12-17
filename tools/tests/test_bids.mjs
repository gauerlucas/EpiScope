// node tools/tests/test_bids.mjs — v1.1.0 : noms de fichiers BIDS (bids.js) ; données synthétiques
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
vm.runInThisContext(fs.readFileSync('src/bids.js', 'utf8'));
const S = globalThis.SV.Store,
  B = globalThis.SV.BIDS;

assert.equal(B.label('sé-ance 1_x'), 'seance1x');
assert.equal(
  B.name({ run: 3, sub: 'HFAR0007', task: 'seizure', ses: 'seeg1', suffix: 'ieeg', ext: 'edf' }),
  'sub-HFAR0007_ses-seeg1_task-seizure_run-03_ieeg.edf',
  'ordre des entités, run sur 2 chiffres'
);
assert.equal(
  B.name({ sub: 'A', ses: '', desc: 'EI', space: 'MNI152NLin2009cAsym', suffix: 'stats', ext: '.tsv' }),
  'sub-A_space-MNI152NLin2009cAsym_desc-EI_stats.tsv',
  'entités vides omises'
);
const p = B.parse('ieeg/R1/sub-HFAR0007_ses-seeg1_task-seizure_run-03_ieeg.vhdr');
assert.deepEqual(p, { sub: 'HFAR0007', ses: 'seeg1', task: 'seizure', run: '03', suffix: 'ieeg', ext: '.vhdr' });
assert.ok(B.parse('sub-01_T1w.nii.gz').ext === '.nii.gz');
assert.ok(!B.isBids('EXPORT 2025 crise.edf'));
assert.ok(!B.isBids('patient_x.edf'));

// dossier synthétique : deux SEEG, un scalp, tracés aux noms d'origine
const d = S.newDossier({ pseudo: 'ESSAI' });
d.subject = S.makeSubject('HFAR', 7, 4);
const ph = S.addExploration(d, { kind: 'phase1', start: '2024-01-01' }),
  s2 = S.addExploration(d, { kind: 'seeg', start: '2025-09-01' }),
  s1 = S.addExploration(d, { kind: 'seeg', start: '2025-03-01' });
assert.equal(B.sesOf(d, ph), 'scalp1');
assert.equal(B.sesOf(d, s1), 'seeg1');
assert.equal(B.sesOf(d, s2), 'seeg2', 'rang par date de début');
assert.equal(B.subOf(d), 'HFAR0007');
assert.ok(/^X[A-Za-z0-9]+$/.test(B.subOf({ id: 'D_ab-12' })), 'sans code : repère tiré de l’identifiant interne');
s1.recordings = [
  {
    id: 'R1',
    kind: 'ictal',
    startDate: '2025-03-02',
    startTime: '22:03:43',
    title: 'Origine 1',
    files: { edf: 'ieeg/R1/Origine 1.edf' },
  },
  {
    id: 'R2',
    kind: 'ictal',
    title: 'Origine 2',
    files: {
      vhdr: 'ieeg/R2/o2.vhdr',
      vmrk: 'ieeg/R2/o2.vmrk',
      eeg: 'ieeg/R2/o2.eeg',
      channels: 'ieeg/R2/o2_channels.tsv',
    },
  },
  {
    id: 'R3',
    kind: 'inter',
    title: 'Nuit',
    files: { edf: 'ses-seeg1/ieeg/sub-HFAR0007_ses-seeg1_task-interictal_run-01_ieeg.edf' },
  },
];
ph.recordings = [{ id: 'R4', kind: 'ictal', title: 'Scalp', files: { edf: 'ieeg/R4/x.BDF' } }];
assert.equal(B.taskOf(s1.recordings[0]), 'seizure');
assert.equal(B.runOf(s1, s1.recordings[1]), 2);
assert.equal(B.runOf(s1, { id: 'Rnew', kind: 'inter' }), 2, 'nouveau tracé : run suivant');
assert.equal(
  B.runOf(
    {
      recordings: [
        { id: 'a', kind: 'ictal', files: { edf: 'ses-seeg1/ieeg/sub-X_ses-seeg1_task-seizure_run-05_ieeg.edf' } },
      ],
    },
    { id: 'b', kind: 'ictal' }
  ),
  6,
  'numéro jamais réutilisé'
);
assert.equal(B.runOf(s1, s1.recordings[2]), 1);
assert.equal(
  B.recPath(d, s1, s1.recordings[0], 'edf', 'Origine 1.edf'),
  'ses-seeg1/ieeg/sub-HFAR0007_ses-seeg1_task-seizure_run-01_ieeg.edf'
);
assert.equal(
  B.recPath(d, ph, ph.recordings[0], 'edf', 'x.BDF'),
  'ses-scalp1/eeg/sub-HFAR0007_ses-scalp1_task-seizure_run-01_eeg.bdf',
  'scalp : eeg, extension bdf'
);
assert.equal(
  B.recPath(d, s1, s1.recordings[1], 'channels'),
  'ses-seeg1/ieeg/sub-HFAR0007_ses-seeg1_task-seizure_run-02_channels.tsv'
);
assert.equal(B.recTitle(s1.recordings[0], 1), 'Crise · 02/03/2025 22:03 · run 01');

const plan = B.renamePlan(d);
assert.equal(plan.files.length, 6, 'R1 (1) + R2 (4) + R4 (1) ; R3 déjà BIDS');
assert.ok(!plan.files.some(f => f.recId === 'R3'));
const vh = plan.files.find(f => f.key === 'vhdr');
assert.deepEqual(vh.rewrite, {
  dataFile: 'sub-HFAR0007_ses-seeg1_task-seizure_run-02_ieeg.eeg',
  markerFile: 'sub-HFAR0007_ses-seeg1_task-seizure_run-02_ieeg.vmrk',
});
assert.deepEqual(
  plan.titles.map(t => t.id).sort(),
  ['R1', 'R2', 'R4'],
  'titres d’origine remplacés pour les tracés renommés'
);
assert.ok(
  plan.files.every(f => !/Origine|o2\b|x\.BDF/.test(f.to)),
  'aucun nom d’origine dans les noms cibles'
);

// en-tête BrainVision : octets latin-1 conservés
const hdr =
  'Brain Vision Data Exchange Header File Version 1.0\r\n[Common Infos]\r\nDataFile=Nom Origine.eeg\r\nMarkerFile=Nom Origine.vmrk\r\n[Channel Infos]\r\nCh1=A\xe91,,0.1,\xb5V\r\n';
const u = Uint8Array.from(hdr, c => c.charCodeAt(0)),
  out = B.vhdrRename(u, 'new_ieeg.eeg', 'new_ieeg.vmrk'),
  back = String.fromCharCode(...out);
assert.ok(
  back.includes('DataFile=new_ieeg.eeg\r\n') &&
    back.includes('MarkerFile=new_ieeg.vmrk\r\n') &&
    !back.includes('Origine')
);
assert.ok(back.includes('Ch1=A\xe91,,0.1,\xb5V'), 'caractères latin-1 intacts');

// imagerie
const im = S.addImaging(d, {
  modality: 'T1c',
  timepoint: 'preop',
  date: '2025-01-10',
  label: 'NOM_ORIGINE.nii.gz',
  source: 'NOM_ORIGINE.nii.gz',
});
assert.equal(B.imagingLabel(im), 'T1c · preop · 2025-01-10');
assert.equal(B.imagingPath(d, im), 'sub-HFAR0007/ses-preop/anat/sub-HFAR0007_ses-preop_ce-gadolinium_T1w.nii.gz');
assert.ok(B.renamePlan(d).titles.some(t => t.kind === 'imaging' && t.to === 'T1c · preop · 2025-01-10'));
// titres neutres : reprises de l'ancien titre corrigées partout
s1.quant = [{ id: 'q1', name: 'EI · Origine 1', source: 'EI · Origine 1 · cascade' }];
d.gallery.push({ id: 'G1', title: 'page Origine 1' });
d.results = [{ id: 'r1', name: 'EI · Origine 1', inputs: [{ type: 'recording', id: 'R1', title: 'Origine 1' }] }];
const pl2 = B.renamePlan(d),
  nt = B.applyTitles(d, pl2.titles);
for (const f of pl2.files) {
  const r = [].concat(...d.explorations.map(e => e.recordings || [])).find(x => x.id === f.recId);
  r.files[f.key] = f.to;
}
assert.ok(nt >= 8, 'titres et reprises : ' + nt);
assert.ok(
  !JSON.stringify(d).includes('Origine') && !JSON.stringify(d).includes('NOM_ORIGINE'),
  'plus aucun nom d’origine dans le dossier'
);
assert.equal(s1.quant[0].name, 'EI · Crise · 02/03/2025 22:03 · run 01');
assert.equal(im.source, 'NIfTI');
// en-tête EDF anonymisé (copie)
const H = new Uint8Array(512).fill(32);
const put = (o, t) => {
  for (let i = 0; i < t.length; i++) H[o + i] = t.charCodeAt(i);
};
put(0, '0');
put(8, 'MCH-0234567 F 02-MAY-1951 Nom_Fictif');
put(88, 'Startdate 02-JUN-2021 EMR123 TechX Machine');
put(168, '02.06.21');
H[300] = 7;
const A2 = B.edfAnon(H),
  hs = String.fromCharCode(...A2.subarray(0, 256));
assert.equal(hs.slice(8, 88).trim(), 'X X X X');
assert.equal(hs.slice(88, 168).trim(), 'Startdate 02-JUN-2021 X X X');
assert.equal(hs.slice(168, 176), '02.06.21', 'date de début gardée');
assert.equal(A2[300], 7, 'reste inchangé');
assert.ok(String.fromCharCode(...H.subarray(8, 30)).startsWith('MCH'), 'original intact');
// lot 6 (fin) : places BIDS des fichiers de données (images, images dérivées, captures, vidéos) — plan pur
{
  const S = SV.Store,
    d = S.newDossier({ pseudo: 'x' });
  d.subject = { label: 'HFAR0042' };
  const a = S.addImaging(d, { modality: 'T1', timepoint: 'preop', file: 'imaging/Ia.nii.gz' }),
    b = S.addImaging(d, { modality: 'T1', timepoint: 'preop', file: 'imaging/Ib.nii.gz' }),
    g = S.addImaging(d, { modality: 'T1c', timepoint: 'preop', file: 'imaging/Ig.nii.gz' });
  const pet = S.addImaging(d, {
      modality: 'PET',
      timepoint: 'preop',
      file: 'ses-preop/pet/sub-HFAR0042_ses-preop_pet.nii.gz',
    }),
    asym = S.addImaging(d, {
      modality: 'PET',
      timepoint: 'preop',
      file: 'imaging/Ix.nii.gz',
      derived: { kind: 'asym', from: pet.id },
    }),
    cav = S.addImaging(d, {
      modality: 'T1',
      timepoint: 'postop',
      file: 'imaging/Ic.nii.gz',
      derived: { kind: 'cavity', mask: true },
    });
  const cap = S.addGalleryItem(d, { file: 'gallery/G1.png' }),
    vid = S.addGalleryItem(d, { file: 'gallery/G2.mp4', mime: 'video/mp4', thumb: 'gallery/G2_thumb.jpg' });
  d.exams = d.exams || [];
  d.exams.push({
    id: 'X1',
    kind: 'neuropsy',
    date: '2025-01-02',
    attachments: [{ id: 'F1', file: 'attachments/F1.pdf' }],
  });
  const ex = S.addExploration(d, { kind: 'seeg', start: '2025-03-01' });
  ex.recordings = [
    { id: 'R1', kind: 'ictal', files: { edf: 'ses-seeg1/ieeg/sub-HFAR0042_ses-seeg1_task-seizure_run-01_ieeg.edf' } },
  ];
  ex.recordings[0].ei = { erCache: { bipolar: { path: 'ieeg/R1/er_bipolar.f32' } } };
  d.anatomy = { files: { seg: 'derivatives/anat/sub-HFAR0042_desc-aparcaseg_dseg.nii.gz' } };
  const fine = S.addImaging(d, {
    modality: 'T1',
    timepoint: 'postop',
    file: 'derivatives/anat/ses-postop/sub-HFAR0042_ses-postop_desc-fineregI9x_T1w.nii.gz',
    derived: { kind: 'finereg', xfm: 'derivatives/coreg/' + 'IDFINE' + '_mode-elastix_xfm.json.gz' },
  });
  fine.id = 'IDFINE';
  const extra = ['derivatives/esi/lead_0a1b2c3d.bin', 'derivatives/anat/import/NOMFICTIF_aparc+aseg.mgz'];
  const P = B.dataPlan(d, extra),
    to = Object.fromEntries(P.files.map(f => [f.from, f.to]));
  assert.equal(to['imaging/Ia.nii.gz'], 'ses-preop/anat/sub-HFAR0042_ses-preop_T1w.nii.gz');
  assert.equal(to['imaging/Ib.nii.gz'], 'ses-preop/anat/sub-HFAR0042_ses-preop_run-02_T1w.nii.gz', 'run-02');
  assert.equal(to['imaging/Ig.nii.gz'], 'ses-preop/anat/sub-HFAR0042_ses-preop_ce-gadolinium_T1w.nii.gz');
  assert.equal(
    to['imaging/Ix.nii.gz'],
    'derivatives/episcope-anat/ses-preop/anat/sub-HFAR0042_ses-preop_desc-asym_pet.nii.gz',
    'dérivée : nom lisible, sans identifiant'
  );
  assert.equal(
    to['imaging/Ic.nii.gz'],
    'derivatives/episcope-anat/ses-postop/anat/sub-HFAR0042_ses-postop_desc-cavity_mask.nii.gz'
  );
  assert.equal(
    to[fine.file],
    'derivatives/episcope-anat/ses-postop/anat/sub-HFAR0042_ses-postop_desc-finereg_T1w.nii.gz',
    'ancien nom à identifiant renommé'
  );
  assert.equal(
    to['derivatives/coreg/IDFINE_mode-elastix_xfm.json.gz'],
    'derivatives/episcope-anat/ses-postop/anat/sub-HFAR0042_ses-postop_desc-finereg_from-T1w_to-T1w_mode-elastix_xfm.json.gz',
    'transformation à côté de son image'
  );
  assert.equal(to['gallery/G1.png'], 'sourcedata/photo/sub-HFAR0042_desc-interictal_photo.png');
  assert.equal(to['gallery/G2.mp4'], 'sourcedata/video/sub-HFAR0042_desc-interictal_video.mp4');
  assert.equal(to['gallery/G2_thumb.jpg'], 'sourcedata/video/sub-HFAR0042_desc-interictalthumbnail_photo.jpg');
  assert.equal(to['attachments/F1.pdf'], 'sourcedata/documents/sub-HFAR0042_acq-neuropsy_document.pdf');
  assert.equal(
    to['ieeg/R1/er_bipolar.f32'],
    'derivatives/episcope-ieeg/ses-seeg1/ieeg/sub-HFAR0042_ses-seeg1_task-seizure_run-01_desc-erbipolar_energyratio.f32'
  );
  assert.equal(
    to['derivatives/anat/sub-HFAR0042_desc-aparcaseg_dseg.nii.gz'],
    'derivatives/episcope-anat/anat/sub-HFAR0042_desc-aparcaseg_dseg.nii.gz'
  );
  assert.equal(
    to['derivatives/esi/lead_0a1b2c3d.bin'],
    'derivatives/episcope-anat/headmodel/sub-HFAR0042_desc-0a1b2c3d_leadfield.bin'
  );
  assert.equal(to[extra[1]], 'sourcedata/segmentation/sub-HFAR0042_desc-import_dseg.mgz', 'nom d’origine oublié');
  assert.equal(new Set(P.files.map(f => f.to)).size, P.n, 'aucune collision');
  for (const f of P.files) {
    assert.ok(B.isBids(f.to), 'nom BIDS : ' + f.to);
    assert.ok(!/NOMFICTIF|IDFINE|[A-Z]\d[a-z0-9]{6,}/.test(f.to), 'ni nom d’origine ni identifiant : ' + f.to);
  }
  // références suivies partout (image, vignette, pièce jointe, cache, anatomie, transformation)
  const map = new Map(P.files.map(f => [f.from, f.to]));
  const nrep = B.repath(d, map);
  assert.ok(nrep >= 12, 'références remplacées : ' + nrep);
  assert.equal(d.exams[0].attachments[0].file, to['attachments/F1.pdf']);
  assert.equal(ex.recordings[0].ei.erCache.bipolar.path, to['ieeg/R1/er_bipolar.f32']);
  assert.equal(fine.derived.xfm, to['derivatives/coreg/IDFINE_mode-elastix_xfm.json.gz']);
  assert.equal(
    B.dataPlan(
      d,
      P.files.map(f => f.to)
    ).n,
    0,
    'plan appliqué : plus rien à ranger'
  );
  const n3 = S.addImaging(d, { modality: 'T1', timepoint: 'preop' });
  assert.equal(
    B.imageFile(d, n3, B.takenPaths(d)),
    'ses-preop/anat/sub-HFAR0042_ses-preop_run-03_T1w.nii.gz',
    'nouvelle image : née à sa place'
  );
  const c2 = S.addImaging(d, { modality: 'T1', timepoint: 'postop', derived: { kind: 'cavity', mask: true } });
  assert.equal(
    B.imageFile(d, c2, B.takenPaths(d)),
    'derivatives/episcope-anat/ses-postop/anat/sub-HFAR0042_ses-postop_run-02_desc-cavity_mask.nii.gz',
    'deuxième cavité : run-02'
  );
  assert.equal(
    B.asymFile('derivatives/episcope-anat/ses-preop/anat/sub-A_ses-preop_desc-asym_pet.nii.gz'),
    'derivatives/episcope-anat/ses-preop/anat/sub-A_ses-preop_desc-asymai_pet.nii.gz'
  );
  // sur le disque : le niveau du sujet
  assert.equal(
    B.diskPath('HFAR0042', 'derivatives/episcope-anat/anat/x.nii.gz'),
    'derivatives/episcope-anat/sub-HFAR0042/anat/x.nii.gz'
  );
  assert.equal(B.diskPath('HFAR0042', 'sourcedata/photo/x.png'), 'sourcedata/sub-HFAR0042/photo/x.png');
  assert.equal(B.diskPath('HFAR0042', 'ses-preop/anat/x.nii.gz'), null, 'données brutes : répertoire du sujet');
  assert.equal(B.diskPath('HFAR0042', 'derivatives/anat/x.nii.gz'), null, 'ancienne place : répertoire du sujet');
  assert.equal(
    B.staffSnapFile(d, '2026-03-04', '2026-03-04T14:32:10.000Z'),
    'derivatives/episcope-clinical/staff/sub-HFAR0042_staff-20260304_desc-143210_snapshot.json.gz'
  );
  assert.equal(
    B.docFile(d, { explorationId: ex.id, kind: 'implantplan', ext: 'PDF' }, new Set()),
    'sourcedata/documents/sub-HFAR0042_ses-seeg1_acq-implantplan_document.pdf'
  );
  // corbeille et archives connaissent les places
  const T = S.remove(d, 'imaging', a.id);
  assert.ok(
    T.files.includes('ses-preop/anat/sub-HFAR0042_ses-preop_T1w.nii.gz'),
    'le fichier suit son image à la corbeille'
  );
  assert.equal(S.bundlePolicy('sourcedata/video/sub-HFAR0042_desc-ab_video.mp4', true), false);
  assert.equal(S.bundlePolicy('sourcedata/video/sub-HFAR0042_desc-abthumbnail_photo.jpg', true), true);
  assert.equal(S.bundlePolicy('ses-preop/anat/sub-HFAR0042_ses-preop_T1w.nii.gz', true), false);
  assert.equal(S.bundlePolicy('sourcedata/photo/sub-HFAR0042_desc-ab_photo.png', true), true);
  assert.equal(S.bundlePolicy('derivatives/episcope-anat/headmodel/sub-A_desc-0a_leadfield.bin', true), false);
  assert.equal(S.bundlePolicy(to['ieeg/R1/er_bipolar.f32'], true), false, 'calcul gardé : hors archive légère');
}
console.log('OK bids');
