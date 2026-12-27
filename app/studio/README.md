# Arko floor plan studio

Open `/studio` to edit the sample or upload a drawing. The browser processes the plan locally. The app serves PDF.js from `/plan-worker` and does not send the file to that endpoint. Reloading the tab clears the editing session.

## Getting a good fit

1. Upload a PNG, JPEG, WebP or PDF up to 25 MB. For a PDF, select one page. Use one floor per import.
2. Rotate the street side to the bottom. Try **Auto align** for tilted scans, then crop out dimensions and title blocks. For white lines on dark paper, invert the background first.
3. Enter the real width of the cropped drawing in metres. Alternatively, select **Measure**, drag across a known distance, enter that length, and apply the calculated width.
4. Review the green wall overlay and amber object estimates. Raise the ink threshold to include lighter lines. Raise the minimum stroke to exclude thin annotations. **Join double-line walls** merges nearby parallel faces up to 30 cm apart. Thin outlines may need a minimum stroke of 1 px.
5. Import and compare against the original using the reference opacity control. **Adjust import** opens the source again. Re-importing replaces edits and can be undone.

Detection works best with straight, horizontal and vertical walls. It uses pixel runs, connected shapes and gaps. Furniture types and opening sizes are estimates. Verify the drawing before using its dimensions. A plan with no clear enclosure gets a rectangular work surface. Gable roofs need a nearly rectangular enclosed outline.

## Navigation and export

- **Exterior** includes the roof. **Interior** removes it. Drag to orbit, pinch or scroll to zoom, and use the map icon to look straight down.
- In **Walk**, drag to look and move using WASD, arrow keys or the on-screen controls. With **Select** active, tap the plan to move to a different room.
- Switch between Neighborhood, Woodland and Studio in the scene menu. The sun icon changes the outdoor lighting. The detailed landscape and PNG export use WebGL 2.
- GLB carries materials and textures. OBJ exports geometry in metres. Use Interior for an open-top model. Surrounding scenery appears only in PNG captures. Exports are separate from the editable session.

## Verification

Run `npm test` with a Node version that can execute TypeScript directly, followed by `npm run lint` and `npm run build`. The geometry suite covers wall extraction, scan alignment, scale-based gap filling, opening placement, footprint filling and camera placement.
