/* method_form.js — ligne v4 (lot 4g) : le formulaire des réglages d'une méthode, dessiné d'après sa fiche du registre.
 *
 *   Les réglages d'une méthode sont décrits une fois dans provenance.js (`params`, `groups`). Ce module en tire les
 *   champs — curseur, nombre, liste, case — avec leurs bornes, leur aide et leur bouton « défaut ». Un panneau écrit à la
 *   main (EI…) y prend ses groupes de réglages ; le panneau commun (method_panel.js) y prend tout son formulaire.
 *
 *   SV.MethodForm.group(méthode, groupe, P, o)   HTML des champs d'un groupe (o.head : avec son titre ; o.def : bouton « défaut »)
 *   SV.MethodForm.html(méthode, P)               tous les groupes, chacun dans son cadre
 *   SV.MethodForm.bind(hôte, méthode, P, fn)     P modifié en place ; fn({ key, group, live }) après chaque changement
 *   SV.MethodForm.text(méthode, P, groupe)       « biais ν 0,5 · seuil λ 8 · τ 1 s » (valeurs en cours)
 *
 *   Un champ porte la classe `p-<clé>` (repère des tests et des panneaux écrits à la main) et `data-k`.
 *   Options de group / html : head (false : sans cadre ni titre), def (false : sans bouton « défaut »), cls (préfixe de
 *   classe à la place de « p- »), off { clé: motif } (champ désactivé, motif en infobulle), labels { clé: { valeur: libellé } }
 *   (libellé d'une option calculé par le panneau), variant (défauts d'une variante de la fiche : `variants` ; aussi 5ᵉ argument
 *   de bind). Une fiche peut poser `when(P)` sur un réglage : le champ n'est dessiné que
 *   s'il rend vrai, et le panneau se redessine quand le réglage dont il dépend change. `scale` : un nombre rangé dans une
 *   unité et montré dans une autre (0,1 s montré « 100 ms » : scale 1000, unit 'ms' ; bornes et pas dans l'unité rangée).  */
(function (SV) {
  'use strict';
  const P0 = SV.Prov,
    esc = SV.U.esc;
  const nf = (v, d) =>
    typeof v === 'number'
      ? v.toLocaleString('fr-FR', {
          minimumFractionDigits: d == null ? 0 : d,
          maximumFractionDigits: d == null ? 3 : d,
        })
      : String(v);
  const optOf = o => (Array.isArray(o) ? o : [o, nf(o)]);
  const attr = (n, v) => (v == null ? '' : ` ${n}="${esc(String(v))}"`);

  /** un champ : libellé, contrôle, unité */
  function field(p, v, o) {
    o = o || {};
    const why = o.off && o.off[p.k],
      tip = attr('title', why || p.help),
      cls = `mf-i ${esc(o.cls || 'p-')}${esc(p.k)}`,
      k = attr('data-k', p.k) + (why ? ' disabled' : ''),
      LB = (o.labels && o.labels[p.k]) || {};
    if (p.kind === 'range')
      return `<label class="ie-sl"${tip}>${esc(p.label)} <input type="range" class="${cls}"${k}${attr('min', p.min)}${attr('max', p.max)}${attr('step', p.step)} value="${esc(String(v))}"><output>${esc(nf(v, p.digits))}${p.unit ? ' ' + esc(p.unit) : ''}</output></label>`;
    if (p.kind === 'select')
      return `<label${tip}>${esc(p.label)} <select class="${cls}"${k}>${(p.options || [])
        .map(optOf)
        .map(
          ([val, lab]) =>
            `<option value="${esc(String(val))}"${val === v ? ' selected' : ''}>${esc(LB[val] != null ? LB[val] : lab)}</option>`
        )
        .join('')}</select></label>`;
    if (p.kind === 'check')
      return `<label class="mf-ck"${tip}><input type="checkbox" class="${cls}"${k}${v ? ' checked' : ''}> ${esc(p.label)}</label>`;
    const sc = p.scale || 1,
      sh = x => (x == null ? null : Math.round(x * sc * 1e6) / 1e6);
    return `<label${tip}>${esc(p.label)} <input type="number" class="${cls}"${k}${attr('min', sh(p.min))}${attr('max', sh(p.max))}${attr('step', sh(p.step))} value="${esc(String(sh(v)))}">${p.unit ? ' ' + esc(p.unit) : ''}</label>`;
  }
  /** valeurs par défaut d'un groupe, en clair (infobulle du bouton « défaut ») */
  const defText = (method, g, variant) => {
    const D = P0.defaults(method, g, variant);
    return P0.spec(method)
      .filter(p => (p.group || '') === g)
      .map(p => {
        const d = D[p.k];
        return `${p.name || p.label} ${p.kind === 'select' ? optOf((p.options || []).find(o => optOf(o)[0] === d) || d)[1] : p.kind === 'check' ? (d ? 'oui' : 'non') : nf(d * (p.scale || 1)) + (p.unit ? ' ' + p.unit : '')}`;
      })
      .join(' · ');
  };

  const M = {
    /** champs d'un groupe : les curseurs d'abord (une ligne chacun), puis nombres, listes et cases sur une ligne, avec « défaut » */
    group(method, g, P, o) {
      o = o || {};
      const G = P0.groupsOf(method).find(x => x[0] === g);
      if (!G) return '';
      const [, title, L0] = G,
        L = L0.filter(p => typeof p.when !== 'function' || p.when(P || {})),
        val = p => (P && P[p.k] != null ? P[p.k] : p.def),
        wide = L.filter(p => p.kind === 'range'),
        row = L.filter(p => p.kind !== 'range');
      const body =
        wide.map(p => field(p, val(p), o)).join('') +
        (row.length || o.def !== false
          ? `<div class="ctrl-row">${row.map(p => field(p, val(p), o)).join('')}${o.def !== false ? `<button type="button" class="mf-def"${attr('data-g', g)}${attr('title', defText(method, g, o.variant))}>défaut</button>` : ''}</div>`
          : '');
      return o.head === false
        ? body
        : `<div class="ie-sec mf-g"${attr('data-g', g)}><div class="ie-sh">${esc(title)}</div>${body}</div>`;
    },
    html(method, P, o) {
      return P0.groupsOf(method)
        .map(([g]) => M.group(method, g, P, o))
        .join('');
    },
    /** lie les champs présents dans l'hôte ; P est modifié en place, borné par la fiche */
    bind(host, method, P, fn, o) {
      if (!host || !P) return;
      const S = new Map(P0.spec(method).map(p => [p.k, p])),
        tell = (key, live) => {
          if (fn) fn({ key, group: key && S.get(key) ? S.get(key).group || '' : null, live: !!live });
        };
      host.querySelectorAll('.mf-i[data-k]').forEach(i => {
        const p = S.get(i.dataset.k);
        if (!p) return;
        const read = () => {
          if (p.kind === 'check') P[p.k] = i.checked;
          else if (p.kind === 'select') {
            const o = (p.options || []).map(optOf).find(x => String(x[0]) === i.value);
            P[p.k] = o ? o[0] : p.def;
          } else {
            const v = parseFloat(String(i.value).replace(',', '.'));
            P[p.k] = isFinite(v) ? v / (p.kind === 'number' ? p.scale || 1 : 1) : P[p.k];
          }
          P0.clean(method, P);
        };
        if (p.kind === 'range') {
          const out = i.nextElementSibling;
          i.onchange = () => {
            read();
            tell(p.k, false);
          };
          i.oninput = () => {
            read();
            if (out) out.textContent = nf(P[p.k], p.digits) + (p.unit ? ' ' + p.unit : '');
            tell(p.k, p.live !== false);
          };
        } else
          i.onchange = () => {
            read();
            if (p.kind === 'number') i.value = String(Math.round(P[p.k] * (p.scale || 1) * 1e6) / 1e6);
            tell(p.k, false);
          };
      });
      host.querySelectorAll('.mf-def[data-g]').forEach(b => {
        b.onclick = () => {
          Object.assign(P, P0.defaults(method, b.dataset.g, o && o.variant));
          if (fn) fn({ key: null, group: b.dataset.g, live: false });
        };
      });
    },
    text(method, P, g) {
      return P0.spec(method)
        .filter(p => g == null || (p.group || '') === g)
        .map(p => {
          const v = P && P[p.k] != null ? P[p.k] : p.def;
          return `${p.name || p.label} ${p.kind === 'select' ? optOf((p.options || []).find(o => optOf(o)[0] === v) || v)[1] : p.kind === 'check' ? (v ? 'oui' : 'non') : nf(typeof v === 'number' ? v * (p.scale || 1) : v) + (p.unit ? ' ' + p.unit : '')}`;
        })
        .join(' · ');
    },
  };
  SV.MethodForm = M;
})((window.SV = window.SV || {}));
