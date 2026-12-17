#!/usr/bin/env python3
"""Retours du 16 décembre, développement et traitements (Chromium headless, Playwright ; données synthétiques) :
   quatre courbes de croissance côte à côte, dates des mesures au champ de date de l'application, naissance sur les courbes ;
   évaluation du développement modifiable entière ; étapes dans l'évolution, âge de développement à l'âge de l'acquisition ;
   repères posés sur la courbe (un temps, une période ; modifier, glisser, retirer par la corbeille) ; historique des
   traitements sans colonne « fin », effet en sous-ligne.
   python3 tools/tests/test_lot1612_dev_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from ui_common import new_patient
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_context(viewport={'width': 1280, 'height': 1024}, locale='fr-FR').new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'DEV-TEST') if d.type == 'prompt' else d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); new_patient(pg)
    pg.evaluate("""() => { const P = SV.app.dossier.patient; SV.app.edit({}, () => { P.birthDate = '2015-01-15'; P.sex = 'F';
      const C = P.clin; C.birth.gaWeeks = 39; C.birth.weight = 3200; C.birth.length = 49; C.birth.hc = 34;
      C.anthro.push({ id: 'W1', date: '2025-09-25', weight: '25', height: '130', hc: '', note: '' });
      C.milestones = { sit: { months: 7, no: false }, walk: { months: 18, no: false } };
      S = SV.Store; S.addDevPoint(C, { date: '2017-01', source: 'consult', dom: { gross: 'l', lang: '12' } });
      S.addDevPoint(C, { date: '2019-01', source: 'bilan', dom: { gross: 'm', lang: '18' } }); });
      SV.app.go({ stage: 'dossier', view: 'developpement' }); }"""); pg.wait_for_timeout(1500)
    # 4 courbes côte à côte, sans sélecteur
    g = pg.evaluate("""() => { const F = [...document.querySelectorAll('#devAnthro .dev-gr4 figure.dev-grf')];
      const r = F.map(f => f.getBoundingClientRect());
      return { n: F.length, inds: F.map(f => f.dataset.ind), seg: !!document.querySelector('#devAnthro .dev-ind'), row: r.length > 1 && Math.abs(r[0].top - r[1].top) < 2, fit: r.every(x => x.right <= document.documentElement.clientWidth) }; }""")
    check(g['n'] == 4 and not g['seg'] and g['row'] and g['fit'], f'quatre courbes côte à côte, plus de sélecteur, dans 1280 px {g}')
    bpt = pg.evaluate("() => [...document.querySelectorAll('#devAnthro .gr-pt.birth')].map(e => e.closest('figure').dataset.ind)")
    check(set(bpt) >= {'wt', 'ht', 'hc', 'bmi'}, f'naissance placée à 0 sur les courbes ({bpt})')
    # date de mesure : champ de date de l'application (mm/aaaa accepté)
    dtf = pg.evaluate("() => document.querySelectorAll('#devAnthro tr[data-id] .dtf .dtf-t').length")
    check(dtf == 1, f'date de mesure : champ de date de l’application ({dtf})')
    pg.fill('#devAnthro tr[data-id="W1"] .dtf-t', '11/2025'); pg.press('#devAnthro tr[data-id="W1"] .dtf-t', 'Enter'); pg.wait_for_timeout(600)
    dm = pg.evaluate("() => ({ v: SV.app.dossier.patient.clin.anthro[0].date, age: document.querySelector('#devAnthro tr[data-id=\"W1\"] td:nth-child(2)').textContent })")
    check(dm['v'] == '2025-11' and '10 ans' in dm['age'], f'mesure datée au mois, âge calculé {dm}')
    # étapes dans l'évolution, âge de développement à l'âge de l'acquisition
    pg.evaluate("() => { const c = document.getElementById('devMsCard'); c.open = true; }"); pg.wait_for_timeout(300)
    da = pg.evaluate("() => document.querySelector('#devMs tr.ms-dom').textContent")
    check('12 mois à 18 mois' in da and 'QD 67' in da, f'âge de développement à l’âge de l’acquisition : {da.strip()[:90]}')
    evo = pg.evaluate("() => SV.Store.devAssess(SV.app.dossier.patient.clin, t => SV.Growth.ageDays(SV.app.dossier.patient, t) / SV.Growth.MONTH).gross.map(p => p.ms ? 'ms' : 'ev')")
    check(evo == ['ms', 'ms', 'ev', 'ev'], f'étapes rangées avec les évaluations dans l’évolution {evo}')
    lines = pg.evaluate("() => document.querySelectorAll('#devTrack svg.dv-chart line.dv-seg').length")
    check(lines >= 4, f'courbe : étapes reliées aux évaluations ({lines} segments)')
    # évaluation modifiable entière
    pg.click('#devTrack th.dv-col [data-edit] >> nth=0'); pg.wait_for_timeout(400)
    pg.fill('.dv-edit .dtf-t', '03/2017'); pg.press('.dv-edit .dtf-t', 'Tab')
    pg.select_option('.dv-edit [data-e=source]', 'scale'); pg.fill('.dv-edit [data-e=lang]', '14'); pg.fill('.dv-edit [data-e=social]', 'n')
    pg.fill('.dv-edit [data-e=note]', 'échelle synthétique'); pg.click('.dv-edit .ok'); pg.wait_for_timeout(500)
    x = pg.evaluate("() => { const x = SV.app.dossier.patient.clin.devTrack.find(y => y.note); return x && { date: x.date, src: x.source, lang: x.dom.lang.age, soc: x.dom.social.level }; }")
    check(x == {'date': '2017-03', 'src': 'scale', 'lang': 14, 'soc': 'norm'}, f'évaluation modifiée : date, nature, cotations, remarque {x}')
    check(not pg.query_selector('.dv-edit'), 'fenêtre refermée')
    # repères : ajout, période, glisser, modifier, retirer
    pg.click('#devTrack [data-mkadd]'); pg.wait_for_timeout(300)
    pg.fill('.dv-mkdlg [data-k=label]', 'Premières crises'); pg.fill('.dv-mkdlg [data-k=when]', '3 a'); pg.click('.dv-mkdlg .ok'); pg.wait_for_timeout(400)
    pg.click('#devTrack [data-mkadd]'); pg.wait_for_timeout(300)
    pg.fill('.dv-mkdlg [data-k=label]', 'Corticothérapie'); pg.fill('.dv-mkdlg [data-k=when]', '5 à 8 ans'); pg.click('.dv-mkdlg .ok'); pg.wait_for_timeout(400)
    pg.click('#devTrack [data-mkadd]'); pg.wait_for_timeout(300)
    pg.fill('.dv-mkdlg [data-k=label]', 'Arrêt'); pg.fill('.dv-mkdlg [data-k=when]', 'demain'); pg.click('.dv-mkdlg .ok'); pg.wait_for_timeout(300)
    bad = pg.evaluate("() => document.querySelector('.dv-mkdlg [data-k=when]').classList.contains('bad')")
    check(bad, '« quand » illisible : signalé, rien ajouté')
    pg.fill('.dv-mkdlg [data-k=when]', '11/2025'); pg.click('.dv-mkdlg .ok'); pg.wait_for_timeout(400)
    mk = pg.evaluate("""() => ({ n: SV.app.dossier.patient.clin.devMarks.length, onCurve: document.querySelectorAll('#devTrack svg.dv-chart [data-mk]').length,
      per: document.querySelectorAll('#devTrack svg.dv-chart .dv-mk.per').length, chips: document.querySelectorAll('#devTrack .dv-mkc').length,
      growth: document.querySelectorAll('#devAnthro svg.gr-chart [data-mk]').length })""")
    check(mk['n'] == 3 and mk['onCurve'] == 3 and mk['per'] == 1 and mk['chips'] == 3 and mk['growth'] >= 4, f'repères sur la courbe (trait, barre), en liste et sur les courbes de croissance {mk}')
    # glisser le trait « Premières crises » vers la droite
    r = pg.evaluate("""() => { const g = [...document.querySelectorAll('#devTrack svg.dv-chart .dv-mk')].find(e => !e.classList.contains('per') && /Premières/.test(e.textContent));
      const b = g.querySelector('.dv-mk-hit').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }""")
    pg.mouse.move(*r); pg.mouse.down(); pg.mouse.move(r[0] + 40, r[1], steps=5); pg.mouse.up(); pg.wait_for_timeout(500)
    age = pg.evaluate("() => SV.app.dossier.patient.clin.devMarks.find(m => /Premières/.test(m.label)).fromAge")
    check(age is not None and age > 37, f'repère glissé : âge déplacé (36 → {age} mois)')
    # modifier depuis la liste
    pg.click('#devTrack .dv-mkc:has-text("Corticothérapie") b >> nth=0'); pg.wait_for_timeout(300)
    pg.fill('.dv-mkdlg [data-k=when]', '5 a – 9 a'); pg.click('.dv-mkdlg .ok'); pg.wait_for_timeout(400)
    to = pg.evaluate("() => SV.app.dossier.patient.clin.devMarks.find(m => /Cortico/.test(m.label)).toAge")
    check(to == 108, f'période modifiée ({to} mois)')
    # retirer : corbeille
    pg.click('#devTrack .dv-mkc:has-text("Arrêt") [data-mkrm]'); pg.wait_for_timeout(400)
    rm = pg.evaluate("() => { const d = SV.app.dossier; return { n: d.patient.clin.devMarks.length, trash: d.trash.filter(t => t.kind === 'devMark').length }; }")
    check(rm == {'n': 2, 'trash': 1}, f'repère retiré, rangé dans la corbeille {rm}')
    rep = pg.evaluate("() => SV.app.reportDevelopment(SV.app.dossier)")
    check('dv-mk' in rep and 'à l’âge de son acquisition' in rep, 'compte rendu : repères sur la courbe, âge de développement à l’âge de l’acquisition')
    # Histoire de la maladie : traitements sans « fin », effet en sous-ligne
    pg.evaluate("""() => { const d = SV.app.dossier; SV.app.edit({}, () => { SV.Store.addAed(d, { date: '2018-11', text: 'Molécule A' });
      const a = SV.Store.addAed(d, { date: '2019-05', text: 'Molécule A + Molécule B + Molécule C' }); a.effect = 'efficace au début'; a.end = '2020-01'; });
      SV.app.go({ stage: 'dossier', view: 'maladie' }); }"""); pg.wait_for_timeout(1000)
    t = pg.evaluate("""() => { const t = document.getElementById('hxAed'); return { head: [...t.querySelectorAll('th')].map(h => h.textContent), end: t.querySelectorAll('[data-f=end]').length,
      eff: t.querySelectorAll('tr.aed-eff').length, add: t.querySelectorAll('[data-eff]').length, endShown: t.querySelectorAll('.aed-end').length,
      w: t.querySelector('tr.aed-row [data-f=text]').getBoundingClientRect().width }; }""")
    check('fin' not in t['head'] and t['end'] == 0, f'plus de colonne « fin » {t["head"]}')
    check(t['eff'] == 1 and t['add'] == 1 and t['endShown'] == 1, f'effet en sous-ligne seulement s’il existe, « + effet » ailleurs, fin déjà dite affichée {t}')
    pg.click('#hxAed [data-eff]'); pg.wait_for_timeout(300)
    foc = pg.evaluate("() => document.activeElement && document.activeElement.dataset.f")
    check(foc == 'effect', f'« + effet » ouvre la sous-ligne, curseur dedans ({foc})')
    pg.keyboard.type('inefficace'); pg.keyboard.press('Tab'); pg.wait_for_timeout(400)
    effs = pg.evaluate("() => SV.app.dossier.aedHistory.map(a => a.effect || '')")
    check('inefficace' in effs, f'effet enregistré {effs}')
    check(not errs, f'aucune erreur dans la console : {errs[:3]}')
    b.close()
print('ÉCHECS : ' + ', '.join(fails) if fails else 'tout est ok'); sys.exit(1 if fails else 0)
