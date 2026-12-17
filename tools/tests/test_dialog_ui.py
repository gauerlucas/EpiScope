#!/usr/bin/env python3
"""Refonte, étape 6 — fenêtres de l'application à la place de confirm() / prompt() (SV.Dialog, core.js ; Chromium headless,
   Playwright ; données synthétiques) : Entrée, Échap, Annuler, clic à côté, champ de texte, questions en file, raccourcis de
   la page muets pendant la question, création d'un patient de bout en bout par ces fenêtres, lisibilité clair / sombre.
   Sous automate, SV.Dialog passe d'ordinaire par confirm / prompt du navigateur : ce test force la fenêtre de l'app.
   python3 tools/tests/test_dialog_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
ASK = "([fn, a, b]) => { window.__r = 'attente'; SV.Dialog[fn](a, b).then(v => (window.__r = v)); }"
R = "() => window.__r"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 900}, locale='fr-FR'); pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    natives = []
    pg.on('dialog', lambda d: (natives.append(d.type), d.dismiss()))
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    check(pg.evaluate('() => SV.Dialog.useNative()'), 'sous automate : confirm / prompt du navigateur par défaut (les tests existants y répondent)')
    pg.evaluate('() => { SV.Dialog.native = false; window.__keys = 0; document.addEventListener("keydown", () => window.__keys++, true); }')
    # confirmer : Entrée
    pg.evaluate(ASK, ['ask', 'Retirer cet élément ?\nIl reste dans la corbeille.', None]); pg.wait_for_selector('.svdlg')
    txt = pg.inner_text('.svdlg-text')
    check('Retirer cet élément ?' in txt and 'corbeille' in txt and pg.evaluate("() => document.activeElement.classList.contains('svdlg-ok')"), 'la question s’affiche, sur deux lignes, le bouton OK a le focus')
    pg.keyboard.press('a'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    check(pg.evaluate(R) is True and not pg.query_selector('.svdlg'), 'Entrée : oui, la fenêtre se ferme')
    check(pg.evaluate('() => window.__keys') == 0, 'les raccourcis de la page ne voient aucune touche pendant la question')
    # Échap, Annuler, clic à côté
    pg.evaluate(ASK, ['ask', 'Encore ?', None]); pg.wait_for_selector('.svdlg'); pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    check(pg.evaluate(R) is False, 'Échap : non')
    pg.evaluate(ASK, ['ask', 'Encore ?', None]); pg.wait_for_selector('.svdlg'); pg.click('.svdlg-no'); pg.wait_for_timeout(100)
    check(pg.evaluate(R) is False, 'Annuler : non')
    pg.evaluate(ASK, ['ask', 'Encore ?', None]); pg.wait_for_selector('.svdlg'); pg.mouse.click(5, 5); pg.wait_for_timeout(100)
    check(pg.evaluate(R) is False and not pg.query_selector('.svdlg'), 'clic à côté de la fenêtre : non')
    # texte
    pg.evaluate(ASK, ['askText', 'Nom du calque', 'Calque 1']); pg.wait_for_selector('.svdlg-input')
    check(pg.input_value('.svdlg-input') == 'Calque 1', 'champ prérempli avec la valeur proposée')
    pg.fill('.svdlg-input', 'Calque des lésions'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    check(pg.evaluate(R) == 'Calque des lésions', 'Entrée dans le champ : le texte saisi')
    pg.evaluate(ASK, ['askText', 'Nom', 'x']); pg.wait_for_selector('.svdlg-input'); pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    check(pg.evaluate(R) is None, 'Échap dans le champ : rien (null)')
    # file d'attente
    pg.evaluate("() => { window.__q = []; SV.Dialog.ask('Première ?').then(v => __q.push(['1', v])); SV.Dialog.ask('Seconde ?').then(v => __q.push(['2', v])); }")
    pg.wait_for_selector('.svdlg')
    check(len(pg.query_selector_all('.svdlg')) == 1 and 'Première' in pg.inner_text('.svdlg-text'), 'deux questions : une seule fenêtre à la fois')
    pg.click('.svdlg-ok'); pg.wait_for_timeout(150)
    check('Seconde' in pg.inner_text('.svdlg-text'), 'la seconde question vient après la réponse à la première')
    pg.click('.svdlg-no'); pg.wait_for_timeout(150)
    check(pg.evaluate('() => window.__q') == [['1', True], ['2', False]], 'réponses dans l’ordre')
    # lisibilité, thème clair puis sombre
    for th in ['light', 'dark']:
        pg.evaluate(f"() => {{ document.documentElement.style.colorScheme = '{th}'; }}")
        pg.evaluate(ASK, ['ask', 'Lisible ?', None]); pg.wait_for_selector('.svdlg')
        c = pg.evaluate("() => { const s = getComputedStyle(document.querySelector('.svdlg')); return [s.color, s.backgroundColor]; }")
        check(c[0] != c[1], f'thème {th} : texte et fond distincts {c}')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.evaluate("() => { document.documentElement.style.colorScheme = ''; }")
    # de bout en bout : « + Nouveau patient » en mode navigateur, avertissement puis nom, par les fenêtres de l'app
    pg.click('#pNew')
    pg.wait_for_selector('.svdlg', timeout=5000)
    check('navigateur' in pg.inner_text('.svdlg-text'), 'nouveau patient en mode navigateur : avertissement dans une fenêtre de l’app')
    pg.click('.svdlg-ok')
    try:
        pg.wait_for_selector('.ls-site', timeout=3000)
        if not pg.evaluate("document.querySelector('.ls-site').disabled"): pg.fill('.ls-site', 'DLG')
        pg.click('.ls-ok')
    except Exception:
        pass
    try:
        pg.wait_for_selector('.svdlg-input', timeout=3000); pg.fill('.svdlg-input', 'Essai fenêtre'); pg.click('.svdlg-ok')
    except Exception:
        pass
    pg.wait_for_function('() => !!(SV.app.dossier && SV.app.dossier.patient)', timeout=15000)
    check(True, 'le dossier s’ouvre après les réponses données dans les fenêtres')
    check(not natives, f'aucune boîte native du navigateur pendant tout le test {natives}')
    check(not errs, 'aucune erreur de console ' + ' | '.join(errs[:3]))
    b.close()
print('\n' + ('TOUT VERT' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
