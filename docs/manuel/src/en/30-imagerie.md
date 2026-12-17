---
id: imagerie
title: Patient imaging
short: Imaging
group: path
order: 30
lead: The patient's MRI, PET, SPECT and CT, registered to each other, and the patient's brain in 3D with the VEP parcellation. No external software: everything is computed in the browser.
---

# Patient imaging

!!! bref
    - **Where?** Record › [[Imaging]] (<kbd>F7</kbd>).
    - **Minimum**: a 3D T1. It is the reference for all other images and for the patient's anatomy.
    - **Time**: one minute to import and register, one to two minutes for the patient's anatomy.

## Importing images {#importer-des-images}

Drop **NIfTI** files exported from the PACS onto the screen, or a **DICOM folder** directly (sub-folders included): series are sorted, the modality, time point (pre-operative, post-implantation, post-operative…) and date are guessed and editable, and 3D series are ticked by default. [[+ Images ▾]] does the same through a file picker.

The first pre-operative T1 becomes the **reference image** (*reference* badge). The other images are **registered** to it: [[Register all + anatomy]] runs the registration of every image and the computation of the patient's anatomy in one go.

![The Imaging screen: images by category on the left, slices in the middle, patient anatomy and post-processing on the right.](shot:imagerie)

!!! attention
    Compressed DICOM (JPEG, JPEG 2000) cannot be read: export uncompressed from the PACS, or convert to NIfTI.

### If registration fails {#si-le-recalage-echoue}

Each registration is checked on the slices, with the image overlaid on the T1. If it is wrong, the image's [[Register ▾]] menu offers the other methods (each adds a version, previous ones are kept):

- [[By landmarks…]]: point to the centre of the brain (and, if needed, AC, PC, a midline point) on the reference then on the image; EpiScope restarts from that position;
- [[Adjust by hand…]]: a box around the head to correct position and scale by hand (useful in children between two distant scans).

### Fine registration, as a second step {#recalage-fin-en-second-temps}

The fast registrations are enough for display and clinical orientation. When two MRIs are several years apart (growth), or to obtain **"research-grade" MNI coordinates** for a cohort study, EpiScope offers a fine registration (elastix, built in, no external software):

- [[Register ▾]] › [[Precise: elastix (affine then B-spline)]] on an image already registered: a new image, finely registered to the reference, is added to the record (the original image remains);
- [[Fine registration to MNI (elastix)…]] in the **Patient anatomy** card: 5 to 15 minutes depending on the computer, the application remains usable; the card then shows "fine MNI (research-grade)" and the share of the brain where the deformation folds (to be checked above 1 %). [[back to fast]] restores the previous transformation.

### Registration versions: computed once, kept

Every registration of an image is kept: the **fast** (rigid) version, the **landmark** version, the **precise** version (elastix). In the image steps they are grouped under "2 · registered"; the version in use (●) is the one used by the slices, the cavity and post-processing. Clicking another version puts it in use without recomputing anything; [[valider]] marks it as checked; [[✕ retirer cette version]] sends it to the bin without touching the others. Changing the reference image loses no registration: those made on the former reference come back if it is chosen again.

### Exclusion masks: extensive lesions, cavities

A large lesion (neonatal stroke, extensive polymicrogyria, heterotopia) or a cavity biases an intensity-based registration. Paint it roughly with the **3D brush** (card **Volumes**, type "exclusion mask"): it is removed from the similarity computation of the rigid, precise and fine-to-MNI registrations, and the deformation follows the neighbouring tissue there (cost-function masking).

## The patient's anatomy {#lanatomie-du-patient}

From the T1, EpiScope computes:

- the brain **segmentation** (grey matter, white matter, deep structures) with a neural network;
- the patient's **VEP parcellation** (162 cortical regions, 18 deep structures);
- the cortical **surfaces**, pial and inflated, for the 3D view (sulcal pockets are closed before inflation, so the inflated surface stays smooth), and smoothed surfaces of the deep structures and cerebellum.

The **Patient anatomy** card summarises the result and its quality control. [[View in 3D]] opens the 3D view of the anatomy next to the slices (the [[3D]] button of the slice bar opens or closes it; a click on a region moves the slices there); the VEP or aparc+aseg parcellation in the slices is chosen in [[Multimodality ▾]]. The pial surfaces in GIfTI and their VEP labels are stored in `derivatives/anat/` with each new anatomy, for Brainstorm, 3D Slicer or FreeSurfer. [[Other method…]] offers other segmentations, or compares them side by side so you can choose by hand; a segmentation made elsewhere (FreeSurfer, FastSurfer, CAT12, SIAM) can also be imported.

!!! astuce
    Once the anatomy is computed, everything in 3D (seizures, electrodes, stimulations, analyses) can be shown on the patient's brain instead of the average brain.

!!! attention
    The segmentation is automatic: check it on the slices, especially with an extensive lesion, a surgical cavity or a malformation.

### Lesion, cavity or malformation: regions excluded from segmentation {#regions-exclues}

When the reference T1 is postoperative or shows a large malformation, draw the region before computing the anatomy: in the **Patient anatomy** card, [[✎ dessiner une région à exclure…]] opens the 3D brush on the magnet (no segmentation needed). The region is filled with the mirrored signal of the other hemisphere before segmentation, then removed from the labels: template registration and tissue classes are no longer biased. The **Regions excluded from segmentation** line says what the last computation used and warns when a mask changed since (recompute). The same masks serve registration.

### Several anatomies: one per T1 and per period {#bibliotheque-anatomies}

A patient operated on in childhood, explored with SEEG today and perhaps operated on again has several anatomies: before the first surgery, at the time of the SEEG, after an additional resection. The **Anatomies of the record** block of the card lists them, most recent period first. Only one is **in use**: slices, contact regions, the MNI transform and planning read it. The others are kept:

- **○ 3D / ◉ 3D** shows its pial surfaces in the 3D view, in its own colour, next to the one in use;
- **⋯ › Put in use** switches to it (unfrozen contact regions are read again on it; the previous one is kept);
- **⋯ › Correct the segmentation…** opens its labels on its own T1; recomputing gives one more anatomy, for the same period;
- **⋯ › Period and date…**: a label ("before frontal lobectomy (childhood)") and a date, by default the T1's;
- **⋯ › Remove** sends it to the record's trash (restorable).

Recomputing the anatomy no longer replaces anything: the new one is put in use, the old one is kept. For a T1 of another period (registered to the reference), pick it at the foot of the block: [[Calculer l'anatomie de ce T1]] computes and keeps it; [[✎ région à exclure sur ce T1…]] draws its cavity on it (slices and magnet on this T1) — it is excluded from that T1's segmentation only, not from the other periods'.

### Correcting a wrong segmentation {#corriger-segmentation}

[[✎ corriger la segmentation…]] opens three slices (axial, coronal, sagittal) on the T1. Choose the layer: **aparc+aseg** (the network's 104 classes: everything is recomputed from them, VEP parcellation included) or **VEP** (162 regions: only surfaces and structures are recomputed on your regions). Tools: **picker** (the region under the click becomes the chosen region; it can also be typed), **brush** (disc of the chosen region, radius 0 to 12 mm; option: only repaint voxels already labelled), **fill** (the clicked connected region takes the chosen region: rename; in this slice only or in 3D), **eraser**, **remove islands** of the chosen region (detached pieces under N voxels, given to the most frequent neighbouring region). Wheel: next slice; Shift + click: move the cursor; [ and ]: radius; Ctrl+Z: undo. An extra piece of surface is removed by removing its labels (eraser, islands). For a region misplaced across a whole volume, paint the right region on a few spaced slices (ideally in two orientations), then [[↯ étendre les traits en volume]]: the correction spreads to the slices in between and to the neighbouring cortex that carried the replaced label, on the same side, within the chosen reach; check in the slices, [[↶ annuler]] undoes the extension at once. [[Recalculer l'anatomie]] recomputes the anatomy (a few minutes; it offers to extend forgotten strokes); nothing is written before, and the previous anatomy stays until the end.

## Reading the slices {#lire-les-coupes}

Slices are read as in MRIcroGL:

| Gesture | Effect |
|---|---|
| Click, drag | Move the crosshair (all three slices follow). |
| Wheel | Next slice. |
| <kbd>Ctrl</kbd>+wheel | Zoom around the crosshair. |
| <kbd>Shift</kbd>+drag, or ◐ tool | Contrast (↔) and brightness (↕). |
| Right-drag, or ✋ tool | Pan the image. |
| Double-click | Reframe. ⤢: one slice enlarged. |

The slice toolbar offers:

- [[Layers ▾]]: base image, stacked overlays (PET, FLAIR, CT) with colour map, opacity and window; parcellation; electrodes and ROIs;
- [[Multimodality ▾]]: what is drawn over the images — parcellation and values, outlines, electrodes, ROIs — and **additional layers** that can be ticked together (target regions of the procedure, segmented resection volume, regions of a seizure's contacts, lesions);
- **Patient | Template**: in *Template*, the slices move to the MNI 2009b space — MNI T1 (or one of the patient's images) as the base, the patient's coregistered images (PET, sources, post-processing, MRI, CT) overlaid through [[Layers ▾]], brought by the patient → template affine of the computed anatomy, like the 3D view on the template (the patient's anatomy must be computed);
- [[Electrode ▾]]: align the slices on an electrode (see [Localising the electrodes](@seeg#localiser-les-electrodes));
- **ROI**: annotate a suspicious area (sphere or arrow) with a name and a colour; it appears in 3D, at the MDT meeting and in the reports;
- [[Capture ▾]]: file the view in the gallery, or copy it for a document.

Each screen (imaging, seizure, localisation, stimulations, MDT meeting) keeps its own layers and settings.

## Post-processing {#post-traitement}

In the right-hand column, **Post-processing**:

- **Partial volume effect correction** of PET or SPECT (PETPVC methods), on the patient's segmentation;
- **Left / right asymmetry map** of PET (or SPECT), by VEP region and voxel by voxel, with a statistical threshold;
- **maps computed** elsewhere in EpiScope (SEEG epileptogenicity maps, for example).

Derived images are filed under their source image, in T1 space, and added to the slice layers.

The post-processing column is organised in tabs: **Anatomy** (new segmentation in three steps: T1 to segment, lesional regions to exclude, method; each computation is kept in the anatomy library and can be corrected on its own), **MNI** (registration to MNI and its check), **Computations** (partial volume, asymmetry), **Volumes**, **Electrodes**.

## Volumes and 3D brush {#volumes-et-pinceau-3d}

The **Volumes** card lists the cavities, regions of interest, planned resections and exclusion masks of the record, computed once and kept. They are filed with the annotated ROIs (Multimodality › **ROIs and volumes**, and [[gérer…]]): [[afficher]] shows them in the slices and in the 3D view, as a translucent surface seen through the cortex; [[valider]], [[⋯]] to rename, export as NIfTI or GIfTI (surface, for Brainstorm, 3D Slicer…) or create an ROI of the same volume, [[✕]] (bin).

Each volume has its own colour and opacity: click its swatch (ROI palette, opacity setting), for the slices as for the 3D view.

[[✎ dessiner un volume…]] opens the 3D brush in full slices, with the settings of the view you came from: base image (including the registration version in use), overlays, layers, electrodes, contrast and zoom, AC-PC straightening. Left click: paint; wheel: next slice; right click: move the view. Roughly paint the region on one slice; the orthogonal slices then pass through the centre of the drawing, which appears there as a thick line: paint the same region there. The brush only keeps the segmented grey and white matter of the hemisphere where most of the stroke lies (no CSF, no sulci), so both sides can be drawn in the same window. [[Calculer le volume]] builds the volume defined by the drawings, within that tissue, without jumping across a sulcus into the neighbouring lobe. Then the brush and the eraser edit the volume itself ("the brush edits: the volume") without recomputing everything; [[↶ annuler]] (or Ctrl+Z) undoes the last stroke. Save it as a region of interest, a planned resection (prior for cavity segmentation) or an exclusion mask.

**Magnet** (🧲, chosen by default without anatomy): a click takes the similar signal around the clicked point, in three dimensions — for instance a CSF-filled cavity; a second click on its borders adds the gliotic rim. **Tolerance** (accepted signal difference, 1 to 5) and **reach** (maximum distance from the click, 5 to 80 mm) bound the growth; "remove" takes away instead of adding; [[combler les trous]] closes the volume. Without anatomy, the brush paints over the whole head (no tissue constraint).

A resection proposed at the staff meeting can be drawn too: in the proposed procedure, [[✎ dessiner le volume de résection…]] replaces the choice of regions; the VEP regions it touches are deduced from it (removed beyond half of the region, partly otherwise).

## Checking the registration to MNI {#controle-du-recalage-dans-le-mni}

The **Registration to MNI** card opens a visual check: three slices of the patient's T1, with the template outlines carried by the transformation (red: brain and ventricle borders; yellow: grey / white matter interface), a checkerboard (grey squares: patient; amber squares: template; adjustable square size), and the tissue overlap (Dice) of the fast and fine versions. The outlines must follow the patient's anatomy; [[valider]] keeps the decision with the transformation.

??? plus
    The methods (MeshNet network, VEP parcellation, mutual-information registration, partial volume correction, robust z for asymmetry) are described in [Methods: imaging](@m-imagerie).

Another sequence of the same MRI session (SWI, FLAIR…) does not need a new registration: [[Recaler ▾]] › "Reprendre le recalage de … (même séance)" gives it the rigid registration of a sequence of the same day already registered, without computation. Its own registration remains possible if the subject moved.
