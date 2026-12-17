/* EpiScope — synthesis_cols.js (ligne v4) : l'onglet Synthèse d'une exploration en deux colonnes, en tête de l'onglet.
 *   Retours de l'auteur du 15 décembre : la synthèse se fait par regroupement, sur les éléments représentatifs (★) ou sur
 *   tous quand aucun ne l'est (modèle : store/lectures.js) —
 *   - à gauche, l'intercritique : chaque foyer résumé à la veille et au sommeil (une couleur par foyer, une tête par foyer
 *     et une tête de tous les foyers), puis une ligne par période dans l'ordre du séjour ; en scalp, le compte rendu
 *     intercritique (ses cartes 10-20 d'avant ne se montrent plus que dans un dossier sans foyers : retours du 16
 *     décembre — le staff et les rapports lisent les foyers retenus, S.eegMapsOf) ;
 *     en SEEG, la synthèse de l'intercritique (zones irritative et lésionnelle électrique) ;
 *   - à droite, les crises par type : cartes du début, du corps de crise et du lent post-critique (scalp) ou plots du début
 *     (SEEG), vigilances, puis les crises du type en pastilles ; en scalp, l'EEG critique (« proposer » pioche dans les
 *     crises représentatives).
 * Le reste de l'onglet (latéralisation et origines, conclusion ; rubriques du rapport SEEG) suit. Regarder n'écrit rien. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  if (!A || !S) return;
  const pl = (n, a, b) => `${n} ${n > 1 ? b || a + 's' : a}`,
    dot = c => `<i class="lec-dot" style="background:${esc(c || '#888')}"></i>`;
  const dm = v => {
    v = String(v || '');
    return v.length > 10
      ? `${v.slice(8, 10)}/${v.slice(5, 7)} ${v.slice(11, 16)}`
      : v
        ? `${v.slice(8, 10)}/${v.slice(5, 7)}`
        : 'date inconnue';
  };
  const M = {
    /** les deux colonnes, posées sous l'en-tête de l'onglet Synthèse */
    synthTwoCols(box, st) {
      const d = this.dossier,
        ex = st && st.obj;
      if (!d || !ex || !ex.id) return;
      const host = box.querySelector('.scr-inner') || box,
        old = host.querySelector('.syn2');
      if (old) old.remove();
      const seeg = ex.kind === 'seeg',
        el = document.createElement('div');
      el.className = 'syn2';
      el.innerHTML = `<section class="card syn2-col" data-c="inter"><div class="card-h">Intercritique <span class="muted">${seeg ? 'veille et sommeil, puis la synthèse retenue' : 'veille et sommeil, dans l’ordre du séjour, puis le compte rendu'}</span><span class="spacer"></span><button class="mini-btn" data-go="inter">onglet Intercritique ›</button></div><div class="syn2-list"></div><div class="syn2-ed"></div></section>
        <section class="card syn2-col" data-c="sz"><div class="card-h">Crises <span class="muted">par type, puis dans l’ordre chronologique</span><span class="spacer"></span><button class="mini-btn" data-go="crises">onglet Crises ›</button></div><div class="syn2-list"></div><div class="syn2-ed"></div></section>`;
      const head = host.querySelector('.view-head');
      if (head && head.nextSibling) host.insertBefore(el, head.nextSibling);
      else host.insertBefore(el, host.firstChild);
      el.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => this.go({ stage: st.key, view: b.dataset.go })));
      const L = el.querySelector('[data-c=inter] .syn2-list'),
        R = el.querySelector('[data-c=sz] .syn2-list');
      L.innerHTML = this.synthInterHtml(d, ex);
      R.innerHTML = this.synthSzHtml(d, ex);
      L.querySelectorAll('[data-a=per]').forEach(b => (b.onclick = () => this.go({ stage: st.key, view: 'inter' })));
      R.querySelectorAll('[data-sz]').forEach(b => (b.onclick = () => this.openSeizure(b.dataset.sz)));
      const edI = el.querySelector('[data-c=inter] .syn2-ed'),
        edS = el.querySelector('[data-c=sz] .syn2-ed');
      if (seeg) {
        if (this.renderInterSynth) this.renderInterSynth(edI, st);
      } else if (this.eegPart) {
        this.eegPart(edI, ex, 'inter');
        this.eegPart(edS, ex, 'ictal');
        // carte 10-20 d'avant les foyers (dossiers d'avant les lectures seulement) : au-dessus des textes
        for (const ed of [edI, edS]) {
          const mc = ed.querySelector('.eeg-mapcard');
          if (mc && ed.firstChild !== mc) ed.insertBefore(mc, ed.firstChild);
        }
      }
    },
    /** retours du 15 décembre : l'intercritique résumé par foyer (veille, sommeil), sur les périodes représentatives (★) ou
     *  sur toutes ; puis une ligne par période, dans l'ordre du séjour */
    synthInterHtml(d, ex) {
      const P = (ex.periods || [])
          .slice()
          .sort((a, b) =>
            String(S.periodSpan(ex, a).start || '9999').localeCompare(String(S.periodSpan(ex, b).start || '9999'))
          ),
        seeg = ex.kind === 'seeg',
        E = SV.EegCR,
        R = S.repOf(P);
      if (!P.length)
        return '<div class="hint small">Aucune période intercritique : elles se décrivent dans l’onglet Intercritique.</div>';
      const basis = `<div class="syn2-basis muted small">${R.flagged ? `Synthèse sur ${pl(R.list.length, 'période représentative', 'périodes représentatives')} (★) parmi ${P.length}` : `Synthèse sur les ${pl(P.length, 'période')} (aucune marquée ★)`}</div>`;
      let foci = '';
      if (!seeg && E && E.headSVG) {
        const F = S.fociSynth(d, ex).filter(x => x.used.length),
          has = m => Object.keys(m || {}).length,
          head = (m, cat, l, o) =>
            `<figure class="syn2-head"><figcaption class="small">${l}</figcaption>${E.headSVG(m, cat, Object.assign({ size: 92 }, o))}</figure>`;
        foci = F.map(x => {
          const cat = x.focus.kind === 'slow' ? 'slowW' : 'spikesW',
            o = { color: x.focus.color };
          return `<div class="syn2-type"><div class="syn2-gh">${dot(x.focus.color)}<b>${esc(x.focus.label)}</b> <span class="muted small">${esc(S.FOCUS_KIND[x.focus.kind] || '')} · ${pl(x.used.length, 'période')}${x.flagged ? ' ★' : ''}</span></div><div class="syn2-heads">${has(x.W) ? head(x.W, cat, 'veille', o) : ''}${has(x.S) ? head(x.S, cat, 'sommeil', o) : ''}${has(x.X) ? head(x.X, cat, 'vigilance non précisée', o) : ''}</div>${x.focus.text ? `<div class="syn2-txt">${esc(x.focus.text)}</div>` : ''}</div>`;
        }).join('');
        if (F.length > 1) {
          const L = k => F.filter(x => has(x[k])).map(x => ({ vals: x[k], color: x.focus.color }));
          const W = L('W').concat(L('X')),
            Sl = L('S');
          foci += `<div class="syn2-type syn2-all"><div class="syn2-gh"><b>Tous les foyers</b> <span class="muted small">une couleur par foyer</span></div><div class="syn2-heads">${W.length ? head({}, 'spikesW', 'veille', { layers: W }) : ''}${Sl.length ? head({}, 'spikesS', 'sommeil', { layers: Sl }) : ''}</div></div>`;
        }
        if (!F.length)
          foci =
            '<div class="hint small">Aucune carte de foyer dans les périodes retenues (onglet Intercritique : « ＋ carte 10-20 »).</div>';
      }
      const groups = p =>
        seeg
          ? ((ex.inter && ex.inter.groups) || [])
              .filter(g => g.periodId === p.id)
              .map(
                g =>
                  `${esc(g.label || (g.type === 'rhythm' ? 'rythme' : 'pointes'))} ${esc(S.contactRanges(g.contacts || []))}`
              )
              .join(' ; ')
          : (ex.foci || [])
              .filter(f => S._k.mapHas(p.foci && p.foci[f.id]))
              .map(f => `${dot(f.color)}${esc(f.label)}`)
              .join(' ');
      const lines = P.map(p => {
        const g = groups(p),
          t = String(p.text || '');
        return `<button class="syn2-line${p.rep ? ' rep' : ''}${R.flagged && !p.rep ? ' off' : ''}" data-a="per" title="Ouvrir l’onglet Intercritique"><span class="syn2-star">${p.rep ? '★' : ''}</span><b>${esc(S.periodWhenText(ex, p))}</b> <span class="muted">${esc(S.PERIOD_VIG[p.vig] || '')}</span>${g ? ` <span class="syn2-g2">${g}</span>` : ''}${t ? ` <span class="syn2-txt">${esc(t.length > 90 ? t.slice(0, 90) + '…' : t)}</span>` : ''}</button>`;
      }).join('');
      return `${basis}${foci ? `<div class="syn2-grid">${foci}</div>` : ''}<div class="syn2-lines">${lines}</div>`;
    },
    /** crises résumées par type (cartes du début, du corps et du lent post-critique en scalp ; plots du début en SEEG), sur
     *  les crises représentatives (★) du type ou sur toutes ; les crises du type en une ligne de pastilles */
    synthSzHtml(d, ex) {
      const all = S.seizuresOfExploration(d, ex.id),
        seeg = ex.kind === 'seeg',
        E = SV.EegCR;
      if (!all.length) return '<div class="hint small">Aucune crise : elles se saisissent dans l’onglet Crises.</div>';
      const T = S.seizureTypeSynth(d, ex),
        has = m => Object.keys(m || {}).length,
        head = (m, cat, l, o) =>
          `<figure class="syn2-head"><figcaption class="small">${l}</figcaption>${E.headSVG(m, cat, Object.assign({ size: 92 }, o))}</figure>`;
      return `<div class="syn2-grid">${T.map(x => {
        const t = x.type,
          vig = Object.entries(x.vig)
            .map(([k, n]) => `${k || 'vigilance non précisée'} ${n}`)
            .join(', '),
          on = seeg
            ? [
                ...new Set(
                  x.used.flatMap(z =>
                    Object.entries((z.seeg && z.seeg.onset) || {})
                      .filter(([, r]) => r === 'onset')
                      .map(([k]) => k)
                  )
                ),
              ]
            : [],
          o = { color: t ? t.color : null };
        const maps =
          !seeg && E && E.headSVG
            ? `<div class="syn2-heads">${has(x.maps.onset) ? head(x.maps.onset, 'ictal', 'début') : ''}${has(x.maps.body) ? head(x.maps.body, 'ictal', 'corps de crise', o) : ''}${has(x.maps.post) ? head(x.maps.post, 'slowW', 'lent post-critique', o) : ''}${!has(x.maps.onset) && !has(x.maps.body) && !has(x.maps.post) ? '<span class="muted small">aucune carte 10-20 sur ces crises (onglet Crises)</span>' : ''}</div>`
            : on.length
              ? `<div class="syn2-txt">début : ${esc(S.contactRanges ? S.contactRanges(on) : on.join(', '))}</div>`
              : '';
        const chips = x.all
          .map(
            z =>
              `<button class="syn2-lk${z.rep ? ' rep' : ''}${x.flagged && !z.rep ? ' off' : ''}${z.habitual === 'no' ? ' unusual' : ''}" data-sz="${esc(z.id)}" title="${esc([z.label, dm(z.datetime), S.seizureVigText(z), z.habitual === 'no' ? 'non habituelle' : '', z.readSemio || ''].filter(Boolean).join(' · '))}">${z.rep ? '★ ' : ''}${esc(z.label)} <small>${esc(dm(z.datetime))}</small></button>`
          )
          .join('');
        return `<div class="syn2-type"><div class="syn2-gh">${t ? dot(t.color) + `<b>${esc(t.label)}</b>` : `<b>${T.length > 1 ? 'Sans type' : 'Crises'}</b>`} <span class="muted small">${pl(x.all.length, 'crise')}${x.flagged ? ` · synthèse sur ${pl(x.used.length, 'représentative')}` : ''}${vig ? ' · ' + esc(vig) : ''}</span></div>${maps}<div class="syn2-chips">${chips}</div></div>`;
      }).join('')}</div>`;
    },
  };
  Object.assign(A, M);

  const W = (name, fn) => {
    if (typeof A[name] === 'function') SV.Hooks.wrap(A, name, fn, 'synthesis_cols');
  };
  // Synthèse d'une phase 1 : les deux colonnes ; le tableau des crises d'avant (même contenu) n'est plus montré
  W('renderSzSynthesisView', function (orig, box, st) {
    const r = orig();
    try {
      const t = box.querySelector('#vsynT');
      if (t) t.remove();
      this.synthTwoCols(box, st);
    } catch (e) {
      console.warn(e);
    }
    return r;
  });
  // Synthèse d'une SEEG : les deux colonnes au-dessus des rubriques du rapport
  W('renderSeegReportView', function (orig, box, st, mode) {
    const r = orig();
    try {
      if (mode === 'synthese') this.synthTwoCols(box, st);
    } catch (e) {
      console.warn(e);
    }
    return r;
  });
})((window.SV = window.SV || {}));
