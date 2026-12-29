# Make a downloaded model your own

1. Download a model or project from the Flash Studio marketplace. Keep the original and check the creator’s remix and sharing terms.
2. In Kaleb’s 3D Workbench, press **Open model**. Pick **Downloads**, an available archive folder or **Browse any folder**. You can also drop one file inside the box. The app checks for common folder names. Flash Studio’s actual download location can vary.
3. Pick a file inside the ZIP, then an object in the project if asked. Check the original size in millimeters. Files stay on this PC during normal editing.
4. Try a new color. Adjust the longest side or turn the model a quarter turn. Choose **Apply changes**. Drag to turn the model, use Top to check a hole and use Undo to step back.
5. In **Details**, stretch one direction, cut the bottom flat, add a display base or make a vertical hole. A platform can lock moving pieces together. Shrinking a model changes its gaps and wall thickness. Check the edited size carefully.
6. For a suggestion, choose **AI helper** and describe one change. **Share views & suggest** sends six rendered views, measurements, current settings, colors and your request to SubQ. It uses credits. The original file, its printer settings and its path stay on the PC. Read the idea before pressing **Try this change**. You can undo it.
7. **Save copy** stores an editable version under **My builds → My model copies**. The last applied edit is saved there automatically. **Save 3MF** creates a new AD5X project. Pick a new filename each time. STL export requires one valid solid and loses colors.
8. Select **Check six views → Flash Studio guide**. Inspect the new project in Flash Studio. Review supports, material, plate, IFS slots, clearances and the layer preview with a grown-up before printing.

## What carries over

The editor accepts ZIP, 3MF, STL and geometry-only OBJ files up to 64 MiB, with up to three ZIP layers. A project may contain many build objects. Pick one at a time. The reader keeps supported component transforms, units and mesh colors. Three-dimensional meshes must pass local checks, fit within 210 mm on each axis and use up to four print colors. The input limit is one million triangles. Out-of-range starting sizes are adjusted for preview.

Custom [printer profiles](Printers.md) save portable geometry and colors. Select your actual machine and material in the slicer. A new imported AD5X project starts with stock 0.4 mm nozzle and PLA settings. Original G-code, printer commands, support painting, modifiers, plate layout, OBJ textures and custom slicer profiles do not transfer. Painted faces can become one dominant color per mesh. Negative volumes, malformed geometry, password-protected archives and sliced-only downloads need a different source. If a part fails validation, repair or export a closed solid in the source editor and try again.
