/* EpiScope — core.js : noyau commun (v5)
 *
 *   SV.U      helpers DOM/texte partagés ($, h, esc, fmt…) — les modules peuvent garder leurs alias locaux.
 *   SV.Bus    bus d'évènements nommés : on / off / emit ; « before » en ordre inverse d'inscription, « after » en ordre
 *             d'inscription, ce qui reproduit l'emboîtement des anciennes greffes (dernier chargé = le plus extérieur).
 *   SV.Ext    points d'extension : une méthode complétée par plusieurs modules (base + couches after / guard / around).
 *   SV.Hooks  registre des greffes : chaque réaffectation d'une méthode de SV.app est notée avec le module qui l'a faite
 *             (SV.Hooks.current, posé avant chaque script par index.html / build.py) → SV.Hooks.chain('setWorkMode')
 *             donne la pile des surcharges ; SV.Hooks.wrap(obj, name, fn) est la forme explicite d'une greffe.
 *   SV.Scope  portée des visualisations : ce qu'une vue a le droit de montrer selon l'étape du parcours (phase 1, SEEG,
 *             staff, chirurgie) et le mode de travail ; retire les couches d'autres étapes (thermocoagulations,
 *             quantifications, peinture d'une résection…) qui « bavaient » d'une vue à l'autre.
 *   SV.Clip   copie de l'image d'une vue vers le presse-papiers (entrées « Copier » des menus des vues).                 */
(function (SV) {
  'use strict';
  // ================================================================ helpers partagés
  const $ = id => document.getElementById(id);
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const esc = s =>
    String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC);
  };
  const LS = {
    get(k) {
      try {
        return JSON.parse(localStorage.getItem(k));
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
      }
    },
    del(k) {
      try {
        localStorage.removeItem(k);
      } catch (e) {
        /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
      }
    },
  };
  // v1.0.1 — polarité des tracés EEG / SEEG : convention clinique « négatif en haut » (une valeur positive descend).
  // Tous les dessins de signal passent par SV.Wave (visionneuse, volet Tracé, moyennes de pointes, captures) ; les données ne
  // changent jamais. Réglage mémorisé sur le poste (localStorage) en attendant les réglages de la bibliothèque.
  let _negUp = true;
  try {
    _negUp = localStorage.getItem('sv_polarity') !== 'posup';
  } catch (e) {
    /* hors navigateur */
  }
  SV.Wave = {
    get negUp() {
      return _negUp;
    },
    set negUp(v) {
      _negUp = !!v;
      try {
        localStorage.setItem('sv_polarity', _negUp ? 'negup' : 'posup');
      } catch (e) {
        /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
      }
    },
    /** +1 : une valeur positive est dessinée vers le bas (négatif en haut) ; −1 : positif en haut */
    sign() {
      return _negUp ? 1 : -1;
    },
    /** ordonnée écran d'une valeur v (même unité que ppu⁻¹) autour de la ligne de base yc */
    y(v, yc, ppu) {
      return yc + (_negUp ? 1 : -1) * v * ppu;
    },
    label() {
      return _negUp ? 'négatif en haut (convention EEG)' : 'positif en haut';
    },
  };
  SV.U = {
    $,
    h,
    esc,
    fmtDate,
    LS,
    debounce(fn, ms) {
      let t;
      return function () {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, arguments), ms);
      };
    },
    /** erreur rattrapée qui n'arrête pas l'application (refonte, étape 6 : plus de « catch » muet) : une trace dans la console,
     *  une seule fois par endroit, comptée dans SV.U.warned (lu par les essais : EpiTest). where = « module.fonction ». */
    warn(where, e) {
      const W = SV.U.warned;
      W[where] = (W[where] || 0) + 1;
      if (W[where] === 1) console.warn('[EpiScope] ' + where + ' :', e && e.message ? e.message : e);
      return null;
    },
    warned: {},
    /** refus attendu et sans conséquence (lecture d'une vidéo refusée, plein écran refusé, police absente…) : ignoré exprès */
    ignore() {},
  };

  // ================================================================ fenêtres de l'application (refonte, étape 6)
  /** Remplace confirm() et prompt() : une fenêtre de l'app, non bloquante (le reste de la page continue de vivre), lisible
   *  et traduite comme le reste de l'interface. ask(texte, o) → Promise<booléen> ; askText(texte, défaut, o) →
   *  Promise<texte | null>. o : { ok, cancel, danger }. Entrée valide, Échap annule.
   *  Sous automate (navigator.webdriver : tests Playwright) ou quand un essai a remplacé window.confirm / prompt (EpiTest),
   *  la question passe par confirm / prompt du navigateur, que ces essais savent déjà accepter ou refuser ; native = true /
   *  false force l'un ou l'autre (test de la fenêtre elle-même). */
  const NATIVE = typeof window !== 'undefined' ? { confirm: window.confirm, prompt: window.prompt } : {};
  SV.Dialog = {
    native: null,
    useNative() {
      if (this.native != null) return !!this.native;
      return (
        (typeof navigator !== 'undefined' && !!navigator.webdriver) ||
        window.confirm !== NATIVE.confirm ||
        window.prompt !== NATIVE.prompt
      );
    },
    ask(text, o) {
      if (this.useNative()) return Promise.resolve(!!window.confirm(text));
      return this.open(Object.assign({ text }, o || {})).then(v => v === true);
    },
    askText(text, def, o) {
      if (this.useNative()) return Promise.resolve(window.prompt(text, def == null ? '' : String(def)));
      return this.open(Object.assign({ text, input: def == null ? '' : String(def) }, o || {}));
    },
    /** fenêtre ouverte en ce moment (une à la fois ; une nouvelle question attend la réponse à la précédente) */
    _q: Promise.resolve(),
    open(o) {
      const run = () =>
        new Promise(res => {
          const back = h('div', 'svdlg-back'),
            box = h('div', 'svdlg' + (o.danger ? ' danger' : ''));
          box.setAttribute('role', 'dialog');
          box.setAttribute('aria-modal', 'true');
          const txt = h('div', 'svdlg-text');
          txt.textContent = String(o.text == null ? '' : o.text);
          box.appendChild(txt);
          let inp = null;
          if (o.input != null) {
            inp = h('input', 'svdlg-input');
            inp.type = 'text';
            inp.value = o.input;
            box.appendChild(inp);
          }
          const bar = h('div', 'svdlg-btns'),
            no = h('button', 'svdlg-no'),
            ok = h('button', 'svdlg-ok' + (o.danger ? ' danger' : ' primary'));
          no.type = ok.type = 'button';
          no.textContent = o.cancel || 'Annuler';
          ok.textContent = o.ok || 'OK';
          bar.append(no, ok);
          box.appendChild(bar);
          back.appendChild(box);
          const prev = document.activeElement;
          const done = v => {
            window.removeEventListener('keydown', key, true);
            back.remove();
            if (prev && prev.focus && prev.isConnected) prev.focus();
            res(v);
          };
          const yes = () => done(inp ? inp.value : true),
            nope = () => done(inp ? null : false);
          // écouté sur window à la capture : passe avant les raccourcis de la page (posés sur document), qui ne voient
          // aucune touche tant que la fenêtre est ouverte ; la frappe dans le champ (action par défaut) reste permise
          const key = e => {
            e.stopImmediatePropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              nope();
            } else if (e.key === 'Enter' && (e.target === inp || !box.contains(e.target) || e.target === ok)) {
              e.preventDefault();
              yes();
            }
          };
          ok.onclick = yes;
          no.onclick = nope;
          back.addEventListener('pointerdown', e => {
            if (e.target === back) nope();
          });
          window.addEventListener('keydown', key, true);
          document.body.appendChild(back);
          (inp || ok).focus();
          if (inp) inp.select();
        });
      const p = this._q.then(run, run);
      this._q = p.then(SV.U.ignore, SV.U.ignore);
      return p;
    },
  };

  // ================================================================ bus d'évènements
  const subs = new Map();
  SV.Bus = {
    on(ev, fn, tag) {
      if (!subs.has(ev)) subs.set(ev, []);
      subs.get(ev).push({ fn, tag: tag || SV.Hooks.current || '?' });
      return () => this.off(ev, fn);
    },
    off(ev, fn) {
      const l = subs.get(ev);
      if (l)
        subs.set(
          ev,
          l.filter(s => s.fn !== fn)
        );
    },
    /** emit(ev, ctx, payload…) ; les évènements « :before » sont servis en ordre inverse d'inscription */
    emit(ev, ctx) {
      const l = subs.get(ev);
      if (!l || !l.length) return 0;
      const args = Array.prototype.slice.call(arguments, 2),
        list = /:before$/.test(ev) ? l.slice().reverse() : l;
      for (const s of list) {
        try {
          s.fn.apply(ctx, args);
        } catch (e) {
          console.warn('bus ' + ev + ' (' + s.tag + ') :', e);
        }
      }
      return list.length;
    },
    list(ev) {
      return ev
        ? (subs.get(ev) || []).map(s => s.tag)
        : Object.fromEntries([...subs].map(([k, v]) => [k, v.map(s => s.tag)]));
    },
  };

  // ================================================================ registre des greffes
  const chains = new Map();
  SV.Hooks = {
    current: 'core',
    /** note qu'un module réaffecte obj[name] ; appelé par le Proxy de SV.app et par wrap() */
    note(name, tag, kind) {
      if (!chains.has(name)) chains.set(name, []);
      chains.get(name).push({ tag: tag || this.current, kind: kind || 'replace' });
    },
    /** greffe explicite : fn(orig, ...args) ; this = obj */
    wrap(obj, name, fn, tag) {
      const orig = obj[name];
      if (typeof orig !== 'function') throw new Error('Hooks.wrap : ' + name + ' n’est pas une méthode');
      const w = function () {
        const self = this,
          a = Array.prototype.slice.call(arguments);
        return fn.call(
          self,
          function () {
            return orig.apply(self, arguments.length ? arguments : a);
          },
          ...a
        );
      };
      w._wrapped = orig;
      obj[name] = w;
      this.note(name, tag, 'wrap');
      return w;
    },
    chain(name) {
      return (chains.get(name) || []).map(c => c.tag + (c.kind === 'wrap' ? ' (wrap)' : ''));
    },
    /** tableau des méthodes surchargées plusieurs fois (diagnostic : SV.Hooks.report()) */
    report(min) {
      const out = [];
      for (const [k, v] of chains)
        if (v.length >= (min || 2)) out.push({ method: k, n: v.length, by: v.map(c => c.tag).join(' › ') });
      return out.sort((a, b) => b.n - a.n);
    },
    /** enveloppe SV.app dans un Proxy qui trace les réaffectations de méthodes (sans changer le comportement) */
    track(app) {
      const H = this;
      return new Proxy(app, {
        set(t, k, v) {
          if (typeof v === 'function' && typeof t[k] === 'function' && t[k] !== v && !v._wrapped && !v._point)
            H.note(String(k), H.current, 'replace');
          else if (typeof v === 'function' && t[k] === undefined) H.note(String(k), H.current, 'define');
          t[k] = v;
          return true;
        },
      });
    },
  };

  // ================================================================ points d'extension (refonte, étape 2)
  // Une méthode de SV.app que plusieurs modules complètent devient un point : la méthode du module qui la définit est la
  // base, les autres modules s'y inscrivent, dans l'ordre de chargement, par une couche d'une de ces trois sortes :
  //   SV.Ext.after(obj, nom, fn)  : après ce qui est dessous, fn reçoit le résultat puis les arguments, et une valeur
  //                                 rendue autre qu'undefined remplace le résultat (un résultat promesse est attendu) ;
  //   SV.Ext.guard(obj, nom, fn)  : avant ce qui est dessous, fn reçoit les arguments, et true (ou une valeur autre
  //                                 qu'undefined ou false, ou SV.Ext.stop(valeur)) court-circuite ce qui est dessous ;
  //   SV.Ext.around(obj, nom, fn) : autour de ce qui est dessous ; fn.call(app, suite, ...arguments), suite() le lance
  //                                 (suite(a, b…) avec d'autres arguments).
  // Chaque couche enveloppe celles inscrites avant elle : c'est exactement l'emboîtement des anciennes greffes (dernier
  // chargé = le plus extérieur), écrit en clair. SV.Ext.report() liste les points et leurs couches ; SV.Hooks.report()
  // ne compte plus que les greffes restantes.
  const points = new Map();
  const thenable = x => x && typeof x.then === 'function';
  function Stop(value) {
    this.value = value;
  }
  SV.Ext = {
    /** fait de obj[name] un point d'extension (sans effet s'il l'est déjà) ; renvoie la méthode */
    point(obj, name, tag) {
      const cur = obj[name];
      if (typeof cur !== 'function') throw new Error('Ext.point : ' + name + ' n’est pas une méthode');
      if (cur._point) return cur;
      const def = chains.get(name),
        P = { name, base: cur, tag: tag || (def && def.length ? def[0].tag : SV.Hooks.current), layers: [] };
      const run = (self, args, k) => {
        if (k < 0) return P.base.apply(self, args);
        const l = P.layers[k];
        if (l.kind === 'guard') {
          const g = l.fn.apply(self, args);
          return g === undefined || g === false
            ? run(self, args, k - 1)
            : g === true
              ? undefined
              : g instanceof Stop
                ? g.value
                : g;
        }
        // suite() relance avec les mêmes arguments, suite(a, b…) avec d'autres (forme des anciennes greffes SV.Hooks.wrap)
        if (l.kind === 'around')
          return l.fn.call(
            self,
            function () {
              return run(self, arguments.length ? arguments : args, k - 1);
            },
            ...args
          );
        const step = v => {
          const x = l.fn.call(self, v, ...args);
          return thenable(x) ? x.then(y => (y === undefined ? v : y)) : x === undefined ? v : x;
        };
        const r = run(self, args, k - 1);
        return thenable(r) ? r.then(step) : step(r);
      };
      const fn = function () {
        return run(this, arguments, P.layers.length - 1);
      };
      fn._point = P;
      obj[name] = fn;
      points.set(name, P);
      return fn;
    },
    /** valeur rendue par une garde qui court-circuite, même undefined : return SV.Ext.stop(this.autreRendu()) */
    stop(value) {
      return new Stop(value);
    },
    add(kind, obj, name, fn, tag) {
      const P = this.point(obj, name)._point;
      P.layers.push({ kind, fn, tag: tag || SV.Hooks.current });
      return P;
    },
    after(obj, name, fn, tag) {
      return this.add('after', obj, name, fn, tag);
    },
    guard(obj, name, fn, tag) {
      return this.add('guard', obj, name, fn, tag);
    },
    around(obj, name, fn, tag) {
      return this.add('around', obj, name, fn, tag);
    },
    /** couches d'un point, de la base à la plus extérieure */
    layers(name) {
      const P = points.get(name);
      return P
        ? [P.tag + ' (base)'].concat(
            P.layers.map(l => l.tag + (l.kind === 'after' ? '' : l.kind === 'guard' ? ' (garde)' : ' (autour)'))
          )
        : [];
    },
    report() {
      return [...points.values()]
        .map(P => ({ method: P.name, n: P.layers.length, by: this.layers(P.name).join(' › ') }))
        .sort((a, b) => b.n - a.n);
    },
  };

  // ================================================================ portée des visualisations
  /** couches d'une cellule de vue 3D (clés de cfg) regroupées par concept */
  const LAYER_KEYS = {
    network: ['fibers', 'nodes', 'sync', 'netLabels', 'hubLabels'],
    electrodes: ['electrodes', 'labels'],
    stims: ['stims'],
    thermo: ['thermo'],
    quant: ['quant'],
    ccep: ['ccep'],
    zones: ['zones'],
    paint: ['paint'],
  };
  const OFF = {
    fibers: false,
    nodes: false,
    sync: false,
    netLabels: false,
    hubLabels: false,
    electrodes: false,
    labels: false,
    stims: false,
    thermo: false,
    quant: null,
    ccep: false,
    zones: null,
    paint: null,
  };
  const PAINT_OK = {
    surgery: ['intervention', 'preparer', 'presenter', 'synthese'],
    surgery_shot: [],
    surgery_pop: [],
    synthCand: ['synthese'],
    stimCortex: ['stim'],
    esi: ['analyses', 'quant'],
  };
  SV.Scope = {
    /** politique pour l'état courant de l'application → { key, label, kind, wm, allowed:Set, defaults:{}, hidden:[] } */
    policy(app) {
      const loc = app.loc || {},
        st = app.currentStage ? app.currentStage() : null,
        kind = st ? st.kind : 'dossier',
        ex = st && st.obj && st.kind !== 'meeting' && st.kind !== 'procedure' ? st.obj : null;
      const wm = app.ui.wm,
        view = loc.view,
        seeg = kind === 'seeg';
      const allowed = new Set(['network', 'electrodes']),
        defaults = {};
      let label = st ? st.label : 'Dossier';
      if (!seeg) {
        allowed.delete('electrodes');
        Object.assign(defaults, {
          electrodes: false,
          labels: false,
          stims: false,
          thermo: false,
          quant: null,
          ccep: false,
          zones: null,
        });
      } else {
        // SEEG : électrodes toujours, réseau ; les autres couches ne sont montrées d'office que dans la vue qui leur est dédiée
        defaults.electrodes = true;
        if (wm === 'stim') {
          allowed.add('stims');
          allowed.add('paint');
          Object.assign(defaults, { thermo: false, quant: null, zones: null });
        } else if (wm === 'thermo') {
          allowed.add('thermo');
          allowed.add('stims');
          allowed.add('zones');
          Object.assign(defaults, { quant: null });
        } else if (wm === 'quant') {
          allowed.add('quant');
          allowed.add('ccep');
          allowed.add('paint');
          Object.assign(defaults, { stims: false, thermo: false, zones: null });
        } else if (wm === 'plan') {
          Object.assign(defaults, { stims: false, thermo: false, quant: null, ccep: false, zones: null, paint: null });
        } else {
          Object.assign(defaults, { stims: false, thermo: false, quant: null, ccep: false, zones: null });
        } // crise SEEG : électrodes + plots de début ; stimulations, thermocoagulations, quantifications à la demande (SEEG ▾)
      }
      if (app.ui.scopeFree) {
        for (const k of Object.keys(LAYER_KEYS)) allowed.add(k);
      }
      return { key: st ? st.key : 'dossier', label, kind, wm, view, allowed, defaults, exploration: ex };
    },
    /** applique la politique à la vue 3D : retire les couches d'autres étapes des cellules et les peintures orphelines ;
     *  renvoie la liste des couches masquées (pour l'indicateur) */
    apply(app, why) {
      const V3 = app.viewer;
      if (!V3 || !V3.cells) return [];
      const P = this.policy(app),
        hidden = new Set(),
        keep = PAINT_OK;
      for (let i = 0; i < V3.cells.length; i++) {
        const cfg = V3.cells[i].cfg,
          patch = {};
        // crise (sémiologie) : un réseau entièrement éteint est un reliquat d'un mode outil, pas un choix — rallumé
        if ((P.wm === 'semio' || P.wm === 'semioSeeg') && !cfg.fibers && !cfg.nodes && !cfg.sync)
          Object.assign(patch, { fibers: true, nodes: true, sync: true, netLabels: true });
        for (const [k, v] of Object.entries(P.defaults)) {
          if (app.ui.scopeFree && (v === false || v === null)) continue;
          if (cfg[k] === v) continue;
          patch[k] = v;
          if ((v === false || v === null) && !['electrodes', 'labels'].includes(k)) {
            if (cfg[k] != null && cfg[k] !== false) hidden.add(k);
          }
        }
        // peinture : seulement si sa clé est permise dans cette vue
        if (
          cfg.paint &&
          !(
            P.allowed.has('paint') ||
            (keep[cfg.paint] || []).includes(P.view) ||
            (keep[cfg.paint] || []).includes(P.wm) ||
            (/^q:/.test(cfg.paint) && P.wm === 'quant')
          )
        ) {
          patch.paint = null;
          hidden.add('paint');
        }
        if (cfg.quant && patch.quant === undefined && !P.allowed.has('quant') && !app.ui.scopeFree) {
          patch.quant = null;
          hidden.add('quant');
        }
        if (Object.keys(patch).length) V3.setCellConfig(i, patch, true);
      }
      // SEEG : en entrant dans un mode outil, une vue latérale tournée vers l'hémisphère non implanté bascule vers le côté implanté
      if (P.kind === 'seeg' && why === 'workmode' && app.state && (app.state.electrodes || []).length) {
        const hemis = new Set(app.state.electrodes.map(e => e.hemi).filter(Boolean));
        if (hemis.size === 1) {
          const h = [...hemis][0],
            want = h === 'L' ? 'latL' : 'latR',
            wrong = h === 'L' ? 'latR' : 'latL';
          V3.cells.forEach((c, i) => {
            if (c.cfg.view === wrong) V3.setCellConfig(i, { view: want }, true);
          });
        }
      }
      // peintures transitoires d'autres étapes (résection, synthèse) retirées quand on quitte leur vue
      for (const k of Object.keys(V3.paints || {})) {
        const ok = keep[k];
        if (ok && !ok.includes(P.view) && !ok.includes(P.wm)) {
          V3.setPaint(k, null);
          if (app.ui.paintLabel) app.ui.paintLabel = '';
        }
      }
      if (V3.onCellChange && hidden.size) V3.onCellChange();
      const key = P.key + '|' + P.view + '|' + (app.ctx ? app.ctx.seizureId || app.ctx.explorationId : ''),
        prev = app.ui.scopeKey === key ? app.ui.scopeHidden || [] : [];
      app.ui.scope = P;
      app.ui.scopeKey = key;
      app.ui.scopeHidden = [...new Set(prev.concat([...hidden]))];
      if (app.renderScopeLegend) app.renderScopeLegend();
      SV.Bus.emit('scope:applied', app, P, [...hidden], why);
      return [...hidden];
    },
    /** libellé des couches masquées, pour l'indicateur de la vue */
    describe(keys) {
      const N = {
        stims: 'stimulations',
        thermo: 'thermocoagulations',
        quant: 'quantifications',
        ccep: 'réseau CCEP',
        zones: 'zones',
        paint: 'peinture',
        electrodes: 'électrodes',
        labels: 'noms',
      };
      return keys
        .map(k => N[k] || k)
        .filter((x, i, a) => a.indexOf(x) === i)
        .join(', ');
    },
    LAYER_KEYS,
    OFF,
  };

  // ================================================================ côté d'implantation d'une électrode
  /** v5 — le côté (G / D) d'une électrode est géométrique : la sortie du crâne (point d'entrée) et la majorité des plots font
   *  foi ; la pointe seule ne décide pas (une électrode gauche peut franchir la ligne médiane). Le suffixe du nom suit la
   *  convention du centre (prime A’, D/G, ou aucun) et n'est jamais la référence du côté. */
  /** orientation qui montre le mieux des points pondérés (plots d'une analyse, de stimulations…) : le côté qui porte le plus de poids,
   *  puis sa face latérale ou médiale selon que les points sont en dehors ou en dedans du centre de l'hémisphère ; dessus ou dessous
   *  seulement s'ils y sont nettement. pts = [{ p: [x, y, z], w, hemi }] (x négatif à gauche, z vers le haut) ; center = { L, R } =
   *  centre de chaque hémisphère. → 'latL' | 'latR' | 'medL' | 'medR' | 'sup' | 'infRad' */
  SV.bestView = function (pts, center) {
    pts = (pts || []).filter(q => q && q.p);
    if (!pts.length) return 'latL';
    const W = { L: 0, R: 0 },
      side = q => (q.hemi === 'R' ? 'R' : 'L');
    for (const q of pts) W[side(q)] += q.w == null ? 1 : q.w;
    const hm = W.R > W.L ? 'R' : 'L',
      c = (center && center[hm]) || [hm === 'L' ? -32 : 32, -18, 18],
      sx = hm === 'L' ? -1 : 1;
    let lat = 0,
      sup = 0,
      sw = 0;
    for (const q of pts) {
      if (side(q) !== hm) continue;
      const w = q.w == null ? 1 : q.w;
      lat += w * sx * (q.p[0] - c[0]);
      sup += w * (q.p[2] - c[2]);
      sw += w;
    }
    if (!(sw > 0)) return 'lat' + hm;
    lat /= sw;
    sup /= sw;
    if (Math.abs(sup) > 38 && Math.abs(sup) > Math.abs(lat) * 1.6) return sup > 0 ? 'sup' : 'infRad';
    return (lat >= -6 ? 'lat' : 'med') + hm;
  };
  SV.Side = {
    CONV: { prime: 'prime (A à droite, A’ à gauche)', dg: 'D / G (AD, AG)', none: 'aucun suffixe' },
    /** suffixe de nom pour un côté, selon la convention */
    suffix(hemi, conv) {
      conv = conv || 'prime';
      return conv === 'dg' ? (hemi === 'L' ? 'G' : 'D') : conv === 'none' ? '' : hemi === 'L' ? '’' : '';
    },
    name(code, hemi, conv) {
      return String(code) + this.suffix(hemi, conv);
    },
    /** côté que le nom suggère selon la convention (null : le nom ne le dit pas) — indicatif seulement */
    fromName(name, conv) {
      name = String(name || '').trim();
      if (conv === 'dg') {
        const m = name.match(/\d*([DG])$/);
        return m ? (m[1] === 'G' ? 'L' : 'R') : null;
      }
      if (conv === 'none') return null;
      return /[’']$/.test(name) ? 'L' : null;
    },
    /** côté d'après la géométrie. o = { tip, entry, contacts, dir, length } (mm, monde du patient) ; lat(p) = abscisse signée par
     *  rapport à la ligne médiane du patient (négative à gauche ; par défaut x). Entrée franche (≥ 5 mm) → son côté ; sinon
     *  majorité des plots (ou de points le long de la tige) ; sinon la pointe. */
    of(o, lat, minEntry) {
      lat = lat || (p => p[0]);
      minEntry = minEntry == null ? 5 : minEntry;
      if (!o) return 'R';
      const along = o.tip && o.dir && o.length > 0 ? k => o.tip.map((v, i) => v + o.dir[i] * o.length * k) : null;
      const entry = o.entry || (along ? along(1) : null);
      if (entry) {
        const x = lat(entry);
        if (Math.abs(x) >= minEntry) return x < 0 ? 'L' : 'R';
      }
      let pts =
        o.contacts && o.contacts.length
          ? o.contacts
          : along
            ? [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map(along)
            : o.tip
              ? [o.tip]
              : [];
      let nL = 0,
        nR = 0;
      for (const p of pts) {
        const x = lat(p);
        if (x < 0) nL++;
        else if (x > 0) nR++;
      }
      if (nL !== nR) return nL > nR ? 'L' : 'R';
      if (entry) return lat(entry) < 0 ? 'L' : 'R';
      return o.tip && lat(o.tip) < 0 ? 'L' : 'R';
    },
  };

  // ================================================================ presse-papiers : image d'une vue (menus « Copier »)
  SV.Clip = {
    /** copie une image (canvas ou data URL PNG) dans le presse-papiers */
    async copyImage(src) {
      try {
        let blob;
        if (src instanceof HTMLCanvasElement) blob = await new Promise(r => src.toBlob(r, 'image/png'));
        else if (typeof src === 'string') blob = await (await fetch(src)).blob();
        else blob = src;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return true;
      } catch (e) {
        console.warn('copie image :', e);
        return false;
      }
    },
  };

  // ================================================================ zones de texte extensibles (v5.1, partout)
  /** textarea.grow : une ligne au repos si le texte tient, s'allonge à la saisie (Entrée = retour à la ligne) ; sans
   *  ascenseur. Posé automatiquement sur toute zone ajoutée au document. */
  SV.Grow = {
    fit(ta) {
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 2 + 'px';
    },
    bind(ta) {
      if (ta._grow) return;
      ta._grow = true;
      ta.style.overflowY = 'hidden';
      ta.addEventListener('input', () => SV.Grow.fit(ta));
      ta.addEventListener('focus', () => SV.Grow.fit(ta));
      requestAnimationFrame(() => {
        if (ta.offsetParent) SV.Grow.fit(ta);
      });
    },
    auto() {
      const run = SV.U.debounce(() => document.querySelectorAll('textarea.grow').forEach(SV.Grow.bind), 60);
      new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
      run();
    },
  };

  // ================================================================ messages longs : volet en haut de l'écran (v5.1)
  /** Les consignes (plus de ~90 caractères) ne s'affichent plus en bulle au milieu de la vue : volet vert sous la barre du
   *  haut, fermé d'un clic ; « ne plus afficher » les retient (ce poste). Les erreurs restent signalées (volet rouge). */
  const NOTE_KEY = 'sv_notes_off',
    hash = s => {
      let x = 0;
      for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
      return String(x >>> 0);
    };
  SV.Notice = {
    off() {
      try {
        return JSON.parse(localStorage.getItem(NOTE_KEY) || '[]');
      } catch (e) {
        return [];
      }
    },
    reset() {
      try {
        localStorage.removeItem(NOTE_KEY);
      } catch (e) {
        /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
      }
    },
    isError: msg => /impossible|erreur|échec|illisible|introuvable|refus|n.est pas|is not|failed|error/i.test(msg),
    show(msg, o) {
      o = o || {};
      const err = o.error != null ? o.error : this.isError(msg),
        k = hash(msg.replace(/\d+([,.]\d+)?/g, '#'));
      if (!err && this.off().includes(k)) return;
      let el = document.getElementById('svNotice');
      if (!el) {
        el = h('div', 'sv-notice');
        el.id = 'svNotice';
        document.body.appendChild(el);
      }
      el.className = 'sv-notice' + (err ? ' err' : '');
      el.hidden = false;
      el.innerHTML = `<span class="sv-notice-t"></span>${err ? '' : '<label class="sv-notice-off"><input type="checkbox"> ne plus afficher</label>'}<button class="sv-notice-x" title="fermer">✕</button>`;
      el.querySelector('.sv-notice-t').textContent = msg;
      const close = () => {
        el.hidden = true;
        clearTimeout(this._t);
      };
      el.onclick = e => {
        const cb = e.target.closest('.sv-notice-off');
        if (cb) {
          if (e.target.tagName === 'INPUT' && e.target.checked) {
            const L = this.off();
            if (!L.includes(k)) L.push(k);
            try {
              localStorage.setItem(NOTE_KEY, JSON.stringify(L));
            } catch (x) {
              /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
            }
            close();
          }
          return;
        }
        close();
      };
      clearTimeout(this._t);
      this._t = setTimeout(close, o.ms || (err ? 15000 : 12000));
    },
  };

  if (typeof document === 'undefined') return; // chargé hors navigateur (tests)
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => {
      SV.Grow.auto();
    });
  else {
    SV.Grow.auto();
  }
})((window.SV = window.SV || {}));
