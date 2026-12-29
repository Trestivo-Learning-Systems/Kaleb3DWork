# Version 0.4.2 photo sculpture geometry

Photo-informed SubQ proposals use `Design.sculpt` and are built offline by `src/geometry/sculpt.ts`. The builder accepts bounded data from the app contract. It does not run model-generated code, read paths, or call network services. The recipe is valid with `kind: 'custom'` and may be used alongside regular primitive-based custom designs.

## Geometry forms

Each design may contain 1–32 named forms. Forms are assigned one of four palette indices. `mirrorX` adds the form and its reflection across the global `x = 0` plane. A form with `cut: true` is a subtractive tool applied through all positive colors.

- `ball` accepts independent X/Y/Z diameters, so a form can be a sphere or an ellipsoid.
- `box` accepts three dimensions, optional rotation, and optional corner roundover.
- `cylinder` accepts independent X/Y diameters and height, then applies the requested X, Y, and Z rotations in sequence about its center.
- `tube` accepts 2–8 `[x,y,z,radius]` points. Each pair becomes the convex hull of two radius-controlled spheres, then adjacent hulls are robustly fused into one curved solid.
- `loft` accepts 2–12 sections `[z,cx,cy,rx,ry]`, preserving independent center and X/Y radii. Shape-preserving PCHIP interpolation supplies 24 intermediate rings per interval, with capped ends.

The builder validates field counts, finite values, labels, palette indices, section order, nonzero tube segments, and per-form coordinate/radius/dimension limits. Final model features must remain at least 1 mm after uniform scaling. All coordinates are clipped below the `Z = 0` plane, the finished body is centered on X/Y and grounded, and one common scale sets the requested 20–180 mm long dimension.

## Fusion and material assignment

Manifold converts every form into a solid. Positive forms are fused, all cutters are checked for actual intersection and subtracted through all colors. Colors are partitioned from palette index 3 down to 0, so a higher index owns any overlapped volume and its visible surfaces. The all-color result must contain exactly one positive oriented shell with positive net volume. A cavity’s negative inner boundary is allowed. Detached solids fail with connected-component labels and cutter labels so the sculpture can be corrected.

`buildModel` routes `Design.sculpt` through this builder. Color parts are returned for the UI preview and grouped as one root assembly in the existing color-aware 3MF exporter. The STL exporter uses the retained full fused union and checks the exact binary roundtrip for watertight edges, finite vertices, nondegenerate facets, and one positive shell.

## Provenance and verification

Loft interpolation follows the section-driven family described in the 3D Models toolkit’s `Reference Guided V1/Modeling Workflow.txt` and `section_loft` notes. It keeps X/Y center and radii independent through the vertical sections. The curve builder uses overlapping convex hulls of sphere sections rather than voxel remeshing. This is a new, bounded app implementation. It does not modify the user’s library or import external mesh files.

`tests/sculpt.test.ts` covers a multicolor toy, a mirrored variable-radius curve, elliptical geometry, subtractive holes, below-bed trimming, loft order, disconnected solids and minimum feature rejection. Run it with `npx vitest run tests/sculpt.test.ts`. Digital validity does not replace a Flash Studio slice or physical fit, flow, color-channel, or support-removal test.

## Offline alternatives

The one-picture builder segments a connected subject against a light border. Preview the mask first. The shadow slider changes the color-distance threshold. Explicit hole filling flood-fills the exterior and fills enclosed white patches on a copy of the mask. The distance to the outline defines curved faces. A fixed sampling depth keeps triangle connections consistent as the requested thickness changes. After meshing, the Y axis scales to the chosen 15–65% of the longest dimension. The resulting front and back are symmetric.

Two straight-on pictures form a rounded visual hull from the intersection of their silhouette distance fields. Both paths check a grounded connected body, positive volume, edge topology and exported STL. Neither path can infer hidden recesses. A fragment stops the build. Ordinary photos are uncalibrated. The app's on-screen overlap score is an aid to comparison. Independent validation uses the calibrated synthetic references and the actual exported triangles.

The part editor supports moving, duplicating, deleting, resizing, bending paths, coloring or cutting. Display bases are editable parts. Adding a base requires a higher solid-body balance margin of at least 1 mm after rebuilding. A center of mass from a solid mesh can differ from the sliced print with infill, walls, varied materials and supports.


See [Real-photo refinement](RealPhotos.md) for camera estimation, budgets, proposal checks, recovery and independent evaluation.

For the separate local visual hull builder, camera settings and comparison limits, see [Photo spin](PhotoSpin.md).
