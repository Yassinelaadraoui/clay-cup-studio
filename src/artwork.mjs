// Flat printed artwork: upload, automatic fit, wrap and handle finish.
import { app } from "./app.mjs";
import { $, clamp, notice } from "./util.mjs";
import { redraw, camera, sizeForWrap, wrapSize } from "./scene.mjs";
import { changed } from "./editor.mjs";
import { persist } from "./drafts.mjs";

/** Longest side kept from an uploaded picture: enough for a sharp 300 DPI print on a large mug. */
const MAX_ART = 2048;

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

export function fitArtwork(im) {
  const ratio = im.naturalWidth / im.naturalHeight,
    maximumHeight = Math.max(30, app.state.height - 18),
    maximumWidth = app.state.diameter * 0.76;
  const w = Math.min(maximumWidth, maximumHeight * ratio),
    h = w / ratio;
  const sample = document.createElement("canvas");
  sample.width = 96;
  sample.height = 96;
  const c = sample.getContext("2d", { willReadFrequently: true });
  c.drawImage(im, 0, 0, 96, 96);
  const px = c.getImageData(0, 0, 96, 96).data;
  const corner = (x, y) => {
    const a = [0, 0, 0];
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const k = 4 * ((y + j) * 96 + x + i);
        for (let t = 0; t < 3; t++) a[t] += px[k + t] / 25;
      }
    return a;
  };
  const backgrounds = [corner(1, 1), corner(90, 1), corner(1, 90), corner(90, 90)];
  const bright = backgrounds.filter((a) => Math.min(...a) > 174 && Math.max(...a) - Math.min(...a) < 33);
  let weighted = 0,
    total = 0;
  for (let y = 8; y < 53; y++)
    for (let x = 5; x < 91; x++) {
      const k = 4 * (y * 96 + x),
        [r, g, b, a] = px.subarray(k, k + 4),
        l = (r + g + b) / 3;
      const max = Math.max(r, g, b),
        min = Math.min(r, g, b);
      const weight =
        (a / 255) * (Math.max(0, 164 - l) / 164 + (max - min > 30 ? 0.14 : 0)) * (1 - (y - 8) / 90);
      weighted += weight * x;
      total += weight;
    }
  const focus = bright.length >= 2 && total > 95 ? weighted / total / 95 : 0.5;
  return { width: w, height: h, x: Math.round(clamp((0.5 - focus) * w, -0.22 * w, 0.22 * w)), y: 0 };
}
$("art-fit").onclick = () => {
  if (!app.state.decal) return;
  const d = app.state.decal,
    im = new Image();
  im.onload = () => {
    if (app.state.decal !== d) return;
    Object.assign(d, fitArtwork(im));
    if (d.wrap) sizeForWrap(d);
    changed("Artwork refitted · original image kept");
    camera(0);
  };
  im.src = d.src;
};

$("art-wrap").onchange = () => {
  const d = app.state.decal;
  if (!d) return;
  d.wrap = $("art-wrap").checked;
  if (d.wrap) sizeForWrap(d);
  changed();
};
$("art-match-glaze").onchange = () => {
  if (!app.state.decal) return;
  app.state.decal.matchGlaze = $("art-match-glaze").checked;
  redraw();
  persist();
};
$("handle-style").onchange = () => {
  if (!app.state.decal) return;
  app.state.decal.handleStyle = $("handle-style").value;
  redraw();
  persist();
};
export function syncArt() {
  const d = app.state.decal;
  $("art-controls").hidden = !d;
  if (d) {
    $("handle-style").value = d.handleStyle || "match";
    $("art-wrap").checked = !!d.wrap;
    $("art-glaze-row").hidden = !d.wrap;
    $("art-match-glaze").checked = d.matchGlaze !== false;
    $("art-width").max = Math.max(100, Math.ceil(d.wrap ? wrapSize().width : d.width));
    for (const k of ["width", "x", "y"]) $("art-" + k).value = d[k];
    $("art-size").textContent = Math.round(d.width) + " × " + Math.round(d.height) + " mm";
  }
}
for (const k of ["width", "x", "y"])
  $("art-" + k).oninput = () => {
    const d = app.state.decal;
    if (!d) return;
    const v = Number($("art-" + k).value);
    if (k === "width") d.height *= v / d.width;
    d[k] = v;
    syncArt();
    redraw();
    persist();
  };
$("art-remove").onclick = () => {
  if (!app.state.decal || !confirm("Remove the printed artwork from this mug? You can undo this.")) return;
  delete app.state.decal;
  changed();
};
$("art-upload").onchange = () => {
  const field = $("art-upload"),
    f = field.files[0];
  if (!f || f.size > 14 * 1024 * 1024) {
    if (f) notice("Choose a picture under 14 MB.");
    return;
  }
  const url = URL.createObjectURL(f),
    im = new Image();
  im.onload = () => {
    const layout = fitArtwork(im);
    const c = document.createElement("canvas"),
      s = Math.min(1, MAX_ART / Math.max(im.width, im.height));
    c.width = Math.max(1, Math.round(im.width * s));
    c.height = Math.max(1, Math.round(im.height * s));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    app.state.decal = { src: encodeArtwork(c), ...layout, wrap: true };
    sizeForWrap(app.state.decal);
    URL.revokeObjectURL(url);
    field.value = "";
    changed("Artwork fitted · saved on this device");
    camera(0);
  };
  im.onerror = () => {
    URL.revokeObjectURL(url);
    notice("Could not open that artwork.");
  };
  im.src = url;
};
