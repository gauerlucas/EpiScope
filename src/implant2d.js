/* EpiScope — implant2d.js (v3.4.0 ; dessins tirés du gabarit : v3.6.0) : schéma d'implantation « classique », en 2D, à côté
 * des vues 3D.
 *
 * Fond : planches au trait tirées des surfaces du gabarit MNI de l'application (sheet_pro.js ; insula : planche de l'équipe
 * recalée sur le gabarit), à défaut contour et sillons calculés (brain_sheet.js) — mêmes coordonnées que la 3D : un point MNI
 * se place par simple projection orthogonale.
 * Pour chaque hémisphère implanté :
 *   - face latérale (en grand) : un point par électrode là où sa trajectoire passe sous la surface vue (entrée dans le
 *     cortex) ; amygdale et hippocampes (antérieur, postérieur) du gabarit en transparence ;
 *   - face mésiale (en miroir : antérieur du même côté que la latérale) : le plot le plus profond des électrodes qui atteignent
 *     les régions mésiales ou passent à moins de 20 mm de la ligne médiane ;
 *   - insula (opercules retirés) : le plot insulaire le plus profond ;
 *   - face inférieure : toutes les électrodes vues d'en bas, trajectoire prolongée hors du cortex jusqu'à l'étiquette ;
 *   - marqueurs pleins, rouge foncé à gauche, bleu foncé à droite ; étiquettes placées sans chevauchement ;
 *   - liste des électrodes : nom, cible profonde – cible externe (régions VEP du sujet).
 * Coordonnées : MNI (anatomie du patient : affichage → monde du T1 → MNI par S.toMNI, recalage fin compris). */
(function (SV) {
  'use strict';
  const esc = SV.U.esc;
  let DIRS = null;
  /** étiquettes sans chevauchement : pour chaque point, la première des positions candidates (à droite, à gauche, au-dessus,
   *  au-dessous, en diagonale, puis plus loin) qui ne recouvre ni une étiquette déjà posée ni un autre point ; sinon la moins
   *  chargée. pts = [{ x, y, t, r }], fs = taille de police (px du dessin) → [{ x, y, anchor }] */
  function placeLabels(pts, fs, W, H) {
    const boxes = [],
      dots = pts.map(p => [p.x - (p.r || 5), p.y - (p.r || 5), p.x + (p.r || 5), p.y + (p.r || 5)]),
      out = [];
    const ov = (a, b) =>
      Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
      Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const order = pts.map((p, i) => i).sort((i, j) => pts[i].y - pts[j].y || pts[i].x - pts[j].x);
    for (const i of order) {
      const p = pts[i],
        w = fs * 0.7 * String(p.t).length + 4,
        h = fs * 1.3,
        g = (p.r || 5) + 3;
      let best = null;
      for (const m of [1, 1.9, 2.8, 3.8])
        for (const [dx, dy] of [
          [1, -0.35],
          [-1, -0.35],
          [0, -1],
          [0, 1],
          [1, -1],
          [-1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const x0 = dx > 0 ? p.x + g * m : dx < 0 ? p.x - g * m - w : p.x - w / 2,
            yc = dy === -0.35 ? p.y : p.y + dy * (g * m + h / 2),
            b = [x0, yc - h / 2, x0 + w, yc + h / 2];
          let cost = b[0] < -10 || b[2] > W + 10 || b[1] < -10 || b[3] > H + 10 ? 1e5 : 0;
          for (const q of boxes) cost += ov(b, q) * 10;
          dots.forEach((q, k) => {
            if (k !== i) cost += ov(b, q) * 4;
          });
          cost += (m - 1) * 30;
          if (!best || cost < best.cost) best = { cost, b };
          if (cost === 0) break;
        }
      boxes.push(best.b);
      out[i] = { x: best.b[0] + 2, y: best.b[3] - h * 0.22, anchor: 'start' };
      if (best.cost === 0) continue;
    }
    return out;
  }
  // v3.6.0 — sillons de la planche (familles VEP du gabarit) : axe d'une région sulcale, ou frontière entre deux ensembles
  // de régions ; cls 'fis' : trait appuyé (scissure sylvienne, sillon central, pariéto-occipital, calcarin)
  const TEMPORAL = [
    'Temporal-pole',
    'T1-planum-polare',
    'Gyrus-of-Heschl',
    'T1-planum-temporale',
    'T1-lateral-anterior',
    'T1-lateral-posterior',
  ];
  const SHEET_LINES = {
    lat: [
      { axis: ['Central-sulcus-head-face', 'Central-sulcus-upper-limb'], cls: 'fis' },
      { axis: ['Precentral-sulcus-inferior-part', 'Precentral-sulcus-superior-part'] },
      { axis: ['Postcentral-sulcus'] },
      { axis: ['SFS-rostral', 'SFS-caudal'] },
      { axis: ['Inferior-frontal-sulcus'] },
      { axis: ['Intraparietal-sulcus'] },
      { axis: ['STS-anterior', 'STS-posterior'] },
      { axis: ['ITS-anterior', 'ITS-posterior'] },
      {
        a: TEMPORAL,
        b: [
          'F3-Pars-Orbitalis',
          'F3-Pars-triangularis',
          'F3-pars-opercularis',
          'Central-operculum',
          'Parietal-operculum',
          'Supramarginal-anterior',
          'Supramarginal-posterior',
          'Precentral-gyrus-head-face',
          'Postcentral-gyrus',
          'Orbito-frontal-cortex',
          'Inferior-frontal-sulcus',
          'Precentral-sulcus-inferior-part',
          'Central-sulcus-head-face',
          'Postcentral-sulcus',
        ],
        cls: 'fis',
      },
    ],
    med: [
      {
        a: [
          'Anterior-cingulate-cortex',
          'Middle-cingulate-cortex-anterior-part',
          'Middle-cingulate-cortex-posterior-part',
          'Posterior-cingulate-cortex-dorsal',
        ],
        b: [
          'F1-mesial-prefrontal',
          'PreSMA',
          'SMA',
          'Paracentral-lobule',
          'Frontal-pole',
          'Marginal-branch-of-the-cingulate-sulcus',
        ],
      },
      { axis: ['Marginal-branch-of-the-cingulate-sulcus'], min: 4 },
      { axis: ['Parieto-occipital-sulcus'], cls: 'fis' },
      { axis: ['Calcarine-sulcus'], cls: 'fis' },
      { axis: ['Collateral-sulcus'] },
    ],
    inf: [
      { axis: ['Collateral-sulcus'] },
      { axis: ['Occipito-temporal-sulcus'] },
      { a: ['Gyrus-rectus'], b: ['Orbito-frontal-cortex'] },
      {
        a: TEMPORAL.concat([
          'T2-anterior',
          'T2-posterior',
          'T3-anterior',
          'T3-posterior',
          'Fusiform-gyrus',
          'Parahippocampal-cortex',
          'Rhinal-cortex',
          'ITS-anterior',
          'ITS-posterior',
          'Collateral-sulcus',
          'Occipito-temporal-sulcus',
        ]),
        b: ['Orbito-frontal-cortex', 'Gyrus-rectus', 'F3-Pars-Orbitalis', 'Frontal-pole', 'Subcallosal-area'],
        cls: 'fis',
      },
    ],
  };
  const M = {
    /** électrodes en coordonnées MNI : { name, hemi, entry, tip, contacts: [{ k, p, label }], oblique, n, length, target } */
    implant2dElectrodes(els) {
      const A = this.atlas,
        mni = this.implant2dToMNI();
      const near = this.vepNearest.bind(this),
        name = l => (l >= 1 && l <= 162 && A ? A.label(l) : '');
      return (els || [])
        .filter(e => e && e.contacts && e.contacts.length)
        .map(e => {
          const cs = e.contacts.slice().sort((a, b) => (+a.k || 0) - (+b.k || 0)),
            deep = cs[0],
            sup = cs[cs.length - 1];
          // cible profonde et cible externe : région VEP du sujet la plus proche du plot le plus profond et du plus superficiel
          // (anatomie du patient si elle est calculée, sinon gabarit) — pas l'anatomie du dessin
          const tl = near(deep.xyz) || (e.targetIndex >= 1 && e.targetIndex <= 162 ? e.targetIndex : 0),
            ol = near(sup.xyz);
          return {
            name: e.name,
            hemi: e.hemi,
            entry: e.entry ? mni(e.entry) : null,
            tip: e.tip ? mni(e.tip) : mni(deep.xyz),
            contacts: e.contacts.map(c => ({ k: c.k, p: mni(c.xyz), label: near(c.xyz) || c.label })),
            oblique: (e.obliquity || 0) >= 15,
            n: e.nContacts || e.contacts.length,
            length: e.length || null,
            target: name(tl),
            outer: name(ol),
            targetCode: tl,
            outerCode: ol,
          };
        });
    },
    /** coordonnées affichées → MNI du gabarit sur lequel la planche est calée. Anatomie du patient : affichage → monde du T1
     *  (fromDisplay), puis affine vers le gabarit (toTemplate) — les mêmes « positions MNI » que la 3D en vue du gabarit :
     *  une électrode reste droite. Vue du gabarit : déjà en MNI. (Retour du 15 déc. : la déformation non linéaire de S.toMNI
     *  tordait les électrodes sur la planche ; les régions nommées restent lues dans l'anatomie du patient, vepNearest.) */
    implant2dToMNI() {
      const P = this.patientAnat,
        M4 = SV.Mat4;
      if (this.anatMode !== 'patient' || !P || !P.fromDisplay || !P.toTemplate) return p => p;
      return p => {
        const w = M4.apply(P.fromDisplay, p[0], p[1], p[2]);
        return M4.apply(P.toTemplate, w[0], w[1], w[2]);
      };
    },
    /** région VEP (1–162) la plus proche d'un point des coordonnées affichées : la région du point, sinon la plus proche sur des
     *  sphères de 1 à 12 mm (substance blanche, LCR, hors cerveau) ; anatomie du patient si elle est calculée, sinon gabarit */
    vepNearest(p, o) {
      if (!p) return o && o.mm ? { label: 0, mm: null } : 0;
      const A = this.patientAnat,
        M4 = SV.Mat4;
      let at = null;
      if (this.anatMode === 'patient' && A && A.labelWorld && A.fromDisplay)
        at = (x, y, z) => {
          const q = M4.apply(A.fromDisplay, x, y, z);
          return A.labelWorld.labelAt(q[0], q[1], q[2]);
        };
      else if (this.vol && this.vol.labelAt) at = (x, y, z) => this.vol.labelAt(x, y, z);
      if (!at) return 0;
      const ok = l => l >= 1 && l <= 162,
        l0 = at(p[0], p[1], p[2]);
      if (ok(l0)) return o && o.mm ? { label: l0, mm: 0 } : l0;
      if (!DIRS) {
        DIRS = [];
        const n = 42;
        for (let i = 0; i < n; i++) {
          const z = 1 - (2 * (i + 0.5)) / n,
            r = Math.sqrt(1 - z * z),
            t = i * 2.39996;
          DIRS.push([r * Math.cos(t), r * Math.sin(t), z]);
        }
      }
      for (let rad = 1; rad <= 12; rad++) {
        const votes = {};
        let best = 0,
          bn = 0;
        for (const d of DIRS) {
          const l = at(p[0] + d[0] * rad, p[1] + d[1] * rad, p[2] + d[2] * rad);
          if (ok(l)) {
            votes[l] = (votes[l] || 0) + 1;
            if (votes[l] > bn) {
              bn = votes[l];
              best = l;
            }
          }
        }
        if (best) return o && o.mm ? { label: best, mm: rad } : best;
      }
      return o && o.mm ? { label: 0, mm: null } : 0;
    },
    /** schéma 2D d'un hémisphère sur la planche d'implantation : projection latérale, faces latérale / mésiale / insula /
     *  inférieure, liste des électrodes */
    /** atlas du gabarit (l'anatomie du patient en hérite : Object.create) */
    implant2dTplAtlas() {
      let A = this.atlas;
      while (A && A.patient) A = Object.getPrototypeOf(A);
      return A;
    },
    /** planche d'une vue du gabarit (brain_sheet.js), mise en cache par le module */
    implant2dSheet(side, view) {
      const A = this.implant2dTplAtlas();
      if (!A || !A.hemis || !SV.BrainSheet) return null;
      const lobe = l => {
        const r = A.regions[l],
          m = r && A.db && A.db.regionByFamily.get(r.family);
        return m ? m.lobe : '';
      };
      const Hm = side === 'L' ? A.hemis.lh : A.hemis.rh,
        deep = side === 'L' ? [145, 146, 147] : [154, 155, 156];
      const fam = list =>
        (list || [])
          .map(f => {
            const r = A.famIndex && A.famIndex.get(f);
            return r ? r[side] : 0;
          })
          .filter(Boolean);
      const lines = SHEET_LINES[view]
        ? SHEET_LINES[view].map(Ln =>
            Object.assign({}, Ln, Ln.axis ? { axis: fam(Ln.axis) } : { a: fam(Ln.a), b: fam(Ln.b) })
          )
        : null;
      const pro = SV.SheetPro && SV.SheetPro[view] ? SV.SheetPro[view].d : null,
        ghost = view === 'lat' && SV.SheetPro && SV.SheetPro.ins ? SV.SheetPro.ins.d : null;
      return SV.BrainSheet.view(Hm, {
        side,
        view,
        s: 3.5,
        lines: pro ? null : lines,
        pro,
        ghost,
        labelAt: this.vol && this.vol.labelAt ? (x, y, z) => this.vol.labelAt(x, y, z) : null,
        isIns: l => lobe(l) === 'insula' || /insula/i.test((A.regions[l] || {}).name || ''),
        insBrevi: l => /brevi/i.test((A.regions[l] || {}).name || ''),
        subs: view === 'lat' || view === 'med' ? (A.subcortical || []).filter(x => deep.includes(x.index)) : [],
      });
    },
    /** schéma 2D d'un hémisphère sur les planches du gabarit : faces latérale, mésiale, insula, inférieure, liste des électrodes ;
     *  o.print : disposition de la page imprimée (latérale, insula, mésiale, inférieure) ; o.compact : deux hémisphères sur la
     *  page (étiquettes agrandies, le dessin étant réduit) */
    implant2dHtml(els, side, o) {
      o = o || {};
      const A = this.implant2dTplAtlas();
      if (!A || !A.hemis || !SV.BrainSheet) return '<div class="hint">Gabarit indisponible.</div>';
      const E = this.implant2dElectrodes(els).filter(e => e.hemi === side);
      if (!E.length) return '';
      const lobe = l => {
        const r = A.regions[l],
          m = r && A.db && A.db.regionByFamily.get(r.family);
        return m ? m.lobe : '';
      };
      const sys = l => {
        const r = A.regions[l],
          m = r && A.db && A.db.regionByFamily.get(r.family);
        return m ? m.system : '';
      };
      const nm = side === 'L' ? 'gauche' : 'droit',
        nf = side === 'L' ? 'gauche' : 'droite',
        pad = 12;
      // taille des étiquettes en unités du dessin (3,5 px/mm) selon la place à l'écran : une ligne, deux hémisphères, page A4
      const kL = o.print ? 1.8 : o.compact ? 2.1 : 1,
        kF = o.print ? 1.5 : o.compact ? 2.3 : 1.55,
        kI = o.print ? 1.9 : o.compact ? 2.2 : 1.5;
      const Vl = this.implant2dSheet(side, 'lat'),
        Vm = this.implant2dSheet(side, 'med'),
        Vi = this.implant2dSheet(side, 'ins'),
        Vf = this.implant2dSheet(side, 'inf');
      if (!Vl) return '<div class="hint">Gabarit indisponible.</div>';
      // marqueurs et étiquettes d'une vue : pts = [{ x, y, t (nom), r, tip }] ; étiquettes placées sans chevauchement
      const marks = (V, pts, fs) => {
        const L = placeLabels(pts, fs, V.W, V.H);
        let g = '';
        pts.forEach(p => {
          g += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r.toFixed(1)}" class="ie-e"><title>${esc(p.tip || p.t)}</title></circle>`;
        });
        pts.forEach((p, i) => {
          const l = L[i];
          g += `<text x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}" class="ie-n" style="font-size:${fs.toFixed(1)}px">${esc(p.t)}</text>`;
        });
        return g;
      };
      const deepest = C => C.reduce((m, c) => (!m || (+c.k || 0) < (+m.k || 0) ? c : m), null),
        outermost = C => C.reduce((m, c) => (!m || (+c.k || 0) > (+m.k || 0) ? c : m), null);
      // face latérale : point où la trajectoire (entrée → plot le plus profond) passe sous la surface vue ; à défaut, projection
      // de l'entrée (ou du plot le plus superficiel prolongé de 20 mm vers l'extérieur)
      const latG = V => {
        const pts = [];
        for (const e of E) {
          const dp = deepest(e.contacts),
            sp = outermost(e.contacts),
            tip = dp ? dp.p : e.tip;
          let ent = e.entry;
          if (!ent && sp && dp && sp !== dp) {
            const d = [sp.p[0] - dp.p[0], sp.p[1] - dp.p[1], sp.p[2] - dp.p[2]],
              n = Math.hypot(...d) || 1;
            ent = sp.p.map((v, c) => v + (d[c] / n) * 20);
          }
          if (!ent || !tip) continue;
          const q = V.enter(ent, tip) || V.uv(ent);
          pts.push({
            x: q[0],
            y: q[1],
            t: e.name,
            r: 6 * Math.sqrt(kL),
            tip: e.name + ' : entrée dans le cortex' + (e.target ? ' → ' + e.target : ''),
          });
        }
        return marks(V, pts, 14 * kL);
      };
      // faces mésiale et insula : un point par électrode, le plot le plus profond de la face
      const faceG = (V, sel) => {
        const pts = [];
        // vues côte à côte à la même largeur : étiquettes proportionnées à la largeur du dessin (l'insula, petite, est agrandie)
        const kv = o.print ? kF * (V.W < 400 ? 0.85 : 1) : kF * Math.max(0.45, Math.min(1, V.W / 640));
        for (const e of E) {
          const C = e.contacts.filter(c => sel(c, e));
          if (!C.length) continue;
          const c = deepest(C),
            q = V.uv(c.p);
          pts.push({
            x: q[0],
            y: q[1],
            t: e.name,
            r: 6.5 * Math.sqrt(kv),
            tip: `${e.name} : ${C.length} plot${C.length > 1 ? 's' : ''}`,
          });
        }
        // emprise des marqueurs et de leurs étiquettes hors du dessin : le cadre de la figure est élargi d'autant
        const fs = 16 * kv,
          ex = { left: 0, right: 0, top: 0, bottom: 0 };
        for (const p of pts) {
          const w = fs * 0.62 * p.t.length + 1.2 * fs;
          ex.left = Math.max(ex.left, -(p.x - w));
          ex.right = Math.max(ex.right, p.x + w - V.W);
          ex.top = Math.max(ex.top, -(p.y - 1.6 * fs));
          ex.bottom = Math.max(ex.bottom, p.y + 1.6 * fs - V.H);
        }
        faceG.ex = ex;
        return marks(V, pts, fs);
      };
      // face inférieure : plots, trajectoire prolongée hors du cortex (côté latéral), cercle et étiquette hors du dessin ;
      // étiquettes espacées verticalement (14 px au moins). Retour du 15 déc. : le trait vers l'étiquette part du bout externe
      // de l'électrode (plot le plus superficiel), plus court et moins de croisements ; la tige est dessinée à part, plus fine.
      const OUT = 40,
        latR = side === 'L',
        fI = 13 * kI,
        gI = Math.max(14, fI * 1.15);
      const infG = V => {
        const R = [];
        let g = '';
        for (const e of E) {
          if (!e.contacts.length) continue;
          const pts = e.contacts.map(c => V.uv(c.p)),
            a = V.uv(deepest(e.contacts).p),
            b = V.uv(outermost(e.contacts).p),
            xo = latR ? V.W + OUT : -OUT,
            yo = Math.abs(b[0] - a[0]) > 4 ? b[1] + ((b[1] - a[1]) / (b[0] - a[0])) * (xo - b[0]) : b[1];
          R.push({ e, pts, a, b, xo, yo: Math.max(6, Math.min(V.H - 6, yo)) });
        }
        R.sort((p, q) => p.yo - q.yo);
        for (let k = 1; k < R.length; k++) if (R[k].yo - R[k - 1].yo < gI) R[k].yo = R[k - 1].yo + gI;
        for (const r of R) {
          g += `<line x1="${r.a[0].toFixed(1)}" y1="${r.a[1].toFixed(1)}" x2="${r.b[0].toFixed(1)}" y2="${r.b[1].toFixed(1)}" class="ie-shaft"/>`;
          g += `<line x1="${r.b[0].toFixed(1)}" y1="${r.b[1].toFixed(1)}" x2="${r.xo.toFixed(1)}" y2="${r.yo.toFixed(1)}" class="ie-out"/>`;
          for (const [x, y] of r.pts) g += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="ie-c"/>`;
          g += `<circle cx="${r.xo.toFixed(1)}" cy="${r.yo.toFixed(1)}" r="5" class="ie-e"/><text x="${(r.xo + (latR ? 8 : -8)).toFixed(1)}" y="${(r.yo + 4).toFixed(1)}" class="ie-n" style="font-size:${fI.toFixed(1)}px"${latR ? '' : ' text-anchor="end"'}>${esc(r.e.name)}</text>`;
        }
        return g;
      };
      const sheet = V => {
        const P = V.paths;
        return `${P.ghost ? `<path d="${P.ghost}" class="i2d-ghost"/>` : ''}${(P.deep || []).map(d => `<path d="${d.d}" class="i2d-deep ${/Amygdala/.test(d.name) ? 'i2d-amy' : 'i2d-hip'}"/>`).join('')}${P.pro ? `<path d="${P.pro}" class="i2d-pro"/>` : ''}${P.sulci ? `<path d="${P.sulci}" class="i2d-sul"/>` : ''}${P.fis ? `<path d="${P.fis}" class="i2d-fis"/>` : ''}${P.wall ? `<path d="${P.wall}" class="i2d-wall"/>` : ''}${P.ins ? `<path d="${P.ins}" class="i2d-sul"/>` : ''}${P.outline ? `<path d="${P.outline}" class="i2d-out"/>` : ''}`;
      };
      const fig = (V, inner, cls, title, ex) => {
        ex = ex || {};
        const padL = pad + (ex.left || 0),
          padR = pad + (ex.right || 0),
          padT = pad + (ex.top || 0),
          padB = pad + (ex.bottom || 0);
        return `<figure class="i2d ${cls}"><svg viewBox="${-padL} ${-padT} ${V.W + padL + padR} ${V.H + padT + padB}" preserveAspectRatio="xMidYMid meet" role="img"><title>${esc(title)}</title><g class="i2d-sheet">${sheet(V)}</g>${inner}</svg></figure>`;
      };
      const MED = new Set(['mesial_temporal', 'prefrontal_mesial', 'posterior_medial']);
      const isIns = c => lobe(c.label) === 'insula',
        med = c => !isIns(c) && (Math.abs(c.p[0]) < 20 || MED.has(sys(c.label)) || lobe(c.label) === 'cingulate');
      const lat = fig(
        Vl,
        latG(Vl),
        'lat big',
        `Face latérale ${nf} : entrée des électrodes dans le cortex ; amygdale et hippocampe en transparence`
      );
      const mes = fig(
        Vm,
        faceG(Vm, med),
        'med',
        `Face mésiale ${nf} (en miroir) : plot le plus profond des électrodes atteignant les régions mésiales, ou à moins de 20 mm de la ligne médiane`
      );
      const insG = faceG(Vi, isIns),
        insX = faceG.ex,
        ins = fig(Vi, insG, 'ins', `Insula ${nf} (opercules retirés) : plot insulaire le plus profond`, insX);
      const inf = fig(
        Vf,
        infG(Vf),
        'inf',
        `Face inférieure ${nf} : toutes les électrodes, vues d’en bas`,
        latR ? { right: 40 + 4 * fI } : { left: 40 + 4 * fI }
      );
      if (o.print)
        return `<div class="i2d-hemi s${side} i2d-print"><div class="ipg"><div class="ipg-lat">${lat}</div><div class="ipg-ins">${ins}</div><div class="ipg-med">${mes}</div><div class="ipg-inf">${inf}</div></div></div>`;
      // liste : nom, cible profonde – cible externe (sans le nombre de plots)
      const sfx = side === 'L' ? / (G|L)$/ : / (D|R)$/,
        clean = l => (!l || /^[—–-]$/.test(l) ? '' : l.replace(sfx, ''));
      const tgt = e => {
        const t = clean(e.target),
          o = clean(e.outer);
        return o && o !== t ? (t ? t + ' – ' + o : o) : t;
      };
      const tab = `<div class="i2d-t">${E.slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
        .map(
          e =>
            `<span class="i2d-e" title="${esc((e.oblique ? 'oblique · ' : '') + (e.length ? Math.round(e.length) + ' mm' : ''))}"><b>${esc(e.name)}</b>${e.oblique ? '<span class="muted"> ⟋</span>' : ''} : ${esc(tgt(e))}</span>`
        )
        .join('')}</div>`;
      return `<div class="i2d-hemi s${side}"><div class="i2d-h"><span class="pr-sidebadge pr-side${side}">${side === 'L' ? 'G' : 'D'}</span> ${side === 'L' ? 'Hémisphère GAUCHE' : 'Hémisphère DROIT'} <span class="muted">${E.length} électrode${E.length > 1 ? 's' : ''}</span></div><div class="i2d-grid">${lat}<div class="i2d-faces">${mes}${ins}${inf}</div></div>${tab}</div>`;
    },
  };
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
