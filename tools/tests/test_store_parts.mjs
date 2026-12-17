// node tools/tests/test_store_parts.mjs — refonte, étape 4 : store.js découpé en parties src/store/*.js (même API SV.Store).
// Vérifie l'ordre de chargement d'index.html : chaque partie ne lit, à son chargement, que des noms déjà posés par store.js
// ou par une partie qui la précède ; aucun nom n'est exporté deux fois ; chaque liaison de store.js vers une partie
// ou d'une partie vers une autre (fwd, liée à l'appel) trouve sa fonction ; chaque fichier reste sous le plafond de taille. Aucune donnée.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
// plafonds : store.js garde le noyau (vocabulaires, création, normalisation, requêtes, espace de travail, portées) ; une
// partie qui dépasse son plafond se découpe à son tour, le plafond ne monte pas
const MAX_LINES = { 'src/store.js': 2400 },
  MAX_PART = 1000; // lignes après mise en forme (Prettier, étape 7)
const list = s =>
  s
    .split(',')
    .map(x => x.trim())
    .filter(Boolean);
const seen = new Map(),
  problems = [];
for (const f of STORE) {
  const t = fs.readFileSync(f, 'utf8'),
    n = t.split('\n').length;
  if (n > (MAX_LINES[f] || MAX_PART)) problems.push(`${f} : ${n} lignes > ${MAX_LINES[f] || MAX_PART}`);
  if (f !== 'src/store.js') {
    const S = globalThis.SV.Store,
      K = S._k;
    for (const [, names, from] of t.matchAll(/const \{([^}]*)\} = (S|K);/g))
      for (const x of list(names))
        if (!((from === 'S' ? S : K) && x in (from === 'S' ? S : K)))
          problems.push(
            `${f} lit ${from === 'S' ? 'SV.Store' : 'le noyau'}.${x} avant qu'il soit posé (ordre d'index.html)`
          );
    for (const [, from, names] of t.matchAll(/Object\.assign\((S|K), \{([^}]*)\}\);/g))
      for (const x of list(names)) {
        if (seen.has(x)) problems.push(`${x} exporté par ${seen.get(x)} et par ${f}`);
        seen.set(x, f);
      }
  }
  vm.runInThisContext(t, { filename: f });
}
const S = globalThis.SV.Store;
for (const f of STORE)
  for (const [, x] of fs.readFileSync(f, 'utf8').matchAll(/(\w+) = fwd\('(\w+)'\)/g))
    if (typeof S[x] !== 'function' && typeof S._k[x] !== 'function')
      problems.push(`${f} : liaison ${x} sans fonction dans SV.Store`);
for (const [k, v] of Object.entries(S)) if (v === undefined) problems.push(`SV.Store.${k} indéfini`);
assert.deepEqual(problems, [], problems.join('\n'));
console.log(`OK parties du modèle : ${STORE.length} fichiers, ${Object.keys(S).length} noms dans SV.Store`);
