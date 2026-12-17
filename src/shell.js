/* EpiScope — shell.js (ligne v4) : cadre des vues. Sans DOM.
 *   Trois zones repliables autour des vues : saisie (gauche), panneaux (droite), frise (bas). La disposition est gardée
 *   par utilisateur et par poste de travail (sémiologie, crise SEEG, planification, stimulations…) ; « disposition
 *   d'origine » rend celle du poste. Sur un petit écran, le poste s'ouvre avec ses panneaux d'analyse repliés : rien
 *   n'est retiré, seulement replié. Rangée dans le navigateur (clé sv_shell_v1) jusqu'au lot « Stockage ».
 *   Les vues agrandies prennent toute la zone de travail (ce qu'elles montrent, 3D, coupes ou les deux, se choisit dans
 *   la barre de vue) ; ce n'est pas une disposition gardée. */
(function (SV) {
  'use strict';
  const ZONES = ['left', 'right', 'bottom'],
    SMALL = 1400;
  const WORKSPACES = {
    semio: 'Sémiologie',
    semioSeeg: 'Crise SEEG',
    plan: 'Planification',
    stim: 'Stimulations',
    thermo: 'Thermocoagulations',
    quant: 'Analyses',
  };
  const ZONE_FR = { left: 'la saisie', right: 'les panneaux', bottom: 'la frise' };
  /** zones qui existent dans un poste : les postes d'outils n'ont ni saisie à gauche ni frise */
  const zonesOf = ws => (ws === 'semio' || ws === 'semioSeeg' || !ws ? ZONES.slice() : ['right']);
  const clean = a => ({ left: !!(a && a.left), right: !!(a && a.right), bottom: !!(a && a.bottom) });
  const same = (a, b) => ZONES.every(z => !!a[z] === !!b[z]);
  /** disposition d'origine d'un poste (true = zone repliée) : petit écran → panneaux d'analyse repliés à l'ouverture ;
   *  dans un poste d'outils le panneau de droite est la tâche elle-même, il reste ouvert */
  function preset(ws, width) {
    const small = +width > 0 && +width < SMALL;
    return { left: false, right: small && zonesOf(ws).length > 1, bottom: false };
  }
  /** disposition en service → { left, right, bottom, own } (own : choisie par l'utilisateur, différente de celle d'origine) */
  function arrangement(store, user, ws, width) {
    const a = (((store || {}).users || {})[user || ''] || {})[ws || ''];
    return a ? Object.assign(clean(a), { own: true }) : Object.assign(preset(ws, width), { own: false });
  }
  /** replie ou déplie une zone ; une disposition redevenue celle d'origine n'est plus gardée → le rangement modifié */
  function fold(store, user, ws, zone, on, width) {
    store = store && typeof store === 'object' ? store : {};
    if (!ZONES.includes(zone)) return store;
    const a = clean(arrangement(store, user, ws, width));
    a[zone] = on == null ? !a[zone] : !!on;
    store.users = store.users || {};
    const u = (store.users[user || ''] = store.users[user || ''] || {});
    if (same(a, preset(ws, width))) delete u[ws || ''];
    else u[ws || ''] = a;
    return store;
  }
  /** disposition d'origine du poste : la disposition gardée est oubliée */
  function reset(store, user, ws) {
    const u = ((store || {}).users || {})[user || ''];
    if (u) delete u[ws || ''];
    return store || {};
  }
  SV.Shell = { ZONES, SMALL, WORKSPACES, ZONE_FR, zonesOf, preset, arrangement, fold, reset };
})(typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {}));
