# Kaleb3DWork 0.4.2 · Windows 11 family pilot

[Family ZIP](../release/Kaleb3DWork-Windows-0.4.2.zip) · [Installer](../release/Kaleb3DWork-Setup-0.4.2-x64.exe) · [Start here](../output/previous/0.4.2/Start%20Here.txt) · [Photo gallery](../output/previous/0.4.2/verification/real-photos.html) · [Study](RealPhotos.md) · [Previous release](Verification-0.4.0.md)

Built on 28 December 2026. The Windows 11 x64 installer is unsigned. The desktop tests ran with the packaged Windows application archive in Electron on macOS. The local image tests used the Mac CPU runtime, and the slicer was Flash Studio for macOS. Windows startup, Windows account encryption, graphics drivers, printer connection and physical prints remain untested.

## Verification results

| Check | Result |
| --- | --- |
| Code | [Type check](../output/previous/0.4.2/verification/typecheck.log) and [127 tests](../output/previous/0.4.2/verification/unit.log) passed. [Dependency audit](../output/previous/0.4.2/verification/audit.log) reported no known vulnerabilities at test time. |
| Adversarial QA | [Findings and resolutions](AdversarialQA.md) cover the original failures, valid illustration recovery, [seven data and offline tests](../output/previous/0.4.2/recovery/result.json), [capture stress](../output/previous/0.4.2/scan-stress/result.json), [simulated visual advice](../output/previous/0.4.2/verification/scan-review.json) and [eleven repeat builds](../output/previous/0.4.2/verification/scan-parity.json). |
| Desktop | [30 QA Buddy checks](../output/previous/0.4.2/qabuddy/results.json) and [15 Playwright workflows](../output/previous/0.4.2/playwright/results.json) passed with isolated profiles. See [runner setup](qabuddy.md). |
| Photo workflow | [Packaged replay](../output/previous/0.4.2/real/result.json) verified preflight, one draft and two three-image reviews, actual 1562 × 944 mesh sheets, keep, undo, redo and save. The cancellation test stopped a second session after its first review. [Screenshot](../output/previous/0.4.2/real/compare-models.png) |
| Photo spin | [Duck](../output/previous/0.4.2/scan/result.json) and [practice dinosaur](../output/previous/0.4.2/spin-practice/result.json) replays passed on the packaged archive with no network requests. They exercised twelve input photos, overlays, rotation controls, save, reopen and resize. The dinosaur replay also tried a 5% bottom cut. |
| Multi-angle test | [Ten scans](PhotoSpin.md) averaged **90.7%** silhouette overlap across 132 independent test views. Seven subjects and 87 individual views exceeded 90%. [Evidence and 12 live requests](../output/previous/0.4.2/verification/scan-results.json) include single-photo wildlife comparisons and measured reference meshes for the two figurines. All requests finished within their limits. |
| Current slices | Ten scans, ten editable Savant versions and the practice scan passed the native AD5X slicing check. The [interactive guide](../release/Spin%20practice.html) and separate private study passed [offline browser checks](../output/previous/0.4.2/verification/spin-guide.log). These research projects are experimental. |
| Prior live review | [14 calls](../output/previous/0.4.2/verification/real-calls.json) with public photos, including 5 truncated responses. The test process closed. The requested credential is held separately on the development Mac in a nonsynchronizing login Keychain item. The Windows transfer is credential-free. |
| Prior studies replayed | [Three real-photo pairs](../output/previous/0.4.2/verification/real-results.json), six mesh versions, 18 distinct input and evaluation photographs. Independent mean overlap across four unseen views per object rose from 61.9% to 76.8%. See [limitations and individual outcomes](RealPhotos.md). |
| Image lab | [Drawing, rescue and editing](../output/previous/0.4.2/art/result.json) passed with recorded provider data. The [local CPU engine](../output/previous/0.4.2/native/result.json) generated and remixed a picture in about 46 and 30 seconds on this Mac, with zero network requests. Cancellation and persistence checks passed. |
| AD5X | [Nine library projects](../output/previous/0.4.2/verification/library.log), [ten prior photo workflows](../output/previous/0.4.2/verification/photo-sculpt.json) and all six earlier study projects sliced on the Mac. The 25 slices used an AD5X 0.4 mm profile. The three existing [practice exports](../output/previous/0.4.2/verification/parity.json) matched the STL bytes and decompressed 3MF members in the evaluated projects. |
| Distribution | [Installer inspection](../output/previous/0.4.2/verification/windows.json) checked the NSIS payload, inner archive, x64 executables, Electron fuses, bundled application, CPU runtime, weights and notices. [ZIP inspection](../output/previous/0.4.2/verification/transfer.json) checked every expected filename, hash and CRC. Both the [picture lab](../output/previous/0.4.2/verification/guide.log) and [real-photo guide](../output/previous/0.4.2/verification/real-guide.log) passed offline browser checks at two widths. |

## First Windows session

1. Verify the checksum and run the installer under the intended Windows account. Keep Windows protections on. The installer has no publisher signature.
2. Open a local name tag. Check WebGL rotation, save and reopen, undo and redo and local image generation. A CPU session can take several minutes.
3. Have an adult connect a limited key if needed. Open Settings, select Subquadratic, and clear **Forget this key when the app closes** only to persist it for that Windows user. After a restart, confirm status without exposing the saved value. Anyone able to use the enabled session may consume credits.
4. Try a nonpersonal photo pair. Compare shape changes and check the base, thin parts and overhangs. Verify Flash Studio detection and IFS assignment for the actual spools before slicing.
5. Inspect the first layer, supports, filament preview and time estimate. The simple KALEB tag is the shortest supplied practice project at about 19 minutes on the test profile. An adult decides whether to print.

## SHA-256

| File | Bytes | Digest |
| --- | ---: | --- |
| Kaleb3DWork-Setup-0.4.2-x64.exe | 1,715,538,623 | `defd43c8e41a16fc9354d8a0d3b2bac5b7a2c28a9f6b5c1267d510b8cc8395de` |
| Kaleb3DWork-Windows-0.4.2.zip | 1,724,699,929 | `ac87f4fc9530fbda2e0022da97b76375c4ef8a3cac0c8eae46bed4118cf1db82` |

Earlier releases are archived. Use 0.4.2 for the family pilot. The intermediate 0.4.1 QA build failed the illustration recovery test and is excluded from the release folder.
