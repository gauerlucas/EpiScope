/* EpiScope — store/dates.js : dates connues ou estimées, gestes datés, stimulations structurées et leurs protocoles.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { ONSET_ROLES, now } = S;
  const { fwd } = K;
  const onsetCycle = fwd('onsetCycle'),
    siteParse = fwd('siteParse'); // autres parties, liées à l’appel

  // ---------------------------------------------------------------- ligne v4 — dates connues ou estimées
  /** Une date clinique a une seule forme : { value, certainty, source }.
   *    value     : '2016' | '2019-03' | '2021-06-03' | '2021-06-03T10:14' | '2021-06-03T10:14:20' — la précision se lit dans la
   *                valeur ; pas de valeur = date inconnue ;
   *    certainty : 'known' | 'estimated' — une date estimée s'affiche avec « ~ », ne déclenche aucune alerte et se compte ;
   *    source    : 'typed' (saisie) | 'file' (lue dans un fichier) | 'marker' (marqueur d'un tracé).
   *  Les champs de date d'avant (sz.datetime, ex.start, p.date…) gardent leur valeur à leur place ; ce qui s'y ajoute est rangé
   *  à côté, dans obj.dates[champ], seulement quand ce n'est pas « connue, saisie » : S.whenOf / S.setWhen. */
  const WHEN_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?)?)?/;
  const WHEN_C = ['known', 'estimated'],
    WHEN_S = ['typed', 'file', 'marker'],
    p2 = n => String(n).padStart(2, '0');
  const whenValid = (y, mo, d, h, mi, sec) =>
    y >= 1850 &&
    y <= 2200 &&
    (mo == null || (mo >= 1 && mo <= 12)) &&
    (d == null || (d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate())) &&
    (h == null || (h >= 0 && h <= 23 && mi >= 0 && mi <= 59)) &&
    (sec == null || (sec >= 0 && sec <= 59));
  /** valeur normalisée ('' si elle n'est pas une date) : secondes gardées si elles sont là, fuseau et millisecondes retirés */
  function whenValue(v) {
    const m = String(v == null ? '' : v)
      .trim()
      .match(WHEN_RE);
    if (!m) return '';
    const n = m.slice(1).map(x => (x == null ? null : +x));
    if (!whenValid(...n)) return '';
    return (
      m[1] +
      (m[2]
        ? '-' + m[2] + (m[3] ? '-' + m[3] + (m[4] ? 'T' + m[4] + ':' + m[5] + (m[6] ? ':' + m[6] : '') : '') : '')
        : '')
    );
  }
  function when(v, o) {
    if (v && typeof v === 'object') {
      o = Object.assign({ certainty: v.certainty, source: v.source }, o);
      v = v.value;
    }
    o = o || {};
    return {
      value: whenValue(v),
      certainty: WHEN_C.includes(o.certainty) ? o.certainty : 'known',
      source: WHEN_S.includes(o.source) ? o.source : 'typed',
    };
  }
  const whenGrain = w => {
    const v = whenValue(w && typeof w === 'object' ? w.value : w);
    return !v
      ? ''
      : v.length === 4
        ? 'year'
        : v.length === 7
          ? 'month'
          : v.length === 10
            ? 'day'
            : v.length === 16
              ? 'minute'
              : 'second';
  };
  /** texte saisi → date, ou null s'il n'est pas compris ('' → date inconnue). Accepte aaaa, mm/aaaa, jj/mm/aaaa, jjmmaaaa, mmaaaa,
   *  jj/mm/aa, la forme ISO, puis une heure hh:mm[:ss], hhmm ou « 10h14 » ; « ~ », « env. », « vers » ou « ? » = estimée */
  function whenParse(text, o) {
    let t = String(text == null ? '' : text).trim();
    o = o || {};
    if (!t) return when('', o);
    let est = false;
    const e1 = t.replace(/^(~|≈|env\.?|environ|vers|circa|ca\.?)\s*/i, '');
    if (e1 !== t) {
      est = true;
      t = e1;
    }
    const e2 = t.replace(/\s*\?+$/, '');
    if (e2 !== t) {
      est = true;
      t = e2;
    }
    let time = '';
    const tm =
      t.match(/(?:^|[\sT,à]+)(\d{1,2})\s*(?:[:hH])\s*(\d{2})(?:\s*[:mM]\s*(\d{2}))?\s*s?$/) ||
      (/[\sT]\d{4}$/.test(t) ? t.match(/[\sT](\d{2})(\d{2})()$/) : null);
    if (tm) {
      time = 'T' + p2(+tm[1]) + ':' + tm[2] + (tm[3] ? ':' + tm[3] : '');
      t = t
        .slice(0, tm.index)
        .trim()
        .replace(/[\s,àT]+$/, '');
    }
    let y, mo, d, m;
    if ((m = t.match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/))) {
      y = +m[1];
      mo = m[2] ? +m[2] : null;
      d = m[3] ? +m[3] : null;
    } else if ((m = t.match(/^(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4}|\d{2})$/))) {
      d = +m[1];
      mo = +m[2];
      y = +m[3];
      if (m[3].length === 2) y += y > new Date().getFullYear() % 100 ? 1900 : 2000;
    } else if ((m = t.match(/^(\d{1,2})[\/.\- ](\d{4})$/))) {
      mo = +m[1];
      y = +m[2];
    } else if ((m = t.match(/^(\d{2})(\d{2})(\d{4})$/))) {
      d = +m[1];
      mo = +m[2];
      y = +m[3];
    } else if ((m = t.match(/^(\d{2})(\d{4})$/))) {
      mo = +m[1];
      y = +m[2];
    } else return null;
    if (time && d == null) return null;
    const v = whenValue(y + (mo != null ? '-' + p2(mo) + (d != null ? '-' + p2(d) + time : '') : ''));
    if (!v) return null;
    return when(v, { certainty: est ? 'estimated' : o.certainty, source: o.source });
  }
  /** texte affiché : « ~03/2019 », « 03/06/2021 10:14 » ; o.time = false : sans l'heure ; o.plain : sans le « ~ » */
  function whenText(w, o) {
    w = when(w);
    o = o || {};
    const m = w.value.match(WHEN_RE);
    if (!m) return '';
    const txt =
      (m[3] ? m[3] + '/' + m[2] + '/' + m[1] : m[2] ? m[2] + '/' + m[1] : m[1]) +
      (m[4] && o.time !== false ? ' ' + m[4] + ':' + m[5] + (m[6] ? ':' + m[6] : '') : '');
    return (w.certainty === 'estimated' && !o.plain ? '~' : '') + txt;
  }
  /** intervalle couvert par la valeur, en millisecondes d'heure murale (calculs en UTC, comme S.clockAbs) : [début, fin[ ; null si inconnue */
  function whenSpan(w) {
    const m = when(w).value.match(WHEN_RE);
    if (!m) return null;
    const y = +m[1],
      mo = m[2] ? +m[2] - 1 : 0,
      d = m[3] ? +m[3] : 1;
    const a = Date.UTC(y, mo, d, m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
    const b = m[6]
      ? a + 1000
      : m[4]
        ? a + 60000
        : m[3]
          ? Date.UTC(y, mo, d + 1)
          : m[2]
            ? Date.UTC(y, mo + 1, 1)
            : Date.UTC(y + 1, 0, 1);
    return [a, b];
  }
  /** ordre chronologique (dates inconnues à la fin) */
  const whenCompare = (a, b) => {
    const x = whenSpan(a),
      y = whenSpan(b);
    return !x && !y ? 0 : !x ? 1 : !y ? -1 : x[0] - y[0] || x[1] - y[1];
  };
  /** la date tombe-t-elle dans [start, end] (jours entiers, end absent : sans fin) ? 'in' | 'out' | 'unknown'.
   *  Une date estimée ou inconnue ne dit jamais 'out' : elle ne déclenche pas d'alerte. */
  function whenInside(w, start, end) {
    w = when(w);
    const s = whenSpan(w),
      a = whenSpan(start),
      b = whenSpan(end);
    if (!s || w.certainty === 'estimated' || (!a && !b)) return 'unknown';
    if (a && when(start).certainty !== 'estimated' && s[1] <= a[0]) return 'out';
    if (b && when(end).certainty !== 'estimated' && s[0] >= b[1]) return 'out';
    return 'in';
  }
  /** décale une date d'un nombre de minutes (valeur à l'heure) ou de jours entiers (valeur au jour) ; les autres précisions ne bougent pas */
  function whenShift(w, minutes) {
    w = when(w);
    const g = whenGrain(w),
      s = whenSpan(w);
    if (!s || !minutes || g === 'year' || g === 'month') return w;
    const t = new Date(s[0] + (g === 'day' ? Math.round(minutes / 1440) * 864e5 : Math.round(minutes * 60000))),
      day = t.getUTCFullYear() + '-' + p2(t.getUTCMonth() + 1) + '-' + p2(t.getUTCDate());
    return when(
      g === 'day'
        ? day
        : day +
            'T' +
            p2(t.getUTCHours()) +
            ':' +
            p2(t.getUTCMinutes()) +
            (g === 'second' ? ':' + p2(t.getUTCSeconds()) : ''),
      w
    );
  }
  /** change le jour en gardant l'heure si elle est là */
  function whenSetDay(w, day) {
    w = when(w);
    const d = whenValue(day).slice(0, 10);
    if (d.length !== 10) return w;
    return when(d + (w.value.length > 10 ? w.value.slice(10) : ''), w);
  }
  /** date d'un champ d'un objet du dossier (valeur à sa place, certitude et source dans obj.dates) */
  function whenOf(obj, field) {
    const v = obj && obj[field];
    if (v && typeof v === 'object') return when(v);
    return when(v, obj && obj.dates && obj.dates[field]);
  }
  /** pose une date sur un champ : la valeur à sa place (forme d'avant), le reste dans obj.dates seulement s'il n'est pas « connue, saisie » */
  function setWhen(obj, field, w) {
    w = when(w);
    if (obj[field] && typeof obj[field] === 'object') {
      obj[field] = w;
      return w;
    }
    obj[field] = w.value;
    const extra = {};
    if (w.value && w.certainty !== 'known') extra.certainty = w.certainty;
    if (w.value && w.source !== 'typed') extra.source = w.source;
    if (Object.keys(extra).length) (obj.dates = obj.dates || {})[field] = extra;
    else if (obj.dates) {
      delete obj.dates[field];
      if (!Object.keys(obj.dates).length) delete obj.dates;
    }
    return w;
  }
  const isEstimated = (obj, field) => {
    const w = whenOf(obj, field);
    return !!w.value && w.certainty === 'estimated';
  };
  /** Stimulations et thermocoagulations : performed (quand le geste a été fait : une date de cette forme), entered (quand il a
   *  été saisi : posé une fois par l'application, jamais modifié), eventId (événement d'un tracé, quand il y en a un).
   *  Une ligne qui n'a que son heure de saisie (t) : geste daté de ce jour-là, estimé, à confirmer.
   *  Thermocoagulation : la date du geste reste son champ date (S.whenOf(t, 'date')) ; entered s'y ajoute. */
  const localDay = iso => {
    const t = new Date(iso);
    return isNaN(t) ? '' : t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate());
  };
  function completeGesture(x, day) {
    if (!x || typeof x !== 'object') return x;
    if (!x.entered) x.entered = (typeof x.t === 'string' && whenValue(x.t) ? x.t : '') || now();
    if (!x.performed || typeof x.performed !== 'object') {
      const v = whenValue(day || '').slice(0, 10) || localDay(x.entered);
      x.performed = when(v, { certainty: 'estimated' });
    } else x.performed = when(x.performed);
    if (x.eventId === undefined) x.eventId = null;
    return x;
  }
  /** l'heure d'un marqueur de tracé l'emporte sur l'heure saisie ; la valeur saisie est gardée (performedTyped) */
  function gestureFromMarker(x, iso, eventId) {
    completeGesture(x);
    const v = whenValue(iso);
    if (!v) return x;
    if (x.performed.source !== 'marker') x.performedTyped = x.performed;
    x.performed = when(v, { source: 'marker' });
    x.eventId = eventId || x.eventId || null;
    return x;
  }
  /** Stimulation structurée (ligne v4, U17). Les champs d'avant gardent leur place (clin, clinType, clinText, habitual, ad,
   *  adDur, sz, szHabitual, ccep, eeg, note) ; ce qui s'y ajoute est rangé à côté :
   *    afterDischarge = { pairs: ['B’1-2', 'A’2-3'…], aspect: texte, extent: '' | 'pair' | 'extended' | 'clinical' }
   *        — où la post-décharge est vue : des paires, sur n'importe quelle électrode ;
   *    seizure = { form: '' | 'clinical' (électro-clinique) | 'electrical' (électrique seule), onset: { site: 'onset' | 'early' | 'late' } }
   *        — où commence la crise déclenchée, sous la forme de sz.seeg.onset (se lit par S.onsetView).
   *  Une ligne d'avant ne reçoit rien d'inventé : paires inconnues, pas « la paire stimulée ». */
  const STIM_AD_EXTENT = {
    '': 'non précisée',
    pair: 'limitée à la paire stimulée',
    extended: 'étendue à d’autres plots',
    clinical: 'avec signes cliniques',
  };
  const STIM_SZ_FORM = { '': 'non précisée', clinical: 'électro-clinique', electrical: 'électrique seule' };
  const siteKey = k => {
    const p = siteParse(k);
    return p ? p.key : null;
  };
  /** réponses sans clavier (panneau des stimulations, U17) : listes fermées, libellés affichés */
  const STIM_FUNC = {
    nature: { motp: 'moteur +', motm: 'moteur −', sens: 'sensitif', lang: 'langage', vis: 'visuel', other: 'autre' },
    side: { contra: 'controlatéral', ipsi: 'ipsilatéral', bilat: 'bilatéral' },
    segment: {
      face: 'face',
      tongue: 'langue',
      hand: 'main',
      upper: 'membre sup.',
      lower: 'membre inf.',
      trunk: 'tronc',
    },
  };
  const STIM_AD_DUR = { lt5: '< 5 s', d5: '5 à 10 s', d10: '10 à 30 s', gt30: '> 30 s' };
  const STIM_AD_ASPECT = ['rythmique rapide', 'pointes rythmiques', 'pointes-ondes'];
  const STIM_SUBJ = [
    'sensation épigastrique ascendante',
    'peur',
    'déjà-vu',
    'sensation céphalique',
    'chaleur',
    '« comme mes crises »',
  ];
  const adDurClass = sec =>
    sec == null || sec === '' || !isFinite(+sec) || +sec <= 0
      ? ''
      : +sec < 5
        ? 'lt5'
        : +sec < 10
          ? 'd5'
          : +sec <= 30
            ? 'd10'
            : 'gt30';
  /** Protocoles de stimulation par région (« Protocoles… » du panneau) : table du service (réglages de la bibliothèque,
   *  `settings.stimGuides`), semée ici. Un protocole rappelle, il ne bloque jamais. Il est proposé dès que l'un des deux plots
   *  de la paire tombe dans une de ses régions ; si les deux plots sont dans deux régions particulières, la première de la table. families : familles de régions (data/regions.csv) des deux plots de la paire ;
   *  hemi : côté exigé ; mode / mA / step / pulse / dur : réglages de départ ; max : intensité haute habituelle par mode ;
   *  caution : au-delà de max et jusque-là, « avec prudence » ; avoid : mode déconseillé ; chaque ligne porte sa source. */
  // Table relue ligne à ligne contre les textes le 30/11/2026 (Isnard 2018 ; Catenoix, Jonas, Chipaux 2026) : chaque valeur
  // de « line » vient de l'article cité en source ; les écarts internes aux articles y sont nommés. Les pas d'intensité
  // (step) et le choix des familles de l'atlas sont ceux d'EpiScope, pas des articles.
  const STIM_GUIDES = [
    {
      key: 'm1',
      title: 'cortex moteur primaire',
      families: [
        'Precentral-gyrus-head-face',
        'Precentral-gyrus-upper-limb',
        'Central-sulcus-head-face',
        'Central-sulcus-upper-limb',
        'Paracentral-lobule',
        'F3-pars-opercularis',
        'Central-operculum',
      ],
      mode: 'shock',
      mA: 0.5,
      step: 0.2,
      pulse: 1,
      dur: 20,
      max: { shock: 3 },
      caution: { shock: 4 },
      avoid: 'train',
      line: 'Chocs 1 Hz toujours en premier : le plus souvent 0,5 à 1 mA, impulsion 1 ms, 20 à 30 s. Classiquement jusqu’à 3 mA ; sans aucune réponse motrice, jusqu’à 4 mA avec prudence. Train 50 Hz non recommandé chez l’adulte (risque de crise tonico-clonique généralisée, douleur) : seulement si les chocs n’apportent rien, court et de faible intensité. Enfant de moins de 3-4 ans ou qui ne peut coopérer : train 50 Hz au repos, 3 à 5 s, 0,5 à 3 mA, pendant le sommeil s’il ne peut rester immobile. L’opercule central et la pars opercularis de F3 suivent ce protocole (choix de l’équipe).',
      task: 'Patient assis, en posture active : bras et mains tendus ; jambes levées, genoux fléchis ; langue tirée, mouvements alternés ; compter ou réciter une série (dysarthrie, arrêt de la parole).',
      source:
        'Catenoix et al. 2026 (texte : 0,4 à 4 mA ; tableau 2 : 0,4 à 3 mA) · enfant : Chipaux et al. 2026 · plafonds de 3 et 4 mA, pars opercularis de F3 rattachée au cortex moteur primaire : équipe (30/11/2026)',
    },
    {
      key: 's1',
      title: 'cortex sensitif primaire (gyrus postcentral)',
      families: ['Postcentral-gyrus', 'Postcentral-sulcus'],
      mode: 'shock',
      mA: 1,
      step: 0.2,
      pulse: 1,
      dur: 20,
      max: { shock: 3, train: 3 },
      caution: { shock: 4 },
      line: 'Chocs 1 Hz autour de 1 mA (0,4 à 3 mA), impulsion 1 ms, 20 à 30 s. Sans réponse, surtout à distance du sillon central : train 50 Hz de 1 à 3 mA, impulsion 0,5 à 1 ms, 3 à 5 s. Enfant : cartographie sensitive à partir de 4-5 ans de développement. Équipe : chocs jusqu’à 3 mA ; au-delà et jusqu’à 4 mA, avec prudence.',
      task: 'Patient assis, bras et mains tendus, compte ou récite une série ; faire décrire toute sensation (nature, côté, segment) ; des réponses motrices sont possibles.',
      source:
        'Catenoix et al. 2026 (texte : chocs jusqu’à 3 mA ; tableau 2 : jusqu’à 4 mA) · enfant : Chipaux et al. 2026',
    },
    {
      key: 'pm',
      title: 'région prémotrice',
      families: [
        'SMA',
        'PreSMA',
        'Middle-cingulate-cortex-anterior-part',
        'Middle-cingulate-cortex-posterior-part',
        'Precentral-sulcus-superior-part',
        'F1-lateral-premotor',
        'Precentral-sulcus-inferior-part',
      ],
      mode: 'shock',
      mA: 1,
      step: 0.5,
      pulse: 1,
      dur: 20,
      max: { shock: 3, train: 3 },
      line: 'D’abord chocs 1 Hz de 1 à 3 mA, impulsion 1 ms, 20 à 30 s. Souvent sans réponse : train 50 Hz de 0,5 à 3 mA, impulsion 0,5 à 1 ms, moins de 5 s ou arrêt dès la réponse.',
      task: 'Bras tendus, mouvements alternés des doigts, langage automatique ; au repos si la posture ne peut être tenue.',
      source:
        'Catenoix et al. 2026 (aire motrice supplémentaire, pré-AMS, champ oculomoteur frontal, cortex cingulaire moyen) · prémoteur latéral rattaché par EpiScope',
    },
    {
      key: 'io',
      title: 'région insulo-operculaire postérieure',
      families: ['Insula-gyri-longi', 'Parietal-operculum'],
      mode: 'train',
      mA: 0.4,
      step: 0.2,
      pulse: 0.5,
      dur: 3,
      max: { train: 3 },
      line: 'Train 50 Hz : débuter à 0,4 mA, paliers de 0,2 mA jusqu’à une réponse, sans dépasser 3 mA ; impulsion 0,5 à 1 ms, 3 à 5 s. Les chocs 1 Hz ne servent habituellement pas ici à la cartographie.',
      task: 'Pas de tâche imposée : interroger, faire préciser la sensation (nature, territoire) ; la tâche du gyrus postcentral peut servir. Intensités basses : sensations désagréables ou douloureuses possibles.',
      source: 'Catenoix et al. 2026, d’après Mazzola et al. · opercule central rattaché par EpiScope',
    },
    {
      key: 'v1',
      title: 'cortex visuel primaire (V1)',
      families: ['Calcarine-sulcus'],
      mode: 'shock',
      mA: 1,
      step: 0.5,
      pulse: 1,
      dur: 20,
      max: { shock: 3, train: 3 },
      caution: { train: 4 },
      line: 'Chocs 1 Hz de 1 à 3 mA, impulsion 1050 µs : plus spécifiques pour repérer V1 (moins de diffusion aux aires voisines). Sinon train 50 Hz de 0,8 à 3 mA, 5 s. Équipe : train 50 Hz jusqu’à 3 mA ; au-delà et jusqu’à 4 mA, avec prudence.',
      task: 'Fixer une cible ou la grille polaire ; faire dessiner le contour de ce qui est vu ; demander couleur, scintillement, mouvement, forme. Enfant : fiable vers 5-6 ans de développement (au-delà de 6-7 ans pour Chipaux et al.).',
      source:
        'Jonas et al. 2026 (tableau 1 ; la liste des recommandations donne 0,8 à 4 mA pour le train ; durée des chocs non précisée) · enfant : Chipaux et al. 2026',
    },
    {
      key: 'fv',
      title: 'temporo-basal droit · reconnaissance des visages',
      families: ['Fusiform-gyrus', 'Occipito-temporal-sulcus', 'O3'],
      hemi: 'R',
      mode: 'train',
      mA: 1,
      step: 0.5,
      pulse: 1,
      dur: 5,
      max: { train: 3 },
      caution: { train: 4 },
      line: 'Train 50 Hz de 1 à 3 mA, impulsion 1050 µs, 5 à 10 s. À stimuler en priorité à droite : gyrus occipital inférieur, gyrus fusiforme latéral et antérieur. Équipe : train 50 Hz jusqu’à 3 mA ; au-delà et jusqu’à 4 mA, avec prudence.',
      task: 'Désigner le visage célèbre parmi trois (pas de dénomination de visages) ; contrôles : désigner un nom célèbre, un monument célèbre ; vérifier avant la séance que les visages sont connus. Enfant : visages adaptés à son âge (personnages, proches).',
      source: 'Jonas et al. 2026 · enfant : Chipaux et al. 2026 · palier de 4 mA avec prudence : équipe (05/12/2026)',
    },
    {
      key: 'oc',
      title: 'aires visuelles précoces',
      families: ['Cuneus', 'Lingual-gyrus', 'Lingual-sulcus', 'Occipital-pole', 'O1', 'O2', 'O3'],
      mode: 'train',
      mA: 0.8,
      step: 0.5,
      pulse: 1,
      dur: 5,
      max: { train: 3, shock: 3 },
      caution: { train: 4 },
      line: 'Train 50 Hz de 0,8 à 3 mA, impulsion 1050 µs, 5 s ; ou chocs 1 Hz de 1 à 3 mA. Équipe : train 50 Hz jusqu’à 3 mA ; au-delà et jusqu’à 4 mA, avec prudence.',
      task: 'Fixer une cible ou la grille polaire ; faire dessiner le contour de ce qui est vu ; demander couleur, scintillement, mouvement, forme. Enfant : fiable vers 5-6 ans de développement (au-delà de 6-7 ans pour Chipaux et al.).',
      source:
        'Jonas et al. 2026 (tableau 1 ; la liste des recommandations donne 0,8 à 4 mA pour le train) · enfant : Chipaux et al. 2026 · gyri occipitaux latéraux rattachés par EpiScope',
    },
    {
      key: 'tb',
      title: 'temporo-basal gauche · lecture',
      families: ['Fusiform-gyrus', 'Occipito-temporal-sulcus', 'T3-posterior'],
      hemi: 'L',
      mode: 'train',
      mA: 1,
      step: 0.5,
      pulse: 1,
      dur: 5,
      max: { train: 3 },
      caution: { train: 4 },
      line: 'Train 50 Hz de 1 à 3 mA, impulsion 1050 µs, 5 à 10 s. Concerne l’hémisphère dominant pour le langage (le gauche, dans cette table). Équipe : train 50 Hz jusqu’à 3 mA ; au-delà et jusqu’à 4 mA, avec prudence.',
      task: 'Lire une liste de mots simples (noms réguliers et fréquents) ; en cas de trouble, faire épeler ; contrôle par dénomination d’objets : un site propre à la lecture ne trouble pas la dénomination. Enfant : à partir de 7-8 ans, mots de début de primaire.',
      source: 'Jonas et al. 2026 · enfant : Chipaux et al. 2026 · palier de 4 mA avec prudence : équipe (05/12/2026)',
    },
    {
      key: 'df',
      title: 'hors zone particulière',
      families: [],
      mode: 'train',
      mA: 1,
      step: 0.5,
      pulse: 1,
      dur: 5,
      max: { train: 5, shock: 4 },
      line: 'Chocs 1 Hz : impulsion 0,5 à 3 ms, 0,5 à 4 mA, 20 à 60 s. Train 50 Hz : impulsion 0,5 à 1 ms, 0,5 à 5 mA, 3 à 8 s. En région centrale, train avec prudence : court et de faible intensité. Enfant : mêmes paramètres que chez l’adulte ; la plupart des centres ne dépassent pas 4 mA.',
      task: 'Attendre le retour de l’activité de base entre deux stimulations.',
      source: 'Isnard et al. 2018 · enfant : Chipaux et al. 2026',
    },
  ];
  /** protocole d'une paire d'après les régions de ses deux plots (un seul plot dans la région suffit) : regions = [{ family, hemi }] ; table = celle du service, sinon la semence */
  function stimGuideFor(regions, table) {
    const T = Array.isArray(table) && table.length ? table : STIM_GUIDES,
      R = (regions || []).filter(r => r && r.family);
    for (const g of T) {
      if (!(g.families || []).length) continue;
      if (R.some(r => g.families.includes(r.family) && (!g.hemi || r.hemi === g.hemi))) return g;
    }
    return T.find(g => !(g.families || []).length) || null;
  }
  /** table des protocoles modifiée par l'équipe → table propre à ranger dans les réglages de la bibliothèque : une ligne par
   *  protocole d'origine, dans l'ordre, régions d'origine gardées ; nombres bornés (une valeur illisible reprend celle
   *  d'origine) ; plafond vide = pas de plafond ; `edited` = jour de la modification d'une ligne qui diffère de l'origine. */
  function stimGuidesClean(table, day) {
    const num = (v, d, lo, hi) => {
      const x = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : +v;
      return v !== '' && v != null && isFinite(x) && x >= lo && x <= hi ? Math.round(x * 100) / 100 : d;
    };
    const caps = (o, k) => {
      const out = {};
      for (const m of ['shock', 'train']) {
        const v = o && o[k] ? num(o[k][m], null, 0.1, 20) : null;
        if (v != null) out[m] = v;
      }
      return out;
    };
    const txt = (v, d) => {
      const s = String(v == null ? '' : v)
        .replace(/\s+/g, ' ')
        .trim();
      return s || d || '';
    };
    const mk = (g, g0) => {
      const o = { key: g0.key, title: txt(g.title, g0.title), families: g0.families.slice() };
      if (g0.hemi) o.hemi = g0.hemi;
      o.mode = g.mode === 'shock' || g.mode === 'train' ? g.mode : g0.mode;
      o.mA = num(g.mA, g0.mA, 0.1, 10);
      o.step = num(g.step, g0.step, 0.1, 2);
      o.pulse = num(g.pulse, g0.pulse, 0.1, 3);
      o.dur = num(g.dur, g0.dur, 1, 60);
      o.max = caps(g, 'max');
      const ca = caps(g, 'caution');
      for (const m of Object.keys(ca)) if (o.max[m] == null || ca[m] <= o.max[m]) delete ca[m];
      if (Object.keys(ca).length) o.caution = ca;
      if (g.avoid === 'train' || g.avoid === 'shock') o.avoid = g.avoid;
      o.line = txt(g.line);
      o.task = txt(g.task);
      o.source = txt(g.source, g0.source);
      return o;
    };
    return STIM_GUIDES.map(g0 => {
      const g = (Array.isArray(table) ? table : []).find(x => x && x.key === g0.key) || g0,
        o = mk(g, g0);
      if (JSON.stringify(o) !== JSON.stringify(mk(g0, g0)))
        o.edited = /^\d{4}-\d{2}-\d{2}$/.test(g.edited || '') ? g.edited : String(day || now()).slice(0, 10);
      return o;
    });
  }
  /** les réglages sortent-ils du protocole ? → phrases d'avertissement (jamais un blocage) */
  function stimGuideCheck(g, o) {
    const out = [],
      mode = o && o.mode,
      mA = o && +o.mA,
      M = { train: 'Train 50 Hz', shock: 'Chocs 1 Hz' },
      f = v => String(v).replace('.', ',');
    if (!g) return out;
    if (g.avoid && mode === g.avoid)
      out.push(
        `${M[mode]} sur ${g.title} : le protocole conseille ${g.avoid === 'train' ? 'les chocs 1 Hz' : 'le train 50 Hz'}.`
      );
    const mx = g.max && g.max[mode],
      ca = g.caution && g.caution[mode];
    if (mx != null && mA > mx + 1e-9)
      out.push(
        ca != null && mA <= ca + 1e-9
          ? `${f(mA)} mA sur ${g.title} : au-delà de ${f(mx)} mA, avec prudence et seulement sans réponse jusque-là (jusqu’à ${f(ca)} mA).`
          : `${f(mA)} mA sur ${g.title} : au-delà du protocole (${f(ca != null ? ca : mx)} mA).`
      );
    return out;
  }
  /** repos entre deux stimulations : au moins 30 s sans réponse, 1 min après une réponse → { seconds, need, ok } ou null si la
   *  dernière saisie date de plus d'une demi-heure (ou n'est pas datée) */
  function stimRest(last, nowMs) {
    const t = last && Date.parse(last.entered || '');
    if (!isFinite(t)) return null;
    const sec = Math.round(((nowMs == null ? Date.now() : nowMs) - t) / 1000);
    if (sec < 0 || sec > 1800) return null;
    const need = last.clin || last.ad || last.sz ? 60 : 30;
    return { seconds: sec, need, ok: sec >= need };
  }
  /** paliers usuels d'intensité d'un programme de stimulation (mA) : 0,5 · 1 · 2 · 3, puis 4, 5 */
  const STIM_LADDER = [0.5, 1, 2, 3, 4, 5];
  /** intensité suivante (dir = 1) ou précédente (dir = −1) : pas fixe `step` (mA) s'il est donné, sinon les paliers usuels
   *  (au-delà de 5 mA : de 1 en 1) ; bornée à 0,1–10 mA */
  function stimNextMa(cur, dir, step) {
    const c = +cur || 0,
      r = v => Math.round(Math.max(0.1, Math.min(10, v)) * 10) / 10,
      eps = 1e-6;
    if (+step > 0) return r(c + (dir < 0 ? -step : +step));
    if (dir < 0) {
      if (c > 5 + eps) return r(Math.ceil(c - 1 - eps));
      const lo = STIM_LADDER.filter(v => v < c - eps);
      return lo.length ? lo[lo.length - 1] : r(Math.min(c, STIM_LADDER[0]));
    }
    const hi = STIM_LADDER.find(v => v > c + eps);
    return hi != null ? hi : r(Math.floor(c + eps) + 1);
  }
  /** résumé d'un protocole sur une ligne : intensité maximale par mode (« trains ≤ 3 mA · chocs ≤ 3 mA ») et mode à éviter */
  function stimGuideBrief(g) {
    if (!g) return '';
    const M = { train: 'trains', shock: 'chocs' },
      max = g.max || {},
      out = [];
    for (const k of ['train', 'shock'])
      if (max[k] != null) out.push(`${M[k]} ≤ ${String(max[k]).replace('.', ',')} mA`);
    if (g.avoid) out.push(`éviter les ${M[g.avoid] || g.avoid}`);
    return out.join(' · ');
  }
  /** état d'une paire d'après ses stimulations (la réponse la plus forte) : 'sz' | 'ad' | 'subj' | 'func' | 'none' | '' (à faire) */
  function stimPairState(list) {
    let best = '';
    const rank = { '': 0, none: 1, func: 2, subj: 3, ad: 4, sz: 5 };
    for (const x of list || []) {
      const s = x.sz ? 'sz' : x.ad ? 'ad' : x.clin ? ((x.clinType || 'func') === 'subj' ? 'subj' : 'func') : 'none';
      if (rank[s] > rank[best]) best = s;
    }
    return best;
  }
  function completeStim(x) {
    if (!x || typeof x !== 'object') return x;
    completeGesture(x);
    if (x.ad) {
      const A = x.afterDischarge && typeof x.afterDischarge === 'object' ? x.afterDischarge : {};
      x.afterDischarge = {
        pairs: [...new Set((Array.isArray(A.pairs) ? A.pairs : []).map(siteKey).filter(Boolean))],
        aspect: typeof A.aspect === 'string' ? A.aspect : '',
        extent: A.extent in STIM_AD_EXTENT ? A.extent : '',
        durClass: A.durClass in STIM_AD_DUR ? A.durClass : adDurClass(x.adDur),
      };
    } else if (x.afterDischarge !== undefined) delete x.afterDischarge;
    if (x.clin && (x.clinType || 'func') !== 'subj') {
      const F = x.functional && typeof x.functional === 'object' ? x.functional : {};
      x.functional = {
        nature: F.nature in STIM_FUNC.nature ? F.nature : '',
        side: F.side in STIM_FUNC.side ? F.side : '',
        segment: F.segment in STIM_FUNC.segment ? F.segment : '',
      };
    } else if (x.functional !== undefined) delete x.functional;
    if (x.sz) {
      const Z = x.seizure && typeof x.seizure === 'object' ? x.seizure : {},
        on = {};
      for (const [k, r] of Object.entries(Z.onset && typeof Z.onset === 'object' ? Z.onset : {})) {
        const key = siteKey(k);
        if (key && ONSET_ROLES.includes(r)) on[key] = r;
      }
      x.seizure = { form: Z.form in STIM_SZ_FORM ? Z.form : '', onset: on };
    } else if (x.seizure !== undefined) delete x.seizure;
    return x;
  }
  /** la stimulation sous sa forme structurée, pour tout ce qui la lit (rapports, exports, tableau) :
   *  { params, functional, subjective, afterDischarge, seizure } — null pour une réponse absente */
  function stimView(x) {
    const subj = (x.clinType || 'func') === 'subj';
    return {
      params: { mode: x.mode, freq: x.freq, pulse: x.pulse, dur: x.dur, mA: x.mA },
      functional:
        x.clin && !subj
          ? Object.assign(
              { text: x.clinText || '' },
              {
                nature: (x.functional || {}).nature || '',
                side: (x.functional || {}).side || '',
                segment: (x.functional || {}).segment || '',
              }
            )
          : null,
      subjective: x.clin && subj ? { text: x.clinText || '', recognisedAsOnset: !!x.habitual } : null,
      afterDischarge: x.ad
        ? {
            pairs: ((x.afterDischarge || {}).pairs || []).slice(),
            duration: x.adDur == null || x.adDur === '' ? null : +x.adDur,
            aspect: (x.afterDischarge || {}).aspect || '',
            extent: (x.afterDischarge || {}).extent || '',
            durationClass: (x.afterDischarge || {}).durClass || adDurClass(x.adDur),
          }
        : null,
      seizure: x.sz
        ? {
            habitual: !!x.szHabitual,
            form: (x.seizure || {}).form || '',
            onset: Object.assign({}, (x.seizure || {}).onset),
          }
        : null,
    };
  }
  /** colonnes fermées d'une stimulation pour un tableau ou un export (aucun texte libre : l'aspect n'est gardé que s'il vient
   *  de la liste) ; sites séparés par « | », apostrophe droite comme dans les noms de voies exportés */
  const STIM_COLUMNS = [
    'functional_nature',
    'functional_side',
    'functional_segment',
    'afterdischarge_duration_s',
    'afterdischarge_class',
    'afterdischarge_extent',
    'afterdischarge_pairs',
    'afterdischarge_aspect',
    'seizure_habitual',
    'seizure_form',
    'seizure_onset',
    'seizure_spread',
  ];
  function stimColumns(x) {
    const v = stimView(x),
      F = v.functional || {},
      A = v.afterDischarge,
      Z = v.seizure,
      site = k => String(k).replace(/’/g, "'"),
      on = Z ? Object.keys(Z.onset) : [];
    return {
      functional_nature: F.nature || '',
      functional_side: F.side || '',
      functional_segment: F.segment || '',
      afterdischarge_duration_s: A && A.duration != null && isFinite(A.duration) ? A.duration : '',
      afterdischarge_class: A ? A.durationClass || '' : '',
      afterdischarge_extent: A ? A.extent : '',
      afterdischarge_pairs: A ? A.pairs.map(site).join('|') : '',
      afterdischarge_aspect: A && STIM_AD_ASPECT.includes(A.aspect) ? A.aspect : '',
      seizure_habitual: Z ? (Z.habitual ? 1 : 0) : '',
      seizure_form: Z ? Z.form : '',
      seizure_onset: on
        .filter(k => Z.onset[k] === 'onset')
        .map(site)
        .join('|'),
      seizure_spread: on
        .filter(k => Z.onset[k] !== 'onset')
        .map(site)
        .join('|'),
    };
  }
  /** coche ou décoche une paire où la post-décharge est vue → true si elle est retenue */
  function stimToggleADPair(x, key) {
    const k = siteKey(key);
    if (!k || !x.ad) return false;
    completeStim(x);
    const P = x.afterDischarge.pairs,
      i = P.indexOf(k);
    if (i >= 0) {
      P.splice(i, 1);
      return false;
    }
    P.push(k);
    return true;
  }
  /** marque suivante d'un site du début de la crise déclenchée (début → propagation précoce → tardive → rien) */
  function stimOnsetCycle(x, key) {
    if (!x.sz) return null;
    completeStim(x);
    const h = { seeg: { onset: x.seizure.onset } };
    return onsetCycle(h, key);
  }
  /** phrase courte de ce qui a été ajouté (journal, tableau) : « PD sur B’1-2, A’2-3 (étendue) · début B’1-2 » */
  function stimStructText(x) {
    const out = [],
      A = x.ad && x.afterDischarge,
      Z = x.sz && x.seizure,
      Fn = x.clin && x.functional;
    if (Fn && (Fn.nature || Fn.side || Fn.segment))
      out.push(
        [STIM_FUNC.nature[Fn.nature], STIM_FUNC.side[Fn.side], STIM_FUNC.segment[Fn.segment]].filter(Boolean).join(', ')
      );
    if (A && (A.pairs.length || A.extent || A.aspect || (A.durClass && !x.adDur)))
      out.push(
        'PD' +
          (A.durClass && !x.adDur ? ' ' + STIM_AD_DUR[A.durClass] : '') +
          (A.pairs.length ? ' sur ' + A.pairs.join(', ') : '') +
          (A.extent ? ' (' + STIM_AD_EXTENT[A.extent] + ')' : '') +
          (A.aspect ? ' : ' + A.aspect : '')
      );
    if (Z) {
      const on = Object.keys(Z.onset).filter(k => Z.onset[k] === 'onset'),
        pr = Object.keys(Z.onset).filter(k => Z.onset[k] !== 'onset');
      if (on.length || pr.length || Z.form)
        out.push(
          'crise' +
            (Z.form ? ' ' + STIM_SZ_FORM[Z.form] : '') +
            (on.length ? ', début ' + on.join(', ') : '') +
            (pr.length ? ', propagation ' + pr.join(', ') : '')
        );
    }
    return out.join(' · ');
  }
  /** outils sur plusieurs gestes à la fois → nombre de lignes modifiées. Un geste daté par un marqueur n'est pas déplacé. */
  const gestureFree = x => x && completeGesture(x).performed.source !== 'marker';
  function gesturesSetDay(list, day, o) {
    let n = 0;
    for (const x of (list || []).filter(gestureFree)) {
      const w = whenSetDay(x.performed.value ? x.performed : when(day), day);
      x.performed = when(w.value || whenValue(day).slice(0, 10), { certainty: (o && o.certainty) || 'known' });
      n++;
    }
    return n;
  }
  function gesturesShift(list, minutes) {
    let n = 0;
    for (const x of (list || []).filter(gestureFree)) {
      if (!x.performed.value) continue;
      x.performed = whenShift(x.performed, minutes);
      n++;
    }
    return n;
  }
  /** répartit les gestes, dans l'ordre de la liste, à intervalles égaux entre deux heures (estimées : l'ordre est su, pas l'heure) */
  function gesturesSpread(list, first, last) {
    const L = (list || []).filter(gestureFree),
      a = whenSpan(first),
      b = whenSpan(last);
    if (!L.length || !a || !b || whenGrain(first) === 'day' || whenGrain(last) === 'day' || b[0] < a[0]) return 0;
    L.forEach((x, i) => {
      const t = new Date(a[0] + (L.length > 1 ? ((b[0] - a[0]) * i) / (L.length - 1) : 0));
      x.performed = when(t.toISOString().slice(0, 16), {
        certainty: i === 0 || i === L.length - 1 ? when(i ? last : first).certainty : 'estimated',
      });
    });
    return L.length;
  }
  /** dates d'une exploration qui tombent hors de son séjour (alertes) et nombre de dates estimées (compté une fois par écran).
   *  → { out: [{ kind, id, label, when }], estimated: n } */
  function dateChecks(d, ex) {
    const out = [],
      st = whenOf(ex, 'start'),
      en = whenOf(ex, 'end');
    let estimated = 0;
    const see = (kind, id, label, w) => {
      w = when(w);
      if (!w.value) return;
      if (w.certainty === 'estimated') estimated++;
      else if (whenInside(w, st, en.value ? en : null) === 'out') out.push({ kind, id, label, when: w });
    };
    if (isEstimated(ex, 'start')) estimated++;
    if (isEstimated(ex, 'end')) estimated++;
    for (const z of (d.seizures || []).filter(z => z.explorationId === ex.id))
      see('seizure', z.id, z.label || z.code || '', whenOf(z, 'datetime'));
    for (const x of ex.stims || []) see('stimulation', x.id, x.code || '', completeGesture(x).performed);
    for (const x of ex.thermo || []) see('thermocoagulation', x.id, x.code || '', whenOf(x, 'date'));
    for (const r of ex.recordings || [])
      if (r.clock && r.clock.start) see('recording', r.id, r.title || '', when(String(r.clock.start).slice(0, 10))); // en-tête d'un tracé daté hors du séjour
    return { out, estimated };
  }

  // ---------------------------------------------------------------- audit P34 : saisie rapide des crises d'une SEEG
  // Jusqu'à 50 crises en 24–48 h, souvent identiques, et des décharges infracliniques semblables : une ligne par crise,
  // tapée en lisant le tracé sur un autre poste. L'heure se tape seule ; le jour vient de la crise précédente.
  const pad = n => String(n).padStart(2, '0');
  const isoDay = t => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(t || ''));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  };
  const dayIso = D => `${D.getUTCFullYear()}-${pad(D.getUTCMonth() + 1)}-${pad(D.getUTCDate())}`;
  /** texte tapé → 'AAAA-MM-JJTHH:MM[:SS]' ou null. Formes : « 14:32 », « 1432 », « 14h32 », « 14:32:10 » (jour de la crise
   *  précédente, le lendemain si l'heure est plus tôt) ; « J3 14:32 » (3e jour du séjour) ; « 12/04 14:32 », « 12/04/2026 14:32 ».
   *  ref = { start : début du séjour, last : date et heure de la crise précédente } */
  function quickWhen(text, ref) {
    const t = String(text || '')
        .trim()
        .replace(/\s+/g, ' '),
      R = ref || {};
    const hm = /(?:^|\s)(\d{1,2})\s*[:hH]?\s*(\d{2})(?:[:'](\d{2}))?$/.exec(t);
    if (!hm || +hm[1] > 23 || +hm[2] > 59 || (hm[3] && +hm[3] > 59)) return null;
    const time = `${pad(+hm[1])}:${hm[2]}${hm[3] ? ':' + hm[3] : ''}`,
      head = t.slice(0, hm.index).trim();
    let day = null;
    const j = /^[jJ]\s*(\d{1,2})$/.exec(head),
      dm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(head);
    if (j) {
      const s0 = isoDay(R.start);
      if (!s0 || +j[1] < 1) return null;
      s0.setUTCDate(s0.getUTCDate() + +j[1] - 1);
      day = dayIso(s0);
    } else if (dm) {
      const y = dm[3] || String(R.start || R.last || '').slice(0, 4);
      if (!/^\d{4}$/.test(y) || +dm[2] < 1 || +dm[2] > 12 || +dm[1] < 1 || +dm[1] > 31) return null;
      day = `${y}-${pad(+dm[2])}-${pad(+dm[1])}`;
    } else if (head) return null;
    else {
      const last = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(R.last || '')) ? String(R.last) : '';
      const D = isoDay(last || R.start);
      if (!D) return null;
      day = dayIso(D);
      if (last && time.slice(0, 5) < last.slice(11, 16)) {
        D.setUTCDate(D.getUTCDate() + 1);
        day = dayIso(D);
      }
    }
    return day + 'T' + time;
  }
  /** nouvelle crise d'une exploration, « comme » une autre (sémiologie, type, habituelle repris) ; o = { datetime, like,
   *  clinical, habitual } → la crise créée */
  function addSeizureLike(d, exId, o) {
    o = o || {};
    const like = o.like ? (d.seizures || []).find(z => z.id === o.like) : null,
      sz = S.addSeizure(d, exId, {
        datetime: o.datetime || '',
        habitual: o.habitual || (like ? like.habitual : '?') || '?',
      });
    if (o.clinical && S.V.szClinical[o.clinical]) sz.clinical = o.clinical;
    if (like) {
      if (like.typeId) sz.typeId = like.typeId;
      S.copySemiology(d, like.id, sz.id);
    }
    return sz;
  }

  Object.assign(S, {
    quickWhen,
    addSeizureLike,
    whenValue,
    when,
    whenGrain,
    whenParse,
    whenText,
    whenSpan,
    whenCompare,
    whenInside,
    whenShift,
    whenSetDay,
    whenOf,
    setWhen,
    isEstimated,
    completeGesture,
    gestureFromMarker,
    STIM_AD_EXTENT,
    STIM_SZ_FORM,
    STIM_FUNC,
    STIM_AD_DUR,
    STIM_AD_ASPECT,
    STIM_SUBJ,
    adDurClass,
    STIM_GUIDES,
    stimGuideFor,
    stimGuidesClean,
    stimGuideCheck,
    stimRest,
    STIM_LADDER,
    stimNextMa,
    stimGuideBrief,
    stimPairState,
    completeStim,
    stimView,
    STIM_COLUMNS,
    stimColumns,
    stimToggleADPair,
    stimOnsetCycle,
    stimStructText,
    gesturesSetDay,
    gesturesShift,
    gesturesSpread,
    dateChecks,
  });
  Object.assign(K, {
    WHEN_RE,
    WHEN_C,
    WHEN_S,
    p2,
    whenValid,
    localDay,
    siteKey,
    gestureFree,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
