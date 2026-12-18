/* EpiScope — date_field.js (ligne v4) : le champ de date unique.
 *   - saisie au clavier : jj/mm/aaaa, jjmmaaaa, mm/aaaa, aaaa (la précision tapée est gardée), heure hh:mm si le champ en porte ;
 *   - « ~ » (bouton, ou tapé devant la date) : date estimée — affichée avec « ~ », jamais d'alerte, comptée ;
 *   - ▾ : calendrier du navigateur, ouvert sur la date du champ ou sur une date voisine (début du séjour…) ;
 *   - raccourcis proposés sous le champ (fin d'un séjour : même jour, + 2, + 5, + 7, + 14 j).
 *   Le champ d'origine (<input type="date"> ou datetime-local) reste le porteur de la valeur, en champ caché : ses
 *   gestionnaires onchange / oninput continuent de servir. La certitude et la source vont dans le dossier par S.setWhen. */
(function (SV) {
  'use strict';
  const S = SV.Store,
    esc = SV.U.esc;
  const DF = {
    /** remplace input par le champ de date ; obj / field : où la date est rangée (facultatifs)
     *  o = { time, full, up (raccourcis au-dessus du champ), near: () => 'aaaa-mm-jj', chips: [[libellé, () => date ou valeur]], onchange(w) } → { el, get, set } */
    upgrade(input, obj, field, o) {
      if (!input || input._dtf) return input && input._dtf;
      o = o || {};
      const time = o.time != null ? !!o.time : input.type === 'datetime-local';
      let cur = obj && field ? S.whenOf(obj, field) : S.when(input.value);
      const wrap = document.createElement('span');
      wrap.className = 'dtf' + (time ? ' time' : '') + (o.up ? ' up' : '');
      wrap.innerHTML = `<input type="text" class="dtf-t" autocomplete="off" spellcheck="false" placeholder="${time ? 'jj/mm/aaaa hh:mm' : 'jj/mm/aaaa'}"><button type="button" class="dtf-e" tabindex="-1">~</button><button type="button" class="dtf-c" tabindex="-1" title="Ouvrir le calendrier">▾</button><input type="date" class="dtf-n" tabindex="-1" aria-hidden="true">${(o.chips || []).length ? `<span class="dtf-chips">${o.chips.map((c, i) => `<button type="button" data-i="${i}" tabindex="-1">${esc(c[0])}</button>`).join('')}</span>` : ''}`;
      const text = wrap.querySelector('.dtf-t'),
        est = wrap.querySelector('.dtf-e'),
        cal = wrap.querySelector('.dtf-c'),
        nat = wrap.querySelector('.dtf-n');
      if (input.id) {
        text.id = input.id + 'Txt';
      }
      if (input.disabled) {
        text.disabled = est.disabled = cal.disabled = true;
      }
      input.parentNode.insertBefore(wrap, input);
      input.type = 'hidden';
      wrap.appendChild(input);
      const HELP = `Date : jj/mm/aaaa, mm/aaaa ou aaaa${time ? ', puis l’heure hh:mm' : ''} (jjmmaaaa accepté). « ~ » devant la date : date estimée.`;
      const show = () => {
        text.value = S.whenText(cur, { time });
        text.classList.remove('bad');
        text.title = HELP;
        const e = !!cur.value && cur.certainty === 'estimated';
        est.classList.toggle('on', e);
        wrap.classList.toggle('est', e);
        est.title = e
          ? 'Date approximative (« ~ ») : elle ne déclenche pas d’alerte. Cliquer pour la dire exacte.'
          : '« ~ » = date approximative : cliquer si la date n’est pas sûre (elle ne déclenchera pas d’alerte).';
        est.setAttribute('aria-label', e ? 'date approximative' : 'dire la date approximative');
      };
      const commit = w => {
        w = S.when(w);
        if (!time && w.value.length > 10) w = S.when(w.value.slice(0, 10), w);
        cur = w;
        if (obj && field) {
          const D = SV.app && SV.app.dossier;
          if (D && S.edit) S.edit(D, {}, () => S.setWhen(obj, field, w));
          else S.setWhen(obj, field, w);
        } // avant les gestionnaires : un rendu refait lit déjà la certitude
        input.value = w.value;
        show();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        if (o.onchange) o.onchange(w);
      };
      const bad = why => {
        text.classList.add('bad');
        text.title = why + ' ' + HELP;
      };
      text.onchange = () => {
        const w = S.whenParse(text.value, { source: 'typed' });
        if (!w) {
          bad('Date non comprise.');
          return;
        }
        if (o.full && w.value && w.value.length < 10) {
          bad('Le jour est attendu ici.');
          return;
        }
        commit(w);
      };
      text.onkeydown = ev => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          text.blur();
        }
      };
      est.onclick = () => {
        if (!cur.value) {
          text.focus();
          return;
        }
        commit(
          S.when(cur.value, { certainty: cur.certainty === 'estimated' ? 'known' : 'estimated', source: cur.source })
        );
      };
      cal.onclick = () => {
        const v =
          cur.value.length >= 10 ? cur.value.slice(0, 10) : (o.near && S.whenValue(o.near()).slice(0, 10)) || '';
        nat.value = v.length === 10 ? v : '';
        try {
          if (nat.showPicker) nat.showPicker();
          else nat.click();
        } catch (e) {
          nat.click();
        }
      };
      nat.onchange = () => {
        if (nat.value)
          commit(
            S.when(nat.value + (time && cur.value.length > 10 ? cur.value.slice(10) : ''), { certainty: cur.certainty })
          );
      };
      wrap.querySelectorAll('.dtf-chips button').forEach(
        b =>
          (b.onmousedown = ev => {
            ev.preventDefault();
            const r = o.chips[+b.dataset.i][1]();
            if (r) commit(typeof r === 'string' ? S.when(r, { certainty: cur.certainty }) : r);
          })
      );
      show();
      return (input._dtf = {
        el: wrap,
        get: () => cur,
        set: w => {
          cur = S.when(w);
          input.value = cur.value;
          show();
        },
      });
    },
    /** tous les champs de date d'un formulaire lié à un objet par data-f (bindFields) */
    upgradeAll(root, obj, o) {
      root
        .querySelectorAll('input[type=date][data-f], input[type=datetime-local][data-f]')
        .forEach(el => DF.upgrade(el, obj, el.dataset.f, typeof o === 'function' ? o(el.dataset.f) : o));
    },
    /** jour décalé de n jours ('aaaa-mm-jj'), '' si la date de départ n'est pas au jour */
    plus(day, n) {
      const w = S.when(day);
      return w.value.length >= 10 ? S.whenShift(w.value.slice(0, 10), n * 1440).value : '';
    },
    /** raccourcis de la fin d'un séjour d'après son début */
    stayChips(start) {
      return [
        ['même jour', 0],
        ['+ 2 j', 2],
        ['+ 5 j', 5],
        ['+ 7 j', 7],
        ['+ 14 j', 14],
      ].map(([l, n]) => [l, () => DF.plus(start(), n)]);
    },
    /** texte d'une date du dossier : « ~03/2019 » */
    text(obj, field, o) {
      return S.whenText(S.whenOf(obj, field), o);
    },
    /** mention « n dates estimées », une fois par écran ('' s'il n'y en a pas) */
    estimatedNote(n) {
      return n
        ? `<span class="dtf-count" title="Dates estimées (« ~ ») de cet écran : elles ne déclenchent pas d’alerte.">~ ${n} date${n > 1 ? 's' : ''} estimée${n > 1 ? 's' : ''}</span>`
        : '';
    },
  };
  SV.DateField = DF;
})(window.SV);
