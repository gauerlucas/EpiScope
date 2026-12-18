/* EpiScope — anat_ui.js : anatomie du patient calculée sur son T1, sans logiciel externe, et bascule gabarit ↔ patient.
 *
 * Chaîne (Dossier › Imagerie → « Calculer l'anatomie », ou « Recaler tout + anatomie ») :
 *   1. T1 de référence « conformé » (256³, 1 mm, LIA ; SV.MeshNet.conform, dans un worker) ;
 *   2. segmentation aparc+aseg 104 classes (MeshNet, modèles brainchop ; prémodèle de recadrage SB/SG), multi-fil ;
 *   3. recalage affine sur le gabarit MNI 2009b (centres de ~100 structures), parcellation VEP du patient
 *      (SV.Anat.prepare) et transformation rigide « d'affichage » (cerveau orienté comme le gabarit, à sa taille) ;
 *   4. surfaces piales et gonflées des deux hémisphères, profondeur sulcale, région VEP par sommet, structures profondes
 *      (3 workers en parallèle : SV.Anat.hemisphere ×2, SV.Anat.structures) ;
 *   5. dérivés rangés dans le dossier (derivatives/anat/) : segmentation et parcellation VEP en NIfTI (+ tables .tsv, style
 *      BIDS « dseg »), surfaces (format binaire EpiScope ; export GIfTI à la demande). L'archive « légère » les garde.
 * Le dossier décrit la chaîne dans d.anatomy (méthode, transformations, contrôle qualité, durées).
 *
 * Espaces : « monde » = RAS scanner du T1 de référence (plots réels, NIfTI) ; « affichage » = monde × toDisplay (rigide) ;
 * « gabarit » = MNI ICBM 152 NLin 2009b asymétrique (v3.0.0 ; fsaverage / MNI305 avant), monde × toTemplate (affine). La vue 3D travaille en affichage (anatomie du
 * patient) ou en gabarit ; les coupes 3D suivent.                                                                     */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    S = SV.Store,
    L = SV.Library,
    M4 = SV.Mat4;
  const esc = SV.U.esc;
  const fmtS = ms =>
    ms >= 60000
      ? Math.floor(ms / 60000) + ' min ' + String(Math.round(ms / 1000) % 60).padStart(2, '0') + ' s'
      : Math.round(ms / 1000) + ' s';

  // ---- méthodes de segmentation du T1 (v4.19) : choisies une à une, en cascade, ou comparées puis choisies à la main
  const SEG_NAME = {
    auto: 'automatique (cascade contrôlée)',
    net: 'réseau MeshNet tel quel',
    bias: 'réseau après correction du biais',
    smooth: 'réseau sur image corrigée et lissée',
    atlas: 'atlas MNI (type SPM, sans réseau)',
    compare: 'comparer et choisir à la main',
    import: 'segmentation importée',
    user: 'choix manuel',
    edit: 'corrigée à la main',
  };
  const SEG_SHORT = {
    net: 'réseau',
    bias: 'biais corrigé',
    smooth: 'image lissée',
    atlas: 'atlas',
    import: 'importée',
  };
  const SEG_HINT = {
    auto: 'réseau tel quel ; si le contrôle de qualité échoue : biais corrigé, image lissée, puis atlas (atlas en premier avant 2 ans) ; la première satisfaisante, sinon la meilleure',
    net: 'brainchop / MeshNet sur le T1 conformé (prémodèle SB / SG pour le recadrage) : rapide, le plus précis sur un T1 adulte standard',
    bias: 'champ de biais estimé dans le cerveau (masque mindgrab, mélange de gaussiennes), indépendant du réseau, puis réseau sur l’image corrigée — T1 hétérogènes, antennes de surface (le masque du cerveau se calcule une fois par session : quelques minutes)',
    smooth:
      'image corrigée du biais puis légèrement lissée (σ 0,6 mm) — acquisitions < 1 mm à texture fine que le réseau ne reconnaît pas',
    atlas:
      'recalage affine sur le gabarit MNI, tissus par mélange de gaussiennes à a priori spatiaux avec champ de biais (esprit SPM) — enfants, nourrissons (contraste inversé), cerveaux atypiques ; frontières de Desikan approximatives',
    compare:
      'calcule les quatre méthodes, affiche les résultats côte à côte (coupes, contrôle de qualité) ; vous choisissez celle qui est gardée',
  };
  const SEG_TEXT = c => {
    const net = 'MeshNet aparc+aseg 104 classes (brainchop, Masoud et al. 2023 / Fedorov et al. 2017) sur T1 conformé';
    if (c.id === 'net') return net;
    if (c.id === 'bias') return net + ', après correction du biais de champ (EM 3 classes dans le masque mindgrab)';
    if (c.id === 'smooth') return net + ', sur l’image corrigée du biais et lissée (σ 0,6 mm)';
    if (c.id === 'atlas')
      return 'segmentation atlas sans réseau (recalage affine 12 ddl sur MNI ICBM 152 2009b, mélange de gaussiennes à a priori spatiaux avec champ de biais, champ de Markov ; esprit de la segmentation unifiée de SPM, Ashburner & Friston 2005), étiquettes du modèle aparc+aseg 104';
    if (c.id === 'import')
      return (
        'segmentation importée (' +
        ((c.info && c.info.import && c.info.import.source) || 'fichier externe') +
        ')' +
        (c.info && c.info.atlas ? ', complétée par le gabarit MNI (méthode atlas à tissus imposés)' : '')
      );
    if (c.id === 'edit') {
      const e = (c.info && c.info.edit) || {};
      return (
        (e.base || 'segmentation précédente') +
        ` ; corrigée à la main sur les coupes (couche ${e.layer === 'vep' ? 'VEP' : 'aparc+aseg'}, ${e.voxels || 0} voxels changés)`
      );
    }
    return c.name || c.id;
  };
  /** âge (années, décimal) à une date ; mois de naissance inconnu → milieu d'année */
  function ageYears(P, date) {
    if (!P || !P.birthYear) return null;
    const d = date ? new Date(String(date).slice(0, 10) + 'T12:00:00') : new Date();
    if (isNaN(d)) return null;
    const b = +P.birthYear + (P.birthMonth ? (+P.birthMonth - 0.5) / 12 : 0.5),
      a = d.getFullYear() + (d.getMonth() + d.getDate() / 31) / 12 - b;
    return a >= 0 && a < 130 ? a : null;
  }
  /** limites du contrôle de qualité selon l'âge : volume étiqueté (mm³), échelles patient → gabarit adulte, recalage (mm) */
  function segLimits(age) {
    const L = {
      unlabeled: 0.05,
      rms: 6.5,
      extent: 158,
      vmin: 8.5e5,
      vmax: 1.6e6,
      smin: 0.8,
      smax: 1.3,
      band: 'adulte',
    };
    if (age == null) return Object.assign(L, { band: 'âge inconnu (limites adultes)' });
    if (age < 0.5)
      return Object.assign(L, { rms: 8.5, vmin: 3e5, vmax: 9e5, smin: 0.95, smax: 1.8, band: 'moins de 6 mois' });
    if (age < 2)
      return Object.assign(L, { rms: 8, vmin: 4.5e5, vmax: 1.3e6, smin: 0.9, smax: 1.6, band: '6 mois à 2 ans' });
    if (age < 6)
      return Object.assign(L, { rms: 7.5, vmin: 7e5, vmax: 1.5e6, smin: 0.85, smax: 1.45, band: '2 à 6 ans' });
    if (age < 12)
      return Object.assign(L, { rms: 7, vmin: 8.5e5, vmax: 1.6e6, smin: 0.8, smax: 1.35, band: '6 à 12 ans' });
    return Object.assign(L, { band: age < 18 ? '12 à 18 ans' : 'adulte' });
  }

  /** données embarquées (modèles MeshNet, table du gabarit) : window.SV_ASSETS (développement) ou <script id="sv-asset-…"> */
  const ASSETS = {};
  function asset(name) {
    if (ASSETS[name]) return ASSETS[name];
    const w = window.SV_ASSETS && window.SV_ASSETS[name];
    if (w) return (ASSETS[name] = w);
    const el = document.getElementById('sv-asset-' + name);
    if (!el) return null;
    return (ASSETS[name] = JSON.parse(el.textContent));
  }

  const M = {
    asset,
    anatMode: 'template',
    // ================================================================ calcul
    anatAvailable() {
      return !!(SV.MeshNet && SV.Anat && SV.Mesh && SV.VolOps && asset('model21_104class') && asset('template_anat'));
    },
    /** chaîne complète (v4.19) : segmentation par la méthode choisie (opts.mode : 'auto' cascade contrôlée, 'net', 'bias',
     *  'smooth', 'atlas', 'compare' — toutes, puis choix à la main —, 'import' avec opts.files), puis parcellation VEP,
     *  surfaces et dérivés (finishAnatomy). Les segmentations calculées restent en mémoire pendant la session (segCtx) :
     *  passer de l'une à l'autre ne refait que la fin de la chaîne. */
    async computeAnatomy(opts) {
      opts = opts || {};
      const d = this.dossier,
        R0 = d && S.refImaging(d),
        ref = opts.imagingId ? S.byId(d.imaging, opts.imagingId) : R0;
      if (!R0 || !ref) {
        this.toast('Ajoutez d’abord un T1 de référence');
        return;
      }
      if (!this.anatAvailable()) {
        this.toast('Module d’anatomie absent de cette version');
        return;
      }
      if (this.ui.anatJob) {
        this.toast('Calcul de l’anatomie déjà en cours');
        return;
      }
      // ligne v4 : anatomie d'un autre T1 (autre époque) — il lui faut un passage rigide vers la référence pour être placée
      if (ref.id !== R0.id && !S.referenceMap(d, ref, R0)) {
        this.toast(
          'Recalez d’abord ce T1 sur la référence : son anatomie doit pouvoir être placée à côté de celle en service',
          5000
        );
        return;
      }
      const mode = opts.mode || (d.settings && d.settings.segMethod) || 'auto';
      const job = this.jobStart('Anatomie du patient' + (mode !== 'auto' ? ' · ' + (SEG_NAME[mode] || mode) : '')),
        t0 = performance.now(),
        T = {};
      let t1 = t0;
      const lap = k => {
        const t = performance.now();
        T[k] = Math.round(t - t1);
        t1 = t;
      };
      this.ui.anatJob = { started: Date.now(), message: 'préparation', mode };
      this.renderAnatCard();
      const prog = this._anatProg(job);
      try {
        const ctx = await this.segContext(ref, prog(0, 0.03));
        lap('conform');
        let cand;
        if (mode === 'import') cand = await this.segImport(ctx, opts.files || [], prog(0.03, 0.62));
        else {
          const young = ctx.age != null && ctx.age < 2,
            list =
              mode === 'auto'
                ? young
                  ? ['atlas', 'net', 'bias', 'smooth']
                  : ['net', 'bias', 'smooth', 'atlas']
                : mode === 'compare'
                  ? ['net', 'bias', 'smooth', 'atlas']
                  : [mode];
          cand = await this.segRun(ctx, list, prog(0.03, mode === 'compare' ? 1 : 0.62), {
            stopOnOk: mode === 'auto',
            force: !!opts.force,
          });
        }
        lap('segmentation');
        // décision de l'auteur (14 décembre) : en automatique, si aucune méthode ne passe le contrôle de qualité, rien
        // n'est retenu d'office — la comparaison s'ouvre et l'utilisateur choisit
        const noneOk = mode === 'auto' && cand && cand.q && !cand.q.ok;
        if (mode === 'compare' || noneOk) {
          ctx.finish = { service: opts.service, epoch: opts.epoch };
          this.ui.anatJob = null;
          job.done(
            noneOk
              ? `Aucune des ${ctx.list.length} méthodes ne passe le contrôle de qualité (${fmtS(performance.now() - t0)}) : choisissez celle à garder`
              : `${ctx.list.length} segmentations calculées en ${fmtS(performance.now() - t0)} : choisissez celle à garder`
          );
          this.renderAnatCard();
          this.openSegChooser();
          return;
        }
        cand.chosenBy = mode === 'auto' ? 'auto' : mode === 'import' ? 'import' : 'method';
        await this.finishAnatomy(ctx, cand, { job, prog, T, t0, lap, service: opts.service, epoch: opts.epoch });
      } catch (e) {
        console.error(e);
        this.ui.anatJob = null;
        job.fail(e.message);
        this.renderAnatCard();
      }
    },
    _anatProg(job) {
      return (a, b) => (p, msg) => {
        const f = typeof p === 'number' ? p : p && p.fraction != null ? p.fraction : 0,
          m = msg || (p && p.message) || '';
        job.progress(a + (b - a) * Math.max(0, Math.min(1, f)), m);
        if (m && this.ui.anatJob) {
          this.ui.anatJob.message = m;
          this.ui.anatJob.fraction = a + (b - a) * f;
          const el = $('anJobMsg');
          if (el) el.textContent = m;
        }
      };
    },
    /** segmentation choisie à la main (fenêtre de comparaison, ou résultat déjà calculé pendant la session) */
    async useSegCandidate(id) {
      const d = this.dossier,
        ctx = this.ui.segCtx,
        cand = ctx && ctx.list.find(c => c.id === id),
        ref = d && ctx && S.byId(d.imaging, ctx.refId);
      if (!cand || !ref || !S.refImaging(d)) {
        this.toast('Résultat introuvable (T1 retiré ?) : recalculez');
        return;
      }
      if (this.ui.anatJob) {
        this.toast('Calcul de l’anatomie déjà en cours');
        return;
      }
      const job = this.jobStart('Anatomie du patient · ' + cand.name),
        t0 = performance.now(),
        T = {};
      let t1 = t0;
      const lap = k => {
        const t = performance.now();
        T[k] = Math.round(t - t1);
        t1 = t;
      };
      this.ui.anatJob = { started: Date.now(), message: 'parcellation VEP et surfaces', mode: 'user' };
      this.renderAnatCard();
      cand.chosenBy = 'user';
      const F = ctx.finish || {};
      try {
        await this.finishAnatomy(ctx, cand, {
          job,
          prog: this._anatProg(job),
          T,
          t0,
          lap,
          service: F.service,
          epoch: F.epoch,
        });
      } catch (e) {
        console.error(e);
        this.ui.anatJob = null;
        job.fail(e.message);
        this.renderAnatCard();
      }
    },
    /** contexte de segmentation du T1 de référence : volume conformé, âge à la date du T1 (contrôle de qualité adapté),
     *  masque du cerveau et image corrigée du biais (calculés une fois), résultats déjà obtenus */
    async segContext(ref, pr) {
      const d = this.dossier;
      let ctx = this.ui.segCtx;
      const exKey = this.anatExclKey ? this.anatExclKey(ref.id) : '';
      if (ctx && ctx.refId === ref.id && ctx.dossierId === d.id && (ctx.exKey || '') === exKey) {
        const age = ageYears(d.patient, ref.date);
        if (age !== ctx.age) {
          ctx.age = age;
          ctx.limits = segLimits(age);
        }
        return ctx;
      }
      const vol = await this.imagingVolume(ref),
        W = SV.Work.available;
      pr(0, 'conformation du T1 (256³, 1 mm)');
      const conf = W
        ? await SV.Work.run(['nifti', 'meshnet'], 'MeshNet.conform', [vol, { mode: 'niivue' }])
        : SV.MeshNet.conform(vol, { mode: 'niivue' });
      const age = ageYears(d.patient, ref.date);
      // 4.0 — régions exclues (masques d'exclusion : cavité, malformation, lésion) : remplies en miroir avant la segmentation
      // (esprit de la normalisation énantiomorphe), puis retirées des étiquettes ; le recalage sur le gabarit et la
      // classification des tissus ne sont plus faussés par la lésion
      let lesion = null,
        confUse = conf;
      if (exKey && this.exclusionUnion) {
        pr(0.5, 'régions exclues de la segmentation (remplissage en miroir)');
        // ligne v4 : T1 autre que la référence — les masques sont dans le monde de la référence, la grille dans celui du T1
        const R0 = S.refImaging(d),
          mp = R0 && R0.id !== ref.id ? S.referenceMap(d, ref, R0) : null;
        const X =
          R0 && R0.id !== ref.id && !mp
            ? null
            : await this.exclusionUnion(
                {
                  dims: conf.dims,
                  affine: mp
                    ? Array.from(M4.mul(M4.from(mp.M), M4.from(Array.from(conf.affine))))
                    : Array.from(conf.affine),
                },
                1,
                { on: ref.id }
              );
        if (X && X.n) {
          const F = SV.Vol3D.mirrorFill(conf.data, conf.dims, X.data, {
            axis: SV.Vol3D.lrAxis(Array.from(conf.affine)),
          });
          confUse = Object.assign({}, conf, { data: F.data });
          lesion = {
            mask: X.data,
            names: X.names,
            cm3: +(SV.Vol3D.count(X.data) / 1000).toFixed(1),
            mirrored: F.n ? +(F.mirrored / F.n).toFixed(3) : 0,
            key: exKey,
          };
        }
      }
      return (this.ui.segCtx = {
        refId: ref.id,
        dossierId: d.id,
        conf: confUse,
        confRaw: conf,
        lesion,
        exKey,
        age,
        limits: segLimits(age),
        list: [],
        brain: null,
        bias: null,
      });
    },
    _segKit() {
      const W = SV.Work.available,
        nw = Math.max(1, Math.min(8, ((navigator && navigator.hardwareConcurrency) || 4) - 1));
      const model = SV.MeshNet.loadModel(asset('model21_104class')),
        pre = asset('model5_gw_ae') ? SV.MeshNet.loadModel(asset('model5_gw_ae')) : null;
      let pool = null;
      return {
        W,
        nw,
        model,
        pre,
        meta: { names: model.labels, fsCodes: model.fsCodes, hemi: model.hemi },
        getPool: () => pool || (pool = W ? SV.Work.pool(['meshnet'], nw) : null),
        close: () => {
          if (pool) {
            pool.close();
            pool = null;
          }
        },
      };
    },
    /** méthodes l'une après l'autre ; stopOnOk : la première qui passe le contrôle de qualité (cascade), sinon la meilleure */
    async segRun(ctx, methods, pr, o) {
      o = o || {};
      const K = this._segKit(),
        n = methods.length;
      try {
        for (let m = 0; m < n; m++) {
          const id = methods[m],
            sub = (p, msg) =>
              pr(
                (m + Math.max(0, Math.min(1, typeof p === 'number' ? p : (p && p.fraction) || 0))) / n,
                (n > 1 ? `${m + 1}/${n} · ${SEG_SHORT[id]} — ` : '') + (msg || (p && p.message) || '')
              );
          let c = !o.force && ctx.list.find(x => x.id === id);
          if (!c) {
            c = await this.segMethod(ctx, id, K, sub);
            c.q = await this.segJudge(c, ctx);
            ctx.list = ctx.list.filter(x => x.id !== id).concat([c]);
          }
          if (o.stopOnOk && c.q.ok) {
            c.reason = m ? `contrôle de qualité satisfaisant (${SEG_SHORT[id]})` : 'contrôle de qualité satisfaisant';
            return c;
          }
          if (o.stopOnOk && m < n - 1)
            sub(1, `contrôle de qualité : ${c.q.why.join(', ')} → ${SEG_SHORT[methods[m + 1]]}`);
        }
      } finally {
        K.close();
      }
      const tried = ctx.list.filter(c => methods.includes(c.id)),
        best = tried.slice().sort((a, b) => b.q.ok - a.q.ok || a.q.score - b.q.score)[0];
      best.reason =
        n === 1
          ? 'méthode choisie'
          : best.q.ok
            ? 'contrôle de qualité satisfaisant'
            : `meilleur score des ${n} méthodes`;
      return best;
    },
    /** masque du cerveau (mindgrab, cerveau + LCR ; repli : prémodèle SB/SG dilaté) et enveloppe dilatée (jamais le cou ni le scalp) */
    async segBrain(ctx, K, pr) {
      if (ctx.brain) return ctx.brain;
      const mg = asset('mindgrab'),
        conf = ctx.conf;
      let mask, source;
      if (mg) {
        pr(0, 'masque du cerveau (mindgrab)');
        mask = (
          await SV.MeshNet.segmentPass(conf, SV.MeshNet.loadModel(mg), {
            pool: K.getPool(),
            workers: K.W ? K.nw : 0,
            onProgress: pr,
          })
        ).labels;
        source = 'mindgrab';
      } else {
        if (!K.pre) throw new Error('ni mindgrab ni prémodèle : masque du cerveau impossible');
        pr(0, 'masque du cerveau (prémodèle SB/SG)');
        mask = (
          await SV.MeshNet.segmentPass(conf, K.pre, { pool: K.getPool(), workers: K.W ? K.nw : 0, onProgress: pr })
        ).labels;
        source = 'prémodèle SB/SG dilaté';
      }
      const env = K.W
        ? await SV.Work.run(['meshnet'], 'MeshNet.envelope', [mask, 4, 1])
        : SV.MeshNet.envelope(mask, 4, 1);
      if (source !== 'mindgrab')
        mask = K.W ? await SV.Work.run(['meshnet'], 'MeshNet.envelope', [mask, 3, 1]) : SV.MeshNet.envelope(mask, 3, 1);
      let n = 0;
      for (let o = 0; o < mask.length; o++) if (mask[o]) n++;
      if (n < 150000)
        throw new Error(`masque du cerveau trop petit (${Math.round(n / 1000)} cm³, ${source}) : T1 atypique ?`);
      return (ctx.brain = { mask, env, source, cm3: Math.round(n / 1000) });
    },
    async segMethod(ctx, id, K, pr) {
      const t0 = performance.now(),
        conf = ctx.conf,
        W = K.W,
        info = {};
      const pass = (img, envl, p) =>
        SV.MeshNet.segmentPass(conf, K.model, {
          image: img || undefined,
          premodel: K.pre,
          envelope: envl || undefined,
          pool: K.getPool(),
          workers: W ? K.nw : 0,
          onProgress: p,
        });
      let r;
      if (id === 'net') {
        pr(0, 'réseau MeshNet aparc+aseg (brainchop)');
        r = await pass(null, null, (f, m) => pr(f, m));
      } else if (id === 'bias' || id === 'smooth') {
        const B = await this.segBrain(ctx, K, (f, m) => pr(0.25 * f, m));
        if (!ctx.bias) {
          pr(0.25, 'correction du biais de champ (sans réseau, masque ' + B.source + ')');
          ctx.bias = W
            ? await SV.Work.run(['segatlas'], 'SegAtlas.biasCorrect', [conf.data, B.mask, {}])
            : SV.SegAtlas.biasCorrect(conf.data, B.mask, {});
        }
        if (ctx.bias.stats.skipped) throw new Error('correction du biais impossible : ' + ctx.bias.stats.skipped);
        let img = ctx.bias.data;
        info.harmonize = Object.assign({}, ctx.bias.stats);
        if (id === 'smooth') {
          pr(0.32, 'lissage léger de l’image corrigée (σ 0,6 mm)');
          img = W
            ? await SV.Work.run(['meshnet'], 'MeshNet.smoothImage', [img, 0.6])
            : SV.MeshNet.smoothImage(img, 0.6);
          info.harmonize.smooth = 0.6;
        }
        r = await pass(img, B.env, (f, m) =>
          pr(0.35 + 0.65 * f, (m || '') + (id === 'smooth' ? ' (image corrigée, lissée)' : ' (image corrigée)'))
        );
        info.brainMask = B.source;
      } else if (id === 'atlas') {
        const B = await this.segBrain(ctx, K, (f, m) => pr(0.3 * f, m)),
          tj = asset('template_spm');
        if (!tj) throw new Error('gabarit de la méthode atlas absent de cette version');
        const args = [conf, B.mask, tj, K.meta, {}],
          p2 = p => pr(0.3 + 0.7 * ((p && p.fraction) || 0), p && p.message);
        r = W
          ? await SV.Work.run(['nifti', 'coreg', 'meshnet', 'segatlas'], 'SegAtlas.segment', args, [], p2)
          : await SV.SegAtlas.segment(...args, p2);
        info.atlas = r.atlas;
        info.harmonize = r.harmonize;
        info.brainMask = B.source;
      } else throw new Error('méthode de segmentation inconnue : ' + id);
      return {
        id,
        name: SEG_NAME[id],
        labels: this.anatExclLabels(ctx, r.labels, info),
        coverage: r.coverage || null,
        info,
        ms: Math.round(performance.now() - t0),
      };
    },
    /** segmentation faite ailleurs, dans l'espace du T1 de référence : aparc+aseg / DKT+aseg (FreeSurfer, FastSurfer),
     *  aseg seul, carte de tissus (CAT12 p0, Brainstorm « tissues », SPM c1/c2/c3 → méthode atlas à tissus imposés) */
    async segImport(ctx, files, pr) {
      if (!files || !files.length) throw new Error('aucun fichier choisi');
      const t0 = performance.now(),
        K = this._segKit(),
        conf = ctx.conf,
        W = K.W;
      pr(0, 'lecture de la segmentation importée');
      const fl = [];
      for (const f of files)
        fl.push({
          name: f.name,
          bytes: f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(await f.arrayBuffer()),
        }); // File.bytes() existe aussi (méthode)
      const I = W
        ? await SV.Work.run(['nifti', 'siam', 'segatlas'], 'SegAtlas.fromImport', [fl, conf, K.meta])
        : await SV.SegAtlas.fromImport(fl, conf, K.meta);
      if (I.info.inHead != null && I.info.inHead < 0.6)
        throw new Error(
          `la segmentation ne tombe pas dans la tête du T1 de référence (${Math.round(100 * I.info.inHead)} % des voxels) : elle doit être dans l’espace de ce T1 (FreeSurfer : volumes de mri/ ; SPM / CAT12 : images natives)`
        );
      let labels,
        atlas = null;
      if (I.kind === 'aparcaseg')
        labels = W
          ? await SV.Work.run(['meshnet'], 'MeshNet.largestComponent', [I.labels, [256, 256, 256], false])
          : SV.MeshNet.largestComponent(I.labels, [256, 256, 256], false);
      else {
        const tj = asset('template_spm');
        if (!tj) throw new Error('gabarit de la méthode atlas absent : seul aparc+aseg peut être importé');
        pr(
          0.15,
          I.kind === 'aseg'
            ? 'cortex de Desikan à partir du gabarit (structures importées)'
            : I.kind === 'siam'
              ? 'régions de Desikan dans les gyrus de SIAM (gabarit pour départager)'
              : 'étiquettes à partir du gabarit (tissus importés)'
        );
        const args = [conf, I.tissue, tj, K.meta, { tissue: I.tissue, labelsIn: I.labelsIn || null }],
          p2 = p => pr(0.15 + 0.85 * ((p && p.fraction) || 0), p && p.message);
        const r = W
          ? await SV.Work.run(['nifti', 'coreg', 'meshnet', 'segatlas'], 'SegAtlas.segment', args, [], p2)
          : await SV.SegAtlas.segment(...args, p2);
        labels = r.labels;
        atlas = r.atlas;
        // SIAM : chaque voxel de cortex garde une région de Desikan compatible avec son gyrus SIAM
        if (I.kind === 'siam') I.info.refine = SV.Siam.refine(labels, I.cortex, I.cand);
      }
      // fichiers importés gardés sous un nom neutre (le nom d'origine peut porter l'identité) : sourcedata/segmentation/
      const taken = SV.BIDS.takenPaths(this.dossier);
      for (const p of await L.listFiles(this.dossier)) taken.add(p); // imports d'avant : pas cités par le dossier
      for (const f of fl) {
        const p = SV.BIDS.segImportFile(this.dossier, I.kind || 'import', f.name, taken);
        taken.add(p);
        await L.writeFile(this.dossier, p, f.bytes);
      }
      const info0 = { import: I.info, atlas },
        c = {
          id: 'import',
          name: 'importée (' + I.info.source + ')',
          labels: this.anatExclLabels(ctx, labels, info0),
          coverage: null,
          info: info0,
          ms: Math.round(performance.now() - t0),
        };
      c.q = await this.segJudge(c, ctx);
      ctx.list = ctx.list.filter(x => x.id !== 'import').concat([c]);
      c.reason = 'segmentation importée';
      return c;
    },
    /** contrôle de qualité (limites selon l'âge à la date du T1) : recalage des centroïdes sur le gabarit, proportions,
     *  étendue, volume étiqueté, tissu du prémodèle sans étiquette */
    async segJudge(c, ctx) {
      // région exclue : jugée sur les étiquettes d'avant le retrait (la région remplie en miroir compte comme du cerveau),
      // sinon une grosse cavité fait échouer le volume et déplace les centroïdes de toutes les méthodes ; correction à la
      // main : la région exclue est déjà vide, son volume (voxels retirés au calcul d'origine) est ajouté
      const Lm = ctx.limits,
        tpl = asset('template_anat'),
        back = this.anatExclRestore(c),
        args = [c.labels, [256, 256, 256], Array.from(ctx.conf.affine), tpl];
      let q0;
      try {
        q0 = SV.Work.available
          ? await SV.Work.run(['nifti', 'anat'], 'Anat.segQuality', args)
          : SV.Anat.segQuality(...args);
      } finally {
        if (back) back();
      }
      const q = Object.assign({}, q0),
        why = [],
        cov = c.coverage;
      if (!back && ctx.lesionFrom && q.volume != null) q.volume += ctx.lesionFrom.removed || 0;
      q.unlabeled = cov ? cov.unlabeled : 0;
      q.grayUnlabeled = cov ? cov.grayUnlabeled : 0;
      if (q.unlabeled > Lm.unlabeled) why.push(`${(100 * q.unlabeled).toFixed(1)} % du tissu sans étiquette`);
      if (q.rms != null && q.rms > Lm.rms) why.push(`recalage sur le gabarit ${q.rms.toFixed(1)} mm`);
      const badS = q.scales && q.scales.some(x => x < Lm.smin || x > Lm.smax);
      if (badS) why.push('proportions anormales (' + q.scales.map(x => x.toFixed(2)).join(' / ') + ')');
      if (q.extent != null && q.extent > Lm.extent) why.push(`étendue ${q.extent} mm (cou ou scalp ?)`);
      if (q.volume != null && (q.volume < Lm.vmin || q.volume > Lm.vmax))
        why.push(
          `volume étiqueté ${(q.volume / 1000).toFixed(0)} cm³ (attendu ${Lm.vmin / 1000}–${Lm.vmax / 1000} pour ${Lm.band})`
        );
      q.ok = !why.length;
      q.why = why;
      q.score =
        (q.rms != null ? q.rms : 6) +
        40 * q.unlabeled +
        (q.extent > Lm.extent ? (q.extent - Lm.extent) / 2 : 0) +
        (badS ? 10 : 0) +
        (q.volume < Lm.vmin || q.volume > Lm.vmax ? 5 : 0);
      // volumes SG / SB (cm³) pour la comparaison
      const names = (asset('model21_104class') || {}).labels || [],
        cls = names.map(n =>
          !n || n === 'BG'
            ? 0
            : /^ctx-|Thalamus|Caudate|Putamen|Pallidum|Hippocampus|Amygdala|Accumbens|VentralDC|Cerebellum-Cortex/.test(
                  n
                )
              ? 1
              : /White-Matter|Brain-Stem|^CC_/.test(n)
                ? 2
                : 3
        ),
        v = [0, 0, 0, 0];
      for (let o = 0; o < c.labels.length; o++) {
        const l = c.labels[o];
        if (l) v[cls[l] || 0]++;
      }
      q.gm = Math.round(v[1] / 1000);
      q.wm = Math.round(v[2] / 1000);
      q.csf = Math.round(v[3] / 1000);
      return q;
    },
    /** fin de chaîne pour la segmentation retenue : parcellation VEP, surfaces, structures profondes, dérivés, dossier */
    async finishAnatomy(ctx, cand, X) {
      // ligne v4 : `src` = T1 segmenté (celui du contexte), `ref` = référence du dossier ; l'anatomie d'un autre T1 est
      // placée dans le monde de la référence par le passage rigide entre les deux (expressAnatomy) et gardée à côté
      const d = this.dossier,
        ref = S.refImaging(d),
        src = S.byId(d.imaging, ctx.refId) || ref,
        { job, prog, T, t0, lap } = X,
        W = SV.Work.available;
      let pool = null;
      try {
        const mdl = asset('model21_104class'),
          seg = {
            labels: cand.labels,
            dims: [256, 256, 256],
            affine: Float64Array.from(ctx.conf.affine),
            labelNames: mdl.labels,
            fsCodes: mdl.fsCodes,
            hemi: mdl.hemi,
          };
        const tpl = asset('template_anat'),
          tv = { dims: this.vol.dims, off: this.vol.off, vox: this.vol.vox, data: this.vol.data };
        const meta = { names: seg.labelNames, hemi: seg.hemi },
          affine = Array.from(seg.affine);
        prog(0.62, 0.7)(0, 'recalage sur le gabarit, parcellation VEP');
        const P = await SV.Work.run(
          ['nifti', 'anat'],
          'Anat.prepare',
          [seg.labels, seg.dims, affine, meta, tpl, tv],
          [],
          prog(0.62, 0.7)
        );
        lap('parcellation');
        const Ad = Array.from(M4.mul(M4.from(P.toDisplay), M4.from(affine))),
          names = this.atlas.regions.map(r => r.name);
        // 4.0 : parcellation VEP corrigée à la main : le recalage sur le gabarit est refait, les régions sont celles de l'auteur
        if (X.vep) {
          P.vep = X.vep;
          P.centroids = SV.Anat.centroids(X.vep, seg.dims, Ad, 10);
        }
        pool = W ? SV.Work.pool(['nifti', 'volops', 'mesh', 'anat'], 3) : null;
        const call = (m, a, pr) =>
          pool
            ? pool.call(m, a, [], pr)
            : Promise.resolve().then(() => m.split('.').reduce((o, k) => o[k], SV)(...a, pr));
        const fr = [0, 0, 0],
          upd = (i, msg) => p => {
            fr[i] = (p && p.fraction) || fr[i];
            prog(0.7, 0.96)((fr[0] + fr[1] + fr[2]) / 3, msg);
          };
        const [lh, rh, sub] = await Promise.all([
          call(
            'Anat.hemisphere',
            [seg.labels, P.vep, seg.dims, Ad, meta, 'L', {}],
            upd(0, 'surface de l’hémisphère gauche')
          ),
          call(
            'Anat.hemisphere',
            [seg.labels, P.vep, seg.dims, Ad, meta, 'R', {}],
            upd(1, 'surface de l’hémisphère droit')
          ),
          call('Anat.structures', [P.vep, seg.dims, Ad, names], upd(2, 'structures profondes')),
        ]);
        if (pool) {
          pool.close();
          pool = null;
        }
        lap('surfaces');
        prog(0.96, 1)(0, 'enregistrement dans le dossier');
        const base = SV.BIDS.anatBase(d),
          A4 = M4.from(affine);
        const segVol = { dims: seg.dims, pixdim: [1, 1, 1], affine: A4, data: seg.labels, slope: 1, inter: 0 },
          vepVol = { dims: seg.dims, pixdim: [1, 1, 1], affine: A4, data: P.vep, slope: 1, inter: 0 };
        // numéro de l'anatomie pris dans une portée déclarée (compteur du dossier), sans ligne de journal : l'installation plus bas la note
        const code = S.edit(d, { kind: 'anatomy', text: 'numéro de la nouvelle anatomie', log: false }, () =>
            S.nextAnatomyCode(d)
          ),
          files = S.anatomyFiles(base, code);
        const centroids = Object.assign({}, P.centroids, SV.Anat.vertexCentroids([lh, rh]));
        const pk = {
          version: 1,
          space: 'display',
          toDisplay: P.toDisplay,
          centroids,
          sub: sub.map(s => ({ index: s.index, name: s.name, volume: Math.round(s.volume) })),
        };
        for (const [h, H] of [
          ['lh', lh],
          ['rh', rh],
        ]) {
          pk[h + '_pial'] = H.pial;
          pk[h + '_inflated'] = H.inflated;
          pk[h + '_faces'] = H.faces;
          pk[h + '_sulc'] = H.sulc;
          pk[h + '_labels'] = H.labels;
        }
        for (const s of sub) {
          pk['sub' + s.index + '_pos'] = s.vertices;
          pk['sub' + s.index + '_faces'] = s.faces;
        }
        await L.writeFile(d, files.surf, SV.Mesh.pack(pk));
        try {
          await this.writeSurfacesGifti(d, files, { L: lh, R: rh }, M4.inv(M4.from(P.toDisplay)));
        } catch (e) {
          SV.U.warn('surfaces GIfTI de l’anatomie', e); // les surfaces EpiScope restent : l'anatomie est utilisable sans elles
        }
        await L.writeFile(d, files.seg, await SV.Nifti.encodeGz(segVol));
        await L.writeFile(d, files.vep, await SV.Nifti.encodeGz(vepVol));
        await L.writeFile(
          d,
          files.segTsv,
          'index\tname\tfreesurfer_code\themisphere\n' +
            seg.labelNames
              .map((n, i) => `${i}\t${n}\t${seg.fsCodes ? seg.fsCodes[i] : ''}\t${seg.hemi[i] || ''}`)
              .join('\n') +
            '\n'
        );
        await L.writeFile(
          d,
          files.vepTsv,
          'index\tname\n' +
            this.atlas.regions
              .filter(r => r.index)
              .map(r => `${r.index}\t${r.name}`)
              .concat(['200\twhite-matter', '201\tCSF', '202\tother'])
              .join('\n') +
            '\n'
        );
        const present = new Set(Object.keys(centroids).map(Number)),
          missing = this.atlas.regions.filter(r => r.index && !present.has(r.index)).map(r => r.name);
        const LX = ctx.lesion || ctx.lesionFrom || null;
        const step = c => ({
          id: c.id,
          name: c.name,
          ok: c.q.ok,
          why: c.q.why,
          rms: c.q.rms,
          unlabeled: +(c.q.unlabeled || 0).toFixed(4),
          score: +c.q.score.toFixed(2),
          extent: c.q.extent,
          volume: c.q.volume,
          scales: c.q.scales,
          gm: c.q.gm,
          wm: c.q.wm,
          ms: c.ms,
        });
        const info = {
          status: 'done',
          date: S.now(),
          code,
          sourceImagingId: X.sourceId || src.id,
          epoch: X.epoch != null ? X.epoch : '',
          refImagingId: src.id,
          refLabel: src.label,
          files,
          method:
            SEG_TEXT(cand) +
            (LX
              ? LX.by === 'user'
                ? ` ; région exclue (${(LX.names || []).join(', ')}) vidée dans une correction à la main (déclaré par l’utilisateur)`
                : ` ; région exclue (${LX.names.join(', ')}, ${String(LX.cm3).replace('.', ',')} cm³) remplie en miroir avant la segmentation, étiquettes retirées${ctx.lesion ? '' : ' (calcul corrigé)'}`
              : '') +
            ' ; parcellation VEP par recalage affine sur le gabarit MNI 2009b et contrainte Desikan ; surfaces par marching cubes à topologie corrigée',
          model: mdl.name,
          toTemplate: Array.from(P.toTemplate),
          toDisplay: Array.from(P.toDisplay),
          fit: P.fit,
          midX: P.midX,
          brainCenter: P.brainCenter,
          landmarks: P.landmarks || null,
          qc: {
            vertices: [lh.n, rh.n],
            area: [Math.round(lh.info.area), Math.round(rh.info.area)],
            genus: [lh.info.genus, rh.info.genus],
            regions: 162 - missing.length,
            missing,
            structures: sub.length,
            labelsSearch: P.counts,
            coverage: cand.coverage || null,
          },
          segmentation: {
            method: cand.id,
            name: cand.name,
            edit: (cand.info && cand.info.edit) || undefined,
            chosenBy: cand.chosenBy || 'method',
            reason: cand.reason || '',
            ok: cand.q.ok,
            why: cand.q.why,
            age: ctx.age == null ? null : +ctx.age.toFixed(3),
            limits: ctx.limits.band,
            brainMask: (cand.info && cand.info.brainMask) || null,
            atlas: (cand.info && cand.info.atlas) || null,
            import: (cand.info && cand.info.import) || null,
            tried: ctx.list.map(step),
          },
          harmonize: (cand.info && cand.info.harmonize) || null,
          lesion: ctx.lesion
            ? {
                names: ctx.lesion.names,
                cm3: ctx.lesion.cm3,
                mirrored: ctx.lesion.mirrored,
                removed: (cand.info && cand.info.lesionRemoved) || 0,
                key: ctx.lesion.key,
                method: 'remplissage en miroir avant la segmentation, étiquettes retirées',
              }
            : ctx.lesionFrom
              ? {
                  names: ctx.lesionFrom.names,
                  cm3: ctx.lesionFrom.cm3,
                  mirrored: ctx.lesionFrom.mirrored,
                  removed: ctx.lesionFrom.removed || 0,
                  key: ctx.lesionFrom.key,
                  by: ctx.lesionFrom.by || undefined,
                  method: ctx.lesionFrom.method || 'remplissage en miroir avant la segmentation, étiquettes retirées',
                  from: ctx.lesionFrom.from || '',
                }
              : null,
          cascade: { steps: ctx.list.map(step), chosen: cand.name, reason: cand.reason || '' },
          timings: Object.assign(T, { total: Math.round(performance.now() - t0) }),
          workers: W ? Math.max(1, Math.min(8, ((navigator && navigator.hardwareConcurrency) || 4) - 1)) : 0,
        };
        await L.writeFile(
          d,
          files.json,
          JSON.stringify(Object.assign({ Name: 'EpiScope anatomy', Sources: [src.file] }, info), null, 2)
        );
        if (X.epochDate) S.setWhen(info, 'epochDate', X.epochDate);
        // placée dans le monde de la référence quand elle vient d'un autre T1 (fichiers inchangés : an.frame)
        if (src.id !== ref.id) {
          const mp = S.referenceMap(d, src, ref);
          if (!mp) throw new Error('pas de passage rigide de ce T1 vers la référence');
          S.expressAnatomy(info, mp.M, src, ref, mp.validated);
        }
        const service = X.service != null ? !!X.service : src.id === ref.id;
        this.edit(
          {
            kind: 'anatomy',
            id: info.id || '',
            text: `anatomie ${code} · ${cand.name}${service ? ' (en service)' : ' (gardée)'}`,
          },
          () => {
            S.installAnatomy(d, info, { service });
            S.log(d, 'compute', 'imaging', src.id, `anatomie du patient · ${cand.name} (${fmtS(info.timings.total)})`);
          }
        );
        await this.flushSave();
        if (!service) {
          this.ui.anatJob = null;
          this.anatShowToggle(info.id, true);
          job.done(
            `Anatomie ${code} gardée (${cand.name}, ${fmtS(info.timings.total)}) — affichée en 3D à côté de celle en service`
          );
          if (this.ui.screen === 'imaging') this.renderImaging();
          return;
        }
        if (info.frame)
          for (const v of [vepVol, segVol]) {
            v.affine = Float64Array.from(S.anatVolFrame(d, v.affine));
            delete v._w2v;
            delete v._v2w;
          }
        this.patientAnat = this.buildPatientAnat(d, {
          mesh: pk,
          vepVol,
          segVol,
          meta: { names: seg.labelNames, colors: mdl.colors || null },
        });
        if (this.fixElectrodeSides) this.fixElectrodeSides(d);
        // v2.1.0 : transformation vers MNI (non linéaire si elle prédit mieux) et régions des plots encore non figées
        if (this.mniCompute) await this.mniCompute({ quiet: true });
        if (this.stampRegions)
          this.edit({}, () => {
            for (const ex of d.explorations) this.stampRegions(ex);
          });
        // v2.0.0 : électrodes validées réécrites avec leurs régions et leurs coordonnées MNI (nouvelle transformation)
        for (const ex of d.explorations)
          if (ex.electrodes.some(e => e.real) && this.exportElectrodesBids) {
            try {
              await this.exportElectrodesBids(ex);
            } catch (e) {
              console.warn('électrodes BIDS', e);
            }
          }
        this.ui.anatJob = null;
        job.done(
          `Anatomie du patient prête (${cand.name}) en ${fmtS(info.timings.total)} — bouton « Patient » pour l’afficher`
        );
        this.updateAnatSwitch();
        const dlg = document.getElementById('segChooser');
        if (dlg) this.openSegChooser();
        if (this.ui.screen === 'imaging') this.renderImaging();
      } finally {
        if (pool) pool.close();
      }
    },

    // ================================================================ comparer et choisir la segmentation (v4.19)
    openSegChooser() {
      const ctx = this.ui.segCtx,
        d = this.dossier,
        ref = d && S.refImaging(d);
      if (!ctx || !ctx.list.length || !ref || ctx.refId !== ref.id) {
        this.toast(
          'Aucune segmentation calculée pendant cette session pour ce T1 : « Comparer et choisir » les calcule'
        );
        return;
      }
      const old = document.getElementById('segChooser'),
        keep = old && old._st;
      if (old) old.remove();
      const mdl = asset('model21_104class'),
        cols = mdl.colors || [],
        cur =
          d.anatomy && d.anatomy.status === 'done' && d.anatomy.refImagingId === ref.id && d.anatomy.segmentation
            ? d.anatomy.segmentation.method
            : null;
      const A = M4.from(ctx.conf.affine),
        Ai = M4.inv(A),
        img = (ctx.confRaw || ctx.conf).data;
      // centre du cerveau (masque ou première segmentation) et fenêtre des intensités
      const m0 = (ctx.brain && ctx.brain.mask) || ctx.list[0].labels;
      let cx = 0,
        cy = 0,
        cz = 0,
        n = 0;
      const H = new Float64Array(256);
      for (let o = 0; o < m0.length; o += 3)
        if (m0[o]) {
          cx += o % 256;
          cy += ((o / 256) | 0) % 256;
          cz += (o / 65536) | 0;
          n++;
          H[img[o]]++;
        }
      const C = M4.apply(A, cx / n, cy / n, cz / n);
      let acc = 0,
        hi = 255;
      for (let v = 0; v < 256; v++) {
        acc += H[v];
        if (acc >= 0.995 * n) {
          hi = v;
          break;
        }
      }
      const st = keep || { pos: [0, 0, 0], op: 0.45, contour: false };
      const VIEWS = [
        ['axial', 'axiale', [-1, 0, 0], [0, 1, 0], [0, 0, 1]],
        ['coronal', 'coronale', [-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        ['sagittal', 'sagittale', [0, -1, 0], [0, 0, 1], [1, 0, 0]],
      ];
      const S0 = 170,
        FOV = 190,
        step = FOV / S0;
      const draw = (cv, lab, vi) => {
        const [, , U, Vv, Nn] = VIEWS[vi],
          off = st.pos[vi],
          g = cv.getContext('2d'),
          im = g.createImageData(S0, S0),
          L2 = new Uint8Array(S0 * S0);
        for (let r = 0; r < S0; r++)
          for (let c = 0; c < S0; c++) {
            const u = (c - S0 / 2) * step,
              v = (S0 / 2 - r) * step,
              p = [
                C[0] + U[0] * u + Vv[0] * v + Nn[0] * off,
                C[1] + U[1] * u + Vv[1] * v + Nn[1] * off,
                C[2] + U[2] * u + Vv[2] * v + Nn[2] * off,
              ];
            const q = M4.apply(Ai, p[0], p[1], p[2]),
              i = Math.round(q[0]),
              j = Math.round(q[1]),
              k = Math.round(q[2]),
              o = 4 * (r * S0 + c);
            let val = 0,
              l = 0;
            if (i >= 0 && j >= 0 && k >= 0 && i < 256 && j < 256 && k < 256) {
              const t = i + 256 * (j + 256 * k);
              val = img[t];
              l = lab ? lab[t] : 0;
            }
            const gv = Math.min(255, (255 * val) / Math.max(1, hi));
            im.data[o] = im.data[o + 1] = im.data[o + 2] = gv;
            im.data[o + 3] = 255;
            L2[r * S0 + c] = l;
          }
        for (let r = 0; r < S0; r++)
          for (let c = 0; c < S0; c++) {
            const l = L2[r * S0 + c];
            if (!l || !cols[l]) continue;
            if (
              st.contour &&
              r > 0 &&
              c > 0 &&
              r < S0 - 1 &&
              c < S0 - 1 &&
              L2[r * S0 + c - 1] === l &&
              L2[r * S0 + c + 1] === l &&
              L2[(r - 1) * S0 + c] === l &&
              L2[(r + 1) * S0 + c] === l
            )
              continue;
            const o = 4 * (r * S0 + c),
              a = st.contour ? 0.9 : st.op;
            for (let ch = 0; ch < 3; ch++) im.data[o + ch] = im.data[o + ch] * (1 - a) + cols[l][ch] * a;
          }
        g.putImageData(im, 0, 0);
      };
      const pct = x => (100 * x).toFixed(1).replace('.', ',') + ' %';
      const card = c => {
        const q = c.q || {};
        return `<div class="sc-cand${q.ok ? ' ok' : ' warn'}${c.id === cur ? ' cur' : ''}" data-id="${esc(c.id)}">
          <div class="sc-h"><b>${esc(c.name)}</b>${c.id === cur ? ' <span class="sc-badge">retenue</span>' : ''}<span class="spacer"></span><span class="${q.ok ? 'sc-ok' : 'sc-ko'}" title="${esc((q.why || []).join('\n') || 'contrôle de qualité satisfaisant')}">${q.ok ? '✓ contrôle satisfaisant' : '✗ ' + esc((q.why || [])[0] || 'à vérifier')}</span></div>
          <div class="sc-views">${VIEWS.map((v, i) => `<canvas width="${S0}" height="${S0}" data-v="${i}" title="coupe ${v[1]}"></canvas>`).join('')}</div>
          <div class="muted small">étiqueté ${q.volume ? Math.round(q.volume / 1000) : '—'} cm³ (SG ${q.gm || '—'}, SB ${q.wm || '—'}) · recalage ${q.rms != null ? q.rms.toFixed(1) + ' mm' : '—'} · échelles ${q.scales ? q.scales.map(x => x.toFixed(2)).join('/') : '—'}${c.coverage ? ' · sans étiquette ' + pct(c.coverage.unlabeled) : ''} · ${fmtS(c.ms || 0)}</div>
          ${c.info && c.info.atlas && c.info.atlas.em ? `<div class="muted small">atlas : ${esc(c.info.atlas.em.contrast)} · LCR ${c.info.atlas.em.volumes.csf} / SG ${c.info.atlas.em.volumes.gm} / SB ${c.info.atlas.em.volumes.wm} cm³ · échelles du gabarit ${c.info.atlas.reg.scales.join('/')}</div>` : ''}
          <div class="btnrow"><span class="spacer"></span><button class="${c.id === cur ? '' : 'primary '}sc-use" data-use="${esc(c.id)}"${this.ui.anatJob ? ' disabled' : ''}>${c.id === cur ? 'Recalculer avec celle-ci' : 'Choisir celle-ci'}</button></div></div>`;
      };
      const panel = document.createElement('div');
      panel.className = 'modal';
      panel.id = 'segChooser';
      panel._st = st;
      const rng = (i, nm) =>
        `<label class="sc-rng">${nm} <input type="range" min="-60" max="60" step="1" value="${st.pos[i]}" data-p="${i}"><span>${st.pos[i] > 0 ? '+' : ''}${st.pos[i]} mm</span></label>`;
      panel.innerHTML = `<div class="modal-card sc-card"><div class="modal-head"><span>Segmentation du T1 : comparer et choisir</span><button class="close">✕</button></div>
        <div class="sc-tools">${rng(0, 'axiale')}${rng(1, 'coronale')}${rng(2, 'sagittale')}<label class="sc-rng">étiquettes <input type="range" min="0" max="1" step="0.05" value="${st.op}" data-op></label><label class="chip"><input type="checkbox" data-ct${st.contour ? ' checked' : ''}> contours</label><span class="spacer"></span><span class="muted small">convention radiologique · ${esc(ctx.limits.band)}${ctx.brain ? ' · masque ' + esc(ctx.brain.source) + ' ' + ctx.brain.cm3 + ' cm³' : ''}</span></div>
        <div class="sc-grid">${ctx.list.map(card).join('')}</div>
        <div class="btnrow sc-foot"><span class="muted small">Choisir une segmentation lance la parcellation VEP et les surfaces (≈ 1 min). Les autres résultats restent disponibles jusqu’à la fermeture du dossier.</span><span class="spacer"></span><button class="close">Fermer</button></div></div>`;
      document.body.appendChild(panel);
      panel.hidden = false;
      const redraw = () =>
        panel.querySelectorAll('.sc-cand').forEach(el => {
          const c = ctx.list.find(x => x.id === el.dataset.id);
          el.querySelectorAll('canvas').forEach(cv => draw(cv, c && c.labels, +cv.dataset.v));
        });
      let raf = 0;
      const later = () => {
        if (!raf)
          raf = requestAnimationFrame(() => {
            raf = 0;
            redraw();
          });
      };
      redraw();
      const close = () => panel.remove();
      panel.querySelectorAll('.close').forEach(b => (b.onclick = close));
      panel.onclick = e => {
        if (e.target === panel) close();
      };
      const onKey = e => {
        if (e.key === 'Escape' && document.body.contains(panel)) {
          e.stopPropagation();
          close();
          document.removeEventListener('keydown', onKey, true);
        }
      };
      document.addEventListener('keydown', onKey, true);
      panel.querySelectorAll('[data-p]').forEach(
        r =>
          (r.oninput = () => {
            st.pos[+r.dataset.p] = +r.value;
            r.nextElementSibling.textContent = (r.value > 0 ? '+' : '') + r.value + ' mm';
            later();
          })
      );
      panel.querySelector('[data-op]').oninput = e => {
        st.op = +e.target.value;
        later();
      };
      panel.querySelector('[data-ct]').onchange = e => {
        st.contour = e.target.checked;
        later();
      };
      panel.querySelectorAll('[data-use]').forEach(
        b =>
          (b.onclick = () => {
            panel.querySelectorAll('[data-use]').forEach(x => {
              x.disabled = true;
            });
            this.useSegCandidate(b.dataset.use);
          })
      );
    },
    /** fichiers de segmentation à importer (sélection multiple : c1/c2/c3, p1/p2/p3) */
    pickSegImport() {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.multiple = true;
      inp.accept = '.nii,.gz,.mgz,.mgh';
      inp.onchange = () => {
        const fs = Array.from(inp.files || []);
        if (fs.length) this.computeAnatomy({ mode: 'import', files: fs });
      };
      inp.click();
    },

    // ================================================================ chargement / objet « anatomie du patient »
    async loadPatientAnatomy(d) {
      this.patientAnat = null;
      this._brainMask = null;
      if (this.ui.segCtx && (!d || this.ui.segCtx.dossierId !== d.id)) this.ui.segCtx = null; // segmentations de la session : un seul dossier
      const an = d.anatomy;
      if (an && an.status === 'done' && an.files) {
        try {
          const [surf, vep, seg] = await Promise.all([
            L.readBytes(d, an.files.surf),
            L.readBytes(d, an.files.vep),
            L.readBytes(d, an.files.seg),
          ]);
          if (!surf || !vep) throw new Error('fichiers dérivés absents du dossier');
          const mesh = SV.Mesh.unpack(surf),
            vepVol = await SV.Nifti.read(vep),
            segVol = seg ? await SV.Nifti.read(seg) : null,
            mdl = asset('model21_104class');
          // lot 5e : anatomie tirée d'une référence d'avant — ses volumes sont placés dans le monde d'aujourd'hui (an.frame) ; les surfaces, en coordonnées d'affichage, ne bougent pas
          if (an.frame)
            for (const v of [vepVol, segVol])
              if (v) {
                v.affine = Float64Array.from(S.anatVolFrame(d, v.affine));
                delete v._w2v;
                delete v._v2w;
              }
          this.patientAnat = this.buildPatientAnat(d, {
            mesh,
            vepVol,
            segVol,
            meta: { names: mdl ? mdl.labels : null, colors: mdl ? mdl.colors : null },
          });
          if (this.fixElectrodeSides) this.fixElectrodeSides(d);
          if (this.fineMniLoad && an.mni && an.mni.method === 'elastix')
            await this.fineMniLoad(d).catch(e => {
              console.warn('recalage fin', e);
              this.toast('Recalage fin vers MNI illisible : coordonnées MNI rapides utilisées. ' + e.message, 6000);
            });
        } catch (e) {
          console.warn('anatomie du patient', e);
          this.toast('Anatomie du patient illisible : ' + e.message, 5000);
        }
      }
      this.updateAnatSwitch();
      // ligne v4 : l'anatomie affichée est un état d'affichage (d.ui), plus un réglage du dossier
      const want = (d.ui && d.ui.anatomy) || 'template';
      this.setAnatomy(this.patientAnat && want === 'patient' ? 'patient' : 'template', true);
    },
    anatAsset(name) {
      return asset(name);
    },
    /** objet anatomie : atlas pour la vue 3D (même interface que SV.Atlas, hérite du gabarit : régions, adjacence,
     *  connectivité), volumes d'étiquettes, transformations entre espaces */
    buildPatientAnat(d, { mesh, vepVol, segVol, meta }) {
      const an = d.anatomy,
        D = M4.from(an.toDisplay),
        Di = M4.inv(D),
        T = M4.from(an.toTemplate),
        Ti = M4.inv(T),
        dispFromTpl = M4.mul(D, Ti),
        tplFromDisp = M4.mul(T, Di);
      const tpl = this.atlas,
        atlas = Object.create(tpl);
      atlas.patient = true;
      atlas.hemis = {};
      for (const h of ['lh', 'rh'])
        atlas.hemis[h] = {
          n: mesh[h + '_pial'].length / 3,
          pial: mesh[h + '_pial'],
          inflated: mesh[h + '_inflated'],
          flat: null,
          faces: mesh[h + '_faces'],
          sulc: mesh[h + '_sulc'],
          labels: mesh[h + '_labels'],
        };
      atlas.subcortical = (mesh.sub || [])
        .filter(s => mesh['sub' + s.index + '_pos'])
        .map(s => ({
          index: s.index,
          name: s.name,
          vertices: mesh['sub' + s.index + '_pos'],
          faces: mesh['sub' + s.index + '_faces'],
        }));
      const C = mesh.centroids || {};
      atlas.regions = tpl.regions.map(r => {
        if (!r.index) return r;
        const c = C[r.index];
        return Object.assign({}, r, {
          centroid: c
            ? [c[0], c[1], c[2]]
            : r.centroid
              ? M4.apply(dispFromTpl, r.centroid[0], r.centroid[1], r.centroid[2])
              : null,
          absent: !c,
        });
      });
      const midX = an.midX || 0;
      return {
        atlas,
        vepVol,
        segVol,
        meta: meta || {},
        info: an,
        toDisplay: D,
        fromDisplay: Di,
        toTemplate: T,
        fromTemplate: Ti,
        dispFromTemplate: dispFromTpl,
        templateFromDisplay: tplFromDisp,
        labelVol: SV.Anat.labelVolume(vepVol, Di), // étiquettes VEP du patient, point en coordonnées d'affichage
        labelWorld: SV.Anat.labelVolume(vepVol), // id., point en coordonnées monde (T1)
        center: an.brainCenter,
        midX,
        sideOf: p => {
          const q = M4.apply(D, p[0], p[1], p[2]);
          return q[0] < midX ? 'L' : 'R';
        },
        lateral: p => M4.apply(D, p[0], p[1], p[2])[0] - midX, // abscisse signée (mm) par rapport à la ligne médiane du patient
      };
    },
    /** masque du cerveau dilaté (monde du T1) pour la détection des électrodes : limite les faux plots (os, câbles) */
    async anatBrainMask(r) {
      r = r == null ? 4 : r;
      const A = this.patientAnat;
      if (!A || !A.segVol) return null;
      this._brainMask = this._brainMask || {};
      if (this._brainMask[r]) return this._brainMask[r];
      const sv = A.segVol,
        m = new Uint8Array(sv.data.length);
      for (let i = 0; i < m.length; i++) if (sv.data[i]) m[i] = 1;
      const dil = !r
        ? m
        : SV.Work.available
          ? await SV.Work.run(['volops'], 'VolOps.dilate', [m, sv.dims, r, {}])
          : SV.VolOps.dilate(m, sv.dims, r, {});
      return (this._brainMask[r] = { dims: sv.dims, affine: sv.affine, data: dil });
    },

    // ================================================================ bascule gabarit ↔ patient
    /** espace de la vue 3D → gabarit (pose d'électrode prévue au clic, réglages) */
    viewToTemplate(p) {
      const A = this.patientAnat;
      return this.anatMode === 'patient' && A && p ? M4.apply(A.templateFromDisplay, p[0], p[1], p[2]) : p;
    },
    /** monde du T1 → espace de la vue 3D */
    worldToView(p) {
      const A = this.patientAnat;
      if (!A || !p) return null;
      return M4.apply(this.anatMode === 'patient' ? A.toDisplay : A.toTemplate, p[0], p[1], p[2]);
    },
    setAnatomy(mode, quiet) {
      if (mode === 'patient' && !this.patientAnat) {
        if (!quiet)
          this.toast(
            this.ui.anatJob
              ? 'Anatomie du patient en cours de calcul…'
              : this.dossier && S.refImaging(this.dossier)
                ? 'Anatomie du patient : à calculer dans l’écran Imagerie (F7)'
                : 'Anatomie du patient : importez d’abord son T1 (écran Imagerie, F7)',
            4000
          );
        mode = 'template';
      }
      const changed = this.anatMode !== mode;
      this.anatMode = mode;
      if (this.viewer && this.viewer.setAtlas)
        this.viewer.setAtlas(mode === 'patient' ? this.patientAnat.atlas : this.atlas);
      if (!quiet && this.dossier && (this.dossier.ui || {}).anatomy !== mode) {
        (this.dossier.ui = this.dossier.ui || {}).anatomy = mode;
        if (this.scheduleSave) this.scheduleSave();
      }
      this.updateAnatSwitch();
      SV.Bus.emit('space', this);
      if (changed || !quiet) {
        this.rebuildElectrodes();
        if (this.updateSlices3d) this.updateSlices3d();
      }
    },
    updateAnatSwitch() {
      const ok = !!this.patientAnat;
      document.querySelectorAll('#anatSwitch [data-anat]').forEach(b => {
        b.classList.toggle('on', b.dataset.anat === this.anatMode);
        if (b.dataset.anat === 'patient') {
          b.classList.toggle('dim', !ok);
          b.title = ok
            ? 'Anatomie du patient (surfaces et parcellation VEP calculées sur son T1)'
            : this.ui.anatJob
              ? 'Calcul de l’anatomie en cours…'
              : 'Anatomie du patient non calculée : écran Imagerie';
        }
      });
      if (this.spaceSync) this.spaceSync();
    },

    // ================================================================ carte « Anatomie du patient » (écran Imagerie)
    /** contrôle qualité de la segmentation : méthode retenue et tentatives, correction des intensités, méthode atlas, import,
     *  tissu resté sans étiquette (alerte au-delà de 6 %), âge */
    anatQcLine(an, part) {
      const h = an.harmonize,
        cv = (an.qc || {}).coverage,
        pct = x => (100 * x).toFixed(1).replace('.', ',') + ' %',
        out = [],
        G = an.segmentation;
      const K = an.cascade,
        BY = { auto: 'cascade automatique', user: 'choisie à la main', method: 'méthode choisie', import: 'importée' };
      if (K && K.steps && K.steps.length)
        out.push(
          `<div class="muted" title="${esc(K.steps.map(s0 => `${s0.name} : ${s0.ok ? 'contrôle satisfaisant' : (s0.why || []).join(', ')} (recalage ${s0.rms} mm${s0.unlabeled ? `, ${(100 * s0.unlabeled).toFixed(1)} % sans étiquette` : ''}${s0.gm ? `, SG ${s0.gm} / SB ${s0.wm} cm³` : ''})`).join('\n'))}">segmentation : ${K.steps.map(s0 => `${esc(SEG_SHORT[s0.id] || s0.name)} ${s0.ok ? '✓' : '✗'}`).join(' · ')} · retenue : <b>${esc(K.chosen)}</b>${G && G.chosenBy && G.chosenBy !== 'import' ? ` <span class="small">(${esc(BY[G.chosenBy] || G.chosenBy)})</span>` : ''}</div>`
        );
      if (h && !h.skipped && h.field)
        out.push(
          `<div class="muted" title="${esc(h.method || 'biais de champ (inhomogénéité lente des intensités) corrigé')} ; référence ramenée à ${h.target}${h.retry ? ` ; second passage sur l’image lissée (${h.smooth || 0.6} mm) : tissu sans étiquette ${pct(h.retry.unlabeled[0])} → ${pct(h.retry.unlabeled[1])}, ${h.retry.kept === 'lissée' ? 'gardé' : 'non retenu'}` : ''}">intensités corrigées : biais ${pct(h.field[0])} à +${pct(h.field[1])}${h.wmBefore != null ? `, SB ${h.wmBefore} → ${h.wmAfter}` : ''}${h.cvBefore != null ? `, hétérogénéité ${pct(h.cvBefore)} → ${pct(h.cvAfter)}` : ''}${h.smooth ? ' · image lissée' : ''}</div>`
        );
      else if (!h && !K && ((an.qc || {}).missing || []).length)
        out.push(
          '<div class="note">Anatomie calculée par une version ancienne, avant l’harmonisation des intensités : des régions manquent — « recalculer » corrige souvent une segmentation incomplète (lobes frontaux, vertex).</div>'
        );
      const At = G && G.atlas;
      if (At && At.reg)
        out.push(
          `<div class="muted" title="recalage affine 12 ddl du gabarit MNI ICBM 152 2009b sur le cerveau du patient (NMI ${At.reg.nmi}) ; tissus par EM à a priori spatiaux (α ${At.em ? At.em.alpha : '—'}), champ de Markov (β ${At.em ? At.em.beta : '—'}) ; frontières de Desikan issues du gabarit (approximatives)">atlas : échelles du gabarit ${At.reg.scales.join(' / ')}${At.em ? ` · LCR ${At.em.volumes.csf} / SG ${At.em.volumes.gm} / SB ${At.em.volumes.wm} cm³ · ${esc(At.em.contrast)}` : ' · tissus importés'}</div>`
        );
      if (G && G.import)
        out.push(
          `<div class="muted">import : ${esc(G.import.source)} · ${esc((G.import.files || []).join(', '))}${G.import.unmapped && G.import.unmapped.length ? ` · codes ignorés ${esc(G.import.unmapped.slice(0, 8).join(', '))}` : ''}${G.import.lesionCm3 ? ` · anomalie de SIAM laissée sans étiquette : ${G.import.lesionCm3} cm³` : ''}${G.import.refine ? ` · cortex : ${Math.round((100 * G.import.refine.kept) / Math.max(1, G.import.refine.kept + G.import.refine.moved + G.import.refine.filled))} % des voxels gardent la région du gabarit` : ''}</div>`
        );
      const ch = K && K.steps ? K.steps.find(s0 => s0.name === K.chosen) : null;
      if (ch && !ch.ok)
        out.push(
          `<div class="note warn">Segmentation à vérifier dans les coupes : ${esc((ch.why || []).join(', '))}${K.steps.length > 1 ? ' — aucune des méthodes essayées n’a passé le contrôle de qualité ; la meilleure est gardée' : ''}. « Autre méthode… » permet d’en essayer une autre ou de comparer.</div>`
        );
      else if (cv)
        out.push(
          cv.unlabeled > 0.06
            ? `<div class="note warn">Segmentation incomplète : ${pct(cv.unlabeled)} du tissu cérébral sans étiquette (substance grise : ${pct(cv.grayUnlabeled)}). Vérifiez les contours dans les coupes ; image de qualité limitée ?</div>`
            : `<div class="muted">tissu cérébral sans étiquette : ${pct(cv.unlabeled)}</div>`
        );
      if (G && G.age != null && G.age < 18)
        out.push(
          `<div class="muted">contrôle de qualité adapté à l’âge : ${esc(G.limits || '')} (${G.age < 2 ? Math.round(12 * G.age) + ' mois' : Math.floor(G.age) + ' ans'} à la date du T1)</div>`
        );
      // audit P26 : les lignes techniques (muted) vont dans « Détails techniques », les alertes (note) restent visibles
      const isNote = x => /^<div class="note/.test(x);
      return out.filter(x => (part === 'tech' ? !isNote(x) : part === 'notes' ? isNote(x) : true)).join('');
    },
    /** choix de la méthode (sélecteur, rappel du réglage du dossier) */
    _segMethodRow(prefix, exclude) {
      const d = this.dossier,
        cur = (d.settings && d.settings.segMethod) || 'auto',
        ids = ['auto', 'net', 'bias', 'smooth', 'atlas', 'compare'].filter(k => k !== exclude),
        sel = ids.includes(cur) ? cur : ids[0];
      return `<div class="an-meth"><label>Méthode <select id="${prefix}Meth">${ids.map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(SEG_NAME[k])}</option>`).join('')}</select></label><div class="muted small" id="${prefix}Hint">${esc(SEG_HINT[sel])}</div></div>`;
    },
    _bindSegMethod(prefix) {
      const s = $(prefix + 'Meth');
      if (!s) return;
      s.onchange = () => {
        const h = $(prefix + 'Hint');
        if (h) h.textContent = SEG_HINT[s.value] || '';
        const d = this.dossier;
        d.settings = d.settings || {};
        if (d.settings.segMethod !== s.value) {
          d.settings.segMethod = s.value;
          if (this.scheduleSave) this.scheduleSave();
        }
      };
    },
    /** note d'âge : nourrisson (myélinisation immature), enfant */
    _segAgeNote(ref) {
      const a = ageYears(this.dossier.patient, ref.date);
      if (a == null || a >= 18) return '';
      if (a < 2)
        return `<div class="note warn">Nourrisson (${Math.max(0, Math.round(12 * a))} mois à la date du T1) : myélinisation immature, contraste SB / SG faible ou inversé — le réseau, entraîné sur des adultes, échoue souvent. Méthode atlas (essayée en premier par la cascade) ou segmentation importée (Infant FreeSurfer, iBEAT…) recommandées ; vérifiez les coupes.</div>`;
      return `<div class="muted small">Enfant (${Math.floor(a)} ans à la date du T1) : contrôle de qualité adapté à l’âge (volume, proportions) ; en cas d’échec, essayez la méthode atlas ou comparez.</div>`;
    },
    /** 4.0 — anatomie recalculée depuis des étiquettes corrigées à la main (seg-edit) : aparc+aseg corrigée → tout refait
     *  (parcellation VEP comprise) ; VEP corrigée → surfaces et structures refaites sur ces régions. Grille = celle de
     *  l'anatomie en place, dans le repère de la référence actuelle. */
    async segEditRecompute(o) {
      // ligne v4 : o.anatomyId désigne l'anatomie corrigée (par défaut celle en service), o.grid la grille des étiquettes
      // (dimensions et affine), o.worldImageId l'image dans le monde de laquelle cette grille est écrite. Le résultat est une
      // anatomie de plus, à la même époque : en service si l'anatomie corrigée l'était, gardée sinon ; la corrigée est gardée
      const d = this.dossier,
        ref = d && S.refImaging(d),
        A = this.patientAnat,
        an = d && (o.anatomyId ? S.anatomyById(d, o.anatomyId) : d.anatomy);
      const grid =
        o.grid ||
        (A && A.segVol && an === d.anatomy
          ? { dims: A.segVol.dims.slice(0, 3), affine: Array.from(A.segVol.affine) }
          : null);
      if (!ref || !an || !grid || !o.labels) {
        this.toast('Anatomie absente');
        return false;
      }
      if (this.ui.anatJob) {
        this.toast('Calcul de l’anatomie déjà en cours');
        return false;
      }
      const world = S.byId(d.imaging, o.worldImageId || ref.id) || ref,
        srcIm = S.anatomySource(d, an) || world;
      const age = ageYears(d.patient, srcIm.date),
        labels = o.labels;
      const ctx = {
        refId: world.id,
        dossierId: d.id,
        conf: { dims: grid.dims.slice(0, 3), affine: Array.from(grid.affine) },
        age,
        limits: segLimits(age),
        list: [],
        lesion: null,
        // régions exclues du calcul d'où vient la correction : gardées dans la nouvelle anatomie (ses étiquettes y restent vides)
        lesionFrom: S.anatomyLesion(d, an),
      };
      const base = an.segmentation
        ? an.segmentation.method === 'edit' && an.segmentation.edit
          ? an.segmentation.edit.base
          : an.segmentation.name || an.segmentation.method
        : '';
      const cand = {
        id: 'edit',
        name: 'corrigée à la main',
        labels,
        coverage: null,
        info: { edit: { layer: o.layer, voxels: o.voxels || 0, base, from: an.code || '', regions: o.regions || [] } },
        ms: 0,
        chosenBy: 'user',
        reason: 'correction manuelle',
      };
      const job = this.jobStart('Anatomie du patient · corrections'),
        t0 = performance.now(),
        T = {};
      let t1 = t0;
      const lap = k => {
        const t = performance.now();
        T[k] = Math.round(t - t1);
        t1 = t;
      };
      this.ui.anatJob = { started: Date.now(), message: 'contrôle, parcellation VEP et surfaces', mode: 'user' };
      this.renderAnatCard && this.renderAnatCard();
      const ew = S.whenOf(an, 'epochDate');
      try {
        cand.q = await this.segJudge(cand, ctx);
        ctx.list = [cand];
        await this.finishAnatomy(ctx, cand, {
          job,
          prog: this._anatProg(job),
          T,
          t0,
          lap,
          vep: o.layer === 'vep' ? o.vep : null,
          service: an === d.anatomy,
          sourceId: srcIm.id,
          epoch: an.epoch || '',
          epochDate: ew && ew.value ? ew : null,
        });
        return true;
      } catch (e) {
        console.error(e);
        this.ui.anatJob = null;
        job.fail(e.message);
        this.renderAnatCard && this.renderAnatCard();
        return false;
      }
    },
    // ================================================================ régions exclues de la segmentation (4.0)
    /** clé des masques d'exclusion en service (identifiant + révision) : un changement refait le contexte de segmentation */
    /** imId : T1 segmenté — seuls les masques dessinés sur lui (derived.from ; d'avant : la référence) le concernent */
    anatExclKey(imId) {
      const L0 = this.exclusionVolumes
        ? this.exclusionVolumes({ on: imId || (S.refImaging(this.dossier) || {}).id })
        : [];
      return L0.map(im => im.id + ':' + (im.file || '') + ':' + (im.derived && im.derived.edited ? 1 : 0))
        .sort()
        .join('|');
    },
    /** étiquettes d'une segmentation dans la région exclue remises à 0 (la lésion n'est ni cortex ni substance blanche) */
    anatExclLabels(ctx, labels, info) {
      const L = ctx && ctx.lesion;
      if (!L || !labels) return labels;
      const at = [],
        was = [];
      for (let t = 0; t < labels.length; t++)
        if (L.mask[t] && labels[t]) {
          at.push(t);
          was.push(labels[t]);
          labels[t] = 0;
        }
      if (info) {
        info.lesionRemoved = at.length;
        // en mémoire seulement (pas dans le dossier : finishAnatomy ne recopie que des champs nommés de `info`)
        Object.defineProperty(info, '_removed', { value: { at, was }, enumerable: false, configurable: true });
      }
      return labels;
    },
    /** étiquettes retirées remises le temps du contrôle de qualité ; rend la fonction qui les retire de nouveau */
    anatExclRestore(c) {
      const R = c && c.info && c.info._removed,
        lab = c && c.labels;
      if (!R || !R.at.length || !lab) return null;
      for (let i = 0; i < R.at.length; i++) lab[R.at[i]] = R.was[i];
      return () => {
        for (let i = 0; i < R.at.length; i++) lab[R.at[i]] = 0;
      };
    },
    anatExclHtml(an) {
      const d0 = this.dossier,
        on = (an && an.status === 'done' && S.anatomySource(d0, an)) || S.refImaging(d0),
        onId = on ? on.id : null;
      const L0 = this.exclusionVolumes ? this.exclusionVolumes({ on: onId }) : [],
        L = an && an.status === 'done' ? S.anatomyLesion(d0, an) : null,
        key = this.anatExclKey(onId);
      const names = L0.map(im => esc(im.label)).join(', '),
        now = !L0.length
          ? 'aucune région exclue'
          : L0.length > 1
            ? `${L0.length} régions exclues : ${names}`
            : `une région exclue : ${names}`;
      // correction à la main d'avant le suivi des régions exclues (14 décembre) : rien ne dit si elle a vidé la région ;
      // l'utilisateur, qui la voit sur les coupes, peut le déclarer (an.lesion.by = 'user') au lieu de tout recalculer
      const ed =
          an && an.status === 'done' && an.segmentation && an.segmentation.method === 'edit' && an.segmentation.edit,
        oldEdit = !L && !!ed && !ed.from && L0.length > 0;
      const late =
        an && an.status === 'done' && ((L ? L.key : '') || '') !== key
          ? oldEdit
            ? '<span class="warn"> · correction à la main faite avant le suivi des régions exclues : si la région est déjà vide sur les coupes, <button class="mini-btn" data-ax="ack" title="noter dans l’anatomie que sa correction tient compte de la région exclue (sans recalcul)">elle en tient compte</button> ; sinon recalculez l’anatomie</span>'
            : '<span class="warn"> · différent du calcul en place : recalculez l’anatomie pour en tenir compte</span>'
          : '';
      const used =
        L && L.by === 'user'
          ? ' · vidée dans la correction à la main (déclaré)'
          : L
            ? ` · au dernier calcul : ${String(L.cm3).replace('.', ',')} cm³ remplis en miroir${L.mirrored < 0.9 ? ` (${Math.round(L.mirrored * 100)} % ; le reste, bilatéral, par le signal voisin)` : ''}`
            : '';
      return `<div class="an-excl small" title="T1 post-opératoire, grosse malformation, lésion : la région exclue est remplie en miroir de l’hémisphère opposé avant la segmentation (le recalage et les tissus ne sont plus faussés), puis ses étiquettes sont retirées. Les mêmes masques servent au recalage (masquage de la fonction de coût)."><b>Régions exclues de la segmentation</b> · ${now}${used}${late}
        <span class="btnrow"><button class="mini-btn" data-ax="draw" title="aimant : cliquez dans la cavité ou la lésion, puis sur ses bords ; pinceau et gomme pour retoucher — sans segmentation préalable">✎ dessiner une région à exclure…</button>${an && an.status === 'done' && this.segEditOpen ? '<button class="mini-btn" data-ax="fix" title="corriger la segmentation sur les coupes : repeindre, renommer une région, retirer des îlots, puis recalculer les surfaces">✎ corriger la segmentation…</button>' : ''}</span></div>`;
    },
    anatExclBind(box) {
      const b = box.querySelector('[data-ax=draw]');
      if (b)
        b.onclick = () =>
          this.volumeBrush({
            kind: 'exclude',
            magnet: true,
            label: 'région exclue',
            title: 'Région à exclure de la segmentation (aimant au signal)',
            after: () => (this.renderImaging ? this.renderImaging() : null),
          });
      const f = box.querySelector('[data-ax=fix]');
      if (f) f.onclick = () => this.segEditOpen();
      const k = box.querySelector('[data-ax=ack]');
      if (k)
        k.onclick = () => {
          const d = this.dossier,
            an = d.anatomy,
            src = (an && S.anatomySource(d, an)) || S.refImaging(d),
            onId = src ? src.id : null,
            L0 = this.exclusionVolumes ? this.exclusionVolumes({ on: onId }) : [];
          if (!an) return;
          this.edit(
            {
              kind: 'anatomy',
              id: an.id || '',
              text: `anatomie ${an.code || ''} · région exclue vidée dans la correction à la main`,
            },
            () => {
              an.lesion = {
                names: L0.map(im => im.label),
                key: this.anatExclKey(onId),
                by: 'user',
                at: S.now(),
                method: 'région exclue vidée dans une correction à la main (déclaré par l’utilisateur)',
              };
            }
          );
          if (this.renderImaging) this.renderImaging();
        };
    },
    renderAnatomyCard(box) {
      const d = this.dossier,
        ref = S.refImaging(d),
        an = d.anatomy,
        job = this.ui.anatJob,
        A = this.patientAnat;
      if (!this.anatAvailable()) {
        box.innerHTML = '<div class="hint">Module d’anatomie absent de cette version.</div>';
        return;
      }
      if (!ref) {
        box.innerHTML =
          '<div class="hint">Ajoutez le T1 3D pré-opératoire : l’anatomie du patient (surfaces, parcellation VEP) en est tirée.</div>';
        return;
      }
      if (job) {
        box.innerHTML = `<div class="note"><b>Calcul en cours</b>${job.mode && job.mode !== 'auto' ? ` · ${esc(SEG_NAME[job.mode] || '')}` : ''} · <span id="anJobMsg">${esc(job.message || '')}</span></div><div class="hint">Segmentation sur le poste (aucune donnée ne sort), puis surfaces. Comptez quelques minutes par méthode ; l’application reste utilisable.</div>`;
        return;
      }
      const ctx = this.ui.segCtx,
        nC = ctx && ctx.refId === ref.id && ctx.dossierId === d.id ? ctx.list.length : 0;
      const cmpB = nC
        ? `<button id="anCmp" class="mini-btn" title="segmentations calculées pendant cette session pour ce T1 : coupes côte à côte, contrôle de qualité, choix">Résultats calculés (${nC})</button>`
        : '';
      const impB = `<button id="anImp" class="mini-btn" title="segmentation faite ailleurs, dans l’espace de ce T1 : aparc+aseg ou aseg (FreeSurfer, FastSurfer ; .mgz, .nii), p0 (CAT12), « tissues » (Brainstorm), c1 + c2 + c3 (SPM), carte All_lab_AssN ou All_lab_Allen de SIAM (robuste aux lésions)">Importer une segmentation…</button>`;
      const bindCommon = () => {
        const i = $('anImp');
        if (i) i.onclick = () => this.pickSegImport();
        const c = $('anCmp');
        if (c) c.onclick = () => this.openSegChooser();
      };
      const stale = an && an.status === 'done' && an.refImagingId !== ref.id;
      // retour du 15 déc. — une nouvelle segmentation en trois choix : (1) le T1 à segmenter, (2) les régions lésionnelles à
      // prendre en compte (masques d'exclusion de ce T1, cochables), (3) la méthode ; le calcul donne une nouvelle anatomie
      // (segmentation + surfaces) gardée dans « Anatomies du dossier », d'où l'on passe de l'une à l'autre et où chacune se
      // corrige. Le passage en MNI a son propre onglet.
      const done = !!(an && an.status === 'done');
      const srcs = d.imaging.filter(
          im =>
            !im.derived && im.file && ['T1', 'T1c'].includes(im.modality) && (im === ref || S.referenceMap(d, im, ref))
        ),
        srcSel = S.byId(d.imaging, this.ui.anSrc) && srcs.some(x => x.id === this.ui.anSrc) ? this.ui.anSrc : ref.id,
        srcIm = S.byId(d.imaging, srcSel) || ref;
      const exAll = S.volumes(d, 'exclude').filter(im => (im.derived.from || ref.id) === srcIm.id);
      const step = (n, t, body) =>
        `<div class="an-step"><div class="an-step-h"><span class="an-n">${n}</span><b>${t}</b></div>${body}</div>`;
      const newSeg = (prefix, goId, goLabel) =>
        step(
          1,
          'T1 à segmenter',
          `<select id="anSrc" title="T1 du dossier (la référence, ou un autre T1 recalé sur elle : autre époque)">${srcs.map(im => `<option value="${im.id}"${im.id === srcIm.id ? ' selected' : ''}>${esc(SV.Store.modalityText(im))}${im.date ? ' du ' + esc(new Date(im.date + 'T12:00:00').toLocaleDateString(SV.LOC)) : ''}${im.ref ? ' (référence)' : ''}</option>`).join('')}</select>${this._segAgeNote(srcIm)}`
        ) +
        step(
          2,
          'Régions lésionnelles à prendre en compte',
          `<div class="an-exl">${exAll.length ? exAll.map(im => `<label class="chip" title="cochée : remplie en miroir avant la segmentation, puis ses étiquettes retirées ; sert aussi de masque aux recalages"><input type="checkbox" data-uex="${im.id}"${im.derived.useExclude !== false ? ' checked' : ''}> ${esc(im.label)}${im.derived.ml != null ? ' · ' + String(im.derived.ml).replace('.', ',') + ' ml' : ''}</label>`).join('') : '<span class="muted small">aucune (cavité, grosse lésion : dessinez-la)</span>'}</div>${this.anatExclHtml(an)}`
        ) +
        step(3, 'Méthode', this._segMethodRow(prefix)) +
        `<div class="btnrow"><button id="${goId}" class="primary">${goLabel}</button>${impB}${cmpB}${done ? '<span class="spacer"></span><button id="anRedo" class="mini-btn" title="refaire la segmentation retenue (même méthode, même T1)">recalculer celle en service</button>' : ''}</div>`;
      const bindNew = prefix => {
        this._bindSegMethod(prefix);
        bindCommon();
        this.anatExclBind(box);
        const sr = $('anSrc');
        if (sr)
          sr.onchange = () => {
            this.ui.anSrc = sr.value;
            this.renderAnatCard();
          };
        box.querySelectorAll('[data-uex]').forEach(
          cb =>
            (cb.onchange = () => {
              const im = S.byId(d.imaging, cb.dataset.uex);
              if (!im) return;
              this.edit(
                {
                  kind: 'imaging',
                  id: im.id,
                  text: cb.checked ? 'région exclue prise en compte' : 'région exclue écartée',
                },
                () => {
                  if (cb.checked) delete im.derived.useExclude;
                  else im.derived.useExclude = false;
                }
              );
              this.renderAnatCard();
            })
        );
      };
      const go = (m, ask) => async () => {
        if (
          m === 'compare' ||
          !ask ||
          (await SV.Dialog.ask(
            `Calculer une nouvelle anatomie (${SEG_NAME[m]}) sur ${SV.Store.modalityText(srcIm)}${srcIm.date ? ' du ' + new Date(srcIm.date + 'T12:00:00').toLocaleDateString(SV.LOC) : ''} ? Quelques minutes ; la nouvelle passe en service à la fin, l’actuelle reste gardée dans « Anatomies du dossier ».`
          ))
        )
          this.computeAnatomy({ mode: m, imagingId: srcIm.id !== ref.id ? srcIm.id : undefined });
      };
      if (!done) {
        box.innerHTML =
          (S.anatomyList(d).length ? this.anatLibHtml() : '') +
          `<div class="hint">Segmentation d’un T1 (104 structures : cortex de Desikan, noyaux, substance blanche, ventricules), parcellation VEP du patient, surfaces corticales et structures profondes : une anatomie, calculée sur ce poste et rangée dans le dossier.</div><div class="an-new">${newSeg('an', 'anGo', 'Calculer l’anatomie')}</div>`;
        bindNew('an');
        if (this.anatLibBind) this.anatLibBind(box);
        $('anGo').onclick = () => go($('anMeth').value, false)();
        this.renderMniCard();
        return;
      }
      const q = an.qc || {},
        fit = an.fit || {},
        curM = an.segmentation ? an.segmentation.method : null;
      // audit P26 : une ligne d'état (anatomie en service, son T1, verdict), les alertes à suivre, un bouton principal ;
      // le reste (compte des régions, méthodes essayées, intensités, recalage, temps de calcul) dans « Détails techniques »
      const frameIm = an.frame ? S.byId(d.imaging, an.frame.imageId) : null,
        notes = [
          q.missing && q.missing.length
            ? `<div class="note warn">Régions non retrouvées : ${esc(q.missing.slice(0, 6).join(', '))}${q.missing.length > 6 ? '…' : ''} (lésion, résection, ou segmentation à vérifier dans les coupes)</div>`
            : '',
          stale
            ? '<div class="note warn">Calculée sur un autre T1 que la référence actuelle : à recalculer.</div>'
            : '',
          !stale && an.frame && !an.frame.validated
            ? `<div class="note warn" title="Les surfaces, les régions et le passage en MNI sont ceux de l’image d’origine, placés dans le repère de la référence actuelle par le recalage rigide entre les deux images. Recalculer l’anatomie sur la référence actuelle la remplace.">Anatomie tirée de « ${esc(frameIm ? frameIm.label || frameIm.modality : 'une image retirée')} », portée dans la référence actuelle par un recalage rigide <b>non validé : à vérifier</b>.</div>`
            : '',
          !A
            ? '<div class="note warn">Fichiers dérivés absents ou illisibles (archive incomplète ?) : recalculez.</div>'
            : '',
          this.anatQcLine(an, 'notes'),
        ].join(''),
        warn = /class="note warn/.test(notes),
        verdict = warn
          ? '<span class="an-vd warn">à vérifier</span>'
          : '<span class="an-vd ok" title="contrôle de qualité de la segmentation satisfaisant">contrôle satisfaisant</span>',
        tech = [
          `<div class="muted">${q.regions || '—'}/162 régions VEP · ${q.structures || 0} structures profondes · ${esc(an.code || '')}</div>`,
          !stale && an.frame && an.frame.validated
            ? `<div class="muted">tirée de « ${esc(frameIm ? frameIm.label || frameIm.modality : 'une image retirée')} », portée dans la référence actuelle par un recalage rigide validé</div>`
            : '',
          this.anatQcLine(an, 'tech'),
          `<div class="muted">${(q.vertices || []).map(n => (n / 1000).toFixed(0) + ' k').join(' + ')} sommets · recalage gabarit ${fit.rms ? fit.rms.toFixed(1) + ' mm (' + fit.n + ' structures)' : '—'}${an.timings ? ' · ' + fmtS(an.timings.total) : ''} · calculée le ${esc(new Date(an.date).toLocaleDateString(SV.LOC))}</div>`,
        ].join(''),
        many = S.anatomyList(d).length > 1;
      box.innerHTML =
        (many || this.anatSources().length > 1 ? this.anatLibHtml({ rows: many }) : '') +
        `<div class="an-sum"><div class="an-svc">Anatomie en service : <b>${esc(this.anatStatusName(an))}</b> — ${verdict}</div>
          ${notes}
          <details class="an-det"><summary class="muted small">Détails techniques</summary><div class="small">${tech}</div></details></div>
        <div class="btnrow"><button id="anShow" class="primary"${A ? '' : ' disabled'} title="anatomie en service en 3D, à côté des coupes (régions VEP en couleur) ; la parcellation dans les coupes se choisit dans « Multimodalité ▾ »">Voir en 3D</button>${this.segEditOpen ? `<button id="anFix" class="mini-btn"${A ? '' : ' disabled'} title="corriger la segmentation en service sur les coupes ; enregistrée comme nouvelle anatomie (l’actuelle reste gardée)">✎ corriger…</button>` : ''}<span class="spacer"></span><button id="anOther" class="mini-btn${this.ui.anOther ? ' on' : ''}" title="T1 à segmenter, régions lésionnelles, méthode : une nouvelle anatomie, gardée à côté">Nouvelle segmentation…</button></div>
        <div id="anOtherBox" class="an-other an-new"${this.ui.anOther ? '' : ' hidden'}>${newSeg('anO', 'anOGo', 'Calculer une nouvelle anatomie')}</div>`;
      $('anOther').onclick = () => {
        this.ui.anOther = !this.ui.anOther;
        $('anOtherBox').hidden = !this.ui.anOther;
        $('anOther').classList.toggle('on', !!this.ui.anOther);
      };
      bindNew('anO');
      if (this.anatLibBind) this.anatLibBind(box);
      $('anOGo').onclick = () => go($('anOMeth').value, true)();
      $('anRedo').onclick = async () => {
        if (await SV.Dialog.ask('Recalculer l’anatomie du patient ? (quelques minutes)'))
          this.computeAnatomy({ mode: curM && curM !== 'import' && curM !== 'edit' ? curM : 'auto', force: true });
      };
      const fx = $('anFix');
      if (fx) fx.onclick = () => this.segEditOpen();
      this.renderMniCard();
      if (A) {
        // retours du 15 déc. (soir) : « Voir en 3D » ouvre la 3D à côté des coupes de l'écran (plus de saut vers une synthèse) ;
        // « Coupes VEP » / « aparc+aseg » retirés (Multimodalité ▾ › parcellation) ; GIfTI écrits avec l'anatomie
        $('anShow').onclick = () => {
          if (this.ui.screen === 'imaging' && this.loc3dToggle) this.loc3dToggle(true);
        };
      }
    },
    /** audit P26 : nom court de l'anatomie en service (« T1 pré-op du 14/09/2026 ») — l'époque nommée par l'utilisateur
     *  si elle existe, sinon le type de l'image, son temps et sa date en clair (pas le libellé d'import, daté en ISO) */
    anatStatusName(an) {
      const d = this.dossier,
        ep = S.anatomyEpoch(d, an),
        im = S.anatomySource(d, an);
      if (an.epoch || !im) return ep.text;
      const tp =
        { preop: 'pré-op', postimp: 'post-implantation', postop: 'post-op', followup: 'de suivi' }[im.timepoint] || '';
      return [S.modalityText(im), tp, ep.date ? 'du ' + S.whenText(String(ep.date).slice(0, 10)) : '']
        .filter(Boolean)
        .join(' ');
    },
    /** retour du 15 déc. : onglet « MNI » de l'écran Imagerie — passage de l'anatomie en service vers le gabarit MNI 2009b
     *  (affine, non linéaire, recalage fin, gabarits de l'âge), séparé de la segmentation */
    renderMniCard() {
      const b = $('imMni'),
        d = this.dossier;
      if (!b || !d) return;
      const an = d.anatomy;
      if (!an || an.status !== 'done' || !this.mniLine) {
        b.innerHTML =
          '<div class="hint">Le passage vers le gabarit MNI part de l’anatomie en service : calculez-la d’abord (onglet Anatomie).</div>';
        return;
      }
      b.innerHTML = `<div class="muted small">Anatomie en service : <b>${esc(an.code || '')}</b> · ${esc(S.anatomyEpoch(d, an).text)}</div>${this.mniLine(an)}`;
      if (this.mniBind) this.mniBind(b);
    },
    /** surfaces piales en GIfTI, ramenées dans le monde du T1 (+ étiquettes VEP par sommet), rangées dans derivatives/anat
     *  avec l'anatomie (retours du 15 déc. au soir : plus de bouton d'export, les fichiers sont là pour Brainstorm, 3D Slicer…).
     *  files : chemins de S.anatomyFiles (giiL, giiR, giiLabL, giiLabR) ; hemis : { L, R } en espace d'affichage ; Di : affichage → monde */
    async writeSurfacesGifti(d, files, hemis, Di) {
      if (!SV.Mesh.toGifti || !files || !files.giiL) return 0;
      let n = 0;
      for (const h of ['L', 'R']) {
        const H = hemis[h];
        if (!H || !H.pial) continue;
        const P = new Float32Array(H.pial.length);
        for (let i = 0; i < P.length; i += 3) {
          const q = M4.apply(Di, H.pial[i], H.pial[i + 1], H.pial[i + 2]);
          P[i] = q[0];
          P[i + 1] = q[1];
          P[i + 2] = q[2];
        }
        await L.writeFile(d, files['gii' + h], await SV.Mesh.toGifti({ pos: P, faces: H.faces }, { kind: 'surface' }));
        n++;
        if (H.labels && this.atlas && this.atlas.regions)
          await L.writeFile(
            d,
            files['giiLab' + h],
            await SV.Mesh.toGifti(
              { pos: P, faces: H.faces },
              {
                kind: 'label',
                labels: Int32Array.from(H.labels),
                labelTable: this.atlas.regions.map(r => ({ key: r.index, name: r.name, color: r.color })),
              }
            )
          );
      }
      return n;
    },

    // ================================================================ coupes de l'IRM dans la vue 3D (fusion modèle ↔ imagerie)
    slices3dShown() {
      return !!(this.viewer && this.viewer.cells && this.viewer.cells.some(c => c.cfg.slices3d || c.cfg.clip));
    },
    /** curseur des coupes 3D (espace de la vue) ; sync : recopié dans les coupes de l'écran Imagerie (monde) */
    setSlices3dCursor(pView, sync) {
      if (!this.viewer || !this.viewer.setSliceCursor) return;
      this._sl3Cursor = pView.slice();
      this.viewer.setSliceCursor(pView);
      if (sync && this.slices) {
        const w = this.viewToSlv(pView);
        if (w) this.slices.setCursor(w, true);
      }
    },
    /** source des coupes 3D — anatomie du patient : son T1 de référence (+ superpositions et étiquettes de la visionneuse en
     *  coupes) dans l'espace d'affichage ; gabarit (v5.1) : T1 MNI ICBM152 et parcellation VEP du gabarit, sans T1 ni
     *  anatomie du patient */
    async updateSlices3d(explicit) {
      const V = this.viewer;
      if (!V || !V.setSliceSource) return;
      const d = this.dossier,
        ref = d && S.refImaging(d),
        A = this.patientAnat;
      if (!this.slices3dShown()) {
        V.setSliceSource(null);
        return;
      }
      this._winCache = this._winCache || new Map();
      const win = vol => {
        let w = this._winCache.get(vol);
        if (!w) {
          const q = SV.Vol.quantiles(vol, [0.02, 0.995]);
          w = [q[0], q[1]];
          this._winCache.set(vol, w);
        }
        return w;
      };
      const sv = this.slvState && d ? this.slvState() : this.ui.slv || {};
      if (this.anatMode !== 'patient' || !A) {
        try {
          const T = await this.tplVolumes(),
            I = M4.identity(),
            src = { base: { id: 'base', vol: T.t1, T: I, win: win(T.t1) }, overlays: [], fov: 230 };
          const lab =
            sv.labels && sv.labels !== 'none' && sv.labels !== 'seg' ? this.sliceLabelLayer(sv.labels, 'tpl') : null;
          if (lab && lab.lut)
            src.labels = {
              vol: lab.vol,
              T: I,
              color: l => lab.lut.get(l) || null,
              opacity: sv.labOpacity == null ? 0.45 : sv.labOpacity,
            };
          V.setSliceSource(src);
          const cur = this.slices && this.slices.cursor ? this.slvToView(this.slices.cursor) : null;
          if (!this._sl3Cursor || explicit) this.setSlices3dCursor(cur || [0, -18, 12]);
          else V.setSliceCursor(this._sl3Cursor);
        } catch (e) {
          console.warn('coupes 3D', e);
          V.setSliceSource(null);
          if (explicit) this.toast('Coupes IRM : ' + e.message, 4000);
        }
        return;
      }
      if (!ref) {
        V.setSliceSource(null);
        return;
      }
      try {
        const toView = A.toDisplay,
          base = await this.imagingVolume(ref);
        // mêmes calques que la visionneuse en coupes : image de base, superpositions visibles (dans l'ordre), fenêtres réglées
        const reg = im => im === ref || !!(im.coreg && im.coreg.T),
          Tof = im => (im === ref ? toView : M4.mul(toView, M4.from(im.coreg.T)));
        const bIm = (sv.base && S.byId(d.imaging, sv.base)) || ref,
          baseIm = reg(bIm) ? bIm : ref,
          bvol = baseIm === ref ? base : await this.imagingVolume(baseIm);
        const src = {
          base: { id: 'base', vol: bvol, T: Tof(baseIm), win: (baseIm === bIm && sv.baseWin) || win(bvol) },
          overlays: [],
          fov: 230,
        };
        for (const o of sv.overlays || []) {
          const im = S.byId(d.imaging, o.id);
          if (!im || o.on === false || im === baseIm || !reg(im)) continue;
          const vol = await this.imagingVolume(im),
            ct = im.modality === 'CT';
          const D0 = im.derived || {};
          src.overlays.push({
            id: o.id,
            vol,
            T: Tof(im),
            kind: o.kind || (this.imagingKind ? this.imagingKind(im) : ct ? 'hot' : 'cool'),
            win: o.win || (ct ? [500, 3000] : D0.win ? D0.win.slice() : win(vol)),
            threshold: ct ? (o.threshold == null ? 500 : o.threshold) : D0.thr != null ? D0.thr : null,
            opacity: o.opacity == null ? (D0.cmap ? 0.8 : 0.5) : o.opacity,
          });
        }
        const lab = sv.labels && sv.labels !== 'none' ? this.sliceLabelLayer(sv.labels, 'pat') : null;
        if (lab && lab.lut)
          src.labels = {
            vol: lab.vol,
            T: toView,
            color: l => lab.lut.get(l) || null,
            opacity: sv.labOpacity == null ? 0.45 : sv.labOpacity,
          };
        V.setSliceSource(src);
        const cur = this.slices && this.slices.cursor ? this.slvToView(this.slices.cursor) : null;
        if (!this._sl3Cursor || explicit) this.setSlices3dCursor(cur || M4.apply(toView, ...(A.center || [0, 0, 0])));
        else V.setSliceCursor(this._sl3Cursor);
        if (explicit && V.activeCfg && V.activeCfg.inflate > 0.05)
          this.toast('Coupes IRM : à lire sur la surface piale (gonflement à 0)', 3500);
      } catch (e) {
        console.warn('coupes 3D', e);
        this.toast('Coupes IRM : ' + e.message, 4000);
      }
    },

    // ================================================================ couches d'étiquettes des coupes
    _vepLut(alpha) {
      const lut = new Map();
      for (const r of this.atlas.regions)
        if (r.index && r.color) lut.set(r.index, [r.color[0], r.color[1], r.color[2], alpha == null ? 1 : alpha]);
      return lut;
    },
    /** space : 'tpl' (gabarit MNI : parcellation VEP du gabarit) ou 'pat' ; par défaut celui des coupes */
    sliceLabelLayer(kind, space) {
      const A = this.patientAnat,
        vv = this.vepVolFor(space),
        label = v =>
          v >= 1 && v <= 162 ? this.atlas.label(v) : v === 200 ? 'substance blanche' : v === 201 ? 'LCR' : 'autre';
      if (kind === 'vep' && vv)
        return { id: 'lab', name: 'VEP', vol: vv, kind: 'labels', lut: this._vepLut(), names: label };
      if (kind === 'seg' && A && A.segVol && (space || this.slvSpace()) !== 'tpl') {
        const cols = A.meta.colors,
          names = A.meta.names || [],
          lut = new Map();
        if (cols)
          cols.forEach((c, i) => {
            if (i) lut.set(i, [c[0], c[1], c[2], 1]);
          });
        return {
          id: 'lab',
          name: 'aparc+aseg',
          vol: A.segVol,
          kind: 'labels',
          lut: cols ? lut : null,
          names: v => names[v] || v,
        };
      }
      if (kind === 'act' && vv && this.result) {
        const act = this.activationAt(this.ui.t || 0, 'global'),
          lut = new Map();
        for (let i = 1; i < act.length; i++)
          if (act[i] >= 0.08) {
            const c = SV.colorRamp ? SV.colorRamp(act[i]) : [255, Math.round(220 * (1 - act[i])), 40];
            lut.set(i, [c[0], c[1], c[2], Math.min(1, 0.35 + act[i])]);
          }
        return {
          id: 'lab',
          name: 'activation',
          vol: vv,
          kind: 'labels',
          lut,
          names: v => label(v) + (act[v] != null && v <= 162 ? ' · ' + act[v].toFixed(2) : ''),
        };
      }
      // v5.2 : intervention (proposée ou réalisée) — mêmes couleurs que ses vues 3D : résection, partielle, ZE comprise, ZE hors résection
      // v3.2.0 : hors de l'écran d'une intervention, celle de la dernière intervention du dossier (calque « régions cibles »)
      if (
        kind === 'surg' &&
        vv &&
        this.surgeryPaint &&
        (this._slvSurg || (this.dossier && S.lastSurgery(this.dossier)))
      ) {
        const P0 = !this._slvSurg && S.lastSurgery(this.dossier),
          G = this._slvSurg || { regions: P0.regions || [], extent: P0.extent || {}, hyps: [] },
          lut = new Map();
        for (const [r, c] of this.surgeryPaint(G.regions || [], G.extent || {}, G.hyps || []))
          lut.set(r, [c[0], c[1], c[2], 1]);
        return lut.size ? { id: 'lab', name: 'intervention', vol: vv, kind: 'labels', lut, names: label } : null;
      }
      // v3.2.0 : régions des plots marqués de la crise ouverte (début, précoce, tardive)
      if (kind === 'onset' && vv && this.szOnsetRegions) {
        const R = this.szOnsetRegions(),
          C = SV.SzLayers.ROLE_COL,
          F = SV.SzLayers.ROLE_FR,
          lut = new Map();
        for (const [r, role] of R) {
          const c = C[role];
          lut.set(r, [
            parseInt(c.slice(1, 3), 16),
            parseInt(c.slice(3, 5), 16),
            parseInt(c.slice(5, 7), 16),
            role === 'onset' ? 1 : 0.8,
          ]);
        }
        return {
          id: 'lab',
          name: 'plots de la crise',
          vol: vv,
          kind: 'labels',
          lut,
          names: v => label(v) + (R.has(v) ? ' · ' + F[R.get(v)] : ''),
        };
      }
      if (kind === 'lesion' && vv) {
        const regs = new Set(S.lesionRegions ? S.lesionRegions(this.dossier) : []),
          lut = new Map();
        for (const r of regs) lut.set(r, [255, 70, 200, 1]);
        return regs.size ? { id: 'lab', name: 'lésion', vol: vv, kind: 'labels', lut, names: label } : null;
      }
      return null;
    },
  };
  Object.assign(SV.app, M);
  SV.AnatUI = { asset };
})((window.SV = window.SV || {}));
