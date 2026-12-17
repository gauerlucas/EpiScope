// node tools/tests/test_links.mjs — ligne v4 : identifiants et liens (S.links, S.linkCheck), codes lisibles (S.ensureCodes).
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;
// ---- forme d'un identifiant
const id = S.uid('C');
assert.ok(S.isUid(id), id);
for (const x of ['', 'developpement', 'Cabc', 'C0000000000000a', 'oroalimentary_automatisms', 'sz-0003', 42, null])
  assert.ok(!S.isUid(x), String(x));
// ---- un dossier et ses liens
const d = S.newDossier({ pseudo: 'LIENS' }),
  p1 = S.addExploration(d, { kind: 'phase1' }),
  ex = S.addExploration(d, { kind: 'seeg' });
const z1 = S.addSeizure(d, p1.id, {}),
  z2 = S.addSeizure(d, ex.id, {}),
  zr = S.addSeizure(d, null, {});
const t1 = S.addImaging(d, { modality: 'T1', ref: true }),
  pet = S.addImaging(d, { modality: 'PET', coreg: { T: [], refId: t1.id } });
const x = S.addExam(d, { kind: 'pet', imagingIds: [pet.id], explorationId: p1.id });
S.addLesion(d, { imagingId: t1.id });
const m = S.addMeeting(d, { explorationId: p1.id }),
  h = S.addHypothesis(d, { meetingId: m.id }),
  h2 = S.addHypothesis(d, { supersedes: h.id, meetingId: m.id });
m.hypothesisIds.push(h.id, h2.id);
const dec = S.addDecision(d, { meetingId: m.id, hypothesisIds: [h2.id], createdExplorationId: ex.id }),
  pr = S.addProcedure(d, { decisionId: dec.id });
S.addOutcome(d, { procedureId: pr.id });
const g = S.addGalleryItem(d, { explorationId: ex.id, seizureId: z2.id });
m.galleryIds.push(g.id);
m.gallerySlots[g.id] = 'sz:' + z2.id;
S.addStaffNote(d, { meetingId: m.id, target: 'exam:' + x.id + ':conclusion', text: 'note' });
ex.electrodes = [{ id: 'e1_abc', name: 'A’' }];
ex.stims = [
  { id: 's0', eid: 'e1_abc', elec: 'A’', c1: 1, c2: 2 },
  { id: 's1', eid: 'e1_abc', elec: 'A’', c1: 2, c2: 3 },
];
ex.thermo = [{ id: 't0', eid: 'e1_abc' }];
const rec = S.bindRec({ id: S.uid('R'), title: 't', seizureId: z2.id, files: {} });
ex.recordings = [rec];
rec.marks = { onset: 3, end: 9, user: [] };
ex.quant = [{ id: 'q1abc', name: 'EI', seizureId: z2.id, values: {} }];
rec.quantIds = { ei: 'q1abc' };
{
  const k = 'free:' + S.uid('f');
  m.deck.custom.push({ key: k, title: 'Page libre' });
  m.deck.items[k] = { hidden: true };
  m.deck.order = [k];
} // page libre : sa clé porte son identifiant, l'ordre et les réglages y renvoient
let K = S.linkCheck(d);
assert.deepEqual(K.dangling, [], 'dossier cohérent : aucun lien rompu');
assert.ok(K.links >= 24 && K.defs >= 20, `liens relevés : ${K.links} entre ${K.defs} objets`);
const tos = new Set(S.links(d).refs.map(r => r.to));
for (const [what, v] of Object.entries({
  exploration: ex.id,
  crise: z2.id,
  image: t1.id,
  hypothèse: h.id,
  décision: dec.id,
  intervention: pr.id,
  capture: g.id,
  bilan: x.id,
  électrode: 'e1_abc',
  jeu: 'q1abc',
  staff: m.id,
}))
  assert.ok(tos.has(v), 'lien relevé vers : ' + what);
// ---- liens rompus : champ …Id, tableau …Ids, clé d'objet, cible « type:id:champ », identifiant d'une autre forme
const ghost = S.uid('C');
ex.quant[0].seizureId = ghost;
m.galleryIds.push(S.uid('G'));
rec.sz[S.uid('C')] = { marks: { onset: 1, end: 2, user: [] } };
d.staffNotes[0].target = 'exam:' + S.uid('X') + ':conclusion';
ex.stims[1].eid = 'e9_zzz';
K = S.linkCheck(d);
const at = K.dangling.map(r => r.at).sort();
assert.equal(K.dangling.length, 5, at.join(' | '));
assert.ok(
  at.some(a => /quant\[0\]\.seizureId$/.test(a)) &&
    at.some(a => /galleryIds\[1\]$/.test(a)) &&
    at.some(a => /\.sz\{clé\}$/.test(a)) &&
    at.some(a => /staffNotes\[0\]\.target$/.test(a)) &&
    at.some(a => /stims\[1\]\.eid$/.test(a)),
  at.join(' | ')
);
ex.quant[0].seizureId = z2.id;
m.galleryIds.pop();
for (const k of Object.keys(rec.sz)) if (k !== z2.id) delete rec.sz[k];
d.staffNotes[0].target = 'exam:' + x.id + ':conclusion';
ex.stims[1].eid = 'e1_abc';
// ---- corbeille : un lien vers un objet retiré n'est pas rompu, il est « à la corbeille » ; le journal n'est pas lu
S.remove(d, 'exam', x.id);
K = S.linkCheck(d);
assert.equal(K.dangling.length, 0, 'objet à la corbeille : ' + K.dangling.map(r => r.at).join(' | '));
assert.ok(K.trashed.length >= 1, 'lien vers la corbeille signalé');
d.journal.push({ t: S.now(), action: 'edit', kind: 'seizure', id: S.uid('C') });
assert.equal(S.linkCheck(d).dangling.length, 0, 'journal ignoré');
// ---- codes lisibles : donnés une fois, dans l'ordre, jamais réutilisés
assert.deepEqual(
  d.seizures.map(z => z.code),
  ['sz-0001', 'sz-0002', 'sz-0003']
);
assert.equal(S.ensureCodes(d), 3, 'deux stimulations et une thermocoagulation reçoivent leur code');
assert.deepEqual(
  ex.stims.map(s => s.code),
  ['stim-0001', 'stim-0002']
);
assert.equal(ex.thermo[0].code, 'tc-0001');
assert.equal(S.ensureCodes(d), 0, 'rien à redonner');
S.remove(d, 'seizure', zr.id);
const z4 = S.addSeizure(d, ex.id, {});
assert.equal(z4.code, 'sz-0004', 'code d’une crise supprimée non réutilisé');
ex.stims.shift();
ex.stims.push({ id: 's2', eid: 'e1_abc' });
S.ensureCodes(d);
assert.equal(ex.stims[1].code, 'stim-0003');
const d2 = S.normalize(JSON.parse(JSON.stringify(Object.assign({}, S.recordOf(d), { counters: undefined }))));
assert.equal(d2.counters.sz, 4);
assert.equal(d2.counters.stim, 3);
assert.deepEqual(
  d2.seizures.map(z => z.code),
  d.seizures.map(z => z.code),
  'codes gardés à la relecture, compteurs retrouvés'
);
// ---- un objet supprimé n'existe plus pour les autres
{
  const D = S.newDossier({ pseudo: 'SUPPR' }),
    E = S.addExploration(D, { kind: 'seeg' }),
    Z = S.addSeizure(D, E.id, {});
  E.electrodes = [
    { id: 'eA', name: 'A’' },
    { id: 'eB', name: 'B’' },
  ];
  E.stims = [
    { id: 's1', eid: 'eA', elec: 'A’', c1: 1, c2: 2 },
    { id: 's2', eid: 'eB', elec: 'B’', c1: 1, c2: 2 },
    { id: 's3', eid: 'eVIEUX', elec: 'A’', c1: 2, c2: 3 },
  ];
  E.thermo = [
    { id: 't1', eid: 'eA', elec: 'A’', c1: 1, c2: 2 },
    { id: 't2', eid: 'ePERDU', elec: 'Z', c1: 1, c2: 2 },
  ];
  // rattachement par le nom (électrode qui a changé d'identifiant) ; ce qui n'a plus d'électrode est compté, pas modifié
  assert.equal(S.relinkElectrodes(D), 1);
  assert.equal(E.stims[2].eid, 'eA', 'rattachée par son nom');
  assert.equal(S.orphanStims(D).length, 1);
  assert.equal(S.linkCheck(D).dangling.length, 1);
  // règle 1 : une électrode retirée emporte ses stimulations et ses thermocoagulations, et les ramène
  const e0 = S.discard(D, {
    kind: 'électrode',
    list: 'explorations',
    id: E.id,
    field: 'electrodes',
    item: E.electrodes[0],
  });
  assert.deepEqual(
    [E.electrodes.map(e => e.name), E.stims.map(x => x.id), E.thermo.map(x => x.id)],
    [['B’'], ['s2'], ['t2']],
    'électrode A’ : ses deux stimulations et sa thermocoagulation sont parties avec elle'
  );
  assert.equal(e0.items.length, 4, 'une seule entrée de corbeille');
  assert.equal(S.linkCheck(D).dangling.length, 1, 'aucun lien rompu de plus');
  assert.ok(S.restoreTrash(D, e0.id).ok);
  assert.deepEqual(
    [E.electrodes.map(e => e.name).sort(), E.stims.map(x => x.id).sort(), E.thermo.map(x => x.id).sort()],
    [
      ['A’', 'B’'],
      ['s1', 's2', 's3'],
      ['t1', 't2'],
    ],
    'restaurées ensemble'
  );
  // règle 2 : un lien vers un objet de la corbeille dort
  const rec = S.bindRec({ id: S.uid('R'), title: 't', seizureId: Z.id, files: {} });
  E.recordings = [rec];
  rec.marks = { onset: 1, end: 2, user: [] };
  E.quant = [{ id: 'qJEU', name: 'EI', values: {} }];
  rec.quantIds = { ei: 'qJEU' };
  const g = S.addGalleryItem(D, { explorationId: E.id, seizureId: Z.id });
  const m = S.addMeeting(D, {});
  m.galleryIds.push(g.id);
  const eq = S.discard(D, { kind: 'jeu', list: 'explorations', id: E.id, field: 'quant', item: E.quant[0] });
  let C = S.linkCheck(D);
  assert.equal(C.dangling.length, 1);
  assert.ok(
    C.trashed.some(r => /quantIds\.ei$/.test(r.at)),
    'jeu à la corbeille : le renvoi du tracé dort'
  );
  assert.equal(rec.quantIds.ei, 'qJEU');
  S.restoreTrash(D, eq.id);
  assert.equal(S.linkCheck(D).trashed.length, 0, 'jeu restauré : le lien revit');
  // règle 3 : supprimé pour de bon → plus aucun renvoi
  S.discard(D, { kind: 'jeu', list: 'explorations', id: E.id, field: 'quant', item: E.quant[0] });
  S.remove(D, 'seizure', Z.id);
  const pr = S.purgeTrash(D);
  assert.ok(pr.n >= 2 && pr.unlinked >= 2, 'corbeille vidée : renvois retirés ' + JSON.stringify(pr));
  assert.ok(
    !('ei' in rec.quantIds) && !rec.sz[Z.id] && g.seizureId === null,
    'renvoi du tracé vers le jeu, rangement de la crise, crise de la capture : retirés'
  );
  C = S.linkCheck(D);
  assert.deepEqual(
    C.dangling.map(r => r.at.replace(/^explorations\[0\]\./, '')),
    ['thermo[1].eid'],
    'reste la thermocoagulation sans électrode'
  );
  // remise en ordre demandée : ce qui n'a plus d'électrode va à la corbeille, restaurable
  const R = S.settleLinks(D);
  assert.deepEqual(R, { relinked: 0, trashed: 1, marks: 0, unlinked: 0, results: 0 });
  assert.deepEqual(
    E.thermo.map(x => x.id),
    ['t1']
  );
  assert.equal(S.linkCheck(D).dangling.length, 0);
  assert.equal(D.trash[D.trash.length - 1].kind, 'orphans');
  assert.deepEqual(S.settleLinks(D), { relinked: 0, trashed: 0, marks: 0, unlinked: 0, results: 0 }, 'rien à refaire');
  // tableau d'identifiants et clé d'emplacement : retirés aussi
  m.galleryIds.push(S.uid('G'));
  m.gallerySlots[S.uid('G')] = 'x';
  m.hypothesisIds.push(S.uid('h'));
  assert.equal(S.unlinkDangling(D), 3);
  assert.deepEqual([m.galleryIds.length, Object.keys(m.gallerySlots).length, m.hypothesisIds.length], [1, 0, 0]);
}
// ---- marques posées sur les plots d'une électrode (désignés par son nom) : parties et revenues avec elle, suivies au renommage
{
  const D = S.newDossier({ pseudo: 'MARQ' }),
    E = S.addExploration(D, { kind: 'seeg' }),
    Z = S.addSeizure(D, E.id, {}),
    E2 = S.addExploration(D, { kind: 'seeg' }),
    Z2 = S.addSeizure(D, E2.id, {});
  E.electrodes = [
    { id: 'eA', name: 'A’', nContacts: 10 },
    { id: 'eB', name: 'B', nContacts: 10 },
  ];
  E2.electrodes = [{ id: 'fA', name: 'A’', nContacts: 10 }];
  Z.seeg.onset = { 'A’1': 'onset', 'A’2-3': 'early', 'B4': 'late' };
  Z2.seeg.onset = { 'A’1': 'onset' };
  E.inter = S.normalizeInter({
    lesional: { 'A’1': 1, 'B2': 1 },
    groups: [{ id: 'g1', label: 'G', contacts: ['A’1', 'A’2', 'B3'] }],
  });
  E.stims = [{ id: 's1', eid: 'eA', elec: 'A’', c1: 1, c2: 2 }];
  const P = S.addProcedure ? S.addProcedure(D, {}) : null;
  if (P) {
    P.resection = {
      contacts: [
        { e: 'eA', k: 1, how: 'manual' },
        { e: 'eB', k: 2, how: 'manual' },
      ],
      cavity: null,
    };
  }
  const t = S.discard(D, {
    kind: 'électrode',
    list: 'explorations',
    id: E.id,
    field: 'electrodes',
    item: E.electrodes[0],
  });
  assert.deepEqual(
    [Z.seeg.onset, Object.keys(E.inter.lesional), E.inter.groups[0].contacts, E.stims.length],
    [{ B4: 'late' }, ['B2'], ['B3'], 0],
    'électrode retirée : ses marques ne sont plus là'
  );
  assert.deepEqual(
    Z2.seeg.onset,
    { 'A’1': 'onset' },
    'l’électrode du même nom d’une autre exploration garde les siennes'
  );
  assert.equal(S.orphanMarks(D).length, 0);
  if (P) {
    const C = S.linkCheck(D);
    assert.ok(
      C.trashed.some(r => /resection\.contacts\[0\]\.e$/.test(r.at)),
      'contact réséqué d’une électrode à la corbeille : en sommeil'
    );
    assert.equal(C.dangling.length, 0);
  }
  Z.seeg.onset['B5'] = 'onset'; // noté entre-temps : gardé
  assert.ok(S.restoreTrash(D, t.id).ok);
  assert.deepEqual(
    [Z.seeg.onset, Object.keys(E.inter.lesional).sort(), E.inter.groups[0].contacts.slice().sort(), E.stims.length],
    [{ B4: 'late', B5: 'onset', 'A’1': 'onset', 'A’2-3': 'early' }, ['A’1', 'B2'], ['A’1', 'A’2', 'B3'], 1],
    'électrode restaurée : ses marques reviennent, ce qui a été noté depuis reste'
  );
  // renommage : ce qui a été noté sur l'électrode la suit
  const el = E.electrodes.find(e => e.id === 'eA');
  assert.equal(S.renameElectrode(D, E, el, 'TP’'), 6);
  el.name = 'TP’';
  assert.deepEqual(
    [
      Object.keys(Z.seeg.onset).sort(),
      Object.keys(E.inter.lesional).sort(),
      E.inter.groups[0].contacts.slice().sort(),
      E.stims[0].elec,
    ],
    [['B4', 'B5', 'TP’1', 'TP’2-3'], ['B2', 'TP’1'], ['B3', 'TP’1', 'TP’2'], 'TP’']
  );
  assert.equal(S.orphanMarks(D).length, 0);
  // électrode supprimée pour de bon : le contact réséqué qui la citait est retiré ; marques laissées par une ancienne version : comptées, mises à la corbeille sur demande
  const t2 = S.discard(D, { kind: 'électrode', list: 'explorations', id: E.id, field: 'electrodes', item: el });
  assert.ok(t2.patches.some(p => p.t === 'marks'));
  const pr = S.purgeTrash(D);
  if (P) {
    assert.equal(pr.unlinked, 1);
    assert.deepEqual(
      P.resection.contacts.map(c => c.e),
      ['eB']
    );
  }
  Z.seeg.onset['K1-2'] = 'onset';
  E.inter.lesional['K3'] = 1;
  assert.deepEqual(
    S.orphanMarks(D).map(x => [x.name, x.n]),
    [['K', 2]]
  );
  assert.equal(S.linkCheck(D).dangling.length, 0);
  assert.ok(
    !('K1' in S.onsetByContact(Z, E.electrodes)) && !S.interMarks(E).K3,
    'marque sur une électrode absente : pas montrée'
  );
  const R = S.settleLinks(D);
  assert.deepEqual(R, { relinked: 0, trashed: 0, marks: 2, unlinked: 0, results: 0 });
  assert.equal(S.orphanMarks(D).length, 0);
  assert.ok(!('K1-2' in Z.seeg.onset));
  const last = D.trash[D.trash.length - 1];
  assert.equal(last.items.length, 0);
  E.electrodes.push({ id: 'eK', name: 'K', nContacts: 5 });
  assert.ok(S.restoreTrash(D, last.id).ok);
  assert.equal(Z.seeg.onset['K1-2'], 'onset', 'marques restaurées une fois l’électrode recréée');
}
// ---- doublon d'une électrode refaite (même nom) : ses stimulations et ses marques restent, portées par celle qui la remplace ; échange de noms
{
  const D = S.newDossier({ pseudo: 'DOUBLON' }),
    E = S.addExploration(D, { kind: 'seeg' }),
    Z = S.addSeizure(D, E.id, {});
  E.electrodes = [
    { id: 'e1', name: 'A’' },
    { id: 'e2', name: "a'" },
    { id: 'e3', name: 'B' },
  ];
  E.stims = [
    { id: 's1', eid: 'e1', elec: 'A’', c1: 1, c2: 2 },
    { id: 's2', eid: 'e3', elec: 'B', c1: 1, c2: 2 },
  ];
  E.thermo = [];
  Z.seeg.onset = { 'A’1': 'onset', 'B2': 'early' };
  const t = S.discard(D, {
    kind: 'électrode',
    list: 'explorations',
    id: E.id,
    field: 'electrodes',
    item: E.electrodes[0],
  });
  assert.deepEqual(
    [t.items.length, E.stims.map(x => x.eid), Z.seeg.onset],
    [1, ['e2', 'e3'], { 'A’1': 'onset', 'B2': 'early' }],
    'doublon retiré seul'
  );
  E.electrodes[0].name = 'A’';
  assert.equal(
    S.renameElectrodes(D, E, [
      [E.electrodes[0], 'B'],
      [E.electrodes[1], 'A’'],
    ]),
    4
  );
  E.electrodes[0].name = 'B';
  E.electrodes[1].name = 'A’';
  assert.deepEqual(
    [Z.seeg.onset, E.stims.map(x => x.elec)],
    [{ B1: 'onset', 'A’2': 'early' }, ['B', 'A’']],
    'deux électrodes échangent leurs noms : chacune garde ses marques'
  );
  assert.equal(S.linkCheck(D).dangling.length, 0);
}
// ---- numérotation des plots : le signal reste sur son étiquette, l'image suit le plot physique
{
  const D = S.newDossier({ pseudo: 'NUMEROS' }),
    E = S.addExploration(D, { kind: 'seeg' }),
    Z = S.addSeizure(D, E.id, {}),
    P = S.addProcedure(D, {});
  E.electrodes = [
    { id: 'eN', name: 'NA', nContacts: 5 },
    { id: 'eO', name: 'OB', nContacts: 5 },
  ];
  E.stims = [{ id: 's1', eid: 'eN', elec: 'NA', c1: 1, c2: 2 }];
  E.thermo = [];
  Z.seeg.onset = { 'NA1-2': 'onset' };
  E.inter = S.normalizeInter({ lesional: { NA1: 1 } });
  E.quant = [{ id: 'q1', name: 'EI', values: { NA1: 0.9, NA2: 0.4 } }];
  E.elecNotes = { NA: 'note de NA' };
  P.resection = {
    contacts: [
      { e: 'eN', k: 1, how: 'manual' },
      { e: 'eN', k: 3, how: 'manual' },
      { e: 'eO', k: 1, how: 'manual' },
    ],
    cavity: null,
  };
  // le vrai plot 1 avait été oublié : ajouté en tête
  assert.equal(S.renumberContacts(D, E, E.electrodes[0], { at: 1, by: 1 }), 2);
  assert.deepEqual(
    P.resection.contacts.map(c => c.e + c.k),
    ['eN2', 'eN4', 'eO1'],
    'contacts réséqués : le « 1 » devient « 2 », l’autre électrode ne bouge pas'
  );
  assert.deepEqual(
    [Z.seeg.onset, Object.keys(E.inter.lesional), E.quant[0].values, [E.stims[0].c1, E.stims[0].c2]],
    [{ 'NA1-2': 'onset' }, ['NA1'], { NA1: 0.9, NA2: 0.4 }, [1, 2]],
    'ce qui vient du signal garde son étiquette'
  );
  // un faux plot retiré au milieu, puis le plot réséqué lui-même
  assert.equal(S.renumberContacts(D, E, E.electrodes[0], { at: 3, by: -1 }), 1);
  assert.deepEqual(
    P.resection.contacts.map(c => c.e + c.k),
    ['eN2', 'eN3', 'eO1']
  );
  assert.equal(S.renumberContacts(D, E, E.electrodes[0], { at: 2, by: -1 }), 2);
  assert.deepEqual(
    P.resection.contacts.map(c => c.e + c.k),
    ['eN2', 'eO1'],
    'plot réséqué retiré : sa mention disparaît, la suivante descend d’un rang'
  );
  assert.equal(S.renumberContacts(D, E, E.electrodes[0], { at: 9, by: 1 }), 0, 'ajout au-delà : rien à décaler');
  // notes de l'électrode : suivent le nom, partent et reviennent avec elle
  S.renameElectrode(D, E, E.electrodes[0], 'NB');
  E.electrodes[0].name = 'NB';
  assert.deepEqual(E.elecNotes, { NB: 'note de NA' });
  const t = S.discard(D, {
    kind: 'électrode',
    list: 'explorations',
    id: E.id,
    field: 'electrodes',
    item: E.electrodes[0],
  });
  assert.deepEqual(E.elecNotes, {});
  S.restoreTrash(D, t.id);
  assert.deepEqual(E.elecNotes, { NB: 'note de NA' });
}
console.log(`OK liens (${K.links} relevés) et codes lisibles`);
