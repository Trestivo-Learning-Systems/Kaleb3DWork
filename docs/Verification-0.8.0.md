# Kaleb’s 3D Workbench 0.8.0 for Windows 11 x64 · historical notes

[Get the current Windows kit](https://drive.google.com/file/d/1qKPyP8OCcABquDK6T9kXJ5IjY4-UBA-C/view?usp=drivesdk) · [Installation](../README.md#install-on-windows-11) · [GitHub release](https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/releases/tag/v0.8.0) · [Previous release](Verification-0.7.1.md)

## Try it

Choose **Photo → Draft from photo → Draft and refine with SubQ**. Start with a picture of one object or a design you made in Workbench. Set the size and tell SubQ which details matter. Check the green outlines before spending credits. A right-side picture helps with depth. A rear photo and an extra front photo for an angled main view are optional.

When a better fit passes the checks, compare **First shape** and **Closer fit**. Rotate the model and look for missing parts and tiny feet. Choose **Use this model** and save a copy. See the [illustrated workflow and evaluation](RealPhotos.md).

For an existing editable photo sculpture choose **Revise with SubQ** or **Refine from photos**, then **Refine on this PC → Start local refinement**. Local refinement uses no key or credits. It works on the CPU and needs no separate tools. The optional extra front and rear references stay on the PC. SubQ can receive the main and right photos, your instructions, the parts and six renderings when you choose the online workflow.

## What changed

- A new photo fit adjusts one continuous surface to the confirmed outlines. It limits motion and rechecks the rebuilt solid, footprint, volume and balance before offering a change.
- Parts remain editable. Recoloring, resizing and rotating preserve the fit. A shape edit clears the old adjustment. Refit after a change. Recovery can keep the underlying design when optional photo data is damaged.
- SubQ can describe tapered forms and more complex subjects. A live response used a yes or no value for rounded box corners. The app now maps that form to a bounded radius and still rejects malformed sizes and unsupported fields.

## What the scores mean

Outline overlap measures the common area divided by the combined area of the two silhouettes. Cameras are estimated once per run. A high score cannot establish hidden geometry, colors, strength or print quality.

In the packaged app, an existing detailed beagle plan improved from **85.2% to 90.9%** with the original picture alone. A separate fit with three additional generated references averaged **91.8%**. All four pictures were used to adjust the model. The additional images are concept views of the same subject, so this test does not establish accuracy on unseen photos.

| Picture used in the four-view test | Start | After |
| --- | ---: | ---: |
| Main picture | 85.2% | 89.3% |
| Right | 91.5% | 93.7% |
| Front | 89.2% | 92.2% |
| Rear | 88.7% | 91.9% |

Starting from a different, freshly generated SubQ plan changed the result. The recorded rounded-box draft replayed in the packaged app improved from **73.9% to 77.9%**. The packaged tests used recorded or supplied plans and simulated network responses to isolate local changes. Live SubQ calls separately exercised the draft and six-view review code.

The full review of another new draft started at **66.5%** and finished at **70.9%** on the source image. For reproducibility, the first two real SubQ replies were reused only after matching their exact request digests. A third request reviewed the updated six-view sheet.

A separate study used a reading lamp, armchair and swivel chair. On 12 real photographs withheld during fitting, the average rose from **61.9% to 76.9%**. Eleven improved. A rear chair view got worse. See [method and results](RealPhotos.md).

## Release checks

- Type checking, 291 automated tests and the dependency audit passed. [Adversarial checks](AdversarialQA.md) included cancellation, malformed replies, a disconnected part and damaged saved projects.
- The Windows x64 packages passed archive checks. Electron on macOS exercised the application code from the Windows build in isolated profiles, including 36 QA Buddy cases, 15 desktop checks, update retention, profile migration from 0.7.1 and all five video lessons. The video resume check timed out once during parallel QA. It passed four consecutive reruns on the same package, including all 31 steps.
- The prepared one-picture and four-picture projects and the rounded-box replay each reopened without an API key and exported a byte-identical STL after restart. Flash Studio on macOS sliced all three color projects with the AD5X 0.4 mm profile, plus 93 sample projects. No job went to a printer.

## Installing

For 0.6.0 or later, save your work and choose **Settings → Check for updates → Download update → Restart and install**. An administrator approves an all-users upgrade. For first installation or repair, extract the full ZIP. The [update guide](Updates.md) explains shared assets and account-specific data.

The app verifies a signed update manifest. The Windows installers have no Authenticode signature, so Windows may show an unknown publisher. The build and tests ran on macOS. Native Windows setup, elevation, speed on the NucBox and physical printing remain unverified.

## SHA-256

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| Kaleb3DWork-Setup-0.8.0-x64.exe | 1,880,768,960 | `c3cacdb2ecd87dfd5b64af72d3bd1d522ed0be115d32cc2d43743c805933e076` |
| Kaleb3DWork-Windows-0.8.0.zip | 1,953,749,141 | `ba51f7e09c4b7e49f174b1a25a569d4db7aa1a312d3f08ae3a9e37b1e68fa9ae` |
| Kaleb3DWork-Update-0.8.0-x64.exe | 156,447,667 | `0e43b41265b34e9e563bab45c79e35105fa73205c6e02a126c552ea1c5cdd7cc` |
| Workbench-Samples-0.8.0.zip | 33,061,930 | `bec2c6095829eaeea422a711ab6220b81c332fbc0df9359e8381807667258d89` |
