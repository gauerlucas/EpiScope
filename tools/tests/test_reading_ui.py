#!/usr/bin/env python3
"""Ligne v4 — lecture en paires ou en plots dans l'application (Chromium headless, Playwright ; données synthétiques) :
   onglet de la crise SEEG en lecture bipolaire (paires) et référentielle (plots), marques reportées d'une lecture à
   l'autre, marqueurs 3D par plot ; tracé SEEG enregistré en bipolaire : montages indisponibles, EI calculé sur les
   paires enregistrées, source SEEG refusée avec son motif.
   python3 tools/tests/test_reading_ui.py   (après python3 tools/build.py)"""
import os, sys, json, glob, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
TMP = tempfile.mkdtemp(prefix='episcope-lecture-')
# crise synthétique dont les voies sont nommées comme un enregistrement bipolaire (« B’1-B’2 »)
PLAN = [{'e': 'B’', 'n': 6, 'role': 'ez', 't': 30.0, 'gain': [1, 0.8, 0.4]}, {'e': 'A’', 'n': 6, 'role': 'ez', 't': 31.0, 'gain': [0.8, 0.5]}, {'e': 'TB’', 'n': 6, 'role': 'none'}, {'e': 'TP’', 'n': 6, 'role': 'none'}]
JS = "import { synthSeizure, writeBrainVision } from '%s'; const r = synthSeizure({ plan: JSON.parse(process.argv[2]), fs: 512, dur: 70, end: 55 }); r.names = r.names.map(n => { const m = n.match(/^(.*?)(\\d+)$/); return m[1] + m[2] + '-' + m[1] + (+m[2] + 1); }); writeBrainVision(process.argv[1], 'sub-synt_task-ictal_run-01', r);" % os.path.join(ROOT, 'tools', 'tests', 'synth_seeg.mjs')
subprocess.run(['node', '--input-type=module', '-e', JS, TMP, json.dumps(PLAN)], check=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate("""async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'LECTURE' }), ex = S.addExploration(d, { kind: 'seeg', start: '2026-04-06' });
      ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
      const z = S.addSeizure(d, ex.id, { datetime: '2026-04-08T03:12' }); await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); SV.app.go({ seizureId: z.id }); return { ex: ex.id, z: z.id }; }""", FX['electrodes'])
    pg.wait_for_timeout(2500); pg.evaluate("() => SV.app.setTab('seegsz')"); pg.wait_for_timeout(600)
    # ---------------------------------------------------------------- onglet de la crise : bipolaire puis référentiel
    nC = pg.evaluate("() => SV.app.elecs.reduce((s, e) => s + e.contacts.length, 0)"); nE = pg.evaluate("() => SV.app.elecs.length")
    st = pg.evaluate("() => ({ mode: (document.querySelector('.sz-read button.on') || {}).dataset && document.querySelector('.sz-read button.on').dataset.r, pairs: document.querySelectorAll('.sz-el .pchip.pair').length, first: [...document.querySelectorAll('.sz-el .pchip')].slice(0, 2).map(b => b.dataset.k) })")
    check(st['mode'] == 'bipolar' and st['pairs'] == nC - nE and nE == 9 and st['first'] == ['A’1-2', 'A’2-3'], f'lecture bipolaire par défaut : une pastille par paire de plots voisins {st}')
    lg = pg.evaluate("""() => { const A = SV.app, l = document.querySelector('.sz-roles .sz-leg'), t0 = A.ui.t || 0; A.chronoReset(); A.setTime(t0 + 7.5); const c1 = A.chronoNow(), shown = document.getElementById('chronoTime').textContent; A.chronoNudge(2); const c2 = A.chronoNow(); A.setTime(t0 + 7.5); const c3 = A.chronoNow(); A.setTime(t0); A.chronoReset();
      return { leg: !!l, tip: l ? l.title : '', dots: l ? l.querySelectorAll('.role-leg i').length : 0, badges: document.querySelectorAll('.sz-roles .badge').length, hint: !!document.querySelector('#tab-seegsz > .hint, .sz-roles').previousElementSibling, c1: c1 - t0, shown, c2: c2 - t0, c3: c3 - t0 }; }""")
    check(lg['leg'] and lg['dots'] == 3 and lg['badges'] == 0 and 'Analyse visuelle' in lg['tip'] and 'zone d’initiation' in lg['tip'], f'onglet Électrique : légende de trois pastilles, explication en infobulle, plus de badges {lg["tip"][:60]}')
    check(abs(lg['c1'] - 7.5) < 1e-6 and abs(lg['c2'] - 9.5) < 1e-6 and abs(lg['c3'] - 9.5) < 1e-6, f'le chrono suit le curseur de la frise quand on le déplace ; un redessin au même instant ne le remet pas {lg["c1"]} {lg["c2"]} {lg["c3"]}')
    pg.click(".sz-el .pchip[data-k='B’1-2']"); pg.wait_for_timeout(400)
    on = pg.evaluate("z => SV.Store.byId(SV.app.dossier.seizures, z).seeg.onset", ids['z'])
    check(on == {'B’1-2': 'onset'}, f'paire marquée début : rangée sur la paire {on}')
    pg.click(".sz-read button[data-r=ref]"); pg.wait_for_timeout(400)
    st = pg.evaluate("() => ({ chips: document.querySelectorAll('.sz-el .pchip').length, b: ['B’1', 'B’2', 'B’3'].map(k => document.querySelector(`.sz-el .pchip[data-k='${k}']`).className) })")
    check(st['chips'] == nC and all('onset' in c and 'via' in c for c in st['b'][:2]) and 'onset' not in st['b'][2], f'lecture référentielle : les deux plots de la paire sont marqués, en report {st}')
    pg.click(".sz-el .pchip[data-k='B’3']"); pg.wait_for_timeout(300); pg.click(".sz-el .pchip[data-k='B’3']"); pg.wait_for_timeout(300)
    on = pg.evaluate("z => SV.Store.byId(SV.app.dossier.seizures, z).seeg.onset", ids['z'])
    check(on == {'B’1-2': 'onset', 'B’3': 'early'}, f'plot marqué en référentiel (deux clics : propagation précoce) : rangé sur le plot {on}')
    pg.click(".sz-read button[data-r=bipolar]"); pg.wait_for_timeout(400)
    cl = pg.evaluate("() => Object.fromEntries(['B’1-2', 'B’2-3', 'B’3-4', 'B’4-5'].map(k => [k, document.querySelector(`.sz-el .pchip[data-k='${k}']`).className.replace('pchip sm role', '').trim()]))")
    check(cl['B’1-2'] == 'onset pair' and cl['B’2-3'] == 'early via pair' and cl['B’3-4'] == 'early via pair' and cl['B’4-5'] == 'pair', f'retour en bipolaire : le plot B’3 marque les paires qui le contiennent, en report {cl}')
    mk = pg.evaluate("() => { const A = SV.app; return { byC: SV.Store.onsetByContact(A.currentSeizure(), A.elecs), n: A.onsetMarkers().length, roles: A.szRoles() }; }")
    check(mk['byC'] == {'B’1': 'onset', 'B’2': 'onset', 'B’3': 'early'} and mk['n'] == 3 and mk['roles'] == mk['byC'], f'marqueurs 3D et coupes : par plot, la paire marque ses deux plots {mk["byC"]}, {mk["n"]} marqueurs')
    pg.screenshot(path=os.path.join(ROOT, 'tools', 'tests', 'out', 'lecture_crise.png')) if os.path.isdir(os.path.join(ROOT, 'tools', 'tests', 'out')) else None
    # ---------------------------------------------------------------- tracé enregistré en bipolaire
    pg.evaluate("id => { SV.app.go({ stage: 'ex:' + id, view: 'analyses' }); const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'lecFiles'; document.body.appendChild(i); }", ids['ex']); pg.wait_for_timeout(900)
    pg.set_input_files('#lecFiles', sorted(glob.glob(os.path.join(TMP, '*'))))
    pg.evaluate("async () => { const A = SV.app; await A.ieegImport([...document.getElementById('lecFiles').files]); await A.ieegOpen(A.ieegEx().recordings[0], 'ei'); }"); pg.wait_for_timeout(1500)
    st = pg.evaluate("() => { const V = SV.app._iev; return { bip: V.recBip, montage: V.montage, off: [...V.el.querySelectorAll('.ie-mont button')].filter(b => b.disabled).map(b => b.dataset.m), n: V.D.filter(d => d.seeg).length, first: V.D[0].name, k: [V.D[0].elec, V.D[0].k1, V.D[0].k2] }; }")
    check(st['bip'] and st['montage'] == 'bipolar' and st['off'] == ['mono', 'car', 'ref'] and st['n'] == 24 and st['k'] == ['B’', 1, 2], f'tracé enregistré en bipolaire : voies telles qu’enregistrées, Référence / Moyenne / Plot indisponibles {st}')
    pg.evaluate("async () => { await SV.app.ieegComputeER(true); }"); pg.wait_for_function("() => SV.app._iev.res", timeout=180_000); pg.wait_for_timeout(400)
    ei = pg.evaluate("() => { const V = SV.app._iev, top = V.res.rows.slice().sort((a, b) => b.ei - a.ei)[0]; return [top.der.elec, top.der.k1, top.der.k2, V.res.rows.length]; }")
    check(ei[0] == 'B’' and ei[3] == 24, f'EI calculé sur les paires enregistrées (maximum sur l’électrode de début) {ei}')
    pg.evaluate("() => { document.querySelector(\".ie-side .ie-mt button[data-m='src']\").click(); }"); pg.wait_for_timeout(700)
    pg.evaluate("() => { window.__toasts = []; const t = SV.app.toast; SV.app.toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); }; document.querySelector('.ie-mb .e-go').click(); }"); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => ({ toasts: window.__toasts, src: !!(SV.app._iev.rec.src && SV.app._iev.rec.src.last), busy: !!SV.app._iev.mbusy })")
    check(len(r['toasts']) == 1 and 'enregistré en bipolaire' in r['toasts'][0] and 'référence commune' in r['toasts'][0] and not r['src'] and not r['busy'], f'source SEEG refusée sur ce tracé, avec son motif {r}')
    # nature du signal : dite par l'utilisateur quand la reconnaissance se trompe (SEEG lue comme un scalp, ou l'inverse)
    nt = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, sleep = ms => new Promise(r => setTimeout(r, ms)), chip = () => document.querySelector('.ie-top .ie-nat'), rec = A._iev.rec, ex = A.ieegEx();
      const c0 = chip().textContent, auto0 = S.recNature(rec, ex); chip().click(); await sleep(200); const items = [...document.querySelectorAll('.ctx-menu > :not(.ctx-head)')].map(x => x.textContent.trim());
      [...document.querySelectorAll('.ctx-menu > :not(.ctx-head)')].find(x => /EEG de scalp/.test(x.textContent)).click(); await sleep(2500);
      const c1 = chip().textContent, user = chip().classList.contains('user'), m1 = [A._iev.rec.modality, A._iev.rec.modalityBy, A._iev.rec.datatype], mont1 = [...document.querySelectorAll('.ie-mont button')].map(b => b.textContent);
      A.recInfoDialog(A._iev.rec, ex); await sleep(200); const sel = document.querySelector('#recInfoDlg .ri-nat'), v0 = sel.value, opts = [...sel.options].map(o => o.textContent); sel.value = ''; document.querySelector('#recInfoDlg .ri-ok').click(); await sleep(2500);
      const c2 = chip().textContent, m2 = [A._iev.rec.modality, A._iev.rec.modalityBy || null, A._iev.rec.datatype || null], mont2 = [...document.querySelectorAll('.ie-mont button')].map(b => b.textContent);
      return { c0, auto0, items, c1, user, m1, mont1, v0, opts, c2, m2, mont2, und: S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length }; }""")
    check(nt['c0'].startswith('SEEG') and nt['auto0']['nature'] == 'ieeg' and len(nt['items']) == 3 and nt['items'][2].startswith('● Automatique : SEEG'), f'tracé SEEG : nature reconnue, affichée en haut du tracé, trois choix {nt["items"]}')
    check(nt['c1'].startswith('Scalp') and nt['user'] and nt['m1'] == ['scalp', 'user', 'eeg'] and 'Double banane' in nt['mont1'], f'« EEG de scalp » indiqué à la main : tracé rouvert en lecture de scalp {nt["m1"]} {nt["mont1"]}')
    check(nt['v0'] == 'scalp' and nt['opts'][0].startswith('automatique : SEEG') and nt['c2'].startswith('SEEG') and nt['m2'] == ['ieeg', None, None] and 'Double banane' not in nt['mont2'] and nt['und'] == 0, f'« Informations du tracé » › Signal › automatique : retour à la SEEG, aucune écriture hors portée {nt["m2"]} {nt["mont2"]} {nt["und"]}')
    errs = [e for e in errs if 'favicon' not in e]; check(not errs, 'aucune erreur dans la console' + ('' if not errs else ' : ' + ' | '.join(errs[:4])))
    b.close()
print(f"\n{'ÉCHECS : ' + str(len(fails)) if fails else 'tout est ok'}")
sys.exit(1 if fails else 0)
