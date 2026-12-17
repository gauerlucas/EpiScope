/* tools/tests/inpage/epitest.js — ligne v4 : le filet de sécurité, exécuté DANS la page de l'application.
 *
 *   Le même script sert dans un navigateur sans écran (Playwright : synth_full.py, test_readonly_ui.py) et dans le vrai
 *   navigateur d'un poste, où il va bien plus vite (carte graphique, tous les cœurs) :
 *       node tools/tests/inpage/prepare.mjs <répertoire servi à côté de l'application>/essais
 *       puis, dans la page :  await EpiTest.run('essais/')      → { ok, checks, … }
 *   Aucune donnée de patient : le sujet est fabriqué ici, par les fonctions de l'application.
 *
 *   EpiTest.build(inp)   sujet synthétique complet (un objet de chaque sorte, un calcul rangé par méthode)
 *   EpiTest.walk(o)      « regarder n'écrit rien » : chaque vue, crise, tracé × méthode, diapositive, rapport
 *   EpiTest.run(base)    les deux à la suite, sujet rangé dans le stockage du navigateur puis retiré
 *   EpiTest.run(base, { zones: ['crises', 'traces'] })   seulement ces parties du parcours (ZONES) : pour un lot qui ne
 *                        touche qu'elles ; sans zones, tout le parcours (fichier commun touché, fin d'étape, version)
 *   EpiTest.quick()      contrôle court de la bibliothèque du poste, sans rien ouvrir ni écrire : sujets listés et
 *                        relus, erreurs de console — seuls des comptes sortent                                      */
(function () {
  'use strict';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const say = (...a) => console.log('[EpiTest]', ...a);
  const until = async (fn, t, what) => {
    const t0 = Date.now();
    for (;;) {
      let v = false;
      try {
        v = fn();
      } catch (e) {
        v = false;
      }
      if (v) return v;
      if (Date.now() - t0 > (t || 300000)) throw new Error('délai dépassé : ' + (what || fn));
      await sleep(200);
    }
  };
  const idle = async () => {
    await until(
      () => {
        const V = SV.app._iev;
        return !V || (!V.computing && !V.mbusy);
      },
      300000,
      'calcul en cours'
    );
    await sleep(250);
  };
  // attendre que l'écran soit posé : plus aucun changement du DOM pendant `quiet` ms, au plus `max` ms — au lieu d'une
  // pause fixe ; ce qu'un enregistrement différé écrirait plus tard est vu quand même (appels comptés jusqu'à la fin,
  // disque relu après le dernier enregistrement)
  const settle = (max, quiet) =>
    new Promise(res => {
      quiet = quiet || 250;
      const t0 = Date.now();
      let last = Date.now(),
        done = false;
      const mo = new MutationObserver(() => {
        last = Date.now();
      });
      mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      const tick = () => {
        if (done) return;
        const now = Date.now();
        if (now - t0 >= max || (now - last >= quiet && now - t0 >= 150)) {
          done = true;
          mo.disconnect();
          res(now - t0);
        } else setTimeout(tick, 50);
      };
      setTimeout(tick, 50);
    });
  const click = sel => {
    const b = document.querySelector(sel);
    if (!b) throw new Error('bouton absent : ' + sel);
    b.click();
  };

  // ce que le sujet doit porter : au moins un objet de chaque sorte, un calcul rangé par méthode
  const NEED_ENTITIES = {
    explorations: 3,
    seizures: 7,
    reported: 1,
    imaging: 5,
    volumes: 1,
    timepoints: 2,
    lesions: 1,
    rois: 1,
    exams: 3,
    aeds: 2,
    meetings: 2,
    hypotheses: 2,
    decisions: 2,
    procedures: 1,
    outcomes: 2,
    gallery: 2,
    staffNotes: 3,
    trash: 1,
    results: 9,
    recordings: 5,
    electrodes: 9,
    stims: 1,
    quant: 9,
    esi: 1,
    interGroups: 2,
    anatomies: 2,
  };
  // parties du parcours, à choisir selon ce que touche un lot (tools/tests/test_map.py en tire la liste)
  const ZONES = ['vues', 'crises', 'traces', 'anatomies', 'staffs', 'rapports'];
  const NEED_METHODS = ['ei', 'cei', 'pei', 'h2', 'fp', 'em', 'hfo', 'esp', 'esz', 'src', 'slp'];

  // ============================================================================================ 1. modèle (sans tracé)
  async function buildModel(FX) {
    const S = SV.Store,
      L = SV.Library,
      A = SV.app;
    const d = S.newDossier({
      pseudo: 'SYNT-COMPLET',
      sex: 'F',
      birthYear: 1992,
      birthMonth: 4,
      handedness: 'R',
      dominant: 'L',
      onsetAge: 14,
      etiology: 'structural',
      mri: 'lesional',
      frequency: 'hebdomadaire',
      history: 'Convulsion fébrile prolongée à 18 mois (texte synthétique).',
      notes: 'Sujet synthétique de test : aucune donnée réelle.',
    });
    d.subject = S.makeSubject('SYNT', 1);
    Object.assign(d.identity, {
      lastName: 'SYNTHESE',
      firstName: 'Test',
      birthDate: '1992-04-01',
      ipp: '0000000',
      notes: 'identité fictive',
    });
    S.addAed(d, { date: '2008-09', text: 'lamotrigine', effect: 'partiel' });
    S.addAed(d, { date: '2015-02', text: 'lacosamide', effect: 'aucun' });
    const out = { d: d.id };
    // ---- imagerie : deux temps (pré-opératoire : T1 de référence, TEP ; post-opératoire : T1), volumes 64³ calculés
    const n = 64,
      aff = [3, 0, 0, -96, 0, 3, 0, -110, 0, 0, 3, -80, 0, 0, 0, 1],
      I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const mk = (f, T) => {
      const data = new (T || Int16Array)(n * n * n);
      for (let k = 0; k < n; k++)
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + n * j + n * n * k] = f(i, j, k);
      return {
        dims: [n, n, n],
        pixdim: [3, 3, 3],
        affine: Float64Array.from(aff),
        data,
        slope: 1,
        inter: 0,
        datatype: T === Uint8Array ? 2 : 4,
      };
    };
    const brain = (i, j, k) => Math.hypot((i - 32) / 22, (j - 36) / 26, (k - 30) / 20) < 1,
      head = (i, j, k) => Math.hypot((i - 32) / 26, (j - 36) / 30, (k - 30) / 24) < 1;
    const cav = (i, j, k) => Math.hypot(i - 20, j - 34, k - 22) < 5;
    const t1 = mk((i, j, k) =>
      brain(i, j, k) ? (Math.hypot(i - 32, j - 36, k - 30) < 10 ? 110 : 70) : head(i, j, k) ? 30 : 4
    );
    const pet = mk((i, j, k) => (brain(i, j, k) ? (i < 24 && k < 28 ? 30 : 50) : 0));
    const t1post = mk((i, j, k) =>
      cav(i, j, k) ? 8 : brain(i, j, k) ? (Math.hypot(i - 32, j - 36, k - 30) < 10 ? 110 : 70) : head(i, j, k) ? 30 : 4
    );
    const mask = mk((i, j, k) => (cav(i, j, k) ? 1 : 0), Uint8Array);
    const put = async (vol, o) => {
      const u8 = await SV.Nifti.encodeGz(vol),
        im = S.addImaging(d, Object.assign({ bytes: u8.length, dims: vol.dims, pixdim: vol.pixdim }, o));
      im.file = 'imaging/' + im.id + '.nii.gz';
      await L.writeFile(d, im.file, u8);
      return im;
    };
    const T1 = await put(t1, {
      modality: 'T1',
      timepoint: 'preop',
      date: '2025-10-20',
      ref: true,
      label: 'T1 3D pré-opératoire',
    });
    const PET = await put(pet, { modality: 'PET', timepoint: 'preop', date: '2025-11-03', label: 'TEP FDG' });
    S.addRegVersion(d, PET, {
      T: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      refId: T1.id,
      method: 'rigide',
      date: '2025-11-04',
    });
    S.addRegVersion(d, PET, { T: I4, refId: T1.id, method: 'repères', manual: true, date: '2025-11-05' });
    const FINE = await put(pet, {
      modality: 'PET',
      timepoint: 'preop',
      label: 'TEP · recalage précis',
      coreg: { T: I4, refId: T1.id },
      derived: {
        kind: 'finereg',
        short: 'précis',
        from: PET.id,
        method: 'elastix',
        date: '2025-11-06',
        jac: { negPct: 0 },
      },
    });
    const T1P = await put(t1post, {
      modality: 'T1',
      timepoint: 'postop',
      date: '2026-10-15',
      label: 'T1 3D post-opératoire',
      coreg: { T: I4, refId: T1.id },
    });
    out.imaging = { t1: T1.id, pet: PET.id, fine: FINE.id, t1post: T1P.id };
    S.addLesion(d, {
      label: 'Sclérose hippocampique gauche',
      type: 'HS',
      side: 'L',
      regions: [145, 146],
      source: 'radiology',
      confidence: 'high',
      imagingId: T1.id,
    });
    S.addRoi(d, { kind: 'sphere', p: [-28, -18, -16], r: 6, label: 'ROI hippocampe G', notes: 'synthétique' });
    // ---- bilans
    S.addExam(d, {
      kind: 'mri',
      date: '2025-10-20',
      title: 'IRM 3 T',
      text: 'Atrophie et hypersignal FLAIR de l’hippocampe gauche.',
      conclusion: 'Sclérose hippocampique gauche.',
      side: 'L',
      imagingIds: [T1.id],
    });
    S.addExam(d, {
      kind: 'pet',
      date: '2025-11-03',
      title: 'TEP FDG',
      text: 'Hypométabolisme temporal antérieur et mésial gauche.',
      conclusion: 'Hypométabolisme temporal gauche.',
      side: 'L',
      imagingIds: [PET.id],
    });
    S.addExam(d, {
      kind: 'neuropsy',
      date: '2025-11-10',
      title: 'Bilan neuropsychologique',
      text: 'Mémoire verbale déficitaire, mémoire visuelle préservée.',
      conclusion: 'Atteinte temporale mésiale gauche.',
      side: 'L',
    });
    // ---- phase 1 : EEG de scalp, trois crises saisies (sémiologie), textes
    const p1 = S.addExploration(d, {
      kind: 'phase1',
      start: '2025-12-29',
      end: '2026-01-05',
      status: 'done',
      center: 'Centre synthétique',
    });
    Object.assign(p1.eeg, {
      background: 'Rythme alpha postérieur à 9 Hz, symétrique.',
      interictal: 'Pointes temporales antérieures gauches, activées au sommeil.',
      ictal: 'Décharge thêta rythmique temporale gauche.',
      postictal: 'Ralentissement temporal gauche.',
    });
    const seqs = [
      [
        ['aura_epigastric', 0],
        ['fear', 3],
        ['loss_of_awareness', 12],
        ['oroalimentary_automatisms', 15],
        ['dystonic_posturing', 20, 'R'],
      ],
      [
        ['aura_epigastric', 0],
        ['loss_of_awareness', 9],
        ['oroalimentary_automatisms', 12],
        ['gestural_automatisms_distal', 15, 'L'],
      ],
      [
        ['loss_of_awareness', 0],
        ['oroalimentary_automatisms', 4],
        ['head_version', 30, 'R'],
        ['fbtcs', 35],
      ],
    ];
    const evs = q =>
      q.map(([s, t, side], k) => ({
        id: k + 1,
        sign_id: s,
        t,
        dt: 1,
        dur: 8,
        side: side || '',
        topography: '',
        conf: 1,
        note: '',
      }));
    out.p1sz = seqs.map((q, i) => {
      const sz = S.addSeizure(d, p1.id, {
        habitual: i < 2 ? 'yes' : 'no',
        datetime: ['2026-01-01T10:05', '2026-01-02T04:15', '2026-01-03T05:15'][i],
        eeg_onset: i === 0 ? -6 : null,
        vigilance: i === 2 ? 'sleep' : 'wake',
      });
      sz.events = evs(q);
      return sz.id;
    });
    const rep = S.addSeizure(d, null, {
      datetime: '2025-08-02T21:00',
      label: 'Crise filmée à domicile',
      notes: 'Vidéo familiale décrite (synthétique).',
    });
    rep.events = [
      { id: 1, sign_id: 'loss_of_awareness', t: 0, dt: 1, dur: 30, side: '', topography: '', conf: 1, note: '' },
    ];
    out.p1 = p1.id;
    out.reported = rep.id;
    // exploration sans tracé ni crise (EEG ambulatoire) : ce que ses écrans vides ne doivent pas créer en s'ouvrant
    out.ambu = S.addExploration(d, {
      kind: 'other',
      context: 'ambu',
      start: '2025-09-15',
      end: '2025-09-16',
      status: 'done',
    }).id;
    // ---- staff après la phase 1 : concordance, hypothèse, décision de SEEG
    const m1 = S.addMeeting(d, {
      kind: 'post_phase1',
      date: '2026-02-10',
      explorationId: p1.id,
      participants: 'équipe synthétique',
      summary: 'Épilepsie temporale mésiale gauche probable.',
      conclusion: 'Indication de SEEG.',
      status: 'done',
    });
    m1.concordance.cells['mesial_temporal:L'] = {
      eeg_ii: { v: '++', note: 'pointes temporales antérieures G' },
      pet: { v: '+', note: 'hypométabolisme temporal G' },
    };
    const h1 = S.addHypothesis(d, {
      meetingId: m1.id,
      title: 'Temporal mésial gauche',
      side: 'L',
      ez: [145, 147],
      prop: [40, 41],
      confidence: 'medium',
    });
    h1.argsFor.push({ text: 'aura épigastrique, automatismes oro-alimentaires' });
    m1.hypothesisIds.push(h1.id);
    const seeg = S.addExploration(d, {
      kind: 'seeg',
      start: '2026-04-06',
      end: '2026-04-20',
      status: 'done',
      center: 'Centre synthétique',
      entryHypothesisIds: [h1.id],
    });
    S.addDecision(d, {
      meetingId: m1.id,
      type: 'seeg',
      text: 'SEEG temporale gauche, 9 électrodes.',
      hypothesisIds: [h1.id],
      status: 'done',
      date: '2026-02-10',
      createdExplorationId: seeg.id,
    });
    S.addStaffNote(d, {
      meetingId: m1.id,
      target: 'exam:' + d.exams[2].id + ':conclusion',
      text: 'À recontrôler après la SEEG.',
    });
    out.m1 = m1.id;
    out.seeg = seeg.id;
    // ---- SEEG : schéma de la fixture, positions reconstruites (plots au pas de 3,5 mm depuis la cible, vers la convexité)
    seeg.electrodes = FX.electrodes.map(e => {
      const s = e.hemi === 'R' ? 1 : -1,
        c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] + s * 3.5 * k).toFixed(2), e.target[1], e.target[2]]);
      return Object.assign({}, e, {
        nContacts: 8,
        real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' },
      });
    });
    seeg.stims = FX.stims.map(x => Object.assign({}, x));
    seeg.thermo = (FX.thermo || []).map(x => Object.assign({}, x));
    Object.assign(seeg.inter, {
      wake: 'Rythme de fond normal en dehors des structures temporales mésiales gauches.',
      sleep: 'Pointes hippocampiques activées au sommeil lent.',
      lesionalText: 'Activité lente continue sur B’1-3.',
    });
    S.toggleInterContact(seeg, 'lesional', 'B’1');
    S.toggleInterContact(seeg, 'lesional', 'B’2');
    const g1 = S.addInterGroup(seeg, {
      label: 'Pointes hippocampiques',
      freq: 'frequent',
      vig: 'VS',
      when: 'J2, nuit',
    });
    ['B’1', 'B’2', 'B’3', 'A’1'].forEach(k => S.toggleInterContact(seeg, g1.id, k));
    const g2 = S.addInterGroup(seeg, { label: 'Pointes temporo-polaires', freq: 'rare', vig: 'S' });
    ['TP’1', 'TP’2'].forEach(k => S.toggleInterContact(seeg, g2.id, k));
    out.sz = ['2026-04-08T03:12', '2026-04-10T14:40', '2026-04-13T22:05'].map((t, i) => {
      const z = S.addSeizure(d, seeg.id, { datetime: t, habitual: 'yes', vigilance: i === 1 ? 'wake' : 'sleep' });
      z.events = evs(seqs[i % 2]);
      return z.id;
    });
    // ---- galerie : deux captures (PNG 1 × 1 synthétique), une liée à une crise
    const png = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
      c => c.charCodeAt(0)
    );
    for (const [ex, sz, title, kind] of [
      [seeg.id, out.sz[0], 'Début de crise sur B’', 'ictal'],
      [p1.id, null, 'Pointes T3', 'interictal'],
    ]) {
      const g = S.addGalleryItem(d, { explorationId: ex, seizureId: sz, title, kind, w: 1, h: 1, date: '2026-04-08' });
      g.file = 'gallery/' + g.id + '.png';
      await L.writeFile(d, g.file, png);
    }
    // ---- staff après la SEEG : hypothèse révisée, décision de chirurgie, intervention, suivi
    const m2 = S.addMeeting(d, {
      kind: 'post_seeg',
      date: '2026-05-19',
      explorationId: seeg.id,
      participants: 'équipe synthétique',
      summary: 'Zone de début hippocampique et amygdalienne gauche.',
      conclusion: 'Lobectomie temporale antérieure gauche.',
      status: 'done',
    });
    const h2 = S.addHypothesis(d, { supersedes: h1.id, meetingId: m2.id, ez: [145, 146, 147], confidence: 'high' });
    h2.argsFor.push({ text: 'début des trois crises sur B’1-3 et A’1-2' });
    m2.hypothesisIds.push(h2.id);
    const proc = S.addProcedure(d, {
      type: 'lobectomy',
      date: '2026-07-07',
      side: 'L',
      target: 'Lobectomie temporale antérieure gauche',
      regions: [145, 146, 147],
      histologyCodes: ['hs1'],
      histology: 'Sclérose hippocampique type 1 (texte synthétique).',
    });
    S.addDecision(d, {
      meetingId: m2.id,
      type: 'surgery',
      text: 'Lobectomie temporale antérieure gauche.',
      hypothesisIds: [h2.id],
      status: 'done',
      date: '2026-05-19',
      procedureId: proc.id,
    });
    {
      const eid = n => (S.byId(d.explorations, seeg.id).electrodes.find(e => e.name === n) || {}).id; // un contact réséqué désigne son électrode par son identifiant
      S.setResected(
        d,
        proc,
        [
          { e: eid('B’'), k: 1 },
          { e: eid('B’'), k: 2 },
          { e: eid('A’'), k: 1 },
        ],
        'manual'
      );
    }
    {
      const u8 = await SV.Nifti.encodeGz(mask),
        v = S.addVolume(d, {
          kind: 'cavity',
          label: 'Cavité (synthétique)',
          refId: T1.id,
          dims: mask.dims,
          pixdim: mask.pixdim,
          bytes: u8.length,
        });
      v.file = v.file || 'imaging/' + v.id + '.nii.gz';
      await L.writeFile(d, v.file, u8);
      out.volume = v.id;
    }
    S.addOutcome(d, { date: '2026-10-15', procedureId: proc.id, engel: 'IA', ilae: '1', aeds: 'inchangés' });
    S.addOutcome(d, { date: '2027-01-12', procedureId: proc.id, engel: 'IA', ilae: '1', aeds: 'décroissance' });
    out.m2 = m2.id;
    out.proc = proc.id;
    // ---- corbeille : un bilan créé puis retiré (rien ne se perd)
    {
      const x = S.addExam(d, { kind: 'other', date: '2025-11-20', title: 'Bilan saisi par erreur' });
      S.remove(d, 'exam', x.id);
    }
    await L.save(d);
    await A.openDossier(d.id, { quiet: true });
    return out;
  }

  // ============================================================================================ 2. tracés et méthodes
  const recOf = id => SV.app.ieegEx().recordings.find(x => x.id === id);
  async function importRec(exId, files) {
    const A = SV.app;
    A.go({ stage: 'ex:' + exId, view: 'analyses' });
    await sleep(800);
    const n0 = (A.ieegEx().recordings || []).length;
    await A.ieegImport(files);
    await until(() => (A.ieegEx().recordings || []).length > n0, 120000, 'import du tracé');
    await sleep(500);
    const R = A.ieegEx().recordings;
    return R[R.length - 1].id;
  }
  const attach = (recId, szId) => {
    SV.Store.recSetSeizure(recOf(recId), szId);
    SV.app.touch();
  };
  const openRec = async (recId, meth) => {
    await SV.app.ieegOpen(recOf(recId), meth);
    await sleep(400);
    await idle();
  };
  const tab = async m => {
    click(`.ie-side .ie-mt button[data-m='${m}']`);
    await sleep(400);
    await idle();
  };
  const closeRec = async () => {
    SV.app.ieegClose();
    await SV.app.flushSave();
    await sleep(600);
  };
  /** onglet de sources ouvert : calcul (« .e-go ») puis enregistrement (« .e-save ») */
  async function esi(label) {
    const t = Date.now();
    click('.ie-mb .e-go');
    await sleep(1500);
    await idle();
    const b = document.querySelector('.ie-mb .e-save');
    if (b) b.click();
    await sleep(1500);
    await idle();
    say(`  ${label} : ${Math.round((Date.now() - t) / 1000)} s${b ? '' : ' — non enregistré'}`);
  }
  async function eiRun() {
    const A = SV.app;
    await A.ieegComputeER(true);
    await until(() => A._iev.res, 300000, 'EI');
    await idle();
    A.ieegSaveQuant();
    await sleep(600);
  }

  async function buildSeeg(ids, F) {
    const A = SV.app,
      ex = ids.seeg,
      out = {};
    // crise 1 : toutes les méthodes critiques
    const r1 = (out.ictal1 = await importRec(ex, F.ictal1));
    attach(r1, ids.sz[0]);
    await openRec(r1, 'ei');
    await eiRun();
    say('  EI');
    for (const [m, run, save] of [
      ['cei', () => A.ieegCEICompute(), '.ie-mb .c-save'],
      ['pei', () => A.ieegPEICompute(), '.ie-mb .p-save'],
      ['h2', () => A.ieegH2Compute(), () => A.ieegH2SaveSet()],
      ['fp', () => A.ieegFPCompute(), () => A.ieegFPSaveSet()],
      ['em', () => A.ieegEMCompute(), () => A.ieegEMSaveSet()],
      ['hfo', () => A.ieegHFOCompute(), '.ie-mb .h-save'],
    ]) {
      await tab(m);
      await run();
      await idle();
      if (typeof save === 'string') {
        click(save);
        await sleep(400);
        await idle();
      } else {
        save();
        await sleep(500);
      }
      say('  ' + m);
    }
    await tab('src');
    await esi('src (crise 1)');
    await closeRec();
    // crise 2 : EI seul (deux crises quantifiées)
    const r2 = (out.ictal2 = await importRec(ex, F.ictal2));
    attach(r2, ids.sz[1]);
    await openRec(r2, 'ei');
    await eiRun();
    await closeRec();
    say('  EI (crise 2)');
    // le tracé de la crise 2 porte une deuxième crise, marquée plus loin : regarder l'une puis l'autre (tracé posé à côté
    // des vues) ne doit rien écrire (retour du poste, 13 décembre)
    {
      const S = SV.Store,
        d = SV.app.dossier,
        rec2 = recOf(r2),
        z2 = S.byId(d.seizures, ids.sz[1]);
      SV.app.edit({ kind: 'exploration', id: ex, text: 'essai : deuxième crise dans le même tracé' }, () => {
        const z4 = S.addSeizure(d, ex, { datetime: z2.datetime, habitual: 'yes', vigilance: 'wake' });
        S.recSetSeizure(rec2, z4.id);
        rec2.marks = { onset: 80, end: 86, user: [] };
        S.recSetSeizure(rec2, ids.sz[1]);
      });
      await SV.app.flushSave();
    }
    // crise 3 : tracé importé et rattaché, jamais ouvert (ce que « regarder » ne doit pas initialiser)
    out.ictal3 = await importRec(ex, F.ictal3);
    attach(out.ictal3, ids.sz[2]);
    // intercritique : pointes et HFO (Delphos), force h², pointes
    const ri = (out.inter = await importRec(ex, F.inter));
    recOf(ri).vigilance = 'nrem';
    A.touch();
    await openRec(ri, 'hfo');
    await A.ieegHFOCompute();
    await idle();
    click('.ie-mb .h-save');
    await sleep(400);
    await idle();
    say('  hfo (intercritique)');
    await tab('h2');
    await A.ieegH2Compute();
    await idle();
    A.ieegH2SaveSet();
    await sleep(500);
    say('  h2 (intercritique)');
    await tab('esp');
    await esi('esp (intercritique)');
    await closeRec();
    return out;
  }
  async function buildScalp(ids, F) {
    const r = await importRec(ids.p1, F.scalp);
    attach(r, ids.p1sz[0]);
    await openRec(r, 'esp');
    await esi('esp (scalp)');
    await tab('esz');
    await esi('esz (scalp)');
    await tab('slp');
    click('.ie-mb .s-go');
    await sleep(400);
    await idle();
    say('  slp (scalp)');
    await closeRec();
    return { scalp: r };
  }
  async function buildExtras(ids) {
    const A = SV.app,
      S = SV.Store,
      d = A.dossier,
      m2 = S.byId(d.meetings, ids.m2);
    // diaporama du second staff : une page libre, une note du présentateur, une page masquée
    A.go({ stage: 'meet:' + m2.id, view: 'preparer' });
    await sleep(1200);
    m2.deck.custom.push({
      key: 'free:' + S.uid('f'),
      sec: 'Discussion',
      title: 'Points à discuter',
      text: '# Points\n- étendue de la résection\n- mémoire verbale',
    });
    const keys = A.deckSlides(m2, { all: true }).map(s => s.deckKey);
    if (keys[1])
      S.addStaffNote(d, { meetingId: m2.id, target: 'page:' + keys[1], text: 'Note du présentateur (synthétique).' });
    if (keys[keys.length - 2]) A.deckItem(m2, keys[keys.length - 2]).hidden = true;
    S.addStaffNote(d, {
      meetingId: m2.id,
      target: 'hypothesis:' + d.hypotheses[d.hypotheses.length - 1].id + ':title',
      text: 'Confirmée par la SEEG.',
    });
    A.touch('meeting', m2.id, 'diaporama');
    await A.flushSave();
    return { slides: keys.length };
  }
  /** deux anatomies du T1 de référence (une en service, une gardée), par la vraie fin de chaîne (finishAnatomy : fichiers,
   *  rangement, bibliothèque d'anatomies) ; seuls les calculs lourds (parcellation, surfaces, MNI) sont remplacés par des
   *  résultats synthétiques, le temps de la construction — comme test_anat_library_ui.py. Le parcours peut alors ouvrir la
   *  carte « Anatomies du dossier » et la fenêtre de correction de la segmentation. */
  async function buildAnatomy() {
    const A = SV.app,
      S = SV.Store,
      d = A.dossier,
      ref = S.refImaging(d),
      W = SV.Work,
      AN = SV.Anat;
    const keep = {
      avail: W.available,
      run: W.run,
      prepare: AN.prepare,
      hemisphere: AN.hemisphere,
      structures: AN.structures,
      mni: A.mniCompute,
    };
    const sphere = (cx, nb) => {
      const pos = [],
        faces = [];
      for (let a = 0; a <= nb; a++)
        for (let b = 0; b < 2 * nb; b++) {
          const th = (Math.PI * a) / nb,
            ph = (Math.PI * b) / nb;
          pos.push(cx + 40 * Math.sin(th) * Math.cos(ph), 45 * Math.sin(th) * Math.sin(ph), 35 * Math.cos(th));
        }
      for (let a = 0; a < nb; a++)
        for (let b = 0; b < 2 * nb; b++) {
          const p = a * 2 * nb + b,
            q = a * 2 * nb + ((b + 1) % (2 * nb));
          faces.push(p, p + 2 * nb, q, q, p + 2 * nb, q + 2 * nb);
        }
      return { pos: Float32Array.from(pos), faces: Uint32Array.from(faces) };
    };
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    W.available = false;
    W.run = async (mods, m, args, tr, pr) =>
      /^Anat\./.test(m) ? m.split('.').reduce((o, k) => o[k], SV)(...args) : keep.run.call(W, mods, m, args, tr, pr);
    AN.prepare = labels => ({
      toDisplay: I,
      toTemplate: I,
      centroids: {},
      vep: Uint8Array.from(labels, v => (v ? 17 : 0)),
      fit: { rms: 1.5, n: 20 },
      midX: 0,
      brainCenter: [0, 0, 0],
      landmarks: null,
      counts: {},
    });
    AN.hemisphere = (l, v, dims, Ad, meta, h) => {
      const s = sphere(h === 'L' ? -35 : 35, 16),
        nv = s.pos.length / 3;
      return {
        pial: s.pos,
        inflated: s.pos,
        faces: s.faces,
        sulc: new Float32Array(nv),
        labels: new Int32Array(nv).fill(17),
        n: nv,
        info: { area: 1000, genus: 0 },
      };
    };
    AN.structures = () => [];
    A.mniCompute = async () => null;
    try {
      for (const [service, epoch] of [
        [null, null],
        [false, 'version précédente (synthétique)'],
      ]) {
        const N = 256,
          labels = new Uint8Array(N * N * N);
        for (let k = 100; k < 156; k++)
          for (let j = 100; j < 156; j++) for (let i = 80; i < 176; i++) labels[i + N * (j + N * k)] = i < 128 ? 3 : 42;
        const ctx = {
          refId: ref.id,
          dossierId: d.id,
          conf: { dims: [N, N, N], affine: [-1, 0, 0, 128, 0, 0, 1, -128, 0, -1, 0, 128, 0, 0, 0, 1] },
          age: 34,
          limits: { band: 'adult' },
          list: [],
          lesion: null,
        };
        const cand = {
          id: 'net',
          name: 'réseau (sujet synthétique)',
          labels,
          coverage: null,
          info: {},
          ms: 1,
          q: {
            ok: true,
            why: [],
            rms: 1,
            unlabeled: 0,
            score: 1,
            extent: null,
            volume: null,
            scales: null,
            gm: 0,
            wm: 0,
          },
        };
        ctx.list = [cand];
        const job = A.jobStart('anatomie synthétique');
        A.ui.anatJob = { started: Date.now(), message: '', mode: 'auto' };
        await A.finishAnatomy(ctx, cand, {
          job,
          prog: A._anatProg(job),
          T: {},
          t0: performance.now(),
          lap: () => {},
          service,
          epoch,
        });
        A.ui.anatJob = null;
      }
    } finally {
      W.available = keep.avail;
      W.run = keep.run;
      AN.prepare = keep.prepare;
      AN.hemisphere = keep.hemisphere;
      AN.structures = keep.structures;
      A.mniCompute = keep.mni;
    }
    await A.flushSave();
    return { anatomy: d.anatomy && d.anatomy.id, anatomyKept: (d.anatomyKept || []).map(x => x.id) };
  }
  async function manifest() {
    const A = SV.app,
      L = SV.Library,
      d = A.dossier,
      n = k => (d[k] || []).length,
      recs = d.explorations.flatMap(e => (e.recordings || []).map(r => ({ r, e })));
    const slots = ['ei', 'cei', 'pei', 'h2', 'fp', 'em', 'hfo', 'esp', 'esz', 'src'],
      done = {},
      rows = {},
      sum = f => d.explorations.reduce((s, e) => s + f(e), 0);
    for (const { r } of recs) {
      for (const k of slots) if (r[k] && r[k].last) done[k] = (done[k] || 0) + 1;
      if (r.sleep && r.sleep.stages) done.slp = (done.slp || 0) + 1;
      for (const k of ['ei', 'cei', 'pei', 'fp', 'em'])
        if (r[k] && r[k].last) rows[k] = Math.max(rows[k] || 0, (r[k].last.rows || []).length);
    }
    const files = await L.listFiles(d);
    return {
      subject: d.subject && d.subject.label,
      schema: d.schema,
      revision: d.revision,
      entities: {
        explorations: n('explorations'),
        seizures: n('seizures'),
        reported: d.seizures.filter(z => !z.explorationId).length,
        imaging: n('imaging'),
        volumes: d.imaging.filter(i => i.derived && i.derived.mask).length,
        timepoints: [...new Set(d.imaging.map(i => i.timepoint))].length,
        lesions: n('lesions'),
        rois: n('rois'),
        exams: n('exams'),
        aeds: n('aedHistory'),
        meetings: n('meetings'),
        hypotheses: n('hypotheses'),
        decisions: n('decisions'),
        procedures: n('procedures'),
        outcomes: n('outcomes'),
        gallery: n('gallery'),
        staffNotes: n('staffNotes'),
        trash: n('trash'),
        results: n('results'),
        journal: n('journal'),
        recordings: recs.length,
        electrodes: sum(e => e.electrodes.length),
        stims: sum(e => e.stims.length),
        thermo: sum(e => e.thermo.length),
        quant: sum(e => e.quant.length),
        esi: sum(e => (e.esi || []).length),
        interGroups: sum(e => ((e.inter && e.inter.groups) || []).length),
        anatomies: SV.Store.anatomyList ? SV.Store.anatomyList(d).length : 0,
      },
      methods: done,
      rows,
      resultMethods: [...new Set(d.results.map(r => r.method))].sort(),
      files: files.length,
      links: (K => ({
        defs: K.defs,
        links: K.links,
        dangling: K.dangling.map(x => x.at + ' → ' + x.to),
        trashed: K.trashed.length,
      }))(SV.Store.linkCheck(d)),
      codes: {
        sz: d.seizures.map(z => z.code),
        stim: d.explorations.flatMap(e => e.stims.map(x => x.code)),
        tc: d.explorations.flatMap(e => e.thermo.map(x => x.code)),
      },
    };
  }
  /** ce qui manque au sujet (liste de phrases ; vide : complet) */
  const missing = man =>
    Object.entries(NEED_ENTITIES)
      .filter(([k, v]) => (man.entities[k] || 0) < v)
      .map(([k, v]) => `${k} : ${man.entities[k] || 0} < ${v}`)
      .concat(NEED_METHODS.filter(m => !man.methods[m]).map(m => 'méthode sans calcul rangé : ' + m))
      .concat(
        ['ei', 'cei', 'pei', 'fp', 'em'].filter(m => !(man.rows || {})[m]).map(m => 'résultat rangé sans lignes : ' + m)
      )
      .concat((man.links.dangling || []).map(x => 'lien rompu : ' + x))
      .concat(man.links.links < 60 ? ['liens relevés : ' + man.links.links + ' < 60'] : [])
      .concat(
        ['sz', 'stim', 'tc']
          .filter(k => man.codes[k].some(c => !c) || new Set(man.codes[k]).size !== man.codes[k].length)
          .map(k => 'codes manquants ou en double : ' + k)
      );

  /** inp = { fx: { electrodes, stims, thermo }, files: { ictal1: [File], ictal2, ictal3, inter, scalp } } → { ids, manifest, missing, seconds } */
  async function build(inp) {
    // garde des portées allumée pendant la construction : une écriture non déclarée (un panneau qui écrit dans le dossier hors de
    // this.edit / touch) compte comme un manque — elle n'était vue qu'à la main, après coup
    const S0 = SV.Store,
      und0 = S0.editDev ? (S0.editDev(true), S0.undeclaredEdits().length) : 0;
    const t0 = Date.now(),
      ids = await buildModel(inp.fx);
    await sleep(800);
    say('modèle : dossier, imagerie, phase 1, staffs, SEEG, intervention, suivi');
    Object.assign(
      ids,
      await buildSeeg(ids, inp.files),
      await buildScalp(ids, inp.files),
      await buildExtras(ids),
      await buildAnatomy()
    );
    await sleep(500);
    SV.app.go({ stage: 'dossier', view: 'synthese' });
    await sleep(1500);
    await SV.app.flushSave();
    const man = await manifest(),
      miss = missing(man),
      und = S0.undeclaredEdits ? S0.undeclaredEdits().slice(und0) : [];
    if (und.length)
      miss.push(
        'modifications non déclarées pendant la construction : ' +
          und.length +
          ' — ' +
          und
            .slice(0, 4)
            .map(
              e =>
                (e.where || '') +
                ' ' +
                (e.paths || [])
                  .slice(0, 2)
                  .join(', ')
                  .replace(/\.[A-Za-z]\w{14}\b/g, '.<id>')
            )
            .join(' ; ')
      );
    return { ids, manifest: man, missing: miss, seconds: Math.round((Date.now() - t0) / 1000) };
  }
  /** tracés et schéma préparés par prepare.mjs, lus depuis le serveur qui sert la page (base : « essais/ ») */
  async function fetchInputs(base) {
    const ix = await (await fetch(base + 'index.json', { cache: 'no-store' })).json(),
      files = {};
    for (const [k, list] of Object.entries(ix.files)) {
      files[k] = [];
      for (const p of list) {
        const b = await (await fetch(base + p, { cache: 'no-store' })).blob();
        files[k].push(new File([b], p.split('/').pop()));
      }
    }
    return { fx: ix.fx, files };
  }

  // ============================================================================================ 3. regarder n'écrit rien
  // Dettes connues, tolérées et listées à chaque lancement. Elles doivent se vider au fil des lots, jamais s'allonger.
  // VIEW_STATE (état d'affichage rangé dans le dossier) et LAZY (champs vides créés par l'interface) : vidées par le lot 2.
  const VIEW_STATE = [],
    LAZY = [];
  // fichiers de cache qu'une consultation écrit (produit lourd calculé pour l'affichage puis gardé) : lot « Résultats »
  const CACHES = [
    /^derivatives\/esi\/lead_[0-9a-f]+\.bin$/,
    /^derivatives\/episcope-anat\/headmodel\/sub-[A-Za-z0-9]+_desc-[0-9a-f]+_leadfield\.bin$/,
  ];
  // par construction, et non par tolérance : l'état d'affichage du sujet, rangé à part du dossier
  const VIEW_FILE = /^\.episcope\/(?:users\/[^/]+\/)?affichage\.json$/;
  const HID = new Set(['_base', '_snap', '_readonly', '_migrated']),
    VOL = new Set(['updated', 'revision', 'writer']);
  const isO = x => x && typeof x === 'object';
  function diff(a, b, p, out) {
    if (out.length > 400) return out;
    if (!isO(a) || !isO(b) || Array.isArray(a) !== Array.isArray(b)) {
      if (JSON.stringify(a) !== JSON.stringify(b))
        out.push((a === undefined ? '+ ' : b === undefined ? '- ' : '~ ') + p);
      return out;
    }
    for (const k of new Set(Object.keys(a).concat(Object.keys(b)))) {
      const q = Array.isArray(a) ? p + '[' + k + ']' : p ? p + '.' + k : k;
      if (!(k in a)) out.push('+ ' + q);
      else if (!(k in b)) out.push('- ' + q);
      else diff(a[k], b[k], q, out);
    }
    return out;
  }
  async function disk() {
    const A = SV.app,
      L = SV.Library,
      d = A.dossier,
      raw = await L.loadRaw(d.id),
      files = {},
      view =
        (await L.readFile(d, L.viewPath ? L.viewPath() : '.episcope/affichage.json')) ||
        (await L.readFile(d, '.episcope/affichage.json'));
    const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
    for (const f of (await L.listFiles(d)).sort()) {
      const b = await L.readFile(d, f);
      files[f] = b
        ? b.size + ':' + hex(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())).slice(0, 16)
        : 'absent';
    }
    return { raw, files, history: (await L.listHistory(d)).length, view: view ? (await view.text()).length : 0 };
  }

  /** o.id : dossier à ouvrir (sinon le sujet synthétique de la bibliothèque) ; o.zones : parties du parcours (ZONES, toutes
   *  par défaut) ; o.slides, o.reports : false pour un parcours sans diapositives ni rapports ; o.fixed : pauses fixes d'avant.
   *  → { steps, shown, disk0, disk1, downloads, dialogs, errors, seconds } */
  const MIN_W = 1280,
    MIN_H = 900;
  async function walk(o) {
    o = o || {};
    const A = SV.app,
      L = SV.Library,
      S = SV.Store,
      t0 = Date.now(),
      R = { steps: [], shown: [], dialogs: [], errors: [], skipped: [], downloads: 0, synthetic: !o.id };
    const zones = new Set(o.zones && o.zones.length ? o.zones : ZONES);
    if (o.slides === false) zones.delete('staffs');
    if (o.reports === false) zones.delete('rapports');
    {
      const bad = [...zones].filter(z => !ZONES.includes(z));
      if (bad.length) throw new Error('zone inconnue : ' + bad.join(', ') + ' (zones : ' + ZONES.join(', ') + ')');
    }
    R.zones = [...zones];
    const on = z => zones.has(z);
    // fenêtre trop petite : l'application replie des volets et une partie du parcours disparaîtrait sans le dire
    R.window = innerWidth + ' × ' + innerHeight;
    if (innerWidth < MIN_W || innerHeight < MIN_H)
      R.skipped.push(`fenêtre ${R.window} plus petite que ${MIN_W} × ${MIN_H}`);
    {
      const l = await L.list(),
        x = o.id ? { id: o.id } : l.find(y => y.subject === 'SYNT0001' || y.pseudo === 'SYNT-COMPLET');
      if (!x) throw new Error('sujet synthétique absent de la bibliothèque');
      await A.openDossier(x.id, { quiet: true });
      await sleep(2500);
      await A.flushSave();
      await sleep(500);
    }
    R.disk0 = await disk();
    // le dossier tel qu'il s'enregistre (sans l'état d'affichage, rangé à part)
    const snap = () => {
      const s = JSON.parse(JSON.stringify(S.recordOf(A.dossier), (k, v) => (HID.has(k) ? undefined : v)));
      for (const k of VOL) delete s[k];
      return s;
    };
    const where = () =>
      (new Error().stack || '')
        .split('\n')
        .slice(3, 9)
        .map(l => (l.match(/at (?:async )?(?:Object\.|SV\.app\.|HTML\w+\.)?([\w$.<>]+)/) || [])[1])
        .filter(x => x && !/^(Array|Promise|new|eval)/.test(x))
        .join(' ← ');
    let calls = [],
      prev = snap();
    const undo = [];
    for (const fn of [
      'save',
      'writeFile',
      'removeFile',
      'renameFile',
      'snapshot',
      'restorePoint',
      'saveSettings',
      'putModel',
      'removeModel',
      'writeRootFile',
      'remove',
      'purge',
    ]) {
      const f = L[fn];
      if (typeof f !== 'function') continue;
      L[fn] = function (...a) {
        calls.push({
          fn: 'Library.' + fn,
          arg: typeof a[1] === 'string' ? a[1] : typeof a[0] === 'string' ? a[0] : '',
        });
        return f.apply(this, a);
      };
      undo.push(() => {
        L[fn] = f;
      });
    }
    {
      const f = A.scheduleSave;
      A.scheduleSave = function () {
        calls.push({ fn: 'scheduleSave', arg: where() });
        return f.apply(this, arguments);
      };
      undo.push(() => {
        A.scheduleSave = f;
      });
    }
    {
      const f = A.download;
      A.download = function () {
        R.downloads++;
      };
      undo.push(() => {
        A.download = f;
      });
    }
    {
      const c = window.confirm,
        p = window.prompt,
        al = window.alert;
      window.confirm = m => {
        R.dialogs.push('confirm : ' + String(m).slice(0, 100));
        return false;
      };
      window.prompt = m => {
        R.dialogs.push('prompt : ' + String(m).slice(0, 100));
        return null;
      };
      window.alert = m => {
        R.dialogs.push('alert : ' + String(m).slice(0, 100));
      };
      undo.push(() => {
        window.confirm = c;
        window.prompt = p;
        window.alert = al;
      });
    }
    {
      const onErr = e => R.errors.push(String((e && (e.message || (e.reason && e.reason.message))) || e).slice(0, 200)),
        ce = console.error;
      window.addEventListener('error', onErr);
      window.addEventListener('unhandledrejection', onErr);
      console.error = function (...a) {
        R.errors.push(
          a
            .map(x => String((x && x.message) || x))
            .join(' ')
            .slice(0, 200)
        );
        return ce.apply(this, a);
      };
      undo.push(() => {
        window.removeEventListener('error', onErr);
        window.removeEventListener('unhandledrejection', onErr);
        console.error = ce;
      });
    }
    const step = async (label, fn, wait, wIdle) => {
      const ts = Date.now();
      try {
        if (fn) await fn();
      } catch (e) {
        R.steps.push({ step: label, error: String(e.message || e).slice(0, 300), ms: Date.now() - ts });
        return;
      }
      if (o.fixed) await sleep(wait || 700);
      else await settle(Math.max(wait || 700, 1500) * 2);
      if (wIdle) {
        try {
          await idle();
        } catch (e) {}
        await settle(1500);
      }
      const cur = snap(),
        paths = diff(prev, cur, '', []);
      prev = cur;
      R.steps.push({ step: label, paths, calls, ms: Date.now() - ts });
      calls = [];
    };
    try {
      const d = A.dossier;
      await step('ouverture du dossier (synthèse)', null, 1500);
      if (on('vues'))
        for (const st of A.parcours())
          for (const [v] of A.navViews[st.kind] || A.navViews.dossier)
            await step('vue · ' + st.label + ' › ' + v, () => A.go({ stage: st.key, view: v }), 900);
      // vues qui ne sont plus des onglets : planification, localisation des plots, captures, analyses (ouvertes depuis leur onglet)
      if (on('vues'))
        for (const ex of d.explorations)
          for (const v of ex.kind === 'seeg' ? ['planif', 'loc', 'galerie', 'analyses'] : ['galerie', 'analyses'])
            await step(
              'vue · ' + ex.label + ' › ' + v + ' (hors onglets)',
              () => A.go({ stage: 'ex:' + ex.id, view: v }),
              1100
            );
      if (on('crises'))
        for (const z of d.seizures) {
          const lab = (z.explorationId ? S.byId(d.explorations, z.explorationId).label : 'Dossier') + ' › ' + z.label;
          await step('crise · ' + lab, () => A.go({ seizureId: z.id }), 1200);
          // un onglet présent mais replié (fenêtre trop étroite : volets repliés) n'est pas sauté en silence : il est compté
          const tabs = [...document.querySelectorAll('#tabs button[data-tab]')].filter(b => !b.hidden);
          for (const b of tabs.filter(b => !b.offsetParent))
            R.skipped.push(`crise · ${lab} · onglet ${b.dataset.tab} (replié)`);
          for (const t of tabs.filter(b => b.offsetParent).map(b => b.dataset.tab))
            await step(`crise · ${lab} · onglet ${t}`, () => A.setTab(t), 500);
          // le tracé de la crise posé à côté des vues (onglet Quantifications), puis retiré
          const ex = z.explorationId && S.byId(d.explorations, z.explorationId);
          if (ex && S.seizureTrace(d, ex, z).state === 'linked') {
            await step(
              `crise · ${lab} · tracé à côté des vues`,
              async () => {
                await A.szDock(true);
                if (!A._iev || !A._iev.docked) throw new Error('le tracé n’est pas posé à côté des vues');
              },
              1200,
              true
            );
            await step(`crise · ${lab} · tracé retiré`, () => A.szDock(false), 600);
          }
        }
      if (on('traces'))
        for (const ex of d.explorations)
          for (const r of ex.recordings || []) {
            const lab = ex.label + ' › ' + r.title;
            await step(
              'tracé · ' + lab + ' · ouverture',
              async () => {
                A.go({ stage: 'ex:' + ex.id, view: 'analyses' });
                await sleep(700);
                await A.ieegOpen(A.ieegEx().recordings.find(x => x.id === r.id));
              },
              900,
              true
            );
            for (const m of A._iev ? A.ieegMethList() : []) {
              await step(
                `tracé · ${lab} · ${m}`,
                () => {
                  const b = document.querySelector(`.ie-side .ie-mt button[data-m='${m}']`);
                  if (b) b.click();
                  else A.ieegEIPanel(true, m);
                },
                700,
                true
              );
              if (['ei', 'cei', 'pei', 'fp', 'em'].includes(m)) {
                await sleep(600);
                const V = A._iev,
                  x = V.rec[m] && V.rec[m].last;
                R.shown.push({
                  what: lab + ' · ' + m,
                  stored: !!(x && x.rows && x.rows.length),
                  rows: document.querySelectorAll('.ie-mb table tr').length,
                });
              }
            }
            await step('tracé · ' + lab + ' · fermeture', () => A.ieegClose(), 500);
          }
      // bibliothèque d'anatomies (carte de l'onglet Anatomie · MNI) et fenêtre de correction de la segmentation
      if (on('anatomies') && S.anatomyList && S.anatomyList(d).length) {
        await step(
          'imagerie · anatomies du dossier',
          () => {
            A.ui.imTab = 'anat';
            A.go({ stage: 'dossier', view: 'imagerie' });
          },
          2500
        );
        for (const row of S.anatomyList(d)) {
          const an = row.an,
            lab = 'anatomie ' + (an.code || an.id);
          if (!row.service && row.onRef) {
            await step(
              lab + ' · affichée en 3D',
              () => {
                A.anatShowToggle(an.id, true);
                A.renderAnatCard();
              },
              1500
            );
            await step(
              lab + ' · masquée en 3D',
              () => {
                A.anatShowToggle(an.id, false);
                A.renderAnatCard();
              },
              800
            );
          }
          await step(lab + ' · époque et date (fenêtre ouverte)', () => A.anatEpochDialog(an), 500);
          await step(
            lab + ' · époque et date (fermée sans enregistrer)',
            () => {
              const m = [...document.querySelectorAll('.modal')].pop();
              if (!m || !m.querySelector('.modal-head .close')) throw new Error('fenêtre « Époque et date » absente');
              m.querySelector('.modal-head .close').click();
              if (document.body.contains(m)) throw new Error('fenêtre « Époque et date » restée ouverte');
            },
            400
          );
          await step(
            lab + ' · correction de la segmentation (ouverte)',
            async () => {
              await A.segEditOpen({ anatomyId: an.id });
              if (!document.getElementById('segEdit')) throw new Error('fenêtre de correction absente');
            },
            2500
          );
          await step(lab + ' · correction de la segmentation · couche VEP', () => click('#segEdit [data-l=vep]'), 800);
          await step(lab + ' · correction de la segmentation (fermée)', () => click('#segEdit [data-a=x]'), 500);
        }
      }
      if (on('staffs'))
        for (const m of d.meetings) {
          const lab = 'Staff ' + m.date;
          await step(lab + ' · préparer', () => A.go({ stage: 'meet:' + m.id, view: 'preparer' }), 1200);
          await step(lab + ' · présenter', () => A.openPresentation(m), 1500);
          const n = A._pres ? A._pres.slides.length : 0;
          for (let i = 0; i < n; i++) {
            const s = A._pres.slides[i];
            await step(
              `${lab} · page ${i + 1} (${(s.sec || '') + ' / ' + (s.title || '')})`,
              () => A.presentShow(i),
              700
            );
          }
          await step(lab + ' · fin du diaporama', () => A.closePresentation(), 600);
        }
      if (on('rapports')) {
        for (const ex of d.explorations.filter(e => e.kind === 'seeg')) {
          await step(
            'rapport SEEG · ' + ex.label,
            () => {
              A.go({ stage: 'ex:' + ex.id, view: 'rapport' });
              A.seegReportDialog(ex);
              click('.modal .modal-foot .ok');
            },
            3000
          );
          try {
            await until(() => !A._reportBusy, 300000, 'rapport SEEG');
          } catch (e) {}
          await step('rapport SEEG · ' + ex.label + ' · fin', null, 1500);
        }
        await step(
          'rapport du dossier',
          () => {
            A.go({ stage: 'dossier', view: 'synthese' });
            A.reportDialog();
            click('.modal .modal-foot .ok');
          },
          3000
        );
        try {
          await until(() => !A._reportBusy, 300000, 'rapport du dossier');
        } catch (e) {}
        await step('rapport du dossier · fin', null, 1500);
      }
      await step(
        'retour au dossier, enregistrement automatique échu',
        () => A.go({ stage: 'dossier', view: 'synthese' }),
        2500
      );
      await A.flushSave();
      await sleep(800);
      await step('après le dernier enregistrement', null, 300);
      R.disk1 = await disk();
    } finally {
      undo.reverse().forEach(f => f());
    }
    R.errors = R.errors.filter(e => !/favicon/.test(e));
    R.seconds = Math.round((Date.now() - t0) / 1000);
    return R;
  }

  /** constat d'un parcours : { ok, checks: [[bool, phrase]], hard, lazy, soft, scheduled, written, dossier } */
  function verdict(R) {
    const norm = p => p.replace(/\[\d+\]/g, '[]').replace(/\.sz\.\w+\./, '.sz.<crise>.'),
      cat = p =>
        VIEW_STATE.some(r => r.test(p.slice(2))) ? 'soft' : LAZY.some(r => r.test(p.slice(2))) ? 'lazy' : 'hard';
    const V = { hard: {}, lazy: {}, soft: {}, scheduled: {}, written: {}, checks: [] };
    let saves = 0,
      vw = 0;
    for (const s of R.steps) {
      for (const p of s.paths || []) (V[cat(p)][norm(p)] = V[cat(p)][norm(p)] || []).push(s.step);
      for (const c of s.calls || []) {
        if (c.fn === 'scheduleSave') (V.scheduled[c.arg || '?'] = V.scheduled[c.arg || '?'] || []).push(s.step);
        else if (c.fn === 'Library.save') saves++;
        else if (c.fn === 'Library.writeFile' && VIEW_FILE.test(c.arg)) vw++;
        else if (c.fn !== 'Library.snapshot')
          (V.written[c.fn + ' ' + c.arg] = V.written[c.fn + ' ' + c.arg] || []).push(s.step);
      }
    }
    const first = o =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v[0] + (v.length > 1 ? `  (+${v.length - 1})` : '')]));
    const chk = (c, m) => V.checks.push([!!c, m]),
      broken = R.steps.filter(s => s.error),
      n = Object.keys;
    const lost = R.shown.filter(x => x.stored && x.rows < 2).map(x => x.what),
      nSt = R.shown.filter(x => x.stored).length;
    const badW = n(V.written).filter(k => !CACHES.some(r => r.test(k.split(' ').slice(1).join(' '))));
    const d0 = R.disk0,
      d1 = R.disk1 || R.disk0,
      dd = diff(d0.raw, d1.raw, '', []).filter(
        x => !['updated', 'revision', 'writer', 'writer.app', 'writer.build'].includes(x.slice(2)) && cat(x) === 'hard'
      );
    const fd = [...new Set(n(d0.files).concat(n(d1.files)))]
      .filter(
        f =>
          d0.files[f] !== d1.files[f] &&
          !CACHES.some(r => r.test(f)) &&
          !f.startsWith('history/') &&
          !/(^|\/)\.lock$/.test(f) // verrou rafraîchi par la session : pas une écriture du dossier
      )
      .sort();
    const leak = ['ui', 'sliceViews']
      .filter(k => k in d1.raw)
      .concat(
        (d1.raw.explorations || []).flatMap(e =>
          ['views', 'montageDefault']
            .filter(k => k in e)
            .map(k => 'explorations[].' + k)
            .concat((e.recordings || []).some(r => 'view' in r) ? ['recordings[].view'] : [])
        ),
        (d1.raw.seizures || []).some(z => 'views' in z) ? ['seizures[].views'] : []
      );
    chk(
      !broken.length,
      `tous les pas ont pu être ouverts (${R.steps.length})` +
        (broken.length
          ? ' — en erreur : ' +
            broken
              .slice(0, 6)
              .map(b => b.step + ' : ' + b.error)
              .join(' | ')
          : '')
    );
    if (R.shown.length)
      chk(
        (nSt >= 5 || !R.synthetic) && !lost.length,
        `les résultats rangés restent montrés à l’ouverture de leur onglet (${nSt} tables : EI, cEI, PEI, empreinte, EM)` +
          (lost.length ? ' — vides : ' + lost.join(', ') : '')
      );
    chk(
      !(R.skipped || []).length,
      'aucune partie du parcours sautée' +
        ((R.skipped || []).length ? ' — ' + R.skipped.length + ' : ' + R.skipped.slice(0, 4).join(' | ') : '')
    );
    chk(
      !R.dialogs.length,
      'aucune fenêtre de confirmation pendant le parcours' +
        (R.dialogs.length ? ' : ' + R.dialogs.slice(0, 4).join(' | ') : '')
    );
    chk(
      !R.errors.length,
      'aucune erreur de console' + (R.errors.length ? ' : ' + R.errors.slice(0, 4).join(' | ') : '')
    );
    chk(
      !n(V.hard).length,
      `le dossier en mémoire ne change pas en regardant (${n(V.hard).length} chemin(s) modifié(s))`
    );
    chk(!badW.length, `aucun fichier écrit, déplacé ou retiré en regardant (${badW.length})`);
    chk(
      !dd.length,
      `dossier rangé identique après le parcours (${dd.length} différence(s))` +
        (dd.length ? ' : ' + dd.slice(0, 8).join(', ') : '')
    );
    chk(
      d0.raw.revision === d1.raw.revision && d0.history === d1.history,
      `le dossier n'a pas été réécrit : révision ${d0.raw.revision} → ${d1.raw.revision}, historique ${d0.history} → ${d1.history} révision(s)`
    );
    if (R.synthetic)
      chk(
        !leak.length,
        'aucun état d’affichage dans le dossier rangé' +
          (leak.length ? ' — trouvé : ' + [...new Set(leak)].join(', ') : '')
      );
    chk(
      !fd.length,
      `fichiers du sujet identiques (${n(d0.files).length} avant, ${n(d1.files).length} après)` +
        (fd.length ? ' — changés : ' + fd.slice(0, 8).join(', ') : '')
    );
    {
      const K = SV.Store.linkCheck(SV.app.dossier);
      V.links = {
        defs: K.defs,
        links: K.links,
        dangling: K.dangling.length,
        trashed: K.trashed.length,
        at: [
          ...new Set(K.dangling.map(x => x.at.replace(/\[\d+\]/g, '[]').replace(/[A-Za-z][a-z0-9]{14}/g, '<id>'))),
        ].slice(0, 12),
      };
    }
    const slow = R.steps
      .filter(s => s.ms)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 8)
      .map(s => s.step + ' : ' + (s.ms / 1000).toFixed(1) + ' s');
    return {
      zones: R.zones,
      window: R.window,
      skipped: (R.skipped || []).length,
      slow,
      links: V.links,
      ok: V.checks.every(c => c[0]),
      checks: V.checks,
      steps: R.steps.length,
      seconds: R.seconds,
      downloads: R.downloads,
      saves,
      viewWrites: vw,
      hard: first(V.hard),
      lazy: first(V.lazy),
      soft: n(V.soft).length,
      scheduled: first(V.scheduled),
      written: first(V.written),
      dossier: dd,
    };
  }

  /** dans le navigateur d'un poste : sujet construit dans le stockage du navigateur (pas dans le répertoire de la bibliothèque),
   *  parcouru, puis retiré. Recharger la page ensuite rend la bibliothèque du poste. → { ok, build, verdict } */
  async function run(base, o) {
    o = o || {};
    const A = SV.app,
      L = SV.Library,
      keep = { mode: L.mode, root: L.root, dirs: L.dirs, rootName: L.rootName },
      out = {};
    if (A.dossier) {
      await A.flushSave();
      await L.unlock(A.dossier);
      A.dossier = null;
      A.ctx = null;
    }
    L.mode = 'browser';
    L.root = null;
    L.dirs = new Map();
    try {
      for (const x of await L.list()) if (x.subject === 'SYNT0001' || x.pseudo === 'SYNT-COMPLET') await L.purge(x.id); // reste d'un essai interrompu
      const inp = await fetchInputs(base || 'essais/');
      out.build = await build(inp);
      say(
        'sujet construit en ' + out.build.seconds + ' s',
        out.build.missing.length ? 'manque : ' + out.build.missing.join(' ; ') : 'complet'
      );
      const R = await walk(o);
      out.verdict = verdict(R);
      out.ok = !out.build.missing.length && out.verdict.ok;
      say('parcours : ' + R.steps.length + ' pas en ' + R.seconds + ' s');
      if (o.keep !== true) {
        const id = A.dossier && A.dossier.id;
        if (id) {
          await L.unlock(A.dossier);
          A.dossier = null;
          A.ctx = null;
          await L.purge(id);
        }
      }
    } catch (e) {
      out.ok = false;
      out.error = String((e && e.stack) || e).slice(0, 600);
    } finally {
      L.mode = keep.mode;
      L.root = keep.root;
      L.dirs = keep.dirs;
      L.rootName = keep.rootName;
    }
    window.__epitest = out;
    return out;
  }

  /** contrôle court de la bibliothèque du poste (2 à 3 min au plus) : chaque sujet listé est relu tel qu'il est rangé, sans
   *  l'ouvrir (pas de verrou posé), sans rien écrire. Rend seulement des comptes et des messages d'erreur sans nom.
   *  → { ok, subjects, readable, failed, errors, seconds } */
  async function quick() {
    const L = SV.Library,
      t0 = Date.now(),
      errs = [],
      ce = console.error,
      onErr = e => errs.push(1);
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    console.error = function (...a) {
      errs.push(1);
      return ce.apply(this, a);
    };
    const w0 = {};
    for (const fn of [
      'save',
      'writeFile',
      'removeFile',
      'renameFile',
      'writeRootFile',
      'saveSettings',
      'remove',
      'purge',
    ])
      if (typeof L[fn] === 'function') {
        w0[fn] = L[fn];
        L[fn] = () => {
          throw new Error('écriture refusée pendant le contrôle court');
        };
      }
    const out = { subjects: 0, readable: 0, failed: [] };
    try {
      const list = await L.list();
      out.subjects = list.length;
      for (const [i, x] of list.entries()) {
        try {
          const raw = await L.loadRaw(x.id);
          if (raw && typeof raw === 'object') {
            SV.Store.normalize(JSON.parse(JSON.stringify(raw)));
            out.readable++;
          } else out.failed.push('sujet n° ' + (i + 1) + ' : vide');
        } catch (e) {
          out.failed.push('sujet n° ' + (i + 1) + ' : ' + String((e && e.name) || 'erreur'));
        }
      }
    } finally {
      Object.assign(L, w0);
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onErr);
      console.error = ce;
    }
    out.errors = errs.length;
    // erreurs rattrapées depuis l'ouverture de la page (SV.U.warn) : endroits seulement, jamais de contenu
    out.warned = Object.keys((SV.U && SV.U.warned) || {});
    out.seconds = Math.round((Date.now() - t0) / 1000);
    out.ok = out.readable === out.subjects && !out.errors;
    return out;
  }

  window.EpiTest = {
    quick,
    ZONES,
    build,
    manifest,
    missing,
    fetchInputs,
    walk,
    verdict,
    run,
    NEED_ENTITIES,
    NEED_METHODS,
    VIEW_STATE,
    LAZY,
    CACHES,
  };
})();
