// node tools/tests/test_lint.mjs — v1.1.0 : contrôles statiques simples du code de src/.
//   1. Commentaire de fin de ligne qui avale du code : `instr;   // commentaire ; autre.instruction(…);` — la suite n'est
//      jamais exécutée (cause du bouton « Disposition » absent en 1.0.0). Écrire le commentaire au-dessus, ou /* … */.
//   2. Dessin d'un signal hors SV.Wave (polarité) : motif `yc - (… ) * ppu`.
//   3. Refonte, étape 3 : appels à touch() (écriture déclarée après coup) — leur nombre ne dépasse pas le plafond `touch`
//      de tools/tests/hooks_budget.json, qui ne fait que baisser ; tout nouveau code passe par this.edit(meta, fn).
//   4. Refonte, étape 6 : aucune erreur avalée en silence — un `catch` vide porte un commentaire qui dit pourquoi l'erreur est
//      sans conséquence, sinon il appelle SV.U.warn('module.fonction', e) ; une promesse se termine par
//      .catch(SV.U.ignore) (refus attendu) ou .catch(e => SV.U.warn(…, e)), jamais par .catch(() => {}).
//   5. Refonte, étape 6 : pas de boîte native (confirm, prompt, alert) hors de SV.Dialog (core.js) : await SV.Dialog.ask(…)
//      ou await SV.Dialog.askText(…, défaut).
//   6. Refonte, étape 5 : un `!important` de styles/ porte, juste au-dessus de sa règle, un commentaire `/* important : … */`
//      qui dit ce qu'il doit battre (style posé par le code, état prioritaire) ; un conflit entre deux règles se règle par
//      un sélecteur plus précis. Leur nombre ne dépasse pas le plafond `important` de hooks_budget.json.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const files = [];
const walk = d => {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) {
      if (f !== 'vendor') walk(p);
    } else if (f.endsWith('.js')) files.push(p);
  }
};
walk('src');
const ALLOW = new Set(); // « fichier:ligne » d'une phrase de commentaire prise pour du code (aucune à ce jour)
const hits = [];
for (const f of files)
  fs.readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      let idx = -1;
      for (const m of line.matchAll(/\/\//g)) {
        const pre = line.slice(0, m.index);
        if (
          (pre.match(/'/g) || []).length % 2 ||
          (pre.match(/"/g) || []).length % 2 ||
          (pre.match(/`/g) || []).length % 2 ||
          /[:\\]$/.test(pre) ||
          /\/$/.test(pre)
        )
          continue;
        idx = m.index;
        break;
      }
      if (idx >= 0) {
        const c = line.slice(idx + 2);
        if (
          /[;{}]\s*(this|const|let|if|for|return|[A-Za-z_$][\w$]*\s*\.\s*[A-Za-z_$][\w$]*\s*(=|\())/.test(c) &&
          /\)\s*;|=\s*[^=]/.test(c) &&
          !ALLOW.has(`${f}:${i + 1}`)
        )
          hits.push(`${f}:${i + 1}  code dans un commentaire de fin de ligne : ${c.trim().slice(0, 100)}`);
      }
      if (/\byc\s*-\s*\(?[^;]*\)?\s*\*\s*ppu\b/.test(line) && !/SV\.Wave/.test(line))
        hits.push(`${f}:${i + 1}  signal dessiné hors SV.Wave (polarité) : ${line.trim().slice(0, 100)}`);
    });
// 3. appels à touch() hors commentaires (la définition de patient_ui.js et les fonctions locales `touch = …` comptent pour leurs appels)
const TOUCH = /(?:\b(?:this|A|app|self)\.touch\(|(?<![.\w$])touch\()/g;
let touches = 0;
const perFile = {};
for (const f of files)
  fs.readFileSync(f, 'utf8')
    .split('\n')
    .forEach(line => {
      const t = line.trim();
      if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) return;
      const code = line.replace(/\/\*.*?\*\//g, '');
      const n = (code.match(TOUCH) || []).length - (/^\s*touch\(kind, id, text\) \{/.test(code) ? 1 : 0);
      if (n > 0) {
        touches += n;
        perFile[path.basename(f)] = (perFile[path.basename(f)] || 0) + n;
      }
    });
const budget = JSON.parse(
  fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'hooks_budget.json'), 'utf8')
);
if (process.argv.includes('--touch'))
  console.log(
    Object.entries(perFile)
      .sort((a, b) => b[1] - a[1])
      .map(([f, n]) => n + ' ' + f)
      .join('\n')
  );
if (budget.touch != null && touches > budget.touch)
  hits.push(
    `appels à touch() : ${touches}, plafond ${budget.touch} (tools/tests/hooks_budget.json) — passer par this.edit(meta, fn)`
  );
// 4. erreurs avalées en silence (fichiers produits par un outil exclus, comme pour la mise en forme)
const GEN = /elastix_wasm|growth_data|growth_cdc|sheet_pro/;
let catches = 0;
for (const f of files.filter(f => !GEN.test(f))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(
    /catch\s*(\(\s*[\w$]+\s*\))?\s*\{\s*\}|\.catch\(\s*\(\s*[\w$]*\s*\)\s*=>\s*(\{\s*\}|null|undefined)\s*\)/g
  )) {
    catches++;
    hits.push(
      `${f}:${src.slice(0, m.index).split('\n').length}  erreur avalée en silence : ${m[0]} — commentaire qui dit pourquoi, SV.U.warn ou SV.U.ignore`
    );
  }
}
// 5. boîtes natives du navigateur
for (const f of files.filter(f => !GEN.test(f) && path.basename(f) !== 'core.js')) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(^|[^.\w$'"`])(?:window\.)?(confirm|prompt|alert)\(/gm)) {
    const ln = src.slice(0, m.index).split('\n').length,
      line = src.split('\n')[ln - 1].trim();
    if (line.startsWith('*') || line.startsWith('//') || line.startsWith('/*')) continue;
    hits.push(`${f}:${ln}  boîte native ${m[2]}() : passer par SV.Dialog (core.js)`);
  }
}
// 6. !important des feuilles de styles
let importants = 0;
for (const f of fs.readdirSync('styles').filter(f => f.endsWith('.css'))) {
  const src = fs.readFileSync(path.join('styles', f), 'utf8');
  for (const m of src.matchAll(/!important/g)) {
    importants++;
    const before = src.slice(0, m.index),
      ruleStart = Math.max(before.lastIndexOf('}'), before.lastIndexOf('{', before.lastIndexOf('{') - 1)),
      head = before.slice(before.lastIndexOf('}') + 1, before.lastIndexOf('{'));
    if (!/\/\*\s*important\s*:/.test(head) && !/@media[^{]*$/.test(src.slice(ruleStart, before.lastIndexOf('{'))))
      hits.push(
        `styles/${f}:${before.split('\n').length}  !important sans commentaire « /* important : … */ » au-dessus de sa règle`
      );
  }
}
if (budget.important != null && importants > budget.important)
  hits.push(
    `styles/ : ${importants} !important, plafond ${budget.important} (hooks_budget.json) — régler le conflit par un sélecteur plus précis`
  );
if (hits.length) {
  console.error(hits.join('\n'));
  process.exit(1);
}
console.log(
  `OK lint (${files.length} fichiers : commentaires, polarité, aucune erreur avalée en silence, aucune boîte native, ${importants} !important commentés ; touch() : ${touches}${budget.touch != null ? ' / ' + budget.touch : ''})`
);
