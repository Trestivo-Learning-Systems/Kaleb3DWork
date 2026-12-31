# Kaleb’s 3D Workbench 1.0.1 for Windows 11 x64

**December 31, 2026** · [Windows kit on Drive](https://drive.google.com/file/d/1qKPyP8OCcABquDK6T9kXJ5IjY4-UBA-C/view?usp=drivesdk) · [GitHub release](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/releases/tag/v1.0.1) · [Previous release](Verification-1.0.0.md)

## Watch an offline lesson

Open **Videos** and pick a lesson. All eight play directly from the app, including after an in-app update. Watching needs no account, internet connection or AI credits. Each lesson has Libra’s Nina narration, background music and timed captions. The first five recordings show the earlier app name.

- **6 · Design lab with Biscuit** — Change both ears together, undo the change and look inside the model.
- **7 · Put a name on a model** — Try the paw from the kit or a model you already have. Add raised letters and save a copy.
- **8 · From photos to a 3D pup** — Compare four outlines and refine the shape on your PC. The recording uses a saved draft and a simulated AI review. Live AI requests need a connection and may use credits.

Pick a step to replay it. Lessons 5 through 8 also offer chapter buttons. Close **Videos** to try the step and reopen it during the same session to continue. To watch elsewhere, use **Open in Drive** or the eight MP4s in the extracted ZIP. [Browse all eight lessons](Tutorials.md)

## Install or update

**Already on 0.6.0 or later?** Save the open project. Choose **Settings → Check for updates → Download update → Restart and install → Close and update**. Keep the original installation scope. An administrator approves a shared installation. The update is about 223 MB. You can keep the existing picture engine and saved projects. [More about updates and storage](Updates.md)

**New PC, repair or 0.5.1 and earlier?** Download the full ZIP, choose **Extract All** and read **Start Here.txt**. Run `Kaleb3DWork-Setup-1.0.1-x64.exe`. For a shared PC, choose **All users** with administrator approval. Open Workbench from the intended Windows account. Install Flash Studio separately. The kit includes an illustrated guide and four example designs in 3MF and STL.

Workbench verifies a signed update manifest and checks the downloaded file. The Windows executables lack an Authenticode signature, so Windows may show an unknown publisher. Keep Windows protections enabled.

## Release checks

- All 338 tests in 42 files passed, along with 15 desktop smoke checks and 36 QA Buddy cases.
- Both packaged app archives played all eight lessons with network requests blocked. Checks covered decoded sound and video, all 102 step captions, 24 chapter buttons, keyboard navigation, pause, seek, restart, closing and resuming, and a 950 × 640 window. A simulated missing recording left the written steps available. Rapid switching preserved the open project. Optional Drive links were checked with a simulated browser.
- Opening a 1.0.0 test profile with the 1.0.1 update preserved a saved project and spool note. The second profile remained separate. Checks covered both private and shared resources.
- Windows package inspection checked the x64 binaries and installer contents. The full ZIP was read back and each file compared to its source. The compact update includes the eight offline lessons and reuses the installed picture engine.
- The badge, paw, name block and Biscuit examples sliced in Flash Studio for the AD5X and in Bambu Studio for the X2D with 0.4 mm nozzles. The X2D checks used single-color exports.

Playback and upgrade tests ran the packaged app archives in Electron on macOS. Native Windows setup, administrator prompts and physical prints remain untested for this release.

## SHA-256

Drive serves the current full kit at a stable link. These checksums apply only to the filenames below. In the Windows download folder, use `Get-FileHash -Algorithm SHA256 .\Kaleb3DWork-DesignLab-Windows-1.0.1.zip` and compare the result before extracting. [Download the current checksum](https://drive.google.com/file/d/1smtO8b_vGdkJGkqx7JtGuJ9XDNg6LB0l/view?usp=drivesdk)

| File | SHA-256 |
| --- | --- |
| Kaleb3DWork-DesignLab-Windows-1.0.1.zip | `5934c715f73918110b55941441185d11bb8b41df5819a9d20faf5b370b67ac68` |
| Kaleb3DWork-Setup-1.0.1-x64.exe | `cf1254b83ea696ee8b98e71ed0895beddd9a917519e2da0db2c07caa0cbca97f` |
| Kaleb3DWork-Update-1.0.1-x64.exe | `bb3850d908b23baa26760ad3ee1d3e23c20ffec217bbdfa947b9efd3acf91941` |
| Workbench-Samples-1.0.1.zip | `0719c4b681713d9ee9d39f99c8c23e6bc39b1066b60d971096fc8a77f43eb1f1` |
