/* EpiScope — staff_deck.js (v1.1.0) : le diaporama du staff, page par page.
 *   - Surcouche m.deck sur la liste générée (presentSlides, clés stables) : pages masquées, ordre, titres, notes de
 *     discussion, pages libres (titre + texte) ; une page dont la source disparaît est simplement absente, les autres
 *     gardent leur réglage ; une page nouvelle (crise ajoutée…) s'insère à sa place naturelle.
 *       m.deck = { items: { <clé>: { hidden, title, note } }, order: [clés], custom: [{ key: 'c:…', sec, title, text, after }] }
 *   - Préparer : carte « Diapositives » (œil, ↑ ↓, titre, note, aperçu, ＋ page libre, retour à l'ordre automatique).
 *   - Présenter : édition sur place (staff_edit.js : touche E), double-clic sur le titre ; chaque page montrée est
 *     gardée telle qu'affichée (images comprises) ; « Instantané » enregistre ces pages dans staff/<réunion>/ du dossier :
 *     le staff tel que présenté, consultable plus tard même si le dossier a changé (m.snapshots).
 *   Rendu et navigation : staff_present.js.                                                                          */
(function (SV) {
  'use strict';
  const S = SV.Store,
    L = SV.Library,
    Hs = SV.History,
    A = SV.app,
    esc = SV.U.esc,
    $ = id => document.getElementById(id);
  const keyOf = s =>
    s.key || (s.gid ? 'g:' + s.gid : s.kind === 'media' && s.group ? 'media:' + s.group : 't:' + s.sec + '|' + s.title);
  const deckOf = m => {
    m.deck = m.deck || {};
    m.deck.items = m.deck.items || {};
    m.deck.custom = m.deck.custom || [];
    return m.deck;
  };
  const br = s => esc(s).replace(/\n/g, '<br>');
  /** texte d'une page libre : paragraphes, listes « - », titres « # » */
  function textHtml(t) {
    const out = [];
    let ul = null;
    for (const line of String(t || '').split('\n')) {
      const l = line.trim();
      if (/^[-•*]\s+/.test(l)) {
        if (!ul) {
          ul = [];
          out.push(ul);
        }
        ul.push(l.replace(/^[-•*]\s+/, ''));
        continue;
      }
      ul = null;
      if (!l) continue;
      out.push(/^#\s+/.test(l) ? `<h3>${esc(l.replace(/^#\s+/, ''))}</h3>` : `<p class="pr-lead">${esc(l)}</p>`);
    }
    return out
      .map(x => (Array.isArray(x) ? `<ul class="pr-list">${x.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : x))
      .join('');
  }
  /** ordre enregistré appliqué ; une page absente de l'ordre se place après la page qui la précède dans l'ordre automatique */
  function applyOrder(gen, order) {
    if (!order || !order.length) return gen;
    const pos = new Map(order.map((k, i) => [k, i]));
    const out = gen.filter(s => pos.has(keyOf(s))).sort((a, b) => pos.get(keyOf(a)) - pos.get(keyOf(b)));
    gen.forEach((s, i) => {
      if (pos.has(keyOf(s))) return;
      let j = i - 1;
      while (j >= 0 && !out.includes(gen[j])) j--;
      out.splice(j < 0 ? 0 : out.indexOf(gen[j]) + 1, 0, s);
    });
    return out;
  }

  const M = {
    /** pages du staff avec la surcouche ; o.all : garder les pages masquées (marquées hidden) */
    deckSlides(m, o) {
      const D = deckOf(m),
        gen = this.presentSlidesRaw(m);
      for (const c of D.custom) {
        const s = {
          sec: c.sec || 'Discussion',
          title: c.title || 'Page libre',
          key: c.key,
          kind: 'doc',
          custom: true,
          render: el => {
            el.innerHTML = `<div class="pr-doc pr-free">${textHtml(c.text) || '<p class="pr-lead muted">Page à rédiger</p>'}</div>`;
          },
        };
        const at = c.after ? gen.findIndex(x => keyOf(x) === c.after) : -1;
        gen.splice(at < 0 ? gen.length : at + 1, 0, s);
      }
      let out = applyOrder(gen, D.order);
      out.forEach(s => {
        const it = D.items[keyOf(s)] || {};
        s.deckKey = keyOf(s);
        if (it.title) s.title = it.title;
        s.note = it.note || '';
        s.hidden = !!it.hidden;
      });
      return o && o.all ? out : out.filter(s => !s.hidden);
    },
    deckItem(m, key) {
      const D = deckOf(m);
      return D.items[key] || (D.items[key] = {});
    },
    /** ligne v4 : portée de modification du diaporama — fn écrit la surcouche m.deck (ou le staff) */
    deckSave(m, what, fn) {
      return this.edit({ kind: 'meeting', id: m.id, text: what || 'diaporama' }, fn);
    },

    // ================================================================ Préparer : carte « Diapositives »
    renderDeckCard(m, host) {
      if (!host || !m) return;
      const all = this.deckSlides(m, { all: true }),
        D = deckOf(m),
        nh = all.filter(s => s.hidden).length;
      let card = host.querySelector('.st-deck');
      if (!card) {
        card = document.createElement('div');
        card.className = 'card st-deck';
        const anchor = host.querySelector('#stGal');
        (anchor ? anchor.closest('.card') : host.lastElementChild).after(card);
      }
      const snaps = (m.snapshots || []).slice().reverse();
      card.innerHTML = `<div class="card-h">Diapositives <span class="muted">${all.length - nh} montrée${all.length - nh > 1 ? 's' : ''}${nh ? ` · ${nh} masquée${nh > 1 ? 's' : ''}` : ''} · œil : montrer / masquer ; ↑ ↓ : ordre ; clic sur le titre : renommer</span><span class="spacer"></span>
          <button class="mini-btn" data-a="bench" title="Liste, page telle qu’elle sera projetée, captures : l’écran des diapositives">Préparer les diapositives ›</button><button class="mini-btn" data-a="free">＋ Page libre</button>${D.order || Object.keys(D.items).length ? '<button class="mini-btn" data-a="reset" title="ordre, titres et pages masquées automatiques (les notes et pages libres sont gardées)">Ordre automatique</button>' : ''}</div>
        <div class="dk-list">${all
          .map(
            (
              s,
              i
            ) => `<div class="dk-row${s.hidden ? ' off' : ''}" data-k="${esc(s.deckKey)}"><button class="dk-eye" title="${s.hidden ? 'masquée : cliquer pour la montrer' : 'montrée : cliquer pour la masquer'}">${s.hidden ? '○' : '◉'}</button><span class="muted dk-sec">${esc(s.sec)}</span><span class="dk-t" title="cliquer pour renommer">${esc(s.title)}</span>${s.custom ? '<span class="badge">libre</span>' : ''}${s.note ? '<span class="badge" title="' + esc(s.note) + '">note</span>' : ''}<span class="spacer"></span>
          <button class="mini-btn dk-up"${i ? '' : ' disabled'} title="monter">↑</button><button class="mini-btn dk-dn"${i < all.length - 1 ? '' : ' disabled'} title="descendre">↓</button><button class="mini-btn dk-note" title="commentaire de staff sur cette page (affiché dans la page en présentation, repris par les staffs suivants et le compte rendu)">💬</button>${s.custom ? '<button class="mini-btn dk-edit" title="modifier le texte de la page">texte</button><button class="mini-btn danger dk-del" title="supprimer cette page libre">✕</button>' : ''}<button class="mini-btn dk-show" title="présenter à partir de cette page">▶</button></div>`
          )
          .join('')}</div>
        ${snaps.length ? `<div class="card-h" style="margin-top:10px">Instantanés <span class="muted">le staff tel que présenté, pages telles qu’affichées</span></div>${snaps.map(x => `<div class="dk-snap"><span>${esc(SV.Prov ? SV.Prov.day(x.at) : x.at)} ${esc(new Date(x.at).toLocaleTimeString(SV.LOC, { hour: '2-digit', minute: '2-digit' }))}</span><span class="muted">${x.n} page${x.n > 1 ? 's' : ''}${x.by ? ' · ' + esc(x.by) : ''} · EpiScope ${esc(x.app || '')}</span><span class="spacer"></span><button class="mini-btn" data-snap="${esc(x.file)}">Voir</button></div>`).join('')}` : ''}`;
      const rowOf = el => el.closest('.dk-row'),
        sl = k => all.find(s => s.deckKey === k),
        order = () => all.map(s => s.deckKey),
        redraw = () => this.renderDeckCard(m, host);
      card.querySelectorAll('.dk-eye').forEach(
        b =>
          (b.onclick = () => {
            const k = rowOf(b).dataset.k,
              hid = !(deckOf(m).items[k] || {}).hidden;
            this.deckSave(m, 'diaporama : page ' + (hid ? 'masquée' : 'montrée'), () => {
              this.deckItem(m, k).hidden = hid;
            });
            redraw();
          })
      );
      card.querySelectorAll('.dk-up, .dk-dn').forEach(
        b =>
          (b.onclick = () => {
            const k = rowOf(b).dataset.k,
              o = order(),
              i = o.indexOf(k),
              j = i + (b.classList.contains('dk-up') ? -1 : 1);
            if (j < 0 || j >= o.length) return;
            [o[i], o[j]] = [o[j], o[i]];
            this.deckSave(m, 'diaporama : ordre', () => {
              deckOf(m).order = o;
            });
            redraw();
          })
      );
      card.querySelectorAll('.dk-t').forEach(
        t =>
          (t.onclick = async () => {
            const k = rowOf(t).dataset.k,
              s = sl(k),
              v = await SV.Dialog.askText('Titre de la page (vide : titre automatique)', s.title);
            if (v == null) return;
            this.deckSave(m, 'diaporama : titre', () => {
              const c = deckOf(m).custom.find(x => x.key === k);
              if (c) c.title = v.trim() || c.title;
              else this.deckItem(m, k).title = v.trim() || undefined;
            });
            redraw();
          })
      );
      card.querySelectorAll('.dk-note').forEach(
        b =>
          (b.onclick = async () => {
            const k = rowOf(b).dataset.k,
              v = await SV.Dialog.askText(
                'Commentaire de staff sur la page « ' + sl(k).title + ' » (la donnée du dossier n’est pas modifiée)',
                ''
              );
            if (!v || !v.trim()) return;
            const n = this.edit({}, () =>
              SV.Store.addStaffNote(this.dossier, {
                target: 'page:' + k,
                meetingId: m.id,
                text: v,
                by: SV.Library.user || '',
              })
            );
            if (n) {
              this.edit({ kind: 'staffNote', id: n.id, text: 'commentaire de staff' });
              redraw();
            }
          })
      );
      card
        .querySelectorAll('.dk-edit')
        .forEach(b => (b.onclick = () => this.deckEditFree(m, rowOf(b).dataset.k, redraw)));
      card.querySelectorAll('.dk-del').forEach(
        b =>
          (b.onclick = async () => {
            const k = rowOf(b).dataset.k;
            if (!(await SV.Dialog.ask('Supprimer cette page libre ?'))) return;
            this.deckSave(m, 'diaporama : page libre supprimée', () => {
              const D2 = deckOf(m);
              D2.custom = D2.custom.filter(x => x.key !== k);
              if (D2.order) D2.order = D2.order.filter(x => x !== k);
            });
            redraw();
          })
      );
      card.querySelectorAll('.dk-show').forEach(
        b =>
          (b.onclick = () => {
            const k = rowOf(b).dataset.k;
            if (sl(k).hidden) {
              this.toast('Page masquée : la montrer d’abord (œil)', 3000);
              return;
            }
            this.openPresentation(m);
            const P = this._pres;
            if (P) {
              const i = P.slides.findIndex(s => s.deckKey === k);
              if (i >= 0) this.presentShow(i);
            }
          })
      );
      {
        const bb = card.querySelector('[data-a=bench]');
        if (bb) bb.onclick = () => this.go({ stage: 'meet:' + m.id, view: 'diapos' });
      }
      const fr = card.querySelector('[data-a=free]');
      fr.onclick = () => {
        const c = {
          key: 'c:' + S.uid(''),
          sec: 'Discussion',
          title: 'Page libre',
          text: '',
          after: (all.filter(s => !s.hidden).pop() || {}).deckKey || null,
        };
        this.deckSave(m, 'diaporama : page libre', () => {
          deckOf(m).custom.push(c);
          if (deckOf(m).order) deckOf(m).order.push(c.key);
        });
        this.deckEditFree(m, c.key, redraw);
      };
      const rs = card.querySelector('[data-a=reset]');
      if (rs)
        rs.onclick = () => {
          this.deckSave(m, 'diaporama : ordre automatique', () => {
            const D2 = deckOf(m);
            D2.order = null;
            for (const it of Object.values(D2.items)) {
              delete it.hidden;
              delete it.title;
            }
          });
          redraw();
        };
      card.querySelectorAll('[data-snap]').forEach(b => (b.onclick = () => this.openSnapshot(m, b.dataset.snap)));
    },
    // ================================================================ ligne v4 — « Diapositives » : la liste est la projection
    /** état d'une page : prête, à rédiger (conclusion vide, page libre sans texte), masquée */
    deckState(m, s) {
      if (s.hidden) return { k: 'off', l: 'masquée' };
      if (s.custom) {
        const c = deckOf(m).custom.find(x => x.key === s.deckKey);
        if (!c || !String(c.text || '').trim()) return { k: 'todo', l: 'à rédiger' };
      }
      if (s.deckKey === 'concl' && !String(m.conclusion || '').trim()) return { k: 'todo', l: 'à rédiger' };
      return { k: 'ok', l: 'prête' };
    },
    /** pages attendues absentes (S.deckMissing) : d'après le modèle du service pour ce type de staff, à défaut la liste d'usage */
    async deckMissing(m) {
      let sk = null;
      try {
        sk = (((await L.settings()) || {}).staffSkeletons || {})[m.kind || ''] || null;
      } catch (e) {
        sk = null;
      }
      return S.deckMissing(
        this.presentSlidesRaw(m)
          .map(keyOf)
          .concat(deckOf(m).custom.map(c => c.key)),
        sk,
        m.kind || ''
      );
    },
    /** ce qui gênerait la réunion : textes à rédiger, recalages non validés, résultats à vérifier ou périmés */
    deckChecks(m) {
      const d = this.dossier,
        T = SV.Trust,
        out = [],
        all = this.deckSlides(m, { all: true });
      for (const s of all) {
        const st = this.deckState(m, s);
        if (st.k === 'todo') out.push({ t: `« ${s.title} » : à rédiger`, key: s.deckKey });
      }
      if (!T) return out;
      const scope = this.staffScope ? this.staffScope(m) : { explorations: [] };
      const add = (marks, what) => {
        const S2 = T.sum(marks);
        if (S2.stale)
          out.push({ t: `${what} : ${S2.stale} périmé${S2.stale > 1 ? 's' : ''} (une donnée d’entrée a changé)` });
        if (S2.check) out.push({ t: `${what} : ${S2.check} à vérifier` });
      };
      for (const ex of scope.explorations || []) {
        try {
          add(T.ofExploration(d, ex), ex.label);
        } catch (e) {
          console.warn(e);
        }
      }
      return out;
    },
    /** écran « Diapositives » d'un staff : à gauche la liste dans l'ordre de la projection, au centre la page choisie telle
     *  qu'elle sera projetée (le vrai diaporama, réduit), à droite ce qui la concerne et les captures du dossier */
    renderDeckBench(m, box) {
      if (!m || !box) return;
      const d = this.dossier,
        D = deckOf(m),
        all = this.deckSlides(m, { all: true }),
        nh = all.filter(s => s.hidden).length;
      const U = (this.ui.deckSel = this.ui.deckSel || {});
      let cur = all.find(s => s.deckKey === U[m.id]) || all.find(s => !s.hidden) || all[0];
      if (cur) U[m.id] = cur.deckKey;
      const checks = this.deckChecks(m),
        kindFr = (S.V.meeting || {})[m.kind] || 'staff';
      let n = 0,
        lastSec = null;
      const rows = all
        .map((s, i) => {
          const st = this.deckState(m, s),
            head = s.sec !== lastSec ? `<p class="dkb-sec">${esc(s.sec)}</p>` : '';
          lastSec = s.sec;
          if (!s.hidden) n++;
          return `${head}<div class="dk-row dkb-row${s.hidden ? ' off' : ''}${cur && s.deckKey === cur.deckKey ? ' sel' : ''}" data-k="${esc(s.deckKey)}" draggable="true"><span class="dkb-grip" aria-hidden="true" title="glisser pour déplacer">⋮⋮</span><button class="dkb-pick" title="voir cette page telle qu’elle sera projetée"><b>${s.hidden ? '—' : n}</b> ${esc(s.title)}${s.custom ? ' <span class="badge">libre</span>' : ''}</button><span class="dkb-st ${st.k}">${st.l}</span><button class="mini-btn dk-up" aria-label="Monter ${esc(s.title)}"${i ? '' : ' disabled'}>↑</button><button class="mini-btn dk-dn" aria-label="Descendre ${esc(s.title)}"${i < all.length - 1 ? '' : ' disabled'}>↓</button><button class="mini-btn dk-eye" aria-pressed="${!s.hidden}" title="${s.hidden ? 'masquée : la montrer' : 'montrée : la masquer'}">${s.hidden ? 'masquée' : 'montrée'}</button></div>`;
        })
        .join('');
      const notes = cur ? S.notesFor(d, 'page:' + cur.deckKey) : [],
        slots = m.gallerySlots || {},
        scope = this.staffScope ? this.staffScope(m) : { ids: [] };
      const gal = this.presentGalleryList ? this.presentGalleryList(m, scope).filter(g => !g.examId) : [],
        titleOf = k => (all.find(s => s.deckKey === k) || {}).title;
      const shelf = gal
        .map(g => {
          const sl = slots[g.id],
            place =
              sl === 'none'
                ? 'non montrée'
                : sl
                  ? 'après « ' + (titleOf(sl) || 'page absente') + ' »'
                  : 'placée automatiquement',
            here = cur && sl === cur.deckKey;
          return `<div class="dkb-item" data-g="${esc(g.id)}"><img class="dkb-th" alt=""><span><b>${g.keep ? '★ ' : ''}${esc(g.title || 'Capture')}</b><br><span class="muted small">${esc(g.date ? S.whenText(g.date) : '')}${g.date ? ' · ' : ''}${esc(place)}</span></span><button class="mini-btn" data-a="${here ? 'unplace' : 'place'}"${cur ? '' : ' disabled'}>${here ? 'retirer d’ici' : 'après cette page'}</button></div>`;
        })
        .join('');
      box.innerHTML = `<div class="dkb">
        <div class="dkb-top"><b>Diapositives</b><span class="muted">${esc(kindFr)} · ${all.length - nh} montrée${all.length - nh > 1 ? 's' : ''}${nh ? ` · ${nh} masquée${nh > 1 ? 's' : ''}` : ''}</span>
          <button class="mini-btn" data-a="skel" title="Ordre des pages et pages masquées du modèle du service pour ce type de staff ; à défaut l’ordre automatique. Notes et pages libres sont gardées.">Revenir au squelette</button><button class="mini-btn" data-a="saveskel" title="L’ordre et les pages masquées de ce diaporama deviennent le modèle du service pour ce type de staff (réglages de la bibliothèque)">Enregistrer comme modèle…</button>
          <span class="spacer"></span><button class="mini-btn${checks.length ? ' warn' : ''}" data-a="checks" title="${esc(checks.map(c => c.t).join('\n') || 'Rien à signaler')}">À vérifier avant le staff (${checks.length})</button><button class="btn primary" data-a="present" title="Diaporama plein écran (F2)">▶ Présenter</button></div>
        <div class="dkb-cols">
          <div class="dkb-list st-deck"><p class="dkb-h">Dans l’ordre de la projection</p><div class="dk-list">${rows}</div>
            <div class="dkb-miss" id="dkbMiss"></div>
            <div class="dkb-add"><button class="mini-btn" data-a="free">＋ Page libre</button></div><p class="hint small">Glisser une ligne pour la déplacer ; les flèches font la même chose au clavier. Une page masquée n’est pas projetée.</p></div>
          <div class="dkb-mid"><div class="dkb-midh"><b>Telle qu’elle sera projetée</b><span class="muted">${cur ? esc(cur.sec) + ' · ' + (cur.hidden ? 'masquée : absente de la projection' : 'page ' + (all.filter(s => !s.hidden).indexOf(cur) + 1)) : ''}</span></div><div class="dkb-stage" id="dkbStage">${cur && cur.hidden ? '<div class="hint">Page masquée. « montrée » la remet dans la projection.</div>' : ''}</div></div>
          <div class="dkb-side">${
            cur
              ? `<p class="dkb-h">Cette page</p><label class="dkb-f">Titre <input id="dkbTitle" value="${esc(cur.title)}" placeholder="titre automatique"></label>
              ${cur.custom ? '<button class="mini-btn" data-a="text">Texte de la page…</button> <button class="mini-btn danger" data-a="del">Supprimer la page</button>' : ''}
              <p class="dkb-h">Blocs de cette page</p><div id="dkbBlocks"><div class="muted small">…</div></div>
              <p class="dkb-h">Commentaires de staff sur cette page</p>${notes.map(x => `<div class="dkb-note">${esc(x.text)}<span class="muted small"> — ${esc(x.by || '')} ${esc(S.whenText(String(x.at).slice(0, 10)))}</span></div>`).join('') || '<div class="muted small">Aucun.</div>'}
              <div class="dkb-nf"><textarea id="dkbNote" rows="2" placeholder="Affiché dans la page pendant la présentation, repris dans le compte rendu ; la donnée du dossier n’est pas modifiée."></textarea><button class="mini-btn" data-a="note">Ajouter</button></div>`
              : ''
          }
            <p class="dkb-h">À vérifier avant le staff</p>${checks.length ? `<ul class="dkb-chk">${checks.map(c => `<li${c.key ? ` data-k="${esc(c.key)}" class="go"` : ''}>${esc(c.t)}</li>`).join('')}</ul>` : '<div class="muted small">Rien à signaler.</div>'}
            <p class="dkb-h">Captures du dossier</p>${shelf || '<div class="muted small">Aucune capture pour ce staff.</div>'}
            <p class="hint small">Une capture se place après la page choisie. Rien n’est copié : la page montre la donnée du dossier, corrigée ici ou en réunion.</p></div>
        </div></div>`;
      const q = s => box.querySelector(s),
        order = () => all.map(s => s.deckKey),
        redraw = () => this.renderDeckBench(m, box),
        rowK = el => el.closest('.dkb-row').dataset.k;
      // lot 3 : pages attendues (modèle du service, à défaut l'usage) qui n'existent pas, avec ce qu'il manque pour qu'elles existent
      this.deckMissing(m)
        .then(M => {
          const el = box.querySelector('#dkbMiss');
          if (!el || !M.length) return;
          el.innerHTML =
            `<p class="dkb-h">Pages absentes, faute de données</p>` +
            M.map(
              x =>
                `<div class="dkb-mrow" data-f="${esc(x.family)}"><b>${esc(x.title)}</b><span class="muted small">${esc(x.sec)} · ${esc(x.need)}</span></div>`
            ).join('') +
            `<p class="hint small">Une page apparaît d’elle-même dès que la donnée est saisie dans le dossier.</p>`;
        })
        .catch(e => console.warn(e));
      const setOrder = o => {
        this.deckSave(m, 'diaporama : ordre', () => {
          deckOf(m).order = o;
        });
        redraw();
      };
      box.querySelectorAll('.dkb-pick').forEach(
        b =>
          (b.onclick = () => {
            U[m.id] = rowK(b);
            redraw();
          })
      );
      box.querySelectorAll('.dkb-row .dk-eye').forEach(
        b =>
          (b.onclick = () => {
            const k = rowK(b),
              hid = !(deckOf(m).items[k] || {}).hidden;
            this.deckSave(m, 'diaporama : page ' + (hid ? 'masquée' : 'montrée'), () => {
              this.deckItem(m, k).hidden = hid;
            });
            redraw();
          })
      );
      box.querySelectorAll('.dkb-row .dk-up, .dkb-row .dk-dn').forEach(
        b =>
          (b.onclick = () => {
            const k = rowK(b),
              o = order(),
              i = o.indexOf(k),
              j = i + (b.classList.contains('dk-up') ? -1 : 1);
            if (j < 0 || j >= o.length) return;
            [o[i], o[j]] = [o[j], o[i]];
            setOrder(o);
          })
      );
      // glisser-déposer : la ligne lâchée prend la place de celle sous le pointeur
      let drag = null;
      box.querySelectorAll('.dkb-row').forEach(r => {
        r.ondragstart = ev => {
          drag = r.dataset.k;
          ev.dataTransfer.effectAllowed = 'move';
          try {
            ev.dataTransfer.setData('text/plain', drag);
          } catch (e) {
            /* geste d'affichage refusé par le navigateur : sans conséquence */
          }
          r.classList.add('drag');
        };
        r.ondragend = () => {
          r.classList.remove('drag');
          box.querySelectorAll('.dkb-row.over').forEach(x => x.classList.remove('over'));
        };
        r.ondragover = ev => {
          if (!drag || drag === r.dataset.k) return;
          ev.preventDefault();
          r.classList.add('over');
        };
        r.ondragleave = () => r.classList.remove('over');
        r.ondrop = ev => {
          ev.preventDefault();
          if (!drag || drag === r.dataset.k) return;
          const o = order().filter(k => k !== drag);
          o.splice(o.indexOf(r.dataset.k), 0, drag);
          drag = null;
          setOrder(o);
        };
      });
      const on = (a, fn) => box.querySelectorAll(`[data-a=${a}]`).forEach(b => (b.onclick = ev => fn(b, ev)));
      on('free', () => {
        const c = {
          key: 'c:' + S.uid(''),
          sec: 'Discussion',
          title: 'Page libre',
          text: '',
          after: cur ? cur.deckKey : null,
        };
        this.deckSave(m, 'diaporama : page libre', () => {
          deckOf(m).custom.push(c);
          if (deckOf(m).order) deckOf(m).order.splice(deckOf(m).order.indexOf(c.after) + 1, 0, c.key);
        });
        U[m.id] = c.key;
        this.deckEditFree(m, c.key, redraw);
      });
      on('text', () => this.deckEditFree(m, cur.deckKey, redraw));
      on('del', async () => {
        if (!(await SV.Dialog.ask('Supprimer cette page libre ?'))) return;
        this.deckSave(m, 'diaporama : page libre supprimée', () => {
          const D2 = deckOf(m);
          D2.custom = D2.custom.filter(x => x.key !== cur.deckKey);
          if (D2.order) D2.order = D2.order.filter(x => x !== cur.deckKey);
        });
        redraw();
      });
      on('note', () => {
        const v = q('#dkbNote').value.trim();
        if (!v) return;
        const nt = this.edit({}, () =>
          S.addStaffNote(d, { target: 'page:' + cur.deckKey, meetingId: m.id, text: v, by: L.user || '' })
        );
        if (nt) {
          this.edit({ kind: 'staffNote', id: nt.id, text: 'commentaire de staff' });
          redraw();
        }
      });
      on('present', () => {
        this.deckBenchClose();
        this.ui.presFrom = 'diapos';
        this.openPresentation(m);
        const P = this._pres;
        if (P && cur) {
          const i = P.slides.findIndex(s => s.deckKey === cur.deckKey);
          if (i >= 0) this.presentShow(i);
        }
      });
      on('checks', () => {
        const el = box.querySelector('.dkb-chk');
        if (el) el.scrollIntoView({ block: 'center' });
        else this.toast('Rien à signaler avant le staff.');
      });
      on('place', b => {
        const g = b.closest('.dkb-item').dataset.g;
        this.edit({ kind: 'meeting', id: m.id, text: 'capture placée dans le diaporama' }, () => {
          m.gallerySlots = Object.assign({}, m.gallerySlots, { [g]: cur.deckKey });
        });
        redraw();
      });
      on('unplace', b => {
        const g = b.closest('.dkb-item').dataset.g;
        this.edit({ kind: 'meeting', id: m.id, text: 'capture replacée automatiquement' }, () => {
          const o = Object.assign({}, m.gallerySlots);
          delete o[g];
          m.gallerySlots = o;
        });
        redraw();
      });
      on('skel', async () => {
        const st = (await L.settings()) || {},
          sk = (st.staffSkeletons || {})[m.kind || ''] || null,
          ap = S.deckApplySkeleton(
            this.presentSlidesRaw(m)
              .map(keyOf)
              .concat(deckOf(m).custom.map(c => c.key)),
            sk
          ),
          D2 = deckOf(m);
        this.deckSave(m, sk ? 'diaporama : squelette du service' : 'diaporama : ordre automatique', () => {
          D2.order = sk ? ap.order : null;
          for (const it of Object.values(D2.items)) {
            delete it.hidden;
            delete it.title;
          }
          for (const k of ap.hidden) this.deckItem(m, k).hidden = true;
          for (const [k, t] of Object.entries(ap.titles)) this.deckItem(m, k).title = t;
        });
        redraw();
        this.toast(
          sk
            ? 'Squelette du service pour « ' + kindFr + ' » appliqué'
            : 'Pas de modèle du service pour « ' + kindFr + ' » : ordre automatique',
          3500
        );
      });
      on('saveskel', async () => {
        if (
          !(await SV.Dialog.ask(
            'Faire de l’ordre et des pages masquées de ce diaporama le modèle du service pour « ' +
              kindFr +
              ' » ? Les prochains staffs de ce type pourront y revenir par « Revenir au squelette ».'
          ))
        )
          return;
        const st = (await L.settings()) || {};
        st.staffSkeletons = Object.assign({}, st.staffSkeletons, {
          [m.kind || '']: Object.assign(
            S.deckSkeleton(
              all.map(s => s.deckKey),
              deckOf(m)
            ),
            { at: S.now(), by: L.user || '' }
          ),
        });
        await L.saveSettings(st);
        this.toast('Modèle du service enregistré pour « ' + kindFr + ' »', 3500);
      });
      if (this.galleryThumb)
        box.querySelectorAll('.dkb-item').forEach(el => {
          const g = S.byId(d.gallery || [], el.dataset.g),
            im = el.querySelector('.dkb-th');
          if (g && im)
            this.galleryThumb(g)
              .then(u => {
                if (u && im.isConnected) im.src = u;
              })
              .catch(e => SV.U.warn('staff_deck.thumb', e));
        });
      box.querySelectorAll('.dkb-chk li.go').forEach(
        li =>
          (li.onclick = () => {
            U[m.id] = li.dataset.k;
            redraw();
          })
      );
      const ti = q('#dkbTitle');
      if (ti)
        ti.onchange = () => {
          const v = ti.value.trim();
          this.deckSave(m, 'diaporama : titre', () => {
            const c = deckOf(m).custom.find(x => x.key === cur.deckKey);
            if (c) c.title = v || c.title;
            else this.deckItem(m, cur.deckKey).title = v || undefined;
          });
          redraw();
        };
      // la page choisie, par le vrai diaporama, réduit dans la colonne du milieu
      this.deckBenchClose();
      const stage = q('#dkbStage');
      if (cur && !cur.hidden && stage) {
        this.ui.presEmbed = stage;
        this.openPresentation(m);
        const P = this._pres;
        if (P && P.embed) {
          const i = P.slides.findIndex(s => s.deckKey === cur.deckKey);
          this.presentShow(i < 0 ? 0 : i);
        }
      }
      // blocs de la page : listés une fois la page rendue (certaines pages arrivent en deux temps)
      {
        const bh = q('#dkbBlocks'),
          fill = () => {
            if (bh && bh.isConnected && cur && U[m.id] === cur.deckKey) this.deckBlocksPanel(m, cur.deckKey, bh);
          };
        if (cur && cur.hidden && bh) bh.innerHTML = '<div class="muted small">Page masquée.</div>';
        else {
          setTimeout(fill, 350);
          setTimeout(fill, 1600);
        }
      }
    },
    /** ligne v4 (lot 3k) — blocs d'une page : ses cartes de premier niveau, nommées par leur intitulé ; { key, label, el } */
    deckBlocks(root) {
      const el = $('presentation'),
        body = root || (el && el.querySelector('.pr-body')),
        seen = {},
        out = [];
      if (!body) return out;
      for (const c of body.querySelectorAll('.pr-card')) {
        if (c.parentElement.closest('.pr-card') || c.classList.contains('blk-guest')) continue; // un bloc venu d'une autre page n'est pas un bloc de celle-ci
        const lab =
          ((c.querySelector('.pr-lbl, .pr-exh b, .card-h, h4, b') || {}).textContent || c.textContent || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 60) || 'bloc';
        seen[lab] = (seen[lab] || 0) + 1;
        out.push({ key: lab + (seen[lab] > 1 ? ' #' + seen[lab] : ''), label: lab, el: c });
      }
      return out;
    },
    /** masque dans la page projetée les blocs que l'on a écartés (m.deck.items[page].blocks[bloc].hidden) */
    deckBlocksApply() {
      const P = this._pres,
        s = P && P.slides[P.i];
      if (!s) return 0;
      const it = (deckOf(P.m).items || {})[s.deckKey],
        H = (it && it.blocks) || {};
      let n = 0;
      const B = this.deckBlocks();
      for (const b of B) {
        const off = !!(H[b.key] && H[b.key].hidden);
        b.el.classList.toggle('blk-off', off);
        if (off) n++;
      }
      // ordre choisi des blocs (m.deck.items[page].blockOrder) : chaque bloc reste dans son cadre, seul son rang parmi ses voisins change
      const O = (it && it.blockOrder) || null;
      if (O && O.length) {
        const byParent = new Map();
        B.forEach((b, i) => {
          const p = b.el.parentElement;
          if (!byParent.has(p)) byParent.set(p, []);
          byParent.get(p).push({ b, i });
        });
        for (const [p, L] of byParent) {
          const rank = x => {
              const k = O.indexOf(x.b.key);
              return k < 0 ? 1e6 + x.i : k;
            },
            S2 = L.slice().sort((x, y) => rank(x) - rank(y));
          if (S2.some((x, k) => x !== L[k])) {
            const slots = L.map(x => x.b.el),
              marks = slots.map(e => {
                const m = document.createComment('bloc');
                p.insertBefore(m, e);
                return m;
              });
            S2.forEach((x, k) => p.insertBefore(x.b.el, marks[k]));
            marks.forEach(m => m.remove());
          }
        }
      }
      this.deckGuestsApply();
      return n;
    },
    /** lot 3 (fin) — un bloc déplacé d'une page à une autre : la page d'origine le masque (`blocks[bloc] = { hidden, to }`), la page
     *  d'arrivée le reçoit (`guests: [{ from, key }]`). Le bloc est rendu par sa page d'origine, hors écran, puis posé à la fin de la
     *  page d'arrivée : il reste la donnée du dossier, à jour. Un bloc qui porte une vue vivante (3D, coupes, tracé) ne se déplace pas. */
    deckGuestsApply() {
      const P = this._pres,
        s = P && P.slides[P.i],
        el = $('presentation'),
        body = el && el.querySelector('.pr-body');
      if (!s || !body) return;
      const G = ((deckOf(P.m).items || {})[s.deckKey] || {}).guests || [],
        want = new Set(G.map(g => g.from + '|' + g.key));
      body.querySelectorAll('.blk-guest').forEach(e => {
        if (!want.has(e.dataset.g)) e.remove();
      });
      const tok = P.tok,
        alive = () => this._pres === P && P.tok === tok;
      for (const g of G) {
        const id = g.from + '|' + g.key;
        if (
          [...body.querySelectorAll('.blk-guest')].some(e => e.dataset.g === id) ||
          (P._guestBusy || (P._guestBusy = new Set())).has(tok + id)
        )
          continue;
        const src = P.slides.find(x => x.deckKey === g.from);
        if (!src || typeof src.render !== 'function') continue;
        P._guestBusy.add(tok + id);
        const tmp = document.createElement('div');
        tmp.className = 'pr-body';
        tmp.style.cssText = 'position:absolute;left:-99999px;top:0;width:1200px;visibility:hidden';
        document.body.appendChild(tmp);
        Promise.resolve()
          .then(() => src.render(tmp, alive))
          .then(() => new Promise(r => setTimeout(r, 400)))
          .then(() => {
            const b = this.deckBlocks(tmp).find(x => x.key === g.key);
            if (b && alive() && ![...body.querySelectorAll('.blk-guest')].some(e => e.dataset.g === id)) {
              const e = b.el;
              e.classList.add('blk-guest');
              e.classList.remove('blk-off');
              e.dataset.g = id;
              const first = this.deckBlocks()[0],
                host = (first && first.el.parentElement) || body;
              host.appendChild(e);
            }
          })
          .catch(e => console.warn('bloc déplacé', e))
          .finally(() => {
            tmp.remove();
            P._guestBusy.delete(tok + id);
          });
      }
    },
    /** déplace le bloc `bkey` de la page `from` vers la page `to` (null : il revient dans sa page) */
    deckBlockMove(m, from, bkey, to) {
      this.deckSave(
        m,
        to ? 'diaporama : bloc déplacé vers une autre page' : 'diaporama : bloc revenu dans sa page',
        () => {
          const I = this.deckItem(m, from);
          I.blocks = I.blocks || {};
          const old = I.blocks[bkey] && I.blocks[bkey].to;
          if (old) {
            const J = this.deckItem(m, old);
            J.guests = (J.guests || []).filter(g => !(g.from === from && g.key === bkey));
            if (!J.guests.length) delete J.guests;
          }
          if (to) {
            I.blocks[bkey] = { hidden: true, to };
            const J = this.deckItem(m, to);
            J.guests = (J.guests || []).filter(g => !(g.from === from && g.key === bkey)).concat([{ from, key: bkey }]);
          } else {
            delete I.blocks[bkey];
            if (!Object.keys(I.blocks).length) delete I.blocks;
          }
        }
      );
    },
    /** liste des blocs de la page choisie, dans la colonne de droite de l'écran des diapositives */
    deckBlocksPanel(m, key, host) {
      if (!host) return;
      const B = this.deckBlocks(),
        it = (deckOf(m).items || {})[key],
        H = (it && it.blocks) || {};
      const sib = (b, dir) => {
        const L = B.filter(x => x.el.parentElement === b.el.parentElement),
          i = L.indexOf(b);
        return L[i + dir] || null;
      };
      const P = this._pres,
        pages = ((P && P.slides) || []).filter(x => x.deckKey && x.deckKey !== key && x.kind !== 'media'),
        titleOf = k => {
          const x = ((P && P.slides) || []).find(y => y.deckKey === k);
          return x ? x.title : 'page absente';
        },
        G = (it && it.guests) || [];
      const live = b => !!b.el.querySelector('canvas, video, .pr-3d, .slv, .v3d');
      host.innerHTML =
        B.length || G.length
          ? B.map(
              b =>
                `<div class="dkb-blk"><label><input type="checkbox" data-b="${esc(b.key)}"${H[b.key] && H[b.key].hidden ? '' : ' checked'}${H[b.key] && H[b.key].to ? ' disabled' : ''}> <span>${esc(b.label)}</span>${H[b.key] && H[b.key].to ? ` <span class="muted small">→ ${esc(titleOf(H[b.key].to))}</span>` : ''}</label><span class="dkb-mv">${H[b.key] && H[b.key].to ? `<button class="mini-btn" data-back="${esc(b.key)}" title="ramener ce bloc dans cette page">↩</button>` : pages.length && !live(b) ? `<button class="mini-btn" data-to="${esc(b.key)}" title="déplacer ce bloc vers une autre page du diaporama">→ page…</button>` : ''}<button class="mini-btn" data-mv="-1" data-b="${esc(b.key)}" title="monter ce bloc parmi ses voisins"${sib(b, -1) ? '' : ' disabled'}>↑</button><button class="mini-btn" data-mv="1" data-b="${esc(b.key)}" title="descendre ce bloc parmi ses voisins"${sib(b, 1) ? '' : ' disabled'}>↓</button></span></div>`
            ).join('') +
            G.map(
              g =>
                `<div class="dkb-blk guest"><label><span>${esc(g.key)}</span> <span class="muted small">de « ${esc(titleOf(g.from))} »</span></label><span class="dkb-mv"><button class="mini-btn" data-home="${esc(g.from)}" data-b="${esc(g.key)}" title="renvoyer ce bloc dans sa page d’origine">↩</button></span></div>`
            ).join('') +
            '<p class="hint small">Un bloc décoché n’est pas projeté ; la donnée reste au dossier. Les flèches changent son rang parmi les blocs du même cadre ; « → page… » le montre dans une autre page.</p>'
          : '<div class="muted small">Cette page est d’un seul tenant.</div>';
      const again = () => {
        this.deckBlocksApply();
        this.deckBlocksPanel(m, key, host);
        setTimeout(() => {
          if (host.isConnected) this.deckBlocksPanel(m, key, host);
        }, 900);
      };
      host.querySelectorAll('button[data-to]').forEach(
        bt =>
          (bt.onclick = ev => {
            const r = ev.currentTarget.getBoundingClientRect();
            this.popupMenu(
              [{ head: 'Montrer ce bloc dans la page…' }].concat(
                pages.map(x => ({
                  label: (x.sec ? x.sec + ' · ' : '') + x.title,
                  run: () => {
                    this.deckBlockMove(m, key, bt.dataset.to, x.deckKey);
                    again();
                  },
                }))
              ),
              Math.min(r.left, window.innerWidth - 360),
              r.bottom + 4
            );
          })
      );
      host.querySelectorAll('button[data-back]').forEach(
        bt =>
          (bt.onclick = () => {
            this.deckBlockMove(m, key, bt.dataset.back, null);
            again();
          })
      );
      host.querySelectorAll('button[data-home]').forEach(
        bt =>
          (bt.onclick = () => {
            this.deckBlockMove(m, bt.dataset.home, bt.dataset.b, null);
            again();
          })
      );
      host.querySelectorAll('button[data-mv]').forEach(
        bt =>
          (bt.onclick = () => {
            const b = B.find(x => x.key === bt.dataset.b),
              o = b && sib(b, +bt.dataset.mv);
            if (!o) return;
            const keys = this.deckBlocks().map(x => x.key),
              i = keys.indexOf(b.key),
              j = keys.indexOf(o.key);
            keys[i] = o.key;
            keys[j] = b.key;
            this.deckSave(m, 'diaporama : bloc déplacé', () => {
              this.deckItem(m, key).blockOrder = keys;
            });
            this.deckBlocksApply();
            this.deckBlocksPanel(m, key, host);
          })
      );
      host.querySelectorAll('input[data-b]').forEach(
        c =>
          (c.onchange = () => {
            this.deckSave(m, 'diaporama : bloc ' + (c.checked ? 'montré' : 'masqué'), () => {
              const I = this.deckItem(m, key);
              I.blocks = I.blocks || {};
              if (c.checked) delete I.blocks[c.dataset.b];
              else I.blocks[c.dataset.b] = { hidden: true };
              if (!Object.keys(I.blocks).length) delete I.blocks;
            });
            this.deckBlocksApply();
          })
      );
    },
    deckBenchClose() {
      if (this._pres && this._pres.embed) this.closePresentation({ go: false });
    },
    /** texte d'une page libre (fenêtre) */
    deckEditFree(m, key, done) {
      const c = deckOf(m).custom.find(x => x.key === key);
      if (!c) return;
      const box = document.createElement('div');
      box.className = 'modal';
      box.innerHTML = `<div class="modal-card" style="max-width:720px"><div class="modal-head"><b>Page libre</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
        <label>Section <input class="dk-fs" value="${esc(c.sec || 'Discussion')}"></label> <label>Titre <input class="dk-ft" value="${esc(c.title || '')}" style="width:340px"></label>
        <textarea class="dk-fx" rows="12" style="width:100%;margin-top:8px" placeholder="Texte de la page : une ligne par paragraphe ; « - » pour une liste ; « # » pour un intertitre">${esc(c.text || '')}</textarea>
        <div class="btnrow"><button class="primary dk-ok">Enregistrer</button></div></div></div>`;
      document.body.appendChild(box);
      const close = () => box.remove();
      box.querySelector('.close').onclick = close;
      box.querySelector('.dk-ok').onclick = () => {
        const sec = box.querySelector('.dk-fs').value.trim() || 'Discussion',
          ti = box.querySelector('.dk-ft').value.trim() || 'Page libre',
          tx = box.querySelector('.dk-fx').value;
        this.deckSave(m, 'diaporama : page libre', () => {
          c.sec = sec;
          c.title = ti;
          c.text = tx;
        });
        close();
        if (done) done();
        if (this._pres) this.presentRebuild({ key: key });
      };
      box.querySelector('.dk-fx').focus();
    },

    // ================================================================ Présenter : notes, titres, pages montrées
    /** capture de la page affichée (HTML, canvas et images en données intégrées, vidéos en image) pour l'instantané */
    deckCapture() {
      const P = this._pres,
        el = $('presentation');
      if (!P || !el) return;
      const s = P.slides[P.i],
        body = el.querySelector('.pr-body');
      if (!s || !body) return;
      const cl = body.cloneNode(true),
        src = [...body.querySelectorAll('canvas, img, video')],
        dst = [...cl.querySelectorAll('canvas, img, video')];
      src.forEach((n, j) => {
        const d = dst[j];
        if (!d) return;
        try {
          let url = null;
          if (n.tagName === 'CANVAS') url = n.toDataURL('image/jpeg', 0.85);
          else {
            const w = n.videoWidth || n.naturalWidth,
              h = n.videoHeight || n.naturalHeight;
            if (w && h && (n.tagName === 'VIDEO' || /^blob:/.test(n.src))) {
              const k = Math.min(1, 1600 / Math.max(w, h)),
                c = document.createElement('canvas');
              c.width = Math.round(w * k);
              c.height = Math.round(h * k);
              c.getContext('2d').drawImage(n, 0, 0, c.width, c.height);
              url = c.toDataURL('image/jpeg', 0.85);
            }
          }
          if (url) {
            const im = document.createElement('img');
            im.src = url;
            im.className = n.className;
            im.style.cssText = n.style.cssText + ';max-width:100%';
            d.replaceWith(im);
          } else if (n.tagName === 'IMG' && /^data:|^file:|^https?:/.test(n.src)) {
            /* garde l'image telle quelle */
          } else d.remove();
        } catch (e) {
          d.remove();
        }
      });
      if (this._s3d && this._s3d.shot) {
        const u = this._s3d.shot();
        cl.querySelectorAll('.s3d-view').forEach(v => {
          v.innerHTML = u ? `<img src="${u}" style="max-width:100%">` : '';
        });
      } /* la vue 3D de la page, telle qu'elle est tournée */
      cl.querySelectorAll('.s3d-bar').forEach(x => x.remove());
      cl.querySelectorAll('button, input, select, textarea, script').forEach(x => {
        if (x.tagName === 'TEXTAREA' || x.tagName === 'INPUT') {
          const sp = document.createElement('span');
          sp.textContent = x.value || '';
          x.replaceWith(sp);
        } else x.remove();
      });
      cl.querySelectorAll('*').forEach(x => {
        for (const a of [...x.attributes])
          if (/^on/i.test(a.name) || a.name === 'contenteditable') x.removeAttribute(a.name);
      });
      cl.querySelectorAll('.stcm-tools, .stcm-in, .stcm-x').forEach(x => x.remove());
      cl.querySelectorAll('.stcm-editing').forEach(x => x.classList.remove('stcm-editing'));
      P.snap = P.snap || new Map();
      P.snap.set(s.deckKey, {
        key: s.deckKey,
        sec: s.sec,
        title: s.title,
        note: s.note || '',
        kind: s.kind || 'doc',
        html: cl.innerHTML,
      });
      const b = el.querySelector('[data-a=snap]');
      if (b) b.textContent = `◉ Enregistrer les pages montrées (${P.snap.size})`; // audit P58 : ce n'est pas un instantané pris
    },
    /** enregistre les pages montrées pendant la présentation (staff/<réunion>/<horodatage>.json.gz) */
    async deckSnapshot() {
      const P = this._pres,
        d = this.dossier;
      if (!P || !d) return;
      this.deckCapture();
      const order = P.slides.map(s => s.deckKey),
        slides = [...(P.snap || new Map()).values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
      if (!slides.length) {
        this.toast('Aucune page montrée pour l’instant', 3000);
        return;
      }
      const at = new Date().toISOString(),
        B = window.EPISCOPE_BRAND || {},
        file = SV.BIDS.staffSnapFile(d, P.m.date, at);
      const snap = {
        format: 'episcope-staff-snapshot',
        v: 1,
        meetingId: P.m.id,
        meeting: { date: P.m.date, kind: P.m.kind },
        at,
        by: L.user || '',
        app: B.version || '',
        build: B.build || '',
        revision: d.revision,
        db: (this.db && this.db.id) || '',
        resultIds: (d.results || []).filter(r => r.status === 'current').map(r => r.id),
        shown: slides.length,
        total: P.slides.length,
        slides,
      };
      try {
        await L.writeFile(d, file, new Blob([Hs ? await Hs.gzip(JSON.stringify(snap)) : JSON.stringify(snap)]));
      } catch (e) {
        this.toast('Instantané impossible : ' + e.message, 6000);
        return;
      }
      this.deckSave(P.m, 'instantané du staff', () => {
        (P.m.snapshots = P.m.snapshots || []).push({
          file,
          at,
          by: snap.by,
          n: slides.length,
          total: P.slides.length,
          app: snap.app,
          revision: snap.revision,
        });
      });
      await this.flushSave();
      this.toast(
        `Instantané enregistré : ${slides.length} page${slides.length > 1 ? 's' : ''} montrée${slides.length > 1 ? 's' : ''} sur ${P.slides.length} — Staff › Préparer › Instantanés`,
        5000
      );
    },
    /** consultation d'un instantané : pages telles que présentées (lecture seule) */
    async openSnapshot(m, file) {
      const d = this.dossier;
      let snap;
      try {
        const b = await L.readFile(d, file);
        if (!b) throw new Error('fichier absent');
        const u8 = new Uint8Array(await b.arrayBuffer());
        snap = JSON.parse(u8[0] === 0x1f && u8[1] === 0x8b && Hs ? await Hs.gunzip(u8) : new TextDecoder().decode(u8));
      } catch (e) {
        this.toast('Instantané illisible : ' + e.message, 5000);
        return;
      }
      const el = $('presentation');
      let i = 0;
      const S2 = snap.slides;
      el.className = 'presentation snapshot' + (this.ui.presLight !== false ? ' light' : '');
      el.hidden = false;
      document.body.classList.add('presenting');
      el.innerHTML = `<aside class="pr-nav"><div class="pr-brand"><b>${esc(this.dname(d))}</b><span>Instantané du ${esc(new Date(snap.at).toLocaleString(SV.LOC))}</span></div>${S2.map((s, k) => `<button data-i="${k}">${esc(s.title)}</button>`).join('')}</aside>
        <main class="pr-main"><header class="pr-head"><div class="pr-sec-t"></div><h1 class="pr-t"></h1><span class="spacer"></span><span class="pr-pt">Instantané · ${snap.shown}/${snap.total} pages montrées · EpiScope ${esc(snap.app)}${snap.by ? ' · ' + esc(snap.by) : ''}</span></header>
        <div class="pr-body"></div><div class="pr-snote"></div><footer class="pr-foot"><button data-a="prev">‹</button><span class="pr-n"></span><button data-a="next">›</button><span class="hint">lecture seule — le staff tel que présenté ; ← → · Échap : fermer</span><span class="spacer"></span><button data-a="close">Fermer</button></footer></main>`;
      const show = k => {
        i = Math.max(0, Math.min(S2.length - 1, k));
        const s = S2[i];
        el.querySelector('.pr-sec-t').textContent = s.sec;
        el.querySelector('.pr-t').textContent = s.title;
        el.querySelector('.pr-n').textContent = `${i + 1} / ${S2.length}`;
        const bd = el.querySelector('.pr-body');
        bd.className = 'pr-body k-' + (s.kind || 'doc');
        bd.innerHTML = s.html;
        el.querySelector('.pr-snote').innerHTML =
          s.note && !/pr-disc/.test(s.html || '') ? `<b>Note de discussion :</b> ${br(s.note)}` : '';
        el.querySelectorAll('.pr-nav [data-i]').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
      };
      const close = () => {
        el.hidden = true;
        el.innerHTML = '';
        el.className = 'presentation';
        document.body.classList.remove('presenting');
        window.removeEventListener('keydown', key, true);
      };
      const key = e => {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') show(i + 1);
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') show(i - 1);
        else if (e.key === 'Escape') close();
        else return;
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener('keydown', key, true);
      el.querySelectorAll('.pr-nav [data-i]').forEach(b => (b.onclick = () => show(+b.dataset.i)));
      el.querySelector('[data-a=prev]').onclick = () => show(i - 1);
      el.querySelector('[data-a=next]').onclick = () => show(i + 1);
      el.querySelector('[data-a=close]').onclick = close;
      show(0);
    },
  };
  Object.assign(A, M);

  // liste générée gardée sous presentSlidesRaw ; presentSlides applique la surcouche (toutes les vues : présenter, plan, captures)
  A.presentSlidesRaw = A.presentSlides;
  SV.Ext.around(
    A,
    'presentSlides',
    function (orig, m) {
      return this.deckSlides(m);
    },
    'staff_deck'
  );
  // Préparer : carte « Diapositives » après « Captures à montrer »
  SV.Ext.around(
    A,
    'renderStaff',
    function (orig) {
      const r = orig();
      const m = this.currentMeeting && this.currentMeeting(),
        box = $('scr-staff');
      if (m && box) this.renderDeckCard(m, box.querySelector('.scr-inner'));
      return r;
    },
    'staff_deck'
  );
  // ligne v4 : la page réduite de l'écran « Diapositives » se ferme quand on le quitte et suit la taille de la fenêtre
  SV.Bus.on('nav:after', function (loc) {
    if (this._pres && this._pres.embed && !(loc && loc.view === 'diapos')) this.closePresentation({ go: false });
  });
  window.addEventListener('resize', () => {
    if (A._pres && A._pres.embed && A.presentEmbedFit) A.presentEmbedFit();
  });
  // présentation : boutons Éditer (staff_edit.js) et Instantané, double-clic sur le titre, capture de chaque page affichée
  SV.Ext.around(
    A,
    'openPresentation',
    function (orig, m) {
      const r = orig();
      const el = $('presentation'),
        P = this._pres;
      if (!el || !P) return r;
      P.snap = new Map();
      if (P.embed) return r;
      const foot = el.querySelector('.pr-foot .spacer');
      if (foot) {
        foot.insertAdjacentHTML(
          'afterend',
          '<button data-a="edit" title="modifier ou commenter les données de la page sur place, changer son titre (E)">✎ Éditer</button><button data-a="snap" title="enregistrer le staff tel que présenté (pages montrées, telles qu’affichées)">◉ Enregistrer les pages montrées</button>'
        );
        el.querySelector('[data-a=snap]').onclick = () => this.deckSnapshot();
      }
      const t = el.querySelector('.pr-t');
      if (t) {
        t.title = 'double-clic : renommer la page';
        t.ondblclick = () => {
          const s = P.slides[P.i];
          this.presentInlineEdit(
            t,
            s.title,
            v => {
              const v2 = v.trim();
              this.deckSave(P.m, 'diaporama : titre', () => {
                const c = deckOf(P.m).custom.find(x => x.key === s.deckKey);
                if (c) c.title = v2 || c.title;
                else this.deckItem(P.m, s.deckKey).title = v2 || undefined;
              });
              s.title = v2 || s.title;
              t.textContent = s.title;
              this.presentNav();
            },
            { single: true, placeholder: 'Titre de la page' }
          );
        };
      }
      return r;
    },
    'staff_deck'
  );
  SV.Ext.around(
    A,
    'presentShow',
    async function (orig) {
      const r = await orig();
      const P = this._pres;
      if (P) {
        this.deckBlocksApply();
        for (const ms of [300, 1200, 3000])
          setTimeout(() => {
            if (this._pres === P) this.deckBlocksApply();
          }, ms);
      }
      if (P && !P.embed) {
        setTimeout(() => {
          if (this._pres === P) this.deckCapture();
        }, 1200);
      }
      return r;
    },
    'staff_deck'
  );
})((window.SV = window.SV || {}));
