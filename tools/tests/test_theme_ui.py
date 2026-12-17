#!/usr/bin/env python3
"""Ligne v4 — lisibilité dans les deux thèmes (Chromium headless, Playwright ; sujet synthétique complet) :
   sur les écrans principaux, en thème clair puis sombre, chaque bouton, lien, champ ou texte visible doit se détacher de
   son fond (contraste d'au moins 3:1, seuil des composants d'interface). Les fenêtres à fond sombre gardées en thème
   clair (vues 3D, coupes IRM, tracés) sont le cas visé : un bouton y hérite facilement d'une couleur du thème clair.
   python3 tools/tests/test_theme_ui.py [--list]   (après python3 tools/build.py ; --list : tout afficher sans échouer)"""
import os, sys, json, tempfile
sys.path.insert(0, os.path.dirname(__file__))
from synth_full import make_inputs, build, launch
from playwright.sync_api import sync_playwright
# exceptions connues, chacune avec sa raison (sélecteur, raison)
ALLOW = []   # un symbole seul hors d'un bouton (pastille ◯ à la couleur d'une ROI…) est ignoré d'office : sa couleur est une donnée
SCAN = r"""([min, ALLOW]) => {
  const rgba = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  // fond effectif : couleurs de fond empilées des ancêtres ; un dégradé ou une image ne se lit pas (élément ignoré)
  const bgOf = el => { const stack = []; let unknown = false; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e), c = rgba(cs.backgroundColor); if (cs.backgroundImage && cs.backgroundImage !== 'none') { const cols = (cs.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgba).filter(x => x && x.a > 0.9); if (/gradient/.test(cs.backgroundImage) && cols.length) { stack.push({ r: cols.reduce((a, x) => a + x.r, 0) / cols.length, g: cols.reduce((a, x) => a + x.g, 0) / cols.length, b: cols.reduce((a, x) => a + x.b, 0) / cols.length, a: 1 }); break; } unknown = true; break; }
      if (c && c.a > 0) { stack.push(c); if (c.a >= 0.999) break; }
      if (e.matches('.view3d, .slice-dock, .sv-slices, .td-stage, .ie-main') && !(c && c.a >= 0.999)) { stack.push(rgba(STAGE) || { r: 11, g: 15, b: 22, a: 1 }); break; } }
    if (unknown) return null; let base = { r: 255, g: 255, b: 255, a: 1 }; const last = stack[stack.length - 1]; if (last && last.a >= 0.999) { base = last; stack.pop(); } else { const root = rgba(getComputedStyle(document.documentElement).backgroundColor); if (root && root.a > 0) base = Object.assign({}, root, { a: 1 }); }
    for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base); return base; };
  const STAGE = (() => { const t = document.createElement('i'); t.style.color = 'var(--stage)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return c; })();   // fond d'une scène d'image sans couleur de fond propre (le canevas la peint)
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.35) return false; for (let e = el; e; e = e.parentElement) { if (e.hidden) return false; const c = getComputedStyle(e); if (c.display === 'none' || +c.opacity < 0.35) return false; } const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === el || el.contains(t) || t.contains(el)); };
  const own = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
  const out = [], seen = new Set();
  for (const el of document.querySelectorAll('button, a, label, select, input, textarea, summary, span, div, td, th, b, small, h2, h3, h4, li, p')) {
    const field = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName); if (!field && !own(el)) continue; if (el.disabled || el.closest('[disabled]')) continue; if (field && (el.type === 'hidden' || el.type === 'range' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'color' || el.type === 'file')) continue; if (!vis(el)) continue;
    const cs = getComputedStyle(el), fg0 = rgba(cs.color), bg = bgOf(el); if (!fg0 || !bg) continue; const fg = over(Object.assign({}, fg0, { a: fg0.a * Math.min(1, +cs.opacity || 1) }), bg);
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); if (ratio >= min) continue;
    const text = (field ? (el.value || el.placeholder || el.id || '') : el.textContent).trim().replace(/\s+/g, ' ').slice(0, 28), cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).slice(0, 3).join('.');
    const host = el.closest('.view3d, .slice-dock, .sv-slices, .td-stage, .ie-wrap, .modal-card, .present, .scr-inner, aside, nav, header'); const where = host ? (typeof host.className === 'string' ? host.className.split(/\s+/)[0] : host.tagName.toLowerCase()) || host.tagName.toLowerCase() : '';
    if (ALLOW.some(w => el.matches(w[0]))) continue; if (!field && !/^(BUTTON|A|LABEL|SUMMARY)$/.test(el.tagName) && !/[\p{L}\p{N}]/u.test(text)) continue;
    const key = el.tagName + '.' + cls + '|' + where + '|' + Math.round(ratio * 10); if (seen.has(key)) continue; seen.add(key);
    out.push({ el: el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (el.id ? '#' + el.id : ''), where, text, ratio: Math.round(ratio * 100) / 100, fg: cs.color, bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})` });
  }
  return out; }"""
# écrans parcourus : (nom, script qui y mène)
SCREENS = [
    ('dossier · synthèse', "ids => SV.app.go({ stage: 'dossier', view: 'synthese' })"),
    ('dossier · imagerie', "ids => SV.app.go({ stage: 'dossier', view: 'imagerie' })"),
    ('dossier · journal', "ids => SV.app.go({ stage: 'dossier', view: 'journal' })"),
    ('SEEG · vue d’ensemble', "ids => SV.app.go({ stage: 'ex:' + ids.seeg, view: 'apercu' })"),
    ('SEEG · localisation', "ids => SV.app.go({ stage: 'ex:' + ids.seeg, view: 'loc' })"),
    ('SEEG · intercritique', "ids => SV.app.go({ stage: 'ex:' + ids.seeg, view: 'inter' })"),
    ('SEEG · analyses', "ids => SV.app.go({ stage: 'ex:' + ids.seeg, view: 'analyses' })"),
    ('SEEG · crise (3D et coupes)', "ids => { SV.app.go({ seizureId: ids.sz[0] }); }"),
    ('SEEG · crise · onglet de la crise', "ids => { SV.app.setTab('seegsz'); }"),
    ('SEEG · crise · tiroir Affichage, coupes, vues agrandies', "async ids => { const A = SV.app; A.setPanes('both'); await new Promise(r => setTimeout(r, 1800)); A.displayDrawer(true); A.shellMax(true); }"),
    ('SEEG · stimulations', "ids => { const A = SV.app, sg = A.ensureSeeg(), e = A.elecs[0]; sg.stimElec = e.name; sg.pair = { elec: e.name, c1: 1, c2: 2 }; SV.app.go({ stage: 'ex:' + ids.seeg, view: 'stim' }); A.setTab && A.setTab('stims'); }"),
    ('SEEG · thermocoagulations', "ids => SV.app.go({ stage: 'ex:' + ids.seeg, view: 'thermo' })"),
    ('SEEG · tracé ouvert (EI)', "async ids => { const A = SV.app; A.go({ stage: 'ex:' + ids.seeg, view: 'analyses' }); const ex = SV.Store.byId(A.dossier.explorations, ids.seeg); await A.ieegOpen(ex.recordings[0], 'ei'); }"),
    ('staff · préparer', "ids => { const A = SV.app; if (A._iev) A.ieegClose(); A.go({ stage: 'meet:' + A.dossier.meetings[A.dossier.meetings.length - 1].id, view: 'preparer' }); }"),
    ('staff · diapositives', "ids => { const A = SV.app; A.go({ stage: 'meet:' + A.dossier.meetings[A.dossier.meetings.length - 1].id, view: 'diapos' }); }"),
    ('chirurgie', "ids => { const A = SV.app, p = A.dossier.procedures[0]; if (p) A.go({ stage: 'proc:' + p.id }); }"),
]
if __name__ == '__main__':
    LIST = '--list' in sys.argv; inp = make_inputs(tempfile.mkdtemp(prefix='episcope-theme-')); found = {}
    with sync_playwright() as p:
        b, pg, errs = launch(p, 1700, 1000)
        ids, man, miss = build(pg, inp, log=lambda *a: None)
        for theme in ('light', 'dark'):
            pg.evaluate("t => SV.app.setTheme(t)", theme); pg.wait_for_timeout(400)
            for name, js in SCREENS:
                try: pg.evaluate(js, ids)
                except Exception as e: print(f'  (écran « {name} » non atteint : {str(e)[:90]})'); continue
                pg.wait_for_timeout(1400)
                for it in pg.evaluate(SCAN, [3.0, ALLOW]):
                    k = (theme, it['el'], it['where'], it['fg'], it['bg']); found.setdefault(k, dict(it, theme=theme, screens=[]))['screens'].append(name)
        b.close()
    rows = sorted(found.values(), key=lambda r: (r['theme'], r['ratio']))
    for r in rows: print(f"{r['theme']:5} {r['ratio']:4.2f}  {r['el'][:46]:46} dans {r['where'][:14]:14} « {r['text']} »  {r['fg']} sur {r['bg']}  [{', '.join(r['screens'][:3])}{'…' if len(r['screens']) > 3 else ''}]")
    print(f"\n{len(rows)} élément(s) peu lisible(s) (contraste < 3:1) sur {len(SCREENS)} écrans × 2 thèmes" if rows else '\nOK lisibilité dans les deux thèmes')
    sys.exit(0 if LIST or not rows else 1)
