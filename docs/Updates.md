# Windows updates

## Family setup

Kaleb3DWork is named **Kaleb’s 3D Workbench** starting in 0.7.0. The Windows shortcut changes. The application ID, executable, per-account data path and shared asset path stay the same. From 0.6.0, use the steps below. Keep the 0.6.0 kit for recovery until you have checked your files. [Windows findings from 0.6.0](Kaleb3DWork-0.6.0-release-notes.md#windows-11-installation-check) describe the two-window installation and the x64 Visual C++ requirement.

Use the [full Windows x64 setup](../README.md#install-on-windows-11) for a new PC, to repair missing media, or to upgrade 0.5.1 and earlier. Version 0.6.0 adds the updater. The small GitHub **Update** executable is for an existing compatible installation. It refuses a normal double-click.

Choose the current Windows account or all users in Setup. The all-users choice requests administrator approval. Leave the default install location for a shared PC. Other Windows accounts have their own encrypted keys, spool notes, project libraries, model copies and settings. No credentials are copied between accounts. Install Flash Studio separately.

1. Save the open project. In Settings, choose **Check for updates**. It contacts GitHub only on request.
2. If there’s a newer compatible release, choose **Download update**. A progress message appears. Allow about 2 GB of extra free space for the first per-user update to keep the offline resources.
3. When verification finishes, choose **Restart and install**, then **Close and update**. Setup keeps the original scope. Have a grown-up approve a shared-PC update and review any Windows warnings.
4. Reopen the app and confirm the version under Settings. Check a saved project, play a video and test the picture engine. If setup is canceled, open the current app and try again. For repairs use the full installer.

An update feed signature protects the app's download path. Windows publisher identification uses Authenticode. The 1.0.0 installers have no Authenticode signature. Keep Windows protections enabled. See [Windows publisher signing](WindowsSigning.md).

## Versions and cleanup

In **Settings**, look for the app version and **All users** or **Just me**. Updates apply to the same accounts as the original installation. An administrator may need to approve an all-users update. The app checks for newer releases when you ask. It has no automatic rollback.

- **Save a version.** Use **Save** for a design or **Save copy** for a downloaded model before a big change. The latest draft can change as you work. Saved copies stay until you remove them.
- **Clear a draft.** In **My builds → Clear my current work**, confirm **Clear draft now** to clear the current design, its photos and undo list. Saved copies stay available. To delete one, select **Remove** and confirm. For imported models, open **My builds → My model copies** and use the trash button. The original download stays in place.
- **Check exports.** Opening a model in Flash Studio writes a dated 3MF in `Documents/Kaleb3DWork/Flash Studio`. Review that folder and Downloads separately. The app leaves those files in place.
- **Temporary files.** On startup the app removes completed updater files at or below the installed version from its own update folders. It normally discards canceled downloads and temporary picture files. An interrupted process can leave files behind. There is no scheduled purge of personal work.
- **Before uninstalling.** Export anything you want to keep. Remove saved provider keys in each Windows account through **Settings** using the trash button and **Save settings**. Uninstalling keeps profile data, including any saved keys. A full all-users uninstall also removes the shared picture engine and offline videos.

[Watch the tutorials on Drive](https://drive.google.com/drive/folders/18mKPRAE1pbpVJuTE-UPB7FgfV3HYxvsH) or [follow the written lessons](Tutorials.md). The compact updater keeps the installed videos. **Watch with music** opens the selected lesson on Drive. The 1.0.0 ZIP includes MP4s for the five built-in lessons. Download lessons 6–8 from Drive to watch them offline. Updates preserve the existing offline WebMs and captions.

## Saved pictures in 0.8.0

Existing editable sculptures open without a conversion step. New photo fits and extra references travel with the project in the Windows account that saved it. Save a copy before changing a part. Size, rotation and paint preserve the fit. Editing the geometry clears the old surface adjustment and you can fit the new shape again. Older app versions can miss the adjustment. Export a 3MF before rolling back if you need the exact fitted surface.

## How updates work

The main process reads an [asset attached to the latest release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) in Trestivo-Learning-Systems/Kaleb3DWork. No GitHub token, provider key or project data is sent. The app accepts only HTTPS on the specified GitHub release path and GitHub asset hosts. The renderer can request an operation and never supplies a URL or executable. Downloads are capped at 256 MiB.

The app verifies an Ed25519 signature over the exact manifest payload using the public key in desktop/update-key.json and [Node crypto](https://nodejs.org/api/crypto.html). It requires a newer numeric version, a fixed x64 filename and a compatible offline library. It checks the byte count and SHA-256 during download and rereads the file immediately before launching the installer with fixed arguments. Invalid data stops the update. Check and download failures leave the current installation in place.

A full all-users installation retains the picture engine and five WebM lessons in Program Files under Trestivo/Kaleb3DWork Assets/family-v1. The per-user updater verifies and stages the same data under the app profile. The update package carries neither the large engine nor the recordings. The profile and shared library use independent storage. If the shared library is missing or damaged, run full Setup again. A compact installation also needs full Setup to restore missing files. Starting in 0.7.1 a per-user update can rebuild a damaged retained library from a complete, verified full installation. It keeps the previous directory intact under `retained/.backup-family-v1-*/family-v1` in the app profile. A backup can take about 1.8 GB. Review it before deleting anything. The repair leaves projects and keys alone. Use a full install when changing the offline library generation.

## Publishing a release from the build Mac

The existing signing identity is in the build Mac’s login Keychain. The signer prints public material only. Keep the compiled signer under the ignored .local/signing directory. Never replace an existing pinned identity as a routine build step. A lost key requires a new trusted full installer or an authenticated key rotation path.

- Check the branch and source, bump the version, restore the licensed offline assets locally and run the type checks, tests and desktop workflows.
- Run `npm run win` and `npm run verify:win`. Then run `FULL_ASAR="$PWD/release/win-unpacked/resources/app.asar" npm run win:core` and `node scripts/check-retained.mjs`. Test upgrade behavior on Windows before general distribution.
- The original signing helper was compiled from scripts/macos/SignUpdate.swift with swiftc. Check the installed public identity with `.local/signing/kaleb-release public`. Run `node --import tsx scripts/sign-update.mts` after the final Windows signing or build step and package checks.
- Publish a stable release tagged vMAJOR.MINOR.PATCH at the reviewed commit. The only updater assets are the versioned Update executable and kaleb-update.json from release/core. Never upload a full family kit, recordings, cached weights, signing credentials or private test projects to the GitHub release.
- Check the public manifest, download its referenced asset through the same client and verify its digest against the package record. Retain the prior full installer and evidence. Publish a higher fixed version to supersede a defective release.

## Keeping the sample library small

- The app includes the built-in samples for offline editing. Keep the catalog and tuning controls in Git. Store the matching meshes and previews in one versioned ZIP on the GitHub release. The updater ignores this separate source-build asset.
- For a source checkout, download the matching `Workbench-Samples` archive, then follow the [restore instructions](../README.md). With the reviewed assets in place, run `node scripts/sample-assets.mjs pack` to check their hashes and prepare the archive. Run `node scripts/sample-assets.mjs dist` after building. Check both Windows archives against the catalog before publishing.
- Put Flash Studio project packs and videos in the [Drive collection](https://drive.google.com/drive/folders/1iBH4NaD1UzzkZmyMnMOIZi8u8WlNmJnE). Use a new versioned filename for each project pack. Verify the uploaded SHA-256 and viewer permissions, then link the collection from the release notes. Only publish projects cleared for redistribution.

## Keeping tutorials current

The [Drive folder](https://drive.google.com/drive/folders/18mKPRAE1pbpVJuTE-UPB7FgfV3HYxvsH) holds the public MP4s. The [built-in lesson index](tutorial-videos.json) and [additional Drive lessons](tutorials-drive.json) list permanent links and SHA-256 checksums for the reviewed MP4s. GitHub hosts the instructions and checksums. Keep recordings, local evidence and credentials out of Git.

1. Review the new recording and captions. Use the approved MP4 in `release/Tutorial videos` and the matching report in `output/verification/tutorial-media.json` for built-in lessons or `output/verification/tutorial-drive.json` for additional lessons. Compare the title, file ID, parent folder and current Drive checksum against the index. If an unexpected revision exists, reconcile it before writing.
2. For changed lessons, upload a **new version** of the existing Drive file. In Drive, select the video and choose **More → File information → Manage versions → Upload new version**. [Google Drive instructions](https://support.google.com/drive/answer/2409045?hl=en) An authorized Drive connector can also replace the bytes by file ID. Keep the original link and viewer permissions. Skip unchanged files.
3. Read back the file ID, SHA-256, size and viewer permissions. Check the link signed out. Record the verified digest in the index. For a new Drive lesson, create one MP4 in the same folder. Add its link to the README and its link, checksum, chapters and timed transcript to `docs/tutorials-drive.json`.
4. Update the lesson steps and prompts. With Python 3.11 or later, run `python3 scripts/tutorial_guide.py --write --release` to refresh the [written lessons](Tutorials.md). This compares both indexes to the reviewed MP4s and checks the new steps and chapter times. For a Windows kit, also compare the bundled lessons with their copies in the versioned ZIP. A source checkout can run `python3 scripts/tutorial_guide.py` without media or credentials. These checks run locally. Verify Drive access separately.
5. For an offline media change, update the retained library version, hashes and installer paths together and issue a new full setup. Keep the historical release checksums intact. Confirm the README and release notes point to the current full ZIP and lesson folder.
