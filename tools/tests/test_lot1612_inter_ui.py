#!/usr/bin/env python3
"""Onglet Intercritique d'une phase 1, bloc « Dérivés » (retours du 16 décembre ; Chromium headless, Playwright ; données
   synthétiques) : cotation du sommeil lisible (stades nommés, légende, hauteur, en thème sombre et clair) ; jeux de
   sources : « Voir en 3D » sur chaque ligne (ouvre Analyses et la vue 3D), menu « ⋯ » actif (voir en 3D, ouvrir le tracé,
   refaire, renommer, retirer par la corbeille).
   python3 tools/tests/test_lot1612_inter_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
# tracé synthétique d'une nuit : 2 h d'époques de 30 s (éveil, N1, N2, N3, sommeil paradoxal), deux jeux de sources des pointes
MAKE = """async () => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'INTER1612' }), ex = S.addExploration(d, { kind: 'phase1', start: '2021-05-03', end: '2021-05-07' });
  const st = 'W'.repeat(20) + '1'.repeat(10) + '2'.repeat(60) + '3'.repeat(50) + '2'.repeat(30) + 'R'.repeat(40) + 'W'.repeat(30);
  const rec = S.bindRec({ id: 'Rsyn1', title: 'Nuit synthétique', kind: 'interictal', start: '2021-05-03T22:00:00', duration: st.length * 30, channels: [], sleep: { at: '2021-05-04', chan: 'C4-A1', model: 'EEG seul', epoch: 30, stages: st, auto: st } });
  ex.recordings = [rec];
  const src = (id, title) => ({ id, kind: 'spike', title, recId: rec.id, meta: { n: 5, rate: 0.12, half: -12, color: '#c33' }, summary: { peak: 'région A', dipole: { region: 'région B', gof: 0.8 } } });
  ex.esi = [src('E1', 'Pointes 1 · essai'), src('E2', 'Pointes 2 · essai')];
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id }; }"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1280, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept('Pointes renommées') if d.type == 'prompt' else d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE); pg.wait_for_timeout(1200)
    go = lambda v: (pg.evaluate("a => SV.app.go({ stage: 'ex:' + a[0], view: a[1] })", [ids['ex'], v]), pg.wait_for_timeout(900))
    go('inter')
    # ---------------------------------------------------------------- cotation du sommeil
    hb = pg.evaluate("""() => { const b = document.querySelector('#lecMat .slpb'); if (!b) return null; const s = b.querySelector('svg').getBoundingClientRect();
      return { labs: [...b.querySelectorAll('.slpb-labs b')].map(e => e.textContent), leg: b.querySelector('.slpb-leg').textContent, h: s.height, w: s.width,
        blocks: b.querySelectorAll('svg rect:not(.slpb-row)').length, txt: b.querySelectorAll('svg text').length, col: getComputedStyle(b.querySelector('.slpb-labs b')).color }; }""")
    check(hb and hb['labs'] == ['Éveil', 'SP', 'N1', 'N2', 'N3'] and hb['h'] >= 50 and hb['w'] > 200, f'hypnogramme : stades nommés hors du dessin, hauteur suffisante {hb}')
    check(hb and hb['blocks'] == 7 and hb['txt'] == 0 and 'N3 25 min' in hb['leg'] and 'SP 20 min' in hb['leg'] and 'N2 45 min' in hb['leg'], f'blocs colorés par stade, sans texte étiré, légende des durées {hb and hb["leg"]}')
    pg.evaluate("() => { document.documentElement.dataset.theme = 'light'; document.documentElement.style.colorScheme = 'light'; }"); pg.wait_for_timeout(200)
    lt = pg.evaluate("() => getComputedStyle(document.querySelector('#lecMat .slpb-svg')).backgroundColor")
    check(lt and 'rgba(0, 0, 0, 0)' != lt, f'fond de la bande visible en thème clair {lt}')
    pg.evaluate("() => { delete document.documentElement.dataset.theme; document.documentElement.style.colorScheme = ''; }")
    # ---------------------------------------------------------------- jeux de sources : « Voir en 3D » et menu « ⋯ »
    rows = pg.evaluate("() => [...document.querySelectorAll('#lecMat .esi-row')].map(r => ({ id: r.dataset.id, v3d: !!r.querySelector('.esi-v3d') }))")
    check(len(rows) == 2 and all(r['v3d'] for r in rows), f'chaque ligne de sources a « Voir en 3D » {rows}')
    pg.click("#lecMat .esi-row[data-id=E1] .esi-more"); pg.wait_for_timeout(300)
    menu = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu')].map(m => m.textContent).join(' | ')")
    check(all(k in menu for k in ['Voir en 3D', 'Ouvrir le tracé', 'Refaire le calcul', 'Renommer', 'Retirer (corbeille)']), f'menu « ⋯ » : voir en 3D, ouvrir le tracé, refaire, renommer, retirer {menu[:160]}')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    # renommer (fenêtre de l'application ; sous Playwright, la boîte du navigateur)
    pg.click("#lecMat .esi-row[data-id=E1] .esi-more"); pg.wait_for_timeout(200)
    pg.locator('.ctx-menu').get_by_text('Renommer…', exact=True).click(); pg.wait_for_timeout(300)
    pg.wait_for_timeout(300)
    rn = pg.evaluate("id => ({ t: SV.Store.byId(SV.app.dossier.explorations, id).esi.find(r => r.id === 'E1').title, shown: [...document.querySelectorAll('#lecMat .esi-row b')].map(b => b.textContent) })", ids['ex'])
    check(rn['t'] == 'Pointes renommées' and 'Pointes renommées' in rn['shown'], f'renommer : enregistré et redessiné dans l’onglet {rn}')
    # retirer : par la corbeille
    pg.click("#lecMat .esi-row[data-id=E2] .esi-more"); pg.wait_for_timeout(200)
    pg.locator('.ctx-menu').get_by_text('Retirer (corbeille)', exact=True).click(); pg.wait_for_timeout(500)
    rm = pg.evaluate("id => { const d = SV.app.dossier; return { left: SV.Store.byId(d.explorations, id).esi.map(r => r.id), trash: (d.trash || []).filter(t => t.itemId === 'E2').length, rows: document.querySelectorAll('#lecMat .esi-row').length }; }", ids['ex'])
    check(rm['left'] == ['E1'] and rm['trash'] == 1 and rm['rows'] == 1, f'retirer : rangé dans la corbeille, ligne retirée {rm}')
    # voir en 3D : Analyses de l'exploration, résultat dans la vue 3D
    pg.evaluate("() => { window.__shown = null; const f = SV.app.esiShow; SV.app.esiShow = function (r, o) { window.__shown = r && r.id; return f.call(this, r, o); }; }")
    pg.click("#lecMat .esi-row[data-id=E1] .esi-v3d"); pg.wait_for_timeout(1500)
    v3 = pg.evaluate("() => ({ shown: window.__shown, view: SV.app.ctx && (SV.app.ctx.view || (SV.app.loc && SV.app.loc.view)), hash: location.hash })")
    check(v3['shown'] == 'E1', f'« Voir en 3D » : la vue 3D montre ce jeu de sources {v3}')
    # un clic sur la carte du sommeil ouvre le tracé sur la stadification (et non le tracé seul)
    go('inter')
    pg.evaluate("() => { window.__open = null; SV.app.recOpenAt = async (r, t, o) => { window.__open = [r.id, o && o.meth]; }; }")
    pg.click('#lecMat .rc-p[data-go=slp]'); pg.wait_for_timeout(300)
    check(pg.evaluate("() => window.__open") == ['Rsyn1', 'slp'], f'clic sur « Sommeil » : tracé ouvert sur la stadification {pg.evaluate("() => window.__open")}')
    bad = [e for e in errs if 'favicon' not in e and 'WebGL' not in e]
    check(not bad, f'aucune erreur dans la console {bad[:4]}')
    b.close()
print('ÉCHECS : %d' % len(fails) if fails else 'tout est ok')
sys.exit(1 if fails else 0)
