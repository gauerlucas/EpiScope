#!/usr/bin/env python3
"""Développement psychomoteur et Histoire de la maladie (retours 6 et 7 du 15 décembre ; Chromium headless, Playwright ;
   données synthétiques) : évaluations datées en colonnes × domaines en lignes, ligne « Nouvelle évaluation » au clavier
   (8 consultations reprises rétrospectivement), évolution calculée (QD) et corrigeable, résumé par domaine, courbe unique
   âge de développement / âge réel, remarque, retrait par la corbeille, compte rendu, sans date de naissance ; page Histoire
   de la maladie en trois colonnes redimensionnables (largeurs dans les préférences d'affichage, empilées sur écran étroit).
   python3 tools/tests/test_dev_track_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from ui_common import new_patient
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
# huit consultations : (date, motricité globale, motricité fine, langage, social, cognition) — saisie telle qu'au clavier
EVALS = [('01/2021', '12', 'n', '12', 'n', '12'), ('07/2021', '18', 'n', '17', 'n', '18'), ('01/2022', '24', 'l', '18', 'l', '22'),
         ('07/2022', '29', 'l', '12', 'm', '24'), ('01/2023', '3 a', 'm', '20', 'm', '28'), ('07/2023', '38', 'm', '2 a 6 m', '', '33'),
         ('01/2024', '39', '', '31', '', ''), ('07/2024', '40', '', '40', '', '40')]
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_context(viewport={'width': 1500, 'height': 950}, locale='fr-FR').new_page(); errs = []
    pg.add_init_script("localStorage.setItem('sv_manual_hint','1')")  # carte « Première fois » : elle couvrirait les menus
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'DEV-TEST') if d.type == 'prompt' else d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); new_patient(pg)
    pg.evaluate("() => { const P = SV.app.dossier.patient; SV.app.edit({}, () => { P.birthYear = 2020; P.birthMonth = 1; }); SV.app.go({ stage: 'dossier', view: 'developpement' }); }"); pg.wait_for_timeout(1200)
    check(pg.evaluate("() => !!document.getElementById('devTrackCard') && !!document.querySelector('#devTrack .dv-empty') && !!document.querySelector('#devTrack .dv-add') && !!document.getElementById('devMsCard')"),
          'bloc « Développement psychomoteur » : ligne de saisie, tableau vide au départ, étapes facultatives repliées dessous')
    # saisie rétrospective : une ligne par consultation, Entrée pour ajouter, dans le désordre
    order = [EVALS[i] for i in (3, 0, 1, 2, 4, 5, 6, 7)]
    for date, gross, fine, lang, social, cog in order:
        pg.fill('.dv-add [data-a=date]', date)
        for k, v in (('gross', gross), ('fine', fine), ('lang', lang), ('social', social), ('cog', cog)):
            pg.fill(f'.dv-add [data-a={k}]', v)
        if date == '07/2022': pg.fill('.dv-add [data-a=note]', 'après état de mal')
        pg.press('.dv-add [data-a=cog]', 'Enter'); pg.wait_for_timeout(250)
    n = pg.evaluate("() => SV.app.dossier.patient.clin.devTrack.length")
    check(n == 8, f'8 évaluations ajoutées au clavier (Entrée), la ligne reste prête ({n})')
    focus = pg.evaluate("() => document.activeElement && document.activeElement.dataset.a")
    check(focus == 'date', f'après l’ajout, le curseur revient sur la date ({focus})')
    # saisie illisible : refusée, rien d'ajouté
    pg.fill('.dv-add [data-a=date]', '03/2025'); pg.fill('.dv-add [data-a=lang]', 'beaucoup'); pg.click('.dv-add [data-a=add]'); pg.wait_for_timeout(250)
    bad = pg.evaluate("() => ({ n: SV.app.dossier.patient.clin.devTrack.length, bad: document.querySelector('.dv-add [data-a=lang]').classList.contains('bad') })")
    check(bad == {'n': 8, 'bad': True}, f'valeur illisible signalée, évaluation non ajoutée {bad}')
    pg.fill('.dv-add [data-a=lang]', ''); pg.fill('.dv-add [data-a=date]', '')
    dates = pg.evaluate("() => [...document.querySelectorAll('#devTrack th.dv-col[data-id]')].map(th => SV.app.dossier.patient.clin.devTrack.find(x => x.id === th.dataset.id).date)")
    check(dates == ['2021-01', '2021-07', '2022-01', '2022-07', '2023-01', '2023-07', '2024-01', '2024-07'], f'colonnes dans l’ordre du temps {dates}')
    rows = pg.evaluate("() => document.querySelectorAll('#devTrack tbody tr').length")
    check(rows == 5, f'une ligne par grand domaine ({rows})')
    T = pg.evaluate("() => { const A = SV.Store.devAssess(SV.app.dossier.patient.clin); return { lang: A.lang.map(p => p.trend), gross: A.gross.map(p => p.trend), fine: A.fine.map(p => p.trend) }; }")
    L = T['lang']
    check(L[:4] == ['', 'up', 'flat', 'down'] and L[4] in ('up', 'catchup') and L[6] == 'flat', f'langage jugé seul : stagne, régresse, reprend, stagne {L}')
    check(T['gross'][-2:] == ['flat', 'flat'] and 'slow' in T['gross'], f'motricité globale : ralentit puis stagne {T["gross"]}')
    check(T['fine'] == ['', 'up', 'slow', 'up', 'slow', 'up'], f'niveaux sans âge comparés entre eux {T["fine"]}')
    chips = pg.evaluate("() => ({ down: document.querySelectorAll('#devTrack .dv-tr.dv-down').length, flat: document.querySelectorAll('#devTrack .dv-tr.dv-flat').length, man: document.querySelectorAll('#devTrack .dv-tr.dv-man').length })")
    check(chips['down'] == 1 and chips['flat'] >= 3 and chips['man'] == 0, f'évolutions calculées montrées sous les cases {chips}')
    vals = pg.evaluate("() => [...document.querySelectorAll('#devTrack tr[data-k=lang] .dv-in')].map(i => i.value)")
    check(vals[0] == '12 m' and vals[5] == '2 a 6 m', f'âges écrits en mois puis en années et mois {vals}')
    summ = pg.evaluate("() => [...document.querySelectorAll('#devTrack th.dv-dom .dv-sum')].map(s => s.textContent)")
    check(len(summ) == 5 and any('stagne depuis 07/2023' in s for s in summ), f'résumé par domaine à côté de son nom {summ}')
    scr = pg.evaluate("() => { const w = document.querySelector('#devTrack .dv-wrap'); return w.scrollWidth <= w.clientWidth + 1 || w.scrollLeft > 0; }")
    check(scr, 'tableau large : les évaluations les plus récentes restent visibles')
    # correction d'une cellule : la case se réécrit, l'évolution suivante se recalcule
    pg.fill('#devTrack tr[data-k=lang] .dv-in >> nth=3', '22'); pg.press('#devTrack tr[data-k=lang] .dv-in >> nth=3', 'Enter'); pg.wait_for_timeout(500)
    t3 = pg.evaluate("() => SV.Store.devAssess(SV.app.dossier.patient.clin).lang[3].trend")
    check(t3 != 'down', f'case corrigée (12 → 22 mois) : la régression disparaît ({t3})')
    pg.fill('#devTrack tr[data-k=lang] .dv-in >> nth=3', '12'); pg.press('#devTrack tr[data-k=lang] .dv-in >> nth=3', 'Enter'); pg.wait_for_timeout(500)
    # évolution corrigée à la main, puis rendue au calcul
    pg.click('#devTrack tr[data-k=gross] .dv-tr >> nth=5'); pg.wait_for_timeout(250)
    items = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent)")
    check(items and items[0].startswith('Calculée') and any('régresse' in t for t in items), f'menu de correction : calculée, puis les évolutions possibles {items[:2]}')
    pg.click('.ctx-menu .ctx-item:has-text("régresse")'); pg.wait_for_timeout(400)
    man = pg.evaluate("() => { const p = SV.Store.devAssess(SV.app.dossier.patient.clin).gross[6]; return { t: p.trend, m: p.manual, calc: p.calc, chip: document.querySelectorAll('#devTrack .dv-tr.dv-man').length }; }")
    check(man['t'] == 'down' and man['m'] and man['calc'] and man['chip'] == 1, f'évolution corrigée gardée à côté du calcul {man}')
    pg.click('#devTrack .dv-tr.dv-man'); pg.wait_for_timeout(250); pg.click('.ctx-menu .ctx-item >> nth=0'); pg.wait_for_timeout(400)
    back = pg.evaluate("() => { const p = SV.Store.devAssess(SV.app.dossier.patient.clin).gross[6]; return [p.trend, p.manual]; }")
    check(back == ['flat', False], f'« Calculée » rend la case au calcul {back}')
    # courbe unique
    plot = pg.evaluate("() => { const f = document.querySelector('#devTrack svg.dv-chart'); return f ? { pts: f.querySelectorAll('circle').length, diag: f.querySelectorAll('.dv-diag').length, dash: f.querySelectorAll('[stroke-dasharray]').length } : null; }")
    check(plot and plot['pts'] >= 30 and plot['diag'] >= 1 and plot['dash'] >= 3, f'une courbe pour tous les domaines : points, diagonale, pointillés des arrêts {plot}')
    pg.click('#devTrack [data-hide=fine]'); pg.wait_for_timeout(300)
    hid = pg.evaluate("() => ({ pts: document.querySelectorAll('#devTrack svg.dv-chart circle').length, off: document.querySelector('#devTrack [data-hide=fine]').classList.contains('off') })")
    check(hid['off'] and hid['pts'] < plot['pts'], f'légende : un domaine masqué sur la courbe {hid}')
    pg.click('#devTrack [data-hide=fine]'); pg.wait_for_timeout(300)
    # remarque d'une évaluation
    # (retour du 16 déc. : « ✎ modifier » ouvre l'évaluation entière, la remarque y est)
    pg.click('#devTrack th.dv-col [data-edit] >> nth=0'); pg.wait_for_timeout(400)
    pg.fill('.dv-edit [data-e=note]', 'échelle de Brunet-Lézine'); pg.click('.dv-edit .ok'); pg.wait_for_timeout(400)
    notes = pg.evaluate("() => SV.app.dossier.patient.clin.devTrack.filter(x => x.note).length")
    check(notes == 2, f'remarque ajoutée à une évaluation ({notes} avec remarque)')
    rep = pg.evaluate("() => SV.app.reportDevelopment(SV.app.dossier)")
    check('Évolution du développement par domaine' in rep and 'régresse' in rep and 'stagne' in rep and '<svg' in rep, 'compte rendu : tableau par domaine et courbe')
    tr = pg.evaluate("() => SV.app.devParts(SV.app.dossier).slide.track || ''")
    check('dv-chart' in tr and 'stagne depuis' in tr, 'diapositive du staff : résumé par domaine et courbe')
    # sans date de naissance : les évolutions restent, pas de courbe
    pg.evaluate("() => { const P = SV.app.dossier.patient; SV.app.edit({}, () => { P.birthYear = ''; P.birthMonth = ''; }); SV.app.renderDevTrack(); }"); pg.wait_for_timeout(300)
    nb = pg.evaluate("() => ({ plot: !!document.querySelector('#devTrack svg.dv-chart'), down: document.querySelectorAll('#devTrack .dv-tr.dv-down').length })")
    check(not nb['plot'] and nb['down'] == 1, f'naissance inconnue : régression toujours calculée, sans courbe {nb}')
    # retrait d'une évaluation : corbeille du dossier
    pg.click('#devTrack th.dv-col [data-rm] >> nth=0'); pg.wait_for_timeout(500)
    if pg.query_selector('.svdlg'): pg.click('.svdlg-ok'); pg.wait_for_timeout(400)
    rm = pg.evaluate("() => { const d = SV.app.dossier; return { n: d.patient.clin.devTrack.length, trash: (d.trash || []).filter(t => t.kind === 'devEval').length }; }")
    check(rm == {'n': 7, 'trash': 1}, f'évaluation retirée, rangée dans la corbeille {rm}')
    # Histoire de la maladie : trois colonnes redimensionnables
    pg.evaluate("() => { try { localStorage.removeItem('sv_splits'); } catch (e) {} SV.app.go({ stage: 'dossier', view: 'maladie' }); }"); pg.wait_for_timeout(1000)
    g = pg.evaluate("() => { const g = document.getElementById('hxCols'); return g && { cols: g.querySelectorAll(':scope > .hx-col').length, grips: g.querySelectorAll(':scope > .sc-grip').length, free: !!g.querySelector(':scope > .hx-free [data-p=history]'), first: g.firstElementChild.classList.contains('hx-free') }; }")
    check(g == {'cols': 3, 'grips': 2, 'free': True, 'first': True}, f'trois colonnes : texte libre à gauche, deux poignées {g}')
    w0 = pg.evaluate("() => document.querySelector('#hxCols > .hx-free').getBoundingClientRect().width")
    box = pg.evaluate("() => { const r = document.querySelector('#hxCols > .sc-grip').getBoundingClientRect(); return [r.x + r.width / 2, r.y + 40]; }")
    pg.mouse.move(*box); pg.mouse.down(); pg.mouse.move(box[0] + 150, box[1], steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    w1 = pg.evaluate("() => document.querySelector('#hxCols > .hx-free').getBoundingClientRect().width")
    ls = pg.evaluate("() => JSON.parse(localStorage.getItem('sv_splits') || '{}').maladie || null")
    check(w1 > w0 + 100 and ls and len(ls) == 3, f'colonne élargie en glissant ({w0:.0f} → {w1:.0f} px), largeurs gardées dans les préférences {ls}')
    pg.fill('#hxCols [data-p=history]', 'Récit synthétique.'); pg.keyboard.press('Tab'); pg.wait_for_timeout(400)
    check(pg.evaluate("() => SV.app.dossier.patient.history") == 'Récit synthétique.', 'texte libre enregistré dans le dossier')
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'synthese' })"); pg.wait_for_timeout(500)
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'maladie' })"); pg.wait_for_timeout(800)
    w2 = pg.evaluate("() => document.querySelector('#hxCols > .hx-free').getBoundingClientRect().width")
    check(abs(w2 - w1) < 4, f'largeurs retrouvées en revenant sur la page ({w2:.0f} px)')
    pg.dblclick('#hxCols > .sc-grip >> nth=0'); pg.wait_for_timeout(300)
    w3 = pg.evaluate("() => document.querySelector('#hxCols > .hx-free').getBoundingClientRect().width")
    check(abs(w3 - w0) < 4, f'double-clic sur la poignée : largeurs d’origine ({w3:.0f} px)')
    pg.set_viewport_size({'width': 900, 'height': 950}); pg.wait_for_timeout(500)
    st = pg.evaluate("() => { const g = document.getElementById('hxCols'), c = [...g.querySelectorAll(':scope > .hx-col')].map(e => e.getBoundingClientRect()); return { stack: g.classList.contains('sc-stack'), below: c[1].top > c[0].bottom - 2 }; }")
    check(st == {'stack': True, 'below': True}, f'écran étroit : colonnes empilées {st}')
    check(not errs, f'aucune erreur dans la console : {errs[:3]}')
    b.close()
print('ÉCHECS : ' + ', '.join(fails) if fails else 'tout est ok'); sys.exit(1 if fails else 0)
