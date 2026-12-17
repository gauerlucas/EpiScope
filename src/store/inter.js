/* EpiScope — store/inter.js : intercritique SEEG pointé sur les plots, nature d'un tracé (SEEG / scalp).
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { uid } = S;
  const { fwd } = K;
  const onsetView = fwd('onsetView'),
    siteParse = fwd('siteParse'); // autres parties, liées à l’appel

  // ---------------------------------------------------------------- intercritique SEEG pointé sur les plots (v3.2.0)
  /** fréquence d'un groupe de pointes, vigilance */
  const INTER_FREQ = { frequent: 'fréquentes', occasional: 'occasionnelles', rare: 'rares' },
    INTER_VIG = { V: 'veille', S: 'sommeil', VS: 'veille et sommeil' };
  /** allure d'un rythme lésionnel (auteur, 5 décembre : « éléments lents permanents ou non ») */
  const INTER_COURSE = { permanent: 'permanent', intermittent: 'intermittent' };
  /** ex.inter : textes du tracé de fond, lignes de grapho-éléments (spikes), et depuis la v3.2.0 le pointage des plots —
   *  lesional : { 'A’1': 1 } plots à rythme anormal lésionnel ; groups : [{ id, label, contacts: ['A’1', …], freq, vig,
   *  when (jour / heure, texte), sync (pointes synchrones sur ces plots), text }] groupes de pointes */
  function normalizeInter(I) {
    // en place : les objets (groupes) gardent leur identité (corbeille, références de l'interface)
    if (!I || typeof I !== 'object') I = {};
    for (const [k, v] of Object.entries({
      sampling: '',
      wake: '',
      sleep: '',
      physiological: '',
      slow: '',
      other: '',
      lesionalText: '',
      lesionalCourse: '',
    }))
      if (typeof I[k] !== 'string') I[k] = I[k] == null ? v : String(I[k]);
    if (!I.synth || typeof I.synth !== 'object' || Array.isArray(I.synth)) I.synth = {};
    if (typeof I.synth.text !== 'string') I.synth.text = I.synth.text == null ? '' : String(I.synth.text);
    for (const z of ['irritative', 'lesional'])
      if (!I.synth[z] || typeof I.synth[z] !== 'object' || Array.isArray(I.synth[z])) I.synth[z] = {};
    if (!I.lesional || typeof I.lesional !== 'object' || Array.isArray(I.lesional)) I.lesional = {};
    if (!Array.isArray(I.spikes)) I.spikes = [];
    if (!Array.isArray(I.groups)) I.groups = [];
    for (let i = I.groups.length - 1; i >= 0; i--)
      if (!I.groups[i] || typeof I.groups[i] !== 'object' || Array.isArray(I.groups[i])) I.groups.splice(i, 1);
    I.groups.forEach((g, i) => {
      for (const [k, v] of Object.entries({
        label: 'Groupe ' + (i + 1),
        freq: 'frequent',
        vig: 'VS',
        when: '',
        sync: true,
        text: '',
      }))
        if (g[k] === undefined) g[k] = v;
      if (g.type !== 'rhythm') g.type = 'spike';
      if (g.type === 'rhythm' && !INTER_COURSE[g.course]) g.course = '';
      if (g.periodId === undefined) g.periodId = null;
      if (!g.id) g.id = uid('G');
      g.contacts = Array.isArray(g.contacts) ? [...new Set(g.contacts.map(String))] : [];
    });
    return I;
  }
  /** retours du 4 décembre — plusieurs rythmes lésionnels : un groupe porte `type` — 'spike' (groupe de pointes, par défaut) ou 'rhythm'
   *  (un rythme lésionnel de plus : lent permanent sur des plots, lent intermittent sur d'autres…). Le premier rythme lésionnel reste
   *  `inter.lesional` + `lesionalText`. interRhythms(I) → tous, dans l'ordre : [{ id, label, contacts, text }] (id 'lesional' pour le premier). */
  function addInterGroup(ex, o) {
    const I = (ex.inter = normalizeInter(ex.inter)),
      rh = !!(o && o.type === 'rhythm'),
      base = rh ? 'Rythme lésionnel ' : 'Groupe ',
      n =
        (rh ? I.groups.filter(g => g.type === 'rhythm').length + 1 : I.groups.filter(g => g.type !== 'rhythm').length) +
        1;
    let lab = base + n;
    for (let k = n; I.groups.some(g => g.label === lab); k++) lab = base + (k + 1);
    const g = Object.assign(
      {
        id: uid('G'),
        type: 'spike',
        label: lab,
        contacts: [],
        freq: rh ? '' : 'frequent',
        vig: rh ? '' : 'VS',
        when: '',
        sync: !rh,
        text: '',
        periodId: null,
      },
      rh ? { course: '' } : {},
      o || {}
    );
    I.groups.push(g);
    return g;
  }
  function interRhythms(I) {
    I = normalizeInter(I);
    return [
      {
        id: 'lesional',
        label: 'Rythme anormal lésionnel',
        contacts: Object.keys(I.lesional),
        text: I.lesionalText,
        course: I.lesionalCourse,
        periodId: null,
      },
    ].concat(
      I.groups
        .filter(g => g.type === 'rhythm')
        .map(g => ({
          id: g.id,
          label: g.label,
          contacts: g.contacts,
          text: g.text,
          course: g.course || '',
          periodId: g.periodId || null,
        }))
    );
  }
  /** plot ajouté / retiré d'une catégorie : 'lesional' ou l'id d'un groupe de pointes → true si le plot y est désormais */
  function toggleInterContact(ex, cat, key) {
    const I = (ex.inter = normalizeInter(ex.inter));
    if (cat === 'lesional') {
      if (I.lesional[key]) {
        delete I.lesional[key];
        return false;
      }
      I.lesional[key] = 1;
      return true;
    }
    const g = I.groups.find(x => x.id === cat);
    if (!g) return false;
    const i = g.contacts.indexOf(key);
    if (i >= 0) {
      g.contacts.splice(i, 1);
      return false;
    }
    g.contacts.push(key);
    return true;
  }
  /** Nature d'un tracé : SEEG ('ieeg') ou EEG de scalp ('scalp') — `rec.modality`. Reconnue d'après les noms des voies et
   *  l'exploration (SV.ESI.natureOf) tant que personne ne l'a dite ; dite par l'utilisateur (`rec.modalityBy = 'user'`), elle
   *  n'est plus jamais relue : une SEEG dont les plots s'appellent « T3 », « F7 », « O1 » n'est pas un scalp, et l'inverse.
   *  recNatureAuto(rec, ex) → { nature, why } ; recNature(rec, ex) → { nature, by: 'user' | 'auto', why } ;
   *  setRecNature(rec, 'ieeg' | 'scalp' | '' (reconnaissance automatique), ex) → nature posée. `rec.datatype` (répertoire BIDS
   *  de l'export : eeg / ieeg) suit un choix de l'utilisateur. */
  const REC_NATURE = { ieeg: 'SEEG', scalp: 'EEG de scalp' };
  function recNatureAuto(rec, ex) {
    const E = SV.ESI;
    if (!E || !E.natureOf) return { nature: (rec && rec.modality) || 'ieeg', why: '' };
    return E.natureOf(
      ((rec && rec.channels) || []).map(c => (c && c.name) || c),
      { seeg: !!(ex && ex.kind === 'seeg') }
    );
  }
  function recNature(rec, ex) {
    if (rec && rec.modalityBy === 'user' && REC_NATURE[rec.modality])
      return { nature: rec.modality, by: 'user', why: 'indiquée par l’utilisateur' };
    const a = recNatureAuto(rec, ex);
    return { nature: a.nature, by: 'auto', why: a.why };
  }
  function setRecNature(rec, v, ex) {
    if (!rec) return null;
    if (REC_NATURE[v]) {
      rec.modality = v;
      rec.modalityBy = 'user';
      rec.datatype = v === 'scalp' ? 'eeg' : 'ieeg';
    } else {
      delete rec.modalityBy;
      delete rec.datatype;
      rec.modality = recNatureAuto(rec, ex).nature;
    }
    return rec.modality;
  }
  /** retours du 4 décembre — pointage intercritique en paires ou en plots, comme le début des crises : un site de `inter.lesional` ou
   *  d'un groupe est un plot « B’1 » (lecture en référentiel) ou une paire « B’1-2 » (lecture en bipolaire), mêlés.
   *  sitesToContacts(clés) → plots couverts (une paire donne ses deux plots), sans doublon.
   *  interView(ex, 'ref' | 'bipolar') → par clé de la lecture : { lesional: via | false (tout rythme lésionnel), main: via | false (le
   *  premier, inter.lesional), groups: { id: via } }, via = 'direct' (noté dans
   *  cette lecture), 'plot' ou 'paire' (reporté de l'autre lecture) — mêmes règles que onsetView.
   *  interMarks(ex) → par plot, pour ce qui se place sur un plot (3D, coupes, rapport, concordance) : { lesional: bool, groups: [ids] }. */
  function sitesToContacts(keys) {
    const out = [];
    for (const k of keys || []) {
      const p = siteParse(k);
      if (!p) continue;
      for (const c of p.pair ? [p.e + p.k1, p.e + p.k2] : [p.key]) if (!out.includes(c)) out.push(c);
    }
    return out;
  }
  function interView(ex, mode) {
    const I = normalizeInter(ex && ex.inter),
      out = {},
      els = (ex && ex.electrodes) || [],
      as = keys =>
        onsetView(Object.fromEntries(keys.map(k => [k, 'onset'])), mode === 'bipolar' ? 'bipolar' : 'ref', els);
    const at = k => (out[k] = out[k] || { lesional: false, main: false, groups: {} });
    for (const [k, v] of Object.entries(as(Object.keys(I.lesional)))) {
      const m = at(k);
      m.lesional = m.main = v.via;
    }
    for (const g of I.groups)
      for (const [k, v] of Object.entries(as(g.contacts))) {
        const m = at(k);
        m.groups[g.id] = v.via;
        if (g.type === 'rhythm' && !m.lesional) m.lesional = v.via;
      }
    return out;
  }
  function interMarks(ex) {
    const v = interView(ex, 'ref'),
      out = {};
    for (const [k, m] of Object.entries(v)) out[k] = { lesional: !!m.lesional, groups: Object.keys(m.groups) };
    return out;
  }
  /** ordre naturel des plots (électrode puis numéro) et regroupement en plages : A’1, A’2, A’3, B4 → « A’1-3, B4 » */
  function contactRanges(keys) {
    keys = sitesToContacts(keys); // une paire « B’1-2 » compte pour ses deux plots : une suite de paires s'écrit comme la plage de plots qu'elle couvre
    const by = new Map();
    for (const k of keys) {
      const m = String(k).match(/^(.*?)(\d+)$/);
      if (!m) continue;
      const L = by.get(m[1]) || [];
      L.push(+m[2]);
      by.set(m[1], L);
    }
    const out = [];
    for (const [e, L] of [...by.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }))) {
      L.sort((a, b) => a - b);
      let a = L[0],
        b = L[0];
      const flush = () => out.push(e + (a === b ? a : a + '-' + b));
      for (let i = 1; i < L.length; i++) {
        if (L[i] === b + 1) b = L[i];
        else {
          flush();
          a = b = L[i];
        }
      }
      if (L.length) flush();
    }
    return out.join(', ');
  }
  /** phrases du rapport : zone lésionnelle électrique et zone irritative d'après le pointage */
  function interSummary(ex) {
    const I = normalizeInter(ex && ex.inter),
      groups = I.groups.filter(g => g.contacts.length && g.type !== 'rhythm');
    const SY = I.synth,
      syL = Object.keys(SY.lesional),
      syI = Object.keys(SY.irritative);
    if (syL.length || syI.length || SY.text.trim())
      return {
        synth: true,
        lesional: syL.length ? `Zone lésionnelle électrique : ${contactRanges(syL)}.` : '',
        irritative: [syI.length ? `Zone irritative : ${contactRanges(syI)}.` : '', SY.text.trim()]
          .filter(Boolean)
          .join(' '),
      };
    const lesional = interRhythms(I)
      .filter(r => r.contacts.length)
      .map(
        r =>
          `${r.id === 'lesional' ? 'Rythme anormal d’allure lésionnelle' : r.label}${INTER_COURSE[r.course] ? ' ' + INTER_COURSE[r.course] : ''} sur ${contactRanges(r.contacts)}${r.text ? ' (' + r.text + ')' : ''}.`
      )
      .join(' ');
    const irritative = groups
      .map(g =>
        `${g.label} : ${g.sync ? 'pointes synchrones' : 'pointes'} ${INTER_FREQ[g.freq] || ''} sur ${contactRanges(g.contacts)}${g.vig ? ' (' + (INTER_VIG[g.vig] || g.vig) + ')' : ''}${g.when ? ', ' + g.when : ''}${g.text ? ' — ' + g.text : ''}`.replace(
          /\s+/g,
          ' '
        )
      )
      .join(' ; ');
    return { synth: false, lesional, irritative: irritative ? irritative + '.' : '' };
  }

  Object.assign(S, {
    INTER_FREQ,
    INTER_VIG,
    INTER_COURSE,
    normalizeInter,
    addInterGroup,
    interRhythms,
    toggleInterContact,
    REC_NATURE,
    recNatureAuto,
    recNature,
    setRecNature,
    sitesToContacts,
    interView,
    interMarks,
    contactRanges,
    interSummary,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
