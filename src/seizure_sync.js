/* EpiScope — seizure_sync.js (audit P42, choix de l'auteur du 15 décembre) : calage d'une crise dans son écran.
 *   Trois repères, ajoutés dans n'importe quel ordre : le chrono clinique (t = 0 = premier signe), la vidéo ouverte à côté
 *   (video_annot.js) et le tracé posé à côté des vues (seizure_panel.js, szDock). Le bandeau « Calage » de la saisie dit ce
 *   qui est calé et propose, d'après ce qui est ouvert, le geste utile : « même instant » de deux repères (S.syncSameInstant),
 *   aller au t = 0 dans le tracé ou la vidéo, reporter le début EEG déduit (S.seizureTimes). Rien ne s'écrit sans un clic. */
(function (SV) {
  'use strict';
  const S = SV.Store,
    esc = SV.U.esc,
    $ = id => document.getElementById(id);
  const hms = iso => (iso ? String(iso).slice(11, 19) : '');
  const sec = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1).replace('.', ',') + ' s';
  const mmss = s => {
    s = Math.max(0, s || 0);
    const m = Math.floor(s / 60),
      r = s - 60 * m;
    return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1).replace('.', ',')}`;
  };

  const M = {
    /** ce qui est ouvert à côté de la crise : vidéo (instant), tracé posé (heure réelle du curseur) */
    szSyncOpen() {
      const V0 = this._vid,
        I = this._iev,
        trace = I && I.docked && I.rec && I.rec.clock && I.rec.clock.start ? I : null;
      return {
        g: V0 ? V0.g : null,
        tv: V0 ? V0.el.currentTime : null,
        el: V0 ? V0.el : null,
        rec: trace ? trace.rec : null,
        abs: trace && this.ieegVideoAbs ? this.ieegVideoAbs() : null,
        traceNoClock: !!(I && I.docked && !trace),
      };
    },
    szSyncBox() {
      let box = $('szSync');
      const host = $('seizureCtl');
      if (!box && host) {
        box = document.createElement('div');
        box.id = 'szSync';
        box.className = 'sz-sync';
        host.appendChild(box);
      }
      return box;
    },
    /** bandeau « Calage » : état des trois repères et gestes possibles maintenant */
    szSyncRender() {
      const box = this.szSyncBox();
      if (!box) return;
      const d = this.dossier,
        sz = d && this.videoSeizure ? this.videoSeizure() : null;
      if (!sz || !sz.explorationId) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      const T = S.seizureTimes(d, sz),
        O = this.szSyncOpen(),
        gv = T.video && (S.byId(d.gallery || [], T.video.galleryId) || null),
        L = O.g ? S.syncOf(d, O.g.id) : null;
      const k = (on, txt, tip) => `<span class="szs-k${on ? ' on' : ''}" title="${esc(tip || '')}">${txt}</span>`;
      const clin = T.t0Abs
        ? `premier signe à ${esc(hms(T.t0Abs))} <span class="muted">(${T.t0From === 'video' ? 'd’après la vidéo' : 'posé sur le tracé'})</span>`
        : T.video
          ? `t = 0 à ${esc(mmss(T.video.t0))} de la vidéo`
          : 'non calé';
      const vid = O.g
        ? `${esc(O.g.title || 'vidéo')} · ${L && L.start ? 'calée sur l’heure' : 'heure inconnue'}`
        : gv
          ? `${esc(gv.title || 'vidéo')} <span class="muted">(fermée)</span>`
          : 'pas de vidéo';
      const trc = O.rec
        ? `${esc(O.rec.title || 'tracé')} · heure réelle connue`
        : O.traceNoClock
          ? 'tracé sans heure réelle'
          : 'pas de tracé à côté';
      const acts = [];
      const b = (a, label, tip, primary) =>
        acts.push(
          `<button class="mini-btn${primary ? ' primary' : ''}" data-s="${a}" title="${esc(tip)}">${label}</button>`
        );
      if (O.g && O.rec)
        b(
          'vt',
          '⇄ Vidéo = tracé',
          'Le même instant dans la vidéo et au curseur du tracé (artefact de mouvement, début clinique…) : la vidéo est calée sur l’heure du tracé ; deux points éloignés corrigent la dérive de la caméra.',
          !(L && L.start)
        );
      if (O.g) b('vc', 't = 0 ici (vidéo)', 'Premier signe clinique à cet instant de la vidéo.');
      if (O.rec) b('tc', 't = 0 au curseur', 'Premier signe clinique à l’heure du curseur du tracé (sans vidéo).');
      if (T.t0Abs && O.rec) b('gt', '↦ tracé au t = 0', 'Placer le curseur du tracé sur le premier signe.');
      if (T.t0Abs && O.g && L && L.start && !(T.video && T.video.galleryId === O.g.id))
        b(
          'gv',
          '↦ vidéo au t = 0',
          'La vidéo est calée sur l’heure : son t = 0 se déduit du premier signe déjà posé.',
          true
        );
      const notes = [];
      if (T.eegFromTimes != null && T.eegFromTimes !== T.eegTyped)
        notes.push(
          `Début EEG ${esc(sec(T.eegFromTimes))} du premier signe, d’après le tracé${T.eegTyped != null ? ` (saisi : ${esc(sec(T.eegTyped))})` : ''}. <button class="mini-btn" data-s="eeg">Reporter</button>`
        );
      if (T.conflict)
        notes.push(
          `<span class="warn-t">Le t = 0 posé sur le tracé et celui de la vidéo diffèrent de ${esc(sec(T.conflict))} : refaire « t = 0 ici » ou un point « Vidéo = tracé ».</span>`
        );
      // une ligne quand rien n'est ouvert ni à reprendre : la bibliothèque des signes garde sa place
      const open = acts.length > 0 || notes.length > 0;
      box.innerHTML = `<details class="szs"${open ? ' open' : ''}><summary><b>Calage</b> <span class="${T.t0Abs || T.video ? '' : 'muted'}">${clin}</span>${open ? '' : ' <span class="muted small">· vidéo ou tracé à côté pour caler</span>'}</summary><div class="szs-row">${k(!!(O.g && L && L.start), '▶ ' + vid, 'vidéo de la crise')}${k(!!O.rec, '〰 ' + trc, 'tracé posé à côté des vues')}</div>${acts.length ? `<div class="szs-acts">${acts.join('')}</div>` : ''}${notes.map(n => `<div class="szs-note small">${n}</div>`).join('')}</details>`;
      box.querySelectorAll('[data-s]').forEach(x => (x.onclick = () => this.szSyncAct(x.dataset.s)));
    },
    szSyncAct(a) {
      const d = this.dossier,
        sz = this.videoSeizure ? this.videoSeizure() : null;
      if (!d || !sz) return;
      const O = this.szSyncOpen(),
        T = S.seizureTimes(d, sz),
        meta = text => ({ kind: 'seizure', id: sz.id, text });
      if (a === 'vc' && this.videoSetT0) this.videoSetT0();
      else if (a === 'vt') {
        this.edit(meta('vidéo calée sur le tracé (même instant)'), () =>
          S.syncSameInstant(d, sz, { galleryId: O.g.id, tv: O.tv, abs: O.abs, recordingId: O.rec.id })
        );
        const L = S.syncOf(d, O.g.id);
        this.toast(
          `Vidéo calée sur le tracé : ${L.points.length} point${L.points.length > 1 ? 's' : ''}${L.drift ? ' · dérive corrigée' : ''}`,
          3500
        );
      } else if (a === 'tc') {
        // retours du 16 décembre : le t = 0 peut être le début EEG ; le curseur marque le premier signe clinique, à sa place
        // dans le chrono, et le début EEG déjà marqué sur le tracé se reporte seul
        if (this.persistWorkspace) this.persistWorkspace();
        const c = this.szFirstSign(sz);
        this.edit(meta('premier signe posé sur le tracé'), () => {
          S.syncSameInstant(d, sz, { abs: O.abs, recordingId: O.rec.id, clinic: true, t: c });
          if (sz.onsetAbs) S.setEegOnsetAbs(d, sz, sz.onsetAbs);
        });
        this.szReflect(sz);
        this.toast(`Premier signe à ${hms(O.abs)} (heure du tracé)`, 3000);
      } else if (a === 'gt' && T.t0Abs && this._iev) {
        const t = S.clockT(this._iev.rec.clock, T.t0Abs);
        if (t != null && this.ieegGotoT) this.ieegGotoT(null, t);
        if (t != null) this.setTime(0);
      } else if (a === 'gv' && T.t0Abs && O.g) {
        const tv = S.videoT(S.syncOf(d, O.g.id), T.t0Abs);
        if (tv == null || tv < 0 || (O.g.duration && tv > O.g.duration)) {
          this.toast('Le premier signe ne tombe pas dans cette vidéo', 3500);
          return;
        }
        this.edit(meta('t = 0 de la vidéo d’après le premier signe'), () =>
          S.syncSameInstant(d, sz, { galleryId: O.g.id, tv, clinic: true })
        );
        try {
          O.el.currentTime = tv;
        } catch (e) {
          /* lecteur pas encore prêt : la vidéo restera à sa place, le calage est enregistré */
        }
        if (this.videoSyncTime) this.videoSyncTime(true);
      } else if (a === 'eeg' && T.eegFromTimes != null) {
        const i = $('eegOnset');
        if (i) i.value = String(T.eegFromTimes);
        if (this.state && this.state.patient) this.state.patient.eeg_onset = T.eegFromTimes;
        this.changed();
      }
      this.szSyncRender();
    },
  };
  // ---------------------------------------------------------------- retours du 16 décembre (auteur)
  /* Clic droit sur le tracé posé à côté d'une crise → « Début de crise EEG ici » : le début EEG du chrono se cale sur
   * l'heure du tracé (S.setEegOnsetAbs), le t = 0 reste le premier évènement (clinique ou électrique), le chrono va au
   * début EEG et la frise défile. Le début EEG saisi au chrono déplace à son tour le trait du tracé (S.setEegOnsetT). */
  Object.assign(M, {
    /** premier signe clinique de la crise ouverte dans le chrono (s), 0 sans signe */
    szFirstSign(sz) {
      const ev = (this.state && this.state.events) || (sz && sz.events) || [];
      let c = null;
      for (const e of ev) if (e && isFinite(e.t)) c = c == null ? +e.t : Math.min(c, +e.t);
      return c == null ? 0 : c;
    },
    /** crise et tracé posés à côté, quand le tracé est bien celui de la crise ouverte */
    szDockedOf() {
      const V = this._iev,
        d = this.dossier,
        sid = this.ctx && this.ctx.seizureId;
      if (!V || !V.docked || !d || !sid || (V.szId && V.szId !== sid)) return null;
      const sz = S.byId(d.seizures || [], sid);
      return sz ? { V, sz, d } : null;
    },
    /** temps du tracé posé à côté du premier signe (marque « 1er signe » de la visionneuse), quand il diffère du début EEG */
    szT0Trace() {
      const o = this.szDockedOf();
      if (!o) return null;
      const { V, sz, d } = o,
        on = V.rec.marks && V.rec.marks.onset,
        c = this.szFirstSign(sz),
        eeg = this.state && this.state.patient ? this.state.patient.eeg_onset : sz.eeg_onset;
      if (!(this.state && this.state.events && this.state.events.length)) return null;
      const T = S.seizureTimes(d, sz);
      let t = null;
      if (T.t0Abs && V.rec.clock) {
        const t0 = S.clockT(V.rec.clock, T.t0Abs);
        if (t0 != null) t = t0 + c;
      } else if (on != null) t = on + (c - (eeg || 0));
      if (t == null || (on != null && Math.abs(t - on) < 0.05)) return null;
      return { t, label: '1er signe' };
    },
    /** l'état de la crise réécrit par le modèle (signes décalés, début EEG, fin) reporté dans l'écran ouvert */
    szReflect(sz) {
      if (!this.state || !sz) return;
      this.state.events = sz.events || [];
      this.state.patient.eeg_onset = sz.eeg_onset == null ? null : sz.eeg_onset;
      this.state.patient.seizure_end = sz.seizure_end == null ? null : sz.seizure_end;
      const i = $('eegOnset'),
        e = $('seizureEnd');
      if (i) i.value = sz.eeg_onset == null ? '' : String(sz.eeg_onset);
      if (e) e.value = sz.seizure_end == null ? '' : String(sz.seizure_end);
      this.changed();
      if (this.chrono && this.chrono.running && this.chronoToggle) this.chronoToggle();
      this.setTime(sz.eeg_onset != null ? sz.eeg_onset : 0, true);
      this.szSyncRender();
    },
    /** début de crise posé (ou déplacé) sur le tracé à côté → début EEG du chrono */
    szEegFromTrace(V) {
      const o = this.szDockedOf();
      if (!o || o.V !== V) return;
      const { sz, d } = o,
        tt = V.rec.marks && V.rec.marks.onset;
      if (tt == null) return;
      if (this.persistWorkspace) this.persistWorkspace();
      const abs = V.rec.clock ? S.clockAbs(V.rec.clock, tt) : null;
      if (!abs) {
        // tracé sans heure réelle : il reste calé par son début de crise ; le chrono va au début EEG
        this.setTime(sz.eeg_onset != null ? sz.eeg_onset : 0, true);
        return;
      }
      const r = this.edit({ kind: 'seizure', id: sz.id, text: 'début EEG posé sur le tracé' }, () =>
        S.setEegOnsetAbs(d, sz, abs)
      );
      this.szReflect(sz);
      if (r)
        this.toast(
          r.shift
            ? `Début EEG à ${hms(abs)} : ${r.shift < 0 ? 'avant le premier signe, il devient le t = 0' : 't = 0 ramené au premier signe'} (signes décalés de ${sec(-r.shift)})`
            : `Début EEG à ${hms(abs)} · ${sec(sz.eeg_onset || 0)} du t = 0`,
          4000
        );
    },
    /** début EEG saisi au chrono : t = 0 = premier évènement ; le trait du tracé suit quand l'heure est connue */
    szEegTyped() {
      const o = this.szDockedOf(),
        d = this.dossier,
        sid = this.ctx && this.ctx.seizureId,
        sz = d && sid ? S.byId(d.seizures || [], sid) : null;
      if (!sz || !this.state) return;
      const v = this.state.patient.eeg_onset;
      if (this.persistWorkspace) this.persistWorkspace();
      const r = this.edit({ kind: 'seizure', id: sz.id, text: 'début EEG saisi au chrono' }, () =>
        S.setEegOnsetT(d, sz, v)
      );
      if (o && sz.onsetAbs && o.V.rec.clock && this.ieegMarkSet) {
        const tt = S.clockT(o.V.rec.clock, sz.onsetAbs);
        if (tt != null && tt !== (o.V.rec.marks && o.V.rec.marks.onset)) {
          this._szMarkBusy = true;
          try {
            this.ieegMarkSet('onset', tt);
          } finally {
            this._szMarkBusy = false;
          }
        }
      }
      if (r && (r.shift || o)) this.szReflect(sz);
      if (r && r.shift) this.toast(`t = 0 ramené au premier évènement (signes décalés de ${sec(-r.shift)})`, 3500);
    },
    /** temps du tracé posé à côté au t = 0 de la crise, seulement quand le t = 0 est calé (heure réelle) ; sinon null :
     *  avant le calage, le curseur du tracé reste libre pour désigner « le même instant » que la vidéo */
    szTraceBase(o) {
      const { V, sz, d } = o,
        T = S.seizureTimes(d, sz);
      if (!(T && T.t0Abs && V.rec.clock)) return null;
      return S.clockT(V.rec.clock, T.t0Abs);
    },
    /** l'instant de la crise (chrono, frise, vidéo) reporté sur le tracé posé à côté : curseur, et page tournée quand il
     *  en sort ; redessin regroupé pendant la lecture. N'écrit rien. */
    szTraceFollow(t) {
      const o = this.szDockedOf();
      if (!o || t == null || !isFinite(t)) return;
      const b = this.szTraceBase(o);
      if (b == null) return;
      const V = o.V,
        tt = Math.max(0, Math.min(V.mem.duration, b + t));
      if (V.cursor != null && Math.abs(V.cursor - tt) < 1e-3) return;
      V.cursor = tt;
      if (tt < V.t || tt > V.t + V.page * 0.92) V.t = Math.max(0, Math.min(tt - V.page * 0.1, V.mem.duration - V.page));
      if (this._szTfRaf) return;
      this._szTfRaf = requestAnimationFrame(() => {
        this._szTfRaf = 0;
        if (this._iev === V) this.ieegDraw();
      });
    },
  });
  Object.assign(SV.app, M);
  SV.Bus.on('ieeg:cursor', function (tt, V) {
    const o = this.szDockedOf ? this.szDockedOf() : null;
    if (!o || o.V !== V) return;
    const b = this.szTraceBase(o);
    if (b == null) return;
    if (this.chrono && this.chrono.running && this.chronoToggle) this.chronoToggle();
    this.setTime(Math.round((tt - b) * 10) / 10);
  });
  SV.Bus.on('ieeg:mark', function (k, v, V) {
    if (k !== 'onset' || v == null || this._szMarkBusy || !V || !V.docked || !this.szEegFromTrace) return;
    this.szEegFromTrace(V);
  });
})(window.SV);
