/* EpiScope — store.js : modèle du dossier patient (parcours pré-chirurgical), sans dépendance au DOM.
 *
 *   Patient ─┬─ Exploration (phase 1 vidéo-EEG scalp, SEEG 1, SEEG 2…) ─┬─ Séance d'enregistrement ── Crise ── signes
 *            │                                                         └─ implantation (électrodes), stimulations,
 *            │                                                            thermocoagulations, quantifications
 *            ├─ Imagerie (T1, FLAIR, PET, CT… datées, avec leur temps : pré-op, post-implantation, post-thermo, post-op)
 *            ├─ Anatomie patient (dérivés : segmentation, surfaces, parcellation VEP, transformations)
 *            ├─ Lésions
 *            ├─ Réunions (staffs) ── hypothèses versionnées (lignée, version, remplace…) ── décisions
 *            ├─ Procédures (chirurgie, thermocoagulation, laser, neuromodulation) ── devenir (Engel, ILAE)
 *            └─ Journal (qui a fait quoi, quand)
 *
 * Le dossier est un objet JSON unique (dossier.json) ; les fichiers lourds (NIfTI, maillages) sont rangés à côté
 * (imaging/, derivatives/) et référencés par chemin relatif. La crise ouverte dans l'espace de travail est un
 * « état » (format historique des cas EpiScope v1) construit par toWorkspace et réécrit par fromWorkspace.
 *
 * Refonte, étape 4 : ce fichier garde le noyau (vocabulaires, création, normalisation et conversions, requêtes, espace de
 * travail, portées de modification, journal) ; le reste est rangé par domaine dans src/store/*.js, sous la même API
 * SV.Store (docs/V4.md, « Refonte propre, étape 4 »). Les fonctions des parties appelées d'ici passent par fwd.          */
(function (factory) {
  const G = typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {});
  factory(G);
  (G._factories = G._factories || {}).store = factory;
})(function (SV) {
  'use strict';
  const SCHEMA = 3; // v2.0.0 : plus de séances (crises rattachées à leur exploration, ou au dossier : crises rapportées)
  const now = () => new Date().toISOString();
  const today = () => new Date().toISOString().slice(0, 10);
  let _seq = 0;
  /** identifiant triable dans le temps (base 36) + aléa */
  const uid = p =>
    (p || '') +
    Date.now().toString(36) +
    (_seq++ % 1296).toString(36).padStart(2, '0') +
    Math.random().toString(36).slice(2, 6);
  const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
  // fonction rangée dans une partie src/store/*.js, liée à l'appel (parties chargées après ce fichier, dans n'importe quel ordre)
  const fwd = n =>
    function () {
      const S = SV.Store,
        o = n in S ? S : S._k;
      return o[n].apply(this, arguments);
    };
  const bindRec = fwd('bindRec'),
    clockAbs = fwd('clockAbs'),
    eiSetSeizures = fwd('eiSetSeizures'),
    isoMs = fwd('isoMs'); // clock.js
  const displayName = fwd('displayName'),
    newDev = fwd('newDev'),
    newIdentity = fwd('newIdentity'),
    newPathway = fwd('newPathway'),
    newResection = fwd('newResection'),
    subjectLabel = fwd('subjectLabel'); // identity.js
  const recordOf = fwd('recordOf'); // view.js
  const normalizeAnatomies = fwd('normalizeAnatomies'); // anatomies.js
  const discard = fwd('discard'),
    ensureCodes = fwd('ensureCodes'),
    relinkElectrodes = fwd('relinkElectrodes'); // trash.js
  const ensureProject = fwd('ensureProject'), // implant.js
    completePlanDocs = fwd('completePlanDocs'); // implant.js
  const mniGrade = fwd('mniGrade'),
    mniMethod = fwd('mniMethod'),
    normalizeRegs = fwd('normalizeRegs'),
    regVersions = fwd('regVersions'); // imaging.js
  const normalizeResearch = fwd('normalizeResearch'); // research.js
  const completeSource = fwd('completeSource'),
    computations = fwd('computations'),
    settleResults = fwd('settleResults'); // results.js
  const normalizeInter = fwd('normalizeInter'); // inter.js
  const normalizeExamLoc = fwd('normalizeExamLoc'); // staff.js
  const onsetView = fwd('onsetView'),
    siteParse = fwd('siteParse'); // reading.js
  const completePeriod = fwd('completePeriod'),
    periodRangeText = fwd('periodRangeText'),
    periodText = fwd('periodText'); // periods.js
  const normalizeLectures = fwd('normalizeLectures'),
    completeLectureSeizure = fwd('completeLectureSeizure'); // lectures.js
  const completeStim = fwd('completeStim'),
    when = fwd('when'),
    whenOf = fwd('whenOf'),
    whenText = fwd('whenText'); // dates.js

  // ---------------------------------------------------------------- vocabulaires
  const V = {
    exploration: { phase1: 'Phase 1 · vidéo-EEG scalp', seeg: 'SEEG', other: 'Autre exploration' },
    explorationShort: { phase1: 'Phase 1', seeg: 'SEEG', other: 'Exploration' },
    /** v2.0.0 : contexte d'une exploration « autre » (préréglages du menu + Étape) */
    explorationContext: { '': 'autre exploration', ambu: 'EEG ambulatoire', postop: 'post-opératoire' },
    explorationStatus: { planned: 'programmée', ongoing: 'en cours', done: 'terminée' },
    sex: { '': '—', F: 'F', M: 'M' },
    handedness: { '': '—', R: 'droitier', L: 'gaucher', A: 'ambidextre' },
    dominance: { L: 'gauche', R: 'droite', B: 'bilatérale', '?': 'inconnue' },
    dominanceMethod: { '': '—', presumed: 'présumée', fmri: 'IRMf', wada: 'Wada', stim: 'stimulation', meg: 'MEG' },
    etiology: {
      '': '—',
      structural: 'structurelle',
      genetic: 'génétique',
      infectious: 'infectieuse',
      metabolic: 'métabolique',
      immune: 'auto-immune',
      unknown: 'inconnue',
    },
    mri: { '': '—', lesional: 'lésionnelle', negative: 'IRM négative', equivocal: 'douteuse' },
    habitual: { yes: 'habituelle', no: 'non habituelle', '?': '?' },
    // audit P34 : crise clinique ou décharge électrique seule (sz.clinical ; absent = non précisé)
    szClinical: { clinical: 'crise clinique', subclinical: 'décharge infraclinique' },
    ilaeOnset: { focal: 'focale', generalized: 'généralisée', unknown: 'début inconnu', unclassified: 'non classée' },
    consciousness: {
      preserved: 'conscience préservée',
      impaired: 'conscience altérée',
      unknown: 'conscience inconnue',
    },
    vigilance: { '': '—', wake: 'veille', sleep: 'sommeil' },
    modality: {
      T1: 'T1',
      T1c: 'T1 injecté',
      T2: 'T2',
      FLAIR: 'FLAIR',
      PET: 'TEP-FDG',
      SPECT: 'TEMP',
      CT: 'Scanner (CT)',
      other: 'Autre',
    },
    timepoint: {
      preop: 'pré-opératoire',
      postimplant: 'post-implantation',
      postthermo: 'post-thermocoagulation',
      postop: 'post-opératoire',
      followup: 'suivi',
    },
    lesionType: {
      FCD: 'dysplasie corticale focale',
      HS: 'sclérose hippocampique',
      cavernoma: 'cavernome',
      LEAT: 'tumeur (LEAT, DNET, gangliogliome…)',
      tumor: 'autre tumeur',
      gliosis: 'gliose / cicatrice',
      PMG: 'polymicrogyrie',
      heterotopia: 'hétérotopie',
      encephalocele: 'encéphalocèle',
      hamartoma: 'hamartome',
      other: 'autre',
    },
    lesionSource: {
      radiology: 'compte rendu radiologique',
      manual: 'saisie manuelle',
      atlas: 'marquée sur l’atlas',
      MELD: 'MELD',
      MAP: 'MAP',
      histology: 'histologie',
    },
    confidence: { low: 'faible', medium: 'moyenne', high: 'élevée' },
    confidenceText: { low: 'confiance faible', medium: 'confiance moyenne', high: 'confiance élevée' },
    meeting: {
      post_phase1: 'staff après phase 1',
      post_seeg: 'staff après SEEG',
      post_surgery: 'staff après chirurgie',
      other: 'autre staff',
    },
    hypStatus: {
      proposed: 'proposée',
      testing: 'en cours de test',
      confirmed: 'confirmée',
      refuted: 'réfutée',
      revised: 'révisée',
      abandoned: 'abandonnée',
    },
    decision: {
      seeg: 'SEEG',
      seeg2: 'deuxième SEEG',
      rftc: 'thermocoagulation SEEG',
      surgery: 'chirurgie',
      litt: 'thermothérapie laser',
      neuromod: 'neuromodulation (VNS, DBS, RNS)',
      imaging: 'imagerie complémentaire',
      workup: 'autre bilan',
      medical: 'traitement médical',
      none: 'pas de chirurgie',
    },
    decisionStatus: { proposed: 'proposée', planned: 'programmée', done: 'réalisée', cancelled: 'annulée' },
    implantStatus: { proposed: 'schéma proposé', planned: 'implantation prévue', real: 'implantation réelle' },
    thermoStatus: { planned: 'planifiée', validated: 'validée', done: 'réalisée', rejected: 'contre-indiquée' },
    /** bilans datés (dossier › Bilans) */
    /** systèmes anatomo-fonctionnels (lignes du tableau de concordance du staff, localisation d'un bilan) */
    systems: {
      mesial_temporal: 'temporal mésial',
      lateral_temporal: 'temporal latéral',
      basal_temporal: 'temporal basal',
      insulo_opercular: 'insulo-operculaire',
      orbitofrontal: 'orbitofrontal',
      prefrontal_mesial: 'préfrontal mésial / cingulaire ant.',
      prefrontal_lateral: 'préfrontal latéral',
      premotor: 'prémoteur / AMS',
      central: 'central (rolandique)',
      parietal_lateral: 'pariétal latéral',
      posterior_medial: 'pariétal médian / cingulaire post.',
      occipital: 'occipital',
    },
    exam: {
      veeg: 'vidéo-EEG',
      mri: 'IRM',
      pet: 'TEP',
      spect: 'TEMP (SPECT)',
      meg: 'MEG / EEG-HR',
      fmri: 'IRMf',
      wada: 'Test de Wada',
      neuropsy: 'Neuropsychologie',
      psy: 'Psychiatrie',
      other: 'Autre',
    }, // « EEG de scalp » (eeg) fondu dans vidéo-EEG (v4.4)
    langDom: { '': '—', L: 'gauche', R: 'droite', B: 'bilatérale', A: 'atypique' },
    neuroDomains: [
      ['efficiency', 'efficience globale'],
      ['language', 'langage'],
      ['memory', 'mémoire'],
      ['executive', 'fonctions exécutives'],
      ['attention', 'attention'],
      ['visuospatial', 'fonctions visuo-spatiales'],
      ['other', 'autres'],
    ],
    /** antécédents (oui / non + précision), d'après le modèle de présentation des cas chirurgicaux */
    antecedents: [
      ['family', 'antécédent familial d’épilepsie'],
      ['pregnancy', 'grossesse pathologique'],
      ['perinatal', 'complications périnatales'],
      ['febrile', 'convulsions fébriles'],
      ['headInjury', 'traumatisme crânien significatif'],
      ['infection', 'méningite / encéphalite'],
      ['status', 'état de mal'],
    ],
    /** étiologies (ILAE 2017) : plusieurs possibles, chacune confirmée ou suspectée */
    etiologyStatus: { confirmed: 'confirmée', suspected: 'suspectée' },
    /** arbre généalogique : liens au cas index, symboles (remplissage), sexe */
    pedRel: {
      father: 'père',
      mother: 'mère',
      sibling: 'frère / sœur',
      child: 'enfant',
      gpPat: 'grand-parent paternel',
      gpMat: 'grand-parent maternel',
      unclePat: 'oncle / tante paternel',
      uncleMat: 'oncle / tante maternel',
      cousinPat: 'cousin(e) paternel',
      cousinMat: 'cousin(e) maternel',
      other: 'autre apparenté',
    },
    pedStatus: {
      none: 'non atteint',
      affected: 'atteint',
      carrier: 'porteur (hétérozygote)',
      suspected: 'atteinte possible',
      unknown: 'statut inconnu',
    },
    /** ROI annotées sur l'imagerie */
    roiKind: { sphere: 'sphère', arrow: 'flèche' },
    // capture : moment par rapport aux crises (« critique / intercritique ») et type d'élément (modalité), indépendants
    galleryKind: {
      '': '—',
      interictal: 'intercritique',
      ictal: 'critique',
      stim: 'stimulation',
      postictal: 'post-critique',
      sleep: 'sommeil / physiologique',
      artefact: 'artefact',
      other: 'autre',
    },
    galleryMod: {
      eeg: 'EEG',
      seeg: 'SEEG',
      imaging: 'imagerie',
      video: 'vidéo d’enregistrement',
      familyvideo: 'vidéo familiale',
      photo: 'photo',
      document: 'document',
      other: 'autre',
    },
    seegRole: { onset: 'début', early: 'propagation précoce', late: 'propagation tardive' },
    seegPattern: {
      '': '—',
      lvfa: 'activité rapide de bas voltage',
      preictal_spikes: 'pointes pré-critiques puis activité rapide',
      rhythmic_spikes: 'pointes rythmiques',
      slow: 'décharge lente / rythmique thêta-delta',
      dc: 'DC-shift + activité rapide',
      suppression: 'aplatissement (suppression)',
      other: 'autre',
    },
    vigil: { '': '', V: 'veille', S: 'sommeil', VS: 'veille et sommeil' },
    procedure: {
      resection: 'résection / corticectomie',
      lobectomy: 'lobectomie',
      rftc: 'thermocoagulation SEEG',
      litt: 'thermothérapie laser',
      neuromod: 'neuromodulation',
      disconnection: 'déconnexion',
      other: 'autre',
    },
    engel: {
      IA: 'IA',
      IB: 'IB',
      IC: 'IC',
      ID: 'ID',
      IIA: 'IIA',
      IIB: 'IIB',
      IIC: 'IIC',
      IID: 'IID',
      IIIA: 'IIIA',
      IIIB: 'IIIB',
      IVA: 'IVA',
      IVB: 'IVB',
      IVC: 'IVC',
    },
    ilaeOutcome: { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6' },
    /** aide-mémoire : classification d'Engel (Engel et al. 1993) */
    engelMemo: [
      [
        'I',
        'Libre de crises invalidantes',
        [
          ['IA', 'complètement libre de crises depuis l’intervention'],
          ['IB', 'crises partielles simples non invalidantes (auras) seulement'],
          [
            'IC',
            'quelques crises invalidantes après l’intervention, mais libre de crises invalidantes depuis au moins 2 ans',
          ],
          ['ID', 'crises généralisées uniquement à l’arrêt des antiépileptiques'],
        ],
      ],
      [
        'II',
        'Crises invalidantes rares (« presque libre »)',
        [
          ['IIA', 'initialement libre de crises invalidantes, crises rares actuellement'],
          ['IIB', 'crises invalidantes rares depuis l’intervention'],
          ['IIC', 'crises invalidantes plus que rares après l’intervention, mais rares depuis au moins 2 ans'],
          ['IID', 'crises nocturnes seulement'],
        ],
      ],
      [
        'III',
        'Amélioration notable',
        [
          ['IIIA', 'réduction notable des crises'],
          ['IIIB', 'intervalles libres prolongés, plus de la moitié du suivi et au moins 2 ans'],
        ],
      ],
      [
        'IV',
        'Pas d’amélioration notable',
        [
          ['IVA', 'réduction significative des crises'],
          ['IVB', 'pas de changement appréciable'],
          ['IVC', 'aggravation'],
        ],
      ],
    ],
    /** v2.1.0 — histologie en vocabulaire fermé (plusieurs codes possibles : double pathologie), texte libre à côté.
     *  FCD : classification ILAE 2022 (Najm et al., Epilepsia 2022 ; types I–III de 2011, mMCD, MOGHE) ; sclérose
     *  hippocampique : ILAE 2013 (Blümcke et al.) ; tumeurs épileptogènes (LEAT) : OMS 2021 (CNS5). Codes stables, libellés
     *  traduisibles : une requête porte sur le code. */
    histology: [
      [
        'fcd',
        'dysplasie corticale focale (ILAE 2022)',
        [
          ['fcd1a', 'FCD Ia'],
          ['fcd1b', 'FCD Ib'],
          ['fcd1c', 'FCD Ic'],
          ['fcd2a', 'FCD IIa'],
          ['fcd2b', 'FCD IIb'],
          ['fcd3a', 'FCD IIIa (avec sclérose hippocampique)'],
          ['fcd3b', 'FCD IIIb (avec tumeur)'],
          ['fcd3c', 'FCD IIIc (avec malformation vasculaire)'],
          ['fcd3d', 'FCD IIId (avec lésion acquise précoce)'],
          ['fcd3ns', 'FCD III sans précision'],
          ['fcdns', 'FCD sans précision'],
          ['mmcd', 'mMCD (malformation corticale légère)'],
          ['moghe', 'MOGHE (malformation légère avec hyperplasie oligodendrogliale)'],
        ],
      ],
      [
        'hs',
        'sclérose hippocampique (ILAE 2013)',
        [
          ['hs1', 'HS ILAE type 1'],
          ['hs2', 'HS ILAE type 2'],
          ['hs3', 'HS ILAE type 3'],
          ['hsns', 'HS sans précision du type'],
          ['gliosisOnly', 'gliose seule, sans sclérose'],
        ],
      ],
      [
        'leat',
        'tumeur épileptogène (LEAT, OMS 2021)',
        [
          ['gg', 'gangliogliome'],
          ['dnet', 'tumeur neuroépithéliale dysembryoplasique (DNET)'],
          ['ag', 'gliome angiocentrique'],
          ['plnty', 'PLNTY'],
          ['mvnt', 'tumeur neuronale multinodulaire et vacuolisante (MVNT)'],
          ['pxa', 'xanthoastrocytome pléomorphe'],
          ['myb', 'astrocytome diffus MYB / MYBL1 (dont isomorphe)'],
          ['pgnt', 'tumeur glioneuronale papillaire'],
          ['leatns', 'autre LEAT'],
        ],
      ],
      [
        'other',
        'autres',
        [
          ['cavernoma', 'cavernome'],
          ['avm', 'malformation artério-veineuse'],
          ['tuber', 'tuber cortical (sclérose tubéreuse)'],
          ['hh', 'hamartome hypothalamique'],
          ['pmg', 'polymicrogyrie'],
          ['heterotopia', 'hétérotopie'],
          ['scar', 'cicatrice gliale (traumatique, vasculaire, infectieuse)'],
          ['rasmussen', 'encéphalite de Rasmussen'],
          ['encephalitis', 'autre encéphalite'],
          ['sws', 'angiomatose de Sturge-Weber'],
          ['tumor', 'autre tumeur'],
          ['normal', 'pas de lésion identifiée'],
          ['nonContributive', 'prélèvement non contributif'],
        ],
      ],
    ],
    /** v2.1.0 — comorbidités développementales (pédiatrie), à côté du texte libre : '' = non renseigné, 'no', 'yes' ;
     *  déficience intellectuelle : sévérité DSM-5 au choix */
    devComorb: [
      ['id', 'déficience intellectuelle', 'DI'],
      ['asd', 'trouble du spectre de l’autisme', 'TSA'],
      ['spasms', 'spasmes infantiles (antécédent)', 'spasmes'],
      ['language', 'retard de langage', 'langage'],
      ['behavior', 'troubles graves du comportement', 'comportement'],
    ],
    devValue: { '': 'non renseigné', no: 'non', yes: 'oui' },
    /** grands domaines du développement (mêmes clés que les acquisitions de growth.js) et évolution entre deux cotations */
    devDomains: {
      gross: 'motricité globale',
      fine: 'motricité fine',
      lang: 'langage',
      social: 'socialisation, relation',
      cog: 'cognition, autonomie',
    },
    // retour du 15 déc. (soir) : évolution calculée entre deux évaluations (corrigeable) — rattrape / ralentit : le quotient de
    // développement monte / baisse nettement ; stagne : presque rien d'acquis entre les deux ; régresse : perte d'acquis
    devTrend: {
      '': '—',
      up: 'progresse',
      catchup: 'rattrape',
      slow: 'ralentit',
      flat: 'stagne',
      down: 'régresse',
    },
    /** niveau de développement dit sans âge de développement chiffré (QD indicatif, milieu de la classe) */
    devLevel: {
      '': '—',
      norm: 'à l’âge',
      mild: 'retard léger',
      moderate: 'retard modéré',
      severe: 'retard sévère',
      profound: 'retard profond',
    },
    /** nature d'une évaluation datée du développement */
    devSource: { '': '—', consult: 'consultation', bilan: 'bilan', scale: 'échelle' },
    idSeverity: {
      yes: 'oui, sévérité non précisée',
      mild: 'légère',
      moderate: 'moyenne',
      severe: 'sévère',
      profound: 'profonde',
    },
    /** v2.1.0 — statut final du parcours, explicite (une requête ne le déduit plus des décisions) */
    pathwayStatus: {
      '': 'non renseigné',
      evaluation: 'en attente / en cours d’évaluation',
      operated: 'opéré',
      declined: 'récusé',
      lost: 'perdu de vue',
    },
    declineReason: {
      noEz: 'pas d’hypothèse localisatrice',
      multifocal: 'épilepsie multifocale ou bilatérale',
      eloquent: 'zone épileptogène en région fonctionnelle',
      risk: 'rapport bénéfice / risque défavorable',
      comorbid: 'comorbidité ou contre-indication',
      refusal: 'refus du patient ou de la famille',
      improved: 'amélioration ou rémission',
      other: 'autre motif',
    },
    /** v2.1.0 — contacts dans la résection : origine de l'appartenance */
    resectHow: { manual: 'à la main', cavity: 'cavité segmentée' },
    /** aide-mémoire : classification ILAE du devenir (Wieser et al. 2001), en jours de crise par an */
    ilaeMemo: [
      ['1', 'libre de crises, sans aura'],
      ['2', 'auras seulement, aucune autre crise'],
      ['3', '1 à 3 jours de crise par an, ± auras'],
      ['4', '4 jours de crise par an jusqu’à 50 % de réduction des jours de crise initiaux, ± auras'],
      ['5', 'moins de 50 % de réduction à 100 % d’augmentation des jours de crise initiaux, ± auras'],
      ['6', 'plus de 100 % d’augmentation des jours de crise initiaux, ± auras'],
    ],
  };

  // ---------------------------------------------------------------- création
  function newDossier(p) {
    const d = {
      format: 'episcope-dossier',
      schema: SCHEMA,
      minReader: '2.0.0',
      id: uid('P'),
      created: now(),
      updated: now(),
      revision: 0,
      patient: Object.assign(
        {
          pseudo: '',
          sex: '',
          birthYear: '',
          birthMonth: '',
          handedness: '',
          dominant: 'L',
          dominanceMethod: '',
          onsetAge: '',
          etiology: '',
          etiologies: [],
          etiologyDetail: '',
          mri: '',
          frequency: '',
          aeds: '',
          history: '',
          notes: '',
          clin: newClin(),
          dev: newDev(),
        },
        p || {}
      ),
      explorations: [],
      seizures: [],
      imaging: [],
      anatomy: null,
      lesions: [],
      meetings: [],
      hypotheses: [],
      decisions: [],
      procedures: [],
      outcomes: [],
      exams: [],
      gallery: [],
      aedHistory: [],
      rois: [],
      sliceViews: {},
      settings: { anatomy: 'template' },
      ui: {},
      journal: [],
      trash: [],
      results: [],
      counters: { sz: 0, stim: 0, tc: 0 },
      subject: null,
      identity: newIdentity(),
      staffNotes: [],
      syncLinks: [],
      pathway: newPathway(),
      templateSpace: TEMPLATE_SPACE,
    };
    return d;
  }
  // ---------------------------------------------------------------- espace du gabarit (v3.0.0)
  /** gabarit d'EpiScope depuis la v3.0.0 : MNI ICBM 152 NLin 2009b asymétrique (coordonnées « gabarit » et MNI des exports) ;
   *  avant : fsaverage (tkrRAS = MNI305). */
  const TEMPLATE_SPACE = 'MNI152NLin2009bAsym';
  /** MNI305 → MNI152 (matrice publiée par FreeSurfer, « CoordinateSystems ») : passage des coordonnées de l'ancien gabarit */
  const MNI305_TO_MNI152 = [
    1.0022, 0.0071, -0.0177, 0.0528, -0.0146, 0.999, 0.0027, -1.5519, 0.0129, 0.0094, 1.0027, -1.2012, 0, 0, 0, 1,
  ];
  const mulA = (A, B) => {
    const C = new Array(16).fill(0);
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) C[4 * r + c] += A[4 * r + k] * B[4 * k + c];
    return C;
  };
  const applyA = (T, p) =>
    [0, 1, 2].map(r => +(T[4 * r] * p[0] + T[4 * r + 1] * p[1] + T[4 * r + 2] * p[2] + T[4 * r + 3]).toFixed(3));
  const isPt = p => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(v => typeof v === 'number' && isFinite(v));
  /** v3.2.0 : intervention la plus récente qui porte des régions cibles ou une cavité segmentée (calques des coupes) */
  function lastSurgery(d) {
    return (
      ((d && d.procedures) || [])
        .filter(p => (p.regions || []).length || (p.resection && p.resection.cavity && p.resection.cavity.imagingId))
        .slice()
        .sort(sortDate)
        .pop() || null
    );
  }
  /** v3.2.0 : jeux de valeurs (Analyses) rattachés à une crise : rangement de la crise dans chaque tracé (rec.sz[crise] :
   *  quantIds, ei.quantId) et jeux qui portent la crise (q.seizureId) → Set des identifiants */
  function seizureQuantIds(d, szId) {
    const out = new Set();
    if (!d || !szId) return out;
    for (const ex of d.explorations || []) {
      for (const r of ex.recordings || []) {
        const s = r && r.sz && r.sz[szId];
        if (!s) continue;
        for (const v of Object.values(s.quantIds || {})) if (v) out.add(v);
        if (s.ei && s.ei.quantId) out.add(s.ei.quantId);
      }
      for (const q of ex.quant || []) if (q && q.seizureId === szId) out.add(q.id);
    }
    return out;
  }
  /** gabarit pédiatrique de l'âge le plus proche (centre de la tranche) parmi list [{ageMin, ageMax, off}] ; null à partir de
   *  18,5 ans (fin des tranches NIHPD) ou sans âge : gabarit adulte MNI 2009b directement */
  function nearestAgeTemplate(list, age) {
    if (age == null || age === '' || !isFinite(+age)) return null;
    const a = +age,
      L = (list || []).filter(t => !t.off && isFinite(t.ageMin) && isFinite(t.ageMax));
    if (!L.length || a >= Math.max(...L.map(t => t.ageMax))) return null;
    let best = null,
      bd = Infinity;
    for (const t of L) {
      const dd = Math.abs(a - (t.ageMin + t.ageMax) / 2);
      if (dd < bd - 1e-9) {
        bd = dd;
        best = t;
      }
    }
    return best;
  }
  /** dossier d'avant la v3.0.0 (sans templateSpace) : coordonnées du gabarit portées de MNI305 vers MNI 2009b —
   *  transformation patient → gabarit (affine) et vers MNI (étape affine ajoutée en fin de chaîne), cibles et sorties des
   *  électrodes du schéma (dessinées sur le gabarit). Les régions figées des plots (VEP) ne dépendent pas de l'espace. */
  function migrateTemplate(d) {
    const R = { anatomy: 0, mni: 0, electrodes: 0 },
      M = MNI305_TO_MNI152,
      an = d.anatomy;
    if (an && Array.isArray(an.toTemplate) && an.toTemplate.length === 16) {
      an.toTemplate = mulA(M, an.toTemplate).map(v => +v.toFixed(6));
      R.anatomy = 1;
    }
    if (an && an.mni && Array.isArray(an.mni.steps) && an.mni.steps.length) {
      an.mni.steps.push({ kind: 'affine', T: M.slice() });
      an.mni.target = TEMPLATE_SPACE;
      an.mni.migrated = 'MNI305';
      R.mni = 1;
    } else if (an && an.mni) an.mni.target = TEMPLATE_SPACE;
    if (an) an.templateSpace = TEMPLATE_SPACE;
    for (const ex of d.explorations || [])
      for (const e of ex.electrodes || []) {
        let k = 0;
        for (const f of ['target', 'exit'])
          if (isPt(e[f])) {
            e[f] = applyA(M, e[f]);
            k = 1;
          }
        R.electrodes += k;
      }
    d.templateSpace = TEMPLATE_SPACE;
    return R;
  }
  /** « DUPONT Jeanne Marie » ou « Jeanne DUPONT » → { lastName, firstName } : mots en capitales = nom ; sinon premier mot = nom */
  function parseName(s) {
    const w = String(s || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!w.length) return { lastName: '', firstName: '' };
    const caps = w.filter(x => x.length > 1 && x === x.toUpperCase() && /\p{L}/u.test(x));
    if (caps.length && caps.length < w.length)
      return { lastName: caps.join(' '), firstName: w.filter(x => !caps.includes(x)).join(' ') };
    return { lastName: w[0], firstName: w.slice(1).join(' ') };
  }
  /** histoire clinique structurée (modèle de RCP / de présentation des cas chirurgicaux) */
  function newClin() {
    const ant = {};
    for (const [k] of V.antecedents) ant[k] = { v: '', text: '' };
    return {
      antecedents: ant,
      antecedentsText: '',
      familyLeftHanded: '',
      lifestyle: '',
      epilepsyHistory: '',
      onsetMode: '',
      seizureTypes: '',
      duration: '',
      subjective: '',
      objective: '',
      contact: '',
      postictal: '',
      timing: '',
      triggers: '',
      fbtcs: '',
      longestFree: '',
      intolerances: '',
      neuroExam: '',
      comorbidities: '',
      edinburgh: '',
      pointingR: '',
      pointingL: '',
      eye: '',
      examHistory: [],
      devMarks: [],
      comorbHistory: [],
      freqHistory: [],
      // ligne v4 : ces champs étaient créés par l'écran à sa première ouverture ; le modèle les crée (regarder n'écrit rien)
      milestones: {},
      devEvals: [],
      devTrack: [],
      anthro: [],
      devNotes: '',
      birth: {
        gaWeeks: '',
        gaDays: '',
        mode: '',
        weight: '',
        length: '',
        hc: '',
        apgar: '',
        neonatal: '',
        notes: '',
        infection: { v: '', text: '' },
        obstetric: { v: '', text: '' },
      },
      pedigree: {
        v: 3,
        persons: [
          { id: 'proband', proband: true, gen: 0, x: 0, sex: 'U', status: 'none', count: 1, label: '', notes: '' },
        ],
        links: [],
        notes: '',
      },
    };
  }
  /** complète un dossier lu sur disque (champs ajoutés par les versions ultérieures) */
  // ---------------------------------------------------------------- migration schéma 2 → 3 (v2.0.0) : plus de séances
  /** crises rattachées à l'exploration de leur séance (date de la séance reprise si la crise n'en a pas) ; notes et fichiers
   *  des séances versés dans les notes de l'exploration, datés ; corbeille convertie ; rien n'est perdu. Idempotente.
   *  Renvoie un rapport { sessions, seizures, notes, orphans, trash, changed } (essai à blanc : appeler sur une copie). */
  function migrate3(d) {
    const R = { sessions: 0, seizures: 0, notes: 0, orphans: 0, trash: 0, changed: false };
    const S0 = Array.isArray(d.sessions) ? d.sessions : [],
      M = new Map(S0.map(s => [s.id, s]));
    const inSes = it => it && it.loc && it.loc.list === 'sessions',
      topSz = it => it && it.loc && it.loc.list === 'seizures' && !it.loc.id;
    for (const e of d.trash || [])
      for (const it of e.items || [])
        if (inSes(it) && !it.loc.id && it.obj && !M.has(it.obj.id)) M.set(it.obj.id, it.obj);
    const fmt = s => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
      return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
    };
    const fix = sz => {
      if (!sz || !('sessionId' in sz)) return false;
      const ses = M.get(sz.sessionId);
      if (ses && ses.explorationId && (d.explorations || []).some(e => e.id === ses.explorationId))
        sz.explorationId = ses.explorationId;
      else {
        sz.explorationId = sz.explorationId || null;
        R.orphans++;
      }
      if (!sz.datetime && ses && ses.date) sz.datetime = ses.date;
      delete sz.sessionId;
      return true;
    };
    for (const sz of d.seizures || []) if (fix(sz)) R.seizures++;
    for (const s of S0) {
      R.sessions++;
      const ex = (d.explorations || []).find(e => e.id === s.explorationId);
      if (!ex) continue;
      const files = (s.files || []).map(f => (f && f.name) || f).filter(Boolean),
        txt = [String(s.notes || '').trim(), files.length ? 'fichiers : ' + files.join(', ') : '']
          .filter(Boolean)
          .join(' — ');
      if (txt) {
        ex.notes = [
          String(ex.notes || '').trim(),
          `[${s.label || 'Séance'}${s.date ? ' du ' + fmt(s.date) : ''}] ${txt}`,
        ]
          .filter(Boolean)
          .join('\n');
        R.notes++;
      }
    }
    for (const e of d.trash || []) {
      let ch = false;
      const n0 = (e.items || []).length;
      e.items = (e.items || []).filter(it => !inSes(it));
      if (e.items.length !== n0) ch = true;
      for (const it of e.items) if (topSz(it) && fix(it.obj)) ch = true;
      if (Array.isArray(e.patches)) {
        const p0 = e.patches.length;
        e.patches = e.patches.filter(p => p.list !== 'sessions');
        if (e.patches.length !== p0) ch = true;
      }
      if (ch) R.trash++;
    }
    if ('sessions' in d) {
      delete d.sessions;
      R.changed = true;
    }
    if (R.seizures || R.notes || R.trash) R.changed = true;
    if ((d.schema || 0) < 3) {
      d.schema = 3;
      R.changed = true;
    }
    if (R.changed) {
      d.minReader = '2.0.0';
    }
    return R;
  }
  function normalize(d) {
    if (!d || d.format !== 'episcope-dossier') throw new Error('ce fichier n’est pas un dossier EpiScope');
    const oldSpace = !d.templateSpace,
      base = newDossier();
    for (const k of Object.keys(base)) if (d[k] == null) d[k] = base[k];
    d.patient = Object.assign(base.patient, d.patient);
    const c0 = newClin();
    d.patient.clin = Object.assign(c0, d.patient.clin || {});
    d.patient.clin.antecedents = Object.assign(newClin().antecedents, d.patient.clin.antecedents || {});
    migrateClin(d.patient);
    for (const x of d.exams || []) {
      x.imagingIds = x.imagingIds || [];
      x.attachments = x.attachments || [];
      if (x.kind === 'eeg') x.kind = 'veeg';
      normalizeExamLoc(x);
    } // l'EEG de scalp est un vidéo-EEG
    d.rois = d.rois || [];
    for (const im of d.imaging || []) {
      normalizeRegs(im);
      im.modalityName = cleanModalityName(im.modalityName);
    } // v3.6.0 : versions de recalage ; nom libre de l'image (créé par le modèle)
    d.sliceViews = d.sliceViews && typeof d.sliceViews === 'object' ? d.sliceViews : {};
    for (const k of Object.keys(d.sliceViews)) {
      const v = d.sliceViews[k];
      if (!v || typeof v !== 'object') {
        delete d.sliceViews[k];
        continue;
      }
      delete v.elec;
      delete v.elecK;
      delete v.pair;
    } // réglages d'affichage seulement
    for (const ex of d.explorations) {
      for (const k of ['electrodes', 'stims', 'thermo', 'quant']) ex[k] = ex[k] || [];
      (ex.recordings || []).forEach(bindRec);
      ex.eeg = ex.eeg || {};
      if (ex.eeg.map) for (const k of EEG_MAP_KEYS) ex.eeg.map[k] = ex.eeg.map[k] || {};
      ex.context = ex.kind === 'other' ? ex.context || '' : '';
      if (ex.kind === 'seeg') {
        ex.implant = Object.assign(
          { adopted: null, by: '', showReal: true, showPlan: false, compare: null },
          ex.implant || {}
        );
        ex.inter = normalizeInter(ex.inter);
        ex.elecNotes = ex.elecNotes || {};
        ex.report = ex.report || {};
        ex.recordings = Array.isArray(ex.recordings) ? ex.recordings : [];
      }
    }
    {
      const R = migrate3(d);
      if (R.changed && (R.sessions || R.seizures)) {
        d._snap = d._snap || 'migrate';
        d._migrated = R;
        log(
          d,
          'edit',
          'dossier',
          d.id,
          `format 2.0 — séances fondues dans leur exploration : ${R.sessions} ; crises rattachées : ${R.seizures}${R.orphans ? ` ; crises rapportées (séance sans exploration) : ${R.orphans}` : ''}`
        );
      }
    }
    for (const ex of d.explorations) completeExploration(ex);
    {
      const seegIds = new Set(d.explorations.filter(e => e.kind === 'seeg').map(e => e.id));
      for (const sz of d.seizures)
        if (seegIds.has(sz.explorationId)) {
          if (!sz.seeg || typeof sz.seeg !== 'object') sz.seeg = { onset: {} };
          if (!sz.seeg.onset) sz.seeg.onset = {};
        } else if (sz.explorationId) {
          if (!sz.scalp || typeof sz.scalp !== 'object') sz.scalp = { onset: {} };
          if (!sz.scalp.onset || typeof sz.scalp.onset !== 'object') sz.scalp.onset = {};
        }
    } // crise de scalp : début sur les électrodes du 10-20
    normalizeLectures(d); // types de crises, foyers, périodes datées, éléments représentatifs (lectures.js)
    {
      const C = d.patient.clin,
        c1 = newClin();
      if (!C.birth || typeof C.birth !== 'object') C.birth = {};
      for (const k of Object.keys(c1.birth))
        if (C.birth[k] == null || (typeof c1.birth[k] === 'object' && typeof C.birth[k] !== 'object'))
          C.birth[k] = c1.birth[k];
      if (
        C.pedigree &&
        C.pedigree.v === 3 &&
        Array.isArray(C.pedigree.persons) &&
        !C.pedigree.persons.some(q => q.id === 'proband')
      )
        C.pedigree.persons.unshift(c1.pedigree.persons[0]);
    }
    for (const sz of d.seizures) {
      sz.events = sz.events || [];
      sz.params = sz.params || {};
      if (sz.explorationId === undefined) sz.explorationId = null;
      if (sz.origin === undefined) sz.origin = sz.explorationId ? '' : 'reported';
      if (sz.clinical && !V.szClinical[sz.clinical]) sz.clinical = '';
      if (sz.t0Abs != null && typeof sz.t0Abs !== 'string') delete sz.t0Abs; // heure réelle du premier signe (calage)
    }
    for (const m of d.meetings) {
      m.galleryIds = m.galleryIds || [];
      completeMeeting(m);
      m.snapshots = Array.isArray(m.snapshots) ? m.snapshots : [];
    } // v1.1.0 : surcouche du diaporama, instantanés (staff_deck.js)
    // v4.5 : « vidéo », « vidéo familiale », « image, document » deviennent des types d'élément (modalité)
    for (const g of d.gallery || []) {
      if (['video', 'familyvideo', 'image'].includes(g.kind)) {
        g.modality = g.modality || (g.kind === 'image' ? 'document' : g.kind);
        g.kind = '';
      }
      if (!(g.kind in V.galleryKind)) g.kind = 'other';
    }
    for (const o of d.outcomes)
      if (o.monthsManual == null)
        o.monthsManual = o.months !== '' && o.months != null && !(o.procedureId && byId(d.procedures, o.procedureId));
    d.settings = Object.assign({ anatomy: 'template' }, d.settings);
    d.ui = d.ui || {};
    d.trash = Array.isArray(d.trash) ? d.trash : [];
    d.results = Array.isArray(d.results) ? d.results : [];
    normalizeAnatomies(d); // ligne v4 : bibliothèque d'anatomies (une en service, les autres gardées)
    d.identity = Object.assign(newIdentity(), d.identity || {});
    if (d.subject && !d.subject.label) d.subject = null;
    d.staffNotes = Array.isArray(d.staffNotes) ? d.staffNotes : [];
    d.syncLinks = Array.isArray(d.syncLinks) ? d.syncLinks : [];
    normalizeResearch(d);
    eiSetSeizures(d);
    ensureCodes(d); // ligne v4 : codes lisibles des crises, stimulations, thermocoagulations
    for (const ex of d.explorations || []) {
      for (const x of ex.stims || []) completeStim(x);
      for (const x of ex.thermo || []) if (x && x.entered === undefined) x.entered = '';
    } // ligne v4 : gestes datés (thermocoagulation d'avant : saisie non datée)
    relinkElectrodes(d); // ligne v4 : stimulation ou thermocoagulation dont l'électrode a changé d'identifiant, rattachée par son nom
    if (oldSpace) {
      const R = migrateTemplate(d);
      if (R.anatomy || R.mni || R.electrodes) {
        d._snap = d._snap || 'migrate';
        log(
          d,
          'edit',
          'dossier',
          d.id,
          `gabarit 3.0 (MNI 2009b) : coordonnées du gabarit portées de MNI305 vers MNI 2009b${R.anatomy ? ' — transformation patient → gabarit' : ''}${R.mni ? ' — transformation vers MNI' : ''}${R.electrodes ? ` — ${R.electrodes} électrode${R.electrodes > 1 ? 's' : ''} du schéma` : ''}`
        );
      }
    }
    // notes de page saisies avec la première version de l'édition du staff → commentaires accrochés à la page
    for (const m of d.meetings || []) {
      const it = m.deck && m.deck.items;
      if (!it) continue;
      for (const [k, v] of Object.entries(it))
        if (v && v.note) {
          d.staffNotes.push({
            id: uid('N'),
            target: 'page:' + k,
            meetingId: m.id,
            text: v.note,
            at: m.updated || now(),
            by: '',
          });
          delete v.note;
        }
    }
    // v1.1.0 : jeux d'Analyses enregistrés avant la provenance → résultat « antérieur » (valeurs gardées, origine inconnue)
    if (SV.Prov)
      for (const ex of d.explorations)
        for (const q of ex.quant || [])
          if (!q.resultId && q.values && Object.keys(q.values).length) {
            const r = SV.Prov.legacy(q, ex);
            d.results.push(r);
            q.resultId = r.id;
          }
    for (const g of d.gallery || []) if (g.keep == null) g.keep = false; // ligne v4 : capture retenue pour la synthèse
    for (const g of d.gallery || []) if (g.src && g.src.recId && !g.src.polarity) g.src.polarity = 'posup-legacy'; // v1.0.1 : pages de tracé capturées avant la correction de polarité (positif en haut)
    return d;
  }
  /** histoire clinique v3 : « autre antécédent » → texte libre ; examen, comorbidités et fréquence des crises datés ;
   *  étiologies multiples (P.etiologies), P.etiology gardé = la première (compatibilité) */
  function migrateClin(P) {
    const C = P.clin,
      o = C.antecedents.other;
    if (o) {
      if (o.text || o.v === 'yes') C.antecedentsText = [C.antecedentsText, o.text].filter(Boolean).join('\n');
      delete C.antecedents.other;
    }
    for (const [k, h] of [
      ['neuroExam', 'examHistory'],
      ['comorbidities', 'comorbHistory'],
    ]) {
      C[h] = C[h] || [];
      if (C[k] && !C[h].length) {
        C[h].push({ id: uid('H'), date: '', text: C[k] });
        C[k] = '';
      }
    }
    C.freqHistory = C.freqHistory || [];
    if (P.frequency && !C.freqHistory.length) C.freqHistory.push({ id: uid('H'), date: '', text: P.frequency });
    C.pedigree = Object.assign({ persons: [], notes: '' }, C.pedigree || {});
    if (!Array.isArray(P.etiologies)) P.etiologies = P.etiology ? [{ k: P.etiology, status: 'confirmed' }] : [];
    syncPatient(P);
  }
  /** champs dérivés : fréquence actuelle (entrée la plus récente), étiologie principale */
  function syncPatient(P) {
    const C = P.clin || {},
      F = (C.freqHistory || [])
        .filter(f => f.text)
        .slice()
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))),
      cur = F[F.length - 1];
    P.frequency = cur ? cur.text : '';
    P.frequencyDate = cur ? cur.date || '' : '';
    const E = P.etiologies || [];
    P.etiology = (E.find(e => e.status !== 'suspected') || E[0] || {}).k || '';
  }
  /** étiologies en clair : « structurelle + génétique (suspectée) » */
  /** v5.1 — âge aux premières crises : nombre + unité (jours, mois, ans ; défaut ans) → « 3 mois », « 1 jour », « 4 ans » ('' si vide) */
  const ONSET_UNIT = { d: ['jour', 'jours'], m: ['mois', 'mois'], y: ['an', 'ans'] };
  function onsetText(P) {
    const v = P && P.onsetAge;
    if (v === '' || v == null || isNaN(+v)) return '';
    const u = ONSET_UNIT[P.onsetAgeUnit] || ONSET_UNIT.y,
      n = +v;
    return String(n).replace('.', ',') + ' ' + (n >= 2 ? u[1] : u[0]);
  }
  /** âge aux premières crises en années (calculs, cohorte) */
  function onsetYears(P) {
    const v = P && P.onsetAge;
    if (v === '' || v == null || isNaN(+v)) return null;
    return P.onsetAgeUnit === 'd' ? +v / 365.25 : P.onsetAgeUnit === 'm' ? +v / 12 : +v;
  }
  function etiologyText(P) {
    const E = P.etiologies || (P.etiology ? [{ k: P.etiology }] : []);
    const t = E.map(e => (V.etiology[e.k] || e.k) + (e.status === 'suspected' ? ' (suspectée)' : '')).join(' + ');
    return [t, P.etiologyDetail].filter(Boolean).join(' — ');
  }
  /** date partielle « 2019 », « 2019-05 » ou « 2019-05-12 » → texte */
  function fmtPartial(s) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
    if (!m) return String(s);
    return m[3] ? `${m[3]}/${m[2]}/${m[1]}` : m[2] ? `${m[2]}/${m[1]}` : m[1];
  }
  /** âge (années) à une date, d'après l'année (et le mois) de naissance */
  function ageAt(P, date) {
    if (!P.birthYear) return null;
    const d = date ? new Date(String(date).length <= 10 ? String(date).slice(0, 10) + 'T12:00:00' : date) : new Date();
    if (isNaN(d)) return null;
    let a = d.getFullYear() - +P.birthYear;
    if (P.birthMonth && d.getMonth() + 1 < +P.birthMonth) a--;
    return a;
  }
  /** thermocoagulation : statut (les entrées antérieures au suivi des étapes sont des thermocoagulations réalisées) */
  /** planifiée (jaune) → validée par le chirurgien, une à une (vert) → réalisée (rouge) ; ou contre-indiquée, récusée avec
   *  sa raison (gris) */
  const THERMO_ORDER = ['planned', 'validated', 'done', 'rejected'];
  const THERMO_COL = {
    planned: [242, 193, 78],
    validated: [80, 190, 105],
    done: [225, 45, 55],
    rejected: [140, 146, 160],
  };
  const thermoStatusOf = t =>
    !t ? 'done' : t.status === 'skipped' ? 'rejected' : THERMO_ORDER.includes(t.status) ? t.status : 'done';
  function addRoi(d, o) {
    const r = Object.assign(
      {
        id: uid('R'),
        kind: 'sphere',
        p: [0, 0, 0],
        r: 5,
        label: 'ROI',
        color: '#ff5ad1',
        visible: true,
        notes: '',
        date: today(),
        by: '',
      },
      o || {}
    );
    (d.rois = d.rois || []).push(r);
    log(d, 'add', 'roi', r.id, r.label);
    return r;
  }
  /** v1.0.1 : avertissement pour une page de tracé capturée avec l'ancienne polarité (positif en haut) */
  const polarityNote = g =>
    g && g.src && /^posup/.test(g.src.polarity || '')
      ? 'polarité inversée : positif en haut' +
        (g.src.polarity === 'posup-legacy' ? ' (capture antérieure à la version 1.0.1)' : '')
      : '';
  const byId = (list, id) => list.find(x => x.id === id) || null;
  const sortDate = (a, b) =>
    String(a.date || a.start || a.datetime || '').localeCompare(String(b.date || b.start || b.datetime || '')) ||
    String(a.id).localeCompare(String(b.id));

  /** ligne v4 : champs d'une exploration que les écrans créaient à leur première ouverture (types de crises, zones du
   *  compte rendu SEEG, projet d'implantation) ; créés ici, à la création et à la lecture */
  /** champs du compte rendu EEG de scalp (ligne v4 : créés par le modèle ; regarder un écran ne les crée plus) */
  function completeEeg(E) {
    E.act = Object.assign(
      {
        sli: '',
        sliSpectrum: false,
        sliFreq: {},
        sliText: '',
        hv: '',
        hvMin: '',
        hvText: '',
        other: [],
        otherText: '',
      },
      E.act || {}
    );
    E.events = Object.assign({ pnes: '', pnesText: '', other: [], otherText: '' }, E.events || {});
    E.map = Object.assign(
      { spikesW: {}, spikesS: {}, slowW: {}, slowS: {}, ictal: {}, spikes: {}, slow: {} },
      E.map || {}
    );
    return E;
  }
  function completeExploration(ex) {
    if (!Array.isArray(ex.szTypes)) ex.szTypes = [];
    if (!Array.isArray(ex.recordings)) ex.recordings = [];
    if (!ex.params || typeof ex.params !== 'object') ex.params = {};
    if (ex.anchorId === undefined) ex.anchorId = null;
    if (ex.kind === 'seeg' && !Array.isArray(ex.locVersions)) ex.locVersions = [];
    if (ex.kind === 'seeg' && !Array.isArray(ex.derivedSets)) ex.derivedSets = [];
    if (!Array.isArray(ex.periods)) ex.periods = [];
    ex.periods.forEach(completePeriod); /* plages intercritiques : objets de l'exploration */
    if (!Array.isArray(ex.esi)) ex.esi = [];
    ex.esi.forEach(completeSource); /* lot 4i : jeux de sources créés par le modèle */ // lot 5b : versions gardées de la localisation   // ligne v4 (lot 5a) : IRM d'ancrage choisie ; null = proposée (anchorOf)
    // compte rendu EEG d'une exploration de scalp : épreuves d'activation, événements, cartes 10-20 (créés ici, plus à l'affichage)
    if (ex.kind !== 'seeg') completeEeg(ex.eeg && typeof ex.eeg === 'object' ? ex.eeg : (ex.eeg = {}));
    if (ex.kind === 'seeg') {
      ex.report = ex.report || {};
      if (!Array.isArray(ex.report.ezRegions)) ex.report.ezRegions = [];
      if (!Array.isArray(ex.report.propRegions)) ex.report.propRegions = [];
      ensureProject(ex);
      completePlanDocs(ex); /* schéma prévu joint (image, PDF) : store/implant.js */
    }
    return ex;
  }
  /** ligne v4 : surcouche du diaporama et emplacements des captures d'un staff, créés avec lui */
  function completeMeeting(m) {
    if (!m.deck || typeof m.deck !== 'object') m.deck = {};
    if (!m.deck.items || typeof m.deck.items !== 'object') m.deck.items = {};
    if (!Array.isArray(m.deck.custom)) m.deck.custom = [];
    if (!m.gallerySlots || typeof m.gallerySlots !== 'object') m.gallerySlots = {};
    return m;
  }
  function addExploration(d, o) {
    o = o || {};
    const kind = o.kind || 'phase1',
      ctx = kind === 'other' ? o.context || '' : '',
      rank = d.explorations.filter(e => e.kind === kind && (e.context || '') === ctx).length + 1;
    const ex = Object.assign(
      {
        id: uid('E'),
        kind,
        rank,
        label:
          kind === 'seeg'
            ? 'SEEG ' + rank
            : kind === 'phase1'
              ? rank > 1
                ? 'Phase 1 (' + rank + ')'
                : 'Phase 1'
              : 'Exploration ' + rank,
        start: today(),
        end: '',
        center: '',
        status: 'ongoing',
        notes: '',
        entryHypothesisIds: [],
        electrodes: [],
        stims: [],
        thermo: [],
        quant: [],
        ctImageId: null,
        eeg: {},
      },
      o
    );
    if (kind === 'seeg') {
      ex.inter = normalizeInter(ex.inter);
      ex.elecNotes = ex.elecNotes || {};
    }
    completeExploration(ex);
    ex.context = ctx;
    if (!o.label)
      ex.label =
        kind === 'seeg'
          ? 'SEEG ' + ex.rank
          : ctx === 'ambu'
            ? 'EEG ambulatoire' + (rank > 1 ? ' (' + rank + ')' : '')
            : ctx === 'postop'
              ? 'Vidéo-EEG post-opératoire' + (rank > 1 ? ' (' + rank + ')' : '')
              : ex.label;
    d.explorations.push(ex);
    log(d, 'add', 'exploration', ex.id, ex.label);
    return ex;
  }
  /** v2.0.0 : crise rattachée directement à une exploration (explorationId), ou au dossier (explorationId null : crise
   *  rapportée — vidéo familiale, témoignage, autre centre — rattachable plus tard à une exploration, voir moveSeizure) */
  function addSeizure(d, explorationId, o) {
    const ex = explorationId ? byId(d.explorations, explorationId) : null;
    if (explorationId && !ex) throw new Error('exploration inconnue');
    const n = (ex ? seizuresOfExploration(d, ex.id) : reportedAll(d)).length + 1;
    const sz = Object.assign(
      {
        id: uid('C'),
        explorationId: ex ? ex.id : null,
        origin: ex ? '' : 'reported',
        label: ex ? 'Crise ' + n : 'Crise rapportée ' + n,
        datetime: (o && o.datetime) || (ex && ex.start) || '',
        habitual: '?',
        ilae: null,
        eeg_onset: null,
        seizure_end: null,
        vigilance: '',
        trigger: '',
        eegOnsetText: '',
        events: [],
        params: {},
        views: null,
        notes: '',
        source: 'manual',
        created: now(),
      },
      o || {}
    );
    if (ex && ex.kind === 'seeg' && !sz.seeg) sz.seeg = { onset: {} };
    if (ex && ex.kind !== 'seeg' && !sz.scalp) sz.scalp = { onset: {} }; // ligne v4 : créé avec la crise, plus par l'onglet
    completeLectureSeizure(sz, !!(ex && ex.kind !== 'seeg'));
    d.seizures.push(sz);
    ensureCodes(d);
    log(d, 'add', 'seizure', sz.id, sz.label);
    return sz;
  }
  /** v5 — titres « Crise n » renumérotés dans l'ordre chronologique (date et heure) de l'exploration ; les titres libres sont
   *  gardés. Renvoie le nombre de crises renommées. */
  function renumberSeizures(d, explorationId) {
    const list = seizuresOfExploration(d, explorationId);
    let n = 0,
      k = 0;
    for (const sz of list) {
      k++;
      if (/^Crise \d+$/.test(String(sz.label || '').trim()) && sz.label !== 'Crise ' + k) {
        sz.label = 'Crise ' + k;
        n++;
      }
    }
    return n;
  }
  // versions de recalage créées avec l'image (normalizeRegs) : les lire ensuite (regVersions) n'écrit rien au dossier
  function addImaging(d, o) {
    const im = Object.assign(
      {
        id: uid('I'),
        modality: 'T1',
        modalityName: '',
        timepoint: 'preop',
        date: '',
        label: '',
        file: '',
        bytes: 0,
        dims: null,
        pixdim: null,
        ref: false,
        coreg: null,
        notes: '',
        added: now(),
      },
      o || {}
    );
    im.modalityName = cleanModalityName(im.modalityName);
    normalizeRegs(im);
    d.imaging.push(im);
    log(d, 'add', 'imaging', im.id, modalityText(im) + ' ' + (im.date || ''));
    return im;
  }
  /** Nom libre d'une image (`im.modalityName`) : « ASL », « TEP-DOPA », « DTI faisceau pyramidal »… affiché partout à la place du
   *  libellé de la modalité. La modalité (`im.modality`, liste fermée) continue de décider des outils : une TEP-DOPA rangée en TEP
   *  garde le recalage, la correction et l'asymétrie d'une TEP ; ce que l'application ne connaît pas se range en « Autre » avec son nom.
   *  modalityText(im) → nom à afficher ; modalityNames(d) → noms déjà donnés dans le dossier, puis noms usuels (suggestions) ;
   *  setImagingField(im, champ, valeur) : pose modality / modalityName / timepoint / date et refait le libellé de l'image s'il
   *  était celui que l'application avait composé ; modalityGuess(nom de fichier) → { modality, modalityName } pour les séquences
   *  connues par leur nom (jamais le nom du fichier lui-même). */
  const MODALITY_NAMES = [
    'ASL',
    'TEP-DOPA',
    'TEP-FET',
    'TEP-MET',
    'DTI',
    'DTI faisceau pyramidal',
    'DTI radiations optiques',
    'DTI faisceau arqué',
    'IRMf langage',
    'IRMf motricité',
    'SWI',
    'T2*',
    'DIR',
    'MP2RAGE',
    'FLAWS',
    'Angio-IRM',
    'Diffusion (ADC)',
    'Perfusion',
    'Spectroscopie',
  ];
  const cleanModalityName = v =>
    String(v == null ? '' : v)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  const modalityText = im =>
    (im && cleanModalityName(im.modalityName)) || (im && (V.modality[im.modality] || im.modality)) || '';
  function modalityNames(d) {
    const out = [];
    for (const im of (d && d.imaging) || []) {
      const n = cleanModalityName(im.modalityName);
      if (n && !im.derived && !out.includes(n)) out.push(n);
    }
    for (const n of MODALITY_NAMES) if (!out.includes(n)) out.push(n);
    return out;
  }
  const autoImagingLabel = im =>
    [cleanModalityName(im.modalityName) || im.modality || 'image', im.timepoint || '', im.date || '']
      .filter(Boolean)
      .join(' · ');
  function setImagingField(im, field, value) {
    if (!im || !['modality', 'modalityName', 'timepoint', 'date'].includes(field)) return im;
    const auto =
      !im.label ||
      im.label === autoImagingLabel(im) ||
      im.label === [im.modality || 'image', im.timepoint || '', im.date || ''].filter(Boolean).join(' · ');
    im[field] = field === 'modalityName' ? cleanModalityName(value) : value;
    if (auto && !im.derived) im.label = autoImagingLabel(im);
    return im;
  }
  function modalityGuess(name) {
    const n = String(name || '').toLowerCase(),
      has = re => re.test(n),
      B = '(^|[^a-z])',
      E = '([^a-z]|$)';
    const T = [
      [/f?-?dopa/, 'PET', 'TEP-DOPA'],
      [/(^|[^a-z])fet([^a-z]|$)/, 'PET', 'TEP-FET'],
      [/methionine|(^|[^a-z])met([^a-z]|$)/, 'PET', 'TEP-MET'],
      [new RegExp(B + '(p?c?asl)' + E), 'other', 'ASL'],
      [new RegExp(B + '(dti|dwi|tracto|fa|tractography)' + E), 'other', 'DTI'],
      [new RegExp(B + '(adc)' + E), 'other', 'Diffusion (ADC)'],
      [new RegExp(B + '(swi|swan)' + E), 'other', 'SWI'],
      [/t2\*|t2star|(^|[^a-z])gre([^a-z]|$)/, 'other', 'T2*'],
      [new RegExp(B + '(dir)' + E), 'other', 'DIR'],
      [/flaws/, 'other', 'FLAWS'],
      [new RegExp(B + '(bold|fmri|irmf)' + E), 'other', 'IRMf'],
      [new RegExp(B + '(tof|angio|mra)' + E), 'other', 'Angio-IRM'],
      [new RegExp(B + '(perf|dsc)' + E), 'other', 'Perfusion'],
    ];
    for (const [re, modality, modalityName] of T) if (has(re)) return { modality, modalityName };
    return null;
  }
  function addLesion(d, o) {
    const l = Object.assign(
      {
        id: uid('L'),
        label: '',
        type: 'other',
        side: '',
        regions: [],
        source: 'manual',
        confidence: 'medium',
        imagingId: null,
        notes: '',
      },
      o || {}
    );
    d.lesions.push(l);
    log(d, 'add', 'lesion', l.id, l.label || V.lesionType[l.type]);
    return l;
  }
  function addMeeting(d, o) {
    const m = Object.assign(
      {
        id: uid('M'),
        date: today(),
        kind: 'post_phase1',
        explorationId: null,
        participants: '',
        summary: '',
        concordance: { cells: {}, notes: '', columns: null },
        hypothesisIds: [],
        decisionIds: [],
        galleryIds: [],
        conclusion: '',
        status: 'draft',
        created: now(),
      },
      o || {}
    );
    completeMeeting(m);
    d.meetings.push(m);
    log(d, 'add', 'meeting', m.id, V.meeting[m.kind] + ' ' + m.date);
    return m;
  }
  function addProcedure(d, o) {
    const p = Object.assign(
      {
        id: uid('R'),
        type: 'resection',
        template: '',
        date: today(),
        side: '',
        target: '',
        regions: [],
        extent: {},
        histology: '',
        histologyCodes: [],
        resection: newResection(),
        complications: '',
        notes: '',
        decisionId: null,
        volumeId: null,
      },
      o || {}
    );
    d.procedures.push(p);
    log(d, 'add', 'procedure', p.id, V.procedure[p.type]);
    return p;
  }
  function addOutcome(d, o) {
    const x = Object.assign(
      {
        id: uid('O'),
        date: today(),
        months: '',
        monthsManual: false,
        procedureId: null,
        engel: '',
        ilae: '',
        aeds: '',
        notes: '',
      },
      o || {}
    );
    d.outcomes.push(x);
    log(d, 'add', 'outcome', x.id, 'Engel ' + (x.engel || '?'));
    return x;
  }
  function addExam(d, o) {
    const x = Object.assign(
      {
        id: uid('X'),
        kind: 'veeg',
        date: today(),
        title: '',
        text: '',
        conclusion: '',
        side: '',
        loc: [],
        domains: {},
        explorationId: null,
        imagingIds: [],
        attachments: [],
        added: now(),
      },
      o || {}
    );
    (d.exams = d.exams || []).push(x);
    log(d, 'add', 'exam', x.id, (V.exam[x.kind] || x.kind) + ' ' + (x.date || ''));
    return x;
  }
  /** capture d'écran d'un tracé (galerie) : fichier rangé dans gallery/<id>.<ext> */
  /** type d'élément d'une capture : choisi, sinon déduit (vidéo, examen d'imagerie lié, exploration SEEG, EEG par défaut) */
  function galleryModOf(d, g) {
    if (g.modality && V.galleryMod[g.modality]) return g.modality;
    if (/^video\//.test(g.mime || '')) return 'video';
    const x = g.examId && (d.exams || []).find(e => e.id === g.examId);
    if (x && ['mri', 'pet', 'spect', 'meg', 'fmri'].includes(x.kind)) return 'imaging';
    if (x && ['neuropsy', 'psy', 'wada', 'other'].includes(x.kind)) return 'document';
    const ex = g.explorationId && d.explorations.find(e => e.id === g.explorationId);
    return ex && ex.kind === 'seeg' ? 'seeg' : 'eeg';
  }
  function addGalleryItem(d, o) {
    const g = Object.assign(
      {
        id: uid('G'),
        file: '',
        mime: 'image/png',
        w: 0,
        h: 0,
        explorationId: null,
        seizureId: null,
        kind: 'interictal',
        title: '',
        notes: '',
        vigilance: '',
        annotations: [],
        keep: false,
        date: today(),
        added: now(),
        by: '',
      },
      o || {}
    );
    (d.gallery = d.gallery || []).push(g);
    log(d, 'add', 'gallery', g.id, g.title || 'capture');
    return g;
  }
  function addAed(d, o) {
    const a = Object.assign({ id: uid('A'), date: '', text: '', effect: '' }, o || {});
    (d.aedHistory = d.aedHistory || []).push(a);
    return a;
  }
  /** traitement en cours à une date (audit P32 : « Traitement à l'admission » d'une exploration repris du dossier) : le
   *  traitement actuel s'il a commencé avant (ou sans date de début), sinon la dernière ligne de l'historique commencée
   *  avant et pas finie ; renvoie { text, since, from: 'current' | 'history' } ou null. Dates partielles comparées en
   *  texte (« 2024 » ≤ « 2024-03 » ≤ « 2024-03-15 »). */
  function treatmentAt(d, date) {
    const P = (d && d.patient) || {},
      at = String(date || '').slice(0, 10),
      before = x => !x || !at || String(x) <= at;
    if (String(P.aeds || '').trim() && before(P.aedsSince))
      return { text: P.aeds.trim(), since: P.aedsSince || '', from: 'current' };
    const L = (d.aedHistory || [])
      .filter(a => String(a.text || '').trim() && a.date && before(a.date) && !(a.end && at && String(a.end) < at))
      .sort(sortDate);
    const a = L.pop();
    return a ? { text: a.text.trim(), since: a.date, from: 'history' } : null;
  }
  /** procédure de référence d'un suivi : celle choisie, sinon la dernière procédure datée avant le suivi */
  function outcomeProcedure(d, o) {
    const p = o.procedureId ? byId(d.procedures, o.procedureId) : null;
    if (p) return p;
    return (
      d.procedures
        .filter(x => x.date && (!o.date || String(x.date) <= String(o.date)))
        .sort(sortDate)
        .pop() || null
    );
  }
  /** recul d'un suivi (mois) calculé de la date de la procédure à celle du suivi ; une valeur saisie à la main prime */
  function outcomeMonthsAuto(d, o) {
    const p = outcomeProcedure(d, o);
    if (!p || !p.date || !o.date) return '';
    const m = (Date.parse(o.date) - Date.parse(p.date)) / (30.4375 * 864e5);
    return isFinite(m) && m >= 0 ? Math.round(m * 10) / 10 : '';
  }
  function outcomeMonths(d, o) {
    return o.monthsManual && o.months !== '' && o.months != null ? +o.months : outcomeMonthsAuto(d, o);
  }

  // ---------------------------------------------------------------- lot 5b : écart prévu / réalisé, versions de la localisation
  const v3 = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len: a => Math.hypot(a[0], a[1], a[2]),
  };
  const isP3 = p => Array.isArray(p) && p.length === 3 && p.every(v => typeof v === 'number' && isFinite(v));

  // ---------------------------------------------------------------- requêtes
  /** explorations dans l'ordre du parcours : date de début ; une exploration pas encore datée (SEEG programmée) vient juste
   *  après le staff qui l'a décidée, sinon en dernier — jamais avant les explorations datées */
  const explorationsSorted = d => {
    const key = ex => {
      if (ex.start) return String(ex.start);
      const dec = (d.decisions || []).find(x => x.createdExplorationId === ex.id),
        m = dec && (d.meetings || []).find(y => y.id === dec.meetingId);
      return m && m.date ? String(m.date) + '~' : '9999';
    };
    return d.explorations
      .slice()
      .sort((a, b) => key(a).localeCompare(key(b)) || String(a.id).localeCompare(String(b.id)));
  };
  const bySzTime = (a, b) =>
    String(a.datetime || '').localeCompare(String(b.datetime || '')) ||
    String(a.created || a.id).localeCompare(String(b.created || b.id));
  /** crises d'une exploration, dans l'ordre chronologique */
  const seizuresOfExploration = (d, explorationId) =>
    d.seizures.filter(z => z.explorationId === explorationId).sort(bySzTime);
  /** crises rapportées non rattachées (hors exploration : vidéo familiale, témoignage…) */
  const reportedSeizures = d => d.seizures.filter(z => !z.explorationId).sort(bySzTime);
  /** toutes les crises saisies comme rapportées, rattachées depuis à une exploration ou non (carte du dossier) */
  const reportedAll = d => d.seizures.filter(z => z.origin === 'reported' || !z.explorationId).sort(bySzTime);
  /** cartes 10-20 de l'EEG de scalp (ex.eeg.map) : intercritique en veille (W) et au sommeil (S), début des crises ;
   *  « spikes » et « slow » (avant 2.0.0) = vigilance non précisée, gardés tels quels jusqu'à ce qu'on les range */
  const EEG_MAP_KEYS = ['spikesW', 'spikesS', 'slowW', 'slowS', 'ictal'];
  /** vue d'ensemble d'une exploration (frise) : jours, tracés et crises placés en heure murale ISO
   *  → { t0, t1, days: [{ day, n }], recs: [{ id, title, kind, t0, t1, vigil }], seizures: [{ id, label, t, habitual, events }] } */
  function explorationOverview(d, ex) {
    const recs = (ex.recordings || []).map(r => {
      const a = r.clock && r.clock.start ? clockAbs(r.clock, 0) : null,
        b = a && r.duration ? clockAbs(r.clock, r.duration) : null;
      return {
        id: r.id,
        title: r.title || '',
        kind: r.kind || '',
        vigil: r.vigil || '',
        t0: a,
        t1: b || a,
        duration: r.duration || 0,
      };
    });
    const szs = seizuresOfExploration(d, ex.id).map(z => ({
      id: z.id,
      label: z.label,
      t: z.onsetAbs || (/T\d{2}:\d{2}/.test(z.datetime || '') ? String(z.datetime).slice(0, 16) + ':00' : ''),
      date: String(z.datetime || '').slice(0, 10),
      habitual: z.habitual,
      events: (z.events || []).length,
    }));
    // période : début (et fin) de l'exploration, sinon les tracés ; une crise à plus de 3 jours de la période (crise rapportée
    // rattachée, faute de frappe…) n'étire pas la frise : elle est rendue dans « outside »
    const D = s => (/^\d{4}-\d{2}-\d{2}/.test(s || '') ? String(s).slice(0, 10) : null),
      szT = z => z.t || (D(z.date) ? z.date + 'T12:00:00' : '');
    const rs = []
      .concat(
        recs.map(r => r.t0),
        recs.map(r => r.t1)
      )
      .filter(Boolean)
      .map(x => String(x).slice(0, 19))
      .sort();
    let a = D(ex.start) || (rs[0] && rs[0].slice(0, 10)) || null,
      b = D(ex.end) || (rs.length ? rs[rs.length - 1].slice(0, 10) : null);
    const near = (t, lo, hi) => {
      const x = Date.parse(t.slice(0, 10) + 'T00:00:00Z');
      return x >= Date.parse(lo + 'T00:00:00Z') - 3 * 864e5 && x <= Date.parse(hi + 'T00:00:00Z') + 3 * 864e5;
    };
    if (!a) {
      const zs = szs.map(szT).filter(Boolean).sort();
      a = zs[0] ? zs[0].slice(0, 10) : null;
    }
    if (a && (!b || b < a)) b = a;
    const outside = [];
    if (a) {
      const hiMax = D(ex.end) ? b : new Date(Date.parse(a + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);
      for (const z of szs) {
        const t = szT(z);
        if (!t) continue;
        if (!near(t, a, hiMax)) {
          outside.push(z.id);
          continue;
        }
        const k = t.slice(0, 10);
        if (k < a) a = k;
        if (k > b) b = k;
      }
      for (const t of rs) {
        const k = t.slice(0, 10);
        if (k < a) a = k;
        if (k > b && near(t, a, hiMax)) b = k;
      }
    }
    const t0 = a ? a + 'T00:00:00' : null,
      t1 = b ? b + 'T23:59:59' : null;
    const days = [];
    if (t0 && t1) {
      const D0 = Date.parse(a + 'T00:00:00Z'),
        D1 = Date.parse(b + 'T00:00:00Z'),
        J0 = D(ex.start) ? Date.parse(D(ex.start) + 'T00:00:00Z') : D0;
      for (let x = D0; x <= D1 && days.length < 60; x += 864e5)
        days.push({ day: new Date(x).toISOString().slice(0, 10), n: Math.round((x - J0) / 864e5) + 1 });
    }
    return { t0, t1, days, recs, seizures: szs.map(z => Object.assign(z, { outside: outside.includes(z.id) })) };
  }
  /** jours d'une exploration (regroupement calculé, à la place des séances) : [{ day: 'AAAA-MM-JJ' | '', n (J1, J2…), seizures }] */
  function seizureDays(d, explorationId) {
    const ex = byId(d.explorations, explorationId),
      L = explorationId ? seizuresOfExploration(d, explorationId) : reportedSeizures(d),
      map = new Map();
    for (const z of L) {
      const k = String(z.datetime || '').slice(0, 10);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(z);
    }
    const t0 = ex && /^\d{4}-\d{2}-\d{2}/.test(ex.start || '') ? Date.parse(ex.start.slice(0, 10)) : null;
    return [...map.entries()]
      .sort((a, b) => (a[0] || '~').localeCompare(b[0] || '~'))
      .map(([day, seizures]) => ({
        day,
        n: t0 != null && day ? Math.round((Date.parse(day) - t0) / 864e5) + 1 : null,
        seizures,
      }));
  }
  /** rattacher une crise à une autre exploration (ou au dossier : null) ; ses tracés et vidéos la suivent par leurs liens */
  function moveSeizure(d, seizureId, explorationId) {
    const sz = byId(d.seizures, seizureId),
      ex = explorationId ? byId(d.explorations, explorationId) : null;
    if (!sz || (explorationId && !ex)) return false;
    if ((sz.explorationId || null) === (ex ? ex.id : null)) return false;
    sz.explorationId = ex ? ex.id : null;
    log(d, 'edit', 'seizure', sz.id, `${sz.label} → ${ex ? ex.label : 'crises rapportées (dossier)'}`);
    return true;
  }
  /** v2.0.0 — crises annotées dans les fichiers des tracés d'une exploration, et ce qu'elles sont dans le dossier :
   *  detect(rec.events) → [{ onset, end, label }] (IEEG.seizureEvents) ; pour chaque début :
   *   state 'linked'    : une crise du tracé a son début marqué à moins de 5 s ;
   *   state 'match'     : une crise de l'exploration est datée à moins de 2 min (heure réelle) → proposer de l'y rattacher ;
   *   state 'duplicate' : même instant (± 5 s) qu'une annotation d'un autre tracé déjà prise (exports qui se recouvrent) ;
   *   state 'free'      : aucune fiche → proposer de la créer (crise quantifiable mais pas encore décrite).
   *  → [{ recId, onset, end, label, abs, state, seizureId }] trié par heure */
  function annotatedSeizures(d, ex, detect) {
    const out = [],
      ms = s => (s ? isoMs(String(s).length === 16 ? s + ':00' : s) : null),
      szs = seizuresOfExploration(d, ex.id);
    const onsetIn = (r, id) => {
      const m = r.seizureId === id ? r.marks : ((r.bySz || {})[id] || {}).marks;
      return m && m.onset != null ? m.onset : null;
    };
    for (const r of ex.recordings || []) {
      const ids = [].concat(
        r.seizureId ? [r.seizureId] : [],
        Object.keys(r.bySz || {}).filter(k => k !== r.seizureId)
      );
      for (const a of detect ? detect(r.events || []) : []) {
        const abs = r.clock ? clockAbs(r.clock, a.onset) : null,
          lk = ids.find(id => {
            const o = onsetIn(r, id);
            return o != null && Math.abs(o - a.onset) <= 5;
          });
        let state = lk ? 'linked' : 'free',
          seizureId = lk || null;
        if (!lk && abs) {
          const A = isoMs(abs),
            z = szs
              .filter(z => {
                const t = ms(z.onsetAbs) || (/T\d{2}:\d{2}/.test(z.datetime || '') ? ms(z.datetime) : null);
                return t != null && Math.abs(t - A) <= 120e3;
              })
              .sort(
                (x, y) => Math.abs(ms(x.onsetAbs || x.datetime) - A) - Math.abs(ms(y.onsetAbs || y.datetime) - A)
              )[0];
          if (z) {
            state = 'match';
            seizureId = z.id;
          }
        }
        out.push({ recId: r.id, onset: a.onset, end: a.end, label: a.label, abs, state, seizureId });
      }
    }
    const ri = id => (ex.recordings || []).findIndex(r => r.id === id);
    out.sort(
      (a, b) =>
        String(a.abs || '~')
          .slice(0, 19)
          .localeCompare(String(b.abs || '~').slice(0, 19)) ||
        ri(a.recId) - ri(b.recId) ||
        a.onset - b.onset
    );
    for (const x of out)
      if (x.state !== 'linked' && x.abs) {
        const A = isoMs(x.abs),
          tw = out.find(
            y =>
              y !== x &&
              y.recId !== x.recId &&
              y.abs &&
              Math.abs(isoMs(y.abs) - A) <= 5e3 &&
              (y.state === 'linked' || out.indexOf(y) < out.indexOf(x))
          );
        if (tw) {
          x.state = 'duplicate';
          x.seizureId = tw.seizureId;
        }
      }
    return out;
  }
  /** tracés d'une exploration qui se recouvrent à l'heure réelle (exports d'une nuit et d'un segment, par exemple)
   *  → [{ a, b, from, to }] (identifiants, heures ISO murales) */
  function recordingOverlaps(ex) {
    const R = (ex.recordings || [])
        .map(r => ({
          id: r.id,
          a: r.clock ? clockAbs(r.clock, 0) : null,
          b: r.clock && r.duration ? clockAbs(r.clock, r.duration) : null,
        }))
        .filter(x => x.a && x.b),
      out = [];
    for (let i = 0; i < R.length; i++)
      for (let j = i + 1; j < R.length; j++) {
        const from = R[i].a > R[j].a ? R[i].a : R[j].a,
          to = R[i].b < R[j].b ? R[i].b : R[j].b;
        if (from < to) out.push({ a: R[i].id, b: R[j].id, from, to });
      }
    return out;
  }
  /** reprendre la sémiologie d'une crise (crises stéréotypées) : signes copiés (nouveaux identifiants, mêmes temps
   *  relatifs), à ajuster ensuite ; la crise cible garde le reste (date, tracé, vidéo). Renvoie le nombre de signes. */
  function copySemiology(d, fromId, toId) {
    const a = byId(d.seizures, fromId),
      b = byId(d.seizures, toId);
    if (!a || !b || a === b) return 0;
    let n = 0;
    b.events = (a.events || []).map(e => Object.assign(clone(e), { id: ++n }));
    for (const k of ['vigilance', 'ilae']) if (!b[k] && a[k]) b[k] = clone(a[k]);
    b.semioFrom = a.id;
    log(d, 'edit', 'seizure', b.id, `${b.label} : sémiologie reprise de ${a.label}`);
    return b.events.length;
  }
  /** contexte de travail des crises rapportées : pseudo-exploration propre au dossier ouvert, jamais enregistrée
   *  (id REPORTED ; pas d'électrodes ni de tracés) — l'espace de travail de la sémiologie fonctionne comme ailleurs */
  const REPORTED = '_rep',
    _rep = new WeakMap();
  const reportedEx = d => {
    let x = _rep.get(d);
    if (!x) {
      x = {
        id: REPORTED,
        kind: 'reported',
        label: 'Crises rapportées',
        start: '',
        electrodes: [],
        stims: [],
        thermo: [],
        quant: [],
        recordings: [],
        params: {},
        views: null,
      };
      _rep.set(d, x);
    }
    return x;
  };
  const exOf = (d, id) => (id === REPORTED ? reportedEx(d) : byId(d.explorations, id));
  function contextOf(d, seizureId) {
    const sz = byId(d.seizures, seizureId);
    if (!sz) return null;
    return { seizure: sz, exploration: (sz.explorationId && byId(d.explorations, sz.explorationId)) || reportedEx(d) };
  }
  /** toutes les crises, dans l'ordre du parcours */
  const allSeizures = d => explorationsSorted(d).flatMap(ex => seizuresOfExploration(d, ex.id));
  const lesionRegions = d => [...new Set(d.lesions.flatMap(l => l.regions || []))];
  const refImaging = d =>
    d.imaging.find(i => i.ref) ||
    d.imaging.find(i => i.modality === 'T1' && i.timepoint === 'preop') ||
    d.imaging.find(i => i.modality === 'T1') ||
    null;

  /** classification ILAE 2025 déduite de la séquence (capture une fois) ; les valeurs saisies à la main priment */
  function deriveIlae(sz, db) {
    const evs = (sz.events || []).slice().sort((a, b) => a.t - b.t),
      signs = evs.map(e => (db && db.signById ? db.signById.get(e.sign_id) : null)).filter(Boolean);
    const ids = new Set(evs.map(e => e.sign_id)),
      ictal = signs.filter(s => s.category !== 'postictal');
    const auto = {
      onset: ids.has('fbtcs') && ictal.length <= 1 ? 'unknown' : ictal.length ? 'focal' : 'unknown',
      consciousness:
        ids.has('loss_of_awareness') || ids.has('behavioral_arrest') || ids.has('confusion')
          ? 'impaired'
          : ictal.some(s => s.subjective)
            ? 'preserved'
            : 'unknown',
      first: ictal[0] ? (ictal[0].subjective ? 'aura' : /^motor/.test(ictal[0].category) ? 'motor' : 'nonmotor') : '',
      fbtc: ids.has('fbtcs'),
    };
    return Object.assign(auto, sz.ilae || {});
  }
  function ilaeText(c) {
    if (!c) return '';
    const parts = [V.ilaeOnset[c.onset] || ''];
    if (c.onset === 'focal' && c.consciousness && c.consciousness !== 'unknown')
      parts.push(V.consciousness[c.consciousness]);
    if (c.fbtc) parts.push('évoluant vers une crise tonico-clonique bilatérale');
    return parts.filter(Boolean).join(', ');
  }

  /** étape du parcours (pour la liste des patients) */
  function stage(d) {
    const ex = explorationsSorted(d),
      last = ex[ex.length - 1],
      proc = d.procedures.slice().sort(sortDate).pop(),
      out = d.outcomes.slice().sort(sortDate).pop();
    const meet = d.meetings.slice().sort(sortDate).pop(),
      W = d.pathway || {};
    if (W.status === 'declined')
      return { key: 'declined', text: 'récusé' + (W.reason ? ' · ' + V.declineReason[W.reason] : '') }; // v2.1.0 : statut explicite
    if (W.status === 'lost') return { key: 'lost', text: 'perdu de vue' };
    if (out) return { key: 'followup', text: 'suivi · Engel ' + (out.engel || '?') };
    if (proc) return { key: 'operated', text: V.procedure[proc.type] + (proc.date ? ' ' + whenText(proc.date) : '') }; // audit P10 : JJ/MM/AAAA
    const pending = d.decisions.filter(x => x.status === 'proposed' || x.status === 'planned').pop();
    if (meet && last && String(meet.date) >= String(last.start || ''))
      return {
        key: 'decided',
        text: pending ? 'décision : ' + V.decision[pending.type] : 'staff ' + whenText(meet.date),
      };
    if (last)
      return {
        key: last.kind,
        text:
          last.label +
          (last.status === 'done' ? ' · à discuter en staff' : ' · ' + V.explorationStatus[last.status || 'ongoing']),
      };
    return { key: 'new', text: 'nouveau dossier' };
  }
  function summary(d) {
    return {
      oldFormat: Array.isArray(d.sessions),
      id: d.id,
      display: displayName(d),
      subject: subjectLabel(d),
      subjectN: d.subject ? d.subject.n : null,
      site: d.subject ? d.subject.site : '',
      pseudo: d.patient.pseudo,
      updated: d.updated,
      revision: d.revision,
      stage: stage(d),
      nExpl: d.explorations.length,
      nSeizures: d.seizures.length,
      nImaging: d.imaging.length,
      anatomy: !!(d.anatomy && d.anatomy.status === 'done'),
    };
  }

  // ---------------------------------------------------------------- journal
  function log(d, action, kind, id, text, user) {
    const j = d.journal || (d.journal = []),
      t = now(),
      last = j[j.length - 1];
    // les modifications successives d'un même objet sont regroupées (10 min)
    if (
      action === 'edit' &&
      last &&
      last.action === 'edit' &&
      last.kind === kind &&
      last.id === id &&
      Date.parse(t) - Date.parse(last.t) < 600000
    ) {
      last.t = t;
      last.n = (last.n || 1) + 1;
      return;
    }
    j.push({ t, user: user || (SV.Store && SV.Store.user) || '', action, kind, id, text: text || '' });
    if (j.length > 2000) j.splice(0, j.length - 2000);
  }

  // ---------------------------------------------------------------- espace de travail « crise » (format des cas v1)
  /** contexte de travail : { seizureId } ou { explorationId } (implantation, stimulations sans crise encore saisie) */
  function resolveCtx(d, ctx) {
    if (ctx && ctx.seizureId) {
      const c = contextOf(d, ctx.seizureId);
      if (c) return c;
    }
    const ex = ctx && ctx.explorationId ? exOf(d, ctx.explorationId) : explorationsSorted(d).pop();
    return ex ? { seizure: null, exploration: ex } : null;
  }
  const snap = (d, sz, ex) =>
    JSON.stringify([
      sz ? [sz.events, sz.eeg_onset, sz.seizure_end, sz.vigilance, sz.label, sz.params] : null,
      ex.electrodes,
      ex.stims,
      ex.thermo,
      ex.quant,
      d.patient.dominant,
      lesionRegions(d),
    ]);
  const _snaps = new Map(); // dernier état connu par contexte (les modifications en place des tableaux restent détectées)
  const _lesBase = new Map(); // lésions transmises à l'espace de travail (pour n'appliquer que ses modifications)
  const snapKey = (d, sz, ex) => d.id + ':' + ex.id + ':' + (sz ? sz.id : '');
  function toWorkspace(d, ctx) {
    if (typeof ctx === 'string') ctx = { seizureId: ctx };
    const c = resolveCtx(d, ctx);
    if (!c) return null;
    const { seizure: sz, exploration: ex } = c;
    _snaps.set(snapKey(d, sz, ex), snap(d, sz, ex));
    _lesBase.set(snapKey(d, sz, ex), lesionRegions(d));
    return {
      version: 1,
      name: sz ? sz.label : '',
      patient: {
        dominant: d.patient.dominant === 'R' ? 'R' : 'L',
        eeg_onset: sz && sz.eeg_onset != null ? sz.eeg_onset : null,
        seizure_end: sz && sz.seizure_end != null ? sz.seizure_end : null,
        state: sz ? sz.vigilance || '' : '',
        lesion: lesionRegions(d),
      },
      events: sz ? sz.events : [],
      params: sz ? sz.params || (sz.params = {}) : ex.params || (ex.params = {}),
      views: sz ? sz.views || null : ex.views || null,
      electrodes: ex.electrodes,
      stims: ex.stims,
      thermo: ex.thermo,
      quant: ex.quant,
    };
  }
  /** réécrit l'état de l'espace de travail dans le dossier ; renvoie { changed, ctx } (ctx mis à jour si une crise a été
   *  créée : premiers signes saisis dans une exploration sans crise) */
  function fromWorkspace(d, ctx, st) {
    if (typeof ctx === 'string') ctx = { seizureId: ctx };
    const c = resolveCtx(d, ctx);
    if (!c || !st) return { changed: false, ctx };
    let { seizure: sz, exploration: ex } = c;
    const before = _snaps.get(snapKey(d, sz, ex));
    if (!sz && st.events && st.events.length) {
      sz = addSeizure(d, ex.id === REPORTED ? null : ex.id, { datetime: today() });
      ctx = { seizureId: sz.id, explorationId: ex.id };
    }
    if (sz) {
      sz.events = st.events || [];
      sz.params = st.params || {};
      sz.views = st.views || sz.views || null;
      sz.eeg_onset = st.patient.eeg_onset == null ? null : st.patient.eeg_onset;
      sz.seizure_end = st.patient.seizure_end == null ? null : st.patient.seizure_end;
      sz.vigilance = st.patient.state || '';
      if (st.name && st.name.trim()) sz.label = st.name.trim();
    } else {
      ex.params = st.params || {};
      ex.views = st.views || null;
    }
    if (JSON.stringify(ex.electrodes || []) !== JSON.stringify(st.electrodes || []))
      ex.implant = Object.assign({}, ex.implant, { updated: now() });
    ex.electrodes = st.electrodes || [];
    ex.stims = st.stims || [];
    ex.thermo = st.thermo || [];
    ex.quant = st.quant || [];
    ensureCodes(d); // ligne v4 : une stimulation ou une thermocoagulation saisie reçoit son code en entrant dans le dossier
    for (const x of ex.stims) completeStim(x);
    for (const x of ex.thermo) if (x && x.entered === undefined) x.entered = now(); // ligne v4 : heure de saisie posée une fois
    relinkElectrodes(d); // ligne v4 : schéma réimporté dans l'espace de travail (nouveaux identifiants) : stimulations rattachées par le nom
    if (st.patient.dominant) d.patient.dominant = st.patient.dominant;
    // lésions marquées sur l'atlas dans l'onglet Origine : seules les additions / retraits faits dans l'espace de travail
    // (par rapport à la liste reçue à l'ouverture) sont appliqués — les lésions saisies ailleurs ne sont pas effacées
    const k0 = snapKey(d, c.seizure, ex),
      base = new Set(_lesBase.get(k0) || []),
      want = new Set(st.patient.lesion || []);
    const added = [...want].filter(r => !base.has(r)),
      removed = [...base].filter(r => !want.has(r));
    if (removed.length) for (const l of d.lesions) l.regions = (l.regions || []).filter(r => !removed.includes(r));
    const have = new Set(lesionRegions(d)),
      add2 = added.filter(r => !have.has(r));
    if (add2.length) {
      let l = d.lesions.find(x => x.source === 'atlas');
      if (!l) l = addLesion(d, { label: 'Lésion marquée sur l’atlas', source: 'atlas', type: 'other' });
      l.regions.push(...add2);
    }
    d.lesions = d.lesions.filter(l => l.regions.length || l.source !== 'atlas');
    st.patient.lesion = lesionRegions(d);
    _lesBase.set(snapKey(d, sz, ex), st.patient.lesion.slice());
    const after = snap(d, sz, ex),
      changed = before !== after;
    _snaps.set(snapKey(d, sz, ex), after);
    if (changed) log(d, 'edit', sz ? 'seizure' : 'exploration', sz ? sz.id : ex.id, sz ? sz.label : ex.label);
    return { changed, ctx };
  }

  /** cas EpiScope v1 (une crise, .json) → nouveau dossier, ou crise ajoutée à un dossier existant (target) */
  function migrateCase(c, target) {
    const isSeeg =
      c.electrodes &&
      c.electrodes.length &&
      ((c.stims && c.stims.length) || (c.thermo && c.thermo.length) || (c.quant && c.quant.length));
    const d =
      target ||
      newDossier({
        pseudo: (c.name || 'Cas importé').replace(/\s+—\s+.*$/, '').slice(0, 60),
        dominant: (c.patient && c.patient.dominant) || 'L',
      });
    let ex = target ? d.explorations.filter(e => e.kind === (isSeeg ? 'seeg' : 'phase1')).pop() : null;
    if (!ex)
      ex = addExploration(d, {
        kind: isSeeg ? 'seeg' : 'phase1',
        start: (c.saved || '').slice(0, 10) || today(),
        status: 'done',
      });
    if (c.electrodes && c.electrodes.length && !ex.electrodes.length) ex.electrodes = c.electrodes;
    for (const k of ['stims', 'thermo', 'quant']) if (c[k] && c[k].length) ex[k] = ex[k].concat(c[k]);
    const sz = addSeizure(d, ex.id, {
      datetime: ex.start,
      label: c.name || undefined,
      events: c.events || [],
      params: c.params || {},
      views: c.views || null,
      eeg_onset: c.patient ? c.patient.eeg_onset : null,
      seizure_end: c.patient ? c.patient.seizure_end : null,
      vigilance: c.patient ? c.patient.state || '' : '',
      notes: c.notes || '',
      source: 'import v1',
    });
    if (c.patient && c.patient.lesion && c.patient.lesion.length)
      addLesion(d, { label: 'Lésion marquée sur l’atlas', source: 'atlas', regions: c.patient.lesion.slice() });
    return { dossier: d, seizure: sz };
  }

  // ---------------------------------------------------------------- dossier portable
  /** fichiers d'un dossier à mettre dans une archive ; light = sans les images d'origine (imaging/) */
  function bundlePolicy(path, light) {
    if (/^(\.lock|dossier\.conflict|history\/|trash\/)/.test(path)) return false; // v1.0.1 : ni l'historique ni la corbeille dans une archive
    if (/^ses-[^/]+\/(ieeg|eeg)\/[^/]*_(channels|events)\.tsv$/.test(path))
      return false; /* ligne v4, lot 6h : tables BIDS de la bibliothèque — tirées du dossier, refaites à la demande, jamais dans une archive */
    if (light && (/^(imaging|ieeg|derivatives\/esi)\//.test(path) || /^ses-[^/]+\/(ieeg|eeg|anat|pet)\//.test(path)))
      return false;
    // 4.0.0 : calculs gardés à côté des tracés et modèles de tête (refaits à la demande), à leur place BIDS
    if (
      light &&
      (/^derivatives\/episcope-anat\/headmodel\//.test(path) ||
        /^derivatives\/episcope-(ieeg|eeg)\/.*_(fingerprint|epileptogenicity|connectivity|hfo|energyratio)\.[a-z0-9]+$/.test(
          path
        ))
    )
      return false;
    if (
      light &&
      /^(gallery|sourcedata\/video)\/[^/]+\.(mp4|webm|mov|m4v|ogv|mkv|avi|wmv|mpg|mpeg|flv|3gp|mts|m2ts|ts)$/i.test(
        path
      )
    )
      return false;
    return true;
  } // archive légère : sans les images d'origine, les tracés SEEG ni les vidéos (vignettes gardées)

  // ---------------------------------------------------------------- ligne v4 — portées de modification
  /** Toute modification du dossier se fait dans une portée : S.edit(d, { kind, id, text }, fn). La portée donne, d'un seul
   *  endroit, la ligne du journal, ce qui a changé (kind, id : plus tard les fichiers à réécrire), l'unité d'annulation à
   *  venir, et la garantie que rien d'autre n'écrit.
   *    S.edit(d, meta, fn)   : fn modifie le dossier ; les portées s'emboîtent, seule la plus large compte ; meta.log === false :
   *                            pas de ligne de journal (la fonction appelée écrit déjà la sienne) ;
   *    S.declare(d, meta)    : déclaration après coup — les touch() d'avant, tant que leurs écrans ne sont pas repris ;
   *    S.editTake(d)         : portées et déclarations depuis le dernier relevé (à l'enregistrement) ;
   *    S.editDev(true)       : garde de développement et des tests — à l'entrée de chaque portée, le dossier doit être tel que
   *                            la dernière portée ou déclaration l'a laissé ; sinon l'écriture est relevée dans
   *                            S.undeclaredEdits() avec les chemins changés. Rien n'est bloqué. */
  const _ed = new WeakMap(),
    _undeclared = [];
  let _edDev = false;
  const edState = d => {
    let st = _ed.get(d);
    if (!st) _ed.set(d, (st = { depth: 0, list: [], snap: null }));
    return st;
  };
  const edSnap = d => {
    try {
      return JSON.stringify(recordOf(d), (k, v) =>
        k === 'journal' ||
        k === 'updated' ||
        k === 'revision' ||
        k === '_base' ||
        k === '_snap' ||
        k === 'minReader' ||
        k === 'writer'
          ? undefined
          : v
      );
    } catch (e) {
      return null;
    }
  }; // _base, _snap, minReader, writer : posés ou remis à zéro par l'enregistrement, pas une modification
  /** premiers chemins qui diffèrent entre deux états rangés (pour dire où l'écriture non déclarée a eu lieu) */
  function edDiff(a, b, max) {
    const out = [];
    let A, B;
    try {
      A = JSON.parse(a);
      B = JSON.parse(b);
    } catch (e) {
      return out;
    }
    const walk = (x, y, path) => {
      if (out.length >= (max || 6)) return;
      if (x === y) return;
      if (x && y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y)) {
        for (const k of new Set(Object.keys(x).concat(Object.keys(y))))
          walk(x[k], y[k], path ? path + (Array.isArray(x) ? '[' + k + ']' : '.' + k) : k);
      } else out.push(path);
    };
    walk(A, B, '');
    return out;
  }
  function guardCheck(d, where) {
    const st = edState(d);
    if (!_edDev) return true;
    const now = edSnap(d),
      ok = st.snap == null || now === st.snap;
    if (!ok) _undeclared.push({ where: where || '', t: new Date().toISOString(), paths: edDiff(st.snap, now) });
    st.snap = now;
    return ok;
  }
  function edit(d, meta, fn) {
    const st = edState(d);
    meta = meta || {};
    if (st.depth === 0) guardCheck(d, 'avant « ' + (meta.text || meta.kind || 'modification') + ' »');
    st.depth++;
    let r;
    try {
      r = fn ? fn(d) : undefined;
    } finally {
      st.depth--;
    }
    if (st.depth === 0) {
      st.list.push({ kind: meta.kind || '', id: meta.id || '', text: meta.text || '', t: now() });
      if (meta.text && meta.log !== false) log(d, 'edit', meta.kind || '', meta.id || '', meta.text, meta.user);
      if (_edDev) st.snap = edSnap(d);
    }
    return r;
  }
  function declare(d, meta) {
    const st = edState(d);
    if (st.depth) return;
    meta = meta || {};
    st.list.push({ kind: meta.kind || '', id: meta.id || '', text: meta.text || '', t: now(), declared: true });
    if (st.list.length > 400) st.list.splice(0, st.list.length - 400);
    if (_edDev) st.snap = edSnap(d);
  }
  const editTake = d => {
    const st = edState(d),
      L = st.list;
    st.list = [];
    return L;
  };
  const editDev = on => {
    _edDev = !!on;
    return _edDev;
  };
  /** point de départ de la garde (dossier qui vient d'être lu ou enregistré) */
  const editReset = d => {
    const st = edState(d);
    st.snap = _edDev ? edSnap(d) : null;
  };
  const undeclaredEdits = () => _undeclared.slice();

  SV.Store = {
    edit,
    declare,
    editTake,
    editDev,
    editReset,
    guardCheck,
    undeclaredEdits,
    completeExploration,
    completeEeg,
    completeMeeting,
    lastSurgery,
    seizureQuantIds,
    modalityText,
    modalityNames,
    setImagingField,
    modalityGuess,
    MODALITY_NAMES,
    TEMPLATE_SPACE,
    MNI305_TO_MNI152,
    migrateTemplate,
    nearestAgeTemplate,
    onsetText,
    onsetYears,
    ONSET_UNIT,
    renumberSeizures,
    SCHEMA,
    V,
    uid,
    now,
    today,
    clone,
    newDossier,
    normalize,
    newClin,
    migrateClin,
    syncPatient,
    etiologyText,
    fmtPartial,
    treatmentAt,
    ageAt,
    addRoi,
    byId,
    addExploration,
    addSeizure,
    addImaging,
    addLesion,
    addMeeting,
    addProcedure,
    addOutcome,
    addExam,
    addGalleryItem,
    galleryModOf,
    addAed,
    outcomeProcedure,
    outcomeMonthsAuto,
    outcomeMonths,
    polarityNote,
    parseName,
    THERMO_ORDER,
    THERMO_COL,
    thermoStatusOf,
    explorationsSorted,
    reportedSeizures,
    reportedAll,
    explorationOverview,
    annotatedSeizures,
    recordingOverlaps,
    copySemiology,
    EEG_MAP_KEYS,
    seizureDays,
    moveSeizure,
    migrate3,
    REPORTED,
    reportedEx,
    seizuresOfExploration,
    allSeizures,
    contextOf,
    lesionRegions,
    refImaging,
    deriveIlae,
    ilaeText,
    stage,
    summary,
    log,
    resolveCtx,
    toWorkspace,
    fromWorkspace,
    migrateCase,
    bundlePolicy,
    user: '',
  };
  SV.Store._k = { fwd, isP3, sortDate, v3 }; // noyau interne lu par les parties src/store/*.js
});
