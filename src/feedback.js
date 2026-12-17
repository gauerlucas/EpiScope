/* EpiScope — feedback.js : « Faire un retour » — le modèle, sans DOM (testable sous Node).
 *   Un retour = un répertoire logs/retours/<AAAA-MM-JJ_HHMMSS>_<utilisateur>_<id>/ avec retour.json (+ capture.png) :
 *   description de l'utilisateur, et tout ce qu'il faut pour corriger sans lui reposer de questions — version et
 *   construction de l'app, écran et vue ouverts, derniers déplacements et clics, erreurs et avertissements de la console,
 *   SV.U.warned, navigateur et taille d'écran. Jamais d'identité : toutes les chaînes passent par clean() (identité du
 *   dossier ouvert retirée, chemins de l'utilisateur raccourcis) ; seul le code neutre du sujet est noté.
 *   Journal du poste : install(win) garde en mémoire les 100 derniers messages console.error / console.warn, erreurs
 *   non rattrapées et promesses refusées (rien n'est écrit tant que l'utilisateur ne fait pas de retour).
 *   lotText(list) : le lot de « doléances » (LOT.md) que la visionneuse prépare pour la session de correction.
 *   Interface : feedback_ui.js ; visionneuse autonome : feedback_viewer.js.                                              */
(function (factory) {
  const G = typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {});
  factory(G);
  (G._factories = G._factories || {}).feedback = factory; // reprise dans la visionneuse des retours (feedback_viewer.js)
})(function (SV) {
  'use strict';
  const SCHEMA = 'episcope-retour/1';
  const RING = 100,
    TRAIL = 30,
    CLICKS = 25;
  const KINDS = { bug: 'Bug', ui: 'Interface', idea: 'Idée', question: 'Question' };
  const SEVERITY = { block: 'Bloquant', annoy: 'Gênant', minor: 'Mineur' };
  const STATUS = {
    nouveau: 'Nouveau',
    envoyer: 'À envoyer',
    envoye: 'Envoyé',
    traite: 'Traité',
    ecarte: 'Écarté',
  };
  const log = [],
    trail = [],
    clicks = [];
  const pad = n => String(n).padStart(2, '0');
  const cut = (s, n) => {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };

  // ------------------------------------------------------------------ journal du poste (en mémoire seulement)
  function fmtArg(a) {
    if (a instanceof Error) return a.message + (a.stack ? '\n' + a.stack : '');
    if (typeof a === 'string') return a;
    try {
      return JSON.stringify(a);
    } catch (e) {
      return String(a);
    }
  }
  function push(level, args, stack) {
    const msg = cut(Array.prototype.map.call(args, fmtArg).join(' '), 2000);
    const last = log[log.length - 1];
    if (last && last.msg === msg && last.level === level) {
      last.n = (last.n || 1) + 1;
      last.t = new Date().toISOString();
      return;
    }
    const e = { t: new Date().toISOString(), level, msg };
    if (stack) e.stack = cut(stack, 2000);
    log.push(e);
    if (log.length > RING) log.splice(0, log.length - RING);
  }
  let installed = false;
  /** branche le journal sur la console et les erreurs de la page ; la console garde son comportement */
  function install(win) {
    if (installed || !win || !win.console) return;
    installed = true;
    ['error', 'warn'].forEach(level => {
      const orig = win.console[level];
      win.console[level] = function () {
        try {
          push(level, arguments);
        } catch (e) {
          /* le journal ne doit jamais empêcher la console d'écrire : message simplement non gardé */
        }
        return orig.apply(this, arguments);
      };
    });
    if (win.addEventListener) {
      win.addEventListener('error', ev =>
        push(
          'error',
          [ev.message || 'erreur', ev.filename ? '@' + ev.lineno + ':' + ev.colno : ''],
          ev.error && ev.error.stack
        )
      );
      win.addEventListener('unhandledrejection', ev => {
        const r = ev.reason;
        push('error', ['promesse refusée :', r && r.message ? r.message : r], r && r.stack);
      });
    }
  }
  /** déplacement dans l'app (évènement nav:after) */
  function noteNav(loc, screen) {
    const l = {};
    if (loc)
      for (const k of ['stage', 'view', 'part', 'tab', 'list'])
        if (loc[k] != null && loc[k] !== '') l[k] = typeof loc[k] === 'string' ? cut(loc[k], 60) : loc[k];
    trail.push({ t: new Date().toISOString(), screen: screen || '', loc: l });
    if (trail.length > TRAIL) trail.splice(0, trail.length - TRAIL);
  }
  /** clic : description courte de l'élément (balise, id, classes, data-a / data-v, texte d'un bouton) */
  function noteClick(desc) {
    if (!desc) return;
    clicks.push(Object.assign({ t: new Date().toISOString() }, desc));
    if (clicks.length > CLICKS) clicks.splice(0, clicks.length - CLICKS);
  }

  // ------------------------------------------------------------------ nettoyage
  const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** expression des secrets (identité du dossier ouvert, noms affichés de la liste) : espaces souples, casse ignorée */
  function secretRe(secrets) {
    const L = [...new Set((secrets || []).map(s => String(s || '').trim()).filter(s => s.length >= 3))].sort(
      (a, b) => b.length - a.length
    );
    return L.length ? new RegExp(L.map(x => reEsc(x).replace(/\s+/g, '[\\s_.-]+')).join('|'), 'gi') : null;
  }
  /** chaîne nettoyée : secrets remplacés par « ••• », répertoire personnel de l'utilisateur raccourci */
  function cleanText(s, re) {
    if (s == null) return s;
    let t = String(s);
    if (re) t = t.replace(re, '•••');
    return t
      .replace(/([A-Za-z]:\\Users\\)[^\\/\s"']+/gi, '$1…')
      .replace(/(\/(?:home|Users)\/)[^/\s"']+/g, '$1…')
      .replace(/file:\/\/\/[^\s"')]*\/([^/\s"')]+)/g, 'file:///…/$1');
  }
  /** copie profonde d'un objet dont chaque chaîne (clés comprises) est nettoyée */
  function clean(o, secrets) {
    const re = secrets instanceof RegExp ? secrets : secretRe(secrets);
    const walk = v => {
      if (typeof v === 'string') return cleanText(v, re);
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') {
        const out = {};
        for (const k of Object.keys(v)) out[cleanText(k, re)] = walk(v[k]);
        return out;
      }
      return v;
    };
    return walk(o);
  }

  // ------------------------------------------------------------------ un retour
  function newId() {
    return 'r' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6);
  }
  function stamp(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }
  const safeUser = u =>
    String(u || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9-]+/g, '')
      .slice(0, 24) || 'poste';
  /** répertoire du retour, relatif au dossier logs/ */
  function folderOf(r) {
    return 'retours/' + stamp(new Date(r.created)) + '_' + safeUser(r.user) + '_' + r.id;
  }
  /** o : { kind, severity, text, expected, user, app, env, where, capture, secrets, now }
   *  → retour prêt à écrire (nettoyé), avec le journal du poste au moment du retour */
  function build(o) {
    const now = o.now ? new Date(o.now) : new Date();
    const text = String(o.text || '').trim();
    const r = {
      schema: SCHEMA,
      id: o.id || newId(),
      created: now.toISOString(),
      createdLocal: stamp(now).replace(/_(\d\d)(\d\d)(\d\d)$/, ' $1:$2:$3'),
      status: 'nouveau',
      priority: 0,
      note: '',
      kind: KINDS[o.kind] ? o.kind : 'bug',
      severity: SEVERITY[o.severity] ? o.severity : 'annoy',
      title: cut(text.split('\n')[0], 90),
      text,
      expected: String(o.expected || '').trim(),
      user: String(o.user || '').trim() || 'poste',
      app: o.app || {},
      env: o.env || {},
      where: o.where || {},
      trail: o.trail || trail.slice(),
      clicks: o.clicks || clicks.slice(),
      console: o.console || log.slice(),
      warned: o.warned || {},
      capture: o.capture || null,
    };
    r.counts = {
      errors: r.console.filter(e => e.level === 'error').length,
      warnings: r.console.filter(e => e.level === 'warn').length + Object.keys(r.warned).length,
    };
    return clean(r, o.secrets);
  }

  // ------------------------------------------------------------------ visionneuse : édition, sélection, corbeille
  /** champs d'un retour modifiables dans la visionneuse (retours du 16 déc.) ; le journal joint ne se modifie pas */
  const EDITABLE = ['title', 'text', 'expected', 'kind', 'severity', 'status', 'priority', 'note', 'user'];
  /** changements validés : champs connus seulement, type / gravité / état pris dans leurs listes, priorité 0 à 3 ;
   *  un texte changé refait le titre s'il était tiré de l'ancien texte. Modifie r, rend les champs écrits. */
  function patch(r, ch, now) {
    const out = {};
    for (const k of Object.keys(ch || {})) {
      if (!EDITABLE.includes(k)) continue;
      let v = ch[k];
      if ((k === 'kind' && !KINDS[v]) || (k === 'severity' && !SEVERITY[v]) || (k === 'status' && !STATUS[v])) continue;
      if (k === 'priority') v = Math.max(0, Math.min(3, Math.round(+v || 0)));
      else v = String(v == null ? '' : v);
      if (k === 'title') v = cut(v.trim(), 120);
      if (k === 'text' || k === 'expected') v = v.trim();
      if (k === 'user') v = v.trim() || 'poste';
      if (r[k] === v) continue;
      out[k] = v;
    }
    if ('text' in out && !('title' in out)) {
      const was = cut(String(r.text || '').split('\n')[0], 90);
      if (!r.title || r.title === was) out.title = cut(out.text.split('\n')[0], 90);
    }
    if (Object.keys(out).some(k => k !== 'status' && k !== 'priority' && k !== 'note'))
      out.edited = (now ? new Date(now) : new Date()).toISOString();
    Object.assign(r, out);
    return out;
  }
  /** ce que la visionneuse garde dans le navigateur pour un retour lu en archive (non réécrit sur le disque) */
  function localOf(r) {
    const o = {};
    for (const k of EDITABLE.concat(['lot', 'edited', 'deleted'])) if (r[k] !== undefined) o[k] = r[k];
    return o;
  }
  /** Maj + clic : les identifiants entre l'ancre et l'élément cliqué, dans l'ordre affiché (ancre absente : l'élément) */
  function rangeIds(order, a, b) {
    const i = order.indexOf(a),
      j = order.indexOf(b);
    if (j < 0) return [];
    if (i < 0) return [b];
    return order.slice(Math.min(i, j), Math.max(i, j) + 1);
  }
  /** nom du répertoire d'un retour rangé dans logs/corbeille/ (déjà pris : suffixe _2, _3…) */
  function trashName(folder, taken) {
    const b =
      String(folder || '')
        .replace(/\/+$/, '')
        .split('/')
        .pop() || 'retour';
    const T = new Set(taken || []);
    let n = b,
      k = 2;
    while (T.has(n)) n = b + '_' + k++;
    return n;
  }

  // ------------------------------------------------------------------ lot de doléances (LOT.md)
  const line = a => a.filter(Boolean).join(' · ');
  const locText = l =>
    l
      ? Object.keys(l)
          .map(k => k + '=' + l[k])
          .join(' ')
      : '';
  /** texte du lot pour la session de correction : une section par retour, du plus important au moins important */
  function lotText(list, o) {
    o = o || {};
    const sevRank = { block: 0, annoy: 1, minor: 2 };
    const L = list
      .slice()
      .sort(
        (a, b) =>
          (b.priority || 0) - (a.priority || 0) ||
          (sevRank[a.severity] ?? 1) - (sevRank[b.severity] ?? 1) ||
          String(b.created).localeCompare(String(a.created))
      );
    const out = [
      `# Lot de retours EpiScope — ${o.date || new Date().toISOString().slice(0, 10)}`,
      '',
      `${L.length} retour(s), du plus prioritaire au moins prioritaire. Chaque retour : description, ce qui était attendu, ` +
        `écran ouvert, derniers déplacements et clics, erreurs de la console, capture annotée (retours/<répertoire>/capture.png). ` +
        `Données complètes : lot.json.`,
      '',
    ];
    L.forEach((r, i) => {
      const W = r.where || {},
        A = r.app || {},
        E = r.env || {};
      out.push(
        `## ${i + 1}. ${r.title || '(sans titre)'}`,
        '',
        '- ' +
          line([
            KINDS[r.kind] || r.kind,
            SEVERITY[r.severity] || r.severity,
            r.priority ? 'priorité ' + '★'.repeat(r.priority) : '',
            r.createdLocal,
            r.user,
          ]),
        '- ' +
          line([
            'version ' + (A.version || '?'),
            A.build && A.build.sha ? 'construction ' + A.build.sha : '',
            A.mode ? 'bibliothèque : ' + A.mode : '',
          ]),
        '- écran : ' + line([W.screen, locText(W.loc), W.subject ? 'sujet ' + W.subject : '', W.title]),
        '- ' +
          line([
            E.viewport ? 'fenêtre ' + E.viewport.join('×') : '',
            E.screen ? 'écran ' + E.screen.join('×') : '',
            E.dpr ? 'dpr ' + E.dpr : '',
            E.theme,
            E.density,
            E.browser,
          ]),
        '- répertoire : `' +
          (r.folder || '') +
          '`' +
          (r.capture ? ' — capture : `' + r.capture + '`' : ' — sans capture'),
        '',
        '**Description**',
        '',
        r.text || '—',
        ''
      );
      if (r.expected) out.push('**Attendu**', '', r.expected, '');
      if (r.note) out.push('**Note de tri**', '', r.note, '');
      const errs = (r.console || []).filter(e => e.level === 'error' || e.level === 'warn').slice(-15);
      if (errs.length || Object.keys(r.warned || {}).length) {
        out.push('**Console**', '', '```');
        errs.forEach(e =>
          out.push(
            `${e.t ? e.t.slice(11, 19) : ''} ${e.level}${e.n ? ' ×' + e.n : ''} ${e.msg}` +
              (e.stack ? '\n    ' + String(e.stack).split('\n').slice(0, 4).join('\n    ') : '')
          )
        );
        const w = Object.keys(r.warned || {});
        if (w.length) out.push('SV.U.warned : ' + w.map(k => k + '×' + r.warned[k]).join(', '));
        out.push('```', '');
      }
      const tr = (r.trail || []).slice(-8);
      if (tr.length)
        out.push(
          '**Derniers déplacements**',
          '',
          tr.map(x => `- ${x.t ? x.t.slice(11, 19) : ''} ${x.screen || ''} ${locText(x.loc)}`).join('\n'),
          ''
        );
      const ck = (r.clicks || []).slice(-10);
      if (ck.length)
        out.push(
          '**Derniers clics**',
          '',
          ck
            .map(x => `- ${x.t ? x.t.slice(11, 19) : ''} ${x.el || ''}${x.text ? ' « ' + x.text + ' »' : ''}`)
            .join('\n'),
          ''
        );
    });
    return out.join('\n');
  }

  SV.Feedback = {
    SCHEMA,
    KINDS,
    SEVERITY,
    STATUS,
    install,
    noteNav,
    noteClick,
    log: () => log.slice(),
    trail: () => trail.slice(),
    clicks: () => clicks.slice(),
    push,
    secretRe,
    cleanText,
    clean,
    build,
    folderOf,
    safeUser,
    lotText,
    EDITABLE,
    patch,
    localOf,
    rangeIds,
    trashName,
  };
  if (typeof window !== 'undefined') install(window);
});
