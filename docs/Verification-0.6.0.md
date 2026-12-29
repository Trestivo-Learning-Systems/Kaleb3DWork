# Kaleb3DWork 0.6.0 · Windows 11 family pilot

[Download the full ZIP](https://drive.google.com/file/d/1JWnyWJvQYfNJf-lcwaU94-FF2p8XO421/view?usp=drivesdk) · [Installation](../README.md#install-on-windows-11) · [Tutorials](Tutorials.md) · [Photo study](RealPhotos.md) · [Release history](Verification-0.5.1.md)

Built on 28 December 2026. The Windows 11 x64 installer is unsigned. The desktop tests ran with the packaged Windows application archive in Electron on macOS. The local image tests used the Mac CPU runtime, and the slicer was Flash Studio for macOS. Windows startup, Windows account encryption, graphics drivers, printer connection and physical prints remain untested.

## Downloaded models and updates

[Marketplace guide](Marketplace.md) · [Update guide](Updates.md)

The full setup offers current-account and all-users installation. The compact GitHub updater retains the offline library and checks a signed manifest before installing. Windows setup and elevation are untested. Keep the full family setup for the initial installation or repair. The new SubQ model-edit request was tested with simulated responses. Private marketplace models stayed local.

The compact updater measured 123,885,366 bytes. Its application assets matched the full package except for intentionally excluded videos. Retention checks exercised separate private and shared library layouts and played an offline video in the compact application. The checks ran in Electron on macOS.

## Video lessons

Use **Videos** from Studio. Five narrated lessons run for 7 minutes 20 seconds in total. Pause a lesson, choose a step to replay it, close the player to practice and reopen it in the same session to continue. The [MP4s on Drive](https://drive.google.com/drive/folders/18mKPRAE1pbpVJuTE-UPB7FgfV3HYxvsH) are also in the family ZIP. The installer contains five WebM videos and twelve original practice pictures. Try **Photo → Dino spin** to work through the third lesson.

The lessons use actual studio screen captures, recorded model rotations, Kokoro narration, a Remotion timeline and FFmpeg finishing. The camera moves, teaching pointer and captions are editorial overlays. The first four demonstrations use local mode. Lesson five replays four saved answers with an isolated provider stub. This update used prior Subquadratic results for regression testing and made no new paid calls.

### SubQ to Flash Studio

The [4-minute submarine lesson](https://drive.google.com/file/d/1eEmmUu2wT6A43h27waNorfwbsCL3aLXK/view?usp=drivesdk) has six chapters and 31 replayable steps. The [submarine guide](Tutorials.md#try-the-submarine) includes all four prompts. The optional six-view consultation is explained on screen. The lesson demonstrates the actual repair request and a local display base. It stops at the slicer preview.

The macOS recording adapter launched Flash Studio Desktop 1.7.26 in an isolated profile with the exported project. The first import lost the support setting. The corrected project explicitly names the four process overrides. Flash Studio kept **Enable support** and showed tree supports after **Slice plate**. This particular preview estimated 19 hours 5 minutes. Verify actual printer settings and materials before using any estimate. The handoff comparison checks every uncompressed file in the corrected native import against the packaged replay and practice project.

## Verification results

| Check | Result |
| --- | --- |
| Code | Type check and 169 tests passed. Dependency audit reported no known vulnerabilities at test time. |
| Adversarial QA | [Findings and resolutions](AdversarialQA.md) cover the original failures, valid illustration recovery, seven data and offline tests, capture stress, simulated visual advice and eleven archived repeat builds. |
| Tutorial media | Full decode and caption checks passed on the five 1600 × 900 lessons. Each MP4 measured between −16.12 and −16.01 LUFS. Offline transcription of all five WebM tracks matched all 921 scripted words after normalization. |
| Player | Packaged playback passed with no network attempts. The player decoded audio and video, restarted, reached the end and recovered from a missing asset. The keyboard test checked all 31 steps at 950 × 608 and resumed on the last one. The practice exercise opened twelve pictures, rebuilt at 95 mm and could be undone. |
| Desktop | 36 QA Buddy checks and 15 Playwright workflows passed with isolated profiles. See [runner setup](qabuddy.md). |
| Photo workflow | Packaged replay verified preflight, one draft and two three-image reviews, actual 1562 × 944 mesh sheets, keep, undo, redo and save. The cancellation test stopped a second session after its first review. |
| Photo spin | Duck and practice dinosaur replays passed on the packaged archive with no network requests. They exercised twelve input photos, overlays, rotation controls, save, reopen and resize. The dinosaur replay also tried a 5% bottom cut. |
| Previous multi-angle study | [Ten scans](PhotoSpin.md) averaged **90.7%** silhouette overlap across 132 independent test views. Seven subjects and 87 individual views exceeded 90%. Evidence and 12 live requests include single-photo wildlife comparisons and measured reference meshes for the two figurines. All requests finished within their limits. |
| Prior scan slices verified | Ten scans, ten editable Savant versions and the practice scan passed the native AD5X slicing check. The [interactive exercise](PhotoSpin.md) and separate private study passed offline browser checks. These research projects are experimental. |
| Prior live review | 14 calls with public photos, including 5 truncated responses. The test process closed. The requested credential is held separately on the development Mac in a nonsynchronizing login Keychain item. The Windows transfer is credential-free. |
| Prior studies replayed | Three real-photo pairs, six mesh versions, 18 distinct input and evaluation photographs. Independent mean overlap across four unseen views per object rose from 61.9% to 76.8%. See [limitations and individual outcomes](RealPhotos.md). |
| Image lab | Drawing, rescue and editing passed with recorded provider data. The local CPU engine generated and remixed a picture in about 65 and 30 seconds on this Mac, with zero network requests. Cancellation and persistence checks passed. |
| AD5X | Nine library projects, ten prior photo workflows and all six earlier study projects sliced on the Mac. The 25 slices used an AD5X 0.4 mm profile. The three existing practice exports matched the STL bytes and decompressed 3MF members in the evaluated projects. |
| Distribution | Installer inspection checked the NSIS payload, inner archive, x64 executables, Electron fuses, bundled application, CPU runtime, weights and notices. ZIP inspection checked all 42 expected filenames, file hashes and CRCs. Both the picture lab and real-photo guide passed offline browser checks at two widths. |

## First Windows session

1. Verify the checksum and run Setup. Choose the intended Windows account or all users. For a shared installation, check a second account has its own empty projects, keys and spool notes. Keep Windows protections on. The installer has no publisher signature.
2. Listen to one video, check caption readability and try pausing and resuming. Open a local name tag. Check WebGL rotation, save and reopen, undo and redo and local image generation. A CPU session can take several minutes.
3. Have an adult connect a limited key if needed. Open Settings, select Subquadratic, and clear **Forget this key when the app closes** only to persist it for that Windows user. After a restart, confirm status without exposing the saved value. Anyone able to use the enabled session may consume credits.
4. Play **SubQ to Flash Studio** and check all six chapter buttons. Try a nonpersonal photo pair. Compare shape changes and check the base, thin parts and overhangs. Verify Flash Studio detection and IFS assignment for the actual spools before slicing.
5. Inspect the first layer, supports, filament preview and time estimate. The simple KALEB tag is the shortest supplied practice project at about 19 minutes on the test profile. An adult decides whether to print.

## SHA-256

| File | Bytes | Digest |
| --- | ---: | --- |
| Kaleb3DWork-Setup-0.6.0-x64.exe | 1,848,211,157 | `a492875c80e635b52f49ff2eed743dad506a7208fcd51d2078fcf03e952e73da` |
| Kaleb3DWork-Windows-0.6.0.zip | 1,914,300,893 | `1ef9a752f5734b44ab12c3530c044b4b68848a164ea68f53c6cb9e935c382f99` |

Earlier releases are archived. Use 0.6.0 for the family pilot. The intermediate 0.4.1 QA build failed the illustration recovery test and is excluded from the release folder.
