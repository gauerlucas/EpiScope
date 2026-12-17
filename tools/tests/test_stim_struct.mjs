// node tools/tests/test_stim_struct.mjs — ligne v4 : stimulations structurées (post-décharge sur des paires, début de la crise déclenchée).
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;
const d = S.newDossier({ pseudo: 'STIMS' }),
  ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01' });
ex.electrodes = [
  { id: 'eA', name: 'A’', nContacts: 8 },
  { id: 'eB', name: 'B’', nContacts: 8 },
  { id: 'eC', name: 'TB’', nContacts: 8 },
];
const mk = (id, o) =>
  Object.assign(
    {
      id,
      eid: 'eB',
      elec: 'B’',
      c1: 1,
      c2: 2,
      mode: 'train',
      freq: 50,
      pulse: 1,
      dur: 5,
      mA: 1,
      clin: false,
      clinType: '',
      clinText: '',
      ad: false,
      adDur: null,
      sz: false,
      ccep: [],
      eeg: '',
      note: '',
      t: '2021-06-04T09:00:00.000Z',
    },
    o
  );
ex.stims = [
  mk('s1', { ad: true, adDur: 12 }),
  mk('s2', { sz: true, szHabitual: true }),
  mk('s3', { clin: true, clinType: 'subj', clinText: 'déjà-vu', habitual: true }),
  mk('s4', {}),
];
S.normalize(d);
// ---- une ligne d'avant ne reçoit rien d'inventé
assert.deepEqual(
  ex.stims[0].afterDischarge,
  { pairs: [], aspect: '', extent: '', durClass: 'd10' },
  'post-décharge d’avant : paires inconnues, classe de durée lue sur la durée'
);
assert.deepEqual(ex.stims[1].seizure, { form: '', onset: {} });
assert.ok(
  !('afterDischarge' in ex.stims[3]) && !('seizure' in ex.stims[3]) && !('seizure' in ex.stims[0]),
  'rien à côté quand la réponse est absente'
);
// ---- noter : paires de n'importe quelle électrode, début de crise comme pour une crise enregistrée
assert.equal(S.stimToggleADPair(ex.stims[0], "B'1-2"), true);
assert.equal(S.stimToggleADPair(ex.stims[0], 'A’2-3'), true);
assert.equal(S.stimToggleADPair(ex.stims[0], 'A’2-3'), false);
S.stimToggleADPair(ex.stims[0], 'A’3-4');
ex.stims[0].afterDischarge.extent = 'extended';
assert.deepEqual(ex.stims[0].afterDischarge.pairs, ['B’1-2', 'A’3-4']);
assert.equal(S.stimToggleADPair(ex.stims[3], 'A’1-2'), false, 'pas de post-décharge : rien à noter');
assert.equal(S.stimOnsetCycle(ex.stims[1], 'B’1-2'), 'onset');
assert.equal(S.stimOnsetCycle(ex.stims[1], 'A’1-2'), 'onset');
assert.equal(S.stimOnsetCycle(ex.stims[1], 'A’1-2'), 'early');
ex.stims[1].seizure.form = 'clinical';
assert.deepEqual(ex.stims[1].seizure.onset, { 'B’1-2': 'onset', 'A’1-2': 'early' });
assert.deepEqual(
  S.onsetView(ex.stims[1].seizure.onset, 'ref', ex.electrodes),
  {
    'B’1': { role: 'onset', via: 'paire' },
    'B’2': { role: 'onset', via: 'paire' },
    'A’1': { role: 'early', via: 'paire' },
    'A’2': { role: 'early', via: 'paire' },
  },
  'même forme que le début d’une crise enregistrée : se lit en plots comme en paires'
);
// ---- forme structurée pour ce qui lit
assert.deepEqual(S.stimView(ex.stims[0]), {
  params: { mode: 'train', freq: 50, pulse: 1, dur: 5, mA: 1 },
  functional: null,
  subjective: null,
  afterDischarge: { pairs: ['B’1-2', 'A’3-4'], duration: 12, aspect: '', extent: 'extended', durationClass: 'd10' },
  seizure: null,
});
assert.deepEqual(S.stimView(ex.stims[1]).seizure, {
  habitual: true,
  form: 'clinical',
  onset: { 'B’1-2': 'onset', 'A’1-2': 'early' },
});
assert.deepEqual(S.stimView(ex.stims[2]).subjective, { text: 'déjà-vu', recognisedAsOnset: true });
assert.equal(S.stimStructText(ex.stims[0]), 'PD sur B’1-2, A’3-4 (étendue à d’autres plots)');
assert.equal(S.stimStructText(ex.stims[1]), 'crise électro-clinique, début B’1-2, propagation A’1-2');
assert.equal(S.stimStructText(ex.stims[3]), '');
// ---- réponse retirée : le complément part ; valeurs hors liste refusées ; idempotent
ex.stims[0].afterDischarge.extent = 'nimporte';
ex.stims[1].seizure.onset['pas un site'] = 'onset';
ex.stims[1].seizure.onset['TB’1-2'] = 'jamais';
S.normalize(d);
assert.equal(ex.stims[0].afterDischarge.extent, '');
assert.deepEqual(Object.keys(ex.stims[1].seizure.onset), ['B’1-2', 'A’1-2']);
const snap = JSON.stringify(ex.stims);
S.normalize(d);
assert.equal(JSON.stringify(ex.stims), snap, 'idempotent');
// ---- ces sites sont des marques posées sur des électrodes : renommage, suppression, restauration
ex.stims[3].ccep = ['A’1-2', 'TB’3-4'];
ex.stims[0].afterDischarge.extent = 'extended';
const A = ex.electrodes[0];
assert.equal(S.renameElectrode(d, ex, A, 'HA’'), 3);
A.name = 'HA’';
assert.deepEqual(
  [ex.stims[0].afterDischarge.pairs, ex.stims[1].seizure.onset, ex.stims[3].ccep],
  [['B’1-2', 'HA’3-4'], { 'B’1-2': 'onset', 'HA’1-2': 'early' }, ['HA’1-2', 'TB’3-4']],
  'électrode renommée : les sites cités par les stimulations des autres électrodes suivent'
);
const t = S.discard(d, { kind: 'électrode', list: 'explorations', id: ex.id, field: 'electrodes', item: A });
assert.deepEqual(
  [ex.stims[0].afterDischarge.pairs, ex.stims[1].seizure.onset, ex.stims[3].ccep],
  [['B’1-2'], { 'B’1-2': 'onset' }, ['TB’3-4']],
  'électrode retirée : ses paires ne sont plus citées'
);
assert.equal(S.orphanMarks(d).length, 0);
assert.ok(S.restoreTrash(d, t.id).ok);
assert.deepEqual(
  [ex.stims[0].afterDischarge.pairs, ex.stims[1].seizure.onset, ex.stims[3].ccep.slice().sort()],
  [['B’1-2', 'HA’3-4'], { 'B’1-2': 'onset', 'HA’1-2': 'early' }, ['HA’1-2', 'TB’3-4']],
  'restaurée : elles reviennent'
);
ex.stims[0].afterDischarge.pairs.push('ZZ1-2');
assert.deepEqual(
  S.orphanMarks(d).map(x => [x.name, x.n]),
  [['ZZ', 1]],
  'paire d’une électrode absente : comptée'
);
assert.equal(S.linkCheck(d).dangling.length, 0);
// ================================================================ panneau des stimulations : réponses sans clavier, repères, repos
{
  const x = S.completeStim({
    id: 'f1',
    clin: true,
    clinType: 'func',
    clinText: '',
    functional: { nature: 'motp', side: 'contra', segment: 'hand', autre: 1 },
    t: '2021-06-04T09:00:00.000Z',
  });
  assert.deepEqual(x.functional, { nature: 'motp', side: 'contra', segment: 'hand' });
  assert.equal(S.stimStructText(x), 'moteur +, controlatéral, main');
  assert.deepEqual(S.stimView(x).functional, { text: '', nature: 'motp', side: 'contra', segment: 'hand' });
  x.functional.side = 'nimporte';
  x.clinType = 'subj';
  S.completeStim(x);
  assert.ok(!('functional' in x), 'réponse devenue subjective : le détail fonctionnel part');
  const y = S.completeStim({
    id: 'a1',
    ad: true,
    adDur: null,
    afterDischarge: { pairs: [], durClass: 'gt30', aspect: 'pointes rythmiques' },
    t: '2021-06-04T09:00:00.000Z',
  });
  assert.equal(S.stimStructText(y), 'PD > 30 s : pointes rythmiques');
  assert.deepEqual([null, 0, 3, 5, 9.9, 10, 30, 31].map(S.adDurClass), [
    '',
    '',
    'lt5',
    'd5',
    'd5',
    'd10',
    'd10',
    'gt30',
  ]);
  // repères par région
  const G = r => S.stimGuideFor(r).key;
  assert.deepEqual(
    [
      G([
        { family: 'Precentral-gyrus-upper-limb', hemi: 'L' },
        { family: 'F2-caudal', hemi: 'L' },
      ]),
      G([{ family: 'Postcentral-gyrus', hemi: 'R' }]),
      G([{ family: 'SMA', hemi: 'L' }]),
      G([{ family: 'Middle-cingulate-cortex-anterior-part', hemi: 'R' }]),
      G([{ family: 'Insula-gyri-longi', hemi: 'L' }]),
      G([{ family: 'Calcarine-sulcus', hemi: 'R' }]),
      G([{ family: 'Cuneus', hemi: 'R' }]),
      G([{ family: 'Fusiform-gyrus', hemi: 'L' }]),
      G([{ family: 'Fusiform-gyrus', hemi: 'R' }]),
      G([{ family: 'O3', hemi: 'R' }]),
      G([{ family: 'O3', hemi: 'L' }]),
      G([{ family: 'Hippocampus-anterior', hemi: 'L' }]),
      G([]),
    ],
    ['m1', 's1', 'pm', 'pm', 'io', 'v1', 'oc', 'tb', 'fv', 'fv', 'oc', 'df', 'df'],
    'protocole d’après la région des plots ; lecture à gauche, visages à droite ; V1 à part des autres aires visuelles'
  );
  assert.deepEqual(
    [
      G([{ family: 'F3-pars-opercularis', hemi: 'L' }, null]),
      G([null, { family: 'Precentral-sulcus-inferior-part', hemi: 'L' }]),
      G([
        { family: 'F3-pars-opercularis', hemi: 'L' },
        { family: 'Insula-gyri-brevi', hemi: 'L' },
      ]),
    ],
    ['m1', 'pm', 'm1'],
    'un seul des deux plots dans une région particulière (l’autre en substance blanche ou ailleurs) : son protocole est proposé ; la pars opercularis suit le cortex moteur primaire'
  );
  {
    const m = S.stimGuideFor([{ family: 'F3-pars-opercularis', hemi: 'R' }]);
    assert.deepEqual([m.mode, m.mA, m.max.shock, m.caution.shock, m.avoid], ['shock', 0.5, 3, 4, 'train']);
    const z = k => S.STIM_GUIDES.find(g => g.key === k);
    assert.deepEqual(
      [z('s1').max, z('io').max, z('v1').mode, z('v1').max, z('oc').max, z('fv').hemi, z('tb').hemi, z('df').max],
      [
        { shock: 3, train: 3 },
        { train: 3 },
        'shock',
        { shock: 3, train: 3 },
        { train: 3, shock: 3 },
        'R',
        'L',
        { train: 5, shock: 4 },
      ],
      'plafonds relus dans les textes'
    );
    assert.equal(S.STIM_GUIDES.length, 9);
    assert.ok(!z('ioa'));
    // choix de l'équipe (30/11/2026) : opercule central = moteur ; S1 chocs 3 mA puis prudence jusqu'à 4 ; visuel 50 Hz 3 mA puis prudence jusqu'à 4
    assert.equal(S.stimGuideFor([{ family: 'Central-operculum', hemi: 'L' }]).key, 'm1');
    assert.deepEqual([z('s1').caution, z('v1').caution, z('oc').caution], [{ shock: 4 }, { train: 4 }, { train: 4 }]);
    assert.deepEqual(
      [z('fv').caution, z('tb').caution],
      [{ train: 4 }, { train: 4 }],
      'temporo-basal : même palier de prudence (auteur, 5 décembre)'
    );
    assert.ok(/avec prudence/.test(S.stimGuideCheck(z('s1'), { mode: 'shock', mA: 3.5 })[0]));
    assert.ok(/au-delà du protocole/.test(S.stimGuideCheck(z('s1'), { mode: 'shock', mA: 4.5 })[0]));
    assert.ok(/avec prudence/.test(S.stimGuideCheck(z('oc'), { mode: 'train', mA: 4 })[0]));
    assert.equal(S.stimGuideCheck(z('v1'), { mode: 'train', mA: 3 }).length, 0);
    assert.deepEqual(S.stimGuideCheck(z('s1'), { mode: 'shock', mA: 3.5 }).length, 1);
    assert.deepEqual(S.stimGuideCheck(z('io'), { mode: 'train', mA: 3.2 }).length, 1);
  }
  for (const g of S.STIM_GUIDES) {
    assert.ok(g.line && g.task && g.source, 'chaque repère porte sa source : ' + g.key);
    assert.ok(['train', 'shock'].includes(g.mode) && g.mA > 0 && g.step > 0);
  }
  // cortex moteur primaire (usage de l'équipe) : jusqu'à 3 mA ; sans réponse motrice jusqu'à 4 mA avec prudence ; le train est déconseillé
  const m1 = S.stimGuideFor([{ family: 'Central-sulcus-upper-limb', hemi: 'L' }]);
  assert.deepEqual(
    [S.stimGuideCheck(m1, { mode: 'shock', mA: 1 }), S.stimGuideCheck(m1, { mode: 'shock', mA: 3 })],
    [[], []]
  );
  assert.ok(
    /au-delà de 3 mA, avec prudence/.test(S.stimGuideCheck(m1, { mode: 'shock', mA: 3.5 })[0]) &&
      /jusqu’à 4 mA/.test(S.stimGuideCheck(m1, { mode: 'shock', mA: 4 })[0])
  );
  assert.ok(/au-delà du protocole \(4 mA\)/.test(S.stimGuideCheck(m1, { mode: 'shock', mA: 4.5 })[0]));
  assert.ok(/conseille les chocs 1 Hz/.test(S.stimGuideCheck(m1, { mode: 'train', mA: 1 })[0]));
  const df = S.stimGuideFor([]);
  assert.deepEqual(
    [
      S.stimGuideCheck(df, { mode: 'train', mA: 5 }).length,
      S.stimGuideCheck(df, { mode: 'train', mA: 5.5 }).length,
      S.stimGuideCheck(df, { mode: 'shock', mA: 4.5 }).length,
    ],
    [0, 1, 1]
  );
  assert.equal(
    S.stimGuideFor(
      [{ family: 'SMA', hemi: 'L' }],
      [{ key: 'x', title: 'table du service', families: ['SMA'], mode: 'train', mA: 2, step: 1 }]
    ).key,
    'x',
    'la table du service passe avant la semence'
  );
  // repos entre deux stimulations
  const t0 = Date.parse('2021-06-04T09:00:00Z');
  assert.deepEqual(S.stimRest({ entered: '2021-06-04T09:00:00Z' }, t0 + 20000), { seconds: 20, need: 30, ok: false });
  assert.deepEqual(S.stimRest({ entered: '2021-06-04T09:00:00Z', ad: true }, t0 + 45000), {
    seconds: 45,
    need: 60,
    ok: false,
  });
  assert.equal(S.stimRest({ entered: '2021-06-04T09:00:00Z' }, t0 + 42000).ok, true);
  assert.equal(S.stimRest({ entered: '2021-06-04T09:00:00Z' }, t0 + 3600000), null);
  assert.equal(S.stimRest({}, t0), null);
  // état d'une paire : la réponse la plus forte
  assert.deepEqual(
    [
      S.stimPairState([]),
      S.stimPairState([{}]),
      S.stimPairState([{}, { clin: true }]),
      S.stimPairState([{ clin: true, clinType: 'subj' }, { clin: true }]),
      S.stimPairState([{ ad: true }, { clin: true }]),
      S.stimPairState([{ ad: true }, { sz: true }]),
    ],
    ['', 'none', 'func', 'subj', 'ad', 'sz']
  );
}
// table des protocoles modifiée par l'équipe : propre, bornée, lignes modifiées datées, régions d'origine gardées
{
  const same = S.stimGuidesClean(S.STIM_GUIDES, '2026-11-30');
  assert.equal(same.length, S.STIM_GUIDES.length);
  assert.ok(
    same.every(g => !g.edited),
    'table d’origine : aucune ligne modifiée'
  );
  assert.deepEqual(
    same.map(g => [g.key, g.mode, g.mA, g.max, g.caution, g.avoid, g.families]),
    S.STIM_GUIDES.map(g => [g.key, g.mode, g.mA, g.max, g.caution, g.avoid, g.families]),
    'table d’origine : relue sans changement'
  );
  const T = S.stimGuidesClean(
    [
      {
        key: 'm1',
        mode: 'shock',
        mA: '0,8',
        step: 'x',
        pulse: 1,
        dur: 20,
        max: { shock: '2,5', train: '' },
        caution: { shock: '3,5' },
        avoid: 'train',
        line: '  Chocs  1 Hz. ',
        task: '',
        source: '',
        families: ['Cuneus'],
      },
      { key: 's1', mode: 'train', mA: 99, max: { train: 3 }, caution: { train: 2 } },
      { key: 'zz', mA: 4 },
    ],
    '2026-11-30'
  );
  const m1 = T.find(g => g.key === 'm1'),
    s1 = T.find(g => g.key === 's1'),
    g0 = S.STIM_GUIDES.find(g => g.key === 'm1');
  assert.deepEqual(
    [m1.mA, m1.step, m1.max, m1.caution, m1.avoid, m1.line, m1.source, m1.edited],
    [0.8, g0.step, { shock: 2.5 }, { shock: 3.5 }, 'train', 'Chocs 1 Hz.', g0.source, '2026-11-30'],
    'ligne modifiée : virgule lue, valeur illisible = celle d’origine, plafond vide retiré, source vide = celle d’origine'
  );
  assert.deepEqual(m1.families, g0.families, 'régions du protocole : celles d’origine');
  assert.equal(T.length, S.STIM_GUIDES.length, 'ligne inconnue ignorée');
  assert.deepEqual(
    [s1.mode, s1.mA, s1.caution, s1.edited],
    ['train', S.STIM_GUIDES.find(g => g.key === 's1').mA, undefined, '2026-11-30'],
    'intensité hors bornes refusée, « avec prudence » sous le plafond retiré'
  );
  assert.equal(
    S.stimGuidesClean(T, '2027-01-01').find(g => g.key === 'm1').edited,
    '2026-11-30',
    'jour de la modification gardé à la relecture'
  );
  assert.equal(
    S.stimGuideFor([{ family: 'Precentral-gyrus-upper-limb', hemi: 'L' }], T).max.shock,
    2.5,
    'la table de l’équipe est celle qui sert'
  );
  assert.deepEqual(
    S.stimGuideCheck(S.stimGuideFor([{ family: 'Precentral-gyrus-upper-limb', hemi: 'L' }], T), {
      mode: 'shock',
      mA: 3,
    }).length,
    1
  );
}
// colonnes fermées d'un export : jamais de texte libre, sites à l'apostrophe droite
{
  const x = S.completeStim({
    id: 'x',
    elec: 'B’',
    c1: 6,
    c2: 7,
    mode: 'train',
    mA: 2,
    clin: true,
    clinType: 'func',
    clinText: 'texte libre',
    functional: { nature: 'motp', side: 'contra', segment: 'hand' },
    ad: true,
    adDur: 8,
    afterDischarge: { pairs: ['B’6-7', 'A’2-3'], aspect: 'pointes rythmiques', extent: 'extended' },
    sz: true,
    szHabitual: true,
    seizure: { form: 'clinical', onset: { 'A’1-2': 'onset', 'B’1-2': 'early' } },
  });
  const c = S.stimColumns(x);
  assert.deepEqual(Object.keys(c), S.STIM_COLUMNS);
  assert.deepEqual(c, {
    functional_nature: 'motp',
    functional_side: 'contra',
    functional_segment: 'hand',
    afterdischarge_duration_s: 8,
    afterdischarge_class: 'd5',
    afterdischarge_extent: 'extended',
    afterdischarge_pairs: "B'6-7|A'2-3",
    afterdischarge_aspect: 'pointes rythmiques',
    seizure_habitual: 1,
    seizure_form: 'clinical',
    seizure_onset: "A'1-2",
    seizure_spread: "B'1-2",
  });
  x.afterDischarge.aspect = 'aspect décrit à la main';
  assert.equal(S.stimColumns(x).afterdischarge_aspect, '', 'aspect hors liste : pas exporté');
  assert.ok(!JSON.stringify(S.stimColumns(x)).includes('texte libre'));
  assert.deepEqual(
    Object.values(S.stimColumns(S.completeStim({ id: 'y', elec: 'A', c1: 1, c2: 2, mode: 'shock', mA: 1 }))).join(''),
    '',
    'stimulation sans réponse : colonnes vides'
  );
}
// paliers usuels d'intensité : 0,5 · 1 · 2 · 3 puis 4, 5, puis de 1 en 1 ; pas fixe d'un protocole
{
  const up = [];
  let v = 0.5;
  for (let i = 0; i < 7; i++) {
    v = S.stimNextMa(v, 1, 0);
    up.push(v);
  }
  assert.deepEqual(up, [1, 2, 3, 4, 5, 6, 7], 'paliers montants');
  assert.deepEqual(
    [
      S.stimNextMa(3, -1),
      S.stimNextMa(2, -1),
      S.stimNextMa(1, -1),
      S.stimNextMa(0.5, -1),
      S.stimNextMa(0.3, -1),
      S.stimNextMa(7, -1),
      S.stimNextMa(1.5, 1),
      S.stimNextMa(1.5, -1),
      S.stimNextMa(0.2, 1),
    ],
    [2, 1, 0.5, 0.5, 0.3, 6, 2, 1, 0.5],
    'paliers descendants (rien sous 0,5 mA : on tape la valeur), valeurs hors palier'
  );
  assert.deepEqual(
    [S.stimNextMa(1, 1, 0.2), S.stimNextMa(0.4, -1, 0.2), S.stimNextMa(0.1, -1, 0.5), S.stimNextMa(9.8, 1, 0.5)],
    [1.2, 0.2, 0.1, 10],
    'pas fixe, bornes 0,1–10 mA'
  );
  assert.equal(S.stimGuideBrief(S.STIM_GUIDES.find(g => g.key === 'm1')), 'chocs ≤ 3 mA · éviter les trains');
  assert.equal(S.stimGuideBrief(null), '');
}
console.log('OK stimulations structurées');
