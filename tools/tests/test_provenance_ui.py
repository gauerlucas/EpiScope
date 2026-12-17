#!/usr/bin/env python3
"""v1.1.0 — provenance dans l'application (Chromium headless, Playwright) : crise SEEG synthétique (synth_seeg.mjs), EI
   calculé et enregistré → résultat avec empreinte du tracé, fenêtre, montage, réglages ; fenêtre modifiée → « périmé » ;
   recalcul → l'ancien résultat reste gardé ; pastille et fenêtre « Calculs gardés » dans Analyses ; ligne v4 (lot 4a) :
   « Choisir », nouveau calcul gardé à côté d'un calcul retenu, comparaison, tableau des résultats, corbeille.
   python3 tools/tests/test_provenance_ui.py   (après python3 tools/build.py)"""
import os, sys, json, glob, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools', 'tests', 'out'); os.makedirs(OUT, exist_ok=True)
TMP = tempfile.mkdtemp(prefix='episcope-prov-')
subprocess.run(['node', '-e', f"import('{ROOT}/tools/tests/synth_seeg.mjs').then(m=>{{const r=m.synthSeizure({{dur:120}}); m.writeBrainVision('{TMP}','sub-synth_task-ictal',r)}})"], check=True)
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950}, locale='fr-FR'); errs = []
    pg.set_default_timeout(120_000)   # intégration continue : 2 cœurs, rendu 3D logiciel — une capture d'écran peut dépasser 30 s
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    pg.evaluate("""async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'PROV' }), ex = S.addExploration(d, { kind: 'seeg', start: '2021-06-01' }); ex.electrodes = E;
      await L.save(d); await SV.app.openDossier(d.id, { quiet: true, ctx: { explorationId: ex.id } });
      const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'provfiles'; document.body.appendChild(i); }""", FX['electrodes'])
    pg.wait_for_timeout(2000); pg.set_input_files('#provfiles', sorted(glob.glob(os.path.join(TMP, '*'))))
    pg.evaluate("async () => { await SV.app.ieegImport([...document.getElementById('provfiles').files]); await SV.app.ieegOpen(SV.app.ieegEx().recordings[0], 'ei'); await SV.app.ieegComputeER(true); }"); pg.wait_for_timeout(9000)
    pg.evaluate("() => SV.app.ieegSaveQuant()"); pg.wait_for_timeout(3000)
    st = pg.evaluate("""() => { const d = SV.app.dossier, q = SV.app.state.quant[0], r = d.results.find(x => x.id === q.resultId), rec = SV.app.ieegEx().recordings[0];
      return { method: r.method, v: r.methodVersion, inputs: r.inputs.map(i => i.type), sha: (r.inputs.find(i => i.type === 'recording') || {}).sha256 === rec.sha256 && !!rec.sha256, n: Object.keys(r.outputs.values).length, params: !!(r.params && r.params.lambda), state: SV.app.provStatus(q).state }; }""")
    check(st['method'] == 'ei' and st['v'] == '1.0.0' and st['sha'] and st['n'] > 10 and st['params'], f'résultat EI rangé avec empreinte du tracé et réglages : {st}')
    check(set(['recording', 'window', 'marks', 'montage', 'excluded', 'elecMap', 'channels']) <= set(st['inputs']), 'entrées complètes, liste des voies comprise')
    check(st['state'] == 'current', 'jeu à jour')
    pg.evaluate("() => { const P = SV.app.ieegEIParams(); P.end = P.end - 5; }")
    check(pg.evaluate("SV.app.provStatus(SV.app.state.quant[0]).state") == 'stale', 'fenêtre modifiée → périmé')
    pg.evaluate("() => SV.app.ieegSaveQuant()"); pg.wait_for_timeout(2500)
    stt = pg.evaluate("SV.app.dossier.results.map(r => r.status)")
    check(stt == ['superseded', 'current'] and pg.evaluate("SV.app.provStatus(SV.app.state.quant[0]).state") == 'current', f'recalcul : ancien résultat gardé ({stt})')
    cb = pg.evaluate("() => { const e = document.querySelector('.ie-comps'); return e ? e.textContent.replace(/\\s+/g, ' ') : ''; }")
    check('EI' in cb and 'Bartolomei' in cb and 'calcul 02 en service' in cb and 'calculs gardés (2)' in cb, f'panneau de la méthode : niveau, référence et calculs gardés de ce tracé « {cb[:110]} »')
    pg.evaluate("() => { SV.app.ieegClose && SV.app.ieegClose(); SV.app.ui.tab = 'quant'; SV.app.ensureSeeg().quantOpenId = SV.app.state.quant[0].id; SV.app.renderQuant(); }"); pg.wait_for_timeout(800)
    txt = pg.evaluate("(document.querySelector('.qx-prov') || {}).textContent || ''")
    check('à jour' in txt and 'EI 1.0.0' in txt and 'calcul 02' in txt and 'calculs gardés (2)' in txt, f'pastille de provenance : {txt!r}')
    pg.evaluate("() => document.querySelector('.qx-prov [data-a=prov]').click()"); pg.wait_for_timeout(500)
    ln = pg.evaluate("() => [...document.querySelectorAll('.rb-modal .rb-line')].map(b => b.textContent.replace(/\\s+/g, ' ').trim())")
    check(len(ln) == 2 and ln[0].startswith('★ calcul 02') and 'à vérifier' in ln[0] and ln[1].startswith('calcul 01') and 'périmé' in ln[1], f'fenêtre « Calculs gardés » : deux calculs, le dernier en service, le premier périmé (fenêtre changée) {ln}')
    pg.screenshot(path=os.path.join(OUT, 'provenance.png'))
    # ligne v4 (lot 4a) : choisir le premier calcul → le jeu reprend ses valeurs ; un nouveau calcul se range alors à côté
    v2 = pg.evaluate("() => JSON.stringify(SV.app.state.quant[0].values)")
    pg.click('.rb-modal .rb-line:nth-of-type(2)'); pg.wait_for_timeout(300)
    det = pg.evaluate("() => { const e = document.querySelector('.rb-modal .rb-d'); return { t: e.querySelector('.rb-title').textContent.replace(/\\s+/g, ' '), g: e.querySelector('.rb-grid').textContent.replace(/\\s+/g, ' '), acts: [...e.querySelectorAll('.rb-acts button')].map(b => b.textContent) }; }")
    check('calcul 01' in det['t'] and 'Tracé' in det['g'] and 'Fenêtre' in det['g'] and 'Réglages' in det['g'] and 'seuil λ' in det['g'] and 'Choisir' in det['acts'] and 'Comparer avec…' in det['acts'] and 'Mettre à la corbeille…' in det['acts'], f'détail du calcul 01 : source, fenêtre, réglages, actions {det["acts"]}')
    pg.click('.rb-modal [data-a=cmp]'); pg.wait_for_timeout(400)
    cmp = pg.evaluate("() => { const m = document.querySelector('.rb-cmp'); return m ? { t: m.textContent.replace(/\\s+/g, ' ').slice(0, 400), n: m.querySelectorAll('tbody tr').length } : null; }")
    check(cmp is not None and cmp['n'] > 10 and 'corrélation des valeurs' in cmp['t'] and 'calcul 01' in cmp['t'] and 'calcul 02' in cmp['t'], f'« Comparer avec… » : écart par plot et corrélation ({cmp and cmp["n"]} plots)')
    pg.click('.rb-cmp .close'); pg.click('.rb-modal [data-a=choose]'); pg.wait_for_timeout(700)
    ch = pg.evaluate("() => { const d = SV.app.dossier, q = SV.app.state.quant[0], C = SV.Store.computations(d, q); return { same: JSON.stringify(q.values), first: JSON.stringify(C[0].r.outputs.values), rid: q.resultId === C[0].r.id, hash: q.valuesHash === SV.Prov.hashJSON(q.values), comps: C.map(c => [c.n, c.inUse, c.chosen, c.r.status]), by: !!q.choice, trust: SV.Trust.of.quant(d, q, SV.app.provStatus(q)).status, journal: d.journal.some(j => j.action === 'choose') }; }")
    check(ch['same'] == ch['first'] and ch['rid'] and ch['hash'] and ch['comps'] == [[1, True, True, 'current'], [2, False, False, 'kept']] and ch['by'] and ch['journal'], f'« Choisir » le calcul 01 : le jeu reprend ses valeurs, le choix est noté et journalisé {ch["comps"]}')
    check(ch['trust'] == 'stale', f'un calcul retenu dont la fenêtre a changé reste « périmé » ({ch["trust"]})')
    pg.evaluate("() => { const m = document.querySelector('.rb-modal'); if (m) m.remove(); }")
    pg.evaluate("async () => { const A = SV.app; await A.ieegOpen(A.ieegEx().recordings[0], 'ei'); await A.ieegComputeER(true); await new Promise(r => setTimeout(r, 6000)); A.ieegSaveQuant(); }"); pg.wait_for_timeout(2500)
    bs = pg.evaluate("() => { const d = SV.app.dossier, q = SV.app.state.quant[0], C = SV.Store.computations(d, q); return { vals: JSON.stringify(q.values), comps: C.map(c => [c.n, c.inUse, c.r.status]), n: d.results.length }; }")
    check(bs['vals'] == ch['same'] and bs['comps'] == [[1, True, 'current'], [2, False, 'kept'], [3, False, 'kept']], f'nouveau calcul alors qu’un calcul est retenu : gardé à côté, le jeu ne change pas {bs["comps"]}')
    # tableau des résultats de l'exploration
    pg.evaluate("() => { const A = SV.app; A.ieegClose && A.ieegClose(); A.go({ stage: 'ex:' + A.ieegEx().id, view: 'analyses' }); }"); pg.wait_for_timeout(1500)
    bd = pg.evaluate("() => { const b = document.getElementById('resultsBoard'); if (!b) return null; return { rows: [...b.querySelectorAll('tbody tr')].map(tr => tr.querySelector('.rb-m b').textContent), cols: [...b.querySelectorAll('thead th.rb-col b')].map(x => x.textContent), chips: [...b.querySelectorAll('.rb-t .rb-chip')].map(x => x.textContent.trim()), head: b.querySelector('.rb-head').textContent.replace(/\\s+/g, ' ').slice(0, 60) }; }")
    check(bd is not None and bd['rows'] == ['EI'] and bd['cols'] == ['Intercritique'] and bd['chips'] == ['★ 01', '02', '03'], f'« Tracés et résultats » : tableau des résultats, une pastille par calcul gardé {bd}')
    pg.evaluate("() => { SV.Store.editDev(true); window.__r0 = JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => k === '_base' || k === 'revision' || k === 'updated' ? undefined : v); }")
    pg.click('#resultsBoard .rb-t .rb-chip:nth-of-type(3)'); pg.wait_for_timeout(500)
    d3 = pg.evaluate("() => ({ t: (document.querySelector('#rbDetail .rb-title') || {}).textContent || '', src: (document.querySelector('#rbDetail .rb-src') || {}).textContent || '', same: window.__r0 === JSON.stringify(SV.Store.recordOf(SV.app.dossier), (k, v) => k === '_base' || k === 'revision' || k === 'updated' ? undefined : v), und: SV.Store.undeclaredEdits().length })")
    check('calcul 03' in d3['t'] and 'EI ·' in d3['src'] and 'calcul 03 du' in d3['src'] and d3['same'] and d3['und'] == 0, f'pastille choisie : détail et ligne de source ; regarder n’écrit rien ({d3["src"][:70]!r})')
    pg.screenshot(path=os.path.join(OUT, 'resultats.png'))
    pg.click('#rbDetail [data-a=trash]'); pg.wait_for_timeout(600)
    tr = pg.evaluate("() => { const d = SV.app.dossier, q = SV.app.state.quant[0]; return { n: SV.Store.computations(d, q).map(c => c.n), trash: d.trash.filter(t => t.kind === 'result').length, chips: [...document.querySelectorAll('#resultsBoard .rb-t .rb-chip')].map(x => x.textContent.trim()) }; }")
    check(tr['n'] == [1, 2] and tr['trash'] == 1 and tr['chips'] == ['★ 01', '02'], f'« Mettre à la corbeille… » : le calcul 03 part à la corbeille du dossier {tr}')
    # lot 4 (fin) : le calcul en service part aussi à la corbeille (le plus récent gardé prend sa place) ; « Relancer… » reprend les entrées notées
    pg.click('#resultsBoard .rb-t .rb-chip:nth-of-type(1)'); pg.wait_for_timeout(500); pg.click('#rbDetail [data-a=trash]'); pg.wait_for_timeout(700)
    t2 = pg.evaluate("() => { const d = SV.app.dossier, q = SV.app.state.quant[0], C = SV.Store.computations(d, q); return { comps: C.map(c => [c.n, c.inUse, c.chosen, c.r.status]), choice: q.choice, chips: [...document.querySelectorAll('#resultsBoard .rb-t .rb-chip')].map(x => x.textContent.trim()) }; }")
    check(t2['comps'] == [[2, True, False, 'current']] and t2['choice'] is None and len(t2['chips']) == 1 and '02' in t2['chips'][0], f'calcul en service mis à la corbeille : le calcul gardé le plus récent prend sa place, sans être retenu {t2}')
    pg.click('#resultsBoard .rb-t .rb-chip'); pg.wait_for_timeout(500)
    rr = pg.evaluate("async () => { const A = SV.app, d = A.dossier, q = A.state.quant[0], r = SV.Store.resultById(d, q.resultId), rec = A.ieegEx().recordings[0], W = r.inputs.find(x => x.type === 'window'); rec.ei.params.lambda = 99; rec.ei.params.start = 1; rec.ei.params.end = 2; const btn = document.querySelector('#rbDetail [data-a=rerun]'), dis = document.querySelector('#rbDetail [data-a=trash]').disabled; const ok = await A.resultRerun(q, r.id); await new Promise(z => setTimeout(z, 800)); const V = A._iev, P = rec.ei.params; return { btn: !!btn, dis, ok, open: !!(V && V.rec === rec), meth: V && V.meth, lambda: P.lambda === r.params.lambda, win: [P.start, P.end, P.auto], want: [W.t0, W.t1] }; }")
    check(rr['btn'] and rr['dis'] and rr['ok'] and rr['open'] and rr['lambda'] and rr['win'][:2] == rr['want'] and rr['win'][2] is False, f'« Relancer… » : tracé rouvert, réglages et fenêtre du calcul remis dans le panneau ; le seul calcul d’un jeu ne se retire pas seul {rr}')
    pg.evaluate("async () => { const A = SV.app; if (A.ieegClose) await A.ieegClose(); }"); pg.wait_for_timeout(500)
    st = pg.evaluate("() => { const A = SV.app; A.go({ stage: 'ex:' + A.ieegEx().id, view: 'apercu' }); return true; }"); pg.wait_for_timeout(1200)
    # lot 4b : un jeu retiré emporte ses calculs à la corbeille, et les retrouve à la restauration ; calculs sans jeu rangés par le Journal
    rm = pg.evaluate("""() => { const A = SV.app, S = SV.Store, d = A.dossier, q = A.state.quant[0], n0 = d.results.length, nc = S.computations(d, q).length;
      A.wsDiscard('quant', q, 'jeu d’analyses', q.name); const e = d.trash[d.trash.length - 1], n1 = d.results.length, orph1 = S.orphanResults(d).length;
      const ok = S.restoreTrash(d, e.id).ok, back = S.computations(d, d.explorations[0].quant[0]).length;
      const lost = d.explorations[0].quant.splice(0, 1)[0], orph2 = S.orphanResults(d).length; return { n0, nc, n1, orph1, ok, back, orph2 }; }""")
    check(rm['n1'] == rm['n0'] - rm['nc'] and rm['orph1'] == 0 and rm['ok'] and rm['back'] == rm['nc'], f'jeu retiré : ses {rm["nc"]} calculs partent avec lui et reviennent à la restauration {rm}')
    pg.evaluate("() => SV.app.go({ stage: 'dossier', view: 'journal' })"); pg.wait_for_timeout(1200)
    lk = pg.evaluate("() => ({ line: (document.querySelector('.links-card .lk-res') || {}).textContent || '', btn: !!document.querySelector('#lkFix') })")
    check(str(rm['orph2']) in lk['line'] and 'jeu d’analyses n’existe plus' in lk['line'] and lk['btn'], f'Journal › Liens du dossier : {lk["line"]!r}')
    kp = pg.evaluate("""() => { const S = SV.Store, d = SV.app.dossier, t1 = S.addImaging(d, { modality: 'T1', label: 'T1 synthétique', ref: true }), ct = S.addImaging(d, { modality: 'CT', label: 'Scanner synthétique' });
      S.addRegVersion(d, ct, { T: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refId: t1.id, method: 'rapide' }); S.addVolume(d, { kind: 'roi', label: 'Zone d’essai', ml: 3.2 });
      SV.app.go({ stage: 'dossier', view: 'journal' }); const c = document.querySelector('.kp-card'); return c ? { rows: [...c.querySelectorAll('tbody tr')].map(tr => tr.textContent.replace(/\\s+/g, ' ').trim().slice(0, 90)), head: c.textContent.slice(0, 80) } : null; }""")
    check(kp is not None and len(kp['rows']) == 2 and 'Recalage Scanner synthétique → T1 synthétique' in kp['rows'][0] and 'en service' in kp['rows'][0] and 'Volume · ROI' in kp['rows'][1], f'Journal › « Calculs gardés et réutilisés » : recalage en service et volume {kp and kp["rows"]}')
    ly = pg.evaluate("""async () => { const c = document.querySelector('.ly-card'); if (!c) return null; const S = SV.Store, k = (x, v) => x === '_base' || x === 'revision' || x === 'updated' ? undefined : v, r0 = JSON.stringify(S.recordOf(SV.app.dossier), k);
      c.querySelector('[data-a=files]').click(); await new Promise(r => setTimeout(r, 300)); const rows = [...document.querySelectorAll('.modal tbody tr')].map(tr => tr.querySelector('td').textContent); document.querySelectorAll('.modal .close').forEach(b => b.click());
      return { t: c.textContent.replace(/\\s+/g, ' ').slice(0, 160), n: rows.length, sem: rows.filter(p => /episcope-semiology\\/.*_seizure\\.json$/.test(p)).length, sz: SV.app.dossier.seizures.length, id: rows.filter(p => /^sourcedata\\//.test(p)).length, same: r0 === JSON.stringify(S.recordOf(SV.app.dossier), k) }; }""")
    ms = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, k = (x, v) => x === '_base' || x === 'revision' || x === 'updated' ? undefined : v, r0 = JSON.stringify(S.recordOf(A.dossier), k);
      /* répertoire en mémoire, à la forme de File System Access (la page d'essai n'a pas de répertoire à choisir) */
      const mk = () => { const kids = new Map(), h = { kind: 'directory', kids,
        async getDirectoryHandle(n, o) { if (!kids.has(n)) { if (!(o && o.create)) throw new Error('absent : ' + n); kids.set(n, mk()); } return kids.get(n); },
        async getFileHandle(n, o) { if (!kids.has(n)) { if (!(o && o.create)) throw new Error('absent : ' + n); kids.set(n, { kind: 'file', text: '' }); } const f = kids.get(n); return { async createWritable() { let t = ''; return { async write(x) { t += x; }, async close() { f.text = t; } }; }, async getFile() { return { async text() { return f.text; } }; } }; },
        async removeEntry(n) { if (!kids.has(n)) throw new Error('absent : ' + n); kids.delete(n); }, async *entries() { for (const e of kids) yield e; } }; return h; }, root = mk();
      const r = await A.layoutMeasureIn(root), left = []; for await (const [n] of root.entries()) if (/^episcope_essai_rangement/.test(n)) left.push(n);
      const lib = await root.getDirectoryHandle('fausse_bibliotheque', { create: true }); await (await (await lib.getFileHandle('episcope_library.json', { create: true })).createWritable()).close(); let refused = false; try { await A.layoutMeasureIn(lib); } catch (e) { refused = /bibliothèque/.test(e.message); }
      const inLib = []; for await (const [n] of lib.entries()) inLib.push(n); await root.removeEntry('fausse_bibliotheque', { recursive: true });
      return { r, left: left.length, refused, inLib, html: A.layoutMeasureHtml(r).replace(/<[^>]+>/g, ''), same: r0 === JSON.stringify(S.recordOf(A.dossier), k) }; }""")
    check(ms['r']['same'] and ms['r']['removed'] and ms['left'] == 0 and ms['r']['n'] >= 8 and ms['refused'] and ms['inLib'] == ['episcope_library.json'] and ms['same'] and 'relecture identique' in ms['html'], f'« Mesurer sur un répertoire… » : {ms["r"]["n"]} fichiers écrits, relus à l’identique, retirés ; une bibliothèque est refusée ; le dossier n’a pas changé')
    check(ly is not None and 'relecture identique' in ly['t'] and ly['n'] >= 8 and ly['sem'] == ly['sz'] and ly['id'] == 1 and ly['same'], f'Journal › « Rangement en fichiers » : essai à blanc, {ly and ly["n"]} fichiers, une crise par fichier, relecture identique, rien d’écrit')
    pg.click('#lkFix'); pg.wait_for_timeout(1800)
    af = pg.evaluate("() => ({ orph: SV.Store.orphanResults(SV.app.dossier).length, trash: SV.app.dossier.trash.filter(t => t.kind === 'result').length, dangling: SV.Store.linkCheck(SV.app.dossier).dangling.length })")
    check(af['orph'] == 0 and af['trash'] >= 2 and af['dangling'] == 0, f'« Remettre en ordre… » : calculs sans jeu rangés à la corbeille, aucun lien rompu {af}')
    # v2.1.1 : EI d'un tracé dont la crise est active → jeu rattaché à la crise, rangé avec les analyses critiques de la carte
    sz = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, ex = A.ieegEx(), rec = ex.recordings[0], z = S.addSeizure(A.dossier, ex.id, { label: 'Crise 1' });
      S.recSetSeizure(rec, z.id); await A.ieegOpen(rec, 'ei'); await A.ieegComputeER(true); await new Promise(r => setTimeout(r, 6000)); A.ieegSaveQuant();
      const q = A.state.quant.find(x => x.id === rec.ei.quantId), card = A.recPostHtml ? A.recPostHtml(rec, ex, { kind: 'seeg' }, 'ict') : '';
      return { q: q && q.seizureId, z: z.id, inter: A.recPostHtml ? A.recPostHtml(rec, ex, { kind: 'seeg' }, 'inter').includes(q.id) : false, ict: card.includes(q.id) }; }""")
    check(sz['q'] == sz['z'] and sz['ict'] and not sz['inter'], f'EI rattaché à la crise active, dans les analyses critiques de la carte : {sz}')
    # lot 3i — le tracé dans la crise : un tracé importé couvre l'heure d'une crise saisie sans lui → « Tracé à rattacher », début posé à l'heure saisie
    tr = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, d = A.dossier, ex = A.ieegEx(), rec = ex.recordings[0], sleep = ms => new Promise(r => setTimeout(r, ms)); if (A._iev) A.ieegClose();
      if (!rec.clock || !rec.clock.start) rec.clock = { start: '2021-06-02T10:00:00', blocks: [{ t0: 0, t1: rec.duration || 120, r0: 0 }] };
      const z2 = S.addSeizure(d, ex.id, { label: 'Crise après coup', datetime: S.clockAbs(rec.clock, 20).slice(0, 19) }), z3 = S.addSeizure(d, ex.id, { label: 'Crise sans tracé', datetime: '2021-07-01T08:00:00' });
      A.go({ seizureId: z3.id }); await sleep(1500); const b3 = document.getElementById('btnTrace'), none = { hidden: b3.hidden, txt: b3.textContent, line: (document.querySelector('#viewStatus .vs-trace') || {}).textContent || '' };
      b3.click(); await sleep(300); none.menu = [...document.querySelectorAll('.ctx-item')].map(x => x.textContent.slice(0, 28)); A.closeMenu && A.closeMenu();
      A.go({ seizureId: z2.id }); await sleep(1500); const b = document.getElementById('btnTrace'), cov = { state: S.seizureTrace(d, ex, z2).state, txt: b.textContent, line: (document.querySelector('#viewStatus .vs-trace') || {}).textContent || '' };
      b.click(); await sleep(300); const it = [...document.querySelectorAll('.ctx-item')].find(x => /Rattacher/.test(x.textContent)); cov.item = it ? it.textContent : ''; if (it) it.click(); await sleep(2000);
      const t = S.seizureTrace(d, ex, z2), V = A._iev; return { none, cov, after: { state: t.state, onset: t.onset, btn: document.getElementById('btnTrace').textContent, dock: !!(V && V.docked), open: V ? (V.el.querySelector('.ie-dock') || {}).textContent : '', line: (document.querySelector('#viewStatus .vs-trace') || {}).textContent || '' } }; }""")
    check(not tr['none']['hidden'] and tr['none']['txt'] == 'Tracé…' and 'Sans tracé' in tr['none']['line'] and any(m.startswith('Importer le tracé') for m in tr['none']['menu']) and any(m.startswith('Choisir un tracé') for m in tr['none']['menu']) and any(m.startswith('Sans tracé') for m in tr['none']['menu']), f'crise sans tracé : le bouton dit ce qui manque et propose un tracé de l’exploration, l’import ou la lecture sans tracé {tr["none"]}')
    check(tr['cov']['state'] == 'covering' and tr['cov']['txt'] == 'Tracé à rattacher' and 'Tracé à rattacher' in tr['cov']['line'] and '20,0 s' in tr['cov']['item'], f'tracé importé après coup : « {tr["cov"]["item"][:70]} »')
    check(tr['after']['state'] == 'linked' and tr['after']['onset'] == 20 and tr['after']['btn'] == 'Tracé' and tr['after']['dock'] and tr['after']['open'] == '⤢' and 'début marqué à 20,0 s' in tr['after']['line'], f'« Rattacher » : début posé à l’heure saisie, tracé ouvert à côté des vues de la crise {tr["after"]}')
    errs = [e for e in errs if 'favicon' not in e]
    check(not errs, 'aucune erreur dans la console' + ('' if not errs else ' : ' + ' | '.join(errs[:5])))
    # ligne v4, lot 6c : un sujet rangé en fichiers — bibliothèque « répertoire » jouée par un répertoire en mémoire (même forme que File System Access)
    fs = pg.evaluate("""async () => { const A = SV.app, L = SV.Library, S = SV.Store, d = A.dossier, sleep = ms => new Promise(r => setTimeout(r, ms)); await A.flushSave();
      const mk = () => { const kids = new Map(); return { kind: 'directory', kids,
        async getDirectoryHandle(n, o) { if (!kids.has(n)) { if (!(o && o.create)) throw new Error('absent : ' + n); kids.set(n, mk()); } const k = kids.get(n); if (k.kind !== 'directory') throw new Error('pas un répertoire : ' + n); return k; },
        async getFileHandle(n, o) { if (!kids.has(n)) { if (!(o && o.create)) throw new Error('absent : ' + n); kids.set(n, { kind: 'file', blob: new Blob([]) }); } const f = kids.get(n); if (f.kind !== 'file') throw new Error('pas un fichier : ' + n);
          return { kind: 'file', async createWritable() { const parts = []; return { async write(x) { parts.push(x); }, async close() { f.blob = new Blob(parts); } }; }, async getFile() { return f.blob; } }; },
        async removeEntry(n) { if (!kids.has(n)) throw new Error('absent : ' + n); kids.delete(n); }, async *entries() { for (const [n, k] of kids) yield [n, k.kind === 'file' ? { kind: 'file', name: n } : k]; } }; };
      const tree = (dir, pre, out) => { for (const [n, k] of dir.kids) { const p = pre ? pre + '/' + n : n; if (k.kind === 'file') out.push(p); else tree(k, p, out); } return out; };
      const keep = { mode: L.mode, root: L.root, dirs: L.dirs, rootName: L.rootName }, root = mk(), out = {}, rec = () => JSON.stringify(S.recordOf(d)), strip = x => JSON.stringify(JSON.parse(x), (k, v) => k === 'revision' || k === 'updated' || k === 'writer' || k === 'journal' || k === '_base' || k === '_snap' || k === '_readonly' || k === '_migrated' ? undefined : v);
      L.mode = 'folder'; L.root = root; L.dirs = new Map(); L.rootName = 'essai';
      try {
        // 4.0.0 : un sujet naît dans l'arbre BIDS ; ici une bibliothèque d'avant, ramenée à un seul fichier par sujet, pour essayer la conversion
        await L.saveSettings({ layout: 'single' }); L._nlRoot = null;
        d._snap = 'manual'; const r0 = await L.save(d); const sub = [...root.kids.keys()].find(n => root.kids.get(n).kind === 'directory'), dir = root.kids.get(sub); out.single = { ok: r0.ok, files: tree(dir, '', []).filter(p => !p.startsWith('.episcope/') && !p.startsWith('history/')) };
        let steps = 0; L.onLayoutStep = () => { steps++; }; const before = rec(), r1 = await L.toFiles(d), T = tree(root, '', []).filter(p => !/dataset_description\\.json$/.test(p)), TS = tree(dir, '', []), stub = JSON.parse(await dir.kids.get('dossier.json').blob.text());
        // lot 6i : les fichiers du dossier sont à la racine de la bibliothèque, plus rien de la découpe dans le répertoire du sujet
        out.root = { tree: stub.tree, of: L.treeOf(d), inSubject: TS.filter(p => /^(sourcedata|derivatives\\/episcope-)/.test(p)).length, desc: tree(root, '', []).filter(p => /^derivatives\\/episcope-[a-z-]+\\/dataset_description\\.json$/.test(p)).length, ignore: root.kids.has('.bidsignore') && (t => /^\\.episcope\\/$/m.test(t) && /^\\*\\/\\.episcope\\/$/m.test(t))(await root.kids.get('.bidsignore').blob.text()), subs: [...new Set(T.filter(p => /^(sourcedata|derivatives)\\//.test(p)).map(p => (/\\/(sub-[A-Za-z0-9]+)\\//.exec(p) || [])[1]))] };
        L.onLayoutStep = null; out.files = { ok: r1.ok, n: r1.files, steps, reason: r1.reason || '', layout: stub.layout, minReader: stub.minReader, man: Object.keys(stub.manifest).length, onDisk: T.filter(p => /^(sourcedata|derivatives\\/episcope-|\\.episcope\\/trash)/.test(p)).length, legacy: TS.includes('.episcope/legacy/dossier.json'), idOnlyInSource: T.filter(p => /identity/.test(p)).every(p => p.startsWith('sourcedata/')), sameContent: strip(before) === strip(rec()), stubHasNoData: !('seizures' in stub) && !('explorations' in stub) };
        // lot 6h : valeurs d'un calcul en table ; tables BIDS à côté des tracés, à la demande
        { const st0 = await L.tablesState(d), w = await L.writeTables(d), st1 = await L.tablesState(d), T3 = tree(dir, '', []), w2 = await L.writeTables(d);
          out.h = { tsv: T.filter(p => /_quant\\.tsv$/.test(p)).length, json: T.filter(p => /_quant\\.json$/.test(p)).length, n: st0.n, stale0: st0.stale.length, wrote: w.wrote, stale1: st1.stale.length, onDisk: T3.filter(p => /_(events|channels)\\.tsv$/.test(p)).length, again: w2.wrote, skipped: st0.skipped, notData: !S.bundlePolicy((st0.stale[0] || { path: 'ses-x/ieeg/a_events.tsv' }).path, false) }; }
        const li = await L.list(); out.list = { n: li.length, pseudo: li[0] && li[0].pseudo === S.summary(d).pseudo, raw: strip(JSON.stringify(await L.loadRaw(d.id))) === strip(rec()) };
        const d2 = await L.load(d.id); out.reload = { layout: L.layoutOf(d2), same: strip(JSON.stringify(S.recordOf(d2))) === strip(rec()), listed: (await L.listFiles(d)).filter(p => /^sourcedata|^derivatives\\/episcope-/.test(p)).length };
        const z = d.seizures[0], lab = z.label; A.edit({ kind: 'seizure', id: z.id, text: 'essai du rangement' }, () => { z.label = lab + ' (essai)'; }); const r2 = await L.save(d); out.one = { ok: r2.ok, wrote: d._wrote, total: Object.keys(d._files).length, hist: tree(dir, '', []).filter(p => p.startsWith('history/')).length };
        const d3 = await L.load(d.id); out.one.read = d3.seizures.find(x => x.id === z.id).label === lab + ' (essai)';
        // un autre poste enregistre la même crise entre-temps : conflit (lot 6f : nommé), rien d'écrasé ; « Écraser avec ma version » reprend
        const other = async fn => { const o = await L.load(d.id); fn(o); o._snap = 'manual'; const r = await L.save(o); return { ok: r.ok, rev: o.revision }; };
        const oth = await other(o => { o.seizures.find(x => x.id === z.id).label = 'renommée ailleurs'; S.addExam(o, { kind: 'eeg', date: '2025-06-01', title: 'ajouté ailleurs' }); });
        A.edit({ kind: 'seizure', id: z.id, text: 'essai du rangement' }, () => { z.label = lab; }); const r3 = await L.save(d); out.conflict = { ok: r3.ok, conflict: !!r3.conflict, parts: r3.parts, kept: oth.ok && JSON.parse(await dir.kids.get('dossier.json').blob.text()).revision === oth.rev };
        d._base = oth.rev; const r4 = await L.save(d), d8 = await L.load(d.id); out.after = { ok: r4.ok, wrote: d._wrote, mine: d8.seizures.find(x => x.id === z.id).label === lab && !d8.exams.some(x => x.title === 'ajouté ailleurs'), same: strip(JSON.stringify(S.recordOf(d8))) === strip(rec()) };
        // enregistrement interrompu : pending.json écrit, rien de posé — la lecture suivante le termine
        { const Y = SV.Layout, st = JSON.parse(await dir.kids.get('dossier.json').blob.text()), szp = Object.keys(st.manifest).find(p => /_seizure\\.json$/.test(p)), node = szp.split('/').reduce((k, n) => k.kids ? k.kids.get(n) : k, root), f = JSON.parse(await node.blob.text()); f.data.label = 'reprise après interruption'; const st2 = JSON.parse(JSON.stringify(st)); st2.revision += 1; st2.manifest[szp] = Y.hash(f);
          await (await (await (await dir.getDirectoryHandle('.episcope', { create: true })).getFileHandle('pending.json', { create: true })).createWritable()).close(); dir.kids.get('.episcope').kids.get('pending.json').blob = new Blob([JSON.stringify({ revision: st2.revision, stub: st2, files: { [szp]: Y.text(f) }, removed: [] })]);
          const d4 = await L.load(d.id); out.torn = { label: d4.seizures.some(x => x.label === 'reprise après interruption'), pendingLeft: dir.kids.get('.episcope').kids.has('pending.json'), rev: JSON.parse(await dir.kids.get('dossier.json').blob.text()).revision === st2.revision };
          f.data.label = lab; const st3 = JSON.parse(JSON.stringify(st2)); st3.manifest[szp] = Y.hash(f); node.blob = new Blob([Y.text(f)]); dir.kids.get('dossier.json').blob = new Blob([JSON.stringify(st3)]); d._base = st3.revision; d.revision = st3.revision; d._files[szp] = st3.manifest[szp]; }
        // lot 6d : état d'affichage par utilisateur ; sans utilisateur, le fichier commun
        { const u0 = localStorage.getItem('sv_user'); out.view = { none: (localStorage.removeItem('sv_user'), L.viewPath()) }; localStorage.setItem('sv_user', 'Dr Essai/1'); out.view.user = L.viewPath(); d.ui = Object.assign({}, d.ui, { essaiVue: Date.now() }); await L.saveView(d); out.view.written = tree(dir, '', []).filter(p => /^\\.episcope\\/users\\//.test(p));
          const d5 = await L.load(d.id); out.view.read = !!(d5.ui && d5.ui.essaiVue === d.ui.essaiVue); localStorage.setItem('sv_user', 'Autre'); const d6 = await L.load(d.id); out.view.otherStartsFromCommon = !(d6.ui && d6.ui.essaiVue === d.ui.essaiVue); if (u0 == null) localStorage.removeItem('sv_user'); else localStorage.setItem('sv_user', u0); delete d.ui.essaiVue; }
        const r5 = await L.toSingle(d), T2 = tree(dir, '', []), full = JSON.parse(await dir.kids.get('dossier.json').blob.text());
        out.back = { ok: r5.ok, layout: L.layoutOf(d), full: !full.layout && Array.isArray(full.seizures), left: T2.filter(p => /^(sourcedata|derivatives\\/episcope-)/.test(p)).length, trashed: T2.filter(p => /^trash\\/(sourcedata|derivatives\\/episcope-)/.test(p)).length, same: strip(JSON.stringify((await L.load(d.id)) && S.recordOf(await L.load(d.id)))) === strip(rec()) };
        // dossier d'avant, qui porte encore son état d'affichage dans dossier.json et n'a pas de fichier d'affichage : le premier enregistrement l'écrit à sa place
        { const E = dir.kids.get('.episcope'); E.kids.delete('affichage.json'); E.kids.delete('users'); full.ui = Object.assign({}, full.ui, { essaiAvant: 7 }); dir.kids.get('dossier.json').blob = new Blob([JSON.stringify(full)]);
          const d7 = await L.load(d.id), had = !!(d7.ui && d7.ui.essaiAvant === 7); d7._snap = 'manual'; const r7 = await L.save(d7), now = JSON.parse(await dir.kids.get('dossier.json').blob.text()), vf = E.kids.get('affichage.json');
          out.legacyView = { had, ok: r7.ok, outOfRecord: !('ui' in now), written: !!vf && JSON.parse(await vf.blob.text()).ui.essaiAvant === 7 }; }
        // lot 6f : deux postes sur le même sujet — chacun son objet : les deux séries de modifications sont réunies, en un fichier puis en fichiers
        { const hist = () => tree(dir, '', []).filter(p => /^history\\/.*\\.merge\\./.test(p)).length, run = async tag => { const a = await L.load(d.id), b = await L.load(d.id), za = a.seizures[0], h0 = hist();
            S.addExam(b, { kind: 'eeg', date: '2025-06-02', title: 'ailleurs ' + tag }); b.seizures[b.seizures.length - 1].note = 'note ailleurs ' + tag; const rb = await L.save(b);
            za.label = 'ici ' + tag; S.log(a, 'edit', 'essai', 'x-' + tag, 'ici ' + tag, 'A'); const ra = await L.save(a), c = await L.load(d.id), h1 = hist() - h0;
            za.note = 'encore ici ' + tag; const ra2 = await L.save(a), c2 = await L.load(d.id);
            return { b: rb.ok, ok: ra.ok, merged: !!ra.merged, parts: ra.merged && ra.merged.parts, rev: c.revision === b.revision + 1, both: c.exams.some(x => x.title === 'ailleurs ' + tag) && c.seizures[0].label === 'ici ' + tag && c.seizures[c.seizures.length - 1].note === 'note ailleurs ' + tag, hist: h1,
              again: ra2.ok && !!ra2.merged && c2.seizures[0].note === 'encore ici ' + tag && c2.exams.filter(x => x.title === 'ailleurs ' + tag).length === 1, layout: L.layoutOf(c2), journal: c2.journal.filter(j => j.text === 'ici ' + tag).length }; };
          out.merge1 = await run('un'); const f = await L.load(d.id); out.mergeToFiles = (await L.toFiles(f)).ok; out.merge2 = await run('deux'); }
        // lot 6f : un changement de référence d'imagerie n'est jamais réuni avec autre chose
        { const a = await L.load(d.id), b = await L.load(d.id), ims = b.imaging.filter(x => !x.derived), cur = S.refImaging(b), nxt = ims.find(x => x !== cur);
          if (nxt) { S.setReference(b, nxt); const rb = await L.save(b); S.addExam(a, { kind: 'eeg', date: '2025-06-05', title: 'ici, pendant le changement de référence' }); const ra = await L.save(a); out.refGuard = { b: rb.ok, conflict: !!ra.conflict, parts: ra.parts };
            const o2 = await L.load(d.id); S.setReference(o2, o2.imaging.find(x => x.id === cur.id)); await L.save(o2); } else out.refGuard = { skipped: true }; }
        // lot 6g : toute la bibliothèque d'un coup — un second sujet, un aller, un retour
        { const n2 = S.newDossier({ pseudo: 'AUTRE' }); n2.subject = S.makeSubject('HFAR', 77); await L.save(n2); let steps = 0;
          const l0 = (await L.list()).map(x => x.layout).sort(), a1 = await L.convertAll('files', { onStep: () => { steps++; } }), l1 = (await L.list()).map(x => x.layout), a2 = await L.convertAll('files');
          // lot 6i : la bibliothèque passée à l'arbre, un sujet créé ensuite y naît ; un code en double est refusé ; la suppression définitive emporte les fichiers de la racine
          const n3 = S.newDossier({ pseudo: 'NE' }); n3.subject = S.makeSubject('HFAR', 78); await L.save(n3); const born = { tree: L.treeOf(n3), atRoot: tree(root, '', []).some(p => /^sourcedata\\/sub-HFAR0078\\//.test(p)), setting: ((await L.settings()) || {}).layout };
          const a3 = await L.convertAll('single'), l3 = (await L.list()).map(x => x.layout), setting3 = ((await L.settings()) || {}).layout;
          const n4 = S.newDossier({ pseudo: 'DOUBLE' }); n4.subject = S.makeSubject('HFAR', 77); await L.save(n4); const m2 = await L.load(n2.id), t2 = await L.toFiles(m2), t4 = await L.toFiles(n4), still = (await L.load(n2.id)).patient.pseudo === 'AUTRE', lay4 = L.layoutOf(n4);
          const rootOf = lab => tree(root, '', []).filter(p => /^(sourcedata|derivatives)\\//.test(p) && p.includes('/' + lab + '/')).length, before = rootOf('sub-HFAR0077'); await L.purge(n2.id); const after = rootOf('sub-HFAR0077'), gone = !(await L.list()).some(x => x.id === n2.id);
          out.all = { l0, a1, l1, a2, a3, l3, steps, read: still, born, setting3, dup: { first: t2.ok, second: t4.ok, why: t4.reason || '', lay4 }, purge: { before, after, gone } }; }
          // lot 6 (fin) : le répertoire d'un sujet prend son nom BIDS — copie, relecture, puis retrait de l'ancien
          { const nd = S.newDossier({ pseudo: 'ANCIEN' }); await L.save(nd); await L.writeFile(nd, 'imaging/x.nii.gz', new Blob([new Uint8Array(7)])); const st0 = await L.dirState(nd), r0 = await L.renameDir(nd);
            nd.subject = S.makeSubject('HFAR', 88); await L.save(nd); const st1 = await L.dirState(nd), steps2 = [], r1 = await L.renameDir(nd, { onStep: (k, n) => steps2.push(k + '/' + n) });
            const names = []; for await (const [n] of root.entries()) names.push(n); const f = await L.readFile(nd, 'imaging/x.nii.gz'), back = await L.load(nd.id);
            out.dir = { st0, r0: [r0.ok, r0.why || ''], st1, r1, steps: steps2.length, old: names.includes(st1.from), neu: names.includes('sub-HFAR0088'), size: f && f.size, pseudo: back && back.patient.pseudo, again: !!(await L.renameDir(nd)).same }; }
        // lot 6f, dans l'application : l'enregistrement différé réunit, le sujet est relu, la fusion est dite
        { const d0 = A.dossier, said = []; const t0 = A.toast; A.toast = function (m, ms) { said.push(String(m)); return t0.call(this, m, ms); };
          await other(o => { S.addExam(o, { kind: 'eeg', date: '2025-06-03', title: 'ailleurs, application' }); });
          A.edit({ kind: 'exam', text: 'essai de fusion' }, () => { S.addExam(d0, { kind: 'eeg', date: '2025-06-04', title: 'ici, application' }); }); await A.flushSave(); await sleep(2500); A.toast = t0;
          const dn = A.dossier; out.app = { reloaded: dn !== d0 && dn.id === d0.id, both: dn.exams.some(x => x.title === 'ailleurs, application') && dn.exams.some(x => x.title === 'ici, application'), said: said.filter(x => /réunies/.test(x)).map(x => x.slice(0, 200)), state: A._saveState }; }
      } catch (e) { out.err = String(e && e.stack || e).slice(0, 400); }
      finally { L.mode = keep.mode; L.root = keep.root; L.dirs = keep.dirs; L.rootName = keep.rootName; }
      return out; }""")
    check(not fs.get('err') and fs['single']['ok'] and 'dossier.json' in fs['single']['files'], f'bibliothèque dans un répertoire (en mémoire) : enregistrement ordinaire en un seul fichier {fs.get("err") or fs["single"]}')
    F = fs.get('files') or {}
    check(F.get('ok') and F.get('layout') == 'files' and F.get('minReader') == '4.0.0' and F.get('man') == F.get('n') and F.get('onDisk') == F.get('n') and F.get('n', 0) >= 8 and F.get('legacy') and F.get('idOnlyInSource') and F.get('sameContent') and F.get('stubHasNoData'), f'« Ranger ce sujet en fichiers » : {F.get("n")} fichiers écrits et relus à l’identique, dossier d’origine gardé, fiche d’index sans donnée, identité dans sourcedata seulement {F}')
    check(fs.get('list', {}).get('n') == 1 and fs['list']['pseudo'] and fs['list']['raw'] and fs['reload']['layout'] == 'files' and fs['reload']['same'] and fs['reload']['listed'] == 0, f'sujet rangé en fichiers : listé, relu à l’identique, ses fichiers de découpage hors des fichiers de données {fs.get("list")} {fs.get("reload")}')
    H = fs.get('h') or {}
    check(H.get('tsv', 0) >= 1 and H.get('tsv') <= H.get('json', 0) and H.get('stale0') == H.get('n') and H.get('wrote') == H.get('n') and H.get('stale1') == 0 and H.get('onDisk') == H.get('n') and H.get('again') == 0 and H.get('notData'), f'un calcul = une table .tsv et sa fiche .json ; tables BIDS des tracés écrites à la demande, une seule fois, hors des archives {H}')
    O = fs.get('one') or {}
    check(O.get('ok') and O.get('read') and 1 <= O.get('wrote', 0) <= 4 and O.get('wrote', 99) < O.get('total', 0) and O.get('hist', 0) >= 1, f'une crise renommée : {O.get("wrote")} fichiers réécrits sur {O.get("total")}, relue du disque ; l’historique garde un dossier entier {O}')
    check(fs.get('conflict', {}).get('conflict') and not fs['conflict']['ok'] and fs['conflict']['kept'] and any('crise' in x for x in fs['conflict'].get('parts') or []) and fs.get('after', {}).get('ok') and fs['after']['mine'] and fs['after']['same'], f'la même crise modifiée ailleurs entre-temps : conflit nommé, rien d’écrasé ; « Écraser avec ma version » rend exactement notre dossier {fs.get("conflict")} {fs.get("after")}')
    for k, how in (('merge1', 'un seul fichier'), ('merge2', 'rangé en fichiers')):
        M = fs.get(k) or {}
        check(M.get('b') and M.get('ok') and M.get('merged') and M.get('both') and M.get('rev') and M.get('hist') == 1 and 'bilans' in (M.get('parts') or []) and M.get('again') and M.get('journal') == 1, f'deux postes, chacun son objet ({how}) : modifications réunies, état d’ailleurs gardé dans l’historique, un enregistrement de plus avant de recharger ne perd rien {M}')
    RG = fs.get('refGuard') or {}
    check(RG.get('skipped') or (RG.get('b') and RG.get('conflict') and any('référence' in x for x in RG.get('parts') or [])), f'référence d’imagerie changée ailleurs : pas de fusion, conflit nommé {RG}')
    AP = fs.get('app') or {}
    check(AP.get('reloaded') and AP.get('both') and len(AP.get('said') or []) == 1 and 'bilans' in AP['said'][0] and AP.get('state') == 'saved', f'dans l’application : enregistrement réuni avec celui d’un autre poste, sujet relu, fusion dite une fois {AP}')
    RT = fs.get('root') or {}
    check(RT.get('tree') == 'root' and RT.get('of') == 'root' and RT.get('inSubject') == 0 and RT.get('desc', 0) >= 5 and RT.get('ignore') and len(RT.get('subs') or []) == 1, f'arbre à la racine : fichiers du dossier dans derivatives/ et sourcedata/ de la bibliothèque, un seul sub-…, une description par dossier de dérivés {RT}')
    AL = fs.get('all') or {}
    check((AL.get('born') or {}).get('tree') == 'root' and AL['born']['atRoot'] and AL['born']['setting'] == 'root' and AL.get('setting3') == 'single', f'bibliothèque passée à l’arbre : un sujet créé ensuite y naît ; revenue à un seul fichier : réglage retiré {AL.get("born")} {AL.get("setting3")}')
    DU = AL.get('dup') or {}
    check(DU.get('first') and DU.get('second') is False and 'même code' in DU.get('why', '') and DU.get('lay4') == 'single' and AL.get('read'), f'deux sujets du même code : le second est refusé et reste en un seul fichier, le premier est intact {DU}')
    PU = AL.get('purge') or {}
    DR = fs.get('dir') or {}
    check(DR.get('r0') == [False, 'sujet sans code'] and DR['st1']['from'].startswith('patient-') and DR['st1']['to'] == 'sub-HFAR0088' and DR['r1'].get('ok') and DR['r1']['files'] >= 2 and DR['steps'] == DR['r1']['files'] and not DR['old'] and DR['neu'] and DR['size'] == 7 and DR['pseudo'] == 'ANCIEN' and DR['again'], f'répertoire d’un sujet renommé en sub-<code> : fichiers recopiés et relus, ancien retiré ensuite {DR}')
    check(PU.get('before', 0) > 0 and PU.get('after') == 0 and PU.get('gone'), f'suppression définitive d’un sujet : ses fichiers de la racine partent avec lui {PU}')
    check(AL.get('l0') == ['files', 'single'] and AL['a1']['done'] == 1 and AL['a1']['already'] == 1 and AL['l1'] == ['files', 'files'] and AL['a2']['done'] == 0 and AL['a2']['already'] == 2 and AL['a3']['done'] == 3 and AL['l3'] == ['single', 'single', 'single'] and not AL['a1']['skipped'] and AL['steps'] >= 2 and AL['read'], f'toute la bibliothèque : chaque sujet rangé en fichiers puis ramené à un seul fichier, ceux qui le sont déjà laissés {AL}')
    check(fs.get('mergeToFiles') and (fs.get('merge2') or {}).get('layout') == 'files', 'la fusion garde le rangement en fichiers du sujet')
    check(fs.get('torn', {}).get('label') and not fs['torn']['pendingLeft'] and fs['torn']['rev'], f'enregistrement interrompu (préparé, pas posé) : terminé à la lecture suivante {fs.get("torn")}')
    Vw = fs.get('view') or {}
    check(Vw.get('none') == '.episcope/affichage.json' and Vw.get('user') == '.episcope/users/Dr Essai_1/affichage.json' and Vw.get('written') == ['.episcope/users/Dr Essai_1/affichage.json'] and Vw.get('read') and Vw.get('otherStartsFromCommon'), f'état d’affichage par utilisateur : son fichier, relu par lui, pas par un autre ; sans utilisateur, le fichier commun {Vw}')
    LV = fs.get('legacyView') or {}
    check(LV.get('had') and LV.get('ok') and LV.get('outOfRecord') and LV.get('written'), f'dossier d’avant sans fichier d’affichage : son état d’affichage quitte dossier.json et est écrit dans affichage.json au premier enregistrement {LV}')
    check(F.get('steps') == F.get('n'), f'conversion : avancement dit fichier par fichier ({F.get("steps")} sur {F.get("n")})')
    Bk = fs.get('back') or {}
    check(Bk.get('ok') and Bk.get('layout') == 'single' and Bk.get('full') and Bk.get('left') == 0 and Bk.get('trashed', 0) >= 8 and Bk.get('same'), f'« Revenir à un seul fichier » : dossier entier, fichiers du découpage dans trash/, contenu identique {Bk}')
    b.close()
print(f"\n{'ÉCHECS : ' + str(len(fails)) if fails else 'tout est ok'}")
sys.exit(1 if fails else 0)
