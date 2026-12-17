#!/usr/bin/env python3
"""Écran d'une crise : le tracé posé à côté des vues suit l'instant de la crise — curseur synchronisé avec le chrono, la
   frise et la vidéo, page tournée quand il en sort ; un clic sur le tracé cale le chrono ; 10 s par page à côté des vues,
   page d'avant rendue en grand. Données synthétiques : EDF+D de make_synth_edfd.py (début 23:30:00).
   python3 tools/tests/test_trace_follow_ui.py      (après python3 tools/build.py)"""
import os, sys, shutil, subprocess, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TMP = tempfile.mkdtemp(prefix='episcope-follow-')
EDF = os.path.join(TMP, 'trace.edf')
subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'tests', 'make_synth_edfd.py'), EDF], check=True, capture_output=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)

STATE = """(z) => { const A = SV.app, sz = SV.Store.byId(A.dossier.seizures, z), V = A._iev;
  return { eeg: sz.eeg_onset, t0Abs: sz.t0Abs || null, onsetAbs: sz.onsetAbs || null, ev: sz.events.map(e => e.t),
    field: document.getElementById('eegOnset').value, mark: V && V.rec.marks ? V.rec.marks.onset : null,
    tl: [...document.querySelectorAll('.sv-tl-tick')].map(x => x.textContent).filter(x => /EEG|signe/.test(x)),
    marks: V ? A.ieegMarks().map(m => m.label) : [], t: A.ui.t,
    markAbs: V && V.rec.marks && V.rec.marks.onset != null ? SV.Store.clockAbs(V.rec.clock, V.rec.marks.onset) : null,
    gap: sz.t0Abs && sz.onsetAbs ? SV.Store.isoDiff(sz.t0Abs, sz.onsetAbs) : null }; }"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    pg.evaluate("""async () => { await SV.Library.saveSettings({ site: 'TST' }); const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'ZER' }), ex = S.addExploration(d, { kind: 'eeg', start: '2021-06-01' });
      await L.save(d); await SV.app.openDossier(d.id, { quiet: true, ctx: { explorationId: ex.id } });
      const i = document.createElement('input'); i.type = 'file'; i.id = 'fe'; document.body.appendChild(i); }""")
    pg.wait_for_timeout(1000); pg.set_input_files('#fe', EDF)
    pg.evaluate("async () => { await SV.app.ieegImport([...document.getElementById('fe').files]); await SV.app.flushSave(); }")
    pg.wait_for_timeout(2500)
    z = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = A.ieegEx(), r = ex.recordings[0];
      const z = A.edit({ kind: 'exploration', id: ex.id, text: 'crise d’essai' }, () => { const z = S.addSeizure(d, ex.id, { label: 'Crise Z', datetime: '2021-06-02T23:37' });
        z.events = [{ id: 1, sign_id: 'loss_of_awareness', t: 0, dur: 10, side: '' }, { id: 2, sign_id: 'eye_version', t: 4, dur: 3, side: 'L' }];
        A.recActivate(r, { sz: z.id }); return z; });
      if (A.ieegClose) A.ieegClose(true); await A.flushSave(); return z.id; }""")
    pg.evaluate("(z) => SV.app.openSeizure(z)", z); pg.wait_for_timeout(2000)
    pg.evaluate("async () => { await SV.app.szDock(true); }"); pg.wait_for_timeout(2500)
    st = "() => { const V = SV.app._iev; return { page: V.page, t: V.t, cur: V.cursor, sel: V.el.querySelector('.ie-page').value, ui: SV.app.ui.t, docked: !!V.docked }; }"
    s = pg.evaluate(st)
    check(s['docked'] and s['page'] == 10 and s['sel'] == '10', f'tracé posé à côté : 10 s par page {s}')
    # début EEG marqué sur le tracé à 450 s ; t = 0 de la crise = ce début
    pg.evaluate("() => { const A = SV.app; A.ieegMarkSet('onset', 450); }"); pg.wait_for_timeout(800)
    pg.evaluate("() => SV.app.setTime(4)"); pg.wait_for_timeout(300)
    s = pg.evaluate(st)
    check(s['cur'] is not None and abs(s['cur'] - 454) < 0.05 and s['t'] <= 454 <= s['t'] + s['page'], f'chrono à 4 s → curseur du tracé à 454 s, dans la page {s}')
    pg.evaluate("() => SV.app.setTime(30)"); pg.wait_for_timeout(300)
    s = pg.evaluate(st)
    check(abs(s['cur'] - 480) < 0.05 and s['t'] <= 480 <= s['t'] + s['page'], f'chrono à 30 s : page tournée, curseur à 480 s {s}')
    # clic sur le tracé → chrono et frise calés sur cet instant
    xy = pg.evaluate("() => { const V = SV.app._iev, r = V.cv.getBoundingClientRect(), G = V.geo; return [r.left + G.x0 + (V.t + 2 - V.t) * G.k, r.top + G.TOP + G.laneH * 1.5, V.t + 2]; }")
    pg.mouse.click(xy[0], xy[1]); pg.wait_for_timeout(400)
    s = pg.evaluate(st)
    check(abs(s['ui'] - round(xy[2] - 450, 1)) < 0.15, f'clic sur le tracé à {xy[2]:.1f} s → chrono à {s["ui"]} s')
    tl = pg.evaluate("() => SV.app.tl.t != null ? SV.app.tl.t : null")
    check(tl is None or abs(tl - s['ui']) < 0.01, f'frise au même instant ({tl})')
    # en grand : la page d'avant revient
    pg.evaluate("() => SV.app.ieegDockOut(SV.app._iev)"); pg.wait_for_timeout(500)
    s = pg.evaluate(st)
    check(not s['docked'] and s['page'] == 20, f'tracé en grand : page d’avant rendue {s}')
    pg.evaluate("async () => { await SV.app.flushSave(); }")
    und = pg.evaluate("() => SV.Store.undeclaredEdits ? SV.Store.undeclaredEdits() : []")
    check(not und, f'aucune modification non déclarée {str(und)[:300]}')
    errs = [x for x in errs if 'favicon' not in x]
    check(not errs, f'aucune erreur dans la console : {errs[:3]}')
    b.close()
shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{len(fails)} échec(s)'); sys.exit(1 if fails else 0)
