/* EpiScope — store/trace.js : le tracé dans la crise, liens d'une exploration, heure de début corrigée, captures retenues.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, log, seizureQuantIds, seizuresOfExploration } = S;
  const { fwd } = K;
  const clockT = fwd('clockT'),
    stampMarks = fwd('stampMarks'),
    syncOf = fwd('syncOf'); // autres parties, liées à l’appel

  /** ligne v4 (lot 3i) — le tracé d'une crise dans le déroulé (docs/V4.md, « Le tracé dans la crise ») :
   *  'linked'   : un tracé de l'exploration porte la crise (onset = son début marqué, ou null s'il reste à marquer) ;
   *  'covering' : un tracé importé couvre l'heure de la crise sans la porter — importé après coup, à rattacher (t = l'heure
   *               de la crise dans le temps du tracé : le début y sera posé, rien n'est saisi deux fois) ;
   *  'none'     : pas de tracé dans EpiScope — lu sur l'écran de l'unité : heure, motif et grille suffisent. */
  function seizureTrace(d, ex, sz) {
    const none = { state: 'none', rec: null, onset: null, t: null };
    if (!ex || !sz) return none;
    for (const r of ex.recordings || []) {
      const sl = r.seizureId === sz.id ? r : (r.sz && r.sz[sz.id]) || (r.bySz && r.bySz[sz.id]) || null;
      if (sl)
        return { state: 'linked', rec: r, onset: sl.marks && sl.marks.onset != null ? sl.marks.onset : null, t: null };
    }
    let iso = String(sz.onsetAbs || sz.datetime || '');
    if (!/T\d\d:\d\d/.test(iso)) return none;
    if (/T\d\d:\d\d$/.test(iso)) iso += ':00'; // heure saisie à la minute
    for (const r of ex.recordings || []) {
      const t = r.clock ? clockT(r.clock, iso) : null;
      if (t != null) return { state: 'covering', rec: r, onset: null, t };
    }
    return none;
  }
  /** ligne v4 (dessins de l'auteur, 10 décembre) — liens entre les objets d'une exploration, pour sa Vue d'ensemble (page de
   *  gestion) : chaque tracé avec ses crises, ses plages intercritiques, ses vidéos calées et ses jeux ; chaque vidéo avec son
   *  tracé et sa crise ; chaque crise avec son tracé, ses vidéos et ses jeux ; chaque période avec son tracé et ses jeux. Rien
   *  n'est écrit. */
  function explorationLinks(d, ex) {
    const recs = (ex && ex.recordings) || [],
      szs = seizuresOfExploration(d, ex.id),
      szIds = new Set(szs.map(z => z.id)),
      Q = (ex && ex.quant) || [];
    const vids = (d.gallery || []).filter(
      g => /^video\//.test(g.mime || '') && (g.explorationId === ex.id || szIds.has(g.seizureId))
    );
    const recSz = r => [
      ...new Set(
        [r.seizureId].concat(Object.keys(r.sz || {}), Object.keys(r.bySz || {})).filter(id => id && szIds.has(id))
      ),
    ];
    const vidOf = g => {
      const L = syncOf(d, g.id);
      return {
        g,
        start: (L && L.start) || null,
        recId: (L && L.recordingId) || null,
        seizureId: szIds.has(g.seizureId) ? g.seizureId : null,
      };
    };
    const V = vids.map(vidOf);
    const R = recs.map(r => ({
      rec: r,
      seizures: recSz(r),
      periods: ((ex && ex.periods) || []).filter(p => p.recId === r.id).map(p => p.id),
      videos: V.filter(v => v.recId === r.id).map(v => v.g.id),
      sets: Q.filter(q => q.ieeg === r.id).length,
      sources: ((ex && ex.esi) || []).filter(x => x.parent && x.parent.recId === r.id).length,
    }));
    const Z = szs.map(z => {
      const tr = seizureTrace(d, ex, z),
        qs = seizureQuantIds(d, z.id);
      return {
        sz: z,
        recId: tr.state === 'linked' ? tr.rec.id : null,
        covering: tr.state === 'covering' ? tr.rec.id : null,
        videos: V.filter(v => v.seizureId === z.id).map(v => v.g.id),
        sets: qs.size,
      };
    });
    const P = ((ex && ex.periods) || []).map(p => ({
      p,
      recId: p.recId || null,
      sets: Q.filter(q => q.periodId === p.id).length,
      groups: (((ex && ex.inter) || {}).groups || []).filter(g => g.periodId === p.id).length,
    }));
    return { recs: R, videos: V, seizures: Z, periods: P };
  }
  /** ligne v4 — heure de début d'un tracé corrigée à la main (en-tête faux, export décalé) : `rec.clockFix` porte l'heure ISO du
   *  début, `rec.clockHeader` celle de l'en-tête ; les marques gardent leur temps du tracé, leurs heures absolues sont refaites.
   *  iso vide : retour à l'en-tête. Renvoie l'heure de début en service. */
  function setRecStart(rec, iso) {
    if (!rec) return null;
    const ck = rec.clock || (rec.clock = { start: null, blocks: [{ t0: 0, t1: rec.duration || 0, r0: 0 }] });
    if (rec.clockHeader === undefined) rec.clockHeader = rec.clockFix ? null : ck.start || null;
    rec.clockFix = iso || null;
    rec.clock = Object.assign({}, ck, { start: rec.clockFix || rec.clockHeader || null });
    if (!rec.clockFix) {
      delete rec.clockFix;
      delete rec.clockHeader;
    }
    stampMarks(rec);
    return rec.clock.start;
  }
  /** horloge lue dans le fichier, avec la correction de l'utilisateur (à l'ouverture du tracé) */
  const clockWithFix = (rec, ck) => (rec && rec.clockFix && ck ? Object.assign({}, ck, { start: rec.clockFix }) : ck);
  /** ligne v4 (lot 3h) — captures retenues pour la synthèse d'une exploration : g.keep, posé par l'utilisateur dans « Captures » */
  const keptCaptures = (d, explorationId) =>
    ((d && d.gallery) || [])
      .filter(g => g.keep && g.explorationId === explorationId)
      .sort(
        (a, b) =>
          String(a.date || '').localeCompare(String(b.date || '')) ||
          String(a.added || '').localeCompare(String(b.added || ''))
      );
  function setCaptureKept(d, g, on) {
    if (!g) return false;
    g.keep = !!on;
    log(
      d,
      'edit',
      'gallery',
      g.id,
      (on ? 'retenue pour la synthèse' : 'plus retenue pour la synthèse') + (g.title ? ' — ' + g.title : '')
    );
    return g.keep;
  }

  /** une capture change d'étape (fenêtre de la capture) : le ★ « retenue pour la synthèse » ne valait que pour l'exploration
   *  d'où elle vient (retours du 16 décembre), de même que sa crise et sa période ; `explorationId` = id, 'amb' ou null */
  function setCaptureExploration(g, explorationId) {
    if (!g) return g;
    const amb = explorationId === 'amb',
      id = amb ? null : explorationId || null;
    if ((g.explorationId || null) !== id || (amb && g.stage !== 'amb')) {
      g.keep = false;
      g.seizureId = null;
      if (g.periodId) g.periodId = null;
    }
    g.explorationId = id;
    if (amb) g.stage = 'amb';
    else delete g.stage;
    return g;
  }

  Object.assign(S, {
    seizureTrace,
    explorationLinks,
    setRecStart,
    clockWithFix,
    keptCaptures,
    setCaptureKept,
    setCaptureExploration,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
