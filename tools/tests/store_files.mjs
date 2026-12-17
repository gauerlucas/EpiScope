// Fichiers du modèle du dossier (SV.Store) dans l'ordre d'index.html : src/store.js puis ses parties src/store/*.js.
// Un test Node qui charge le modèle les charge tous, dans cet ordre (refonte, étape 4 : store.js découpé par domaine).
//   STORE     : chemins depuis la racine du dépôt (« src/store.js », « src/store/dates.js »…)
//   STORE_SRC : chemins depuis src/ (« store.js », « store/dates.js »…)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const STORE = [
  ...fs
    .readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    .matchAll(/<script src="(src\/store(?:\.js|\/[\w-]+\.js))"><\/script>/g),
].map(m => m[1]);
export const STORE_SRC = STORE.map(f => f.slice(4));
if (STORE[0] !== 'src/store.js') throw new Error('index.html : src/store.js doit précéder ses parties');
