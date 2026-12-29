# Windows updates

## Family setup

Use the full Windows x64 **Setup** from the family ZIP for a new PC, to repair missing media, or to upgrade 0.5.1 and earlier. Version 0.6.0 adds the updater. The small GitHub **Update** executable is for an existing compatible installation. It refuses a normal double-click.

Choose the current Windows account or all users in Setup. The all-users choice requests administrator approval. Leave the default install location for a shared PC. Other Windows accounts have their own encrypted keys, spool notes, project libraries, model copies and settings. No credentials are copied between accounts. Install Flash Studio separately.

1. Save the open project. In Settings, choose **Check for updates**. It contacts GitHub only on request.
2. If there’s a newer compatible release, choose **Download update**. A progress message appears. Allow about 2 GB of extra free space for the first per-user update to keep the offline resources.
3. When verification finishes, choose **Restart and install**, then **Close and update**. Setup keeps the original scope. Have a grown-up approve a shared-PC update and review any Windows warnings.
4. Reopen the app and confirm the version under Settings. Check a saved project, play a video and test the picture engine. If setup is canceled, open the current app and try again. For repairs use the full installer.

An update feed signature protects the app's download path. Windows publisher identification uses Authenticode. The 0.6.0 installers have no Authenticode signature. Keep Windows protections enabled. See [Windows publisher signing](WindowsSigning.md).

## How updates work

The main process reads an [asset attached to the latest release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) in Trestivo-Learning-Systems/Kaleb3DWork. No GitHub token, provider key or project data is sent. The app accepts only HTTPS on the specified GitHub release path and GitHub asset hosts. The renderer can request an operation and never supplies a URL or executable. Downloads are capped at 256 MiB.

The app verifies an Ed25519 signature over the exact manifest payload using the public key in desktop/update-key.json and [Node crypto](https://nodejs.org/api/crypto.html). It requires a newer numeric version, a fixed x64 filename and a compatible offline library. It checks the byte count and SHA-256 during download and rereads the file immediately before launching the installer with fixed arguments. Invalid data stops the update. Check and download failures leave the current installation in place.

A full all-users installation retains the picture engine and five WebM lessons in Program Files under Trestivo/Kaleb3DWork Assets/family-v1. The per-user updater verifies and stages the same data under the app profile. The update package carries neither the large engine nor the recordings. The profile and shared library use independent storage. Missing or altered resources stop the upgrade. Use a full install when changing the offline library generation.

## Publishing a release from the build Mac

The existing signing identity is in the build Mac’s login Keychain. The signer prints public material only. Keep the compiled signer under the ignored .local/signing directory. Never replace an existing pinned identity as a routine build step. A lost key requires a new trusted full installer or an authenticated key rotation path.

- Check the branch and source, bump the version, restore the licensed offline assets locally and run the type checks, tests and desktop workflows.
- Run `npm run win` and `npm run verify:win`. Then run `FULL_ASAR="$PWD/release/win-unpacked/resources/app.asar" npm run win:core` and `node scripts/check-retained.mjs`. Test upgrade behavior on Windows before general distribution.
- The original signing helper was compiled from scripts/macos/SignUpdate.swift with swiftc. Check the installed public identity with `.local/signing/kaleb-release public`. Run `node --import tsx scripts/sign-update.mts` after the final Windows signing or build step and package checks.
- Publish a stable release tagged vMAJOR.MINOR.PATCH at the reviewed commit. The only updater assets are the versioned Update executable and kaleb-update.json from release/core. Never upload a full family kit, recordings, cached weights, signing credentials or private test projects to the GitHub release.
- Check the public manifest, download its referenced asset through the same client and verify its digest against the package record. Retain the prior full installer and evidence. Publish a higher fixed version to supersede a defective release.
