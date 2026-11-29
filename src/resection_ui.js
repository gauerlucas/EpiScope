/* EpiScope — resection_ui.js (v2.1.0) : contacts SEEG dans la résection, par liste ou d'après la cavité segmentée.
 *
 * Carte de l'écran d'une intervention : électrodes réelles de la SEEG de référence, un bouton par contact (clic : dans la
 * résection ou non ; survol : région VEP figée du plot). « Cavité de résection » : IRM post-opératoire recalée choisie, cavité
 * segmentée par différence avec la parcellation pré-opératoire (imaging/cavity.js, dans un worker), composantes à garder ou
 * écarter, volume et fraction emportée de chaque région ; « Retenir » range le masque (image dérivée de l'IRM post-opératoire,
 * visible dans les coupes) et déduit les contacts compris dans la cavité (tolérance 1,5 mm) ; v2.4.0 : ceux de 1,5 à 5 mm
 * sont signalés « en bordure, à vérifier » sans être ajoutés. Les contacts ajoutés à la main restent ; ceux d'une cavité
 * précédente sont remplacés. Les données vivent dans p.resection (store.js).               */
(function (SV) {
  'use strict';
  const S = SV.Store, V = S.V, L = SV.Library, esc = SV.U.esc;
  const ID16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const PREC_INFO = 'Cavité précise, en trois étapes gardées : (1) cavité grossière sur le recalage rapide (rigide), rangée comme masque d’exclusion ; (2) recalage précis de l’IRM post-opératoire (elastix, affine puis B-spline) qui exclut cette cavité dilatée de 5 mm : le déplacement du cerveau autour de la cavité est corrigé sans que la déformation ne la comble (masquage de la fonction de coût) ; (3) segmentation sur la version précise, à vérifier puis retenir. La version rapide reste disponible.';
  const pct = x => x == null ? '—' : (100 * x).toLocaleString(SV.LOC, { maximumFractionDigits: x < 0.1 ? 1 : 0 }) + ' %';
  /** « A'1–3, B2 » */
  const rangeText = list => { const by = new Map(); for (const c of list) { const k = c.spec.name.replace(/’/g, "'"); if (!by.has(k)) by.set(k, []); by.get(k).push(c.k); }
    return [...by].map(([nm, ks]) => { ks.sort((a, b) => a - b); const parts = []; for (let i = 0; i < ks.length;) { let j = i; while (j + 1 < ks.length && ks[j + 1] === ks[j] + 1) j++; parts.push(j > i ? `${ks[i]}–${ks[j]}` : `${ks[i]}`); i = j + 1; } return nm + parts.join(','); }).join(', '); };

  const M = {
    /** o.slices : colonne des coupes à côté des contacts (v3.2.0) — l'appelant y monte les coupes (.rs-side) */
    resectionCard(p, o) {
      const el = document.createElement('div'); el.className = 'card resect' + (o && o.slices ? ' with-slices' : '');
      if (o && o.slices) { el.innerHTML = '<div class="rs-cols"><div class="rs-main"></div><div class="rs-side"></div></div>'; this._resEl = el.querySelector('.rs-main'); }
      else this._resEl = el;
      this._resP = p; this.renderResection(); return el;
    },
    renderResection() {
      const el = this._resEl, p = this._resP, d = this.dossier, root = el && (el.closest('.resect') || el); if (!el || !p || !root.isConnected && root.parentNode) return;
      const R = p.resection = Object.assign(S.newResection(), p.resection), exs = S.explorationsSorted(d).filter(e => e.kind === 'seeg' && (e.electrodes || []).some(s => s.real && s.real.contacts)), ex = S.resectionExploration(d, p);
      const on = new Map(R.contacts.map(c => [c.e + ':' + c.k, c.how])), list = S.resectedContacts(d, p), cav = R.cavity;
      const marg = new Map(((cav && cav.margin) || []).map(c => [c.e + ':' + c.k, c.mm])), margList = ex ? ((cav && cav.margin) || []).map(c => ({ spec: (ex.electrodes || []).find(s => s.id === c.e), k: c.k })).filter(c => c.spec && !on.has(c.spec.id + ':' + c.k)) : [];
      const posts = (d.imaging || []).filter(im => im.timepoint === 'postop' && !im.derived && im.coreg && im.coreg.T && im.file);
      el.innerHTML = `<div class="card-h"><span>Contacts dans la résection</span><span class="muted small">${list.length ? `${list.length} contact${list.length > 1 ? 's' : ''} : ${esc(rangeText(list))}` : 'aucun contact déclaré'}${exs.length < 2 && ex ? ' · ' + esc(ex.label) : ''}</span>${exs.length > 1 ? `<select class="rs-ex" title="SEEG de référence">${exs.map(e => `<option value="${e.id}"${ex && e.id === ex.id ? ' selected' : ''}>${esc(e.label)}</option>`).join('')}</select>` : ''}</div>
        ${!ex ? '<div class="hint">Aucune SEEG avec électrodes réelles validées : les contacts réséqués se déclarent sur les plots localisés (Imagerie › électrodes réelles).</div>' : `<div class="hint small">Clic sur un contact : dans la résection ou non. Survol : région VEP figée à la validation des électrodes.</div>
        <div class="rs-leg small" title="couleur des contacts de la SEEG de référence"><span><i class="rs-sw on manual">1</i>dans la résection, déclaré à la main</span><span><i class="rs-sw on cavity">1</i>dans la cavité segmentée (déduit de l’IRM post-opératoire)</span><span><i class="rs-sw margin">1</i>en bordure de la cavité (≤ 5 mm) : à vérifier sur les coupes, non compté</span><span><i class="rs-sw">1</i>hors résection</span></div>
        <div class="rs-grid">${ex.electrodes.filter(s => s.real && s.real.contacts).map(s => `<div class="rs-e"><b>${esc(s.name)}</b>${s.real.contacts.map((_, i) => { const k = i + 1, h = on.get(s.id + ':' + k), r = S.contactRegion(s, k), mg = marg.get(s.id + ':' + k); return `<button class="rs-c${h ? ' on ' + h : ''}${mg != null && !h ? ' margin' : ''}" data-e="${esc(s.id)}" data-k="${k}" title="${esc(S.contactName(s, k))}${r ? ' · ' + esc(r.name) : ''}${h ? ' · ' + esc(V.resectHow[h]) : ''}${mg != null ? ' · à ' + String(mg).replace('.', ',') + ' mm de la cavité (à vérifier)' : ''}">${k}</button>`; }).join('')}</div>`).join('')}</div>`}
        <div class="rs-cav"><div class="rs-cav-h"><b>Cavité de résection</b> <span class="muted small">IRM post-opératoire recalée, comparée à la parcellation pré-opératoire du patient</span></div>
          ${cav ? `<div class="small">cavité retenue : <b>${String(cav.volumeMl).replace('.', ',')} ml</b> · IRM du ${esc(cav.postDate || '—')} · seuil ${String(cav.thr).replace('.', ',')} · ${cav.nContacts} contact${cav.nContacts > 1 ? 's' : ''} déduit${cav.nContacts > 1 ? 's' : ''}${margList.length ? ` · <span class="warn-t">en bordure (≤ ${cav.marginMm || 5} mm, à vérifier) : ${esc(rangeText(margList))}</span>` : ''} · régions les plus emportées : ${esc((cav.regions || []).filter(r => r.frac >= 0.05).slice(0, 5).map(r => `${r.name} ${pct(r.frac)}`).join(', ') || '—')} ${cav.imagingId ? '<button class="mini-btn rs-show">voir dans les coupes</button>' : ''}</div>` : ''}
          ${!this.patientAnat || !this.patientAnat.vepVol ? '<div class="hint small">Anatomie du patient à calculer d’abord (Imagerie) : la parcellation pré-opératoire sert de référence.</div>' : !posts.length ? '<div class="hint small">IRM post-opératoire à importer (temps « post-opératoire ») et recaler sur le T1 (Imagerie).</div>'
          : `<div class="rs-run"><select class="rs-post">${posts.map(im => `<option value="${im.id}"${cav && cav.postopId === im.id ? ' selected' : ''}>${esc(im.label || V.modality[im.modality])}${im.date ? ' · ' + esc(im.date) : ''}</option>`).join('')}</select><label class="small" title="intensité normalisée (LCR 0, substance blanche 1) sous laquelle un voxel de parenchyme pré-opératoire est compté dans la cavité">seuil <input class="rs-thr" type="number" min="0.05" max="0.6" step="0.05" value="${cav ? cav.thr : 0.3}"></label><label class="small">composantes ≥ <input class="rs-min" type="number" min="0.1" max="20" step="0.5" value="${cav ? cav.minMl : 1}"> ml</label><button class="mini-btn rs-go" title="une segmentation sur la version de recalage en service">${cav ? 'Segmenter à nouveau' : 'Segmenter la cavité'}</button><button class="mini-btn primary rs-prec" title="${esc(PREC_INFO)}"${this.fineAvailable && this.fineAvailable() ? '' : ' disabled'}>Cavité précise…</button></div>
          <div class="rs-run small">${this.cavityVersionSel(posts, cav)}${this.cavityPriorSel()}</div><div class="rs-res"></div>`}
          <div class="rs-vols"><div class="muted small" style="margin-top:6px">Volumes de cavité calculés (gardés) :</div>${this.volumeListHtml ? this.volumeListHtml(S.volumes(d, 'cavity').concat(S.volumes(d, 'exclude').filter(v => v.derived.cavityOf)), { active: cav && cav.imagingId, pick: 'retenir', pickTitle: 'retenir cette cavité pour l’intervention et en déduire les contacts', empty: 'aucun' }) : ''}</div></div>`;
      const q = s => el.querySelector(s);
      if (q('.rs-ex')) q('.rs-ex').onchange = e => { R.explorationId = e.target.value; this.touch('procedure', p.id, 'SEEG de référence de la résection'); this.renderResection(); };
      el.querySelectorAll('.rs-c').forEach(b => b.onclick = () => { if (!R.explorationId && ex) R.explorationId = ex.id; S.toggleResected(d, p, b.dataset.e, +b.dataset.k); this.touch('procedure', p.id, 'contacts dans la résection'); this.renderResection(); });
      const prm = () => ({ post: S.byId(d.imaging, q('.rs-post').value), thr: +q('.rs-thr').value || 0.3, minMl: +q('.rs-min').value || 1, prior: q('.rs-prior') && q('.rs-prior').value ? S.byId(d.imaging, q('.rs-prior').value) : null });
      if (q('.rs-go')) q('.rs-go').onclick = () => { const o = prm(); this.cavitySegment(p, o.post, o.thr, o.minMl, { prior: o.prior }); };
      if (q('.rs-prec')) q('.rs-prec').onclick = () => { const o = prm(); this.cavityPrecise(p, o.post, o.thr, o.minMl, o.prior); };
      if (q('.rs-post')) q('.rs-post').onchange = () => this.renderResection();
      if (q('.rs-ver')) q('.rs-ver').onchange = e => { const post = S.byId(d.imaging, q('.rs-post').value); if (post && S.setRegActive(d, post, e.target.value)) { this.touch('imaging', post.id, 'recalage en service'); this.renderResection(); } };
      const vb = el.querySelector('.rs-vols'); if (vb && this.volumeListBind) this.volumeListBind(vb, { redraw: () => this.renderResection(), onPick: im => this.cavitySelect(p, im) });
      const side = el.parentNode && el.parentNode.querySelector && el.parentNode.querySelector('.rs-side');
      if (q('.rs-show') && side && this._ipHost && side.contains(this._ipHost) && this.setExtraLayer) q('.rs-show').onclick = () => { this.setExtraLayer('cavity', true); if (this.onExtraLayers) this.onExtraLayers(); this.toast('Volume de résection segmenté affiché dans les coupes (contour blanc)', 3000); };   // v3.2.0 : coupes à côté
      else if (q('.rs-show')) q('.rs-show').onclick = () => { const im = S.byId(d.imaging, cav.imagingId), src = im && im.derived ? S.byId(d.imaging, im.derived.from) : null; if (im && src && this.imShowStep) { this.go({ stage: 'dossier', view: 'imagerie' }); setTimeout(() => this.imShowStep(src, 'd:' + im.id), 300); } };
      if (this._cavR && this._cavR.procId === p.id) this.renderCavityResult();
    },
    /** segmentation (worker) → composantes proposées ; rien n'est enregistré avant « Retenir » */
    /** o.prior : volume (ROI, résection prévue) — seules les composantes qui le touchent sont présélectionnées ; o.auto : sans
     *  affichage (enchaînement de la cavité précise) ; renvoie le résultat */
    async cavitySegment(p, post, thr, minMl, o) {
      o = o || {}; const d = this.dossier, A = this.patientAnat; if (!post || !A || !A.vepVol) return null;
      const src = S.activeRegImage(d, post), regKey = S.activeRegKey(d, post), ver = S.regVersions(d, post).find(v => v.key === regKey);
      const job = this.jobStart ? this.jobStart('Cavité de résection · ' + (post.label || 'IRM post-opératoire')) : { progress() {}, done() {}, fail() {} };
      try {
        const vol = await this.imagingVolume(src), lab = A.vepVol, hemi = new Uint8Array(256);
        for (let c = 1; c <= 162; c++) { const n = this.atlas.labelEn(c); hemi[c] = /^Left|_L$|-lh/i.test(n) ? 1 : /^Right|_R$|-rh/i.test(n) ? 2 : 0; }
        // v3.2.0 : T1 pré-opératoire de référence (contrainte anatomique : LCR déjà présent avant l'intervention écarté)
        const ref = S.refImaging(d); let preV = null; try { preV = ref && ref.file ? await this.imagingVolume(ref) : null; } catch (e) { preV = null; }
        const args = { img: { dims: vol.dims, affine: Array.from(vol.affine), data: vol.data, slope: vol.slope, inter: vol.inter }, imgT: Array.from(SV.Mat4.from(src.coreg && src.coreg.T ? src.coreg.T : post.coreg.T)), lab: { dims: lab.dims, affine: Array.from(lab.affine), data: lab.data }, pre: preV ? { dims: preV.dims, affine: Array.from(preV.affine), data: preV.data, slope: preV.slope, inter: preV.inter } : null, thr, minMl, side: p.side || '', hemi };
        const R = SV.Work && SV.Work.available ? await SV.Work.run(['cavity'], 'Cavity.segment', [args], [], x => job.progress(x)) : SV.Cavity.segment(args, x => job.progress(x));
        let keep = R.chosen.slice();
        // v3.6.0 : a priori (volume dessiné) — composantes qui le touchent (dilaté de 3 mm) présélectionnées
        if (o.prior) { try { const pv = await this.imagingVolume(o.prior), T = o.prior.coreg && o.prior.coreg.T ? SV.Mat4.from(o.prior.coreg.T) : null, G = { dims: R.dims, affine: SV.Mat4.from(Array.from(R.affine)) }, pr = SV.Vol3D.dilate(SV.Vol.resample(pv, G, T, 'nearest', Uint8Array).data, R.dims, 3);
          const hit = R.comps.filter(c => { const m = SV.Cavity.select(R, [c.id]).mask; for (let t = 0; t < m.length; t++) if (m[t] && pr[t]) return true; return false; }).map(c => c.id); if (hit.length) keep = hit; R.prior = { id: o.prior.id, label: o.prior.label, n: hit.length }; } catch (e) { console.warn('a priori', e); } }
        this._cavR = Object.assign(R, { procId: p.id, postId: post.id, thr, minMl, keep, regKey, regLabel: ver ? ver.label : '', srcId: src.id });
        job.done(R.comps.length ? `${R.comps.length} composante${R.comps.length > 1 ? 's' : ''} candidate${R.comps.length > 1 ? 's' : ''} : vérifier, puis « Retenir »` : 'aucune cavité trouvée à ce seuil');
        if (!o.auto) this.renderCavityResult();
        return this._cavR;
      } catch (e) { console.error(e); job.fail(e.message || String(e)); return null; }
    },
    /** sélecteur de la version de recalage de l'IRM post-opératoire choisie (en service = utilisée par la segmentation) */
    cavityVersionSel(posts, cav) {
      const d = this.dossier, post = (cav && posts.find(x => x.id === cav.postopId)) || posts[0]; if (!post) return '';
      const vs = S.regVersions(d, post); if (!vs.length) return '';
      return `<label title="version de recalage de l’IRM post-opératoire utilisée par la segmentation (gardées : changer sans recalculer)">recalage <select class="rs-ver">${vs.map(v => `<option value="${v.key}"${v.active ? ' selected' : ''}>${esc(v.label)}${v.validated ? ' ✓' : ''}${v.ref ? '' : ' (autre référence)'}</option>`).join('')}</select></label>`;
    },
    /** a priori : volume dessiné (ROI, résection prévue) qui guide le choix des composantes */
    cavityPriorSel() {
      const L0 = S.volumes(this.dossier).filter(v => ['roi', 'resection'].includes(v.derived.kind)); if (!L0.length) return '';
      return `<label title="volume dessiné au pinceau 3D (zone de résection prévue, ROI) : seules les composantes qui le touchent sont présélectionnées">a priori <select class="rs-prior"><option value="">aucun</option>${L0.map(v => `<option value="${v.id}">${esc(v.label)}</option>`).join('')}</select></label>`;
    },
    /** cavité précise, enchaînée : (1) cavité grossière sur le recalage rapide, gardée comme masque d'exclusion ; (2) recalage
     *  précis elastix qui l'exclut (dilatée de 5 mm) — la déformation corrige le déplacement du cerveau autour de la cavité
     *  sans la combler ; (3) segmentation sur la version précise, proposée à « Retenir ». Chaque étape est gardée. */
    async cavityPrecise(p, post, thr, minMl, prior) {
      const d = this.dossier; if (!post) return;
      if (!confirm(PREC_INFO + '\n\nLancer ? (quelques minutes ; l’application reste utilisable)')) return;
      const rig = S.regVersions(d, post).filter(v => v.kind === 'rigid' && v.ref).pop(); if (!rig) { this.toast('Recalez d’abord l’IRM post-opératoire (rigide) sur la référence.', 4000); return; }
      S.setRegActive(d, post, rig.key);
      const R1 = await this.cavitySegment(p, post, thr, minMl, { prior, auto: true }); if (!R1 || !R1.comps.length) { this.toast('Pas de cavité grossière trouvée : réglez le seuil puis relancez.', 4500); if (R1) this.renderCavityResult(); return; }
      const coarse = await this.cavitySave(p, R1, { kind: 'exclude', label: `${post.label || 'IRM post-opératoire'} · cavité grossière (masque d’exclusion)`, apply: false, cavityOf: post.id });
      const nim = await this.fineCoreg(post, { exclude: coarse, quiet: true }); if (!nim) return;
      await this.cavitySegment(p, post, thr, minMl, { prior });
      this.toast('Cavité sur la version précise : vérifiez les composantes, puis « Retenir ». La cavité grossière et la version rapide restent dans le dossier.', 8000); this.renderResection();
    },
    renderCavityResult() {
      const R = this._cavR, el = this._resEl && this._resEl.querySelector('.rs-res'), p = this._resP; if (!R || !el || !p) return;
      const Sel = SV.Cavity.select(R, R.keep), nm = c => c >= 1 && c <= 162 ? this.atlas.label(c) : c === 200 ? 'substance blanche' : String(c);
      el.innerHTML = !R.comps.length ? '<div class="hint small">Aucune composante : seuil plus haut, ou recalage de l’IRM post-opératoire à vérifier.</div>' : `<div class="small">${R.comps.map(c => `<label class="chip${R.keep.includes(c.id) ? ' on' : ''}"><input type="checkbox" class="rs-k" data-id="${c.id}"${R.keep.includes(c.id) ? ' checked' : ''}> ${String(c.ml).replace('.', ',')} ml ${c.hemi === 'L' ? 'gauche' : c.hemi === 'R' ? 'droite' : ''}</label>`).join(' ')}</div>
        <div class="small">cavité : <b>${String(Sel.volumeMl).replace('.', ',')} ml</b>${Sel.tissue ? ` (substance grise ${String(Sel.tissue.gmMl).replace('.', ',')} ml, blanche ${String(Sel.tissue.wmMl).replace('.', ',')} ml)` : ''} · contraste : cortex à ${String(R.norm.gmNorm).replace('.', ',')} (LCR 0, substance blanche 1)${R.preop && R.preop.excludedMl != null ? ` · déjà sombre sur le T1 pré-opératoire, écarté : ${String(R.preop.excludedMl).replace('.', ',')} ml` : ''}${R.core ? ` · liserés minces écartés (noyau ${String(R.core.erodeMm).replace('.', ',')} mm) : ${String(R.core.removedMl).replace('.', ',')} ml` : ''} · régions : ${Sel.regions.slice(0, 6).map(r => `${esc(nm(r.code))} ${String(r.ml).replace('.', ',')} ml (${pct(r.frac)} de la région)`).join(' ; ') || '—'}</div>
        <div class="btnrow"><button class="mini-btn primary rs-keep">Retenir cette cavité et déduire les contacts</button><span class="muted small">à vérifier dans les coupes après l’enregistrement</span></div>`;
      el.querySelectorAll('.rs-k').forEach(b => b.onchange = () => { const id = +b.dataset.id; R.keep = b.checked ? R.keep.concat(id) : R.keep.filter(x => x !== id); this.renderCavityResult(); });
      const k = el.querySelector('.rs-keep'); if (k) k.onclick = () => this.cavityKeep(p);
    },
    /** masque rangé (volume, image dérivée de l'IRM post-opératoire), contacts déduits, résumé dans p.resection.cavity ;
     *  v3.6.0 : les cavités précédentes sont gardées (liste des volumes de cavité, « retenir » pour revenir à l'une d'elles) */
    async cavityKeep(p) { const R = this._cavR; if (!R) return; await this.cavitySave(p, R, { apply: true }); this._cavR = null; this.renderResection(); },
    /** enregistre le résultat R comme volume ; o.kind ('cavity' | 'exclude'), o.label, o.apply (retenir pour l'intervention) */
    async cavitySave(p, R, o) {
      o = o || {}; const d = this.dossier, post = S.byId(d.imaging, R.postId), ref = S.refImaging(d); if (!R || !post) return null;
      const Sel = SV.Cavity.select(R, R.keep), A = R.affine, px = [0, 1, 2].map(c => Math.hypot(A[c], A[4 + c], A[8 + c]));
      const vol = { dims: R.dims, pixdim: px, affine: Float64Array.from(A), data: Sel.mask, slope: 1, inter: 0, descrip: 'EpiScope cavite de resection' }, u8 = await SV.Nifti.encodeGz(vol);
      const fine = R.regKey && R.regKey.startsWith('d:'), nm = c => c >= 1 && c <= 162 ? this.atlas.labelEn(c) : c === 200 ? 'white-matter' : String(c);
      const summary = { postopId: post.id, postDate: post.date || '', thr: R.thr, minMl: R.minMl, keep: R.keep.slice(), volumeMl: Sel.volumeMl, norm: { wm: +R.norm.wm.toPrecision(4), gm: +R.norm.gm.toPrecision(4), csf: +R.norm.csf.toPrecision(4), gmNorm: R.norm.gmNorm, csfFrom: R.norm.csfFrom },
        regions: Sel.regions.slice(0, 40).map(r => ({ code: r.code, name: nm(r.code), ml: r.ml, frac: r.frac })), tissue: Sel.tissue || null, constraints: { preop: R.preop || null, core: R.core || null, prior: R.prior || null }, regKey: R.regKey || '', regLabel: R.regLabel || '',
        method: `différence pré / post-opératoire contrainte par la segmentation substance grise / blanche (EpiScope, imaging/cavity.js, v3.2.0)${fine ? ' ; IRM post-opératoire en recalage précis (elastix, cavité grossière exclue)' : ' ; IRM post-opératoire en recalage rigide'}`, date: S.now() };
      const kind = o.kind || 'cavity', label = o.label || `${post.label || S.V.modality[post.modality]} · cavité (${fine ? 'précise' : 'rapide'})`;
      const im = S.addImaging(d, { modality: post.modality, timepoint: 'postop', date: post.date, label, source: post.source || post.label, bytes: u8.length, dims: R.dims, pixdim: px.map(v => +v.toFixed(3)), nt: 1,
        coreg: { T: ID16.slice(), refId: ref && ref.id, method: 'masque calculé dans l’espace du T1', date: S.now(), text: 'cavité de résection · espace du T1' },
        derived: { kind, mask: true, short: kind === 'exclude' ? 'Exclusion' : 'Cavité', from: post.id, date: S.now(), thr: R.thr, minMl: R.minMl, volumeMl: Sel.volumeMl, ml: Sel.volumeMl, cmap: 'red', win: [0, 1], color: kind === 'exclude' ? '#7f8c9a' : '#ffffff', method: fine ? 'cavity2' : 'auto', regKey: R.regKey || '', regLabel: R.regLabel || '', cavityOf: o.cavityOf || null, cav: summary, validated: false } });
      im.file = `imaging/${im.id}.nii.gz`; await L.writeFile(d, im.file, u8); this._volCache = this._volCache || new Map(); this._volCache.set(im.id, vol);
      S.log(d, 'compute', 'imaging', im.id, `${label} ${Sel.volumeMl} ml`);
      if (o.apply) await this.cavityApply(p, im, vol, summary); else this.touch('imaging', im.id, 'volume de cavité');
      return im;
    },
    /** retient une cavité gardée pour l'intervention (contacts recalculés) */
    async cavitySelect(p, im) {
      const vol = await this.imagingVolume(im), D = im.derived || {}, sm = D.cav || { postopId: D.from, thr: D.thr, minMl: D.minMl, volumeMl: D.volumeMl || D.ml, regions: [], date: D.date };
      await this.cavityApply(p, im, vol, sm); this.renderResection();
    },
    async cavityApply(p, im, vol, summary) {
      const d = this.dossier, ex = S.resectionExploration(d, p), pts = [], who = [];
      if (ex) for (const s of ex.electrodes || []) if (s.real && s.real.contacts) s.real.contacts.forEach((c, i) => { pts.push(c); who.push({ e: s.id, k: i + 1 }); });
      const T = im.coreg && im.coreg.T ? SV.Mat4.from(im.coreg.T) : null, V2 = T ? Object.assign({}, vol, { affine: SV.Mat4.mul(T, SV.Mat4.from(Array.from(vol.affine))) }) : vol;
      const inside = pts.length ? SV.Cavity.contactsIn(pts, V2, 1.5) : [], hit = who.filter((_, i) => inside[i]);
      // v2.4.0 : contacts en bordure (1,5 à 5 mm de la cavité) — signalés, jamais ajoutés seuls
      const dist = pts.length ? SV.Cavity.distances(pts, V2, 5) : [], margin = who.map((w, i) => !inside[i] && dist[i] <= 5 ? Object.assign({ mm: +dist[i].toFixed(1) }, w) : null).filter(Boolean);
      p.resection = Object.assign(S.newResection(), p.resection);
      if (ex && !p.resection.explorationId) p.resection.explorationId = ex.id;
      S.setResected(d, p, hit, 'cavity');
      p.resection.cavity = Object.assign({}, summary, { imagingId: im.id, nContacts: hit.length, tolMm: 1.5, margin, marginMm: 5 });
      S.log(d, 'compute', 'procedure', p.id, `cavité de résection ${summary.volumeMl} ml · ${hit.length} contacts`); this.touch('procedure', p.id, 'cavité de résection');
      this.toast(`Cavité de ${String(summary.volumeMl).replace('.', ',')} ml retenue · ${hit.length} contact${hit.length > 1 ? 's' : ''} dans la résection`, 6000);
      if (this.slices && this._ipHost && this._ipHost.closest && this._ipHost.closest('.resect')) { const st = this.slvState(); if (!(st.extraLabs || []).includes('cavity')) st.extraLabs = (st.extraLabs || []).concat('cavity'); this.updateImagingLayers(); }   // v3.2.0 : nouvelle cavité dans les coupes
    },
  };
  Object.assign(SV.app, M);
})(window.SV = window.SV || {});
