#!/usr/bin/env python3
"""Ligne v4 — cadre des vues dans l'application (Chromium headless, Playwright ; données synthétiques) :
   disposition des panneaux gardée par poste de travail, disposition d'origine, petit écran, vue agrandie (Échap),
   pages qui remplissent la largeur, onglets sans numéro.
   python3 tools/tests/test_shell_ui.py   (après python3 tools/build.py)"""
import os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'CADRE' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
  const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id, z1: z1.id, d: d.id }; }"""
CLS = "() => ({ left: document.body.classList.contains('left-collapsed'), right: document.body.classList.contains('right-collapsed'), bottom: document.body.classList.contains('bottom-collapsed'), own: document.body.classList.contains('shell-own'), max: document.body.dataset.max || '', w3d: Math.round(document.getElementById('view3d').getBoundingClientRect().width) })"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    def page(w, h):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR'); pg = ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
        ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(1200)
        return pg, ids, errs
    go = lambda pg, ids, view, sz=False: (pg.evaluate("([ex, v, z]) => SV.app.go(Object.assign({ stage: 'ex:' + ex, view: v }, z ? { seizureId: z } : {}))", [ids['ex'], view, ids['z1'] if sz else None]), pg.wait_for_timeout(1300))
    # ---------------------------------------------------------------- grand écran
    pg, ids, errs = page(1920, 1080)
    go(pg, ids, 'crise', True); a0 = pg.evaluate(CLS)
    check(not a0['left'] and not a0['right'] and not a0['bottom'] and not a0['own'], f'grand écran : le poste d’une crise s’ouvre avec ses trois zones {a0}')
    pg.click(".panel.left [data-collapse=left]:not(.reopen)"); pg.wait_for_timeout(300); a1 = pg.evaluate(CLS)
    check(a1['left'] and a1['own'] and a1['w3d'] > a0['w3d'], f'saisie repliée : la vue gagne la place {a0["w3d"]} → {a1["w3d"]} px')
    go(pg, ids, 'stim'); a2 = pg.evaluate(CLS)
    check(not a2['right'] and not a2['own'], f'stimulations : ce poste garde sa propre disposition {a2}')
    go(pg, ids, 'crise', True); a3 = pg.evaluate(CLS)
    check(a3['left'] and a3['own'], 'retour à la crise : la saisie est restée repliée')
    st = pg.evaluate("() => JSON.parse(localStorage.getItem('sv_shell_v1'))")
    check(list(st['users'].values())[0].get('semioSeeg', {}).get('left') is True and 'stim' not in list(st['users'].values())[0], f'rangée par utilisateur et par poste {st}')
    # vue agrandie : toute la zone de travail, Échap pour revenir, la disposition gardée ne bouge pas
    pg.click('#btnShellMax'); pg.wait_for_timeout(500); m1 = pg.evaluate(CLS); pill = pg.evaluate("() => document.getElementById('shellPill').textContent")
    check(m1['max'] == 'views' and m1['w3d'] == 1920 and 'Réduire' in pill and pg.evaluate("() => getComputedStyle(document.getElementById('timelineWrap')).display") == 'none', f'« ⤢ » : la vue prend toute la largeur ({m1["w3d"]} px), frise et panneaux effacés')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400); m2 = pg.evaluate(CLS)
    check(m2['max'] == '' and m2['left'] and m2['w3d'] == a1['w3d'] and pg.evaluate("() => !document.getElementById('shellPill')"), f'Échap : la disposition du poste revient telle quelle {m2}')
    # disposition d'origine, par le menu « ⋯ »
    pg.click('#btnMore'); pg.wait_for_timeout(300); it = pg.locator("text=Disposition d’origine de ce poste de travail"); n = it.count()
    if n: it.first.click(); pg.wait_for_timeout(400)
    a4 = pg.evaluate(CLS)
    check(n == 1 and not a4['left'] and not a4['own'] and a4['w3d'] == a0['w3d'], f'« Disposition d’origine » : la saisie revient {a4}')
    # pages qui remplissent la largeur ; onglets sans numéro
    go(pg, ids, 'apercu'); wd = pg.evaluate("() => { const e = [...document.querySelectorAll('.screen:not([hidden]) .scr-inner')].pop(); return e ? Math.round(e.getBoundingClientRect().width) : 0; }")
    tabs = pg.evaluate("() => [...document.querySelectorAll('.sb-tabs button')].map(b => b.textContent)")
    check(wd >= 1800, f'page de l’exploration : {wd} px sur 1920, plus de colonne centrée')
    check(tabs[:3] == ['Vue d’ensemble', 'Implantation', 'Intercritique'] and not any(t[:1].isdigit() for t in tabs), f'onglets d’une exploration sans numéro {tabs[:4]}')
    und = pg.evaluate('() => SV.Store.undeclaredEdits().length'); check(und == 0, f'replier, agrandir, naviguer n’écrit rien au dossier ({und})')
    check(not errs, f'aucune erreur de console {errs[:3]}')
    # ---------------------------------------------------------------- petit écran
    pg2, ids2, errs2 = page(1366, 768)
    go(pg2, ids2, 'crise', True); s0 = pg2.evaluate(CLS)
    check(s0['right'] and not s0['left'] and not s0['bottom'] and not s0['own'], f'portable (1366 px) : le poste d’une crise s’ouvre avec ses panneaux d’analyse repliés {s0}')
    go(pg2, ids2, 'stim'); s1 = pg2.evaluate(CLS)
    check(not s1['right'], 'portable : le panneau des stimulations, lui, reste ouvert (c’est la tâche)')
    go(pg2, ids2, 'crise', True); pg2.click(".panel.right .reopen"); pg2.wait_for_timeout(300); s2 = pg2.evaluate(CLS)
    check(not s2['right'] and s2['own'], f'portable : panneaux rouverts, choix gardé {s2}')
    check(not errs2, f'aucune erreur de console (portable) {errs2[:3]}')
    b.close()
print('\n' + ('OK cadre des vues (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
