# Photo spin · Windows 11 family pilot

[Watch Spin a dinosaur](https://drive.google.com/file/d/1c_PzXyExmbEHG0KpxC5lUKaKMukJWaNN/view?usp=drivesdk) · [Read the steps](Tutorials.md#spin-a-dinosaur)

In Studio, choose **Photo → Dino spin**. The app loads twelve sample views in order at 95 mm. Close the exercise to leave your project alone, or use the scan and select Undo to go back. For manual practice, extract the entire [Windows ZIP](../README.md#install-on-windows-11) and open `Spin practice.html`. Keep the `Spin practice` folder beside the page so the twelve pictures load offline.

## Make a model of a toy

1. Pick a toy that can stand still. Choose a matte background that contrasts with its feet and face. Keep the whole toy inside the frame.
2. Keep the phone still and aim at the middle of the toy. Hold the camera just above level. Turn the toy clockwise as seen from above, one hour on a clock each time, for twelve photos. Stop before repeating the first photo.
3. Open **Photo** and load the first picture. Select **Draft from photo → Photo spin**. Add the other eleven in order. Use the arrow controls to fix the order if needed. The scanner accepts 4–24 pictures. One complete evenly spaced turn works best.
4. Check every green outline. Replace a bad picture. The app highlights exact duplicate files. A sudden change in the width of opposite views can indicate inconsistent zoom. If the camera changed zoom, choose **Advanced options → Cropped pictures**. For a fixed camera, leave that option off. If a dark detail is missing, try a lighter background. Use **Reverse** if the toy turned the other way.
5. Pick the longest side in millimeters. Select **Build photo spin**. Turn the solid around and compare the orange-marked picture. Look for joined feet, a missing ear or a pointed bottom.
6. To make a wider foot, try **Undo scan → Advanced options → Flatten bottom** at 5%. Rebuild and check what the cut removed. Use **Use this scan** to keep a version. Save to **My builds**. The saved project retains the pictures and settings on this PC.
7. Check the size, first layer, supports, small details and estimated material in Flash Studio together. A silhouette score cannot verify stability or strength.

The model has one color. Outlines cannot recover paint, surface patterns or dents that never show in the outer edge. Try the editable SubQ draft for a colored interpretation of a photo. One photo of a moving animal cannot provide a full turn.

## What the computer does

The local path checks the background, extracts silhouettes, positions the views around a vertical axis and estimates a shared volume. For separately cropped views it estimates the relative scale and center. A smoothed distance field produces a closed triangle surface. The app checks the fused STL and compares real triangle projections with each input. It tests small, bounded proportion changes across all views, keeps the requested longest side and gives extra weight to the weakest angle. It rejects unsuitable or disconnected results. The optional cut changes the underside before fitting.

**Ask SubQ** appears when SubQ is enabled. It sends photo 1, the least-matching other photo and a six-view image of the current solid. The separate paid action only returns advice. Local builds and resizes do not send pictures. The editable sculpture workflow separately supports a photo-based plan, measured local adjustments and reviewed geometry changes. Save a version before experimenting.

## Evidence from controlled photographs

The local results (`output/verification/scan-results.json`) point to the full private gallery, exact study receipts, run settings and measured-surface comparisons in the model library. The ten capture sets used 132 input photos and 132 different evaluation photos. The computer only used the input group for reconstruction and fitting. Dataset previews were available during selection. This was an engineering evaluation on selected subjects, with estimated camera settings and plain backgrounds.

| Subject | Photos used | Test views | Mean test overlap | Lowest | Views above 90% |
| --- | ---: | ---: | ---: | ---: | ---: |
| Waving cat | 12 | 12 | 95.4% | 93.8% | 12 |
| Red bear | 12 | 12 | 94.3% | 90.5% | 12 |
| Rubber duck | 12 | 12 | 93.6% | 89.2% | 11 |
| Resting cat | 18 | 18 | 93.2% | 81.2% | 17 |
| Race car | 12 | 12 | 91.0% | 88.1% | 9 |
| Tugboat | 12 | 12 | 90.8% | 89.1% | 8 |
| Fire engine | 12 | 12 | 90.4% | 89.2% | 6 |
| Sitting dog | 18 | 18 | 89.3% | 77.9% | 10 |
| Frog | 12 | 12 | 89.1% | 85.3% | 2 |
| Orange truck | 12 | 12 | 78.9% | 67.9% | 0 |

The mean across all test views was **90.7%**. Giving every object equal weight yields **90.6%**. Seven of ten object averages and 87 of 132 individual views exceeded 90%. The race car needed a manual sensitivity change from 50 to 10 after three failed border checks. The orange truck lost dark details against its dark background. Both are included. The app’s on-screen score uses the pictures used to build the model. The independent test renders the frozen STL at different angles. The percentages can differ.

Eight photographed toys from [Columbia COIL-100](https://www.cs.columbia.edu/CAVE/software/softlib/coil-100.php) used twelve input angles separated by 30° and twelve test angles offset by 15°. The nominal camera used 20° elevation and a distance of nine object lengths. The two [Tohoku figurines](https://www.aoki.ecei.tohoku.ac.jp/mvs/) used eighteen input angles, with odd frames held back between them. An estimated 15° and 2.4 object lengths worked for the resting cat. The sitting dog needed an estimated 35° and 2.5 object lengths with crop correction. The evaluator separately segments the photos and centers and uniformly scales each silhouette to a 512-pixel canvas. It divides the common area by the area occupied by either outline. Lighting, tight framing, reflections, small source images and camera estimates affect this measure.

After the meshes were frozen, a separate comparison aligned the Tohoku reference surfaces with a single overall scale and rigid pose. At 32,000 surface samples per side the mean two-way nearest sample distance was 3.52% of the reference span for the cat and 3.30% for the dog. The larger of the two directional 95th percentiles was 22.56% and 12.56%, respectively. Local errors can be substantial. These numbers do not establish true dimensions.

## SubQ comparison

The waving cat, frog and fire engine also received front-and-right SubQ drafts. Their mean overlap on the same 36 held-back angles was 73.9%. The optional six-view revisions averaged 74.1%. Twelve-view local scans of those three averaged 91.6%. The comparison changes both the method and how much the system can see. The [rabbit](https://commons.wikimedia.org/wiki/File:Rabbit_in_montana.jpg) and [elephant](https://commons.wikimedia.org/wiki/File:African_Bush_Elephant.jpg) used a single wildlife photograph each, so the gallery only shows visual comparisons. When backgrounds were ambiguous, the app kept the original for the artist to compare with the review option.

Twelve live Savant 1.5 requests completed normally. Five created drafts, five reviewed six mesh views and two inspected the finished animal figurine scans. The new draft and editing prompts use fewer instructions and a 24,000-token cap including reasoning. The separate scan tip has a 9,000-token ceiling. Larger ceilings may permit higher costs. An earlier [14-call study](RealPhotos.md) had five truncated responses. Different subjects and a small sample prevent a conclusion about general failure rates.

## Reproduction on the development Mac

Use the library Python environment and the frozen input packets in the study root’s parent. Choose a fresh output folder. The Windows application has no Python requirement.

- Run `node --import tsx scripts/scan-benchmark.mts RUN PACKET.json` for each packet. The runner checks photo hashes, applies the same JPEG conversion as the desktop, renders the six views and writes the design, STL, editable 3MF and receipt. No provider is contacted.
- Run `scripts/scan-assess.py RUN/ID PACKET.json --slice` with the library interpreter. It uses the fixed camera, hashes and input split. Test view selection occurs after freezing. The native Mac Flash Studio check records the AD5X 0.4 mm profile and filament colors.
- Run `node scripts/scan-check.mjs PACKET.json` with KALEB_ASAR set to the packaged archive for the duck or practice dinosaur. The test uses an isolated profile. The duck replay (`output/scan/result.json`) and practice replay (`output/spin-practice/result.json`) check reopening and resizing. The practice test also checks the bottom cut.
- The working library keeps independent assessments, comparison scripts, recipes, failed attempts and source credits. Use the study gallery locally. The Windows kit contains the synthetic dinosaur views. It excludes the research photos, measured reference meshes, provider replies and personal credentials.
