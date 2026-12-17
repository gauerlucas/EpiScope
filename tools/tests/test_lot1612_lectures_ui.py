#!/usr/bin/env python3
"""Retours de l'auteur du 16 décembre, lectures et synthèse (Chromium headless, Playwright ; données synthétiques) :
   ★ « représentative » d'une capture posé depuis l'onglet Intercritique, l'onglet Crises (pastille et galerie) et la fenêtre
   de la capture, propre à l'exploration ; plus de détour « Toutes les captures » ; crise d'un type déjà défini préremplie
   (« Idem crise du … ») ; Synthèse sans les cartes 10-20 reliquats (sauf dossier d'avant les foyers) ; « proposer » pioche
   dans les lectures retenues ; plus de « Aucune crise saisie » quand des crises existent ; regarder n'écrit rien.
   python3 tools/tests/test_lot1612_lectures_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async () => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'LOT1612' });
  const A = S.addExploration(d, { kind: 'phase1', start: '2021-05-03', end: '2021-05-07' }),
    B = S.addExploration(d, { kind: 'phase1', start: '2022-02-01', end: '2022-02-04' });
  S.normalize(d);
  const f = S.addFocus(A, { kind: 'spikes', label: 'Foyer synthétique' }),
    p = S.addPeriod(d, A, { start: '2021-05-04T10:00', end: '2021-05-04T11:00', vig: 'V' });
  S.periodFocusCycle(p, f.id, 'C4'); S.periodFocusCycle(p, f.id, 'C4'); p.text = 'Lecture synthétique de la période'; p.rep = true;
  const T = S.addSzType(A, { label: 'Type synthétique' }),
    z1 = S.addSeizure(d, A.id, { datetime: '2021-05-04T17:55' }),
    z2 = S.addSeizure(d, A.id, { datetime: '2021-05-05T08:20' });
  z1.typeId = T.id; S.scalpOnsetCycle(z1, 'P4'); S.seizureMapCycle(z1, 'body', 'O2');
  z1.readSemio = 'Sémiologie synthétique'; z1.readEeg = 'Décharge synthétique';
  A.eeg.map.spikesW = { F7: 3 };
  B.eeg.map.spikesW = { T5: 2 };
  const gi = S.addGalleryItem(d, { explorationId: A.id, kind: 'interictal', title: 'Capture inter synthétique', periodId: p.id }),
    gc = S.addGalleryItem(d, { explorationId: A.id, kind: 'ictal', title: 'Capture critique synthétique', seizureId: z1.id }),
    gb = S.addGalleryItem(d, { explorationId: B.id, kind: 'interictal', title: 'Capture de B' });
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true });
  return { A: A.id, B: B.id, z1: z1.id, z2: z2.id, T: T.id, gi: gi.id, gc: gc.id, gb: gb.id }; }"""
SIG = "() => JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => (k === '_base' ? undefined : v))"
G = "id => !!SV.Store.byId(SV.app.dossier.gallery, id).keep"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); pg.evaluate('() => SV.Store.editDev(true)')
    ids = pg.evaluate(MAKE); pg.wait_for_timeout(1200)
    go = lambda ex, v: (pg.evaluate("a => SV.app.go({ stage: 'ex:' + a[0], view: a[1] })", [ex, v]), pg.wait_for_timeout(900))
    # ---------------------------------------------------------------- Intercritique : ★ sur la vignette de la galerie
    go(ids['A'], 'inter')
    k = f"#lecGal .gal-item[data-gid='{ids['gi']}'] .gal-keep"
    check(pg.locator(k).count() == 1, 'onglet Intercritique : la vignette porte son ★')
    pg.click(k); pg.wait_for_timeout(400)
    check(pg.evaluate(G, ids['gi']), '★ posé depuis l’onglet Intercritique')
    check(pg.evaluate("s => document.querySelector(s).classList.contains('on')", k), 'le ★ s’allume')
    # ---------------------------------------------------------------- Crises : ★ de la pastille, galerie des captures critiques
    go(ids['A'], 'crises')
    zr = f".lec-row[data-sz='{ids['z1']}']"
    ck = zr + f" .lec-capk[data-g='{ids['gc']}']"
    check(pg.locator(ck).count() == 1 and pg.locator('#lecGalSz .gal-item').count() == 1, 'onglet Crises : ★ sur la pastille de la capture et galerie « Captures critiques »')
    pg.click(ck); pg.wait_for_timeout(400)
    check(pg.evaluate(G, ids['gc']) and pg.locator(ck).inner_text() == '★', '★ posé depuis la pastille de la crise')
    # fenêtre de la capture : ★ « représentative »
    pg.click(zr + f" .lec-cap[data-g='{ids['gc']}']"); pg.wait_for_timeout(600)
    kb = '.gal-modal [data-a=keep]'
    check(pg.locator(kb).count() == 1 and 'représentative' in pg.locator(kb).inner_text(), 'la fenêtre de la capture a son bouton ★ représentative')
    pg.click(kb); pg.wait_for_timeout(300)
    check(not pg.evaluate(G, ids['gc']), '★ retiré depuis la fenêtre de la capture')
    pg.click(kb); pg.wait_for_timeout(300)
    check(pg.evaluate(G, ids['gc']), '★ remis depuis la fenêtre de la capture')
    pg.click('.gal-modal .close'); pg.wait_for_timeout(400)
    # crise d'un type déjà défini : préremplie
    z2r = f".lec-row[data-sz='{ids['z2']}']"
    pg.select_option(z2r + ' .lec-type', ids['T']); pg.wait_for_timeout(700)
    z2 = pg.evaluate("id => { const z = SV.Store.byId(SV.app.dossier.seizures, id); return { s: z.readSemio, e: z.readEeg, on: z.scalp.onset, body: z.scalp.body }; }", ids['z2'])
    check(z2['s'] == 'Idem crise du 04/05 à 17h55' and z2['e'] == 'Idem crise du 04/05 à 17h55', f'textes vides : « Idem crise du 04/05 à 17h55 » {z2}')
    check(z2['on'] == {'P4': 'onset'} and z2['body'] == {'O2': 1}, f'cartes du début et du corps reprises de la première crise du type {z2}')
    t = pg.evaluate("s => (document.querySelector(s + ' .lec-text[data-k=readSemio]') || {}).value", z2r)
    check(t == 'Idem crise du 04/05 à 17h55', 'le texte repris est affiché')
    # ---------------------------------------------------------------- Synthèse
    go(ids['A'], 'synthese')
    sy = pg.evaluate("""() => ({ maps: document.querySelectorAll('.syn2 .eeg-mapcard').length, all: !!document.querySelector('.syn-kept [data-a=all]'),
      kept: document.querySelectorAll('.syn-kept .gal-item').length, none: /Aucune crise saisie/.test((document.getElementById('scr-view') || document.body).textContent),
      tomap: !!document.querySelector('[data-a=tomap], [data-a=tofoci], [data-a=fromper]'), head: (document.querySelector('.view-head .muted') || {}).textContent || '' })""")
    check(sy['maps'] == 0 and not sy['tomap'], f'plus de cartes 10-20 reliquats ni de boutons « → cartes » dans la Synthèse {sy}')
    check(not sy['all'] and sy['kept'] == 2, f'captures retenues : les deux ★ de la phase, sans « Toutes les captures » {sy}')
    check(not sy['none'] and 'aucune avec des signes pointés' in sy['head'], f'plus de « Aucune crise saisie » quand il y a des crises {sy["head"]}')
    # « proposer » : pioche dans les lectures retenues
    pg.click(".syn2 [data-c=inter] [data-sug=interictal]"); pg.wait_for_timeout(400)
    items = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent)")
    check(any('Foyer synthétique' in x for x in items) and any('Lecture synthétique de la période' in x for x in items), f'« proposer » de l’intercritique : phrase par foyer et lecture de la période retenue {items}')
    check(not any('F7' in x for x in items), 'la carte d’avant (F7) n’entre plus dans la proposition')
    pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => /Lecture synthétique de la période/.test(b.textContent)).click()"); pg.wait_for_timeout(400)
    v = pg.evaluate("() => SV.Store.byId(SV.app.dossier.explorations, SV.app.currentStage().obj.id).eeg.interictal")
    check(v == 'Lecture synthétique de la période', f'le texte de la période est repris dans la rubrique {v!r}')
    pg.click(".syn2 [data-c=sz] [data-sug=ictal]"); pg.wait_for_timeout(400)
    items = pg.evaluate("() => [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent)")
    check(any('Type synthétique' in x and 'début' in x for x in items) and any('Décharge synthétique' in x for x in items) and not any(x.count('Idem') for x in items), f'« proposer » de l’EEG critique : une phrase par type, les lectures des crises (sans les renvois « Idem ») {items}')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    # B : ★ de A absent ; carte d'avant gardée (aucun foyer)
    go(ids['B'], 'synthese')
    sb = pg.evaluate("() => ({ kept: document.querySelectorAll('.syn-kept .gal-item').length, maps: [...document.querySelectorAll('.syn2 .eeg-mapcard figure[data-cat]')].map(f => f.dataset.cat) })")
    check(sb['kept'] == 0, f'la synthèse de l’autre phase ne reprend pas les ★ de la première {sb}')
    check('spikesW' in sb['maps'], f'dossier d’avant les foyers : sa carte 10-20 reste visible et modifiable {sb}')
    # ---------------------------------------------------------------- regarder n'écrit rien
    pg.evaluate("async () => { await SV.app.flushSave(); }"); pg.wait_for_timeout(300)
    s0 = pg.evaluate(SIG)
    for ex in ('A', 'B'):
        for v in ('crises', 'inter', 'synthese'): go(ids[ex], v)
    check(pg.evaluate(SIG) == s0, 'regarder les Crises, l’Intercritique et la Synthèse n’écrit rien')
    und = pg.evaluate("() => SV.Store.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length")
    check(und == 0, f'toutes les modifications sont déclarées ({und})')
    bad = [e for e in errs if 'favicon' not in e and 'ERR_FILE_NOT_FOUND' not in e]; check(not bad, f'aucune erreur de console {bad[:3]}')
    b.close()
print('\n' + (f'{len(fails)} échec(s)' if fails else 'tout est passé'))
sys.exit(1 if fails else 0)
