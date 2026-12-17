/* EpiScope — views.js : vues des étapes du parcours qui ne sont pas l'espace de travail 3D.
 *   Phase 1 / SEEG : liste des crises (par jour), synthèse des crises, EEG de scalp ;
 *   Chirurgie : intervention (gabarit, côté, étendue, histologie, complications) ;
 *   Suivi : évaluations du devenir (Engel, ILAE, recul calculé) ; Dossier : journal complet.              */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    S = SV.Store,
    V = S.V;
  const esc = SV.U.esc;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const opts = (map, v) =>
    Object.entries(map)
      .map(([k, l]) => `<option value="${esc(k)}"${String(v) === k ? ' selected' : ''}>${esc(l)}</option>`)
      .join('');
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC);
  };
  const fmtDT = s => {
    if (!s) return '';
    const d = new Date(s);
    return isNaN(d)
      ? String(s)
      : d.toLocaleString(SV.LOC, {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
  };

  const M = {
    // ================================================================ synthèse des crises d'une exploration
    renderSzSynthesisView(box, st) {
      // v5.1 : synthèse par type de crise (toutes, ou un type), puis synthèse écrite et conclusion de l'exploration
      const d = this.dossier,
        ex = st.obj,
        types = (ex.szTypes || []).filter(t => S.seizuresOfExploration(d, ex.id).some(z => z.typeId === t.id)),
        ui = (this.ui.synType = this.ui.synType || {}),
        ty = types.some(t => t.id === ui[ex.id]) ? ui[ex.id] : '';
      const seizures = S.seizuresOfExploration(d, ex.id)
        .filter(z => z.events.length && (!ty || z.typeId === ty))
        .map(sz => ({ sz, ex }));
      const nAll = S.seizuresOfExploration(d, ex.id).length,
        scope = { ids: [ex.id], seizures, explorations: [ex] },
        cons = this.consensus(scope);
      box.innerHTML = `<div class="scr-inner wide"><div class="view-head"><h3>Synthèse · ${esc(ex.label)}</h3><span class="muted">${cons.n ? `${cons.n} crise${cons.n > 1 ? 's' : ''} avec signes pointés · crises habituelles comptées double` : nAll ? `${nAll} crise${nAll > 1 ? 's' : ''}, aucune avec des signes pointés (latéralisation et origines candidates se calculent sur eux)` : 'aucune crise'}</span>${types.length ? `<span class="seg syn-ty"><button data-ty="" class="${ty ? '' : 'on'}">toutes les crises</button>${types.map(t => `<button data-ty="${t.id}" class="${ty === t.id ? 'on' : ''}">${esc(t.label)}</button>`).join('')}</span>` : ''}</div>
        <div class="syn-grid"><div class="card" id="vsyn"></div><div class="card" id="vsynT"></div></div><div class="card syn-viz-card" id="vsynV"></div>
        ${ex.kind !== 'seeg' ? '<div class="sub-h">Synthèse et conclusion <small class="muted">reprises au staff et dans les rapports</small></div><div class="eeg-grid synth" id="vsynCR"></div>' : ''}</div>`;
      box.querySelectorAll('[data-ty]').forEach(
        b =>
          (b.onclick = () => {
            ui[ex.id] = b.dataset.ty;
            this.renderSzSynthesisView(box, st);
          })
      );
      if ($('vsynCR') && this.eegPart) this.eegPart($('vsynCR'), ex, 'synth');
      const a = $('vsyn');
      if (!cons.n) {
        // retours du 16 décembre : « Aucune crise saisie » s'affichait quand des crises existent sans signe pointé ; la
        // latéralisation et les origines candidates se calculent sur les signes pointés (écran de la crise) : sans eux, rien
        // à montrer ici — les crises, leurs lectures et leurs types sont dans les colonnes au-dessus
        const grid = a.closest('.syn-grid');
        if (grid) grid.remove();
        else a.remove();
        $('vsynV').remove();
        return;
      }
      if (this.renderSynthViz) this.renderSynthViz($('vsynV'), cons);
      const pL = Math.round(cons.pL * 100),
        top = [];
      for (let i = 1; i < this.atlas.N; i++) if (cons.region[i] >= 0.2) top.push(i);
      top.sort((x, y) => cons.region[y] - cons.region[x]);
      a.innerHTML = `<div class="card-h">Latéralisation et origines</div><div class="lat-bar"><span class="L" style="width:${pL}%">G ${pL} %</span><span class="R" style="width:${100 - pL}%">D ${100 - pL} %</span></div>
        <div class="small muted" style="margin:8px 0 2px">Origines candidates (consensus)</div>${top
          .slice(0, 8)
          .map(i => this.regionRow(i, cons.region[i], ''))
          .join('')}
        <div class="small muted" style="margin:10px 0 2px">Hypothèses récurrentes du modèle</div>${cons.hyps
          .slice(0, 5)
          .map(
            x =>
              `<div class="row-line"><b>${esc(x.name)}</b> ${x.hemi === 'L' ? 'gauche' : 'droit'} <span class="muted">H1 dans ${x.top}/${cons.n} crise${cons.n > 1 ? 's' : ''}, présente dans ${x.n}</span></div>`
          )
          .join('')}`;
      this.bindRows(a);
      $('vsynT').innerHTML = `<div class="card-h">Crises</div><table class="sz-table"><tbody>${seizures
        .map(
          ({ sz }) =>
            `<tr class="click" data-id="${sz.id}"><td><b>${esc(sz.label)}</b>${sz.habitual === 'yes' ? ' <span class="badge ok">habituelle</span>' : ''}</td><td class="muted">${esc(fmtDT(sz.datetime))}${sz.vigilance ? ' · ' + esc(V.vigilance[sz.vigilance]) : ''}</td><td class="seq">${sz.events
              .slice()
              .sort((p, q) => p.t - q.t)
              .map(
                e =>
                  esc((this.db.signById.get(e.sign_id) || {}).label_fr || e.sign_id) +
                  (e.side ? ' <i>' + { L: 'G', R: 'D', B: 'bil' }[e.side] + '</i>' : '')
              )
              .join(' → ')}<small>${esc(S.ilaeText(S.deriveIlae(sz, this.db)))}</small></td></tr>`
        )
        .join('')}</tbody></table>${this.signMatrix(cons)}`;
      $('vsynT')
        .querySelectorAll('tr[data-id]')
        .forEach(tr => (tr.onclick = () => this.openSeizure(tr.dataset.id)));
    },

    // ================================================================ journal
    /** audit P16 — une ligne du journal en français : action + objet (identity → identité…), regroupées « ×n » ; seule
     *  fabrique des lignes du journal (Synthèse du dossier, Journal) */
    journalLine(j) {
      const act = {
          create: 'création',
          add: 'ajout',
          edit: 'modification',
          remove: 'suppression (corbeille)',
          revise: 'nouvelle version',
          import: 'import',
          compute: 'calcul',
          restore: 'restauration',
          purge: 'corbeille vidée',
          migrate: 'conversion',
        },
        KIND = {
          identity: 'identité',
          patient: 'dossier du patient',
          dossier: 'dossier',
          exploration: 'exploration',
          seeg: 'SEEG',
          imaging: 'imagerie',
          seizure: 'crise',
          meeting: 'staff',
          procedure: 'intervention',
          outcome: 'devenir',
          exam: 'bilan',
          gallery: 'galerie',
          recording: 'tracé',
          anatomy: 'anatomie',
          roi: 'ROI',
          lesion: 'lésion',
          result: 'calcul',
          decision: 'décision',
          hypothesis: 'hypothèse',
          trash: 'corbeille',
        };
      const a = act[j.action] || j.action || '',
        what = j.text || KIND[j.kind] || j.kind || '';
      return `<div><span class="muted">${esc(fmtDT(j.t))}${j.user ? ' · ' + esc(j.user) : ''}</span> ${esc(a)} · ${esc(what)}${j.n > 1 ? ' <small>×' + j.n + '</small>' : ''}</div>`;
    },
    renderJournalView(box) {
      const d = this.dossier;
      box.innerHTML = `<div class="scr-inner"><div class="view-head"><h3>Journal</h3><span class="muted">${(d.journal || []).length} entrées · qui a modifié quoi, quand (regroupé par 10 min)</span></div><div class="card journal">${
        (d.journal || [])
          .slice()
          .reverse()
          .map(j => this.journalLine(j))
          .join('') || '<div class="hint">—</div>'
      }</div></div>`;
      // ligne v4 : contrôle des liens du dossier (un lien est un identifiant ; un lien rompu ne mène à aucun objet) et remise en ordre
      {
        const K = S.linkCheck(d),
          orph = S.orphanStims(d),
          om = S.orphanMarks(d).reduce((a, x) => a + x.n, 0),
          ores = S.orphanResults(d).length,
          host = box.querySelector('.scr-inner'),
          c = document.createElement('div'),
          pl = n => (n > 1 ? 's' : ''),
          todo = K.dangling.length + orph.length + om + ores;
        const fine = !todo && !K.dangling.length;
        c.className = 'card links-card' + (fine ? ' lk-fine' : '');
        c.style.marginBottom = '10px';
        c.innerHTML = `<b>Liens du dossier</b> <span class="muted">· ${K.links} lien${pl(K.links)} entre ${K.defs} objets</span> ${K.dangling.length ? `<span class="warn">· ${K.dangling.length} lien${pl(K.dangling.length)} rompu${pl(K.dangling.length)}</span>` : '<span class="muted">· aucun lien rompu</span>'}${K.trashed.length ? ` <span class="muted">· ${K.trashed.length} vers un objet à la corbeille (en sommeil)</span>` : ''}
          ${todo ? `<button class="mini-btn" id="lkFix" style="margin-left:10px" title="Rattache par leur nom les électrodes qui ont changé d’identifiant ; met à la corbeille (restaurables) les stimulations et thermocoagulations dont l’électrode n’existe plus ; retire les renvois vers des objets supprimés pour de bon.">Remettre en ordre…</button>` : ''}
          ${orph.length ? `<div class="small muted" style="margin-top:6px">${orph.length} stimulation${pl(orph.length)} ou thermocoagulation${pl(orph.length)} dont l’électrode n’existe plus.</div>` : ''}${om ? `<div class="small muted" style="margin-top:6px">${om} marque${pl(om)} de début de crise ou d’intercritique sur des plots dont l’électrode n’existe plus.</div>` : ''}${ores ? `<div class="small muted lk-res" style="margin-top:6px">${ores} calcul${pl(ores)} dont le jeu d’analyses n’existe plus.</div>` : ''}${
            K.dangling.length
              ? `<div class="small muted" style="margin-top:6px">${K.dangling
                  .slice(0, 30)
                  .map(x => esc(x.at))
                  .join('<br>')}${K.dangling.length > 30 ? '<br>…' : ''}</div>`
              : ''
          }`;
        // audit P29 : le journal d'abord ; la maintenance ensuite, les liens repliés tant qu'ils sont en ordre
        host.appendChild(c);
        if (this.renderKeptProducts) this.renderKeptProducts(host, null);
        if (this.renderLayoutDry) this.renderLayoutDry(host, null);
        const fx = c.querySelector('#lkFix');
        if (fx)
          fx.onclick = async () => {
            if (
              !(await SV.Dialog.ask(
                `Remettre en ordre les liens de ce dossier ?\n\n${orph.length} stimulation(s) ou thermocoagulation(s) sans électrode, ${om} marque(s) de plots et ${ores} calcul(s) sans jeu iront à la corbeille (restaurables) ; ${K.dangling.length - orph.length > 0 ? K.dangling.length - orph.length : 0} renvoi(s) vers des objets supprimés pour de bon seront retirés.`
              ))
            )
              return;
            if (this.persistWorkspace && this.ctx) this.persistWorkspace();
            const r = this.edit({ kind: 'dossier', id: d.id, text: 'liens remis en ordre', log: false }, () =>
              S.settleLinks(d)
            );
            await this.flushSave();
            if (this.ctx && this.openContext) {
              try {
                this.openContext(this.ctx, true, true);
              } catch (e) {
                SV.U.warn('views.onclick', e);
              }
            }
            this.toast(
              `Liens remis en ordre : ${r.relinked} rattaché(s) par le nom, ${r.trashed} objet(s) et ${r.marks} marque(s) à la corbeille, ${r.unlinked} renvoi(s) retiré(s)${r.results ? `, ${r.results} calcul(s) sans jeu rangé(s)` : ''}`,
              6000
            );
            this.go({ stage: 'dossier', view: 'journal' });
          };
      }
      if (this.renderSafetyCards)
        this.renderSafetyCards(box.querySelector('.scr-inner .view-head') ? box.querySelector('.scr-inner') : box);
    },

    // ================================================================ intervention
    renderProcedureView(box, st) {
      const d = this.dossier,
        p = st.obj,
        dec = d.decisions.find(x => x.procedureId === p.id),
        m = dec && S.byId(d.meetings, dec.meetingId);
      box.innerHTML = `<div class="scr-inner wide"><div class="view-head"><h3>${esc(V.procedure[p.type])}</h3><span class="muted">${p.date ? fmtDate(p.date) : 'date à fixer'}${m ? ' · décidée au staff du ' + fmtDate(m.date) : ''}</span><span class="spacer"></span><button class="mini-btn" id="vpOut">+ évaluation du devenir</button><button class="mini-btn" id="vpMore" title="Autres actions">⋯</button></div><div class="card" id="vpCard"></div>
        <div class="card"><div class="card-h">Coupes IRM <span class="muted small">régions de l’intervention sur le T1 du patient ; IRM post-opératoire associée : superposition pré / post</span></div><div class="surg-slices" id="vpSlices"></div></div>
        <div class="card"><div class="card-h">Après l’intervention</div><div class="hint">IRM post-opératoire : importée dans Dossier › Imagerie (temps « post-opératoire »), recalée, puis choisie ci-dessus (Coupes IRM) ; devenir : étape « Suivi ».</div><div id="vpOuts"></div></div></div>`;
      const c = $('vpCard');
      c.innerHTML = `<div class="form grid2"><label>Type <select data-f="type">${opts(V.procedure, p.type)}</select></label><label>Date <input type="date" data-f="date" value="${esc(p.date)}"></label>
        <label>Côté <select data-f="side">${opts({ '': '—', L: 'gauche', R: 'droit' }, p.side)}</select></label><label>Description <input data-f="target" value="${esc(p.target)}" placeholder="ex. corticectomie operculaire"></label>
        <div class="span2 rp"></div><div class="span2 hb"></div><label class="span2">Complications <input data-f="complications" value="${esc(p.complications)}"></label>
        <label class="span2">Notes <textarea data-f="notes" rows="2">${esc(p.notes || '')}</textarea></label></div>`;
      if (this.histologyField)
        c.querySelector('.hb').replaceWith(
          this.histologyField(p, null, { kind: 'procedure', id: p.id, text: 'histologie' })
        ); // v2.1.0 : vocabulaire fermé + texte libre
      if (this.resectionCard && !['rftc', 'neuromod'].includes(p.type)) {
        // v2.1.0 : contacts dans la résection, cavité ; v3.2.0 : coupes à côté des contacts
        const rc = this.resectionCard(p, { slices: true });
        c.after(rc);
        const sl = $('vpSlices'),
          card = sl && sl.closest('.card'),
          side = rc.querySelector('.rs-side');
        if (sl && side) {
          side.innerHTML =
            '<div class="rs-side-h"><b>Coupes IRM</b> <span class="muted small">calques : régions cibles de l’intervention, volume de résection segmenté</span></div>';
          side.appendChild(sl);
          if (card) card.remove();
        }
      }
      const hy = S.latestHypotheses(d).filter(H => ['confirmed', 'testing', 'proposed'].includes(H.status));
      const pm = { kind: 'procedure', id: p.id, text: V.procedure[p.type] },
        changed = () => {
          clearTimeout(this._vpSl);
          this._vpSl = setTimeout(() => {
            if (this.slices && this._ipHost && this._ipHost.closest('#vpSlices')) {
              this._slvSurg = { regions: p.regions, extent: p.extent, hyps: hy, proc: p };
              this.updateImagingLayers();
            }
          }, 300);
        }; // régions peintes sur les coupes mises à jour
      if (this.surgeryEditor && ['resection', 'lobectomy', 'litt', 'disconnection', 'other'].includes(p.type)) {
        c.querySelector('.rp').appendChild(this.surgeryEditor(p, hy, changed, 'procedure', pm));
        // audit P62 : le côté se choisit une fois, avec l'intervention (gabarit) ; plus de second « Côté » au-dessus
        const sd = c.querySelector('[data-f=side]');
        if (sd) sd.parentElement.remove();
      } else c.querySelector('.rp').appendChild(this.regionPicker(p.regions, changed, pm));
      this.bindFields(c, p, 'procedure', k => {
        if (k === 'date' || k === 'type') {
          this.renderParcours();
          this.renderSubbar();
        }
        if (k === 'type') this.renderProcedureView(box, this.stageByKey(st.key));
      });
      // audit P62 : « supprimer » n'est plus collé à « + évaluation du devenir » : il passe par « ⋯ »
      const vpDel = async () => {
        if (!(await SV.Dialog.ask('Supprimer cette procédure ?'))) return;
        this.edit({}, () => {
          S.remove(d, 'procedure', p.id);
        });
        this.go({ stage: 'dossier' });
      };
      $('vpMore').onclick = ev => {
        const r = ev.currentTarget.getBoundingClientRect();
        this.popupMenu([{ label: 'Supprimer l’intervention…', danger: true, run: vpDel }], r.left, r.bottom + 4);
      };
      $('vpOut').onclick = () => {
        this.edit({}, () => {
          S.addOutcome(d, { procedureId: p.id });
        });
        this.go({ stage: 'followup' });
      };
      // v5.2 : coupes du T1 avec les régions opérées, IRM post-opératoire associée (redessinées quand les régions changent)
      const slices = () =>
        this.mountSurgerySlices &&
        this.mountSurgerySlices($('vpSlices'), {
          key: 'proc:' + p.id,
          regions: p.regions,
          extent: p.extent,
          hyps: hy,
          proc: p,
        });
      slices();
      const outs = d.outcomes.filter(o => S.outcomeProcedure(d, o) === p);
      $('vpOuts').innerHTML = outs
        .map(
          o =>
            `<div class="row-line">${fmtDate(o.date)} : Engel <b>${esc(o.engel || '?')}</b> · ILAE <b>${esc(o.ilae || '?')}</b> · ${S.outcomeMonths(d, o)} mois</div>`
        )
        .join('');
    },

    // ================================================================ suivi
    renderFollowupView(box) {
      const d = this.dossier;
      box.innerHTML = `<div class="scr-inner"><div class="view-head"><h3>Suivi</h3><span class="muted">devenir après l’intervention : recul calculé de la date de l’intervention à celle de l’évaluation (modifiable)</span><span class="spacer"></span><button class="primary" id="vfAdd">+ évaluation</button></div><div class="card" id="vfList"></div><div class="card" id="vfExams"></div></div>`;
      // bilans de suivi (neuropsychologie, imagerie post-opératoire…) : rangés avec les autres bilans du dossier
      const pd =
        d.procedures
          .map(p => p.date)
          .filter(Boolean)
          .sort()[0] || '';
      if (this.renderExamsView)
        this.renderExamsView($('vfExams'), {
          embed: true,
          title: 'Bilans de suivi',
          intro: 'neuropsychologie, imagerie post-opératoire… — rangés avec les autres bilans du dossier',
          filter: x => x.phase === 'postop' || (!!pd && !!x.date && String(x.date) > String(pd)),
          defaults: { phase: 'postop', date: S.today() },
          empty:
            'Aucun bilan de suivi : « + Bilan » (neuropsychologie post-opératoire, IRM post-opératoire, EEG de contrôle…).',
        });
      $('vfAdd').onclick = () => {
        const p = d.procedures
          .slice()
          .sort((a, b) => String(a.date).localeCompare(String(b.date)))
          .pop();
        this.edit({}, () => {
          S.addOutcome(d, { procedureId: p ? p.id : null });
        });
        this.renderDxOutcomes($('vfList'));
        this.renderParcours();
      };
      this.renderDxOutcomes($('vfList'));
    },
  };
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
