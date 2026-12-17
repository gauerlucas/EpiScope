/* EpiScope — fields_ui.js (v2.1.0) : données de recherche saisies dans le dossier, sans alourdir les écrans existants.
 *
 *   histologyField(p, onChange, meta)   procédure : diagnostics histologiques en vocabulaire fermé (pastilles) + texte libre
 *   devChipsHtml / bindDevChips   Développement : comorbidités développementales à trois états (non renseigné → oui → non)
 *   renderPathway(el)             Synthèse : statut final du parcours, motif si récusé, suggestion tirée du dossier
 *   stampRegions(ex, o)           région VEP de chaque plot figée (validation des électrodes, anatomie calculée ensuite)
 *   mniLine / mniBind / mniCompute transformation vers MNI 2009b (affine ou non linéaire), gabarits adaptés à l'âge (NIHPD intégrés)
 * Les champs vivent dans store.js (création, normalisation, requêtes) ; ce module ne fait que les montrer.            */
(function (SV) {
  'use strict';
  const S = SV.Store,
    V = S.V,
    L = SV.Library,
    esc = SV.U.esc;
  const opts = (map, v) =>
    Object.entries(map)
      .map(([k, l]) => `<option value="${esc(k)}"${String(v) === k ? ' selected' : ''}>${esc(l)}</option>`)
      .join('');
  const fmtD = iso =>
    iso ? new Date(String(iso).length <= 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(SV.LOC) : '';
  const TISSUE = { 200: 'white-matter', 201: 'CSF', 202: 'other', 0: 'n/a' };

  const M = {
    // ============================================================ histologie (procédure)
    histologyField(p, onChange, meta) {
      const change = fn => {
        this.edit(meta || { kind: 'procedure', id: p.id, text: 'histologie' }, fn);
        if (onChange) onChange();
      };
      const el = document.createElement('div');
      el.className = 'histo span2';
      const draw = () => {
        const codes = p.histologyCodes || (p.histologyCodes = []);
        el.innerHTML = `<div class="histo-h"><b>Histologie</b> <span class="muted small">classification fermée (ILAE 2022 pour les FCD, ILAE 2013 pour la sclérose hippocampique, OMS 2021 pour les tumeurs) ; plusieurs diagnostics possibles</span></div>
          <div class="histo-row">${codes.map(k => `<span class="chip on histo-c" data-k="${esc(k)}" title="${esc(V.histology.find(g => g[0] === S.histologyGroup(k))[1])}">${esc(S.histologyLabel(k))} <button class="x" title="retirer">×</button></span>`).join('')}
            <select class="histo-add"><option value="">${codes.length ? '＋ autre diagnostic…' : '＋ diagnostic histologique…'}</option>${V.histology
              .map(
                ([g, t, list]) =>
                  `<optgroup label="${esc(t)}">${list
                    .filter(([k]) => !codes.includes(k))
                    .map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`)
                    .join('')}</optgroup>`
              )
              .join('')}</select></div>
          <input class="histo-t" value="${esc(p.histology || '')}" placeholder="précisions en texte libre (ex. gène, immunohistochimie, marges)">`;
        el.querySelectorAll('.histo-c .x').forEach(
          b =>
            (b.onclick = e => {
              e.preventDefault();
              const k = b.closest('.histo-c').dataset.k;
              change(() => {
                p.histologyCodes = codes.filter(x => x !== k);
              });
              draw();
            })
        );
        el.querySelector('.histo-add').onchange = e => {
          const k = e.target.value;
          if (!k) return;
          change(() => {
            p.histologyCodes = codes.concat(k);
          });
          draw();
        };
        el.querySelector('.histo-t').oninput = e =>
          change(() => {
            p.histology = e.target.value;
          });
      };
      draw();
      return el;
    },

    // ============================================================ comorbidités développementales
    devChipsHtml(P) {
      const D = (P && P.dev) || S.newDev(),
        st = v => (v === 'no' ? 'no' : v ? 'yes' : '');
      return `<div class="devc"><span class="devc-h" title="trois états : non renseigné (?) → oui → non ; pour une requête, « non renseigné » n’est pas « non »">Comorbidités développementales</span>${V.devComorb
        .map(([k, t, s]) => {
          const v = D[k] || '',
            c = st(v);
          return `<span class="devc-i"><button class="chip devc-b ${c === 'yes' ? 'on' : c === 'no' ? 'neg' : ''}" data-dk="${k}" title="${esc(t)} : ${esc(c === 'yes' ? 'oui' : c === 'no' ? 'non' : 'non renseigné')}">${c === 'no' ? '<s>' + esc(s) + '</s>' : esc(s)}${c ? '' : ' ?'}</button>${k === 'id' && c === 'yes' ? `<select class="devc-sev" title="sévérité (DSM-5)">${opts(V.idSeverity, v)}</select>` : ''}</span>`;
        })
        .join('')}</div>`;
    },
    bindDevChips(box, P, after) {
      const D = (P.dev = Object.assign(S.newDev(), P.dev));
      box.querySelectorAll('.devc-b').forEach(
        b =>
          (b.onclick = e => {
            e.preventDefault();
            const k = b.dataset.dk,
              v = D[k];
            this.edit({ kind: 'patient', text: 'comorbidités développementales' }, () => {
              D[k] = !v ? 'yes' : v === 'no' ? '' : 'no';
            });
            after();
          })
      );
      const sv = box.querySelector('.devc-sev');
      if (sv)
        sv.onchange = () => {
          this.edit({ kind: 'patient', text: 'déficience intellectuelle' }, () => {
            D.id = sv.value;
          });
          after();
        };
    },

    // ============================================================ statut final du parcours
    renderPathway(el) {
      if (!el) return;
      const d = this.dossier,
        W = (d.pathway = Object.assign(S.newPathway(), d.pathway)),
        sug = S.pathwaySuggest(d);
      const diff = sug.status && sug.status !== W.status;
      el.innerHTML = `<div class="pw"><span class="pw-h" title="statut explicite, lu par les requêtes de recherche ; le dossier propose une suggestion, jamais appliquée seule">Statut du parcours</span>
        <select class="pw-s">${opts(V.pathwayStatus, W.status)}</select>
        ${W.status === 'declined' ? `<select class="pw-r" title="motif de récusation"><option value="">motif…</option>${opts(V.declineReason, W.reason)}</select>` : ''}
        ${W.status ? `<input type="date" class="pw-d" value="${esc(W.date)}" title="date du statut">` : ''}
        ${W.status === 'declined' || W.status === 'lost' ? `<input class="pw-t" value="${esc(W.text)}" placeholder="précision">` : ''}
        ${diff ? `<span class="pw-sug muted small">le dossier suggère : <b>${esc(V.pathwayStatus[sug.status])}</b> (${esc(sug.why)}) <button class="mini-btn pw-apply">appliquer</button></span>` : ''}</div>`;
      const set = o => {
        this.edit({ kind: 'dossier', id: d.id, text: 'statut du parcours' }, () => S.setPathway(d, o));
        this.renderPathway(el);
      };
      el.querySelector('.pw-s').onchange = e => set({ status: e.target.value, date: W.date || S.today() });
      const r = el.querySelector('.pw-r');
      if (r) r.onchange = e => set({ reason: e.target.value });
      const dt = el.querySelector('.pw-d');
      if (dt) dt.onchange = e => set({ date: e.target.value });
      const tx = el.querySelector('.pw-t');
      if (tx) tx.onchange = e => set({ text: e.target.value });
      const ap = el.querySelector('.pw-apply');
      if (ap)
        ap.onclick = e => {
          e.preventDefault();
          set({ status: sug.status, date: W.date || S.today() });
        };
    },

    // ============================================================ région VEP figée par plot
    /** étiquettes de chaque plot d'une électrode réelle : vote sur trois points de l'axe (±0,8 mm), comme realElectrode */
    contactLabelsOf(spec) {
      const A = this.patientAnat,
        R = spec && spec.real;
      if (!A || !A.labelWorld || !R || !R.contacts) return null;
      const tip = R.tip || R.contacts[0],
        entry = R.entry || R.contacts[R.contacts.length - 1],
        v = [entry[0] - tip[0], entry[1] - tip[1], entry[2] - tip[2]],
        nn = Math.hypot(...v) || 1,
        dir = v.map(x => x / nn);
      return R.contacts.map(c => {
        const votes = {};
        for (const t of [-0.8, 0, 0.8]) {
          const l = A.labelWorld.labelAt(c[0] + dir[0] * t, c[1] + dir[1] * t, c[2] + dir[2] * t);
          votes[l] = (votes[l] || 0) + 1;
        }
        const code = +Object.keys(votes).sort((a, b) => votes[b] - votes[a] || +b - +a)[0];
        return { code, name: code >= 1 && code <= 162 ? this.atlas.labelEn(code) : TISSUE[code] || 'n/a' };
      });
    },
    /** fige les régions des plots d'une exploration ; o.force : réétiqueter aussi les plots déjà figés ; renvoie le nombre d'électrodes */
    stampRegions(ex, o) {
      o = o || {};
      const d = this.dossier,
        A = this.patientAnat;
      if (!d || !ex || !A || !A.labelWorld) return 0;
      let n = 0;
      for (const spec of ex.electrodes || []) {
        if (!spec.real || !spec.real.contacts) continue;
        const st = S.contactRegionStatus(d, spec);
        if (!o.force && st === 'ok') continue;
        if (!o.force && st === 'stale' && !o.stale) continue;
        const lab = this.contactLabelsOf(spec);
        if (
          lab &&
          S.stampContactRegions(d, spec, lab, {
            method: 'vote sur 3 points de l’axe (±0,8 mm), parcellation VEP du patient',
          })
        )
          n++;
      }
      if (n) S.log(d, 'edit', 'exploration', ex.id, `régions VEP figées pour ${n} électrode${n > 1 ? 's' : ''}`);
      return n;
    },
    regionStatusCounts() {
      const d = this.dossier,
        c = { ok: 0, missing: 0, stale: 0 };
      for (const ex of (d && d.explorations) || [])
        for (const spec of ex.electrodes || []) {
          const s = S.contactRegionStatus(d, spec);
          if (s) c[s]++;
        }
      return c;
    },

    // ============================================================ transformation vers MNI (gabarit MNI 2009b, v3.0.0)
    mniLine(an) {
      const M0 = an.mni,
        d = this.dossier,
        rc = this.regionStatusCounts(),
        ageT = this.ageTemplateFor ? this.ageTemplateFor() : null;
      if (M0 && M0.method === 'elastix')
        return `<div class="mni-l">${this.mniFineLine ? this.mniFineLine(an) : ''}${rc.ok + rc.missing + rc.stale ? `<div class="muted small">régions des plots figées : ${rc.ok} électrode${rc.ok > 1 ? 's' : ''}</div>` : ''}</div>`;
      const meth = !M0
        ? 'affine 12 ddl (centres de structures)'
        : M0.method === 'affine'
          ? `affine 12 ddl — ${esc(M0.why || '')}`
          : `non linéaire (spline régularisée sur ${M0.n} repères${M0.template ? `, via le gabarit « ${esc(M0.template.name)} »` : ''}) : erreur de prédiction des repères exclus ${String(M0.loo.tps).replace('.', ',')} mm contre ${String(M0.loo.affine).replace('.', ',')} mm pour l’affine`;
      const youth =
        an.segmentation && an.segmentation.age != null && an.segmentation.age < 2
          ? '<div class="note warn">Moins de 2 ans au T1 : myélinisation immature, segmentation et coordonnées MNI à interpréter avec prudence.</div>'
          : '';
      return `<div class="mni-l"><div class="muted" title="coordonnées MNI 2009b (MNI152NLin2009bAsym) des exports (électrodes, résultats), de la cohorte et des requêtes ; l’affichage 3D « gabarit » reste affine">vers MNI 2009b : ${meth}</div>${youth}${this.mniFineLine ? this.mniFineLine(an) : ''}
        <div class="btnrow"><button class="mini-btn mni-go" title="spline de plaque mince 3D régularisée sur les centres des structures segmentées, λ choisi par validation croisée « un exclu » ; gardée seulement si elle prédit mieux que l’affine">${M0 && M0.method !== 'affine' ? 'Recalculer la transformation non linéaire' : 'Transformation non linéaire vers MNI 2009b'}</button><button class="mini-btn mni-age" title="gabarits d’enfants NIHPD intégrés (4,5–18,5 ans) et gabarits ajoutés à la bibliothèque : patient → gabarit de l’âge le plus proche → MNI 2009b">Gabarits adaptés à l’âge${ageT ? ' (' + esc(ageT.name) + ')' : ''}…</button></div>
        ${rc.ok + rc.missing + rc.stale ? `<div class="muted small">régions des plots figées : ${rc.ok} électrode${rc.ok > 1 ? 's' : ''}${rc.missing ? ` · ${rc.missing} à étiqueter` : ''}${rc.stale ? ` · ${rc.stale} étiquetée${rc.stale > 1 ? 's' : ''} avec une anatomie antérieure` : ''}${rc.missing || rc.stale ? ' <button class="mini-btn mni-lab">Réétiqueter les plots</button>' : ''}</div>` : ''}</div>`;
    },
    mniBind(box) {
      const q = s => box.querySelector(s);
      if (q('.mni-go')) q('.mni-go').onclick = () => this.mniCompute();
      if (this.mniFineBind) this.mniFineBind(box);
      if (q('.mni-age')) q('.mni-age').onclick = () => this.ageTemplatesDialog();
      if (q('.mni-lab'))
        q('.mni-lab').onclick = () => {
          let n = 0;
          this.edit({}, () => {
            for (const ex of this.dossier.explorations) n += this.stampRegions(ex, { stale: true });
          });
          this.toast(
            `Régions VEP figées pour ${n} électrode${n > 1 ? 's' : ''} (anatomie du ${fmtD(this.dossier.anatomy.date)})`,
            4000
          );
          this.renderImaging && this.renderImaging();
        };
    },
    /** repères du patient (centres des classes de la segmentation, monde du T1) ; calculés depuis la segmentation enregistrée s'ils manquent */
    mniLandmarks() {
      const an = this.dossier.anatomy,
        A = this.patientAnat;
      if (an.landmarks) return an.landmarks;
      if (!A || !A.segVol) return null;
      an.landmarks = SV.Anat.roundLm(SV.Anat.centroids(A.segVol.data, A.segVol.dims, A.segVol.affine, 50));
      return an.landmarks;
    },
    async mniCompute(o) {
      o = o || {};
      const d = this.dossier,
        an = d && d.anatomy;
      if (!an || an.status !== 'done') return null;
      try {
        const lm = this.mniLandmarks(),
          tpl = this.anatAsset && this.anatAsset('template_anat');
        if (!lm || !tpl) throw new Error('segmentation du patient ou repères du gabarit indisponibles');
        if (!o.direct && !this._libTemplates) {
          try {
            await this.loadAgeTemplates();
          } catch (e) {
            console.warn('gabarits', e);
          }
        }
        const direct = SV.Warp.estimate(lm, tpl.centroids),
          pack = o.direct ? null : this.ageTemplateFor();
        let R = Object.assign({}, direct, { target: S.TEMPLATE_SPACE, template: null, date: S.now() });
        if (pack) {
          const toPack = SV.Warp.estimate(lm, pack.landmarks),
            steps = toPack.steps.concat(pack.toMNI.steps);
          R = Object.assign({}, toPack, {
            steps,
            method: 'chain',
            target: S.TEMPLATE_SPACE,
            template: {
              id: pack.id,
              name: pack.name,
              ageMin: pack.ageMin,
              ageMax: pack.ageMax,
              builtin: !!pack.builtin,
              toMNI: pack.toMNI.method,
            },
            direct: { method: direct.method, loo: direct.loo },
            date: S.now(),
            why: `patient → « ${pack.name} » : ${toPack.why} ; « ${pack.name} » → MNI 2009b : ${pack.toMNI.method === 'affine' ? 'affine' : 'non linéaire'}`,
          });
        }
        delete R.grid;
        this.edit({}, () => {
          an.mni = R;
          S.log(
            d,
            'compute',
            'dossier',
            d.id,
            'transformation vers MNI 2009b : ' +
              (R.method === 'chain' ? 'chaîne par gabarit de l’âge' : R.method === 'tps' ? 'non linéaire' : 'affine')
          );
        });
        if (!o.quiet) {
          this.toast(
            R.method === 'affine' ? 'Affine gardée : ' + R.why : 'Transformation vers MNI 2009b enregistrée — ' + R.why,
            7000
          );
          this.renderImaging && this.renderImaging();
        }
        return R;
      } catch (e) {
        console.warn('MNI', e);
        if (!o.quiet) this.toast('Transformation non linéaire impossible : ' + (e.message || e), 6000);
        return null;
      }
    },

    // ============================================================ gabarits adaptés à l'âge (réglages de la bibliothèque)
    /** gabarits intégrés (NIHPD asymétriques, assets/templates_peds.json), désactivables dans la bibliothèque */
    builtinAgeTemplates() {
      const P = this.anatAsset && this.anatAsset('templates_peds'),
        off = new Set(this._tplOff || []);
      return ((P && P.templates) || []).map(t => Object.assign({}, t, { off: off.has(t.id) }));
    },
    /** gabarit de l'âge du patient au T1 : gabarit ajouté à la bibliothèque couvrant l'âge (choix explicite du centre), sinon
     *  gabarit NIHPD intégré de la tranche dont le centre est le plus proche ; null à partir de 18,5 ans (MNI 2009b directement) */
    ageTemplateFor() {
      const d = this.dossier,
        an = d && d.anatomy,
        age = an && an.segmentation ? an.segmentation.age : null;
      if (age == null) return null;
      const user = (this._libTemplates || []).filter(t => !t.off).find(t => age >= t.ageMin && age < t.ageMax);
      return user || S.nearestAgeTemplate(this.builtinAgeTemplates(), age);
    },
    /** gabarits de la bibliothèque ; ceux créés avant la v3.0.0 (transformation vers MNI305) reçoivent l'étape affine
     *  MNI305 → MNI 2009b, enregistrée dans les réglages */
    async loadAgeTemplates() {
      const st = await L.settings();
      let L2 = (st && st.templates) || [],
        ch = false;
      for (const t of L2)
        if (t.toMNI && t.space !== S.TEMPLATE_SPACE) {
          t.toMNI = Object.assign({}, t.toMNI, {
            steps: (t.toMNI.steps || []).concat([{ kind: 'affine', T: S.MNI305_TO_MNI152.slice() }]),
          });
          t.space = S.TEMPLATE_SPACE;
          ch = true;
        }
      if (ch && st) {
        st.templates = L2;
        try {
          await L.saveSettings(st);
        } catch (e) {
          console.warn('gabarits', e);
        }
      }
      this._tplOff = (st && st.templatesOff) || [];
      this._libTemplates = L2;
      return L2;
    },
    async ageTemplatesDialog() {
      const d = this.dossier,
        an = d.anatomy,
        list = await this.loadAgeTemplates(),
        m = document.createElement('div');
      m.className = 'modal';
      const canMake = an && an.status === 'done' && an.mni && an.mni.target === S.TEMPLATE_SPACE && !an.mni.template,
        builtin = this.builtinAgeTemplates();
      m.innerHTML = `<div class="modal-card" style="max-width:640px"><div class="modal-head"><b>Gabarits adaptés à l’âge</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
        <div class="hint">Chez l’enfant, la transformation passe par le gabarit de son âge : patient → gabarit de l’âge (mêmes repères anatomiques), puis gabarit → MNI 2009b. Les coordonnées restent exprimées en MNI 2009b (MNI152NLin2009bAsym), commun à la cohorte. Les gabarits NIHPD asymétriques (Fonov et al., NeuroImage 2011) sont intégrés : la tranche dont le centre est le plus proche de l’âge au T1 est choisie, jusqu’à 18,5 ans. Un gabarit ajouté ici (dossier dont le « T1 » est l’image du gabarit, anatomie et transformation vers MNI 2009b calculées) l’emporte quand sa tranche couvre l’âge ; il est rangé dans les réglages de la bibliothèque.</div>
        <table class="mini-tab"><tr><th>gabarit</th><th>âges</th><th>repères</th><th>vers MNI 2009b</th><th></th></tr>${builtin.map(t => `<tr class="${t.off ? 'muted' : ''}"><td>${esc(t.name)} <span class="muted small">intégré</span></td><td>${String(t.ageMin).replace('.', ',')}–${String(t.ageMax).replace('.', ',')} ans</td><td>${Object.keys(t.landmarks || {}).length}</td><td>${t.toMNI.method === 'affine' ? 'affine' : 'non linéaire'} (${String((t.toMNI.loo || {})[t.toMNI.method === 'affine' ? 'affine' : 'tps'] || '—').replace('.', ',')} mm)</td><td><button class="mini-btn at-boff" data-id="${esc(t.id)}">${t.off ? 'réactiver' : 'désactiver'}</button></td></tr>`).join('')}${list.map((t, i) => `<tr class="${t.off ? 'muted' : ''}"><td>${esc(t.name)}</td><td>${t.ageMin}–${t.ageMax} ans</td><td>${Object.keys(t.landmarks || {}).length}</td><td>${t.toMNI.method === 'affine' ? 'affine' : 'non linéaire'} (${String((t.toMNI.loo || {})[t.toMNI.method === 'affine' ? 'affine' : 'tps'] || '—').replace('.', ',')} mm)</td><td><button class="mini-btn at-off" data-i="${i}">${t.off ? 'réactiver' : 'désactiver'}</button></td></tr>`).join('')}${builtin.length + list.length ? '' : '<tr><td colspan="5" class="muted">aucun gabarit : MNI 2009b directement</td></tr>'}</table>
        ${canMake ? `<div class="form grid2" style="margin-top:10px"><label class="span2">Créer un gabarit à partir de ce dossier — nom <input class="at-n" placeholder="ex. NIHPD 4,5–8,5 ans"></label><label>Âge minimal (ans) <input class="at-a" type="number" step="0.5" min="0"></label><label>Âge maximal (ans) <input class="at-b" type="number" step="0.5" min="0"></label><label class="span2">Source et licence <input class="at-s" placeholder="ex. NIHPD asymétrique, Fonov et al., NeuroImage 2011"></label></div><div class="btnrow"><button class="primary at-make">Créer le gabarit</button></div>` : `<div class="muted small" style="margin-top:8px">Pour créer un gabarit : dossier dont le T1 est l’image du gabarit, anatomie calculée, puis « Transformation non linéaire vers MNI 2009b » (sans gabarit d’âge).</div>`}
        <div class="btnrow"><span class="spacer"></span>${an && an.mni ? '<button class="mini-btn at-redo">Recalculer la transformation de ce dossier</button>' : ''}<button class="at-close">Fermer</button></div></div></div>`;
      document.body.appendChild(m);
      const q = s => m.querySelector(s),
        close = () => m.remove();
      q('.close').onclick = close;
      q('.at-close').onclick = close;
      const save = async L2 => {
        const st = (await L.settings()) || {};
        st.templates = L2;
        await L.saveSettings(st);
        this._libTemplates = L2;
      };
      m.querySelectorAll('.at-boff').forEach(
        b =>
          (b.onclick = async () => {
            const st = (await L.settings()) || {},
              off = new Set(st.templatesOff || []),
              id = b.dataset.id;
            if (off.has(id)) off.delete(id);
            else off.add(id);
            st.templatesOff = [...off];
            await L.saveSettings(st);
            this._tplOff = st.templatesOff;
            close();
            this.ageTemplatesDialog();
          })
      );
      m.querySelectorAll('.at-off').forEach(
        b =>
          (b.onclick = async () => {
            const L2 = list.slice(),
              t = L2[+b.dataset.i];
            t.off = !t.off;
            await save(L2);
            close();
            this.ageTemplatesDialog();
          })
      );
      if (q('.at-redo'))
        q('.at-redo').onclick = async () => {
          close();
          await this.mniCompute();
        };
      if (q('.at-make'))
        q('.at-make').onclick = async () => {
          const name = q('.at-n').value.trim(),
            a = +q('.at-a').value,
            b = +q('.at-b').value;
          if (!name || !(b > a) || a < 0) {
            this.toast('Nom et tranche d’âge (minimum < maximum) à renseigner', 4000);
            return;
          }
          const t = {
            id: 'tpl-' + Date.now().toString(36),
            name,
            ageMin: a,
            ageMax: b,
            source: q('.at-s').value.trim(),
            created: S.now(),
            landmarks: an.landmarks,
            space: S.TEMPLATE_SPACE,
            toMNI: { method: an.mni.method, steps: an.mni.steps, loo: an.mni.loo, n: an.mni.n },
          };
          await save(list.concat(t));
          S.log(d, 'compute', 'dossier', d.id, 'gabarit adapté à l’âge créé : ' + name);
          this.toast(`Gabarit « ${name} » installé dans la bibliothèque (${a}–${b} ans)`, 5000);
          close();
        };
    },
  };
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
