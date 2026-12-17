#!/usr/bin/env python3
"""Ligne v4 — un objet supprimé n'existe plus pour les autres (Chromium headless, Playwright ; données synthétiques) :
   électrode retirée avec ses stimulations, sa thermocoagulation et les marques de ses plots, le tout restauré ensemble
   depuis la corbeille ; électrode renommée suivie par ses marques ; jeu d'analyses supprimé pour de bon : le renvoi du
   tracé disparaît ; carte « Liens du dossier » et bouton « Remettre en ordre ».
   python3 tools/tests/test_delete_ui.py   (après python3 tools/build.py)"""
import os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
STATE = """() => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations[0], z = d.seizures[0], K = S.linkCheck(d);
  return { els: ex.electrodes.map(e => e.name), stims: ex.stims.map(s => s.elec + s.c1 + '-' + s.c2), thermo: ex.thermo.map(s => s.elec + s.c1 + '-' + s.c2), wsStims: A.state.stims.length, wsThermo: A.state.thermo.length, wsEls: A.state.electrodes.length,
    onset: Object.keys(z.seeg.onset).sort(), les: Object.keys(ex.inter.lesional).sort(), grp: ex.inter.groups[0].contacts.slice().sort(), dangling: K.dangling.length, asleep: K.trashed.length, orphans: S.orphanStims(d).length, omarks: S.orphanMarks(d).length, trash: d.trash.length }; }"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    pg.evaluate('() => SV.Store.editDev(true)')   # garde des portées de modification
    ids = pg.evaluate("""async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'SUPPRESSION' }), ex = S.addExploration(d, { kind: 'seeg', start: '2026-04-06' });
      ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
      const el = n => ex.electrodes.find(e => e.name === n), z = S.addSeizure(d, ex.id, { datetime: '2026-04-08T03:12' });
      ex.stims = [{ id: S.uid('s'), eid: el('B’').id, elec: 'B’', c1: 1, c2: 2, freq: 50, mA: 1, effect: '' }, { id: S.uid('s'), eid: el('B’').id, elec: 'B’', c1: 2, c2: 3, freq: 1, mA: 3, effect: '' }, { id: S.uid('s'), eid: el('A’').id, elec: 'A’', c1: 1, c2: 2, freq: 50, mA: 1, effect: '' }];
      ex.thermo = [{ id: S.uid('t'), eid: el('B’').id, elec: 'B’', c1: 1, c2: 2 }];
      z.seeg.onset = { 'B’1-2': 'onset', 'B’3': 'early', 'A’1-2': 'early' }; ex.inter = S.normalizeInter({ lesional: { 'B’1': 1, 'A’2': 1 }, groups: [{ label: 'Groupe 1', contacts: ['B’1', 'B’2', 'TB’1'] }] });
      const rec = S.bindRec({ id: S.uid('R'), title: 'Crise 1', seizureId: z.id, files: {} }); ex.recordings = [rec]; ex.quant = [{ id: S.uid('q'), name: 'EI', unit: '', cmap: 'hot', min: 0, max: 1, values: { 'B’1': 1, 'A’1': 0.4 } }]; rec.quantIds = { ei: ex.quant[0].id };
      await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); SV.app.go({ seizureId: z.id }); return { ex: ex.id, z: z.id, b: el('B’').id, a: el('A’').id, q: ex.quant[0].id }; }""", FX['electrodes'])
    pg.wait_for_timeout(2500)
    s0 = pg.evaluate(STATE)
    check(s0['dangling'] == 0 and s0['orphans'] == 0 and len(s0['stims']) == 3 and s0['wsStims'] == 3 and s0['trash'] == 0, f'départ : dossier sans lien rompu {s0["dangling"]}, 3 stimulations, 1 thermocoagulation')
    # ---------------------------------------------------------------- électrode retirée : tout ce qui dépend d'elle part avec elle
    pg.evaluate("id => { window.__toasts = []; const t = SV.app.toast; SV.app.toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); }; SV.app.removeElectrode(id); }", ids['b']); pg.wait_for_timeout(600)
    pg.evaluate("async () => { SV.app.persistWorkspace(); SV.app.touch(); await SV.app.flushSave(); }"); pg.wait_for_timeout(400)
    s1 = pg.evaluate(STATE); tr = pg.evaluate("() => { const e = SV.app.dossier.trash[0]; return { kind: e.kind, label: e.label, items: e.items.length, marks: e.patches.filter(p => p.t === 'marks').map(p => p.marks.n) }; }")
    check('B’' not in s1['els'] and s1['stims'] == ['A’1-2'] and s1['thermo'] == [] and s1['wsStims'] == 1 and s1['wsThermo'] == 0, f'électrode B’ retirée : ses 2 stimulations et sa thermocoagulation aussi, dans le dossier et dans l’espace de travail {s1["stims"]} {s1["thermo"]}')
    check(s1['onset'] == ['A’1-2'] and s1['les'] == ['A’2'] and s1['grp'] == ['TB’1'], f'les marques de ses plots ne sont plus là (début de crise, zone lésionnelle, groupe) {s1["onset"]} {s1["les"]} {s1["grp"]}')
    check(s1['trash'] == 1 and tr['items'] == 4 and tr['marks'] == [5] and s1['dangling'] == 0 and s1['orphans'] == 0, f'une seule entrée de corbeille (électrode + 3 objets + 5 marques), aucun lien rompu {tr}')
    check(any('corbeille' in t and '2 stimulation' in t for t in pg.evaluate('() => window.__toasts')), 'l’utilisateur est prévenu de ce qui part avec l’électrode')
    pg.evaluate("() => SV.app.setTab('seegsz')"); pg.wait_for_timeout(500)
    chips = pg.evaluate("() => ({ b: document.querySelectorAll(\".sz-el .pchip[data-k^='B’']\").length, on: [...document.querySelectorAll('.sz-el .pchip.onset, .sz-el .pchip.early')].map(x => x.dataset.k) })")
    check(chips['b'] == 0 and chips['on'] == ['A’1-2'], f'onglet de la crise : plus de pastille pour B’, la marque d’A’ reste {chips}')
    # ---------------------------------------------------------------- restaurée depuis la corbeille : tout revient
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'journal' })"); pg.wait_for_timeout(700)
    row = pg.evaluate("() => { const r = document.querySelector('.sf-t tr'); return r ? r.textContent : ''; }")
    check('B’' in row and '3 éléments liés' in row and '5 marques de plots' in row, f'corbeille du Journal : l’entrée dit ce qu’elle contient « {row.strip()[:140]} »')
    pg.click(".sf-t tr [data-a=restore]"); pg.wait_for_timeout(1500)
    s2 = pg.evaluate(STATE)
    check(sorted(s2['els']) == sorted(s0['els']) and sorted(s2['stims']) == sorted(s0['stims']) and s2['thermo'] == s0['thermo'] and s2['onset'] == s0['onset'] and s2['les'] == s0['les'] and s2['grp'] == s0['grp'] and s2['trash'] == 0, f'restaurée : électrode, stimulations, thermocoagulation et marques reviennent ensemble {s2["stims"]} {s2["onset"]}')
    check(s2['wsStims'] == 3 and s2['wsEls'] == s0['wsEls'], 'l’espace de travail suit la restauration')
    # ---------------------------------------------------------------- électrode renommée : ce qui a été noté la suit
    pg.evaluate("z => SV.app.go({ seizureId: z })", ids['z']); pg.wait_for_timeout(1500)
    pg.evaluate("id => SV.app.updateElectrode(id, { name: 'HA’' })", ids['a']); pg.wait_for_timeout(500)
    pg.evaluate("async () => { SV.app.persistWorkspace(); SV.app.touch(); await SV.app.flushSave(); }"); pg.wait_for_timeout(400)
    s3 = pg.evaluate(STATE)
    check('HA’' in s3['els'] and 'HA’1-2' in s3['stims'] and 'HA’1-2' in s3['onset'] and 'A’1-2' not in s3['onset'] and 'HA’2' in s3['les'] and s3['omarks'] == 0 and s3['dangling'] == 0, f'A’ renommée HA’ : stimulation, début de crise et zone lésionnelle la suivent {s3["stims"]} {s3["onset"]} {s3["les"]}')
    # ---------------------------------------------------------------- jeu d'analyses : à la corbeille le renvoi dort, supprimé pour de bon il disparaît
    pg.evaluate("q => { const A = SV.app, it = A.state.quant.find(x => x.id === q); A.wsDiscard('quant', it, 'jeu d’analyses', it.name); }", ids['q'])
    pg.evaluate("async () => { SV.app.persistWorkspace(); SV.app.touch(); await SV.app.flushSave(); }"); pg.wait_for_timeout(400)
    s4 = pg.evaluate(STATE); q4 = pg.evaluate("() => SV.app.dossier.explorations[0].recordings[0].quantIds")
    check(s4['dangling'] == 0 and s4['asleep'] == 1 and q4.get('ei') == ids['q'], f'jeu à la corbeille : le renvoi du tracé dort (restaurable), aucun lien rompu {s4["asleep"]}')
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'journal' })"); pg.wait_for_timeout(600)
    card = pg.evaluate("() => document.querySelector('.links-card').textContent.replace(/\\s+/g, ' ')")
    check('aucun lien rompu' in card and '1 vers un objet à la corbeille' in card and not pg.query_selector('#lkFix'), f'carte « Liens du dossier » : « {card.strip()[:120]} »')
    pg.evaluate("async () => { await SV.app.trashPurge(); }"); pg.wait_for_timeout(1500)
    s5 = pg.evaluate(STATE); q5 = pg.evaluate("() => SV.app.dossier.explorations[0].recordings[0].quantIds")
    check(s5['trash'] == 0 and s5['dangling'] == 0 and s5['asleep'] == 0 and 'ei' not in q5, f'corbeille vidée : le tracé ne renvoie plus au jeu supprimé {q5}')
    # ---------------------------------------------------------------- dossier abîmé (versions d'avant) : remise en ordre demandée
    pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations[0]; A.persistWorkspace();
      A.edit({ kind: 'exploration', text: 'dossier abîmé d’essai' }, () => { ex.thermo.push({ id: S.uid('t'), eid: 'mperdu01', elec: 'ZZ', c1: 1, c2: 2 }); ex.stims[0].eid = 'mancien01'; ex.recordings[0].quantIds.cei = S.uid('q'); d.seizures[0].seeg.onset['ZZ1-2'] = 'onset'; });
      await SV.Library.save(d); await A.openDossier(d.id, { quiet: true }); A.go({ stage: 'dossier', view: 'journal' }); }"""); pg.wait_for_timeout(1500)
    s6 = pg.evaluate(STATE); card = pg.evaluate("() => document.querySelector('.links-card').textContent.replace(/\\s+/g, ' ')")
    check(s6['dangling'] == 2 and s6['orphans'] == 1 and s6['omarks'] == 1 and '2 liens rompus' in card and pg.query_selector('#lkFix') is not None, f'à l’ouverture : la stimulation dont l’électrode avait changé d’identifiant est rattachée par son nom ; restent {s6["dangling"]} liens rompus, {s6["orphans"]} objet sans électrode, 1 marque')
    pg.click('#lkFix'); pg.wait_for_timeout(1800)
    s7 = pg.evaluate(STATE); q7 = pg.evaluate("() => SV.app.dossier.explorations[0].recordings[0].quantIds"); card = pg.evaluate("() => document.querySelector('.links-card').textContent.replace(/\\s+/g, ' ')")
    check(s7['dangling'] == 0 and s7['orphans'] == 0 and s7['omarks'] == 0 and 'cei' not in q7 and s7['trash'] == 1 and 'aucun lien rompu' in card and not pg.query_selector('#lkFix'), f'« Remettre en ordre » : plus de lien rompu, l’objet sans électrode et la marque sont à la corbeille (restaurables) {s7["trash"]}')
    # ---------------------------------------------------------------- numérotation des plots à la correction d'une localisation
    # (les coupes ne sont pas montées ici : l'électrode « des coupes » est donnée à la main, le reste est le code de l'application)
    nr = pg.evaluate("""() => { const A = SV.app, S = SV.Store, d = A.dossier, ex = d.explorations[0], s = ex.electrodes.find(e => e.name === 'TB’'), z = d.seizures[0];
      const P = A.edit({ kind: 'procedure', text: 'essai' }, () => { const P = S.addProcedure(d, {}); P.resection = { explorationId: ex.id, contacts: [{ e: s.id, k: 1, how: 'manual' }, { e: s.id, k: 4, how: 'manual' }], cavity: null }; z.seeg.onset['TB’1-2'] = 'onset'; return P; });
      const st = { elec: 'r:' + s.id, elecK: 0 }; A.slvState = () => st; A.findWorldElectrode = () => ({ kind: 'real', id: s.id, pts: s.real.contacts }); A.worldElectrodes = () => ({ ex }); A.locAfterEdit = () => { }; A.renderImagingBar = () => { }; A.electrodeCheckMarkers = () => { };
      const rk = () => P.resection.contacts.map(c => c.k).join(','), n = () => s.real.contacts.length, R = [], c = s.real.contacts, deeper = [c[0][0] + (c[0][0] - c[1][0]), c[0][1], c[0][2]];
      window.__toasts = []; A.locContactEdit('add', null, deeper); R.push([n(), rk()]); A.locContactEdit('delete', { edit: 2 }, null); R.push([n(), rk()]); A.locUndo(); R.push([n(), rk()]); A.locUndo(); R.push([n(), rk()]);
      return { R, onset: Object.keys(z.seeg.onset).filter(k => /^TB/.test(k)), toast: window.__toasts[0] || '' }; }""")
    check(nr['R'] == [[9, '2,5'], [8, '2,4'], [9, '2,5'], [8, '1,4']] and nr['onset'] == ['TB’1-2'] and 'réséqués renumérotés' in nr['toast'] and 'restent sur leur étiquette' in nr['toast'], f'plot profond oublié puis ajouté : les contacts réséqués suivent le plot physique (1,4 → 2,5), le début de crise lu sur le tracé reste sur TB’1-2 ; faux plot retiré ; annulations {nr["R"]}')
    tc = pg.evaluate("""async (ids) => { const A = SV.app, S = SV.Store; A.go({ explorationId: ids.ex, view: 'thermo' }); await new Promise(r => setTimeout(r, 1500)); const d = A.dossier, ex = d.explorations.find(e => e.id === ids.ex), el = ex.electrodes[0]; S.declare(d, { kind: 'essai', text: 'données posées à la main par l’étape d’avant' });
      A.edit({ kind: 'thermocoagulation', id: ex.id, text: 'essai' }, () => { for (const k of [1, 2]) { const t = { id: S.uid('t'), eid: el.id, elec: el.name, c1: k, c2: k + 1 }; ex.thermo.push(t); if (A.state.thermo !== ex.thermo) A.state.thermo.push(t); } });
      const n0 = A.state.thermo.length, t0 = d.trash.length; A.renderThermo(); const b = document.getElementById('tcClear'); if (!b) return { noBtn: true, view: A.ui.tab, n0 }; b.click(); await new Promise(r => setTimeout(r, 400));
      return { n0, ws: A.state.thermo.length, ex: ex.thermo.length, trashed: d.trash.length - t0, kinds: [...new Set(d.trash.slice(t0).map(x => x.kind))] }; }""", ids)
    check(not tc.get('noBtn') and tc['n0'] >= 2 and tc['ws'] == 0 and tc['ex'] == 0 and tc['trashed'] == tc['n0'] and tc['kinds'] == ['thermocoagulation'], f'« Retirer toutes les thermocoagulations » : {tc.get("n0")} paires, toutes dans la corbeille du dossier {tc}')
    und = pg.evaluate('() => SV.Store.undeclaredEdits()'); check(len(und) == 0, f'aucune écriture du dossier hors portée ou déclaration {und[:3]}')
    bad = [e for e in errs if 'favicon' not in e and 'ERR_FILE_NOT_FOUND' not in e]
    check(not bad, f'aucune erreur de console {bad[:3]}')
    b.close()
print('\n' + ('OK suppression propre' if not fails else f'{len(fails)} ÉCHEC(S)'))
sys.exit(1 if fails else 0)
