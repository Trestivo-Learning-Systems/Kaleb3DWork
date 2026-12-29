# Kaleb’s 3D Workbench 0.8.0 · Family pilot

**OBJ-001** A ten-year-old can open a local Windows app, try a model without an account or key, change it in his own words, inspect the result, and get as far as the filament preview with an adult. A first-use session succeeds when he can make and undo a change, explain how the design looks from two directions, save a build and identify the correct IFS channel. Observe that on the target PC before calling the pilot accepted.

## Scope and decisions

- DEC-001 · The developer authorized local decisions, construction and packaging in chat (“you are allowed tomake the decisions on the appropriate choices given what I've given you” and “You can continue this task unattended for up to 4 hours.”). Use the AiDeveloperFramework greenfield planning, verification and handoff records. No CLI approvals, publication, deployment, signing identity, print submission or changes to existing projects. New folder in AppDev, no existing repository or target branch. Stop for an expansion beyond the stated scope.
- DEC-002 · Windows 11 x64 is the first target. Electron bundles Chromium, WebGL and a small main process. React + TypeScript + Three.js allow a single codebase, a real viewport and consistent offline desktop use. Manifold WebAssembly keeps modeling local without installing Python on Kaleb’s PC. Compared with WPF and WebView2, the bundled runtime costs disk space but simplifies cross-building and testing the same renderer from this Mac. Native slicer and hardware calibration stay with Flash Studio. No login, backend, telemetry or cloud hosting.
- DEC-003 · User requested a secure test prompt and multi-angle inspection. The temporary Mac process closed after testing. At the owner’s request, a separate verified entry stays in the local Mac login Keychain. Installed keys use Windows user encryption and can be replaced or removed without being displayed. Do not package personal designs or keys. Use synthetic examples and public object-only photographs for provider tests. Provider usage may be billed. No automatic provider switching.
- DEC-004 · Computer assistance is limited to launching Flash Studio with a local project, a pinnable guide and opt-in help with a previewed Flash Studio window. Preserve the human decision to slice and print. AI may propose bounded parameters only. The app cannot take general command of the PC.
- DEC-005 · A deliberately small modeling language provides predictable units, editable projects, and geometry checks. Implement the existing library's relevant math and checks locally. No promise of photogrammetry, freeform CAD, file repair, perfect prints or universal text-to-mesh.

- DEC-006 · The user requested QA Buddy during development. Use the local QA Buddy Electron runner from AutomatedTestingTool in isolated temporary profiles. Keep the existing dashboard, projects, accounts and server configuration intact. Record its checks and the independent Playwright run on the packaged app archive.
- DEC-007 · Start with a picture. Offer local concept rendering, file import, optional OpenAI photo generation, a SubQ design request with image consent, and an explicitly chosen local raised tile. Preserve the reference for comparison. Provide a real prior SubQ castle as a free remix exercise. Use model-specific tips, measured base contact and a uniform-density balance estimate to teach design iteration.

- DEC-008 · Support any design subject within the chosen modeling tools. Preserve technical geometry checks and provider terms. Add named forms, variable curves, cross sections, symmetry, editable cuts and color groups. Separate illustration, mesh creation, inspection, native slicing and physical evidence.
- DEC-009 · Savant supplies text and structured drawing plans. Ship a CPU image generator and editor with the Windows installer. Make online prompt help optional. Give each sharing action a visible destination and allow the adult to use an encrypted session-only key.
- DEC-010 · Design for recovery. Show disconnected parts in the repair flow. Offer one-picture rounding and two-view tracing without credits. Let the child compare, undo and reopen a picture. Preserve through-holes unless the user selects filling. Offer optional improvement previews. Base checks estimate balance only.

## Delivery list

| Story / requirement | Acceptance | Task and exclusive owner | Evidence to collect |
| --- | --- | --- | --- |
| STORY-001 / REQ-001 Choose, edit and save locally | AC-001 Start without credentials, orbit, adjust, undo, reload a saved build | TASK-001 coordinator · shell, renderer, history and shared contracts | TEST-001 Electron journeys |
| STORY-002 / REQ-002 Build real models | AC-002 Connected printable geometry, finite bounds, round-trip STL, grouped 3MF and six views | TASK-002 geometry · src/geometry, geometry tests and notes. Coordinator owns viewer and inspection | TEST-002 recipe and export tests, mesh views |
| STORY-003 / REQ-003 Learn, ask and design | AC-003 Explicit web lookup with sources, offline edits, four configurable providers, bounded responses | TASK-003 intelligence · desktop/ai, AI tests and provider notes | TEST-003 mocked cases and live SubQ samples |
| STORY-004 / REQ-004 Prepare AD5X | AC-004 IFS label guide, problem flows, safe open or clear recovery if missing | TASK-004 printer · src/print, desktop/flash.ts, flash tests and AD5X notes | TEST-004 guide walkthrough and discovery tests |
| STORY-005 / REQ-005 Protect credentials and user control | AC-005 No key retrieval by UI, validated IPC, consensual image help | TASK-005 coordinator · vault, main/preload, vision, app tests | TEST-005 key and boundary checks |
| STORY-006 / REQ-006 Install on Windows | AC-006 Installer plus digest and first-run instructions | TASK-006 coordinator · build, packaging, release evidence and docs | TEST-006 archive inspection, target-PC checklist |
| STORY-007 / REQ-007 Draw and revise a picture | AC-007 One local generation, remix, cancellation and offline persistence plus consent-based SubQ edits | TASK-007 coordinator with printer owner on native runtime | TEST-007 CPU run, response replay and image checks |
| STORY-008 / REQ-008 Sculpt from references | AC-008 Single and paired images, six-view repair, local adjustment and standalone offline route | TASK-008 geometry and intelligence owners with coordinator on fitting, UI and evidence | TEST-008 measured silhouettes and mesh inspections |
| STORY-009 / REQ-009 Correct problems and share | AC-009 Alert for separated solids, show balance change, preserve verification against actual handoff files | TASK-009 coordinator | TEST-009 full submarine journey, native slicing and archive comparison |

## Verification and handoff

Team limit four including coordinator, host capacity five. Three independent component owners work to the shared src/contracts.ts, then coordinator integrates, checks and requests cross-review. Up to four hours total including testing, initial component work bounded to an hour. No new accounts, purchases or remote writes. Use local compilers and tests, public docs, package downloads and the requested SubQ probes. Prefer a small test sample and repair the common causes of failures. Stop the test session once evaluation ends. Treat prompts, labels, model JSON, web snippets and image text as data. Keep downloaded files out of the trusted code path.

Run npm run check, npm test, npm run build, npm run smoke and npm run win. Inspect the installer payload and record a checksum. Separate software QA, Windows install, native slicing and physical printing. Resolve critical defects before handoff. Uninstall via Windows Installed apps, keeping user data. Use a new revision for subsequent installers. No deployed system to roll back. Evaluate the first observed child session for confusing labels, wasted filament and repeat attempts before expanding modeling capability.

The 0.8.0 packaging and Mac evidence is recorded in [Verification](Verification.md). The remaining family acceptance session covers the target Windows machine and physical AD5X.


## 0.3.0 photo review milestone

DEC-011 · A single explicit action authorizes one bounded review session. Keep the current project until the artist chooses a result. Verify locked photo outlines, exact STL and balance locally after each proposed edit. Record photos and assumptions separately from slice results. See [the study](RealPhotos.md).

| Work | Owner | Evidence |
| --- | --- | --- |
| STORY-011 Draft, check, revise and pick a favorite | Coordinator | Application loop, camera estimation, profile fitting, undo and real-photo replay |
| STORY-012 Compare a photo with six genuine mesh views | AI integration | SubQ validator and provider tests |
| STORY-013 Test against unseen angles | Geometry | Background segmentation, independent projection and evidence gallery |
| STORY-014 Exercise the desktop workflow | Print and testing | Additional classroom photos, isolated UI replay, stop and save tests |

The next acceptance step remains supervised use of the Windows installer, Flash Studio and the actual AD5X.

## 0.4.2 multi-angle accuracy milestone

DEC-012 · Preserve the editable two-photo workflow and add a local 4–24 view capture workflow. Weight the weakest view during global shape adjustment. Judge the release on separate photos and preserve difficult cases. The 90% target refers to mean test silhouette overlap across the study. Report individual failures and independent 3D surface distances separately.

| Work | Owner | Evidence |
| --- | --- | --- |
| STORY-015 Build and improve a local volume from a complete turn | Coordinator | [Algorithm and measured results](PhotoSpin.md), optional visual advice, bottom adjustment and verified handoff |
| STORY-016 Check the animal figurines after freezing models | Geometry | Independent held-back turns and measured reference surfaces |
| STORY-017 Reduce truncated plans and test actual mesh projections | AI integration | Compact Savant prompts, new caps and independent evaluator |
| STORY-018 Check picture order, review, save and resize | Print and testing | [Packaged desktop workflow](../output/scan/result.json) and [practice replay](../output/spin-practice/result.json) |

The installer still needs supervised Windows and physical AD5X acceptance.

## Adversarial release gate

DEC-013 · Exercise damaged data, failed writes, accidental duplicate photos, zoom changes, repeated cancellations, offline provider behavior and recovery on an isolated copy before handing off the installer. Preserve healthy projects when one is unreadable. Verify valid artwork still reopens. The [test report](AdversarialQA.md) records the failures, fixes, exact release regression checks and remaining hardware work.

## 0.5.0 offline lessons

The family requested packaged tutorial videos made with the Marketing toolkit. Show real controls and use a separate demo profile. Cover a first project, the difference between asking and designing, a photo spin and a supervised printer check. Pair the dinosaur lesson with installed pictures so the activity works with just the installer. Provide a step transcript, seek controls and session-only resume. Keep the player separate from the working project and open one video at a time.

The [video checks](../output/tutorials/results.json) exercise the packaged application. The [production notes](../../Marketing/kaleb3dwork-tutorials/README.md) identify the sources, review versions and automated media checks. Human acceptance includes listening on the family PC and following one lesson with Kaleb.

## 0.5.1 submarine walkthrough

Follow one design from the first prompt to the slicer. Show a real disconnected draft, ask for a specific repair, compare six views and check a display base. Let Kaleb pause, jump chapters and try the same project offline. Match the final practice project to the filmed geometry and process settings. Test Flash Studio with a fresh profile, capture the support trees, and stop before printing. Keep the paid provider actions separate from watching the replay.

## 0.6.0 downloaded models and desktop updates

- Read supported objects from local ZIP and 3MF projects. Keep original files untouched. Edit dimensions, colors, orientation and solid features in a worker. Store editable copies per Windows user.
- Offer an explicit SubQ suggestion from six rendered views and numeric controls. Validate the reply before presenting a proposed change. Require user review.
- Write a new AD5X profile and show the Flash Studio guide. Verify local saves, a restart and a native slicer import.
- Support per-user and shared installation. Keep GitHub updates small by retaining verified offline resources. Version 0.5.1 users need one full setup. See [updates](Updates.md) and [marketplace editing](Marketplace.md).


## 0.7.0 printer profiles and model library

The owner authorized the public update, refreshed Drive installer, new display name and distribution of the family’s original tops and arena. Third-party donor meshes, original work files, credentials, videos and generated archives stay out of Git history.

- **Printer profiles** cover creation, copying, switching, validation, editing, removal, separate spool notes and oversize warnings. The built-in AD5X retains machine settings. Portable 3MFs serve other printers.
- **Samples** use independent working copies, measured joint clearances, a ring adjustment, wall and mech heights, saved part counters and an optional six-view SubQ question. Verify the STL round trip and slice each included project.
- **Windows continuity** checks application identity, retained lessons, existing preferences and installer contents. Follow the [0.6.0 Windows note](Kaleb3DWork-0.6.0-release-notes.md) for an interactive all-users upgrade and a second account check.

## Draw with SubQ follow-up

- Use a short style description for a single battle top. Workbench draws the vanes, ring, badge and tip locally. Keep a free starter, individual colors and freeform drawing available.
- Reduce the complexity of the general drawing prompt and allow room for reasoning. Preserve the text after failure. Report a limit, timeout or invalid drawing separately from rejected credentials. Cancel and release the previous request when leaving the screen.
- Keep live drawing tests separate from the offline test suite. The [Mac build helper](../scripts/macos/README.md) has a dedicated Keychain entry. Windows uses the current Windows account's key.

## 0.7.1 pictures, printing and lessons

- Keep a sketch editable when a reply stops early. Send realistic requests into a local picture preview, with a separate option to keep working on simple solids. Offer an edge warning and let the child compare the last two pictures.
- Apply supported one-step Design buddy color and size changes locally, with regular Undo. Answer a direct nozzle question from the selected printer profile in Ask mode. Keep Explore context to the search question and the retrieved excerpts when the optional helper summarizes results.
- Offer **Find my colors** as local, bundled palette quantization. Let the child decide whether to add suggested colors to the draft brief and match them to the actual spools.
- Keep the full six-view review as the default. Offer **Save credits** for one review or repair after the draft, or one request on an existing model. Provide measured mesh dimensions, estimated plate contact and balance, and localized outline differences to the reviewer. Require confirmation of the neutral-background shadow fallback before its outline can affect scores.
- Keep the 0.4 mm AD5X selected. Explain how the installed nozzle affects raised details and layer choices. Test switching and recovering saved profiles.
- Limit local picture generation on smaller CPUs. Verify the installed engine against the same pinned filenames, byte lengths and SHA-256 values used for retained update assets. Test a real render on the target Windows PC before drawing conclusions about speed.
- Keep the existing offline lesson library compatible with updates. Offer the revised Libra soundtrack on Drive and in the full ZIP.

## 0.8.0 photo refinement

- Start with a single photo or generated picture. Add right, front and rear references as available. Keep the extra two views local.
- Fit one smooth 3D surface to all confirmed outlines on the CPU. Keep the original parts editable. Verify the rebuilt solid, colors, footprint, volume and estimated balance before suggesting a change.
- Compare the same angles before and after fitting. Keep local revisions available when the PC has no API key. A saved build retains the references and fit.
- Verify cancellation, low-confidence silhouettes, disconnected parts, malformed saved data and the signed update path. Check real Windows installation, elapsed time on the NucBox and physical print results separately.
