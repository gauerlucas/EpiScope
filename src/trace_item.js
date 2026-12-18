/* EpiScope — trace_item.js (ligne v4, lot 3i) : le tracé dans la crise (docs/V4.md, « Le tracé dans la crise »).
 *   Le volet « Tracé » à côté des vues (quant_trace.js) est le tracé de la crise ouverte, calé sur son heure. Ce module dit
 *   où en est ce tracé et propose la suite, depuis la crise elle-même et non depuis la liste des tracés :
 *   - tracé rattaché : le volet s'ouvre ; « ⤢ » l'ouvre en grand (visionneuse), fermer ramène à la crise ;
 *   - tracé importé après coup (il couvre l'heure de la crise) : « Rattacher » pose le début à l'heure déjà saisie ;
 *   - pas de tracé : la crise se lit hors d'EpiScope — heure, motif et grille de l'implantation ; « Importer le tracé… ».
 *   Regarder n'écrit rien : seul « Rattacher » modifie le dossier. */
(function (SV) {
  'use strict';
  const $ = id => document.getElementById(id),
    A = SV.app,
    S = SV.Store,
    esc = SV.U.esc;
  if (!A || !S) return;
  const f1 = v => (Math.round(v * 10) / 10).toLocaleString(SV.LOC || 'fr-FR', { minimumFractionDigits: 1 });
  const M = {
    /** crise ouverte dans une exploration → { sz, ex, tr } (tr = S.seizureTrace), ou null */
    szTraceNow() {
      const d = this.dossier,
        sid = this.ctx && this.ctx.seizureId,
        ex = this.ieegEx && this.ieegEx();
      if (!d || !sid || !ex || ex.id === S.REPORTED) return null;
      const sz = (d.seizures || []).find(z => z.id === sid);
      return sz ? { sz, ex, tr: S.seizureTrace(d, ex, sz) } : null;
    },
    /** phrase d'état du tracé de la crise ouverte (ligne d'état sous les vues) */
    szTraceText() {
      const N = this.szTraceNow();
      if (!N) return '';
      const t = N.tr;
      return t.state === 'linked'
        ? `Tracé : ${t.rec.title || 'importé'}${t.onset != null ? ' · début marqué à ' + f1(t.onset) + ' s' : ' · début de crise à marquer'}`
        : t.state === 'covering'
          ? `Tracé à rattacher : ${t.rec.title || 'un tracé importé'} couvre l’heure de la crise`
          : N.ex.kind === 'seeg'
            ? 'Sans tracé : lecture hors d’EpiScope (heure, motif, grille)'
            : 'Sans tracé : lecture hors d’EpiScope (heure, motif)';
    },
    /** menu du bouton « Tracé » quand la crise n'a pas (encore) son tracé */
    szTraceMenu(rect) {
      const N = this.szTraceNow();
      if (!N) return;
      const { sz, ex, tr } = N,
        items = [];
      if (tr.state === 'covering') {
        items.push({ head: `« ${tr.rec.title || 'Tracé'} » couvre l’heure de ${sz.label}` });
        items.push({
          label: `Rattacher ce tracé à la crise (début posé à ${f1(tr.t)} s, d’après l’heure saisie)`,
          title:
            'Le début de crise déjà saisi est reporté sur le tracé ; il se corrige ensuite sur le tracé. Les plots pointés sur la grille restent ceux de la crise.',
          run: () => this.szTraceAttach(),
        });
      } else items.push({ head: `${sz.label} : pas de tracé importé` });
      if ((ex.recordings || []).some(r => r !== tr.rec))
        items.push({
          label: 'Choisir un tracé de l’exploration…',
          run: () =>
            setTimeout(
              () =>
                this.szChooseMenu &&
                this.szChooseMenu(
                  rect || ($('btnTrace') ? $('btnTrace').getBoundingClientRect() : { left: 200, bottom: 100 })
                ),
              0
            ),
        });
      items.push({
        label: 'Importer le tracé de cette crise…',
        title: 'Le tracé est rangé dans l’exploration, puis rattaché à la crise',
        run: () => (this.szImportTrace ? this.szImportTrace() : null),
      });
      if (ex.kind === 'seeg')
        items.push({
          label: 'Sans tracé : heure de début, motif et grille de l’implantation',
          title:
            'Une crise lue sur l’écran de l’unité se décrit sans tracé : son heure, son motif de début, et les plots du début et de la propagation pointés sur la grille (onglet SEEG de la crise). Quantifications et sources demandent le tracé.',
          run: () => {
            if (this.setTab) {
              try {
                this.setTab('seegsz');
              } catch (e) {
                /* onglet absent de ce poste */
              }
            }
          },
        });
      const r = rect || ($('btnTrace') ? $('btnTrace').getBoundingClientRect() : { left: 200, bottom: 100 });
      this.popupMenu(items, Math.min(r.left, window.innerWidth - 480), r.bottom + 4);
    },
    /** rattache à la crise ouverte le tracé importé qui couvre son heure ; le début est posé à l'heure déjà saisie */
    szTraceAttach() {
      const N = this.szTraceNow();
      if (!N || N.tr.state !== 'covering') return false;
      const { sz, ex, tr } = N;
      this.edit(
        {
          kind: 'exploration',
          id: ex.id,
          text: `${sz.label} : tracé « ${tr.rec.title || ''} » rattaché, début à ${f1(tr.t)} s`,
        },
        () => this.szAttachToRec(tr.rec, sz.id, tr.t)
      );
      if (this.traceBtnSync) this.traceBtnSync();
      if (this.viewStatus) this.viewStatus();
      if (this.traceToggle) this.traceToggle(true);
      this.toast(`Tracé rattaché à ${sz.label} : début posé à ${f1(tr.t)} s, à ajuster sur le tracé`, 5000);
      return true;
    },
  };
  Object.assign(A, M);
  // le bouton « Tracé » d'une crise est toujours là : il ouvre le volet, ou dit ce qui manque. Seul le bouton change :
  // `traceAvailable` et `traceToggle` gardent leur sens pour le diaporama et les rapports (un tracé rattaché, ou rien).
  if (A.traceBtnSync)
    SV.Ext.around(
      A,
      'traceBtnSync',
      function (orig) {
        const r = orig(),
          b = $('btnTrace'),
          N = b && ['semio', 'semioSeeg'].includes(this.ui.wm) ? this.szTraceNow() : null;
        if (b) {
          const miss = !!(N && N.tr.state !== 'linked');
          if (miss) b.hidden = false;
          b.classList.toggle('todo', !!(N && N.tr.state === 'covering'));
          b.classList.toggle('none', !!(N && N.tr.state === 'none'));
          b.textContent =
            N && N.tr.state === 'covering' ? 'Tracé à rattacher' : N && N.tr.state === 'none' ? 'Tracé…' : 'Tracé';
          if (N) b.title = this.szTraceText();
        }
        return r;
      },
      'trace_item'
    );
  document.addEventListener(
    'click',
    ev => {
      const b = ev.target.closest && ev.target.closest('#btnTrace');
      if (!b || !['semio', 'semioSeeg'].includes(A.ui.wm)) return;
      const N = A.szTraceNow();
      if (N && N.tr.state !== 'linked') {
        ev.preventDefault();
        ev.stopPropagation();
        A.szTraceMenu(b.getBoundingClientRect());
      }
    },
    true
  );
  // volet « Tracé » : « ⤢ » = le même tracé en grand, dans la visionneuse ; la fermer ramène à la crise
  if (A.tracePane)
    SV.Ext.around(
      A,
      'tracePane',
      function (orig) {
        const T = orig(),
          o = T && T.el && T.el.querySelector('.td-open');
        if (o && !o._v4) {
          o._v4 = 1;
          o.textContent = '⤢';
          o.title = 'Le tracé en grand (visionneuse : marques, montage, quantifications) ; la fermer ramène à la crise';
        }
        return T;
      },
      'trace_item'
    );
})((window.SV = window.SV || {}));
