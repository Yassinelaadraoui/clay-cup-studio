// Artwork layer maths. Pure: no DOM or Three.js, so it is unit tested in Node.
// A layer (see normalizeArt in draft.mjs) is placed in design coordinates: x around the wall in mm
// (0 = front centre), y DOWN from the middle of the body in mm, width/height in mm, rotation in degrees.
// The picture itself is never changed: crop, rotation, background removal and fill are settings.
import { LIMITS, newArtId } from "./draft.mjs";

const clamp = (v, l, h) => Math.max(l, Math.min(h, v));

/** Width / height of the visible (cropped) part of the picture. */
export const aspectOf = (a) => (a.crop.w * a.iw) / (a.crop.h * a.ih);

/** Set the width in mm; the height follows when the aspect ratio is locked. */
export function setWidth(a, w) {
  a.width = clamp(w, ...LIMITS.artSize);
  if (a.lock) a.height = clamp(a.width / aspectOf(a), ...LIMITS.artSize);
  return a;
}
/** Set the height in mm; the width follows when the aspect ratio is locked. */
export function setHeight(a, h) {
  a.height = clamp(h, ...LIMITS.artSize);
  if (a.lock) a.width = clamp(a.height * aspectOf(a), ...LIMITS.artSize);
  return a;
}
/** Re-lock the aspect ratio (keeps the height). */
export function lockAspect(a, lock = true) {
  a.lock = lock;
  if (lock) setHeight(a, a.height);
  return a;
}

/** Fit the printed band height, centred vertically on the band (band = surface.printBand). */
export function fitHeight(a, band) {
  setHeight(a, band.top - band.bottom);
  a.y = -(band.top + band.bottom) / 2;
  a.rotation = 0;
  return a;
}
/** Fit the whole way round (360°) at the current position. */
export function fitWidth(a, circumference) {
  setWidth(a, circumference);
  return a;
}
/** Front fit: as big as fits in the front third of the mug and the band, centred on the front. */
export function fitFront(a, band, circumference) {
  const maxH = Math.max(20, band.top - band.bottom - 6),
    maxW = circumference * 0.3,
    ratio = aspectOf(a);
  const w = Math.min(maxW, maxH * ratio);
  a.lock = true;
  setWidth(a, w);
  a.x = 0;
  a.y = -(band.top + band.bottom) / 2;
  a.rotation = 0;
  return a;
}

/** Crop to a rectangle of the original picture (fractions 0..1), keeping height and centre. */
export function setCrop(a, crop) {
  const x = clamp(crop.x ?? a.crop.x, 0, 0.98),
    y = clamp(crop.y ?? a.crop.y, 0, 0.98);
  a.crop = {
    x,
    y,
    w: clamp(crop.w ?? a.crop.w, 0.02, 1 - x),
    h: clamp(crop.h ?? a.crop.h, 0.02, 1 - y),
  };
  if (a.lock) setHeight(a, a.height);
  return a;
}

/** Undo every picture edit (crop, rotation, background removal, fill colour) and refit to the front. */
export function resetEdits(a, band, circumference) {
  a.crop = { x: 0, y: 0, w: 1, h: 1 };
  a.rotation = 0;
  a.knockout = 0;
  delete a.fillColor;
  a.lock = true;
  return fitFront(a, band, circumference);
}

/** Swap the picture of a layer, keeping its place, height and rotation (e.g. "replace the portrait"). */
export function replacePicture(a, src, iw, ih) {
  a.src = src;
  a.iw = iw;
  a.ih = ih;
  a.crop = { x: 0, y: 0, w: 1, h: 1 };
  a.knockout = 0;
  a.lock = true;
  setHeight(a, a.height);
  return a;
}

/** A new layer for a picture of iw × ih pixels. The first picture on a mug becomes a full wrap. */
export function newLayer(src, iw, ih, { band, circumference, first = false, name = "Artwork" }) {
  const a = {
    id: newArtId(),
    name,
    src,
    iw,
    ih,
    width: 10,
    height: 10,
    x: 0,
    y: 0,
    rotation: 0,
    crop: { x: 0, y: 0, w: 1, h: 1 },
    hidden: false,
    lock: true,
    fill: first ? "wrap" : "none",
    knockout: 0,
  };
  if (first) fitHeight(a, band);
  else fitFront(a, band, circumference);
  return a;
}

/** Move layer i one step up (toward the viewer, dir = +1) or down (dir = -1). Returns the new index. */
export function moveLayer(art, i, dir) {
  const j = clamp(i + dir, 0, art.length - 1);
  if (j !== i) [art[i], art[j]] = [art[j], art[i]];
  return j;
}

/** Wrap a design x into [-C/2, C/2). */
export function wrapX(x, circumference) {
  const c = circumference;
  return ((((x + c / 2) % c) + c) % c) - c / 2;
}

/** True if design point (x, y) is on the layer (rotation and wrap-around included). */
export function hitLayer(a, x, y, circumference) {
  const dx = wrapX(x - a.x, circumference),
    dy = y - a.y,
    r = (-a.rotation * Math.PI) / 180,
    u = dx * Math.cos(r) - dy * Math.sin(r),
    v = dx * Math.sin(r) + dy * Math.cos(r);
  return Math.abs(u) <= a.width / 2 && Math.abs(v) <= a.height / 2;
}

/** Topmost visible layer under a design point, or -1. Layers later in the list are on top. */
export function layerAt(art, x, y, circumference) {
  for (let i = art.length - 1; i >= 0; i--)
    if (!art[i].hidden && hitLayer(art[i], x, y, circumference)) return i;
  return -1;
}

export const hasArtwork = (design) => !!design?.art?.some((a) => !a.hidden);
