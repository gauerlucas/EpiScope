/* EpiScope — layout_ui.js (ligne v4, lot 6a) : essai à blanc du rangement en fichiers, dans le Journal.
 *   Montre ce que le sujet ouvert deviendrait dans l'arbre du plan (layout.js) et vérifie qu'il se relit à l'identique.
 *   Rien n'est écrit : l'enregistrement reste celui de library.js tant que le lot Stockage n'est pas terminé. */
(function (SV) {
  'use strict';
  const A = SV.app,
    S = SV.Store,
    Y = SV.Layout,
    esc = SV.U.esc;
  if (!A || !S || !Y) return;
  const sz = b =>
    b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(b / 1024)) + ' ko';
  Object.assign(A, {
    /** carte « Rangement en fichiers (essai à blanc) » du Journal */
    renderLayoutDry(host, before) {
      const d = this.dossier;
      if (!host || !d) return;
      const old = host.querySelector('.ly-card');
      if (old) old.remove();
      let R,
        D,
        n = 0;
      try {
        const rec = JSON.parse(JSON.stringify(S.recordOf(d))),
          X = Y.split(rec);
        R = Y.roundTrip(rec);
        D = Y.describe(X.files);
        n = Object.keys(X.files).length;
      } catch (e) {
        console.warn('rangement', e);
        return;
      }
      const c = document.createElement('div');
      c.className = 'card ly-card';
      c.style.marginBottom = '10px';
      c.innerHTML = `<b>Rangement en fichiers</b> <span class="muted">· ${SV.Library.layoutOf(d) === 'files' ? 'ce sujet est enregistré ainsi' : 'essai à blanc : rien n’est écrit'}</span> <span class="tm ${R.ok ? 'tm-validated' : 'tm-stale'}" title="Le dossier découpé puis reconstitué est comparé à l’original, champ par champ">${R.ok ? 'relecture identique' : 'relecture différente'}</span>
        <div class="small" style="margin-top:4px">Ce sujet deviendrait <b>${n} fichiers</b> (${sz(R.bytes)}), au lieu d’un seul de ${sz(R.whole)} : ${D.filter(
          x => x.n
        )
          .map(x => `${esc(x.root.replace('derivatives/', ''))} ${x.n}`)
          .join(
            ' · '
          )}. Chemin le plus long : ${R.longest} caractères. <button class="mini-btn" data-a="files">Voir les fichiers…</button></div>
        <p class="hint small">Chaque entité a son fichier (une crise, les stimulations d’une exploration, un staff…) : une modification n’en réécrirait qu’un, et deux personnes pourraient travailler sur le même sujet sans se gêner. L’identité n’est que dans <span class="mono">sourcedata</span>.</p>`;
      host.insertBefore(c, before || null);
      c.querySelector('[data-a=files]').onclick = () => this.layoutDryDialog();
    },
    /** essai de lecture et d'écriture du sujet rangé en fichiers dans un répertoire (lot 6b) : la copie est écrite dans un sous-répertoire
     *  neuf, relue (à la suite, puis en parallèle), comparée, un fichier est réécrit seul, puis tout est retiré. Ne touche ni au
     *  dossier ni à la bibliothèque ; refuse un répertoire qui est une bibliothèque. → { n, bytes, write, read, readPar, one, same, removed, name } */
    async layoutMeasureIn(root) {
      let isLib = false;
      try {
        await root.getFileHandle('episcope_library.json');
        isLib = true;
      } catch (e) {
        isLib = false;
      }
      if (isLib) throw new Error('ce répertoire est une bibliothèque EpiScope ; choisissez un répertoire à côté');
      const rec = JSON.parse(JSON.stringify(S.recordOf(this.dossier))),
        X = Y.split(rec),
        paths = Object.keys(X.files).sort(),
        name = 'episcope_essai_rangement_' + Date.now().toString(36),
        dir = await root.getDirectoryHandle(name, { create: true }),
        now = () => performance.now();
      const dirOf = async (parts, create) => {
        let h = dir;
        for (const p of parts) h = await h.getDirectoryHandle(p, { create });
        return h;
      };
      const put = async p => {
        const parts = p.split('/'),
          fn = parts.pop(),
          h = await dirOf(parts, true),
          w = await (await h.getFileHandle(fn, { create: true })).createWritable();
        await w.write(Y.text(X.files[p]));
        await w.close();
      };
      const get = async p => {
        const parts = p.split('/'),
          fn = parts.pop(),
          h = await dirOf(parts, false);
        return Y.parse(p, await (await (await h.getFileHandle(fn)).getFile()).text());
      };
      const res = { n: paths.length, bytes: 0, name, same: false, removed: false };
      try {
        const t0 = now();
        for (const p of paths) {
          await put(p);
          res.bytes += Y.text(X.files[p]).length;
        }
        const t1 = now(),
          back = {};
        for (const p of paths) back[p] = await get(p);
        const t2 = now();
        await Promise.all(paths.map(get));
        const t3 = now();
        const small = paths.find(p => /_seizure\.json$/.test(p)) || paths[0];
        await put(small);
        const t4 = now();
        Object.assign(res, {
          write: Math.round(t1 - t0),
          read: Math.round(t2 - t1),
          readPar: Math.round(t3 - t2),
          one: Math.round(t4 - t3),
          same: JSON.stringify(Y.join(back)) === JSON.stringify(rec),
        });
      } finally {
        try {
          await root.removeEntry(name, { recursive: true });
          res.removed = true;
        } catch (e) {
          res.removed = false;
        }
      }
      return res;
    },
    layoutMeasureHtml(r) {
      const s = ms => (ms >= 1000 ? (ms / 1000).toFixed(1).replace('.', ',') + ' s' : ms + ' ms');
      return `<span class="tm ${r.same ? 'tm-validated' : 'tm-stale'}">${r.same ? 'relecture identique' : 'relecture différente'}</span> ${r.n} fichiers (${sz(r.bytes)}) : écriture de tout le sujet <b>${s(r.write)}</b> · lecture à la suite <b>${s(r.read)}</b> · lecture en parallèle <b>${s(r.readPar)}</b> · un seul fichier réécrit (un enregistrement ordinaire) <b>${s(r.one)}</b>. ${r.removed ? 'La copie d’essai a été retirée.' : `La copie d’essai n’a pas pu être retirée : supprimez le répertoire <span class="mono">${esc(r.name)}</span>.`}`;
    },
    /** comment ce sujet est enregistré, et le passage de l'un à l'autre (lot 6c ; bibliothèque dans un répertoire seulement) */
    layoutSaveBlock(host) {
      const d = this.dossier,
        L = SV.Library;
      if (!host || !d) return;
      const files = L.layoutOf(d) === 'files',
        root = L.treeOf(d) === 'root',
        n = Object.keys(d._files || {}).length;
      host.innerHTML = `<b>Enregistrement de ce sujet</b> : ${files ? `<span class="tm ${root ? 'tm-validated' : 'tm-check'}">${root ? 'arbre à la racine de la bibliothèque' : 'rangé en fichiers dans son répertoire (rangement d’avant)'}</span> <span class="small">${n} fichiers${d._wrote != null ? ` · ${d._wrote} réécrit${d._wrote > 1 ? 's' : ''} au dernier enregistrement` : ''}</span>` : '<span class="tm tm-auto">un seul fichier</span>'}
        ${L.mode !== 'folder' ? '<span class="hint small">Le rangement en fichiers demande une bibliothèque dans un répertoire.</span>' : d._readonly ? '' : (files && !root ? '<button class="mini-btn" data-a="files">Passer à l’arbre à la racine…</button>' : '') + (files ? '<button class="mini-btn" data-a="single">Revenir à un seul fichier…</button>' : '<button class="mini-btn" data-a="files">Ranger ce sujet dans l’arbre à la racine…</button>')}
        <div class="hint small">${files ? (root ? 'Les fichiers du dossier sont à la racine de la bibliothèque : <span class="mono">derivatives/episcope-…/sub-…/</span> et <span class="mono">sourcedata/sub-…/</span> (identité) ; les tracés et les images restent dans le répertoire du sujet. ' : '') + 'Chaque enregistrement ne réécrit que les fichiers dont le contenu a changé, puis la fiche d’index. Le dossier d’origine est gardé dans <span class="mono">.episcope/legacy/</span>.' : 'Le dossier d’origine est gardé, le découpage est relu du disque et comparé avant d’être retenu, et le retour à un seul fichier reste possible. Une version d’avant la 4.0 ouvrira ce sujet en lecture seule.'}</div><div class="ly-save-msg small"></div>`;
      const msg = host.querySelector('.ly-save-msg'),
        run = async (fn, okText) => {
          host.querySelectorAll('button').forEach(b => (b.disabled = true));
          msg.textContent = 'Enregistrement…';
          let r;
          // l'écriture d'un fichier par le navigateur prend de l'ordre d'une seconde, quelle que soit sa taille : on dit où on en est
          L.onLayoutStep = st => {
            if (msg.isConnected) msg.textContent = `Fichier ${st.done} sur ${st.total}… (ne pas fermer la page)`;
          };
          try {
            await this.flushSave();
            r = await fn();
          } catch (e) {
            r = { ok: false, reason: String((e && e.message) || e) };
          }
          L.onLayoutStep = null;
          this.layoutSaveBlock(host);
          const m2 = host.querySelector('.ly-save-msg');
          if (m2) m2.textContent = r.ok ? okText(r) : 'Non fait : ' + (r.reason || 'enregistrement impossible') + '.';
        };
      const bf = host.querySelector('[data-a=files]');
      if (bf)
        bf.onclick = async () => {
          if (
            !(await SV.Dialog.ask(
              'Ranger ce sujet dans l’arbre à la racine de la bibliothèque ? Le dossier d’origine est gardé dans .episcope/legacy/ ; le retour à un seul fichier reste possible. Une fois : chaque fichier est écrit puis relu, compter une à deux secondes par fichier selon le disque.'
            ))
          )
            return;
          run(
            () => L.toFiles(d),
            r => `Fait : ${r.files} fichiers, relus du disque à l’identique.`
          );
        };
      const bs = host.querySelector('[data-a=single]');
      if (bs)
        bs.onclick = async () => {
          if (!(await SV.Dialog.ask('Revenir à un seul fichier ? Les fichiers du découpage vont dans trash/.'))) return;
          run(
            () => L.toSingle(d),
            () => 'Fait : le sujet est de nouveau enregistré en un seul fichier.'
          );
        };
    },
    /** lot 6g — toute la bibliothèque : combien de sujets sont rangés en fichiers, et le passage de tous d'un coup */
    async layoutAllBlock(host) {
      const L = SV.Library,
        d = this.dossier;
      if (!host || L.mode !== 'folder') {
        if (host) host.innerHTML = '';
        return;
      }
      let list = [];
      try {
        list = await L.list();
      } catch (e) {
        list = [];
      }
      const nf = list.filter(x => x.layout === 'files' && x.tree === 'root').length,
        nOld = list.filter(x => x.layout === 'files' && x.tree !== 'root').length,
        n = list.length;
      if (!host.isConnected) return;
      host.innerHTML = `<b>Toute la bibliothèque</b> : <span class="small">${n} sujet${n > 1 ? 's' : ''}, dont ${nf} dans l’arbre à la racine${nOld ? ` et ${nOld} rangé${nOld > 1 ? 's' : ''} en fichiers dans ${nOld > 1 ? 'leur' : 'son'} répertoire` : ''}</span>
        ${nf < n ? '<button class="mini-btn primary" data-a="allfiles">Passer toute la bibliothèque à l’arbre à la racine…</button>' : ''}${nf + nOld > 0 ? '<button class="mini-btn" data-a="allsingle">Revenir partout à un seul fichier…</button>' : ''}<div class="ly-all-msg small"></div>`;
      const msg = host.querySelector('.ly-all-msg'),
        run = async to => {
          host.querySelectorAll('button').forEach(b => (b.disabled = true));
          await this.flushSave();
          const r = await L.convertAll(to, {
            open: d,
            onStep: st => {
              if (msg.isConnected)
                msg.textContent = `Sujet ${st.i} sur ${st.n} (${st.label})${st.total ? ` — fichier ${st.done} sur ${st.total}` : ''}… (ne pas fermer la page)`;
            },
          });
          await this.layoutAllBlock(host);
          const sv = document.querySelector('.ly-save');
          if (sv) this.layoutSaveBlock(sv);
          const m2 = host.querySelector('.ly-all-msg');
          if (m2)
            m2.innerHTML = r.reason
              ? esc(r.reason)
              : `Fait : ${r.done} sujet${r.done > 1 ? 's' : ''} ${to === 'files' ? 'passé' + (r.done > 1 ? 's' : '') + ' à l’arbre à la racine' : 'revenu' + (r.done > 1 ? 's' : '') + ' à un seul fichier'}${r.already ? `, ${r.already} déjà ainsi` : ''}${r.skipped.length ? ` ; laissé${r.skipped.length > 1 ? 's' : ''} tel${r.skipped.length > 1 ? 's' : ''} quel${r.skipped.length > 1 ? 's' : ''} : ${r.skipped.map(x => esc(x.label) + ' (' + esc(x.reason) + ')').join(' ; ')}` : ''}.`;
        };
      const bf = host.querySelector('[data-a=allfiles]');
      if (bf)
        bf.onclick = async () => {
          if (
            await SV.Dialog.ask(
              `Passer à l’arbre à la racine les ${n - nf} sujets qui n’y sont pas ? Les fichiers de chaque dossier vont dans derivatives/ et sourcedata/ à la racine de la bibliothèque ; les sujets créés ensuite y naîtront. Chaque dossier d’origine est gardé dans .episcope/legacy/, chaque découpage est relu du disque et comparé. Compter une à deux secondes par fichier écrit, soit une à deux minutes par sujet selon le disque : laisser la page ouverte. Un sujet ouvert sur un autre poste est laissé tel quel.`
            )
          )
            run('files');
        };
      const bs = host.querySelector('[data-a=allsingle]');
      if (bs)
        bs.onclick = async () => {
          if (
            await SV.Dialog.ask(
              `Ramener à un seul fichier les ${nf + nOld} sujets rangés en fichiers ? Les fichiers du découpage vont dans trash/.`
            )
          )
            run('single');
        };
    },
    /** lot 6h — tables BIDS à côté des tracés (voies, évènements) : à jour ou non, écrites à la demande */
    async layoutTablesBlock(host) {
      const L = SV.Library,
        d = this.dossier;
      if (!host || !d) return;
      let st;
      try {
        st = await L.tablesState(d);
      } catch (e) {
        st = { n: 0, stale: [], skipped: 0 };
      }
      if (!host.isConnected) return;
      const k = st.stale.length;
      host.innerHTML = `<b>Tables BIDS à côté des tracés</b> : <span class="small">${st.n ? `${st.n} table${st.n > 1 ? 's' : ''} (voies, évènements)` : 'aucun tracé rangé sous un nom BIDS'}</span> ${st.n ? (k ? `<span class="tm tm-stale">${k} à écrire</span>` : '<span class="tm tm-validated">à jour</span>') : ''}
        ${k && !d._readonly ? '<button class="mini-btn" data-a="tables">Écrire les tables</button>' : ''}<div class="hint small">Pour lire les tracés de la bibliothèque avec un autre logiciel : <span class="mono">_channels.tsv</span> et <span class="mono">_events.tsv</span> (crises marquées, annotations), tirées du dossier. Elles ne sont pas réécrites à chaque enregistrement : revenir ici après avoir marqué des crises.${st.skipped ? ` ${st.skipped} tracé${st.skipped > 1 ? 's' : ''} sans nom BIDS (Journal › renommer) : pas de table.` : ''}</div><div class="ly-tab-msg small"></div>`;
      const b = host.querySelector('[data-a=tables]'),
        msg = host.querySelector('.ly-tab-msg');
      if (b)
        b.onclick = async () => {
          b.disabled = true;
          let r;
          try {
            r = await L.writeTables(d, {
              onStep: s2 => {
                if (msg.isConnected) msg.textContent = `Table ${s2.done} sur ${s2.total}…`;
              },
            });
          } catch (e) {
            msg.textContent = 'Non fait : ' + ((e && e.message) || e);
            b.disabled = false;
            return;
          }
          await this.layoutTablesBlock(host);
          const m2 = host.querySelector('.ly-tab-msg');
          if (m2) m2.textContent = `Fait : ${r.wrote} table${r.wrote > 1 ? 's' : ''} écrite${r.wrote > 1 ? 's' : ''}.`;
        };
    },
    layoutDryDialog() {
      const d = this.dossier,
        X = Y.split(JSON.parse(JSON.stringify(S.recordOf(d)))),
        P = Object.keys(X.files).sort(),
        m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="modal-card" style="max-width:900px"><div class="modal-head"><b>Rangement en fichiers — essai à blanc</b><span class="spacer"></span><button class="close">✕</button></div><div class="prov-body">
        <p class="hint small">${P.length} fichiers pour ${esc(X.sub)}. Les noms ne portent que le code neutre du sujet, la session, et le code d’une crise ou la date d’un staff.</p>
        <div class="ly-save" style="margin:6px 0 10px"></div><div class="ly-all" style="margin:6px 0 10px"></div><div class="ly-tables" style="margin:6px 0 10px"></div>
        <div class="ly-meas-box" style="margin:6px 0 10px"><button class="mini-btn" data-a="measure" title="Écrit une copie de ce sujet, rangée en fichiers, dans un sous-répertoire du répertoire choisi, la relit, la compare, puis la retire">Mesurer sur un répertoire…</button>
          <span class="hint small">Pour connaître le temps de lecture et d’écriture sur le partage du service. La copie contient l’identité du patient le temps de l’essai : ne choisir qu’un emplacement autorisé à recevoir des données de patients. Elle est retirée à la fin.</span><div class="ly-meas small" style="margin-top:4px"></div></div>
        <div style="max-height:60vh;overflow:auto"><table class="sf-t"><thead><tr><th>Fichier</th><th>Contenu</th><th>Taille</th></tr></thead><tbody>${P.map(
          p => {
            const f = X.files[p],
              i = p.lastIndexOf('/');
            return `<tr><td class="mono small"><span class="muted">${esc(p.slice(0, i + 1))}</span>${esc(p.slice(i + 1))}</td><td>${esc(f.kind)}</td><td>${sz(Y.text(f).length)}</td></tr>`;
          }
        ).join('')}</tbody></table></div></div></div>`;
      document.body.appendChild(m);
      m.querySelector('.close').onclick = () => m.remove();
      m.onclick = e => {
        if (e.target === m) m.remove();
      };
      this.layoutSaveBlock(m.querySelector('.ly-save'));
      this.layoutAllBlock(m.querySelector('.ly-all'));
      this.layoutTablesBlock(m.querySelector('.ly-tables'));
      m.querySelector('[data-a=measure]').onclick = async e => {
        const b = e.currentTarget,
          out = m.querySelector('.ly-meas');
        if (!window.showDirectoryPicker) {
          out.textContent =
            'Ce navigateur ne sait pas écrire dans un répertoire choisi (Chrome ou Edge sur ordinateur).';
          return;
        }
        let root;
        try {
          root = await window.showDirectoryPicker({ mode: 'readwrite', id: 'episcope-essai' });
        } catch (err) {
          return;
        }
        b.disabled = true;
        out.textContent = 'Essai en cours…';
        try {
          out.innerHTML = this.layoutMeasureHtml(await this.layoutMeasureIn(root));
        } catch (err) {
          console.warn('rangement : mesure', err);
          out.textContent = 'Essai interrompu : ' + ((err && err.message) || err);
        }
        b.disabled = false;
      };
    },
  });
})((window.SV = window.SV || {}));
