/* EpiScope — feedback_ui.js : bouton « Faire un retour » (à côté de l'aide).
 *   Capture de l'onglet (getDisplayMedia, onglet courant proposé ; à défaut image collée ou choisie, ou pas de capture),
 *   prise après masquage de l'identité dans la page (noms, IPP, date de naissance du dossier ouvert et noms affichés de la
 *   liste des patients remplacés par « ••• » le temps de la capture) ; annotation (crayon, cadre, masque noir, annuler) ;
 *   type, gravité, description, attendu ; contexte joint par SV.Feedback.build (feedback.js).
 *   Rangement : bibliothèque en répertoire → logs/retours/<…>/retour.json + capture.png à sa racine, avec
 *   logs/lire_les_retours.html (feedback_viewer.js) et logs/LISEZMOI.txt ; bibliothèque du navigateur → archive .zip
 *   téléchargée de même structure. Le navigateur ne peut pas écrire à côté du fichier EpiScope.html lui-même.          */
(function (SV) {
  'use strict';
  const S = SV.Store,
    L = SV.Library,
    A = SV.app,
    F = SV.Feedback,
    esc = SV.U.esc,
    $ = id => document.getElementById(id);
  const MAXW = 2400;

  // ---------------------------------------------------------------- traces du poste : déplacements et clics
  // l'évènement est servi avec l'application pour this et (loc, st) pour arguments
  SV.Bus.on(
    'nav:after',
    function (loc) {
      F.noteNav(loc, this && this.ui && this.ui.screen);
    },
    'feedback'
  );
  /** description d'un élément cliqué, sans texte saisi : balise, id, classes, data-a / data-v, texte d'un bouton */
  function describe(t) {
    const el =
      t.closest &&
      (t.closest('button,a,[role=tab],summary,label,select,input,textarea,[data-a],[data-v],tr[data-id]') || t);
    if (!el || !el.tagName) return null;
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = [...(el.classList || [])].slice(0, 3);
    if (cls.length) s += '.' + cls.join('.');
    for (const k of ['a', 'v', 'k', 'tab', 'view'])
      if (el.dataset && el.dataset[k]) s += `[data-${k}=${String(el.dataset[k]).slice(0, 40)}]`;
    if (el.type && el.tagName === 'INPUT') s += `[type=${el.type}]`;
    const scr = el.closest('.screen[id], .modal');
    if (scr) s = (scr.id ? '#' + scr.id : '.modal') + ' ' + s;
    const o = { el: s };
    if (/^(BUTTON|SUMMARY)$/.test(el.tagName) && el.id !== 'crPatient')
      o.text = String(el.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);
    return o;
  }
  document.addEventListener(
    'click',
    e => {
      if (e.target && e.target.closest && e.target.closest('.fb-modal')) return;
      try {
        F.noteClick(describe(e.target));
      } catch (err) {
        /* trace de clic seulement : sans conséquence pour l'application */
      }
    },
    true
  );

  // ---------------------------------------------------------------- identité masquée le temps de la capture
  /** remplace les secrets dans les textes et les champs de la page ; renvoie la fonction qui remet tout en place */
  function maskPage(re) {
    if (!re) return () => {};
    const undo = [],
      w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.parentElement && n.parentElement.closest('.fb-modal, script, style')) continue;
      const v = n.nodeValue,
        nv = v.replace(re, '•••');
      if (nv !== v) {
        undo.push(() => (n.nodeValue = v));
        n.nodeValue = nv;
      }
    }
    document.querySelectorAll('input, textarea').forEach(el => {
      if (el.closest('.fb-modal') || el.type === 'file') return;
      const v = el.value,
        nv = typeof v === 'string' ? v.replace(re, '•••') : v;
      if (nv !== v) {
        undo.push(() => (el.value = v));
        el.value = nv;
      }
    });
    return () => undo.reverse().forEach(f => f());
  }
  /** secrets du dossier ouvert : identité (S.secretsOf) et noms saisis dans l'arbre généalogique (frères, sœurs, parents) */
  function dossierSecrets(d) {
    if (!d) return [];
    const ped = d.patient && d.patient.clin && d.patient.clin.pedigree,
      out = S.secretsOf(d);
    for (const p of (ped && ped.persons) || [])
      if (p && p.label && String(p.label).trim().length >= 3) out.push(p.label);
    return out;
  }
  async function listNames() {
    try {
      const list = await L.list();
      const out = [];
      for (const x of list || []) {
        for (const v of [x.display, x.pseudo]) if (v && v !== x.subject) out.push(v, ...String(v).split(/\s+/));
      }
      return out.filter(s => s && s.length >= 3);
    } catch (e) {
      return SV.U.warn('feedback.listNames', e) || [];
    }
  }

  // ---------------------------------------------------------------- capture
  async function grabTab() {
    const md = navigator.mediaDevices;
    if (!md || !md.getDisplayMedia) throw new Error('capture d’écran indisponible dans ce navigateur');
    const stream = await md.getDisplayMedia({
      video: { displaySurface: 'browser' },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
    });
    try {
      const v = document.createElement('video');
      v.muted = true;
      v.srcObject = stream;
      await v.play();
      await new Promise(r => setTimeout(r, 350));
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      return c;
    } finally {
      stream.getTracks().forEach(t => t.stop());
    }
  }
  async function blobToCanvas(blob) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    return c;
  }
  /** image trop large réduite (une capture d'écran Retina de 5 Mo n'apprend rien de plus) */
  function fit(c) {
    if (c.width <= MAXW) return c;
    const k = MAXW / c.width,
      o = document.createElement('canvas');
    o.width = MAXW;
    o.height = Math.round(c.height * k);
    o.getContext('2d').drawImage(c, 0, 0, o.width, o.height);
    return o;
  }

  // ---------------------------------------------------------------- contexte joint
  function context() {
    const d = A.dossier,
      ui = A.ui || {},
      ctx = A.ctx || {},
      loc = {};
    if (A.loc)
      for (const k of Object.keys(A.loc)) if (A.loc[k] != null && typeof A.loc[k] !== 'object') loc[k] = A.loc[k];
    const ids = {};
    for (const k of Object.keys(ctx)) if (/Id$/.test(k) && typeof ctx[k] === 'string') ids[k] = ctx[k];
    const ua = navigator.userAgent,
      br =
        /Edg\/(\d+)/.exec(ua) ||
        /Chrome\/(\d+)/.exec(ua) ||
        /Firefox\/(\d+)/.exec(ua) ||
        /Version\/(\d+).*Safari/.exec(ua);
    const H = document.documentElement;
    const modals = [...document.querySelectorAll('.modal:not([hidden]):not(.fb-modal) .modal-head span')]
      .map(e => e.textContent.trim().slice(0, 80))
      .filter(Boolean);
    return {
      app: {
        name: 'EpiScope',
        version: (window.EPISCOPE_BRAND && window.EPISCOPE_BRAND.version) || '',
        build: window.EPISCOPE_BUILD || null,
        mode: L.mode,
        file: decodeURIComponent(
          String(location.pathname || '')
            .split('/')
            .pop() || ''
        ),
        lang: (SV.I18n && SV.I18n.lang) || 'fr',
      },
      env: {
        browser: br ? br[0].replace('/', ' ') : '',
        ua,
        platform: navigator.platform || '',
        screen: [screen.width, screen.height],
        viewport: [innerWidth, innerHeight],
        dpr: Math.round((devicePixelRatio || 1) * 100) / 100,
        theme: H.dataset.theme || '',
        density: [H.classList.contains('dense') && 'dense', H.classList.contains('proj') && 'proj']
          .filter(Boolean)
          .join(' '),
        anon: !!A.anon,
      },
      where: {
        screen: ui.screen || '',
        loc,
        ids,
        subject: d ? S.subjectLabel(d) || '' : '',
        counts: d
          ? {
              explorations: (d.explorations || []).length,
              seizures: (d.seizures || []).length,
              imaging: (d.imaging || []).length,
              meetings: (d.meetings || []).length,
            }
          : null,
        modals,
        focus:
          document.activeElement && document.activeElement !== document.body
            ? (describe(document.activeElement) || {}).el
            : '',
      },
    };
  }

  // ---------------------------------------------------------------- fenêtre
  const M = {
    /** fenêtre « Faire un retour » : capture (onglet, image collée ou choisie), annotation, description */
    feedbackOpen() {
      if (document.querySelector('.fb-modal')) return;
      const m = document.createElement('div');
      m.className = 'modal fb-modal';
      m.innerHTML = `<div class="modal-card wide fb-card" role="dialog" aria-label="Faire un retour">
        <div class="modal-head"><span>Faire un retour</span><button class="close" title="Fermer sans enregistrer">✕</button></div>
        <div class="fb-body">
          <div class="fb-shot">
            <div class="fb-tools" hidden>
              <button class="mini-btn on" data-t="pen" title="Entourer, souligner (rouge)">✎ Crayon</button>
              <button class="mini-btn" data-t="rect" title="Encadrer une zone (rouge)">▭ Cadre</button>
              <button class="mini-btn" data-t="mask" title="Cacher une zone (noir) : un nom, une valeur qui ne doit pas sortir">■ Masquer</button>
              <button class="mini-btn" data-a="undo" title="Annuler le dernier trait">↶ Annuler</button>
              <span class="spacer"></span>
              <button class="mini-btn" data-a="drop" title="Retirer la capture">Retirer la capture</button>
            </div>
            <div class="fb-canvas-box"><canvas class="fb-canvas" hidden></canvas>
              <div class="fb-empty">
                <button class="primary" data-a="grab">Capturer l’écran</button>
                <div class="hint">Le navigateur demande de partager l’onglet : choisissez l’onglet d’EpiScope. Le nom du patient est masqué le temps de la capture.</div>
                <div class="fb-or"><button class="mini-btn" data-a="file">Choisir une image…</button> <span class="hint">ou collez une image (Ctrl+V)</span></div>
                <input type="file" class="fb-file" accept="image/*" hidden>
              </div>
            </div>
          </div>
          <div class="fb-form">
            <div class="fb-row"><span class="fb-lab">Type</span><span class="seg fb-kind">${Object.entries(F.KINDS)
              .map(([k, t], i) => `<button data-k="${k}" class="${i ? '' : 'on'}">${esc(t)}</button>`)
              .join('')}</span></div>
            <div class="fb-row"><span class="fb-lab">Gravité</span><span class="seg fb-sev">${Object.entries(F.SEVERITY)
              .map(([k, t]) => `<button data-k="${k}" class="${k === 'annoy' ? 'on' : ''}">${esc(t)}</button>`)
              .join('')}</span></div>
            <label class="fb-field">Que s’est-il passé ?<textarea class="fb-text" rows="5" placeholder="Ce que vous faisiez, ce qui s’est passé ; ou l’idée, la question."></textarea></label>
            <label class="fb-field">Qu’attendiez-vous ? <span class="hint">(facultatif)</span><textarea class="fb-exp" rows="3"></textarea></label>
            <label class="fb-field fb-userline">Votre nom ou vos initiales<input class="fb-user" value="${esc(L.user || '')}" placeholder="pour savoir qui relancer"></label>
            <div class="hint">Joints automatiquement : écran ouvert, derniers déplacements et clics, erreurs de la console, version de l’application et du navigateur. Jamais le nom du patient (seul son code). Regardez la capture et masquez ce qui ne doit pas sortir.</div>
          </div>
        </div>
        <div class="modal-foot"><span class="hint fb-where"></span><span class="spacer"></span><button class="cancel">Annuler</button><button class="primary fb-save">Enregistrer le retour</button></div>
      </div>`;
      document.body.appendChild(m);
      const q = s => m.querySelector(s);
      const st = { base: null, ops: [], tool: 'pen', names: [] };
      listNames().then(n => (st.names = n));
      q('.fb-where').textContent =
        L.mode === 'folder'
          ? 'Rangé dans logs/ à la racine de la bibliothèque'
          : 'Bibliothèque du navigateur : le retour sera téléchargé en archive .zip';
      const cv = q('.fb-canvas'),
        g = cv.getContext('2d');
      const lw = () => Math.max(3, Math.round(cv.width / 450));
      const draw = () => {
        if (!st.base) return;
        g.drawImage(st.base, 0, 0);
        for (const o of st.ops) {
          if (o.t === 'pen') {
            g.strokeStyle = '#e0201b';
            g.lineWidth = lw();
            g.lineJoin = g.lineCap = 'round';
            g.beginPath();
            o.p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.stroke();
          } else {
            const [x0, y0] = o.p[0],
              [x1, y1] = o.p[o.p.length - 1];
            if (o.t === 'mask') {
              g.fillStyle = '#000';
              g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
            } else {
              g.strokeStyle = '#e0201b';
              g.lineWidth = lw();
              g.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
            }
          }
        }
      };
      const setBase = c => {
        st.base = fit(c);
        st.ops = [];
        cv.width = st.base.width;
        cv.height = st.base.height;
        cv.hidden = false;
        q('.fb-empty').hidden = true;
        q('.fb-tools').hidden = false;
        draw();
      };
      const pt = e => {
        const r = cv.getBoundingClientRect();
        return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height];
      };
      let cur = null;
      cv.onpointerdown = e => {
        if (!st.base) return;
        cv.setPointerCapture(e.pointerId);
        cur = { t: st.tool, p: [pt(e)] };
        st.ops.push(cur);
      };
      cv.onpointermove = e => {
        if (!cur) return;
        if (cur.t === 'pen') cur.p.push(pt(e));
        else cur.p[1] = pt(e);
        draw();
      };
      cv.onpointerup = () => {
        if (cur && cur.p.length < 2) st.ops.pop();
        cur = null;
        draw();
      };
      const onPaste = e => {
        const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => /^image\//.test(x.type));
        if (!it) return;
        e.preventDefault();
        blobToCanvas(it.getAsFile())
          .then(setBase)
          .catch(err => SV.U.warn('feedback.paste', err));
      };
      document.addEventListener('paste', onPaste);
      const close = () => {
        document.removeEventListener('paste', onPaste);
        document.removeEventListener('keydown', onKey, true);
        m.remove();
      };
      const onKey = e => {
        if (e.key === 'Escape' && document.body.contains(m)) {
          e.stopPropagation();
          close();
        }
      };
      document.addEventListener('keydown', onKey, true);
      const seg = sel =>
        q(sel).addEventListener('click', e => {
          const b = e.target.closest('button');
          if (!b) return;
          q(sel)
            .querySelectorAll('button')
            .forEach(x => x.classList.toggle('on', x === b));
        });
      seg('.fb-kind');
      seg('.fb-sev');
      q('.fb-file').onchange = e => {
        const f = e.target.files[0];
        if (f)
          blobToCanvas(f)
            .then(setBase)
            .catch(err => this.toast('Image illisible : ' + (err.message || err), 4000));
      };
      m.addEventListener('click', async e => {
        const t = e.target.closest('[data-t]'),
          a = e.target.closest('[data-a]');
        if (t) {
          st.tool = t.dataset.t;
          m.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === t));
          return;
        }
        if (!a) return;
        if (a.dataset.a === 'undo') {
          st.ops.pop();
          draw();
        } else if (a.dataset.a === 'drop') {
          st.base = null;
          cv.hidden = true;
          q('.fb-empty').hidden = false;
          q('.fb-tools').hidden = true;
        } else if (a.dataset.a === 'file') q('.fb-file').click();
        else if (a.dataset.a === 'grab') {
          const secrets = dossierSecrets(A.dossier).concat(st.names);
          m.hidden = true;
          document.body.classList.add('fb-masking');
          const unmask = maskPage(F.secretRe(secrets));
          try {
            setBase(await grabTab());
          } catch (err) {
            if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError')
              this.toast('Capture impossible : ' + (err.message || err) + ' — collez ou choisissez une image.', 5000);
          } finally {
            unmask();
            document.body.classList.remove('fb-masking');
            m.hidden = false;
          }
        }
      });
      q('.close').onclick = q('.cancel').onclick = close;
      q('.fb-save').onclick = async () => {
        const text = q('.fb-text').value.trim();
        if (!text) {
          q('.fb-text').focus();
          q('.fb-text').classList.add('fb-need');
          return;
        }
        const user = q('.fb-user').value.trim();
        if (user && user !== L.user) L.user = user;
        q('.fb-save').disabled = true;
        try {
          let png = null;
          if (st.base) {
            draw();
            png = await new Promise(r => cv.toBlob(r, 'image/png'));
          }
          const on = sel => (q(sel + ' button.on') || {}).dataset;
          const c = context();
          const rec = F.build(
            Object.assign(c, {
              kind: (on('.fb-kind') || {}).k,
              severity: (on('.fb-sev') || {}).k,
              text,
              expected: q('.fb-exp').value,
              user: user || L.user,
              capture: png ? 'capture.png' : null,
              warned: Object.assign({}, SV.U.warned),
              secrets: dossierSecrets(A.dossier).concat(st.names),
            })
          );
          rec.folder = F.folderOf(rec);
          const where = await this.feedbackStore(rec, png);
          close();
          this.toast('Merci : retour enregistré ' + where, 4500);
        } catch (err) {
          q('.fb-save').disabled = false;
          SV.U.warn('feedback.save', err);
          this.toast('Retour non enregistré : ' + (err.message || err), 5000);
        }
      };
      setTimeout(() => q('.fb-text').focus(), 30);
      return m;
    },
    /** range le retour : logs/ de la bibliothèque (répertoire), sinon archive .zip téléchargée ; → texte « où » */
    async feedbackStore(rec, png) {
      const json = JSON.stringify(rec, null, 2);
      if (L.mode === 'folder') {
        await L.writeRootFile('logs/' + rec.folder + '/retour.json', json);
        if (png) await L.writeRootFile('logs/' + rec.folder + '/capture.png', png);
        await L.writeRootFile('logs/lire_les_retours.html', F.viewerHtml());
        await L.writeRootFile('logs/LISEZMOI.txt', F.LISEZMOI);
        return 'dans logs/ de la bibliothèque (lire_les_retours.html pour les trier)';
      }
      const files = [
        { name: rec.folder + '/retour.json', data: json },
        { name: 'lire_les_retours.html', data: F.viewerHtml() },
        { name: 'LISEZMOI.txt', data: F.LISEZMOI },
      ];
      if (png) files.push({ name: rec.folder + '/capture.png', data: new Uint8Array(await png.arrayBuffer()) });
      const name = 'retour_' + rec.folder.split('/').pop() + '.zip';
      this.download(name, await SV.Zip.write(files), 'application/zip');
      return 'dans l’archive ' + name + ' (téléchargements)';
    },
  };
  Object.assign(A, M);
  const b = $('btnFeedback');
  if (b) b.onclick = () => A.feedbackOpen();
})(window.SV);
