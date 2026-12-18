/* EpiScope — anat_library.js (ligne v4) : bibliothèque d'anatomies du dossier.
 *
 *   Un dossier garde plusieurs anatomies (segmentation, surfaces piales et blanches, structures profondes), une par T1 et par
 *   époque : avant une première chirurgie, au moment d'une SEEG, après un complément de résection… Une seule est « en service »
 *   (coupes, régions des plots, MNI, planification) ; les autres sont gardées, affichables en 3D à côté (surfaces piales,
 *   couleur propre, état d'affichage `d.ui.anatShow`), corrigeables, mises en service, renommées et datées, retirées par la
 *   corbeille. Modèle : `S.anatomyList`, `installAnatomy`, `useAnatomy`, `dropAnatomy`, `anatomyEpoch` (store.js).
 */
(function () {
  'use strict';
  const S = SV.Store,
    L = SV.Library,
    M4 = SV.Mat4,
    esc = SV.U.esc;
  const COLORS = ['#ff8a3d', '#3dc1ff', '#b98cff', '#6fdc8c', '#ffd23d', '#ff5a8a'];
  const day = v => {
    const s = String(v || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    const [y, m, j] = s.split('-');
    return `${j}/${m}/${y}`;
  };
  const M = {
    /** couleur d'une anatomie gardée affichée en 3D (stable : son rang dans le dossier) */
    anatColor(an) {
      const d = this.dossier,
        all = [d.anatomy]
          .concat(d.anatomyKept || [])
          .filter(Boolean)
          .sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')));
      return COLORS[Math.max(0, all.indexOf(an)) % COLORS.length];
    },
    anatShown() {
      const d = this.dossier;
      return new Set(((d && d.ui && d.ui.anatShow) || []).filter(id => S.anatomyById(d, id)));
    },
    /** affiche ou masque une anatomie gardée dans la vue 3D (état d'affichage, n'écrit rien dans le dossier) */
    anatShowToggle(id, on) {
      const d = this.dossier;
      if (!d) return;
      d.ui = d.ui || {};
      const set = this.anatShown();
      if (on == null) on = !set.has(id);
      if (on) set.add(id);
      else set.delete(id);
      d.ui.anatShow = [...set];
      if (this.scheduleSave) this.scheduleSave();
      if (this.viewerVolumes) this.viewerVolumes().catch(e => console.warn(e));
    },
    /** surfaces piales d'une anatomie gardée (lues une fois), en coordonnées d'affichage de cette anatomie */
    async anatLibMesh(an) {
      this._anatMesh = this._anatMesh || new Map();
      const k = an.id + ':' + (an.files && an.files.surf);
      if (this._anatMesh.has(k)) return this._anatMesh.get(k);
      const u8 = await L.readBytes(this.dossier, an.files.surf);
      if (!u8) throw new Error('surfaces absentes du dossier');
      const mk = SV.Mesh.unpack(u8),
        parts = ['lh', 'rh'].filter(h => mk[h + '_pial'] && mk[h + '_faces']);
      let nv = 0,
        nf = 0;
      for (const h of parts) {
        nv += mk[h + '_pial'].length;
        nf += mk[h + '_faces'].length;
      }
      const pos = new Float32Array(nv),
        faces = new Uint32Array(nf);
      let ov = 0,
        of = 0;
      for (const h of parts) {
        const P = mk[h + '_pial'],
          F = mk[h + '_faces'],
          base = ov / 3;
        pos.set(P, ov);
        for (let i = 0; i < F.length; i++) faces[of + i] = F[i] + base;
        ov += P.length;
        of += F.length;
      }
      const r = { pos, faces, view: new Map() };
      this._anatMesh.set(k, r);
      if (this._anatMesh.size > 6) this._anatMesh.delete(this._anatMesh.keys().next().value);
      return r;
    },
    /** anatomies gardées affichées : objets pour viewer3d.setVolumes (affichage de chacune → monde de la référence → vue) */
    async anatLibVolumes() {
      const d = this.dossier,
        out = [];
      if (!d || !this.patientAnat || !this.worldToView) return out;
      for (const id of this.anatShown()) {
        const an = S.anatomyById(d, id);
        if (!an || an === d.anatomy || !Array.isArray(an.toDisplay) || an.refImagingId !== (S.refImaging(d) || {}).id)
          continue;
        let m = null;
        try {
          m = await this.anatLibMesh(an);
        } catch (e) {
          console.warn('anatomie gardée', e);
          continue;
        }
        const key = this.anatMode + ':' + an.toDisplay.join(',');
        let pv = m.view.get(key);
        if (!pv) {
          const Di = M4.inv(M4.from(an.toDisplay));
          pv = new Float32Array(m.pos.length);
          for (let t = 0; t < pv.length; t += 3) {
            const w = M4.apply(Di, m.pos[t], m.pos[t + 1], m.pos[t + 2]),
              q = this.worldToView(w);
            if (!q) {
              pv = null;
              break;
            }
            pv[t] = q[0];
            pv[t + 1] = q[1];
            pv[t + 2] = q[2];
          }
          if (!pv) continue;
          m.view.set(key, pv);
        }
        out.push({
          id: 'anat:' + an.id + ':' + key,
          pos: pv,
          faces: m.faces,
          color: this.anatColor(an),
          opacity: 0.35,
          label: `Anatomie ${an.code || ''} · ${S.anatomyEpoch(d, an).label}`,
        });
      }
      return out;
    },
    /** T1 du dossier sur lesquels une anatomie peut être calculée : la référence, et les T1 avec un passage rigide vers elle */
    anatSources() {
      const d = this.dossier,
        ref = d && S.refImaging(d);
      if (!ref) return [];
      return (d.imaging || []).filter(
        im =>
          !im.derived &&
          (im.id === ref.id || ((im.modality === 'T1' || im.modality === 'T1c') && S.referenceMap(d, im, ref)))
      );
    },
    /** bloc « Anatomies du dossier » de la carte de l'anatomie */
    /** o.rows === false : sans la liste (une seule anatomie, déjà dite par la ligne d'état — audit P26) */
    anatLibHtml(o) {
      o = o || {};
      const d = this.dossier,
        rows = S.anatomyList(d),
        ref = S.refImaging(d),
        shown = this.anatShown(),
        srcs = this.anatSources();
      const T1 = im =>
        im
          ? `${esc(im.label || S.modalityText(im))}${im.id === (ref && ref.id) ? ' (référence)' : ''}`
          : '<span class="warn">T1 retiré</span>';
      const line = r => {
        const a = r.an,
          sg = a.segmentation || {},
          edit = sg.method === 'edit';
        return `<div class="anl-row${r.service ? ' on' : ''}" data-id="${esc(a.id)}">
          <span class="anl-dot" style="background:${r.service ? 'var(--accent)' : this.anatColor(a)}"></span>
          <div class="anl-main"><div><b>${esc(a.code || '')}</b> · ${esc(r.epoch.label)}${r.epoch.date ? ` <span class="muted">${esc(day(r.epoch.date))}</span>` : ''}</div>
            <div class="muted small">sur ${T1(r.image)} · ${esc(edit ? 'corrigée à la main' : sg.name || sg.method || 'segmentation')} · calculée le ${esc(day(a.date))}${!r.onRef ? ' · <span class="warn">sans passage vers la référence actuelle</span>' : ''}</div></div>
          ${r.service ? '<span class="chip on" title="coupes, régions des plots, MNI, planification">en service</span>' : `<button class="mini-btn anl-eye${shown.has(a.id) ? ' on' : ''}" data-a="eye" title="afficher ses surfaces piales dans la vue 3D, à côté de l’anatomie en service"${r.onRef ? '' : ' disabled'}>${shown.has(a.id) ? '◉ 3D' : '○ 3D'}</button>`}
          <button class="mini-btn" data-a="more" title="mettre en service, corriger, époque et date, retirer">⋯</button></div>`;
      };
      return `<div class="anl">${
        o.rows === false
          ? ''
          : `<div class="anl-head"><b>Anatomies du dossier</b> <span class="muted small">une par T1 et par époque ; une seule en service</span></div>
        ${rows.length ? rows.map(line).join('') : '<div class="hint small">Aucune anatomie calculée.</div>'}`
      }
        ${
          srcs.length > 1
            ? `<div class="anl-foot"><select class="anl-src" title="T1 d’une autre époque (recalé sur la référence) : son anatomie est gardée à côté de celle en service">${srcs
                .filter(im => im.id !== (ref && ref.id))
                .map(
                  im =>
                    `<option value="${esc(im.id)}">${esc(im.label || S.modalityText(im))}${im.date ? ' · ' + esc(day(im.date)) : ''}</option>`
                )
                .join(
                  ''
                )}</select><button class="mini-btn" data-a="excl" title="cavité, malformation : région exclue de la segmentation de CE T1 seulement (aimant au signal de ce T1)">✎ région à exclure sur ce T1…</button><button class="mini-btn" data-a="other">Calculer l’anatomie de ce T1</button></div>`
            : ''
        }</div>`;
    },
    anatLibBind(box) {
      const d = this.dossier,
        host = box.querySelector('.anl');
      if (!host) return;
      host.querySelectorAll('.anl-row').forEach(row => {
        const id = row.dataset.id,
          an = S.anatomyById(d, id);
        if (!an) return;
        const eye = row.querySelector('[data-a=eye]');
        if (eye)
          eye.onclick = () => {
            this.anatShowToggle(id);
            this.renderAnatCard();
          };
        row.querySelector('[data-a=more]').onclick = e => {
          const r = e.currentTarget.getBoundingClientRect();
          this.anatLibMenu(an, r.left, r.bottom + 4);
        };
      });
      const o = host.querySelector('[data-a=other]');
      if (o)
        o.onclick = () => {
          const id = host.querySelector('.anl-src').value;
          if (id) this.computeAnatomy({ imagingId: id, service: false });
        };
      const x = host.querySelector('[data-a=excl]');
      if (x)
        x.onclick = () => {
          const id = host.querySelector('.anl-src').value;
          if (id)
            this.volumeBrush({
              kind: 'exclude',
              magnet: true,
              imagingId: id,
              label: 'région exclue',
              title: 'Région à exclure de la segmentation de ce T1',
              after: () => (this.renderImaging ? this.renderImaging() : null),
            });
        };
    },
    anatLibMenu(an, x, y) {
      const d = this.dossier,
        row = S.anatomyList(d).find(r => r.an === an);
      if (!row) return;
      const shown = this.anatShown().has(an.id);
      this.popupMenu(
        [
          { head: `Anatomie ${an.code || ''} · ${row.epoch.label}` },
          !row.service ? { label: 'Mettre en service', disabled: !row.onRef, run: () => this.anatUse(an) } : null,
          !row.service
            ? {
                label: shown ? 'Masquer dans la vue 3D' : 'Afficher dans la vue 3D',
                disabled: !row.onRef,
                run: () => {
                  this.anatShowToggle(an.id);
                  this.renderAnatCard();
                },
              }
            : null,
          { label: 'Corriger la segmentation…', run: () => this.segEditOpen({ anatomyId: an.id }) },
          { label: 'Époque et date…', run: () => this.anatEpochDialog(an) },
          { sep: true },
          { label: 'Retirer (corbeille)…', danger: true, run: () => this.anatDrop(an) },
        ].filter(Boolean),
        Math.min(x, window.innerWidth - 320),
        y
      );
    },
    /** met en service une anatomie gardée : coupes, régions des plots non figées, MNI et vue 3D passent sur elle */
    async anatUse(an) {
      const d = this.dossier;
      if (this.ui.anatJob) {
        this.toast('Calcul de l’anatomie en cours');
        return;
      }
      if (
        !(await SV.Dialog.ask(
          `Mettre en service l’anatomie ${an.code} (${S.anatomyEpoch(d, an).text}) ?\n\nLes coupes, les régions des plots non figées, le passage vers MNI et la vue 3D du patient passeront sur elle. L’anatomie en service actuelle est gardée.`
        ))
      )
        return;
      let R = null;
      this.edit({ kind: 'anatomy', id: an.id, text: `anatomie ${an.code} mise en service` }, () => {
        R = S.useAnatomy(d, an.id);
      });
      if (!R || !R.ok) {
        this.toast(R ? R.why : 'impossible', 5000);
        return;
      }
      const set = this.anatShown();
      set.delete(an.id);
      d.ui.anatShow = [...set];
      await this.loadPatientAnatomy(d);
      if (this.patientAnat && !(d.anatomy && d.anatomy.mni) && this.mniCompute) {
        try {
          await this.mniCompute({ quiet: true });
        } catch (e) {
          console.warn(e);
        }
      }
      if (this.stampRegions)
        this.edit({ kind: 'anatomy', id: an.id, text: 'régions des plots relues sur l’anatomie en service' }, () => {
          for (const ex of d.explorations) this.stampRegions(ex);
        });
      await this.flushSave();
      this.toast(`Anatomie ${an.code} en service`, 3000);
      if (this.viewerVolumes) this.viewerVolumes().catch(e => console.warn(e));
      if (this.ui.screen === 'imaging') this.renderImaging();
      else this.renderAnatCard();
    },
    async anatDrop(an) {
      const d = this.dossier,
        svc = an === d.anatomy;
      if (
        !(await SV.Dialog.ask(
          `Retirer l’anatomie ${an.code} (${S.anatomyEpoch(d, an).text}) ? Elle va à la corbeille du dossier (restaurable).${svc ? '\n\nC’est l’anatomie en service : le dossier n’en aura plus tant qu’une autre ne sera pas mise en service.' : ''}`
        ))
      )
        return;
      this.edit({ kind: 'anatomy', id: an.id, text: `anatomie ${an.code} retirée` }, () => S.dropAnatomy(d, an.id));
      const set = this.anatShown();
      set.delete(an.id);
      d.ui.anatShow = [...set];
      if (svc) await this.loadPatientAnatomy(d);
      await this.flushSave();
      if (this.viewerVolumes) this.viewerVolumes().catch(e => console.warn(e));
      if (this.ui.screen === 'imaging') this.renderImaging();
      else this.renderAnatCard();
    },
    /** époque d'une anatomie : libellé libre et date (champ de date unique) */
    anatEpochDialog(an) {
      const d = this.dossier,
        ep = S.anatomyEpoch(d, an),
        m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="modal-card" style="max-width:480px"><div class="modal-head"><b>Anatomie ${esc(an.code || '')}</b><button class="close">✕</button></div><div class="modal-body">
        <p class="hint small">L’époque que cette anatomie représente : par exemple « avant lobectomie frontale (enfance) », « au moment de la SEEG », « après complément de résection ». La date est, à défaut, celle du T1.</p>
        <label class="dkb-f">Époque <input class="ae-label" value="${esc(an.epoch || '')}" placeholder="${esc(ep.label)}"></label>
        <label class="dkb-f">Date <input class="ae-date" value="${esc(String(ep.date || '').slice(0, 10))}"></label>
        <div class="modal-foot"><button class="btn primary ok">Enregistrer</button></div></div></div>`;
      document.body.appendChild(m);
      const q = s => m.querySelector(s),
        close = () => m.remove();
      q('.close').onclick = close;
      m.onclick = e => {
        if (e.target === m) close();
      };
      const F = SV.DateField && SV.DateField.upgrade ? SV.DateField.upgrade(q('.ae-date')) : null;
      if (F && F.set) {
        const w = S.whenOf(an, 'epochDate');
        if (w && w.value) F.set(w);
      }
      q('.ok').onclick = () => {
        const label = q('.ae-label').value.trim(),
          w = F && F.get ? F.get() : null;
        this.edit({ kind: 'anatomy', id: an.id, text: `anatomie ${an.code} : époque` }, () => {
          an.epoch = label;
          if (w && w.value) S.setWhen(an, 'epochDate', w);
        });
        close();
        this.flushSave();
        this.renderAnatCard();
        if (this.viewerVolumes) this.viewerVolumes().catch(e => console.warn(e));
      };
    },
  };
  Object.assign(SV.app, M);
})();
