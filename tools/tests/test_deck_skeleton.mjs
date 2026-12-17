// node tools/tests/test_deck_skeleton.mjs — ligne v4 : squelette d'un diaporama de staff (familles de pages, ordre, masquées).
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync('src/core.js', 'utf8'));
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;
assert.deepEqual(['sz:abc', 'c:9', 't:Patient|Présentation', 'concl', 'seegint:E1'].map(S.deckFamily), [
  'sz',
  'c',
  't:Patient|Présentation',
  'concl',
  'seegint',
]);
// un diaporama réglé : la concordance remontée avant les crises, les thermocoagulations masquées, un titre changé
const keys = ['title', 'hx', 'concord', 'sz:a', 'sz:b', 'stims:E1', 'thermo:E1', 'hyp:h1', 'concl'];
const deck = {
  items: {
    'thermo:E1': { hidden: true },
    'sz:a': { hidden: true },
    title: { title: 'Présentation du cas' },
    'hyp:h1': { title: 'H1 temporale' },
  },
};
const sk = S.deckSkeleton(keys, deck);
assert.deepEqual(sk.order, ['title', 'hx', 'concord', 'sz', 'stims', 'thermo', 'hyp', 'concl']);
assert.deepEqual(
  sk.hidden,
  ['thermo'],
  'famille masquée : toutes ses pages le sont (une crise masquée sur deux ne masque pas la famille)'
);
assert.deepEqual(sk.titles, { title: 'Présentation du cas' }, 'titres gardés : pages sans identifiant seulement');
// appliqué à un autre patient : trois crises, une SEEG de plus, une famille inconnue du squelette
const other = ['title', 'hx', 'img', 'sz:x', 'sz:y', 'sz:z', 'stims:E7', 'thermo:E7', 'concord', 'hyp:k', 'concl'];
const ap = S.deckApplySkeleton(other, sk);
assert.deepEqual(
  ap.order,
  ['title', 'hx', 'img', 'concord', 'sz:x', 'sz:y', 'sz:z', 'stims:E7', 'thermo:E7', 'hyp:k', 'concl'],
  'ordre des familles ; « img », inconnue, reste après la page qui la précède'
);
assert.deepEqual(ap.hidden, ['thermo:E7']);
assert.deepEqual(ap.titles, { title: 'Présentation du cas' });
// sans squelette : l'ordre automatique, rien de masqué
assert.deepEqual(S.deckApplySkeleton(other, null), { order: other, hidden: [], titles: {} });
assert.deepEqual(S.deckSkeleton([], null), { order: [], hidden: [], titles: {} });
// pages attendues absentes : familles du modèle du service (non masquées), à défaut la liste d'usage du type de staff
{
  const M = S.deckMissing(['title', 'hx', 'sz:a', 'concord', 'concl'], null, 'post_seeg');
  assert.deepEqual(
    M.map(x => x.family),
    ['img', 'impl', 'seegint', 'seegsz', 'seegsyn', 'hyp', 'dec']
  );
  assert.ok(M.every(x => x.sec && x.title && x.need));
  assert.deepEqual(
    S.deckMissing(['hx', 'img', 'eegint:E1', 'sz:a', 'syn:E1', 'hyp:h', 'dec:d'], null, 'post_phase1'),
    [],
    'tout y est'
  );
  assert.deepEqual(
    S.deckMissing(['title', 'concl'], sk, 'post_seeg').map(x => x.family),
    ['hx', 'sz', 'stims', 'hyp'],
    'modèle du service : ses familles non masquées (thermo masquée), les pages sans donnée (title, concord, concl) ne manquent jamais'
  );
  assert.deepEqual(
    S.deckMissing([], null, 'inconnu').map(x => x.family),
    S.DECK_USUAL[''],
    'type inconnu : liste courte'
  );
  for (const L of Object.values(S.DECK_USUAL))
    for (const f of L) assert.ok(S.DECK_PAGES[f], 'famille d’usage décrite : ' + f);
}
console.log('OK squelette du diaporama ; pages attendues absentes');
