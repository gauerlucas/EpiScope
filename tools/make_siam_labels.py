#!/usr/bin/env python3
"""EpiScope — tables d'étiquettes de SIAM (Valabregue et al. 2026, github.com/romainVala/SIAM, licence Apache-2.0)
recopiées dans src/imaging/siam.js, entre les marqueurs « <siam-labels> » et « </siam-labels> ».

Usage : python3 tools/make_siam_labels.py <clone de SIAM>
Lit SIAMpred/labels/All_lab_AssN_remaps.csv et All_lab_Allen_remaps.csv (cartes regroupées All_lab_* du modèle 4,
option --regroup_regions) ; n'écrit que le numéro, le nom et le groupe (tissueRegion) des étiquettes (aucune donnée d'image)."""
import csv, os, re, sys

if len(sys.argv) != 2:
    sys.exit(__doc__)
root = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'imaging', 'siam.js')
lines = []
for key, fn in (('assn', 'All_lab_AssN_remaps.csv'), ('allen', 'All_lab_Allen_remaps.csv')):
    with open(os.path.join(root, 'SIAMpred', 'labels', fn), newline='') as f:
        rows = [r for r in csv.DictReader(f) if int(r['label']) > 0]
    body = ','.join(f"{int(r['label'])}:{r['Name']}:{r['tissueRegion_Name']}" for r in rows)
    assert "'" not in body.replace("Heschl's", '') and '\\' not in body
    lines.append(f"  const {key.upper()} = '{body.replace(chr(39), chr(92) + chr(39))}';")
src = open(out, encoding='utf-8').read()
new, n = re.subn(r'(// <siam-labels>\n).*?( *// </siam-labels>)', lambda m: m.group(1) + '\n'.join(lines) + '\n' + m.group(2), src, flags=re.S)
if not n:
    sys.exit('marqueurs <siam-labels> absents de src/imaging/siam.js')
open(out, 'w', encoding='utf-8').write(new)
print('tables SIAM écrites dans', os.path.relpath(out))
