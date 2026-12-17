/* EpiScope — surgery.js : propositions chirurgicales du staff, interventions standard et visualisation.
 *
 * Gabarits d'intervention exprimés en familles VEP, avec l'étendue de la résection (1 = région emportée, 0,5 = en
 * partie) ; le côté choisi donne les régions de l'hémisphère. Repères : Falconer, Penfield ; Spencer 1984 ;
 * Yaşargil / Wieser 1982 ; Wiebe et al. 2001 (ERSET). Les étendues sont indicatives (régions VEP = parcelles, pas
 * centimètres) : la planification réelle se fait sur l'IRM du patient.
 *   - lobectomie temporale antérieure réglée : néocortex temporal antérieur (T1 respectée du côté dominant pour le
 *     langage) + structures mésiales (amygdale, hippocampe, parahippocampe) ;
 *   - résection antéro-mésiale (Spencer) : pôle, T2–T3 antérieurs en partie, structures mésiales ;
 *   - amygdalo-hippocampectomie sélective : amygdale, hippocampe, cortex entorhinal / parahippocampique antérieur ;
 *   - sur mesure : ZE des hypothèses retenues, lésion déclarée, régions choisies, ou volume de résection dessiné au pinceau 3D
 *     (v3.6.0 : régions VEP touchées d'après le recouvrement du volume et de la parcellation du patient) ;
 *   - v2.4.0 — déconnexions : étendue « disc » (région déconnectée, laissée en place ; peinte en violet) :
 *     hémisphérotomie (Delalande 1992, 2007 ; Villemure et Mascott 1995) : tout le cortex de l'hémisphère déconnecté ;
 *     résection temporale + déconnexion pariéto-occipitale (déconnexion temporo-pariéto-occipitale, Daniel et al. 2007) :
 *     lobe temporal emporté (néocortex et structures mésiales), cortex pariétal en arrière du gyrus postcentral, occipital
 *     et pariétal médial (précunéus, cingulaire postérieur) déconnectés ; régions sensorimotrices respectées.
 * Visualisation : vues (latérale, inférieure, médiale en verre) peintes — résection en rouge (partielle en orangé), ZE
 * des hypothèses comprise dans la résection en rouge sombre, ZE hors résection en bleu — et bilan de couverture.   */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    S = SV.Store,
    V = S.V;
  const esc = SV.U.esc;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };

  const MESIAL = [
    ['Amygdala', 1],
    ['Hippocampus-anterior', 1],
    ['Hippocampus-posterior', 0.5],
    ['Parahippocampal-cortex', 0.5],
    ['Rhinal-cortex', 1],
  ];
  // familles VEP (data/regions.csv) des déconnexions : tout le cortex (noyaux gris et cervelet exclus) ; lobe temporal ;
  // cortex pariéto-occipital en arrière du gyrus postcentral (versant latéral et médial)
  const SYS_FAMS = {
    temporal: [
      'Temporal-pole',
      'Parahippocampal-cortex',
      'Rhinal-cortex',
      'Hippocampus-anterior',
      'Hippocampus-posterior',
      'Amygdala',
      'T1-planum-polare',
      'Gyrus-of-Heschl',
      'T1-planum-temporale',
      'T1-lateral-anterior',
      'T1-lateral-posterior',
      'STS-anterior',
      'STS-posterior',
      'ITS-anterior',
      'ITS-posterior',
      'T2-anterior',
      'T2-posterior',
      'T3-anterior',
      'T3-posterior',
      'Fusiform-gyrus',
      'Occipito-temporal-sulcus',
      'Collateral-sulcus',
    ],
    parietoOcc: [
      'Postcentral-sulcus',
      'Superior-parietal-lobule-P1',
      'Supramarginal-anterior',
      'Supramarginal-posterior',
      'Angular-gyrus',
      'Intraparietal-sulcus',
      'Precuneus',
      'Posterior-cingulate-cortex-dorsal',
      'Posterior-cingulate-cortex-retrosplenial-gyrus',
      'Parieto-occipital-sulcus',
      'Lingual-sulcus',
      'Anterior-occipital-sulcus-and-preoccipital-notch',
      'O3',
      'O2',
      'O1',
      'Occipital-pole',
      'Lingual-gyrus',
      'Calcarine-sulcus',
      'Cuneus',
    ],
    other: [
      'Frontal-pole',
      'F3-Pars-Orbitalis',
      'F3-Pars-triangularis',
      'Inferior-frontal-sulcus',
      'F2-rostral',
      'Middle-frontal-sulcus',
      'SFS-rostral',
      'F1-lateral-prefrontal',
      'Orbito-frontal-cortex',
      'Gyrus-rectus',
      'F3-pars-opercularis',
      'Central-operculum',
      'Parietal-operculum',
      'Insula-gyri-brevi',
      'Insula-gyri-longi',
      'F2-caudal',
      'SFS-caudal',
      'PreSMA',
      'SMA',
      'F1-lateral-premotor',
      'Precentral-sulcus-inferior-part',
      'Precentral-sulcus-superior-part',
      'F1-mesial-prefrontal',
      'Subcallosal-area',
      'Anterior-cingulate-cortex',
      'Middle-cingulate-cortex-anterior-part',
      'Precentral-gyrus-head-face',
      'Precentral-gyrus-upper-limb',
      'Central-sulcus-head-face',
      'Central-sulcus-upper-limb',
      'Paracentral-lobule',
      'Postcentral-gyrus',
      'Middle-cingulate-cortex-posterior-part',
      'Marginal-branch-of-the-cingulate-sulcus',
    ],
  };
  const TEMPORAL = SYS_FAMS.temporal,
    PARIETO_OCC = SYS_FAMS.parietoOcc,
    HEMI_CORTEX = [...SYS_FAMS.other, ...TEMPORAL, ...PARIETO_OCC];
  const TEMPLATES = {
    atl: {
      fr: 'lobectomie temporale antérieure réglée',
      type: 'lobectomy',
      ref: 'Falconer, Penfield ; Wiebe et al. 2001',
      fams: dominant =>
        [
          ['Temporal-pole', 1],
          ['T1-planum-polare', dominant ? 0.5 : 1],
          ['T1-lateral-anterior', dominant ? 0 : 1],
          ['STS-anterior', dominant ? 0.5 : 1],
          ['T2-anterior', dominant ? 0.5 : 1],
          ['ITS-anterior', 1],
          ['T3-anterior', 1],
          ['Fusiform-gyrus', 0.5],
          ['Occipito-temporal-sulcus', 0.5],
          ['Collateral-sulcus', 0.5],
        ].concat(MESIAL),
      note: dominant =>
        dominant
          ? 'côté dominant : T1 respectée, néocortex limité (~3,5–4 cm du pôle)'
          : 'côté non dominant : néocortex ~5 cm du pôle, T1 comprise',
    },
    amtr: {
      fr: 'résection antéro-mésiale (Spencer)',
      type: 'lobectomy',
      ref: 'Spencer et al. 1984',
      fams: () =>
        [
          ['Temporal-pole', 1],
          ['T2-anterior', 0.5],
          ['ITS-anterior', 0.5],
          ['T3-anterior', 0.5],
          ['Fusiform-gyrus', 0.5],
          ['Collateral-sulcus', 0.5],
        ].concat(MESIAL),
      note: () => 'néocortex limité (~3–3,5 cm), T1 respectée',
    },
    sah: {
      fr: 'amygdalo-hippocampectomie sélective',
      type: 'resection',
      ref: 'Yaşargil, Wieser 1982',
      fams: () => [
        ['Amygdala', 1],
        ['Hippocampus-anterior', 1],
        ['Hippocampus-posterior', 0.5],
        ['Rhinal-cortex', 0.5],
        ['Parahippocampal-cortex', 0.5],
      ],
      note: () => 'voie trans-sylvienne ou sous-temporale ; néocortex respecté',
    },
    hemispherotomy: {
      fr: 'hémisphérotomie',
      type: 'disconnection',
      ref: 'Delalande et al. 1992, 2007 ; Villemure et Mascott 1995',
      fams: () => HEMI_CORTEX.map(f => [f, 'disc']),
      note: () =>
        'tout le cortex de l’hémisphère déconnecté (voie verticale parasagittale ou péri-insulaire) ; peu ou pas de cortex retiré',
    },
    tpo: {
      fr: 'résection temporale + déconnexion pariéto-occipitale',
      type: 'disconnection',
      ref: 'Daniel et al. 2007',
      fams: () => TEMPORAL.map(f => [f, 1]).concat(PARIETO_OCC.map(f => [f, 'disc'])),
      note: dominant =>
        'lobe temporal emporté, cortex pariétal (en arrière du postcentral), occipital et pariétal médial déconnectés ; motricité respectée, hémianopsie latérale homonyme attendue' +
        (dominant ? ' ; côté dominant : langage à évaluer' : ''),
    },
    ez: {
      fr: 'résection sur mesure : ZE retenue',
      type: 'resection',
      custom: 'ez',
      note: () => 'régions de la zone épileptogène des hypothèses retenues',
    },
    lesion: { fr: 'lésionectomie', type: 'resection', custom: 'lesion', note: () => 'régions de la lésion déclarée' },
    custom: { fr: 'sur mesure (régions choisies)', type: 'resection', custom: 'manual', note: () => '' },
    volume: {
      fr: 'sur mesure (volume de résection dessiné)',
      type: 'resection',
      custom: 'volume',
      note: () => 'régions VEP touchées par le volume dessiné (emportée au-delà de la moitié, en partie sinon)',
    },
  };
  const COL = {
    res: [220, 62, 62, 0.92],
    part: [240, 150, 70, 0.8],
    disc: [150, 95, 205, 0.85],
    ezIn: [140, 20, 50, 0.95],
    ezOut: [78, 168, 255, 0.95],
  };

  const M = {
    surgeryTemplates: TEMPLATES,
    /** régions et étendues d'un gabarit pour un côté : { regions: [], extent: {région: 0,5} } */
    surgeryRegions(key, side, ctx) {
      const T = TEMPLATES[key],
        d = this.dossier,
        A = this.atlas;
      if (!T) return { regions: [], extent: {} };
      if (T.custom === 'ez') {
        const R = [...new Set(((ctx && ctx.hyps) || []).flatMap(H => H.ez))].filter(r => !side || A.hemiOf[r] === side);
        return { regions: R, extent: {} };
      }
      if (T.custom === 'lesion') {
        const R = S.lesionRegions(d).filter(r => !side || A.hemiOf[r] === side);
        return { regions: R, extent: {} };
      }
      if (T.custom === 'manual' || T.custom === 'volume')
        return { regions: (ctx && ctx.regions) || [], extent: (ctx && ctx.extent) || {} };
      const dominant = (d.patient.dominant || 'L') === side || d.patient.dominant === 'B',
        regions = [],
        extent = {};
      for (const [fam, e] of T.fams(dominant)) {
        if (!e) continue;
        const r = A.idx(fam, side);
        if (!r) continue;
        regions.push(r);
        if (e === 'disc' || e < 1) extent[r] = e;
      }
      return { regions, extent };
    },
    /** mention d'une région de l'intervention : partielle, déconnectée (v2.4.0) */
    surgeryExt(extent, r) {
      const e = extent && extent[r];
      return e === 'disc' ? ' (déconnecté)' : e ? ' (partiel)' : '';
    },
    surgeryLabel(o) {
      const T = TEMPLATES[o.template];
      return T ? T.fr + (o.side ? (o.side === 'L' ? ' gauche' : ' droite') : '') : o.target || '';
    },
    /** couverture : ZE des hypothèses comprise dans la résection */
    surgeryCoverage(regions, hyps) {
      const R = new Set(regions);
      return hyps
        .filter(H => H.ez.length)
        .map(H => ({ H, in: H.ez.filter(r => R.has(r)), out: H.ez.filter(r => !R.has(r)) }));
    },
    /** peinture de la vue : résection (pleine / partielle), ZE comprise ou non */
    surgeryPaint(regions, extent, hyps) {
      const map = new Map(),
        ez = new Set((hyps || []).flatMap(H => H.ez)),
        R = new Set(regions);
      for (const r of regions)
        map.set(r, extent && extent[r] === 'disc' ? COL.disc : extent && extent[r] ? COL.part : COL.res);
      for (const r of ez) map.set(r, R.has(r) ? COL.ezIn : COL.ezOut);
      return map;
    },
    /** vues de la proposition : latérale, inférieure, médiale (verre) du côté opéré */
    surgeryShots(regions, extent, hyps, side, opt) {
      // file d'attente : une seule capture à la fois (vue 3D partagée)
      return this.viewerTask(() => this._surgeryShots(regions, extent, hyps, side, opt));
    },
    async _surgeryShots(regions, extent, hyps, side, opt) {
      const V3 = this.viewer;
      if (!V3 || (!regions.length && !(hyps || []).length)) return [];
      side = side || (regions.length ? this.atlas.hemiOf[regions[0]] : 'L');
      V3.setPaint('surgery_shot', this.surgeryPaint(regions, extent, hyps));
      const restore = {
        layout: V3.layoutName,
        active: V3.active,
        cfgs: V3.cells.map(c => Object.assign({}, c.cfg, { hyps: c.cfg.hyps.slice() })),
      };
      V3.setLayout('single');
      V3.setCellConfig(
        0,
        {
          inflate: 0,
          opacity: 1,
          sub: true,
          subFilter: 'mtl',
          subOpacity: 0.95,
          subHemi: side,
          subFams: null,
          fibers: false,
          nodes: false,
          sync: false,
          netLabels: false,
          electrodes: false,
          labels: false,
          thermo: false,
          stims: false,
          ccep: false,
          quant: null,
          neutral: false,
          tilt: 0,
          frontGlass: true,
          hyps: [],
          paint: 'surgery_shot',
          hemi: side,
          borders: true,
          rois: false,
          zones: null,
          probe: false,
        },
        true
      );
      const imgs = [],
        scale = (opt && opt.scale) || 1.2;
      for (const [v, op] of [
        [side === 'L' ? 'latL' : 'latR', 1],
        ['infRad', 1],
        [side === 'L' ? 'medL' : 'medR', 0.45],
      ]) {
        V3.setCellConfig(0, { opacity: op, hemi: side }, true);
        V3.setView(v, false);
        V3.setCellConfig(0, { hemi: side }, true);
        await new Promise(r => setTimeout(r, 140));
        imgs.push(V3.snapshot({ format: 'jpeg', quality: 0.88, scale, crop: true, orient: true }));
      }
      V3.setView(side === 'L' ? 'latL' : 'latR', false); // caméra rendue à l'orientation habituelle
      V3.setLayout(restore.layout);
      restore.cfgs.forEach((cfg, i) => V3.setCellConfig(i, cfg, true));
      V3.setActive(restore.active);
      V3.setPaint('surgery_shot', null);
      this.setTime(this.ui.t);
      return imgs;
    },

    // ================================================================ coupes de l'intervention (v5.2)
    /** coupes du T1 du patient, régions de l'intervention peintes comme dans ses vues 3D ; intervention réalisée (o.proc) :
     *  IRM post-opératoire associée (p.postopImagingId), en base ou superposée en gris — valeurs proches de 0 transparentes —
     *  au T1 pré-opératoire en rouge : la cavité laisse voir en rouge le cortex d'avant l'intervention.
     *  o = { key (contexte des coupes), regions, extent, hyps, proc, onChange } */
    async mountSurgerySlices(host, o) {
      const d = this.dossier,
        ref = d && S.refImaging(d);
      if (!host || !d) return;
      if (!ref) {
        host.innerHTML =
          '<div class="hint" style="padding:24px">Coupes : importez le T1 du patient (écran Imagerie).</div>';
        return;
      }
      const p = o.proc || null,
        reg = im => !!im && S.isRegistered(d, im),
        A = this.patientAnat;
      // retour du 15 déc. : avant / après se lisent par rapport à la date de CETTE intervention — une intervention ancienne
      // n'a souvent aucune IRM d'avant (le T1 de référence est alors lui-même postérieur, cavité comprise)
      const PI = p ? S.procedureImages(d, p) : null,
        fmtD = t => (t ? new Date(String(t).slice(0, 10) + 'T12:00:00').toLocaleDateString(SV.LOC) : ''),
        imName = im => SV.Store.modalityText(im) + (im.date ? ' du ' + fmtD(im.date) : '');
      const cands = p
        ? d.imaging
            .filter(
              im =>
                im !== ref &&
                !im.derived &&
                ['T1', 'T1c', 'T2', 'FLAIR', 'other'].includes(im.modality) &&
                PI.side(im) !== 'before'
            )
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        : [];
      const post0 = p && p.postopImagingId && S.byId(d.imaging, p.postopImagingId),
        post = post0 && PI.side(post0) !== 'before' ? post0 : null,
        refAfter = !!(PI && PI.refAfter);
      this._slvSurg = { regions: o.regions || [], extent: o.extent || {}, hyps: o.hyps || [], proc: p };
      this._slvForce = o.key;
      this._slvForceHost = host;
      const st = this.slvState(),
        mode0 = post
          ? st.surgMode && (st.surgMode !== 'cmp' || reg(post))
            ? st.surgMode
            : reg(post) && !refAfter
              ? 'cmp'
              : 'post'
          : 'pre',
        mode = refAfter && mode0 === 'cmp' ? 'post' : mode0;
      const MODES = [
        [
          'pre',
          refAfter ? 'T1 de référence' : 'T1 pré-op',
          (refAfter
            ? `T1 de référence (${imName(ref)}), postérieur à l’intervention : la cavité y est déjà`
            : `T1 de référence (${imName(ref)}), antérieur à l’intervention`) + ' ; régions de l’intervention peintes',
        ],
        [
          'post',
          'post-op',
          post
            ? `${imName(post)}, après l’intervention ; régions de l’intervention peintes`
            : 'choisissez l’IRM post-opératoire',
        ],
        [
          'cmp',
          'pré / post',
          refAfter
            ? 'sans objet : aucune IRM antérieure à l’intervention (le T1 de référence est postérieur)'
            : 'T1 pré-opératoire en rouge sous l’IRM post-opératoire en gris (fond transparent) : la cavité montre le cortex d’avant l’intervention',
        ],
      ];
      // v3.2.0 : légende rangée selon ce qu'elle désigne ; régions cibles et cavité segmentée = deux calques, cochables ensemble
      const cav = !!(p && p.resection && p.resection.cavity && p.resection.cavity.imagingId);
      if (!st.xl32) {
        st.xl32 = 1;
        st.extraLabs = ['surg'].concat(cav ? ['cavity'] : []);
      }
      const xlOn = k => (st.extraLabs || []).includes(k),
        sw = c => `<i style="background:${c}"></i>`;
      const leg =
        (mode === 'cmp'
          ? `<span class="ssl-g"><b>Images</b>${sw('rgb(205,38,30)')}T1 pré-opératoire${sw('#bbb')}IRM post-opératoire</span>`
          : '') +
        `<span class="ssl-g" title="régions déclarées dans l’intervention, sur l’atlas VEP du patient"><label class="chip"><input type="checkbox" data-xl="surg"${xlOn('surg') ? ' checked' : ''}> <b>Régions cibles</b> (atlas VEP)</label>${sw('rgb(220,62,62)')}réséquée${sw('rgb(240,150,70)')}réséquée en partie${sw('rgb(150,95,205)')}déconnectée</span>` +
        `<span class="ssl-g" title="zone épileptogène des hypothèses du staff, comparée aux régions cibles">${xlOn('surg') ? '' : '<span class="muted">(avec les régions cibles)</span> '}<b>Zone épileptogène</b> des hypothèses${sw('rgb(140,20,50)')}dans l’intervention${sw('rgb(78,168,255)')}hors intervention</span>` +
        (cav
          ? `<span class="ssl-g" title="cavité segmentée sur l’IRM post-opératoire recalée (Cavité de résection)"><label class="chip"><input type="checkbox" data-xl="cavity"${xlOn('cavity') ? ' checked' : ''}> <b>Volume de résection segmenté</b></label><i class="ssl-cav"></i>contour blanc</span>`
          : '');
      host.innerHTML = `<div class="ssl-bar">${
        p
          ? `<label title="IRM post-opératoire associée à l’intervention">IRM post-op <select class="ssl-post"><option value="">—</option>${cands.map(im => `<option value="${im.id}"${post === im ? ' selected' : ''}>${esc(SV.Store.modalityText(im) + (im.date ? ' ' + new Date(im.date + 'T12:00:00').toLocaleDateString(SV.LOC) : '') + (im.timepoint ? ' · ' + (V.timepoint[im.timepoint] || '') : '') + (reg(im) ? '' : ' (non recalée)'))}</option>`).join('')}</select></label>
        <span class="seg">${MODES.map(([k, l, t]) => `<button data-m="${k}" title="${esc(t)}" class="${k === mode ? 'on' : ''}"${(k !== 'pre' && !post) || (k === 'cmp' && (!reg(post) || refAfter)) ? ' disabled' : ''}>${l}</button>`).join('')}</span>`
          : ''
      }<span class="ssl-leg">${leg}</span></div>
        ${PI ? `<div class="ssl-which small" title="images du dossier situées par rapport à la date de cette intervention">${PI.at ? `<b>Intervention du ${esc(fmtD(PI.at))}</b> · ` : '<b>Intervention sans date</b> · '}avant : ${PI.before.length ? esc(PI.before.map(imName).join(', ')) : '<i>aucune IRM</i>'} · après : ${PI.after.length ? esc(PI.after.map(imName).join(', ')) : '<i>aucune IRM</i>'}${refAfter ? ' — <span class="warn-t">le T1 de référence est postérieur à l’intervention : pas de T1 pré-opératoire pour elle</span>' : ''} · <span class="muted">vue : ${esc(mode === 'post' && post ? imName(post) : mode === 'cmp' && post ? imName(ref) + ' (rouge) sous ' + imName(post) : imName(ref))}</span></div>` : ''}
        ${post && !reg(post) ? '<div class="hint ssl-warn">IRM post-opératoire non recalée sur le T1 : Imagerie › recaler, pour la superposer.</div>' : ''}${!A ? '<div class="hint ssl-warn">Régions : calculez l’anatomie du patient (écran Imagerie) pour les peindre sur son IRM.</div>' : ''}<div class="ssl-ip"></div>`;
      // calques du mode : T1 + régions ; IRM post-opératoire + régions ; T1 rouge sous l'IRM post-opératoire grise
      if (mode === 'pre')
        Object.assign(st, {
          base: null,
          baseKind: 'gray',
          overlays: [],
          labels: st.labels === 'surg' ? 'none' : st.labels || 'none',
        });
      else if (mode === 'post')
        Object.assign(st, {
          base: post.id,
          baseKind: 'gray',
          overlays: [],
          labels: st.labels === 'surg' ? 'none' : st.labels || 'none',
        });
      else
        Object.assign(st, {
          base: null,
          baseKind: 'red',
          overlays: [{ id: post.id, on: true, opacity: 1, kind: 'grayt' }],
          labels: 'none',
        });
      if (st.surgMode !== mode) {
        st.surgMode = mode;
        st.baseWin = null;
      }
      const again = () => this.mountSurgerySlices(host, o);
      host.querySelectorAll('[data-m]').forEach(
        b =>
          (b.onclick = () => {
            this.slvState().surgMode = b.dataset.m;
            this.slvState().baseWin = null;
            again();
          })
      );
      host.querySelectorAll('.ssl-leg [data-xl]').forEach(
        cb =>
          (cb.onchange = () => {
            this.setExtraLayer(cb.dataset.xl, cb.checked);
          })
      );
      this.onExtraLayers = () => {
        if (!host.isConnected) return;
        const s2 = this.slvState();
        host.querySelectorAll('.ssl-leg [data-xl]').forEach(cb => {
          cb.checked = (s2.extraLabs || []).includes(cb.dataset.xl);
        });
      };
      const sel = host.querySelector('.ssl-post');
      if (sel)
        sel.onchange = () => {
          this.edit({ kind: 'procedure', id: p.id, text: 'IRM post-opératoire associée' }, () => {
            p.postopImagingId = sel.value || null;
          });
          this.slvState().surgMode = null;
          if (o.onChange) o.onChange();
          again();
        };
      const S3 = await this.mountImagingPanel(host.querySelector('.ssl-ip'), { key: o.key });
      if (!S3 || !A) return S3;
      // curseur au centre des régions de l'intervention
      const C = (o.regions || [])
        .map(r => ((A.atlas && A.atlas.regions.find(x => x.index === r)) || {}).centroid)
        .filter(Boolean);
      if (C.length && A.fromDisplay && !host._sslC) {
        host._sslC = true;
        const m = [0, 1, 2].map(k => C.reduce((s0, c) => s0 + c[k], 0) / C.length);
        S3.setCursor(SV.Mat4.apply(A.fromDisplay, m[0], m[1], m[2]));
      }
      return S3;
    },

    // ================================================================ éditeur d'intervention (décision de staff, procédure)
    /** bloc « intervention » : gabarit, côté, régions, vues et couverture ; obj = décision ou procédure (champs template,
     *  side, targets|regions, extent) ; hyps = hypothèses à comparer ; ligne v4 : meta = { kind, id, text } de la portée de
     *  modification (this.edit) où l'éditeur fait ses écritures ; onChange (facultatif) suit chaque modification */
    surgeryEditor(obj, hyps, onChange, kind, meta) {
      const ed = fn => this.edit(meta || {}, fn),
        changed = () => {
          if (onChange) onChange();
        };
      const A = this.atlas,
        key = obj.targets ? 'targets' : 'regions',
        list = obj[key] || (obj[key] = []);
      if (!obj.extent) obj.extent = {};
      const box = h('div', 'surg-ed');
      const side0 =
        obj.side ||
        (list.length ? A.hemiOf[list[0]] : (hyps.find(H => H.side === 'L' || H.side === 'R') || {}).side) ||
        '';
      box.innerHTML = `<div class="form row4"><label class="span2">Intervention <select class="tpl"><option value="">—</option>${Object.entries(
        TEMPLATES
      )
        .map(([k, T]) => `<option value="${k}"${obj.template === k ? ' selected' : ''}>${esc(T.fr)}</option>`)
        .join(
          ''
        )}</select></label><label>Côté <select class="side"><option value="">—</option><option value="L"${side0 === 'L' ? ' selected' : ''}>gauche</option><option value="R"${side0 === 'R' ? ' selected' : ''}>droit</option></select></label><label>&nbsp;<span class="btnrow"><button class="mini-btn show3d" title="vue 3D manipulable (tourner, zoomer) dans une fenêtre">⟲ vue 3D</button><button class="mini-btn redraw" title="recalculer les vues">↻ vues</button></span></label></div>
        <div class="surg-note small muted"></div><div class="surg-wrap"><div class="surg-regs"><span class="lbl">Régions réséquées ou déconnectées</span><div class="rp"></div><div class="surg-vol"></div><div class="surg-cov small"></div></div><div class="surg-viz"><div class="hint">vues : choisissez une intervention</div></div></div>
        <div class="surg-leg small"><b>Régions cibles</b> <i style="background:rgb(220,62,62)"></i> réséquée <i style="background:rgb(240,150,70)"></i> réséquée en partie <i style="background:rgb(150,95,205)"></i> déconnectée · <b>Zone épileptogène des hypothèses</b> <i style="background:rgb(140,20,50)"></i> dans l’intervention <i style="background:rgb(78,168,255)"></i> hors intervention</div>`;
      const note = () => {
        const T = TEMPLATES[obj.template];
        box.querySelector('.surg-note').textContent = T
          ? [T.note((this.dossier.patient.dominant || 'L') === (obj.side || side0)), T.ref].filter(Boolean).join(' · ')
          : '';
      };
      const cov = () => {
        const c = this.surgeryCoverage(list, hyps);
        box.querySelector('.surg-cov').innerHTML = c.length
          ? c
              .map(
                x =>
                  `<div class="${x.out.length ? 'warn-t' : 'ok-t'}">${esc(x.H.title || 'hypothèse')} : ZE ${x.in.length}/${x.H.ez.length} dans la résection${x.out.length ? ' — hors : ' + x.out.map(r => esc(A.label(r))).join(', ') : ''}</div>`
              )
              .join('')
          : '<span class="muted">aucune hypothèse avec ZE à comparer</span>';
      };
      // vues mises en cache (même résection, mêmes ZE) : un nouveau rendu de l'écran ne relance pas les captures
      let tok = 0;
      const draw = async force => {
        const my = ++tok,
          viz = box.querySelector('.surg-viz');
        if (!list.length) {
          viz.innerHTML = '<div class="hint">aucune région</div>';
          return;
        }
        const key = JSON.stringify([
            list.slice().sort((a, b) => a - b),
            obj.extent,
            hyps.map(H => H.ez.slice().sort((a, b) => a - b)),
            obj.side || side0,
            this.anatMode,
          ]),
          C = this._surgCache || (this._surgCache = new Map());
        if (!force && C.has(key)) {
          viz.innerHTML = C.get(key)
            .map(u => `<img src="${u}">`)
            .join('');
          return;
        }
        viz.innerHTML = '<div class="hint">vues…</div>';
        const imgs = await this.surgeryShots(list, obj.extent, hyps, obj.side || side0, { scale: 0.9 });
        C.set(key, imgs);
        if (C.size > 40) C.delete(C.keys().next().value);
        if (my !== tok) return;
        viz.innerHTML = imgs.map(u => `<img src="${u}">`).join('');
      };
      const rp = box.querySelector('.rp'),
        picker = () => {
          rp.innerHTML = '';
          rp.appendChild(
            this.regionPicker(
              list,
              () => {
                this.edit({}, () => {
                  for (const r of Object.keys(obj.extent)) if (!list.includes(+r)) delete obj.extent[r];
                  if (obj.template && TEMPLATES[obj.template] && !TEMPLATES[obj.template].custom)
                    obj.template = 'custom';
                });
                box.querySelector('.tpl').value = obj.template || '';
                cov();
                changed();
                draw();
              },
              meta
            )
          );
        };
      // texte, description et type proposés d'après l'intervention : écrits dans la portée, puis recopiés dans les champs de la carte
      const autoFields = (k, upd) => {
        if (k && 'text' in obj && (!obj.text || obj._autoText === obj.text)) {
          obj.text = obj._autoText = this.surgeryLabel(obj);
          upd.push(['text', obj.text]);
        }
        if (k && 'target' in obj && (!obj.target || obj._autoText === obj.target)) {
          obj.target = obj._autoText = this.surgeryLabel(obj);
          upd.push(['target', obj.target]);
        }
        if (k && kind === 'procedure' && TEMPLATES[k]) {
          obj.type = TEMPLATES[k].type;
          upd.push(['type', obj.type]);
        }
      };
      const fillFields = upd => {
        const card = box.closest('.subcard');
        if (!card) return;
        for (const [f, v] of upd) {
          const t = card.querySelector(`[data-f=${f}]`);
          if (t) t.value = v;
        }
      };
      // v3.6.0 : volume de résection dessiné au pinceau 3D → régions VEP touchées (store.regionsFromOverlap)
      const volLine = () => {
        const el = box.querySelector('.surg-vol'),
          d = this.dossier,
          im = obj.volumeId && S.byId(d.imaging, obj.volumeId),
          ok = !!(this.patientAnat && this.patientAnat.segVol);
        el.innerHTML = im
          ? `<span class="small">volume dessiné « ${esc(im.label)} »${im.derived.ml != null ? ' · ' + (+im.derived.ml).toLocaleString(SV.LOC, { maximumFractionDigits: 1 }) + ' ml' : ''} · ${list.length} région${list.length > 1 ? 's' : ''} VEP touchée${list.length > 1 ? 's' : ''}</span> <button class="mini-btn" data-sv="show" title="afficher le volume dans les coupes et la vue 3D">afficher</button><button class="mini-btn" data-sv="draw" title="dessiner un nouveau volume de résection">redessiner…</button>`
          : `<button class="mini-btn" data-sv="draw"${ok ? '' : ' disabled title="calculez d’abord l’anatomie du patient (écran Imagerie)"'} title="au lieu de choisir des régions : dessiner le volume de résection sur l’IRM, les régions VEP touchées en sont déduites">✎ dessiner le volume de résection…</button>`;
        const sh = el.querySelector('[data-sv=show]');
        if (sh) sh.onclick = () => this.volumeShow(im);
        const dr = el.querySelector('[data-sv=draw]');
        if (dr)
          dr.onclick = () =>
            this.volumeBrush({
              kind: 'resection',
              title: 'Dessiner le volume de résection',
              label:
                'Résection prévue' +
                ((obj.side || side0) === 'L' ? ' gauche' : (obj.side || side0) === 'R' ? ' droite' : ''),
              after: async vim => {
                const R = await this.volumeRegions(vim);
                if (!R) {
                  this.toast('Régions VEP du patient indisponibles', 3000);
                  return;
                }
                const upd = [];
                ed(() => {
                  list.splice(0, list.length, ...R.regions);
                  obj.extent = R.extent;
                  obj.volumeId = vim.id;
                  obj.template = 'volume';
                  if (vim.derived.side === 'L' || vim.derived.side === 'R') obj.side = vim.derived.side;
                  if ('text' in obj && (!obj.text || obj._autoText === obj.text)) {
                    obj.text = obj._autoText = this.surgeryLabel(obj);
                    upd.push(['text', obj.text]);
                  }
                });
                box.querySelector('.tpl').value = 'volume';
                box.querySelector('.side').value = obj.side || '';
                fillFields(upd);
                note();
                picker();
                cov();
                volLine();
                changed();
                draw();
                this.toast(
                  `${R.regions.length} région${R.regions.length > 1 ? 's' : ''} VEP touchée${R.regions.length > 1 ? 's' : ''} par le volume (${R.rows.filter(x => x.extent === 1).length} emportée${R.rows.filter(x => x.extent === 1).length > 1 ? 's' : ''})`,
                  3500
                );
              },
            });
      };
      const apply = () => {
        const side = box.querySelector('.side').value,
          k = box.querySelector('.tpl').value,
          upd = [];
        // false : côté manquant pour un gabarit latéralisé (gabarit et côté restent écrits, comme avant)
        const ok = ed(() => {
          obj.template = k;
          obj.side = side;
          if (k !== 'volume') obj.volumeId = null;
          if (k && TEMPLATES[k] && TEMPLATES[k].custom !== 'manual' && TEMPLATES[k].custom !== 'volume') {
            if (!side && !TEMPLATES[k].custom) return false;
            const R = this.surgeryRegions(k, side, { hyps });
            list.splice(0, list.length, ...R.regions);
            obj.extent = R.extent;
          }
          autoFields(k, upd);
          return true;
        });
        if (k === 'volume' && !obj.volumeId) {
          volLine();
          const b = box.querySelector('[data-sv=draw]');
          if (b && !b.disabled) b.click();
        }
        if (!ok) {
          this.toast('Choisissez le côté');
          return;
        }
        fillFields(upd);
        note();
        picker();
        cov();
        volLine();
        changed();
        draw();
      };
      box.querySelector('.tpl').onchange = apply;
      box.querySelector('.side').onchange = apply;
      box.querySelector('.redraw').onclick = () => draw(true);
      box.querySelector('.show3d').onclick = () =>
        this.openSurgery3d(this.surgeryLabel(obj) || 'Intervention', list, obj.extent, hyps, obj.side || side0); // v5.2 : visionneuse légère, sans quitter l'écran
      note();
      picker();
      cov();
      volLine();
      if (list.length) setTimeout(draw, 50);
      return box;
    },
  };
  Object.assign(SV.app, M);
  SV.Surgery = { TEMPLATES, SYS_FAMS };
})((window.SV = window.SV || {}));
