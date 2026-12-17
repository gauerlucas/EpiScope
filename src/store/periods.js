/* EpiScope — store/periods.js : périodes intercritiques d'une exploration, plages d'un tracé, synthèse de l'intercritique, début d'une crise de scalp sur le 10-20.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { INTER_VIG, ONSET_ROLES, log, now, seizuresOfExploration, uid } = S;
  const { roleRank, fwd } = K;
  const clockAbs = fwd('clockAbs'),
    discard = fwd('discard'),
    isoDiff = fwd('isoDiff'),
    normalizeInter = fwd('normalizeInter'),
    sitesToContacts = fwd('sitesToContacts'),
    completeLecturePeriod = fwd('completeLecturePeriod'); // autres parties, liées à l’appel

  /** ligne v4 (lot 3j) — périodes intercritiques d'une exploration (docs/V4.md, « Une période intercritique est un élément ») :
   *  une période = un jour et une vigilance, avec ou sans tracé. Rien n'est rangé de plus : les périodes se lisent des tracés
   *  hors crise (ou longs) et des groupes de plots pointés (`ex.inter.groups` : `recId`, sinon `when` + `vig`).
   *  renvoie [{ key, recId, rec, day, j, vig, vigText, when, groups, sets, captures }], par jour */
  function interPeriods(d, ex) {
    const P = new Map(),
      recs = (ex && ex.recordings) || [],
      dayOf = v => {
        const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || ''));
        return m ? m[1] : '';
      };
    const t0 = ex && dayOf(ex.start) ? Date.parse(dayOf(ex.start)) : null,
      jOf = dd => (t0 != null && dd ? Math.round((Date.parse(dd) - t0) / 864e5) + 1 : null);
    const RV = { wake: 'veille', nrem: 'sommeil lent', rem: 'sommeil paradoxal', mixed: 'veille et sommeil' };
    const get = (key, o) => {
      if (!P.has(key))
        P.set(
          key,
          Object.assign(
            {
              key,
              id: null,
              period: null,
              recId: null,
              rec: null,
              gone: false,
              day: '',
              j: null,
              vig: '',
              vigText: '',
              when: '',
              t0: null,
              t1: null,
              treat: '',
              label: '',
              text: '',
              groups: [],
              sets: [],
              captures: [],
            },
            o
          )
        );
      return P.get(key);
    };
    // périodes enregistrées (ex.periods) : une plage d'un tracé, ou une période lue hors d'EpiScope
    for (const p of (ex && ex.periods) || []) {
      const r = p.recId ? recs.find(x => x.id === p.recId) || null : null,
        dd = periodDay(ex, p);
      get('per:' + p.id, {
        id: p.id,
        period: p,
        recId: r ? r.id : null,
        rec: r,
        gone: !!(p.recId && !r),
        day: dd,
        j: jOf(dd),
        vig: p.vig || '',
        vigText: PERIOD_VIG[p.vig] || '',
        t0: p.t0,
        t1: p.t1,
        treat: p.treat || '',
        label: p.label || '',
        text: p.text || '',
      });
    }
    const ofRec = r => {
      const dd = dayOf(r.clock && r.clock.start);
      return get('rec:' + r.id, {
        recId: r.id,
        rec: r,
        day: dd,
        j: jOf(dd),
        vig: r.vigil || '',
        vigText: RV[r.vigil] || '',
      });
    };
    const isInter = r =>
      !(r.seizureId || Object.keys(r.sz || {}).length) ||
      r.inter === true ||
      (r.inter !== false && (r.duration || 0) >= 1800);
    for (const r of recs) if (isInter(r)) ofRec(r);
    for (const g of (ex && ex.inter && ex.inter.groups) || []) {
      if (g.periodId && P.has('per:' + g.periodId)) {
        P.get('per:' + g.periodId).groups.push(g);
        continue;
      }
      const r = g.recId ? recs.find(x => x.id === g.recId) : null,
        dd = dayOf(g.when);
      (r
        ? ofRec(r)
        : get('free:' + (dd || String(g.when || '').trim()) + '|' + (g.vig || ''), {
            day: dd,
            j: jOf(dd),
            vig: g.vig || '',
            vigText: INTER_VIG[g.vig] || '',
            when: dd ? '' : String(g.when || '').trim(),
          })
      ).groups.push(g);
    }
    for (const q of (ex && ex.quant) || []) {
      if (q.periodId && P.has('per:' + q.periodId)) P.get('per:' + q.periodId).sets.push(q);
      else if (q.ieeg && !q.seizureId && !q.periodId && P.has('rec:' + q.ieeg)) P.get('rec:' + q.ieeg).sets.push(q);
    }
    for (const g of (d && d.gallery) || []) {
      if (!ex || g.explorationId !== ex.id || g.seizureId || ['ictal', 'postictal'].includes(g.kind)) continue;
      const p =
        g.src && g.src.recId && P.has('rec:' + g.src.recId)
          ? P.get('rec:' + g.src.recId)
          : [...P.values()].find(x => x.day && x.day === dayOf(g.date)) || null;
      if (p) p.captures.push(g);
    }
    // le tracé entier d'un tracé qui a ses plages n'est montré que s'il porte quelque chose
    const cut = new Set(((ex && ex.periods) || []).map(p => p.recId).filter(Boolean));
    for (const [k, p] of [...P])
      if (
        k.startsWith('rec:') &&
        cut.has(p.recId) &&
        !p.groups.length &&
        !p.sets.length &&
        !recs.some(r => r.id === p.recId && r.kind === 'inter')
      )
        P.delete(k);
    return [...P.values()].sort(
      (a, b) =>
        (a.day || '9999').localeCompare(b.day || '9999') ||
        (a.recId || '').localeCompare(b.recId || '') ||
        (a.t0 == null ? -1 : a.t0) - (b.t0 == null ? -1 : b.t0) ||
        a.key.localeCompare(b.key)
    );
  }
  /** ligne v4 (lot 3) — un tracé importé après coup reprend les groupes d'une période sans tracé.
   *  interPeriodCandidates → tracés hors crise de l'exploration, ceux du jour de la période d'abord : [{ rec, sameDay }]
   *  interPeriodAttach → pose `recId` sur les groupes de la période (jour et vigilance saisis gardés) ; rend leur nombre */
  function interPeriodCandidates(d, ex, key) {
    const P = interPeriods(d, ex),
      p = P.find(x => x.key === key);
    if (!p || p.rec) return [];
    const seen = new Set();
    return P.filter(x => x.rec && !seen.has(x.rec.id) && seen.add(x.rec.id))
      .map(x => ({ rec: x.rec, sameDay: !!(p.day && x.day === p.day) }))
      .sort((a, b) => b.sameDay - a.sameDay);
  }
  function interPeriodAttach(d, ex, key, recId) {
    const p = interPeriods(d, ex).find(x => x.key === key),
      r = ((ex && ex.recordings) || []).find(x => x.id === recId);
    if (!p || p.rec || !r) return 0;
    if (p.period) p.period.recId = r.id;
    else for (const g of p.groups) g.recId = r.id;
    return p.period ? Math.max(1, p.groups.length) : p.groups.length;
  }
  // ---------------------------------------------------------------- plages intercritiques (auteur, 5 décembre)
  /** L'intercritique est long et change au fil des jours : une exploration en porte plusieurs lectures, puis une synthèse.
   *  Une période (`ex.periods`) = un jour, une vigilance, un état du traitement et — quand elle se lit sur un tracé importé —
   *  ce tracé et sa plage [t0, t1] (secondes du tracé ; null = tout le tracé). Un même tracé long porte plusieurs plages
   *  (3 h avant la crise, 20 min avant, 1 h après, au sommeil, après sevrage…) à côté de ses crises ; chacune a son rangement
   *  dans le tracé (`rec.per[<période>]` : résultats et jeux propres, comme `rec.sz[<crise>]` — recSetPeriod).
   *  Ce qui se lit dans une période : un texte, des groupes de plots pointés (`ex.inter.groups[].periodId`, SEEG) ou des cartes
   *  10-20 (`p.map.spikes` / `p.map.slow`, scalp). Sa place par rapport aux crises ne se saisit pas : elle se calcule des heures.
   *  period = { id, label, recId, t0, t1, day, vig ('' | V | S | VS), treat ('' | full | weaning | weaned), text, map, created } */
  const PERIOD_TREAT = { full: 'traitement complet', weaning: 'en cours de sevrage', weaned: 'après sevrage' };
  const PERIOD_VIG = { V: 'veille', S: 'sommeil', VS: 'veille et sommeil' };
  function completePeriod(p) {
    for (const [k, v] of Object.entries({
      label: '',
      recId: null,
      t0: null,
      t1: null,
      day: '',
      vig: '',
      treat: '',
      text: '',
    }))
      if (p[k] === undefined) p[k] = v;
    for (const k of ['t0', 't1']) {
      const v = p[k];
      p[k] = v == null || v === '' || !isFinite(+v) ? null : Math.max(0, Math.round(+v * 100) / 100);
    }
    if (p.t0 != null && p.t1 != null && p.t1 < p.t0) {
      const a = p.t0;
      p.t0 = p.t1;
      p.t1 = a;
    }
    if (!PERIOD_VIG[p.vig]) p.vig = '';
    if (!PERIOD_TREAT[p.treat]) p.treat = '';
    if (!p.map || typeof p.map !== 'object' || Array.isArray(p.map)) p.map = {};
    for (const k of ['spikes', 'slow'])
      if (!p.map[k] || typeof p.map[k] !== 'object' || Array.isArray(p.map[k])) p.map[k] = {};
    return completeLecturePeriod(p); // dates, « représentative », foyers (lectures.js)
  }
  function addPeriod(d, ex, o) {
    if (!ex) return null;
    if (!Array.isArray(ex.periods)) ex.periods = [];
    const p = completePeriod(Object.assign({ id: uid('K'), created: now() }, o || {}));
    ex.periods.push(p);
    log(
      d,
      'add',
      'exploration',
      ex.id,
      `${ex.label} : période intercritique${p.recId ? ' sur un tracé' : ' sans tracé'}`
    );
    return p;
  }
  const periodOf = (ex, id) => ((ex && ex.periods) || []).find(p => p.id === id) || null;
  const periodsOfRec = (ex, recId) =>
    ((ex && ex.periods) || [])
      .filter(p => p.recId === recId)
      .sort((a, b) => (a.t0 == null ? -1 : a.t0) - (b.t0 == null ? -1 : b.t0));
  const periodRec = (ex, p) =>
    p && p.recId ? ((ex && ex.recordings) || []).find(r => r.id === p.recId) || null : null;
  /** heures réelles d'une plage, d'après l'horloge de son tracé : { start, end } ou null */
  function periodAbs(ex, p) {
    const r = periodRec(ex, p);
    if (!r || !r.clock || !r.clock.start) return null;
    const a = clockAbs(r.clock, p.t0 || 0),
      b = clockAbs(r.clock, p.t1 != null ? p.t1 : r.duration || 0);
    return a && b ? { start: a, end: b } : null;
  }
  /** jour d'une période : celui de sa plage dans le tracé, sinon le jour saisi */
  function periodDay(ex, p) {
    const A = periodAbs(ex, p),
      m = /^(\d{4}-\d{2}-\d{2})/.exec(String((A && A.start) || p.day || ''));
    return m ? m[1] : '';
  }
  /** crise la plus proche d'une plage, d'après les heures : { sz, rel: 'before' (plage avant la crise) | 'after' | 'in', s: écart en s } */
  function periodRelation(d, ex, p) {
    const A = periodAbs(ex, p);
    if (!A || !d) return null;
    let best = null;
    for (const sz of seizuresOfExploration(d, ex.id)) {
      let iso = String(sz.onsetAbs || sz.datetime || '');
      if (!/T\d\d:\d\d/.test(iso)) continue;
      if (/T\d\d:\d\d$/.test(iso)) iso += ':00';
      const bef = isoDiff(A.end, iso),
        aft = isoDiff(iso, A.start);
      if (bef == null || aft == null) continue;
      const c =
        bef >= 0 ? { sz, rel: 'before', s: bef } : aft >= 0 ? { sz, rel: 'after', s: aft } : { sz, rel: 'in', s: 0 };
      if (!best || c.s < best.s) best = c;
    }
    return best;
  }
  const spanText = s =>
    s < 90
      ? Math.max(1, Math.round(s)) + ' s'
      : s < 5400
        ? Math.round(s / 60) + ' min'
        : (Math.round(s / 360) / 10).toLocaleString('fr-FR') + ' h';
  const clockText = t => {
    t = Math.max(0, Math.round(+t || 0));
    const h = Math.floor(t / 3600),
      m = Math.floor((t % 3600) / 60),
      s2 = t % 60,
      z = n => String(n).padStart(2, '0');
    return h ? `${h}:${z(m)}:${z(s2)}` : `${z(m)}:${z(s2)}`;
  };
  /** « 12:00 → 32:00 du tracé » ; « tracé entier » sans bornes */
  const periodRangeText = p =>
    p && (p.t0 != null || p.t1 != null)
      ? `${clockText(p.t0 || 0)} → ${p.t1 != null ? clockText(p.t1) : 'fin'}`
      : 'tracé entier';
  /** nom d'une période : son titre, sinon ce qui la situe (vigilance, traitement, place par rapport à la crise la plus proche) */
  function periodText(d, ex, p) {
    if (!p) return '';
    if (p.label) return p.label;
    const R = periodRelation(d, ex, p);
    const rel = !R
      ? ''
      : R.rel === 'in'
        ? 'autour de ' + R.sz.label
        : `${spanText(R.s)} ${R.rel === 'before' ? 'avant' : 'après'} ${R.sz.label}`;
    return (
      [PERIOD_VIG[p.vig] || '', PERIOD_TREAT[p.treat] || '', rel].filter(Boolean).join(' · ') ||
      (p.recId ? 'plage ' + periodRangeText(p) : 'période sans tracé')
    );
  }
  /** retire une période par la corbeille ; ses groupes pointés, ses jeux et son rangement dans le tracé restent (liés à un
   *  objet de la corbeille, restaurés avec lui ; déliés quand la corbeille est vidée) */
  const removePeriod = (d, ex, p) =>
    discard(d, {
      kind: 'period',
      label: periodText(d, ex, p),
      list: 'explorations',
      id: ex.id,
      field: 'periods',
      item: p,
    });
  /** carte 10-20 d'une période de scalp : + → ++ → +++ → rien (comme les cartes du compte rendu) */
  function periodMapCycle(p, cat, el) {
    completePeriod(p);
    const M = p.map[cat === 'slow' ? 'slow' : 'spikes'],
      v = ((M[el] || 0) + 1) % 4;
    if (v) M[el] = v;
    else delete M[el];
    return v;
  }
  /** cartes 10-20 de synthèse proposées d'après les périodes de scalp (la plus forte par électrode, veille et sommeil à part) —
   *  une proposition, jamais écrite seule : { spikesW, spikesS, slowW, slowS, n } */
  function periodMapsSuggest(ex) {
    const out = { spikesW: {}, spikesS: {}, slowW: {}, slowS: {}, n: 0 },
      mx = (O, M) => {
        for (const [e, v] of Object.entries(M || {})) if (+v > 0) O[e] = Math.max(O[e] || 0, +v);
      };
    for (const p of (ex && ex.periods) || []) {
      const has = ['spikes', 'slow'].some(k => Object.values((p.map && p.map[k]) || {}).some(v => v > 0));
      if (!has) continue;
      out.n++;
      for (const k of ['spikes', 'slow']) {
        if (p.vig !== 'S') mx(out[k + 'W'], p.map[k]);
        if (p.vig === 'S' || p.vig === 'VS') mx(out[k + 'S'], p.map[k]);
      }
    }
    return out;
  }
  /** Synthèse de l'intercritique SEEG (« comme on le fait pour les crises ») : `ex.inter.synth = { text, irritative: { site: 1 },
   *  lesional: { site: 1 } }` — ce que l'exploration retient à la fin. Tant qu'elle est vide, rapports et staff citent tous
   *  les groupes pointés (comme avant). interSynthSuggest → proposition d'après les lectures (jamais appliquée seule) : pour
   *  chaque plot, le nombre de périodes où il est pointé — { irritative: { plot: n }, lesional: { plot: n }, periods } */
  function interSynthSuggest(ex) {
    const I = normalizeInter(ex && ex.inter),
      out = { irritative: {}, lesional: {}, periods: 0 },
      seen = new Set(),
      where = g => g.periodId || g.recId || (g.when || '') + '|' + (g.vig || '');
    const add = (zone, keys, w) => {
      seen.add(w);
      for (const k of sitesToContacts(keys)) {
        const B = (out[zone][k] = out[zone][k] || new Set());
        B.add(w);
      }
    };
    if (Object.keys(I.lesional).length) add('lesional', Object.keys(I.lesional), '');
    for (const g of I.groups)
      if (g.contacts.length) add(g.type === 'rhythm' ? 'lesional' : 'irritative', g.contacts, where(g));
    for (const z of ['irritative', 'lesional']) for (const k of Object.keys(out[z])) out[z][k] = out[z][k].size;
    out.periods = seen.size;
    return out;
  }
  /** plot ajouté / retiré d'une zone de la synthèse ('irritative' | 'lesional') → true s'il y est désormais */
  function toggleInterSynth(ex, zone, key) {
    const I = (ex.inter = normalizeInter(ex.inter)),
      O = I.synth[zone === 'lesional' ? 'lesional' : 'irritative'];
    if (O[key]) {
      delete O[key];
      return false;
    }
    O[key] = 1;
    return true;
  }
  /** reprend dans la synthèse les plots proposés (min : nombre de périodes exigé, 1 par défaut) ; rien n'est retiré de ce qui y est */
  function interSynthTake(ex, min) {
    const I = (ex.inter = normalizeInter(ex.inter)),
      G = interSynthSuggest(ex);
    let n = 0;
    for (const z of ['irritative', 'lesional'])
      for (const [k, c] of Object.entries(G[z]))
        if (c >= (min || 1) && !I.synth[z][k]) {
          I.synth[z][k] = 1;
          n++;
        }
    return n;
  }
  /** Début d'une crise de scalp sur les électrodes du 10-20 (auteur, 5 décembre) : `sz.scalp.onset = { F7: 'onset', T3: 'early' }`,
   *  mêmes rôles que le début SEEG (ONSET_ROLES). scalpOnsetCycle : début → précoce → tardive → rien ; scalpOnsetMap(sz) → carte
   *  { électrode: 3 | 2 | 1 } (forme des cartes 10-20) ; scalpOnsetSuggest(d, ex) → carte « début des crises » proposée d'après
   *  les crises pointées (la plus forte par électrode), jamais écrite seule : { map, n (crises pointées) } */
  function scalpOnsetCycle(sz, el) {
    const Z = (sz.scalp = sz.scalp || { onset: {} });
    Z.onset = Z.onset || {};
    const cur = Z.onset[el],
      nx = cur ? ONSET_ROLES[ONSET_ROLES.indexOf(cur) + 1] : 'onset';
    if (nx) Z.onset[el] = nx;
    else delete Z.onset[el];
    return nx || null;
  }
  const scalpOnsetMap = sz => {
    const out = {};
    for (const [e, r] of Object.entries((sz && sz.scalp && sz.scalp.onset) || {})) {
      const v = roleRank(r);
      if (v) out[e] = v;
    }
    return out;
  };
  /** « début F7, T3 ; précoce T5 » — pour les rapports, le staff et la légende de la carte */
  const SCALP_ROLE = { onset: 'début', early: 'précoce', late: 'tardive' };
  const scalpOnsetText = sz => {
    const O = (sz && sz.scalp && sz.scalp.onset) || {};
    return ONSET_ROLES.map(r => {
      const L = Object.keys(O).filter(e => O[e] === r);
      return L.length ? SCALP_ROLE[r] + ' ' + L.join(', ') : '';
    })
      .filter(Boolean)
      .join(' ; ');
  };
  function scalpOnsetSuggest(d, ex) {
    const map = {};
    let n = 0;
    for (const sz of seizuresOfExploration(d, ex.id)) {
      const m = scalpOnsetMap(sz);
      if (Object.keys(m).length) n++;
      for (const [e, v] of Object.entries(m)) map[e] = Math.max(map[e] || 0, v);
    }
    return { map, n };
  }

  Object.assign(S, {
    interPeriods,
    interPeriodCandidates,
    interPeriodAttach,
    PERIOD_TREAT,
    PERIOD_VIG,
    completePeriod,
    addPeriod,
    periodOf,
    periodsOfRec,
    periodRec,
    periodAbs,
    periodDay,
    periodRelation,
    periodRangeText,
    periodText,
    removePeriod,
    periodMapCycle,
    periodMapsSuggest,
    interSynthSuggest,
    toggleInterSynth,
    interSynthTake,
    scalpOnsetCycle,
    scalpOnsetMap,
    scalpOnsetText,
    scalpOnsetSuggest,
  });
  Object.assign(K, {
    spanText,
    clockText,
    SCALP_ROLE,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
