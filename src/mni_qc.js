/* EpiScope — mni_qc.js (v3.6.0) : contrôle qualité du recalage du patient dans l'espace MNI (écran Imagerie, post-traitements).
 *
 * Sans inverser la transformation : chaque voxel du patient (grille de l'anatomie, 1 mm, monde du T1) est porté dans le MNI
 * par la transformation retenue (S.toMNI : rapide — affine ou spline sur les centres des structures — ou fine, elastix), et on y
 * lit le gabarit (tissus de 2009c, T1 2009b). D'où :
 *   - les contours du gabarit (bord du cerveau, interface substance grise / blanche) dessinés sur les coupes du T1 du patient,
 *     et un damier patient / gabarit : un bon recalage fait coïncider sillons, ventricules et bords ;
 *   - des indices : recouvrement (Dice) de la substance grise et de la substance blanche du patient (parcellation VEP) avec
 *     celles du gabarit, sur une grille de 3 mm ; pour la fine, part du cerveau à jacobien négatif (repliements) ;
 *   - versions rapide et fine comparées quand les deux existent ; « valider » (an.mni.validated, et la qualité mesurée dans
 *     an.mni.qc), gardé avec la transformation ; rien n'est recalculé tant que la transformation ne change pas. */
(function (SV) {
  'use strict';
  const S = SV.Store,
    M4 = SV.Mat4,
    esc = SV.U.esc;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const nf = (x, k) =>
    x == null || !isFinite(x) ? '—' : (+x).toLocaleString(SV.LOC, { maximumFractionDigits: k == null ? 2 : k });
  const METH = { elastix: 'fin (elastix)', affine: 'rapide (affine)', tps: 'rapide (spline)', warp: 'rapide (spline)' };

  const M = {
    /** fonctions patient → MNI disponibles : { fine, rapid } (rapid : la précédente si la fine est retenue) */
    async mniQcMaps() {
      const d = this.dossier,
        an = d && d.anatomy;
      if (!an || !an.toTemplate) return {};
      const out = {},
        Mn = an.mni;
      if (Mn && Mn.method === 'elastix') {
        try {
          const f = await this.fineMniLoad(d);
          if (f) out.fine = { f, M: Mn, label: METH.elastix };
        } catch (e) {
          console.warn(e);
        }
      }
      const prev = Mn && Mn.method === 'elastix' ? Mn.previous : Mn,
        fake = { anatomy: Object.assign({}, an, { mni: prev || null }) };
      out.rapid = {
        f: p => S.toMNI(fake, p),
        M: prev || { method: 'affine' },
        label: prev && prev.method && prev.method !== 'affine' ? METH.tps : METH.affine,
      };
      return out;
    },
    /** gabarit : classes de tissu (0 dehors, 1 SG, 2 SB, 3 LCR) sur la grille de 2 mm, T1 */
    async mniQcTemplate() {
      if (this._mqT) return this._mqT;
      const ts = this.anatAsset('template_spm');
      if (!ts) throw new Error('gabarit absent');
      const rd = k => SV.Nifti.read(SV.b64ToArray(ts[k], Uint8Array)),
        [gm, wm, csf] = await Promise.all([rd('gm'), rd('wm'), rd('csf')]),
        t1 = (await this.tplVolumes()).t1;
      const n = gm.data.length,
        cls = new Uint8Array(n),
        sc = v => v.slope || 1;
      const norm = gm.data.constructor === Float32Array || gm.data.constructor === Float64Array ? 1 : 255; // probabilités en octets (0–255) ou en réels
      for (let t = 0; t < n; t++) {
        const g = gm.data[t] * sc(gm),
          w = wm.data[t] * sc(wm),
          c = csf.data[t] * sc(csf),
          mx = Math.max(g, w, c);
        if (g + w + c < 0.5 * norm) continue;
        cls[t] = mx === w ? 2 : mx === g ? 1 : 3;
      }
      return (this._mqT = { cls: { dims: gm.dims, affine: gm.affine, data: cls }, t1 });
    },
    /** indices de recouvrement (Dice SG, SB) d'une transformation f, grille de 3 mm de l'anatomie du patient */
    mniQcDice(f, T) {
      const A = this.patientAnat,
        V = A.vepVol,
        [nx, ny, nz] = V.dims,
        aff = Array.from(V.affine),
        Ci = M4.inv(M4.from(Array.from(T.cls.affine))),
        [cx, cy, cz] = T.cls.dims,
        st = 3;
      let gP = 0,
        gT = 0,
        gI = 0,
        wP = 0,
        wT = 0,
        wI = 0;
      for (let k = 0; k < nz; k += st)
        for (let j = 0; j < ny; j += st)
          for (let i = 0; i < nx; i += st) {
            const v = V.data[i + nx * (j + ny * k)],
              pg = v >= 1 && v <= 162,
              pw = v === 200;
            const x = aff[0] * i + aff[1] * j + aff[2] * k + aff[3],
              y = aff[4] * i + aff[5] * j + aff[6] * k + aff[7],
              z = aff[8] * i + aff[9] * j + aff[10] * k + aff[11];
            if (!pg && !pw && !(v > 0)) {
              /* hors du cerveau du patient : on lit quand même le gabarit, pour les faux positifs */
            }
            const q = f([x, y, z]);
            if (!q) continue;
            const u = Math.round(Ci[0] * q[0] + Ci[1] * q[1] + Ci[2] * q[2] + Ci[3]),
              w = Math.round(Ci[4] * q[0] + Ci[5] * q[1] + Ci[6] * q[2] + Ci[7]),
              s2 = Math.round(Ci[8] * q[0] + Ci[9] * q[1] + Ci[10] * q[2] + Ci[11]);
            const c =
                u >= 0 && w >= 0 && s2 >= 0 && u < cx && w < cy && s2 < cz ? T.cls.data[u + cx * (w + cy * s2)] : 0,
              tg = c === 1,
              tw = c === 2;
            if (pg) gP++;
            if (tg) gT++;
            if (pg && tg) gI++;
            if (pw) wP++;
            if (tw) wT++;
            if (pw && tw) wI++;
          }
      return { gm: gP + gT ? (2 * gI) / (gP + gT) : null, wm: wP + wT ? (2 * wI) / (wP + wT) : null };
    },
    /** carte de l'écran Imagerie */
    renderMniQcCard(box) {
      if (!box) return;
      const d = this.dossier,
        an = d && d.anatomy,
        A = this.patientAnat;
      if (!an || an.status !== 'done' || !A || !A.vepVol || !an.toTemplate) {
        box.innerHTML =
          '<div class="card-h">Recalage dans le MNI</div><div class="hint small">Calculez d’abord l’anatomie du patient : le recalage vers MNI en découle.</div>';
        return;
      }
      const Mn = an.mni,
        fine = Mn && Mn.method === 'elastix',
        cur = fine ? Mn : Mn || {},
        qc = cur.qc || null,
        val = !!cur.validated;
      box.innerHTML = `<div class="card-h">Recalage dans le MNI <span class="muted small">${fine ? 'fin (elastix)' : 'rapide'}</span><span class="spacer"></span>${val ? '<span class="vol-ok" title="validé">✓ validé</span>' : ''}</div>
        <div class="small">${qc ? `recouvrement avec le gabarit : substance grise <b>${nf(qc.gm)}</b>, blanche <b>${nf(qc.wm)}</b> (Dice)${fine && Mn.elastix && Mn.elastix.jac ? ` · repliements ${nf(Mn.elastix.jac.negPct)} %` : ''}` : '<span class="muted">contrôle non encore fait</span>'}${fine && Mn.previous ? ' · version rapide gardée' : ''}</div>
        <div class="btnrow"><button class="mini-btn primary" data-a="qc">Contrôle visuel…</button><button class="mini-btn${val ? ' on' : ''}" data-a="val" title="${val ? 'retirer la validation' : 'valider la transformation retenue, après contrôle visuel'}">${val ? '✓ validé' : 'valider'}</button></div>`;
      box.querySelector('[data-a=qc]').onclick = () => this.mniQcDialog();
      box.querySelector('[data-a=val]').onclick = () => {
        this.edit({}, () => {
          const o = an.mni || (an.mni = { method: 'affine', date: an.date || S.now() });
          S.setValidated(o, !o.validated, SV.Library.user);
        });
        this.renderMniQcCard(box);
      };
    },
    /** fenêtre de contrôle : trois coupes du T1 du patient, contours du gabarit ou damier, versions rapide / fine, indices */
    async mniQcDialog() {
      const d = this.dossier,
        an = d.anatomy,
        A = this.patientAnat,
        ref = S.refImaging(d);
      if (!A || !A.vepVol || !ref) return;
      const job = this.toast ? this.toast('Contrôle du recalage MNI : préparation…', 2000) : null;
      const maps = await this.mniQcMaps(),
        T = await this.mniQcTemplate(),
        G = A.vepVol,
        dims = G.dims.slice(0, 3),
        aff = M4.from(Array.from(G.affine));
      let bg;
      try {
        bg = SV.Vol.resample(await this.imagingVolume(ref), G, null);
      } catch (e) {
        this.toast('T1 de référence illisible', 3000);
        return;
      }
      const [lo, hi] = SV.Vol.quantiles(bg, [0.01, 0.995]),
        [tlo, thi] = SV.Vol.quantiles(T.t1, [0.01, 0.995]);
      const keys = ['fine', 'rapid'].filter(k => maps[k]);
      let ver = keys[0],
        mode = 'contours',
        cell = 4;
      const dice = {};
      for (const k of keys) dice[k] = this.mniQcDice(maps[k].f, T);
      // indices rangés avec la transformation (gardés : pas de recalcul)
      this.edit({}, () => {
        if (maps.fine) an.mni.qc = Object.assign({ date: S.now() }, dice.fine);
        if (maps.rapid) {
          const o = an.mni && an.mni.method === 'elastix' ? an.mni.previous : an.mni;
          if (o) o.qc = Object.assign({ date: S.now() }, dice.rapid);
          else
            an.mni = { method: 'affine', date: an.date || S.now(), qc: Object.assign({ date: S.now() }, dice.rapid) };
        }
      });
      const near = w => {
        let b = 0;
        for (let c = 1; c < 3; c++) if (Math.abs(aff[w * 4 + c]) > Math.abs(aff[w * 4 + b])) b = c;
        return b;
      };
      const AX = [near(0), near(1), near(2)];
      const VIEW = [
        { n: AX[2], hx: AX[0], vx: AX[1], fH: aff[AX[0]] < 0, fV: aff[4 + AX[1]] > 0, name: 'axiale' },
        { n: AX[1], hx: AX[0], vx: AX[2], fH: aff[AX[0]] < 0, fV: aff[8 + AX[2]] > 0, name: 'coronale' },
        { n: AX[0], hx: AX[1], vx: AX[2], fH: aff[4 + AX[1]] > 0, fV: aff[8 + AX[2]] > 0, name: 'sagittale' },
      ];
      // coupes de départ : MNI (0, −18, 10) ramené chez le patient par l'inverse affine
      const Ti = M4.inv(M4.from(Array.from(an.toTemplate))),
        p0 = M4.apply(Ti, 0, -18, 10),
        v0 = M4.apply(M4.inv(aff), ...p0),
        pos = v0.map((v, c) => Math.max(0, Math.min(dims[c] - 1, Math.round(v))));
      const Ci = M4.inv(M4.from(Array.from(T.cls.affine))),
        Ct = M4.inv(M4.from(Array.from(T.t1.affine))),
        [cx, cy, cz] = T.cls.dims,
        [tx, ty, tz] = T.t1.dims;
      const box = h(
        'div',
        'vb-dlg',
        `<div class="vb-card mq"><div class="vb-head"><b>Contrôle du recalage dans le MNI</b><span class="muted small">coupes du T1 du patient ; gabarit porté par la transformation : les contours doivent suivre le bord du cerveau et l’interface substance grise / blanche du patient</span><span class="spacer"></span><button class="mini-btn" data-a="x">✕</button></div>
        <div class="vb-tools">${keys.length > 1 ? `<span class="seg">${keys.map(k => `<button data-ver="${k}">${esc(maps[k].label)}</button>`).join('')}</span>` : `<span class="muted">${esc(maps[ver].label)}</span>`}<span class="seg"><button data-m="contours">contours du gabarit</button><button data-m="damier">damier patient / gabarit</button><button data-m="tpl">gabarit seul</button></span><span class="seg mq-cell" title="taille des cases du damier"><button data-cell="3">cases fines</button><button data-cell="4">moyennes</button><button data-cell="5">larges</button></span><span class="mq-leg small"><i class="mq-sw p"></i>patient <i class="mq-sw t"></i>gabarit</span><span class="spacer"></span>
          <span class="small">${keys.map(k => `${esc(maps[k].label)} : SG <b>${nf(dice[k].gm)}</b> · SB <b>${nf(dice[k].wm)}</b>`).join(' &nbsp;|&nbsp; ')} <span class="muted">(Dice, grille de 3 mm)</span></span></div>
        <div class="vb-views mq3"></div><div class="vb-foot"><span class="muted small mq-note"></span><span class="spacer"></span><button class="primary" data-a="val">${an.mni && an.mni.validated ? '✓ validé' : 'Valider la transformation retenue'}</button></div></div>`
      );
      document.body.appendChild(box);
      const q = s => box.querySelector(s),
        vEl = q('.vb-views');
      const draw = () => {
        box.querySelectorAll('[data-ver]').forEach(b => b.classList.toggle('on', b.dataset.ver === ver));
        box.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
        q('.mq-note').textContent =
          (mode === 'contours'
            ? 'Rouge : bord du cerveau (et des ventricules) du gabarit · jaune : interface substance grise / blanche du gabarit.'
            : mode === 'damier'
              ? 'Cases grises : T1 du patient · cases ambrées : gabarit porté par la transformation ; les sillons, les ventricules et les bords doivent se prolonger d’une case à l’autre.'
              : 'Gabarit seul, porté par la transformation dans les coupes du patient.') +
          ' Dice : à comparer d’une version à l’autre (plus haut = meilleure superposition des tissus) ; la décision se prend sur les coupes.';
        box.querySelectorAll('[data-cell]').forEach(b => b.classList.toggle('on', +b.dataset.cell === cell));
        q('.mq-cell').hidden = q('.mq-leg').hidden = mode !== 'damier';
        const f = maps[ver].f;
        vEl.innerHTML = VIEW.map(
          (V, k) =>
            `<div class="vb-view" data-k="${k}"><div class="vb-vh"><b>${V.name}</b></div><canvas width="${dims[V.hx]}" height="${dims[V.vx]}"></canvas><input type="range" class="vb-sl" min="0" max="${dims[V.n] - 1}" value="${pos[V.n]}"></div>`
        ).join('');
        vEl.querySelectorAll('.vb-view').forEach(el => {
          const V = VIEW[+el.dataset.k],
            cv = el.querySelector('canvas'),
            W = cv.width,
            H = cv.height,
            g = cv.getContext('2d'),
            img = g.createImageData(W, H),
            cls = new Uint8Array(W * H),
            tv = new Float32Array(W * H),
            sc = 255 / Math.max(1e-6, hi - lo),
            tsc = 255 / Math.max(1e-6, thi - tlo);
          for (let v = 0; v < H; v++)
            for (let u = 0; u < W; u++) {
              const a = V.fH ? W - 1 - u : u,
                b = V.fV ? H - 1 - v : v,
                ijk = [0, 0, 0];
              ijk[V.n] = pos[V.n];
              ijk[V.hx] = a;
              ijk[V.vx] = b;
              const p = M4.apply(aff, ijk[0], ijk[1], ijk[2]),
                m = f(p),
                o = u + W * v;
              if (!m) continue;
              const c1 = M4.apply(Ci, m[0], m[1], m[2]).map(Math.round);
              cls[o] =
                c1[0] >= 0 && c1[1] >= 0 && c1[2] >= 0 && c1[0] < cx && c1[1] < cy && c1[2] < cz
                  ? T.cls.data[c1[0] + cx * (c1[1] + cy * c1[2])]
                  : 0;
              if (mode !== 'contours') {
                const c2 = M4.apply(Ct, m[0], m[1], m[2]);
                tv[o] = SV.Vol.sampleVox(T.t1, c2[0], c2[1], c2[2], 0);
              }
            }
          for (let v = 0; v < H; v++)
            for (let u = 0; u < W; u++) {
              const a = V.fH ? W - 1 - u : u,
                b = V.fV ? H - 1 - v : v,
                ijk = [0, 0, 0];
              ijk[V.n] = pos[V.n];
              ijk[V.hx] = a;
              ijk[V.vx] = b;
              const t = ijk[0] + dims[0] * (ijk[1] + dims[1] * ijk[2]),
                o = u + W * v;
              let gp = Math.max(0, Math.min(255, (bg.data[t] - lo) * sc)),
                gt = Math.max(0, Math.min(255, (tv[o] * (T.t1.slope || 1) + (T.t1.inter || 0) - tlo) * tsc)),
                R,
                Gc,
                B;
              // damier : cases du patient en gris, cases du gabarit teintées d'ambre (hors du gabarit : patient assombri, pour garder la tête)
              if (mode === 'tpl') R = Gc = B = gt;
              else if (mode === 'damier') {
                const chk = ((u >> cell) + (v >> cell)) & 1;
                if (!chk) R = Gc = B = gp;
                else if (cls[o] || tv[o] > 0) {
                  R = gt;
                  Gc = gt * 0.74;
                  B = gt * 0.38;
                } else {
                  R = gp * 0.3;
                  Gc = gp * 0.24;
                  B = gp * 0.14;
                }
              } else R = Gc = B = gp;
              if (mode === 'contours') {
                const c = cls[o],
                  br = c === 1 || c === 2,
                  e = (dx, dy) => {
                    const uu = u + dx,
                      vv = v + dy;
                    return uu < 0 || vv < 0 || uu >= W || vv >= H ? 0 : cls[uu + W * vv];
                  };
                const nb = [e(1, 0), e(-1, 0), e(0, 1), e(0, -1)];
                if (br && nb.some(x => x !== 1 && x !== 2)) {
                  R = 255;
                  Gc = 60;
                  B = 60;
                } else if (c === 2 && nb.some(x => x === 1)) {
                  R = 255;
                  Gc = 215;
                  B = 40;
                }
              }
              img.data[4 * o] = R;
              img.data[4 * o + 1] = Gc;
              img.data[4 * o + 2] = B;
              img.data[4 * o + 3] = 255;
            }
          g.putImageData(img, 0, 0);
          el.querySelector('.vb-sl').onchange = e => {
            pos[V.n] = +e.target.value;
            draw();
          };
        });
      };
      box.querySelectorAll('[data-ver]').forEach(
        b =>
          (b.onclick = () => {
            ver = b.dataset.ver;
            draw();
          })
      );
      box.querySelectorAll('[data-cell]').forEach(
        b =>
          (b.onclick = () => {
            cell = +b.dataset.cell;
            draw();
          })
      );
      box.querySelectorAll('[data-m]').forEach(
        b =>
          (b.onclick = () => {
            mode = b.dataset.m;
            draw();
          })
      );
      const close = () => {
        box.remove();
        window.removeEventListener('keydown', key, true);
        if (this.renderMniQcCard) this.renderMniQcCard(document.getElementById('imMniQc'));
      };
      const key = e => {
        if (e.key === 'Escape') {
          close();
          e.stopPropagation();
        }
      };
      window.addEventListener('keydown', key, true);
      q('[data-a=x]').onclick = close;
      q('[data-a=val]').onclick = () => {
        const o = this.edit({}, () => {
          const m = an.mni || (an.mni = { method: 'affine', date: an.date || S.now() });
          S.setValidated(m, !m.validated, SV.Library.user);
          return m;
        });
        q('[data-a=val]').textContent = o.validated ? '✓ validé' : 'Valider la transformation retenue';
      };
      draw();
      return box;
    },
  };
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
