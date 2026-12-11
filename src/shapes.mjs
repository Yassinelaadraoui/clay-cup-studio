// Built-in clay outlines and the clay piece factory. Pure: no DOM or Three.js.
export const circle = (cx = 0, cy = 0, rx = 7, ry = rx) =>
  Array.from({ length: 36 }, (_, i) => [
    cx + rx * Math.cos((i * Math.PI) / 18),
    cy + ry * Math.sin((i * Math.PI) / 18),
  ]);

export const shapes = {
  bolt: [
    [-5, -13],
    [8, -13],
    [2, -3],
    [9, -3],
    [-5, 14],
    [-1, 2],
    [-8, 2],
  ],
  star: Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2,
      r = i % 2 ? 4 : 9;
    return [r * Math.cos(a), r * Math.sin(a)];
  }),
  heart: [
    [0, 10],
    [-9, 1],
    [-10, -4],
    [-7, -8],
    [-3, -8],
    [0, -4],
    [3, -8],
    [7, -8],
    [10, -4],
    [9, 1],
  ],
  circle: circle(),
};

export const piece = (name, color, depth, points, x = 0, y = 0, base = 0) => ({
  name,
  color,
  depth,
  points,
  x,
  y,
  base,
  scale: 100,
});

/** Outline of a piece in mug-surface millimetres (scaled and offset). */
export function coords(p) {
  return p.points.map(([x, y]) => [(x * p.scale) / 100 + p.x, (y * p.scale) / 100 + p.y]);
}
