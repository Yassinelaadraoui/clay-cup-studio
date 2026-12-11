// Clay tray maths: outlines of pieces waiting on the workbench. Pure: no DOM or Three.js.
// Tray outlines are in workbench millimetres: x 0..BOARD.width, y 0..BOARD.height.

export const BOARD = Object.freeze({ width: 96, height: 62, margin: 2 });

const keep = (v, hi) => Math.max(BOARD.margin, Math.min(hi - BOARD.margin, v));
export const onBoard = ([x, y]) => [keep(x, BOARD.width), keep(y, BOARD.height)];

/** A fresh, slightly irregular lump of clay in the middle of the board. */
export function lump() {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i * Math.PI) / 36,
      r = 14 + Math.cos(a * 3) + 0.6 * Math.sin(a * 5);
    return [48 + Math.cos(a) * r, 30.2 + Math.sin(a) * r * 0.68];
  });
}

export function outlineBox(pts) {
  const xs = pts.map((q) => q[0]),
    ys = pts.map((q) => q[1]);
  const box = {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
  return { ...box, cx: (box.left + box.right) / 2, cy: (box.top + box.bottom) / 2 };
}

/** Width and height of an outline in millimetres. */
export function outlineSize(pts) {
  const b = outlineBox(pts);
  return { width: b.right - b.left, height: b.bottom - b.top };
}

export function outlineArea(pts) {
  return (
    Math.abs(
      pts.reduce((sum, [x, y], i) => {
        const [a, b] = pts[(i + 1) % pts.length];
        return sum + x * b - y * a;
      }, 0),
    ) / 2
  );
}

/** Mirror left-right about the outline's own middle (reversed so the winding stays the same). */
export function mirrorOutline(pts) {
  const { cx } = outlineBox(pts);
  return pts.map(([x, y]) => [2 * cx - x, y]).reverse();
}

/** Rotate by degrees (clockwise on screen) about the outline's own middle. */
export function rotateOutline(pts, degrees) {
  const { cx, cy } = outlineBox(pts),
    a = (degrees * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}

/** Move an outline so its middle is at (cx, cy), keeping it on the board where it fits. */
export function centreOutline(pts, cx = BOARD.width / 2, cy = BOARD.height / 2) {
  const b = outlineBox(pts);
  return pts.map(([x, y]) => onBoard([x - b.cx + cx, y - b.cy + cy]));
}

/** Fit any outline (e.g. a trace) onto the board at most `size` mm across, centred. */
export function fitOnBoard(pts, size = 40) {
  const s0 = outlineSize(pts),
    k = Math.min(
      1,
      size / Math.max(s0.width, s0.height, 1e-6),
      (BOARD.height - 6) / Math.max(s0.height, 1e-6),
    );
  const b = outlineBox(pts);
  return centreOutline(pts.map(([x, y]) => [(x - b.cx) * k, (y - b.cy) * k]));
}

/** Outline relative to its own middle, as used by clay layers on the mug (mm). */
export const toPiecePoints = (pts) => {
  const { cx, cy } = outlineBox(pts);
  return pts.map(([x, y]) => [x - cx, y - cy]);
};

let counter = 0;
export const newTrayId = () => "clay-" + Date.now().toString(36) + "-" + (counter++).toString(36);

/** Convert the single version 1 workbench draft (480 x 310 px canvas, 5 px per mm) to a tray piece. */
export function fromLegacyBench(draft) {
  if (!draft || !Array.isArray(draft.points) || draft.points.length < 3) return null;
  if (!draft.points.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])))
    return null;
  return {
    id: newTrayId(),
    name: (typeof draft.name === "string" && draft.name.trim()) || "Workbench clay",
    color: /^#[0-9a-f]{6}$/i.test(draft.color) ? draft.color : "#cf8e78",
    depth: Math.max(1, Math.min(9, Number(draft.thickness) || 4)),
    points: draft.points.map(([x, y]) => onBoard([x / 5, y / 5])),
  };
}
