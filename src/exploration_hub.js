/* EpiScope — exploration_hub.js (ligne v4) : la Vue d'ensemble d'une exploration, et les listes communes du matériel.
 *   Retours de l'auteur du 15 décembre : la Vue d'ensemble montre, elle ne gère plus — en-tête (dates, centre, statut, notes,
 *   état du compte rendu, dates hors du séjour), frise des tracés, vidéos et crises à l'heure réelle, puis une ligne par sorte
 *   (crises par type, périodes et foyers, tracés et vidéos, dérivés) avec l'onglet qui la gère. La gestion est dans les
 *   onglets Crises et Intercritique (lectures_ui.js), qui reprennent les listes communes d'ici :
 *   - tracés (hubRecs) : heure de début (corrigeable : S.setRecStart) et de fin, nature, crises et plages qu'il porte, vidéos
 *     calées, calculs ; ouvrir, renommer, rattacher à une crise, caler une vidéo, plage intercritique, supprimer ;
 *   - vidéos (hubVideos) : heure de début (fenêtre « Heure de la vidéo »), tracé, crise ; lire, renommer, rattacher, supprimer.
 * Les liens viennent de S.explorationLinks (store.js, sans DOM). Regarder n'écrit rien ; chaque geste est une modification
 * déclarée (this.edit). La vue `analyses` reste un poste de travail interne (diaporama du staff, sources en 3D). */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    A = SV.app,
    S = SV.Store,
    V = S && S.V,
    esc = SV.U.esc;
  if (!A || !S) return;
  const hm = iso => (iso ? String(iso).slice(11, 16) : '');
  const dt = iso => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)} ${hm(iso)}` : '');
  const dur = s => {
    s = Math.round(s || 0);
    if (!s) return '';
    const h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60),
      r = s % 60;
    return h
      ? `${h} h ${String(m).padStart(2, '0')}`
      : m
        ? `${m} min${r ? ' ' + String(r).padStart(2, '0') + ' s' : ''}`
        : `${r} s`;
  };
  const pl = (n, a, b) => `${n} ${n > 1 ? b || a + 's' : a}`;
  const isVideo = g => !!g && /^video\//.test(g.mime || '');
  const NAT = { ieeg: 'SEEG', scalp: 'EEG de scalp' };

  const M = {
    /** l'exploration ex devient le contexte (tracé à ouvrir, à importer, à retirer : ieegEx) sans quitter la page */
    hubCtx(ex) {
      const d = this.dossier,
        c = d && this.ctx ? S.resolveCtx(d, this.ctx) : null;
      if (!c || !c.exploration || c.exploration.id !== ex.id) this.openContext({ explorationId: ex.id }, true);
    },
    async hubOpenRec(ex, rec, t, o) {
      this.hubCtx(ex);
      await this.recOpenAt(rec, t == null ? null : t, o || {});
    },
    /** rattache le tracé rec à la crise sz (une crise, un tracé : l'ancien lien de la crise est retiré) ; début à l'heure de la crise s'il la couvre */
    hubLink(ex, sz, rec) {
      const d = this.dossier,
        tr = S.seizureTrace(d, ex, sz),
        t = this.szRecOffset ? this.szRecOffset(rec, sz) : null;
      this.edit({ kind: 'exploration', id: ex.id, text: `${sz.label} : tracé « ${rec.title || ''} »` }, () => {
        if (tr.state === 'linked' && tr.rec && tr.rec !== rec && this.szLinkRec) this.szLinkRec(tr.rec, sz, false);
        if (t != null && this.szAttachToRec) this.szAttachToRec(rec, sz.id, t);
        else {
          if (this.ieegSetSeizure) this.ieegSetSeizure(rec, sz.id);
          else rec.seizureId = sz.id;
          rec.marks = rec.marks || { onset: null, end: null, user: [] };
          rec.kind = 'ictal';
        }
      });
      this.toast(
        t != null
          ? `${sz.label} : tracé rattaché, début posé à ${t} s`
          : `${sz.label} : tracé rattaché ; marquez le début de la crise sur le tracé`,
        4000
      );
    },
    hubUnlink(ex, sz, rec) {
      this.edit({ kind: 'exploration', id: ex.id, text: `${sz.label} : tracé « ${rec.title || ''} » détaché` }, () => {
        if (this.szLinkRec) this.szLinkRec(rec, sz, false);
      });
    },
    hubFile(accept, multiple, then) {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = accept;
      i.multiple = !!multiple;
      i.hidden = true;
      document.body.appendChild(i);
      i.onchange = async () => {
        try {
          if (i.files.length) await then([...i.files]);
        } finally {
          i.remove();
        }
      };
      i.click();
    },

    /** Vue d'ensemble : en-tête, frise, contenu de l'exploration et ses liens */
    renderExplorationOverview(box, st) {
      const d = this.dossier,
        ex = st.obj,
        O = S.explorationOverview(d, ex),
        Lk = S.explorationLinks(d, ex),
        seeg = ex.kind === 'seeg';
      const kindLbl = ex.kind === 'other' && ex.context ? V.explorationContext[ex.context] : V.exploration[ex.kind];
      const E = ex.eeg || {},
        cr = seeg
          ? ''
          : [
              ['background', 'rythme de fond'],
              ['interictal', 'intercritique'],
              ['ictal', 'critique'],
              ['conclusion', 'conclusion'],
            ]
              .map(
                ([k, l]) =>
                  `<span class="ov-st${String(E[k] || '').trim() ? ' ok' : ''}">${String(E[k] || '').trim() ? '✓' : '·'} ${l}</span>`
              )
              .join('');
      const DC = S.dateChecks(d, ex),
        DKIND = {
          seizure: 'crise',
          stimulation: 'stimulation',
          thermocoagulation: 'thermocoagulation',
          recording: 'tracé (date de son en-tête)',
        };
      const redraw = () => this.renderExplorationOverview(box, st);
      // audit P31 : libellé, dates, centre, statut et notes repliés en une ligne (le bandeau du haut les redit déjà) ;
      // ouverts d'office quand une date manque ou sort du séjour, ou si l'utilisateur les a ouverts
      const foldOpen = !ex.start || !ex.end || DC.out.length > 0 || (this.ui.exFoldOpen || {})[ex.id];
      box.innerHTML = `<div class="scr-inner wide ov ovh">
        <div class="view-head"><h3>Vue d’ensemble · ${esc(ex.label)}</h3><span class="muted">${esc(kindLbl || '')}</span><span class="spacer"></span>
</div>
        <div class="card"><details class="ex-fold"${foldOpen ? ' open' : ''}><summary><b>${esc(ex.label)}</b> · ${esc([SV.DateField.text(ex, 'start'), SV.DateField.text(ex, 'end')].filter(Boolean).join(' → ') || 'dates à saisir')}${ex.center ? ' · ' + esc(ex.center) : ''} · ${esc(V.explorationStatus[ex.status || 'ongoing'] || '')}${ex.notes ? ' · <span class="muted">' + esc(ex.notes.length > 80 ? ex.notes.slice(0, 80) + '…' : ex.notes) + '</span>' : ''} <span class="ex-fold-m muted small">modifier</span></summary><div class="form row4 ex-form">
            <label>Libellé <input data-f="label" value="${esc(ex.label)}"></label><label>Début <input type="date" data-f="start" value="${esc(ex.start || '')}"></label>
            <label>Fin <input type="date" data-f="end" value="${esc(ex.end || '')}"></label><label>Centre <input data-f="center" value="${esc(ex.center || '')}"></label>
            <label>Statut <select data-f="status">${Object.entries(V.explorationStatus)
              .map(([k, l]) => `<option value="${k}"${(ex.status || 'ongoing') === k ? ' selected' : ''}>${l}</option>`)
              .join('')}</select></label></div>
          <div class="form"><label>Notes <textarea class="grow" data-f="notes" rows="2" placeholder="déroulement, sevrage, incidents…">${esc(ex.notes || '')}</textarea></label></div></details>
          <div class="ov-nums">${seeg ? `<span>Électrodes : <b>${(ex.electrodes || []).length}</b></span>` : ''}${cr ? `<span class="ov-cr">Compte rendu : ${cr}</span>` : ''}${SV.DateField.estimatedNote(DC.estimated)}${SV.Trust.note(SV.Trust.sum(SV.Trust.ofExploration(d, ex, { provStatus: this.provStatus ? q => this.provStatus(q) : null })))}</div>${
            DC.out.length
              ? `<div class="dtf-out"><b>${pl(DC.out.length, 'date')} hors du séjour</b> (${esc(SV.DateField.text(ex, 'start') || '…')} – ${esc(SV.DateField.text(ex, 'end') || '…')}) : ${DC.out
                  .slice(0, 12)
                  .map(o => `${esc(DKIND[o.kind] || o.kind)} ${esc(o.label)} (${esc(S.whenText(o.when))})`)
                  .join(
                    ' ; '
                  )}${DC.out.length > 12 ? ' ; …' : ''}. <span class="muted">Corriger la date ou le séjour ; une date incertaine se dit estimée (« ~ ») et n’alerte plus.</span></div>`
              : ''
          }</div>
        <div class="card"><div class="card-h">Frise <span class="muted">tracés, vidéos et crises à l’heure réelle</span></div><div id="ovTl"></div></div>
        <div class="card ovs">${this.ovSummaryHtml(d, ex, Lk)}</div></div>`;
      this.bindFields(box.querySelector('.card'), ex, 'exploration', k => {
        if (['start', 'end', 'label', 'status'].includes(k)) {
          this.renderParcours();
          this.renderSubbar();
          if (k !== 'label' && k !== 'status') redraw();
        }
      });
      const fold = box.querySelector('.ex-fold');
      if (fold)
        fold.ontoggle = () => {
          this.ui.exFoldOpen = Object.assign({}, this.ui.exFoldOpen, { [ex.id]: fold.open });
        };
      this.ovTimeline($('ovTl'), ex, O, st);
      this.hubTimelineVideos($('ovTl'), ex, O, Lk);
      box
        .querySelectorAll('.ovs [data-go]')
        .forEach(b => (b.onclick = () => this.go({ stage: st.key, view: b.dataset.go })));
      if (!Lk.recs.length && !Lk.videos.length) $('ovTl').closest('.card').hidden = true;
    },
    /** retours du 15 décembre : la Vue d'ensemble montre, elle ne gère pas — une ligne par sorte, l'onglet qui la gère */
    ovSummaryHtml(d, ex, Lk) {
      const szs = S.seizuresOfExploration(d, ex.id),
        hab = szs.filter(z => z.habitual === 'yes').length,
        rs = szs.filter(z => z.rep).length,
        P = ex.periods || [],
        rp = P.filter(p => p.rep).length,
        dot = c => `<i class="lec-dot" style="background:${esc(c || '#888')}"></i>`,
        grp = (L, n) =>
          L.filter(x => n(x))
            .map(x => `<span class="ovs-chip">${dot(x.color)}${esc(x.label)} <small>×${n(x)}</small></span>`)
            .join(''),
        totalDur = Lk.recs.reduce((a, R) => a + (R.rec.duration || 0), 0),
        vidTodo = Lk.videos.filter(v => !v.start).length,
        src = S.sourceSets(ex).length,
        nq = (ex.quant || []).length;
      const line = (t, body, go) =>
        `<div class="ovs-row"><b>${t}</b><span class="ovs-b">${body}</span>${go ? `<button class="mini-btn" data-go="${go[0]}">${go[1]} ›</button>` : ''}</div>`;
      return [
        line(
          'Crises',
          szs.length
            ? `${pl(szs.length, 'crise')}${hab ? `, dont ${pl(hab, 'habituelle')}` : ''}${rs ? ` · ${pl(rs, 'représentative')}` : ''} ${grp(ex.szTypes || [], t => szs.filter(z => z.typeId === t.id).length)}`
            : '<span class="muted">aucune</span>',
          ['crises', 'onglet Crises']
        ),
        line(
          'Intercritique',
          P.length
            ? `${pl(P.length, 'période')}${rp ? ` · ${pl(rp, 'représentative')}` : ''} ${grp(ex.foci || [], f => P.filter(p => p.foci && p.foci[f.id]).length)}`
            : '<span class="muted">aucune période</span>',
          ['inter', 'onglet Intercritique']
        ),
        line(
          'Tracés et vidéos',
          `${Lk.recs.length ? pl(Lk.recs.length, 'tracé') + (totalDur ? ' · ' + esc(dur(totalDur)) : '') : 'aucun tracé'} · ${Lk.videos.length ? pl(Lk.videos.length, 'vidéo') + (vidTodo ? ` <span class="warn small">${vidTodo} à caler</span>` : '') : 'aucune vidéo'}`,
          null
        ),
        line(
          'Dérivés',
          src || nq
            ? [src && pl(src, 'jeu de sources', 'jeux de sources'), nq && pl(nq, 'calcul gardé', 'calculs gardés')]
                .filter(Boolean)
                .join(' · ')
            : '<span class="muted">aucun</span>',
          ['synthese', 'Synthèse']
        ),
      ].join('');
    },
    /** frise : bande des vidéos calées sous celle des tracés */
    hubTimelineVideos(el, ex, O, Lk) {
      const svg = el && el.querySelector('svg.ov-tl');
      if (!svg || !O.days.length) return;
      const vb = svg.viewBox.baseVal,
        W = vb.width,
        padL = 70,
        padR = 10;
      const ms = iso => {
          const t = iso ? Date.parse(String(iso).slice(0, 19) + 'Z') : NaN;
          return isNaN(t) ? null : t;
        },
        T0 = ms(O.days[0].day + 'T00:00:00'),
        T1 = ms(O.days[O.days.length - 1].day + 'T23:59:59') + 1000,
        X = t => padL + ((W - padL - padR) * (t - T0)) / (T1 - T0);
      const vids = Lk.videos.filter(v => v.start);
      if (!vids.length) return;
      let s = '<text x="4" y="55" class="ov-lane">Vidéos</text>';
      for (const v of vids) {
        const a = ms(v.start);
        if (a == null) continue;
        const b = a + 1000 * (+v.g.duration || 60),
          x0 = X(a),
          x1 = Math.max(x0 + 2, X(b));
        s += `<rect x="${x0.toFixed(1)}" y="48" width="${(x1 - x0).toFixed(1)}" height="7" rx="2" class="ov-vid"><title>${esc(v.g.title || 'vidéo')} · ${esc(hm(v.start))}</title></rect>`;
      }
      svg.insertAdjacentHTML('beforeend', s);
    },
    hubChip(kind, id, label, title) {
      return `<button class="ovh-chip k-${kind}" data-k="${kind}" data-id="${esc(id)}" title="${esc(title || label)}">${esc(label)}</button>`;
    },
    hubBindChips(host, ex, redraw) {
      host.querySelectorAll('.ovh-chip').forEach(
        b =>
          (b.onclick = () => {
            const d = this.dossier,
              k = b.dataset.k,
              id = b.dataset.id;
            if (k === 'sz') return this.openSeizure(id);
            if (k === 'rec') {
              const r = (ex.recordings || []).find(x => x.id === id);
              if (r) this.hubOpenRec(ex, r);
              return;
            }
            if (k === 'vid') {
              const g = S.byId(d.gallery || [], id);
              if (g && this.galleryEditor) this.galleryEditor(g, (d.gallery || []).filter(isVideo), redraw);
              return;
            }
            if (k === 'per') return this.go({ stage: 'ex:' + ex.id, view: 'inter' });
          })
      );
    },

    // ---------------------------------------------------------------- tracés
    hubRecs(host, ex, Lk, redraw) {
      const d = this.dossier,
        szL = id => (S.byId(d.seizures, id) || {}).label || 'crise',
        per = id => S.periodOf(ex, id);
      host.innerHTML = `<div class="sec-head"><span>Tracés <b>${Lk.recs.length}</b></span></div>
        ${
          Lk.recs.length
            ? `<table class="ov-t ovh-t"><thead><tr><th>Tracé</th><th>Début</th><th>Fin</th><th>Durée</th><th>Nature</th><th>Crises</th><th>Plages intercritiques</th><th>Vidéos</th><th>Calculs</th><th></th></tr></thead><tbody>${Lk.recs
                .slice()
                .sort((a, b) =>
                  String((a.rec.clock || {}).start || '~').localeCompare(String((b.rec.clock || {}).start || '~'))
                )
                .map(R => {
                  const r = R.rec,
                    c = r.clock || {},
                    a = c.start ? S.clockAbs(c, 0) : null,
                    b = a && r.duration ? S.clockAbs(c, r.duration) : null,
                    nat = (S.recNature ? (S.recNature(r, ex) || {}).nature : '') || r.modality || '';
                  return `<tr data-r="${esc(r.id)}"><td><b>${esc(r.title || 'tracé')}</b></td><td>${a ? esc(dt(a)) : '<span class="muted small">heure inconnue</span>'}${r.clockFix ? ' <span class="muted small" title="heure corrigée à la main (en-tête : ' + esc(dt(r.clockHeader || '')) + ')">corrigée</span>' : ''}</td><td>${b ? esc(hm(b)) : ''}</td><td class="small">${esc(dur(r.duration))}</td>
            <td><button class="mini-btn" data-a="nat" title="Nature du tracé : reconnue d’après les noms des voies, ou dite à la main">${esc(NAT[nat] || '?')}${r.modalityBy === 'user' ? ' ✎' : ''}</button></td>
            <td>${R.seizures.map(id => this.hubChip('sz', id, szL(id))).join('') || '<span class="muted small">—</span>'}</td>
            <td>${
              R.periods
                .map(id => {
                  const p = per(id);
                  return p
                    ? this.hubChip(
                        'per',
                        id,
                        S.periodRangeText ? S.periodRangeText(p) || 'plage' : 'plage',
                        S.periodText(d, ex, p)
                      )
                    : '';
                })
                .join('') || '<span class="muted small">—</span>'
            }</td>
            <td>${R.videos.map(id => this.hubChip('vid', id, '▶', (S.byId(d.gallery || [], id) || {}).title || 'vidéo')).join('') || '<span class="muted small">—</span>'}</td>
            <td class="small">${R.sets + R.sources || '<span class="muted">—</span>'}</td>
            <td class="ovh-act"><button class="mini-btn" data-a="open">ouvrir</button><button class="mini-btn" data-a="rm">⋯</button></td></tr>`;
                })
                .join('')}</tbody></table>`
            : '<div class="hint small">Aucun tracé importé : « ＋ Tracé… » (EDF, BrainVision, BIDS). Le fichier est rangé dans le dossier du patient ; rien ne quitte le poste.</div>'
        }`;
      host.querySelectorAll('tr[data-r]').forEach(tr => {
        const r = (ex.recordings || []).find(x => x.id === tr.dataset.r);
        tr.querySelector('[data-a=open]').onclick = () => this.hubOpenRec(ex, r);
        tr.querySelector('[data-a=nat]').onclick = e => {
          const b = e.currentTarget.getBoundingClientRect();
          this.hubCtx(ex);
          this.recNatureMenu(r, ex, b.left, b.bottom + 2);
        };
        tr.querySelector('[data-a=rm]').onclick = e => {
          const b = e.currentTarget.getBoundingClientRect(),
            szs = S.seizuresOfExploration(d, ex.id),
            vids = (d.gallery || []).filter(
              g => isVideo(g) && (g.explorationId === ex.id || szs.some(z => z.id === g.seizureId))
            );
          this.popupMenu(
            [
              { head: r.title || 'Tracé' },
              {
                label: 'Informations du tracé (titre, nature, vigilance, notes)…',
                run: () => {
                  this.hubCtx(ex);
                  this.recInfoDialog(r, ex);
                },
              },
              { label: 'Heure de début du tracé…', run: () => this.hubRecStart(ex, r, redraw) },
              ...szs
                .filter(
                  z =>
                    !S.explorationLinks(d, ex)
                      .recs.find(x => x.rec === r)
                      .seizures.includes(z.id)
                )
                .map(z => ({
                  label: `Rattacher à ${z.label}`,
                  run: () => {
                    this.hubLink(ex, z, r);
                    redraw();
                  },
                })),
              ...(vids.length
                ? [
                    {
                      label: 'Caler une vidéo sur ce tracé…',
                      run: () =>
                        setTimeout(
                          () =>
                            this.popupMenu(
                              [
                                { head: 'Vidéo à caler sur « ' + (r.title || 'tracé') + ' »' },
                                ...vids.map(g => ({
                                  label: g.title || 'vidéo',
                                  run: () => this.videoSyncDialog(g, { recordingId: r.id, then: redraw }),
                                })),
                              ],
                              Math.min(b.left, window.innerWidth - 360),
                              b.bottom + 4
                            ),
                          0
                        ),
                    },
                  ]
                : []),
              {
                label: 'Nouvelle plage intercritique sur ce tracé…',
                run: () => this.periodDialog && this.periodDialog(ex, null, { rec: r, after: redraw }),
              },
              ...(ex.periods || [])
                .filter(p => !p.recId)
                .map(p => ({
                  label: `Lier à la période ${S.periodWhenText(ex, p)} (sans tracé)`,
                  title: 'La période devient une plage de ce tracé : ses heures, sa lecture, ses cartes restent',
                  run: () => {
                    this.edit(
                      { kind: 'exploration', id: ex.id, text: `période liée au tracé « ${r.title || ''} »` },
                      () => S.periodLinkRec(ex, p, r)
                    );
                    redraw();
                  },
                })),
              { sep: true },
              {
                label: 'Supprimer le tracé…',
                danger: true,
                run: async () => {
                  this.hubCtx(ex);
                  await this.ieegRemove(r);
                  redraw();
                },
              },
            ],
            Math.min(b.left, window.innerWidth - 420),
            b.bottom + 4
          );
        };
      });
      this.hubBindChips(host, ex, redraw);
    },
    /** heure de début d'un tracé, corrigée à la main (en-tête faux ou décalé) ; vide : celle de l'en-tête */
    async hubRecStart(ex, r, redraw) {
      const c = r.clock || {},
        cur = c.start ? String(c.start).slice(0, 19).replace('T', ' ') : '';
      const v = await SV.Dialog.askText(
        `Heure de début du tracé « ${r.title || ''} » (AAAA-MM-JJ HH:MM:SS)${
          r.clockFix
            ? '\nLaisser vide pour revenir à l’en-tête du fichier (' +
              String(r.clockHeader || '—')
                .slice(0, 19)
                .replace('T', ' ') +
              ').'
            : ''
        }\nLes marques gardent leur place dans le tracé ; leurs heures suivent.`,
        cur
      );
      if (v == null) return;
      const s = v.trim(),
        m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
      if (s && !m) {
        this.toast('Heure non reconnue : AAAA-MM-JJ HH:MM:SS', 3500);
        return;
      }
      const iso = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4].padStart(2, '0')}:${m[5]}:${m[6] || '00'}.000` : '';
      if (!iso && !r.clockFix) return;
      this.edit(
        {
          kind: 'exploration',
          id: ex.id,
          text: `tracé « ${r.title || ''} » : heure de début ${iso ? 'corrigée' : 'de l’en-tête'}`,
        },
        () => {
          S.setRecStart(r, iso);
          if (S.stampAll) S.stampAll(this.dossier);
        }
      ); // les heures absolues des crises suivent dans la même modification
      redraw();
    },

    // ---------------------------------------------------------------- vidéos
    hubVideos(host, ex, Lk, redraw) {
      const d = this.dossier,
        szL = id => (S.byId(d.seizures, id) || {}).label || 'crise',
        recT = id => ((ex.recordings || []).find(r => r.id === id) || {}).title || 'tracé';
      host.innerHTML = `<div class="sec-head"><span>Vidéos <b>${Lk.videos.length}</b></span></div>
        ${
          Lk.videos.length
            ? `<table class="ov-t ovh-t"><thead><tr><th>Vidéo</th><th>Début</th><th>Durée</th><th>Tracé</th><th>Crise</th><th></th></tr></thead><tbody>${Lk.videos
                .slice()
                .sort((a, b) => String(a.start || '~').localeCompare(String(b.start || '~')))
                .map(
                  v => `<tr data-g="${esc(v.g.id)}"><td><b>${esc(v.g.title || 'vidéo')}</b></td>
            <td>${v.start ? esc(dt(v.start)) : '<span class="warn small">heure à régler</span>'}</td><td class="small">${esc(dur(v.g.duration))}</td>
            <td>${v.recId ? this.hubChip('rec', v.recId, recT(v.recId)) : '<span class="muted small">—</span>'}</td><td>${v.seizureId ? this.hubChip('sz', v.seizureId, szL(v.seizureId)) : '<span class="muted small">—</span>'}</td>
            <td class="ovh-act"><button class="mini-btn" data-a="play">lire</button><button class="mini-btn" data-a="vm">⋯</button></td></tr>`
                )
                .join('')}</tbody></table>`
            : '<div class="hint small">Aucune vidéo : « ＋ Vidéo… ». Calée sur l’heure des tracés, elle retrouve ses crises par l’heure.</div>'
        }`;
      host.querySelectorAll('tr[data-g]').forEach(tr => {
        const g = S.byId(d.gallery || [], tr.dataset.g),
          list = (d.gallery || []).filter(isVideo);
        tr.querySelector('[data-a=play]').onclick = () => this.galleryEditor && this.galleryEditor(g, list, redraw);
        tr.querySelector('[data-a=vm]').onclick = e => {
          const b = e.currentTarget.getBoundingClientRect(),
            szs = S.seizuresOfExploration(d, ex.id);
          this.popupMenu(
            [
              { head: g.title || 'Vidéo' },
              { label: 'Heure de la vidéo et tracé associé…', run: () => this.videoSyncDialog(g, { then: redraw }) },
              ...szs
                .filter(z => z.id !== g.seizureId)
                .map(z => ({
                  label: `Rattacher à ${z.label}`,
                  run: () => {
                    this.edit({ kind: 'gallery', id: g.id, text: `vidéo rattachée à ${z.label}` }, () => {
                      g.seizureId = z.id;
                      g.explorationId = ex.id;
                    });
                    redraw();
                  },
                })),
              g.seizureId
                ? {
                    label: `Détacher de ${szL(g.seizureId)}`,
                    run: () => {
                      this.edit({ kind: 'gallery', id: g.id, text: 'vidéo détachée de sa crise' }, () => {
                        g.seizureId = null;
                        g.explorationId = ex.id;
                      });
                      redraw();
                    },
                  }
                : null,
              {
                label: 'Renommer…',
                run: async () => {
                  const t = await SV.Dialog.askText('Titre de la vidéo', g.title || '');
                  if (t == null || !t.trim()) return;
                  this.edit({ kind: 'gallery', id: g.id, text: 'vidéo renommée' }, () => {
                    g.title = t.trim();
                  });
                  redraw();
                },
              },
              { sep: true },
              {
                label: 'Supprimer la vidéo…',
                danger: true,
                run: async () => {
                  if (
                    !(await SV.Dialog.ask(
                      `Supprimer la vidéo « ${g.title || ''} » ? Elle va à la corbeille du dossier, avec son fichier.`
                    ))
                  )
                    return;
                  await this.galleryRemove(g);
                  redraw();
                },
              },
            ].filter(Boolean),
            Math.min(b.left, window.innerWidth - 380),
            b.bottom + 4
          );
        };
      });
      this.hubBindChips(host, ex, redraw);
    },
  };
  Object.assign(A, M);
})((window.SV = window.SV || {}));
