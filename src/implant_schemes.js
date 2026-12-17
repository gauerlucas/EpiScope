/* EpiScope — implant_schemes.js (ligne v4, retours du 1er décembre) : les schémas d'implantation d'une SEEG sur une seule carte.
 *   Avant : un bouton « Projet ▾ » dans l'en-tête, un bloc replié « Implantation : réelle · calques » avec deux options, des cases
 *   de calques et un second menu — quatre endroits pour une seule question. Ici, une liste : une ligne par schéma (l'implantation
 *   réelle, chaque projet), avec le même geste partout —
 *     « en service »  : le schéma que montrent les vues et que citent les résultats (un seul à la fois) ;
 *     « Calque »      : montré en transparence par-dessus, pour comparer ;
 *     « ⋯ »           : renommer, dupliquer, supprimer (corbeille du dossier).
 *   Le modèle ne change pas (store.js : projets, adoption, retour au projet) ; `implantPanel` garde son nom et ses trois places. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  if (!A || !S) return;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC);
  };
  const COL = { plan: 'rgb(255,160,60)', real: 'rgb(76,156,255)' },
    nEl = (n, w) => `${n} électrode${n > 1 ? 's' : ''} ${w}${n > 1 ? 's' : ''}`;
  Object.assign(A, {
    /** lignes de la carte : [{ k, name, sub, on, color, use, layer, layerOn, project, frozen, why }] (sans DOM, sauf la couleur d'un calque) */
    schemeRows(ex) {
      const st = S.implantState(ex),
        I = ex.implant || {},
        adopted = !!st.adopted,
        locked = S.projectLocked(ex),
        P = ex.kind === 'seeg' ? S.projectsOf(ex) : [],
        rows = [];
      if (st.nReal)
        rows.push({
          k: 'real',
          name: 'Implantation réelle',
          sub: `${nEl(st.nReal, 'localisée')} sur le scanner · ${st.nChecked}/${st.nReal} vérifiée${st.nChecked > 1 ? 's' : ''}${adopted ? ' · en service depuis le ' + fmtDate(st.adopted) : ''}`,
          on: adopted || !st.nPlan,
          color: COL.real,
          use: adopted || !st.nPlan ? null : 'adopt',
          layer: !adopted && st.nPlan ? 'showReal' : null,
          layerOn: I.showReal !== false,
        });
      for (const p of P) {
        const frozen = adopted && p.active,
          n = p.active ? st.nPlan : p.n;
        if (p.active && !n && st.nReal && P.length === 1) continue; // pas de projet : l'implantation réelle est seule
        const lc = !p.active && this.implantLayerColor ? this.implantLayerColor(ex, 'pj:' + p.id) : null;
        rows.push({
          k: 'pj:' + p.id,
          project: p,
          frozen,
          name: p.name,
          sub: `${nEl(n, 'prévue')}${frozen && ex.implantPlan ? ' · figé le ' + fmtDate(ex.implantPlan.date) : ''}`,
          on: p.active && !adopted,
          color: p.active ? COL.plan : lc ? `rgb(${lc.join(',')})` : '',
          use: p.active ? (adopted ? 'revert' : null) : locked ? 'locked' : 'open',
          layer: frozen ? 'showPlan' : !p.active && !adopted && p.n ? 'pj' : null,
          layerOn: frozen ? !!I.showPlan : !!lc,
        });
      }
      return rows;
    },
    /** carte des schémas d'une exploration (planification, onglet Électrodes, Localisation › étape 5) */
    implantPanel(ex, compact) {
      const d = this.dossier,
        st = S.implantState(ex),
        I = ex.implant || (ex.implant = {}),
        adopted = !!st.adopted,
        locked = S.projectLocked(ex),
        rows = this.schemeRows(ex),
        el = h('div', 'sch' + (compact ? ' compact' : ''));
      const again = () => {
        const f = this.implantPanel(ex, compact);
        if (el.isConnected) el.replaceWith(f);
        if (this.implantPanelRefresh) this.implantPanelRefresh();
      };
      const others = this.implantLayerOptions ? this.implantLayerOptions(ex).filter(o => /^ex:/.test(o.key)) : [],
        nOn = this.implantLayerKeys ? this.implantLayerKeys(ex).filter(k => others.some(o => o.key === k)).length : 0;
      el.innerHTML = `<div class="sch-h"><b>Schémas d’implantation</b><span class="muted small">un seul est en service : celui des vues et des résultats ; les autres se montrent en calque</span></div>
        ${
          rows
            .map(
              r => `<div class="sch-row${r.on ? ' on' : ''}" data-k="${esc(r.k)}"><i class="sw" style="background:${r.color || 'transparent'}"></i><div class="sch-t"><b>${esc(r.name)}</b><div class="muted small">${esc(r.sub)}</div></div>
          ${r.on ? '<span class="tm tm-validated" title="schéma que montrent les vues et que citent les résultats">en service</span>' : r.use === 'locked' ? '<span class="muted small" title="des électrodes sont localisées : le projet posé ne change plus">—</span>' : `<button class="mini-btn" data-a="${r.use}" title="${r.use === 'adopt' ? 'les électrodes localisées deviennent le schéma de l’exploration ; le projet est gardé' : r.use === 'revert' ? 'revenir aux trajectoires prévues ; les électrodes localisées sont gardées' : 'travailler sur ce projet'}"${r.use === 'adopt' && !st.nReal ? ' disabled' : ''}>Mettre en service</button>`}
          ${r.layer ? `<button class="mini-btn sch-eye${r.layerOn ? ' on' : ''}" data-a="layer" aria-pressed="${r.layerOn}" title="montrer ce schéma en transparence par-dessus celui en service (3D et coupes)">Calque</button>` : ''}
          ${r.project ? '<button class="mini-btn sch-more" data-a="more" title="renommer, dupliquer, supprimer">⋯</button>' : ''}</div>`
            )
            .join('') || '<div class="hint">Aucun schéma : posez des électrodes, ou importez une planification.</div>'
        }
        ${!adopted && st.nReal && st.nPlan && st.nChecked < st.nReal ? `<div class="note small">${st.nReal - st.nChecked} électrode${st.nReal - st.nChecked > 1 ? 's' : ''} localisée${st.nReal - st.nChecked > 1 ? 's' : ''} pas encore vérifiée${st.nReal - st.nChecked > 1 ? 's' : ''} : vérifiez-les avant de mettre l’implantation réelle en service.</div>` : ''}
        ${!adopted && st.planOnly.length && st.nReal ? `<div class="muted small">Du projet, sans électrode localisée : ${st.planOnly.map(e => esc(e.name)).join(' ')} — elles quittent le schéma quand l’implantation réelle est mise en service (le projet reste en calque).</div>` : ''}
        <div class="sch-foot">${ex.kind === 'seeg' && st.nReal ? '<button class="mini-btn" data-a="loc" title="Retour à la localisation des plots sur le scanner : un plot se déplace, s’ajoute ou se retire, une électrode se refait. Ce qui en dépend est ensuite marqué « périmé ».">Corriger la localisation…</button>' : ''}${ex.kind === 'seeg' && !locked ? '<button class="mini-btn" data-a="new">＋ Nouveau projet</button>' : ''}${others.length ? `<button class="mini-btn${nOn ? ' on' : ''}" data-a="layers" title="montrer en calque l’implantation d’une autre exploration du patient">Autres explorations${nOn ? ' (' + nOn + ')' : ''} ▾</button>` : ''}${ex.kind === 'seeg' && this.projectMenu ? '<button class="mini-btn" data-a="all" title="reprendre le schéma d’une autre exploration, et le reste">Reprendre un schéma… ▾</button>' : ''}</div>`;
      const row = b => rows.find(r => r.k === b.closest('.sch-row').dataset.k);
      el.querySelectorAll('[data-a=adopt]').forEach(
        b =>
          (b.onclick = async () => {
            if (await this.implantAdopt(ex)) again();
          })
      );
      el.querySelectorAll('[data-a=revert]').forEach(
        b =>
          (b.onclick = async () => {
            if (await this.implantRevert(ex)) again();
          })
      );
      el.querySelectorAll('[data-a=open]').forEach(
        b =>
          (b.onclick = () => {
            const r = row(b);
            this.projectDo(ex, () => S.switchProject(d, ex, r.project.id), 'projet « ' + r.name + ' »');
            again();
          })
      );
      el.querySelectorAll('[data-a=layer]').forEach(
        b =>
          (b.onclick = () => {
            const r = row(b),
              on = !r.layerOn;
            if (r.layer === 'pj') this.setImplantLayer(ex, r.k, on);
            else {
              this.edit({ kind: 'exploration', id: ex.id, text: 'calques d’implantation' }, () => {
                I[r.layer] = on;
              });
              this.implantGhostsUpdate();
              if (this.sliceMarkers) this.sliceMarkers();
            }
            again();
          })
      );
      el.querySelectorAll('[data-a=more]').forEach(
        b =>
          (b.onclick = () => {
            const r = row(b),
              p = r.project,
              rc = b.getBoundingClientRect(),
              items = [{ head: p.name }];
            items.push({
              label: 'Renommer…',
              run: async () => {
                const nm = await SV.Dialog.askText('Nouveau nom du projet', p.name);
                if (nm && nm.trim()) {
                  this.projectDo(ex, () => S.renameProject(d, ex, p.id, nm), 'projet renommé');
                  again();
                }
              },
            });
            if (p.active && !locked)
              items.push({
                label: 'Dupliquer…',
                title: 'une variante de ce projet, à modifier sans toucher à l’original',
                run: async () => {
                  const nm = await SV.Dialog.askText('Nom de la copie', p.name + ' (variante)');
                  if (nm === null) return;
                  this.projectDo(ex, () => S.addProject(d, ex, { name: nm, copy: true }), 'projet dupliqué');
                  again();
                },
              });
            if (!(p.active && locked))
              items.push({
                label: 'Supprimer…',
                danger: true,
                title: 'le projet va à la corbeille du dossier',
                run: async () => {
                  if (
                    !(await SV.Dialog.ask(
                      `Supprimer le projet « ${p.name} » de ${ex.label} ? Il va à la corbeille du dossier.`
                    ))
                  )
                    return;
                  this.projectDo(ex, () => S.removeProject(d, ex, p.id), 'projet supprimé');
                  again();
                },
              });
            this.popupMenu(items, Math.min(rc.left, window.innerWidth - 300), rc.bottom + 4);
          })
      );
      {
        const lc = el.querySelector('[data-a=loc]');
        if (lc) lc.onclick = () => this.go({ stage: 'ex:' + ex.id, view: 'loc' });
      }
      const nw = el.querySelector('[data-a=new]');
      if (nw)
        nw.onclick = async () => {
          const nm = await SV.Dialog.askText('Nom du nouveau projet', '');
          if (nm === null) return;
          this.projectDo(ex, () => S.addProject(d, ex, { name: nm }), 'nouveau projet');
          again();
        };
      const ly = el.querySelector('[data-a=layers]');
      if (ly) ly.onclick = e => this.implantLayerMenu(ex, e.currentTarget, again);
      const al = el.querySelector('[data-a=all]');
      if (al) al.onclick = e => this.projectMenu(ex, e.currentTarget);
      return el;
    },
  });
})((window.SV = window.SV || {}));
