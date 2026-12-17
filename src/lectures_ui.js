/* EpiScope — lectures_ui.js (ligne v4, retours de l'auteur du 15 décembre, second lot) : les onglets Intercritique et Crises
 * d'une exploration, rangés de la même façon (modèle : src/store/lectures.js).
 *   - En haut, la liste des éléments lus : périodes intercritiques (datées plus ou moins précisément, une nuit va d'un jour au
 *     lendemain ; avec ou sans tracé) ou crises (heure, vigilance et stade de sommeil, type). Chacun porte sa lecture en texte
 *     libre (faite ici ou sur un autre poste), ses cartes 10-20 en scalp, ses captures, ses calculs, et le drapeau
 *     « représentatif » (★) : la synthèse se fait sur les éléments représentatifs, sur tous quand aucun ne l'est.
 *   - Au-dessus de la liste, les regroupements de la synthèse : foyers intercritiques (pointes ou ondes lentes, une couleur
 *     chacun) et types de crises ; une saisie rapide de crise (heure, vigilance, type) pour entrer ce qu'on lit d'un tracé.
 *   - En dessous, le matériel : tracés importés (liés ou non, plusieurs crises ou de l'intercritique : la même liste dans les
 *     deux onglets), vidéos, captures, dérivés (calculs, jeux de sources avec leur vue 3D).
 * La Vue d'ensemble ne gère plus rien (exploration_hub.js) : elle montre ; la Synthèse se fait par type et par foyer
 * (synthesis_cols.js). Regarder n'écrit rien : tout changement passe par this.edit, au geste. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  if (!A || !S) return;
  const V = S.V;
  const pl = (n, a, b) => `${n} ${n > 1 ? b || a + 's' : a}`;
  const isVideo = g => !!g && /^video\//.test(g.mime || '');
  const dm = v => {
    v = String(v || '');
    return v.length > 10
      ? `${v.slice(8, 10)}/${v.slice(5, 7)} ${v.slice(11, 16)}`
      : v
        ? `${v.slice(8, 10)}/${v.slice(5, 7)}`
        : 'heure inconnue';
  };
  const SZ_MAPS = [
    ['onset', 'Début', 'ictal'],
    ['body', 'Corps de crise', 'ictal'],
    ['post', 'Lent post-critique', 'slowW'],
  ];
  // vigilance d'une crise dans la saisie rapide et la liste : veille, sommeil et son stade
  const VIG_OPTS = [
    ['', '—'],
    ['wake', 'veille'],
    ['sleep', 'sommeil'],
    ['sleep:N1', 'sommeil N1'],
    ['sleep:N2', 'sommeil N2'],
    ['sleep:N3', 'sommeil N3'],
    ['sleep:REM', 'sommeil paradoxal'],
  ];
  const vigKey = sz => (sz.vigilance === 'sleep' && sz.stage ? 'sleep:' + sz.stage : sz.vigilance || '');
  const vigSet = (sz, k) => {
    const [v, st] = String(k || '').split(':');
    sz.vigilance = v || '';
    sz.stage = v === 'sleep' ? st || '' : '';
  };
  const vigSelect = (cls, cur) =>
    `<select class="${cls}" title="Vigilance au début de la crise (stade de sommeil si connu)">${VIG_OPTS.map(([k, l]) => `<option value="${k}"${k === (cur || '') ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const typeSelect = (cls, types, cur) =>
    `<select class="${cls}" title="Type de crise : regroupe les crises pour la synthèse"><option value="">type —</option>${types.map(t => `<option value="${esc(t.id)}"${cur === t.id ? ' selected' : ''}>${esc(t.label || 'type')}</option>`).join('')}<option value="+">＋ nouveau type…</option></select>`;
  const dot = c => `<i class="lec-dot" style="background:${esc(c || '#888')}"></i>`;

  const M = {
    // ================================================================ éléments communs
    /** une tête 10-20 d'une lecture (`key` = ce que modifie un clic, `vals` = la carte), avec son titre */
    lecHead(key, title, vals, cat, o) {
      const E = SV.EegCR;
      o = o || {};
      if (!E || !E.headSVG) return '';
      return `<figure class="lec-map${o.empty ? ' empty' : ''}" data-m="${esc(key)}"><figcaption>${o.color ? dot(o.color) : ''}${esc(title)}</figcaption>${E.headSVG(vals || {}, cat, { size: o.size || 108, edit: !!o.edit, color: o.color, layers: o.layers })}<span class="lec-topo muted small">${esc((E.topoText && E.topoText(vals || {})) || '')}</span></figure>`;
    },
    /** clic sur une électrode d'une tête : fn(clé, électrode) ; clic droit : fn(clé, électrode, true) (effacer) */
    lecBindHeads(root, fn) {
      root.querySelectorAll('.lec-map[data-m] .eh-el.ed').forEach(g => {
        const key = g.closest('.lec-map').dataset.m;
        g.onclick = ev => {
          ev.stopPropagation();
          fn(key, g.dataset.el, false);
        };
        g.oncontextmenu = ev => {
          ev.preventDefault();
          fn(key, g.dataset.el, true);
        };
      });
    },
    /** zone de texte libre d'un élément lu : enregistrée à la sortie du champ */
    lecBindText(el, obj, key, meta) {
      if (!el) return;
      el.onchange = () => {
        const v = el.value.trim();
        if (v === (obj[key] || '')) return;
        this.edit(meta, () => {
          obj[key] = v;
        });
      };
    },
    /** bandeau des regroupements : types de crises (`kind` = 'type') ou foyers intercritiques ('focus') */
    lecGroupsHtml(ex, kind, counts) {
      const L = kind === 'type' ? ex.szTypes || [] : ex.foci || [];
      const chip = x =>
        `<button class="lec-grp" data-g="${esc(x.id)}" title="${esc(x.text || 'Nom, couleur, description')}">${dot(x.color)}${esc(x.label || '—')}${kind === 'focus' ? ` <small>${esc(S.FOCUS_KIND[x.kind] || '')}</small>` : ''}${counts && counts[x.id] ? ` <small class="muted">×${counts[x.id]}</small>` : ''}</button>`;
      return `<div class="lec-grps" data-kind="${kind}"><span class="lec-grps-h">${kind === 'type' ? 'Types de crises' : 'Foyers'}</span>${L.map(chip).join('')}<button class="mini-btn lec-grp-add" title="${kind === 'type' ? 'Un type regroupe des crises semblables pour la synthèse (ex. crises hypermotrices nocturnes)' : 'Un foyer de pointes ou un foyer lent, suivi d’une période à l’autre ; une couleur chacun'}">＋ ${kind === 'type' ? 'type' : 'foyer'}</button><span class="muted small">${kind === 'type' ? 'la synthèse se fait par type' : 'la synthèse se fait par foyer, à la veille et au sommeil'}</span></div>`;
    },
    lecBindGroups(host, ex, kind, redraw) {
      const box = host.querySelector(`.lec-grps[data-kind=${kind}]`);
      if (!box) return;
      const L = () => (kind === 'type' ? ex.szTypes || [] : ex.foci || []);
      box.querySelectorAll('.lec-grp').forEach(
        b =>
          (b.onclick = () =>
            this.lecGroupDialog(
              ex,
              kind,
              L().find(x => x.id === b.dataset.g),
              redraw
            ))
      );
      box.querySelector('.lec-grp-add').onclick = () => this.lecGroupDialog(ex, kind, null, redraw);
    },
    /** fenêtre d'un type de crise ou d'un foyer : nom, sorte (foyer), couleur, description ; retrait par la corbeille.
     *  after(x) reçoit l'élément créé ou modifié. */
    lecGroupDialog(ex, kind, x, after) {
      const d = this.dossier,
        focus = kind === 'focus',
        cur = x || { label: '', kind: 'spikes', color: '', text: '' },
        m = document.createElement('div');
      const color =
        cur.color ||
        (focus
          ? S.completeFocus({ kind: 'spikes' }, ex.foci || []).color
          : S.completeSzType({}, ex.szTypes || []).color);
      m.className = 'modal';
      m.innerHTML = `<div class="modal-card" style="max-width:480px"><div class="modal-head"><b>${x ? (focus ? 'Foyer' : 'Type de crise') : focus ? 'Nouveau foyer' : 'Nouveau type de crise'}</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
        <p class="hint small">${focus ? 'Un foyer regroupe ce qui se lit d’une période à l’autre au même endroit. Sa carte se dessine dans chaque période ; la synthèse le résume à la veille et au sommeil.' : 'Un type regroupe des crises semblables. La synthèse résume chaque type : cartes du début, du corps de crise et du lent post-critique.'}</p>
        <label class="dkb-f">Nom <input class="lg-label" value="${esc(cur.label || '')}" placeholder="${focus ? 'ex. pointes temporales gauches' : 'ex. crises temporales avec automatismes'}"></label>
        ${
          focus
            ? `<label class="dkb-f">Sorte <select class="lg-kind">${Object.entries(S.FOCUS_KIND)
                .map(([k, l]) => `<option value="${k}"${cur.kind === k ? ' selected' : ''}>${l}</option>`)
                .join('')}</select></label>`
            : ''
        }
        <label class="dkb-f">Couleur <input type="color" class="lg-color" value="${esc(color)}"></label>
        <label class="dkb-f">Description <textarea class="lg-text" rows="2" placeholder="facultatif">${esc(cur.text || '')}</textarea></label>
        <div class="modal-foot">${x ? '<button class="btn danger lg-rm">Retirer…</button><span class="spacer"></span>' : ''}<button class="btn primary ok">${x ? 'Enregistrer' : 'Créer'}</button></div></div></div>`;
      document.body.appendChild(m);
      const q = s => m.querySelector(s),
        close = () => m.remove();
      q('.close').onclick = close;
      m.onclick = e => {
        if (e.target === m) close();
      };
      setTimeout(() => q('.lg-label').focus(), 0);
      q('.lg-label').onkeydown = e => {
        if (e.key === 'Enter') q('.ok').click();
      };
      q('.ok').onclick = () => {
        const label = q('.lg-label').value.trim();
        if (!label) {
          this.toast('Donner un nom');
          return;
        }
        const vals = { label, color: q('.lg-color').value, text: q('.lg-text').value.trim() };
        if (focus) vals.kind = q('.lg-kind').value;
        let out = x;
        this.edit(
          {
            kind: 'exploration',
            id: ex.id,
            text: (focus ? 'foyer ' : 'type de crise ') + label + (x ? ' modifié' : ' créé'),
          },
          () => {
            if (x) Object.assign(x, vals);
            else out = focus ? S.addFocus(ex, vals) : S.addSzType(ex, vals);
          }
        );
        close();
        if (after) after(out);
      };
      const rm = q('.lg-rm');
      if (rm)
        rm.onclick = async () => {
          const n = focus
            ? (ex.periods || []).filter(p => p.foci && p.foci[x.id]).length
            : S.seizuresOfExploration(d, ex.id).filter(z => z.typeId === x.id).length;
          if (
            !(await SV.Dialog.ask(
              focus
                ? `Retirer le foyer « ${x.label} » ? Il va à la corbeille du dossier ; ses cartes dans ${pl(n, 'période')} restent et reviennent avec lui.`
                : `Retirer le type « ${x.label} » ? Il va à la corbeille du dossier ; ${pl(n, 'crise')} le gardent et le retrouvent s’il est restauré.`
            ))
          )
            return;
          this.edit({ kind: 'exploration', id: ex.id, text: (focus ? 'foyer ' : 'type de crise ') + 'retiré' }, () =>
            focus ? S.removeFocus(d, ex, x) : S.removeSzType(d, ex, x)
          );
          close();
          if (after) after(null);
        };
    },
    /** matériel de l'exploration sous la liste : tracés importés (la liste commune), puis selon l'onglet */
    lecMaterial(host, ex, which, redraw) {
      const d = this.dossier,
        Lk = S.explorationLinks(d, ex);
      host.innerHTML = `<div class="card lec-mat"><section class="ovh-sec" data-s="rec"></section>${which === 'crises' ? '<section class="ovh-sec" data-s="vid"></section>' : ''}<section class="ovh-sec" data-s="der"></section></div>`;
      const sec = k => host.querySelector(`.ovh-sec[data-s=${k}]`);
      this.hubRecs(sec('rec'), ex, Lk, redraw);
      const head = sec('rec').querySelector('.sec-head');
      if (head) {
        const t = document.createElement('span');
        t.className = 'sec-tools';
        t.innerHTML = `<span class="muted small">${which === 'crises' ? 'liés ou non à une crise, plusieurs crises ou de l’intercritique' : 'une plage d’un tracé devient une période ; un tracé importé après coup se lie à sa période'}</span><button class="mini-btn" data-a="imp" title="EDF / BDF, BrainVision (.vhdr + .eeg + .vmrk), dossier BIDS ; rangé dans le dossier du patient, rien ne quitte le poste">＋ Tracé…</button>`;
        head.appendChild(t);
        t.querySelector('[data-a=imp]').onclick = () => this.lecImportRec(ex, redraw);
      }
      if (sec('vid')) {
        this.hubVideos(sec('vid'), ex, Lk, redraw);
        const vh = sec('vid').querySelector('.sec-head');
        if (vh) {
          const t = document.createElement('span');
          t.className = 'sec-tools';
          t.innerHTML =
            '<button class="mini-btn" data-a="vid" title="Vidéo de crise ou de surveillance ; son heure se règle ensuite">＋ Vidéo…</button>';
          vh.appendChild(t);
          t.querySelector('[data-a=vid]').onclick = () =>
            this.hubFile('video/*,.mp4,.webm,.mov,.avi,.mkv', true, async files => {
              const added = this.galleryAdd ? await this.galleryAdd(files, { explorationId: ex.id }) : [];
              redraw();
              if (added && added.length === 1 && this.videoSyncDialog) this.videoSyncDialog(added[0], { then: redraw });
            });
        }
      }
      this.lecDerived(sec('der'), ex, which, redraw);
    },
    lecImportRec(ex, redraw) {
      this.hubFile('.vhdr,.vmrk,.eeg,.edf,.bdf,.tsv,.json', true, async files => {
        this.hubCtx(ex);
        const r = await this.ieegImport(files);
        if (r && this.recAutoLink) {
          const L = this.edit({ kind: 'exploration', id: ex.id, text: 'crises rattachées au tracé importé' }, () =>
            this.recAutoLink(r, ex)
          );
          if (L && L.length)
            this.toast(`${pl(L.length, 'crise rattachée', 'crises rattachées')} au tracé d’après leur heure`, 4000);
        }
        redraw();
      });
    },
    /** dérivés : jeux de sources (vue 3D), calculs gardés par méthode, analyses des tracés de l'onglet */
    lecDerived(host, ex, which, redraw) {
      const d = this.dossier,
        want = which === 'crises' ? 'ictal' : 'spike',
        src = S.sourceSets(ex).filter(x => (which === 'crises' ? x.r.kind !== 'spike' : x.r.kind === 'spike')),
        Q = (ex.quant || []).filter(q => (which === 'crises' ? q.seizureId : !q.seizureId));
      const by = new Map();
      for (const q of Q) {
        const m = (SV.Prov && SV.Prov.methodOf ? SV.Prov.methodOf(q.method) : q.method) || q.method || 'autre',
          l = (SV.Prov && SV.Prov.METHODS[m] && SV.Prov.METHODS[m].label) || m;
        by.set(l, (by.get(l) || 0) + 1);
      }
      const an =
        this.recPostHtml && which !== 'crises'
          ? (ex.recordings || [])
              .map(r => [r, this.recPostHtml(r, ex, { kind: ex.kind === 'seeg' ? 'seeg' : 'scalp' }, 'inter')])
              .filter(x => x[1])
          : [];
      host.innerHTML = `<div class="sec-head"><span>Dérivés</span><span class="sec-tools"><span class="muted small">${which === 'crises' ? 'calculs des crises, sources' : 'quantification des pointes, dipôles, sources'}</span><button class="mini-btn" data-a="kept" title="Tous les calculs gardés du dossier (Journal)">Journal ›</button></span></div>
        <div class="ovh-der">
          <div class="row-line"><b>Jeux de sources</b> ${src.length ? src.map(x => `<span class="ovh-src${x.parent.rec === 'gone' ? ' gone' : ''}">${esc(x.r.title || (x.r.kind === 'spike' ? 'pointes' : 'crise'))}${x.parent.rec === 'gone' ? ' · tracé parent supprimé' : ''} <button class="mini-btn" data-v3d="${esc(x.r.id)}" title="Le résultat dans la vue 3D (cortex, dipôle, ellipse)">Voir en 3D</button></span>`).join(' ') : `<span class="muted small">aucun${want === 'spike' ? ' : sources des pointes depuis un tracé ouvert (onglet Sources de la visionneuse)' : ''}</span>`}</div>
          <div class="row-line"><b>Calculs gardés</b> ${by.size ? [...by].map(([l, n]) => `<span class="ovh-src">${esc(l)} × ${n}</span>`).join(' ') : '<span class="muted small">aucun</span>'}</div></div>
        ${an.length ? `<div class="lec-an">${an.map(([r, h]) => `<div class="p1-an-r" data-r="${esc(r.id)}" title="Ouvrir le tracé"><div class="small"><b>${esc(r.title || '')}</b></div>${h}</div>`).join('')}</div>` : ''}`;
      host.querySelector('[data-a=kept]').onclick = () => this.go({ stage: 'dossier', view: 'journal' });
      host.querySelectorAll('[data-v3d]').forEach(
        b =>
          (b.onclick = () => {
            const x = src.find(s => s.r.id === b.dataset.v3d);
            if (!x || !this.esiShow) return;
            this.go({ stage: 'ex:' + ex.id, view: 'analyses' });
            setTimeout(() => {
              Promise.resolve(this.esiShow(x.r)).catch(e => SV.U.warn('lectures.v3d', e));
            }, 300);
          })
      );
      host.querySelectorAll('.p1-an-r').forEach(b => {
        const r0 = (ex.recordings || []).find(x => x.id === b.dataset.r);
        if (r0 && this.recPostBind) this.recPostBind(b, r0, ex, { redraw });
      });
      host.querySelectorAll('.p1-an-r').forEach(
        b =>
          (b.onclick = e => {
            if (e.target.closest('button,select,input')) return;
            const r = (ex.recordings || []).find(x => x.id === b.dataset.r);
            if (r && this.hubOpenRec) this.hubOpenRec(ex, r);
          })
      );
    },
    /** captures liées à un élément lu : chips qui ouvrent la visionneuse, chacune avec son ★ (représentative : retenue pour
     *  la synthèse de l'exploration — retours du 16 décembre, posé ici sans détour) ; « ＋ » ajoute un fichier ou lie une
     *  capture */
    lecCapsHtml(list) {
      return list.length
        ? `<span class="lec-caps">${list.map(g => `<span class="lec-capw${g.keep ? ' on' : ''}"><button class="lec-cap" data-g="${esc(g.id)}" title="${esc(g.notes || g.title || '')}">▣ ${esc(g.title || 'capture')}</button>${g.explorationId ? `<button class="lec-capk${g.keep ? ' on' : ''}" data-g="${esc(g.id)}" aria-pressed="${g.keep ? 'true' : 'false'}" title="${g.keep ? 'Représentative : retenue pour la synthèse de l’exploration (clic : ne plus la retenir)' : 'Marquer représentative : retenue pour la synthèse de l’exploration'}">${g.keep ? '★' : '☆'}</button>` : ''}</span>`).join('')}</span>`
        : '';
    },
    lecBindCaps(row, redraw) {
      const d = this.dossier,
        list = () =>
          [...row.querySelectorAll('.lec-cap')].map(x => S.byId(d.gallery || [], x.dataset.g)).filter(Boolean);
      row.querySelectorAll('.lec-cap').forEach(
        b =>
          (b.onclick = () => {
            const g = S.byId(d.gallery || [], b.dataset.g);
            if (g && this.galleryEditor) this.galleryEditor(g, list(), redraw);
          })
      );
      row.querySelectorAll('.lec-capk').forEach(
        b =>
          (b.onclick = ev => {
            ev.stopPropagation();
            const g = S.byId(d.gallery || [], b.dataset.g);
            if (!g) return;
            this.galleryToggleKeep(g);
            b.classList.toggle('on', !!g.keep);
            b.parentNode.classList.toggle('on', !!g.keep);
            b.setAttribute('aria-pressed', String(!!g.keep));
            b.textContent = g.keep ? '★' : '☆';
          })
      );
    },
    /** ajouter une capture à un élément lu : fichier(s), ou une capture de l'exploration encore libre */
    lecCapMenu(ev, ex, link, label, redraw) {
      const d = this.dossier,
        r = ev.currentTarget.getBoundingClientRect(),
        free = (d.gallery || []).filter(
          g => g.explorationId === ex.id && !isVideo(g) && !g.periodId && !g.seizureId && g.kind !== 'stim'
        );
      const take = g => () => {
        this.edit({ kind: 'gallery', id: g.id, text: 'capture liée à ' + label }, () => Object.assign(g, link));
        redraw();
      };
      this.popupMenu(
        [
          { head: 'Capture de ' + label },
          {
            label: 'Fichier image…',
            run: () =>
              this.hubFile('image/*', true, async files => {
                const added = this.galleryAdd ? await this.galleryAdd(files, { explorationId: ex.id }) : [];
                if (added && added.length)
                  this.edit({ kind: 'exploration', id: ex.id, text: 'captures liées à ' + label }, () => {
                    for (const g of added) Object.assign(g, link);
                  });
                redraw();
              }),
          },
          ...(free.length ? [{ sep: true }, { head: 'Captures de l’exploration' }] : []),
          ...free.slice(0, 20).map(g => ({ label: g.title || 'capture du ' + (g.date || ''), run: take(g) })),
        ],
        Math.min(r.left, window.innerWidth - 360),
        r.bottom + 4
      );
    },

    // ================================================================ onglet Intercritique
    renderInterTab(box, st) {
      const d = this.dossier,
        ex = st.obj,
        seeg = ex.kind === 'seeg';
      if (seeg) this.renderInterictalView(box, st);
      else
        box.innerHTML = `<div class="scr-inner wide"><div class="view-head"><h3>Intercritique · ${esc(ex.label)}</h3><span class="muted">les lectures de l’intercritique au fil du séjour ; la synthèse et le compte rendu sont dans l’onglet Synthèse</span></div></div>`;
      const host = box.querySelector('.scr-inner') || box,
        head = host.querySelector('.view-head'),
        wrap = document.createElement('div');
      wrap.className = 'lec lec-inter';
      wrap.innerHTML = `<div class="card lec-card" id="lecPer"></div><div id="lecMat"></div>${seeg ? '' : '<div class="card"><div class="card-h">Captures intercritiques <span class="muted">Ctrl+V pour coller ; une capture se lie à sa période par « ＋ capture » ; ★ : représentative, retenue pour la synthèse</span></div><div id="lecGal"></div></div>'}`;
      if (head && head.nextSibling) host.insertBefore(wrap, head.nextSibling);
      else host.appendChild(wrap);
      const redraw = () => this.go({ stage: st.key, view: 'inter' });
      this.lecPeriods(wrap.querySelector('#lecPer'), ex, redraw);
      this.lecMaterial(wrap.querySelector('#lecMat'), ex, 'inter', redraw);
      const gal = wrap.querySelector('#lecGal');
      if (gal && this.renderGallery)
        this.renderGallery(gal, {
          explorationId: ex.id,
          filter: g => !g.seizureId && !['ictal', 'postictal', 'stim'].includes(g.kind) && !isVideo(g),
          kind: 'interictal',
        });
      if (d && seeg) {
        // le compte rendu SEEG de l'intercritique (tracé de fond, grapho-éléments, pointage, électrodes) suit les périodes
        const sub = document.createElement('div');
        sub.className = 'sub-h lec-sub';
        sub.innerHTML = 'Compte rendu de l’intercritique <small class="muted">repris dans le rapport SEEG</small>';
        wrap.after(sub);
      }
    },
    /** liste des périodes : une ligne chacune, ce qui s'y lit dessous */
    lecPeriods(c, ex, redraw) {
      const d = this.dossier,
        seeg = ex.kind === 'seeg',
        P = (ex.periods || [])
          .slice()
          .sort((a, b) =>
            String(S.periodSpan(ex, a).start || '9999').localeCompare(String(S.periodSpan(ex, b).start || '9999'))
          ),
        rows = seeg ? S.interPeriods(d, ex) : [],
        nRep = P.filter(p => p.rep).length,
        counts = {};
      for (const p of P) for (const k of Object.keys(p.foci || {})) counts[k] = (counts[k] || 0) + 1;
      const recT = id => ((ex.recordings || []).find(r => r.id === id) || {}).title || 'tracé';
      const row = p => {
        const r = p.recId ? (ex.recordings || []).find(x => x.id === p.recId) : null,
          cover = !p.recId ? S.periodCoverRecs(ex, p) : [],
          meta = [
            S.PERIOD_VIG[p.vig] || 'vigilance non précisée',
            S.PERIOD_TREAT[p.treat] || '',
            p.label || '',
            (() => {
              const R = S.periodRelation ? S.periodRelation(d, ex, p) : null;
              return R && R.sz
                ? R.rel === 'in'
                  ? 'autour de ' + R.sz.label
                  : (R.rel === 'before' ? 'avant ' : 'après ') + R.sz.label
                : '';
            })(),
          ].filter(Boolean),
          caps = S.lectureCaptures(d, { periodId: p.id }),
          recTxt = p.recId
            ? r
              ? `<button class="lec-rec" data-a="open" title="Ouvrir le tracé sur cette plage">〰 ${esc(r.title || 'tracé')} · ${esc(S.periodRangeText(p) || 'tracé entier')}</button>`
              : '<span class="tm-gone">tracé supprimé</span>'
            : cover.length
              ? `<button class="mini-btn lec-link" data-a="link" title="Un tracé importé couvre ces heures : la période devient une plage de ce tracé (dates et lecture gardées)">⇢ lier au tracé « ${esc(cover[0].title || '')} »</button>`
              : '<span class="muted small">sans tracé</span>';
        const shown = seeg ? [] : (ex.foci || []).filter(f => S._k.mapHas(p.foci[f.id]));
        const maps = seeg
          ? ''
          : `<div class="lec-maps">${shown
              .map(f =>
                this.lecHead(f.id, f.label, p.foci[f.id], f.kind === 'slow' ? 'slowW' : 'spikesW', {
                  edit: true,
                  color: f.color,
                })
              )
              .join(
                ''
              )}<button class="lec-addmap" data-a="addmap" title="Dessiner un foyer dans cette période (clic : + → ++ → +++ → rien ; clic droit : effacer)">＋ carte 10-20</button></div>`;
        const ip = seeg ? rows.find(x => x.key === 'per:' + p.id) : null;
        return `<div class="lec-row${p.rep ? ' rep' : ''}" data-p="${esc(p.id)}">
          <div class="lec-head"><button class="lec-star${p.rep ? ' on' : ''}" data-a="rep" title="${p.rep ? 'Période représentative : la synthèse se fait sur elle (clic : ne plus l’être)' : 'Marquer représentative : la synthèse se fera sur les périodes représentatives'}">${p.rep ? '★' : '☆'}</button>
            <b class="lec-when">${esc(S.periodWhenText(ex, p))}</b><span class="lec-meta muted">${esc(meta.join(' · '))}</span>${recTxt}<span class="spacer"></span>
            <button class="mini-btn" data-a="cap" title="Lier une capture à cette période">＋ capture</button>${seeg ? '<button class="mini-btn" data-a="group" title="Nouveau groupe de plots pointés pour cette période">＋ groupe pointé</button>' : ''}<button class="mini-btn" data-a="edit" title="Dates, vigilance, traitement, tracé et plage">Modifier…</button><button class="mini-btn danger" data-a="del" title="Corbeille du dossier : restaurable">✕</button></div>
          <div class="lec-body">${maps}<div class="lec-side"><textarea class="lec-text" rows="2" placeholder="Lecture visuelle de la période (faite ici ou sur un autre poste) : pointes, éléments lents, topographie, abondance…">${esc(p.text || '')}</textarea>${this.lecCapsHtml(caps)}${ip && this.ipBody ? this.ipBody(ip, ex, true) : ''}${
            !seeg && (ex.quant || []).some(q => q.periodId === p.id)
              ? `<div class="ip-sets">${(ex.quant || [])
                  .filter(q => q.periodId === p.id)
                  .map(q => `<span class="ip-set">∑ ${esc(S.quantShort(d, q, { where: false }))}</span>`)
                  .join('')}</div>`
              : ''
          }</div></div></div>`;
      };
      c.innerHTML = `<div class="card-h lec-h"><b>Périodes intercritiques</b> <span class="muted">${P.length ? `${pl(P.length, 'période')} · ${nRep ? pl(nRep, 'représentative') + ' (la synthèse se fait sur elles)' : 'aucune marquée ★ : la synthèse se fait sur toutes'}` : 'aucune pour l’instant'}</span><span class="spacer"></span><button class="mini-btn primary" data-a="new" title="Une période lue : ses dates (une nuit, une matinée…), sa vigilance, avec ou sans tracé">＋ Période…</button>${(ex.recordings || []).length ? '<button class="mini-btn" data-a="range" title="Une plage d’un tracé importé (3 h avant la crise, au sommeil…) : ses analyses sont à elle">＋ Plage d’un tracé…</button>' : ''}</div>
        ${seeg ? '' : this.lecGroupsHtml(ex, 'focus', counts)}
        ${P.map(row).join('') || '<div class="hint small">Une période se décrit par ses dates (une nuit d’un jour au lendemain, une matinée…) et sa vigilance, avec ou sans tracé importé. Sa lecture se fait en texte libre et, en scalp, sur une carte 10-20 par foyer.</div>'}`;
      const A0 = a => c.querySelector(`.lec-h [data-a=${a}]`);
      A0('new').onclick = () => this.periodDialog(ex, null, { after: redraw });
      if (A0('range'))
        A0('range').onclick = () => {
          const r0 = (ex.recordings || [])[0];
          this.periodDialog(ex, null, {
            after: redraw,
            recId: r0 ? r0.id : null,
            t0: 0,
            t1: r0 && r0.duration ? Math.min(r0.duration, 1200) : null,
          });
        };
      this.lecBindGroups(c, ex, 'focus', redraw);
      c.querySelectorAll('.lec-row').forEach(el => {
        const p = S.periodOf(ex, el.dataset.p),
          say = t => ({ kind: 'exploration', id: ex.id, text: t }),
          on = (a, fn) => el.querySelectorAll(`[data-a=${a}]`).forEach(b => (b.onclick = fn));
        on('rep', () => {
          this.edit(say(p.rep ? 'période plus représentative' : 'période représentative'), () => {
            p.rep = !p.rep;
          });
          redraw();
        });
        on('open', () => {
          const r = (ex.recordings || []).find(x => x.id === p.recId);
          if (!r) return;
          if (r.periodId !== p.id || r.seizureId) this.recActivate(r, { period: p.id });
          if (this.ieegOpen) this.ieegOpen(r);
        });
        on('link', () => {
          const C = S.periodCoverRecs(ex, p),
            r = C[0];
          if (!r) return;
          this.edit(say('période intercritique liée au tracé « ' + (r.title || '') + ' »'), () =>
            S.periodLinkRec(ex, p, r)
          );
          this.toast('Période liée au tracé « ' + (r.title || '') + ' » : une seule ligne, ses heures gardées', 4000);
          redraw();
        });
        on('cap', ev =>
          this.lecCapMenu(
            ev,
            ex,
            { periodId: p.id, kind: 'interictal', vigilance: p.vig === 'S' ? 'S' : p.vig === 'V' ? 'V' : '' },
            'la période du ' + S.periodWhenText(ex, p),
            redraw
          )
        );
        on('group', () => {
          this.edit(say('groupe de plots pointés ajouté à une période intercritique'), () =>
            S.addInterGroup(ex, {
              periodId: p.id,
              vig: p.vig || 'VS',
              when: String(p.start || p.day || '').slice(0, 10),
              recId: p.recId,
            })
          );
          redraw();
        });
        on('edit', () => this.periodDialog(ex, p, { after: redraw }));
        on('del', async () => {
          if (
            !(await SV.Dialog.ask(
              'Retirer cette période intercritique ? Elle va à la corbeille du dossier ; ses groupes pointés, ses captures et ses analyses restent.'
            ))
          )
            return;
          this.edit(say('période intercritique retirée'), () => S.removePeriod(d, ex, p));
          redraw();
        });
        on('addmap', ev => {
          const r = ev.currentTarget.getBoundingClientRect(),
            free = (ex.foci || []).filter(f => !S._k.mapHas(p.foci[f.id]));
          const open = f => {
            const b = el.querySelector('.lec-addmap');
            b.insertAdjacentHTML(
              'beforebegin',
              this.lecHead(f.id, f.label, {}, f.kind === 'slow' ? 'slowW' : 'spikesW', {
                edit: true,
                color: f.color,
                empty: true,
              })
            );
            bindHeads();
          };
          this.popupMenu(
            [{ head: 'Carte 10-20 d’un foyer' }]
              .concat(free.map(f => ({ label: f.label + ' · ' + (S.FOCUS_KIND[f.kind] || ''), run: () => open(f) })))
              .concat([
                { sep: true },
                {
                  label: 'Nouveau foyer…',
                  run: () =>
                    this.lecGroupDialog(ex, 'focus', null, f => {
                      if (f) open(f);
                    }),
                },
              ]),
            Math.min(r.left, window.innerWidth - 340),
            r.bottom + 4
          );
        });
        this.lecBindText(el.querySelector('.lec-text'), p, 'text', say('lecture d’une période intercritique'));
        this.lecBindCaps(el, redraw);
        const bindHeads = () =>
          this.lecBindHeads(el, (fid, e, clear) => {
            const f = S.focusOf(ex, fid);
            if (!f) return;
            this.edit(say('carte 10-20 « ' + f.label + ' » d’une période'), () => {
              if (clear) {
                if (p.foci[fid]) delete p.foci[fid][e];
                if (p.foci[fid] && !Object.keys(p.foci[fid]).length) delete p.foci[fid];
              } else S.periodFocusCycle(p, fid, e);
            });
            const fig = el.querySelector(`.lec-map[data-m="${fid}"]`);
            if (fig)
              fig.outerHTML = this.lecHead(fid, f.label, p.foci[fid] || {}, f.kind === 'slow' ? 'slowW' : 'spikesW', {
                edit: true,
                color: f.color,
                empty: !p.foci[fid],
              });
            bindHeads();
          });
        bindHeads();
        if (seeg && this.ipBodyBind) this.ipBodyBind(el, ex, redraw);
      });
    },

    // ================================================================ onglet Crises
    renderCrisesTab(box, st) {
      const d = this.dossier,
        ex = st.obj,
        seeg = ex.kind === 'seeg',
        all = S.seizuresOfExploration(d, ex.id),
        hab = all.filter(z => z.habitual === 'yes').length,
        nRep = all.filter(z => z.rep).length;
      const redraw = () => this.renderCrisesTab(box, st);
      box.innerHTML = `<div class="scr-inner wide lec lec-sz"><div class="view-head"><h3>Crises · ${esc(ex.label)}</h3><span class="muted">${all.length ? pl(all.length, 'crise') + (hab ? ', dont ' + pl(hab, 'habituelle') : '') + ' · ' + (nRep ? pl(nRep, 'représentative') + ' (la synthèse se fait sur elles)' : 'aucune marquée ★ : la synthèse se fait sur toutes') : 'aucune crise pour l’instant'}</span><span class="spacer"></span><button class="mini-btn primary" data-a="new" title="Nouvelle crise de cette exploration">＋ Crise</button><button class="mini-btn" data-a="more" title="Crise rapportée du dossier, renuméroter">⋯</button></div>
        <div class="card lec-card" id="lecSz"></div><div id="lecAnn"></div><div id="lecMat"></div><div class="card"><div class="card-h">Captures critiques <span class="muted">Ctrl+V pour coller ; une capture se lie à sa crise par « ＋ capture » ; ★ : représentative, retenue pour la synthèse</span></div><div id="lecGalSz"></div></div></div>`;
      const c = box.querySelector('#lecSz'),
        H = a => box.querySelector(`.view-head [data-a=${a}]`),
        Z = S.explorationLinks(d, ex).seizures,
        rep = S.reportedSeizures(d),
        counts = {};
      for (const z of all) if (z.typeId) counts[z.typeId] = (counts[z.typeId] || 0) + 1;
      H('new').onclick = () => this.newSeizureIn(ex);
      H('more').onclick = e => {
        const r = e.currentTarget.getBoundingClientRect();
        this.popupMenu(
          [
            {
              label: `Rattacher une crise rapportée du dossier…${rep.length ? ' (' + rep.length + ')' : ''}`,
              disabled: !rep.length,
              run: () => this.attachReportedSeizure(ex, redraw),
            },
            {
              label: 'Renuméroter « Crise n » dans l’ordre des dates',
              run: () => {
                const n = this.edit({ kind: 'exploration', id: ex.id, text: 'crises renumérotées par date' }, () =>
                  S.renumberSeizures(d, ex.id)
                );
                this.toast(`${pl(n || 0, 'crise renumérotée', 'crises renumérotées')} dans l’ordre des dates`, 3000);
                this.renderSubbar();
                redraw();
              },
            },
          ],
          Math.min(r.left, window.innerWidth - 380),
          r.bottom + 4
        );
      };
      const types = ex.szTypes || [];
      const card = z => {
        const sz = z.sz,
          ty = S.szTypeOf(ex, sz.typeId),
          signs = sz.events
            .slice()
            .sort((a, b) => a.t - b.t)
            .slice(0, 5)
            .map(e => ((this.db && this.db.signById.get(e.sign_id)) || {}).label_fr || e.sign_id)
            .join(' → '),
          recT = id => ((ex.recordings || []).find(r => r.id === id) || {}).title || 'tracé',
          caps = S.lectureCaptures(d, { seizureId: sz.id }).filter(g => !isVideo(g)),
          Q = (ex.quant || []).filter(q => q.seizureId === sz.id),
          on = seeg
            ? Object.entries((sz.seeg && sz.seeg.onset) || {})
                .filter(([, r]) => r === 'onset')
                .map(([k]) => k)
            : [];
        const maps = seeg
          ? ''
          : `<div class="lec-maps">${SZ_MAPS.map(([k, l, cat]) =>
              this.lecHead(k, l, k === 'onset' ? S.scalpOnsetMap(sz) : (sz.scalp && sz.scalp[k]) || {}, cat, {
                edit: true,
                size: 96,
                color: k === 'onset' ? null : ty ? ty.color : null,
              })
            ).join('')}</div>`;
        return `<div class="lec-row${sz.rep ? ' rep' : ''}${sz.habitual === 'no' ? ' unusual' : ''}" data-sz="${esc(sz.id)}">
          <div class="lec-head"><button class="lec-star${sz.rep ? ' on' : ''}" data-a="rep" title="${sz.rep ? 'Crise représentative : la synthèse de son type se fait sur elle (clic : ne plus l’être)' : 'Marquer représentative : la synthèse se fera sur les crises représentatives'}">${sz.rep ? '★' : '☆'}</button>
            <b class="lec-when">${esc(sz.label)}</b><input class="lec-dt" title="Date et heure du début">${vigSelect('lec-vig', vigKey(sz))}${typeSelect('lec-type', types, sz.typeId || '')}<select class="lec-hab" title="Crise habituelle ?">${Object.entries(
              V.habitual
            )
              .map(
                ([k, l]) =>
                  `<option value="${k}"${(sz.habitual || '?') === k ? ' selected' : ''}>${esc(k === '?' ? 'habituelle ?' : l)}</option>`
              )
              .join(
                ''
              )}</select>${z.recId ? `<button class="lec-rec" data-a="trace" title="Ouvrir le tracé au début de la crise">〰 ${esc(recT(z.recId))}</button>` : z.covering ? `<button class="mini-btn lec-link" data-a="attach" data-r="${esc(z.covering)}" title="« ${esc(recT(z.covering))} » couvre l’heure de la crise">⇢ lier au tracé « ${esc(recT(z.covering))} »</button>` : '<span class="muted small">sans tracé</span>'}<span class="spacer"></span>${this.szStatusHtml ? this.szStatusHtml(sz, ex) : ''}
            <button class="mini-btn primary" data-a="open" title="La fenêtre de la crise : sémiologie, vue 3D des réseaux, chrono, tracé, quantifications">Sémiologie…</button><button class="mini-btn" data-a="cap" title="Lier une capture à cette crise">＋ capture</button><button class="mini-btn" data-a="zm">⋯</button></div>
          <div class="lec-body">${maps}<div class="lec-side lec-2t"><label class="lec-l"><span>Sémiologie <small class="muted">${signs ? esc(signs) + (sz.events.length > 5 ? ' …' : '') : 'aucun signe pointé'}</small></span><textarea class="lec-text" data-k="readSemio" rows="2" placeholder="Interprétation de la sémiologie en texte libre (sans pointer les signes, ou en plus)">${esc(sz.readSemio || '')}</textarea></label>
            <label class="lec-l"><span>EEG critique <small class="muted">${seeg ? (on.length ? 'début : ' + esc(S.contactRanges ? S.contactRanges(on) : on.join(', ')) : 'début non pointé') : esc(S.scalpOnsetText(sz) || '')}</small></span><textarea class="lec-text" data-k="readEeg" rows="2" placeholder="Analyse visuelle de la décharge (début, propagation, fin) ; une crise peut être électrique seule">${esc(sz.readEeg || '')}</textarea></label>
            ${this.lecCapsHtml(caps)}${Q.length ? `<div class="ip-sets">${Q.map(q => `<span class="ip-set" title="${esc(q.name || '')}">∑ ${esc(S.quantShort(d, q, { where: false }))}</span>`).join('')}</div>` : ''}${z.videos.length ? `<div class="lec-vids">${z.videos.map(id => this.hubChip('vid', id, '▶ ' + ((S.byId(d.gallery || [], id) || {}).title || 'vidéo'))).join('')}</div>` : ''}</div></div></div>`;
      };
      c.innerHTML = `<div class="card-h lec-h"><b>Crises</b> <span class="muted">dans l’ordre des dates ; « Sémiologie… » ouvre la fenêtre de la crise</span></div>
        ${this.lecGroupsHtml(ex, 'type', counts)}
        ${this.lecQuickHtml(ex, Z)}
        ${Z.map(card).join('') || '<div class="hint small">Aucune crise. « ＋ Crise » ou la saisie rapide en ajoute ; une crise rapportée du dossier (vidéo familiale…) se rattache par « ⋯ ».</div>'}`;
      this.lecBindGroups(c, ex, 'type', redraw);
      this.lecQuickBind(c, ex, Z, redraw);
      c.querySelectorAll('.lec-row[data-sz]').forEach(el => {
        const sz = S.byId(d.seizures, el.dataset.sz),
          z = Z.find(x => x.sz === sz),
          say = t => ({ kind: 'seizure', id: sz.id, text: sz.label + ' : ' + t }),
          on = (a, fn) => el.querySelectorAll(`[data-a=${a}]`).forEach(b => (b.onclick = fn));
        on('rep', () => {
          this.edit(say(sz.rep ? 'plus représentative' : 'représentative'), () => {
            sz.rep = !sz.rep;
          });
          redraw();
        });
        on('open', () => this.openSeizure(sz.id));
        on('trace', async () => {
          const r = (ex.recordings || []).find(x => x.id === z.recId);
          if (!r) return;
          if (r.seizureId !== sz.id && this.ieegSetSeizure) this.ieegSetSeizure(r, sz.id);
          await this.recOpenAt(r, r.marks && r.marks.onset);
        });
        on('attach', ev => {
          const r = (ex.recordings || []).find(x => x.id === ev.currentTarget.dataset.r);
          if (r) {
            this.hubLink(ex, sz, r);
            redraw();
          }
        });
        on('cap', ev => this.lecCapMenu(ev, ex, { seizureId: sz.id, kind: 'ictal' }, sz.label, redraw));
        on('zm', e => this.lecSzMenu(e, ex, sz, z, redraw));
        el.querySelectorAll('.lec-text[data-k]').forEach(t =>
          this.lecBindText(t, sz, t.dataset.k, say(t.dataset.k === 'readSemio' ? 'sémiologie lue' : 'EEG critique lu'))
        );
        this.lecBindCaps(el, redraw);
        if (this.hubBindChips) this.hubBindChips(el, ex, redraw);
        // date et heure : champ de date unique (« ~ » = estimée)
        const di = el.querySelector('.lec-dt');
        if (di && SV.DateField) {
          const df = SV.DateField.upgrade(di, null, null, {
            time: true,
            near: () => ex.start || '',
            onchange: w => {
              const rn = this.edit(say('date'), () => {
                S.setWhen(sz, 'datetime', w);
                return S.renumberSeizures && S.renumberSeizures(d, ex.id);
              });
              if (rn) this.toast('Titres « Crise n » renumérotés dans l’ordre des dates', 3000);
              this.renderSubbar();
              redraw();
            },
          });
          df.set(S.whenOf(sz, 'datetime'));
        }
        el.querySelector('.lec-vig').onchange = e =>
          this.edit(say('vigilance'), () => {
            vigSet(sz, e.target.value);
          });
        el.querySelector('.lec-hab').onchange = e =>
          this.edit(say('habituelle'), () => {
            sz.habitual = e.target.value;
          });
        el.querySelector('.lec-type').onchange = e => {
          const v = e.target.value;
          if (v === '+') {
            e.target.value = sz.typeId || '';
            this.lecGroupDialog(ex, 'type', null, t => {
              if (!t) return;
              this.edit(say('type ' + t.label), () => {
                sz.typeId = t.id;
              });
              redraw();
            });
            return;
          }
          // retours du 16 décembre : une crise d'un type déjà défini reprend les cartes et renvoie à la première du type
          const F = this.edit(say('type'), () => {
            sz.typeId = v || null;
            return S.seizureFillFromType(d, ex, sz);
          });
          if (F && F.n) this.toast(`Cartes et textes vides repris de ${F.ref.label} (première crise de ce type)`, 3500);
          redraw();
        };
        const bindHeads = () =>
          this.lecBindHeads(el, (k, e, clear) => {
            this.edit(
              say(k === 'onset' ? 'début sur le 10-20' : k === 'body' ? 'corps de crise' : 'lent post-critique'),
              () => {
                if (k === 'onset') {
                  if (clear) delete sz.scalp.onset[e];
                  else S.scalpOnsetCycle(sz, e);
                } else if (clear) delete sz.scalp[k][e];
                else S.seizureMapCycle(sz, k, e);
              }
            );
            const fig = el.querySelector(`.lec-map[data-m="${k}"]`),
              ty = S.szTypeOf(ex, sz.typeId),
              def = SZ_MAPS.find(x => x[0] === k);
            if (fig)
              fig.outerHTML = this.lecHead(k, def[1], k === 'onset' ? S.scalpOnsetMap(sz) : sz.scalp[k], def[2], {
                edit: true,
                size: 96,
                color: k === 'onset' ? null : ty ? ty.color : null,
              });
            const cap = el.querySelectorAll('.lec-l small')[1];
            if (cap && k === 'onset') cap.textContent = S.scalpOnsetText(sz) || '';
            bindHeads();
          });
        bindHeads();
      });
      if (this.renderAnnotatedCard) this.renderAnnotatedCard(box.querySelector('#lecAnn'), ex, redraw);
      this.lecMaterial(box.querySelector('#lecMat'), ex, 'crises', redraw);
      const galSz = box.querySelector('#lecGalSz');
      if (galSz && this.renderGallery)
        this.renderGallery(galSz, {
          explorationId: ex.id,
          filter: g => !isVideo(g) && (!!g.seizureId || ['ictal', 'postictal'].includes(g.kind)),
          kind: 'ictal',
        });
    },
    /** « ⋯ » d'une crise : tracés à rattacher ou détacher, reprendre une sémiologie, supprimer */
    lecSzMenu(e, ex, sz, z, redraw) {
      const d = this.dossier,
        r = e.currentTarget.getBoundingClientRect(),
        recs = ex.recordings || [],
        cur = z && z.recId && recs.find(x => x.id === z.recId);
      this.popupMenu(
        [
          { head: sz.label },
          ...recs
            .filter(x => x !== cur)
            .map(x => ({
              label: `Rattacher le tracé « ${x.title || 'tracé'} »`,
              run: () => {
                this.hubLink(ex, sz, x);
                redraw();
              },
            })),
          cur
            ? {
                label: `Détacher le tracé « ${cur.title || ''} »`,
                run: () => {
                  this.hubUnlink(ex, sz, cur);
                  redraw();
                },
              }
            : null,
          {
            label: 'Reprendre la sémiologie de…',
            run: () => setTimeout(() => this.szCopyMenu && this.szCopyMenu(sz, r, redraw), 0),
          },
          {
            label:
              sz.clinical === 'subclinical' ? 'Dire crise clinique' : 'Dire décharge infraclinique (électrique seule)',
            run: () => {
              this.edit({ kind: 'seizure', id: sz.id, text: sz.label }, () => {
                sz.clinical = sz.clinical === 'subclinical' ? 'clinical' : 'subclinical';
              });
              redraw();
            },
          },
          { sep: true },
          {
            label: 'Supprimer la crise…',
            danger: true,
            run: async () => {
              if (
                !(await SV.Dialog.ask(
                  `Supprimer « ${sz.label} » (signes : ${sz.events.length}) ? Elle va à la corbeille du dossier.`
                ))
              )
                return;
              const curSz = this.ctx && this.ctx.seizureId === sz.id;
              this.edit({ kind: 'seizure', id: sz.id, text: `${sz.label} supprimée` }, () =>
                S.remove(d, 'seizure', sz.id)
              );
              if (curSz) this.openContext({ explorationId: ex.id }, true);
              redraw();
            },
          },
        ].filter(Boolean),
        Math.min(r.left, window.innerWidth - 400),
        r.bottom + 4
      );
    },
    /** saisie rapide (audit P34, élargie) : heure, vigilance et stade, type, « comme » une crise décrite ; Entrée ajoute et
     *  garde la main dans le champ de l'heure — pour entrer vite ce qu'on lit d'un tracé, ici ou sur un autre poste */
    lecQuickHtml(ex, Z) {
      if (!ex.id || ex.id === S.REPORTED) return '';
      const q = this.ui.szQuick || {};
      return `<div class="sz-quick lec-quick"><b>Saisie rapide</b><input class="szq-t" placeholder="14:32 · J3 14:32 · 12/04 14:32" title="Heure seule : jour de la crise précédente (le lendemain si l’heure est plus tôt) ; « J3 » : 3e jour du séjour ; « 12/04 » : jour et mois. Entrée ajoute la crise.">${vigSelect('szq-vig', q.vig || '')}${typeSelect('szq-type', ex.szTypes || [], q.type || '')}<select class="szq-like" title="Reprendre la sémiologie, le type et « habituelle » d’une crise déjà décrite"><option value="">sémiologie à décrire</option>${Z.filter(
        z => z.sz.events.length
      )
        .map(
          z =>
            `<option value="${esc(z.sz.id)}"${q.like === z.sz.id ? ' selected' : ''}>comme ${esc(z.sz.label)}</option>`
        )
        .join('')}</select><select class="szq-cl">${Object.entries(V.szClinical)
        .map(([k, l]) => `<option value="${k}"${(q.cl || 'clinical') === k ? ' selected' : ''}>${esc(l)}</option>`)
        .join(
          ''
        )}</select><button class="mini-btn primary szq-go">＋ Ajouter</button><span class="muted small szq-msg"></span></div>`;
    },
    lecQuickBind(host, ex, Z, redraw) {
      const box = host.querySelector('.lec-quick');
      if (!box) return;
      const d = this.dossier,
        inp = box.querySelector('.szq-t'),
        msg = box.querySelector('.szq-msg'),
        ty = box.querySelector('.szq-type');
      ty.onchange = () => {
        if (ty.value !== '+') return;
        ty.value = '';
        this.lecGroupDialog(ex, 'type', null, t => {
          if (!t) return;
          this.ui.szQuick = Object.assign({}, this.ui.szQuick, { type: t.id });
          redraw();
        });
      };
      const go = () => {
        const last = Z.map(z => String(z.sz.datetime || ''))
            .filter(Boolean)
            .sort()
            .pop(),
          at = S.quickWhen(inp.value, { start: ex.start, last });
        if (!at) {
          msg.textContent = 'heure non comprise : 14:32, J3 14:32 ou 12/04 14:32';
          inp.classList.add('bad');
          return;
        }
        const like = box.querySelector('.szq-like').value,
          cl = box.querySelector('.szq-cl').value,
          vig = box.querySelector('.szq-vig').value,
          type = ty.value;
        this.ui.szQuick = { like, cl, vig, type };
        const sz = this.edit({ kind: 'exploration', id: ex.id, text: 'crise ajoutée (saisie rapide)' }, () => {
          const z = S.addSeizureLike(d, ex.id, { datetime: at, like, clinical: cl });
          if (z) {
            if (vig) vigSet(z, vig);
            if (type) {
              z.typeId = type;
              S.seizureFillFromType(d, ex, z);
            }
          }
          return z;
        });
        this.renderSubbar();
        redraw();
        const n = document.querySelector('.lec-quick .szq-t'),
          m = document.querySelector('.lec-quick .szq-msg');
        if (m && sz) m.textContent = `${sz.label} ajoutée : ${dm(at)}${like ? ' · sémiologie reprise' : ''}`;
        if (n) n.focus();
      };
      inp.onkeydown = e => {
        inp.classList.remove('bad');
        if (e.key === 'Enter') go();
      };
      box.querySelector('.szq-go').onclick = go;
    },
  };
  Object.assign(A, M);
})((window.SV = window.SV || {}));
