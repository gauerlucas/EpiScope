#!/usr/bin/env python3
"""Ligne v4, lot 4g — réglages d'une méthode tirés du registre, panneau commun d'une méthode nouvelle (Chromium headless,
   Playwright ; données synthétiques) : panneau de l'EI dont ν, λ, τ, H, D et secteur viennent de la fiche (curseurs en direct,
   bornes, « défaut » qui redonne les mêmes valeurs) ; méthode d'essai inscrite dans la page (SV.Prov.register) : onglet,
   entrées, formulaire, « Calculer », réglage changé = calcul à refaire, enregistrement comme calcul gardé avec réglages,
   fenêtre, voies et durée ; regarder et calculer n'écrivent rien.
   python3 tools/tests/test_method_panel_ui.py   (après python3 tools/build.py)"""
import os, sys, json, glob, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FX = json.load(open(os.path.join(ROOT, 'tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json'), encoding='utf-8'))
TMP = tempfile.mkdtemp(prefix='episcope-methode-')
PLAN = [{'e': 'B’', 'n': 6, 'role': 'ez', 't': 30.0, 'gain': [1, 0.8, 0.4]}, {'e': 'A’', 'n': 6, 'role': 'ez', 't': 31.0, 'gain': [0.8, 0.5]}, {'e': 'TB’', 'n': 6, 'role': 'none'}, {'e': 'TP’', 'n': 6, 'role': 'none'}]
JS = "import { synthSeizure, writeBrainVision } from '%s'; const r = synthSeizure({ plan: JSON.parse(process.argv[2]), fs: 512, dur: 70, end: 55 }); writeBrainVision(process.argv[1], 'sub-synt_task-ictal_run-01', r);" % os.path.join(ROOT, 'tools/tests/synth_seeg.mjs')
subprocess.run(['node', '--input-type=module', '-e', JS, TMP, json.dumps(PLAN)], check=True)
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1600, 'height': 950}, locale='fr-FR'); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500)
    ids = pg.evaluate("""async (E) => { const S = SV.Store, L = SV.Library, d = S.newDossier({ pseudo: 'METHODE' }), ex = S.addExploration(d, { kind: 'seeg', start: '2026-04-06' });
      ex.electrodes = E.map(e => { const c = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [+(e.target[0] - 3.5 * k).toFixed(2), e.target[1], e.target[2]]); return Object.assign({}, e, { nContacts: 8, real: { contacts: c, tip: c[0], entry: c[7], n: 8, source: 'manual' } }); });
      const z = S.addSeizure(d, ex.id, { datetime: '2026-04-08T03:12' }); await L.save(d); await SV.app.openDossier(d.id, { quiet: true }); return { ex: ex.id, z: z.id }; }""", FX['electrodes'])
    pg.wait_for_timeout(1500)
    pg.evaluate("id => { SV.app.go({ stage: 'ex:' + id, view: 'analyses' }); const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'mFiles'; document.body.appendChild(i); }", ids['ex']); pg.wait_for_timeout(900)
    pg.set_input_files('#mFiles', sorted(glob.glob(os.path.join(TMP, '*'))))
    pg.evaluate("async () => { const A = SV.app; await A.ieegImport([...document.getElementById('mFiles').files]); await A.ieegOpen(A.ieegEx().recordings[0], 'ei'); }"); pg.wait_for_timeout(1500)
    # ---------------------------------------------------------------- EI : réglages tirés de la fiche du registre
    f = pg.evaluate("""() => { const V = SV.app._iev, s = V.sb || V.side, q = x => s.querySelector(x), a = (x, n) => q(x) && q(x).getAttribute(n);
      return { ph: !!q('.mf-g[data-g=ph]'), title: (q('.mf-g[data-g=ph] .ie-sh') || {}).textContent, nu: [a('.p-nu', 'type'), a('.p-nu', 'min'), a('.p-nu', 'max'), a('.p-nu', 'step'), q('.p-nu').value], lambda: [a('.p-lambda', 'min'), a('.p-lambda', 'max'), q('.p-lambda').value],
        tau: [a('.p-tau', 'type'), a('.p-tau', 'min'), q('.p-tau').value], H: q('.p-H').value, def: a('.mf-def[data-g=ph]', 'title'), win: [...q('.p-win').options].map(o => o.value), winIn: !!q('details.ie-bands .p-win'), line: q('.p-line').value, defEr: !!q('details.ie-bands .mf-def[data-g=er]'), help: a('.p-lambda', 'data-k') }; }""")
    check(f['ph'] and f['title'] == 'Page–Hinkley' and f['nu'] == ['range', '0.05', '3', '0.05', '0.5'] and f['lambda'] == ['0.5', '40', '8'] and f['tau'] == ['number', '0.1', '1'] and f['H'] == '5' and 'seuil λ 8' in (f['def'] or '') and f['win'] == ['0.5', '1', '2'] and f['winIn'] and f['line'] == '50' and f['defEr'],
          f'EI : ν, λ, τ, H, D et secteur dessinés d’après la fiche (bornes, pas, défauts « {f["def"]} »)')
    pg.evaluate("async () => { await SV.app.ieegComputeER(true); }"); pg.wait_for_function("() => SV.app._iev.res", timeout=180_000); pg.wait_for_timeout(400)
    ei = pg.evaluate("""async () => { const A = SV.app, V = A._iev, s = V.sb || V.side, sleep = ms => new Promise(r => setTimeout(r, ms)), snap = () => JSON.stringify(V.res.rows.map(r => [r.name, Math.round(r.ei * 1e6) / 1e6])), P = A.ieegEIParams();
      const r0 = snap(), er0 = V.er; let i = s.querySelector('.p-lambda'); i.value = '30'; i.dispatchEvent(new Event('input', { bubbles: true })); await sleep(500);
      const live = { lambda: P.lambda, out: s.querySelector('.p-lambda').nextElementSibling.textContent, changed: snap() !== r0, sameEr: V.er === er0 };
      i = s.querySelector('.p-tau'); i.value = '-5'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(500); const bound = { tau: P.tau, shown: s.querySelector('.p-tau').value };
      s.querySelector('.mf-def[data-g=ph]').click(); await sleep(600); return { n: V.res.rows.length, live, bound, back: { lambda: P.lambda, tau: P.tau, same: snap() === r0, sameEr: V.er === er0, shown: s.querySelector('.p-lambda').value } }; }""")
    check(ei['n'] == 20 and ei['live']['lambda'] == 30 and ei['live']['changed'] and ei['live']['sameEr'] and ei['live']['out'].startswith('30'), f'EI : curseur λ en direct — Page–Hinkley rejoué sur le rapport d’énergie déjà calculé {ei["live"]}')
    check(ei['bound']['tau'] == 0.1 and ei['bound']['shown'] == '0.1', f'EI : un réglage hors de ses bornes y est ramené {ei["bound"]}')
    check(ei['back']['lambda'] == 8 and ei['back']['tau'] == 1 and ei['back']['same'] and ei['back']['sameEr'] and ei['back']['shown'] == '8', f'EI : « défaut » redonne exactement les valeurs de départ {ei["back"]}')
    # ---------------------------------------------------------------- cEI et PEI : réglages tirés de leur fiche (lot 4h)
    c = pg.evaluate("""async () => { const A = SV.app, V = A._iev, sleep = ms => new Promise(r => setTimeout(r, ms)), side = () => V.sb || V.side, q = x => side().querySelector(x), a = (x, n) => q(x) && q(x).getAttribute(n);
      V.side.querySelector('.ie-mt button[data-m=cei]').click(); await sleep(500); const P = A.ieegCEIParams();
      const form = { thr: [a('.c-thr', 'type'), a('.c-thr', 'min'), a('.c-thr', 'max'), q('.c-thr').value], ezn: q('.c-ezn').value, lo: q('.c-lo').value, hi: q('.c-hi').value, win: [a('.c-win', 'min'), q('.c-win').value], step: q('.c-step').value, lag: q('.c-lag').value, def: !!q('.mf-def[data-g=h]') };
      await A.ieegCEICompute(); await sleep(600); const snap = () => JSON.stringify((V.ceiRows || []).map(r => [r.name, r.cei])), r0 = snap(), n = (V.ceiRows || []).length;
      let i = q('.c-thr'); i.value = '0.5'; i.dispatchEvent(new Event('input', { bubbles: true })); await sleep(500); const live = { thr: P.thr, changed: V.rec.cei.last.thr === 0.5, out: q('.c-thr').nextElementSibling.textContent };
      i = q('.c-thr'); i.value = '0.2'; i.dispatchEvent(new Event('input', { bubbles: true })); await sleep(500); const back = snap() === r0 && V.rec.cei.last.thr === 0.2;
      i = q('.c-ezn'); i.value = '0.4'; i.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300); const ezn = [P.ezn, P.eznSet === true];
      i = q('.c-win'); i.value = '0.2'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400); const bound = [P.win, q('.c-win').value]; q('.mf-def[data-g=h]').click(); await sleep(400);
      return { form, n, live, back, ezn, bound, win: P.win }; }""")
    check(c['form'] == {'thr': ['range', '0.05', '0.6', '0.2'], 'ezn': '0.6', 'lo': '12', 'hi': '45', 'win': ['1', '3'], 'step': '0.5', 'lag': '0.1', 'def': True} and c['n'] == 20, f'cEI : réglages dessinés d’après la fiche, calcul sur {c["n"]} voies {c["form"]}')
    check(c['live']['thr'] == 0.5 and c['live']['changed'] and c['live']['out'].startswith('0,5') and c['back'] and c['ezn'] == [0.4, True] and c['bound'] == [1, '1'] and c['win'] == 3, f'cEI : seuil rejoué en direct et réversible, surlignage, borne et « défaut » {c["live"]} {c["bound"]}')
    e = pg.evaluate("""async () => { const A = SV.app, V = A._iev, sleep = ms => new Promise(r => setTimeout(r, ms)), side = () => V.sb || V.side, q = x => side().querySelector(x), idle = async () => { for (let k = 0; k < 300 && V.mbusy; k++) await sleep(200); await sleep(400); };
      V.side.querySelector('.ie-mt button[data-m=pei]').click(); await sleep(600); await idle(); const P = A.ieegPEIParams(); if (!A.ieegLast('pei')) { await A.ieegPEICompute(); await idle(); }
      const keys = [...side().querySelectorAll('.mf-i')].map(i => i.dataset.k), snap = () => JSON.stringify(A.ieegPEIRows().map(r => [r.name, Math.round(r.pei * 1e6) / 1e6])), r0 = snap(), n = A.ieegPEIRows().length, auto = q('.p-tauMode').selectedOptions[0].textContent;
      let i = q('.p-tauMode'); i.value = 'manual'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400); await idle(); const man = { mode: P.tauMode, field: !!q('.p-tau'), tau: P.tau };
      i = q('.p-win'); i.value = '8'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400); await idle(); const changed = snap() !== r0 && P.win === 8;
      q('.mf-def[data-g=e]').click(); await sleep(400); await idle(); return { keys, n, auto, man, changed, back: { mode: P.tauMode, win: P.win, field: !!q('.p-tau'), same: snap() === r0 } }; }""")
    check(e['keys'] == ['thr', 'pre', 'post', 'D', 'tauMode', 'gm', 'artRms', 'win', 'step'] and e['n'] == 20 and e['auto'].startswith('auto (') and 'Hz' in e['auto'], f'PEI : réglages dessinés d’après la fiche ; τ automatique dit sa valeur « {e["auto"]} »')
    check(e['man'] == {'mode': 'manual', 'field': True, 'tau': e['man']['tau']} and e['man']['tau'] >= 1 and e['changed'] and e['back'] == {'mode': 'auto', 'win': 5, 'field': False, 'same': True}, f'PEI : τ à la main montre son champ ; un réglage relance le calcul ; « défaut » redonne les valeurs de départ {e["man"]} {e["back"]}')
    h = pg.evaluate("""async () => { const A = SV.app, V = A._iev, sleep = ms => new Promise(r => setTimeout(r, ms)), side = () => V.sb || V.side, q = x => side().querySelector(x), idle = async () => { for (let k = 0; k < 300 && V.mbusy; k++) await sleep(200); await sleep(300); };
      V.side.querySelector('.ie-mt button[data-m=h2]').click(); await sleep(600); await idle(); const P = A.ieegH2Params();
      const h2 = { kind: P.kind, bands: q('.c2-band').options.length, band: q('.c2-band').value, thr: q('.c2-thr') ? [q('.c2-thr').type, q('.c2-thr').min, q('.c2-thr').max] : null, win: q('.c2-win').value, step: q('.c2-step').value, ls: q('.c2-lagStep').value, maxE: q('.c2-maxE').value, adj: q('.c2-adj').checked, def: (q('.mf-def[data-g=h]') || {}).title || '' };
      let i = q('.c2-win'); i.value = '6'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400); const w6 = P.win; q('.mf-def[data-g=h]').click(); await sleep(400); h2.back = [w6, P.win, P.maxE];
      V.side.querySelector('.ie-mt button[data-m=hfo]').click(); await sleep(600); await idle(); const H = A.ieegHFOParams();
      const hfo = { keys: [...side().querySelectorAll('.mf-i')].map(x => x.dataset.k), thr: q('.h-thr').value, cooc: q('.h-cooc').value, coup: q('.h-coupling').checked, slow: [q('.h-slowLo').value, q('.h-slowHi').value] };
      i = q('.h-cooc'); i.value = '150'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400); hfo.set = [H.cooc, q('.h-cooc').value]; i = q('.h-cooc'); i.value = '100'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(300); hfo.back = H.cooc;
      return { h2, hfo }; }""")
    H2 = h['h2']; HF = h['hfo']
    check(H2['kind'] == 'ictal' and H2['bands'] == 7 and H2['band'] == 'large' and H2['thr'] == ['range', '0.1', '0.8'] and [H2['win'], H2['step'], H2['ls'], H2['maxE'], H2['adj']] == ['3', '1', '1', '80', False] and 'fenêtre 3 s' in H2['def'] and H2['back'] == [6, 3, 80], f'h² : réglages dessinés d’après la fiche (défauts d’une crise), « défaut » {H2}')
    check(HF['keys'] == ['thr', 'fmin', 'vpo', 'oscRatio', 'oscSpread', 'spkRatio', 'spkSpread', 'cooc', 'coupling', 'slowLo', 'slowHi'] and HF['thr'] == '40' and HF['cooc'] == '100' and HF['coup'] and HF['slow'] == ['0.5', '2'] and HF['set'] == [0.15, '150'] and HF['back'] == 0.1, f'Pointes · HFO : réglages de Delphos d’après la fiche ; un réglage rangé en secondes se saisit en millisecondes {HF}')
    z = pg.evaluate("""async () => { const A = SV.app, V = A._iev, sleep = ms => new Promise(r => setTimeout(r, ms)), side = () => V.sb || V.side, q = x => side().querySelector(x), idle = async () => { for (let k = 0; k < 600 && V.mbusy; k++) await sleep(200); await sleep(300); }, keys = () => [...side().querySelectorAll('.mf-i')].map(x => x.dataset.k);
      V.side.querySelector('.ie-mt button[data-m=fp]').click(); await sleep(600); await idle(); const F = A.ieegFPParams();
      const fp = { keys: keys(), fa: q('.f-faThr').value, area: q('.f-supArea').value, clear: q('.f-clear').value, tw: q('.f-tw').checked };
      let i = q('.f-supArea'); i.value = '5'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400); fp.set = F.supArea; q('.mf-def[data-g=e]').click(); await sleep(400); fp.back = F.supArea;
      V.side.querySelector('.ie-mt button[data-m=em]').click(); await sleep(600); await idle(); const E = A.ieegEMParams(), b0 = E.band;
      const em = { keys: keys(), lat: q('.e-lat').nextElementSibling.textContent, corr: q('.e-corr').value, p: q('.e-p').value, b: [q('.e-b0').value, q('.e-b1').value], custom0: !!q('.e-lo') };
      i = q('.e-band'); i.value = 'custom'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(500); em.custom = [!!q('.e-lo'), q('.e-lo') && q('.e-lo').value, q('.e-hi') && q('.e-hi').value];
      i = q('.e-band'); i.value = b0; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(500); em.back = [E.band === b0, !!q('.e-lo')]; return { fp, em }; }""")
    FP = z['fp']; EM = z['em']
    check(FP['keys'] == ['faThr', 'supThr', 'faLo', 'faMinDur', 'supArea', 'spkZ', 'clear', 'early', 'tau', 'tw'] and FP['fa'] == '0.6' and FP['area'] == '3.1' and FP['clear'] == '1' and FP['tw'] and FP['set'] == 0.05 and FP['back'] == 0.031, f'Empreinte : réglages d’après la fiche ; aire saisie en pour cent, rangée en fraction {FP}')
    check(EM['keys'] == ['lat', 'band', 'p', 'corr', 'dur', 'b0', 'b1', 'notch', 'fwhm', 'rmax', 'early', 'tau', 'tw'] and EM['lat'] == '0,0 s' and EM['corr'] == 'bonf' and EM['p'] == '0.05' and EM['b'] == ['-10', '-1'] and not EM['custom0'] and EM['custom'] == [True, '120', '200'] and EM['back'] == [True, False], f'EM : réglages d’après la fiche ; la bande personnalisée montre ses bornes {EM}')
    # ---------------------------------------------------------------- une méthode nouvelle : sa fiche et son calcul, rien d'autre
    g = pg.evaluate("""async () => { const A = SV.app, S = SV.Store, P = SV.Prov, V = A._iev, d = A.dossier, sleep = ms => new Promise(r => setTimeout(r, ms)); S.editDev(true);
      const key = (k, v) => k === '_base' || k === 'revision' || k === 'updated' || k === 'journal' ? undefined : v, rec0 = JSON.stringify(S.recordOf(d), key);
      P.register('rms', { v: '0.1.0', label: 'RMS', ref: 'méthode d’essai', on: 'ict', unit: 'µV', window: 'seizure', groups: { g: 'Réglages' },
        params: [{ k: 'scale', group: 'g', kind: 'number', label: 'facteur', def: 1, min: 0.1, max: 10, step: 0.1 }, { k: 'abs', group: 'g', kind: 'check', label: 'valeur absolue', def: true }],
        compute(c) { const X = c.signals(); c.progress(0.5); return { note: 'essai', rows: c.channels.map((ch, i) => { let s = 0; for (const v of X[i]) s += v * v; return { name: ch.name, value: Math.sqrt(s / X[i].length) * c.params.scale }; }) }; } });
      A.ieegEIPanel(true); await sleep(300); const side = () => V.sb || V.side, tab = [...V.side.querySelectorAll('.ie-mt button[data-m]')].find(x => x.dataset.m === 'rms'), tabs = [...V.side.querySelectorAll('.ie-mt button[data-m]')].map(x => x.dataset.m);
      if (!tab) return { tabs }; tab.click(); await sleep(400); const q = x => side().querySelector(x);
      const open = { head: (q('.ie-eih b') || {}).textContent, inputs: (q('.mp-in .ie-sh') || {}).textContent, win: [q('.mp-a').value, q('.mp-b').value], form: [...side().querySelectorAll('.mf-i')].map(i => i.dataset.k), run: (q('.mp-run') || {}).textContent, save: q('.mp-save').disabled, warn: !!q('.ie-warnbox') };
      let i = q('.mp-a'); i.value = '28'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(200); i = q('.mp-b'); i.value = '50'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(200);
      q('.mp-run').click(); for (let k = 0; k < 100 && !(V.gen.rms.res && !V.gen.rms.busy); k++) await sleep(200); await sleep(300);
      const R1 = V.gen.rms.res, v1 = R1.rows.map(r => r.value), first = { n: R1.rows.length, ders: A.ieegMDers().length, rows: side().querySelectorAll('.mp-tab tr[data-n]').length, win: R1.window, ms: R1.ms, save: q('.mp-save').disabled, note: (q('.ie-res .hint') || {}).textContent, done: !!V.side.querySelector('.ie-mt button[data-m=rms] i') };
      const untouched = JSON.stringify(S.recordOf(d), key) === rec0, und0 = S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length;
      i = q('.p-scale'); i.value = '2'; i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(300); const stale = { mark: !!q('.mp-stale'), save: q('.mp-save').disabled, run: q('.mp-run').textContent };
      q('.mp-run').click(); for (let k = 0; k < 100 && !(V.gen.rms.res !== R1 && !V.gen.rms.busy); k++) await sleep(200); await sleep(300);
      const v2 = V.gen.rms.res.rows.map(r => r.value), ratio = Math.max(...v2.map((v, k) => Math.abs(v / v1[k] - 2)));
      q('.mp-save').click(); await sleep(1500); const ex = d.explorations[0], st = A.state, set = (st.quant || []).find(x => x.method === 'rms'), r = d.results[d.results.length - 1], inp = t => (r.inputs || []).find(x => x.type === t) || {};
      return { tabs, open, first, untouched, und0, stale, ratio, set: set ? { name: set.name, n: Object.keys(set.values).length, unit: set.unit, source: set.source } : null,
        res: r ? { method: r.method, version: r.version || (r.methodVersion), params: r.params, win: [inp('window').t0, inp('window').t1], ch: inp('channels').n, ms: typeof r.ms, text: P.paramText(r) } : null,
        comps: set ? S.computations(d, set).length : 0, state: set ? A.provStatus(set).state : '', btn: (side().querySelector('.mp-save') || {}).textContent, und: S.undeclaredEdits().filter(e => (e.paths || []).some(p => p !== '_base')).length }; }""")
    O = g.get('open') or {}
    check('rms' in g['tabs'] and O.get('head') == 'RMS' and 'Entrées' in (O.get('inputs') or '') and '20 voies' in O['inputs'] and O.get('form') == ['scale', 'abs'] and O.get('run') == 'Calculer' and O.get('save') and O.get('win') == ['30', '55'] and not O.get('warn'), f'méthode inscrite dans le registre : onglet, entrées, formulaire tiré de sa fiche, fenêtre calée sur la crise marquée, « Calculer » {O}')
    F1 = g.get('first') or {}
    check(F1.get('n') == F1.get('ders') == F1.get('rows') == 20 and F1.get('win') == {'start': 28, 'end': 50} and isinstance(F1.get('ms'), int) and not F1.get('save') and F1.get('note') == 'essai' and F1.get('done'), f'« Calculer » : une valeur par voie sur la fenêtre choisie, durée mesurée, onglet marqué calculé {F1}')
    check(g.get('untouched') and g.get('und0') == 0, 'ouvrir le panneau, régler et calculer n’écrivent rien dans le dossier')
    check(g['stale']['mark'] and g['stale']['save'] and g['stale']['run'] == 'Recalculer' and g['ratio'] < 1e-6, f'réglage changé : le calcul montré est signalé à refaire, l’enregistrement attend ; recalculé, il suit le réglage {g["stale"]}')
    R = g.get('res') or {}; St = g.get('set') or {}
    check(St.get('n', 0) >= 12 and St.get('unit') == 'µV' and 'facteur 2' in (St.get('source') or '') and 'fenêtre 28' in St['source'], f'enregistré comme jeu d’Analyses : {St.get("n")} plots, source « {St.get("source")} »')
    check(R.get('method') == 'rms' and R.get('params') == {'scale': 2, 'abs': True} and R.get('win') == [28, 50] and R.get('ch') == 20 and R.get('ms') == 'number' and R.get('text') == 'facteur 2 · valeur absolue oui' and g.get('comps') == 1 and g.get('state') == 'current' and 'Garder un nouveau calcul' in (g.get('btn') or '') and g.get('und') == 0,
          f'calcul gardé : méthode, réglages, fenêtre, voies et durée écrits dans le résultat ; à jour ; le bouton propose un nouveau calcul {R} {g.get("state")}')
    errs = [e for e in errs if 'favicon' not in e]
    check(not errs, 'aucune erreur dans la console' + ('' if not errs else ' : ' + ' | '.join(errs[:5])))
    b.close()
print('\n' + ('tout est ok' if not fails else f'{len(fails)} ÉCHEC(S)')); sys.exit(1 if fails else 0)
