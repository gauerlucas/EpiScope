/* EpiScope — store/clock.js : temps absolu des tracés, rangement par crise d'un tracé, vidéo calée sur l'heure.
 *   Partie du modèle du dossier (SV.Store), sans DOM. Chargée après store.js, dans l'ordre d'index.html (lu aussi par
 *   build.py et par les tests Node : tools/tests/store_files.mjs). Ce qui vient de store.js est lu au chargement ; les
 *   fonctions des autres parties sont liées à l'appel (fwd), dans n'importe quel ordre. Contrôle : test_store_parts.mjs.  */
(function (SV) {
  'use strict';
  const S = SV.Store,
    K = S._k;
  const { byId, now, uid } = S;

  // ---------------------------------------------------------------- temps absolu des tracés (v1.1.0)
  // Référence = heure murale du poste d'acquisition (EDF : sans fuseau) ; calculs faits en UTC sur cette heure murale pour
  // ne pas dépendre du fuseau du poste qui lit le dossier. rec.clock : voir SV.IEEG.clockOf.
  const isoMs = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/.exec(String(s || ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], m[7] ? +m[7].padEnd(3, '0') : 0) : null;
  };
  const msIso = t => {
    const d = new Date(t),
      p = (n, w) => String(n).padStart(w || 2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.${p(d.getUTCMilliseconds(), 3)}`;
  };
  /** temps du tracé t (s) → heure absolue ISO (null sans horloge) */
  function clockAbs(clock, t) {
    if (!clock || !clock.start || t == null || !isFinite(t)) return null;
    const B = clock.blocks || [],
      s0 = isoMs(clock.start);
    if (s0 == null) return null;
    let b = B[0] || { t0: 0, r0: 0 };
    for (const x of B) if (x.t0 <= t + 1e-9) b = x;
    return msIso(s0 + Math.round((b.r0 + (t - b.t0)) * 1000));
  }
  /** heure absolue ISO → temps du tracé (s) ; null si l'instant tombe dans une coupure ou hors du tracé ; recouvrement de
   *  blocs : le premier bloc qui contient l'instant */
  function clockT(clock, iso) {
    if (!clock || !clock.start) return null;
    const s0 = isoMs(clock.start),
      a = isoMs(iso);
    if (s0 == null || a == null) return null;
    const r = (a - s0) / 1000;
    for (const b of clock.blocks || [])
      if (r >= b.r0 - 1e-6 && r <= b.r0 + (b.t1 - b.t0) + 1e-6) return Math.round((b.t0 + (r - b.r0)) * 1000) / 1000;
    return null;
  }
  /** écart en secondes entre deux heures ISO (b − a) */
  const isoDiff = (a, b) => {
    const x = isoMs(a),
      y = isoMs(b);
    return x == null || y == null ? null : (y - x) / 1000;
  };
  const isoAdd = (a, s) => {
    const x = isoMs(a);
    return x == null ? null : msIso(x + Math.round(s * 1000));
  };
  /** marques d'un ensemble { onset, end, user: [{ t }] } : heure absolue ajoutée (mk.abs, user[].abs) */
  function stampSet(clock, mk) {
    if (!mk) return;
    mk.abs = { onset: clockAbs(clock, mk.onset), end: clockAbs(clock, mk.end) };
    for (const u of mk.user || []) u.abs = clockAbs(clock, u.t);
  }
  /** tracé : heure absolue de toutes ses marques (crise active, autres crises, marques intercritiques) */
  function stampMarks(rec) {
    if (!rec || !rec.clock || !rec.clock.start) return false;
    stampSet(rec.clock, rec.marks);
    for (const sl of Object.values(rec.bySz || {})) if (sl) stampSet(rec.clock, sl.marks);
    for (const [k, sl] of Object.entries(rec.per || {}))
      if (sl && sl.marks && k !== rec.periodId) stampSet(rec.clock, sl.marks);
    for (const u of rec.imarks || []) u.abs = clockAbs(rec.clock, u.t);
    return true;
  }
  /** nouvelle horloge (lecture du fichier changée : blocs recouverts écartés, etc.) : temps du tracé recalculés d'après les
   *  heures absolues enregistrées ; renvoie le nombre de marques recalées */
  function rebaseMarks(rec, clock) {
    let n = 0;
    const fix = (o, k, iso) => {
      if (!iso) return;
      const t = clockT(clock, iso);
      if (t != null && Math.abs(t - (o[k] == null ? NaN : o[k])) > 1e-3) {
        o[k] = t;
        n++;
      } else if (t != null && o[k] == null) {
        o[k] = t;
        n++;
      }
    };
    const set = mk => {
      if (!mk) return;
      const A0 = mk.abs || {};
      fix(mk, 'onset', A0.onset);
      fix(mk, 'end', A0.end);
      for (const u of mk.user || []) fix(u, 't', u.abs);
    };
    set(rec.marks);
    for (const sl of Object.values(rec.bySz || {})) if (sl) set(sl.marks);
    for (const [k, sl] of Object.entries(rec.per || {})) if (sl && k !== rec.periodId) set(sl.marks);
    for (const u of rec.imarks || []) fix(u, 't', u.abs);
    rec.clock = clock;
    return n;
  }
  // ---------------------------------------------------------------- marques et résultats par crise d'un tracé (v2.0.0)
  /** Un tracé peut contenir plusieurs crises. Avant 2.0.0, la crise active avait ses marques et ses résultats au premier
   *  niveau du tracé (rec.marks, rec.ei…) et les autres dans rec.bySz : on les permutait à chaque changement de crise,
   *  ce qui pouvait ranger le résultat d'une crise sous une autre. Désormais chaque crise a son rangement fixe :
   *    rec.sz[<id crise>] = { marks, ei, cei, pei, h2, fp, em, hfo, quantIds, esz } ; rec.free = même chose hors crise ;
   *  rec.marks, rec.ei… sont des accès (non enregistrés) au rangement de la crise active (rec.seizureId) ; rec.bySz est une
   *  vue des autres crises (compatibilité). Changer de crise = changer rec.seizureId, rien n'est déplacé. */
  const REC_F = ['marks', 'ei', 'cei', 'pei', 'h2', 'fp', 'em', 'hfo', 'quantIds', 'esz'];
  const recFresh = k => (k === 'marks' ? { onset: null, end: null, user: [] } : k === 'quantIds' ? {} : null);
  function bindRec(rec) {
    if (!rec || typeof rec !== 'object' || rec._bound) return rec;
    if (!rec.sz || typeof rec.sz !== 'object') rec.sz = {};
    if (!rec.free || typeof rec.free !== 'object') rec.free = {};
    if (!rec.per || typeof rec.per !== 'object') rec.per = {}; // rec.per[<période>] : rangement d'une plage intercritique du tracé
    // ancien rangement : bySz (crises non actives) puis premier niveau (crise active, ou hors crise)
    const ob = Object.getOwnPropertyDescriptor(rec, 'bySz');
    if (ob && 'value' in ob) {
      for (const [k, sl] of Object.entries(ob.value || {}))
        if (sl && typeof sl === 'object') rec.sz[k] = Object.assign(rec.sz[k] || {}, sl);
      delete rec.bySz;
    }
    const top = {};
    for (const k of REC_F) {
      const ds = Object.getOwnPropertyDescriptor(rec, k);
      if (ds && 'value' in ds) {
        top[k] = ds.value;
        delete rec[k];
      }
    }
    if (Object.keys(top).length) {
      const tg = rec.seizureId ? (rec.sz[rec.seizureId] = rec.sz[rec.seizureId] || {}) : rec.free;
      for (const [k, v] of Object.entries(top)) if (v != null || !(k in tg)) tg[k] = v;
    }
    const slot = () =>
      rec.seizureId
        ? rec.sz[rec.seizureId] || (rec.sz[rec.seizureId] = {})
        : rec.periodId
          ? rec.per[rec.periodId] || (rec.per[rec.periodId] = {})
          : rec.free;
    for (const k of REC_F)
      Object.defineProperty(rec, k, {
        configurable: true,
        enumerable: false,
        get() {
          const s = slot();
          if (s[k] === undefined) s[k] = recFresh(k);
          return s[k];
        },
        set(v) {
          slot()[k] = v;
        },
      });
    const px = new Proxy(rec.sz, {
      get: (t, p) => (p === rec.seizureId ? undefined : t[p]),
      set: (t, p, v) => {
        t[p] = v;
        return true;
      },
      deleteProperty: (t, p) => {
        delete t[p];
        return true;
      },
      has: (t, p) => p !== rec.seizureId && p in t,
      ownKeys: t => Reflect.ownKeys(t).filter(k => k !== rec.seizureId),
      getOwnPropertyDescriptor: (t, p) => (p === rec.seizureId ? undefined : Reflect.getOwnPropertyDescriptor(t, p)),
    });
    Object.defineProperty(rec, 'bySz', { configurable: true, enumerable: false, get: () => px, set: () => {} });
    Object.defineProperty(rec, '_bound', { value: true, enumerable: false, configurable: true });
    return rec;
  }
  /** tous les tracés du dossier (lecture, restauration, avant chaque enregistrement) */
  const bindRecs = d => {
    for (const ex of (d && d.explorations) || []) for (const r of ex.recordings || []) bindRec(r);
    return d;
  };
  /** crise active du tracé (ses marques et ses résultats deviennent ceux de rec.marks, rec.ei…) ; des marques posées hors
   *  crise deviennent celles de la première crise choisie */
  function recSetSeizure(rec, szId) {
    bindRec(rec);
    szId = szId || null;
    if ((rec.seizureId || null) === szId && !(szId && rec.periodId)) return false;
    if (!rec.seizureId && !rec.periodId && szId && !rec.sz[szId]) {
      rec.sz[szId] = rec.free;
      rec.free = {};
    }
    rec.seizureId = szId;
    if (szId) rec.periodId = null;
    return true;
  }
  /** plage intercritique active du tracé (auteur, 5 décembre) : ses résultats et ses jeux deviennent ceux de rec.ei, rec.hfo,
   *  rec.quantIds… ; aucune crise n'est alors active. null : retour au tracé entier (rec.free). Rien n'est déplacé. */
  function recSetPeriod(rec, periodId) {
    bindRec(rec);
    periodId = periodId || null;
    if ((rec.periodId || null) === periodId && !rec.seizureId) return false;
    rec.seizureId = null;
    rec.periodId = periodId;
    if (periodId && !rec.per[periodId]) rec.per[periodId] = {};
    return true;
  }
  /** retire du tracé le rangement d'une plage (ses résultats), sans toucher à la période de l'exploration */
  function recDropPeriod(rec, periodId) {
    bindRec(rec);
    delete rec.per[periodId];
    if (rec.periodId === periodId) rec.periodId = null;
  }
  /** tous les rangements d'un tracé : [[sorte, clé, rangement]] — 'sz' (une crise), 'per' (une plage intercritique), 'free' (tracé entier) */
  const recSlots = rec =>
    Object.entries((rec && rec.sz) || {})
      .map(([k, sl]) => ['sz', k, sl])
      .concat(
        Object.entries((rec && rec.per) || {}).map(([k, sl]) => ['per', k, sl]),
        rec && rec.free ? [['free', '', rec.free]] : []
      )
      .filter(x => x[2] && typeof x[2] === 'object');
  /** retire une crise du tracé (ses marques et résultats), sans toucher à la crise du dossier */
  function recDropSeizure(rec, szId) {
    bindRec(rec);
    delete rec.sz[szId];
    if (rec.seizureId === szId) rec.seizureId = Object.keys(rec.sz)[0] || null;
  }
  /** v2.1.1 : jeu EI enregistré sans sa crise (ieegSaveQuant avant 2.1.1) → crise du rangement du tracé qui le porte
   *  (rec.sz[<crise>].ei.quantId) ; idempotent, ne touche pas un jeu déjà rattaché ni un jeu hors crise (rec.free) */
  function eiSetSeizures(d) {
    let n = 0;
    for (const ex of d.explorations || [])
      for (const q of ex.quant || []) {
        if (q.seizureId || !q.ieeg || (q.method && q.method !== 'ei')) continue;
        const rec = (ex.recordings || []).find(r => r.id === q.ieeg);
        if (!rec || !rec.sz) continue;
        const k = Object.keys(rec.sz).find(id => {
          const sl = rec.sz[id];
          return sl && sl.ei && sl.ei.quantId === q.id;
        });
        if (k && byId(d.seizures, k)) {
          q.seizureId = k;
          n++;
        }
      }
    return n;
  }
  /** dossier : heures absolues des marques et début absolu des crises (sz.onsetAbs, d'après le tracé qui la marque) */
  function stampAll(d) {
    bindRecs(d);
    for (const ex of d.explorations || [])
      for (const rec of ex.recordings || []) {
        if (!stampMarks(rec)) continue;
        const put = (szId, mk) => {
          const sz = szId && byId(d.seizures, szId);
          if (sz && mk && mk.abs && mk.abs.onset) sz.onsetAbs = mk.abs.onset;
        };
        put(rec.seizureId, rec.marks);
        for (const [k, sl] of Object.entries(rec.bySz || {})) put(k, sl && sl.marks);
      }
  }
  // ---------------------------------------------------------------- synchronisation vidéo ↔ temps absolu (v1.1.0)
  /** lien d'une vidéo de la galerie avec l'heure absolue : { id, galleryId, recordingId, start (heure absolue de t = 0 de
   *  la vidéo), drift (dérive de l'horloge vidéo, s/s), method: metadata | filename | manual | points, points: [{ tv, abs }] }
   *  plusieurs vidéos par tracé (caméras, fichiers découpés) */
  function addSyncLink(d, o) {
    const L = {
      id: uid('V'),
      galleryId: o.galleryId,
      recordingId: o.recordingId || null,
      start: o.start || null,
      drift: +o.drift || 0,
      method: o.method || 'manual',
      points: o.points || [],
      at: now(),
    };
    d.syncLinks = (d.syncLinks || []).filter(x => x.galleryId !== L.galleryId).concat([L]);
    return L;
  }
  const syncOf = (d, galleryId) => (d.syncLinks || []).find(x => x.galleryId === galleryId) || null;
  /** temps de la vidéo (s) → heure absolue ; heure absolue → temps de la vidéo */
  const videoAbs = (L, tv) => (L && L.start && tv != null ? isoAdd(L.start, tv * (1 + (L.drift || 0))) : null);
  const videoT = (L, iso) => {
    const s = L && L.start ? isoDiff(L.start, iso) : null;
    return s == null ? null : Math.round((s / (1 + (L.drift || 0))) * 1000) / 1000;
  };
  /** points de synchronisation (même évènement dans la vidéo et dans le tracé) → { start, drift } : 1 point = décalage,
   *  2 points et plus = décalage + dérive (moindres carrés) */
  function fitSync(points) {
    const P = (points || []).filter(p => p && p.tv != null && isoMs(p.abs) != null);
    if (!P.length) return null;
    const ref = P[0].abs,
      ys = P.map(p => isoDiff(ref, p.abs)),
      xs = P.map(p => +p.tv);
    if (P.length === 1 || Math.max(...xs) - Math.min(...xs) < 1) {
      const a = ys[0] - xs[0];
      return { start: isoAdd(ref, a), drift: 0 };
    }
    const n = P.length,
      mx = xs.reduce((s, v) => s + v, 0) / n,
      my = ys.reduce((s, v) => s + v, 0) / n;
    let sxy = 0,
      sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my);
      sxx += (xs[i] - mx) ** 2;
    }
    const b = sxy / sxx,
      a = my - b * mx;
    return { start: isoAdd(ref, a), drift: Math.round((b - 1) * 1e7) / 1e7 };
  }
  /** heure de début tirée d'un nom de fichier vidéo (AAAAMMJJ_HHMMSS, AAAA-MM-JJ_HH-MM-SS, AAAAMMJJHHMMSS, …) ; le nom
   *  d'origine n'est pas conservé (il peut porter le nom du patient) : à appeler à l'import seulement */
  function videoStartFromName(name) {
    const s = String(name || ''),
      m = /(20\d{2}|19\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[ _T-]?(\d{2})[-_.:h]?(\d{2})[-_.:m]?(\d{2})/.exec(s);
    if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31 || +m[4] > 23 || +m[5] > 59 || +m[6] > 59) return null;
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000`;
  }
  /** vidéos qui couvrent un instant (durée de la vidéo : g.duration) → [{ link, g, tv }] */
  function videosAt(d, iso) {
    const out = [];
    for (const L of d.syncLinks || []) {
      const g = byId(d.gallery || [], L.galleryId),
        tv = videoT(L, iso);
      if (g && tv != null && tv >= 0 && tv <= (g.duration || 0)) out.push({ link: L, g, tv });
    }
    return out;
  }

  // ---------------------------------------------------------------- audit P42 (auteur) : calage d'une crise
  /* Trois repères, ajoutés dans n'importe quel ordre : le chrono clinique (t = 0 = premier signe), la vidéo (sz.video.t0 :
   * instant de la vidéo au t = 0 ; d.syncLinks : heure de la vidéo) et le tracé (heure réelle, début EEG marqué :
   * sz.onsetAbs). Deux repères vus au « même instant » suffisent à caler le troisième. sz.t0Abs : heure réelle du t = 0 du
   * chrono (premier évènement, clinique ou électrique : retours du 16 décembre) quand elle a été posée sur le tracé ; sinon
   * elle se déduit de la vidéo calée. */
  /** état du calage d'une crise, sans rien écrire → { t0Abs, t0From: 'trace' | 'video' | null, onsetAbs, eegFromTimes,
   *  eegTyped, video: { galleryId, t0, synced } | null, conflict (s d'écart entre les deux sources du t = 0, au-delà de 1 s) } */
  function seizureTimes(d, sz) {
    if (!sz) return null;
    const V = sz.video && sz.video.galleryId ? sz.video : null,
      L = V ? syncOf(d, V.galleryId) : null,
      fromVideo = V && L && L.start ? videoAbs(L, V.t0 || 0) : null,
      typed = isoMs(sz.t0Abs) != null ? sz.t0Abs : null,
      t0Abs = typed || fromVideo || null,
      gap = typed && fromVideo ? isoDiff(typed, fromVideo) : 0,
      onsetAbs = isoMs(sz.onsetAbs) != null ? sz.onsetAbs : null;
    return {
      t0Abs,
      t0From: typed ? 'trace' : fromVideo ? 'video' : null,
      onsetAbs,
      eegFromTimes: t0Abs && onsetAbs ? Math.round(isoDiff(t0Abs, onsetAbs) * 10) / 10 : null,
      eegTyped: sz.eeg_onset == null || sz.eeg_onset === '' ? null : +sz.eeg_onset,
      video: V ? { galleryId: V.galleryId, t0: V.t0 || 0, synced: !!(L && L.start) } : null,
      conflict: Math.abs(gap) > 1 ? Math.round(gap * 10) / 10 : 0,
    };
  }
  /** « même instant » : deux repères vus ensemble, écrits l'un par l'autre. a = { tv, galleryId } (vidéo), { abs,
   *  recordingId } (tracé), clinic: true (chrono : on est au t = 0 de la crise). Vidéo + tracé : point de synchronisation
   *  de la vidéo (décalage, dérive avec deux points ou plus) ; vidéo + clinique : sz.video ; tracé + clinique : sz.t0Abs.
   *  → 'video-trace' | 'video-clinic' | 'trace-clinic' | null */
  function syncSameInstant(d, sz, a) {
    a = a || {};
    const hasV = a.galleryId && a.tv != null && isFinite(a.tv),
      hasT = isoMs(a.abs) != null,
      tv = hasV ? Math.round(a.tv * 1000) / 1000 : null;
    if (hasV && hasT) {
      const L0 = syncOf(d, a.galleryId),
        points = (L0 ? L0.points || [] : []).filter(p => Math.abs(p.tv - tv) > 0.5).concat([{ tv, abs: a.abs }]),
        f = fitSync(points);
      addSyncLink(d, {
        galleryId: a.galleryId,
        recordingId: a.recordingId || (L0 && L0.recordingId) || null,
        start: f.start,
        drift: f.drift,
        method: 'points',
        points,
      });
      return 'video-trace';
    }
    // a.t : instant du chrono vu à ce moment (défaut 0) — depuis le 16 décembre, le t = 0 peut être le début EEG et le
    // premier signe tomber plus tard
    const ct = a.t != null && isFinite(a.t) ? +a.t : 0;
    if (hasV && a.clinic) {
      sz.video = { galleryId: a.galleryId, t0: Math.round((tv - ct) * 10) / 10 };
      return 'video-clinic';
    }
    if (hasT && a.clinic) {
      sz.t0Abs = ct ? isoAdd(a.abs, -ct) : a.abs;
      return 'trace-clinic';
    }
    return null;
  }

  // ---------------------------------------------------------------- retours du 16 décembre (auteur) : t = 0 = premier évènement
  /* Le t = 0 du chrono d'une crise est son premier évènement, quel qu'il soit : premier signe clinique (sz.events[].t) ou
   * début électrique (sz.eeg_onset). Décaler l'un ou l'autre recalcule les délais relatifs ; ce qui est enregistré en heure
   * réelle (sz.t0Abs, t = 0 de la vidéo sz.video.t0, sz.onsetAbs) ne bouge pas. Heure réelle exacte quand un tracé (ou une
   * vidéo calée) donne le t = 0, approximative sinon (date-heure de la crise). */
  const r3 = v => Math.round(v * 1000) / 1000;
  const eegOf = sz => (sz.eeg_onset == null || sz.eeg_onset === '' || !isFinite(+sz.eeg_onset) ? null : +sz.eeg_onset);
  /** écart (s) entre le t = 0 actuel et le premier évènement de la crise ; 0 sans repère */
  function seizureZeroGap(sz) {
    let m = null;
    for (const e of (sz && sz.events) || []) if (e && isFinite(e.t)) m = m == null ? +e.t : Math.min(m, +e.t);
    const eeg = sz ? eegOf(sz) : null;
    if (eeg != null) m = m == null ? eeg : Math.min(m, eeg);
    return m == null ? 0 : r3(m);
  }
  /** t = 0 de la crise déplacé de dl s (> 0 : plus tard) ; signes, début EEG, fin clinique reculent d'autant, l'heure
   *  réelle du t = 0 (sz.t0Abs) et l'instant de la vidéo au t = 0 (sz.video.t0) avancent d'autant → dl */
  function shiftSeizureZero(sz, dl) {
    if (!sz || !dl || !isFinite(dl)) return 0;
    for (const e of sz.events || []) if (e && isFinite(e.t)) e.t = r3(e.t - dl);
    const eeg = eegOf(sz);
    if (eeg != null) sz.eeg_onset = r3(eeg - dl);
    if (sz.seizure_end != null && sz.seizure_end !== '' && isFinite(+sz.seizure_end))
      sz.seizure_end = r3(+sz.seizure_end - dl);
    if (isoMs(sz.t0Abs) != null) sz.t0Abs = isoAdd(sz.t0Abs, dl);
    if (sz.video && sz.video.galleryId) sz.video.t0 = r3((sz.video.t0 || 0) + dl);
    return dl;
  }
  /** t = 0 ramené au premier évènement → décalage appliqué (s) */
  function rezeroSeizure(sz) {
    return shiftSeizureZero(sz, seizureZeroGap(sz));
  }
  /** début EEG posé à une heure réelle (clic droit « Début de crise EEG ici » sur un tracé lié) : début EEG du chrono
   *  déduit du t = 0 calé ; sans t = 0 calé, le tracé devient l'horloge de la crise (le début EEG garde sa place dans le
   *  chrono, 0 s'il n'en a pas). Puis t = 0 = premier évènement. → { eeg, shift, anchored } */
  function setEegOnsetAbs(d, sz, abs) {
    if (!sz || isoMs(abs) == null) return null;
    const T = seizureTimes(d, sz);
    sz.onsetAbs = abs;
    let eeg,
      anchored = false;
    if (T.t0Abs) eeg = r3(isoDiff(T.t0Abs, abs));
    else {
      eeg = (sz.events || []).length ? eegOf(sz) || 0 : 0;
      sz.t0Abs = isoAdd(abs, -eeg);
      anchored = true;
    }
    sz.eeg_onset = eeg;
    const shift = rezeroSeizure(sz);
    return { eeg: sz.eeg_onset, shift, anchored };
  }
  /** début EEG saisi dans le chrono (s, null = aucun) : heure réelle déduite quand le t = 0 est calé, puis t = 0 = premier
   *  évènement → { onsetAbs, shift } */
  function setEegOnsetT(d, sz, t) {
    if (!sz) return null;
    sz.eeg_onset = t == null || t === '' || !isFinite(+t) ? null : r3(+t);
    const T = seizureTimes(d, sz);
    if (sz.eeg_onset != null && T.t0Abs) sz.onsetAbs = isoAdd(T.t0Abs, sz.eeg_onset);
    const shift = rezeroSeizure(sz);
    return { onsetAbs: sz.onsetAbs || null, shift };
  }
  /** heure réelle d'un instant t du chrono → { abs, exact } : exacte quand le t = 0 est calé (tracé, vidéo), sinon
   *  approximative d'après la date-heure de la crise (au t = 0), null sans heure */
  function seizureAbsAt(d, sz, t) {
    if (!sz) return null;
    const T = seizureTimes(d, sz),
      dt = /T\d{2}:\d{2}/.test(sz.datetime || '') ? String(sz.datetime).slice(0, 16) + ':00' : null,
      base = T.t0Abs || dt;
    if (!base) return null;
    return { abs: isoAdd(base, +t || 0), exact: !!T.t0Abs };
  }
  /** premier évènement de la crise : 'eeg' (début électrique avant ou avec le premier signe), 'clinic', ou null */
  function seizureFirst(sz) {
    let c = null;
    for (const e of (sz && sz.events) || []) if (e && isFinite(e.t)) c = c == null ? +e.t : Math.min(c, +e.t);
    const eeg = sz ? eegOf(sz) : null;
    if (eeg == null && c == null) return null;
    if (c == null) return 'eeg';
    if (eeg == null) return 'clinic';
    return eeg <= c + 1e-6 ? 'eeg' : 'clinic';
  }

  Object.assign(S, {
    seizureZeroGap,
    shiftSeizureZero,
    rezeroSeizure,
    setEegOnsetAbs,
    setEegOnsetT,
    seizureAbsAt,
    seizureFirst,
    seizureTimes,
    syncSameInstant,
    clockAbs,
    clockT,
    isoDiff,
    isoAdd,
    stampMarks,
    rebaseMarks,
    REC_F,
    bindRec,
    bindRecs,
    recSetSeizure,
    recSetPeriod,
    recDropPeriod,
    recSlots,
    recDropSeizure,
    eiSetSeizures,
    stampAll,
    addSyncLink,
    syncOf,
    videoAbs,
    videoT,
    fitSync,
    videoStartFromName,
    videosAt,
  });
  Object.assign(K, {
    isoMs,
    msIso,
    stampSet,
    recFresh,
  });
})(typeof window !== 'undefined' ? window.SV : globalThis.SV);
