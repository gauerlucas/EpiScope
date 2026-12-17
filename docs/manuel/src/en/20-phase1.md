---
id: phase1
title: "Phase 1: seizures and scalp EEG"
short: Phase 1 (video-EEG)
group: path
order: 20
lead: Phase 1 gathers the seizures recorded on video-EEG, their semiology sign by sign, the scalp EEG and its summary. It is the heart of EpiScope.
---

# Phase 1: seizures and scalp EEG

!!! bref
    - **Where?** The **Phase 1** stage of the pathway. Tabs: *Overview · Interictal · Seizures · Summary · Screenshots*.
    - **Minimum**: describe the habitual seizures. The EEG report and recordings are a bonus.
    - **Time**: three to five minutes per seizure with the video.

## Overview {#vue-densemble}

The [[Overview]] tab opens first. It **shows** the exploration without changing anything: each thing is managed in its own tab.

- At the top: **label, start and end dates, centre, status** and **notes** (course, drug withdrawal, incidents), then the report status.
- A **timeline** of the days (D1, D2…): recordings as bars at real time (purple: with a seizure, blue: interictal), aligned videos, seizures as diamonds (filled: described; empty: to describe). Clicking a seizure opens it.
- A **summary**, one row per kind: seizures (count, habitual, types), interictal activity (periods, representative ones, foci), recordings and videos, derivatives; each row leads to the tab that manages it.

## The seizures of the exploration {#les-crises-de-lexploration}

The [[Seizures]] tab is the **list of the seizures read**, just as the Interictal tab is the list of the periods. At the top, the **seizure types**: [[＋ type]] creates one (name, colour, description); a type groups similar seizures for the summary. Then the **quick entry**: the time alone, “J3 14:32” or “12/04 14:32”, the vigilance (wake, sleep, or the stage N1, N2, N3, REM), the type, “like Seizure n” to copy a semiology already described, clinical seizure or subclinical discharge; Enter adds it and keeps the focus in the field.

Each seizure has its row:

- date and time, vigilance, type, habitual or not; ☆ / ★ marks it **representative**: the summary uses the marked seizures, otherwise all of them;
- its **free-text reading**: semiology (it can be interpreted without marking the signs) and ictal EEG; a seizure can be electrographic without semiology, or clinical without a recording;
- in scalp EEG, three **10-20 maps**: onset (onset, early, late), seizure body, postictal slowing — a click on an electrode raises it one step, a right-click clears it;
- its recording (attached, to attach, or none) and its screenshots; [[Semiology…]] opens the seizure screen; [[⋯]]: attach or detach a recording, copy the semiology of another seizure, delete.

Below: the **seizures annotated in the recordings** (onsets found in the imported files without a seizure entry: [[create the seizure]] or [[attach to …]]), then the imported **recordings** ([[＋ Recording…]]; start time correctable if the header is wrong, attach to a seizure, align a video, delete), the **videos** and the seizures' **derivatives** (source sets with [[View in 3D]], kept computations).

On a seizure screen, the **short list of seizures** sits on its own row under the tabs: one chip per seizure; 〰 = recording attached, ▶ = video, orange dot = semiology to describe, dashed outline = non-habitual seizure. [[‹]] [[›]] move to the neighbouring one; [[＋ Seizure]] adds one; [[List ›]] returns to the Seizures tab.

## Describing a seizure {#decrire-une-crise}

A seizure screen has three columns and a timeline:

![① stopwatch; ② side of the next sign; ③ search and sign palette; ⑤ 3D view; ⑥ right-hand panel; ⑦ timeline.](shot:crise-workspace-annot)

### The stopwatch {#le-chrono}

<kbd>Space</kbd> starts the stopwatch at the first sign (t = 0), pauses and resumes it with the video. Each clicked sign takes the stopwatch time, rounded to the half second. The stopwatch also follows the timeline cursor: to place a sign at a given moment, set the cursor first. There are no more “Sequence” or “Manual” modes nor a “Sequence” list: the timeline shows the sequence, and corrects it.

t = 0 is always the **first event**, first clinical sign or electrical onset. A right click on the recording shown next to the views, [[EEG seizure onset here]], sets the EEG onset: the stopwatch and the timeline move to it; if the EEG starts before the first sign, the signs shift accordingly, and the real time of each stays recorded. Typing the EEG onset in the stopwatch moves its line on the recording. Once the seizure is aligned on the recording, a vertical cursor follows the seizure time on it — stopwatch, timeline, video, playback — and the page turns when it leaves it; clicking the recording moves the stopwatch, timeline and video there. Next to the views, the recording shows 10 s per page. Neglect signs (hemineglect, gaze orientation, limb under-use) are found by typing “neglect”.

### Adding a sign

- Type a few letters in the search box ("fear", "automat", "version"), then <kbd>Enter</kbd>. The vocabulary follows the ILAE glossary; common synonyms are recognised.
- Or click a chip in the palette, sorted by category (auras, cognitive and emotional signs, motor signs, automatisms, autonomic signs, postictal signs).
- The **side** is set beforehand (keys <kbd>1</kbd> left, <kbd>2</kbd> right, <kbd>3</kbd> bilateral, <kbd>4</kbd> unknown, or the [[Left]] [[Right]] [[Bilat.]] [[?]] buttons) or afterwards, on the timeline (right-click). For signs that have one, a **topography** is offered (face, upper limb…).

!!! astuce
    As soon as you type a letter, the cursor jumps to the search box: no need to click it.

### With the video inside EpiScope

[[Video +]] links a video from the gallery (or imports one). It is shown to the left of the 3D view and drives the stopwatch: clicking the picture pauses it, you choose the sign, and it is time-stamped at the video time; <kbd>Space</kbd> resumes; [[⟲ 0]] sets t = 0 at the displayed frame. The timeline and the arrow keys move the video. If a video aligned on the recordings’ clock covers the seizure onset, it is found automatically, already positioned at the onset (see [Video and recording](#video-et-trace)).

### Correcting the sequence {#corriger-la-sequence}

The timeline at the bottom works like a video editor:

- **drag the middle** of a bar to move it, **drag an edge** to change the start or end (0.1 s steps, snapping to the playhead and to other signs; <kbd>Alt</kbd> to disable snapping);
- **right-click** a sign: side, topography, certainty, duplicate, delete;
- **double-click**: all its parameters;
- <kbd>Delete</kbd>: remove the selected sign; [[⋯]] next to the stopwatch: shift all times, clear all signs.

The **EEG onset / end** fields at the top left place the electrical onset relative to the first clinical sign (negative if the EEG precedes the clinical onset): clinical latency is part of the reasoning.

![The timeline: each sign is a bar you can move or stretch.](shot:crise-frise)

## Reading the result {#lire-le-resultat}

[[▶ Play]] (or <kbd>Shift</kbd>+<kbd>Space</kbd>) replays the seizure: regions light up as they become plausible, the network is drawn between them. The <kbd>←</kbd> <kbd>→</kbd> keys step by half a second.

The right-hand panel has five tabs:

| Tab | What it shows |
|---|---|
| [[Visual analysis]] | The onset of **this** seizure on the 10-20 electrodes (click: onset → early → late → none; right-click: remove) and the description of the seizure's ictal EEG. |
| [[Quantifications]] | The seizure recording — attached, to attach (when it covers the seizure time), to choose among the investigation's recordings or to import — and the methods useful during the ictal period (on scalp EEG: the seizure-onset source), with the kept computations. [[Open alongside]] opens the recording **next to the 3D view**, with its settings (montage, page, amplitude, filters): beside the views or on a low screen, only the page and the amplitude stay on the recording's row, the rest under [[⚙ Settings]]; its method panel comes into the tab. The recording follows the timeline cursor; [[⤢]] makes it full size, [[⇲]] or <kbd>Esc</kbd> puts it back alongside. The [[Recording]] button of the bar does the same. |
| [[Network at t]] | Regions plausibly active at the displayed time, with their score (0 to 1) and the sign that supports them (*direct evidence*, *relay*, *propagation*). |
| [[Origin]] | Regions the seizure may have started from, ranked, with lateralisation (left / right bar) and network hypotheses H1 to H4. A region with no sign of its own is flagged "silent?". |
| [[Targets]] | Regions to sample if an SEEG is considered: origin candidates, early symptomatogenic zones, relays. |

The semiological model settings and the patient connectome are in the [[⋯]] menu › *Settings* › [[Semiological model…]].

![The Origin tab: candidate regions, lateralisation, network hypotheses.](shot:crise-origine)

!!! attention
    Scores measure a region's **compatibility** with the entered sequence, based on the literature. They are not probabilities of being the epileptogenic zone. See [The semiology → regions model](@m-semiologie).

The short list of seizures, at the top of the screen, moves to another seizure.

## Interictal EEG {#lintercritique}

The [[Interictal]] tab is the **list of the periods read**. At the top, the **foci**: [[＋ focus]] creates one — spikes or slow waves, a name (“left temporal spikes”), a colour; a focus is followed from one period to the next. [[＋ Period…]] adds a period: its **start and end** (day alone, or day and time; a night runs from one day to the next), its vigilance, the treatment status and, if it is read on a recording, the range of that recording ([[＋ Range of a recording…]]).

Each period has its row: ☆ / ★ (representative: the summary uses the marked periods, otherwise all), its dates, its recording, its **free-text reading** and, per focus, a **10-20 map** ([[＋ 10-20 map]] › the focus; a click on an electrode: + → ++ → +++, right-click: clear). A period entered without a recording that an imported recording covers offers [[⇢ link to recording]]: it becomes a range of that recording and shows as a single row. [[＋ screenshot]] links a screenshot to it.

Below: the **recordings** ([[＋ Recording…]]), the interictal **screenshots** (<kbd>Ctrl</kbd>+<kbd>V</kbd>) and the **derivatives**: spike source sets ([[View in 3D]]), kept computations, analyses of the recordings (a click opens the recording).

The **interictal report** (background rhythm, abnormalities, activation procedures, summary 10-20 maps during wakefulness and sleep) is in the [[Summary]] tab.

## Scalp EEG {#leeg-de-scalp}

The **recordings** themselves (EDF, EDF+, BDF, BrainVision, Brainquick or Micromed exports) are imported from the [[Seizures]] or [[Interictal]] tab ([[＋ Recording…]]), or from a seizure's [[Quantifications]] tab. A seizure of the record whose time falls within the recording is linked to it automatically. A recording opens from its row in these tabs, next to the 3D view from a seizure, or from its interictal period. The title of a recording (in the viewer) or [[⋯]] › [[Recording information…]] opens its information: editable title, nature, vigilance and notes; start and end time, duration, blocks and gaps, channels, files and reading warnings.

Under each recording appear its post-processing results: spikes and clusters, hypnogram, source imaging, page captures.

!!! bref
    An imported recording is stored under a **BIDS name** based on the patient's code (`sub-HFAR0007_ses-scalp1_task-seizure_run-01_eeg.edf`) and gets a **neutral title** (“Seizure · 02/06/2021 23:30 · run 01”): the original file name, which often contains the patient's name, is kept nowhere. The title can be changed if needed ([[⋯]] on the card › *Rename…*).

![A recording card: linked seizures, detected spikes, sleep, sources.](shot:phase1-analyses)

### Reviewing a recording {#relire-un-trace}

[[Review]] opens the full-screen viewer:

- montage (monopolar, double banana, transverse, average reference, Laplacian), page of 2 to 60 s, gain (<kbd>Ctrl</kbd>+wheel), high-pass, low-pass and notch filters;
- EEG polarity convention: **negative up** (a negative deflection goes up, as in acquisition software);
- <kbd>←</kbd> <kbd>→</kbd>: previous or next page (<kbd>Shift</kbd>: one second); drag to scroll;
- right-click: mark seizure onset or end, place a marker; [[Markers ▾]] lists them to jump there;
- **wall-clock time**: the axis and the cursor show the acquisition computer's time (with the date after midnight); [[Clock]] | [[t]] switches to the time since the start of the recording.

The **timeline** at the bottom shows the whole recording, with the time ruler, the activity, the seizures (red bands, clickable), the gaps of a discontinuous EDF (hatched, with their duration) and the displayed page (yellow frame). Click or drag to go there; the **wheel** zooms around the pointer; [[⤢ whole recording]] or a double-click returns to the whole recording. The *seizure* menu at the top jumps to a seizure; the timeline keeps the overview.

!!! attention
    A **discontinuous** recording (EDF+D: pauses, gaps) is displayed block after block, without the holes; the wall-clock time takes the gaps into account. Every marker is also stored at its wall-clock time, which keeps it in place even if the way the file is read changes.

### Video and recording {#video-et-trace}

A gallery video can be **aligned** on the recordings’ clock: its start time is known, and each instant of the video corresponds to a time in the recording. Several videos can cover the same recording (several cameras, split files).

- **On import**: if the file name contains the start date and time (`…20210602_223543…`), the video is aligned straight away.
- **“Video time” window** (gallery: [[video time…]]; viewer: ⚙ on the video panel): the start time (`2021-06-02 22:03:43`, or just `22:03:43` with the recording's date), the linked recording, and **synchronisation points** — the same event found in the video and in the recording (movement artefact, clinical onset). One point corrects the offset; two or more distant points also correct the drift of the camera clock. The window shows the difference of each point and where each seizure falls: “Seizure 1 (22:05:00) → video at 1:17”, or “… before the start of the video”.
- **In the viewer**: [[▶ Video]] opens a panel (moved by its title bar, resized by its corner) that shows the video covering the cursor and follows it as you navigate; during playback, the recording follows the video. Outside any video, the panel shows “No aligned video at …”. [[📍 point]] adds a synchronisation point: put the video and the recording cursor on the same event, then click.
- Aligned videos appear as **blue bands** on the recording's timeline.

Example: recording started at 19:30, video started at 22:03:43, seizure marked at 22:01 in the recording: the window reports that the seizure is 2 min 43 s before the start of the video, and the panel shows “No aligned video at 22:01:00”.

![The recording viewer.](shot:eeg-viewer)

### Spikes and source imaging {#pointes-et-imagerie-de-source}

{refs: spikenet janca sloreta lcmv}

In the viewer, **Quantification** panel › [[Spikes → source]]:

1. **Detect**: SpikeNet (a network trained on thousands of EEGs annotated by experts) scans the recording; the threshold is adjustable (0.5 = the majority of experts).
2. **Review the clusters**: spikes are grouped by topography, each cluster with its averaged spike and its map. Merge, split, or delete an artefact cluster.
3. **Edit**: remove a wrongly detected spike (<kbd>Delete</kbd> or right-click), add a missed one (right-click › *Add a spike here*). Manual additions are marked ◆ and can be browsed separately. Without automatic detection, right-click › *Mark a spike here (manual averaging)*: the marked spikes form a cluster, averaged and localised like the others. On the trace, each spike of a selected cluster is surrounded by a 350 ms coloured band, with a thin line at the spike instant; the averaged spike (butterfly view) is drawn at the same time scale as the trace, so the graphoelement keeps its shape.
4. **Find the source**: sLORETA, equivalent dipole and LCMV beamformer, on the patient's anatomy if available (BEM head model), otherwise on the template.

**SpikeNet2** (Li et al., NEJM AI 2025), trained on more than 17,000 EEGs with hard-negative mining, can replace SpikeNet in [[Settings]] › detector. Its weights are not shipped with EpiScope: the BDSP (bdsp.io) distributes them under a restricted licence to credentialed users. A user who holds them adds them once with [[Add the SpikeNet2 weights…]] (or Patients › [[Settings]] › Added models) by choosing the authors' checkpoint (`new_weights.ckpt`, about 370 MB): EpiScope reads the network, checks it and stores it in the library (`models` folder, about 120 MB), never in a patient record or an export. Each detection records the fingerprint of the weights used. Computation is slower than SpikeNet (a few minutes per hour of EEG on a recent computer); the patient-specific filter remains specific to SpikeNet.

The [[Seizure onset → source]] tab does the same for the seizure-onset window (dominant frequency, components).

![Spikes → source: spike clusters, averaged spike, topography and source.](shot:spikes-esi)

### Sleep {#le-sommeil}

{refs: yasa}

The [[Sleep]] tab offers an automatic **hypnogram** (wake, N1, N2, N3, REM sleep) using YASA. The [[review and correct, epoch by epoch]] box steps through the recording in 30 s epochs: the <kbd>W</kbd> <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>R</kbd> keys score the epoch and move to the next one. Corrected epochs are marked in orange.

![The hypnogram, with seizures and spikes through the night.](shot:sleep)

## Phase 1 summary {#la-synthese-de-la-phase-1}

The [[Summary]] tab starts with two columns:

- **on the left, interictal activity**: one card **per focus**, with its map during wakefulness and sleep, and an “all foci” head (one colour per focus), built from the representative periods (★), otherwise from all — the line above says which; then the periods in order of the stay, and the report: background rhythm and abnormalities (standard sentences [[sentences ▾]]; [[propose ▾]] offers one sentence per focus or the text of a representative period, nothing is written without your choice), activation procedures (photic stimulation, hyperventilation, others);
- **on the right, the seizures**: one card **per type** (number of seizures, vigilance, maps of the onset, the seizure body and postictal slowing), from the representative seizures, otherwise from all; then the seizures in chronological order. Then the **ictal** and **postictal** EEG ([[propose ▾]]: one sentence per type or the text of a representative seizure) and the recorded events. The older report 10-20 maps are no longer shown: the staff meeting and the reports read the maps of the representative foci and seizures. When a seizure is given a type already in use, its empty maps take those of the first seizure of that type and its empty texts read “Same as seizure of …”. A capture is marked representative with its ☆ / ★, in the Interictal or Seizures tab as in its window; it only counts for this exploration.

Below, the tab brings all seizures together: lateralisation and candidate origin regions **by consensus** (habitual seizures count double), a sign-by-sign comparison table, recurrent hypotheses, and a 3D view of the candidate regions and networks.

![The summary: seizure consensus and sign-by-sign comparison.](shot:phase1-synthese)

??? plus
    **Several scalp explorations?** [[+]] › *Scalp video-EEG* adds one; each has its own seizures, EEG and summary. **ILAE classification**: derived from the sequence (focal motor or non-motor onset, awareness, bilateral evolution) and remains editable.
