/* EpiScope — inter_periods.js (ligne v4 ; auteur, 5 décembre) : l'intercritique en plusieurs lectures, puis une synthèse.
 *   - une période intercritique est un objet de l'exploration (S.addPeriod) : un jour, une vigilance, un état du traitement,
 *     et, sur un tracé importé, sa plage [début, fin]. Un tracé long porte plusieurs plages à côté de ses crises ;
 *   - dans la visionneuse, « intercritique » choisit la plage active : ses analyses et ses jeux sont à elle (S.recSetPeriod),
 *     comme ceux d'une crise ; les fenêtres des méthodes intercritiques se calent sur la plage ;
 *   - carte « Périodes intercritiques » (onglet Intercritique, SEEG et scalp) : créer, modifier, retirer, ouvrir ;
 *   - scalp : cartes 10-20 d'une période ; début de chaque crise sur le 10-20 (S.scalpOnsetCycle) ;
 *   - SEEG : carte « Synthèse de l'intercritique » (S.interSynthSuggest : proposée d'après les lectures, jamais écrite seule). */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    U = SV.U;
  if (!A || !S || !U) return;
  const esc = U.esc,
    h = U.h;
  const parseT = v => {
    v = String(v == null ? '' : v)
      .trim()
      .replace(',', '.');
    if (!v) return null;
    const a = v.split(':').map(Number);
    return a.some(x => !isFinite(x)) ? NaN : a.reduce((s, x) => s * 60 + x, 0);
  };
  const clockT = t => {
    t = Math.max(0, Math.round(+t || 0));
    const hh = Math.floor(t / 3600),
      m = Math.floor((t % 3600) / 60),
      s = t % 60,
      z = n => String(n).padStart(2, '0');
    return hh ? `${hh}:${z(m)}:${z(s)}` : `${z(m)}:${z(s)}`;
  };
  const natKey = k => {
      const m = /^(.*?)(\d+)$/.exec(k) || [0, k, 0];
      return [m[1], +m[2]];
    },
    natSort = (a, b) => {
      const x = natKey(a),
        y = natKey(b);
      return x[0].localeCompare(y[0], 'fr') || x[1] - y[1];
    };
  const pl = (n, w, ws) => `${n} ${n > 1 ? ws || w + 's' : w}`;
  /** plage intercritique active dans la visionneuse : { p, a, b } (bornes en secondes du tracé), ou null */
  const perNow = app => {
    const V = app._iev,
      ex = V && V.rec && app.ieegEx && app.ieegEx(),
      p = V && V.rec && V.rec.periodId && !V.rec.seizureId && ex ? S.periodOf(ex, V.rec.periodId) : null;
    if (!p) return null;
    const dur = (V.mem && V.mem.duration) || V.rec.duration || 0;
    return { p, a: Math.min(p.t0 || 0, dur || Infinity), b: p.t1 != null ? (dur ? Math.min(p.t1, dur) : p.t1) : dur };
  };
  const M = {
    // ---------------------------------------------------------------- visionneuse : plage intercritique active
    ieegPeriodBar(V) {
      const rec = V && V.rec,
        d = this.dossier,
        ex = this.ieegEx && this.ieegEx(),
        top = V && V.el && V.el.querySelector('.ie-top');
      if (!rec || !d || !ex || ex.id === S.REPORTED || !top) return;
      let bar = top.querySelector('.ie-perbar');
      if (!bar) {
        bar = h('span', 'ie-perbar');
        const sz = top.querySelector('.ie-szbar'),
          an = top.querySelector('.ie-mont');
        if (sz && sz.nextSibling) top.insertBefore(bar, sz.nextSibling);
        else if (an) top.insertBefore(bar, an);
        else top.appendChild(bar);
      }
      const P = S.periodsOfRec(ex, rec.id),
        cur = rec.seizureId ? '-' : rec.periodId && P.some(p => p.id === rec.periodId) ? rec.periodId : '';
      bar.innerHTML = `<label title="Plage intercritique active dans ce tracé : ses analyses et ses jeux sont à elle, comme ceux d’une crise. Un tracé long porte plusieurs plages (3 h avant la crise, 20 min avant, 1 h après, au sommeil…) ; « ＋ plage » en crée une sur la page affichée.">intercritique <select class="ie-persel">${rec.seizureId ? '<option value="-" selected>—</option>' : ''}<option value=""${cur === '' ? ' selected' : ''}>tracé entier</option>${P.map(p => `<option value="${p.id}"${p.id === cur ? ' selected' : ''}>${esc(S.periodRangeText(p))} · ${esc(S.periodText(d, ex, p))}</option>`).join('')}</select></label><button class="ie-pernew mini-btn" title="Nouvelle plage intercritique de ce tracé : par défaut la page affichée, bornes à ajuster">＋ plage</button>${cur && cur !== '-' ? '<button class="ie-peredit mini-btn" title="Bornes, vigilance, traitement et lecture de la plage active">Plage…</button>' : ''}`;
      bar.querySelector('.ie-persel').onchange = e => {
        const v = e.target.value;
        if (v === '-') return;
        this.ieegSwitchPeriod(V, v || null);
      };
      bar.querySelector('.ie-pernew').onclick = () =>
        this.periodDialog(ex, null, {
          rec,
          t0: Math.round(V.t || 0),
          t1: Math.round((V.t || 0) + (V.page || 10)),
          after: p => {
            this.ieegSwitchPeriod(V, p.id, true);
          },
        });
      {
        const b = bar.querySelector('.ie-peredit');
        if (b)
          b.onclick = () =>
            this.periodDialog(ex, S.periodOf(ex, cur), {
              after: () => {
                this.ieegAfterSwitch(V);
              },
            });
      }
    },
    /** rend active une plage du tracé (null : tracé entier) ; ses résultats deviennent ceux des panneaux, la vue va à son début */
    ieegSwitchPeriod(V, pid, force) {
      const rec = V.rec,
        ex = this.ieegEx();
      if (!this.recActivate(rec, { period: pid || null }) && !force) return;
      V.dirty = true;
      const p = pid ? S.periodOf(ex, pid) : null;
      if (p && p.t0 != null) V.t = Math.max(0, p.t0);
      this.ieegAfterSwitch(V);
      if (p && p.t0 != null) {
        V.t = Math.max(0, p.t0);
        this.ieegDraw();
      }
    },
    // ---------------------------------------------------------------- fenêtre d'une période
    /** o : { rec (tracé imposé), t0, t1 (bornes proposées), day, vig, after(période) } */
    periodDialog(ex, p, o) {
      o = o || {};
      const d = this.dossier,
        recs = ex.recordings || [],
        cur = p || {
          recId: o.rec ? o.rec.id : o.recId || null,
          t0: o.t0 == null ? null : o.t0,
          t1: o.t1 == null ? null : o.t1,
          day: o.day || '',
          start: o.start || o.day || '',
          end: o.end || '',
          rep: false,
          vig: o.vig || '',
          treat: '',
          label: '',
          text: '',
        };
      const sel = (id, O, v) =>
        `<select id="${id}">${Object.entries(O)
          .map(([k, l]) => `<option value="${esc(k)}"${k === (v || '') ? ' selected' : ''}>${esc(l)}</option>`)
          .join('')}</select>`;
      const m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="modal-card" style="max-width:540px"><div class="modal-head"><b>${p ? 'Période intercritique' : 'Nouvelle période intercritique'}</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
        <p class="hint small">Une lecture de l’intercritique à un moment de l’exploration. Sur un tracé importé, la période est une plage de ce tracé, avec ses propres analyses ; sans tracé, elle se décrit par son jour. Sa place par rapport aux crises se calcule des heures.</p>
        <label class="dkb-f">Tracé ${sel('pdRec', Object.assign({ '': 'sans tracé (lue hors d’EpiScope)' }, Object.fromEntries(recs.map(r => [r.id, r.title || 'tracé']))), cur.recId)}</label>
        <div class="pd-range"><label class="dkb-f">De <input id="pdA" value="${cur.t0 == null ? '' : clockT(cur.t0)}" placeholder="début du tracé"></label><label class="dkb-f">à <input id="pdB" value="${cur.t1 == null ? '' : clockT(cur.t1)}" placeholder="fin du tracé"></label><span class="muted small">mm:ss ou h:mm:ss du tracé ; vides : tracé entier</span></div>
        <div class="pd-range pd-day"><label class="dkb-f">Début <input id="pdDay" value="${esc(cur.start || String(cur.day || '').slice(0, 10))}"></label><label class="dkb-f">Fin <input id="pdEnd" value="${esc(cur.end || '')}"></label><span class="muted small">jour seul, ou jour et heure ; une nuit va d’un jour au lendemain</span></div>
        <div class="pd-range"><label class="dkb-f">Vigilance ${sel('pdVig', Object.assign({ '': 'non précisée' }, S.PERIOD_VIG), cur.vig)}</label><label class="dkb-f">Traitement ${sel('pdTreat', Object.assign({ '': 'non précisé' }, S.PERIOD_TREAT), cur.treat)}</label></div>
        <label class="chip pd-rep"><input type="checkbox" id="pdRep"${cur.rep ? ' checked' : ''}> Période représentative <span class="muted small">la synthèse se fait sur les périodes représentatives (sur toutes quand aucune ne l’est)</span></label>
        <label class="dkb-f">Titre <input id="pdLabel" value="${esc(cur.label || '')}" placeholder="facultatif : sinon la période se nomme d’après sa place (« 20 min avant Crise 2 »)"></label>
        <label class="dkb-f">Lecture <textarea id="pdText" rows="3" placeholder="ce qui se lit dans cette période : pointes synchrones ou non, éléments lents permanents ou non, topographie…">${esc(cur.text || '')}</textarea></label>
        <div class="modal-foot"><button class="btn primary ok">${p ? 'Enregistrer' : 'Créer la période'}</button></div></div></div>`;
      document.body.appendChild(m);
      const q = s => m.querySelector(s),
        close = () => m.remove();
      q('.close').onclick = close;
      m.onclick = e => {
        if (e.target === m) close();
      };
      const up = el =>
          SV.DateField && SV.DateField.upgrade ? SV.DateField.upgrade(el, null, null, { time: true }) : null,
        F = up(q('#pdDay')),
        F2 = up(q('#pdEnd'));
      const sync = () => {
        const has = !!q('#pdRec').value;
        q('#pdA').disabled = q('#pdB').disabled = !has;
        q('.pd-day').hidden = has;
      };
      q('#pdRec').onchange = sync;
      sync();
      if (o.rec) q('#pdRec').disabled = true;
      q('.ok').onclick = () => {
        const recId = q('#pdRec').value || null,
          a = recId ? parseT(q('#pdA').value) : null,
          b = recId ? parseT(q('#pdB').value) : null;
        if (Number.isNaN(a) || Number.isNaN(b)) {
          this.toast('Bornes de la plage : mm:ss ou h:mm:ss');
          return;
        }
        const w = F && F.get ? F.get() : null,
          w2 = F2 && F2.get ? F2.get() : null,
          start = recId ? '' : String((w && w.value) || q('#pdDay').value || ''),
          end = recId ? '' : String((w2 && w2.value) || q('#pdEnd').value || ''),
          day = start.slice(0, 10);
        if (!recId && !/^\d{4}-\d{2}-\d{2}/.test(start)) {
          this.toast('Sans tracé, indiquer au moins le jour du début de la période');
          return;
        }
        const vals = {
          recId,
          t0: a,
          t1: b,
          day,
          start,
          end,
          rep: q('#pdRep').checked,
          vig: q('#pdVig').value,
          treat: q('#pdTreat').value,
          label: q('#pdLabel').value.trim(),
          text: q('#pdText').value.trim(),
        };
        let out = p;
        this.edit(
          {
            kind: 'exploration',
            id: ex.id,
            text: p ? 'période intercritique modifiée' : 'période intercritique créée',
          },
          () => {
            if (p) {
              Object.assign(p, vals);
              S.completePeriod(p);
            } else out = S.addPeriod(d, ex, vals);
            // fenêtres des méthodes déjà ouvertes sur cette plage : elles suivent ses bornes tant qu'elles n'ont pas été réglées à la main
            const r = recId && recs.find(x => x.id === recId),
              sl = r && r.per && r.per[out.id];
            if (sl)
              for (const k of ['hfo', 'h2']) {
                const P = sl[k] && sl[k].params;
                if (P && P.auto !== false) {
                  P.start = out.t0 || 0;
                  P.end = out.t1 != null ? out.t1 : r.duration || P.end;
                }
              }
          }
        );
        close();
        if (o.after) o.after(out);
      };
    },
    // ---------------------------------------------------------------- ce qui se lit dans une période SEEG
    /** groupes de plots pointés et calculs d'une période SEEG (p = ligne de S.interPeriods), montrés sous elle dans l'onglet
     *  Intercritique (lectures_ui.js) */
    ipBody(p, ex, seeg) {
      const d = this.dossier,
        parts = [];
      if (seeg && p.groups.length)
        parts.push(
          `<div class="ip-groups">${p.groups.map(g => `<span class="ip-g${g.type === 'rhythm' ? ' rh' : ''}" title="${esc(g.text || '')}">${esc(g.label || (g.type === 'rhythm' ? 'rythme' : 'pointes'))} · ${esc(S.contactRanges(g.contacts || []) || 'plots à pointer')}</span>`).join('')}</div>`
        );
      if (p.sets.length)
        parts.push(
          `<div class="ip-sets">${p.sets.map(q => `<span class="ip-set" title="${esc(q.name || '')}">∑ ${esc(S.quantShort(d, q, { where: false }))}</span>`).join('')}</div>`
        );
      return parts.length ? `<div class="ip-body">${parts.join('')}</div>` : '';
    },
    // ---------------------------------------------------------------- SEEG : synthèse de l'intercritique
    renderInterSynth(box, st) {
      const d = this.dossier,
        ex = st && st.obj,
        host = box && (box.querySelector('.scr-inner') || box);
      if (!d || !ex || ex.kind !== 'seeg' || !host) return;
      const old = host.querySelector('.is-card');
      if (old) old.remove();
      const I = (ex.inter = S.normalizeInter(ex.inter)),
        G = S.interSynthSuggest(ex),
        c = document.createElement('div');
      c.className = 'card is-card';
      const zone = (z, title, hint) => {
        const keys = [...new Set(Object.keys(G[z]).concat(Object.keys(I.synth[z])))].sort(natSort);
        return `<div class="is-zone"><div class="is-zh"><b>${title}</b> <span class="muted small">${hint}</span></div><div class="is-chips">${keys.map(k => `<button class="is-chip${I.synth[z][k] ? ' on' : ''}" data-z="${z}" data-k="${esc(k)}" title="${G[z][k] ? 'pointé dans ' + pl(G[z][k], 'période') : 'retenu ; plus pointé dans aucune période'} — clic : ${I.synth[z][k] ? 'retirer de' : 'retenir dans'} la synthèse">${esc(k)}${G[z][k] > 1 ? `<small>×${G[z][k]}</small>` : ''}</button>`).join('') || '<span class="muted small">aucun plot pointé dans les périodes</span>'}</div></div>`;
      };
      c.innerHTML = `<div class="card-h ish-h"><span class="ish-t">Synthèse de l’intercritique</span> <span class="muted">ce que l’exploration retient à la fin, comme pour les crises</span><span class="spacer"></span><button class="mini-btn" data-a="take" title="Reprendre les plots pointés dans les périodes">Reprendre des périodes ▾</button></div>
        ${zone('irritative', 'Zone irritative', 'plots des groupes de pointes')}${zone('lesional', 'Zone lésionnelle électrique', 'plots des rythmes lésionnels')}
        <textarea class="grow is-text" rows="2" placeholder="Synthèse en une ou deux phrases : topographie, abondance, effet du sommeil et du sevrage…">${esc(I.synth.text)}</textarea>
        <div class="hint small">${S.interSummary(ex).synth ? 'Le staff et les rapports citent cette synthèse.' : 'Tant que la synthèse est vide, le staff et les rapports citent tous les groupes pointés.'}</div>`;
      host.appendChild(c);
      const redraw = () => this.renderInterSynth(box, st),
        say = t => ({ kind: 'exploration', id: ex.id, text: t });
      c.querySelectorAll('.is-chip').forEach(
        b =>
          (b.onclick = () => {
            this.edit(say('synthèse de l’intercritique : plots retenus'), () =>
              S.toggleInterSynth(ex, b.dataset.z, b.dataset.k)
            );
            redraw();
          })
      );
      c.querySelector('.is-text').onchange = e => {
        this.edit(say('synthèse de l’intercritique : texte'), () => {
          I.synth.text = e.target.value.trim();
        });
        redraw();
      };
      c.querySelector('[data-a=take]').onclick = ev => {
        const r = ev.currentTarget.getBoundingClientRect(),
          take = n => () => {
            let k = 0;
            this.edit(say('synthèse de l’intercritique : plots repris des périodes'), () => {
              k = S.interSynthTake(ex, n);
            });
            this.toast(
              k ? pl(k, 'plot repris', 'plots repris') + ' dans la synthèse' : 'Rien de plus à reprendre',
              3000
            );
            redraw();
          };
        this.popupMenu(
          [
            { head: G.periods ? pl(G.periods, 'lecture') + ' de l’intercritique' : 'Aucun plot pointé' },
            { label: 'Tous les plots pointés', run: take(1) },
            { label: 'Les plots pointés dans au moins deux périodes', run: take(2) },
            { sep: true },
            {
              label: 'Vider la synthèse',
              run: async () => {
                if (!(await SV.Dialog.ask('Vider les plots retenus de la synthèse ? Le texte est gardé.'))) return;
                this.edit(say('synthèse de l’intercritique vidée'), () => {
                  I.synth.irritative = {};
                  I.synth.lesional = {};
                });
                redraw();
              },
            },
          ],
          Math.min(r.left, window.innerWidth - 380),
          r.bottom + 4
        );
      };
    },
    /** frise de la visionneuse : les plages intercritiques du tracé (voile, trait en tête ; la plage active plus marquée) */
    ieegOvwPeriods() {
      const V = this._iev;
      if (!V || !V.ovGeo || !V.rec || !this.ieegEx) return;
      const ex = this.ieegEx();
      if (!ex) return;
      const ps = S.periodsOfRec(ex, V.rec.id).filter(p => p.t0 != null && p.t1 != null && p.t1 > p.t0);
      if (!ps.length) return;
      const { GUT, pw, o0, o1 } = V.ovGeo,
        X = t => GUT + ((t - o0) / (o1 - o0)) * pw,
        g = V.ov.getContext('2d'),
        H = V.ov.clientHeight;
      g.save();
      g.beginPath();
      g.rect(GUT, 0, pw, H);
      g.clip();
      for (const p of ps) {
        const on = V.rec.periodId === p.id && !V.rec.seizureId,
          x = X(p.t0),
          w = Math.max(2, X(p.t1) - x);
        g.fillStyle = on ? 'rgba(64,190,170,0.26)' : 'rgba(64,190,170,0.11)';
        g.fillRect(x, 15, w, H - 28);
        g.fillStyle = on ? 'rgba(64,190,170,0.95)' : 'rgba(64,190,170,0.55)';
        g.fillRect(x, H - 13, w, 2);
      }
      g.restore();
    },
  };
  Object.assign(A, M);
  // ---------------------------------------------------------------- extensions (SV.Hooks.wrap)
  const W = (name, fn) => {
    if (typeof A[name] === 'function') SV.Hooks.wrap(A, name, fn, 'inter_periods');
  };
  W('ieegPaintOverview', function (orig) {
    const r = orig();
    try {
      this.ieegOvwPeriods();
    } catch (e) {
      console.warn('plages sur la frise', e);
    }
    return r;
  });
  W('ieegSeizureBar', function (orig, V) {
    const r = orig();
    try {
      this.ieegPeriodBar(V);
    } catch (e) {
      console.warn(e);
    }
    return r;
  });
  // fenêtres des méthodes intercritiques : la plage active
  for (const fn of ['ieegHFOFit', 'ieegH2Fit'])
    W(fn, function (orig, P) {
      const N = perNow(this);
      if (!N || !P) return orig();
      P.start = N.a;
      P.end = N.b;
      P.auto = true;
    });
  W('ieegH2Ict', function (orig) {
    return perNow(this) ? false : orig();
  });
  W('ieegGenFit', function (orig, id) {
    const N = perNow(this),
      Mx = SV.Prov && SV.Prov.METHODS && SV.Prov.METHODS[id];
    if (!N || (Mx && Mx.on === 'ict')) return orig();
    const G = this._iev.gen[id];
    G.win = { start: N.a, end: N.b };
    G.auto = true;
    return G.win;
  });
  // un jeu enregistré depuis une plage la nomme et la porte
  W('ieegSaveSet', function (orig, slot, rows, valueOf, meta) {
    const V = this._iev,
      rec = V && V.rec,
      ex = rec && this.ieegEx && this.ieegEx(),
      N = perNow(this),
      txt = N ? S.periodText(this.dossier, ex, N.p) : '';
    if (N && meta && meta.name && !meta.name.includes(txt))
      meta = Object.assign({}, meta, {
        name: meta.name.replace(' · ' + rec.title, '') + ' · ' + txt + ' · ' + rec.title,
      });
    const q = orig(slot, rows, valueOf, meta);
    if (q && rec)
      this.edit({}, () => {
        q.periodId = N ? N.p.id : null;
      });
    return q;
  });
})((window.SV = window.SV || {}));
