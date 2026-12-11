# 2.0 workstreams

Every workstream: branch from `production-readiness`, open a PR back into `production-readiness` (not `main`).
Read AGENTS.md "Code map and contracts (2.0)" first. Keep to the files you own; add UI only inside your own
clearly marked `<!-- workstream: name -->` blocks in index.html and `/* workstream: name */` blocks in style.css.
Keep `npm test`, `npm run lint`, `npx prettier --check .` and `npm run build && npx playwright test` green
(`CHROME_PATH=/usr/bin/google-chrome` if Playwright's own Chromium is not installed) and add tests for what you build.
No public deployment, no cloud upload of pictures, no third-party art. New design fields go through
`normalizeDesign` in draft.mjs with safe defaults and a unit test. The user's brief is the source of truth.

## 1. Mug shapes and artwork layers (brief P1-A, P1-B)

Owns `src/vessel.mjs`, the mug body / handle / artwork parts of `src/scene.mjs`, `src/artwork.mjs`.

- Five adjustable vessels through `createSurface`: straight, tapered, rounded/belly, tall latte, squat teacup; real
  dimensions, wall/rim where sensible; handle variants loop, D, sculptural, none. Render, hit-testing, clay
  attachment, artwork mapping, print and export must all follow the surface (extend the unit test in
  test/unit/vessel.test.mjs, which already checks every kind in `VESSEL_KINDS`).
- Several artwork layers: select / reorder / hide, crop, rotation, fit height / width, full wrap, seam position,
  manual alignment, aspect lock; edits reversible, original kept. Flat wrap view matching the 3D mug (front centre,
  handle joints, seam, protected margins). Handle finish: match, contrast, or a crop of artwork (say if preview-only).
- Editable starter designs: bolt attached by its tail, raised eyes, horns near the rim, layered butterflies,
  sculpted-handle accent; replace the portrait in one action. Original art only.

## 2. Clay that feels like clay (brief P1-C)

Owns `src/workbench.mjs`, `src/pieces.mjs`, `src/geometry.mjs`, and the Sketch trace code in `src/editor.mjs`.

- Clay tray of several saved pieces; start from lump / draw / trace; stretch, pinch, smooth, rotate, mirror,
  duplicate, name. Migrate the old `clay-bench-v1` outline into the tray.
- Rotatable 3D preview with live size and thickness; drag the actual shape onto the mug.
- Visual contact-point picker on the piece plus tip / tail / middle presets; tilt, turn, depth; joint stays
  visibly connected at extreme angles; flag clipping, floating pieces and handle-grip interference.
- Advanced local thickness / rounded profile only if it works well and is clearly labelled. Never call an
  extrusion "freeform 3D sculpting".

## 3. Print guide and 3D export (brief P1-D, P1-E)

Owns `src/print.mjs`, `src/export.mjs`, `src/export3d.mjs`, the `@media print` CSS.

- Numbered build plan, dimensions, editable materials / colour notes, front / side / handle references, placement
  map, outlined + labelled artwork strips, separate clay cutouts, 50 mm calibration line, trim and assembly marks,
  A4 and US Letter + 100% scaling instructions. No "actual size" heading where geometry is approximate.
- Tests that save the PDF and check real pixels (also with background graphics off): multi-strip wraps,
  blank / no-art projects, custom clay, a tapered vessel once workstream 1 lands.
- Export chooser: whole mug or selected clay pieces, with a note on what each format keeps. GLB first; keep
  glTF, OBJ ZIP, STL. Verify scale, orientation, names, normals and textures by re-importing (bpy from PyPI is
  fine). No pedestal, lights or cameras. "Print-ready" only with real mesh checks.
