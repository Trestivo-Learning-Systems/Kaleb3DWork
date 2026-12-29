# Kaleb3DWork 0.2.1 · Family pilot

Built 28 December 2026 for Windows 11 x64. This is an unsigned, per-user installer. The artifacts were built and inspected on macOS. The development machine ran the same packaged Electron application archive with macOS Electron, the matching Mac CPU engine and Flash Studio for macOS. Windows execution and physical printing are unverified.

[Installer](../release/Kaleb3DWork-Setup-0.2.1-x64.exe) · [Windows ZIP](../release/Kaleb3DWork-Windows-0.2.1.zip) · [First steps](../output/previous/0.2.1/Start%20Here.txt) · [Illustrated walkthrough](../output/previous/0.2.1/verification/gallery.html) · [Plan](Plan.md) · [0.1 evidence](Verification-0.1.md)

## What was verified

| Check | Evidence |
| --- | --- |
| Desktop | [15 Playwright workflows](../output/previous/0.2.1/playwright/results.json) and [30 QA Buddy checks](../output/previous/0.2.1/qabuddy/results.json) passed against the packaged app archive using isolated profiles. The [QA Buddy runner](qabuddy.md) came from the local AutomatedTestingTool checkout. |
| Application | [Type checking](../output/previous/0.2.1/verification/typecheck.log) and [83 tests](../output/previous/0.2.1/verification/unit.log) passed. The [npm audit](../output/previous/0.2.1/verification/audit.log) reported no known vulnerabilities in the audited dependency graph at test time. |
| Picture and rescue | [Recorded SubQ replies](../output/previous/0.2.1/art/result.json) exercised drawing, reopening, editing, an invalid four-piece build, an explicit repair request, adding a stand, comparing the six-view digest and recoloring an imported dinosaur. Temporary-key exit and restart used a test encryption provider. The stand view matched the six-view sheet of the supplied model. |
| Native image engine | [Real CPU inference](../output/previous/0.2.1/native/result.json) made a [teapot](../output/previous/0.2.1/native/kettle.jpg) in 31.8 seconds and [a remix](../output/previous/0.2.1/native/remixed.jpg) in 37.2 seconds. Verified cancellation, persistence, clearing and no app network calls during local generation. Speeds depend on the PC. |
| Geometry | The family toolkit independently checked exact STL geometry, hashes and color metadata. The [photo receipts](../output/previous/0.2.1/verification/photo-sculpt.json) contain 10 final cases and five earlier comparisons. Each accepted photo mesh was watertight with consistent winding and one positive body. |
| Print handoff | [Nine additional projects](../output/previous/0.2.1/verification/library.log) and all 10 final photo cases sliced with the AD5X 0.4 mm nozzle and 0.20 mm Standard profile in native Mac Flash Studio. The resulting filament IDs and colors matched each project. No G-code is supplied for printing. |
| Export parity | [Desktop export comparison](../output/previous/0.2.1/verification/parity.json) matched all three practice models to the sliced files and ZIP. The STL bytes and every decompressed 3MF member, including colors and settings, matched. Container timestamps can vary. |
| Packaging | [Windows report](../output/previous/0.2.1/verification/windows.json) checked both NSIS layers, x64 PE files, Electron fuses, bundled app, native libraries, full weights, license and notice. The [transfer report](../output/previous/0.2.1/verification/transfer.json) covers ZIP membership, CRC and byte checks. The [guide test](../output/previous/0.2.1/verification/guide.log) decoded the 12 embedded pictures offline and checked navigation and the comparison table at two widths. |

## Findings that changed the build

- The [Savant API](https://docs.subq.ai/using-the-api/faq/) accepts images and produces text. The studio turns bounded instructions into layered drawings. The [bundled SD-Turbo engine](engine-runtime.md) creates pixels locally and edits via image-to-image generation. Some runs changed the lightning bolt or missed a requested handle color. Gentle remix is the default. Keep or discard the result after comparing.
- Fifteen authorized live Savant 1.5 requests used synthetic examples. The first three plans reached the output limit. A compact format produced 12 complete responses across sculpture, illustration, editing and prompt trials. One complete proposal had three pieces separate from the submarine hull. The mesh check stopped it. A requested correction joined them. The app does not silently drop loose geometry. The release tests replayed captured replies without using the test key. Both temporary test sessions ended.
- A single-photo offline path now lets the designer preview the mask, ignore shadows, optionally fill highlights and choose depth. Changing depth previously caused invalid mesh edges on the dinosaur. Sampling at a fixed depth and scaling the resulting axis corrected this. The two-photo builder keeps a separate visual hull algorithm.
- Some revisions improved one view while losing others. Review the actual mesh before keeping a change. A base changes the outline. The biplane’s solid-body balance estimate improved from −12.2 to +34.2 mm and the submarine’s from −7.8 to +20.2 mm. Positive values put the estimated center of mass inside the support polygon. This does not establish strength, adhesion or real-world stability.
- A new key defaults to encrypted memory only. The saved-key option uses Windows account encryption. The paid-call pause, provider status and deletion controls never return key contents. Any person in a live session can use its credits. Adults should handle online requests and keep their credentials private. [SubQ terms](https://subq.ai/terms)

## Multi-angle comparison

The tests used calibrated synthetic images of a dinosaur and a biplane. These scores are silhouette overlap, measured as intersection divided by union between an orthographic projection of the exported STL and the reference mask. Front and right guided the pair-based requests. The back reverses the front axis. The top tests a separate unseen projection. No precise hidden-shape reference exists for the illustrated submarine.

| Trial | Front | Right | Back | Top |
| --- | ---: | ---: | ---: | ---: |
| Dinosaur from one angled picture | 41.1% | 37.0% | 41.3% | 27.1% |
| After a six-view revision | 62.6% | 63.2% | 62.9% | 44.8% |
| Two-picture dinosaur | 78.4% | 86.3% | 78.7% | 83.2% |
| After local fitting | 80.9% | 87.2% | 81.2% | 83.3% |
| Alternate fuller body | 80.3% | 80.6% | 80.6% | 72.1% |
| One rounded front outline | 94.7% | 83.8% | 94.6% | 70.9% |
| Two offline outlines | 91.9% | 92.8% | 91.9% | 60.0% |
| First biplane draft | 44.3% | 45.0% | 44.4% | 66.6% |
| Revised biplane before the base | 76.9% | 62.3% | 76.7% | 81.9% |

Outline scores do not measure surface detail, color, scale accuracy, internal features or the chance of a successful print. Ordinary photos add perspective and background uncertainty. Inspect six angles and slice. The lesson intentionally leaves the biplane and submarine bases as choices. The ZIP contains the versions with stands.

## Windows and family acceptance

1. Extract the ZIP, compare the setup checksum and install under the intended Windows account. Check startup without credentials, WebGL 2, display scaling and save/reopen.
2. Try local creation and remix. If needed install the [Microsoft Visual C++ x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170). Check the actual CPU speed and memory use. Try a clean reference with one object centered on white.
3. An adult can verify temporary-key expiry on exit, persistent key replacement and removal, pause and network failure handling. Live testing used SubQ. The other cloud providers used simulated calls. Actual access depends on the provider account.
4. Check Flash Studio discovery or manual selection, real launch, window preview, and IFS mapping beside the printer. Window assistance uses a previewed still image. The user controls each click. No printer commands were issued.
5. Start with the KALEB tag, estimated at 18m 45s. The four-color projects in the ZIP were estimated at 19h 0m for the biplane, 19h 4m for the submarine and 21h 28m for the dinosaur. Inspect supports, tower clearance, first layers, filament changes, material and waste with an adult before deciding whether to print.

## Release hashes

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| Kaleb3DWork-Setup-0.2.1-x64.exe | 1,715,519,630 | `51c5d7ad1e685034b00d3e3ca46b1b7471b450d503d893cfc0aca19a8dbe2c6e` |
| Kaleb3DWork-Windows-0.2.1.zip | 1,718,462,206 | `efa87ea3d600b685051c9264d736f6b071ab77121ce05fb8f147f0f7e3171e09` |

Keep the prior revision for rollback. Remove the installed version through Windows Installed apps and reinstall the prior one if needed. Preserve exported files and current project data first. Older versions cannot interpret the new sculpture forms.
