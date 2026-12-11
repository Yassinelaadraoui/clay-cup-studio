// Clay piece meshes on the mug: flush relief on the wall or handle, or posed from one contact point.
// Uses the shared Surface (vessel.mjs) for every wall position, so pieces follow any vessel shape.
import * as T from "three";
import { clamp } from "./util.mjs";
import { coords } from "./shapes.mjs";
import { capAnchor, pinPoint } from "./geometry.mjs";
import { material } from "./materials.mjs";

const Y = new T.Vector3(0, 1, 0);

/** Local frame on the wall at a design position: outward normal, rightward and upward tangents. */
export function wallFrame(surface, theta, y) {
  const n = surface.normal(theta, y),
    right = new T.Vector3().crossVectors(Y, n).normalize(),
    up = new T.Vector3().crossVectors(n, right).normalize();
  return { n, right, up };
}

function posePoint(a, p, surface, onHandle, xy) {
  const anchor = pinPoint(p, xy),
    n = new T.Vector3(),
    up = new T.Vector3(),
    right = new T.Vector3(),
    origin = new T.Vector3(),
    v = new T.Vector3();
  if (onHandle) {
    const curve = surface.handle.curve,
      t = clamp(p.handleT ?? 0.5, 0, 1),
      tangent = curve.getTangent(t),
      angle = p.handleAngle ?? 0;
    n.set(-tangent.y * Math.sin(angle), tangent.x * Math.sin(angle), Math.cos(angle));
    up.copy(tangent).negate();
    right.crossVectors(up, n).normalize();
    origin.copy(curve.getPoint(t)).addScaledVector(n, surface.handle.tubeRadius - 0.28);
  } else {
    const theta = surface.thetaOf(p.x),
      frame = wallFrame(surface, theta, -p.y);
    n.copy(frame.n);
    up.copy(frame.up);
    right.copy(frame.right);
    surface.point(theta, -p.y, -0.08, origin);
  }
  const spread = ((p.lean ?? 45) * Math.PI) / 180,
    turn = ((p.turn ?? 0) * Math.PI) / 180,
    cos = Math.cos(turn),
    sin = Math.sin(turn);
  for (let i = 0; i < a.count; i++) {
    const dx = a.getX(i) - anchor[0],
      dy = a.getY(i) + anchor[1];
    const x = dx * cos - dy * sin,
      y = dx * sin + dy * cos;
    const rise = Math.abs(dy) * Math.sin(spread) + Math.abs(dx) * 0.13;
    v.copy(origin)
      .addScaledVector(right, x * Math.cos(spread * 0.2))
      .addScaledVector(up, y * Math.cos(spread))
      .addScaledVector(n, a.getZ(i) + rise);
    a.setXYZ(i, v.x, v.y, v.z);
  }
  return { origin, n, spread };
}

/**
 * The visible joint of a single-point piece: a soft collar of clay centred on the contact that
 * reaches from just inside the wall through the full thickness of the piece, and widens as the
 * piece tilts further out so the connection stays visible at steep angles.
 */
export function contactCollar(p, joint) {
  const depth = p.depth,
    along = depth * 0.55 + 0.45,
    across = clamp(0.9 + depth * 0.32 + Math.sin(joint.spread) * 1.7, 1.1, 3.4);
  const g = new T.SphereGeometry(1, 20, 12);
  g.scale(across, across, along);
  const m = new T.Mesh(g, material(p.color, 0.66));
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), joint.n);
  m.position.copy(joint.origin).addScaledVector(joint.n, depth * 0.45);
  m.updateMatrix();
  // Bake the pose into the vertices so exporters and checks see world coordinates.
  g.applyMatrix4(m.matrix);
  m.position.set(0, 0, 0);
  m.quaternion.identity();
  return m;
}

/**
 * Build the meshes for one clay layer. Returns [] if the outline is unusable or the piece is on a
 * handle the vessel does not have. Meshes carry userData {role:"clay"|"join", layer:index}.
 */
export function buildPiece(p, index, surface) {
  const onHandle = p.surface === "handle" && !!surface.handle,
    pointed = p.mount === "point";
  if (p.surface === "handle" && !surface.handle) return [];
  const xy =
    onHandle || pointed ? p.points.map(([x, y]) => [(x * p.scale) / 100, (y * p.scale) / 100]) : coords(p);
  if (xy.length < 3) return [];
  const path = new T.Shape();
  for (const [i, [x, y]] of xy.entries()) i ? path.lineTo(x, -y) : path.moveTo(x, -y);
  path.closePath();
  const raw = new T.ExtrudeGeometry(path, {
    depth: p.depth,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 1,
  });
  const arr = raw.attributes.position,
    out = [];
  // Subdivide long triangles so the flat extrusion can bend around the curved wall.
  function split(a, b, c, n) {
    const dx = (p, q) => (onHandle || pointed ? Math.hypot(p[0] - q[0], p[1] - q[1]) : Math.abs(p[0] - q[0]));
    const lengths = [dx(a, b), dx(b, c), dx(c, a)];
    const longest = Math.max(...lengths);
    if (longest <= 6 || n === 0) {
      out.push(...a, ...b, ...c);
      return;
    }
    const j = lengths.indexOf(longest);
    if (j === 1) return split(b, c, a, n);
    if (j === 2) return split(c, a, b, n);
    const m = a.map((x, i) => (x + b[i]) / 2);
    split(a, m, c, n - 1);
    split(m, b, c, n - 1);
  }
  const point = (i) => [arr.getX(i), arr.getY(i), arr.getZ(i)],
    contact = pointed ? pinPoint(p, xy) : null;
  for (let i = 0; i < arr.count; i += 3) {
    const a = point(i),
      b = point(i + 1),
      c = point(i + 2),
      q = contact && capAnchor(a, b, c, contact);
    if (q) {
      split(a, b, q, 8);
      split(b, c, q, 8);
      split(c, a, q, 8);
    } else split(a, b, c, 8);
  }
  raw.dispose();
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(out, 3));
  const a = g.attributes.position;
  let joint = null;
  if (pointed) {
    joint = posePoint(a, p, surface, onHandle, xy);
  } else if (onHandle) {
    const curve = surface.handle.curve,
      t = clamp(p.handleT ?? 0.5, 0, 1),
      angle = p.handleAngle ?? 0;
    const arc = curve.getLengths(),
      length = arc.at(-1),
      f = t * (arc.length - 1),
      j = Math.min(Math.floor(f), arc.length - 2),
      anchor = arc[j] + (arc[j + 1] - arc[j]) * (f - j);
    const v = new T.Vector3(),
      c = new T.Vector3(),
      tangentAt = new T.Vector3();
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        y = a.getY(i),
        z = a.getZ(i) + surface.handle.tubeRadius - 0.3 + Math.min(0.5, p.base || 0);
      const distance = anchor - y,
        u = clamp(distance / length, 0, 1);
      curve.getPointAt(u, c);
      curve.getTangentAt(u, tangentAt);
      c.addScaledVector(tangentAt, distance - clamp(distance, 0, length));
      const twist = angle + Math.atan(x / 5.4) * 1.45;
      v.copy(c).addScaledVector(new T.Vector3(-tangentAt.y, tangentAt.x, 0), Math.sin(twist) * z);
      v.z += Math.cos(twist) * z;
      a.setXYZ(i, v.x, v.y, v.z);
    }
  } else {
    const v = new T.Vector3();
    for (let i = 0; i < a.count; i++) {
      const theta = surface.thetaOf(a.getX(i));
      surface.point(theta, a.getY(i), a.getZ(i) + (p.base || 0) - 0.25, v);
      a.setXYZ(i, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, material(p.color, 0.66));
  mesh.userData = { role: "clay", layer: index };
  const meshes = [mesh];
  if (joint) {
    const j = contactCollar(p, joint);
    j.userData = { role: "join", layer: index, contact: true };
    meshes.push(j);
  }
  return meshes;
}
