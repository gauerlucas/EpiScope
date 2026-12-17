// node tools/tests/test_seizure_zero.mjs — retours du 16 décembre : t = 0 d'une crise = premier évènement (premier signe
// clinique ou début EEG) ; début EEG posé sur le tracé ou saisi au chrono ; délais relatifs recalculés, heures réelles
// gardées (exactes d'après le tracé, approximatives d'après la date-heure de la crise). Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

const d = S.newDossier({ pseudo: 'ZERO' }),
  ex = S.addExploration(d, { kind: 'eeg', start: '2026-04-06' }),
  sz = S.addSeizure(d, ex.id, { datetime: '2026-04-07T10:00' });
d.gallery = [{ id: 'G1', mime: 'video/mp4', duration: 600 }];

// rien de posé
assert.equal(S.seizureZeroGap(sz), 0);
assert.equal(S.seizureFirst(sz), null);
assert.deepEqual(S.seizureAbsAt(d, sz, 5), { abs: '2026-04-07T10:00:05.000', exact: false }, 'heure approximative');

// deux signes, pas de début EEG : premier signe déjà à 0
sz.events = [
  { id: 1, sign_id: 'loss_of_awareness', t: 0, dur: 10 },
  { id: 2, sign_id: 'eye_version', t: 4, dur: 3 },
];
sz.seizure_end = 30;
assert.equal(S.rezeroSeizure(sz), 0);
assert.equal(S.seizureFirst(sz), 'clinic');

// début EEG posé sur le tracé sans t = 0 calé : le tracé devient l'horloge (début EEG à sa place, 0 par défaut)
let r = S.setEegOnsetAbs(d, sz, '2026-04-07T10:05:30.000');
assert.equal(r.anchored, true);
assert.equal(sz.eeg_onset, 0);
assert.equal(sz.t0Abs, '2026-04-07T10:05:30.000');
assert.equal(sz.onsetAbs, '2026-04-07T10:05:30.000');

// le début EEG est déplacé 6 s plus tôt sur le tracé : il devient le premier évènement, le t = 0 le suit
r = S.setEegOnsetAbs(d, sz, '2026-04-07T10:05:24.000');
assert.equal(r.anchored, false);
assert.equal(r.shift, -6);
assert.equal(sz.eeg_onset, 0, 't = 0 = début EEG');
assert.deepEqual(
  sz.events.map(e => e.t),
  [6, 10],
  'signes décalés, délais relatifs gardés'
);
assert.equal(sz.seizure_end, 36);
assert.equal(sz.t0Abs, '2026-04-07T10:05:24.000', 'heure réelle du nouveau t = 0');
assert.equal(S.seizureFirst(sz), 'eeg');
assert.deepEqual(
  S.seizureAbsAt(d, sz, 6),
  { abs: '2026-04-07T10:05:30.000', exact: true },
  'premier signe à son heure'
);

// début EEG saisi au chrono, après le premier signe : t = 0 revient au premier signe, heure réelle déduite
r = S.setEegOnsetT(d, sz, 8);
assert.equal(r.shift, 6);
assert.equal(sz.eeg_onset, 2);
assert.deepEqual(
  sz.events.map(e => e.t),
  [0, 4]
);
assert.equal(sz.t0Abs, '2026-04-07T10:05:30.000');
assert.equal(sz.onsetAbs, '2026-04-07T10:05:32.000', 'heure réelle du début EEG gardée');
assert.equal(S.seizureTimes(d, sz).eegFromTimes, 2);

// effacer le début EEG : rien ne bouge
r = S.setEegOnsetT(d, sz, null);
assert.equal(r.shift, 0);
assert.equal(sz.eeg_onset, null);

// vidéo liée : son instant au t = 0 suit le décalage
sz.video = { galleryId: 'G1', t0: 12 };
S.shiftSeizureZero(sz, -3);
assert.equal(sz.video.t0, 9);
assert.equal(sz.t0Abs, '2026-04-07T10:05:27.000');
S.shiftSeizureZero(sz, 3);

// « même instant » tracé + clinique avec l'instant du chrono : premier signe à 4 s du t = 0
const sz2 = S.addSeizure(d, ex.id, { datetime: '2026-04-07T11:00' });
assert.equal(S.syncSameInstant(d, sz2, { abs: '2026-04-07T11:02:10.000', clinic: true, t: 4 }), 'trace-clinic');
assert.equal(sz2.t0Abs, '2026-04-07T11:02:06.000');
assert.equal(S.syncSameInstant(d, sz2, { galleryId: 'G1', tv: 50, clinic: true, t: 4 }), 'video-clinic');
assert.equal(sz2.video.t0, 46);

console.log('test_seizure_zero : ok');
