#!/usr/bin/env python3
"""Parcours « dossier patient » dans Chromium headless (stockage navigateur, IndexedDB) :
création d'un patient par « + Nouveau patient », deux crises en phase 1, une SEEG (électrodes, une stimulation),
enregistrement, rechargement (le dossier est rouvert), export .episcope et cohorte CSV, puis import dans un autre
profil (le poste d'un collègue) : mêmes crises, même exploration, même stimulation.
Réécrit pour la ligne v4 (12 décembre 2026) : l'ancienne version passait par l'écran de saisie d'avant la 2.0.
Aucune donnée de patient : code neutre, nom fictif répondu au prompt.
    python3 tools/tests/test_dossier_ui.py        (après python3 tools/build.py)"""
import os, sys, json, tempfile, shutil, atexit
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui_common import new_patient
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
URL = 'file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')
OUT = tempfile.mkdtemp(prefix='dossier_'); atexit.register(shutil.rmtree, OUT, True)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
errs, fails = [], []


def check(c, msg):
    print(('  ok    ' if c else '  ÉCHEC  ') + msg)
    if not c: fails.append(msg[:90])


def page(ctx):
    pg = ctx.pages[0] if ctx.pages else ctx.new_page(); pg.set_viewport_size({'width': 1600, 'height': 950})
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: d.accept('ESSAI Dossier') if d.type == 'prompt' else d.accept())
    return pg


SUMMARY = """() => { const d = SV.app.dossier; if (!d) return null; const S = SV.Store, ex = d.explorations.find(e => e.kind === 'seeg');
  return { subject: d.subject && d.subject.label, seizures: S.seizuresOfExploration(d, d.explorations.find(e => e.kind === 'phase1').id).length,
    seeg: !!ex, electrodes: ex ? ex.electrodes.length : 0, stims: ex ? ex.stims.length : 0, mA: ex && ex.stims[0] ? ex.stims[0].mA : null }; }"""

with sync_playwright() as p:
    prof1 = tempfile.mkdtemp(); atexit.register(shutil.rmtree, prof1, True)
    ctx = p.chromium.launch_persistent_context(prof1, headless=True, locale='fr-FR', args=ARGS, accept_downloads=True)
    pg = page(ctx); pg.goto(URL); pg.wait_for_function('() => !!(window.SV && SV.app && SV.app.ui && SV.app.ui.screen)', timeout=120000); pg.wait_for_timeout(1000)
    o0 = pg.evaluate("() => ({ screen: SV.app.ui.screen, dossier: !!SV.app.dossier })")
    check(o0 == {'screen': 'patients', 'dossier': False}, f'ouverture : liste des patients, aucun dossier ouvert ({o0})')
    new_patient(pg)
    created = pg.evaluate("() => { const d = SV.app.dossier; return { subject: d.subject && d.subject.label, name: SV.app.dname(d), phase1: d.explorations.filter(e => e.kind === 'phase1').length }; }")
    check(created['subject'] and created['subject'].startswith('TST') and created['phase1'] == 1 and 'ESSAI' in created['name'], f'patient créé : code neutre, nom dans la zone d’identité, une phase 1 ({created})')
    # bilans : « replier » ferme tout bilan, y compris la neuropsychologie (contenu dans ses domaines) et un bilan vide
    fold = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, w = ms => new Promise(r => setTimeout(r, ms));
      A.edit({ kind: 'exam', text: 'bilans' }, () => { S.addExam(d, { kind: 'neuropsy', title: '', domains: { [SV.Store.V.neuroDomains[0][0]]: 'texte fictif' } }); S.addExam(d, { kind: 'mri', title: '' }); });
      A.go({ stage: 'dossier', view: 'bilans' }); await w(600);
      const open = k => !!document.querySelector(`.exam.k-${k} .form`), tog = async k => { document.querySelector(`.exam.k-${k} [data-a=t]`).click(); await w(300); return open(k); };
      const r = { np0: open('neuropsy'), mri0: open('mri') };
      r.np1 = await tog('neuropsy'); r.np2 = await tog('neuropsy'); r.mri1 = await tog('mri'); r.mri2 = await tog('mri');
      r.sum = !!document.querySelector('.exam.k-neuropsy .exam-sum'); await w(600); r.copy = document.querySelectorAll('.copy-btn').length; return r; }""")
    check(fold == {'np0': False, 'mri0': True, 'np1': True, 'np2': False, 'mri1': False, 'mri2': True, 'sum': True, 'copy': 0}, f'bilans : neuropsychologie et bilan vide se replient, pas de bouton « copier » sur les cartes ({fold})')
    # deux crises en phase 1, puis une SEEG avec deux électrodes et une stimulation (édition déclarée)
    pg.evaluate("""() => { const A = SV.app, S = SV.Store; A.edit({ what: 'test : crises et SEEG' }, d => {
        const p1 = d.explorations.find(e => e.kind === 'phase1');
        S.addSeizure(d, p1.id, { datetime: '2026-03-02T04:10' }); S.addSeizure(d, p1.id, { datetime: '2026-03-03T11:42' });
        const ex = S.addExploration(d, { kind: 'seeg', start: '2026-06-01' });
        ex.electrodes = ['A’', 'B’'].map((n, i) => ({ id: S.uid('e'), name: n, hemi: 'L', target: [-30, -10 * i, -15], nContacts: 8 }));
        ex.stims.push({ id: S.uid('s'), eid: ex.electrodes[0].id, elec: 'A’', c1: 1, c2: 2, mode: 'train', freq: 50, pulse: 1, dur: 5, mA: 1.5, clin: true, clinText: 'peur', ccep: [] });
      }); }""")
    pg.evaluate("async () => { await SV.app.flushSave(); }"); pg.wait_for_timeout(800)
    before = pg.evaluate(SUMMARY)
    check(before['seizures'] == 2 and before['seeg'] and before['electrodes'] == 2 and before['stims'] == 1, f'dossier rempli : 2 crises, SEEG à 2 électrodes, 1 stimulation ({before})')
    # rechargement : le dossier est rouvert tel quel
    pg.reload(); pg.wait_for_function('() => !!(window.SV && SV.app && SV.app.dossier)', timeout=120000); pg.wait_for_timeout(1500)
    after = pg.evaluate(SUMMARY)
    check(after == before, f'après rechargement : dossier rouvert, rien de perdu ({after})')
    if not after:
        pg.evaluate("async () => { const L = SV.Library, x = (await L.list())[0]; await SV.app.openDossier(x.id, { quiet: true }); }"); pg.wait_for_timeout(1200)
    # export complet et cohorte
    with pg.expect_download(timeout=60000) as dl:
        pg.evaluate("SV.Library.exportBundle(SV.app.dossier, {}).then(b => SV.app.download('essai.episcope', b))")
    bpath = os.path.join(OUT, 'essai.episcope'); dl.value.save_as(bpath)
    check(os.path.getsize(bpath) > 1000, f'archive .episcope écrite ({os.path.getsize(bpath)} octets)')
    with pg.expect_download(timeout=60000) as dl:
        pg.evaluate("SV.app.exportCohort()")
    cpath = os.path.join(OUT, 'cohorte.zip'); dl.value.save_as(cpath)
    check(os.path.getsize(cpath) > 200, f'cohorte CSV écrite ({os.path.getsize(cpath)} octets)')
    ctx.close()
    # poste du collègue : profil vierge, import par le champ « Importer un dossier »
    prof2 = tempfile.mkdtemp(); atexit.register(shutil.rmtree, prof2, True)
    ctx2 = p.chromium.launch_persistent_context(prof2, headless=True, locale='fr-FR', args=ARGS, accept_downloads=True)
    pg2 = page(ctx2); pg2.goto(URL); pg2.wait_for_function('() => !!(window.SV && SV.app && SV.app.ui && SV.app.ui.screen)', timeout=120000); pg2.wait_for_timeout(1000)
    pg2.set_input_files('#fileOpen', bpath)
    pg2.wait_for_function('() => !!SV.app.dossier', timeout=120000); pg2.wait_for_timeout(1500)
    col = pg2.evaluate(SUMMARY)
    check(col == before, f'poste du collègue : dossier importé identique ({col})')
    ctx2.close()

real = [e for e in errs if 'favicon' not in e]
print('erreurs console :', real[:10] if real else 'aucune')
if real: fails.append('erreurs console')
print(f'{len(fails)} échec(s)' + (' : ' + ' ; '.join(fails) if fails else ''))
sys.exit(1 if fails else 0)
