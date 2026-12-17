/* EpiScope — bids.js (v1.1.0) : noms de fichiers selon BIDS (Brain Imaging Data Structure, v1.10), sans DOM, testable sous Node.
 *   Entités dans l'ordre de la spécification : sub, ses, task, acq, ce, rec, dir, run, mod, echo, space, desc ; puis _suffixe.ext.
 *   Sujet = code neutre du dossier (store.makeSubject, ex. HFAR0007) ; jamais un nom, une date de naissance ni un nom de fichier
 *   d'origine (les exports des logiciels d'acquisition portent souvent le nom du patient).
 *   Sessions : une par exploration (scalp1, seeg1, seeg2…, rang parmi les explorations du même type, par date de début) ;
 *   imagerie : le temps de l'examen (preop, postimplant, postthermo, postop, followup).
 *   Bibliothèque dans un répertoire = un jeu BIDS : sub-X/ses-Y/<type>/ (données brutes), derivatives/episcope-<domaine>/sub-X/
 *   (dérivés), sourcedata/sub-X/ (sources : identité, captures, vidéos, pièces jointes). Toutes les places : « places BIDS » plus bas. */
(function (SV) {
  'use strict';
  const ORDER = ['sub', 'ses', 'task', 'acq', 'ce', 'rec', 'dir', 'run', 'mod', 'echo', 'space', 'desc'];
  /** étiquette d'entité : lettres et chiffres seulement */
  const label = s =>
    String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]/g, '');
  const pad = (n, w) => String(Math.max(0, n | 0)).padStart(w || 2, '0');
  /** nom BIDS : ent = { sub, ses, task, …, suffix, ext } ; entités vides omises ; ext avec ou sans point */
  function name(ent) {
    const parts = [];
    for (const k of ORDER) {
      if (ent[k] == null || ent[k] === '') continue;
      const v =
        k === 'run' || k === 'echo' ? (typeof ent[k] === 'number' ? pad(ent[k]) : label(ent[k])) : label(ent[k]);
      if (v) parts.push(k + '-' + v);
    }
    if (ent.suffix) parts.push(label(ent.suffix) || ent.suffix);
    const ext = ent.ext ? (ent.ext[0] === '.' ? ent.ext : '.' + ent.ext) : '';
    return parts.join('_') + ext;
  }
  /** analyse d'un nom BIDS → { sub, ses, …, suffix, ext } (null si ce n'est pas un nom BIDS) */
  function parse(n) {
    const base = String(n || '')
        .split('/')
        .pop(),
      m = base.match(/^((?:[a-z]+-[A-Za-z0-9]+_)*)([A-Za-z0-9]+)((?:\.[A-Za-z0-9]+)*)$/);
    if (!m || !/^sub-/.test(base)) return null;
    const out = {};
    for (const kv of m[1].split('_').filter(Boolean)) {
      const i = kv.indexOf('-');
      out[kv.slice(0, i)] = kv.slice(i + 1);
    }
    out.suffix = m[2];
    out.ext = m[3];
    return out;
  }
  const isBids = n => !!parse(n);
  /** sujet du dossier : code neutre ; à défaut un repère tiré de l'identifiant interne (jamais du pseudonyme) */
  const subOf = d => label((d && d.subject && d.subject.label) || 'X' + String((d && d.id) || '').slice(-8));
  /** session d'une exploration : scalp1, seeg2… */
  function sesOf(d, ex) {
    if (!ex) return '';
    const kind =
      ex.kind === 'phase1'
        ? 'scalp'
        : ex.kind === 'seeg'
          ? 'seeg'
          : ex.context === 'ambu'
            ? 'ambu'
            : ex.context === 'postop'
              ? 'postop'
              : 'expl';
    const same = ((d && d.explorations) || [])
      .filter(e => e.kind === ex.kind && (e.context || '') === (ex.context || ''))
      .slice()
      .sort(
        (a, b) => String(a.start || '').localeCompare(String(b.start || '')) || String(a.id).localeCompare(String(b.id))
      );
    return (
      kind +
      (Math.max(
        0,
        same.findIndex(e => e.id === ex.id)
      ) +
        1)
    );
  }
  /** session d'imagerie : temps de l'examen */
  const sesOfImaging = im => label((im && im.timepoint) || 'preop');
  /** type de données d'un tracé : ieeg (SEEG, ECoG) ou eeg (scalp) */
  const datatypeOf = (ex, rec) => (rec && rec.datatype) || (ex && ex.kind === 'phase1' ? 'eeg' : 'ieeg');
  /** tâche BIDS d'un tracé : seizure (critique), interictal, sleep, stim, sinon monitoring */
  function taskOf(rec) {
    const k = rec && rec.kind;
    if (rec && rec.task) return label(rec.task);
    return k === 'ictal'
      ? 'seizure'
      : k === 'inter'
        ? 'interictal'
        : k === 'sleep'
          ? 'sleep'
          : k === 'stim'
            ? 'stim'
            : 'monitoring';
  }
  /** numéro de passage : rang du tracé parmi ceux de la même exploration et de la même tâche (ordre d'import), 1 si seul */
  function runOf(ex, rec) {
    const t = taskOf(rec),
      list = ((ex && ex.recordings) || []).filter(r => taskOf(r) === t);
    const i = list.findIndex(r => r.id === rec.id);
    if (i >= 0) return i + 1;
    // nouveau tracé : après le plus grand run déjà porté par un nom de fichier (un tracé mis à la corbeille ne libère pas son numéro)
    let mx = list.length;
    for (const r of list)
      for (const p of Object.values(r.files || {})) {
        const e = parse(p);
        if (e && e.task === t && +e.run > mx) mx = +e.run;
      }
    return mx + 1;
  }
  /** fichiers d'un tracé : clé interne (edf, bdf, vhdr, vmrk, eeg, channels, events, json) → { suffixe, extension } */
  function recPart(key, dt, origName) {
    const ext = (String(origName || '').match(/\.([A-Za-z0-9]+)$/) || [, ''])[1].toLowerCase();
    if (key === 'edf') return { suffix: dt, ext: ext === 'bdf' ? '.bdf' : '.edf' };
    if (key === 'vhdr' || key === 'vmrk' || key === 'eeg') return { suffix: dt, ext: '.' + key };
    if (key === 'channels') return { suffix: 'channels', ext: '.tsv' };
    if (key === 'events') return { suffix: 'events', ext: '.tsv' };
    if (key === 'json') return { suffix: dt, ext: '.json' };
    return { suffix: dt, ext: ext ? '.' + ext : '' };
  }
  /** base des noms d'un tracé (sans suffixe) */
  const recEntities = (d, ex, rec) => ({ sub: subOf(d), ses: sesOf(d, ex), task: taskOf(rec), run: runOf(ex, rec) });
  /** chemin d'un fichier de tracé dans le répertoire du patient (= sub-<code>) : ses-<session>/<ieeg|eeg>/<nom BIDS> ;
   *  les caches de calcul (fp_*.bin…) restent dans ieeg/<id du tracé>/, hors arborescence brute */
  function recPath(d, ex, rec, key, origName) {
    const dt = datatypeOf(ex, rec),
      p = recPart(key, dt, origName),
      e = recEntities(d, ex, rec);
    return `ses-${e.ses}/${dt}/` + name(Object.assign(e, p));
  }
  /** titre lisible sans nom de fichier d'origine : « Crise · 02/03/2026 22:03 · run 01 » */
  function recTitle(rec, run) {
    const T =
      { seizure: 'Crise', interictal: 'Intercritique', sleep: 'Sommeil', stim: 'Stimulation', monitoring: 'Tracé' }[
        taskOf(rec)
      ] || 'Tracé';
    const md = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rec.startDate || ''),
      mt = /^(\d{1,2})[:.](\d{2})/.exec(String(rec.startTime || '').trim());
    const dmy = md ? `${md[3]}/${md[2]}/${md[1]}` : String(rec.startDate || '').replace(/\./g, '/'),
      hm = mt ? mt[1].padStart(2, '0') + ':' + mt[2] : '';
    return [T, [dmy, hm].filter(Boolean).join(' '), run ? 'run ' + pad(run) : ''].filter(Boolean).join(' · ');
  }
  /** BrainVision : les en-têtes citent leurs fichiers compagnons ; noms réécrits octet par octet (latin-1 conservé) */
  function vhdrRename(bytes, dataFile, markerFile) {
    let s = '';
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    if (dataFile) s = s.replace(/^(DataFile\s*=).*$/im, '$1' + dataFile);
    if (markerFile) s = s.replace(/^(MarkerFile\s*=).*$/im, '$1' + markerFile);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
    return out;
  }
  /** EDF / BDF : en-tête anonymisé pour un partage (copie) — champ patient (octets 8–88) → « X X X X » ; champ
   *  enregistrement (88–168) : « Startdate jj-MMM-aaaa » gardé (EDF+), le reste → « X X X » ; signal inchangé */
  function edfAnon(bytes) {
    const u = new Uint8Array(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    if (u.length < 256) return u;
    const out = u.slice(0),
      put = (off, len, s) => {
        for (let i = 0; i < len; i++) out[off + i] = i < s.length ? s.charCodeAt(i) & 127 : 32;
      };
    const rec = String.fromCharCode.apply(null, u.subarray(88, 168)),
      sd = /^Startdate\s+(\S+)/.exec(rec);
    put(8, 80, 'X X X X');
    put(88, 80, sd ? `Startdate ${sd[1]} X X X` : 'X');
    return out;
  }
  /** plan de renommage d'un dossier : fichiers de tracés aux noms d'origine → noms BIDS ; titres et libellés tirés des noms
   *  de fichiers d'origine → titres neutres. Rien n'est fait ici ; library/interface appliquent (voir bids_ui.js). */
  function renamePlan(d) {
    const files = [],
      titles = [];
    for (const ex of (d && d.explorations) || [])
      for (const rec of ex.recordings || []) {
        const run = runOf(ex, rec),
          names = {};
        for (const [k, p] of Object.entries(rec.files || {})) {
          if (!p) continue;
          const to = recPath(d, ex, rec, k, p);
          names[k] = to.split('/').pop();
          if (to !== p) files.push({ recId: rec.id, key: k, from: p, to });
        }
        if (files.some(f => f.recId === rec.id) && !rec.titleSet)
          titles.push({ kind: 'recording', id: rec.id, from: rec.title || '', to: recTitle(rec, run) });
        if (rec.files && rec.files.vhdr && files.some(f => f.recId === rec.id))
          files
            .filter(f => f.recId === rec.id && f.key === 'vhdr')
            .forEach(f => {
              f.rewrite = { dataFile: names.eeg, markerFile: names.vmrk };
            });
        if (rec.files && rec.files.vmrk && files.some(f => f.recId === rec.id))
          files
            .filter(f => f.recId === rec.id && f.key === 'vmrk')
            .forEach(f => {
              f.rewrite = { dataFile: names.eeg };
            });
      }
    for (const im of (d && d.imaging) || [])
      if (/\.(nii|nii\.gz|img|hdr)$/i.test(im.label || '') || /\.(nii|nii\.gz)$/i.test(im.source || ''))
        titles.push({ kind: 'imaging', id: im.id, from: im.label || '', to: imagingLabel(im) });
    return { files, titles, n: files.length + titles.length };
  }
  /** applique les titres neutres d'un plan : tracés, images, et toutes les reprises de l'ancien titre (noms et sources des jeux
   *  d'analyses — y compris ceux de l'espace de travail ouvert, extraQuant —, captures, libellés des résultats, journal) ; renvoie le nombre de textes modifiés */
  function applyTitles(d, titles, extraQuant) {
    let n = 0;
    const subs = [];
    for (const t of titles || []) {
      const obj =
        t.kind === 'imaging'
          ? (d.imaging || []).find(x => x.id === t.id)
          : [].concat(...(d.explorations || []).map(e => e.recordings || [])).find(x => x.id === t.id);
      if (!obj) continue;
      if (t.kind === 'imaging') {
        obj.label = t.to;
        if (obj.source === t.from || /\.(nii|nii\.gz)$/i.test(obj.source || '')) obj.source = 'NIfTI';
      } else obj.title = t.to;
      n++;
      if (t.from && t.from.length >= 3 && t.from !== t.to) subs.push([t.from, t.to]);
    }
    const fix = (o, k) => {
      if (!o || typeof o[k] !== 'string') return;
      let v = o[k];
      for (const [a, b] of subs) v = v.split(a).join(b);
      if (v !== o[k]) {
        o[k] = v;
        n++;
      }
    };
    if (subs.length) {
      for (const q of [].concat(...(d.explorations || []).map(ex => ex.quant || []), extraQuant || [])) {
        fix(q, 'name');
        fix(q, 'source');
      }
      for (const g of d.gallery || []) {
        fix(g, 'title');
        fix(g, 'caption');
      }
      for (const j of d.journal || []) fix(j, 'text');
      for (const r of d.results || []) {
        fix(r, 'name');
        fix(r, 'label');
        for (const i of r.inputs || []) fix(i, 'title');
      }
    }
    return n;
  }
  /** libellé neutre d'une image : « T1 · preop · 2025-01-10 » */
  const imagingLabel = im =>
    [String(im.modalityName || '').trim() || im.modality || 'image', im.timepoint || '', im.date || '']
      .filter(Boolean)
      .join(' · ');
  /** chemin BIDS cible d'une image (disposition BIDS, étape suivante) */
  function imagingPath(d, im, run) {
    const suf =
      { T1: 'T1w', T1c: 'T1w', T2: 'T2w', FLAIR: 'FLAIR', CT: 'CT', PET: 'pet', SPECT: 'spect' }[im.modality] ||
      'unknown';
    const dt = im.modality === 'PET' ? 'pet' : 'anat',
      ce = im.modality === 'T1c' ? 'gadolinium' : '';
    return (
      `sub-${subOf(d)}/ses-${sesOfImaging(im)}/${dt}/` +
      name({ sub: subOf(d), ses: sesOfImaging(im), ce, run: run || '', suffix: suf, ext: '.nii.gz' })
    );
  }
  /* ---------------------------------------------------------------- places BIDS de tous les fichiers d'un sujet (4.0.0)
   * Un seul endroit décide où va chaque fichier et comment il s'appelle. Les chemins que le dossier garde sont ceux « du sujet » :
   * le niveau sub-<code> est ajouté sur le disque par diskPath (bibliothèque dans un répertoire = un jeu BIDS) :
   *
   *   données brutes       ses-<session>/<ieeg|eeg|anat|pet>/sub-X_ses-…          → <racine>/sub-X/ses-<session>/…
   *   dérivés              derivatives/episcope-<domaine>/…                      → <racine>/derivatives/episcope-<domaine>/sub-X/…
   *   sources              sourcedata/<sorte>/…                                  → <racine>/sourcedata/sub-X/<sorte>/…
   *
   *   image d'origine      ses-<temps>/anat|pet/sub-X_ses-<temps>[_ce-gadolinium][_run-NN]_<T1w|T2w|FLAIR|CT|pet|spect>.nii.gz
   *   image dérivée        derivatives/episcope-anat/ses-<temps>/anat/sub-X_ses-<temps>[_run-NN]_desc-<sorte>_<suffixe|mask>.nii.gz
   *   carte d'asymétrie    même nom, desc-<sorte>ai
   *   transformation fine  même nom sans suffixe + _from-<modalité>_to-T1w_mode-elastix_xfm.json.gz
   *   anatomie             derivatives/episcope-anat/anat/sub-X[_run-NN]_desc-aparcaseg_dseg.nii.gz, _atlas-VEP_dseg…, _hemi-L_pial.surf.gii…
   *   MNI fin              derivatives/episcope-anat/anat/sub-X_from-T1w_to-<gabarit>_mode-elastix_xfm.json.gz
   *   segmentation importée sourcedata/segmentation/sub-X[_run-NN]_desc-<sorte>_dseg.nii.gz
   *   modèle de tête       derivatives/episcope-anat/headmodel/sub-X_desc-<empreinte>_leadfield.bin
   *   capture, vidéo       sourcedata/photo|video/sub-X[_ses-<session>][_acq-<sorte>][_run-NN][_desc-<type>]_photo|video.<ext>
   *                        vignette d'une vidéo : même nom, desc-…thumbnail, _photo.jpg
   *   pièce jointe         sourcedata/documents/sub-X[_ses-<session>]_acq-<sorte>[_run-NN]_document.<ext>
   *   calcul d'un tracé    derivatives/episcope-ieeg|eeg/ses-<session>/<ieeg|eeg>/sub-X_ses-…_task-…_run-NN_desc-<méthode><montage>_<sortie>.<ext>
   *   instantané du staff  derivatives/episcope-clinical/staff/sub-X_staff-AAAAMMJJ_desc-<heure>_snapshot.json.gz
   *
   * Le nom ne porte que le code du sujet et des étiquettes lisibles (session, sorte, numéro), jamais un nom de fichier d'origine ni
   * un identifiant interne. `taken` = chemins déjà pris (takenPaths) : un deuxième fichier de même nom reçoit run-02, run-03…
   * dataPlan(d, extra) dit ce qui est encore à l'ancienne place et où cela va ; repath(d, map) reporte les nouveaux chemins dans
   * tout le dossier. Rien n'est écrit ici : library.js déplace (Library.bidsTidy).                                            */
  const SUF = { T1: 'T1w', T1c: 'T1w', T2: 'T2w', FLAIR: 'FLAIR', CT: 'CT', PET: 'pet', SPECT: 'spect' };
  const idLabel = id => label(String(id || '')).slice(-10);
  const ROOT_RE = /^(derivatives\/episcope-[a-z0-9-]+|sourcedata)\/(.+)$/;
  /** chemin sur le disque, relatif à la racine de la bibliothèque, d'un chemin du sujet rangé hors de son répertoire ; null pour un
   *  chemin qui reste dans le répertoire du sujet (données brutes ses-…, fichiers propres à EpiScope, anciennes places) */
  function diskPath(sub, p) {
    const m = ROOT_RE.exec(String(p || ''));
    return m ? `${m[1]}/sub-${label(sub)}/${m[2]}` : null;
  }
  const atRoot = p => ROOT_RE.test(String(p || ''));
  /** premier nom libre : build(run) avec run = '' puis 2, 3… */
  function free(build, taken) {
    for (let k = 1; k < 1000; k++) {
      const p = build(k > 1 ? k : '');
      if (!taken || !taken.has(p)) return p;
    }
    return build(String(Date.now()).slice(-6));
  }
  /** tous les chemins de fichiers cités par le dossier (chaînes « dossier/…/nom.ext ») */
  function takenPaths(d) {
    const out = new Set(),
      seen = new Set(),
      walk = (x, depth) => {
        if (x == null || depth > 12) return;
        if (typeof x === 'string') {
          if (/^[\w.-]+(\/[\w.+-]+)+\.[A-Za-z0-9]+(\.gz)?$/.test(x)) out.add(x);
        } else if (typeof x === 'object' && !seen.has(x)) {
          seen.add(x);
          for (const v of Array.isArray(x) ? x : Object.values(x)) walk(v, depth + 1);
        }
      };
    walk(d, 0);
    return out;
  }
  function imageFile(d, im, taken) {
    const sub = subOf(d),
      ses = sesOfImaging(im),
      suf = SUF[im.modality] || 'unknown',
      D = im.derived;
    if (D)
      return free(
        run =>
          `derivatives/episcope-anat/ses-${ses}/anat/` +
          name({
            sub,
            ses,
            run,
            desc: label(String(D.kind || '')) || 'derived',
            suffix: D.mask ? 'mask' : suf,
            ext: '.nii.gz',
          }),
        taken
      );
    const dt = im.modality === 'PET' ? 'pet' : 'anat',
      ce = im.modality === 'T1c' ? 'gadolinium' : '';
    return free(run => `ses-${ses}/${dt}/` + name({ sub, ses, ce, run, suffix: suf, ext: '.nii.gz' }), taken);
  }
  /** carte d'asymétrie rangée à côté de l'image dérivée qu'elle accompagne */
  const asymFile = file => String(file || '').replace(/_desc-([A-Za-z0-9]+)_/, '_desc-$1ai_');
  /** transformation (recalage fin) rangée à côté de l'image recalée */
  const xfmFile = (file, from) =>
    String(file || '').replace(/_[A-Za-z0-9]+\.nii(\.gz)?$/, '') +
    `_from-${label(SUF[from] || from) || 'image'}_to-T1w_mode-elastix_xfm.json.gz`;
  /** début des noms d'une anatomie (S.anatomyFiles ajoute run et suffixes) */
  const anatBase = d => `derivatives/episcope-anat/anat/sub-${subOf(d)}`;
  const mniXfmFile = (d, space) =>
    `${anatBase(d)}_from-T1w_to-${label(space) || 'MNI152NLin2009bAsym'}_mode-elastix_xfm.json.gz`;
  /** fichier d'une segmentation faite ailleurs, gardé tel quel sous un nom neutre */
  function segImportFile(d, kind, origName, taken) {
    const ext = (String(origName || '').match(/(\.nii\.gz|\.nii|\.mgz|\.mgh|\.gz)$/i) || ['.nii.gz'])[0].toLowerCase();
    return free(
      run =>
        'sourcedata/segmentation/' + name({ sub: subOf(d), run, desc: label(kind) || 'import', suffix: 'dseg', ext }),
      taken
    );
  }
  /** gain de l'imagerie de source (cache : même tête, mêmes électrodes, mêmes sources → même empreinte) */
  const leadFile = (d, hash) =>
    'derivatives/episcope-anat/headmodel/' +
    name({ sub: subOf(d), desc: label(hash) || 'x', suffix: 'leadfield', ext: '.bin' });
  const VIDEO_RE = /\.(mp4|webm|mov|m4v|ogv|mkv|avi|wmv|mpg|mpeg|flv|3gp|mts|m2ts|ts)$/i;
  const exOf = (d, id) => (id && ((d && d.explorations) || []).find(e => e.id === id)) || null;
  function mediaFile(d, g, key, ext, taken) {
    const sub = subOf(d),
      from = String((g && g[key === 'thumb' ? 'thumb' : 'file']) || ''),
      e = ext || (from.match(/\.[A-Za-z0-9]+$/) || ['.png'])[0],
      isVid = VIDEO_RE.test(e) || /^video\//.test((g && g.mime) || ''),
      video = key !== 'thumb' && isVid,
      ses = sesOf(d, exOf(d, g && g.explorationId)),
      acq = isVid ? '' : label((g && g.modality) || ''),
      kind = label((g && g.kind) || '');
    if (key === 'thumb') {
      // vignette : le nom de la vidéo (ou de l'image) qu'elle accompagne, desc-…thumbnail
      const parent = String((g && g.file) || '');
      const e0 = parse(parent);
      if (e0 && /^sourcedata\/(photo|video)\//.test(parent))
        return (
          parent.replace(/[^/]+$/, '') +
          name(Object.assign({}, e0, { desc: (e0.desc || '') + 'thumbnail', suffix: 'photo', ext: '.jpg' }))
        );
    }
    const dir = video || (key === 'thumb' && isVid) ? 'video' : 'photo';
    const own = new Set(taken || []);
    if (g) own.delete(g[key === 'thumb' ? 'thumb' : 'file']);
    return free(
      run =>
        `sourcedata/${dir}/` +
        name({
          sub,
          ses,
          acq,
          run,
          desc: kind + (key === 'thumb' ? 'thumbnail' : ''),
          suffix: video ? 'video' : 'photo',
          ext: key === 'thumb' ? '.jpg' : e,
        }),
      own
    );
  }
  /** pièce jointe : compte rendu d'un bilan, schéma prévu… ; o = { explorationId, kind, ext } */
  function docFile(d, o, taken) {
    o = o || {};
    const ext =
      '.' +
      (String(o.ext || 'bin')
        .replace(/^\./, '')
        .toLowerCase() || 'bin');
    return free(
      run =>
        'sourcedata/documents/' +
        name({
          sub: subOf(d),
          ses: sesOf(d, exOf(d, o.explorationId)),
          acq: label(o.kind) || 'document',
          run,
          suffix: 'document',
          ext,
        }),
      taken
    );
  }
  const CACHE_OUT = { fp: 'fingerprint', em: 'epileptogenicity', h2: 'connectivity', hfo: 'hfo', er: 'energyratio' };
  /** fichier de calcul gardé à côté d'un tracé (rapport d'énergie, empreinte, EM, h², HFO), par montage */
  function recCacheFile(d, rec, method, montage, ext) {
    const ex = ((d && d.explorations) || []).find(e => (e.recordings || []).some(r => r === rec || r.id === rec.id));
    const dt = datatypeOf(ex, rec),
      e = recEntities(d, ex, rec),
      mont = label(String(montage || 'bipolar').replace(/^ref[:_]/, 'ref'));
    return (
      `derivatives/episcope-${dt}/ses-${e.ses}/${dt}/` +
      name(
        Object.assign(e, {
          desc: label(method) + mont,
          suffix: CACHE_OUT[method] || label(method) || 'cache',
          ext: '.' + String(ext || 'bin').replace(/^\./, ''),
        })
      )
    );
  }
  /** instantané d'un staff ; date = AAAA-MM-JJ de la réunion, at = horodatage ISO de l'instantané */
  function staffSnapFile(d, date, at) {
    const day =
        String(date || '')
          .replace(/[^0-9]/g, '')
          .slice(0, 8) || 'sansdate',
      hm =
        String(at || '')
          .replace(/[^0-9]/g, '')
          .slice(8, 14) || '0';
    return `derivatives/episcope-clinical/staff/sub-${subOf(d)}_staff-${day}_desc-${hm}_snapshot.json.gz`;
  }
  /** ce qui n'est pas encore à sa place BIDS : { files: [{ kind, from, to }], n } ; extra = fichiers présents (Library.listFiles),
   *  pour ceux que le dossier ne cite pas (segmentations importées, modèles de tête, exports de volumes). Les tracés encore sous
   *  leur nom d'origine sont dans renamePlan. */
  function dataPlan(d, extra) {
    const files = [],
      taken = takenPaths(d),
      seen = new Set(),
      put = (kind, from, to) => {
        if (!from || !to || from === to || seen.has(from)) return;
        seen.add(from);
        taken.add(to);
        files.push({ kind, from, to });
      };
    for (const p of extra || []) taken.add(p);
    const newOf = new Map(); // ancien chemin d'une image → nouveau (pour ses compagnons)
    for (const im of (d && d.imaging) || []) {
      const f = String(im.file || '');
      if (/^(imaging\/|derivatives\/(anat\/ses-|vol\/))/.test(f)) {
        const own = new Set(taken);
        own.delete(f);
        const to = imageFile(d, im, own);
        put('imaging', f, to);
        newOf.set(im.id, to);
      } else newOf.set(im.id, f);
      const D = im.derived || {};
      if (/^imaging\//.test(D.aiFile || '')) put('imaging', D.aiFile, asymFile(newOf.get(im.id)));
    }
    const byId = new Map(((d && d.imaging) || []).map(im => [im.id, im]));
    for (const g of (d && d.gallery) || []) {
      const legacy = p => /^(gallery\/|sourcedata\/(captures|video)\/)/.test(String(p || ''));
      let file = g.file;
      if (legacy(g.file)) {
        file = mediaFile(d, g, 'file', null, taken);
        put('gallery', g.file, file);
      }
      if (legacy(g.thumb)) put('gallery', g.thumb, mediaFile(d, Object.assign({}, g, { file }), 'thumb', null, taken));
    }
    for (const x of (d && d.exams) || [])
      for (const a of x.attachments || [])
        if (/^attachments\//.test(a.file || ''))
          put(
            'document',
            a.file,
            docFile(d, { explorationId: x.explorationId, kind: x.kind, ext: a.file.split('.').pop() }, taken)
          );
    for (const ex of (d && d.explorations) || []) {
      for (const a of ex.planDocs || [])
        if (/^attachments\//.test(a.file || ''))
          put(
            'document',
            a.file,
            docFile(d, { explorationId: ex.id, kind: 'implantplan', ext: a.file.split('.').pop() }, taken)
          );
      for (const rec of ex.recordings || []) {
        const pre = `ieeg/${rec.id}/`;
        for (const p of taken)
          if (p.startsWith(pre)) {
            const m = /^([a-z0-9]+)_(.+)\.([A-Za-z0-9.]+)$/.exec(p.slice(pre.length));
            if (m) put('cache', p, recCacheFile(d, rec, m[1], m[2], m[3]));
          }
      }
    }
    for (const m of (d && d.meetings) || [])
      for (const sn of m.snapshots || [])
        if (/^staff\//.test(sn.file || '')) put('staff', sn.file, staffSnapFile(d, m.date, sn.at || sn.date));
    for (const p of [...taken]) {
      let m;
      if ((m = /^derivatives\/coreg\/([^_/]+)_mode-elastix_xfm\.json\.gz$/.exec(p))) {
        const im = byId.get(m[1]);
        if (im)
          put(
            'imaging',
            p,
            xfmFile(newOf.get(im.id), (byId.get(im.coreg && im.coreg.refId) || {}).modality || im.modality)
          );
      } else if ((m = /^derivatives\/anat\/(sub-[^/]+)$/.exec(p)))
        put('anatomy', p, 'derivatives/episcope-anat/anat/' + m[1]);
      else if (/^derivatives\/anat\/import\/[^/]+$/.test(p)) put('anatomy', p, segImportFile(d, 'import', p, taken));
      else if ((m = /^derivatives\/esi\/lead_([0-9a-f]+)\.bin$/.exec(p))) put('cache', p, leadFile(d, m[1]));
      else if ((m = /^derivatives\/vol\/([^_/]+)_.*\.surf\.gii$/.exec(p))) {
        const f = newOf.get(m[1]);
        put(
          'imaging',
          p,
          f ? f.replace(/\.nii(\.gz)?$/, '.surf.gii') : `${anatBase(d)}_desc-${idLabel(m[1])}_mask.surf.gii`
        );
      } else if ((m = /^staff\/([^/]+)\/([^/]+)\.json(\.gz)?$/.exec(p))) {
        const mt = ((d && d.meetings) || []).find(x => x.id === m[1]);
        put('staff', p, staffSnapFile(d, mt && mt.date, m[2]));
      }
    }
    return { files, n: files.length };
  }
  /** remplace, dans tout le dossier, chaque chaîne égale à un ancien chemin par le nouveau → nombre de remplacements */
  function repath(d, map) {
    let n = 0;
    const seen = new Set(),
      walk = x => {
        if (!x || typeof x !== 'object' || seen.has(x)) return;
        seen.add(x);
        const keys = Array.isArray(x) ? x.keys() : Object.keys(x);
        for (const k of keys) {
          const v = x[k];
          if (typeof v === 'string') {
            if (map.has(v)) {
              x[k] = map.get(v);
              n++;
            }
          } else walk(v);
        }
      };
    walk(d);
    return n;
  }
  SV.BIDS = {
    VERSION: '1.10.0',
    ORDER,
    imageFile,
    mediaFile,
    dataPlan,
    diskPath,
    atRoot,
    takenPaths,
    asymFile,
    xfmFile,
    anatBase,
    mniXfmFile,
    segImportFile,
    leadFile,
    docFile,
    recCacheFile,
    staffSnapFile,
    repath,
    label,
    name,
    parse,
    isBids,
    subOf,
    sesOf,
    sesOfImaging,
    datatypeOf,
    taskOf,
    runOf,
    recPart,
    recEntities,
    recPath,
    recTitle,
    vhdrRename,
    edfAnon,
    renamePlan,
    applyTitles,
    imagingLabel,
    imagingPath,
  };
})(typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {}));
