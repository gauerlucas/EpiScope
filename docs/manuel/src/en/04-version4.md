---
id: version4
title: What changes with 4.0
short: New in 4.0
group: start
order: 40
lead: Version 4.0 changes no computed result. It changes how data are stored, how computations are kept and how screens are built. This page says what to look for, and where.
---

# What changes with 4.0

!!! bref
    - **Your libraries open as they are.** A subject saved by 4.0 can no longer be edited with 3.6: make a copy first, and update every workstation.
    - **Looking writes nothing**: only what you change is saved.
    - **A computation no longer overwrites another**: they are kept, and one is in use.

## Before you update

Version 4.0 reads 3.6 libraries without conversion. As soon as you edit a subject with 4.0, that subject requires 4.0: version 3.6 opens it read-only and offers to update. On a shared folder, update every workstation on the same day, after copying the library.

The earlier state of each subject stays in its history: [[Dossier]] › [[Journal]] › *Versions*.

## Interictal activity: several readings, then a synthesis

Interictal activity changes with the days, with sleep and with drug withdrawal. The [[Intercritique]] tab of an exploration opens on the **Périodes intercritiques** card:

- [[＋ Plage d'un tracé…]]: a period read on an imported recording, from one time of the recording to another. A long recording holds several, next to its seizures.
- [[＋ Période…]] without a recording: a period read on the unit's screen, described by its start and end (a night runs from one day to the next); if a recording imported later covers it, [[⇢ lier au tracé]] makes it a range of that recording.

Each period has its vigilance state, its treatment state (full, being withdrawn, after withdrawal) and its reading. Its place relative to the seizures is computed from the clock times: "sleep · 20 min before Seizure 2".

In the viewer, the **intercritique** list, next to the active seizure, selects the range you are working on; [[＋ plage]] creates one on the displayed page. Analyses started then (spikes, HFO, h²) apply to that range and are stored with it.

In SEEG, [[＋ groupe pointé]] opens a group of contacts for the period. At the end, the **Synthèse de l'intercritique** card proposes the marked contacts, with the number of periods in which each is marked: click those you keep for the irritative zone and the electrical lesional zone. While the synthesis is empty, the staff meeting and the reports cite every group.

On scalp, each period carries one 10-20 map per **focus** (spikes or slow waves, one colour each, created with [[＋ foyer]]); ☆ / ★ marks the representative periods. The Summary condenses each focus during wakefulness and sleep, from the representative periods, and the report maps are filled from it on request. Seizures are read the same way in the Crises tab: seizure types, ★ representative, semiology and ictal EEG as free text, maps of the onset, the seizure body and postictal slowing.

## Seizure onset

- **SEEG**: in bipolar reading you mark pairs ("B'1-2"), in referential reading contacts; one carries over to the other.
- **Scalp**: in the [[Crises]] tab of a phase 1, each seizure has its 10-20 head. Click an electrode: onset, then early, then late, then nothing. [[→ carte « Début des crises »]] gathers them for the report.

## Computations are kept

Saving a set keeps a new computation next to the earlier ones. One is **in use**: the views, the staff meeting and the reports read that one.

The **results table**, in the *Derivatives* part of the [[Overview]], shows one row per method, one column per seizure and per interictal period, one chip per kept computation (★: in use). Click a chip to open the computation: its settings, recording, window and state.

- [[Choisir]] puts a computation in use.
- [[Comparer avec…]] shows two computations side by side.
- [[Relancer…]] reopens the recording with the computation's inputs: seizure or range, montage, window, settings.
- [[Mettre à la corbeille…]] removes a computation; if it was the one in use, the most recent takes its place.

Each method shows its level: *verified* (compared with a reference software), *re-implemented*, or *EpiScope variant*.

## Trust marks

Four states appear everywhere: **validé** (reviewed by a person), **à vérifier** (to check), **automatique** (proposed by the app), **périmé** (an input changed since). They never block the display. The [[Implantation]] screen says what was computed before the last edit of the contacts.

The tissue of a contact comes from the segmentation: it is a convenience. In [[Implantation]], [[plots…]] opens the contacts of an electrode; tick **cortical d'après le signal** for a contact that the segmentation places in white matter and whose signal is cortical.

## Dates

A single date field: `12/03/2025`, `03/2025` or `2025`. The [[~]] button marks an estimated date. The overview of an exploration flags what is dated outside the stay.

## The screen

- A single bar above the views: [[3D + coupes]] [[3D]] [[Coupes]] on the left; on the right [[Patient | MNI]], [[Affichage]], the capture, [[⤢]].
- [[Affichage]] opens a drawer: what is shown in 3D and in the slices, with its opacity.
- A status line under the views: the space, the cursor, the region under the cursor, the recording of the seizure.
- The tabs of an SEEG: Aperçu, Implantation, Intercritique, Crises, Stimulations, Thermocoagulations, Synthèse. Reports are generated from the header of the Synthèse.

## The staff meeting

The [[Diapositives]] screen of a staff meeting shows the list of pages on the left, the page in the centre and its blocks on the right. Hide a page or a block, change the order, rename; [[→ page…]] shows a block in another page. The department can save its template per type of meeting.

## Storage

The library is a **BIDS dataset**. A new subject is born tidy: recordings and images in `sub-<code>/ses-…/`, the record split by entity and its derivatives in `derivatives/episcope-…/sub-<code>/`, sources (identity, screenshots, videos, attachments) in `sourcedata/sub-<code>/`. Only changed files are rewritten. Each file has a readable name made of the subject code, the session and what it holds (`sub-HFAR0007_ses-postop_desc-cavity_mask.nii.gz`).

When two people edit the same subject, their changes are merged at save time. If they changed the same thing, the conflict is named and nothing is overwritten.

An older subject stays as it is until you tidy it: the **Rangement BIDS** card of the [[Journal]] tidies it in one go ([[Ranger ce sujet]]), or the whole library ([[Toute la bibliothèque…]]). A version is pinned beforehand; files are moved, not modified.
