#!/usr/bin/env python3
"""Retours du 16 décembre — écran d'une crise : clic droit sur le tracé posé à côté → « Début de crise EEG ici », calé sur
   le chrono et la frise ; t = 0 = premier évènement (clinique ou électrique), délais recalculés, heures réelles gardées ;
   début EEG saisi au chrono → trait du tracé déplacé ; signes de négligence dans la banque ; liste des signes sans pastille
   étirée. Données synthétiques : EDF+D de make_synth_edfd.py (début 23:30:00).
   python3 tools/tests/test_lot1612_crise_ui.py      (après python3 tools/build.py)"""
import os, sys, shutil, subprocess, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TMP = tempfile.mkdtemp(prefix='episcope-1612-')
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
    # clic droit sur le tracé à 23:37:30 (t = 450 s du tracé)
    pg.evaluate("() => { const A = SV.app, V = A._iev; V.t = 440; A.ieegDraw(); }"); pg.wait_for_timeout(400)
    xy = pg.evaluate("() => { const V = SV.app._iev, r = V.cv.getBoundingClientRect(), G = V.geo; return [r.left + G.x0 + (450 - V.t) * G.k, r.top + G.TOP + G.laneH * 1.5]; }")
    pg.mouse.click(xy[0], xy[1], button='right'); pg.wait_for_timeout(300)
    items = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu button')].map(b => b.textContent)")
    check('Début de crise EEG ici' in items, f'menu du clic droit : « Début de crise EEG ici » {items[:4]}')
    pg.click(".ctx-menu button:has-text('Début de crise EEG ici')"); pg.wait_for_timeout(800)
    s = pg.evaluate(STATE, z)
    check(s['eeg'] == 0 and s['field'] == '0' and s['ev'] == [0, 4], f'début EEG à 0 dans le chrono, signes inchangés {s}')
    m0 = s['mark']
    check(m0 is not None and abs(m0 - 450) < 0.2 and (s['onsetAbs'] or '').startswith('2021-06-02T23:37:') and s['onsetAbs'] == s['markAbs'] and s['gap'] == 0, f'heures réelles du tracé : début EEG = t = 0 {s["onsetAbs"]} {s["t0Abs"]}')
    check('début EEG' in s['tl'], f'frise : repère « début EEG » {s["tl"]}')
    # le premier signe est en fait 5 s après le début électrique : curseur à 455 s, « t = 0 au curseur »
    pg.evaluate("(m) => { const A = SV.app, V = A._iev; V.cursor = m + 5; A.ieegDraw(); A.szSyncRender(); }", m0); pg.wait_for_timeout(300)
    pg.click('#szSync [data-s=tc]'); pg.wait_for_timeout(800)
    s = pg.evaluate(STATE, z)
    check(s['eeg'] == 0 and s['ev'] == [5, 9], f'début EEG avant le premier signe : il devient le t = 0, signes décalés de +5 s {s["eeg"]} {s["ev"]}')
    check(s['gap'] == 0 and s['onsetAbs'] == s['markAbs'], f't = 0 à l’heure du début EEG {s["t0Abs"]} {s["onsetAbs"]}')
    check('1er signe' in s['tl'] and 'début EEG' in s['tl'], f'frise : début EEG et premier signe {s["tl"]}')
    check('1er signe' in s['marks'] and 'début EEG' in s['marks'], f'tracé : début EEG et premier signe {s["marks"]}')
    # début EEG saisi au chrono, après le premier signe : t = 0 revient au premier signe, le trait du tracé suit
    pg.fill('#eegOnset', '8'); pg.dispatch_event('#eegOnset', 'change'); pg.wait_for_timeout(800)
    s = pg.evaluate(STATE, z)
    check(s['eeg'] == 3 and s['field'] == '3' and s['ev'] == [0, 4], f'début EEG saisi à 8 s : t = 0 = premier signe, EEG à +3 s {s["eeg"]} {s["ev"]}')
    check(s['mark'] is not None and abs(s['mark'] - (m0 + 8)) < 0.01, f'trait du tracé déplacé de 8 s ({m0} → {s["mark"]})')
    check(s['gap'] == 3 and s['onsetAbs'] == s['markAbs'], f'heures réelles : début EEG 3 s après le t = 0, au trait du tracé {s["onsetAbs"]} {s["t0Abs"]}')
    pg.evaluate("async () => { await SV.app.flushSave(); }")
    und = pg.evaluate("() => SV.Store.undeclaredEdits ? SV.Store.undeclaredEdits() : []")
    check(not und, f'aucune modification non déclarée {str(und)[:300]}')
    # banque des signes : négligence ; liste courte sans pastille étirée
    pg.fill('#search', 'néglig'); pg.wait_for_timeout(300)
    found = pg.evaluate("() => [...document.querySelectorAll('#palette .chip')].map(c => c.textContent)")
    check(any('héminégligence' in x for x in found) and any('Orientation du regard' in x for x in found) and any('Sous-utilisation' in x for x in found), f'signes de négligence trouvés {found}')
    pg.fill('#search', 'clign'); pg.wait_for_timeout(300)
    hs = pg.evaluate("() => [...document.querySelectorAll('#palette .chip')].map(c => Math.round(c.getBoundingClientRect().height))")
    check(hs and max(hs) < 40, f'pastille de résultat à sa hauteur ({hs} px)')
    if os.environ.get('SHOT'): pg.screenshot(path=os.environ['SHOT'])
    errs = [x for x in errs if 'favicon' not in x]
    check(not errs, f'aucune erreur dans la console : {errs[:3]}')
    b.close()
shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{len(fails)} échec(s)'); sys.exit(1 if fails else 0)
