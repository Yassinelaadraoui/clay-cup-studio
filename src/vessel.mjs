// THE shared surface model. Every part of the app that needs to know where the mug wall or
// handle is (3D render, touch hit-testing, clay attachment, artwork mapping, print layout and
// export) must ask a Surface from createSurface() instead of assuming a cylinder.
//
// Coordinates (millimetres, Three.js Y-up):
//   y      height; 0 is the middle of the body, +y is up.
//   theta  angle around the axis; 0 faces the viewer (+Z, "front centre"), +PI/2 is the handle side (+X).
// Design placement coordinates (what is saved in a design):
//   p.x    distance around the wall in mm, measured at the reference radius (refRadius); theta = p.x / refRadius
//   p.y    distance DOWN from the middle in mm (so y = -p.y). Kept from version 1 for compatibility.
//
// Every vessel is a surface of revolution. With u = 0 at the foot and 1 at the rim:
//   radius(u) = foot/2 + (rim/2 - foot/2) * u + belly * 4u(1 - u)
// so "straight" is a cylinder, "tapered" and "latte" are cones (both unroll exactly), and "belly" and
// "teacup" bulge (they do not unroll flat; print uses cone bands as a placement reference).
// The straight vessel reproduces version 1 exactly.
import * as T from "three";
import { VESSEL_KINDS, VESSEL_PRESETS, HANDLE_KINDS } from "./draft.mjs";

export { VESSEL_KINDS, VESSEL_PRESETS, HANDLE_KINDS };

const TAU = Math.PI * 2;
/** Wrap any angle into [0, 2PI). */
const turn01 = (a) => ((a % TAU) + TAU) % TAU;

/**
 * @typedef {object} UnrollBand  one flat paper piece (a cone frustum, or a rectangle for a cylinder)
 * @property {number} yTop
 * @property {number} yBottom
 * @property {number} rTop
 * @property {number} rBottom
 * @property {"rect"|"sector"} shape
 * @property {number} width        paper bounding box (mm)
 * @property {number} height
 * @property {number} slant        true wall length of the band (mm)
 * @property {[number,number][]} outline  closed paper outline (mm, y down, inside the bounding box)
 * @property {(theta:number,y:number)=>[number,number]} map  wall point -> paper point (mm, y down); cut at the seam
 */

/**
 * @typedef {object} Surface
 * @property {string} kind
 * @property {number} height        body height (mm)
 * @property {number} top           y of the rim
 * @property {number} bottom        y of the foot
 * @property {number} rimRadius
 * @property {number} footRadius
 * @property {number} wall          wall thickness (mm)
 * @property {number} refRadius     radius that design x coordinates are measured at
 * @property {(y:number)=>number} radiusAt   outer wall radius at height y (constant above the rim / below the foot)
 * @property {(y:number)=>number} slopeAt    d radius / d y
 * @property {(theta:number,y:number,offset?:number,target?:T.Vector3)=>T.Vector3} point  wall point, pushed out along the normal by offset
 * @property {(theta:number,y:number,target?:T.Vector3)=>T.Vector3} normal  outward unit normal
 * @property {(x:number)=>number} thetaOf    design x (mm) -> theta
 * @property {(theta:number)=>number} xOf    theta -> design x (mm)
 * @property {number} circumference  length of design x around the wall (2*PI*refRadius)
 * @property {{top:number,bottom:number}} printBand  y range covered by printed artwork
 * @property {number} seamX          design x (mm) where the printed wrap is cut (default: handle side)
 * @property {number} handleX        design x (mm) of the handle centre line
 * @property {boolean} developable   true if the wall unrolls flat exactly (cylinder or cone)
 * @property {T.Vector2[]} profile   lathe profile (outer wall, rim, inside) for rendering
 * @property {{kind:string, curve:T.Curve<T.Vector3>, tubeRadius:number, joints:{top:number,bottom:number}}|null} handle
 * @property {(ray:T.Ray)=>{theta:number,y:number,distance:number}|null} intersect  ray vs outer wall
 * @property {(bands?:number)=>{exact:boolean, error:number, bands:UnrollBand[]}} unroll  flat print development of the print band
 */

/** Resolved vessel numbers for a design (missing fields fall back to the straight version 1 mug). */
export function vesselOf(design) {
  const kind = VESSEL_KINDS.includes(design.vessel) ? design.vessel : "straight";
  const diameter = design.diameter ?? 84;
  return {
    kind,
    diameter,
    height: design.height ?? 94,
    foot: kind === "straight" ? diameter : (design.foot ?? diameter),
    belly: kind === "straight" ? 0 : (design.belly ?? 0),
    wall: design.wall ?? 4.3,
    handle: HANDLE_KINDS.includes(design.handle) ? design.handle : "loop",
  };
}

/** @returns {Surface} */
export function createSurface(design) {
  const v = vesselOf(design),
    h = v.height,
    q = h / 2,
    rimR = v.diameter / 2,
    footR = v.foot / 2,
    belly = v.belly,
    wall = v.wall;
  const uOf = (y) => Math.min(1, Math.max(0, (y + q) / h));
  const radiusAt = (y) => {
    const u = uOf(y);
    return footR + (rimR - footR) * u + belly * 4 * u * (1 - u);
  };
  const slopeAt = (y) => {
    if (y < -q || y > q) return 0;
    const u = uOf(y);
    return (rimR - footR + belly * 4 * (1 - 2 * u)) / h;
  };
  const normal = (theta, y, target = new T.Vector3()) =>
    target.set(Math.sin(theta), -slopeAt(y), Math.cos(theta)).normalize();
  const n = new T.Vector3();
  const point = (theta, y, offset = 0, target = new T.Vector3()) => {
    const rr = radiusAt(y);
    target.set(Math.sin(theta) * rr, y, Math.cos(theta) * rr);
    if (offset) target.addScaledVector(normal(theta, y, n), offset);
    return target;
  };
  const refRadius = radiusAt(0),
    circumference = TAU * refRadius,
    thetaOf = (x) => x / refRadius,
    xOf = (theta) => theta * refRadius;

  // Printed band: 3 mm clear of the rim, and above any part of the foot that curves too steeply for a transfer.
  let bandBottom = -q + 3;
  if (belly > 0) {
    while (bandBottom < 0 && Math.abs(slopeAt(bandBottom)) > 0.75) bandBottom += 0.5;
  }
  const printBand = { top: q - 3, bottom: bandBottom };

  // Lathe profile: foot, outer wall, rounded rim, inner wall, floor.
  const profile = [new T.Vector2(0, -q), new T.Vector2(Math.max(1, footR - 4), -q)];
  const rows = belly ? 40 : 1;
  for (let i = 0; i <= rows; i++) {
    const y = -q + 2 + ((h - 4) * i) / rows;
    profile.push(new T.Vector2(radiusAt(y), y));
  }
  const inner = (y) => Math.max(1, radiusAt(y) - wall * Math.hypot(1, slopeAt(y)));
  profile.push(
    new T.Vector2(rimR - 0.4, q - 0.5),
    new T.Vector2(rimR - 1.5, q),
    new T.Vector2(Math.max(1.5, rimR - wall + 0.8), q),
    new T.Vector2(inner(q - 1) - 0.2, q - 1),
  );
  const floor = -q + Math.max(4, wall);
  for (let i = 1; i <= rows; i++) {
    const y = q - 1 - ((q - 1 - (floor + 2)) * i) / rows;
    profile.push(new T.Vector2(inner(y), y));
  }
  profile.push(new T.Vector2(Math.max(0.5, inner(floor + 2) - 1.5), floor), new T.Vector2(0, floor));

  const handleX = xOf(Math.PI / 2);
  const seamX = Number.isFinite(design.seam) ? design.seam : handleX;

  return {
    kind: v.kind,
    height: h,
    top: q,
    bottom: -q,
    rimRadius: rimR,
    footRadius: footR,
    wall,
    refRadius,
    radiusAt,
    slopeAt,
    point,
    normal,
    thetaOf,
    xOf,
    circumference,
    printBand,
    seamX,
    handleX,
    developable: belly === 0,
    profile,
    handle: makeHandle(v.handle, radiusAt, q, h),
    intersect(ray) {
      return intersect(
        ray,
        radiusAt,
        q,
        Math.max(rimR, footR, radiusAt(0), radiusAt(q / 2), radiusAt(-q / 2)),
      );
    },
    unroll(bands) {
      return unroll({ radiusAt, printBand, belly, seamTheta: thetaOf(seamX), bands });
    },
  };
}

/** The handle centre line, in the XY plane on the +X (theta = PI/2) side. */
function makeHandle(kind, radiusAt, q, h) {
  if (kind === "none") return null;
  const yT = q * 0.54,
    yB = -q * 0.56;
  let wide = 0;
  for (let y = yB; y <= yT; y += 2) wide = Math.max(wide, radiusAt(y));
  const a0 = radiusAt(yT) - 2,
    a1 = radiusAt(yB) - 2,
    reach = Math.max(24, Math.min(40, 34 * Math.sqrt(h / 94))),
    out = wide + reach;
  const P = (x, y) => new T.Vector3(x, y, 0);
  let curve, tubeRadius;
  if (kind === "d") {
    curve = new T.CatmullRomCurve3(
      [
        P(a0, yT),
        P(wide + reach * 0.55, yT + 1.5),
        P(out, yT - 5),
        P(out + 0.5, (yT + yB) / 2),
        P(out, yB + 5),
        P(wide + reach * 0.55, yB - 1),
        P(a1, yB),
      ],
      false,
      "centripetal",
    );
    tubeRadius = 5.5;
  } else if (kind === "sculpt") {
    // A swept handle: rises over the top joint into a thumb rest, then curls in at the tail.
    curve = new T.CatmullRomCurve3(
      [
        P(a0, yT),
        P(wide + reach * 0.45, yT + h * 0.1),
        P(out + 2, yT + h * 0.02),
        P(out - 1, (yT + yB) / 2 + h * 0.06),
        P(out - 4, yB + h * 0.08),
        P(wide + reach * 0.62, yB - h * 0.04),
        P(wide + reach * 0.3, yB + h * 0.02),
        P(a1, yB),
      ],
      false,
      "centripetal",
    );
    tubeRadius = 5.8;
  } else {
    curve = new T.CubicBezierCurve3(
      P(a0, yT),
      P(wide + reach, q * 0.6),
      P(wide + reach + 2, -q * 0.56),
      P(a1, yB),
    );
    tubeRadius = 5;
  }
  return { kind, curve, tubeRadius, joints: { top: yT, bottom: yB } };
}

/** Nearest crossing of a ray into the wall. If the ray misses, the closest approach (as version 1 did). */
function intersect(ray, radiusAt, q, rMax) {
  const { origin: o, direction: d } = ray;
  const f = (t) => {
    const y = o.y + d.y * t;
    return Math.hypot(o.x + d.x * t, o.z + d.z * t) - radiusAt(y);
  };
  const at = (t) => {
    const x = o.x + d.x * t,
      z = o.z + d.z * t;
    return { theta: Math.atan2(x, z), y: o.y + d.y * t, distance: t };
  };
  const a = d.x * d.x + d.z * d.z,
    b = o.x * d.x + o.z * d.z,
    c = o.x * o.x + o.z * o.z - (rMax + 0.5) ** 2;
  if (a < 1e-9) return null;
  const k = b * b - a * c;
  if (k < 0) return at(Math.max(0, -b / a));
  const t0 = Math.max(0, (-b - Math.sqrt(k)) / a),
    t1 = Math.max(t0, (-b + Math.sqrt(k)) / a),
    steps = 240;
  let prevT = t0,
    prev = f(t0),
    bestT = t0,
    best = prev;
  for (let i = 1; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps,
      v = f(t);
    if (v < best) {
      best = v;
      bestT = t;
    }
    if (prev > 0 && v <= 0) {
      let lo = prevT,
        hi = t;
      for (let j = 0; j < 40; j++) {
        const mid = (lo + hi) / 2;
        if (f(mid) > 0) lo = mid;
        else hi = mid;
      }
      return at(hi);
    }
    prevT = t;
    prev = v;
  }
  return at(bestT);
}

/** Paper development of a cone frustum between yTop and yBottom (exact for cylinders and cones). */
export function frustumBand(yTop, yBottom, rTop, rBottom, seamTheta = 0) {
  const dy = yTop - yBottom,
    slant = Math.hypot(rTop - rBottom, dy),
    chord = (y) => rBottom + ((rTop - rBottom) * (y - yBottom)) / dy,
    along = (y) => ((yTop - y) / dy) * slant;
  const frac = (theta) => turn01(theta - seamTheta) / TAU;
  if (Math.abs(rTop - rBottom) < 1e-6) {
    const width = TAU * rTop;
    return {
      yTop,
      yBottom,
      rTop,
      rBottom,
      shape: "rect",
      width,
      height: slant,
      slant,
      outline: [
        [0, 0],
        [width, 0],
        [width, slant],
        [0, slant],
      ],
      map: (theta, y) => [frac(theta) * width, along(y)],
    };
  }
  const large = Math.max(rTop, rBottom),
    small = Math.min(rTop, rBottom),
    R1 = (large * slant) / (large - small),
    phi = (TAU * large) / R1,
    up = rTop > rBottom; // wider at the top: apex below the paper
  const raw = (f, rho) => {
    const psi = f * phi - phi / 2;
    return [rho * Math.sin(psi), up ? -rho * Math.cos(psi) : rho * Math.cos(psi)];
  };
  const rhoOf = (y) => (chord(y) * R1) / large;
  const edge = [],
    n = 96;
  for (let i = 0; i <= n; i++) edge.push(raw(i / n, rhoOf(yTop)));
  for (let i = n; i >= 0; i--) edge.push(raw(i / n, rhoOf(yBottom)));
  const minX = Math.min(...edge.map((p) => p[0])),
    minY = Math.min(...edge.map((p) => p[1])),
    maxX = Math.max(...edge.map((p) => p[0])),
    maxY = Math.max(...edge.map((p) => p[1]));
  const shift = ([x, y]) => [x - minX, y - minY];
  return {
    yTop,
    yBottom,
    rTop,
    rBottom,
    shape: "sector",
    width: maxX - minX,
    height: maxY - minY,
    slant,
    outline: edge.map(shift),
    map: (theta, y) => shift(raw(frac(theta), rhoOf(y))),
  };
}

function unroll({ radiusAt, printBand, belly, seamTheta, bands }) {
  const exact = belly === 0,
    count = exact ? 1 : Math.max(2, Math.min(8, bands ?? 3)),
    span = printBand.top - printBand.bottom,
    out = [];
  let error = 0;
  for (let i = 0; i < count; i++) {
    const yTop = printBand.top - (span * i) / count,
      yBottom = printBand.top - (span * (i + 1)) / count,
      rTop = radiusAt(yTop),
      rBottom = radiusAt(yBottom);
    out.push(frustumBand(yTop, yBottom, rTop, rBottom, seamTheta));
    for (let k = 1; k < 8; k++) {
      const y = yBottom + ((yTop - yBottom) * k) / 8,
        chord = rBottom + ((rTop - rBottom) * k) / 8;
      error = Math.max(error, Math.abs(radiusAt(y) - chord));
    }
  }
  return { exact, error, bands: out };
}
