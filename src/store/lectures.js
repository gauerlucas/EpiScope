/* EpiScope — store/lectures.js : ce qu'on lit dans une exploration, rangé de la même façon pour l'intercritique et les crises.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.
 *
 *   Retours de l'auteur du 15 décembre (second lot) : « les crises doivent être gérées comme les périodes intercritiques ».
 *   Un même schéma pour les deux :
 *     - un ÉLÉMENT LU : une période intercritique (`ex.periods`) ou une crise (`d.seizures`) — daté plus ou moins
 *       précisément, avec ou sans tracé lié, une lecture en texte libre (interprétation visuelle, éventuellement faite sur un
 *       autre poste), des cartes 10-20 en scalp, des captures, des dérivés ;
 *     - un TYPE qui regroupe les éléments pour la synthèse : type de crise (`ex.szTypes`, `sz.typeId`) ou foyer
 *       intercritique (`ex.foci` : foyer de pointes ou foyer lent, `p.foci[<foyer>]` = sa carte 10-20 dans la période) ;
 *     - un drapeau « représentatif » (`p.rep`, `sz.rep`) : la synthèse se fait sur les éléments représentatifs, ou sur tous
 *       quand aucun n'est marqué (S.repOf) ;
 *     - la synthèse par type (S.seizureTypeSynth, S.fociSynth), jamais écrite seule : elle propose les cartes du compte rendu.
 *   Champs :
 *     période  : start / end (« AAAA-MM-JJ » ou « AAAA-MM-JJTHH:MM », une nuit entre deux jours est une période), rep,
 *                foci { <foyer>: { électrode: 1–3 } } ; `day` (d'avant) devient `start` ; `map.spikes` / `map.slow`
 *                (d'avant) deviennent les foyers « Pointes » / « Ondes lentes » de l'exploration ;
 *     crise    : rep, readSemio (sémiologie lue, texte libre), readEeg (EEG critique lu, texte libre), scalp.body / scalp.post
 *                (cartes du corps de crise et du post-critique ; le début reste scalp.onset, rôles début / précoce / tardive) ;
 *     foyer    : { id, kind: 'spikes' | 'slow', label, color, text } ; type de crise : { id, label, color, text }.
 *   SEEG : un groupe de plots pointés sans période (d'avant) reçoit la période de son tracé, ou de son jour. */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { uid, now } = S;
  const { fwd } = K;
  const clockAbs = fwd('clockAbs'),
    discard = fwd('discard'),
    seizuresOfExploration = fwd('seizuresOfExploration'),
    scalpOnsetMap = fwd('scalpOnsetMap'),
    periodAbs = fwd('periodAbs'),
    completePeriod = fwd('completePeriod'); // autres parties, liées à l’appel

  const FOCUS_KIND = { spikes: 'pointes', slow: 'ondes lentes' };
  /** stade de sommeil d'une crise (`sz.stage`, avec `sz.vigilance = 'sleep'`) */
  const SLEEP_STAGE = { N1: 'N1', N2: 'N2', N3: 'N3', REM: 'sommeil paradoxal' };
  /** couleurs des types et des foyers : une par élément, dans l'ordre de création (lisibles sur fond clair, distinctes) */
  const PALETTE = [
    '#e63946',
    '#3a86ff',
    '#2a9d8f',
    '#f4a261',
    '#9b5de5',
    '#e76f51',
    '#118ab2',
    '#8d6e63',
    '#d81b60',
    '#43aa8b',
  ];
  const nextColor = list => {
    const used = new Set((list || []).map(x => x.color));
    return PALETTE.find(c => !used.has(c)) || PALETTE[(list || []).length % PALETTE.length];
  };
  const isMap = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const mapHas = m => isMap(m) && Object.values(m).some(v => +v > 0);
  const DAY = /^\d{4}-\d{2}-\d{2}/;
  const cleanWhen = v => {
    const s = String(v == null ? '' : v).trim();
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(s);
    return m ? m[1] + (m[2] ? 'T' + m[2] : '') : '';
  };

  // ---------------------------------------------------------------- types et foyers
  function completeFocus(f, list) {
    if (f.kind !== 'slow') f.kind = 'spikes';
    if (!f.id) f.id = uid('F');
    if (typeof f.label !== 'string' || !f.label.trim()) f.label = f.kind === 'slow' ? 'Foyer lent' : 'Foyer de pointes';
    if (typeof f.text !== 'string') f.text = '';
    if (!/^#[0-9a-f]{6}$/i.test(f.color || '')) f.color = nextColor((list || []).filter(x => x !== f));
    return f;
  }
  function completeSzType(t, list) {
    if (!t.id) t.id = uid('T');
    if (typeof t.label !== 'string') t.label = String(t.label || '');
    if (typeof t.text !== 'string') t.text = '';
    if (!/^#[0-9a-f]{6}$/i.test(t.color || '')) t.color = nextColor((list || []).filter(x => x !== t));
    return t;
  }
  function addFocus(ex, o) {
    if (!Array.isArray(ex.foci)) ex.foci = [];
    const f = completeFocus(Object.assign({ id: uid('F'), created: now() }, o || {}), ex.foci);
    ex.foci.push(f);
    return f;
  }
  function addSzType(ex, o) {
    if (!Array.isArray(ex.szTypes)) ex.szTypes = [];
    const t = completeSzType(Object.assign({ id: uid('T') }, o || {}), ex.szTypes);
    ex.szTypes.push(t);
    return t;
  }
  const focusOf = (ex, id) => ((ex && ex.foci) || []).find(f => f.id === id) || null;
  const szTypeOf = (ex, id) => ((ex && ex.szTypes) || []).find(t => t.id === id) || null;
  /** retire un foyer par la corbeille : ses cartes restent dans les périodes (restaurées avec lui) */
  const removeFocus = (d, ex, f) =>
    discard(d, { kind: 'focus', label: f.label, list: 'explorations', id: ex.id, field: 'foci', item: f });
  /** retire un type de crise par la corbeille : les crises gardent leur `typeId` (retrouvé à la restauration) */
  const removeSzType = (d, ex, t) =>
    discard(d, { kind: 'szType', label: t.label, list: 'explorations', id: ex.id, field: 'szTypes', item: t });

  // ---------------------------------------------------------------- éléments lus
  function completeLecturePeriod(p) {
    if (p.start === undefined) p.start = '';
    if (p.end === undefined) p.end = '';
    p.start = cleanWhen(p.start);
    p.end = cleanWhen(p.end);
    if (!p.start && DAY.test(String(p.day || ''))) p.start = String(p.day).slice(0, 10);
    p.rep = !!p.rep;
    if (!isMap(p.foci)) p.foci = {};
    for (const k of Object.keys(p.foci)) if (!isMap(p.foci[k])) delete p.foci[k];
    return p;
  }
  function completeLectureSeizure(sz, scalp) {
    sz.rep = !!sz.rep;
    for (const k of ['readSemio', 'readEeg']) if (typeof sz[k] !== 'string') sz[k] = sz[k] == null ? '' : String(sz[k]);
    if (!SLEEP_STAGE[sz.stage] || sz.vigilance !== 'sleep') sz.stage = '';
    if (scalp && isMap(sz.scalp)) for (const k of ['body', 'post']) if (!isMap(sz.scalp[k])) sz.scalp[k] = {};
    return sz;
  }
  /** cartes 10-20 d'avant (période : pointes / ondes lentes sans foyer) → foyers « Pointes » / « Ondes lentes » de
   *  l'exploration ; groupes SEEG sans période → période de leur tracé ou de leur jour. Idempotent ; rend le nombre de
   *  changements. */
  function migrateLectures(ex) {
    let n = 0;
    if (!Array.isArray(ex.foci)) ex.foci = [];
    ex.foci.forEach(f => completeFocus(f, ex.foci));
    if (!Array.isArray(ex.szTypes)) ex.szTypes = [];
    ex.szTypes.forEach(t => completeSzType(t, ex.szTypes));
    const legacy = kind => {
      let f = ex.foci.find(x => x.legacy === kind);
      if (!f) f = addFocus(ex, { kind, label: kind === 'slow' ? 'Ondes lentes' : 'Pointes', legacy: kind });
      return f;
    };
    for (const p of ex.periods || []) {
      completeLecturePeriod(p);
      for (const kind of ['spikes', 'slow']) {
        const M = p.map && p.map[kind];
        if (!mapHas(M)) continue;
        const f = legacy(kind),
          T = (p.foci[f.id] = p.foci[f.id] || {});
        for (const [e, v] of Object.entries(M)) if (+v > 0) T[e] = Math.max(T[e] || 0, +v);
        p.map[kind] = {};
        n++;
      }
    }
    const G = (ex.inter && Array.isArray(ex.inter.groups) && ex.inter.groups) || [];
    for (const g of G) {
      if (g.periodId && (ex.periods || []).some(p => p.id === g.periodId)) continue;
      const rec = g.recId ? (ex.recordings || []).find(r => r.id === g.recId) : null,
        day = cleanWhen(g.when).slice(0, 10),
        vig = ['V', 'S', 'VS'].includes(g.vig) ? g.vig : '';
      let p = (ex.periods || []).find(x =>
        rec ? x.recId === rec.id && x.t0 == null && x.t1 == null : !x.recId && x.start === day && x.vig === vig
      );
      if (!p) {
        if (!Array.isArray(ex.periods)) ex.periods = [];
        p = completeLecturePeriod(
          completePeriod({
            id: uid('K'),
            created: now(),
            recId: rec ? rec.id : null,
            day: rec ? '' : day,
            start: rec ? '' : day,
            vig,
            label: rec || day ? '' : String(g.when || '').trim(),
          })
        );
        ex.periods.push(p);
      }
      g.periodId = p.id;
      n++;
    }
    return n;
  }
  /** appelé par normalize : toutes les explorations, toutes les crises */
  function normalizeLectures(d) {
    let n = 0;
    const scalp = new Set();
    for (const ex of d.explorations || []) {
      n += migrateLectures(ex);
      if (ex.kind !== 'seeg') scalp.add(ex.id);
    }
    for (const sz of d.seizures || []) completeLectureSeizure(sz, scalp.has(sz.explorationId));
    return n;
  }

  // ---------------------------------------------------------------- temps d'une période, tracés qui la couvrent
  /** bornes réelles d'une période : sa plage dans son tracé, sinon ses dates saisies ; { start, end, exact } */
  function periodSpan(ex, p) {
    const A = periodAbs(ex, p);
    if (A) return { start: String(A.start).slice(0, 16), end: String(A.end).slice(0, 16), exact: true };
    return { start: p.start || '', end: p.end || '', exact: false };
  }
  const ms = v => {
    const s = cleanWhen(v);
    if (!s) return null;
    const t = Date.parse((s.length === 10 ? s + 'T00:00' : s) + ':00Z');
    return isNaN(t) ? null : t;
  };
  /** tracés de l'exploration qui recouvrent une période (d'après les heures : jour seul = toute la journée) */
  function periodCoverRecs(ex, p) {
    const sp = periodSpan(ex, p),
      a = ms(sp.start);
    if (a == null) return [];
    let b = ms(sp.end);
    if (b == null) b = a + (String(sp.start).length === 10 ? 864e5 : 36e5);
    else if (String(sp.end).length === 10) b += 864e5;
    return (ex.recordings || []).filter(r => {
      if (!r.clock || !r.clock.start) return false;
      const r0 = ms(clockAbs(r.clock, 0)),
        r1 = ms(clockAbs(r.clock, r.duration || 0));
      return r0 != null && r1 != null && r0 < b && r1 > a;
    });
  }
  /** une période sans tracé devient une plage d'un tracé importé après coup : ses heures saisies donnent la plage (tracé
   *  entier si elles le couvrent ou ne sont pas connues), sa lecture, ses cartes et ses groupes pointés restent ; une seule
   *  ligne ensuite. Rend la période. */
  function periodLinkRec(ex, p, r) {
    if (!p || !r) return p;
    const sp = periodSpan(ex, p),
      c0 = r.clock && r.clock.start ? ms(String(r.clock.start).slice(0, 16)) : null,
      at = v => {
        const s = String(v || '');
        if (s.length < 16 || c0 == null) return null;
        return Math.max(0, Math.min(r.duration || 0, (ms(s) - c0) / 1000));
      };
    p.recId = r.id;
    p.t0 = at(sp.start);
    p.t1 = at(sp.end);
    if (!p.t0 && (p.t1 == null || p.t1 >= (r.duration || 0))) p.t0 = p.t1 = null;
    completePeriod(p);
    for (const g of (ex.inter && ex.inter.groups) || []) if (g.periodId === p.id && !g.recId) g.recId = r.id;
    return p;
  }
  /** texte des dates d'une période : « 12/07 22:00 → 13/07 07:00 », « 12/07 », « jour non précisé » */
  function periodWhenText(ex, p) {
    const sp = periodSpan(ex, p),
      f = v => {
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(String(v || ''));
        return m ? `${m[3]}/${m[2]}${m[4] ? ' ' + m[4] : ''}` : '';
      };
    const a = f(sp.start),
      b = f(sp.end);
    if (!a) return 'jour non précisé';
    if (!b || b === a) return a;
    return a.slice(0, 5) === b.slice(0, 5) && b.length > 5 ? `${a} → ${b.slice(6)}` : `${a} → ${b}`;
  }

  // ---------------------------------------------------------------- cartes 10-20
  /** + → ++ → +++ → rien, dans une carte { électrode: 1–3 } */
  function cycleLevel(M, el) {
    const v = ((M[el] || 0) + 1) % 4;
    if (v) M[el] = v;
    else delete M[el];
    return v;
  }
  function periodFocusCycle(p, focusId, el) {
    completeLecturePeriod(p);
    const M = (p.foci[focusId] = p.foci[focusId] || {});
    const v = cycleLevel(M, el);
    if (!Object.keys(M).length) delete p.foci[focusId];
    return v;
  }
  /** crise de scalp : carte du corps de crise ou du post-critique */
  function seizureMapCycle(sz, part, el) {
    if (!isMap(sz.scalp)) sz.scalp = { onset: {} };
    const k = part === 'post' ? 'post' : 'body';
    if (!isMap(sz.scalp[k])) sz.scalp[k] = {};
    return cycleLevel(sz.scalp[k], el);
  }
  const maxInto = (O, M) => {
    for (const [e, v] of Object.entries(M || {})) if (+v > 0) O[e] = Math.max(O[e] || 0, +v);
    return O;
  };

  /** vigilance d'une crise en clair : « veille », « sommeil N2 », '' */
  function seizureVigText(sz) {
    if (sz.vigilance === 'wake') return 'veille';
    if (sz.vigilance !== 'sleep') return '';
    return sz.stage === 'REM' ? 'sommeil paradoxal' : 'sommeil' + (SLEEP_STAGE[sz.stage] ? ' ' + sz.stage : '');
  }

  // ---------------------------------------------------------------- synthèse par type
  /** éléments retenus pour la synthèse : les représentatifs, sinon tous — { list, flagged } */
  function repOf(list) {
    const L = list || [],
      f = L.filter(x => x && x.rep);
    return f.length ? { list: f, flagged: true } : { list: L, flagged: false };
  }
  /** crises par type : [{ type (null = sans type), all, used, flagged, maps: { onset, body, post }, vig: { « veille » / « sommeil N2 »…: n } }] —
   *  types dans leur ordre, « sans type » en dernier ; un type sans crise n'est pas rendu */
  function seizureTypeSynth(d, ex) {
    const all = seizuresOfExploration(d, ex.id),
      types = (ex.szTypes || []).filter(t => all.some(z => z.typeId === t.id)),
      groups = types
        .map(t => [t, all.filter(z => z.typeId === t.id)])
        .concat([[null, all.filter(z => !types.some(t => t.id === z.typeId))]])
        .filter(g => g[1].length);
    return groups.map(([type, L]) => {
      const R = repOf(L),
        maps = { onset: {}, body: {}, post: {} },
        vig = {};
      for (const z of R.list) {
        maxInto(maps.onset, scalpOnsetMap(z));
        maxInto(maps.body, z.scalp && z.scalp.body);
        maxInto(maps.post, z.scalp && z.scalp.post);
        const k = seizureVigText(z);
        vig[k] = (vig[k] || 0) + 1;
      }
      return { type, all: L, used: R.list, flagged: R.flagged, maps, vig };
    });
  }
  /** foyers intercritiques : [{ focus, all (périodes qui le notent), used, flagged, W (veille), S (sommeil), X (vigilance
   *  non précisée) }] — dans l'ordre des foyers ; un foyer noté dans aucune période est rendu (vide) */
  function fociSynth(d, ex) {
    const P = ex.periods || [];
    return (ex.foci || []).map(f => {
      const L = P.filter(p => mapHas(p.foci && p.foci[f.id])),
        R = repOf(L),
        out = { focus: f, all: L, used: R.list, flagged: R.flagged, W: {}, S: {}, X: {} };
      for (const p of R.list) {
        const M = p.foci[f.id];
        if (p.vig === 'V' || p.vig === 'VS') maxInto(out.W, M);
        if (p.vig === 'S' || p.vig === 'VS') maxInto(out.S, M);
        if (!p.vig) maxInto(out.X, M);
      }
      return out;
    });
  }
  /** cartes 10-20 du compte rendu proposées d'après les foyers des périodes retenues (représentatives, sinon toutes) :
   *  { spikesW, spikesS, slowW, slowS, n (périodes) } — une proposition, jamais écrite seule */
  function fociMapsSuggest(d, ex) {
    const out = { spikesW: {}, spikesS: {}, slowW: {}, slowS: {}, n: 0 },
      seen = new Set();
    for (const F of fociSynth(d, ex)) {
      const k = F.focus.kind === 'slow' ? 'slow' : 'spikes';
      maxInto(out[k + 'W'], F.W);
      maxInto(out[k + 'W'], F.X);
      maxInto(out[k + 'S'], F.S);
      for (const p of F.used) seen.add(p.id);
    }
    out.n = seen.size;
    return out;
  }
  /** carte « Début des crises » proposée d'après les crises retenues (représentatives, sinon toutes) : { map, n } */
  function onsetMapSuggest(d, ex) {
    const map = {},
      R = repOf(seizuresOfExploration(d, ex.id));
    let n = 0;
    for (const z of R.list) {
      const m = scalpOnsetMap(z);
      if (Object.keys(m).length) n++;
      maxInto(map, m);
    }
    return { map, n, flagged: R.flagged };
  }
  /** cartes 10-20 de l'EEG de scalp telles que les lisent le staff, la concordance, les rapports et les textes proposés
   *  (retours du 16 décembre : les cartes du compte rendu d'avant sont des reliquats dès qu'on a les foyers et les types).
   *  Intercritique : les foyers des périodes retenues (S.fociMapsSuggest) s'il y en a, sinon les cartes d'avant
   *  (`ex.eeg.map` spikesW… et spikes / slow) ; début des crises : les crises retenues pointées (S.onsetMapSuggest) s'il y
   *  en a, sinon `ex.eeg.map.ictal`. Rend { spikesW, spikesS, slowW, slowS, ictal, spikes, slow, src: { inter, ictal } }
   *  (src = 'lectures', 'cr' ou '') ; rien n'est écrit, `ex.eeg.map` reste tel quel. */
  function eegMapsOf(d, ex) {
    const M0 = (ex && ex.eeg && ex.eeg.map) || {},
      out = {
        spikesW: {},
        spikesS: {},
        slowW: {},
        slowS: {},
        ictal: {},
        spikes: {},
        slow: {},
        src: { inter: '', ictal: '' },
      };
    const F = ex && (ex.foci || []).length ? fociMapsSuggest(d, ex) : { n: 0 };
    const hasF = F.n && ['spikesW', 'spikesS', 'slowW', 'slowS'].some(k => mapHas(F[k]));
    if (hasF) {
      for (const k of ['spikesW', 'spikesS', 'slowW', 'slowS']) maxInto(out[k], F[k]);
      out.src.inter = 'lectures';
    } else {
      for (const k of ['spikesW', 'spikesS', 'slowW', 'slowS', 'spikes', 'slow']) maxInto(out[k], M0[k]);
      if (['spikesW', 'spikesS', 'slowW', 'slowS', 'spikes', 'slow'].some(k => mapHas(M0[k]))) out.src.inter = 'cr';
    }
    const O = d && ex && ex.id ? onsetMapSuggest(d, ex) : { n: 0 };
    if (O.n) {
      maxInto(out.ictal, O.map);
      out.src.ictal = 'lectures';
    } else if (mapHas(M0.ictal)) {
      maxInto(out.ictal, M0.ictal);
      out.src.ictal = 'cr';
    }
    return out;
  }
  /** jour et heure courts d'une crise : « 07/12 à 17h55 », « 07/12 », '' */
  function szShortWhen(sz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String((sz && sz.datetime) || ''));
    return m ? `${m[3]}/${m[2]}${m[4] ? ` à ${m[4]}h${m[5]}` : ''}` : '';
  }
  /** « Idem crise du 07/12 à 17h55 » (ou « Idem Crise 2 » sans date) */
  const idemText = ref =>
    szShortWhen(ref) ? 'Idem crise du ' + szShortWhen(ref) : 'Idem ' + ((ref && ref.label) || 'crise');
  const IDEM = /^\s*Idem (crise|Crise)\b/;
  /** retours du 16 décembre : une crise qui reçoit un type déjà défini reprend, quand ils sont vides, les cartes 10-20
   *  (début, corps de crise, post-critique) et renvoie, dans ses textes lus vides, à la première crise chronologique du type
   *  (« Idem crise du 07/12 à 17h55 »). Rien n'est remplacé ; rend { ref, n } (n = rubriques remplies). */
  function seizureFillFromType(d, ex, sz) {
    if (!d || !ex || !sz || !sz.typeId) return { ref: null, n: 0 };
    const ref = seizuresOfExploration(d, ex.id).find(z => z !== sz && z.typeId === sz.typeId);
    if (!ref) return { ref: null, n: 0 };
    let n = 0;
    if (ex.kind !== 'seeg' && isMap(ref.scalp)) {
      if (!isMap(sz.scalp)) sz.scalp = { onset: {} };
      for (const k of ['onset', 'body', 'post']) {
        const R = ref.scalp[k];
        if (!isMap(R) || !Object.keys(R).length) continue;
        if (isMap(sz.scalp[k]) && Object.keys(sz.scalp[k]).length) continue;
        sz.scalp[k] = Object.assign({}, R);
        n++;
      }
    }
    for (const k of ['readSemio', 'readEeg'])
      if (!String(sz[k] || '').trim() && String(ref[k] || '').trim()) {
        sz[k] = idemText(ref);
        n++;
      }
    return { ref, n };
  }
  /** lectures retenues dont on peut reprendre le texte (boutons « proposer » de la Synthèse) : périodes représentatives
   *  (sinon toutes) pour `inter` ; crises représentatives de chaque type (sinon toutes) pour `eeg` (EEG critique lu) et
   *  `semio` (sémiologie lue) — [{ kind, id, label, type, text, rep }], dans l'ordre du séjour ; les renvois « Idem crise… »
   *  et les textes vides sont laissés de côté */
  function lectureTexts(d, ex, which) {
    if (!ex) return [];
    if (which === 'inter') {
      const P = (ex.periods || [])
        .slice()
        .sort((a, b) =>
          String(periodSpan(ex, a).start || '9999').localeCompare(String(periodSpan(ex, b).start || '9999'))
        );
      return repOf(P)
        .list.filter(p => String(p.text || '').trim())
        .map(p => ({
          kind: 'period',
          id: p.id,
          label: periodWhenText(ex, p) + ({ V: ' · veille', S: ' · sommeil', VS: ' · veille et sommeil' }[p.vig] || ''),
          type: '',
          text: String(p.text).trim(),
          rep: !!p.rep,
        }));
    }
    const k = which === 'semio' ? 'readSemio' : 'readEeg',
      out = [];
    for (const T of seizureTypeSynth(d, ex))
      for (const z of T.used) {
        const t = String(z[k] || '').trim();
        if (!t || IDEM.test(t)) continue;
        out.push({
          kind: 'seizure',
          id: z.id,
          label: z.label + (szShortWhen(z) ? ' · ' + szShortWhen(z) : ''),
          type: T.type ? T.type.label : '',
          text: t,
          rep: !!z.rep,
        });
      }
    return out;
  }
  /** captures liées à un élément lu : celles qui le nomment (periodId / seizureId) */
  function lectureCaptures(d, o) {
    return ((d && d.gallery) || []).filter(g =>
      o.periodId ? g.periodId === o.periodId : o.seizureId ? g.seizureId === o.seizureId : false
    );
  }

  Object.assign(S, {
    FOCUS_KIND,
    SLEEP_STAGE,
    seizureVigText,
    completeFocus,
    completeSzType,
    addFocus,
    addSzType,
    focusOf,
    szTypeOf,
    removeFocus,
    removeSzType,
    completeLecturePeriod,
    completeLectureSeizure,
    normalizeLectures,
    periodSpan,
    periodCoverRecs,
    periodLinkRec,
    periodWhenText,
    periodFocusCycle,
    seizureMapCycle,
    repOf,
    seizureTypeSynth,
    fociSynth,
    fociMapsSuggest,
    onsetMapSuggest,
    eegMapsOf,
    szShortWhen,
    seizureFillFromType,
    lectureTexts,
    lectureCaptures,
  });
  Object.assign(K, { LECTURE_PALETTE: PALETTE, mapHas });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
