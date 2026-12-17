/* EpiScope — store/space.js : espace : temps d'imagerie, ancres, liens d'espace, écart prévu / réalisé, versions de la localisation.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { ageAt, byId, clone, log, now, refImaging, uid } = S;
  const { isP3, v3, fwd } = K;
  const mniGrade = fwd('mniGrade'),
    mniMethod = fwd('mniMethod'),
    regVersions = fwd('regVersions'); // autres parties, liées à l’appel

  // ================================================================ ligne v4 — espace (lot 5a) : temps d'imagerie, ancre d'une exploration
  const dayOfIso = v => {
      const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || ''));
      return m ? m[1] : '';
    },
    daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  /** Temps d'imagerie : les images d'un même moment de la prise en charge — même séjour (dates d'une exploration), ou à moins de
   *  6 mois du début du temps (3 mois avant l'âge de 3 ans ; o.gapMonths pour régler). Calculés des dates : rien n'est rangé.
   *  renvoie [{ key, from, to, images, stayId }] dans l'ordre du temps ; les images sans date forment un dernier temps (key 'tp:?') */
  function timePoints(d, o) {
    const ims = ((d && d.imaging) || []).filter(im => !im.derived),
      dated = ims.filter(im => dayOfIso(im.date)).sort((a, b) => dayOfIso(a.date).localeCompare(dayOfIso(b.date))),
      out = [];
    const gapDays = day => {
      if (o && o.gapMonths) return o.gapMonths * 30.44;
      const age = d.patient ? ageAt(d.patient, day) : null;
      return (age != null && age < 3 ? 3 : 6) * 30.44;
    };
    const stayOf = day => {
      const ex = ((d && d.explorations) || []).find(
        e => dayOfIso(e.start) && day >= dayOfIso(e.start) && day <= (dayOfIso(e.end) || dayOfIso(e.start))
      );
      return ex ? ex.id : null;
    };
    for (const im of dated) {
      const day = dayOfIso(im.date),
        st = stayOf(day),
        last = out[out.length - 1];
      if (last && ((st && last.stayId === st) || daysBetween(last.from, day) <= gapDays(last.from))) {
        last.images.push(im);
        last.to = day;
        last.stayId = last.stayId || st;
      } else out.push({ key: 'tp:' + day, from: day, to: day, images: [im], stayId: st });
    }
    const und = ims.filter(im => !dayOfIso(im.date));
    if (und.length) out.push({ key: 'tp:?', from: '', to: '', images: und, stayId: null });
    return out;
  }
  const ANAT_MRI = ['T1', 'T1c', 'T2', 'FLAIR'];
  // ---------------------------------------------------------------- ligne v4 — espace (lot 5c) : liens d'espace, transformation en service
  /** ancre d'un temps d'imagerie : son IRM anatomique (T1 d'abord), à défaut son scanner (ancre provisoire) ; la référence du dossier
   *  l'emporte quand elle est dans ce temps */
  function anchorOfPoint(d, tp) {
    const ims = (tp && tp.images) || [],
      ref = d ? refImaging(d) : null;
    if (ref && ims.includes(ref)) return ref;
    for (const m of ANAT_MRI) {
      const x = ims.filter(im => im.modality === m).pop();
      if (x) return x;
    }
    return ims.find(im => im.modality === 'CT') || null;
  }
  /** lien d'espace d'une image vers la référence du dossier : { image, state, versions, inService }
   *  state : 'ref' (c'est la référence) · 'ok' (version en service, validée) · 'check' (en service, à vérifier) ·
   *          'other' (recalée, mais sur une autre référence que celle d'aujourd'hui) · 'none' (jamais recalée) */
  function spaceLink(d, im) {
    const ref = d ? refImaging(d) : null;
    if (!im || im.derived) return null;
    if (ref && im.id === ref.id) return { image: im, state: 'ref', versions: [], inService: null };
    const Vs = regVersions(d, im),
      act = Vs.find(v => v.active && v.ref) || null;
    return {
      image: im,
      versions: Vs,
      inService: act,
      state: act ? (act.validated ? 'ok' : 'check') : Vs.length ? 'other' : 'none',
    };
  }
  /** transformation en service d'une image vers la référence — la seule que l'affichage, les calculs et les exports doivent lire.
   *  Jamais de repli silencieux : sans version en service sur la référence d'aujourd'hui, une erreur dit laquelle manque
   *  (o.optional : null à la place). → { key, kind: 'rigid' | 'fine', validated, date, T (rigide), imageId (précise : image dérivée) } */
  function transformInService(d, im, o) {
    const L = spaceLink(d, im);
    if (!L) {
      if (o && o.optional) return null;
      throw new Error('transformation : image inconnue');
    }
    if (L.state === 'ref') return { key: 'ref', kind: 'identity', validated: true, date: '', T: null, imageId: im.id };
    const v = L.inService;
    if (!v) {
      if (o && o.optional) return null;
      throw new Error(
        `${im.label || im.modality || 'image'} : ${L.state === 'other' ? 'recalée sur une autre référence que celle du dossier' : 'pas encore recalée sur la référence'}`
      );
    }
    return {
      key: v.key,
      kind: v.kind,
      validated: v.validated,
      date: v.date,
      T: v.kind === 'rigid' ? v.obj.T : null,
      imageId: v.kind === 'fine' ? v.obj.id : im.id,
    };
  }
  /** tableau « Images » du dossier : les images rangées par temps d'imagerie, chacune avec son lien vers la référence.
   *  → { ref, mni: { method, grade, validated } | null, points: [{ key, from, to, stayId, stay (libellé de l'exploration), anchor,
   *      apart (années entre ce temps et la référence), growing (le cerveau a pu changer entre les deux : patient de moins de 18 ans
   *      à ce temps et plus d'un an d'écart), rows: [{ im, isRef, isAnchor, link }] }], todo (images sans version en service) } */
  function imagesBoard(d) {
    const ref = d ? refImaging(d) : null,
      refDay = ref ? dayOfIso(ref.date) : '',
      an = (d && d.anatomy) || null,
      m = d ? mniMethod(d) : null,
      out = {
        ref,
        mni: m ? { method: m, grade: mniGrade(d), validated: !!(an && an.mni && an.mni.validated) } : null,
        points: [],
        todo: 0,
      };
    for (const tp of timePoints(d)) {
      const anchor = anchorOfPoint(d, tp),
        ex = tp.stayId ? byId(d.explorations || [], tp.stayId) : null,
        mid = tp.from,
        apart = refDay && mid ? Math.abs(daysBetween(mid, refDay)) / 365.25 : null,
        age = mid && d.patient ? ageAt(d.patient, mid) : null;
      const rows = tp.images.map(im => ({
        im,
        isRef: !!ref && im.id === ref.id,
        isAnchor: !!anchor && im.id === anchor.id,
        link: spaceLink(d, im),
      }));
      out.todo += rows.filter(r => r.link && (r.link.state === 'none' || r.link.state === 'other')).length;
      out.points.push({
        key: tp.key,
        from: tp.from,
        to: tp.to,
        stayId: tp.stayId,
        stay: ex ? ex.label || '' : '',
        anchor,
        apart: apart == null ? null : Math.round(apart * 10) / 10,
        growing: apart != null && apart > 1 && age != null && age < 18 && !rows.some(r => r.isRef),
        rows,
      });
    }
    return out;
  }
  /** Ancre d'une exploration : l'IRM anatomique dans laquelle ses positions s'expriment. Choisie (ex.anchorId), sinon proposée :
   *  la T1 la plus proche avant le début de l'exploration (à défaut une autre IRM anatomique, à défaut la plus proche après).
   *  renvoie { im, auto, days (jours entre l'image et le début ; négatif : image faite après), isRef (c'est la référence du
   *  dossier), ref } ou null s'il n'y a aucune IRM anatomique */
  function anchorOf(d, ex) {
    const ims = ((d && d.imaging) || []).filter(im => !im.derived && ANAT_MRI.includes(im.modality)),
      ref = d ? refImaging(d) : null;
    if (!ex || !ims.length) return null;
    const mk = (im, auto) => {
      const a = dayOfIso(im.date),
        b = dayOfIso(ex.start);
      return { im, auto, days: a && b ? daysBetween(a, b) : null, isRef: !!ref && ref.id === im.id, ref };
    };
    const chosen = ex.anchorId ? ims.find(im => im.id === ex.anchorId) : null;
    if (chosen) return mk(chosen, false);
    const start = dayOfIso(ex.start),
      rank = im => ANAT_MRI.indexOf(im.modality);
    if (!start) return mk(ref && ims.includes(ref) ? ref : ims.slice().sort((a, b) => rank(a) - rank(b))[0], true);
    const score = im => {
      const day = dayOfIso(im.date);
      if (!day) return [2, 0, rank(im)];
      const dd = daysBetween(day, start);
      return [dd >= 0 ? 0 : 1, Math.abs(dd), rank(im)];
    };
    // d'abord les T1 : une T1 avant l'implantation passe devant une FLAIR plus proche
    const best = L =>
      L.slice().sort((a, b) => {
        const x = score(a),
          y = score(b);
        return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
      })[0];
    const t1 = ims.filter(im => im.modality === 'T1');
    return mk(best(t1.length ? t1 : ims), true);
  }
  /** choisit l'ancre d'une exploration (null : revenir à l'ancre proposée) */
  function setAnchor(d, ex, imagingId) {
    const im = imagingId ? byId(d.imaging || [], imagingId) : null;
    if (imagingId && (!im || im.derived || !ANAT_MRI.includes(im.modality))) return false;
    ex.anchorId = im ? im.id : null;
    log(
      d,
      'edit',
      'exploration',
      ex.id,
      im ? `ancre : ${im.label || im.modality}` : 'ancre : proposée par l’application'
    );
    return true;
  }
  /** Écart entre la trajectoire prévue d'une électrode et sa reconstruction, en millimètres, dans le repère de l'IRM de référence.
   *  Mesuré seulement pour une trajectoire chirurgicale (`spec.plan.tip` / `.entry`, monde du T1) et une reconstruction (`spec.real`) :
   *  une cible posée sur le gabarit n'est pas dans le repère du patient, on ne la compare pas.
   *  renvoie { tip (distance pointe prévue → pointe reconstruite), lateral (écart perpendiculaire à l'axe prévu), depth (le long de
   *  l'axe prévu : > 0 = moins profond que prévu, < 0 = plus profond), angle (degrés entre les deux axes), checked } ou null */
  function planDeviation(spec) {
    const P = spec && spec.plan,
      R = spec && spec.real;
    if (!P || !R || !isP3(P.tip) || !isP3(P.entry) || !isP3(R.tip) || !isP3(R.entry)) return null;
    const ax = v3.sub(P.entry, P.tip),
      la = v3.len(ax),
      rx = v3.sub(R.entry, R.tip),
      lr = v3.len(rx);
    if (la < 1 || lr < 1) return null;
    const u = ax.map(v => v / la),
      w = rx.map(v => v / lr),
      dv = v3.sub(R.tip, P.tip),
      depth = v3.dot(dv, u),
      lat = v3.len(
        v3.sub(
          dv,
          u.map(v => v * depth)
        )
      ),
      r1 = x => Math.round(x * 10) / 10;
    return {
      tip: r1(v3.len(dv)),
      lateral: r1(lat),
      depth: r1(depth),
      angle: r1((Math.acos(Math.min(1, Math.abs(v3.dot(u, w)))) * 180) / Math.PI),
      checked: !!R.checked,
    };
  }
  /** écarts des électrodes d'une exploration : { rows: [{ id, name, dev }], n, median, max } (médiane et maximum de l'écart à la pointe) */
  function planDeviations(ex) {
    const rows = ((ex && ex.electrodes) || [])
        .map(s => ({ id: s.id, name: s.name, dev: planDeviation(s) }))
        .filter(r => r.dev),
      t = rows.map(r => r.dev.tip).sort((a, b) => a - b),
      n = t.length;
    return {
      rows,
      n,
      median: n ? Math.round((n % 2 ? t[(n - 1) / 2] : (t[n / 2 - 1] + t[n / 2]) / 2) * 10) / 10 : null,
      max: n ? t[n - 1] : null,
    };
  }
  const locSig = E =>
    JSON.stringify(
      Object.keys(E)
        .sort()
        .map(k => [k, E[k].name, E[k].real.contacts])
    );
  const locNow = ex => {
    const E = {};
    for (const s of (ex && ex.electrodes) || [])
      if (s.real && Array.isArray(s.real.contacts)) E[s.id] = { name: s.name, real: clone(s.real) };
    return E;
  };
  /** Garde l'état présent de la localisation d'une exploration comme une version (appelée à chaque validation, avant et après) :
   *  rien n'est ajouté si elle est identique à la dernière version gardée. renvoie la version, ou null */
  function addLocVersion(d, ex, by, note) {
    if (!ex) return null;
    const E = locNow(ex),
      ids = Object.keys(E);
    if (!ids.length) return null;
    const L = ex.locVersions || (ex.locVersions = []),
      sig = locSig(E);
    if (L.some(v => locSig(v.electrodes) === sig)) return null;
    const v = {
      id: uid('L'),
      date: now(),
      by: by || '',
      note: note || '',
      imagingId: ex.ctImageId || null,
      n: ids.length,
      contacts: ids.reduce((s, k) => s + E[k].real.contacts.length, 0),
      electrodes: E,
    };
    L.push(v);
    return v;
  }
  /** versions gardées de la localisation, de la plus récente à la plus ancienne ; inService = c'est l'état présent ;
   *  moved = nombre d'électrodes dont un plot diffère de l'état présent, maxMove = plus grand déplacement d'un plot (mm) */
  function locVersions(ex) {
    const cur = locNow(ex),
      sig = locSig(cur);
    return ((ex && ex.locVersions) || [])
      .slice()
      .reverse()
      .map(v => {
        let moved = 0,
          maxMove = 0,
          gone = 0;
        for (const [id, e] of Object.entries(v.electrodes || {})) {
          const c = cur[id];
          if (!c) {
            gone++;
            continue;
          }
          let m = 0;
          const a = e.real.contacts,
            b = c.real.contacts;
          if (a.length !== b.length) m = Infinity;
          else for (let i = 0; i < a.length; i++) m = Math.max(m, v3.len(v3.sub(a[i], b[i])));
          if (m > 0.05) {
            moved++;
            if (isFinite(m)) maxMove = Math.max(maxMove, m);
          }
        }
        return {
          v,
          inService: locSig(v.electrodes) === sig,
          moved,
          maxMove: Math.round(maxMove * 10) / 10,
          gone,
          added: Object.keys(cur).filter(id => !(v.electrodes || {})[id]).length,
        };
      });
  }
  /** remet une version de la localisation en service : chaque électrode encore présente reprend sa reconstruction de cette version ;
   *  une reconstruction absente de la version est retirée d'une électrode prévue. L'état présent est d'abord gardé comme version.
   *  renvoie { restored, cleared, missing (électrodes de la version qui n'existent plus) } ou null */
  function useLocVersion(d, ex, versionId, by) {
    const v = ((ex && ex.locVersions) || []).find(x => x.id === versionId);
    if (!v) return null;
    addLocVersion(d, ex, by, 'avant de remettre une version en service');
    let restored = 0,
      cleared = 0,
      missing = 0;
    const byId2 = new Map(ex.electrodes.map(s => [s.id, s]));
    for (const [id, e] of Object.entries(v.electrodes)) {
      const s = byId2.get(id);
      if (!s) {
        missing++;
        continue;
      }
      s.real = clone(e.real);
      restored++;
    }
    for (const s of ex.electrodes)
      if (s.real && !v.electrodes[s.id] && (s.target || (s.plan && s.plan.tip))) {
        delete s.real;
        cleared++;
      }
    log(
      d,
      'edit',
      'exploration',
      ex.id,
      `localisation : version du ${String(v.date).slice(0, 10)} remise en service (${restored} électrodes)`,
      by
    );
    return { restored, cleared, missing };
  }

  Object.assign(S, {
    timePoints,
    ANAT_MRI,
    anchorOfPoint,
    spaceLink,
    transformInService,
    imagesBoard,
    anchorOf,
    setAnchor,
    planDeviation,
    planDeviations,
    addLocVersion,
    locVersions,
    useLocVersion,
  });
  Object.assign(K, {
    dayOfIso,
    daysBetween,
    locSig,
    locNow,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
