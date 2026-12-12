// Design data model: validation, cloning and the design file format. Pure: no DOM.
// Every design that enters the app (browser storage, an opened file, undo history)
// goes through normalizeDesign so that missing or broken fields fall back to safe values.

export const LIMITS = Object.freeze({
  diameter: [55, 130],
  height: [55, 145],
  depth: [0.5, 9],
  scale: [50, 180],
  lean: [5, 75],
  turn: [0, 359],
  layers: 36,
  tray: 24,
  points: 700,
  name: 60,
  notes: 2000,
  foot: [30, 130],
  belly: [-12, 24],
  wall: [2.5, 8],
  artLayers: 8,
  artSize: [4, 600],
  rotation: [-180, 180],
  knockout: [0, 80],
});

// Vessel library. Every kind is a surface of revolution described by rim diameter, foot diameter,
// height and belly (extra radius at mid-height); see vessel.mjs. "straight" always has foot = rim.
export const VESSEL_KINDS = ["straight", "tapered", "belly", "latte", "teacup"];
export const HANDLE_KINDS = ["loop", "d", "sculpt", "none"];
export const VESSEL_PRESETS = Object.freeze({
  straight: { label: "Straight mug", diameter: 84, height: 94, foot: 84, belly: 0, wall: 4.3 },
  tapered: { label: "Tapered mug", diameter: 90, height: 98, foot: 66, belly: 0, wall: 4.3 },
  belly: { label: "Rounded belly mug", diameter: 80, height: 92, foot: 68, belly: 9, wall: 4.3 },
  latte: { label: "Tall latte mug", diameter: 82, height: 128, foot: 66, belly: 0, wall: 4.3 },
  teacup: { label: "Squat teacup", diameter: 94, height: 60, foot: 52, belly: 7, wall: 3.6 },
});
const FILLS = ["none", "wrap"];
export const DEFAULTS = Object.freeze({ name: "Untitled mug", diameter: 84, height: 94, glaze: "#e7c2ba" });
export const FILE_FORMAT = "clay-cup-studio";
export const FILE_VERSION = 2;

// "picked" = a contact point chosen by tapping the piece; its position is pinAt (outline units, unscaled).
export const PINS = ["center", "top", "bottom", "left", "right", "picked"];
const HANDLE_STYLES = ["match", "glaze", "art"];
const IMAGE_SRC = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;

const finite = (v) => typeof v === "number" && Number.isFinite(v);
const num = (v, fallback) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return finite(n) ? n : fallback;
};
const within = (v, [lo, hi], fallback) => Math.max(lo, Math.min(hi, num(v, fallback)));
const text = (v, fallback, max = LIMITS.name) =>
  typeof v === "string" && v.trim() ? v.slice(0, max) : fallback;
export const isColor = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const color = (v, fallback) => (isColor(v) ? v.toLowerCase() : fallback);

function normalizePoints(points) {
  if (!Array.isArray(points)) return null;
  const out = [];
  for (const q of points.slice(0, LIMITS.points)) {
    if (!Array.isArray(q) || !finite(q[0]) || !finite(q[1])) return null;
    out.push([q[0], q[1]]);
  }
  return out.length >= 3 ? out : null;
}

export function normalizeLayer(p) {
  if (!p || typeof p !== "object") return null;
  const points = normalizePoints(p.points);
  if (!points) return null;
  const layer = {
    name: text(p.name, "Clay piece"),
    color: color(p.color, "#ffc66c"),
    depth: within(p.depth, LIMITS.depth, 2),
    points,
    x: num(p.x, 0),
    y: num(p.y, 0),
    base: Math.max(0, num(p.base, 0)),
    scale: within(p.scale, LIMITS.scale, 100),
  };
  if (p.surface === "handle") {
    layer.surface = "handle";
    layer.handleT = within(p.handleT, [0, 1], 0.5);
    layer.handleAngle = num(p.handleAngle, 0);
  }
  if (p.mount === "point") {
    layer.mount = "point";
    layer.pin = PINS.includes(p.pin) ? p.pin : "center";
    if (layer.pin === "picked") {
      if (Array.isArray(p.pinAt) && finite(p.pinAt[0]) && finite(p.pinAt[1]))
        layer.pinAt = [p.pinAt[0], p.pinAt[1]];
      else layer.pin = "center";
    }
    layer.lean = within(p.lean, LIMITS.lean, 45);
    layer.turn = within(p.turn, LIMITS.turn, 0);
  } else if (p.mount === "flush") layer.mount = "flush";
  return layer;
}

/**
 * A piece waiting in the clay tray (not yet on the mug). Points are workbench millimetres:
 * x 0..96, y 0..62 on the board, so a tray piece reopens exactly where it was shaped.
 */
export function normalizeTrayPiece(t, i = 0) {
  if (!t || typeof t !== "object") return null;
  const points = normalizePoints(t.points);
  if (!points) return null;
  return {
    id: typeof t.id === "string" && /^[\w-]{1,40}$/.test(t.id) ? t.id : "clay-" + i,
    name: text(t.name, "Clay piece"),
    color: color(t.color, "#cf8e78"),
    depth: within(t.depth, [1, 9], 4),
    points: points.map(([x, y]) => [Math.max(0, Math.min(96, x)), Math.max(0, Math.min(62, y))]),
  };
}

const isImage = (v) => typeof v === "string" && IMAGE_SRC.test(v);
let artIds = 0;
export const newArtId = () => "a" + Date.now().toString(36) + (artIds++).toString(36);

function normalizeCrop(c) {
  const f = (v, d) => within(v, [0, 1], d);
  if (!c || typeof c !== "object") return { x: 0, y: 0, w: 1, h: 1 };
  const x = f(c.x, 0),
    y = f(c.y, 0);
  return {
    x,
    y,
    w: Math.max(0.02, Math.min(1 - x, f(c.w, 1))),
    h: Math.max(0.02, Math.min(1 - y, f(c.h, 1))),
  };
}

/** One printed artwork layer. Sizes and positions are millimetres in design coordinates. */
export function normalizeArt(a) {
  if (!a || typeof a !== "object" || !isImage(a.src)) return null;
  const width = num(a.width, 0),
    height = num(a.height, 0);
  if (width <= 0 || height <= 0) return null;
  const layer = {
    id: typeof a.id === "string" && /^[\w-]{1,40}$/.test(a.id) ? a.id : newArtId(),
    name: text(a.name, "Artwork"),
    src: a.src,
    // Pixel size of the stored picture; only the ratio matters (keeps aspect ratio when cropping).
    iw: Math.max(1, num(a.iw, Math.round(width * 100))),
    ih: Math.max(1, num(a.ih, Math.round(height * 100))),
    width: within(width, LIMITS.artSize, width),
    height: within(height, LIMITS.artSize, height),
    x: num(a.x, 0),
    y: num(a.y, 0),
    rotation: within(a.rotation, LIMITS.rotation, 0),
    crop: normalizeCrop(a.crop),
    hidden: a.hidden === true,
    lock: a.lock !== false,
    fill: FILLS.includes(a.fill) ? a.fill : "none",
    knockout: within(a.knockout, LIMITS.knockout, 0),
  };
  if (isColor(a.fillColor)) layer.fillColor = a.fillColor.toLowerCase();
  return layer;
}

/** Version 1 single `decal` -> one artwork layer. */
export function decalToArt(d) {
  if (!d || typeof d !== "object") return null;
  return normalizeArt({ ...d, name: "Artwork", fill: d.wrap === true ? "wrap" : "none" });
}

export const PAPER_SIZES = ["a4", "letter"];
/** Print guide settings: paper size and the maker's own materials / colour notes. */
export function normalizeGuide(g) {
  if (!g || typeof g !== "object") return undefined;
  return {
    paper: PAPER_SIZES.includes(g.paper) ? g.paper : "a4",
    notes: typeof g.notes === "string" ? g.notes.slice(0, LIMITS.notes) : "",
  };
}

/**
 * Return a clean copy of any design-like value. Never throws.
 * Unknown fields are dropped; broken layers are skipped rather than failing the whole design.
 */
export function normalizeDesign(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const design = {
    name: text(s.name, DEFAULTS.name),
    diameter: within(s.diameter, LIMITS.diameter, DEFAULTS.diameter),
    height: within(s.height, LIMITS.height, DEFAULTS.height),
    glaze: color(s.glaze, DEFAULTS.glaze),
    layers: (Array.isArray(s.layers) ? s.layers : [])
      .map(normalizeLayer)
      .filter(Boolean)
      .slice(0, LIMITS.layers),
  };
  const tray = (Array.isArray(s.tray) ? s.tray : [])
    .map(normalizeTrayPiece)
    .filter(Boolean)
    .slice(0, LIMITS.tray);
  // Ids must be unique so the tray can tell its pieces apart.
  const ids = new Set();
  for (const [i, t] of tray.entries()) {
    if (ids.has(t.id)) t.id = "clay-" + i + "-" + ids.size;
    ids.add(t.id);
  }
  if (tray.length) design.tray = tray;
  const guide = normalizeGuide(s.guide);
  if (guide) design.guide = guide;
  const vessel = VESSEL_KINDS.includes(s.vessel) ? s.vessel : "straight",
    preset = VESSEL_PRESETS[vessel];
  design.vessel = vessel;
  design.foot =
    vessel === "straight"
      ? design.diameter
      : within(s.foot, LIMITS.foot, Math.round((design.diameter * preset.foot) / preset.diameter));
  design.belly = vessel === "straight" ? 0 : within(s.belly, LIMITS.belly, preset.belly);
  design.wall = within(s.wall, LIMITS.wall, preset.wall);
  design.handle = HANDLE_KINDS.includes(s.handle) ? s.handle : "loop";
  if (finite(s.seam)) design.seam = s.seam;
  const art = Array.isArray(s.art) ? s.art.map(normalizeArt) : [decalToArt(s.decal)];
  design.art = art.filter(Boolean).slice(0, LIMITS.artLayers);
  const artIds = new Set();
  for (const a of design.art) {
    if (artIds.has(a.id)) a.id = newArtId();
    artIds.add(a.id);
  }
  const handleStyle = s.handleStyle ?? s.decal?.handleStyle;
  design.handleStyle = HANDLE_STYLES.includes(handleStyle) ? handleStyle : "match";
  if (design.handleStyle === "art" && typeof s.handleArt === "string" && artIds.has(s.handleArt))
    design.handleArt = s.handleArt;
  design.matchGlaze = (s.matchGlaze ?? s.decal?.matchGlaze) !== false;
  return design;
}

/**
 * Deep copy that shares the (large, immutable) artwork string instead of duplicating it,
 * so undo snapshots stay cheap.
 */
export function cloneDesign(s) {
  return {
    ...s,
    art: (s.art || []).map((a) => ({ ...a, crop: { ...a.crop } })),
    ...(s.guide ? { guide: { ...s.guide } } : {}),
    layers: s.layers.map((p) => ({
      ...p,
      points: p.points.map((q) => [...q]),
      ...(p.pinAt ? { pinAt: [...p.pinAt] } : {}),
    })),
    ...(s.tray ? { tray: s.tray.map((t) => ({ ...t, points: t.points.map((q) => [...q]) })) } : {}),
  };
}

/** Compare designs, treating the artwork string by identity first for speed. */
export function sameDesign(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const srcs = (s) => (s.art || []).map((l) => l.src);
  const strip = (s) => JSON.stringify({ ...s, art: (s.art || []).map((l) => ({ ...l, src: undefined })) });
  const sa = srcs(a),
    sb = srcs(b);
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]) && strip(a) === strip(b);
}

export function toDesignFile(design, appVersion = "") {
  return JSON.stringify({
    format: FILE_FORMAT,
    version: FILE_VERSION,
    app: appVersion,
    savedAt: new Date().toISOString(),
    design: normalizeDesign(design),
  });
}

/** Parse a .claycup.json file. Also accepts a bare design object from older copies. */
export function fromDesignFile(textContent) {
  let data;
  try {
    data = JSON.parse(textContent);
  } catch {
    throw new Error("This file is not a Clay Cup Studio design.");
  }
  if (data?.format === FILE_FORMAT) {
    if (typeof data.version !== "number" || data.version > FILE_VERSION)
      throw new Error("This design was saved by a newer version of the studio.");
    return normalizeDesign(data.design);
  }
  if (data && Array.isArray(data.layers)) return normalizeDesign(data);
  throw new Error("This file is not a Clay Cup Studio design.");
}
