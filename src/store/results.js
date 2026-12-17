/* EpiScope — store/results.js : résultats et calculs gardés (un seul en service), jeux de sources, tableau des résultats.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { byId, clone, log, modalityText, now, refImaging, seizureDays, seizuresOfExploration } = S;
  const { fwd } = K;
  const anatomyList = fwd('anatomyList'),
    discard = fwd('discard'),
    mniMethod = fwd('mniMethod'),
    periodRangeText = fwd('periodRangeText'),
    periodText = fwd('periodText'),
    recDrop = fwd('recDrop'),
    regVersions = fwd('regVersions'),
    trashed = fwd('trashed'),
    volumes = fwd('volumes'),
    whenText = fwd('whenText'); // autres parties, liées à l’appel

  // ---------------------------------------------------------------- ligne v4, lot 4i : jeux de sources (dipôles, cartes)
  /** Un jeu de sources (`ex.esi`) est un dérivé : un dipôle et sa carte, tirés d'un tracé précis et, pour des pointes, d'un jeu de
   *  pointes précis de ce tracé (un groupe de sa détection). Il garde de quoi nommer ses parents (`r.parent`), posé à
   *  l'enregistrement par `stampSource` : { recId, recTitle, spikes: null | { at (date de la détection), k (groupe), n } }.
   *  Retirer le tracé ou refaire la détection ne retire pas le jeu : il reste consultable et `sourceParent` dit ce qui manque.
   *  Un jeu de sources ne se retire que par lui-même (corbeille). */
  function completeSource(r) {
    if (!r || typeof r !== 'object') return r;
    const p = r.parent && typeof r.parent === 'object' ? r.parent : (r.parent = {});
    if (p.recId === undefined) p.recId = r.recId || null;
    if (typeof p.recTitle !== 'string') p.recTitle = '';
    if (p.spikes === undefined) p.spikes = null;
    return r;
  }
  /** pose les parents d'un jeu de sources au moment où il est gardé ; k = groupe de pointes (rang dans la détection), pour des pointes */
  function stampSource(ex, r, k) {
    completeSource(r);
    const rec = (ex.recordings || []).find(x => x.id === r.recId),
      L = rec && rec.esp && rec.esp.last,
      p = r.parent;
    p.recId = r.recId || null;
    if (rec) p.recTitle = rec.title || '';
    p.spikes =
      r.kind === 'spike' && L
        ? {
            at: L.at || '',
            k: k == null ? null : k,
            n:
              (r.meta && r.meta.n) || (L.clusters && L.clusters[k] && L.clusters[k].idx ? L.clusters[k].idx.length : 0),
          }
        : null;
    return r;
  }
  /** état des parents d'un jeu de sources → { rec: 'ok' | 'gone', spikes: null (sans objet) | 'ok' | 'gone' | 'changed', recTitle, text ('' si tout est là) } */
  function sourceParent(ex, r) {
    const rec = (ex.recordings || []).find(x => x.id === r.recId),
      p = r.parent && typeof r.parent === 'object' ? r.parent : {},
      title = (rec && rec.title) || p.recTitle || '';
    if (!rec)
      return {
        rec: 'gone',
        spikes: r.kind === 'spike' ? 'gone' : null,
        recTitle: title,
        text: 'tracé parent supprimé' + (title ? ` (« ${title} »)` : ''),
      };
    if (r.kind !== 'spike') return { rec: 'ok', spikes: null, recTitle: title, text: '' };
    const L = rec.esp && rec.esp.last;
    if (!L || !(L.clusters || []).length)
      return { rec: 'ok', spikes: 'gone', recTitle: title, text: 'jeu de pointes supprimé' };
    const sp = p.spikes,
      n = (r.meta && r.meta.n) || (sp && sp.n) || 0,
      near = c => !!c && c.idx && Math.abs(c.idx.length - n) <= Math.max(2, 0.02 * n);
    // jeu d'avant le lot 4i (pas de parent noté) : reconnu si un groupe de la détection a encore son effectif
    const ok = sp && sp.at ? L.at === sp.at && (sp.k == null || !!L.clusters[sp.k]) : L.clusters.some(near);
    return {
      rec: 'ok',
      spikes: ok ? 'ok' : 'changed',
      recTitle: title,
      text: ok ? '' : 'pointes redétectées depuis : ce jeu vient de la détection d’avant',
    };
  }
  /** jeux de sources d'une exploration avec l'état de leurs parents ; o.kind : 'spike' | 'ictal' ; o.orphan : ceux dont le tracé n'est plus là */
  /** lot 4 (fin) — plusieurs calculs gardés par jeu de sources. Un jeu de sources = un emplacement (`r.slot`) : pour des pointes,
   *  le tracé, la détection et le groupe ; pour un début de crise, le tracé, la crise et la nature (scalp, SEEG). Refaire le
   *  calcul au même emplacement garde le précédent à côté : `r.n` (numéro, figé) et `r.use` (false : gardé, pas en service).
   *  Un calcul retenu pour le staff (★, `r.keep`) n'est pas remplacé : le nouveau se range à côté de lui.
   *  keepSource(ex, r) → { beside, n } (r déjà estampillé par stampSource, pas encore dans ex.esi) ; sourceGroups(ex, o) →
   *  [{ slot, kind, items (par numéro), inUse: [calculs en service] }] ; useSource(ex, id) : ce calcul devient celui du jeu ;
   *  removeSource(d, ex, r) : corbeille ; le calcul gardé le plus récent prend la place d'un calcul en service retiré. */
  const sourceSlot = r =>
    [
      r.kind === 'spike' ? 'spike' : 'ictal',
      r.modality || '',
      r.recId || '',
      r.kind === 'spike'
        ? r.parent && r.parent.spikes
          ? (r.parent.spikes.at || '') + '#' + (r.parent.spikes.k == null ? '' : r.parent.spikes.k)
          : ''
        : r.seizureId || '',
    ].join('|');
  const slotOf = r => r.slot || sourceSlot(r);
  function keepSource(ex, r) {
    r.slot = sourceSlot(r);
    const same = (ex.esi || [])
      .filter(x => x && x !== r && slotOf(x) === r.slot)
      .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    let n = same.reduce((m, x) => Math.max(m, x.n || 0), 0);
    for (const x of same) if (!x.n) x.n = ++n; // calculs d'avant : numérotés dans l'ordre de leur date, une fois
    r.n = n + 1;
    const held = same.some(x => x.use !== false && x.keep);
    if (held) r.use = false;
    else {
      for (const x of same) x.use = false;
      r.use = true;
    }
    return { beside: held, n: r.n };
  }
  function sourceGroups(ex, o) {
    o = o || {};
    const by = new Map();
    for (const r of (ex && ex.esi) || []) {
      if (!r || (o.kind && (o.kind === 'spike') !== (r.kind === 'spike'))) continue;
      const k = slotOf(r);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(r);
    }
    return [...by.entries()].map(([slot, L]) => {
      const items = L.slice().sort(
        (a, b) => (a.n || 0) - (b.n || 0) || String(a.at || '').localeCompare(String(b.at || ''))
      );
      return {
        slot,
        kind: items[0].kind === 'spike' ? 'spike' : 'ictal',
        items,
        inUse: items.filter(x => x.use !== false),
      };
    });
  }
  function useSource(ex, id) {
    const r = ((ex && ex.esi) || []).find(x => x.id === id);
    if (!r) return null;
    const k = slotOf(r);
    for (const x of ex.esi) if (x !== r && slotOf(x) === k) x.use = false;
    r.use = true;
    return r;
  }
  function removeSource(d, ex, r) {
    const k = slotOf(r),
      was = r.use !== false,
      T = discard(d, {
        kind: 'imagerie de source',
        label: r.title || r.kind || '',
        list: 'explorations',
        id: ex.id,
        field: 'esi',
        item: r,
      });
    if (was) {
      const rest = (ex.esi || []).filter(x => slotOf(x) === k);
      if (rest.length && !rest.some(x => x.use !== false)) rest.sort((a, b) => (b.n || 0) - (a.n || 0))[0].use = true;
    }
    return T;
  }
  function sourceSets(ex, o) {
    o = o || {};
    return (ex.esi || [])
      .filter(r => r && (!o.kind || (o.kind === 'spike') === (r.kind === 'spike')))
      .map(r => ({ r, parent: sourceParent(ex, r) }))
      .filter(x => !o.orphan || x.parent.rec === 'gone');
  }
  // ---------------------------------------------------------------- résultats (v1.1.0, provenance.js)
  /** range un résultat (append-only) : le précédent « même calcul » (méthode, tracé, crise, emplacement) passe « superseded » */
  function addResult(d, r) {
    const R = d.results || (d.results = []),
      key = SV.Prov ? SV.Prov.keyOf(r) : null;
    if (key)
      for (const x of R)
        if (x.status === 'current' && SV.Prov.keyOf(x) === key) {
          x.status = 'superseded';
          x.supersededBy = r.id;
          r.supersedes = r.supersedes || x.id;
        }
    R.push(r);
    log(d, 'compute', 'result', r.id, (SV.Prov ? SV.Prov.chip(r) : r.method) + (r.label ? ' — ' + r.label : ''));
    return r;
  }
  const resultById = (d, id) => (d.results || []).find(r => r.id === id) || null;
  /** lignée d'un résultat (le plus récent d'abord) : lui et tous ceux qu'il remplace, puis ceux qui le remplacent */
  function resultLineage(d, id) {
    const R = d.results || [],
      r0 = resultById(d, id);
    if (!r0) return [];
    const key = SV.Prov ? SV.Prov.keyOf(r0) : null;
    const same = key ? R.filter(x => SV.Prov.keyOf(x) === key) : [r0];
    const seen = new Set(),
      out = [];
    const walk = x => {
      if (!x || seen.has(x.id)) return;
      seen.add(x.id);
      out.push(x);
      walk(resultById(d, x.supersedes));
    };
    walk(r0);
    for (const x of same) if (!seen.has(x.id)) out.push(x);
    return out.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  }
  // ---------------------------------------------------------------- ligne v4 — calculs gardés côte à côte, un seul en service (lot 4a)
  /** champs d'un jeu qui viennent du calcul (gardés avec le résultat, repris quand on le choisit) : tout sauf l'identité,
   *  les valeurs (rangées à part) et ce qui règle l'affichage */
  const SET_OWN = new Set(['id', 'values', 'resultId', 'valuesHash', 'choice', 'cmap', 'mode', 'roi', 'hidden']);
  const setSnapshot = q => {
    const o = {};
    for (const [k, v] of Object.entries(q || {})) if (!SET_OWN.has(k) && typeof v !== 'function') o[k] = clone(v);
    return o;
  };
  /** calculs gardés d'un jeu d'Analyses, du plus ancien au plus récent : { r, n, inUse, chosen }.
   *  inUse : celui que lisent les vues, le staff et les rapports (q.resultId) ; chosen : retenu par une personne (q.choice),
   *  et non simplement le dernier calculé ; n : numéro du calcul dans le jeu (r.n une fois figé, sinon son rang) */
  function computations(d, q) {
    if (!d || !q) return [];
    const R = d.results || [],
      seen = new Set(),
      out = [],
      add = r => {
        if (r && !seen.has(r.id)) {
          seen.add(r.id);
          out.push(r);
        }
      };
    for (const r of R) if (r.scope && r.scope.slot === q.id) add(r);
    let r = q.resultId ? resultById(d, q.resultId) : null,
      guard = 0;
    while (r && guard++ < 500) {
      add(r);
      r = r.supersedes ? resultById(d, r.supersedes) : null;
    }
    const idx = new Map(R.map((x, i) => [x.id, i]));
    out.sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')) || idx.get(a.id) - idx.get(b.id));
    let k = 0;
    return out.map(x => {
      k = Math.max(k + 1, x.n || 0);
      const inUse = x.id === q.resultId;
      return { r: x, n: k, inUse, chosen: inUse && !!(q.choice && q.choice.resultId === x.id) };
    });
  }
  /** fige les numéros des calculs d'un jeu (avant d'en retirer ou d'en ajouter un : les numéros ne se décalent pas) */
  function numberComputations(d, q) {
    const C = computations(d, q);
    for (const c of C) if (c.r.n !== c.n) c.r.n = c.n;
    return C;
  }
  /** le calcul en service d'un jeu a-t-il été retenu par une personne ? (un nouveau calcul se range alors à côté, sans le remplacer) */
  const heldResult = (d, q) =>
    q && q.choice && q.resultId && q.choice.resultId === q.resultId ? resultById(d, q.resultId) : null;
  /** range un nouveau calcul r du jeu q. Sans choix d'une personne : il entre en service, le précédent reste gardé (comme avant).
   *  Si le calcul en service a été retenu par une personne : r est gardé à côté, le jeu reste celui du calcul retenu.
   *  renvoie { r, beside, n } */
  function keepComputation(d, q, r) {
    const held = heldResult(d, q),
      C = numberComputations(d, q);
    r.n = (C.length ? C[C.length - 1].n : 0) + 1;
    r.outputs = r.outputs || {};
    r.outputs.set = setSnapshot(q);
    if (held) {
      r.status = 'kept';
      (d.results || (d.results = [])).push(r);
      log(
        d,
        'compute',
        'result',
        r.id,
        (SV.Prov ? SV.Prov.chip(r) : r.method) + (r.label ? ' — ' + r.label : '') + ' (gardé à côté du calcul retenu)'
      );
      applyComputation(q, held);
      return { r, beside: true, n: r.n };
    }
    // le calcul remplacé reste celui de ce jeu, même s'il a été rangé sous une autre clé (résultat « antérieur », tracé renommé)
    const prev = q.resultId ? resultById(d, q.resultId) : null;
    if (prev && prev.scope && prev.scope.slot !== q.id) prev.scope.slot = q.id;
    addResult(d, r);
    if (prev && prev !== r) {
      if (!r.supersedes) r.supersedes = prev.id;
      if (prev.status === 'current') {
        prev.status = 'superseded';
        prev.supersededBy = r.id;
      }
    }
    q.resultId = r.id;
    q.valuesHash = SV.Prov ? SV.Prov.hashJSON(q.values || {}) : q.valuesHash;
    return { r, beside: false, n: r.n };
  }
  /** remet dans le jeu les valeurs et les champs d'un de ses calculs */
  function applyComputation(q, r) {
    q.values = clone((r.outputs && r.outputs.values) || {});
    if (r.outputs && r.outputs.set) {
      for (const [k, v] of Object.entries(r.outputs.set)) if (!SET_OWN.has(k)) q[k] = clone(v);
    } else if (r.note) q.source = r.note;
    q.resultId = r.id;
    q.valuesHash = SV.Prov ? SV.Prov.hashJSON(q.values) : q.valuesHash;
    return q;
  }
  /** « Choisir » : le calcul resultId devient celui du jeu (vues, staff, rapports), retenu par by ; les autres restent gardés */
  function chooseComputation(d, q, resultId, by) {
    const C = numberComputations(d, q),
      c = C.find(x => x.r.id === resultId);
    if (!c) return null;
    const r = c.r;
    if (q.resultId !== r.id) {
      applyComputation(q, r);
      for (const x of C) if (x.r !== r && x.r.status === 'current') x.r.status = 'kept';
      r.status = 'current';
    }
    q.choice = { resultId: r.id, by: by || '', at: now() };
    log(d, 'choose', 'result', r.id, `calcul ${String(c.n).padStart(2, '0')} retenu — ${q.name || ''}`, by);
    return r;
  }
  /** un calcul part à la corbeille du dossier (restaurable) ; renvoie l'entrée, ou null. Auteur, 5 décembre : tous les calculs
   *  d'un jeu se suppriment, y compris celui qui est en service — le calcul gardé le plus récent prend alors sa place (les vues,
   *  le staff et les rapports le lisent), sans être « retenu » par personne. Le seul calcul d'un jeu ne se retire pas seul :
   *  c'est le jeu qui se retire (S.discard), et il emporte son calcul. */
  function trashComputation(d, q, resultId) {
    const C = numberComputations(d, q),
      c = C.find(x => x.r.id === resultId);
    if (!c) return null;
    const lab = `calcul ${String(c.n).padStart(2, '0')} — ${q.name || ''}`;
    if (c.inUse) {
      const others = C.filter(x => x !== c);
      if (!others.length) return null;
      const nx = others[others.length - 1];
      applyComputation(q, nx.r);
      nx.r.status = 'current';
      delete nx.r.supersededBy;
      q.choice = null;
      c.r.status = 'kept';
      log(
        d,
        'choose',
        'result',
        nx.r.id,
        `calcul ${String(nx.n).padStart(2, '0')} en service (le calcul ${String(c.n).padStart(2, '0')} est retiré) — ${q.name || ''}`
      );
    }
    return trashed(d, { kind: 'result', itemId: c.r.id, label: lab }, () => recDrop(d, { list: 'results' }, c.r));
  }
  /** ligne v4 (lot 4b) — calculs sans jeu : résultats de d.results qui ne sont le calcul d'aucun jeu du dossier (leur jeu a été
   *  retiré avant que les calculs ne le suivent à la corbeille). renvoie [{ r, entry }] ; entry : l'entrée de corbeille où dort
   *  leur jeu, s'il y est encore (ils y seront rangés), sinon null (jeu disparu pour de bon) */
  function orphanResults(d) {
    const R = (d && d.results) || [];
    if (!R.length) return [];
    const owned = new Set();
    for (const ex of d.explorations || [])
      for (const q of ex.quant || []) for (const c of computations(d, q)) owned.add(c.r.id);
    const inTrash = new Map();
    for (const e of d.trash || [])
      for (const it of e.items || [])
        if (it.loc && it.loc.field === 'quant' && it.obj && it.obj.id) inTrash.set(it.obj.id, { e, q: it.obj });
    const byResult = new Map();
    for (const { e, q } of inTrash.values()) if (q.resultId) byResult.set(q.resultId, e);
    const out = [];
    for (const r of R) {
      if (owned.has(r.id)) continue;
      const slot = r.scope && r.scope.slot,
        t = (slot && inTrash.get(slot)) || null;
      out.push({ r, entry: t ? t.e : byResult.get(r.id) || null });
    }
    // un calcul remplacé suit le sort de celui qui l'a remplacé
    const byId = new Map(out.map(x => [x.r.id, x]));
    for (const x of out) {
      let y = x,
        g = 0;
      while (!y.entry && y.r.supersededBy && byId.has(y.r.supersededBy) && g++ < 100) y = byId.get(y.r.supersededBy);
      if (y.entry) x.entry = y.entry;
    }
    return out;
  }
  /** range les calculs sans jeu : avec leur jeu dans son entrée de corbeille (ils reviendront avec lui), sinon ensemble dans une
   *  entrée « calculs d'un jeu disparu » (restaurable). renvoie { joined, trashed } */
  function settleResults(d) {
    const O = orphanResults(d);
    if (!O.length) return { joined: 0, trashed: 0 };
    let joined = 0;
    const lost = [];
    for (const x of O) {
      const i = d.results.indexOf(x.r);
      if (i < 0) continue;
      if (x.entry) {
        d.results.splice(i, 1);
        x.entry.items.unshift({ loc: { list: 'results' }, obj: x.r, index: i });
        joined++;
      } else lost.push(x.r);
    }
    if (lost.length)
      trashed(d, { kind: 'result', itemId: '', label: `${lost.length} calcul(s) d’un jeu disparu` }, () => {
        for (const r of lost) recDrop(d, { list: 'results' }, r);
      });
    return { joined, trashed: lost.length };
  }
  /** ligne v4 (lot 4c) — produits calculés une fois, gardés et réutilisés par d'autres calculs et par les vues : versions de
   *  recalage, passage du T1 au gabarit MNI, anatomie du patient, volumes. Liste en lecture seule (le retrait d'un produit reste
   *  sur son écran, par la corbeille). renvoie [{ kind, id, label, detail, date, active, validated, stale, uses }] */
  function keptProducts(d) {
    const out = [],
      an = (d && d.anatomy) || null,
      ref = d ? refImaging(d) : null,
      name = im => (im && (im.label || modalityText(im))) || 'image';
    for (const im of (d && d.imaging) || []) {
      if (im.derived) continue;
      for (const x of regVersions(d, im))
        out.push({
          kind: 'reg',
          id: x.key,
          label: `Recalage ${name(im)} → ${ref ? name(ref) : 'référence'}`,
          detail: x.label.replace(/^recalée \(|\)$/g, ''),
          date: x.date || '',
          bytes: x.kind === 'fine' && x.obj ? x.obj.bytes || 0 : 0,
          active: !!x.active,
          validated: !!x.validated,
          stale: !x.ref,
          uses: x.active
            ? 'coupes, calques, calculs faits sur cette image' + (im.modality === 'CT' ? ', position des plots' : '')
            : 'gardé, pas en service',
        });
    }
    if (an && an.toTemplate) {
      const m = mniMethod(d),
        M = an.mni || null;
      out.push({
        kind: 'mni',
        id: 'mni:affine',
        label: 'T1 → gabarit MNI',
        detail: 'affine',
        date: an.date || '',
        active: m === 'affine',
        validated: false,
        stale: false,
        uses:
          m === 'affine'
            ? 'coordonnées MNI des plots, Imagerie en MNI, export de recherche'
            : 'point de départ du passage fin',
      });
      if (M && M.method && M.method !== 'affine')
        out.push({
          kind: 'mni',
          id: 'mni:' + M.method,
          label: 'T1 → gabarit MNI',
          detail:
            M.method === 'elastix'
              ? 'recalage fin (elastix)'
              : M.method === 'tps' || M.method === 'landmarks'
                ? 'non linéaire, sur repères'
                : String(M.method),
          date: M.date || M.at || '',
          active: m === M.method,
          validated: !!M.validated,
          stale: false,
          uses:
            m === M.method
              ? 'coordonnées MNI des plots, Imagerie en MNI, export de recherche'
              : 'calculé ; fichier à relire pour être en service',
        });
    }
    // ligne v4 : bibliothèque d'anatomies — celle en service et les gardées, chacune avec son époque
    for (const row of anatomyList(d)) {
      const a = row.an,
        sg = a.segmentation;
      out.push({
        kind: 'anat',
        id: row.service ? 'anat' : 'anat:' + a.id,
        label: `Anatomie ${a.code || ''} · ${row.epoch.text}`,
        detail: [sg ? sg.name || sg.method : '', 'segmentation, surfaces'].filter(Boolean).join(' · '),
        date: a.date || '',
        active: row.service,
        validated: a.status === 'validated',
        stale: !row.onRef,
        uses: row.service
          ? 'vues 3D, régions des plots, modèle de tête, contours des coupes'
          : row.onRef
            ? 'gardée : affichable en 3D, peut être mise en service'
            : 'gardée : son T1 n’a pas de passage vers la référence actuelle',
      });
    }
    for (const v of volumes(d))
      out.push({
        kind: 'vol',
        id: v.id,
        label: 'Volume · ' + ((v.derived && v.derived.short) || 'ROI'),
        bytes: v.bytes || 0,
        detail: [
          v.label || '',
          v.derived && v.derived.ml != null ? Math.round(v.derived.ml * 10) / 10 + ' mL' : '',
          v.derived && v.derived.method ? v.derived.method : '',
        ]
          .filter(Boolean)
          .join(' · '),
        date: (v.derived && v.derived.date) || '',
        active: true,
        validated: !!(v.derived && v.derived.validated),
        stale: false,
        uses:
          v.derived && v.derived.kind === 'exclude'
            ? 'masquage des recalages'
            : v.derived && (v.derived.kind === 'cavity' || v.derived.kind === 'resection')
              ? 'plots et régions réséqués, calques, vues 3D'
              : 'calques, vues 3D',
      });
    // lot 4 (fin) : résultats d'imagerie — chaque post-traitement (correction de volume partiel, asymétrie…) est une image
    // dérivée gardée ; refait sur la même image, il se range à côté du précédent, numéroté dans l'ordre des dates
    {
      const POST = { pvc: 'Correction de volume partiel', asym: 'Asymétrie' },
        byK = new Map();
      for (const im of (d && d.imaging) || []) {
        const D = im.derived;
        if (!D || D.mask || !POST[D.kind]) continue;
        const k = D.kind + '|' + (D.from || '');
        if (!byK.has(k)) byK.set(k, []);
        byK.get(k).push(im);
      }
      for (const L of byK.values()) {
        L.sort((a, b) => String(a.derived.date || '').localeCompare(String(b.derived.date || '')));
        const src = byId(d.imaging, L[0].derived.from);
        L.forEach((im, i) => {
          const D = im.derived;
          out.push({
            kind: 'post',
            id: im.id,
            label: `${POST[D.kind]} · ${src ? name(src) : 'image'}`,
            detail: [
              L.length > 1 ? 'calcul ' + String(i + 1).padStart(2, '0') : '',
              D.short || '',
              D.method || '',
              D.fwhm ? D.fwhm + ' mm' : '',
              D.reg ? 'recalage ' + D.reg : '',
            ]
              .filter(Boolean)
              .join(' · '),
            date: D.date || '',
            bytes: im.bytes || 0,
            n: i + 1,
            of: L.length,
            active: true,
            validated: !!D.validated,
            stale: !!(D.from && ref && D.refId && D.refId !== ref.id),
            uses: 'coupes, calques, staff et rapports',
          });
        });
      }
    }
    // lot 4e : produits du signal — fichiers de calcul rangés à côté d'un tracé (rapport d'énergie de l'EI, carte de l'empreinte,
    // énergie de l'EM, liens h², évènements HFO), relus par les panneaux et les calculs qui en dépendent
    const ML = (SV.Prov && SV.Prov.METHODS) || {};
    for (const ex of (d && d.explorations) || [])
      for (const r of ex.recordings || []) {
        const seen = new Set(),
          raw = new Set(Object.values(r.files || {}).concat(r.file ? [r.file] : []));
        const walk = (o, top, sz, depth) => {
          if (o == null || depth > 6) return;
          if (typeof o === 'string') {
            if (
              /^(ieeg\/|derivatives\/episcope-(ieeg|eeg)\/)/.test(o) &&
              /\.(bin|json|json\.gz)$/.test(o) &&
              !raw.has(o) &&
              !seen.has(o)
            ) {
              seen.add(o);
              const z = sz ? byId(d.seizures || [], sz) : null;
              out.push({
                kind: 'signal',
                id: o,
                label: 'Calcul du signal · ' + ((ML[top] || {}).label || top),
                detail: [r.title || 'tracé', z ? z.label : ''].filter(Boolean).join(' · '),
                date: '',
                bytes: 0,
                active: true,
                validated: false,
                stale: false,
                uses: 'panneau de la méthode et calculs qui en dépendent, sans recalcul',
              });
            }
            return;
          }
          if (Array.isArray(o)) {
            if (o.length <= 40) for (const v of o) walk(v, top, sz, depth + 1);
            return;
          }
          if (typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, top || k, sz, depth + 1);
        };
        for (const [k, v] of Object.entries(r))
          if (!['files', 'file', 'clock', 'view', 'marks', 'sz', 'bySz', 'free', 'per', 'quantIds'].includes(k))
            walk(v, k, null, 0);
        for (const [sid, sl] of Object.entries(r.sz || {}).concat(
          Object.values(r.per || {}).map(x => ['', x]),
          r.free ? [['', r.free]] : []
        ))
          for (const [k, v] of Object.entries(sl || {}))
            if (k !== 'marks' && k !== 'quantIds') walk(v, k, sid || null, 0);
      }
    return out;
  }
  /** ligne de source d'un résultat, la même partout où il est montré : méthode · crise ou période · tracé · calcul et date · auteur.
   *  renvoie { method, where, rec, calc, by, text } ; r : un calcul du jeu (défaut : celui en service) */
  function sourceLine(d, q, r) {
    if (!d || !q) return { method: '', where: '', rec: '', calc: '', by: '', text: '' };
    const C = computations(d, q),
      c = (r && C.find(x => x.r.id === r.id)) || C.find(x => x.inUse) || null,
      P = SV.Prov,
      R = c ? c.r : null;
    const mk = R ? R.method : P ? P.methodOf(q.method) : q.method,
      M = (P && P.METHODS[mk]) || null,
      method = (M ? M.label : q.method || 'jeu saisi') + (R && R.sub ? ' · ' + R.sub : '');
    let ex = null,
      rec = null;
    for (const e of d.explorations || []) {
      if ((e.quant || []).includes(q)) ex = e;
      for (const x of e.recordings || [])
        if (x.id === q.ieeg) {
          rec = x;
          ex = ex || e;
        }
    }
    const szId = q.seizureId || (R && R.scope && R.scope.seizureId) || null,
      z = szId ? byId(d.seizures || [], szId) : null;
    const where = z
      ? (z.label || 'crise') + (z.code ? ' (' + z.code + ')' : '')
      : rec
        ? 'tracé sans crise désignée'
        : ex
          ? 'exploration'
          : '';
    const recTxt = rec
      ? (rec.title || 'tracé') +
        (rec.clock && rec.clock.start ? ' · ' + whenText(String(rec.clock.start).slice(0, 10)) : '')
      : '';
    const calc = c
      ? `calcul ${String(c.n).padStart(2, '0')}` +
        (R.created && P ? ' du ' + P.day(R.created) : R.legacy ? ' (antérieur à la version 1.1)' : '')
      : 'saisi, sans calcul enregistré';
    const by = R && R.by ? R.by : '';
    return {
      method,
      where,
      rec: recTxt,
      calc,
      by,
      text: [method, where, recTxt, calc, by].filter(Boolean).join(' · '),
    };
  }
  /** audit P38 / P50 — nom court d'un jeu d'Analyses, pour l'écran et les textes proposés : « méthode · crise » (ou la période,
   *  ou « intercritique ») ; jamais le nom du fichier d'acquisition gardé dans q.name (il reste en infobulle) */
  function quantShort(d, q, o) {
    if (!q) return '';
    o = o || {};
    const P = SV.Prov,
      mk = P ? P.methodOf(q.method) : q.method,
      M = (P && (P.METHODS[mk] || P.METHODS[String(mk).split('-')[0]])) || null,
      method = M ? M.label : q.method || 'jeu';
    if (o.where === false) return method;
    const z = q.seizureId ? byId(d.seizures || [], q.seizureId) : null;
    let where = z ? z.label || 'crise' : '';
    if (!where && q.periodId)
      for (const e of d.explorations || []) {
        const p = byId(e.periods || [], q.periodId);
        if (p) where = periodText(d, e, p) || 'période intercritique';
      }
    if (!where && M && M.on === 'inter') where = 'intercritique';
    return [method, where].filter(Boolean).join(' · ');
  }
  /** tableau des résultats d'une exploration : une ligne par méthode, une colonne par crise, par tracé sans crise et pour
   *  l'exploration (synthèses, imports) ; une case = les jeux de cette méthode et leurs calculs gardés.
   *  renvoie { cols: [{ key, kind: 'sz' | 'rec' | 'ex', id, label, when, rec }], rows: [{ method, label, level, cells: [null | [{ q, comps }]] }] } ;
   *  case null : la méthode ne s'applique pas à cette colonne */
  function resultsBoard(d, ex) {
    const P = SV.Prov,
      M = (P && P.METHODS) || {},
      cols = [],
      recs = ex.recordings || [],
      quant = ex.quant || [];
    const days = new Map();
    for (const g of seizureDays(d, ex.id)) for (const z of g.seizures) days.set(z.id, g.n);
    const recOfSz = z =>
      recs.find(r => r.seizureId === z.id || (r.sz && r.sz[z.id]) || (r.bySz && r.bySz[z.id])) || null;
    for (const z of seizuresOfExploration(d, ex.id)) {
      const j = days.get(z.id),
        r = recOfSz(z);
      cols.push({
        key: 'sz:' + z.id,
        kind: 'sz',
        id: z.id,
        label: z.label || 'Crise',
        when: [j != null ? 'J' + j : '', z.datetime ? whenText(String(z.datetime).slice(0, 10)) : '']
          .filter(Boolean)
          .join(' · '),
        rec: r ? r.title || '' : '',
      });
    }
    const szCol = new Set(cols.map(c => c.id));
    const perCol = new Set();
    for (const p of ex.periods || [])
      if (quant.some(q => q.periodId === p.id)) {
        perCol.add(p.id);
        const r = recs.find(x => x.id === p.recId);
        cols.push({
          key: 'per:' + p.id,
          kind: 'rec',
          id: p.id,
          label: 'Intercritique',
          when: periodText(d, ex, p),
          rec: r ? (r.title || '') + ' · ' + periodRangeText(p) : '',
        });
      }
    for (const r of recs)
      if (
        quant.some(
          q => q.ieeg === r.id && !(q.seizureId && szCol.has(q.seizureId)) && !(q.periodId && perCol.has(q.periodId))
        )
      )
        cols.push({
          key: 'rec:' + r.id,
          kind: 'rec',
          id: r.id,
          label: 'Intercritique',
          when: r.clock && r.clock.start ? whenText(String(r.clock.start).slice(0, 10)) : '',
          rec: r.title || '',
        });
    const recCol = new Set(cols.filter(c => c.kind === 'rec' && c.key.startsWith('rec:')).map(c => c.id));
    const colOf = q =>
      q.seizureId && szCol.has(q.seizureId)
        ? 'sz:' + q.seizureId
        : q.periodId && perCol.has(q.periodId)
          ? 'per:' + q.periodId
          : q.ieeg && recCol.has(q.ieeg)
            ? 'rec:' + q.ieeg
            : 'ex:';
    if (quant.some(q => colOf(q) === 'ex:'))
      cols.push({ key: 'ex:', kind: 'ex', id: ex.id, label: 'Exploration', when: 'synthèses, imports', rec: '' });
    const mOf = q => {
      const r = q.resultId ? resultById(d, q.resultId) : null;
      return r ? r.method : q.method ? (P ? P.methodOf(q.method) : q.method) : 'import';
    };
    const by = new Map();
    for (const q of quant) {
      const m = mOf(q);
      if (!by.has(m)) by.set(m, []);
      by.get(m).push(q);
    }
    const order = Object.keys(M)
      .filter(m => by.has(m))
      .concat([...by.keys()].filter(m => !M[m]));
    const applies = (m, c) => {
      const on = (M[m] || {}).on;
      return !on || c.kind === 'ex' || (on === 'ict') === (c.kind === 'sz');
    };
    const rows = order.map(m => ({
      method: m,
      label: (M[m] || {}).label || m,
      level: (M[m] || {}).level || null,
      cells: cols.map(c => {
        const L = by
          .get(m)
          .filter(q => colOf(q) === c.key)
          .map(q => ({ q, comps: computations(d, q) }));
        return L.length ? L : applies(m, c) ? [] : null;
      }),
    }));
    return { cols, rows };
  }

  Object.assign(S, {
    completeSource,
    stampSource,
    sourceParent,
    sourceSlot,
    keepSource,
    sourceGroups,
    useSource,
    removeSource,
    sourceSets,
    addResult,
    resultById,
    resultLineage,
    setSnapshot,
    computations,
    numberComputations,
    heldResult,
    keepComputation,
    applyComputation,
    chooseComputation,
    trashComputation,
    orphanResults,
    settleResults,
    keptProducts,
    sourceLine,
    quantShort,
    resultsBoard,
  });
  Object.assign(K, {
    slotOf,
    SET_OWN,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
