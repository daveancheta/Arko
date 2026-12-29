# Arko floor plan studio

Open `/studio` to edit Garden House or choose **New blank plan** from the project menu. Draw walls and place objects directly in the editor. Reloading the tab clears the editing session.

## Drawing and storeys

- **New plan** opens a blank workspace. Drag opposite corners with **Room** or draw horizontal and vertical segments with **Wall**. **Snap** rounds points to the nearest 10 cm before conversion to the drawing grid.
- **Floor** adds rectangular surfaces to the slab. **Cut out** creates an opening such as a stairwell. **Auto** restores the automatic footprint. The wall eraser works independently.
- **+ Floor** adds a blank storey at the top. The copy button duplicates the selected storey and the trash button removes it. The grey outline shows walls on the floor below. Width is shared across the building. Height, walls, finishes and objects are separate per storey.
- Use the grid button beside the object selector to browse the library. Select an object and tap the drawing. The coordinate fields measure the centre from the upper left in metres. Width and depth follow the object when rotated.
- **Exterior** displays and exports the stack. **Interior** and **Walk** isolate the selected floor. Switch floors using the floor selector. Stairs are placed manually.

## Navigation and export

- **Exterior** includes the roof. **Interior** removes it. Drag to orbit, pinch or scroll to zoom, and use the map icon to look straight down.
- In **Walk**, drag to look and move using WASD, arrow keys or the on-screen controls. With **Select** active, tap the plan to move to a different room.
- Switch between Neighborhood, Woodland and Studio in the scene menu. The sun icon changes the outdoor lighting. The detailed landscape and PNG export use WebGL 2.
- GLB carries materials and textures. OBJ exports geometry in metres. Use Interior for an open-top model. Surrounding scenery appears only in PNG captures. Exports are separate from the editable session.

## Verification

Run `npm test` with a Node version that can execute TypeScript directly, followed by `npm run lint` and `npm run build`. The geometry and analysis suites compare wall masks with known layouts, exercise scan alignment, repairs, furniture and openings, and check footprint filling and camera placement.
