/* EpiScope — bids_ui.js : un sujet rangé au format BIDS, en une fois (4.0.0).
 *   Carte « Rangement BIDS » du Journal (Dossier › Journal) : ce qui n'est pas encore à sa place BIDS — tracés sous leur nom
 *   d'origine (qui porte souvent le nom du patient), fichiers de données à l'ancienne place ou sous un nom technique, dossier pas
 *   encore dans l'arbre de la bibliothèque, répertoire qui ne s'appelle pas sub-<code> — et un seul bouton qui range tout
 *   (SV.Library.bidsTidy : version épinglée avant, fichiers déplacés et non modifiés, références suivies dans tout le dossier).
 *   La même chose pour toute la bibliothèque : bouton de la carte (SV.Library.tidyAll). Les places : SV.BIDS (bids.js).      */
(function (SV) {
  'use strict';
  const L = SV.Library,
    S = SV.Store,
    A = SV.app,
    esc = SV.U.esc;
  const told = new Set();
  const pl = (n, w, ws) => `${n} ${n > 1 ? ws || w + 's' : w}`;

  const M = {
    /** ce qui reste à ranger, en mots */
    bidsTidyText(st) {
      return [
        st.names ? pl(st.names, 'tracé') + ' sous le nom d’origine' : '',
        st.files ? pl(st.files, 'fichier') + ' à ranger' : '',
        st.titles && !st.names ? pl(st.titles, 'titre') + ' à neutraliser' : '',
        st.record ? 'dossier pas encore dans l’arbre de la bibliothèque' : '',
        st.dir ? 'répertoire à renommer' : '',
      ]
        .filter(Boolean)
        .join(' · ');
    },
    async renderBidsCard(host) {
      const d = this.dossier;
      if (!d || !host || d._readonly) return;
      let st;
      try {
        st = await L.tidyState(d);
      } catch (e) {
        SV.U.warn('bids_ui.tidyState', e);
        return;
      }
      if (!st.n || this.dossier !== d || host.querySelector('.bids-card')) return;
      const box = document.createElement('div');
      box.className = 'card bids-card';
      const rows = st.renames.files
        .map(f => [f.from, f.to])
        .concat(st.plan.files.map(f => [f.from, f.to]))
        .concat(st.dir ? [[st.dirFrom + '/', st.dirTo + '/']] : []);
      box.innerHTML = `<div class="card-h">Rangement BIDS <span class="muted">${esc(this.bidsTidyText(st))}</span><span class="spacer"></span><button class="mini-btn primary" data-a="tidy">Ranger ce sujet</button>${L.mode === 'folder' ? '<button class="mini-btn" data-a="all">Toute la bibliothèque…</button>' : ''}</div>
        <div class="hint">La bibliothèque est un jeu BIDS : données brutes dans <span class="mono">sub-&lt;code&gt;/ses-…/</span>, dérivés dans <span class="mono">derivatives/episcope-…/sub-&lt;code&gt;/</span>, sources (identité, captures, vidéos, pièces jointes) dans <span class="mono">sourcedata/sub-&lt;code&gt;/</span>, sous des noms faits du code du sujet, jamais du nom d’un fichier d’origine. Une version du dossier est épinglée avant ; les fichiers sont déplacés, pas modifiés.${st.dir ? ' Le répertoire est recopié puis relu avant que l’ancien soit retiré : à faire quand personne d’autre n’a ce sujet ouvert.' : ''}</div>
        ${rows.length ? `<details><summary>Détail des déplacements</summary><table class="mini"><tbody>${rows.map(([a, b]) => `<tr><td class="mono">${esc(a)}</td><td>→</td><td class="mono">${esc(b)}</td></tr>`).join('')}</tbody></table></details>` : ''}<div class="bids-prog muted small"></div>`;
      const safety = host.querySelector('.safety');
      if (safety) safety.prepend(box);
      else host.prepend(box);
      const prog = t => {
        const p = box.querySelector('.bids-prog');
        if (p) p.textContent = t;
      };
      const lock = () =>
        box.querySelectorAll('button').forEach(x => {
          x.disabled = true;
        });
      box.querySelector('[data-a=tidy]').onclick = async () => {
        lock();
        await this.bidsTidy(prog);
      };
      const all = box.querySelector('[data-a=all]');
      if (all)
        all.onclick = async () => {
          if (
            !(await SV.Dialog.ask(
              'Ranger toute la bibliothèque au format BIDS ? Chaque sujet est rangé comme celui-ci (version épinglée avant, fichiers déplacés, dossier écrit dans l’arbre de la bibliothèque). Compter une à deux secondes par fichier écrit : laisser la page ouverte. Un sujet ouvert sur un autre poste est laissé tel quel.'
            ))
          )
            return;
          lock();
          await this.bidsTidyAll(t => prog(t));
        };
    },
    /** range le sujet ouvert ; → résultat de L.bidsTidy */
    async bidsTidy(prog) {
      const d = this.dossier;
      if (!d || d._readonly) return null;
      await this.flushSave();
      const r = await L.bidsTidy(d, { onStep: prog, extraQuant: this.state && this.state.quant });
      this.toast(
        r.ok
          ? `Rangé au format BIDS : ${[r.names ? pl(r.names, 'tracé renommé', 'tracés renommés') : '', r.files ? pl(r.files, 'fichier rangé', 'fichiers rangés') : '', r.dir ? 'répertoire renommé' : '', r.record ? 'dossier dans l’arbre' : ''].filter(Boolean).join(', ') || 'rien à faire'}`
          : `Rangement partiel : ${r.errors.length} point${r.errors.length > 1 ? 's' : ''} laissé${r.errors.length > 1 ? 's' : ''} — ${r.errors[0]}`,
        r.ok ? 4000 : 9000
      );
      await this.openDossier(d.id, { quiet: true, loc: { stage: 'dossier', view: 'journal' } });
      return r;
    },
    /** toute la bibliothèque ; → résultat de L.tidyAll */
    async bidsTidyAll(prog) {
      const d = this.dossier;
      if (d) await this.flushSave();
      const r = await L.tidyAll({
        open: d,
        extraQuant: this.state && this.state.quant,
        onStep: st =>
          prog &&
          prog(`Sujet ${st.i} sur ${st.n} (${st.label})${st.text ? ' — ' + st.text : ''}… (ne pas fermer la page)`),
      });
      this.toast(
        `Bibliothèque : ${pl(r.done, 'sujet rangé', 'sujets rangés')}${r.already ? `, ${r.already} déjà en ordre` : ''}${r.skipped.length ? ` ; laissé${r.skipped.length > 1 ? 's' : ''} : ${r.skipped.map(x => x.label + ' (' + x.reason + ')').join(' ; ')}` : ''}`,
        r.skipped.length ? 12000 : 5000
      );
      if (d) await this.openDossier(d.id, { quiet: true, loc: { stage: 'dossier', view: 'journal' } });
      return r;
    },
  };
  Object.assign(A, M);

  SV.Ext.around(
    A,
    'renderSafetyCards',
    function (orig, host) {
      const r = orig(host);
      this.renderBidsCard(host).catch(e => SV.U.warn('bids_ui.renderBidsCard', e));
      return r;
    },
    'bids_ui'
  );
  // à l'ouverture : un rappel par dossier et par séance, si des tracés portent encore leur nom d'origine (identité possible)
  SV.Ext.after(
    A,
    'openDossier',
    function () {
      const d = this.dossier;
      if (d && !d._readonly && !told.has(d.id)) {
        told.add(d.id);
        const n = SV.BIDS.renamePlan(d).files.length;
        if (n)
          this.toast(
            `Fichiers encore sous leur nom d’origine dans ce dossier : ${n} — Dossier › Journal › « Rangement BIDS »`,
            6000
          );
      }
    },
    'bids_ui'
  );
})((window.SV = window.SV || {}));
