#!/usr/bin/env python3
"""Ligne v4 — tiroir « Affichage » (Chromium headless, Playwright ; données synthétiques) :
   un seul bouton dans tous les postes, une ligne par chose affichée avec ses interrupteurs « 3D » et « Coupes » et son
   opacité, préréglage du poste, tiroir épinglé, fenêtres détaillées ; rien n'est écrit au dossier.
   python3 tools/tests/test_drawer_ui.py   (après python3 tools/build.py)"""
import os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'TIROIR' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
  const b = ex.electrodes.find(e => e.name === 'B’'); ex.stims = [{ id: S.uid('s'), eid: b.id, elec: 'B’', c1: 1, c2: 2, mode: 'train', freq: 50, pulse: 1, dur: 5, mA: 1, clin: true, clinType: 'func', ad: false, sz: false, eeg: '', ccep: [], note: '', t: '2021-06-04T09:00:00' }];
  const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id, z1: z1.id, d: d.id }; }"""
BAR = "() => [...document.querySelectorAll('.viewbar .vrow:not(.sub) > *')].filter(e => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0).map(e => e.id || e.className)"
SW = "([k, v]) => { const b = document.querySelector(`#dispDrawer .dd-sw[data-k=\"${k}\"][data-v=\"${v}\"]`); return b ? (b.classList.contains('on') ? 'oui' : 'non') : null; }"
CFG = "() => { const c = SV.app.viewer.cells.map(x => x.cfg); return { n: c.length, labels: c.map(x => !!x.labels), elec: c.map(x => !!x.electrodes), op: c.map(x => x.opacity), fibers: c.map(x => !!x.fibers), stims: c.map(x => !!x.stims) }; }"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1920, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(1200)
    go = lambda view, sz=False: (pg.evaluate("([ex, v, z]) => SV.app.go(Object.assign({ stage: 'ex:' + ex, view: v }, z ? { seizureId: z } : {}))", [ids['ex'], view, ids['z1'] if sz else None]), pg.wait_for_timeout(1400))
    sw = lambda k, v: pg.evaluate(SW, [k, v])
    tap = lambda k, v: (pg.click(f'#dispDrawer .dd-sw[data-k="{k}"][data-v="{v}"]'), pg.wait_for_timeout(250))
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length")
    # ---------------------------------------------------------------- un seul bouton « Affichage »
    bars = {}
    for v, z in [('crise', True), ('stim', False), ('planif', False), ('analyses', False), ('thermo', False)]:
        go(v, z); bars[v] = pg.evaluate(BAR)
    check(all(B.count('btnDisp') == 1 and not {'btnV2Opts', 'btnPlanOpts', 'seegChip'} & set(B) for B in bars.values()), f'cinq postes : un seul bouton « Affichage », plus de « SEEG ▾ » ni de second bouton {bars["stim"]}')
    # ---------------------------------------------------------------- poste d'une crise
    go('crise', True); pg.click('#btnDisp'); pg.wait_for_timeout(400)
    rows = pg.evaluate("() => ({ h: [...document.querySelectorAll('#dispDrawer .dd-h')].map(e => e.textContent), l: [...document.querySelectorAll('#dispDrawer .dd-row:not(.dd-cols) .dd-l')].map(e => e.firstChild.textContent.trim()), na: document.querySelectorAll('#dispDrawer .dd-sw.na').length })")
    check(rows['h'][:6] == ['Images', 'Anatomie', 'Électrodes', 'Réseau', 'Données SEEG', 'Volumes et ROI'] and {'Cortex', 'Électrodes', 'Début de crise', 'Stimulations', 'ROI et volumes'} <= set(rows['l']), f'tiroir : six sections, une ligne par chose affichée ({len(rows["l"])} lignes)')
    c0 = pg.evaluate(CFG); s_el = sw('elec', 's')
    check(s_el is None and rows['na'] > 5, 'coupes fermées : leurs interrupteurs sont en pointillé')
    tap('names', '3'); c1 = pg.evaluate(CFG)
    check(c1['labels'][0] != c0['labels'][0] and sw('names', '3') == ('oui' if c1['labels'][0] else 'non'), f'« Noms » en 3D : {c0["labels"][0]} → {c1["labels"][0]}')
    pg.evaluate("() => { const i = document.querySelector('#dispDrawer .dd-op[data-k=cortex]'); i.value = 40; i.dispatchEvent(new Event('input', { bubbles: true })); }"); pg.wait_for_timeout(200)
    check(pg.evaluate(CFG)['op'][0] == 0.4, 'opacité du cortex réglée depuis sa ligne (40 %)')
    tap('stims', '3'); mk = pg.evaluate("() => ({ on: !!SV.app.viewer.activeCfg.stims, n: (SV.app.viewer.markers || []).filter(m => m.kind === 'stim').length })")
    check(mk['on'] and mk['n'] >= 1, f'« Stimulations » en 3D : la paire stimulée est marquée ({mk["n"]})')
    pg.click('#paneSeg [data-pane=both]'); pg.wait_for_timeout(2500)
    e0 = sw('elec', 's'); tap('elec', 's'); e1 = pg.evaluate("() => SV.app.slvState().showElec")
    check(e0 == 'oui' and e1 is False and sw('elec', 's') == 'non' and sw('elec', '3') == 'oui', 'coupes ouvertes : « Électrodes » se coupe dans les coupes sans toucher à la 3D')
    pg.click('#dispDrawer [data-a=reset]'); pg.wait_for_timeout(400); c2 = pg.evaluate(CFG); e2 = pg.evaluate("() => SV.app.slvState().showElec")
    check(c2['op'][0] == 1 and c2['elec'][0] and c2['fibers'][0] and e2 is True, f'« Revenir au préréglage » : opacité {c2["op"][0]}, électrodes et réseau affichés, coupes comprises')
    # « Enregistrer ma variante » puis « Ma variante » : réglages gardés pour l'utilisateur et le poste, hors dossier
    pg.evaluate("() => { const A = SV.app; A.viewer.setCellConfig(A.viewer.active, { opacity: 0.4, labels: false }, true); A.slvState().showElec = false; A.displayRender(); }"); pg.wait_for_timeout(300)
    pg.click('#dispDrawer [data-a=savevar]'); pg.wait_for_timeout(300); pg.click('#dispDrawer [data-a=reset]'); pg.wait_for_timeout(400)
    mid = pg.evaluate("() => ({ op: SV.app.viewer.activeCfg.opacity, btn: !!document.querySelector('#dispDrawer [data-a=myvar]') })")
    pg.click('#dispDrawer [data-a=myvar]'); pg.wait_for_timeout(400)
    var = pg.evaluate("() => ({ op: SV.app.viewer.activeCfg.opacity, lab: SV.app.viewer.activeCfg.labels, el: SV.app.slvState().showElec, rec: JSON.stringify(SV.Store.recordOf(SV.app.dossier)).includes('variants') })")
    check(mid['btn'] and mid['op'] == 1 and var['op'] == 0.4 and var['lab'] is False and var['el'] is False and not var['rec'], f'« Enregistrer ma variante » puis « Ma variante » : opacité {var["op"]}, noms et électrodes des coupes masqués, rien au dossier')
    pg.click('#dispDrawer [data-a=reset]'); pg.wait_for_timeout(400)
    # fenêtres détaillées
    pg.click('#dispDrawer [data-f=seeg]'); pg.wait_for_timeout(300); m1 = pg.evaluate("() => !!document.querySelector('.seeg-menu')"); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.click('#dispDrawer [data-f=v3]'); pg.wait_for_timeout(300); m2 = pg.evaluate("() => !!document.querySelector('.plan-menu')"); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check(m1 and m2 and pg.evaluate("() => !!document.getElementById('dispDrawer')"), 'pied du tiroir : « SEEG… » et « Vue 3D… » ouvrent les réglages détaillés ; Échap ferme la fenêtre, pas le tiroir')
    # épinglé : les vues laissent la place ; le tiroir suit d'un poste à l'autre
    w0 = pg.evaluate("() => document.getElementById('sliceDock').getBoundingClientRect().right")
    pg.click('#dispDrawer [data-a=pin]'); pg.wait_for_timeout(500)
    w1 = pg.evaluate("() => ({ r: document.getElementById('sliceDock').getBoundingClientRect().right, pin: document.body.classList.contains('dd-pinned'), dl: document.getElementById('dispDrawer').getBoundingClientRect().left })")
    check(w1['pin'] and w1['r'] <= w1['dl'] + 2 and w1['r'] < w0, f'« Épingler » : les vues s’arrêtent au bord du tiroir ({round(w0)} → {round(w1["r"])} px)')
    go('stim'); st = pg.evaluate("() => ({ open: !!document.getElementById('dispDrawer'), h: [...document.querySelectorAll('#dispDrawer .dd-h')].map(e => e.textContent), ws: document.querySelector('#dispDrawer .dd-head .muted').textContent, cv2: document.body.classList.contains('cv2') })")
    check(st['open'] and 'Réseau' not in st['h'] and 'Stimulations' in st['ws'], f'épinglé : le tiroir reste ouvert dans les stimulations, sans la section Réseau {st}')
    n0 = pg.evaluate(CFG); tap('names', '3'); n1 = pg.evaluate(CFG)
    act = pg.evaluate('() => SV.app.viewer.active || 0')
    check(n1['n'] >= 2 and n1['labels'][act] != n0['labels'][act] and n1['labels'][1 - act] == n0['labels'][1 - act] and 'vue ' + str(act + 1) in pg.evaluate("() => document.querySelector('#dispDrawer .dd-head .muted').textContent"), f'poste à deux vues : le tiroir règle la vue active et la nomme {n0["labels"]} → {n1["labels"]}')
    tap('names', '3'); pg.click('#dispDrawer [data-a=pin]'); pg.wait_for_timeout(300); go('thermo')
    check(pg.evaluate("() => !document.getElementById('dispDrawer') && !document.body.classList.contains('dd-open')"), 'non épinglé : le tiroir se ferme en changeant de poste')
    pg.click('#btnDisp'); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check(pg.evaluate("() => !document.getElementById('dispDrawer')"), 'Échap ferme le tiroir')
    sig1 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length"); und = pg.evaluate('() => SV.Store.undeclaredEdits().length')
    check(sig1 == sig0 and und == 0, f'régler l’affichage n’écrit rien au dossier ({sig0} → {sig1}, {und} écriture hors portée)')
    check(not errs, f'aucune erreur de console {errs[:3]}')
    b.close()
print('\n' + ('OK tiroir Affichage (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
