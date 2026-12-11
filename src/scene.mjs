// The live 3D mug: renderer, geometry, printed artwork texture, and touch placement on the mug.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { app } from "./app.mjs";
import { $, clamp, notice } from "./util.mjs";
import { coords } from "./shapes.mjs";
import { pinPoint, capAnchor } from "./geometry.mjs";
import { tab, sync, controlsFor } from "./editor.mjs";
import { persist } from "./drafts.mjs";

let drag = null;
const fingers = new Set(),
  ray = new T.Raycaster();
const stage = $("stage");
let renderer, scene, cam, controls, mug, handleCurve, handleMesh;
let decalTexture = null,
  decalURL = "",
  decalRequest = 0;
/** The decoded artwork (canvas) used for textures and printing, or null while it loads. */
export const artworkImage = () => decalTexture?.image ?? null;
try {
  renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor("#ecdeed");
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  stage.append(renderer.domElement);
  scene = new T.Scene();
  cam = new T.PerspectiveCamera(35, 1, 1, 2000);
  cam.position.set(72, 58, 210);
  controls = new OrbitControls(cam, renderer.domElement);
  controls.target.set(0, 0, 0);
  controls.enablePan = false;
  controls.minDistance = 100;
  controls.maxDistance = 520;
  controls.addEventListener("change", render);
  installPicking(renderer.domElement);
  scene.add(new T.HemisphereLight("#fff4ed", "#b197cd", 2.2));
  const sun = new T.DirectionalLight("#fff2df", 2.6);
  sun.position.set(-95, 130, 110);
  scene.add(sun);
  const rim = new T.DirectionalLight("#f8ecff", 1.4);
  rim.position.set(125, 75, -110);
  scene.add(rim);
  function resize() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    render();
  }
  new ResizeObserver(resize).observe(stage);
} catch {
  stage.textContent = "3D preview needs WebGL. The editor and print guide still work.";
  $("stage-tip").textContent = "3D unavailable in this browser";
}
const maxTexture = () => Math.min(4096, renderer?.capabilities?.maxTextureSize || 4096);
export function render() {
  if (renderer && scene && cam) renderer.render(scene, cam);
}
function dispose(g) {
  if (!g) return;
  g.traverse((m) => {
    m.geometry?.dispose();
    m.material?.dispose();
  });
  scene.remove(g);
}
export const material = (color, roughness = 0.48) =>
  new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide });
function posePoint(a, p, r, onHandle, xy) {
  const anchor = pinPoint(p, xy),
    n = new T.Vector3(),
    up = new T.Vector3(),
    right = new T.Vector3(),
    origin = new T.Vector3(),
    v = new T.Vector3();
  if (onHandle) {
    const t = clamp(p.handleT ?? 0.5, 0, 1),
      tangent = handleCurve.getTangent(t),
      angle = p.handleAngle ?? 0;
    n.set(-tangent.y * Math.sin(angle), tangent.x * Math.sin(angle), Math.cos(angle));
    up.copy(tangent).negate();
    right.crossVectors(up, n).normalize();
    origin.copy(handleCurve.getPoint(t)).addScaledVector(n, 4.72);
  } else {
    const angle = p.x / r;
    n.set(Math.sin(angle), 0, Math.cos(angle));
    up.set(0, 1, 0);
    right.set(Math.cos(angle), 0, -Math.sin(angle));
    origin.copy(n).multiplyScalar(r - 0.08);
    origin.y = -p.y;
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
  return origin;
}
export function redraw() {
  if (!scene) return;
  dispose(mug);
  mug = new T.Group();
  scene.add(mug);
  const r = app.state.diameter / 2,
    h = app.state.height,
    q = h / 2;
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
  mug.add(new T.Mesh(new T.LatheGeometry(profile, 96), material(app.state.glaze, 0.27)));
  handleCurve = new T.CubicBezierCurve3(
    new T.Vector3(r - 2, q * 0.54, 0),
    new T.Vector3(r + 34, q * 0.6, 0),
    new T.Vector3(r + 36, -q * 0.56, 0),
    new T.Vector3(r - 2, -q * 0.56, 0),
  );
  handleMesh = new T.Mesh(new T.TubeGeometry(handleCurve, 42, 5, 14, false), material(app.state.glaze, 0.32));
  mug.add(handleMesh);
  const slab = new T.Mesh(new T.CylinderGeometry(r + 15, r + 16, 4, 80), material("#e2c9dd", 0.8));
  slab.position.y = -q - 2.4;
  mug.add(slab);
  for (const p of app.state.layers) {
    const onHandle = p.surface === "handle",
      pointed = p.mount === "point";
    const xy =
      onHandle || pointed ? p.points.map(([x, y]) => [(x * p.scale) / 100, (y * p.scale) / 100]) : coords(p);
    if (xy.length < 3) continue;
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
    function split(a, b, c, n) {
      const dx = (p, q) =>
        onHandle || pointed ? Math.hypot(p[0] - q[0], p[1] - q[1]) : Math.abs(p[0] - q[0]);
      const lengths = [dx(a, b), dx(b, c), dx(c, a)];
      const longest = Math.max(...lengths);
      if (longest <= 6 || n === 0) {
        out.push(...a, ...b, ...c);
        return;
      }
      const j = lengths.indexOf(longest);
      if (j === 1) {
        split(b, c, a, n);
        return;
      }
      if (j === 2) {
        split(c, a, b, n);
        return;
      }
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
      joint = posePoint(a, p, r, onHandle, xy);
    } else if (onHandle) {
      const t = clamp(p.handleT ?? 0.5, 0, 1),
        center = handleCurve.getPoint(t),
        tangent = handleCurve.getTangent(t);
      const across = new T.Vector3(-tangent.y, tangent.x, 0),
        angle = p.handleAngle ?? 0;
      const arc = handleCurve.getLengths(),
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
          z = a.getZ(i) + 4.7 + Math.min(0.5, p.base || 0);
        const distance = anchor - y,
          u = clamp(distance / length, 0, 1);
        handleCurve.getPointAt(u, c);
        handleCurve.getTangentAt(u, tangentAt);
        c.addScaledVector(tangentAt, distance - clamp(distance, 0, length));
        const twist = angle + Math.atan(x / 5.4) * 1.45;
        v.copy(c).addScaledVector(new T.Vector3(-tangentAt.y, tangentAt.x, 0), Math.sin(twist) * z);
        v.z += Math.cos(twist) * z;
        a.setXYZ(i, v.x, v.y, v.z);
      }
    } else
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i),
          y = a.getY(i),
          z = a.getZ(i) + r + (p.base || 0) - 0.25;
        const theta = x / r;
        a.setXYZ(i, Math.sin(theta) * z, y, Math.cos(theta) * z);
      }
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material(p.color, 0.66));
    mesh.userData.layer = app.state.layers.indexOf(p);
    mug.add(mesh);
    if (joint) {
      const j = new T.Mesh(
        new T.SphereGeometry(clamp(p.depth * 0.28, 0.64, 1.15), 16, 10),
        material(p.color, 0.66),
      );
      j.position.copy(joint);
      j.userData.layer = mesh.userData.layer;
      j.userData.contact = true;
      mug.add(j);
    }
  }
  drawDecal(r);
  highlight();
  render();
}
let wrapTexture = null,
  wrapKey = "",
  wrapSrc = "",
  wrapImage = null;
export function wrapSize() {
  return { width: Math.PI * app.state.diameter, height: Math.max(1, app.state.height - 6) };
}
export function buildWrap(d) {
  const dims = wrapSize(),
    key = JSON.stringify([d.width, d.height, d.x, d.y, app.state.diameter, app.state.height, app.state.glaze]);
  // The artwork string can be megabytes long, so compare it by identity instead of serialising it.
  if (wrapTexture && wrapKey === key && wrapSrc === d.src && wrapImage === decalTexture?.image) return wrapTexture;
  if (!decalTexture?.image) return null;
  const c = document.createElement("canvas");
  // About 300 DPI across the full circumference, so the printed wrap stays sharp.
  c.width = Math.round(clamp((dims.width / 25.4) * 300, 1536, maxTexture()));
  c.height = Math.max(64, Math.round((c.width * dims.height) / dims.width));
  const g = c.getContext("2d"),
    im = decalTexture.image,
    sx = c.width / dims.width,
    sy = c.height / dims.height;
  const ow = d.width * sx,
    oh = d.height * sy,
    y = c.height / 2 + d.y * sy - oh / 2,
    center = ((((0.75 + d.x / dims.width) % 1) + 1) % 1) * c.width;
  const tap = document.createElement("canvas");
  tap.width = tap.height = 36;
  const q = tap.getContext("2d", { willReadFrequently: true });
  q.drawImage(im, 0, 0, 36, 36);
  const px = q.getImageData(0, 0, 36, 36).data;
  const corners = [0, 35, 35 * 36, 36 * 36 - 1]
    .map((i) => Array.from(px.subarray(i * 4, i * 4 + 4)))
    .filter((a) => a[3] > 120);
  const neutral = corners.length
    ? "rgb(" +
      [0, 1, 2].map((k) => Math.round(corners.reduce((sum, a) => sum + a[k], 0) / corners.length)).join(",") +
      ")"
    : app.state.glaze;
  g.fillStyle = neutral;
  g.fillRect(0, 0, c.width, c.height);
  const strip = (x, ix, flip) => {
    const cross = Math.min(c.width * 0.16, Math.max(12, (c.width - ow) / 5));
    const ex = flip ? x - cross : x;
    const scratch = document.createElement("canvas");
    scratch.width = Math.ceil(cross);
    scratch.height = Math.ceil(oh);
    const z = scratch.getContext("2d");
    z.drawImage(im, ix, 0, 1, im.height, 0, 0, scratch.width, scratch.height);
    z.globalCompositeOperation = "destination-in";
    const fade = z.createLinearGradient(0, 0, scratch.width, 0);
    fade.addColorStop(0, flip ? "transparent" : "black");
    fade.addColorStop(1, flip ? "black" : "transparent");
    z.fillStyle = fade;
    z.fillRect(0, 0, scratch.width, scratch.height);
    g.drawImage(scratch, ex, y, cross, oh);
  };
  for (const delta of [-c.width, 0, c.width]) {
    const x = center - ow / 2 + delta;
    strip(x, 0, true);
    strip(x + ow, im.width - 1, false);
    g.drawImage(im, x, y, ow, oh);
  }
  wrapTexture?.dispose();
  wrapTexture = new T.CanvasTexture(c);
  wrapTexture.colorSpace = T.SRGBColorSpace;
  wrapTexture.userData.glaze = neutral;
  wrapKey = key;
  wrapSrc = d.src;
  wrapImage = im;
  return wrapTexture;
}
export function sizeForWrap(d) {
  const dims = wrapSize(),
    ratio = d.width / d.height,
    margin = 0;
  const width = Math.min(dims.width - margin, (dims.height - margin) * ratio);
  d.width = width;
  d.height = width / ratio;
  d.y = 0;
}
function drawDecal(r) {
  const d = app.state.decal,
    src = d?.src || "";
  if (decalURL !== src) {
    decalURL = src;
    const ticket = ++decalRequest;
    decalTexture?.dispose();
    decalTexture = null;
    if (src) {
      const im = new Image();
      im.onload = () => {
        if (ticket !== decalRequest) return;
        const c = document.createElement("canvas"),
          w = im.naturalWidth || 480,
          h = im.naturalHeight || 544;
        const ratio = Math.min(1, Math.min(2048, maxTexture()) / Math.max(w, h));
        c.width = Math.max(1, Math.round(w * ratio));
        c.height = Math.max(1, Math.round(h * ratio));
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        decalTexture = tex;
        redraw();
      };
      im.onerror = () => {
        if (ticket === decalRequest)
          notice("This artwork could not be displayed. Try a PNG or JPEG.");
      };
      im.src = src;
    }
  }
  if (!d || !decalTexture) return;
  const style = d.handleStyle || "match";
  if (style === "art") {
    const uv = handleMesh.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const along = uv.getX(i),
        around = uv.getY(i);
      uv.setXY(i, 1 - around, 1 - along);
    }
    uv.needsUpdate = true;
    handleMesh.material.color.set("#ffffff");
    handleMesh.material.map = decalTexture;
    handleMesh.material.roughness = 0.46;
    handleMesh.material.needsUpdate = true;
  }
  const full = d.wrap === true,
    dims = full ? wrapSize() : d,
    map = full ? buildWrap(d) : decalTexture;
  if (!map) return;
  if (full && d.matchGlaze !== false) {
    const surface = mug.children[0].material;
    surface.color.set(map.userData.glaze || app.state.glaze);
    surface.roughness = 0.46;
    if (style === "match") {
      handleMesh.material.color.copy(surface.color);
      handleMesh.material.roughness = 0.46;
    }
  }
  const g = new T.PlaneGeometry(dims.width, dims.height, full ? 144 : 48, 1),
    a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const theta = a.getX(i) / r + (full ? -Math.PI / 2 : d.x / r);
    a.setXYZ(i, Math.sin(theta) * (r + 0.17), a.getY(i) - (full ? 0 : d.y), Math.cos(theta) * (r + 0.17));
  }
  g.computeVertexNormals();
  const m = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      map,
      transparent: true,
      alphaTest: 0.025,
      roughness: 0.46,
      side: T.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  mug.add(m);
}
export function highlight() {
  if (!mug) return;
  for (const m of mug.children) {
    if (m.userData.layer === undefined) continue;
    const active = m.userData.layer === app.selected && app.previewPicked;
    m.material.emissive.setHex(active ? 0x683eb0 : 0);
    m.material.emissiveIntensity = active ? 0.24 : 0;
  }
}
export function pointRay(e, el) {
  const rect = el.getBoundingClientRect();
  ray.setFromCamera(
    new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    ),
    cam,
  );
  return ray.ray;
}
export function mugPoint(e, el) {
  const { origin: o, direction: d } = pointRay(e, el),
    r = app.state.diameter / 2;
  const a = d.x * d.x + d.z * d.z,
    b = o.x * d.x + o.z * d.z,
    c = o.x * o.x + o.z * o.z - r * r;
  if (a < 1e-6) return null;
  const k = b * b - a * c,
    t = Math.max(0, (-b - Math.sqrt(Math.max(0, k))) / a);
  const x = o.x + d.x * t,
    z = o.z + d.z * t;
  return [Math.atan2(x, z), -(o.y + d.y * t)];
}
export function handlePoint(e, el) {
  pointRay(e, el);
  const tube = ray.intersectObject(handleMesh, false)[0];
  if (!tube) return null;
  const wall = ray.intersectObject(mug.children[0], false)[0];
  if (wall && wall.distance + 0.5 < tube.distance) return null;
  let t = 0.5,
    best = Infinity;
  for (let i = 0; i <= 80; i++) {
    const a = i / 80,
      d = handleCurve.getPoint(a).distanceToSquared(tube.point);
    if (d < best) {
      t = a;
      best = d;
    }
  }
  const ctr = handleCurve.getPoint(t),
    tangent = handleCurve.getTangent(t),
    norm = tube.point.clone().sub(ctr);
  const across = new T.Vector3(-tangent.y, tangent.x, 0);
  return { t, angle: Math.atan2(norm.dot(across), norm.z) };
}
export function previewHint() {
  const p = app.state.layers[app.selected];
  $("stage-tip").textContent =
    app.previewPicked && p
      ? p.name + (p.surface === "handle" ? " · on handle" : " selected · drag to place")
      : "Drag a piece to move it · drag empty glaze to turn";
}
function installPicking(el) {
  el.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      fingers.add(e.pointerId);
      if (fingers.size > 1) {
        finish(false);
        return;
      }
      if (!mug) return;
      pointRay(e, el);
      const hit = ray.intersectObjects(mug.children, false)[0]?.object?.userData?.layer;
      if (hit === undefined) {
        app.previewPicked = false;
        highlight();
        render();
        previewHint();
        return;
      }
      const anchor = mugPoint(e, el);
      if (!anchor) return;
      app.selected = hit;
      app.previewPicked = true;
      const p = app.state.layers[hit];
      drag = {
        id: e.pointerId,
        index: hit,
        angle: anchor[0],
        v: anchor[1],
        x: p.x,
        y: p.y,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
        original: { surface: p.surface, handleT: p.handleT, handleAngle: p.handleAngle },
        bodyAgain: null,
      };
      controls.enableRotate = false;
      el.classList.add("piece-drag");
      if (app.selectedTab !== "pieces") tab("pieces");
      else sync();
      highlight();
      render();
      previewHint();
    },
    true,
  );
  el.addEventListener(
    "pointermove",
    (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
      const on = handlePoint(e, el);
      const p = app.state.layers[drag.index];
      if (on) {
        p.surface = "handle";
        p.handleT = on.t;
        p.handleAngle = on.angle;
        drag.moved = true;
        drag.bodyAgain = null;
        redraw();
        previewHint();
        return;
      }
      const hit = mugPoint(e, el);
      if (!hit) return;
      drag.moved = true;
      if (p.surface === "handle") {
        pointRay(e, el);
        if (!ray.intersectObject(mug.children[0], false).length) return;
        delete p.surface;
        delete p.handleT;
        delete p.handleAngle;
        if (drag.original.surface === "handle") {
          drag.bodyAgain = { angle: hit[0], v: hit[1], x: (hit[0] * app.state.diameter) / 2, y: hit[1] };
        }
      }
      const anchor = drag.bodyAgain || drag,
        r = app.state.diameter / 2,
        period = 2 * Math.PI * r,
        rad = hit[0] - anchor.angle;
      const ys = p.points.map((q) => (q[1] * p.scale) / 100);
      let offset = anchor.x + Math.atan2(Math.sin(rad), Math.cos(rad)) * r;
      offset = ((((offset + period / 2) % period) + period) % period) - period / 2;
      const lim = app.state.height / 2 - 2,
        low = -lim - Math.min(...ys),
        high = lim - Math.max(...ys);
      p.x = Math.round(offset);
      p.y = Math.round(low <= high ? clamp(anchor.y + hit[1] - anchor.v, low, high) : (low + high) / 2);
      controlsFor(p);
      redraw();
    },
    true,
  );
  function release(e) {
    fingers.delete(e.pointerId);
    if (drag?.id === e.pointerId) finish(e.type === "pointercancel");
  }
  function finish(cancel) {
    if (!drag) return;
    const p = app.state.layers[drag.index];
    if (cancel && drag.moved) {
      p.x = drag.x;
      p.y = drag.y;
      Object.assign(p, drag.original);
      controlsFor(p);
      redraw();
    }
    if (drag.moved && !cancel) {
      sync();
      persist(
        p.surface === "handle" ? "Piece placed on handle · saved" : "Piece placed · saved on this device",
      );
    }
    drag = null;
    controls.enableRotate = true;
    el.classList.remove("piece-drag");
    previewHint();
  }
  el.addEventListener("pointerup", release, true);
  el.addEventListener("pointercancel", release, true);
  el.addEventListener("lostpointercapture", release, true);
}
export function camera(angle) {
  if (!controls) return;
  const d = Math.max(app.state.diameter, app.state.height) * 2.55;
  cam.position.set(Math.sin(angle) * d, d * 0.23, Math.cos(angle) * d);
  controls.update();
  render();
}
function createExportModel(format) {
  if (!mug) throw new Error("Open the 3D preview before exporting.");
  const root = new T.Group();
  root.name = app.state.name || "Clay Cup Studio";
  root.userData = {
    application: "Clay Cup Studio",
    units: format === "glb" || format === "gltf" ? "metres" : "millimetres",
    source: "Design preview; not certified for fabrication",
  };
  mug.children.forEach((node, i) => {
    if (!node.isMesh || i === 2) return;
    const clay = typeof node.userData.layer === "number";
    if (format === "stl" && i > 2 && !clay) return;
    const copy = node.clone();
    copy.material = node.material.clone();
    copy.material.emissive?.setHex(0);
    copy.material.emissiveIntensity = 0;
    copy.name =
      i === 0
        ? "Mug body"
        : i === 1
          ? "Mug handle"
          : clay
            ? (app.state.layers[node.userData.layer]?.name || "Clay piece") +
              (node.userData.contact ? " (contact join)" : "")
            : "Printed artwork";
    root.add(copy);
  });
  if (!root.children.length) throw new Error("No mug geometry was found.");
  return root;
}
/** Build the export copy of the mug and encode it. Lazy-loads the exporters. */
export async function exportModel(format) {
  if (app.state.decal && !decalTexture && format !== "stl")
    throw new Error("Artwork is still loading. Try again in a moment.");
  const root = createExportModel(format);
  try {
    const { exportScene3D } = await import("./export3d.mjs");
    return await exportScene3D(root, format, app.state.name);
  } finally {
    root.traverse((o) => o.material?.dispose());
  }
}

/** Make sure the artwork is decoded before printing (it loads asynchronously in the 3D view). */
export async function readyPrintArtwork() {
  if (!app.state.decal || decalTexture?.image) return;
  const i = new Image();
  i.src = app.state.decal.src;
  await i.decode();
  if (decalTexture?.image) return;
  const c = document.createElement("canvas");
  c.width = i.naturalWidth || 480;
  c.height = i.naturalHeight || 544;
  c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
  decalURL = i.src;
  decalRequest++;
  decalTexture = new T.CanvasTexture(c);
  decalTexture.colorSpace = T.SRGBColorSpace;
  redraw();
}

/** Where a workbench piece dragged to screen point `e` would land on the mug, or null. */
export function dropSpot(e) {
  if (!renderer || !mug) return null;
  const el = renderer.domElement,
    b = el.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) return null;
  const h = handlePoint(e, el);
  if (h) return { surface: "handle", handleT: h.t, handleAngle: h.angle };
  pointRay(e, el);
  if (!ray.intersectObject(mug.children[0], false).length) return null;
  const q = mugPoint(e, el);
  return q
    ? {
        x: Math.round((q[0] * app.state.diameter) / 2),
        y: Math.round(clamp(q[1], -app.state.height / 2 + 5, app.state.height / 2 - 5)),
      }
    : null;
}
