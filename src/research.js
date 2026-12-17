/* EpiScope — research.js (v2.0.0) : production d'un jeu de données de recherche BIDS anonymisé (sans DOM, testable sous Node).
 *
 *  EpiScope produit et range les données ; l'exploration de la base (cohortes, requêtes) sera l'affaire d'un outil séparé.
 *  Ce module décrit, pour un dossier, tous les fichiers d'un export BIDS (spécification BIDS 1.10, extension iEEG) :
 *    - brut : sub-<code>/[sub-<code>_sessions.tsv] ses-<session>/<ieeg|eeg>/ … _ieeg.edf (en-tête anonymisé, dates décalées),
 *      _channels.tsv, _events.tsv (débuts et fins de crises, annotations), _ieeg.json / _eeg.json, _scans.tsv,
 *      _space-ScanRAS_electrodes.tsv + _coordsystem.json (repère du T1 du patient), _space-MNI152NLin2009bAsym_electrodes.tsv
 *      + _coordsystem.json (vers le gabarit MNI 2009b depuis la v3.0.0 ; MNI305 avant), anat/…_T1w.nii.gz (option) ;
 *    - dérivés EpiScope (derivatives/episcope/sub-<code>/) : crises, sémiologie signe par signe, stimulations,
 *      thermocoagulations, résultats des analyses par plot (avec méthode et version), clinique (étiologie, lésions,
 *      chirurgie, devenir), transformation vers MNI 2009b.
 *  Anonymisation : code neutre seulement (jamais d'identité), dates décalées d'un nombre de jours propre au sujet (gardé
 *  dans la bibliothèque clinique, le même d'un export à l'autre), âges au lieu des dates de naissance, pas de vidéos ni de
 *  captures, textes libres exclus ; le contrôle final (scanSecrets) cherche l'identité du patient dans chaque fichier.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    B = SV.BIDS,
    MNI = (SV.Store && SV.Store.TEMPLATE_SPACE) || 'MNI152NLin2009bAsym';
  const VERSION = '1.10.0';
  const tsv = (cols, rows) =>
    cols.join('\t') +
    '\n' +
    rows
      .map(r =>
        cols
          .map(c => {
            const v = r[c];
            return v == null || v === '' ? 'n/a' : String(v).replace(/[\t\n\r]+/g, ' ');
          })
          .join('\t')
      )
      .join('\n') +
    (rows.length ? '\n' : '');
  const json = o => JSON.stringify(o, null, 2) + '\n';
  const pad = n => String(n).padStart(2, '0');
  const r2 = v => (v == null || !isFinite(v) ? null : Math.round(v * 100) / 100);

  // ---------------------------------------------------------------- dates décalées, âges
  /** décalage propre à un sujet : 1 à 3 ans en arrière, en jours entiers (le jour de la semaine n'est pas gardé) */
  const newShift = rnd => -(365 + Math.floor((rnd || Math.random)() * 730));
  /** date ou date-heure ISO décalée de days jours (heure du jour gardée) ; '' si illisible */
  function shiftIso(iso, days) {
    const s = String(iso || ''),
      m = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?/.exec(s);
    if (!m) return '';
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]) + days * 864e5,
      x = new Date(t);
    return (
      `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}` +
      (m[4] ? (m[4].length === 6 ? m[4] + ':00' : m[4].slice(0, 9)) : '')
    );
  }
  /** âge (années, une décimale) à une date ; naissance : identité (AAAA-MM-JJ), sinon année / mois du patient ; plus de
   *  89 ans → « 89+ » (pratique d'anonymisation courante) */
  function ageAt(d, iso) {
    const I = d.identity || {},
      P = d.patient || {},
      m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return '';
    let b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(I.birthDate || '')),
      bt;
    if (b) bt = Date.UTC(+b[1], +b[2] - 1, +b[3]);
    else if (P.birthYear) bt = Date.UTC(+P.birthYear, (+P.birthMonth || 7) - 1, P.birthMonth ? 15 : 1);
    else return '';
    const a = (Date.UTC(+m[1], +m[2] - 1, +m[3]) - bt) / (365.25 * 864e5);
    if (!isFinite(a) || a < 0) return '';
    return a >= 89 ? '89+' : Math.round(a * 10) / 10;
  }

  // ---------------------------------------------------------------- en-têtes des fichiers de signaux
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  /** EDF / BDF : en-tête anonymisé (patient « X X X X », enregistrement « Startdate <date décalée> X X X ») et date de début
   *  décalée de days jours (octets 168–176) ; signal inchangé. Avant 1985 (limite du format), la date est ramenée au 01.01.85. */
  function edfAnonShift(bytes, days) {
    const u = new Uint8Array(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    if (u.length < 256) return u;
    const out = u.slice(0),
      put = (off, len, s) => {
        for (let i = 0; i < len; i++) out[off + i] = i < s.length ? s.charCodeAt(i) & 127 : 32;
      };
    const sd = String.fromCharCode.apply(null, u.subarray(168, 176)),
      m = /^(\d{2})\.(\d{2})\.(\d{2})$/.exec(sd);
    let y = 1985,
      mo = 1,
      dd = 1;
    if (m) {
      const yy = +m[3],
        Y = yy >= 85 ? 1900 + yy : 2000 + yy,
        x = new Date(Date.UTC(Y, +m[2] - 1, +m[1]) + (days || 0) * 864e5);
      y = x.getUTCFullYear();
      mo = x.getUTCMonth() + 1;
      dd = x.getUTCDate();
      if (y < 1985) {
        y = 1985;
        mo = 1;
        dd = 1;
      }
    }
    put(8, 80, 'X X X X');
    put(88, 80, `Startdate ${pad(dd)}-${MON[mo - 1]}-${y} X X X`);
    put(168, 8, `${pad(dd)}.${pad(mo)}.${String(y).slice(2)}`);
    return out;
  }
  /** BrainVision .vmrk : dates des segments (« New Segment », AAAAMMJJhhmmssµµµµµµ) décalées */
  function vmrkShift(text, days) {
    return String(text).replace(
      /(New Segment,[^,\n]*,\d+,\d+,\d+,)(\d{4})(\d{2})(\d{2})(\d{6,12})/g,
      (all, pre, Y, Mo, D, rest) => {
        const x = new Date(Date.UTC(+Y, +Mo - 1, +D) + days * 864e5);
        return pre + x.getUTCFullYear() + pad(x.getUTCMonth() + 1) + pad(x.getUTCDate()) + rest;
      }
    );
  }

  // ---------------------------------------------------------------- un dossier → fichiers de l'export
  /** identifiants neutres des crises d'un dossier (ordre chronologique) : sz-01, sz-02… */
  function seizureCodes(d) {
    const L = d.seizures
      .slice()
      .sort(
        (a, b) =>
          String(a.datetime || '').localeCompare(String(b.datetime || '')) || String(a.id).localeCompare(String(b.id))
      );
    return new Map(L.map((z, i) => [z.id, 'sz-' + pad(i + 1)]));
  }
  const chType = c => {
    const t = String(c.type || '').toUpperCase();
    if (/ECG|EKG/.test(t) || /^(ECG|EKG)/i.test(c.name)) return 'ECG';
    if (/EMG/.test(t)) return 'EMG';
    if (/EOG/.test(t)) return 'EOG';
    if (/SEEG/.test(t)) return 'SEEG';
    if (/ECOG/.test(t)) return 'ECOG';
    if (/EEG/.test(t)) return 'EEG';
    return t || 'MISC';
  };

  /** table des voies d'un tracé (BIDS `_channels.tsv`) */
  const recChannelsTsv = r =>
    tsv(
      ['name', 'type', 'units', 'low_cutoff', 'high_cutoff', 'status'],
      (r.channels || []).map(c => ({
        name: c.name,
        type: chType(c),
        units: 'µV',
        status: c.status === 'bad' ? 'bad' : 'good',
      }))
    );
  /** table des évènements d'un tracé (BIDS `_events.tsv`) : crises marquées (début, fin) puis annotations du fichier ; temps en
   *  secondes depuis le début du fichier ; codeOf(id de crise) → son code */
  function recEventsTsv(r, codeOf, opts) {
    const ev = [];
    for (const [zid, sl] of Object.entries(r.sz || {})) {
      const mk = sl && sl.marks;
      if (!mk) continue;
      const c = codeOf(zid) || '';
      if (mk.onset != null)
        ev.push({
          onset: r2(mk.onset),
          duration: mk.end != null ? r2(mk.end - mk.onset) : 0,
          trial_type: 'seizure',
          value: c,
          seizure_id: c,
        });
      for (const u of mk.user || [])
        ev.push({ onset: r2(u.t), duration: 0, trial_type: 'mark', value: '', seizure_id: c });
    }
    // plages intercritiques du tracé (auteur, 5 décembre) : bornes, vigilance et traitement en listes fermées — jamais le titre ni la lecture (textes libres)
    for (const p of (opts && opts.periods) || []) {
      if (p.recId !== r.id) continue;
      const a = p.t0 || 0,
        b = p.t1 != null ? p.t1 : r.duration || a;
      ev.push({
        onset: r2(a),
        duration: r2(Math.max(0, b - a)),
        trial_type: 'interictal_period',
        value: [p.vig || '', p.treat || ''].filter(Boolean).join(' ') || 'n/a',
        seizure_id: '',
      });
    }
    for (const x of r.events || [])
      if (!opts || opts.fileEvents !== false)
        ev.push({
          onset: r2(x.onset),
          duration: r2(x.duration || 0),
          trial_type: 'annotation',
          value: x.label,
          seizure_id: '',
        });
    ev.sort((a, b) => a.onset - b.onset);
    return tsv(['onset', 'duration', 'trial_type', 'value', 'seizure_id'], ev);
  }
  /** lot 6h — tables BIDS de la bibliothèque (clinique, non anonymisée) : à côté de chaque tracé rangé sous un nom BIDS, sa table
   *  des voies et celle de ses évènements (codes de crise du dossier : sz-0003). Rien n'est écrit ici.
   *  → { files: [{ path (dans le répertoire du sujet), text, recId }], skipped (tracés sans nom BIDS) } */
  function libraryTables(d) {
    const out = { files: [], skipped: 0 },
      code = new Map((d.seizures || []).map(z => [z.id, z.code || '']));
    for (const ex of d.explorations || [])
      for (const r of ex.recordings || []) {
        const F = r.files || {},
          main = F.edf || F.bdf || F.vhdr;
        if (!main) continue;
        const m = /^(.*)_(?:ieeg|eeg)\.(?:edf|bdf|vhdr)$/i.exec(main);
        if (!m) {
          out.skipped++;
          continue;
        }
        if (S.bindRec) S.bindRec(r);
        if ((r.channels || []).length)
          out.files.push({ path: m[1] + '_channels.tsv', text: recChannelsTsv(r), recId: r.id });
        out.files.push({
          path: m[1] + '_events.tsv',
          text: recEventsTsv(r, zid => code.get(zid) || '', { periods: ex.periods || [] }),
          recId: r.id,
        });
      }
    return out;
  }

  /** opts : { shift (jours), includeT1, signLabel(id) → libellé, atlasLabel(index) → région, regions: { exId: { plot: région } },
   *           version (EpiScope) } → { sub, files: [{ path, text } | { path, src: { file, kind: 'edf'|'vmrk'|'copy' } }], notes } */
  function buildSubject(d, opts) {
    opts = opts || {};
    const sub = B.subOf(d),
      days = opts.shift || 0,
      files = [],
      notes = [],
      codes = seizureCodes(d),
      P = d.patient || {};
    const add = (path, text) => files.push({ path: `sub-${sub}/` + path, text }),
      der = (path, text) => files.push({ path: `derivatives/episcope/sub-${sub}/` + path, text });
    const exs = S.explorationsSorted(d),
      first = exs.find(e => e.start) || null,
      T = d.anatomy && d.anatomy.toTemplate ? Array.from(d.anatomy.toTemplate) : null;
    const apply = (M, p) => [
      M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3],
      M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
      M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11],
    ];
    const sessions = [];
    for (const ex of exs) {
      const ses = B.sesOf(d, ex),
        recs = (ex.recordings || []).filter(r => r.files && Object.keys(r.files).length),
        scans = [];
      for (const r of recs) {
        S.bindRec && S.bindRec(r);
        const dt = B.datatypeOf(ex, r),
          e = B.recEntities(d, ex, r),
          base = B.name(Object.assign({}, e, { suffix: '', ext: '' })).replace(/_$/, ''),
          dir = `ses-${ses}/${dt}/`;
        for (const [k, p] of Object.entries(r.files)) {
          if (!p || !/^(edf|bdf|vhdr|vmrk|eeg)$/.test(k)) continue;
          const part = B.recPart(k, dt, p),
            nm = B.name(Object.assign({}, e, part));
          files.push({
            path: `sub-${sub}/${dir}${nm}`,
            src: {
              file: p,
              kind: k === 'edf' || k === 'bdf' ? 'edf' : k === 'vmrk' ? 'vmrk' : k === 'vhdr' ? 'vhdr' : 'copy',
            },
          });
          if (k === 'edf' || k === 'bdf' || k === 'vhdr')
            scans.push({
              filename: `${dt}/${nm}`,
              acq_time: r.clock && r.clock.start ? shiftIso(r.clock.start, days).slice(0, 19) : '',
            });
        }
        add(dir + base + '_channels.tsv', recChannelsTsv(r));
        add(
          dir + base + '_events.tsv',
          recEventsTsv(r, zid => codes.get(zid) || '', Object.assign({}, opts, { periods: ex.periods || [] }))
        );
        const n = t => (r.channels || []).filter(c => chType(c) === t).length;
        add(
          dir + base + `_${dt}.json`,
          json(
            Object.assign(
              {
                TaskName: e.task,
                SamplingFrequency: r.fs || 'n/a',
                PowerLineFrequency: r.line || 50,
                SoftwareFilters: 'n/a',
                RecordingDuration: r2(r.duration),
                RecordingType: r.clock && (r.clock.blocks || []).length > 1 ? 'discontinuous' : 'continuous',
              },
              dt === 'ieeg'
                ? {
                    iEEGReference: 'voir channels.tsv (référence d’enregistrement)',
                    SEEGChannelCount: n('SEEG'),
                    ECOGChannelCount: n('ECOG'),
                    EEGChannelCount: n('EEG'),
                    ECGChannelCount: n('ECG'),
                    MiscChannelCount: n('MISC'),
                  }
                : {
                    EEGReference: 'référence d’enregistrement',
                    EEGChannelCount: n('EEG'),
                    ECGChannelCount: n('ECG'),
                    MiscChannelCount: n('MISC'),
                  }
            )
          )
        );
      }
      // électrodes (SEEG) : repère du T1 du patient, et MNI 2009b (MNI152NLin2009bAsym) si la transformation existe
      const el = (ex.electrodes || []).filter(s => s.real && s.real.contacts),
        reg = (opts.regions || {})[ex.id] || {};
      // v2.1.0 : contacts dans la résection (procédures dont la SEEG de référence est cette exploration) ; région VEP figée à la validation
      const resProcs = (d.procedures || []).filter(
          p =>
            p.resection &&
            (p.resection.contacts || []).length &&
            S.resectionExploration &&
            S.resectionExploration(d, p) === ex
        ),
        resK = new Set(resProcs.flatMap(p => p.resection.contacts.map(c => c.e + ':' + c.k)));
      // ligne v4, lot 5f : plot dans la cavité selon le recalage de l'IRM post-opératoire (rigide / déformable), et déplacement du tissu du plot entre l'IRM de référence et l'IRM post-opératoire
      const cavOf = kind => {
        const P = (d.procedures || []).filter(
          p =>
            p.resection &&
            p.resection.inside &&
            p.resection.inside[kind] &&
            S.resectionExploration &&
            S.resectionExploration(d, p) === ex
        );
        return P.length ? new Set(P.flatMap(p => p.resection.inside[kind].contacts.map(c => c.e + ':' + c.k))) : null;
      };
      const cavR = cavOf('rigid'),
        cavD = cavOf('deformable'),
        dSet = S.derivedSetOf ? S.derivedSetOf(ex) : null,
        shiftOf = new Map(
          dSet && S.contactShifts ? S.contactShifts(ex, dSet).rows.map(r => [r.eid + ':' + r.k, r.mm]) : []
        ),
        tf = (set, id) => (set ? (set.has(id) ? 'true' : 'false') : 'n/a');
      const locSt = s => {
        try {
          const m = SV.Trust && SV.Trust.of.electrode(d, ex, s);
          return (m && m.status) || 'n/a';
        } catch (e) {
          return 'n/a';
        }
      }; // marque de confiance dans l'export
      if (el.length) {
        const rows = sp =>
          el.flatMap(s =>
            s.real.contacts.map((c, k) => {
              const nm = s.name.replace(/’/g, "'") + (k + 1),
                q = sp === MNI ? (S.toMNI ? S.toMNI(d, c) : apply(T, c)) : c,
                rg = S.contactRegion ? S.contactRegion(s, k + 1) : null;
              return {
                name: nm,
                x: r2(q[0]),
                y: r2(q[1]),
                z: r2(q[2]),
                size: 5.03,
                group: s.name.replace(/’/g, "'"),
                hemisphere: s.hemi || '',
                type: 'depth',
                manufacturer: s.maker || '',
                region_vep: rg ? rg.name : reg[nm] || '',
                resected: resProcs.length ? (resK.has(s.id + ':' + (k + 1)) ? 'true' : 'false') : 'n/a',
                in_cavity_rigid: tf(cavR, s.id + ':' + (k + 1)),
                in_cavity_deformable: tf(cavD, s.id + ':' + (k + 1)),
                brain_shift_mm: shiftOf.has(s.id + ':' + (k + 1)) ? shiftOf.get(s.id + ':' + (k + 1)) : 'n/a',
                cortical_by_signal: s.cortical && s.cortical[k + 1] ? 'true' : 'n/a',
                localisation_status: locSt(s),
              };
            })
          );
        const cols = [
          'name',
          'x',
          'y',
          'z',
          'size',
          'group',
          'hemisphere',
          'type',
          'manufacturer',
          'region_vep',
          'resected',
          'in_cavity_rigid',
          'in_cavity_deformable',
          'brain_shift_mm',
          'cortical_by_signal',
          'localisation_status',
        ];
        add(
          `ses-${ses}/ieeg/sub-${sub}_ses-${ses}_electrodes.json`,
          json({
            region_vep: {
              Description:
                'région de la parcellation VEP du patient (Wang et al. 2021) au plot, figée à la validation des électrodes (indépendante des versions ultérieures de l’atlas)',
            },
            resected: {
              Description:
                'plot compris dans la résection (liste déclarée ou cavité segmentée sur l’IRM post-opératoire)',
              Levels: { true: 'dans la résection', false: 'hors résection', 'n/a': 'non renseigné' },
            },
            in_cavity_rigid: {
              Description:
                'plot dans la cavité segmentée sur l’IRM post-opératoire recalée rigidement sur le T1 de référence (tolérance 1,5 mm)',
              Levels: { true: 'dans la cavité', false: 'hors de la cavité', 'n/a': 'non calculé' },
            },
            in_cavity_deformable: {
              Description:
                'plot dans la cavité segmentée sur l’IRM post-opératoire en recalage précis (elastix, affine puis B-spline, cavité grossière exclue) : tient compte du déplacement du cerveau après la résection',
              Levels: { true: 'dans la cavité', false: 'hors de la cavité', 'n/a': 'non calculé' },
            },
            brain_shift_mm: {
              Description:
                'distance entre la position mesurée du plot (repère du T1 de référence) et la position du même tissu dans l’IRM post-opératoire recalée rigidement, d’après la transformation déformable du recalage précis ; approximatif',
              Units: 'mm',
            },
            cortical_by_signal: {
              Description:
                'plot jugé cortical d’après son signal par une personne, quel que soit le tissu donné par la segmentation (region_vep)',
              Levels: { true: 'cortical d’après le signal', 'n/a': 'pas de jugement noté' },
            },
            localisation_status: {
              Description: 'état de la localisation de l’électrode sur le scanner (marque de confiance d’EpiScope)',
              Levels: {
                validated: 'vérifiée par une personne',
                check: 'à vérifier',
                auto: 'détectée automatiquement',
                stale: 'périmée : image de référence changée depuis',
                'n/a': 'non renseigné',
              },
            },
          })
        );
        add(`ses-${ses}/ieeg/sub-${sub}_ses-${ses}_space-ScanRAS_electrodes.tsv`, tsv(cols, rows('ScanRAS')));
        add(
          `ses-${ses}/ieeg/sub-${sub}_ses-${ses}_space-ScanRAS_coordsystem.json`,
          json({
            iEEGCoordinateSystem: 'ScanRAS',
            iEEGCoordinateUnits: 'mm',
            iEEGCoordinateSystemDescription: 'RAS scanner du T1 pré-opératoire de référence du patient',
            iEEGCoordinateProcessingDescription:
              'scanner post-implantation recalé sur le T1 (rigide), plots détectés puis validés dans EpiScope',
          })
        );
        if (T) {
          add(`ses-${ses}/ieeg/sub-${sub}_ses-${ses}_space-${MNI}_electrodes.tsv`, tsv(cols, rows(MNI)));
          const mm = S.mniMethod ? S.mniMethod(d) : 'affine',
            M0 = d.anatomy && d.anatomy.mni,
            MI = M0 && M0.method === 'elastix' && mm !== 'elastix' ? M0.previous : M0,
            EX = MI && MI.elastix;
          add(
            `ses-${ses}/ieeg/sub-${sub}_ses-${ses}_space-${MNI}_coordsystem.json`,
            json({
              iEEGCoordinateSystem: MNI,
              iEEGCoordinateUnits: 'mm',
              iEEGCoordinateSystemDescription:
                'gabarit MNI ICBM 152 non linéaire 2009b asymétrique (Fonov et al. 2009, 2011)',
              iEEGCoordinateProcessingDescription:
                mm === 'elastix'
                  ? `recalage dense du T1 du patient vers le gabarit MNI 2009b par elastix ${EX ? EX.version : ''} (WebAssembly, itk-wasm ${EX ? EX.itkWasm : ''}) : rigide → affine → B-spline, information mutuelle, pénalité de flexion, cerveaux masqués${EX && EX.jac ? ` ; jacobien négatif sur ${EX.jac.negPct} % du cerveau` : ''} ; transformation dans derivatives/anat (…_mode-elastix_xfm.json.gz)`
                  : mm === 'affine'
                    ? 'transformation affine 12 ddl du T1 du patient vers le gabarit MNI 2009b, estimée par EpiScope (centres de structures) ; voir derivatives/episcope'
                    : `transformation non linéaire du T1 du patient vers le gabarit MNI 2009b : spline de plaque mince 3D régularisée sur ${MI.n} centres de structures segmentées (λ par validation croisée, erreur de prédiction ${MI.loo.tps} mm contre ${MI.loo.affine} mm pour l’affine)${MI.template ? `, par le gabarit adapté à l’âge « ${MI.template.name} »` : ''} ; voir derivatives/episcope`,
              iEEGCoordinateProcessingReference:
                mm === 'elastix'
                  ? 'Klein et al. 2010 ; Shamonin et al. 2014 (elastix)'
                  : 'Fischl et al. 1999, fsaverage ; Bookstein 1989 (plaques minces)',
            })
          );
        } else
          notes.push(
            `${ex.label} : pas de transformation vers MNI 2009b (anatomie du patient non calculée) — électrodes dans le repère du T1 seulement`
          );
      }
      if (recs.length || el.length) {
        sessions.push({
          session_id: 'ses-' + ses,
          acq_time: ex.start ? shiftIso(ex.start, days) : '',
          exploration_type: ex.kind === 'other' ? ex.context || 'other' : ex.kind,
        });
        if (scans.length) add(`ses-${ses}/sub-${sub}_ses-${ses}_scans.tsv`, tsv(['filename', 'acq_time'], scans));
      }
      // dérivés de l'exploration : stimulations, thermocoagulations, résultats par plot
      if ((ex.stims || []).length)
        der(
          `ses-${ses}/sub-${sub}_ses-${ses}_stimulations.tsv`,
          tsv(
            [
              'pair',
              'mode',
              'frequency_hz',
              'pulse_ms',
              'duration_s',
              'intensity_ma',
              'clinical',
              'response_type',
              'afterdischarge',
              'seizure',
            ].concat(S.STIM_COLUMNS),
            ex.stims.map(s =>
              Object.assign(
                {
                  pair: `${String(s.elec || '').replace(/’/g, "'")}${s.c1}-${s.c2}`,
                  mode: s.mode,
                  frequency_hz: s.freq,
                  pulse_ms: s.pulse,
                  duration_s: s.dur,
                  intensity_ma: s.mA,
                  clinical: s.clin ? 1 : 0,
                  response_type: s.clin && SV.Seeg && SV.Seeg.clinTypeOf ? SV.Seeg.clinTypeOf(s) : '',
                  afterdischarge: s.ad ? 1 : 0,
                  seizure: s.sz ? 1 : 0,
                },
                S.stimColumns(s)
              )
            )
          )
        );
      if ((ex.thermo || []).length)
        der(
          `ses-${ses}/sub-${sub}_ses-${ses}_thermocoagulations.tsv`,
          tsv(
            ['pair', 'status', 'date'],
            ex.thermo.map(t => ({
              pair: `${String(t.elec || '').replace(/’/g, "'")}${t.c1}-${t.c2}`,
              status: S.thermoStatusOf(t),
              date: shiftIso(t.date, days),
            }))
          )
        );
      const qs = (ex.quant || []).filter(q => q.values && Object.keys(q.values).length);
      if (qs.length) {
        der(
          `ses-${ses}/sub-${sub}_ses-${ses}_results.tsv`,
          tsv(
            ['set', 'method', 'method_version', 'app_version', 'seizure_id', 'key', 'value', 'unit'],
            qs.flatMap(q => {
              const pv = q.resultId ? S.byId(d.results || [], q.resultId) : null;
              return Object.entries(q.values).map(([k, v]) => ({
                set: q.name,
                method: q.method || (pv && pv.method) || '',
                method_version: pv ? pv.methodVersion : '',
                app_version: pv && pv.app ? pv.app.version : '',
                seizure_id: q.seizureId ? codes.get(q.seizureId) || '' : '',
                key: k.replace(/’/g, "'"),
                value: v,
                unit: q.unit || '',
              }));
            })
          )
        );
      }
    }
    if (sessions.length) add(`sub-${sub}_sessions.tsv`, tsv(['session_id', 'acq_time', 'exploration_type'], sessions));
    // T1 de référence (option : le visage n'est pas masqué)
    const ref = S.refImaging ? S.refImaging(d) : null;
    if (opts.includeT1 && ref && ref.file) {
      const ses = B.sesOfImaging ? B.sesOfImaging(d, ref) : 'preop';
      files.push({
        path: `sub-${sub}/ses-${ses}/anat/sub-${sub}_ses-${ses}_T1w.nii${/\.gz$/.test(ref.file) ? '.gz' : ''}`,
        src: { file: ref.file, kind: 'copy' },
      });
    }
    // dérivés : crises et sémiologie (sans textes libres), clinique, transformation
    const exOf = z => (z.explorationId ? S.byId(d.explorations, z.explorationId) : null),
      recOf = z => {
        for (const ex of d.explorations)
          for (const r of ex.recordings || []) if (r.seizureId === z.id || (r.sz && r.sz[z.id])) return { ex, r };
        return null;
      };
    const szs = d.seizures.slice().sort((a, b) => (codes.get(a.id) || '').localeCompare(codes.get(b.id) || ''));
    if (szs.length) {
      der(
        `sub-${sub}_seizures.tsv`,
        tsv(
          [
            'seizure_id',
            'session',
            'origin',
            'datetime',
            'habitual',
            'vigilance',
            'ilae_onset',
            'consciousness',
            'fbtc',
            'n_signs',
            'recording',
          ],
          szs.map(z => {
            const ex = exOf(z),
              il = SV.Store.deriveIlae && opts.db ? S.deriveIlae(z, opts.db) : {},
              rr = recOf(z);
            return {
              seizure_id: codes.get(z.id),
              session: ex ? 'ses-' + B.sesOf(d, ex) : '',
              origin: z.origin === 'reported' ? 'reported' : 'recorded',
              datetime: shiftIso(z.onsetAbs || z.datetime, days),
              habitual: z.habitual === 'yes' ? 'yes' : z.habitual === 'no' ? 'no' : '',
              vigilance: z.vigilance,
              ilae_onset: il.onset,
              consciousness: il.consciousness,
              fbtc: il.fbtc ? 1 : il.fbtc === false ? 0 : '',
              n_signs: (z.events || []).length,
              recording: rr
                ? B.name(
                    Object.assign(
                      {},
                      B.recEntities(d, rr.ex, rr.r),
                      B.recPart(
                        rr.r.files.edf ? 'edf' : 'vhdr',
                        B.datatypeOf(rr.ex, rr.r),
                        rr.r.files.edf || rr.r.files.vhdr || ''
                      )
                    )
                  )
                : '',
            };
          })
        )
      );
      der(
        `sub-${sub}_semiology.tsv`,
        tsv(
          [
            'seizure_id',
            'rank',
            'sign_id',
            'sign_label',
            'onset_s',
            'uncertainty_s',
            'duration_s',
            'side',
            'confidence',
          ],
          szs.flatMap(z =>
            (z.events || [])
              .slice()
              .sort((a, b) => a.t - b.t)
              .map((e, i) => ({
                seizure_id: codes.get(z.id),
                rank: i + 1,
                sign_id: e.sign_id,
                sign_label: opts.signLabel ? opts.signLabel(e.sign_id) : '',
                onset_s: e.t,
                uncertainty_s: e.dt,
                duration_s: e.dur,
                side: e.side || e.lat || '',
                confidence: e.conf,
              }))
          )
        )
      );
    }
    const atl = i => (opts.atlasLabel ? opts.atlasLabel(i) : i),
      regs = a => (a || []).map(atl);
    const months = iso => {
      const a = first && first.start,
        m = /^(\d{4})-(\d{2})/.exec(String(iso || '')),
        n = /^(\d{4})-(\d{2})/.exec(String(a || ''));
      return m && n ? (+m[1] - +n[1]) * 12 + (+m[2] - +n[2]) : null;
    };
    der(
      `sub-${sub}_clinical.json`,
      json({
        sex: P.sex || null,
        handedness: P.handedness || null,
        language_dominance: P.dominant || null,
        epilepsy_onset_age: P.onsetAge === '' ? null : P.onsetAge,
        age_first_exploration: first ? ageAt(d, first.start) || null : null,
        etiologies: (P.etiologies || []).slice(),
        lesions: (d.lesions || []).map(l => ({
          type: l.type,
          side: l.side,
          regions: regs(l.regions),
          source: l.source,
        })),
        procedures: (d.procedures || []).map(p => {
          const R = p.resection || {},
            rc = S.resectedContacts ? S.resectedContacts(d, p) : [];
          return {
            type: p.type,
            template: p.template || null,
            side: p.side,
            regions: regs(p.regions),
            disconnected_regions: regs((p.regions || []).filter(r => (p.extent || {})[r] === 'disc')),
            histology_codes: (p.histologyCodes || []).slice(),
            months_after_first_exploration: months(p.date),
            resected_contacts: rc.map(c => c.name),
            resected_contacts_source: [...new Set(rc.map(c => c.how))],
            cavity: R.cavity
              ? {
                  volume_ml: R.cavity.volumeMl,
                  method: 'différence pré / post-opératoire',
                  regions: (R.cavity.regions || []).map(r => ({
                    region_vep: r.name,
                    ml: r.ml,
                    fraction_resected: r.frac,
                  })),
                }
              : null,
          };
        }),
        developmental_comorbidities:
          S.V && S.V.devComorb ? Object.fromEntries(S.V.devComorb.map(([k]) => [k, (P.dev || {})[k] || null])) : null,
        pathway:
          d.pathway && d.pathway.status
            ? {
                status: d.pathway.status,
                reason: d.pathway.reason || null,
                months_after_first_exploration: months(d.pathway.date),
              }
            : null,
        outcomes: (d.outcomes || []).map(o => ({
          months_after_procedure: S.outcomeMonths ? S.outcomeMonths(d, o) : null,
          engel: o.engel || null,
          ilae: o.ilae || null,
        })),
        note: 'dates décalées par sujet ; âges en années ; textes libres non exportés',
      })
    );
    if (T && d.anatomy.mni && d.anatomy.mni.method !== 'affine')
      der(
        `sub-${sub}_from-T1w_to-${MNI}_mode-points_xfm.json`,
        json({
          Type: d.anatomy.mni.method === 'chain' ? 'chain' : 'thin-plate spline',
          Steps: d.anatomy.mni.steps,
          Kernel: 'U(r) = -r (3D), terme affine [1 x y z]',
          Lambda: d.anatomy.mni.lambda,
          Landmarks: d.anatomy.mni.n,
          LeaveOneOutRMS_mm: d.anatomy.mni.loo,
          AgeTemplate: d.anatomy.mni.template ? d.anatomy.mni.template.name : null,
          FromSpace: 'T1w (RAS scanner du T1 de référence)',
          ToSpace: MNI + ' (gabarit MNI ICBM 152 NLin 2009b asymétrique)',
          Note: 'transformation de points (patient → MNI 2009b) ; f(p) = A·[1 p] + Σ cᵢ U(‖p − ptsᵢ‖)',
        })
      );
    if (T)
      der(
        `sub-${sub}_from-T1w_to-${MNI}_mode-image_xfm.json`,
        json({
          Type: 'affine',
          Matrix: [T.slice(0, 4), T.slice(4, 8), T.slice(8, 12), T.slice(12, 16)],
          FromSpace: 'T1w (RAS scanner du T1 de référence)',
          ToSpace: MNI + ' (gabarit MNI ICBM 152 NLin 2009b asymétrique)',
          Method: (d.anatomy && d.anatomy.method) || 'affine 12 ddl (EpiScope)',
          RMS_mm: d.anatomy && d.anatomy.fit ? r2(d.anatomy.fit.rms) : null,
        })
      );
    return {
      sub,
      files,
      notes,
      participant: {
        participant_id: 'sub-' + sub,
        sex: P.sex === 'M' ? 'M' : P.sex === 'F' ? 'F' : 'n/a',
        age: first ? ageAt(d, first.start) : '',
        handedness: P.handedness === 'R' ? 'R' : P.handedness === 'L' ? 'L' : P.handedness === 'A' ? 'A' : 'n/a',
        pathway_status: d.pathway && d.pathway.status ? d.pathway.status : 'n/a',
      },
    };
  }

  /** fichiers communs du jeu : description, participants, README, .bidsignore, description des dérivés */
  function datasetFiles(parts, opts) {
    opts = opts || {};
    const v = opts.version || '';
    return [
      {
        path: 'dataset_description.json',
        text: json({
          Name: opts.name || 'EpiScope — export de recherche',
          BIDSVersion: VERSION,
          DatasetType: 'raw',
          License: opts.license || 'n/a',
          GeneratedBy: [
            {
              Name: 'EpiScope',
              Version: v,
              Description: 'export anonymisé : codes neutres, dates décalées par sujet, en-têtes EDF anonymisés',
            },
          ],
        }),
      },
      { path: 'participants.tsv', text: tsv(['participant_id', 'sex', 'age', 'handedness', 'pathway_status'], parts) },
      {
        path: 'participants.json',
        text: json({
          age: { Description: 'âge à la première exploration', Units: 'year' },
          sex: { Description: 'sexe', Levels: { M: 'masculin', F: 'féminin' } },
          handedness: { Description: 'latéralité manuelle', Levels: { R: 'droitier', L: 'gaucher', A: 'ambidextre' } },
          pathway_status: {
            Description: 'statut final du parcours chirurgical, saisi explicitement',
            Levels: {
              evaluation: 'en attente / en cours d’évaluation',
              operated: 'opéré',
              declined: 'récusé',
              lost: 'perdu de vue',
            },
          },
        }),
      },
      {
        path: 'README',
        text: `Export de recherche EpiScope ${v}\n\nDonnées anonymisées : codes neutres (sub-<site><numéro>), dates décalées d'un nombre de jours propre à chaque sujet (intervalles conservés), âges en années, en-têtes EDF anonymisés, pas de vidéo ni de capture, textes libres non exportés.\nÉlectrodes : repère du T1 du patient (space-ScanRAS) et gabarit MNI ICBM 152 NLin 2009b asymétrique (space-MNI152NLin2009bAsym ; transformation affine ou non linéaire, voir derivatives/episcope).\nDérivés EpiScope : derivatives/episcope (crises, sémiologie, stimulations, thermocoagulations, résultats par plot avec méthode et version, clinique).\n`,
      },
      { path: '.bidsignore', text: 'derivatives/episcope/**/*_clinical.json\n' },
      {
        path: 'derivatives/episcope/dataset_description.json',
        text: json({
          Name: 'EpiScope — dérivés',
          BIDSVersion: VERSION,
          DatasetType: 'derivative',
          GeneratedBy: [{ Name: 'EpiScope', Version: v }],
        }),
      },
    ];
  }

  // ---------------------------------------------------------------- contrôle : identité absente de l'export
  /** chaînes identifiantes d'un dossier (nom, prénom, IPP, date de naissance sous plusieurs écritures, ancien pseudonyme) */
  const secretsOf = d => S.secretsOf(d);
  /** occurrences des chaînes dans un texte (sans tenir compte de la casse ni des accents) → [chaîne] */
  const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  function scanSecrets(text, secrets) {
    const T = fold(text);
    return (secrets || []).filter(s => T.includes(fold(s)));
  }

  SV.Research = {
    VERSION,
    newShift,
    shiftIso,
    ageAt,
    edfAnonShift,
    vmrkShift,
    seizureCodes,
    buildSubject,
    datasetFiles,
    secretsOf,
    scanSecrets,
    tsv,
    recChannelsTsv,
    recEventsTsv,
    libraryTables,
  };
})((window.SV = window.SV || {}));
