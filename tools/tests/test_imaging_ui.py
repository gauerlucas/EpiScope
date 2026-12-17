#!/usr/bin/env python3
"""Écran Imagerie sur des images entièrement synthétiques (aucune donnée de patient) : import de deux NIfTI (T1 fantôme et
FLAIR synthétique de même repère), image de référence, nom libre d'une image, coupes, superposition d'une image recalée.
Réécrit pour la ligne v4 (12 décembre 2026) : l'ancienne version dépendait d'images d'exemple hors dépôt et ne vérifiait
rien.
    python3 tools/tests/test_imaging_ui.py        (après python3 tools/build.py)"""
import os, sys, tempfile, shutil, atexit
import numpy as np, nibabel as nib
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui_common import new_patient, import_images
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
URL = 'file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')
TMP = tempfile.mkdtemp(prefix='imaging_'); atexit.register(shutil.rmtree, TMP, True)
fails, errs = [], []


def check(c, msg):
    print(('  ok    ' if c else '  ÉCHEC  ') + msg)
    if not c: fails.append(msg[:90])


# T1 et FLAIR synthétiques : 96³ voxels de 2 mm centrés sur l'origine (cerveau r < 70 mm, scalp), contrastes inversés
N = 96; A = np.diag([2.0, 2.0, 2.0, 1.0]); A[:3, 3] = -N
r = np.linalg.norm(np.indices((N, N, N)).transpose(1, 2, 3, 0) * 2.0 - N + 1.0, axis=-1)
rng = np.random.default_rng(5)
t1 = np.where(r < 50, 140, np.where(r < 70, 80, np.where(r < 80, 150, 0))).astype(np.float32) + rng.normal(0, 3, r.shape).astype(np.float32)
fl = np.where(r < 50, 60, np.where(r < 70, 110, np.where(r < 80, 40, 0))).astype(np.float32) + rng.normal(0, 3, r.shape).astype(np.float32)
fl[(r < 70) & (np.abs(np.indices((N, N, N))[0] - 30) < 4)] = 200   # hypersignal d'essai, à gauche
P1, P2 = os.path.join(TMP, 'sub-img_T1w.nii.gz'), os.path.join(TMP, 'sub-img_FLAIR.nii.gz')
nib.save(nib.Nifti1Image(np.clip(t1, 0, None), A), P1); nib.save(nib.Nifti1Image(np.clip(fl, 0, None), A), P2)

with sync_playwright() as p:
    prof = tempfile.mkdtemp(); atexit.register(shutil.rmtree, prof, True)
    ctx = p.chromium.launch_persistent_context(prof, headless=True, locale='fr-FR', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], viewport={'width': 1600, 'height': 1000})
    pg = ctx.pages[0] if ctx.pages else ctx.new_page(); pg.set_default_timeout(60_000)
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'ESSAI Imagerie') if d.type == 'prompt' else d.accept())
    pg.goto(URL); pg.wait_for_timeout(2500)
    new_patient(pg)
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(800)
    import_images(pg, [P1, P2]); pg.wait_for_function('() => SV.app.dossier.imaging.length >= 2', timeout=120_000); pg.wait_for_timeout(1500)
    ims = pg.evaluate("() => SV.app.dossier.imaging.map(i => ({ m: i.modality, ref: !!i.ref, dims: (i.dims || []).slice(0, 3), file: i.file }))")
    check(sorted(i['m'] for i in ims) == ['FLAIR', 'T1'] and [i['m'] for i in ims if i['ref']] == ['T1'], f'deux images importées, T1 de référence ({ims})')
    check(all(i['dims'] == [96, 96, 96] for i in ims), 'dimensions lues dans les en-têtes NIfTI')
    check(all(i['file'] and 'sub-img' not in i['file'] for i in ims), f'fichiers rangés sous un nom du dossier, jamais sous le nom d’origine ({[i["file"] for i in ims]})')
    # nom libre d'une image : texte à côté du type (liste fermée)
    pg.evaluate("() => SV.app.edit({ what: 'test : nom libre' }, d => SV.Store.setImagingField(d.imaging.find(i => i.modality === 'FLAIR'), 'modalityName', 'FLAIR 3D'))")
    check(pg.evaluate("() => SV.Store.modalityText(SV.app.dossier.imaging.find(i => i.modality === 'FLAIR'))") == 'FLAIR 3D', 'nom libre d’une image (S.modalityText)')
    # superposition : FLAIR recalé (même repère, identité) affiché au-dessus du T1
    pg.evaluate("""() => SV.app.edit({ what: 'test : recalage identité' }, d => { const S = SV.Store, fl = d.imaging.find(i => i.modality === 'FLAIR');
        S.addRegVersion(d, fl, { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: S.refImaging(d).id, method: 'rapide' }); })""")
    lay = pg.evaluate("async () => { const A = SV.app, fl = A.dossier.imaging.find(i => i.modality === 'FLAIR'); A.addOverlay(fl.id); await A.renderSliceView(); return A.slices.layers.map(l => l.id + ':' + l.kind); }")
    pg.wait_for_timeout(1500)
    check(pg.evaluate("() => !!(SV.app.slices && SV.app.slices.el && SV.app.slices.el.isConnected && SV.app.slices.el.closest('#imPanel'))"), 'coupes affichées dans le panneau de l’écran Imagerie')
    check(len(lay) >= 2 and any(l.startswith('ov:') for l in lay), f'FLAIR recalé superposé au T1 dans les coupes ({lay})')
    ctx.close()

real = [e for e in errs if 'favicon' not in e]
print('erreurs console :', real[:10] if real else 'aucune')
if real: fails.append('erreurs console')
print(f'{len(fails)} échec(s)' + (' : ' + ' ; '.join(fails) if fails else ''))
sys.exit(1 if fails else 0)
