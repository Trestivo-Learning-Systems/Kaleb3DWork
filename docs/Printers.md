# Add another printer

Choose **Printer help → Printers → Add printer**. You can also open **Settings → Printer profiles** or choose the current printer at the top of Studio and select **Add or switch printer**.

1. Give the printer a unique name. Use your printer manual or the slicer’s machine preset to look up the usable print area. Use millimeters.
2. Pick a rectangular bed and enter its width and depth, or pick a round bed and enter its diameter. Enter the printable height, installed nozzle size and number of available spool slots.
3. Pick **Flash Studio** for a machine that your installed Flash Studio supports. Otherwise choose **Other slicer · Save a file**.
4. Select **Save printer**. The new printer becomes active. Confirm its name at the top of Studio. Open **Spools** and copy the color, material, brand, diameter and temperature ranges from each spool label.

Switch printers from the list. You can copy an existing profile, edit your own or remove one after confirmation. Each Windows user has a separate list. Each printer keeps its own spool notes. Removing a profile removes its notes. Saved models stay in the library. The built-in AD5X always remains available.

## Compare nozzles

In **Printer help → Printers** or the print handoff guide, open **Compare nozzle sizes**. The size marked **Selected profile** is the one Workbench is currently using. Looking at the other sizes leaves the selection as it is.

| Nozzle | Good for | Rough starting point |
| --- | --- | --- |
| 0.2 mm | Tiny lettering and miniatures on a compatible printer | 0.4 mm wide details, 0.10 mm layers |
| 0.25 mm | Fine lettering and small AD5X models | 0.5 mm wide details, 0.12 mm layers |
| 0.4 mm | Most toys, tags and everyday builds | 0.85 mm wide details, 0.20 mm layers |
| 0.6 mm | Chunky parts and thick walls | 1.2 mm wide details, 0.24–0.30 mm layers |

Flashforge lists 0.25, 0.4, 0.6 and 0.8 mm for the AD5X. The fine option for this printer is 0.25 mm. [Flashforge AD5X nozzle assemblies](https://www.flashforge.com/products/flashforge-nozzle-assembly-for-ad5x/)

Use the slicer presets available for the installed nozzle and material. These widths are starting points for letters, raised details and thin walls. Slice the model and check that those details appear in the layer preview.

If an adult installs a different AD5X nozzle, choose **Printers → Copy** beside the built-in AD5X. Give the copy a name such as **AD5X 0.6 mm**, enter the installed diameter and save it. Select the matching machine and nozzle preset in Flash Studio. The built-in **AD5X 0.4 mm** profile exports the Flash Studio project. Your copied profile exports a portable 3MF with geometry and colors.

## Before printing

The bed display, size check, spool count and handoff guide follow the selected profile. The check uses the model’s current orientation. On a round bed it checks every corner of the bounding rectangle, so a round object may fit even if the app suggests a smaller size. Check any excluded areas, supports, brims and color-change towers in the slicer. If a model is too large, the app blocks the direct Flash Studio handoff. You can save a file for inspection.

Custom profiles are planning aids. Their portable 3MFs carry the geometry and colors. In Flash Studio or your preferred slicer, choose the exact machine, nozzle, plate, filament and process preset. For another slicer, select **Save 3MF for my slicer** and import the file yourself. STL is available for a single solid. The built-in AD5X exports a Flash Studio project with its printer settings. Workbench does not start prints or alter printer firmware.

The general design limit is 180 mm and the imported-model editor limit is 210 mm. The editor supports four colors. A bigger printer profile does not change those limits.
