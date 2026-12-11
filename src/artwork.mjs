// Printed artwork layers: add / replace / reorder / hide pictures, fit, crop, rotate, background
// removal and fill, the seam, the handle finish, and the mug shape library. Every edit is a setting
// on the layer; the original picture is never changed, so each one can be reset.
import { app } from "./app.mjs";
import { $, clamp, notice, txt } from "./util.mjs";
import { redraw, camera, currentSurface, previewWrap, onArtworkRedrawn, mugGroup } from "./scene.mjs";
import { changed } from "./editor.mjs";
import { persist } from "./drafts.mjs";
import { createSurface } from "./vessel.mjs";
import { LIMITS } from "./draft.mjs";
import * as L from "./layers.mjs";
import { paintWrapView, installWrapView } from "./wrapview.mjs";
import { syncVessel } from "./vessel-ui.mjs";
import { syncStarters } from "./starters-ui.mjs";

export { hasArtwork } from "./layers.mjs";

/** Longest side kept from an uploaded picture: enough for a sharp 300 DPI print on a large mug. */
const MAX_ART = 2048;

let sel = 0;
/** Index of the selected artwork layer in app.state.art. */
export const selectedArt = () => clamp(sel, 0, Math.max(0, (app.state.art || []).length - 1));
export function selectArt(i) {
  sel = i;
  syncArt();
}
const layer = () => app.state.art?.[selectedArt()];
const surf = () => currentSurface() || createSurface(app.state);

/** Encode artwork compactly: WebP where supported, else JPEG, or PNG when it has transparency. */
function encodeArtwork(c) {
  const webp = c.toDataURL("image/webp", 0.92);
  if (webp.startsWith("data:image/webp")) return webp;
  const probe = document.createElement("canvas");
  probe.width = probe.height = 64;
  const g = probe.getContext("2d", { willReadFrequently: true });
  g.drawImage(c, 0, 0, 64, 64);
  const px = g.getImageData(0, 0, 64, 64).data;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return c.toDataURL("image/png");
  return c.toDataURL("image/jpeg", 0.9);
}

/** Read a picture file into {src, iw, ih}. The picture is only downscaled, never altered. */
export function readPicture(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("No picture chosen."));
    if (file.size > 14 * 1024 * 1024) return reject(new Error("Choose a picture under 14 MB."));
    const url = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas"),
        s = Math.min(1, MAX_ART / Math.max(im.width, im.height));
      c.width = Math.max(1, Math.round(im.width * s));
      c.height = Math.max(1, Math.round(im.height * s));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve({ src: encodeArtwork(c), iw: c.width, ih: c.height, name: file.name.replace(/\.[^.]+$/, "") });
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not open that picture. Try a PNG, JPEG or WebP."));
    };
    im.src = url;
  });
}

/** Add a picture as a new top layer. The first picture on a mug becomes a full wrap. */
export function addPicture({ src, iw, ih, name }) {
  const art = (app.state.art ||= []);
  if (art.length >= LIMITS.artLayers) {
    notice("This mug already has " + LIMITS.artLayers + " pictures. Remove one first.");
    return null;
  }
  const s = surf();
  const a = L.newLayer(src, iw, ih, {
    band: s.printBand,
    circumference: s.circumference,
    first: !art.some((l) => !l.hidden),
    name: (name || "Picture").slice(0, 60),
  });
  art.push(a);
  sel = art.length - 1;
  changed("Picture added · original kept");
  camera(0);
  return a;
}

$("art-upload").onchange = async () => {
  const field = $("art-upload");
  try {
    addPicture(await readPicture(field.files[0]));
  } catch (e) {
    notice(e.message);
  }
  field.value = "";
};
$("art-replace").onchange = async () => {
  const field = $("art-replace"),
    a = layer();
  try {
    const pic = await readPicture(field.files[0]);
    if (!a) addPicture(pic);
    else {
      L.replacePicture(a, pic.src, pic.iw, pic.ih);
      changed("Picture replaced · placement kept");
    }
  } catch (e) {
    notice(e.message);
  }
  field.value = "";
};

/** Apply an edit to the selected layer, then redraw and save. */
function edit(fn, message) {
  const a = layer();
  if (!a) return;
  fn(a, surf());
  syncArt();
  redraw();
  persist(message);
}
$("art-fit").onclick = () =>
  edit((a, s) => L.fitFront(a, s.printBand, s.circumference), "Picture fitted to the front");
$("art-fit-height").onclick = () =>
  edit((a, s) => L.fitHeight(a, s.printBand), "Picture fitted to the height");
$("art-fit-width").onclick = () =>
  edit((a, s) => L.fitWidth(a, s.circumference), "Picture fitted all the way round");
$("art-reset").onclick = () =>
  edit((a, s) => L.resetEdits(a, s.printBand, s.circumference), "Picture edits reset · original picture");
$("art-wrap").onchange = () => edit((a) => (a.fill = $("art-wrap").checked ? "wrap" : "none"));
$("art-fill-color").oninput = () => edit((a) => (a.fillColor = $("art-fill-color").value));
$("art-fill-auto").onclick = () => edit((a) => delete a.fillColor);
$("art-lock").onchange = () => edit((a) => L.lockAspect(a, $("art-lock").checked));
$("art-name").oninput = () => {
  const a = layer();
  if (!a) return;
  a.name = $("art-name").value.slice(0, 60) || "Picture";
  syncList();
  persist();
};
$("art-width").oninput = () => edit((a) => L.setWidth(a, Number($("art-width").value)));
$("art-height").oninput = () => edit((a) => L.setHeight(a, Number($("art-height").value)));
$("art-x").oninput = () => edit((a) => (a.x = Number($("art-x").value)));
$("art-y").oninput = () => edit((a) => (a.y = Number($("art-y").value)));
$("art-rot").oninput = () => edit((a) => (a.rotation = Number($("art-rot").value)));
$("art-knockout").oninput = () => edit((a) => (a.knockout = Number($("art-knockout").value)));
for (const side of ["l", "r", "t", "b"])
  $("crop-" + side).oninput = () =>
    edit((a) => {
      const v = (k) => Number($("crop-" + k).value) / 100;
      let l = v("l"),
        r = v("r"),
        t = v("t"),
        b = v("b");
      // Keep at least 5 % of the picture visible.
      if (l + r > 0.95) side === "l" ? (l = 0.95 - r) : (r = 0.95 - l);
      if (t + b > 0.95) side === "t" ? (t = 0.95 - b) : (b = 0.95 - t);
      L.setCrop(a, { x: l, y: t, w: 1 - l - r, h: 1 - t - b });
    });
$("art-remove").onclick = () => {
  const a = layer();
  if (!a || !confirm("Remove “" + a.name + "” from this mug? You can undo this.")) return;
  app.state.art.splice(selectedArt(), 1);
  if (app.state.handleArt === a.id) delete app.state.handleArt;
  sel = Math.max(0, sel - 1);
  changed("Picture removed · undo brings it back");
};
$("art-seam").oninput = () => {
  app.state.seam = Number($("art-seam").value);
  syncArt();
  redraw();
  persist("Seam moved");
};
$("art-seam-handle").onclick = () => {
  delete app.state.seam;
  changed("Seam back at the handle");
};
$("art-match-glaze").onchange = () => {
  app.state.matchGlaze = $("art-match-glaze").checked;
  redraw();
  persist();
};
$("handle-style").onchange = () => {
  app.state.handleStyle = $("handle-style").value;
  const a = layer();
  if (app.state.handleStyle === "art" && a) app.state.handleArt = a.id;
  else delete app.state.handleArt;
  syncArt();
  redraw();
  persist();
};

const fmt = (v) => (Math.round(v * 10) / 10).toString();
function syncList() {
  const list = $("art-list"),
    art = app.state.art || [];
  list.replaceChildren();
  if (!art.length)
    list.append(
      txt("small", "No pictures yet. Add one: white, coloured and transparent backgrounds all work."),
    );
  // Top layer first, like a stack of paper.
  for (let i = art.length - 1; i >= 0; i--) {
    const a = art[i],
      row = document.createElement("div");
    row.className = "art-row";
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(i === selectedArt()));
    const pick = txt("button", a.name + (a.hidden ? " (hidden)" : ""));
    pick.className = "art-pick";
    pick.setAttribute("aria-pressed", String(i === selectedArt()));
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.src = a.src;
    pick.prepend(thumb);
    pick.onclick = () => selectArt(i);
    const eye = txt("button", a.hidden ? "Show" : "Hide");
    eye.setAttribute("aria-label", (a.hidden ? "Show " : "Hide ") + a.name);
    eye.onclick = () => {
      a.hidden = !a.hidden;
      changed(a.hidden ? "Picture hidden" : "Picture shown");
    };
    const up = txt("button", "↑"),
      down = txt("button", "↓");
    up.setAttribute("aria-label", "Bring " + a.name + " forward");
    down.setAttribute("aria-label", "Send " + a.name + " back");
    up.disabled = i === art.length - 1;
    down.disabled = i === 0;
    up.onclick = () => {
      sel = L.moveLayer(art, i, 1);
      changed("Layer order changed");
    };
    down.onclick = () => {
      sel = L.moveLayer(art, i, -1);
      changed("Layer order changed");
    };
    row.append(pick, eye, up, down);
    list.append(row);
  }
}

/** Bring every artwork and shape control up to date with the design. Called by editor.sync(). */
export function syncArt() {
  // Registered on first use: scene.mjs is still loading when this module is first evaluated.
  if (!listening) listening = !!onArtworkRedrawn(paint);
  // Test hooks (see test/e2e/shapes-artwork.spec.mjs); main.mjs creates globalThis.claycup.
  if (globalThis.claycup && !globalThis.claycup.surface)
    Object.assign(globalThis.claycup, {
      surface: surf,
      roles: () => (mugGroup()?.children ?? []).map((m) => m.userData.role),
    });
  syncVessel();
  syncStarters();
  syncList();
  const a = layer(),
    s = surf(),
    art = app.state.art || [];
  $("art-controls").hidden = !a;
  $("art-design-controls").hidden = !art.length;
  $("art-replace-label").title = a ? "Replace “" + a.name + "” and keep its place" : "Add a picture";
  if (a) {
    $("art-name").value = a.name;
    $("art-wrap").checked = a.fill === "wrap";
    $("art-fill-row").hidden = a.fill !== "wrap";
    $("art-fill-color").value = a.fillColor || "#ffffff";
    $("art-lock").checked = a.lock;
    const half = Math.ceil(s.circumference / 2);
    $("art-width").max = Math.ceil(s.circumference + 10);
    $("art-height").max = Math.ceil(Math.max(s.height + 20, a.height));
    $("art-x").min = -half;
    $("art-x").max = half;
    $("art-y").min = -Math.ceil(s.height / 2 + 10);
    $("art-y").max = Math.ceil(s.height / 2 + 10);
    $("art-width").value = a.width;
    $("art-height").value = a.height;
    $("art-x").value = L.wrapX(a.x, s.circumference);
    $("art-y").value = a.y;
    $("art-rot").value = a.rotation;
    $("art-knockout").value = a.knockout;
    $("crop-l").value = Math.round(a.crop.x * 100);
    $("crop-t").value = Math.round(a.crop.y * 100);
    $("crop-r").value = Math.round((1 - a.crop.x - a.crop.w) * 100);
    $("crop-b").value = Math.round((1 - a.crop.y - a.crop.h) * 100);
    $("art-size").textContent = fmt(a.width) + " mm";
    $("art-height-out").textContent = fmt(a.height) + " mm";
    $("art-x-out").textContent = fmt(L.wrapX(a.x, s.circumference)) + " mm";
    $("art-y-out").textContent = fmt(-a.y) + " mm " + (a.y > 0 ? "below" : "above") + " middle";
    $("art-rot-out").textContent = a.rotation + "°";
    $("art-knockout-out").textContent = a.knockout ? a.knockout + "%" : "off";
    for (const k of ["l", "r", "t", "b"]) $("crop-" + k + "-out").textContent = $("crop-" + k).value + "%";
  }
  const half = Math.ceil(s.circumference / 2);
  $("art-seam").min = -half;
  $("art-seam").max = half;
  $("art-seam").value = L.wrapX(s.seamX, s.circumference);
  $("art-seam-out").textContent =
    Math.abs(L.wrapX(s.seamX - s.handleX, s.circumference)) < 0.5
      ? "at the handle"
      : fmt(L.wrapX(s.seamX, s.circumference)) + " mm from front";
  $("art-glaze-row").hidden = !art.some((l) => l.fill === "wrap" && !l.hidden);
  $("art-match-glaze").checked = app.state.matchGlaze !== false;
  $("handle-style").value = app.state.handleStyle || "match";
  $("handle-style").disabled = !s.handle;
  $("handle-art-note").hidden = app.state.handleStyle !== "art";
  paint();
}

function paint() {
  const a = layer();
  paintWrapView($("wrap-view"), {
    design: app.state,
    surface: surf(),
    wrap: (app.state.art || []).some((l) => !l.hidden) ? previewWrap().image : null,
    selected: a && !a.hidden ? a : null,
  });
}
let listening = false;

installWrapView($("wrap-view"), {
  surface: surf,
  pick(x, y) {
    const art = app.state.art || [],
      i = L.layerAt(art, x, y, surf().circumference);
    if (i >= 0 && i !== selectedArt()) selectArt(i);
    return i >= 0 ? art[i] : null;
  },
  selected: () => {
    const a = layer();
    return a && !a.hidden ? a : null;
  },
  moved() {
    syncArt();
    redraw();
  },
  done(message) {
    persist(message || "Picture moved");
  },
});
