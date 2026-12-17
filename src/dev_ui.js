/* EpiScope — dev_ui.js : Dossier › Développement et examen clinique (v4.19).
 *   - Grossesse et naissance : grossesse pathologique et complications périnatales (mêmes réponses que dans les antécédents),
 *     infection materno-fœtale, complications obstétricales, terme, mode d'accouchement, Apgar, poids / taille / PC de
 *     naissance situés sur les courbes INTERGROWTH-21st (centile, PAG / GAG, micro- / macrocéphalie) ;
 *   - Développement psychomoteur : âge d'acquisition de chaque étape (ou « non acquis »), fenêtres de l'OMS et repères du
 *     CDC 2022, frise, âge de développement indicatif par domaine, âge corrigé du prématuré ; évaluations datées, niveau
 *     actuel ;
 *   - Examen clinique : examen neurologique daté, mesures datées (poids, taille, PC, IMC calculé) situées sur les courbes de
 *     l'OMS (garçons / filles), latéralité et dominance.
 *   v4.20 : clic sur la frise des acquisitions = âge d'acquisition de l'étape (clic droit : acquis, non acquis, effacer) ;
 *   clic droit sur une courbe de croissance : ajouter un point à l'âge et à la valeur pointés, ou retirer le point visé.    */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    S = SV.Store,
    V = S.V,
    G = SV.Growth;
  const esc = SV.U.esc;
  const opts = (map, v) =>
    Object.entries(map)
      .map(([k, l]) => `<option value="${esc(k)}"${String(v) === k ? ' selected' : ''}>${esc(l)}</option>`)
      .join('');
  const num = v => (v === '' || v == null || !isFinite(+v) ? null : +v);
  const fmt = (v, k) =>
    v == null || !isFinite(v)
      ? '—'
      : (Math.round(v * Math.pow(10, k || 0)) / Math.pow(10, k || 0)).toString().replace('.', ',');
  const DELIVERY = {
    '': '—',
    vb: 'voie basse',
    instr: 'voie basse instrumentale',
    cesarPlan: 'césarienne programmée',
    cesarUrg: 'césarienne en urgence',
  };
  const YN = [
    ['no', 'non'],
    ['yes', 'oui'],
    ['', '?'],
  ];
  const pctTxt = p => (p == null ? '' : 'P' + (p < 0.01 ? '< 1' : p > 0.99 ? '> 99' : fmt(100 * p, 0)));
  // évolution du développement par domaine : flèches et couleurs des domaines (courbe, frise ; pastille + texte, jamais le texte en couleur)
  const DEV_ARROW = { up: '↗', catchup: '⇗', slow: '↘', flat: '→', down: '⇘' },
    DEV_COL = { gross: '#2f7fd1', fine: '#16a39a', lang: '#c8642a', social: '#9b5bd0', cog: '#7a8a1e' };
  const SHORT = { gross: 'motr. globale', fine: 'motr. fine', lang: 'langage', social: 'social', cog: 'cognition' },
    HELP = 'saisie : 18 (mois), 2 a 6 m, n = à l’âge, l / m / s / p = retard léger / modéré / sévère / profond';
  /** âge réel (mois) à une date partielle (aaaa → 1er juillet, aaaa-mm → le 15) ; null sans date de naissance */
  const devAgeAt = P => t => {
    const s = String(t || ''),
      a = s ? G.ageDays(P, /^\d{4}$/.test(s) ? s + '-07-01' : /^\d{4}-\d{2}$/.test(s) ? s + '-15' : s) : null;
    return a == null || a < 0 ? null : a / G.MONTH;
  };
  const zCls = z => (z == null ? '' : Math.abs(z) > 3 ? 'z3' : Math.abs(z) > 2 ? 'z2' : '');

  function ensure(C) {
    const B = C.birth || (C.birth = {}),
      D0 = { gaWeeks: '', gaDays: '', mode: '', weight: '', length: '', hc: '', apgar: '', neonatal: '', notes: '' }; // en place : les champs liés gardent leur objet
    for (const k in D0) if (B[k] == null) B[k] = D0[k];
    for (const k of ['infection', 'obstetric'])
      if (!C.birth[k] || typeof C.birth[k] !== 'object') C.birth[k] = { v: '', text: '' };
    C.milestones = C.milestones || {};
    C.devEvals = C.devEvals || [];
    C.anthro = C.anthro || [];
    if (C.devNotes == null) C.devNotes = '';
    return C;
  }
  /** naissance : centiles INTERGROWTH-21st des mesures, classement */
  function birthStats(P, B) {
    const ga = num(B.gaWeeks) != null ? 7 * +B.gaWeeks + (num(B.gaDays) || 0) : null,
      sex = P.sex === 'F' || P.sex === 'M' ? P.sex : null,
      out = { ga, sex };
    for (const [k, v, f] of [
      ['wt', num(B.weight), 1 / 1000],
      ['len', num(B.length), 1],
      ['hc', num(B.hc), 1],
    ])
      out[k] = v != null && ga != null && sex ? G.igP(k, sex, ga, v * f) : null;
    out.cls = out.wt != null ? G.sizeClass(out.wt) : '';
    out.hcCls =
      out.hc == null
        ? ''
        : out.hc < 0.03
          ? 'microcéphalie (< 3e centile)'
          : out.hc > 0.97
            ? 'macrocéphalie (> 97e centile)'
            : '';
    out.preterm = ga != null && ga < 259;
    out.term =
      ga == null
        ? ''
        : ga < 196
          ? 'grande prématurité extrême (< 28 SA)'
          : ga < 224
            ? 'grande prématurité (28–31 SA)'
            : ga < 259
              ? 'prématurité (32–36 SA)'
              : ga <= 293
                ? 'à terme'
                : 'post-terme (≥ 42 SA)';
    return out;
  }
  /** mesures datées : âge, IMC, z-scores OMS */
  /** taille adulte : dernière taille mesurée à 18 ans ou plus (cm), sinon null — poids adulte rapporté aux seuils de l'IMC */
  function adultHt(rows) {
    const r = rows.filter(x => x.h != null && x.d != null && x.d >= 18 * 365.25).sort((a, b) => b.d - a.d)[0];
    return r ? r.h : null;
  }
  function anthroRows(P, C) {
    const sex = P.sex === 'F' || P.sex === 'M' ? P.sex : null;
    return (C.anthro || [])
      .slice()
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
      .map(x => {
        const d = G.ageDays(P, x.date),
          w = num(x.weight),
          h = num(x.height),
          hc = num(x.hc),
          bmi = w != null && h ? w / Math.pow(h / 100, 2) : null;
        const z = k =>
          sex && d != null ? G.whoZ(k, sex, d, k === 'wt' ? w : k === 'ht' ? h : k === 'bmi' ? bmi : hc) : null;
        return {
          x,
          d,
          w,
          h,
          hc,
          bmi,
          z: {
            wt: w != null ? z('wt') : null,
            ht: h != null ? z('ht') : null,
            bmi: bmi != null ? z('bmi') : null,
            hc: hc != null ? z('hc') : null,
          },
        };
      });
  }

  /** redessin différé : un innerHTML pendant un « change » déclenché par la perte de focus (redessin en cours) échouerait */
  // … et le champ qui avait le focus (passage au champ suivant par Tab, clic) le retrouve dans le nouveau DOM
  function focusKey(el) {
    if (!el || !el.closest) return null;
    const host = el.closest('#devBirth, #devMs, #devAnthro');
    if (!host) return null;
    const attr = ['data-b', 'data-f', 'data-k', 'data-t'].find(a => el.hasAttribute(a));
    if (!attr) return null;
    const tr = el.closest('tr[data-id], tr[data-m], tr[data-yn]'),
      row = !tr
        ? ''
        : tr.dataset.id
          ? `tr[data-id="${tr.dataset.id}"] `
          : tr.dataset.m
            ? `tr[data-m="${tr.dataset.m}"] `
            : `tr[data-yn="${tr.dataset.yn}"] `;
    return `#${host.id} ${row}[${attr}${el.getAttribute(attr) ? `="${el.getAttribute(attr)}"` : ''}]`;
  }
  /** point écran → coordonnées du SVG (viewBox), malgré la mise à l'échelle */
  const svgPt = (svg, e) => {
    const m = svg.getScreenCTM && svg.getScreenCTM();
    if (!m) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(m.inverse());
  };
  const FIELD = { wt: 'weight', ht: 'height', hc: 'hc' },
    BFIELD = { wt: 'weight', ht: 'length', hc: 'hc' };
  const roundV = (ind, v) =>
    ind === 'wt'
      ? v < 10
        ? Math.round(v * 20) / 20
        : Math.round(v * 10) / 10
      : ind === 'ht'
        ? Math.round(v * 2) / 2
        : Math.round(v * 10) / 10;
  const isoDay = t => new Date(t).toISOString().slice(0, 10);
  const later = (app, fn) => {
    clearTimeout(app['_dv_' + fn]);
    app['_dv_' + fn] = setTimeout(() => {
      const a = document.activeElement,
        key = focusKey(a),
        sel = a && typeof a.selectionStart === 'number' ? a.selectionStart : null;
      app[fn]();
      if (key) {
        const n = document.querySelector(key);
        if (n && n !== a) {
          n.focus();
          try {
            if (sel != null && n.setSelectionRange) n.setSelectionRange(sel, sel);
          } catch (e) {
            /* champ numérique */
          }
        }
      }
    }, 0);
  };
  const M = {
    renderDevView(box) {
      const d = this.dossier,
        P = d.patient,
        C = ensure(P.clin || (P.clin = S.newClin())),
        B = C.birth;
      if (!C.examHistory || !Array.isArray(P.etiologies)) S.migrateClin(P);
      const ageD = G.ageDays(P, null),
        corr = G.correctedDays(P, { weeks: B.gaWeeks, days: B.gaDays }, null),
        preterm = num(B.gaWeeks) != null && +B.gaWeeks < 37 && ageD != null && ageD <= 730;
      box.innerHTML = `<div class="scr-inner wide"><div class="view-head"><h3>Développement et examen clinique</h3><span class="muted">${ageD != null ? `âge ${esc(G.fmtAge(ageD))}${preterm ? ` · âge corrigé ${esc(G.fmtAge(corr))} (né${P.sex === 'F' ? 'e' : ''} à ${esc(B.gaWeeks)}${B.gaDays ? '+' + esc(B.gaDays) : ''} SA)` : ''}` : 'année de naissance à renseigner (Synthèse) pour situer les mesures et les acquisitions'}${P.sex !== 'F' && P.sex !== 'M' ? ' · sexe à renseigner (courbes garçons / filles)' : ''}</span></div>
        <div class="hx-grid">
          <div class="hx-col"><div class="card" id="devBirthCard"><div class="card-h">Grossesse et naissance <span class="muted">lié aux antécédents (grossesse pathologique, complications périnatales)</span></div><div id="devBirth"></div></div></div>
          <div class="hx-col">
            <div class="card"><div class="card-h">Latéralité et dominance</div><div class="form grid2">
              <label>Latéralité manuelle <select data-p="handedness">${opts(V.handedness, P.handedness)}</select></label>
              <label title="Edinburgh Handedness Inventory : quotient de latéralité de −100 % (gaucher) à +100 % (droitier)">Edinburgh <span class="inrow"><input type="number" min="-100" max="100" step="5" data-c="edinburgh" value="${esc(C.edinburgh)}" placeholder="+80"> % <button class="mini-btn" id="devEhi" title="questionnaire d’Edinburgh (Oldfield 1971, 10 items) : le quotient est calculé ; il reste modifiable à la main">questionnaire…</button></span></label>
              <label title="test de pointage : nombre d’items réalisés de la main droite et de la main gauche">Test de pointage <span class="inrow"><input type="number" min="0" max="99" data-c="pointingR" value="${esc(C.pointingR)}" placeholder="D"> droite / <input type="number" min="0" max="99" data-c="pointingL" value="${esc(C.pointingL)}" placeholder="G"> gauche</span></label>
              <label>Œil directeur <select data-c="eye">${opts({ '': '—', R: 'droit', L: 'gauche' }, C.eye)}</select></label>
              <label class="span2">Gaucherie familiale <input data-c="familyLeftHanded" value="${esc(C.familyLeftHanded)}" placeholder="non / oui (qui)"></label>
              <label class="span2">Dominance du langage <span class="inrow"><select data-p="dominant">${opts(V.dominance, P.dominant)}</select><select data-p="dominanceMethod">${opts(V.dominanceMethod, P.dominanceMethod)}</select></span></label></div></div>
            <div class="card"><div class="card-h">Examen neurologique <span class="muted">daté : l’examen peut évoluer (année seule acceptée)</span><span class="spacer"></span><button class="mini-btn" data-addh="examHistory">+ ligne</button></div><table class="aed dated" data-h="examHistory"></table></div>
            <div class="card"><div class="card-h">Développement actuel <span class="muted">scolarité, aides, rééducations</span><span class="spacer"></span><label class="muted small dev-upd" title="date de l’information (mise à jour à chaque modification ; modifiable, par ex. pour reprendre un compte rendu plus ancien)">à jour au <input class="dev-date" value="${esc(S.fmtPartial(C.devNotesDate || ''))}" placeholder="mm/aaaa"></label></div>
              <div class="form"><textarea class="grow" rows="3" data-c="devNotes" placeholder="scolarité, aides (AESH, SESSAD, IME), rééducations (orthophonie, psychomotricité, kinésithérapie), régression éventuelle…">${esc(C.devNotes)}</textarea></div></div>
          </div>
        </div>
        <div class="card hx-wide" id="devTrackCard"><div class="card-h">Développement psychomoteur <span class="muted">une colonne par évaluation datée (consultation, bilan, échelle) ; par domaine, un âge de développement ou un niveau — l’évolution se calcule d’une évaluation à la suivante, corrigeable d’un clic</span></div><div id="devTrack"></div>
          <details class="dv-ms" id="devMsCard"${this.ui.devMsOpen ? ' open' : ''}><summary>Étapes du développement (détail facultatif) <span class="muted" id="devMsSum"></span></summary><div class="muted small dv-ms-h">âge d’acquisition quand on le connaît, sinon « acquis, âge ? » (constaté) ou « non acquis » ; fenêtres de l’OMS (1er–99e centile) et repères du CDC (âge où 75 % des enfants l’ont acquise) ; les étapes renseignées s’ajoutent à la courbe (◆, △) et entrent dans le calcul de l’évolution, à l’âge où elles ont été acquises : une étape tardive (marche seule à 18 mois) donne l’âge de développement de l’étape (12 mois) à cet âge-là</div><div id="devMs"></div></details></div>
        <div class="card hx-wide" id="devAnthroCard"><div class="card-h">Mesures <span class="muted">poids, taille, périmètre crânien (IMC calculé) ; courbes de l’OMS ${P.sex === 'F' ? 'filles' : P.sex === 'M' ? 'garçons' : '(sexe à renseigner)'}</span><span class="spacer"></span><button class="mini-btn primary" id="devAnthroAdd">+ mesure</button></div><div id="devAnthro"></div></div></div>`;
      this._hxBind(box, P, C);
      this._hxDated(box, C);
      // date de l'information « développement actuel » : mise à jour à la saisie, sauf si on l'a fixée dans cette vue
      const dd = box.querySelector('.dev-date'),
        dn = box.querySelector('[data-c=devNotes]');
      let fixed = false;
      dd.onchange = () => {
        this.edit({ kind: 'patient', text: 'développement' }, () => {
          C.devNotesDate = SV.Clinical.parsePartial(dd.value);
        });
        dd.value = S.fmtPartial(C.devNotesDate);
        fixed = true;
      };
      dn.addEventListener('input', () => {
        if (fixed) return;
        const t = S.today().slice(0, 7);
        if (C.devNotesDate !== t) {
          this.edit({}, () => {
            C.devNotesDate = t;
          });
          dd.value = S.fmtPartial(t);
        }
      });
      $('devEhi').onclick = () => this.edinburghDialog(() => this.renderDevView(box));
      this.renderDevBirth();
      this.renderDevMilestones();
      this.renderDevAnthro();
      this.renderDevTrack();
      $('devMsCard').ontoggle = e => (this.ui.devMsOpen = e.currentTarget.open);
      $('devAnthroAdd').onclick = () => {
        this.edit({ kind: 'patient', text: 'mesures' }, () =>
          C.anthro.push({ id: S.uid('W'), date: S.today(), weight: '', height: '', hc: '', note: '' })
        );
        this.renderDevAnthro(true);
      };
      if (this.ui.devFocus === 'birth') {
        this.ui.devFocus = null;
        const c = $('devBirthCard');
        if (c) {
          c.scrollIntoView({ block: 'start' });
          c.classList.add('flash');
          setTimeout(() => c.classList.remove('flash'), 1600);
        }
      }
    },
    /** questionnaire d'Edinburgh (Oldfield, Neuropsychologia 1971 ; 10 items, traduction française non validée) : « ++ » si
     *  l'autre main ne serait jamais utilisée, « + » sinon, « + » des deux côtés si indifférent ; QL = 100 × (D − G) / (D + G).
     *  Classement au seuil conventionnel de ±40 (Oldfield n'en donne pas) ; pied et œil facultatifs, hors quotient. */
    edinburghDialog(after) {
      const C = this.dossier.patient.clin,
        P = this.dossier.patient,
        ed = fn => this.edit({ kind: 'patient', text: 'Edinburgh' }, fn),
        E = C.ehi || ed(() => (C.ehi = { items: {} })),
        it = E.items;
      const ITEMS = [
        ['write', 'Écrire'],
        ['draw', 'Dessiner'],
        ['throw', 'Lancer'],
        ['scissors', 'Ciseaux'],
        ['tooth', 'Brosse à dents'],
        ['knife', 'Couteau (sans fourchette)'],
        ['spoon', 'Cuillère'],
        ['broom', 'Balai (main supérieure)'],
        ['match', 'Craquer une allumette (main tenant l’allumette)'],
        ['box', 'Ouvrir une boîte (main tenant le couvercle)'],
      ];
      const R = [
          ['L2', '++ G'],
          ['L1', '+ G'],
          ['B', 'les deux'],
          ['R1', '+ D'],
          ['R2', '++ D'],
        ],
        PTS = { L2: [2, 0], L1: [1, 0], B: [1, 1], R1: [0, 1], R2: [0, 2] };
      const score = () => {
        let l = 0,
          r = 0,
          n = 0;
        for (const [k] of ITEMS) {
          const v = PTS[it[k]];
          if (v) {
            l += v[0];
            r += v[1];
            n++;
          }
        }
        return n && l + r ? { lq: Math.round((100 * (r - l)) / (r + l)), n } : null;
      };
      const cls = lq => (lq > 40 ? ['R', 'droitier'] : lq < -40 ? ['L', 'gaucher'] : ['A', 'ambidextre (mixte)']);
      const m = document.createElement('div');
      m.className = 'modal';
      const card = document.createElement('div');
      card.className = 'modal-card ehi';
      m.appendChild(card);
      document.body.appendChild(m);
      const draw = () => {
        const sc = score();
        card.innerHTML = `<div class="modal-head"><span>Questionnaire d’Edinburgh — latéralité manuelle</span><button class="close">✕</button></div>
          <div class="help"><p class="muted small">Pour chaque activité, la main préférée : « ++ » si l’autre ne serait jamais utilisée, « + » sinon ; « les deux » si indifférent ; rien si jamais fait. Traduction non validée de l’Edinburgh Handedness Inventory (Oldfield, 1971).</p>
          <table class="ehi-t">${ITEMS.map(([k, l]) => `<tr data-k="${k}"><td>${esc(l)}</td><td><span class="seg">${R.map(([v, t]) => `<button data-v="${v}" class="${it[k] === v ? 'on' : ''}">${t}</button>`).join('')}</span></td></tr>`).join('')}
            <tr class="opt"><td>Pied (pour shooter) <span class="muted small">facultatif</span></td><td><span class="seg" data-o="foot">${[
              ['L', 'gauche'],
              ['B', 'les deux'],
              ['R', 'droit'],
            ]
              .map(([v, t]) => `<button data-v="${v}" class="${E.foot === v ? 'on' : ''}">${t}</button>`)
              .join('')}</span></td></tr>
            <tr class="opt"><td>Œil (pour viser) <span class="muted small">facultatif</span></td><td><span class="seg" data-o="eye">${[
              ['L', 'gauche'],
              ['R', 'droit'],
            ]
              .map(([v, t]) => `<button data-v="${v}" class="${(E.eye || C.eye) === v ? 'on' : ''}">${t}</button>`)
              .join('')}</span></td></tr></table>
          <div class="ehi-res">${sc ? `Quotient de latéralité <b>${sc.lq > 0 ? '+' : ''}${sc.lq}</b> — ${cls(sc.lq)[1]} <span class="muted small">(${sc.n} / 10 items ; seuil conventionnel ±40)</span>` : '<span class="muted">Répondre aux items pour calculer le quotient.</span>'}</div></div>
          <div class="modal-foot"><button class="primary ok"${sc ? '' : ' disabled'}>Reporter dans le dossier</button><button class="cancel">Fermer</button></div>`;
        card.querySelectorAll('tr[data-k] [data-v]').forEach(
          b =>
            (b.onclick = () => {
              const k = b.closest('tr').dataset.k;
              ed(() => {
                it[k] = it[k] === b.dataset.v ? '' : b.dataset.v;
              });
              draw();
            })
        );
        card.querySelectorAll('[data-o] [data-v]').forEach(
          b =>
            (b.onclick = () => {
              const k = b.closest('[data-o]').dataset.o;
              ed(() => {
                E[k] = E[k] === b.dataset.v ? '' : b.dataset.v;
              });
              draw();
            })
        );
        card.querySelector('.close').onclick = card.querySelector('.cancel').onclick = () => m.remove();
        card.querySelector('.ok').onclick = () => {
          const sc2 = score();
          if (!sc2) return;
          this.edit({ kind: 'patient', text: 'Edinburgh ' + sc2.lq }, () => {
            C.edinburgh = sc2.lq;
            E.lq = sc2.lq;
            E.at = S.today();
            if (E.eye) C.eye = E.eye;
            if (!P.handedness) P.handedness = cls(sc2.lq)[0];
          });
          m.remove();
          if (after) after();
        };
      };
      draw();
    },
    renderDevBirth() {
      const host = $('devBirth');
      if (!host) return;
      const d = this.dossier,
        P = d.patient,
        C = ensure(P.clin),
        B = C.birth,
        A = C.antecedents,
        st = birthStats(P, B);
      const yn = (key, obj, lab, ph) =>
        `<tr data-yn="${key}"><td>${esc(lab)}</td><td><span class="seg yn">${YN.map(([v, t]) => `<button data-v="${v}" class="${(obj.v || '') === v ? 'on ' + (v || 'u') : ''}">${t}</button>`).join('')}</span></td><td><input class="inline" data-t value="${esc(obj.text || '')}" placeholder="${esc(ph)}"></td></tr>`;
      const meas = (k, f, lab, unit, ph) => {
        const p = st[k];
        return `<label>${lab} <span class="inrow"><input type="number" step="any" min="0" data-b="${f}" value="${esc(B[f])}" placeholder="${ph}"> ${unit}${p != null ? ` <span class="badge ${p < 0.03 || p > 0.97 ? 'warn' : p < 0.1 || p > 0.9 ? 'mid' : ''}" title="INTERGROWTH-21st, ${P.sex === 'F' ? 'filles' : 'garçons'}, ${st.ga ? Math.floor(st.ga / 7) + '+' + (st.ga % 7) : ''} SA">${pctTxt(p)}</span>` : ''}</span></label>`;
      };
      host.innerHTML = `<table class="ant">${yn('pregnancy', A.pregnancy, 'Grossesse pathologique', 'HTA, diabète, toxiques, traitements, retard de croissance…')}${yn('infection', B.infection, 'Infection materno-fœtale', 'CMV, toxoplasmose, chorioamniotite, streptocoque B…')}${yn('obstetric', B.obstetric, 'Complications obstétricales', 'souffrance fœtale, hémorragie, dystocie, circulaire…')}${yn('perinatal', A.perinatal, 'Complications périnatales, néonatales', 'réanimation, détresse respiratoire, convulsions néonatales, ictère…')}</table>
        <div class="form grid2" style="margin-top:8px">
          <label>Terme <span class="inrow"><input type="number" min="22" max="44" data-b="gaWeeks" value="${esc(B.gaWeeks)}" placeholder="SA"> + <input type="number" min="0" max="6" data-b="gaDays" value="${esc(B.gaDays)}" placeholder="j"> SA</span></label>
          <label>Accouchement <select data-b="mode">${opts(DELIVERY, B.mode)}</select></label>
          ${meas('wt', 'weight', 'Poids', 'g', '3300')}${meas('len', 'length', 'Taille', 'cm', '50')}${meas('hc', 'hc', 'PC', 'cm', '34')}
          <label>Apgar <input data-b="apgar" value="${esc(B.apgar)}" placeholder="ex. 8 / 10 / 10"></label>
          <label class="span2">Période néonatale, remarques <textarea class="grow" rows="2" data-b="notes" placeholder="séjour en néonatalogie, alimentation, sortie…">${esc(B.notes)}</textarea></label></div>
        ${st.ga != null ? `<div class="dev-birthsum"><b>${esc(st.term)}</b>${st.cls ? ' · ' + esc(st.cls) : ''}${st.hcCls ? ' · <span class="warn">' + esc(st.hcCls) + '</span>' : ''}${!st.sex ? ' · <span class="muted">sexe à renseigner pour les centiles</span>' : ''}</div>` : '<div class="hint">Terme (SA) et sexe : poids, taille et PC de naissance situés sur les courbes INTERGROWTH-21st (24 à 42 SA).</div>'}
        ${
          st.ga != null && st.sex
            ? `<div class="dev-igcharts">${[
                ['wt', num(B.weight) != null ? +B.weight / 1000 : null],
                ['len', num(B.length)],
                ['hc', num(B.hc)],
              ]
                .map(
                  ([k, y]) =>
                    `<figure><figcaption>${esc(G.IGV[k].fr)} de naissance</figcaption>${G.igChart(k, st.sex, st.ga, y, { w: 236, h: 170 })}</figure>`
                )
                .join('')}</div>`
            : ''
        }`;
      SV.Clinical.growAll(host);
      const ed = fn => this.edit({ kind: 'patient', text: 'naissance' }, fn);
      host.querySelectorAll('tr[data-yn]').forEach(tr => {
        const k = tr.dataset.yn,
          obj = k === 'pregnancy' || k === 'perinatal' ? A[k] || ed(() => (A[k] = { v: '', text: '' })) : B[k];
        const sync = () => {
          tr.querySelectorAll('[data-v]').forEach(
            x => (x.className = x.dataset.v === (obj.v || '') ? 'on ' + (x.dataset.v || 'u') : '')
          );
        };
        tr.querySelectorAll('[data-v]').forEach(
          b =>
            (b.onclick = () => {
              let again = false;
              ed(() => {
                obj.v = b.dataset.v;
                if ((k === 'infection' || k === 'obstetric') && obj.v === 'yes' && A.pregnancy && !A.pregnancy.v) {
                  A.pregnancy.v = 'yes';
                  again = true;
                }
              });
              sync();
              if (again) later(this, 'renderDevBirth');
            })
        );
        tr.querySelector('[data-t]').oninput = e => {
          ed(() => {
            obj.text = e.target.value;
            if (obj.text && !obj.v) obj.v = 'yes';
          });
          sync();
        };
      });
      host.querySelectorAll('[data-b]').forEach(el => {
        const k = el.dataset.b;
        el[el.tagName === 'SELECT' ? 'onchange' : 'oninput'] = () =>
          ed(() => {
            B[k] = el.value;
          });
        if (el.type === 'number' || el.tagName === 'SELECT')
          el.addEventListener('change', () => {
            // prématurité : complication périnatale répondue « oui » si rien n'était répondu
            if (k === 'gaWeeks' && num(B.gaWeeks) != null && +B.gaWeeks < 37 && A.perinatal && !A.perinatal.v)
              ed(() => {
                A.perinatal.v = 'yes';
                if (!A.perinatal.text) A.perinatal.text = 'prématurité (' + B.gaWeeks + ' SA)';
              });
            later(this, 'renderDevBirth');
            if (k === 'gaWeeks' || k === 'gaDays') later(this, 'renderDevMilestones');
          });
      });
    },
    /** développement psychomoteur, revu de zéro (retour du 15 déc. au soir) : une seule représentation — une colonne par
     *  évaluation datée (consultation, bilan, échelle), une ligne par grand domaine ; une case = un âge de développement
     *  (« 18 », « 2 a 6 m ») ou un niveau (n = à l'âge, l / m / s / p = retard léger / modéré / sévère / profond), saisi au
     *  clavier ; l'évolution d'une évaluation à la suivante est calculée (S.devAssess : progresse, rattrape, ralentit, stagne,
     *  régresse), corrigeable d'un clic ; dernière colonne : le jugement du domaine (S.devSummary). Ligne « Nouvelle
     *  évaluation » pour reprendre vite un dossier ancien (Entrée = ajoutée, la ligne reste prête pour la suivante).
     *  À côté : une courbe âge de développement / âge réel, tous domaines (diagonale = à l'âge, repères QD 70 et 50 %). */
    renderDevTrack() {
      const box = $('devTrack');
      if (!box) return;
      const d = this.dossier,
        P = d.patient,
        C = ensure(P.clin),
        ageAt = devAgeAt(P),
        L = (C.devTrack || []).slice().sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999'))),
        T = S.devAssess(C, ageAt),
        SUM = S.devSummary(C, ageAt),
        DOMS = Object.entries(V.devDomains),
        ui = this.ui,
        add = (ui.devAdd = ui.devAdd || { source: 'consult' });
      const ptOf = (id, k) => (T[k] || []).find(p => p.id === id) || null;
      const trendChip = (x, k) => {
        const p = ptOf(x.id, k);
        if (!p || !p.trend) return '';
        const tip = `${V.devDomains[k]} — ${S.fmtPartial(x.date) || 'sans date'} : ${V.devTrend[p.trend]}${p.manual ? ` (corrigée ; calculée : ${p.calc ? V.devTrend[p.calc] : 'rien'})` : ' (calculée d’après l’évaluation précédente)'} — clic : corriger`;
        return `<button class="dv-tr dv-${p.trend}${p.manual ? ' dv-man' : ''}" data-tr="${x.id}" data-k="${k}" title="${esc(tip)}">${DEV_ARROW[p.trend] || ''} ${esc(V.devTrend[p.trend])}</button>`;
      };
      const cell = (x, k) => {
        const c = x.dom[k],
          p = ptOf(x.id, k),
          dq = p && p.dq != null && p.x != null && c && c.age != null ? ` · QD ${Math.round(100 * p.dq)} %` : '';
        return `<td class="dv-c"><input class="dv-in${c && c.level ? ' dv-lvl-' + c.level : ''}" data-id="${x.id}" data-k="${k}" value="${esc(S.devCellText(c, true))}" placeholder="·" title="${esc(V.devDomains[k] + ' — ' + (S.fmtPartial(x.date) || 'sans date') + dq + ' · ' + HELP)}" spellcheck="false">${trendChip(x, k)}</td>`;
      };
      const head = x => {
        const ax = ageAt(x.date);
        return `<th class="dv-col" data-id="${x.id}"><input class="dv-date" data-f="date" value="${esc(S.fmtPartial(x.date || ''))}" placeholder="mm/aaaa" title="date de l’évaluation (année, mois/année ou date)"><div class="dv-colm">${ax != null ? `<span class="muted small">${esc(G.fmtAge(ax * G.MONTH))}</span>` : ''}${x.source ? ` <span class="dv-src">${esc(V.devSource[x.source])}</span>` : ''}</div><span class="dv-colb"><button class="mini-btn${x.note ? ' on' : ''}" data-edit="${x.id}" title="${esc((x.note ? 'remarque : ' + x.note + ' — ' : '') + 'modifier l’évaluation : date, nature, cotation de chaque domaine, remarque')}">✎ modifier</button><b class="x" data-rm="${x.id}" title="retirer cette évaluation (corbeille du dossier)">✕</b></span></th>`;
      };
      const addRow = `<div class="dv-add"><b>Nouvelle évaluation</b><input class="dv-a-date" data-a="date" value="${esc(add.date || '')}" placeholder="mm/aaaa" title="date (année, mois/année ou date)"><select data-a="source">${opts(V.devSource, add.source || '')}</select>${DOMS.map(([k, l]) => `<label class="dv-a-dom" title="${esc(l + ' · ' + HELP)}"><i style="background:${DEV_COL[k]}"></i>${esc(SHORT[k] || l)}<input data-a="${k}" placeholder="·" spellcheck="false"></label>`).join('')}<label class="dv-a-dom" title="valeur des domaines laissés vides"><i></i>tous<input data-a="all" placeholder="·" spellcheck="false"></label><input class="dv-a-note" data-a="note" placeholder="remarque (échelle, contexte)"><button class="mini-btn primary" data-a="add">Ajouter</button>${L.length ? '<button class="mini-btn" data-a="prev" title="reprendre les valeurs de la dernière évaluation (à modifier)">reprendre la dernière</button>' : ''}</div><div class="muted small dv-help">${esc(HELP)} · Entrée : évaluation ajoutée, la ligne reste prête pour la suivante.</div>`;
      const table = L.length
        ? `<div class="dv-wrap"><table class="dv-tbl"><thead><tr><th class="dv-dom">domaine · évolution</th>${L.map(head).join('')}</tr></thead><tbody>${DOMS.map(
            ([k, l]) =>
              `<tr data-k="${k}"><th class="dv-dom"><i style="background:${DEV_COL[k]}"></i>${esc(l)}${SUM[k] && SUM[k].text ? `<div class="dv-sum${SUM[k].trend ? ' dv-' + SUM[k].trend : ''}${SUM[k].manual ? ' dv-man' : ''}" title="évolution d’ensemble du domaine (calculée sur les évaluations datées)">${esc(SUM[k].text)}</div>` : ''}</th>${L.map(x => cell(x, k)).join('')}</tr>`
          ).join('')}</tbody></table></div>`
        : '<div class="hint dv-empty">Aucune évaluation datée. Une ligne par consultation ou bilan, de la plus ancienne à la plus récente : la date, puis par domaine l’âge de développement ou le niveau ; l’évolution se calcule seule.</div>';
      box.innerHTML = `${addRow}<div class="dv-body"><div class="dv-left">${table}</div><div class="dv-right">${this.devTrackPlot(P)}</div></div>`;
      /* les évaluations les plus récentes restent visibles : le tableau défile vers la droite, la colonne des domaines reste en place */
      const wrap = box.querySelector('.dv-wrap');
      if (wrap) wrap.scrollLeft = wrap.scrollWidth;
      const ms = $('devMsSum');
      if (ms) {
        const acq = C.milestones || {},
          n = G.MILESTONES.filter(
            m => acq[m.k] && ((acq[m.k].months !== '' && acq[m.k].months != null) || acq[m.k].no || acq[m.k].seen)
          ).length;
        ms.textContent = n ? `— ${n} sur ${G.MILESTONES.length} renseignées` : '— facultatif';
      }
      const ed = fn => this.edit({ kind: 'patient', text: 'développement' }, fn),
        redraw = () => later(this, 'renderDevTrack'),
        byId = id => C.devTrack.find(y => y.id === id);
      // ligne « Nouvelle évaluation »
      const A = sel => box.querySelector(`.dv-add [data-a="${sel}"]`);
      A('date').oninput = () => (add.date = A('date').value);
      A('source').onchange = () => (add.source = A('source').value);
      const doAdd = () => {
        const date = SV.Clinical.parsePartial(A('date').value),
          all = A('all').value,
          dom = {};
        let bad = !/^\d{4}(-\d{2}){0,2}$/.test(date);
        A('date').classList.toggle('bad', bad);
        if (S.devParseCell(all) === undefined) {
          A('all').classList.add('bad');
          bad = true;
        }
        for (const [k] of DOMS) {
          const v = A(k).value.trim() || all;
          const ok = S.devParseCell(v) !== undefined;
          A(k).classList.toggle('bad', !ok);
          if (!ok) bad = true;
          else if (v.trim()) dom[k] = v;
        }
        if (bad) return;
        ed(() => S.addDevPoint(C, { date, source: A('source').value, note: A('note').value.trim(), dom }));
        add.date = '';
        this.renderDevTrack();
        const n = box.querySelector('.dv-add [data-a="date"]');
        if (n) n.focus();
      };
      A('add').onclick = doAdd;
      box.querySelectorAll('.dv-add input').forEach(
        i =>
          (i.onkeydown = e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              doAdd();
            }
          })
      );
      const prev = A('prev');
      if (prev)
        prev.onclick = () => {
          const x = L[L.length - 1];
          for (const [k] of DOMS) A(k).value = S.devCellText(x.dom[k], true);
          A(DOMS[0][0]).focus();
        };
      // cases : saisie au clavier, enregistrée au changement
      box.querySelectorAll('.dv-in').forEach(i => {
        i.onchange = () => {
          const x = byId(i.dataset.id);
          if (!x) return;
          if (S.devParseCell(i.value) === undefined) {
            i.classList.add('bad');
            return;
          }
          ed(() => S.setDevCell(x, i.dataset.k, 'text', i.value));
          redraw();
        };
        i.onkeydown = e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            i.blur();
          }
        };
      });
      // évolution corrigée (ou rendue au calcul)
      box.querySelectorAll('[data-tr]').forEach(
        b =>
          (b.onclick = e => {
            const x = byId(b.dataset.tr),
              k = b.dataset.k,
              p = ptOf(x.id, k);
            const set = t => {
              ed(() => S.setDevCell(x, k, 'trend', t));
              this.renderDevTrack();
            };
            const r = b.getBoundingClientRect();
            this.popupMenu(
              [
                { head: `${V.devDomains[k]} — ${S.fmtPartial(x.date) || 'sans date'}` },
                {
                  label: `Calculée : ${p && p.calc ? V.devTrend[p.calc] : 'rien'}${p && p.manual ? '' : ' ✓'}`,
                  run: () => set(''),
                },
                { sep: true },
                ...Object.entries(V.devTrend)
                  .filter(([t]) => t)
                  .map(([t, l]) => ({
                    label: `${DEV_ARROW[t]} ${l}${p && p.manual && p.trend === t ? ' ✓' : ''}`,
                    run: () => set(t),
                  })),
              ],
              r.left,
              r.bottom + 2
            );
            e.stopPropagation();
          })
      );
      box.querySelectorAll('th.dv-col[data-id]').forEach(th => {
        const x = byId(th.dataset.id),
          di = th.querySelector('[data-f=date]');
        di.onchange = () => {
          const v = SV.Clinical.parsePartial(di.value);
          if (!/^\d{4}(-\d{2}){0,2}$/.test(v)) {
            di.classList.add('bad');
            return;
          }
          ed(() => (x.date = v));
          redraw();
        };
      });
      box.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => this.devEvalDialog(byId(b.dataset.edit))));
      box.querySelectorAll('[data-rm]').forEach(
        b =>
          (b.onclick = async () => {
            const x = byId(b.dataset.rm);
            const ok = await SV.Dialog.ask(
              `Retirer l’évaluation du ${S.fmtPartial(x.date) || '(sans date)'} ? Elle va dans la corbeille du dossier.`
            );
            if (!ok) return;
            ed(() =>
              S.discard(d, {
                kind: 'devEval',
                label: 'évaluation du développement ' + (S.fmtPartial(x.date) || ''),
                list: 'patient.clin.devTrack',
                item: x,
              })
            );
            this.renderDevTrack();
          })
      );
      box.querySelectorAll('[data-hide]').forEach(
        b =>
          (b.onclick = () => {
            const H = (ui.devHide = ui.devHide || {});
            H[b.dataset.hide] = !H[b.dataset.hide];
            this.renderDevTrack();
          })
      );
      this._devMarksBind(box);
    },
    /** retour du 16 déc. : une évaluation se modifie entièrement — date, nature, cotation de chaque domaine, remarque */
    devEvalDialog(x) {
      if (!x) return;
      const DOMS = Object.entries(V.devDomains);
      const m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="modal-card dv-edit"><div class="modal-head"><span>Évaluation du développement</span><button class="close">✕</button></div>
        <div class="help"><div class="form grid2">
          <label>Date <input data-e="date" value="${esc(x.date || '')}"></label>
          <label>Nature <select data-e="source">${opts(V.devSource, x.source || '')}</select></label>
          ${DOMS.map(([k, l]) => `<label><span><i class="dv-dot" style="background:${DEV_COL[k]}"></i>${esc(l)}</span><input data-e="${k}" value="${esc(S.devCellText(x.dom[k], true))}" placeholder="·" spellcheck="false" title="${esc(HELP)}"></label>`).join('')}
          <label class="span2">Remarque <textarea class="grow" rows="2" data-e="note" placeholder="échelle utilisée, contexte, traitement">${esc(x.note || '')}</textarea></label>
        </div><div class="muted small">${esc(HELP)}</div></div>
        <div class="modal-foot"><button class="primary ok">Enregistrer</button><button class="cancel">Annuler</button></div></div>`;
      document.body.appendChild(m);
      const E = k => m.querySelector(`[data-e="${k}"]`),
        di = E('date'),
        dw = SV.DateField ? SV.DateField.upgrade(di, null, null, {}) : null;
      const close = () => m.remove();
      m.querySelector('.close').onclick = m.querySelector('.cancel').onclick = close;
      m.querySelector('.ok').onclick = () => {
        const date = dw ? dw.get().value.slice(0, 10) : SV.Clinical.parsePartial(di.value);
        let bad = !/^\d{4}(-\d{2}){0,2}$/.test(date || '');
        const dt = m.querySelector('.dtf-t') || di;
        dt.classList.toggle('bad', bad);
        for (const [k] of DOMS) {
          const ok = S.devParseCell(E(k).value) !== undefined;
          E(k).classList.toggle('bad', !ok);
          if (!ok) bad = true;
        }
        if (bad) return;
        this.edit({ kind: 'patient', text: 'développement' }, () => {
          x.date = date;
          x.source = E('source').value in V.devSource ? E('source').value : '';
          x.note = E('note').value.trim();
          for (const [k] of DOMS) S.setDevCell(x, k, 'text', E(k).value);
        });
        close();
        this.renderDevTrack();
        if ($('devAnthro')) this.renderDevAnthro();
      };
      const f = m.querySelector('.dtf-t') || di;
      if (f) f.focus();
    },
    /** repère (nouveau : m = null) : libellé et « quand » (un temps ou une période) ; o.when : valeur proposée */
    devMarkDialog(mk, o) {
      o = o || {};
      const C = this.dossier.patient.clin;
      const md = document.createElement('div');
      md.className = 'modal';
      md.innerHTML = `<div class="modal-card dv-mkdlg"><div class="modal-head"><span>${mk ? 'Repère de la courbe' : 'Nouveau repère sur la courbe'}</span><button class="close">✕</button></div>
        <div class="help"><div class="form">
          <label>Commentaire <input data-k="label" value="${esc(mk ? mk.label : '')}" placeholder="ex. premières crises, corticothérapie, arrêt d’un traitement"></label>
          <label>Quand <input data-k="when" value="${esc(mk ? S.devMarkWhen(mk, true) : o.when || '')}" placeholder="3 a · 18 m · 11/2025 · 5 a – 8 a · 11/2025 – 03/2026"></label>
          <div class="muted small">Un temps (trait vertical) ou une période (barre) : un âge (« 3 a », « 2 a 6 m », « 18 m ») ou une date (« 11/2025 », « 2025 ») ; deux bornes séparées par « – » ou « à » pour une période.</div>
        </div></div>
        <div class="modal-foot">${mk ? '<button class="danger rm">Retirer</button><span class="spacer"></span>' : ''}<button class="primary ok">${mk ? 'Enregistrer' : 'Ajouter'}</button><button class="cancel">Annuler</button></div></div>`;
      document.body.appendChild(md);
      const L = md.querySelector('[data-k=label]'),
        W = md.querySelector('[data-k=when]'),
        close = () => md.remove(),
        redraw = () => {
          this.renderDevTrack();
          if ($('devAnthro')) this.renderDevAnthro();
        };
      md.querySelector('.close').onclick = md.querySelector('.cancel').onclick = close;
      const ok = () => {
        const w = S.parseDevWhen(W.value);
        W.classList.toggle('bad', !w);
        if (!w) return;
        this.edit({ kind: 'patient', text: 'repère du développement' }, () => {
          if (mk) S.setDevMark(mk, { label: L.value, when: W.value });
          else S.addDevMark(C, Object.assign({ label: L.value.trim() }, w));
        });
        close();
        redraw();
      };
      md.querySelector('.ok').onclick = ok;
      [L, W].forEach(
        i =>
          (i.onkeydown = e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              ok();
            }
          })
      );
      const rm = md.querySelector('.rm');
      if (rm)
        rm.onclick = () => {
          this.devMarkRemove(mk);
          close();
        };
      L.focus();
    },
    devMarkRemove(mk) {
      const d = this.dossier;
      this.edit({ kind: 'patient', text: 'repère du développement' }, () =>
        S.discard(d, {
          kind: 'devMark',
          label: 'repère « ' + (mk.label || 'sans titre') + ' »',
          list: 'patient.clin.devMarks',
          item: mk,
        })
      );
      this.renderDevTrack();
      if ($('devAnthro')) this.renderDevAnthro();
    },
    /** repères de la courbe du développement : liste (clic = modifier, ✕ = corbeille), « + repère », sur la courbe glisser
     *  = déplacer, clic = modifier, clic droit = menu ; clic droit ailleurs sur la courbe = repère à cet âge */
    _devMarksBind(box) {
      const C = this.dossier.patient.clin,
        byId = id => (C.devMarks || []).find(z => z.id === id);
      box.querySelectorAll('[data-mkc]').forEach(
        c =>
          (c.onclick = e => {
            if (e.target.closest('[data-mkrm]')) return;
            this.devMarkDialog(byId(c.dataset.mkc));
          })
      );
      box.querySelectorAll('[data-mkrm]').forEach(
        b =>
          (b.onclick = e => {
            e.stopPropagation();
            const mk = byId(b.dataset.mkrm);
            if (mk) this.devMarkRemove(mk);
          })
      );
      const add = box.querySelector('[data-mkadd]');
      if (add) add.onclick = () => this.devMarkDialog(null);
      const sv = box.querySelector('svg.dv-chart');
      if (!sv || !sv.dataset.xmax) return;
      const D = sv.dataset,
        l = +D.l,
        r = +D.r,
        xmax = +D.xmax,
        toM = px => ((px - l) / (r - l)) * xmax;
      sv.oncontextmenu = e => {
        const g = e.target.closest && e.target.closest('[data-mk]'),
          p = svgPt(sv, e);
        if (!p) return;
        e.preventDefault();
        if (g) {
          const mk = byId(g.dataset.mk);
          if (!mk) return;
          this.popupMenu(
            [
              { head: (mk.label || 'repère') + ' — ' + S.devMarkWhen(mk) },
              { label: 'Modifier…', run: () => this.devMarkDialog(mk) },
              { label: 'Retirer', danger: true, run: () => this.devMarkRemove(mk) },
            ],
            e.clientX,
            e.clientY
          );
          return;
        }
        const mo = Math.max(0, Math.round(toM(p.x) * 2) / 2);
        if (p.x < l || p.x > r) return;
        const t = mo >= 24 ? S.devAgeText(Math.round(mo)).replace(/ ans?/, ' a').replace(/ mois/, ' m') : mo + ' m';
        this.popupMenu(
          [
            { head: 'à ' + S.devAgeText(mo) },
            { label: `Ajouter un repère à ${S.devAgeText(mo)}…`, run: () => this.devMarkDialog(null, { when: t }) },
          ],
          e.clientX,
          e.clientY
        );
      };
      // glisser un repère : il suit la souris, enregistré au lâcher ; sans déplacement : clic = modifier
      sv.querySelectorAll('[data-mk]').forEach(g => {
        g.onpointerdown = e => {
          if (e.button !== 0) return;
          const mk = byId(g.dataset.mk);
          if (!mk) return;
          const p0 = svgPt(sv, e);
          if (!p0) return;
          e.preventDefault();
          let dx = 0;
          g.setPointerCapture && g.setPointerCapture(e.pointerId);
          g.classList.add('drag');
          g.onpointermove = ev => {
            const p = svgPt(sv, ev);
            if (!p) return;
            dx = p.x - p0.x;
            g.setAttribute('transform', `translate(${dx} 0)`);
          };
          g.onpointerup = () => {
            g.onpointermove = g.onpointerup = null;
            g.classList.remove('drag');
            const dm = toM(l + dx) - toM(l);
            if (Math.abs(dx) < 3) {
              g.removeAttribute('transform');
              this.devMarkDialog(mk);
              return;
            }
            this.edit({ kind: 'patient', text: 'repère du développement' }, () => S.shiftDevMark(mk, dm));
            this.renderDevTrack();
            if ($('devAnthro')) this.renderDevAnthro();
          };
        };
      });
    },
    /** courbe du développement, tous domaines : âge de développement selon l'âge réel. Évaluations (● âge dit, ○ tiré d'un
     *  niveau, ◯ blanc « à l'âge ») reliées par domaine — trait pointillé quand l'évolution est un arrêt, un ralentissement
     *  ou une régression ; étapes du développement (◆ âge connu, △ constatée acquise, au moins) ; diagonale = à l'âge,
     *  repères QD 70 et 50 %, trait vertical = aujourd'hui. o.print : sans boutons (compte rendu). */
    devTrackPlot(P, o) {
      o = o || {};
      const C = P.clin || {},
        ageAt = devAgeAt(P),
        nowM = ageAt(S.today()),
        PT = G.devPoints(C, ageAt),
        H0 = (!o.print && this.ui.devHide) || {},
        DOMS = Object.keys(V.devDomains);
      if (nowM == null)
        return '<div class="hint small dv-traj-h">Courbe : date de naissance à renseigner (Synthèse) pour situer les évaluations ; l’évolution entre deux évaluations se calcule quand même.</div>';
      if (!DOMS.some(k => (PT[k] || []).length))
        return o.print
          ? ''
          : '<div class="hint small dv-traj-h">La courbe se dessine dès la première évaluation (ou étape du développement renseignée).</div>';
      const all = DOMS.filter(k => !H0[k]).flatMap(k => PT[k] || []),
        xmax =
          Math.max(
            12,
            nowM,
            ...all.map(p => p.x),
            ...(C.devMarks || []).map(mk => {
              const sp = S.devMarkSpan(mk, ageAt);
              return sp ? Math.min(sp.x1, nowM + 12) : 0;
            })
          ) * 1.04,
        ymax = Math.max(12, ...all.map(p => p.y), Math.min(nowM, 216)) * 1.04,
        W = o.w || 520,
        H = o.h || 330,
        m = { l: 34, r: 40, t: 12, b: 26 },
        X = v => m.l + ((W - m.l - m.r) * v) / xmax,
        Y = v => H - m.b - ((H - m.t - m.b) * v) / ymax,
        yr = xmax > 48,
        step = xmax > 144 ? 24 : xmax > 72 ? 12 : xmax > 36 ? 6 : 3,
        lab = v => (yr ? String(v / 12) : String(v)),
        f1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
      let g = '';
      for (let v = 0; v <= xmax; v += step)
        g += `<line class="dv-grid" stroke="#d6d6d6" stroke-width="0.5" x1="${X(v)}" x2="${X(v)}" y1="${Y(0)}" y2="${Y(ymax)}"/><text x="${X(v)}" y="${H - m.b + 13}" text-anchor="middle" font-size="10" fill="#777">${lab(v)}</text>`;
      for (let v = 0; v <= ymax; v += step)
        g += `<text font-size="10" fill="#777" x="${m.l - 4}" y="${Y(v) + 3}" text-anchor="end">${lab(v)}</text>`;
      for (const [q, t] of [
        [1, 'à l’âge'],
        [0.7, 'QD 70'],
        [0.5, 'QD 50'],
      ]) {
        const xe = Math.min(xmax, ymax / q);
        g += `<line class="dv-diag${q < 1 ? ' dv-dq' : ''}" stroke="#888" stroke-dasharray="${q < 1 ? '1.5 3' : '4 3'}" x1="${X(0)}" y1="${Y(0)}" x2="${X(xe)}" y2="${Y(xe * q)}"><title>${t}</title></line><text class="dv-dqt" font-size="10" fill="#777" x="${X(xe) + 3}" y="${Y(xe * q) + 3}">${t}</text>`;
      }
      g += `<line class="dv-now" stroke="#999" stroke-width="0.8" x1="${X(nowM)}" x2="${X(nowM)}" y1="${Y(0)}" y2="${Y(ymax)}"><title>aujourd’hui</title></line>`;
      // repères posés à la main (retour du 16 déc.) : trait vertical (un temps) ou barre (une période), libellé en haut
      const MK = (C.devMarks || [])
        .map(mk => ({ mk, sp: S.devMarkSpan(mk, ageAt) }))
        .filter(z => z.sp && z.sp.x1 >= 0 && z.sp.x0 <= xmax);
      MK.forEach(({ mk, sp }, i) => {
        const a = X(Math.max(0, sp.x0)),
          b = X(Math.min(xmax, sp.x1)),
          ty = m.t + 10 + (i % 3) * 11,
          tt = `<title>${esc((mk.label || 'repère') + ' — ' + S.devMarkWhen(mk))}${o.print ? '' : ' · glisser : déplacer ; clic : modifier ; clic droit : menu'}</title>`;
        g += sp.period
          ? `<g class="dv-mk per" data-mk="${esc(mk.id)}"><rect class="dv-mk-band" x="${a.toFixed(1)}" y="${m.t}" width="${Math.max(2, b - a).toFixed(1)}" height="${(H - m.t - m.b).toFixed(1)}"/><rect class="dv-mk-bar" x="${a.toFixed(1)}" y="${(ty - 8).toFixed(1)}" width="${Math.max(2, b - a).toFixed(1)}" height="10" rx="2"/><text class="dv-mk-t" x="${(a + 3).toFixed(1)}" y="${ty.toFixed(1)}">${esc(mk.label || '')}</text>${tt}</g>`
          : `<g class="dv-mk" data-mk="${esc(mk.id)}"><line class="dv-mk-l" x1="${a.toFixed(1)}" x2="${a.toFixed(1)}" y1="${m.t}" y2="${(H - m.b).toFixed(1)}"/><rect class="dv-mk-hit" x="${(a - 4).toFixed(1)}" y="${m.t}" width="8" height="${(H - m.t - m.b).toFixed(1)}"/><text class="dv-mk-t" x="${(a + 3).toFixed(1)}" y="${ty.toFixed(1)}">${esc(mk.label || '')}</text>${tt}</g>`;
      });
      const BAD = { down: 1, flat: 1, slow: 1 };
      for (const k of DOMS) {
        if (H0[k]) continue;
        const pts = PT[k] || [],
          col = DEV_COL[k],
          ev = pts.filter(p => p.kind === 'cot' || p.kind === 'lvl' || p.kind === 'norm' || p.evo);
        for (let i = 1; i < ev.length; i++)
          g += `<line x1="${X(ev[i - 1].x).toFixed(1)}" y1="${Y(ev[i - 1].y).toFixed(1)}" x2="${X(ev[i].x).toFixed(1)}" y2="${Y(ev[i].y).toFixed(1)}" stroke="${col}" stroke-width="${BAD[ev[i].trend] ? 2.6 : 1.8}"${BAD[ev[i].trend] ? ' stroke-dasharray="5 3"' : ''} class="dv-seg${BAD[ev[i].trend] ? ' bad' : ''}"><title>${esc(V.devDomains[k] + (ev[i].trend ? ' : ' + V.devTrend[ev[i].trend] : ''))}</title></line>`;
        for (const p of pts) {
          const cx = X(p.x).toFixed(1),
            cy = Y(p.y).toFixed(1),
            tip = `${V.devDomains[k]} — ${p.label}, à ${f1(p.x)} mois${p.kind === 'ms' ? ` : âge de développement ${f1(p.y)} mois à ${f1(p.x)} mois (âge habituel de l’étape${p.late ? ', tardif' : ''}${p.x > 0 ? ` ; QD ${Math.round((100 * p.y) / p.x)} %` : ''})` : p.kind === 'seen' ? ` : constatée acquise (au moins ${f1(p.y)} mois)` : p.kind === 'norm' ? '' : ` : âge de développement ${p.kind === 'lvl' ? '≈ ' : ''}${f1(p.y)} mois (QD ${Math.round((100 * p.y) / Math.max(0.1, p.x))} %)`}${p.trend ? ' — ' + V.devTrend[p.trend] : ''}`;
          g +=
            p.kind === 'ms'
              ? `<rect x="${(+cx - 2.5).toFixed(1)}" y="${(+cy - 2.5).toFixed(1)}" width="5" height="5" transform="rotate(45 ${cx} ${cy})" class="dv-ms-pt${p.late ? ' late' : ''}" fill="${col}" fill-opacity="0.55"><title>${esc(tip)}</title></rect>`
              : p.kind === 'seen'
                ? `<path d="M${cx} ${(+cy - 4).toFixed(1)}l3.5 6h-7z" fill="none" stroke="${col}" stroke-width="1.2" stroke-opacity="0.7"><title>${esc(tip)}</title></path>`
                : `<circle class="dv-pt" cx="${cx}" cy="${cy}" r="4.2" fill="${p.kind === 'cot' ? col : '#fff'}" stroke="${col}" stroke-width="2"${p.kind === 'lvl' ? ' stroke-dasharray="2 1.5"' : ''}><title>${esc(tip)}</title></circle>`;
        }
      }
      const legend = DOMS.map(k =>
        o.print
          ? `<span class="dv-lg"><i style="background:${DEV_COL[k]}"></i>${esc(V.devDomains[k])}</span>`
          : `<button class="dv-lg${H0[k] ? ' off' : ''}" data-hide="${k}" title="montrer / cacher ce domaine sur la courbe"><i style="background:${DEV_COL[k]}"></i>${esc(V.devDomains[k])}</button>`
      ).join('');
      const mkList = o.print
        ? ''
        : `<div class="dv-mks">${(C.devMarks || [])
            .map(
              mk =>
                `<span class="dv-mkc" data-mkc="${esc(mk.id)}" title="clic : modifier ce repère"><b>${esc(mk.label || 'repère')}</b> <span class="muted">${esc(S.devMarkWhen(mk))}</span><b class="x" data-mkrm="${esc(mk.id)}" title="retirer ce repère (corbeille du dossier)">✕</b></span>`
            )
            .join(
              ''
            )}<button class="mini-btn" data-mkadd title="repère sur la courbe : un temps (« 3 a », « 11/2025 ») ou une période (« 5 a – 8 a »), avec un commentaire (premières crises, traitement…)">+ repère</button></div>`;
      return `<div class="dv-traj"><div class="dv-traj-h"><b>Courbe du développement</b> <span class="muted small">âge de développement selon l’âge réel (${yr ? 'années' : 'mois'})</span></div><svg class="dv-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="courbe du développement par domaine" data-l="${m.l}" data-r="${W - m.r}" data-t="${m.t}" data-b="${H - m.b}" data-xmax="${xmax}">${g}</svg><div class="dv-legend">${legend}</div>${mkList}<div class="muted small">● âge de développement · ○ tiré d’un niveau · ◆ étape acquise (à l’âge de l’acquisition) · △ constatée acquise (au moins) · pointillés : arrêt, ralentissement ou régression${o.print ? '' : ' · clic droit sur la courbe : repère à cet âge'}</div></div>`;
    },
    renderDevMilestones() {
      const host = $('devMs');
      if (!host) return;
      const d = this.dossier,
        P = d.patient,
        C = ensure(P.clin),
        B = C.birth,
        acq = C.milestones;
      const ageD = G.ageDays(P, null),
        corrD = G.correctedDays(P, { weeks: B.gaWeeks, days: B.gaDays }, null),
        ageM = corrD != null ? corrD / G.MONTH : null,
        isCorr = ageD != null && corrD != null && Math.abs(ageD - corrD) > 1;
      const DA = G.devAgesAt(C, devAgeAt(P)),
        any = Object.values(DA).some(v => v != null),
        daTxt = a =>
          a.min
            ? `au moins ${fmt(a.y, 1)} mois (constaté à ${S.devAgeText(a.x)})`
            : `≈ ${fmt(a.y, 1)} mois à ${S.devAgeText(a.x)}${a.x > 0 ? ` (QD ${Math.round((100 * a.y) / a.x)} %)` : ''}`,
        daTip = a =>
          `âge habituel de l’étape la plus avancée acquise (${a.label}), à l’âge où elle l’a été — indicatif, n’est pas une échelle de développement`;
      const rows = Object.entries(G.DOMAINS)
        .map(
          ([dk, dl]) =>
            `<tr class="ms-dom"><td colspan="4">${esc(dl)}${DA[dk] != null ? ` <span class="muted small" title="${esc(daTip(DA[dk]))}">— âge de développement ${esc(daTxt(DA[dk]))}</span>` : ''}${ageM != null && G.MILESTONES.some(m => m.dom === dk && !acq[m.k] && G.refAge(m) <= ageM) ? ` <button class="mini-btn ms-rest" data-dom="${dk}" title="étapes encore vides et de l’âge de l’enfant : acquises, âge d’acquisition non connu (constat d’aujourd’hui) — retouchables une à une">le reste : acquis, âge non connu</button>` : ''}</td></tr>` +
            G.MILESTONES.filter(m => m.dom === dk)
              .map(m => {
                const a = acq[m.k] || {},
                  J = G.judge(m, a, ageM);
                return `<tr data-m="${m.k}"><td>${esc(m.fr)}</td><td class="muted small">${m.who ? `OMS ${fmt(m.who[0], 1)}–${fmt(m.who[2], 1)} mois (méd. ${fmt(m.who[1], 1)})` : `CDC : 75 % à ${m.cdc} mois`}</td><td class="ms-in"><input type="number" min="0" max="240" step="0.5" data-k="months" value="${esc(a.months == null ? '' : a.months)}" placeholder="mois"${a.no ? ' disabled' : ''}><label class="chip" title="acquise, sans savoir à quel âge : constaté aujourd’hui (s’affiche en borne basse sur la trajectoire)"><input type="checkbox" data-k="seen"${a.seen ? ' checked' : ''}${a.no ? ' disabled' : ''}> acquis, âge ?</label><label class="chip" title="pas encore acquise à ce jour"><input type="checkbox" data-k="no"${a.no ? ' checked' : ''}> non acquis</label></td><td><span class="ms-st ${J.cls}">${esc(a.seen && !J.txt ? 'acquis (constaté ' + S.fmtPartial(a.seen) + ')' : J.txt)}</span></td></tr>`;
              })
              .join('')
        )
        .join('');
      host.innerHTML = `<div class="dev-ms">
          <div class="dev-ms-l"><table class="ms-tab">${rows}</table></div>
          <div class="dev-ms-r">
            <div class="dev-da">${ageM != null ? `<div><b>${isCorr ? 'Âge corrigé' : 'Âge'}</b> ${esc(G.fmtAge(corrD))}${isCorr ? ` <span class="muted">(chronologique ${esc(G.fmtAge(ageD))})</span>` : ''}</div>` : ''}
              ${
                any
                  ? `<div class="dev-chips">${Object.entries(G.DOMAINS)
                      .filter(([k]) => DA[k] != null)
                      .map(
                        ([k, l]) =>
                          `<span class="chip" title="${esc(daTip(DA[k]))}">${esc(l)} ${esc(daTxt(DA[k]))}</span>`
                      )
                      .join(
                        ''
                      )}</div><div class="muted small">Âge de développement indicatif : âge habituel de l’étape la plus avancée acquise dans chaque domaine, à l’âge où elle l’a été (QD = rapport des deux).</div>`
                  : '<div class="hint">Saisissez l’âge (en mois) auquel chaque étape a été acquise ; « non acquis » si elle ne l’est pas encore.</div>'
              }</div>
            <div class="dev-mschart">${G.milestoneChart(acq, ageM, { corrected: isCorr, w: 600, interactive: true })}<div class="muted small">clic sur la ligne d’une étape : âge d’acquisition (au ½ mois) ; clic droit : acquis, non acquis, effacer</div></div>
          </div></div>`;
      this._hxBind(host, P, C);
      this._hxDated(host, C);
      host.querySelectorAll('tr[data-m]').forEach(tr => {
        const k = tr.dataset.m,
          a = () => (acq[k] = acq[k] || { months: '', no: false }),
          ed = fn => this.edit({ kind: 'patient', text: 'développement' }, fn);
        const mi = tr.querySelector('[data-k=months]'),
          no = tr.querySelector('[data-k=no]');
        const se = tr.querySelector('[data-k=seen]');
        mi.oninput = () =>
          ed(() => {
            a().months = mi.value === '' ? '' : +mi.value;
            if (mi.value !== '') {
              a().no = false;
              delete a().seen;
            }
          });
        se.onchange = () => {
          ed(() => {
            S.setMilestoneSeen(C, k, se.checked ? S.today().slice(0, 7) : '');
          });
          later(this, 'renderDevMilestones');
        };
        mi.onchange = () => later(this, 'renderDevMilestones');
        no.onchange = () => {
          ed(() => {
            a().no = no.checked;
            if (no.checked) {
              a().months = '';
              delete a().seen;
            }
          });
          later(this, 'renderDevMilestones');
        };
      });
      host.querySelectorAll('.ms-rest').forEach(
        b =>
          (b.onclick = () => {
            const t = S.today().slice(0, 7);
            this.edit({ kind: 'patient', text: 'développement : étapes constatées acquises' }, () => {
              for (const m of G.MILESTONES)
                if (m.dom === b.dataset.dom && !acq[m.k] && G.refAge(m) <= ageM) S.setMilestoneSeen(C, m.k, t);
            });
            this.renderDevMilestones();
          })
      );
      const sv = host.querySelector('svg.ms-chart');
      if (sv) this._devMsChartBind(sv, acq);
      // la grille par domaine reprend les étapes acquises
      if ($('devTrack')) this.renderDevTrack();
    },
    /** frise des acquisitions : survol (repère et âge), clic = acquis à cet âge, clic droit = menu */
    _devMsChartBind(sv, acq) {
      const D = sv.dataset,
        x0 = +D.x0,
        x1 = +D.x1,
        amax = +D.amax,
        mt = +D.mt,
        rh = +D.rowh,
        keys = (D.keys || '').split(','),
        cur = sv.querySelector('.gr-cur'),
        ln = cur && cur.querySelector('line'),
        tx = cur && cur.querySelector('text'),
        MS = new Map(G.MILESTONES.map(m => [m.k, m]));
      const at = e => {
        const p = svgPt(sv, e);
        if (!p) return null;
        const i = Math.floor((p.y - mt) / rh);
        if (i < 0 || i >= keys.length || p.x < x0 - 3 || p.x > x1 + 3) return null;
        const m = Math.max(0, Math.min(amax, Math.round(((p.x - x0) / (x1 - x0)) * amax * 2) / 2));
        return { k: keys[i], m, x: x0 + (m / amax) * (x1 - x0), y: mt + i * rh + rh / 2 };
      };
      const set = (k, patch) => {
        this.edit({ kind: 'patient', text: 'développement' }, () => {
          acq[k] = Object.assign(acq[k] || { months: '', no: false }, patch);
          if (acq[k].months !== '' || acq[k].no) delete acq[k].seen;
        });
        this.renderDevMilestones();
      };
      sv.onmousemove = e => {
        const a = at(e);
        if (!cur) return;
        if (!a) {
          cur.style.display = 'none';
          return;
        }
        cur.style.display = '';
        ln.setAttribute('x1', a.x);
        ln.setAttribute('x2', a.x);
        const right = a.x > x1 - 70;
        tx.setAttribute('x', right ? a.x - 5 : a.x + 5);
        tx.setAttribute('text-anchor', right ? 'end' : 'start');
        tx.setAttribute('y', a.y - 5);
        tx.textContent = `${fmt(a.m, 1)} mois`;
      };
      sv.onmouseleave = () => {
        if (cur) cur.style.display = 'none';
      };
      sv.onclick = e => {
        const a = at(e);
        if (a) set(a.k, { months: a.m, no: false });
      };
      sv.oncontextmenu = e => {
        const a = at(e);
        if (!a) return;
        e.preventDefault();
        const m = MS.get(a.k),
          c0 = acq[a.k] || {},
          items = [
            { head: m ? m.fr : a.k },
            { label: `Acquis à ${fmt(a.m, 1)} mois`, run: () => set(a.k, { months: a.m, no: false }) },
            { label: 'Non acquis à ce jour', run: () => set(a.k, { months: '', no: true }) },
          ];
        if ((c0.months !== '' && c0.months != null) || c0.no)
          items.push({ sep: true }, { label: 'Effacer', danger: true, run: () => set(a.k, { months: '', no: false }) });
        this.popupMenu(items, e.clientX, e.clientY);
      };
    },
    renderDevAnthro(focusLast) {
      const host = $('devAnthro');
      if (!host) return;
      const d = this.dossier,
        P = d.patient,
        C = ensure(P.clin),
        B = C.birth,
        rows = anthroRows(P, C),
        sex = P.sex === 'F' || P.sex === 'M' ? P.sex : null;
      const ageD = G.ageDays(P, null);
      const zB = (z, k) =>
        z == null
          ? ''
          : `<span class="zb ${zCls(z)}" title="${esc(G.IND[k].fr)} : z = ${fmt(z, 2)} (OMS)">${pctTxt(G.normCdf(z))}</span>`;
      const tbl = rows.length
        ? `<table class="aed anthro"><thead><tr><th>date</th><th>âge</th><th>poids (kg)</th><th>taille (cm)</th><th>PC (cm)</th><th>IMC</th><th>remarque</th><th></th></tr></thead><tbody>${rows.map(r => `<tr data-id="${r.x.id}"><td><input type="date" data-f="date" value="${esc(r.x.date || '')}"></td><td class="muted small">${esc(G.fmtAge(r.d))}</td><td><input type="number" step="any" min="0" data-f="weight" value="${esc(r.x.weight)}"> ${zB(r.z.wt, 'wt')}</td><td><input type="number" step="any" min="0" data-f="height" value="${esc(r.x.height)}"> ${zB(r.z.ht, 'ht')}</td><td><input type="number" step="any" min="0" data-f="hc" value="${esc(r.x.hc)}"> ${zB(r.z.hc, 'hc')}</td><td class="mono">${r.bmi != null ? fmt(r.bmi, 1) : '—'} ${zB(r.z.bmi, 'bmi')}</td><td><input data-f="note" value="${esc(r.x.note || '')}" placeholder="examen, contexte"></td><td><b class="x" data-rm="${r.x.id}">✕</b></td></tr>`).join('')}</tbody></table>`
        : '<div class="hint">Aucune mesure. « + mesure » : poids, taille et périmètre crânien datés (IMC calculé), situés sur les courbes de l’OMS.</div>';
      // points des courbes : mesures datées + naissance (retour du 16 déc. : toujours portée, point distinct ; prématuré :
      // à la naissance, hors référence OMS)
      const pre = num(B.gaWeeks) != null && +B.gaWeeks < 37 ? `né${P.sex === 'F' ? 'e' : ''} à ${B.gaWeeks} SA` : '';
      const pts = k => {
        const L = rows
          .map(r => ({ d: r.d, y: k === 'wt' ? r.w : k === 'ht' ? r.h : k === 'bmi' ? r.bmi : r.hc, id: r.x.id }))
          .filter(p => p.y != null && p.d != null && p.d >= 0);
        const y =
          k === 'wt'
            ? num(B.weight) != null
              ? +B.weight / 1000
              : null
            : k === 'ht'
              ? num(B.length)
              : k === 'hc'
                ? num(B.hc)
                : num(B.weight) != null && num(B.length)
                  ? +B.weight / 1000 / Math.pow(+B.length / 100, 2)
                  : null;
        if (y != null && y > 0) L.unshift({ d: 0, y, id: 'birth', pre });
        return L;
      };
      const lastD = Math.max(ageD || 0, ...rows.map(r => r.d || 0)),
        noteOf = ind =>
          ind === 'hc' && lastD > 1856
            ? 'Pas de référence OMS du périmètre crânien après 5 ans (courbe jusqu’à 5 ans).'
            : ind === 'wt' && lastD > 7305
              ? 'OMS jusqu’à 10 ans, CDC 2000 de 10 à 20 ans ; adulte (pointillés) : poids des IMC 18,5, 25 et 30 à la taille adulte.'
              : ind === 'wt' && lastD > 3287
                ? 'OMS jusqu’à 10 ans, CDC 2000 de 10 à 20 ans.'
                : ind === 'ht' && lastD > 6970
                  ? 'OMS jusqu’à 19 ans ; adulte (pointillés) : centiles de fin de croissance.'
                  : ind === 'bmi' && lastD > 6970
                    ? 'OMS jusqu’à 19 ans ; adulte (pointillés) : < 18,5 maigreur, 25–30 surpoids, ≥ 30 obésité.'
                    : ind === 'bmi'
                      ? 'calculé d’après le poids et la taille'
                      : '';
      const marks = this.devMarksDays(P);
      // retour du 16 déc. : les quatre courbes côte à côte dans la place libre, plus de sélecteur
      host.innerHTML = `${tbl}<div class="dev-gr">${
        sex
          ? `<div class="dev-gr4">${Object.entries(G.IND)
              .map(
                ([k, v]) =>
                  `<figure class="dev-grf" data-ind="${k}"><figcaption><b>${esc(v.fr)}</b></figcaption>${G.whoChart(k, sex, pts(k), { w: 460, h: 280, interactive: true, dNow: ageD, adultHt: adultHt(rows), marks })}${noteOf(k) ? `<div class="muted small">${esc(noteOf(k))}</div>` : ''}</figure>`
              )
              .join(
                ''
              )}</div><div class="muted small">clic droit sur une courbe : ajouter un point à cet âge et à cette valeur ; clic droit sur un point : le retirer${pre ? ' · ◆ naissance (prématuré : hors référence OMS)' : ' · ◆ naissance'}${marks.length ? ' · repères de la courbe du développement' : ''}</div>`
          : '<div class="hint">Renseignez le sexe du patient (Synthèse) : courbes garçons ou filles.</div>'
      }<div class="muted small">OMS : Child Growth Standards 2006 (0–5 ans) et Growth Reference 2007 (5–19 ans) ; bande P3–P97, courbes P3, P15, P50, P85, P97 ; z-score et centile de chaque mesure (au-delà de ±2 DS en orange, ±3 DS en rouge).</div></div>`;
      host.querySelectorAll('tr[data-id]').forEach(tr => {
        const x = C.anthro.find(y => y.id === tr.dataset.id);
        tr.querySelectorAll('[data-f]').forEach(el => {
          if (el.dataset.f === 'date') {
            // même champ de date que le reste de l'application (jj/mm/aaaa, mm/aaaa, aaaa, « ~ »)
            if (SV.DateField)
              SV.DateField.upgrade(el, x, 'date', {
                onchange: () => {
                  this.edit({ kind: 'patient', text: 'mesures' });
                  later(this, 'renderDevAnthro');
                },
              });
            return;
          }
          el.oninput = () =>
            this.edit({ kind: 'patient', text: 'mesures' }, () => {
              x[el.dataset.f] = el.value;
            });
          if (el.dataset.f !== 'note') el.onchange = () => later(this, 'renderDevAnthro');
        });
      });
      host.querySelectorAll('[data-rm]').forEach(
        b =>
          (b.onclick = () => {
            this.edit({ kind: 'patient', text: 'mesures' }, () => {
              C.anthro = C.anthro.filter(y => y.id !== b.dataset.rm);
            });
            this.renderDevAnthro();
          })
      );
      if (focusLast) {
        const ins = host.querySelectorAll('tr[data-id] [data-f=weight]');
        if (ins.length) ins[ins.length - 1].focus();
      }
      if (sex)
        host.querySelectorAll('figure.dev-grf').forEach(f => {
          const sv = f.querySelector('svg.gr-chart');
          if (sv) this._devGrBind(sv, f.dataset.ind, sex);
        });
    },
    /** repères de la courbe du développement en jours (courbes de croissance) */
    devMarksDays(P) {
      const C = P.clin || {},
        ageAt = devAgeAt(P);
      return (C.devMarks || [])
        .map(m => {
          const sp = S.devMarkSpan(m, ageAt);
          return sp
            ? { id: m.id, label: m.label, when: S.devMarkWhen(m), d0: sp.x0 * G.MONTH, d1: sp.x1 * G.MONTH }
            : null;
        })
        .filter(Boolean);
    },
    /** courbe de croissance : survol (âge, valeur, centile), clic droit = ajouter un point / retirer le point visé */
    _devGrBind(sv, ind, sex) {
      const P = this.dossier.patient,
        C = ensure(P.clin),
        B = C.birth,
        D = sv.dataset,
        x0 = +D.x0,
        x1 = +D.x1,
        y0 = +D.y0,
        y1 = +D.y1,
        d0 = +D.d0,
        d1 = +D.d1,
        lo = +D.lo,
        hi = +D.hi,
        I = G.IND[ind];
      const cur = sv.querySelector('.gr-cur'),
        q = c => cur && cur.querySelector(c),
        X = d => x0 + ((d - d0) / (d1 - d0)) * (x1 - x0),
        Y = v => y0 + ((hi - v) / (hi - lo)) * (y1 - y0);
      const at = e => {
        const p = svgPt(sv, e);
        if (!p || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return null;
        const d = Math.max(0, Math.round(d0 + ((p.x - x0) / (x1 - x0)) * (d1 - d0))),
          v = roundV(ind, hi - ((p.y - y0) / (y1 - y0)) * (hi - lo));
        return v > 0 ? { d, v } : null;
      };
      const lab = a => {
        const z = G.whoZ(ind, sex, a.d, a.v);
        return `${G.fmtAge(a.d)} · ${fmt(a.v, ind === 'wt' && a.v < 10 ? 2 : 1)} ${I.unit}${z != null ? ` · P${fmt(100 * G.normCdf(z), 0)}` : ''}`;
      };
      sv.onmousemove = e => {
        if (!cur) return;
        const a = e.target.closest && e.target.closest('.gr-pt') ? null : at(e);
        if (!a || ind === 'bmi') {
          cur.style.display = 'none';
          return;
        }
        cur.style.display = '';
        const x = X(a.d),
          y = Y(a.v),
          right = x > x1 - 150;
        q('.gr-curl').setAttribute('x1', x);
        q('.gr-curl').setAttribute('x2', x);
        q('.gr-curh').setAttribute('y1', y);
        q('.gr-curh').setAttribute('y2', y);
        q('.gr-curp').setAttribute('cx', x);
        q('.gr-curp').setAttribute('cy', y);
        const t = q('.gr-curt');
        t.setAttribute('x', right ? x - 7 : x + 7);
        t.setAttribute('y', y < y0 + 16 ? y + 14 : y - 7);
        t.setAttribute('text-anchor', right ? 'end' : 'start');
        t.textContent = lab(a);
      };
      sv.onmouseleave = () => {
        if (cur) cur.style.display = 'none';
      };
      const done = (birth, fn) => {
        this.edit({ kind: 'patient', text: 'mesures' }, fn);
        this.renderDevAnthro();
        if (birth && this.renderDevBirth) this.renderDevBirth();
      };
      sv.oncontextmenu = e => {
        const pt = e.target.closest && e.target.closest('.gr-pt[data-id]'),
          items = [];
        if (pt) {
          const id = pt.dataset.id,
            x = id === 'birth' ? null : C.anthro.find(y => y.id === id),
            t = pt.querySelector('title');
          items.push({ head: t ? t.textContent : I.fr });
          if (ind === 'bmi') items.push({ head: 'IMC calculé : retirer le poids ou la taille' });
          else if (id === 'birth')
            items.push({
              label: `Retirer le point (${I.fr} de naissance)`,
              danger: true,
              run: () =>
                done(true, () => {
                  B[BFIELD[ind]] = '';
                }),
            });
          else if (x)
            items.push({
              label: 'Retirer le point',
              danger: true,
              run: () =>
                done(false, () => {
                  x[FIELD[ind]] = '';
                  if (!num(x.weight) && !num(x.height) && !num(x.hc) && !String(x.note || '').trim())
                    C.anthro = C.anthro.filter(y => y !== x);
                }),
            });
        } else {
          const a = at(e);
          if (!a) return;
          items.push({ head: lab(a) });
          const b = G.birthTime(P);
          if (ind === 'bmi') items.push({ head: 'IMC calculé d’après le poids et la taille : ajouter ces mesures' });
          else if (isNaN(b)) items.push({ head: 'date de naissance à renseigner (Synthèse)' });
          else {
            const date = isoDay(b + a.d * 864e5);
            items.push({
              label: `Ajouter un point : ${fmt(a.v, ind === 'wt' && a.v < 10 ? 2 : 1)} ${I.unit} le ${date.split('-').reverse().join('/')}`,
              run: () => {
                done(false, () => {
                  let x = C.anthro.find(y => y.date === date);
                  if (!x) {
                    x = { id: S.uid('W'), date, weight: '', height: '', hc: '', note: '' };
                    C.anthro.push(x);
                  }
                  x[FIELD[ind]] = String(a.v);
                });
              },
            });
          }
        }
        e.preventDefault();
        this.popupMenu(items, e.clientX, e.clientY);
      };
    },
  };
  /** v5.2 — morceaux du développement : text (blocs HTML : grossesse et naissance, acquisitions, évaluations, mesures),
   *  ms (courbe des acquisitions), charts (courbes de croissance OMS), nMs (acquisitions renseignées) ; null si rien */
  M.devParts = function (d) {
    const P = d.patient,
      C = P.clin || {};
    if (
      !C.birth &&
      !C.milestones &&
      !C.anthro &&
      !(C.devEvals || []).length &&
      !(C.devTrack || []).length &&
      !C.devNotes
    )
      return null;
    ensure(C);
    const B = C.birth,
      A = C.antecedents || {},
      st = birthStats(P, B),
      out = [],
      yn = o =>
        o && o.v ? (o.v === 'yes' ? 'oui' : o.v === 'no' ? 'non' : '?') + (o.text ? ' (' + o.text + ')' : '') : '';
    const preg = [
      ['Grossesse pathologique', A.pregnancy],
      ['Infection materno-fœtale', B.infection],
      ['Complications obstétricales', B.obstetric],
      ['Complications périnatales, néonatales', A.perinatal],
    ].filter(([, o]) => o && (o.v || o.text));
    const birthTxt = [
      st.ga != null
        ? `né${P.sex === 'F' ? 'e' : ''} à ${B.gaWeeks}${B.gaDays ? '+' + B.gaDays : ''} SA, ${st.term}`
        : '',
      DELIVERY[B.mode] && B.mode ? DELIVERY[B.mode] : '',
      B.apgar ? 'Apgar ' + B.apgar : '',
      num(B.weight) != null
        ? `poids ${B.weight} g${st.wt != null ? ' (' + pctTxt(st.wt) + ', ' + st.cls + ')' : ''}`
        : '',
      num(B.length) != null ? `taille ${fmt(+B.length, 1)} cm${st.len != null ? ' (' + pctTxt(st.len) + ')' : ''}` : '',
      num(B.hc) != null
        ? `PC ${fmt(+B.hc, 1)} cm${st.hc != null ? ' (' + pctTxt(st.hc) + (st.hcCls ? ', ' + st.hcCls : '') + ')' : ''}`
        : '',
    ].filter(Boolean);
    if (preg.length || birthTxt.length || B.notes)
      out.push(
        `<h4>Grossesse et naissance</h4>${preg.length ? `<table class="anttab">${preg.map(([l, o]) => `<tr><td>${esc(l)}</td><td class="${o.v}">${esc(yn(o))}</td></tr>`).join('')}</table>` : ''}${birthTxt.length ? `<p>${esc(birthTxt.join(' · '))}${st.ga != null && st.sex ? ' <span class="m">(INTERGROWTH-21st)</span>' : ''}</p>` : ''}${B.notes ? `<p>${esc(B.notes).replace(/\n/g, '<br>')}</p>` : ''}`
      );
    const acq = C.milestones || {},
      filled = G.MILESTONES.filter(
        m => acq[m.k] && ((acq[m.k].months !== '' && acq[m.k].months != null) || acq[m.k].no || acq[m.k].seen)
      );
    const ageD = G.ageDays(P, null),
      corrD = G.correctedDays(P, { weeks: B.gaWeeks, days: B.gaDays }, null),
      ageM = corrD != null ? corrD / G.MONTH : null,
      DA = G.devAgesAt(C, devAgeAt(P)),
      daTxt = a =>
        a.min
          ? `au moins ${fmt(a.y, 1)} mois (constaté à ${S.devAgeText(a.x)})`
          : `≈ ${fmt(a.y, 1)} mois à ${S.devAgeText(a.x)}${a.x > 0 ? ` (QD ${Math.round((100 * a.y) / a.x)} %)` : ''}`;
    if (filled.length)
      out.push(
        `<h4>Développement psychomoteur</h4><table><tr><th>étape</th><th>acquise à</th><th>référence</th><th>appréciation</th></tr>${filled
          .map(m => {
            const a = acq[m.k],
              J = G.judge(m, a, ageM);
            return `<tr><td>${esc(G.DOMAINS[m.dom])} — ${esc(m.fr)}</td><td class="mono">${a.no ? 'non acquise' : a.months === '' || a.months == null ? 'acquise (constaté ' + esc(S.fmtPartial(a.seen || '')) + ')' : fmt(+a.months, 1) + ' mois'}</td><td class="m">${m.who ? `OMS ${fmt(m.who[0], 1)}–${fmt(m.who[2], 1)} mois` : `CDC : 75 % à ${m.cdc} mois`}</td><td>${esc(J.txt)}</td></tr>`;
          })
          .join('')}</table>${
          Object.values(DA).some(v => v != null)
            ? `<p>Âge de développement indicatif (étape la plus avancée, à l’âge de son acquisition) : ${Object.entries(
                DA
              )
                .filter(([, v]) => v != null)
                .map(([k, v]) => `${esc(G.DOMAINS[k])} ${esc(daTxt(v))}`)
                .join(' ; ')}.</p>`
            : ''
        }`
      );
    const ms = filled.length
      ? G.milestoneChart(acq, ageM, { corrected: ageD != null && Math.abs(ageD - corrD) > 1, w: 660 })
      : '';
    // remarques des évaluations datées (les « évaluations » en texte d'avant la v4 y ont été reprises par normalizeDevTrack)
    const ev = (C.devEvals || [])
      .filter(x => x.text)
      .concat((C.devTrack || []).filter(x => x.note).map(x => ({ date: x.date, text: x.note })))
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    if (ev.length || C.devNotes)
      out.push(
        `${filled.length ? '' : '<h4>Développement psychomoteur</h4>'}${ev.length ? `<table class="dtab">${ev.map(x => `<tr><td class="mono" style="width:90px">${esc(S.fmtPartial(x.date) || '—')}</td><td>${esc(x.text)}</td></tr>`).join('')}</table>` : ''}${C.devNotes ? `<p>${esc(C.devNotes).replace(/\n/g, '<br>')}</p>` : ''}`
      );
    // évaluations datées par domaine (retour du 15 déc. au soir) : valeurs, évolution calculée ou corrigée, jugement, courbe
    const ageAt = devAgeAt(P),
      TT = S.devAssess(C, ageAt),
      SUM = S.devSummary(C, ageAt),
      EV = (C.devTrack || [])
        .filter(x => Object.keys(x.dom || {}).length)
        .slice()
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    if (EV.length) {
      const pt = (id, k) => (TT[k] || []).find(p => p.id === id);
      out.push(
        `<h4>Évolution du développement par domaine</h4><table class="dtab dv-rep"><tr><th></th>${EV.map(x => `<th class="mono">${esc(S.fmtPartial(x.date) || '—')}</th>`).join('')}<th>évolution</th></tr>${Object.entries(
          V.devDomains
        )
          .filter(([k]) => TT[k])
          .map(
            ([k, l]) =>
              `<tr><td>${esc(l)}</td>${EV.map(x => {
                const p = pt(x.id, k);
                return `<td>${p ? esc(S.devCellText(x.dom[k])) + (p.trend ? ` <span class="m">${esc(V.devTrend[p.trend])}</span>` : '') : ''}</td>`;
              }).join('')}<td>${esc((SUM[k] && SUM[k].text) || '')}</td></tr>`
          )
          .join('')}</table>`
      );
    }
    const devChart = EV.length ? this.devTrackPlot(P, { print: true, w: 620, h: 320 }) : '';
    const rows = anthroRows(P, C),
      sex = P.sex === 'F' || P.sex === 'M' ? P.sex : null,
      charts = [];
    if (rows.length) {
      const zc = (z, k) => (z == null ? '' : ` <span class="m">(${pctTxt(G.normCdf(z))}, z ${fmt(z, 1)})</span>`);
      out.push(
        `<h4>Mesures</h4><table><tr><th>date</th><th>âge</th><th>poids</th><th>taille</th><th>PC</th><th>IMC</th></tr>${rows.map(r => `<tr><td class="mono">${esc(r.x.date ? new Date(r.x.date + 'T12:00:00').toLocaleDateString(SV.LOC) : '—')}</td><td>${esc(G.fmtAge(r.d))}</td><td>${r.w != null ? fmt(r.w, 1) + ' kg' + zc(r.z.wt) : ''}</td><td>${r.h != null ? fmt(r.h, 1) + ' cm' + zc(r.z.ht) : ''}</td><td>${r.hc != null ? fmt(r.hc, 1) + ' cm' + zc(r.z.hc) : ''}</td><td>${r.bmi != null ? fmt(r.bmi, 1) + zc(r.z.bmi) : ''}</td></tr>`).join('')}</table>`
      );
      if (sex) {
        const lastD = Math.max(...rows.map(r => r.d || 0));
        for (const k of ['wt', 'ht', 'hc', 'bmi']) {
          if (k === 'hc' && lastD > 1856 + 365) continue;
          const pts = rows
            .map(r => ({ d: r.d, y: k === 'wt' ? r.w : k === 'ht' ? r.h : k === 'bmi' ? r.bmi : r.hc }))
            .filter(p => p.y != null && p.d != null);
          if (pts.length)
            charts.push(
              `<figure><figcaption>${esc(G.IND[k].fr)} pour l’âge (${k === 'wt' ? 'OMS, CDC' : 'OMS'}, ${sex === 'F' ? 'filles' : 'garçons'})</figcaption>${G.whoChart(k, sex, pts, { w: 460, h: 250, d0: 0, dNow: G.ageDays(P, null), adultHt: adultHt(rows), marks: this.devMarksDays(P) })}</figure>`
            );
        }
      }
    }
    // v3.4.0 : morceaux pour la diapositive du staff — grossesse et naissance, étapes renseignées (marqueur d'appréciation),
    // âge de développement par domaine, évaluations et texte libre, courbes poids / taille / IMC en petit
    const slide = {
      preg: preg.length
        ? `<table class="anttab">${preg.map(([l, o]) => `<tr><td>${esc(l)}</td><td class="${o.v}">${esc(yn(o))}</td></tr>`).join('')}</table>`
        : '',
      // v3.6.0 : facteurs de risque (une pathologie : « non » rassurant en vert, « oui » à repérer en rouge)
      pregRows: preg.map(([l, o]) => ({ l, v: o.v || '', text: o.text || '' })),
      birth:
        birthTxt.length || B.notes
          ? `${birthTxt.length ? `<p>${esc(birthTxt.join(' · '))}</p>` : ''}${B.notes ? `<p>${esc(B.notes).replace(/\n/g, '<br>')}</p>` : ''}`
          : '',
      ms: filled.map(m => {
        const a = acq[m.k],
          J = G.judge(m, a, ageM);
        return {
          dom: G.DOMAINS[m.dom],
          fr: m.fr,
          val: a.no ? 'non acquise' : fmt(+a.months, 1) + ' mois',
          ref: m.who ? `OMS ${fmt(m.who[0], 1)}–${fmt(m.who[2], 1)} mois` : `75 % à ${m.cdc} mois`,
          cls: J.cls || 'na',
          txt: J.txt,
          lo: m.who ? m.who[0] : null,
          hi: m.who ? m.who[2] : m.cdc,
          x: a.no ? null : +a.months,
        };
      }),
      devAges: Object.entries(DA)
        .filter(([, v]) => v != null)
        .map(([k, v]) => ({
          dom: G.DOMAINS[k],
          v: v.y,
          at: v.min ? '' : S.devAgeText(v.x),
          min: !!v.min,
          pct: !v.min && v.x > 0 ? Math.round((100 * v.y) / v.x) : null,
        })),
      evals: ev.length
        ? `<table class="dtab">${ev.map(x => `<tr><td class="mono" style="width:90px">${esc(S.fmtPartial(x.date) || '—')}</td><td>${esc(x.text)}</td></tr>`).join('')}</table>`
        : '',
      notes: C.devNotes ? `<p>${esc(C.devNotes).replace(/\n/g, '<br>')}</p>` : '',
      // évaluations datées : résumé par domaine (évolution calculée ou corrigée) et courbe âge de développement / âge réel
      track: EV.length
        ? `<div class="pr-chips">${Object.entries(V.devDomains)
            .filter(([k]) => SUM[k] && SUM[k].text)
            .map(([k, l]) => `<span class="pr-chip">${esc(l)} : ${esc(SUM[k].text)}</span>`)
            .join('')}</div>${devChart}`
        : '',
      charts: [],
    };
    if (rows.length && sex) {
      const lastD = Math.max(...rows.map(r => r.d || 0));
      for (const k of ['wt', 'ht', 'bmi']) {
        const pts = rows
          .map(r => ({ d: r.d, y: k === 'wt' ? r.w : k === 'ht' ? r.h : r.bmi }))
          .filter(p => p.y != null && p.d != null);
        if (pts.length)
          slide.charts.push(
            `<figure><figcaption>${esc(G.IND[k].fr)} (${k === 'wt' ? 'OMS, CDC' : 'OMS'})</figcaption>${G.whoChart(k, sex, pts, { w: 340, h: 190, d0: 0, dNow: G.ageDays(P, null), adultHt: adultHt(rows) })}</figure>`
          );
      }
    }
    return out.length || charts.length ? { text: out, ms, nMs: filled.length, charts, slide, devChart } : null;
  };
  /** compte rendu : grossesse et naissance, acquisitions (courbe dès 3 étapes), évaluations, mesures et courbes */
  M.reportDevelopment = function (d) {
    const D = this.devParts(d);
    if (!D) return '';
    const out = D.text.slice(),
      k = out.findIndex(t => /^<h4>Mesures/.test(t));
    if (D.nMs >= 3) out.splice(k < 0 ? out.length : k, 0, `<div class="gr-rep">${D.ms}</div>`);
    if (D.devChart) {
      const k2 = out.findIndex(t => /^<h4>Mesures/.test(t));
      out.splice(k2 < 0 ? out.length : k2, 0, `<div class="gr-rep">${D.devChart}</div>`);
    }
    if (D.charts.length) out.push(`<div class="gr-rep two">${D.charts.join('')}</div>`);
    return `<h3>Grossesse, naissance et développement</h3>${out.join('')}`;
  };
  Object.assign(SV.app, M);
  SV.DevUI = { ensure, birthStats, anthroRows, DELIVERY };
})((window.SV = window.SV || {}));
