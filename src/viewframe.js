/* EpiScope — viewframe.js (ligne v4) : barre de vue unique et ligne d'état (docs/V4.md, « Barre de vue »).
 *   Dans tous les postes de travail la barre garde le même ordre :
 *     à gauche   vues 3D (disposition), panneaux « 3D + coupes | 3D | Coupes », orientation ;
 *     à droite   outils du poste (tracé, vidéo, SEEG), espace « Patient | MNI », Affichage, Capture, agrandir.
 *   Un seul commutateur d'espace conduit la 3D et les coupes ; quand elles ne sont pas dans le même espace (anatomie du
 *   patient non calculée, stimulations toujours sur l'IRM du patient), la ligne d'état le dit.
 *   La ligne d'état, sous les vues : espace de chaque vue, curseur des coupes dans les deux espaces, conventions
 *   d'affichage, transformation vers le MNI en service avec sa marque. Rien ici n'écrit au dossier. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    $ = id => document.getElementById(id),
    esc = SV.U.esc;
  const LEFT = ['btnV2Center', 'layoutSel', 'paneSeg', 'viewSeg'],
    RIGHT = [
      'btnTrace',
      'btnVideo',
      'seegChip',
      'anatSwitch',
      'btnDisp',
      'btnV2Opts',
      'btnPlanOpts',
      'btnPng',
      'btnShellMax',
    ];
  const VIEW_FR = {
    latL: 'Latérale gauche',
    medL: 'Médiale gauche',
    latR: 'Latérale droite',
    medR: 'Médiale droite',
    sup: 'Supérieure',
    inf: 'Inférieure',
    ant: 'Antérieure',
    post: 'Postérieure',
  };
  const PANES = { both: '3D + coupes', '3d': '3D', slices: 'Coupes' };
  const f1 = v =>
    (Math.round(v * 10) / 10).toLocaleString(SV.LOC || 'fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const M = {
    /** remet la barre dans son ordre (d'autres modules y posent leurs boutons au démarrage) */
    viewbarOrder() {
      const row = document.querySelector('.viewbar .vrow:not(.sub)');
      if (!row) return;
      if (!$('paneSeg')) {
        const seg = document.createElement('div');
        seg.className = 'seg';
        seg.id = 'paneSeg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Panneaux');
        seg.title = 'Panneaux affichés : la vue 3D, les coupes de l’IRM, ou les deux côte à côte';
        seg.innerHTML = Object.keys(PANES)
          .map(k => `<button data-pane="${k}">${PANES[k]}</button>`)
          .join('');
        row.appendChild(seg);
        seg.querySelectorAll('[data-pane]').forEach(b => (b.onclick = () => this.setPanes(b.dataset.pane)));
      }
      let sp = row.querySelector(':scope > .spacer');
      if (!sp) {
        sp = document.createElement('span');
        sp.className = 'spacer';
        row.appendChild(sp);
      }
      const known = new Set(LEFT.concat(RIGHT)),
        others = [...row.children].filter(c => c !== sp && !known.has(c.id)),
        put = id => {
          const e = $(id);
          if (e && e.parentElement === row) row.appendChild(e);
        };
      LEFT.forEach(put);
      others.forEach(e => row.appendChild(e));
      row.appendChild(sp);
      RIGHT.forEach(put);
      document.body.classList.add('v4bar');
      this.panesSync();
      this.spaceSync();
      this.viewbarFit();
    },
    /** barre trop étroite pour tenir sur une rangée : l'orientation se replie en un bouton « Lat. G ▾ » qui ouvre la liste */
    viewbarFit() {
      const row = document.querySelector('.viewbar .vrow:not(.sub)'),
        seg = $('viewSeg');
      if (!row || !seg) return;
      const wraps = () => {
        const K = [...row.children].filter(c => c.offsetParent !== null && c.getBoundingClientRect().width > 0);
        return K.length > 1 && K[K.length - 1].offsetTop > K[0].offsetTop + 8;
      };
      row.classList.remove('vb-tight');
      if (wraps()) row.classList.add('vb-tight');
      if (!seg._tight) {
        seg._tight = true;
        seg.addEventListener(
          'click',
          ev => {
            const b = ev.target.closest('button');
            if (!b || !row.classList.contains('vb-tight') || !b.classList.contains('on')) return;
            ev.stopPropagation();
            const r = b.getBoundingClientRect();
            this.popupMenu(
              [
                { head: 'Orientation de la vue active' },
                ...[...seg.querySelectorAll('button')].map(x => ({
                  label: (x.classList.contains('on') ? '✓ ' : '') + (VIEW_FR[x.dataset.view] || x.textContent),
                  run: () => x.click(),
                })),
              ],
              r.left,
              r.bottom + 4
            );
          },
          true
        );
      }
    },
    /** panneaux : 'both' (3D et coupes), '3d', 'slices' */
    setPanes(k) {
      const want = k !== '3d';
      this._paneSlices = k === 'slices';
      const done = () => {
        this.panesSync();
        if (this.shellResized) setTimeout(() => this.shellResized(), 30);
      };
      if (!!this.ui.dock !== want && this.toggleDock) Promise.resolve(this.toggleDock(want)).then(done, done);
      else done();
    },
    panesNow() {
      return !this.ui.dock ? '3d' : this._paneSlices ? 'slices' : 'both';
    },
    panesSync() {
      if (!this.ui.dock) this._paneSlices = false;
      const k = this.panesNow();
      document.body.classList.toggle('pane-slices', k === 'slices');
      document.querySelectorAll('#paneSeg [data-pane]').forEach(b => b.classList.toggle('on', b.dataset.pane === k));
      this.viewStatus();
    },
    /** espace des vues : 'pat' (anatomie et IRM du patient) ou 'mni' (gabarit) — la 3D et les coupes ensemble */
    setSpace(sp) {
      const d = this.dossier,
        hasT1 = !!(d && S.refImaging(d));
      if (sp === 'mni') {
        this.setAnatomy('template');
        if (this.setDockSpace) this.setDockSpace('tpl');
      } else {
        if (this.patientAnat) this.setAnatomy('patient');
        else
          this.toast(
            this.ui.anatJob
              ? 'Anatomie du patient en cours de calcul : la vue 3D reste sur le gabarit MNI.'
              : hasT1
                ? 'Anatomie du patient non calculée (écran Imagerie) : la vue 3D reste sur le gabarit MNI, les coupes montrent l’IRM du patient.'
                : 'Aucune IRM du patient : importez son T1 (écran Imagerie).',
            5000
          );
        if (hasT1 && this.setDockSpace) this.setDockSpace('pat');
      }
      this.spaceSync();
    },
    /** espace de chaque vue → { v3: 'pat' | 'mni', sl: 'pat' | 'mni' | null (coupes fermées) } */
    spaceNow() {
      const open = !!this.ui.dock && !!this.dossier;
      return {
        v3: this.anatMode === 'patient' ? 'pat' : 'mni',
        sl: open ? ((this.slices ? this.slvSpace() : this.dockSpace()) === 'tpl' ? 'mni' : 'pat') : null,
      };
    },
    spaceSync() {
      const n = this.spaceNow(),
        mixed = n.sl && n.sl !== n.v3,
        ok = !!this.patientAnat;
      document.querySelectorAll('#anatSwitch [data-anat]').forEach(b => {
        const sp = b.dataset.anat === 'patient' ? 'pat' : 'mni';
        b.classList.toggle('on', n.v3 === sp && !mixed);
        b.classList.toggle('half', !!mixed);
        b.classList.toggle('dim', sp === 'pat' && !ok && !(this.dossier && S.refImaging(this.dossier)));
        b.title =
          sp === 'pat'
            ? ok
              ? 'Espace du patient : son anatomie en 3D, son IRM dans les coupes'
              : 'Espace du patient : son IRM dans les coupes ; son anatomie en 3D demande le calcul de l’écran Imagerie'
            : 'Espace MNI : gabarit ICBM 152 2009b en 3D et dans les coupes';
      });
      this.viewStatus();
    },
    /** ligne d'état sous les vues */
    viewStatus() {
      const foot = document.querySelector('.view-foot');
      if (!foot) return;
      let el = $('viewStatus');
      if (!el) {
        el = document.createElement('div');
        el.id = 'viewStatus';
        el.className = 'view-status';
        foot.insertBefore(el, foot.firstChild);
      }
      const d = this.dossier,
        n = this.spaceNow(),
        FR = { pat: 'patient', mni: 'MNI' },
        out = [];
      out.push(
        `<span class="vs-sp" title="Espace de chaque vue">${n.sl && n.sl !== n.v3 ? `3D : ${n.v3 === 'pat' ? 'anatomie du patient' : 'gabarit MNI'} · coupes : ${n.sl === 'pat' ? 'IRM du patient' : 'gabarit MNI'}` : n.v3 === 'pat' ? 'Espace du patient' : 'Espace MNI (gabarit)'}</span>`
      );
      // donnée affichée sur les plots : le jeu d'analyses de la vue active, avec sa marque
      {
        const c = this.viewer && this.viewer.activeCfg,
          q = c && c.quant && this.state ? (this.state.quant || []).find(x => x.id === c.quant) : null;
        let chip = '';
        if (q && d && SV.Trust) {
          try {
            chip = ' ' + SV.Trust.chip(SV.Trust.of.quant(d, q), { only: ['status'] });
          } catch (e) {
            chip = '';
          }
        }
        const SL = q && d && S.sourceLine ? S.sourceLine(d, q) : null;
        if (q)
          out.push(
            `<span class="vs-data" title="Jeu d’analyses affiché sur les plots de la vue active${SL ? ' — ' + esc(SL.text) : ''}">Affiché : ${esc(q.name)}${SL && SL.calc && !/^saisi/.test(SL.calc) ? ' · ' + esc(SL.calc) + (SL.by ? ' · ' + esc(SL.by) : '') : ''}${chip}</span>`
          );
      }
      if (n.sl && this.slices && this.slices.cursor) {
        const p = this.slices.cursor,
          mni = n.sl === 'mni' ? p : d && S.toMNI ? S.toMNI(d, p) : null,
          c = q => q.map(f1).join(' ');
        out.push(
          `<span class="vs-cur" title="Position du curseur des coupes, en millimètres">Curseur ${n.sl === 'pat' ? c(p) + ' (patient)' + (mni ? ' · ' + c(mni) + ' (MNI)' : '') : c(p) + ' (MNI)'}</span>`
        );
      }
      // tracé de la crise ouverte : rattaché, à rattacher, ou lu hors d'EpiScope (lot 3i)
      {
        const tt = this.szTraceText ? this.szTraceText() : '';
        if (tt)
          out.push(
            `<span class="vs-trace" title="Le tracé de la crise ouverte ; bouton « Tracé » de la barre">${esc(tt)}</span>`
          );
      }
      // région sous le curseur des coupes, avec d'où elle vient : la parcellisation du patient (mesuré) ou celle du gabarit (atlas)
      if (n.sl && this.slices && this.slices.cursor && this.atlas) {
        try {
          const p = this.slices.cursor,
            PA = this.patientAnat,
            pat = n.sl === 'pat' && PA && PA.labelWorld,
            l = pat
              ? PA.labelWorld.labelAt(p[0], p[1], p[2])
              : n.sl === 'mni' && this.vol
                ? this.vol.labelAt(p[0], p[1], p[2])
                : null;
          if (l != null) {
            const name =
              l >= 1 && l <= 162
                ? this.atlas.label(l)
                : l === 200
                  ? 'substance blanche'
                  : l === 201
                    ? 'LCR'
                    : l === 202
                      ? 'ventricule'
                      : '';
            if (name)
              out.push(
                `<span class="vs-reg" title="Région sous le curseur des coupes${pat ? ', d’après la parcellisation de l’IRM du patient' : ', d’après le gabarit MNI (pas d’après les images du patient)'}">${esc(name)} <span class="tm tm-ev tm-${pat ? 'measured' : 'atlas'}">${pat ? 'mesuré' : 'atlas'}</span></span>`
              );
          }
        } catch (e) {
          /* pas de volume d'étiquettes */
        }
      }
      if (n.sl && this.slices)
        out.push(
          `<span class="vs-conv" title="Conventions d’affichage">${this.slices.opts && this.slices.opts.radiological === false ? 'Coupes : gauche du patient à gauche' : 'Coupes : droite du patient à gauche (radiologique)'}</span>`
        );
      if (d && d.anatomy && S.mniMethod) {
        const m = S.mniMethod(d),
          an = d.anatomy,
          cur = an.mni || {},
          val = !!cur.validated,
          L = { affine: 'affine', elastix: 'recalage fin' };
        if (m)
          out.push(
            `<span class="vs-mni" title="Transformation en service entre l’IRM du patient et le MNI">T1 → MNI : ${esc(L[m] || 'non linéaire')} ${SV.Trust ? SV.Trust.chip({ status: val ? 'validated' : 'check', evidence: 'measured', why: val ? '' : 'transformation non validée (Imagerie › contrôle du MNI)' }, { only: ['status'] }) : ''}</span>`
          );
      }
      const html = out.join('');
      if (el._html !== html) {
        el._html = html;
        el.innerHTML = html;
      }
    },
  };
  Object.assign(A, M);
  let raf = 0;
  const soon = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      A.viewStatus();
    });
  };
  SV.Bus.on('workmode:after', () => {
    A.viewbarOrder();
  });
  SV.Bus.on('nav:after', () => {
    A.panesSync();
    A.spaceSync();
  });
  SV.Bus.on('dock', () => {
    A.panesSync();
    A.spaceSync();
  });
  SV.Bus.on('space', () => A.spaceSync());
  SV.Bus.on('cursor', soon);
  // retour de l'auteur (4 décembre) : les onglets d'une étape restent sur leur propre ligne, sous le parcours, à toute largeur — comme ceux du
  // Dossier ; l'essai du lot 3h (onglets sur la ligne du parcours quand l'écran est large) est retiré
  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => A.viewbarFit(), 80);
  });
  const start = () => setTimeout(() => A.viewbarOrder(), 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})((window.SV = window.SV || {}));
