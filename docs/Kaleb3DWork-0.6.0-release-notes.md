# Kaleb3DWork 0.6.0 release notes for review

The proposed text below applies to [v0.6.0](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/releases/tag/v0.6.0) only. The Windows checks at the end record what was tested on one PC. Version 0.7.0 needs its own checks and checksums.

## Kaleb3DWork 0.6.0 for Windows 11 x64

**[Download the full Windows kit · 1.91 GB](https://drive.google.com/file/d/1JWnyWJvQYfNJf-lcwaU94-FF2p8XO421/view?usp=drivesdk)** · [Installation instructions](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork#install-on-windows-11)

[Watch the five lessons on Drive](https://drive.google.com/drive/folders/18mKPRAE1pbpVJuTE-UPB7FgfV3HYxvsH) · [Read the steps and copy the SubQ prompts](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/blob/main/docs/Tutorials.md) · [Updates and cleanup](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/blob/main/docs/Updates.md)

For a new PC or a move from 0.5.1, extract the full ZIP and run `Kaleb3DWork-Setup-0.6.0-x64.exe`. Choose **All users** with administrator approval for a shared PC. Open the app from the account that will use it. The compact **Update** executable below works only through the installed app.

**Offline pictures** require the [Microsoft Visual C++ v14 Redistributable for x64](https://aka.ms/vc14/vc_redist.x64.exe). Install it if it is missing. During all-users setup, the first window may appear idle while a second window extracts the offline files. If the second window is progressing, leave both open until setup finishes.

- Open downloaded ZIPs, including nested archives, and supported 3MF, STL and OBJ models. Save an editable copy and check six rendered views before sending a new project to Flash Studio.
- Choose per-user or all-users setup. Keys, projects and settings remain separate for each Windows account.
- Use Settings → Check for updates for future releases. The updater verifies the release signature and the installer’s SHA-256. It retains the previously installed offline engine and tutorials.

The installers have no Windows Authenticode publisher signature. [Windows 11 checks](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/blob/main/docs/Kaleb3DWork-0.6.0-release-notes.md#windows-11-installation-check) confirmed all-users installation, Studio startup and shared file integrity on one PC. Physical printing remains untested. Package inspection, 169 unit tests, 36 QA Buddy checks, 15 existing Playwright workflows, nine additional editor checks and three edited-model slices passed on macOS.

The compact updater contains no tutorial videos, model downloads or local engine weights.

Full family ZIP SHA-256
`1ef9a752f5734b44ab12c3530c044b4b68848a164ea68f53c6cb9e935c382f99`

Full Setup SHA-256
`a492875c80e635b52f49ff2eed743dad506a7208fcd51d2078fcf03e952e73da`

---

## Windows 11 installation check

- **Setup.** The full ZIP and Setup matched the published SHA-256 values. One silent setup attempt returned code 2. The cause was not established. Interactive setup completed with administrator approval. The two setup windows were a parent process and its elevated child. Both closed after installation.
- **Access.** Windows 11 Pro x64 registered 0.6.0 under HKEY_LOCAL_MACHINE. The public desktop and shared Start menu shortcuts both targeted `C:\Program Files\Kaleb3DWork\Kaleb3DWork.exe`. Standard users had read and execute access. Studio opened and displayed the starter robot.
- **Offline library.** The release verification code verified the hashes of all 23 shared engine files and five WebM lessons. The shared installation marker contained `family-v1`.
- **Picture engine.** The five required Visual C++ runtime DLLs were missing. After installation of the Microsoft-signed x64 runtime 14.52.37025, a direct test of `sd-cli.exe` on four CPU threads saved a valid 512 × 512 PNG. The engine reported memory warnings but finished successfully. It spent 143 seconds sampling and 208 seconds decoding. Allow several minutes on CPU. This test ran outside Studio.
- **Updater.** The 0.6.0 update client code verified the signed GitHub manifest and downloaded the compact updater. Its size (123,885,366 bytes) and SHA-256 matched. The same version was not installed again.

Before marking an upgrade as tested, check that the new version keeps the all-users registration, shared lessons and picture engine. Launch it from a second standard account, check that projects and settings stay separate, play a lesson and generate an offline picture in Studio. Printer connection and physical printing remain untested.
