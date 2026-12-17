---
id: version4
title: Ce qui change avec la 4.0
short: Nouveautés de la 4.0
group: start
order: 40
lead: La 4.0 ne change aucun résultat de calcul. Elle change la façon dont les données sont rangées, dont les calculs sont gardés et dont les écrans sont bâtis. Cette page dit quoi chercher, et où.
---

# Ce qui change avec la 4.0

!!! bref
    - **Vos bibliothèques s'ouvrent telles quelles.** Un sujet enregistré par la 4.0 ne se modifie plus avec la 3.6 : faites une copie avant, et mettez à jour tous les postes.
    - **Regarder n'écrit rien** : seul ce que vous modifiez est enregistré.
    - **Un calcul n'en écrase plus un autre** : ils sont gardés, un seul est en service.

## Avant de mettre à jour

La 4.0 lit les bibliothèques de la 3.6 sans conversion. Dès que vous modifiez un sujet avec la 4.0, ce sujet demande la 4.0 : la 3.6 l'ouvre en lecture seule et propose de se mettre à jour. Sur un répertoire partagé, mettez donc à jour tous les postes le même jour, après avoir copié la bibliothèque.

L'état d'avant chaque sujet reste dans son historique : [[Dossier]] › [[Journal]] › *Versions*.

## L'intercritique : plusieurs lectures, puis une synthèse

L'intercritique change au fil des jours, du sommeil et du sevrage. L'onglet [[Intercritique]] d'une exploration s'ouvre sur la carte **Périodes intercritiques** :

- [[＋ Plage d'un tracé…]] : une période lue sur un tracé importé, de telle heure à telle heure du tracé. Un tracé long en porte plusieurs, à côté de ses crises.
- [[＋ Période…]] sans tracé : une période lue sur l'écran de l'unité, décrite par son début et sa fin (une nuit va d'un jour au lendemain) ; si un tracé importé ensuite la couvre, [[⇢ lier au tracé]] en fait une plage de ce tracé.

Chaque période a sa vigilance, l'état du traitement (complet, en cours de sevrage, après sevrage) et sa lecture. Sa place par rapport aux crises se calcule des heures : « sommeil · 20 min avant Crise 2 ».

Dans la visionneuse, la liste **intercritique**, à côté de la crise active, choisit la plage sur laquelle vous travaillez ; [[＋ plage]] en crée une sur la page affichée. Les analyses lancées alors (pointes, HFO, h²) portent sur cette plage et sont rangées avec elle.

En SEEG, [[＋ groupe pointé]] ouvre un groupe de plots pour la période. À la fin, la carte **Synthèse de l'intercritique** propose les plots pointés, avec le nombre de périodes où chacun l'est : cliquez ceux que vous retenez pour la zone irritative et la zone lésionnelle électrique. Tant que la synthèse est vide, le staff et les rapports citent tous les groupes.

En scalp, chaque période porte une carte 10-20 par **foyer** (pointes ou ondes lentes, une couleur chacun, créé par [[＋ foyer]]) ; ☆ / ★ marque les périodes représentatives. La Synthèse résume chaque foyer en veille et au sommeil, sur les périodes représentatives, et les cartes du compte rendu s'en complètent à la demande. Les crises se lisent de la même façon dans l'onglet Crises : types de crises, ★ représentatives, sémiologie et EEG critique en texte libre, cartes du début, du corps de crise et du lent post-critique.

## Le début d'une crise

- **SEEG** : en lecture bipolaire vous marquez des paires (« B'1-2 »), en lecture référentielle des plots ; l'une se reporte sur l'autre.
- **Scalp** : dans l'onglet [[Crises]] d'une phase 1, chaque crise a sa tête 10-20. Un clic sur une électrode : début, puis précoce, puis tardive, puis rien. [[→ carte « Début des crises »]] reprend l'ensemble pour le compte rendu.

## Les calculs sont gardés

Enregistrer un jeu garde un nouveau calcul à côté des précédents. Un seul est **en service** : c'est lui que lisent les vues, le staff et les rapports.

Le **tableau des résultats**, dans la partie *Dérivés* de la [[Vue d'ensemble]], montre une ligne par méthode, une colonne par crise et par période intercritique, une pastille par calcul gardé (★ : en service). Un clic sur une pastille ouvre le calcul : ses réglages, son tracé, sa fenêtre, son état.

- [[Choisir]] met un calcul en service.
- [[Comparer avec…]] met deux calculs côte à côte.
- [[Relancer…]] rouvre le tracé avec les entrées du calcul : crise ou plage, montage, fenêtre, réglages.
- [[Mettre à la corbeille…]] retire un calcul ; si c'était celui en service, le plus récent prend sa place.

Chaque méthode affiche son niveau : *vérifiée* (comparée à un logiciel de référence), *réimplémentée*, ou *variante EpiScope*.

## Les marques de confiance

Quatre états reviennent partout : **validé** (relu par une personne), **à vérifier**, **automatique** (proposé par l'application), **périmé** (une entrée a changé depuis). Ils ne bloquent jamais l'affichage. L'écran [[Implantation]] dit ce qui a été calculé avant la dernière retouche des plots.

Le tissu d'un plot vient de la segmentation : c'est une commodité. Dans [[Implantation]], [[plots…]] ouvre les plots d'une électrode ; cochez **cortical d'après le signal** pour un plot que la segmentation place en substance blanche et dont le tracé est cortical.

## Les dates

Un seul champ de date : `12/03/2025`, `03/2025` ou `2025`. Le bouton [[~]] marque une date estimée. L'aperçu d'une exploration signale ce qui est daté hors du séjour.

## L'écran

- Une seule barre au-dessus des vues : [[3D + coupes]] [[3D]] [[Coupes]] à gauche ; à droite [[Patient | MNI]], [[Affichage]], la capture, [[⤢]].
- [[Affichage]] ouvre un tiroir : ce qui est montré dans la 3D et dans les coupes, avec son opacité.
- Une ligne d'état sous les vues : l'espace, le curseur, la région sous le curseur, le tracé de la crise.
- Les onglets d'une SEEG : Aperçu, Implantation, Intercritique, Crises, Stimulations, Thermocoagulations, Synthèse. Les rapports se génèrent depuis l'en-tête de la Synthèse.

## Le staff

L'écran [[Diapositives]] d'un staff montre la liste des pages à gauche, la page au centre, ses blocs à droite. Masquez une page ou un bloc, changez l'ordre, renommez ; [[→ page…]] montre un bloc dans une autre page. Le service peut enregistrer son modèle par type de staff.

## Le rangement

La bibliothèque est un **jeu BIDS**. Un nouveau sujet y naît rangé : ses tracés et images dans `sub-<code>/ses-…/`, son dossier découpé par entité et ses dérivés dans `derivatives/episcope-…/sub-<code>/`, ses sources (identité, captures, vidéos, pièces jointes) dans `sourcedata/sub-<code>/`. Seuls les fichiers modifiés sont réécrits. Chaque fichier porte un nom lisible fait du code du sujet, de la session et de ce qu'il contient (`sub-HFAR0007_ses-postop_desc-cavity_mask.nii.gz`).

Quand deux personnes modifient le même sujet, leurs modifications sont réunies à l'enregistrement. Si elles ont changé la même chose, le conflit est nommé et rien n'est écrasé.

Un sujet d'avant reste tel quel jusqu'à ce que vous le rangiez : la carte **Rangement BIDS** du [[Journal]] le range en une fois ([[Ranger ce sujet]]), ou toute la bibliothèque ([[Toute la bibliothèque…]]). Une version est épinglée avant ; les fichiers sont déplacés, pas modifiés.
