---
id: phase1
title: Phase 1 : crises et EEG de scalp
short: Phase 1 (vidéo-EEG)
group: path
order: 20
ctx: phase1>vue-densemble, phase1/apercu>vue-densemble, phase1>decrire-une-crise, phase1/crises>decrire-une-crise, phase1/crise>decrire-une-crise, phase1/inter>lintercritique, phase1/analyses>leeg-de-scalp, phase1/synthese>la-synthese-de-la-phase-1, phase1/galerie>leeg-de-scalp
lead: La phase 1 réunit les crises enregistrées en vidéo-EEG, leur sémiologie signe par signe, l'EEG de scalp et sa synthèse. C'est le cœur d'EpiScope.
---

# Phase 1 : crises et EEG de scalp

!!! bref
    - **Où ?** Étape **Phase 1** du parcours. Onglets : *Vue d'ensemble · Intercritique · Crises · Synthèse · Captures*.
    - **Minimum** : décrire les crises habituelles. Le compte rendu d'EEG et les tracés sont un plus.
    - **Temps** : trois à cinq minutes par crise avec la vidéo.

## Vue d'ensemble

L'onglet [[Vue d'ensemble]] s'ouvre en premier. Il **montre** l'exploration, sans rien y modifier : chaque chose se gère dans son onglet.

- En tête : **libellé, dates de début et de fin, centre, statut** et **notes** (déroulement, sevrage, incidents), puis l'état du compte rendu.
- Une **frise** des jours (J1, J2…) : tracés en bandes à l'heure réelle (violet : avec crise, bleu : intercritique), vidéos calées, crises en losanges (pleins : décrites ; vides : à décrire). Un clic sur une crise l'ouvre.
- Un **résumé**, une ligne par sorte : crises (nombre, habituelles, types), intercritique (périodes, représentatives, foyers), tracés et vidéos, dérivés ; chaque ligne mène à l'onglet qui la gère ([[onglet Crises ›]], [[onglet Intercritique ›]], [[Synthèse ›]]).

## Les crises de l'exploration

L'onglet [[Crises]] est la **liste des crises lues**, comme l'onglet Intercritique est celle des périodes. En tête, les **types de crises** : [[＋ type]] en crée un (nom, couleur, description) ; un type regroupe des crises semblables pour la synthèse. Puis la **saisie rapide** : l'heure seule, « J3 14:32 » ou « 12/04 14:32 », la vigilance (veille, sommeil, ou le stade N1, N2, N3, paradoxal), le type, « comme Crise n » pour reprendre une sémiologie déjà décrite, crise clinique ou décharge infraclinique ; Entrée ajoute et garde la main dans le champ.

Chaque crise a sa ligne :

- date et heure, vigilance, type, crise habituelle ou non ; ☆ / ★ la marque **représentative** : la synthèse se fait sur les crises marquées, sinon sur toutes ;
- sa **lecture en texte libre** : sémiologie (on peut l'interpréter sans pointer les signes) et EEG critique ; une crise peut être électrique sans sémiologie, ou clinique sans tracé ;
- en EEG de scalp, trois **cartes 10-20** : début (début, précoce, tardive), corps de crise, lent post-critique — un clic sur une électrode monte d'un cran, un clic droit l'efface ;
- son tracé (rattaché, à rattacher, ou absent) et ses captures ; [[Sémiologie…]] ouvre l'écran de la crise ; [[⋯]] : rattacher ou détacher un tracé, reprendre la sémiologie d'une autre crise, supprimer.

Dessous : les **crises annotées dans les tracés** (débuts de crise trouvés dans les fichiers importés, sans fiche : [[créer la fiche]] ou [[rattacher à …]]), puis les **tracés** importés ([[＋ Tracé…]] ; heure de début corrigible si l'en-tête est faux, rattacher à une crise, caler une vidéo, supprimer), les **vidéos** et les **dérivés** des crises (jeux de sources avec [[Voir en 3D]], calculs gardés).

Dans l'écran d'une crise, la **liste courte des crises** est sur sa ligne, sous les onglets : une pastille par crise ; 〰 = tracé rattaché, ▶ = vidéo, point orange = sémiologie à décrire, trait pointillé = crise non habituelle. [[‹]] [[›]] passent à la voisine ; [[＋ Crise]] en ajoute une ; [[Liste ›]] revient à l'onglet Crises.

## Décrire une crise

L'écran d'une crise a trois colonnes et une frise :

![① chronomètre ; ② côté du signe suivant ; ③ recherche et palette des signes ; ⑤ vue 3D ; ⑥ panneau de droite ; ⑦ frise.](shot:crise-workspace-annot)

### Le chrono

<kbd>Espace</kbd> démarre le chronomètre au premier signe (t = 0), le met en pause et le relance avec la vidéo. Chaque signe cliqué prend l'heure du chronomètre, arrondie à la demi-seconde. Le chrono suit aussi le curseur de la frise : pour placer un signe à un instant précis, posez d'abord le curseur. Il n'y a plus de modes « Séquence » ni « Manuel » ni de liste « Séquence » : la frise montre la séquence, et s'y corrige.

Le t = 0 est toujours le **premier évènement**, premier signe clinique ou début électrique. Un clic droit sur le tracé posé à côté des vues, [[Début de crise EEG ici]], pose le début EEG : le chrono et la frise s'y placent ; si l'EEG commence avant le premier signe, les signes se décalent d'autant, et les heures réelles de chacun restent enregistrées. Saisir le début EEG dans le chrono déplace son trait sur le tracé. Une fois la crise calée sur le tracé, un curseur vertical y suit l'instant de la crise — chrono, frise, vidéo, lecture — et la page tourne quand il en sort ; un clic sur le tracé y place le chrono, la frise et la vidéo. À côté des vues, le tracé s'affiche à 10 s par page. Les signes de négligence (héminégligence, orientation du regard, sous-utilisation d'un membre) se trouvent en tapant « néglig ».

### Ajouter un signe

- Tapez quelques lettres dans la recherche (« peur », « automat », « version »), puis <kbd>Entrée</kbd>. Le vocabulaire suit la classification ILAE ; les synonymes courants sont reconnus.
- Ou cliquez sur une pastille de la palette, rangée par catégorie (auras, signes cognitifs et émotionnels, moteurs, automatismes, végétatifs, post-critiques).
- Le **côté** se règle avant (touches <kbd>1</kbd> gauche, <kbd>2</kbd> droite, <kbd>3</kbd> bilatéral, <kbd>4</kbd> inconnu, ou boutons [[Gauche]] [[Droite]] [[Bilat.]] [[?]]) ou après, sur la frise (clic droit). Pour les signes qui en ont une, une **topographie** est proposée (face, membre supérieur…).

!!! astuce
    Dès que vous tapez une lettre, le curseur va dans la recherche : inutile de cliquer dessus.

### Avec la vidéo dans EpiScope

[[Vidéo +]] lie une vidéo de la galerie (ou en importe une). Elle s'affiche à gauche de la 3D et pilote le chronomètre : un clic sur l'image met en pause, vous choisissez le signe, il est horodaté au temps de la vidéo ; <kbd>Espace</kbd> reprend ; [[⟲ 0]] fixe t = 0 à l'image affichée. La frise et les flèches déplacent la vidéo. Si une vidéo calée sur l'heure des tracés couvre le début de la crise, elle est trouvée toute seule, déjà placée au début de la crise (voir [Vidéo et tracé](#video-et-trace)).

### Corriger la séquence

La frise en bas se manipule comme un montage vidéo :

- **glisser le milieu** d'une barre la déplace, **glisser un bord** change le début ou la fin (pas de 0,1 s, aimant sur la tête de lecture et sur les autres signes ; <kbd>Alt</kbd> pour s'en passer) ;
- **clic droit** sur un signe : côté, topographie, certitude, dupliquer, supprimer ;
- **double-clic** : tous ses paramètres ;
- <kbd>Suppr</kbd> : retirer le signe choisi ; [[⋯]] à côté du chrono : décaler tous les temps, effacer tous les signes.

Les champs **EEG début / fin** en haut à gauche situent le début électrique par rapport au premier signe clinique (négatif si l'EEG précède la clinique) : la latence clinique compte dans le raisonnement.

![La frise : chaque signe est une barre qu'on déplace ou qu'on étire.](shot:crise-frise)

## Lire le résultat

[[▶ Lecture]] (ou <kbd>Maj</kbd>+<kbd>Espace</kbd>) rejoue la crise : les régions s'allument quand elles deviennent plausibles, le réseau se dessine entre elles. Les flèches <kbd>←</kbd> <kbd>→</kbd> avancent d'une demi-seconde.

Le panneau de droite a cinq onglets :

| Onglet | Ce qu'il montre |
|---|---|
| [[Analyse visuelle]] | Le début de **cette** crise sur les électrodes du 10-20 (clic : début → précoce → tardive → rien ; clic droit : retirer) et la description de l'EEG critique de la crise. |
| [[Quantifications]] | Le tracé de la crise — rattaché, à rattacher (s'il couvre l'heure de la crise), à choisir parmi les tracés de l'exploration ou à importer — et les méthodes utiles en période critique (en scalp : la source du début de crise), avec les calculs gardés. [[Ouvrir à côté]] ouvre le tracé **à côté de la 3D**, avec ses réglages (montage, page, amplitude, filtres) : à côté des vues ou sur un écran bas, seuls la page et l'amplitude restent sur la ligne du tracé, le reste sous [[⚙ Réglages]] ; son panneau de méthode vient dans l'onglet. Le tracé suit le curseur de la frise ; [[⤢]] le met en grand, [[⇲]] ou <kbd>Échap</kbd> le remet à côté. Le bouton [[Tracé]] de la barre fait de même. |
| [[Réseau à t]] | Les régions plausiblement actives à l'instant affiché, avec leur score (0 à 1) et le signe qui les justifie (*évidence directe*, *relais*, *propagation*). |
| [[Origine]] | Les régions d'où la crise peut être partie, classées, avec la latéralisation (barre gauche / droite) et les hypothèses de réseau H1 à H4. Une région sans signe propre est marquée « silencieuse ? ». |
| [[Cibles]] | Les régions à échantillonner si l'on envisage une SEEG : candidates d'origine, zones symptomatogènes précoces, relais. |

Les réglages du modèle sémiologique et le connectome du patient sont dans le menu [[⋯]] › *Paramétrage* › [[Modèle sémiologique…]].

![L'onglet Origine : régions candidates, latéralisation, hypothèses de réseau.](shot:crise-origine)

!!! attention
    Les scores mesurent la **compatibilité** d'une région avec la séquence saisie, à partir de la littérature. Ce ne sont pas des probabilités de zone épileptogène. Voir [Le modèle sémiologie → régions](@m-semiologie).

La liste courte des crises, en haut de l'écran, passe à une autre crise.

## L'intercritique

L'onglet [[Intercritique]] est la **liste des périodes lues**. En tête, les **foyers** : [[＋ foyer]] en crée un — pointes ou ondes lentes, un nom (« pointes temporales gauches »), une couleur ; un foyer se suit d'une période à l'autre. [[＋ Période…]] ajoute une période : son **début et sa fin** (jour seul, ou jour et heure ; une nuit va d'un jour au lendemain), sa vigilance, l'état du traitement, et si elle est lue sur un tracé, la plage de ce tracé ([[＋ Plage d'un tracé…]]).

Chaque période a sa ligne : ☆ / ★ (représentative : la synthèse se fait sur les périodes marquées, sinon sur toutes), ses dates, son tracé, sa **lecture en texte libre** et, par foyer, une **carte 10-20** ([[＋ carte 10-20]] › le foyer ; un clic sur une électrode : + → ++ → +++, clic droit : effacer). Une période notée sans tracé qu'un tracé importé couvre propose [[⇢ lier au tracé]] : elle devient une plage de ce tracé et ne fait plus qu'une ligne. [[＋ capture]] y lie une capture.

Dessous : les **tracés** ([[＋ Tracé…]]), les **captures** intercritiques (<kbd>Ctrl</kbd>+<kbd>V</kbd>) et les **dérivés** : jeux de sources des pointes ([[Voir en 3D]]), calculs gardés, analyses des tracés (un clic ouvre le tracé).

Le **compte rendu de l'intercritique** (rythme de fond, anomalies, épreuves d'activation, cartes 10-20 de synthèse en veille et au sommeil) est dans l'onglet [[Synthèse]].

## L'EEG de scalp

Les **tracés** eux-mêmes (EDF, EDF+, BDF, BrainVision, exports Brainquick ou Micromed) s'importent de l'onglet [[Crises]] ou de l'onglet [[Intercritique]] ([[＋ Tracé…]]), ou de l'onglet [[Quantifications]] d'une crise. Une crise du dossier dont l'heure tombe dans le tracé lui est rattachée d'elle-même. Un tracé s'ouvre de sa ligne dans ces onglets, à côté de la 3D depuis une crise, ou depuis sa période intercritique. Le titre d'un tracé (dans la visionneuse) ou [[⋯]] › [[Informations du tracé…]] ouvre ses informations : titre, nature, vigilance et notes modifiables ; heure de début et de fin, durée, blocs et coupures, voies, fichiers et avertissements de lecture.

Sous chaque tracé apparaissent ses post-traitements : pointes et groupes, hypnogramme, imagerie de source, captures de pages.

!!! bref
    Un tracé importé est rangé sous un **nom BIDS** fondé sur le code du patient (`sub-HFAR0007_ses-scalp1_task-seizure_run-01_eeg.edf`) et reçoit un **titre neutre** (« Crise · 02/06/2021 23:30 · run 01 ») : le nom du fichier d'origine, qui contient souvent le nom du patient, n'est gardé nulle part. Le titre se change au besoin ([[⋯]] de la carte › *Renommer…*).

![Une carte de tracé : crises reliées, pointes détectées, sommeil, sources.](shot:phase1-analyses)

### Relire un tracé

[[Revoir]] ouvre la visionneuse plein écran :

- montage (monopolaire, double banane, transverse, référence moyenne, laplacien), page de 2 à 60 s, gain (<kbd>Ctrl</kbd>+molette), filtres passe-haut, passe-bas et coupe-bande ;
- polarité de la convention EEG : **négatif vers le haut** (une déflexion négative monte, comme sur les logiciels d'acquisition) ;
- <kbd>←</kbd> <kbd>→</kbd> : page précédente ou suivante (<kbd>Maj</kbd> : une seconde) ; glisser pour défiler ;
- clic droit : marquer le début ou la fin d'une crise, poser une marque ; [[Marques ▾]] les liste pour s'y rendre ;
- **heure réelle** : l'axe et le curseur donnent l'heure du poste d'acquisition (avec la date après minuit) ; [[Heure]] | [[t]] bascule vers le temps depuis le début du tracé.

La **frise** en bas montre tout l'enregistrement, avec la règle des heures, l'activité, les crises (bandes rouges, cliquables), les coupures d'un EDF discontinu (hachures, avec leur durée) et la page affichée (cadre jaune). Un clic ou un glisser s'y rend ; la **molette** zoome autour du pointeur ; [[⤢ tout le tracé]] ou un double-clic revient au tracé entier. Le menu *crise* du haut se place sur une crise ; la frise garde la vue d'ensemble.

!!! attention
    Un enregistrement **discontinu** (EDF+D : pauses, coupures) est affiché bloc après bloc, sans les trous ; l'heure réelle, elle, tient compte des coupures. Chaque marque est enregistrée aussi à son heure réelle, ce qui la garde à sa place même si la lecture du fichier change.

### Vidéo et tracé

Une vidéo de la galerie se **cale** sur l'heure des tracés : on connaît l'heure de son début, et chaque instant de la vidéo correspond à une heure du tracé. Plusieurs vidéos peuvent couvrir un même tracé (plusieurs caméras, fichiers découpés).

- **À l'import** : si le nom du fichier contient la date et l'heure du début (`…20210602_223543…`), la vidéo est calée tout de suite.
- **Fenêtre « Heure de la vidéo »** (galerie : [[heure de la vidéo…]] ; visionneuse : ⚙ du panneau vidéo) : l'heure du début (`2021-06-02 22:03:43`, ou seulement `22:03:43` avec la date du tracé), le tracé associé, et des **points de synchronisation** — le même évènement repéré dans la vidéo et dans le tracé (artefact de mouvement, début clinique). Un point corrige le décalage ; deux points éloignés ou plus corrigent aussi la dérive de l'horloge de la caméra. La fenêtre indique l'écart de chaque point et où tombe chaque crise : « Crise 1 (22:05:00) → vidéo à 1:17 », ou « … avant le début de la vidéo ».
- **Dans la visionneuse** : [[▶ Vidéo]] ouvre un panneau (déplaçable par sa barre, redimensionnable par le coin) qui montre la vidéo couvrant le curseur et la suit quand on navigue ; pendant la lecture, c'est le tracé qui suit la vidéo. Hors de toute vidéo, le panneau affiche « Pas de vidéo calée à … ». [[📍 point]] ajoute un point de synchronisation : mettez la vidéo et le curseur du tracé sur le même évènement, puis cliquez.
- Les vidéos calées apparaissent en **bandes bleues** sur la frise du tracé.

Exemple : tracé commencé à 19:30, vidéo commencée à 22:03:43, crise annotée à 22:01 dans le tracé : la fenêtre signale que la crise est 2 min 43 s avant le début de la vidéo, et le panneau affiche « Pas de vidéo calée à 22:01:00 ».

![La visionneuse de tracé.](shot:eeg-viewer)

### Pointes et imagerie de source

{refs: spikenet janca sloreta lcmv}

Dans la visionneuse, le panneau **Quantification** › [[Pointes → source]] :

1. **Détecter** : SpikeNet (réseau entraîné sur des milliers d'EEG annotés par des experts) parcourt le tracé ; le seuil se règle (0,5 = la majorité des experts).
2. **Relire les groupes** : les pointes sont réunies par topographie, chaque groupe avec sa pointe moyennée et sa carte. Fusionner, scinder, supprimer un groupe d'artefacts.
3. **Retoucher** : retirer une pointe détectée à tort (<kbd>Suppr</kbd> ou clic droit), en ajouter une oubliée (clic droit › *Ajouter une pointe ici*). Les ajouts à la main sont marqués ◆ et se parcourent à part. Sans détection automatique, clic droit › *Marquer une pointe ici (moyennage à la main)* : les pointes marquées forment un groupe, moyenné et localisé comme les autres. Sur le tracé, chaque pointe d'un groupe choisi est entourée d'une bande colorée de 350 ms, avec un trait fin à l'instant de la pointe ; la pointe moyennée (vue « papillon ») est dessinée à la même échelle de temps que le tracé, pour que le grapho-élément garde sa forme.
4. **Chercher la source** : sLORETA, dipôle équivalent et faisceau LCMV, sur l'anatomie du patient si elle existe (modèle de tête BEM), sinon sur le gabarit.

**SpikeNet2** (Li et al., NEJM AI 2025), entraîné sur plus de 17 000 EEG avec une recherche des faux positifs difficiles, peut remplacer SpikeNet dans [[Réglages]] › détecteur. Ses poids ne sont pas livrés avec EpiScope : la BDSP (bdsp.io) les distribue sous licence restreinte à des utilisateurs accrédités. Celui qui les détient les ajoute une fois par [[Ajouter les poids de SpikeNet2…]] (ou Patients › [[Réglages]] › Modèles ajoutés) en choisissant le point de contrôle des auteurs (`new_weights.ckpt`, environ 370 Mo) : EpiScope en lit le réseau, le vérifie et le range dans la bibliothèque (dossier `models`, environ 120 Mo), jamais dans un dossier patient ni un export. Chaque détection note l'empreinte des poids utilisés. Le calcul est plus long que SpikeNet (quelques minutes par heure d'EEG sur un poste récent) ; le filtre propre au patient reste réservé à SpikeNet.

L'onglet [[Début de crise → source]] fait de même pour la fenêtre du début de crise (fréquence dominante, composantes).

![Pointes → source : groupes de pointes, pointe moyennée, topographie et source.](shot:spikes-esi)

### Le sommeil

{refs: yasa}

L'onglet [[Sommeil]] propose un **hypnogramme** automatique (veille, N1, N2, N3, sommeil paradoxal) par YASA. La case [[relire et corriger, époque par époque]] fait défiler le tracé par époques de 30 s : les touches <kbd>W</kbd> <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>R</kbd> cotent l'époque et passent à la suivante. Les époques corrigées sont marquées en orange.

![L'hypnogramme, avec les crises et les pointes au fil de la nuit.](shot:sleep)

## La synthèse de la phase 1

L'onglet [[Synthèse]] commence par deux colonnes :

- **à gauche, l'intercritique** : une fiche **par foyer**, avec sa carte en veille et au sommeil, et une tête « tous les foyers » (une couleur par foyer), faites sur les périodes représentatives (★), sinon sur toutes — la ligne du dessus dit sur quoi ; puis les périodes dans l'ordre du séjour, et le compte rendu : rythme de fond et anomalies (phrases types [[phrases ▾]] ; [[proposer ▾]] offre une phrase par foyer ou le texte d'une période représentative, rien n'est écrit sans votre choix), épreuves d'activation (SLI, hyperpnée, autres) ;
- **à droite, les crises** : une fiche **par type** (nombre de crises, vigilance, cartes du début, du corps de crise et du lent post-critique), sur les crises représentatives, sinon sur toutes ; puis les crises dans l'ordre chronologique. Puis l'**EEG critique** et **post-critique** ([[proposer ▾]] : une phrase par type ou le texte d'une crise représentative) et les événements enregistrés. Les cartes 10-20 du compte rendu d'avant ne s'affichent plus : le staff et les rapports lisent les cartes des foyers et des crises représentatives. Quand une crise reçoit un type déjà utilisé, ses cartes vides reprennent celles de la première crise de ce type et ses textes vides disent « Idem crise du … ». Une capture se marque représentative par son ☆ / ★, dans l'onglet Intercritique ou Crises comme dans sa fenêtre ; elle ne compte que pour cette exploration.

Dessous, l'onglet réunit toutes les crises : latéralisation et régions d'origine candidates **en consensus** (les crises habituelles comptent double), tableau de comparaison des crises signe par signe, hypothèses récurrentes, et une vue 3D des régions candidates et des réseaux.

![La synthèse : consensus des crises et comparaison signe par signe.](shot:phase1-synthese)

??? plus
    **Plusieurs explorations de scalp ?** [[+]] › *Vidéo-EEG de scalp* en ajoute une ; chacune a ses crises, son EEG et sa synthèse. **Classification ILAE** : elle est dérivée de la séquence (début focal moteur ou non moteur, conscience, évolution bilatérale) et reste modifiable.
