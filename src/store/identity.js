/* EpiScope — store/identity.js : identité et code du sujet, zone identifiante, archive anonymisée.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { now } = S;

  // ---------------------------------------------------------------- identité et code du sujet (v1.1.0)
  /** zone d'identité : seul endroit des données identifiantes (jamais dans un nom de fichier, un export de recherche, un
   *  instantané de staff ou un rapport anonymisé) ; le pseudonyme (patient.pseudo) reste le libellé d'affichage */
  function newIdentity() {
    return { lastName: '', firstName: '', birthDate: '', ipp: '', notes: '' };
  }
  function newDev() {
    return { id: '', asd: '', spasms: '', language: '', behavior: '' };
  }
  function newPathway() {
    return { status: '', reason: '', date: '', text: '', at: '' };
  }
  function newResection() {
    return { explorationId: null, contacts: [], cavity: null, inside: {} };
  }
  /** préfixe de site : lettres et chiffres, 1 à 8, en majuscules (étiquette BIDS « sub- ») */
  const cleanSite = s =>
    String(s || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
  /** code du sujet : { site, n, code (numéro sur digits chiffres), label = site + code, at } */
  function makeSubject(site, n, digits) {
    site = cleanSite(site) || 'HFAR';
    n = Math.max(1, n | 0);
    const code = String(n).padStart(Math.max(1, digits | 0 || 4), '0');
    return { site, n, code, label: site + code, at: now() };
  }
  const subjectLabel = d => (d && d.subject && d.subject.label) || '';
  /** nom affiché : « Prénom NOM » d'après l'identité, sinon pseudonyme, sinon code ; anon = vrai → code seulement
   *  (masquage pour un partage d'écran, un export vers l'extérieur ou un rapport anonymisé) */
  function displayName(d, anon) {
    if (!d) return '';
    const code = subjectLabel(d),
      P = d.patient || {};
    if (anon) return code || 'Patient';
    const I = d.identity || {},
      nm = [
        String(I.firstName || '').trim(),
        String(I.lastName || '')
          .trim()
          .toUpperCase(),
      ]
        .filter(Boolean)
        .join(' ');
    return nm || P.pseudo || code || 'Patient';
  }
  /** chaînes identifiantes d'un dossier : nom, prénom, IPP, date de naissance sous plusieurs écritures, ancien pseudonyme */
  function secretsOf(d) {
    const I = (d && d.identity) || {},
      P = (d && d.patient) || {},
      code = subjectLabel(d),
      bd = String(I.birthDate || ''),
      m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bd);
    return [
      I.lastName,
      I.firstName,
      I.ipp,
      bd,
      m && `${m[3]}/${m[2]}/${m[1]}`,
      m && `${m[3]}.${m[2]}.${m[1]}`,
      m && `${m[3]}.${m[2]}.${m[1].slice(2)}`,
      m && `${m[1]}${m[2]}${m[3]}`,
      P.pseudo && P.pseudo !== code ? P.pseudo : '',
    ]
      .map(s => String(s || '').trim())
      .filter(s => s.length >= 3);
  }
  /** texte d'où l'identité du patient est retirée (remplacée par son code) : noms de pièces jointes, titres importés */
  function scrub(d, s) {
    const L = secretsOf(d).sort((a, b) => b.length - a.length);
    if (!L.length || s == null) return s;
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      code = subjectLabel(d) || 'patient';
    return String(s).replace(new RegExp(L.map(x => esc(x).replace(/\s+/g, '[\\s_.-]+')).join('|'), 'gi'), code);
  }
  /** copie anonymisée d'un dossier pour un partage extérieur : identité vidée, pseudonyme = code, toute occurrence du nom,
   *  du prénom, de l'IPP, de la date de naissance ou de l'ancien pseudonyme remplacée par le code dans tous les textes
   *  (journal compris). Les fichiers (en-têtes EDF, vidéos) sont traités par l'export (library.exportBundle). */
  function anonymize(d0) {
    return anonymizer(d0).d;
  }
  /** v2.1.1 : anonymisation d'un dossier ET de ses chemins de fichiers. paths = fichiers du dossier (archive) ; renvoie
   *  { d, pathMap } : un chemin qui contient le nom, le prénom, l'IPP, la date de naissance ou l'ancien pseudonyme (dérivés
   *  d'avant le code neutre « sub-<pseudonyme>_… », pièces jointes au nom d'origine) est renommé — le secret remplacé par le
   *  code, mot entier seulement pour ne pas toucher aux chemins fixes (derivatives/anat…) — et toute référence du dossier à
   *  ce chemin suit le même renommage. Les autres textes sont anonymisés comme avant. */
  function anonymizer(d0, paths) {
    const d = JSON.parse(JSON.stringify(d0)),
      code = subjectLabel(d) || 'Patient',
      I = d.identity || {},
      P = d.patient || {};
    const bd = String(I.birthDate || ''),
      m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bd);
    const secrets = [
      I.lastName,
      I.firstName,
      I.ipp,
      bd,
      m && `${m[3]}/${m[2]}/${m[1]}`,
      m && `${m[3]}.${m[2]}.${m[1]}`,
      P.pseudo !== code ? P.pseudo : '',
    ]
      .concat(
        String(P.pseudo || '')
          .split(/\s+/)
          .filter(w => P.pseudo !== code && w.length > 2)
      )
      .map(s => String(s || '').trim())
      .filter(s => s.length > 1)
      .sort((a, b) => b.length - a.length);
    // texte libre : un secret court (≤ 3 lettres, prénom bref) en mot entier seulement, pour ne pas couper « anatomie » ou « analyse »
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      re = secrets.length
        ? new RegExp(
            secrets.map(s => (s.length > 3 ? esc(s) : '(?<![\\p{L}])' + esc(s) + '(?![\\p{L}])')).join('|'),
            'giu'
          )
        : null;
    // chemins : secrets et leurs formes collées (« sub-NomPrenom », accents retirés), en mot entier (lettres autour exclues)
    const flat = s =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]/g, '');
    const glued = [
      P.pseudo !== code ? P.pseudo : '',
      [I.lastName, I.firstName].join(' '),
      [I.firstName, I.lastName].join(' '),
    ]
      .map(flat)
      .filter(s => s.length > 2);
    const pSecrets = [...new Set(secrets.concat(glued, secrets.map(flat)).filter(s => s && s.length > 2))].sort(
      (a, b) => b.length - a.length
    );
    const pRe = pSecrets.length
      ? new RegExp('(?<![\\p{L}])(' + pSecrets.map(esc).join('|') + ')(?![\\p{L}])', 'giu')
      : null;
    // un secret d'au moins 4 caractères resté collé dans le nom du fichier (dernier segment) est remplacé aussi
    const long = secrets.filter(s => s.length > 3),
      lRe = long.length ? new RegExp(long.map(esc).join('|'), 'gi') : null;
    const anonPath = p => {
      let q = pRe ? p.replace(pRe, code) : p;
      const i = q.lastIndexOf('/') + 1;
      if (lRe) q = q.slice(0, i) + q.slice(i).replace(lRe, code);
      return q;
    };
    const pathMap = new Map();
    for (const p of paths || []) {
      const q = anonPath(p);
      if (q !== p) pathMap.set(p, q);
    }
    // chemin = fichier de l'archive, ou chaîne d'allure « dossier/…/fichier.ext » (fichier absent d'un export allégé) : jamais
    // le remplacement en sous-chaîne du texte libre, qui coupait « derivatives/anat/… » quand un prénom court s'y trouvait
    const known = new Set(paths || []),
      looksPath = v => v.length < 400 && !/[\n\r]/.test(v) && /^[^/\s][^\n]*\/[^/\n]*\.[A-Za-z0-9]{1,8}$/.test(v);
    const walkP = o => {
      const fix = v => (known.has(v) ? pathMap.get(v) || v : looksPath(v) ? anonPath(v) : re ? v.replace(re, code) : v);
      if (Array.isArray(o)) {
        for (let i = 0; i < o.length; i++) {
          if (typeof o[i] === 'string') o[i] = fix(o[i]);
          else if (o[i] && typeof o[i] === 'object') walkP(o[i]);
        }
        return;
      }
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === 'string') o[k] = fix(v);
        else if (v && typeof v === 'object') walkP(v);
      }
    };
    if (re || pRe) walkP(d);
    d.identity = newIdentity();
    d.patient.pseudo = code;
    d.anonymized = { at: now(), by: 'EpiScope' };
    return { d, pathMap };
  }
  /** date de naissance de l'identité → mois et année du patient (âge, frise) ; vrai si quelque chose a changé */
  /** o.dry : dire seulement s'il y a lieu de reprendre (rien n'est écrit) */
  function syncBirth(d, o) {
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String((d.identity || {}).birthDate || ''));
    if (!m) return false;
    const P = d.patient,
      y = m[1],
      mo = String(+m[2]);
    if (P.birthYear === y && P.birthMonth === mo) return false;
    if (o && o.dry) return true;
    P.birthYear = y;
    P.birthMonth = mo;
    return true;
  }

  Object.assign(S, {
    newIdentity,
    newDev,
    newPathway,
    newResection,
    cleanSite,
    makeSubject,
    subjectLabel,
    displayName,
    secretsOf,
    scrub,
    anonymize,
    anonymizer,
    syncBirth,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
