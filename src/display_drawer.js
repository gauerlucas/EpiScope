/* EpiScope — display_drawer.js (ligne v4) : tiroir « Affichage » (docs/V4.md, « Tiroir Affichage »).
 *   Un seul tiroir, ouvert par le même bouton dans tous les postes de travail, posé par-dessus les vues (épinglable : les
 *   vues lui laissent alors la place). Une ligne par chose affichée, avec deux interrupteurs — « 3D » et « Coupes » — et
 *   une opacité quand elle existe : la même liste conduit les deux vues. Un interrupteur en pointillé : sans objet dans
 *   cette vue, ou vue fermée. Sections : Images, Anatomie, Électrodes, Réseau, Données SEEG, Volumes et ROI, Vue 3D.
 *   Le tiroir ne garde aucun état à lui : il lit et écrit les réglages des vues (cfg d'une vue 3D, état des coupes), qui
 *   sont de l'état d'affichage. Les réglages rares restent dans les fenêtres détaillées, ouvertes depuis le pied du
 *   tiroir. SV.Display.rows : un outil ajoute ses lignes par SV.Display.add(groupe, ligne). */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    $ = id => document.getElementById(id),
    esc = SV.U.esc;
  const LSk = 'sv_display_v1',
    LS = SV.U.LS;
  const cfg = () => (A.viewer && A.viewer.cells[A.viewer.active || 0] ? A.viewer.cells[A.viewer.active || 0].cfg : {});
  const dockOn = () => !!(A.ui.dock && A.slices && A._ipHost === $('sliceDock'));
  const st = () => A.slvState();
  let quiet = 0;
  const MARK = new Set([
    'thermo',
    'stims',
    'ccep',
    'quant',
    'onsetMarks',
    'inter',
    'stimSet',
    'tcStatus',
    'electrodes',
  ]);
  /** réglage des vues 3D : la vue active (et les vues liées) ; toutes les vues en planification. Dans un poste à deux vues,
   *  chaque vue a son rôle (plot stimulé, cortex stimulé) : le tiroir règle celle qui est active et dit laquelle. */
  function set3(patch) {
    const V3 = A.viewer;
    if (!V3) return;
    const all = A.ui.wm === 'plan';
    if (all) for (let i = 0; i < V3.cells.length; i++) V3.setCellConfig(i, patch, true);
    else V3.setCellConfig(V3.active || 0, patch);
    if ((patch.slices3d !== undefined || patch.clip !== undefined) && A.updateSlices3d) A.updateSlices3d(true);
    if (Object.keys(patch).some(k => MARK.has(k)) && A.refreshMarkers) A.refreshMarkers();
    // commandes d'avant, gardées dans le DOM : à l'unisson
    for (const k of Object.keys(patch)) {
      const o = k === 'frontGlass' ? $('chkFrontGlass') : document.querySelector(`#dispChips input[data-k="${k}"]`);
      if (o && typeof patch[k] === 'boolean') o.checked = patch[k];
    }
    if (patch.opacity != null && $('opacRange')) $('opacRange').value = Math.round(patch.opacity * 100);
    if (V3.onCellChange) {
      quiet++;
      try {
        V3.onCellChange();
      } finally {
        quiet--;
      }
    }
    if (A.viewStatus) A.viewStatus();
  }
  const b3 = k => ({ get: () => !!cfg()[k], set: on => set3({ [k]: on }) });
  const o3 = k => ({ get: () => (cfg()[k] == null ? 1 : cfg()[k]), set: v => set3({ [k]: v }), min: 5 });
  const slMarks = () => {
    if (st().elec && A.electrodeCheckMarkers) A.electrodeCheckMarkers();
    else if (A.sliceMarkers) A.sliceMarkers();
    if (A.renderImagingBar) A.renderImagingBar();
  };
  const seeg = () => !!(A.state && (A.state.electrodes || []).length) && A.ui.wm !== 'plan';
  const net = () => !document.body.classList.contains('wm-tools');
  const imgName = im =>
    im
      ? im.derived && im.modality === 'other'
        ? im.label || im.derived.short
        : SV.Store.modalityText(im) + (im.derived ? ' · ' + (im.derived.short || 'dérivée') : '')
      : '';
  // ---------------------------------------------------------------- lignes
  const ROWS = [
    {
      g: 'Images',
      k: 'base',
      label: 'Image de base',
      hint: () =>
        dockOn() && A.slices.layers[0]
          ? A.slices.layers[0].name
          : A.anatMode === 'patient'
            ? 'IRM du patient'
            : 'T1 du gabarit MNI',
      d3: Object.assign(b3('slices3d'), { tip: 'coupes de l’image dans la vue 3D' }),
      sl: { get: () => true, fixed: true },
    },
    {
      g: 'Images',
      many: () =>
        !dockOn() || !A.dossier
          ? []
          : st()
              .overlays.map(o => ({ o, im: S.byId(A.dossier.imaging, o.id) }))
              .filter(x => x.im)
              .map(({ o, im }) => ({
                k: 'ov:' + o.id,
                label: imgName(im),
                hint: () => 'superposée',
                d3: null,
                sl: {
                  get: () => o.on !== false,
                  set: on => {
                    o.on = on;
                    if (A.updateImagingLayers) A.updateImagingLayers();
                  },
                },
                op: {
                  get: () => (o.opacity == null ? 0.5 : o.opacity),
                  set: v => {
                    o.opacity = v;
                    A.slices.updateLayer('ov:' + o.id, { opacity: v });
                    if (A.syncSlices3d) A.syncSlices3d();
                  },
                  min: 0,
                },
              })),
    },
    {
      g: 'Anatomie',
      k: 'cortex',
      label: 'Cortex',
      hint: () => (A.anatMode === 'patient' ? 'surface du patient' : 'gabarit'),
      d3: { get: () => true, fixed: true },
      sl: {
        get: () => !!(st().contours || {}).pial,
        set: on => {
          st().contours = Object.assign({}, st().contours, { pial: on });
          A.updateContours();
          A.renderImagingBar();
        },
        need: () => !!A.patientAnat,
        tip: 'contour de la surface piale',
      },
      op: o3('opacity'),
    },
    {
      g: 'Anatomie',
      k: 'white',
      label: 'Substance blanche',
      hint: () => 'contour',
      d3: null,
      sl: {
        get: () => !!(st().contours || {}).white,
        set: on => {
          st().contours = Object.assign({}, st().contours, { white: on });
          A.updateContours();
          A.renderImagingBar();
        },
        need: () => !!A.patientAnat,
      },
    },
    {
      g: 'Anatomie',
      k: 'deep',
      label: 'Structures profondes',
      d3: b3('sub'),
      sl: null,
      op: o3('subOpacity'),
      more: a => A.subMenu(a, A.viewer.active || 0),
    },
    {
      g: 'Anatomie',
      k: 'parc',
      label: 'Parcellation',
      hint: () => (A.anatMode === 'patient' ? 'VEP approché' : 'VEP du gabarit'),
      d3: Object.assign(b3('borders'), { tip: 'limites des régions sur le cortex' }),
      sl: {
        get: () => !!st().labels && st().labels !== 'none',
        set: on => {
          st().labels = on ? 'vep' : 'none';
          A.updateImagingLayers();
          A.renderImagingBar();
        },
        need: () => !!A.patientAnat,
        tip: 'calque de l’atlas',
      },
      op: {
        get: () => (st().labOpacity == null ? 0.35 : st().labOpacity),
        set: v => {
          st().labOpacity = v;
          if (A.slices) A.slices.updateLayer('lab', { opacity: v });
          if (A.syncSlices3d) A.syncSlices3d();
        },
        min: 0,
        need: () => dockOn() && !!A.patientAnat,
      },
    },
    {
      g: 'Électrodes',
      k: 'elec',
      label: 'Électrodes',
      hint: () => (A.state && A.state.electrodes ? A.state.electrodes.length : 0) + ' dans cette vue',
      d3: b3('electrodes'),
      sl: {
        get: () => st().showElec !== false,
        set: on => {
          st().showElec = on;
          slMarks();
        },
      },
      op: {
        get: () => (st().elecAlpha == null ? 1 : st().elecAlpha),
        set: v => A.setElecAlpha && A.setElecAlpha(v),
        min: 10,
        need: dockOn,
      },
    },
    { g: 'Électrodes', k: 'names', label: 'Noms', d3: b3('labels'), sl: null },
    { g: 'Réseau', when: net, k: 'fibers', label: 'Trajets', d3: b3('fibers'), sl: null },
    { g: 'Réseau', when: net, k: 'nodes', label: 'Nœuds', d3: b3('nodes'), sl: null },
    { g: 'Réseau', when: net, k: 'sync', label: 'Liens', d3: b3('sync'), sl: null },
    { g: 'Réseau', when: net, k: 'netLabels', label: 'Noms des régions', d3: b3('netLabels'), sl: null },
    { g: 'Réseau', when: net, k: 'hubLabels', label: 'Régions centrales (hubs)', d3: b3('hubLabels'), sl: null },
    {
      g: 'Données SEEG',
      when: () => seeg() && A.ui.wm === 'semioSeeg',
      k: 'onset',
      label: 'Début de crise',
      hint: () => {
        const z = A.currentSeizure && A.currentSeizure();
        return z ? z.label : '';
      },
      d3: { get: () => cfg().onsetMarks !== false, set: on => set3({ onsetMarks: on }) },
      sl: {
        get: () => st().showOnset !== false,
        set: on => {
          st().showOnset = on;
          slMarks();
        },
      },
    },
    {
      g: 'Données SEEG',
      when: seeg,
      k: 'quant',
      label: 'Quantification',
      pick: {
        list: () => (A.state.quant || []).map(q => [q.id, q.name]),
        get: () => cfg().quant || '',
        set: id => {
          const q = (A.state.quant || []).find(x => x.id === id);
          set3(q ? Object.assign({ electrodes: true }, A.quantViewCfg(q)) : { quant: null });
        },
      },
      sl: null,
    },
    {
      g: 'Données SEEG',
      when: () => seeg() && !!A.interEx && !!A.interEx() && A.interCats(A.interEx()).length > 0,
      k: 'inter',
      label: 'Intercritique pointé',
      hint: () => 'plots pointés dans l’onglet Intercritique',
      pick: {
        list: () =>
          [['all', 'Toutes les catégories (superposées)']].concat(A.interCats(A.interEx()).map(c => [c.id, c.label])),
        get: () => cfg().inter || '',
        set: id => A.interVisShow(id || null),
      },
      sl: null,
    },
    {
      g: 'Données SEEG',
      when: seeg,
      k: 'stims',
      label: 'Stimulations',
      hint: () =>
        ({
          all: 'réponse la plus forte',
          elec: 'crises et post-décharges',
          subj: 'subjectives',
          func: 'fonctionnelles',
        })[cfg().stimSet || 'all'],
      d3: b3('stims'),
      sl: null,
    },
    { g: 'Données SEEG', when: seeg, k: 'ccep', label: 'Réseau CCEP', d3: b3('ccep'), sl: null },
    {
      g: 'Données SEEG',
      when: seeg,
      k: 'thermo',
      label: 'Thermocoagulations',
      d3: b3('thermo'),
      sl: {
        get: () => !!st().showTc,
        set: on => {
          st().showTc = on;
          if (A.sliceThermo) A.sliceThermo();
          A.renderImagingBar();
        },
        tip: 'volume théorique de chaque thermocoagulation',
      },
    },
    {
      g: 'Volumes et ROI',
      k: 'rois',
      label: 'ROI et volumes',
      hint: () => {
        const d = A.dossier;
        if (!d) return '';
        const n = (d.rois || []).length,
          v = S.volumes ? S.volumes(d).length : 0;
        return n + ' ROI · ' + v + ' volume' + (v > 1 ? 's' : '');
      },
      both: {
        get: () => st().showRois !== false,
        set: on => {
          st().showRois = on;
          if (dockOn()) {
            A.sliceRois();
            A.updateImagingLayers();
            A.renderImagingBar();
          }
          if (A.viewerVolumes) A.viewerVolumes();
        },
      },
      more: a =>
        A.roiMenu && dockOn() ? A.roiMenu(a) : A.toast('ROI et volumes : ouvrez les coupes (« 3D + coupes »)'),
    },
  ];
  const extra = [];
  SV.Display = {
    rows: ROWS,
    add(group, row) {
      extra.push(Object.assign({ g: group }, row));
    },
  };
  const GROUPS = ['Images', 'Anatomie', 'Électrodes', 'Réseau', 'Données SEEG', 'Volumes et ROI'];
  /** préréglage d'un poste de travail (les mêmes valeurs que celles posées à l'entrée dans le poste) */
  /** variante de l'utilisateur pour un poste de travail : réglages d'affichage des vues 3D et des coupes (pas le choix d'un jeu
   *  ni d'une crise, qui dépendent du dossier) */
  const VAR_CFG = [
    'hemi',
    'opacity',
    'inflate',
    'frontGlass',
    'borders',
    'sub',
    'electrodes',
    'labels',
    'fibers',
    'nodes',
    'sync',
    'netLabels',
    'hubLabels',
    'stims',
    'thermo',
    'onsetMarks',
    'inter',
    'slices3d',
  ];
  const VAR_SL = ['labels', 'labOpacity', 'contours', 'showOnset', 'showElec', 'elecAlpha', 'showRois', 'showTc'];
  const variantOf = wm => ((LS.get(LSk) || {}).variants || {})[wm || ''] || null;
  function preset(wm) {
    const tools = !!wm && !['semio', 'semioSeeg'].includes(wm);
    return tools
      ? {
          fibers: false,
          nodes: false,
          sync: false,
          netLabels: false,
          hubLabels: false,
          electrodes: true,
          labels: true,
          opacity: wm === 'plan' ? 0.55 : 0.35,
          frontGlass: true,
          sub: true,
          borders: false,
          inflate: 0,
          hemi: 'both',
        }
      : {
          fibers: true,
          nodes: true,
          sync: true,
          netLabels: true,
          hubLabels: false,
          electrodes: true,
          labels: true,
          opacity: 1,
          frontGlass: false,
          sub: true,
          borders: false,
          inflate: 0,
          hemi: 'both',
        };
  }
  const WS = () => SV.Shell.WORKSPACES[A.ui.wm || 'semio'] || 'Sémiologie';
  const M = {
    /** lignes montrées maintenant, par section */
    displayRows() {
      const out = [];
      for (const r of ROWS.concat(extra)) {
        if (r.when && !r.when()) continue;
        if (r.many) {
          for (const x of r.many()) out.push(Object.assign({ g: r.g }, x));
        } else out.push(r);
      }
      return out;
    },
    displayDrawer(on) {
      const cur = $('dispDrawer');
      on = on == null ? !cur : !!on;
      const btn = $('btnDisp');
      if (!on) {
        if (cur) cur.remove();
        if (btn) btn.classList.remove('on');
        document.body.classList.remove('dd-open', 'dd-pinned');
        if (this.shellResized) setTimeout(() => this.shellResized(), 30);
        return;
      }
      if (this.closeMenu) this.closeMenu();
      // la vue active change (clic dans une autre vue) : le tiroir montre ses réglages
      if (this.viewer && !this.viewer._ddWrap) {
        const V3 = this.viewer,
          oc = V3.onCellChange;
        V3._ddWrap = true;
        V3.onCellChange = function () {
          const r = oc ? oc.apply(this, arguments) : undefined;
          if (!quiet && $('dispDrawer')) A.displayRender();
          if (A.viewStatus) A.viewStatus();
          return r;
        };
      }
      const host = $('viewSplit');
      if (!host) return;
      let el = cur;
      if (!el) {
        el = document.createElement('aside');
        el.id = 'dispDrawer';
        el.className = 'dd';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-label', 'Affichage');
        host.appendChild(el);
      }
      if (btn) btn.classList.add('on');
      document.body.classList.add('dd-open');
      const pinned = !!(LS.get(LSk) || {}).pinned && window.innerWidth >= 1500;
      document.body.classList.toggle('dd-pinned', pinned);
      this.displayRender();
      if (this.shellResized) setTimeout(() => this.shellResized(), 30);
    },
    displayRender() {
      const el = $('dispDrawer');
      if (!el || !this.viewer) return;
      const rows = this.displayRows(),
        dk = dockOn(),
        pinned = document.body.classList.contains('dd-pinned'),
        c = cfg(),
        keepTop = (el.querySelector('.dd-body') || {}).scrollTop || 0;
      const sw = (r, v) => {
        const x = r.both || r[v === '3' ? 'd3' : 'sl'],
          name = v === '3' ? '3D' : 'Coupes';
        if (!x)
          return `<button class="dd-sw na" disabled aria-label="${esc(r.label)} : sans objet dans ${v === '3' ? 'la vue 3D' : 'les coupes'}" title="sans objet ici">—</button>`;
        const closed = v === 's' && !dk,
          lack = !closed && x.need && !x.need(),
          on = !closed && !lack && x.get();
        if (closed || lack)
          return `<button class="dd-sw na" disabled title="${closed ? 'les coupes sont fermées : « 3D + coupes » dans la barre' : 'demande l’anatomie du patient (écran Imagerie)'}" aria-label="${esc(r.label)} dans les coupes : indisponible">—</button>`;
        return `<button class="dd-sw${on ? ' on' : ''}${x.fixed ? ' fixed' : ''}" data-k="${esc(r.k)}" data-v="${v}" aria-pressed="${on}" aria-label="${esc(r.label)} dans ${v === '3' ? 'la vue 3D' : 'les coupes'}"${x.fixed ? ' disabled' : ''} title="${esc(x.tip || name + (on ? ' : affiché' : ' : masqué'))}">${on ? 'oui' : 'non'}</button>`;
      };
      const line = r => {
        if (r.pick) {
          const L = r.pick.list(),
            v = r.pick.get();
          return `<div class="dd-row"><span class="dd-l">${esc(r.label)}</span><select class="dd-pick" data-k="${esc(r.k)}" aria-label="${esc(r.label)} affichée dans la vue 3D"><option value="">aucune</option>${L.map(([id, n]) => `<option value="${esc(id)}"${id === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;
        }
        const h = r.hint ? r.hint() : '',
          op = r.op && (!r.op.need || r.op.need()) ? r.op : null;
        return `<div class="dd-row"><span class="dd-l">${esc(r.label)}${h ? ` <small>${esc(h)}</small>` : ''}</span>${sw(r, '3')}${sw(r, 's')}${op ? `<input type="range" class="dd-op" data-k="${esc(r.k)}" min="${op.min || 0}" max="100" step="5" value="${Math.round(op.get() * 100)}" aria-label="Opacité : ${esc(r.label)}">` : '<span></span>'}${r.more ? `<button class="mini-btn dd-more" data-k="${esc(r.k)}" title="réglages de « ${esc(r.label)} »" aria-label="Réglages de ${esc(r.label)}">…</button>` : '<span></span>'}</div>`;
      };
      const seg = (k, opts) =>
        `<span class="seg">${opts.map(([v, l]) => `<button data-sk="${k}" data-val="${v}" class="${(c[k] || 'both') === v ? 'on' : ''}">${l}</button>`).join('')}</span>`;
      const multi = this.viewer.cells.length > 1,
        linked = !!($('chkLink') && $('chkLink').checked),
        cv2 = document.body.classList.contains('cv2');
      el.innerHTML = `<div class="dd-head"><b>Affichage</b><span class="muted small">${esc(WS())}${multi && !linked && this.ui.wm !== 'plan' ? ' · vue ' + ((this.viewer.active || 0) + 1) + ' (cliquez une vue pour régler l’autre)' : ''}</span><span class="spacer"></span><button class="mini-btn" data-a="pin" aria-pressed="${pinned}" title="Épinglé : le tiroir reste ouvert et les vues lui laissent la place (écran large)">${pinned ? 'Épinglé' : 'Épingler'}</button><button class="mini-btn" data-a="close" aria-label="Fermer le tiroir Affichage">✕</button></div>
        <div class="dd-body"><div class="dd-acts"><button class="mini-btn" data-a="reset" title="Réglages d’affichage de ce poste de travail tels qu’à son ouverture">Revenir au préréglage</button>${variantOf(this.ui.wm) ? '<button class="mini-btn" data-a="myvar" title="Reprendre les réglages d’affichage que vous avez enregistrés pour ce poste de travail">Ma variante</button>' : ''}<button class="mini-btn" data-a="savevar" title="Garde, pour vous et pour ce poste de travail, ce qui est affiché maintenant (interrupteurs et opacités) ; « Ma variante » y revient. Rien n’est écrit au dossier.">Enregistrer ma variante</button></div>
        <div class="dd-row dd-cols"><span></span><span>3D</span><span>Coupes</span><span>Opacité</span><span></span></div>
        ${GROUPS.map(g => {
          const R = rows.filter(r => r.g === g);
          return R.length ? `<p class="dd-h">${g}</p>${R.map(line).join('')}` : '';
        }).join('')}
        <p class="dd-h">Vue 3D</p>
        <div class="dd-row3"><span>Hémisphères</span>${seg('hemi', [
          ['both', 'les deux'],
          ['L', 'gauche'],
          ['R', 'droit'],
        ])}</div>
        <div class="dd-row3"><span>Gonflement</span><input type="range" data-r="infl" min="0" max="100" step="5" value="${Math.round((c.inflate || 0) * 100)}" aria-label="Gonflement du cortex"></div>
        <div class="dd-row3"><label class="chip" title="Cortex transparent : seule la surface la plus proche est dessinée"><input type="checkbox" data-pk="frontGlass"${c.frontGlass ? ' checked' : ''}> transparence : surface avant seule</label>${multi && !cv2 ? `<label class="chip" title="réglages appliqués à toutes les vues"><input type="checkbox" data-a="link"${linked ? ' checked' : ''}> vues liées</label>` : ''}</div>
        <p class="dd-h">Réglages détaillés</p>
        <div class="dd-foot">${[
          ['v3', 'Vue 3D…', true],
          ['seeg', 'SEEG…', seeg()],
          ['v2', 'Deux vues…', cv2],
          ['layers', 'Calques des coupes…', dk],
          ['multi', 'Par-dessus les coupes…', dk],
        ]
          .filter(x => x[2])
          .map(([k, l]) => `<button class="mini-btn" data-f="${k}">${l}</button>`)
          .join('')}</div></div>`;
      const body = el.querySelector('.dd-body');
      body.scrollTop = keepTop;
      const row = k => rows.find(r => r.k === k),
        re = () => this.displayRender();
      el.querySelectorAll('.dd-sw[data-k]').forEach(
        b =>
          (b.onclick = () => {
            const r = row(b.dataset.k),
              x = r.both || r[b.dataset.v === '3' ? 'd3' : 'sl'];
            x.set(!x.get());
            re();
          })
      );
      el.querySelectorAll('.dd-op').forEach(
        i =>
          (i.oninput = () => {
            const r = row(i.dataset.k);
            r.op.set(+i.value / 100);
          })
      );
      el.querySelectorAll('.dd-pick').forEach(
        s =>
          (s.onchange = () => {
            row(s.dataset.k).pick.set(s.value);
            re();
          })
      );
      el.querySelectorAll('.dd-more').forEach(
        b =>
          (b.onclick = ev => {
            ev.stopPropagation();
            row(b.dataset.k).more(b);
          })
      );
      el.querySelectorAll('[data-sk]').forEach(
        b =>
          (b.onclick = () => {
            set3({ [b.dataset.sk]: b.dataset.val });
            re();
          })
      );
      const inf = el.querySelector('[data-r=infl]');
      inf.oninput = () => {
        const o = $('inflRange');
        if (o) {
          o.value = inf.value;
          o.dispatchEvent(new Event('input', { bubbles: true }));
        } else set3({ inflate: +inf.value / 100 });
      };
      el.querySelector('[data-pk=frontGlass]').onchange = ev => set3({ frontGlass: ev.target.checked });
      const lk = el.querySelector('[data-a=link]');
      if (lk)
        lk.onchange = () => {
          const o = $('chkLink');
          if (o) {
            o.checked = lk.checked;
            o.dispatchEvent(new Event('change', { bubbles: true }));
          }
          re();
        };
      el.querySelector('[data-a=close]').onclick = () => this.displayDrawer(false);
      el.querySelector('[data-a=pin]').onclick = () => {
        const o = LS.get(LSk) || {};
        o.pinned = !pinned;
        LS.set(LSk, o);
        if (o.pinned && window.innerWidth < 1500)
          this.toast('Épingler demande un écran d’au moins 1500 px de large : le tiroir reste par-dessus les vues.');
        document.body.classList.toggle('dd-pinned', !!o.pinned && window.innerWidth >= 1500);
        re();
        if (this.shellResized) setTimeout(() => this.shellResized(), 30);
      };
      // « ma variante » : ce qui est affiché maintenant dans ce poste, gardé pour l'utilisateur (navigateur), jamais au dossier
      el.querySelector('[data-a=savevar]').onclick = () => {
        const o = LS.get(LSk) || {},
          c0 = cfg(),
          s0 = st(),
          v = { cfg: {}, sl: {} };
        for (const k of VAR_CFG) if (c0[k] !== undefined) v.cfg[k] = c0[k];
        for (const k of VAR_SL) if (s0[k] !== undefined) v.sl[k] = JSON.parse(JSON.stringify(s0[k]));
        o.variants = Object.assign({}, o.variants, { [this.ui.wm || '']: v });
        LS.set(LSk, o);
        re();
        this.toast('Variante enregistrée pour le poste « ' + WS() + ' »', 2500);
      };
      {
        const mv = el.querySelector('[data-a=myvar]');
        if (mv)
          mv.onclick = () => {
            const v = variantOf(this.ui.wm);
            if (!v) return;
            set3(Object.assign({}, v.cfg));
            const s = st();
            for (const [k, x] of Object.entries(v.sl || {})) s[k] = JSON.parse(JSON.stringify(x));
            if (dockOn()) {
              slMarks();
              if (this.sliceRois) this.sliceRois();
              if (this.updateContours) this.updateContours();
              if (this.updateImagingLayers) this.updateImagingLayers();
            }
            re();
            this.toast('Affichage : votre variante du poste « ' + WS() + ' »', 2500);
          };
      }
      el.querySelector('[data-a=reset]').onclick = () => {
        set3(preset(this.ui.wm));
        const s = st();
        s.showElec = true;
        s.showOnset = true;
        s.showRois = true;
        if (dockOn()) {
          slMarks();
          if (this.sliceRois) this.sliceRois();
        }
        re();
        this.toast('Affichage : préréglage du poste « ' + WS() + ' »', 2500);
      };
      const F = {
        v3: a => this.planMenu(a),
        seeg: a => this.seegDisplayMenu(a),
        v2: a => this.v2Menu(a),
        layers: a => this.layersMenu(a),
        multi: a => this.multiMenu(a),
      };
      el.querySelectorAll('[data-f]').forEach(
        b =>
          (b.onclick = ev => {
            ev.stopPropagation();
            F[b.dataset.f](b);
          })
      );
    },
  };
  Object.assign(A, M);
  // le tiroir suit ce qui change autour de lui ; non épinglé, il se ferme quand on change de poste
  const fresh = () => {
    if ($('dispDrawer')) A.displayRender();
  };
  SV.Bus.on('workmode:after', () => {
    if ($('dispDrawer') && !document.body.classList.contains('dd-pinned')) A.displayDrawer(false);
    else fresh();
  });
  SV.Bus.on('dock', fresh);
  SV.Bus.on('space', fresh);
  SV.Bus.on('nav:after', fresh);
  // le bouton « Affichage » de la barre ouvre le tiroir, dans tous les postes
  const start = () =>
    setTimeout(() => {
      const b = $('btnDisp');
      if (b) {
        b.textContent = 'Affichage';
        b.title =
          'Ce qui est affiché dans la vue 3D et dans les coupes : images, anatomie, électrodes, données SEEG, volumes';
        b.onclick = ev => {
          ev.stopPropagation();
          A.displayDrawer();
        };
      }
    }, 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  document.addEventListener('keydown', ev => {
    if (
      ev.key === 'Escape' &&
      $('dispDrawer') &&
      !document.body.classList.contains('dd-pinned') &&
      !A._menu &&
      ![...document.querySelectorAll('.modal')].some(m => !m.hidden)
    )
      A.displayDrawer(false);
  });
})((window.SV = window.SV || {}));
