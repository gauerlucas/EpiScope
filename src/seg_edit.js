/* EpiScope — seg_edit.js (4.0) : corriger la segmentation automatique sur les coupes.
 *
 *   Quand la segmentation se trompe (lésion prise pour du cortex, région débordante, morceau de surface parasite), on
 *   corrige les étiquettes sur trois coupes orthogonales, puis on recalcule l'anatomie :
 *   - couche aparc+aseg (104 classes) : tout est refait à partir des étiquettes corrigées (recalage sur le gabarit,
 *     parcellation VEP, surfaces, structures) ;
 *   - couche VEP (162 régions) : surfaces et structures refaites sur les régions corrigées.
 *   Outils (modèle : éditeur de segments de 3D Slicer, réduit à ce qui sert) : pipette (région sous le curseur), pinceau
 *   (disque de la région choisie), remplir (renommer la région cliquée : composante connexe, dans la coupe ou en 3D),
 *   gomme, îlots (petits morceaux détachés de la région choisie rendus à leurs voisines), annuler. Molette = coupe
 *   suivante, Maj + clic = déplacer le curseur, [ et ] = rayon, Ctrl + Z = annuler.
 *   Un morceau de surface parasite se retire en retirant ses étiquettes (gomme, îlots), puis « Recalculer » : les surfaces
 *   sont tirées des étiquettes.
 *   Retours du 15 déc. (soir) : les traits du pinceau (et les remplissages dans une coupe) sont notés coupe par coupe ;
 *   « Étendre en volume » les généralise (SV.Vol3D.generalize : coupes d'entre deux traits interpolées, plans orthogonaux,
 *   propagation à travers l'étiquette remplacée, même tissu, même côté, dans la portée choisie) — aperçu dans les coupes,
 *   annulable d'un coup ; « Recalculer » le propose quand des traits n'ont pas encore été étendus.
 *   Rien n'est écrit avant « Recalculer » ; l'anatomie précédente reste en place jusqu'à la fin du nouveau calcul.
 */
(function () {
  'use strict';
  const S = SV.Store,
    L = SV.Library,
    M4 = SV.Mat4,
    esc = SV.U.esc;
  const VIEWS = [
    ['axial', 'axiale', [-1, 0, 0], [0, 1, 0], [0, 0, 1]],
    ['coronal', 'coronale', [-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    ['sagittal', 'sagittale', [0, -1, 0], [0, 0, 1], [1, 0, 0]],
  ];
  const S0 = 256,
    FOV = 200,
    STEP = FOV / S0;
  const M = {
    /** fenêtre de correction ; o.layer : 'seg' (défaut) ou 'vep' ; o.anatomyId : anatomie de la bibliothèque (défaut : en service) */
    async segEditOpen(o) {
      o = o || {};
      const d = this.dossier,
        ref = d && S.refImaging(d),
        an = d && (o.anatomyId ? S.anatomyById(d, o.anatomyId) : d.anatomy);
      if (!an || !ref) {
        this.toast('Calculez d’abord l’anatomie du patient (Imagerie)', 4000);
        return;
      }
      if (this.ui.anatJob) {
        this.toast('Calcul de l’anatomie en cours', 3000);
        return;
      }
      // anatomie en service : volumes déjà lus, placés dans le monde de la référence ; anatomie gardée : ses fichiers, dans le
      // monde du T1 où ils ont été écrits (`frame.imageId`, sinon sa référence), et ce T1 en fond
      let A = an === d.anatomy ? this.patientAnat : null,
        worldIm = ref;
      if (!A || !A.segVol || !A.vepVol) {
        try {
          const [sb, vb] = await Promise.all([L.readBytes(d, an.files.seg), L.readBytes(d, an.files.vep)]);
          if (!sb || !vb) throw new Error('fichiers de l’anatomie absents');
          const mdl = this.anatAsset ? this.anatAsset('model21_104class') : null;
          A = {
            segVol: await SV.Nifti.read(sb),
            vepVol: await SV.Nifti.read(vb),
            meta: { names: mdl ? mdl.labels : [], colors: mdl ? mdl.colors : [] },
          };
          worldIm = S.byId(d.imaging, (an.frame && an.frame.imageId) || an.refImagingId) || null;
          if (!worldIm) throw new Error('T1 de cette anatomie absent du dossier');
        } catch (e) {
          this.toast('Anatomie illisible : ' + e.message, 5000);
          return;
        }
      }
      const old = document.getElementById('segEdit');
      if (old) old.remove();
      const sv = A.segVol,
        dims = sv.dims.slice(0, 3),
        [nx, ny, nz] = dims,
        n = nx * ny * nz,
        aff = M4.from(Array.from(sv.affine)),
        inv = M4.inv(aff);
      if (A.vepVol.dims[0] !== nx || A.vepVol.dims[1] !== ny || A.vepVol.dims[2] !== nz) {
        this.toast('Grilles aparc+aseg et VEP différentes : recalculez l’anatomie', 4000);
        return;
      }
      // image de fond : le T1 dans le monde des étiquettes, sur leur grille (fenêtre 0,5–99,5 %)
      let bg = null;
      try {
        const rv = await this.imagingVolume(worldIm);
        bg = SV.Vol.resample(rv, { dims, affine: aff }, null, 'linear', Float32Array).data;
      } catch (e) {
        console.warn(e);
      }
      let bhi = 1;
      if (bg) {
        const sm = [];
        for (let t = 0; t < n; t += 97) if (bg[t] > 0) sm.push(bg[t]);
        sm.sort((a, b) => a - b);
        bhi = sm.length ? sm[Math.floor(0.995 * (sm.length - 1))] : 1;
      }
      const mdl = A.meta || {},
        segNames = mdl.names || [],
        segCols = mdl.colors || [];
      const vepName = v =>
        v >= 1 && v <= 162
          ? this.atlas.label(v)
          : v === 200
            ? 'substance blanche'
            : v === 201
              ? 'LCR'
              : v === 202
                ? 'autre'
                : v
                  ? String(v)
                  : 'fond';
      const c255 = c =>
        c ? (Math.max(c[0], c[1], c[2]) <= 1 ? [c[0] * 255, c[1] * 255, c[2] * 255] : [c[0], c[1], c[2]]) : null;
      const LAY = {
        seg: {
          name: 'aparc+aseg',
          src: sv.data,
          buf: null,
          label: v => (v ? segNames[v] || String(v) : 'fond'),
          color: v => c255(segCols[v]),
        },
        vep: {
          name: 'VEP',
          src: A.vepVol.data,
          buf: null,
          label: vepName,
          color: v => {
            if (v === 200) return [235, 235, 235];
            if (v === 201) return [70, 110, 220];
            if (v === 202) return [150, 120, 90];
            const r = this.atlas.regions.find(x => x.index === v);
            return r ? c255(r.color) : null;
          },
        },
      };
      const P = {
        layer: o.layer === 'vep' ? 'vep' : 'seg',
        tool: 'pick',
        r: 2,
        cur: 0,
        op: 0.5,
        only: false,
        plane: true,
        undo: [],
        pos: [0, 0, 0],
        changed: new Set(),
        strokes: [],
        genAt: 0,
        reach: 8,
      };
      // tissu et côté de chaque étiquette (pour étendre les traits en volume) : 0 fond, 1 substance grise, 2 substance
      // blanche, 3 LCR / autre ; -1 gauche, 1 droit
      const tissueOf = () => {
        const L0 = LAY[P.layer],
          cls = new Uint8Array(256),
          hemi = new Int8Array(256);
        for (let v = 1; v < 256; v++) {
          const nm = String(L0.label(v) || '');
          if (P.layer === 'vep') cls[v] = v === 200 ? 2 : v >= 201 ? 3 : 1;
          else
            cls[v] = /white.?matter|wm-hypo/i.test(nm)
              ? 2
              : /ventricle|csf|vessel|choroid|vent\b|non-wm/i.test(nm)
                ? 3
                : 1;
          hemi[v] = /^left|ctx-lh|lh[-_.]/i.test(nm) ? -1 : /^right|ctx-rh|rh[-_.]/i.test(nm) ? 1 : 0;
        }
        return { cls, hemi };
      };
      const voxMm = Math.hypot(aff[0], aff[4], aff[8]) || 1;
      const lab = () => {
        const L0 = LAY[P.layer];
        if (!L0.buf) L0.buf = Uint8Array.from(L0.src);
        return L0.buf;
      };
      const lutOf = () => {
        const L0 = LAY[P.layer],
          t = new Uint8ClampedArray(256 * 3);
        for (let v = 1; v < 256; v++) {
          const c = L0.color(v);
          if (c) {
            t[3 * v] = c[0];
            t[3 * v + 1] = c[1];
            t[3 * v + 2] = c[2];
          } else {
            t[3 * v] = 255;
            t[3 * v + 1] = 255;
            t[3 * v + 2] = 0;
          }
        }
        return t;
      };
      let lut = lutOf();
      // centre de départ : centre des voxels étiquetés
      {
        let cx = 0,
          cy = 0,
          cz = 0,
          c0 = 0;
        for (let t = 0; t < n; t += 7)
          if (sv.data[t]) {
            cx += t % nx;
            cy += Math.floor(t / nx) % ny;
            cz += Math.floor(t / (nx * ny));
            c0++;
          }
        if (c0) P.pos = M4.apply(aff, cx / c0, cy / c0, cz / c0);
      }
      const box = document.createElement('div');
      box.id = 'segEdit';
      box.className = 'vb-dlg vb2 se-dlg';
      box.innerHTML = `<div class="vb-card"><div class="vb-head"><b>Corriger la segmentation</b>${an.code ? ` <span class="chip">${esc(an.code)} · ${esc(S.anatomyEpoch(d, an).text)}</span>` : ''}<span class="muted small">repeignez, renommez une région ou retirez les îlots sur les coupes, puis « Recalculer » : les surfaces et les régions sont refaites à partir de vos étiquettes ; rien n’est écrit avant</span><span class="spacer"></span><button class="mini-btn" data-a="x" title="fermer (Échap)">✕</button></div>
        <div class="se-body"><div class="se-panes">${VIEWS.map((v, i) => `<div class="se-pane"><canvas width="${S0}" height="${S0}" data-v="${i}"></canvas><span class="se-cap">${v[1]}</span></div>`).join('')}</div>
        <div class="se-side">
          <div class="vb-grp"><span class="muted small">couche</span> <span class="seg se-lay"><button data-l="seg" title="104 classes du modèle : tout est refait à partir d’elles (parcellation VEP comprise)">aparc+aseg</button><button data-l="vep" title="162 régions VEP : surfaces et structures refaites sur ces régions">VEP</button></span></div>
          <div class="vb-grp"><span class="seg vb-tool se-tools"><button data-t="pick" title="pipette : la région sous le clic devient la région choisie">⊙ pipette</button><button data-t="paint" title="pinceau : disque de la région choisie sur la coupe cliquée">✎ pinceau</button><button data-t="fill" title="remplir : la région cliquée (morceau d’un seul tenant) prend la région choisie — renommer">◧ remplir</button><button data-t="erase" title="gomme : retire l’étiquette (fond)">⌫ gomme</button></span></div>
          <label class="vb-grp">rayon <input type="range" class="se-r" min="0" max="12" value="${P.r}"> <span class="se-rv"></span> mm</label>
          <label class="vb-grp se-chk se-plane-l"><input type="checkbox" class="se-plane" checked> remplir dans cette coupe seulement</label>
          <label class="vb-grp se-chk"><input type="checkbox" class="se-only"> pinceau : ne repeindre que des voxels déjà étiquetés</label>
          <div class="vb-grp se-curl">région choisie : <input class="se-cur" list="seList" placeholder="nom ou numéro"><datalist id="seList"></datalist> <span class="se-sw"></span></div>
          <div class="vb-grp"><button class="mini-btn" data-a="islands" title="petits morceaux de la région choisie, détachés du morceau principal (moins de N voxels) : rendus à la région voisine la plus fréquente">retirer les îlots de cette région</button> &lt; <input type="number" class="se-min" min="5" max="50000" value="500"> voxels</div>
          <div class="vb-grp se-gen"><button class="mini-btn" data-a="gen" title="généralise les traits peints sur quelques coupes : coupes d’entre deux traits d’une même région remplies, plans orthogonaux réunis, et l’étiquette que vos traits ont remplacée reprise autour d’eux (même tissu, même côté), dans la portée ; aperçu dans les coupes, annulable">↯ étendre les traits en volume</button> portée <input type="range" class="se-reach" min="0" max="20" value="${P.reach}"> <span class="se-reachv"></span> mm</div>
          <label class="vb-grp">opacité <input type="range" class="se-op" min="0" max="1" step="0.05" value="${P.op}"></label>
          <label class="vb-grp se-chk"><input type="checkbox" class="se-solo"> montrer seulement la région choisie</label>
          <div class="se-stat small muted"></div>
          <div class="btnrow"><button class="mini-btn" data-a="undo" title="annuler (Ctrl + Z)">↶ annuler</button><span class="spacer"></span><button class="primary" data-a="run" title="recalcule l’anatomie (quelques minutes) à partir des étiquettes corrigées ; l’anatomie actuelle reste en place jusqu’à la fin">Recalculer l’anatomie</button></div>
          <div class="hint small">Peignez la bonne région sur quelques coupes (espacées, et si possible dans deux orientations), puis « étendre les traits en volume » : la correction gagne les coupes d’entre elles et le voisinage. Molette : coupe suivante · Maj + clic : déplacer le curseur · [ et ] : rayon · Ctrl + Z : annuler. Un morceau de surface en trop : retirez ses étiquettes (gomme, îlots) puis recalculez.</div>
        </div></div></div>`;
      document.body.appendChild(box);
      const q = s => box.querySelector(s),
        cvs = [...box.querySelectorAll('canvas')],
        ctxs = cvs.map(c => c.getContext('2d')),
        imgs = ctxs.map(c => c.createImageData(S0, S0));
      const fillList = () => {
        const L0 = LAY[P.layer],
          seen = new Set(),
          src = lab();
        for (let t = 0; t < n; t += 3) if (src[t]) seen.add(src[t]);
        q('#seList').innerHTML = [...seen]
          .sort((a, b) => a - b)
          .map(v => `<option value="${v} · ${esc(L0.label(v))}">`)
          .join('');
      };
      const vox = w => {
        const p = M4.apply(inv, w[0], w[1], w[2]);
        return [Math.round(p[0]), Math.round(p[1]), Math.round(p[2])];
      };
      const idxOf = w => {
        const [i, j, k] = vox(w);
        return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
      };
      const worldAt = (vi, px, py) => {
        const v = VIEWS[vi],
          u = (px - S0 / 2) * STEP,
          w = (S0 / 2 - py) * STEP;
        return [0, 1, 2].map(a => P.pos[a] + v[2][a] * u + v[3][a] * w);
      };
      // plan d'une vue = axe de voxel le plus proche de sa normale (remplir dans la coupe)
      const planeAxis = vi => {
        const nrm = VIEWS[vi][4];
        let best = 0,
          bv = 0;
        for (let a = 0; a < 3; a++) {
          const c = Math.abs(inv[a * 4] * nrm[0] + inv[a * 4 + 1] * nrm[1] + inv[a * 4 + 2] * nrm[2]);
          if (c > bv) {
            bv = c;
            best = a;
          }
        }
        return best;
      };
      const draw = () => {
        const L = lab(),
          solo = q('.se-solo').checked;
        for (let vi = 0; vi < 3; vi++) {
          const im = imgs[vi].data,
            v = VIEWS[vi];
          for (let py = 0; py < S0; py++)
            for (let px = 0; px < S0; px++) {
              const u = (px - S0 / 2) * STEP,
                w = (S0 / 2 - py) * STEP,
                X = P.pos[0] + v[2][0] * u + v[3][0] * w,
                Y = P.pos[1] + v[2][1] * u + v[3][1] * w,
                Z = P.pos[2] + v[2][2] * u + v[3][2] * w;
              const i = Math.round(inv[0] * X + inv[1] * Y + inv[2] * Z + inv[3]),
                j = Math.round(inv[4] * X + inv[5] * Y + inv[6] * Z + inv[7]),
                k = Math.round(inv[8] * X + inv[9] * Y + inv[10] * Z + inv[11]),
                o4 = 4 * (px + S0 * py);
              if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) {
                im[o4] = im[o4 + 1] = im[o4 + 2] = 0;
                im[o4 + 3] = 255;
                continue;
              }
              const t = i + nx * (j + ny * k);
              let g = bg ? Math.min(255, Math.max(0, (255 * bg[t]) / bhi)) : 40;
              let r = g,
                gg = g,
                b = g;
              const l = L[t];
              if (l && (!solo || l === P.cur)) {
                const a = l === P.cur && P.cur ? Math.min(1, P.op + 0.25) : P.op;
                r = (1 - a) * g + a * lut[3 * l];
                gg = (1 - a) * g + a * lut[3 * l + 1];
                b = (1 - a) * g + a * lut[3 * l + 2];
              }
              im[o4] = r;
              im[o4 + 1] = gg;
              im[o4 + 2] = b;
              im[o4 + 3] = 255;
            }
          ctxs[vi].putImageData(imgs[vi], 0, 0);
          // croix du curseur
          ctxs[vi].strokeStyle = 'rgba(255,220,0,.55)';
          ctxs[vi].lineWidth = 1;
          ctxs[vi].beginPath();
          ctxs[vi].moveTo(S0 / 2, 0);
          ctxs[vi].lineTo(S0 / 2, S0);
          ctxs[vi].moveTo(0, S0 / 2);
          ctxs[vi].lineTo(S0, S0 / 2);
          ctxs[vi].stroke();
        }
      };
      const status = hover => {
        const L0 = LAY[P.layer],
          t = idxOf(P.pos),
          here = t >= 0 ? lab()[t] : 0,
          hv = hover != null && hover >= 0 ? lab()[hover] : null;
        const ch = P.changed.size,
          other = P.layer === 'seg' ? LAY.vep.buf : LAY.seg.buf;
        q('.se-stat').innerHTML =
          `${hv != null ? `sous la souris : <b>${esc(L0.label(hv))}</b> · ` : ''}au curseur : ${esc(L0.label(here))} · ${ch ? `<b>${ch} voxel${ch > 1 ? 's' : ''} changé${ch > 1 ? 's' : ''}</b> (couche ${L0.name})` : 'aucune correction'}${other && !ch ? '' : ''}`;
        const c = P.cur ? L0.color(P.cur) : null;
        q('.se-sw').style.background = c ? `rgb(${c.join(',')})` : 'transparent';
        q('.se-sw').title = P.cur ? L0.label(P.cur) : '';
        if (document.activeElement !== q('.se-cur')) q('.se-cur').value = P.cur ? `${P.cur} · ${L0.label(P.cur)}` : '';
        q('[data-a=undo]').disabled = !P.undo.length;
        q('[data-a=run]').disabled = !ch;
        q('[data-a=islands]').disabled = !P.cur;
        q('[data-a=gen]').disabled = !P.strokes.length;
        q('[data-a=gen]').classList.toggle('primary', P.strokes.length > P.genAt);
      };
      const tools = () => {
        box.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === P.tool));
        box.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === P.layer));
        q('.se-rv').textContent = P.r;
        q('.se-reachv').textContent = P.reach;
        q('.se-plane-l').hidden = P.tool !== 'fill';
        cvs.forEach(c => (c.style.cursor = P.tool === 'pick' ? 'copy' : 'crosshair'));
      };
      // une modification = liste d'indices et valeurs d'avant (annulable)
      const mark = t => {
        if (lab()[t] === LAY[P.layer].src[t]) P.changed.delete(t);
        else P.changed.add(t);
      };
      const apply = (idx, val) => {
        const L = lab(),
          ch = new Map();
        for (const t of idx)
          if (t >= 0 && L[t] !== val) {
            ch.set(t, L[t]);
            L[t] = val;
            mark(t);
          }
        if (ch.size)
          P.undo.push({ layer: P.layer, idx: Int32Array.from(ch.keys()), prev: Uint8Array.from(ch.values()) });
        return ch.size;
      };
      const disc = (vi, w) => {
        const v = VIEWS[vi],
          out = new Set(),
          L = lab(),
          only = q('.se-only').checked;
        for (let a = -P.r; a <= P.r; a += 0.5)
          for (let b = -P.r; b <= P.r; b += 0.5) {
            if (a * a + b * b > P.r * P.r + 0.01) continue;
            const t = idxOf([0, 1, 2].map(c => w[c] + v[2][c] * a + v[3][c] * b));
            if (t >= 0 && (!only || L[t])) out.add(t);
          }
        return out;
      };
      // coupe d'un trait : axe de voxel normal à la vue, indice de la coupe, région peinte
      const stroke = (vi, w, value) => {
        const axis = planeAxis(vi),
          index = vox(w)[axis];
        if (!P.strokes.some(s => s.axis === axis && s.index === index && s.value === value))
          P.strokes.push({ axis, index, value });
      };
      /** ce que les traits donneraient une fois étendus en volume (rien n'est appliqué) */
      const generalizeCompute = () => {
        const T = tissueOf();
        return SV.Vol3D.generalize(lab(), LAY[P.layer].src, dims, {
          strokes: P.strokes,
          classOf: T.cls,
          hemiOf: T.hemi,
          reach: Math.round(P.reach / voxMm),
        });
      };
      /** traits étendus en volume (aperçu dans les coupes, une seule étape d'annulation) ; R : calcul déjà fait */
      const generalize = R => {
        if (!P.strokes.length) return 0;
        R = R || generalizeCompute();
        const L = lab(),
          ch = new Map();
        for (let a = 0; a < R.idx.length; a++) {
          const t = R.idx[a];
          if (!ch.has(t)) ch.set(t, L[t]);
          L[t] = R.val[a];
          mark(t);
        }
        if (ch.size)
          P.undo.push({ layer: P.layer, idx: Int32Array.from(ch.keys()), prev: Uint8Array.from(ch.values()) });
        P.genAt = P.strokes.length;
        const names = Object.entries(R.byValue)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([v, c]) => `${LAY[P.layer].label(+v)} (${c})`)
          .join(', ');
        this.toast(
          ch.size
            ? `Traits étendus en volume : ${ch.size} voxel${ch.size > 1 ? 's' : ''} — ${names}. Vérifiez dans les coupes (↶ annule).`
            : 'Rien à étendre : les traits couvrent déjà la région (ou la portée est nulle)',
          5000
        );
        draw();
        status();
        tools();
        return ch.size;
      };
      const act = async (vi, w, first) => {
        const t = idxOf(w);
        if (t < 0) return;
        if (P.tool === 'pick') {
          P.cur = lab()[t];
          if (q('.se-solo').checked) draw();
          status();
          return;
        }
        if (P.tool === 'paint') {
          if (!P.cur) {
            this.toast('Choisissez d’abord une région (pipette ou liste)', 2500);
            return;
          }
          if (apply(disc(vi, w), P.cur)) stroke(vi, w, P.cur);
        } else if (P.tool === 'erase') apply(disc(vi, w), 0);
        else if (P.tool === 'fill' && first) {
          if (!P.cur) {
            this.toast('Choisissez d’abord la région à donner (pipette ou liste)', 2500);
            return;
          }
          const L = lab();
          if (!L[t]) {
            this.toast('Le fond ne se remplit pas : peignez-le au pinceau', 2500);
            return;
          }
          if (L[t] === P.cur) return;
          const comp = SV.Vol3D.component(L, dims, t, q('.se-plane').checked ? planeAxis(vi) : undefined);
          if (
            comp.length > 400000 &&
            !(await SV.Dialog.ask(`Ce morceau compte ${comp.length} voxels : le renommer en entier ?`))
          )
            return;
          if (apply(comp, P.cur) && q('.se-plane').checked) stroke(vi, w, P.cur);
        }
        draw();
        status();
      };
      let drag = null;
      cvs.forEach((cv, vi) => {
        const pt = e => {
          const r0 = cv.getBoundingClientRect();
          return [((e.clientX - r0.left) / r0.width) * S0, ((e.clientY - r0.top) / r0.height) * S0];
        };
        cv.onpointerdown = e => {
          e.preventDefault();
          const [px, py] = pt(e),
            w = worldAt(vi, px, py);
          if (e.shiftKey || e.button === 1) {
            P.pos = w;
            draw();
            status();
            return;
          }
          drag = vi;
          cv.setPointerCapture(e.pointerId);
          act(vi, w, true);
        };
        cv.onpointermove = e => {
          const [px, py] = pt(e),
            w = worldAt(vi, px, py);
          if (drag === vi && (P.tool === 'paint' || P.tool === 'erase')) act(vi, w, false);
          else status(idxOf(w));
        };
        cv.onpointerup = () => {
          drag = null;
        };
        cv.onwheel = e => {
          e.preventDefault();
          const nrm = VIEWS[vi][4],
            s = e.deltaY > 0 ? -1 : 1;
          P.pos = P.pos.map((x, a) => x + s * nrm[a]);
          draw();
          status();
        };
      });
      box.querySelectorAll('[data-t]').forEach(
        b =>
          (b.onclick = () => {
            P.tool = b.dataset.t;
            tools();
          })
      );
      box.querySelectorAll('[data-l]').forEach(
        b =>
          (b.onclick = async () => {
            const to = b.dataset.l;
            if (to === P.layer) return;
            if (
              P.changed.size &&
              !(await SV.Dialog.ask(
                `Les ${P.changed.size} voxels corrigés de la couche ${LAY[P.layer].name} seront abandonnés (une seule couche se recalcule à la fois). Continuer ?`
              ))
            )
              return;
            LAY[P.layer].buf = null;
            P.changed.clear();
            P.undo = [];
            P.strokes = [];
            P.genAt = 0;
            P.layer = to;
            P.cur = 0;
            lut = lutOf();
            fillList();
            tools();
            draw();
            status();
          })
      );
      q('.se-r').oninput = e => {
        P.r = +e.target.value;
        tools();
      };
      q('.se-reach').oninput = e => {
        P.reach = +e.target.value;
        tools();
      };
      q('[data-a=gen]').onclick = () => generalize();
      q('.se-op').oninput = e => {
        P.op = +e.target.value;
        draw();
      };
      q('.se-solo').onchange = () => draw();
      q('.se-cur').onchange = e => {
        const m = /^\s*(\d+)/.exec(e.target.value);
        let v = m ? +m[1] : 0;
        if (!m) {
          const s0 = e.target.value.trim().toLowerCase();
          for (let x = 1; x < 256; x++)
            if (String(LAY[P.layer].label(x)).toLowerCase() === s0) {
              v = x;
              break;
            }
        }
        P.cur = v > 0 && v < 256 ? v : 0;
        if (q('.se-solo').checked) draw();
        status();
      };
      q('[data-a=islands]').onclick = () => {
        const L = lab(),
          isl = SV.Vol3D.islands(L, dims, P.cur, Math.max(1, +q('.se-min').value || 500));
        if (!isl.length) {
          this.toast('Aucun îlot détaché sous ce seuil', 2500);
          return;
        }
        // îlots rendus à la région voisine la plus fréquente (plusieurs passes, de la bordure vers l'intérieur)
        const left = new Set(isl),
          nb = [1, -1, nx, -nx, nx * ny, -nx * ny],
          ch = new Map();
        for (let pass = 0; pass < 40 && left.size; pass++) {
          const set = [];
          for (const t of left) {
            const cnt = new Map();
            for (const o2 of nb) {
              const u = t + o2;
              if (u < 0 || u >= n || left.has(u)) continue;
              const l = L[u];
              if (l !== P.cur) cnt.set(l, (cnt.get(l) || 0) + 1);
            }
            let bl = -1,
              bc = 0;
            for (const [l, c] of cnt)
              if (c > bc) {
                bc = c;
                bl = l;
              }
            if (bl >= 0) set.push([t, bl]);
          }
          if (!set.length) break;
          for (const [t, l] of set) {
            if (!ch.has(t)) ch.set(t, L[t]);
            L[t] = l;
            left.delete(t);
            mark(t);
          }
        }
        for (const t of left) {
          if (!ch.has(t)) ch.set(t, L[t]);
          L[t] = 0;
          mark(t);
        }
        P.undo.push({ layer: P.layer, idx: Int32Array.from(ch.keys()), prev: Uint8Array.from(ch.values()) });
        this.toast(`${isl.length} voxel${isl.length > 1 ? 's' : ''} d’îlots rendus aux régions voisines`, 2500);
        draw();
        status();
      };
      const undo = () => {
        const u = P.undo.pop();
        if (!u || u.layer !== P.layer) return;
        const L = lab();
        for (let a = 0; a < u.idx.length; a++) {
          L[u.idx[a]] = u.prev[a];
          mark(u.idx[a]);
        }
        draw();
        status();
      };
      q('[data-a=undo]').onclick = undo;
      const close = async () => {
        if (P.changed.size && !(await SV.Dialog.ask('Abandonner les corrections non recalculées ?'))) return;
        box.remove();
        document.removeEventListener('keydown', key, true);
      };
      const key = e => {
        if (!document.body.contains(box)) {
          document.removeEventListener('keydown', key, true);
          return;
        }
        if (e.target && e.target.matches && e.target.matches('input:not([type=range]):not([type=checkbox])')) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          e.stopPropagation();
          undo();
        } else if (e.key === '[' || e.key === ']') {
          P.r = Math.max(0, Math.min(12, P.r + (e.key === ']' ? 1 : -1)));
          q('.se-r').value = P.r;
          tools();
        }
      };
      document.addEventListener('keydown', key, true);
      q('[data-a=x]').onclick = close;
      q('[data-a=run]').onclick = async () => {
        if (!P.changed.size) return;
        if (P.strokes.length > P.genAt) {
          const R = generalizeCompute();
          P.genAt = P.strokes.length;
          if (
            R.idx.length &&
            (await SV.Dialog.ask(
              `Vos traits ne sont pas encore étendus en volume (${R.idx.length} voxels de plus autour d’eux) : les étendre d’abord ? Aperçu dans les coupes, puis « Recalculer » à nouveau.`
            ))
          ) {
            generalize(R);
            return;
          }
        }
        const L0 = LAY[P.layer],
          regions = new Set();
        for (const t of P.changed) {
          regions.add(L0.src[t]);
          regions.add(L0.buf[t]);
        }
        regions.delete(0);
        const o2 = {
          layer: P.layer,
          voxels: P.changed.size,
          regions: [...regions].slice(0, 40).map(v => L0.label(v)),
          anatomyId: an.id,
          worldImageId: worldIm.id,
          grid: { dims, affine: Array.from(aff) },
        };
        if (P.layer === 'seg') o2.labels = Uint8Array.from(L0.buf);
        else {
          o2.labels = Uint8Array.from(sv.data);
          o2.vep = Uint8Array.from(L0.buf);
        }
        box.remove();
        document.removeEventListener('keydown', key, true);
        await this.segEditRecompute(o2);
      };
      box._st = P;
      fillList();
      tools();
      draw();
      status();
      return box;
    },
  };
  Object.assign(SV.app, M);
})();
