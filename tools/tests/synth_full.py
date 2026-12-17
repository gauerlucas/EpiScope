#!/usr/bin/env python3
"""Ligne v4 — sujet synthétique complet (aucune donnée de patient) : base des tests d'interface de la refonte.

   Un dossier qui porte au moins un objet de chaque sorte (trois explorations, deux temps d'imagerie, deux staffs, une
   intervention, un suivi) et un résultat enregistré par méthode de quantification. Il est fabriqué DANS la page, par
   les fonctions de l'application : tools/tests/inpage/epitest.js (EpiTest.build), qui sert aussi dans le vrai
   navigateur d'un poste. Ce module n'est que le lanceur Playwright.

       from synth_full import make_inputs, build
       inp = make_inputs(tmp)                 # tracés synthétiques et index (node tools/tests/inpage/prepare.mjs)
       ids, man, miss = build(pg, inp)        # page ouverte sur dist/EpiScope.html → identifiants, manifeste, manques

   En ligne de commande : python3 tools/tests/synth_full.py   (construit le sujet, imprime son manifeste)."""
import os, sys, json, subprocess, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
EPITEST = os.path.join(ROOT, 'tools', 'tests', 'inpage', 'epitest.js')


def make_inputs(tmp):
    """tracés synthétiques (trois crises SEEG, un intercritique SEEG, un EEG de scalp) et schéma d'électrodes"""
    subprocess.run(['node', 'tools/tests/inpage/prepare.mjs', tmp], check=True, cwd=ROOT, stdout=subprocess.DEVNULL)
    ix = json.load(open(os.path.join(tmp, 'index.json'), encoding='utf-8'))
    return {'dir': tmp, 'fx': ix['fx'], 'files': {k: [os.path.join(tmp, p) for p in v] for k, v in ix['files'].items()}}


def inject(pg, log=None):
    """charge EpiTest dans la page ; log : reçoit ses messages de progression"""
    if log: pg.on('console', lambda m: log(m.text[10:]) if m.text.startswith('[EpiTest] ') else None)
    pg.add_script_tag(path=EPITEST)


def build(pg, inp, log=print):
    """construit le sujet dans la page (bibliothèque du navigateur) → (identifiants, manifeste, manques)"""
    inject(pg, log)
    pg.evaluate("ks => { for (const k of ks) { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.className = 'syn'; i.dataset.k = k; i.style.display = 'none'; document.body.appendChild(i); } }", list(inp['files']))
    for k, files in inp['files'].items(): pg.set_input_files(f"input.syn[data-k='{k}']", files)
    r = pg.evaluate("async fx => { const files = {}; for (const i of document.querySelectorAll('input.syn')) files[i.dataset.k] = [...i.files]; return EpiTest.build({ fx, files }); }", inp['fx'])
    return r['ids'], r['manifest'], r['missing']


def launch(p, w=1700, h=1000):
    """Chromium headless sur dist/EpiScope.html → (navigateur, page, liste des erreurs de console)"""
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': w, 'height': h}, locale='fr-FR', accept_downloads=True); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e))); pg.on('dialog', lambda d: d.accept())
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1')")
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    return b, pg, errs


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    inp = make_inputs(tempfile.mkdtemp(prefix='episcope-synth-'))
    with sync_playwright() as p:
        b, pg, errs = launch(p)
        ids, man, miss = build(pg, inp)
        print(json.dumps(man, ensure_ascii=False, indent=1))
        print('manque :', miss or 'rien'); print('erreurs de console :', [e for e in errs if 'favicon' not in e][:8] or 'aucune')
        b.close()
    sys.exit(1 if miss else 0)
