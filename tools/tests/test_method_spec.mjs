// ligne v4 (lot 4g) — les réglages d'une méthode sont décrits une fois dans le registre ; une méthode nouvelle s'y inscrit.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ctx = { console, setTimeout, clearTimeout, TextEncoder, TextDecoder };
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['src/core.js', 'src/ieeg.js', 'src/ieeg_methods.js', 'src/provenance.js']) {
  try {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  } catch (e) {
    if (f !== 'src/core.js') throw e;
  }
}
const P = ctx.SV.Prov,
  IE = ctx.SV.IEEG,
  J = x => JSON.parse(JSON.stringify(x));

// EI : la fiche porte les mêmes valeurs par défaut que le calcul (IE.DEF) — elles ne peuvent pas diverger sans que ce test le dise
const D = P.defaults('ei');
for (const k of ['nu', 'lambda', 'tau', 'H', 'win', 'line']) assert.equal(D[k], IE.DEF[k], 'défaut de ' + k);
assert.deepEqual(J(P.groupsOf('ei').map(g => [g[0], g[1], g[2].map(p => p.k)])), [
  ['ph', 'Page–Hinkley', ['nu', 'lambda', 'tau', 'H']],
  ['er', 'Rapport d’énergie', ['win', 'line']],
]);
assert.deepEqual(JSON.parse(JSON.stringify(P.defaults('ei', 'ph'))), { nu: 0.5, lambda: 8, tau: 1, H: 5 });
// bornes : un réglage hors de sa fiche y est ramené, une valeur absente reprend le défaut, une option inconnue aussi
{
  const Q = { nu: 9, lambda: -3, tau: 0, H: 'x', win: 7, line: 60 };
  const fixed = P.clean('ei', Q);
  assert.deepEqual(JSON.parse(JSON.stringify(Q)), { nu: 3, lambda: 0.5, tau: 0.1, H: 5, win: 1, line: 60 });
  assert.deepEqual(J([...fixed].sort()), ['H', 'lambda', 'nu', 'tau', 'win']);
  const ok = { nu: 0.5, lambda: 8, tau: 1, H: 5, win: 1, line: 50, start: 12, autre: 'gardé' };
  assert.equal(P.clean('ei', ok).length, 0);
  assert.equal(ok.autre, 'gardé');
}
// les réglages d'un calcul se lisent avec les noms de la fiche ; une clé hors fiche garde la table commune, puis sa clé
assert.equal(
  P.paramText({ method: 'ei', params: { nu: 0.5, lambda: 8, tau: 1, start: 12.5, zz: 3 } }),
  'biais ν 0,5 · seuil λ 8 · τ 1 s · début 12,5 s · zz 3'
);
assert.deepEqual(J(P.spec('max')), [], 'méthode sans fiche de réglages : liste vide, rien ne casse');
assert.deepEqual(J(P.groupsOf('inconnue')), []);

// cEI et PEI (lot 4h) : mêmes défauts que le calcul ; un champ conditionnel (τ à la main) ; une liste à valeurs de texte
{
  const IM = ctx.SV.IEEGM,
    C = P.defaults('cei'),
    E = P.defaults('pei');
  assert.deepEqual(J(C), {
    thr: IM.CEI.thr,
    ezn: IE.EZT.cei,
    lo: IM.CEI.band[0],
    hi: IM.CEI.band[1],
    win: IM.CEI.win,
    step: IM.CEI.step,
    lag: IM.CEI.lag,
  });
  for (const k of ['D', 'tau', 'win', 'step', 'pre', 'post', 'tauMode', 'artRms'])
    assert.equal(E[k], IM.PE[k], 'PEI, défaut de ' + k);
  assert.equal(E.thr, IE.EZT.pei);
  assert.equal(E.gm, true);
  const tau = P.spec('pei').find(p => p.k === 'tau');
  assert.equal(tau.when({ tauMode: 'auto' }), false);
  assert.equal(tau.when({ tauMode: 'manual' }), true);
  const Q = { tauMode: 'autre', D: 9, pre: 2, gm: 0, thr: 2 };
  P.clean('pei', Q);
  assert.deepEqual([Q.tauMode, Q.D, Q.pre, Q.gm, Q.thr], ['auto', 3, 10, false, 0.95]);
  assert.equal(
    P.paramText({ method: 'cei', params: { thr: 0.2, lo: 12, hi: 45 } }),
    'seuil h² 0,2 · bande, bas 12 Hz · bande, haut 45 Hz'
  );
}
// Delphos : mêmes défauts que le calcul ; un réglage rangé en secondes et montré en millisecondes
{
  const IM = ctx.SV.IEEGM,
    H = P.defaults('hfo');
  for (const k of ['fmin', 'vpo', 'thr', 'oscRatio', 'oscSpread', 'spkRatio', 'spkSpread'])
    assert.equal(H[k], IM.DELPHOS[k], 'Delphos, défaut de ' + k);
  assert.deepEqual([H.cooc, H.coupling, H.slowLo, H.slowHi], [0.1, true, 0.5, 2]);
  assert.equal(
    P.paramText({ method: 'hfo', params: { cooc: 0.15, thr: 40 } }),
    'pointe avec HFO, écart 150 ms · seuil 40'
  );
}
// h² (défauts d'une crise, variante intercritique), empreinte et EM : mêmes défauts que le calcul
{
  const IM = ctx.SV.IEEGM,
    H = P.defaults('h2'),
    HI = P.defaults('h2', null, 'inter'),
    F = P.defaults('fp'),
    E = P.defaults('em');
  assert.deepEqual([H.win, H.step, H.lagStep, H.maxE, H.thr, H.band], [3, 1, 1, 80, 0.3, 'large']);
  assert.deepEqual([HI.win, HI.step, HI.lagStep, HI.maxE, HI.lag], [4, 2, 2, 60, 0.1]);
  assert.equal(
    P.spec('h2')
      .find(p => p.k === 'thr')
      .when({ kind: 'inter' }),
    false
  );
  assert.deepEqual(
    J(
      P.spec('h2')
        .find(p => p.k === 'band')
        .options.map(o => o[0])
    ),
    Object.keys(IM.H2BANDS)
  );
  for (const k of ['faLo', 'faThr', 'faMinDur', 'supThr', 'supArea', 'spkZ'])
    assert.equal(F[k], IM.FP[k], 'empreinte, défaut de ' + k);
  assert.deepEqual([F.clear, F.early, F.tau, F.tw], [IM.FPT.clear, IM.FPT.early, IM.FPT.tau, true]);
  assert.deepEqual(
    [E.b0, E.b1, E.lat, E.dur, E.p, E.corr, E.notch, E.lo, E.hi],
    [IM.EM.base[0], IM.EM.base[1], IM.EM.lat, IM.EM.dur, IM.EM.p, IM.EM.corr, IM.EM.notch, IM.EM.band[0], IM.EM.band[1]]
  );
  assert.equal(P.paramText({ method: 'fp', params: { supArea: 0.031 } }), 'aire de suppression 3,1 %');
  const Q = { b0: 4, clear: 0.83 };
  P.clean('em', Q);
  assert.equal(Q.b0, -1, 'référence : avant le début');
}
// une méthode nouvelle : inscrite avec sa fiche et sa fonction de calcul
assert.deepEqual(J(P.extra()), []);
const M = P.register('rms', {
  v: '0.1.0',
  label: 'RMS',
  ref: 'essai',
  on: 'ict',
  unit: 'µV',
  groups: { g: 'Réglages' },
  params: [
    { k: 'hp', group: 'g', kind: 'number', label: 'passe-haut', unit: 'Hz', def: 1, min: 0, max: 100 },
    { k: 'log', group: 'g', kind: 'check', label: 'échelle log', def: false },
  ],
  compute: c => ({ rows: c.channels.map((ch, i) => ({ name: ch.name, value: i })) }),
});
assert.equal(M.level, 'variant', 'niveau par défaut : jamais « vérifiée » sans test de comparaison');
assert.deepEqual(J(P.extra()), ['rms']);
assert.equal(P.versionOf('rms'), '0.1.0');
assert.equal(P.register('rms', { v: '9.9.9', label: 'autre' }), M, 'une méthode déjà inscrite n’est pas remplacée');
assert.equal(P.register('ei', { v: '9', label: 'x' }), P.METHODS.ei);
assert.deepEqual(JSON.parse(JSON.stringify(P.defaults('rms'))), { hp: 1, log: false });
{
  const Q = { hp: 500, log: 1 };
  P.clean('rms', Q);
  assert.deepEqual(JSON.parse(JSON.stringify(Q)), { hp: 100, log: true });
}
assert.equal(P.paramText({ method: 'rms', params: { hp: 2, log: true } }), 'passe-haut 2 Hz · échelle log oui');
// ligne de source et en-tête de CSV tirés de la fiche (plus de texte écrit à la main dans un panneau)
assert.equal(P.methodTitle('ei'), 'EI (Bartolomei, Chauvel, Wendling, Brain 2008)');
assert.equal(P.methodTitle('hfo:rate'), P.methodTitle('hfo'));
{
  const def = P.defaults('ei'),
    src = P.sourceText('ei', { montage: 'bipolaire', params: Object.assign({ start: 10, end: 60, szEnd: 55 }, def) });
  assert.equal(
    src,
    'EI (Bartolomei, Chauvel, Wendling, Brain 2008) · bipolaire · biais ν 0,5 · seuil λ 8',
    'réglages principaux toujours dits, les autres seulement hors défaut ; la fenêtre n’est pas un réglage'
  );
  assert.ok(/^EI\b/.test(src), 'le jeu reste reconnu comme un EI par sa source (jeux d’avant le champ method)');
  assert.match(
    P.sourceText('ei', { montage: 'bipolaire', params: Object.assign({}, def, { tau: 2 }) }),
    /seuil λ 8 · τ 2 s$/
  );
  assert.match(
    P.sourceText('rms', {
      montage: 'bipolaire',
      params: { hp: 2, log: true },
      window: { start: 1.04, end: 9 },
      brief: false,
    }),
    / · bipolaire · passe-haut 2 Hz · échelle log oui · fenêtre 1–9 s$/
  );
  const H = P.csvHead('ei', {
    title: 'tracé',
    montage: 'bipolar',
    window: { start: 10, end: 60 },
    params: def,
    more: ['fin de crise 55 s'],
  });
  assert.equal(H[0], '# EpiScope — EI (Bartolomei, Chauvel, Wendling, Brain 2008) — tracé');
  assert.equal(
    H[1],
    '# montage bipolar; fenêtre 10–60 s; fin de crise 55 s; biais ν 0,5; seuil λ 8; τ 1 s; H 5 s; fenêtre D 1 s; secteur 50 Hz',
    'en-tête : tous les réglages de la fiche'
  );
}
for (const bad of [
  ['R', { v: '1', label: 'x' }],
  ['ab', { label: 'x' }],
  ['abc', { v: '1', label: 'x', params: [{ k: 'a', kind: 'slider', def: 1 }] }],
  ['abd', { v: '1', label: 'x', params: [{ k: 'a', kind: 'number' }] }],
  [
    'abe',
    {
      v: '1',
      label: 'x',
      params: [
        { k: 'a', kind: 'number', def: 1 },
        { k: 'a', kind: 'number', def: 2 },
      ],
    },
  ],
])
  assert.throws(() => P.register(bad[0], bad[1]), /méthode/, 'fiche refusée : ' + bad[0]);
assert.equal(P.register('nocalc', { v: '1.0.0', label: 'Sans calcul' }).label, 'Sans calcul');
assert.deepEqual(J(P.extra()), ['rms'], 'sans compute : pas d’onglet du panneau commun');
// lot 4 (fin) : le panneau des sources tire ses réglages de sa fiche, comme les autres méthodes
{
  const D = P.defaults('esp'),
    Ds = P.defaults('esp', null, 'scalp');
  assert.deepEqual([D.det, D.thr, D.k, D.k1, D.corr, D.f1, D.f2], ['janca', 0.5, 5, 3.65, 0.85, 1, 45]);
  assert.deepEqual([Ds.det, Ds.f2], ['spikenet', 35], 'variante « scalp »');
  const shown = det =>
    P.groupsOf('esp')
      .find(g => g[0] === 'd')[2]
      .filter(p => typeof p.when !== 'function' || p.when({ det }))
      .map(p => p.k);
  assert.deepEqual(J(shown('janca')), ['k1', 'corr']);
  assert.deepEqual(J(shown('morph')), ['k', 'corr']);
  assert.deepEqual(J(shown('spikenet2')), ['thr', 'fine', 'corr'], 'les champs suivent le détecteur');
  const Q = { det: 'inconnu', thr: 3, k: 1, k1: 99, corr: 0.1, f1: 1, f2: 45 };
  P.clean('esp', Q);
  assert.deepEqual([Q.det, Q.thr, Q.k, Q.k1, Q.corr], ['janca', 0.95, 3, 10, 0.5], 'bornes de la fiche');
  assert.deepEqual(J(P.defaults('esz')), { off: 0, len: 2, band: 'auto', f1: 4, f2: 8 });
  assert.equal(P.defaults('esz', null, 'scalp').len, 3);
  assert.deepEqual(J(P.defaults('src')), J(P.defaults('esz')));
  assert.equal(
    P.paramText({ method: 'esp', params: { det: 'janca', k1: 3.65, corr: 0.85 } }).includes('seuil k1'),
    true,
    'réglages nommés dans la ligne de source'
  );
}
// onglet « Quantifications » d'une crise : méthodes utiles en période critique (rms, inscrite plus haut, n'est pas intercritique)
assert.deepEqual(J(P.crisisMethods('scalp')), ['esz']);
assert.deepEqual(J(P.crisisMethods('ieeg')), ['ei', 'cei', 'pei', 'h2', 'fp', 'em', 'src', 'rms']);
console.log('OK fiche des réglages d’une méthode (EI), bornes, texte, inscription d’une méthode nouvelle, sources');
