// node tools/tests/test_seizure_sync.mjs — calage d'une crise (audit P42) : chrono clinique, vidéo et tracé ajoutés dans
// n'importe quel ordre ; « même instant » de deux repères ; début EEG déduit ; écart signalé. Données synthétiques.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;

const d = S.newDossier({ pseudo: 'CAL' }),
  ex = S.addExploration(d, { kind: 'seeg', start: '2026-04-06' }),
  sz = S.addSeizure(d, ex.id, { datetime: '2026-04-07T10:00' });
d.gallery = [{ id: 'G1', mime: 'video/mp4', duration: 600 }];
// rien de posé
let T = S.seizureTimes(d, sz);
assert.equal(T.t0Abs, null);
assert.equal(T.video, null);
assert.equal(S.syncSameInstant(d, sz, { clinic: true }), null, 'un seul repère : rien');

// ordre 1 : vidéo d'abord (t = 0 à 12 s de la vidéo), puis même instant vidéo ↔ tracé
assert.equal(S.syncSameInstant(d, sz, { galleryId: 'G1', tv: 12.04, clinic: true }), 'video-clinic');
assert.deepEqual(sz.video, { galleryId: 'G1', t0: 12 });
T = S.seizureTimes(d, sz);
assert.equal(T.t0Abs, null, 'vidéo non calée sur l’heure : t = 0 inconnu');
assert.equal(T.video.synced, false);
assert.equal(
  S.syncSameInstant(d, sz, { galleryId: 'G1', tv: 30, abs: '2026-04-07T10:05:30.000', recordingId: 'R1' }),
  'video-trace'
);
T = S.seizureTimes(d, sz);
assert.equal(T.t0From, 'video');
assert.equal(T.t0Abs, '2026-04-07T10:05:12.000', 't = 0 déduit de la vidéo calée');
// début EEG marqué sur le tracé : latence déduite
sz.onsetAbs = '2026-04-07T10:05:04.500';
T = S.seizureTimes(d, sz);
assert.equal(T.eegFromTimes, -7.5, 'EEG 7,5 s avant le premier signe');
// second point éloigné : dérive corrigée
S.syncSameInstant(d, sz, { galleryId: 'G1', tv: 330, abs: '2026-04-07T10:10:30.300' });
const L = S.syncOf(d, 'G1');
assert.equal(L.points.length, 2);
assert.ok(L.drift > 0, 'dérive avec deux points');
assert.equal(L.recordingId, 'R1', 'tracé gardé');

// ordre 2 : tracé d'abord (premier signe posé au curseur), la vidéo vient ensuite
const z2 = S.addSeizure(d, ex.id, { datetime: '2026-04-07T14:00' });
assert.equal(S.syncSameInstant(d, z2, { abs: '2026-04-07T14:02:00.000', clinic: true }), 'trace-clinic');
T = S.seizureTimes(d, z2);
assert.equal(T.t0From, 'trace');
assert.equal(T.t0Abs, '2026-04-07T14:02:00.000');
// une vidéo dont le t = 0 tombe 3 s plus loin : écart signalé, le tracé reste la référence
d.gallery.push({ id: 'G2', mime: 'video/mp4', duration: 300 });
S.addSyncLink(d, { galleryId: 'G2', start: '2026-04-07T14:00:00.000' });
z2.video = { galleryId: 'G2', t0: 123 };
T = S.seizureTimes(d, z2);
assert.equal(T.t0Abs, '2026-04-07T14:02:00.000');
assert.equal(T.conflict, 3);
// regarder n'écrit rien
const before = JSON.stringify(d);
S.seizureTimes(d, z2);
assert.equal(JSON.stringify(d), before);
// normalize : valeur invalide retirée
const e = JSON.parse(JSON.stringify(d));
e.seizures[1].t0Abs = 12;
S.normalize(e);
assert.ok(!('t0Abs' in e.seizures[1]));
assert.equal(e.seizures[0].t0Abs, undefined);
console.log('OK calage d’une crise');
