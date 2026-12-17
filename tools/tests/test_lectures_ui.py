#!/usr/bin/env python3
"""Lectures de l'EEG de scalp (retours de l'auteur du 15 décembre, 2e lot ; Chromium headless, Playwright ; données
   synthétiques) : onglet Intercritique — période datée sur deux jours (une nuit), foyer créé et dessiné sur le 10-20 de la
   période, lecture en texte libre, période représentative (★) ; onglet Crises — type de crise, saisie rapide avec le stade de
   sommeil et le type, lecture de l'EEG critique en texte, carte du corps de crise ; onglet Synthèse — une carte par foyer et
   une fiche par type, sur les éléments représentatifs ; Vue d'ensemble en lecture seule ; regarder n'écrit rien.
   python3 tools/tests/test_lectures_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async () => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'LECTURES' }), ex = S.addExploration(d, { kind: 'phase1', start: '2021-05-03', end: '2021-05-07' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id }; }"""
SIG = "() => JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => (k === '_base' ? undefined : v))"
DT = """([id, v]) => { const t = document.getElementById(id); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE); pg.wait_for_timeout(1200)
    EX = "id => SV.Store.byId(SV.app.dossier.explorations, id)"
    go = lambda v: (pg.evaluate("a => SV.app.go({ stage: 'ex:' + a[0], view: a[1] })", [ids['ex'], v]), pg.wait_for_timeout(900))
    # ---------------------------------------------------------------- Intercritique : une nuit, sur deux jours
    go('inter')
    pg.click('#lecPer .lec-h [data-a=new]'); pg.wait_for_timeout(300)
    pg.evaluate(DT, ['pdDayTxt', '03/05/2021 22:00']); pg.evaluate(DT, ['pdEndTxt', '04/05/2021 07:00']); pg.select_option('#pdVig', 'S'); pg.click('.modal .ok'); pg.wait_for_timeout(700)
    pg.click('#lecPer .lec-h [data-a=new]'); pg.wait_for_timeout(300)
    pg.evaluate(DT, ['pdDayTxt', '05/05/2021 10:00']); pg.evaluate(DT, ['pdEndTxt', '05/05/2021 11:30']); pg.select_option('#pdVig', 'V'); pg.click('.modal .ok'); pg.wait_for_timeout(700)
    P = pg.evaluate("id => { const ex = SV.Store.byId(SV.app.dossier.explorations, id); return { p: ex.periods.map(x => [x.start, x.end, x.vig]), when: [...document.querySelectorAll('#lecPer .lec-row[data-p] .lec-when')].map(e => e.textContent) }; }", ids['ex'])
    check(P['p'] == [['2021-05-03T22:00', '2021-05-04T07:00', 'S'], ['2021-05-05T10:00', '2021-05-05T11:30', 'V']], f'deux périodes datées : une nuit sur deux jours, une matinée {P["p"]}')
    check(sorted(P['when']) == ['03/05 22:00 → 04/05 07:00', '05/05 10:00 → 11:30'], f'dates des périodes en clair {P["when"]}')
    # un foyer, dessiné dans la nuit
    pg.click('.lec-grps[data-kind=focus] .lec-grp-add'); pg.wait_for_timeout(300)
    pg.fill('.modal .lg-label', 'Pointes temporales G'); pg.select_option('.modal .lg-kind', 'spikes'); pg.click('.modal .ok'); pg.wait_for_timeout(700)
    night = pg.evaluate("id => SV.Store.byId(SV.app.dossier.explorations, id).periods.find(x => x.vig === 'S').id", ids['ex'])
    row = f"#lecPer .lec-row[data-p='{night}']"
    pg.click(row + ' [data-a=addmap]'); pg.wait_for_timeout(300)
    pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => /Pointes temporales G/.test(b.textContent)).click()"); pg.wait_for_timeout(300)
    CK = "([r, n]) => document.querySelector(r + ` .lec-map[data-m] .eh-el[data-el='${n}']`).dispatchEvent(new MouseEvent('click', { bubbles: true }))"
    pg.evaluate(CK, [row, 'T3']); pg.wait_for_timeout(200); pg.evaluate(CK, [row, 'T3']); pg.wait_for_timeout(200); pg.evaluate(CK, [row, 'F7']); pg.wait_for_timeout(200)
    pg.fill(row + ' .lec-text', 'Pointes temporales gauches abondantes au sommeil'); pg.press(row + ' .lec-text', 'Tab'); pg.wait_for_timeout(300)
    pg.click(row + ' [data-a=rep]'); pg.wait_for_timeout(500)
    f = pg.evaluate("([id, pid]) => { const ex = SV.Store.byId(SV.app.dossier.explorations, id), p = ex.periods.find(x => x.id === pid), F = ex.foci[0]; return { foci: ex.foci.map(x => [x.label, x.kind, /^#[0-9a-f]{6}$/i.test(x.color)]), map: p.foci[F.id], text: p.text, rep: p.rep, chip: !!document.querySelector('.lec-grps[data-kind=focus] .lec-grp'), star: (document.querySelector(`#lecPer .lec-row[data-p='${pid}'] [data-a=rep]`) || {}).textContent }; }", [ids['ex'], night])
    check(f['foci'] == [['Pointes temporales G', 'spikes', True]] and f['chip'], f'foyer créé : nom, sorte, couleur {f["foci"]}')
    check(f['map'] == {'T3': 2, 'F7': 1} and f['text'] == 'Pointes temporales gauches abondantes au sommeil', f'carte du foyer dans la nuit et lecture en texte {f["map"]}')
    check(f['rep'] is True and f['star'] == '★', 'la nuit est marquée représentative (★)')
    # ---------------------------------------------------------------- Crises : type, saisie rapide, lecture
    go('crises')
    pg.click('.lec-grps[data-kind=type] .lec-grp-add'); pg.wait_for_timeout(300)
    pg.fill('.modal .lg-label', 'Crises temporales'); pg.click('.modal .ok'); pg.wait_for_timeout(700)
    tid = pg.evaluate("id => SV.Store.byId(SV.app.dossier.explorations, id).szTypes[0].id", ids['ex'])
    pg.fill('.lec-quick .szq-t', 'J2 03:15'); pg.select_option('.lec-quick .szq-vig', 'sleep:N2'); pg.select_option('.lec-quick .szq-type', tid); pg.click('.lec-quick .szq-go'); pg.wait_for_timeout(800)
    pg.fill('.lec-quick .szq-t', 'J3 14:00'); pg.select_option('.lec-quick .szq-vig', 'wake'); pg.select_option('.lec-quick .szq-type', ''); pg.click('.lec-quick .szq-go'); pg.wait_for_timeout(800)
    Z = pg.evaluate("id => SV.Store.seizuresOfExploration(SV.app.dossier, id).map(z => [z.datetime, z.vigilance, z.stage || '', !!z.typeId])", ids['ex'])
    check(sorted(Z) == [['2021-05-04T03:15', 'sleep', 'N2', True], ['2021-05-05T14:00', 'wake', '', False]], f'saisie rapide : heure, stade de sommeil, type {Z}')
    z1 = pg.evaluate("id => SV.Store.seizuresOfExploration(SV.app.dossier, id).find(z => z.stage === 'N2').id", ids['ex'])
    zr = f".lec-row[data-sz='{z1}']"
    pg.fill(zr + ' .lec-text[data-k=readEeg]', 'Rythme thêta temporal gauche'); pg.press(zr + ' .lec-text[data-k=readEeg]', 'Tab'); pg.wait_for_timeout(300)
    pg.evaluate("([r]) => document.querySelector(r + \" .lec-map[data-m=body] .eh-el[data-el='T5']\").dispatchEvent(new MouseEvent('click', { bubbles: true }))", [zr]); pg.wait_for_timeout(300)
    cz = pg.evaluate("([z]) => { const sz = SV.Store.byId(SV.app.dossier.seizures, z); return { eeg: sz.readEeg, body: sz.scalp.body, vig: (document.querySelector(`.lec-row[data-sz='${z}'] .lec-vig`) || {}).value }; }", [z1])
    check(cz == {'eeg': 'Rythme thêta temporal gauche', 'body': {'T5': 1}, 'vig': 'sleep:N2'}, f'lecture de la crise : EEG critique en texte, corps de crise sur le 10-20, stade affiché {cz}')
    # ---------------------------------------------------------------- Synthèse : par foyer, par type
    go('synthese')
    sy = pg.evaluate("() => ({ inter: [...document.querySelectorAll('.syn2-col[data-c=inter] .syn2-type')].map(e => e.textContent.replace(/\\s+/g, ' ')), basis: (document.querySelector('.syn2-col[data-c=inter] .syn2-basis') || {}).textContent || '', sz: [...document.querySelectorAll('.syn2-col[data-c=sz] .syn2-type')].map(e => e.textContent.replace(/\\s+/g, ' ')) })")
    check(any('Pointes temporales G' in x and 'sommeil' in x for x in sy['inter']) and 'représentative' in sy['basis'], f'Synthèse de l’intercritique : une carte par foyer, sur la période représentative {sy["inter"]} · {sy["basis"]}')
    check(any('Crises temporales' in x and 'sommeil N2' in x for x in sy['sz']), f'Synthèse des crises : une fiche par type, avec la vigilance {sy["sz"]}')
    # ---------------------------------------------------------------- Vue d'ensemble, regarder n'écrit rien
    pg.evaluate("async () => { await SV.app.flushSave(); }"); pg.wait_for_timeout(300)
    s0 = pg.evaluate(SIG)
    go('apercu'); ov = pg.evaluate("() => ({ txt: (document.querySelector('.ovs') || {}).textContent || '', edit: document.querySelectorAll('.ovs input, .ovs select, .ovs textarea').length })")
    for v in ('crises', 'inter', 'synthese'): go(v)
    check('2 crises' in ov['txt'] and '2 périodes' in ov['txt'] and ov['edit'] == 0, f'Vue d’ensemble en lecture seule : comptes {ov}')
    check(pg.evaluate(SIG) == s0, 'regarder la Vue d’ensemble, les Crises, l’Intercritique et la Synthèse n’écrit rien')
    und = pg.evaluate("() => SV.Store.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length")
    check(und == 0, f'toutes les modifications sont déclarées ({und})')
    bad = [e for e in errs if 'favicon' not in e and 'ERR_FILE_NOT_FOUND' not in e]; check(not bad, f'aucune erreur de console {bad[:3]}')
    b.close()
print('\n' + ('OK lectures (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
