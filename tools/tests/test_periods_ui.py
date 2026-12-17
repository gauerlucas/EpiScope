#!/usr/bin/env python3
"""Ligne v4 — plages intercritiques, synthèse de l'intercritique, début de scalp sur le 10-20 dans l'application
   (Chromium headless, Playwright ; données synthétiques) : barre « intercritique » de la visionneuse (plage créée sur la
   page affichée, rangement propre, fenêtres des méthodes calées sur la plage, retour à la crise), carte « Périodes
   intercritiques », groupe pointé d'une période, synthèse proposée puis retenue, crise de scalp pointée sur le 10-20,
   cartes d'une période de scalp ; le calcul en service se met à la corbeille.
   python3 tools/tests/test_periods_ui.py   (après python3 tools/build.py)"""
import os, sys, json, glob, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
TMP = tempfile.mkdtemp(prefix='episcope-periodes-')
PLAN = [{'e': 'B’', 'n': 6, 'role': 'ez', 't': 30.0, 'gain': [1, 0.8, 0.4]}, {'e': 'A’', 'n': 6, 'role': 'ez', 't': 31.0, 'gain': [0.8, 0.5]}, {'e': 'TB’', 'n': 6, 'role': 'none'}]
JS = "import { synthSeizure, writeBrainVision } from '%s'; const r = synthSeizure({ plan: JSON.parse(process.argv[2]), fs: 512, dur: 70, end: 55 }); writeBrainVision(process.argv[1], 'sub-synt_task-ictal_run-01', r);" % os.path.join(ROOT, 'tools', 'tests', 'synth_seeg.mjs')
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
    ids = pg.evaluate("""async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'PERIODES' }), ex = S.addExploration(d, { kind: 'seeg', start: '2026-04-06' });
      ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
      const z = S.addSeizure(d, ex.id, { datetime: '2026-04-08T03:12' }); const p1 = S.addExploration(d, { kind: 'phase1', start: '2025-11-03' }), za = S.addSeizure(d, p1.id, { datetime: '2025-11-04T10:00' }), zb = S.addSeizure(d, p1.id, { datetime: '2025-11-05T11:00' });
      await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); S.editDev(true); return { ex: ex.id, z: z.id, p1: p1.id, za: za.id, zb: zb.id }; }""", FX['electrodes'])
    pg.wait_for_timeout(1500)
    # ---------------------------------------------------------------- visionneuse : plages d'un tracé
    pg.evaluate("id => { SV.app.go({ stage: 'ex:' + id, view: 'analyses' }); const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'perFiles'; document.body.appendChild(i); }", ids['ex']); pg.wait_for_timeout(900)
    pg.set_input_files('#perFiles', sorted(glob.glob(os.path.join(TMP, '*'))))
    pg.evaluate("async z => { const A = SV.app; await A.ieegImport([...document.getElementById('perFiles').files]); const r = A.ieegEx().recordings[0]; A.edit({ kind: 'exploration', id: A.ieegEx().id, text: 'essai : crise marquée dans le tracé' }, () => { SV.Store.recSetSeizure(r, z); r.marks.onset = 30; r.marks.end = 55; }); await A.ieegOpen(r, 'hfo'); }", ids['z']); pg.wait_for_timeout(1500)
    st = pg.evaluate("() => { const V = SV.app._iev, s = V.el.querySelector('.ie-persel'); return { bar: !!s, opts: s ? [...s.options].map(o => o.textContent) : [], val: s && s.value, sz: (V.el.querySelector('.ie-szsel') || {}).value }; }")
    check(st['bar'] and st['opts'] == ['—', 'tracé entier'] and st['val'] == '-' and st['sz'] == ids['z'], f'barre « intercritique » à côté de la crise active : {st}')
    hf0 = pg.evaluate("() => { const P = SV.app.ieegHFOParams(); return [P.start, P.end]; }")
    pg.evaluate("() => { const V = SV.app._iev; V.t = 2; V.page = 10; }"); pg.click('.ie-pernew'); pg.wait_for_timeout(300)
    dl = pg.evaluate("() => ({ a: document.getElementById('pdA').value, b: document.getElementById('pdB').value, rec: document.getElementById('pdRec').disabled, day: document.querySelector('.pd-day').hidden })")
    check(dl == {'a': '00:02', 'b': '00:12', 'rec': True, 'day': True}, f'« ＋ plage » : la page affichée est proposée, le tracé est imposé {dl}')
    pg.fill('#pdB', '0:20'); pg.select_option('#pdVig', 'S'); pg.select_option('#pdTreat', 'weaned'); pg.fill('#pdText', 'Pointes B’1-2 abondantes'); pg.click('.modal .ok'); pg.wait_for_timeout(600)
    st = pg.evaluate("z => { const A = SV.app, V = A._iev, r = V.rec, ex = A.ieegEx(), p = ex.periods[0], s = V.el.querySelector('.ie-persel'), P = A.ieegHFOParams(); return { n: ex.periods.length, t: [p.t0, p.t1, p.vig, p.treat], active: r.periodId === p.id, sz: r.seizureId, sel: s.value === p.id, opt: s.selectedOptions[0].textContent, hfo: [P.start, P.end, P.auto], h2ict: A.ieegH2Ict(), szsel: V.el.querySelector('.ie-szsel').value, kept: !!(r.sz[z] && r.sz[z].marks.onset === 30), onset: r.marks.onset, edit: !!V.el.querySelector('.ie-peredit') }; }", ids['z'])
    check(st['n'] == 1 and st['t'] == [2, 20, 'S', 'weaned'] and st['active'] and st['sz'] is None and st['sel'] and st['kept'] and st['onset'] is None and st['edit'], f'plage créée et active : son rangement, la crise garde le sien {st}')
    check(st['hfo'] == [2, 20, True] and st['h2ict'] is False and '00:02 → 00:20' in st['opt'] and 'sommeil · après sevrage' in st['opt'], f'fenêtres des méthodes intercritiques calées sur la plage (avant : {hf0}) : {st["opt"]}')
    q = pg.evaluate("() => { const A = SV.app, V = A._iev, rows = [{ name: 'B’1-B’2', elec: 'B’', k1: 1, k2: 2, v: 3 }, { name: 'A’1-A’2', elec: 'A’', k1: 1, k2: 2, v: 1 }]; const q = A.ieegSaveSet('hfo', rows, x => x.v, { name: 'Pointes · ' + V.rec.title, source: 'essai' }); return q ? { name: q.name, per: q.periodId === A.ieegEx().periods[0].id, sz: q.seizureId || null, slot: V.rec.per[q.periodId].quantIds } : null; }")
    check(q and q['per'] and q['sz'] is None and 'sommeil' in q['name'] and list(q['slot'].values()) != [], f'un jeu enregistré depuis la plage la porte et la nomme : {q}')
    bd = pg.evaluate("() => { const A = SV.app, V = A._iev; A.ieegPaintOverview(); const G = V.ovGeo, p = A.ieegEx().periods[0], dpr = window.devicePixelRatio || 1, X = t => G.GUT + (t - G.o0) / (G.o1 - G.o0) * G.pw, y = V.ov.clientHeight - 12, g = V.ov.getContext('2d'), px = x => [...g.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data]; const a = px(X((p.t0 + p.t1) / 2)), b = px(X(p.t1) + 12); return { a, b }; }")
    check(bd['a'][1] > bd['a'][0] + 40 and not (bd['b'][1] > bd['b'][0] + 40), f'la plage active est dessinée sur la frise de la visionneuse : {bd}')
    pg.select_option('.ie-szsel', ids['z']); pg.wait_for_timeout(500)
    st = pg.evaluate("() => { const V = SV.app._iev, r = V.rec; return { per: r.periodId || null, onset: r.marks.onset, val: V.el.querySelector('.ie-persel').value, q: Object.keys(r.quantIds || {}).length }; }")
    check(st == {'per': None, 'onset': 30, 'val': '-', 'q': 0}, f'retour à la crise : ses marques, ses jeux ; la plage n’est plus active {st}')
    pg.evaluate("async () => { await SV.app.ieegClose(); }"); pg.wait_for_timeout(600)
    # ---------------------------------------------------------------- onglet Intercritique : périodes, groupe pointé, synthèse
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'inter' })", ids['ex']); pg.wait_for_timeout(900)
    rows = pg.evaluate("() => [...document.querySelectorAll('#lecPer .lec-row[data-p]')].map(r => ({ t: r.querySelector('.lec-when').textContent + ' · ' + r.querySelector('.lec-meta').textContent, rec: (r.querySelector('.lec-rec') || {}).textContent || '', acts: [...r.querySelectorAll('.lec-head button[data-a]')].map(b => b.dataset.a), body: r.querySelector('.lec-body').textContent }))")
    check(len(rows) == 1 and 'sommeil' in rows[0]['t'] and 'après sevrage' in rows[0]['t'] and '00:02 → 00:20' in rows[0]['rec'] and rows[0]['acts'] == ['rep', 'open', 'cap', 'group', 'edit', 'del'] and 'Pointes' in rows[0]['body'], f'liste des périodes intercritiques : la plage, son tracé, son analyse {rows}')
    pg.click('#lecPer .lec-h [data-a=new]'); pg.wait_for_timeout(300); pg.evaluate("() => { const t = document.getElementById('pdDayTxt'); t.value = '07/04/2026'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }")
    pg.select_option('#pdVig', 'V'); pg.click('.modal .ok'); pg.wait_for_timeout(700)
    n2 = pg.evaluate("() => ({ n: SV.app.dossier.explorations[0].periods.length, rows: document.querySelectorAll('#lecPer .lec-row[data-p]').length, modal: !!document.querySelector('.modal #pdRec') })")
    check(n2['n'] == 2 and n2['rows'] == 2 and not n2['modal'], f'période sans tracé créée par son jour {n2}')
    pg.evaluate("() => { const b = [...document.querySelectorAll('#lecPer .lec-row[data-p]')].find(r => /00:02/.test(r.textContent)).querySelector('[data-a=group]'); b.click(); }"); pg.wait_for_timeout(700)
    g = pg.evaluate("() => { const ex = SV.app.dossier.explorations[0], G = ex.inter.groups; return { n: G.length, per: G[0] && G[0].periodId === ex.periods[0].id }; }")
    check(g == {'n': 1, 'per': True}, f'« ＋ groupe pointé » d’une plage : le groupe la porte {g}')
    pg.evaluate("() => { const A = SV.app, ex = A.dossier.explorations[0], S = SV.Store; A.edit({ kind: 'exploration', id: ex.id, text: 'essai : plots pointés' }, () => { ex.inter.groups[0].contacts.push('B’1', 'B’2'); S.addInterGroup(ex, { periodId: ex.periods[1].id, contacts: ['B’1-2', 'A’3'] }); S.addInterGroup(ex, { type: 'rhythm', periodId: ex.periods[1].id, course: 'permanent', contacts: ['TB’4'] }); }); A.go({ stage: 'ex:' + ex.id, view: 'synthese' }); }"); pg.wait_for_timeout(900)   # la synthèse de l'intercritique est dans l'onglet Synthèse (dessins de l'auteur, 10 décembre)
    sy = pg.evaluate("() => { const c = document.querySelector('.is-card'); return c ? { irr: [...c.querySelectorAll('.is-chip[data-z=irritative]')].map(b => b.textContent), les: [...c.querySelectorAll('.is-chip[data-z=lesional]')].map(b => b.textContent), on: c.querySelectorAll('.is-chip.on').length, hint: c.querySelector('.hint').textContent } : null; }")
    check(sy and sy['irr'] == ['A’3', 'B’1×2', 'B’2×2'] and sy['les'] == ['TB’4'] and sy['on'] == 0 and 'tous les groupes' in sy['hint'], f'synthèse proposée d’après les lectures, rien de retenu seul : {sy}')
    pg.click(".is-chip[data-z=irritative][data-k='B’1']"); pg.wait_for_timeout(300); pg.click('.is-card [data-a=take]'); pg.wait_for_timeout(200)
    pg.evaluate("() => { const it = [...document.querySelectorAll('.ctx-menu *')].find(b => !b.children.length && /au moins deux/.test(b.textContent)); if (it) it.click(); else throw new Error('menu introuvable'); }"); pg.wait_for_timeout(400)
    sy = pg.evaluate("() => { const ex = SV.app.dossier.explorations[0], S = SV.Store; return { irr: Object.keys(ex.inter.synth.irritative).sort(), les: Object.keys(ex.inter.synth.lesional), sum: S.interSummary(ex), on: document.querySelectorAll('.is-card .is-chip.on').length }; }")
    check(sy['irr'] == ['B’1', 'B’2'] and sy['les'] == [] and sy['sum']['synth'] and 'B’1-2' in sy['sum']['irritative'] and sy['on'] == 2, f'synthèse retenue : citée par le rapport à la place des groupes {sy}')
    # ---------------------------------------------------------------- scalp : début de chaque crise, cartes d'une période par foyer
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'crises' })", ids['p1']); pg.wait_for_timeout(900)
    n = pg.evaluate("() => [...document.querySelectorAll('.lec-row[data-sz]')].map(r => r.querySelectorAll('.lec-map[data-m]').length)"); check(n == [3, 3], f'onglet Crises d’une phase 1 : trois têtes 10-20 par crise (début, corps, post-critique) {n}')
    CK = "([z, m, n]) => document.querySelector(`.lec-row[data-sz='${z}'] .lec-map[data-m=${m}] .eh-el[data-el='${n}']`).dispatchEvent(new MouseEvent('click', { bubbles: true }))"
    pg.evaluate(CK, [ids['za'], 'onset', 'F7']); pg.wait_for_timeout(200); pg.evaluate(CK, [ids['za'], 'onset', 'T3']); pg.wait_for_timeout(200); pg.evaluate(CK, [ids['za'], 'onset', 'T3']); pg.wait_for_timeout(200)
    pg.evaluate(CK, [ids['za'], 'post', 'T3']); pg.wait_for_timeout(200)
    on = pg.evaluate("z => { const sz = SV.Store.byId(SV.app.dossier.seizures, z); return { on: sz.scalp.onset, post: sz.scalp.post, topo: document.querySelector(`.lec-row[data-sz='${z}'] .lec-map[data-m=onset] .lec-topo`).textContent }; }", ids['za'])
    check(on['on'] == {'F7': 'onset', 'T3': 'early'} and on['post'] == {'T3': 1} and on['topo'], f'crise de scalp pointée sur le 10-20 (début, lent post-critique) : {on}')
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'synthese' })", ids['p1']); pg.wait_for_timeout(900)
    # retours du 16 décembre : plus de carte « Début des crises » à recopier — le staff et les rapports lisent les crises pointées
    mp = pg.evaluate("id => { const ex = SV.Store.byId(SV.app.dossier.explorations, id); return { lu: SV.Store.eegMapsOf(SV.app.dossier, ex).ictal, cr: ex.eeg.map.ictal, card: document.querySelectorAll('.syn2 .eeg-mapcard, [data-a=tomap]').length }; }", ids['p1'])
    check(mp == {'lu': {'F7': 3, 'T3': 2}, 'cr': {}, 'card': 0}, f'début des crises lu sur les crises pointées, sans carte reliquat ni recopie : {mp}')
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'inter' })", ids['p1']); pg.wait_for_timeout(900)
    pg.click('#lecPer .lec-h [data-a=new]'); pg.wait_for_timeout(300); pg.evaluate("() => { const t = document.getElementById('pdDayTxt'); t.value = '04/11/2025'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }"); pg.select_option('#pdVig', 'S'); pg.click('.modal .ok'); pg.wait_for_timeout(700)
    pg.evaluate("id => { const A = SV.app, S = SV.Store, ex = S.byId(A.dossier.explorations, id); A.edit({ kind: 'exploration', id, text: 'essai : foyer' }, () => S.addFocus(ex, { label: 'Pointes temporales D', kind: 'spikes' })); A.go({ stage: 'ex:' + id, view: 'inter' }); }", ids['p1']); pg.wait_for_timeout(700)
    pg.click('#lecPer .lec-row[data-p] [data-a=addmap]'); pg.wait_for_timeout(300)
    pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => /Pointes temporales D/.test(b.textContent)).click()"); pg.wait_for_timeout(300)
    pg.evaluate("() => { const ck = () => document.querySelector(\"#lecPer .lec-row[data-p] .lec-map[data-m] .eh-el[data-el='F8']\").dispatchEvent(new MouseEvent('click', { bubbles: true })); ck(); ck(); }"); pg.wait_for_timeout(400)
    pm = pg.evaluate("id => { const ex = SV.Store.byId(SV.app.dossier.explorations, id), f = ex.foci.find(x => x.label === 'Pointes temporales D'); return { map: ex.periods[0].foci[f.id], maps: document.querySelectorAll('#lecPer .lec-row[data-p] .lec-map').length, btn: !!document.querySelector('.eeg-mapcard [data-a=fromper]'), synth: ex.eeg.map.spikesS || {} }; }", ids['p1'])
    check(pm['map'] == {'F8': 2} and pm['maps'] == 1 and not pm['btn'] and pm['synth'] == {}, f'carte 10-20 d’un foyer dans une période de scalp ; la synthèse n’est pas écrite seule, ni dans l’onglet Intercritique {pm}')
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'synthese' })", ids['p1']); pg.wait_for_timeout(900)   # cartes de synthèse : onglet Synthèse
    fc = pg.evaluate("() => [...document.querySelectorAll('.syn2-col[data-c=inter] .syn2-type')].map(f => f.textContent)")
    check(any('Pointes temporales D' in x and 'sommeil' in x for x in fc), f'Synthèse : une carte par foyer {fc}')
    sm = pg.evaluate("id => { const ex = SV.Store.byId(SV.app.dossier.explorations, id), M = SV.Store.eegMapsOf(SV.app.dossier, ex); return [M.spikesS, M.spikesW, ex.eeg.map.spikesS, document.querySelectorAll('.syn2 .eeg-mapcard').length]; }", ids['p1']); check(sm == [{'F8': 2}, {}, {}, 0], f'cartes lues d’après les foyers (sommeil seulement), rien d’écrit, plus de carte reliquat : {sm}')
    mr = pg.evaluate("async () => { const A = SV.app, L = SV.Library; await A.flushSave(); const raw = await L.loadRaw(A.dossier.id); return { min: raw.minReader, ro: !!A.dossier._readonly, cmp: SV.Store.cmpVersion('4.0.0', '3.6.0') > 0 }; }")
    check(mr == {'min': '4.0.0', 'ro': False, 'cmp': True}, f'un sujet écrit par la 4.0 demande la 4.0 pour être modifié (une 3.6 l’ouvre en lecture seule) {mr}')
    und = pg.evaluate("() => SV.Store.undeclaredEdits().map(u => u.where + ' : ' + (u.paths || []).slice(0, 3).join(', '))")
    check(not [u for u in und if 'période' in u or 'synthèse' in u or '10-20' in u], f'modifications déclarées (S.edit) : {und[:4]}')
    bad = [e for e in errs if 'favicon' not in e and 'ERR_FILE_NOT_FOUND' not in e]; check(not bad, f'aucune erreur de console {bad[:3]}')
    b.close()
print('\n%d échec(s)' % len(fails)); sys.exit(1 if fails else 0)
