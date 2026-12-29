# Kaleb3DWork 0.6.0

A login-free Windows 11 x64 studio for turning a picture into a small 3D design. This family pilot targets the Flashforge AD5X. Start with the purple name tag, then try the AI castle and a design of your own.

[Build plan](docs/Plan.md) · [Windows signing guide](docs/WindowsSigning.md) · [Family release notes](docs/Verification.md) · [Adversarial QA](docs/AdversarialQA.md)

## Open a download

Choose **Open model** for ZIP, 3MF, STL or OBJ downloads. Try a color, mirror, hole or display base, then inspect the six views and save a new copy. Find it under **My builds → My model copies**. See the [marketplace guide](docs/Marketplace.md).

## Windows updates

Use the full Windows installer once to move from 0.5.1 or earlier. Then use **Settings → Check for updates**. The compact GitHub update retains the offline library from an existing installation. See [updating Kaleb3DWork](docs/Updates.md).

## Source checkout

The public Trestivo repository contains the app, build scripts, unit tests, lesson text and practice pictures. The family ZIP is distributed separately. It includes the Windows installer, quick start, practice projects and all five videos. The 0.6.0 installer is unsigned. Links to local release files and QA evidence in the historical notes refer to the original development workspace.

Use Node 22.23 or a compatible newer LTS. Run `npm ci`, `npm run check`, `npm test` and `npm run build`. Run `npm start` to open the app. The optional local image engine has [separate setup steps](docs/engine-runtime.md). No API key is required for local modeling.

The video files are intentionally excluded from Git. The player still shows the written steps when a recording is absent. To enable playback, restore `tag.webm`, `buddy.webm`, `spin.webm`, `print.webm` and `subq.webm` to `public/assets/` before building. The media QA scripts expect the private recordings and verification records.

## Watch a lesson in the family build

Pick **Videos** at the top of Studio. Each lesson is narrated and captioned. Pick any step on the right to replay it, or use the full-screen control. Close the player to try it in Studio. Reopen Videos to continue from the same place while the app is running. All five lessons and twelve example pictures are installed with the app. They need no key, connection or separate media player.

| Lesson | Try it in Studio |
| --- | --- |
| Make a name tag · 43 s | Change the letters, turn the tag and check the ring from above. |
| Draw with a prompt · 49 s | Make a blue robot in local mode. Compare the size with your prompt and ask how AI works. |
| Spin a dinosaur · 51 s | Choose **Photo → Dino spin**, then **Build photo spin**. Check which details the outlines miss. |
| Check before printing · 55 s | Inspect six angles, balance and spool labels with an adult. Practice a slot match and find color help. |
| SubQ to Flash Studio · 4 min 1 s | Draw and edit a submarine, repair loose parts, inspect six views, try a stand, open the project and check supports. |

Use the **Draw**, **Edit**, **Build**, **Inspect**, **Refine** and **Flash Studio** chapter buttons to follow along. The submarine lesson replays four saved Subquadratic answers. Watching uses no credits. Live drawing and revision require a connected adult account and can give different results. For offline practice, open **Practice models → Submarine with base.3mf** from the extracted ZIP as a project in Flash Studio. Check the AD5X profile, IFS colors and **Enable support**. Slice and stop at Preview.

The family ZIP includes the MP4 copies linked here. The app uses WebM. The two versions have the same pictures and voice. The player shows a readable transcript even when a video file cannot open.

## Set up the PC with a grown-up

1. Run the full Setup installer and choose the current Windows account or everyone who uses the PC. A shared installation requires administrator approval. Keys and designs belong to individual Windows profiles. The installer is unsigned, so Windows may display an unknown-publisher warning. Check the source and SHA-256 file before running it. Leave Windows protections on. The target PC needs graphics acceleration with WebGL 2.
2. Open **Kaleb3DWork** from the shortcut. Local mode works without creating an account, installing Python or entering a key. The local helper recognizes common shapes and edits and has a small set of answers.
3. Install [Flash Studio Desktop for Windows](https://www.flashforge.com/pages/flash-studio-desktop) separately and finish its AD5X setup with an adult. Open the gear in Kaleb3DWork and use **Find Flash Studio** if necessary. Choose the installed program, never a setup file. If the program has a different name, use **Export** and open the 3MF as a project in Flash Studio.
4. For shared AI sessions, a grown-up opens the gear, chooses **Subquadratic**, enters a limited project key and selects **Save settings**. The new-key default forgets the key when you exit. Leave it checked on a shared PC. Test sessions ended on the development Mac. The installer contains no test key. [SubQ’s terms](https://subq.ai/terms) require adult account holders and authorized users and describe app end users separately. Keep credentials and online use under adult control. Use offline tools for independent practice.
5. Set spending limits at the provider where available. A request may incur charges, including a second attempt to fix an invalid design. **Pause all paid AI calls** switches back to local tools. This is a user setting and anyone using the app can change it. Explore can still use the internet.

**Local images are powered by Stability AI.** The installer includes the CPU engine and SD-Turbo model. No separate weights, cloud account or NVIDIA software are needed. If local image creation flags missing Windows libraries, use the [Microsoft x64 Visual C++ Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170) and reopen the app. See [runtime and license](docs/engine-runtime.md).

## Kaleb's first project

1. Choose **Name tag**. Change the letters, pick a main color, then tap **Main** to change the accent. Try **Undo**. Press **Save** to keep a copy in **My builds**.
2. Look at the idea picture. Try **Improve it**. Decide where a backpack would pull on the loop.
3. Choose **Build in 3D**. Drag to turn it, scroll to zoom, and try **Top** and **Right**. Check that the hole goes through and that your letters are readable.
4. Choose **Check my model**. Look at all six views of the actual mesh. Expand **Could it tip over?** to see where a solid model would balance. Try this again with the robot.
5. Open **Flash Studio guide**. Choose all colors or a one-color test. Match each color to the spool notes. This practice step leaves actual IFS settings up to you and your adult.
6. With a grown-up, open the project in Flash Studio. Check printer, nozzle, plate and real filament. Use **Arrange** to leave space around the model and color-change tower. Slice, inspect the first layer, supports and filament preview, enable IFS and verify the physical slots. Check the time and filament estimate. An adult decides whether to print.

The handoff saves a new dated project under Documents → Kaleb3DWork → Flash Studio. Export also offers a standalone 3MF, a fused STL or an idea JPG. Projects start with an AD5X 0.4 mm nozzle, 0.20 mm Standard layers and PLA Basic. Tree supports start enabled for robot, rocket and custom designs. These are starting points. Always match the actual printer and spool. Larger multicolor models can need extra space for a prime tower or a smaller model. No print job is sent by Kaleb3DWork.

## Try Photo spin

For a quick start choose **Photo → Dino spin**. To practice importing the pictures yourself, open Spin practice from the full ZIP. In the app, choose **Photo**, load **Dino 01**, then choose **Draft from photo → Photo spin**. Add the other eleven pictures together. Set 95 mm and try the default camera. Turn the result to see which details disappeared. A small bottom cut can widen the foot. Compare the first layer before printing.

For your own toys, use 4–24 evenly spaced pictures and a plain background. A scan is local and one color. Optional **Ask SubQ** sends two selected photos and six mesh views in one paid request. The [guide and independent study](docs/PhotoSpin.md) cover limitations, two-photo comparisons, real animals and automatic local fitting.

## Try the six-view photo workshop

Pick **Photo → Draft from photo**, add a second picture from the right, and choose **Straight on** if the first photo faces forward. Keep the whole object in the frame, use a plain backdrop and keep both cameras at the same height. Set the longest dimension and name the important features.

**Draft and refine with SubQ** previews the outlines before spending credits. **Start auto refinement** can send up to three requests including the draft, build repair and visual reviews. A saved sculpture uses up to two. SubQ receives the selected photos, notes, editable shapes and actual six-view mesh images. **Stop after this step** prevents subsequent requests. The current request may still be billed.

Compare **First shape** and **Closer fit**. Teal shows common areas, pink shows the photo alone and blue shows the mesh alone. Try **Detail idea** for a change that outline overlap cannot settle. Turn it around, check the feet, and choose **Use this model**. Save a copy and try a different idea. If no reliable outline is found the choice stays visual. See [the study](docs/RealPhotos.md).

## Learn with AI

- **Prompt tips** teaches object, purpose, size and appearance. Open **Remix the AI castle** to play with an eleven-shape example designed by SubQ. It works offline. Change one thing at a time and compare.
- **Design** makes an idea picture. The 3D mesh is built only when requested. Try “A purple rocket for my desk, 85 mm tall, with gold fins.” Local pictures use a procedural render. A built-in shape has specific controls. New custom shapes use a limited set of solid boxes, cones, ellipsoids and cylinders. The app checks that the pieces join.
- **Photo → Try dinosaur** loads a real two-picture SubQ draft offline. Choose **Build in 3D → Compare photo → Match my photos**. Preview the fit or keep the original. Try **Edit parts** to bend the tail. **Try biplane** and **Try submarine** demonstrate balance issues that can be improved under **Check my model → Try a display base**.
- **Photo → Create on this PC** makes a 512 × 512 concept locally. **Edit picture → Remix on this PC** uses a picture as a starting point. The gentle option keeps more of the original. Check windows, lettering and small details before accepting. **Help me describe it with SubQ** explicitly sends the brief and any attached reference for prompt advice. Review the result before rendering. OpenAI generation is optional and separately billed.
- **Draw with SubQ** makes a layered illustration. SubQ returns drawing commands. The app paints the pixels. Try editing the palette locally, requesting a change, or recoloring an imported picture. Keep the result only after comparing.
- **Draft from photo** offers a single-picture rounded solid with visible mask and chosen depth, a local two-photo solid for aligned front and right views, and a colored, editable sculpture planned by SubQ after explicit sharing. Use a white background, one complete object, and room around it. You can choose to fill enclosed highlights. Leave that option off for real holes. Hidden shape, dimensions and strength need review.
- **Compare photo** shows the reference and the actual mesh. Try rotating, fitting locally, editing a shape or sending an explicit revision request with the six views. Failure notes let you correct a loose part on this PC or request help. Save versions to **My builds**. **Reopen picture** returns to the image tools.
- **Make a picture tile** is a second option inside **Draft from photo**. It works offline. Try a high-contrast drawing with dark lines on white. Choose the size, color and base thickness, then build. Dark areas rise above the flat back. This makes a one-color relief.
- **Ask** explains a design or troubleshooting step. **Explore** searches English Wikipedia for short topics such as “castle towers.” It shows sources and asks before opening a link. Check important facts with an adult.
- **Printer help** has steps for feeding problems, first layers, color mix-ups and changing spools. **AD5X** opens the four-channel notebook. Read the color, brand, material, diameter and temperature ranges from the label or maker's information. The app cannot sense installed spools.
- **Keep guide on top** keeps the checklist visible beside the slicer. **Help with my screen** lets you preview one Flash Studio window on Windows, then choose whether to send that still picture and your question to SubQ. Check for private information first. You control every click.

## Privacy, keys and storage

- Keys are encrypted with [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) in the signed-in Windows user account. Temporary keys stay encrypted in the main process. Close the entire app to end the session. Unchecking the temporary option saves encrypted credentials under the Windows account. If encryption is unavailable the save fails. Only a newly entered key can be revealed. A blank field keeps a saved key. Enter a replacement, or choose the trash icon and save. This protects saved data at rest. Other programs running as that Windows user may have the same decryption rights. Use a separate limited key and revoke it at the provider if the PC is lost.
- Local projects and reference pictures, draft, spool notes and preferences live in the app's Windows user profile. Ordinary project data has no extra encryption. Uninstall through Windows Installed apps. Uninstall retains profile data. Remove any keys in Settings first. Copies exported to Documents stay there.
- Design and Ask can send the prompt, current design and the last three exchanges to the active AI helper. Explore sends the search phrase to Wikipedia and can also share the results and context with that helper. OpenAI photo creation sends a description. SubQ picture edits can include a flattened image and current layer list. Sculpture revisions can include the main and side references, current parts and the failure message. Sharing an image, a six-view check with the design goal, or a window preview requires a separate action. Use object-only pictures and avoid personal details. Adults should check the chosen provider's usage and privacy terms before enabling it for a child.
- The app uses a sandboxed local renderer. Providers return data to a bounded model builder. Generated instructions never become executable scripts, printer commands, credentials, file paths or provider endpoints.

## Development

The coordinator and three component owners followed the local AiDeveloperFramework plan. [Geometry](docs/geometry.md) · [Provider behavior](docs/providers.md) · [AD5X guidance](docs/ad5x.md) · [QA Buddy](docs/qabuddy.md)

See [photo sculpture](docs/sculpt.md), [drawing and repair](docs/artist.md) and [the engine preparation steps](docs/engine-runtime.md). A fresh source checkout needs the pinned Windows runtime and GGUF before packaging. The family installer contains them already.

Install Node 22.23 or a compatible newer LTS. The lockfile pins the tested packages. From the project directory, run the following commands.

```sh
npm ci
npm run check
npm test
npm run build

# Full release workspace with runtime, weights and private media
npm run win
npm run verify:win
export KALEB_ASAR="$PWD/release/win-unpacked/resources/app.asar"
npm run smoke
npm run qa:buddy
npm run qa:videos
npm run qa:art
node scripts/native-check.mjs
```

Use `npm start` for local development. The QA Buddy test expects the sibling AutomatedTestingTool checkout or QA_BUDDY_ROOT. Installer inspection uses 7-Zip, available through the builder cache on this Mac or SEVENZIP. The Windows build can use an optional cached Electron distribution in .local after verifying its checksum.

The model-kit tests run on the library Mac. The fixtures script creates a new timestamped directory under the canonical 3D Models library. The verifier checks those files using the family toolkit and optionally runs the installed Flash Studio CLI with fresh settings. No printer connection is needed.

```sh
folder="$(node --import tsx scripts/fixtures.ts)"
"../../3D Models/.venv/bin/python" scripts/verify_library.py "$folder" --slice
```

The installed desktop app uses the bundled recipe and validation code. It has no dependency on the developer's model library or Python environment.

For the development Mac's calibrated photo suite run `bash scripts/photo-suite.sh`. This needs the frozen synthetic benchmarks, test image in output/native and Flash Studio. `scripts/proof.py` combines this release's existing live trial records with the fresh replays, produces a portable offline picture lab and fails if artifact hashes disagree. `scripts/guide-check.mjs` exercises the guide using Playwright. `scripts/transfer.py` verifies the example projects and the final ZIP. Neither the proof assembly nor the desktop replays call a paid provider.
