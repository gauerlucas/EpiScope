#!/usr/bin/env python3
"""Filet du rangement des styles (refonte, étape 5) : styles calculés de chaque élément, écran par écran.

   Sur le sujet synthétique complet (synth_full), parcourt les écrans du test de thème (et quelques états de plus :
   fenêtre de question, visionneuse compacte), en thème clair et sombre, à 1700 × 1000 et 1280 × 1024 (densité
   compacte). Pour chaque élément du document (et ses ::before / ::after), relève la valeur calculée de toutes les
   propriétés que les feuilles de styles/ écrivent. Deux relevés se comparent : un rangement des feuilles qui ne
   change rien à l'écran donne zéro différence.

       python3 tools/tests/css_snapshot.py --out avant.json.gz     (après python3 tools/build.py)
       python3 tools/tests/css_snapshot.py --out apres.json.gz
       python3 tools/tests/css_snapshot.py --diff avant.json.gz apres.json.gz [--noise base2.json.gz]

   --noise : un second relevé de la même construction ; ce qui varie entre deux relevés identiques (rendu asynchrone,
   heure affichée) n'est pas compté. Outil de développement : pas dans la CI (environ 6 min)."""
import os, re, sys, json, gzip, glob, tempfile
sys.path.insert(0, os.path.dirname(__file__))

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SIZES = [(1700, 1000), (1280, 1024)]


def css_props():
    """propriétés écrites par les feuilles (hors variables) ; les raccourcis sont relus tels quels par getComputedStyle"""
    props = set()
    for f in glob.glob(os.path.join(ROOT, 'styles', '*.css')):
        txt = re.sub(r'/\*.*?\*/', '', open(f, encoding='utf-8').read(), flags=re.S)
        for m in re.finditer(r'(?<![\w-])([a-z][a-z-]*)\s*:(?!:)[^;{}]*[;}]', txt):
            props.add(m.group(1))
    # les pseudo-classes (a:hover, :not(...)) attrapées par erreur ne sont pas des propriétés : filtrées dans la page
    return sorted(props)


GRAB = r"""(props) => {
  const probe = getComputedStyle(document.body), P = props.filter(p => probe.getPropertyValue(p) !== '' || p in probe);
  const keyOf = el => { const parts = []; for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      let i = 0; for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) i++;
      parts.push(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ':' + i); } return parts.reverse().join('>'); };
  const tab = new Map(), out = {};
  const sig = cs => { const v = P.map(p => cs.getPropertyValue(p)).join('\u0001'); let n = tab.get(v); if (n === undefined) { n = tab.size; tab.set(v, n); } return n; };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    const k = keyOf(el), cls = typeof el.className === 'string' ? el.className.trim() : '';
    const b = getComputedStyle(el, '::before'), a = getComputedStyle(el, '::after');
    out[k] = [sig(getComputedStyle(el)), b.content && b.content !== 'none' ? sig(b) : -1, a.content && a.content !== 'none' ? sig(a) : -1, cls.slice(0, 80)];
  }
  return { props: P, table: [...tab.keys()], els: out };
}"""

EXTRA = [
    ('planification (cplan)', "ids => { const A = SV.app; A.go({ stage: 'ex:' + ids.seeg, view: 'planif' }); }"),
    ('volets repliés', "ids => { const A = SV.app; A.go({ stage: 'ex:' + ids.seeg, view: 'stim' }); A.togglePanel('left', true); A.togglePanel('right', true); }"),
    ('volets rouverts, vue agrandie', "ids => { const A = SV.app; A.togglePanel('left', false); A.togglePanel('right', false); A.go({ seizureId: ids.sz[0] }); A.shellMax(true); }"),
    ('diaporama du staff', "ids => { const A = SV.app; A.shellMax(false); const m = A.dossier.meetings[A.dossier.meetings.length - 1]; A.openPresentation(m); }"),
    ('diaporama refermé', "ids => { const A = SV.app; if (A._pres) A.closePresentation(); }"),
    ('fenêtre de question (SV.Dialog)', "ids => { SV.Dialog.native = false; SV.Dialog.ask('Essai du filet des styles ?', { danger: true }); }"),
    ('fermeture de la fenêtre de question', "ids => { const b = document.querySelector('.svdlg button'); if (b) b.click(); SV.Dialog.native = null; }"),
]


def snapshot(out):
    from synth_full import make_inputs, build, launch
    from test_theme_ui import SCREENS
    from playwright.sync_api import sync_playwright
    props = css_props(); inp = make_inputs(tempfile.mkdtemp(prefix='episcope-css-')); res = {}
    with sync_playwright() as p:
        b, pg, errs = launch(p, *SIZES[0])
        ids, man, miss = build(pg, inp, log=lambda *a: None)
        for w, h in SIZES:
            pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(600)
            for theme in ('light', 'dark'):
                pg.evaluate("t => SV.app.setTheme(t)", theme); pg.wait_for_timeout(400)
                for name, js in SCREENS + EXTRA:
                    try: pg.evaluate(js, ids)
                    except Exception as e: print(f'  (écran « {name} » non atteint : {str(e)[:90]})'); continue
                    pg.wait_for_timeout(1500)
                    r = pg.evaluate(GRAB, props); key = f'{w}x{h} · {theme} · {name}'; res[key] = r
                    print(f'{key} : {len(r["els"])} éléments, {len(r["table"])} jeux de styles', flush=True)
                    if pg.evaluate("() => !!SV.app.shellMax && document.body.classList.contains('shell-max')"): pg.evaluate("() => SV.app.shellMax(false)")
        b.close()
    with gzip.open(out, 'wt', encoding='utf-8') as f: json.dump(res, f)
    print('relevé écrit :', out)


IMPORTANT = r"""() => {
  const out = {};
  const walk = list => { for (const r of list) {
    if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
    if (!r.style || !r.selectorText) continue;
    for (let i = 0; i < r.style.length; i++) {
      const p = r.style[i]; if (r.style.getPropertyPriority(p) !== 'important') continue;
      const k = r.selectorText.replace(/\s+/g, ' ') + ' { ' + p + ' }', o = out[k] || (out[k] = { matched: 0, changed: 0, ex: '' });
      let els = []; try { els = [...document.querySelectorAll(r.selectorText)]; } catch (e) { o.pseudo = true; continue; }
      if (!els.length) continue;
      const v = r.style.getPropertyValue(p), before = els.map(e => getComputedStyle(e).getPropertyValue(p));
      r.style.setProperty(p, v, '');
      const after = els.map(e => getComputedStyle(e).getPropertyValue(p));
      r.style.setProperty(p, v, 'important');
      o.matched += els.length;
      els.forEach((e, j) => { if (before[j] !== after[j]) { o.changed++; if (!o.ex) o.ex = (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]) + ' : ' + before[j] + ' → ' + after[j]; } });
    } } };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch (e) { /* feuille d'une autre origine : illisible, sans objet ici */ } }
  return out; }"""


def important():
    """chaque déclaration !important, retirée une à une sur chaque écran : sert-elle encore à quelque chose ?"""
    from synth_full import make_inputs, build, launch
    from test_theme_ui import SCREENS
    from playwright.sync_api import sync_playwright
    inp = make_inputs(tempfile.mkdtemp(prefix='episcope-css-')); tot = {}
    with sync_playwright() as p:
        b, pg, errs = launch(p, *SIZES[0])
        ids, man, miss = build(pg, inp, log=lambda *a: None)
        for w, h in SIZES:
            pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(600)
            for name, js in SCREENS + EXTRA:
                try: pg.evaluate(js, ids)
                except Exception as e: print(f'  (écran « {name} » non atteint : {str(e)[:90]})'); continue
                pg.wait_for_timeout(1500)
                for k, o in pg.evaluate(IMPORTANT).items():
                    t = tot.setdefault(k, {'matched': 0, 'changed': 0, 'ex': '', 'screens': set(), 'pseudo': False})
                    t['matched'] += o['matched']; t['changed'] += o['changed']; t['pseudo'] |= bool(o.get('pseudo'))
                    if o['changed']: t['screens'].add(name); t['ex'] = t['ex'] or o['ex']
        b.close()
    for k, t in sorted(tot.items(), key=lambda x: (-x[1]['changed'], -x[1]['matched'])):
        state = 'UTILE' if t['changed'] else ('jamais rencontré' if not t['matched'] else 'sans effet')
        print(f"{state:16} {t['changed']:5}/{t['matched']:<6} {k[:110]}  {t['ex'][:70]}  {sorted(t['screens'])[:2]}")


def load(path):
    with gzip.open(path, 'rt', encoding='utf-8') as f: return json.load(f)


def deltas(A, B):
    """(écran, élément, partie, propriété) → (avant, après) pour tout ce qui diffère"""
    out = {}
    for scr in A:
        if scr not in B: out[(scr, '*', '', 'écran absent')] = ('', ''); continue
        a, b = A[scr], B[scr]; pa, pb = a['props'], b['props']
        ib = {p: i for i, p in enumerate(pb)}
        for k, ea in a['els'].items():
            eb = b['els'].get(k)
            if eb is None: out[(scr, k, '', 'élément absent après')] = (ea[3], ''); continue
            for part, ia, jb in (('', ea[0], eb[0]), ('::before', ea[1], eb[1]), ('::after', ea[2], eb[2])):
                if ia == -1 and jb == -1: continue
                va = a['table'][ia].split('\u0001') if ia >= 0 else [''] * len(pa)
                vb = b['table'][jb].split('\u0001') if jb >= 0 else [''] * len(pb)
                for i, p in enumerate(pa):
                    j = ib.get(p)
                    if j is not None and va[i] != vb[j]: out[(scr, k, part, p)] = (va[i], vb[j], ea[3])
        for k in b['els']:
            if k not in a['els']: out[(scr, k, '', 'élément absent avant')] = ('', b['els'][k][3])
    return out


def diff(pa, pb, noise=None):
    A, B = load(pa), load(pb)
    d = deltas(A, B)
    if noise:
        n = deltas(A, load(noise)); skip = {(k[0], k[1]) for k in n}
        before = len(d); d = {k: v for k, v in d.items() if (k[0], k[1]) not in skip}
        print(f'bruit (deux relevés identiques) : {len(n)} valeurs sur {len(skip)} éléments, ignorés ({before - len(d)} retirées)')
    if not d: print('OK aucun style calculé ne change'); return 0
    by = {}
    for (scr, k, part, p), v in d.items(): by.setdefault((p, part, v[0], v[1]), []).append((scr, k, v[2] if len(v) > 2 else ''))
    for (p, part, va, vb), where in sorted(by.items(), key=lambda x: -len(x[1]))[:80]:
        scr, k, cls = where[0]
        print(f'{len(where):5}× {p}{part}: « {va[:50]} » → « {vb[:50]} »   ex. {cls[:50] or k[-60:]}  [{scr}]')
    print(f'\n{len(d)} différence(s) ({len(by)} sortes)')
    return 1


if __name__ == '__main__':
    a = sys.argv[1:]
    if '--out' in a: snapshot(a[a.index('--out') + 1])
    elif '--important' in a: important()
    elif '--diff' in a:
        i = a.index('--diff'); nz = a[a.index('--noise') + 1] if '--noise' in a else None
        sys.exit(diff(a[i + 1], a[i + 2], nz))
    else: print(__doc__)
