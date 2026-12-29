# Signing the Windows installer

Kaleb3DWork 0.6.0 is an unsigned Windows x64 NSIS build. Its SHA-256 checksums identify the tested files. A publisher signature requires a separate signing identity. Keep the original kit intact and use a new version for a signed build.

The app verifies its [GitHub update manifest](Updates.md) with a separate Ed25519 public key. That signature applies inside Kaleb3DWork. Windows uses Authenticode to display a verified publisher. Apply Authenticode to the full and compact installers before generating the final update manifest.

## Choose the signing identity

For a verified publisher on a home PC, use [Azure Artifact Signing](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options) with a **Public Trust** certificate profile. The account holder completes [Microsoft identity validation](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart). Check geographic eligibility and pricing before subscribing. The publisher shown to users will be the verified name on that certificate. A new release can still get a [SmartScreen reputation warning](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation). Leave Windows protections enabled.

A self-signed certificate is a free option for developer testing in a controlled environment. It has no public trust by default. Do not distribute a private key or add an unknown root to a family computer.

## Prepare a signed build

1. On a trusted Windows build machine, prepare the pinned [CPU runtime and model](engine-runtime.md). Restore the five WebM files from the private media library for a full family release. Use a clean build directory.
2. Give a dedicated build identity the [Artifact Signing Certificate Profile Signer role](https://learn.microsoft.com/en-us/azure/artifact-signing/tutorial-assign-roles) scoped to the selected certificate profile. Keep Azure credentials separate from the app's AI keys. Supply credentials only to the protected signing process through a secret store. Never put them in Git, installer resources, terminal history or renderer variables.
3. This project pins electron-builder 26.18.0. In the signed build configuration, set `build.forceCodeSigning` to `true`. Keep the existing NSIS settings, icon and file patterns. Merge the following fields into `build.win` in package.json, replacing the disabled signing flag. Use the exact name and regional endpoint from the certificate profile. See the [v26 signing settings](https://www.electron.build/v26/docs/features/code-signing/code-signing-win/).

```json
{
  "signExecutable": true,
  "signExts": ["!sd-cli.exe"],
  "azureSignOptions": {
    "publisherName": "<verified certificate common name>",
    "endpoint": "<regional endpoint from Azure>",
    "codeSigningAccountName": "<signing account name>",
    "certificateProfileName": "<Public Trust profile name>",
    "fileDigest": "SHA256",
    "timestampDigest": "SHA256",
    "timestampRfc3161": "http://timestamp.acs.microsoft.com"
  }
}
```

4. Excluding the third-party picture engine executable preserves its pinned bytes. Verify those hashes with the package check. Review Windows compatibility of the engine separately. The builder signs the main program and NSIS uninstaller during packaging, then signs the final installer. Signing only an existing outer EXE leaves its contents unsigned.
5. Run the release build and verify the result. A Windows SDK installation provides [SignTool](https://learn.microsoft.com/en-us/windows/win32/seccrypto/using-signtool-to-verify-a-file-signature). Run these commands in a developer PowerShell session with SignTool on PATH.

```powershell
$ErrorActionPreference = 'Stop'
npm ci
if ($LASTEXITCODE) { throw 'Install failed' }
npm test
if ($LASTEXITCODE) { throw 'Tests failed' }
npm run win
if ($LASTEXITCODE) { throw 'Build or signing failed' }
npm run verify:win
if ($LASTEXITCODE) { throw 'Package inspection failed' }
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$installer = "release\Kaleb3DWork-Setup-$version-x64.exe"
foreach ($file in @('release\win-unpacked\Kaleb3DWork.exe', $installer)) {
    signtool.exe verify /pa /all /v /tw $file
    if ($LASTEXITCODE -ne 0) { throw "Signature or timestamp check failed for $file" }
    $signature = Get-AuthenticodeSignature -FilePath $file
    if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) { throw "Unverified $file" }
    $signature.SignerCertificate.Subject
}
Get-FileHash -Algorithm SHA256 $installer
```

6. Check the displayed publisher against the approved certificate identity. In a clean Windows test account, verify the installed program and uninstaller as well. Try a local image and a 3MF export. Recreate the family ZIP and checksums using the signed bytes after all checks pass. Update the quick start and release notes with the actual signing result. The existing family-kit assembly also requires local verification records.

This is a configuration guide. No Azure subscription, identity, role assignment, signing key or signed installer is created by checking out this repository.
