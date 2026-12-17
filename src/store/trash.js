/* EpiScope — store/trash.js : corbeille du dossier, identifiants et liens, un objet supprimé n'existe plus pour les autres (électrodes, marques, renommage, codes).
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, byId, clone, log, now, uid } = S;
  const { isP3, fwd } = K;
  const bindRecs = fwd('bindRecs'),
    computations = fwd('computations'),
    normalizeInter = fwd('normalizeInter'),
    settleResults = fwd('settleResults'),
    siteParse = fwd('siteParse'); // autres parties, liées à l’appel

  // ---------------------------------------------------------------- suppression → corbeille (v1.0.1)
  /** Toute suppression passe par la corbeille du dossier (d.trash) : l'objet retiré, sa place, et chaque référence que la
   *  cascade a modifiée (patch), pour une restauration exacte. Les fichiers cités par les objets retirés sont listés
   *  (entry.files) ; library.js les range dans trash/ au lieu de les effacer. */
  const KEYS = {
    exploration: 'explorations',
    session: 'sessions',
    seizure: 'seizures',
    imaging: 'imaging',
    lesion: 'lesions',
    meeting: 'meetings',
    hypothesis: 'hypotheses',
    decision: 'decisions',
    procedure: 'procedures',
    outcome: 'outcomes',
    exam: 'exams',
    gallery: 'gallery',
    aed: 'aedHistory',
    roi: 'rois',
    staffNote: 'staffNotes',
  };
  const TRASH_MAX = 300;
  const FILE_RE = /^(imaging|gallery|ieeg|attachments|derivatives|sourcedata|ses-[A-Za-z0-9]+)\//; // lot 6 (fin) : places BIDS des images, des captures et des vidéos
  let _rec = null; // suppression en cours (cascade) : { items, patches }
  const getPath = (o, path) =>
    String(path)
      .split('.')
      .reduce((a, k) => (a == null ? a : a[k]), o);
  function setPath(o, path, v) {
    const k = String(path).split('.'),
      last = k.pop(),
      p = k.reduce((a, x) => (a == null ? a : a[x]), o);
    if (p != null) p[last] = v;
  }
  /** tableau désigné par loc : { list } (premier niveau) ou { list, id, field } (tableau dans un objet) */
  function locArr(d, loc) {
    if (!loc.id && String(loc.list).includes('.')) {
      // tableau imbriqué hors des listes à identifiants (ex. 'patient.clin.devTrack')
      let a = getPath(d, loc.list);
      if (!Array.isArray(a)) {
        a = [];
        setPath(d, loc.list, a);
      }
      return Array.isArray(getPath(d, loc.list)) ? a : null;
    }
    if (!loc.id) return d[loc.list] || (d[loc.list] = []);
    const o = byId(d[loc.list] || [], loc.id);
    if (!o) return null;
    let a = getPath(o, loc.field);
    if (!Array.isArray(a)) {
      a = [];
      setPath(o, loc.field, a);
    }
    return a;
  }
  /** champ d'un objet du dossier modifié par une cascade (ancienne valeur notée) */
  function recSet(d, list, obj, field, value) {
    const old = getPath(obj, field);
    if (old === value) return;
    if (_rec) _rec.patches.push({ t: 'set', list, id: obj.id, field, old: clone(old) });
    setPath(obj, field, value);
  }
  /** valeur retirée d'un tableau d'un objet (position notée) */
  function recPull(d, list, obj, field, value) {
    const a = getPath(obj, field);
    if (!Array.isArray(a)) return;
    const i = a.indexOf(value);
    if (i < 0) return;
    a.splice(i, 1);
    if (_rec) _rec.patches.push({ t: 'pull', list, id: obj.id, field, value, index: i });
  }
  /** objet retiré de son tableau (place notée) */
  function recDrop(d, loc, obj) {
    const a = locArr(d, loc);
    if (!a) return;
    const i = a.indexOf(obj);
    if (i < 0) return;
    a.splice(i, 1);
    if (_rec) _rec.items.push({ loc, obj, index: i });
  }
  /** chemins de fichiers du dossier cités dans des objets (imaging/…, gallery/…, ieeg/…, attachments/…, derivatives/…) */
  function filesIn(x, out) {
    out = out || new Set();
    if (typeof x === 'string') {
      if (FILE_RE.test(x)) out.add(x);
    } else if (Array.isArray(x)) x.forEach(v => filesIn(v, out));
    else if (x && typeof x === 'object') for (const v of Object.values(x)) filesIn(v, out);
    return out;
  }
  function pushTrash(d, e) {
    const files = [...filesIn(e.items.map(i => i.obj))];
    const entry = Object.assign({ id: uid('T'), t: now(), user: (SV.Store && SV.Store.user) || '' }, e, { files });
    (d.trash = d.trash || []).push(entry);
    if (d.trash.length > TRASH_MAX) d.trash.splice(0, d.trash.length - TRASH_MAX);
    d._snap = d._snap || 'remove'; // la bibliothèque range aussi l'état précédent dans l'historique
    return entry;
  }
  /** suppression enregistrée dans la corbeille ; fn(rec) fait les retraits avec recDrop / recSet / recPull */
  function trashed(d, meta, fn) {
    const top = !_rec;
    if (top) _rec = { items: [], patches: [] };
    try {
      fn();
    } catch (e) {
      if (top) _rec = null;
      throw e;
    }
    if (!top) return null;
    const r = _rec;
    _rec = null;
    if (!r.items.length && !r.patches.some(p => p.t === 'marks')) return null;
    const entry = pushTrash(d, Object.assign({}, meta, { items: r.items, patches: r.patches }));
    log(d, 'remove', meta.kind, meta.itemId, meta.label || '');
    return entry;
  }
  function remove(d, kind, id) {
    const key = KEYS[kind];
    if (!key) return null;
    const it = byId(d[key], id);
    if (!it) return null;
    return trashed(
      d,
      { kind, itemId: id, label: it.label || it.title || it.pseudo || (V.procedure && V.procedure[it.type]) || '' },
      () => {
        if (kind === 'exploration') {
          for (const z of d.seizures.filter(z => z.explorationId === id)) remove(d, 'seizure', z.id);
          for (const g of d.gallery || []) if (g.explorationId === id) recSet(d, 'gallery', g, 'explorationId', null);
          for (const x of d.exams || []) if (x.explorationId === id) recSet(d, 'exams', x, 'explorationId', null);
          for (const x of d.decisions || [])
            if (x.createdExplorationId === id) recSet(d, 'decisions', x, 'createdExplorationId', null);
          for (const x of d.explorations)
            if (x.implant && Array.isArray(x.implant.layers))
              recPull(d, 'explorations', x, 'implant.layers', 'ex:' + id);
        }
        if (kind === 'seizure')
          for (const g of d.gallery || []) if (g.seizureId === id) recSet(d, 'gallery', g, 'seizureId', null);
        if (kind === 'gallery') for (const m of d.meetings) recPull(d, 'meetings', m, 'galleryIds', id);
        if (kind === 'imaging') for (const x of d.exams || []) recPull(d, 'exams', x, 'imagingIds', id);
        if (kind === 'exam')
          for (const g of d.gallery || []) if (g.examId === id) recSet(d, 'gallery', g, 'examId', null);
        if (kind === 'meeting') {
          for (const x of d.decisions) if (x.meetingId === id) recSet(d, 'decisions', x, 'meetingId', null);
          for (const h of d.hypotheses) if (h.meetingId === id) recSet(d, 'hypotheses', h, 'meetingId', null);
        }
        if (kind === 'decision') for (const m of d.meetings) recPull(d, 'meetings', m, 'decisionIds', id);
        if (kind === 'hypothesis' && it.supersedes) {
          const prev = byId(d.hypotheses, it.supersedes);
          if (prev && prev.status === 'revised' && !d.hypotheses.some(h => h !== it && h.supersedes === prev.id))
            recSet(d, 'hypotheses', prev, 'status', 'proposed');
        }
        recDrop(d, { list: key }, it);
      }
    );
  }
  /** retrait d'un élément d'un tableau imbriqué (tracé d'une exploration, pièce jointe d'un bilan…) via la corbeille */
  function discard(d, o) {
    // o = { kind, label, list, id, field, item } — ex. { kind: 'recording', list: 'explorations', id: ex.id, field: 'recordings', item: rec }
    return trashed(
      d,
      {
        kind: o.kind,
        itemId: o.item && o.item.id,
        label: o.label || (o.item && (o.item.title || o.item.name || o.item.label)) || '',
      },
      () => {
        // ligne v4 : une électrode retirée emporte ses stimulations et ses thermocoagulations (même entrée : restaurées avec elle)
        if (o.list === 'explorations' && o.field === 'electrodes' && o.item) {
          const ex = byId(d.explorations, o.id),
            twin = ex && (ex.electrodes || []).find(e => e !== o.item && sameName(e.name, o.item.name)),
            dep = ex && electrodeDependents(ex, o.item);
          if (twin) {
            for (const x of dep.stims.concat(dep.thermo)) x.eid = twin.id;
          } // doublon d'une électrode refaite : ses stimulations passent à celle qui la remplace
          else if (dep) {
            for (const x of dep.stims) recDrop(d, { list: o.list, id: o.id, field: 'stims' }, x);
            for (const x of dep.thermo) recDrop(d, { list: o.list, id: o.id, field: 'thermo' }, x);
          }
          if (ex && !twin) {
            const m = electrodeMarks(d, ex, o.item.name, true);
            if (m.n && _rec) _rec.patches.push({ t: 'marks', list: 'explorations', id: ex.id, marks: m });
          }
        }
        // ligne v4 (lot 4b) : un jeu d'Analyses retiré emporte ses calculs (même entrée : restaurés avec lui)
        if (o.list === 'explorations' && o.field === 'quant' && o.item)
          for (const c of computations(d, o.item)) recDrop(d, { list: 'results' }, c.r);
        recDrop(d, { list: o.list, id: o.id, field: o.field }, o.item);
      }
    );
  }
  /** restaure une entrée de la corbeille ; renvoie { ok, entry, missing } (missing : objets dont le parent a disparu) */
  function restoreTrash(d, trashId) {
    const T = d.trash || [],
      k = T.findIndex(e => e.id === trashId);
    if (k < 0) return { ok: false, missing: [] };
    const e = T[k],
      missing = [];
    for (const it of e.items.slice().reverse()) {
      const a = locArr(d, it.loc);
      if (!a) {
        missing.push(it.obj.label || it.obj.title || it.obj.id);
        continue;
      }
      if (!a.some(x => x && x.id === it.obj.id)) a.splice(Math.min(it.index, a.length), 0, it.obj);
    }
    for (const p of e.patches.slice().reverse()) {
      const o = byId(d[p.list] || [], p.id);
      if (!o) continue;
      if (p.t === 'set') {
        const cur = getPath(o, p.field);
        if (cur == null || cur === '' || p.field === 'status') setPath(o, p.field, p.old);
      } else if (p.t === 'pull') {
        let a = getPath(o, p.field);
        if (!Array.isArray(a)) {
          a = [];
          setPath(o, p.field, a);
        }
        if (!a.includes(p.value)) a.splice(Math.min(p.index, a.length), 0, p.value);
      } else if (p.t === 'marks') putMarks(d, p.marks); // ligne v4 : marques des plots d'une électrode, revenues avec elle
    }
    T.splice(k, 1);
    d._snap = d._snap || 'restore';
    bindRecs(d);
    log(d, 'restore', e.kind, e.itemId, e.label || '');
    return { ok: true, entry: e, missing };
  }
  /** fichiers encore cités par le dossier (hors corbeille) */
  const filesUsed = d => filesIn(Object.assign({}, d, { trash: null, journal: null }));
  /** vide la corbeille (toutes les entrées, ou celles de plus de maxAgeDays jours) ; renvoie les fichiers devenus orphelins */
  function purgeTrash(d, maxAgeDays) {
    const lim = maxAgeDays == null ? Infinity : Date.now() - maxAgeDays * 864e5,
      gone = (d.trash || []).filter(e => maxAgeDays == null || Date.parse(e.t) < lim);
    d.trash = (d.trash || []).filter(e => !gone.includes(e));
    const used = filesUsed(d),
      keepT = filesIn(d.trash);
    const files = [...new Set(gone.flatMap(e => e.files || []))].filter(f => !used.has(f) && !keepT.has(f));
    if (gone.length) {
      d._snap = d._snap || 'purge';
      log(d, 'purge', 'trash', '', gone.length + (gone.length > 1 ? ' éléments' : ' élément'));
    }
    const unlinked = gone.length ? unlinkDangling(d) : 0; // ligne v4 : supprimé pour de bon → plus aucun renvoi
    return { n: gone.length, files, unlinked };
  }
  /** comparaison de versions « 1.2.3 » (pré-versions ignorées) */
  function cmpVersion(a, b) {
    const p = v =>
      String(v || '0')
        .split('-')[0]
        .split('.')
        .map(n => +n || 0);
    const x = p(a),
      y = p(b);
    for (let i = 0; i < 3; i++) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    }
    return 0;
  }
  // ================================================================ ligne v4 — identifiants et liens
  /** Un lien est un identifiant, jamais une position dans une liste ni un chemin. links(d) relève tous les liens du dossier ;
   *  linkCheck(d) dit lesquels ne mènent nulle part. Est un lien : toute valeur d'un champ nommé …Id / …Ids, eid ou supersedes,
   *  et toute chaîne (valeur, clé d'objet, morceau d'une cible « type:id:champ ») qui a la forme d'un identifiant d'EpiScope.
   *  Le journal (qui garde la trace d'objets supprimés) n'est pas lu ; la corbeille compte comme définition (« à la corbeille »).
   *  Un objet se définit par son champ id, ou par un identifiant porté dans son champ key. */
  const isUid = s =>
    typeof s === 'string' &&
    /^[A-Za-z][a-z0-9]{14}$/.test(s) &&
    (t => t > 1.4e12 && t < 4.2e12)(parseInt(s.slice(1, 9), 36));
  const LINK_KEY = /(Id|Ids)$/,
    LINK_ALSO = new Set(['eid', 'supersedes']),
    LINK_NOT = new Set(['participantIds', 'lineage', 'id']); // participantIds : annuaire de la bibliothèque, hors du dossier
  const LINK_SKIP = new Set(['ui', 'sliceViews', 'views', 'view', 'journal']); // état d'affichage et journal : pas des liens du dossier
  function links(d) {
    const defs = new Map(),
      refs = [];
    const def = (o, path, trashed) => {
      if (o && typeof o.id === 'string' && o.id && !defs.has(o.id)) defs.set(o.id, { at: path, trashed: !!trashed });
    };
    // undo : ce qu'il faut faire pour que ce lien n'existe plus (null : pas de retrait simple, l'objet qui le porte est à revoir)
    const ref = (to, at, key, undo) => {
      if (typeof to === 'string' && to) refs.push({ at, to, key, undo: undo || null });
    };
    const walk = (v, path, key, trashed, holder, hk, own) => {
      if (v == null) return;
      if (typeof v === 'string') {
        if (key === 'key') {
          for (const t of v.split(':')) if (isUid(t) && !defs.has(t)) defs.set(t, { at: path, trashed: !!trashed });
          return;
        } // clé propre d'un objet (page libre « free:<id> ») : une définition
        if (trashed || key === 'id' || LINK_NOT.has(key)) return;
        if (key === 'e') {
          if (/\.resection\.contacts\[\d+\]\.e$/.test(path)) ref(v, path, 'e', own);
          return;
        } // contact réséqué { e: identifiant d'électrode, k } : le lien rompu retire le contact
        const undo = Array.isArray(holder)
          ? () => {
              const k = holder.indexOf(v);
              if (k >= 0) holder.splice(k, 1);
            }
          : LINK_KEY.test(key) && hk !== key
            ? () => {
                delete holder[hk];
              }
            : () => {
                holder[hk] = null;
              };
        if (LINK_KEY.test(key) || LINK_ALSO.has(key)) ref(v, path, key, undo);
        else if (isUid(v)) ref(v, path, key, undo);
        else if (v.includes(':') && v.length < 120) for (const t of v.split(':')) if (isUid(t)) ref(t, path, key, null);
        return;
      }
      if (typeof v !== 'object') return;
      if (Array.isArray(v)) {
        v.forEach((x, k) =>
          walk(
            x,
            path + '[' + k + ']',
            key,
            trashed,
            v,
            k,
            x && typeof x === 'object'
              ? () => {
                  const i = v.indexOf(x);
                  if (i >= 0) v.splice(i, 1);
                }
              : null
          )
        );
        return;
      }
      def(v, path, trashed);
      for (const k of Object.keys(v)) {
        if (LINK_SKIP.has(k)) continue;
        if (!trashed && !LINK_NOT.has(key)) {
          if (isUid(k))
            ref(k, path + '{clé}', key, () => {
              delete v[k];
            });
          else if (k.includes(':'))
            for (const t of k.split(':'))
              if (isUid(t))
                ref(t, path + '{clé}', key, () => {
                  delete v[k];
                });
        }
        walk(
          v[k],
          path ? path + '.' + k : k,
          LINK_KEY.test(key) && !LINK_NOT.has(key) && typeof v[k] === 'string' ? key : k,
          trashed,
          v,
          k,
          k === 'e' ? own : null
        ); // table « rôle → identifiant » (quantIds) : ses valeurs sont des liens
      }
    };
    defs.set(d.id, { at: '', trashed: false });
    for (const k of Object.keys(d)) {
      if (LINK_SKIP.has(k) || k === 'id' || k[0] === '_') continue;
      walk(d[k], k, k, k === 'trash', d, k);
    }
    return { defs, refs };
  }
  /** → { defs, links, dangling: [{ at, to }], trashed: [{ at, to }] } ; dangling : lien vers un objet qui n'existe pas */
  function linkCheck(d) {
    const L = links(d),
      out = { defs: L.defs.size, links: L.refs.length, dangling: [], trashed: [] };
    for (const r of L.refs) {
      const t = L.defs.get(r.to);
      if (!t) out.dangling.push({ at: r.at, to: r.to });
      else if (t.trashed) out.trashed.push({ at: r.at, to: r.to });
    }
    return out;
  }
  // ---------------------------------------------------------------- ligne v4 — un objet supprimé n'existe plus pour les autres
  /** Trois règles. 1. Ce qui dépend d'un objet part à la corbeille avec lui et en revient avec lui (stimulations et
   *  thermocoagulations d'une électrode). 2. Un lien vers un objet de la corbeille dort : il n'est pas montré, et se réveille si
   *  l'objet est restauré. 3. Quand l'objet est supprimé pour de bon (corbeille vidée), les liens qui y menaient sont retirés. */
  const sameName = (a, b) =>
    String(a || '')
      .trim()
      .replace(/[’'`´‘]/g, '’')
      .toUpperCase() ===
    String(b || '')
      .trim()
      .replace(/[’'`´‘]/g, '’')
      .toUpperCase();
  /** stimulations et thermocoagulations d'une électrode : par son identifiant, sinon par son nom si l'identifiant ne mène à rien */
  function electrodeDependents(ex, el) {
    const ids = new Set((ex.electrodes || []).map(e => e.id)),
      mine = x => x && (x.eid === el.id || (!ids.has(x.eid) && sameName(x.elec, el.name)));
    return { stims: (ex.stims || []).filter(mine), thermo: (ex.thermo || []).filter(mine) };
  }
  /** rattache par le nom les stimulations et thermocoagulations dont l'identifiant d'électrode ne mène plus à rien (schéma
   *  réimporté, localisation refaite : mêmes électrodes, nouveaux identifiants) → nombre de liens réparés */
  function relinkElectrodes(d) {
    let n = 0;
    for (const ex of d.explorations || []) {
      const E = ex.electrodes || [],
        ids = new Set(E.map(e => e.id));
      for (const x of (ex.stims || []).concat(ex.thermo || [])) {
        if (!x || ids.has(x.eid)) continue;
        const e = E.find(y => sameName(y.name, x.elec));
        if (e) {
          x.eid = e.id;
          n++;
        }
      }
    }
    return n;
  }
  const normName = s =>
    String(s == null ? '' : s)
      .trim()
      .replace(/[’'`´‘]/g, '’');
  /** Marques posées sur les sites (plots ou paires) d'une électrode, désignés par son nom : début et propagation des crises de
   *  l'exploration, pointage intercritique (zone lésionnelle, groupes). take : les retire. → { exId, onset, lesional, groups, n }
   *  Les valeurs d'un jeu d'analyses ne sont pas des marques : ce sont les résultats des voies d'un tracé, gardés tels quels ;
   *  elles ne se placent sur l'implantation que là où une électrode de ce nom existe. */
  function electrodeMarks(d, ex, name, take) {
    const nm = normName(name),
      mine = k => {
        const p = siteParse(k);
        return !!p && p.e === nm;
      },
      out = { exId: ex.id, onset: {}, lesional: {}, groups: {}, notes: {}, n: 0 };
    if (ex.elecNotes && typeof ex.elecNotes === 'object')
      for (const k of Object.keys(ex.elecNotes))
        if (sameName(k, name)) {
          out.notes[k] = ex.elecNotes[k];
          out.n++;
          if (take) delete ex.elecNotes[k];
        } // notes de l'électrode (onglet Intercritique)
    for (const sz of d.seizures || []) {
      const O = sz.explorationId === ex.id && sz.seeg && sz.seeg.onset;
      if (!O) continue;
      for (const k of Object.keys(O))
        if (mine(k)) {
          (out.onset[sz.id] = out.onset[sz.id] || {})[k] = O[k];
          out.n++;
          if (take) delete O[k];
        }
    }
    for (const x of ex.stims || []) {
      if (!x || !x.id) continue; // sites de cette électrode cités par les stimulations (recueil des CCEP, post-décharge, début d'une crise déclenchée)
      const st = {};
      for (const [f, L] of [
        ['ccep', x.ccep],
        ['ad', x.afterDischarge && x.afterDischarge.pairs],
      ]) {
        const hit = (Array.isArray(L) ? L : []).filter(mine);
        if (!hit.length) continue;
        st[f] = hit;
        out.n += hit.length;
        if (take) for (let i = L.length - 1; i >= 0; i--) if (mine(L[i])) L.splice(i, 1);
      }
      const O = x.seizure && x.seizure.onset;
      if (O)
        for (const k of Object.keys(O))
          if (mine(k)) {
            (st.onset = st.onset || {})[k] = O[k];
            out.n++;
            if (take) delete O[k];
          }
      if (Object.keys(st).length) (out.stims = out.stims || {})[x.id] = st;
    }
    const I = ex.inter;
    if (I && typeof I === 'object') {
      for (const k of Object.keys(I.lesional || {}))
        if (mine(k)) {
          out.lesional[k] = I.lesional[k];
          out.n++;
          if (take) delete I.lesional[k];
        }
      for (const g of Array.isArray(I.groups) ? I.groups : []) {
        const L = (g.contacts || []).filter(mine);
        if (!L.length) continue;
        out.groups[g.id] = L;
        out.n += L.length;
        if (take) for (let i = g.contacts.length - 1; i >= 0; i--) if (mine(g.contacts[i])) g.contacts.splice(i, 1);
      }
      for (const z of ['irritative', 'lesional']) {
        const O = I.synth && I.synth[z];
        for (const k of Object.keys(O || {}))
          if (mine(k)) {
            ((out.synth = out.synth || {})[z] = out.synth[z] || {})[k] = O[k];
            out.n++;
            if (take) delete O[k];
          }
      } // synthèse de l'intercritique
    }
    return out;
  }
  /** remet des marques retirées avec leur électrode (sans écraser ce qui a été noté depuis) */
  function putMarks(d, m) {
    const ex = m && byId(d.explorations || [], m.exId);
    if (!ex) return;
    for (const [k, v] of Object.entries(m.notes || {})) {
      ex.elecNotes = ex.elecNotes || {};
      if (!(k in ex.elecNotes)) ex.elecNotes[k] = v;
    }
    for (const [id, st] of Object.entries(m.stims || {})) {
      const x = byId(ex.stims || [], id);
      if (!x) continue;
      if (st.ccep) {
        x.ccep = Array.isArray(x.ccep) ? x.ccep : [];
        for (const k of st.ccep) if (!x.ccep.includes(k)) x.ccep.push(k);
      }
      if (st.ad && x.afterDischarge)
        for (const k of st.ad) if (!x.afterDischarge.pairs.includes(k)) x.afterDischarge.pairs.push(k);
      if (st.onset && x.seizure)
        for (const [k, r] of Object.entries(st.onset)) if (!(k in x.seizure.onset)) x.seizure.onset[k] = r;
    }
    for (const [id, O] of Object.entries(m.onset || {})) {
      const sz = byId(d.seizures || [], id);
      if (!sz) continue;
      const Z = (sz.seeg = sz.seeg || { onset: {} });
      Z.onset = Z.onset || {};
      for (const [k, r] of Object.entries(O)) if (!(k in Z.onset)) Z.onset[k] = r;
    }
    if (!Object.keys(m.lesional || {}).length && !Object.keys(m.groups || {}).length && !m.synth) return;
    const I = (ex.inter = normalizeInter(ex.inter));
    for (const z of ['irritative', 'lesional'])
      for (const [k, v] of Object.entries((m.synth && m.synth[z]) || {})) if (!(k in I.synth[z])) I.synth[z][k] = v;
    for (const [k, v] of Object.entries(m.lesional || {})) if (!(k in I.lesional)) I.lesional[k] = v;
    for (const [gid, L] of Object.entries(m.groups || {})) {
      const g = I.groups.find(x => x.id === gid);
      if (g) for (const k of L) if (!g.contacts.includes(k)) g.contacts.push(k);
    }
  }
  /** marques d'une exploration posées sur un nom d'électrode qui n'existe plus dans son schéma → [{ ex, name, n }] */
  function orphanMarks(d) {
    const out = [];
    for (const ex of d.explorations || []) {
      const have = new Set((ex.electrodes || []).map(e => normName(e.name))),
        names = new Set(),
        see = k => {
          const p = siteParse(k);
          if (p && !have.has(p.e)) names.add(p.e);
        };
      for (const sz of d.seizures || [])
        if (sz.explorationId === ex.id && sz.seeg && sz.seeg.onset) Object.keys(sz.seeg.onset).forEach(see);
      if (ex.inter && typeof ex.inter === 'object') {
        Object.keys(ex.inter.lesional || {}).forEach(see);
        for (const g of Array.isArray(ex.inter.groups) ? ex.inter.groups : []) (g.contacts || []).forEach(see);
      }
      for (const x of ex.stims || []) {
        if (!x) continue;
        (Array.isArray(x.ccep) ? x.ccep : []).forEach(see);
        ((x.afterDischarge && x.afterDischarge.pairs) || []).forEach(see);
        Object.keys((x.seizure && x.seizure.onset) || {}).forEach(see);
      }
      for (const name of names) out.push({ ex, name, n: electrodeMarks(d, ex, name).n });
    }
    return out;
  }
  /** une électrode renommée garde ce qui a été noté sur elle : marques de début de crise et d'intercritique, libellé de ses
   *  stimulations et thermocoagulations (lists : celles de l'espace de travail). À appeler avant de changer el.name. → nombre de reports */
  function renameElectrode(d, ex, el, to, lists) {
    const a = normName(el && el.name),
      b = normName(to);
    if (!a || !b || a === b || !ex) return 0;
    let n = 0;
    const ren = k => {
      const p = siteParse(k);
      return p && p.e === a ? (p.pair ? b + p.k1 + '-' + p.k2 : b + p.k) : null;
    };
    const reMap = O => {
      for (const k of Object.keys(O || {})) {
        const k2 = ren(k);
        if (!k2) continue;
        const v = O[k];
        delete O[k];
        if (!(k2 in O)) O[k2] = v;
        n++;
      }
    };
    for (const sz of d.seizures || []) if (sz.explorationId === ex.id && sz.seeg) reMap(sz.seeg.onset);
    if (ex.inter && typeof ex.inter === 'object') {
      reMap(ex.inter.lesional);
      if (ex.inter.synth) {
        reMap(ex.inter.synth.irritative);
        reMap(ex.inter.synth.lesional);
      }
      for (const g of Array.isArray(ex.inter.groups) ? ex.inter.groups : [])
        if (Array.isArray(g.contacts)) {
          g.contacts.forEach((k, i) => {
            const k2 = ren(k);
            if (k2) {
              g.contacts[i] = k2;
              n++;
            }
          });
          const u = [...new Set(g.contacts)];
          g.contacts.length = 0;
          g.contacts.push(...u);
        }
    }
    if (ex.elecNotes && typeof ex.elecNotes === 'object')
      for (const k of Object.keys(ex.elecNotes))
        if (sameName(k, el.name) && k !== to) {
          const v = ex.elecNotes[k];
          delete ex.elecNotes[k];
          if (!(to in ex.elecNotes)) ex.elecNotes[to] = v;
          n++;
        }
    const reList = L => {
      if (!Array.isArray(L)) return;
      L.forEach((k, i) => {
        const k2 = ren(k);
        if (k2) {
          L[i] = k2;
          n++;
        }
      });
      const u = [...new Set(L)];
      L.length = 0;
      L.push(...u);
    };
    for (const x of (lists && lists.stims) || ex.stims || []) {
      if (!x) continue;
      reList(x.ccep);
      if (x.afterDischarge) reList(x.afterDischarge.pairs);
      if (x.seizure) reMap(x.seizure.onset);
    } // sites cités par les stimulations
    const ids = new Set(((lists && lists.electrodes) || ex.electrodes || []).map(e => e.id));
    for (const x of ((lists && lists.stims) || ex.stims || []).concat((lists && lists.thermo) || ex.thermo || []))
      if (x && (x.eid === el.id || (!ids.has(x.eid) && sameName(x.elec, el.name)))) {
        x.eid = el.id;
        if (x.elec !== to) {
          x.elec = to;
          n++;
        }
      }
    return n;
  }
  /** Numérotation des plots (règle de l'auteur, 30/11/2026). Le plot le plus profond d'une électrode porte le numéro 1, puis
   *  2, 3… jusqu'au plus superficiel, sans saut. Quand la reconstruction est corrigée (plot oublié ajouté, faux plot retiré) :
   *    - ce qui vient du signal reste sur son étiquette : une voie « NA1-2 » d'un tracé désigne les deux plots les plus
   *      profonds de NA, quoi que la reconstruction ait d'abord montré. Valeurs des jeux d'analyses, début de crise, pointage
   *      intercritique, stimulations, thermocoagulations : rien n'est renuméroté, ils se placent d'eux-mêmes au bon endroit ;
   *    - ce qui vient de l'image suit le plot physique : un contact réséqué noté « 1 » alors que le vrai plot 1 n'était pas
   *      reconstruit devient « 2 » quand celui-ci est ajouté. Les régions figées par plot sont recalculées à la validation.
   *  op = { at: numéro (1…) du plot ajouté ou retiré, by: +1 (ajouté) | −1 (retiré) } → nombre de renvois décalés ou retirés.
   *  Toute nouvelle donnée lue sur l'image et rangée par numéro de plot s'ajoute ici. */
  function renumberContacts(d, ex, el, op) {
    const at = +(op && op.at),
      add = !!op && op.by > 0;
    if (!el || !(at >= 1)) return 0;
    let n = 0;
    for (const p of d.procedures || []) {
      const C = p.resection && p.resection.contacts;
      if (!Array.isArray(C)) continue;
      for (let i = C.length - 1; i >= 0; i--) {
        const c = C[i];
        if (!c || c.e !== el.id) continue;
        if (add) {
          if (c.k >= at) {
            c.k++;
            n++;
          }
        } else if (c.k === at) {
          C.splice(i, 1);
          n++;
        } else if (c.k > at) {
          c.k--;
          n++;
        }
      }
    }
    if (n)
      log(
        d,
        'edit',
        'exploration',
        ex && ex.id,
        `${el.name} : plot ${at} ${add ? 'ajouté' : 'retiré'}, ${n} contact(s) réséqué(s) renuméroté(s)`
      );
    return n;
  }
  /** plusieurs renommages d'un coup (validation d'une localisation), sans mélange si deux électrodes échangent leurs noms */
  function renameElectrodes(d, ex, list, lists) {
    let n = 0;
    const L = (list || []).filter(x => x && x[0] && normName(x[0].name) !== normName(x[1]));
    if (L.length === 1) return renameElectrode(d, ex, L[0][0], L[0][1], lists);
    L.forEach((x, i) => {
      renameElectrode(d, ex, x[0], '§' + 'abcdefghijklmnopqrstuvwxyz'[i % 26] + '§', lists);
    });
    L.forEach((x, i) => {
      n += renameElectrode(d, ex, { id: x[0].id, name: '§' + 'abcdefghijklmnopqrstuvwxyz'[i % 26] + '§' }, x[1], lists);
    });
    return n;
  }
  /** stimulations et thermocoagulations dont l'électrode n'existe plus (ni par l'identifiant, ni par le nom) */
  function orphanStims(d) {
    const out = [];
    for (const ex of d.explorations || []) {
      const E = ex.electrodes || [],
        ids = new Set(E.map(e => e.id)),
        lost = x => x && !ids.has(x.eid) && !E.some(y => sameName(y.name, x.elec));
      for (const x of ex.stims || []) if (lost(x)) out.push({ ex, field: 'stims', kind: 'stimulation', item: x });
      for (const x of ex.thermo || [])
        if (lost(x)) out.push({ ex, field: 'thermo', kind: 'thermocoagulation', item: x });
    }
    return out;
  }
  /** retire les liens qui ne mènent à aucun objet (ni vivant, ni à la corbeille) → nombre de liens retirés */
  function unlinkDangling(d) {
    let n = 0;
    for (let pass = 0; pass < 3; pass++) {
      // retirer un élément d'un tableau décale les suivants : on relève à nouveau
      const L = links(d),
        bad = L.refs.filter(r => !L.defs.has(r.to) && r.undo && r.key !== 'eid');
      if (!bad.length) break;
      const seen = new Set();
      for (const r of bad.reverse()) {
        if (seen.has(r.at)) continue;
        seen.add(r.at);
        r.undo();
        n++;
      }
    }
    return n;
  }
  /** remise en ordre demandée par l'utilisateur (carte « Liens du dossier ») : électrodes rattachées par leur nom, stimulations
   *  et thermocoagulations sans électrode mises à la corbeille (restaurables), renvois morts retirés
   *  → { relinked, trashed, unlinked } */
  function settleLinks(d) {
    const relinked = relinkElectrodes(d),
      orph = orphanStims(d),
      om = orphanMarks(d),
      marks = om.reduce((a, x) => a + x.n, 0);
    if (orph.length || marks)
      trashed(
        d,
        {
          kind: 'orphans',
          itemId: '',
          label: `${orph.length} stimulation(s) ou thermocoagulation(s) et ${marks} marque(s) sans électrode`,
        },
        () => {
          for (const o of orph) recDrop(d, { list: 'explorations', id: o.ex.id, field: o.field }, o.item);
          for (const x of om) {
            const m = electrodeMarks(d, x.ex, x.name, true);
            if (m.n) _rec.patches.push({ t: 'marks', list: 'explorations', id: x.ex.id, marks: m });
          }
        }
      );
    const res = settleResults(d),
      nres = res.joined + res.trashed; // lot 4b : calculs sans jeu, avant le retrait des renvois morts
    const unlinked = unlinkDangling(d);
    if (relinked || orph.length || marks || unlinked || nres)
      log(
        d,
        'edit',
        'dossier',
        d.id,
        `liens remis en ordre : ${relinked} rattaché(s) par le nom, ${orph.length} objet(s) et ${marks} marque(s) à la corbeille, ${unlinked} renvoi(s) mort(s) retiré(s)${nres ? `, ${nres} calcul(s) sans jeu rangé(s) à la corbeille` : ''}`
      );
    return { relinked, trashed: orph.length, marks, unlinked, results: nres };
  }

  /** Code lisible et stable d'une crise, d'une stimulation, d'une thermocoagulation : sz-0003, stim-0042, tc-0007. Donné une fois,
   *  dans l'ordre de création, jamais réutilisé (compteurs d.counters) ; c'est lui qui paraîtra dans les tableaux et les noms de
   *  fichiers, pas l'identifiant interne. Renvoie le nombre de codes posés. */
  function ensureCodes(d) {
    const C = (d.counters = Object.assign({ sz: 0, stim: 0, tc: 0 }, d.counters));
    let n = 0;
    const give = (o, k, pre) => {
      if (!o || typeof o !== 'object') return;
      if (o.code) {
        const m = String(o.code).match(/-(\d+)$/);
        if (m && +m[1] > C[k]) C[k] = +m[1];
        return;
      }
    };
    const set = (o, k, pre) => {
      if (!o || typeof o !== 'object' || o.code) return;
      o.code = pre + '-' + String(++C[k]).padStart(4, '0');
      n++;
    };
    const stims = [],
      tcs = [];
    for (const ex of d.explorations || []) {
      for (const x of ex.stims || []) stims.push(x);
      for (const x of ex.thermo || []) tcs.push(x);
    }
    for (const z of d.seizures || []) give(z, 'sz');
    for (const x of stims) give(x, 'stim');
    for (const x of tcs) give(x, 'tc');
    for (const z of d.seizures || []) set(z, 'sz', 'sz');
    for (const x of stims) set(x, 'stim', 'stim');
    for (const x of tcs) set(x, 'tc', 'tc');
    return n;
  }

  /** ligne v4 — une anatomie (segmentation, surfaces, passages) écrite dans le monde de l'image `old` est ré-exprimée dans le
   *  monde de `im` par le passage rigide M (monde(old) → monde(im)) : `toTemplate`, `toDisplay` (composés avec l'inverse),
   *  centre, repères, chaîne vers MNI (étape affine « frame » en tête) ; ses fichiers ne sont pas réécrits (`an.frame`). Utilisée
   *  au changement de référence (reexpress) et pour une anatomie calculée sur un autre T1 que la référence. → true si faite */
  function expressAnatomy(an, Mx, old, im, ok, at) {
    if (
      !an ||
      an.status !== 'done' ||
      !Array.isArray(an.toTemplate) ||
      an.toTemplate.length !== 16 ||
      (an.refImagingId && an.refImagingId !== old.id)
    )
      return false;
    const M4 = SV.Mat4,
      M = M4.from(Mx),
      Mi = M4.inv(M),
      r2 = v => Math.round(v * 100) / 100,
      r6 = v => Math.round(v * 1e6) / 1e6;
    const P = p => (isP3(p) ? M4.apply(M, p[0], p[1], p[2]).map(r2) : p),
      arr = T => Array.from(T).map(r6),
      isI = T => Array.from(T).every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 2e-5);
    const post = T => arr(M4.mul(M4.from(T), Mi));
    an.toTemplate = post(an.toTemplate);
    if (Array.isArray(an.toDisplay) && an.toDisplay.length === 16) an.toDisplay = post(an.toDisplay);
    if (isP3(an.brainCenter)) an.brainCenter = P(an.brainCenter);
    if (an.landmarks && typeof an.landmarks === 'object')
      for (const k of Object.keys(an.landmarks)) {
        const l = an.landmarks[k];
        if (Array.isArray(l) && l.length >= 3) an.landmarks[k] = P(l.slice(0, 3)).concat(l.slice(3));
      }
    // chaîne vers MNI : une étape affine en tête ramène au monde d'origine de la chaîne ; deux passages se composent, un aller-retour s'annule
    const chain = m => {
      if (!m) return;
      if (Array.isArray(m.steps) && m.steps.length) {
        const f = m.steps[0] && m.steps[0].frame ? m.steps.shift() : null,
          T = f ? M4.mul(M4.from(f.T), Mi) : Mi;
        if (!isI(T)) m.steps.unshift({ kind: 'affine', T: arr(T), frame: true });
      }
      chain(m.previous);
    };
    chain(an.mni);
    const F = an.frame && Array.isArray(an.frame.M) ? M4.mul(M, M4.from(an.frame.M)) : M,
      src = (an.frame && an.frame.imageId) || an.refImagingId || old.id;
    if (src === im.id && isI(F)) delete an.frame;
    else
      an.frame = {
        imageId: src,
        M: arr(F),
        inv: arr(M4.inv(F)),
        at: at || now(),
        validated: !!ok && !(an.frame && an.frame.validated === false),
      };
    an.refImagingId = im.id;
    an.refLabel = im.label || an.refLabel;
    return true;
  }

  Object.assign(S, {
    filesIn,
    remove,
    discard,
    restoreTrash,
    filesUsed,
    purgeTrash,
    cmpVersion,
    isUid,
    links,
    linkCheck,
    electrodeDependents,
    relinkElectrodes,
    electrodeMarks,
    orphanMarks,
    renameElectrode,
    renumberContacts,
    renameElectrodes,
    orphanStims,
    unlinkDangling,
    settleLinks,
    ensureCodes,
    expressAnatomy,
  });
  Object.assign(K, {
    KEYS,
    TRASH_MAX,
    FILE_RE,
    _rec,
    getPath,
    setPath,
    locArr,
    recSet,
    recPull,
    recDrop,
    pushTrash,
    trashed,
    LINK_KEY,
    LINK_ALSO,
    LINK_NOT,
    LINK_SKIP,
    sameName,
    normName,
    putMarks,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
