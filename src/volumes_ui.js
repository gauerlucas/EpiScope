/* EpiScope — volumes_ui.js (v3.6.0) : volumes du dossier (cavités, ROI, résections prévues, masques d'exclusion) et pinceau 3D.
 *
 *   - un volume est une image dérivée masque (store.js : S.addVolume, S.volumes, S.isVolume) sur la grille de l'anatomie du
 *     patient (conformée, 1 mm, monde du T1) ou de l'image dont il est tiré ; il est calculé une fois et gardé (versions
 *     successives conservées, suppression par la corbeille, état « validé ») ;
 *   - carte « Volumes » (écran Imagerie, post-traitement) et liste des cavités (écran de l'intervention) : afficher dans les
 *     coupes (calque « Multimodalité »), renommer, valider, exporter en NIfTI ou en GIfTI (surface, marching cubes), → ROI
 *     (centre et rayon équivalent dans la liste des ROI), supprimer ;
 *   - pinceau 3D (« dessiner un volume… ») : on peint dans les coupes de l'application (calques, électrodes, contraste de la
 *     vue d'où l'on vient), grossièrement sur une coupe puis sur une orthogonale ; le volume suit les dessins dans le tissu
 *     segmenté (substance grise et blanche) de l'hémisphère peint, sans LCR ni saut de sillon (contrainte géodésique,
 *     imaging/vol3d.js) ; pinceau et gomme retouchent ensuite le volume (annulable) ; enregistrement comme ROI, résection
 *     prévue ou masque d'exclusion (recalage précis d'une IRM post-opératoire). */
(function (SV) {
  'use strict';
  const S = SV.Store,
    L = SV.Library,
    M4 = SV.Mat4,
    esc = SV.U.esc;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const nf = (x, k) =>
    x == null || !isFinite(x) ? '—' : (+x).toLocaleString(SV.LOC, { maximumFractionDigits: k == null ? 1 : k });
  const KIND_FR = () => S.VOLUME_KINDS;
  const hexRgb = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

  const M = {
    // ================================================================ carte « Volumes »
    /** HTML d'une liste de volumes ; o.kind : filtre ; o.active : id du volume retenu (cavité de l'intervention) */
    volumeListHtml(list, o) {
      o = o || {};
      if (!list.length) return `<div class="hint small">${esc(o.empty || 'Aucun volume.')}</div>`;
      const st0 = this.slvState && this.slvState(),
        shown = new Set((st0 && st0.extraLabs) || []);
      return `<div class="vol-list">${list
        .map(im => {
          const D = im.derived || {},
            ml = D.ml != null ? D.ml : D.volumeMl,
            src = D.from && S.byId(this.dossier.imaging, D.from);
          const sty = S.volumeStyle(im);
          return `<div class="vol-row${o.active === im.id ? ' act' : ''}" data-id="${im.id}"><button class="vol-sw" data-v="style" style="background:${esc(sty.color)};opacity:${Math.max(0.35, sty.opacity)}" title="couleur et opacité (coupes et vue 3D)"></button><div class="vol-t"><b>${esc(im.label || KIND_FR()[D.kind] || 'volume')}</b>${o.active === im.id ? ' <span class="badge">retenue</span>' : ''}${D.validated ? ' <span class="vol-ok" title="validé">✓ validé</span>' : ''}<div class="muted small">${esc(KIND_FR()[D.kind] || '')}${ml != null ? ' · ' + nf(ml) + ' ml' : ''}${D.method ? ' · ' + esc(VOL_METHOD[D.method] || D.method) : ''}${D.regLabel ? ' · ' + esc(D.regLabel) : ''}${src && src !== im ? ' · ' + esc(src.label || src.modality) : ''}${D.date ? ' · ' + esc(String(D.date).slice(0, 10)) : ''}</div></div>
          <span class="spacer"></span>${o.pick ? `<button class="mini-btn" data-v="pick" title="${esc(o.pickTitle || '')}">${esc(o.pick)}</button>` : ''}<button class="mini-btn${shown.has('vol:' + im.id) ? ' on' : ''}" data-v="show" title="${shown.has('vol:' + im.id) ? 'masquer' : 'afficher dans les coupes et la vue 3D (Multimodalité › ROI et volumes)'}">${shown.has('vol:' + im.id) ? '✓ affiché' : 'afficher'}</button><button class="mini-btn${D.validated ? ' on' : ''}" data-v="val" title="${D.validated ? 'retirer la validation' : 'valider ce volume (contrôlé dans les coupes)'}">${D.validated ? '✓' : 'valider'}</button><button class="mini-btn" data-v="more" title="renommer, exporter (NIfTI, GIfTI), → ROI">⋯</button><button class="mini-btn danger" data-v="rm" title="supprimer (corbeille)">✕</button></div>`;
        })
        .join('')}</div>`;
    },
    volumeListBind(box, o) {
      o = o || {};
      const d = this.dossier;
      box.querySelectorAll('.vol-row').forEach(row => {
        const im = S.byId(d.imaging, row.dataset.id);
        if (!im) return;
        row.querySelectorAll('[data-v]').forEach(
          b =>
            (b.onclick = async ev => {
              ev.stopPropagation();
              const a = b.dataset.v;
              if (a === 'pick' && o.onPick) return o.onPick(im);
              if (a === 'style') return this.volumeStylePop(im, b, o.redraw);
              if (a === 'show') {
                const st = this.slvState && this.slvState();
                if (st && (st.extraLabs || []).includes('vol:' + im.id)) {
                  st.extraLabs = st.extraLabs.filter(k => k !== 'vol:' + im.id);
                  if (this.updateImagingLayers) this.updateImagingLayers();
                  if (this.renderImagingBar) this.renderImagingBar();
                } else this.volumeShow(im);
                return o.redraw ? o.redraw() : null;
              }
              if (a === 'val') {
                const v = !im.derived.validated;
                this.edit(
                  { kind: 'imaging', id: im.id, text: v ? 'volume validé' : 'validation du volume retirée' },
                  () => S.setValidated(im.derived, v, L.user)
                );
                return o.redraw ? o.redraw() : null;
              }
              if (a === 'rm') {
                if (!(await SV.Dialog.ask(`Supprimer « ${im.label} » ? Il part à la corbeille (restaurable).`))) return;
                this.edit({ kind: 'imaging', id: im.id, text: 'volume supprimé' }, () => S.remove(d, 'imaging', im.id));
                const st = this.slvState && this.slvState();
                if (st && st.extraLabs) st.extraLabs = st.extraLabs.filter(k => k !== 'vol:' + im.id);
                if (this.updateImagingLayers) this.updateImagingLayers();
                return o.redraw ? o.redraw() : null;
              }
              if (a === 'more') {
                const r = b.getBoundingClientRect();
                this.popupMenu(
                  [
                    { head: im.label },
                    {
                      label: 'Renommer…',
                      run: async () => {
                        const t = await SV.Dialog.askText('Nom du volume', im.label);
                        if (t && t.trim()) {
                          this.edit({ kind: 'imaging', id: im.id, text: 'volume renommé' }, () => {
                            im.label = t.trim();
                          });
                          if (o.redraw) o.redraw();
                        }
                      },
                    },
                    { label: 'Exporter en NIfTI (.nii.gz)', run: () => this.volumeExportNifti(im) },
                    { label: 'Exporter en GIfTI (surface .surf.gii)', run: () => this.volumeExportGifti(im) },
                    { label: '→ ROI (centre et rayon équivalent)', run: () => this.volumeToRoi(im) },
                  ],
                  r.left - 200,
                  r.bottom + 4
                );
              }
            })
        );
      });
    },
    /** carte « Volumes » de l'écran Imagerie : tous les volumes, pinceau 3D */
    renderVolumesCard(box) {
      if (!box) return;
      const d = this.dossier,
        A = this.patientAnat,
        list = S.volumes(d).sort((a, b) => String(b.derived.date || '').localeCompare(String(a.derived.date || '')));
      box.innerHTML = `<div class="card-h vol-h"><span>Volumes</span><span class="spacer"></span><button class="mini-btn primary" data-a="brush"${S.refImaging(d) ? (A && A.segVol ? '' : ' title="sans anatomie : l’aimant suit le signal du T1 (cavité, lésion) ; pinceau et gomme retouchent"') : ' disabled title="ajoutez d’abord le T1 de référence"'}>✎ dessiner un volume…</button></div><div class="muted small vol-hint">cavités, ROI, résections prévues, masques — calculés une fois, gardés</div>${this.volumeListHtml(list, { empty: 'Aucun volume : segmentez une cavité (écran de l’intervention) ou dessinez un volume au pinceau 3D.' })}`;
      this.volumeListBind(box, { redraw: () => this.renderVolumesCard(box) });
      const b = box.querySelector('[data-a=brush]');
      if (b) b.onclick = () => this.volumeBrush({ after: () => this.renderVolumesCard(box) });
    },
    /** régions VEP touchées par un volume (parcellation VEP du patient, grille du T1) → { regions, extent, rows } (store.js :
     *  regionsFromOverlap) ; null sans anatomie du patient */
    async volumeRegions(im) {
      const A = this.patientAnat;
      if (!A || !A.vepVol || !im) return null;
      const vol = await this.imagingVolume(im),
        G = A.vepVol;
      const T = im.coreg && im.coreg.T ? M4.from(im.coreg.T) : M4.identity(),
        Mv = M4.mul(M4.inv(M4.from(Array.from(G.affine))), M4.mul(T, M4.from(Array.from(vol.affine)))),
        [gx, gy, gz] = G.dims,
        [nx, ny] = vol.dims;
      const C = this._vepTot || (this._vepTot = new WeakMap());
      let tot = C.get(G);
      if (!tot) {
        tot = {};
        for (let t = 0; t < G.data.length; t++) {
          const l = G.data[t];
          if (l >= 1 && l <= 162) tot[l] = (tot[l] || 0) + 1;
        }
        C.set(G, tot);
      }
      const pv = (vol.pixdim || [1, 1, 1]).slice(0, 3).reduce((a, b) => a * Math.abs(b || 1), 1),
        pg = (G.pixdim || [1, 1, 1]).slice(0, 3).reduce((a, b) => a * Math.abs(b || 1), 1),
        w = pv / pg,
        inside = {};
      for (let t = 0; t < vol.data.length; t++) {
        if (!(vol.data[t] > 0)) continue;
        const i = t % nx,
          j = Math.floor(t / nx) % ny,
          k = Math.floor(t / (nx * ny)),
          q = M4.apply(Mv, i, j, k),
          a = Math.round(q[0]),
          b = Math.round(q[1]),
          c = Math.round(q[2]);
        if (a < 0 || b < 0 || c < 0 || a >= gx || b >= gy || c >= gz) continue;
        const l = G.data[a + gx * (b + gy * c)];
        if (l >= 1 && l <= 162) inside[l] = (inside[l] || 0) + w;
      }
      return S.regionsFromOverlap(tot, inside, { voxMl: pg / 1000 });
    },
    /** couleur (palette des ROI) et opacité d'un volume, appliquées aux coupes et à la vue 3D */
    volumeStylePop(im, anchor, redraw) {
      document.querySelectorAll('.vol-pop').forEach(e => e.remove());
      const sty = S.volumeStyle(im),
        COLS = SV.ROI_COLORS || ['#ff5ad1', '#4cc9f0', '#7bd389', '#ffcf4a', '#ff7a45', '#b18cff'];
      const pop = h(
        'div',
        'vol-pop',
        `<div class="small"><b>${esc(im.label)}</b></div><div class="roi-cols">${COLS.concat(['#ffffff'])
          .map(
            c =>
              `<button data-c="${c}" class="${sty.color === c ? 'on' : ''}" style="background:${c}" title="${c}"></button>`
          )
          .join(
            ''
          )}</div><label class="small">opacité <input type="range" min="10" max="100" value="${Math.round(sty.opacity * 100)}"> <span class="vp-o">${Math.round(sty.opacity * 100)} %</span></label>`
      );
      document.body.appendChild(pop);
      const r = anchor.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(innerWidth - 240, r.left)) + 'px';
      pop.style.top = r.bottom + 6 + 'px';
      const live = () => {
        const st2 = S.volumeStyle(im),
          c = hexRgb(st2.color),
          S3 = this.slices,
          Lr = S3 && (S3.layers || []).find(x => x.id === 'xl:vol:' + im.id);
        if (Lr) S3.updateLayer(Lr.id, { lut: new Map([[1, [c[0], c[1], c[2], st2.opacity]]]) });
        this.viewerVolumes().catch(e => console.warn(e));
        anchor.style.background = st2.color;
        anchor.style.opacity = Math.max(0.35, st2.opacity);
      };
      pop.querySelectorAll('[data-c]').forEach(
        b =>
          (b.onclick = () => {
            this.edit({ kind: 'imaging', id: im.id, text: 'couleur du volume' }, () =>
              S.setVolumeStyle(im, { color: b.dataset.c })
            );
            pop.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b));
            live();
          })
      );
      const rg = pop.querySelector('input');
      rg.oninput = () => {
        this.edit({}, () => S.setVolumeStyle(im, { opacity: +rg.value / 100 }));
        pop.querySelector('.vp-o').textContent = rg.value + ' %';
        live();
      };
      rg.onchange = () =>
        this.edit({ kind: 'imaging', id: im.id, text: 'opacité du volume' }, () =>
          S.setVolumeStyle(im, { opacity: +rg.value / 100 })
        );
      const off = e => {
        if (!pop.contains(e.target) && e.target !== anchor) {
          pop.remove();
          document.removeEventListener('pointerdown', off, true);
          if (redraw) redraw();
        }
      };
      setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
      return pop;
    },
    /** affiche un volume dans les coupes : calque « vol:<id> » coché */
    volumeShow(im) {
      const st = this.slvState && this.slvState();
      if (!st) {
        this.toast('Ouvrez des coupes (Imagerie) pour afficher le volume.', 3000);
        return;
      }
      const s = new Set(st.extraLabs || []);
      s.add('vol:' + im.id);
      st.extraLabs = [...s];
      if (this.updateImagingLayers) this.updateImagingLayers();
      if (this.renderImagingBar) this.renderImagingBar();
      this.toast(`« ${im.label} » affiché dans les coupes et la vue 3D (Multimodalité ▾ › ROI et volumes)`, 2500);
    },
    async volumeExportNifti(im) {
      const u8 = await L.readFile(this.dossier, im.file);
      this.download(`${slug(im.label)}.nii.gz`, u8, 'application/gzip');
    },
    /** surface du volume (marching cubes sur le masque lissé), coordonnées du T1 (monde du patient) */
    async volumeExportGifti(im) {
      const vol = await this.imagingVolume(im),
        T = im.coreg && im.coreg.T ? M4.from(im.coreg.T) : M4.identity(),
        A = M4.mul(T, M4.from(Array.from(vol.affine)));
      const f = SV.Vol3D.blur(
          Float32Array.from(vol.data, v => (v > 0 ? 1 : 0)),
          vol.dims,
          0.8
        ),
        mesh = SV.Mesh.marchingCubes(f, vol.dims, 0.5, Array.from(A));
      if (!mesh || !mesh.faces || !mesh.faces.length) {
        this.toast('Volume vide : rien à exporter', 3000);
        return;
      }
      const g = await SV.Mesh.toGifti({ pos: mesh.pos, faces: mesh.faces }, { kind: 'surface' }),
        name = String(im.file || '').replace(/\.nii(\.gz)?$/, '') + '.surf.gii'; // à côté du volume
      try {
        await L.writeFile(this.dossier, name, g);
      } catch (e) {
        console.warn(e);
      }
      this.download(name.split('/').pop(), g, 'application/xml');
      this.toast('Surface GIfTI exportée (coordonnées du T1 du patient)', 3500);
    },
    /** ROI de la liste (sphère équivalente au centre du volume) liée au volume */
    async volumeToRoi(im) {
      const vol = await this.imagingVolume(im),
        T = im.coreg && im.coreg.T ? M4.from(im.coreg.T) : M4.identity(),
        A = M4.mul(T, M4.from(Array.from(vol.affine))),
        [nx, ny] = vol.dims;
      let n = 0,
        sx = 0,
        sy = 0,
        sz = 0;
      for (let t = 0; t < vol.data.length; t++)
        if (vol.data[t] > 0) {
          const i = t % nx,
            j = Math.floor(t / nx) % ny,
            k = Math.floor(t / (nx * ny));
          sx += i;
          sy += j;
          sz += k;
          n++;
        }
      if (!n) {
        this.toast('Volume vide', 2500);
        return;
      }
      const c = M4.apply(A, sx / n, sy / n, sz / n),
        ml = SV.Vol3D.ml(vol.data, vol.pixdim || [1, 1, 1]),
        r = Math.cbrt((3 * ml * 1000) / (4 * Math.PI));
      const roi = this.edit({ kind: 'roi', text: 'ROI tirée d’un volume', log: false }, () => {
        const x = S.addRoi(this.dossier, {
          kind: 'sphere',
          p: c.map(v => +v.toFixed(1)),
          r: +r.toFixed(1),
          label: im.label,
          color: im.derived.color || '#ff5ad1',
          volumeId: im.id,
          notes: `volume ${nf(ml)} ml (sphère de même volume, centrée sur le volume)`,
        });
        S.log(this.dossier, 'edit', 'roi', x.id, 'ROI tirée d’un volume', L.user);
        return x;
      });
      this.toast(`ROI « ${roi.label} » ajoutée (rayon équivalent ${nf(r)} mm)`, 3500);
    },
    /** calque des coupes pour un volume (Multimodalité) ; tpl : gabarit MNI (affine patient → gabarit) */
    async volumeLayer(im, tpl, opacity) {
      let vol;
      try {
        vol = await this.imagingVolume(im);
      } catch (e) {
        return null;
      }
      const T = this.extraT ? this.extraT(im, tpl) : null;
      if (tpl && !T) return null;
      const sty = S.volumeStyle(im),
        c = hexRgb(sty.color);
      return {
        id: 'xl:vol:' + im.id,
        name: im.label,
        vol,
        T,
        kind: 'labels',
        lut: new Map([[1, [c[0], c[1], c[2], sty.opacity]]]),
        opacity: opacity == null ? 1 : opacity,
        names: v => (v ? im.label : ''),
      };
    },

    // ================================================================ vue 3D
    /** surface d'un volume (marching cubes sur le masque lissé, dans sa boîte), monde du T1 de référence ; gardée en cache */
    async volumeSurface(im) {
      this._volSurf = this._volSurf || new Map();
      const c = this._volSurf.get(im.id);
      if (c && c.file === im.file) return c;
      const vol = await this.imagingVolume(im),
        T = im.coreg && im.coreg.T ? M4.from(im.coreg.T) : M4.identity(),
        m = Uint8Array.from(vol.data, v => (v > 0 ? 1 : 0)),
        bb = SV.Vol3D.bbox(m, vol.dims);
      if (!bb) return null;
      const lo = bb.lo.map(v => Math.max(0, v - 3)),
        hi = bb.hi.map((v, k) => Math.min(vol.dims[k] - 1, v + 3)),
        sd = [0, 1, 2].map(k => hi[k] - lo[k] + 1),
        sub = new Float32Array(sd[0] * sd[1] * sd[2]),
        [nx, ny] = vol.dims;
      for (let k = 0; k < sd[2]; k++)
        for (let j = 0; j < sd[1]; j++)
          for (let i = 0; i < sd[0]; i++)
            sub[i + sd[0] * (j + sd[1] * k)] = m[i + lo[0] + nx * (j + lo[1] + ny * (k + lo[2]))];
      const A = M4.mul(
        T,
        M4.mul(M4.from(Array.from(vol.affine)), M4.from([1, 0, 0, lo[0], 0, 1, 0, lo[1], 0, 0, 1, lo[2], 0, 0, 0, 1]))
      );
      const mesh = SV.Mesh.marchingCubes(SV.Vol3D.blur(sub, sd, 0.8), sd, 0.5, Array.from(A));
      if (!mesh || !mesh.faces || !mesh.faces.length) return null;
      const r = {
        file: im.file,
        pos: Float32Array.from(mesh.pos),
        faces: Uint32Array.from(mesh.faces),
        view: new Map(),
      };
      this._volSurf.set(im.id, r);
      return r;
    },
    /** volumes affichés dans les coupes (calques « vol:<id> » de Multimodalité) : aussi dans la vue 3D, comme les ROI annotées */
    async viewerVolumes() {
      const V3 = this.viewer,
        d = this.dossier;
      if (!V3 || !V3.setVolumes || !d) return;
      const st = this.slvState && this.slvState(),
        ids = ((st && st.extraLabs) || []).filter(k => k.startsWith('vol:')).map(k => k.slice(4)),
        tok = (this._vvTok = (this._vvTok || 0) + 1),
        out = [];
      // ligne v4 : anatomies gardées affichées à côté de celle en service (surfaces piales, couleur propre)
      let anat = [];
      try {
        anat = this.anatLibVolumes ? await this.anatLibVolumes() : [];
      } catch (e) {
        console.warn(e);
      }
      if (tok !== this._vvTok) return;
      if (!this.patientAnat || (st && st.showRois === false)) {
        V3.setVolumes(anat);
        return;
      }
      out.push(...anat);
      for (const id of ids) {
        const im = S.byId(d.imaging, id);
        if (!im || !S.isVolume(im)) continue;
        let sf = null;
        try {
          sf = await this.volumeSurface(im);
        } catch (e) {
          console.warn(e);
        }
        if (tok !== this._vvTok) return;
        if (!sf) continue;
        const key = this.anatMode + ':' + (this.anatMode === 'patient' ? 'p' : 't');
        let pv = sf.view.get(key);
        if (!pv) {
          pv = new Float32Array(sf.pos.length);
          for (let t = 0; t < pv.length; t += 3) {
            const q = this.worldToView([sf.pos[t], sf.pos[t + 1], sf.pos[t + 2]]);
            if (!q) {
              pv = null;
              break;
            }
            pv[t] = q[0];
            pv[t + 1] = q[1];
            pv[t + 2] = q[2];
          }
          if (!pv) continue;
          sf.view.set(key, pv);
        }
        const sty = S.volumeStyle(im);
        out.push({
          id: id + ':' + key,
          pos: pv,
          faces: sf.faces,
          color: sty.color,
          opacity: sty.opacity,
          label: im.label,
        });
      }
      V3.setVolumes(out);
    },

    // ================================================================ masques d'exclusion (masquage de la fonction de coût)
    /** volumes exclus des recalages fondés sur l'intensité (lésions étendues peintes au pinceau, cavités) : masques d'exclusion
     *  du dossier dont derived.useExclude n'est pas faux ; o.extra : volumes en plus (cavité grossière d'un enchaînement) */
    exclusionVolumes(o) {
      o = o || {};
      const ref = S.refImaging(this.dossier),
        L0 = S.volumes(this.dossier, 'exclude').filter(
          im => im.derived.useExclude !== false && (!o.on || (im.derived.from || (ref && ref.id)) === o.on)
        );
      return L0.concat((o.extra || []).filter(x => x && !L0.includes(x)));
    },
    /** réunion des masques d'exclusion rééchantillonnée (plus proche voisin) sur une grille { dims, affine } ; dilatation r
     *  voxels ; null s'il n'y en a pas */
    async exclusionUnion(grid, r, o) {
      const L0 = this.exclusionVolumes(o);
      if (!L0.length) return null;
      const [nx, ny, nz] = grid.dims,
        out = new Uint8Array(nx * ny * nz);
      let n = 0;
      for (const im of L0) {
        let v;
        try {
          v = await this.imagingVolume(im);
        } catch (e) {
          continue;
        }
        const T = im.coreg && im.coreg.T ? M4.from(im.coreg.T) : null;
        const R = SV.Vol.resample(
          v,
          { dims: grid.dims, affine: M4.from(Array.from(grid.affine)) },
          T,
          'nearest',
          Uint8Array
        );
        for (let t = 0; t < out.length; t++)
          if (R.data[t] > 0) {
            if (!out[t]) n++;
            out[t] = 1;
          }
      }
      if (!n) return null;
      const data = r ? SV.Vol3D.dilate(out, grid.dims, r) : out;
      return { dims: grid.dims.slice(0, 3), affine: Array.from(grid.affine), data, n, names: L0.map(x => x.label) };
    },
    // ================================================================ pinceau 3D
    /** pinceau 3D ; o = { kind, label, title, after(im) }.
     *  On peint dans les coupes de l'application elles-mêmes (fenêtre avec un panneau de coupes complet : image de base,
     *  superpositions, calques, électrodes, contraste et zoom de la vue d'où l'on vient — contexte « brush » —, rendu
     *  interpolé, redressement AC-PC ; SV.Slices.setPaint). Grille de travail : 1 mm, alignée sur le repère des coupes, boîte
     *  du cerveau. Contrainte anatomique : tissu segmenté (substance grise des régions VEP et substance blanche) de
     *  l'hémisphère du trait — le LCR et les sillons restent dehors —, puis contrainte géodésique (Vol3D.geoConstrain : le
     *  volume ne saute pas un sillon vers le lobe voisin). Le dessin d'une coupe se voit en trait épais sur les coupes
     *  orthogonales. Après le calcul, pinceau et gomme retouchent le volume lui-même (cible « volume ») ; tout s'annule. */
    async volumeBrush(o) {
      o = o || {};
      const d = this.dossier,
        A = this.patientAnat,
        ref = S.refImaging(d);
      if (!ref) {
        this.toast('Pas d’image de référence', 3000);
        return;
      }
      // 4.0 : sans anatomie (T1 post-opératoire, grosse malformation, avant toute segmentation), le pinceau marche quand même :
      // grille sur la tête du T1, pas de contrainte de tissu, et l'aimant suit le signal de l'image
      const noAnat = !A || !A.segVol || !A.vepVol || !!(o.imagingId && o.imagingId !== ref.id); // autre T1 : l'anatomie en service n'est pas la sienne
      if (document.querySelector('.vb-dlg.vb2')) return;
      // vue d'où l'on vient (remontée à la fermeture) ; ses réglages sont repris par le contexte « brush »
      const prev = {
        host: this._ipHost,
        key: this._slvForce && this._slvForceHost && this._slvForceHost.isConnected ? this._slvForce : null,
      };
      const SVw = (d.sliceViews = d.sliceViews || {}),
        src = (this._slvKey && this._slvKey !== 'brush' && SVw[this._slvKey]) || SVw.imaging || null;
      const cp = src ? JSON.parse(JSON.stringify(src)) : this.slvDefault('imaging');
      delete cp.elec;
      delete cp.elecK;
      delete cp.pair;
      cp.mode = 'cursor';
      SVw.brush = cp;
      const P = {
        r: 6,
        tool: o.magnet || noAnat ? 'magnet' : 'paint',
        tol: 2.5,
        reach: 25,
        magSign: 1,
        usedMagnet: false,
        target: 'planes',
        masks: {},
        vol: null,
        edited: false,
        stale: false,
        kind: o.kind || 'roi',
        label: o.label || '',
        st: null,
        undo: [],
      };
      const box = h(
        'div',
        'vb-dlg vb2',
        `<div class="vb-card"><div class="vb-head"><b>${esc(o.title || 'Dessiner un volume (pinceau 3D)')}</b><span class="muted small">${noAnat ? 'aimant : cliquez dans la région (par exemple une cavité pleine de LCR), puis sur ses bords (liseré gliotique) — le volume suit le signal semblable autour du clic ; pinceau et gomme retouchent' : 'aimant : cliquez dans la région, le volume suit le signal semblable autour du clic ; ou peignez-la sur deux coupes orthogonales (le volume suit alors la substance grise et blanche de l’hémisphère peint, sans saut de sillon) ; pinceau et gomme retouchent le volume'}</span><span class="spacer"></span><button class="mini-btn" data-a="x" title="fermer (Échap)">✕</button></div>
        <div class="vb-body"><div class="vb-ip"></div><div class="vb-side">
          <div class="vb-grp"><span class="seg vb-tool"><button data-t="magnet" title="aimant : un clic ajoute le signal semblable autour du point cliqué (croissance de région bornée par la portée)">🧲 aimant</button><button data-t="paint">✎ pinceau</button><button data-t="erase">gomme</button><button data-t="cursor" title="clic : déplacer le curseur des coupes">✥ curseur</button></span></div>
          <label class="vb-grp">rayon <input type="range" class="vb-r" min="1" max="20" value="${P.r}"> <span class="vb-rv"></span> mm</label>
          <div class="vb-grp vb-mag"><span class="seg"><button data-ms="1" title="le clic ajoute la région semblable au volume">ajoute</button><button data-ms="-1" title="le clic retire la région semblable du volume">retire</button></span>
            <label title="écart de signal admis autour de celui du clic (en écarts robustes) : plus haut, l'aimant prend plus large">tolérance <input type="range" class="vb-tol" min="1" max="5" step="0.25" value="${P.tol}"> <span class="vb-tolv"></span></label>
            <label title="distance maximale atteinte depuis le clic, le long du signal semblable : empêche de déborder">portée <input type="range" class="vb-reach" min="5" max="80" step="1" value="${P.reach}"> <span class="vb-reachv"></span> mm</label></div>
          <div class="vb-grp"><button class="mini-btn" data-a="holes" title="combler les trous du volume et réunir les bords proches (fermeture d’1 mm)">combler les trous</button></div>
          <div class="vb-grp vb-target"><span class="muted small">le pinceau modifie</span><span class="seg"><button data-tg="planes" title="les dessins des coupes (le volume est recalculé d’après eux)">les dessins</button><button data-tg="vol" title="le volume calculé, directement">le volume</button></span></div>
          <div class="vb-grp"><button class="mini-btn" data-a="undo" title="annuler le dernier trait (Ctrl+Z)">↶ annuler</button><button class="mini-btn" data-a="clear" title="effacer dessins et volume">tout effacer</button></div>
          <div class="vb-st small"></div>
          <button class="primary" data-a="calc">Calculer le volume</button>
          <div class="vb-res small muted"></div>
          <div class="vb-save"><select class="vb-kind">${Object.entries(KIND_FR())
            .map(([k, l]) => `<option value="${k}"${k === P.kind ? ' selected' : ''}>${esc(l)}</option>`)
            .join(
              ''
            )}</select><input class="vb-name" placeholder="nom du volume" value="${esc(P.label)}"><button class="primary" data-a="save" disabled>Enregistrer</button></div>
          <div class="muted small vb-help">clic gauche : peindre · molette : coupe suivante · clic droit : déplacer la vue · Ctrl + molette : zoom · Maj + glisser : contraste · Ctrl+Z : annuler</div>
        </div></div></div>`
      );
      document.body.appendChild(box);
      const q = s0 => box.querySelector(s0);
      const busy = this.toast ? this.toast('Préparation du pinceau 3D…', 2500) : null;
      // ligne v4 : volume dessiné sur un autre T1 que la référence (autre époque : cavité d'une chirurgie plus récente…) — ce T1 en
      // fond des coupes et pour l'aimant ; le volume reste écrit dans le monde de la référence, noté « dessiné sur » ce T1
      const sigIm = (o.imagingId && S.byId(d.imaging, o.imagingId)) || ref,
        sigMap = sigIm !== ref ? S.referenceMap(d, sigIm, ref) : null;
      if (sigIm !== ref && !sigMap) {
        box.remove();
        delete SVw.brush;
        this.toast('Recalez d’abord ce T1 sur la référence', 4000);
        return;
      }
      SVw.brush.base = sigIm !== ref ? sigIm.id : null;
      if (this._slvKey === 'brush' && this.ui.slv) this.ui.slv.base = SVw.brush.base;
      let S3 = null;
      try {
        S3 = await this.mountImagingPanel(q('.vb-ip'), { key: 'brush' });
      } catch (e) {
        console.warn(e);
      }
      if (!S3 || !box.isConnected) {
        if (box.isConnected) box.remove();
        delete SVw.brush;
        if (prev.host && prev.host.isConnected)
          await this.mountImagingPanel(prev.host, prev.key ? { key: prev.key } : undefined);
        this.toast('Coupes indisponibles', 3000);
        return;
      }
      // grille : repère des coupes (redressé sur AC-PC le cas échéant), 1 mm, boîte du cerveau (étiquettes de l'anatomie) + 12 mm
      const al = S3.align,
        E3 = al
          ? [al.ex, al.ey, al.ez]
          : [
              [1, 0, 0],
              [0, 1, 0],
              [0, 0, 1],
            ];
      let refVol = null;
      try {
        refVol = await this.imagingVolume(ref);
      } catch (e) {
        console.warn(e);
      }
      if (noAnat && !refVol) {
        box.remove();
        this.toast('Image de référence illisible', 3000);
        return;
      }
      let hmax = 0;
      if (noAnat) for (let t = 0; t < refVol.data.length; t += 5) if (refVol.data[t] > hmax) hmax = refVol.data[t];
      const Gv = noAnat ? refVol : A.vepVol,
        ga = M4.from(Array.from(Gv.affine)),
        [gx, gy, gz] = Gv.dims,
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        gThr = noAnat ? 0.12 * hmax : 0;
      for (let k = 0; k < gz; k += 2)
        for (let j = 0; j < gy; j += 2)
          for (let i = 0; i < gx; i += 2) {
            if (!(Gv.data[i + gx * (j + gy * k)] > gThr)) continue;
            const w = M4.apply(ga, i, j, k);
            for (let c = 0; c < 3; c++) {
              const v = w[0] * E3[c][0] + w[1] * E3[c][1] + w[2] * E3[c][2];
              if (v < lo[c]) lo[c] = v;
              if (v > hi[c]) hi[c] = v;
            }
          }
      if (!(hi[0] > lo[0])) {
        this.toast('Anatomie vide', 3000);
        return;
      }
      const sp = 1,
        mg = noAnat ? 4 : 12,
        dims = [0, 1, 2].map(c => Math.ceil((hi[c] - lo[c] + 2 * mg) / sp) + 1),
        [nx, ny, nz] = dims,
        n = nx * ny * nz,
        O = [0, 1, 2].map(c => lo[c] - mg);
      const Ow = [0, 1, 2].map(r => O[0] * E3[0][r] + O[1] * E3[1][r] + O[2] * E3[2][r]);
      const aff = M4.from([
          E3[0][0] * sp,
          E3[1][0] * sp,
          E3[2][0] * sp,
          Ow[0],
          E3[0][1] * sp,
          E3[1][1] * sp,
          E3[2][1] * sp,
          Ow[1],
          E3[0][2] * sp,
          E3[1][2] * sp,
          E3[2][2] * sp,
          Ow[2],
          0,
          0,
          0,
          1,
        ]),
        px = [sp, sp, sp],
        inv = M4.inv(aff);
      const lab = noAnat ? null : SV.Vol.resample(Gv, { dims, affine: aff }, null, 'nearest', Uint8Array);
      // signal du T1 de référence sur la grille (aimant)
      let sigVol = refVol;
      if (sigIm !== ref) {
        try {
          sigVol = await this.imagingVolume(sigIm);
        } catch (e) {
          console.warn(e);
          sigVol = null;
        }
      }
      const sig = sigVol
        ? SV.Vol.resample(
            sigVol,
            { dims, affine: aff },
            sigIm !== ref ? M4.from(sigMap.M) : null,
            'linear',
            Float32Array
          ).data
        : null;
      // tissu par hémisphère : régions VEP 1–162 (côté de l'atlas) et substance blanche 200 (côté d'après l'abscisse MNI) ; le
      // LCR (201) et le reste (202) sont exclus, les sillons ne sont pas comblés
      const hemiOf = this.atlas.hemiOf || {},
        T2 = A && A.toTemplate ? Array.from(A.toTemplate) : null,
        tissue = { L: new Uint8Array(n), R: new Uint8Array(n) };
      if (noAnat) {
        tissue.L.fill(1);
        tissue.R.fill(1);
      } else
        for (let k = 0; k < nz; k++)
          for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
              const t = i + nx * (j + ny * k),
                v = lab.data[t];
              if (!((v >= 1 && v <= 162) || v === 200)) continue;
              let sd = v <= 162 ? hemiOf[v] : null;
              if (!sd) {
                const w = M4.apply(aff, i, j, k),
                  mx = T2 ? T2[0] * w[0] + T2[1] * w[1] + T2[2] * w[2] + T2[3] : w[0];
                sd = mx < 0 ? 'L' : 'R';
              }
              if (sd === 'L') tissue.L[t] = 1;
              else if (sd === 'R') tissue.R[t] = 1;
            }
      if (busy && busy.remove) busy.remove();
      // calque des coupes : bit 1 = dessin, bit 2 = volume calculé
      const disp = new Uint8Array(n),
        AXN = ['i', 'j', 'k'];
      this._brushLayer = {
        id: 'brush',
        name: 'pinceau 3D',
        vol: { dims, pixdim: px, affine: aff, data: disp },
        T: null,
        kind: 'labels',
        lut: new Map([
          [1, [255, 60, 210, 0.62]],
          [2, [255, 140, 40, 0.5]],
          [3, [255, 60, 210, 0.72]],
        ]),
        opacity: 1,
        names: v => (v & 1 ? 'dessin du pinceau' : 'volume calculé'),
      };
      await this.updateImagingLayers();
      const toG = p => M4.apply(inv, p[0], p[1], p[2]);
      // axe de la grille normal à une vue (vues orthogonales du repère des coupes ; -1 pour une vue oblique)
      const paneAxis = i => {
        const F = S3._frame(i, 1, 1),
          N = F && F.N;
        if (!N || S3.oblique) return -1;
        let best = -1,
          bv = 0;
        for (let c = 0; c < 3; c++) {
          const v = Math.abs(N[0] * E3[c][0] + N[1] * E3[c][1] + N[2] * E3[c][2]);
          if (v > bv) {
            bv = v;
            best = c;
          }
        }
        return bv > 0.99 ? best : -1;
      };
      const planeUV = (c, g) => (c === 2 ? [g[0], g[1]] : c === 1 ? [g[0], g[2]] : [g[1], g[2]]);
      const at3 = (c, index, a, b) =>
        c === 2 ? a + nx * (b + ny * index) : c === 1 ? a + nx * (index + ny * b) : index + nx * (a + ny * b);
      const maskOf = (c, index, make) => {
        const k = AXN[c] + ':' + index;
        if (!P.masks[k] && make) {
          const [w, hh] = SV.Vol3D.planeSize(AXN[c], dims);
          P.masks[k] = { axis: AXN[c], c, index, w, hh, mask: new Uint8Array(w * hh), side: {}, n: 0 };
        }
        return P.masks[k];
      };
      const syncPlane = mk => {
        let cnt = 0;
        for (let b = 0; b < mk.hh; b++)
          for (let a = 0; a < mk.w; a++) {
            const on = mk.mask[a + mk.w * b],
              t = at3(mk.c, mk.index, a, b);
            if (on) cnt++;
            disp[t] = (disp[t] & 2) | (on ? 1 : 0);
          }
        mk.n = cnt;
      };
      const syncVol = () => {
        for (let t = 0; t < n; t++) disp[t] = (disp[t] & 1) | (P.vol && P.vol[t] ? 2 : 0);
      };
      const sidesUsed = () => {
        const s0 = new Set();
        for (const m of Object.values(P.masks)) if (m.n) for (const k of Object.keys(m.side || {})) s0.add(k);
        return s0;
      };
      const ml = () => (P.vol ? SV.Vol3D.ml(P.vol, px) : 0);
      // un trait : disques le long du geste (pas de trou si la souris va vite) ; hémisphère majoritaire sous le pinceau
      const dab = (St, uv) => {
        const from = St.last || uv,
          L0 = Math.hypot(uv[0] - from[0], uv[1] - from[1]),
          steps = Math.max(1, Math.ceil(L0 / Math.max(0.5, P.r / 2)));
        for (let k = 0; k <= steps; k++) {
          const f = k / steps;
          SV.Vol3D.paint(
            St.raw,
            St.w,
            St.hh,
            from[0] + (uv[0] - from[0]) * f,
            from[1] + (uv[1] - from[1]) * f,
            P.r / sp,
            1
          );
        }
        St.last = uv;
      };
      const sideOf = St => {
        let nL = 0,
          nR = 0;
        for (let t = 0; t < St.raw.length; t++)
          if (St.raw[t]) {
            nL += St.wL[t];
            nR += St.wR[t];
          }
        return nR > nL ? 'R' : 'L';
      };
      const applyStroke = St => {
        if (St.mode === 'plane') {
          const M2 = St.mk.mask;
          if (St.erase) {
            for (let t = 0; t < M2.length; t++) M2[t] = St.base[t] && !St.raw[t] ? 1 : 0;
          } else {
            St.side = sideOf(St);
            const wS = St.side === 'R' ? St.wR : St.wL;
            for (let t = 0; t < M2.length; t++) M2[t] = St.base[t] || (St.raw[t] && wS[t]) ? 1 : 0;
          }
          syncPlane(St.mk);
        } else {
          const side = St.erase ? null : sideOf(St),
            wS = side === 'R' ? St.wR : St.wL;
          for (let b = 0; b < St.hh; b++)
            for (let a = 0; a < St.w; a++) {
              const t2 = a + St.w * b;
              if (!St.raw[t2]) continue;
              const t = at3(St.c, St.index, a, b),
                cur = P.vol[t];
              if (St.erase ? cur : !cur && wS[t2]) {
                if (!St.changed.has(t)) St.changed.set(t, cur);
                P.vol[t] = St.erase ? 0 : 1;
                disp[t] = (disp[t] & 1) | (P.vol[t] ? 2 : 0);
              }
            }
        }
        S3.draw();
      };
      const onPaint = (ph, p, key, i) => {
        if (P.tool === 'magnet') {
          if (ph === 'start') magnetAt(p, i);
          return;
        }
        if (ph === 'start') {
          const c = paneAxis(i);
          if (c < 0) {
            this.toast('Peignez sur une coupe axiale, coronale ou sagittale (pas sur une vue oblique).', 3000);
            return;
          }
          const index = Math.round(toG(S3.cursor)[c]);
          if (index < 0 || index >= dims[c]) return;
          const [w, hh] = SV.Vol3D.planeSize(AXN[c], dims),
            erase = P.tool === 'erase';
          const base = {
            c,
            index,
            w,
            hh,
            raw: new Uint8Array(w * hh),
            erase,
            last: null,
            wL: SV.Vol3D.slice(tissue.L, dims, AXN[c], index),
            wR: SV.Vol3D.slice(tissue.R, dims, AXN[c], index),
          };
          if (P.target === 'vol' && P.vol) P.st = Object.assign(base, { mode: 'vol', changed: new Map() });
          else {
            const mk = maskOf(c, index, true);
            P.st = Object.assign(base, { mode: 'plane', mk, base: Uint8Array.from(mk.mask) });
          }
        }
        const St = P.st;
        if (!St) return;
        dab(St, planeUV(St.c, toG(p)));
        applyStroke(St);
        if (ph === 'end') finish(St);
      };
      // aimant : graines = disque du pinceau sur la coupe cliquée ; croissance 3D dans le signal semblable, bornée par la portée
      const magnetAt = (p, i) => {
        if (!sig) {
          this.toast('Signal de l’image indisponible', 3000);
          return;
        }
        const c = paneAxis(i);
        if (c < 0) {
          this.toast('Cliquez sur une coupe axiale, coronale ou sagittale (pas sur une vue oblique).', 3000);
          return;
        }
        const g = toG(p),
          index = Math.round(g[c]);
        if (index < 0 || index >= dims[c]) return;
        const [w, hh] = SV.Vol3D.planeSize(AXN[c], dims),
          raw = new Uint8Array(w * hh),
          uv = planeUV(c, g);
        SV.Vol3D.paint(raw, w, hh, uv[0], uv[1], Math.max(1, Math.min(P.r, 3)) / sp, 1);
        const seeds = [];
        for (let b = 0; b < hh; b++) for (let a = 0; a < w; a++) if (raw[a + w * b]) seeds.push(at3(c, index, a, b));
        const M = SV.Vol3D.magnet(sig, dims, seeds, { tol: P.tol, reach: Math.round(P.reach / sp) });
        if (!M.mask || !M.n) {
          this.toast('Rien de semblable autour du clic : augmentez la tolérance', 2500);
          return;
        }
        if (!P.vol) P.vol = new Uint8Array(n);
        const changed = new Map();
        for (let t = 0; t < n; t++)
          if (M.mask[t]) {
            const cur = P.vol[t],
              nv = P.magSign > 0 ? 1 : 0;
            if (cur !== nv) {
              changed.set(t, cur);
              P.vol[t] = nv;
              disp[t] = (disp[t] & 1) | (nv ? 2 : 0);
            }
          }
        if (changed.size) {
          P.undo.push({ kind: 'vol', idx: Int32Array.from(changed.keys()), prev: Uint8Array.from(changed.values()) });
          P.edited = true;
          P.usedMagnet = true;
        }
        P.target = 'vol';
        P.lastMag = M;
        S3.draw();
        result();
        status();
      };
      const finish = St => {
        P.st = null;
        if (St.mode === 'plane') {
          if (St.side) St.mk.side[St.side] = 1;
          P.undo.push({ kind: 'plane', mk: St.mk, prev: St.base });
          if (P.vol) P.stale = true;
          // premier axe dessiné : les autres coupes passent par le centre du dessin (on peint la même région sur l'orthogonale)
          const others = Object.values(P.masks).some(m => m.n && m.c !== St.c);
          if (!others && St.mk.n) {
            let sa = 0,
              sb = 0,
              cnt = 0;
            for (let t = 0; t < St.mk.mask.length; t++)
              if (St.mk.mask[t]) {
                sa += t % St.w;
                sb += Math.floor(t / St.w);
                cnt++;
              }
            const g = [0, 0, 0],
              ax = St.c === 2 ? [0, 1] : St.c === 1 ? [0, 2] : [1, 2];
            g[St.c] = St.index;
            g[ax[0]] = sa / cnt;
            g[ax[1]] = sb / cnt;
            S3.setCursor(M4.apply(aff, g[0], g[1], g[2]));
          }
        } else if (St.changed.size) {
          P.undo.push({
            kind: 'vol',
            idx: Int32Array.from(St.changed.keys()),
            prev: Uint8Array.from(St.changed.values()),
          });
          P.edited = true;
          result();
        }
        status();
      };
      const undo = () => {
        const u = P.undo.pop();
        if (!u) return;
        if (u.kind === 'plane') {
          u.mk.mask.set(u.prev);
          syncPlane(u.mk);
        } else if (P.vol) {
          for (let k = 0; k < u.idx.length; k++) {
            const t = u.idx[k];
            P.vol[t] = u.prev[k];
            disp[t] = (disp[t] & 1) | (P.vol[t] ? 2 : 0);
          }
          result();
        }
        S3.draw();
        status();
      };
      // dessins des autres axes coupés par cette vue : trait épais là où leur plan croise la coupe
      const overlay = (ctx, F, i) => {
        const c = paneAxis(i);
        if (c < 0) return;
        const m = Math.round(toG(S3.cursor)[c]);
        if (m < 0 || m >= dims[c]) return;
        ctx.lineCap = 'round';
        for (const mk of Object.values(P.masks)) {
          if (mk.c === c || !mk.n) continue;
          const b3 = 3 - c - mk.c,
            ax = mk.c === 2 ? [0, 1] : mk.c === 1 ? [0, 2] : [1, 2],
            segs = [];
          let s0 = -1;
          for (let v = 0; v <= dims[b3]; v++) {
            let on = false;
            if (v < dims[b3]) {
              const g = [0, 0, 0];
              g[mk.c] = mk.index;
              g[c] = m;
              g[b3] = v;
              on = !!mk.mask[g[ax[0]] + mk.w * g[ax[1]]];
            }
            if (on && s0 < 0) s0 = v;
            if (!on && s0 >= 0) {
              segs.push([s0, v - 1]);
              s0 = -1;
            }
          }
          for (const [a0, a1] of segs) {
            const g0 = [0, 0, 0],
              g1 = [0, 0, 0];
            g0[mk.c] = g1[mk.c] = mk.index;
            g0[c] = g1[c] = m;
            g0[b3] = a0 - 0.5;
            g1[b3] = a1 + 0.5;
            const p0 = S3._toScreen(F, M4.apply(aff, g0[0], g0[1], g0[2])),
              p1 = S3._toScreen(F, M4.apply(aff, g1[0], g1[1], g1[2]));
            ctx.strokeStyle = 'rgba(0,0,0,.55)';
            ctx.lineWidth = 6.5;
            ctx.beginPath();
            ctx.moveTo(p0[0], p0[1]);
            ctx.lineTo(p1[0], p1[1]);
            ctx.stroke();
            ctx.strokeStyle = 'rgb(255,60,210)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(p0[0], p0[1]);
            ctx.lineTo(p1[0], p1[1]);
            ctx.stroke();
          }
        }
      };
      const result = () => {
        const v = ml();
        q('.vb-res').textContent = P.vol
          ? v > 0
            ? `volume : ${nf(v)} ml${P.edited ? ' (retouché)' : ''} — orangé dans les coupes`
            : 'volume vide : élargissez les dessins'
          : '';
        q('[data-a=save]').disabled = !(v > 0);
      };
      const status = () => {
        const used = new Set(
            Object.values(P.masks)
              .filter(m => m.n)
              .map(m => m.axis)
          ),
          sd = sidesUsed(),
          hs = !sd.size
            ? ''
            : sd.size > 1
              ? ' · hémisphères G et D'
              : sd.has('L')
                ? ' · hémisphère G'
                : ' · hémisphère D';
        const t =
          P.tool === 'magnet' && !P.vol
            ? 'aimant : cliquez dans la région à prendre'
            : P.vol && P.usedMagnet && !Object.values(P.masks).some(m => m.n)
              ? 'volume de l’aimant : d’autres clics l’agrandissent (ou le réduisent avec « retire »), pinceau et gomme le retouchent'
              : P.vol
                ? P.target === 'vol'
                  ? 'volume calculé : le pinceau et la gomme le retouchent'
                  : P.stale
                    ? 'dessins modifiés depuis le calcul : recalculez'
                    : 'volume calculé ; les dessins servent à le recalculer'
                : used.size >= 2
                  ? `dessins sur ${used.size} axes : prêt`
                  : used.size
                    ? 'dessinez maintenant sur une coupe orthogonale'
                    : 'peignez la région sur une coupe';
        q('.vb-st').textContent = t + hs;
        const cb = q('[data-a=calc]');
        cb.disabled = used.size < 2;
        cb.textContent = P.vol ? 'Recalculer d’après les dessins' : 'Calculer le volume';
        q('[data-a=undo]').disabled = !P.undo.length;
        tools();
      };
      const tools = () => {
        box.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === P.tool));
        q('.vb-mag').hidden = P.tool !== 'magnet';
        box.querySelectorAll('[data-ms]').forEach(b => b.classList.toggle('on', +b.dataset.ms === P.magSign));
        q('.vb-tolv').textContent = String(P.tol).replace('.', ',');
        q('.vb-reachv').textContent = P.reach;
        q('[data-a=holes]').disabled = !P.vol;
        box.querySelectorAll('[data-tg]').forEach(b => b.classList.toggle('on', b.dataset.tg === P.target));
        q('.vb-target').hidden = !P.vol;
        q('.vb-rv').textContent = P.r;
        S3.setPaint({ r: P.r, active: P.tool !== 'cursor', onPaint, overlay });
      };
      box.querySelectorAll('[data-t]').forEach(
        b =>
          (b.onclick = () => {
            P.tool = b.dataset.t;
            tools();
          })
      );
      box.querySelectorAll('[data-tg]').forEach(
        b =>
          (b.onclick = () => {
            P.target = b.dataset.tg;
            status();
          })
      );
      q('.vb-r').oninput = e => {
        P.r = +e.target.value;
        tools();
      };
      box.querySelectorAll('[data-ms]').forEach(
        b =>
          (b.onclick = () => {
            P.magSign = +b.dataset.ms;
            tools();
          })
      );
      q('.vb-tol').oninput = e => {
        P.tol = +e.target.value;
        tools();
      };
      q('.vb-reach').oninput = e => {
        P.reach = +e.target.value;
        tools();
      };
      q('[data-a=holes]').onclick = () => {
        if (!P.vol) return;
        const v2 = SV.Vol3D.fillHoles(SV.Vol3D.close(P.vol, dims, 1), dims),
          changed = [];
        const prevV = [];
        for (let t = 0; t < n; t++)
          if (v2[t] !== P.vol[t]) {
            changed.push(t);
            prevV.push(P.vol[t]);
            P.vol[t] = v2[t];
            disp[t] = (disp[t] & 1) | (v2[t] ? 2 : 0);
          }
        if (changed.length) {
          P.undo.push({ kind: 'vol', idx: Int32Array.from(changed), prev: Uint8Array.from(prevV) });
          P.edited = true;
        }
        S3.draw();
        result();
        status();
      };
      q('[data-a=undo]').onclick = undo;
      q('[data-a=clear]').onclick = async () => {
        if ((P.vol || Object.keys(P.masks).length) && !(await SV.Dialog.ask('Effacer les dessins et le volume ?')))
          return;
        P.masks = {};
        P.vol = null;
        P.edited = false;
        P.stale = false;
        P.target = 'planes';
        P.undo = [];
        disp.fill(0);
        S3.draw();
        result();
        status();
      };
      let closed = false;
      const close = async () => {
        if (closed) return;
        closed = true;
        box.remove();
        window.removeEventListener('keydown', key, true);
        this._brushLayer = null;
        if (this.slices === S3) {
          S3.setPaint(null);
          S3.destroy();
          this.slices = null;
        }
        delete SVw.brush;
        if (SVw._last) delete SVw._last.brush;
        this._slvForce = null;
        this._slvForceHost = null;
        this._slvKey = null;
        this.ui.slv = null;
        if (prev.host && prev.host.isConnected)
          await this.mountImagingPanel(prev.host, prev.key ? { key: prev.key } : undefined);
      };
      const key = e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
          e.preventDefault();
          e.stopPropagation();
          undo();
        }
      };
      window.addEventListener('keydown', key, true);
      q('[data-a=x]').onclick = close;
      // arrondi léger dans le tissu (σ 0,7 voxel, dans la boîte englobante)
      const smoothIn = (v, wi) => {
        const bb = SV.Vol3D.bbox(v, dims);
        if (!bb) return v;
        const pad = 3,
          lo2 = bb.lo.map(x => Math.max(0, x - pad)),
          hi2 = bb.hi.map((x, c) => Math.min(dims[c] - 1, x + pad)),
          sd = [0, 1, 2].map(c => hi2[c] - lo2[c] + 1),
          sub = new Float32Array(sd[0] * sd[1] * sd[2]);
        for (let k = 0; k < sd[2]; k++)
          for (let j = 0; j < sd[1]; j++)
            for (let i = 0; i < sd[0]; i++)
              sub[i + sd[0] * (j + sd[1] * k)] = v[i + lo2[0] + nx * (j + lo2[1] + ny * (k + lo2[2]))];
        const f = SV.Vol3D.blur(sub, sd, 0.7),
          out = new Uint8Array(n);
        for (let k = 0; k < sd[2]; k++)
          for (let j = 0; j < sd[1]; j++)
            for (let i = 0; i < sd[0]; i++) {
              const t = i + lo2[0] + nx * (j + lo2[1] + ny * (k + lo2[2]));
              if (f[i + sd[0] * (j + sd[1] * k)] >= 0.5 && wi[t]) out[t] = 1;
            }
        return out;
      };
      q('[data-a=calc]').onclick = async () => {
        if (
          P.vol &&
          P.edited &&
          !(await SV.Dialog.ask('Recalculer d’après les dessins ? Les retouches du volume seront perdues.'))
        )
          return;
        const live = Object.values(P.masks).filter(m => m.n),
          planes = live.map(m => ({ axis: m.axis, mask: m.mask })),
          sd = sidesUsed(),
          wi = new Uint8Array(n),
          seeds = new Uint8Array(n);
        for (let t = 0; t < n; t++)
          wi[t] = ((!sd.size || sd.has('L')) && tissue.L[t]) || ((!sd.size || sd.has('R')) && tissue.R[t]) ? 1 : 0;
        for (const m of live)
          for (let b = 0; b < m.hh; b++)
            for (let a = 0; a < m.w; a++) if (m.mask[a + m.w * b]) seeds[at3(m.c, m.index, a, b)] = 1;
        try {
          const hull = SV.Vol3D.count(SV.Vol3D.interpolate(dims, planes, { sigma: 0, within: wi }));
          let v = null;
          for (const sg of [1.5, 1, 0.6, 0]) {
            v = SV.Vol3D.interpolate(dims, planes, { sigma: sg, within: wi });
            if (SV.Vol3D.count(v) >= 0.85 * hull) break;
          }
          v = SV.Vol3D.geoConstrain(v, seeds, dims, { ratio: 1.3, slack: 3 });
          P.vol = smoothIn(v, wi);
        } catch (e) {
          this.toast(e.message, 3500);
          return;
        }
        P.edited = false;
        P.stale = false;
        P.target = 'vol';
        P.undo = P.undo.filter(u => u.kind === 'plane');
        syncVol();
        S3.draw();
        result();
        status();
      };
      q('[data-a=save]').onclick = async () => {
        if (!P.vol) return;
        const sd = sidesUsed();
        // côté d'un volume fait à l'aimant (aucun trait sur un hémisphère) : abscisse de son centre, en MNI si l'anatomie est là
        if (!sd.size) {
          let sx = 0,
            c0 = 0;
          for (let t = 0; t < n; t += 3)
            if (P.vol[t]) {
              const i0 = t % nx,
                j0 = Math.floor(t / nx) % ny,
                k0 = Math.floor(t / (nx * ny)),
                w = M4.apply(aff, i0, j0, k0),
                T2 = A && A.toTemplate ? Array.from(A.toTemplate) : null;
              sx += T2 ? T2[0] * w[0] + T2[1] * w[1] + T2[2] * w[2] + T2[3] : w[0];
              c0++;
            }
          if (c0) sd.add(sx / c0 < 0 ? 'L' : 'R');
        }
        const side = sd.size > 1 ? 'LR' : sd.has('R') ? 'R' : 'L',
          kind = q('.vb-kind').value,
          label =
            q('.vb-name').value.trim() ||
            `${KIND_FR()[kind]} ${side === 'LR' ? 'bilatéral' : side === 'L' ? 'gauche' : 'droite'}`,
          vml = SV.Vol3D.ml(P.vol, px);
        const vol = {
            dims,
            pixdim: px,
            affine: Float64Array.from(aff),
            data: P.vol,
            slope: 1,
            inter: 0,
            descrip: 'EpiScope volume',
          },
          u8 = await SV.Nifti.encodeGz(vol);
        const im = this.edit({ kind: 'imaging', text: 'volume dessiné', log: false }, () => {
          const _vim = S.addVolume(d, {
            kind,
            label,
            from: sigIm.id,
            refId: ref.id,
            date: sigIm.date || undefined,
            timepoint: sigIm.timepoint || undefined,
            method: 'brush',
            ml: +vml.toFixed(2),
            side,
            dims,
            pixdim: px.slice(),
            bytes: u8.length,
            derived: {
              planes: Object.values(P.masks)
                .filter(m => m.n)
                .map(m => ({ axis: m.axis, index: m.index })),
              acpc: !!al,
              edited: P.edited,
              constraint: noAnat
                ? P.usedMagnet
                  ? 'magnet'
                  : 'none'
                : P.usedMagnet
                  ? 'magnet+tissue'
                  : 'tissue+geodesic',
              magnet: P.usedMagnet ? { tol: P.tol, reach: P.reach } : undefined,
            },
          });
          _vim.coreg = {
            T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
            refId: ref.id,
            method: 'volume dessiné dans l’espace du T1',
            date: S.now(),
          };
          _vim.file = SV.BIDS.imageFile(d, _vim, SV.BIDS.takenPaths(d));
          S.log(d, 'edit', 'imaging', _vim.id, 'volume dessiné', L.user);
          return _vim;
        });
        await L.writeFile(d, im.file, u8);
        this._volCache = this._volCache || new Map();
        this._volCache.set(im.id, vol);
        await close();
        this.toast(`Volume « ${label} » enregistré (${nf(vml)} ml)`, 3500);
        this.volumeShow(im);
        if (o.after) o.after(im);
      };
      // retour du 15 déc. : retouche d'un volume existant (cavité automatique corrigée à la main…) — repris sur la grille du
      // pinceau, cible « le volume » ; l'enregistrement en fait un nouveau volume, l'ancien reste gardé
      if (o.start) {
        try {
          const sv = await this.imagingVolume(o.start),
            Ts = o.start.coreg && o.start.coreg.T ? M4.from(o.start.coreg.T) : null,
            R0 = SV.Vol.resample(sv, { dims, affine: aff }, Ts, 'nearest', Uint8Array);
          P.vol = new Uint8Array(n);
          for (let t = 0; t < n; t++) P.vol[t] = R0.data[t] > 0 ? 1 : 0;
          P.target = 'vol';
          P.tool = 'paint';
          P.edited = true;
          syncVol();
          await this.updateImagingLayers();
        } catch (e) {
          SV.U.warn('pinceau 3D : volume à retoucher illisible', e);
        }
      }
      tools();
      status();
      result();
      return box;
    },
  };
  const VOL_METHOD = {
    brush: 'pinceau 3D',
    auto: 'segmentation automatique',
    cavity2: 'segmentation après recalage précis',
    import: 'importé',
  };
  const slug = s =>
    String(s || 'volume')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'volume';
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
