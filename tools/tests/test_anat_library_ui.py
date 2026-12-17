#!/usr/bin/env python3
"""Ligne v4 — bibliothèque d'anatomies (Chromium headless, Playwright ; données synthétiques générées ici).
   La chaîne de fin de l'anatomie (finishAnatomy) tourne vraiment — fichiers écrits, passage vers la référence, rangement —,
   seuls les calculs lourds (parcellation, surfaces) sont remplacés par des résultats synthétiques :
   - anatomie du T1 de référence → en service (anat-0001, noms de fichiers d'avant) ;
   - anatomie d'un T1 d'une autre époque, recalé sur la référence → gardée (anat-0002, fichiers run-02, passage noté),
     affichée en 3D à côté ; carte « Anatomies du dossier » ; époque et date ;
   - mise en service d'une gardée (la précédente est gardée), correction d'une anatomie gardée (fichiers relus dans le monde
     de son T1, résultat gardé à la même époque), retrait par la corbeille et restauration ;
   - calcul demandé sur un autre T1 (gardé) ; refusé sur un T1 sans passage vers la référence.
   python3 tools/tests/test_anat_library_ui.py   (après python3 tools/build.py)"""
import os
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools', 'tests', 'out'); os.makedirs(OUT, exist_ok=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)

SETUP = r"""async () => {
  const S = SV.Store, L = SV.Library, A0 = SV.app, n = 64, aff = [3, 0, 0, -96, 0, 3, 0, -110, 0, 0, 3, -80, 0, 0, 0, 1];
  const d = S.newDossier({ pseudo: 'ANLUI' }); d.patient.birthYear = '2010';
  const mk = f => { const data = new Int16Array(n * n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + n * j + n * n * k] = f(i, j, k); return { dims: [n, n, n], pixdim: [3, 3, 3], affine: Float64Array.from(aff), data, slope: 1, inter: 0 }; };
  const head = (i, j, k) => Math.hypot((i - 32) / 22, (j - 36) / 26, (k - 30) / 20) < 1 ? 90 : 5;
  const put = async (o) => { const v = mk(head), u8 = await SV.Nifti.encodeGz(v), im = S.addImaging(d, Object.assign({ modality: 'T1', bytes: u8.length, dims: v.dims, pixdim: v.pixdim }, o)); im.file = 'imaging/' + im.id + '.nii.gz'; await L.writeFile(d, im.file, u8); return im; };
  const ref = await put({ label: 'T1 SEEG', date: '2025-03-01', timepoint: 'preop', ref: true }), old = await put({ label: 'T1 enfance', date: '2014-05-02', timepoint: 'preop' }), lone = await put({ label: 'T1 seul', date: '2019-01-01' });
  old.coreg = { T: [1, 0, 0, 5, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: ref.id, validated: true, date: '2025-03-02' };
  await L.save(d); await A0.openDossier(d.id, { quiet: true });
  // calculs lourds remplacés : parcellation (identité, étiquettes reprises), surfaces (deux sphères), structures (aucune)
  const sphere = (cx, nb) => { const pos = [], faces = []; for (let a = 0; a <= nb; a++) for (let b = 0; b < 2 * nb; b++) { const th = Math.PI * a / nb, ph = Math.PI * b / nb; pos.push(cx + 40 * Math.sin(th) * Math.cos(ph), 45 * Math.sin(th) * Math.sin(ph), 35 * Math.cos(th)); }
    for (let a = 0; a < nb; a++) for (let b = 0; b < 2 * nb; b++) { const p = a * 2 * nb + b, q = a * 2 * nb + (b + 1) % (2 * nb); faces.push(p, p + 2 * nb, q, q, p + 2 * nb, q + 2 * nb); } return { pos: Float32Array.from(pos), faces: Uint32Array.from(faces) }; };
  SV.Work.available = false; const run0 = SV.Work.run; SV.Work.run = async (mods, m, args, tr, pr) => /^Anat\./.test(m) ? m.split('.').reduce((o, k) => o[k], SV)(...args) : run0.call(SV.Work, mods, m, args, tr, pr);
  SV.Anat.prepare = (labels) => ({ toDisplay: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], toTemplate: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], centroids: {}, vep: Uint8Array.from(labels, v => v ? 17 : 0), fit: { rms: 1.5, n: 20 }, midX: 0, brainCenter: [0, 0, 0], landmarks: null, counts: {} });
  SV.Anat.hemisphere = (l, v, dims, Ad, meta, h) => { const s = sphere(h === 'L' ? -35 : 35, 16), nv = s.pos.length / 3; return { pial: s.pos, inflated: s.pos, faces: s.faces, sulc: new Float32Array(nv), labels: new Int32Array(nv).fill(17), n: nv, info: { area: 1000, genus: 0 } }; };
  SV.Anat.structures = () => [];
  A0.mniCompute = async () => null;
  window.__X = { ref: ref.id, old: old.id, lone: lone.id };
  return window.__X;
}"""

# fin de chaîne réelle : contexte conformé (256³, 1 mm) dans le monde du T1 donné, une segmentation candidate synthétique
FINISH = """async (a) => {
  const A0 = SV.app, d = A0.dossier, N = 256, labels = new Uint8Array(N * N * N);
  for (let k = 100; k < 156; k++) for (let j = 100; j < 156; j++) for (let i = 80; i < 176; i++) labels[i + N * (j + N * k)] = i < 128 ? 3 : 42;
  const ctx = { refId: a.img, dossierId: d.id, conf: { dims: [N, N, N], affine: [-1, 0, 0, 128, 0, 0, 1, -128, 0, -1, 0, 128, 0, 0, 0, 1] }, age: 15, limits: { band: 'adolescent' }, list: [], lesion: null };
  const cand = { id: 'net', name: 'réseau (essai)', labels, coverage: null, info: {}, ms: 1, q: { ok: true, why: [], rms: 1, unlabeled: 0, score: 1, extent: null, volume: null, scales: null, gm: 0, wm: 0 } }; ctx.list = [cand];
  const job = A0.jobStart('essai'); A0.ui.anatJob = { started: Date.now(), message: '', mode: 'auto' };
  await A0.finishAnatomy(ctx, cand, { job, prog: A0._anatProg(job), T: {}, t0: performance.now(), lap: () => {}, service: a.service, epoch: a.epoch });
  const S = SV.Store; return { service: d.anatomy ? d.anatomy.code : null, kept: (d.anatomyKept || []).map(x => ({ code: x.code, src: x.sourceImagingId, frame: x.frame ? x.frame.imageId : null, ref: x.refImagingId, surf: x.files.surf })),
    files: d.anatomy ? d.anatomy.files.seg : null, pa: !!A0.patientAnat, show: (d.ui.anatShow || []).length };
}"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda dl: dl.accept())
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1'); localStorage.setItem('sv_im_right','1')")
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    X = pg.evaluate(SETUP); pg.wait_for_timeout(800)

    # ---------------------------------------------------------------- anatomie du T1 de référence → en service
    r = pg.evaluate(FINISH, {'img': X['ref'], 'service': None, 'epoch': None})
    check(r['service'] == 'anat-0001' and r['files'].endswith('_desc-aparcaseg_dseg.nii.gz') and '_run-' not in r['files'], f'anatomie de la référence en service, noms de fichiers d’avant {r}')
    check(r['pa'] and r['kept'] == [], 'anatomie du patient chargée ; rien de gardé encore')
    # ---------------------------------------------------------------- anatomie d'un T1 d'une autre époque → gardée
    r = pg.evaluate(FINISH, {'img': X['old'], 'service': None, 'epoch': None})
    k = r['kept'][0] if r['kept'] else {}
    check(r['service'] == 'anat-0001' and len(r['kept']) == 1 and k.get('code') == 'anat-0002' and '_run-02_' in k.get('surf', ''), f'anatomie de l’autre T1 gardée à côté, fichiers numérotés {r["kept"]}')
    check(k.get('src') == X['old'] and k.get('frame') == X['old'] and k.get('ref') == X['ref'], 'placée dans le monde de la référence par le passage rigide (fichiers dans celui de son T1)')
    check(r['show'] == 1, 'affichée en 3D dès la fin du calcul')
    pg.wait_for_timeout(800)
    r = pg.evaluate("() => { const V = SV.app.viewer; return V ? (V.volumes || []).filter(v => String(v.id).startsWith('anat:')).map(v => ({ n: v.pos.length / 3, color: v.color, label: v.label })) : null; }")
    check(r is not None and len(r) == 1 and r[0]['n'] > 100 and 'anat-0002' in r[0]['label'], f'surfaces piales de l’anatomie gardée dans la vue 3D {r}')
    r = pg.evaluate("""() => { const V = SV.app.viewer, v = (V.volumes || []).find(x => String(x.id).startsWith('anat:')); let mx = -1e9, mn = 1e9; for (let t = 0; t < v.pos.length; t += 3) { mx = Math.max(mx, v.pos[t]); mn = Math.min(mn, v.pos[t]); } return [mn, mx]; }""")
    check(r and abs((r[0] + r[1]) / 2 - 5) < 2, f'déplacée du passage (+5 mm en x) par rapport à celle en service {r}')

    # ---------------------------------------------------------------- carte « Anatomies du dossier »
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(2000)
    r = pg.evaluate("""() => { const box = document.createElement('div'); document.body.appendChild(box); SV.app.renderAnatomyCard(box); const rows = [...box.querySelectorAll('.anl-row')].map(r => ({ on: r.classList.contains('on'), t: r.textContent.replace(/\\s+/g, ' ').trim() }));
      const src = [...box.querySelectorAll('.anl-src option')].map(o => o.textContent); box.remove(); return { rows, src }; }""")
    print('carte', r)
    check(len(r['rows']) == 2 and r['rows'][0]['on'] and 'en service' in r['rows'][0]['t'] and 'anat-0002' in r['rows'][1]['t'] and '◉ 3D' in r['rows'][1]['t'], 'carte : en service d’abord, la gardée avec son bouton 3D allumé')
    check(any('T1 enfance' in s for s in r['src']) and not any('T1 seul' in s for s in r['src']), 'calcul proposé sur les T1 recalés sur la référence seulement')
    # retours du 15 déc. (soir) : GIfTI écrits avec l'anatomie (plus de bouton), « Coupes VEP » / « aparc+aseg » retirés,
    # « Voir en 3D » ouvre la 3D de l'anatomie à côté des coupes de l'écran Imagerie
    r = pg.evaluate("""async () => { const d = SV.app.dossier, f = d.anatomy.files, L = SV.Library, out = {};
      for (const k of ['giiL', 'giiR', 'giiLabL', 'giiLabR']) { const b = f[k] && await L.readBytes(d, f[k]); out[k] = b ? new TextDecoder().decode(b) : null; }
      return { names: [f.giiL, f.giiLabR], pial: !!(out.giiL && out.giiL.includes('NIFTI_INTENT_POINTSET')), lab: !!(out.giiLabR && out.giiLabR.includes('NIFTI_INTENT_LABEL')),
        btn: ['anSlices', 'anSeg', 'anGii'].filter(id => document.getElementById(id)), show: !!document.getElementById('anShow') }; }""")
    check(r['pial'] and r['lab'] and r['names'][0].startswith('derivatives/episcope-anat/anat/') and r['names'][0].endswith('_hemi-L_pial.surf.gii') and not r['btn'] and r['show'], f'surfaces GIfTI rangées dans derivatives/episcope-anat avec l’anatomie ; plus de boutons Coupes VEP / aparc+aseg / GIfTI {r}')
    pg.click('#anShow'); pg.wait_for_timeout(2000)
    r = pg.evaluate("() => { const h = document.getElementById('im3d'), bar = [...document.querySelectorAll('#imPanel [data-a=loc3d]')]; return { vis: !!(h && !h.hidden && h.offsetWidth > 200), cv: !!(h && h.querySelector('.l3-view canvas')), with3d: !!document.querySelector('.im-main3d.with3d'), on: bar.length === 1 && bar[0].classList.contains('on'), slices: document.querySelectorAll('#imPanel .sv-slices').length }; }")
    check(r['vis'] and r['cv'] and r['with3d'] and r['on'] and r['slices'] == 1, f'« Voir en 3D » : vue 3D de l’anatomie à droite des coupes, bouton « 3D » de la barre allumé {r}')
    pg.screenshot(path=os.path.join(OUT, 'anat_imaging_3d.png'))
    pg.click('#im3d .l3-x'); pg.wait_for_timeout(600)
    r = pg.evaluate("() => ({ hid: document.getElementById('im3d').hidden, w: !!document.querySelector('.im-main3d.with3d'), ls: localStorage.getItem('sv_im3d') })")
    check(r['hid'] and not r['w'] and r['ls'] == '0', f'✕ ferme la 3D, réglage gardé {r}')
    # époque et date
    pg.evaluate("() => { const d = SV.app.dossier; SV.app.anatEpochDialog(d.anatomyKept[0]); }"); pg.wait_for_timeout(400)
    pg.fill('.modal .ae-label', 'avant lobectomie frontale (enfance)')
    pg.fill('.modal .dtf-t', '04/2014') if pg.query_selector('.modal .dtf-t') else None
    pg.click('.modal .ok'); pg.wait_for_timeout(500)
    r = pg.evaluate("() => { const d = SV.app.dossier, a = d.anatomyKept[0]; return { epoch: a.epoch, ep: SV.Store.anatomyEpoch(d, a).text }; }")
    check(r['epoch'] == 'avant lobectomie frontale (enfance)' and 'avant lobectomie' in r['ep'], f'époque et date de l’anatomie {r}')
    pg.screenshot(path=os.path.join(OUT, 'anat_library.png'))

    # ---------------------------------------------------------------- mise en service d'une gardée
    pg.evaluate("async () => { const d = SV.app.dossier; await SV.app.anatUse(d.anatomyKept[0]); }"); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => { const d = SV.app.dossier; return { svc: d.anatomy.code, kept: d.anatomyKept.map(x => x.code), pa: !!SV.app.patientAnat, frame: !!(SV.app.patientAnat && SV.app.patientAnat.vepVol), show: (d.ui.anatShow || []).length }; }")
    check(r['svc'] == 'anat-0002' and r['kept'] == ['anat-0001'] and r['pa'] and r['show'] == 0, f'gardée mise en service, la précédente gardée, plus affichée en double {r}')
    r = pg.evaluate("() => { const A = SV.app.patientAnat, v = A.vepVol; return Array.from(v.affine).slice(0, 4); }")
    check(r and abs(r[3] - 133) < 1e-3, f'volumes de l’anatomie en service placés dans le monde de la référence (+5 mm) {r}')

    # ---------------------------------------------------------------- correction d'une anatomie gardée
    pg.evaluate("async () => { const d = SV.app.dossier; await SV.app.segEditOpen({ anatomyId: d.anatomyKept[0].id }); }"); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => { const b = document.getElementById('segEdit'); return b && { cv: b.querySelectorAll('canvas').length, chip: (b.querySelector('.vb-head .chip') || {}).textContent || '', n: b._st && b._st.pos }; }")
    check(r and r['cv'] == 3 and 'anat-0001' in r['chip'], f'correction d’une anatomie gardée : ses fichiers relus, son code et son époque dans le titre {r}')
    pg.evaluate("() => { const A = SV.app; A.__fin = A.finishAnatomy; A.finishAnatomy = async (ctx, cand, X) => { window.__fa = { ctx: ctx.refId, dims: ctx.conf.dims, service: X.service, src: X.sourceId, epoch: X.epoch, from: cand.info.edit.from }; A.ui.anatJob = null; X.job.done('ok'); }; A.__judge = A.segJudge; A.segJudge = async () => ({ ok: true, why: [], score: 1 }); }")
    pg.evaluate("() => { const b = document.getElementById('segEdit'), P = b._st; P.cur = 42; }")
    # un clic « remplir » au centre de la coupe axiale : la région sous le curseur prend la région 42
    pg.click('#segEdit [data-t=fill]'); pg.uncheck('#segEdit .se-plane')
    pg.evaluate("() => { const b = document.getElementById('segEdit'), P = b._st, ids = [...document.querySelectorAll('#seList option')].length; }")
    cv = pg.query_selector_all('#segEdit .se-panes canvas')[0].bounding_box()
    pg.mouse.click(cv['x'] + cv['width'] * 0.5, cv['y'] + cv['height'] * 0.5); pg.wait_for_timeout(500)
    ch = pg.evaluate("() => document.getElementById('segEdit')._st.changed.size")
    if ch == 0:
        pg.evaluate("() => { const b = document.getElementById('segEdit'), P = b._st; P.cur = 3; }"); pg.mouse.click(cv['x'] + cv['width'] * 0.5, cv['y'] + cv['height'] * 0.5); pg.wait_for_timeout(500)
        ch = pg.evaluate("() => document.getElementById('segEdit')._st.changed.size")
    pg.click('#segEdit [data-a=run]'); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => window.__fa || null")
    check(ch > 0 and r and r['ctx'] == X['ref'] and r['service'] is False and r['src'] == X['ref'] and r['from'] == 'anat-0001' and r['dims'] == [256, 256, 256], f'« Recalculer » : gardée corrigée à la même époque, dans le monde de son T1 ({ch} voxels) {r}')
    pg.evaluate("() => { const A = SV.app; A.finishAnatomy = A.__fin; A.segJudge = A.__judge; }")

    # ---------------------------------------------------------------- retrait par la corbeille, restauration
    pg.evaluate("async () => { const d = SV.app.dossier; await SV.app.anatDrop(d.anatomyKept[0]); }"); pg.wait_for_timeout(800)
    r = pg.evaluate("() => { const d = SV.app.dossier; return { kept: d.anatomyKept.length, trash: d.trash.filter(e => e.kind === 'anatomy').length }; }")
    check(r['kept'] == 0 and r['trash'] == 1, f'anatomie retirée : dans la corbeille {r}')
    pg.evaluate("() => { const d = SV.app.dossier, e = d.trash.find(x => x.kind === 'anatomy'); SV.app.edit({ kind: 'trash', id: e.id, text: 'restaurée' }, () => SV.Store.restoreTrash(d, e.id)); }")
    r = pg.evaluate("() => SV.app.dossier.anatomyKept.map(x => x.code)")
    check(r == ['anat-0001'], f'restaurée parmi les gardées {r}')

    # ---------------------------------------------------------------- région à exclure dessinée sur un autre T1
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(1500)
    pg.evaluate("() => SV.app.volumeBrush({ kind: 'exclude', magnet: true, imagingId: window.__X.old, label: 'cavité ancienne' })"); pg.wait_for_timeout(3000)
    r = pg.evaluate("() => { const b = document.querySelector('.vb-dlg.vb2'), S3 = SV.app.slices; return b && { tool: (b.querySelector('[data-t].on') || {}).dataset.t, base: S3 && S3.layers && S3.layers[0] ? S3.layers[0].name : '', T: !!(S3 && S3.layers && S3.layers[0] && S3.layers[0].T) }; }")
    check(r and r['tool'] == 'magnet' and r['T'], f'pinceau sur l’autre T1 : aimant, ce T1 en fond des coupes (placé par son recalage) {r}')
    i = pg.evaluate("() => SV.app.slices.frames.findIndex(f => f.key === 'axial')")
    xy = pg.evaluate("(i) => { const S3 = SV.app.slices, cv = S3.panes[i].canvas, r = cv.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }", i)
    pg.mouse.move(xy[0], xy[1]); pg.mouse.down(); pg.mouse.move(xy[0] + 1, xy[1], steps=2); pg.mouse.up(); pg.wait_for_timeout(800)
    pg.click('.vb2 [data-a=save]'); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => { const S = SV.Store, d = SV.app.dossier, v = S.volumes(d, 'exclude').pop(); return v && { from: v.derived.from, date: v.date, onOld: SV.app.exclusionVolumes({ on: window.__X.old }).length, onRef: SV.app.exclusionVolumes({ on: window.__X.ref }).length, ml: v.derived.ml }; }")
    check(r and r['from'] == X['old'] and r['date'] == '2014-05-02' and r['onOld'] == 1 and r['onRef'] == 0 and r['ml'] > 1, f'région enregistrée comme dessinée sur ce T1 : exclue de sa segmentation seulement {r}')

    # ---------------------------------------------------------------- calcul demandé sur un autre T1
    pg.evaluate("""() => { const A = SV.app; A.__sc = A.segContext; A.__sr = A.segRun; A.__fin = A.finishAnatomy;
      A.segContext = async (im) => ({ refId: im.id, dossierId: A.dossier.id, conf: { dims: [256, 256, 256], affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, age: 15, limits: { band: '' }, list: [] });
      A.segRun = async () => ({ id: 'net', name: 'réseau', labels: new Uint8Array(1), q: { ok: true } });
      A.finishAnatomy = async (ctx, cand, X) => { window.__cmp = { ctx: ctx.refId, service: X.service }; A.ui.anatJob = null; X.job.done('ok'); }; }""")
    pg.evaluate("() => SV.app.computeAnatomy({ imagingId: window.__X.old, service: false })"); pg.wait_for_timeout(800)
    r = pg.evaluate("() => window.__cmp || null")
    check(r and r['ctx'] == X['old'] and r['service'] is False, f'calcul sur un autre T1 : gardé à côté {r}')
    pg.evaluate("() => { window.__cmp = null; window.__toasts = []; const A = SV.app, t0 = A.toast; A.toast = function (m) { window.__toasts.push(String(m)); return t0.apply(this, arguments); }; A.computeAnatomy({ imagingId: window.__X.lone }); }"); pg.wait_for_timeout(600)
    r = pg.evaluate("() => ({ cmp: window.__cmp, toast: window.__toasts.join(' | ') })")
    check(r['cmp'] is None and 'Recalez d’abord ce T1' in r['toast'], f'refusé sur un T1 sans passage vers la référence {r}')
    pg.evaluate("() => { const A = SV.app; A.segContext = A.__sc; A.segRun = A.__sr; A.finishAnatomy = A.__fin; }")

    bad = [e for e in errs if 'favicon' not in e and 'WebGL' not in e and 'GPU' not in e]
    check(not bad, f'aucune erreur dans la console {bad[:4]}')
    b.close()
print(f'\n{len(fails)} échec(s)')
raise SystemExit(1 if fails else 0)
