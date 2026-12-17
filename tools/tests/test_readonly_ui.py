#!/usr/bin/env python3
"""Ligne v4 — « regarder n'écrit rien » (Chromium headless, Playwright ; sujet synthétique complet).

   Le sujet est construit, enregistré, puis rouvert depuis la bibliothèque. On ouvre alors, sans rien saisir, chaque vue
   de chaque étape du parcours, chaque crise et ses onglets, chaque tracé dans chaque onglet de méthode, les diapositives
   des staffs et les rapports. Après chaque pas, le dossier tel qu'il s'enregistre est comparé à ce qu'il était au pas
   précédent et les appels d'écriture sont relevés ; à la fin, le dossier rangé et ses fichiers sont comparés à leur état
   de départ. Le parcours et son constat sont dans tools/tests/inpage/epitest.js (EpiTest.walk, EpiTest.verdict), qui
   sert aussi dans le vrai navigateur d'un poste (EpiTest.run) ; ce fichier n'est que le lanceur Playwright.

       python3 tools/tests/test_readonly_ui.py            (après python3 tools/build.py ; ~15 min)
       READONLY_PROFILE=/tmp/ro python3 tools/tests/…     (mise au point : garde le sujet construit d'un lancement à l'autre)
       READONLY_REPORT=fichier.json                       (constat complet, pas par pas)
       READONLY_SIZE=1024x768                             (taille de la fenêtre, 1700x1000 par défaut ; sous 1280 x 900, le parcours échoue)"""
import os, sys, json, shutil, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import synth_full as SF

ROOT = SF.ROOT
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg, flush=True)
    if not c: fails.append(msg)


def main():
    prof = os.environ.get('READONLY_PROFILE'); tmp = tempfile.mkdtemp(prefix='episcope-ro-')
    base = os.path.join(prof, 'base') if prof else None; work = os.path.join(prof, 'work') if prof else os.path.join(tmp, 'profile')
    log = lambda s: print('      ' + s, flush=True)
    with sync_playwright() as p:
        def open_ctx(path):
            ctx = p.chromium.launch_persistent_context(path, headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], viewport=dict(zip(('width', 'height'), map(int, os.environ.get('READONLY_SIZE', '1700x1000').split('x')))), locale='fr-FR', accept_downloads=True)
            pg = ctx.pages[0] if ctx.pages else ctx.new_page(); errs = []
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e))); pg.on('dialog', lambda d: d.dismiss())
            pg.add_init_script("localStorage.setItem('sv_manual_hint','1')")
            pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
            return ctx, pg, errs
        # ---- 1. sujet synthétique (construit une fois par profil)
        if not (base and os.path.isdir(base)):
            ctx, pg, errs = open_ctx(base or work)
            ids, man, miss = SF.build(pg, SF.make_inputs(os.path.join(tmp, 'essais')), log)
            check(not miss, 'sujet synthétique complet : un objet de chaque sorte, un calcul rangé par méthode' + ('' if not miss else ' — manque : ' + ' ; '.join(miss)))
            e0 = [e for e in errs if 'favicon' not in e]; check(not e0, 'construction sans erreur de console' + ('' if not e0 else ' : ' + ' | '.join(e0[:4])))
            log(json.dumps(man['entities'], ensure_ascii=False)); ctx.close()
        if base: shutil.rmtree(work, ignore_errors=True); shutil.copytree(base, work)
        # ---- 2. dossier rouvert depuis la bibliothèque, parcouru sans rien saisir
        ctx, pg, errs = open_ctx(work); SF.inject(pg, log)
        # READONLY_ZONES=crises,traces : seulement ces parties (EpiTest.ZONES) ; READONLY_USER : nom d'utilisateur de la
        # bibliothèque pendant le parcours (état d'affichage dans .episcope/users/<u>/, comme sur un poste où il est renseigné ;
        # « - » pour aucun)
        zones = [z for z in os.environ.get('READONLY_ZONES', '').split(',') if z.strip()]; user = os.environ.get('READONLY_USER', 'essai')
        out = pg.evaluate("async ([zones, user]) => { if (user !== '-') SV.Library.user = user; const R = await EpiTest.walk({ zones }); return { R, V: EpiTest.verdict(R) }; }", [zones, user]); ctx.close()
    # ---- 3. constat
    R, V = out['R'], out['V']
    print(f"\n{V['steps']} pas parcourus en {V['seconds']} s ({', '.join(V['zones'])}) ; {V['downloads']} rapport(s) généré(s)")
    print('  pas les plus longs : ' + ' | '.join(V['slow']))
    for ok, msg in V['checks']: check(ok, msg)
    for title, key in [('Chemins du dossier modifiés en regardant (premier pas qui les touche)', 'hard'), ('Dette — champs vides créés à la première consultation', 'lazy'),
                       ('Enregistrements programmés en regardant (pile d’appel, premier pas)', 'scheduled'), ('Fichiers écrits en regardant (hors état d’affichage)', 'written')]:
        if V[key]: print(f'\n  {title} :'); [print(f'    {k}    ← {v}') for k, v in sorted(V[key].items())]
    print(f"\n  État d'affichage : {V['viewWrites']} écriture(s) de l'état d'affichage ; {V['saves']} appel(s) d'enregistrement, dossier réécrit : {'non' if R['disk0']['raw'].get('revision') == R['disk1']['raw'].get('revision') else 'OUI'}")
    rp = os.environ.get('READONLY_REPORT')
    if rp: json.dump({'verdict': V, 'steps': R['steps'], 'shown': R['shown']}, open(rp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f"\n{'ÉCHECS : ' + str(len(fails)) if fails else 'tout est ok'}")
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
