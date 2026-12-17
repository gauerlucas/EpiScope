/* EpiScope — store/view.js : l'état d'affichage n'est pas le dossier : dossier tel qu'il s'enregistre, état d'affichage à part.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { clone } = S;

  // ================================================================ ligne v4 — l'état d'affichage n'est pas le dossier
  /** L'état d'affichage — dernière vue ouverte, réglages des vues 3D et des coupes, réglages de la visionneuse d'un tracé,
   *  réglages d'une méthode en cours d'essai — reste en mémoire dans le dossier, où les écrans le lisent, mais il n'est plus
   *  enregistré avec lui : recordOf(d) donne le dossier sans lui, viewOf(d) le rassemble (rangé à part par la bibliothèque),
   *  applyView(d, v) le repose après une lecture. Les réglages qui ont servi à un calcul restent dans son résultat (last).
   *  Un champ vide posé par un écran (rangement d'une crise sans contenu, réglages par défaut) vaut un champ absent. */
  const REC_TOP = ['esp', 'src', 'sleep'];
  const hollow = v => v == null || (typeof v === 'object' && !(Array.isArray(v) ? v.length : Object.keys(v).length));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const hasContent = o => Object.keys(o).some(k => k !== 'params' && !hollow(o[k]));
  const marksEmpty = m =>
    !m || (m.onset == null && m.end == null && Object.keys(m).every(k => k === 'onset' || k === 'end' || hollow(m[k])));
  /** rangement d'un tracé (une crise, ou hors crise) tel qu'il s'enregistre : sans réglages en cours ni coquilles vides */
  function slotRecord(sl) {
    const out = {};
    for (const k of Object.keys(sl || {})) {
      const v = sl[k];
      if (k === 'marks') {
        if (!marksEmpty(v)) out[k] = v;
        continue;
      }
      if (hollow(v)) continue;
      if (!isObj(v) || k === 'quantIds') {
        out[k] = v;
        continue;
      }
      if (!hasContent(v)) continue;
      if ('params' in v) {
        const c = Object.assign({}, v);
        delete c.params;
        out[k] = c;
      } else out[k] = v;
    }
    return out;
  }
  function recRecord(r) {
    const q = Object.assign({}, r);
    delete q.view;
    // crise ou plage active du tracé = état d'affichage (affichage.json) : regarder une autre crise du tracé ne change pas le
    // dossier. Une crise active encore sans contenu garde son rangement vide : c'est le lien du tracé à la crise.
    delete q.seizureId;
    delete q.periodId;
    q.free = slotRecord(r.free);
    q.sz = {};
    for (const id of Object.keys(r.sz || {})) {
      const sl = slotRecord(r.sz[id]);
      if (Object.keys(sl).length || id === r.seizureId) q.sz[id] = sl;
    }
    {
      const per = {};
      for (const id of Object.keys(r.per || {})) {
        const sl = slotRecord(r.per[id]);
        if (Object.keys(sl).length) per[id] = sl;
      }
      if (Object.keys(per).length) q.per = per;
      else delete q.per;
    } // plages intercritiques : rien d'écrit pour un tracé qui n'en a pas
    for (const k of REC_TOP) {
      const v = r[k];
      if (!isObj(v)) continue;
      if (!hasContent(v)) delete q[k];
      else if ('params' in v) {
        q[k] = Object.assign({}, v);
        delete q[k].params;
      }
    }
    return q;
  }
  /** le dossier tel qu'il s'enregistre (copie de surface : les objets sont ceux du dossier, à ne pas modifier) */
  function recordOf(d) {
    const o = Object.assign({}, d);
    delete o.ui;
    delete o.sliceViews;
    o.explorations = (d.explorations || []).map(e => {
      const c = Object.assign({}, e);
      delete c.views;
      delete c.montageDefault;
      if (Array.isArray(e.recordings)) c.recordings = e.recordings.map(recRecord);
      return c;
    });
    o.seizures = (d.seizures || []).map(z => {
      const c = Object.assign({}, z);
      delete c.views;
      return c;
    });
    return o;
  }
  /** état d'affichage d'un dossier : { v, ui, sliceViews, ex: { <exploration>: { views, montageDefault, rec: { <tracé>: { view, sz | per (crise ou plage active),
   *  slots: { 'free.ei' | 'sz.<crise>.ei' | 'top.esp': { p: réglages } | { s: coquille entière } } } } } }, sz: { <crise>: views } } */
  function viewOf(d) {
    const out = { v: 1, ui: d.ui || {}, sliceViews: d.sliceViews || {}, ex: {}, sz: {} };
    const slots = (sl, pre, acc) => {
      for (const k of Object.keys(sl || {})) {
        const v = sl[k];
        if (k === 'marks' || k === 'quantIds' || !isObj(v) || hollow(v)) continue;
        if (!hasContent(v)) acc[pre + k] = { s: v };
        else if (v.params) acc[pre + k] = { p: v.params };
      }
    };
    for (const e of d.explorations || []) {
      const E = {};
      if (e.views) E.views = e.views;
      if (e.montageDefault) E.montageDefault = e.montageDefault;
      for (const r of e.recordings || []) {
        const R = {},
          acc = {};
        if (r.view) R.view = r.view;
        if (r.seizureId) R.sz = r.seizureId;
        else if (r.periodId) R.per = r.periodId;
        slots(r.free, 'free.', acc);
        for (const id of Object.keys(r.sz || {})) slots(r.sz[id], 'sz.' + id + '.', acc);
        for (const id of Object.keys(r.per || {})) slots(r.per[id], 'per.' + id + '.', acc);
        const top = {};
        for (const k of REC_TOP) if (r[k] !== undefined) top[k] = r[k];
        slots(top, 'top.', acc);
        if (Object.keys(acc).length) R.slots = acc;
        if (Object.keys(R).length) (E.rec = E.rec || {})[r.id] = R;
      }
      if (Object.keys(E).length) out.ex[e.id] = E;
    }
    for (const z of d.seizures || []) if (z.views) out.sz[z.id] = z.views;
    return out;
  }
  /** repose un état d'affichage lu à part sur un dossier qui vient d'être lu ; ce qui ne correspond plus à rien est ignoré */
  function applyView(d, v) {
    if (!v || typeof v !== 'object') return d;
    if (isObj(v.ui)) d.ui = Object.assign({}, d.ui, v.ui);
    if (isObj(v.sliceViews)) d.sliceViews = Object.assign({}, d.sliceViews, v.sliceViews);
    const put = (box, k, x) => {
      const cur = box[k];
      if (x.s) {
        if (hollow(cur) || !isObj(cur)) box[k] = clone(x.s);
        else if (x.s.params && !cur.params) cur.params = clone(x.s.params);
      } else if (x.p) {
        if (isObj(cur)) {
          if (!cur.params) cur.params = clone(x.p);
        } else box[k] = { params: clone(x.p) };
      }
    };
    for (const e of d.explorations || []) {
      const E = v.ex && v.ex[e.id];
      if (!E) continue;
      if (E.views && !e.views) e.views = E.views;
      if (E.montageDefault && !e.montageDefault) e.montageDefault = E.montageDefault;
      for (const r of e.recordings || []) {
        const R = E.rec && E.rec[r.id];
        if (!R) continue;
        if (R.view && !r.view) r.view = R.view;
        if (!r.seizureId && !r.periodId) {
          if (R.sz && r.sz && r.sz[R.sz]) r.seizureId = R.sz;
          else if (R.per && r.per && r.per[R.per]) r.periodId = R.per;
        }
        for (const [path, x] of Object.entries(R.slots || {})) {
          const a = path.split('.'),
            k = a[a.length - 1];
          if (!x || typeof x !== 'object') continue;
          if (a[0] === 'free') put(r.free || (r.free = {}), k, x);
          else if (a[0] === 'top') put(r, k, x);
          else if (a[0] === 'sz' && a.length === 3) {
            r.sz = r.sz || {};
            put(r.sz[a[1]] || (r.sz[a[1]] = {}), k, x);
          } else if (a[0] === 'per' && a.length === 3) {
            r.per = r.per || {};
            put(r.per[a[1]] || (r.per[a[1]] = {}), k, x);
          }
        }
      }
    }
    for (const z of d.seizures || []) if (v.sz && v.sz[z.id] && !z.views) z.views = v.sz[z.id];
    return d;
  }

  Object.assign(S, {
    recordOf,
    viewOf,
    applyView,
  });
  Object.assign(K, {
    REC_TOP,
    hollow,
    isObj,
    hasContent,
    marksEmpty,
    slotRecord,
    recRecord,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
