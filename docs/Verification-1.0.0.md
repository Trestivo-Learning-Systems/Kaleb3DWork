# Kaleb’s 3D Workbench 1.0.0 for Windows 11 x64

**December 31, 2026.** This release adds face-aligned details, a six-view Design coach and an extra local fitting pass for uneven multi-view matches. [Try Design lab](DesignLab.md).

[Download the full Windows kit](https://drive.google.com/file/d/1qKPyP8OCcABquDK6T9kXJ5IjY4-UBA-C/view?usp=drivesdk) · [GitHub release](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/releases/tag/v1.0.0) · [Previous public release](Verification-0.8.0.md)

## Install and try it

If you have 0.6.0 or later, save your work and choose **Settings → Check for updates → Download update → Restart and install**. Keep the original installation scope. All-users updates need administrator approval. [Update instructions](Updates.md)

1. For the family kit, choose **Extract All**, then open **Start Here.txt**. The ZIP includes the full installer, a standalone illustrated guide, five tutorial videos and four example designs in color 3MF and fused STL. To change the original individual parts of a sculpture, start it in **Design lab**. Files opened from the kit are editable mesh copies.
2. On Windows, verify the file with `Get-FileHash -Algorithm SHA256` and compare the result with the matching value below. The executables are unsigned. Keep Windows protections on.
3. Use the full setup executable. For a shared PC, choose **All users** and have the administrator approve it. Open Workbench from the intended Windows account. Local tools work without a login. Configure optional AI services in that profile. Install Flash Studio separately.
4. Try a badge, save a copy, close the app and reopen it. Verify the nozzle and printer, inspect the 3MF in Flash Studio, check IFS assignments and inspect the sliced layers before printing. Workbench does not send a job during this test.

## Photo fit

The same beagle plan and references were used in both runs. The second pass starts from the original editable shape. It runs locally for three or four sufficiently close references with an uneven fit. It uses a slightly finer deformation grid and gives more weight to the weakest view. The hard displacement and gradient limits stay in place. The app rebuilds and validates the real solid before it can replace the first pass.

| Reference | Original | First pass | Final |
| --- | ---: | ---: | ---: |
| Main picture | 85.2% | 89.3% | 90.2% |
| Right | 91.5% | 93.7% | 93.9% |
| Front | 89.2% | 92.2% | 92.6% |
| Rear | 88.7% | 91.9% | 92.5% |
| Average | 88.7% | 91.8% | 92.3% |

The percentages measure intersection over union of the outline at each fixed camera. All four views were used for fitting and tuning. The supplementary views are generated concept references. These scores cannot establish accuracy on unseen pictures, hidden surfaces, details or strength. A separate main-only run measured 90.9%. Both runs used a recorded design and simulated provider review, preserved the STL byte for byte across reopening, repeated local fitting offline and produced AD5X toolpaths in Flash Studio.

A separate development test sent the built-in Biscuit sculpture, its six rendered views, measurements and a request to widen the ears to SubQ once. The final package replayed the recorded response against the identical request hash. The edit survived comparison, acceptance, undo and redo. A malformed suggestion left the original unchanged. The request used a test transport with the developer's stored credential. No credential is distributed in the kit.

## Print checks

These exports came from the final packaged UI. Each fused STL had one watertight body, consistent winding, positive volume and a flat contact region. Margin is the distance from the projected center of mass to the edge of the convex footprint assuming uniform density. It does not measure adhesion, layer strength or dynamic balance.

| Example | Triangles | Contact | Margin | AD5X colors | Flash Studio estimate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Badge with lettering | 5,128 | 2,100 mm² | 14.0 mm | 2 | 35 min |
| Paw stamp | 1,988 | 1,944 mm² | 18.0 mm | 2 | 38 min |
| Name block with three edited faces | 5,380 | 1,944 mm² | 17.9 mm | 2 | 1 h 54 min |
| Biscuit starter sculpture | 58,024 | 1,367 mm² | 16.3 mm | 4 | 32 h 27 min |

- **Flash Studio** sliced the four actual AD5X 0.4 mm 3MFs. Filament colors and active tools matched the project files. The support setting was on and layer height was 0.20 mm.
- **Bambu Studio** sliced a separate single-color project for each matching fused STL using the X2D 0.4 mm PLA presets. The native nozzle mappings were checked. X2D multicolor transfer was outside this test.
- **Import and edit** covered a downloaded multi-object 3MF and a nested 881,862-triangle marketplace ZIP, plus a constructed OBJ archive. Sources retained their hashes. All three edited projects sliced for the AD5X.

## Software and package checks

- TypeScript passed. All 338 tests in 42 files, 36 QABuddy checks and 15 desktop smoke scenarios passed. The packaged detail run covered six starters, precise picking, a 20 mm span, a 60 mm cross-section, six radial copies, colored text, drawing and tracing on multiple faces, editing a copy and keeping the original.
- Additional checks covered damaged projects and settings, interrupted writes, cancelled scans, duplicate photos, the 24-picture limit, a 12-photo reconstruction, stale provider replies, missing keys, small windows, printer profiles, support fins and tutorial playback. The macOS test host generated a local picture, remixed it without network calls and restored it after restart. The guide opened offline at widths of 360, 950 and 1366 pixels.
- Separate test profiles migrated from 0.8.0 and 0.9.0 to the new core app. The saved rocket and spool notes carried over and the second user started empty. The full and update packages passed extraction, executable architecture, asset, Electron fuse and retained-resource checks. Each of the 19 ZIP entries passed CRC and SHA-256 checks against its source.
- The Windows installers were built on macOS. Desktop automation ran the packaged app archive with macOS Electron. The remaining checks are Windows 11 installation, administrator elevation, the Windows credential vault and picture engine, in-place updating, actual hardware performance and physical prints.

## SHA-256

| File | Digest |
| --- | --- |
| `Kaleb3DWork-DesignLab-Windows-1.0.0.zip` | `9f13ebfca19f445bfece6341154845fa4987b9028e811af462c6308c9a2e347c` |
| `Kaleb3DWork-Setup-1.0.0-x64.exe` | `9bb1d3477da76da3e4707a18ac26c390cf6d827a68ad91a96022c5f8f0d17767` |
| `Kaleb3DWork-Update-1.0.0-x64.exe` | `32f5a442516928ff39014fb4397c3dd74023b04e052a097f059b670d53831a4d` |

The smaller update is for the updater only. Workbench verifies the signed update manifest and checks the downloaded file against its SHA-256. The Windows executables have no Authenticode signature.

## Recheck the changes

Use `npm run check`, `npm test` and `npm run build`, then `npm run qa:details` and `npm run qa:coach`. Coach QA defaults to a simulated response. Use `KALEB_ASAR` to select a packaged app archive and `DETAIL_MODELS` to keep the eight exported files in a new empty trial directory. `scripts/workbench-kit.py` assembles the optional family kit from a reviewed trial directory with its native slice receipts, packaged UI screenshots and existing verified lesson assets.
