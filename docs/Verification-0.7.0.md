# Kaleb’s 3D Workbench 0.7.0 · Windows 11 x64

[Download the full ZIP](https://drive.google.com/file/d/1Dk2Tr37pggSC4-6vCaE02gAG9irfKWhx/view?usp=drivesdk) · [Installation](../README.md#install-on-windows-11) · [Samples](Samples.md) · [Printer profiles](Printers.md) · [Previous release](Verification-0.6.0.md)

Built on 28 December 2026. The installer has no Windows Authenticode signature. Verification used the Windows application archives in Electron on macOS, the Mac CPU image engine and Flash Studio Desktop 1.7.26 for Mac. No job was sent to a printer.

## What changed

- **Printer profiles** support rectangular or round beds, nozzle sizes, spool notes, fit warnings and a slicer choice. Custom profiles export portable 3MFs. Select the machine, plate and material in the slicer.
- **Tops & arena** includes 62 spinning-top parts and nine KJ arena pieces. Edit a copy, tune the outer band on six rings, change wall or mech height, count pieces and optionally ask SubQ for a six-view review. The ring tool changes the outside 15% of the radius around the measured axis.
- **AD5X samples** use one spool per part, four walls and 40% gyroid. The 204 mm center bowl leaves an 8 mm margin on each side of the bed before the brim. The matching floor tiles keep the original 0.26 mm radial gap. Collision checks passed for the 13-piece and 17-piece digital assemblies. These checks cannot establish reliable fit, balance or durability. Test the wide-drive gear seat and catches before making a full set.
- The [Drive collection](https://drive.google.com/drive/folders/1iBH4NaD1UzzkZmyMnMOIZi8u8WlNmJnE) holds the five lessons and 93 editable AD5X projects, including 22 tuning examples. The GitHub release contains the application update, signed manifest and separate source-build sample assets. Videos, private files and original third-party models are excluded.

## Drawing recovery

Two short prompts exercised the old and new drawing clients with Savant 1.5. The battle top originally reached the 15,500-token limit with no drawing. The revised request used 138 tokens in 2.9 seconds and produced 59 editable layers. The new general drawing request for a beagle with a misspelled breed used 2,142 tokens in 14.4 seconds and produced 27 editable layers. The earlier beagle request finished on the provider side after 75.9 seconds, but the old client could not use the reply. The exact validation failure was not recorded. These are individual development runs. Provider output and timing vary.

[SubQ’s token limits](https://docs.subq.ai/endpoints/chat-completions-api/) include reasoning. The general drawing path asks for fewer shapes and allows up to 24,000 tokens. Quick top design requests six style fields with a 2,400-token cap. The app distinguishes missing credentials, authentication errors, rate limits, network failures, incomplete answers and unreadable shapes. The user can stop, reuse the prompt and choose a local alternative. Requests can still incur charges when stopped.

The packaged application replayed the validated drawings with a simulated transport. Tests checked a missing answer, an authentication failure, free sketch takeover, a delayed reply, immediate editing, cancellation, transfer to the local generator and the beagle’s handoff to the 3D draft screen. These image tests establish drawing behavior only.

## Windows installation and updates

The [0.6.0 Windows check](Kaleb3DWork-0.6.0-release-notes.md#windows-11-installation-check) confirmed all-users installation on one Windows 11 PC. Interactive setup worked. One silent attempt returned code 2 for an unknown reason. During installation the first window can appear idle while an elevated window unpacks the library. Leave both open during progress. The offline image engine needed the Microsoft Visual C++ x64 runtime on that PC. Workbench now allows up to 15 minutes for the CPU render.

The [updater](Updates.md) retains the app ID, executable name, account data path and shared library. The 156,428,803-byte update includes the samples. It verifies the installed media before updating. Both Windows executables contain the new product name. Tests reopened a 0.6.0 project and spool note using the new core archive and started a separate empty profile. Shared and user-only library checks passed. The compact application played a retained video and recovered preferences.

An interactive Windows 0.6.0 to 0.7.0 upgrade, administrator approval, shortcut migration, second-account access, Windows key encryption, physical printing and printer communication still need confirmation on the target system.

## Video lessons

Use **Videos** from Studio. Five narrated lessons run for 7 minutes 20 seconds in total. Pause a lesson, choose a step to replay it, close the player to practice and reopen it in the same session to continue. The [MP4s on Drive](https://drive.google.com/drive/folders/18mKPRAE1pbpVJuTE-UPB7FgfV3HYxvsH) are also in the family ZIP. The installer contains five WebM videos and twelve original practice pictures. Try **Photo → Dino spin** to work through the third lesson.

The lessons use actual studio screen captures, recorded model rotations, Kokoro narration, a Remotion timeline and FFmpeg finishing. The camera moves, teaching pointer and captions are editorial overlays. The first four demonstrations use local mode. Lesson five replays four saved answers with an isolated provider stub. The tutorial and 3D regression tests reused saved replies. The separate drawing checks above made live calls.

### SubQ to Flash Studio

The [4-minute submarine lesson](https://drive.google.com/file/d/1eEmmUu2wT6A43h27waNorfwbsCL3aLXK/view?usp=drivesdk) has six chapters and 31 replayable steps. The [submarine guide](Tutorials.md#try-the-submarine) includes all four prompts. The optional six-view consultation is explained on screen. The lesson demonstrates the actual repair request and a local display base. It stops at the slicer preview.

The macOS recording adapter launched Flash Studio Desktop 1.7.26 in an isolated profile with the exported project. The first import lost the support setting. The corrected project explicitly names the four process overrides. Flash Studio kept **Enable support** and showed tree supports after **Slice plate**. This particular preview estimated 19 hours 5 minutes. Verify actual printer settings and materials before using any estimate. The handoff comparison checks every uncompressed file in the corrected native import against the packaged replay and practice project.

## Verification results

| Check | Result |
| --- | --- |
| Code | Type check and 211 tests passed. Dependency audit reported no known vulnerabilities at test time. |
| Adversarial QA | [Findings and resolutions](AdversarialQA.md) cover the original failures, valid illustration recovery, seven data and offline tests, capture stress, simulated visual advice and eleven archived repeat builds. |
| Tutorial media | Full decode and caption checks passed on the five 1600 × 900 lessons. Each MP4 measured between −16.12 and −16.01 LUFS. Offline transcription of all five WebM tracks matched all 921 scripted words after normalization. |
| Player | Packaged playback passed with no network attempts. The player decoded audio and video, restarted, reached the end and recovered from a missing asset. The keyboard test checked all 31 steps at 950 × 608 and resumed on the last one. The practice exercise opened twelve pictures, rebuilt at 95 mm and could be undone. |
| Profiles and samples | Six profile workflows, five sample workflows, nine model-editor checks and three edited-model slices passed. All 71 sample meshes and 22 additional versions passed STL export, 3MF creation and native AD5X slicing. |
| Desktop | 36 QA Buddy checks and 15 Playwright workflows passed with isolated profiles. See [runner setup](qabuddy.md). |
| Photo workflow | Packaged replay verified preflight, one draft and two three-image reviews, actual 1562 × 944 mesh sheets, keep, undo, redo and save. The cancellation test stopped a second session after its first review. |
| Photo spin | Duck and practice dinosaur replays passed on the packaged archive with no network requests. They exercised twelve input photos, overlays, rotation controls, save, reopen and resize. The dinosaur replay also tried a 5% bottom cut. |
| Previous multi-angle study | [Ten scans](PhotoSpin.md) averaged **90.7%** silhouette overlap across 132 independent test views. Seven subjects and 87 individual views exceeded 90%. Evidence and 12 live requests include single-photo wildlife comparisons and measured reference meshes for the two figurines. All requests finished within their limits. |
| Prior scan slices verified | Ten scans, ten editable Savant versions and the practice scan passed the native AD5X slicing check. The [interactive exercise](PhotoSpin.md) and separate private study passed offline browser checks. These research projects are experimental. |
| Prior live review | 14 calls with public photos, including 5 truncated responses. The test process closed. The requested credential is held separately on the development Mac in a nonsynchronizing login Keychain item. The Windows transfer is credential-free. |
| Prior studies replayed | Three real-photo pairs, six mesh versions, 18 distinct input and evaluation photographs. Independent mean overlap across four unseen views per object rose from 61.9% to 76.8%. See [limitations and individual outcomes](RealPhotos.md). |
| Image lab | Drawing, rescue and editing passed with recorded provider data. The local CPU engine generated and remixed a picture in about 48 and 36 seconds on this Mac, with zero network requests. Cancellation and persistence checks passed. |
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
| Kaleb3DWork-Setup-0.7.0-x64.exe | 1,880,751,639 | `02aca8e4b784e57ee4f89fa345e3374ff146800280cbe7805600c37c5f506546` |
| Kaleb3DWork-Windows-0.7.0.zip | 1,946,841,021 | `ac1b13319b3aac93cdb661350718226bb6b066aacf56c59a8a985b7698aa9a4d` |
| Kaleb3DWork-Update-0.7.0-x64.exe | 156,428,803 | `27a95a8aba6da5f42551ce5e6410a0ba172d3ee5ca900d4531f7dc3df906f23a` |
| Workbench-AD5X-Models-0.7.0.zip | 24,884,798 | `7666ef07c581476bbe55e01daf2a6c5aaeeeceb5c4d8facfd487845923724e9b` |
| Workbench-Samples-0.7.0.zip | 33,061,930 | `b349e46c5879d675615c052d8443cd7880e100ab860deb61af71db3c3dd496d0` |
