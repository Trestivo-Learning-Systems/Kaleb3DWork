# Kaleb3DWork 0.3.0 · Windows 11 family pilot

[Family ZIP](../release/Kaleb3DWork-Windows-0.3.0.zip) · [Installer](../release/Kaleb3DWork-Setup-0.3.0-x64.exe) · [Start here](../output/previous/0.3.0/Start%20Here.txt) · [Photo gallery](../output/previous/0.3.0/verification/real-photos.html) · [Study](RealPhotos.md) · [Previous release](Verification-0.2.1.md)

Built on 28 December 2026. The Windows 11 x64 installer is unsigned. The desktop tests ran with the packaged Windows application archive in Electron on macOS. The local image tests used the Mac CPU runtime, and the slicer was Flash Studio for macOS. Windows startup, Windows account encryption, graphics drivers, printer connection and physical prints remain untested.

## Verification results

| Check | Result |
| --- | --- |
| Code | [Type check](../output/previous/0.3.0/verification/typecheck.log) and [102 tests](../output/previous/0.3.0/verification/unit.log) passed. [Dependency audit](../output/previous/0.3.0/verification/audit.log) reported no known vulnerabilities at test time. |
| Desktop | [30 QA Buddy checks](../output/previous/0.3.0/qabuddy/results.json) and [15 Playwright workflows](../output/previous/0.3.0/playwright/results.json) passed with isolated profiles. See [runner setup](qabuddy.md). |
| Photo workflow | [Packaged replay](../output/previous/0.3.0/real/result.json) verified preflight, one draft and two three-image reviews, actual 1562 × 944 mesh sheets, keep, undo, redo and save. The cancellation test stopped a second session after its first review. [Screenshot](../output/previous/0.3.0/real/compare-models.png) |
| Live review | [14 calls](../output/previous/0.3.0/verification/real-calls.json) with public photos, including 5 truncated responses. The test process closed. The requested credential is held separately on the development Mac in a nonsynchronizing login Keychain item. The Windows transfer is credential-free. |
| New studies | [Three real-photo pairs](../output/previous/0.3.0/verification/real-results.json), six mesh versions, 18 distinct input and evaluation photographs. Independent mean overlap across four unseen views per object rose from 61.9% to 76.8%. See [limitations and individual outcomes](RealPhotos.md). |
| Image lab | [Drawing, rescue and editing](../output/previous/0.3.0/art/result.json) passed with recorded provider data. The [local CPU engine](../output/previous/0.3.0/native/result.json) generated and remixed a picture in about 27 and 32 seconds on this Mac, with zero network requests. Cancellation and persistence checks passed. |
| AD5X | [Nine library projects](../output/previous/0.3.0/verification/library.log), [ten prior photo workflows](../output/previous/0.3.0/verification/photo-sculpt.json) and all six new study projects sliced on the Mac. The 25 slices used an AD5X 0.4 mm profile. The three existing [practice exports](../output/previous/0.3.0/verification/parity.json) matched the STL bytes and decompressed 3MF members in the evaluated projects. |
| Distribution | [Installer inspection](../output/previous/0.3.0/verification/windows.json) checked the NSIS payload, inner archive, x64 executables, Electron fuses, bundled application, CPU runtime, weights and notices. [ZIP inspection](../output/previous/0.3.0/verification/transfer.json) checked every expected filename, hash and CRC. Both the [picture lab](../output/previous/0.3.0/verification/guide.log) and [real-photo guide](../output/previous/0.3.0/verification/real-guide.log) passed offline browser checks at two widths. |

## First Windows session

1. Verify the checksum and run the installer under the intended Windows account. Keep Windows protections on. The installer has no publisher signature.
2. Open a local name tag. Check WebGL rotation, save and reopen, undo and redo and local image generation. A CPU session can take several minutes.
3. Have an adult connect a limited key if needed. Open Settings, select Subquadratic, and clear **Forget this key when the app closes** only to persist it for that Windows user. After a restart, confirm status without exposing the saved value. Anyone able to use the enabled session may consume credits.
4. Try a nonpersonal photo pair. Compare shape changes and check the base, thin parts and overhangs. Verify Flash Studio detection and IFS assignment for the actual spools before slicing.
5. Inspect the first layer, supports, filament preview and time estimate. The simple KALEB tag is the shortest supplied practice project at about 19 minutes on the test profile. An adult decides whether to print.

## SHA-256

| File | Bytes | Digest |
| --- | ---: | --- |
| Kaleb3DWork-Setup-0.3.0-x64.exe | 1,715,528,592 | `3bdae2e85f72edbc3bcdf1288d8ba90b2e35e865536c42f240dbf39a2a66196f` |
| Kaleb3DWork-Windows-0.3.0.zip | 1,722,240,107 | `e13f2059a953094f1f3f495543fddde5e77fc5c3045aa6df91c6c3ef8a884a7b` |

The prior 0.2.1 installer and ZIP remain available. Preserve project files and profile data before reverting to an earlier release.
