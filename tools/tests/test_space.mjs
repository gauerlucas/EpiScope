// node tools/tests/test_space.mjs — ligne v4 (lot 5a) : temps d'imagerie (calculés des dates) et ancre d'une exploration.
import { STORE_SRC } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
for (const f of ['core', 'provenance', ...STORE_SRC.map(x => x.slice(0, -3))])
  vm.runInThisContext(fs.readFileSync(`src/${f}.js`, 'utf8'));
const S = globalThis.SV.Store,
  d = S.newDossier({ pseudo: 'ESP' });
d.patient.birthYear = '2010';
assert.deepEqual(S.timePoints(d), []);
const p1 = S.addExploration(d, { kind: 'phase1', start: '2024-11-04', end: '2024-11-08' }),
  seeg = S.addExploration(d, { kind: 'seeg', start: '2025-03-10', end: '2025-03-24' });
assert.equal(seeg.anchorId, null, 'champ créé par le modèle');
assert.equal(S.anchorOf(d, seeg), null, 'aucune IRM anatomique');
const t1 = S.addImaging(d, { modality: 'T1', label: 'T1 2024', date: '2024-10-01', ref: true }),
  fl = S.addImaging(d, { modality: 'FLAIR', label: 'FLAIR', date: '2025-02-20' }),
  pet = S.addImaging(d, { modality: 'PET', label: 'TEP', date: '2024-12-15' });
const ct = S.addImaging(d, { modality: 'CT', label: 'Scanner post-implantation', date: '2025-03-11' }),
  t1b = S.addImaging(d, { modality: 'T1', label: 'T1 post-op', date: '2026-01-20' }),
  nd = S.addImaging(d, { modality: 'T2', label: 'T2 sans date', date: '' });
// temps d'imagerie : 6 mois depuis le début du temps ; le scanner du séjour SEEG et la FLAIR de février tombent dans le premier temps (≤ 6 mois d'octobre) ; le post-op est un autre temps
let T = S.timePoints(d);
assert.deepEqual(
  T.map(t => [t.from, t.to, t.images.map(i => i.label)]),
  [
    ['2024-10-01', '2025-03-11', ['T1 2024', 'TEP', 'FLAIR', 'Scanner post-implantation']],
    ['2026-01-20', '2026-01-20', ['T1 post-op']],
    ['', '', ['T2 sans date']],
  ]
);
assert.equal(
  S.timePoints(d, { gapMonths: 3 }).length,
  4,
  'écart réglable : 3 mois → la FLAIR et le scanner forment un autre temps'
);
d.patient.birthYear = '2023';
assert.equal(S.timePoints(d).length, 4, 'avant 3 ans : 3 mois');
d.patient.birthYear = '2010';
// même séjour : deux images du séjour SEEG restent ensemble même avec un écart réglé très court
const mr = S.addImaging(d, { modality: 'T1', label: 'T1 du séjour', date: '2025-03-20' });
assert.ok(
  S.timePoints(d, { gapMonths: 0.1 }).some(t => t.images.includes(ct) && t.images.includes(mr) && t.stayId === seeg.id)
);
// ancre proposée : la T1 la plus proche AVANT le début (pas la FLAIR, plus proche ; pas la T1 du séjour, faite après)
let a = S.anchorOf(d, seeg);
assert.equal(a.im, t1);
assert.equal(a.auto, true);
assert.equal(a.days, 160);
assert.equal(a.isRef, true);
assert.equal(S.anchorOf(d, p1).im, t1);
// aucune T1 avant : la plus proche après ; choisie : elle prime, et dit si ce n'est pas la référence du dossier
const early = S.addExploration(d, { kind: 'phase1', start: '2024-06-01' });
a = S.anchorOf(d, early);
assert.equal(a.im, t1);
assert.ok(a.days < 0, 'image faite après le début');
assert.equal(S.setAnchor(d, seeg, pet.id), false, 'une TEP n’est pas une ancre');
assert.equal(S.setAnchor(d, seeg, mr.id), true);
a = S.anchorOf(d, seeg);
assert.deepEqual([a.im.label, a.auto, a.isRef, a.days], ['T1 du séjour', false, false, -10]);
assert.equal(S.setAnchor(d, seeg, null), true);
assert.equal(S.anchorOf(d, seeg).auto, true);
if (S.linkCheck) {
  S.setAnchor(d, seeg, mr.id);
  assert.equal(S.linkCheck(d).dangling.length, 0, 'ex.anchorId est un lien du dossier');
}
const b0 = JSON.stringify(d);
S.timePoints(d);
S.anchorOf(d, seeg);
assert.equal(JSON.stringify(d), b0, 'regarder n’écrit rien');

// ---- lot 5b : écart prévu / réalisé (repère de l'IRM de référence, trajectoire chirurgicale seulement)
{
  const near = (x, y) => Math.abs(x - y) < 0.06;
  const spec = {
    id: 'e1',
    name: 'A',
    plan: { tip: [10, 20, 30], entry: [10, 20, 80] },
    real: { tip: [13, 24, 32], entry: [13, 24, 70], contacts: [[13, 24, 32]], checked: true },
  };
  let dv = S.planDeviation(spec);
  assert.ok(
    near(dv.tip, Math.sqrt(29)) && dv.lateral === 5 && dv.depth === 2 && dv.angle === 0 && dv.checked,
    JSON.stringify(dv)
  );
  // plus profond que prévu de 3 mm, sans écart latéral ; axe incliné de 90° / 45°
  dv = S.planDeviation({
    plan: { tip: [0, 0, 0], entry: [0, 0, 50] },
    real: { tip: [0, 0, -3], entry: [0, 50, -3], contacts: [] },
  });
  assert.deepEqual([dv.tip, dv.lateral, dv.depth, dv.angle], [3, 0, -3, 90]);
  dv = S.planDeviation({
    plan: { tip: [0, 0, 0], entry: [0, 0, 50] },
    real: { tip: [0, 0, 0], entry: [0, 30, 30], contacts: [] },
  });
  assert.deepEqual([dv.tip, dv.angle], [0, 45]);
  // le résultat ne dépend pas du repère : même écart après une rotation + translation des deux trajectoires
  const Rz = p => [-p[1] + 7, p[0] - 4, p[2] + 11],
    sp2 = {
      plan: { tip: Rz(spec.plan.tip), entry: Rz(spec.plan.entry) },
      real: { tip: Rz(spec.real.tip), entry: Rz(spec.real.entry), contacts: [] },
    };
  const d2 = S.planDeviation(sp2),
    d1 = S.planDeviation(spec);
  assert.ok(
    near(d1.tip, d2.tip) && near(d1.lateral, d2.lateral) && near(d1.depth, d2.depth) && near(d1.angle, d2.angle),
    'invariant par changement de repère rigide'
  );
  // pas mesuré : cible posée sur le gabarit, électrode sans reconstruction, trajectoire dégénérée
  assert.equal(S.planDeviation({ target: [1, 2, 3], real: spec.real }), null);
  assert.equal(S.planDeviation({ plan: spec.plan }), null);
  assert.equal(S.planDeviation({ plan: { tip: [0, 0, 0], entry: [0, 0, 0.2] }, real: spec.real }), null);
  const D = S.planDeviations({
    electrodes: [
      spec,
      {
        id: 'e2',
        name: 'B',
        plan: { tip: [0, 0, 0], entry: [0, 0, 50] },
        real: { tip: [1, 0, 0], entry: [1, 0, 50], contacts: [] },
      },
      { id: 'e3', name: 'C', target: [0, 0, 0] },
    ],
  });
  assert.equal(D.n, 2);
  assert.equal(D.max, d1.tip);
  assert.ok(near(D.median, (1 + d1.tip) / 2));
}
// ---- lot 5b : versions gardées de la localisation
{
  const D = S.newDossier({ pseudo: 'LOC' }),
    E = S.addExploration(D, { kind: 'seeg', start: '2025-03-10' });
  assert.deepEqual(E.locVersions, []);
  const mk = (id, name, x) => ({
    id,
    name,
    plan: { tip: [x, 0, 0], entry: [x, 0, 50] },
    real: {
      tip: [x, 0, 0],
      entry: [x, 0, 40],
      n: 2,
      contacts: [
        [x, 0, 0],
        [x, 0, 3.5],
      ],
      checked: true,
    },
  });
  assert.equal(S.addLocVersion(D, E, 'LG'), null, 'rien à garder sans reconstruction');
  E.electrodes = [mk('a', 'A', 0), mk('b', 'B', 10), { id: 'c', name: 'C', target: [1, 2, 3] }];
  const v1 = S.addLocVersion(D, E, 'LG');
  assert.ok(v1 && v1.n === 2 && v1.contacts === 4);
  assert.equal(S.addLocVersion(D, E, 'LG'), null, 'identique à la dernière version : rien de plus');
  // on refait la localisation : B bouge de 2 mm, une électrode D apparaît
  E.electrodes[1].real.contacts = [
    [10, 2, 0],
    [10, 2, 3.5],
  ];
  E.electrodes[1].real.tip = [10, 2, 0];
  E.electrodes.push(mk('d', 'D', 20));
  const v2 = S.addLocVersion(D, E, 'MB');
  assert.ok(v2);
  let L = S.locVersions(E);
  assert.deepEqual(
    L.map(x => [x.v.id === v2.id, x.inService, x.moved, x.maxMove, x.added]),
    [
      [true, true, 0, 0, 0],
      [false, false, 1, 2, 1],
    ],
    'la plus récente d’abord ; écart avec l’état présent'
  );
  assert.deepEqual(
    v1.electrodes.b.real.contacts[0],
    [10, 0, 0],
    'une version gardée ne bouge plus quand l’état présent change'
  );
  // remettre la première en service : B revient, D (prévue) perd sa reconstruction ; l'état d'avant reste gardé
  const r = S.useLocVersion(D, E, v1.id, 'LG');
  assert.deepEqual(r, { restored: 2, cleared: 1, missing: 0 });
  assert.deepEqual(E.electrodes[1].real.contacts[0], [10, 0, 0]);
  assert.ok(!E.electrodes[3].real);
  L = S.locVersions(E);
  assert.equal(L.length, 2);
  assert.deepEqual(
    L.map(x => x.inService),
    [false, true]
  );
  assert.equal(S.useLocVersion(D, E, 'inconnue'), null);
  const b1 = JSON.stringify(D);
  S.locVersions(E);
  S.planDeviations(E);
  assert.equal(JSON.stringify(D), b1, 'regarder n’écrit rien');
}
// côté relu sur la géométrie : la sortie du crâne décide, pas la pointe qui franchit la ligne médiane ; côté choisi à la main gardé ;
// ligne médiane du patient décalée (lat) ; la copie de l'espace de travail se corrige de la même façon
{
  const mk = (hemi, tipX, entryX, o) =>
    Object.assign(
      {
        hemi,
        real: {
          tip: [tipX, 0, 0],
          entry: [entryX, 0, 0],
          contacts: [0, 1, 2, 3, 4, 5, 6, 7].map(k => [tipX + ((entryX - tipX) * k) / 7, 0, 0]),
        },
      },
      o || {}
    );
  const L = [
    mk('R', 4, -50),
    mk('R', 4, -50, { hemiManual: true }),
    mk('L', -3, 48),
    mk('L', -20, -60),
    { hemi: 'R', target: [1, 2, 3] },
  ];
  assert.equal(S.fixSides(L), 2);
  assert.deepEqual(
    L.map(e => e.hemi),
    ['L', 'R', 'R', 'L', 'R']
  );
  assert.equal(S.fixSides(L), 0, 'idempotent');
  const M = [mk('R', 9, 6.5)];
  assert.equal(
    S.fixSides(M, p => p[0] - 8),
    1,
    'ligne médiane du patient à x = 8 : électrode sagittale à gauche'
  );
  assert.equal(M[0].hemi, 'L');
}
// un projet d'implantation supprimé va à la corbeille du dossier (le projet ouvert comme un projet rangé)
{
  const d9 = S.newDossier({ pseudo: 'PROJ' }),
    x9 = S.addExploration(d9, { kind: 'seeg', start: '2025-01-01' });
  x9.electrodes = [{ id: 'e1', name: 'A', hemi: 'L', target: [1, 2, 3] }];
  S.addProject(d9, x9, { name: 'Variante', copy: true });
  const P9 = S.projectsOf(x9);
  assert.equal(P9.length, 2);
  const t0 = d9.trash.length,
    other = P9.find(p => !p.active),
    cur = P9.find(p => p.active);
  assert.ok(S.removeProject(d9, x9, other.id));
  assert.equal(d9.trash.length, t0 + 1);
  assert.equal(d9.trash[d9.trash.length - 1].kind, 'projet d’implantation');
  assert.equal(S.projectsOf(x9).length, 1);
  assert.ok(S.removeProject(d9, x9, cur.id));
  assert.equal(d9.trash.length, t0 + 2, 'le projet ouvert aussi');
  assert.equal(x9.electrodes.length, 0);
  assert.equal(x9.projects.length, 0, 'rien ne reste parmi les projets');
}
// orientation de départ d'une vue 3D du staff : le côté qui pèse le plus, face latérale ou médiale selon la profondeur, dessus / dessous si nettement
{
  const C = { L: [-34, -18, 16], R: [34, -18, 16] },
    V = pts => globalThis.SV.bestView(pts, C),
    pt = (x, y, z, w, hemi) => ({ p: [x, y, z], w, hemi });
  assert.equal(V([]), 'latL');
  assert.equal(V([pt(-55, 0, 10, 1, 'L'), pt(-50, 10, 20, 1, 'L')]), 'latL');
  assert.equal(V([pt(52, 0, 10, 1, 'R')]), 'latR');
  assert.equal(V([pt(-6, 30, 20, 1, 'L'), pt(-8, 20, 30, 1, 'L')]), 'medL', 'cingulaire : face médiale');
  assert.equal(V([pt(-26, -15, -14, 1, 'L')]), 'medL', 'hippocampe : face médiale, pas le dessous');
  assert.equal(
    V([pt(-55, 0, 10, 0.02, 'L'), pt(-55, 5, 12, 0.02, 'L'), pt(-55, 9, 8, 0.02, 'L'), pt(7, 25, 22, 1, 'R')]),
    'medR',
    'la valeur la plus forte décide du côté et de la face'
  );
  assert.equal(V([pt(-30, -40, 70, 1, 'L')]), 'sup');
  assert.equal(V([pt(-30, 30, -30, 1, 'L')]), 'infRad');
}
// lot 5c : liens d'espace, transformation en service (jamais de repli silencieux), tableau des images par temps
{
  const d5 = S.newDossier({ pseudo: 'LIENS' });
  d5.patient.birthYear = 2008;
  const pet = S.addImaging(d5, { modality: 'PET', label: 'TEP', date: '2015-10-19' }),
    t1 = S.addImaging(d5, { modality: 'T1', label: 'T1', date: '2021-05-20', ref: true }),
    ct = S.addImaging(d5, { modality: 'CT', label: 'scanner', date: '2021-05-31' }),
    fl = S.addImaging(d5, { modality: 'FLAIR', label: 'FLAIR', date: '2021-05-21' });
  S.setReference(d5, t1);
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  assert.equal(S.spaceLink(d5, t1).state, 'ref');
  assert.equal(S.spaceLink(d5, ct).state, 'none');
  assert.throws(() => S.transformInService(d5, ct), /pas encore recalée/);
  assert.equal(S.transformInService(d5, ct, { optional: true }), null);
  S.addRegVersion(d5, ct, { T: I4, refId: t1.id });
  assert.equal(S.spaceLink(d5, ct).state, 'check');
  let T = S.transformInService(d5, ct);
  assert.equal(T.kind, 'rigid');
  assert.deepEqual(T.T, I4);
  assert.equal(T.validated, false);
  S.validateReg(d5, ct, T.key, true, 'LG');
  assert.equal(S.spaceLink(d5, ct).state, 'ok');
  assert.equal(S.transformInService(d5, t1).kind, 'identity');
  S.addRegVersion(d5, pet, { T: I4, refId: 'autre-référence' });
  assert.equal(S.spaceLink(d5, pet).state, 'other');
  assert.throws(() => S.transformInService(d5, pet), /autre référence/);
  const B = S.imagesBoard(d5);
  assert.equal(B.ref.id, t1.id);
  assert.equal(B.points.length, 2);
  assert.equal(B.todo, 2, 'TEP (autre référence) et FLAIR (jamais recalée)');
  const p0 = B.points[0],
    p1 = B.points[1];
  assert.equal(p0.rows.length, 1);
  assert.equal(p0.anchor, null, 'un temps sans IRM ni scanner n’a pas d’ancre');
  assert.ok(p0.growing && p0.apart > 5, 'TEP faite 5 ans avant la référence, chez un enfant : le cerveau a changé');
  assert.equal(p1.anchor.id, t1.id);
  assert.ok(!p1.growing);
  assert.deepEqual(p1.rows.map(r => r.link.state).sort(), ['none', 'ok', 'ref']);
  assert.equal(p1.rows.filter(r => r.isAnchor).length, 1);
  assert.equal(S.anchorOfPoint(d5, { images: [ct] }).id, ct.id, 'à défaut d’IRM : le scanner, ancre provisoire');
  assert.equal(B.mni, null);
}
// lot 5d : changement de référence — ce qui en dépend est dit, les recalages des autres images sont composés (algèbre rigide exacte)
{
  if (!globalThis.SV.Mat4) vm.runInThisContext(fs.readFileSync('src/nifti.js', 'utf8'));
  const M4 = globalThis.SV.Mat4,
    close = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) < (e || 1e-4));
  const d6 = S.newDossier({ pseudo: 'REF' }),
    O = S.addImaging(d6, { modality: 'T1', label: 'T1 ancien', date: '2020-01-01', ref: true }),
    N = S.addImaging(d6, { modality: 'T1', label: 'T1 nouveau', date: '2021-01-01' }),
    X = S.addImaging(d6, { modality: 'CT', label: 'scanner', date: '2021-01-05' }),
    Y2 = S.addImaging(d6, { modality: 'PET', label: 'TEP', date: '2021-01-06' });
  S.setReference(d6, O);
  const c = Math.cos(0.3),
    sn = Math.sin(0.3),
    T_NO = [c, -sn, 0, 4, sn, c, 0, -7, 0, 0, 1, 2.5, 0, 0, 0, 1],
    T_XO = [1, 0, 0, 10, 0, c, -sn, 0, 0, sn, c, 3, 0, 0, 0, 1];
  S.addRegVersion(d6, N, { T: T_NO, refId: O.id });
  S.addRegVersion(d6, X, { T: T_XO }); /* le second sans référence notée, comme un recalage d'avant */
  const x6 = S.addExploration(d6, { kind: 'seeg', start: '2021-01-04' });
  x6.electrodes = [
    { id: 'e1', name: 'A', hemi: 'L', real: { refId: O.id, tip: [1, 2, 3], entry: [40, 2, 3], contacts: [[1, 2, 3]] } },
  ];
  const I = S.referenceImpact(d6, N);
  assert.equal(I.electrodes, 1);
  assert.ok(I.map && I.any && I.images >= 1);
  assert.equal(S.referenceImpact(d6, O).any, false, 'même référence : rien');
  const mp = S.referenceMap(d6, O, N);
  assert.equal(mp.via, 'inverse');
  const p = [12, -5, 30],
    q = M4.apply(M4.from(mp.M), ...p);
  assert.ok(
    close(M4.apply(M4.from(T_NO), ...q), p),
    'monde(ancienne) → monde(nouvelle) : inverse du recalage de la nouvelle sur l’ancienne'
  );
  const R6 = S.setReference(d6, N);
  assert.equal(
    R6.composed,
    2,
    'ancienne référence et scanner : recalages composés ; la TEP, jamais recalée, reste à recaler'
  );
  assert.equal(S.refImaging(d6).id, N.id);
  assert.equal(S.spaceLink(d6, O).state, 'check');
  assert.equal(S.spaceLink(d6, X).state, 'check');
  assert.equal(S.spaceLink(d6, Y2).state, 'none');
  assert.equal(S.regVersions(d6, X).find(v => v.active).label, 'recalée (composée)');
  // un point du scanner : son image dans le monde de l'ancienne référence, portée dans la nouvelle, égale son image par le recalage composé
  const pc = [5, 6, 7],
    viaOld = M4.apply(M4.from(mp.M), ...M4.apply(M4.from(T_XO), ...pc));
  assert.ok(close(M4.apply(M4.from(S.transformInService(d6, X).T), ...pc), viaOld, 1e-3));
  assert.ok(close(M4.apply(M4.from(S.transformInService(d6, O).T), ...p), q, 1e-3));
  assert.equal(X.regs.filter(r => !r.refId).length, 0, 'le recalage d’avant porte maintenant sa référence');
  // lot 5e : les positions suivent la référence (ré-exprimées par le passage rigide), et disent d'où elles viennent
  const e6 = x6.electrodes[0];
  assert.ok(
    close(e6.real.tip, M4.apply(M4.from(mp.M), 1, 2, 3), 0.011),
    'pointe ré-exprimée dans la nouvelle référence'
  );
  assert.equal(e6.real.refId, N.id);
  assert.deepEqual(
    [e6.real.moved.from, e6.real.moved.validated],
    [O.id, false],
    'origine notée ; recalage non validé : à vérifier'
  );
  assert.equal(R6.moved.electrodes, 1);
  assert.ok(/1 électrode/.test(R6.moved.text));
  const back = S.setReference(d6, O);
  assert.equal(back.composed, 0, 'retour : les recalages d’origine reprennent du service');
  assert.ok(close(S.transformInService(d6, X).T, T_XO));
  assert.equal(S.spaceLink(d6, N).state, 'check');
  assert.ok(
    close(e6.real.tip, [1, 2, 3], 0.021) && e6.real.refId === O.id && !e6.real.moved,
    'retour : positions d’origine, plus de trace de passage'
  );
}
// lot 5e : ré-expression complète — électrodes, trajectoire, détection, versions, ROI, anatomie (MNI inchangé), images dérivées
{
  vm.runInThisContext(fs.readFileSync('src/imaging/warp.js', 'utf8'));
  const M4 = globalThis.SV.Mat4,
    close = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) < (e || 1e-4)),
    I16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const d7 = S.newDossier({ pseudo: 'REX' }),
    O = S.addImaging(d7, { modality: 'T1', label: 'T1 2020', date: '2020-01-01', ref: true }),
    N = S.addImaging(d7, { modality: 'T1', label: 'T1 2021', date: '2021-01-01' });
  S.setReference(d7, O);
  const c = Math.cos(0.2),
    sn = Math.sin(0.2),
    T_NO = [c, 0, sn, 3, 0, 1, 0, -6, -sn, 0, c, 2, 0, 0, 0, 1];
  const g = S.addRegVersion(d7, N, { T: T_NO, refId: O.id });
  S.setValidated(g, true, 'essai');
  const vol = S.addVolume(d7, { kind: 'roi', label: 'Volume', refId: O.id }),
    fine = S.addImaging(d7, {
      modality: 'PET',
      label: 'TEP · précis',
      coreg: { T: I16.slice(), refId: O.id },
      derived: { kind: 'finereg', from: 'x' },
    });
  const ex = S.addExploration(d7, { kind: 'seeg', start: '2020-02-01' }),
    C0 = [
      [10, 20, 30],
      [13.5, 20, 30],
      [17, 20, 30],
    ];
  ex.electrodes = [
    {
      id: 'e1',
      name: 'A',
      hemi: 'L',
      target: [-30, -10, -15],
      plan: { tip: [9, 21, 30], entry: [60, 21, 30] },
      real: { refId: O.id, tip: C0[0].slice(), entry: [60, 20, 30], contacts: C0.map(x => x.slice()) },
    },
  ];
  ex.ctDetect = {
    imagingId: 'ct',
    items: [{ id: 'i1', tip: [10, 20, 30], entry: [60, 20, 30], dir: [1, 0, 0], contacts: C0.map(x => x.slice()) }],
  };
  S.addLocVersion(d7, ex, 'essai', 'avant');
  const roi = S.addRoi(d7, { p: [5, 5, 5] });
  const toT = [1.05, 0.02, 0, 2, -0.02, 1.1, 0.03, -4, 0, -0.03, 0.98, 6, 0, 0, 0, 1],
    toD = [1, 0, 0, -1, 0, 1, 0, 2, 0, 0, 1, -3, 0, 0, 0, 1];
  d7.anatomy = {
    status: 'done',
    refImagingId: O.id,
    files: {},
    toTemplate: toT.slice(),
    toDisplay: toD.slice(),
    brainCenter: [1, -2, 3],
    midX: 0.4,
    landmarks: { 17: [-25, -10, -12, 900] },
    mni: { method: 'tps', steps: [{ kind: 'affine', T: toT.map(v => v * 1) }], previous: { method: 'affine' } },
  };
  const mni0 = C0.map(p => S.toMNI(d7, p)),
    disp0 = C0.map(p => M4.apply(M4.from(toD), ...p)),
    vox = [12, 30, 44],
    aff = [1, 0, 0, -90, 0, 1, 0, -120, 0, 0, 1, -70, 0, 0, 0, 1],
    w0 = M4.apply(M4.from(aff), ...vox);
  const I = S.referenceImpact(d7, N);
  assert.ok(I.follows && I.validated, 'un passage rigide validé existe : tout suivra');
  const mp = S.referenceMap(d7, O, N),
    M = M4.from(mp.M),
    R = S.setReference(d7, N),
    e = ex.electrodes[0];
  assert.deepEqual(
    [
      R.moved.electrodes,
      R.moved.plans,
      R.moved.detections,
      R.moved.versions,
      R.moved.rois,
      R.moved.anatomy,
      R.moved.derived,
      R.moved.validated,
    ],
    [1, 1, 1, 1, 1, true, 2, true]
  );
  C0.forEach((p, i) => assert.ok(close(e.real.contacts[i], M4.apply(M, ...p), 0.011), 'plot ' + (i + 1)));
  assert.ok(e.real.moved.validated && e.real.refId === N.id);
  assert.ok(close(e.plan.tip, M4.apply(M, 9, 21, 30), 0.011) && e.plan.refId === N.id, 'trajectoire chirurgicale');
  assert.deepEqual(e.target, [-30, -10, -15], 'cible du gabarit : inchangée');
  const it = ex.ctDetect.items[0];
  assert.ok(
    close(it.dir, M4.applyDir(M, 1, 0, 0), 1e-5) && close(it.contacts[2], e.real.contacts[2], 0.011),
    'détection du scanner : points et direction'
  );
  assert.ok(
    close(ex.locVersions[0].electrodes.e1.real.contacts[1], e.real.contacts[1], 0.011),
    'version gardée de la localisation'
  );
  assert.ok(close(roi.p, M4.apply(M, 5, 5, 5), 0.011));
  // l'anatomie suit : coordonnées MNI et d'affichage d'un plot inchangées ; volumes des fichiers placés par le passage
  e.real.contacts.forEach((p, i) => {
    assert.ok(close(S.toMNI(d7, p), mni0[i], 0.03), 'MNI du plot ' + (i + 1) + ' inchangé');
    assert.ok(close(M4.apply(M4.from(d7.anatomy.toDisplay), ...p), disp0[i], 0.03), 'affichage inchangé');
  });
  const an = d7.anatomy;
  assert.equal(an.refImagingId, N.id);
  assert.equal(an.frame.imageId, O.id);
  assert.ok(an.frame.validated);
  assert.equal(an.midX, 0.4);
  assert.ok(an.mni.steps[0].frame && an.mni.steps.length === 2);
  assert.ok(
    close(M4.apply(S.anatVolFrame(d7, aff), ...vox), M4.apply(M, ...w0), 1e-3),
    'voxel d’un volume de l’anatomie : placé dans le monde d’aujourd’hui'
  );
  assert.ok(
    close(S.anatUnframe(d7, M4.apply(M, 7, 8, 9)), [7, 8, 9], 1e-3),
    'point d’aujourd’hui → monde des fichiers'
  );
  assert.ok(close(an.landmarks[17].slice(0, 3), M4.apply(M, -25, -10, -12), 0.011) && an.landmarks[17][3] === 900);
  assert.ok(
    close(vol.derived.frame.M, mp.M, 1e-5) &&
      vol.derived.frame.home === O.id &&
      vol.derived.world === N.id &&
      !vol.coreg &&
      close(fine.coreg.T, I16) &&
      fine.coreg.refId === N.id &&
      fine.derived.frame,
    'images dérivées : passage noté, fichier non réécrit'
  );
  assert.ok(
    close(M4.apply(S.volumeFrame(vol, aff), ...vox), M4.apply(M, ...w0), 1e-3),
    'voxel d’une image dérivée : placé dans le monde d’aujourd’hui'
  );
  globalThis.window = globalThis;
  if (!globalThis.SV.Trust) vm.runInThisContext(fs.readFileSync('src/trust.js', 'utf8'));
  assert.equal(globalThis.SV.Trust.of.electrode(d7, ex, e).status, 'check', 'électrode ré-exprimée : plus « périmé »');
  // retour : tout revient
  const B = S.setReference(d7, O);
  assert.ok(B.moved.anatomy);
  C0.forEach((p, i) => assert.ok(close(e.real.contacts[i], p, 0.021)));
  assert.ok(
    !d7.anatomy.frame &&
      d7.anatomy.mni.steps.length === 1 &&
      !d7.anatomy.mni.steps[0].frame &&
      close(d7.anatomy.toTemplate, toT, 1e-4) &&
      d7.anatomy.refImagingId === O.id,
    'anatomie revenue chez elle'
  );
  assert.ok(!vol.derived.frame && vol.derived.world === O.id && !e.real.moved && close(roi.p, [5, 5, 5], 0.021));
  // sans passage rigide connu : rien n'est déplacé, tout reste dans l'ancien repère (périmé)
  const Z = S.addImaging(d7, { modality: 'T1', label: 'T1 sans recalage', date: '2022-01-01' }),
    Rz = S.setReference(d7, Z);
  assert.equal(Rz.moved, null);
  assert.equal(e.real.refId, O.id);
  assert.equal(globalThis.SV.Trust.of.electrode(d7, ex, e).status, 'stale');
  assert.equal(vol.derived.world, O.id);
  assert.equal(roi.refId, O.id);
  const late = S.addVolume(d7, { kind: 'roi', label: 'Volume dessiné sur la troisième' });
  S.addRegVersion(d7, O, { T: T_NO, refId: Z.id });
  const Rb = S.setReference(d7, O);
  assert.equal(Rb.moved.derived, 1, 'retour par un passage : seul le volume écrit dans le monde quitté est porté');
  assert.ok(
    late.derived.frame && !vol.derived.frame && Rb.moved.electrodes === 0 && close(e.real.contacts[0], C0[0], 0.021),
    'ce qui était resté dans l’ancien repère n’est pas déplacé'
  );
}
// lot 5f : plots dans la cavité selon le recalage (rigide / déformable), plots portés sur l'IRM post-opératoire, déplacement par plot
{
  const M4 = globalThis.SV.Mat4,
    close = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) < (e || 1e-4));
  const d8 = S.newDossier({ pseudo: 'POST' }),
    T1 = S.addImaging(d8, { modality: 'T1', label: 'T1 pré', date: '2021-01-01', ref: true }),
    PO = S.addImaging(d8, { modality: 'T1', timepoint: 'postop', label: 'T1 post', date: '2022-01-01' });
  S.setReference(d8, T1);
  S.addRegVersion(d8, PO, { T: [1, 0, 0, 2, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: T1.id });
  const ex = S.addExploration(d8, { kind: 'seeg', start: '2021-02-01' });
  assert.deepEqual(ex.derivedSets, [], 'champ créé par le modèle');
  ex.electrodes = [
    {
      id: 'eA',
      name: 'A’',
      hemi: 'L',
      real: {
        refId: T1.id,
        date: '2021-02-02',
        tip: [0, 0, 0],
        entry: [30, 0, 0],
        contacts: [
          [0, 0, 0],
          [3.5, 0, 0],
          [7, 0, 0],
        ],
      },
    },
    {
      id: 'eB',
      name: 'B',
      hemi: 'R',
      real: {
        refId: T1.id,
        date: '2021-02-02',
        tip: [0, 20, 0],
        entry: [-30, 20, 0],
        contacts: [
          [0, 20, 0],
          [-3.5, 20, 0],
        ],
      },
    },
  ];
  const p = S.addProcedure
    ? S.addProcedure(d8, { type: 'resection', date: '2021-06-01' })
    : (d8.procedures.push({ id: 'p1', type: 'resection' }), d8.procedures[d8.procedures.length - 1]);
  const cavR = S.addVolume(d8, { kind: 'cavity', label: 'cavité (rapide)', derived: { method: 'auto', from: PO.id } }),
    cavD = S.addVolume(d8, { kind: 'cavity', label: 'cavité (précise)', derived: { method: 'cavity2', from: PO.id } });
  assert.equal(S.cavityKind(cavR), 'rigid');
  assert.equal(S.cavityKind(cavD), 'deformable');
  S.setResected(d8, p, [{ e: 'eA', k: 1 }], 'manual');
  let C = S.resectionColumns(d8, p);
  assert.deepEqual(
    [C.rows.length, C.has.rigid, C.has.deformable, C.rows[0].declared, C.rows[0].rigid, C.rows[1].declared],
    [5, false, false, true, null, false],
    'sans cavité : colonnes non calculées'
  );
  S.setCavityInside(d8, p, cavR, [
    { e: 'eA', k: 1 },
    { e: 'eA', k: 2 },
  ]);
  S.setCavityInside(d8, p, cavD, [{ e: 'eA', k: 1 }]);
  C = S.resectionColumns(d8, p);
  assert.deepEqual(
    C.rows.slice(0, 3).map(r => [r.name, r.declared, r.rigid, r.deformable]),
    [
      ["A'1", true, true, true],
      ["A'2", false, true, false],
      ["A'3", false, false, false],
    ]
  );
  assert.equal(C.differ, 1, 'un plot dans la cavité en rigide et pas en déformable');
  assert.equal(p.resection.inside.rigid.imagingId, cavR.id);
  // plots portés : le tissu du plot A’1 se retrouve 4 mm plus loin dans l'IRM post-opératoire, B ne bouge presque pas
  const fine = S.addImaging(d8, {
    modality: 'T1',
    label: 'T1 post · précis',
    coreg: { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: T1.id },
    derived: { kind: 'finereg', from: PO.id, xfm: 'derivatives/coreg/x.json.gz' },
  });
  assert.equal(S.addDerivedSet(d8, ex, { positions: { eA: [[0, 0, 0]] } }), null, 'nombre de plots différent : refusé');
  const set = S.addDerivedSet(d8, ex, {
    imageId: PO.id,
    linkId: fine.id,
    by: 'essai',
    version: '5.4',
    positions: {
      eA: [
        [0, 4, 0],
        [3.5, 3, 0],
        [7, 1, 0],
      ],
      eB: [
        [0, 20, 0.5],
        [-3.5, 20, 0],
      ],
      eZ: [[1, 1, 1]],
    },
  });
  assert.deepEqual([set.n, set.max, set.median, Object.keys(set.positions).sort().join()], [5, 4, 1, 'eA,eB']);
  assert.equal(S.derivedSetOf(ex, PO.id), set);
  assert.equal(S.derivedSetOf(ex, 'autre'), null);
  const Sh = S.contactShifts(ex, set);
  assert.deepEqual(
    Sh.byElec.map(e => [e.name, e.max]),
    [
      ['A’', 4],
      ['B', 0.5],
    ]
  );
  assert.deepEqual(Sh.rows[0], { eid: 'eA', name: "A'1", k: 1, mm: 4 });
  assert.deepEqual(S.derivedPosition(set, ex.electrodes[0], 2), [3.5, 3, 0]);
  assert.deepEqual(ex.electrodes[0].real.contacts[0], [0, 0, 0], 'la position mesurée n’est jamais remplacée');
  assert.equal(S.derivedSetState(d8, ex, set), 'ok');
  const set2 = S.addDerivedSet(d8, ex, {
    imageId: PO.id,
    linkId: fine.id,
    positions: {
      eA: [
        [0, 5, 0],
        [3.5, 3, 0],
        [7, 1, 0],
      ],
    },
  });
  assert.equal(ex.derivedSets.length, 1, 'même lien : le jeu est recalculé, pas empilé');
  assert.equal(set2.max, 5);
  // la référence change : le jeu suit (mêmes déplacements), puis revient
  const mp = S.referenceMap(d8, T1, PO),
    M = M4.from(mp.M);
  S.setReference(d8, PO);
  assert.ok(close(ex.derivedSets[0].positions.eA[0], M4.apply(M, 0, 5, 0), 0.011) && ex.derivedSets[0].refId === PO.id);
  assert.equal(S.contactShifts(ex, ex.derivedSets[0]).max, 5);
  S.setReference(d8, T1);
  ex.electrodes[0].real.date = '2099-01-01';
  assert.equal(S.derivedSetState(d8, ex, ex.derivedSets[0]), 'stale', 'plots modifiés après le calcul : périmé');
}
// Implantation : ce qui dépend des positions et date d'avant leur dernière retouche ; « cortical d'après le signal »
{
  const d = S.newDossier({}),
    ex = S.addExploration(d, { kind: 'seeg', start: '2025-03-10' }),
    mk = (name, date) => ({
      id: 'el' + name,
      name,
      hemi: 'L',
      real: {
        contacts: [
          [0, 0, 0],
          [3.5, 0, 0],
          [7, 0, 0],
        ],
        n: 3,
        date,
        regions: [
          { code: 12, name: 'Left-Hippocampus-anterior' },
          { code: 0, name: '' },
          { code: 0, name: '' },
        ],
        regionsMeta: { at: '2025-03-12T10:00:00.000Z' },
      },
    });
  ex.electrodes.push(mk('A’', '2025-03-12T09:00:00.000Z'), mk('B', '2025-03-12T09:00:00.000Z'));
  assert.deepEqual(S.positionStale(d, ex).items, [], 'rien à refaire tant que rien n’est retouché');
  ex.electrodes[1].real.editedAt = '2025-03-20T08:00:00.000Z';
  ex.esi.push(
    { id: 'e1', kind: 'ictal', modality: 'seeg', recId: 'R', at: '2025-03-13T00:00:00.000Z' },
    { id: 'e2', kind: 'ictal', modality: 'seeg', recId: 'R', at: '2025-03-21T00:00:00.000Z' },
    { id: 'e3', kind: 'spike', modality: 'scalp', recId: 'R', at: '2025-03-13T00:00:00.000Z' }
  );
  const Z = S.positionStale(d, ex);
  assert.equal(Z.last, '2025-03-20T08:00:00.000Z');
  assert.deepEqual(
    Z.items.map(x => [x.kind, x.n]),
    [
      ['regions', 1],
      ['source', 1],
    ]
  );
  assert.match(Z.items[0].text, /régions figées de 1 électrode \(B\)/);
  const A1 = ex.electrodes[0];
  assert.equal(S.contactTissue(A1, 1).text, 'Left-Hippocampus-anterior (segmentation)');
  assert.equal(S.contactTissue(A1, 2).white, true);
  assert.equal(
    S.contactTissue(A1, 2, { name: 'Left-Amygdala', mm: 2.2 }).text,
    'substance blanche (segmentation) · à 2 mm de Left-Amygdala'
  );
  assert.deepEqual(S.setContactCortical(d, ex, A1, 2, true, 'LG').by, 'LG');
  assert.match(S.contactTissue(A1, 2).text, /^substance blanche \(segmentation\) · cortical d’après le signal \(LG\)$/);
  assert.equal(S.contactTissue(A1, 2).region, null, 'la substance blanche n’est jamais une zone');
  A1.real = Object.assign({}, A1.real, { date: '2025-04-01T00:00:00.000Z' });
  assert.ok(S.contactCortical(A1, 2), 'refaire la localisation ne retire pas le jugement');
  assert.deepEqual(S.corticalContacts(ex), [{ e: 'A’', k: 2 }]);
  assert.ok(d.journal.some(j => /cortical d’après le signal/.test(j.text || '')));
  S.setContactCortical(d, ex, A1, 2, false, 'LG');
  assert.equal(A1.cortical, undefined);
}
console.log('OK temps d’imagerie, ancre d’une exploration, écart prévu / réalisé, versions de la localisation');
