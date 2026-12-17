#!/usr/bin/env python3
"""Ligne v4 — écrans 1280 × 1024 et projection (Chromium headless, Playwright ; dossier synthétique) :
   densité compacte automatique (html.dense) : barres, en-têtes, chrono et frise plus fins, liste des crises sur la ligne des
   onglets ; densité choisie (normale, projection : html.proj, textes plus grands) ; volets de gauche et de droite élargis à la
   poignée, largeur gardée au rechargement, double-clic = largeur d'origine.
   python3 tools/tests/test_density_ui.py   (après python3 tools/build.py)"""
import os, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'DENSE' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = E; const z = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' }); await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { d: d.id, ex: ex.id, z: z.id }; }"""
M = """() => { const h = s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : 0; }, t = s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top) : -1; };
  return { dense: document.documentElement.classList.contains('dense'), proj: document.documentElement.classList.contains('proj'), view: h('#view3d'), tl: h('#timelineWrap'), chrono: h('.chrono'), top: h('.topbar'),
    bandTop: t('.sz-band'), tabsTop: t('.sb-tabs'), fs: parseFloat(getComputedStyle(document.body).fontSize), left: Math.round(document.querySelector('.layout > .panel.left').getBoundingClientRect().width) }; }"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 920}, locale='fr-FR'); pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1')")
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(800)
    pg.evaluate("id => SV.app.openSeizure(id)", ids['z']); pg.wait_for_timeout(1800)
    a = pg.evaluate(M)
    check(a['dense'] and not a['proj'] and a['tl'] <= 175 and a['chrono'] < 200 and a['top'] < 120, f'1280 × 920 : densité compacte automatique — barres, chrono et frise plus fins {a}')
    check(abs(a['bandTop'] - a['tabsTop']) < 12, f'liste courte des crises sur la ligne des onglets {a["bandTop"]} / {a["tabsTop"]}')
    check(a['view'] >= 540, f'vue 3D : au moins 540 px de haut sur 920 ({a["view"]})')
    # volet de gauche élargi à la poignée, largeur gardée au rechargement, double-clic = largeur d'origine
    g = pg.query_selector('.layout > .panel.left > .panel-grip'); bx = g.bounding_box(); x = bx['x'] + bx['width'] / 2; y = bx['y'] + 200
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 60, y, steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    w1 = pg.evaluate(M)['left']; st = pg.evaluate("() => JSON.parse(localStorage.getItem('sv_panel_w') || 'null')")
    check(w1 >= a['left'] + 50 and st and abs(st['left'] - w1) <= 1, f'volet de gauche élargi à la poignée ({a["left"]} → {w1} px), largeur gardée {st}')
    pg.reload(); pg.wait_for_function("() => window.SV && SV.app && SV.Library && SV.app.openDossier", timeout=60_000); pg.wait_for_timeout(1000)
    pg.evaluate("id => SV.app.openDossier(id, { quiet: true })", ids['d']); pg.wait_for_timeout(800); pg.evaluate("id => SV.app.openSeizure(id)", ids['z'])
    # sous charge, le volet se pose après l'ouverture de la crise : attendre la mise en page (au plus 15 s), puis mesurer
    try: pg.wait_for_function("w => { const p = document.querySelector('.layout > .panel.left'); return p && Math.abs(p.getBoundingClientRect().width - w) <= 1; }", arg=w1, timeout=15_000)
    except Exception: pass
    w2 = pg.evaluate(M)['left']; check(abs(w2 - w1) <= 1, f'largeur retrouvée au rechargement ({w2} px)')
    pg.dblclick('.layout > .panel.left > .panel-grip'); pg.wait_for_timeout(300); w3 = pg.evaluate(M)['left']
    check(abs(w3 - a['left']) <= 1, f'double-clic : largeur d’origine ({w3} px)')
    # densité choisie : normale, projection
    pg.evaluate("() => { document.documentElement.dataset.density = 'normal'; SV.app.densityApply(); }"); pg.wait_for_timeout(300); n = pg.evaluate(M)
    check(not n['dense'] and not n['proj'] and n['tl'] > a['tl'], f'densité « normale » : barres d’origine même sur une fenêtre basse {n}')
    pg.evaluate("() => { document.documentElement.dataset.density = 'large'; SV.app.densityApply(); }"); pg.wait_for_timeout(300); pj = pg.evaluate(M)
    check(pj['dense'] and pj['proj'] and pj['fs'] >= 15, f'densité « projection » : barres fines, textes plus grands ({pj["fs"]} px) {pj}')
    pg.evaluate("() => { delete document.documentElement.dataset.density; SV.app.densityApply(); }")
    # grand écran : densité normale automatique
    pg.set_viewport_size({'width': 1920, 'height': 1080}); pg.wait_for_timeout(500); big = pg.evaluate(M)
    check(not big['dense'] and not big['proj'], f'1920 × 1080 : densité normale automatique {big}')
    check(not [e for e in errs if 'favicon' not in e], f'aucune erreur de console {errs[:3]}')
    b.close()
print(f'\n{len(fails)} ÉCHEC(S)' if fails else '\nTOUT VERT'); raise SystemExit(1 if fails else 0)
