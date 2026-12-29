# Geometry recipes and export checks

The offline recipe module lives in `src/geometry/index.ts`. It accepts the bounded `Design` contract, creates millimeter-based Three.js geometry, fuses the overlapping volumes with Manifold WASM, and returns the color-separated result for preview and 3MF export.

## Starter models

| Recipe | Construction and print intent |
| --- | --- |
| Sunny Robot | Chunky feet and limbs, rounded teal head and body, navy visor with a mint face, orange accents, and an antenna with an overlapping stem and cap. Its face and color regions are Boolean solids. |
| Rocket | Upright body, tapered nose, two broad fins, and an engine base. The fin depth changes with the strength slider. |
| Name tag | Flat plate, through-hole near one end, low-relief block lettering, and a fused keyring eyelet. Labels accept up to seven uppercase letters, digits, and spaces. |
| Spinning top | Broad rounded crown, tapered body and a flat-ended finger handle. The handle width and height follow the strength slider. |
| Vase | Z-up radial section profile with a Boolean inner cavity, a closed bottom, and a reinforced wall. The body is a freestanding hollow vessel. |
| Tray | Rounded outer body with a subtractive cavity. The cavity reaches above the top to leave an open tray. |
| Custom | The AI is prompted for at most 18 parts. The local builder supports up to 32 bounded boxes, spheres, Z-up cylinders and Z-up cones, with four palette indices. Each solid is unioned and detached positive shells are rejected. |

`size` is the requested overall long dimension and is clamped to 20–180 mm. Minimum effective sizes are 80 mm for the robot, 70 mm for the tag and vase, and 45 mm for the rocket, top, and tray. A too-small request is raised and recorded in `warnings` so small printable details stay near 1.2 mm wide. Custom designs keep the requested 20 mm minimum and reject primitive features that scale below 1.2 mm. The default detail setting is 58. Defaults are 124 mm for the robot, 90 mm for the vase, and 70 mm for other starters.

`detail` is a 0–100 strength/detail control. For the robot it changes antenna thickness and adds the forehead crest, chest stripes, and cheek bolts at 20, 55, and 80. It adjusts rocket fin thickness, tag plate thickness, top handle thickness, vase wall thickness, and tray wall/floor thickness for those recipes. The name tag also embosses its block text 1.2 mm above the plate.

## Raised picture tile

The offline picture tile is a distinct option after opening a photo. The full image keeps its aspect ratio and orientation. Image top becomes +Y and the back lies on Z=0. One scale fits a user-selected longest side of 45–180 mm. Dark areas rise up to 2.4 mm above a 1.6, 2.0 or 2.8 mm thick base. The two indexed surfaces and connected perimeter form one watertight body. Lightness encodes a texture only. This option has no inferred depth or hidden side. A model cannot silently select it for a freestanding subject. Very faint or extreme-aspect pictures need a different source.

The developer fixture stores the exact reference, pixel grid, orientation, scale, byte hashes, STL and AD5X project. The desktop reads a local JPEG via Chromium canvas. The independent development fixture uses Sharp for sampling and records those sampled bytes separately. A different JPEG decoder or resampler can change detail.

## Geometry evidence

The generator performs these checks before returning a design.

- Three.js input coordinates are checked for finiteness and for closed triangle-edge incidence after welding shared seam vertices at 0.00001 mm precision.
- Manifold converts each positive volume to a robust solid, unions same-color pieces, subtracts designated cavity volumes, then makes color regions mutually disjoint in priority order. The vase cutter extends past the outer rim, and is excluded from size measurement.
- The all-color union must have exactly one positive oriented shell and positive net volume. Negative oriented inner boundaries are permitted for a real hollow cavity. The exported binary STL is checked again after writing, including closed edge counts and exactly one positive shell.
- Color meshes are checked for closed, nondegenerate triangle shells. STL export writes the retained one-piece all-color union, then parses the exact binary bytes to check facet count, finite vertices, degenerate triangles, welded edge incidence, shell orientation, and positive volume.
- 3MF stores per-color, non-overlapping mesh objects under a single component assembly item. It uses a four-entry maximum base-material palette and millimeter units.

The regression suite checks the vase by shooting a vertical ray through its opening. The first hit is the bottom floor, which catches an accidentally capped cavity. It also checks all recipe families at requested sizes 45, 60, 85, 100, and 120 mm, the robot detail thresholds, output bounds, and STL/3MF packaging.

These checks establish digital mesh validity and native file structure. They do not claim a successful native Flash Studio slice, material mapping, or physical calibration. Inspect the 3MF filament preview and IFS channel assignment against the AD5X spools before printing.

## Balance and wear

The checkup reads the actual fused STL. It integrates signed tetrahedral volumes and first moments under a uniform-density assumption. It finds the convex hull of near-bed downward faces, then measures the shortest signed distance from the projected center of mass to a supporting edge. A negative distance suggests a tip risk. A narrow margin relative to the center height suggests a broader base or lower top. Tests cover a centered block and an unbalanced cantilever. Infill, contents, purge volumes, flexible parts, friction, forces and physical tests are separate. The color and finish of the preview are illustrative.

## Provenance and limits

The recipe strategy follows `/Users/djame/Documents/3D Models/Modeling Toolkit/Reference Guided V1/Modeling Workflow.txt`. In particular, it uses bounded design parameters, preserves a real cavity, keeps mesh and printer evidence separate, checks STL roundtrips, and grounds geometry in closed solids. The vase profile applies the workflow's `section_loft` idea of defining a freestanding form from vertical sections with retained depth, expressed as a radial section for a vessel. The robot and toy recipes are purpose-built app geometry. No user-library model files or toolkit scripts are modified, and the current app uses no external service for geometry generation.

Run `npm run test -- tests/geometry.test.ts` for the geometry regression suite and `npm run check` for TypeScript checking.
