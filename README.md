# Clay Cup Studio

Plan a handmade clay mug: choose the cup closest to yours, wrap your own picture around it, shape raised
clay details with touch, then print an actual-size worktable guide or export a 3D model for Blender.
Everything stays on your device: no account, no server, no upload.

## Open it

- **On this PC (Windows):** double-click **Open Studio.cmd**. The first time, it builds the app (needs
  [Node.js](https://nodejs.org)); after that it opens `dist/index.html` straight away. `dist/clay-cup-studio.html`
  is a single file that holds the whole app.
- **On a tablet on the same Wi-Fi:** double-click **Open on Tablet.cmd** on the PC, then open the address it
  shows (like `http://192.168.1.20:8417`) in the tablet's browser. Keep the window open while you work.
  Nothing is published to the internet. Projects are saved in the tablet's own browser for that address, so
  use **Save to file** now and then as a backup (and if the PC's address changes, open the file again).
- The app installs for offline use when served from `localhost` or an https address. Over a plain
  home-network address, browsers do not allow offline install.

## The three steps

1. **Design mug**: projects (gallery, duplicate, save / open files), mug size and shape, printed artwork,
   handle finish and the pieces on the mug. Tap a piece to select it, drag it to move it, drag the bare
   glaze to turn the mug, pinch to zoom, **⟲ View** to reset. Undo / Redo (Ctrl+Z / Ctrl+Shift+Z) sit under
   the mug. With the mug focused, arrow keys nudge the selected piece.
2. **Sculpt clay**: start from a lump, draw or trace, stretch / pinch / smooth, keep several pieces in the
   clay tray, preview in 3D, and drag a piece onto the mug wall or handle. Pieces are flat clay of an even
   thickness (a silhouette in relief), not freeform 3D sculpting.
3. **Make**: print the worktable guide (print at 100% / Actual size and check the 50 mm line) or export
   GLB, glTF, OBJ (ZIP) or STL, for the whole mug or selected pieces.

**Blender:** choose GLB and open it with File → Import → glTF 2.0, or drag the GLB onto
**Convert to Blender.cmd** to save a native `.blend` beside it.

The guide is a planning aid: it does not certify food safety, firing compatibility or joint strength, and the
3D exports are design models, not certified print meshes.

## For developers

```
npm install
npm run build        # dist/
npm test             # unit tests (Node)
npx playwright test  # browser tests on desktop, tablet and portrait viewports (after a build)
npm run lint
npm run serve        # serve dist/ on the local network
```

Read **AGENTS.md** for the code map, data formats, limitations and future work.
