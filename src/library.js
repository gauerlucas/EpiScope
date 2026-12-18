/* EpiScope — library.js : bibliothèque des dossiers patients (stockage), dans le navigateur.
 *
 * Deux modes, même interface :
 *   - « dossier » : un répertoire choisi par l'utilisateur (disque local, partage réseau du service, dossier synchronisé)
 *     via l'API File System Access (Chrome, Edge). Un sous-répertoire par patient :
 *         <bibliothèque>/<pseudonyme>/dossier.json · journal dans dossier.json · imaging/*.nii.gz · derivatives/… · .lock
 *   - « navigateur » : IndexedDB du poste (repli : Firefox, ou avant d'avoir choisi un répertoire).
 * Un dossier s'exporte en un seul fichier <pseudonyme>.episcope (archive ZIP : dossier.json + fichiers ; « léger » =
 * sans les images d'origine) qu'un collègue ouvre dans sa copie d'EpiScope (Importer), par mail ou clé USB.
 * Écriture : dossier.json est réécrit en entier (écriture atomique de l'API) après vérification de la révision sur
 * disque ; si un autre poste a enregistré entre-temps, notre version est mise de côté (dossier.conflict-*.json)
 * au lieu d'écraser la sienne. Un verrou (.lock) signale qu'un dossier est ouvert ailleurs.
 * v1.0.1 — rien ne se perd : avant chaque réécriture, l'état précédent peut être rangé dans history/ (history.js :
 * motifs, espacement, rétention) ; un fichier retiré du dossier va dans trash/<chemin> (restaurable avec l'objet
 * depuis la corbeille du dossier, store.js) ; un patient supprimé est marqué « deleted » et caché, purgé seulement
 * depuis la corbeille de la bibliothèque. Un dossier écrit par une version plus récente s'ouvre en lecture seule.   */
(function (SV) {
  'use strict';
  const S = SV.Store,
    enc = new TextEncoder(),
    dec = new TextDecoder();
  const DB_NAME = 'episcope',
    DB_VER = 2; // v2 : magasin « history »
  const SESSION = Math.random().toString(36).slice(2, 10);
  const H = SV.History,
    TRASH = 'trash';
  const replacer = (k, v) =>
    k === '_base' || k === '_snap' || k === '_readonly' || k === '_migrated' || k === '_sig' || k === '_view'
      ? undefined
      : v;
  /** ligne v4 : l'état d'affichage d'un sujet (dernière vue, réglages des vues, des coupes, de la visionneuse, réglages
   *  d'une méthode en cours d'essai) est rangé à part du dossier, sans révision ni historique. Par poste et par
   *  utilisateur quand le stockage à plusieurs sera en place ; d'ici là, un fichier par sujet. */
  const VIEW_PATH = '.episcope/affichage.json';
  // ligne v4, lot 6c — un sujet « rangé en fichiers » (répertoire seulement) : dossier.json devient une fiche d'index
  // { format, layout: 'files', id, revision, updated, deleted, minReader, summary, manifest: { chemin: empreinte } } et le dossier
  // lui-même est découpé par layout.js dans le répertoire du sujet. La fiche est écrite en dernier : tant qu'elle ne l'est pas,
  // l'état d'avant reste lisible. Une version d'avant la 4.0 voit minReader et ouvre en lecture seule.
  // Écriture en deux temps : les fichiers changés et la nouvelle fiche sont d'abord écrits ensemble dans .episcope/pending.json,
  // puis posés à leur place, puis pending.json est retiré. Un enregistrement interrompu se termine à la lecture suivante.
  const PENDING_PATH = '.episcope/pending.json';
  const LEGACY_PATH = '.episcope/legacy/dossier.json',
    isSplit = o => !!(o && o.layout === 'files' && o.manifest);
  const layoutPath = p => p.startsWith('sourcedata/') || p.startsWith('derivatives/episcope-');
  /** propriété de travail d'un dossier en mémoire, non énumérable : ni enregistrée, ni clonée, ni exportée */
  const hid = (d, k, v) =>
    Object.defineProperty(d, k, { value: v, writable: true, configurable: true, enumerable: false });
  /** empreinte du dossier tel qu'il s'enregistre, hors horodatage de l'enregistrement : dit si un enregistrement est dû */
  const MIN_READER = '4.0.0'; // version la plus ancienne qui peut modifier un sujet écrit par celle-ci
  const sigOf = d => {
    const o = S.recordOf(d);
    delete o.updated;
    delete o.revision;
    delete o.writer;
    return JSON.stringify(o, replacer);
  };
  const appVersion = () => (window.EPISCOPE_BRAND && window.EPISCOPE_BRAND.version) || '0.0.0';
  const appBuild = () => (window.EPISCOPE_BRAND && window.EPISCOPE_BRAND.build) || '';
  const sanitize = s =>
    String(s || 'patient')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w\-. ]+/g, '_')
      .trim()
      .slice(0, 60) || 'patient';

  // ---------------------------------------------------------------- IndexedDB minimal
  let _db = null;
  function idb() {
    if (_db) return _db;
    const p = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const s of ['dossiers', 'files', 'meta', 'history'])
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      };
      // connexion fermée par le navigateur (autre onglet, stockage réinitialisé) : rouverte à la transaction suivante
      r.onsuccess = () => {
        const db = r.result;
        db.onclose = () => {
          if (_db === p) _db = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch (e) {
            /* déjà fermée */
          }
          if (_db === p) _db = null;
        };
        res(db);
      };
      r.onerror = () => {
        if (_db === p) _db = null;
        rej(r.error);
      };
    });
    return (_db = p);
  }
  async function tx(store, mode, fn, again) {
    const db = await idb();
    let t;
    try {
      t = db.transaction(store, mode);
    } catch (e) {
      if (!again && e && e.name === 'InvalidStateError') {
        _db = null;
        return tx(store, mode, fn, true);
      }
      throw e;
    }
    return new Promise((res, rej) => {
      const s = t.objectStore(store);
      let out;
      const r = fn(s);
      if (r && 'onsuccess' in r)
        r.onsuccess = () => {
          out = r.result;
        };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const idbGet = (store, key) => tx(store, 'readonly', s => s.get(key));
  const idbPut = (store, key, v) => tx(store, 'readwrite', s => s.put(v, key));
  const idbDel = (store, key) => tx(store, 'readwrite', s => s.delete(key));
  const idbKeys = store => tx(store, 'readonly', s => s.getAllKeys());

  // ---------------------------------------------------------------- répertoires (File System Access)
  async function dirAt(root, path, create) {
    let d = root;
    for (const p of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p, { create: !!create });
    return d;
  }
  async function fileHandle(root, path, create) {
    const parts = path.split('/').filter(Boolean),
      name = parts.pop();
    const d = await dirAt(root, parts.join('/'), create);
    return d.getFileHandle(name, { create: !!create });
  }
  async function writeFileAt(root, path, data) {
    const fh = await fileHandle(root, path, true),
      w = await fh.createWritable();
    await w.write(data);
    await w.close();
  }
  async function readFileAt(root, path) {
    try {
      return await (await fileHandle(root, path, false)).getFile();
    } catch (e) {
      return null;
    }
  }
  async function removeAt(root, path) {
    const parts = path.split('/').filter(Boolean),
      name = parts.pop();
    const dir = await dirAt(root, parts.join('/'));
    await dir.removeEntry(name);
  }
  /** déplace un fichier (API move si disponible, sinon copie puis suppression) */
  async function moveAt(root, from, to) {
    const src = await fileHandle(root, from, false),
      parts = to.split('/').filter(Boolean),
      name = parts.pop(),
      dst = await dirAt(root, parts.join('/'), true);
    if (typeof src.move === 'function') {
      try {
        await src.move(dst, name);
        return;
      } catch (e) {
        /* repli : copie */
      }
    }
    await writeFileAt(root, to, await src.getFile());
    await removeAt(root, from);
  }
  /** lot 6i — déplace un fichier d'un répertoire à un autre (racine de la bibliothèque → corbeille du sujet) : copie puis suppression */
  async function moveAcross(src, from, dst, to) {
    const fh = await fileHandle(src, from, false);
    if (typeof fh.move === 'function') {
      // même racine choisie : déplacement sans recopie (vidéos, images de plusieurs centaines de Mo)
      const parts = to.split('/').filter(Boolean),
        name = parts.pop();
      try {
        await fh.move(await dirAt(dst, parts.join('/'), true), name);
        return;
      } catch (e) {
        /* repli : copie */
      }
    }
    await writeFileAt(dst, to, await fh.getFile());
    await removeAt(src, from);
  }
  /** fichiers d'un répertoire et de ses sous-répertoires (itération paresseuse : pour savoir s'il est vide) */
  async function* listEntries(dir) {
    for await (const [, h] of dir.entries()) {
      if (h.kind === 'directory') yield* listEntries(h);
      else yield h;
    }
  }
  async function listTree(dir, prefix, out) {
    out = out || [];
    for await (const [name, h] of dir.entries()) {
      const p = prefix ? prefix + '/' + name : name;
      if (h.kind === 'directory') await listTree(h, p, out);
      else out.push(p);
    }
    return out;
  }

  /** v1.1.0 : nom du répertoire d'un nouveau patient = « sub-<code> » (BIDS), jamais le pseudonyme saisi (qui peut être un nom) ;
   *  les répertoires existants gardent leur nom (renommage avec la disposition BIDS) */
  /** lignes de .bidsignore : ce qui est propre à EpiScope dans la bibliothèque (le reste est un jeu BIDS : sub-X/ données brutes,
   *  derivatives/episcope-…/sub-X/ dérivés, sourcedata/sub-X/ sources) ; anciennes places des fichiers d'un sujet, en attendant
   *  « Ranger au format BIDS » */
  const BIDSIGNORE = [
    'episcope_library.json',
    '.episcope/',
    '*/.episcope/',
    '*/dossier.json',
    '*/dossier.conflict-*',
    '*/.lock',
    '*/history/',
    '*/trash/',
    'exports/',
    'models/',
    'logs/',
    '*/ieeg/',
    '*/imaging/',
    '*/gallery/',
    '*/attachments/',
    '*/staff/',
    '*/derivatives/',
    '*/sourcedata/',
  ];
  const dirName = d =>
    d.subject && d.subject.label ? 'sub-' + d.subject.label : 'patient-' + String(d.id).replace(/[^\w-]/g, '');
  const Library = {
    mode: 'browser',
    root: null,
    rootName: '',
    dirs: new Map(),
    pendingHandle: null,
    onchange: null,
    get user() {
      try {
        return localStorage.getItem('sv_user') || '';
      } catch (e) {
        return '';
      }
    },
    set user(v) {
      try {
        localStorage.setItem('sv_user', v || '');
      } catch (e) {
        /* stockage du navigateur indisponible (navigation privée, quota) : réglage non gardé, sans conséquence */
      }
      S.user = v || '';
    },
    supportsFolder() {
      return typeof window.showDirectoryPicker === 'function';
    },

    /** au démarrage : répertoire mémorisé (il faudra peut-être redemander l'autorisation par un clic) */
    async init() {
      S.user = this.user;
      try {
        const h = await idbGet('meta', 'root');
        if (h && h.kind === 'directory') {
          const p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'prompt';
          if (p === 'granted') {
            this.mode = 'folder';
            this.root = h;
            this.rootName = h.name;
          } else this.pendingHandle = h;
        }
      } catch (e) {
        console.warn('bibliothèque : ', e);
      }
      return this.mode;
    },
    /** redemande l'autorisation sur le répertoire mémorisé (appel depuis un clic) */
    async reopen() {
      const h = this.pendingHandle;
      if (!h) return false;
      const p = await h.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') return false;
      this.mode = 'folder';
      this.root = h;
      this.rootName = h.name;
      this.pendingHandle = null;
      this.dirs.clear();
      return true;
    },
    async chooseFolder() {
      if (!this.supportsFolder())
        throw new Error('ce navigateur ne permet pas de choisir un répertoire (utilisez Chrome ou Edge)');
      const h = await window.showDirectoryPicker({ id: 'episcope-library', mode: 'readwrite' });
      this.mode = 'folder';
      this.root = h;
      this.rootName = h.name;
      this.pendingHandle = null;
      this.dirs.clear();
      try {
        await idbPut('meta', 'root', h);
      } catch (e) {
        SV.U.warn('library.chooseFolder', e);
      }
      return h.name;
    },
    async useBrowser() {
      this.mode = 'browser';
      this.root = null;
      this.rootName = '';
      this.dirs.clear();
      try {
        await idbDel('meta', 'root');
      } catch (e) {
        SV.U.warn('library.useBrowser', e);
      }
    },
    describe() {
      return this.mode === 'folder'
        ? 'Répertoire « ' + this.rootName + ' »'
        : 'Ce navigateur (stockage local du poste)';
    },

    // ------------------------------------------------------------ réglages de la bibliothèque (v1.1.0)
    /** episcope_library.json à la racine (répertoire) ou meta/library (navigateur) : préfixe de site des codes de sujet,
     *  nombre de chiffres, nom du centre, compteur. null si la bibliothèque n'a pas encore été initialisée. */
    async settings() {
      try {
        if (this.mode === 'folder') {
          const f = await readFileAt(this.root, 'episcope_library.json');
          return f ? JSON.parse(await f.text()) : null;
        }
        return (await idbGet('meta', 'library')) || null;
      } catch (e) {
        console.warn('réglages de la bibliothèque', e);
        return null;
      }
    },
    async saveSettings(st) {
      st = Object.assign(
        { format: 'episcope-library', v: 1, site: 'HFAR', digits: 4, center: '', next: 1, created: S.now() },
        st,
        { site: S.cleanSite(st.site) || 'HFAR', updated: S.now() }
      );
      if (this.mode === 'folder') {
        await writeFileAt(this.root, 'episcope_library.json', new Blob([JSON.stringify(st, null, 1)]));
        // racine d'un jeu BIDS : description et liste des zones propres à EpiScope (écrites une fois, jamais écrasées)
        if (!(await readFileAt(this.root, 'dataset_description.json')))
          await writeFileAt(
            this.root,
            'dataset_description.json',
            new Blob([
              JSON.stringify(
                {
                  Name: st.center ? 'EpiScope — ' + st.center : 'Bibliothèque EpiScope',
                  BIDSVersion: SV.BIDS ? SV.BIDS.VERSION : '1.10.0',
                  DatasetType: 'raw',
                  GeneratedBy: [{ Name: 'EpiScope' }],
                },
                null,
                1
              ),
            ])
          );
        if (!(await readFileAt(this.root, '.bidsignore')))
          await writeFileAt(this.root, '.bidsignore', new Blob([BIDSIGNORE.join('\n') + '\n']));
      } else await idbPut('meta', 'library', st);
      return st;
    },
    /** fichier à la racine de la bibliothèque (répertoire seulement : rapports d'export…) ; navigateur : rien */
    async writeRootFile(path, data) {
      if (this.mode !== 'folder') return false;
      await writeFileAt(this.root, path, data instanceof Blob ? data : new Blob([data]));
      return true;
    },
    // ------------------------------------------------------------ modèles ajoutés par l'utilisateur (v2.1.0 : poids SpikeNet2)
    /** models/<nom>.epsn2 à la racine (répertoire) ou meta/model:<nom> (navigateur) : poids que l'utilisateur détient et
     *  qu'EpiScope ne livre pas ; jamais dans un dossier patient, un export ni le fichier EpiScope.html */
    modelPath(name) {
      return 'models/' + String(name).replace(/[^a-z0-9_-]/gi, '') + '.epsn2';
    },
    async getModel(name) {
      try {
        if (this.mode === 'folder') {
          const f = await readFileAt(this.root, this.modelPath(name));
          return f ? await f.arrayBuffer() : null;
        }
        const b = await idbGet('meta', 'model:' + name);
        return b ? (b instanceof Blob ? await b.arrayBuffer() : b) : null;
      } catch (e) {
        console.warn('modèle', name, e);
        return null;
      }
    },
    /** début du fichier (en-tête) sans lire les poids */
    async modelHead(name) {
      try {
        if (this.mode === 'folder') {
          const f = await readFileAt(this.root, this.modelPath(name));
          return f ? { head: await f.slice(0, 1 << 20).arrayBuffer(), size: f.size, at: f.lastModified } : null;
        }
        const b = await idbGet('meta', 'model:' + name);
        return b ? { head: await b.slice(0, 1 << 20).arrayBuffer(), size: b.size, at: null } : null;
      } catch (e) {
        return null;
      }
    },
    /** range un modèle ; l'ancien, s'il existe, passe dans models/trash/ (rien ne se perd) */
    async putModel(name, buf) {
      await this.removeModel(name);
      if (this.mode === 'folder') {
        await writeFileAt(this.root, this.modelPath(name), new Blob([buf]));
        const bi = await readFileAt(this.root, '.bidsignore');
        if (bi) {
          const t = await bi.text();
          if (!/^models\/$/m.test(t))
            await writeFileAt(this.root, '.bidsignore', new Blob([t.replace(/\n?$/, '\n') + 'models/\n']));
        }
      } else await idbPut('meta', 'model:' + name, new Blob([buf]));
    },
    async removeModel(name) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      if (this.mode === 'folder') {
        const p = this.modelPath(name);
        if (await readFileAt(this.root, p))
          await moveAt(this.root, p, 'models/trash/' + p.slice(7).replace('.epsn2', '_' + stamp + '.epsn2'));
        return;
      }
      const b = await idbGet('meta', 'model:' + name);
      if (b) {
        await idbPut('meta', 'trash:model:' + name + ':' + stamp, b);
        await idbDel('meta', 'model:' + name);
      }
    },
    /** codes déjà attribués dans la bibliothèque (corbeille comprise) */
    async subjectsInUse() {
      const all = (await this.list()).concat(await this.list({ deleted: true }));
      return all.filter(x => x.subject).map(x => ({ id: x.id, label: x.subject, n: x.subjectN, site: x.site }));
    },
    /** prochain code de sujet : max(compteur, plus grand numéro déjà attribué pour ce préfixe + 1), compteur avancé aussitôt
     *  (répertoire partagé : relu juste avant, le contrôle des doublons à la liste rattrape un attribution simultanée) */
    async nextSubject() {
      let st = await this.settings();
      if (!st) st = await this.saveSettings({});
      const used = await this.subjectsInUse(),
        mx = Math.max(0, ...used.filter(u => u.site === st.site).map(u => u.n || 0));
      const n = Math.max(st.next || 1, mx + 1);
      await this.saveSettings(Object.assign(st, { next: n + 1 }));
      return S.makeSubject(st.site, n, st.digits);
    },

    // ------------------------------------------------------------ dossiers
    /** dossiers de la bibliothèque ; opts.deleted : ceux de la corbeille de la bibliothèque */
    async list(opts) {
      const out = [];
      if (this.mode === 'folder') {
        this.dirs.clear();
        for await (const [name, h] of this.root.entries()) {
          if (h.kind !== 'directory' || name.startsWith('.')) continue;
          try {
            const f = await (await h.getFileHandle('dossier.json')).getFile();
            const d = JSON.parse(await f.text());
            if (d.format !== 'episcope-dossier') continue;
            this.dirs.set(d.id, name);
            if (!!d.deleted !== !!(opts && opts.deleted)) continue;
            out.push(
              Object.assign(isSplit(d) ? Object.assign({}, d.summary) : S.summary(d), {
                dir: name,
                lock: await this.lockInfo(d.id),
                deleted: d.deleted || null,
                layout: isSplit(d) ? 'files' : 'single',
                tree: isSplit(d) ? (d.tree === 'root' ? 'root' : 'subject') : null,
              })
            );
          } catch (e) {
            // un répertoire sans dossier.json (derivatives/, sourcedata/, exports/…) n'est pas un sujet : refus attendu
            if (e && e.name === 'NotFoundError') continue;
            SV.U.warn('library.list', e);
          }
        }
      } else {
        for (const k of await idbKeys('dossiers')) {
          const d = await idbGet('dossiers', k);
          if (d && d.format === 'episcope-dossier' && !!d.deleted === !!(opts && opts.deleted))
            out.push(Object.assign(S.summary(d), { deleted: d.deleted || null }));
        }
      }
      return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
    },
    async dirOf(id, create, pseudo) {
      if (this.dirs.has(id)) return this.root.getDirectoryHandle(this.dirs.get(id), { create: !!create });
      if (!this.dirs.size) await this.list();
      if (this.dirs.has(id)) return this.root.getDirectoryHandle(this.dirs.get(id), { create: !!create });
      if (!create) throw new Error('dossier introuvable dans la bibliothèque');
      let name = sanitize(pseudo),
        k = 1;
      const used = new Set(this.dirs.values());
      // un répertoire du même nom peut exister (autre patient) : suffixe
      for (;;) {
        let taken = used.has(name);
        if (!taken) {
          try {
            const h = await this.root.getDirectoryHandle(name);
            const f = await (await h.getFileHandle('dossier.json')).getFile();
            const d = JSON.parse(await f.text());
            taken = d.id !== id;
          } catch (e) {
            taken = false;
          }
        }
        if (!taken) break;
        name = sanitize(pseudo) + '_' + ++k;
      }
      this.dirs.set(id, name);
      return this.root.getDirectoryHandle(name, { create: true });
    },
    /** lit le dossier d'un répertoire : dossier.json entier, ou — sujet rangé en fichiers — la fiche d'index puis chaque fichier de
     *  son manifeste, réassemblés par SV.Layout.join. → { d, stub (fiche d'index ou null), hashes } ; lève si un fichier manque */
    async readRecord(dir) {
      try {
        const pf = await readFileAt(dir, PENDING_PATH);
        if (pf) {
          let P = null;
          try {
            P = JSON.parse(await pf.text());
          } catch (e) {
            P = null;
          }
          if (P && P.stub && P.files) await this.applyPending(dir, P);
          else await removeAt(dir, PENDING_PATH);
        }
      } catch (e) {
        console.warn('rangement en fichiers : enregistrement interrompu non repris', e);
      }
      const head = JSON.parse(await (await (await dir.getFileHandle('dossier.json')).getFile()).text());
      if (!isSplit(head)) return { d: head, stub: null, hashes: null };
      const Y = SV.Layout;
      if (!Y) throw new Error('sujet rangé en fichiers : cette version ne sait pas le lire');
      const base =
        head.tree === 'root'
          ? this.root
          : dir; /* lot 6i : fichiers de la découpe à la racine de la bibliothèque, ou dans le répertoire du sujet (rangement d'avant) */
      const files = {},
        hashes = {};
      await Promise.all(
        Object.keys(head.manifest).map(async p => {
          const f = await readFileAt(base, p);
          if (!f) throw new Error('sujet rangé en fichiers : fichier manquant — ' + p);
          files[p] = Y.parse(p, await f.text());
          hashes[p] = Y.hash(files[p]);
        })
      );
      return { d: Y.join(files), stub: head, hashes };
    },
    /** dossier.json tel qu'il est sur le disque, sans conversion (essai à blanc d'une migration) */
    async loadRaw(id) {
      if (this.mode === 'folder') return (await this.readRecord(await this.dirOf(id))).d;
      return JSON.parse(JSON.stringify(await idbGet('dossiers', id)));
    },
    async load(id) {
      let d,
        R = null;
      let last = null;
      if (this.mode === 'folder') {
        R = await this.readRecord(await this.dirOf(id));
        d = R.d;
        if (R.stub) last = JSON.stringify(d);
      } else d = await idbGet('dossiers', id);
      if (!d) throw new Error('dossier introuvable');
      d = S.normalize(d);
      if (R && R.stub) {
        hid(d, '_layout', 'files');
        hid(d, '_tree', R.stub.tree === 'root' ? 'root' : null);
        hid(d, '_files', R.hashes);
        hid(d, '_lastTxt', last);
      }
      d._base = d.revision || 0;
      d._readonly = !!(d.minReader && S.cmpVersion(d.minReader, appVersion()) > 0);
      try {
        const b = (await this.readFile(d, this.viewPath())) || (await this.readFile(d, VIEW_PATH));
        if (b) {
          const txt = await b.text();
          S.applyView(d, JSON.parse(txt));
        }
        // sans fichier d'affichage, l'état d'affichage vient du dossier lui-même (dossier d'avant) : il n'est encore écrit nulle part
        // ailleurs — `_view` reste vide pour que le premier enregistrement, qui l'ôte du dossier, l'écrive à sa place
        hid(d, '_view', b ? JSON.stringify(S.viewOf(d)) : null);
      } catch (e) {
        console.warn('état d’affichage illisible, ignoré', e);
      }
      try {
        hid(d, '_sig', sigOf(d));
      } catch (e) {
        hid(d, '_sig', null);
      }
      // lot 6f : l'état lu, tel qu'il s'enregistrerait — point de départ commun d'une fusion si quelqu'un d'autre enregistre entre-temps
      if (this.mode === 'folder') {
        try {
          hid(d, '_baseTxt', JSON.stringify(S.recordOf(d), replacer));
        } catch (e) {
          hid(d, '_baseTxt', null);
        }
      }
      if (S.editReset) S.editReset(d); // ligne v4 : point de départ de la garde des portées de modification
      return d;
    },
    /** fichier de l'état d'affichage : un par utilisateur de la bibliothèque (lot 6d) — .episcope/users/<utilisateur>/affichage.json ;
     *  sans utilisateur déclaré, le fichier commun d'avant. À la lecture, le fichier commun sert de point de départ à qui n'a pas le sien. */
    viewPath() {
      const u = this.user ? sanitize(this.user) : '';
      return u ? `.episcope/users/${u}/affichage.json` : VIEW_PATH;
    },
    /** état d'affichage rangé à part (écrit seulement s'il a changé) */
    async saveView(d) {
      let txt;
      try {
        txt = JSON.stringify(S.viewOf(d));
      } catch (e) {
        return false;
      }
      if (txt === d._view) return false;
      try {
        await this.writeFile(d, this.viewPath(), txt);
        hid(d, '_view', txt);
        return true;
      } catch (e) {
        console.warn('état d’affichage non enregistré', e);
        return false;
      }
    },
    /** enregistre ; renvoie {ok, conflict?, readonly?, snapshot?} — en cas de conflit, notre version est mise de côté sans
     *  écraser ; l'état précédent est rangé dans history/ selon History.due (motif d._snap, ouverture, toutes les 10 min) */
    async save(d) {
      if (d._readonly) return { ok: false, readonly: true };
      try {
        if (S.edit) S.edit(d, {}, () => S.stampAll(d));
        else S.stampAll(d);
      } catch (e) {
        console.warn('heures absolues', e);
      } // v1.1.0 : heure absolue des marques, début absolu des crises
      // ligne v4 : si seul l'état d'affichage a changé, le dossier n'est pas réécrit (ni révision, ni historique, ni conflit)
      let sig = null;
      try {
        sig = sigOf(d);
      } catch (e) {
        sig = null;
      }
      if (sig && sig === d._sig && !d._snap) {
        await this.saveView(d);
        return { ok: true, viewOnly: true, snapshot: null };
      }
      // 4.0 : un sujet écrit par cette version ne se modifie plus avec une version d'avant (elle le lit, en lecture seule) — périodes
      // intercritiques, calculs gardés, état d'affichage à part : une 3.6 qui réécrirait le dossier n'en saurait rien
      if (d.minReader !== MIN_READER) {
        d.minReader = MIN_READER;
        try {
          sig = sigOf(d);
        } catch (e) {
          /* signature refaite au prochain enregistrement */
        }
      }
      const prevBase = d._base || 0,
        reason0 = d._snap || null;
      d.updated = S.now();
      d.revision = (d.revision || 0) + 1;
      d.writer = { app: appVersion(), build: appBuild() };
      const json = JSON.stringify(S.recordOf(d), replacer);
      let prevTxt = null,
        snapshot = null;
      if (this.mode === 'folder') {
        const dir = await this.dirOf(d.id, true, dirName(d));
        let disk = null;
        try {
          prevTxt = await (await (await dir.getFileHandle('dossier.json')).getFile()).text();
          disk = JSON.parse(prevTxt);
        } catch (e) {
          prevTxt = null;
        }
        if (!disk && d._layout === undefined) {
          if (this._nlRoot !== this.root) {
            this._nlRoot = this.root;
            try {
              // 4.0.0 : un sujet naît dans l'arbre BIDS de la bibliothèque, sauf si toute la bibliothèque a été ramenée à un seul
              // fichier par sujet (réglage `layout: 'single'`, retour en arrière seulement)
              this._newLayout = ((await this.settings()) || {}).layout === 'single' ? 'single' : 'root';
            } catch (e) {
              this._newLayout = 'root';
            }
          }
          if (this._newLayout === 'root' && SV.Layout) {
            hid(d, '_layout', 'files');
            hid(d, '_tree', 'root');
            hid(d, '_files', {});
          }
        } /* lot 6i */
        if (disk && disk.id === d.id && (disk.revision || 0) > prevBase) {
          // lot 6f : quelqu'un d'autre a enregistré ce sujet entre-temps — les deux séries de modifications sont réunies si elles ne
          // touchent pas la même chose ; sinon, comme avant, notre version est mise de côté et rien n'est écrasé
          let mg = null;
          try {
            mg = await this.mergeSave(d, dir, disk, prevTxt, json, reason0);
          } catch (e) {
            console.warn('fusion impossible, conflit signalé', e);
            mg = null;
          }
          if (mg && mg.ok) {
            d.revision = prevBase;
            hid(d, '_sig', sig);
            return mg;
          }
          const parts = mg && mg.conflicts ? Array.from(new Set(mg.conflicts.map(c => c.what).filter(Boolean))) : [];
          const name = 'dossier.conflict-' + sanitize(this.user || 'poste') + '-' + Date.now().toString(36) + '.json';
          const fh = await dir.getFileHandle(name, { create: true }),
            w = await fh.createWritable();
          await w.write(json);
          await w.close();
          d.revision = prevBase;
          if (isSplit(disk) && d._layout === 'files')
            hid(
              d,
              '_files',
              disk.manifest
            ); /* « Écraser avec ma version » : comparer à ce qui est sur le disque, pas à notre dernier enregistrement */
          return {
            ok: false,
            conflict: true,
            file: name,
            diskRevision: disk.revision,
            diskUpdated: disk.updated,
            parts,
          };
        }
        // ligne v4, lot 6c : l'historique garde toujours un dossier entier — d'un sujet rangé en fichiers, celui du dernier enregistrement
        if (disk && disk.id === d.id) {
          const full = isSplit(disk) ? d._lastTxt || null : prevTxt;
          if (full) snapshot = await this.snapshot(d, full, disk, reason0);
        }
        let split = false;
        if (d._layout === 'files') {
          try {
            split = await this.saveSplit(d, dir, json);
          } catch (e) {
            console.warn('rangement en fichiers : enregistrement en un seul fichier à la place', e);
            split = false;
          }
          if (!split) {
            hid(d, '_layout', null);
            hid(d, '_files', null);
            hid(d, '_tree', null);
          }
        }
        if (!split) {
          const fh = await dir.getFileHandle('dossier.json', { create: true }),
            w = await fh.createWritable();
          await w.write(json);
          await w.close();
          if (disk && isSplit(disk)) {
            const K = Object.keys(disk.manifest),
              say = this.onLayoutStep;
            let i = 0;
            for (const p of K) {
              if (disk.tree === 'root') {
                try {
                  await moveAcross(this.root, p, dir, TRASH + '/' + p);
                } catch (e) {
                  /* déjà rangé */
                }
              } else await this.removeFile(d, p);
              i++;
              if (say) {
                try {
                  say({ done: i, total: K.length });
                } catch (e) {
                  /* affichage seulement */
                }
              }
            }
          }
        } /* retour à un seul fichier : les fichiers du découpage vont à trash/ */
        hid(d, '_lastTxt', json);
      } else {
        const disk = await idbGet('dossiers', d.id);
        if (disk) snapshot = await this.snapshot(d, JSON.stringify(disk), disk, reason0);
        await idbPut('dossiers', d.id, JSON.parse(json));
      }
      if (d._snap === reason0) delete d._snap;
      d._base = d.revision;
      hid(d, '_sig', sig);
      if (this.mode === 'folder') hid(d, '_baseTxt', json);
      await this.saveView(d);
      return { ok: true, snapshot };
    },

    /** écrit le dossier découpé (layout.js) : seuls les fichiers dont le contenu a changé, puis la fiche d'index en dernier.
     *  Avant d'écrire quoi que ce soit, le découpage est relu : s'il ne redonne pas exactement le dossier, rien n'est écrit ici et
     *  l'appelant enregistre en un seul fichier. → true si le sujet est enregistré en fichiers */
    async saveSplit(d, dir, json) {
      const Y = SV.Layout;
      if (!Y) return false;
      const rec = JSON.parse(json),
        X = Y.split(rec);
      if (JSON.stringify(Y.join(X.files)) !== JSON.stringify(rec)) {
        console.warn('rangement en fichiers : le découpage ne se relit pas à l’identique');
        return false;
      }
      const W = await this.writeSplit(d, dir, rec, X.files, d._files || {}, d._tree === 'root');
      if (d._tree === 'root' && this._dsRoot !== this.root) {
        this._dsRoot = this.root; // la racine est un jeu BIDS : descriptions des dossiers de dérivés, .bidsignore (une fois)
        try {
          await this.ensureDataset();
        } catch (e) {
          SV.U.warn('library.ensureDataset', e);
        }
      }
      hid(d, '_files', W.man);
      hid(d, '_wrote', W.n);
      return true;
    },
    /** écrit les fichiers d'une découpe qui diffèrent du manifeste `old`, puis la fiche d'index → { man, n } */
    async writeSplit(d, dir, rec, files, old, atRoot) {
      const Y = SV.Layout,
        man = {},
        changed = {};
      // lot 6i : à la racine, deux sujets du même code écriraient dans le même sub-… — la fiche déjà présente doit être celle de ce sujet
      if (atRoot) {
        const rp = Object.keys(files).find(p => files[p].kind === 'record');
        if (rp && d._owns !== rp) {
          const f = await readFileAt(this.root, rp);
          if (f) {
            let other = null;
            try {
              other = Y.parse(rp, await f.text());
            } catch (e) {
              other = null;
            }
            const oid = other && other.data && other.data.record && other.data.record.id;
            if (oid && oid !== rec.id) {
              hid(
                d,
                '_layoutWhy',
                'un autre sujet de la bibliothèque porte le même code (' + String(rp.split('/').slice(-2, -1)[0]) + ')'
              );
              throw new Error('rangement à la racine : ' + d._layoutWhy);
            }
          }
          hid(d, '_owns', rp);
        }
      }
      for (const [p, f] of Object.entries(files)) {
        const h = Y.hash(f);
        man[p] = h;
        if (old[p] !== h) changed[p] = Y.text(f);
      }
      const stub = {
        format: rec.format,
        layout: 'files',
        layoutVersion: Y.VERSION,
        id: rec.id,
        revision: rec.revision,
        updated: rec.updated,
        writer: rec.writer,
        minReader: '4.0.0',
        summary: S.summary(rec),
        manifest: man,
      };
      if (rec.deleted) stub.deleted = rec.deleted;
      if (atRoot) stub.tree = 'root';
      const P = { revision: rec.revision, stub, files: changed, removed: Object.keys(old).filter(p => !(p in man)) };
      if (atRoot) P.tree = 'root';
      await writeFileAt(dir, PENDING_PATH, new Blob([enc.encode(JSON.stringify(P))]));
      await this.applyPending(dir, P, d);
      return { man, n: Object.keys(changed).length };
    },
    /** lot 6f — quelqu'un d'autre a enregistré ce sujet depuis qu'on l'a lu : fusion à trois (l'état lu, le nôtre, celui du disque)
     *  par SV.Layout.mergeRecords. Sans conflit, le dossier fusionné est écrit (révision du disque + 1, état du disque rangé dans
     *  l'historique) et l'appelant recharge le sujet ; `d` garde son point de départ, si bien qu'un enregistrement de plus avant
     *  le rechargement refait la même fusion sans rien perdre. → { ok: true, merged } | { ok: false, conflicts } | null (pas de base) */
    async mergeSave(d, dir, disk, prevTxt, json, reason) {
      const Y = SV.Layout;
      if (!Y || !Y.mergeRecords || !d._baseTxt) return null;
      let theirs = disk,
        hashes = null;
      if (isSplit(disk)) {
        const R = await this.readRecord(dir);
        if (!R.stub || (R.stub.revision || 0) !== (disk.revision || 0)) return null;
        theirs = R.d;
        hashes = R.hashes;
      }
      const theirTxt = JSON.stringify(theirs),
        M = Y.mergeRecords(
          JSON.parse(d._baseTxt),
          JSON.parse(json),
          JSON.parse(JSON.stringify(S.recordOf(S.normalize(JSON.parse(theirTxt))), replacer))
        );
      if (!M.ok) return { ok: false, conflicts: M.conflicts };
      // un changement de référence d'imagerie ré-exprime toutes les coordonnées du dossier : jamais réuni avec autre chose
      {
        const refOf = o => {
            try {
              const r = S.refImaging(Object.assign({ imaging: [] }, o));
              return r ? r.id : '';
            } catch (e) {
              return '';
            }
          },
          b0 = refOf(JSON.parse(d._baseTxt));
        if (refOf(JSON.parse(json)) !== b0 || refOf(theirs) !== b0)
          return {
            ok: false,
            conflicts: [
              {
                path: '',
                kind: 'imaging',
                at: '',
                what: 'référence d’imagerie changée (toutes les positions sont ré-exprimées)',
              },
            ],
          };
      }
      const rec = M.record;
      rec.revision = (disk.revision || 0) + 1;
      rec.updated = S.now();
      rec.writer = { app: appVersion(), build: appBuild() };
      // garde-fous : le dossier fusionné se relit, et ne porte pas plus de liens rompus que le plus abîmé des deux
      const broken = o => {
        const c = S.linkCheck(S.normalize(JSON.parse(JSON.stringify(o))));
        return c.dangling.length;
      };
      try {
        if (broken(rec) > Math.max(broken(JSON.parse(json)), broken(JSON.parse(theirTxt))))
          return {
            ok: false,
            conflicts: [
              {
                path: '',
                kind: 'record',
                at: '',
                what: 'liens entre objets (un objet retiré d’un côté est cité de l’autre)',
              },
            ],
          };
      } catch (e) {
        return { ok: false, conflicts: [{ path: '', kind: 'record', at: '', what: 'dossier fusionné illisible' }] };
      }
      const snapshot = await this.snapshot(d, theirTxt, disk, 'merge', true),
        out = JSON.stringify(rec, replacer);
      if (isSplit(disk))
        await this.writeSplit(d, dir, rec, Y.split(rec).files, hashes || disk.manifest, disk.tree === 'root');
      else {
        const fh = await dir.getFileHandle('dossier.json', { create: true }),
          w = await fh.createWritable();
        await w.write(out);
        await w.close();
      }
      const seen = new Set((JSON.parse(d._baseTxt).journal || []).map(x => JSON.stringify(x))),
        by = Array.from(
          new Set(
            (theirs.journal || [])
              .filter(x => x && !seen.has(JSON.stringify(x)))
              .map(x => x.user)
              .filter(Boolean)
          )
        )
          .slice(-2)
          .join(', '); /* qui a écrit les lignes de journal venues d'ailleurs */
      return {
        ok: true,
        snapshot,
        merged: {
          revision: rec.revision,
          by,
          parts: Y.mergedParts(M),
          theirs: M.theirs.length,
          both: M.both.length,
          renumbered: (M.renumbered || []).map(x => ({ kind: x.kind, from: x.from, to: x.to })),
        },
      };
    },
    /** pose à leur place les fichiers d'un enregistrement préparé (pending.json), puis la fiche d'index, puis retire pending.json.
     *  Rejouable sans dommage : c'est ce qui termine un enregistrement interrompu. Un fichier d'entité retirée va à trash/. */
    async applyPending(dir, P, d) {
      const F = Object.entries(P.files || {}),
        say = this.onLayoutStep,
        base = (P.tree || (P.stub && P.stub.tree)) === 'root' ? this.root : dir;
      let i = 0;
      for (const [p, txt] of F) {
        await writeFileAt(base, p, new Blob([enc.encode(txt)]));
        i++;
        if (say && F.length > 3) {
          try {
            say({ done: i, total: F.length });
          } catch (e) {
            /* affichage seulement */
          }
        }
      }
      await writeFileAt(dir, 'dossier.json', new Blob([enc.encode(JSON.stringify(P.stub, null, 1))]));
      for (const p of P.removed || []) {
        try {
          if (base === dir) await moveAt(dir, p, TRASH + '/' + p);
          else await moveAcross(base, p, dir, TRASH + '/' + p);
        } catch (e) {
          /* déjà rangé */
        }
      }
      try {
        await removeAt(dir, PENDING_PATH);
      } catch (e) {
        /* déjà retiré */
      }
    },
    /** range un sujet en fichiers (répertoire seulement) : le dossier.json d'origine est copié dans .episcope/legacy/ et gardé,
     *  le sujet est enregistré découpé, puis relu du disque et comparé. Si la relecture diffère, on revient à un seul fichier.
     *  → { ok, files, reason } */
    async toFiles(d) {
      if (this.mode !== 'folder')
        return { ok: false, reason: 'le rangement en fichiers demande une bibliothèque dans un répertoire' };
      if (d._readonly) return { ok: false, reason: 'dossier en lecture seule' };
      if (d._layout === 'files' && d._tree === 'root')
        return { ok: true, files: Object.keys(d._files || {}).length, already: true };
      // lot 6i : la découpe va à la racine de la bibliothèque (derivatives/…/sub-X/, sourcedata/sub-X/). Un sujet rangé en fichiers
      // dans son propre répertoire (rangement des lots 6c à 6h) repasse d'abord par un seul fichier.
      if (d._layout === 'files') {
        const b = await this.toSingle(d);
        if (!b.ok) return { ok: false, reason: 'retour à un seul fichier impossible' };
      }
      const r0 = await this.save(d);
      if (!r0.ok)
        return {
          ok: false,
          reason: r0.conflict ? 'dossier modifié ailleurs entre-temps' : 'enregistrement impossible',
        };
      const dir = await this.dirOf(d.id),
        orig = await readFileAt(dir, 'dossier.json');
      if (orig && !(await readFileAt(dir, LEGACY_PATH)))
        await writeFileAt(dir, LEGACY_PATH, new Blob([await orig.arrayBuffer()]));
      hid(d, '_layout', 'files');
      hid(d, '_tree', 'root');
      hid(d, '_files', {});
      hid(d, '_layoutWhy', null);
      d._snap = 'layout';
      const r = await this.save(d);
      if (!r.ok || d._layout !== 'files')
        return {
          ok: false,
          reason: d._layoutWhy || 'le découpage ne se relit pas à l’identique : le sujet reste en un seul fichier',
        };
      let same = false;
      try {
        const back = await this.readRecord(dir);
        same = JSON.stringify(back.d) === JSON.stringify(JSON.parse(JSON.stringify(S.recordOf(d), replacer)));
      } catch (e) {
        console.warn('rangement en fichiers : relecture', e);
      }
      if (!same) {
        await this.toSingle(d);
        return { ok: false, reason: 'la relecture du disque diffère : le sujet est revenu à un seul fichier' };
      }
      try {
        await this.ensureDataset();
      } catch (e) {
        console.warn('rangement à la racine : description des dossiers de dérivés', e);
      }
      return { ok: true, files: Object.keys(d._files || {}).length };
    },
    /** lot 6i — ce qui fait de la racine un jeu BIDS avec ses dérivés : une description par dossier de dérivés (écrite une fois,
     *  jamais écrasée) et .episcope/ dans .bidsignore. Quelques écritures, une seule fois par bibliothèque. */
    async ensureDataset() {
      if (this.mode !== 'folder' || !SV.Layout) return 0;
      let n = 0;
      const ver = SV.BIDS ? SV.BIDS.VERSION : '1.10.0';
      for (const [folder, what] of SV.Layout.FOLDERS) {
        if (!/^derivatives\//.test(folder)) continue;
        const p = folder + '/dataset_description.json';
        if (await readFileAt(this.root, p)) continue;
        await writeFileAt(
          this.root,
          p,
          new Blob([
            JSON.stringify(
              {
                Name: folder.split('/')[1],
                Description: what,
                BIDSVersion: ver,
                DatasetType: 'derivative',
                GeneratedBy: [{ Name: 'EpiScope', Version: appVersion() }],
              },
              null,
              1
            ),
          ])
        );
        n++;
      }
      // .bidsignore d'une bibliothèque créée avant : les lignes qui manquent sont ajoutées, rien n'est retiré
      const bi = await readFileAt(this.root, '.bidsignore'),
        txt = bi ? await bi.text() : '',
        have = new Set(txt.split(/\r?\n/).map(x => x.trim())),
        miss = BIDSIGNORE.filter(x => !have.has(x));
      if (miss.length) {
        await writeFileAt(
          this.root,
          '.bidsignore',
          new Blob([txt + (txt && !txt.endsWith('\n') ? '\n' : '') + miss.join('\n') + '\n'])
        );
        n++;
      }
      return n;
    },
    /** revient à un seul dossier.json ; les fichiers du découpage vont à trash/ */
    async toSingle(d) {
      if (d._layout !== 'files') return { ok: true, already: true };
      hid(d, '_layout', null);
      d._snap = 'layout';
      const r = await this.save(d);
      hid(d, '_files', null);
      hid(d, '_tree', null);
      return { ok: !!r.ok };
    },
    /** lot 6g — toute la bibliothèque d'un coup : chaque sujet est rangé en fichiers (to = 'files') ou ramené à un seul fichier
     *  ('single'), l'un après l'autre, avec les mêmes sécurités que sujet par sujet (original gardé, relecture comparée). Sont
     *  laissés tels quels, et dits : un sujet ouvert sur un autre poste (verrou), en lecture seule, ou qui échoue. `open` = le
     *  dossier ouvert dans l'application (converti par son objet en mémoire, jamais relu à côté). o.onStep({ i, n, label, done, total })
     *  → { n, done, already, skipped: [{ label, reason }] } */
    async convertAll(to, o) {
      o = o || {};
      if (this.mode !== 'folder')
        return {
          n: 0,
          done: 0,
          already: 0,
          skipped: [],
          reason: 'le rangement en fichiers demande une bibliothèque dans un répertoire',
        };
      const list = await this.list(),
        out = { n: list.length, done: 0, already: 0, skipped: [] },
        say = st => {
          if (o.onStep) {
            try {
              o.onStep(st);
            } catch (e) {
              /* affichage seulement */
            }
          }
        },
        keep = this.onLayoutStep;
      let i = 0;
      for (const it of list) {
        i++;
        const label = it.subject || it.pseudo || it.id,
          mine = o.open && o.open.id === it.id;
        say({ i, n: list.length, label });
        if (to === 'files' ? it.layout === 'files' && it.tree === 'root' : (it.layout || 'single') === 'single') {
          out.already++;
          continue;
        }
        if (it.lock && !mine) {
          out.skipped.push({ label, reason: 'ouvert par ' + (it.lock.user || 'un autre poste') });
          continue;
        }
        try {
          const d = mine ? o.open : await this.load(it.id);
          if (d._readonly) {
            out.skipped.push({ label, reason: 'lecture seule (version plus récente)' });
            continue;
          }
          this.onLayoutStep = st => say({ i, n: list.length, label, done: st.done, total: st.total });
          const r = to === 'files' ? await this.toFiles(d) : await this.toSingle(d);
          if (r.ok) out.done++;
          else out.skipped.push({ label, reason: r.reason || 'enregistrement impossible' });
        } catch (e) {
          out.skipped.push({ label, reason: String((e && e.message) || e) });
        } finally {
          this.onLayoutStep = keep;
        }
      }
      // la bibliothèque entière est passée à l'arbre à la racine : les sujets créés ensuite y naissent (réglage `layout` de la bibliothèque)
      try {
        const st = (await this.settings()) || {},
          want = to === 'single' ? 'single' : 'root';
        if ((st.layout || '') !== want) await this.saveSettings(Object.assign({}, st, { layout: want }));
        this._nlRoot = this.root;
        this._newLayout = want;
      } catch (e) {
        console.warn('réglage du rangement', e);
      }
      return out;
    },
    /** lot 6h — tables BIDS de la bibliothèque (voies et évènements à côté de chaque tracé rangé sous un nom BIDS ; SV.Research.
     *  libraryTables) : tirées du dossier, écrites à la demande et jamais par un enregistrement ordinaire (une écriture par le
     *  navigateur coûte de l'ordre d'une seconde). tablesState → { n, stale (à écrire ou à refaire), skipped (tracés sans nom BIDS) } ;
     *  writeTables n'écrit que celles dont le texte diffère du fichier → { n, wrote, skipped } */
    async tablesState(d) {
      const R = SV.Research && SV.Research.libraryTables ? SV.Research.libraryTables(d) : { files: [], skipped: 0 },
        stale = [];
      for (const f of R.files) {
        let cur = null;
        try {
          const b = await this.readFile(d, f.path);
          cur = b ? await b.text() : null;
        } catch (e) {
          cur = null;
        }
        if (cur !== f.text) stale.push(f);
      }
      return { n: R.files.length, stale, skipped: R.skipped };
    },
    async writeTables(d, o) {
      const st = await this.tablesState(d);
      let i = 0;
      for (const f of st.stale) {
        await this.writeFile(d, f.path, f.text);
        i++;
        if (o && o.onStep) {
          try {
            o.onStep({ done: i, total: st.stale.length });
          } catch (e) {
            /* affichage seulement */
          }
        }
      }
      return { n: st.n, wrote: i, skipped: st.skipped };
    },
    // ------------------------------------------------------------ 4.0.0 : un sujet rangé au format BIDS, en une fois
    /** ce qui reste à ranger pour que le sujet soit entièrement au format BIDS (sans rien écrire) :
     *  { names (tracés sous leur nom d'origine), files (fichiers de données à déplacer), record (dossier pas encore dans l'arbre de la
     *    bibliothèque), dir (répertoire qui ne s'appelle pas sub-<code>), n (total), plan, renames } */
    async tidyState(d) {
      const B = SV.BIDS,
        renames = B.renamePlan(d),
        plan = B.dataPlan(d, await this.listFiles(d).catch(e => (SV.U.warn('library.tidyState', e), []))),
        folder = this.mode === 'folder',
        record = folder && !(d._layout === 'files' && d._tree === 'root'),
        D = folder ? await this.dirState(d).catch(e => (SV.U.warn('library.tidyState', e), null)) : null,
        dir = !!(D && !D.same);
      return {
        names: renames.files.length,
        titles: renames.titles.length,
        files: plan.n,
        record,
        dir,
        dirFrom: D ? D.from : '',
        dirTo: D ? D.to : '',
        n: renames.files.length + renames.titles.length + plan.n + (record ? 1 : 0) + (dir ? 1 : 0),
        plan,
        renames,
      };
    },
    /** range le sujet au format BIDS : tracés renommés (en-têtes BrainVision réécrits), fichiers de données déplacés à leur place
     *  (références suivies dans tout le dossier), répertoire renommé sub-<code>, dossier enregistré dans l'arbre de la bibliothèque.
     *  Une version du dossier est épinglée avant ; les fichiers sont déplacés, jamais modifiés (sauf l'en-tête BrainVision, dont
     *  l'ancien va à la corbeille du sujet). o.onStep(texte). → { ok, names, titles, files, dir, record, errors } */
    async bidsTidy(d, o) {
      o = o || {};
      const B = SV.BIDS,
        say = t => {
          if (o.onStep) {
            try {
              o.onStep(t);
            } catch (e) {
              /* affichage seulement */
            }
          }
        },
        out = { ok: true, names: 0, titles: 0, files: 0, dir: false, record: false, errors: [] };
      if (d._readonly) return Object.assign(out, { ok: false, errors: ['dossier en lecture seule'] });
      const st = await this.tidyState(d);
      if (!st.n) return out;
      // version épinglée avant tout déplacement
      try {
        const r = await this.save(d);
        if (r && r.conflict) return Object.assign(out, { ok: false, errors: ['dossier modifié ailleurs entre-temps'] });
        await this.snapshot(d, JSON.stringify(S.recordOf(d), replacer), d, 'migrate', true);
      } catch (e) {
        SV.U.warn('version avant le rangement BIDS', e);
      }
      // 1. tracés encore sous leur nom d'origine
      const recs = new Map([].concat(...(d.explorations || []).map(ex => ex.recordings || [])).map(r => [r.id, r]));
      let k = 0;
      for (const f of st.renames.files) {
        const rec = recs.get(f.recId);
        if (!rec || rec.files[f.key] !== f.from) continue;
        say(`Tracé ${++k} sur ${st.renames.files.length} — ${f.to.split('/').pop()}`);
        try {
          if (f.rewrite) {
            const b = await this.readFile(d, f.from);
            if (!b) throw new Error('fichier absent');
            await this.writeFile(
              d,
              f.to,
              B.vhdrRename(new Uint8Array(await b.arrayBuffer()), f.rewrite.dataFile, f.rewrite.markerFile)
            );
            await this.removeFile(d, f.from);
          } else await this.renameFile(d, f.from, f.to);
          S.edit(d, { kind: 'recording', id: rec.id, text: 'tracé renommé selon BIDS', log: false }, () => {
            rec.files[f.key] = f.to;
          });
          out.names++;
        } catch (e) {
          out.errors.push(`${f.to.split('/').pop()} : ${e.message}`);
        }
      }
      const titles = st.renames.titles.filter(
        t =>
          t.kind === 'imaging' ||
          st.renames.files
            .filter(f => f.recId === t.id)
            .every(f => (recs.get(t.id) || { files: {} }).files[f.key] === f.to)
      );
      if (titles.length)
        out.titles = S.edit(d, { kind: 'dossier', text: 'titres neutres', log: false }, () =>
          B.applyTitles(d, titles, o.extraQuant)
        );
      // 2. fichiers de données à leur place BIDS ; les références suivent partout dans le dossier
      const map = new Map();
      k = 0;
      for (const f of st.plan.files) {
        say(`Fichier ${++k} sur ${st.plan.n} — ${f.to.split('/').pop()}`);
        try {
          await this.renameFile(d, f.from, f.to);
          map.set(f.from, f.to);
        } catch (e) {
          out.errors.push(`${f.from} : ${e.message}`);
        }
      }
      if (map.size)
        S.edit(d, { kind: 'dossier', text: 'fichiers rangés au format BIDS', log: false }, () => B.repath(d, map));
      out.files = map.size;
      S.log(
        d,
        'migrate',
        'dossier',
        d.id,
        `rangement BIDS : ${out.names} tracé(s) renommé(s), ${out.files} fichier(s) rangé(s)${out.errors.length ? `, ${out.errors.length} laissé(s) en place` : ''}`,
        this.user
      );
      // 3. répertoire du sujet → sub-<code>
      if (st.dir) {
        say('Répertoire du sujet : recopie…');
        const r = await this.renameDir(d, {
          onStep: (i, n) => say(`Répertoire du sujet : ${i} / ${n} fichiers recopiés`),
        });
        if (r.ok) out.dir = !r.same;
        else out.errors.push('répertoire : ' + r.why);
      }
      // 4. dossier dans l'arbre de la bibliothèque (derivatives/episcope-…/sub-X/, sourcedata/sub-X/)
      if (this.mode === 'folder' && !(d._layout === 'files' && d._tree === 'root')) {
        say('Dossier : écriture dans l’arbre de la bibliothèque…');
        const keep = this.onLayoutStep;
        this.onLayoutStep = s2 => say(`Dossier : fichier ${s2.done} sur ${s2.total}`);
        try {
          const r = await this.toFiles(d);
          if (r.ok) out.record = true;
          else out.errors.push('dossier : ' + (r.reason || 'non rangé'));
        } finally {
          this.onLayoutStep = keep;
        }
      } else {
        const r = await this.save(d);
        if (!r.ok) out.errors.push('enregistrement impossible');
      }
      out.ok = !out.errors.length;
      return out;
    },
    /** toute la bibliothèque rangée au format BIDS, sujet par sujet (bidsTidy) ; o.open = sujet ouvert dans l'application,
     *  o.onStep({ i, n, label, text }). Un sujet ouvert sur un autre poste ou en lecture seule est laissé et nommé.
     *  → { n, done, already, skipped: [{ label, reason }] } */
    async tidyAll(o) {
      o = o || {};
      const list = await this.list(),
        out = { n: list.length, done: 0, already: 0, skipped: [] };
      let i = 0;
      for (const it of list) {
        i++;
        const label = it.subject || it.id,
          mine = o.open && o.open.id === it.id,
          say = text => {
            if (o.onStep) {
              try {
                o.onStep({ i, n: list.length, label, text });
              } catch (e) {
                /* affichage seulement */
              }
            }
          };
        say('');
        if (it.lock && !mine) {
          out.skipped.push({ label, reason: 'ouvert par ' + (it.lock.user || 'un autre poste') });
          continue;
        }
        try {
          const d = mine ? o.open : await this.load(it.id);
          if (d._readonly) {
            out.skipped.push({ label, reason: 'lecture seule (version plus récente)' });
            continue;
          }
          const st = await this.tidyState(d);
          if (!st.n) {
            out.already++;
            continue;
          }
          const r = await this.bidsTidy(d, { onStep: say, extraQuant: mine ? o.extraQuant : null });
          if (r.ok) out.done++;
          else out.skipped.push({ label, reason: r.errors.join(' ; ') });
        } catch (e) {
          out.skipped.push({ label, reason: String((e && e.message) || e) });
        }
      }
      if (this.mode === 'folder') {
        try {
          const st = (await this.settings()) || {};
          if (st.layout === 'single') await this.saveSettings(Object.assign({}, st, { layout: 'root' }));
          this._nlRoot = null;
        } catch (e) {
          SV.U.warn('réglage du rangement', e);
        }
      }
      return out;
    },
    /** 'files' | 'single' : comment ce sujet est enregistré */
    layoutOf(d) {
      return d && d._layout === 'files' ? 'files' : 'single';
    },
    /** 'root' (arbre à la racine de la bibliothèque) | 'subject' (rangement d'avant, dans le répertoire du sujet) | null */
    treeOf(d) {
      return d && d._layout === 'files' ? (d._tree === 'root' ? 'root' : 'subject') : null;
    },

    // ------------------------------------------------------------ historique des révisions (history/)
    _lastSnap: new Map(),
    /** range l'état précédent (texte JSON) si History.due le demande ; renvoie le nom écrit ou null */
    async snapshot(d, prevTxt, prev, reason, force) {
      if (!H || !prevTxt) return null;
      const why = force
        ? reason
        : H.due(reason, this._lastSnap.has(d.id) ? this._lastSnap.get(d.id) : null, Date.now());
      if (!why) return null;
      const name = H.name(prev.revision || 0, prev.updated, why);
      try {
        const gz = await H.gzip(prevTxt);
        if (this.mode === 'folder')
          await writeFileAt(await this.dirOf(d.id, true, dirName(d)), H.DIR + '/' + name, new Blob([gz]));
        else await idbPut('history', d.id + '/' + name, new Blob([gz]));
        this._lastSnap.set(d.id, Date.now());
        await this.pruneHistory(d);
        return name;
      } catch (e) {
        console.warn('historique : instantané impossible', e);
        return null;
      }
    },
    /** point de restauration volontaire : l'état enregistré actuel, motif « manual » */
    async restorePoint(d) {
      const r = await this.save(d);
      if (!r.ok) return r;
      const txt = JSON.stringify(S.recordOf(d), replacer),
        name = await this.snapshot(d, txt, d, 'manual', true);
      return { ok: !!name, name };
    },
    /** révisions rangées : [{ name, rev, t, reason, pinned, size }] (plus récentes d'abord) */
    async listHistory(d) {
      let names = [],
        sizes = {};
      if (this.mode === 'folder') {
        try {
          const dir = await dirAt(await this.dirOf(d.id), H.DIR);
          for await (const [n, h] of dir.entries())
            if (h.kind === 'file') {
              names.push(n);
              try {
                sizes[n] = (await h.getFile()).size;
              } catch (e) {
                SV.U.warn('library.listHistory', e);
              }
            }
        } catch (e) {
          names = [];
        }
      } else {
        const pre = d.id + '/';
        names = (await idbKeys('history'))
          .map(String)
          .filter(k => k.startsWith(pre))
          .map(k => k.slice(pre.length));
      }
      return names
        .map(n => {
          const p = H.parse(n);
          return p && Object.assign(p, { size: sizes[n] || null });
        })
        .filter(Boolean)
        .sort((a, b) => b.ms - a.ms || b.rev - a.rev);
    },
    /** relit une révision rangée (objet dossier normalisé, jamais enregistré tel quel) */
    async readHistory(d, name) {
      let b = null;
      if (this.mode === 'folder') b = await readFileAt(await this.dirOf(d.id), H.DIR + '/' + name);
      else b = await idbGet('history', d.id + '/' + name);
      if (!b) throw new Error('révision introuvable : ' + name);
      return S.normalize(JSON.parse(await H.gunzip(new Uint8Array(await b.arrayBuffer()))));
    },
    /** rétention (History.keep) : supprime les révisions devenues inutiles */
    async pruneHistory(d) {
      const L = await this.listHistory(d),
        keep = H.keep(
          L.map(x => x.name),
          Date.now()
        );
      for (const x of L)
        if (!keep.has(x.name)) {
          try {
            if (this.mode === 'folder') await removeAt(await this.dirOf(d.id), H.DIR + '/' + x.name);
            else await idbDel('history', d.id + '/' + x.name);
          } catch (e) {
            SV.U.warn('library.pruneHistory', e);
          }
        }
    },

    /** v1.0.1 : supprimer un patient = le mettre dans la corbeille de la bibliothèque (dossier marqué, caché de la liste) */
    async remove(id) {
      const d = await this.load(id);
      d.deleted = { at: S.now(), by: this.user || '' };
      d._snap = 'trash';
      d._base = d.revision || 0;
      d._readonly = false;
      const r = await this.save(d);
      if (!r.ok)
        throw new Error(r.conflict ? 'dossier modifié ailleurs entre-temps : réessayer' : 'enregistrement impossible');
      return d.deleted;
    },
    async undelete(id) {
      const d = await this.load(id);
      delete d.deleted;
      d._base = d.revision || 0;
      d._readonly = false;
      S.log(d, 'restore', 'dossier', d.id, 'sorti de la corbeille', this.user);
      await this.save(d);
      return d;
    },
    /** suppression définitive d'un patient de la corbeille (répertoire et fichiers) */
    async purge(id) {
      if (this.mode === 'folder') {
        if (!this.dirs.size) await this.list();
        const name = this.dirs.get(id);
        if (name) {
          // lot 6i : les fichiers du sujet rangés à la racine partent avec lui (fichiers de son manifeste, puis ses répertoires sub-… vidés)
          try {
            const f = await readFileAt(await this.root.getDirectoryHandle(name), 'dossier.json'),
              st = f ? JSON.parse(await f.text()) : null;
            if (st && st.id === id && isSplit(st) && st.tree === 'root') {
              const tops = new Set();
              for (const p of Object.keys(st.manifest)) {
                try {
                  await removeAt(this.root, p);
                } catch (e) {
                  /* déjà retiré */
                }
                const m = /^(.*?\/sub-[A-Za-z0-9]+)\//.exec(p);
                if (m) tops.add(m[1]);
              }
              for (const t of tops) {
                try {
                  const parts = t.split('/'),
                    nm = parts.pop(),
                    pd = await dirAt(this.root, parts.join('/'));
                  let empty = true;
                  for await (const e of listEntries(await pd.getDirectoryHandle(nm))) {
                    empty = false;
                    break;
                  }
                  if (empty) await pd.removeEntry(nm);
                } catch (e) {
                  /* répertoire gardé */
                }
              }
            }
          } catch (e) {
            console.warn('suppression : fichiers à la racine', e);
          }
          // 4.0.0 : ses dérivés et ses sources à la racine (derivatives/episcope-…/sub-X/, sourcedata/sub-X/) partent aussi,
          // sauf si un autre sujet de la bibliothèque porte le même code
          try {
            const all = (await this.list()).concat(await this.list({ deleted: true })),
              me = all.find(x => x.id === id),
              code = 'sub-' + SV.BIDS.subOf({ id, subject: me && me.subject ? { label: me.subject } : null });
            if (code && !all.some(x => x.id !== id && x.subject && 'sub-' + SV.BIDS.label(x.subject) === code)) {
              const tops = ['sourcedata'];
              try {
                for await (const [nm, h] of (await dirAt(this.root, 'derivatives')).entries())
                  if (h.kind === 'directory' && /^episcope-/.test(nm)) tops.push('derivatives/' + nm);
              } catch (e) {
                /* pas de dérivés */
              }
              for (const t of tops) {
                try {
                  await (await dirAt(this.root, t)).removeEntry(code, { recursive: true });
                } catch (e) {
                  /* rien pour ce sujet ici */
                }
              }
            }
          } catch (e) {
            console.warn('suppression : dérivés et sources à la racine', e);
          }
          await this.root.removeEntry(name, { recursive: true });
        }
        this.dirs.delete(id);
      } else {
        await idbDel('dossiers', id);
        for (const st of ['files', 'history'])
          for (const k of await idbKeys(st)) if (String(k).startsWith(id + '/')) await idbDel(st, k);
      }
    },

    // ------------------------------------------------------------ fichiers d'un dossier (images, dérivés)
    /** 4.0.0 — place d'un fichier du sujet sur le disque (répertoire seulement) : { dir, path, root } ; les dérivés
     *  (derivatives/episcope-*) et les sources (sourcedata) vont à la racine de la bibliothèque sous sub-<code>
     *  (SV.BIDS.diskPath), le reste dans le répertoire du sujet (données brutes ses-…, fichiers propres à EpiScope) */
    async where(d, path, create) {
      const q = SV.BIDS && SV.BIDS.diskPath(SV.BIDS.subOf(d), path);
      if (q) {
        if (create && this._dsRoot !== this.root) {
          this._dsRoot = this.root;
          try {
            await this.ensureDataset();
          } catch (e) {
            SV.U.warn('library.ensureDataset', e);
          }
        }
        return { dir: this.root, path: q, root: true };
      }
      return { dir: await this.dirOf(d.id, create, dirName(d)), path, root: false };
    },
    /** le fichier tel qu'il est sur le disque : sa place BIDS, sinon l'ancienne place dans le répertoire du sujet (avant
     *  « Ranger au format BIDS ») → { dir, path, file } ou null */
    async locate(d, path) {
      const w = await this.where(d, path);
      let f = await readFileAt(w.dir, w.path);
      if (f) return Object.assign(w, { file: f });
      if (w.root) {
        try {
          const dir = await this.dirOf(d.id);
          f = await readFileAt(dir, path);
          if (f) return { dir, path, root: false, file: f };
        } catch (e) {
          /* sujet sans répertoire */
        }
      }
      return null;
    },
    async writeFile(d, path, data) {
      const blob = data instanceof Blob ? data : new Blob([typeof data === 'string' ? enc.encode(data) : data]);
      if (this.mode === 'folder') {
        const w = await this.where(d, path, true);
        await writeFileAt(w.dir, w.path, blob);
      } else await idbPut('files', d.id + '/' + path, blob);
    },
    async readFile(d, path) {
      if (this.mode === 'folder') {
        try {
          const L = await this.locate(d, path);
          return L ? L.file : null;
        } catch (e) {
          return null;
        }
      }
      const b = await idbGet('files', d.id + '/' + path);
      return b || null;
    },
    async readBytes(d, path) {
      const b = await this.readFile(d, path);
      return b ? new Uint8Array(await b.arrayBuffer()) : null;
    },
    /** fichiers de données du sujet, en chemins du sujet : son répertoire, puis ses dérivés et ses sources à la racine (hors fichiers
     *  du dossier rangé en fichiers, d._files) */
    async listFiles(d) {
      if (this.mode === 'folder') {
        let out = [];
        try {
          const dir = await this.dirOf(d.id);
          out = (await listTree(dir, '')).filter(
            p => p !== 'dossier.json' && !p.startsWith('.episcope/') && !layoutPath(p)
          );
        } catch (e) {
          return [];
        }
        // ce que le sujet a à la racine (dérivés, sources), en chemins du sujet ; les fichiers du dossier découpé n'en sont pas
        const sub = 'sub-' + SV.BIDS.label(SV.BIDS.subOf(d)),
          rec = new Set(Object.keys(d._files || {})),
          tops = ['sourcedata'];
        try {
          const der = await dirAt(this.root, 'derivatives');
          for await (const [nm, h] of der.entries())
            if (h.kind === 'directory' && /^episcope-[a-z0-9-]+$/.test(nm)) tops.push('derivatives/' + nm);
        } catch (e) {
          /* pas encore de dérivés */
        }
        for (const t of tops) {
          let h = null;
          try {
            h = await dirAt(this.root, t + '/' + sub);
          } catch (e) {
            h = null;
          }
          if (!h) continue;
          for (const p of await listTree(h, '')) if (!rec.has(t + '/' + sub + '/' + p)) out.push(t + '/' + p);
        }
        // anciennes places dans le répertoire du sujet (sourcedata/captures…) : déjà listées ci-dessus, sans doublon
        return Array.from(new Set(out));
      }
      const pre = d.id + '/';
      return (await idbKeys('files'))
        .map(String)
        .filter(k => k.startsWith(pre))
        .map(k => k.slice(pre.length))
        .filter(p => !p.startsWith('.episcope/'));
    },
    /** v1.0.1 : un fichier retiré va dans trash/<chemin> du répertoire du sujet (restaurable avec l'objet qui le cite, voir
     *  store.restoreTrash) — 4.0.0 : aussi un dérivé ou une source rangés à la racine */
    async removeFile(d, path) {
      if (!path || path.startsWith(TRASH + '/')) return;
      if (this.mode === 'folder') {
        try {
          const L = await this.locate(d, path);
          if (!L) return;
          const dir = await this.dirOf(d.id);
          if (L.root) await moveAcross(L.dir, L.path, dir, TRASH + '/' + path);
          else await moveAt(dir, path, TRASH + '/' + path);
        } catch (e) {
          SV.U.warn('library.removeFile', e);
        }
      } else {
        const k = d.id + '/' + path,
          b = await idbGet('files', k);
        if (b) {
          await idbPut('files', d.id + '/' + TRASH + '/' + path, b);
          await idbDel('files', k);
        }
      }
    },
    /** v1.1.0 : renomme un fichier du dossier (noms BIDS) ; refuse d'écraser un fichier existant. 4.0.0 : le fichier va à sa place
     *  sur le disque (racine pour un dérivé ou une source), d'où qu'il vienne (ancienne place dans le répertoire du sujet) */
    async renameFile(d, from, to) {
      if (!from || !to || from === to) return;
      if (this.mode === 'folder') {
        const src = await this.locate(d, from);
        if (!src) throw new Error('absent : ' + from);
        const dst = await this.where(d, to, true);
        if (await readFileAt(dst.dir, dst.path)) throw new Error('déjà présent : ' + to);
        if (src.dir === dst.dir) await moveAt(src.dir, src.path, dst.path);
        else await moveAcross(src.dir, src.path, dst.dir, dst.path);
        return;
      }
      if (await this.readFile(d, to)) throw new Error('déjà présent : ' + to);
      const b = await idbGet('files', d.id + '/' + from);
      if (!b) throw new Error('absent : ' + from);
      await idbPut('files', d.id + '/' + to, b);
      await idbDel('files', d.id + '/' + from);
    },
    /** lot 6 (fin) — nom du répertoire d'un sujet et nom BIDS attendu : { from, to, same } (null hors d'un répertoire) */
    async dirState(d) {
      if (this.mode !== 'folder' || !d) return null;
      if (!this.dirs.size) await this.list();
      const from = this.dirs.get(d.id) || '',
        to = d.subject && d.subject.label ? dirName(d) : '';
      return { from, to, same: !to || !from || from === to };
    },
    /** lot 6 (fin) — le répertoire d'un sujet prend son nom BIDS « sub-<code> ». Un navigateur ne sait pas renommer un
     *  répertoire : chaque fichier est recopié dans le nouveau puis relu (taille) ; l'ancien n'est retiré qu'une fois la copie
     *  complète. Un échec en cours de route retire la copie et laisse l'ancien intact. o.onStep(fait, total, octets).
     *  renvoie { ok, from, to, files, bytes } ou { ok: false, why } */
    async renameDir(d, o) {
      const st = await this.dirState(d);
      if (!st) return { ok: false, why: 'bibliothèque sans répertoire' };
      if (!st.from) return { ok: false, why: 'répertoire du sujet introuvable' };
      if (!st.to) return { ok: false, why: 'sujet sans code' };
      if (st.same) return { ok: true, same: true, from: st.from, to: st.to, files: 0, bytes: 0 };
      let exists = true;
      try {
        await this.root.getDirectoryHandle(st.to);
      } catch (e) {
        exists = false;
      }
      if (exists) return { ok: false, why: `un répertoire « ${st.to} » existe déjà` };
      const src = await this.root.getDirectoryHandle(st.from),
        files = (await listTree(src, '')).filter(p => p !== '.lock'),
        dst = await this.root.getDirectoryHandle(st.to, { create: true });
      let bytes = 0,
        k = 0;
      try {
        for (const p of files) {
          const f = await (await fileHandle(src, p, false)).getFile();
          await writeFileAt(dst, p, f);
          const g = await readFileAt(dst, p);
          if (!g || g.size !== f.size) throw new Error('copie incomplète : ' + p);
          bytes += f.size;
          k++;
          if (o && o.onStep) o.onStep(k, files.length, bytes);
        }
      } catch (e) {
        try {
          await this.root.removeEntry(st.to, { recursive: true });
        } catch (e2) {
          /* copie partielle laissée */
        }
        return { ok: false, why: e.message };
      }
      this.dirs.set(d.id, st.to);
      await this.root.removeEntry(st.from, { recursive: true });
      try {
        await this.lock(d);
      } catch (e) {
        /* verrou reposé au prochain enregistrement */
      }
      return { ok: true, from: st.from, to: st.to, files: k, bytes };
    },
    /** remet en place les fichiers d'une entrée de corbeille restaurée ; renvoie ceux qui manquent */
    async restoreFiles(d, paths) {
      const missing = [];
      for (const p of paths || []) {
        if (await this.readFile(d, p)) continue;
        try {
          if (this.mode === 'folder') {
            const dir = await this.dirOf(d.id),
              w = await this.where(d, p, true);
            if (w.root) await moveAcross(dir, TRASH + '/' + p, w.dir, w.path);
            else await moveAt(dir, TRASH + '/' + p, p);
          } else {
            const b = await idbGet('files', d.id + '/' + TRASH + '/' + p);
            if (!b) throw new Error('absent');
            await idbPut('files', d.id + '/' + p, b);
            await idbDel('files', d.id + '/' + TRASH + '/' + p);
          }
        } catch (e) {
          missing.push(p);
        }
      }
      return missing;
    },
    /** efface définitivement des fichiers de trash/ (corbeille vidée) */
    async purgeFiles(d, paths) {
      for (const p of paths || []) {
        try {
          if (this.mode === 'folder') await removeAt(await this.dirOf(d.id), TRASH + '/' + p);
          else await idbDel('files', d.id + '/' + TRASH + '/' + p);
        } catch (e) {
          SV.U.warn('library.purgeFiles', e);
        }
      }
    },

    // ------------------------------------------------------------ verrou (répertoire partagé)
    async lockInfo(id) {
      if (this.mode !== 'folder') return null;
      try {
        const dir = await this.dirOf(id);
        const f = await readFileAt(dir, '.lock');
        if (!f) return null;
        const L = JSON.parse(await f.text());
        if (L.session === SESSION) return null;
        if (Date.now() - Date.parse(L.t) > 30 * 60000) return null;
        return L;
      } catch (e) {
        return null;
      }
    },
    async lock(d) {
      if (this.mode !== 'folder') return;
      try {
        const dir = await this.dirOf(d.id, true, dirName(d));
        await writeFileAt(dir, '.lock', JSON.stringify({ user: this.user || 'poste', t: S.now(), session: SESSION }));
      } catch (e) {
        SV.U.warn('library.lock', e);
      }
    },
    async unlock(d) {
      if (this.mode !== 'folder' || !d) return;
      try {
        const dir = await this.dirOf(d.id);
        const f = await readFileAt(dir, '.lock');
        if (f) {
          const L = JSON.parse(await f.text());
          if (L.session === SESSION) await dir.removeEntry('.lock');
        }
      } catch (e) {
        /* nettoyage : déjà fait ou sans objet, sans conséquence */
      }
    },

    // ------------------------------------------------------------ archive portable .episcope
    async exportBundle(d, opts) {
      // v1.1.0 : anon → copie anonymisée (S.anonymize), en-têtes EDF/BDF anonymisés, vidéos laissées de côté (visages),
      // historique et corbeille exclus comme toujours (bundlePolicy) ; skipped = fichiers non inclus
      // v2.1.1 : chemins anonymisés avec le dossier (S.anonymizer) — fichiers renommés et références suivies, sinon un dérivé
      // nommé d'après l'ancien pseudonyme était introuvable après l'import (anatomie « absente ») et son nom restait dans l'archive
      const light = !!(opts && opts.light),
        anon = !!(opts && opts.anon),
        files = [],
        skipped = [],
        src = d,
        all = await this.listFiles(src);
      let pathMap = new Map();
      if (anon) {
        const A = S.anonymizer(
          d,
          all.filter(p => S.bundlePolicy(p, light))
        );
        d = A.d;
        pathMap = A.pathMap;
      }
      const meta = {
        format: 'episcope-bundle',
        schema: S.SCHEMA,
        created: S.now(),
        light,
        anon,
        by: anon ? '' : this.user || '',
        app: (window.EPISCOPE_BRAND && window.EPISCOPE_BRAND.name) || 'EpiScope',
        patient: anon ? S.subjectLabel(d) : S.displayName(d),
      };
      // 4.0.1 (retour de l'auteur sur P16) : la vignette d'une vidéo est une image tirée de la vidéo (visages) : laissée de
      // côté avec elle
      const vids = new Set(
        anon
          ? (d.gallery || [])
              .filter(g => /^video\//.test(g.mime || ''))
              .flatMap(g => [g.file, g.thumb])
              .filter(Boolean)
          : []
      );
      for (const p of all) {
        if (!S.bundlePolicy(p, light)) continue;
        if (vids.has(pathMap.get(p) || p)) {
          skipped.push(p);
          continue;
        }
        let b = await this.readFile(src, p);
        if (!b) continue;
        if (anon && /\.(edf|bdf)$/i.test(p)) b = SV.BIDS.edfAnon(new Uint8Array(await b.arrayBuffer()));
        files.push({ name: pathMap.get(p) || p, data: b });
      }
      if (anon && vids.size)
        d.gallery = d.gallery.map(g =>
          vids.has(g.file)
            ? Object.assign({}, g, { file: '', thumb: '', missing: 'vidéo non incluse (export anonymisé)' })
            : g
        );
      meta.skipped = skipped.length;
      files.unshift({ name: 'dossier.json', data: JSON.stringify(d, replacer) });
      files.unshift({ name: 'episcope.json', data: JSON.stringify(meta, null, 1) });
      return SV.Zip.write(files);
    },
    /** lit une archive .episcope ; renvoie {dossier, meta, files: Map(path → () => Promise<Uint8Array>)} sans l'importer */
    async readBundle(blob) {
      const z = await SV.Zip.read(blob);
      if (!z.has('dossier.json')) throw new Error('archive sans dossier.json : ce n’est pas un dossier EpiScope');
      const d = S.normalize(JSON.parse(await z.text('dossier.json'))),
        meta = z.has('episcope.json') ? JSON.parse(await z.text('episcope.json')) : {};
      const files = new Map();
      for (const n of z.names) if (n !== 'dossier.json' && n !== 'episcope.json') files.set(n, () => z.bytes(n));
      return { dossier: d, meta, files };
    },
    /** importe une archive dans la bibliothèque courante ; mode 'replace' | 'copy' (nouvel identifiant) */
    async importBundle(bundle, mode) {
      const d = bundle.dossier;
      if (mode === 'copy') {
        d.id = S.uid('P');
        d.patient.pseudo = d.patient.pseudo + ' (copie)';
      }
      // 4.0.0 : le code du sujet nomme ses fichiers et ses répertoires (sub-<code>) — une copie, ou un sujet dont le code est déjà
      // porté par un autre sujet de cette bibliothèque, reçoit un code neuf ; chemins des fichiers et références suivent
      if (d.subject && d.subject.label) {
        const used = await this.subjectsInUse().catch(() => []);
        if (used.some(u => u.id !== d.id && u.label === d.subject.label)) {
          const was = 'sub-' + SV.BIDS.label(d.subject.label),
            nu = await this.nextSubject(),
            now = 'sub-' + SV.BIDS.label(nu.label),
            ren = p => p.split(was).join(now),
            map = new Map();
          for (const p of SV.BIDS.takenPaths(d)) if (p.includes(was)) map.set(p, ren(p));
          SV.BIDS.repath(d, map);
          bundle = Object.assign({}, bundle, { files: new Map([...bundle.files].map(([p, g]) => [ren(p), g])) });
          d.subject = nu;
          S.log(
            d,
            'edit',
            'dossier',
            d.id,
            'code du sujet changé à l’import (code déjà pris dans cette bibliothèque)',
            this.user
          );
        }
      }
      S.log(
        d,
        'import',
        'dossier',
        d.id,
        'importé' + (bundle.meta.by ? ' (envoyé par ' + bundle.meta.by + ')' : ''),
        this.user
      );
      if (this.mode === 'folder') {
        const dir = await this.dirOf(d.id, true, dirName(d));
        try {
          await dir.removeEntry('.lock');
        } catch (e) {
          /* nettoyage : déjà fait ou sans objet, sans conséquence */
        }
      }
      // la version locale remplacée est d'abord rangée dans l'historique (motif « import »)
      if (mode !== 'copy' && (await this.exists(d.id))) {
        try {
          const loc = await this.load(d.id);
          await this.snapshot(d, JSON.stringify(loc, replacer), loc, 'import', true);
        } catch (e) {
          console.warn(e);
        }
      }
      d._base = Infinity;
      d.revision = Math.max(d.revision || 0, 0); // l'import remplace la version locale
      if (this.mode === 'folder') {
        const dir = await this.dirOf(d.id, true, dirName(d));
        await writeFileAt(dir, 'dossier.json', new Blob([JSON.stringify(d, replacer)]));
      } else await idbPut('dossiers', d.id, JSON.parse(JSON.stringify(d, replacer)));
      d._base = d.revision;
      for (const [p, get] of bundle.files) await this.writeFile(d, p, await get());
      return d;
    },
    async exists(id) {
      if (this.mode === 'folder') {
        if (!this.dirs.size) await this.list();
        return this.dirs.has(id);
      }
      return !!(await idbGet('dossiers', id));
    },
  };

  SV.Library = Library;
})((window.SV = window.SV || {}));
