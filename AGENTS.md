# Clay Cup Studio — AGENTS.md

## Product goal and guardrails

A private, offline-first pottery planner for a person working on a tablet. Bring your own picture, lay it on a measured mug, shape separate clay pieces with touch, and take a printable plan to the actual worktable. Keep the supplied picture intact by default: position and scale it; do not redraw the artwork or invent missing parts of it. The Killua fan-art sample is the user-supplied JPEG, used locally as a reference. Do not publish or bundle unrelated artwork without instruction. This does not provide material, firing, structural, or food-contact certification.

## Launch and build (2.0)

- Windows: double-click **Open Studio.cmd**. It opens `dist/index.html` (building it first with `npm install && npm run build` if needed). A local file URL is supported; no server, account or network.
- Tablet on the same Wi-Fi: double-click **Open on Tablet.cmd** (or `npm run serve`) and open the printed `http://<PC address>:8417` on the tablet. Nothing is published. Projects saved on the tablet live in the tablet browser for that address; use **Save to file** for backups.
- `dist/clay-cup-studio.html` is a single self-contained copy of the app.
- Offline install (service worker + manifest) works when served from `localhost` or any https origin. Plain `http://192.168…` is not a secure context, so tablets will not install it offline from the LAN server.
- Source lives in `src/`; `dist/` is generated: `npm run build`. Dependencies: Three.js, esbuild (build), Playwright, ESLint, Prettier (dev).
- Tests: `npm test` (unit, Node), `npm run build && npx playwright test` (browser tests on desktop, tablet landscape and portrait viewports; set `CHROME_PATH` to use an installed Chrome), `npm run lint`.
- Browser storage: IndexedDB database `clay-cup-studio`, store `drafts` (one record per project: `{id, name, updatedAt, design}`); `localStorage["clay-cup-studio-current"]` is the open project id. The version 1 single draft `localStorage["clay-cup-studio-v1"]` is imported once and left in place. `localStorage["clay-bench-v1"]` holds the clay workbench outline.
- Project files: `*.claycup.json` = `{format:"clay-cup-studio", version:1, app, savedAt, design}`; artwork is embedded as a data URL.

## Code map and contracts (2.0)

All shared state is in `src/app.mjs` (`app.state` = current design, `app.draftId`, `app.selected`, `app.previewPicked`, `app.selectedTab`). Any change to the design must end with `persist(message)` from `drafts.mjs` (debounced autosave + one undo step) or `changed(message)` from `editor.mjs` (sync UI + redraw + persist).

| Module                                     | Owns                                                                                                                                                                                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft.mjs`                                | Design data model. `normalizeDesign` is the ONLY way data enters the app (storage, files, undo). New fields must be added here with safe defaults and a unit test.                                                                                                                      |
| `vessel.mjs`                               | THE shared surface model: `createSurface(design)` returns radius/point/normal/intersect, design-x ↔ angle mapping, print band, lathe profile and handle curve. Render, hit-testing, clay attachment, artwork mapping, print and export must use it; nothing else may assume a cylinder. |
| `scene.mjs`                                | Renderer, camera, mug body/handle/pedestal meshes, artwork texture and wrap, touch picking and drag. Meshes carry `userData.role` (`body`, `handle`, `pedestal`, `artwork`, `clay`, `join`) and clay meshes `userData.layer`.                                                           |
| `pieces.mjs`, `geometry.mjs`               | Clay piece meshes on wall or handle, single-point posing and contact join.                                                                                                                                                                                                              |
| `workbench.mjs`                            | Clay workbench (outline shaping, 3D preview, drag to mug).                                                                                                                                                                                                                              |
| `artwork.mjs`                              | Artwork upload, fit, wrap and handle finish controls.                                                                                                                                                                                                                                   |
| `editor.mjs`                               | Panels, piece list and controls, tabs, Sketch tracing, guide steps.                                                                                                                                                                                                                     |
| `print.mjs`                                | Paper worktable guide.                                                                                                                                                                                                                                                                  |
| `export.mjs`, `export3d.mjs`               | Which meshes are exported; file encoders.                                                                                                                                                                                                                                               |
| `drafts.mjs`, `storage.mjs`, `history.mjs` | Projects, autosave, undo/redo, design files.                                                                                                                                                                                                                                            |
| `samples.mjs`, `shapes.mjs`                | Starter designs (original art drawn in code) and built-in outlines.                                                                                                                                                                                                                     |
| `main.mjs`                                 | Boot order.                                                                                                                                                                                                                                                                             |

## Feature map

| Feature                                                                     | Code entry point                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mug dimensions, glaze, camera presets, touch orbit and zoom                 | src.mjs: initial renderer and OrbitControls setup; redraw; camera; diameter/height/glaze handlers. Round outer wall, hollow interior, base and curved handle. index.html: stage and its camera buttons.                                                         |
| Killua and blank mug                                                        | src.mjs: printSample, blank, replace and the preset handlers; supplied-art.mjs embeds the exact provided JPEG.                                                                                                                                                  |
| Existing layer selection, add/delete, position, colour, thickness and scale | src.mjs: add, sync, changed, controlsFor, labels, coords; index.html: Pieces tab.                                                                                                                                                                               |
| Drag directly on the mug or handle                                          | src.mjs: installPicking, pointRay, mugPoint, handlePoint; pointer release persists. Empty glaze rotates. Clay hit selects the layer; handle placement records the tube parameter and facing angle.                                                              |
| Flat artwork import and refit                                               | src.mjs: art-upload, fitArtwork, art-fit, syncArt, drawDecal. Supported import UI: PNG, JPEG, WebP. Fits the photo based on aspect ratio and a simple visual centering heuristic; manual size and offset remain available. The original picture is not redrawn. |
| Full 360-degree wrap, height/width fitting and print seam                   | src.mjs: wrapSize, sizeForWrap, buildWrap, drawDecal, printWrap. Maintains aspect ratio; remaining area blends from sampled colours. Seam is by the handle.                                                                                                     |
| Rim, interior and base glaze; matching, contrasting or artwork handle       | src.mjs: drawDecal, art-match-glaze and handle-style; handle artwork is a 3D preview, not part of the body print strips.                                                                                                                                        |
| Flush relief, curved handle clay, poseable one-point attachment             | src.mjs: redraw, pinPoint, capAnchor, posePoint, syncMount. Single-point attachment: tip, tail, middle or either side; outward tilt and turn; a small matching join keeps the piece in contact.                                                                 |
| Trace from a picture or freehand                                            | src.mjs: paintTrace, coords2, trace event handlers, trace-add. Trace photos stay in the tab; the resulting outline lives in the saved design.                                                                                                                   |
| Clay workbench                                                              | src.mjs: lump, checkpoint, shaping, grade, paintClay, bench pointer handlers. Draw closed outlines, stretch, pinch, smooth, undo, set size through the outline, set colour and thickness.                                                                       |
| Position workbench clay on the mug                                          | src.mjs: benchPiece, dropSpot, addBench, dragGlow and clay-drop handlers. Tablet drag onto wall or handle; Add to front is the fallback for narrow viewports or keyboard use.                                                                                   |
| 3D preview before placing                                                   | src.mjs: ensureClayPreview, showClay3D, clayViewMode, previewPose and resizeClayPreview. The preview extrudes the exact workbench silhouette at the chosen thickness. Orbit or use Side view. Separate from the saved mug until placed.                         |
| Physical worktable / print plan                                             | src.mjs: guide, printPlan, printWrap, polygon, stepText; style.css: @media print. Includes placement map, actual-size layout, numbered clay cutouts and 50 mm calibration line. Print at 100%, check the line, and dry-fit on the real mug.                     |
| Model export                                                                | src.mjs: createExportModel, export button and status; export3d.mjs: exportScene3D and OBJ package helper; Convert to Blender.cmd plus convert-model.ps1 and glb-to-blend.py make a native Blender file from GLB.                                                |

## Export format contract

- GLB: best default for Blender. One binary file with named editable meshes and embedded colour/texture, unit scale in metres, Y-up. Mug, handle, printed layer, clay pieces and joins export; the preview pedestal, lights and cameras do not.
- Embedded glTF: editable text JSON with embedded geometry and texture data. The same scale and content as GLB.
- OBJ package ZIP: unpack first. The OBJ, .mtl and PNGs must stay together. Geometry is Y-up with millimetre coordinates; OBJ itself is unitless. Materials are basic diffuse colours/textures, not the whole physically based shader. If importing to a metre-based Blender scene, set import Scale to .001.
- Binary STL: geometry only, millimetre coordinates, Z-up with the base on the ground. Includes the separately modelled mug and clay meshes; skips the thin flat-art overlay. There are no colours, textures, or edit layers in STL.
- Native .blend: choose GLB, then run Convert to Blender.cmd and select it, or drag it onto the command file. Uses the installed Blender executable to import GLB and save a new file alongside it, without replacing an existing file. Blender reads the model as metre-based geometry, with its usual Z-up conversion. Keep the editable browser draft as the source if you want to change its layout in the studio.
- Printing on paper and exporting a 3D model are different flows. Intersecting clay parts, seams, contact joins and mesh topology have not been validated for slicing or fabrication. STL is not a certified print-ready model.

## Known limitations

- The clay board edits a 2D outline plus uniform thickness. Its 3D preview is a real extrusion, not volumetric sculpting, carving internal holes or a clay-physics simulation. Pinch is a local brush.
- The editor assumes a cylindrical mug. It does not fit a scan or a strongly tapered body, arbitrary handle geometry, logos on the mug underside, or non-round cross-sections.
- The background continuation is a colour extension, not face-aware retouching. Detailed backgrounds may benefit from a panorama supplied by the artist. Rim/interior matching changes glaze colour, not the physical placement of a printed transfer.
- A single browser-local design and workbench draft are saved. No sign-in, sync, gallery, automatic draft backup, or hosted link. WebGL is needed for rotation and model export. Image imports are sampled for preview; the built-in reference bytes are unchanged. No real iPad or physical printed/fired object has been tested.
- Attachment geometry demonstrates how it looks, not whether that joint will support a real sculpted piece. Keep decorative materials away from food-contact areas unless the materials and process are confirmed suitable.
- Do not claim verified FBX, USD/USDZ, 3MF, CAD STEP, or watertight single-shell exports. Do not upload a model or user images to public services automatically.

## Improvements worth doing next

1. Test on her actual tablet. Check touch hit targets, stylus use, portrait/landscape workflow, drag across the two panels, browser storage, saving files and selecting a device-friendly way to open the app.
2. Add safe save/load design files, named drafts, undo/redo for mug edits and replacement previews. Keep data local unless cloud sync is separately requested.
3. Improve the clay tools: two-finger local sculpting, per-area thickness, true 3D sculpt/round-over, holes and layers, mirroring, several workbench pieces staged at once, and an explicit custom attachment-point picker.
4. Improve mug faces: variable taper, several measured handles, per-surface glaze controls, mural/crop modes and a useful printed guide or transfer section for curved handles.
5. Add geometry checks and a print export that validates or optionally unions meshes, then measures against a real cup. Consider 3MF for material-aware slicing, or USDZ for previewing the mug in AR, only once needed and tested.
6. Split src.mjs by scene, gesture, artwork, template, persistence and workbench; move browser smoke tests into the repo and run them from both the local file entry and a tablet-accessible dev preview.

## Verification checklist for future edits

- Fresh and existing browser drafts: open sample, keep artwork visible, wrap the back without distorting tall and wide sources, keep old preferences, reload.
- Rotate cup, drag piece across wall/handle, change pin/turn/tilt and verify visible join. Do not change selected artwork on unrelated edits.
- Draw, stretch, pinch, undo and orbit a workbench shape, change thickness, then place and verify that dimension in the piece and paper guide.
- Verify 100% printable dimensions and 50 mm line; verify wrap panels plus clay cuts.
- Export every supported format, re-import into a suitable application and verify dimensions and the absence of preview objects. For GLB/GLTF and OBJ ZIP verify textures; for STL check nonzero triangles and the declared units. Verify .blend saves and reopens without losing the texture.
