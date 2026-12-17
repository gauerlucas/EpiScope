#!/usr/bin/env python3
"""Audit P42 (choix de l'auteur, 15 décembre) — calage d'une crise dans son écran : bandeau « Calage », vidéo ouverte à
   côté, tracé posé à côté des vues, « Vidéo = tracé » (point de synchronisation), « t = 0 ici », début EEG déduit et
   reporté ; regarder n'écrit rien. Données synthétiques : EDF+D de make_synth_edfd.py (début 23:30:00), vidéo de mire
   sans heure dans le nom, générée par ffmpeg (test sauté sans ffmpeg).
   python3 tools/tests/test_seizure_sync_ui.py      (après python3 tools/build.py)"""
import os, sys, shutil, subprocess, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
if not shutil.which('ffmpeg'): print('ffmpeg absent : test sauté'); raise SystemExit(0)
TMP = tempfile.mkdtemp(prefix='episcope-cal-')
EDF, VID = os.path.join(TMP, 'trace.edf'), os.path.join(TMP, 'camera.webm')
subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'tests', 'make_synth_edfd.py'), EDF], check=True, capture_output=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=5:duration=300', '-c:v', 'libvpx', '-b:v', '100k', VID], check=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)

BAR = "() => { const b = document.getElementById('szSync'); return b && !b.hidden ? { text: b.textContent.replace(/\\s+/g, ' '), acts: [...b.querySelectorAll('[data-s]')].map(x => x.dataset.s), open: !!b.querySelector('details[open]') } : null; }"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    pg.evaluate("""async () => { await SV.Library.saveSettings({ site: 'TST' }); const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'CAL' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01' });
      await L.save(d); await SV.app.openDossier(d.id, { quiet: true, ctx: { explorationId: ex.id } });
      for (const id of ['fe', 'fv']) { const i = document.createElement('input'); i.type = 'file'; i.id = id; document.body.appendChild(i); } }""")
    pg.wait_for_timeout(1000); pg.set_input_files('#fe', EDF); pg.set_input_files('#fv', VID)
    pg.evaluate("async () => { await SV.app.ieegImport([...document.getElementById('fe').files]); await SV.app.galleryAdd([...document.getElementById('fv').files], { explorationId: SV.app.ieegEx().id }); await SV.app.flushSave(); }")
    pg.wait_for_timeout(2500)
    ids = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = A.ieegEx(), r = ex.recordings[0];
      const z = A.edit({ kind: 'exploration', id: ex.id, text: 'crise d’essai' }, () => { const z = S.addSeizure(d, ex.id, { label: 'Crise C' }); A.recActivate(r, { sz: z.id }); r.marks = Object.assign(r.marks || {}, { onset: 451, end: 480 }); return z; });
      if (A.ieegClose) A.ieegClose(true); await A.flushSave(); return { z: z.id, g: d.gallery.find(x => /^video/.test(x.mime)).id, links: (d.syncLinks || []).length }; }""")
    check(ids['links'] == 0, 'vidéo sans heure dans son nom : non calée')
    pg.evaluate("(z) => SV.app.openSeizure(z)", ids['z']); pg.wait_for_timeout(2000)
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier))")
    s0 = pg.evaluate(BAR)
    check(s0 and 'Calage' in s0['text'] and 'non calé' in s0['text'] and not s0['acts'] and not s0['open'], f'bandeau « Calage » : une ligne, rien d’ouvert, aucun geste {s0}')
    # vidéo ouverte à côté, puis tracé posé à côté des vues (dans n'importe quel ordre)
    pg.evaluate("async (g) => { const A = SV.app; await A.videoOpen(SV.Store.byId(A.dossier.gallery, g)); }", ids['g']); pg.wait_for_timeout(1500)
    s1 = pg.evaluate(BAR)
    check(s1 and 'heure inconnue' in s1['text'] and s1['acts'] == ['vc'], f'vidéo seule : « t = 0 ici » {s1 and s1["acts"]}')
    pg.evaluate("async () => { await SV.app.szDock(true); }"); pg.wait_for_timeout(2500)
    s2 = pg.evaluate(BAR)
    check(s2 and 'heure réelle connue' in s2['text'] and s2['acts'][:1] == ['vt'] and 'tc' in s2['acts'], f'vidéo et tracé : « Vidéo = tracé » proposé d’abord {s2 and s2["acts"]}')
    check(pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier))") == sig0, 'ouvrir la crise, la vidéo et le tracé n’écrit rien')
    # même instant : 1:19 de la vidéo = 23:37:00 au curseur du tracé
    pg.evaluate("() => { const A = SV.app, V = A._iev; V.cursor = 421; V.t = 400; A.ieegDraw(); const el = A._vid.el; el.pause(); el.currentTime = 79; }"); pg.wait_for_timeout(800)
    pg.click('#szSync [data-s=vt]'); pg.wait_for_timeout(600)
    L = pg.evaluate("(g) => { const l = SV.Store.syncOf(SV.app.dossier, g); return l && [l.start, l.method, l.points.length]; }", ids['g'])
    check(L == ['2021-06-02T23:35:41.000', 'points', 1], f'« Vidéo = tracé » : vidéo calée sur l’heure du tracé {L}')
    # t = 0 à cet instant de la vidéo → premier signe à 23:37:00 ; début EEG marqué à 23:37:30 → +30 s, à reporter
    pg.click('#szSync [data-s=vc]'); pg.wait_for_timeout(800)
    s3 = pg.evaluate(BAR)
    check(s3 and '23:37:00' in s3['text'] and 'eeg' in s3['acts'] and '+30,0 s' in s3['text'], f'premier signe d’après la vidéo, début EEG déduit {s3 and s3["text"][:200]}')
    pg.click('#szSync [data-s=eeg]'); pg.wait_for_timeout(800)
    e = pg.evaluate("async (z) => { await SV.app.flushSave(); return [document.getElementById('eegOnset').value, SV.Store.byId(SV.app.dossier.seizures, z).eeg_onset]; }", ids['z'])
    check(e[0] == '30' and e[1] == 30, f'début EEG reporté dans la crise {e}')
    s4 = pg.evaluate(BAR)
    check(s4 and 'eeg' not in s4['acts'], 'une fois reporté, le début EEG n’est plus proposé')
    # le tracé va au t = 0
    pg.evaluate("() => { const V = SV.app._iev; V.cursor = 100; V.t = 90; SV.app.ieegDraw(); SV.app.szSyncRender(); }"); pg.wait_for_timeout(400)
    pg.click('#szSync [data-s=gt]'); pg.wait_for_timeout(500)
    if os.environ.get('SHOT'): pg.screenshot(path=os.environ['SHOT'])
    c = pg.evaluate("() => Math.round(SV.app._iev.cursor)")
    check(c == 421, f'« ↦ tracé au t = 0 » : curseur sur le premier signe ({c})')
    und = pg.evaluate("() => SV.Store.undeclaredEdits ? SV.Store.undeclaredEdits() : []")
    check(not und, f'aucune modification non déclarée {str(und)[:300]}')
    pg.screenshot(path=os.environ.get('SHOT') or os.path.join(TMP, 'calage.png'))
    errs = [x for x in errs if 'favicon' not in x]
    check(not errs, f'aucune erreur dans la console : {errs[:3]}')
    b.close()
shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{len(fails)} échec(s)'); sys.exit(1 if fails else 0)
