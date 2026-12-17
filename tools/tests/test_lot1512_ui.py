#!/usr/bin/env python3
"""Retours du 15 décembre (soir) — Chromium headless, Playwright ; données synthétiques générées ici :
   - intervention ancienne (2019) sans IRM d'avant : images situées par la date de l'intervention, « pré / post » sans
     objet, T1 de référence nommé comme tel ; cavité : dessin, reprise d'une région exclue, retouche au pinceau ; « ⋯ » ;
   - Imagerie : anatomie en trois choix (T1, régions lésionnelles cochables, méthode), onglet MNI à part ;
   - Synthèse : une seule date de naissance (mois / année seulement pour un dossier anonymisé).
   python3 tools/tests/test_lot1512_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools', 'tests', 'out'); os.makedirs(OUT, exist_ok=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)

# T1 64³ à 3 mm daté de 2026 (référence), T1 injecté du même jour recalé, cavité de LCR à gauche ; résection de 2019 ;
# région exclue « cavité » dessinée sur le T1 (masque sphérique)
SETUP = """async () => {
  const S = SV.Store, L = SV.Library, A0 = SV.app, n = 64, aff = [3, 0, 0, -96, 0, 3, 0, -110, 0, 0, 3, -80, 0, 0, 0, 1];
  const d = S.newDossier({ pseudo: 'LOT1512' });
  const mk = (f, T) => { const data = new (T || Int16Array)(n * n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + n * j + n * n * k] = f(i, j, k); return { dims: [n, n, n], pixdim: [3, 3, 3], affine: Float64Array.from(aff), data, slope: 1, inter: 0 }; };
  const brain = (i, j, k) => Math.hypot((i - 32) / 22, (j - 36) / 26, (k - 30) / 20) < 1, rc = (i, j, k) => Math.hypot(i - 20, j - 36, k - 30);
  const t1 = mk((i, j, k) => rc(i, j, k) < 5 ? 15 : brain(i, j, k) ? (Math.hypot(i - 32, j - 36, k - 30) < 10 ? 110 : 70) : Math.hypot((i - 32) / 26, (j - 36) / 30, (k - 30) / 24) < 1 ? 30 : 4);
  const put = async (vol, o) => { const u8 = await SV.Nifti.encodeGz(vol), im = S.addImaging(d, Object.assign({ bytes: u8.length, dims: vol.dims, pixdim: vol.pixdim }, o)); im.file = 'imaging/' + im.id + '.nii.gz'; await L.writeFile(d, im.file, u8); return im; };
  const ref = await put(t1, { modality: 'T1', timepoint: 'preop', date: '2026-10-08', ref: true });
  const gd = await put(t1, { modality: 'T1c', timepoint: 'preop', date: '2026-10-08' });
  S.addRegVersion(d, gd, { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: ref.id, method: 'rigide' });
  const mask = mk((i, j, k) => rc(i, j, k) < 5 ? 1 : 0, Uint8Array), u8m = await SV.Nifti.encodeGz(mask);
  const ex = S.addVolume(d, { kind: 'exclude', label: 'région exclue – cavité', from: ref.id, refId: ref.id, ml: 2.1, dims: mask.dims, pixdim: mask.pixdim, bytes: u8m.length });
  ex.coreg = { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: ref.id }; ex.file = 'derivatives/vol/' + ex.id + '_mask.nii.gz'; await L.writeFile(d, ex.file, u8m);
  const p = S.addProcedure(d, { type: 'resection', date: '2019-03-25' });
  d.patient.birthYear = '2018'; d.patient.birthMonth = '11';
  await L.save(d); await A0.openDossier(d.id, { quiet: true });
  return { d: d.id, ref: ref.id, gd: gd.id, ex: ex.id, p: p.id };
}"""

with sync_playwright() as pw:
    b = pw.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1'); localStorage.setItem('sv_im_right','1')")
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate(SETUP); pg.wait_for_timeout(1000)

    # ---------------------------------------------------------------- Synthèse : une seule date de naissance
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'synthese' })"); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => { const y = document.querySelector('#dxPatient [data-f=birthYear]'), h = document.querySelector('#dxPatient .idz-bhint'); return { hidden: !!(y && y.closest('label').hidden), hint: h ? h.textContent : '' }; }")
    check(r['hidden'] and '11/2018' in r['hint'], f'Synthèse : la ligne mois / année est masquée, rappel sous la date de naissance {r}')

    # ---------------------------------------------------------------- intervention de 2019, images de 2026
    pg.evaluate("(id) => SV.app.go({ stage: 'proc:' + id, view: 'intervention' })", ids['p']); pg.wait_for_timeout(3000)
    r = pg.evaluate("() => { const w = document.querySelector('.ssl-which'), c = document.querySelector('.ssl-bar [data-m=cmp]'), pr = document.querySelector('.ssl-bar [data-m=pre]'); return { w: w ? w.textContent : '', cmp: c ? c.disabled : null, pre: pr ? pr.textContent : '' }; }")
    check('avant : aucune IRM' in r['w'] and 'postérieur à l’intervention' in r['w'] and r['cmp'] is True and r['pre'] == 'T1 de référence', f'coupes de l’intervention : images situées par sa date, « pré / post » sans objet {r}')
    pg.select_option('.ssl-post', ids['gd']); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => ({ w: document.querySelector('.ssl-which').textContent, post: document.querySelector('.ssl-bar [data-m=post]').classList.contains('on') })")
    check('vue : T1 injecté' in r['w'] and r['post'], f'IRM post-opératoire choisie : la vue dit quelle image est montrée {r}')
    r = pg.evaluate("() => { const c = document.querySelector('.resect'); return { draw: !!c.querySelector('[data-cv=draw]'), excl: !!c.querySelector('[data-cv=excl]'), old: /postérieure à cette intervention/.test(c.textContent), more: !!c.querySelector('.rs-more'), vols: c.querySelectorAll('.rs-vols .vol-row').length }; }")
    check(r['draw'] and r['excl'] and r['old'] and r['more'] and r['vols'] == 1, f'cavité : dessiner, reprendre une région exclue, segmentation automatique expliquée, liste des volumes du dossier {r}')
    pg.click('.resect .rs-more'); pg.wait_for_timeout(300)
    items = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent)")
    check(any('Dessiner la cavité' in t for t in items) and any('région exclue' in t for t in items), f'« ⋯ » propose les gestes de la cavité {items}')
    pg.keyboard.press('Escape'); pg.mouse.click(5, 990); pg.wait_for_timeout(200)
    pg.click('.resect [data-cv=excl]'); pg.wait_for_timeout(300)
    pg.click('.ctx-menu .ctx-item:has-text("région exclue – cavité")'); pg.wait_for_timeout(1500)
    r = pg.evaluate("(id) => { const p = SV.Store.byId(SV.app.dossier.procedures, id); return { cav: p.resection && p.resection.cavity && p.resection.cavity.imagingId, fix: !!document.querySelector('.resect [data-cv=fix]') }; }", ids['p'])
    check(r['cav'] == ids['ex'] and r['fix'], f'région exclue retenue comme cavité de l’intervention, retouche proposée {r}')
    pg.click('.resect [data-cv=fix]'); pg.wait_for_timeout(6000)
    r = pg.evaluate("() => { const b = document.querySelector('.vb-dlg.vb2'); return b ? { res: b.querySelector('.vb-res').textContent, save: b.querySelector('[data-a=save]').disabled, kind: b.querySelector('.vb-kind').value, tg: (b.querySelector('[data-tg].on') || {}).dataset } : null; }")
    check(r and 'volume :' in r['res'] and 'retouché' in r['res'] and not r['save'] and r['kind'] == 'cavity', f'retouche : la cavité retenue est reprise dans le pinceau 3D, prête à enregistrer {r}')
    pg.screenshot(path=os.path.join(OUT, 'lot1512_retouche.png'))
    pg.click('.vb-dlg [data-a=save]'); pg.wait_for_timeout(2500)
    r = pg.evaluate("(id) => { const d = SV.app.dossier, p = SV.Store.byId(d.procedures, id), c = SV.Store.byId(d.imaging, p.resection.cavity.imagingId); return { kind: c && c.derived.kind, n: SV.Store.volumes(d).length }; }", ids['p'])
    check(r['kind'] == 'cavity' and r['n'] == 2, f'cavité retouchée enregistrée comme nouveau volume et retenue, l’ancien gardé {r}')

    # ---------------------------------------------------------------- Imagerie : anatomie en trois choix, MNI à part
    pg.evaluate("() => { SV.app.ui.imTab = 'anat'; SV.app.go({ stage: 'dossier', view: 'imagerie' }); }"); pg.wait_for_timeout(3000)
    r = pg.evaluate("() => { const b = document.getElementById('imAnat'); return { steps: b.querySelectorAll('.an-step').length, src: b.querySelectorAll('#anSrc option').length, uex: b.querySelectorAll('[data-uex]').length, go: !!b.querySelector('#anGo'), tabs: [...document.querySelectorAll('#scr-imaging [data-imtab]')].map(x => x.dataset.imtab), mni: !!document.getElementById('imMni') }; }")
    check(r['steps'] == 3 and r['src'] == 2 and r['uex'] == 1 and r['go'] and r['tabs'] == ['anat', 'mni', 'calc', 'vols', 'elec'] and r['mni'], f'anatomie : T1 à segmenter, régions lésionnelles, méthode ; onglet MNI à part {r}')
    pg.uncheck('#imAnat [data-uex]'); pg.wait_for_timeout(600)
    r = pg.evaluate("(id) => SV.Store.byId(SV.app.dossier.imaging, id).derived.useExclude", ids['ex'])
    check(r is False, f'région lésionnelle décochée : écartée de la segmentation et des recalages ({r})')
    pg.screenshot(path=os.path.join(OUT, 'lot1512_anat.png'))
    pg.click('#scr-imaging [data-imtab=mni]'); pg.wait_for_timeout(400)
    r = pg.evaluate("() => ({ vis: [...document.querySelectorAll('#scr-imaging .im-rbody [data-tab]')].filter(c => !c.hidden).map(c => c.dataset.tab), t: document.getElementById('imMni').textContent })")
    check(set(r['vis']) == {'mni'} and 'anatomie en service' in r['t'].lower() or 'calculez-la' in r['t'], f'onglet MNI : son contenu seul {r}')
    check(not errs, f'aucune erreur dans la console : {errs[:3]}')
    b.close()
print('ÉCHECS : ' + ', '.join(fails) if fails else 'tout est ok'); sys.exit(1 if fails else 0)
