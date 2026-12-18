#!/usr/bin/env python3
"""Points de l'audit repris le 17 décembre (Chromium headless, Playwright ; données synthétiques, vidéo fabriquée par ffmpeg) :
   P25 bilans — étape en pastille qui ouvre la liste, « ~ » expliqué, suppression dans les détails ;
   P26 anatomie — une ligne d'état, les détails techniques repliés, pas de liste pour une seule anatomie ;
   P27 coupes — barre d'outils sur une ligne, zoom et options dans « ⋯ », colonne Images repliable ;
   P32 traitement à l'admission d'une SEEG repris du dossier, corrigé pour le rapport, repris de nouveau ;
   P16 vidéo d'un export anonymisé : vignette « vidéo non incluse », jamais « fichier absent ».
   python3 tools/tests/test_lot1712_ui.py   (après python3 tools/build.py)"""
import os, sys, tempfile, shutil, atexit, subprocess
import numpy as np, nibabel as nib
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui_common import new_patient, import_images
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TMP = tempfile.mkdtemp(prefix='lot1712_'); atexit.register(shutil.rmtree, TMP, True)
fails = []


def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg[:90])


# T1 synthétique (sphères), vidéo de 3 s (mire de ffmpeg)
N = 96; A = np.diag([2.0, 2.0, 2.0, 1.0]); A[:3, 3] = -N
r = np.linalg.norm(np.indices((N, N, N)).transpose(1, 2, 3, 0) * 2.0 - N + 1.0, axis=-1)
T1 = os.path.join(TMP, 'a_T1w.nii.gz')
nib.save(nib.Nifti1Image(np.where(r < 50, 140, np.where(r < 70, 80, np.where(r < 80, 150, 0))).astype(np.float32), A), T1)
VID = os.path.join(TMP, 'v.webm')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=10', '-t', '3', '-c:v', 'libvpx', VID], check=True)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_context(viewport={'width': 1280, 'height': 1024}, locale='fr-FR').new_page(); errs = []
    pg.set_default_timeout(60_000)
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1')")
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'LOT-1712') if d.type == 'prompt' else d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); new_patient(pg)

    # ---------------------------------------------------------------- P32 : traitement à l'admission
    pg.evaluate("""() => { const A = SV.app, S = SV.Store, d = A.dossier; A.edit({ kind: 'patient', text: 'essai : traitements' }, () => {
      d.patient.aeds = 'molécule A 100 mg × 2'; d.patient.aedsSince = '2026-06';
      S.addAed(d, { date: '2025-01', end: '2026-06', text: 'molécule B 50 mg' });
      const ex = S.addExploration(d, { kind: 'seeg' }); ex.start = '2026-03-10'; ex.end = '2026-03-20'; ex.status = 'done'; });
      const ex = d.explorations.find(e => e.kind === 'seeg'); A.go({ stage: 'ex:' + ex.id, view: 'apercu' }); }"""); pg.wait_for_timeout(1500)
    t = pg.evaluate("""() => { const c = document.querySelector('.sr-c-gen .sr-tr'); return c ? { v: c.querySelector('.sr-tr-v').textContent, src: c.querySelector('.lbl').textContent, ta: !!document.querySelector('.sr-c-gen [data-f=treatment]'), rep: SV.app.dossier.explorations.find(e => e.kind === 'seeg').report.treatment } : null; }""")
    check(t is not None and t['v'] == 'molécule B 50 mg' and 'historique' in t['src'] and not t['ta'] and not t['rep'], f'traitement à l’admission repris du dossier à la date de l’exploration (historique), sans rien écrire {t}')
    pg.click('.sr-c-gen .sr-tr-edit'); pg.wait_for_timeout(400)
    pg.fill('.sr-c-gen [data-f=treatment]', 'molécule B 50 mg, sevrage à J2'); pg.wait_for_timeout(600)
    t = pg.evaluate("() => ({ rep: SV.app.dossier.explorations.find(e => e.kind === 'seeg').report.treatment, back: !!document.querySelector('.sr-c-gen .sr-tr-back'), und: SV.Store.undeclaredEdits().length })")
    check(t['rep'] == 'molécule B 50 mg, sevrage à J2' and t['back'] and t['und'] == 0, f'« modifier » : corrigé pour le rapport seulement {t}')
    pg.click('.sr-c-gen .sr-tr-back'); pg.wait_for_timeout(400)
    t = pg.evaluate("() => ({ rep: SV.app.dossier.explorations.find(e => e.kind === 'seeg').report.treatment, tr: !!document.querySelector('.sr-c-gen .sr-tr'), n: document.querySelectorAll('.sr-c-gen [data-f]').length })")
    check(t['rep'] == '' and t['tr'] and t['n'] == 2, f'« reprendre le dossier » efface la correction {t}')

    # ---------------------------------------------------------------- P25 : bilans
    pg.evaluate("""() => { const A = SV.app, S = SV.Store, d = A.dossier; A.edit({ kind: 'exam', text: 'essai : bilan' }, () => { S.addExam(d, { kind: 'mri', title: 'IRM 3T', date: '2026-02-01', text: 'essai', conclusion: 'normale' }); });
      A.go({ stage: 'dossier', view: 'bilans' }); }"""); pg.wait_for_timeout(1200)
    e = pg.evaluate("""() => { const c = document.querySelector('.card.exam'); return { chip: (c.querySelector('.ex-stage') || {}).textContent, sel: !!c.querySelector('select[data-a=stage]'), rm: !!c.querySelector('[data-a=rm]'), est: (c.querySelector('.dtf-e') || {}).title || '' }; }""")
    check(e['chip'] == 'à rattacher ▾' and not e['sel'] and not e['rm'] and 'date approximative' in e['est'], f'bilan replié : étape en pastille, pas de ✕, « ~ » expliqué {e}')
    pg.click('.card.exam .ex-stage'); pg.wait_for_timeout(300)
    items = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent)")
    check(any(i.startswith('SEEG 1') and '10/03/2026' in i for i in items) and '✓ — à rattacher plus tard' in items, f'la pastille ouvre la liste des étapes, datées {items}')
    pg.locator('.ctx-menu .ctx-item', has_text='SEEG 1').click(); pg.wait_for_timeout(500)
    e = pg.evaluate("() => ({ chip: document.querySelector('.card.exam .ex-stage').textContent, ex: SV.app.dossier.exams[0].explorationId === SV.app.dossier.explorations.find(x => x.kind === 'seeg').id })")
    check(e['ex'] and e['chip'].startswith('SEEG 1 · 10/03/2026'), f'étape choisie, pastille à jour {e}')
    pg.click('.card.exam [data-a=t]'); pg.wait_for_timeout(400)
    check(pg.evaluate("() => !!document.querySelector('.card.exam .exam-foot [data-a=rm]')"), 'suppression dans les détails du bilan ouvert')
    pg.click('.card.exam .exam-foot [data-a=rm]'); pg.wait_for_timeout(600)
    check(pg.evaluate("() => SV.app.dossier.exams.length === 0 && (SV.app.dossier.trash || []).some(t => t.kind === 'exam')"), 'bilan supprimé, rangé dans la corbeille')

    # ---------------------------------------------------------------- P27 : barre des coupes, colonne Images
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(800)
    import_images(pg, [T1]); pg.wait_for_function('() => SV.app.dossier.imaging.length >= 1', timeout=120_000); pg.wait_for_timeout(2500)
    bar = pg.evaluate("""() => { const b = document.querySelector('#imPanel .ip-bar'), k = [...b.children].filter(c => c.offsetWidth);
      return { one: k[k.length - 1].offsetTop - k[0].offsetTop < 4, zoom: !!b.querySelector('[data-a=zin]'), more: !!b.querySelector('[data-a=more]'), untitled: [...b.querySelectorAll('button')].filter(x => !x.title && !x.closest('[title]')).map(x => x.textContent) }; }""")
    check(bar['one'] and not bar['zoom'] and bar['more'] and not bar['untitled'], f'barre des coupes sur une ligne, chaque bouton avec son infobulle, zoom dans « ⋯ » {bar}')
    pg.click('#imPanel [data-a=more]'); pg.wait_for_timeout(300)
    z0 = pg.evaluate('() => SV.app.slices.zoom'); pg.click('.ip-more [data-a=zin]'); pg.wait_for_timeout(200)
    check(pg.evaluate('() => SV.app.slices.zoom') > z0, 'zoom + depuis « ⋯ »')
    pg.keyboard.press('Escape')
    w0 = pg.evaluate("() => document.getElementById('imPanel').offsetWidth")
    pg.click('#imLeftToggle'); pg.wait_for_timeout(800)
    f = pg.evaluate("() => ({ col: document.querySelector('.im-grid3').classList.contains('left-collapsed'), w: document.getElementById('imPanel').offsetWidth, ls: localStorage.getItem('sv_im_left'), open: !!document.querySelector('#imLeftOpen').offsetWidth })")
    check(f['col'] and f['w'] > w0 + 150 and f['ls'] == '0' and f['open'], f'colonne Images repliée : coupes élargies ({w0} → {f["w"]} px), réglage gardé {f}')
    pg.click('#imLeftOpen'); pg.wait_for_timeout(800)
    check(not pg.evaluate("() => document.querySelector('.im-grid3').classList.contains('left-collapsed')"), 'colonne Images dépliée')

    # ---------------------------------------------------------------- P26 : anatomie en service (fiche d'essai, fichiers absents)
    a = pg.evaluate("""() => { const A = SV.app, S = SV.Store, d = A.dossier, ref = S.refImaging(d); d.anatomy = { id: 'anat-essai', code: 'anat-0001', status: 'done', refImagingId: ref.id, date: '2026-12-17T10:00:00Z', qc: { regions: 160, structures: 18, vertices: [120000, 118000] }, fit: { rms: 2.1, n: 12 }, segmentation: { method: 'net', name: 'réseau' } };
      const box = document.createElement('div'); document.body.appendChild(box); A.renderAnatomyCard(box);
      const out = { svc: box.querySelector('.an-svc').textContent, vd: box.querySelector('.an-vd').textContent, det: box.querySelector('details.an-det summary').textContent, open: box.querySelector('details.an-det').open, tech: box.querySelector('details.an-det').textContent, rows: box.querySelectorAll('.anl-row').length, prim: [...box.querySelectorAll('button.primary')].filter(b => !b.closest('[hidden]')).map(b => b.textContent), notes: [...box.querySelectorAll('.an-sum > .note')].length };
      box.remove(); delete d.anatomy; return out; }""")
    check(a['svc'].startswith('Anatomie en service :') and '2026-' not in a['svc'] and a['vd'] == 'à vérifier' and a['det'] == 'Détails techniques' and not a['open'] and '160/162 régions VEP' in a['tech'] and a['rows'] == 0 and a['prim'] == ['Voir en 3D'] and a['notes'] == 1, f'anatomie : une ligne d’état, l’alerte (fichiers absents), détails techniques repliés, un bouton principal {a}')

    # ---------------------------------------------------------------- P16 : vidéo d'un export anonymisé
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'galerie' })"); pg.wait_for_timeout(600)
    pg.set_input_files('.gal-drop input[type=file]', VID)
    pg.wait_for_function("() => (SV.app.dossier.gallery || []).some(g => /^video\\//.test(g.mime || '') && g.thumb)", timeout=120_000); pg.wait_for_timeout(1500)
    pg.evaluate("() => document.querySelectorAll('.modal .close').forEach(b => b.click())"); pg.wait_for_timeout(300)
    pg.evaluate("""async () => { const L = SV.Library; await SV.app.flushSave(); const blob = await L.exportBundle(SV.app.dossier, { anon: true }); const B = await L.readBundle(blob); const imp = await L.importBundle(B, 'copy'); await SV.app.openDossier(imp.id, { quiet: true }); }""")
    pg.wait_for_timeout(1500)
    g = pg.evaluate("() => { const g = SV.app.dossier.gallery.find(x => /^video\\//.test(x.mime || '')); return { file: g.file, thumb: g.thumb, missing: g.missing }; }")
    check(g['file'] == '' and g['thumb'] == '' and 'non incluse' in (g['missing'] or ''), f'export anonymisé : ni la vidéo ni sa vignette (une image de la vidéo) {g}')
    pg.evaluate("() => { document.querySelectorAll('.modal .close').forEach(b => b.click()); SV.app.go({ stage: 'dossier', view: 'galerie' }); }"); pg.wait_for_timeout(1500)
    v = pg.evaluate("""async () => { const it = document.querySelector('.gal-item.video'), src = it.querySelector('img').src; return { svg: decodeURIComponent(src).includes('vidéo non incluse'), play: !!it.querySelector('.gal-play'), absent: document.body.innerText.includes('Fichier absent') }; }""")
    check(v['svg'] and not v['play'] and not v['absent'], f'galerie : vignette « vidéo non incluse », sans bouton de lecture ni « fichier absent » {v}')
    pg.click('.gal-item.video .gal-img'); pg.wait_for_timeout(800)
    txt = pg.evaluate('() => document.body.innerText'); print('   ', [l for l in txt.split('\n') if 'non incluse' in l or 'absent' in l][:3])
    check('Vidéo non incluse (export anonymisé)' in txt and 'Fichier absent' not in txt, 'ouverte : la raison est dite, pas « fichier absent »')
    errs = [x for x in errs if 'favicon' not in x]
    check(not errs, f'aucune erreur de la console {errs[:3]}')
    b.close()
print('\n' + (f'{len(fails)} ÉCHEC(S)' if fails else 'tout est bon'))
sys.exit(1 if fails else 0)
