# Try support fins

**First experiment** — Open **Robot → Build in 3D → Check my model → Try support fins → Try a test piece**. For a model you opened, apply your changes first and choose **Check six views → Try support fins**.

The practice ledge is 32 mm long. Orange shows temporary plastic. Drag to look under the ledge. Can you spot the wide feet, thin walls and six small teeth? Switch to **Right** and zoom in. Try **Left 45°** to see which way a layer will cross the corner. Use **Back to my model** to try your own design.

## What to compare

1. Look at **Finished model** first. That estimate uses the shape in its original pose after the fins are removed. If the weight lands outside the feet, a display base or a change to the shape can help. A spinning top needs a separate check for wobble.
2. Look at **Plate contact** and **With fins**. Extra contact can help a part stay up during printing. The teeth only help after the printer reaches them. The estimates assume solid plastic. Infill, hollow areas, added weights and material changes can shift the real balance.
3. Pick an angle. Check the box with a grown-up. **Hide orange fins** lets you save the plain part at the same angle. **Show orange fins** brings the walls back. Both exports are one-color copies. The colors on screen help you see which parts come off.
4. **AD5X with the stock 0.4 mm nozzle** — Open each copy in Flash Studio. These PLA projects start with tree supports enabled. Check the actual plate, nozzle, spool and IFS settings. **X2D and other profiles** — Save the STLs, import them at 100% scale, and select the real printer, nozzle, filament and tool in the slicer. Use Bambu Studio for the X2D.
5. Slice the plain part with regular supports. On the copy with fins, try disabling automatic supports for the comparison. Step through every layer. Look for solid feet, unbroken thin walls, teeth reaching the underside, and clear space to remove the walls. If a layer starts in midair or an important spot is unsupported, change the angle or use regular supports. Keep the more reliable option. Compare time and grams for the same settings.
6. Try a small piece first. Let it cool. Ask a grown-up to help remove the fins and check the surface. Leave a stuck fin alone if it needs force.

The experiment runs locally on one joined solid with up to 100,000 triangles. It supports installed nozzle sizes of 0.2, 0.25, 0.4 and 0.6 mm. Fin placement looks for reachable ledges above the plate, tests for collisions and checks the merged STL. It may miss overhangs. Keep fins away from hinges, holes, fragile decorations, spinning tips and surfaces that need an exact fit. Use the original color project for a multicolor job.

## What happened on the test ledge

We sliced the same test ledge with PLA, a 0.4 mm nozzle and 0.20 mm layers. These are slicer estimates. Compare across a row. The two slicers account for preparation time differently.

| Printer and angle | Regular supports | Fins only |
| --- | ---: | ---: |
| AD5X, original | 20m 16s · 4.27 g | 18m 02s · 3.47 g |
| AD5X, 45° left | 26m 42s · 3.53 g | 27m 34s · 4.07 g |
| X2D, original | 24m 26s · 3.72 g | 21m 53s · 3.42 g |
| X2D, 45° left | 29m 44s · 3.38 g | 31m 18s · 3.97 g |

The upright trial used two fins and six teeth. The tilted trial used three fins and nine teeth. Sampled extrusion paths were present at all the expected feet, walls and tooth locations in both slicers. The upright trial saved time and plastic on both machines. At 45° regular supports used less of both. A load test would be needed to compare strength. Adhesion, removal, strength and surface finish still need physical tests.

The native comparison used Flash Studio and Bambu Studio on macOS. Flash Studio reported missing project colors during import. Its output listed the assigned PLA color. Bambu Studio accepted all four plates with no plate warning, though its log flagged two tool commands in the installed X2D end sequence in both modes. Re-slice each project in the current printer profile and review warnings before any print. No G-code is supplied.

The [IBD Stories demonstration](https://www.youtube.com/shorts/saWpNrzqsDE) shows the tilt near 0:32, the wide foot at 1:21 and the teeth at 1:28. See also [PrintFins](https://printfins.com/) for calibration examples. Workbench generates its own geometry locally.
