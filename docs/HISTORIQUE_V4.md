# Ligne v4 — historique lot par lot

Journal de travail de la refonte (branche `v4`), tel qu'il a été tenu dans le CHANGELOG pendant le développement. Le CHANGELOG présente la 4.0.0 pour ses utilisateurs ; ce fichier garde le détail technique de chaque lot, avec ses fonctions et ses tests. Méthode et règles : `docs/V4.md`.

## Lots de la ligne v4

Refonte des données, des processus et de l'interface, menée sur la branche `v4` (méthode : `docs/V4.md`). La branche `main` reste la 3.6.0. Rien de cette section n'est publié.

### Intercritique en plusieurs lectures, crise de scalp sur le 10-20 (réponses de l'auteur du 5 décembre)

- **Périodes intercritiques** : une période est un objet de l'exploration — son jour, sa vigilance, l'état du traitement, sa lecture. Sur un tracé importé, c'est une plage de ce tracé ; un tracé long en porte plusieurs à côté de ses crises, chacune avec ses propres analyses (barre « intercritique » de la visionneuse, « ＋ plage »). Sa place par rapport aux crises se calcule des heures.
- **Synthèse de l'intercritique** (SEEG) : zone irritative et zone lésionnelle électrique retenues plot par plot, proposées d'après les lectures ; le staff et les rapports la citent dès qu'elle est remplie. Rythme lésionnel permanent ou intermittent.
- **Scalp** : début de chaque crise pointé sur le 10-20 (début, précoce, tardive) ; cartes de pointes et d'ondes lentes par période ; cartes de synthèse reprises à la demande.
- **Un calcul en service se met à la corbeille** : le calcul gardé le plus récent prend sa place.
- L'interface dit « intercritique », plus « hors crise ». Palier de prudence du train 50 Hz étendu aux deux lignes temporo-basales des protocoles de stimulation.
- Tests `test_periods.mjs`, `test_periods_ui.py`.

### Lot 1 — filet de sécurité

- **Sujet synthétique complet** (`tools/tests/synth_full.py`) : un dossier fabriqué par les fonctions de l'application, sans aucune donnée réelle, qui porte un objet de chaque sorte (deux explorations, deux temps d'imagerie, deux staffs, intervention, suivi, crise rapportée, corbeille) et un calcul rangé par méthode (EI, cEI, PEI, h², empreinte, EM, HFO, pointes, source d'une crise, sommeil). Son manifeste est contrôlé : un objet ou une méthode qui manque fait échouer la construction.
- **Test « regarder n'écrit rien »** (`tools/tests/test_readonly_ui.py`) : le sujet est rouvert, puis chaque vue de chaque étape, chaque crise et ses onglets, chaque tracé dans chaque onglet de méthode, chaque diapositive des staffs et les rapports sont ouverts sans rien saisir. Après chaque pas, le dossier en mémoire est comparé au pas précédent et les appels d'écriture sont relevés ; à la fin, le dossier rangé et ses fichiers sont comparés à leur état de départ. Trois dettes sont déclarées dans le test et listées à chaque lancement : état d'affichage rangé dans le dossier, champs vides créés à la première consultation, fichiers de cache écrits par une consultation.
- **Les panneaux de méthode n'écrivent plus à l'ouverture.** Le premier lancement du test a relevé 109 chemins du dossier modifiés et 19 enregistrements en ne faisant que regarder. Corrigé dans ce lot :
  - carte d'épileptogénicité (EM) et empreinte : la table re-dérivée à l'ouverture d'un tracé reste dans la visionneuse ; le résultat rangé n'est réécrit que par un calcul, un réglage ou un plot exclu ;
  - EI : relu depuis son rapport d'énergie sans réécrire le résultat ni sa date ;
  - cEI : la recombinaison avec l'EI n'est rangée que si l'utilisateur vient d'agir ;
  - PEI : le calcul lancé par la seule ouverture de l'onglet sert à l'affichage ; il est rangé quand l'utilisateur le relance ou enregistre le jeu ;
  - frise des signes : le couloir d'un évènement n'est plus écrit dans l'évènement (ouvrir une crise ne la marque plus « modifiée », ne réécrit plus « calculé avec… » et ne déclenche plus d'enregistrement) ;
  - fermeture d'un tracé : une ligne du journal seulement si son contenu a changé, pas pour des réglages d'affichage ;
  - empreinte du fichier d'un tracé (`sha256`) : prise à l'import, plus à la première ouverture.
- Version de construction `4.0.0-dev`.

### Lot 2a — l'état d'affichage sort du dossier, les champs sont créés par le modèle

- **L'état d'affichage n'est plus enregistré dans le dossier** (`store.js` : `recordOf`, `viewOf`, `applyView` ; `library.js`). Dernière vue ouverte, réglages des vues 3D et des coupes, réglages de la visionneuse d'un tracé et réglages d'une méthode en cours d'essai sont rangés à part, dans `<sujet>/.episcope/affichage.json`, sans révision ni historique. `dossier.json` n'est réécrit que si le dossier a changé : changer d'onglet, tourner une vue ou ouvrir un tracé ne crée plus de révision. Sur le sujet synthétique, le parcours « regarder n'écrit rien » passait par 7 réécritures du dossier ; il n'y en a plus aucune.
- **Les champs vides sont créés par le modèle**, plus par l'écran à sa première ouverture : types de crises, zones du compte rendu SEEG et projet d'implantation d'une exploration ; surcouche du diaporama et emplacements des captures d'un staff ; naissance, acquisitions, mesures et cas index de l'arbre généalogique ; début sur les plots d'une crise SEEG. Les participants habituels d'un staff sont inscrits à sa création. Un rangement vide ou des réglages par défaut posés par l'ouverture d'un onglet de méthode ne comptent plus comme une modification du tracé.
- Quatre champs de plus, trouvés par le parcours sur une bibliothèque d'essai et que le sujet synthétique ne déclenchait pas : liste des tracés et réglages du modèle d'une exploration sans tracé ni crise, infection materno-fœtale et complications obstétricales de la naissance. Le sujet synthétique gagne une exploration sans tracé (EEG ambulatoire).
- Test `test_view_state.mjs` ; dans `test_readonly_ui.py`, les listes `VIEW_STATE` et `LAZY` sont vides, la révision et l'historique doivent rester ceux du départ.
- Le flux GitHub « Interface (v4) » ne tourne plus qu'à la demande : le test est lancé hors de GitHub avant chaque fusion.

### Lot 2b — lecture en paires ou en plots ; essais dans la page

- **Début de crise SEEG noté sur des paires ou sur des plots** (`store.js` : `siteParse`, `onsetView`, `onsetByContact`, `onsetReading`, `onsetCycle`, `sitePosition` ; onglet de la crise, `seeg_flow.js`). En lecture bipolaire on marque des paires de plots voisins (« B’1-2 »), en lecture référentielle des plots (« B’1 »). Une marque posée dans une lecture est reportée dans l'autre, en pointillé : un plot marqué marque les paires qui le contiennent, une paire marquée marque ses deux plots ; le rôle le plus précoce l'emporte. Ce qui se place sur un plot (marqueurs 3D, coupes, régions de la zone de début, concordance du staff) lit le début par plot. Une valeur se place sur le plot qu'elle quantifie ou entre les deux plots de sa paire (`sitePosition`).
- **Tracé SEEG enregistré en bipolaire** (`ieeg.js` : `parsePair`, `recordedAs`, `montagesOf`) : ses voies sont lues comme des paires (« A1-A2 » était pris pour l'électrode « A1-A », plot 2) ; les montages Référence, Moyenne et Plot ne sont plus proposés, puisque rien ne permet de retrouver la référence commune.
- **Chaque méthode dit ce qu'elle exige du tracé** (`provenance.js` : `needs`, `readingCheck`). Les méthodes de sources (source SEEG, pointes → source, début de crise → source) demandent les plots en référence commune : sur un tracé enregistré en bipolaire elles sont refusées avec leur motif, jamais calculées « comme si ». Les autres se calculent sur les voies du montage affiché.
- Tests `test_reading.mjs`, `test_reading_ui.py`.
- **Essais dans la page** (`tools/tests/inpage/epitest.js`, `prepare.mjs`) : le sujet synthétique et le parcours « regarder n'écrit rien » sont un seul script exécuté dans la page, lancé par Playwright (`synth_full.py`, `test_readonly_ui.py`) ou dans le navigateur d'un poste (`EpiTest.run('essais/')`, sujet rangé dans le stockage du navigateur puis retiré).

### Lot 2c — identifiants et liens

- **Relevé et contrôle des liens du dossier** (`store.js` : `links`, `linkCheck`, `isUid`). Un lien est un identifiant : valeur d'un champ `…Id` / `…Ids`, `eid`, `supersedes`, clé d'un rangement par crise, morceau d'une cible « type:id:champ ». `linkCheck` liste ceux qui ne mènent à aucun objet, et à part ceux qui mènent à un objet de la corbeille. Le Journal affiche une carte « Liens du dossier » ; le sujet synthétique doit n'en avoir aucun de rompu.
- **Codes lisibles** (`ensureCodes`, `d.counters`) : chaque crise, stimulation et thermocoagulation reçoit un code stable, `sz-0003`, `stim-0042`, `tc-0007`, donné une fois dans l'ordre de création et jamais réutilisé. C'est lui qui paraîtra dans les tableaux et les noms de fichiers, pas l'identifiant interne.
- Essais dans la page : le parcours d'une bibliothèque réelle n'applique plus les deux contrôles propres au sujet synthétique, et rend le compte des liens.
- Test `test_links.mjs`.

### Lot 2c bis — un objet supprimé n'existe plus pour les autres

- **Électrode retirée** : ses stimulations, ses thermocoagulations et les marques posées sur ses plots (début et propagation des crises, zone lésionnelle et groupes de l'intercritique) partent avec elle dans une seule entrée de corbeille, et reviennent avec elle à la restauration (`electrodeDependents`, `electrodeMarks`, cascade `marks`).
- **Électrode renommée ou changée de côté** : ce qui a été noté sur elle la suit (`renameElectrode`, `renameElectrodes`), y compris à la validation d'une localisation ; une électrode refaite sous le même nom reprend les stimulations de son doublon.
- **Corbeille vidée** : les renvois vers ce qui vient d'être supprimé pour de bon sont retirés (`unlinkDangling`) — renvoi d'un tracé vers un jeu d'analyses, rangement d'une crise dans un tracé, contact réséqué. Tant que l'objet est à la corbeille, le renvoi dort et revit à la restauration.
- **Stimulation dont l'électrode a changé d'identifiant** : rattachée par son nom à la lecture du dossier (`relinkElectrodes`).
- **Journal, carte « Liens du dossier »** : compte aussi les stimulations, thermocoagulations et marques sans électrode ; bouton « Remettre en ordre… » (`settleLinks`) pour les dossiers abîmés par les versions d'avant — à la corbeille, restaurables.
- Corrigé : ouvrir un dossier déjà ouvert réécrivait l'ancien espace de travail sur le dossier relu.
- Tests `test_links.mjs` (complété), `test_delete_ui.py`.

### Lot 2d — dates connues ou estimées

- **Une seule forme de date** : valeur (année, mois, jour ou heure : la précision tapée est gardée), certitude (connue ou estimée), source (saisie, fichier, marqueur). Les champs d'avant gardent leur valeur à leur place ; la certitude se range à côté (`S.whenOf`, `S.setWhen`).
- **Champ de date unique** (`date_field.js`) : saisie au clavier `jj/mm/aaaa`, `jjmmaaaa`, `mm/aaaa`, `aaaa`, heure `hh:mm` ; « ~ » pour une date estimée ; calendrier ouvert sur une date voisine ; fin d'un séjour proposée d'après son début (même jour, + 2, + 5, + 7, + 14 j). Branché sur les explorations, interventions, suivis, crises, stimulations, thermocoagulations.
- **Dates estimées** : affichées avec « ~ », jamais d'alerte, comptées une fois dans la vue d'ensemble d'une exploration. **Alertes** : crises, stimulations et thermocoagulations datées hors du séjour (`S.dateChecks`).
- **Stimulations** : « réalisée le » (jour, heure si elle est sue) distinct de l'heure de saisie, qui est posée une fois et gardée. Les stimulations d'avant sont datées du jour de leur saisie, estimé, à confirmer. Fenêtre « Dates… » du journal : poser le jour, décaler, répartir entre deux heures. L'heure d'un marqueur de tracé l'emporte sur l'heure saisie (`S.gestureFromMarker`).
- Corrigé : une stimulation modifiée changeait de code ; une modification faite pendant un enregistrement pouvait ne pas être écrite, et un dossier rouvert dans la seconde était relu avant la fin de l'écriture (`flushSave` attend l'écriture en cours).
- Tests `test_when.mjs`, `test_when_ui.py`.

### Lot 2e — numérotation des plots à la correction d'une localisation

- **Plot ajouté ou retiré dans la Localisation** : ce qui vient du signal (valeurs des jeux d'analyses, début de crise, intercritique, stimulations, thermocoagulations) reste sur son étiquette et se place de lui-même sur les bons plots ; ce qui vient de l'image (contacts réséqués) suit le plot physique et change de numéro (`S.renumberContacts`). L'annulation remet les deux.
- **Notes d'une électrode** : elles suivent son renommage, partent à la corbeille et en reviennent avec elle.
- Tests `test_links.mjs`, `test_delete_ui.py` (complétés).

### Lot 2f — stimulations structurées

- **Post-décharge** : notée sur des paires, sur n'importe quelle électrode (la paire stimulée cochée d'office), avec son étendue et, en texte libre, son aspect.
- **Crise déclenchée** : sa forme (électro-clinique, électrique seule) et où elle commence, notée sur des paires comme le début d'une crise enregistrée (début, propagation précoce, tardive) et rangée sous la même forme.
- Le journal des stimulations et le texte copié disent ce qui a été noté (« PD sur B’5-6, A’2-3 · crise électro-clinique, début A’1-2 »).
- Les paires citées par une stimulation (CCEP, post-décharge, début de crise) suivent le renommage de leur électrode, partent à la corbeille et en reviennent avec elle.
- Modèle : `S.completeStim`, `S.stimView`, `S.stimToggleADPair`, `S.stimOnsetCycle`, `S.stimStructText`. Tests `test_stim_struct.mjs`, `test_when_ui.py` (complété).

### Lot 2g — marques de confiance, portées de modification

- **Marques de confiance** (`trust.js`) : état (validé, à vérifier, automatique, périmé), origine (mesuré, atlas), niveau de la méthode (vérifiée, réimplémentée, variante EpiScope), calculés d'après les données. Niveau de chaque méthode dans le registre, avec son motif ; aucune n'est dite « vérifiée » sans test de comparaison avec sa référence.
- Affichées sur les onglets de méthode de la visionneuse, la carte d'un jeu d'analyses et la vue d'ensemble d'une exploration (« 1 périmé · 4 à vérifier », le détail en infobulle).
- **Portées de modification** : `S.edit` / `this.edit` ; `touch()` devient une déclaration après coup ; garde de développement qui relève une écriture du dossier faite hors portée.
- Tests `test_edit_trust.mjs`.

### Lot 3a — lisibilité dans les deux thèmes

- **Thème clair** : le bouton ⚙ d'une vue 3D, le bouton ＋ et la bascule Patient | Gabarit des coupes IRM étaient écrits en sombre sur fond sombre (contraste 1,0 à 1,3) ; la légende « propagation précoce », « tardive » de l'onglet d'une crise était jaune ou orange sur fond blanc. Corrigés.
- **Deux thèmes** : pastille de côté G / D, textes les plus pâles (`--faint`), bascules de légende éteintes.
- Test `test_theme_ui.py` : 14 écrans × 2 thèmes, contraste d'au moins 3:1 pour tout bouton, lien, champ ou texte visible.

### Lot 3b — panneau des stimulations

- **Bandeau des électrodes** avec leur avancement (paires stimulées sur le total), « ‹ › » pour passer de l'une à l'autre.
- **Repère de la région** sous la paire : mode de départ, intensité, pas, durée, tâche, source ; « Appliquer le repère » ; une phrase quand les réglages sortent du repère, sans rien bloquer. Table du service semée d'après Isnard et al. 2018, Catenoix et al. 2026, Jonas et al. 2026, Chipaux et al. 2026, relisible par « Repères… ». Cortex moteur primaire : jusqu'à 3 mA, puis jusqu'à 4 mA avec prudence sans réponse motrice.
- **Repos entre deux stimulations** affiché (30 s sans réponse, 1 min après une réponse).
- **Réponses en pastilles** : fonctionnelle (nature, côté, segment), subjective (propositions, formulations du patient), post-décharge (durée, aspect).
- **Réglages en pastilles** (durée, largeur) et troisième façon d'enregistrer : « paire suivante ».
- Modèle : `S.STIM_GUIDES`, `stimGuideFor`, `stimGuideCheck`, `stimRest`, `stimPairState`, `STIM_FUNC`, `STIM_AD_DUR`, `STIM_AD_ASPECT`, `STIM_SUBJ`. Tests `test_stim_struct.mjs`, `test_when_ui.py` (complétés).

### Lot 3b bis — disposition du panneau des stimulations (retours de l'auteur)

- Choix de l'électrode : petits boutons sur deux lignes, sans ascenseur ni compte des paires stimulées.
- Retirés : la ligne « n plots · plot 1 = pointe », l'aide-mémoire « Début des crises enregistrées » (les points des paires suffisent).
- « Repère » devient « Protocole » partout dans le panneau ; la source est en italique, à la suite de la tâche.
- Un seul des deux plots dans une région particulière suffit pour que son protocole soit proposé ; nouvelle ligne « région insulo-operculaire antérieure » (F3 pars opercularis), avec le protocole du cortex moteur primaire.

### Lot 3b ter — fin du panneau des stimulations

- Vues 3D et coupes : pour la paire en cours, les autres paires où la post-décharge a été vue, le début et la propagation de la crise déclenchée.
- Flèches ← → dans le bandeau des électrodes ; même bandeau pour les thermocoagulations.
- « Protocoles… › Modifier la table… » : la table du service se modifie et se range dans les réglages de la bibliothèque (`settings.stimGuides`, `S.stimGuidesClean`) ; chaque ligne modifiée est datée ; retour à la table d'origine.
- Compte rendu SEEG : réponses structurées reprises ; export tabulaire et export de recherche : colonnes fermées `S.STIM_COLUMNS` (`S.stimColumns`), sans texte libre.
- Tests `test_stim_struct.mjs`, `test_research.mjs`, `test_when_ui.py` (34 contrôles).

### Lot 4a — calculs gardés, un seul en service

- Un nouveau calcul ne remplace plus rien : il entre en service si personne n'a encore choisi, il se range à côté si le calcul en service a été retenu par un clinicien. Chaque calcul garde ses valeurs, ses réglages et son numéro (`S.computations`, `S.keepComputation`).
- « Choisir » un calcul gardé : le jeu reprend ses valeurs, le choix est noté (auteur, date) et journalisé ; marque « validé » (`S.chooseComputation`). Un calcul qui n'est pas en service peut partir à la corbeille du dossier.
- Tableau des résultats d'une exploration, en tête de « Tracés et résultats » : méthodes en lignes, crises et tracés en colonnes, une pastille par calcul ; détail, comparaison de deux calculs, CSV (`src/results_board.js`).
- Ligne de source d'un résultat (méthode · crise ou tracé · calcul et date · auteur) sous les vues, sur la ligne du jeu, dans le staff et les rapports.
- Tests `test_computations.mjs`, `test_provenance_ui.py`.

### Retours de l'auteur du 4 décembre — de la place gagnée, moins de répétitions

- **Panneau d'une méthode** : une seule ligne d'en-tête — titre, référence « ⓘ », niveau de confiance ; la description de la méthode, sa référence et la raison du niveau sont dans l'infobulle
- **Onglet « Rapport » retiré** (SEEG et phase 1) : ses informations générales (dates du monitoring, objet de la demande, traitement à l'admission, conditions) sont une carte de la Vue d'ensemble ; l'introduction est dans la Synthèse ; « Générer le rapport… » et « Imprimer le schéma 2D » sont dans l'en-tête de la Vue d'ensemble et de la Synthèse
- **Crise, mode Chrono** : le chrono suit le curseur de la frise quand on le déplace ; un signe ajouté ensuite se cale sur le curseur
- **Crise, onglet Électrique** : la phrase d'explication et les trois badges « début / précoce / tardive » laissent la place à une légende de trois pastilles avec leurs comptes, l'explication en infobulle
- **Thermocoagulations** : cibles groupées par électrode — le nom de l'électrode, la date, la validation et « non stimulées » ne sont écrits qu'une fois quand ils sont communs ; chaque ligne ne porte que sa paire (« 1-2 ») et ce qui lui est propre
- **Journal des stimulations** : groupé par électrode de la même façon
- **Boutons des électrodes** (stimulations, thermocoagulations) : une rangée de pastilles, une par sorte de réponse obtenue sur l'électrode (crise, post-décharge ou réponse subjective, réponse fonctionnelle)
- **Espace (lot 5e) — changer d'image de référence ne périme plus rien quand un recalage rigide relie les deux images** : les plots reconstruits, la trajectoire chirurgicale, la détection du scanner, les versions de la localisation et les ROI sont ré-exprimés dans le repère de la nouvelle référence (les mêmes points du cerveau) ; l'anatomie du patient (surfaces, régions, passage en MNI) et les images dérivées (volumes, cavités, versions précises) la suivent sans être recalculées ni réécrites. Chaque coordonnée porte son repère ; revenir à l'ancienne référence défait tout. La fenêtre de confirmation dit ce qui suivra ; si le recalage n'est pas validé, ce qui est porté est « à vérifier ». Sans recalage entre les deux images, comme avant : rien n'est déplacé, à refaire (`S.reexpress`, `S.stampFrames`, `S.volumeFrame`, `S.anatVolFrame`, `S.anatUnframe`) — tests `test_space.mjs`, `test_v36_ui.py`
- **Corrigé après l'essai sur le poste de l'auteur** : enregistrer un jeu de sources laissait à la garde des portées quatre écritures non déclarées (l'état de travail du panneau des sources) ; l'essai dans la page compte désormais toute écriture non déclarée pendant la construction du sujet synthétique comme un manque ; `.bidsignore` d'une bibliothèque créée avant reçoit aussi `*/.episcope/`
- **Stockage (lot 6i) — la bibliothèque devient un jeu BIDS, arbre à la racine** : les fichiers du dossier d'un sujet (fiche, bilans, explorations, crises, calculs, staffs, journal) vont dans `derivatives/episcope-…/sub-…/` à la racine de la bibliothèque, son identité dans `sourcedata/sub-…/` — on peut copier un dossier de dérivés seul, ou toute la bibliothèque sans `sourcedata/`. « Passer toute la bibliothèque à l'arbre à la racine… » (Journal › rangement) fait le passage sujet par sujet, original gardé et relecture comparée ; les sujets créés ensuite y naissent. Deux sujets du même code : le second est refusé. Les tracés, images et captures restent dans le répertoire du sujet (`Library.treeOf`, `ensureDataset`) — test `test_provenance_ui.py`
- **Espace — décision** : une seule référence d'imagerie par dossier (les ancres par temps restent une indication à l'écran)
- **Corrigé — paires de plots au-delà de 9-10** : une paire dont le second plot a deux chiffres (« A’9-10 », « A’12-13 »…) n'était pas reconnue comme une paire. En lecture bipolaire, un clic sur ces paires ne marquait donc rien (début de crise, pointage intercritique, post-décharge d'une stimulation), et un tracé enregistré en bipolaire n'y reconnaissait pas ses voies profondes. Deux expressions régulières en cause (`S.siteParse`, `IE.parsePair`) — test `test_reading.mjs`
- **Résultats (lot 4i) — un jeu de sources survit à son tracé** : un dipôle et sa carte gardent le nom du tracé et du jeu de pointes dont ils viennent ; si le tracé est supprimé, ou si les pointes sont redétectées ou retirées, le jeu reste consultable et le dit (« tracé parent supprimé », « jeu de pointes supprimé », « pointes redétectées depuis ») ; ces jeux sont rangés à part dans les cartes des tracés (`S.stampSource`, `S.sourceParent`, `S.sourceSets`) — tests `test_sources.mjs`, `test_tabs_ui.py`
- **Stockage (lot 6h) — des tables lisibles sans EpiScope** : dans un sujet rangé en fichiers, chaque calcul est une table `_quant.tsv` (une ligne par voie) et sa fiche `_quant.json` (méthode, version, réglages, entrées) ; la fenêtre du rangement (Journal) écrit à la demande, à côté de chaque tracé rangé sous un nom BIDS, sa table des voies `_channels.tsv` et celle de ses évènements `_events.tsv` (crises marquées, annotations), et dit quand elles sont à refaire — un enregistrement ordinaire ne les écrit pas (`SV.Layout.parse`, `SV.Research.libraryTables`, `Library.writeTables`) — tests `test_layout.mjs`, `test_research.mjs`, `test_provenance_ui.py`
- **Stockage (lot 6f) — deux personnes sur le même sujet** : quand un autre poste a enregistré le sujet entre-temps, les deux séries de modifications sont réunies si elles ne touchent pas la même chose (fusion à trois, par fichier de la découpe, puis par objet, puis par champ — que le sujet soit enregistré en un fichier ou en plusieurs) ; le sujet est relu et un message dit ce qui vient d'ailleurs ; l'état d'ailleurs est gardé dans l'historique. Si la même chose a été modifiée des deux côtés, le conflit est signalé comme avant, rien n'est écrasé, et le message nomme ce qui est en cause (« stimulations (ses-seeg1) », « crise sz-0003 »). « Écraser avec ma version » d'un sujet rangé en fichiers rend exactement notre dossier (`SV.Layout.merge`, `Library.mergeSave`) — tests `test_layout.mjs`, `test_provenance_ui.py`
- **Stockage (lot 6g) — toute la bibliothèque d'un coup** : la fenêtre du rangement en fichiers (Journal) dit combien de sujets sont rangés en fichiers et propose de les ranger tous, ou de revenir partout à un seul fichier, avec l'avancement sujet par sujet ; un sujet ouvert ailleurs est laissé tel quel (`Library.convertAll`) — test `test_provenance_ui.py`
- **Méthodes — ligne de source et en-tête de CSV tirés du registre** : la source d'un jeu d'EI (« EI (Bartolomei, Chauvel, Wendling, Brain 2008) · bipolaire · biais ν 0,5 · seuil λ 8 ») et les deux premières lignes de son CSV viennent de la fiche de la méthode (`Prov.sourceText`, `Prov.csvHead`, `Prov.methodTitle`), comme pour une méthode du panneau commun ; les valeurs ne changent pas — test `test_method_spec.mjs`
- **Espace (lot 5f) — pré / post-opératoire aux plots** : la carte de la résection dit combien de plots sont dans la cavité selon que l'IRM post-opératoire est recalée rigidement ou précisément (déformable), et nomme ceux qui diffèrent ; « Porter les plots sur l'IRM post-opératoire » applique à chaque plot la transformation déformable du recalage précis et donne le déplacement du tissu par plot (médiane, 90 %, maximum, maximum par électrode) ; les coupes de la carte montrent au choix les plots mesurés ou les plots portés (roses, en pointillés). La position mesurée d'un plot n'est jamais remplacée. L'export de recherche gagne trois colonnes par plot : `in_cavity_rigid`, `in_cavity_deformable`, `brain_shift_mm` (`S.resectionColumns`, `S.addDerivedSet`, `S.contactShifts`, `ex.derivedSets`, `p.resection.inside`) — tests `test_space.mjs`, `test_research.mjs`, `test_research_fields_ui.py`
- **Écran Imagerie — une seule carte « Images »** (retour de l'auteur) : les deux cartes empilées (« Images par temps », puis « Images par catégorie ») n'en font plus qu'une. Les images y sont rangées par temps d'imagerie, **le plus récent en haut**, ou par type (bascule « par temps | par type ») ; chaque image porte une seule pastille — l'état de son lien vers la référence (référence, recalée · validée, recalée · à vérifier, autre référence, à recaler), la version en service en infobulle — et se déplie comme avant ; libellés courts (« recalée ✓ », « à vérifier ») pour que le moment de l'image (pré-opératoire, post-implantation…) reste lisible dans la colonne. L'avertissement « cerveau en croissance » d'un temps éloigné de la référence devient une pastille « ⚠ croissance » avec son texte en infobulle, au lieu d'un paragraphe répété ; la ligne de rappel de la référence et du MNI, déjà dite en tête d'écran et dans la carte du MNI, est retirée
- **Retours de l'auteur (4 décembre, suite)** : les onglets d'une exploration ou d'un staff restent sur leur propre ligne sous le parcours, à toute largeur, comme ceux du Dossier (l'essai « sur la ligne du parcours » des grands écrans est retiré) ; carte « Images par temps » de l'écran Imagerie : son titre ne s'écrit plus une lettre par ligne dans la colonne étroite, et le nom de chaque image s'affiche en entier (date, état du lien et version dessous)
- **Imagerie — nom libre d'une image** : à côté du type (T1, FLAIR, TEP, scanner, autre…), un nom s'écrit librement — « ASL », « TEP-DOPA », « DTI faisceau pyramidal » — et s'affiche partout à la place du type (liste des images, coupes, calques, staff, rapports). Le type continue de décider des outils : une TEP-DOPA rangée en TEP garde le recalage, la correction et l'asymétrie d'une TEP. Les images « autres » nommées ont leur catégorie ; les noms déjà donnés dans le dossier puis des noms usuels sont proposés à la saisie ; à l'import, ASL, DTI, SWI, T2*, DIR, IRMf, angio-IRM, TEP-DOPA / FET / MET sont reconnus au nom du fichier (`im.modalityName`, `S.modalityText`, `S.setImagingField`, `S.modalityNames`, `S.modalityGuess`) — tests `test_modality_name.mjs`, `test_v36_ui.py`
- **Corrigé — SEEG lue comme un EEG de scalp** : une SEEG dont les électrodes s'appellent T, F, P, O, C… a des plots « T3 », « F7 », « O1 » qui sont aussi des électrodes du 10-20 ; elle était rangée en scalp à l'import (régions « temporal », « frontal », double banane). La reconnaissance regarde maintenant les plots numérotés (une électrode à 4 plots ou plus dont un que le 10-10 n'a pas, un nom à prime, une suite 1 à 5 sans médiane ; des paires de plots voisins pour un enregistrement bipolaire) et l'exploration où le tracé est importé (`SV.ESI.natureOf`). Et surtout **la nature se dit à la main** : bouton « SEEG ▾ » / « Scalp ▾ » en haut du tracé, ou « Informations du tracé » › Signal — SEEG, EEG de scalp, ou automatique. Ce choix l'emporte et n'est plus relu (`rec.modalityBy = 'user'`, `S.setRecNature`) ; les montages le suivent (`IE.montage(…, { nature })`). Un tracé déjà importé et mal rangé est corrigé à sa prochaine ouverture (ligne au journal) ; à l'import, un tracé lu autrement que son exploration ne le laisse attendre est signalé — tests `test_rec_nature.mjs`, `test_reading_ui.py`
- **Corrigé — table des protocoles de stimulation** : enregistrer la table après avoir modifié une ligne effaçait le niveau « avec prudence » des lignes dont ce niveau porte sur l'autre mode que le mode de départ (cortex visuel : départ en chocs, prudence sur le train), et les marquait « modifiées par l'équipe ». Trouvé par `test_when_ui.py`, qui n'avait pas été relancé depuis
- **Intercritique** : plusieurs rythmes lésionnels (« + rythme lésionnel » : lent permanent sur des plots, lent intermittent sur d'autres…), chacun avec son nom, ses plots et son aspect ; ils comptent comme lésionnels dans les vues, le rapport et la concordance (`type: 'rhythm'` d'un groupe, `S.interRhythms`) ; pointage en **bipolaire** (paires de plots voisins) ou en **référentiel** (plots), comme dans l'onglet Crises : une marque posée dans une lecture se voit dans l'autre, en clair ; une paire marque ses deux plots dans la vue 3D, le rapport et la concordance (`S.interView`, `S.sitesToContacts`)

### Lot 4h — cEI, PEI, h², Pointes · HFO, empreinte, EM : réglages tirés de leur fiche

- Les six panneaux prennent leurs réglages dans leur fiche du registre, comme l'EI : libellés, unités, bornes, aide et « défaut » viennent d'un seul endroit. Les calculs et leurs valeurs ne changent pas (`test_methods_golden.mjs` inchangé)
- Ce qui change à l'écran : un bouton « défaut » par groupe de réglages là où il n'y en avait pas (h² du cEI, entropie du PEI, forme des évènements de Delphos, h², empreinte, EM) ; un réglage hors de ses bornes y est ramené ; la bande et ses deux bornes sont deux champs « de … à … »
- Le formulaire commun sait : champ conditionnel, champ désactivé avec son motif, option au libellé calculé, nombre saisi dans une autre unité que celle où il est rangé, variante de défauts (h² intercritique)
- Restent écrits à la main : les fenêtres d'analyse de chaque panneau, le panneau des sources, le sommeil (pas de réglage fixe)
- Tests : `test_method_spec.mjs` (défauts de chaque fiche = défauts du calcul), `test_method_panel_ui.py` (les sept panneaux)

### Lot 4g — réglages d'une méthode tirés du registre, panneau commun

- **Une fiche par méthode** (`provenance.js`) : en plus du nom, de la référence, de la version et du niveau, les réglages — libellé, unité, valeur par défaut, bornes, pas, groupe, aide. Le formulaire, les bornes, le bouton « défaut » et le texte des calculs gardés lisent cette fiche (`SV.MethodForm`, `Prov.spec` / `defaults` / `clean` / `paramText`)
- **EI** : ν, λ, τ, H, D et secteur sont dessinés d'après sa fiche. Le calcul et ses valeurs ne changent pas ; le réglage en direct de ν et λ est gardé. « défaut » du rapport d'énergie remet aussi le secteur du tracé
- **Panneau commun** : une méthode inscrite par `SV.Prov.register` avec sa fonction de calcul reçoit son onglet, ses entrées (montage, voies, fenêtre), son formulaire, « Calculer », le tableau par voie, le CSV et l'enregistrement comme calcul gardé — sans panneau à écrire ni champ à ajouter au dossier. Recette dans `docs/V4.md`, « Ajouter une méthode »
- **Durée d'un calcul** écrite dans le résultat (`r.ms`) pour les méthodes du panneau commun ; leur fenêtre et leurs réglages sont portés par le calcul, pas par le tracé
- Tests : `test_method_spec.mjs`, `test_method_panel_ui.py`

### Lot 6e — essai du rangement en fichiers sur un vrai disque

- **Essai sur le poste de l'auteur** (copie de bibliothèque, répertoire réel) : conversion, relecture, une modification, retour à un seul fichier — le dossier relu est identique à chaque étape. Mesure : par le navigateur, **écrire un fichier coûte de l'ordre d'une seconde quelle que soit sa taille**, et les écritures lancées ensemble ne vont pas plus vite. Un enregistrement ordinaire d'un sujet rangé en fichiers (fichiers changés, fiche d'index) prend donc le même temps qu'un enregistrement en un seul fichier ; la conversion, elle, dure une à deux secondes par fichier, une fois
- **Avancement de la conversion** : « Fichier 12 sur 27… » pendant « Ranger ce sujet en fichiers… » et pendant le retour à un seul fichier (`Library.onLayoutStep`) ; la durée est annoncée avant de commencer
- **Corrigé — état d'affichage d'un dossier d'avant** : un dossier qui portait encore son état d'affichage dans `dossier.json`, sans fichier `affichage.json`, le perdait sur le disque au premier enregistrement (ôté du dossier, jamais écrit ailleurs tant qu'aucun réglage d'affichage ne changeait). Le premier enregistrement l'écrit maintenant à sa place

### Lot 3 (fin) — pages absentes d'un staff, période reprise par un tracé

- **Pages attendues absentes** (écran « Diapositives ») : sous la liste, les pages que ce type de staff attend — d'après le modèle du service, à défaut une liste d'usage — et qui n'existent pas faute de données, chacune avec ce qu'il manque pour qu'elle existe (`S.deckMissing`, `S.DECK_PAGES`, `S.DECK_USUAL`). Rien n'est rangé : une page apparaît d'elle-même quand la donnée est saisie
- **Période sans tracé reprise par un tracé** (onglet Intercritique) : « Rattacher à un tracé… » sur une période lue hors d'EpiScope ; ses groupes de plots pointés suivent le tracé importé après coup, le jour et la vigilance saisis sont gardés (`S.interPeriodCandidates`, `S.interPeriodAttach`)

### Lot 3 (reste) — déplacer un bloc d'une diapositive

- Écran « Diapositives » : les flèches ↑ ↓ changent le rang d'un bloc parmi ses voisins du même cadre (`m.deck.items[page].blockOrder`) ; l'ordre est repris à la projection. Test : `test_deck_bench_ui.py`.

### Lot 6d — état d'affichage par utilisateur

- L'état d'affichage d'un sujet (vues, calques, montages) est rangé par utilisateur de la bibliothèque : `.episcope/users/<utilisateur>/affichage.json`. Sans utilisateur déclaré, le fichier commun d'avant ; il sert de point de départ à qui n'a pas encore le sien.

### Lot 5d — changer d'image de référence

- Avant de changer, la fenêtre dit ce qui dépend de la référence actuelle (électrodes reconstruites, anatomie, volumes, recalages précis) : ces éléments ne sont pas déplacés, ils sont marqués « périmé » jusqu'à être refaits.
- Les autres images restent recalées : leur recalage rapide est composé avec le passage de l'ancienne référence à la nouvelle (`S.referenceMap`), l'ancienne référence elle-même reçoit ce passage. Versions « composées », à vérifier.
- Un recalage d'avant, sans référence notée, est rattaché à la référence d'alors au moment du changement (il passait pour valable sur la nouvelle).
- Test : `test_space.mjs`.

### Lot 4f — modèle de tête dans les calculs gardés

- Journal › « Calculs gardés et réutilisés » : les modèles de tête de l'imagerie de source gardés dans le répertoire du sujet (`derivatives/esi/lead_*.bin`) y sont listés, avec leur taille.

### Lot 6c — un sujet enregistré en fichiers (au choix, sujet par sujet)

- Bibliothèque dans un répertoire : « Ranger ce sujet en fichiers… » (Journal › Rangement en fichiers › Voir les fichiers). Le dossier est alors découpé par `layout.js` dans le répertoire du sujet ; `dossier.json` devient une fiche d'index (révision, résumé, manifeste des fichiers et de leurs empreintes). Chaque enregistrement ne réécrit que les fichiers dont le contenu a changé, puis la fiche.
- Garde-fous : le dossier d'origine est copié dans `.episcope/legacy/` ; le découpage est relu avant d'écrire, puis relu du disque à la conversion — s'il diffère, le sujet reste (ou revient) en un seul fichier ; l'historique garde toujours un dossier entier ; « Revenir à un seul fichier… » range les fichiers du découpage dans `trash/` ; une version d'avant la 4.0 ouvre un tel sujet en lecture seule (`minReader`).
- Par défaut rien ne change : un sujet reste en un seul `dossier.json` tant qu'on ne le demande pas. Conflits : comme avant, par sujet (révision de la fiche).
- Tests : `test_provenance_ui.py` (répertoire en mémoire à la forme de File System Access).

### Lot 5c — liens d'espace, transformation en service, images par temps

- `S.spaceLink(d, image)` : ce qui relie une image à la référence du dossier, et son état (référence, recalée et validée, à vérifier, recalée sur une autre référence, jamais recalée). `S.transformInService(d, image)` : la transformation en service, sans repli silencieux — une erreur dit ce qui manque.
- `S.imagesBoard(d)` et carte « Images par temps » de l'écran Imagerie : chaque image dans son temps d'imagerie, l'ancre du temps, son lien vers la référence, le passage T1 → MNI. Un temps éloigné de la référence chez un enfant est signalé (recalage rigide sur un cerveau qui a changé).
- Tests : `test_space.mjs`, `test_v36_ui.py`.

### Retours de l'auteur du 1er décembre

- **Staff** : sur les pages SEEG (implantation prévue et réalisée, intercritique, analyses, stimulations, thermocoagulations, schéma proposé d'une décision), une seule vue 3D que l'on tourne, ouverte sur l'orientation qui montre le mieux ce dont parle la page (`SV.bestView`), à la place de la planche de cinq ou six images ; les planches restent celles du rapport imprimé. Les pages n'attendent plus le calcul de ces images. Le projet d'implantation n'est plus montré par-dessus l'implantation réelle. Table des analyses resserrée (18 lignes, structure sur une ligne).
- **Staff** : plus de recalcul du modèle de tête pendant le diaporama (il partait à chaque changement d'anatomie dès qu'une source avait été montrée).
- **Staff** : « Latéralité et dominance » en fiches sobres, de la même facture que les antécédents ; le dessin du patient est retiré.
- **Côté d'une électrode** : une électrode dont la pointe franchit la ligne médiane pouvait redevenir « droite » — l'espace de travail gardait l'ancien côté et le réécrivait. Le côté relu sur la géométrie est maintenant appliqué aussi à l'espace de travail (`S.fixSides`).
- **Schémas d'implantation** : une seule carte (`implant_schemes.js`) à la place du bouton « Projet ▾ », du bloc replié « Implantation · calques » et de leurs deux menus — une ligne par schéma (implantation réelle, chaque projet), « en service », « Calque », « ⋯ » (renommer, dupliquer, supprimer). Un projet supprimé va à la corbeille du dossier.
- **Écran Implantation** : le schéma bascule entre 3D et 2D.
- **Jeu d'analyses** : les valeurs d'une électrode retirée sont masquées dans la carte du jeu (`S.quantLive`) ; elles restent dans le jeu et reviennent avec l'électrode.
- **Rangement en fichiers** : pas de fichier pour une partie vide — plus d'implantation, de stimulations ni de thermocoagulations pour un EEG de scalp.
- Tests : `test_space.mjs`, `test_layout.mjs`, `test_computations.mjs`, `test_v34_ui.py`, `test_tabs_ui.py`.
- Corrigé ensuite : la vue 3D était trop haute pour la page des stimulations (pastilles + onglets), que le diaporama coupait en deux pages ; hauteur réduite.

### Correction — thermocoagulations retirées en bloc

- « Retirer toutes les thermocoagulations » (et « toutes les cibles ») passe par la corbeille du dossier, comme le retrait d'une seule. Test : `test_delete_ui.py`.

### Lot 6b — mesure du rangement sur un répertoire

- Fenêtre « Rangement en fichiers » : « Mesurer sur un répertoire… » écrit une copie du sujet rangée en fichiers dans un sous-répertoire neuf du répertoire choisi, la relit (à la suite, en parallèle), la compare, réécrit un fichier seul, donne les temps, puis retire la copie. Sert à l'essai sur le partage du service. Une bibliothèque EpiScope est refusée comme cible.
- Réglages d'un calcul montrés en clair pour cEI, PEI et EM (`Prov.PARAMS`).
- Test : `test_provenance_ui.py`.

### Lot 6a — rangement en fichiers : découpe et essai à blanc

- `layout.js` (sans DOM) : le dossier d'un sujet découpé en fichiers par entité dans l'arbre du plan (identité dans `sourcedata`, une crise par fichier, une exploration en fiche / implantation / stimulations / thermocoagulations / intercritique / tracés, un fichier par calcul `…_desc-ei01_quant.json`, staffs, imagerie, corbeille), et reconstitué à l'identique.
- Journal : carte « Rangement en fichiers » — essai à blanc qui n'écrit rien : nombre de fichiers, relecture identique, chemin le plus long, liste des fichiers.
- L'enregistrement n'est pas changé : il reste celui de `library.js` (un `dossier.json` par sujet).
- Test : `test_layout.mjs`, `test_provenance_ui.py`.

### Lot 5b — écart prévu / réalisé, versions de la localisation

- Écran Implantation : écart à la pointe entre trajectoire chirurgicale prévue et électrode reconstruite (latéral, le long de l'axe, angle), médiane et maximum de l'exploration.
- Chaque validation de la localisation est gardée comme une version ; une version se remet en service.
- La garde des modifications non déclarées n'est plus trompée par l'enregistrement qui suit une modification déclarée.

### Lot 5a — espace : temps d'imagerie et ancre d'une exploration

- Temps d'imagerie calculés des dates (même séjour, ou moins de 6 mois ; 3 mois avant 3 ans).
- Image d'ancrage d'une exploration : proposée (T1 la plus proche avant l'exploration) ou choisie ; montrée dans l'écran Implantation. Le calcul des positions ne change pas encore.

### Lot 4d — panneau de méthode : calculs gardés du tracé

- Sous chaque panneau de méthode de la visionneuse : la méthode, son niveau, sa référence, et les calculs gardés de ce tracé (celui en service, son état, accès aux autres).
- Réglages d'un calcul montrés en clair, avec leur unité ; liste des voies du calcul écrite dans le résultat.
- Journal › « Calculs gardés et réutilisés » : aussi les fichiers de calcul du signal rangés à côté d'un tracé.

### Lots 3h à 3k — détails du lot Affichage

- Protocoles de stimulation, choix de l'équipe : opercule central rattaché au cortex moteur primaire ; cortex sensitif primaire, chocs jusqu'à 3 mA puis prudence jusqu'à 4 mA ; cortex visuel, train 50 Hz jusqu'à 3 mA puis prudence jusqu'à 4 mA.
- Tiroir « Affichage » : « Enregistrer ma variante » / « Ma variante » ; « Calques ▾ » et « Multimodalité ▾ » du volet des coupes passent par le tiroir.
- Ligne d'état : région sous le curseur avec son origine ; tracé de la crise ouverte.
- Écran large : onglets de l'étape sur la ligne du parcours.
- Captures retenues pour la synthèse (« ★ ») ; onglet Rapport d'une phase 1.
- Le tracé dans la crise : rattaché, importé après coup (« Tracé à rattacher », début posé à l'heure saisie), ou lu hors d'EpiScope.
- Périodes intercritiques (un jour et une vigilance, avec ou sans tracé) en tête de l'onglet Intercritique.
- Écran des diapositives : blocs d'une page masquables, vignettes des captures.
- Corrigé : « Comparer avec… » d'un calcul quand le jeu en garde plus de deux.

### Lots 4b et 4c — les calculs suivent leur jeu ; calculs gardés et réutilisés

- Un jeu d'Analyses mis à la corbeille emporte ses calculs et les retrouve à la restauration.
- Calculs restés sans jeu (dossiers d'avant) : comptés dans « Liens du dossier » du Journal, signalés sous le tableau des résultats, rangés à la corbeille par « Remettre en ordre… » (`S.orphanResults`, `S.settleResults`).
- Tableau des crises : la pastille « analyses » compte les jeux de la crise, plus les calculs sans jeu.
- Journal : carte « Calculs gardés et réutilisés » — recalages (version en service), passage au MNI, anatomie, volumes, avec ce qui les réutilise (`S.keptProducts`).

### Lot 3g — préparer le staff : les diapositives

- Second onglet d'un staff, « Diapositives » : la liste des pages dans l'ordre de la projection (numéros, chapitres, état « prête » / « à rédiger » / « masquée », flèches ou glisser-déposer), la page choisie telle qu'elle sera projetée (le diaporama lui-même, réduit), et à droite son titre, les commentaires de staff, « À vérifier avant le staff » et les captures à placer.
- Squelette par type de staff dans les réglages de la bibliothèque : « Enregistrer comme modèle… », « Revenir au squelette » (`S.deckSkeleton`, `S.deckApplySkeleton`, par famille de pages).
- « ▶ Présenter » part de la page choisie ; Échap y revient.
- Tests `test_deck_skeleton.mjs`, `test_deck_bench_ui.py`.

### Lot 3f — onglets d'une exploration

- SEEG : Vue d'ensemble · Implantation · Intercritique · Crises · Stimulations · Thermocoagulations · Synthèse · Rapport ; phase 1 : Vue d'ensemble · Intercritique · Crises · Synthèse.
- Nouvel écran « Implantation » : schéma prévu, électrodes reconstruites, régions des plots, schéma 2D ; planifier, importer, localiser par leurs boutons.
- « Tracés et résultats » (l'ancien onglet Analyses) et « Captures » (l'ancienne Galerie) s'ouvrent depuis Crises, Intercritique, Synthèse et Vue d'ensemble.
- « Synthèse » d'une SEEG : données recueillies et rubriques, sorties de la page du rapport.
- Corrigé : la Synthèse d'une phase 1 écrivait au dossier en s'affichant (`S.completeEeg`).
- Test `test_tabs_ui.py`.

### Lot 3e — tiroir « Affichage »

- Un seul bouton « Affichage » dans tous les postes : tiroir par-dessus les vues, une ligne par chose affichée avec ses interrupteurs « 3D » et « Coupes » et son opacité (`src/display_drawer.js`, `SV.Display`).
- « Revenir au préréglage », « Épingler » ; réglages rares dans les fenêtres détaillées, ouvertes depuis le pied du tiroir. « SEEG ▾ » quitte la barre.
- Ligne d'état : jeu d'analyses affiché, avec sa marque.
- Corrigé : bouton « ⤢ » actif illisible en thème sombre ; le contrôle des thèmes n'ouvrait pas le poste des stimulations.
- Test `test_drawer_ui.py`.

### Lot 3d — barre de vue unique, ligne d'état

- Même ordre dans tous les postes de travail : panneaux « 3D + coupes | 3D | Coupes » à gauche ; à droite espace « Patient | MNI », Affichage, Capture, agrandir.
- Un seul commutateur d'espace pour la 3D et les coupes ; l'anatomie affichée devient un état d'affichage.
- Ligne d'état sous les vues : espace, curseur des coupes dans les deux espaces, convention des coupes, transformation vers le MNI et sa marque.
- Orientation repliée en un bouton quand la barre est étroite.
- Test `test_viewbar_ui.py`.

### Protocoles de stimulation relus contre les textes

- Table relue ligne à ligne (Isnard et al. 2018 ; Catenoix, Jonas, Chipaux et al. 2026) : neuf lignes. La pars opercularis de F3 suit le cortex moteur primaire (la ligne « insulo-operculaire antérieure » disparaît) ; plafond de 3 mA pour les chocs du cortex sensitif primaire et pour le train insulo-operculaire postérieur ; cortex cingulaire moyen dans la région prémotrice ; cortex visuel primaire à part (chocs 1 Hz d'abord) ; nouvelle ligne « temporo-basal droit · reconnaissance des visages » ; précisions pour l'enfant.
- La fenêtre « Protocoles… » montre les régions de l'atlas de chaque ligne ; les écarts internes aux articles sont nommés dans la source.

### Lot 3c — cadre des vues

- Disposition des panneaux (saisie, panneaux, frise) gardée par poste de travail et par utilisateur (`SV.Shell`, `src/shell.js`) ; « Disposition d'origine » dans le menu « ⋯ ».
- Petit écran : le poste d'une crise s'ouvre avec ses panneaux d'analyse repliés.
- « ⤢ » : les vues prennent toute la zone de travail (3D + coupes, 3D ou coupes), Échap pour revenir.
- Pages du dossier et des explorations sans largeur maximale ; onglets d'une exploration sans numéro.
- Tests `test_shell.mjs`, `test_shell_ui.py`.

