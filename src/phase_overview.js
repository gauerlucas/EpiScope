/* EpiScope — phase_overview.js (v2.0.0) : onglet « Vue d'ensemble » d'une exploration (phase 1, SEEG, EEG ambulatoire,
 * vidéo-EEG post-opératoire…). Premier onglet de chaque exploration : ce qu'elle est (dates, centre, statut, notes), une
 * frise des jours (tracés importés et crises placés à l'heure réelle), la liste des crises et celle des tracés, et où en est
 * le compte rendu. Rien n'y est calculé qui ne soit ailleurs : S.explorationOverview (store.js, sans DOM) fournit la frise. */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    S = SV.Store,
    V = S.V,
    esc = SV.U.esc;
  const ms = iso => {
    const t = iso ? Date.parse(String(iso).slice(0, 19) + 'Z') : NaN;
    return isNaN(t) ? null : t;
  };
  const hm = iso => (iso ? String(iso).slice(11, 16) : '');
  const dmy = day =>
    day
      ? new Date(day + 'T12:00').toLocaleDateString(SV.LOC, { weekday: 'short', day: '2-digit', month: '2-digit' })
      : '';
  const dur = s => {
    s = Math.round(s || 0);
    if (!s) return '';
    const h = Math.floor(s / 3600),
      m = Math.round((s % 3600) / 60);
    return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
  };
  const VIG = { wake: 'veille', nrem: 'sommeil', rem: 'sommeil paradoxal', mixed: 'veille et sommeil' };

  const M = {
    // renderExplorationOverview : exploration_hub.js
    /** frise : un jour par colonne (J1, J2…) ; tracés en bandes (critique / intercritique), crises en losanges (pleins : décrites) */
    ovTimeline(el, ex, O, st) {
      if (!O.t0 || !O.t1 || !O.days.length) {
        el.innerHTML =
          '<div class="hint">Renseignez la date de début (et de fin) de l’exploration, ou importez un tracé daté, pour afficher la frise.</div>';
        return;
      }
      const W = 1000,
        padL = 70,
        padR = 10,
        H = 96,
        T0 = ms(O.days[0].day + 'T00:00:00'),
        T1 = ms(O.days[O.days.length - 1].day + 'T23:59:59') + 1000,
        X = t => padL + ((W - padL - padR) * (t - T0)) / (T1 - T0);
      let s = `<svg class="ov-tl" viewBox="0 0 ${W} ${H}" width="100%">`;
      O.days.forEach((dy, i) => {
        const x0 = X(ms(dy.day + 'T00:00:00')),
          x1 = X(ms(dy.day + 'T00:00:00') + 864e5);
        s += `<rect x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="${H}" class="ov-day${i % 2 ? ' odd' : ''}"/><text x="${((x0 + x1) / 2).toFixed(1)}" y="12" class="ov-dl">${dy.n > 0 ? 'J' + dy.n : ''}</text><text x="${((x0 + x1) / 2).toFixed(1)}" y="${H - 4}" class="ov-dd">${esc(dmy(dy.day))}</text>`;
      });
      s += `<text x="4" y="40" class="ov-lane">Tracés</text><text x="4" y="70" class="ov-lane">Crises</text>`;
      for (const r of O.recs) {
        const a = ms(r.t0),
          b = ms(r.t1);
        if (a == null) continue;
        const x0 = X(a),
          x1 = Math.max(x0 + 2, X(b == null ? a : b));
        s += `<rect x="${x0.toFixed(1)}" y="30" width="${(x1 - x0).toFixed(1)}" height="14" rx="2" class="ov-rec ${r.kind === 'ictal' ? 'ict' : 'int'}"><title>${esc(r.title)} · ${esc(hm(r.t0))}–${esc(hm(r.t1))}</title></rect>`;
      }
      const undated = [],
        away = [];
      for (const z of O.seizures) {
        if (z.outside) {
          away.push(z);
          continue;
        }
        let t = ms(z.t);
        if (t == null && z.date) t = ms(z.date + 'T12:00:00');
        if (t == null) {
          undated.push(z);
          continue;
        }
        const x = X(t);
        s += `<g class="ov-sz${z.events ? ' on' : ''}" data-sz="${z.id}"><path d="M${x.toFixed(1)} 58 l6 8 l-6 8 l-6 -8 z"/><title>${esc(z.label)}${z.t ? ' · ' + esc(hm(z.t)) : ''}${z.events ? '' : ' · non décrite'}</title></g>`;
      }
      el.innerHTML =
        s +
        '</svg>' +
        (undated.length
          ? `<div class="hint small">Sans date : ${undated.map(z => esc(z.label)).join(', ')}</div>`
          : '') +
        (away.length
          ? `<div class="hint small">Hors de la période de l’exploration : ${away.map(z => `${esc(z.label)} (${esc(z.date ? S.whenText(z.date) : '?')})`).join(', ')}</div>`
          : '') +
        '<div class="ov-leg small muted"><i class="ov-k ict"></i> tracé avec crise <i class="ov-k int"></i> tracé intercritique <span class="ov-kd on">◆</span> crise décrite <span class="ov-kd">◇</span> crise à décrire</div>';
      el.querySelectorAll('.ov-sz').forEach(g => (g.onclick = () => this.openSeizure(g.dataset.sz)));
    },
  };
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
