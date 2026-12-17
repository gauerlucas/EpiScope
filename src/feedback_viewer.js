/* EpiScope — feedback_viewer.js : visionneuse autonome des retours, logs/lire_les_retours.html.
 *   SV.Feedback.viewerHtml() → page HTML hors ligne, écrite dans logs/ avec chaque retour (feedback_ui.js). Elle ouvre le
 *   dossier logs/ (File System Access, lecture et écriture : l'état d'un retour est réécrit dans son retour.json), ou des
 *   archives .zip de retours envoyées par d'autres postes (état gardé dans le navigateur). Tri visuel : vignettes, filtres
 *   par état, type, gravité, utilisateur, texte ; état, priorité et note de tri ; « Préparer le lot » → archive
 *   lot_retours_<date>.zip (LOT.md pour la session de correction, lot.json, captures) et retours marqués « Envoyé ».
 *   Rien n'est jamais effacé : un retour sans suite est « Écarté » ; « Supprimer » range le répertoire du retour dans
 *   logs/corbeille/ (archive : retour masqué dans ce navigateur).
 *   Retours du 16 déc. : dernière base rouverte à l'ouverture (handle du dossier et archives gardés en IndexedDB) ;
 *   sélection multiple (cases, Maj + clic, Ctrl + clic) et actions groupées ; tous les champs modifiables (F.patch) ;
 *   masques ajoutés sur la capture, l'originale gardée (capture_orig.png).
 *   La page reprend zip.js et feedback.js par leurs fabriques (SV._factories) ; viewerMain ci-dessous est son script, écrit
 *   comme du code ordinaire puis recopié dans la page (aucun accès à l'application). Textes en français seulement.     */
(function (SV) {
  'use strict';
  const CSS = `
:root{color-scheme:light;--bg:#f6f5f2;--card:#fff;--line:#d9d6cf;--text:#1f2328;--muted:#6b6f76;--accent:#1d5fa8;--accent-ink:#fff;
--bug:#b3261e;--ui:#7a4cc2;--idea:#1d7a46;--question:#8a6d00;--block:#b3261e;--annoy:#b86200;--minor:#5f6b7a}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--text)}
header{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line);padding:10px 16px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
header h1{font-size:17px;margin:0 12px 0 0}button,select,input,textarea{font:inherit;color:inherit}
button{border:1px solid var(--line);background:var(--card);border-radius:6px;padding:5px 10px;cursor:pointer}
button.primary{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}button:disabled{opacity:.5;cursor:default}
.bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 16px;border-bottom:1px solid var(--line)}
.chip{border-radius:14px;padding:3px 10px}.chip.on{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.chip b{font-weight:600;margin-left:4px}.spacer{flex:1}.muted{color:var(--muted)}
input[type=search]{border:1px solid var(--line);border-radius:6px;padding:5px 8px;min-width:220px}
select{border:1px solid var(--line);border-radius:6px;padding:4px 6px;background:var(--card)}
main{padding:14px 16px}.empty{padding:60px 20px;text-align:center;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;overflow:hidden;display:flex;flex-direction:column;cursor:pointer}
.card:hover{border-color:var(--accent)}.card.sel{outline:2px solid var(--accent)}
.thumb{height:150px;background:#e9e7e2 center/cover no-repeat;display:flex;align-items:center;justify-content:center;color:var(--muted)}
.cbody{padding:8px 10px;display:flex;flex-direction:column;gap:4px}.ctitle{font-weight:600}
.tags{display:flex;gap:4px;flex-wrap:wrap;align-items:center}.tag{font-size:12px;border-radius:4px;padding:1px 6px;border:1px solid currentColor}
.k-bug{color:var(--bug)}.k-ui{color:var(--ui)}.k-idea{color:var(--idea)}.k-question{color:var(--question)}
.s-block{color:var(--block)}.s-annoy{color:var(--annoy)}.s-minor{color:var(--minor)}
.st{font-size:12px;border-radius:4px;padding:1px 6px;background:#ecebe7}.st-envoyer{background:#dbe8f7}.st-envoye{background:#e3e3f3}
.st-traite{background:#dcefe2}.st-ecarte{background:#eee;color:var(--muted)}
.stars{letter-spacing:1px;color:#c08a00}.cfoot{display:flex;justify-content:space-between;font-size:12px;color:var(--muted)}
.detail{position:fixed;inset:0;background:rgba(20,22,26,.45);z-index:10;display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:24px}
.dcard{background:var(--card);border-radius:10px;max-width:1200px;width:100%;display:grid;grid-template-columns:minmax(0,3fr) minmax(320px,2fr);gap:0}
.dimg{background:#e9e7e2;display:flex;align-items:flex-start;justify-content:center;border-right:1px solid var(--line);min-height:300px}
.dimg img{max-width:100%;display:block;cursor:zoom-in}.dside{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.dside h2{font-size:16px;margin:0}.dtext{white-space:pre-wrap;background:#faf9f7;border:1px solid var(--line);border-radius:6px;padding:8px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}textarea{width:100%;min-height:70px;border:1px solid var(--line);border-radius:6px;padding:6px}
details{border:1px solid var(--line);border-radius:6px;padding:4px 8px}summary{cursor:pointer;color:var(--muted)}
pre{white-space:pre-wrap;word-break:break-word;font-size:12px;margin:6px 0;max-height:260px;overflow:auto}
.err{color:var(--bug)}.star{border:none;background:none;font-size:18px;padding:0 1px;color:#c08a00}
.thumb{position:relative}.pick{position:absolute;top:6px;left:6px;background:rgba(255,255,255,.9);border-radius:5px;padding:2px 4px;line-height:1}
.pick input{width:17px;height:17px;margin:0;cursor:pointer;vertical-align:middle}.small{font-size:12px}
button.danger{color:var(--bug);border-color:var(--bug)}button.primary.danger{background:var(--bug);color:#fff}
button.big{font-size:16px;padding:9px 18px}.tag.ed{color:var(--accent)}
.dimg{flex-direction:column}.dimgw{width:100%}.dimgb{padding:8px;justify-content:center}
.dtitle{font-size:16px;font-weight:600;border:1px solid var(--line);border-radius:6px;padding:5px 8px;width:100%}
.dside label{display:flex;flex-direction:column;gap:2px}.dside label.row{flex-direction:row}.dside .row label{flex-direction:row;gap:4px;align-items:center}
.dside input:not([type]){border:1px solid var(--line);border-radius:6px;padding:4px 6px}
.ann{z-index:15}.annc{background:var(--card);border-radius:10px;padding:10px;max-width:96vw;display:flex;flex-direction:column;gap:8px}
.annc [data-t].on{background:var(--accent);color:var(--accent-ink)}.annw{overflow:auto;max-height:82vh}
.annv{display:block;max-width:100%;cursor:crosshair;touch-action:none}
.ask{position:fixed;inset:0;background:rgba(20,22,26,.45);z-index:30;display:flex;align-items:center;justify-content:center}
.askc{background:var(--card);border-radius:10px;padding:16px 18px;max-width:440px}
.toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#1f2328;color:#fff;padding:8px 14px;border-radius:6px;z-index:20}
@media (max-width:900px){.dcard{grid-template-columns:1fr}.dimg{border-right:none}}`;
  const BODY = `
<header><h1>Retours EpiScope</h1>
<button class="primary" id="reopen" hidden>Rouvrir</button>
<button id="open">Ouvrir le dossier des retours…</button>
<button id="zips">Ajouter des archives .zip…</button>
<input type="file" id="zipIn" accept=".zip" multiple hidden><input type="file" id="dirIn" webkitdirectory hidden>
<span class="muted" id="src"></span><span class="spacer"></span>
<button id="lot" class="primary" disabled>Préparer le lot</button></header>
<div class="bar" id="chips"></div>
<div class="bar"><input type="search" id="q" placeholder="Rechercher (texte, écran, utilisateur, erreur)…">
<select id="kind"><option value="">tous les types</option></select><select id="sev"><option value="">toutes les gravités</option></select>
<select id="user"><option value="">tous les utilisateurs</option></select>
<select id="sort"><option value="recent">le plus récent d’abord</option><option value="prio">priorité, puis gravité</option><option value="old">le plus ancien d’abord</option></select>
<span class="spacer"></span><span class="muted" id="count"></span></div>
<div class="bar" id="bulk" hidden><button id="all" title="Sélectionner tous les retours affichés (Ctrl + A)">Tout sélectionner</button><button id="none" class="need" title="Échap">Aucun</button>
<span class="muted" id="nsel"></span><select id="bStatus" class="need"><option value="">Mettre l’état…</option></select>
<select id="bPrio" class="need"><option value="">Priorité…</option><option value="0">aucune</option><option value="1">★</option><option value="2">★★</option><option value="3">★★★</option></select>
<button id="bDrop" class="need">Écarter</button><button id="bDel" class="need danger" title="Suppr">Supprimer…</button>
<span class="muted small">case d’une vignette, Maj + clic : une plage, Ctrl + clic : ajouter</span></div>
<main id="main"><div class="empty">Ouvrez le dossier <b>logs</b> de la bibliothèque EpiScope (ou ajoutez les archives .zip reçues d’autres postes).<br>
Marquez « À envoyer » les retours à corriger, puis « Préparer le lot » : l’archive produite est celle à transmettre.</div></main>`;

  /** script de la page (exécuté dans la visionneuse, jamais dans l'application) */
  function viewerMain(SV) {
    const F = SV.Feedback,
      $ = id => document.getElementById(id),
      esc = s =>
        String(s == null ? '' : s).replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
    const LSK = 'episcope_retours_etat';
    let local = {};
    try {
      local = JSON.parse(localStorage.getItem(LSK) || '{}') || {};
    } catch (e) {
      local = {};
    }
    const items = [],
      sel = new Set();
    let root = null,
      cur = null,
      anchor = null;
    const filt = { status: 'actifs', kind: '', sev: '', user: '', q: '', sort: 'recent' };
    const EMPTY = $('main').innerHTML;
    const ACTIVE = { nouveau: 1, envoyer: 1 };
    const toast = (t, ms) => {
      const d = document.createElement('div');
      d.className = 'toast';
      d.textContent = t;
      document.body.appendChild(d);
      setTimeout(() => d.remove(), ms || 2500);
    };
    const fmt = r => (r.createdLocal || String(r.created || '').replace('T', ' ')).slice(0, 16);
    const base = p =>
      String(p || '')
        .replace(/\/+$/, '')
        .split('/')
        .pop();
    const opts = (o, v) =>
      Object.entries(o)
        .map(([k, t]) => `<option value="${k}"${v === k ? ' selected' : ''}>${esc(t)}</option>`)
        .join('');

    // ---------------------------------------------------------------- mémoire du navigateur (dernière base, archives)
    let dbp = null;
    function kv(op, key, val) {
      if (!window.indexedDB) return Promise.resolve(null);
      dbp =
        dbp ||
        new Promise((res, rej) => {
          const q = indexedDB.open('episcope_retours', 1);
          q.onupgradeneeded = () => q.result.createObjectStore('kv');
          q.onsuccess = () => res(q.result);
          q.onerror = () => rej(q.error);
        });
      return dbp
        .then(
          db =>
            new Promise((res, rej) => {
              const t = db.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'),
                st = t.objectStore('kv'),
                q = op === 'get' ? st.get(key) : op === 'del' ? st.delete(key) : st.put(val, key);
              q.onsuccess = () => res(op === 'get' ? q.result : true);
              q.onerror = () => rej(q.error);
            })
        )
        .catch(e => {
          console.warn('mémoire du navigateur indisponible', e);
          return null;
        });
    }
    function keepLocal(it) {
      local[it.r.id] = F.localOf(it.r);
      try {
        localStorage.setItem(LSK, JSON.stringify(local));
      } catch (e) {
        toast('État non gardé (stockage du navigateur indisponible)');
      }
    }

    // ---------------------------------------------------------------- lecture
    async function add(r, o) {
      if (!r || r.schema !== F.SCHEMA || !r.id) return;
      if (items.some(x => x.r.id === r.id)) return;
      const it = Object.assign({ r, url: '' }, o);
      it.folder = 'retours/' + base(o.path);
      if (!it.dh && local[r.id]) {
        if (local[r.id].deleted) return;
        Object.assign(r, local[r.id]);
      }
      if (!it.dh) {
        const c = await kv('get', 'cap:' + r.id);
        if (c) {
          it.orig = it.capture;
          it.capture = c;
        }
      }
      if (it.capture) it.url = URL.createObjectURL(it.capture);
      items.push(it);
    }
    async function scanDir(dh, path, depth, parent) {
      let json = null,
        cap = null;
      const subs = [];
      for await (const [name, h] of dh.entries()) {
        if (h.kind === 'file' && name === 'retour.json') json = h;
        else if (h.kind === 'directory' && depth < 4 && name !== 'lots' && name !== 'corbeille' && name[0] !== '.')
          subs.push([name, h]);
      }
      if (json) {
        try {
          const r = JSON.parse(await (await json.getFile()).text());
          if (r.capture)
            try {
              cap = await (await dh.getFileHandle(r.capture)).getFile();
            } catch (e) {
              cap = null;
            }
          await add(r, { path, dh, parent, capture: cap });
        } catch (e) {
          console.warn('retour illisible', path, e);
        }
      }
      for (const [name, h] of subs) await scanDir(h, path ? path + '/' + name : name, depth + 1, dh);
    }
    /** ouvre un dossier de retours (handle de File System Access) ; remember : gardé pour la prochaine ouverture */
    async function openRoot(h, remember) {
      for (let k = items.length - 1; k >= 0; k--) if (items[k].dh) items.splice(k, 1);
      sel.clear();
      root = h;
      await scanDir(root, '', 0, null);
      $('src').textContent = 'dossier : ' + root.name;
      $('reopen').hidden = true;
      if (remember !== false) await kv('set', 'dir', h);
      render();
    }
    async function openDir() {
      if (!window.showDirectoryPicker) return $('dirIn').click();
      let h;
      try {
        h = await window.showDirectoryPicker({ mode: 'readwrite', id: 'episcope-retours' });
      } catch (e) {
        return;
      }
      await openRoot(h, true);
    }
    async function fromFiles(files) {
      const by = {};
      for (const f of files) {
        const p = (f.webkitRelativePath || f.name).split('/');
        const name = p.pop(),
          dir = p.join('/');
        (by[dir] = by[dir] || {})[name] = f;
      }
      for (const dir of Object.keys(by)) {
        const g = by[dir];
        if (!g['retour.json']) continue;
        try {
          const r = JSON.parse(await g['retour.json'].text());
          await add(r, { path: dir, capture: (r.capture && g[r.capture]) || null });
        } catch (e) {
          console.warn('retour illisible', dir, e);
        }
      }
      $('src').textContent = 'lecture seule : état gardé dans ce navigateur';
      render();
    }
    /** archives .zip ; remember : gardées dans le navigateur et relues à la prochaine ouverture de la page */
    async function fromZips(files, remember) {
      for (const f of files) {
        try {
          const z = await SV.Zip.read(f);
          for (const n of z.names.filter(n => /(^|\/)retour\.json$/.test(n))) {
            const r = JSON.parse(await z.text(n)),
              dir = n.replace(/\/?retour\.json$/, '');
            const cn = r.capture ? (dir ? dir + '/' : '') + r.capture : '';
            await add(r, {
              path: dir,
              zip: f.name,
              capture: cn && z.has(cn) ? new Blob([await z.bytes(cn)], { type: 'image/png' }) : null,
            });
          }
        } catch (e) {
          toast('Archive illisible : ' + f.name);
        }
      }
      if (remember !== false && files.length) {
        const old = (await kv('get', 'zips')) || [],
          names = new Set(files.map(f => f.name));
        await kv(
          'set',
          'zips',
          old.filter(x => !names.has(x.name)).concat(files.map(f => ({ name: f.name, blob: f })))
        );
      }
      if (!root) $('src').textContent = 'archives : état gardé dans ce navigateur';
      render();
    }
    /** à l'ouverture de la page : dernier dossier (rouvert seul si le navigateur l'autorise encore, sinon bouton
     *  « Rouvrir ») et dernières archives */
    async function restore() {
      const h = await kv('get', 'dir');
      if (h && h.queryPermission) {
        let p = 'prompt';
        try {
          p = await h.queryPermission({ mode: 'readwrite' });
        } catch (e) {
          p = 'prompt';
        }
        if (p === 'granted') await openRoot(h, false);
        else {
          const b = $('reopen');
          b.textContent = 'Rouvrir « ' + h.name + ' »';
          b.hidden = false;
          b.onclick = async () => {
            let q = 'denied';
            try {
              q = await h.requestPermission({ mode: 'readwrite' });
            } catch (e) {
              q = 'denied';
            }
            if (q === 'granted') await openRoot(h, false);
            else toast('Accès refusé : « Ouvrir le dossier des retours… »');
          };
          render();
        }
      }
      const Z = (await kv('get', 'zips')) || [];
      if (Z.length)
        await fromZips(
          Z.map(x => (x.blob instanceof File ? x.blob : new File([x.blob], x.name))),
          false
        );
    }

    // ---------------------------------------------------------------- écriture
    async function writeFile(dh, name, data) {
      const w = await (await dh.getFileHandle(name, { create: true })).createWritable();
      await w.write(data);
      await w.close();
    }
    async function persist(it) {
      if (it.dh) {
        try {
          await writeFile(it.dh, 'retour.json', JSON.stringify(it.r, null, 2));
          return;
        } catch (e) {
          toast('Impossible d’écrire ' + it.folder + '/retour.json : état gardé dans ce navigateur');
          it.dh = null;
        }
      }
      keepLocal(it);
    }
    /** changements d'un retour (champs validés par F.patch), réécrits dans son retour.json ou gardés dans le navigateur */
    async function save(it, ch) {
      const out = F.patch(it.r, ch);
      if ('lot' in (ch || {})) it.r.lot = ch.lot;
      if (Object.keys(out).length || 'lot' in (ch || {})) await persist(it);
      return out;
    }
    async function copyDir(from, to) {
      for await (const [name, h] of from.entries()) {
        if (h.kind === 'file') await writeFile(to, name, await h.getFile());
        else await copyDir(h, await to.getDirectoryHandle(name, { create: true }));
      }
    }
    /** retire des retours : dossier → rangés dans logs/corbeille/ (rien ne se perd) ; archive → marqués supprimés */
    async function remove(list) {
      let n = 0;
      for (const it of list) {
        try {
          if (it.dh && root && it.path) {
            const tr = await root.getDirectoryHandle('corbeille', { create: true }),
              taken = [];
            for await (const [name] of tr.entries()) taken.push(name);
            const dest = await tr.getDirectoryHandle(F.trashName(it.folder, taken), { create: true });
            await copyDir(it.dh, dest);
            await (it.parent || root).removeEntry(base(it.path), { recursive: true });
          } else {
            it.r.deleted = new Date().toISOString();
            keepLocal(it);
          }
          items.splice(items.indexOf(it), 1);
          sel.delete(it.r.id);
          if (it.url) URL.revokeObjectURL(it.url);
          n++;
        } catch (e) {
          console.warn('retour non retiré', it.folder, e);
          toast('Impossible de retirer ' + it.folder);
        }
      }
      if (n) toast(n + ' retour(s) retiré(s)' + (root ? ' (rangés dans logs/corbeille)' : ''));
      render();
    }
    /** petite fenêtre de confirmation (pas de boîte du navigateur) */
    function ask(text, ok) {
      return new Promise(res => {
        const m = document.createElement('div');
        m.className = 'ask';
        m.innerHTML = `<div class="askc"><p>${esc(text)}</p><div class="row"><span class="spacer"></span><button data-v="0">Annuler</button><button class="primary danger" data-v="1">${esc(ok || 'OK')}</button></div></div>`;
        document.body.appendChild(m);
        const done = v => {
          m.remove();
          document.removeEventListener('keydown', key, true);
          res(v);
        };
        const key = e => {
          if (e.key === 'Escape') {
            e.stopImmediatePropagation();
            done(false);
          }
        };
        document.addEventListener('keydown', key, true);
        m.onclick = e => {
          const b = e.target.closest('[data-v]');
          if (b) done(b.dataset.v === '1');
          else if (e.target === m) done(false);
        };
        m.querySelector('[data-v="1"]').focus();
      });
    }
    async function askRemove(list) {
      if (!list.length) return;
      const t =
        list.length === 1
          ? 'Supprimer le retour « ' + (list[0].r.title || '(sans titre)') + ' » ?'
          : 'Supprimer ' + list.length + ' retours ?';
      if (
        await ask(
          t +
            (root
              ? ' Ils sont rangés dans logs/corbeille, d’où ils peuvent revenir.'
              : ' Ils ne seront plus montrés dans ce navigateur.'),
          'Supprimer'
        )
      )
        await remove(list);
    }

    // ---------------------------------------------------------------- liste, sélection
    function shown() {
      const q = filt.q.toLowerCase();
      const L = items.filter(it => {
        const r = it.r;
        if (filt.status === 'actifs' ? !ACTIVE[r.status] : filt.status !== 'tous' && r.status !== filt.status)
          return false;
        if (filt.kind && r.kind !== filt.kind) return false;
        if (filt.sev && r.severity !== filt.sev) return false;
        if (filt.user && r.user !== filt.user) return false;
        if (
          q &&
          !JSON.stringify([r.title, r.text, r.expected, r.note, r.where, r.user, r.console]).toLowerCase().includes(q)
        )
          return false;
        return true;
      });
      const sev = { block: 0, annoy: 1, minor: 2 };
      L.sort((a, b) =>
        filt.sort === 'old'
          ? String(a.r.created).localeCompare(String(b.r.created))
          : filt.sort === 'prio'
            ? (b.r.priority || 0) - (a.r.priority || 0) ||
              (sev[a.r.severity] ?? 1) - (sev[b.r.severity] ?? 1) ||
              String(b.r.created).localeCompare(String(a.r.created))
            : String(b.r.created).localeCompare(String(a.r.created))
      );
      return L;
    }
    const picked = () => items.filter(it => sel.has(it.r.id));
    const stars = n => (n ? '★'.repeat(n) : '');
    const whereText = r => {
      const W = r.where || {},
        l = W.loc || {};
      return [W.screen, l.stage, l.view, l.part].filter(Boolean).join(' › ');
    };
    function cardHtml(it) {
      const r = it.r,
        on = sel.has(r.id);
      return `<div class="card${on ? ' sel' : ''}" data-id="${esc(r.id)}">
          <div class="thumb"${it.url ? ` style="background-image:url('${it.url}')"` : ''}>${it.url ? '' : 'sans capture'}<label class="pick" title="Sélectionner (Maj + clic : une plage, Ctrl + clic : ajouter)"><input type="checkbox"${on ? ' checked' : ''}></label></div>
          <div class="cbody"><div class="tags"><span class="tag k-${esc(r.kind)}">${esc(F.KINDS[r.kind] || r.kind)}</span>
          <span class="tag s-${esc(r.severity)}">${esc(F.SEVERITY[r.severity] || r.severity)}</span>
          <span class="st st-${esc(r.status)}">${esc(F.STATUS[r.status] || r.status)}</span>
          <span class="stars">${stars(r.priority)}</span>${r.counts && r.counts.errors ? `<span class="tag err" title="erreurs de la console">${r.counts.errors} err.</span>` : ''}${r.edited ? '<span class="tag ed" title="modifié dans la visionneuse">modifié</span>' : ''}</div>
          <div class="ctitle">${esc(r.title || '(sans titre)')}</div>
          <div class="muted">${esc(whereText(r))}</div>
          <div class="cfoot"><span>${esc(r.user)}</span><span>${esc(fmt(r))} · v${esc((r.app && r.app.version) || '?')}</span></div></div></div>`;
    }
    function render() {
      const n = s =>
        items.filter(it => (s === 'actifs' ? ACTIVE[it.r.status] : s === 'tous' || it.r.status === s)).length;
      $('chips').innerHTML = [['actifs', 'Actifs'], ...Object.entries(F.STATUS), ['tous', 'Tous']]
        .map(
          ([k, t]) =>
            `<button class="chip${filt.status === k ? ' on' : ''}" data-s="${k}">${esc(t)}<b>${n(k)}</b></button>`
        )
        .join('');
      const users = [...new Set(items.map(it => it.r.user))].sort();
      $('user').innerHTML =
        '<option value="">tous les utilisateurs</option>' +
        users.map(u => `<option${u === filt.user ? ' selected' : ''}>${esc(u)}</option>`).join('');
      for (const id of [...sel]) if (!items.some(it => it.r.id === id)) sel.delete(id);
      const L = shown();
      $('count').textContent = items.length ? L.length + ' / ' + items.length + ' retour(s)' : '';
      const toSend = items.filter(it => it.r.status === 'envoyer').length;
      $('lot').disabled = !toSend;
      $('lot').textContent = toSend ? 'Préparer le lot (' + toSend + ')' : 'Préparer le lot';
      $('bulk').hidden = !items.length;
      $('nsel').textContent = sel.size ? sel.size + ' sélectionné(s)' : 'aucun sélectionné';
      $('bulk')
        .querySelectorAll('.need')
        .forEach(b => (b.disabled = !sel.size));
      if (!items.length) {
        $('main').innerHTML = EMPTY;
        if (!$('reopen').hidden)
          $('main').innerHTML =
            `<div class="empty">Dernier dossier ouvert : <b>${esc($('reopen').textContent.replace(/^Rouvrir /, ''))}</b><br><br><button class="primary big" data-a="reopen">${esc($('reopen').textContent)}</button></div>`;
        return;
      }
      $('main').innerHTML = L.length
        ? `<div class="grid">${L.map(cardHtml).join('')}</div>`
        : '<div class="empty">Aucun retour avec ces filtres.</div>';
    }
    function pick(id, e) {
      const order = shown().map(it => it.r.id);
      if (e.shiftKey && anchor) for (const x of F.rangeIds(order, anchor, id)) sel.add(x);
      else if (sel.has(id)) sel.delete(id);
      else sel.add(id);
      if (!e.shiftKey) anchor = id;
      render();
    }
    async function bulk(ch) {
      const L = picked();
      for (const it of L) await save(it, ch);
      toast(L.length + ' retour(s) modifié(s)');
      render();
    }

    // ---------------------------------------------------------------- détail : tous les champs, capture
    function pre(title, txt, open) {
      return txt
        ? `<details${open ? ' open' : ''}><summary>${esc(title)}</summary><pre>${esc(txt)}</pre></details>`
        : '';
    }
    function detail(it) {
      cur = it;
      const r = it.r,
        A = r.app || {},
        E = r.env || {};
      const cons = (r.console || [])
        .map(
          e =>
            `${(e.t || '').slice(11, 19)} ${e.level}${e.n ? ' ×' + e.n : ''} ${e.msg}${e.stack ? '\n  ' + e.stack : ''}`
        )
        .join('\n');
      const tr = (r.trail || [])
        .map(
          x =>
            `${(x.t || '').slice(11, 19)} ${x.screen || ''} ${Object.entries(x.loc || {})
              .map(([k, v]) => k + '=' + v)
              .join(' ')}`
        )
        .join('\n');
      const ck = (r.clicks || [])
        .map(x => `${(x.t || '').slice(11, 19)} ${x.el || ''}${x.text ? ' « ' + x.text + ' »' : ''}`)
        .join('\n');
      const hasOrig = !!(it.orig || r.captureOrig);
      const box = document.createElement('div');
      box.className = 'detail';
      box.innerHTML = `<div class="dcard"><div class="dimg"><div class="dimgw">${it.url ? `<img src="${it.url}" alt="capture" title="Ouvrir en grand">` : '<div class="empty">sans capture</div>'}
      ${it.url ? `<div class="row dimgb"><button data-a="annot" title="Masquer une zone (masque noir), encadrer, dessiner ; la capture d’origine est gardée à côté">✎ Masquer / annoter…</button>${hasOrig ? '<button data-a="orig" title="Remettre la capture telle qu’elle a été prise">Revenir à l’originale</button>' : ''}</div>` : ''}</div></div>
      <div class="dside"><div class="row"><span class="muted">${esc(fmt(r))}</span><span class="spacer"></span><button data-a="del" class="danger" title="Supprimer ce retour">Supprimer…</button><button data-a="prev" title="Précédent (←)">‹</button><button data-a="next" title="Suivant (→)">›</button><button data-a="close" title="Fermer (Échap)">✕</button></div>
      <input class="dtitle" data-f="title" value="${esc(r.title || '')}" placeholder="titre">
      <div class="row"><label>Type <select data-f="kind">${opts(F.KINDS, r.kind)}</select></label><label>Gravité <select data-f="severity">${opts(F.SEVERITY, r.severity)}</select></label>
      <label>État <select data-a="status" data-f="status">${opts(F.STATUS, r.status)}</select></label>
      <span>Priorité ${[1, 2, 3].map(i => `<button class="star" data-p="${i}" title="priorité ${i}">${(r.priority || 0) >= i ? '★' : '☆'}</button>`).join('')}</span></div>
      <label><b>Description</b><textarea data-f="text" rows="5">${esc(r.text || '')}</textarea></label>
      <label><b>Attendu</b><textarea data-f="expected" rows="2" placeholder="ce qui était attendu">${esc(r.expected || '')}</textarea></label>
      <label><b>Note de tri</b> (reprise dans le lot)<textarea data-a="note" data-f="note" placeholder="Précision, regroupement avec un autre retour, décision…">${esc(r.note || '')}</textarea></label>
      <label class="row">Utilisateur <input data-f="user" value="${esc(r.user || '')}"></label>
      <div class="muted">${esc(whereText(r))}${r.where && r.where.subject ? ' · sujet ' + esc(r.where.subject) : ''} · version ${esc(A.version || '?')}${A.build && A.build.sha ? ' (' + esc(A.build.sha) + ')' : ''}${r.edited ? ' · modifié le ' + esc(String(r.edited).slice(0, 16).replace('T', ' ')) : ''}</div>
      ${pre('Console (' + (r.console || []).length + ')', cons, r.counts && r.counts.errors)}
      ${pre('Derniers déplacements', tr)}${pre('Derniers clics', ck)}
      ${pre('Poste et affichage', JSON.stringify({ app: A, env: E, where: r.where, warned: r.warned }, null, 2))}
      <div class="muted">${esc(it.folder)}${it.zip ? ' · archive ' + esc(it.zip) : ''}</div></div></div>`;
      document.body.appendChild(box);
      const off = () => {
        box.remove();
        document.removeEventListener('keydown', key);
      };
      const close = () => {
        off();
        cur = null;
        render();
      };
      const step = d => {
        const L = shown(),
          i = L.indexOf(it),
          nx = L[i + d];
        if (nx) {
          off();
          detail(nx);
        }
      };
      const key = e => {
        const ed = /^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName);
        if (e.key === 'Escape') {
          if (ed) e.target.dispatchEvent(new Event('change'));
          return close();
        }
        if (ed) return;
        if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === 'ArrowRight') step(1);
      };
      document.addEventListener('keydown', key);
      box.addEventListener('click', async e => {
        const a = e.target.closest('[data-a]'),
          p = e.target.closest('[data-p]');
        if (e.target === box || (a && a.dataset.a === 'close')) return close();
        if (a && a.dataset.a === 'prev') return step(-1);
        if (a && a.dataset.a === 'next') return step(1);
        if (a && a.dataset.a === 'del') {
          off();
          await askRemove([it]);
          cur = null;
          return render();
        }
        if (a && a.dataset.a === 'annot') {
          off();
          return annotate(it, () => detail(it));
        }
        if (a && a.dataset.a === 'orig') {
          if (!(await ask('Remettre la capture d’origine (les masques ajoutés ici sont retirés) ?', 'Remettre')))
            return;
          off();
          await revert(it);
          return detail(it);
        }
        if (p) {
          const v = +p.dataset.p === r.priority ? 0 : +p.dataset.p;
          await save(it, { priority: v });
          box.querySelectorAll('[data-p]').forEach(b => (b.textContent = v >= +b.dataset.p ? '★' : '☆'));
        }
        if (e.target.tagName === 'IMG') window.open(it.url, '_blank');
      });
      box.querySelectorAll('[data-f]').forEach(
        el =>
          (el.onchange = async () => {
            await save(it, { [el.dataset.f]: el.value });
            if (el.dataset.f === 'text') box.querySelector('[data-f=title]').value = r.title || '';
          })
      );
    }
    /** capture : masques noirs, cadres, traits posés sur l'image gardée ; l'originale reste à côté (capture_orig.png dans
     *  le dossier du retour, navigateur pour une archive) et le lot n'emporte que la capture masquée */
    function annotate(it, then) {
      const img = new Image();
      img.onload = () => {
        const W = img.naturalWidth,
          H = img.naturalHeight,
          ops = [];
        let tool = 'mask',
          drag = null;
        const box = document.createElement('div');
        box.className = 'detail ann';
        box.innerHTML = `<div class="annc"><div class="row"><b>Masquer / annoter la capture</b><span class="spacer"></span>
          <button data-t="mask" class="on" title="Rectangle noir : cache ce qui ne doit pas sortir">■ masque noir</button><button data-t="rect" title="Cadre rouge">▢ cadre</button><button data-t="pen" title="Trait rouge à main levée">✎ crayon</button>
          <button data-a="undo" title="Annuler le dernier ajout">↶ annuler</button><span class="spacer"></span><button data-a="cancel">Fermer sans enregistrer</button><button data-a="ok" class="primary">Enregistrer</button></div>
          <div class="annw"><canvas class="annv" width="${W}" height="${H}"></canvas></div></div>`;
        document.body.appendChild(box);
        const cv = box.querySelector('canvas'),
          g = cv.getContext('2d');
        const draw = () => {
          g.drawImage(img, 0, 0);
          const all = drag ? ops.concat([drag]) : ops;
          for (const o of all) {
            if (o.t === 'mask') {
              g.fillStyle = '#000';
              g.fillRect(Math.min(o.x0, o.x1), Math.min(o.y0, o.y1), Math.abs(o.x1 - o.x0), Math.abs(o.y1 - o.y0));
            } else if (o.t === 'rect') {
              g.strokeStyle = '#e01b24';
              g.lineWidth = Math.max(3, W / 400);
              g.strokeRect(Math.min(o.x0, o.x1), Math.min(o.y0, o.y1), Math.abs(o.x1 - o.x0), Math.abs(o.y1 - o.y0));
            } else if (o.t === 'pen' && o.pts.length > 1) {
              g.strokeStyle = '#e01b24';
              g.lineWidth = Math.max(3, W / 400);
              g.lineJoin = g.lineCap = 'round';
              g.beginPath();
              o.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
              g.stroke();
            }
          }
        };
        draw();
        const at = e => {
          const b = cv.getBoundingClientRect();
          return [((e.clientX - b.left) * W) / b.width, ((e.clientY - b.top) * H) / b.height];
        };
        cv.onpointerdown = e => {
          const [x, y] = at(e);
          cv.setPointerCapture(e.pointerId);
          drag = tool === 'pen' ? { t: 'pen', pts: [[x, y]] } : { t: tool, x0: x, y0: y, x1: x, y1: y };
        };
        cv.onpointermove = e => {
          if (!drag) return;
          const [x, y] = at(e);
          if (drag.t === 'pen') drag.pts.push([x, y]);
          else {
            drag.x1 = x;
            drag.y1 = y;
          }
          draw();
        };
        cv.onpointerup = () => {
          if (drag && (drag.t === 'pen' ? drag.pts.length > 1 : Math.abs(drag.x1 - drag.x0) > 2)) ops.push(drag);
          drag = null;
          draw();
        };
        const done = () => {
          box.remove();
          document.removeEventListener('keydown', key, true);
          if (then) then();
        };
        const key = e => {
          if (e.key === 'Escape') {
            e.stopImmediatePropagation();
            done();
          }
        };
        document.addEventListener('keydown', key, true);
        box.addEventListener('click', async e => {
          const t = e.target.closest('[data-t]'),
            a = e.target.closest('[data-a]');
          if (t) {
            tool = t.dataset.t;
            box.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b === t));
          } else if (a && a.dataset.a === 'undo') {
            ops.pop();
            draw();
          } else if (a && a.dataset.a === 'cancel') done();
          else if (a && a.dataset.a === 'ok') {
            if (!ops.length) return done();
            const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
            await setCapture(it, blob);
            toast('Capture enregistrée (l’originale est gardée à côté)');
            done();
          }
        });
      };
      img.src = it.url;
    }
    async function setCapture(it, blob, back) {
      const r = it.r;
      if (it.dh) {
        try {
          if (!back && !r.captureOrig) {
            await writeFile(it.dh, 'capture_orig.png', it.capture);
            r.captureOrig = 'capture_orig.png';
          }
          await writeFile(it.dh, r.capture || 'capture.png', blob);
        } catch (e) {
          toast('Impossible d’écrire la capture dans ' + it.folder);
          return;
        }
      } else if (back) {
        await kv('del', 'cap:' + r.id);
        it.orig = null;
      } else {
        if (!it.orig) it.orig = it.capture;
        await kv('set', 'cap:' + r.id, blob);
      }
      it.capture = blob;
      if (it.url) URL.revokeObjectURL(it.url);
      it.url = URL.createObjectURL(blob);
      r.edited = new Date().toISOString();
      await persist(it);
    }
    async function revert(it) {
      let o = it.orig || null;
      if (!o && it.dh && it.r.captureOrig)
        try {
          o = await (await it.dh.getFileHandle(it.r.captureOrig)).getFile();
        } catch (e) {
          o = null;
        }
      if (!o) return toast('Capture d’origine introuvable');
      await setCapture(it, o, true);
    }

    // ---------------------------------------------------------------- lot
    async function makeLot() {
      const L = items.filter(it => it.r.status === 'envoyer');
      if (!L.length) return;
      const date = new Date().toISOString().slice(0, 10),
        name = 'lot_retours_' + date + '_' + Date.now().toString(36).slice(-4);
      const recs = L.map(it => Object.assign({}, it.r, { folder: it.folder })),
        files = [
          { name: 'LOT.md', data: F.lotText(recs, { date }) },
          { name: 'lot.json', data: JSON.stringify(recs, null, 2) },
        ];
      for (const it of L) {
        files.push({ name: it.folder + '/retour.json', data: JSON.stringify(it.r, null, 2) });
        if (it.capture && it.r.capture)
          files.push({ name: it.folder + '/' + it.r.capture, data: new Uint8Array(await it.capture.arrayBuffer()) });
      }
      const blob = await SV.Zip.write(files);
      if (root)
        try {
          const lots = await root.getDirectoryHandle('lots', { create: true });
          await writeFile(lots, name + '.zip', blob);
        } catch (e) {
          console.warn('lot non rangé dans logs/lots', e);
        }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name + '.zip';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => a.remove(), 2000);
      for (const it of L) await save(it, { status: 'envoye', lot: name });
      toast(L.length + ' retour(s) dans ' + name + '.zip' + (root ? ' (aussi rangé dans logs/lots)' : ''), 4000);
      render();
    }

    // ---------------------------------------------------------------- liaisons
    $('open').onclick = openDir;
    $('zips').onclick = () => $('zipIn').click();
    $('zipIn').onchange = e => fromZips([...e.target.files]);
    $('dirIn').onchange = e => fromFiles([...e.target.files]);
    $('lot').onclick = makeLot;
    $('kind').innerHTML += opts(F.KINDS);
    $('sev').innerHTML += opts(F.SEVERITY);
    $('bStatus').innerHTML += opts(F.STATUS);
    $('chips').onclick = e => {
      const b = e.target.closest('[data-s]');
      if (b) {
        filt.status = b.dataset.s;
        render();
      }
    };
    $('q').oninput = e => {
      filt.q = e.target.value;
      render();
    };
    ['kind', 'sev', 'user', 'sort'].forEach(
      k =>
        ($(k).onchange = e => {
          filt[k] = e.target.value;
          render();
        })
    );
    $('all').onclick = () => {
      shown().forEach(it => sel.add(it.r.id));
      render();
    };
    $('none').onclick = () => {
      sel.clear();
      render();
    };
    $('bStatus').onchange = e => {
      const v = e.target.value;
      e.target.value = '';
      if (v) bulk({ status: v });
    };
    $('bPrio').onchange = e => {
      const v = e.target.value;
      e.target.value = '';
      if (v !== '') bulk({ priority: +v });
    };
    $('bDrop').onclick = () => bulk({ status: 'ecarte' });
    $('bDel').onclick = () => askRemove(picked());
    $('main').onclick = e => {
      if (e.target.closest('[data-a=reopen]')) return $('reopen').click();
      const c = e.target.closest('.card');
      if (!c) return;
      const id = c.dataset.id;
      if (e.target.closest('.pick') || e.shiftKey || e.ctrlKey || e.metaKey) {
        if (e.target.tagName !== 'INPUT') e.preventDefault();
        return pick(id, e);
      }
      detail(items.find(it => it.r.id === id));
    };
    document.addEventListener('keydown', e => {
      if (cur || document.querySelector('.ask,.ann') || /^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'a' && items.length) {
        e.preventDefault();
        $('all').click();
      } else if (e.key === 'Escape' && sel.size) $('none').click();
      else if (e.key === 'Delete' && sel.size) askRemove(picked());
    });
    window.EpiRetours = {
      items,
      sel,
      add,
      fromZips,
      fromFiles,
      openRoot,
      render,
      makeLot,
      save,
      setState: save,
      remove,
      setCapture,
      restore,
      current: () => cur,
    };
    render();
    window.EpiRetours.ready = restore().catch(e => console.warn('reprise de la dernière base', e));
  }

  /** page complète de la visionneuse (zip.js et feedback.js recopiés par leurs fabriques) */
  function viewerHtml() {
    const fac = SV._factories || {};
    if (!fac.zip || !fac.feedback) throw new Error('fabriques zip / feedback absentes');
    const js = `window.SV={};(${fac.zip})(SV);(${fac.feedback})(SV);(${viewerMain})(SV);`.replace(
      /<\/script/gi,
      '<\\/script'
    );
    return `<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Retours EpiScope</title><style>${CSS}</style></head><body>${BODY}<script>${js}</script></body></html>\n`;
  }
  const LISEZMOI = `Retours EpiScope
================

Chaque bouton « Faire un retour » de l'application range ici un répertoire retours/<date>_<utilisateur>_<id>/ :
  retour.json  description, ce qui était attendu, écran ouvert, derniers déplacements et clics, erreurs de la console,
               version de l'application ; jamais le nom du patient (seul son code neutre)
  capture.png  capture d'écran annotée (si l'utilisateur en a fait une)

Pour trier : ouvrir lire_les_retours.html dans Chrome ou Edge, « Ouvrir le dossier des retours… », choisir ce dossier logs.
Marquer « À envoyer » ce qui doit être corrigé, puis « Préparer le lot » : l'archive lot_retours_<date>.zip (aussi rangée
dans lots/) est celle à transmettre pour la correction. Les archives .zip de retours venues d'autres postes s'ajoutent
par « Ajouter des archives .zip… ». La page rouvre seule le dernier dossier (ou propose « Rouvrir ») et les dernières
archives. Cocher plusieurs vignettes (Maj + clic : une plage) pour leur donner un état d'un coup. Tous les champs d'un
retour se corrigent dans son détail ; « Masquer / annoter… » ajoute des masques noirs sur la capture (l'originale est
gardée à côté, capture_orig.png, et ne part jamais dans un lot). « Supprimer » range le retour dans corbeille/.

Avant d'envoyer un lot : regarder les captures (une capture d'un vrai dossier montre ses données cliniques).
`;
  SV.Feedback = SV.Feedback || {};
  Object.assign(SV.Feedback, { viewerHtml, viewerMain, LISEZMOI });
})(window.SV);
