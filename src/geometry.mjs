// Pure geometry helpers for clay pieces (Three.js maths only, no rendering or DOM).
import * as T from "three";

/** True if [x, y] is inside the closed outline pts (even-odd rule). */
export function insideOutline(pts, [x, y]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Closest point to q on the outline's edges. */
export function nearestOnOutline(pts, q) {
  let best = pts[0],
    bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = dx * dx + dy * dy,
      t = len ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / len)) : 0,
      c = [a[0] + dx * t, a[1] + dy * t],
      d = Math.hypot(c[0] - q[0], c[1] - q[1]);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/**
 * Keep a picked contact on the clay: a point outside the outline moves to the nearest edge,
 * then a little inside it so the contact never sits on a bare corner.
 */
export function clampToOutline(pts, q) {
  if (insideOutline(pts, q)) return [q[0], q[1]];
  const edge = nearestOnOutline(pts, q),
    cx = pts.reduce((s, a) => s + a[0], 0) / pts.length,
    cy = pts.reduce((s, a) => s + a[1], 0) / pts.length,
    d = Math.hypot(cx - edge[0], cy - edge[1]) || 1,
    step = Math.min(0.4, d * 0.5);
  const moved = [edge[0] + ((cx - edge[0]) / d) * step, edge[1] + ((cy - edge[1]) / d) * step];
  return insideOutline(pts, moved) ? moved : edge;
}

/** Contact point of a single-point piece, in the same (scaled) units as pts. */
export function pinPoint(p, pts) {
  const option = p.pin || "center";
  if (option === "picked" && Array.isArray(p.pinAt)) {
    const k = (p.scale ?? 100) / 100;
    return clampToOutline(pts, [p.pinAt[0] * k, p.pinAt[1] * k]);
  }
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

/**
 * Placement checks for one clay piece, from the meshes buildPiece() made for it.
 * These are visual sanity checks (does it cut into the mug, hang in the air, fill the handle
 * gap), NOT a promise that a joint is strong or that the piece is safe to fire.
 * @returns {{code:string,text:string}[]}
 */
export function placementIssues(p, meshes, surface) {
  const issues = [];
  if (p.surface === "handle" && !surface.handle)
    return [
      { code: "no-handle", text: "This mug has no handle, so the piece is hidden. Move it to the wall." },
    ];
  const clay = meshes.find((m) => m.userData.role === "clay");
  if (!clay) return [{ code: "shape", text: "The outline is too small or broken to build." }];
  const a = clay.geometry.attributes.position,
    onHandle = p.surface === "handle",
    pointed = p.mount === "point";
  const tube = surface.handle?.tubeRadius ?? 0,
    samples = surface.handle ? surface.handle.curve.getSpacedPoints(96) : [];
  let above = 0,
    below = 0,
    inWall = 0,
    inHandle = 0,
    inGrip = 0;
  const v = new T.Vector3();
  const nearHandle = (q) => {
    let best = Infinity;
    for (const c of samples) best = Math.min(best, c.distanceTo(q));
    return best;
  };
  // Far side of the handle loop at height y (where the fingers stop), or null outside the loop.
  const farX = (y) => {
    let x = -Infinity;
    for (const c of samples) if (Math.abs(c.y - y) < 2.5) x = Math.max(x, c.x);
    return x;
  };
  for (let i = 0; i < a.count; i++) {
    v.set(a.getX(i), a.getY(i), a.getZ(i));
    const radial = Math.hypot(v.x, v.z),
      onBody = v.y >= surface.bottom && v.y <= surface.top;
    if (!onHandle && !pointed) {
      above = Math.max(above, v.y - surface.top);
      below = Math.max(below, surface.bottom - v.y);
    }
    if (onBody && radial < surface.radiusAt(v.y) - 0.6) inWall++;
    if (!samples.length) continue;
    const d = nearHandle(v);
    if (!onHandle && d < tube - 0.4) inHandle++;
    const far = farX(v.y);
    if (
      d > tube + 0.2 &&
      Math.abs(v.z) < tube + 1.5 &&
      v.x > surface.radiusAt(v.y) + 0.5 &&
      v.x < far - tube - 0.5
    )
      inGrip++;
  }
  if (pointed && !onHandle) {
    const y = -p.y;
    if (y > surface.top - 0.5 || y < surface.bottom + 0.5)
      issues.push({
        code: "floating",
        text: "The contact point is off the mug wall, so this piece would float. Move it onto the wall.",
      });
  }
  if (above > 1)
    issues.push({
      code: "floating",
      text: "About " + Math.round(above) + " mm hangs above the rim with nothing behind it.",
    });
  if (below > 1)
    issues.push({
      code: "floating",
      text: "About " + Math.round(below) + " mm hangs below the foot with nothing behind it.",
    });
  if (inWall > 2)
    issues.push({ code: "clipping", text: "Part of the piece cuts into the mug wall. Tilt or move it out." });
  if (inHandle > 2)
    issues.push({
      code: "clipping",
      text: "Part of the piece runs into the handle. Move it away from the handle.",
    });
  if (inGrip > 2)
    issues.push({
      code: "grip",
      text: "It sticks into the gap where fingers hold the handle. Check it still feels comfortable to hold.",
    });
  return issues;
}
