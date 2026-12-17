// node tools/tests/inpage/prepare.mjs <répertoire>   (depuis la racine du dépôt)
// Ligne v4 — prépare ce qu'il faut pour les essais faits DANS la page (tools/tests/inpage/epitest.js) : tracés synthétiques
// (trois crises SEEG, un intercritique SEEG, un EEG de scalp), schéma d'électrodes de la fixture, script des essais, et
// index.json qui les liste. Le répertoire peut être servi par le serveur local d'un poste (essais dans un vrai navigateur)
// ou lu par Playwright. Aucune donnée de patient : tout est généré.
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { synthSeizure, writeBrainVision } from '../synth_seeg.mjs';

const out = path.resolve(process.argv[2] || 'tools/tests/out/essais');
fs.mkdirSync(out, { recursive: true });
// électrodes du tracé synthétique : noms du schéma de la fixture, six plots chacune
const [EZ, EZ2, PROP, SLOW, N1, N2] = ['B’', 'A’', 'TB’', 'TP’', 'GPH’', 'OR’'];
const PLAN_A = [
  { e: EZ, n: 6, role: 'ez', t: 40.0, gain: [1, 0.85, 0.45, 0.15] },
  { e: EZ2, n: 6, role: 'ez', t: 40.8, gain: [0.9, 0.6, 0.25] },
  { e: PROP, n: 6, role: 'prop', t: 46.0, gain: [0.8, 0.6, 0.3] },
  { e: SLOW, n: 6, role: 'slow', t: 52.0, gain: [0.8, 0.6] },
  { e: N1, n: 6, role: 'none' },
  { e: N2, n: 6, role: 'none' },
];
const PLAN_B = PLAN_A.map(p => (p.t != null ? Object.assign({}, p, { t: p.t + 1.5 }) : p)),
  PLAN_I = PLAN_A.map(p => ({ e: p.e, n: 6, role: 'none' }));
const IED = [
  { e: EZ, k: [1, 2, 3], spk: 20, r: 24, fr: 16, frOnSpk: 0.8, rAmp: 40, frAmp: 30, slow: { f: 1, amp: 60 } },
];
const LINKS = [{ from: EZ + '1', ref: EZ + '2', to: [EZ2 + '1', EZ2 + '2'], gain: [1, 0], lag: 0.02, g: 1.2 }];
const index = { files: {} };
for (const [key, base, opt] of [
  ['ictal1', 'sub-synt_task-ictal_run-01', { plan: PLAN_A, fs: 512, dur: 95, end: 78, seed: 7 }],
  ['ictal2', 'sub-synt_task-ictal_run-02', { plan: PLAN_B, fs: 512, dur: 90, end: 72, seed: 8 }],
  ['ictal3', 'sub-synt_task-ictal_run-03', { plan: PLAN_A, fs: 512, dur: 90, end: 70, seed: 9 }],
  [
    'inter',
    'sub-synt_task-interictal_run-01',
    { plan: PLAN_I, ied: IED, links: LINKS, inter: true, fs: 1024, dur: 60, seed: 11 },
  ],
]) {
  const d = path.join(out, key);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
  writeBrainVision(d, base, synthSeizure(opt));
  index.files[key] = fs
    .readdirSync(d)
    .sort()
    .map(f => key + '/' + f);
}
{
  const r = spawnSync(process.execPath, ['tools/tests/make_scalp_edf.mjs'], { stdio: 'ignore' });
  if (r.status !== 0) throw new Error('make_scalp_edf.mjs');
  fs.mkdirSync(path.join(out, 'scalp'), { recursive: true });
  fs.copyFileSync('tools/tests/out/scalp_synth.edf', path.join(out, 'scalp', 'scalp_synth.edf'));
  index.files.scalp = ['scalp/scalp_synth.edf'];
}
{
  const FX = JSON.parse(fs.readFileSync('tools/tests/fixtures/exemple_seeg_temporal_mesial_gauche.json', 'utf8'));
  index.fx = { electrodes: FX.electrodes, stims: FX.stims, thermo: FX.thermo || [] };
}
fs.copyFileSync('tools/tests/inpage/epitest.js', path.join(out, 'epitest.js'));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index));
console.log(
  'essais prêts dans ' +
    out +
    ' : ' +
    Object.values(index.files).reduce((s, a) => s + a.length, 0) +
    ' fichiers de tracés'
);
