---
id: seeg
title: SEEG
group: path
order: 50
lead: From planning to report: implantation scheme, actual electrodes on the CT, seizures contact by contact, recordings and epileptogenicity index, stimulations, thermocoagulations.
---

# SEEG

!!! bref
    - **Where?** The **SEEG** stage of the pathway, created by an MDT decision or by [[+]] › *SEEG*.
    - **The tabs follow the order of work**: Overview (dates, timeline of recordings and seizures, as in [phase 1](20-phase1.md#vue-densemble)) · 1 Planning · 2 Localisation · 3 Interictal · 4 Seizures · 5 Analyses (ictal, then interictal) · 6 Stimulations · 7 Thermocoagulations · 8 Gallery · 9 SEEG report.
    - **Nothing is mandatory**: you may enter only the stimulations, or only the report.

## The Implantation tab {#longlet-implantation}

The [[Implantation]] tab reads from left to right, in time order. On the left, the **planned scheme**: plan it in EpiScope, import the robot's planning or a table, or [[Attach a scheme (image, PDF)…]] for a hand-drawn scheme or one made in another program; it is stored in the record under a neutral name. On the right, the **implanted scheme**: after implantation, [[Reconstruct the electrodes from the post-implantation CT…]] opens the localisation; once the electrodes are localised, the implanted scheme takes its place, with the planned / implanted deviation and the localisation versions. The table below compares the planned and implanted electrodes one by one. One 3D view at a time: opening one scheme's 3D view puts the other back in 2D.

## Planning {#planifier}

The [[Planning]] tab shows the implantation scheme in 3D and its list of electrodes. At the top, the **status of the scheme** (proposed, planned, actual) and the **coverage of the hypotheses** from the MDT meeting: each hypothesis states whether its origin zone is sampled.

- [[Propose ▾]]: EpiScope picks, among conventional trajectories (Talairach and Bancaud nomenclature, prime = left), the smallest set that samples the origins, symptomatogenic zones and relays of the hypotheses, without crossings.
- [[+ On click]]: add an electrode by clicking its target; [[+ Type ▾]]: a conventional trajectory by name. Among them, two frontal **vertical** electrodes: **BM** (entry F1, down to the gyrus rectus) and **BL** (entry F2, down to the orbitofrontal cortex). Since version 3.0, each library trajectory is defined by its tip and entry point in MNI coordinates (a set placed and corrected by hand by an epileptologist, left and right symmetrical); new ones are **FA** and **PO** (anterior and posterior mid-cingulate), **LI** (planum temporale), **O** (occipital pole), **Ib** (anterior oblique insular) and **PB** (upper cuneus towards the angular gyrus). **BM**, **Im**, **Ip** (3 × 6 spaced contacts) and **BL**, **Ia** (3 × 5) default to spaced-group models, sampling further towards the exit.
- Electrode **model** and brand (DIXI, Alcis): contacts are placed at the catalogue dimensions.
- [[Import the surgical plan…]]: once the trajectories are set by the neurosurgeon, read a ROSA export (`.ros`), a CSV (name, entry, target) or a BIDS `electrodes.tsv`. Each trajectory is matched by name to the scheme's electrode.

![Planning: the scheme in 3D, hypothesis coverage and the electrode list.](shot:seeg-planif)

## Localising the electrodes {#localiser-les-electrodes}

The [[Localisation]] tab places the **actual electrodes** on the post-implantation CT, in two steps:

1. **Post-implantation CT**: import the CT (or choose the one already imported in Record › Imaging); it is registered to the T1.
2. **Reconstruction and check**: [[Detect]] finds the metal, traces the electrodes and places the contacts at the model's dimensions; names are matched to the planned scheme. A summary at the top lists the electrodes found, missing, outside the scheme or duplicated.

Then, **one electrode at a time**: clicking an electrode aligns the slices on its axis (contacts circled and numbered on the metal, planned trajectory dotted). Correct the number of contacts, the model or the name, then [[✓]] validates it. [[+ by hand]] traces an electrode the detection missed (tip then entry on the slices).

![Localisation: the electrode list with its status, slices aligned on the selected electrode.](shot:seeg-loc)

!!! attention
    Detection is automatic: check each electrode (tip, number of contacts, model) before validating it. The CT is registered rigidly; brain shift after implantation is not corrected.

## SEEG interictal activity {#lintercritique-seeg}

The [[Interictal]] tab holds the report: acquisition, background rhythm awake and asleep, physiological activity, slow focus, pathological graphoelements by contact, and a table **per electrode** (contact locations from the patient's parcellation, recorded activity). Each section has its standard sentences ([[sentences ▾]]).

The **Contact marking** card, at the top of the tab, works like the onset contacts of a seizure: choose a category — [[Lesional rhythm]] or a spike group ([[+ spike group]]) — then click the contacts; dragging adds (or removes) every contact passed over. A **spike group** gathers contacts with synchronous spikes, with its frequency (frequent, occasional, rare), vigilance, timing (day, hour, interictal recording) and a description; [[duplicate]] creates the same group for another time, more or less frequent depending on the day or on sleep. The **interictal quantifications** of the Analyses tab (spike rate, HFOs, SpikeNet2 detection…) are listed below: open a set to see or edit its values; [[→ group]] takes its strongest contacts (at least half of the maximum). The SEEG report suggests the electrical lesional zone and the irritative zone from this marking.

In the grid, all categories are superimposed (a contact in several categories takes all their colours); *the chosen category only* colours the active category alone, and a category's eye hides it. The [[Display]] drawer › *Marked interictal* shows this marking in the 3D view and the slices: all categories superimposed, or one only. The SEEG report and the meeting's *Interictal* slide show the same view, one colour per category.

## SEEG seizures {#les-crises-seeg}

An SEEG seizure is described as in phase 1 (one seizure at a time, semiology, timeline). The [[Visual analysis]] tab, first in the right-hand panel, marks **contact by contact**:

- seizure **onset**, **early** and **late** propagation (repeated clicks on the contact chips);
- the onset pattern (low-voltage fast activity, rhythmic spikes, DC shift…) and an electrical and clinical description.

Marked contacts appear in 3D and in the slices ([[MRI slices]]; "seizure contacts" box of [[Multimodality ▾]], "regions of the seizure contacts" parcellation), and feed the concordance, the suggested report zones and the MDT meeting. [[Display ▾]] › *SEEG seizure* colours the cortex and contacts by the model's activation, by the regions of the marked contacts, or not at all.

The [[Quantifications]] tab, next to it, brings together the seizure recording (attached, to attach, to choose or to import) and the ictal-period methods (EI, cEI, PEI, h², fingerprint, EM, sources). [[Open alongside]] opens the recording next to the 3D view, with its reference, layout, page, gain and filters; the method panel comes into the tab. The seizure's kept sets are listed there: the eye shows them in the active view, an open set shows its values (editable), and a line tells how many contacts marked “onset” are among its five highest values.

![An SEEG seizure: the Visual analysis tab, onset and propagation contacts marked on the electrodes.](shot:seeg-crise)

## Analysing the recordings {#analyser-les-traces}

{refs: ei cei pei h2 grinenko david delphos}

The **SEEG recordings** (EDF, BrainVision, Brainquick and Micromed exports, BIDS iEEG) are imported from the [[Seizures]] or [[Interictal]] tab ([[＋ Recording…]]), where they are managed with the seizures or periods, the videos and the derivatives; a seizure recording is linked to its seizure (the seizure's [[Quantifications]] tab), an interictal recording carries its ranges, one per period.

Imported recordings are stored under their BIDS name (`sub-HFAR0007_ses-seeg1_task-seizure_run-01_ieeg.edf`) with a neutral title, as in phase 1.

[[open]] (Seizures and Interictal tabs) launches the viewer: page, gain, filters, displayed electrodes, wall-clock time and navigation timeline as in [phase 1](@phase1#relire-un-trace), aligned video ([Video and recording](@phase1#video-et-trace)). Two independent settings organise the channels:

- **Reference**: [[Cascade]] (pairs of neighbouring contacts on the same electrode, A’1-A’2, A’2-A’3…; a contact missing from the file is never “bridged”, the gap is shown in the gutter), [[Reference]] (the file's recording reference), [[Average]] (common average of the contacts), [[Contact ▾]] (a chosen reference contact, usually in white matter: white-matter contacts are offered first, with their region and amplitude, to pick a quiet one).
- **Layout** ([[Layout ▾]]): by electrode, or **anatomical** (one band per region, mixing the electrodes that sample the same region), grey-matter filter, layouts saved for the exploration.

The montage chosen for a recording becomes the default for the next recordings of the same SEEG; the channel → electrode correspondence is checked once for the whole exploration. Then, in the **Quantification** panel:

- **EI**, the epileptogenicity index (Bartolomei 2008): the window runs from the annotated seizure onset to its end (file markers, or right-click on the recording); the EI is computed in a few seconds and shown under the recording, contact by contact: **≥ 0.4 in red** (epileptogenic zone), 0.1 to 0.4 in orange;
- other methods in the neighbouring tabs: **cEI**, **PEI**, **h²** (connectivity), **Fingerprint** (Grinenko 2018), **EM** (epileptogenicity maps, David 2011), **Spikes · HFO** (Delphos);
- [[Save in Analyses (3D)]] turns the result into **values on the contacts**: coloured spheres in 3D, regions coloured on the parcellation, slices;
- with at least two seizures, **EImax** (or cEImax, PEImax) keeps the maximum value of each contact;
- each saved set carries a **provenance badge**: method and version, date, author, montage, analysed window (in wall-clock time), file fingerprint. It turns orange if the recording, the markers or the method have changed since; a click opens the history of the computations (see [Provenance of results](@m-seeg#provenance-des-resultats)).

![The SEEG viewer and the EI panel: energy ratio under the recording, detections, channel table.](shot:seeg-ei)

![Values on the contacts in 3D and on the slices.](shot:seeg-analyses)

The methods are described in [Methods: SEEG](@m-seeg).

## Stimulations {#stimulations}

The [[Stimulations]] tab: two 3D views and the slice of the electrode along its axis. To enter a stimulation:

1. choose the **pair** (electrode chips, or click a contact in 3D);
2. the **mode** (50 Hz train or 1 Hz pulses, usual parameters pre-filled; duration and pulse width as chips, or typed) and the **intensity**: ± buttons and the usual steps **0.5 · 1 · 2 · 3 mA** (then 4, 5); "step" switches from these steps to a fixed step (0.2, 0.5 or 1 mA), as the protocols of sensitive regions set it;
3. the **response**: none, functional, subjective (with the sign; *habitual* if so), afterdischarge, seizure;
4. [[Save]], or *then* [[→ 2 mA]] (saves and moves to the next step on the same pair) or [[→ next pair]]. The date and these buttons stay visible at the bottom of the form, without scrolling.

The protocol of the pair's region fits on one line (title, maximum intensities, [[Apply]]); a click on the line unfolds it.

Responses are shown as coloured dots on the electrodes; the log lists all stimulations.

![Stimulations: selected pair, electrode slice, colour-coded responses.](shot:seeg-stim)

## Thermocoagulations {#thermocoagulations}

The [[Thermocoagulations]] tab: quick entry ("Ia 1-3, OC 4-7" expands into contiguous pairs), or chips per electrode. Each target goes through the *planned*, *validated*, *performed* (or *rejected*) stages, with date, surgeon and a note. The reminder of each pair's stimulations and the report zones (epileptogenic in red, early propagation in orange) help not to forget a target.

![Thermocoagulations: targets by stage, volumes in 3D, stimulation results.](shot:seeg-thermo)

## The SEEG report {#le-rapport-seeg}

The [[SEEG report]] tab prepares the report:

- **Collected data**: what has been entered, with a link to what is missing;
- **Header**: monitoring dates, reason for referral, treatment, recording conditions;
- **Zones as VEP regions**: epileptogenic zone and early propagation zone, suggested from the seizure onset and propagation contacts, editable;
- **Summary and conclusion**: lesional, irritative and onset zones, EI, epileptogenic zone, functional zone, limitations; each section can be **suggested** from the data, then reviewed.

[[Generate the SEEG report]] produces the document (implantation schemes, analyses, seizures, stimulations, thermocoagulations, conclusion).

![The SEEG report: collected data, header, suggested sections.](shot:seeg-rapport)
