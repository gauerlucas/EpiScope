#!/usr/bin/env python3
"""Ligne v4 — écran « Diapositives » d'un staff (Chromium headless, Playwright ; données synthétiques) :
   la liste est la projection (numéros, chapitres, état), la page choisie est montrée par le vrai diaporama réduit,
   ordre par flèches et par glisser-déposer, pages masquées, page libre, commentaire, « À vérifier avant le staff »,
   squelette du service enregistré puis repris, « Présenter » et retour ; regarder n'écrit rien.
   python3 tools/tests/test_deck_bench_ui.py   (après python3 tools/build.py)"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
MAKE = """async () => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'DIAPOS' }); d.patient.clin.epilepsyHistory = 'Crises depuis l’âge de 4 ans.';
  const ex = S.addExploration(d, { kind: 'phase1', start: '2025-01-10' });
  S.addSeizure(d, ex.id, { datetime: '2025-01-11', label: 'Crise 1', events: [{ id: 1, sign_id: 'aura_epigastric', t: 0, dt: 1, dur: 10, conf: 1 }] });
  S.addExam(d, { kind: 'neuropsy', date: '2025-01-05', title: 'Bilan synthétique', conclusion: 'Pas de difficulté franche.' });
  const m = S.addMeeting(d, { date: '2025-02-01', kind: 'post_phase1', explorationId: ex.id }), m2 = S.addMeeting(d, { date: '2025-06-01', kind: 'post_phase1', explorationId: ex.id }); m2.conclusion = 'À revoir.';
  await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); SV.app.go({ stage: 'meet:' + m.id, view: 'diapos' }); return { m: m.id, m2: m2.id }; }"""
ROWS = "() => [...document.querySelectorAll('.dkb-row')].map(r => ({ k: r.dataset.k, n: r.querySelector('.dkb-pick b').textContent, t: r.querySelector('.dkb-pick').textContent.trim(), st: r.querySelector('.dkb-st').textContent, off: r.classList.contains('off'), sel: r.classList.contains('sel') }))"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1700, 'height': 950}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate(MAKE); pg.wait_for_timeout(2500)
    tabs = pg.evaluate("() => [...document.querySelectorAll('.sb-tabs button')].map(b => b.textContent)")
    R = pg.evaluate(ROWS)
    check(tabs == ['Préparer', 'Diapositives'] and len(R) >= 4 and [r['n'] for r in R] == [str(i + 1) for i in range(len(R))] and sum(r['sel'] for r in R) == 1, f'staff : onglets {tabs} ; la liste est la projection ({len(R)} pages numérotées dans l’ordre)')
    concl = next((r for r in R if r['k'] == 'concl'), None)
    check(concl is not None and concl['st'] == 'à rédiger' and all(r['st'] == 'prête' for r in R if r['k'] != 'concl'), f'état de chaque page : la conclusion, vide, est « à rédiger » ({concl and concl["st"]})')
    em = pg.evaluate("() => { const el = document.getElementById('presentation'), st = document.getElementById('dkbStage').getBoundingClientRect(), r = el.getBoundingClientRect(); return { open: !el.hidden, embed: el.classList.contains('embed'), in: r.left >= st.left - 2 && r.right <= st.right + 2 && r.top >= st.top - 2 && r.bottom <= st.bottom + 2, t: el.querySelector('.pr-t').textContent, foot: getComputedStyle(el.querySelector('.pr-foot')).display, presenting: document.body.classList.contains('presenting') }; }")
    check(em['open'] and em['embed'] and em['in'] and em['t'] == R[0]['t'].split(' ', 1)[1] and em['foot'] == 'none' and not em['presenting'], f'au centre, la page choisie par le vrai diaporama, réduit dans sa colonne (« {em["t"]} »)')
    # regarder n'écrit rien : choisir une autre page ne change pas le dossier
    pg.evaluate("() => { SV.Store.editDev(true); window.__rec = () => JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => k === '_base' || k === 'revision' || k === 'updated' ? undefined : v); window.__rec0 = window.__rec(); }")
    pg.click('.dkb-row:nth-of-type(3) .dkb-pick'); pg.wait_for_timeout(900);
    ro = pg.evaluate("() => ({ same: window.__rec0 === window.__rec(), und: SV.Store.undeclaredEdits().length })")
    check(ro['same'] and ro['und'] == 0, f'ouvrir l’écran et choisir une page n’écrit rien dans le dossier {ro}')
    R2 = pg.evaluate(ROWS); sel = next(r for r in R2 if r['sel'])
    check(sel['k'] == R[2]['k'] and pg.evaluate("() => document.querySelector('#presentation .pr-t').textContent") == sel['t'].split(' ', 1)[1] and pg.evaluate("() => document.getElementById('dkbTitle').value") == sel['t'].split(' ', 1)[1], f'clic sur une ligne : la page 3 est montrée, son titre est à droite (« {sel["t"]} »)')
    # masquer : sort de la numérotation
    pg.click('.dkb-row.sel .dk-eye'); pg.wait_for_timeout(700); R3 = pg.evaluate(ROWS); h = next(r for r in R3 if r['k'] == sel['k'])
    check(h['off'] and h['n'] == '—' and h['st'] == 'masquée' and [r['n'] for r in R3 if not r['off']] == [str(i + 1) for i in range(len(R3) - 1)] and pg.evaluate("() => document.getElementById('presentation').hidden"), 'page masquée : « — », les suivantes sont renumérotées, plus de projection au centre')
    pg.click('.dkb-row.sel .dk-eye'); pg.wait_for_timeout(700)
    # lot 3k : blocs d'une page — décocher un bloc le retire de la projection, la donnée reste au dossier
    pg.wait_for_timeout(1800)
    bl = pg.evaluate("""async () => { const A = SV.app, boxes = [...document.querySelectorAll('#dkbBlocks input[data-b]')]; if (!boxes.length) return { n: 0 };
      const key = boxes[0].dataset.b, vis0 = A.deckBlocks().filter(b => getComputedStyle(b.el).display !== 'none').length; boxes[0].click(); await new Promise(r => setTimeout(r, 400));
      const m = A.dossier.meetings.find(x => x.id === A.ui.meetingId), it = Object.values(m.deck.items).find(x => x.blocks), vis1 = A.deckBlocks().filter(b => getComputedStyle(b.el).display !== 'none').length, stored = !!(it && it.blocks && it.blocks[key] && it.blocks[key].hidden);
      document.querySelector('#dkbBlocks input[data-b]').click(); await new Promise(r => setTimeout(r, 400)); const vis2 = A.deckBlocks().filter(b => getComputedStyle(b.el).display !== 'none').length;
      return { n: boxes.length, key, vis0, vis1, vis2, stored, cleared: !Object.values(m.deck.items).some(x => x.blocks) }; }""")
    check(bl['n'] >= 1 and bl['vis1'] == bl['vis0'] - 1 and bl['stored'] and bl['vis2'] == bl['vis0'] and bl['cleared'], f'blocs de la page listés à droite ; un bloc décoché sort de la projection, recoché il revient {bl}')
    mv = pg.evaluate("""async () => { const A = SV.app, sleep = ms => new Promise(r => setTimeout(r, ms)), m = A.dossier.meetings.find(x => x.id === A.ui.meetingId), keys = () => A.deckBlocks().map(b => b.key), bt = document.querySelector('#dkbBlocks button[data-mv="1"]:not([disabled])'); if (!bt) return { none: true };
      const k0 = keys(), moved = bt.dataset.b; bt.click(); await sleep(400); const k1 = keys(), it = Object.values(m.deck.items).find(x => x.blockOrder), up = document.querySelector('#dkbBlocks button[data-mv="-1"][data-b="' + CSS.escape(moved) + '"]');
      const P = A._pres, i = P.i; A.presentShow(i); await sleep(900); const k2 = keys(); if (up) { up.click(); await sleep(300); } const k3 = keys(); for (const x of Object.values(m.deck.items)) delete x.blockOrder; A.deckSave(m, 'essai'); A.presentShow(i); await sleep(600);
      return { n: k0.length, changed: k0.join('|') !== k1.join('|'), same: k0.slice().sort().join('|') === k1.slice().sort().join('|'), down: k1.indexOf(moved) === k0.indexOf(moved) + 1, stored: !!it, kept: k2.join('|') === k1.join('|'), back: k3.join('|') === k0.join('|') }; }""")
    check(mv.get('none') or (mv['changed'] and mv['same'] and mv['down'] and mv['stored'] and mv['kept'] and mv['back']), f'un bloc descendu d’un rang parmi ses voisins : l’ordre est gardé quand la page est remontrée ; remonté, il revient {mv}')
    # lot 3 (fin) : un bloc montré dans une autre page — masqué dans la sienne, rendu par elle et posé dans la page d'arrivée
    gx = pg.evaluate("""async () => { const A = SV.app, sleep = ms => new Promise(r => setTimeout(r, ms)), m = A.dossier.meetings.find(x => x.id === A.ui.meetingId), P = A._pres, i0 = P.i, src = P.slides[i0];
      const B = A.deckBlocks().filter(b => !b.el.querySelector('canvas, video')); if (!B.length) return { none: true }; const b = B[0], dst = P.slides.find((x, i) => i !== i0 && x.deckKey && x.kind !== 'media' && typeof x.render === 'function'); if (!dst) return { none: true };
      const btn = !!document.querySelector('#dkbBlocks button[data-to]'), n0 = A.deckBlocks().filter(x => getComputedStyle(x.el).display !== 'none').length;
      A.deckBlockMove(m, src.deckKey, b.key, dst.deckKey); A.deckBlocksApply(); await sleep(300); const n1 = A.deckBlocks().filter(x => getComputedStyle(x.el).display !== 'none').length, I = m.deck.items[src.deckKey], J = m.deck.items[dst.deckKey], to1 = !!(I.blocks && I.blocks[b.key] && I.blocks[b.key].to === dst.deckKey), guest1 = !!(J && J.guests && J.guests.length === 1);
      await A.presentShow(P.slides.indexOf(dst)); await sleep(2200); const guests = [...document.querySelectorAll('#presentation .pr-body .blk-guest')], txt = guests[0] ? guests[0].textContent.replace(/\\s+/g, ' ').slice(0, 40) : '', listed = A.deckBlocks().some(x => x.el.classList.contains('blk-guest'));
      A.deckBlockMove(m, src.deckKey, b.key, null); A.deckBlocksApply(); await sleep(300); const left = document.querySelectorAll('#presentation .pr-body .blk-guest').length, clean = !(m.deck.items[dst.deckKey] || {}).guests && !((m.deck.items[src.deckKey] || {}).blocks);
      await A.presentShow(i0); await sleep(900); const n2 = A.deckBlocks().filter(x => getComputedStyle(x.el).display !== 'none').length;
      return { btn, n0, n1, n2, to: to1, guest: guest1, shown: guests.length, label: b.label.slice(0, 20), txt, listed, left, clean }; }""")
    check(gx.get('none') or (gx['btn'] and gx['n1'] == gx['n0'] - 1 and gx['to'] and gx['guest'] and gx['shown'] == 1 and not gx['listed'] and gx['left'] == 0 and gx['clean'] and gx['n2'] == gx['n0']), f'un bloc montré dans une autre page : masqué dans la sienne, rendu dans l’autre ; ramené, tout revient {gx}')
    # ordre : flèche, puis glisser-déposer
    pg.click('.dkb-row.sel .dk-up'); pg.wait_for_timeout(700); R4 = pg.evaluate(ROWS)
    check([r['k'] for r in R4][:3] == [R[0]['k'], R[2]['k'], R[1]['k']], f'« ↑ » : la page monte d’un rang {[r["k"] for r in R4][:3]}')
    pg.evaluate("() => { const rows = [...document.querySelectorAll('.dkb-row')], a = rows[rows.length - 1], z = rows[0], dt = new DataTransfer(); a.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); z.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }"); pg.wait_for_timeout(800); R5 = pg.evaluate(ROWS)
    check(R5[0]['k'] == R4[-1]['k'] and len(R5) == len(R4), f'glisser la dernière ligne sur la première : elle prend sa place ({R5[0]["k"]})')
    # page libre, commentaire
    pg.click('.dkb [data-a=free]'); pg.wait_for_timeout(500); pg.fill('.dk-ft', 'Questions pour le staff'); pg.fill('.dk-fx', '- latéralisation'); pg.click('.dk-ok'); pg.wait_for_timeout(900); R6 = pg.evaluate(ROWS)
    fr = next((r for r in R6 if 'Questions pour le staff' in r['t']), None)
    check(fr is not None and fr['sel'] and fr['st'] == 'prête' and len(R6) == len(R5) + 1, 'page libre ajoutée après la page choisie, montrée au centre')
    pg.fill('#dkbNote', 'Demander l’avis du neurochirurgien.'); pg.click('.dkb [data-a=note]'); pg.wait_for_timeout(600)
    check('Demander l’avis du neurochirurgien.' in pg.evaluate("() => document.querySelector('.dkb-side').textContent") and pg.evaluate("() => SV.app.dossier.staffNotes.length") == 1, 'commentaire de staff ajouté sur la page (la donnée du dossier n’est pas modifiée)')
    # à vérifier avant le staff
    ck = pg.evaluate("() => ({ n: document.querySelectorAll('.dkb-chk li').length, b: document.querySelector('.dkb [data-a=checks]').textContent, t: (document.querySelector('.dkb-chk') || {}).textContent || '' })")
    check(ck['n'] >= 1 and 'Conclusion' in ck['t'] and '(' + str(ck['n']) + ')' in ck['b'], f'« À vérifier avant le staff » : la conclusion à rédiger y figure ({ck["b"]})')
    pg.click('.dkb-chk li.go'); pg.wait_for_timeout(700)
    check(pg.evaluate(ROWS) and next(r for r in pg.evaluate(ROWS) if r['sel'])['k'] == 'concl', 'un clic sur la ligne à vérifier ouvre la page concernée')
    # lot 3 : pages attendues absentes, avec ce qui manque pour qu'elles existent
    ms = pg.evaluate("""async () => { const A = SV.app, m = A.dossier.meetings.find(x => x.id === A.ui.meetingId), M = await A.deckMissing(m); await new Promise(r => setTimeout(r, 300));
      return { want: M.map(x => x.family), rows: [...document.querySelectorAll('#dkbMiss .dkb-mrow')].map(r => r.dataset.f), txt: (document.querySelector('#dkbMiss') || {}).textContent || '', needs: M.every(x => x.need && x.title) }; }""")
    check(ms['rows'] == ms['want'] and ms['needs'] and (not ms['want'] or 'faute de données' in ms['txt']), f'pages attendues absentes : {len(ms["want"])} listée(s) avec ce qu’il manque {ms["want"]}')
    # squelette du service : enregistré d'ici, repris dans un autre staff du même type
    pg.click('.dkb-row[data-k="x:np"] .dk-eye'); pg.wait_for_timeout(700)
    order1 = [r['k'] for r in pg.evaluate(ROWS)]; hid1 = [r['k'] for r in pg.evaluate(ROWS) if r['off']]
    pg.click('.dkb [data-a=saveskel]'); pg.wait_for_timeout(700)
    sk = pg.evaluate("async () => { const st = await SV.Library.settings(); return (st.staffSkeletons || {}).post_phase1 || null; }")
    check(sk is not None and sk['order'][0] == order1[0].split(':')[0] and sk['hidden'] == ['x'] and hid1 == ['x:np'], f'« Enregistrer comme modèle… » : ordre des familles et pages masquées rangés dans les réglages de la bibliothèque {sk and sk["hidden"]}')
    pg.evaluate("id => SV.app.go({ stage: 'meet:' + id, view: 'diapos' })", ids['m2']); pg.wait_for_timeout(1500); Q0 = pg.evaluate(ROWS)
    pg.click('.dkb [data-a=skel]'); pg.wait_for_timeout(1000); Q1 = pg.evaluate(ROWS)
    gen = [k for k in order1 if not k.startswith('c:')]
    check([r['k'] for r in Q1] == gen and [r['k'] for r in Q1 if r['off']] == hid1 and [r['k'] for r in Q0] != gen, f'autre staff du même type › « Revenir au squelette » : même ordre, mêmes pages masquées {[r["k"] for r in Q1][:4]}')
    # Présenter, puis retour à cet écran
    pg.click('.dkb [data-a=present]'); pg.wait_for_timeout(1500)
    full = pg.evaluate("() => { const el = document.getElementById('presentation'); return { open: !el.hidden, embed: el.classList.contains('embed'), w: Math.round(el.getBoundingClientRect().width), presenting: document.body.classList.contains('presenting') }; }")
    pg.keyboard.press('Escape'); pg.wait_for_timeout(1500)
    back = pg.evaluate("() => ({ view: SV.app.loc.view, bench: !!document.querySelector('.dkb'), embed: document.getElementById('presentation').classList.contains('embed') })")
    check(full['open'] and not full['embed'] and full['w'] == 1700 and full['presenting'] and back['view'] == 'diapos' and back['bench'] and back['embed'], f'« ▶ Présenter » : plein écran ; Échap revient à l’écran des diapositives {back}')
    # quitter l'écran : le diaporama réduit se ferme
    pg.evaluate("() => SV.app.go({ stage: 'dossier' })"); pg.wait_for_timeout(900)
    check(pg.evaluate("() => document.getElementById('presentation').hidden && !SV.app._pres"), 'en quittant l’écran, le diaporama réduit est fermé')
    # retour de l'auteur (4 décembre) : à toute largeur, les onglets de l'étape gardent leur ligne sous le parcours (comme ceux du Dossier)
    pg.set_viewport_size({'width': 2600, 'height': 1000}); pg.evaluate("id => SV.app.go({ stage: 'meet:' + id, view: 'preparer' })", ids['m']); pg.wait_for_timeout(900)
    w = pg.evaluate("() => { const sb = document.getElementById('subbar').getBoundingClientRect(), tr = document.querySelector('.tb-row').getBoundingClientRect(); return { one: document.body.classList.contains('onerow'), below: sb.top >= tr.bottom - 1, tabs: document.querySelectorAll('#subbar .sb-tabs button').length, left: Math.round(sb.left) }; }")
    pg.set_viewport_size({'width': 1500, 'height': 950}); pg.wait_for_timeout(500)
    check(not w['one'] and w['below'] and w['tabs'] == 2, f'2600 px : onglets de l’étape sur leur ligne, sous le parcours {w}')
    check(not errs, f'aucune erreur de console {errs[:3]}')
    b.close()
print('\n' + ('OK écran « Diapositives » (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
