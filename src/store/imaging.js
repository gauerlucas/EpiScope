/* EpiScope — store/imaging.js : imagerie : versions de recalage, référence et ré-expression, volumes, passage vers le MNI.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { V, addImaging, byId, log, now, refImaging, today, uid } = S;
  const { isP3, fwd } = K;
  const discard = fwd('discard'),
    expressAnatomy = fwd('expressAnatomy'),
    remove = fwd('remove'); // autres parties, liées à l’appel

  // ================================================================ v3.6.0 — résultats lourds gardés : versions, validation
  /* Un calcul lourd (recalage, MNI, cavité, volume) est fait une fois et gardé : versions conservées, une version « active »
   * (celle qu'utilisent coupes, cavité, TEP corrigée…), changement de version sans recalcul, suppression d'une version seule
   * (corbeille), état « validé ».
   *   - recalage d'une image : im.regs = versions rigides (« rapide ») [{ id, T, refId, method, date, quality, …, validated }],
   *     im.coreg = la version rigide en service (compatibilité : tout le code lit im.coreg) ; les recalages fins elastix sont
   *     des images dérivées (derived.kind 'finereg', rééchantillonnées sur la référence) ; im.regActive = 'r:<id>' | 'd:<id>' ;
   *   - changer de référence garde les recalages : im.coreg reprend la version faite sur la nouvelle référence, s'il y en a une ;
   *   - volumes (cavité, ROI, résection prévue, masque d'exclusion) : images dérivées masques (derived.mask), sur la grille de
   *     la référence (ou de l'image source), dans derivatives/ ; derived.kind = VOLUME_KINDS. */
  const VOLUME_KINDS = {
    cavity: 'cavité de résection',
    roi: 'région d’intérêt',
    resection: 'résection prévue',
    exclude: 'masque d’exclusion',
  };
  function normalizeRegs(im) {
    if (!im || im.derived) return im;
    if (!Array.isArray(im.regs)) im.regs = [];
    if (im.coreg && im.coreg.T) {
      if (!im.coreg.id) im.coreg.id = uid('G');
      const k = im.regs.findIndex(r => r.id === im.coreg.id);
      if (k < 0) im.regs.push(im.coreg);
      else if (im.regs[k] !== im.coreg) im.regs[k] = im.coreg;
    }
    if (im.regActive && !/^[rd]:/.test(im.regActive)) delete im.regActive;
    if (!im.regActive && im.coreg && im.coreg.id) im.regActive = 'r:' + im.coreg.id;
    return im;
  }
  /** nouvelle version rigide (ou par repères) : gardée avec les précédentes, devient la version en service */
  function addRegVersion(d, im, coreg) {
    normalizeRegs(im);
    const g = Object.assign({ id: uid('G'), date: now(), validated: false }, coreg);
    if (!g.id) g.id = uid('G');
    im.regs.push(g);
    im.coreg = g;
    im.regActive = 'r:' + g.id;
    return g;
  }
  /** retour du 15 déc. — images de la même séance d'IRM (même date, même examen : IRM, pas scanner ni TEP) déjà recalées
   *  rigidement sur la référence actuelle : leur transformation vaut pour `im` (même repère du scanner), sans nouveau calcul.
   *  Utile pour une séquence difficile à recaler (SWI, diffusion) acquise avec un T1 facile. */
  const MR = new Set(['T1', 'T1c', 'T2', 'FLAIR', 'other']);
  function sessionRegSources(d, im) {
    const ref = refImaging(d),
      day = String((im && im.date) || '').slice(0, 10);
    if (!im || im.derived || im.ref || !day || !MR.has(im.modality) || !ref) return [];
    return (d.imaging || []).filter(
      x =>
        x !== im &&
        !x.derived &&
        !x.ref &&
        MR.has(x.modality) &&
        String(x.date || '').slice(0, 10) === day &&
        x.coreg &&
        x.coreg.T &&
        (!x.coreg.refId || x.coreg.refId === ref.id) &&
        !x.coreg.session
    );
  }
  /** nouvelle version rigide de `im` reprise de celle en service de `src` (même séance) ; elle passe en service */
  function reuseSessionReg(d, im, src) {
    if (!sessionRegSources(d, im).includes(src)) return null;
    const ref = refImaging(d);
    return addRegVersion(d, im, {
      T: Array.from(src.coreg.T),
      refId: ref.id,
      method: 'transformation reprise d’une image de la même séance',
      text: `même séance que ${src.modalityName || src.modality} (recalage repris, non recalculé)`,
      session: src.id,
      validated: false,
    });
  }
  const fineOf = (d, im) =>
    (d.imaging || []).filter(x => x.derived && x.derived.kind === 'finereg' && x.derived.from === im.id);
  /** versions de recalage d'une image : rigides sur la référence actuelle d'abord, puis fins ; { key, kind, label, obj, active, validated, ref } */
  function regVersions(d, im) {
    if (!im || im.derived) return [];
    normalizeRegs(im);
    const ref = refImaging(d),
      act = activeRegKey(d, im),
      out = [];
    const rig = im.regs
      .filter(r => r && r.T)
      .slice()
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    for (const r of rig)
      out.push({
        key: 'r:' + r.id,
        kind: 'rigid',
        label: r.session
          ? 'recalée (même séance)'
          : r.composed
            ? 'recalée (composée)'
            : r.manual
              ? 'recalée (repères)'
              : 'recalée (rapide)',
        obj: r,
        validated: !!r.validated,
        ref: !ref || !r.refId || r.refId === ref.id,
        active: act === 'r:' + r.id,
        date: r.date || '',
      });
    for (const x of fineOf(d, im))
      out.push({
        key: 'd:' + x.id,
        kind: 'fine',
        label: 'recalée (précise)',
        obj: x,
        validated: !!x.derived.validated,
        ref: true,
        active: act === 'd:' + x.id,
        date: x.derived.date || '',
      });
    return out;
  }
  /** clé de la version en service : celle choisie si elle existe encore, sinon la rigide en service */
  function activeRegKey(d, im) {
    if (!im || im.derived) return null;
    const k = im.regActive;
    if (k && k.startsWith('d:') && (d.imaging || []).some(x => x.id === k.slice(2))) return k;
    if (k && k.startsWith('r:') && (im.regs || []).some(r => r.id === k.slice(2) && r.T)) return k;
    if (im.coreg && im.coreg.id) return 'r:' + im.coreg.id;
    // plus de rigide (la rapide retirée après un recalage fin) : la version précise la plus récente, validée de préférence
    const F = fineOf(d, im)
      .slice()
      .sort(
        (a, b) =>
          !!b.derived.validated - !!a.derived.validated ||
          String(b.derived.date || '').localeCompare(String(a.derived.date || ''))
      );
    return F.length ? 'd:' + F[0].id : null;
  }
  /** image recalée sur la référence (rigide en service, ou version précise) ; la référence l'est d'office */
  function isRegistered(d, im) {
    if (!im) return false;
    if (im === refImaging(d) || (im.coreg && im.coreg.T)) return true;
    const k = activeRegKey(d, im);
    return !!(k && k.startsWith('d:'));
  }
  /** image à utiliser en aval (coupes, cavité, TEP corrigée, export) : la recalée fine si elle est en service, sinon l'image */
  function activeRegImage(d, im) {
    const k = activeRegKey(d, im);
    return k && k.startsWith('d:') ? byId(d.imaging, k.slice(2)) || im : im;
  }
  function setRegActive(d, im, key) {
    const v = regVersions(d, im).find(x => x.key === key);
    if (!v) return false;
    im.regActive = key;
    if (v.kind === 'rigid') im.coreg = v.obj;
    log(d, 'edit', 'imaging', im.id, 'recalage en service : ' + v.label);
    return true;
  }
  /** retire une version (corbeille) ; la version en service passe à la plus récente qui reste */
  function dropRegVersion(d, im, key) {
    const v = regVersions(d, im).find(x => x.key === key);
    if (!v) return false;
    if (v.kind === 'fine') remove(d, 'imaging', v.obj.id);
    else {
      discard(d, {
        kind: 'recalage',
        label: (im.label || im.modality) + ' · ' + v.label,
        list: 'imaging',
        id: im.id,
        field: 'regs',
        item: v.obj,
      });
      if (im.coreg === v.obj) {
        const ref = refImaging(d),
          rest = (im.regs || []).filter(r => r.T && (!ref || !r.refId || r.refId === ref.id));
        im.coreg = rest.length ? rest[rest.length - 1] : null;
      }
    }
    if (im.regActive === key) {
      delete im.regActive;
      normalizeRegs(im);
    }
    return true;
  }
  /** état « validé » d'un résultat lourd (version de recalage, volume, MNI) : { validated, validatedAt, validatedBy } */
  function setValidated(o, v, by) {
    if (!o) return o;
    o.validated = !!v;
    if (v) {
      o.validatedAt = now();
      o.validatedBy = by || '';
    } else {
      delete o.validatedAt;
      delete o.validatedBy;
    }
    return o;
  }
  function validateReg(d, im, key, v, by) {
    const x = regVersions(d, im).find(y => y.key === key);
    if (!x) return false;
    setValidated(x.kind === 'fine' ? x.obj.derived : x.obj, v, by);
    log(d, 'edit', 'imaging', im.id, `${x.label} ${v ? 'validée' : 'non validée'}`);
    return true;
  }
  /** nouvelle image de référence : les recalages des autres images sont gardés ; im.coreg reprend la dernière version faite sur
   *  la nouvelle référence (ou rien) */
  function setReference(d, im, o) {
    const old = refImaging(d),
      M4 = SV.Mat4;
    let map = null,
      composed = 0,
      moved = null;
    // ligne v4, lot 5d : un recalage d'avant, sans référence notée, a été fait sur la référence d'alors — on le note avant de changer
    if (old && old !== im) {
      for (const x of d.imaging) {
        if (x.derived) continue;
        normalizeRegs(x);
        for (const r of x.regs || []) if (r && r.T && !r.refId) r.refId = old.id;
      }
      map = referenceMap(d, old, im);
      stampFrames(d, old);
    }
    for (const x of d.imaging) x.ref = false;
    im.ref = true;
    for (const x of d.imaging) {
      if (x === im || x.derived) continue;
      normalizeRegs(x);
      const R = (x.regs || []).filter(r => r.T && r.refId === im.id);
      x.coreg = R.length ? R[R.length - 1] : null;
      x.regActive = x.coreg ? 'r:' + x.coreg.id : undefined;
      if (!x.regActive) delete x.regActive;
    }
    // les autres images restent recalées : leur recalage sur l'ancienne référence, composé avec le passage ancienne → nouvelle
    // (algèbre rigide, exacte) ; l'ancienne référence elle-même reçoit ce passage. Versions « composées », à vérifier.
    if (map && M4)
      for (const x of d.imaging) {
        if (x === im || x.derived || x.coreg) continue;
        const T =
          x === old
            ? M4.from(map.M)
            : (() => {
                const r = regOn(x, old.id);
                return r ? M4.mul(M4.from(map.M), M4.from(r.T)) : null;
              })();
        if (!T) continue;
        addRegVersion(d, x, {
          T: Array.from(T).map(v => Math.round(v * 1e6) / 1e6),
          refId: im.id,
          composed: true,
          from: old.id,
        });
        composed++;
      }
    // lot 5e : ce que le dossier exprime dans le monde de l'ancienne référence la suit (positions, anatomie, images dérivées)
    if (map && M4 && !(o && o.reexpress === false)) moved = reexpress(d, old, im, map);
    log(
      d,
      'edit',
      'imaging',
      im.id,
      'image de référence' +
        (composed ? ` · ${composed} recalage${composed > 1 ? 's' : ''} composé${composed > 1 ? 's' : ''}` : '') +
        (moved && moved.text ? ' · ré-exprimé : ' + moved.text : '')
    );
    return { from: old && old !== im ? old.id : null, map: !!map, composed, moved };
  }
  /** ligne v4, lot 5e — ré-expression rigide au changement de référence. Tout ce que le dossier exprime dans le monde de l'ancienne
   *  référence passe dans celui de la nouvelle par `map.M` (monde(ancienne) → monde(nouvelle), rigide : exact, rien n'est rééchantillonné) :
   *   - électrodes : plots, pointe et entrée reconstruits (`real`, qui garde `refId` = la référence dans laquelle il est écrit, et
   *     `real.moved = { from (image d'origine de la reconstruction), at, validated }`), trajectoire chirurgicale (`plan`), détection
   *     du scanner (`ex.ctDetect.items`), versions gardées de la localisation (`ex.locVersions`) ;
   *   - ROI (`d.rois[].p`) ;
   *   - anatomie : `toTemplate` et `toDisplay` (composés avec l'inverse), centre du cerveau, repères, chaîne vers MNI (une étape
   *     affine « frame » en tête : monde d'aujourd'hui → monde d'origine) ; les fichiers (volumes d'étiquettes, transformation fine)
   *     ne sont pas réécrits : `an.frame = { imageId (image dont l'anatomie est tirée), M (monde des fichiers → monde d'aujourd'hui),
   *     inv, at, validated }` dit à qui les lit comment les placer (anatVolFrame, anatUnframe) ; les surfaces sont en coordonnées
   *     d'affichage, propres à l'anatomie : elles ne bougent pas ;
   *   - images dérivées (volumes dessinés ou calculés, versions précises, cartes) : leur fichier n'est pas réécrit ;
   *     `derived.frame = { home, M, at }` (monde du fichier → monde d'aujourd'hui) est appliqué à la lecture (volumeFrame).
   *  Ne sont pas ré-exprimés : les cibles du schéma posées sur le gabarit (`target`, `exit` : MNI), les résultats de calculs (dipôles
   *  des sources : rangés avec leur modèle de tête), l'état d'affichage. Revenir à l'ancienne référence défait tout (à l'arrondi
   *  de 0,01 mm près). `validated` : le recalage qui donne le passage était validé ; sinon positions et anatomie sont « à vérifier ».
   *  → { electrodes, plans, detections, versions, rois, anatomy, derived, validated, text } */
  function reexpress(d, old, im, map) {
    const M4 = SV.Mat4,
      M = M4.from(map.M),
      Mi = M4.inv(M),
      r2 = v => Math.round(v * 100) / 100,
      r6 = v => Math.round(v * 1e6) / 1e6,
      ok = !!map.validated,
      at = now();
    const P = p => (isP3(p) ? M4.apply(M, p[0], p[1], p[2]).map(r2) : p),
      O = M4.apply(M, 0, 0, 0),
      V = v => (isP3(v) ? M4.apply(M, v[0], v[1], v[2]).map((x, i) => r6(x - O[i])) : v);
    const arr = T => Array.from(T).map(r6),
      isI = T => Array.from(T).every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 2e-5);
    const R = {
      electrodes: 0,
      plans: 0,
      detections: 0,
      versions: 0,
      rois: 0,
      anatomy: false,
      derived: 0,
      validated: ok,
      text: '',
    };
    const real = o => {
      if (!o || !Array.isArray(o.contacts) || (o.refId && o.refId !== old.id)) return false;
      o.contacts = o.contacts.map(P);
      if (o.tip) o.tip = P(o.tip);
      if (o.entry) o.entry = P(o.entry);
      if (o.dir) o.dir = V(o.dir);
      const from = (o.moved && o.moved.from) || o.refId || old.id;
      o.refId = im.id;
      if (from === im.id) delete o.moved;
      else o.moved = { from, at, validated: ok && !(o.moved && o.moved.validated === false) };
      return true;
    };
    for (const ex of d.explorations || []) {
      for (const s of ex.electrodes || []) {
        if (real(s.real)) R.electrodes++;
        if (s.plan && isP3(s.plan.tip) && isP3(s.plan.entry) && (!s.plan.refId || s.plan.refId === old.id)) {
          s.plan.tip = P(s.plan.tip);
          s.plan.entry = P(s.plan.entry);
          s.plan.refId = im.id;
          R.plans++;
        }
      }
      const det = ex.ctDetect;
      if (det && Array.isArray(det.items) && (!det.refId || det.refId === old.id)) {
        for (const it of det.items) {
          if (Array.isArray(it.contacts)) it.contacts = it.contacts.map(P);
          if (it.tip) it.tip = P(it.tip);
          if (it.entry) it.entry = P(it.entry);
          if (it.dir) it.dir = V(it.dir);
          R.detections++;
        }
        det.refId = im.id;
      }
      for (const v of ex.derivedSets || [])
        if (v && v.positions && (!v.refId || v.refId === old.id)) {
          for (const k of Object.keys(v.positions)) v.positions[k] = v.positions[k].map(P);
          v.refId = im.id;
        }
      for (const v of ex.locVersions || []) {
        let n = 0;
        for (const e of Object.values(v.electrodes || {})) if (real(e.real)) n++;
        if (n) R.versions++;
      }
    }
    for (const r of d.rois || [])
      if (isP3(r.p) && (!r.refId || r.refId === old.id)) {
        r.p = P(r.p);
        r.refId = im.id;
        R.rois++;
      }
    // l'anatomie en service et les anatomies gardées écrites dans le monde de l'ancienne référence la suivent
    for (const an of [d.anatomy].concat(d.anatomyKept || []))
      if (expressAnatomy(an, map.M, old, im, ok, at)) {
        if (an === d.anatomy) R.anatomy = true;
      }
    // images dérivées (volumes, versions précises, cartes) : leur fichier reste écrit dans le monde où il a été calculé
    // (`derived.world`) ; `derived.frame = { home, M (monde du fichier → monde d'aujourd'hui), at }` dit à qui le lit comment le placer
    for (const x of d.imaging || []) {
      if (!x.derived || x === im || (x.derived.world || old.id) !== old.id) continue;
      const f = x.derived.frame,
        F = f && Array.isArray(f.M) ? M4.mul(M, M4.from(f.M)) : M,
        home = (f && f.home) || old.id;
      if (home === im.id && isI(F)) delete x.derived.frame;
      else x.derived.frame = { home, M: arr(F), at };
      x.derived.world = im.id;
      if (x.derived.refId === old.id) x.derived.refId = im.id;
      if (x.coreg && x.coreg.T && (!x.coreg.refId || x.coreg.refId === old.id)) x.coreg.refId = im.id;
      R.derived++;
    }
    const pl = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
    R.text = [
      R.electrodes ? pl(R.electrodes, 'électrode') : '',
      R.plans ? pl(R.plans, 'trajectoire') + ' prévue' + (R.plans > 1 ? 's' : '') : '',
      R.rois ? R.rois + ' ROI' : '',
      R.anatomy ? 'anatomie' : '',
      R.derived ? pl(R.derived, 'image') + ' dérivée' + (R.derived > 1 ? 's' : '') : '',
    ]
      .filter(Boolean)
      .join(', ');
    return R;
  }
  /** lot 5e — toute coordonnée porte son repère : ce qui n'en porte pas encore a été écrit dans la référence du moment */
  function stampFrames(d, ref) {
    if (!d || !ref) return;
    for (const ex of d.explorations || []) {
      for (const s of ex.electrodes || []) {
        if (s.real && Array.isArray(s.real.contacts) && !s.real.refId) s.real.refId = ref.id;
        if (s.plan && isP3(s.plan.tip) && !s.plan.refId) s.plan.refId = ref.id;
      }
      if (ex.ctDetect && Array.isArray(ex.ctDetect.items) && !ex.ctDetect.refId) ex.ctDetect.refId = ref.id;
      for (const v of ex.locVersions || [])
        for (const e of Object.values(v.electrodes || {})) if (e.real && !e.real.refId) e.real.refId = ref.id;
    }
    for (const r of d.rois || []) if (isP3(r.p) && !r.refId) r.refId = ref.id;
    for (const x of d.imaging || []) if (x.derived && !x.derived.world) x.derived.world = ref.id;
    if (d.anatomy && d.anatomy.status === 'done' && !d.anatomy.refImagingId) d.anatomy.refImagingId = ref.id;
  }
  /** affine d'une image dérivée lue de son fichier, placée dans le monde d'aujourd'hui (16 nombres) ; sans passage : la sienne */
  const volumeFrame = (im, affine) => {
    const F = im && im.derived && im.derived.frame,
      M4 = SV.Mat4;
    return F && Array.isArray(F.M) && M4 ? M4.mul(M4.from(F.M), M4.from(Array.from(affine))) : affine;
  };
  /** point du monde d'aujourd'hui → monde des fichiers de l'anatomie (transformation fine vers MNI) ; sans passage : le point */
  const anatUnframe = (d, p) => {
    const F = d && d.anatomy && d.anatomy.frame;
    if (!F || !Array.isArray(F.inv) || !p) return p;
    const m = F.inv;
    return [
      m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
      m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
      m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
    ];
  };
  /** affine d'un volume de l'anatomie lu de son fichier, placé dans le monde d'aujourd'hui (16 nombres) */
  const anatVolFrame = (d, affine) => {
    const F = d && d.anatomy && d.anatomy.frame,
      M4 = SV.Mat4;
    return F && Array.isArray(F.M) && M4 ? M4.mul(M4.from(F.M), M4.from(Array.from(affine))) : affine;
  };
  /** recalage rigide d'une image sur une référence donnée : celui en service s'il porte sur elle, sinon le dernier validé, sinon le dernier */
  function regOn(im, refId) {
    const R = ((im && im.regs) || []).filter(r => r && r.T && r.refId === refId);
    if (im && im.coreg && im.coreg.T && im.coreg.refId === refId) return im.coreg;
    return R.filter(r => r.validated).pop() || R.pop() || null;
  }
  /** passage rigide du monde d'une référence à celui d'une autre : { M (16 nombres, monde(from) → monde(to)), via, validated } ou null.
   *  Deux sources, exactes l'une comme l'autre (T d'un recalage : monde de l'image → monde de sa référence) : `to` avait été recalée
   *  sur `from` (on inverse), ou `from` l'est sur `to`. */
  function referenceMap(d, from, to) {
    const M4 = SV.Mat4;
    if (!M4 || !from || !to) return null;
    if (from.id === to.id) return { M: Array.from(M4.identity()), via: 'same', validated: true };
    const a = regOn(to, from.id);
    if (a) return { M: Array.from(M4.inv(M4.from(a.T))), via: 'inverse', validated: !!a.validated };
    const b = regOn(from, to.id);
    return b ? { M: Array.from(M4.from(b.T)), via: 'direct', validated: !!b.validated } : null;
  }
  /** ce qui dépend de la référence actuelle, à dire avant d'en changer : { electrodes (reconstruites dans son repère), anatomy,
   *  volumes, fine (recalages précis faits sur elle), images (autres images recalées sur elle), map (un passage rigide existe vers
   *  la nouvelle : les recalages des autres images seront composés), any }. Les positions des plots, l'anatomie et les volumes ne
   *  sont PAS ré-exprimés : ils restent dans l'ancien repère, marqués « périmé », jusqu'à être refaits sur la nouvelle référence. */
  function referenceImpact(d, im) {
    const old = d ? refImaging(d) : null,
      out = { electrodes: 0, anatomy: false, volumes: 0, fine: 0, images: 0, map: false, any: false };
    if (!old || !im || old.id === im.id) return out;
    for (const ex of d.explorations || [])
      for (const s of ex.electrodes || [])
        if (s.real && s.real.contacts && (!s.real.refId || s.real.refId === old.id)) out.electrodes++;
    const an = d.anatomy;
    out.anatomy = !!(an && (an.toTemplate || an.segmentation) && (!an.refImagingId || an.refImagingId === old.id));
    out.volumes = volumes(d).length;
    out.fine = (d.imaging || []).filter(x => x.derived && x.derived.kind === 'finereg').length;
    out.images =
      (d.imaging || []).filter(x => !x.derived && x !== old && x !== im && !!regOn(x, old.id)).length +
      (d.imaging || []).filter(
        x => !x.derived && x !== old && x !== im && (x.regs || []).some(r => r && r.T && !r.refId)
      ).length;
    out.map = !!referenceMap(d, old, im) || (im.regs || []).some(r => r && r.T && !r.refId);
    {
      const mp = referenceMap(d, old, im);
      out.follows = !!mp;
      out.validated = !!(mp && mp.validated);
    }
    out.any = !!(out.electrodes || out.anatomy || out.volumes || out.fine || out.images);
    return out;
  }
  const isVolume = im => !!(im && im.derived && (im.derived.mask || im.derived.kind === 'cavity'));
  const volumes = (d, kind) => (d.imaging || []).filter(im => isVolume(im) && (!kind || im.derived.kind === kind));
  /** volume (masque binaire) rangé comme image dérivée : o = { kind, label, file, from, refId, grid, method, ml, color, side, prior, … } */
  function addVolume(d, o) {
    o = o || {};
    const kind = VOLUME_KINDS[o.kind] ? o.kind : 'roi';
    const D0 = Object.assign(
      {
        kind,
        mask: true,
        short: o.short || { cavity: 'Cavité', roi: 'ROI', resection: 'Résection', exclude: 'Exclusion' }[kind],
        from: o.from || null,
        refId: o.refId || null,
        method: o.method || '',
        ml: o.ml != null ? +o.ml : null,
        color: o.color || VOLUME_COLORS[kind],
        side: o.side || '',
        prior: o.prior || null,
        validated: false,
        date: now(),
        cmap: 'red',
        win: [0, 1],
      },
      o.derived || {}
    );
    if (D0.opacity == null) D0.opacity = o.opacity != null ? Math.max(0.1, Math.min(1, +o.opacity || 0.55)) : 0.55;
    const im = addImaging(d, {
      modality: 'other',
      timepoint: o.timepoint || 'preop',
      date: o.date || today(),
      label: o.label || VOLUME_KINDS[kind],
      file: o.file || '',
      bytes: o.bytes || 0,
      dims: o.dims || null,
      pixdim: o.pixdim || null,
      derived: D0,
    });
    return im;
  }
  /** régions VEP touchées par un volume (résection dessinée) : total[l] = voxels de la région, inside[l] = voxels dans le
   *  volume ; o = { voxMl (0,001 ml : voxels de 1 mm), full (0,5), part (0,1), minMl (1) }. Une région est retenue si au
   *  moins `part` d'elle est dans le volume ou au moins minMl ml ; étendue 1 (emportée) au-delà de `full`, sinon 0,5 (en
   *  partie) — même codage que les gabarits (extent : région → 0,5, absente = 1). Retourne { regions, extent, rows }. */
  function regionsFromOverlap(total, inside, o) {
    o = o || {};
    const vm = o.voxMl || 0.001,
      full = o.full == null ? 0.5 : o.full,
      part = o.part == null ? 0.1 : o.part,
      minMl = o.minMl == null ? 1 : o.minMl,
      rows = [];
    for (const k of Object.keys(inside || {})) {
      const l = +k,
        nIn = +inside[k] || 0,
        nT = +(total || {})[k] || 0;
      if (!(l >= 1 && l <= 162) || !nIn || !nT) continue;
      const f = Math.min(1, nIn / nT),
        mlIn = nIn * vm;
      if (f < part && mlIn < minMl) continue;
      rows.push({ region: l, frac: +f.toFixed(3), ml: +mlIn.toFixed(2), extent: f >= full ? 1 : 0.5 });
    }
    rows.sort((a, b) => b.ml - a.ml);
    const extent = {};
    for (const r of rows) if (r.extent !== 1) extent[r.region] = 0.5;
    return { regions: rows.map(r => r.region), extent, rows };
  }
  /** couleur et opacité d'un volume (coupes et vue 3D) ; valeurs par défaut pour les volumes d'avant (v3.6.0) */
  const VOLUME_COLORS = { cavity: '#ffffff', roi: '#ff5ad1', resection: '#ff8a3d', exclude: '#7f8c9a' };
  const volumeStyle = im => {
    const D = (im && im.derived) || {},
      c = /^#[0-9a-f]{6}$/i.test(D.color || '') ? D.color : VOLUME_COLORS[D.kind] || '#ff5ad1';
    return {
      color: c,
      opacity: D.opacity != null && isFinite(D.opacity) ? Math.max(0.1, Math.min(1, +D.opacity)) : 0.55,
    };
  };
  /** change la couleur (#rrggbb) et / ou l'opacité (0,1–1) d'un volume ; valeurs invalides ignorées */
  function setVolumeStyle(im, o) {
    if (!im || !im.derived || !o) return volumeStyle(im);
    if (o.color != null && /^#[0-9a-f]{6}$/i.test(String(o.color))) im.derived.color = String(o.color).toLowerCase();
    if (o.opacity != null && isFinite(o.opacity))
      im.derived.opacity = Math.round(Math.max(0.1, Math.min(1, +o.opacity)) * 100) / 100;
    return volumeStyle(im);
  }
  /** coordonnées MNI (gabarit MNI 2009b depuis la v3.0.0) d'un point du T1 du patient : transformation non linéaire si elle a
   *  été calculée et retenue, sinon affine */
  function toMNI(d, p) {
    const A = d && d.anatomy;
    let M = A && A.mni;
    if (!A || !p) return null;
    // v3.5.0 : recalage fin elastix (fichier dérivé relu par finereg_ui.js) ; tant qu'il n'est pas relu : transformation rapide gardée
    if (M && M.method === 'elastix') {
      const f = SV.FineReg && SV.FineReg.cache.get(M.file);
      if (f) return f(anatUnframe(d, p));
      M = M.previous;
    }
    if (M && M.method !== 'affine' && SV.Warp && M.steps && M.steps.length) return SV.Warp.applyChain(M.steps, p);
    const T = A.toTemplate;
    if (!T) return null;
    return [
      T[0] * p[0] + T[1] * p[1] + T[2] * p[2] + T[3],
      T[4] * p[0] + T[5] * p[1] + T[6] * p[2] + T[7],
      T[8] * p[0] + T[9] * p[1] + T[10] * p[2] + T[11],
    ];
  }
  const mniMethod = d => {
    const M = d && d.anatomy && d.anatomy.mni;
    if (!d || !d.anatomy || !d.anatomy.toTemplate) return null;
    if (M && M.method === 'elastix')
      return SV.FineReg && SV.FineReg.cache.get(M.file)
        ? 'elastix'
        : mniMethod({ anatomy: Object.assign({}, d.anatomy, { mni: M.previous }) });
    return M && M.method && M.method !== 'affine' ? M.method : 'affine';
  };
  /** coordonnées MNI de qualité recherche (recalage fin) ? */
  const mniGrade = d =>
    mniMethod(d) === 'elastix' ? 'research' : d && d.anatomy && d.anatomy.toTemplate ? 'approx' : null;

  Object.assign(S, {
    VOLUME_KINDS,
    sessionRegSources,
    reuseSessionReg,
    normalizeRegs,
    addRegVersion,
    regVersions,
    activeRegKey,
    isRegistered,
    activeRegImage,
    setRegActive,
    dropRegVersion,
    setValidated,
    validateReg,
    setReference,
    reexpress,
    stampFrames,
    volumeFrame,
    anatUnframe,
    anatVolFrame,
    regOn,
    referenceMap,
    referenceImpact,
    isVolume,
    volumes,
    addVolume,
    regionsFromOverlap,
    VOLUME_COLORS,
    volumeStyle,
    setVolumeStyle,
    toMNI,
    mniMethod,
    mniGrade,
  });
  Object.assign(K, {
    fineOf,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
