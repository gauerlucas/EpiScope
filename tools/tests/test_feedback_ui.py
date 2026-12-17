#!/usr/bin/env python3
"""« Faire un retour » (14 décembre ; Chromium headless, Playwright ; données synthétiques) : bouton à côté de l'aide,
   capture de l'onglet avec l'identité masquée le temps de la capture (getDisplayMedia simulé), image choisie, annotation
   (cadre, masque, annuler), retour enregistré en archive .zip (bibliothèque du navigateur) sans identité, avec la console,
   les déplacements et les clics ; visionneuse lire_les_retours.html : archive ajoutée, détail, « À envoyer », lot préparé ;
   retours du 16 déc. : archives relues à la réouverture de la page ; dossier (système de fichiers privé de l'origine, servi
   en http) rouvert seul, sélection multiple et état groupé, tous les champs modifiés, masque ajouté sur la capture
   (originale gardée), suppression rangée dans corbeille/.
   python3 tools/tests/test_feedback_ui.py   (après python3 tools/build.py)"""
import os, sys, json, zipfile, tempfile, struct, zlib
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from ui_common import new_patient
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
fails = []
def check(c, msg):
    print(('ok    ' if c else 'ÉCHEC ') + msg)
    if not c: fails.append(msg)
def png(w, h):
    raw = b''.join(b'\x00' + bytes(v for x in range(w) for v in ((x * 7) % 256, (y * 5) % 256, 120)) for y in range(h))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
tmp = tempfile.mkdtemp(prefix='retours_')
img = os.path.join(tmp, 'image.png'); open(img, 'wb').write(png(320, 200))
NOM, PRENOM, SOEUR = 'Zorglubien', 'Hortensia', 'Brunehilde'
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 950}, locale='fr-FR', accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept(d.default_value or 'FB-TEST') if d.type == 'prompt' else d.accept())
    pg.goto('file://' + os.path.join(ROOT, 'dist', 'EpiScope.html')); pg.wait_for_timeout(2500); new_patient(pg)
    pg.evaluate("([n, p, s]) => { const d = SV.app.dossier; SV.app.edit({}, () => { d.identity = Object.assign(d.identity || {}, { lastName: n, firstName: p }); const P = d.patient.clin.pedigree; if (P && Array.isArray(P.persons)) P.persons.push({ id: 'sis', label: s, sex: 'F' }); }); SV.app.refreshNames(); SV.app.go({ stage: 'dossier', view: 'bilans' }); }", [NOM, PRENOM, SOEUR]); pg.wait_for_timeout(800)
    pg.evaluate("() => { console.warn('avertissement d’essai'); SV.U.warn('essai.retour', new Error('défaut simulé')); }")
    bt = pg.evaluate("() => { const b = document.getElementById('btnFeedback'), h = document.getElementById('btnHelp'); return b && { next: b.nextElementSibling === h, title: b.title }; }")
    check(bt and bt['next'] and 'retour' in bt['title'], f'bouton « Faire un retour » juste avant l’aide {bt}')
    # getDisplayMedia simulé : note si l'identité est visible au moment de la capture, rend le flux d'un canevas
    pg.evaluate("""([n]) => { window.__seen = null; navigator.mediaDevices.getDisplayMedia = async o => { window.__opts = o; window.__seen = document.body.innerText.includes(n) || [...document.querySelectorAll('input,textarea')].some(e => String(e.value).includes(n));
      const c = document.createElement('canvas'); c.width = 640; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#3a6'; g.fillRect(0, 0, 640, 400); const s = c.captureStream(10); setInterval(() => { g.fillRect(0, 0, 2, 2); }, 50); return s; }; }""", [NOM])
    vis0 = pg.evaluate("([n]) => document.body.innerText.includes(n) || [...document.querySelectorAll('input')].some(e => String(e.value).includes(n))", [NOM])
    pg.click('#btnFeedback'); pg.wait_for_selector('.fb-modal')
    pg.click('.fb-modal [data-a=grab]'); pg.wait_for_selector('.fb-modal .fb-canvas:not([hidden])', timeout=15000)
    st = pg.evaluate("([n]) => ({ seen: window.__seen, cur: window.__opts && window.__opts.preferCurrentTab, w: document.querySelector('.fb-canvas').width, back: document.body.innerText.includes(n) || [...document.querySelectorAll('input')].some(e => String(e.value).includes(n)), shown: !document.querySelector('.fb-modal').hidden })", [NOM])
    check(vis0 and st['seen'] is False and st['back'] and st['cur'] and st['w'] == 640 and st['shown'], f'capture de l’onglet : identité masquée pendant la capture, remise après, fenêtre revenue {st} (visible avant : {vis0})')
    # image choisie à la place, puis annotation
    pg.click('.fb-modal [data-a=drop]')
    with pg.expect_file_chooser() as fc: pg.click('.fb-modal [data-a=file]')
    fc.value.set_files(img); pg.wait_for_function("() => document.querySelector('.fb-canvas').width === 320")
    box = pg.locator('.fb-canvas').bounding_box()
    def drag(x0, y0, x1, y1):
        pg.mouse.move(box['x'] + x0 * box['width'], box['y'] + y0 * box['height']); pg.mouse.down()
        pg.mouse.move(box['x'] + x1 * box['width'], box['y'] + y1 * box['height'], steps=5); pg.mouse.up()
    pg.click('.fb-modal [data-t=rect]'); drag(0.1, 0.1, 0.4, 0.4)
    pg.click('.fb-modal [data-t=mask]'); drag(0.6, 0.6, 0.9, 0.9)
    pg.click('.fb-modal [data-t=pen]'); drag(0.5, 0.1, 0.55, 0.3); pg.click('.fb-modal [data-a=undo]')
    px = pg.evaluate("() => { const c = document.querySelector('.fb-canvas'), g = c.getContext('2d'), at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data); return { mask: at(240, 150), rect: at(32, 50), pen: at(168, 40) }; }")
    check(px['mask'][:3] == [0, 0, 0] and px['rect'][0] > 200 and px['rect'][1] < 60 and px['pen'][0] < 200, f'annotation : cadre rouge, masque noir, trait annulé {px}')
    # enregistrement sans description refusé, puis retour complet
    pg.click('.fb-modal .fb-save'); pg.wait_for_timeout(200)
    check(pg.evaluate("() => !!document.querySelector('.fb-modal .fb-need')"), 'sans description : rien d’enregistré, champ signalé')
    pg.click('.fb-modal .fb-sev [data-k=block]'); pg.click('.fb-modal .fb-kind [data-k=ui]')
    pg.fill('.fb-modal .fb-text', f'Le bilan de {PRENOM} {NOM} ne se replie pas (vu avec {SOEUR})\nDeuxième ligne'); pg.fill('.fb-modal .fb-exp', 'qu’il se replie'); pg.fill('.fb-modal .fb-user', 'Testeur A')
    with pg.expect_download() as dl: pg.click('.fb-modal .fb-save')
    zp = os.path.join(tmp, dl.value.suggested_filename); dl.value.save_as(zp)
    pg.wait_for_timeout(300)
    z = zipfile.ZipFile(zp); names = z.namelist()
    rj = [n for n in names if n.endswith('/retour.json')]
    r = json.loads(z.read(rj[0])) if rj else {}
    raw = z.read(rj[0]).decode() if rj else ''
    check(dl.value.suggested_filename.startswith('retour_') and len(rj) == 1 and 'lire_les_retours.html' in names and 'LISEZMOI.txt' in names and rj[0].replace('retour.json', 'capture.png') in names, f'archive du retour : retour.json, capture.png, visionneuse, LISEZMOI {names}')
    check(NOM not in raw and PRENOM not in raw and SOEUR not in raw and '•••' in r.get('text', '') and r.get('where', {}).get('subject', '').startswith('TST'), 'retour sans identité : nom et prénom masqués, code du sujet gardé')
    check(r.get('kind') == 'ui' and r.get('severity') == 'block' and r.get('user') == 'Testeur A' and r.get('expected') == 'qu’il se replie' and r.get('title', '').startswith('Le bilan de'), f'type, gravité, utilisateur, attendu, titre {[r.get(k) for k in ("kind", "severity", "user", "title")]}')
    check(any('avertissement d’essai' in e['msg'] for e in r.get('console', [])) and 'essai.retour' in r.get('warned', {}) and any((x.get('loc') or {}).get('view') == 'bilans' for x in r.get('trail', [])) and any('pNew' in c.get('el', '') for c in r.get('clicks', [])), f'journal joint : console, SV.U.warned, déplacements, clics {len(r.get("console", []))} / {len(r.get("trail", []))} / {len(r.get("clicks", []))}')
    check(r.get('app', {}).get('version') and 'sha' in (r.get('app', {}).get('build') or {}) and r.get('env', {}).get('viewport') == [1400, 950] and r.get('where', {}).get('loc', {}).get('view') == 'bilans', f'version, construction, fenêtre, écran ouvert {r.get("app")} {r.get("where", {}).get("loc")}')
    check(not pg.evaluate("() => !!document.querySelector('.fb-modal')"), 'fenêtre fermée après l’enregistrement')
    # visionneuse
    z.extract('lire_les_retours.html', tmp)
    v = ctx.new_page(); verrs = []; v.on('pageerror', lambda e: verrs.append(str(e)))
    v.goto('file://' + os.path.join(tmp, 'lire_les_retours.html')); v.wait_for_timeout(500)
    v.set_input_files('#zipIn', zp); v.wait_for_selector('.card', timeout=10000)
    c = v.evaluate("() => ({ n: document.querySelectorAll('.card').length, t: document.querySelector('.card').textContent.replace(/\\s+/g, ' '), thumb: /blob:/.test(document.querySelector('.thumb').style.backgroundImage), lot: document.getElementById('lot').disabled })")
    check(c['n'] == 1 and 'Interface' in c['t'] and 'Bloquant' in c['t'] and 'Testeur A' in c['t'] and c['thumb'] and c['lot'], f'visionneuse : carte du retour avec vignette, lot désactivé tant que rien n’est « À envoyer » {c["t"][:120]}')
    v.click('.card'); v.wait_for_selector('.detail')
    v.select_option('.detail [data-a=status]', 'envoyer'); v.click('.detail [data-p="2"]'); v.fill('.detail [data-a=note]', 'à regrouper avec le repli des bilans'); v.dispatch_event('.detail [data-a=note]', 'change')
    v.keyboard.press('Escape'); v.wait_for_timeout(200)
    with v.expect_download() as dl2: v.click('#lot')
    lz = os.path.join(tmp, dl2.value.suggested_filename); dl2.value.save_as(lz); v.wait_for_timeout(300)
    L = zipfile.ZipFile(lz); ln = L.namelist(); md = L.read('LOT.md').decode() if 'LOT.md' in ln else ''
    check('lot.json' in ln and any(n.endswith('/capture.png') for n in ln) and 'à regrouper avec le repli des bilans' in md and 'priorité ★★' in md and '**Console**' in md and NOM not in md, f'lot : LOT.md (note, priorité, console), lot.json, capture {ln}')
    after = v.evaluate("() => ({ st: EpiRetours.items[0].r.status, chips: document.getElementById('chips').textContent, kept: JSON.parse(localStorage.getItem('episcope_retours_etat') || '{}') })")
    check(after['st'] == 'envoye' and list(after['kept'].values())[0]['status'] == 'envoye', f'retours du lot marqués « Envoyé », état gardé dans le navigateur (archive en lecture seule) {after["st"]}')
    # retours du 16 déc. : archives gardées dans le navigateur, relues à la réouverture de la page
    v.reload(); v.wait_for_timeout(300); v.evaluate("() => EpiRetours.ready")
    v.click('#chips [data-s=tous]'); v.wait_for_selector('.card', timeout=5000)
    rz = v.evaluate("() => ({ n: EpiRetours.items.length, st: EpiRetours.items[0] && EpiRetours.items[0].r.status, thumb: /blob:/.test(document.querySelector('.thumb').style.backgroundImage) })")
    check(rz['n'] == 1 and rz['st'] == 'envoye' and rz['thumb'], f'page rouverte : dernières archives relues, état gardé {rz}')
    v.click('.card'); v.wait_for_selector('.detail'); v.click('.detail [data-a=del]'); v.click('.ask [data-v="1"]'); v.wait_for_timeout(300)
    v.reload(); v.wait_for_timeout(800); v.evaluate("() => EpiRetours.ready")
    check(v.evaluate("() => EpiRetours.items.length") == 0, 'retour d’archive supprimé : plus montré après réouverture')
    # dossier des retours : système de fichiers privé de l'origine (même interface que File System Access), page en http
    import http.server, threading, functools
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=tmp))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    w = ctx.new_page(); w.on('pageerror', lambda e: verrs.append(str(e)))
    w.on('dialog', lambda d: verrs.append('boîte du navigateur : ' + d.message) or d.dismiss())
    w.goto(f'http://127.0.0.1:{srv.server_address[1]}/lire_les_retours.html'); w.wait_for_timeout(300)
    w.evaluate("""async () => { const F = SV.Feedback, R = await navigator.storage.getDirectory();
      for await (const [n] of R.entries()) await R.removeEntry(n, { recursive: true });
      const rt = await R.getDirectoryHandle('retours', { create: true });
      for (let i = 0; i < 4; i++) { const r = F.build({ kind: 'ui', severity: 'minor', text: 'Retour synthétique ' + i, user: 'Testeur B', capture: 'capture.png', now: '2026-12-16T1' + i + ':00:00' });
        const d = await rt.getDirectoryHandle(F.folderOf(r).split('/')[1], { create: true });
        const c = document.createElement('canvas'); c.width = 200; c.height = 120; const g = c.getContext('2d'); g.fillStyle = '#ddeeff'; g.fillRect(0, 0, 200, 120);
        const png = await new Promise(res => c.toBlob(res, 'image/png'));
        for (const [n, data] of [['retour.json', JSON.stringify(r)], ['capture.png', png]]) { const x = await (await d.getFileHandle(n, { create: true })).createWritable(); await x.write(data); await x.close(); } }
      await EpiRetours.openRoot(R, true); }""")
    w.wait_for_selector('.card'); w.wait_for_timeout(200)
    disk = "async () => { const R = await navigator.storage.getDirectory(), rt = await R.getDirectoryHandle('retours'), out = {}; for await (const [n, h] of rt.entries()) { const j = JSON.parse(await (await (await h.getFileHandle('retour.json')).getFile()).text()); const f = []; for await (const [m] of h.entries()) f.push(m); out[j.text] = { st: j.status, pr: j.priority, kind: j.kind, title: j.title, exp: j.expected, orig: j.captureOrig, files: f.sort() }; } let tr = []; try { for await (const [n] of (await R.getDirectoryHandle('corbeille')).entries()) tr.push(n); } catch (e) {} return { out, tr }; }"
    cards = w.locator('.card')
    cards.nth(0).locator('.pick').click(); cards.nth(2).click(modifiers=['Shift'])
    ns = w.evaluate("() => ({ n: EpiRetours.sel.size, txt: document.getElementById('nsel').textContent, on: document.querySelectorAll('.card.sel').length })")
    check(ns['n'] == 3 and ns['on'] == 3 and '3 sélectionné' in ns['txt'], f'sélection multiple : case puis Maj + clic = une plage de 3 {ns}')
    w.select_option('#bStatus', 'envoyer'); w.select_option('#bPrio', '2'); w.wait_for_timeout(400)
    D = w.evaluate(disk)
    nE = sum(1 for x in D['out'].values() if x['st'] == 'envoyer' and x['pr'] == 2)
    check(nE == 3 and w.evaluate("() => document.getElementById('lot').textContent").endswith('(3)'), f'état et priorité donnés aux 3 sélectionnés, écrits dans leurs retour.json {[(k[-1], x["st"], x["pr"]) for k, x in D["out"].items()]}')
    cards.nth(3).click(modifiers=['Control']); w.click('#none')
    check(w.evaluate("() => EpiRetours.sel.size") == 0, 'Ctrl + clic ajoute, « Aucun » vide la sélection')
    # détail : tous les champs
    cards.nth(3).locator('.ctitle').click(); w.wait_for_selector('.detail')
    t0 = w.evaluate("() => EpiRetours.current().r.text")
    w.fill('.detail [data-f=title]', 'Titre corrigé à la main'); w.dispatch_event('.detail [data-f=title]', 'change')
    w.select_option('.detail [data-f=kind]', 'bug'); w.fill('.detail [data-f=expected]', 'ce qui était attendu, ajouté après coup'); w.dispatch_event('.detail [data-f=expected]', 'change')
    w.wait_for_timeout(300)
    D = w.evaluate(disk); e1 = D['out'][t0]
    check(e1['title'] == 'Titre corrigé à la main' and e1['kind'] == 'bug' and e1['exp'].startswith('ce qui était attendu'), f'détail : titre, type, attendu modifiés et réécrits {e1}')
    # masque ajouté sur la capture, originale gardée
    w.click('.detail [data-a=annot]'); w.wait_for_selector('.ann canvas')
    bb = w.locator('.ann canvas').bounding_box()
    w.mouse.move(bb['x'] + bb['width'] * 0.1, bb['y'] + bb['height'] * 0.1); w.mouse.down(); w.mouse.move(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5, steps=5); w.mouse.up()
    w.click('.ann [data-a=ok]'); w.wait_for_selector('.detail [data-a=orig]', timeout=5000); w.wait_for_timeout(300)
    px = w.evaluate("""async (t) => { const it = EpiRetours.items.find(x => x.r.text === t), R = await navigator.storage.getDirectory(), rt = await R.getDirectoryHandle('retours');
      const read = async n => { const f = await (await it.dh.getFileHandle(n)).getFile(), b = await createImageBitmap(f), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); return Array.from(g.getImageData(40, 30, 1, 1).data).slice(0, 3); };
      return { cap: await read('capture.png'), orig: await read('capture_orig.png') }; }""", t0)
    check(px['cap'] == [0, 0, 0] and px['orig'][2] > 200, f'capture masquée réécrite, originale gardée (capture_orig.png) {px}')
    w.keyboard.press('Escape'); w.wait_for_timeout(200)
    # suppression : rangée dans corbeille/
    cards.nth(1).locator('.pick').click(); w.click('#bDel'); w.wait_for_selector('.ask'); w.click('.ask [data-v="1"]'); w.wait_for_timeout(600)
    D = w.evaluate(disk)
    check(len(D['out']) == 3 and len(D['tr']) == 1 and w.evaluate("() => EpiRetours.items.length") == 3, f'suppression : répertoire rangé dans corbeille/, retiré de la liste {D["tr"]}')
    # page rouverte : le dernier dossier est rouvert seul
    w.reload(); w.wait_for_timeout(300); w.evaluate("() => EpiRetours.ready"); w.wait_for_timeout(200)
    ro = w.evaluate("() => ({ n: EpiRetours.items.length, src: document.getElementById('src').textContent, dh: EpiRetours.items.every(it => !!it.dh) })")
    check(ro['n'] == 3 and ro['dh'] and 'dossier' in ro['src'], f'page rouverte : dernier dossier rouvert seul {ro}')
    srv.shutdown()
    check(not verrs, f'visionneuse sans erreur {verrs[:3]}')
    bad = [e for e in errs if 'favicon' not in e]
    check(not bad, f'aucune erreur dans la console {bad[:4]}')
    b.close()
print('ÉCHECS : %d' % len(fails) if fails else 'tout est ok')
sys.exit(1 if fails else 0)
