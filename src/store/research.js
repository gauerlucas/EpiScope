/* EpiScope — store/research.js : données de recherche du dossier : histologie, comorbidités, parcours, résection et cavité, plots portés, régions figées.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, byId, explorationsSorted, log, now, refImaging, today, uid } = S;
  const { isP3, sortDate, v3, fwd } = K;
  const newDev = fwd('newDev'),
    newPathway = fwd('newPathway'),
    newResection = fwd('newResection'),
    normalizeDevTrack = fwd('normalizeDevTrack'),
    when = fwd('when'),
    whenText = fwd('whenText'); // autres parties, liées à l’appel

  // ---------------------------------------------------------------- v2.1.0 : données de recherche dans le dossier
  // Histologie fermée, comorbidités développementales, statut du parcours, contacts dans la résection, région VEP de chaque
  // plot figée à la validation, transformation vers MNI (affine ou non linéaire) : nées des besoins de la recherche, rangées
  // dans le dossier pour qu'une requête les lise telles qu'elles ont été établies, sans les recalculer.
  const HISTO = new Map();
  for (const [g, , L] of V.histology) for (const [k, t] of L) HISTO.set(k, { group: g, label: t });
  const DEV_KEYS = V.devComorb.map(x => x[0]);
  function normalizeResearch(d) {
    const P = d.patient;
    P.dev = Object.assign(newDev(), P.dev && typeof P.dev === 'object' ? P.dev : {});
    for (const k of DEV_KEYS)
      if (!(P.dev[k] in (k === 'id' ? Object.assign({ '': 1, no: 1 }, V.idSeverity) : V.devValue))) P.dev[k] = '';
    if (P.clin) normalizeDevTrack(P.clin);
    d.pathway = Object.assign(newPathway(), d.pathway && typeof d.pathway === 'object' ? d.pathway : {});
    if (!(d.pathway.status in V.pathwayStatus)) d.pathway.status = '';
    if (d.pathway.status !== 'declined' || !(d.pathway.reason in V.declineReason)) d.pathway.reason = '';
    // v3.6.0 : volume de résection dessiné (image dérivée masque) dont l'intervention tire ses régions
    for (const x of (d.procedures || []).concat(d.decisions || []))
      x.volumeId = typeof x.volumeId === 'string' && x.volumeId ? x.volumeId : null;
    for (const p of d.procedures || []) {
      p.histologyCodes = Array.isArray(p.histologyCodes)
        ? [...new Set(p.histologyCodes.filter(k => HISTO.has(k)))]
        : [];
      p.resection = Object.assign(newResection(), p.resection && typeof p.resection === 'object' ? p.resection : {});
      p.resection.contacts = (Array.isArray(p.resection.contacts) ? p.resection.contacts : [])
        .filter(c => c && c.e && +c.k >= 1)
        .map(c => ({ e: String(c.e), k: +c.k, how: c.how in V.resectHow ? c.how : 'manual' }));
    }
  }
  /** histologie : libellé, groupe, texte d'une procédure (codes puis texte libre) */
  const histologyLabel = k => (HISTO.get(k) || { label: k }).label,
    histologyGroup = k => (HISTO.get(k) || {}).group || '';
  const histologyText = p =>
    [...(p.histologyCodes || []).map(histologyLabel), p.histology || ''].filter(Boolean).join(' ; ');
  /** comorbidités développementales : « DI moyenne, TSA » (oui seulement) ; null = rien de renseigné */
  function devText(P, short) {
    const D = (P && P.dev) || {};
    if (!DEV_KEYS.some(k => D[k])) return null;
    return V.devComorb
      .filter(([k]) => D[k] && D[k] !== 'no')
      .map(([k, t, s]) => (short ? s : t) + (k === 'id' && D.id !== 'yes' ? ' ' + V.idSeverity[D.id] : ''))
      .join(', ');
  }
  /** statut du parcours suggéré par le dossier (procédures, décision « pas de chirurgie ») : une aide, jamais écrite seule */
  function pathwaySuggest(d) {
    const td = today(),
      done = d.procedures.filter(p => p.date && String(p.date) <= td).sort(sortDate),
      last = done[done.length - 1];
    if (last)
      return {
        status: 'operated',
        why: `${V.procedure[last.type] || last.type} du ${whenText(last.date)}`,
        procedureId: last.id,
      };
    const no = d.decisions
      .filter(x => x.type === 'none' && x.status !== 'cancelled')
      .sort(sortDate)
      .pop();
    if (no) {
      const m = no.meetingId && byId(d.meetings, no.meetingId);
      return {
        status: 'declined',
        why: `décision « pas de chirurgie »${m ? ' du staff du ' + whenText(m.date) : no.date ? ' du ' + whenText(no.date) : ''}`,
      };
    }
    if (d.explorations.length || d.meetings.length || d.procedures.length)
      return { status: 'evaluation', why: d.procedures.length ? 'intervention programmée' : 'bilan en cours' };
    return { status: '', why: '' };
  }
  function setPathway(d, o) {
    const W = (d.pathway = Object.assign(newPathway(), d.pathway, o || {}));
    if (!(W.status in V.pathwayStatus)) W.status = '';
    if (W.status !== 'declined') W.reason = '';
    W.at = now();
    log(
      d,
      'edit',
      'dossier',
      d.id,
      'statut du parcours : ' + V.pathwayStatus[W.status] + (W.reason ? ' (' + V.declineReason[W.reason] + ')' : '')
    );
    return W;
  }
  /** contacts dans la résection : exploration SEEG de référence (choisie, sinon la dernière avec des électrodes réelles) */
  function resectionExploration(d, p) {
    const R = p.resection || {},
      ex = R.explorationId ? byId(d.explorations, R.explorationId) : null;
    if (ex) return ex;
    const L = resectionCandidates(d, p);
    return L[L.length - 1] || null;
  }
  /** audit P63 : SEEG proposées pour les contacts d'une intervention = celles qui la précèdent (début ≤ date de
   *  l'intervention, ou date inconnue) ; o.later : aussi les postérieures (recherche : électrodes récentes sur une
   *  chirurgie ancienne), jamais choisies d'office */
  function resectionCandidates(d, p, o) {
    const at = String((p && p.date) || ''),
      start = e => String(e.start || e.date || '');
    return explorationsSorted(d).filter(
      e =>
        e.kind === 'seeg' &&
        (e.electrodes || []).some(s => s.real && s.real.contacts) &&
        ((o && o.later) || !at || !start(e) || start(e).slice(0, 10) <= at.slice(0, 10))
    );
  }
  /** l'exploration est-elle postérieure à l'intervention ? */
  function explorationAfter(ex, p) {
    const at = String((p && p.date) || '').slice(0, 10),
      st = String((ex && (ex.start || ex.date)) || '').slice(0, 10);
    return !!(at && st && st > at);
  }
  /** retour du 15 déc. — images d'une intervention, situées par rapport à sa date (et non par leur temps « pré / post-opératoire »
   *  du dossier, qui se rapporte à la prise en charge en cours) : { at, before, after, undated, ref, refAfter, anatAfter }.
   *  before / after : IRM natives (pas de dérivée) datées avant / après l'intervention ; sans date d'intervention ou d'image,
   *  le temps de l'image décide (postop / followup = après) ; refAfter : le T1 de référence est postérieur à l'intervention (la
   *  cavité y est déjà : pas de « T1 pré-opératoire » pour cette intervention) ; anatAfter : idem pour l'image de l'anatomie. */
  function procedureImages(d, p) {
    const at = String((p && p.date) || '').slice(0, 10),
      ref = refImaging(d),
      an = d && d.anatomy,
      src = an && S.anatomySource ? S.anatomySource(d, an) : null;
    const side = im => {
      const t = String((im && im.date) || '').slice(0, 10);
      if (at && t) return t > at ? 'after' : t < at ? 'before' : 'same';
      return ['postop', 'followup'].includes(im && im.timepoint) ? 'after' : im && im.timepoint ? 'before' : 'undated';
    };
    const out = { at, before: [], after: [], undated: [], ref, refAfter: false, anatAfter: false, side };
    for (const im of (d && d.imaging) || []) {
      if (!im || im.derived || !im.file) continue;
      const s0 = side(im);
      (s0 === 'after' ? out.after : s0 === 'undated' ? out.undated : out.before).push(im);
    }
    out.refAfter = !!ref && side(ref) === 'after';
    out.anatAfter = !!(src || ref) && side(src || ref) === 'after';
    return out;
  }
  const contactName = (spec, k) => String(spec.name || '').replace(/’/g, "'") + k;
  /** contacts réséqués d'une procédure, résolus sur les électrodes : [{ spec, k, name, how, region }] (contacts disparus ignorés) */
  function resectedContacts(d, p) {
    const ex = resectionExploration(d, p);
    if (!ex) return [];
    const out = [];
    for (const c of (p.resection && p.resection.contacts) || []) {
      const spec = (ex.electrodes || []).find(s => s.id === c.e);
      if (!spec) continue;
      out.push({ spec, k: c.k, name: contactName(spec, c.k), how: c.how, region: contactRegion(spec, c.k) });
    }
    return out;
  }
  /** remplace (how = 'cavity' : seulement les contacts déduits de la cavité ; les ajouts à la main restent) ou bascule un contact */
  function setResected(d, p, list, how) {
    const R = (p.resection = Object.assign(newResection(), p.resection));
    const keep = how === 'cavity' ? R.contacts.filter(c => c.how === 'manual') : [];
    const seen = new Set(keep.map(c => c.e + ':' + c.k));
    R.contacts = keep.concat(
      list.filter(c => !seen.has(c.e + ':' + c.k)).map(c => ({ e: c.e, k: +c.k, how: how || 'manual' }))
    );
    log(d, 'edit', 'procedure', p.id, `contacts dans la résection : ${R.contacts.length}`);
    return R.contacts;
  }
  function toggleResected(d, p, e, k) {
    const R = (p.resection = Object.assign(newResection(), p.resection)),
      i = R.contacts.findIndex(c => c.e === e && c.k === +k);
    if (i >= 0) R.contacts.splice(i, 1);
    else R.contacts.push({ e, k: +k, how: 'manual' });
    log(d, 'edit', 'procedure', p.id, `contacts dans la résection : ${R.contacts.length}`);
    return i < 0;
  }
  /** ligne v4, lot 5f — comparaison pré / post-opératoire.
   *  1. Plots dans la cavité selon le recalage de l'IRM post-opératoire : une cavité segmentée sur la version rigide et une autre sur
   *     la version précise (déformable, cavité grossière exclue) ne contiennent pas forcément les mêmes plots. `p.resection.inside =
   *     { rigid: { imagingId, contacts: [{ e, k }], at }, deformable: { … } }` garde les deux réponses ; cavityKind(image de cavité)
   *     dit laquelle ; resectionColumns(d, p) → { ex, has: { rigid, deformable }, rows: [{ spec, k, name, declared, rigid, deformable }] }
   *     (null = pas calculé) : trois colonnes par plot pour l'écran et l'export.
   *  2. Plots portés sur l'IRM post-opératoire (`ex.derivedSets`) : la position mesurée d'un plot (scanner post-implantation, repère
   *     de la référence) ne change jamais ; un jeu dérivé dit où se trouve ce même tissu dans l'image post-opératoire recalée
   *     rigidement, d'après la transformation déformable d'une version précise. { id, date, by, imageId, linkId (image dérivée de la
   *     version précise), refId, method, version, n, median, p90, max (mm), positions: { <électrode>: [[x, y, z]…] } }. Approximatif par
   *     nature (marque « atlas / à vérifier » tant que le recalage précis n'est pas validé) ; jamais utilisé à la place de la mesure.
   *     addDerivedSet remplace le jeu du même lien (même transformation : même calcul) ; derivedSetOf(ex, imageId) → le plus récent ;
   *     contactShifts(ex, set) → { rows: [{ eid, name, k, mm }], byElec: [{ eid, name, n, median, max }], n, median, p90, max } ;
   *     derivedSetState(d, ex, set) → 'ok' | 'stale' (plots modifiés depuis, ou autre référence). */
  const cavityKind = im => (im && im.derived && im.derived.method === 'cavity2' ? 'deformable' : 'rigid');
  function setCavityInside(d, p, im, list) {
    const R = (p.resection = Object.assign(newResection(), p.resection)),
      kind = cavityKind(im);
    if (!R.inside || typeof R.inside !== 'object') R.inside = {};
    R.inside[kind] = {
      imagingId: im ? im.id : null,
      contacts: (list || []).map(c => ({ e: c.e, k: +c.k })),
      at: now(),
    };
    return kind;
  }
  function resectionColumns(d, p) {
    const ex = resectionExploration(d, p),
      R = (p && p.resection) || {},
      I = R.inside || {},
      key = c => c.e + ':' + c.k,
      dec = new Set((R.contacts || []).map(key));
    const set = k => (I[k] && Array.isArray(I[k].contacts) ? new Set(I[k].contacts.map(key)) : null),
      rg = set('rigid'),
      df = set('deformable'),
      rows = [];
    if (ex)
      for (const spec of ex.electrodes || [])
        if (spec.real && spec.real.contacts)
          spec.real.contacts.forEach((_, i) => {
            const k = i + 1,
              id = spec.id + ':' + k;
            rows.push({
              spec,
              k,
              name: contactName(spec, k),
              declared: dec.has(id),
              rigid: rg ? rg.has(id) : null,
              deformable: df ? df.has(id) : null,
            });
          });
    return {
      ex,
      has: { rigid: !!rg, deformable: !!df },
      rows,
      differ: rg && df ? rows.filter(r => r.rigid !== r.deformable).length : 0,
    };
  }
  const quantile = (A, q) => {
    if (!A.length) return null;
    const i = (A.length - 1) * q,
      a = Math.floor(i),
      b = Math.ceil(i);
    return A[a] + (A[b] - A[a]) * (i - a);
  };
  function addDerivedSet(d, ex, o) {
    if (!ex || !o || !o.positions) return null;
    const L = Array.isArray(ex.derivedSets) ? ex.derivedSets : (ex.derivedSets = []),
      pos = {},
      mm = [],
      r2 = v => Math.round(v * 100) / 100,
      r1 = v => Math.round(v * 10) / 10;
    for (const s of ex.electrodes || []) {
      const C = s.real && s.real.contacts,
        P = o.positions[s.id];
      if (!C || !Array.isArray(P) || P.length !== C.length || !P.every(isP3)) continue;
      pos[s.id] = P.map(q => q.map(r2));
      C.forEach((c, i) => mm.push(v3.len(v3.sub(P[i], c))));
    }
    if (!mm.length) return null;
    mm.sort((a, b) => a - b);
    const ref = refImaging(d);
    const set = {
      id: uid('D'),
      date: now(),
      by: o.by || '',
      imageId: o.imageId || null,
      linkId: o.linkId || null,
      refId: ref ? ref.id : null,
      method: o.method || 'elastix',
      version: o.version || '',
      validated: !!o.validated,
      n: mm.length,
      median: r1(quantile(mm, 0.5)),
      p90: r1(quantile(mm, 0.9)),
      max: r1(mm[mm.length - 1]),
      positions: pos,
    };
    const k = L.findIndex(x => x.linkId && x.linkId === set.linkId);
    if (k >= 0) L.splice(k, 1, set);
    else L.push(set);
    log(
      d,
      'compute',
      'exploration',
      ex.id,
      `plots portés sur l’IRM post-opératoire (déformable) : ${set.n} plots, déplacement médian ${String(set.median).replace('.', ',')} mm, maximal ${String(set.max).replace('.', ',')} mm`
    );
    return set;
  }
  const derivedSetOf = (ex, imageId) =>
    ((ex && ex.derivedSets) || [])
      .filter(x => !imageId || x.imageId === imageId)
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .pop() || null;
  function contactShifts(ex, set) {
    const rows = [],
      byElec = [],
      r1 = v => Math.round(v * 10) / 10;
    if (!ex || !set) return { rows, byElec, n: 0, median: null, p90: null, max: null };
    for (const s of ex.electrodes || []) {
      const C = s.real && s.real.contacts,
        P = set.positions && set.positions[s.id];
      if (!C || !P || P.length !== C.length) continue;
      const m = C.map((c, i) => v3.len(v3.sub(P[i], c)));
      m.forEach((v, i) => rows.push({ eid: s.id, name: contactName(s, i + 1), k: i + 1, mm: r1(v) }));
      const so = m.slice().sort((a, b) => a - b);
      byElec.push({ eid: s.id, name: s.name, n: m.length, median: r1(quantile(so, 0.5)), max: r1(so[so.length - 1]) });
    }
    const all = rows.map(r => r.mm).sort((a, b) => a - b);
    return {
      rows,
      byElec,
      n: all.length,
      median: all.length ? r1(quantile(all, 0.5)) : null,
      p90: all.length ? r1(quantile(all, 0.9)) : null,
      max: all.length ? all[all.length - 1] : null,
    };
  }
  function derivedSetState(d, ex, set) {
    if (!set) return null;
    const ref = refImaging(d);
    if (set.refId && ref && set.refId !== ref.id) return 'stale';
    for (const s of (ex && ex.electrodes) || []) {
      const C = s.real && s.real.contacts,
        P = set.positions && set.positions[s.id];
      if (!C) continue;
      if (!P || P.length !== C.length) return 'stale';
      if (s.real.date && String(s.real.date) > String(set.date)) return 'stale';
    }
    return 'ok';
  }
  /** Implantation (auteur, 29 novembre) — ce qui dépend de la position des plots et a été calculé avant leur dernière retouche.
   *  Une retouche (plot déplacé, ajouté, retiré, électrode refaite) est datée : `real.editedAt`, à défaut `real.date`. renvoie
   *  { last (date de la dernière retouche), items: [{ kind: 'regions' | 'derived' | 'inside' | 'source', n, text, fix }] } — vide si tout
   *  est à jour. Rien n'est recalculé ni effacé : la liste dit quoi refaire, et où. */
  function positionStale(d, ex) {
    const out = { last: '', items: [] },
      E = ((ex && ex.electrodes) || []).filter(s => s.real && s.real.contacts),
      when = s => String(s.real.editedAt || s.real.date || '');
    for (const s of E) if (when(s) > out.last) out.last = when(s);
    if (!out.last) return out;
    const pl = (n, w, ws) => `${n} ${n > 1 ? ws || w + 's' : w}`;
    {
      const L = E.filter(
        s => s.real.regions && s.real.regionsMeta && s.real.regionsMeta.at && String(s.real.regionsMeta.at) < when(s)
      );
      if (L.length)
        out.items.push({
          kind: 'regions',
          n: L.length,
          text: `régions figées de ${pl(L.length, 'électrode')} (${L.map(s => s.name).join(', ')})`,
          fix: 'valider de nouveau la localisation',
        });
    }
    {
      const L = (ex.derivedSets || []).filter(x => derivedSetState(d, ex, x) === 'stale');
      if (L.length)
        out.items.push({
          kind: 'derived',
          n: L.length,
          text: `${pl(L.length, 'jeu', 'jeux')} de plots portés par le recalage précis`,
          fix: 'refaire le report dans la carte de la résection',
        });
    }
    {
      let n = 0;
      for (const p of d.procedures || []) {
        if (resectionExploration(d, p) !== ex) continue;
        for (const x of Object.values((p.resection && p.resection.inside) || {}))
          if (x && x.at && String(x.at) < out.last) n++;
      }
      if (n)
        out.items.push({
          kind: 'inside',
          n,
          text: `plots dans la cavité (${pl(n, 'calcul')})`,
          fix: 'relancer « plots dans la cavité » dans la carte de la résection',
        });
    }
    {
      const L = (ex.esi || []).filter(
        r => r && r.modality === 'seeg' && r.use !== false && r.at && String(r.at) < out.last
      );
      if (L.length)
        out.items.push({
          kind: 'source',
          n: L.length,
          text: `${pl(L.length, 'source SEEG', 'sources SEEG')} (triangulation sur les plots)`,
          fix: 'relancer le calcul depuis le tracé',
        });
    }
    return out;
  }
  /** position d'un plot dans un jeu dérivé (ou null) */
  const derivedPosition = (set, spec, k) => {
    const P = set && set.positions && spec && set.positions[spec.id];
    return P && P[k - 1] ? P[k - 1].slice() : null;
  };
  /** région VEP de chaque plot, figée à la validation : spec.real.regions[k-1] = { code, name } ; regionsMeta = atlas, anatomie */
  function stampContactRegions(d, spec, labels, meta) {
    if (!spec || !spec.real || !Array.isArray(labels)) return false;
    spec.real.regions = labels.map(l => ({ code: +l.code || 0, name: String(l.name || '') }));
    spec.real.regionsMeta = Object.assign(
      { atlas: 'VEP', anatomyDate: (d.anatomy && d.anatomy.date) || null, space: 'patient', at: now() },
      meta || {}
    );
    return true;
  }
  const contactRegion = (spec, k) => {
    const r = spec && spec.real && spec.real.regions;
    return r && r[k - 1] ? r[k - 1] : null;
  };
  /** Lot 2 (fin) — « cortical d'après le signal » (plan, U6). La segmentation dit dans quel tissu tombe un plot : une commodité.
   *  Un plot est cortical quand son signal est cortical, et c'est une personne qui le dit : `spec.cortical = { '<k>': { by, at } }`
   *  — sur l'électrode, pas dans sa reconstruction : refaire la localisation ne l'efface pas. Jugement lu sur le tracé : il reste
   *  sur son étiquette (pas de renumérotation), comme les valeurs et les marques.
   *  contactCortical(spec, k) → { by, at } | null ; setContactCortical(d, ex, spec, k, on, by) ;
   *  contactTissue(spec, k, near) → { white, region, cortical, text } ; near = { name, mm } région la plus proche, calculée par
   *  l'interface (facultatif). La substance blanche n'est jamais nommée comme une zone : « substance blanche (segmentation) · à
   *  2 mm de … » ; corticalContacts(ex) → [{ e (nom), k }] pour les exports et les rapports. */
  const contactCortical = (spec, k) => (spec && spec.cortical && spec.cortical[k]) || null;
  function setContactCortical(d, ex, spec, k, on, by) {
    if (!spec || !(+k >= 1)) return null;
    if (!spec.cortical || typeof spec.cortical !== 'object' || Array.isArray(spec.cortical)) spec.cortical = {};
    if (on) spec.cortical[k] = { by: by || '', at: now() };
    else delete spec.cortical[k];
    if (!Object.keys(spec.cortical).length) delete spec.cortical;
    log(
      d,
      'edit',
      'exploration',
      ex && ex.id,
      `${spec.name}${k} : ${on ? 'cortical d’après le signal' : 'jugement « cortical d’après le signal » retiré'}`,
      by
    );
    return contactCortical(spec, k);
  }
  function contactTissue(spec, k, near) {
    const r = contactRegion(spec, k),
      white = !(r && +r.code >= 1),
      c = contactCortical(spec, k);
    const seg =
      !spec || !spec.real || !spec.real.regions
        ? 'tissu non calculé'
        : white
          ? 'substance blanche (segmentation)' +
            (near && near.name ? ` · à ${Math.max(1, Math.round(near.mm || 1))} mm de ${near.name}` : '')
          : `${r.name} (segmentation)`;
    return {
      white,
      region: white ? null : r,
      cortical: !!c,
      text: seg + (c ? ` · cortical d’après le signal${c.by ? ' (' + c.by + ')' : ''}` : ''),
    };
  }
  const corticalContacts = ex => {
    const out = [];
    for (const s of (ex && ex.electrodes) || [])
      for (const k of Object.keys(s.cortical || {})) out.push({ e: s.name, k: +k });
    return out.sort((a, b) => String(a.e).localeCompare(String(b.e), 'fr', { numeric: true }) || a.k - b.k);
  };
  /** 'ok' | 'missing' (pas encore étiqueté) | 'stale' (anatomie recalculée depuis : les régions figées restent, à réétiqueter si voulu) */
  function contactRegionStatus(d, spec) {
    const R = spec && spec.real;
    if (!R || !R.contacts) return null;
    if (!R.regions || R.regions.length !== R.contacts.length) return 'missing';
    return d.anatomy &&
      d.anatomy.date &&
      R.regionsMeta &&
      R.regionsMeta.anatomyDate &&
      R.regionsMeta.anatomyDate !== d.anatomy.date
      ? 'stale'
      : 'ok';
  }

  // ---------------------------------------------------------------- audit P17 : discordances possibles du dossier
  /** Contrôles de cohérence du dossier, sans rien écrire : une pastille les signale, l'utilisateur décide.
   *  → [{ k, text, go }] ; go = onglet où la donnée se corrige ('lesions' = carte Lésions de la Synthèse). */
  function recordChecks(d) {
    const P = (d && d.patient) || {},
      L = (d && d.lesions) || [],
      E = (P.etiologies || (P.etiology ? [{ k: P.etiology }] : [])).map(e => e.k),
      out = [];
    if (P.mri === 'lesional' && !L.length)
      out.push({ k: 'mri-nolesion', text: 'IRM lésionnelle, mais aucune lésion décrite', go: 'lesions' });
    if (P.mri === 'negative' && L.some(l => l.source === 'radiology'))
      out.push({
        k: 'mri-neg-lesion',
        text: 'IRM négative, mais une lésion vient du compte rendu radiologique',
        go: 'maladie',
      });
    if (E.includes('structural') && !L.length && P.mri !== 'lesional')
      out.push({ k: 'struct-nolesion', text: 'Étiologie structurelle sans lésion décrite', go: 'lesions' });
    return out;
  }

  Object.assign(S, {
    normalizeResearch,
    histologyLabel,
    histologyGroup,
    histologyText,
    devText,
    pathwaySuggest,
    setPathway,
    resectionExploration,
    contactName,
    resectedContacts,
    setResected,
    toggleResected,
    cavityKind,
    setCavityInside,
    resectionColumns,
    addDerivedSet,
    derivedSetOf,
    contactShifts,
    derivedSetState,
    positionStale,
    derivedPosition,
    stampContactRegions,
    contactRegion,
    contactCortical,
    setContactCortical,
    contactTissue,
    corticalContacts,
    contactRegionStatus,
    recordChecks,
    resectionCandidates,
    explorationAfter,
    procedureImages,
  });
  Object.assign(K, {
    HISTO,
    DEV_KEYS,
    quantile,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
