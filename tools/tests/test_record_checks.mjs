// EpiScope — test_record_checks.mjs : discordances possibles du dossier (audit P17), S.recordChecks, sans rien écrire.
import { STORE } from './store_files.mjs';
import fs from 'fs';
import vm from 'vm';
for (const f of STORE) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const S = globalThis.SV.Store;
let fail = 0;
const ok = (c, m) => {
  if (!c) {
    fail++;
    console.error('ÉCHEC', m);
  }
};
const d = S.newDossier({ pseudo: 'T' });
ok(S.recordChecks(d).length === 0, 'dossier neuf : rien');
d.patient.mri = 'lesional';
ok(
  S.recordChecks(d)
    .map(x => x.k)
    .join() === 'mri-nolesion',
  'IRM lésionnelle sans lésion'
);
const before = JSON.stringify(d);
S.recordChecks(d);
ok(JSON.stringify(d) === before, 'rien écrit');
S.addLesion(d, { label: 'L', type: 'FCD' });
ok(S.recordChecks(d).length === 0, 'lésion décrite : plus rien');
d.patient.mri = 'negative';
d.lesions[0].source = 'MAP';
ok(S.recordChecks(d).length === 0, 'IRM négative + lésion MAP : cohérent');
d.lesions[0].source = 'radiology';
ok(
  S.recordChecks(d)
    .map(x => x.k)
    .join() === 'mri-neg-lesion',
  'IRM négative + compte rendu radiologique'
);
const e = S.newDossier({ pseudo: 'T' });
e.patient.etiologies = [{ k: 'structural', status: 'confirmed' }];
ok(
  S.recordChecks(e)
    .map(x => x.k)
    .join() === 'struct-nolesion',
  'étiologie structurelle sans lésion'
);
// audit P63 : SEEG proposées pour une intervention = antérieures ; postérieures seulement sur demande
const f = S.newDossier({ pseudo: 'T' });
const mk = (label, start) => {
  const x = S.addExploration(f, { kind: 'seeg', label });
  x.start = start;
  x.electrodes = [{ id: 'e' + label, name: 'A', real: { contacts: [[0, 0, 0]] } }];
  return x;
};
const old = mk('S1', '2018-05-02'),
  late = mk('S2', '2026-12-01');
const pr = S.addProcedure(f, { type: 'resection' });
pr.date = '2019-03-10';
ok(
  S.resectionCandidates(f, pr)
    .map(x => x.label)
    .join() === 'S1',
  'antérieure seule proposée'
);
ok(S.resectionCandidates(f, pr, { later: true }).length === 2, 'postérieure sur demande');
ok(S.resectionExploration(f, pr) === old, 'référence par défaut : la dernière antérieure');
ok(S.explorationAfter(late, pr) && !S.explorationAfter(old, pr), 'postérieure reconnue');
console.log(fail ? `${fail} échec(s)` : 'OK recordChecks');
process.exit(fail ? 1 : 0);
