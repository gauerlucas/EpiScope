/* EpiScope — results_board.js (ligne v4, lot 4a) : calculer / regarder / choisir (docs/V4.md, « Calculs gardés, un seul en service »).
 *   - tableau des résultats d'une exploration (`renderResultsBoard`) : une ligne par méthode, une colonne par crise, par
 *     tracé hors crise et pour l'exploration ; une pastille par calcul gardé, « ★ » sur celui qui est en service ;
 *   - détail d'un calcul (`resultDetailHtml`) : ligne de source, tracé, fenêtre, montage, réglages, ce qui a changé depuis,
 *     et ses actions — « Choisir », « Afficher dans les vues », « Ouvrir le tracé », « Comparer avec… », CSV, corbeille ;
 *   - la même fenêtre pour un jeu seul (`resultsOfSet`, ouverte de la ligne d'un jeu et des panneaux de méthode).
 *   Regarder n'écrit rien : seuls « Choisir » et la corbeille modifient le dossier (S.chooseComputation, S.trashComputation). */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    P = SV.Prov,
    L = SV.Library,
    esc = SV.U.esc;
  const p2 = n => String(n).padStart(2, '0');
  const STATE = {
    use: ['tm-validated', 'retenu'],
    auto: ['tm-check', 'à vérifier'],
    stale: ['tm-stale', 'périmé'],
    kept: ['', 'gardé'],
    legacy: ['tm-check', 'antérieur'],
  };
  const M = {
    /** état d'un calcul c = { r, n, inUse, chosen } du jeu q : { k, label, cls, why } */
    resultState(q, c) {
      const st = this.provStatus ? this.provStatus(q, c.r) : { state: 'current', reasons: [] };
      const k =
        st.state === 'stale'
          ? 'stale'
          : c.chosen
            ? 'use'
            : c.inUse
              ? st.state === 'legacy'
                ? 'legacy'
                : 'auto'
              : 'kept';
      const why =
        k === 'stale'
          ? st.reasons.join(' ; ')
          : k === 'use'
            ? 'retenu' + (q.choice.by ? ' par ' + q.choice.by : '') + (q.choice.at ? ' le ' + P.day(q.choice.at) : '')
            : k === 'auto'
              ? st.state === 'edited'
                ? 'valeurs modifiées à la main depuis le calcul'
                : st.state === 'old-method'
                  ? st.reasons.join(' ; ')
                  : 'en service parce que le dernier calculé ; pas encore retenu par un clinicien'
              : k === 'legacy'
                ? 'calculé avant la version 1.1 : réglages et tracé non enregistrés'
                : 'gardé à côté du calcul en service';
      return { k, label: STATE[k][1], cls: STATE[k][0], why, st };
    },
    /** pastille d'un calcul dans une case du tableau */
    resultChipHtml(q, c, sel, many) {
      const s = this.resultState(q, c),
        L2 = S.sourceLine(this.dossier, q, c.r);
      return `<button class="rb-chip tm ${s.cls}${c.inUse ? ' use' : ''}${sel === c.r.id ? ' sel' : ''}" data-q="${esc(q.id)}" data-r="${esc(c.r.id)}" title="${esc(L2.text + ' — ' + s.label + (s.why ? ' : ' + s.why : ''))}">${c.inUse ? '★ ' : ''}${p2(c.n)}${many ? ' <span class="rb-sub">' + esc(this.resultSetShort(q)) + '</span>' : ''}</button>`;
    },
    /** nom court d'un jeu quand une case en porte plusieurs (sous-mesure, bande) */
    resultSetShort(q) {
      const m = String(q.method || ''),
        sub = m.includes(':')
          ? m.split(':').slice(1).join(':')
          : m.includes('-')
            ? m.split('-').slice(1).join('-')
            : '';
      return (
        sub ||
        String(q.name || '')
          .split(' · ')[0]
          .slice(0, 18)
      );
    },
    /** tableau des résultats d'une exploration */
    renderResultsBoard(host, ex) {
      const d = this.dossier;
      if (!host || !d || !ex) return;
      const B = S.resultsBoard(d, ex),
        U = (this.ui.rbSel = this.ui.rbSel || {});
      const lost = S.orphanResults(d).filter(
        x => !x.r.scope || !x.r.scope.explorationId || x.r.scope.explorationId === ex.id
      ).length;
      if (!B.rows.length) {
        host.innerHTML = '';
        return;
      }
      const all = B.rows.flatMap(r =>
        r.cells.flatMap(c => (c || []).flatMap(x => x.comps.map(k => ({ q: x.q, c: k }))))
      );
      let cur = all.find(x => x.c.r.id === U[ex.id]) || null;
      const nCalc = all.length,
        nSets = (ex.quant || []).length;
      const head = B.cols
        .map(
          c =>
            `<th class="rb-col ${c.kind}"><b>${esc(c.label)}</b>${c.when ? `<span>${esc(c.when)}</span>` : ''}${c.rec ? `<span class="rb-rec" title="${esc(c.rec)}">${esc(c.rec)}</span>` : ''}</th>`
        )
        .join('');
      const rows = B.rows
        .map(
          r =>
            `<tr><th class="rb-m"><b>${esc(r.label)}</b>${r.level && SV.Trust ? ' ' + SV.Trust.chip(SV.Trust.of.method(r.method), { only: ['level'] }) : ''}</th>${r.cells
              .map(
                (cell, i) =>
                  `<td class="${B.cols[i].kind}">${
                    cell === null
                      ? '<span class="rb-na" title="La méthode ne s’applique pas à cette colonne">sans objet</span>'
                      : cell.length
                        ? cell
                            .map(x =>
                              x.comps.length
                                ? x.comps
                                    .map(k => this.resultChipHtml(x.q, k, cur && cur.c.r.id, cell.length > 1))
                                    .join('')
                                : `<span class="rb-chip rb-man" title="${esc(x.q.name || '')} : jeu saisi ou importé, sans calcul enregistré">${esc(String(x.q.name || 'saisi').slice(0, 22))}</span>`
                            )
                            .join(cell.length > 1 ? '<span class="rb-sep"></span>' : '')
                        : '<span class="rb-none" title="Non calculé">—</span>'
                  }</td>`
              )
              .join('')}</tr>`
        )
        .join('');
      host.innerHTML = `<div class="card rb" id="resultsBoard"><div class="rb-head"><b>Tableau des résultats</b><span class="muted">${nCalc} calcul${nCalc > 1 ? 's' : ''} gardé${nCalc > 1 ? 's' : ''} · ${nSets} jeu${nSets > 1 ? 'x' : ''}</span><span class="rb-help" title="Une case porte les calculs gardés pour cette méthode et cette crise (ou ce tracé). « ★ » : celui que lisent les vues, le staff et les rapports. Un nouveau calcul ne remplace jamais un calcul retenu : il se range à côté, et se choisit ici. Une pastille : d’où vient le calcul (tracé, fenêtre, réglages, auteur) et ce qui a changé depuis.">?</span><span class="spacer"></span>${host.closest('.modal') ? '' : '<button class="mini-btn rb-big" title="Le tableau en grand">⤢</button>'}<span class="rb-leg"><span class="rb-chip tm tm-validated use">★ 02</span> retenu <span class="rb-chip tm tm-check use">★ 01</span> en service, à vérifier <span class="rb-chip tm">03</span> gardé <span class="rb-chip tm tm-stale">01</span> périmé</span></div>
        <div class="rb-cols"><div class="rb-scroll"><table class="rb-t"><thead><tr><th class="rb-m">Méthode</th>${head}</tr></thead><tbody>${rows}</tbody></table>
          ${lost ? `<p class="hint small rb-lost">${lost} calcul${lost > 1 ? 's' : ''} d’un jeu retiré avant la ligne v4 reste${lost > 1 ? 'nt' : ''} au dossier sans jeu : Journal › « Remettre en ordre… » les range à la corbeille, avec leur jeu s’il y est encore.</p>` : ''}</div>
          <div class="rb-detail" id="rbDetail"${cur ? '' : ' hidden'}>${cur ? this.resultDetailHtml(cur.q, cur.c.r.id) : ''}</div></div></div>`;
      const redraw = () => this.renderResultsBoard(host, ex);
      host.querySelectorAll('.rb-t .rb-chip[data-r]').forEach(
        b =>
          (b.onclick = () => {
            U[ex.id] = U[ex.id] === b.dataset.r ? null : b.dataset.r;
            redraw();
          })
      );
      if (cur) this.resultDetailBind(host.querySelector('#rbDetail'), cur.q, cur.c.r.id, redraw);
      // audit P44 : le tableau à l'étroit dans le volet s'ouvre en grand (même tableau, même état)
      const big = host.querySelector('.rb-big');
      if (big)
        big.onclick = () => {
          const m = document.createElement('div');
          m.className = 'modal rb-big-modal';
          m.innerHTML =
            '<div class="modal-card" style="max-width:min(1200px,96vw)"><div class="modal-head"><b>Tableau des résultats</b><span class="spacer"></span><button class="close">✕</button></div><div class="rb-big-host"></div></div>';
          document.body.appendChild(m);
          const close = () => {
            m.remove();
            redraw();
          };
          m.querySelector('.close').onclick = close;
          m.onclick = e => {
            if (e.target === m) close();
          };
          this.renderResultsBoard(m.querySelector('.rb-big-host'), ex);
        };
    },
    /** détail d'un calcul du jeu q */
    resultDetailHtml(q, rid) {
      const d = this.dossier,
        C = S.computations(d, q),
        c = C.find(x => x.r.id === rid);
      if (!c) return '';
      const r = c.r,
        s = this.resultState(q, c),
        SL = S.sourceLine(d, q, r),
        inp = t => P.inputOf(r, t) || {};
      const rc = inp('recording'),
        w = inp('window'),
        mt = inp('montage'),
        xx = inp('excluded'),
        nv = Object.keys((r.outputs && r.outputs.values) || {}).length,
        Mx = P.METHODS[r.method] || {};
      const pr = P.paramText(r);
      const row = (k, v) => (v ? `<div class="rb-k">${k}</div><div class="rb-v">${v}</div>` : '');
      return `<div class="rb-d" data-q="${esc(q.id)}" data-r="${esc(r.id)}"><p class="rb-dh">Calcul sélectionné</p>
        <div class="rb-title"><b>${esc(SL.method)} · ${esc(SL.where || q.name || '')} · calcul ${p2(c.n)}</b> <span class="tm ${s.cls}" title="${esc(s.why)}">${s.label}</span>${c.inUse ? ' <span class="tm">en service</span>' : ''} ${SV.Trust ? SV.Trust.chip(SV.Trust.of.method(r.method), { only: ['level'] }) : ''}</div>
        ${s.k === 'stale' || (s.k === 'auto' && s.st.state !== 'current') ? `<div class="hint warn small">${esc(s.why)}</div>` : ''}
        <div class="rb-grid">${row('Jeu', esc(q.name || ''))}${row('Tracé', rc.title ? esc(rc.title) + (rc.fs ? ' · ' + Math.round(rc.fs) + ' Hz' : '') + (rc.sha256 ? ` <span class="mono muted" title="Empreinte SHA-256 du fichier : ${esc(rc.sha256)}">${esc(rc.sha256.slice(0, 10))}…</span>` : '') : esc(SL.rec))}
          ${row('Fenêtre', w.t0 != null ? `${(+w.t0).toFixed(1)} → ${w.t1 != null ? (+w.t1).toFixed(1) : '?'} s du tracé` : '')}
          ${row('Montage, voies', [mt.kind ? (mt.kind === 'mono' ? 'référence d’enregistrement' : mt.kind === 'bipolar' ? 'bipolaire' : mt.kind === 'car' ? 'moyenne commune' : esc(mt.kind)) : '', inp('channels').n ? `${inp('channels').n} voies <span class="muted" title="${esc((inp('channels').names || []).join(', '))}">(liste gardée avec le résultat)</span>` : '', nv ? nv + ' valeur' + (nv > 1 ? 's' : '') + ' sur les plots' : '', xx.voies && xx.voies.length + xx.plots.length ? xx.voies.length + xx.plots.length + ' exclusion(s)' : ''].filter(Boolean).join(' · '))}
          ${row('Réglages', pr ? esc(pr) : r.legacy ? 'non enregistrés' : '')}
          ${row('Calculé', [r.created ? P.day(r.created) : 'date inconnue', esc(r.by || ''), r.app && r.app.version ? 'EpiScope ' + esc(r.app.version) : ''].filter(Boolean).join(' · '))}
          ${row('Méthode', esc((Mx.label || r.method) + (r.sub ? ' · ' + r.sub : '') + ' · version ' + r.methodVersion) + (Mx.ref ? ` <span class="muted">(${esc(Mx.ref)})</span>` : ''))}
          ${row('Depuis ce calcul', r.legacy ? '' : s.st.state === 'stale' ? esc(s.st.reasons.join(' ; ')) : 'tracé, fenêtre, marques, réglages et correspondance des voies : inchangés')}
          ${row('Utilisé dans', c.inUse ? 'vues de l’exploration, staff et rapports (c’est le calcul du jeu)' : 'rien : gardé à côté du calcul en service')}</div>
        <div class="rb-acts">${
          c.inUse
            ? c.chosen
              ? '<button class="mini-btn" disabled>Retenu</button>'
              : '<button class="btn primary" data-a="choose" title="Marquer ce calcul comme retenu : un nouveau calcul ne le remplacera plus">Retenir ce calcul</button>'
            : `<button class="btn primary" data-a="choose" title="Ce calcul devient celui du jeu : vues, staff et rapports le lisent">Choisir</button>`
        }
          <button class="mini-btn" data-a="show"${c.inUse ? '' : ' disabled title="Les vues montrent le calcul en service : « Choisir » d’abord"'}>Afficher dans les vues</button>
          ${q.ieeg ? '<button class="mini-btn" data-a="open">Ouvrir le tracé</button>' : ''}${q.ieeg && !r.legacy ? '<button class="mini-btn" data-a="rerun" title="Rouvre le tracé avec les entrées notées par ce calcul : crise ou plage, montage, fenêtre et réglages. Le calcul se relance du panneau et s’enregistre à côté des autres.">Relancer…</button>' : ''}${C.length > 1 ? '<button class="mini-btn" data-a="cmp">Comparer avec…</button>' : ''}<button class="mini-btn" data-a="csv">CSV</button>
          ${C.length > 1 || !c.inUse ? `<button class="mini-btn danger" data-a="trash" title="Corbeille du dossier : restaurable${c.inUse ? ' ; le calcul gardé le plus récent prend sa place' : ''}">Mettre à la corbeille…</button>` : '<button class="mini-btn danger" data-a="trash" disabled title="C’est le seul calcul de ce jeu : retirer le jeu lui-même (il emporte son calcul à la corbeille)">Mettre à la corbeille…</button>'}</div>
        <p class="hint small rb-src">${esc(SL.text)}<br>Cette ligne accompagne le résultat sous les vues, dans le staff et dans les rapports.</p></div>`;
    },
    resultDetailBind(host, q, rid, redraw) {
      if (!host) return;
      const d = this.dossier,
        on = (a, fn) => host.querySelectorAll(`[data-a=${a}]`).forEach(b => (b.onclick = ev => fn(b, ev))),
        r = S.resultById(d, rid),
        C = () => S.computations(d, q);
      const ex = d.explorations.find(e => (e.quant || []).includes(q)) || null,
        n = () => (C().find(x => x.r.id === rid) || {}).n || 0;
      on('choose', () => {
        const was = q.resultId !== rid;
        this.edit({ kind: 'exploration', id: ex && ex.id, text: `calcul ${p2(n())} retenu — ${q.name || ''}` }, () =>
          S.chooseComputation(d, q, rid, (L && L.user) || '')
        );
        if (was) {
          if (this.seegChanged) this.seegChanged();
          if (this.refreshMarkers) this.refreshMarkers();
        }
        if (this.viewStatus) this.viewStatus();
        redraw();
        this.toast(
          was
            ? `Calcul ${p2(n())} choisi : c’est lui que lisent les vues, le staff et les rapports`
            : `Calcul ${p2(n())} retenu`,
          4000
        );
      });
      on('trash', async () => {
        const inUse = q.resultId === rid;
        if (
          !(await SV.Dialog.ask(
            `Mettre le calcul ${p2(n())} de « ${q.name || ''} » à la corbeille du dossier ? Il reste restaurable.${inUse ? '\n\nC’est le calcul en service : le calcul gardé le plus récent prendra sa place dans les vues, le staff et les rapports.' : ''}`
          ))
        )
          return;
        this.edit({ kind: 'exploration', id: ex && ex.id, text: 'calcul mis à la corbeille' }, () =>
          S.trashComputation(d, q, rid)
        );
        if (inUse) {
          if (this.seegChanged) this.seegChanged();
          if (this.refreshMarkers) this.refreshMarkers();
          if (this.viewStatus) this.viewStatus();
        }
        redraw();
      });
      on('rerun', () => this.resultRerun(q, rid));
      on('csv', () => {
        const V = (r.outputs && r.outputs.values) || {},
          SL = S.sourceLine(d, q, r),
          lines = [
            `# EpiScope — ${SL.text}${r.legacy ? '' : ' — résultat ' + r.id}`,
            'plot;valeur',
            ...Object.keys(V).map(k => `${k};${String(V[k]).replace('.', ',')}`),
          ];
        this.download(
          `${(q.name || 'jeu').replace(/[^\w\-]+/g, '_')}_calcul${p2(n())}_${(r.created || 'ancien').slice(0, 10)}.csv`,
          '﻿' + lines.join('\r\n'),
          'text/csv;charset=utf-8'
        );
      });
      on('show', () => {
        if (!ex) return;
        const st = ex.kind === 'seeg' ? 'apercu' : 'apercu';
        if (this.viewer && this.quantViewCfg && this.state && (this.state.quant || []).includes(q)) {
          this.viewer.setCellConfig(this.viewer.active, this.quantViewCfg(q), true);
          if (this.refreshMarkers) this.refreshMarkers();
          if (this.viewStatus) this.viewStatus();
          this.toast(`« ${q.name} » affiché sur les plots de la vue 3D active`, 3500);
          if (document.querySelector('.modal.rb-modal')) document.querySelector('.modal.rb-modal').remove();
          if (this.loc && this.loc.view === 'analyses') this.go({ stage: this.loc.stage, view: st });
        } else this.toast('Ouvrir l’exploration pour afficher ce jeu dans ses vues');
      });
      on('open', () => {
        const rec = ex && (ex.recordings || []).find(x => x.id === q.ieeg);
        if (!rec) return this.toast('Tracé introuvable dans l’exploration');
        const m = document.querySelector('.modal.rb-modal');
        if (m) m.remove();
        if (this.ieegOpen) this.ieegOpen(rec);
      });
      on('cmp', (b, ev) => {
        const items = C()
          .filter(x => x.r.id !== rid)
          .map(x => ({
            label: `calcul ${p2(x.n)}${x.inUse ? ' (en service)' : ''} · ${x.r.created ? P.day(x.r.created) : 'antérieur'}${x.r.by ? ' · ' + x.r.by : ''}`,
            run: () => this.resultCompare(q, rid, x.r.id),
          }));
        if (items.length === 1) return items[0].run();
        const rc = b.getBoundingClientRect();
        this.popupMenu(items, rc.left, rc.bottom + 4);
      });
    },
    /** comparaison de deux calculs d'un même jeu : écart par plot, du plus grand au plus petit */
    resultCompare(q, a, b) {
      const d = this.dossier,
        C = S.computations(d, q),
        ca = C.find(x => x.r.id === a),
        cb = C.find(x => x.r.id === b);
      if (!ca || !cb) return;
      const Va = ca.r.outputs.values || {},
        Vb = cb.r.outputs.values || {},
        keys = [...new Set(Object.keys(Va).concat(Object.keys(Vb)))],
        f = v => (v == null ? '—' : String(Math.round(v * 1000) / 1000).replace('.', ','));
      const rows = keys
        .map(k => ({ k, a: Va[k], b: Vb[k], dv: Va[k] != null && Vb[k] != null ? Vb[k] - Va[k] : null }))
        .sort((x, y) => (y.dv == null ? Infinity : Math.abs(y.dv)) - (x.dv == null ? Infinity : Math.abs(x.dv)));
      const both = rows.filter(x => x.dv != null),
        n = both.length,
        mean = v => v.reduce((s, x) => s + x, 0) / (v.length || 1),
        ma = mean(both.map(x => x.a)),
        mb = mean(both.map(x => x.b));
      const cov = both.reduce((s, x) => s + (x.a - ma) * (x.b - mb), 0),
        va = both.reduce((s, x) => s + (x.a - ma) ** 2, 0),
        vb = both.reduce((s, x) => s + (x.b - mb) ** 2, 0),
        rr = n > 2 && va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : null;
      const top = k =>
          Object.entries(k)
            .sort((x, y) => y[1] - x[1])
            .slice(0, 5)
            .map(x => x[0]),
        ta = top(Va),
        tb = top(Vb),
        shared = ta.filter(x => tb.includes(x)).length;
      const m = document.createElement('div');
      m.className = 'modal rb-cmp';
      m.innerHTML = `<div class="modal-card" style="max-width:760px"><div class="modal-head"><b>Comparer — ${esc(q.name || '')}</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
        <p class="small">Calcul ${p2(ca.n)} (${esc(S.sourceLine(d, q, ca.r).calc)}) et calcul ${p2(cb.n)} (${esc(S.sourceLine(d, q, cb.r).calc)}).</p>
        <p class="small"><b>${n}</b> plot${n > 1 ? 's' : ''} en commun${keys.length - n ? `, ${keys.length - n} présent${keys.length - n > 1 ? 's' : ''} dans un seul` : ''}${rr != null ? ` · corrélation des valeurs : <b>${f(rr)}</b>` : ''} · ${shared} des 5 plots les plus forts sont les mêmes.</p>
        <div class="rb-cmpt"><table class="sf-t"><thead><tr><th>plot</th><th>calcul ${p2(ca.n)}</th><th>calcul ${p2(cb.n)}</th><th>écart</th></tr></thead><tbody>${rows
          .slice(0, 400)
          .map(
            x =>
              `<tr><td>${esc(x.k)}</td><td>${f(x.a)}</td><td>${f(x.b)}</td><td>${x.dv == null ? '' : (x.dv > 0 ? '+' : '') + f(x.dv)}</td></tr>`
          )
          .join('')}</tbody></table></div></div></div>`;
      document.body.appendChild(m);
      m.querySelector('.close').onclick = () => m.remove();
      m.onclick = e => {
        if (e.target === m) m.remove();
      };
    },
    /** lot 4 (fin) — relancer un calcul gardé à partir de ses entrées notées au dossier : le tracé, la crise ou la plage, le
     *  montage, la fenêtre et les réglages reviennent dans le panneau de la méthode ; le calcul se relance du panneau et
     *  s'enregistre à côté des autres. Seule la crise (ou la plage) active du tracé peut changer le dossier ; le reste est
     *  de l'état d'affichage. renvoie true si le tracé a été rouvert */
    async resultRerun(q, rid) {
      const d = this.dossier,
        r = S.resultById(d, rid),
        I = t => ((r && r.inputs) || []).find(x => x.type === t) || null;
      if (!r || r.legacy) {
        this.toast('Ce calcul n’a pas noté ses entrées : il ne peut pas être relancé tel quel', 5000);
        return false;
      }
      const ex = d.explorations.find(e => (e.quant || []).includes(q)),
        R = I('recording'),
        rec = ex && (ex.recordings || []).find(x => x.id === ((R && R.id) || q.ieeg));
      if (!rec) {
        this.toast('Le tracé de ce calcul n’est plus dans le dossier : il ne peut pas être relancé', 5000);
        return false;
      }
      const slot = String(q.method || r.method || '').split(':')[0],
        meth = P.methodOf(slot),
        W = I('window'),
        Mo = I('montage'),
        pr = JSON.parse(JSON.stringify(r.params || {}));
      const want = q.periodId
        ? rec.periodId !== q.periodId || !!rec.seizureId
        : !!(q.seizureId && rec.seizureId !== q.seizureId);
      if (want) this.recActivate(rec, q.periodId ? { period: q.periodId } : { sz: q.seizureId });
      if (Mo && Mo.kind) rec.view = Object.assign(rec.view || {}, { montage: Mo.kind });
      const own = S.REC_F.includes(slot);
      if (own) {
        const box = rec[slot] || (rec[slot] = {}),
          Pm = box.params || (box.params = {});
        Object.assign(Pm, pr);
        if (W && W.t0 != null && W.t1 != null) {
          Pm.start = W.t0;
          Pm.end = W.t1;
          Pm.auto = false;
        }
      }
      document.querySelectorAll('.modal.rb-modal').forEach(m => m.remove());
      await this.ieegOpen(rec, meth);
      const V = this._iev;
      if (!own && V && this.ieegGen && P.METHODS[meth] && P.METHODS[meth].compute) {
        const G = this.ieegGen(meth);
        Object.assign(G.P, pr);
        if (W && W.t0 != null && W.t1 != null) {
          G.win = { start: W.t0, end: W.t1 };
          G.auto = false;
        }
        if (this.ieegGenRender) this.ieegGenRender(meth);
      }
      const n = (S.computations(d, q).find(x => x.r.id === rid) || {}).n || 0;
      this.toast(
        `Entrées du calcul ${p2(n)} reprises (tracé, ${q.periodId ? 'plage, ' : q.seizureId ? 'crise, ' : ''}montage, fenêtre, réglages) : relancer le calcul, puis enregistrer pour le garder à côté`,
        7000
      );
      return true;
    },
    /** panneau d'une méthode dans la visionneuse (lot 4d) : la méthode, son niveau et sa référence, puis les calculs gardés de
     *  ce tracé pour elle — celui en service, son état, et l'accès aux autres. Ajouté sous le panneau à chaque rendu. */
    ieegCompsBlock() {
      const V = this._iev,
        d = this.dossier;
      if (!V || !V.side || !d || !V.rec) return;
      const old = V.side.querySelector('.ie-comps');
      if (old) old.remove();
      const meth = V.meth || 'ei',
        M0 = P.METHODS[meth];
      if (!M0) return;
      const sets = ((this.state && this.state.quant) || []).filter(
        q =>
          q.ieeg === V.rec.id &&
          P.methodOf(q.method) === meth &&
          (!q.seizureId || !V.rec.seizureId || q.seizureId === V.rec.seizureId)
      );
      const el = document.createElement('div');
      el.className = 'ie-comps';
      el.innerHTML = `<div class="ie-ch"><b>${esc(M0.label)}</b> ${SV.Trust ? SV.Trust.chip(SV.Trust.of.method(meth), { only: ['level'] }) : ''} <span class="muted small">${esc(M0.ref || '')} · version ${esc(M0.v)}</span></div>
        ${
          sets.length
            ? sets
                .map(q => {
                  const C = S.computations(d, q),
                    u = C.find(c => c.inUse),
                    s = u ? this.resultState(q, u) : null;
                  return `<div class="ie-cr" data-q="${esc(q.id)}"><span class="ie-cn" title="${esc(S.sourceLine(d, q).text)}">${esc(q.name || '')}</span><span class="muted small">${u ? 'calcul ' + p2(u.n) + ' en service' : 'saisi'}</span>${s ? `<span class="tm ${s.cls}" title="${esc(s.why)}">${s.label}</span>` : ''}<a data-a="comps">${C.length > 1 ? `calculs gardés (${C.length})` : 'détails'}</a></div>`;
                })
                .join('')
            : '<div class="muted small">Aucun calcul gardé pour ce tracé et cette méthode.</div>'
        }
        <p class="hint small">Enregistrer garde un nouveau calcul à côté des précédents. Regarder, filtrer des voies ou changer l’affichage n’en modifie aucun.</p>`;
      V.side.appendChild(el);
      el.querySelectorAll('[data-a=comps]').forEach(
        a =>
          (a.onclick = ev => {
            ev.preventDefault();
            this.resultsOfSet(a.closest('.ie-cr').dataset.q);
          })
      );
    },
    /** carte « Calculs gardés et réutilisés » du Journal (lot 4c) : recalages, passage au MNI, anatomie, volumes — en lecture seule */
    renderKeptProducts(host, before) {
      const d = this.dossier;
      if (!host || !d) return;
      const K = S.keptProducts(d),
        old = host.querySelector('.kp-card');
      if (old) old.remove();
      if (!K.length) return;
      const nq = d.explorations.reduce(
          (n, e) => n + (e.quant || []).reduce((m, q) => m + S.computations(d, q).length, 0),
          0
        ),
        sz = b =>
          b
            ? b > 1048576
              ? (b / 1048576).toFixed(1).replace('.', ',') + ' Mo'
              : Math.max(1, Math.round(b / 1024)) + ' ko'
            : '—';
      const st = x =>
        x.stale
          ? '<span class="tm tm-stale" title="Fait sur une autre image de référence que celle du dossier">périmé</span>'
          : x.validated
            ? '<span class="tm tm-validated">validé</span>'
            : x.kind === 'signal'
              ? '<span class="tm" title="Gardé par le calcul, relu sans être recalculé">réutilisé tel quel</span>'
              : x.kind === 'mni' && x.detail === 'affine'
                ? '<span class="tm tm-auto">automatique</span>'
                : '<span class="tm tm-check" title="Calculé, pas encore relu">à vérifier</span>';
      const c = document.createElement('div');
      c.className = 'card kp-card';
      c.style.marginBottom = '10px';
      c.innerHTML = `<b>Calculs gardés et réutilisés</b> <span class="muted">· ${K.length} produit${K.length > 1 ? 's' : ''} d’imagerie et du signal${nq ? ` · ${nq} calcul${nq > 1 ? 's' : ''} de quantification (tableau des résultats de chaque exploration)` : ''}</span>
        <div class="kp-scroll"><table class="sf-t kp-t"><thead><tr><th>Produit</th><th>Calculé</th><th>Réutilisé par</th><th>Taille</th><th>État</th></tr></thead><tbody>${K.map(x => `<tr class="${x.active ? '' : 'off'}"><td><b>${esc(x.label)}</b>${x.detail ? ' <span class="muted">· ' + esc(x.detail) + '</span>' : ''}${x.active && (x.kind === 'reg' || x.kind === 'mni') ? ' <span class="tm">en service</span>' : ''}</td><td>${x.date ? esc(S.whenText(String(x.date).slice(0, 10))) : '—'}</td><td>${esc(x.uses)}</td><td>${sz(x.bytes)}</td><td>${st(x)}</td></tr>`).join('')}</tbody></table></div>
        <p class="hint small">Rien de ce qui est listé ici n’est recalculé pour être affiché. Un produit se retire sur son écran (Imagerie, Volumes), par la corbeille du dossier.</p>`;
      host.insertBefore(c, before || null);
      // lot 4f : modèles de tête gardés (gain BEM de l'imagerie de source, derivatives/esi/lead_*.bin) — des fichiers que le dossier ne
      // cite pas : lus dans le répertoire du sujet, après coup, sans retarder la carte
      Promise.resolve(SV.Library.listFiles(d))
        .then(async F => {
          const L = (F || []).filter(p => /(^derivatives\/esi\/lead_[0-9a-f]+\.bin|_leadfield\.bin)$/.test(p));
          if (!L.length || !c.isConnected) return;
          let bytes = 0;
          for (const p of L.slice(0, 12)) {
            try {
              const b = await SV.Library.readFile(d, p);
              bytes += (b && b.size) || 0;
            } catch (e) {
              /* taille inconnue */
            }
          }
          const tr = document.createElement('tr');
          tr.className = 'kp-lead';
          tr.innerHTML = `<td><b>Modèle de tête</b> <span class="muted">· gain de l’imagerie de source, ${L.length} jeu${L.length > 1 ? 'x' : ''} (tête, électrodes, sources)</span></td><td>—</td><td>imagerie de source : relu au lieu d’être recalculé tant que la tête, les électrodes et les sources sont les mêmes</td><td>${sz(bytes)}</td><td><span class="tm" title="Gardé par le calcul, relu sans être recalculé">réutilisé tel quel</span></td>`;
          const tb = c.querySelector('tbody');
          if (tb) tb.appendChild(tr);
        })
        .catch(e => SV.U.warn('results_board.render', e));
    },
    /** fenêtre des calculs gardés d'un jeu (ouverte de la ligne du jeu, « historique », et des panneaux de méthode) */
    resultsOfSet(qid, rid) {
      const d = this.dossier,
        q =
          ((this.state && this.state.quant) || []).find(x => x.id === qid) ||
          d.explorations.flatMap(e => e.quant || []).find(x => x.id === qid);
      if (!q) return;
      const old = document.querySelector('.modal.rb-modal');
      if (old) old.remove();
      const m = document.createElement('div');
      m.className = 'modal rb-modal';
      document.body.appendChild(m);
      let sel = rid || q.resultId || null;
      const draw = () => {
        const C = S.computations(d, q);
        if (!C.find(x => x.r.id === sel)) sel = q.resultId || (C[0] && C[0].r.id) || null;
        m.innerHTML = `<div class="modal-card" style="max-width:1040px"><div class="modal-head"><b>Calculs gardés — ${esc(q.name || '')}</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body rb-set">
          <div class="rb-list"><p class="hint small">Chaque calcul enregistré est gardé avec sa méthode, son tracé, sa fenêtre, ses réglages et ses valeurs. Un seul est en service (★).</p>
            ${
              C.length
                ? C.slice()
                    .reverse()
                    .map(c => {
                      const s = this.resultState(q, c);
                      return `<button class="rb-line${c.r.id === sel ? ' sel' : ''}" data-r="${esc(c.r.id)}"><b>${c.inUse ? '★ ' : ''}calcul ${p2(c.n)}</b><span>${c.r.created ? P.day(c.r.created) : 'antérieur'}${c.r.by ? ' · ' + esc(c.r.by) : ''}</span><span class="tm ${s.cls}" title="${esc(s.why)}">${s.label}</span></button>`;
                    })
                    .join('')
                : '<div class="muted small">Jeu saisi ou importé : aucun calcul enregistré.</div>'
            }</div>
          <div class="rb-detail">${sel ? this.resultDetailHtml(q, sel) : ''}</div></div></div>`;
        m.querySelector('.close').onclick = () => m.remove();
        m.querySelectorAll('.rb-line').forEach(
          b =>
            (b.onclick = () => {
              sel = b.dataset.r;
              draw();
            })
        );
        if (sel)
          this.resultDetailBind(m.querySelector('.rb-detail'), q, sel, () => {
            draw();
            if (this.ui.tab === 'quant' && this.renderQuant) this.renderQuant();
            const h = document.getElementById('resultsBoardHost');
            if (h && h.isConnected && h._ex) this.renderResultsBoard(h, h._ex);
          });
      };
      m.onclick = e => {
        if (e.target === m) m.remove();
      };
      draw();
    },
  };
  Object.assign(A, M);

  for (const fn of ['ieegMethRender', 'ieegSaveLabel'])
    if (A[fn])
      SV.Ext.after(
        A,
        fn,
        function () {
          try {
            this.ieegCompsBlock();
          } catch (e) {
            console.warn(e);
          }
        },
        'results_board'
      );
  // « Tracés et résultats » d'une exploration, toutes parties : le tableau des résultats en tête
  SV.Hooks.wrap(
    A,
    'recCardsRender',
    function (orig, box, ex, o) {
      const r = orig();
      if (!box || !ex || (o && o.part) || !(ex.quant || []).length) return r;
      const h = document.createElement('div');
      h.id = 'resultsBoardHost';
      h._ex = ex;
      box.insertBefore(h, box.firstChild);
      this.renderResultsBoard(h, ex);
      return r;
    },
    'results_board'
  );
})((window.SV = window.SV || {}));
