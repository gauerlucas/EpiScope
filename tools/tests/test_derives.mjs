// node tools/tests/test_derives.mjs — v3.6.0 (données synthétiques) : résultats lourds gardés et réutilisés.
//  - versions de recalage d'une image : ancien dossier converti (im.coreg → im.regs), nouvelle version gardée avec les
//    précédentes, version fine (image dérivée elastix), changement de version sans recalcul, validation, retrait d'une
//    version seule par la corbeille puis restauration, changement de référence sans perte ;
//  - volumes (cavité, ROI…) : images dérivées masques, liste, validation ;
//  - pinceau 3D : volume interpolé depuis deux plans orthogonaux, arrondi, limité au masque de contrainte ; outils de masque.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert/strict';
globalThis.window = globalThis;
globalThis.SV = globalThis.SV || {};
for (const f of ['src/core.js', 'src/imaging/vol3d.js', ...STORE])
  vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = SV.Store,
  V3 = SV.Vol3D;
let n = 0;
const ok = (c, m) => {
  assert.ok(c, m);
  n++;
};
const T = [1, 0, 0, 2, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ---------------------------------------------------------------- versions de recalage
{
  const d = S.newDossier({ pseudo: 'V36' });
  const ref = S.addImaging(d, { modality: 'T1', timepoint: 'preop', ref: true });
  const pet = S.addImaging(d, {
    modality: 'PET',
    timepoint: 'preop',
    coreg: { T, refId: ref.id, method: 'rigide', date: '2026-01-01' },
  });
  // ancien dossier : un seul champ coreg
  delete pet.regs;
  S.normalize(d);
  ok(
    Array.isArray(pet.regs) &&
      pet.regs.length === 1 &&
      pet.regs[0] === pet.coreg &&
      pet.coreg.id &&
      pet.regActive === 'r:' + pet.coreg.id,
    'ancien dossier : im.coreg devient la première version, en service'
  );
  S.normalize(d);
  ok(pet.regs.length === 1, 'normalisation idempotente');
  const v1 = pet.coreg,
    v2 = S.addRegVersion(d, pet, {
      T: [1, 0, 0, 3, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      refId: ref.id,
      method: 'repères',
      manual: true,
    });
  ok(
    pet.regs.length === 2 && pet.coreg === v2 && S.activeRegKey(d, pet) === 'r:' + v2.id,
    'nouvelle version gardée avec la précédente, en service'
  );
  // recalage fin : image dérivée elastix
  const fine = S.addImaging(d, {
    modality: 'PET',
    timepoint: 'preop',
    derived: { kind: 'finereg', short: 'fin', from: pet.id, method: 'elastix', date: '2026-02-01' },
  });
  let VV = S.regVersions(d, pet);
  ok(
    VV.length === 3 &&
      VV.map(v => v.kind).join() === 'rigid,rigid,fine' &&
      VV[2].label === 'recalée (précise)' &&
      VV[0].label === 'recalée (rapide)' &&
      VV[1].label === 'recalée (repères)',
    'trois versions : rapide, repères, précise'
  );
  ok(
    S.setRegActive(d, pet, 'd:' + fine.id) && S.activeRegImage(d, pet) === fine && pet.coreg === v2,
    'précise en service : l’aval utilise l’image fine, sans recalcul ; le rigide reste en place'
  );
  ok(
    S.setRegActive(d, pet, 'r:' + v1.id) && pet.coreg === v1 && S.activeRegImage(d, pet) === pet,
    'retour à la version rapide'
  );
  ok(
    S.validateReg(d, pet, 'd:' + fine.id, true, 'LG') &&
      fine.derived.validated &&
      fine.derived.validatedBy === 'LG' &&
      S.regVersions(d, pet)[2].validated,
    'version précise validée'
  );
  ok(S.validateReg(d, pet, 'r:' + v1.id, false) && !v1.validated && !('validatedAt' in v1), 'validation retirée');
  // retrait d'une version seule (corbeille), restauration
  const nT = (d.trash || []).length;
  ok(
    S.dropRegVersion(d, pet, 'r:' + v1.id) &&
      pet.regs.length === 1 &&
      pet.coreg === v2 &&
      (d.trash || []).length === nT + 1,
    'version rapide retirée seule (corbeille) ; la version par repères reprend le service'
  );
  ok(S.regVersions(d, pet).length === 2 && d.imaging.includes(fine), 'la version précise est intacte');
  const r = S.restoreTrash(d, d.trash[d.trash.length - 1].id);
  ok(r.ok && pet.regs.some(g => g.id === v1.id), 'version restaurée depuis la corbeille');
  ok(
    S.dropRegVersion(d, pet, 'd:' + fine.id) &&
      !d.imaging.includes(fine) &&
      S.regVersions(d, pet).every(v => v.kind === 'rigid'),
    'version précise retirée (image dérivée à la corbeille)'
  );
  // la rapide retirée alors qu'elle était en service, une précise validée existe : la précise reprend le service
  {
    const fl = S.addImaging(d, {
      modality: 'FLAIR',
      timepoint: 'preop',
      coreg: { T, refId: ref.id, method: 'rigide', date: '2026-03-01' },
    });
    S.normalize(d);
    const ff = S.addImaging(d, {
      modality: 'FLAIR',
      timepoint: 'preop',
      coreg: { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: ref.id },
      derived: { kind: 'finereg', short: 'précis', from: fl.id, method: 'elastix', date: '2026-03-02' },
    });
    S.validateReg(d, fl, 'd:' + ff.id, true, 'LG');
    S.setRegActive(d, fl, 'r:' + fl.coreg.id);
    ok(
      S.dropRegVersion(d, fl, 'r:' + fl.regs[0].id) &&
        !fl.coreg &&
        S.activeRegKey(d, fl) === 'd:' + ff.id &&
        S.activeRegImage(d, fl) === ff &&
        S.isRegistered(d, fl),
      'rapide retirée : la version précise validée reprend le service, l’image reste recalée'
    );
    const raw = S.addImaging(d, { modality: 'T2', timepoint: 'preop' });
    ok(!S.isRegistered(d, raw) && S.isRegistered(d, ref), 'image non recalée ; la référence l’est d’office');
  }
  // changement de référence : rien ne se perd
  const t1b = S.addImaging(d, { modality: 'T1', timepoint: 'postop' });
  S.setReference(d, t1b);
  ok(
    t1b.ref && !ref.ref && pet.coreg === null && pet.regs.length === 2,
    'nouvelle référence : recalages gardés, aucun en service (faits sur l’autre référence)'
  );
  ok(
    S.regVersions(d, pet).every(v => !v.ref),
    'versions marquées « autre référence »'
  );
  S.setReference(d, ref);
  ok(
    pet.coreg && pet.coreg.refId === ref.id && pet.regActive === 'r:' + pet.coreg.id,
    'retour à la référence d’origine : le recalage revient sans recalcul'
  );
}

// ---------------------------------------------------------------- volumes
{
  const d = S.newDossier({ pseudo: 'V36b' });
  const ref = S.addImaging(d, { modality: 'T1', ref: true });
  const c = S.addVolume(d, {
    kind: 'cavity',
    label: 'Cavité (précise)',
    file: 'derivatives/vol/c.nii.gz',
    from: ref.id,
    method: 'cavity2',
    ml: 12.5,
  });
  const r = S.addVolume(d, { kind: 'roi', label: 'Zone frontale', method: 'brush', side: 'L' });
  const x = S.addVolume(d, { kind: 'bidule' });
  ok(
    S.isVolume(c) &&
      S.isVolume(r) &&
      x.derived.kind === 'roi' &&
      S.volumes(d).length === 3 &&
      S.volumes(d, 'cavity').length === 1,
    'volumes rangés comme images dérivées masques ; type inconnu → ROI'
  );
  ok(
    c.derived.mask &&
      c.derived.ml === 12.5 &&
      c.derived.short === 'Cavité' &&
      c.derived.color === '#ffffff' &&
      r.derived.color === '#ff5ad1' &&
      !c.derived.validated,
    'champs par défaut des volumes'
  );
  S.setValidated(c.derived, true, 'LG');
  ok(c.derived.validated && c.derived.validatedAt, 'volume validé');
  ok(r.derived.opacity === 0.55 && S.volumeStyle(r).color === '#ff5ad1', 'opacité et couleur par défaut d’un volume');
  S.setVolumeStyle(r, { color: '#7BD389', opacity: 0.3 });
  S.setVolumeStyle(r, { color: 'red', opacity: 9 });
  ok(
    r.derived.color === '#7bd389' &&
      r.derived.opacity === 1 &&
      S.volumeStyle({ derived: { kind: 'resection' } }).opacity === 0.55 &&
      S.volumeStyle({ derived: { kind: 'resection' } }).color === '#ff8a3d',
    'couleur (#rrggbb seulement) et opacité (0,1–1) modifiables ; volume ancien : valeurs par défaut'
  );
  const old = S.addImaging(d, { modality: 'other', derived: { kind: 'cavity', from: ref.id } });
  ok(S.isVolume(old), 'cavité d’avant la 3.6.0 (derived.kind cavity) reconnue comme volume');
  // régions VEP touchées par un volume de résection dessiné
  const ov = S.regionsFromOverlap(
    { 10: 4000, 11: 3000, 12: 20000, 13: 5000, 200: 9000 },
    { 10: 3000, 11: 600, 12: 1500, 13: 100, 200: 4000 }
  );
  ok(
    ov.regions.join() === '10,12,11' &&
      !ov.extent[10] &&
      ov.extent[11] === 0.5 &&
      ov.extent[12] === 0.5 &&
      !ov.regions.includes(13) &&
      !ov.regions.includes(200),
    `régions touchées par un volume : emportée (≥ 50 %), en partie (≥ 10 % ou ≥ 1 ml), ignorée sinon ; substance blanche exclue ${JSON.stringify(ov.rows)}`
  );
  const pr = S.addProcedure(d, { regions: [10] }),
    dc = S.addDecision(d, { type: 'surgery', volumeId: 'Im1' });
  pr.volumeId = 42;
  S.normalize(d);
  ok(pr.volumeId === null && dc.volumeId === 'Im1', 'champ volumeId des interventions et décisions (normalisé)');
  S.remove(d, 'imaging', r.id);
  ok(S.volumes(d).length === 3 && (d.trash || []).some(e => e.itemId === r.id), 'volume supprimé par la corbeille');
}

// ---------------------------------------------------------------- pinceau 3D
{
  const dims = [40, 40, 40],
    [nx, ny] = dims;
  // disque sur la coupe axiale k = 20 (plan i, j) et sur la coronale j = 20 (plan i, k) : boule attendue
  const A = new Uint8Array(nx * ny),
    C = new Uint8Array(nx * 40);
  V3.paint(A, nx, ny, 20, 20, 8, 1);
  V3.paint(C, nx, 40, 20, 20, 8, 1);
  ok(V3.count(A) > 190 && V3.count(A) < 215, 'pinceau : disque de rayon 8');
  const v = V3.interpolate(
    dims,
    [
      { axis: 'k', mask: A },
      { axis: 'j', mask: C },
    ],
    { sigma: 0 }
  );
  const at = (i, j, k) => v[i + nx * (j + ny * k)];
  ok(
    at(20, 20, 20) && at(20, 27, 20) && at(20, 20, 27) && !at(20, 30, 20) && !at(20, 20, 30) && !at(30, 20, 20),
    'enveloppe : dedans au centre, bornée par chaque dessin'
  );
  const hull = V3.count(v),
    sm = V3.interpolate(
      dims,
      [
        { axis: 'k', mask: A },
        { axis: 'j', mask: C },
      ],
      { sigma: 1.5 }
    );
  ok(
    V3.count(sm) < hull && V3.count(sm) > 0.6 * hull && sm[20 + nx * (20 + ny * 20)],
    'arrondi (lissage, seuil) : coins retirés, cœur gardé'
  );
  // contrainte : moitié i < 20 interdite (« aimant » : cerveau de l'hémisphère)
  const W = new Uint8Array(nx * ny * 40);
  for (let t = 0; t < W.length; t++) W[t] = t % nx >= 20 ? 1 : 0;
  const cs = V3.interpolate(
    dims,
    [
      { axis: 'k', mask: A },
      { axis: 'j', mask: C },
    ],
    { sigma: 1.5, within: W }
  );
  let bad = 0;
  for (let t = 0; t < cs.length; t++) if (cs[t] && t % nx < 20) bad++;
  ok(bad === 0 && V3.count(cs) > 0.3 * V3.count(sm), 'volume limité au masque de contrainte');
  assert.throws(() => V3.interpolate(dims, [{ axis: 'k', mask: A }]), /deux plans/);
  n++;
  // reprise d'un plan, gomme, contrainte 2D
  const sl = V3.slice(cs, dims, 'k', 20);
  ok(
    sl.length === nx * ny && sl[25 + nx * 20] === 1 && sl[15 + nx * 20] === 0,
    'coupe d’un volume (reprise du dessin)'
  );
  const E = Uint8Array.from(A);
  V3.paint(E, nx, ny, 20, 20, 3, 0);
  ok(V3.count(E) < V3.count(A) && !E[20 + nx * 20], 'gomme');
  const lim = new Uint8Array(nx * ny);
  for (let t = 0; t < lim.length; t++) lim[t] = t % nx < 10 ? 1 : 0;
  const P2 = new Uint8Array(nx * ny);
  V3.paint(P2, nx, ny, 10, 10, 5, 1, lim);
  let o2 = 0;
  for (let t = 0; t < P2.length; t++) if (P2[t] && t % nx >= 10) o2++;
  ok(o2 === 0 && V3.count(P2) > 0, 'pinceau aimanté : pixels hors du cerveau ignorés');
  // outils
  const ml = V3.ml(sm, [1, 1, 1]);
  ok(Math.abs(ml - V3.count(sm) / 1000) < 1e-9, 'volume en ml');
  const di = V3.dilate(sm, dims, 2),
    er = V3.erode(sm, dims, 2);
  ok(
    V3.count(di) > V3.count(sm) &&
      V3.count(er) < V3.count(sm) &&
      V3.count(V3.subtract(di, sm)) === V3.count(di) - V3.count(sm),
    'dilatation, érosion, différence'
  );
  const two = Uint8Array.from(sm);
  two[1 + nx * (1 + ny * 1)] = 1;
  ok(V3.count(V3.largest(two, dims)) === V3.count(sm), 'plus grande composante');
  const bb = V3.bbox(sm, dims);
  ok(bb && bb.lo[0] >= 11 && bb.hi[0] <= 29, 'boîte englobante');
  const seg = new Uint8Array(nx * ny * 40).fill(3),
    aff = [1, 0, 0, -20, 0, 1, 0, -20, 0, 0, 1, -20, 0, 0, 0, 1],
    L = V3.hemiMask(seg, dims, aff, 'L');
  let lb = 0;
  for (let t = 0; t < L.length; t++) if (L[t] && (t % nx) - 20 >= 0) lb++;
  ok(lb === 0 && V3.count(L) === 20 * 40 * 40, 'masque d’un hémisphère (x monde < 0)');
  // enveloppe piale : deux « hémisphères » pleins séparés par une scissure de 2 voxels, chacun creusé de sillons de 3 voxels
  // ouverts vers l'extérieur ; l'enveloppe comble les sillons, garde la frontière au milieu de la scissure, ne déborde pas
  const D = [40, 30, 30],
    m = D[0] * D[1] * D[2],
    lab = new Uint8Array(m),
    id = (i, j, k) => i + D[0] * (j + D[1] * k);
  for (let k = 5; k < 25; k++)
    for (let j = 5; j < 25; j++)
      for (let i = 4; i < 36; i++) {
        if (i === 19 || i === 20) continue;
        if (j >= 20 && (i % 6 === 1 || i % 6 === 2 || i % 6 === 3) && i !== 19) continue;
        lab[id(i, j, k)] = i < 20 ? 1 : 2;
      }
  const env = V3.hemiEnvelope(lab, D, 3);
  let filled = 0,
    holes = 0,
    cross = 0,
    out = 0;
  for (let k = 7; k < 23; k++)
    for (let j = 20; j < 24; j++)
      for (let i = 6; i < 34; i++) {
        if (i >= 18 && i <= 21) continue;
        if (!lab[id(i, j, k)]) {
          holes++;
          if (env[id(i, j, k)]) filled++;
        }
      }
  for (let k = 0; k < D[2]; k++)
    for (let j = 0; j < D[1]; j++)
      for (let i = 0; i < D[0]; i++) {
        const v = env[id(i, j, k)];
        if (v === 1 && i >= 21) cross++;
        if (v === 2 && i <= 18) cross++;
        if (v && (j < 4 || j > 25 || k < 4 || k > 25 || i < 3 || i > 36)) out++;
      }
  ok(
    holes > 0 && filled === holes,
    `enveloppe piale : sillons comblés sauf la rangée externe de l’embouchure (${filled}/${holes})`
  );
  ok(
    cross === 0 && env[id(19, 12, 12)] === 1 && env[id(20, 12, 12)] === 2,
    'enveloppe piale : scissure partagée en son milieu, sans passage d’un hémisphère à l’autre'
  );
  ok(out === 0, 'enveloppe piale : rien hors du cerveau au-delà d’un voxel');
  // distances de chanfrein et contrainte géodésique : deux « lobes » (i < 20 et i > 21) séparés par un sillon de 2 voxels, reliés
  // seulement par un pont lointain (j ≥ 26) ; graines dans le premier lobe ; l'enveloppe déborde sur le second près du sillon
  {
    const G3 = [44, 32, 12],
      n3 = G3[0] * G3[1] * G3[2],
      ix = (i, j, k) => i + G3[0] * (j + G3[1] * k),
      tis = new Uint8Array(n3),
      hull = new Uint8Array(n3),
      sd = new Uint8Array(n3);
    for (let k = 1; k < 11; k++)
      for (let j = 1; j < 31; j++)
        for (let i = 2; i < 42; i++) if (!(i === 20 || i === 21) || j >= 26) tis[ix(i, j, k)] = 1;
    for (let k = 3; k < 9; k++)
      for (let j = 3; j < 12; j++) for (let i = 10; i < 30; i++) hull[ix(i, j, k)] = tis[ix(i, j, k)];
    for (let k = 4; k < 8; k++) for (let j = 5; j < 9; j++) for (let i = 12; i < 17; i++) sd[ix(i, j, k)] = 1;
    const e = V3.chamfer(G3, sd, null),
      dd = e[ix(26, 7, 6)];
    ok(Math.abs(dd - 10) < 1e-4 && e[ix(16, 8, 7)] === 0, `distances de chanfrein en ligne droite (${dd})`);
    const g = V3.chamfer(
      G3,
      sd,
      Uint8Array.from(tis, (v, t) => v && hull[t])
    );
    ok(g[ix(24, 7, 6)] === Infinity, 'à travers le masque : le lobe voisin est hors de portée (sillon)');
    const kept = V3.geoConstrain(
      Uint8Array.from(tis, (v, t) => v && hull[t]),
      sd,
      G3
    );
    let a = 0,
      b = 0;
    for (let k = 0; k < G3[2]; k++)
      for (let j = 0; j < G3[1]; j++)
        for (let i = 0; i < G3[0]; i++)
          if (kept[ix(i, j, k)]) {
            if (i < 20) a++;
            else b++;
          }
    ok(
      a > 400 && b === 0,
      `contrainte géodésique : le volume reste dans le lobe peint, sans sauter le sillon (${a} / ${b})`
    );
    // lobe voisin relié par un pont dans l'enveloppe, mais par un long détour : écarté aussi
    for (let k = 3; k < 9; k++)
      for (let j = 3; j < 31; j++)
        for (let i = 10; i < 30; i++)
          hull[ix(i, j, k)] = tis[ix(i, j, k)] && (j < 12 || i < 12 || i > 27 || j > 27) ? 1 : 0;
    const kept2 = V3.geoConstrain(
      Uint8Array.from(tis, (v, t) => v && hull[t]),
      sd,
      G3
    );
    let b2 = 0;
    for (let k = 0; k < G3[2]; k++)
      for (let j = 3; j < 12; j++) for (let i = 22; i < 30; i++) if (kept2[ix(i, j, k)]) b2++;
    ok(b2 === 0, `contrainte géodésique : le lobe voisin atteint seulement par un détour est écarté (${b2})`);
  }
}
console.log(`OK derives (${n} vérifications)`);
