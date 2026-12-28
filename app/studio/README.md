# Arko floor plan studio

Open `/studio` to edit the sample or upload a drawing. The browser processes the plan locally. The app serves PDF.js from `/plan-worker` and does not send the file to that endpoint. Reloading the tab clears the editing session.

## Import and review

1. Upload a PNG, JPEG, WebP or PDF up to 25 MB. Select one page for a PDF. Use one floor per import.
2. **Automatic** checks the background and alignment, then compares traces made at different ink contrasts and stroke widths. It favors connected walls, plausible openings and an enclosed footprint. When a clear plan occupies a small part of the sheet, Arko reads that area again from the original image. **Full sheet** restores the margins.
3. The preview shows walls in green, repaired gaps in blue and estimated objects and openings in amber. **See original** hides the overlay. Turn off **Repair small gaps**, **Join double-line walls** or **Suggest objects & openings** to compare the results. Automatic object suggestions leave the wall mask intact.
4. Set **Drawing width** to the width of the visible crop in metres. To calibrate with a known dimension, select **Measure**, drag across that distance, enter its length and apply the calculated width. This changes which gaps qualify as openings. Rotate the street side to the bottom.
5. **Manual** exposes the ink threshold and minimum stroke. A higher threshold includes lighter ink. A higher minimum stroke excludes thin symbols and notes. Crop out other floors or title blocks if needed. **Import plan** uses the latest completed preview. **Adjust import** reopens the source with your settings. Undo restores previous edits.

**Read English labels** uses a local Tesseract worker. The browser downloads its English model from the app on first use. **Review** lists spaces and objects. Select a detection to change its type or remove an unwanted object before import. Scores describe the strength of the evidence and are not calibrated probabilities. Check suggestions below 70%, especially in unlabeled drawings. Changing the detection settings resets corrections.

The import stores wall rectangles and room contours in image pixels, with a metres-per-pixel conversion. Object centres use the same grid. Their spans are in metres and rotations use quarter turns. Door arcs indicate a supported swing. A room can contain multiple uses, but only one name is assigned per enclosed region.

Analysis runs in a local worker when available. A change to the page, crop, scale or detection settings invalidates the old result. For drawings with no reliable wall pattern, **Trace manually** opens the source in the editor with the Wall tool active.

The reader works best with plan views and mostly horizontal or vertical walls. It can recover straight angled walls attached to the main structure. Curves, perspective photos, dense hatching and unusual symbols may need manual edits. Printed dimension candidates are shown for reference. Use Measure to set scale because the reader cannot reliably associate every number with a dimension line. A plan without a clear enclosure gets a rectangular work surface. Gable roofs need a nearly rectangular enclosed outline.

## Navigation and export

- **Exterior** includes the roof. **Interior** removes it. Drag to orbit, pinch or scroll to zoom, and use the map icon to look straight down.
- In **Walk**, drag to look and move using WASD, arrow keys or the on-screen controls. With **Select** active, tap the plan to move to a different room.
- Switch between Neighborhood, Woodland and Studio in the scene menu. The sun icon changes the outdoor lighting. The detailed landscape and PNG export use WebGL 2.
- GLB carries materials and textures. OBJ exports geometry in metres. Use Interior for an open-top model. Surrounding scenery appears only in PNG captures. Exports are separate from the editable session.

## Verification

Run `npm test` with a Node version that can execute TypeScript directly, followed by `npm run lint` and `npm run build`. The geometry and analysis suites compare wall masks with known layouts, exercise scan alignment, repairs, furniture and openings, and check footprint filling and camera placement.
