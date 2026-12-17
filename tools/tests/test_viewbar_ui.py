#!/usr/bin/env python3
"""Ligne v4 — barre de vue unique et ligne d'état (Chromium headless, Playwright ; données synthétiques) :
   même ordre dans tous les postes de travail, panneaux « 3D + coupes | 3D | Coupes », espace « Patient | MNI »,
   ligne d'état sous les vues, orientation repliée quand la barre est étroite ; rien n'est écrit au dossier.
   python3 tools/tests/test_viewbar_ui.py   (après python3 tools/build.py)"""
import os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'BARRE' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
  const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id, z1: z1.id, d: d.id }; }"""
BAR = "() => [...document.querySelectorAll('.viewbar .vrow:not(.sub) > *')].filter(e => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0).map(e => e.id || e.className)"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    def page(w, h):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR'); pg = ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
        ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(1200)
        return pg, ids, errs
    go = lambda pg, ids, view, sz=False: (pg.evaluate("([ex, v, z]) => SV.app.go(Object.assign({ stage: 'ex:' + ex, view: v }, z ? { seizureId: z } : {}))", [ids['ex'], view, ids['z1'] if sz else None]), pg.wait_for_timeout(1400))
    pg, ids, errs = page(1920, 1000)
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length")
    # ---------------------------------------------------------------- même ordre partout
    AFF = {'btnDisp'}; bars = {}
    for v, z in [('crise', True), ('stim', False), ('planif', False), ('analyses', False), ('thermo', False)]:
        go(pg, ids, v, z); bars[v] = pg.evaluate(BAR)
    ok = all(B[-2:] == ['btnPng', 'btnShellMax'] and B[-3] in AFF and B[-4] == 'anatSwitch' and 'paneSeg' in B and B.index('paneSeg') < B.index('spacer') and 'btnDock' not in B for B in bars.values())
    check(ok, f'cinq postes de travail : panneaux à gauche ; à droite, dans l’ordre, espace, Affichage, Capture, agrandir {bars["crise"]} · {bars["stim"]}')
    sw = pg.evaluate("() => [...document.querySelectorAll('#anatSwitch button')].map(b => b.textContent)")
    check(sw == ['Patient', 'MNI'], f'un seul commutateur d’espace, écrit « Patient | MNI » {sw}')
    # ---------------------------------------------------------------- panneaux
    go(pg, ids, 'crise', True)
    st0 = pg.evaluate("() => document.getElementById('viewStatus').textContent"); p0 = pg.evaluate("() => document.querySelector('#paneSeg .on').dataset.pane")
    check(p0 == '3d' and st0.startswith('Espace MNI (gabarit)') and 'Curseur' not in st0, f'à l’ouverture : 3D seule ; ligne d’état « {st0} »')
    pg.click('#paneSeg [data-pane=both]'); pg.wait_for_timeout(2500)
    s1 = pg.evaluate("() => ({ dock: !document.getElementById('sliceDock').hidden, on: document.querySelector('#paneSeg .on').dataset.pane, st: document.getElementById('viewStatus').textContent, own: document.querySelectorAll('#sliceDock .ip-space').length, w3: document.getElementById('view3d').getBoundingClientRect().width })")
    check(s1['dock'] and s1['on'] == 'both' and 'Curseur' in s1['st'] and '(MNI)' in s1['st'] and 'droite du patient à gauche' in s1['st'] and s1['own'] == 0 and s1['w3'] > 100, f'« 3D + coupes » : volet ouvert, sans commutateur d’espace propre ; ligne d’état « {s1["st"]} »')
    pg.evaluate("() => { const A = SV.app, c = A.slices.cursor.slice(); c[0] += 12; A.slices.setCursor(c); }"); pg.wait_for_timeout(300)
    s1b = pg.evaluate("() => document.querySelector('#viewStatus .vs-cur').textContent")
    check('12,0' in s1b, f'le curseur des coupes est suivi dans la ligne d’état « {s1b} »')
    # région sous le curseur, avec son origine (gabarit : « atlas »)
    rg = pg.evaluate("() => { const A = SV.app; A.slices.setCursor([-42, -20, 52]); return new Promise(r => setTimeout(() => r((document.querySelector('#viewStatus .vs-reg') || {}).textContent || ''), 300)); }")
    check(len(rg) > 6 and 'atlas' in rg, f'région sous le curseur dans la ligne d’état, avec son origine « {rg} »')
    pg.click('#paneSeg [data-pane=slices]'); pg.wait_for_timeout(600)
    s2 = pg.evaluate("() => ({ v3: getComputedStyle(document.getElementById('view3d')).display, w: Math.round(document.getElementById('sliceDock').getBoundingClientRect().width), c: Math.round(document.querySelector('.center').getBoundingClientRect().width) })")
    check(s2['v3'] == 'none' and s2['w'] >= s2['c'] - 4, f'« Coupes » : les coupes prennent la place de la 3D {s2}')
    pg.click("#paneSeg [data-pane='3d']"); pg.wait_for_timeout(600)
    s3 = pg.evaluate("() => ({ dock: !document.getElementById('sliceDock').hidden, v3: getComputedStyle(document.getElementById('view3d')).display, st: document.getElementById('viewStatus').textContent })")
    check(not s3['dock'] and s3['v3'] != 'none' and 'Curseur' not in s3['st'], f'« 3D » : volet fermé, la 3D revient {s3}')
    # ---------------------------------------------------------------- espace : sans IRM du patient, rien ne bascule et c'est dit
    pg.click("#anatSwitch [data-anat=patient]"); pg.wait_for_timeout(400)
    sp = pg.evaluate("() => ({ now: SV.app.spaceNow(), on: [...document.querySelectorAll('#anatSwitch .on')].map(b => b.textContent), toast: (document.getElementById('toast').textContent || '') + ((document.querySelector('.notice') || {}).textContent || '') })")
    check(sp['now']['v3'] == 'mni' and sp['on'] == ['MNI'] and 'IRM du patient' in sp['toast'], f'« Patient » sans IRM : la vue reste sur le gabarit, un message le dit {sp["now"]}')
    # ---------------------------------------------------------------- rien d'écrit
    sig1 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length"); und = pg.evaluate('() => SV.Store.undeclaredEdits().length')
    check(sig1 == sig0 and und == 0, f'panneaux, espace, postes : le dossier n’a pas changé ({sig0} → {sig1}, {und} écriture hors portée)')
    check(not errs, f'aucune erreur de console {errs[:3]}')
    # ---------------------------------------------------------------- barre étroite
    pg2, ids2, errs2 = page(1366, 768); go(pg2, ids2, 'crise', True)
    pg2.evaluate("() => { if (document.body.classList.contains('right-collapsed')) SV.app.togglePanel('right', false); }"); pg2.wait_for_timeout(600)
    t0 = pg2.evaluate("() => ({ tight: document.querySelector('.viewbar .vrow').classList.contains('vb-tight'), shown: [...document.querySelectorAll('#viewSeg button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.textContent), h: Math.round(document.querySelector('.viewbar .vrow').getBoundingClientRect().height) })")
    check(t0['tight'] and len(t0['shown']) == 1, f'portable, panneaux ouverts : l’orientation tient en un bouton {t0}')
    pg2.click('#viewSeg button.on'); pg2.wait_for_timeout(300); it = pg2.locator('text=Supérieure'); n = it.count()
    if n: it.first.click(); pg2.wait_for_timeout(500)
    t1 = pg2.evaluate("() => document.querySelector('#viewSeg button.on').dataset.view")
    check(n == 1 and t1 == 'sup', f'ce bouton ouvre la liste des huit orientations ; « Supérieure » est prise ({t1})')
    check(not errs2, f'aucune erreur de console (portable) {errs2[:3]}')
    b.close()
print('\n' + ('OK barre de vue unique (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
