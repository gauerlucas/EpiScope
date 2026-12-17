/* EpiScope — implant_view.js (ligne v4) : onglets d'une exploration (docs/V4.md, « Onglets d'une exploration »).
 *   - onglet « Implantation » d'une SEEG, dans l'ordre du temps : à gauche le schéma prévu (planifié, importé, ou joint
 *     sur papier : image ou PDF), à droite le schéma d'implantation réalisé (électrodes reconstruites sur le scanner
 *     post-implantation, régions des plots), dessous le tableau prévu / réalisé ; chaque outil s'ouvre par le bouton de
 *     sa colonne (Planifier, Importer une planification, Joindre un schéma, Reconstruire / Reprendre la localisation).
 *   - onglet « Synthèse » d'une SEEG : ce qui a été recueilli, les rubriques rédigées, les captures ; le rapport les
 *     reprend. « Tracés et résultats » et « Captures » s'ouvrent d'ici, de Crises et d'Intercritique.
 *   Regarder ces écrans n'écrit rien au dossier. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC || 'fr-FR');
  };
  const pl = (n, w, ws) => `${n} ${n > 1 ? ws || w + 's' : w}`;
  const M = {
    /** Lot 2 (fin) — fiche des plots d'une électrode : tissu d'après la segmentation, région la plus proche d'un plot en substance
     *  blanche, et le jugement « cortical d'après le signal » d'une personne (S.setContactCortical). pts : positions affichées des
     *  plots (pour la région la plus proche), facultatif. */
    contactsDialog(ex, spec, pts, after) {
      if (!spec || !spec.real) return;
      const d = this.dossier,
        n = spec.real.n || spec.real.contacts.length,
        At = this.atlas,
        user = (SV.Library && SV.Library.user) || '';
      const nearOf = k => {
        const p = pts && pts[k - 1],
          q = p && (p.p || p.pos || p);
        if (!q || !this.vepNearest) return null;
        try {
          const r = this.vepNearest(Array.isArray(q) ? q : [q.x, q.y, q.z], { mm: true });
          return r && r.label && At ? { name: At.label(r.label), mm: r.mm } : null;
        } catch (e) {
          return null;
        }
      };
      const m = document.createElement('div');
      m.className = 'modal';
      const draw = () => {
        m.innerHTML = `<div class="modal-card" style="max-width:720px"><div class="modal-head"><b>Plots de ${esc(spec.name)}</b> <span class="muted small">${pl(n, 'plot')} · plot 1 = le plus profond</span><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
          <p class="hint small">Le tissu vient de la segmentation de l’IRM : c’est une commodité. Un plot est cortical quand son signal est cortical : cochez-le, le jugement est noté avec votre nom et la date. La substance blanche n’est jamais citée comme une zone.</p>
          <table class="sf-t ct-t"><thead><tr><th>Plot</th><th>Tissu et région</th><th>Cortical d’après le signal</th></tr></thead><tbody>${Array.from(
            { length: n },
            (_, i) => {
              const k = i + 1,
                t0 = S.contactTissue(spec, k),
                T2 = t0.white ? S.contactTissue(spec, k, nearOf(k)) : t0,
                c = S.contactCortical(spec, k);
              return `<tr class="${T2.white ? 'wm' : ''}"><td><b>${esc(spec.name)}${k}</b></td><td>${esc(T2.text.split(' · cortical')[0])}</td><td><label class="mf-ck"><input type="checkbox" data-k="${k}"${c ? ' checked' : ''}> ${c ? `<span class="muted small">${esc(c.by || '')}${c.at ? ' · ' + esc(S.whenText(String(c.at).slice(0, 10))) : ''}</span>` : ''}</label></td></tr>`;
            }
          ).join('')}</tbody></table>
          <div class="modal-foot"><button class="btn primary ok">Fermer</button></div></div></div>`;
        const close = () => {
          m.remove();
          if (after) after();
        };
        m.querySelector('.close').onclick = close;
        m.querySelector('.ok').onclick = close;
        m.onclick = e => {
          if (e.target === m) close();
        };
        m.querySelectorAll('input[data-k]').forEach(
          c =>
            (c.onchange = () => {
              this.edit(
                { kind: 'exploration', id: ex.id, text: `${spec.name}${c.dataset.k} : cortical d’après le signal` },
                () => S.setContactCortical(d, ex, spec, +c.dataset.k, c.checked, user)
              );
              draw();
            })
        );
      };
      draw();
      document.body.appendChild(m);
    },
    renderImplantationView(box, st) {
      const d = this.dossier,
        ex = st.obj,
        T = SV.Trust,
        els = ex.electrodes || [],
        isReal = e => !!(e.real && e.real.contacts && e.real.contacts.length),
        real = els.filter(isReal);
      let plan = [];
      try {
        plan = this.seegPlanSpecs ? this.seegPlanSpecs(ex) : els.filter(e => e.target);
      } catch (e) {
        plan = [];
      }
      let Dt = { els: [], rows: [] };
      try {
        if (this.implantPrintData) Dt = this.implantPrintData(ex, {});
      } catch (e) {
        console.warn('implantation : schéma', e);
      }
      const row = name => Dt.rows.find(r => r.name === name) || {},
        mm = v => (v == null ? '—' : Math.round(v) + ' mm');
      const marks = real.map(e => T.of.electrode(d, ex, e)),
        nb = s => marks.filter(m => m.status === s).length;
      const ct = ex.ctImageId ? S.byId(d.imaging || [], ex.ctImageId) : null,
        rcp = this.implantPrintMeeting ? this.implantPrintMeeting(ex) : '';
      const hemi = e => (e.hemi === 'L' ? 'gauche' : e.hemi === 'R' ? 'droite' : ''),
        byName = (a, b) => String(a.name).localeCompare(String(b.name), 'fr', { numeric: true });
      const regs = e => {
        const R = e.real && e.real.regions;
        if (!R || !R.length) return '';
        const out = [];
        // audit P36 : libellés de la légende du schéma (régions VEP en français, sans le côté, déjà dans sa colonne) ;
        // substance blanche résumée « SB », LCR gardé, « autre » et « n/a » omis
        const At = this.atlas;
        for (const r of R) {
          const c = r ? +r.code || 0 : 0,
            n =
              c >= 1 && c <= 162 && At && At.label
                ? At.label(c).replace(/ [GD]$/, '')
                : c === 200
                  ? 'SB'
                  : c === 201
                    ? 'LCR'
                    : c === 202 || c === 0
                      ? ''
                      : r.name;
          if (n && n !== '—' && out[out.length - 1] !== n) out.push(n);
        }
        return out.join(' → ') || 'aucune région de l’atlas (hors cerveau ou non étiqueté)';
      };
      const state = e =>
        isReal(e)
          ? `localisée ${T.chip(T.of.electrode(d, ex, e), { only: ['status'] })}`
          : `<span class="muted">prévue</span>${e.auto ? ' ' + T.chip(T.of.electrode(d, ex, e), { only: ['status'] }) : ''}`;
      const f1 = v => String(v).replace('.', ','),
        devCell = e => {
          const dv = S.planDeviation(e);
          return dv
            ? `<span title="latéral ${f1(dv.lateral)} mm · le long de l’axe ${dv.depth > 0 ? '+' : ''}${f1(dv.depth)} mm (${dv.depth > 0 ? 'moins profond' : dv.depth < 0 ? 'plus profond' : 'à la profondeur prévue'}) · angle ${f1(dv.angle)}°${dv.checked ? '' : ' · reconstruction non vérifiée'}">${f1(dv.tip)} mm</span>`
            : isReal(e) && e.target && !(e.plan && e.plan.tip)
              ? '<span class="muted" title="Cible posée sur le gabarit : elle n’est pas dans le repère du patient, l’écart n’est pas mesuré">—</span>'
              : '';
        };
      const table = els.length
        ? `<table class="q-table impl-t"><tr><th>Électrode</th><th>Côté</th><th>Plots</th><th title="longueur prévue, de l’entrée au plot le plus profond">prévue</th><th>réalisée</th><th title="Distance entre la pointe prévue et la pointe reconstruite, dans le repère de l’IRM de référence ; mesurée pour une trajectoire chirurgicale (planification importée ou posée sur l’IRM du patient)">écart</th><th>État</th><th>Régions des plots, du plus profond au plus superficiel</th></tr>${els
            .slice()
            .sort(byName)
            .map(e => {
              const r = row(e.name),
                rg = regs(e),
                rm = isReal(e) ? T.of.regions(d, e) : null;
              return `<tr><td><b>${esc(e.name)}</b></td><td>${hemi(e)}</td><td>${isReal(e) ? e.real.n || e.real.contacts.length : e.nContacts || ''}</td><td>${mm(r.plan)}</td><td>${mm(r.real)}</td><td class="impl-dev">${devCell(e)}</td><td>${state(e)}</td><td class="impl-rg">${isReal(e) ? `<button class="mini-btn impl-ct" data-e="${esc(e.id)}" title="Plot par plot : tissu d’après la segmentation, région la plus proche, et « cortical d’après le signal »">plots…${Object.keys(e.cortical || {}).length ? ' <b>' + Object.keys(e.cortical).length + '</b>' : ''}</button> ` : ''}${rg ? esc(rg) + (rm && rm.status ? ' ' + T.chip(rm, { only: ['status'] }) : '') : `<span class="muted">${isReal(e) ? 'à calculer : validez la localisation' : esc(e.targetLabel || e.label || '')}</span>`}</td></tr>`;
            })
            .join('')}</table>`
        : '<div class="hint">Aucune électrode. « Planifier… » propose un schéma d’après les hypothèses du staff ; « Importer une planification… » lit celle du robot ou un tableau.</div>';
      // retours du 15 décembre (soir 2) : l'onglet suit le temps de l'implantation — à gauche le schéma prévu (planifié dans
      // EpiScope, importé du robot ou d'un tableau, ou joint sur papier), à droite le schéma d'implantation réalisé
      // (reconstruit depuis le scanner post-implantation) ; le tableau prévu / réalisé est dessous, sur toute la largeur
      const realNames = new Set(real.map(e => e.name)),
        built = (Dt.els || []).filter(e => e && e.contacts && e.contacts.length),
        realEls = built.filter(e => realNames.has(e.name));
      let planEls = [];
      try {
        planEls = plan
          .map(sp => {
            try {
              return this.buildElectrodeFor(sp, undefined, 'plan');
            } catch (e) {
              return null;
            }
          })
          .filter(e => e && e.contacts && e.contacts.length);
      } catch (e) {
        console.warn('implantation : schéma prévu', e);
      }
      const sheetsOf = E => {
        try {
          return ['L', 'R']
            .filter(sd => E.some(e => e.hemi === sd))
            .map(sd => (this.implant2dHtml ? this.implant2dHtml(E, sd, {}) : ''))
            .filter(Boolean)
            .join('');
        } catch (e) {
          console.warn('implantation : schéma 2D', e);
          return '';
        }
      };
      const schema = (key, E, empty) =>
        `<div class="impl-sch" data-k="${key}"><div class="impl-schh"><span class="muted small">${E.length ? pl(E.length, 'électrode') + ' dessinée' + (E.length > 1 ? 's' : '') : ''}</span><span class="seg impl-vseg" title="le même schéma en vue 3D que l’on tourne, ou sur les planches 2D"><button data-v="3d">3D</button><button data-v="2d">2D</button></span></div><div class="impl-3d" hidden></div><div class="impl-2d">${sheetsOf(E) || `<div class="hint">${empty}</div>`}</div></div>`;
      const docs = S.planDocs(ex),
        printBtn =
          this.implantPrint && els.length
            ? '<button class="mini-btn" data-a="print" title="pages A4, une par hémisphère : schéma 2D et tableau des électrodes">⎙ Imprimer le schéma 2D</button>'
            : '';
      const planSummary = plan.length
        ? `<div><b>${pl(plan.length, 'électrode')}</b>${rcp ? ` · décidé au staff du ${esc(fmtDate(rcp))}` : ''}</div><div class="muted small">${[
            'L',
            'R',
          ]
            .map(sd => {
              const L = plan.filter(e => e.hemi === sd);
              return L.length
                ? (sd === 'L' ? 'gauche : ' : 'droite : ') +
                    L.slice()
                      .sort(byName)
                      .map(e => esc(e.name))
                      .join(' ')
                : '';
            })
            .filter(Boolean)
            .join(' · ')}</div>`
        : `<div class="hint small impl-noplan">${docs.length ? 'Pas de trajectoire dans EpiScope : le schéma prévu est le document joint ci-dessous. La localisation nommera les électrodes détectées, à renommer comme sur le papier.' : 'Aucun schéma prévu : planifiez dans EpiScope, importez la planification du robot ou un tableau, ou joignez le schéma dessiné à la main (image ou PDF).'}</div>`;
      const docsHtml = docs.length
        ? `<div class="impl-docs">${docs
            .map(
              a =>
                `<span class="impl-doc" data-id="${esc(a.id)}"><button class="impl-doc-open" title="ouvrir">${/^image\//.test(a.mime || '') ? '<img alt="" hidden>' : '<span class="impl-doc-ic">PDF</span>'}<span>${esc(a.name)}</span></button><button class="mini-btn impl-doc-x" title="retirer (corbeille)">✕</button></span>`
            )
            .join('')}</div>`
        : '';
      const realBody = real.length
        ? `${this.anchorLineHtml(ex)}<div><b>${pl(real.length, 'électrode')}</b> sur ${els.length}, ${pl(
            real.reduce((n, e) => n + (e.real.n || e.real.contacts.length), 0),
            'plot'
          )}${ct ? ` · scanner du ${esc(fmtDate(ct.date)) || 'date inconnue'}` : ''}</div>
            <div class="small">${[nb('validated') && pl(nb('validated'), 'vérifiée'), nb('auto') && pl(nb('auto'), 'détectée', 'détectées') + ' à vérifier', nb('check') && nb('check') + ' à vérifier', nb('stale') && pl(nb('stale'), 'périmée')].filter(Boolean).join(' · ')}</div>
            ${this.locExtraHtml(ex)}${(() => {
              const Z = S.positionStale(d, ex);
              return Z.items.length
                ? `<div class="note small impl-stale"><span class="tm tm-stale">périmé</span> Calculé avant la dernière retouche des plots (${esc(S.whenText(String(Z.last).slice(0, 10)))}) : ${Z.items.map(x => `${esc(x.text)} — <span class="muted">${esc(x.fix)}</span>`).join(' ; ')}.</div>`
                : '';
            })()}${schema('real', realEls, 'Le schéma réalisé se dessine dès qu’une électrode est localisée.')}`
        : `<div class="impl-invite"><button class="primary" data-go="loc" title="Scanner post-implantation : recalage sur l’IRM, détection des plots, nommage d’après le schéma prévu, vérification électrode par électrode">Reconstruire les électrodes depuis le CT post-implantation…</button>
            <p class="hint small">Après l’implantation : le scanner est recalé sur l’IRM d’ancrage, les électrodes sont détectées (métal, droites, plots au pas du modèle) puis nommées${plan.length ? ' d’après le schéma prévu' : ''}. Une fois vérifiées, le schéma réalisé s’affiche ici.</p></div>${this.anchorLineHtml(ex)}`;
      box.innerHTML = `<div class="scr-inner wide impl"><div class="view-head"><h3>Implantation · ${esc(ex.label)}</h3><span class="muted">du schéma prévu au schéma réalisé ; les outils s’ouvrent par les boutons de chaque colonne</span><span class="spacer"></span></div>
        <div class="impl-cols">
          <div class="card impl-plan"><div class="card-h impl-ch"><span>Schéma prévu</span><span class="impl-tools"><button data-go="planif" title="Schéma d’implantation dans la vue 3D : proposition d’après les hypothèses, édition des trajectoires">Planifier…</button><button data-a="import" title="Planification du robot (ROSA) ou tableau des cibles et des entrées">Importer une planification…</button><button data-a="doc" title="Schéma dessiné à la main ou sorti d’un autre logiciel : image ou PDF, rangé dans le dossier">Joindre un schéma (image, PDF)…</button><input type="file" class="impl-docf" accept="image/*,application/pdf,.pdf" multiple hidden></span></div>
            ${planSummary}${docsHtml}${plan.length ? schema('plan', planEls, 'Le schéma 2D se dessine dès qu’une électrode prévue a une trajectoire.') : ''}${real.length ? '' : printBtn}</div>
          <div class="card impl-real"><div class="card-h impl-ch"><span>Schéma d’implantation réalisé</span><span class="impl-tools">${real.length ? `<button data-go="loc" title="Scanner post-implantation : détection des plots, nommage, vérification électrode par électrode. La reconstruction existante reste modifiable.">Reprendre la localisation…</button>${printBtn}` : ''}</span></div>
            ${realBody}</div>
        </div>
        <div class="card impl-elts"><div class="card-h">Électrodes, prévu et réalisé <span class="muted">${els.length || ''}</span></div>${table}</div></div>`;
      const redraw = () => this.renderImplantationView(box, st);
      box
        .querySelectorAll('.impl [data-go]')
        .forEach(b => (b.onclick = () => this.go({ stage: st.key, view: b.dataset.go })));
      box.querySelectorAll('.impl-ct').forEach(
        b =>
          (b.onclick = () =>
            this.contactsDialog(
              ex,
              els.find(e => e.id === b.dataset.e),
              (
                Dt.els.find(
                  x => x && (x.id === b.dataset.e || x.name === (els.find(e => e.id === b.dataset.e) || {}).name)
                ) || {}
              ).contacts,
              () => this.go({ stage: st.key, view: 'impl' })
            ))
      );
      const im = box.querySelector('[data-a=import]');
      if (im)
        im.onclick = () =>
          this.planImportDialog ? this.planImportDialog(ex) : this.go({ stage: st.key, view: 'planif' });
      const pr = box.querySelector('[data-a=print]');
      if (pr) pr.onclick = () => this.implantPrint(ex, {});
      {
        const vb = box.querySelector('[data-a=locv]');
        if (vb) vb.onclick = () => this.locVersionsDialog(ex, redraw);
      }
      // schéma papier joint : fichiers rangés par la bibliothèque, ouverts dans la visionneuse de l'application
      {
        const fi = box.querySelector('.impl-docf');
        box.querySelector('[data-a=doc]').onclick = () => {
          fi.value = '';
          fi.click();
        };
        fi.onchange = async () => {
          if (await this.planDocAttach(ex, [...fi.files])) redraw();
        };
        box.querySelectorAll('.impl-doc').forEach(el => {
          const a = docs.find(x => x.id === el.dataset.id);
          if (!a) return;
          const img = el.querySelector('img');
          if (img)
            SV.Library.readFile(d, a.file)
              .then(blob => {
                if (!blob || !img.isConnected) return;
                const u = URL.createObjectURL(blob);
                img.onload = () => setTimeout(() => URL.revokeObjectURL(u), 1000);
                img.src = u;
                img.hidden = false;
              })
              .catch(e => SV.U.warn('implant_view.planDoc', e));
          el.querySelector('.impl-doc-open').onclick = async () => {
            const blob = await SV.Library.readFile(d, a.file).catch(e => SV.U.warn('implant_view.planDoc', e));
            if (!blob) return this.toast('Fichier absent du dossier (archive légère ?)', 3500);
            if (this.fileViewer) this.fileViewer(blob, a.name + (/pdf/.test(a.mime) ? '.pdf' : ''), a.mime);
          };
          el.querySelector('.impl-doc-x').onclick = async () => {
            if (
              !(await SV.Dialog.ask(`Retirer « ${a.name} » de l’exploration ? Il reste dans la corbeille du dossier.`))
            )
              return;
            await SV.Library.removeFile(d, a.file).catch(e => SV.U.warn('implant_view.removeFile', e));
            this.edit({ kind: 'exploration', id: ex.id, text: 'schéma prévu retiré' }, () => S.removePlanDoc(d, ex, a));
            redraw();
          };
        });
      }
      // bascule 3D / 2D de chaque schéma (choix gardé pour la session) ; une seule vue 3D à la fois : ouvrir celle d'un
      // schéma remet l'autre en 2D
      {
        const V = (this.ui.implViews = Object.assign({ plan: '2d', real: '2d' }, this.ui.implViews || {}));
        const cards = [...box.querySelectorAll('.impl-sch')].map(el => ({
          el,
          k: el.dataset.k,
          seg: el.querySelector('.impl-vseg'),
          h3: el.querySelector('.impl-3d'),
          h2: el.querySelector('.impl-2d'),
          E: el.dataset.k === 'plan' ? planEls : realEls,
        }));
        const set = (c, v) => {
          c.seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
          c.h3.hidden = v !== '3d';
          c.h2.hidden = v === '3d';
        };
        const show = (c, v) => {
          if (v === '3d' && (!c.E.length || !this.slideImplant3d)) v = '2d';
          const was3d = cards.some(x => V[x.k] === '3d');
          for (const x of cards)
            if (x !== c && V[x.k] === '3d') {
              V[x.k] = '2d';
              set(x, '2d');
            }
          V[c.k] = v;
          set(c, v);
          if (v === '3d') this.slideImplant3d(c.h3, c.E);
          else if (was3d && !cards.some(x => V[x.k] === '3d') && this.slide3dClose) this.slide3dClose();
        };
        for (const c of cards) c.seg.querySelectorAll('button').forEach(b => (b.onclick = () => show(c, b.dataset.v)));
        const first3d = cards.find(c => V[c.k] === '3d');
        for (const c of cards) if (c !== first3d) set(c, '2d');
        if (first3d) show(first3d, '3d');
      }
      {
        const ab = box.querySelector('[data-a=anchor]');
        if (ab) ab.onclick = () => this.anchorMenu(ex, ab.getBoundingClientRect(), redraw);
      }
    },
    /** schéma prévu sur papier : fichiers copiés dans sourcedata/documents/ sous un nom BIDS (comme les pièces jointes d'un bilan ; le nom
     *  d'origine, qui porte souvent le nom du patient, ne va ni sur le disque ni dans le dossier) → nombre de pièces jointes */
    async planDocAttach(ex, files) {
      const d = this.dossier,
        L = SV.Library,
        ok = (files || []).filter(f => /^image\//.test(f.type || '') || /pdf$/i.test(f.type || f.name || ''));
      if (!d || !ok.length) {
        if ((files || []).length) this.toast('Une image ou un PDF, s’il vous plaît', 3000);
        return 0;
      }
      const add = [],
        taken = SV.BIDS.takenPaths(d);
      try {
        for (const f of ok) {
          const id = S.uid('F'),
            ext = /pdf/i.test(f.type || f.name || '')
              ? 'pdf'
              : (/^image\/(png|jpe?g|webp|gif|bmp)$/.exec(f.type || '') || [, 'png'])[1].replace('jpeg', 'jpg'),
            file = SV.BIDS.docFile(d, { explorationId: ex.id, kind: 'implantplan', ext }, taken);
          taken.add(file);
          await L.writeFile(d, file, f);
          add.push({
            id,
            file,
            mime: f.type || (ext === 'pdf' ? 'application/pdf' : 'image/' + ext),
            size: f.size || 0,
            by: L.user,
          });
        }
      } finally {
        // fichiers écrits d'abord (écritures asynchrones), puis rattachés d'un seul coup — aussi ceux écrits avant une erreur
        if (add.length)
          this.edit({ kind: 'exploration', id: ex.id, text: 'schéma prévu joint' }, () => S.addPlanDocs(d, ex, add));
      }
      if (add.length) {
        await this.flushSave();
        this.toast(add.length > 1 ? `${add.length} schémas prévus joints` : 'Schéma prévu joint', 2500);
      }
      return add.length;
    },
    /** onglet « Synthèse » d'une SEEG : l'écran du rapport, côté rédaction (données recueillies, rubriques, captures) */
    renderSeegSynthesisView(box, st) {
      return this.renderSeegReportView(box, st, 'synthese');
    },
    /** ligne v4 (lot 5b) — sous les électrodes reconstruites : écart prévu / réalisé de l'exploration, versions gardées de la localisation */
    locExtraHtml(ex) {
      const D = S.planDeviations(ex),
        V = S.locVersions(ex),
        f1 = v => String(v).replace('.', ','),
        cur = V.find(x => x.inService);
      return `${D.n ? `<div class="small"><b>Écart prévu / réalisé</b> à la pointe, sur ${pl(D.n, 'trajectoire chirurgicale', 'trajectoires chirurgicales')} : médiane ${f1(D.median)} mm, maximum ${f1(D.max)} mm <span class="muted">(détail par électrode dans le tableau)</span></div>` : ''}
        <div class="small">${V.length ? `<b>Versions de la localisation</b> : ${V.length} gardée${V.length > 1 ? 's' : ''}${cur ? ' · en service : celle du ' + esc(fmtDate(String(cur.v.date).slice(0, 10))) : ' · l’état présent a été modifié depuis la dernière validation'} <button class="mini-btn" data-a="locv">Versions…</button>` : '<span class="muted">Chaque validation de la localisation est gardée comme une version ; la précédente n’est jamais perdue.</span>'}</div>`;
    },
    locVersionsDialog(ex, after) {
      const d = this.dossier,
        m = document.createElement('div');
      m.className = 'modal';
      document.body.appendChild(m);
      const f1 = v => String(v).replace('.', ',');
      const draw = () => {
        const V = S.locVersions(ex);
        m.innerHTML = `<div class="modal-card" style="max-width:760px"><div class="modal-head"><b>Versions de la localisation — ${esc(ex.label)}</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
          <p class="hint small">Chaque validation est gardée. Remettre une version en service redonne à chaque électrode ses plots de cette version ; les régions des plots sont recalculées, et l’état présent reste gardé comme une version.</p>
          <table class="sf-t"><thead><tr><th>Validée</th><th>par</th><th>Électrodes</th><th>Plots</th><th>Par rapport à l’état présent</th><th></th></tr></thead><tbody>${V.map(
            x => `<tr data-v="${esc(x.v.id)}"><td>${esc(fmtDate(String(x.v.date).slice(0, 10)))} ${esc(String(x.v.date).slice(11, 16))}${x.v.note ? ` <span class="muted small">${esc(x.v.note)}</span>` : ''}</td><td>${esc(x.v.by || '')}</td><td>${x.v.n}</td><td>${x.v.contacts}</td>
            <td>${x.inService ? '<span class="tm tm-validated">en service</span>' : [x.moved ? pl(x.moved, 'électrode déplacée', 'électrodes déplacées') + (x.maxMove ? ` (jusqu’à ${f1(x.maxMove)} mm)` : '') : '', x.added ? pl(x.added, 'électrode') + ' en plus aujourd’hui' : '', x.gone ? pl(x.gone, 'électrode') + ' qui n’existe' + (x.gone > 1 ? 'nt' : '') + ' plus' : ''].filter(Boolean).join(' · ') || 'mêmes plots'}</td>
            <td>${x.inService ? '' : '<button class="mini-btn" data-a="use">Remettre en service</button>'}</td></tr>`
          ).join('')}</tbody></table></div></div>`;
        m.querySelector('.close').onclick = () => m.remove();
        m.querySelectorAll('[data-a=use]').forEach(
          b =>
            (b.onclick = async () => {
              const id = b.closest('tr').dataset.v;
              if (
                !(await SV.Dialog.ask(
                  'Remettre cette version de la localisation en service ? Les positions des plots de l’exploration changent ; l’état présent reste gardé.'
                ))
              )
                return;
              const r = this.edit(
                { kind: 'exploration', id: ex.id, text: 'localisation : version remise en service' },
                () => S.useLocVersion(d, ex, id, (SV.Library && SV.Library.user) || '')
              );
              if (!r) return;
              if (this.stampRegions) {
                try {
                  this.stampRegions(ex, { force: true });
                } catch (e) {
                  console.warn(e);
                }
              }
              if (this.ctx && this.ctx.explorationId === ex.id) {
                const stw = S.toWorkspace(d, this.ctx);
                this.state.electrodes = stw.electrodes;
                if (this.rebuildElectrodes) this.rebuildElectrodes();
              }
              this.toast(
                `Version remise en service : ${pl(r.restored, 'électrode')}${r.cleared ? ', ' + pl(r.cleared, 'reconstruction retirée', 'reconstructions retirées') : ''}${r.missing ? ', ' + r.missing + ' absente(s) de l’exploration' : ''}`,
                5000
              );
              draw();
              if (after) after();
            })
        );
      };
      m.onclick = e => {
        if (e.target === m) m.remove();
      };
      draw();
    },
    /** ligne v4 (lot 5a) — ligne « Image d'ancrage » d'une exploration, et les temps d'imagerie du dossier */
    anchorLineHtml(ex) {
      const d = this.dossier,
        a = S.anchorOf(d, ex),
        T = S.timePoints(d),
        nm = im => im.label || S.modalityText(im);
      if (!a) return '<div class="impl-anchor muted small">Image d’ancrage : aucune IRM anatomique au dossier.</div>';
      const when =
        a.days == null
          ? ''
          : a.days >= 0
            ? `faite ${a.days} j avant le début de l’exploration`
            : `faite ${-a.days} j après le début de l’exploration`;
      return `<div class="impl-anchor"><div><b>Image d’ancrage</b> : ${esc(nm(a.im))}${a.im.date ? ' du ' + esc(fmtDate(a.im.date)) : ''} <span class="tm ${a.auto ? 'tm-auto' : 'tm-validated'}" title="${a.auto ? 'Proposée : la T1 la plus proche avant le début de l’exploration' : 'Choisie par un utilisateur'}">${a.auto ? 'proposée' : 'choisie'}</span>${when ? ` <span class="muted small">${when}</span>` : ''} <button class="mini-btn" data-a="anchor">Changer…</button></div>
        ${a.isRef ? '' : `<div class="hint warn small">Ce n’est pas l’image de référence du dossier (${esc(a.ref ? nm(a.ref) : 'aucune')}). Aujourd’hui les positions des plots restent calculées dans la référence du dossier ; l’ancre est notée, et servira quand chaque exploration aura sa transformation en service.</div>`}
        <div class="muted small">Temps d’imagerie du dossier : ${T.map(t => `${t.from ? esc(S.whenText(t.from)) + (t.to !== t.from ? ' → ' + esc(S.whenText(t.to)) : '') : 'sans date'} (${pl(t.images.length, 'image')})`).join(' · ') || 'aucune image'}</div></div>`;
    },
    anchorMenu(ex, rect, after) {
      const d = this.dossier,
        a = S.anchorOf(d, ex),
        nm = im => im.label || S.modalityText(im),
        L = (d.imaging || [])
          .filter(im => !im.derived && S.ANAT_MRI.includes(im.modality))
          .sort((x, y) => String(x.date || '').localeCompare(String(y.date || '')));
      const set = id => {
        this.edit({ kind: 'exploration', id: ex.id, text: 'image d’ancrage de l’exploration' }, () =>
          S.setAnchor(d, ex, id)
        );
        if (after) after();
      };
      this.popupMenu(
        [{ head: `Image d’ancrage · ${ex.label}` }].concat(
          L.map(im => ({
            label: `${a && a.im === im ? '● ' : ''}${nm(im)}${im.date ? ' · ' + fmtDate(im.date) : ''}`,
            run: () => set(im.id),
          })),
          ex.anchorId ? [{ label: 'Revenir à l’ancre proposée', run: () => set(null) }] : []
        ),
        Math.min(rect.left, window.innerWidth - 380),
        rect.bottom + 4
      );
    },
    /** onglet « Rapport » d'une phase 1 (ou d'une autre exploration de scalp) : ce que le compte rendu contiendra — rubriques
     *  rédigées ou non, crises décrites, captures retenues —, son aperçu, et sa génération. Rien n'est écrit en regardant. */
    renderEegReportView(box, st) {
      const d = this.dossier,
        ex = st.obj,
        E = ex.eeg || {},
        szs = S.seizuresOfExploration(d, ex.id),
        nDesc = szs.filter(z => (z.events || []).length).length,
        K = S.keptCaptures(d, ex.id).length;
      const F = [
        ['background', 'Rythme de fond', 'inter'],
        ['interictal', 'Anomalies intercritiques', 'inter'],
        ['ictal', 'EEG critique', 'crises'],
        ['postictal', 'Post-critique', 'crises'],
        ['synthInter', 'Synthèse intercritique', 'synthese'],
        ['synthIctal', 'Synthèse des crises', 'synthese'],
        ['conclusion', 'Conclusion', 'synthese'],
      ];
      const todo = F.filter(f => !String(E[f[0]] || '').trim()),
        cr = SV.EegCR ? SV.EegCR.crHTML(ex) : '';
      box.innerHTML = `<div class="scr-inner wide erp"><div class="view-head"><h3>Rapport · ${esc(ex.label)}</h3><span class="muted">${esc(fmtDate(ex.start))}${ex.end ? ' → ' + esc(fmtDate(ex.end)) : ''}</span><span class="spacer"></span><button class="btn primary" data-a="gen" title="Choix des rubriques, des images et du format, puis le document">Générer le compte rendu…</button></div>
        <div class="erp-cols"><div class="card erp-state"><div class="card-h">Ce que le rapport reprend</div>
          <ul class="erp-l">${F.map(f => `<li class="${String(E[f[0]] || '').trim() ? 'ok' : 'todo'}"><a data-go="${f[2]}">${esc(f[1])}</a> <span class="tm ${String(E[f[0]] || '').trim() ? 'tm-validated' : 'tm-check'}">${String(E[f[0]] || '').trim() ? 'rédigé' : 'à rédiger'}</span></li>`).join('')}
            <li><a data-go="crises">Crises</a> <span class="muted">${pl(szs.length, 'crise')}, ${nDesc} avec sémiologie décrite</span></li><li><a data-go="galerie">Captures retenues</a> <span class="muted">${K || 'aucune'}</span></li></ul>
          <p class="hint small">${todo.length ? pl(todo.length, 'rubrique') + ' à rédiger : le rapport se génère quand même, sans elles.' : 'Toutes les rubriques sont rédigées.'} Les rubriques se rédigent dans leurs onglets ; cette page ne modifie rien.</p></div>
          <div class="card erp-prev"><div class="card-h">Compte rendu EEG, tel qu’il sera repris</div>${cr ? `<div class="erp-doc">${cr}</div>` : '<div class="hint">Rien de rédigé pour l’instant : Intercritique, Crises et Synthèse portent les rubriques du compte rendu.</div>'}</div></div></div>`;
      box.querySelector('[data-a=gen]').onclick = () => this.reportDialog({ exploration: ex });
      box
        .querySelectorAll('[data-go]')
        .forEach(a => (a.onclick = () => this.go({ stage: st.key, view: a.dataset.go })));
    },
    /** Synthèse d'une exploration : les captures que l'on a retenues pour elle (« ★ » posé dans les onglets Intercritique,
     *  Crises, la galerie ou la fenêtre de la capture — retours du 16 décembre : plus de détour par « Toutes les captures »),
     *  à la suite de l'écran ; le ★ de chaque vignette la retire */
    synthKeptCaptures(box, st) {
      const d = this.dossier,
        ex = st && st.obj,
        host0 = box.querySelector('.scr-inner') || box;
      if (!d || !ex || !this.renderGallery) return;
      const old = host0.querySelector('.syn-kept');
      if (old) old.remove();
      const K = S.keptCaptures(d, ex.id),
        c = document.createElement('div');
      c.className = 'card syn-kept';
      c.innerHTML = `<div class="syn-kh"><b>Captures retenues pour la synthèse</b> <span class="muted">${K.length || 'aucune'}</span></div>${K.length ? '<div class="syn-kg"></div>' : '<div class="hint small">Le bouton « ★ » d’une capture, dans les onglets Intercritique et Crises ou dans la fenêtre de la capture, la retient ici ; le rapport et le staff les reprennent en premier.</div>'}`;
      host0.appendChild(c);
      if (K.length)
        this.renderGallery(c.querySelector('.syn-kg'), { explorationId: ex.id, filter: g => !!g.keep, compact: true });
    },
    /** boutons ajoutés en tête d'un écran : ce qui n'est plus un onglet s'ouvre depuis l'onglet qui le concerne */
    viewHeadTools(box, st, view) {
      if (!['seeg', 'phase1', 'other'].includes(st.kind)) return;
      const head = box.querySelector('.view-head');
      if (!head) return;
      const add = (label, loc, title) => {
        const b = document.createElement('button');
        b.className = 'mini-btn vh-tool';
        b.textContent = label;
        b.title = title || '';
        b.onclick = () => this.go(Object.assign({ stage: st.key }, loc));
        head.appendChild(b);
      };
      if (!head.querySelector('.spacer')) {
        const sp = document.createElement('span');
        sp.className = 'spacer';
        head.appendChild(sp);
      }
      // dessins de l'auteur (10 décembre) : plus de page « Tracés et résultats » — tracés et calculs se gèrent dans la Vue d'ensemble,
      // crise par crise dans l'onglet Crises, période par période dans l'onglet Intercritique
      // retours du 4 décembre : le compte rendu se génère de la Vue d'ensemble et de la Synthèse (plus d'onglet Rapport)
      // audit P04 : le rapport se génère par le bouton « Rapport » de la barre du haut (même fenêtre) ; le schéma 2D
      // s'imprime depuis l'Implantation seulement
      if (view === 'apercu' || view === 'synthese' || view === 'rapport')
        head.querySelectorAll('#srGen, #srI2d').forEach(b => b.remove());
      if (view === 'apercu' && st.kind === 'seeg' && this.seegGeneralCard) this.seegGeneralCard(box, st);
      if (view === 'synthese') this.synthKeptCaptures(box, st);
      if (view === 'synthese') add('Captures ›', { view: 'galerie' }, 'Toutes les captures de l’exploration');
      if (view === 'loc' || view === 'galerie') {
        const b = document.createElement('button');
        b.className = 'mini-btn vh-tool';
        b.textContent = view === 'loc' ? '‹ Implantation' : '‹ Synthèse';
        b.onclick = () => this.go({ stage: st.key, view: view === 'loc' ? 'impl' : 'synthese' });
        head.insertBefore(b, head.firstChild);
      }
    },
  };
  Object.assign(A, M);
})((window.SV = window.SV || {}));
