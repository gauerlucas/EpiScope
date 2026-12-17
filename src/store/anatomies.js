/* EpiScope — store/anatomies.js : bibliothèque d'anatomies : en service, gardées, époque, mise en service, corbeille.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { byId, log, modalityText, refImaging, uid } = S;
  const { fwd } = K;
  const discard = fwd('discard'),
    when = fwd('when'),
    whenText = fwd('whenText'),
    whenOf = fwd('whenOf'); // autres parties, liées à l’appel

  // ================================================================ ligne v4 — bibliothèque d'anatomies (auteur, 11 décembre)
  /** Un dossier peut garder plusieurs anatomies (segmentation, surfaces piales et blanches, structures profondes) : une par T1
   *  et par époque — avant une première chirurgie, au moment de la SEEG, après un complément de résection… Une seule est
   *  « en service » (`d.anatomy` : coupes, régions des plots, MNI, planification) ; les autres sont gardées dans
   *  `d.anatomyKept`, affichables en 3D à côté (état d'affichage `d.ui.anatShow`), corrigeables, mises en service, retirées par
   *  la corbeille. Chacune porte : `id`, `code` (`anat-0001`), `sourceImagingId` (T1 sur lequel elle a été calculée ; ses
   *  fichiers sont dans le monde de ce T1), `refImagingId` (référence dans le monde de laquelle `toDisplay` / `toTemplate`
   *  sont exprimés, `frame` sinon), `epoch` (libellé libre : « avant lobectomie frontale ») et la date de l'époque
   *  (`epochDate`, forme de `S.when` ; à défaut celle du T1). */
  const anatDone = an => !!(an && an.status === 'done');
  function anatomySource(d, an) {
    const id = an && (an.sourceImagingId || (an.frame && an.frame.imageId) || an.refImagingId);
    return id ? byId((d && d.imaging) || [], id) : null;
  }
  function anatomyIdFor(an) {
    const t = String((an && an.date) || '')
      .replace(/\D/g, '')
      .slice(0, 14);
    return t.length === 14 ? 'A' + t : uid('A');
  }
  function normalizeAnatomies(d) {
    d.anatomyKept = Array.isArray(d.anatomyKept) ? d.anatomyKept.filter(anatDone) : [];
    const all = [d.anatomy].concat(d.anatomyKept).filter(anatDone),
      C = (d.counters = Object.assign({ sz: 0, stim: 0, tc: 0 }, d.counters));
    C.anat = C.anat || 0;
    for (const an of all) {
      const m = an.code && String(an.code).match(/-(\d+)$/);
      if (m && +m[1] > C.anat) C.anat = +m[1];
    }
    const seen = new Set();
    for (const an of all.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))) {
      if (!an.id || seen.has(an.id)) an.id = anatomyIdFor(an);
      while (seen.has(an.id)) an.id = uid('A');
      seen.add(an.id);
      if (!an.code) an.code = 'anat-' + String(++C.anat).padStart(4, '0');
      if (!an.sourceImagingId) an.sourceImagingId = (an.frame && an.frame.imageId) || an.refImagingId || null;
      if (an.epoch == null) an.epoch = '';
    }
  }
  /** numéro suivant d'une anatomie (codes et noms de fichiers) */
  function nextAnatomyCode(d) {
    const C = (d.counters = Object.assign({ sz: 0, stim: 0, tc: 0 }, d.counters));
    C.anat = (C.anat || 0) + 1;
    return 'anat-' + String(C.anat).padStart(4, '0');
  }
  /** époque d'une anatomie : { label, when (date de l'époque, à défaut celle du T1), text } */
  function anatomyEpoch(d, an) {
    const im = anatomySource(d, an),
      w = whenOf(an, 'epochDate'),
      date = (w && w.value) || (im && im.date) || '';
    const tp =
      im && im.timepoint
        ? { preop: 'pré-opératoire', postimp: 'post-implantation', postop: 'post-opératoire', followup: 'suivi' }[
            im.timepoint
          ] || im.timepoint
        : '';
    const label =
      (an && an.epoch) || (im ? [tp, im.label || modalityText(im)].filter(Boolean).join(' · ') : 'T1 retiré');
    return {
      label,
      when: w && w.value ? w : date ? when(date) : null,
      date,
      text: [label, date ? whenText(String(date).slice(0, 10)) : ''].filter(Boolean).join(' · '),
    };
  }
  /** toutes les anatomies, celle en service d'abord puis les gardées, de la plus récente époque à la plus ancienne :
   *  [{ an, service, image, epoch, onRef (exprimée dans la référence actuelle : peut être mise en service) }] */
  function anatomyList(d) {
    const ref = d ? refImaging(d) : null,
      row = (an, service) => ({
        an,
        service,
        image: anatomySource(d, an),
        epoch: anatomyEpoch(d, an),
        onRef: !!ref && an.refImagingId === ref.id,
      });
    const kept = ((d && d.anatomyKept) || [])
      .filter(anatDone)
      .map(an => row(an, false))
      .sort((a, b) => String(b.epoch.date || b.an.date || '').localeCompare(String(a.epoch.date || a.an.date || '')));
    return (anatDone(d && d.anatomy) ? [row(d.anatomy, true)] : []).concat(kept);
  }
  function anatomyById(d, id) {
    if (!d || !id) return null;
    if (anatDone(d.anatomy) && d.anatomy.id === id) return d.anatomy;
    return (d.anatomyKept || []).find(a => a && a.id === id) || null;
  }
  /** range une anatomie qui vient d'être calculée : en service (la précédente est gardée, jamais perdue) ou gardée à côté */
  function installAnatomy(d, info, o) {
    o = o || {};
    d.anatomyKept = Array.isArray(d.anatomyKept) ? d.anatomyKept : [];
    if (!info.id) info.id = uid('A');
    if (!info.code) info.code = nextAnatomyCode(d);
    if (info.epoch == null) info.epoch = '';
    if (o.service) {
      if (anatDone(d.anatomy) && d.anatomy !== info) d.anatomyKept.push(d.anatomy);
      d.anatomy = info;
    } else d.anatomyKept.push(info);
    log(
      d,
      'add',
      'anatomy',
      info.id,
      `${info.code} · ${anatomyEpoch(d, info).text}${o.service ? ' (en service)' : ''}`
    );
    return info;
  }
  /** met en service une anatomie gardée (exprimée dans la référence actuelle) ; celle qui l'était est gardée → { ok, why } */
  function useAnatomy(d, id) {
    const ref = refImaging(d),
      an = (d.anatomyKept || []).find(a => a && a.id === id);
    if (!an)
      return {
        ok: false,
        why: anatDone(d.anatomy) && d.anatomy.id === id ? 'déjà en service' : 'anatomie introuvable',
      };
    if (!ref || an.refImagingId !== ref.id)
      return {
        ok: false,
        why: 'calculée sur un T1 sans passage vers la référence actuelle : recalez ce T1 sur la référence, puis recalculez',
      };
    d.anatomyKept.splice(d.anatomyKept.indexOf(an), 1);
    if (anatDone(d.anatomy)) d.anatomyKept.push(d.anatomy);
    d.anatomy = an;
    log(d, 'edit', 'anatomy', an.id, `${an.code} mise en service`);
    return { ok: true };
  }
  /** retire une anatomie par la corbeille (restaurable : elle revient parmi les gardées) ; celle en service laisse la place vide */
  function dropAnatomy(d, id) {
    const an = anatomyById(d, id);
    if (!an) return false;
    if (an === d.anatomy) {
      d.anatomyKept = d.anatomyKept || [];
      d.anatomyKept.push(an);
      d.anatomy = null;
    }
    discard(d, {
      kind: 'anatomy',
      list: 'anatomyKept',
      item: an,
      label: `anatomie ${an.code || ''} · ${anatomyEpoch(d, an).text}`,
    });
    return true;
  }
  /** fichiers d'une anatomie : la première du dossier garde les noms d'avant ; les suivantes portent leur numéro (`run-NN`) */
  function anatomyFiles(base, code) {
    const n = +(String(code || '').match(/(\d+)$/) || [0, 1])[1],
      b = n > 1 ? base + '_run-' + String(n).padStart(2, '0') : base;
    return {
      seg: b + '_desc-aparcaseg_dseg.nii.gz',
      segTsv: b + '_desc-aparcaseg_dseg.tsv',
      vep: b + '_atlas-VEP_dseg.nii.gz',
      vepTsv: b + '_atlas-VEP_dseg.tsv',
      surf: b + '_space-display_surfaces.episcope',
      json: b + '_anat.json',
      // retours du 15 déc. (soir) : surfaces piales en GIfTI (monde du T1) écrites avec l'anatomie, plus de bouton d'export
      giiL: b + '_hemi-L_pial.surf.gii',
      giiR: b + '_hemi-R_pial.surf.gii',
      giiLabL: b + '_hemi-L_atlas-VEP_dseg.label.gii',
      giiLabR: b + '_hemi-R_atlas-VEP_dseg.label.gii',
    };
  }

  /** régions exclues de la segmentation dont une anatomie tient compte : les siennes, ou, pour une anatomie corrigée à la
   *  main (`segmentation.edit.from` = code de l'anatomie corrigée), celles de l'anatomie dont elle descend — la correction
   *  part d'étiquettes où la région exclue est déjà vide. Rend `{ names, cm3, mirrored, removed, key, method, from }`
   *  (`from` = code de l'anatomie qui a fait l'exclusion, '' si c'est elle-même) ou null. */
  function anatomyLesion(d, an) {
    const all = [d && d.anatomy].concat((d && d.anatomyKept) || []).filter(Boolean),
      seen = new Set();
    let a = an;
    while (a && !seen.has(a)) {
      seen.add(a);
      if (a.lesion) return Object.assign({}, a.lesion, { from: a === an ? a.lesion.from || '' : a.code || '' });
      const ed = a.segmentation && a.segmentation.method === 'edit' && a.segmentation.edit;
      if (!ed || !ed.from) return null;
      a = all.find(x => x.code === ed.from);
    }
    return null;
  }

  Object.assign(S, {
    anatomySource,
    normalizeAnatomies,
    nextAnatomyCode,
    anatomyEpoch,
    anatomyList,
    anatomyById,
    installAnatomy,
    useAnatomy,
    dropAnatomy,
    anatomyFiles,
    anatomyLesion,
  });
  Object.assign(K, {
    anatDone,
    anatomyIdFor,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
