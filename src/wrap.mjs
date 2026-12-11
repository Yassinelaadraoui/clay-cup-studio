// Artwork pictures and the composite print wrap. Every visible artwork layer is drawn, in order,
// onto one canvas that covers the whole printed band of the mug (design x all the way round,
// starting at the seam). The 3D preview, the flat wrap view and the print guide all use it, so they
// always agree. The original pictures are never changed; crop, background removal and fill are
// applied here, at drawing time.
import { wrapX } from "./layers.mjs";

/** src -> { canvas, promise } for decoded pictures (downscaled to at most 2048 px). */
const pictures = new Map();
const listeners = new Set();
/** Call fn whenever another picture finishes decoding. */
export const onPictureLoaded = (fn) => listeners.add(fn);

const MAX_SIDE = 2048;

export function loadPicture(src) {
  let entry = pictures.get(src);
  if (!entry) {
    entry = { canvas: null, failed: false };
    entry.promise = new Promise((resolve) => {
      const im = new Image();
      im.onload = () => {
        const w = im.naturalWidth || 480,
          h = im.naturalHeight || 480,
          s = Math.min(1, MAX_SIDE / Math.max(w, h)),
          c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * s));
        c.height = Math.max(1, Math.round(h * s));
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        entry.canvas = c;
        resolve(c);
        listeners.forEach((fn) => fn(src));
      };
      im.onerror = () => {
        entry.failed = true;
        resolve(null);
        listeners.forEach((fn) => fn(src));
      };
      im.src = src;
    });
    pictures.set(src, entry);
    if (pictures.size > 24) pictures.delete(pictures.keys().next().value);
  }
  return entry;
}
/** The decoded picture, or null while it loads. Starts loading if needed. */
export const picture = (src) => loadPicture(src).canvas;
export const pictureFailed = (src) => loadPicture(src).failed;

/** True when every visible layer's picture is decoded (or failed). */
export const artReady = (design) =>
  (design.art || []).every((a) => a.hidden || picture(a.src) || pictureFailed(a.src));
/** Wait for every visible layer's picture. */
export const readyAll = (design) =>
  Promise.all((design.art || []).filter((a) => !a.hidden).map((a) => loadPicture(a.src).promise));

const processedCache = new Map();
/**
 * The layer's picture with its crop and background removal applied (a canvas), or null while
 * loading. Background removal flood-fills from the picture edges, so the same colour inside the
 * artwork (e.g. white eyes on a white background) is kept.
 */
export function processed(a) {
  const src = picture(a.src);
  if (!src) return null;
  const key = [a.id, a.crop.x, a.crop.y, a.crop.w, a.crop.h, a.knockout].join("|");
  const hit = processedCache.get(key);
  if (hit && hit.src === src) return hit.canvas;
  const sx = Math.round(a.crop.x * src.width),
    sy = Math.round(a.crop.y * src.height),
    w = Math.max(1, Math.round(a.crop.w * src.width)),
    h = Math.max(1, Math.round(a.crop.h * src.height));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: a.knockout > 0 });
  g.drawImage(src, sx, sy, w, h, 0, 0, w, h);
  if (a.knockout > 0) knockout(g, w, h, a.knockout);
  for (const k of processedCache.keys()) if (k.startsWith(a.id + "|")) processedCache.delete(k);
  processedCache.set(key, { src, canvas: c });
  return c;
}

/** Make the background transparent: flood fill from the border within a colour tolerance. */
function knockout(g, w, h, amount) {
  const data = g.getImageData(0, 0, w, h),
    px = data.data,
    tol = amount * 2.4,
    soft = tol * 1.35;
  const seed = borderColor(px, w, h);
  if (!seed) return;
  const dist = (i) => Math.hypot(px[i] - seed[0], px[i + 1] - seed[1], px[i + 2] - seed[2]);
  const seen = new Uint8Array(w * h),
    stack = [];
  const push = (x, y) => {
    const k = y * w + x;
    if (seen[k]) return;
    seen[k] = 1;
    const i = k * 4;
    if (px[i + 3] < 16 || dist(i) <= soft) stack.push(k);
  };
  for (let x = 0; x < w; x++) (push(x, 0), push(x, h - 1));
  for (let y = 0; y < h; y++) (push(0, y), push(w - 1, y));
  while (stack.length) {
    const k = stack.pop(),
      i = k * 4,
      d = dist(i);
    // Fully clear inside the tolerance, feathered in the soft band, so edges stay smooth.
    px[i + 3] = d <= tol ? 0 : Math.round(px[i + 3] * ((d - tol) / (soft - tol)));
    const x = k % w,
      y = (k - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  g.putImageData(data, 0, 0);
}

/** Average colour of the opaque border pixels, or null if the border is transparent. */
function borderColor(px, w, h) {
  const sum = [0, 0, 0];
  let n = 0;
  const add = (x, y) => {
    const i = (y * w + x) * 4;
    if (px[i + 3] < 120) return;
    sum[0] += px[i];
    sum[1] += px[i + 1];
    sum[2] += px[i + 2];
    n++;
  };
  const step = Math.max(1, Math.floor(Math.max(w, h) / 200));
  for (let x = 0; x < w; x += step) (add(x, 0), add(x, h - 1));
  for (let y = 0; y < h; y += step) (add(0, y), add(w - 1, y));
  return n ? sum.map((v) => v / n) : null;
}

const hex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** The colour used to fill the rest of the wrap: the chosen fill colour, else the picture's corner colour. */
export function fillColorOf(a) {
  if (a.fillColor) return a.fillColor;
  const c = processed(a);
  if (!c) return null;
  const t = document.createElement("canvas");
  t.width = t.height = 36;
  const q = t.getContext("2d", { willReadFrequently: true });
  q.drawImage(c, 0, 0, 36, 36);
  const px = q.getImageData(0, 0, 36, 36).data;
  const corners = [0, 35, 35 * 36, 36 * 36 - 1]
    .map((i) => Array.from(px.subarray(i * 4, i * 4 + 4)))
    .filter((p) => p[3] > 120);
  if (!corners.length) return null;
  return hex([0, 1, 2].map((k) => corners.reduce((s, p) => s + p[k], 0) / corners.length));
}

/**
 * Draw the whole printed band. Returns { canvas, glaze } where glaze is the fill colour of the top
 * full-wrap layer (used to match the rim and inside) or null.
 * @param design   the design (art, seam)
 * @param surface  createSurface(design)
 * @param widthPx  canvas width; the height keeps millimetres square
 */
export function composeWrap(design, surface, widthPx) {
  const C = surface.circumference,
    band = surface.printBand,
    bandH = Math.max(1, band.top - band.bottom),
    W = Math.max(64, Math.round(widthPx)),
    H = Math.max(16, Math.round((W * bandH) / C)),
    sx = W / C,
    sy = H / bandH;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  let glaze = null;
  for (const a of design.art || []) {
    if (a.hidden) continue;
    const im = processed(a);
    if (!im) continue;
    const ow = a.width * sx,
      oh = a.height * sy,
      cx = (wrapX(a.x - surface.seamX, C) + C) % C,
      cxPx = cx * sx,
      cyPx = (band.top + a.y) * sy;
    if (a.fill === "wrap") {
      // Transparent corners: continue with the mug's glaze (as version 1 did).
      const color = fillColorOf(a) ?? design.glaze;
      if (color) {
        g.fillStyle = color;
        g.fillRect(0, 0, W, H);
        glaze = color;
        if (!a.rotation)
          for (const dx of [-W, 0, W]) edgeBlend(g, im, cxPx + dx - ow / 2, cyPx - oh / 2, ow, oh, W);
      }
    }
    for (const dx of [-W, 0, W]) {
      g.save();
      g.translate(cxPx + dx, cyPx);
      g.rotate((a.rotation * Math.PI) / 180);
      g.drawImage(im, -ow / 2, -oh / 2, ow, oh);
      g.restore();
    }
  }
  return { canvas, glaze };
}

/** Stretch the outermost columns of the picture outwards and fade them, so a full wrap has no hard edge. */
function edgeBlend(g, im, x, y, ow, oh, W) {
  const cross = Math.min(W * 0.16, Math.max(12, (W - ow) / 5));
  for (const right of [false, true]) {
    const s = document.createElement("canvas");
    s.width = Math.max(1, Math.ceil(cross));
    s.height = Math.max(1, Math.ceil(oh));
    const z = s.getContext("2d");
    z.drawImage(im, right ? im.width - 1 : 0, 0, 1, im.height, 0, 0, s.width, s.height);
    z.globalCompositeOperation = "destination-in";
    const fade = z.createLinearGradient(0, 0, s.width, 0);
    fade.addColorStop(0, right ? "black" : "transparent");
    fade.addColorStop(1, right ? "transparent" : "black");
    z.fillStyle = fade;
    z.fillRect(0, 0, s.width, s.height);
    g.drawImage(s, right ? x + ow : x - cross, y, cross, oh);
  }
}
