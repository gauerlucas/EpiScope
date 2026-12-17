/* EpiScope — store/reading.js : lecture en paires ou en plots : sites, début de crise d'une lecture à l'autre.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;

  // ================================================================ ligne v4 — lecture en paires ou en plots
  /** Un tracé SEEG se lit en bipolaire (paires de plots voisins) ou en référentiel (plots isolés). Ce que l'on note en le
   *  lisant porte donc sur un « site » : un plot (« B’1 ») ou une paire (« B’1-2 »). siteParse → { e, k, pair: false } ou
   *  { e, k1, k2, pair: true } (clé normalisée dans .key) ; null si ce n'est ni l'un ni l'autre. */
  function siteParse(key) {
    const s = String(key == null ? '' : key)
      .trim()
      .replace(/[’'`´‘]/g, '’');
    let m =
      s.match(
        /^(.*?)(\d+)\s*-\s*(.*?)(\d+)$/
      ); /* le nom répété du second plot est facultatif ; pas de groupe optionnel ici : vide, il était refusé et « 12-13 » se lisait « 12 », « 1 », « 3 » — aucune paire au-delà de 9-10 n'était reconnue */
    if (m && m[1] && (!m[3] || m[3] === m[1]) && +m[2] !== +m[4]) {
      const a = Math.min(+m[2], +m[4]),
        b = Math.max(+m[2], +m[4]);
      return { e: m[1], k1: a, k2: b, pair: true, key: m[1] + a + '-' + b };
    }
    m = s.match(/^(.*?)(\d+)$/);
    return m && m[1] && !/\d\s*-/.test(m[1]) && !/-\s*$/.test(m[1])
      ? { e: m[1], k: +m[2], pair: false, key: m[1] + +m[2] }
      : null;
  }
  const pairKey = (e, k) => e + k + '-' + (k + 1);
  const ONSET_ROLES = ['onset', 'early', 'late'],
    roleRank = r => (r === 'onset' ? 3 : r === 'early' ? 2 : r === 'late' ? 1 : 0);
  /** Début et propagation d'une crise SEEG tels qu'ils se montrent dans une lecture. onset = { site: 'onset' | 'early' | 'late' }
   *  (sz.seeg.onset : plots notés en référentiel, paires notées en bipolaire, mêlés). mode 'bipolar' → une entrée par paire,
   *  'ref' → une entrée par plot : { clé: { role, via } }, via = 'direct' (noté dans cette lecture), 'plot' (paire marquée parce
   *  qu'un de ses plots l'est) ou 'paire' (plot marqué parce qu'une paire qui le contient l'est). Le rôle le plus précoce
   *  l'emporte ; à rôle égal, la marque directe prime. electrodes (facultatif) : borne les paires aux plots qui existent. */
  function onsetView(onset, mode, electrodes) {
    const out = {},
      nOf = new Map(
        (electrodes || []).map(e => [
          String(e.name).replace(/[’'`´‘]/g, '’'),
          e.nContacts ||
            (e.real && e.real.contacts && e.real.contacts.length) ||
            (e.contacts && e.contacts.length) ||
            0,
        ])
      );
    const put = (key, role, via) => {
      const c = out[key];
      if (
        !c ||
        roleRank(role) > roleRank(c.role) ||
        (roleRank(role) === roleRank(c.role) && via === 'direct' && c.via !== 'direct')
      )
        out[key] = { role, via };
    };
    for (const [k0, role] of Object.entries(onset || {})) {
      const p = siteParse(k0);
      if (!p || !roleRank(role)) continue;
      if (nOf.size && !nOf.has(p.e)) continue; // site d'une électrode absente du schéma : n'existe pas pour l'affichage
      if (mode === 'bipolar') {
        if (p.pair) put(p.key, role, 'direct');
        else {
          const n = nOf.get(p.e) || 0;
          if (p.k > 1) put(pairKey(p.e, p.k - 1), role, 'plot');
          if (!n || p.k < n) put(pairKey(p.e, p.k), role, 'plot');
        }
      } else if (p.pair) {
        put(p.e + p.k1, role, 'paire');
        put(p.e + p.k2, role, 'paire');
      } else put(p.key, role, 'direct');
    }
    return out;
  }
  /** rôle de chaque plot, pour ce qui se place sur un plot (vue 3D, coupes, régions, concordance) : { 'B’1': 'onset', … } */
  function onsetByContact(sz, electrodes) {
    const v = onsetView(sz && sz.seeg && sz.seeg.onset, 'ref', electrodes),
      out = {};
    for (const k of Object.keys(v)) out[k] = v[k].role;
    return out;
  }
  /** lecture dans laquelle une crise a été notée : 'bipolar' si elle porte des paires, 'ref' si elle ne porte que des plots, null si rien */
  function onsetReading(sz) {
    const ks = Object.keys((sz && sz.seeg && sz.seeg.onset) || {})
      .map(siteParse)
      .filter(Boolean);
    return !ks.length ? null : ks.some(p => p.pair) ? 'bipolar' : 'ref';
  }
  /** marque suivante d'un site (début → propagation précoce → tardive → rien) ; renvoie le rôle posé, ou null */
  function onsetCycle(sz, key) {
    const p = siteParse(key);
    if (!p) return null;
    const Z = (sz.seeg = sz.seeg || { onset: {} });
    Z.onset = Z.onset || {};
    const cur = Z.onset[p.key],
      nx = cur ? ONSET_ROLES[ONSET_ROLES.indexOf(cur) + 1] : 'onset';
    if (nx) Z.onset[p.key] = nx;
    else delete Z.onset[p.key];
    return nx || null;
  }
  /** où se place une valeur : sur le plot qu'elle quantifie (référentiel), ou entre les deux plots de sa paire (bipolaire).
   *  → { kind: 'plot' | 'paire', p: [x, y, z] } d'après les positions reconstruites, ou null */
  function sitePosition(electrodes, key) {
    const s = siteParse(key);
    if (!s) return null;
    const e = (electrodes || []).find(x => String(x.name).replace(/[’'`´‘]/g, '’') === s.e),
      C = e && e.real && e.real.contacts;
    if (!C) return null;
    if (!s.pair) return C[s.k - 1] ? { kind: 'plot', p: C[s.k - 1].slice(0, 3) } : null;
    const a = C[s.k1 - 1],
      b = C[s.k2 - 1];
    return a && b ? { kind: 'paire', p: [0, 1, 2].map(i => +((a[i] + b[i]) / 2).toFixed(3)) } : null;
  }

  Object.assign(S, {
    siteParse,
    pairKey,
    ONSET_ROLES,
    onsetView,
    onsetByContact,
    onsetReading,
    onsetCycle,
    sitePosition,
  });
  Object.assign(K, {
    roleRank,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
