/* method_panel.js — ligne v4 (lot 4g) : le panneau commun d'une méthode de la visionneuse.
 *
 *   Une méthode inscrite dans le registre avec une fonction `compute` (SV.Prov.register, provenance.js) n'a rien d'autre
 *   à écrire : elle reçoit ici son onglet, ses entrées (tracé, fenêtre, montage, voies), son formulaire de réglages tiré
 *   de sa fiche (method_form.js), le bouton « Calculer », le tableau de ses valeurs par voie, le CSV, et son
 *   enregistrement comme calcul gardé d'un jeu d'Analyses (ieegSaveSet → provRecord → S.keepComputation), avec ses
 *   réglages, sa fenêtre, ses voies et sa durée.
 *
 *   Ce que reçoit compute(ctx) — rien de ce que la visionneuse affiche n'y entre en dehors du montage choisi :
 *     ctx.fs, ctx.duration          échantillonnage (Hz), durée du tracé (s)
 *     ctx.window { start, end }     fenêtre d'analyse (s, temps du tracé)
 *     ctx.marks  { onset, end }     marques de la crise (null si absentes)
 *     ctx.params                    réglages (copie bornée par la fiche)
 *     ctx.channels [{ name, elec, k1, k2 }]   voies SEEG valides du montage, hors exclusions
 *     ctx.signals(a, b)             → [Float32Array] des voies sur [a, b] s (par défaut la fenêtre)
 *     ctx.progress(p), ctx.cancelled()
 *   Ce qu'elle rend (ou une promesse) : { rows: [{ name, value }], note } — une valeur par voie ; une voie absente ou une
 *   valeur non finie est laissée de côté.
 *
 *   Regarder n'écrit rien : réglages et dernier calcul vivent dans la visionneuse (V.gen) ; seul « Enregistrer » écrit.  */
(function (SV) {
  'use strict';
  const A = SV.app,
    P0 = SV.Prov,
    MF = SV.MethodForm,
    esc = SV.U.esc;
  if (!A || !P0 || !MF) return;
  const nf = (v, d) =>
    typeof v === 'number' && isFinite(v)
      ? v.toLocaleString('fr-FR', {
          minimumFractionDigits: d == null ? 0 : d,
          maximumFractionDigits: d == null ? 3 : d,
        })
      : '—';
  const num = (s, dflt) => {
    const v = parseFloat(String(s).replace(',', '.'));
    return isFinite(v) ? v : dflt;
  };
  const isGen = id => !!(P0.METHODS[id] && typeof P0.METHODS[id].compute === 'function');

  Object.assign(A, {
    /** état d'une méthode du panneau commun pour le tracé ouvert : { P, win, res, busy } — en mémoire seulement */
    ieegGen(id) {
      const V = this._iev;
      V.gen = V.gen || {};
      let G = V.gen[id];
      if (!G) {
        G = V.gen[id] = { P: P0.defaults(id), win: null, auto: true, res: null, busy: false };
        this.ieegGenFit(id);
      }
      return G;
    },
    /** fenêtre par défaut, d'après la fiche : 'seizure' (début → fin marqués ; à défaut début + 60 s, ou tout), 'page', 'all' */
    ieegGenFit(id) {
      const V = this._iev,
        G = V.gen[id],
        M = P0.METHODS[id],
        mk = V.rec.marks || {},
        dur = V.mem.duration,
        kind = M.window || (M.on === 'ict' ? 'seizure' : 'all');
      if (kind === 'page') G.win = { start: V.t || 0, end: Math.min(dur, (V.t || 0) + (V.page || 10)) };
      else if (kind === 'seizure') {
        const a = mk.onset != null ? mk.onset : 0;
        G.win = {
          start: a,
          end: mk.end != null && mk.end > a ? mk.end : mk.onset != null ? Math.min(dur, a + 60) : dur,
        };
      } else G.win = { start: 0, end: dur };
      G.auto = true;
      return G.win;
    },
    async ieegGenRun(id) {
      const V = this._iev,
        G = this.ieegGen(id),
        M = P0.METHODS[id];
      if (!V || G.busy || V.mbusy) return;
      const chk = P0.readingCheck(id, V.recBip ? 'bip' : 'ref');
      if (!chk.ok) {
        this.toast(chk.why, 8000);
        return;
      }
      const ders = this.ieegMDers(),
        P = JSON.parse(JSON.stringify(G.P));
      P0.clean(id, P);
      const win = { start: Math.max(0, +G.win.start || 0), end: Math.min(V.mem.duration, +G.win.end || 0) };
      if (!ders.length) {
        this.toast('Aucune voie SEEG valide dans ce montage.');
        return;
      }
      if (!(win.end > win.start)) {
        this.toast('Fenêtre d’analyse vide : régler son début et sa fin.');
        return;
      }
      G.busy = true;
      V.mbusy = true;
      V.mcancel = false;
      V.mprog = 0;
      this.ieegGenRender();
      const t0 = performance.now();
      const mk = V.rec.marks || {},
        ctx = {
          fs: V.mem.fs,
          duration: V.mem.duration,
          window: win,
          marks: { onset: mk.onset == null ? null : mk.onset, end: mk.end == null ? null : mk.end },
          params: P,
          channels: ders.map(d => this.ieegRowOf(d)),
          signals: (a, b) => this.ieegSig(ders, a == null ? win.start : a, b == null ? win.end : b),
          progress: p => {
            V.mprog = Math.max(0, Math.min(1, +p || 0));
            this.ieegMProg();
          },
          cancelled: () => !!V.mcancel,
        };
      try {
        await new Promise(r => setTimeout(r, 0));
        const out = await M.compute(ctx);
        if (this._iev !== V) return;
        if (V.mcancel) throw new Error('annulé');
        const by = new Map(ders.map(d => [d.name, d])),
          rows = ((out && out.rows) || [])
            .filter(r => r && by.has(r.name) && typeof r.value === 'number' && isFinite(r.value))
            .map(r => Object.assign(this.ieegRowOf(by.get(r.name)), { value: r.value }));
        G.res = {
          rows,
          note: (out && out.note) || '',
          at: SV.Store.now(),
          ms: Math.round(performance.now() - t0),
          params: P,
          window: win,
          montage: V.montage,
          n: ders.length,
        };
        if (!rows.length) this.toast(`${M.label} : le calcul n’a rendu aucune valeur.`, 5000);
      } catch (e) {
        if (String(e && e.message) !== 'annulé') {
          console.warn(e);
          this.toast(`${M.label} : calcul interrompu — ${String((e && e.message) || e).slice(0, 160)}`, 8000);
        }
      } finally {
        G.busy = false;
        if (this._iev === V) {
          V.mbusy = false;
          this.ieegGenRender();
          if (this.ieegTabs) this.ieegTabs();
        }
      }
    },
    /** vrai si les réglages, la fenêtre ou le montage ont changé depuis le calcul montré */
    ieegGenStale(id) {
      const V = this._iev,
        G = this.ieegGen(id),
        R = G.res;
      return (
        !!R &&
        (JSON.stringify(R.params) !== JSON.stringify(G.P) ||
          R.window.start !== G.win.start ||
          R.window.end !== G.win.end ||
          R.montage !== V.montage)
      );
    },
    ieegGenSave(id) {
      const V = this._iev,
        G = this.ieegGen(id),
        M = P0.METHODS[id],
        R = G.res,
        rec = V.rec;
      if (!R || !R.rows.length) return null;
      const vals = R.rows.map(r => r.value),
        lo = M.min != null ? M.min : Math.min(0, ...vals),
        hi = M.max != null ? M.max : Math.max(...vals);
      const sz = rec.seizureId && this.dossier ? SV.Store.byId(this.dossier.seizures, rec.seizureId) : null;
      return this.ieegSaveSet(id, R.rows, r => r.value, {
        name: `${M.label} · ${sz ? sz.label + ' · ' : ''}${rec.title}`,
        unit: M.unit || '',
        cmap: M.cmap || 'inferno',
        min: lo,
        max: hi > lo ? hi : lo + 1,
        rescale: true,
        source: P0.sourceText(id, {
          montage: SV.IEEG.montageLabel(R.montage),
          params: R.params,
          window: R.window,
          brief: false,
        }),
        what: M.label,
        params: R.params,
        window: R.window,
        ms: R.ms,
        extra: () => ({ seizureId: rec.seizureId || null }),
      });
    },
    ieegGenCSV(id) {
      const V = this._iev,
        G = this.ieegGen(id),
        M = P0.METHODS[id],
        R = G.res;
      if (!R) return;
      const f = v => String(v).replace('.', ',');
      const lines = P0.csvHead(id, {
        title: V.rec.title,
        montage: R.montage,
        window: R.window,
        params: R.params,
      }).concat(
        [`voie;${M.label}${M.unit ? ' (' + M.unit + ')' : ''}`],
        R.rows.map(r => `${r.name};${f(Math.round(r.value * 1000) / 1000)}`)
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
      a.download = `${id}_${String(V.rec.title || 'trace').replace(/[^\w.-]+/g, '_')}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    /** le panneau : en-tête, entrées, réglages, « Calculer », résultat, enregistrement */
    ieegGenRender() {
      const V = this._iev,
        side = V && (V.sb || V.side),
        id = V && V.meth;
      if (!V || !V.ei || !side || !isGen(id)) return;
      const M = P0.METHODS[id],
        G = this.ieegGen(id),
        R = G.res,
        mk = V.rec.marks || {},
        ders = this.ieegMDers();
      const wk = M.window || (M.on === 'ict' ? 'seizure' : 'all'),
        warn =
          wk === 'seizure' && mk.onset == null
            ? 'Début de crise non annoté : la fenêtre couvre tout le tracé. Marquer le début et la fin de crise (clic droit sur le tracé).'
            : '';
      const stale = this.ieegGenStale(id),
        top = R ? R.rows.slice().sort((a, b) => b.value - a.value) : [],
        mx = top.length ? Math.max(...top.map(r => Math.abs(r.value))) || 1 : 1;
      side.innerHTML =
        this.ieegMHead(esc(M.label), esc(M.ref || ''), M.title || M.label, '', esc(warn)) +
        `
        <div class="ie-sec mp-in"><div class="ie-sh">Entrées <span class="muted">(${esc(SV.IEEG.montageLabel(V.montage))} · ${ders.length} voie${ders.length > 1 ? 's' : ''}${G.auto ? '' : ' · fenêtre réglée à la main'})</span></div>
          <div class="ctrl-row"><label title="Début de la fenêtre d’analyse (s)">du <input type="number" step="0.5" min="0" class="mp-a" value="${Math.round(G.win.start * 100) / 100}"> s</label><label title="Fin de la fenêtre d’analyse (s)">au <input type="number" step="0.5" min="0" class="mp-b" value="${Math.round(G.win.end * 100) / 100}"> s</label><button type="button" class="mp-fit" title="${wk === 'seizure' ? 'Fenêtre = début → fin de crise annotés' : wk === 'page' ? 'Fenêtre = ce que le tracé affiche' : 'Fenêtre = tout le tracé'}">${wk === 'seizure' ? 'caler sur la crise' : wk === 'page' ? 'caler sur l’écran' : 'tout le tracé'}</button></div></div>
        ${MF.html(id, G.P)}
        ${G.busy ? this.ieegBusyHtml(M.label + ' (' + ders.length + ' voies)') : `<div class="ie-status"><button type="button" class="primary mp-run">${R ? 'Recalculer' : 'Calculer'}</button><span>${R ? `${R.rows.length} valeur${R.rows.length > 1 ? 's' : ''} · calculé en ${nf(R.ms / 1000, 1)} s${stale ? ' · <b class="mp-stale">réglages, fenêtre ou montage changés depuis</b>' : ''}` : 'Pas encore calculé sur ce tracé.'}</span></div>`}
        <div class="ie-res">${R && top.length ? `${R.note ? `<div class="hint">${esc(R.note)}</div>` : ''}<div class="ie-tabwrap"><table class="ie-tab mp-tab"><tr><th>voie</th><th>${esc(M.label)}${M.unit ? ' (' + esc(M.unit) + ')' : ''}</th><th></th></tr>${top.map(r => `<tr data-n="${esc(r.name)}"><td>${esc(r.name)}</td><td class="num">${nf(r.value, 3)}</td><td><span class="ie-bar"><b style="width:${Math.round((Math.abs(r.value) / mx) * 100)}%"></b></span></td></tr>`).join('')}</table></div>` : ''}</div>
        <div class="btnrow"><button type="button" class="primary mp-save"${R && top.length && !stale ? '' : ' disabled'}${stale ? ' title="Recalculer d’abord : les réglages ont changé depuis ce calcul"' : ''}>${this.ieegSetBtn(id)}</button><button type="button" class="mp-csv"${R && top.length ? '' : ' disabled'}>CSV</button></div>
        ${this.ieegMapNote()}`;
      const q = s => side.querySelector(s),
        redraw = () => this.ieegGenRender();
      MF.bind(side, id, G.P, () => redraw());
      for (const [cls, key] of [
        ['.mp-a', 'start'],
        ['.mp-b', 'end'],
      ]) {
        const i = q(cls);
        if (i)
          i.onchange = () => {
            G.win[key] = Math.max(0, Math.min(V.mem.duration, num(i.value, G.win[key])));
            G.auto = false;
            redraw();
          };
      }
      {
        const b = q('.mp-fit');
        if (b)
          b.onclick = () => {
            this.ieegGenFit(id);
            redraw();
          };
      }
      {
        const b = q('.mp-run');
        if (b) b.onclick = () => this.ieegGenRun(id);
      }
      {
        const b = q('.mp-save');
        if (b) b.onclick = () => this.ieegGenSave(id);
      }
      {
        const b = q('.mp-csv');
        if (b) b.onclick = () => this.ieegGenCSV(id);
      }
      side.querySelectorAll('.mp-tab tr[data-n]').forEach(tr => {
        tr.onclick = () => {
          if (this.ieegGotoT) {
            const li = V.D.findIndex(d => d.name === tr.dataset.n);
            if (li >= 0) {
              V.sel = li;
              this.ieegDraw();
            }
          }
        };
      });
      this.ieegBindCommon(side);
    },
  });
  // onglets et rendu : les méthodes inscrites avec `compute` s'ajoutent à celles de la visionneuse, selon la nature du tracé
  SV.Ext.after(
    A,
    'ieegMethList',
    function (L0) {
      const L = L0.slice(),
        V = this._iev,
        inter = !!V && this.ieegKind(V.rec) === 'inter';
      for (const id of P0.extra()) {
        const on = P0.METHODS[id].on;
        if (!L.includes(id) && (!on || (on === 'inter') === inter)) L.push(id);
      }
      return L;
    },
    'method_panel'
  );
  SV.Ext.guard(
    A,
    'ieegMethRender',
    function (onlyRes) {
      const V = this._iev;
      if (V && isGen(V.meth)) {
        if (this.ieegTabs) this.ieegTabs();
        return SV.Ext.stop(this.ieegGenRender(onlyRes));
      }
    },
    'method_panel'
  );
})((window.SV = window.SV || {}));
