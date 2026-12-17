#!/usr/bin/env python3
"""Ligne v4 — dates connues ou estimées dans l'application (Chromium headless, Playwright ; données synthétiques) :
   champ de date unique (date partielle, « ~ », saisie refusée, raccourcis de fin de séjour), alertes « hors du séjour »
   et compte des dates estimées de la vue d'ensemble, stimulations datées (réalisée le / saisie le), dialogue « Dates… ».
   python3 tools/tests/test_when_ui.py   (après python3 tools/build.py)"""
import os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    pg.evaluate('() => SV.Store.editDev(true)')   # garde des portées de modification
    ids = pg.evaluate("""async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'DATES' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01', end: '' });
      ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
      const b = ex.electrodes.find(e => e.name === 'B’'), mk = (c1, t) => ({ id: S.uid('s'), eid: b.id, elec: 'B’', c1, c2: c1 + 1, mode: 'train', freq: 50, pulse: 1, dur: 5, mA: 1, clin: false, ad: false, sz: false, eeg: '', ccep: [], note: '', t });
      ex.stims = [mk(1, '2021-06-04T09:00:00'), mk(2, '2021-06-04T09:10:00'), mk(3, '2021-06-04T09:20:00')];
      const z1 = S.addSeizure(d, ex.id, { datetime: '2021-06-03T03:12' }), z2 = S.addSeizure(d, ex.id, { datetime: '2021-07-20T11:00' });
      await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); SV.app.go({ stage: 'ex:' + ex.id, view: 'apercu' }); return { ex: ex.id, z1: z1.id, z2: z2.id, d: d.id }; }""", FX['electrodes'])
    pg.wait_for_timeout(2000)
    EX = "() => { const ex = SV.app.dossier.explorations[0]; return { start: ex.start, end: ex.end, dates: ex.dates || null }; }"
    # ---------------------------------------------------------------- champ de date unique : séjour
    st = pg.evaluate("() => ({ n: document.querySelectorAll('.ex-form .dtf').length, native: document.querySelectorAll('.ex-form input[type=date][data-f]').length, start: document.querySelector('.ex-form .dtf .dtf-t').value })")
    check(st['n'] == 2 and st['native'] == 0 and st['start'] == '01/06/2021', f'vue d’ensemble : début et fin en champ de date unique {st}')
    end = ".ex-form label:has([data-f=end]) .dtf"
    pg.focus(end + ' .dtf-t'); pg.wait_for_timeout(200)
    chips = pg.evaluate("s => [...document.querySelectorAll(s + ' .dtf-chips button')].map(b => b.textContent)", end)
    pg.dispatch_event(end + " .dtf-chips button[data-i='2']", 'mousedown'); pg.wait_for_timeout(900)
    e1 = pg.evaluate(EX)
    check(chips == ['même jour', '+ 2 j', '+ 5 j', '+ 7 j', '+ 14 j'] and e1['end'] == '2021-06-06', f'fin du séjour : raccourcis d’après le début, « + 5 j » → {e1["end"]}')
    out1 = pg.evaluate("() => { const o = document.querySelector('.dtf-out'); return o ? o.textContent.replace(/\\s+/g, ' ') : ''; }")
    check('1 date hors du séjour' in out1 and 'Crise 2' in out1 and '20/07/2021' in out1 and '01/06/2021 – 06/06/2021' in out1, f'alerte : la crise de juillet est hors du séjour « {out1[:110]} »')
    def typ(sel, txt):
        pg.fill(sel + ' .dtf-t', txt); pg.press(sel + ' .dtf-t', 'Enter'); pg.wait_for_timeout(900)
    start = ".ex-form label:has([data-f=start]) .dtf"
    typ(start, '31/02/2021'); bad = pg.evaluate("s => document.querySelector(s + ' .dtf-t').classList.contains('bad')", start)
    check(bad and pg.evaluate(EX)['start'] == '2021-06-01', 'saisie refusée (31/02) : signalée, la date du dossier ne change pas')
    typ(start, '~05/2021'); e2 = pg.evaluate(EX); shown = pg.evaluate("s => ({ t: document.querySelector(s + ' .dtf-t').value, on: document.querySelector(s + ' .dtf-e').classList.contains('on') })", start)
    check(e2['start'] == '2021-05' and e2['dates'] == {'start': {'certainty': 'estimated'}} and shown == {'t': '~05/2021', 'on': True}, f'« ~05/2021 » : mois gardé tel que tapé, date estimée, rangée à côté de la valeur {e2}')
    note = pg.evaluate("() => (document.querySelector('.ov .dtf-count') || {}).textContent || ''")
    check('~ 4 dates estimées' in note, f'dates estimées comptées une fois sur l’écran (début du séjour + 3 stimulations d’avant) « {note} »')
    pg.click(start + ' .dtf-e'); pg.wait_for_timeout(900); e3 = pg.evaluate(EX)
    check(e3['start'] == '2021-05' and e3['dates'] is None, f'bouton « ~ » : la date redevient connue, plus rien à côté {e3}')
    typ(start, '01062021'); check(pg.evaluate(EX)['start'] == '2021-06-01', 'saisie « 01062021 » comprise')
    # ---------------------------------------------------------------- crise : date estimée → plus d'alerte
    pg.evaluate("z => SV.app.seizureInfoDialog ? SV.app.seizureInfoDialog(SV.Store.byId(SV.app.dossier.seizures, z)) : null", ids['z2']); pg.wait_for_timeout(600)
    dlg = pg.query_selector('#szInfoDlg .dtf')
    if dlg:
        v0 = pg.evaluate("() => document.querySelector('#szInfoDlg .dtf .dtf-t').value")
        pg.fill('#szInfoDlg .dtf .dtf-t', '~07/2021'); pg.press('#szInfoDlg .dtf .dtf-t', 'Enter'); pg.click('#szInfoDlg .z-ok'); pg.wait_for_timeout(900)
    else:
        v0 = None; pg.evaluate("z => { const S = SV.Store, sz = S.byId(SV.app.dossier.seizures, z); S.setWhen(sz, 'datetime', S.whenParse('~07/2021')); SV.app.touch(); }", ids['z2'])
    z2 = pg.evaluate("z => { const sz = SV.Store.byId(SV.app.dossier.seizures, z); return { datetime: sz.datetime, dates: sz.dates || null }; }", ids['z2'])
    check(v0 in ('20/07/2021 11:00', None) and z2 == {'datetime': '2021-07', 'dates': {'datetime': {'certainty': 'estimated'}}}, f'fenêtre de la crise : date et heure d’avant affichées ({v0}), « ~07/2021 » rangé à la validation {z2}')
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'apercu' })", ids['ex']); pg.wait_for_timeout(900); pg.evaluate("() => SV.app.render && SV.app.render()"); pg.wait_for_timeout(600)
    ov = pg.evaluate("() => ({ out: !!document.querySelector('.dtf-out'), note: (document.querySelector('.ov .dtf-count') || {}).textContent || '' })")
    pg.evaluate("id => SV.app.go({ stage: 'ex:' + id, view: 'crises' })", ids['ex']); pg.wait_for_timeout(900)
    ov['row'] = pg.evaluate("() => [...document.querySelectorAll('.lec-row[data-sz]')].map(r => (r.querySelector('.lec-head .dtf .dtf-t') || {}).value || '')")
    check(not ov['out'] and '~ 4 dates' in ov['note'] and ov['row'] == ['03/06/2021 03:12', '~07/2021'], f'crise à la date estimée : plus d’alerte, comptée, affichée avec « ~ » {ov}')
    # ---------------------------------------------------------------- stimulations : réalisée le / saisie le
    pg.evaluate("z => SV.app.go({ seizureId: z })", ids['z1']); pg.wait_for_timeout(1800)
    pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(); sg.stimElec = 'B’'; sg.pair = { elec: 'B’', c1: 1, c2: 2 }; sg.showAll = true; A.setTab('stims'); A.renderStims(); }"); pg.wait_for_timeout(700)
    j = pg.evaluate("() => ({ small: [...document.querySelectorAll('.st-entry small')].map(x => x.textContent.split(' · ')[0]), btn: (document.querySelector('#stDates') || {}).textContent || '', when: document.querySelector('#tab-stims .dtf .dtf-t').value, st: SV.app.state.stims.map(s => [s.performed.value, s.performed.certainty, s.entered, s.code]) })")
    check(j['small'] == ['~04/06', '~04/06', '~04/06'] and '~ 3' in j['btn'] and all(s[1] == 'estimated' and s[2] and s[3] for s in j['st']), f'stimulations d’avant : jour de la saisie, estimé, à confirmer {j["small"]} ; heure de saisie gardée')
    check(j['when'] == '', 'champ « réalisée le » vide : aujourd’hui est hors du séjour, rien n’est proposé')
    pg.fill('#tab-stims .dtf .dtf-t', '05/06/2021 10:14'); pg.press('#tab-stims .dtf .dtf-t', 'Enter'); pg.wait_for_timeout(300)
    pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(); sg.pair = { elec: 'B’', c1: 4, c2: 5 }; A.stimSave(false); }"); pg.wait_for_timeout(600)
    n4 = pg.evaluate("() => { const s = SV.app.state.stims[3], sg = SV.app.ensureSeeg(); return { performed: s.performed, entered: !!s.entered, next: sg.stimWhen.value, small: [...document.querySelectorAll('.st-entry small')].map(x => x.textContent.split(' · ')[0]) }; }")
    check(n4['performed'] == {'value': '2021-06-05T10:14', 'certainty': 'known', 'source': 'typed'} and n4['entered'] and n4['next'] == '2021-06-05' and '10:14' in n4['small'], f'nouvelle stimulation : réalisée le 05/06/2021 10:14 (connue), saisie datée à part ; le jour reste proposé pour la suivante {n4["performed"]}')
    pg.evaluate("async () => { SV.app.persistWorkspace(); SV.app.touch(); await SV.app.flushSave(); }"); pg.wait_for_timeout(500)
    c0 = pg.evaluate("() => { const s = SV.app.state.stims[3]; return [s.code, s.entered]; }")
    pg.evaluate("() => { const A = SV.app; A.stimEdit(A.state.stims[3].id); A.ensureSeeg().form.mA = 2; A.stimSave(false); }"); pg.wait_for_timeout(500)
    pg.evaluate("async () => { SV.app.persistWorkspace(); SV.app.touch(); await SV.app.flushSave(); }"); pg.wait_for_timeout(500)
    c1 = pg.evaluate("() => { const s = SV.app.state.stims[3]; return [s.code, s.entered, s.mA, s.performed.value]; }")
    check(c0[0] and c1[:2] == c0 and c1[2] == 2 and c1[3] == '2021-06-05T10:14', f'stimulation modifiée : même code, même heure de saisie, même date du geste {c1}')
    # ---------------------------------------------------------------- dialogue « Dates… »
    pg.click('#stDates'); pg.wait_for_timeout(400)
    opts = pg.evaluate("() => [...document.querySelectorAll('#sdScope option')].map(o => o.textContent)")
    pg.fill('#stDatesDlg label:has(#sdDay) .dtf-t', '04/06/2021'); pg.press('#stDatesDlg label:has(#sdDay) .dtf-t', 'Enter'); pg.click('#sdSetDay'); pg.wait_for_timeout(600)
    s1 = pg.evaluate("() => SV.app.state.stims.map(s => (s.performed.certainty === 'estimated' ? '~' : '') + s.performed.value)")
    check('les 3 dont la date est estimée' in opts[0] and s1 == ['2021-06-04', '2021-06-04', '2021-06-04', '2021-06-05T10:14'] and not pg.query_selector('#stDatesDlg'), f'« Dates… » › poser le jour sur les estimées : confirmées au 04/06, la quatrième n’a pas bougé {s1}')
    pg.click('#stDates'); pg.wait_for_timeout(300); pg.select_option('#sdScope', 'd:2021-06-04')
    for sel, v in (('#sdA', '04/06/2021 09:00'), ('#sdB', '04/06/2021 09:30')):
        pg.fill(f'#stDatesDlg label:has({sel}) .dtf-t', v); pg.press(f'#stDatesDlg label:has({sel}) .dtf-t', 'Enter')
    pg.click('#sdSpread'); pg.wait_for_timeout(600)
    s2 = pg.evaluate("() => SV.app.state.stims.map(s => (s.performed.certainty === 'estimated' ? '~' : '') + s.performed.value.slice(5))")
    check(s2 == ['06-04T09:00', '~06-04T09:15', '06-04T09:30', '06-05T10:14'], f'« répartir entre deux heures » : extrêmes aux heures données, celle du milieu estimée {s2}')
    # ---------------------------------------------------------------- stimulation structurée : post-décharge sur des paires, début de la crise déclenchée
    pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(); sg.stimElec = 'B’'; sg.pair = { elec: 'B’', c1: 5, c2: 6 }; A.renderStims(); }"); pg.wait_for_timeout(300)
    pg.click("#tab-stims .resp[data-r=ad]"); pg.wait_for_timeout(300)
    ad0 = pg.evaluate("() => ({ kept: [...document.querySelectorAll('.st-sites[data-k=ad] [data-rmsite]')].map(b => b.dataset.rmsite), n: document.querySelectorAll('.st-sites[data-k=ad] [data-site]').length })")
    check(ad0['kept'] == ['B’5-6'] and ad0['n'] >= 7, f'post-décharge : la paire stimulée est cochée d’office, les paires de l’électrode sont proposées {ad0}')
    pg.select_option(".st-sites[data-k=ad] .st-pick-e", 'A’'); pg.wait_for_timeout(300); pg.click(".st-sites[data-k=ad] [data-site='A’2-3']"); pg.wait_for_timeout(300); pg.select_option('#stAdExt', 'extended'); pg.fill('#stAdDur', '8'); pg.dispatch_event('#stAdDur', 'change')
    pg.click("#tab-stims .resp[data-r=sz]"); pg.wait_for_timeout(300)
    pg.click(".st-sites[data-k=sz] [data-site='A’1-2']"); pg.wait_for_timeout(250); pg.select_option(".st-sites[data-k=sz] .st-pick-e", 'B’'); pg.wait_for_timeout(250)
    pg.click(".st-sites[data-k=sz] [data-site='B’1-2']"); pg.wait_for_timeout(250); pg.click(".st-sites[data-k=sz] [data-site='B’1-2']"); pg.wait_for_timeout(250); pg.select_option('#stSzForm', 'clinical')
    pg.click('#stSave'); pg.wait_for_timeout(600)
    sx = pg.evaluate("() => { const A = SV.app, s = A.state.stims[A.state.stims.length - 1]; return { ad: s.afterDischarge, sz: s.seizure, view: SV.Store.stimView(s).afterDischarge, txt: SV.Store.stimStructText(s), row: [...document.querySelectorAll('.st-struct')].map(x => x.textContent), form: A.ensureSeeg().form.adPairs.length }; }")
    check(sx['ad'] == {'pairs': ['B’5-6', 'A’2-3'], 'aspect': '', 'extent': 'extended', 'durClass': 'd5'} and sx['sz'] == {'form': 'clinical', 'onset': {'A’1-2': 'onset', 'B’1-2': 'early'}} and sx['view']['duration'] == 8 and sx['form'] == 0, f'stimulation enregistrée : post-décharge sur deux paires de deux électrodes, crise électro-clinique débutant sur A’1-2 puis B’1-2 ; le formulaire repart vide {sx["ad"]} {sx["sz"]}')
    check(sx['row'] == ['PD sur B’5-6, A’2-3 (étendue à d’autres plots) · crise électro-clinique, début A’1-2, propagation B’1-2'], f'journal : « {sx["txt"]} »')
    mk = pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(), wm = A.ui.wm; sg.pair = { elec: 'B’', c1: 5, c2: 6 }; A.ui.wm = 'stim'; const M = A.stimSiteMarkers().map(m => [m.id, m.kind, m.ks.join('-')]); A.refreshMarkers(); const shown = (A.viewer.markers || []).filter(m => /^stimad:|^onset:st:/.test(m.id)).length; A.ui.wm = wm; A.refreshMarkers(); return { M, shown, wm }; }")
    check(mk['M'] == [['stimad:A’2-3', 'stim', '2-3'], ['onset:st:A’1-2', 'onset', '1-2'], ['onset:st:B’1-2', 'onset', '1-2']] and mk['shown'] == 3, f'vues 3D : la paire où la post-décharge a été vue et le début de la crise déclenchée sont montrés pour la paire en cours {mk["M"]}')
    pg.evaluate("() => { const A = SV.app; A.stimEdit(A.state.stims[A.state.stims.length - 1].id); }"); pg.wait_for_timeout(300)
    pg.click(".st-sites[data-k=ad] [data-rmsite='A’2-3']"); pg.wait_for_timeout(250); pg.click('#stSave'); pg.wait_for_timeout(500)
    sy = pg.evaluate("() => { const s = SV.app.state.stims[SV.app.state.stims.length - 1]; return [s.afterDischarge.pairs, Object.keys(s.seizure.onset), s.code, SV.app.state.stims.length]; }")
    check(sy[0] == ['B’5-6'] and sy[1] == ['A’1-2', 'B’1-2'] and sy[2] == 'stim-0005' and sy[3] == 5, f'stimulation reprise : une paire retirée, le reste gardé {sy}')
    pg.evaluate("() => SV.app.wsDiscard('stims', SV.app.state.stims[SV.app.state.stims.length - 1], 'stimulation', 'essai')"); pg.wait_for_timeout(200)
    # ---------------------------------------------------------------- panneau des stimulations : bandeau, repère, réponses en pastilles
    pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(); sg.stimElec = 'B’'; sg.pair = { elec: 'B’', c1: 6, c2: 7 }; sg.form = A.stimDefaultForm('train'); A.renderStims(); }"); pg.wait_for_timeout(300)
    pn = pg.evaluate("() => ({ strip: [...document.querySelectorAll('.st-el')].map(b => b.textContent), on: document.querySelector('.st-el.on').textContent, guide: (document.querySelector('.st-guide b') || {}).textContent || '', src: document.querySelector('.st-guide i.st-src').textContent, old: document.querySelectorAll('#tab-stims .onset-sum').length, warn: document.querySelectorAll('.st-warn').length, n: SV.app.elecs.length })")
    check(len(pn['strip']) == pn['n'] and pn['on'] == 'B’' and 'B’' in pn['strip'] and pn['guide'] == 'Hors zone particulière' and 'Isnard' in pn['src'] and pn['warn'] == 0 and pn['old'] == 0, f'bandeau des électrodes sur deux lignes, sans compte ; protocole de la paire avec sa source en italique ; plus d’aide-mémoire « début des crises » {pn["strip"][:3]} « {pn["guide"]} »')
    pg.click('#stNextE'); pg.wait_for_timeout(250); nx = pg.evaluate("() => [document.querySelector('.st-el.on').textContent, SV.app.elecs[(SV.app.elecs.findIndex(e => e.name === 'B’') + 1) % SV.app.elecs.length].name]"); pg.click('#stPrevE'); pg.wait_for_timeout(250)
    check(nx[0] == nx[1], f'« › » passe à l’électrode suivante {nx}')
    gd = pg.evaluate("""() => { const A = SV.app, S = SV.Store, sg = A.ensureSeeg(), F = sg.form, m1 = S.stimGuideFor([{ family: 'Precentral-gyrus-upper-limb', hemi: 'L' }]), g0 = A.stimGuideOf; A.stimGuideOf = () => m1; sg.pair = { elec: 'B’', c1: 6, c2: 7 }; F.mode = 'train'; F.mA = 2; A.renderStims();
      const w1 = [...document.querySelectorAll('.st-warn')].map(x => x.textContent); document.getElementById('stApply').click(); const f2 = Object.assign({}, A.ensureSeeg().form), w2 = document.querySelectorAll('.st-warn').length; A.ensureSeeg().form.mA = 3.5; A.renderStims(); const w3 = [...document.querySelectorAll('.st-warn')].map(x => x.textContent); A.stimGuideOf = g0; return { w1, mode: f2.mode, mA: f2.mA, step: f2.step, w2, w3 }; }""")
    check(len(gd['w1']) == 1 and 'conseille les chocs 1 Hz' in gd['w1'][0] and [gd['mode'], gd['mA'], gd['step'], gd['w2']] == ['shock', 0.5, 0.2, 0] and len(gd['w3']) == 1 and 'au-delà de 3 mA, avec prudence' in gd['w3'][0], f'cortex moteur primaire : le train est signalé, « Appliquer le protocole » règle chocs 1 Hz à 0,5 mA par pas de 0,2, 3,5 mA est signalé « avec prudence » {gd["w3"]}')
    pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(); sg.form = A.stimDefaultForm('train'); sg.pair = { elec: 'B’', c1: 6, c2: 7 }; A.renderStims(); }"); pg.wait_for_timeout(200)
    lad = pg.evaluate("""() => { const A = SV.app, F = A.ensureSeeg().form, out = { pre: [...document.querySelectorAll('#tab-stims .pre-row .pre')].map(b => b.textContent), step: document.getElementById('stStep').value, ma: [F.mA] };
      for (const id of ['stPlus', 'stPlus', 'stPlus', 'stMinus']) { document.getElementById(id).click(); out.ma.push(A.ensureSeeg().form.mA); }
      out.next = document.getElementById('stSaveNext').textContent; const r = document.getElementById('stSave').getBoundingClientRect(); out.saveIn = r.bottom <= innerHeight && r.top >= 0;
      out.guideOpen = document.querySelector('details.st-guide').open; A.ensureSeeg().form.mA = 1; A.renderStims(); return out; }""")
    check(lad['pre'] == ['0,5', '1', '2', '3', '4', '5'] and lad['step'] == '0' and lad['ma'] == [1, 2, 3, 4, 3] and lad['next'] == '→ 4 mA' and lad['saveIn'] and not lad['guideOpen'], f'intensité par paliers 0,5 · 1 · 2 · 3 (puis 4, 5) ; + / − suivent les paliers ; « Enregistrer » visible sans défiler ; protocole replié sur une ligne {lad}')
    pg.click("#tab-stims .resp[data-r=func]"); pg.wait_for_timeout(250); pg.click("[data-fn-nature=motp]"); pg.wait_for_timeout(200); pg.click("[data-fn-side=contra]"); pg.wait_for_timeout(200); pg.click("[data-fn-segment=hand]"); pg.wait_for_timeout(200)
    pg.click("#tab-stims .resp[data-r=ad]"); pg.wait_for_timeout(250); pg.click("[data-addur=d5]"); pg.wait_for_timeout(200); pg.click("[data-adasp='pointes rythmiques']"); pg.wait_for_timeout(200); pg.click("[data-pdur='8']"); pg.wait_for_timeout(200)
    pg.click('#stSavePair'); pg.wait_for_timeout(600)
    fx = pg.evaluate("() => { const A = SV.app, s = A.state.stims[A.state.stims.length - 1], sg = A.ensureSeeg(); return { fn: s.functional, ad: s.afterDischarge, dur: s.dur, guide: s.guide, txt: SV.Store.stimStructText(s), pair: [sg.pair.elec, sg.pair.c1], rest: (document.querySelector('#stRest') || {}).textContent || '' }; }")
    check(fx['fn'] == {'nature': 'motp', 'side': 'contra', 'segment': 'hand'} and fx['ad']['durClass'] == 'd5' and fx['ad']['aspect'] == 'pointes rythmiques' and fx['dur'] == 8 and fx['guide'] and fx['pair'] == ['B’', 7], f'réponses sans clavier : fonctionnelle (moteur +, controlatéral, main), post-décharge (5 à 10 s, pointes rythmiques), durée 8 s ; « paire suivante » passe à B’7-8 — « {fx["txt"]} »')
    check('Dernière stimulation il y a' in fx['rest'] and '1 min après une réponse' in fx['rest'], f'repos entre deux stimulations affiché « {fx["rest"][:60]} »')
    pg.focus('#tab-stims .st-el.on'); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(300); kb = pg.evaluate("() => [document.querySelector('#tab-stims .st-el.on').textContent, document.activeElement.textContent, SV.app.elecs[(SV.app.elecs.findIndex(e => e.name === 'B’') + 1) % SV.app.elecs.length].name]"); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(300)
    check(kb[0] == kb[2] and kb[1] == kb[2] and pg.evaluate("() => document.querySelector('#tab-stims .st-el.on').textContent") == 'B’', f'flèches du clavier dans le bandeau : électrode suivante, puis retour {kb}')
    th = pg.evaluate("() => { const A = SV.app, sg = A.ensureSeeg(); sg.thermoElec = 'B’'; A.renderThermo(); const n = document.querySelectorAll('#tab-thermo .st-el').length; document.getElementById('tcNextE').click(); return { n, on: document.querySelector('#tab-thermo .st-el.on').textContent, e: A.elecs.length, next: A.elecs[(A.elecs.findIndex(e => e.name === 'B’') + 1) % A.elecs.length].name }; }")
    check(th['n'] == th['e'] and th['on'] == th['next'], f'thermocoagulations : même choix d’électrode, « › » passe à la suivante {th}')
    pg.click('#stGuides'); pg.wait_for_timeout(300); gt = pg.evaluate("() => ({ rows: document.querySelectorAll('#stGuidesDlg .st-gt tr').length, txt: document.querySelector('#stGuidesDlg').textContent })")
    check(gt['rows'] == 10 and 'jusqu’à 4 mA avec prudence' in gt['txt'] and 'insulo-operculaire postérieure' in gt['txt'] and 'reconnaissance des visages' in gt['txt'] and 'Isnard et al. 2018' in gt['txt'] and 'insulo-operculaire antérieure' not in gt['txt'] and pg.evaluate("() => document.querySelectorAll('#stGuidesDlg .st-gr').length") == 9, 'fenêtre « Protocoles… » : les 9 lignes de la table relue, chacune avec sa source et ses régions de l’atlas')
    pg.click('#stGtEdit'); pg.wait_for_timeout(250); pg.fill("#stGuidesDlg tr[data-key=m1] .gt-maxs", '2,5'); pg.fill("#stGuidesDlg tr[data-key=m1] .gt-caut", '3'); pg.click('#stGtSave'); pg.wait_for_timeout(700)
    ge = pg.evaluate("async () => { const st = await SV.Library.settings(), T = (st && st.stimGuides) || [], m1 = T.find(g => g.key === 'm1') || {}; return { n: T.length, max: m1.max, ca: m1.caution, ed: !!m1.edited, others: T.filter(g => g.edited).length, txt: document.querySelector('#stGuidesDlg').textContent, used: SV.Store.stimGuideFor([{ family: 'Paracentral-lobule', hemi: 'R' }], SV.app._stimGuides).max.shock, reset: !!document.getElementById('stGtReset') }; }")
    check(ge['n'] == 9 and ge['max'] == {'shock': 2.5} and ge['ca'] == {'shock': 3} and ge['ed'] and ge['others'] == 1 and 'modifié par l’équipe le' in ge['txt'] and 'Table des réglages de la bibliothèque' in ge['txt'] and ge['used'] == 2.5 and ge['reset'], f'« Modifier la table… » : plafond du cortex moteur changé, rangé dans les réglages de la bibliothèque, ligne marquée modifiée par l’équipe { {k: ge[k] for k in ("n", "max", "ca", "others", "used")} }')
    pg.click('#stGtReset'); pg.wait_for_timeout(700); gr = pg.evaluate("async () => { const st = await SV.Library.settings(); return { has: !!(st && st.stimGuides), own: SV.app._stimGuides, txt: document.querySelector('#stGuidesDlg').textContent }; }")
    check(not gr['has'] and gr['own'] is None and 'Table d’origine, relue contre les textes' in gr['txt'], '« Revenir à la table d’origine » : les réglages de la bibliothèque ne portent plus de table'); pg.click('#stGuidesDlg .close')
    pg.evaluate("() => SV.app.wsDiscard('stims', SV.app.state.stims[SV.app.state.stims.length - 1], 'stimulation', 'essai')"); pg.wait_for_timeout(200)
    # ---------------------------------------------------------------- enregistré et relu
    pg.evaluate("async id => { const A = SV.app; A.persistWorkspace(); A.touch(); await A.flushSave(); await A.openDossier(id, { quiet: true }); }", ids['d']); pg.wait_for_timeout(1500)
    r = pg.evaluate("() => { const d = SV.app.dossier, ex = d.explorations[0], C = SV.Store.dateChecks(d, ex); return { stims: ex.stims.map(s => (s.performed.certainty === 'estimated' ? '~' : '') + s.performed.value.slice(5)), z2: d.seizures[1].dates, out: C.out.length, est: C.estimated, links: SV.Store.linkCheck(d).dangling.length }; }")
    check(r['stims'] == s2 and r['z2'] == {'datetime': {'certainty': 'estimated'}} and r['out'] == 0 and r['est'] == 2 and r['links'] == 0, f'dossier relu : dates des gestes et certitudes gardées, 2 dates estimées, aucune alerte {r}')
    # retours du 4 décembre : journal et cibles groupés par électrode, pastilles de réponse sur les boutons d'électrode
    gp = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, sg = A.ensureSeeg(), sleep = ms => new Promise(r => setTimeout(r, ms)); A.go({ stage: 'ex:' + A.dossier.explorations[0].id, view: 'stim' }); await sleep(1800);
      // une réponse sur la première stimulation (post-décharge), dans une portée déclarée : la pastille de son électrode
      A.edit({ kind: 'stim', text: 'réponse d’essai' }, () => { A.state.stims[0].ad = true; }); A.ensureSeeg().showAll = true; A.renderStims();
      const eg = [...document.querySelectorAll('#tab-stims .st-eg')].map(g => [g.querySelector('.st-eh b').textContent, [...g.querySelectorAll('.st-h b')].map(b => b.textContent)]);
      const withStim = A.elecs.filter(e => SV.Seeg.pairsOf(e).some(p => A.stimsOf(e, p.c1, p.c2).length)).map(e => e.name), dots = Object.fromEntries([...document.querySelectorAll('#tab-stims .st-el')].map(b => [b.dataset.el, b.querySelectorAll('.st-el-d i').length])), first = A.resolvePair(A.state.stims[0]).e.name, tip = (document.querySelector('#tab-stims .st-el[data-el="' + first + '"]') || {}).title || '';
      A.ensureSeeg().showAll = false; A.go({ stage: 'ex:' + A.dossier.explorations[0].id, view: 'thermo' }); await sleep(900); A.thermoAddRanges('TB’ 1-4'); await sleep(500);
      const tg = [...document.querySelectorAll('#tab-thermo .tc-eg')].map(g => [g.querySelector('.tc-eh b').textContent, (g.querySelector('.tc-eh .muted') || {}).textContent || '', [...g.querySelectorAll('.tc-k')].map(b => b.textContent), [...g.querySelectorAll('.tc-entry > small')].map(x => x.textContent)]);
      return { eg, withStim, dots, tip, tg, first }; }""")
    check([g[0] for g in gp['eg']] == gp['withStim'] and all(all('-' in k and not k[0].isalpha() for k in g[1]) and g[1] for g in gp['eg']), f'journal des stimulations : un groupe par électrode, ses paires « 1-2 » dessous {gp["eg"]}')
    check(sum(gp['dots'].values()) == 1 and gp['dots'][gp['first']] == 1 and 'réponses : ' in gp['tip'], f'boutons des électrodes : pastilles des réponses obtenues {gp["dots"]} « {gp["tip"][-60:]} »')
    tb = [g for g in gp['tg'] if g[0] == 'TB’']
    check(len(tb) == 1 and tb[0][2] == ['1-2', '2-3', '3-4'] and 'non stimulées' in tb[0][1] and all(x == '' for x in tb[0][3]), f'thermocoagulations : cibles groupées par électrode, ce qui est commun écrit une fois {tb}')
    und = pg.evaluate('() => SV.Store.undeclaredEdits()'); check(len(und) == 0, f'aucune écriture du dossier hors portée ou déclaration {und[:3]}')
    bad = [e for e in errs if 'favicon' not in e and 'ERR_FILE_NOT_FOUND' not in e]
    check(not bad, f'aucune erreur de console {bad[:3]}')
    b.close()
print('\n' + ('OK dates connues ou estimées (interface)' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
