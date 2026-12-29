# Kaleb3DWork 0.1.0 · Release evidence

Built 28 December 2026 on the development Mac. This is an unsigned Windows 11 x64 installer for family testing. It has not been deployed. The plan and acceptance criteria are in [Plan.md](Plan.md). Windows execution, physical printing and Kaleb's observed first session are pending.

## Evidence linked to the plan

| Check | Result | Evidence |
| --- | --- | --- |
| TEST-001 · First session | Passed 13 Playwright desktop journeys on macOS. Checked sizes from 950 × 640 to 1440 × 900, saved projects, undo, reload, reference comparison, pinning, spool notes, editing, export and isolation. A temporary native dialog substitute handled save destinations. | [Results](../output/playwright/results.json) · [Studio](../output/playwright/workspace-1366.png) · [AI lesson](../output/playwright/prompt-tips.png) |
| TEST-001 · QA Buddy | Passed 13 actions and checks with the local QA Buddy Electron runner and the release app archive. The developer Mac hosted Electron. Existing QA Buddy dashboard, accounts and source were left alone. | [Runner results](../output/qabuddy/results.json) · [Run instructions](qabuddy.md) |
| TEST-002 · Geometry | Passed the recipe, tile, cavity, connection, round-trip, balance and AD5X adapter checks. Verified the exact outputs separately with the library modelkit. | [Unit results](../output/verification/unit.log) · [Balance](../output/playwright/balance.png) · [Tile comparison](../output/playwright/picture-tile.png) |
| TEST-003 · AI | Live SubQ Savant 1.5 tests with synthetic designs. An unlabeled image yielded a rocket draft at 85 mm. The castle proposal was built, inspected and sliced. A four-view review flagged the robot antenna. The stem and joint were reinforced and the ball reduced. A live Wikipedia lookup for rocket fins returned four results. | [SubQ run summary](../output/verification/subq.json) · [Castle](../output/playwright/castle-check.png) · [Providers](providers.md) |
| TEST-004 · Printer | All nine native Flash Studio slice tests on macOS passed with the AD5X 0.4 mm nozzle, 0.20 mm Standard and expected filament IDs and colors. Windows detection, browse and spawn tested with mocks. | [Library checks](../output/verification/library.log) · [Guide](../output/playwright/guide.png) · [Spools](../output/playwright/spools.png) |
| TEST-005 · Boundaries | Synthetic encrypted-store round trip, replacement and removal, pause, damaged fields, missing encryption, endpoint restrictions, short vision answers and mask behavior passed. A second team member reviewed the IPC and vault code. | [Desktop tests](../tests/desktop.test.ts) · [Settings](../output/playwright/settings.png) |
| TEST-006 · Packaging | TypeScript passed. 44 automated tests across five files passed. npm audit reported zero known vulnerabilities. The 7-Zip check verified the installer payload and uninstall entry, PE x64 application, app.asar bytes, WASM, resources and Electron security fuses. The Playwright archive hash matches the installer's embedded archive. | [Package inspection](../output/verification/windows.json) · [Audit](../output/verification/audit.log) · [Checksum](../release/Kaleb3DWork-Setup-0.1.0-x64.exe.sha256) |

The installer weighs 122,435,625 bytes. Its SHA-256 is `f05c66eb68b39507e980237ed0de3f246c570f24def32d1580dc1fb9b322c9e4`.

## Slicer estimates

These are Flash Studio estimates for the specific projects in the [hash-bound model library record](/Users/djame/Documents/3D%20Models/Kaleb3DWork/AD5X%20Studio%20V1/Working/2026-12-28T21-50-27-984Z/verification-20261228T215030Z/evidence.json). Native slicing uses a fresh profile directory and each project's embedded presets. The verified artifacts include an editable 3MF, fused STL and sliced output per example. The app exports editable projects and never transmits G-code to a printer.

| Design | Filaments | Estimated duration |
| --- | ---: | ---: |
| KALEB name tag | 2 | 18m 45s |
| Tray | 1 | 25m 20s |
| Raised rocket picture tile | 1 | 27m 23s |
| Spinner | 3 | 1h 18m 50s |
| Vase | 1 | 1h 20m 18s |
| Sunny Robot test | 1 | 2h 48m 41s |
| SubQ castle | 4 | 3h 12m 23s |
| Rocket | 4 | 8h 3m 27s |
| Sunny Robot | 4 | 19h 16m 53s |

## Findings and fixes

- Early SubQ output mixed a preset kind with custom parts. The adapter now rejects the conflict and requests one correction. Live checks informed the prompt and geometry, with no model training. The test credential session was closed. No test key is present in the installer.
- The initial generic 3MF lost color assignments in Flash Studio. A partial profile also failed in the native slicer. The final adapter resolves a stock Flashforge profile using the family toolkit's inheritance reader and sets explicit part metadata. Matched slicer filament IDs are separate from physical IFS channels.
- The early vase had a capped opening. The cavity now cuts through the rim. A ray test and an independent cross section guard it. Immediate reload previously risked losing the last change. Small non-photo drafts now receive a synchronous checkpoint. Photos remain in IndexedDB.
- An early exploratory QA Buddy run used the default Mac development Electron profile and left Rocket selected for this app. The repeatable tests now launch with an explicit disposable profile and remove it on exit.
- Vite externalizes a Node-only module in Manifold's runtime. The sandboxed renderer exercised the WebAssembly path successfully for all starter builds and the castle.

## Windows and family acceptance still to check

1. Verify the installer hash, install as a standard user, start without a key, try the name tag, save and reopen it. Check laptop scaling and hardware acceleration.
2. With an adult and a limited key, check Windows user encryption, provider access after restart, replacement, paid-call pause and removal. OpenAI photo creation, OpenAI chat, Gemini and Claude received simulated coverage only. Model access depends on the account.
3. Verify real Flash Studio discovery or manual location, launch with a 3MF and the optional preview of the correct visible window. If detection fails, open an exported 3MF manually. Screen sharing uses a title match and user confirmation. It does not identify a process cryptographically.
4. Confirm actual nozzle, plate, spool labels, IFS mapping, tower placement, supports and sliced first layer with a grown-up. Start with the name tag. No printer command or physical print was performed. Screen estimates do not establish durability, load capacity, watertightness in use or calibration.
5. Observe whether Kaleb can make a change, explain the four angles, use Undo and identify a spool without help. Record where he needs a hint before expanding the pilot. An adult retains the print decision.

To remove the app, first remove the saved keys from Settings and uninstall via Windows Installed apps. Existing project data and files exported to Documents remain. No existing installation was replaced.
