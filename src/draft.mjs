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
});
export const DEFAULTS = Object.freeze({ name: "Untitled mug", diameter: 84, height: 94, glaze: "#e7c2ba" });
export const FILE_FORMAT = "clay-cup-studio";
export const FILE_VERSION = 1;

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

export function normalizeDecal(d) {
  if (!d || typeof d !== "object" || typeof d.src !== "string" || !IMAGE_SRC.test(d.src)) return undefined;
  const width = num(d.width, 0),
    height = num(d.height, 0);
  if (width <= 0 || height <= 0) return undefined;
  const decal = { src: d.src, width, height, x: num(d.x, 0), y: num(d.y, 0), wrap: d.wrap === true };
  if (typeof d.matchGlaze === "boolean") decal.matchGlaze = d.matchGlaze;
  if (HANDLE_STYLES.includes(d.handleStyle)) decal.handleStyle = d.handleStyle;
  return decal;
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
  const decal = normalizeDecal(s.decal);
  if (decal) design.decal = decal;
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
  return design;
}

/**
 * Deep copy that shares the (large, immutable) artwork string instead of duplicating it,
 * so undo snapshots stay cheap.
 */
export function cloneDesign(s) {
  return {
    ...s,
    decal: s.decal ? { ...s.decal } : undefined,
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
  const strip = (s) => JSON.stringify({ ...s, decal: s.decal ? { ...s.decal, src: undefined } : undefined });
  return (a.decal?.src ?? "") === (b.decal?.src ?? "") && strip(a) === strip(b);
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
