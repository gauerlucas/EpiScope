/* EpiScope — nav.js : navigation par le parcours du patient.
 *
 *   Patients ─ patient ─ parcours (chronologique) : Dossier · Phase 1 · Staff · SEEG · Staff · Chirurgie · Suivi · ＋
 *   chaque étape a ses vues (sous-onglets), dans l'ordre où l'on s'en sert :
 *     Dossier   : Synthèse · Histoire clinique · Bilans · Imagerie · Galerie · Journal
 *     Phase 1   : Crises (→ crise ouverte : saisie sémiologique, 3D, frise) · Synthèse des crises · EEG · Galerie
 *     Staff     : Préparer · Présenter
 *     SEEG      : Planification · Localisation · Crises · Intercritique · Analyses · Stimulations · Thermocoagulations ·
 *                 Galerie · Rapport SEEG
 *     Chirurgie : Intervention        Suivi : Suivi
 *   L'espace de travail 3D sert plusieurs vues, chacune dans un « mode » qui ne montre que ce qu'il faut : sémiologie
 *   (saisie, frise, réseau, origine, cibles), planification (schéma), analyses (quantifications), stimulations et
 *   thermocoagulations (3D + coupe de l'électrode dans son axe + formulaire, sans saisie ni frise).                */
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
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC);
  };
  const fmtShort = s => {
    if (!s) return 'à dater';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC, { day: '2-digit', month: '2-digit', year: '2-digit' });
  };
  const LSget = k => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch (e) {
      return null;
    }
  };

  const VIEWS = {
    dossier: [
      ['synthese', 'Synthèse'],
      ['antecedents', 'Antécédents et contexte'],
      ['maladie', 'Histoire de la maladie'],
      ['developpement', 'Développement et examen'],
      ['bilans', 'Bilans'],
      ['imagerie', 'Imagerie'],
      ['galerie', 'Galerie'],
      ['journal', 'Journal'],
    ],
    phase1: [
      ['apercu', 'Vue d’ensemble'],
      ['inter', 'Intercritique'],
      ['crises', 'Crises'],
      ['analyses', 'Tracés et résultats'],
      ['synthese', 'Synthèse'],
      ['galerie', 'Captures'],
      ['rapport', 'Rapport'],
    ], // v2.0.0 : vue d'ensemble d'abord ; l'EEG est réparti entre intercritique, crises et synthèse
    seeg: [
      ['apercu', 'Vue d’ensemble'],
      ['impl', 'Implantation'],
      ['planif', 'Planification'],
      ['loc', 'Localisation'],
      ['inter', 'Intercritique'],
      ['crises', 'Crises'],
      ['analyses', 'Tracés et résultats'],
      ['stim', 'Stimulations'],
      ['thermo', 'Thermocoagulations'],
      ['synthese', 'Synthèse'],
      ['galerie', 'Captures'],
      ['rapport', 'Rapport'],
    ],
    meeting: [
      ['preparer', 'Préparer'],
      ['diapos', 'Diapositives'],
    ], // v5 : « Présenter » est l'action orange de la barre (pas un second onglet)
    procedure: [['intervention', 'Intervention']],
    followup: [['suivi', 'Suivi']],
  };
  VIEWS.other = VIEWS.phase1;
  /** ligne v4 — onglets d'une exploration (docs/V4.md) : seuls ceux-ci sont dans la barre ; les autres vues restent valides
   *  et s'ouvrent depuis leur onglet (un outil : planifier, localiser ; une liste : tracés et résultats, captures). */
  const TABS = {
    phase1: ['apercu', 'inter', 'crises', 'synthese'],
    seeg: ['apercu', 'impl', 'inter', 'crises', 'stim', 'thermo', 'synthese'],
  };
  TABS.other = TABS.phase1;
  const TAB_OF = { planif: 'impl', loc: 'impl', galerie: 'synthese', analyses: 'synthese', rapport: 'synthese' },
    PART_TAB = { ict: 'crises', inter: 'inter' };
  const VIEW_HINT = {
    impl: 'implantation : schéma prévu, électrodes reconstruites, régions des contacts ; planifier, importer une planification, localiser les contacts',
    planif: 'schéma d’implantation : proposition, édition, import de la planification chirurgicale (ROSA, CSV)',
    loc: 'scanner post-implantation : recalage, reconstruction des électrodes, nommage, vérification une à une',
    apercu: 'dates, centre, statut, frise des tracés et des crises, état du compte rendu',
    crises: 'crises enregistrées : sémiologie, EEG critique, types de crises',
    inter: 'rythme de fond, anomalies intercritiques, tracés et captures datés (veille / sommeil)',
    analyses:
      'analyses des tracés, critiques (EI, début des crises) et intercritiques (pointes, HFO, sommeil, sources)',
    stim: 'stimulations corticales directes',
    thermo: 'thermocoagulations',
    rapport: 'compte rendu de la SEEG',
    synthese: 'synthèse intercritique et des crises, conclusion',
    galerie: 'captures de tracés (Ctrl+V)',
    antecedents: 'antécédents, mode de vie, comorbidités, arbre généalogique',
    maladie: 'histoire de l’épilepsie, fréquence des crises, traitements',
    developpement: 'grossesse et naissance, acquisitions psychomotrices, examen, mesures et courbes, latéralité',
    bilans: 'EEG, IRM, TEP, neuropsychologie… datés',
    imagerie: 'NIfTI, recalage, anatomie du patient',
    preparer: 'concordance, hypothèses, décision',
    presenter: 'diaporama plein écran, sans édition',
  };
  /** vues de l'espace de travail 3D → mode */
  const WORK = { crise: 'semio', planif: 'plan', analyses: 'quant', stim: 'stim', thermo: 'thermo' };
  const WM_TABS = {
    semio: ['szvis', 'szquant', 'network', 'onset', 'targets'],
    semioSeeg: ['seegsz', 'szquant', 'network', 'onset', 'targets'],
    plan: ['electrodes'],
    stim: ['stims'],
    thermo: ['thermo'],
    quant: ['quant'],
  };
  // audit P61 : la nature de l'intervention dans l'étiquette (deux chirurgies à quelques jours d'intervalle se distinguent)
  const PROC_SHORT = {
    resection: 'Résection',
    lobectomy: 'Lobectomie',
    disconnection: 'Déconnexion',
    rftc: 'Thermocoagulation',
    litt: 'Laser',
    neuromod: 'Neuromodulation',
    other: 'Procédure',
  };
  /** vues rendues dans la section générique #scr-view → méthode */
  const VIEW_FN = {
    apercu: 'renderExplorationOverview',
    antecedents: 'renderAntecedentsView',
    maladie: 'renderDiseaseView',
    developpement: 'renderDevView',
    histoire: 'renderHistoryView',
    bilans: 'renderExamsView',
    galerie: 'renderGalleryView',
    journal: 'renderJournalView',
    crises: 'renderCrisesTab',
    synthese: 'renderSzSynthesisView',
    loc: 'renderLocalisationView',
    inter: 'renderInterTab',
    rapport: 'renderSeegReportView',
    intervention: 'renderProcedureView',
    suivi: 'renderFollowupView',
  };

  const M = {
    loc: null,
    navViews: VIEWS,

    // ================================================================ étapes du parcours
    parcours() {
      const d = this.dossier;
      if (!d) return [];
      const decFor = (key, id) => d.decisions.find(x => x[key] === id),
        mDate = x => (x && x.meetingId ? (S.byId(d.meetings, x.meetingId) || {}).date || '' : '');
      const it = [];
      for (const ex of d.explorations) {
        const dec = decFor('createdExplorationId', ex.id),
          md = mDate(dec);
        it.push({
          key: 'ex:' + ex.id,
          kind: ex.kind === 'seeg' ? 'seeg' : ex.kind === 'other' ? 'other' : 'phase1',
          id: ex.id,
          obj: ex,
          label: ex.label,
          sort: ex.start || (md ? md + '~' : '9999'),
          date: ex.start,
          status: ex.status,
        });
      }
      for (const m of d.meetings)
        it.push({
          key: 'meet:' + m.id,
          kind: 'meeting',
          id: m.id,
          obj: m,
          label: 'Staff ' + fmtShort(m.date),
          sort: (m.date || '9999') + '!',
          date: m.date,
          status: m.status,
        });
      for (const p of d.procedures) {
        const dec = decFor('procedureId', p.id),
          md = mDate(dec);
        it.push({
          key: 'proc:' + p.id,
          kind: 'procedure',
          id: p.id,
          obj: p,
          label: (PROC_SHORT[p.type] || 'Procédure') + (p.date ? ' ' + fmtShort(p.date) : ''),
          sort: p.date || (md ? md + '~~' : '9999'),
          date: p.date,
          status: p.date && p.date <= S.today() ? 'done' : 'planned',
        });
      }
      if (d.outcomes.length) {
        const first =
          d.outcomes
            .map(o => o.date)
            .filter(Boolean)
            .sort()[0] || '9999';
        it.push({
          key: 'followup',
          kind: 'followup',
          label: 'Suivi',
          sort: first + '~~~',
          date: first,
          status: 'ongoing',
        });
      }
      it.sort((a, b) => String(a.sort).localeCompare(String(b.sort)));
      return [{ key: 'dossier', kind: 'dossier', label: 'Dossier' }].concat(it);
    },
    stageByKey(key) {
      return this.parcours().find(x => x.key === key) || null;
    },
    stageOfExploration(exId) {
      return this.stageByKey('ex:' + exId);
    },
    currentStage() {
      return this.loc ? this.stageByKey(this.loc.stage) : null;
    },
    defaultView(st) {
      if (st.kind === 'seeg') {
        const ex = st.obj;
        if (ex.status === 'planned') return 'planif';
        if (ex.status === 'done') return 'synthese';
        return ex.electrodes.some(e => e.real) ? 'crises' : 'loc';
      }
      return (VIEWS[st.kind] || VIEWS.dossier)[0][0];
    },

    // ================================================================ aller à…
    /** loc = { stage: 'dossier' | 'ex:<id>' | 'meet:<id>' | 'proc:<id>' | 'followup', view, seizureId } */
    go(loc, o) {
      o = o || {};
      const d = this.dossier;
      if (!d) {
        this.showRaw('patients');
        return;
      }
      loc = Object.assign({}, loc || {});
      let st = loc.stage && this.stageByKey(loc.stage);
      if (!st && loc.seizureId) {
        const c = S.contextOf(d, loc.seizureId);
        if (c) {
          st = this.stageOfExploration(c.exploration.id);
          loc.view = 'crise';
        }
      }
      if (!st) st = this.stageByKey('dossier');
      loc.stage = st.key;
      const views = VIEWS[st.kind] || VIEWS.dossier;
      if (!loc.view) loc.view = (this.ui.lastView && this.ui.lastView[st.key]) || this.defaultView(st);
      if (loc.view === 'crise' && !loc.seizureId)
        loc.seizureId =
          this.ctx &&
          this.ctx.seizureId &&
          (S.contextOf(d, this.ctx.seizureId) || {}).exploration &&
          S.contextOf(d, this.ctx.seizureId).exploration.id === st.id
            ? this.ctx.seizureId
            : null;
      if (loc.view === 'crise' && !loc.seizureId) loc.view = 'crises';
      // retours du 15 décembre : l'onglet Crises est la liste des crises (lectures_ui.js) ; une crise s'ouvre depuis elle
      if (loc.view === 'histoire') loc.view = 'antecedents'; // v4.19 : histoire clinique en trois onglets
      if (loc.view === 'eeg') loc.view = 'inter'; // v5.1 : ancienne vue « EEG » de la phase 1
      if (
        loc.view !== 'crise' &&
        !(st.kind === 'meeting' && loc.view === 'presenter') &&
        !views.some(v => v[0] === loc.view)
      )
        loc.view = views[0][0];
      // ligne v4 : « Tracés et résultats » ouvert depuis Crises (critiques) ou Intercritique (intercritiques), ou en entier
      if (loc.view === 'analyses' && loc.part !== undefined)
        this.ui.anaPart = loc.part === 'ict' || loc.part === 'inter' ? loc.part : '';
      if (this.ui.screen === 'work') this.persistWorkspace();
      if (this.ui.present) this.present(false);
      this.loc = loc;
      (this.ui.lastView = this.ui.lastView || {})[st.key] = loc.view === 'crise' ? 'crises' : loc.view;
      if (loc.view === 'crise' && loc.seizureId && st.obj && st.obj.id)
        (this.ui.lastSz = this.ui.lastSz || {})[st.obj.id] = loc.seizureId;
      const wm = loc.view === 'crise' ? (st.kind === 'seeg' ? 'semioSeeg' : 'semio') : WORK[loc.view];
      if (wm) {
        const TWO = ['stim', 'thermo'],
          leavingTwo = TWO.includes(this.ui.wm) && !TWO.includes(wm);
        if (loc.view === 'crise') {
          if (!this.ctx || this.ctx.seizureId !== loc.seizureId) this.openContext({ seizureId: loc.seizureId }, true);
        } else if (!this.ctx || this.ctx.seizureId || this.ctx.explorationId !== st.id)
          this.openContext({ explorationId: st.id }, true);
        this.showRaw('work');
        this.setWorkMode(wm);
        // v5 — en quittant les deux vues (stimulations, thermocoagulations), la disposition d'avant est rétablie par stim3dLeave ;
        // la crise ou l'exploration ouverte reprend ensuite ses propres vues enregistrées
        if (leavingTwo && this.viewer && this.state && this.state.views && this.state.views.cells) {
          try {
            this.viewer.restoreLayout(this.state.views);
            if (this.viewer.onCellChange) this.viewer.onCellChange();
          } catch (e) {
            console.warn(e);
          }
          if (SV.Scope) SV.Scope.apply(this, 'workmode');
        }
      } else {
        this.setWorkMode(null);
        this.renderStageView(st, loc.view);
      }
      this.renderParcours();
      this.renderSubbar();
      this.rememberCtx();
      if (SV.Scope && this.ui.screen === 'work') SV.Scope.apply(this, 'go');
      if (o.scrollTop !== false) {
        const sc = document.querySelector('.screen:not([hidden])');
        if (sc) sc.scrollTop = 0;
      }
      SV.Bus.emit('nav:after', this, loc, st);
    },
    renderStageView(st, view) {
      if (st.kind === 'dossier' && view === 'synthese') {
        this.showRaw('dossier');
        this.renderDossier();
        return;
      }
      if (st.kind === 'dossier' && view === 'imagerie') {
        this.showRaw('imaging');
        this.renderImaging();
        return;
      }
      if (st.kind === 'meeting') {
        this.ui.meetingId = st.id;
        this.showRaw('staff');
        if (view === 'diapos' && this.renderDeckBench) {
          this.renderDeckBench(st.obj, $('scr-staff'));
          return;
        }
        if (this.renderStaff) this.renderStaff();
        if (view === 'presenter' && this.openPresentation) this.openPresentation(st.obj);
        return;
      }
      const fn =
          st.kind === 'seeg' && (view === 'synthese' || view === 'rapport')
            ? 'renderSeegSynthesisView'
            : st.kind !== 'seeg' && view === 'rapport'
              ? 'renderEegReportView'
              : view === 'impl'
                ? 'renderImplantationView'
                : VIEW_FN[view],
        box = $('scr-view');
      this.showRaw(view === 'loc' ? 'loc' : 'view');
      box.innerHTML = '';
      if (fn && this[fn]) {
        this[fn](box, st);
        if (this.viewHeadTools) this.viewHeadTools(box, st, view);
      } else
        box.innerHTML = `<div class="scr-inner"><div class="hint">Vue « ${esc(view)} » indisponible dans cette version.</div></div>`;
    },
    /** affiche une section (patients, dossier, staff, imaging, view, loc) ou l'espace de travail (work) */
    showRaw(name) {
      if (this.ui.screen === 'work' && name !== 'work') this.persistWorkspace();
      const sec = name === 'loc' ? 'view' : name;
      // réglages des coupes : propres à chaque contexte (slvKey / slvSwitch, imaging_panel.js)
      this.ui.screen = name;
      for (const s of ['patients', 'dossier', 'staff', 'imaging', 'view']) {
        const el = $('scr-' + s);
        if (!el) continue;
        el.hidden = s !== sec;
        if (s !== sec && (s === 'imaging' || s === 'view')) el.innerHTML = '';
      }
      if (this.slices && this._ipHost && !this._ipHost.isConnected) {
        this.slices.destroy();
        this.slices = null;
        this._ipHost = null;
      }
      document.body.classList.toggle('screen-open', name !== 'work');
      document.body.classList.toggle('no-dossier', !this.dossier);
      document.body.classList.toggle('at-patients', name === 'patients');
      if (name === 'patients') {
        this.renderPatients();
        this.renderParcours();
        this.renderSubbar();
      }
      if (name === 'work')
        setTimeout(() => {
          this.viewer.resize();
          if (this.tl && this.tl.render) this.tl.render();
        }, 30);
      if (name === 'work' && this.ui.dock && this.toggleDock && !(this.slices && this._ipHost === $('sliceDock')))
        this.toggleDock(true);
    },
    /** compatibilité : anciens noms d'écrans */
    showScreen(name) {
      const d = this.dossier;
      if (!d || name === 'patients') {
        this.showRaw('patients');
        return;
      }
      if (name === 'dossier') return this.go({ stage: 'dossier', view: 'synthese' });
      if (name === 'imaging') return this.go({ stage: 'dossier', view: 'imagerie' });
      if (name === 'staff') {
        const m =
          (this.ui.meetingId && S.byId(d.meetings, this.ui.meetingId)) ||
          d.meetings
            .slice()
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))
            .pop();
        if (m) return this.go({ stage: 'meet:' + m.id, view: 'preparer' });
        this.toast('Aucun staff : « ＋ » dans la barre du parcours');
        return this.go({ stage: 'dossier' });
      }
      // espace de travail : la vue de travail de l'étape courante, sinon la crise ou l'exploration du contexte
      const cur = this.loc && this.currentStage();
      if (cur && this.loc && (this.loc.view === 'crise' || WORK[this.loc.view])) return this.go(this.loc);
      if (this.ctx && this.ctx.seizureId) return this.go({ seizureId: this.ctx.seizureId, view: 'crise' });
      if (this.ctx && this.ctx.explorationId) {
        const st = this.stageOfExploration(this.ctx.explorationId);
        if (st && st.kind === 'seeg') return this.go({ stage: st.key, view: 'planif' });
        const z = st && S.seizuresOfExploration(d, st.id).pop();
        if (z) return this.openSeizure(z.id);
        if (st) return this.go({ stage: st.key, view: 'crises' });
      }
      // sans contexte : la dernière exploration (SEEG → planification ; sinon sa dernière crise saisie)
      const ex = S.explorationsSorted(d).pop();
      if (ex && ex.kind === 'seeg') return this.go({ stage: 'ex:' + ex.id, view: 'planif' });
      const sz = ex && S.seizuresOfExploration(d, ex.id).pop();
      if (sz) return this.openSeizure(sz.id);
      return this.go({ stage: 'dossier' });
    },
    openSeizure(id) {
      this.go({ seizureId: id, view: 'crise' });
    },
    openExploration(id, view) {
      const st = this.stageOfExploration(id);
      if (st) this.go({ stage: st.key, view: view || (st.kind === 'seeg' ? 'planif' : 'apercu') });
    },

    // ================================================================ modes de l'espace de travail
    /** mode de l'espace de travail ; les modules s'y branchent par SV.Bus : 'workmode:before' (mode, prev) puis
     *  'workmode:after' (mode, prev) — à la place des anciennes greffes emboîtées (8 surcharges en v4.21) */
    setWorkMode(mode) {
      const prev = this.ui.wm;
      SV.Bus.emit('workmode:before', this, mode, prev);
      const r = this._setWorkModeCore(mode);
      SV.Bus.emit('workmode:after', this, mode, prev);
      // ligne v4 : chaque poste de travail a sa disposition (panneaux repliés ou non) ; une vue agrandie est rendue
      if (prev !== mode && this.shellApply) {
        if (this._shellMax) this.shellMax(false);
        this.shellApply();
      }
      if (SV.Scope) SV.Scope.apply(this, 'workmode');
      return r;
    },
    _setWorkModeCore(mode) {
      const prev = this.ui.wm;
      this.ui.wm = mode;
      if (prev === 'stim' && mode !== 'stim' && this.ui.slv) this.ui.slv.pair = null;
      const all = ['semio', 'semioSeeg', 'plan', 'stim', 'thermo', 'quant'];
      for (const m of all) document.body.classList.toggle('wm-' + m, m === mode);
      const tools = !!mode && !['semio', 'semioSeeg'].includes(mode);
      document.body.classList.toggle('wm-tools', tools);
      document.body.classList.toggle('wm-seeg', !!mode && mode !== 'semio');
      if (!mode) return;
      const tabs = WM_TABS[mode] || WM_TABS.semio;
      document.querySelectorAll('#tabs [data-tab]').forEach(b => {
        b.hidden = !tabs.includes(b.dataset.tab);
      });
      document.getElementById('tabs').classList.toggle('single', tabs.length === 1);
      if (!tabs.includes(this.ui.tab) || prev !== mode)
        this.setTab(
          mode === 'semioSeeg' && prev !== mode
            ? 'seegsz'
            : tabs.includes(this.ui.tab)
              ? this.ui.tab
              : mode === 'semio'
                ? 'network'
                : tabs[0]
        ); // phase 1 : la crise s'ouvre sur « Réseau à t »
      // affichage adapté : verre, électrodes, sans réseau pour les outils SEEG ; le réseau revient en sémiologie
      if (prev !== mode && this.viewer) {
        const V3 = this.viewer;
        if (tools)
          for (let i = 0; i < V3.cells.length; i++)
            V3.setCellConfig(
              i,
              {
                fibers: false,
                nodes: false,
                sync: false,
                netLabels: false,
                electrodes: true,
                labels: true,
                opacity: Math.min(V3.cells[i].cfg.opacity, mode === 'plan' ? 0.55 : 0.35),
                frontGlass: true,
                sub: true,
              },
              true
            );
        else if (prev && !['semio', 'semioSeeg'].includes(prev))
          for (let i = 0; i < V3.cells.length; i++)
            V3.setCellConfig(i, { fibers: true, nodes: true, sync: true, netLabels: true, opacity: 1 }, true);
        if (V3.onCellChange) V3.onCellChange();
      }
      // stimulations, thermocoagulations : coupe de l'électrode courante dans son axe, à côté de la 3D
      if ((mode === 'stim' || mode === 'thermo') && this.dossier && S.refImaging(this.dossier)) {
        this._dockAuto = !this.ui.dock || this._dockAuto;
        if (this.toggleDock) this.toggleDock(true).then(() => this.seegDockFollow && this.seegDockFollow());
      } else if (
        (this._dockAuto || this._dockAutoQ) &&
        prev &&
        !['semio', 'semioSeeg'].includes(prev) &&
        ['semio', 'semioSeeg', 'plan'].includes(mode)
      ) {
        this._dockAuto = false;
        this._dockAutoQ = false;
        if (this.toggleDock) this.toggleDock(false);
      } else if (this._dockAuto && prev && (prev === 'stim' || prev === 'thermo')) {
        this._dockAuto = false;
        if (this.toggleDock) this.toggleDock(false);
      }
      setTimeout(() => this.viewer && this.viewer.resize(), 40);
    },

    // ================================================================ barre du parcours
    renderParcours() {
      const box = $('parcours'),
        cp = $('crPatient');
      if (!box) return;
      const d = this.dossier;
      if (cp) cp.textContent = d ? this.dname(d) + ' ▾' : '—';
      if (!d || this.ui.screen === 'patients') {
        box.innerHTML = '';
        return;
      }
      const cur = this.loc ? this.loc.stage : null;
      box.innerHTML =
        this.parcours()
          .map(
            st =>
              `<button class="pstep k-${st.kind}${st.key === cur ? ' on' : ''}" data-key="${esc(st.key)}" title="${esc(this.stageTitle(st))}"><i class="dot s-${esc(st.status || '')}"></i>${esc(st.label)}</button>`
          )
          .join('<span class="psep"></span>') +
        '<button class="pstep add" id="pAdd" title="Nouvelle étape : vidéo-EEG, SEEG, staff, chirurgie, suivi">＋</button>';
      box.querySelectorAll('.pstep[data-key]').forEach(b => (b.onclick = () => this.go({ stage: b.dataset.key })));
      $('pAdd').onclick = e => this.addStageMenu(e.currentTarget);
      // audit P01 / P03 : barre chronologique ; si elle déborde, les étapes les plus anciennes (hors Dossier et étape
      // ouverte) se replient sous « ‹ n », qui les liste
      this.parcoursFold(box);
      // la largeur de la barre dépend des boutons voisins (rapport, état), posés après : nouvelle mesure au tour suivant
      clearTimeout(this._pFold);
      this._pFold = setTimeout(() => this.parcoursFold(box), 60);
      const on = box.querySelector('.pstep.on');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    /** replie les étapes les plus anciennes (hors Dossier et étape ouverte) sous « ‹ n » tant que la barre déborde */
    parcoursFold(box) {
      box.querySelectorAll('.pstep.more').forEach(b => b.remove());
      box.querySelectorAll('[hidden]').forEach(b => (b.hidden = false));
      if (!box.clientWidth || box.scrollWidth <= box.clientWidth + 1) return;
      const steps = [...box.querySelectorAll('.pstep[data-key]')].filter(
          b => b.dataset.key !== 'dossier' && !b.classList.contains('on')
        ),
        hidden = [],
        more = document.createElement('button');
      more.className = 'pstep more';
      box.querySelector('.pstep[data-key=dossier]').after(more);
      while (steps.length && box.scrollWidth > box.clientWidth + 1) {
        const b = steps.shift();
        hidden.push(b.dataset.key);
        b.hidden = true;
        if (b.previousElementSibling && b.previousElementSibling.classList.contains('psep'))
          b.previousElementSibling.hidden = true;
        more.textContent = '‹ ' + hidden.length;
      }
      more.title = 'Étapes plus anciennes : ' + hidden.length;
      more.onclick = () => {
        const r = more.getBoundingClientRect(),
          P = this.parcours();
        this.popupMenu(
          hidden.map(k => {
            const st = P.find(x => x.key === k);
            return { label: st ? st.label : k, run: () => this.go({ stage: k }) };
          }),
          r.left,
          r.bottom + 4
        );
      };
      const on = box.querySelector('.pstep.on');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    stageTitle(st) {
      const d = this.dossier;
      if (st.kind === 'dossier') return 'Dossier du patient : synthèse, histoire clinique, bilans, imagerie, galerie';
      if (st.kind === 'meeting')
        return `${V.meeting[st.obj.kind]} · ${fmtDate(st.date)} · ${st.status === 'final' ? 'validé' : 'brouillon'}`;
      if (st.kind === 'procedure')
        return `${V.procedure[st.obj.type]}${st.date ? ' · ' + fmtDate(st.date) : ' · à dater'}`;
      if (st.kind === 'followup')
        return `${d.outcomes.length} évaluation${d.outcomes.length > 1 ? 's' : ''} du devenir`;
      const ex = st.obj,
        n = S.seizuresOfExploration(d, ex.id).length;
      return `${ex.kind === 'other' && ex.context ? V.explorationContext[ex.context] : V.exploration[ex.kind]} · ${ex.start ? fmtDate(ex.start) : 'à dater'}${ex.end ? ' → ' + fmtDate(ex.end) : ''} · ${V.explorationStatus[ex.status] || ''} · ${n} crise${n > 1 ? 's' : ''}`;
    },
    addStageMenu(anchor) {
      const d = this.dossier,
        r = anchor.getBoundingClientRect();
      this.popupMenu(
        [
          { head: 'Nouvelle étape du parcours' },
          { label: 'Vidéo-EEG de scalp (phase 1)', run: () => this.newExplorationStage('phase1') },
          {
            label: 'EEG ambulatoire (avant la phase 1)',
            run: () => this.newExplorationStage('other', { context: 'ambu' }),
          },
          { label: 'SEEG', run: () => this.newExplorationStage('seeg') },
          { label: 'Staff (réunion de concertation)', run: () => this.newMeeting() },
          {
            label: 'Chirurgie ou autre procédure',
            run: () => {
              const p = this.edit({}, () => S.addProcedure(d, { date: '' }));
              this.go({ stage: 'proc:' + p.id });
            },
          },
          {
            label: 'Suivi (évaluation du devenir)',
            run: () => {
              const p = d.procedures
                .slice()
                .sort((a, b) => String(a.date).localeCompare(String(b.date)))
                .pop();
              this.edit({}, () => {
                S.addOutcome(d, { procedureId: p ? p.id : null });
              });
              this.go({ stage: 'followup' });
            },
          },
          { label: 'Vidéo-EEG post-opératoire', run: () => this.newExplorationStage('other', { context: 'postop' }) },
          { label: 'Autre exploration', run: () => this.newExplorationStage('other') },
        ],
        Math.min(r.left, window.innerWidth - 330),
        r.bottom + 4
      );
    },
    newExplorationStage(kind, extra) {
      const d = this.dossier,
        hasPlan = S.implantations(d).length;
      const ex = this.edit({}, () =>
        S.addExploration(
          d,
          Object.assign(
            { kind, status: kind === 'seeg' ? 'planned' : 'ongoing', start: kind === 'seeg' ? '' : S.today() },
            extra || {}
          )
        )
      );
      if (kind === 'seeg' && hasPlan && this.implantChooser) {
        const open = S.latestHypotheses(d).filter(H => ['proposed', 'testing', 'confirmed'].includes(H.status));
        this.implantChooser({
          toEx: ex,
          hyps: open,
          seizures: S.allSeizures(d)
            .filter(z => z.events.length)
            .map(sz => ({ sz })),
          title: `Schéma d’implantation de ${ex.label}`,
          onDone: () => this.go({ stage: 'ex:' + ex.id, view: 'planif' }),
          onCancel: () => this.go({ stage: 'ex:' + ex.id, view: 'planif' }),
        });
      }
      this.go({ stage: 'ex:' + ex.id, view: kind === 'seeg' ? 'planif' : 'apercu' });
    },

    // ================================================================ sous-barre : vues de l'étape
    renderSubbar() {
      const bar = $('subbar');
      if (!bar) return;
      const d = this.dossier,
        st = this.currentStage();
      document.body.classList.toggle('has-subbar', !!(d && st && this.ui.screen !== 'patients'));
      if (!d || !st || this.ui.screen === 'patients') {
        bar.innerHTML = '';
        this.updateReportButton();
        return;
      }
      const all = VIEWS[st.kind] || VIEWS.dossier,
        T = TABS[st.kind],
        views = T ? all.filter(v => T.includes(v[0])) : all,
        lv = this.loc.view === 'crise' ? 'crises' : this.loc.view;
      // une vue qui n'est pas un onglet : son onglet est allumé et son nom suit la barre (« Implantation › Localisation »)
      const sub = T && !T.includes(lv) ? all.find(v => v[0] === lv) : null,
        cur = sub
          ? (lv === 'analyses' && PART_TAB[this.ui.anaPart] ? PART_TAB[this.ui.anaPart] : TAB_OF[lv]) || lv
          : lv;
      // audit P43 : le nom de la vue suit l'onglet allumé, en fil (« Synthèse › Tracés et résultats »), lisible comme la vue ouverte
      let extra = sub
        ? `<span class="sb-sub" title="ouvert depuis l’onglet « ${esc((all.find(v => v[0] === cur) || [0, ''])[1])} »">› ${esc(sub[1])}${lv === 'analyses' && this.ui.anaPart ? (this.ui.anaPart === 'ict' ? ' · critiques' : ' · intercritiques') : ''}</span>`
        : '';
      // dessins de l'auteur (10 décembre) : la liste courte des crises, sur sa ligne sous les onglets ; la crise ouverte est allumée
      let band = '';
      if (this.loc.view === 'crise' && this.ctx && this.ctx.seizureId) {
        const ex = st.obj,
          list = ex && ex.id ? S.seizuresOfExploration(d, ex.id) : S.reportedSeizures(d),
          i = list.findIndex(z => z.id === this.ctx.seizureId);
        const tr = z => (ex && ex.id && S.seizureTrace ? S.seizureTrace(d, ex, z).state : 'none'),
          vid = z => (d.gallery || []).some(g => g.seizureId === z.id && /^video\//.test(g.mime || ''));
        const when = z => {
          const v = String(z.datetime || '');
          return v.length > 10
            ? `${v.slice(8, 10)}/${v.slice(5, 7)} ${v.slice(11, 16)}`
            : v
              ? `${v.slice(8, 10)}/${v.slice(5, 7)}`
              : '';
        };
        band = `<div class="sz-band" role="tablist" aria-label="Crises de l’exploration"><button class="mini-btn" data-a="szprev" title="crise précédente"${i <= 0 ? ' disabled' : ''}>‹</button>${list.map(z => `<button class="szb${z.id === this.ctx.seizureId ? ' on' : ''}${z.habitual === 'no' ? ' unusual' : ''}" data-sz="${esc(z.id)}" title="${esc([z.label, when(z), z.habitual === 'yes' ? 'habituelle' : z.habitual === 'no' ? 'non habituelle' : '', z.events.length ? z.events.length + ' signe(s)' : 'à décrire', tr(z) === 'linked' ? 'tracé rattaché' : tr(z) === 'covering' ? 'tracé à rattacher' : '', vid(z) ? 'vidéo' : ''].filter(Boolean).join(' · '))}"><b>${esc(z.label)}</b><span class="muted">${esc(when(z))}</span>${tr(z) === 'linked' ? '<i class="szb-k" aria-hidden="true">〰</i>' : ''}${vid(z) ? '<i class="szb-k" aria-hidden="true">▶</i>' : ''}${z.events.length ? '' : '<i class="szb-todo" title="sémiologie à décrire"></i>'}</button>`).join('')}<button class="mini-btn" data-a="sznext" title="crise suivante"${i >= list.length - 1 ? ' disabled' : ''}>›</button>${ex && ex.id ? '<button class="mini-btn" data-a="newsz" title="Nouvelle crise de cette exploration">＋ Crise</button><button class="mini-btn" data-a="szlist" title="Toutes les crises de l’exploration, leurs lectures, leurs tracés et leurs vidéos : onglet Crises">Liste ›</button>' : ''}</div>`;
      }
      const actions = [];
      // audit P55 : l'écran Diapositives porte son propre « ▶ Présenter » ; pas de second bouton dans la barre
      if (st.kind === 'meeting' && this.loc.view !== 'diapos')
        actions.push(
          `<button class="mini-btn${this.loc.view === 'presenter' ? '' : ' primary'}" data-a="present" title="Diaporama plein écran (F2)">▶ Présenter</button>`
        );
      const status =
        st.kind === 'seeg' || st.kind === 'phase1' || st.kind === 'other'
          ? `<select class="sb-status" title="statut de l’exploration">${Object.entries(V.explorationStatus)
              .map(([k, l]) => `<option value="${k}"${st.obj.status === k ? ' selected' : ''}>${l}</option>`)
              .join('')}</select>`
          : '';
      bar.innerHTML = `<div class="sb-title"><b>${esc(st.kind === 'dossier' ? this.dname(d) : st.label)}</b><span class="muted">${esc(st.kind === 'dossier' ? this.patientLine() : st.kind === 'meeting' ? V.meeting[st.obj.kind] : st.kind === 'procedure' ? V.procedure[st.obj.type] : st.kind === 'followup' ? 'devenir' : st.date ? fmtDate(st.date) : 'à dater')}</span>${status}</div>
        <nav class="sb-tabs">${views.map(([k, l], i) => `<button data-v="${k}" class="${k === cur ? 'on' : ''}" title="${esc(VIEW_HINT[k] || '')}">${esc(l)}</button>${k === cur ? extra : ''}`).join('')}</nav>${views.some(v => v[0] === cur) ? '' : extra}<span class="spacer"></span>${actions.join('')}${band}`;
      bar
        .querySelectorAll('.sb-tabs [data-v]')
        .forEach(b => (b.onclick = () => this.go({ stage: st.key, view: b.dataset.v })));
      const ss = bar.querySelector('.sb-status');
      if (ss)
        ss.onchange = () => {
          this.edit({ kind: 'exploration', id: st.obj.id, text: st.obj.label }, () => {
            st.obj.status = ss.value;
          });
          this.renderParcours();
        };
      const A = a => bar.querySelector(`[data-a=${a}]`);
      if (A('szprev')) {
        const list = st.obj && st.obj.id ? S.seizuresOfExploration(d, st.obj.id) : S.reportedSeizures(d),
          i = list.findIndex(z => z.id === this.ctx.seizureId);
        A('szprev').onclick = () => {
          if (i > 0) this.openSeizure(list[i - 1].id);
        };
        A('sznext').onclick = () => {
          if (i < list.length - 1) this.openSeizure(list[i + 1].id);
        };
      }
      if (A('newsz')) A('newsz').onclick = () => this.newSeizureIn(st.obj);
      if (A('szlist')) A('szlist').onclick = () => this.go({ stage: st.key, view: 'crises' });
      bar.querySelectorAll('.sz-band .szb[data-sz]').forEach(
        b =>
          (b.onclick = () => {
            if (b.dataset.sz !== (this.ctx && this.ctx.seizureId)) this.openSeizure(b.dataset.sz);
          })
      );
      {
        const on = bar.querySelector('.sz-band .szb.on');
        if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (A('present')) A('present').onclick = () => this.go({ stage: st.key, view: 'presenter' });
      this.updateReportButton();
    },
    patientLine() {
      const P = this.dossier.patient,
        age = P.birthYear ? new Date().getFullYear() - +P.birthYear : null;
      return [
        P.sex === 'F' ? 'F' : P.sex === 'M' ? 'M' : '',
        age != null ? age + ' ans' : '',
        P.handedness ? V.handedness[P.handedness] : '',
        S.onsetText(P) ? 'premières crises à ' + S.onsetText(P) : '',
      ]
        .filter(Boolean)
        .join(' · ');
    },
    /** nouvelle crise de l'exploration (ex null : crise rapportée, au niveau du dossier) */
    newSeizureIn(ex) {
      const d = this.dossier;
      const sz = this.edit({}, () => {
        const z = S.addSeizure(d, ex ? ex.id : null, { datetime: this.defaultDT(ex ? S.today() : '') });
        if (S.renumberSeizures && ex) S.renumberSeizures(d, ex.id);
        return z;
      });
      this.openSeizure(sz.id);
    },
    /** bouton « Rapport » : rapport de l'étape ouverte */
    updateReportButton() {
      const b = $('btnReport');
      if (!b) return;
      const st = this.currentStage();
      b.disabled = !this.dossier;
      b.hidden = !this.dossier || this.ui.screen === 'patients';
      b.textContent =
        !st || st.kind === 'dossier' || st.kind === 'procedure' || st.kind === 'followup'
          ? 'Rapport du dossier'
          : st.kind === 'meeting'
            ? 'Compte rendu du staff'
            : st.kind === 'seeg'
              ? 'Rapport SEEG'
              : 'Rapport ' + st.label;
    },
    reportForStage() {
      const st = this.currentStage();
      if (!this.dossier) return;
      if (st && st.kind === 'meeting') return this.reportDialog({ staff: st.obj });
      if (st && st.kind === 'seeg') {
        if (this.seegReportDialog) return this.seegReportDialog(st.obj);
      }
      if (st && (st.kind === 'phase1' || st.kind === 'other')) return this.reportDialog({ exploration: st.obj });
      return this.reportDialog();
    },

    // ================================================================ menus du patient et « ⋯ »
    patientMenu(anchor) {
      const d = this.dossier,
        r = anchor.getBoundingClientRect();
      const items = [{ head: d ? this.dname(d) : 'Aucun patient' }];
      if (d)
        items.push(
          { label: 'Exporter le dossier complet (.episcope)', run: () => this.exportBundleUI(null, false) },
          {
            label: 'Exporter le dossier léger (sans les images d’origine)',
            run: () => this.exportBundleUI(null, true),
          },
          // audit P06 : l'import d'images est dans Imagerie (« + Images ») ; la liste des patients, au bouton « Patients » voisin
          { sep: true },
          { label: 'Fermer le dossier', run: () => this.closeDossier() }
        );
      else items.push({ label: 'Liste des patients', run: () => this.showRaw('patients') });
      this.popupMenu(items, Math.max(8, r.left), r.bottom + 4);
    },
    /** v5 — densité : compacte (portable 1366 px), automatique (selon la fenêtre), large (écran 27″ ou projection) ; mémorisée sur ce poste */
    densityMenu(anchor) {
      const r = anchor.getBoundingClientRect(),
        set = v => {
          if (v) document.documentElement.dataset.density = v;
          else delete document.documentElement.dataset.density;
          try {
            localStorage.setItem('sv_density', v || '');
          } catch (e) {
            /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
          }
          if (this.densityApply) this.densityApply();
          setTimeout(() => {
            if (this.viewer) this.viewer.resize();
            if (this.tl && this.tl.render) this.tl.render();
          }, 60);
        },
        cur = document.documentElement.dataset.density || '',
        it = (v, label, title) => ({ label: (cur === v ? '✓ ' : '') + label, title, run: () => set(v) });
      this.popupMenu(
        [
          { head: 'Densité de l’affichage' },
          it(
            '',
            'Automatique',
            'Compacte quand la fenêtre fait moins de 1000 px de haut ou 1400 px de large, normale sinon'
          ),
          it(
            'compact',
            'Compacte — écran 1280 × 1024, portable',
            'Barres, en-têtes, chrono et frise plus fins : les vues gardent la place'
          ),
          it('normal', 'Normale — grand écran'),
          it(
            'large',
            'Projection — salle de réunion, écran en basse résolution',
            'Textes plus grands et barres fines ; avec « ⤢ » (vue agrandie) et les volets repliés, les vues prennent l’écran'
          ),
        ],
        Math.max(8, r.left),
        r.bottom + 4
      );
    },
    moreMenu(anchor) {
      const r = anchor.getBoundingClientRect(),
        L = SV.Library;
      this.popupMenu(
        [
          { head: 'EpiScope' },
          {
            label: 'Importer un dossier (.episcope) ou une crise (.json)…',
            run: () => {
              $('fileOpen').value = '';
              $('fileOpen').click();
            },
          },
          { label: 'Exporter la cohorte (tables CSV, tous les patients)', run: () => this.exportCohort() },
          { label: 'Exporter la crise ouverte (.json)', run: () => this.saveCase() },
          { sep: true },
          { head: 'Paramétrage' },
          {
            label: 'Modèle sémiologique (réglages, connectome du patient)…',
            title:
              'Réglages du modèle de la crise ouverte et connectome du patient (était l’onglet « Modèle » du panneau d’une crise)',
            disabled: !this.state,
            run: () => this.modelDialog(),
          },
          { label: 'Base de référence (signes, priors, liens)…', run: () => this.openDB() },
          { label: 'Mode présentation de la vue 3D (F2)', run: () => this.present() },
          ...(document.body.classList.contains('shell-own')
            ? [
                {
                  label: 'Disposition d’origine de ce poste de travail (panneaux repliés ou non)',
                  run: () => this.shellReset(),
                },
              ]
            : []),
          {
            label:
              'Densité de l’affichage : ' +
              ({
                compact: 'compacte (1280 × 1024, portable)',
                normal: 'normale',
                large: 'projection (salle de réunion)',
              }[document.documentElement.dataset.density] || 'automatique') +
              '…',
            run: () => this.densityMenu(anchor),
          },
          {
            label: 'Polarité des tracés : ' + SV.Wave.label() + ' — inverser',
            run: () => {
              SV.Wave.negUp = !SV.Wave.negUp;
              this.toast('Polarité des tracés : ' + SV.Wave.label(), 3000);
              if (this._iev && this.ieegDraw) this.ieegDraw();
            },
          },
          { label: 'Manuel d’utilisation', run: () => this.openManual && this.openManual() },
          { label: 'Crédits et sources…', run: () => this.openCredits && this.openCredits() },
          { label: 'Mentions légales…', run: () => this.openLegal && this.openLegal() },
          { sep: true },
          { head: 'Langue' },
          ...[
            ['fr', 'Français'],
            ['en', 'English'],
          ].map(([k, l]) => ({
            label: (SV.I18n.lang === k ? '✓ ' : '') + l,
            run: () => {
              if (SV.I18n.lang !== k) SV.I18n.set(k);
            },
          })),
          { sep: true },
          { head: 'Thème' },
          ...[
            ['auto', 'automatique (celui du système)'],
            ['light', 'clair'],
            ['dark', 'sombre'],
          ].map(([k, l]) => ({
            label: ((document.documentElement.dataset.themePref || 'auto') === k ? '✓ ' : '') + l,
            run: () => this.setTheme(k),
          })),
          { sep: true },
          {
            label:
              'Utilisateurs… (moi : ' +
              ((SV.People && SV.People.me() && SV.People.label(SV.People.me(), true)) || L.user || '—') +
              ')',
            run: () => this.peopleDialog(),
          },
        ],
        r.right - 330,
        r.bottom + 4
      );
    },
    /** ferme le dossier ouvert (retour à la liste) */
    async closeDossier() {
      if (this.dossier) {
        this.persistWorkspace();
        await this.flushSave();
        await SV.Library.unlock(this.dossier);
        // dossier fermé explicitement : sa prochaine ouverture se fait sur Dossier › Synthèse (pas sur la dernière vue)
        try {
          const id = this.dossier.id,
            cl = JSON.parse(localStorage.getItem('sv_closed') || '[]').filter(x => x !== id);
          cl.push(id);
          localStorage.setItem('sv_closed', JSON.stringify(cl.slice(-200)));
        } catch (e) {
          /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
        }
      }
      this.dossier = null;
      this.ctx = null;
      this.loc = null;
      this.patientAnat = null;
      this._volCache = new Map();
      this.ui.slv = null;
      this._slvKey = null;
      if (this.slices) {
        this.slices.destroy();
        this.slices = null;
        this._ipHost = null;
      }
      if (this.ui.dock && this.toggleDock) this.toggleDock(false);
      if (this.setAnatomy) this.setAnatomy('template', true);
      this._loading = true;
      this.newCase(true);
      this._loading = false;
      try {
        localStorage.removeItem('sv_last');
      } catch (e) {
        /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
      }
      this.setSaveState('none');
      this.showRaw('patients');
    },
  };
  M.VIEWS = VIEWS;
  Object.assign(SV.app, M);
  SV.Nav = { VIEWS, WORK, WM_TABS };
})((window.SV = window.SV || {}));
