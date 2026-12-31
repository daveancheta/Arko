# Arko floor plan studio

Open `/studio` to edit Courtyard House. The project menu also offers Garden House, Loft House, and **New blank plan**. Draw walls and place objects directly in the editor. Reloading the tab clears the editing session.

## Edit with AI

Choose **AI edit** in the header. Use room numbers from the preview or a unique room name. Try “Turn room 1 into an office”, “Add two plants to the bedroom”, or “Design a three-bedroom house with two bathrooms”. Compare **Current** and **Proposed**. Applying the proposal creates one undo step.

Choose **Standard** (Qwen3 1.7B, about 1 GB) or **Advanced** (Qwen3 4B, about 2.3 GB). Click **Download** to save the model in this browser. **Models** lets you switch versions, resume a partial download or remove the files. Clearing site data or browser storage eviction can require another download.

Serve the studio over HTTPS or localhost. On-device AI requires WebGPU, available browser storage and enough graphics memory alongside the 3D viewer. The browser loads WebLLM in a worker and downloads model assets from Hugging Face and the MLC WebLLM binary repository. Allow those downloads and redirects if you restrict outbound traffic. In this mode the prompt and floor summary are processed on the device. After loading a model, you can work offline in the open studio tab. Opening the site again may require a connection.

Room conversions replace furniture. You can also add, move, rotate or remove objects. Whole-house generation replaces the single floor with rooms inside its existing building bounds, preserving the yard. It supports one to four bedrooms and one or two bathrooms where space permits. Review the draft for circulation, clearances and any omitted details.

## Compare floor plans

Choose **AI edit → Design a floor plan** on a single storey. Choose bedroom and bathroom counts and optionally include a home office. **Generate plans** works locally without a model or API key. It tries different partition directions, room orderings and single or double wings, and displays up to three valid candidates. Choose a plan, compare with **Current**, then apply or revise.

The layout engine also accepts model-supplied rooms with a purpose and numeric x, y, width and depth in metres, relative to the upper left of the building bounds. It checks overlaps and enclosure, builds connections through shared spaces, fits exterior windows, and furnishes rooms. Coordinate-based alternatives reflect the original proposal along either axis. Review the drawings for suitability, including furniture fit, site access and any omitted preferences.

### Optional hosted layouts

Set these server variables in .env.local or the deployment environment, then restart the server.

- ARKO_LAYOUT_URL is the full HTTPS URL of a compatible Chat Completions endpoint accepting JSON object output and bearer authentication.
- ARKO_LAYOUT_MODEL is its model identifier.
- ARKO_LAYOUT_KEY is the provider secret. Keep it server-side.

When configured, **Use hosted AI** sends the request, room choices and building dimensions to that provider. An invalid room arrangement triggers one additional request with validation feedback. Both requests may be billed. The other options are local reflections. The endpoint has a per-process throttle of 12 requests per minute. Before public deployment, protect /api/layout with access controls and deployment-wide quotas.

## Drawing and storeys

- **New plan** accepts hectares or side lengths in metres. Drag opposite corners with **Room** to set its outer faces, or draw along the centre of a **Wall**. **Snap** rounds points to the nearest 10 cm. Wall thickness is independent of the snap setting and the image grid.
- **Lot size** adds land around all floors while retaining measured wall, slab and opening dimensions. **Scale width** changes the size of the design. Raster plans start with the precision of the original drawing.
- **Floor** adds rectangular surfaces to the slab. **Cut out** creates an opening such as a stairwell. **Auto** restores the automatic footprint. The wall eraser works independently.
- **+ Floor** adds a blank storey at the top. The copy button duplicates the selected storey without copying stairs, ladders or elevators. The trash button removes the selected storey. The grey outline shows walls on the floor below.
- Width is shared across the building. Height, walls, finishes and objects are separate per storey. Scroll past **Wall height** for six floor finishes and seven wall options. Choose a swatch to see its name and preview it on the active floor.
- Use the grid button beside the object selector to browse the library. Select an object and tap the drawing. The coordinate fields measure the centre from the upper left in metres. Width and depth follow the object when rotated.
- Select a door or window to adjust its **Head** height above the finished floor. **Sill** sets the bottom of a window. Depth follows the wall when fitted. The default door and standard window heads are 2.1 m, with a 0.9 m sill for standard windows. Each floor's wall height determines its ceiling height.
- **Exterior** displays and exports the stack. **Interior** and **Walk** isolate the selected floor.

## Connecting floors

- Choose **Stairs**, **Ladder** or **Elevator** below the floor selector, then tap the plan on the starting floor. Rotate the symbol or edit its dimensions and coordinates. To make a matching upper floor, select the connection on the top storey and choose **Build floor above**. This copies the walls, openings and slab without furniture.
- Stairs and fixed ladders lead to the next floor in the direction of the arrow. The model includes the 18 cm slab in the rise, cuts the opening and adds rails around three sides. Leave both landings clear. The model flags short runs, missing floors and obstructed landings.
- An elevator serves its starting floor and all floors above it. The dark edge marks the doors. Keep the shaft and its entrance clear on each level. Edit the original symbol to move or remove the shaft and all its stops.
- Click the project name and choose **Open Loft House sample**. In **Walk** with **Select** active, tap the stairs on the ground-floor drawing and press **F** or tap the destination button. Repeat with the ladder on Floor 2. On Floor 3 tap the elevator symbol, press **F** and return to the ground floor. You can also walk up to each connection and face it. Travel switches directly between landings. The floor selector remains available for editing or inspecting blocked levels.

## Navigation and export

- **Exterior** includes the roof. **Interior** removes it. Drag to orbit, pinch or scroll to zoom, and use the map icon to look straight down.
- In **Walk**, drag to look and move using WASD, arrow keys or the on-screen controls. Your eye level is 1.6 m under a standard ceiling. With **Select** active, tap the plan to move to a clear spot near that point. The green marker shows your position and direction.
- Face a nearby door and press **E**, tap the door itself, or use **Open door** or **Close door**. Step clear if the swing pauses. Door positions are temporary and reset when the model is rebuilt, including when you leave Walk or change floors.
- Use the background menu to compare **Woodland** with **Neighborhood** or switch to **Studio** for a plain backdrop. In **Walk**, tap the floor plan near a window and drag the view to look outside. Use **Lighting** to compare the same scene by day and at dusk.
- Outdoor scenery is generated locally around the building. The front path follows the front door and planting leaves room at perimeter doors and around outdoor objects. The detailed landscape and PNG export use WebGL 2.
- GLB carries materials and textures. OBJ exports geometry in metres. Use Interior for an open-top model. Surrounding scenery appears only in PNG captures. Exports are separate from the editable session.

## Verification

Run `npm test` with a Node version that can execute TypeScript directly, followed by `npm run lint` and `npm run build`. The geometry and analysis suites compare wall masks with known layouts, exercise scan alignment, repairs, furniture and openings, and check footprint filling and camera placement.
