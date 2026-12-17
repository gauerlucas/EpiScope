#!/usr/bin/env python3
"""v3.6.0 — interface (Chromium headless, Playwright ; données synthétiques générées ici) :
   versions de recalage d'une image (rapide, repères, précise : en service, validée, retirée) dans les étapes de l'image ;
   pinceau 3D (deux coupes orthogonales, aimant de l'hémisphère, volume enregistré, calque des coupes, export GIfTI, → ROI) ;
   masque d'exclusion repris par le recalage rigide ; calques renommés de Multimodalité ; contrôle du recalage MNI (indices,
   coupes, validation) ; impression du schéma 2D ; galerie du diaporama.
   python3 tools/tests/test_v36_ui.py   (après python3 tools/build.py)"""
import os, re, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools', 'tests', 'out'); os.makedirs(OUT, exist_ok=True)
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)

# dossier : T1 de référence (tête, cerveau en deux hémisphères), TEP recalée (deux versions rigides + une fine), anatomie
# synthétique (parcellation : une région par hémisphère, substance blanche au centre), affine vers le MNI
SETUP = """async (E) => {
  const S = SV.Store, L = SV.Library, M4 = SV.Mat4, A0 = SV.app, n = 64, aff = [3, 0, 0, -96, 0, 3, 0, -110, 0, 0, 3, -80, 0, 0, 0, 1];
  const d = S.newDossier({ pseudo: 'V36UI' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01' }); ex.electrodes = E;
  const mk = (f, T) => { const data = new (T || Int16Array)(n * n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + n * j + n * n * k] = f(i, j, k); return { dims: [n, n, n], pixdim: [3, 3, 3], affine: Float64Array.from(aff), data, slope: 1, inter: 0, datatype: T === Uint8Array ? 2 : 4 }; };
  const brain = (i, j, k) => Math.hypot((i - 32) / 22, (j - 36) / 26, (k - 30) / 20) < 1;
  const t1 = mk((i, j, k) => brain(i, j, k) ? (Math.hypot(i - 32, j - 36, k - 30) < 10 ? 110 : 70) : Math.hypot((i - 32) / 26, (j - 36) / 30, (k - 30) / 24) < 1 ? 30 : 4);
  const pet = mk((i, j, k) => brain(i, j, k) ? 50 : 0);
  const out = {};
  for (const [key, vol, o] of [['t1', t1, { modality: 'T1', timepoint: 'preop', date: '2021-01-10', ref: true }], ['pet', pet, { modality: 'PET', timepoint: 'preop', date: '2021-02-01' }]]) {
    const u8 = await SV.Nifti.encodeGz(vol), im = S.addImaging(d, Object.assign({ bytes: u8.length, dims: vol.dims, pixdim: vol.pixdim }, o)); im.file = 'imaging/' + im.id + '.nii.gz'; await L.writeFile(d, im.file, u8); out[key] = im.id; }
  const P = S.byId(d.imaging, out.pet);
  S.addRegVersion(d, P, { T: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: out.t1, method: 'rigide', date: '2021-02-02' });
  S.addRegVersion(d, P, { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: out.t1, method: 'repères', manual: true, date: '2021-02-03' });
  { const u8 = await SV.Nifti.encodeGz(pet), f = S.addImaging(d, { modality: 'PET', timepoint: 'preop', label: 'TEP · recalage précis', bytes: u8.length, dims: pet.dims, pixdim: pet.pixdim, coreg: { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: out.t1 }, derived: { kind: 'finereg', short: 'précis', from: P.id, method: 'elastix', date: '2021-02-04', jac: { negPct: 0 } } }); f.file = 'imaging/' + f.id + '.nii.gz'; await L.writeFile(d, f.file, u8); out.fine = f.id; }
  await L.save(d); await A0.openDossier(d.id, { quiet: true });
  // anatomie synthétique : régions VEP 1–162 d'un hémisphère de chaque côté, substance blanche au centre
  const At = A0.atlas, hl = Object.keys(At.hemiOf).map(Number).find(r => r >= 1 && r <= 162 && At.hemiOf[r] === 'L'), hr = Object.keys(At.hemiOf).map(Number).find(r => r >= 1 && r <= 162 && At.hemiOf[r] === 'R');
  const vep = mk((i, j, k) => !brain(i, j, k) ? 0 : Math.hypot(i - 32, j - 36, k - 30) < 10 ? 200 : (i < 32 ? hl : hr), Uint8Array);
  // monde du T1 : x = 3 i − 96 ; patient à gauche (x < 0) = indices i < 32 — l'affine vers le gabarit est l'identité
  const T = M4.identity();
  A0.patientAnat = Object.assign(A0.patientAnat || {}, { vepVol: vep, segVol: vep, toTemplate: T, fromTemplate: M4.inv(T), labelWorld: { labelAt: (x, y, z) => SV.Vol.labelWorld(vep, [x, y, z]) } });
  const D = A0.dossier; D.anatomy = Object.assign(D.anatomy || {}, { status: 'done', date: S.now(), toTemplate: Array.from(T) });
  return Object.assign(out, { d: d.id, ex: ex.id, hl, hr });
}"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1700, 'height': 1000}, locale='fr-FR', accept_downloads=True); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1'); localStorage.setItem('sv_im_right','1')")
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate(SETUP, FX['electrodes']); pg.wait_for_timeout(1500)
    check(bool(ids['hl'] and ids['hr']), f'dossier synthétique : régions VEP gauche / droite {ids["hl"]}, {ids["hr"]}')

    # ---------------------------------------------------------------- versions de recalage dans les étapes de l'image
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(2500)
    # le volet de droite du poste de travail replié (body.right-collapsed) ne masque pas les post-traitements de l'Imagerie
    rb = pg.evaluate("async () => { document.body.classList.add('right-collapsed'); await SV.app.renderImaging(); const r = document.querySelector('.im-rbody'); const v = r ? [getComputedStyle(r).display, r.offsetHeight] : null; document.body.classList.remove('right-collapsed'); return v; }")
    check(rb and rb[0] != 'none' and rb[1] > 50, f'post-traitements visibles quand le volet droit du poste de travail est replié {rb}')
    pg.evaluate("async (id) => { const A = SV.app; A.ui.imOpen = A.ui.imOpen || {}; A.ui.imOpen[id] = true; await A.renderImaging(); }", ids['pet']); pg.wait_for_timeout(1500)
    # nom libre d'une image : « TEP-DOPA » écrit sur la TEP (le type reste TEP), une image « autre » nommée « ASL » a sa catégorie
    mn = pg.evaluate("""async (id) => { const A = SV.app, S = SV.Store, d = A.dossier, sleep = ms => new Promise(r => setTimeout(r, ms)), im = S.byId(d.imaging, id), it = () => document.querySelector('.im-item[data-id="' + id + '"]'); A.ui.imGroup = 'type'; await A.renderImaging(); await sleep(500);
      const inp = it().querySelector('input[data-f=modalityName]'), ph = inp.placeholder, sug = [...document.querySelectorAll('#imModNames option')].map(o => o.value); inp.value = 'TEP-DOPA'; inp.dispatchEvent(new Event('change', { bubbles: true })); await sleep(900);
      const head = it().querySelector('.im-h b').textContent, cat = it().closest('details.im-cat').querySelector('summary b').textContent, tools = !!document.querySelector(`.im-pipe[data-im='${id}']`);
      let o = null; A.edit({ kind: 'imaging', text: 'essai : image autre' }, () => { o = S.addImaging(d, { modality: 'other', date: '2021-02-10', label: SV.BIDS.imagingLabel({ modality: 'other', timepoint: 'preop', date: '2021-02-10' }) }); S.setImagingField(o, 'modalityName', 'ASL'); }); await A.renderImaging(); await sleep(600);
      const cats = [...document.querySelectorAll('details.im-cat > summary b')].map(b => b.textContent), lab = o.label, sug2 = [...document.querySelectorAll('#imModNames option')].map(x => x.value).slice(0, 2);
      A.edit({ kind: 'imaging', text: 'essai retiré' }, () => { d.imaging.splice(d.imaging.indexOf(o), 1); S.setImagingField(im, 'modalityName', ''); }); await A.renderImaging(); await sleep(600);
      return { ph, nsug: sug.length, head, cat, tools, mod: im.modality, cats, lab, sug2, back: it().querySelector('.im-h b').textContent }; }""", ids['pet'])
    check(mn['ph'].startswith('nom libre') and mn['nsug'] >= 10 and mn['head'] == 'TEP-DOPA' and mn['cat'] == 'TEP' and mn['mod'] == 'PET' and mn['tools'], f'nom libre d’une image : « TEP-DOPA » affiché, l’image reste une TEP avec ses outils {mn["head"]} / {mn["cat"]}')
    check('ASL' in mn['cats'] and mn['lab'] == 'ASL · preop · 2021-02-10' and sorted(mn['sug2']) == ['ASL', 'TEP-DOPA'] and mn['back'] == 'TEP-FDG', f'image « autre » nommée : sa catégorie, son libellé, noms du dossier proposés d’abord {mn["cats"]} {mn["sug2"]}')
    r = pg.evaluate("(id) => { const p = document.querySelector(`.im-pipe[data-im='${id}']`); if (!p) return null; return { btn: [...p.querySelectorAll('[data-step]')].map(b => b.textContent.trim()), grp: p.querySelectorAll('.rv-grp button').length, act: [...p.querySelectorAll('button.rv.act')].map(b => b.dataset.step), tools: !!document.querySelector('.rv-tools') }; }", ids['pet'])
    print('étapes', r)
    check(r and r['grp'] == 3 and any('recalée (rapide)' in t for t in r['btn']) and any('recalée (précise)' in t for t in r['btn']) and any('recalée (repères)' in t for t in r['btn']) and len(r['act']) == 1 and r['tools'], f'étapes de l’image : trois versions de recalage groupées (rapide, repères, précise), une en service {r}')
    rb = pg.evaluate("(id) => { const it = document.querySelector(`.im-item[data-id='${id}']`); const b = it && it.querySelector('[data-a=regmenu]'); if (!b) return null; const old = ['coreg', 'lmk', 'fine', 'nudge'].filter(a => it.querySelector(`[data-a=${a}]`)).concat(it.querySelector('[data-rv=fine]') ? ['rv-fine'] : []); b.click(); const m = document.querySelector('.ctx-menu'); const items = m ? [...m.querySelectorAll('.ctx-item')].map(x => x.textContent) : []; SV.app.closeMenu(); return { old, items }; }", ids['pet'])
    check(rb and not rb['old'] and len(rb['items']) == 4 and any('Précis' in t for t in rb['items']), f'un seul menu « Recaler ▾ » (rapide, précis, repères, ajuster) à la place des boutons redondants {rb}')
    pg.evaluate("(a) => { const b = document.querySelector(`.im-pipe[data-im='${a.pet}'] [data-step='d:${a.fine}']`); b.click(); }", ids); pg.wait_for_timeout(1500)
    r = pg.evaluate("(a) => { const S = SV.Store, d = SV.app.dossier, P = S.byId(d.imaging, a.pet); return { key: S.activeRegKey(d, P), img: S.activeRegImage(d, P).id, coreg: !!P.coreg }; }", ids)
    check(r['key'] == 'd:' + ids['fine'] and r['img'] == ids['fine'] and r['coreg'], f'clic sur « recalée (précise) » : en service sans recalcul, le rigide reste {r}')
    pg.evaluate("() => document.querySelector('.rv-tools [data-rv=val]').click()"); pg.wait_for_timeout(800)
    check(pg.evaluate("(a) => !!SV.Store.byId(SV.app.dossier.imaging, a.fine).derived.validated", ids), 'version précise validée depuis les étapes')
    # retour de l'auteur (4 décembre) : une seule carte « Images », rangée par temps (le plus récent en haut) ou par type ; plus de carte « Images par temps » à part
    tb = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, sleep = ms => new Promise(r => setTimeout(r, ms)); let extra = null;
      A.edit({ kind: 'imaging', text: 'essai : image plus récente' }, () => { extra = S.addImaging(d, { modality: 'FLAIR', date: '2024-03-01', label: 'FLAIR · preop · 2024-03-01' }); }); A.ui.imGroup = 'time'; await A.renderImaging(); await sleep(400);
      const card = document.querySelector('.im-images'), G = [...card.querySelectorAll('details.im-cat')], heads = G.map(g => g.querySelector('summary b').textContent), B = S.imagesBoard(d), cw = card.getBoundingClientRect();
      const out = { cards: document.querySelectorAll('#imTimes, .im-times').length, groups: G.length, np: B.points.length, heads, items: card.querySelectorAll('.im-item').length, n: d.imaging.filter(x => !x.derived).length, chips: [...card.querySelectorAll('.im-item .im-h .tm, .im-item .im-h .badge')].map(x => x.textContent.trim()), firstHas: !!G[0].querySelector('.im-item[data-id="' + extra.id + '"]'),
        seg: [...card.querySelectorAll('.im-group button')].map(b => [b.textContent, b.classList.contains('on')]), cut: [...card.querySelectorAll('.im-item .im-sub')].filter(x => x.scrollWidth > x.clientWidth + 1).length, over: [...card.querySelectorAll('.im-item, summary, .im-h > *')].filter(e => e.getBoundingClientRect().right > cw.right + 1).length };
      card.style.width = '250px'; card.style.boxSizing = 'border-box'; { const c2 = card.getBoundingClientRect(); out.narrowOver = [...card.querySelectorAll('.im-item, summary, .im-h > *')].filter(e => e.getBoundingClientRect().right > c2.right + 1).length; } card.style.width = '';
      card.querySelector('.im-group [data-g=type]').click(); await sleep(500); out.types = [...document.querySelectorAll('.im-images details.im-cat > summary b')].map(b => b.textContent); out.typeItems = document.querySelectorAll('.im-images .im-item').length;
      A.edit({ kind: 'imaging', text: 'essai retiré' }, () => { d.imaging.splice(d.imaging.indexOf(extra), 1); }); A.ui.imGroup = 'time'; await A.renderImaging(); await sleep(300); return out; }""")
    check(tb['cards'] == 0 and tb['groups'] == tb['np'] and tb['groups'] >= 2 and tb['items'] == tb['n'] and tb['firstHas'] and tb['heads'][0] == '01/03/2024' and 'référence' in tb['chips'] and len(tb['chips']) == tb['items'] and tb['seg'] == [['par temps', True], ['par type', False]] and tb['over'] == 0 and tb['cut'] == 0 and tb['narrowOver'] == 0 and all(len(c) <= 12 for c in tb['chips']), f'Imagerie : une seule carte « Images », par temps, le plus récent en haut, une pastille de lien par image {tb["heads"]} {tb["chips"]} coupés {tb["cut"]} débordent {tb["over"]}')
    check('FLAIR' in tb['types'] and 'T1' in tb['types'] and 'TEP' in tb['types'] and tb['typeItems'] == tb['n'], f'« par type » : les mêmes images rangées par type {tb["types"]}')
    n0 = pg.evaluate("(a) => SV.Store.regVersions(SV.app.dossier, SV.Store.byId(SV.app.dossier.imaging, a.pet)).length", ids)
    pg.evaluate("(a) => { const b = document.querySelector(`.im-pipe[data-im='${a.pet}'] .rv-grp button`); b.click(); }", ids); pg.wait_for_timeout(1200)
    pg.evaluate("async (id) => { const A = SV.app; A.ui.imOpen[id] = true; await A.renderImaging(); }", ids['pet']); pg.wait_for_timeout(1000)
    pg.evaluate("() => document.querySelector('.rv-tools [data-rv=rm]').click()"); pg.wait_for_timeout(1500)
    r = pg.evaluate("(a) => { const S = SV.Store, d = SV.app.dossier, P = S.byId(d.imaging, a.pet); return { n: S.regVersions(d, P).length, trash: (d.trash || []).some(e => e.kind === 'recalage'), fine: !!S.byId(d.imaging, a.fine) }; }", ids)
    check(r['n'] == n0 - 1 and r['trash'] and r['fine'], f'une version retirée seule (corbeille), les autres restent {n0} → {r}')
    pg.screenshot(path=os.path.join(OUT, 'v36_versions.png'))

    # ---------------------------------------------------------------- calques renommés
    r = pg.evaluate("() => { const A = SV.app; const html = A.sliceLabHtml(A.slvState()); const k = A.extraLayerKinds().map(x => x.l); return { html, k }; }")
    check('Atlas VEP' in r['html'] and 'Atlas Desikan-Killiany' in r['html'] and 'Régions symptomatogènes' in r['html'] and 'Régions lésionnelles' in r['html'] and 'régions VEP</option>' not in r['html'], f'calque principal renommé (Atlas VEP, Desikan-Killiany, symptomatogènes, lésionnelles) {r["k"]}')
    check('Atlas VEP' in r['k'] and 'Atlas Desikan-Killiany' in r['k'], f'calques superposables : atlas compris {r["k"]}')

    # ---------------------------------------------------------------- pinceau 3D (dans un panneau de coupes complet)
    pg.evaluate("() => SV.app.volumeBrush({ kind: 'exclude', label: 'Lésion frontale' })"); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => { const b = document.querySelector('.vb-dlg.vb2'); return b && { bar: (b.querySelector('.ip-bar') || {}).textContent || '', panes: b.querySelectorAll('.sv-slices canvas').length, layer: (SV.app.slices.layers || []).some(l => l.id === 'brush'), base: (SV.app.slices.layers || []).some(l => l.id === 'base'), paint: !!SV.app.slices.paint }; }")
    check(r and 'Calques' in r['bar'] and 'Multimodalit' in r['bar'] and r['panes'] >= 3 and r['layer'] and r['base'] and r['paint'], f'pinceau 3D dans un panneau de coupes complet (barre d’outils, calques, électrodes, rendu interpolé) {r}')
    # le menu Multimodalité s'ouvre au-dessus de la fenêtre du pinceau (élément visible au centre du menu)
    pg.click('.vb2 .ip-bar [data-a=multi]'); pg.wait_for_timeout(500)
    mz = pg.evaluate("() => { const m = [...document.querySelectorAll('.ctx-menu')].pop(); if (!m) return null; const r = m.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(40, r.height / 2)); return { top: !!e && m.contains(e), z: getComputedStyle(m).zIndex }; }")
    check(mz and mz['top'], f'menus de la barre d’outils au-dessus de la fenêtre du pinceau {mz}')
    pg.mouse.click(30, 30); pg.wait_for_timeout(300)
    # centre de la plus grande région VEP de chaque côté (monde du T1)
    pg.evaluate("""() => { const A = SV.app.patientAnat, v = A.vepVol, M4 = SV.Mat4, af = M4.from(Array.from(v.affine)), [nx, ny] = v.dims, H = SV.app.atlas.hemiOf || {}, acc = {};
      for (let t = 0; t < v.data.length; t++) { const l = v.data[t]; if (!(l >= 1 && l <= 162) || !H[l]) continue; const a = acc[l] || (acc[l] = [0, 0, 0, 0]); a[0] += t % nx; a[1] += Math.floor(t / nx) % ny; a[2] += Math.floor(t / (nx * ny)); a[3]++; }
      const best = sd => { let b = null; for (const [l, a] of Object.entries(acc)) if (H[l] === sd && (!b || a[3] > b[3])) b = a; return b && M4.apply(af, b[0] / b[3], b[1] / b[3], b[2] / b[3]); };
      window.__ptL = best('L'); window.__ptR = best('R'); }""")
    def pane_of(key):
        return pg.evaluate("(k) => SV.app.slices.frames.findIndex(f => f.key === k)", key)
    def paint_at(key, pt, rpx=14, tool=None):
        if tool: pg.click(f'.vb2 [data-t={tool}]')
        i = pane_of(key)
        xy = pg.evaluate("(a) => { const S3 = SV.app.slices, cv = S3.panes[a.i].canvas, r = cv.getBoundingClientRect(), F = S3._frame(a.i, r.width, r.height), q = S3._toScreen(F, window[a.pt]); return [r.left + q[0], r.top + q[1]]; }", {'i': i, 'pt': pt})
        pg.mouse.move(xy[0] - rpx, xy[1]); pg.mouse.down()
        for k in range(1, 13):
            import math
            a = 2 * math.pi * k / 12; pg.mouse.move(xy[0] - rpx * math.cos(a), xy[1] + rpx * math.sin(a), steps=2)
        pg.mouse.move(xy[0], xy[1], steps=3); pg.mouse.up(); pg.wait_for_timeout(300)
    pg.evaluate("() => SV.app.slices.setCursor(window.__ptL)"); pg.wait_for_timeout(400)
    st0 = pg.evaluate("() => document.querySelector('.vb2 .vb-st').textContent")
    paint_at('axial', '__ptL')
    st1 = pg.evaluate("() => document.querySelector('.vb2 .vb-st').textContent")
    pg.evaluate("() => SV.app.slices.setCursor(window.__ptL)"); pg.wait_for_timeout(300)
    paint_at('coronal', '__ptL')
    st2 = pg.evaluate("() => document.querySelector('.vb2 .vb-st').textContent")
    check('orthogonale' in st1 and 'prêt' in st2 and 'hémisphère G' in st2, f'consignes : peindre une coupe, puis l’orthogonale ; hémisphère choisi par le trait ({st0} → {st1} → {st2})')
    pg.wait_for_timeout(400)
    mg = pg.evaluate("() => { const S3 = SV.app.slices, i = S3.frames.findIndex(f => f.key === 'axial'), c = S3.panes[i].canvas, g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < g.length; k += 4) if (g[k] === 255 && g[k + 1] === 60 && g[k + 2] === 210) n++; return n; }")
    check(mg > 10, f'dessin de la coronale visible en trait épais sur l’axiale ({mg} pixels)')
    pg.click('.vb2 [data-a=calc]'); pg.wait_for_timeout(2500)
    res = pg.evaluate("() => document.querySelector('.vb2 .vb-res').textContent")
    num = lambda t: float(re.search(r'([\d]+[,.]?\d*)\s*ml', t).group(1).replace(',', '.')) if re.search(r'([\d]+[,.]?\d*)\s*ml', t) else 0
    v0 = num(res)
    check(v0 > 0 and pg.evaluate("() => !document.querySelector('.vb2 [data-a=save]').disabled") and pg.evaluate("() => document.querySelector('.vb2 [data-tg=vol]').classList.contains('on')"), f'volume calculé, cible « le volume » ensuite : {res}')
    pg.screenshot(path=os.path.join(OUT, 'v36_brush.png'))
    # retouche du volume calculé : gomme puis annulation
    pg.evaluate("() => SV.app.slices.setCursor(window.__ptL)"); pg.wait_for_timeout(300)
    paint_at('axial', '__ptL', 10, 'erase'); v1 = num(pg.evaluate("() => document.querySelector('.vb2 .vb-res').textContent"))
    pg.click('.vb2 [data-a=undo]'); pg.wait_for_timeout(400); v2 = num(pg.evaluate("() => document.querySelector('.vb2 .vb-res').textContent"))
    check(0 <= v1 < v0 and abs(v2 - v0) < 0.05, f'gomme sur le volume calculé sans tout recalculer, puis annulation ({v0} → {v1} → {v2} ml)')
    pg.click('.vb2 [data-t=paint]')
    pg.click('.vb2 [data-a=save]'); pg.wait_for_timeout(3000)
    r = pg.evaluate("""async (a) => { const S = SV.Store, A = SV.app, M4 = SV.Mat4, d = A.dossier, v = S.volumes(d, 'exclude')[0]; if (!v) return null; const vol = await A.imagingVolume(v); let left = 0, right = 0, csf = 0; const [nx, ny] = vol.dims, af = M4.from(Array.from(vol.affine));
      const G = A.patientAnat.vepVol, gi = M4.inv(M4.from(Array.from(G.affine))), [gx, gy, gz] = G.dims;
      for (let t = 0; t < vol.data.length; t++) if (vol.data[t]) { const i = t % nx, j = Math.floor(t / nx) % ny, k = Math.floor(t / (nx * ny)), w = M4.apply(af, i, j, k); if (w[0] < 0) left++; else right++;
        const g = M4.apply(gi, w[0], w[1], w[2]).map(Math.round); const l = g[0] >= 0 && g[1] >= 0 && g[2] >= 0 && g[0] < gx && g[1] < gy && g[2] < gz ? G.data[g[0] + gx * (g[1] + gy * g[2])] : 0; if (!((l >= 1 && l <= 162) || l === 200)) csf++; }
      return { label: v.label, ml: v.derived.ml, method: v.derived.method, side: v.derived.side, left, right, csf, file: v.file, layer: (A.slvState().extraLabs || []).includes('vol:' + v.id), id: v.id, back: !!document.querySelector('#imPanel .sv-slices canvas'), dlg: !!document.querySelector('.vb-dlg.vb2') }; }""", ids)
    print('volume', r)
    check(r and r['label'] == 'Lésion frontale' and r['ml'] > 0 and r['method'] == 'brush' and r['side'] == 'L' and r['left'] > 0 and r['right'] == 0 and r['file'].startswith('derivatives/episcope-anat/') and '_desc-' in r['file'] and r['file'].endswith('_mask.nii.gz'), f'volume enregistré : masque d’exclusion, dans l’hémisphère gauche seul, dans derivatives/ {r}')
    check(r and r['csf'] == 0, f'volume limité à la substance grise et blanche segmentées (aucun voxel de LCR ni hors cerveau) {r and r["csf"]}')
    check(r and r['layer'] and r['back'] and not r['dlg'], 'volume affiché comme calque ; fenêtre fermée, coupes de l’écran Imagerie remontées')
    # deux hémisphères dans la même fenêtre : un trait de chaque côté sur l'axiale et la coronale → volume bilatéral
    pg.evaluate("() => SV.app.volumeBrush({ kind: 'roi' })"); pg.wait_for_timeout(2500)
    for pt in ('__ptL', '__ptR'):
        pg.evaluate("(p) => SV.app.slices.setCursor(window[p])", pt); pg.wait_for_timeout(300)
        paint_at('axial', pt); pg.evaluate("(p) => SV.app.slices.setCursor(window[p])", pt); pg.wait_for_timeout(300); paint_at('coronal', pt)
    st3 = pg.evaluate("() => document.querySelector('.vb2 .vb-st').textContent")
    pg.click('.vb2 [data-a=calc]'); pg.wait_for_timeout(2500)
    res2 = pg.evaluate("() => document.querySelector('.vb2 .vb-res').textContent")
    check('hémisphères G et D' in st3 and 'ml' in res2, f'pinceau sur les deux hémisphères à la fois ({st3} ; {res2})')
    pg.click('.vb2 [data-a=x]'); pg.wait_for_timeout(800)
    # intervention proposée : volume de résection dessiné → régions VEP touchées
    pg.evaluate("() => { const A = SV.app, d = A.dossier, x = SV.Store.addDecision(d, { type: 'surgery', text: '' }); window.__dec = x; const host = document.createElement('div'); host.id = 'tSurg'; host.style.cssText = 'position:fixed;left:10px;top:60px;width:900px;background:#fff;z-index:50'; document.body.appendChild(host); host.appendChild(A.surgeryEditor(x, [], () => {})); }")
    pg.wait_for_timeout(500)
    has = pg.evaluate("() => !!document.querySelector('#tSurg [data-sv=draw]') && [...document.querySelectorAll('#tSurg .tpl option')].some(o => o.value === 'volume')")
    pg.click('#tSurg [data-sv=draw]'); pg.wait_for_timeout(2500)
    pg.evaluate("() => SV.app.slices.setCursor(window.__ptL)"); pg.wait_for_timeout(300); paint_at('axial', '__ptL', 18)
    pg.evaluate("() => SV.app.slices.setCursor(window.__ptL)"); pg.wait_for_timeout(300); paint_at('coronal', '__ptL', 18)
    pg.click('.vb2 [data-a=calc]'); pg.wait_for_timeout(2500); pg.click('.vb2 [data-a=save]'); pg.wait_for_timeout(3000)
    rv = pg.evaluate("() => { const x = window.__dec, S = SV.Store, im = x.volumeId && S.byId(SV.app.dossier.imaging, x.volumeId); return { tpl: x.template, n: x.targets.length, vol: !!im, kind: im && im.derived.kind, side: x.side, line: (document.querySelector('#tSurg .surg-vol') || {}).textContent || '', sel: document.querySelector('#tSurg .tpl').value }; }")
    check(has and rv['tpl'] == 'volume' and rv['sel'] == 'volume' and rv['n'] >= 1 and rv['vol'] and rv['kind'] == 'resection' and rv['side'] == 'L' and 'volume dessiné' in rv['line'], f'intervention proposée : volume de résection dessiné, régions VEP touchées déduites {rv}')
    pg.evaluate("() => document.getElementById('tSurg').remove()")
    # couleur et opacité d'un volume (palette des ROI), appliquées aux coupes et à la vue 3D
    pg.evaluate("async () => { const A = SV.app; A.ui.screen = 'imaging'; if (A.renderImaging) await A.renderImaging(); }"); pg.wait_for_timeout(1200)
    rv = pg.evaluate("() => { const b = document.querySelector('#imVols .vol-row [data-v=style]'); if (!b) return null; b.click(); const p = document.querySelector('.vol-pop'); if (!p) return { pop: false }; const c = p.querySelector('[data-c=\"#7bd389\"]'); c.click(); const rg = p.querySelector('input[type=range]'); rg.value = 30; rg.dispatchEvent(new Event('input')); const id = b.closest('.vol-row').dataset.id, im = SV.Store.byId(SV.app.dossier.imaging, id); return { pop: true, color: im.derived.color, op: im.derived.opacity, hint: !!document.querySelector('#imVols .vol-hint'), head: document.querySelector('#imVols .card-h').textContent.trim() }; }")
    check(rv and rv['pop'] and rv['color'] == '#7bd389' and abs(rv['op'] - 0.3) < 1e-6 and rv['hint'] and rv['head'].startswith('Volumes'), f'couleur et opacité d’un volume (palette des ROI) ; en-tête de la carte sans chevauchement {rv}')
    pg.mouse.click(5, 5); pg.wait_for_timeout(200)
    # bouton « maison » : origine de l'image = milieu AC-PC (pas le centre du volume)
    hm = pg.evaluate("() => { const A = SV.app, S3 = A.slices, h = A.slvHome('pat'), b = document.querySelector('#imPanel .ip-bar [data-a=reset]'); if (!h || !b) return { h, b: !!b }; S3.setCursor([h[0] + 30, h[1] + 25, h[2] + 20]); b.click(); const c = S3.cursor, ctr = SV.Vol.center(S3.ref); return { d: Math.hypot(c[0] - h[0], c[1] - h[1], c[2] - h[2]), dc: Math.hypot(ctr[0] - h[0], ctr[1] - h[1], ctr[2] - h[2]), vc: Math.hypot(S3.viewC[0] - h[0], S3.viewC[1] - h[1], S3.viewC[2] - h[2]) }; }")
    check(hm and hm.get('d') is not None and hm['d'] < 0.01 and hm['vc'] < 0.01, f'bouton « maison » : curseur et vue au milieu AC-PC (origine de l’image), pas au centre du volume {hm}')
    # calculs TEP : la version de recalage se choisit (en service par défaut)
    rc = pg.evaluate("() => SV.app.regChoices(['PET', 'SPECT']).map(x => x.key[0] + ':' + /en service/.test(x.label))")
    check(rc and rc[0] == 'n:true' and len(rc) >= 2 and any(k[0] in 'rf' for k in rc), f'correction de volume partiel / asymétrie : une option par version de recalage, celle en service d’abord {rc}')
    kinds = pg.evaluate("() => SV.app.extraLayerKinds().filter(x => x.k.startsWith('vol:')).map(x => x.l)")
    check('Lésion frontale' in kinds, f'volume dans la liste des calques de Multimodalité {kinds}')
    mm = pg.evaluate("() => { const A = SV.app, b = document.querySelector('#imPanel .ip-bar [data-a=multi]') || [...document.querySelectorAll('#imPanel .ip-bar button')].find(x => /Multimodalit/.test(x.textContent)); if (!b) return null; A.multiMenu(b); const m = document.querySelector('.ip-multi'); const sec = m && [...m.querySelectorAll('.ipm-sec')].find(x => /ROI et volumes/.test(x.textContent)); const r = { roiSec: !!sec, volInRoi: !!(sec && sec.querySelector('[data-xl^=\"vol:\"]')), volInCalques: !![...m.querySelectorAll('.ipm-sec')].find(x => /^Calques/.test(x.textContent.trim()) && x.querySelector('[data-xl^=\"vol:\"]')) }; A.closeMenu(); return r; }")
    check(mm and mm['roiSec'] and mm['volInRoi'] and not mm['volInCalques'], f'Multimodalité : volumes rangés avec les ROI annotées (« ROI et volumes ») {mm}')
    v3 = pg.evaluate("async () => { const A = SV.app; const calls = []; const V = A.viewer || (A.viewer = {}); const old = V.setVolumes; V.setVolumes = l => calls.push(l.map(x => ({ n: x.faces.length / 3, c: x.color }))); try { await A.viewerVolumes(); } finally { if (old) V.setVolumes = old; else delete V.setVolumes; } return calls.pop() || null; }")
    check(v3 and len(v3) >= 1 and v3[0]['n'] > 10, f'volume affiché aussi dans la vue 3D (surface) {v3}')
    # export GIfTI, → ROI
    with pg.expect_download() as dl: pg.evaluate("(id) => SV.app.volumeExportGifti(SV.Store.byId(SV.app.dossier.imaging, id))", r['id'])
    path = dl.value.path(); g = open(path, encoding='utf-8').read()
    check(dl.value.suggested_filename.endswith('.surf.gii') and 'NIFTI_INTENT_POINTSET' in g and 'NIFTI_INTENT_TRIANGLE' in g, f'export GIfTI de la surface du volume ({dl.value.suggested_filename})')
    pg.evaluate("(id) => SV.app.volumeToRoi(SV.Store.byId(SV.app.dossier.imaging, id))", r['id']); pg.wait_for_timeout(800)
    roi = pg.evaluate("(id) => { const R = SV.app.dossier.rois.find(x => x.volumeId === id); return R ? { r: R.r, p: R.p } : null; }", r['id'])
    check(roi and roi['r'] > 1 and roi['p'][0] < 0, f'→ ROI : sphère équivalente centrée dans l’hémisphère gauche {roi}')
    # masque d'exclusion repris par le recalage rigide (masque de la fonction de coût)
    ex = pg.evaluate("""async () => { const A = SV.app, d = A.dossier, ref = SV.Store.refImaging(d), m = await A.exclusionUnion(await A.imagingVolume(ref), 0); return m ? { n: m.n, names: m.names } : null; }""")
    check(ex and ex['n'] > 0 and ex['names'] == ['Lésion frontale'], f'masques d’exclusion réunis pour les recalages {ex}')

    # ---------------------------------------------------------------- carte « Volumes »
    pg.evaluate("() => SV.app.renderImaging()"); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => ({ rows: document.querySelectorAll('#imVols .vol-row').length, brush: !!document.querySelector('#imVols [data-a=brush]'), mni: !!document.querySelector('#imMniQc [data-a=qc]') })")
    check(r['rows'] == 2 and r['brush'] and r['mni'], f'écran Imagerie : cartes « Volumes » (pinceau 3D) et « Recalage dans le MNI » {r}')
    tb = pg.evaluate("() => { const vis = () => [...document.querySelectorAll('#scr-imaging .im-rbody [data-tab]')].filter(c => !c.hidden).map(c => c.dataset.tab); const a = vis(); document.querySelector('#scr-imaging [data-imtab=vols]').click(); const b = vis(); const w = document.querySelector('#scr-imaging .scr-inner').getBoundingClientRect().width; return { tabs: document.querySelectorAll('#scr-imaging [data-imtab]').length, a, b, w, vw: innerWidth }; }")
    check(tb['tabs'] == 5 and set(tb['a']) == {'anat'} and set(tb['b']) == {'vols'} and tb['w'] > tb['vw'] - 80, f'post-traitements en onglets (une famille visible), écran sur toute la largeur {tb}')

    # ---------------------------------------------------------------- contrôle du recalage MNI
    pg.evaluate("() => { SV.app._mqT = null; return SV.app.mniQcDialog(); }"); pg.wait_for_timeout(4000)
    r = pg.evaluate("() => { const d = SV.app.dossier, q = d.anatomy.mni && d.anatomy.mni.qc; const cv = [...document.querySelectorAll('.vb-dlg .mq3 canvas')]; const red = cv.map(c => { const g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < g.length; i += 4) if (g[i] === 255 && g[i + 1] === 60) n++; return n; }); return { qc: q, n: cv.length, red }; }")
    print('MNI', r)
    check(r['n'] == 3 and r['qc'] and r['qc'].get('gm') is not None and r['qc'].get('wm') is not None, f'contrôle MNI : trois coupes, indices de recouvrement rangés avec la transformation {r["qc"]}')
    check(sum(r['red']) > 0, f'contours du gabarit dessinés sur le T1 du patient {r["red"]}')
    pg.click('.vb-dlg [data-m=damier]'); pg.wait_for_timeout(2500); pg.screenshot(path=os.path.join(OUT, 'v36_mniqc.png'))
    dm = pg.evaluate("() => { const c = document.querySelector('.vb-dlg .mq3 canvas'), g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let amb = 0, gray = 0; for (let i = 0; i < g.length; i += 4) { if (g[i] > 40 && g[i] - g[i + 2] > 25) amb++; else if (g[i] > 40 && Math.abs(g[i] - g[i + 2]) < 3) gray++; } return { amb, gray, leg: !document.querySelector('.vb-dlg .mq-leg').hidden, cells: document.querySelectorAll('.vb-dlg [data-cell]').length }; }")
    check(dm['amb'] > 100 and dm['gray'] > 100 and dm['leg'] and dm['cells'] == 3, f'damier : cases du gabarit teintées (ambre), du patient en gris, légende, taille des cases {dm}')
    pg.click('.vb-dlg [data-a=val]'); pg.wait_for_timeout(500)
    check(pg.evaluate("() => !!SV.app.dossier.anatomy.mni.validated"), 'transformation MNI validée depuis le contrôle')
    pg.click('.vb-dlg [data-a=x]'); pg.wait_for_timeout(500)

    # ---------------------------------------------------------------- impression du schéma 2D
    html = pg.evaluate("""(id) => { const A = SV.app, ex = SV.Store.byId(A.dossier.explorations, id); A.anatMode = 'template'; const ap = document.body.appendChild.bind(document.body); document.body.appendChild = n => n.tagName === 'IFRAME' ? n : ap(n); try { return A.implantPrint(ex); } finally { document.body.appendChild = ap; } }""", ids['ex'])
    check(html and html.count('class="ip-page"') >= 1 and 'Distance programmée' in html and 'Distance réelle' in html and '@page { size: A4 landscape' in html, 'impression A4 : une page par hémisphère, tableau électrode / distances / plots')
    if html:
        pp = pg.context.browser.new_page(); pp.set_content(html); pp.wait_for_timeout(500); pp.pdf(path=os.path.join(OUT, 'v36_print.pdf'), prefer_css_page_size=True); pp.emulate_media(media='print'); print('ip-page', pp.evaluate("() => [...document.querySelectorAll('.ip-page, .ip-right, .ipg, .ipg > div, .ip-left')].slice(0, 9).map(e => e.className + ' ' + Math.round(e.getBoundingClientRect().height))")); open(os.path.join(OUT, 'v36_print.html'), 'w').write(html); pp.close()
    check(html and all(k in html for k in ('ipg-lat', 'ipg-ins', 'ipg-med', 'ipg-inf')) and 'i2d-deep' in html.split('ipg-ins')[0] and html.count('i2d-pro') >= 4 and html.count('<tr style="height:') == html.count('<td><b>'), 'page imprimée : latérale (trajectoires, amygdale-hippocampe), insula, mésiale, inférieure ; une ligne par électrode, sans ligne vide')
    # schéma 2D : coordonnées d'affichage ramenées au monde du T1 avant le MNI (plus d'affine appliquée à l'affichage)
    mp = pg.evaluate("() => { const A = SV.app, P = A.patientAnat, M4 = SV.Mat4, old = A.anatMode; A.anatMode = 'patient'; const D = M4.from([1, 0, 0, 10, 0, 1, 0, -5, 0, 0, 1, 20, 0, 0, 0, 1]); const keep = [P.toDisplay, P.fromDisplay]; P.toDisplay = D; P.fromDisplay = M4.inv(D); try { return A.implant2dToMNI()([10, -5, 20]); } finally { [P.toDisplay, P.fromDisplay] = keep; A.anatMode = old; } }")
    check(mp and max(abs(v) for v in mp) < 1e-6, f'schéma 2D : point d’affichage → monde du T1 → MNI {mp}')

    # ---------------------------------------------------------------- galerie du diaporama
    pg.evaluate("""() => { const A = SV.app; A._pres = A._pres || null; const c = document.createElement('canvas'); c.width = 200; c.height = 100; c.getContext('2d').fillRect(10, 10, 50, 50); const u = c.toDataURL(); A.presentZoomGallery([{ src: u, title: 'a' }, { src: u, title: 'b' }], 0); }"""); pg.wait_for_timeout(400)
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(200)
    t = pg.evaluate("() => document.querySelector('.pr-lbx .pr-lbx-t').textContent")
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check(t.startswith('2 / 2') and not pg.evaluate("() => !!document.querySelector('.pr-lbx')"), f'galerie agrandissable : image suivante au clavier, Échap ferme ({t})')

    # ---------------------------------------------------------------- lot 5e : changer de référence — tout ce qui est écrit dans son repère la suit
    rx = pg.evaluate("""async (ids) => { const A = SV.app, S = SV.Store, L = SV.Library, d = A.dossier, M4 = SV.Mat4, sleep = ms => new Promise(r => setTimeout(r, ms)), t1 = S.byId(d.imaging, ids.t1), ex = S.byId(d.explorations, ids.ex);
      const v0 = await A.imagingVolume(t1), u8 = await SV.Nifti.encodeGz(v0); let n2 = null, vol = S.volumes(d)[0], roi = null;
      A.edit({ kind: 'imaging', text: 'essai : seconde T1, électrode, ROI' }, () => { n2 = S.addImaging(d, { modality: 'T1', timepoint: 'preop', date: '2021-03-01', label: 'T1 bis', bytes: u8.length, dims: v0.dims, pixdim: v0.pixdim }); n2.file = 'imaging/' + n2.id + '.nii.gz';
        const g = S.addRegVersion(d, n2, { T: [1, 0, 0, 5, 0, 1, 0, 0, 0, 0, 1, -2, 0, 0, 0, 1], refId: t1.id, method: 'rigide' }); S.setValidated(g, true, 'essai');
        ex.electrodes = (ex.electrodes || []).concat([{ id: S.uid('e'), name: 'Z', hemi: 'L', nContacts: 3, real: { refId: t1.id, tip: [-30, 0, 0], entry: [-60, 0, 0], contacts: [[-30, 0, 0], [-33.5, 0, 0], [-37, 0, 0]], source: 'manual', checked: true, status: 'ok' } }]); roi = S.addRoi(d, { p: [10, 10, 10], label: 'ROI essai' }); });
      await L.writeFile(d, n2.file, u8); if (A.ctx && A.ctx.explorationId === ex.id) { A.state.electrodes = S.toWorkspace(d, A.ctx).electrodes; if (A.rebuildElectrodes) A.rebuildElectrodes(); }
      const el = () => ex.electrodes.find(e => e.name === 'Z'), w = async im => { A._volCache = new Map(); const v = await A.imagingVolume(im); return [v.affine[3], v.affine[7], v.affine[11]].map(x => Math.round(x * 100) / 100); }, w0 = vol ? await w(vol) : null;
      const pick = async id => { A.go({ stage: 'dossier', view: 'imagerie' }); await sleep(800); (A.ui.imOpen = A.ui.imOpen || {})[id] = true; A.renderImaging(); await sleep(500); const r = document.querySelector('.im-item[data-id="' + id + '"] [data-ref]'); if (!r) return false; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); await sleep(1500); return true; };
      const ok1 = await pick(n2.id), ref1 = S.refImaging(d).id === n2.id, c1 = el().real.contacts[0].slice(), r1 = roi.p.slice(), fr1 = vol ? !!(vol.derived.frame && vol.derived.world === n2.id) : null, w1 = vol ? await w(vol) : null, mv = el().real.moved, tr1 = SV.Trust.of.electrode(d, ex, el()).status;
      const ok2 = await pick(t1.id), ref2 = S.refImaging(d).id === t1.id, c2 = el().real.contacts[0].slice(), fr2 = vol ? !vol.derived.frame : null, w2 = vol ? await w(vol) : null;
      return { ok1, ref1, c1, r1, fr1, w0, w1, mv: mv && [mv.from === t1.id, mv.validated], tr1, ok2, ref2, c2, fr2, w2, r2: roi.p, vol: !!vol }; }""", ids)
    near = lambda a, b: all(abs(x - y) < 0.03 for x, y in zip(a, b))
    check(rx['ok1'] and rx['ref1'] and near(rx['c1'], [-35, 0, 2]) and near(rx['r1'], [5, 10, 12]) and rx['mv'] == [True, True] and rx['tr1'] == 'validated', f'nouvelle référence : plots et ROI ré-exprimés par le recalage rigide (les mêmes points du cerveau), origine notée {rx["c1"]} {rx["r1"]} {rx["tr1"]}')
    check((not rx['vol']) or (rx['fr1'] and near(rx['w1'], [rx['w0'][0] - 5, rx['w0'][1], rx['w0'][2] + 2])), f'volume dessiné : fichier inchangé, placé dans le nouveau repère à la lecture {rx["w0"]} → {rx["w1"]}')
    check(rx['ok2'] and rx['ref2'] and near(rx['c2'], [-30, 0, 0]) and near(rx['r2'], [10, 10, 10]) and ((not rx['vol']) or (rx['fr2'] and near(rx['w2'], rx['w0']))), f'retour à la première référence : tout revient {rx["c2"]} {rx["w2"]}')

    errs2 = [e for e in errs if 'favicon' not in e and 'ResizeObserver' not in e]
    check(not errs2, f'aucune erreur dans la console {errs2[:4]}')
    b.close()
print('ÉCHECS :', len(fails)) if fails else print('OK v36 UI')
raise SystemExit(1 if fails else 0)
