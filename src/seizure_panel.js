/* EpiScope — seizure_panel.js (ligne v4, dessins de l'auteur du 10 décembre) : panneau de droite d'une crise.
 *   Onglets : Analyse visuelle · Quantifications · Réseau à t · Origine · Cibles (« Modèle » est dans le menu « ⋯ »).
 *   - Analyse visuelle (EEG de scalp, onglet `szvis`) : début de la crise sur les électrodes du 10-20 (début → précoce →
 *     tardive → rien) et la description de l'EEG critique de cette crise (`sz.eegOnsetText`). En SEEG, c'est l'onglet
 *     `seegsz` (plots de début et de propagation, aspect), renommé.
 *   - Quantifications (onglet `szquant`) : le tracé de la crise — rattaché, à rattacher, à choisir ou à importer — puis les
 *     méthodes utiles en période critique (SV.Prov.crisisMethods) et leurs jeux gardés.
 *   - Le tracé s'ouvre à côté des vues, avec ses réglages (amplitude, montage, filtres, durée de la page) : la visionneuse
 *     elle-même, posée dans le cadre des vues (`ieegDockIn`) ; son panneau de méthode passe dans l'onglet Quantifications.
 *     « ⤢ » la met en grand, « ⇲ » la remet à côté ; la fermer (✕), changer de crise ou de poste la referme. Le tracé suit
 *     le curseur de la frise de la crise.
 *   Regarder n'écrit rien : seuls rattacher, choisir, importer un tracé et pointer le 10-20 modifient le dossier. */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  if (!A || !S) return;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const f1 = v => (Math.round(v * 10) / 10).toLocaleString(SV.LOC || 'fr-FR', { minimumFractionDigits: 1 });
  const LS = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {
        /* stockage indisponible */
      }
    },
  };
  const CRISIS = ['semio', 'semioSeeg'];
  const ROLE_TXT = 'clic : début → précoce → tardive → rien ; clic droit : retirer';

  const M = {
    /** nature du tracé (ou de l'exploration, sans tracé) : 'scalp' | 'ieeg' */
    szNature(ex, rec) {
      if (rec && S.recNature) {
        const n = (S.recNature(rec, ex) || {}).nature;
        if (n) return n;
      }
      return ex && ex.kind === 'seeg' ? 'ieeg' : 'scalp';
    },

    // ---------------------------------------------------------------- Analyse visuelle (EEG de scalp)
    renderSzVisual() {
      const box = $('tab-szvis');
      if (!box) return;
      const sz = this.currentSeizure && this.currentSeizure(),
        E = SV.EegCR;
      if (!sz || !E) {
        box.innerHTML = '<div class="hint">Ouvrez une crise.</div>';
        return;
      }
      box.innerHTML = `<div class="szv"><div class="sec-head"><span>Début de la crise sur le 10-20</span></div>
          <div class="hint small">${ROLE_TXT}</div><div class="szv-head"></div><div class="szv-cap small"></div>
          <label class="szv-l">EEG critique de la crise <textarea class="szv-txt" rows="4" placeholder="aspect du début, propagation, fin…">${esc(sz.eegOnsetText || '')}</textarea></label>
          <div class="hint small">La carte « Début des crises » de l’exploration se reprend des crises pointées (onglet Crises).</div></div>`;
      const say = t => ({ kind: 'seizure', id: sz.id, text: `${sz.label} : ${t}` });
      const draw = () => {
        const w = box.clientWidth || 300;
        box.querySelector('.szv-head').innerHTML = E.headSVG(S.scalpOnsetMap(sz), 'ictal', {
          edit: true,
          size: Math.max(180, Math.min(300, w - 40)),
        });
        box.querySelector('.szv-cap').textContent = S.scalpOnsetText(sz) || 'Aucune électrode pointée.';
        box.querySelectorAll('.szv-head .eh-el').forEach(g => {
          g.onclick = () => {
            this.edit(say('début sur le 10-20'), () => S.scalpOnsetCycle(sz, g.dataset.el));
            draw();
            if (this.viewStatus) this.viewStatus();
          };
          g.oncontextmenu = ev => {
            ev.preventDefault();
            if (!(sz.scalp && sz.scalp.onset && sz.scalp.onset[g.dataset.el])) return;
            this.edit(say('début sur le 10-20'), () => {
              delete sz.scalp.onset[g.dataset.el];
            });
            draw();
          };
        });
      };
      draw();
      box.querySelector('.szv-txt').onchange = e => {
        const v = e.target.value.trim();
        if (v === (sz.eegOnsetText || '')) return;
        this.edit(say('EEG critique'), () => {
          sz.eegOnsetText = v;
        });
      };
    },

    // ---------------------------------------------------------------- Quantifications
    /** remplace l'onglet « Quantifs » de seizure_layers.js : tracé de la crise, méthodes critiques, jeux gardés */
    renderSzQuant() {
      const box = $('tab-szquant');
      if (!box) return;
      const N = this.szTraceNow && this.szTraceNow(),
        sz = this.currentSeizure && this.currentSeizure();
      const keep = this._iev && this._iev.docked && this._iev.side;
      if (keep && keep.parentNode) keep.remove(); // le panneau de la méthode est rendu ensuite à sa place
      if (!sz || !N) {
        box.innerHTML = '<div class="hint">Ouvrez une crise d’une exploration.</div>';
        return;
      }
      const { ex, tr } = N,
        recs = ex.recordings || [],
        others = recs.filter(r => r !== tr.rec),
        V = this._iev,
        docked = !!(V && V.docked && V.rec === tr.rec);
      const nat = this.szNature(ex, tr.rec),
        meths = (SV.Prov && SV.Prov.crisisMethods ? SV.Prov.crisisMethods(nat) : []).filter(id => SV.Prov.METHODS[id]);
      let head;
      if (tr.state === 'linked')
        head = `<div class="szq-tr ok"><b title="${esc(tr.rec.title || '')}">〰 ${esc(tr.rec.title || 'Tracé')}</b><span class="muted small">${tr.onset != null ? 'début marqué à ' + f1(tr.onset) + ' s' : 'début de crise à marquer sur le tracé'}</span>
          <span class="spacer"></span>${docked ? '<button class="mini-btn" data-a="close" title="Fermer le tracé ouvert à côté des vues">Fermer le tracé</button>' : '<button class="mini-btn primary" data-a="open" title="Le tracé à côté des vues, calé sur la crise, avec ses réglages (amplitude, montage, filtres, page)">Ouvrir à côté</button>'}<button class="mini-btn" data-a="more" title="Changer de tracé, le tracé en grand">⋯</button></div>`;
      else if (tr.state === 'covering')
        head = `<div class="szq-tr todo"><span>« ${esc(tr.rec.title || 'Un tracé')} » couvre l’heure de la crise.</span><span class="spacer"></span><button class="mini-btn primary" data-a="attach" title="Le début est posé à l’heure déjà saisie (${f1(tr.t)} s), à ajuster sur le tracé">Rattacher</button></div>`;
      else
        head = `<div class="szq-tr none"><span>Pas de tracé pour cette crise : elle se lit hors d’EpiScope, ou son tracé reste à importer.</span>
          <div class="btnrow">${others.length ? '<button class="mini-btn" data-a="choose">Choisir un tracé de l’exploration…</button>' : ''}<button class="mini-btn${others.length ? '' : ' primary'}" data-a="import">Importer le tracé…</button></div></div>`;
      const linked = tr.state === 'linked';
      const methRow = `<div class="szq-meth"><div class="sec-head"><span>Calculer</span><span class="muted small">${nat === 'scalp' ? 'EEG de scalp' : 'SEEG'}</span></div><div class="chips">${meths.map(id => `<button class="mini-btn${docked && V.meth === id ? ' on' : ''}" data-m="${id}"${linked ? '' : ' disabled'} title="${esc(SV.Prov.methodTitle ? SV.Prov.methodTitle(id) : id)}${linked ? '' : ' — demande le tracé de la crise'}">${esc(SV.Prov.METHODS[id].label)}</button>`).join('')}</div></div>`;
      const sets = nat === 'scalp' ? [] : this.szQuantSets ? this.szQuantSets(sz) : [],
        srcs =
          nat === 'scalp' && linked
            ? S.sourceSets(ex).filter(x => x.r.kind !== 'spike' && x.r.parent && x.r.parent.recId === tr.rec.id)
            : [];
      const kept = sets.length
        ? `<div class="qx-list szq">${sets.map(q => `<div class="szq-row" data-q="${esc(q.id)}">${this.quantRowHtml(q)}${this.szQuantAgree ? this.szQuantAgree(q) : ''}</div>`).join('')}</div>`
        : srcs.length
          ? `<div class="szq-src">${srcs.map(x => `<div class="row-line"><b>${esc(x.r.title || 'Source')}</b> <span class="muted small">${esc(String(x.r.at || x.r.created || '').slice(0, 10))}</span><span class="spacer"></span><button class="mini-btn" data-src="1">voir</button></div>`).join('')}</div>`
          : `<div class="hint small">Aucun calcul gardé pour cette crise.</div>`;
      // tracé ouvert à côté : son panneau de méthode (onglets des méthodes, réglages, calcul, résultats, calculs gardés) remplace la liste
      box.innerHTML = docked
        ? `${head}<div class="szq-side"></div>`
        : `${head}${methRow}<div class="sec-head szq-kh"><span>Gardés pour cette crise</span></div>${kept}`;
      if (docked) {
        box.querySelector('.szq-side').appendChild(V.side);
        V.side.hidden = false;
      }
      const B = a => box.querySelector(`[data-a=${a}]`),
        redraw = () => this.renderSzQuant();
      if (B('open')) B('open').onclick = () => this.szDock(true);
      if (B('close')) B('close').onclick = () => this.szDock(false);
      if (B('attach'))
        B('attach').onclick = () => {
          if (this.szTraceAttach && this.szTraceAttach()) redraw();
        };
      if (B('import')) B('import').onclick = () => this.szImportTrace();
      if (B('choose')) B('choose').onclick = e => this.szChooseMenu(e.currentTarget.getBoundingClientRect());
      if (B('more'))
        B('more').onclick = e => {
          const r = e.currentTarget.getBoundingClientRect();
          this.popupMenu(
            [
              { head: tr.rec.title || 'Tracé' },
              { label: 'Le tracé en grand (visionneuse)', run: () => this.szDock(true, null, true) },
              {
                label: 'Changer de tracé…',
                disabled: !others.length,
                run: () => setTimeout(() => this.szChooseMenu(r), 0),
              },
              { label: 'Importer un autre tracé…', run: () => this.szImportTrace() },
            ],
            Math.min(r.left, window.innerWidth - 320),
            r.bottom + 4
          );
        };
      box.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => this.szDock(true, b.dataset.m)));
      box.querySelectorAll('.szq-row .qx-row').forEach(card => {
        const q = sets.find(x => x.id === card.dataset.q);
        if (q && this.quantRowBind) this.quantRowBind(card, q);
      });
      box.querySelectorAll('[data-src]').forEach(b => (b.onclick = () => this.szDock(true, 'esz')));
    },
    /** tracés de l'exploration à rattacher à la crise ouverte (une crise, un tracé : l'ancien lien est retiré) */
    szChooseMenu(rect) {
      const N = this.szTraceNow && this.szTraceNow();
      if (!N) return;
      const { sz, ex, tr } = N,
        list = (ex.recordings || []).filter(r => r !== tr.rec);
      if (!list.length) {
        this.toast('Aucun autre tracé dans cette exploration', 2500);
        return;
      }
      this.popupMenu(
        [
          { head: `Tracé de ${sz.label}` },
          ...list.map(r => ({
            label: `${r.title || 'Tracé'}${this.szRecOffset && this.szRecOffset(r, sz) != null ? ' — couvre l’heure de la crise' : ''}`,
            run: () => this.szUseRec(r),
          })),
        ],
        Math.min(rect.left, window.innerWidth - 420),
        rect.bottom + 4
      );
    },
    /** rattache le tracé rec à la crise ouverte : début posé à l'heure de la crise s'il la couvre, sinon à marquer sur le tracé */
    szUseRec(rec) {
      const N = this.szTraceNow && this.szTraceNow();
      if (!N || !rec) return;
      const { sz, ex, tr } = N,
        t = this.szRecOffset ? this.szRecOffset(rec, sz) : null;
      if (this._iev && this._iev.docked) this.ieegClose(true);
      this.edit(
        {
          kind: 'exploration',
          id: ex.id,
          text: `${sz.label} : tracé « ${rec.title || ''} »${t != null ? ', début à ' + f1(t) + ' s' : ''}`,
        },
        () => {
          if (tr.state === 'linked' && tr.rec && this.szLinkRec) this.szLinkRec(tr.rec, sz, false);
          if (t != null && this.szAttachToRec) this.szAttachToRec(rec, sz.id, t);
          else {
            if (this.ieegSetSeizure) this.ieegSetSeizure(rec, sz.id);
            else rec.seizureId = sz.id;
            rec.marks = rec.marks || { onset: null, end: null, user: [] };
            rec.kind = 'ictal';
          }
        }
      );
      this.toast(
        t != null
          ? `Tracé rattaché à ${sz.label} : début posé à ${f1(t)} s, à ajuster sur le tracé`
          : `Tracé rattaché à ${sz.label} : marquez le début de la crise sur le tracé`,
        4500
      );
      if (this.traceBtnSync) this.traceBtnSync();
      if (this.viewStatus) this.viewStatus();
      this.renderSzQuant();
    },
    /** importe un tracé dans l'exploration de la crise ouverte, puis le rattache à la crise */
    szImportTrace() {
      let inp = $('szTraceFile');
      if (!inp) {
        inp = h('input');
        inp.type = 'file';
        inp.id = 'szTraceFile';
        inp.multiple = true;
        inp.hidden = true;
        inp.accept = '.vhdr,.vmrk,.eeg,.edf,.bdf,.tsv,.json';
        document.body.appendChild(inp);
      }
      inp.value = '';
      inp.onchange = async () => {
        if (!inp.files.length || !this.ieegImport) return;
        const rec = await this.ieegImport([...inp.files]);
        if (!rec) return;
        const N = this.szTraceNow && this.szTraceNow();
        if (N && N.tr.state !== 'linked') {
          if (N.tr.state === 'covering' && N.tr.rec === rec) this.szTraceAttach();
          else this.szUseRec(rec);
        }
        this.renderSzQuant();
      };
      inp.click();
    },

    // ---------------------------------------------------------------- le tracé à côté des vues
    /** ouvre (ou ferme) le tracé de la crise à côté des vues ; meth : panneau de méthode ; big : en grand */
    async szDock(on, meth, big) {
      const V0 = this._iev;
      if (!on) {
        if (V0 && V0.docked) this.ieegClose();
        return;
      }
      const N = this.szTraceNow && this.szTraceNow();
      if (!N || N.tr.state !== 'linked') {
        if (this.szTraceMenu) this.szTraceMenu();
        return;
      }
      const { sz, ex, tr } = N,
        rec = tr.rec;
      if (V0 && V0.rec === rec && V0.szId === sz.id) {
        if (big && V0.docked) this.ieegDockOut(V0);
        else if (!big && !V0.docked) this.ieegDockIn(V0);
        if (meth) this.ieegEIPanel(true, meth);
        if (this.setTab && !big) this.setTab('szquant');
        return;
      }
      if (V0) this.ieegClose(true);
      if ((rec.seizureId || null) !== sz.id)
        this.recActivate(
          rec,
          { sz: sz.id },
          { kind: 'exploration', id: ex.id, text: `tracé « ${rec.title || ''} » : ${sz.label}` }
        );
      const on0 = tr.onset != null ? tr.onset : rec.marks && rec.marks.onset;
      await this.recOpenAt(rec, on0 != null ? on0 : null, { meth: meth || null });
      const V = this._iev;
      if (!V || V.rec !== rec) return;
      V.szId = sz.id;
      V.fromCrisis = true;
      if (!big) {
        this.ieegDockIn(V);
        this.ieegEIPanel(true, meth || V.meth);
        if (this.setTab) this.setTab('szquant');
      } else this.ieegDockButtons(V);
    },
    /** pose la visionneuse ouverte dans le cadre des vues, après la 3D ; son panneau de méthode va dans l'onglet Quantifications */
    ieegDockIn(V) {
      const split = $('viewSplit'),
        v3 = $('view3d');
      if (!V || !split || !v3) return;
      V.docked = true;
      const el = V.el;
      el.classList.add('ie-docked');
      document.body.classList.add('ie-docked-on');
      let hd = V.dockHandle;
      if (!hd) {
        hd = V.dockHandle = h('div', 'dock-handle ie-dockh');
        hd.title = 'glisser pour élargir ou réduire le tracé';
        hd.addEventListener('pointerdown', e => {
          hd.setPointerCapture(e.pointerId);
          const box = split.getBoundingClientRect();
          const mv = ev => {
            const r = el.getBoundingClientRect();
            el.style.width = Math.max(380, Math.min(box.width - 260, r.right - ev.clientX)) + 'px';
          };
          const up = () => {
            hd.removeEventListener('pointermove', mv);
            hd.removeEventListener('pointerup', up);
            LS.set('episcope.ieDockW', el.style.width);
            if (this.viewer) this.viewer.resize();
          };
          hd.addEventListener('pointermove', mv);
          hd.addEventListener('pointerup', up);
        });
      }
      split.insertBefore(hd, v3.nextSibling);
      split.insertBefore(el, hd.nextSibling);
      el.style.width = LS.get('episcope.ieDockW') || '52%';
      // à côté de la vidéo ou de la 3D, 10 s par page sauf page choisie pour ce tracé ; rendue en sortant
      if (!(V.rec.view && V.rec.view.pageSet) && V.page !== 10) {
        V.pageUndock = V.page;
        const c = V.cursor != null ? V.cursor : V.t + V.page * 0.3;
        V.page = 10;
        V.t = Math.max(0, Math.min(c - 3, V.mem.duration - V.page));
        const sel = el.querySelector('.ie-page');
        if (sel) sel.value = '10';
      }
      this.ieegDockButtons(V);
      if (this.ieegCompactSync) this.ieegCompactSync(V);
      this.renderSzQuant();
      setTimeout(() => {
        if (this.viewer) this.viewer.resize();
        if (this._iev === V) this.ieegDraw();
        if (this.szTraceFollow) this.szTraceFollow(this.ui.t || 0);
      }, 40);
      if (this.traceBtnSync) this.traceBtnSync();
      if (this.szSyncRender) this.szSyncRender();
    },
    /** la visionneuse en grand (panneau de méthode rendu à sa colonne) ; « ⇲ » la remet à côté */
    ieegDockOut(V) {
      if (!V || !V.docked) return;
      V.docked = false;
      const el = V.el;
      el.classList.remove('ie-docked');
      document.body.classList.remove('ie-docked-on');
      el.style.width = '';
      if (V.pageUndock && !(V.rec.view && V.rec.view.pageSet)) {
        V.page = V.pageUndock;
        const sel = el.querySelector('.ie-page');
        if (sel) sel.value = String(V.page);
      }
      V.pageUndock = null;
      if (V.dockHandle) V.dockHandle.remove();
      const sg = el.querySelector('.ie-sgrip');
      el.insertBefore(V.side, sg || null);
      document.body.appendChild(el);
      this.ieegDockButtons(V);
      if (this.ieegCompactSync) this.ieegCompactSync(V);
      this.renderSzQuant();
      if (this.ieegEIPanel) this.ieegEIPanel(true);
      setTimeout(() => {
        if (this.viewer) this.viewer.resize();
        if (this._iev === V) this.ieegDraw();
      }, 40);
      if (this.traceBtnSync) this.traceBtnSync();
      if (this.szSyncRender) this.szSyncRender();
    },
    /** boutons « ⤢ » (en grand) et « ⇲ » (à côté des vues) dans la barre de la visionneuse ouverte depuis une crise */
    ieegDockButtons(V) {
      const top = V.el.querySelector('.ie-top'),
        x = V.el.querySelector('.ie-x');
      if (!top || !x) return;
      let b = top.querySelector('.ie-dock');
      if (!b) {
        b = h('button', 'ie-dock');
        top.insertBefore(b, x);
        b.onclick = () => {
          if (V.docked) this.ieegDockOut(V);
          else this.ieegDockIn(V);
        };
      }
      b.textContent = V.docked ? '⤢' : '⇲';
      b.title = V.docked
        ? 'Le tracé en grand (Échap ou ⇲ le remet à côté des vues)'
        : 'Remettre le tracé à côté des vues de la crise';
    },
  };
  Object.assign(A, M);

  // ---------------------------------------------------------------- extensions (SV.Hooks.wrap)
  const W = (name, fn) => {
    if (typeof A[name] === 'function') SV.Hooks.wrap(A, name, fn, 'seizure_panel');
  };
  // onglet « Analyse visuelle » d'une crise de scalp
  W('setTab', function (orig, tab) {
    const r = orig();
    const el = $('tab-szvis');
    if (el) el.hidden = tab !== 'szvis';
    if (tab === 'szvis') this.renderSzVisual();
    return r;
  });
  // la crise ouverte change : l'onglet suit
  W('changed', function (orig) {
    const r = orig();
    try {
      if (this.ui.tab === 'szvis' && CRISIS.includes(this.ui.wm)) {
        const el = $('tab-szvis'),
          sz = this.currentSeizure && this.currentSeizure();
        if (el && sz && el.dataset.sz !== sz.id) {
          el.dataset.sz = sz.id;
          this.renderSzVisual();
        }
      }
    } catch (e) {
      console.warn(e);
    }
    return r;
  });
  // fermer la visionneuse posée à côté : son panneau de méthode part avec elle
  SV.Ext.around(
    A,
    'ieegClose',
    function (next) {
      const V = this._iev,
        docked = !!(V && V.docked);
      if (V) {
        if (V.side && V.side.parentNode && !V.el.contains(V.side)) V.side.remove();
        if (V.dockHandle) V.dockHandle.remove();
      }
      const r = next();
      if (docked) document.body.classList.remove('ie-docked-on');
      if (V && V.fromCrisis) {
        try {
          if (this.ui.tab === 'szquant') this.renderSzQuant();
          if (this.traceBtnSync) this.traceBtnSync();
          setTimeout(() => this.viewer && this.viewer.resize(), 40);
        } catch (e) {
          console.warn(e);
        }
      }
      return r;
    },
    'seizure_panel'
  );
  // visionneuse à côté : ses raccourcis ne valent que sous le pointeur ou le focus (Espace reste au chrono de la crise) ; Échap en grand la remet à côté
  SV.Ext.guard(
    A,
    'ieegKey',
    function (e) {
      const V = this._iev;
      if (V && V.docked) {
        const t = e.target,
          inside =
            (t && t.closest && (t.closest('.ie-view') || t.closest('#tab-szquant'))) ||
            (V.el.matches && V.el.matches(':hover'));
        if (!inside) return true;
      }
      if (
        V &&
        !V.docked &&
        V.fromCrisis &&
        e.key === 'Escape' &&
        !this._menu &&
        !V.vpop &&
        !V.mlist &&
        !(V.msel && V.msel.size)
      ) {
        e.preventDefault();
        e.stopPropagation();
        this.ieegDockIn(V);
        return true;
      }
    },
    'seizure_panel'
  );
  // le bouton « Tracé » d'une crise ouvre la visionneuse à côté des vues (le volet léger reste pour les autres postes et le staff)
  W('traceToggle', function (orig, on) {
    if (CRISIS.includes(this.ui.wm) && !this.ui.present && !this._pres) {
      const V = this._iev,
        cur = !!(V && V.fromCrisis);
      return this.szDock(on == null ? !cur : !!on);
    }
    return orig();
  });
  W('traceBtnSync', function (orig) {
    const r = orig(),
      b = $('btnTrace');
    if (b && CRISIS.includes(this.ui.wm)) b.classList.toggle('on', !!(this._iev && this._iev.fromCrisis));
    return r;
  });
  // le tracé à côté suit le curseur de la frise de la crise (page déplacée quand l'instant sort de la page)
  W('setTime', function (orig, t) {
    const r = orig();
    const V = this._iev;
    if (V && V.docked && V.szId && this.ctx && this.ctx.seizureId === V.szId) {
      try {
        const d = this.dossier,
          z = d && S.byId(d.seizures, V.szId),
          on = V.rec.marks && V.rec.marks.onset;
        if (z && on != null && V.mem) {
          const rt = on + ((+t || 0) - (z.eeg_onset || 0));
          if (rt < V.t || rt > V.t + V.page) {
            V.t = Math.max(0, Math.min(V.mem.duration - V.page, rt - V.page * 0.3));
            clearTimeout(V._szT);
            V._szT = setTimeout(() => {
              if (this._iev === V) this.ieegDraw();
            }, 120);
          }
        }
      } catch (e) {
        console.warn(e);
      }
    }
    return r;
  });
  // changer de crise ou de poste referme le tracé posé à côté
  SV.Bus.on('nav:after', function () {
    const V = this._iev;
    if (!V || !V.fromCrisis) return;
    const sid = this.ctx && this.ctx.seizureId;
    if (!CRISIS.includes(this.ui.wm) || V.szId !== sid) this.ieegClose(true);
  });
})((window.SV = window.SV || {}));
