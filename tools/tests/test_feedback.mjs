// node tools/tests/test_feedback.mjs — « Faire un retour » (feedback.js, sans DOM) : journal du poste borné, retour
// nettoyé de l'identité et des chemins personnels, répertoire du retour, lot de doléances ; visionneuse construite et
// lisible (feedback_viewer.js avec une fenêtre minimale). Données synthétiques.
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { fileURLToPath } from 'url';
const src = f => fileURLToPath(new URL('../../src/' + f, import.meta.url));
vm.runInThisContext(fs.readFileSync(src('zip.js'), 'utf8'), { filename: 'zip.js' });
vm.runInThisContext(fs.readFileSync(src('feedback.js'), 'utf8'), { filename: 'feedback.js' });
const F = globalThis.SV.Feedback;

// journal : messages répétés regroupés, 100 au plus
for (let i = 0; i < 130; i++) F.push('warn', ['message ' + i]);
F.push('error', ['même erreur']);
F.push('error', ['même erreur']);
const log = F.log();
assert.equal(log.length, 100, 'journal borné à 100 messages');
assert.equal(log[log.length - 1].n, 2, 'message répété compté, pas recopié');
F.noteNav({ stage: 'dossier', view: 'journal', obj: { x: 1 } }, 'work');
F.noteClick({ el: 'button#btnHelp', text: 'Aide' });

// retour nettoyé : identité remplacée, chemins personnels raccourcis, code du sujet gardé
const secrets = ['Dupontel', 'Albertine', '1987-03-04', '04/03/1987'];
const r = F.build({
  kind: 'bug',
  severity: 'block',
  text: 'Le dossier de Albertine DUPONTEL ne se recharge pas\nsuite du texte',
  expected: 'né le 04/03/1987, rechargé',
  user: 'Lucas G.',
  app: { version: '4.0.0-rc.1', build: { sha: 'abc1234', date: '2026-12-14' }, mode: 'folder' },
  env: { viewport: [1280, 1024] },
  where: { screen: 'work', loc: { stage: 'dossier', view: 'bilans' }, subject: 'HFAR0007' },
  console: [
    { t: '2026-12-14T21:00:00Z', level: 'error', msg: 'lecture de C:\\Users\\jdupont\\Documents\\x.edf impossible' },
  ],
  capture: 'capture.png',
  secrets,
  now: '2026-12-14T21:05:09',
});
const txt = JSON.stringify(r);
for (const s of ['Dupontel', 'DUPONTEL', 'Albertine', '04/03/1987', 'jdupont'])
  assert.ok(!txt.includes(s), 'retiré : ' + s);
assert.ok(r.text.includes('•••') && r.where.subject === 'HFAR0007', 'secrets masqués, code gardé');
assert.ok(r.console[0].msg.includes('C:\\Users\\…\\Documents'), 'répertoire personnel raccourci');
assert.equal(r.schema, 'episcope-retour/1');
assert.equal(r.status, 'nouveau');
assert.equal(r.title, 'Le dossier de ••• ••• ne se recharge pas', 'titre = première ligne');
assert.equal(r.counts.errors, 1);
assert.deepEqual(r.trail[r.trail.length - 1].loc, { stage: 'dossier', view: 'journal' }, 'objet du lieu non recopié');
assert.equal(r.clicks[r.clicks.length - 1].text, 'Aide');
assert.match(
  F.folderOf(r),
  /^retours\/2026-12-14_210509_LucasG_r[a-z0-9]+$/,
  'répertoire daté, utilisateur sans espace'
);
assert.equal(F.safeUser('Éloïse'), 'Eloise');
assert.equal(F.safeUser(''), 'poste');
assert.equal(F.build({ kind: 'xx', severity: 'yy', text: 't' }).kind, 'bug', 'type inconnu → bug');

// lot : le plus prioritaire d'abord, console et clics repris
const r2 = F.build({ kind: 'idea', severity: 'minor', text: 'Idée : trier par date', now: '2026-12-13T10:00:00' });
r2.priority = 3;
const lot = F.lotText([Object.assign({}, r, { folder: F.folderOf(r) }), r2], { date: '2026-12-15' });
assert.ok(lot.startsWith('# Lot de retours EpiScope — 2026-12-15'));
assert.ok(lot.indexOf('Idée : trier par date') < lot.indexOf('ne se recharge pas'), 'priorité d’abord');
assert.ok(lot.includes('construction abc1234') && lot.includes('**Console**') && lot.includes('« Aide »'));
assert.ok(!lot.includes('Dupontel'));

// visionneuse : page autonome qui reprend zip.js et feedback.js, script valide
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(src('feedback_viewer.js'), 'utf8'), { filename: 'feedback_viewer.js' });
const html = F.viewerHtml();
assert.ok(html.startsWith('<!DOCTYPE html>') && html.includes('Préparer le lot'));
const js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
assert.ok(!/<\/script/i.test(js), 'pas de fin de script dans le script');
new vm.Script(js, { filename: 'lire_les_retours.html' });
assert.ok(F.LISEZMOI.includes('lire_les_retours.html'));
console.log('test_feedback : tout est ok');
