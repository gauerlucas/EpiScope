/* EpiScope — store/development.js : développement psychomoteur du dossier — évaluations datées par domaine, évolution calculée, étapes.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, fmtPartial, today, uid } = S;

  // ---------------------------------------------------------------- développement : une seule représentation (retour du 15 déc. au soir)
  // Demande de l'auteur : « tout revoir de zéro » — ergonomique, précis, facile à remplir après coup (un enfant suivi en
  // 8 consultations), l'évolution (progresse, ralentit, stagne, régresse…) jugée automatiquement d'après ce qui est saisi
  // aux différents temps, corrigeable. Une évaluation datée (`C.devTrack[]` : consultation, bilan, échelle) porte, par grand
  // domaine, un âge de développement (mois) ou un niveau (à l'âge, retard léger / modéré / sévère / profond) ; l'évolution
  // se calcule d'une évaluation à la suivante (devAssess) ; `trend` d'une case = correction de l'utilisateur, prioritaire.
  // Les étapes du développement (C.milestones) restent un détail facultatif, tracé sur la même courbe (SV.Growth.devPoints).
  //   évaluation = { id, date (aaaa | aaaa-mm | aaaa-mm-jj), source ('' | consult | bilan | scale), note, dom: { k: case } }
  //   case = { age (mois) | null, level ('' | norm | mild | moderate | severe | profound), trend ('' | correction) }
  const DEV_DOMS = Object.keys(V.devDomains);
  /** quotient de développement indicatif d'un niveau (milieu de la classe : ≥ 85, 70–84, 50–69, 35–49, < 35) */
  const DEV_DQ = { norm: 1, mild: 0.77, moderate: 0.6, severe: 0.42, profound: 0.25 },
    LEVEL_RANK = { norm: 0, mild: 1, moderate: 2, severe: 3, profound: 4 };
  function cleanDevCell(c) {
    if (!c || typeof c !== 'object') return null;
    const age = c.age !== '' && c.age != null && isFinite(+c.age) && +c.age >= 0 ? Math.round(+c.age * 10) / 10 : null,
      level = c.level in DEV_DQ ? c.level : c.norm ? 'norm' : '', // `norm` : constat « à l'âge » d'avant (15 déc.)
      trend = c.trend in V.devTrend ? c.trend : '';
    if (age == null && !level && !trend) return null;
    return { age, level, trend };
  }
  /** saisie rapide d'une case (texte) : « 18 » ou « 18 m » (mois), « 2 a » / « 2 a 6 m » (ans), « n » ou « = » (à l'âge),
   *  « l » léger, « m » modéré, « s » sévère, « p » profond ; vide ou « - » = rien → { age, level } | null ; undefined si illisible */
  function devParseCell(t) {
    const s = String(t == null ? '' : t)
      .trim()
      .toLowerCase()
      .replace(/’/g, "'")
      .replace(/\s+/g, ' ');
    if (!s || s === '-' || s === '—') return null;
    const n = x => +String(x).replace(',', '.');
    let m = /^(\d+(?:[.,]\d+)?) ?(?:m|mo|mois)?$/.exec(s);
    if (m) return { age: n(m[1]), level: '' };
    m = /^(\d+(?:[.,]\d+)?) ?(?:a|an|ans)(?: ?(\d+(?:[.,]\d+)?) ?(?:m|mo|mois)?)?$/.exec(s);
    if (m) return { age: Math.round((12 * n(m[1]) + (m[2] ? n(m[2]) : 0)) * 10) / 10, level: '' };
    const L = {
      n: 'norm',
      '=': 'norm',
      ok: 'norm',
      norm: 'norm',
      normal: 'norm',
      "à l'âge": 'norm',
      "a l'age": 'norm',
      l: 'mild',
      léger: 'mild',
      leger: 'mild',
      m: 'moderate',
      modéré: 'moderate',
      modere: 'moderate',
      s: 'severe',
      sévère: 'severe',
      severe: 'severe',
      p: 'profound',
      profond: 'profound',
    };
    return L[s] ? { age: null, level: L[s] } : undefined;
  }
  /** texte d'une case : « 18 m », « 2 a 6 m » (dès 24 mois), « retard léger » ; short : « léger », « à l'âge » */
  function devCellText(c, short) {
    if (!c) return '';
    if (c.age != null) {
      const a = +c.age,
        f = v => String(Math.round(v * 10) / 10).replace('.', ',');
      if (a >= 24) {
        const y = Math.floor(a / 12),
          mo = Math.round((a - 12 * y) * 10) / 10;
        return `${y} a${mo ? ' ' + f(mo) + ' m' : ''}`;
      }
      return f(a) + ' m';
    }
    if (c.level) return short && c.level !== 'norm' ? V.devLevel[c.level].replace('retard ', '') : V.devLevel[c.level];
    return '';
  }
  /** étapes du développement (C.milestones[clé]) : { months (âge d'acquisition) | '', no (non acquise), seen ('aaaa-mm' :
   *  acquise, âge non connu, constatée à cette date) } ; une étape vide disparaît */
  function cleanMilestone(a) {
    if (!a || typeof a !== 'object') return null;
    const months = a.months !== '' && a.months != null && isFinite(+a.months) && +a.months >= 0 ? +a.months : '',
      no = months === '' && !!a.no,
      seen = months === '' && !no && /^\d{4}(-\d{2}){0,2}$/.test(String(a.seen || '')) ? String(a.seen) : '';
    if (months === '' && !no && !seen) return null;
    return seen ? { months, no, seen } : { months, no };
  }
  function normalizeMilestones(C) {
    const M0 = C.milestones && typeof C.milestones === 'object' && !Array.isArray(C.milestones) ? C.milestones : {};
    for (const k of Object.keys(M0)) {
      const a = cleanMilestone(M0[k]);
      if (a) M0[k] = Object.assign(M0[k], a, a.seen ? {} : { seen: undefined });
      else delete M0[k];
      if (M0[k] && M0[k].seen === undefined) delete M0[k].seen;
    }
    C.milestones = M0;
    return M0;
  }
  /** étape constatée acquise sans âge connu (date du constat, aaaa-mm), ou retirée (date vide) */
  function setMilestoneSeen(C, k, date) {
    const M0 = C.milestones || (C.milestones = {}),
      a = cleanMilestone({ months: '', no: false, seen: date || '' });
    if (a) M0[k] = a;
    else if (M0[k] && M0[k].months === '' && !M0[k].no) delete M0[k];
    return M0[k] || null;
  }
  const cleanDate = v => {
    const s = String(v == null ? '' : v).trim();
    return /^\d{4}(-\d{2}){0,2}$/.test(s) ? s : '';
  };
  function cleanEval(x) {
    const dom = {};
    for (const k of DEV_DOMS) {
      const c = cleanDevCell(x.dom && x.dom[k]);
      if (c) dom[k] = c;
    }
    return {
      id: x.id || uid('DV'),
      date: cleanDate(x.date),
      source: x.source in V.devSource ? x.source : '',
      note: x.note ? String(x.note) : '',
      dom,
    };
  }
  /** en place (les évaluations gardent leur objet) ; les « évaluations du développement » en texte daté d'avant la v4
   *  (`C.devEvals`) deviennent des évaluations datées dont le texte est la remarque (une fois : la liste est vidée) */
  function normalizeDevTrack(C) {
    normalizeMilestones(C);
    const L = (Array.isArray(C.devTrack) ? C.devTrack : []).filter(x => x && typeof x === 'object');
    for (const x of L) Object.assign(x, cleanEval(x));
    for (const e of Array.isArray(C.devEvals) ? C.devEvals : [])
      if (e && (String(e.text || '').trim() || e.date))
        L.push(cleanEval({ id: e.id, date: e.date, source: 'bilan', note: String(e.text || '').trim(), dom: {} }));
    C.devEvals = [];
    C.devTrack = L;
    normalizeDevMarks(C);
    return C.devTrack;
  }
  /** nouvelle évaluation (date du jour, au mois, sauf date donnée) ; o.dom : cases ou textes de saisie rapide */
  function addDevPoint(C, o) {
    o = o || {};
    const dom = {};
    for (const k of DEV_DOMS) {
      const v = o.dom && o.dom[k],
        c = typeof v === 'string' ? devParseCell(v) : v;
      if (c) dom[k] = c;
    }
    const x = cleanEval({ date: o.date || today().slice(0, 7), source: o.source || '', note: o.note || '', dom });
    (C.devTrack || (C.devTrack = [])).push(x);
    return x;
  }
  /** valeur d'une case : field 'text' (saisie rapide), 'age', 'level', 'trend' (correction), 'norm' (d'avant) ;
   *  une case vide disparaît → la case, ou null ; undefined si le texte est illisible (rien n'est changé) */
  function setDevCell(x, k, field, v) {
    if (!DEV_DOMS.includes(k)) return null;
    const c = Object.assign({ age: null, level: '', trend: '' }, x.dom[k] || {});
    if (field === 'text') {
      const p = devParseCell(v);
      if (p === undefined) return undefined;
      c.age = p ? p.age : null;
      c.level = p ? p.level : '';
    } else if (field === 'norm') c.level = v ? 'norm' : c.level === 'norm' ? '' : c.level;
    else c[field] = v;
    if (field === 'age' && v != null && v !== '') c.level = '';
    if (field === 'level' && v) c.age = null;
    delete c.norm;
    const n = cleanDevCell(c);
    if (n) x.dom[k] = n;
    else delete x.dom[k];
    return n;
  }
  /** mois entre deux dates partielles (aaaa → 1er juillet, aaaa-mm → le 15) ; null si l'une manque */
  const padDate = t => (/^\d{4}$/.test(t) ? t + '-07-01' : /^\d{4}-\d{2}$/.test(t) ? t + '-15' : t);
  function monthsBetween(a, b) {
    const ta = Date.parse(padDate(String(a || ''))),
      tb = Date.parse(padDate(String(b || '')));
    return isFinite(ta) && isFinite(tb) ? (tb - ta) / (30.4375 * 864e5) : null;
  }
  /** évolution entre deux points d'un domaine (p = précédent, q = suivant) :
   *  avec deux âges de développement (dits, ou tirés d'un niveau et de l'âge réel) et l'écart de dates :
   *  régresse = perte de plus de max(1 mois, 10 %) ; stagne = moins d'un quart de mois gagné par mois ; ralentit = quotient
   *  de développement qui baisse de plus de 15 points, ou vitesse sous 70 % de celle attendue (le QD d'avant : un retard
   *  stable progresse à la vitesse de son QD) — sans âge réel, sous un demi-mois par mois ; rattrape = QD qui monte de plus
   *  de 15 points ; sinon progresse.
   *  avec deux niveaux sans âge réel : niveau plus mauvais = ralentit, meilleur = rattrape, égal = progresse. */
  function devStep(p, q) {
    const dt = p.x != null && q.x != null ? q.x - p.x : monthsBetween(p.date, q.date);
    // deux niveaux (sans âge dit) : la classe compare mieux que des âges tirés de son milieu
    if (p.level && q.level && p.age == null && q.age == null && (dt == null || dt > 0)) {
      const d = LEVEL_RANK[q.level] - LEVEL_RANK[p.level];
      return d > 0 ? 'slow' : d < 0 ? 'catchup' : 'up';
    }
    if (p.y != null && q.y != null && dt != null && dt > 0) {
      const tol = Math.max(1, 0.1 * p.y);
      if (q.y < p.y - tol) return 'down';
      const v = (q.y - p.y) / dt;
      if (v < 0.25) return 'flat';
      if (p.dq != null && q.dq != null) {
        if (q.dq < p.dq - 0.15 || v < 0.7 * p.dq) return 'slow';
        if (q.dq > p.dq + 0.15) return 'catchup';
      } else if (v < 0.5) return 'slow';
      return 'up';
    }
    if (p.level && q.level && (dt == null || dt > 0)) {
      const d = LEVEL_RANK[q.level] - LEVEL_RANK[p.level];
      return d > 0 ? 'slow' : d < 0 ? 'catchup' : 'up';
    }
    return '';
  }
  /** évolution par domaine, dans l'ordre des dates. ageAt(date) → âge réel en mois (facultatif : sans lui, pas de quotient
   *  ni d'âge tiré d'un niveau). → { dom: [{ id, date, source, note, x (âge réel), y (âge de développement), est (y tiré
   *  d'un niveau), dq, age, level, calc (évolution calculée depuis le point précédent), trend (corrigée, sinon calculée),
   *  manual, auto }] } ; une case sans âge ni niveau (évolution seule, d'avant) garde son évolution dite */
  function devAssess(C, ageAt) {
    const L = ((C && C.devTrack) || []).filter(x => x && x.dom),
      out = {};
    // retour du 16 déc. : les étapes du développement entrent dans l'évolution, à l'âge où elles ont été acquises (une étape
    // tardive — marche seule à 18 mois, repère 12 mois — donne un âge de développement de 12 mois À 18 mois) ; il faut l'âge
    // réel des évaluations pour les ranger avec elles (sans date de naissance : évaluations seules, comme avant)
    const MS = ageAt && SV.Growth && SV.Growth.msEvoPoints ? SV.Growth.msEvoPoints(C, ageAt) : {};
    for (const k of DEV_DOMS) {
      const rows = [];
      for (const x of L) {
        const c = x.dom[k];
        if (!c) continue;
        const ax = ageAt && x.date ? ageAt(x.date) : null,
          xm = ax != null && ax >= 0 ? ax : null,
          est = c.age == null && !!c.level && xm != null,
          y = c.age != null ? +c.age : est ? Math.round(xm * DEV_DQ[c.level] * 10) / 10 : null,
          dq = y != null && xm > 0 ? y / xm : c.level ? DEV_DQ[c.level] : null;
        rows.push({
          id: x.id,
          date: x.date,
          source: x.source || '',
          note: x.note || '',
          x: xm,
          y,
          est,
          dq,
          age: c.age,
          level: c.level || '',
          calc: '',
          _t: c.trend || '',
        });
      }
      for (const m of MS[k] || [])
        rows.push({
          id: 'ms:' + m.key,
          date: '',
          source: 'ms',
          note: '',
          x: m.x,
          y: m.y,
          est: false,
          dq: m.x > 0 ? m.y / m.x : null,
          age: m.y,
          level: '',
          calc: '',
          ms: m.label,
          min: !!m.min,
          _t: '',
        });
      // ordre : âge réel quand il est connu, sinon date (évaluations sans date à la fin)
      const key = p => (p.x != null ? p.x : Infinity);
      rows.sort((a, b) => key(a) - key(b) || String(a.date || '9999').localeCompare(String(b.date || '9999')));
      const pts = [];
      let prev = null;
      for (const p of rows) {
        const t = p._t;
        delete p._t;
        if (prev && (p.y != null || p.level)) p.calc = devStep(prev, p);
        p.trend = t || p.calc;
        p.manual = !!t;
        p.auto = !t && !!p.calc;
        pts.push(p);
        if (p.y != null || p.level) prev = p;
      }
      if (pts.length) out[k] = pts;
    }
    return out;
  }
  /** ancien nom (compte rendu, staff) : même résultat que devAssess */
  const devTrajectory = (C, ageAt) => devAssess(C, ageAt);
  const BAD = { down: 1, flat: 1, slow: 1 };
  /** domaines dont la dernière évolution est une régression, un arrêt ou un ralentissement → [{ k, trend, date, since }] */
  function devConcerns(C, ageAt) {
    const T = devAssess(C, ageAt),
      out = [];
    for (const [k, pts] of Object.entries(T)) {
      const last = pts[pts.length - 1];
      if (BAD[last.trend]) out.push({ k, trend: last.trend, date: last.date, since: devSince(pts) });
    }
    return out;
  }
  /** date du début de la dernière évolution (évaluations successives de même évolution) : la date de l'évaluation d'avant */
  function devSince(pts) {
    let i = pts.length - 1;
    const t = pts[i] && pts[i].trend;
    if (!t) return '';
    while (i > 0 && pts[i - 1].trend === t) i--;
    return i > 0 ? pts[i - 1].date : pts[i].date;
  }
  /** jugement par domaine, pour la grille et le compte rendu : { k: { trend, manual, since, dq0, dq1, last, text } } —
   *  « stagne depuis 03/2024 (QD 92 → 61 %) » ; « à l'âge » ; « retard modéré, progresse » */
  function devSummary(C, ageAt) {
    const T = devAssess(C, ageAt),
      out = {},
      pct = v => Math.round(100 * v);
    for (const [k, pts] of Object.entries(T)) {
      const last = pts[pts.length - 1],
        vals = pts.filter(p => p.y != null || p.level),
        first = vals[0],
        lastV = vals[vals.length - 1] || last,
        since = devSince(pts),
        dq0 = first && first.dq != null ? first.dq : null,
        dq1 = lastV && lastV.dq != null ? lastV.dq : null;
      const state =
        lastV && lastV.level && lastV.age == null
          ? V.devLevel[lastV.level]
          : dq1 != null && lastV.x != null
            ? dq1 >= 0.85
              ? 'à l’âge'
              : `QD ${pct(dq1)} %`
            : lastV && lastV.age != null
              ? devCellText(lastV)
              : '';
      const tr = last.trend ? V.devTrend[last.trend] : '';
      const text = [
        state,
        tr
          ? tr +
            (since && BAD[last.trend] ? ' depuis ' + (fmtPartial(since) || since) : '') +
            (dq0 != null && dq1 != null && vals.length > 1 && Math.abs(dq1 - dq0) >= 0.05 && lastV.x != null
              ? ` (QD ${pct(dq0)} → ${pct(dq1)} %)`
              : '')
          : '',
      ]
        .filter(Boolean)
        .join(', ');
      out[k] = { trend: last.trend || '', manual: !!last.manual, since, dq0, dq1, last: lastV, text };
    }
    return out;
  }
  /** texte : « langage : 15 m (06/2021) → 9 m (06/2022), régresse → 20 m (06/2023), progresse ; … » */
  function devTrackText(C, fmt, ageAt) {
    const T = devAssess(C, ageAt),
      f = fmt || (x => x);
    return Object.entries(T)
      .filter(([, pts]) => pts.some(p => !p.ms))
      .map(
        ([k, pts]) =>
          `${V.devDomains[k]} : ${pts
            .filter(p => !p.ms)
            .map(
              p =>
                [
                  devCellText({ age: p.age, level: p.level }) + (p.date ? ` (${f(p.date)})` : ''),
                  p.trend ? V.devTrend[p.trend] : '',
                ]
                  .filter(Boolean)
                  .join(', ')
                  .replace(/^, /, '') || ''
            )
            .filter(Boolean)
            .join(' → ')}`
      )
      .join(' ; ');
  }

  // ---------------------------------------------------------------- repères posés sur les courbes (retour du 16 déc.)
  // « Premières crises » à 3 ans, « Corticothérapie » de 5 à 8 ans, « Arrêt TPM » en 11/2025 : un temps (trait vertical) ou
  // une période (barre), avec un commentaire libre ; chaque borne est une date partielle ou un âge en mois.
  //   repère = { id, label, from ('' | aaaa | aaaa-mm | aaaa-mm-jj), fromAge (mois | null), to, toAge }
  const cleanAge = v => (v !== '' && v != null && isFinite(+v) && +v >= 0 ? Math.round(+v * 10) / 10 : null);
  function cleanMark(m) {
    const from = cleanDate(m.from),
      fromAge = from ? null : cleanAge(m.fromAge),
      to = cleanDate(m.to),
      toAge = to ? null : cleanAge(m.toAge);
    return { id: m.id || uid('DM'), label: m.label ? String(m.label) : '', from, fromAge, to, toAge };
  }
  function normalizeDevMarks(C) {
    const L = (Array.isArray(C.devMarks) ? C.devMarks : []).filter(m => m && typeof m === 'object');
    for (const m of L) Object.assign(m, cleanMark(m));
    C.devMarks = L.filter(m => m.from || m.fromAge != null);
    return C.devMarks;
  }
  /** une borne : « 3 a », « 3 ans », « 2 a 6 m », « 18 m », « 18 mois » (âge) ; « 11/2025 », « 2025 », « 05/11/2025 » (date)
   *  → { date } | { age } ; undefined si illisible (un nombre seul, hors année, est ambigu : refusé) */
  function parseBound(t) {
    const s = String(t || '')
      .trim()
      .toLowerCase()
      .replace(/^(?:à l['’]âge de|a l'age de|à|a|en|vers|depuis|de|du|dès)\s+/, '')
      .trim();
    if (!s) return undefined;
    const n = x => +String(x).replace(',', '.');
    let m = /^(\d+(?:[.,]\d+)?) ?(?:a|an|ans)(?: ?(\d+(?:[.,]\d+)?) ?(?:m|mo|mois)?)?$/.exec(s);
    if (m) return { age: Math.round((12 * n(m[1]) + (m[2] ? n(m[2]) : 0)) * 10) / 10 };
    m = /^(\d+(?:[.,]\d+)?) ?(?:m|mo|mois)$/.exec(s);
    if (m) return { age: n(m[1]) };
    const w = S.whenParse ? S.whenParse(s) : null,
      v = w && w.value ? String(w.value).slice(0, 10) : '';
    return /^\d{4}(-\d{2}){0,2}$/.test(v) ? { date: v } : undefined;
  }
  /** texte « quand » d'un repère : « 3 a », « 5 a – 8 a », « 11/2025 », « 11/2025 – 03/2026 », « 5 à 8 ans » →
   *  { from, fromAge, to, toAge } ; undefined si illisible. Une période d'âges peut porter l'unité à la fin (« 5-8 ans »). */
  function parseDevWhen(t) {
    let s = String(t || '').trim();
    if (!s) return undefined;
    const u = /^(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(?:-|–|—|à|→)\s*(\d+(?:[.,]\d+)?)\s*(a|an|ans|m|mois)$/i.exec(s);
    if (u) s = `${u[1]} ${u[3]} – ${u[2]} ${u[3]}`;
    const parts = s
      .replace(/^de\s+/i, '')
      .split(/\s*(?:–|—|→|\s-\s|\sà\s|\sau\s|\sjusqu['’]à\s)\s*/i)
      .filter(Boolean);
    if (parts.length > 2) return undefined;
    const a = parseBound(parts[0]),
      b = parts[1] != null ? parseBound(parts[1]) : null;
    if (!a || b === undefined) return undefined;
    return {
      from: a.date || '',
      fromAge: a.age != null ? a.age : null,
      to: b ? b.date || '' : '',
      toAge: b && b.age != null ? b.age : null,
    };
  }
  /** âge en texte court : « 18 mois », « 3 ans », « 2 ans 6 mois » */
  function ageText(mo) {
    const a = Math.round(+mo * 10) / 10,
      f = v => String(Math.round(v * 10) / 10).replace('.', ',');
    if (a < 24) return f(a) + ' mois';
    const y = Math.floor(a / 12),
      r = Math.round(a - 12 * y);
    return `${y} ans${r ? ' ' + r + ' mois' : ''}`;
  }
  const boundText = (date, age) => (date ? fmtPartial(date) || date : age != null ? ageText(age) : '');
  /** « à 3 ans », « en 11/2025 », « de 5 ans à 8 ans » ; short : texte à remettre dans le champ */
  function devMarkWhen(m, short) {
    const a = boundText(m.from, m.fromAge),
      b = boundText(m.to, m.toAge);
    if (short) return b ? `${a} – ${b}` : a;
    if (b) return `de ${a} à ${b}`;
    return (m.from ? 'en ' : 'à ') + a;
  }
  /** étendue d'un repère sur l'axe des âges (mois) : { x0, x1 (= x0 pour un temps), period } ; null si une date ne peut pas
   *  être située (date de naissance inconnue) */
  function devMarkSpan(m, ageAt) {
    const at = (date, age) => (date ? (ageAt ? ageAt(date) : null) : age);
    const x0 = at(m.from, m.fromAge);
    if (x0 == null) return null;
    const period = !!(m.to || m.toAge != null);
    let x1 = period ? at(m.to, m.toAge) : x0;
    if (x1 == null) x1 = x0;
    return { x0: Math.min(x0, x1), x1: Math.max(x0, x1), period };
  }
  function addDevMark(C, o) {
    const m = cleanMark(Object.assign({}, o || {}));
    (C.devMarks || (C.devMarks = [])).push(m);
    return m;
  }
  /** repère modifié : o.label, o.when (texte, parseDevWhen) → le repère ; undefined si « quand » est illisible */
  function setDevMark(m, o) {
    if (o.when != null) {
      const w = parseDevWhen(o.when);
      if (!w) return undefined;
      Object.assign(m, w);
    }
    if (o.label != null) m.label = String(o.label).trim();
    return m;
  }
  /** date partielle décalée de n mois entiers (une année seule bouge d'années entières) */
  function shiftDate(t, n) {
    const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(t || '');
    if (!m) return t;
    if (!m[2]) return String(+m[1] + Math.round(n / 12));
    const k = +m[1] * 12 + (+m[2] - 1) + Math.round(n),
      y = Math.floor(k / 12),
      mo = String((k % 12) + 1).padStart(2, '0');
    return `${y}-${mo}${m[3] ? '-' + m[3] : ''}`;
  }
  /** repère déplacé de dm mois (glissé sur la courbe) : âges au dixième de mois, dates au mois */
  function shiftDevMark(m, dm) {
    const sh = (date, age) =>
      date ? [shiftDate(date, dm), null] : [date, Math.max(0, Math.round((age + dm) * 10) / 10)];
    [m.from, m.fromAge] = sh(m.from, m.fromAge);
    if (m.to || m.toAge != null) [m.to, m.toAge] = sh(m.to, m.toAge);
    return m;
  }

  Object.assign(S, {
    DEV_DQ,
    normalizeDevTrack,
    addDevPoint,
    setDevCell,
    devParseCell,
    devCellText,
    devAssess,
    devTrajectory,
    devConcerns,
    devSummary,
    devTrackText,
    cleanMilestone,
    setMilestoneSeen,
    normalizeDevMarks,
    parseDevWhen,
    devMarkWhen,
    devMarkSpan,
    addDevMark,
    setDevMark,
    shiftDevMark,
    devAgeText: ageText,
  });
  Object.assign(K, {
    devMonthsBetween: monthsBetween,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
