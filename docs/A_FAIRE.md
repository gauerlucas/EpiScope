# EpiScope — reste à faire et dette du code (état au 17 décembre 2026)

Tenu à jour à chaque lot. Le détail de chaque lot est dans `docs/V4.md`, la carte du code dans `CLAUDE.md`. Aucune donnée de patient ici : des comptes et des constats sur le code.

## 1. État

- **4.0.0 publiée le 17 décembre 2026** (demande de l'auteur) : `v4` fusionnée dans `main`, étiquette `v4.0.0`, vitrine mise à jour. La ligne `v4` reste la branche de travail des 4.x.
- Essais avant la publication : tests Node (75), tests d'interface de la liste de `CLAUDE.md` (`run_ui.py`), dans le nuage sur des sujets synthétiques.
- Essayé par l'auteur sur sa copie de bibliothèque jusqu'au lot du 16 décembre. Pas encore essayé sur la copie : « Rangement BIDS » (17 décembre), sur un sujet puis sur toute la bibliothèque.

## 2. Reste à faire (fonctionnel)

### En pause, décidé par l'auteur
- Import des régions VEP depuis FreeSurfer (table des couleurs à fournir).
- Sources `.m` de l'EI / cEI (et Delphos) pour une comparaison ligne à ligne (ferait passer ces méthodes à « vérifiée »).
- Les quatre temps de « Mesurer sur un répertoire… » sur le partage du service.

### Suites possibles notées en route
- Retours du 16 décembre : régions associées aux trois signes de négligence notées « expert (à valider) » ; seuils de l’évolution du développement toujours à valider (les étapes y entrent désormais) ; t = 0 d’une crise recalé seulement aux gestes sur le début EEG, pas pendant le glisser d’un signe.
- Lectures (15 décembre au soir) : seuils du calcul de l'évolution du développement (QD) à valider par l'auteur ; en SEEG, l'intercritique reste pointé sur les plots (pas de foyer 10-20) ; types de crises et foyers d'une exploration seulement (pas encore partagés entre explorations du dossier) ; une crise lue ne porte pas encore ses propres plots SEEG de corps de crise ; le tableau des résultats n'est montré que dans « Tracés et résultats » (poste interne). Pièces jointes : `examAttach` et `planDocAttach` passent toutes deux par `SV.BIDS.docFile` (17 décembre). Les GIfTI ne sont écrits que pour les anatomies calculées après ce lot.
- SIAM importé (15 décembre) : jamais essayé sur une vraie sortie de `siam-pred` ; table gyrus → Desikan (`CAND` de `src/imaging/siam.js`) à relire par l'auteur ; l'anomalie de SIAM pourrait devenir une région exclue ou un volume « lésion » proposé.
- Contrôle de qualité de la segmentation avec une très grande région exclue : étiquettes remises le temps du contrôle → plus sévère pour les méthodes réseau (rms au-dessus du seuil sur un sujet d'essai) ; juger hors de la région exclue et de son miroir.
- « Faire un retour » : capture par getDisplayMedia (le navigateur demande à chaque fois l'onglet) ; une capture d'un vrai dossier montre ses données cliniques (à regarder avant d'envoyer un lot).
- Aimant du pinceau : ne lit que le T1 (ou le T1 choisi) ; un FLAIR pour la gliose demanderait un choix d'image du signal.
- Correction de la segmentation : sur la grille des étiquettes (1 mm conformé), pas sur celle de l'image source.
- Bibliothèque d'anatomies : affichage des gardées en 3D seulement (pas de contours dans les coupes) ; une anatomie d'un T1 sans passage rigide vers la référence ne peut être ni affichée ni mise en service.
- Marques de confiance : présentes dans la diapositive d'implantation, le rapport SEEG et l'export ; pas encore sur les listes d'images et de recalages.
- Tables BIDS (« Écrire les tables ») jamais lancées sur la copie ; « Rangement BIDS » (17 décembre) jamais lancé sur la copie : à essayer sur un sujet, puis sur toute la bibliothèque.
- Modèle de tête gardé par une diapositive (`…_leadfield.bin`) : un cache que la consultation écrit (toléré par le parcours « regarder n'écrit rien »).
- Retours du 15 décembre au soir : reprendre un recalage de la même séance suppose que le sujet n'a pas bougé entre les séquences (rigide seulement) ; la cavité dessinée dans l'écran de l'intervention n'est pas encore proposée d'office comme masque d'exclusion du recalage post-opératoire (à cocher dans Volumes) ; le menu « Recaler ▾ » ne reprend pas un recalage fin (elastix) de la même séance.
- Fusion à l'enregistrement : l'état d'affichage n'est pas écrit par l'enregistrement qui fusionne ; `toFiles` lancé juste après l'enregistrement d'un autre poste répond « non fait ».

## 3. Ce qui est « sale » dans le code (mesuré le 12 décembre)

| Constat | Mesure | Piste |
|---|---|---|
| **Greffes de méthodes** : un module remplace une méthode de `SV.app` en gardant l'ancienne | 12 décembre : 114 méthodes greffées, 182 greffes (`SV.Hooks.report()`) ; jusqu'à 7 couches (`refreshMarkers`, `renderQuant`, `ieegOpen`), 6 pour `sliceMarkers`. Étape 2 en cours : plafond dans `tools/tests/hooks_budget.json` (vérifié par `tools/test_app.py`, il ne fait que baisser) ; points d'extension faits : `refreshMarkers`, `renderQuant`, `ieegOpen`, `sliceMarkers`, `renderStims`, `renderElectrodes`, `rebuildElectrodes`, `ieegMethRender`, `ieegClose`, `ieegKey`, `ieegMethList`, `implantSliceMarkers`, `updateQuantLegend`, `electrodeCheckMarkers`, `onSlicePick`, `openDossier`, `ieegImport` — les 17 méthodes les plus greffées (96 méthodes, 112 greffes) | Les 15 méthodes les plus greffées deviennent des points `SV.Ext` (base + couches `after` / `guard`), une ou deux par lot ; le plafond baisse à chaque lot |
| **Objet `SV.app` géant** | 1 538 méthodes posées par environ 150 modules (`Object.assign`) ; collisions de noms possibles | Espaces par domaine (`SV.app.imaging.*`…) à terme ; d'abord un test qui refuse un nom déjà pris hors greffe déclarée |
| **`store.js` monolithique** | Fait (étape 4, 13 décembre) : 80 ko de noyau + 16 parties `src/store/*.js`, même API `SV.Store` | Plafonds tenus par `test_store_parts.mjs` (noyau 2 400 lignes, partie 1 000, une fois mis en forme) ; le noyau garde encore les requêtes et la normalisation, à séparer si elles grossissent |
| **Lignes très longues** | Fait (étape 7, 13 décembre) : code mis en forme par Prettier (`.prettierrc.json`, contrôle en CI, commit listé dans `.git-blame-ignore-revs`) ; restent des modules de 2 400 à 4 400 lignes (`viewer3d`, `esi_ui`, `ieeg_ui`, `app`, `seeg_ui`, `patient_ui`, `staff_present`) | Découpe des plus gros fichiers quand leurs écrans bougent |
| **`touch()` restants** (écriture non déclarée) | 13 décembre, étape 3 : 311 → 5 (import des tracés, fermeture de la visionneuse, `pedMutate`, `dragSave`, `slvSwitch` ; plafond `touch` de `hooks_budget.json`, vérifié par `test_lint.mjs`) | Les 5 derniers quand leurs écrans bougent (import des tracés : une portée par fichier) |
| **Styles en couches par version** | Fait (étape 5, 14 décembre) : 14 feuilles par version → 11 par domaine (`cadre`, `dossier`, `crises`, `traces`, `imagerie`, `seeg`, `staff`, `chirurgie`, `rapports`, plus `base` et `brand`) ; `!important` 43 → 8, commentés et plafonnés (`test_lint.mjs`) ; filet `css_snapshot.py` | `cadre.css` (4 600 lignes) se découpera si un composant commun grossit ; garder le relevé avant / après pour tout rangement |
| **Boîtes natives** `confirm` / `alert` / `prompt` | Fait (étape 6, 14 décembre) : 125 → 0, fenêtres de l'app `SV.Dialog` (`core.js`), refusées par `test_lint.mjs` ; sous automate elles passent encore par `confirm` / `prompt` du navigateur | Faire répondre les tests Playwright aux fenêtres de l'app (`SV.Dialog.native = false`), test par test |
| **`catch` silencieux** | Fait (étape 6, 13 décembre) : 100 `catch` vides et 28 promesses muettes ; 69 justifiés par un commentaire, les autres tracés par `SV.U.warn` (message quand l'utilisateur attend un résultat : export de cohorte, rapport de recherche, table d'identité) ; refusé par `test_lint.mjs` | — |
| **HTML par gabarits** | 268 `innerHTML =` de gabarits | Acceptable (échappement par `esc`) ; vérifier l'échappement des textes saisis lors des découpes |
| **Minuteries** | 153 `setTimeout` (attentes de rendu) | Source de tests instables ; remplacer par des événements de fin de rendu là où un test attend |
| **Anciens formats lus** | `migrate3`, `migrateTemplate`, `migrateClin`, `migrateCase`, 17 mentions « d'avant » dans `store.js` ; `im.coreg` à côté de `im.regs`, cartes 10-20 `spikes` / `slow` d'avant 2.0 | Garder tant que des bibliothèques 3.6 existent ; après la bascule du service, une 4.x qui convertit une fois et retire ces chemins |
| **Poste interne « analyses »** (ancienne page « Tracés et résultats ») | plus aucun bouton n'y mène ; utilisé par la revue du staff et des tests | Le retirer quand plus rien n'en dépend |

## 4. Tests

- Intégration continue : `check_no_data.py` et les tests Node à chaque poussée ; **sélection courte des tests d'interface** (`tools/tests/run_ui.py`, workflow `interface_courte.yml` : `test_app.py`, dossier, sécurité, suppression, onglets, provenance, imagerie, scanner, chirurgie) à chaque demande de fusion et à chaque envoi sur `v4` / `main` ; `interface.yml` (parcours « regarder n'écrit rien », ~30 min) à la main. `run_ui.py --all` enchaîne toute la liste de `CLAUDE.md` (~1 h 30), une ligne par test. Depuis le 13 décembre, la CI d'interface ne lance plus que les tests des domaines touchés (`run_ui.py --changed`, carte `tools/tests/test_map.py`) et le parcours sur leurs zones ; reste à remplacer les pauses fixes des tests Playwright (~720 `wait_for_timeout`, ~14 min au total) par des attentes d'un état précis, test par test, et à trier les tests rangés par version (`test_v32_ui`, `test_v34_ui`, `test_v36_ui`) par domaine.
- Les 7 anciens tests en échec (12 décembre) : 6 réparés sur des images synthétiques (`test_surgery_ui.py`, `test_ez_maps.py`, `test_dossier_ui.py`, `test_imaging_ui.py`, `test_ct_ui.py`, `test_anat_ui.py`), `test_flow_v3.py` retiré. Plus couvert depuis son retrait : planification des trajectoires (faisabilité en rouge, modèle d'après le trajet, « Cibler » au clic, projets), conversion d'un dossier DICOM par l'interface (la lecture reste testée par `test_dicom.mjs`), recalage par repères et poignées, capture collée et annotée — à reprendre dans des tests v4 courts si ces écrans bougent.
- Autres tests hors de la liste, jamais relancés (images d'exemple externes, champ `#fileNifti` sans gestionnaire depuis le menu « Importer des images ») : `test_imaging_panel.py`, `test_imaging_pipeline.py`, `test_loc_import.py`, `test_elec_check_real.py`, `test_video_conv.py`. À passer sur `ui_common.import_images` et `phantom.py`, ou à retirer.
- Instables sous charge (plusieurs navigateurs à la fois) : `test_app.py`, `test_spikenet2_ui.py`, `test_identity_ui.py` ; verts seuls — `run_ui.py` ne lance qu'un navigateur à la fois.
- Parcours « regarder n'écrit rien » : ouvre maintenant le tracé posé à côté des vues, la carte des anatomies et la correction de la segmentation (le sujet synthétique porte deux anatomies). N'ouvre pas encore : les menus d'affichage, les panneaux du pipeline d'imagerie, la vidéo. Écrit toujours le cache `derivatives/esi/lead_<empreinte>.bin` (toléré, lot Résultats).
- La chaîne réelle de l'anatomie tourne dans `test_anat_ui.py` sur un T1 fantôme (~7 min, hors sélection courte) : elle vérifie que tout va au bout, pas la qualité anatomique (données réelles absentes du dépôt).

## 5. Divers

- Traductions anglaises : environ 1 150 chaînes d'avant la v4 non traduites (aucune de la ligne v4).
- Manuels PDF : construits par `release.yml` seulement.
- Branches distantes restées après des fusions faites par d'autres demandes : `docs/v4-methode`, `feat/v4-enregistrement-fichiers`, `feat/v4-lot3-details`, `feat/v4-modele-tete-garde`, `feat/v4-reference-composee` (à supprimer par l'auteur).
