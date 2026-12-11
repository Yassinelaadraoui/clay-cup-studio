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
// Version 1 only had a straight cylinder; this module reproduces it exactly as the "straight" vessel.
import * as T from "three";

export const VESSEL_KINDS = ["straight"];

/**
 * @typedef {object} Surface
 * @property {string} kind
 * @property {number} height        body height (mm)
 * @property {number} top           y of the rim
 * @property {number} bottom        y of the foot
 * @property {number} refRadius     radius that design x coordinates are measured at
 * @property {(y:number)=>number} radiusAt   outer wall radius at height y
 * @property {(theta:number,y:number,offset?:number,target?:T.Vector3)=>T.Vector3} point  wall point, pushed out by offset
 * @property {(theta:number,y:number,target?:T.Vector3)=>T.Vector3} normal  outward unit normal
 * @property {(x:number)=>number} thetaOf    design x (mm) -> theta
 * @property {(theta:number)=>number} xOf    theta -> design x (mm)
 * @property {number} circumference  length of design x around the wall (2*PI*refRadius)
 * @property {{top:number,bottom:number}} printBand  y range covered by printed artwork
 * @property {boolean} developable   true if the wall unrolls flat exactly (cylinder or cone)
 * @property {T.Vector2[]} profile   lathe profile (outer wall, rim, inside) for rendering
 * @property {{curve:T.Curve<T.Vector3>, tubeRadius:number}|null} handle
 * @property {(ray:T.Ray)=>{theta:number,y:number,distance:number}|null} intersect  ray vs outer wall
 */

/** @returns {Surface} */
export function createSurface(design) {
  const r = design.diameter / 2,
    h = design.height,
    q = h / 2;
  const radiusAt = () => r;
  const normal = (theta, y, target = new T.Vector3()) => target.set(Math.sin(theta), 0, Math.cos(theta));
  const point = (theta, y, offset = 0, target = new T.Vector3()) => {
    const rr = radiusAt(y) + offset;
    return target.set(Math.sin(theta) * rr, y, Math.cos(theta) * rr);
  };
  const profile = [
    [0, -q],
    [r - 4, -q],
    [r, -q + 2],
    [r, q - 2],
    [r - 0.4, q - 0.5],
    [r - 1.5, q],
    [r - 3.5, q],
    [r - 4.3, q - 1],
    [r - 4.5, -q + 6],
    [r - 6, -q + 4],
    [0, -q + 4],
  ].map(([x, y]) => new T.Vector2(x, y));
  const curve = new T.CubicBezierCurve3(
    new T.Vector3(r - 2, q * 0.54, 0),
    new T.Vector3(r + 34, q * 0.6, 0),
    new T.Vector3(r + 36, -q * 0.56, 0),
    new T.Vector3(r - 2, -q * 0.56, 0),
  );
  return {
    kind: "straight",
    height: h,
    top: q,
    bottom: -q,
    refRadius: r,
    radiusAt,
    point,
    normal,
    thetaOf: (x) => x / r,
    xOf: (theta) => theta * r,
    circumference: 2 * Math.PI * r,
    printBand: { top: q - 3, bottom: -q + 3 },
    developable: true,
    profile,
    handle: { curve, tubeRadius: 5 },
    intersect(ray) {
      // Ray against the infinite cylinder x^2 + z^2 = r^2 (nearest hit in front of the ray).
      const { origin: o, direction: d } = ray;
      const a = d.x * d.x + d.z * d.z,
        b = o.x * d.x + o.z * d.z,
        c = o.x * o.x + o.z * o.z - r * r;
      if (a < 1e-6) return null;
      const k = b * b - a * c,
        t = Math.max(0, (-b - Math.sqrt(Math.max(0, k))) / a);
      const x = o.x + d.x * t,
        z = o.z + d.z * t;
      return { theta: Math.atan2(x, z), y: o.y + d.y * t, distance: t };
    },
  };
}
