# Clay Cup Studio — AGENTS.md

## Product goal and guardrails

A private, offline-first pottery planner for a person working on a tablet. Bring your own picture, lay it on a measured mug, shape separate clay pieces with touch, and take a printable plan to the actual worktable. Keep the supplied picture intact by default: position and scale it; do not redraw the artwork or invent missing parts of it. The Killua fan-art JPEG (`Killua reference.jpg`) stays in the local folder only as a reference; it is git-ignored and not bundled. The built-in sample and starters use original art drawn in code. Do not publish or bundle third-party artwork. This does not provide material, firing, structural, or food-contact certification.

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

| Module                                                  | Owns                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft.mjs`                                             | Design data model. `normalizeDesign` is the ONLY way data enters the app (storage, files, undo). New fields need safe defaults and a unit test. Also vessel kinds/presets and handle kinds.                                                                                                         |
| `vessel.mjs`                                            | THE shared surface model: `createSurface(design)` returns radius/point/normal/intersect, design-x ↔ angle mapping, print band, lathe profile and handle curve for every vessel. Render, hit-testing, clay attachment, artwork mapping, print and export use it; nothing else may assume a cylinder. |
| `vessel-ui.mjs`                                         | Mug shape cards, dimensions, wall, foot, belly and handle controls.                                                                                                                                                                                                                                 |
| `scene.mjs`                                             | Renderer, camera, mug body/handle/pedestal meshes, artwork texture, touch picking and drag. Meshes carry `userData.role` (`body`, `handle`, `pedestal`, `artwork`, `clay`, `join`) and clay meshes `userData.layer`.                                                                                |
| `layers.mjs`, `wrap.mjs`, `wrapview.mjs`, `artwork.mjs` | Artwork layers (pure maths), the composite wrap canvas used by 3D, flat view and print, the flat wrap view, and the artwork panel. Pictures are never modified; crop, rotation, background removal and fill are settings.                                                                           |
| `pieces.mjs`, `geometry.mjs`, `mount.mjs`               | Clay meshes on wall or handle, single-point posing, contact collar, picked contact point and placement checks.                                                                                                                                                                                      |
| `workbench.mjs`, `tray.mjs`                             | Clay workbench, clay tray, 3D preview, drag to mug.                                                                                                                                                                                                                                                 |
| `editor.mjs`                                            | Panels, piece list and controls, tabs, Sketch tracing, keyboard nudging, guide steps.                                                                                                                                                                                                               |
| `print.mjs`, `printlayout.mjs`                          | Paper worktable guide; `developBand` decides exact rectangle (straight), exact annular sector (cone) or approximate placement reference (curved).                                                                                                                                                   |
| `export.mjs`, `export3d.mjs`                            | Export chooser (whole mug or selected pieces) and file encoders.                                                                                                                                                                                                                                    |
| `drafts.mjs`, `storage.mjs`, `history.mjs`              | Projects gallery, autosave and save indicator, undo/redo, design files.                                                                                                                                                                                                                             |
| `samples.mjs`, `starters-ui.mjs`, `shapes.mjs`          | Original sample, starter designs (open as new projects) and built-in outlines.                                                                                                                                                                                                                      |
| `tour.mjs`, `main.mjs`                                  | First-run walkthrough; boot order. `globalThis.claycup` exposes state and view helpers for tests.                                                                                                                                                                                                   |

### Design data (file format version 2)

`{ name, vessel, diameter, height, foot, belly, wall, handle, glaze, art[], handleStyle, matchGlaze, seam, handleArt, layers[], tray[], guide }`.
`art[]` are artwork layers (picture data URL plus placement, crop, rotation, visibility, background settings); `layers[]` are clay pieces on the mug (`points`, `x`, `y` in mm with y measured down, `depth`, `scale`, optional `surface:"handle"`, `mount:"point"` with `pin`/`pinAt`/`lean`/`turn`); `tray[]` are pieces waiting on the workbench; `guide` holds paper size and notes. Version 1 files and drafts (single `decal`) are converted on load.

## Feature map

| Feature                                                            | Where                                                                                                          |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Projects, autosave, undo/redo, files, gallery                      | drafts.mjs, storage.mjs, history.mjs; Design mug → Projects                                                    |
| Vessel library and handles                                         | vessel.mjs, vessel-ui.mjs; Design mug → Mug shape                                                              |
| Artwork layers, crop/rotate/background, wrap, seam, flat wrap view | layers.mjs, wrap.mjs, wrapview.mjs, artwork.mjs; Design mug → Printed artwork                                  |
| Starter designs with replaceable portrait                          | samples.mjs, starters-ui.mjs; Design mug → Starter designs                                                     |
| Touch placement on wall and handle, keyboard nudge                 | scene.mjs (installPicking), editor.mjs                                                                         |
| Flush relief, one-point mounting, picked contact, checks           | pieces.mjs, geometry.mjs, mount.mjs                                                                            |
| Clay workbench, tray, 3D preview, drag to mug, Sketch tracing      | workbench.mjs, tray.mjs, editor.mjs; Sculpt clay                                                               |
| Worktable guide                                                    | print.mjs, printlayout.mjs; Make → Print                                                                       |
| 3D export and Blender                                              | export.mjs, export3d.mjs, Convert to Blender.cmd, convert-model.ps1, glb-to-blend.py, scripts/check-blender.py |
| Offline / tablet                                                   | scripts/build.mjs, src/sw.template.js, public/manifest.webmanifest, scripts/serve.mjs, Open on Tablet.cmd      |

## Export format contract

- GLB: best default for Blender. One binary file with named editable meshes and embedded colour/texture, unit scale in metres, Y-up. Mug, handle, printed layer, clay pieces and joins export; the preview pedestal, lights and cameras do not.
- Embedded glTF: editable text JSON with embedded geometry and texture data. The same scale and content as GLB.
- OBJ package ZIP: unpack first. The OBJ, .mtl and PNGs must stay together. Geometry is Y-up with millimetre coordinates; OBJ itself is unitless. Materials are basic diffuse colours/textures, not the whole physically based shader. If importing to a metre-based Blender scene, set import Scale to .001.
- Binary STL: geometry only, millimetre coordinates, Z-up with the base on the ground. Includes the separately modelled mug and clay meshes; skips the thin flat-art overlay. There are no colours, textures, or edit layers in STL.
- Native .blend: choose GLB, then run Convert to Blender.cmd and select it, or drag it onto the command file. Uses the installed Blender executable to import GLB and save a new file alongside it, without replacing an existing file. Blender reads the model as metre-based geometry, with its usual Z-up conversion. Keep the editable browser draft as the source if you want to change its layout in the studio.
- Printing on paper and exporting a 3D model are different flows. Intersecting clay parts, seams, contact joins and mesh topology have not been validated for slicing or fabrication. STL is not a certified print-ready model.

## Known limitations

- Clay pieces are a 2D outline with an even thickness (silhouette relief). The 3D preview is a real extrusion, not volumetric sculpting, holes or clay physics.
- Vessels are surfaces of revolution from five families with adjustable dimensions. Scans, non-round cross-sections and arbitrary handles are not supported.
- Print: straight walls print exact rectangular strips and straight tapers exact curved (sector) strips. Curved (belly) walls print a placement reference only, labelled as such.
- Handle artwork is a 3D preview; there is no flat transfer template for the curved handle.
- Placement checks (clipping, floating, handle grip) are visual sanity checks. Nothing here certifies joint strength, firing compatibility or food safety.
- Exports are design meshes with separate, possibly intersecting parts. No verified watertight, FBX, USDZ, 3MF or STEP output.
- Projects live in the browser profile and address they were made in (file, localhost or the LAN address). Use Save to file to move or back them up.
- Offline install needs `localhost` or https. The LAN server is plain http, so a tablet needs the PC running.
- Touch was tested with simulated touch in Chrome (tap, drag, pinch). No physical tablet, stylus or Safari/iPadOS test has been done.

## Future work (not shipped)

1. Test on her actual tablet (iPad Safari and/or Android Chrome) and stylus; tune hit targets and gestures.
2. A trusted https route (for example a private local certificate) so the tablet can install the app offline.
3. Variable-thickness or rounded clay profiles behind an advanced mode.
4. Flat transfer templates for handle artwork; segmented templates for belly walls.
5. Optional mesh union / validation for a real "print-ready" STL mode; 3MF or USDZ after that.
6. Side-by-side comparison of project versions.

## Verification checklist for future edits

- Fresh and existing browser drafts: open sample, keep artwork visible, wrap the back without distorting tall and wide sources, keep old preferences, reload.
- Rotate cup, drag piece across wall/handle, change pin/turn/tilt and verify visible join. Do not change selected artwork on unrelated edits.
- Draw, stretch, pinch, undo and orbit a workbench shape, change thickness, then place and verify that dimension in the piece and paper guide.
- Verify 100% printable dimensions and 50 mm line; verify wrap panels plus clay cuts.
- Run `npm test`, `npm run lint`, `npm run build && npx playwright test` (set `BPY_PYTHON` to run the Blender re-import checks).
- Export every supported format, re-import into a suitable application and verify dimensions and the absence of preview objects. For GLB/GLTF and OBJ ZIP verify textures; for STL check nonzero triangles and the declared units. Verify .blend saves and reopens without losing the texture.
