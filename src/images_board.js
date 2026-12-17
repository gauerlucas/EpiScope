/* EpiScope — images_board.js (ligne v4, lot 5c) : les images du dossier par temps d'imagerie, avec l'état d'espace de chacune.
 *   Depuis le retour de l'auteur du 4 décembre il n'y a plus de carte « Images par temps » à part : la liste des images de l'écran
 *   Imagerie (imaging_ui.js) se range par temps — le plus récent en haut — ou par type, et reprend d'ici ses groupes (imTimeGroups)
 *   et la pastille du lien de chaque image vers la référence (imLinkChip). Ce qu'ils montrent vient de
 *   `S.imagesBoard` (store.js) — le temps de chaque image, l'ancre du temps, la transformation en service vers la référence et son
 *   état (validée, à vérifier, faite sur une autre référence, absente), et le passage T1 → MNI. Elle dit aussi quand un temps est
 *   loin de la référence chez un enfant : une image recalée rigidement sur un cerveau qui a grandi. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  if (!A || !S) return;
  const fd = s => {
    if (!s) return '';
    const d = new Date(s + 'T12:00:00');
    return isNaN(d) ? s : d.toLocaleDateString(SV.LOC);
  };
  const STATE = {
    ref: ['tm-validated', 'référence', 'image de référence du dossier : les positions s’expriment dans son repère'],
    ok: ['tm-validated', 'recalée · validée', 'transformation en service vers la référence, validée'],
    check: ['tm-check', 'recalée · à vérifier', 'transformation en service vers la référence, pas encore validée'],
    other: [
      'tm-stale',
      'autre référence',
      'recalée, mais sur une autre image que la référence d’aujourd’hui : à recaler',
    ],
    none: ['tm-auto', 'à recaler', 'jamais recalée sur la référence : elle ne peut pas se superposer aux autres'],
  };
  const SHORT = { ref: 'référence', ok: 'recalée ✓', check: 'à vérifier', other: 'autre réf.', none: 'à recaler' };
  Object.assign(A, {
    /** images du dossier groupées par temps d'imagerie, le plus récent en haut (les images sans date en dernier) :
     *  [{ key, label, sub, growing, items: [image], anchorId }] — même forme que imCategories, pour la liste de l'écran Imagerie */
    imTimeGroups(d) {
      const B = S.imagesBoard(d),
        P = B.points
          .slice()
          .sort((a, b) => (a.from ? 0 : 1) - (b.from ? 0 : 1) || String(b.from).localeCompare(String(a.from)));
      return P.map(p => ({
        key: 't:' + p.key,
        label: p.from ? (p.to && p.to !== p.from ? fd(p.from) + ' → ' + fd(p.to) : fd(p.from)) : 'Sans date',
        sub: [
          p.stay ? 'séjour ' + p.stay : '',
          p.apart != null && p.apart >= 0.5
            ? `${String(p.apart).replace('.', ',')} an${p.apart >= 2 ? 's' : ''} de la référence`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
        growing: !!p.growing,
        anchorId: p.anchor ? p.anchor.id : null,
        items: p.rows
          .map(r => r.im)
          .sort(
            (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.ref ? 1 : 0) - (a.ref ? 1 : 0)
          ),
      }));
    },
    /** pastille du lien d'une image vers la référence (S.spaceLink) : état, version en service en infobulle */
    imLinkChip(d, im, extra) {
      const L = S.spaceLink(d, im),
        st = STATE[L ? L.state : 'none'],
        v = L && L.inService,
        ver = v
          ? v.kind === 'fine'
            ? 'version précise (elastix)'
            : v.obj && v.obj.manual
              ? 'recalage sur repères'
              : 'version rapide (rigide)'
          : '';
      // libellé court : la ligne d'une image est étroite (colonne de 250 à 330 px) ; le détail — état en toutes lettres, version — est dans l'infobulle
      return `<span class="tm ${st[0]} im-link" data-state="${L ? L.state : 'none'}" title="${esc([st[2], ver, extra].filter(Boolean).join(' — '))}">${SHORT[L ? L.state : 'none']}</span>`;
    },
  });
  A.IM_GROW_TIP =
    'Temps éloigné de la référence chez un enfant : le cerveau a changé entre les deux. Un recalage rigide de ces images sur la référence est approximatif ; à lire avec prudence.';
})((window.SV = window.SV || {}));
