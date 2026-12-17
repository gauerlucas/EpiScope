---
id: imagerie
title: Imagerie du patient
short: Imagerie
group: path
order: 30
ctx: dossier/imagerie>importer-des-images
lead: IRM, TEP, TEMP et scanner du patient, recalés entre eux, et son cerveau en 3D avec la parcellation VEP. Sans logiciel externe : tout se calcule dans le navigateur.
---

# Imagerie du patient

!!! bref
    - **Où ?** Dossier › [[Imagerie]] (<kbd>F7</kbd>).
    - **Minimum** : un T1 3D. Il sert de référence à toutes les autres images et à l'anatomie du patient.
    - **Temps** : une minute pour importer et recaler, une à deux minutes pour l'anatomie du patient.

## Importer des images

Glissez sur l'écran des fichiers **NIfTI** exportés du PACS, ou directement un **dossier DICOM** (sous-dossiers compris) : les séries sont triées, la modalité, le moment (pré-opératoire, post-implantation, post-opératoire…) et la date sont devinés, modifiables, et les séries 3D cochées d'office. [[+ Images ▾]] fait la même chose par un sélecteur de fichiers.

Le premier T1 pré-opératoire devient l'**image de référence** (pastille *référence*). Les autres images y sont **recalées** : [[Recaler tout + anatomie]] lance d'un coup le recalage de chaque image et le calcul de l'anatomie du patient.

![L'écran Imagerie : images par catégorie à gauche, coupes au centre, anatomie du patient et post-traitement à droite.](shot:imagerie)

!!! attention
    Les DICOM compressés (JPEG, JPEG 2000) ne sont pas lus : exportez-les non compressés depuis le PACS, ou convertissez-les en NIfTI.

### Si le recalage échoue

Chaque recalage se contrôle dans les coupes, image superposée au T1. S'il est faux, le menu [[Recaler ▾]] de l'image propose les autres méthodes (chacune ajoute une version, les précédentes restent) :

- [[Par repères…]] : pointez le centre du cerveau (et, si besoin, CA, CP, un point de la ligne médiane) sur la référence puis sur l'image ; EpiScope repart de cette position ;
- [[Ajuster à la main…]] : un cadre autour de la tête pour corriger à la main la position et l'échelle (utile chez l'enfant entre deux examens éloignés).

### Recalage fin, en second temps

Les recalages rapides suffisent pour l'affichage et l'orientation clinique. Quand deux IRM sont séparées de plusieurs années (croissance), ou pour obtenir des **coordonnées MNI « research-grade »** destinées à une étude de cohorte, EpiScope propose un recalage fin (elastix, intégré, sans logiciel externe) :

- [[Recaler ▾]] › [[Précis : elastix (affine puis B-spline)]] sur une image déjà recalée : une nouvelle image, recalée finement sur la référence, est ajoutée au dossier (l'image d'origine reste) ;
- [[Recalage fin vers MNI (elastix)…]] dans la carte **Anatomie du patient** : 5 à 15 minutes selon l'ordinateur, l'application reste utilisable ; la carte indique ensuite « MNI fin (research-grade) » et la part du cerveau où la déformation se replie (à vérifier si elle dépasse 1 %). [[revenir au rapide]] rétablit la transformation précédente.

### Versions de recalage : calculées une fois, gardées

Chaque recalage d'une image est gardé : la version **rapide** (rigide), celle **par repères**, la version **précise** (elastix). Dans les étapes de l'image, elles sont groupées sous « 2 · recalée » ; la version en service (●) est celle qu'utilisent les coupes, la cavité et les post-traitements. Un clic sur une autre version la met en service sans rien recalculer ; [[valider]] la marque comme contrôlée ; [[✕ retirer cette version]] l'envoie à la corbeille sans toucher aux autres. Changer d'image de référence ne perd aucun recalage : ceux faits sur l'ancienne référence reviennent si on la reprend.

### Masques d'exclusion : lésions étendues, cavités

Une grosse lésion (AVC néonatal, polymicrogyrie étendue, hétérotopies) ou une cavité fausse un recalage fondé sur l'intensité. Peignez-la grossièrement au **pinceau 3D** (carte **Volumes**, type « masque d'exclusion ») : elle est retirée du calcul de similarité du recalage rigide, du recalage précis et du recalage fin vers MNI, et la déformation y suit le tissu voisin (masquage de la fonction de coût).

## L'anatomie du patient

À partir du T1, EpiScope calcule :

- la **segmentation** du cerveau (substance grise, blanche, structures profondes) par un réseau de neurones ;
- la **parcellation VEP** du patient (162 régions corticales, 18 structures profondes) ;
- les **surfaces** du cortex, piale et gonflée, pour la vue 3D (les poches de fond de sillon sont refermées avant le gonflement, la surface gonflée reste lisse), et celles des structures profondes et du cervelet, lissées.

La carte **Anatomie du patient** résume le résultat et son contrôle de qualité. [[Voir en 3D]] ouvre la vue 3D de l'anatomie à côté des coupes (le bouton [[3D]] de la barre des coupes l'ouvre ou la ferme ; un clic sur une région y place les coupes) ; la parcellation VEP ou aparc+aseg dans les coupes se choisit dans [[Multimodalité ▾]]. Les surfaces piales en GIfTI et leurs étiquettes VEP sont rangées dans `derivatives/anat/` avec chaque nouvelle anatomie, pour Brainstorm, 3D Slicer ou FreeSurfer. [[Autre méthode…]] propose d'autres segmentations, ou de les comparer côte à côte et de choisir à la main ; une segmentation faite ailleurs (FreeSurfer, FastSurfer, CAT12, SIAM) peut aussi être importée.

!!! astuce
    Une fois l'anatomie calculée, tout ce qui est en 3D (crises, électrodes, stimulations, analyses) peut s'afficher sur le cerveau du patient plutôt que sur le cerveau moyen.

!!! attention
    La segmentation est automatique : vérifiez-la dans les coupes, surtout en cas de lésion étendue, de cavité opératoire ou de malformation.

### Lésion, cavité ou malformation : régions exclues de la segmentation

Quand le T1 de référence est post-opératoire ou porte une grosse malformation, dessinez la région en cause avant de calculer l'anatomie : dans la carte **Anatomie du patient**, [[✎ dessiner une région à exclure…]] ouvre le pinceau 3D sur l'aimant (pas besoin de segmentation). La région est remplie par le signal symétrique de l'autre hémisphère avant la segmentation, puis retirée des étiquettes : le recalage sur le gabarit et les tissus ne sont plus faussés. La ligne **Régions exclues de la segmentation** dit ce qui a servi au dernier calcul et prévient quand un masque a changé depuis (recalculez). Les mêmes masques servent au recalage.

### Plusieurs anatomies : une par T1 et par époque

Un patient opéré enfant, exploré en SEEG aujourd'hui et peut-être réopéré demain a plusieurs anatomies : avant la première chirurgie, au moment de la SEEG, après un complément de résection. Le bloc **Anatomies du dossier** de la carte les liste, la plus récente époque d'abord. Une seule est **en service** : c'est elle que lisent les coupes, les régions des plots, le passage vers MNI et la planification. Les autres sont gardées :

- **○ 3D / ◉ 3D** affiche ses surfaces piales dans la vue 3D, dans sa couleur, à côté de celle en service ;
- **⋯ › Mettre en service** la fait passer en service (les régions des plots non figées sont relues sur elle ; celle qui l'était est gardée) ;
- **⋯ › Corriger la segmentation…** ouvre ses étiquettes sur son propre T1 ; le recalcul donne une anatomie de plus, à la même époque ;
- **⋯ › Époque et date…** : un libellé (« avant lobectomie frontale (enfance) ») et une date, à défaut celle du T1 ;
- **⋯ › Retirer** l'envoie à la corbeille du dossier (restaurable).

Recalculer l'anatomie ne remplace plus rien : la nouvelle passe en service, l'ancienne est gardée. Pour un T1 d'une autre époque (recalé sur la référence), choisissez-le au pied du bloc : [[Calculer l'anatomie de ce T1]] la calcule et la garde à côté ; [[✎ région à exclure sur ce T1…]] dessine sa cavité sur lui (fond des coupes et aimant sur ce T1) — elle n'est exclue que de sa segmentation, pas de celle des autres époques.

### Corriger une segmentation qui se trompe

[[✎ corriger la segmentation…]] ouvre trois coupes (axiale, coronale, sagittale) sur le T1. Choisissez la couche : **aparc+aseg** (les 104 classes du réseau : tout est refait à partir d'elles, parcellation VEP comprise) ou **VEP** (162 régions : seules les surfaces et les structures sont refaites sur vos régions). Outils : **pipette** (la région sous le clic devient la région choisie ; on peut aussi la taper), **pinceau** (disque de la région choisie, rayon de 0 à 12 mm ; option : ne repeindre que des voxels déjà étiquetés), **remplir** (la région cliquée, d'un seul tenant, prend la région choisie : renommer ; dans la coupe seulement ou en 3D), **gomme**, **retirer les îlots** de la région choisie (morceaux détachés de moins de N voxels, rendus à la région voisine la plus fréquente). Molette : coupe suivante ; Maj + clic : déplacer le curseur ; [ et ] : rayon ; Ctrl+Z : annuler. Un morceau de surface en trop se retire en retirant ses étiquettes (gomme, îlots). Pour une région mal placée sur tout un volume, peignez la bonne région sur quelques coupes espacées (si possible dans deux orientations), puis [[↯ étendre les traits en volume]] : la correction gagne les coupes d'entre elles et le cortex voisin qui portait l'étiquette remplacée, du même côté, dans la portée choisie ; vérifiez dans les coupes, [[↶ annuler]] défait l'extension d'un coup. [[Recalculer l'anatomie]] refait l'anatomie (quelques minutes ; il propose d'étendre les traits oubliés) ; rien n'est écrit avant, et l'anatomie précédente reste en place jusqu'à la fin.

## Lire les coupes

Les coupes se lisent comme dans MRIcroGL :

| Geste | Effet |
|---|---|
| Clic, glisser | Déplacer le réticule (les trois coupes suivent). |
| Molette | Coupe suivante. |
| <kbd>Ctrl</kbd>+molette | Zoom autour du réticule. |
| <kbd>Maj</kbd>+glisser, ou outil ◐ | Contraste (↔) et luminosité (↕). |
| Clic droit glissé, ou outil ✋ | Déplacer l'image. |
| Double-clic | Recadrer. ⤢ : une coupe en grand. |

La barre des coupes propose :

- [[Calques ▾]] : image de base, superpositions empilées (TEP, FLAIR, scanner) avec palette, opacité et fenêtre ; parcellation ; électrodes et ROI ;
- [[Multimodalité ▾]] : ce qui s'affiche par-dessus les images — parcellation et valeurs, contours, électrodes, ROI — et des **calques supplémentaires** cochables ensemble (régions cibles de l'intervention, volume de résection segmenté, régions des plots d'une crise, lésions) ;
- **Patient | Gabarit** : en *Gabarit*, les coupes passent dans l'espace MNI 2009b — T1 MNI (ou une image du patient) en base, les images recalées du patient (TEP, sources, post-traitements, IRM, scanner) en superposition par [[Calques ▾]], ramenées par l'affine patient → gabarit de l'anatomie calculée, comme la vue 3D sur gabarit (l'anatomie du patient doit être calculée) ;
- [[Électrode ▾]] : aligner les coupes sur une électrode (voir [Localiser les électrodes](@seeg#localiser-les-electrodes)) ;
- **ROI** : annoter une zone suspecte (sphère ou flèche) avec un nom et une couleur ; elle est reprise en 3D, au staff et dans les comptes rendus ;
- [[Capture ▾]] : ranger la vue dans la galerie, ou la copier pour un document.

Chaque écran (imagerie, crise, localisation, stimulations, staff) garde ses propres calques et réglages.

## Post-traitement

Dans la colonne de droite, **Post-traitement** :

- **Correction de l'effet de volume partiel** de la TEP ou de la TEMP (méthodes de PETPVC), sur la segmentation du patient ;
- **Carte d'asymétrie gauche / droite** de la TEP (ou de la TEMP), par région VEP et voxel par voxel, avec un seuil statistique ;
- les **cartes calculées** ailleurs dans EpiScope (cartes d'épileptogénicité de la SEEG, par exemple).

Les images dérivées sont rangées sous leur image source, dans l'espace du T1, et s'ajoutent aux calques des coupes.

Les post-traitements de la colonne de droite sont rangés en onglets : **Anatomie** (nouvelle segmentation en trois étapes : T1 à segmenter, régions lésionnelles à exclure, méthode ; chaque calcul est gardé dans la bibliothèque d'anatomies et se corrige à part), **MNI** (recalage dans le MNI et son contrôle), **Calculs** (volume partiel, asymétrie), **Volumes**, **Électrodes**.

## Volumes et pinceau 3D

La carte **Volumes** liste les cavités, régions d'intérêt, résections prévues et masques d'exclusion du dossier, calculés une fois et gardés. Ils sont rangés avec les ROI annotées (Multimodalité › **ROI et volumes**, et [[gérer…]]) : [[afficher]] les montre dans les coupes et dans la vue 3D, en surface translucide vue à travers le cortex ; [[valider]], [[⋯]] pour renommer, exporter en NIfTI ou en GIfTI (surface, pour Brainstorm, 3D Slicer…) ou créer une ROI de même volume, [[✕]] (corbeille).

Chaque volume a sa couleur et son opacité : cliquez sa pastille (palette des ROI, réglage d'opacité), pour les coupes comme pour la vue 3D.

[[✎ dessiner un volume…]] ouvre le pinceau 3D dans des coupes complètes, avec les réglages de la vue d'où vous venez : image de base (version de recalage en service comprise), superpositions, calques, électrodes, contraste et zoom, redressement sur AC-PC. Clic gauche : peindre ; molette : coupe suivante ; clic droit : déplacer la vue. Peignez grossièrement la région sur une coupe ; les coupes orthogonales passent alors par le centre du dessin, qui y apparaît en trait épais : peignez-y la même région. Le pinceau ne retient que la substance grise et blanche segmentées de l'hémisphère où passe la plus grande partie du trait (ni LCR, ni sillons) : on peut dessiner des deux côtés dans la même fenêtre. [[Calculer le volume]] construit le volume défini par les dessins, dans ce tissu, sans sauter un sillon vers le lobe voisin. Ensuite le pinceau et la gomme retouchent le volume lui-même (« le pinceau modifie : le volume »), sans tout recalculer ; [[↶ annuler]] (ou Ctrl+Z) défait le dernier trait. Enregistrez-le comme région d'intérêt, résection prévue (a priori de la segmentation d'une cavité) ou masque d'exclusion.

**Aimant** (🧲, choisi d'office sans anatomie) : un clic dans la région prend le signal semblable autour du point cliqué, en trois dimensions — par exemple une cavité pleine de LCR ; un second clic sur ses bords y ajoute le liseré gliotique. **Tolérance** (écart de signal admis, 1 à 5) et **portée** (distance maximale depuis le clic, 5 à 80 mm) bornent la croissance ; « retire » enlève au lieu d'ajouter ; [[combler les trous]] ferme le volume. Sans anatomie, le pinceau peint sur toute la tête (pas de contrainte de tissu).

Une résection proposée au staff peut aussi se dessiner : dans l'intervention proposée, [[✎ dessiner le volume de résection…]] remplace le choix des régions ; les régions VEP touchées en sont déduites (emportées au-delà de la moitié, en partie sinon).

## Contrôle du recalage dans le MNI

La carte **Recalage dans le MNI** ouvre un contrôle visuel : trois coupes du T1 du patient, avec les contours du gabarit portés par la transformation (rouge : bord du cerveau et des ventricules ; jaune : interface substance grise / blanche), un damier (cases grises : patient ; cases ambrées : gabarit ; taille des cases réglable), et le recouvrement des tissus (Dice) des versions rapide et fine. Les contours doivent suivre l'anatomie du patient ; [[valider]] garde la décision avec la transformation.

??? plus
    Les méthodes (réseau MeshNet, parcellation VEP, recalage par information mutuelle, correction de volume partiel, z robuste de l'asymétrie) sont décrites dans [Méthodes : imagerie](@m-imagerie).

Une autre séquence de la même séance IRM (SWI, FLAIR…) n'a pas besoin d'un nouveau recalage : [[Recaler ▾]] › « Reprendre le recalage de … (même séance) » lui donne le recalage rigide d'une séquence déjà recalée du même jour, sans calcul. Un recalage propre reste possible si le sujet a bougé.
