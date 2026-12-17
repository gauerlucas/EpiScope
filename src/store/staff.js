/* EpiScope — store/staff.js : staff : commentaires, squelette du diaporama, hypothèses versionnées, concordance et réseaux.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, byId, clone, log, now, today, uid } = S;

  // ---------------------------------------------------------------- commentaires de staff (v1.1.0)
  /** note d'un staff accrochée à une donnée sans la modifier : target = « <type>:<id>:<champ> » (même chaîne que les
   *  ancres data-ed / data-cm des rendus), meetingId = staff où elle a été faite ; les staffs ultérieurs la voient */
  function addStaffNote(d, o) {
    const n = {
      id: uid('N'),
      target: String(o.target || ''),
      meetingId: o.meetingId || null,
      text: String(o.text || '').trim(),
      at: now(),
      by: o.by || '',
    };
    if (!n.target || !n.text) return null;
    (d.staffNotes = d.staffNotes || []).push(n);
    return n;
  }
  /** commentaires d'une donnée, du plus ancien au plus récent ; upTo (date ISO) : ceux des staffs de cette date ou avant */
  function notesFor(d, target, upTo) {
    const M = new Map((d.meetings || []).map(m => [m.id, m]));
    return (d.staffNotes || [])
      .filter(
        n =>
          n.target === target &&
          (!upTo || !n.meetingId || !M.get(n.meetingId) || String(M.get(n.meetingId).date || '') <= String(upTo))
      )
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  // ---------------------------------------------------------------- ligne v4 : squelette d'un diaporama de staff
  /** famille d'une clé de diapositive : ce qui ne dépend pas du patient (« sz:<id> » → « sz », « c:<id> » → « c ») ;
   *  une page sans identifiant (« t:Patient|Présentation », « concl ») est sa propre famille */
  const deckFamily = k => {
    k = String(k || '');
    return k.startsWith('t:') || !k.includes(':') ? k : k.split(':')[0];
  };
  /** squelette tiré d'un diaporama réglé : ordre des familles, familles masquées (toutes leurs pages le sont), titres des
   *  pages sans identifiant. Les pages libres (famille « c ») gardent leur rang mais pas leur texte. */
  function deckSkeleton(keys, deck) {
    const it = (deck && deck.items) || {},
      order = [],
      seen = new Set(),
      by = new Map();
    for (const k of keys || []) {
      const f = deckFamily(k);
      if (!seen.has(f)) {
        seen.add(f);
        order.push(f);
      }
      if (!by.has(f)) by.set(f, []);
      by.get(f).push(k);
    }
    const hidden = order.filter(f => by.get(f).every(k => it[k] && it[k].hidden)),
      titles = {};
    for (const k of keys || []) if (deckFamily(k) === k && it[k] && it[k].title) titles[k] = it[k].title;
    return { order, hidden, titles };
  }
  /** ligne v4 (lot 3) — pages qu'un staff attend et qui n'existent pas, faute de données : [{ family, sec, title, need }].
   *  Attendues = familles du modèle du service pour ce type de staff (non masquées), à défaut la liste d'usage `DECK_USUAL`.
   *  `need` dit ce qu'il faut saisir pour que la page existe. Rien n'est rangé : la liste se calcule. */
  const DECK_PAGES = {
    dev: [
      'Patient',
      'Grossesse et développement',
      'rien n’est saisi sur la grossesse, la naissance ou le développement',
    ],
    history: ['Patient', 'Antécédents', 'aucun antécédent, comorbidité ni latéralité saisis'],
    life: ['Patient', 'Contexte et mode de vie', 'rien n’est saisi sur le mode de vie'],
    hx: ['Patient', 'Histoire de l’épilepsie', 'ni histoire de l’épilepsie ni traitement saisis'],
    exam: ['Patient', 'Examen clinique', 'examen clinique non saisi'],
    x: ['Bilans', 'Bilans (vidéo-EEG, neuropsychologie…)', 'aucun bilan saisi à la date du staff'],
    img: ['Bilans', 'Imagerie', 'aucune image, lésion ni compte rendu d’imagerie'],
    eegint: ['EEG', 'EEG intercritique', 'compte rendu intercritique vide et aucune capture'],
    sz: ['Crises', 'Crises', 'aucune crise décrite dans les explorations de ce staff'],
    syn: ['EEG', 'Synthèse de l’électrophysiologie', 'ni crise ni compte rendu EEG'],
    implplan: ['SEEG', 'Implantation prévue', 'aucun schéma d’implantation prévu'],
    impl: ['SEEG', 'Implantation réalisée', 'aucune électrode dans l’exploration'],
    implsl: ['SEEG', 'Électrodes sur l’IRM', 'électrodes non localisées, ou pas d’image de référence'],
    seegint: ['SEEG', 'Intercritique', 'intercritique non rédigé et aucun plot pointé'],
    qinter: ['SEEG', 'Analyses intercritiques', 'aucun jeu d’analyses intercritiques'],
    seegsz: ['SEEG', 'Crises', 'aucune crise dans la SEEG'],
    qsz: ['SEEG', 'Analyses d’une crise', 'aucun jeu d’analyses rattaché à une crise'],
    quant: ['SEEG', 'Synthèse des analyses', 'aucun jeu d’analyses de synthèse'],
    stims: ['SEEG', 'Stimulations', 'aucune stimulation saisie'],
    thermo: ['SEEG', 'Thermocoagulations', 'aucune thermocoagulation saisie'],
    seegsyn: ['SEEG', 'Synthèse de l’électrophysiologie', 'synthèse non rédigée, aucune crise, aucun plot pointé'],
    proc: ['Chirurgie', 'Intervention', 'aucune intervention saisie'],
    hyp: ['Discussion', 'Hypothèses', 'aucune hypothèse rattachée à ce staff'],
    dec: ['Proposition', 'Décision', 'aucune décision saisie pour ce staff'],
  };
  const DECK_USUAL = {
    post_phase1: ['hx', 'img', 'eegint', 'sz', 'syn', 'hyp', 'dec'],
    post_seeg: ['hx', 'img', 'impl', 'seegint', 'seegsz', 'seegsyn', 'hyp', 'dec'],
    post_surgery: ['hx', 'img', 'proc', 'dec'],
    '': ['hx', 'img', 'hyp', 'dec'],
  };
  function deckMissing(keys, skel, kind) {
    const have = new Set((keys || []).map(deckFamily)),
      hid = new Set((skel && skel.hidden) || []);
    const want =
      skel && (skel.order || []).length ? skel.order.filter(f => !hid.has(f)) : DECK_USUAL[kind] || DECK_USUAL[''];
    return want
      .filter(f => DECK_PAGES[f] && !have.has(f))
      .map(f => ({ family: f, sec: DECK_PAGES[f][0], title: DECK_PAGES[f][1], need: DECK_PAGES[f][2] }));
  }
  /** squelette appliqué aux pages d'un staff → { order: clés dans l'ordre, hidden: clés masquées, titles } ; une famille que
   *  le squelette ne connaît pas reste après la page qui la précède dans l'ordre automatique */
  function deckApplySkeleton(keys, skel) {
    keys = (keys || []).slice();
    const ord = (skel && skel.order) || [],
      rank = new Map(ord.map((f, i) => [f, i])),
      hid = new Set((skel && skel.hidden) || []);
    let last = -1;
    const R = keys.map((k, i) => {
      const f = deckFamily(k),
        r = rank.has(f) ? rank.get(f) : last + 0.5;
      last = rank.has(f) ? rank.get(f) : last;
      return { k, r, i };
    });
    R.sort((a, b) => a.r - b.r || a.i - b.i);
    const titles = {};
    for (const k of keys) if (skel && skel.titles && skel.titles[k]) titles[k] = skel.titles[k];
    return { order: R.map(x => x.k), hidden: keys.filter(k => hid.has(deckFamily(k))), titles };
  }
  // ---------------------------------------------------------------- hypothèses versionnées et décisions
  /** nouvelle hypothèse (lignée neuve) ou nouvelle version d'une hypothèse existante (o.supersedes = id) */
  function addHypothesis(d, o) {
    o = o || {};
    const prev = o.supersedes ? byId(d.hypotheses, o.supersedes) : null;
    const lineage = prev ? prev.lineage : uid('H'),
      version = prev ? Math.max(...d.hypotheses.filter(h => h.lineage === lineage).map(h => h.version)) + 1 : 1;
    const H = Object.assign(
      {
        id: uid('h'),
        lineage,
        version,
        supersedes: prev ? prev.id : null,
        meetingId: null,
        title: '',
        side: '',
        ez: [],
        prop: [],
        confidence: 'medium',
        status: 'proposed',
        argsFor: [],
        argsAgainst: [],
        source: { kind: 'manual' },
        notes: '',
        created: now(),
      },
      prev
        ? {
            title: prev.title,
            side: prev.side,
            ez: prev.ez.slice(),
            prop: prev.prop.slice(),
            confidence: prev.confidence,
            argsFor: clone(prev.argsFor),
            argsAgainst: clone(prev.argsAgainst),
            source: clone(prev.source),
            notes: prev.notes,
          }
        : {},
      o,
      { lineage, version, supersedes: prev ? prev.id : null }
    );
    if (prev && prev.status !== 'refuted' && prev.status !== 'abandoned') prev.status = 'revised';
    d.hypotheses.push(H);
    log(d, prev ? 'revise' : 'add', 'hypothesis', H.id, (H.title || 'hypothèse') + ' v' + H.version);
    return H;
  }
  /** dernière version de chaque lignée (ou toutes les versions si all) */
  function hypothesisLineages(d) {
    const by = new Map();
    for (const h of d.hypotheses) {
      if (!by.has(h.lineage)) by.set(h.lineage, []);
      by.get(h.lineage).push(h);
    }
    return [...by.values()]
      .map(v => v.sort((a, b) => a.version - b.version))
      .sort((a, b) => String(a[0].created).localeCompare(String(b[0].created)));
  }
  const latestHypotheses = d => hypothesisLineages(d).map(v => v[v.length - 1]);
  function addDecision(d, o) {
    const x = Object.assign(
      {
        id: uid('D'),
        meetingId: null,
        type: 'seeg',
        text: '',
        hypothesisIds: [],
        targets: [],
        status: 'proposed',
        date: today(),
        createdExplorationId: null,
        procedureId: null,
        volumeId: null,
      },
      o || {}
    );
    d.decisions.push(x);
    const m = x.meetingId && byId(d.meetings, x.meetingId);
    if (m && !m.decisionIds.includes(x.id)) m.decisionIds.push(x.id);
    log(d, 'add', 'decision', x.id, V.decision[x.type]);
    return x;
  }
  /** v2.2.0 : électrode 10-20 → systèmes qu'elle explore au mieux (p : principaux, s : voisins) ; le scalp localise mal : un
   *  système voisin n'est jamais compté plus que « en faveur ». Électrode médiane (Fz, Cz, Pz) : les deux côtés. */
  const EEG_SYS = {
    Fp: { p: ['orbitofrontal', 'prefrontal_mesial'], s: ['prefrontal_lateral'] },
    F7: { p: ['mesial_temporal', 'lateral_temporal'], s: ['orbitofrontal', 'insulo_opercular'] },
    F8: 'F7',
    F9: { p: ['mesial_temporal', 'basal_temporal'], s: ['lateral_temporal'] },
    F10: 'F9',
    T3: { p: ['lateral_temporal', 'mesial_temporal'], s: ['insulo_opercular'] },
    T4: 'T3',
    T9: { p: ['basal_temporal', 'mesial_temporal'], s: ['lateral_temporal'] },
    T10: 'T9',
    T5: { p: ['lateral_temporal', 'basal_temporal'], s: ['occipital', 'parietal_lateral'] },
    T6: 'T5',
    P9: 'T5',
    P10: 'T5',
    F3: { p: ['prefrontal_lateral', 'premotor'], s: [] },
    F4: 'F3',
    Fz: { p: ['premotor', 'prefrontal_mesial'], s: [] },
    C3: { p: ['central'], s: ['premotor', 'insulo_opercular'] },
    C4: 'C3',
    Cz: { p: ['central', 'premotor'], s: ['posterior_medial'] },
    P3: { p: ['parietal_lateral'], s: ['central'] },
    P4: 'P3',
    Pz: { p: ['posterior_medial', 'parietal_lateral'], s: [] },
    O1: { p: ['occipital'], s: [] },
    O2: 'O1',
    T7: 'T3',
    T8: 'T3',
    P7: 'T5',
    P8: 'T5',
  };
  const eegSysOf = e => {
    let r = EEG_SYS[e] || EEG_SYS[String(e).slice(0, 2)];
    if (typeof r === 'string') r = EEG_SYS[r];
    return r || null;
  };
  const eegSidesOf = e => (/z$/i.test(e) ? ['L', 'R'] : +String(e).replace(/\D/g, '') % 2 ? ['L'] : ['R']);
  /** carte 10-20 ({ électrode: 1–3 }) → { 'système:côté': { v, els: [électrodes] } } ; v = amplitude la plus forte d'une électrode
   *  qui explore le système à titre principal (1 au plus pour un système voisin) */
  function eegMapSystems(vals) {
    const out = {};
    for (const [e, a] of Object.entries(vals || {})) {
      const m = eegSysOf(e),
        v = +a || 0;
      if (!m || v <= 0) continue;
      for (const side of eegSidesOf(e))
        for (const [list, cap] of [
          [m.p, 3],
          [m.s, 1],
        ])
          for (const sys of list) {
            const k = sys + ':' + side,
              o = out[k] || (out[k] = { v: 0, els: [] });
            o.v = Math.max(o.v, Math.min(v, cap));
            if (!o.els.includes(e)) o.els.push(e);
          }
    }
    return out;
  }
  /** v2.2.0 : systèmes cités dans le texte d'un bilan (conclusion, puis résultats) — une SUGGESTION, jamais appliquée seule :
   *  l'utilisateur la confirme dans le bilan (x.loc) ; le côté vient de la latéralisation du bilan */
  const LOC_WORDS = [
    [
      'mesial_temporal',
      /hippocamp|amygdal|parahippocamp|uncus|temporal\w* (interne|mesial|medial)|mesio-?temporal|temporo-?mesial|sclerose (de l.)?hippocamp/,
    ],
    ['basal_temporal', /temporal\w* basal|temporo-?basal|fusiform|gyrus temporal inferieur/],
    [
      'lateral_temporal',
      /temporal\w* (externe|lateral|neocortical)|pole temporal|temporo-?polaire|gyrus temporal (superieur|moyen)|neocortex temporal/,
    ],
    ['insulo_opercular', /insul|opercul/],
    ['orbitofrontal', /orbito|gyrus droit|frontal\w* basal|fronto-?basal/],
    [
      'prefrontal_mesial',
      /cingulaire anterieur|frontal\w* (interne|mesial|medial)|prefrontal\w* (mesial|medial)|fronto-?mesial/,
    ],
    [
      'prefrontal_lateral',
      /prefrontal\w* (lateral|dorso)|dorsolateral|frontal\w* (lateral|dorso|inferieur|moyen)|gyrus frontal (superieur|moyen|inferieur)|broca/,
    ],
    ['premotor', /\bams\b|\bsma\b|aire motrice supplementaire|premot/],
    ['central', /rolandi|precentral|postcentral|\bcentral|moteur primaire|paracentral/],
    ['parietal_lateral', /supramarginal|angulaire|parietal\w* (lateral|inferieur|superieur|externe)/],
    ['posterior_medial', /precuneus|cingulaire posterieur|parietal\w* (mesial|medial|interne)|retrosplenial/],
    ['occipital', /occipit|calcarin|(?<!pre)cuneus|lingual/],
  ];
  /** v2.3.0 : hypothèses de réseau à discuter au staff — la sémiologie des crises ET le reste du tableau de concordance.
   *  pool : [{ key, name, hemi, w (poids sémiologique : somme des scores du modèle sur les crises), ez: ['système:côté'],
   *          prop: ['système:côté'], ... }] ; rows : { 'système:côté': { cells: [{ col, label, v }] } } (cases du tableau,
   *          saisies comprises ; la colonne 'semio' est exclue du score de concordance : la sémiologie compte déjà par w).
   *  Score de concordance d'une ligne R = Σ niveaux hors sémiologie (++ 2, + 1, 0 / ? 0, − −1). Hypothèse :
   *    sémiologie s = w / max(w) ∈ [0, 1] ; concordance c = (max R des lignes de la ZE + ½ max R⁺ des lignes de propagation) / max R⁺ ;
   *    total = s + c. Zone concordante (R ≥ 2) qu'aucune hypothèse ne prend pour ZE → proposition « d'après la concordance »
   *    (s = niveau de la case sémiologie / 2). Renvoie la liste triée, avec arguments pour / contre lisibles. */
  function networkRank(pool, rows, opts) {
    const o = Object.assign({ sysLabel: k => k, minConc: 2, max: 8 }, opts || {}),
      LV = { '++': 2, '+': 1, '0': 0, '?': 0, '−': -1, '-': -1 };
    const R = {},
      sup = {},
      con = {};
    for (const [k, r] of Object.entries(rows || {})) {
      const cs = (r.cells || []).filter(c => c && c.col !== 'semio' && c.v);
      R[k] = cs.reduce((s, c) => s + (LV[c.v] || 0), 0);
      sup[k] = cs.filter(c => LV[c.v] > 0);
      con[k] = cs.filter(c => LV[c.v] < 0);
    }
    const maxR = Math.max(1, ...Object.values(R)),
      maxW = Math.max(1e-9, ...(pool || []).map(x => x.w || 0));
    const side = k => (String(k).split(':')[1] === 'L' ? 'G' : 'D'),
      lab = k => o.sysLabel(String(k).split(':')[0]) + ' ' + side(k);
    const cellTxt = (k, c) => `${c.label} ${c.v} (${lab(k)})`;
    const score = (ez, prop) => {
      const ezR = ez.length ? Math.max(...ez.map(k => R[k] || 0)) : 0,
        pr = prop.filter(k => !ez.includes(k)),
        prR = pr.length ? Math.max(0, ...pr.map(k => R[k] || 0)) : 0;
      return { c: (ezR + 0.5 * prR) / maxR, ezR, prR };
    };
    const out = (pool || []).map(x => {
      const ez = [...new Set(x.ez || [])],
        prop = [...new Set(x.prop || [])],
        sc = score(ez, prop),
        s = (x.w || 0) / maxW;
      const forC = [
        ...ez.flatMap(k => (sup[k] || []).map(c => cellTxt(k, c))),
        ...prop
          .filter(k => !ez.includes(k))
          .flatMap(k => (sup[k] || []).filter(c => c.v === '++').map(c => cellTxt(k, c) + ', propagation')),
      ];
      const againstC = ez.flatMap(k => (con[k] || []).map(c => cellTxt(k, c)));
      return Object.assign({}, x, {
        ez,
        prop,
        semio: s,
        conc: sc.c,
        total: s + sc.c,
        forC: [...new Set(forC)],
        againstC,
        from: 'model',
      });
    });
    // zones concordantes sans hypothèse sémiologique qui les prenne pour zone épileptogène
    const ezAll = new Set(out.flatMap(x => x.ez));
    for (const [k, r] of Object.entries(R)) {
      if (r < o.minConc || ezAll.has(k)) continue;
      const sem = ((rows[k].cells || []).find(c => c && c.col === 'semio') || {}).v,
        s = (LV[sem] || 0) / 2;
      out.push({
        key: 'conc|' + k,
        name: o.sysLabel(k.split(':')[0]),
        hemi: k.split(':')[1],
        w: 0,
        ez: [k],
        prop: [],
        semio: Math.max(0, s),
        conc: r / maxR,
        total: Math.max(0, s) + r / maxR,
        forC: (sup[k] || []).map(c => cellTxt(k, c)),
        againstC: (con[k] || []).map(c => cellTxt(k, c)),
        from: 'concordance',
      });
    }
    // ZE sans aucun appui hors sémiologie alors qu'une autre zone est concordante (R ≥ 2) : argument contre
    for (const x of out) {
      const ezR = x.ez.length ? Math.max(...x.ez.map(k => R[k] || 0)) : 0,
        best = Object.entries(R)
          .filter(([k]) => !x.ez.includes(k))
          .sort((a, b) => b[1] - a[1])[0];
      if (ezR <= 0 && best && best[1] >= o.minConc)
        x.againstC = x.againstC.concat(`zone plus concordante : ${lab(best[0])} (${best[1] > 0 ? '+' : ''}${best[1]})`);
    }
    return out.sort((a, b) => b.total - a.total || b.semio - a.semio).slice(0, o.max);
  }
  /** localisation d'un bilan région par région (lot du 14 décembre, demande de l'auteur : « pariétal droit et temporal gauche »,
   *  « hémisphérique », comme pour une TEP) : `x.loc` = systèmes choisis (plus `hemi`, l'hémisphère entier), `x.locSide[k]` =
   *  côté propre d'une région (`L`, `R`, `B`) ; sans côté propre, celui de la latéralisation du bilan (`x.side`). Rend
   *  `[{ k, sides, own }]` (`sides` ⊂ ['L', 'R'], `own` : côté dit pour cette région, ou latéralisation franche du bilan) ;
   *  `hemi` est déplié en tous les systèmes du côté. */
  const SIDE_OF = { L: ['L'], R: ['R'], B: ['L', 'R'] };
  function examLocSites(x) {
    const out = [],
      LS = (x && x.locSide) || {};
    for (const k of (x && x.loc) || []) {
      const own = LS[k] || (x.side === 'L' || x.side === 'R' ? x.side : ''),
        sides = SIDE_OF[own] || ['L', 'R'];
      if (k === 'hemi') for (const s of Object.keys(V.systems)) out.push({ k: s, sides, own: !!own, hemi: true });
      else if (V.systems[k]) out.push({ k, sides, own: !!own });
    }
    return out;
  }
  /** côté suivant d'une région dans la localisation d'un bilan : gauche → droite → bilatéral → gauche */
  function examLocSideCycle(x, k) {
    const LS = x.locSide || (x.locSide = {}),
      now = LS[k] || (x.side === 'L' || x.side === 'R' || x.side === 'B' ? x.side : '');
    LS[k] = { L: 'R', R: 'B', B: 'L' }[now] || 'L';
    return LS[k];
  }
  /** forme rangée de la localisation (normalize) : systèmes connus ou `hemi`, côtés propres des seules régions gardées */
  function normalizeExamLoc(x) {
    x.loc = (Array.isArray(x.loc) ? x.loc : []).filter(k => V.systems[k] || k === 'hemi');
    const LS = x.locSide && typeof x.locSide === 'object' ? x.locSide : {},
      keep = {};
    for (const k of x.loc) if (SIDE_OF[LS[k]]) keep[k] = LS[k];
    if (Object.keys(keep).length) x.locSide = keep;
    else delete x.locSide;
  }
  function examLocSuggest(x) {
    const T = [x && x.conclusion, x && x.text, ...Object.values((x && x.domains) || {})]
      .filter(Boolean)
      .join(' . ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (!T.trim()) return [];
    const out = LOC_WORDS.filter(([, re]) => re.test(T)).map(([k]) => k);
    // « temporal », « frontal », « pariétal » sans précision : système latéral, seulement si rien de plus précis n'a été trouvé
    if (!out.some(k => /temporal/.test(k)) && /temporal/.test(T)) out.push('lateral_temporal');
    if (!out.some(k => /frontal|premotor/.test(k)) && /\bfrontal/.test(T)) out.push('prefrontal_lateral');
    if (!out.some(k => /parietal|posterior/.test(k)) && /parietal/.test(T)) out.push('parietal_lateral');
    const r = Object.keys(V.systems).filter(k => out.includes(k));
    if (/hemispher/.test(T)) r.push('hemi');
    return r;
  }

  Object.assign(S, {
    addStaffNote,
    notesFor,
    deckFamily,
    deckSkeleton,
    DECK_PAGES,
    DECK_USUAL,
    deckMissing,
    deckApplySkeleton,
    addHypothesis,
    hypothesisLineages,
    latestHypotheses,
    addDecision,
    EEG_SYS,
    eegMapSystems,
    networkRank,
    examLocSuggest,
    examLocSites,
    examLocSideCycle,
    normalizeExamLoc,
  });
  Object.assign(K, {
    eegSysOf,
    eegSidesOf,
    LOC_WORDS,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
