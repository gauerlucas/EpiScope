/* EpiScope — split_cols.js : colonnes d'une page redimensionnables à la souris (SV.SplitCols), largeurs gardées sur le poste.
 *   Retour de l'auteur (15 déc. au soir, Histoire de la maladie) : « trois panneaux verticaux dont la largeur peut être
 *   modifiée en glissant ». Composant commun : une grille CSS dont les enfants sont les colonnes ; une poignée est posée
 *   entre deux colonnes (glisser : partage la largeur des deux voisines ; double-clic : largeurs d'origine) ; largeurs en
 *   parts (fr) gardées par page dans le navigateur (`sv_splits`, comme les volets : préférence d'affichage du poste, jamais
 *   dans le dossier) ; sous `below` px de large, les colonnes s'empilent (poignées cachées).
 *     SV.SplitCols.mount(grille, { key, init: [1, 1.3, 1], min: 260, below: 980 })                                    */
(function (SV) {
  'use strict';
  const LS = SV.U.LS,
    KEY = 'sv_splits';
  function mount(grid, o) {
    if (!grid) return null;
    o = Object.assign({ min: 260, below: 980 }, o || {});
    const cols = [...grid.children].filter(c => !c.classList.contains('sc-grip')),
      n = cols.length;
    if (n < 2) return null;
    const init = (o.init && o.init.length === n ? o.init : cols.map(() => 1)).slice();
    const saved = (o.key && (LS.get(KEY) || {})[o.key]) || null;
    let fr = saved && saved.length === n && saved.every(v => v > 0) ? saved.slice() : init.slice();
    grid.classList.add('sc-grid');
    grid.querySelectorAll(':scope > .sc-grip').forEach(g => g.remove());
    const grips = [];
    for (let i = 0; i < n - 1; i++) {
      const g = document.createElement('div');
      g.className = 'sc-grip';
      g.title = 'Glisser pour élargir ou rétrécir les colonnes · double-clic : largeurs d’origine';
      g.setAttribute('role', 'separator');
      g.setAttribute('aria-orientation', 'vertical');
      cols[i].after(g);
      grips.push(g);
    }
    const stacked = () => grid.clientWidth > 0 && grid.clientWidth < o.below;
    const apply = () => {
      const st = stacked();
      grid.classList.toggle('sc-stack', st);
      grid.style.gridTemplateColumns = st
        ? '1fr'
        : fr.map(f => `minmax(${o.min}px, ${Math.round(f * 1000) / 1000}fr)`).join(' 14px ');
      for (const g of grips) g.hidden = st;
    };
    const save = () => {
      if (!o.key) return;
      const all = LS.get(KEY) || {};
      all[o.key] = fr.map(f => Math.round(f * 1000) / 1000);
      LS.set(KEY, all);
    };
    grips.forEach((g, i) => {
      g.addEventListener('pointerdown', e => {
        e.preventDefault();
        g.setPointerCapture(e.pointerId);
        const a = cols[i].getBoundingClientRect().width,
          b = cols[i + 1].getBoundingClientRect().width,
          s = fr[i] + fr[i + 1],
          x0 = e.clientX;
        document.body.classList.add('resizing');
        const mv = m => {
          const w = Math.max(o.min, Math.min(a + b - o.min, a + m.clientX - x0));
          fr[i] = (s * w) / (a + b);
          fr[i + 1] = s - fr[i];
          apply();
        };
        const up = () => {
          g.removeEventListener('pointermove', mv);
          g.removeEventListener('pointerup', up);
          document.body.classList.remove('resizing');
          save();
        };
        g.addEventListener('pointermove', mv);
        g.addEventListener('pointerup', up);
      });
      g.ondblclick = () => {
        fr = init.slice();
        if (o.key) {
          const all = LS.get(KEY) || {};
          delete all[o.key];
          LS.set(KEY, all);
        }
        apply();
      };
    });
    apply();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (!grid.isConnected) return ro.disconnect();
        if (grid.classList.contains('sc-stack') !== stacked()) apply();
      });
      ro.observe(grid);
    }
    return {
      widths: () => fr.slice(),
      reset: () => grips[0] && grips[0].ondblclick(),
    };
  }
  SV.SplitCols = { mount };
})((window.SV = window.SV || {}));
