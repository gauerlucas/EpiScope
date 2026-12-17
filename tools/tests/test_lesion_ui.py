#!/usr/bin/env python3
"""4.0 — lésion et segmentation (Chromium headless, Playwright ; données synthétiques générées ici) :
   - pinceau 3D sans anatomie : l'aimant suit le signal du T1 (cavité de LCR, puis son liseré), « combler les trous »,
     volume d'exclusion enregistré (contrainte « magnet ») ;
   - régions exclues de la segmentation : carte de l'anatomie, contexte de segmentation rempli en miroir, étiquettes retirées ;
   - correction de la segmentation sur les coupes : pipette, remplir (renommer une région), pinceau, îlots, annuler,
     « Recalculer » (couche aparc+aseg → tout refait ; couche VEP → régions de l'auteur).
   python3 tools/tests/test_lesion_ui.py   (après python3 tools/build.py)"""
import os, math, time
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools', 'tests', 'out'); os.makedirs(OUT, exist_ok=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)

# T1 synthétique 64³ à 3 mm : tête, cerveau (SB 110 au centre, SG 70), cavité de LCR (15) à gauche, liseré gliotique (45)
SETUP = """async () => {
  const S = SV.Store, L = SV.Library, M4 = SV.Mat4, A0 = SV.app, n = 64, aff = [3, 0, 0, -96, 0, 3, 0, -110, 0, 0, 3, -80, 0, 0, 0, 1];
  const d = S.newDossier({ pseudo: 'LESUI' });
  const mk = (f, T) => { const data = new (T || Int16Array)(n * n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + n * j + n * n * k] = f(i, j, k); return { dims: [n, n, n], pixdim: [3, 3, 3], affine: Float64Array.from(aff), data, slope: 1, inter: 0 }; };
  const brain = (i, j, k) => Math.hypot((i - 32) / 22, (j - 36) / 26, (k - 30) / 20) < 1, cav = [20, 36, 30];
  const rc = (i, j, k) => Math.hypot(i - cav[0], j - cav[1], k - cav[2]);
  const t1 = mk((i, j, k) => rc(i, j, k) < 4 ? 15 : rc(i, j, k) < 5.2 ? 45 : brain(i, j, k) ? (Math.hypot(i - 32, j - 36, k - 30) < 10 ? 110 : 70) : Math.hypot((i - 32) / 26, (j - 36) / 30, (k - 30) / 24) < 1 ? 30 : 4);
  const u8 = await SV.Nifti.encodeGz(t1), im = S.addImaging(d, { modality: 'T1', timepoint: 'postop', date: '2022-01-10', ref: true, bytes: u8.length, dims: t1.dims, pixdim: t1.pixdim }); im.file = 'imaging/' + im.id + '.nii.gz'; await L.writeFile(d, im.file, u8);
  await L.save(d); await A0.openDossier(d.id, { quiet: true }); A0.patientAnat = null;
  window.__cav = M4.apply(M4.from(aff), cav[0], cav[1], cav[2]); window.__rim = M4.apply(M4.from(aff), cav[0], cav[1], cav[2] + 4.6);
  window.__mirror = M4.apply(M4.from(aff), 64 - cav[0], cav[1], cav[2]);
  return { d: d.id, t1: im.id, cavMl: +(4 / 3 * Math.PI * Math.pow(4 * 3, 3) / 1000).toFixed(2) };
}"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1'); localStorage.setItem('sv_im_right','1')")
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate(SETUP); pg.wait_for_timeout(1000)
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'imagerie' })"); pg.wait_for_timeout(2500)

    # ---------------------------------------------------------------- pinceau 3D sans anatomie : aimant
    r = pg.evaluate("async () => { const A = SV.app; A.ui.imTab = 'post'; await A.renderImaging(); await new Promise(r => setTimeout(r, 500)); const b = document.querySelector('.vol-h [data-a=brush]'); return b ? { dis: b.disabled, title: b.title } : null; }")
    check(r is not None and not r['dis'] and 'aimant' in r['title'], f'« dessiner un volume… » ouvert sans anatomie (aimant) {r}')
    pg.evaluate("() => SV.app.volumeBrush({ kind: 'exclude', magnet: true, label: 'cavité' })"); pg.wait_for_timeout(3000)
    r = pg.evaluate("() => { const b = document.querySelector('.vb-dlg.vb2'); if (!b) return null; return { tool: (b.querySelector('[data-t].on') || {}).dataset.t, mag: !b.querySelector('.vb-mag').hidden, panes: b.querySelectorAll('.sv-slices canvas').length, head: b.querySelector('.vb-head .muted').textContent }; }")
    check(r and r['tool'] == 'magnet' and r['mag'] and r['panes'] >= 3 and 'cavité pleine de LCR' in r['head'], f'fenêtre du pinceau sans anatomie : aimant choisi, réglages visibles, coupes {r}')
    def click_at(key, pt):
        i = pg.evaluate("(k) => SV.app.slices.frames.findIndex(f => f.key === k)", key)
        xy = pg.evaluate("(a) => { const S3 = SV.app.slices, cv = S3.panes[a.i].canvas, r = cv.getBoundingClientRect(), F = S3._frame(a.i, r.width, r.height), q = S3._toScreen(F, window[a.pt]); return [r.left + q[0], r.top + q[1]]; }", {'i': i, 'pt': pt})
        pg.mouse.move(xy[0], xy[1]); pg.mouse.down(); pg.mouse.move(xy[0] + 1, xy[1], steps=2); pg.mouse.up(); pg.wait_for_timeout(500)
    def read_ml():
        return pg.evaluate("() => { const t = document.querySelector('.vb2 .vb-res').textContent; const m = /([\\d,]+) ml/.exec(t); return m ? +m[1].replace(',', '.') : 0; }")
    def wait_ml(prev):
        # le calcul de l'aimant suit le clic ; la CI est environ trois fois plus lente qu'un poste : attente du volume changé
        # puis stable (deux lectures égales), 30 s au plus, au lieu d'un délai fixe
        t, last = time.time(), None
        while time.time() - t < 30:
            v = read_ml()
            if v != prev and v == last: return v
            last = v; pg.wait_for_timeout(400)
        return read_ml()
    pg.evaluate("() => SV.app.slices.setCursor(window.__cav)"); pg.wait_for_timeout(400)
    click_at('axial', '__cav')
    ml1 = wait_ml(0)
    check(0.6 * ids['cavMl'] < ml1 < 1.4 * ids['cavMl'], f'un clic d’aimant dans la cavité : son volume ({ml1} ml, attendu ≈ {ids["cavMl"]} ml)')
    pg.evaluate("() => SV.app.slices.setCursor(window.__rim)"); pg.wait_for_timeout(300)
    click_at('axial', '__rim')
    ml2 = wait_ml(ml1)
    check(ml2 > ml1 * 1.15 and ml2 < ml1 * 3, f'second clic sur le liseré gliotique : le volume s’agrandit du liseré seulement ({ml1} → {ml2} ml)')
    pg.click('.vb2 [data-a=holes]'); pg.wait_for_timeout(600)
    pg.wait_for_timeout(400); ml3 = read_ml()
    check(ml3 >= ml2, f'« combler les trous » : rien de perdu ({ml2} → {ml3} ml)')
    pg.click('.vb2 [data-a=undo]'); pg.wait_for_timeout(400)
    t = time.time(); ml4 = read_ml()
    while abs(ml4 - ml2) >= 0.05 and time.time() - t < 15: pg.wait_for_timeout(300); ml4 = read_ml()
    check(abs(ml4 - ml2) < 0.05, f'annuler revient au volume d’avant ({ml4} ml)')
    pg.screenshot(path=os.path.join(OUT, 'lesion_magnet.png'))
    pg.click('.vb2 [data-a=save]'); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => { const S = SV.Store, v = S.volumes(SV.app.dossier, 'exclude'); return v.map(x => ({ c: x.derived.constraint, m: !!x.derived.magnet, side: x.side || x.derived.side || null, label: x.label })); }")
    check(len(r) == 1 and r[0]['c'] == 'magnet' and r[0]['m'], f'volume d’exclusion enregistré, fait à l’aimant {r}')

    # ---------------------------------------------------------------- régions exclues de la segmentation
    r = pg.evaluate("""async () => { const A = SV.app; const box = document.createElement('div'); document.body.appendChild(box); A.renderAnatomyCard(box); const t = box.textContent, btn = !!box.querySelector('[data-ax=draw]'); box.remove(); return { t, btn }; }""")
    check('Régions exclues de la segmentation' in r['t'] and 'une région exclue' in r['t'] and r['btn'], f'carte de l’anatomie : régions exclues annoncées, bouton pour en dessiner une {r["t"][:160]}')
    r = pg.evaluate("""async (id) => { const A = SV.app, S = SV.Store, d = A.dossier, ref = S.refImaging(d); A.ui.segCtx = null; const ctx = await A.segContext(ref, () => {}); const L = ctx.lesion; if (!L) return { none: true };
      const M4 = SV.Mat4, Ai = M4.inv(M4.from(Array.from(ctx.conf.affine))), at = w => { const v = M4.apply(Ai, w[0], w[1], w[2]); return Math.round(v[0]) + 256 * (Math.round(v[1]) + 256 * Math.round(v[2])); };
      const c = at(window.__cav), m = at(window.__mirror), lab = new Uint8Array(L.mask.length).fill(3), info = {}; A.anatExclLabels(ctx, lab, info);
      const key1 = ctx.exKey, same = (await A.segContext(ref, () => {})) === ctx;
      return { cm3: L.cm3, mir: L.mirrored, inMask: L.mask[c], raw: ctx.confRaw.data[c], filled: ctx.conf.data[c], mirror: ctx.conf.data[m], removed: info.lesionRemoved, zero: lab[c], key: !!key1, same }; }""", ids['t1'])
    print('contexte', r)
    check(not r.get('none') and r['inMask'] == 1 and r['cm3'] > 5 and r['mir'] > 0.9, f'contexte de segmentation : région exclue sur la grille conformée ({r.get("cm3")} cm³, {r.get("mir")} en miroir)')
    check(r.get('raw', 99) < r.get('mirror', 0) * 0.5 and abs(r.get('filled', 0) - r.get('mirror', -99)) <= 3, f'la cavité est remplie par le signal symétrique avant la segmentation (brut {r.get("raw")}, rempli {r.get("filled")}, miroir {r.get("mirror")})')
    check(r.get('removed', 0) > 1000 and r.get('zero') == 0 and r.get('same'), f'étiquettes de la région exclue retirées ({r.get("removed")} voxels), contexte gardé tant que les masques ne changent pas')

    # correction à la main d'avant le suivi des régions exclues : l'utilisateur déclare qu'elle en tient compte (retour du poste, 14 décembre)
    r = pg.evaluate("""async () => { const A = SV.app, D = A.dossier, keep = D.anatomy; D.anatomy = { id: 'Aessai000000001', code: 'an-01', status: 'done', date: SV.Store.now(), segmentation: { method: 'edit', name: 'correction à la main', edit: {} } };
      const card = () => { const box = document.createElement('div'); document.body.appendChild(box); A.renderAnatomyCard(box); return box; };
      let box = card(); const t0 = box.querySelector('.an-excl').textContent, ack = box.querySelector('[data-ax=ack]'); if (ack) ack.click(); box.remove();
      box = card(); const t1 = box.querySelector('.an-excl').textContent; box.remove(); const L = D.anatomy.lesion; D.anatomy = keep;
      return { t0, t1, ack: !!ack, by: L && L.by, key: !!(L && L.key), names: L && L.names }; }""")
    check(r['ack'] and 'avant le suivi des régions exclues' in r['t0'] and 'recalculez' not in r['t1'] and 'déclaré' in r['t1'] and r['by'] == 'user' and r['key'] and r['names'], f'ancienne correction à la main : « elle en tient compte » enlève l’avertissement, sans recalcul {r}')

    # ---------------------------------------------------------------- correction de la segmentation
    r = pg.evaluate("""async () => { const A0 = SV.app, n = 64, M4 = SV.Mat4, aff = [3, 0, 0, -96, 0, 3, 0, -110, 0, 0, 3, -80, 0, 0, 0, 1], At = A0.atlas;
      const brain = (i, j, k) => Math.hypot((i - 32) / 22, (j - 36) / 26, (k - 30) / 20) < 1;
      const hl = Object.keys(At.hemiOf).map(Number).find(r => r >= 1 && r <= 162 && At.hemiOf[r] === 'L'), hr = Object.keys(At.hemiOf).map(Number).find(r => r >= 1 && r <= 162 && At.hemiOf[r] === 'R');
      const mk = f => { const data = new Uint8Array(n * n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i + n * j + n * n * k] = f(i, j, k); return { dims: [n, n, n], pixdim: [3, 3, 3], affine: Float64Array.from(aff), data }; };
      const seg = mk((i, j, k) => !brain(i, j, k) ? 0 : Math.hypot(i - 32, j - 36, k - 30) < 10 ? 2 : (i < 32 ? 3 : 42)), vep = mk((i, j, k) => !brain(i, j, k) ? 0 : Math.hypot(i - 32, j - 36, k - 30) < 10 ? 200 : (i < 32 ? hl : hr));
      const names = []; names[2] = 'Left-Cerebral-White-Matter'; names[3] = 'ctx-lh-essai'; names[42] = 'ctx-rh-essai';
      A0.patientAnat = { segVol: seg, vepVol: vep, meta: { names, colors: [] } }; const D = A0.dossier; D.anatomy = { status: 'done', date: SV.Store.now(), segmentation: { method: 'net', name: 'réseau MeshNet tel quel' } };
      window.__L = M4.apply(M4.from(aff), 20, 36, 30); window.__R = M4.apply(M4.from(aff), 44, 36, 30);
      let n3 = 0; for (const v of seg.data) if (v === 3) n3++; return { hl, hr, n3 }; }""")
    seg0 = r
    pg.evaluate("() => SV.app.segEditOpen()"); pg.wait_for_timeout(2500)
    r = pg.evaluate("() => { const b = document.getElementById('segEdit'); return b && { cv: b.querySelectorAll('.se-panes canvas').length, lay: (b.querySelector('[data-l].on') || {}).dataset.l, run: b.querySelector('[data-a=run]').disabled, opts: b.querySelectorAll('#seList option').length }; }")
    check(r and r['cv'] == 3 and r['lay'] == 'seg' and r['run'] and r['opts'] >= 3, f'fenêtre « Corriger la segmentation » : trois coupes, couche aparc+aseg, rien à recalculer, régions du volume proposées {r}')
    def se_click(vi, pt, shift=False):
        xy = pg.evaluate("""(a) => { const b = document.getElementById('segEdit'), P = b._st, cv = b.querySelectorAll('.se-panes canvas')[a.vi], r = cv.getBoundingClientRect();
          const V = [[[-1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, 1]]][a.vi], w = window[a.pt], dd = [0, 1, 2].map(c => w[c] - P.pos[c]), st = 200 / 256;
          const px = 128 + (dd[0] * V[0][0] + dd[1] * V[0][1] + dd[2] * V[0][2]) / st, py = 128 - (dd[0] * V[1][0] + dd[1] * V[1][1] + dd[2] * V[1][2]) / st; return [r.left + px / 256 * r.width, r.top + py / 256 * r.height]; }""", {'vi': vi, 'pt': pt})
        if shift: pg.keyboard.down('Shift')
        pg.mouse.click(xy[0], xy[1])
        if shift: pg.keyboard.up('Shift')
        pg.wait_for_timeout(300)
    se_click(0, '__L', shift=True)
    pg.click('#segEdit [data-t=pick]'); se_click(0, '__L')
    cur = pg.evaluate("() => document.getElementById('segEdit')._st.cur")
    check(cur == 3, f'pipette : la région sous le clic devient la région choisie ({cur})')
    pg.fill('#segEdit .se-cur', '42'); pg.dispatch_event('#segEdit .se-cur', 'change'); pg.wait_for_timeout(200)
    pg.click('#segEdit [data-t=fill]'); pg.uncheck('#segEdit .se-plane'); se_click(0, '__L')
    r = pg.evaluate("() => { const b = document.getElementById('segEdit'), P = b._st; return { ch: P.changed.size, run: b.querySelector('[data-a=run]').disabled, stat: b.querySelector('.se-stat').textContent }; }")
    check(r['ch'] == seg0['n3'] and not r['run'] and 'voxels changés' in r['stat'], f'« remplir » en 3D : toute la région gauche renommée ({r["ch"]} / {seg0["n3"]} voxels) ; « Recalculer » possible')
    pg.click('#segEdit [data-a=undo]'); pg.wait_for_timeout(300)
    r = pg.evaluate("() => document.getElementById('segEdit')._st.changed.size")
    check(r == 0, f'annuler : plus aucune correction ({r})')
    # îlot : un disque de la région droite peint au milieu de la région gauche, puis « retirer les îlots »
    pg.evaluate("() => { const e = document.querySelector('#segEdit .se-r'); e.value = 6; e.dispatchEvent(new Event('input')); }")
    pg.click('#segEdit [data-t=paint]'); se_click(0, '__L')
    r = pg.evaluate("(a) => { const b = document.getElementById('segEdit'), P = b._st; return { ch: P.changed.size }; }", seg0)
    pg.click('#segEdit [data-a=islands]'); pg.wait_for_timeout(500)
    r2 = pg.evaluate("""() => { const b = document.getElementById('segEdit'), P = b._st, A = SV.app.patientAnat, sv = A.segVol, M4 = SV.Mat4, v = M4.apply(M4.inv(M4.from(Array.from(sv.affine))), ...window.__L), t = Math.round(v[0]) + 64 * (Math.round(v[1]) + 64 * Math.round(v[2]));
      let diff = 0; const buf = P.layer === 'seg' ? null : null; return { here: b.querySelector('.se-stat').textContent, undo: P.undo.length }; }""")
    check(r['ch'] > 5 and 'au curseur : ctx-lh-essai' in r2['here'] and 'aucune correction' in r2['here'], f'pinceau dans la région gauche ({r["ch"]} voxels) puis îlots rendus à la région voisine : le curseur retombe dans ctx-lh-essai {r2["here"][:90]}')
    pg.screenshot(path=os.path.join(OUT, 'lesion_segedit.png'))
    # « Recalculer » : couche aparc+aseg → segEditRecompute avec les étiquettes corrigées ; puis couche VEP → régions de l'auteur
    pg.evaluate("() => { const A = SV.app; A.__fin = A.finishAnatomy; A.__judge = A.segJudge; A.segJudge = async () => ({ ok: true, why: [], score: 1 }); A.finishAnatomy = async (ctx, cand, X) => { window.__fa = { id: cand.id, layer: cand.info.edit.layer, vox: cand.info.edit.voxels, base: cand.info.edit.base, vep: !!X.vep, n: cand.labels.length, aff: ctx.conf.affine.length, list: ctx.list.length }; A.ui.anatJob = null; X.job.done('ok'); }; }")
    pg.click('#segEdit [data-t=fill]'); se_click(0, '__L')
    pg.click('#segEdit [data-a=run]'); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => ({ fa: window.__fa || null, open: !!document.getElementById('segEdit') })")
    check(r['fa'] and r['fa']['id'] == 'edit' and r['fa']['layer'] == 'seg' and r['fa']['vox'] > 1000 and not r['fa']['vep'] and r['fa']['n'] == 64 ** 3 and r['fa']['base'] == 'réseau MeshNet tel quel' and not r['open'], f'« Recalculer » (aparc+aseg) : anatomie refaite depuis les étiquettes corrigées, méthode d’origine notée {r}')
    pg.evaluate("() => { window.__fa = null; SV.app.segEditOpen({ layer: 'vep' }); }"); pg.wait_for_timeout(2000)
    pg.evaluate("(a) => { const b = document.getElementById('segEdit'); b._st.cur = a.hr; }", seg0)
    se_click(0, '__L', shift=True); pg.click('#segEdit [data-t=fill]'); pg.check('#segEdit .se-plane'); se_click(0, '__L')
    c0 = pg.evaluate("() => { const P = document.getElementById('segEdit')._st; return { ch: P.changed.size, st: P.strokes.length }; }")
    # retours du 15 déc. (soir) : le trait (remplissage dans la coupe) n'est pas encore étendu en volume → « Recalculer » propose
    # de l'étendre d'abord (accepté sous automate) : aperçu dans les coupes, la fenêtre reste ouverte
    pg.click('#segEdit [data-a=run]'); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => { const b = document.getElementById('segEdit'); return { fa: window.__fa || null, open: !!b, ch: b ? b._st.changed.size : 0, gen: b ? b._st.genAt : 0 }; }")
    check(c0['st'] == 1 and r['open'] and not r['fa'] and r['ch'] > c0['ch'] and r['gen'] == 1, f'« Recalculer » avec un trait non étendu : étendu en volume d’abord, aperçu ({c0["ch"]} → {r["ch"]} voxels), rien de calculé {r}')
    pg.click('#segEdit [data-a=undo]'); pg.wait_for_timeout(300)
    r = pg.evaluate("() => document.getElementById('segEdit')._st.changed.size")
    check(r == c0['ch'], f'annuler : l’extension en volume s’annule d’un coup ({r} / {c0["ch"]})')
    pg.click('#segEdit [data-a=gen]'); pg.wait_for_timeout(800)
    r = pg.evaluate("() => document.getElementById('segEdit')._st.changed.size")
    check(r > c0['ch'], f'« étendre les traits en volume » : la correction gagne les coupes voisines ({c0["ch"]} → {r} voxels)')
    pg.click('#segEdit [data-a=run]'); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => window.__fa")
    check(r and r['layer'] == 'vep' and r['vep'] and 0 < r['vox'] < seg0['n3'], f'couche VEP, trait dans une coupe étendu en volume puis « Recalculer » : régions de l’auteur passées au calcul des surfaces {r}')
    pg.evaluate("() => { const A = SV.app; A.finishAnatomy = A.__fin; A.segJudge = A.__judge; }")

    bad = [e for e in errs if 'favicon' not in e and 'WebGL' not in e and 'GPU' not in e]
    check(not bad, f'aucune erreur dans la console {bad[:4]}')
    b.close()
print(f'\n{len(fails)} échec(s)')
raise SystemExit(1 if fails else 0)
