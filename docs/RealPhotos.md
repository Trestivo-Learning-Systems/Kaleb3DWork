# From two photos to a better miniature

Open [the side-by-side gallery](../output/verification/real-photos.html) or [the model picker](../output/real/compare-models.png). The gallery works offline and includes both six-view sheets, all source photographs and overlays. Choose a photo or view to enlarge it. Press Escape to go back.

## A first challenge

Take a front picture and a right-side picture of a favorite desk object. Put it on a plain background. Leave a little empty space around every edge. Keep the camera at the same height. Ask “What will be hard to see from the front?” Choose one feature to protect in the description and set the longest dimension in millimeters.

Choose **Draft and refine with SubQ**. Inspect the green shapes before pressing **Start auto refinement**. The selected photos, description, shape list, repair notes and generated mesh views can go to SubQ. The full review can use up to three requests from scratch or two when starting from a model. Turn on **Save credits** to allow a draft and one review or repair, or one review or repair on an existing model. **Stop after this step** prevents subsequent requests. The provider can still charge for an in-flight request.

Look at the top and back of **First shape** and **Closer fit**. **What I measured** shows the dimensions, estimated plate contact and an approximate balance check. A **Detail idea** lets the artist inspect an edit with little effect on the outside shape. If the studio reduces shadows on a neutral backdrop, inspect the feet, gaps, and edges. Select **The green outlines look right** to allow scoring. Leave it off to compare by eye. **Use this model** commits the choice to the project. Undo restores the previous project.

Use **Find my colors** to suggest a palette from the subject on your PC. The bundled quantizer reduces similar colors to a short list for the selected printer’s slots. **Use these colors** adds the palette to the draft description. The lighting, filament, and slicer can all affect the final match.

## How the workshop decides

1. SubQ proposes editable parts in a bounded data format. The app builds geometry locally. It checks individual colors and the fused binary STL. Small, disclosed overlap adjustments can join neighboring parts. A failed model stays out of the export flow.
2. Before drafting, the app measures the outline. For an angled view it can describe the apparent footprint and proportions without treating them as real object depth. It registers the first usable mesh to the photos and keeps the estimated cameras fixed for the review. Each model is centered and scaled uniformly. The overlap score counts common silhouette pixels divided by the pixels in either outline.
3. A review sends the selected photos plus the actual front, right, back, left, top and angled mesh renderings. Locally measured bounds, estimated contact area, and center-of-mass position relative to the support area describe the current mesh. When the registered silhouettes differ, horizontal comparisons show where the photo and mesh edges sit at several heights. SubQ returns observations and indexed changes. Rejected ideas can guide a second review. Lost parts, changed cuts, altered display bases and substantially worse support or volume disqualify an automatic edit.
4. Local search can change overall proportions, the height of features, depth, lean and width. The app tests each promising plan as a new solid. The mean overlap must improve by more than 0.2 percentage points, with at most 0.4 points of loss on a supplied view. Tiny flat contacts may be added to point feet when the combined result still improves on the first model and has measurable support. These checks do not establish strength, adhesion or stability in use.
5. A failed review preserves the valid model and any earlier gains. Provider failures never trigger an unbounded retry. The user keeps the final decision.

## Evaluation on real photographs

The photos come from [Amazon Berkeley Objects](https://registry.opendata.aws/amazon-berkeley-objects/), © Amazon.com under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The team used the original turntable photos, scaled display copies and silhouette annotations. No catalog geometry was used. Credit and changes accompany the models. Only front and right pictures were sent for each object. Four other angles were reserved for evaluation. The first armchair needed an overlap adjustment before a valid first STL existed.

| Miniature | Six-view mean before → after | Four unseen views before → after | Final solid support margin | Final slice estimate |
| --- | --- | --- | --- | --- |
| Reading lamp | 44.1% → 66.9% | 42.9% → 66.1% | 8.8 mm | 10 h 19 min |
| Armchair | 83.0% → 88.4% | 82.9% → 87.6% | 29.9 mm | 8 h 55 min |
| Swivel chair | 60.6% → 77.0% | 59.9% → 76.6% | 31.0 mm | 7 h 55 min |

A separate evaluator projects the exported STL using a fixed 8° elevation and a camera distance of six times the longest dimension. It estimates foreground independently. Camera calibration and the original product dimensions are unknown. The app’s own preview scores can differ. Mean overlap across 12 unseen views rose from 61.9% to 76.8%. Eleven improved. The rear armchair view lost 0.99 percentage points. Across all 18 views, the front armchair view also decreased by less than 0.01 points.

The lamp’s upper joint and shade moved forward while the middle joint moved back. Its arm is intentionally thick, and the shade angle remains approximate. The armchair design retains an oval cushion. A rectangular alternative was offered for visual comparison. The swivel chair has higher armrests and small flat spots on the five wheels. The new lamp balance margin fell from 16.7 mm to 8.8 mm. Check the thin lamp knob and lever, armchair seam, small wheel contact areas and supports with an adult.

This is a small development study. Repeated tests on the same objects informed the software. The unseen views were never inputs to the app or provider. The numbers measure approximate silhouette agreement. They do not measure hidden detail, strength, color match or general performance on arbitrary photos.

An additional [offline classroom exercise](../output/verification/real-crops.json) used six very small, tightly cropped mug and scissors images from the [University of Washington RGB-D Object Dataset](https://rgbd-dataset.cs.washington.edu/dataset/), Kevin Lai, Liefeng Bo, Xiaofeng Ren and Dieter Fox, ICRA 2011. The outline detector declined all six. They were never uploaded or included in the Windows transfer.

## Reproducibility

The [live test receipts](../output/verification/real-calls.json) cover 14 Savant 1.5 requests across development. Nine completed. Five reached the generation limit. The final swivel review stopped at the limit after a successful first revision. The valid geometry and local corrections were retained. Version 0.3.0 allowed 15,500 generated tokens for a plan and 18,000 for a review. Version 0.4.0 allows 24,000 for each. See the [multi-angle follow-up](PhotoSpin.md). Reasoning shares the generation limit. See [SubQ Chat Completions](https://docs.subq.ai/endpoints/chat-completions-api/).

The [final replay](../output/verification/real-results.json) revalidates the recorded replies with the release source. All six mesh sheets match the images sent in the corresponding live requests byte for byte. The renderer workflow was also tested separately with the packaged archive and isolated provider replies. The final results combine recorded cloud replies with local fitting.

On the development Mac, set KALEB_TEST_BROWSER to the Playwright Chromium executable and run `bash scripts/real-suite.sh` after Windows verification. The command requires the authorized reference library, recorded answers, the library Python environment and Flash Studio. It creates a fresh timestamped run. No API key is needed. Keep the 3MF, STL, editable design, reference packet and verification hashes together in the model library.
