#!/usr/bin/env python3
"""Segmentation SIAM importée, de bout en bout dans le navigateur (aucune donnée de patient) : T1 fantôme
(tools/tests/phantom.py) et carte regroupée All_lab_AssN synthétique tirée des tissus du fantôme (gyrus par secteur,
hippocampe, ventricule, anomalie) ; « Importer une segmentation… » → méthode atlas à tissus et structures imposés,
régions de Desikan ramenées dans les gyrus SIAM, parcellation VEP, surfaces ; relu après rechargement.
    python3 tools/tests/test_siam_ui.py      (après python3 tools/build.py ; nibabel, numpy)"""
import os, sys, json, tempfile, time, shutil, atexit
import numpy as np
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui_common import new_patient, import_images
from phantom import phantom
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
URL = 'file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')
errs, fails = [], []


def check(c, msg):
    print(('  ok    ' if c else '  ÉCHEC  ') + msg, flush=True)
    if not c: fails.append(msg[:90])


def siam_assn(lab):
    """carte All_lab_AssN synthétique : étiquettes de SIAM (src/imaging/siam.js) posées sur les tissus du fantôme"""
    n = lab.shape[0]
    g = np.indices(lab.shape, dtype=np.float32) - n / 2 + 0.5
    x, y, z = g[0], g[1] - 8, g[2] - 10
    R = x >= 0
    out = np.zeros(lab.shape, np.int16)
    side = lambda r_lab, l_lab: np.where(R, r_lab, l_lab)
    out[lab == 1] = side(1, 2)[lab == 1]                                   # LCR
    out[lab == 3] = side(153, 154)[lab == 3]                               # SB
    gm = lab == 2
    # gyrus par secteur : frontal supérieur, frontal moyen, précentral, pariétal supérieur, temporal moyen, occipital
    sect = np.select(
        [z < -25, y > 45, y > 10, y > -15, y > -50],
        [side(89, 90), side(121, 122), side(77, 78), side(115, 116), side(129, 130)],
        side(79, 80))
    out[gm] = sect[gm]
    def ball(c, r, v):
        m = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2 <= r * r
        out[m & (lab > 1)] = v
    ball((-25, -15, -20), 7, 304)                                          # hippocampe gauche (corps)
    ball((25, -15, -20), 7, 303)                                           # hippocampe droit
    ball((-24, 2, -22), 5, 310)                                            # amygdale gauche
    ball((8, 0, 12), 5, 195); ball((-8, 0, 12), 5, 196)                    # corps des ventricules latéraux
    ball((35, 30, 25), 6, 358)                                             # anomalie (Tumor_core)
    return out


with sync_playwright() as p:
    import nibabel as nib
    tmp = tempfile.mkdtemp(prefix='siam_'); atexit.register(shutil.rmtree, tmp, True)
    t1, lab, A = phantom(256)
    T1 = os.path.join(tmp, 'sub-fantome_T1w.nii.gz'); nib.save(nib.Nifti1Image(t1, A), T1)
    SEG = os.path.join(tmp, 'All_lab_AssN_sub-fantome_T1w.nii.gz'); nib.save(nib.Nifti1Image(siam_assn(lab), A), SEG)
    prof = tempfile.mkdtemp(); atexit.register(shutil.rmtree, prof, True)
    ctx = p.chromium.launch_persistent_context(prof, headless=True, locale='fr-FR', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=6000'], viewport={'width': 1600, 'height': 1000})
    pg = ctx.new_page(); pg.set_default_timeout(1800_000)
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'SIAM-TEST') if d.type == 'prompt' else d.accept())
    pg.goto(URL); pg.wait_for_timeout(2500); new_patient(pg)
    pg.evaluate("SV.app.showScreen('imaging')"); pg.wait_for_timeout(500)
    import_images(pg, [T1])
    pg.wait_for_function("()=>SV.app.dossier.imaging.length>=1", timeout=600_000); pg.wait_for_timeout(1500)
    t0 = time.time()
    pg.evaluate("()=>{ window.__anat='run'; const c=SV.app.computeAnatomy.bind(SV.app); SV.app.computeAnatomy=o=>c(o).then(r=>{window.__anat='ok';return r;}, e=>{window.__anat='ERR '+e.message;}); }")
    with pg.expect_file_chooser() as fc:
        pg.evaluate("()=>SV.app.pickSegImport()")
    fc.value.set_files(SEG)
    while pg.evaluate("()=>window.__anat") == 'run' or pg.evaluate("()=>!!SV.app.ui.anatJob"):
        time.sleep(3)
    print('résultat', pg.evaluate("()=>window.__anat"), '%.0f s' % (time.time() - t0))
    an = pg.evaluate("()=>SV.app.dossier.anatomy")
    seg = (an or {}).get('segmentation') or {}
    imp = seg.get('import') or {}
    print(json.dumps({'method': seg.get('method'), 'import': imp}, ensure_ascii=False)[:900])
    check(pg.evaluate("()=>window.__anat") == 'ok' and an and an.get('status') == 'done', 'anatomie calculée depuis la carte SIAM')
    check(seg.get('method') == 'import' and imp.get('kind') == 'siam' and imp.get('variant') == 'assn', 'segmentation notée « importée (SIAM, All_lab_AssN) »')
    check((imp.get('lesionCm3') or 0) > 0.5, 'anomalie de SIAM comptée : %s cm³' % imp.get('lesionCm3'))
    rf = imp.get('refine') or {}
    check(rf.get('kept', 0) + rf.get('moved', 0) + rf.get('filled', 0) > 10000, 'cortex ramené dans les gyrus SIAM : %s' % json.dumps(rf))
    qc = pg.evaluate("()=>{ const an=SV.app.dossier.anatomy; return an && an.qc ? an.qc : null; }") or {}
    check(qc.get('genus') == [0, 0] and (qc.get('regions') or 0) >= 40, 'parcellation VEP et surfaces : %s régions, surfaces de genre %s' % (qc.get('regions'), qc.get('genus')))
    did = pg.evaluate("()=>SV.app.dossier.id"); pg.evaluate("()=>SV.app.flushSave()"); pg.wait_for_timeout(1000)
    pg.reload(); pg.wait_for_timeout(3500); pg.evaluate("id=>SV.app.openDossier(id)", did); pg.wait_for_timeout(5000)
    an2 = pg.evaluate("()=>SV.app.dossier.anatomy")
    check(an2 and ((an2.get('segmentation') or {}).get('import') or {}).get('kind') == 'siam', 'anatomie SIAM relue après rechargement')
    bad = [e for e in errs if 'favicon' not in e]
    check(not bad, 'aucune erreur dans la console' + ('' if not bad else ' : ' + bad[0][:120]))
    ctx.close()
print('\n%d échec(s)' % len(fails))
sys.exit(1 if fails else 0)
