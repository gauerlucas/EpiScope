/* EpiScope — trust.js (ligne v4) : marques de confiance. Sans DOM (chip rend une chaîne HTML).
 *   Trois marques indépendantes, calculées d'après les données, jamais saisies une seconde fois :
 *     état     : validé (relu par une personne nommée) · à vérifier (calculé, non relu, ou hors critère) ·
 *                automatique (proposé ou déduit par l'application) · périmé (une entrée a changé depuis) ;
 *     origine  : mesuré (d'après les images du patient) · atlas (d'après le gabarit) ;
 *     méthode  : vérifiée (contre son implémentation de référence) · réimplémentée (publiée, réécrite, pas encore
 *                comparée à sa référence) · variante EpiScope (adaptation ou heuristique propre).
 *   Une marque ne bloque jamais l'affichage ; « périmé » et « à vérifier » se comptent une fois par écran (sum, note). */
(function (SV) {
  'use strict';
  const S = SV.Store,
    P = SV.Prov;
  const STATUS = { validated: 'validé', check: 'à vérifier', auto: 'automatique', stale: 'périmé' };
  const EVIDENCE = { measured: 'mesuré', atlas: 'atlas' };
  const LEVEL = { verified: 'vérifiée', reimpl: 'réimplémentée', variant: 'variante EpiScope' };
  const LEVEL_TIP = {
    verified: 'Méthode publiée, comparée à son implémentation de référence.',
    reimpl: 'Méthode publiée, réécrite dans EpiScope ; pas encore comparée à son implémentation de référence.',
    variant: 'Adaptation ou heuristique propre à EpiScope : ne pas la citer comme la méthode publiée.',
  };
  const mark = o => ({
    status: o && o.status in STATUS ? o.status : null,
    evidence: o && o.evidence in EVIDENCE ? o.evidence : null,
    level: o && o.level in LEVEL ? o.level : null,
    why: (o && o.why ? [].concat(o.why) : []).filter(Boolean),
    by: (o && o.by) || '',
    at: (o && o.at) || '',
    kind: (o && o.kind) || '',
    label: (o && o.label) || '',
  });
  /** niveau d'une méthode du registre (provenance.js) */
  const methodLevel = id => {
    const m = P && P.METHODS[id];
    return m && m.level in LEVEL ? m.level : null;
  };
  const of = {
    /** version de recalage d'une image (une entrée de S.regVersions) */
    registration(d, im, x) {
      if (!x) return mark({});
      const o = x.kind === 'fine' ? (x.obj && x.obj.derived) || {} : x.obj || {};
      if (!x.ref)
        return mark({
          kind: 'recalage',
          label: x.label,
          status: 'stale',
          evidence: 'measured',
          why: 'faite sur une autre image de référence que celle du dossier',
        });
      if (x.validated)
        return mark({
          kind: 'recalage',
          label: x.label,
          status: 'validated',
          evidence: 'measured',
          by: o.validatedBy,
          at: o.validatedAt,
        });
      return mark({
        kind: 'recalage',
        label: x.label,
        status: 'check',
        evidence: 'measured',
        why: 'calculée, pas encore relue sur l’écran de contrôle',
      });
    },
    /** position d'une électrode : reconstruite sur le scanner du patient, ou seulement prévue */
    electrode(d, ex, spec) {
      const R = spec && spec.real && spec.real.contacts ? spec.real : null,
        label = (spec && spec.name) || '';
      if (!R)
        return mark({
          kind: 'électrode',
          label,
          status: spec && spec.auto ? 'auto' : null,
          evidence: 'atlas',
          why: spec && spec.auto ? 'trajectoire proposée par l’application' : 'trajectoire prévue : position théorique',
        });
      const ref = S.refImaging ? S.refImaging(d) : null;
      if (R.refId && ref && ref.id !== R.refId)
        return mark({
          kind: 'électrode',
          label,
          status: 'stale',
          evidence: 'measured',
          why: 'reconstruite sur une autre image de référence',
        });
      // lot 5e : position portée d'une référence à l'autre par un recalage rigide qui n'était pas validé
      if (R.moved && R.moved.validated === false)
        return mark({
          kind: 'électrode',
          label,
          status: 'check',
          evidence: 'measured',
          why: 'portée dans la référence actuelle par un recalage non validé',
        });
      if (R.status === 'ok' || (R.checked && !R.status))
        return mark({ kind: 'électrode', label, status: 'validated', evidence: 'measured' });
      if (R.status && R.status !== 'ok')
        return mark({ kind: 'électrode', label, status: 'check', evidence: 'measured', why: 'marquée « à corriger »' });
      return mark({
        kind: 'électrode',
        label,
        status: R.source === 'ct' && !R.edited ? 'auto' : 'check',
        evidence: 'measured',
        why:
          R.source === 'ct' && !R.edited
            ? 'détectée sur le scanner, pas encore vérifiée'
            : 'placée à la main, pas encore vérifiée',
      });
    },
    /** régions figées des plots d'une électrode (déduites de la parcellisation : automatiques par nature) */
    regions(d, spec) {
      const st = S.contactRegionStatus(d, spec),
        M = (spec && spec.real && spec.real.regionsMeta) || {},
        label = (spec && spec.name) || '';
      if (st == null || !(spec.real && spec.real.regions)) return mark({}); // jamais figées : rien à dire
      const ev = M.space && M.space !== 'patient' ? 'atlas' : 'measured';
      if (st === 'stale')
        return mark({
          kind: 'régions des plots',
          label,
          status: 'stale',
          evidence: ev,
          why: 'la segmentation du patient a changé depuis',
        });
      if (st === 'missing')
        return mark({
          kind: 'régions des plots',
          label,
          status: 'check',
          evidence: ev,
          why: 'plots modifiés depuis : régions à recalculer (validation de la localisation)',
        });
      return mark({
        kind: 'régions des plots',
        label,
        status: 'auto',
        evidence: ev,
        why: 'déduites de la parcellisation',
      });
    },
    /** jeu d'analyses ; st = état de provenance déjà calculé ({ state, reasons, r }), facultatif */
    quant(d, q, st) {
      const r = (st && st.r) || (q && q.resultId && S.resultById ? S.resultById(d, q.resultId) : null),
        level = methodLevel(r ? r.method : q && q.method),
        state = st ? st.state : r ? (r.legacy ? 'legacy' : 'current') : 'none',
        label = (q && q.name) || '';
      if (state === 'stale') return mark({ kind: 'jeu d’analyses', label, status: 'stale', level, why: st.reasons });
      if (state === 'none' && !(q && q.method))
        return mark({ kind: 'jeu d’analyses', label, status: null, level: null, why: 'jeu saisi ou importé' });
      // ligne v4 (lot 4a) : un calcul retenu par une personne (« Choisir ») est validé, tant que rien n'a changé depuis
      if (state === 'current' && q && q.choice && q.choice.resultId === q.resultId)
        return mark({
          kind: 'jeu d’analyses',
          label,
          status: 'validated',
          level,
          why:
            'calcul retenu' +
            (q.choice.by ? ' par ' + q.choice.by : '') +
            (q.choice.at && P && P.day ? ' le ' + P.day(q.choice.at) : ''),
        });
      return mark({
        kind: 'jeu d’analyses',
        label,
        status: 'check',
        level,
        why:
          state === 'old-method'
            ? st.reasons
            : state === 'edited'
              ? 'valeurs modifiées à la main depuis le calcul'
              : state === 'legacy' || state === 'none'
                ? 'origine du calcul non enregistrée'
                : 'calculé, pas encore retenu par un clinicien',
      });
    },
    /** classe ILAE d'une crise : déduite des signes par l'application */
    ilae() {
      return mark({ kind: 'classe ILAE', status: 'auto', why: 'déduite des signes saisis' });
    },
    /** méthode seule (en-tête d'un panneau, crédits) */
    method(id) {
      const m = P && P.METHODS[id];
      return mark({ kind: 'méthode', label: (m && m.label) || id, level: methodLevel(id), why: m && m.levelWhy });
    },
  };
  /** marques d'une exploration, pour le compte de son écran : électrodes, régions des plots, scanner, jeux d'analyses */
  function ofExploration(d, ex, o) {
    const out = [];
    if (!ex) return out;
    for (const s of ex.electrodes || []) {
      out.push(of.electrode(d, ex, s));
      const r = of.regions(d, s);
      if (r.status) out.push(r);
    }
    const ct = ex.ctImageId && S.byId(d.imaging || [], ex.ctImageId);
    if (ct && S.regVersions) {
      const x = S.regVersions(d, ct).find(v => v.active);
      if (x) out.push(of.registration(d, ct, x));
    }
    for (const q of ex.quant || []) out.push(of.quant(d, q, o && o.provStatus ? o.provStatus(q) : null));
    return out;
  }
  /** compte d'un écran : { stale, check, auto, validated, n, items } */
  function sum(list) {
    const out = { stale: 0, check: 0, auto: 0, validated: 0, n: 0, items: [] };
    for (const m of list || []) {
      if (!m || !m.status) continue;
      out[m.status]++;
      out.n++;
      if (m.status === 'stale' || m.status === 'check') out.items.push(m);
    }
    return out;
  }
  const esc = s =>
    String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const tip = m =>
    [
      m.kind && m.label ? m.kind + ' ' + m.label : m.kind || m.label,
      m.status === 'validated' && (m.by || m.at)
        ? 'validé' +
          (m.by ? ' par ' + m.by : '') +
          (m.at ? ' le ' + String(m.at).slice(0, 10).split('-').reverse().join('/') : '')
        : '',
      ...m.why,
      m.level ? LEVEL_TIP[m.level] : '',
    ]
      .filter(Boolean)
      .join(' — ');
  /** pastilles d'une marque : état, origine, méthode (celles qui existent) ; o.only = ['status' | 'evidence' | 'level'] */
  function chip(m, o) {
    m = mark(m);
    const only = o && o.only,
      t = esc(tip(m)),
      out = [];
    if (m.status && (!only || only.includes('status')))
      out.push(`<span class="tm tm-${m.status}" title="${t}">${STATUS[m.status]}</span>`);
    if (m.evidence && (!only || only.includes('evidence')))
      out.push(
        `<span class="tm tm-ev tm-${m.evidence}" title="${m.evidence === 'atlas' ? 'Placé d’après le gabarit, pas d’après les images du patient.' : 'D’après les images du patient.'}">${EVIDENCE[m.evidence]}</span>`
      );
    if (m.level && (!only || only.includes('level')))
      out.push(
        `<span class="tm tm-lv tm-${m.level}" title="${esc(LEVEL_TIP[m.level] + (m.why.length && !m.status ? ' ' + m.why.join(' ') : ''))}">${LEVEL[m.level]}</span>`
      );
    return out.join(' ');
  }
  /** mention d'écran : « 2 périmés · 5 à vérifier » ('' s'il n'y en a pas) ; l'infobulle dit lesquels */
  function note(s) {
    if (!s || !(s.stale + s.check)) return '';
    const lines = s.items
      .slice(0, 14)
      .map(
        m =>
          `${STATUS[m.status]} : ${[m.kind, m.label].filter(Boolean).join(' ')}${m.why.length ? ' (' + m.why[0] + ')' : ''}`
      );
    return `<span class="tm-count" title="${esc(lines.join('\n') + (s.items.length > 14 ? '\n…' : ''))}">${s.stale ? `<span class="tm tm-stale">${s.stale} périmé${s.stale > 1 ? 's' : ''}</span> ` : ''}${s.check ? `<span class="tm tm-check">${s.check} à vérifier</span>` : ''}</span>`;
  }
  /** colonnes des exports : { status, evidence, method_level } */
  const columns = m => ({ status: m.status || '', evidence: m.evidence || '', method_level: m.level || '' });
  SV.Trust = { STATUS, EVIDENCE, LEVEL, LEVEL_TIP, mark, methodLevel, of, ofExploration, sum, chip, note, columns };
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
