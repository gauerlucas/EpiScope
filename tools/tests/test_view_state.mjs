// node tools/tests/test_view_state.mjs — ligne v4 : l'état d'affichage n'est pas le dossier (recordOf, viewOf, applyView),
// et les champs que les écrans créaient à leur première ouverture sont créés par le modèle. Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store,
  J = o => JSON.stringify(o);

// ---- champs créés par le modèle, plus par les écrans
const d = S.newDossier({ pseudo: 'VUE' }),
  C = d.patient.clin;
assert.deepEqual(
  [typeof C.milestones, Array.isArray(C.devEvals), Array.isArray(C.anthro), C.devNotes, C.birth.gaWeeks],
  ['object', true, true, '', ''],
  'développement : champs créés avec le dossier'
);
assert.ok(
  C.pedigree.persons.length === 1 && C.pedigree.persons[0].id === 'proband',
  'arbre : cas index créé avec le dossier'
);
const p1 = S.addExploration(d, { kind: 'phase1' }),
  ex = S.addExploration(d, { kind: 'seeg' });
assert.ok(Array.isArray(p1.szTypes) && Array.isArray(ex.szTypes), 'types de crises');
assert.ok(
  Array.isArray(p1.recordings) &&
    p1.params &&
    typeof p1.params === 'object' &&
    C.birth.infection.v === '' &&
    C.birth.obstetric.text === '',
  'liste des tracés, réglages du modèle, naissance : créés par le modèle'
);
{
  const o = S.normalize(
    JSON.parse(
      JSON.stringify(
        Object.assign({}, S.recordOf(d), {
          explorations: [{ id: 'Eold', kind: 'other', label: 'x' }],
          seizures: [],
          patient: Object.assign({}, d.patient, { clin: { birth: { gaWeeks: '38' } } }),
        })
      )
    )
  );
  assert.ok(
    Array.isArray(o.explorations[0].recordings) &&
      o.explorations[0].params &&
      o.patient.clin.birth.gaWeeks === '38' &&
      o.patient.clin.birth.infection.v === '',
    'dossier relu : champs complétés à la lecture, saisie gardée'
  );
}
assert.ok(
  ex.project &&
    ex.project.id &&
    Array.isArray(ex.projects) &&
    Array.isArray(ex.report.ezRegions) &&
    Array.isArray(ex.report.propRegions),
  'SEEG : projet d’implantation et zones du compte rendu'
);
assert.ok(!p1.project && !p1.report, 'phase 1 : pas de projet d’implantation');
const m = S.addMeeting(d, { kind: 'post_seeg' });
assert.ok(
  m.deck.items && Array.isArray(m.deck.custom) && m.gallerySlots,
  'staff : surcouche du diaporama, emplacements des captures'
);
const z = S.addSeizure(d, ex.id, {}),
  z1 = S.addSeizure(d, p1.id, {}),
  zr = S.addSeizure(d, null, {});
assert.ok(z.seeg && z.seeg.onset && !z1.seeg && !zr.seeg, 'crise SEEG : début sur les plots créé avec la crise');

// ---- un tracé : résultats rangés, réglages en cours, coquilles vides
const rec = S.bindRec({ id: 'R1', title: 't', seizureId: z.id, view: { montage: 'bipolar', meth: 'em' }, files: {} });
ex.recordings = [rec];
rec.marks = { onset: 12, end: 40, user: [] };
rec.ei = { params: { lambda: 8 }, manual: { 'A1-A2': 13 }, last: { at: 't0', rows: [{ name: 'A1-A2', ei: 1 }] } };
const r0 = J(S.recordOf(d));
// regarder : accès qui créent des coquilles (rangement vide, réglages par défaut), état d'affichage
void rec.em;
void rec.fp;
rec.cei = { params: { thr: 0.2 } };
rec.pei = { params: { D: 3 }, extra: [] };
rec.quantIds;
rec.src = { params: { off: 0 } };
rec.sleep = { params: { chan: null } };
rec.seizureId = 'Cautre';
void rec.marks;
void rec.hfo;
rec.seizureId = z.id; // autre crise ouverte puis refermée : rangement vide
rec.view.page = 10;
ex.views = { cells: [{ opacity: 0.4 }] };
ex.montageDefault = 'car';
z.views = { cells: [] };
d.ui = { loc: { stage: 'dossier' }, at: 't' };
d.sliceViews = { _last: { sz: 'a' } };
rec.ei.params.lambda = 12;
assert.equal(
  J(S.recordOf(d)),
  r0,
  'regarder (réglages, coquilles vides, vues) ne change pas le dossier tel qu’il s’enregistre'
);
const R = S.recordOf(d),
  rr = R.explorations[1].recordings[0];
assert.ok(
  !('ui' in R) &&
    !('sliceViews' in R) &&
    !('views' in R.explorations[1]) &&
    !('montageDefault' in R.explorations[1]) &&
    !('views' in R.seizures[0]),
  'état d’affichage absent du dossier enregistré'
);
assert.ok(
  !('view' in rr) && !('src' in rr) && !('sleep' in rr) && !rr.sz.Cautre,
  'tracé : ni réglages de la visionneuse, ni coquilles'
);
assert.deepEqual(
  Object.keys(rr.sz[z.id]).sort(),
  ['ei', 'marks'],
  'tracé : seuls les marques et le résultat rangé restent'
);
assert.ok(
  !('params' in rr.sz[z.id].ei) && rr.sz[z.id].ei.last.rows.length === 1 && rr.sz[z.id].ei.manual['A1-A2'] === 13,
  'EI : résultat et détections à la main gardés, réglages en cours à part'
);
assert.ok(rec.ei.params.lambda === 12 && d.ui.at === 't', 'le dossier en mémoire n’est pas modifié par recordOf');
// agir : le dossier change
rec.marks.onset = 13;
assert.notEqual(J(S.recordOf(d)), r0, 'une marque déplacée change le dossier');
rec.marks.onset = 12;
rec.ei.last.rows[0].ei = 0.5;
assert.notEqual(J(S.recordOf(d)), r0, 'un résultat recalculé change le dossier');
rec.ei.last.rows[0].ei = 1;

// ---- aller-retour : dossier enregistré + état d'affichage rangé à part → même dossier, même état
const V0 = S.viewOf(d),
  d2 = S.normalize(JSON.parse(J(S.recordOf(d))));
assert.equal(J(S.viewOf(d2).ex), '{}', 'relu sans son état d’affichage : aucun réglage');
S.applyView(d2, JSON.parse(J(V0)));
assert.equal(J(S.viewOf(d2)), J(V0), 'état d’affichage reposé à l’identique');
assert.equal(
  J(S.recordOf(d2)),
  J(S.recordOf(S.normalize(JSON.parse(J(S.recordOf(d)))))),
  'reposer l’état d’affichage ne change pas le dossier'
);
const r2 = d2.explorations[1].recordings[0];
assert.ok(
  r2.view.page === 10 &&
    r2.ei.params.lambda === 12 &&
    r2.cei.params.thr === 0.2 &&
    r2.src.params.off === 0 &&
    r2.ei.last.rows.length === 1,
  'réglages retrouvés à côté des résultats'
);
// état d'affichage d'un objet disparu : ignoré
S.applyView(d2, {
  v: 1,
  ex: { Einconnu: { views: {} }, [ex.id]: { rec: { Rinconnu: { view: {} } } } },
  sz: { Cinconnu: {} },
});
// ancien dossier (état d'affichage encore dedans) : gardé en mémoire à la lecture, retiré au premier enregistrement
const old = S.normalize(
  JSON.parse(J(Object.assign({}, S.recordOf(d), { ui: { at: 'x' }, sliceViews: { a: { z: 1 } } })))
);
assert.ok(
  old.ui.at === 'x' && !('ui' in S.recordOf(old)),
  'dossier d’avant : état d’affichage repris en mémoire, plus enregistré'
);
// compte rendu EEG d'une exploration de scalp : ses champs existent dès la création et après lecture (plus créés à l'affichage)
{
  const dd = S.newDossier({ pseudo: 'EEG' }),
    p1 = S.addExploration(dd, { kind: 'phase1' }),
    sg = S.addExploration(dd, { kind: 'seeg' });
  assert.deepEqual(Object.keys(p1.eeg).sort(), ['act', 'events', 'map']);
  assert.deepEqual([p1.eeg.act.sli, p1.eeg.events.other, Object.keys(p1.eeg.map).length], ['', [], 7]);
  assert.deepEqual(sg.eeg, {}, 'SEEG : pas de compte rendu de scalp');
  const back = S.normalize(
    JSON.parse(
      J(
        Object.assign({}, S.recordOf(dd), {
          explorations: S.recordOf(dd).explorations.map(e =>
            e.kind === 'phase1' ? Object.assign({}, e, { eeg: { act: { hv: 'pos' } } }) : e
          ),
        })
      )
    )
  );
  const b1 = back.explorations.find(e => e.kind === 'phase1');
  assert.deepEqual(
    [b1.eeg.act.hv, b1.eeg.act.sli, !!b1.eeg.map.ictal, b1.eeg.events.pnes],
    ['pos', '', true, ''],
    'dossier lu : champs complétés, valeurs gardées'
  );
}
// ---- crise active d'un tracé qui porte plusieurs crises : un choix d'affichage (retour du poste, 13 décembre)
{
  const d2 = S.newDossier({ pseudo: 'DEUX' }),
    e2 = S.addExploration(d2, { kind: 'seeg' }),
    za = S.addSeizure(d2, e2.id, {}),
    zb = S.addSeizure(d2, e2.id, {}),
    zc = S.addSeizure(d2, e2.id, {});
  const r2 = S.bindRec({ id: 'R2', title: 'nuit', files: {} });
  e2.recordings = [r2];
  S.recSetSeizure(r2, za.id);
  r2.marks = { onset: 10, end: 30, user: [] };
  S.recSetSeizure(r2, zb.id);
  r2.marks = { onset: 300, end: 340, user: [] };
  const before = J(S.recordOf(d2));
  S.recSetSeizure(r2, za.id);
  assert.equal(J(S.recordOf(d2)), before, 'changer de crise active ne change pas le dossier enregistré');
  const rr2 = S.recordOf(d2).explorations[0].recordings[0];
  assert.ok(!('seizureId' in rr2) && !('periodId' in rr2), 'crise ou plage active absente du dossier enregistré');
  assert.deepEqual(Object.keys(rr2.sz).sort(), [za.id, zb.id].sort(), 'les deux crises restent rangées');
  const v2 = S.viewOf(d2);
  assert.equal(v2.ex[e2.id].rec.R2.sz, za.id, 'crise active rangée avec l’affichage');
  // relu : le dossier enregistré puis l'affichage reposé
  const back = JSON.parse(J(S.recordOf(d2)));
  back.explorations[0].recordings = back.explorations[0].recordings.map(S.bindRec);
  S.applyView(back, JSON.parse(J(v2)));
  const rb = back.explorations[0].recordings[0];
  assert.ok(rb.seizureId === za.id && rb.marks.onset === 10, 'crise active reposée à la relecture, avec ses marques');
  // une crise rattachée encore sans marques garde son lien (rangement vide) tant qu'elle est active
  S.recSetSeizure(r2, zc.id);
  void r2.marks;
  assert.ok(zc.id in S.recordOf(d2).explorations[0].recordings[0].sz, 'crise active sans contenu : lien gardé');
  assert.equal(S.seizureTrace(d2, e2, zc).state, 'linked', 'le tracé porte la crise');
  // plage intercritique active : affichage aussi
  const pe = S.addPeriod ? S.addPeriod(d2, e2, { label: 'P' }) : null;
  if (pe) {
    S.recSetSeizure(r2, za.id);
    const b2 = J(S.recordOf(d2));
    S.recSetPeriod(r2, pe.id);
    S.recSetPeriod(r2, null);
    S.recSetSeizure(r2, za.id);
    assert.equal(J(S.recordOf(d2)), b2, 'passer par une plage puis revenir ne change pas le dossier');
  }
}

console.log('OK état d’affichage hors du dossier, champs créés par le modèle');
