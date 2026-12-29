# Adversarial QA · Kaleb’s 3D Workbench 0.8.0

The release candidate ran in isolated Electron profiles on the development Mac using the application archive extracted from the Windows build. Tests used temporary synthetic files and mocked provider responses. No personal projects, real credentials, printer operations or paid requests were needed for adversarial QA.

## Photo fitting in 0.8.0

- In a fresh SubQ run, a rounded box arrived with a boolean instead of a radius. [Provider tests](../tests/sculptRepair.test.ts) cover this spelling for boxes. A true value maps to one quarter of the smallest box dimension. False maps to zero. Invalid dimensions and unrecognized properties still fail validation.
- [Review loop](../tests/reviewLoop.test.ts) checks that local mode cannot draft, upload a contact sheet or make a paid repair. A missing mask must leave the project intact. A weak view can veto an otherwise attractive adjustment.
- [Surface tests](../tests/latticeFit.test.ts) cover bounded shape changes, protected contact points and cancellation. [Angle tests](../tests/angleFit.test.ts) verify a limited camera search.
- [Saved projects](../tests/photoPersistence.test.ts) exercise resize, rotation and recovery. Invalid optional data must leave the underlying recipe usable. Supplemental pictures, solver coefficients and provider credentials stay outside the exported model.
- For a manual check, use one clear picture, a right view and a blank rear image. Leave the bad rear view out, confirm the preview and compare. Close the app, reopen the project without a key, run local refinement and export the result again.

## Design buddy and delivery in 0.7.1

- [Design buddy replay](../scripts/buddy-check.mjs) exercises a partial answer, a malformed response and a delayed request that ignores cancellation. The current project and typed change must survive. A late answer must leave the next change intact. Only explicit provider requests should use credits.
- Supported single-property Design buddy changes and direct nozzle questions in Ask mode run locally. **Find my colors** uses bundled quantization on the current picture and only adds the suggestions to the brief after **Use these colors**. Explore passes the query and retrieved source summaries to its optional online summarizer instead of serializing the current project.
- [Review-loop tests](../tests/reviewLoop.test.ts) cover full review and the optional **Save credits** limit, including failed drafts, failed repair and cancellation. Review prompts use actual mesh dimensions, estimated plate contact and balance, and rows of outline differences when registration is available. The neutral-backdrop shadow fallback requires confirmation before its outline is used for scores.
- [Picture tests](../tests/photoStyle.test.ts) exercise spelling variations, opt-outs, border noise, nozzle validation, CPU limits and a truncated response with a complete-looking but unusable design.
- [Printer tests](../scripts/printer-check.mjs) compare nozzle guidance without changing the stock 0.4 mm profile. A copied profile must keep its own settings. The printer guide and six-view review must reflect the active nozzle.
- [Player tests](../scripts/tutorials-check.mjs) mock the external browser and confirmation. They check all five fixed destinations, cancellation, invalid lesson IDs and narrow layout. Normal playback stays offline.

The previous Windows picture renderer expected three nonempty files to have zero bytes. A valid installation could fail before a render started. The runtime now checks `LICENSE.md` (11,852 bytes), `Notice.txt` (706 bytes), and `model.json` (565 bytes) against the same pinned lengths and SHA-256 hashes as the [retained update assets](../desktop/retainedAssets.ts). This corrects the file check. A successful render on the target Windows PC still needs to be observed.

## Drawing and printer checks in 0.7.0

- The old drawing alert suggested checking the key for any error. Simulated length stops, malformed replies, denied access, missing credits, timeouts and transient failures now have separate messages. Only a fixed explanation crosses the application boundary. No automatic paid retry occurs.
- [Drawing recovery](../scripts/drawing-check.mjs) simulates a delayed reply that ignores cancellation. Taking a free sketch aborts the request and allows an immediate edit. A later result cannot replace the current picture. A second test stops a pet drawing and reuses its original text in the local generator. A supplied validated illustration also exercises the step into the 3D drafting tool.
- [Profile tests](../scripts/printer-check.mjs) check invalid sizes and names, per-printer notes, recovery after corrupt data, a narrow window, deletion and portable color projects. [Sample tests](../scripts/sample-check.mjs) open and edit offline parts, export a 204 mm center, save a copy and verify six-view handoff.
- [Live comparisons](Verification.md#drawing-recovery) were separate from these isolated tests. Their success does not guarantee that a future response will complete.

## What broke and how it was retested

| Scenario | Initial behavior | 0.4.2 result |
| --- | --- | --- |
| Broken JSON in the draft checkpoint | The last good project failed to reopen. | The app falls back to the independent project database. The saved rocket reopens. |
| Draft with missing design fields | The studio could blank out on startup. | Recovery skips the invalid data and opens the last good draft. |
| Partial record in My builds | A single bad record crashed the gallery. | Other builds open. Invalid saved copies stay in the database for recovery. |
| Damaged spool field | Spool setup could crash the renderer. | Valid channels remain usable. Unexpected fields are ignored. |
| Out of storage while editing a spool | The app crashed when saving the note. | A save warning appears. Existing notes remain on disk and the app stays open. |
| Unannounced zoom change | Opposing pictures at different scales could still receive high outline scores. | The fixed-camera check catches the 48% diameter jump and suggests crop correction. |
| Standalone illustration in the first recovery patch | A valid solid background was mistakenly treated as a photo overlay, hiding the saved illustration after restart. | Both types now reopen. The drawing replay verified editing, comparison and conversion after reload. The failed build was excluded from the family kit. |

The [first five failures](../output/previous/0.4.0/recovery/result.json) and [final recovery run](../output/recovery/result.json) include an interrupted JPEG import and the paused-provider test. The [intermediate illustration failure](../output/previous/0.4.1-qa/art/result.json) and [passing drawing replay](../output/art/result.json) are recorded separately.

## Additional checks

- The [photo import and cancellation replay](../output/scan-stress/result.json) tried a mixed valid and invalid batch, under four photos, repeated files, over 24 files, replace, reorder, remove, a 900 × 600 viewport, cancellation, immediate retry and changes to sensitivity. The retained inputs saved, reopened and rebuilt at 100 mm. On a short display the photo panel scrolls.
- A [mocked scan review](../output/verification/scan-review.json) tested the normal and truncated response paths. Before the explicit button press, no provider request occurred. The only images were the two named photos and the 1562 × 944 six-view sheet. A truncated response produced no advice and no automatic retry. The local scan remained available. Review copies are synthetic.
- [Provider tests](../tests/providerStress.test.ts) covered malformed plans, unsafe edits, response limits, rejected inputs, key echoes, bounded correction and offline use. [Recovery tests](../tests/recovery.test.ts) covered interruption during credential refresh, pausing and removing access, malformed settings and both illustration types. The app starts with paid calls paused if the settings JSON is unreadable. Saving replacements first preserves a backup.
- [Geometry stress cases](../tests/scanStress.test.ts) included a disconnected foreground, a hole, thin supports, inverted colors and changed zoom. Reversing a ring can still produce a mirrored model with strong outline scores. The app now calls out left and right in the result. Check a distinctive feature like a lifted paw.
- [Repeat builds](../output/verification/scan-parity.json) reproduced all ten research scans and the practice dinosaur. STL bytes, six-view images, camera settings, input scores and decompressed 3MF files matched. The local app replays separately checked the [duck](../output/scan/result.json) and [dinosaur](../output/spin-practice/result.json).

## Video lessons in 0.5.1

[Packaged player checks](../output/tutorials/results.json) blocked the network, switched lessons rapidly, simulated a missing video and tested seeking, restarting, closing and resuming. The transcript remained readable after a failed load and a different lesson still played. No video loaded on the studio home screen. Closing released the video URL. The dinosaur exercise left an existing rocket intact when canceled and restored it on Undo after accepting the scan. The 95% outline match compares the twelve practice input pictures only.

The first dinosaur recording lost one sentence when a speech cue used the toolkit’s reserved score filename. We renamed the cue, added a file-duration check, rerendered and checked the finished speech against every scripted word with offline transcription. An earlier MP4 had 100 ms of trailing audio padding. Trimming that padding brought the finished file within the toolkit’s timing check. [Media checks](../output/verification/tutorial-media.json) and [speech checks](../output/verification/tutorial-speech.json) identify the final files.

### Seeking by keyboard

The initial 0.5.1 player passed chapter tests. Stepping through every instruction found [a stale caption at step 18](../output/previous/0.5.1-qa/tutorials/chapters.json). The browser landed at 132.449998 seconds for a 132.45 second cue. The player now seeks 15 milliseconds inside the first 50 millisecond frame and still restarts at zero. The [packaged keyboard test](../output/tutorials/chapters.json) checked all 31 timestamps, captions, chapter selections, visible controls and final-step resume with the network disabled. The earlier build is excluded from the kit.

## Fresh Flash Studio profile

The first submarine opened with support disabled despite the saved support value. The slicer warned about floating sections. The exporter now declares its changed process fields in the 3MF. A fresh profile in Flash Studio Desktop 1.7.26 for macOS kept the support setting and showed support trees after slicing. The desktop tests check both single and multicolor exports. The [handoff comparison](../output/verification/lesson-handoff.json) ties the practice model to that import. Recheck the nozzle, supports and real IFS channels on the Windows machine.

## Remaining acceptance work

The Windows executable is unsigned. Its payload was inspected on macOS. The tests do not establish installation on the target PC, native Windows account encryption, graphics performance on Kaleb’s hardware, actual IFS slot mapping, print stability or mechanical strength. A PC test with Flash Studio and a supervised small print are still needed. See [release verification](Verification.md) and [photo study limits](PhotoSpin.md).

## 0.6.0 downloaded models and updates

A translated 3MF initially produced a height of nearly five meters for a 17 mm tube cover. The corrected affine transform reads the final three numbers as translation. This sample now measures 17 × 17 × 91.91 mm. A separate malformed fidget mesh failed the closed-edge check and was left unchanged.

Tests cover archive traversal, case collisions, encrypted and corrupt entries, oversized output claims, nesting, truncated geometry, out-of-range cuts, extra AI response fields and credential echoes. The editor never extracts scripts. The application blocks saving over an existing path and preserves the last valid preview when an edit fails. The [packaged workflow](../output/remix/remix.json) exercises a restart, a multi-object download and a ZIP inside a ZIP with an 881,862-triangle STL. [Flash Studio slicing](../output/remix/slices.json) checks the AD5X profile and logical filaments. These local downloads are excluded from distribution.

Update tests cover wrong signatures, tampering after download, malformed filenames, unexpected URLs, downgrade checks, canceled transfers, extra runtime files and missing shared media. A local retained-asset check uses an isolated profile. Windows permission prompts, switching between real Windows accounts and the actual setup process still require a Windows PC.
