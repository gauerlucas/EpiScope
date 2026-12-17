// Nature d'un tracé (SEEG / EEG de scalp) : reconnaissance d'après les noms des voies, choix de l'utilisateur, montages.
// Données synthétiques : noms de voies inventés. node tools/tests/test_rec_nature.mjs
import { STORE } from './store_files.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ctx = {
  console,
  Float32Array,
  Float64Array,
  Int16Array,
  Int32Array,
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Map,
  Set,
  Math,
  Date,
  JSON,
  Promise,
  setTimeout,
  TextDecoder,
  TextEncoder,
  DataView,
  ArrayBuffer,
};
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
ctx.SV = {};
vm.createContext(ctx);
for (const f of ['src/core.js', ...STORE, 'src/esi.js', 'src/ieeg.js'])
  vm.runInContext(readFileSync(join(ROOT, f), 'utf8'), ctx, { filename: f });
const SV = ctx.SV,
  E = SV.ESI,
  IE = SV.IEEG,
  S = SV.Store;
let n = 0,
  bad = 0;
const ok = (c, m) => {
  n++;
  if (!c) {
    bad++;
    console.log('ÉCHEC ' + m);
  }
};
const shaft = (e, k) => Array.from({ length: k }, (_, i) => e + (i + 1));
// 1. SEEG dont les électrodes portent des lettres du 10-20 : T, F, P, O, C — lue à tort comme un scalp avant
const seegTFPO = [...shaft('T', 10), ...shaft('F', 10), ...shaft('P', 10), ...shaft('O', 8), ...shaft('C', 8), 'ECG'];
ok(
  E.natureOf(seegTFPO).nature === 'ieeg' && !E.isScalp(seegTFPO),
  'SEEG aux électrodes T, F, P, O, C : SEEG (' + E.natureOf(seegTFPO).why + ')'
);
ok(
  E.natureOf(seegTFPO.map(x => 'EEG ' + x + '-Ref')).nature === 'ieeg',
  'id. avec les préfixes et suffixes d’un export (« EEG T3-Ref »)'
);
// 2. SEEG classique (primes) ; SEEG enregistrée en bipolaire avec des noms du 10-20
ok(E.natureOf([...shaft('A’', 12), ...shaft('B’', 12), ...shaft('TB', 8)]).nature === 'ieeg', 'SEEG à primes');
const bip = [];
for (const e of ['F', 'T', 'P', 'C']) for (let k = 1; k < 8; k++) bip.push(e + k + '-' + e + (k + 1));
ok(
  E.natureOf(bip).nature === 'ieeg' && E.recordedMontage(bip).kind !== 'bip',
  'SEEG bipolaire « F3-F4 », « T7-T8 » : pas un montage de scalp'
);
// 3. vrais scalps
const s1020 = 'Fp1 Fp2 F7 F3 Fz F4 F8 T3 C3 Cz C4 T4 T5 P3 Pz P4 T6 O1 O2'.split(' ');
ok(
  E.natureOf(s1020).nature === 'scalp' && E.natureOf(s1020, { seeg: true }).nature === 'scalp',
  'scalp 10-20, même dans une exploration SEEG'
);
ok(E.natureOf(s1020.map(x => 'EEG ' + x + '-Ref')).nature === 'scalp', 'scalp « EEG Fp1-Ref »');
const banana =
  'Fp1-F7 F7-T3 T3-T5 T5-O1 Fp1-F3 F3-C3 C3-P3 P3-O1 Fz-Cz Cz-Pz Fp2-F4 F4-C4 C4-P4 P4-O2 Fp2-F8 F8-T4 T4-T6 T6-O2'.split(
    ' '
  );
ok(
  E.natureOf(banana).nature === 'scalp' && E.recordedMontage(banana).kind === 'bip',
  'scalp enregistré en double banane'
);
const hd = [];
for (const [e, L] of [
  ['F', 10],
  ['FC', 6],
  ['C', 6],
  ['CP', 6],
  ['P', 10],
  ['AF', 0],
  ['T', 0],
])
  for (let k = 1; k <= L; k++) hd.push(e + k);
hd.push(
  'Fp1',
  'Fp2',
  'Fz',
  'FCz',
  'Cz',
  'CPz',
  'Pz',
  'Oz',
  'O1',
  'O2',
  'T7',
  'T8',
  'T9',
  'T10',
  'AF3',
  'AF4',
  'AF7',
  'AF8'
);
ok(
  E.natureOf(hd).nature === 'scalp',
  'scalp haute densité (F1 à F10, C1 à C6 avec leurs médianes) : scalp (' + E.natureOf(hd).why + ')'
);
// 4. noms du 10-10 sans médiane ni frontopolaire : l'exploration tranche
const amb = [...shaft('F', 10), ...shaft('P', 10), ...shaft('C', 6)].filter(x => !/^(F|P)[1-5]$/.test(x) || true);
ok(
  E.natureOf(['F7', 'F8', 'P7', 'P8', 'F3', 'F4', 'P3', 'P4', 'C3', 'C4', 'O1', 'O2']).nature === 'scalp' &&
    E.natureOf(['F7', 'F8', 'P7', 'P8', 'F3', 'F4', 'P3', 'P4', 'C3', 'C4', 'O1', 'O2'], { seeg: true }).nature ===
      'ieeg',
  'noms ambigus : scalp en phase 1, SEEG dans une exploration SEEG'
);
// 5. le choix de l'utilisateur l'emporte et n'est plus relu
const rec = { title: 'Crise 1', channels: seegTFPO.map(name => ({ name })) },
  exS = { kind: 'seeg' },
  exP = { kind: 'phase1' };
ok(S.recNature(rec, exS).nature === 'ieeg' && S.recNature(rec, exS).by === 'auto', 'tracé : nature reconnue');
ok(
  S.setRecNature(rec, 'scalp', exS) === 'scalp' &&
    rec.modalityBy === 'user' &&
    rec.datatype === 'eeg' &&
    S.recNature(rec, exS).by === 'user' &&
    S.recNature(rec, exS).nature === 'scalp',
  'nature indiquée : scalp, gardée'
);
ok(
  S.setRecNature(rec, '', exS) === 'ieeg' && !rec.modalityBy && !rec.datatype,
  'retour à la reconnaissance automatique'
);
const recSc = { title: 'EEG', channels: s1020.map(name => ({ name })) };
ok(
  S.recNature(recSc, exP).nature === 'scalp' &&
    S.setRecNature(recSc, 'ieeg', exP) === 'ieeg' &&
    rec.datatype === undefined &&
    recSc.datatype === 'ieeg',
  'scalp reconnu, puis dit SEEG par l’utilisateur'
);
// 6. montages : la nature dite décide, pas les noms
const chans = seegTFPO.map(name => ({ name, type: name === 'ECG' ? 'ECG' : 'SEEG' }));
const D0 = IE.montage(chans, 'bipolar', { nature: 'ieeg' }),
  Db = IE.montage(chans, 'banana', { nature: 'ieeg' });
ok(
  D0.filter(d => d.seeg).length === 9 * 3 + 7 * 2 &&
    D0.every(d => !d.scalp) &&
    D0.some(d => d.name === 'T3-T4' || d.name === 'T3-4' || /^T3-?T?4$/.test(d.name)),
  'SEEG dite : bipolaire entre plots voisins (' + D0.filter(d => d.seeg).length + ' paires, ex. ' + D0[2].name + ')'
);
ok(Db.length === D0.length && Db.every(d => !d.scalp), 'SEEG dite : un montage de scalp demandé revient au bipolaire');
const M0 = IE.montage(chans, 'mono', { nature: 'ieeg' });
ok(
  M0.filter(d => d.seeg).length === 46 && M0.every(d => !d.scalp) && M0[0].elec !== '·',
  'SEEG dite : référence — une voie par plot, rangée par électrode'
);
const few = ['Fp1', 'Fp2', 'C3', 'C4', 'O1', 'O2'].map(name => ({ name, type: 'EEG' }));
ok(
  IE.montage(few, 'avg', { nature: 'scalp' }).filter(d => d.scalp).length === 6 &&
    !IE.montage(few, 'mono').some(d => d.scalp),
  'scalp dit avec six électrodes : montages de scalp ; sans nature : comme avant'
);
const Dsc = IE.montage(
  s1020.map(name => ({ name, type: 'EEG' })),
  'banana'
);
ok(
  Dsc.filter(d => d.scalp).length >= 16,
  'scalp sans nature dite : double banane comme avant (' + Dsc.filter(d => d.scalp).length + ')'
);
console.log(bad ? `${bad} échec(s) sur ${n}` : `${n} vérifications — nature d’un tracé (SEEG / scalp)`);
process.exit(bad ? 1 : 0);
