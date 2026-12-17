#!/usr/bin/env python3
"""Ligne v4 — la Vue d'ensemble d'une exploration montre, l'onglet Crises gère (retours de l'auteur du 15 décembre ;
   Chromium headless, Playwright ; données synthétiques) : Vue d'ensemble en lecture seule (une ligne par sorte, l'onglet qui
   la gère) ; dans l'onglet Crises, les crises, les tracés importés et les vidéos avec leurs liens — tracé rattaché à une crise,
   heure de début d'un tracé corrigée puis rendue à l'en-tête, vidéo rattachée à une crise, date d'une crise modifiée, saisie
   rapide (heure, vigilance, type) ; la page « Tracés et résultats » n'est plus proposée ; regarder n'écrit rien.
   python3 tools/tests/test_overview_ui.py   (après python3 tools/build.py)"""
import os, sys, json, glob, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
TMP = tempfile.mkdtemp(prefix='episcope-ensemble-')
PLAN = [{'e': 'B’', 'n': 6, 'role': 'ez', 't': 30.0, 'gain': [1, 0.8, 0.4]}, {'e': 'A’', 'n': 6, 'role': 'ez', 't': 31.0, 'gain': [0.8, 0.5]}, {'e': 'TB’', 'n': 6, 'role': 'none'}]
JS = "import { synthSeizure, writeBrainVision } from '%s'; const r = synthSeizure({ plan: JSON.parse(process.argv[2]), fs: 512, dur: 70, end: 55 }); writeBrainVision(process.argv[1], 'sub-synt_task-ictal_run-01', r);" % os.path.join(ROOT, 'tools/tests/synth_seeg.mjs')
subprocess.run(['node', '--input-type=module', '-e', JS, TMP, json.dumps(PLAN)], check=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'ENSEMBLE' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
  const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' }), z2 = S.addSeizure(d, ex.id, { datetime: '2021-06-04T10:20' });
  d.gallery.push({ id: S.uid('G'), title: 'vidéo de la nuit', mime: 'video/mp4', explorationId: ex.id, seizureId: null, date: '2021-06-03', duration: 600 });
  S.addPeriod(d, ex, { day: '2021-06-02', vig: 'wake', text: 'lecture sur l’écran de l’unité' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id, z1: z1.id, z2: z2.id, g: d.gallery[0].id }; }"""
OVS = """() => { const q = s => [...document.querySelectorAll(s)]; return { rows: q('.ovs .ovs-row > b').map(e => e.textContent), go: q('.ovs [data-go]').map(b => b.dataset.go),
  edit: q('.ovs input, .ovs select, .ovs textarea').length + q('.ovh-sec').length, tools: q('.view-head > button.mini-btn').map(b => b.textContent), tabs: q('.sb-tabs button').map(b => b.textContent) }; }"""
SEC = """() => { const q = s => [...document.querySelectorAll(s)]; return { heads: q('#lecMat .ovh-sec .sec-head > span:first-child').map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
  rows: { sz: q('.lec-row[data-sz]').length, rec: q('.ovh-sec[data-s=rec] tbody tr').length, vid: q('.ovh-sec[data-s=vid] tbody tr').length } }; }"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1700, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept(d.default_value if d.type != 'prompt' else (PROMPT[0] if PROMPT else '')))
    PROMPT = []
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(1200)
    go = lambda v='crises': (pg.evaluate("a => SV.app.go({ stage: 'ex:' + a[0], view: a[1] })", [ids['ex'], v]), pg.wait_for_timeout(900))
    go('apercu'); sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => (k === '_base' ? undefined : v))")
    o = pg.evaluate(OVS)
    check(o['rows'] == ['Crises', 'Intercritique', 'Tracés et vidéos', 'Dérivés'], f'Vue d’ensemble : une ligne par sorte {o["rows"]}')
    check(o['go'] == ['crises', 'inter', 'synthese'] and o['edit'] == 0 and not any('Ajouter' in t for t in o['tools']), f'Vue d’ensemble en lecture seule : l’onglet qui gère, rien à modifier ni à ajouter {o}')
    check(o['tabs'] == ['Vue d’ensemble', 'Implantation', 'Intercritique', 'Crises', 'Stimulations', 'Thermocoagulations', 'Synthèse'], 'onglets inchangés')
    go(); s = pg.evaluate(SEC)
    check([h.split(' ')[0] for h in s['heads']] == ['Tracés', 'Vidéos', 'Dérivés'], f'onglet Crises : crises, puis tracés, vidéos, dérivés {s["heads"]}')
    check(s['rows'] == {'sz': 2, 'rec': 0, 'vid': 1}, f'une ligne par objet {s["rows"]}')
    check(pg.evaluate("() => SV.app.loc.view") == 'crises', 'l’onglet Crises reste sur la liste (il n’ouvre plus la dernière crise)')
    check(pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => (k === '_base' ? undefined : v))") == sig0, 'regarder la Vue d’ensemble et l’onglet Crises n’écrit rien')
    # ---------------------------------------------------------------- import d'un tracé depuis la page, rattaché à une crise
    pg.evaluate("() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'mFiles'; document.body.appendChild(i); }")
    pg.set_input_files('#mFiles', sorted(glob.glob(os.path.join(TMP, '*'))))
    pg.evaluate("async (id) => { const A = SV.app, ex = SV.Store.byId(A.dossier.explorations, id); A.hubCtx(ex); await A.ieegImport([...document.getElementById('mFiles').files]); A.go({ stage: 'ex:' + id, view: 'crises' }); }", ids['ex']); pg.wait_for_timeout(1200)
    r1 = pg.evaluate("() => ({ n: document.querySelectorAll('.ovh-sec[data-s=rec] tbody tr').length, nat: (document.querySelector('.ovh-sec[data-s=rec] [data-a=nat]') || {}).textContent })")
    check(r1['n'] == 1 and (r1['nat'] or '').startswith('SEEG'), f'tracé importé : une ligne, nature {r1["nat"]}')
    pg.evaluate("(a) => { const A = SV.app, d = A.dossier, ex = SV.Store.byId(d.explorations, a[0]), z = SV.Store.byId(d.seizures, a[1]); A.hubLink(ex, z, ex.recordings[0]); A.go({ stage: 'ex:' + a[0], view: 'crises' }); }", [ids['ex'], ids['z1']]); pg.wait_for_timeout(900)
    lk = pg.evaluate("""(z) => { const tr = document.querySelector(`.lec-row[data-sz="${z}"]`), rr = document.querySelector('.ovh-sec[data-s=rec] tbody tr');
      return { szRec: [...tr.querySelectorAll('.lec-rec[data-a=trace]')].length, recSz: [...rr.querySelectorAll('.ovh-chip.k-sz')].map(b => b.textContent) }; }""", ids['z1'])
    check(lk['szRec'] == 1 and lk['recSz'] == ['Crise 1'], f'tracé rattaché à Crise 1 : le lien se voit des deux côtés {lk}')
    # ---------------------------------------------------------------- heure de début d'un tracé corrigée, puis rendue à l'en-tête
    PROMPT[:] = ['2021-06-03 03:10:00']
    pg.evaluate("(id) => { const A = SV.app, ex = SV.Store.byId(A.dossier.explorations, id); A.hubRecStart(ex, ex.recordings[0], () => A.go({ stage: 'ex:' + id, view: 'crises' })); }", ids['ex']); pg.wait_for_timeout(700)
    c1 = pg.evaluate("(id) => { const r = SV.Store.byId(SV.app.dossier.explorations, id).recordings[0]; return { start: r.clock.start, fix: r.clockFix, cell: document.querySelector('.ovh-sec[data-s=rec] tbody tr td:nth-child(2)').textContent }; }", ids['ex'])
    check(c1['start'] == '2021-06-03T03:10:00.000' and c1['fix'] and 'corrigée' in c1['cell'] and '03:10' in c1['cell'], f'heure de début corrigée : {c1["cell"]}')
    PROMPT[:] = ['']
    pg.evaluate("(id) => { const A = SV.app, ex = SV.Store.byId(A.dossier.explorations, id); A.hubRecStart(ex, ex.recordings[0], () => A.go({ stage: 'ex:' + id, view: 'crises' })); }", ids['ex']); pg.wait_for_timeout(700)
    c2 = pg.evaluate("(id) => { const r = SV.Store.byId(SV.app.dossier.explorations, id).recordings[0]; return { fix: r.clockFix === undefined, start: r.clock.start }; }", ids['ex'])
    check(c2['fix'], f'rendue à l’en-tête du fichier ({c2["start"]})')
    # ---------------------------------------------------------------- vidéo : rattachée à une crise, renommée
    pg.evaluate("(a) => { const A = SV.app, d = A.dossier, g = SV.Store.byId(d.gallery, a[2]); A.edit({ kind: 'gallery', id: g.id, text: 'vidéo rattachée' }, () => { g.seizureId = a[1]; }); A.go({ stage: 'ex:' + a[0], view: 'crises' }); }", [ids['ex'], ids['z2'], ids['g']]); pg.wait_for_timeout(700)
    v = pg.evaluate("(z) => ({ vid: [...document.querySelectorAll('.ovh-sec[data-s=vid] .ovh-chip.k-sz')].map(b => b.textContent), sz: document.querySelectorAll(`.lec-row[data-sz=\"${z}\"] .ovh-chip.k-vid`).length, warn: !!document.querySelector('.ovh-sec[data-s=vid] .warn') })", ids['z2'])
    check(v['vid'] == ['Crise 2'] and v['sz'] == 1, f'vidéo rattachée à Crise 2, vue des deux côtés {v}')
    check(v['warn'], 'une vidéo non calée dit « heure à régler »')
    # ---------------------------------------------------------------- crise : date modifiée en ligne
    pg.evaluate("(z) => { const i = document.querySelector(`.lec-row[data-sz=\"${z}\"] .dtf-t`); i.value = '04/06/2021 11:00'; i.dispatchEvent(new Event('change')); }", ids['z2']); pg.wait_for_timeout(600)
    check(pg.evaluate("(z) => SV.Store.byId(SV.app.dossier.seizures, z).datetime", ids['z2']) == '2021-06-04T11:00', 'date et heure d’une crise modifiées dans l’onglet Crises')
    # ---------------------------------------------------------------- saisie rapide (audit P34) : heure seule, « comme » une crise
    n0 = pg.evaluate("() => SV.app.dossier.seizures.length")
    pg.fill('.sz-quick .szq-t', '25:99'); pg.press('.sz-quick .szq-t', 'Enter'); pg.wait_for_timeout(300)
    bad_t = pg.evaluate("() => document.querySelector('.sz-quick .szq-t').classList.contains('bad') && SV.app.dossier.seizures.length")
    check(bad_t == n0, 'saisie rapide : heure incomprise refusée, rien ajouté')
    pg.select_option('.sz-quick .szq-cl', 'subclinical'); pg.select_option('.sz-quick .szq-vig', 'sleep:N2')
    pg.fill('.sz-quick .szq-t', '23:50'); pg.press('.sz-quick .szq-t', 'Enter'); pg.wait_for_timeout(700)
    pg.keyboard.type('00:10'); pg.keyboard.press('Enter'); pg.wait_for_timeout(700)
    q = pg.evaluate("() => { const Z = SV.Store.seizuresOfExploration(SV.app.dossier, SV.app.dossier.explorations[0].id); return { n: SV.app.dossier.seizures.length, last: Z.slice(-2).map(z => [z.datetime, z.clinical || '', SV.Store.seizureVigText(z)]), focus: document.activeElement && document.activeElement.classList.contains('szq-t'), msg: (document.querySelector('.sz-quick .szq-msg') || {}).textContent || '' }; }")
    check(q['n'] == n0 + 2 and q['last'][1][0][11:16] == '00:10' and q['last'][1][0][:10] > q['last'][0][0][:10] and q['last'][1][1] == 'subclinical' and q['last'][1][2] == 'sommeil N2' and q['focus'] and 'ajoutée' in q['msg'], f'saisie rapide : deux décharges infracliniques au sommeil N2 à la suite, la seconde le lendemain, la main reste dans le champ {q}')
    # ---------------------------------------------------------------- plus de page « Tracés et résultats »
    t2 = pg.evaluate("(id) => { const out = []; for (const v of ['crises', 'inter', 'synthese']) { SV.app.go({ stage: 'ex:' + id, view: v }); out.push(...[...document.querySelectorAll('.screen:not([hidden]) button, .screen:not([hidden]) a')].map(b => b.textContent).filter(t => /Tracés et résultats|Tracés des crises|Tracés intercritiques et analyses/.test(t))); } return out; }", ids['ex']); pg.wait_for_timeout(500)
    check(not t2, f'aucun bouton ne propose plus la page « Tracés et résultats » {t2}')
    und = pg.evaluate("() => SV.Store.undeclaredEdits ? SV.Store.undeclaredEdits() : []")
    check(not und, f'aucune modification non déclarée {json.dumps(und)[:300]}')
    bad = [e for e in errs if 'favicon' not in e]
    check(not bad, 'aucune erreur de console' + (f' : {bad[:3]}' if bad else ''))
    pg.evaluate("(id) => SV.app.go({ stage: 'ex:' + id, view: 'crises' })", ids['ex']); pg.wait_for_timeout(800); pg.screenshot(path=os.environ.get('SHOT', '/tmp/ov.png'), full_page=True) if os.environ.get('SHOT') else None
    b.close()
print(f'\n{len(fails)} échec(s)'); sys.exit(1 if fails else 0)
