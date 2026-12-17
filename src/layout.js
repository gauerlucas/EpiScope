/* EpiScope — layout.js (ligne v4, lot 6a) : le rangement d'un sujet en fichiers (docs/V4.md, « Rangement en fichiers »).
 *   Sans DOM. Découpe le dossier tel qu'il s'enregistre (`S.recordOf`) en fichiers par entité, dans l'arbre du plan — un dossier
 *   de sujet lisible sans EpiScope — et le reconstitue à l'identique :
 *     sourcedata/sub-X/                      identité (seule zone identifiante)
 *     derivatives/episcope-clinical/sub-X/   fiche, bilans, lésions, traitements, chirurgie, staffs, hypothèses, journal ;
 *                                            par exploration : fiche, implantation, stimulations, thermocoagulations, intercritique, tracés
 *     derivatives/episcope-semiology/sub-X/  un fichier par crise
 *     derivatives/episcope-ieeg | -eeg/      jeux d'analyses d'une exploration (SEEG | scalp), et un fichier par calcul :
 *                                            …_sz-0003_desc-ei01_quant.json — jamais réécrit, un nouveau calcul = un nouveau fichier
 *     derivatives/episcope-anat/sub-X/       images, anatomie, régions d'intérêt
 *     .episcope/trash/                       corbeille du dossier
 *   `split` puis `join` rendent exactement le même dossier (ordre des listes et des champs compris) : c'est ce que vérifie
 *   `test_layout.mjs`, et l'essai à blanc du Journal. Ce module n'écrit rien : l'enregistrement reste celui de library.js. */
(function (SV) {
  'use strict';
  const VERSION = 1;
  const FOLDERS = [
    ['sourcedata', 'identité (seule zone identifiante)'],
    ['derivatives/episcope-clinical', 'fiche, bilans, explorations, staffs, journal'],
    ['derivatives/episcope-semiology', 'une crise par fichier'],
    ['derivatives/episcope-ieeg', 'analyses et résultats SEEG'],
    ['derivatives/episcope-eeg', 'analyses et résultats de scalp'],
    ['derivatives/episcope-ieeg-esi', 'sources SEEG : dipôles, cartes'],
    ['derivatives/episcope-eeg-esi', 'imagerie de source de scalp : dipôles, cartes'],
    ['derivatives/episcope-anat', 'images, anatomie, régions d’intérêt'],
    ['.episcope', 'corbeille, état d’affichage'],
  ];
  /** champs de premier niveau rangés chacun dans son fichier : [champ(s), dossier, suffixe] */
  const TOP = [
    [['identity'], 'sourcedata', 'identity'],
    [['exams'], 'derivatives/episcope-clinical', 'exams'],
    [['lesions'], 'derivatives/episcope-clinical', 'lesions'],
    [['aedHistory'], 'derivatives/episcope-clinical', 'treatments'],
    [['procedures', 'outcomes'], 'derivatives/episcope-clinical', 'surgery'],
    [['hypotheses', 'decisions'], 'derivatives/episcope-clinical', 'hypotheses'],
    [['staffNotes'], 'derivatives/episcope-clinical', 'staffnotes'],
    [['journal'], 'derivatives/episcope-clinical', 'journal'],
    [['gallery', 'syncLinks'], 'derivatives/episcope-clinical', 'gallery'],
    [['imaging'], 'derivatives/episcope-anat', 'imaging'],
    [['anatomy', 'anatomyKept'], 'derivatives/episcope-anat', 'anatomy'],
    [['rois'], 'derivatives/episcope-anat', 'rois'],
    [['trash'], '.episcope/trash', 'trash'],
  ];
  /** champs d'une exploration rangés à part de sa fiche : [champ(s), suffixe] ; les jeux d'analyses vont avec les résultats */
  const EXP = [
    [['electrodes', 'locVersions'], 'implantation'],
    [['stims'], 'stimulations'],
    [['thermo'], 'thermocoagulations'],
    [['inter'], 'interictal'],
    [['recordings'], 'recordings'],
  ];
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  /** rien dedans : liste vide, objet dont tout est vide, texte vide — une partie vide n'a pas de fichier (un EEG de scalp n'a ni
   *  implantation, ni stimulations, ni thermocoagulations) : ses champs restent dans la fiche de l'exploration */
  const empty = v =>
    v == null ||
    v === '' ||
    v === false ||
    (Array.isArray(v) ? v.every(empty) : typeof v === 'object' ? Object.values(v).every(empty) : false);
  const safe = s => String(s || '').replace(/[^A-Za-z0-9]+/g, '') || 'x';
  const subOf = d =>
    'sub-' + safe((SV.BIDS && SV.BIDS.subOf ? SV.BIDS.subOf(d) : '') || (d.subject && d.subject.label) || d.id);
  const quantRoot = ex => (ex.kind === 'seeg' ? 'derivatives/episcope-ieeg' : 'derivatives/episcope-eeg');
  /** étiquette de session de chaque exploration, unique dans le sujet */
  function sessions(d) {
    const out = new Map(),
      used = new Set();
    for (const ex of d.explorations || []) {
      let s = safe((SV.BIDS && SV.BIDS.sesOf ? SV.BIDS.sesOf(d, ex) : '') || ex.kind + (ex.rank || ''));
      if (used.has(s)) s += safe(ex.id).slice(-6);
      used.add(s);
      out.set(ex.id, 'ses-' + s);
    }
    return out;
  }
  const wrap = (sub, kind, data) => ({ layout: VERSION, kind, subject: sub, data });
  /** lot 6h — valeurs d'un calcul écrites en table : marque laissée à leur place dans la fiche, et ce qui peut sortir en table */
  const TSV_MARK = '@tsv',
    TSV_HEAD = 'name\tvalue';
  const tabular = v =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length > 0 &&
    Object.entries(v).every(
      ([k, x]) => k && !/[\t\n\r]/.test(k) && k.trim() === k && typeof x === 'number' && isFinite(x)
    );
  /** dossier (tel qu'il s'enregistre) → { sub, files: { chemin: contenu } } ; rien n'est modifié dans d */
  function split(d) {
    const sub = subOf(d),
      ses = sessions(d),
      files = {},
      put = (path, kind, data) => {
        if (files[path]) throw new Error('rangement : deux entités pour ' + path);
        files[path] = wrap(sub, kind, data);
      };
    const rec = {},
      taken = new Set(['explorations', 'seizures', 'meetings', 'results']);
    for (const [keys, root, suf] of TOP) {
      const data = {};
      let any = false;
      for (const k of keys)
        if (k in d) {
          data[k] = clone(d[k]);
          taken.add(k);
          any = true;
        }
      if (any) put(`${root}/${sub}/${sub}_${suf}.json`, suf, data);
    }
    for (const k of Object.keys(d)) if (!taken.has(k)) rec[k] = clone(d[k]);
    const szCode = new Map(
        (d.seizures || []).filter(z => z.code && !/[^a-z0-9-]/i.test(z.code)).map(z => [z.id, z.code])
      ),
      resNames = new Set();
    /* nom d'un calcul : crise, méthode et numéro du calcul (desc-ei01) ; l'identifiant ne s'ajoute que si deux calculs porteraient le même nom */
    const resPath = (base, r) => {
      const z = r.scope && szCode.get(r.scope.seizureId),
        stem = `${base}${z ? '_' + z : ''}_desc-${safe(r.method).toLowerCase()}${String(r.n || 0).padStart(2, '0')}`;
      let p = stem;
      if (resNames.has(p)) p = stem + 'x' + safe(r.id).slice(-6);
      resNames.add(p);
      return p + '_quant.json';
    };
    /* lot 6h : un calcul = deux fichiers, comme le veut BIDS pour une table — `_quant.tsv` (une ligne par voie : ce qu'un tableur ou
       un script lit sans EpiScope) et `_quant.json` (méthode, version, réglages, entrées, auteur, date). Les valeurs ne sortent de la
       fiche que si elles sont une table simple (noms sans tabulation, nombres finis) ; sinon elles y restent. */
    const putRes = (path, r) => {
      const rr = clone(r),
        vals = rr.outputs && rr.outputs.values;
      if (tabular(vals)) {
        rr.outputs.values = TSV_MARK;
        put(path.replace(/\.json$/, '.tsv'), 'values', { values: vals });
      }
      put(path, 'quant', rr);
    };
    const C = 'derivatives/episcope-clinical',
      exOrder = [],
      resBy = new Map();
    for (const r of d.results || []) {
      const e = r.scope && r.scope.explorationId && ses.has(r.scope.explorationId) ? r.scope.explorationId : '';
      if (!resBy.has(e)) resBy.set(e, []);
      resBy.get(e).push(r);
    }
    const resOrder = (d.results || []).map(r => r.id);
    for (const ex of d.explorations || []) {
      const s = ses.get(ex.id),
        base = `${sub}/${s}/${sub}_${s}`,
        own = {},
        part = new Set(),
        hasSets = 'quant' in ex && !empty(ex.quant),
        hasSrc = 'esi' in ex && !empty(ex.esi);
      if (hasSets) part.add('quant');
      if (hasSrc) part.add('esi');
      exOrder.push(ex.id);
      for (const [keys, suf] of EXP) {
        if (keys.every(k => !(k in ex) || empty(ex[k]))) continue;
        const data = {};
        for (const k of keys)
          if (k in ex) {
            data[k] = clone(ex[k]);
            part.add(k);
          }
        put(`${C}/${base}_${suf}.json`, suf, data);
      }
      for (const k of Object.keys(ex)) if (!part.has(k)) own[k] = clone(ex[k]);
      put(`${C}/${base}_exploration.json`, 'exploration', { fields: Object.keys(ex), record: own });
      if (hasSets) put(`${quantRoot(ex)}/${base}_sets.json`, 'sets', { explorationId: ex.id, quant: clone(ex.quant) });
      /* lot 4i : jeux de sources (dipôles, cartes) — des dérivés à part, dans le dossier de l'imagerie de source */
      if (hasSrc)
        put(`${quantRoot(ex)}-esi/${base}_sources.json`, 'sources', { explorationId: ex.id, esi: clone(ex.esi) });
      for (const r of resBy.get(ex.id) || [])
        putRes(resPath(`${quantRoot(ex)}/${sub}/${s}/${ex.kind === 'seeg' ? 'ieeg' : 'eeg'}/${sub}_${s}`, r), r);
    }
    for (const r of resBy.get('') || []) putRes(resPath(`derivatives/episcope-ieeg/${sub}/${sub}`, r), r);
    const szOrder = [],
      szNames = new Set();
    for (const z of d.seizures || []) {
      let n = safe(z.code || z.id);
      if (szNames.has(n)) n += safe(z.id).slice(-6);
      szNames.add(n);
      szOrder.push(z.id);
      put(
        `derivatives/episcope-semiology/${sub}/${sub}_${z.code && !/[^a-z0-9-]/i.test(z.code) && n === safe(z.code) ? z.code : n}_seizure.json`,
        'seizure',
        clone(z)
      );
    }
    const mOrder = [],
      mNames = new Set();
    for (const m of d.meetings || []) {
      let n =
        String(m.date || '')
          .slice(0, 10)
          .replace(/[^0-9]/g, '') || 'sansdate';
      while (mNames.has(n)) n += 'b';
      mNames.add(n);
      mOrder.push(m.id);
      put(`${C}/${sub}/${sub}_staff-${n}.json`, 'staff', clone(m));
    }
    put(`${C}/${sub}/${sub}_record.json`, 'record', {
      fields: Object.keys(d),
      record: rec,
      order: { explorations: exOrder, seizures: szOrder, meetings: mOrder, results: resOrder },
      has: {
        explorations: 'explorations' in d,
        seizures: 'seizures' in d,
        meetings: 'meetings' in d,
        results: 'results' in d,
      },
    });
    return { sub, files };
  }
  /** fichiers → dossier, à l'identique de celui qui a été découpé */
  function join(files) {
    const F = Object.values(files),
      one = k => F.find(f => f.kind === k),
      all = k => F.filter(f => f.kind === k),
      R = one('record');
    if (!R) throw new Error('rangement : fiche du sujet absente');
    const src = Object.assign({}, R.data.record);
    for (const [keys, , suf] of TOP) {
      const f = one(suf);
      if (f) for (const k of keys) if (k in f.data) src[k] = f.data[k];
    }
    const byId = L => new Map(L.map(x => [x.id, x])),
      ord = (ids, M) => ids.map(id => M.get(id)).filter(Boolean);
    if (R.data.has.seizures) src.seizures = ord(R.data.order.seizures, byId(all('seizure').map(f => f.data)));
    if (R.data.has.meetings) src.meetings = ord(R.data.order.meetings, byId(all('staff').map(f => f.data)));
    if (R.data.has.results) {
      const tabs = new Map(
        Object.entries(files)
          .filter(([, f]) => f.kind === 'values')
          .map(([p, f]) => [p.replace(/\.tsv$/, '.json'), f.data.values])
      );
      src.results = ord(
        R.data.order.results,
        byId(
          Object.entries(files)
            .filter(([, f]) => f.kind === 'quant')
            .map(([p, f]) => {
              if (!(f.data.outputs && f.data.outputs.values === TSV_MARK)) return f.data;
              if (!tabs.has(p))
                throw new Error('rangement : table des valeurs absente — ' + p.replace(/\.json$/, '.tsv'));
              const r = clone(f.data);
              r.outputs.values = tabs.get(p);
              return r;
            })
        )
      );
    }
    if (R.data.has.explorations) {
      const parts = new Map();
      for (const [path, f] of Object.entries(files)) {
        const m = /\/(ses-[A-Za-z0-9]+)\//.exec(path);
        if (!m) continue;
        if (!parts.has(m[1])) parts.set(m[1], []);
        parts.get(m[1]).push(f);
      }
      const exs = [];
      for (const P of parts.values()) {
        const E = P.find(f => f.kind === 'exploration');
        if (!E) continue;
        const pool = Object.assign({}, E.data.record);
        for (const f of P) {
          if (f.kind === 'sets') pool.quant = f.data.quant;
          else if (f.kind === 'sources') pool.esi = f.data.esi;
          else
            for (const [keys, suf] of EXP)
              if (f.kind === suf) for (const k of keys) if (k in f.data) pool[k] = f.data[k];
        }
        const ex = {};
        for (const k of E.data.fields) if (k in pool) ex[k] = pool[k];
        exs.push(ex);
      }
      src.explorations = ord(R.data.order.explorations, byId(exs));
    }
    const d = {};
    for (const k of R.data.fields) if (k in src) d[k] = src[k];
    return clone(d);
  }
  /** texte d'un fichier de la découpe : JSON, sauf la table des valeurs d'un calcul (TSV : `name`, `value`) */
  const text = f =>
    f && f.kind === 'values'
      ? TSV_HEAD +
        '\n' +
        Object.entries(f.data.values)
          .map(([k, v]) => k + '\t' + String(v))
          .join('\n') +
        '\n'
      : JSON.stringify(f, null, 1);
  /** relit un fichier de la découpe d'après son chemin (l'inverse de `text`) */
  function parse(path, txt) {
    if (!/\.tsv$/.test(path)) return JSON.parse(txt);
    const L = String(txt).split('\n');
    if (L[0].replace(/\r$/, '') !== TSV_HEAD) throw new Error('rangement : table illisible — ' + path);
    const values = {};
    for (const line of L.slice(1)) {
      if (!line) continue;
      const i = line.lastIndexOf('\t'),
        v = Number(line.slice(i + 1));
      if (i < 1 || !isFinite(v)) throw new Error('rangement : ligne illisible — ' + path);
      values[line.slice(0, i)] = v;
    }
    return wrap((/(?:^|\/)(sub-[A-Za-z0-9]+)_[^/]*$/.exec(path) || [])[1] || '', 'values', { values });
  }
  /** empreinte courte du contenu d'un fichier (FNV-1a 32 bits de son texte) : pour savoir lesquels ont changé */
  function hash(f) {
    const s = text(f);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  /** chemins dont le contenu diffère entre deux découpes (ajoutés, retirés, changés) : ce qu'un enregistrement par fichier réécrirait */
  function changed(a, b) {
    const out = [];
    for (const p of new Set(Object.keys(a).concat(Object.keys(b)))) {
      if (!(p in a)) out.push([p, 'ajouté']);
      else if (!(p in b)) out.push([p, 'retiré']);
      else if (hash(a[p]) !== hash(b[p])) out.push([p, 'changé']);
    }
    return out.sort((x, y) => x[0].localeCompare(y[0]));
  }
  /** chemin le plus long d'une découpe (Windows : 260 caractères, racine de la bibliothèque comprise) */
  const longest = files => Object.keys(files).reduce((a, p) => (p.length > a.length ? p : a), '');
  /** résumé d'une découpe par dossier : [{ root, about, n, bytes }] */
  function describe(files) {
    return FOLDERS.map(([root, about]) => {
      const L = Object.entries(files).filter(([p]) => p.startsWith(root + '/'));
      return { root, about, n: L.length, bytes: L.reduce((s, [, f]) => s + text(f).length, 0) };
    });
  }
  /** vérifie qu'un dossier survit au découpage : { ok, files, bytes, diff } */
  function roundTrip(rec) {
    const { files } = split(rec),
      back = join(files),
      a = JSON.stringify(rec),
      b = JSON.stringify(back);
    return {
      ok: a === b,
      files: Object.keys(files).length,
      longest: longest(files).length,
      bytes: Object.values(files).reduce((s, f) => s + text(f).length, 0),
      whole: a.length,
    };
  }
  // ---------------------------------------------------------------- lot 6f — fusion de deux enregistrements du même sujet
  /* Deux personnes ont ouvert le même sujet, chacune a enregistré. `merge` réunit les deux séries de modifications à partir de
   * l'état commun de départ (fusion à trois : base, ici, ailleurs), fichier par fichier puis, dans un fichier changé des deux côtés,
   * entité par entité et champ par champ. Ce qui n'a changé que d'un côté est pris de ce côté ; ce qui a changé des deux côtés de
   * façon différente est un conflit — rien n'est alors fusionné, et l'appelant garde le comportement d'avant (version mise de côté).
   * Sans DOM, sans disque : la découpe sert d'unité de comparaison, que le sujet soit enregistré en un fichier ou en plusieurs. */
  const isO = v => !!v && typeof v === 'object' && !Array.isArray(v),
    J = v => (v === undefined ? '' : JSON.stringify(v));
  const idList = a =>
    a.every(x => isO(x) && typeof x.id === 'string' && x.id) && new Set(a.map(x => x.id)).size === a.length;
  const atomList = a => a.every(x => typeof x === 'string' || typeof x === 'number') && new Set(a).size === a.length;
  const KIND_FR = {
    record: 'fiche du sujet',
    identity: 'identité',
    exams: 'bilans',
    lesions: 'lésions',
    treatments: 'traitements',
    surgery: 'chirurgie et suivi',
    hypotheses: 'hypothèses et décisions',
    staffnotes: 'commentaires de staff',
    journal: 'journal',
    gallery: 'captures',
    imaging: 'images',
    anatomy: 'anatomie',
    rois: 'régions d’intérêt',
    trash: 'corbeille',
    exploration: 'fiche de l’exploration',
    implantation: 'implantation',
    stimulations: 'stimulations',
    thermocoagulations: 'thermocoagulations',
    interictal: 'intercritique',
    recordings: 'tracés',
    sets: 'jeux d’analyses',
    sources: 'jeux de sources',
    quant: 'calcul',
    values: 'valeurs du calcul',
    seizure: 'crise',
    staff: 'staff',
  };
  /** ce qu'un fichier de la découpe contient, en clair : « stimulations (ses-seeg1) », « crise sz-0003 » */
  function what(path, kind) {
    const ses = /\/(ses-[A-Za-z0-9]+)\//.exec(path || ''),
      sz = /_(sz-\d+)_seizure\.json$/.exec(path || ''),
      st = /_staff-(\d{4})(\d{2})(\d{2})/.exec(path || ''),
      q = /_desc-([a-z0-9]+)_quant\.(?:json|tsv)$/.exec(path || '');
    return (
      (KIND_FR[kind] || kind || 'fichier') +
      (sz ? ' ' + sz[1] : '') +
      (st ? ` du ${st[3]}/${st[2]}/${st[1]}` : '') +
      (q ? ' ' + q[1] : '') +
      (ses ? ` (${ses[1]})` : '')
    );
  }
  const itemName = x => (isO(x) ? x.code || x.name || x.title || x.label || '' : '');
  function merge3(b, m, t, C) {
    const jb = J(b),
      jm = J(m),
      jt = J(t);
    if (jm === jt) return m;
    if (jm === jb) {
      C.fromTheirs++;
      return t;
    }
    if (jt === jb) return m;
    const key = C.keys.join('.'),
      last = C.keys[C.keys.length - 1];
    // champs que chaque enregistrement réécrit : celui d'ici (la révision est refaite par l'appelant)
    if (
      C.kind === 'record' &&
      (key === 'data.record.revision' || key === 'data.record.updated' || key === 'data.record.writer')
    )
      return m;
    // compteurs des codes lisibles : le plus avancé des deux
    if (C.keys[C.keys.length - 2] === 'counters' && typeof m === 'number' && typeof t === 'number')
      return Math.max(m, t);
    if (last === 'updated' && typeof m === 'string' && typeof t === 'string') return m > t ? m : t;
    if (C.kind === 'journal' && key === 'data.journal' && Array.isArray(m) && Array.isArray(t))
      return logMerge(Array.isArray(b) ? b : [], m, t);
    if (isO(m) && isO(t) && (b == null || isO(b))) {
      C.fine++;
      const B = isO(b) ? b : {},
        out = {};
      for (const k of Object.keys(m).concat(Object.keys(t).filter(k => !(k in m)))) {
        C.keys.push(k);
        const v = merge3(B[k], m[k], t[k], C);
        C.keys.pop();
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (Array.isArray(m) && Array.isArray(t) && (b == null || Array.isArray(b))) {
      const B = b || [],
        all = [B, m, t],
        kind = all.every(idList) ? 'id' : all.every(atomList) ? 'atom' : null;
      if (kind) {
        C.fine++;
        return listMerge(B, m, t, kind === 'id' ? x => x.id : x => x, C);
      }
    }
    C.conflicts.push({ path: C.path, kind: C.kind, at: key, item: C.items.filter(Boolean).slice(-1)[0] || '' });
    return m;
  }
  /** liste d'entités (par identifiant) ou de valeurs uniques : ajouts et retraits des deux côtés ; l'ordre d'ici, les ajouts d'ailleurs
   *  après leur voisin d'ailleurs. Retiré d'un côté et modifié de l'autre : conflit. */
  function listMerge(b, m, t, kf, C) {
    const B = new Map(b.map(x => [kf(x), x])),
      M = new Map(m.map(x => [kf(x), x])),
      T = new Map(t.map(x => [kf(x), x])),
      out = [],
      bad = (x, why) =>
        C.conflicts.push({ path: C.path, kind: C.kind, at: C.keys.join('.'), item: itemName(x) || String(kf(x)), why });
    for (const x of m) {
      const k = kf(x);
      if (T.has(k)) {
        C.items.push(itemName(x));
        C.keys.push(String(k));
        out.push(merge3(B.get(k), x, T.get(k), C));
        C.keys.pop();
        C.items.pop();
      } else if (!B.has(k)) out.push(x);
      else if (J(x) !== J(B.get(k))) {
        bad(x, 'modifié ici, retiré ailleurs');
        out.push(x);
      }
    }
    t.forEach((x, i) => {
      const k = kf(x);
      if (M.has(k)) return;
      if (B.has(k)) {
        if (J(x) !== J(B.get(k))) bad(x, 'retiré ici, modifié ailleurs');
        return;
      }
      let at = -1;
      for (let j = i - 1; j >= 0 && at < 0; j--) {
        const pk = kf(t[j]);
        at = out.findIndex(y => kf(y) === pk);
      }
      C.fromTheirs++;
      if (at < 0 && i === 0) out.unshift(x);
      else if (at < 0) out.push(x);
      else out.splice(at + 1, 0, x);
    });
    return out;
  }
  /** journal : les lignes d'ailleurs, puis celles d'ici qui n'y sont pas, par heure (2000 lignes au plus, comme S.log) */
  function logMerge(b, m, t) {
    const seen = new Set(t.map(J)),
      base = new Set(b.map(J)),
      out = t.concat(m.filter(x => !seen.has(J(x)) && !base.has(J(x))));
    out.sort((x, y) => String((x && x.t) || '').localeCompare(String((y && y.t) || '')));
    return out.length > 2000 ? out.slice(out.length - 2000) : out;
  }
  /** fusion à trois de deux découpes : → { ok, files, conflicts: [{ path, kind, at, item, why, what }], theirs: [chemins repris d'ailleurs], both: [chemins fusionnés entité par entité] } */
  function merge(base, mine, theirs) {
    const files = {},
      conflicts = [],
      took = [],
      both = [];
    for (const p of new Set(Object.keys(mine).concat(Object.keys(theirs), Object.keys(base)))) {
      const kind = (mine[p] || theirs[p] || base[p]).kind,
        C = { path: p, kind, keys: [], items: [], conflicts: [], fromTheirs: 0, fine: 0 };
      const v = merge3(base[p], mine[p], theirs[p], C);
      if (v !== undefined) files[p] = v;
      for (const c of C.conflicts) {
        c.what = what(p, kind) + (c.item ? ' : ' + c.item : '');
        conflicts.push(c);
      }
      if (C.fine) both.push(p);
      else if (C.fromTheirs) took.push(p);
    }
    return { ok: !conflicts.length, files, conflicts, theirs: took, both };
  }
  /** fusion de trois dossiers entiers (tels qu'ils s'enregistrent) : base = l'état lu avant de modifier, mine = ce qu'on enregistre,
   *  theirs = ce qui est sur le disque. Le dossier fusionné est redécoupé et comparé : s'il ne se relit pas, pas de fusion. */
  /** lot 6 (fin) — deux postes ont créé chacun un objet sous le même code lisible (« sz-0004 ») ou le même numéro de calcul d'un
   *  jeu : ce n'est pas un conflit. L'objet de CE poste est renuméroté à la suite (les liens passent par les identifiants, jamais
   *  par les codes). `mine` est modifié en place ; renvoie [{ kind, id, from, to }]. */
  function renumberMine(base, mine, theirs) {
    const out = [],
      ids = L => new Set((L || []).filter(Boolean).map(x => x.id)),
      all = (r, f) => [].concat(...((r && r.explorations) || []).map(e => (e && e[f]) || []));
    const fix = (kind, pre, listOf) => {
      const b = ids(listOf(base)),
        T = (listOf(theirs) || []).filter(Boolean),
        M = (listOf(mine) || []).filter(Boolean),
        tid = ids(T);
      const taken = new Set(T.filter(x => !b.has(x.id) && x.code).map(x => x.code));
      if (!taken.size) return;
      let mx = 0;
      for (const x of T.concat(M)) {
        const m = /-(\d+)$/.exec(x.code || '');
        if (m) mx = Math.max(mx, +m[1]);
      }
      for (const x of M)
        if (!b.has(x.id) && !tid.has(x.id) && x.code && taken.has(x.code)) {
          const old = x.code;
          x.code = pre + '-' + String(++mx).padStart(4, '0');
          out.push({ kind, id: x.id, from: old, to: x.code });
        }
      if (isO(mine)) {
        mine.counters = isO(mine.counters) ? mine.counters : {};
        if (mx > (+mine.counters[pre] || 0)) mine.counters[pre] = mx;
      }
    };
    fix('seizure', 'sz', r => r && r.seizures);
    fix('stimulation', 'stim', r => all(r, 'stims'));
    fix('thermocoagulation', 'tc', r => all(r, 'thermo'));
    {
      const b = ids(base && base.results),
        T = ((theirs && theirs.results) || []).filter(Boolean),
        M = ((mine && mine.results) || []).filter(Boolean),
        tid = ids(T),
        slot = r => (r.scope && r.scope.slot) || '',
        key = r => slot(r) + '#' + (r.n || 0);
      const taken = new Set(T.filter(r => !b.has(r.id) && slot(r) && r.n).map(key)),
        mx = new Map();
      for (const r of T.concat(M)) if (slot(r)) mx.set(slot(r), Math.max(mx.get(slot(r)) || 0, r.n || 0));
      for (const r of M)
        if (!b.has(r.id) && !tid.has(r.id) && slot(r) && r.n && taken.has(key(r))) {
          const old = r.n;
          r.n = mx.get(slot(r)) + 1;
          mx.set(slot(r), r.n);
          out.push({ kind: 'result', id: r.id, from: old, to: r.n });
        }
    }
    return out;
  }
  function mergeRecords(base, mine, theirs) {
    let renum = [];
    try {
      renum = renumberMine(base, mine, theirs);
    } catch (e) {
      renum = [];
    }
    const R0 = mergeRecords0(base, mine, theirs);
    if (R0) R0.renumbered = renum;
    return R0;
  }
  function mergeRecords0(base, mine, theirs) {
    let R;
    try {
      R = merge(split(base).files, split(mine).files, split(theirs).files);
    } catch (e) {
      return {
        ok: false,
        conflicts: [{ path: '', kind: 'record', at: '', what: 'rangement : ' + e.message }],
        theirs: [],
        both: [],
      };
    }
    if (!R.ok) return R;
    try {
      const rec = join(R.files),
        again = split(rec).files,
        A = Object.keys(again).sort(),
        F = Object.keys(R.files).sort();
      if (J(A) !== J(F) || A.some(p => hash(again[p]) !== hash(R.files[p])))
        throw new Error('le dossier fusionné ne se relit pas à l’identique');
      R.record = rec;
    } catch (e) {
      R.ok = false;
      R.conflicts.push({ path: '', kind: 'record', at: '', what: 'fusion : ' + e.message });
    }
    return R;
  }
  /** parties touchées par une fusion, en clair et sans répétition : ['stimulations (ses-seeg1)', 'crise sz-0003'] */
  const mergedParts = (R, files) =>
    Array.from(
      new Set(
        (R.theirs || [])
          .concat(R.both || [])
          .filter(p => !/_(journal|record)\.json$/.test(p))
          .map(p => what(p, ((files || R.files || {})[p] || {}).kind || (/_([a-z]+)\.json$/.exec(p) || [])[1]))
      )
    ).sort();
  SV.Layout = {
    VERSION,
    FOLDERS,
    split,
    join,
    hash,
    changed,
    describe,
    roundTrip,
    sessions,
    text,
    parse,
    longest,
    merge,
    mergeRecords,
    mergedParts,
    what,
    renumberMine,
  };
})(typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {}));
