#!/usr/bin/env python3
"""Ligne v4 — écran d'une crise d'après les dessins de l'auteur (10 décembre) (Chromium headless, Playwright ; données
   synthétiques) :
   - panneau de gauche : le chrono seul (plus de modes « Séquence » ni « Manuel »), plus de liste « Séquence » (la frise
     la montre) ; « ⋯ » décale ou efface toute la séquence ; un signe cliqué prend l'heure du chrono ;
   - « Modèle » n'est plus un onglet du panneau : ses réglages s'ouvrent du menu « ⋯ » (paramétrage) ;
   - Analyse visuelle d'une crise de scalp : début sur le 10-20 (clic : début → précoce → tardive → rien), EEG critique ;
   - Quantifications : le tracé de la crise (rattaché, à rattacher, à choisir), les méthodes utiles en période critique ;
     « Ouvrir à côté » pose la visionneuse dans le cadre des vues, son panneau de méthode dans l'onglet ; « ⤢ » / « ⇲ » ;
     elle suit le curseur de la frise ; changer de crise la referme ;
   - onglet Crises : une crise à la fois, la liste courte des crises sur sa ligne sous les onglets ;
   - rien n'est écrit au dossier en regardant.
   python3 tools/tests/test_crise_panel_ui.py   (après python3 tools/build.py)"""
import os, sys, json, glob, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
TMP = tempfile.mkdtemp(prefix='episcope-crise-')
PLAN = [{'e': 'B’', 'n': 6, 'role': 'ez', 't': 30.0, 'gain': [1, 0.8, 0.4]}, {'e': 'A’', 'n': 6, 'role': 'ez', 't': 31.0, 'gain': [0.8, 0.5]}, {'e': 'TB’', 'n': 6, 'role': 'none'}]
JS = "import { synthSeizure, writeBrainVision } from '%s'; const r = synthSeizure({ plan: JSON.parse(process.argv[2]), fs: 512, dur: 70, end: 55 }); writeBrainVision(process.argv[1], 'sub-synt_task-ictal_run-01', r);" % os.path.join(ROOT, 'tools/tests/synth_seeg.mjs')
subprocess.run(['node', '--input-type=module', '-e', JS, TMP, json.dumps(PLAN)], check=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'CRISE' }), p1 = S.addExploration(d, { kind: 'phase1', start: '2020-03-01', end: '2020-03-05' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' });
  ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
  const z1 = S.addSeizure(d, p1.id, { datetime: '2020-03-02T03:12' }), z2 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { p1: p1.id, ex: ex.id, z1: z1.id, z2: z2.id }; }"""
TABS = "() => [...document.querySelectorAll('#tabs [data-tab]')].filter(b => !b.hidden).map(b => b.dataset.tab)"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept('3') if d.type == 'prompt' else d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(1200)
    pg.evaluate("id => SV.app.openSeizure(id)", ids['z1']); pg.wait_for_timeout(1800)
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier))")
    # ---------------------------------------------------------------- panneau de gauche
    L = pg.evaluate("""() => { const q = s => document.querySelector(s), pal = q('.panel.left .palette'), aside = q('.panel.left');
      return { modes: document.querySelectorAll('#modeSwitch, [data-mode=sequence], [data-mode=manual], #seqBody, #manBody').length, seq: document.querySelectorAll('#seqList, .panel.left .sequence').length,
        title: (q('.chrono-title') || {}).textContent || '', more: !!q('#btnSeqMore'), palH: pal.getBoundingClientRect().height, asideH: aside.getBoundingClientRect().height }; }""")
    check(L['modes'] == 0 and L['title'] == 'Chrono', f'le chrono seul : plus de modes « Séquence » ni « Manuel » ({L["modes"]})')
    check(L['seq'] == 0, 'plus de liste « Séquence » dans le panneau de gauche')
    check(L['palH'] > L['asideH'] * 0.4, f'la bibliothèque des signes prend la place libérée ({round(L["palH"])} px sur {round(L["asideH"])} px)')
    # ---------------------------------------------------------------- un signe prend l'heure du chrono ; la frise le montre
    s = pg.evaluate("""async () => { const A = SV.app, sid = [...A.db.signById.keys()][0]; A.chrono.base = 7.2; A.chrono.running = false; A.addEvent(sid); await new Promise(r => setTimeout(r, 300));
      const ev = A.state.events[A.state.events.length - 1]; return { n: A.state.events.length, t: ev.t, bars: document.querySelectorAll('#timeline .sv-ev').length }; }""")
    check(s['n'] == 1 and s['t'] == 7 and s['bars'] == 1, f'un signe cliqué prend l’heure du chrono, arrondie à la demi-seconde ({s["t"]} s), et paraît sur la frise')
    m = pg.evaluate("""async () => { document.getElementById('btnSeqMore').click(); await new Promise(r => setTimeout(r, 200)); const it = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent);
      [...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => /Décaler/.test(b.textContent)).click(); await new Promise(r => setTimeout(r, 200)); return { it, t: SV.app.state.events[0].t }; }""")
    check(any('Décaler' in x for x in m['it']) and any('Effacer' in x for x in m['it']) and m['t'] == 10, f'« ⋯ » décale ou efface toute la séquence ({m["it"]}, t = {m["t"]} s après un décalage de 3 s)')
    pg.evaluate("() => { SV.app.state.events = []; SV.app.changed(); }"); pg.wait_for_timeout(300)
    # ---------------------------------------------------------------- « Modèle » : menu « ⋯ », plus un onglet
    t1 = pg.evaluate(TABS)
    check(t1 == ['szvis', 'szquant', 'network', 'onset', 'targets'], f'phase 1 : Analyse visuelle · Quantifications · Réseau à t · Origine · Cibles, sans « Modèle » {t1}')
    lab = pg.evaluate("() => [...document.querySelectorAll('#tabs [data-tab]')].filter(b => !b.hidden).map(b => b.textContent)")
    check(lab[:2] == ['Analyse visuelle', 'Quantifications'], f'libellés des deux premiers onglets {lab[:2]}')
    md = pg.evaluate("""async () => { const sleep = ms => new Promise(r => setTimeout(r, ms)); document.getElementById('btnMore').click(); await sleep(200);
      const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find(x => /Modèle sémiologique/.test(x.textContent)), head = [...document.querySelectorAll('.ctx-menu .ctx-head')].map(x => x.textContent); if (!b) return { head };
      b.click(); await sleep(400); const card = document.querySelector('.mdl-card'), r = { head, open: !!card, params: card ? card.querySelectorAll('#tab-params .param').length : 0, conn: card ? !!card.querySelector('#tab-connectome #scLoad') : false };
      card.querySelector('.ok').click(); await sleep(200); const tm = document.getElementById('tab-model'); r.back = !!tm && tm.hidden && !!tm.closest('.panel.right') && !document.querySelector('.mdl-card'); return r; }""")
    check('Paramétrage' in md.get('head', []) and md.get('open') and md.get('params', 0) >= 5 and md.get('conn'), f'« ⋯ » › Paramétrage › Modèle sémiologique : réglages ({md.get("params")}) et connectome dans une fenêtre')
    check(md.get('back'), 'la fenêtre fermée, ses réglages retournent au panneau, cachés')
    pg.evaluate("() => SV.app.setTab('model')"); pg.wait_for_timeout(300)
    check(pg.evaluate("() => !!document.querySelector('.mdl-card')"), 'l’ancien nom d’onglet « model » ouvre la fenêtre')
    pg.evaluate("() => document.querySelector('.mdl-card .ok').click()"); pg.wait_for_timeout(200)
    # ---------------------------------------------------------------- SEEG
    pg.evaluate("id => SV.app.openSeizure(id)", ids['z2']); pg.wait_for_timeout(1800)
    t2 = pg.evaluate(TABS)
    check('model' not in t2 and t2[-3:] == ['network', 'onset', 'targets'], f'SEEG : onglets de la crise sans « Modèle » {t2}')
    # ---------------------------------------------------------------- onglet Crises : la liste des crises lues ; une crise ouverte garde la liste courte en tête
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'apercu' })", ids['p1']); pg.wait_for_timeout(600)
    pg.evaluate("() => [...document.querySelectorAll('.sb-tabs button')].find(b => b.textContent === 'Crises').click()"); pg.wait_for_timeout(1200)
    cl = pg.evaluate("() => ({ view: SV.app.loc.view, rows: [...document.querySelectorAll('.lec-row[data-sz]')].map(r => r.dataset.sz), on: (document.querySelector('.sb-tabs button.on') || {}).textContent })")
    check(cl['view'] == 'crises' and cl['rows'] == [ids['z1']] and cl['on'] == 'Crises', f'l’onglet Crises liste les crises de l’exploration {cl}')
    pg.evaluate("z => document.querySelector('.lec-row[data-sz=\"' + z + '\"] [data-a=open]').click()", ids['z1']); pg.wait_for_timeout(1500)
    cb = pg.evaluate("() => ({ view: SV.app.loc.view, sz: SV.app.ctx && SV.app.ctx.seizureId, on: (document.querySelector('.sb-tabs button.on') || {}).textContent, chips: [...document.querySelectorAll('.sz-band .szb')].map(b => b.querySelector('b').textContent), cur: (document.querySelector('.sz-band .szb.on b') || {}).textContent, tools: [...document.querySelectorAll('.sz-band > .mini-btn')].map(b => b.textContent) })")
    check(cb['view'] == 'crise' and cb['sz'] == ids['z1'] and cb['on'] == 'Crises' and cb['chips'] == ['Crise 1'] and cb['cur'] == 'Crise 1', f'« Sémiologie… » ouvre la crise, la liste courte en tête {cb}')
    check(cb['tools'][-2:] == ['＋ Crise', 'Liste ›'], f'« ＋ Crise » et « Liste › » au bout de la liste {cb["tools"]}')
    pg.evaluate("() => [...document.querySelectorAll('.sz-band > .mini-btn')].find(b => b.textContent === '＋ Crise').click()"); pg.wait_for_timeout(600)
    pg.evaluate("() => { const b = document.querySelector('.modal .z-ok'); if (b) b.click(); }"); pg.wait_for_timeout(1300)
    cb2 = pg.evaluate("() => ({ chips: [...document.querySelectorAll('.sz-band .szb')].map(b => b.querySelector('b').textContent), cur: (document.querySelector('.sz-band .szb.on b') || {}).textContent })")
    check(cb2['chips'] == ['Crise 1', 'Crise 2'] and cb2['cur'] == 'Crise 2', f'nouvelle crise ouverte, dans la liste {cb2}')
    pg.evaluate("() => document.querySelector('.sz-band .szb[data-sz]').click()"); pg.wait_for_timeout(1200)
    check(pg.evaluate("() => SV.app.ctx.seizureId") == ids['z1'], 'un clic dans la liste ouvre cette crise')
    pg.evaluate("() => [...document.querySelectorAll('.sz-band > .mini-btn')].find(b => b.textContent === 'Liste ›').click()"); pg.wait_for_timeout(900)
    check(pg.evaluate("() => SV.app.loc.view") == 'crises', '« Liste › » revient à la liste de l’onglet Crises')
    # ---------------------------------------------------------------- Analyse visuelle d'une crise de scalp
    pg.evaluate("id => SV.app.openSeizure(id)", ids['z1']); pg.wait_for_timeout(1500)
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier))")
    pg.evaluate("() => SV.app.setTab('szvis')"); pg.wait_for_timeout(400)
    v0 = pg.evaluate("() => ({ els: document.querySelectorAll('#tab-szvis .eh-el').length, txt: !!document.querySelector('#tab-szvis .szv-txt'), sig: JSON.stringify(SV.Store.recordOf(SV.app.dossier)) })")
    check(v0['els'] >= 19 and v0['txt'], f'Analyse visuelle : tête 10-20 pointable ({v0["els"]} électrodes) et EEG critique de la crise')
    check(v0['sig'] == sig0, 'ouvrir l’onglet n’écrit rien')
    v1 = pg.evaluate("""async (id) => { const sleep = ms => new Promise(r => setTimeout(r, ms)), cl = el => { const g = [...document.querySelectorAll('#tab-szvis .eh-el')].find(x => x.dataset.el === el); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); };
      cl('F7'); await sleep(80); cl('T3'); await sleep(80); cl('T3'); await sleep(80); const t = document.querySelector('#tab-szvis .szv-txt'); t.value = 'rythme thêta temporal gauche'; t.dispatchEvent(new Event('change'));
      const z = SV.Store.byId(SV.app.dossier.seizures, id); return { on: JSON.stringify(z.scalp.onset), txt: z.eegOnsetText, cap: document.querySelector('#tab-szvis .szv-cap').textContent }; }""", ids['z1'])
    check(v1['on'] == '{"F7":"onset","T3":"early"}' and v1['txt'] == 'rythme thêta temporal gauche' and 'F7' in v1['cap'], f'pointer le 10-20 : début → précoce ({v1["on"]}, « {v1["cap"]} »), texte de l’EEG critique gardé')
    q0 = pg.evaluate("() => { SV.app.setTab('szquant'); return { tr: (document.querySelector('#tab-szquant .szq-tr') || {}).className || '', meth: [...document.querySelectorAll('#tab-szquant [data-m]')].map(b => [b.dataset.m, b.disabled]) }; }")
    check('none' in q0['tr'] and q0['meth'] == [['esz', True]], f'Quantifications d’une crise de scalp sans tracé : « Importer le tracé… », méthode « source du début » en attente du tracé {q0["meth"]}')
    pg.evaluate("() => { SV.app.setTab('network'); }")
    # ---------------------------------------------------------------- SEEG : tracé de la crise, ouvert à côté des vues
    pg.evaluate("id => SV.app.openSeizure(id)", ids['z2']); pg.wait_for_timeout(1500)
    pg.evaluate("() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'mFiles'; document.body.appendChild(i); }")
    pg.set_input_files('#mFiles', sorted(glob.glob(os.path.join(TMP, '*'))))
    pg.evaluate("async () => { const A = SV.app; A.setTab('szquant'); await A.ieegImport([...document.getElementById('mFiles').files]); A.renderSzQuant(); }"); pg.wait_for_timeout(800)
    q1 = pg.evaluate("() => ({ tr: (document.querySelector('#tab-szquant .szq-tr') || {}).className || '', btn: [...document.querySelectorAll('#tab-szquant .szq-tr button')].map(b => b.textContent) })")
    check('none' in q1['tr'] and 'Choisir un tracé de l’exploration…' in q1['btn'], f'SEEG : tracé importé sans heure commune — « Choisir un tracé de l’exploration… » {q1["btn"]}')
    pg.evaluate("() => { const A = SV.app; A.szUseRec(A.ieegEx().recordings[0]); }"); pg.wait_for_timeout(500)
    q2 = pg.evaluate("() => ({ tr: (document.querySelector('#tab-szquant .szq-tr') || {}).className || '', meth: [...document.querySelectorAll('#tab-szquant [data-m]')].filter(b => !b.disabled).map(b => b.dataset.m), st: SV.Store.seizureTrace(SV.app.dossier, SV.app.ieegEx(), SV.app.currentSeizure()).state })")
    check(q2['st'] == 'linked' and 'ok' in q2['tr'] and q2['meth'][:3] == ['ei', 'cei', 'pei'] and 'src' in q2['meth'], f'tracé rattaché à la crise : méthodes critiques offertes {q2["meth"]}')
    pg.evaluate("async () => { await SV.app.szDock(true, 'ei'); }"); pg.wait_for_timeout(1500)
    dk = pg.evaluate("""() => { const A = SV.app, V = A._iev, el = V && V.el, sp = document.getElementById('viewSplit'), r3 = document.getElementById('view3d').getBoundingClientRect(), re = el ? el.getBoundingClientRect() : {};
      return { docked: !!(V && V.docked), inSplit: !!el && el.parentNode === sp, side: !!(V && document.querySelector('#tab-szquant .szq-side .ie-side')), tab: A.ui.tab, meth: V && V.meth, ctrls: el ? ['.ie-mont', '.ie-page', '.ie-gain', '.ie-hp', '.ie-lp', '.ie-notch'].every(s => el.querySelector(s)) : false,
        beside: re.left >= r3.right - 2 && re.width > 300, w3: r3.width, btn: (el.querySelector('.ie-dock') || {}).textContent, mt: [...document.querySelectorAll('#tab-szquant .ie-mt button')].length }; }""")
    check(dk['docked'] and dk['inSplit'] and dk['beside'] and dk['w3'] > 200, f'« Ouvrir à côté » : la visionneuse posée à droite de la 3D ({round(dk["w3"])} px de 3D)')
    check(dk['ctrls'], 'le tracé à côté garde ses réglages : montage, page, amplitude, passe-haut, passe-bas, secteur')
    cp = pg.evaluate("""async () => { const V = SV.app._iev, el = V.el, top = el.querySelector('.ie-top'), vis = s => { const e = el.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }, sleep = ms => new Promise(r => setTimeout(r, ms));
      if (V.opts) { el.querySelector('.ie-optb').click(); await sleep(60); }
      const a = { compact: el.classList.contains('ie-compact'), h: Math.round(top.getBoundingClientRect().height), mont: vis('.ie-mont'), page: vis('.ie-page'), gain: vis('.ie-gain'), sig: Math.round(el.querySelector('.ie-main').getBoundingClientRect().height) };
      el.querySelector('.ie-optb').click(); await sleep(60); a.open = { mont: vis('.ie-mont'), hp: vis('.ie-hp'), notch: vis('.ie-notch') }; el.querySelector('.ie-optb').click(); await sleep(60); a.closed = !vis('.ie-mont'); return a; }""")
    check(cp['compact'] and cp['h'] < 60 and not cp['mont'] and cp['page'] and cp['gain'] and cp['open']['mont'] and cp['open']['hp'] and cp['open']['notch'] and cp['closed'], f'tracé à côté : une ligne (page, amplitude), le reste sous « ⚙ Réglages » qui s’ouvre et se referme {cp}')
    # cEI indépendant de l'onglet EI : calculé sans le rapport d'énergie de l'EI, figé quand on règle l'EI, suivi après un déplacement des marques
    ce = pg.evaluate("""async () => { const A = SV.app, V = A._iev, sleep = ms => new Promise(r => setTimeout(r, ms)), st = () => { const Lr = V.rec.cei.last || {}; return { win: [Lr.start, Lr.end], lam: Lr.eiP && Lr.eiP.lambda, rows: JSON.stringify((V.ceiRows || []).map(r => [r.name, r.ei, r.cei])), lane: (V.ceiRows || []).length ? Math.round(A.ieegLaneVal(V.ceiRows[0].name).v * 1e4) / 1e4 : null, first: V.ceiRows && V.ceiRows[0] ? V.ceiRows[0].cei : null }; };
      V.side.querySelector('.ie-mt button[data-m=cei]').click(); await sleep(500); const on0 = V.rec.marks.onset; await A.ieegCEICompute(); await sleep(300); const a = st();
      const P = A.ieegEIParams(), l0 = P.lambda; P.lambda = 2; A.ieegCEIRender(); await sleep(200); const b = st();
      A.ieegMarkSet('onset', on0 + 10); await A.ieegCEICompute(); await sleep(300); const c = st();
      A.ieegMarkSet('onset', on0); P.lambda = l0; return { a, b, c}; }""")
    check(ce['a']['rows'] != '[]' and ce['a']['lam'] == 8 and ce['b']['rows'] == ce['a']['rows'], f'cEI calculé sans l’EI ; régler l’onglet EI ne change pas un cEI calculé (réglages EI notés : λ {ce["a"]["lam"]})')
    check(ce['c']['win'][0] == ce['a']['win'][0] + 10 and ce['c']['rows'] != ce['a']['rows'] and ce['c']['lam'] == 2 and abs(ce['c']['lane'] - ce['c']['first']) < 1e-3, f'marques déplacées puis cEI recalculé : nouvelle fenêtre {ce["c"]["win"]}, nouveau résultat dans le tableau et la barre du tracé ({ce["c"]["lane"]})')
    pg.wait_for_timeout(2000)
    check(dk['side'] and dk['tab'] == 'szquant' and dk['meth'] == 'ei' and dk['mt'] >= 5, f'son panneau de méthode (EI, onglets des méthodes : {dk["mt"]}) est dans l’onglet Quantifications')
    k = pg.evaluate("""async () => { const A = SV.app, V = A._iev, c0 = A.chrono.running; document.getElementById('view3d').dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      const t0 = V.t; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true })); await new Promise(r => setTimeout(r, 200)); return { moved: V.t !== t0 }; }""")
    check(not k['moved'], 'à côté, les raccourcis du tracé ne prennent pas les touches tapées hors de lui')
    fol = pg.evaluate("""async () => { const A = SV.app, V = A._iev, z = A.currentSeizure(); V.rec.marks.onset = 30; z.eeg_onset = 0; A.setTime(25); await new Promise(r => setTimeout(r, 300)); return { t: V.t, page: V.page }; }""")
    check(fol['t'] <= 55 <= fol['t'] + fol['page'], f'le tracé suit le curseur de la frise (t = 25 s de la crise → page {round(fol["t"], 1)} s + {fol["page"]} s)')
    pg.evaluate("() => SV.app.ieegDockOut(SV.app._iev)"); pg.wait_for_timeout(500)
    big = pg.evaluate("() => { const V = SV.app._iev; return { docked: V.docked, body: V.el.parentNode === document.body, side: V.el.contains(V.side), btn: V.el.querySelector('.ie-dock').textContent }; }")
    check(not big['docked'] and big['body'] and big['side'] and big['btn'] == '⇲', '« ⤢ » : le tracé en grand, avec son panneau ; « ⇲ » le remet à côté')
    pg.evaluate("() => SV.app.ieegDockIn(SV.app._iev)"); pg.wait_for_timeout(500)
    pg.evaluate("id => SV.app.openSeizure(id)", ids['z1']); pg.wait_for_timeout(1200)
    cl = pg.evaluate("() => ({ open: !!SV.app._iev, el: document.querySelectorAll('.ie-view').length, side: document.querySelectorAll('#tab-szquant .ie-side').length })")
    check(not cl['open'] and cl['el'] == 0 and cl['side'] == 0, 'changer de crise referme le tracé posé à côté, avec son panneau')
    sig0 = pg.evaluate("() => { const r = Object.assign({}, SV.Store.recordOf(SV.app.dossier)); delete r._base; delete r.revision; delete r.updated; return JSON.stringify(r); }")
    pg.evaluate("() => { SV.app.setTab('szvis'); SV.app.setTab('szquant'); SV.app.setTab('network'); }"); pg.wait_for_timeout(500)
    sig1 = pg.evaluate("() => { const r = Object.assign({}, SV.Store.recordOf(SV.app.dossier)); delete r._base; delete r.revision; delete r.updated; return JSON.stringify(r); }")
    check(sig1 == sig0, 'regarder les onglets d’une crise n’écrit rien')
    und = pg.evaluate("() => SV.Store.undeclaredEdits ? SV.Store.undeclaredEdits().length : 0")
    check(und == 0, f"aucune modification non déclarée ({und}) " + pg.evaluate("() => JSON.stringify(SV.Store.undeclaredEdits()).slice(0, 300)"))
    bad = [e for e in errs if 'favicon' not in e]
    check(not bad, 'aucune erreur de console' + (f' : {bad[:3]}' if bad else ''))
    b.close()
print(f'\n{len(fails)} échec(s)'); sys.exit(1 if fails else 0)
