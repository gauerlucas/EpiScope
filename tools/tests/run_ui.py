#!/usr/bin/env python3
"""Tests d'interface (Playwright) les uns après les autres, une ligne de résumé par test — jamais plusieurs navigateurs à la
fois (certains tests deviennent instables sous charge). Aucune donnée de patient : chaque test fabrique ses données.

    python3 tools/tests/run_ui.py                 # sélection courte, celle de l'intégration continue (~10 min)
    python3 tools/tests/run_ui.py --all           # tous les tests d'interface de la liste de CLAUDE.md (~1 h 30)
    python3 tools/tests/run_ui.py test_tabs_ui test_v36_ui     # ceux-là seulement
    python3 tools/tests/run_ui.py --changed       # ceux des domaines touchés depuis origin/v4 (carte : test_map.py), la
                                                  # fumée, et « regarder n'écrit rien » sur les seules zones concernées
    --base origin/main   : base de --changed (par défaut origin/v4)
    --ci                 : avec --changed, une sélection large (fichier commun touché) se réduit à la sélection courte : le
                           délai de GitHub (40 min) ne tient pas tous les domaines ; le reste se lance hors de GitHub (--all)
    --no-walk            : sans « regarder n'écrit rien » (CI : quota ; ce parcours est lancé hors de GitHub avant la fusion)
    --summary fichier    : écrit aussi les lignes de résumé dans ce fichier (suivi d'un lancement en arrière-plan)
    --logs répertoire    : sortie complète de chaque test (par défaut : un répertoire temporaire, gardé en cas d'échec)

Après python3 tools/build.py. Code de sortie : nombre de tests en échec (0 = tout vert)."""
import os, sys, time, subprocess, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

# sélection courte de l'intégration continue : la fumée de l'application, puis un parcours par grand domaine de la ligne v4
# (dossier et enregistrement, corbeille et suppression, onglets d'une exploration, provenance des calculs, imagerie,
# scanner → électrodes, staff et chirurgie)
CI = ['tools/test_app.py', 'test_dialog_ui', 'test_dossier_ui', 'test_safety_ui', 'test_delete_ui', 'test_tabs_ui', 'test_provenance_ui',
      'test_imaging_ui', 'test_ct_ui', 'test_surgery_ui', 'test_lectures_ui']

# tous les tests d'interface de CLAUDE.md (les plus longs à la fin)
ALL = ['tools/test_app.py', 'test_dialog_ui', 'test_safety_ui', 'test_viewer_nav', 'test_provenance_ui', 'test_staff_deck', 'test_identity_ui',
       'test_bids_ui', 'test_video_sync', 'test_seizure_sync_ui', 'test_lot1612_crise_ui', 'test_trace_follow_ui', 'test_reported_ui', 'test_board_ui', 'test_research_ui', 'test_staff_ui',
       'test_implant_ui', 'test_spikes_ui', 'test_spikenet2_ui', 'test_research_fields_ui', 'test_concordance_ui', 'test_dev_track_ui', 'test_feedback_ui',
       'test_implant_reprise_ui', 'test_surgery_electrodes_ui', 'test_v32_ui', 'test_v34_ui', 'test_finereg_ui',
       'test_delete_ui', 'test_when_ui', 'test_reading_ui', 'test_shell_ui', 'test_viewbar_ui', 'test_drawer_ui',
       'test_deck_bench_ui', 'test_tabs_ui', 'test_method_panel_ui', 'test_periods_ui', 'test_crise_panel_ui',
       'test_overview_ui', 'test_lectures_ui', 'test_lot1612_lectures_ui', 'test_density_ui', 'test_lesion_ui', 'test_anat_library_ui', 'test_lot1512_ui', 'test_lot1612_dev_ui', 'test_lot1612_inter_ui', 'test_lot1712_ui', 'test_siam_ui', 'test_dossier_ui',
       'test_imaging_ui', 'test_ct_ui', 'test_loc_import', 'test_imaging_panel', 'test_video_conv', 'test_surgery_ui', 'test_ez_maps', 'test_v36_ui', 'synth_full', 'test_theme_ui',
       'test_readonly_ui']


def path_of(name):
    if name.endswith('.py') and os.path.exists(os.path.join(ROOT, name)): return os.path.join(ROOT, name)
    base = name[:-3] if name.endswith('.py') else name
    for p in (os.path.join(ROOT, 'tools', 'tests', base + '.py'), os.path.join(ROOT, 'tools', base + '.py')):
        if os.path.exists(p): return p
    raise SystemExit('test introuvable : ' + name)


def main(argv):
    summary = logs = None; names = []; i = 0; changed = nowalk = ci = False; base = 'origin/v4'; env = dict(os.environ)
    while i < len(argv):
        a = argv[i]
        if a == '--summary': summary = argv[i + 1]; i += 2; continue
        if a == '--logs': logs = argv[i + 1]; i += 2; continue
        if a == '--base': base = argv[i + 1]; i += 2; continue
        if a == '--changed': changed = True; i += 1; continue
        if a == '--no-walk': nowalk = True; i += 1; continue
        if a == '--ci': ci = True; i += 1; continue
        if a == '--all': names = list(ALL)
        else: names.append(a)
        i += 1
    if changed:
        import test_map
        sel = test_map.select(test_map.changed_files(base)); names = sel['tests']
        if ci and sel['wide']: names = list(CI) + (['test_readonly_ui'] if 'test_readonly_ui' in names else []); sel['why'].append('intégration continue : sélection large réduite à la sélection courte (le reste : run_ui.py --all hors de GitHub)')
        print('\n'.join('  ' + w for w in sel['why']), flush=True)
        if sel['zones']: env['READONLY_ZONES'] = ','.join(sel['zones'])
        print(('sélection large, parcours complet' if sel['wide'] else 'tests ciblés' + (' ; parcours : ' + ', '.join(sel['zones']) if sel['zones'] else '')), flush=True)
    names = names or list(CI)
    if nowalk: names = [n for n in names if n != 'test_readonly_ui']
    if not os.path.exists(os.path.join(ROOT, 'dist', 'EpiScope.html')): raise SystemExit('dist/EpiScope.html absent : python3 tools/build.py d’abord')
    logs = logs or tempfile.mkdtemp(prefix='episcope-ui-'); os.makedirs(logs, exist_ok=True)
    out = open(summary, 'a', encoding='utf-8') if summary else None
    def say(s):
        print(s, flush=True)
        if out: out.write(s + '\n'); out.flush()
    failed, t00 = [], time.time()
    say(f'{len(names)} test(s) d’interface, journaux dans {logs}')
    for n in names:
        p = path_of(n); log = os.path.join(logs, os.path.basename(p)[:-3] + '.log'); t0 = time.time()
        with open(log, 'w', encoding='utf-8') as f:
            rc = subprocess.run([sys.executable, '-u', p], cwd=ROOT, stdout=f, stderr=subprocess.STDOUT, env=env).returncode
        tail = ''
        try:
            lines = [l.strip() for l in open(log, encoding='utf-8', errors='replace') if l.strip()]
            tail = next((l for l in reversed(lines) if 'échec' in l.lower() or 'erreur' in l.lower() or 'Error' in l), lines[-1] if lines else '')
        except OSError: pass
        say(f"{'ok   ' if rc == 0 else 'ÉCHEC'} {os.path.basename(p):32s} {time.time() - t0:6.0f} s" + ('' if rc == 0 else f'  — {tail[:160]}'))
        if rc:
            failed.append(os.path.basename(p))
            # sur GitHub : une annotation par test en échec, lisible par l'API (les journaux ne sont pas toujours téléchargeables)
            if os.environ.get('GITHUB_ACTIONS'):
                try:
                    bad = [l.strip() for l in open(log, encoding='utf-8', errors='replace') if 'ÉCHEC' in l or 'Error' in l or 'Traceback' in l][:3] or [tail]
                    print(f"::error title={os.path.basename(p)}::" + ' | '.join(bad)[:900].replace('%', '%25').replace('\r', '').replace('\n', ' '), flush=True)
                except OSError: pass
            try:
                lines = [l.rstrip() for l in open(log, encoding='utf-8', errors='replace') if l.strip() and not set(l.strip()) <= set('^~ ')]
                print('      ' + '\n      '.join(lines[-25:]), flush=True)
            except OSError: pass
    say(f'{len(names) - len(failed)}/{len(names)} vert(s) en {time.time() - t00:.0f} s' + (' — en échec : ' + ', '.join(failed) if failed else ''))
    return len(failed)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
