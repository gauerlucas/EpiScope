#!/usr/bin/env python3
"""Quels tests d'interface lancer pour une modification : la carte « fichier → domaine → tests ».

Un lot ne touche d'ordinaire que quelques modules : on ne relance que les tests de leurs domaines, la fumée de
l'application et, pour « regarder n'écrit rien », les seules parties du parcours (zones d'EpiTest) qu'ils concernent.
Le parcours complet et la sélection large restent pour ce qui touche tout le monde (COMMON), un fichier de src/ que la
carte ne connaît pas, la fin d'une étape de refonte et une version (run_ui.py --all).

    python3 tools/tests/test_map.py                 # ce que choisirait run_ui.py --changed, par rapport à origin/v4
    python3 tools/tests/test_map.py origin/main     # par rapport à une autre base
    python3 tools/tests/test_map.py --check         # la carte est-elle à jour (tout fichier de src/ rangé, tests existants)

Règle : un module nouveau de src/ s'ajoute à un domaine ci-dessous dans la demande de fusion qui le crée (sinon
--check échoue, et run_ui.py --changed retombe sur la sélection large)."""
import fnmatch, os, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

# fichiers dont tout dépend : sélection large (CI de run_ui.py) et parcours complet
COMMON = ['src/core.js', 'src/store.js', 'src/library.js', 'src/app.js', 'src/nav.js', 'src/history.js', 'src/layout.js',
          'src/views.js', 'src/i18n.js', 'src/work.js', 'src/csv.js', 'src/zip.js', 'src/db.js', 'src/vendor/*', 'index.html',
          'styles/base.css', 'tools/build.py', 'data/*', 'assets/*', 'tools/tests/ui_common.py',
          'tools/tests/phantom.py', 'tools/tests/synth_full.py', 'tools/tests/inpage/*', 'tools/tests/store_files.mjs']

# domaine : (fichiers, tests d'interface, zones du parcours « regarder n'écrit rien »)
DOMAINS = {
    'dossier': (['src/patient_ui.js', 'src/identity_ui.js', 'src/bids.js', 'src/bids_ui.js', 'src/safety_ui.js', 'src/layout_ui.js',
                 'src/migrate_ui.js', 'src/research.js', 'src/research_ui.js', 'src/people.js', 'src/pedigree.js', 'src/clinical_ui.js',
                 'src/fields_ui.js', 'src/growth*.js', 'src/date_field.js', 'src/legal.js', 'src/credits.js', 'src/manual.js',
                 'src/dev_ui.js', 'src/trust.js', 'styles/dossier.css', 'src/store/identity.js', 'src/store/trash.js',
                 'src/store/view.js', 'src/store/research.js', 'src/store/development.js', 'src/split_cols.js', 'src/store/dates.js'],
                ['test_dossier_ui', 'test_dialog_ui', 'test_safety_ui', 'test_identity_ui', 'test_bids_ui', 'test_research_ui',
                 'test_research_fields_ui', 'test_when_ui', 'test_delete_ui', 'test_dev_track_ui', 'test_lot1712_ui'], ['vues']),
    'crises': (['src/seizure_*.js', 'src/model.js', 'src/timeline.js', 'src/video_*.js', 'src/trace_item.js', 'src/phase_overview.js',
                'src/exploration_hub.js', 'src/lectures_ui.js', 'src/store/lectures.js', 'src/synthesis_cols.js', 'src/synth_views.js', 'src/gallery.js', 'src/eeg_cr.js',
                'src/store/trace.js', 'src/store/reading.js', 'styles/crises.css'],
               ['test_crise_panel_ui', 'test_board_ui', 'test_reported_ui', 'test_overview_ui', 'test_lectures_ui', 'test_lot1612_lectures_ui', 'test_video_sync', 'test_seizure_sync_ui', 'test_lot1612_crise_ui', 'test_trace_follow_ui', 'test_video_conv'], ['crises', 'vues']),
    'traces': (['src/ieeg*.js', 'src/rec_cards.js', 'src/inter_marks.js', 'src/inter_periods.js', 'src/quant_*.js', 'src/method_*.js',
                'src/provenance*.js', 'src/results_board.js', 'src/esi*.js', 'src/spikenet*.js', 'src/sleep*.js', 'src/scroll_keep.js',
                'src/stats.js', 'src/store/results.js', 'src/store/periods.js', 'src/store/clock.js', 'src/store/inter.js',
                'styles/traces.css'],
               ['test_provenance_ui', 'test_method_panel_ui', 'test_periods_ui', 'test_reading_ui', 'test_viewer_nav',
                'test_spikes_ui', 'test_spikenet2_ui', 'test_lot1612_inter_ui'], ['traces', 'crises']),
    'imagerie': (['src/imaging*.js', 'src/images_board.js', 'src/coreg_ui.js', 'src/finereg_ui.js', 'src/volumes_ui.js',
                  'src/layers_extra.js', 'src/slices.js', 'src/slice_space.js', 'src/nifti.js', 'src/dicom.js', 'src/mni_qc.js',
                  'src/viewer_slices3d.js', 'src/imaging/*', 'styles/imagerie.css', 'src/store/imaging.js', 'src/store/space.js'],
                 ['test_imaging_ui', 'test_imaging_panel', 'test_v36_ui', 'test_finereg_ui', 'test_ez_maps', 'test_lesion_ui', 'test_lot1512_ui', 'test_siam_ui', 'test_lot1712_ui'], ['vues', 'anatomies']),
    'anatomie': (['src/anat_ui.js', 'src/anat_library.js', 'src/seg_edit.js', 'src/atlas.js', 'src/store/anatomies.js'],
                 ['test_anat_library_ui', 'test_lesion_ui', 'test_lot1512_ui', 'test_siam_ui', 'test_lot1712_ui'], ['anatomies']),
    'seeg': (['src/seeg*.js', 'src/elec_real.js', 'src/electrodes.js', 'src/implant_ui.js', 'src/implant_view.js', 'src/implant_layers.js',
              'src/implant_projects.js', 'src/implant_schemes.js', 'src/plan_*.js', 'src/loc*.js', 'src/thermo_flow.js', 'src/stim3d.js',
              'src/view2_ui.js', 'styles/seeg.css', 'src/store/implant.js', 'src/store/dates.js', 'src/store/inter.js'],
             ['test_ct_ui', 'test_loc_import', 'test_implant_ui', 'test_implant_reprise_ui', 'test_tabs_ui', 'test_when_ui'], ['vues']),
    'staff': (['src/staff_*.js', 'src/present_seeg.js', 'src/pres3d.js', 'src/brain_glyph.js', 'src/brain_sheet.js', 'src/sheet_pro.js',
               'src/implant2d.js', 'src/implant_print.js', 'styles/staff.css', 'src/store/staff.js'],
              ['test_staff_deck', 'test_deck_bench_ui', 'test_staff_ui', 'test_concordance_ui', 'test_v34_ui'], ['staffs']),
    'chirurgie': (['src/surgery.js', 'src/resection_ui.js', 'styles/chirurgie.css'], ['test_surgery_ui', 'test_surgery_electrodes_ui', 'test_lot1512_ui'], ['vues']),
    'rapports': (['src/report*.js', 'styles/rapports.css'], ['test_staff_ui'], ['rapports']),
    'cadre': (['src/shell.js', 'src/viewbar.js', 'src/viewframe.js', 'src/display_drawer.js', 'src/viewer3d.js', 'src/scroll_keep.js',
               'src/feedback*.js', 'styles/*.css'],
              ['test_shell_ui', 'test_viewbar_ui', 'test_drawer_ui', 'test_density_ui', 'test_theme_ui', 'test_feedback_ui'], ['vues']),
}

SMOKE = 'tools/test_app.py'


def changed_files(base='origin/v4'):
    """fichiers modifiés depuis le point commun avec la base, plus ce qui n'est pas encore enregistré"""
    run = lambda *a: subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True)
    mb = run('merge-base', base, 'HEAD')
    if mb.returncode: raise SystemExit(f'base introuvable : {base} (git fetch origin, ou --changed <base>)')
    out = run('diff', '--name-only', mb.stdout.strip()).stdout.split() + run('ls-files', '--others', '--exclude-standard').stdout.split()
    return sorted(set(out))


def _hit(f, pats): return any(fnmatch.fnmatch(f, p) for p in pats)


def select(files):
    """→ { tests, zones, wide, why } ; wide = sélection large et parcours complet"""
    from run_ui import CI
    tests, zones, why, wide = [], [], [], False
    add = lambda xs, into: [into.append(x) for x in xs if x not in into]
    for f in files:
        if _hit(f, COMMON): wide = True; why.append(f'{f} : fichier commun'); continue
        doms = [k for k, (pats, _, _) in DOMAINS.items() if _hit(f, pats)]
        if doms:
            for k in doms: add(DOMAINS[k][1], tests); add(DOMAINS[k][2], zones)
            why.append(f'{f} : ' + ', '.join(doms)); continue
        b = os.path.basename(f)[:-3]
        if f.startswith('tools/tests/') and b in all_ui(): add([b], tests); why.append(f'{f} : le test lui-même'); continue
        if f.startswith('src/'): wide = True; why.append(f'{f} : absent de la carte'); continue
        why.append(f'{f} : sans test d’interface')
    if wide: add([t for t in CI if t != SMOKE], tests); zones = []
    out = [SMOKE] + [t for t in tests if t not in (SMOKE, 'test_readonly_ui')]
    if wide or zones or 'test_readonly_ui' in tests: out.append('test_readonly_ui')
    return {'tests': out, 'zones': zones, 'wide': wide, 'why': why}


def all_ui():
    from run_ui import ALL
    return {os.path.basename(t)[:-3] if t.endswith('.py') else t for t in ALL}


def check():
    """tout fichier de src/ est rangé (commun ou domaine), chaque test nommé existe et figure dans ALL de run_ui.py"""
    bad = []
    for dp, _, fs in os.walk(os.path.join(ROOT, 'src')):
        for n in fs:
            f = os.path.relpath(os.path.join(dp, n), ROOT).replace(os.sep, '/')
            if not _hit(f, COMMON) and not any(_hit(f, p) for p, _, _ in DOMAINS.values()): bad.append(f'{f} : absent de la carte')
    known = all_ui() | {'test_readonly_ui'}
    for k, (_, ts, zs) in DOMAINS.items():
        bad += [f'{k} : test inconnu {t}' for t in ts if t not in known]
        bad += [f'{k} : zone inconnue {z}' for z in zs if z not in ('vues', 'crises', 'traces', 'anatomies', 'staffs', 'rapports')]
    return bad


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(__file__))
    a = sys.argv[1:]
    if a[:1] == ['--check']:
        bad = check(); print('\n'.join(bad) if bad else 'carte des tests à jour'); sys.exit(1 if bad else 0)
    files = changed_files(a[0] if a else 'origin/v4'); s = select(files)
    print('\n'.join('  ' + w for w in s['why']) or '  aucun fichier modifié')
    print(('sélection large et parcours complet' if s['wide'] else 'tests ciblés') + ' : ' + ', '.join(s['tests']))
    if s['zones']: print('parcours « regarder n’écrit rien » : ' + ', '.join(s['zones']))
