# QA Buddy Electron smoke test

`scripts/qabuddy.mjs` runs the local QA Buddy Electron runner against this app. It imports the runner's `openSession` from the read-only QA Buddy source checkout and uses its real Electron launch, accessibility snapshots, click and available actions. It does not start or reconfigure the QA Buddy dashboard, API, database, users, or existing runner instance.

## Safety and isolation

- The target is the built local Electron app, launched from this workspace.
- The script passes Electron an explicit `--user-data-dir` inside a fresh temporary home. The script removes that folder after closing the target.
- The tested steps use the app's built-in robot and rocket models, printer guide, and settings view. They do not enter credentials, send printer commands, save model files, or call external AI services.
- Text snapshots and the final application screenshot are saved under `output/qabuddy/`. The current script leaves QA Buddy files and existing profiles alone. An exploratory run before explicit profile isolation left Rocket selected in the Mac development Electron profile for this app.

## Run

First build the desktop app. Then run:

```sh
npm run build
node scripts/qabuddy.mjs
```

The default QA Buddy source path is `/Users/djame/Documents/AppDev/AutomatedTestingTool`. Use `QA_BUDDY_ROOT` to point to another local source checkout. The test uses this workspace's installed Electron runtime and `dist/desktop/main.cjs`. Set `KALEB_ASAR` to the absolute path of the packaged app.asar to check that exact archive instead. The release evidence uses that option.

The current sequence covers these actions.

1. See Sunny Robot and verify Build in 3D is available. Open Videos, check the print and submarine lessons and the jump list, then close the player.
2. Choose Rocket, see Rocket, build it, and verify Check my model is available.
3. Open Printer help, see AD5X guide, choose Spools, and see Channel 1.
4. Close the guide, edit and undo a dinosaur part, then test a two-view fit and open Settings.

`output/qabuddy/results.json` records the runner path, target, each action/check, accessibility snapshots, timestamps, and status. `output/qabuddy/final-state.png` is the final local app screenshot. Both are test evidence and can be deleted when no longer needed.
