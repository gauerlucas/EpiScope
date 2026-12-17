#!/usr/bin/env python3
"""SEEG, du scanner aux électrodes réelles, sur des images entièrement synthétiques (aucune donnée de patient) :
T1 fantôme + scanner post-implantation (tools/tests/make_synth_ct.py --fantome : 10 électrodes, vérité terrain),
import des deux images, scanner recalé (même repère, identité), import de la planification chirurgicale (CSV),
Localisation : détection (worker), correspondance avec la planification, vérification, validation ; plots validés
comparés à la vérité.
Réécrit pour la ligne v4 (12 décembre 2026) : reprend la partie « localisation » de l'ancien test_flow_v3.py ;
l'ancienne version dépendait d'images d'exemple hors dépôt et de fonctions retirées (addExplorationUI).
    python3 tools/tests/test_ct_ui.py [dossier d'images déjà générées]       (après python3 tools/build.py)"""
import os, sys, json, tempfile, shutil, atexit, subprocess, math
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui_common import new_patient, import_images
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
URL = 'file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')
fails, errs = [], []


def check(c, msg):
    print(('  ok    ' if c else '  ÉCHEC  ') + msg)
    if not c: fails.append(msg[:90])


IMG = sys.argv[1] if len(sys.argv) > 1 else None
if not IMG or not os.path.exists(os.path.join(IMG, 'ct.nii.gz')):
    IMG = tempfile.mkdtemp(prefix='ct_'); atexit.register(shutil.rmtree, IMG, True)
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'tests', 'make_synth_ct.py'), IMG, '--fantome'], check=True)
T1, CT = os.path.join(IMG, 't1.nii.gz'), os.path.join(IMG, 'ct.nii.gz')
truth = json.load(open(os.path.join(IMG, 'truth.json')))['electrodes']
# planification chirurgicale : noms A, B… (’ à gauche), entrée sur l'axe de l'électrode, cible = pointe
rows = ['name,entry_x,entry_y,entry_z,target_x,target_y,target_z']
for i, e in enumerate(truth):
    nm = chr(65 + i) + ("'" if e['dir'][0] < 0 else '')
    tip, d, L = e['tip'], e['dir'], (e['n'] - 1) * 3.5 + 25
    rows.append(','.join([nm] + ['%.2f' % v for v in [tip[k] + d[k] * L for k in range(3)] + tip]))
CSV = '\n'.join(rows)

with sync_playwright() as p:
    prof = tempfile.mkdtemp(); atexit.register(shutil.rmtree, prof, True)
    ctx = p.chromium.launch_persistent_context(prof, headless=True, locale='fr-FR', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=6000'], viewport={'width': 1600, 'height': 1000})
    pg = ctx.pages[0] if ctx.pages else ctx.new_page(); pg.set_default_timeout(60_000)
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'ESSAI Scanner') if d.type == 'prompt' else d.accept())
    pg.goto(URL); pg.wait_for_timeout(2500)
    new_patient(pg)
    exid = pg.evaluate("() => SV.app.edit({ what: 'test : exploration SEEG' }, d => SV.Store.addExploration(d, { kind: 'seeg', start: '2026-06-01' }).id)")
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(800)
    import_images(pg, [T1, CT]); pg.wait_for_function('() => SV.app.dossier.imaging.length >= 2', timeout=600_000); pg.wait_for_timeout(1500)
    mods = pg.evaluate("() => SV.app.dossier.imaging.map(i => i.modality)")
    check(sorted(mods) == ['CT', 'T1'] and pg.evaluate("() => SV.Store.refImaging(SV.app.dossier).modality") == 'T1', f'images importées, T1 de référence ({mods})')
    # scanner recalé : images synthétiques dans le même repère monde → version de recalage « identité »
    pg.evaluate("""() => SV.app.edit({ what: 'test : recalage identité' }, d => { const S = SV.Store, ct = d.imaging.find(i => i.modality === 'CT'), ref = S.refImaging(d);
        ct.timepoint = 'postimplant'; S.addRegVersion(d, ct, { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: ref.id, method: 'rapide' }); })""")
    check(pg.evaluate("() => SV.Store.isRegistered(SV.app.dossier, SV.app.dossier.imaging.find(i => i.modality === 'CT'))"), 'scanner recalé sur le T1 (version en service)')
    # planification chirurgicale importée (CSV) : la planification fait foi
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'planif' })", exid); pg.wait_for_timeout(1500)
    pg.evaluate("t => { const P = SV.SeegFlow.parseTable(t); P.file = 'plan.csv'; return SV.app.planImportReview(SV.Store.byId(SV.app.dossier.explorations, SV.app.ctx.explorationId), P); }", CSV); pg.wait_for_timeout(2500)
    conv = pg.evaluate("() => document.querySelector('#piConv') && document.querySelector('#piConv').selectedOptions[0].textContent")
    check(conv and 'RAS' in conv, f'import de la planification : repère RAS du T1 reconnu ({conv})')
    pg.click('.plan-imp .ok'); pg.wait_for_timeout(2000)
    npl = pg.evaluate("() => SV.app.state.electrodes.filter(e => e.plan).length")
    check(npl == len(truth), f'planification chirurgicale appliquée ({npl} trajectoires sur {len(truth)})')
    # localisation : détection dans un worker, correspondance avec la planification
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'loc' })", exid); pg.wait_for_timeout(2500)
    check(pg.locator('#locPanel .sv-slices').count() >= 1, 'localisation : coupes du scanner')
    pg.click('#ceDetect')
    pg.wait_for_function("id => { const ex = SV.Store.byId(SV.app.dossier.explorations, id); return ex.ctDetect && ex.ctDetect.items.length }", arg=exid, timeout=900_000); pg.wait_for_timeout(2500)
    det = pg.evaluate("id => SV.Store.byId(SV.app.dossier.explorations, id).ctDetect.items.map(i => [i.name, i.n])", exid)
    check(len(det) == len(truth), f'détection : {len(det)} électrodes trouvées sur {len(truth)} ({det})')
    found = pg.inner_text('#locMatch') if pg.locator('#locMatch').count() else ''
    check(f'{len(truth)}/{len(truth)}' in found, f'correspondance : toutes les trajectoires de la planification retrouvées ({found[:120]!r})')
    for k in range(min(3, len(det))):
        if pg.locator('#locNext').count(): pg.click('#locNext'); pg.wait_for_timeout(1200)
    chk = pg.evaluate("id => SV.Store.byId(SV.app.dossier.explorations, id).ctDetect.items.filter(i => i.checked).length", exid)
    check(chk >= 2, f'vérification une à une ({chk} vérifiées)')
    pg.click('#ceValidate'); pg.wait_for_timeout(2500)
    real = pg.evaluate("id => SV.Store.byId(SV.app.dossier.explorations, id).electrodes.filter(e => e.real).map(e => e.real.contacts)", exid)
    check(len(real) == len(truth), f'électrodes réelles validées ({len(real)})')
    # précision : chaque plot de la vérité a un plot validé à moins de 1,5 mm
    pts = [c for cs in real for c in cs]
    errs_mm = [min(math.dist(t, q) for q in pts) for e in truth for t in e['contacts']] if pts else [99]
    check(max(errs_mm) < 1.5, f'plots validés à moins de 1,5 mm de la vérité (moyenne {sum(errs_mm) / len(errs_mm):.2f} mm, max {max(errs_mm):.2f} mm)')
    ctx.close()

real_errs = [e for e in errs if 'favicon' not in e]
print('erreurs console :', real_errs[:10] if real_errs else 'aucune')
if real_errs: fails.append('erreurs console')
print(f'{len(fails)} échec(s)' + (' : ' + ' ; '.join(fails) if fails else ''))
sys.exit(1 if fails else 0)
