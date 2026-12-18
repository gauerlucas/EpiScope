#!/usr/bin/env python3
"""Ligne v4 — onglets d'une exploration (Chromium headless, Playwright ; données synthétiques) :
   SEEG : Vue d'ensemble · Implantation · Intercritique · Crises · Stimulations · Thermocoagulations · Synthèse · Rapport ;
   phase 1 : Vue d'ensemble · Intercritique · Crises · Synthèse. Planification, Localisation, Captures
   s'ouvrent depuis leur onglet. Écran « Implantation », onglet « Synthèse » d'une SEEG ; rien n'est écrit au dossier.
   python3 tools/tests/test_tabs_ui.py   (après python3 tools/build.py)"""
import os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'ONGLETS' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '2021-06-10' }), p1 = S.addExploration(d, { kind: 'phase1', start: '2020-03-01', end: '2020-03-05' });
  ex.electrodes = E.map((e, i) => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return i < 4 ? Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual', checked: i < 2 } }) : Object.assign({}, e); });
  const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id, p1: p1.id, z1: z1.id, n: ex.electrodes.length }; }"""
BAR = "() => ({ tabs: [...document.querySelectorAll('.sb-tabs button')].map(b => b.textContent), on: (document.querySelector('.sb-tabs button.on') || {}).textContent || '', sub: (document.querySelector('.sb-sub') || {}).textContent || '', view: SV.app.loc.view, tools: [...document.querySelectorAll('.screen:not([hidden]) .view-head .vh-tool')].map(b => b.textContent) })"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1920, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE, FX['electrodes']); pg.wait_for_timeout(1200)
    def go(st, view, **x):
        pg.evaluate("([s, v, x]) => SV.app.go(Object.assign({ stage: 'ex:' + s, view: v }, x))", [ids[st], view, x]); pg.wait_for_timeout(1300); return pg.evaluate(BAR)
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length")
    a = go('ex', 'apercu')
    check(a['tabs'] == ['Vue d’ensemble', 'Implantation', 'Intercritique', 'Crises', 'Stimulations', 'Thermocoagulations', 'Synthèse'], f'SEEG : sept onglets, sans Analyses, Galerie ni Rapport {a["tabs"]}')
    p = go('p1', 'apercu')
    check(p['tabs'] == ['Vue d’ensemble', 'Intercritique', 'Crises', 'Synthèse'], f'phase 1 : quatre onglets dans le même ordre {p["tabs"]}')
    # ---------------------------------------------------------------- Implantation : le résultat, les outils par leurs boutons
    i = go('ex', 'impl'); im = pg.evaluate("() => ({ h: document.querySelector('.impl h3').textContent, rows: document.querySelectorAll('.impl-t tr').length - 1, chips: document.querySelectorAll('.impl-t .tm, .impl-t [class*=tm-]').length, btn: [...document.querySelectorAll('.impl .impl-plan .impl-tools button')].map(b => b.textContent), rbtn: [...document.querySelectorAll('.impl .impl-real .impl-tools button')].map(b => b.textContent), cols: [...document.querySelectorAll('.impl .impl-cols > .card > .card-h > span:first-child')].map(b => b.textContent), txt: document.querySelector('.impl').textContent, svg: document.querySelectorAll('.impl-2d svg, .impl-2d canvas, .impl-2d img').length })")
    check(i['on'] == 'Implantation' and im['rows'] == ids['n'] and '4 électrodes sur ' + str(ids['n']) in im['txt'].replace(' ', ' ') and '2 vérifiées' in im['txt'] and im['svg'] >= 1, f'« Implantation » : schéma prévu, 4 électrodes reconstruites dont 2 vérifiées, une ligne par électrode ({im["rows"]}), schéma 2D')
    check(im['cols'] == ['Schéma prévu', 'Schéma d’implantation réalisé'], f'retours du 15 décembre : schéma prévu à gauche, schéma réalisé à droite {im["cols"]}')
    check(im['btn'] == ['Planifier…', 'Importer une planification…', 'Joindre un schéma (image, PDF)…'] and im['rbtn'][:1] == ['Reprendre la localisation…'], f'les outils s’ouvrent par les boutons de leur colonne {im["btn"]} {im["rbtn"]}')
    v3 = pg.evaluate("""async () => { const q = s => document.querySelector(s), sleep = ms => new Promise(r => setTimeout(r, ms)), seg = q('.impl .impl-real .impl-vseg'); if (!seg) return null; const on = () => [...seg.querySelectorAll('button')].filter(b => b.classList.contains('on')).map(b => b.dataset.v).join();
      const d0 = on(), two0 = !q('.impl .impl-real .impl-2d').hidden; seg.querySelector('[data-v="3d"]').click(); for (let i = 0; i < 50 && !document.querySelector('.impl .impl-real .impl-3d .s3d-view canvas'); i++) await sleep(200); await sleep(300);
      const r3 = { on: on(), canvas: document.querySelectorAll('.impl .impl-real .impl-3d .s3d-view canvas').length, views: [...document.querySelectorAll('.impl .impl-real .impl-3d .s3d-views button')].length, picked: [...document.querySelectorAll('.impl .impl-real .impl-3d .s3d-views button.on')].length, two: !q('.impl .impl-real .impl-2d').hidden };
      const ps = q('.impl .impl-plan .impl-vseg'); let excl = null; if (ps) { ps.querySelector('[data-v="3d"]').click(); for (let i = 0; i < 50 && !document.querySelector('.impl .impl-plan .impl-3d .s3d-view canvas'); i++) await sleep(200); await sleep(300); excl = { plan3d: !q('.impl .impl-plan .impl-3d').hidden, real2d: !q('.impl .impl-real .impl-2d').hidden && on() === '2d' }; ps.querySelector('[data-v="2d"]').click(); await sleep(600); seg.querySelector('[data-v="3d"]').click(); await sleep(600); } r3.excl = excl;
      seg.querySelector('[data-v="2d"]').click(); await sleep(1800); return { d0, two0, r3, back: on(), three: !q('.impl .impl-real .impl-3d').hidden, alive: !!SV.app._s3d }; }""")
    check(v3 is not None and v3['d0'] == '2d' and v3['two0'] and v3['r3']['on'] == '3d' and v3['r3']['canvas'] >= 1 and v3['r3']['views'] >= 3 and v3['r3']['picked'] == 1 and not v3['r3']['two'] and v3['back'] == '2d' and not v3['three'] and not v3['alive'], f'Implantation : le schéma bascule de 2D à 3D (une vue que l’on tourne, une orientation choisie) et revient ; la vue 3D est refermée {v3}')
    check(v3 is not None and v3['r3'].get('excl') and v3['r3']['excl']['plan3d'] and v3['r3']['excl']['real2d'], f'une seule vue 3D à la fois : ouvrir celle du schéma prévu remet le réalisé en 2D {v3 and v3["r3"].get("excl")}')
    # retours du 15 décembre (soir 2) : schéma prévu dessiné sur papier, joint en image (fichier rangé par la bibliothèque, nom neutre)
    import base64, tempfile as _tf
    png = os.path.join(_tf.mkdtemp(), 'Schema DUPONT Jean.png'); open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
    pg.set_input_files('.impl .impl-docf', png); pg.wait_for_timeout(1500)
    dc = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, ex = A.dossier.explorations.find(e => e.kind === 'seeg'), L = S.planDocs(ex), sleep = ms => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 20 && !document.querySelector('.impl-doc img:not([hidden])'); i++) await sleep(150);
      const blob = L[0] && await SV.Library.readFile(A.dossier, L[0].file); return { n: L.length, name: L[0] && L[0].name, file: L[0] && L[0].file, size: blob ? blob.size : 0, chip: document.querySelectorAll('.impl-plan .impl-doc').length, img: document.querySelectorAll('.impl-plan .impl-doc img:not([hidden])').length, leak: JSON.stringify(A.dossier).includes('DUPONT') }; }""")
    check(dc['n'] == 1 and dc['name'] == 'Schéma prévu 1 (image)' and dc['file'].startswith('sourcedata/documents/sub-') and dc['file'].endswith('_document.png') and dc['size'] > 0 and dc['chip'] == 1 and dc['img'] == 1 and not dc['leak'], f'« Joindre un schéma » range l’image dans le dossier, sous un nom neutre, en vignette dans la colonne du schéma prévu {dc}')
    sig0 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length")
    pg.click(".impl .impl-plan [data-go=planif]"); pg.wait_for_timeout(1400); pl = pg.evaluate(BAR)
    sc = pg.evaluate("""() => { const c = document.querySelector('.sch'); if (!c) return null; return { rows: [...c.querySelectorAll('.sch-row')].map(r => r.querySelector('.sch-t b').textContent + (r.classList.contains('on') ? ' *' : '')), inUse: c.querySelectorAll('.sch-row .tm').length, old: document.querySelectorAll('.ih-pj, details.impl-det').length, foot: [...c.querySelectorAll('.sch-foot button')].map(b => b.textContent.trim().replace(/ ▾$/, '')) }; }""")
    check(sc is not None and len(sc['rows']) >= 1 and sc['inUse'] == 1 and sc['old'] == 0, f'planification : une seule carte « Schémas d’implantation », un seul schéma en service, plus de bouton « Projet ▾ » ni de bloc replié {sc}')
    check(pl['view'] == 'planif' and pl['on'] == 'Implantation' and 'Planification' in pl['sub'] and pg.evaluate("() => SV.app.ui.wm") == 'plan', f'« Planifier… » ouvre la planification, l’onglet Implantation reste allumé ({pl["sub"]})')
    lo = go('ex', 'impl'); pg.click(".impl .impl-real [data-go=loc]"); pg.wait_for_timeout(1400); lo = pg.evaluate(BAR)
    check(lo['view'] == 'loc' and lo['on'] == 'Implantation' and lo['tools'] == ['‹ Implantation'], f'« Reprendre la localisation… » ouvre la localisation, avec le retour {lo["tools"]}')
    pg.click('.screen:not([hidden]) .view-head .vh-tool'); pg.wait_for_timeout(900)
    check(pg.evaluate(BAR)['view'] == 'impl', '« ‹ Implantation » y revient')
    # ---------------------------------------------------------------- tracés et résultats depuis l'onglet concerné
    # dessins de l'auteur (10 décembre) : plus de page « Tracés et résultats » (aucun bouton n'y mène)
    c = go('ex', 'crises'); n = go('ex', 'inter')
    check(c['tools'] == [] and n['tools'] == [], 'Crises et Intercritique sans bouton vers « Tracés et résultats »')
    # ---------------------------------------------------------------- Synthèse et Rapport d'une SEEG
    s = go('ex', 'synthese'); sy = pg.evaluate("() => { const v = e => !!e && getComputedStyle(e).display !== 'none'; return { h: document.querySelector('.sr-mode-all h3').textContent, data: v(document.querySelector('.sr-c-data')), head: v(document.querySelector('.sr-c-head')), card: v(document.querySelector('.sr-card')), gen: !!document.getElementById('srGen'), intro: !!document.querySelector('.sr-c-head textarea[data-f=summary]'), dates: !!document.querySelector('.sr-c-head [data-x]') }; }")
    check(s['on'] == 'Synthèse' and sy['h'].startswith('Synthèse') and sy['data'] and sy['card'] and sy['head'] and sy['intro'] and not sy['dates'] and not sy['gen'] and s['tools'] == ['Captures ›'], f'« Synthèse » d’une SEEG : données recueillies, introduction, rubriques ; le rapport se génère par « Rapport » de la barre (audit P04) {s["tools"]}')
    pg.click(".screen:not([hidden]) .view-head .vh-tool:last-child"); pg.wait_for_timeout(1000); g = pg.evaluate(BAR)
    check(g['view'] == 'galerie' and g['on'] == 'Synthèse' and g['tools'] == ['‹ Synthèse'], f'« Captures » s’ouvre depuis la Synthèse ({g["sub"]})')
    r = go('ex', 'rapport'); check(r['on'] == 'Synthèse' and pg.evaluate("() => !!document.querySelector('.sr-mode-all .sr-card')"), 'la vue « rapport » d’avant ouvre la Synthèse (plus d’onglet Rapport)')
    ps = go('p1', 'synthese')
    check(ps['on'] == 'Synthèse' and ps['tools'] == ['Captures ›'], f'phase 1 : la Synthèse donne accès aux captures ; le compte rendu par « Rapport » de la barre {ps["tools"]}')
    sig1 = pg.evaluate("() => JSON.stringify(SV.Store.recordOf(SV.app.dossier)).length"); und = pg.evaluate('() => SV.Store.undeclaredEdits().length')
    check(sig1 == sig0 and und == 0, f'parcourir les onglets n’écrit rien au dossier ({sig0} → {sig1}, {und} écriture hors portée)')
    # une saisie dans la Vue d'ensemble écrit, elle : après le contrôle « parcourir n'écrit rien »
    o = go('ex', 'apercu'); ov = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, c = document.querySelector('.sr-c-gen'), ex = A.dossier.explorations.find(e => e.kind === 'seeg'); if (!c) return null;
      const f = [...c.querySelectorAll('[data-x], [data-f]')].map(e => e.dataset.x || e.dataset.f), i = c.querySelector('[data-f=conditions]'), was = i.value, fire = () => { i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }; i.value = 'sevrage progressif'; fire(); await new Promise(r => setTimeout(r, 500));
      const set = ex.report.conditions; i.value = was; fire(); await new Promise(r => setTimeout(r, 500));
      return { f, set, tr: !!c.querySelector('.sr-tr .sr-tr-edit'), und: S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length }; }""")
    check(ov is not None and ov['f'] == ['object', 'conditions'] and ov['tr'] and ov['set'] == 'sevrage progressif' and ov['und'] == 0 and 'Générer le rapport SEEG…' not in o['tools'] and '⎙ Imprimer le schéma 2D' not in o['tools'], f'Vue d’ensemble d’une SEEG : informations du rapport (sans répéter les dates de l’exploration), sans bouton de rapport ni de schéma en double {ov} {o["tools"]}')
    # lot 5b : écart prévu / réalisé dans le tableau, versions de la localisation gardées et remises en service
    lv = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'seeg'), sleep = ms => new Promise(r => setTimeout(r, ms));
      const e0 = ex.electrodes.find(s => s.real && s.real.contacts && s.real.contacts.length > 1); if (!e0) return null;
      A.edit({ kind: 'exploration', id: ex.id, text: 'essai : trajectoire chirurgicale et versions' }, () => { e0.plan = { tip: e0.real.tip.map((v, i) => v + (i === 0 ? 3 : 0)), entry: e0.real.entry.map((v, i) => v + (i === 0 ? 3 : 0)) };
        S.addLocVersion(d, ex, 'essai'); e0.real.contacts = e0.real.contacts.map(c => [c[0], c[1] + 2, c[2]]); e0.real.tip = [e0.real.tip[0], e0.real.tip[1] + 2, e0.real.tip[2]]; e0.real.entry = [e0.real.entry[0], e0.real.entry[1] + 2, e0.real.entry[2]]; S.addLocVersion(d, ex, 'essai'); });
      A.go({ stage: 'ex:' + ex.id, view: 'impl' }); await sleep(1200);
      const cell = [...document.querySelectorAll('.impl-t tr')].find(tr => tr.querySelector('td b') && tr.querySelector('td b').textContent === e0.name).querySelector('.impl-dev').textContent, sum = (document.querySelector('.impl').textContent.match(/Écart prévu \\/ réalisé[^.]*maximum [0-9,]+ mm/) || [''])[0];
      document.querySelector('.impl [data-a=locv]').click(); await sleep(300); const rows = [...document.querySelectorAll('.modal tbody tr')].map(tr => tr.textContent.replace(/\\s+/g, ' ').trim());
      const y0 = e0.real.contacts[0][1]; document.querySelector('.modal [data-a=use]').click(); await sleep(900); const y1 = e0.real.contacts[0][1], L = S.locVersions(ex); document.querySelectorAll('.modal .close').forEach(b => b.click());
      return { cell, sum, rows: rows.length, first: rows[0].slice(0, 80), second: rows[1].slice(0, 110), dy: Math.round((y0 - y1) * 10) / 10, serv: L.map(x => x.inService), n: L.length }; }""")
    check(lv is not None and lv['cell'] == '3,6 mm' and 'médiane 3,6 mm' in lv['sum'] and lv['rows'] == 2 and 'en service' in lv['first'] and '1 électrode déplacée (jusqu’à 2 mm)' in lv['second'] and lv['dy'] == 2 and lv['serv'] == [False, True], f'Implantation : écart à la pointe ({lv and lv["cell"]}), deux versions de la localisation, la première remise en service {lv}')
    # lot 5a : image d'ancrage d'une exploration — proposée, puis choisie
    an = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'seeg'), sleep = ms => new Promise(r => setTimeout(r, ms));
      const mr = A.edit({ kind: 'dossier', id: d.id, text: 'image d’essai' }, () => S.addImaging(d, { modality: 'T1', label: 'T1 d’essai', date: '2031-01-01' })); A.go({ stage: 'ex:' + ex.id, view: 'impl' }); await sleep(1200);
      const l0 = (document.querySelector('.impl-anchor') || {}).textContent || '', a0 = S.anchorOf(d, ex); document.querySelector('.impl-anchor [data-a=anchor]').click(); await sleep(300);
      const it = [...document.querySelectorAll('.ctx-item')].find(x => /T1 d’essai/.test(x.textContent)); if (it) it.click(); await sleep(900);
      const a1 = S.anchorOf(d, ex), l1 = (document.querySelector('.impl-anchor') || {}).textContent || ''; return { l0: l0.replace(/\\s+/g, ' ').slice(0, 90), auto0: a0 && a0.auto, chosen: ex.anchorId === mr.id, auto1: a1.auto, l1: l1.replace(/\\s+/g, ' ').slice(0, 200) }; }""")
    check('Image d’ancrage' in an['l0'] and an['auto0'] is True and 'proposée' in an['l0'] and an['chosen'] and an['auto1'] is False and 'choisie' in an['l1'] and 'Temps d’imagerie' in an['l1'], f'Implantation : image d’ancrage proposée, puis choisie par « Changer… » ({an["l0"][:60]!r})')
    # lot 3j : périodes intercritiques en tête de l'onglet Intercritique ; « ＋ Période sans tracé… »
    ip = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'seeg'), sleep = ms => new Promise(r => setTimeout(r, ms)); S.editDev(true);
      const key = (k, v) => k === '_base' || k === 'revision' || k === 'updated' ? undefined : v, rec0 = JSON.stringify(S.recordOf(d), key); A.go({ stage: 'ex:' + ex.id, view: 'inter' }); await sleep(1200);
      const n0 = (ex.periods || []).length, rows0 = document.querySelectorAll('#lecPer .lec-row[data-p]').length, same = rec0 === JSON.stringify(S.recordOf(d), key), und = S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length;
      document.querySelector('#lecPer .lec-h [data-a=new]').click(); await sleep(300); const t = document.getElementById('pdDayTxt'); t.value = '05/06/2026'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); await sleep(200);
      document.getElementById('pdVig').value = 'S'; [...document.querySelectorAll('.modal .ok')].pop().click(); await sleep(1200);
      const P = S.interPeriods(d, ex), np = P.find(p => p.day === '2026-06-05' && !p.rec); return { n0, rows0, same, und, n1: (ex.periods || []).length, rows1: document.querySelectorAll('#lecPer .lec-row[data-p]').length, np: np ? [np.vigText, np.groups.length, !!np.period] : null }; }""")
    check(ip['rows0'] == ip['n0'] and ip['same'] and ip['und'] == 0 and ip['n1'] == ip['n0'] + 1 and ip['rows1'] == ip['n1'] and ip['np'] == ['sommeil', 0, True], f'Intercritique : {ip["n0"]} période(s) listée(s) sans rien écrire ; « ＋ Période… » sans tracé en crée une, objet de l’exploration {ip}')
    # lot 3 : un tracé importé après coup reprend les groupes d'une période sans tracé
    at = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'seeg'), sleep = ms => new Promise(r => setTimeout(r, ms));
      A.edit({ kind: 'exploration', id: ex.id, text: 'tracé d’essai importé après coup' }, () => { const r = S.bindRec({ id: S.uid('r'), title: 'nuit importée après coup', duration: 2400, vigil: 'nrem', clock: { start: '2026-06-05T02:00:00', blocks: [{ t0: 0, t1: 2400, r0: 0 }] } }); ex.recordings.push(r); S.stampAll(d); });
      A.go({ stage: 'ex:' + ex.id, view: 'inter' }); await sleep(1200);
      const P = S.interPeriods(d, ex), free = P.find(p => p.day === '2026-06-05' && !p.rec), g = free && free.period, C = g ? S.periodCoverRecs(ex, g) : [];
      const row = g && document.querySelector('#lecPer .lec-row[data-p="' + g.id + '"]'), bt = row && row.querySelector('[data-a=link]'); if (!bt) return { cand: C.length, btn: false };
      const lab = bt.textContent; bt.click(); await sleep(1200);
      const P2 = S.interPeriods(d, ex); return { cand: C.length, btn: true, lab, n0: P.length, n1: P2.length, rows: document.querySelectorAll('#lecPer .lec-row[data-p="' + g.id + '"]').length, open: !!document.querySelector('#lecPer .lec-row[data-p="' + g.id + '"] [data-a=open]'), recId: !!(g.recId && g.recId === C[0].id), vig: g.vig, und: S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length }; }""")
    check(at['btn'] and at['cand'] >= 1 and 'nuit importée après coup' in at['lab'] and at['n1'] == at['n0'] - 1 and at['rows'] == 1 and at['open'] and at['recId'] and at['vig'] == 'S' and at['und'] == 0, f'période sans tracé liée au tracé importé qui la couvre : une seule ligne, qui ouvre le tracé, vigilance gardée {at}')
    # retours du 4 décembre : plusieurs rythmes lésionnels
    rh = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'seeg'), sleep = ms => new Promise(r => setTimeout(r, ms)), host = document.querySelector('#inMarks'); if (!host) return null;
      const n0 = ex.inter.groups.length; host.querySelector('[data-a=addr]').click(); await sleep(400); const g = ex.inter.groups[ex.inter.groups.length - 1], h2 = document.querySelector('#inMarks');
      const chip = [...h2.querySelectorAll('.imk-cat')].find(b => b.dataset.cat === g.id), ed = { label: (h2.querySelector('.im-ed [data-g=label]') || {}).value, aspect: !!h2.querySelector('.im-ed [data-ph=rh]'), freq: !!h2.querySelector('.im-ed [data-g=freq]') };
      const first = h2.querySelector('.imk-grid [data-k], .imk [data-k], [data-k]'), key = first && first.dataset.k; if (key) A.edit({ kind: 'exploration', id: ex.id, text: 'plot d’essai' }, () => S.toggleInterContact(ex, g.id, key)); const mk = key ? S.interMarks(ex)[key] : null, n = S.interRhythms(ex.inter).length;
      A.edit({ kind: 'exploration', id: ex.id, text: 'rythme d’essai retiré' }, () => { S.discard(d, { kind: 'rythme lésionnel', label: g.label, list: 'explorations', id: ex.id, field: 'inter.groups', item: g }); });
      await A.flushSave();   // l'enregistrement de ces modifications est fait avant l'étape suivante, qui contrôle que regarder n'écrit rien
      return { added: ex.inter.groups.length === n0 && g.type === 'rhythm', chip: chip ? chip.textContent : '', on: !!chip && chip.classList.contains('on'), ed, les: !!(mk && mk.lesional), n, und: S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length }; }""")
    check(rh is not None and rh['added'] and 'rythme' in rh['chip'] and rh['on'] and rh['ed'] == {'label': 'Rythme lésionnel 2', 'aspect': True, 'freq': False} and rh['les'] and rh['n'] == 2, f'intercritique : « + rythme lésionnel » ajoute un rythme nommé, avec son aspect ; ses plots sont lésionnels {rh}')
    # lot 3h : onglet « Rapport » d'une phase 1 — état des rubriques, aperçu, génération ; regarder n'écrit rien
    rp = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'phase1'); if (!ex) return null; S.editDev(true);
      const rec0 = JSON.stringify(S.recordOf(d), (k, v) => k === '_base' || k === 'revision' || k === 'updated' ? undefined : v); A.go({ stage: 'ex:' + ex.id, view: 'rapport' }); await new Promise(r => setTimeout(r, 1200));
      const tabs = [...document.querySelectorAll('.sb-tabs button')].map(b => b.textContent.trim()), li = [...document.querySelectorAll('.erp-l li')].map(x => x.textContent.replace(/\\s+/g, ' ').trim());
      const same = rec0 === JSON.stringify(S.recordOf(d), (k, v) => k === '_base' || k === 'revision' || k === 'updated' ? undefined : v); document.querySelector('.erp [data-a=gen]').click(); await new Promise(r => setTimeout(r, 600));
      const dlg = !![...document.querySelectorAll('.modal')].find(m => !m.hidden); document.querySelectorAll('.modal .close').forEach(b => b.click());
      return { tabs, n: li.length, states: li.filter(x => /rédigé$|à rédiger$/.test(x)).length, prev: !!document.querySelector('.erp-prev'), same, und: S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length, dlg }; }""")
    check(rp is not None and rp['tabs'][-1] == 'Synthèse' and rp['n'] == 9 and rp['states'] == 7 and rp['prev'] and rp['same'] and rp['und'] == 0 and rp['dlg'], f'phase 1 › page du compte rendu (hors onglets) : rubriques avec leur état, aperçu, « Générer le compte rendu… » ; rien d’écrit {rp}')
    # lot 3h : capture retenue pour la synthèse (« ★ » dans Captures), reprise dans la Synthèse de l'exploration
    kp = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations.find(e => e.kind === 'seeg'); const g = S.addGalleryItem(d, { explorationId: ex.id, title: 'Capture d’essai', kind: 'ictal' });
      A.go({ stage: 'ex:' + ex.id, view: 'galerie' }); await new Promise(r => setTimeout(r, 900)); const b = document.querySelector('.gal-item[data-gid="' + g.id + '"] .gal-keep'); const had = !!b; if (b) b.click(); await new Promise(r => setTimeout(r, 500));
      const on = !!document.querySelector('.gal-item[data-gid="' + g.id + '"] .gal-keep.on'); A.go({ stage: 'ex:' + ex.id, view: 'synthese' }); await new Promise(r => setTimeout(r, 1200));
      const c = document.querySelector('.syn-kept'); return { had, on, keep: g.keep, kept: S.keptCaptures(d, ex.id).length, card: !!c, items: c ? c.querySelectorAll('.gal-item').length : 0, drop: c && c.querySelector('.gal-drop') ? getComputedStyle(c.querySelector('.gal-drop')).display : 'none' }; }""")
    check(kp['had'] and kp['on'] and kp['keep'] is True and kp['card'] and kp['items'] == kp['kept'] >= 1 and kp['drop'] == 'none', f'« ★ » dans Captures retient une capture ; la Synthèse la reprend {kp}')
    # lot 4i : un jeu de sources survit au tracé dont il vient, et le dit
    so = pg.evaluate("""async ex => { const A = SV.app, S = SV.Store, d = A.dossier, e = S.byId(d.explorations, ex), sleep = ms => new Promise(r => setTimeout(r, ms)); await A.flushSave(); const und0 = S.undeclaredEdits().length;
      A.edit({ kind: 'exploration', id: e.id, text: 'essai : jeu de sources dont le tracé est retiré' }, () => { const rec = S.bindRec({ id: 'Rgone', title: 'Intercritique · essai', kind: 'inter', files: {}, fs: 512, duration: 60, esp: { last: { at: S.now(), n: 12, clusters: [{ idx: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }], events: [] } } }); e.recordings.push(rec);
        e.esi.push(S.stampSource(e, { id: 'esiX', kind: 'spike', modality: 'seeg', recId: 'Rgone', seizureId: null, title: 'Pointes 1 · essai', at: S.now(), chans: [], topo: [], meta: { n: 12, half: 20, color: '#888888' }, summary: { peak: 'Hippocampe G', dipole: { region: 'Hippocampe G', gof: 0.9 } } }, 0));
        S.discard(d, { kind: 'recording', list: 'explorations', id: e.id, field: 'recordings', item: rec }); });
      A.go({ stage: 'ex:' + e.id, view: 'inter' }); await sleep(1200); const o = [...document.querySelectorAll('#lecMat .ovh-sec[data-s=der] .ovh-src.gone')].find(x => /Pointes 1 · essai/.test(x.textContent));
      const t = o ? [...o.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() : '';
      return { head: t, chip: t, v3d: !!(o && o.querySelector('[data-v3d]')), kept: e.esi.some(r => r.id === 'esiX'), parent: S.sourceParent(e, e.esi.find(r => r.id === 'esiX')).rec, und: (await A.flushSave(), S.undeclaredEdits().length - und0) }; }""", ids['ex'])
    check(so['kept'] and so['parent'] == 'gone' and so['chip'] == 'Pointes 1 · essai · tracé parent supprimé' and so['v3d'] and so['und'] == 0, f'jeu de sources dont le tracé est retiré : gardé, dans les dérivés de l’onglet Intercritique, marqué « tracé parent supprimé » {so}')
    check(not errs, f'aucune erreur de console {errs[:3]}')
    b.close()
print('\n' + ('OK onglets d’une exploration (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
