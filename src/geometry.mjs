// Pure geometry helpers for clay pieces (Three.js maths only, no rendering or DOM).
import * as T from "three";

export function pinPoint(p, pts) {
  const option = p.pin || "center";
  if (option === "top" || option === "bottom" || option === "left" || option === "right") {
    const k = option === "top" || option === "bottom" ? 1 : 0,
      sign = option === "bottom" || option === "right" ? 1 : -1;
    return pts.reduce((a, b) => (sign * b[k] > sign * a[k] ? b : a));
  }
  const vv = pts.map(([x, y]) => new T.Vector2(x, y)),
    triangles = T.ShapeUtils.triangulateShape(vv, []);
  let closest = pts[0],
    best = Infinity;
  for (const tri of triangles) {
    const avg = tri.reduce(([x, y], i) => [x + pts[i][0] / 3, y + pts[i][1] / 3], [0, 0]),
      d = Math.hypot(...avg);
    if (d < best) {
      best = d;
      closest = avg;
    }
  }
  return closest;
}
export function capAnchor(a, b, c, anchor) {
  if (Math.abs(a[2] - b[2]) + Math.abs(a[2] - c[2]) > 1e-4) return null;
  const q = [anchor[0], -anchor[1], a[2]],
    cross = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  const area = cross(a, b, c);
  if (Math.abs(area) < 1e-5) return null;
  const u = cross(a, b, q) / area,
    v = cross(b, c, q) / area,
    w = cross(c, a, q) / area;
  return Math.min(u, v, w) > 1e-5 ? q : null;
}
