/* EpiScope — store/implant.js : implantations : schémas, projets d'une SEEG, implantation réelle, côtés, comparaison.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, clone, explorationsSorted, log, now, uid } = S;
  const { fwd } = K;
  const discard = fwd('discard'),
    siteParse = fwd('siteParse'); // autres parties, liées à l’appel

  // ---------------------------------------------------------------- schémas d'implantation
  /** schémas d'implantation du dossier, un par exploration qui en porte un : phase 1 = schéma proposé ; SEEG = implantation
   *  prévue, puis réelle dès qu'une électrode est localisée sur le scanner post-implantation (spec.real) */
  function implantations(d) {
    return explorationsSorted(d)
      .filter(ex => (ex.electrodes || []).length)
      .map(ex => {
        const E = ex.electrodes,
          nReal = E.filter(e => e.real).length;
        return {
          ex,
          n: E.length,
          nReal,
          nPlan: E.filter(e => e.target || (e.plan && e.plan.tip)).length,
          status: ex.kind === 'seeg' ? (nReal ? 'real' : 'planned') : 'proposed',
          source: (ex.implant && ex.implant.source) || null,
          updated: (ex.implant && ex.implant.updated) || '',
          names: E.map(e => e.name),
        };
      });
  }
  // ---------------------------------------------------------------- projet d'implantation / implantation réelle
  /** implantation de référence d'une SEEG : le projet (trajectoires prévues) tant que l'implantation réelle (scanner) n'est
   *  pas adoptée ; à l'adoption, le projet est figé dans ex.implantPlan et seules les électrodes localisées restent */
  function implantState(ex) {
    const I = ex.implant || {},
      E = ex.electrodes || [],
      real = E.filter(e => e.real),
      plan = I.adopted && ex.implantPlan ? ex.implantPlan.electrodes : E.filter(e => e.target || e.plan);
    return {
      adopted: I.adopted || null,
      nReal: real.length,
      nChecked: real.filter(e => e.real.checked).length,
      nPlan: plan.length,
      plan,
      real,
      planOnly: I.adopted ? [] : E.filter(e => !e.real),
    };
  }
  // ---------------------------------------------------------------- projets d'implantation d'une SEEG (v4.7)
  /** Une SEEG peut avoir plusieurs projets d'implantation (variantes discutées) : ex.electrodes porte le projet actif
   *  (ex.project = {id, name, date}), les autres sont rangés dans ex.projects ({id, name, date, electrodes, source}).
   *  Dès qu'une électrode est localisée sur le scanner, le projet actif est celui qui a été posé : plus de bascule
   *  (projectLocked) ; à l'adoption de l'implantation réelle, il est figé dans ex.implantPlan (avec son nom). */
  const projectLocked = ex => !!((ex.implant && ex.implant.adopted) || (ex.electrodes || []).some(e => e.real));
  function ensureProject(ex) {
    if (!Array.isArray(ex.projects)) ex.projects = [];
    if (!ex.project)
      ex.project = { id: uid('P'), name: 'Projet 1', date: (ex.implant && ex.implant.updated) || ex.added || now() };
    return ex.project;
  }
  function projectsOf(ex) {
    const a = ensureProject(ex);
    return [
      Object.assign(
        { active: true, n: (ex.electrodes || []).length, source: (ex.implant && ex.implant.source) || null },
        a
      ),
    ]
      .concat(
        ex.projects.map(p => ({
          id: p.id,
          name: p.name,
          date: p.date,
          n: (p.electrodes || []).length,
          source: p.source || null,
          active: false,
        }))
      )
      .sort(
        (x, y) =>
          String(x.date).localeCompare(String(y.date)) ||
          String(x.name).localeCompare(String(y.name), 'fr', { numeric: true })
      );
  }
  const stashProject = ex => ({
    id: ex.project.id,
    name: ex.project.name,
    date: ex.project.date,
    electrodes: clone(ex.electrodes || []),
    source: (ex.implant && ex.implant.source) || null,
  });
  const loadProject = (ex, p) => {
    ex.electrodes = clone(p.electrodes || []);
    ex.project = { id: p.id, name: p.name, date: p.date };
    ex.implant = Object.assign({}, ex.implant, { source: p.source || null, updated: now() });
  };
  function switchProject(d, ex, id) {
    ensureProject(ex);
    if (ex.project.id === id || projectLocked(ex)) return false;
    const k = ex.projects.findIndex(p => p.id === id);
    if (k < 0) return false;
    const nx = ex.projects[k];
    ex.projects[k] = stashProject(ex);
    loadProject(ex, nx);
    log(d, 'edit', 'exploration', ex.id, `${ex.label} : projet d’implantation « ${nx.name} »`);
    return true;
  }
  /** nouveau projet (vide, ou copie du projet actif) devenant le projet actif */
  function addProject(d, ex, o) {
    o = o || {};
    ensureProject(ex);
    if (projectLocked(ex)) return null;
    const from = ex.project.name,
      used = new Set(projectsOf(ex).map(p => p.name));
    let k = ex.projects.length + 2,
      name = String(o.name || '').trim();
    if (!name) {
      while (used.has('Projet ' + k)) k++;
      name = 'Projet ' + k;
    }
    const els = o.copy ? clone(ex.electrodes || []).map(e => Object.assign(e, { id: uid('el') })) : [];
    ex.projects.push(stashProject(ex));
    ex.electrodes = els;
    ex.project = { id: uid('P'), name, date: now() };
    ex.implant = Object.assign({}, ex.implant, {
      source: o.copy ? { kind: 'copy', label: from } : null,
      updated: now(),
    });
    log(
      d,
      'add',
      'exploration',
      ex.id,
      `${ex.label} : projet d’implantation « ${name} »${o.copy ? ' (copie de « ' + from + ' »)' : ''}`
    );
    return ex.project;
  }
  function renameProject(d, ex, id, name) {
    ensureProject(ex);
    name = String(name || '').trim();
    if (!name) return false;
    const p = ex.project.id === id ? ex.project : ex.projects.find(x => x.id === id);
    if (!p) return false;
    const old = p.name;
    p.name = name;
    if (ex.project.id === id && ex.implantPlan && ex.implantPlan.name === old) ex.implantPlan.name = name;
    log(d, 'edit', 'exploration', ex.id, `${ex.label} : projet « ${old} » renommé « ${name} »`);
    return true;
  }
  /** supprime un projet ; le projet actif est remplacé par le plus récent des autres (ou un projet vide). Le projet retiré va à la
   *  corbeille du dossier (ligne v4 : rien ne se perd), d'où il se restaure parmi les projets de l'exploration. */
  function removeProject(d, ex, id) {
    ensureProject(ex);
    let name;
    if (ex.project.id === id) {
      if (projectLocked(ex)) return false;
      name = ex.project.name;
      const old = stashProject(ex);
      const nx = ex.projects.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
      if (nx) {
        ex.projects = ex.projects.filter(p => p !== nx);
        loadProject(ex, nx);
      } else {
        ex.electrodes = [];
        ex.project = { id: uid('P'), name: 'Projet 1', date: now() };
        ex.implant = Object.assign({}, ex.implant, { source: null, updated: now() });
      }
      ex.projects.push(old);
      discard(d, {
        kind: 'projet d’implantation',
        label: name,
        list: 'explorations',
        id: ex.id,
        field: 'projects',
        item: old,
      });
    } else {
      const p = ex.projects.find(x => x.id === id);
      if (!p) return false;
      name = p.name;
      discard(d, {
        kind: 'projet d’implantation',
        label: name,
        list: 'explorations',
        id: ex.id,
        field: 'projects',
        item: p,
      });
    }
    if (ex.implant && Array.isArray(ex.implant.layers))
      ex.implant.layers = ex.implant.layers.filter(k => k !== 'pj:' + id);
    log(d, 'remove', 'exploration', ex.id, `${ex.label} : projet d’implantation « ${name} » supprimé`);
    return true;
  }
  const projectElectrodes = (ex, id) => {
    ensureProject(ex);
    return ex.project.id === id ? ex.electrodes || [] : (ex.projects.find(p => p.id === id) || {}).electrodes || [];
  };
  /** côté des électrodes reconstruites relu sur leur géométrie (SV.Side.of : sortie du crâne, puis majorité des plots — jamais la
   *  pointe seule, qui peut franchir la ligne médiane) ; lat(p) = abscisse signée par rapport à la ligne médiane du patient.
   *  Un côté choisi à la main est gardé. → nombre de côtés changés. À appliquer aux électrodes du dossier ET à celles de l'espace
   *  de travail ouvert, sinon l'espace de travail réécrit l'ancien côté au prochain enregistrement. */
  /** o.dry : compter seulement (rien n'est écrit) */
  function fixSides(specs, lat, o) {
    let n = 0;
    for (const s of specs || []) {
      if (!s || !s.real || !s.real.contacts || !s.real.contacts.length || s.hemiManual) continue;
      const g = SV.Side.of(s.real, lat);
      if (g && g !== s.hemi) {
        if (!(o && o.dry)) s.hemi = g;
        n++;
      }
    }
    return n;
  }
  /** valeurs d'un jeu d'analyses à montrer : celles dont l'électrode existe encore dans l'exploration → { keys, hidden }. Les valeurs
   *  d'une électrode retirée restent dans le jeu (elles reviennent avec l'électrode restaurée) mais ne se montrent plus. Une clé qui
   *  n'est pas un site d'électrode, ou une exploration sans aucune électrode, ne masque rien. */
  function quantLive(q, electrodes) {
    const names = new Set((electrodes || []).map(e => e.name)),
      all = Object.keys((q && q.values) || {});
    if (!names.size) return { keys: all, hidden: 0 };
    const keys = all.filter(k => {
      const p = siteParse(k);
      return !p || !p.e || names.has(p.e);
    });
    return { keys, hidden: all.length - keys.length };
  }
  function adoptRealImplant(d, ex, by) {
    const E = ex.electrodes || [];
    if (!E.some(e => e.real)) return null;
    ex.implantPlan = {
      date: now(),
      by: by || '',
      name: ex.project ? ex.project.name : '',
      electrodes: E.filter(e => e.target || e.plan).map(e => {
        const c = clone(e);
        delete c.real;
        return c;
      }),
    };
    const removed = E.filter(e => !e.real);
    ex.electrodes = E.filter(e => e.real);
    ex.implant = Object.assign(ex.implant || {}, { adopted: now(), by: by || '', showPlan: false });
    log(
      d,
      'edit',
      'exploration',
      ex.id,
      `implantation réelle adoptée (${ex.electrodes.length} électrodes ; projet conservé : ${ex.implantPlan.electrodes.length}${removed.length ? ', ' + removed.length + ' non posée(s) retirée(s)' : ''})`
    );
    return { kept: ex.electrodes.length, removed };
  }
  function revertToPlan(d, ex) {
    const P = ex.implantPlan;
    if (!P) {
      if (ex.implant) ex.implant.adopted = null;
      return;
    }
    const cur = new Map((ex.electrodes || []).map(e => [e.id, e])),
      out = [];
    for (const p of P.electrodes) {
      const c = cur.get(p.id);
      out.push(c ? Object.assign(clone(p), { real: c.real, name: c.name }) : clone(p));
      cur.delete(p.id);
    }
    for (const c of cur.values()) out.push(c); // électrodes hors projet (reconstruites seulement)
    ex.electrodes = out;
    ex.implantPlan = null;
    ex.implant = Object.assign(ex.implant || {}, { adopted: null });
    log(d, 'edit', 'exploration', ex.id, 'retour au projet d’implantation');
  }
  const implantLabel = (d, ex) => {
    const it = implantations(d).find(x => x.ex === ex);
    return it
      ? `${ex.label} · ${V.implantStatus[it.status]} (${it.status === 'real' ? it.nReal + '/' + it.n : it.n} électrode${it.n > 1 ? 's' : ''})`
      : ex.label;
  };
  /** copie le schéma de fromEx dans toEx : mode 'replace' (défaut) ou 'merge' (ajoute les électrodes absentes, par nom).
   *  Les électrodes copiées redeviennent prévues (position sur le gabarit) et gardent leur origine ; une électrode
   *  localisée sur le scanner sans trajectoire prévue (pas de cible sur le gabarit) n'est pas reprise. */
  function importImplantation(d, fromEx, toEx, mode, source) {
    const have = new Set((toEx.electrodes || []).map(e => e.name)),
      out = { added: 0, skipped: 0, noTarget: 0 };
    const list = [];
    for (const e0 of fromEx.electrodes || []) {
      if (!e0.target && !(e0.plan && e0.plan.tip)) {
        out.noTarget++;
        continue;
      } // trajectoire prévue : sur le gabarit (cible) ou sur le patient (plan)
      if (mode === 'merge' && have.has(e0.name)) {
        out.skipped++;
        continue;
      }
      const e = clone(e0);
      delete e.real;
      e.origin = e0.origin || { explorationId: fromEx.id, label: fromEx.label, id: e0.id, name: e0.name };
      e.id = uid('el');
      e.auto = false;
      list.push(e);
      out.added++;
    }
    toEx.electrodes = mode === 'merge' ? (toEx.electrodes || []).concat(list) : list;
    toEx.implant = Object.assign({}, toEx.implant, {
      source: source || { kind: 'import', explorationId: fromEx.id, label: fromEx.label },
      updated: now(),
    });
    log(
      d,
      'edit',
      'exploration',
      toEx.id,
      `${toEx.label} : schéma repris de ${fromEx.label} (${out.added} électrodes)`
    );
    return out;
  }
  /** comparaison de deux schémas (par origine puis par nom, sans tenir compte du prime typographique) */
  function compareImplantations(a, b) {
    const key = e =>
      String(e.name || '')
        .replace(/['’‘´`]/g, '’')
        .toUpperCase();
    const A = new Map((a || []).map(e => [key(e), e])),
      Bm = new Map((b || []).map(e => [key(e), e]));
    const common = [...A.keys()].filter(k => Bm.has(k)),
      onlyA = [...A.keys()].filter(k => !Bm.has(k)),
      onlyB = [...Bm.keys()].filter(k => !A.has(k));
    return {
      common: common.map(k => Bm.get(k).name),
      onlyA: onlyA.map(k => A.get(k).name),
      onlyB: onlyB.map(k => Bm.get(k).name),
    };
  }

  // ---------------------------------------------------------------- schéma prévu sur papier (retours du 15 décembre, soir 2)
  /** Le schéma prévu ne vient pas toujours d'EpiScope : il peut être dessiné à la main ou sorti d'un autre logiciel. On le
   *  joint à la SEEG comme une pièce jointe (image ou PDF), rangée par la bibliothèque dans attachments/<id>.<ext> — même
   *  forme que les pièces jointes d'un bilan. Le nom affiché est neutre (jamais le nom du fichier d'origine).
   *  ex.planDocs = [{ id, name, mime, size, file, added, by }] */
  const PLAN_DOC_MIME = m => (/pdf/.test(m || '') ? 'PDF' : /^image\//.test(m || '') ? 'image' : 'fichier');
  function completePlanDocs(ex) {
    if (!Array.isArray(ex.planDocs)) ex.planDocs = [];
    ex.planDocs = ex.planDocs.filter(a => a && typeof a === 'object' && a.file);
    for (const a of ex.planDocs) {
      if (!a.id) a.id = uid('F');
      if (!a.name) a.name = 'Schéma prévu (' + PLAN_DOC_MIME(a.mime) + ')';
    }
    return ex.planDocs;
  }
  const planDocs = ex => (ex && Array.isArray(ex.planDocs) ? ex.planDocs : []);
  /** range des pièces déjà écrites (o : { file, mime, size, by }) ; renvoie les pièces ajoutées */
  function addPlanDocs(d, ex, list) {
    completePlanDocs(ex);
    const n0 = ex.planDocs.length,
      out = (list || [])
        .filter(o => o && o.file)
        .map((o, i) => ({
          id: o.id || uid('F'),
          name: `Schéma prévu ${n0 + i + 1} (${PLAN_DOC_MIME(o.mime)})`,
          mime: o.mime || '',
          size: o.size || 0,
          file: o.file,
          added: now(),
          by: o.by || '',
        }));
    ex.planDocs.push(...out);
    if (out.length)
      log(d, 'add', 'exploration', ex.id, `${ex.label} : schéma prévu joint (${out.map(a => a.name).join(', ')})`);
    return out;
  }
  /** retire une pièce par la corbeille (restaurée avec son fichier, rangé dans trash/ par la bibliothèque) */
  const removePlanDoc = (d, ex, a) =>
    discard(d, { kind: 'attachment', label: a.name, list: 'explorations', id: ex.id, field: 'planDocs', item: a });

  Object.assign(S, {
    completePlanDocs,
    planDocs,
    addPlanDocs,
    removePlanDoc,
    implantations,
    implantState,
    projectLocked,
    ensureProject,
    projectsOf,
    switchProject,
    addProject,
    renameProject,
    removeProject,
    projectElectrodes,
    fixSides,
    quantLive,
    adoptRealImplant,
    revertToPlan,
    implantLabel,
    importImplantation,
    compareImplantations,
  });
  Object.assign(K, {
    stashProject,
    loadProject,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
