import { exportScene3D } from "./export3d.mjs";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const $ = (id) => document.getElementById(id),
  clone = (v) => JSON.parse(JSON.stringify(v)),
  svgNS = "http://www.w3.org/2000/svg";
const circle = (cx = 0, cy = 0, rx = 7, ry = rx) =>
  Array.from({ length: 36 }, (_, i) => [
    cx + rx * Math.cos((i * Math.PI) / 18),
    cy + ry * Math.sin((i * Math.PI) / 18),
  ]);
const shapes = {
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
    let a = (i * Math.PI) / 5 - Math.PI / 2,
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
const piece = (name, color, depth, points, x = 0, y = 0, base = 0) => ({
  name,
  color,
  depth,
  points,
  x,
  y,
  base,
  scale: 100,
});
const sample = {
  name: "Killua · Lightning Club",
  diameter: 84,
  height: 94,
  glaze: "#af96d5",
  layers: [
    piece(
      "Indigo jacket",
      "#514287",
      2,
      [
        [-22, 12],
        [-19, 4],
        [-10, 0],
        [10, 0],
        [19, 4],
        [22, 12],
        [19, 15],
        [-19, 15],
      ],
      -5,
      22,
    ),
    piece(
      "Face and ears",
      "#ffd8b9",
      2.5,
      [
        [-16, -13],
        [-14, -18],
        [-8, -21],
        [9, -21],
        [16, -16],
        [17, -9],
        [20, -9],
        [19, -4],
        [16, -2],
        [14, 6],
        [9, 11],
        [1, 14],
        [-6, 13],
        [-12, 9],
        [-16, 2],
        [-19, -3],
        [-20, -8],
        [-16, -9],
      ],
      -5,
      5,
    ),
    piece(
      "Silver hair silhouette",
      "#e8edff",
      3,
      [
        [-23, 3],
        [-26, -6],
        [-22, -7],
        [-26, -16],
        [-18, -15],
        [-20, -25],
        [-12, -22],
        [-9, -29],
        [-5, -24],
        [1, -31],
        [4, -23],
        [13, -29],
        [13, -22],
        [23, -24],
        [19, -17],
        [27, -15],
        [21, -11],
        [27, -7],
        [19, -4],
        [20, 3],
        [14, -1],
        [12, -9],
        [7, -3],
        [5, -11],
        [-1, -5],
        [-3, -10],
        [-8, -4],
        [-9, -9],
        [-15, -2],
        [-15, -6],
        [-20, 2],
        [-19, -4],
      ],
      -5,
      0,
      0.6,
    ),
    piece(
      "Left blue eye",
      "#315889",
      0.8,
      [
        [-6, -0.8],
        [-3, -2.6],
        [2, -2.3],
        [5, -0.2],
        [3, 2],
        [-2, 2.3],
        [-5, 1.1],
      ],
      -13,
      5,
      2.55,
    ),
    piece(
      "Right blue eye",
      "#315889",
      0.8,
      [
        [-5, -0.2],
        [-2, -2.3],
        [3, -2.6],
        [6, -0.8],
        [5, 1.1],
        [2, 2.3],
        [-3, 2],
      ],
      3,
      5,
      2.55,
    ),
    piece("Left eye sparkle", "#fff8ed", 0.5, circle(0, 0, 1.1), -12, 4.4, 3.35),
    piece("Right eye sparkle", "#fff8ed", 0.5, circle(0, 0, 1.1), 4, 4.4, 3.35),
    piece(
      "Little grin",
      "#af6557",
      0.6,
      [
        [-3, -0.5],
        [0, 0.1],
        [3, -0.7],
        [2.1, 0.8],
        [0.4, 1.2],
        [-1.5, 1],
      ],
      -4,
      13,
      2.55,
    ),
    piece("Electric bolt", "#ffce61", 3, shapes.bolt, 29, -1),
    piece("Small electric spark", "#fff3ae", 1.5, shapes.star, 32, 19),
  ],
};
import defaultArt from "./supplied-art.mjs";
const blank = { name: "Untitled mug", diameter: 84, height: 94, glaze: "#e7c2ba", layers: [] };
const printSample = {
  ...sample,
  name: "Killua · Lightning Club",
  glaze: "#33476f",
  decal: { src: defaultArt, width: 70.3, height: 88, x: -10, y: 0, wrap: true },
  layers: [
    { ...sample.layers[8], surface: "handle", handleT: 0.49, handleAngle: 0.18, scale: 91 },
    { ...sample.layers[9], x: 36, y: 22 },
    piece("Flare", "#b9dfff", 1.4, shapes.star, 35, -21),
  ],
};
const key = "clay-cup-studio-v1";
let state = clone(printSample),
  selected = 0;
try {
  const old = JSON.parse(localStorage.getItem(key));
  if (
    old &&
    Array.isArray(old.layers) &&
    old.layers.every((p) => Array.isArray(p.points) && p.points.length >= 3)
  )
    state = old;
} catch {}
let selectedTab = "pieces",
  stroke = [],
  photo = null,
  drawing = false,
  drag = null;
const fingers = new Set(),
  ray = new T.Raycaster();
const stage = $("stage");
let renderer, scene, cam, controls, mug, handleCurve, handleMesh;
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
function render() {
  if (renderer && scene && cam) renderer.render(scene, cam);
}
const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
function dispose(g) {
  if (!g) return;
  g.traverse((m) => {
    m.geometry?.dispose();
    m.material?.dispose();
  });
  scene.remove(g);
}
const material = (color, roughness = 0.48) =>
  new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide });
function coords(p) {
  return p.points.map(([x, y]) => [(x * p.scale) / 100 + p.x, (y * p.scale) / 100 + p.y]);
}
function pinPoint(p, pts) {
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
function capAnchor(a, b, c, anchor) {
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
function redraw() {
  if (!scene) return;
  dispose(mug);
  mug = new T.Group();
  scene.add(mug);
  const r = state.diameter / 2,
    h = state.height,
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
  mug.add(new T.Mesh(new T.LatheGeometry(profile, 96), material(state.glaze, 0.27)));
  handleCurve = new T.CubicBezierCurve3(
    new T.Vector3(r - 2, q * 0.54, 0),
    new T.Vector3(r + 34, q * 0.6, 0),
    new T.Vector3(r + 36, -q * 0.56, 0),
    new T.Vector3(r - 2, -q * 0.56, 0),
  );
  handleMesh = new T.Mesh(new T.TubeGeometry(handleCurve, 42, 5, 14, false), material(state.glaze, 0.32));
  mug.add(handleMesh);
  const slab = new T.Mesh(new T.CylinderGeometry(r + 15, r + 16, 4, 80), material("#e2c9dd", 0.8));
  slab.position.y = -q - 2.4;
  mug.add(slab);
  for (const p of state.layers) {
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
    mesh.userData.layer = state.layers.indexOf(p);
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
  wrapKey = "";
function wrapSize() {
  return { width: Math.PI * state.diameter, height: Math.max(1, state.height - 6) };
}
function buildWrap(d) {
  const dims = wrapSize(),
    key = JSON.stringify([d.src, d.width, d.height, d.x, d.y, state.diameter, state.height, state.glaze]);
  if (wrapTexture && wrapKey === key) return wrapTexture;
  if (!decalTexture?.image) return null;
  const c = document.createElement("canvas");
  c.width = 1536;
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
    : state.glaze;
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
  return wrapTexture;
}
function sizeForWrap(d) {
  const dims = wrapSize(),
    ratio = d.width / d.height,
    margin = 0;
  const width = Math.min(dims.width - margin, (dims.height - margin) * ratio);
  d.width = width;
  d.height = width / ratio;
  d.y = 0;
}
function printCanvas(width, height) {
  const c = document.createElement("canvas"),
    density = Math.min(12, 2300 / Math.max(width, height, 1));
  c.width = Math.max(1, Math.round(width * density));
  c.height = Math.max(1, Math.round(height * density));
  const g = c.getContext("2d");
  g.setTransform(c.width / width, 0, 0, c.height / height, 0, 0);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, width, height);
  return { c, g };
}
function paperImage(parent, src, w, h, label) {
  const img = document.createElement("img");
  img.className = "paper-art";
  img.alt = label;
  img.loading = "eager";
  img.style.width = w + "mm";
  img.style.height = h + "mm";
  img.src = src;
  parent.append(img);
  return img;
}
async function readyPrintArtwork() {
  if (!state.decal || decalTexture?.image) return;
  const i = new Image();
  i.src = state.decal.src;
  await i.decode();
  if (decalTexture?.image) return;
  const w = i.naturalWidth || 480,
    h = i.naturalHeight || 544,
    { c } = printCanvas(w / 12, h / 12);
  c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
  decalURL = i.src;
  decalRequest++;
  decalTexture = new T.CanvasTexture(c);
  decalTexture.colorSpace = T.SRGBColorSpace;
  redraw();
}
function printWrap(d, paper) {
  const tex = buildWrap(d);
  if (!tex) {
    paper.append(txt("p", "Artwork is still loading. Close this preview and print again."));
    return;
  }
  const dims = wrapSize(),
    img = tex.image;
  paper.append(
    txt("h2", "Full wrap · actual-size print strips"),
    txt(
      "p",
      "The total width is " +
        dims.width.toFixed(1) +
        " mm. Join the numbered edges without overlap, then place the outer seam at the handle. Dry-fit on the actual mug before transfer.",
    ),
  );
  const n = Math.ceil(dims.width / 170);
  for (let i = 0; i < n; i++) {
    const start = (dims.width * i) / n,
      width = dims.width / n,
      group = document.createElement("section");
    group.className = "plan";
    paper.append(group);
    group.append(txt("strong", "Strip " + (i + 1) + " of " + n + (i === 0 ? " · start at handle" : "")));
    const { c, g } = printCanvas(width, dims.height);
    const left = (img.width * i) / n,
      right = (img.width * (i + 1)) / n;
    g.drawImage(img, left, 0, right - left, img.height, 0, 0, width, dims.height);
    paperImage(group, c.toDataURL("image/png"), width, dims.height, "Artwork strip " + (i + 1) + " of " + n);
  }
}
function drawDecal(r) {
  const d = state.decal,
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
        const ratio = Math.min(1, 1024 / Math.max(w, h));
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
          $("notice").textContent = "This artwork could not be displayed. Try a PNG or JPEG.";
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
    surface.color.set(map.userData.glaze || state.glaze);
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
function highlight() {
  if (!mug) return;
  for (const m of mug.children) {
    if (m.userData.layer === undefined) continue;
    const active = m.userData.layer === selected && previewPicked;
    m.material.emissive.setHex(active ? 0x683eb0 : 0);
    m.material.emissiveIntensity = active ? 0.24 : 0;
  }
}
let previewPicked = false;
let decalTexture = null,
  decalURL = "",
  decalRequest = 0;
function pointRay(e, el) {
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
function mugPoint(e, el) {
  const { origin: o, direction: d } = pointRay(e, el),
    r = state.diameter / 2;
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
function handlePoint(e, el) {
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
function previewHint() {
  const p = state.layers[selected];
  $("stage-tip").textContent =
    previewPicked && p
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
        previewPicked = false;
        highlight();
        render();
        previewHint();
        return;
      }
      const anchor = mugPoint(e, el);
      if (!anchor) return;
      selected = hit;
      previewPicked = true;
      const p = state.layers[hit];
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
      if (selectedTab !== "pieces") tab("pieces");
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
      const p = state.layers[drag.index];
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
          drag.bodyAgain = { angle: hit[0], v: hit[1], x: (hit[0] * state.diameter) / 2, y: hit[1] };
        }
      }
      const anchor = drag.bodyAgain || drag,
        r = state.diameter / 2,
        period = 2 * Math.PI * r,
        rad = hit[0] - anchor.angle;
      const ys = p.points.map((q) => (q[1] * p.scale) / 100);
      let offset = anchor.x + Math.atan2(Math.sin(rad), Math.cos(rad)) * r;
      offset = ((((offset + period / 2) % period) + period) % period) - period / 2;
      const lim = state.height / 2 - 2,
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
    const p = state.layers[drag.index];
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
function syncMount(p) {
  $("mount").value = p.mount || "flush";
  $("mount-poses").hidden = p.mount !== "point";
  $("pin").value = p.pin || "center";
  $("lean").value = p.lean ?? 45;
  $("turn").value = p.turn ?? 0;
  $("lean-out").textContent = $("lean").value + "°";
  $("turn-out").textContent = $("turn").value + "°";
}
for (const k of ["mount", "pin", "lean", "turn"])
  $(k).oninput = () => {
    const p = state.layers[selected];
    if (!p) return;
    p[k] = ["lean", "turn"].includes(k) ? Number($(k).value) : $(k).value;
    syncMount(p);
    redraw();
    persist();
  };
function controlsFor(p) {
  syncMount(p);
  $("x").disabled = $("y").disabled = p.surface === "handle";
  $("x").min = -Math.ceil((Math.PI * state.diameter) / 2);
  $("x").max = Math.ceil((Math.PI * state.diameter) / 2);
  $("y").min = -Math.max(Math.ceil(state.height / 2), Math.abs(p.y));
  $("y").max = -Number($("y").min);
  $("x").value = p.x;
  $("y").value = p.y;
  labels(p);
}
function camera(angle) {
  if (!controls) return;
  const d = Math.max(state.diameter, state.height) * 2.55;
  cam.position.set(Math.sin(angle) * d, d * 0.23, Math.cos(angle) * d);
  controls.update();
  render();
}
$("front").onclick = () => camera(0);
$("side").onclick = () => camera(0.58);
$("back").onclick = () => camera(Math.PI);
function persist(message = "Saved on this device") {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    $("notice").textContent = message;
  } catch {
    $("notice").textContent = "This browser did not save the design. Print a copy before closing.";
  }
}
function txt(tag, s) {
  let el = document.createElement(tag);
  el.textContent = s;
  return el;
}
function sync() {
  $("name").value = state.name;
  $("preview-name").textContent = state.name;
  $("diameter").value = state.diameter;
  $("height").value = state.height;
  $("glaze").value = state.glaze;
  const list = $("layers");
  list.replaceChildren();
  if (!state.layers.length) list.append(txt("small", "No pieces yet. Add a shape or trace a sketch."));
  state.layers.forEach((p, i) => {
    const b = txt("button", p.name);
    b.setAttribute("aria-pressed", String(i === selected));
    const c = document.createElement("span");
    c.className = "swatch";
    c.style.backgroundColor = p.color;
    b.prepend(c);
    b.onclick = () => {
      selected = i;
      previewPicked = true;
      sync();
      highlight();
      render();
      previewHint();
    };
    list.append(b);
  });
  const p = state.layers[selected];
  $("layer-controls").hidden = !p;
  if (p) {
    $("selected-name").textContent = p.name;
    for (const k of ["color", "depth", "scale", "x", "y"]) $(k).value = p[k];
    controlsFor(p);
  }
  syncArt();
  guide();
}
function labels(p) {
  for (const k of ["depth", "scale", "x", "y"])
    $(k + "-out").textContent = p[k] + (k === "scale" ? "%" : " mm");
}
function changed(msg) {
  sync();
  redraw();
  persist(msg);
}
$("name").oninput = () => {
  state.name = $("name").value;
  $("preview-name").textContent = state.name;
  persist();
};
for (const [id, min, max] of [
  ["diameter", 55, 130],
  ["height", 55, 145],
])
  $(id).onchange = () => {
    state[id] = clamp(Number($(id).value) || state[id], min, max);
    changed();
  };
$("glaze").oninput = () => {
  state.glaze = $("glaze").value;
  redraw();
  persist();
};
for (const k of ["color", "depth", "scale", "x", "y"])
  $(k).oninput = () => {
    const p = state.layers[selected];
    if (!p) return;
    p[k] = k === "color" ? $(k).value : Number($(k).value);
    labels(p);
    if (k === "color") {
      const c = $("layers").children[selected]?.firstChild;
      if (c) c.style.backgroundColor = p.color;
    }
    redraw();
    persist();
  };
function replace(withState) {
  if (
    state.layers.length &&
    !confirm("Replace the current design? Print it first if you want to keep a copy.")
  )
    return;
  state = clone(withState);
  selected = 0;
  changed();
  camera(0.24);
}
$("blank").onclick = () => replace(blank);
$("preset").onclick = () => replace(printSample);
$("remove").onclick = () => {
  state.layers.splice(selected, 1);
  selected = Math.max(0, selected - 1);
  changed();
};
function add(p) {
  if (state.layers.length >= 36) {
    $("notice").textContent = "This mug already has 36 pieces. Remove one before adding another.";
    return false;
  }
  state.layers.push(p);
  selected = state.layers.length - 1;
  changed("Piece added · saved on this device");
  return true;
}
$("add").onclick = () => {
  const k = $("shape").value;
  add(piece($("shape").selectedOptions[0].text, "#ffc66c", 2, shapes[k], 0, 0));
};
function tab(name) {
  selectedTab = name;
  document.querySelectorAll("[data-tab]").forEach((b) => {
    const yes = b.dataset.tab === name;
    b.setAttribute("aria-pressed", String(yes));
    $(b.dataset.tab).hidden = !yes;
  });
  if (name === "sketch") paintTrace();
  if (name === "clay") paintClay();
  if (name === "guide") guide();
}
document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
const canvas = $("trace"),
  ctx = canvas.getContext("2d");
function paintTrace() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fffaf6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (photo) {
    const s = Math.min(640 / photo.width, 440 / photo.height);
    const w = photo.width * s,
      h = photo.height * s;
    ctx.globalAlpha = 0.62;
    ctx.drawImage(photo, (640 - w) / 2, (440 - h) / 2, w, h);
    ctx.globalAlpha = 1;
  }
  if (stroke.length) {
    ctx.beginPath();
    stroke.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (!drawing && stroke.length > 2) {
      ctx.closePath();
      ctx.fillStyle = "#aa74d44c";
      ctx.fill();
    }
    ctx.strokeStyle = "#573280";
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
  $("trace-add").disabled = drawing || stroke.length < 3;
}
function coords2(e) {
  const r = canvas.getBoundingClientRect();
  return [
    clamp(((e.clientX - r.left) / r.width) * 640, 0, 640),
    clamp(((e.clientY - r.top) / r.height) * 440, 0, 440),
  ];
}
canvas.onpointerdown = (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  stroke = [coords2(e)];
  drawing = true;
  paintTrace();
};
canvas.onpointermove = (e) => {
  if (!drawing) return;
  const p = coords2(e),
    q = stroke.at(-1);
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 5) {
    stroke.push(p);
    paintTrace();
  }
};
canvas.onpointerup = canvas.onpointercancel = () => {
  drawing = false;
  paintTrace();
};
$("undo").onclick = () => {
  stroke = [];
  paintTrace();
};
$("clear-image").onclick = () => {
  photo = null;
  $("upload").value = "";
  paintTrace();
};
$("upload").onchange = () => {
  const f = $("upload").files[0];
  if (!f) return;
  if (f.size > 14 * 1024 * 1024) {
    $("notice").textContent = "Choose a sketch under 14 MB.";
    return;
  }
  const image = new Image(),
    url = URL.createObjectURL(f);
  image.onload = () => {
    photo = image;
    stroke = [];
    URL.revokeObjectURL(url);
    paintTrace();
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    $("notice").textContent = "Could not read this image.";
  };
  image.src = url;
};
$("trace-add").onclick = () => {
  if (stroke.length < 3) return;
  const xs = stroke.map((p) => p[0]),
    ys = stroke.map((p) => p[1]),
    a = Math.min(...xs),
    b = Math.max(...xs),
    c = Math.min(...ys),
    d = Math.max(...ys);
  if (Math.min(b - a, d - c) < 8) {
    $("notice").textContent = "Draw a wider closed outline.";
    return;
  }
  const s = 40 / Math.max(b - a, d - c);
  const points = stroke.map(([x, y]) => [(x - (a + b) / 2) * s, (y - (c + d) / 2) * s]);
  if (add(piece($("trace-name").value.trim() || "Traced piece", "#efacb5", 2, points))) {
    stroke = [];
    paintTrace();
    $("trace-name").value = "";
    tab("pieces");
  }
};
function fitArtwork(im) {
  const ratio = im.naturalWidth / im.naturalHeight,
    maximumHeight = Math.max(30, state.height - 18),
    maximumWidth = state.diameter * 0.76;
  const w = Math.min(maximumWidth, maximumHeight * ratio),
    h = w / ratio;
  const sample = document.createElement("canvas");
  sample.width = 96;
  sample.height = 96;
  const c = sample.getContext("2d", { willReadFrequently: true });
  c.drawImage(im, 0, 0, 96, 96);
  const px = c.getImageData(0, 0, 96, 96).data;
  const corner = (x, y) => {
    const a = [0, 0, 0];
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const k = 4 * ((y + j) * 96 + x + i);
        for (let t = 0; t < 3; t++) a[t] += px[k + t] / 25;
      }
    return a;
  };
  const backgrounds = [corner(1, 1), corner(90, 1), corner(1, 90), corner(90, 90)];
  const bright = backgrounds.filter((a) => Math.min(...a) > 174 && Math.max(...a) - Math.min(...a) < 33);
  let weighted = 0,
    total = 0;
  for (let y = 8; y < 53; y++)
    for (let x = 5; x < 91; x++) {
      const k = 4 * (y * 96 + x),
        [r, g, b, a] = px.subarray(k, k + 4),
        l = (r + g + b) / 3;
      const max = Math.max(r, g, b),
        min = Math.min(r, g, b);
      const weight =
        (a / 255) * (Math.max(0, 164 - l) / 164 + (max - min > 30 ? 0.14 : 0)) * (1 - (y - 8) / 90);
      weighted += weight * x;
      total += weight;
    }
  const focus = bright.length >= 2 && total > 95 ? weighted / total / 95 : 0.5;
  return { width: w, height: h, x: Math.round(clamp((0.5 - focus) * w, -0.22 * w, 0.22 * w)), y: 0 };
}
$("art-fit").onclick = () => {
  if (!state.decal) return;
  const d = state.decal,
    im = new Image();
  im.onload = () => {
    if (state.decal !== d) return;
    Object.assign(d, fitArtwork(im));
    if (d.wrap) sizeForWrap(d);
    changed("Artwork refitted · original image kept");
    camera(0);
  };
  im.src = d.src;
};

$("art-wrap").onchange = () => {
  const d = state.decal;
  if (!d) return;
  d.wrap = $("art-wrap").checked;
  if (d.wrap) sizeForWrap(d);
  changed();
};
$("art-match-glaze").onchange = () => {
  if (!state.decal) return;
  state.decal.matchGlaze = $("art-match-glaze").checked;
  redraw();
  persist();
};
$("handle-style").onchange = () => {
  if (!state.decal) return;
  state.decal.handleStyle = $("handle-style").value;
  redraw();
  persist();
};
function syncArt() {
  const d = state.decal;
  $("art-controls").hidden = !d;
  if (d) {
    $("handle-style").value = d.handleStyle || "match";
    $("art-wrap").checked = !!d.wrap;
    $("art-glaze-row").hidden = !d.wrap;
    $("art-match-glaze").checked = d.matchGlaze !== false;
    $("art-width").max = Math.max(100, Math.ceil(d.wrap ? wrapSize().width : d.width));
    for (const k of ["width", "x", "y"]) $("art-" + k).value = d[k];
    $("art-size").textContent = Math.round(d.width) + " × " + Math.round(d.height) + " mm";
  }
}
for (const k of ["width", "x", "y"])
  $("art-" + k).oninput = () => {
    const d = state.decal;
    if (!d) return;
    const v = Number($("art-" + k).value);
    if (k === "width") d.height *= v / d.width;
    d[k] = v;
    syncArt();
    redraw();
    persist();
  };
$("art-remove").onclick = () => {
  delete state.decal;
  changed();
};
$("art-upload").onchange = () => {
  const field = $("art-upload"),
    f = field.files[0];
  if (!f || f.size > 14 * 1024 * 1024) {
    if (f) $("notice").textContent = "Choose a picture under 14 MB.";
    return;
  }
  const url = URL.createObjectURL(f),
    im = new Image();
  im.onload = () => {
    const layout = fitArtwork(im);
    const c = document.createElement("canvas"),
      s = Math.min(1, 768 / Math.max(im.width, im.height));
    c.width = Math.max(1, Math.round(im.width * s));
    c.height = Math.max(1, Math.round(im.height * s));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    state.decal = { src: c.toDataURL("image/webp", 0.92), ...layout, wrap: true };
    sizeForWrap(state.decal);
    URL.revokeObjectURL(url);
    field.value = "";
    changed("Artwork fitted · saved on this device");
    camera(0);
  };
  im.onerror = () => {
    URL.revokeObjectURL(url);
    $("notice").textContent = "Could not open that artwork.";
  };
  im.src = url;
};
function stepText(p) {
  return (
    p.name +
    (p.surface === "handle" ? " · handle" : "") +
    (p.mount === "point"
      ? " · contact: " + (p.pin || "center") + " · tilt " + (p.lean ?? 45) + "° · turn " + (p.turn ?? 0) + "°"
      : "") +
    " · " +
    p.depth +
    " mm relief" +
    ((p.base || 0) > 0 ? " · layered on top" : "")
  );
}
function guide() {
  const target = $("steps");
  target.replaceChildren(
    txt(
      "p",
      state.diameter +
        " mm diameter × " +
        state.height +
        " mm tall. Dry-fit the paper shapes before making the decorative pieces.",
    ),
  );
  const ol = document.createElement("ol");
  state.layers.forEach((p) => ol.append(txt("li", stepText(p))));
  if (state.decal)
    target.append(
      txt(
        "p",
        "Flat artwork: print the separate artwork panel at actual size. Make the raised pieces using the cutouts below.",
      ),
    );
  target.append(ol);
  if (!state.layers.length) target.append(txt("p", "Add at least one piece to make cutout templates."));
}
function svg(tag, attrs, parent) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}
function polygon(points, fill, el) {
  svg(
    "polygon",
    { points: points.map((p) => p.join(",")).join(" "), fill, stroke: "#201b20", "stroke-width": 0.35 },
    el,
  );
}
function buildPrintPlan() {
  const paper = $("paper");
  paper.replaceChildren(
    txt("h1", state.name || "Clay mug"),
    txt("p", "Worktable guide · " + state.diameter + " mm diameter · " + state.height + " mm tall."),
    txt(
      "p",
      "Print at Actual size / 100%. Check that this line measures 50 mm. Keep decorative materials away from food-contact areas unless the materials and process are confirmed suitable.",
    ),
  );
  const cal = svg("svg", { width: "54mm", height: "5mm", viewBox: "0 0 54 5" }, paper);
  svg("path", { d: "M2 0v5M2 2.5h50M52 0v5", stroke: "black", "stroke-width": 0.35 }, cal);
  const plan = document.createElement("section");
  plan.className = "plan";
  paper.append(plan);
  plan.append(txt("h2", "1. Placement map (scaled to fit the page)"));
  const w = Math.PI * state.diameter,
    h = state.height;
  const view = svg("svg", { width: "155mm", viewBox: [-w / 2, -h / 2, w, h].join(" ") }, plan);
  svg(
    "rect",
    { x: -w / 2, y: -h / 2, width: w, height: h, fill: state.glaze, stroke: "#222", "stroke-width": 0.7 },
    view,
  );
  svg(
    "path",
    {
      d: "M0 " + -h / 2 + "v" + h + " M" + w / 4 + " " + -h / 2 + "v" + h,
      stroke: "#fff",
      "stroke-width": 1,
      "stroke-dasharray": "3 2",
    },
    view,
  );
  if (state.decal) {
    const d = state.decal,
      tex = d.wrap ? buildWrap(d) : null;
    for (const dx of [-w, 0, w])
      svg(
        "image",
        tex
          ? {
              href: tex.image.toDataURL("image/png"),
              x: -w * 0.75 + dx,
              y: -wrapSize().height / 2,
              width: w,
              height: wrapSize().height,
            }
          : {
              href: d.src,
              x: d.x - d.width / 2 + dx,
              y: d.y - d.height / 2,
              width: d.width,
              height: d.height,
            },
        view,
      );
  }
  state.layers
    .filter((p) => p.surface !== "handle")
    .forEach((p) => {
      const outline = coords(p);
      for (const offset of [-w, 0, w]) {
        if (p.mount === "point")
          svg(
            "circle",
            { cx: p.x + offset, cy: p.y, r: 2, fill: p.color, stroke: "#222", "stroke-width": 0.4 },
            view,
          );
        else
          polygon(
            outline.map(([x, y]) => [x + offset, y]),
            p.color,
            view,
          );
      }
    });
  view.style.overflow = "hidden";
  plan.append(
    txt(
      "p",
      "From the front, the handle is on the right. The vertical marks show the front centre and handle side.",
    ),
  );
  const handleParts = state.layers.filter((p) => p.surface === "handle");
  if (handleParts.length) {
    const section = document.createElement("section");
    section.className = "plan";
    paper.append(section);
    section.append(txt("h2", "Handle placement · schematic"));
    const map = svg("svg", { width: "58mm", height: "43mm", viewBox: "0 -36 64 72" }, section),
      r = state.diameter / 2,
      q = state.height / 2;
    svg(
      "path",
      {
        d: "M8 -31v62 M8 " + -q * 0.54 + " C44 " + -q * 0.6 + " 46 " + q * 0.56 + " 8 " + q * 0.56,
        fill: "none",
        stroke: state.glaze,
        "stroke-width": 7,
      },
      map,
    );
    handleParts.forEach((p, i) => {
      const t = clamp(p.handleT ?? 0.5, 0, 1),
        s = 1 - t,
        x = 8 * s * s * s + 44 * 3 * s * s * t + 46 * 3 * s * t * t + 8 * t * t * t,
        y = -q * 0.54 * s * s * s - q * 0.6 * 3 * s * s * t + q * 0.56 * 3 * s * t * t + q * 0.56 * t * t * t;
      svg("circle", { cx: x, cy: y, r: 2.1, fill: p.color, stroke: "#222", "stroke-width": 0.4 }, map);
      section.append(
        txt(
          "p",
          p.name +
            " · " +
            Math.round(t * 100) +
            "% of the way from the upper to lower handle joint · " +
            (Math.cos(p.handleAngle ?? 0) >= 0 ? "front-facing" : "back-facing") +
            " side",
        ),
      );
    });
  }
  if (state.decal?.wrap) printWrap(state.decal, paper);
  else if (state.decal) {
    const d = state.decal,
      area = document.createElement("section");
    area.className = "plan";
    paper.append(area);
    area.append(txt("h2", "Flat artwork · actual size"));
    const { c, g } = printCanvas(d.width, d.height);
    g.drawImage(decalTexture.image, 0, 0, d.width, d.height);
    paperImage(area, c.toDataURL("image/png"), d.width, d.height, "Flat printable artwork");
  }
  if (state.decal?.handleStyle === "art")
    paper.append(
      txt(
        "p",
        "Handle artwork is a 3D preview only. The cylindrical print strips do not include a transfer template for the curved handle.",
      ),
    );
  paper.append(txt("h2", "Clay cutout templates · actual size"));
  state.layers.forEach((p, i) => {
    const pts = p.points.map(([x, y]) => [(x * p.scale) / 100, (y * p.scale) / 100]);
    const xs = pts.map((z) => z[0]),
      ys = pts.map((z) => z[1]);
    const l = Math.min(...xs) - 1,
      t = Math.min(...ys) - 1,
      ww = Math.max(...xs) - l + 1,
      hh = Math.max(...ys) - t + 1;
    const part = document.createElement("section");
    part.className = "piece";
    paper.append(part);
    part.append(txt("strong", i + 1 + ". " + stepText(p)));
    const { c, g } = printCanvas(ww, hh);
    g.beginPath();
    pts.forEach(([x, y], index) => (index ? g.lineTo(x - l, y - t) : g.moveTo(x - l, y - t)));
    g.closePath();
    g.strokeStyle = "#111";
    g.lineWidth = 0.45;
    g.lineJoin = "round";
    g.stroke();
    paperImage(part, c.toDataURL("image/png"), ww, hh, "Cutout: " + p.name);
  });
  paper.append(
    txt(
      "p",
      "Build in the numbered order. Use this as a layout reference and check proportions on your specific mug before attaching pieces.",
    ),
  );
  return paper;
}
let printBusy = false;
async function printPlan() {
  if (printBusy) return;
  printBusy = true;
  $("print").disabled = $("print2").disabled = true;
  $("notice").textContent = "Preparing artwork and templates for printing…";
  try {
    await readyPrintArtwork();
    const paper = buildPrintPlan();
    await Promise.all([...paper.querySelectorAll("img")].map((i) => i.decode()));
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    window.print();
    $("notice").textContent = "Print guide ready · use Save as PDF at 100% scale";
  } catch (e) {
    $("notice").textContent = "The guide could not print: " + e.message;
  } finally {
    printBusy = false;
    $("print").disabled = $("print2").disabled = false;
  }
}
$("print").onclick = $("print2").onclick = printPlan;
sync();
redraw();
camera(0.26);
paintTrace();

const bench = $("clay-board"),
  bc = bench.getContext("2d"),
  BW = 480,
  BH = 310,
  PX = 5;
let clay = [],
  clayUndo = [],
  clayTool = "stretch",
  clayPress = null,
  clayDrag = null;
function lump() {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i * Math.PI) / 36,
      r = 70 + 5 * Math.cos(a * 3) + 3 * Math.sin(a * 5);
    return [240 + Math.cos(a) * r, 151 + Math.sin(a) * r * 0.68];
  });
}
try {
  const draft = JSON.parse(localStorage.getItem("clay-bench-v1"));
  if (Array.isArray(draft?.points)) {
    clay = draft.points;
    $("clay-color").value = draft.color || "#cf8e78";
    $("clay-thick").value = draft.thickness || 4;
    $("clay-name").value = draft.name || "";
  } else clay = lump();
} catch {
  clay = lump();
}
function storeClay() {
  try {
    localStorage.setItem(
      "clay-bench-v1",
      JSON.stringify({
        points: clay,
        color: $("clay-color").value,
        thickness: $("clay-thick").value,
        name: $("clay-name").value,
      }),
    );
  } catch {}
}
function checkpoint() {
  clayUndo.push(clay.map((q) => [...q]));
  if (clayUndo.length > 24) clayUndo.shift();
}
function setClayTool(k) {
  clayTool = k;
  document
    .querySelectorAll("[data-clay-tool]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.clayTool === k)));
  bench.style.cursor = k === "stretch" ? "grab" : "crosshair";
}
function paintClay() {
  bc.clearRect(0, 0, BW, BH);
  bc.fillStyle = "#f4e6dc";
  bc.fillRect(0, 0, BW, BH);
  bc.strokeStyle = "#dcc6bd";
  bc.lineWidth = 0.65;
  bc.beginPath();
  for (let i = 20; i < BW; i += 20) {
    bc.moveTo(i, 0);
    bc.lineTo(i, BH);
  }
  for (let i = 20; i < BH; i += 20) {
    bc.moveTo(0, i);
    bc.lineTo(BW, i);
  }
  bc.stroke();
  if (clay.length >= 2) {
    bc.beginPath();
    bc.moveTo(clay[0][0], clay[0][1]);
    for (let i = 1; i < clay.length; i++) bc.lineTo(clay[i][0], clay[i][1]);
    if (clay.length >= 3) bc.closePath();
    const paint = bc.createLinearGradient(0, 25, 330, 265);
    paint.addColorStop(0, "#fff1dd");
    paint.addColorStop(0.38, $("clay-color").value);
    paint.addColorStop(1, $("clay-color").value);
    bc.shadowColor = "#88574665";
    bc.shadowBlur = +$("clay-thick").value * 1.8;
    bc.shadowOffsetY = +$("clay-thick").value * 0.7;
    bc.fillStyle = paint;
    bc.fill();
    bc.shadowBlur = 0;
    bc.shadowOffsetY = 0;
    bc.strokeStyle = "#80594eb0";
    bc.lineWidth = 1.6;
    bc.stroke();
  }
  if (clayPress && clayTool !== "draw") {
    bc.beginPath();
    bc.arc(clayPress.last[0], clayPress.last[1], 42, 0, Math.PI * 2);
    bc.strokeStyle = "#6c408f";
    bc.setLineDash([4, 5]);
    bc.stroke();
    bc.setLineDash([]);
  }
  $("clay-undo").disabled = clayUndo.length === 0;
  $("clay-drop").disabled = $("clay-place").disabled = clay.length < 3;
  $("clay-thick-out").textContent = $("clay-thick").value + " mm";
  if (!document.getElementById("clay-3d-pane").hidden) showClay3D();
}
function benchXY(e) {
  const a = bench.getBoundingClientRect();
  return [
    clamp(((e.clientX - a.left) / a.width) * BW, 10, BW - 10),
    clamp(((e.clientY - a.top) / a.height) * BH, 10, BH - 10),
  ];
}
function grade(points) {
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [nx, ny] = points[(i + 1) % points.length],
      n = Math.max(1, Math.ceil(Math.hypot(x - nx, y - ny) / 5));
    for (let j = 0; j < n; j++) result.push([x + ((nx - x) * j) / n, y + ((ny - y) * j) / n]);
  }
  return result.length > 200 ? result.filter((_, i) => i % Math.ceil(result.length / 200) === 0) : result;
}
bench.onpointerdown = (e) => {
  if (e.button !== 0 || clayPress) return;
  checkpoint();
  const q = benchXY(e);
  bench.setPointerCapture(e.pointerId);
  clayPress = { id: e.pointerId, last: q };
  if (clayTool === "draw") clay = [q];
  else if (clayTool === "pinch") shaping(q, q, true);
  paintClay();
};
function shaping(prev, q, tap = false) {
  const dx = q[0] - prev[0],
    dy = q[1] - prev[1];
  clay = clay.map(([x, y], i, pts) => {
    const dist = Math.hypot(x - prev[0], y - prev[1]);
    if (dist > 94) return [x, y];
    const f = Math.exp(-(dist * dist) / (2 * 40 * 40));
    let xx = x,
      yy = y;
    if (clayTool === "stretch") {
      xx += dx * f;
      yy += dy * f;
    } else if (clayTool === "pinch") {
      const gain = (tap ? 0.13 : Math.min(0.19, Math.hypot(dx, dy) * 0.017)) * f;
      xx += (q[0] - x) * gain;
      yy += (q[1] - y) * gain;
    } else if (clayTool === "smooth") {
      const a = pts[(i + pts.length - 1) % pts.length],
        b = pts[(i + 1) % pts.length];
      xx += ((a[0] + b[0]) / 2 - x) * 0.55 * f;
      yy += ((a[1] + b[1]) / 2 - y) * 0.55 * f;
    }
    return [clamp(xx, 10, BW - 10), clamp(yy, 10, BH - 10)];
  });
}
bench.onpointermove = (e) => {
  if (clayPress?.id !== e.pointerId) return;
  const q = benchXY(e),
    prev = clayPress.last;
  if (Math.hypot(q[0] - prev[0], q[1] - prev[1]) < 3) return;
  if (clayTool === "draw") {
    if (clay.length < 650) clay.push(q);
  } else shaping(prev, q);
  clayPress.last = q;
  paintClay();
};
function endClay(e) {
  if (clayPress?.id !== e.pointerId) return;
  if (e.type === "pointercancel") clay = clayUndo.pop() || clay;
  else if (clayTool === "draw") {
    if (clay.length >= 3) clay = grade(clay);
    else clay = clayUndo.pop() || clay;
  }
  clayPress = null;
  storeClay();
  paintClay();
}
bench.onpointerup = bench.onpointercancel = endClay;
document
  .querySelectorAll("[data-clay-tool]")
  .forEach((b) => (b.onclick = () => setClayTool(b.dataset.clayTool)));
$("clay-lump").onclick = () => {
  checkpoint();
  clay = lump();
  setClayTool("stretch");
  storeClay();
  paintClay();
};
$("clay-undo").onclick = () => {
  if (clayUndo.length) {
    clay = clayUndo.pop();
    storeClay();
    paintClay();
  }
};
for (const k of ["clay-color", "clay-thick", "clay-name"])
  $(k).oninput = () => {
    storeClay();
    paintClay();
  };
function benchPiece() {
  if (clay.length < 3) return null;
  const area =
    Math.abs(
      clay.reduce((sum, [x, y], i) => {
        const [a, b] = clay[(i + 1) % clay.length];
        return sum + x * b - y * a;
      }, 0),
    ) / 2;
  if (area < 90) return null;
  const xs = clay.map((a) => a[0]),
    ys = clay.map((a) => a[1]),
    cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return piece(
    $("clay-name").value.trim() || "Hand-shaped clay",
    $("clay-color").value,
    Number($("clay-thick").value),
    clay.map(([x, y]) => [(x - cx) / PX, (y - cy) / PX]),
  );
}
function dropSpot(e) {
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
        x: Math.round((q[0] * state.diameter) / 2),
        y: Math.round(clamp(q[1], -state.height / 2 + 5, state.height / 2 - 5)),
      }
    : null;
}
function addBench(spot = {}) {
  const p = benchPiece();
  if (!p) {
    $("notice").textContent = "Draw a larger closed shape to place it.";
    return;
  }
  Object.assign(p, spot);
  if (add(p)) {
    tab("pieces");
    $("notice").textContent = "Custom clay placed · saved on this device";
  }
}
$("clay-place").onclick = () => addBench();
const dragBrick = $("clay-drop");
function dragGlow(e) {
  const hit = dropSpot(e);
  stage.classList.toggle("clay-target", !!hit);
  const ghost = $("clay-ghost");
  ghost.hidden = false;
  ghost.style.left = e.clientX + "px";
  ghost.style.top = e.clientY + "px";
  ghost.style.background = $("clay-color").value;
}
dragBrick.onpointerdown = (e) => {
  if (e.button !== 0 || !benchPiece()) return;
  dragBrick.setPointerCapture(e.pointerId);
  clayDrag = e.pointerId;
  dragGlow(e);
};
dragBrick.onpointermove = (e) => {
  if (clayDrag === e.pointerId) dragGlow(e);
};
dragBrick.onpointerup = (e) => {
  if (clayDrag !== e.pointerId) return;
  const spot = dropSpot(e);
  clayDrag = null;
  $("clay-ghost").hidden = true;
  stage.classList.remove("clay-target");
  if (spot) addBench(spot);
  else $("notice").textContent = "Drop it on the mug wall or handle, or use Add to front.";
};
dragBrick.onpointercancel = () => {
  clayDrag = null;
  $("clay-ghost").hidden = true;
  stage.classList.remove("clay-target");
};
setClayTool("stretch");
paintClay();

const clayView = $("clay-3d"),
  clay3DPane = $("clay-3d-pane");
let clayPreview,
  clayCam,
  clayScene,
  clayOrbit,
  clayMesh,
  previewSignature = "",
  clayD = 80,
  previewView = "angle";
const renderClay = () => {
  if (clayPreview && clayCam && clayScene && !clay3DPane.hidden) clayPreview.render(clayScene, clayCam);
};
function previewPose(mode) {
  previewView = mode;
  if (!clayCam) return;
  const vector = mode === "edge" ? [1, 0.14, 0.07] : [0.31, 0.26, 1];
  clayCam.position.set(...vector.map((n) => n * clayD));
  clayOrbit.target.set(0, 0, 0);
  clayOrbit.update();
  renderClay();
}
function ensureClayPreview() {
  if (clayPreview) return true;
  try {
    clayPreview = new T.WebGLRenderer({ antialias: true });
  } catch {
    clayView.textContent = "3D preview needs WebGL. You can still shape and place the piece.";
    return false;
  }
  clayPreview.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  clayPreview.setClearColor("#eadce8");
  clayPreview.outputColorSpace = T.SRGBColorSpace;
  clayPreview.toneMapping = T.ACESFilmicToneMapping;
  clayPreview.toneMappingExposure = 1.3;
  clayView.replaceChildren(clayPreview.domElement);
  clayScene = new T.Scene();
  clayCam = new T.PerspectiveCamera(32, 1, 0.1, 1000);
  clayOrbit = new OrbitControls(clayCam, clayPreview.domElement);
  clayOrbit.enablePan = false;
  clayOrbit.addEventListener("change", renderClay);
  clayScene.add(new T.HemisphereLight("#fff5eb", "#ad93b9", 2.0));
  const key = new T.DirectionalLight("#fff5e2", 2.5);
  key.position.set(-50, 78, 80);
  clayScene.add(key);
  const edge = new T.DirectionalLight("#e7eeff", 1.5);
  edge.position.set(25, 35, -40);
  clayScene.add(edge);
  new ResizeObserver(() => resizeClayPreview()).observe(clayView);
  return true;
}
function resizeClayPreview() {
  if (!clayPreview) return;
  const w = clayView.clientWidth,
    h = clayView.clientHeight;
  if (!w || !h) return;
  clayCam.aspect = w / h;
  clayCam.updateProjectionMatrix();
  clayPreview.setSize(w, h, false);
  renderClay();
}
function showClay3D() {
  if (clay3DPane.hidden || !ensureClayPreview()) return;
  const p = benchPiece();
  $("clay-preview-dims").textContent = p
    ? p.depth + " mm thick · drag to turn"
    : "Draw a closed shape to preview it";
  const sig = p ? JSON.stringify([p.color, p.depth, p.points]) : "empty";
  if (sig === previewSignature) {
    resizeClayPreview();
    return;
  }
  const previousDistance = clayCam.position.length(),
    direction = clayCam.position.clone().normalize();
  if (clayMesh) {
    clayScene.remove(clayMesh);
    clayMesh.geometry.dispose();
    clayMesh.material.dispose();
    clayMesh = null;
  }
  if (!p) {
    previewSignature = sig;
    resizeClayPreview();
    return;
  }
  const s = new T.Shape();
  p.points.forEach(([x, y], i) => (i ? s.lineTo(x, -y) : s.moveTo(x, -y)));
  s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: p.depth, steps: 1, bevelEnabled: false });
  g.translate(0, 0, -p.depth / 2);
  g.computeBoundingBox();
  const b = g.boundingBox,
    v = new T.Vector3();
  b.getSize(v);
  clayD = Math.max(12, v.x, v.y, v.z) * 2.65;
  clayOrbit.minDistance = clayD * 0.5;
  clayOrbit.maxDistance = clayD * 3.2;
  clayMesh = new T.Mesh(g, material(p.color, 0.64));
  clayScene.add(clayMesh);
  if (!previewSignature || previewSignature === "empty" || previousDistance <= 1) previewPose(previewView);
  else {
    clayCam.position.copy(
      direction.multiplyScalar(clamp(previousDistance, clayOrbit.minDistance, clayOrbit.maxDistance)),
    );
    clayOrbit.update();
  }
  previewSignature = sig;
  resizeClayPreview();
}
function clayViewMode(is3D) {
  $("clay-2d-pane").hidden = is3D;
  clay3DPane.hidden = !is3D;
  $("clay-2d-mode").setAttribute("aria-pressed", String(!is3D));
  $("clay-3d-mode").setAttribute("aria-pressed", String(is3D));
  if (is3D) showClay3D();
  else paintClay();
}
$("clay-2d-mode").onclick = () => clayViewMode(false);
$("clay-3d-mode").onclick = () => clayViewMode(true);
$("clay-angle").onclick = () => previewPose("angle");
$("clay-edge").onclick = () => previewPose("edge");
function createExportModel(format) {
  if (!mug) throw new Error("Open the 3D preview before exporting.");
  const root = new T.Group();
  root.name = state.name || "Clay Cup Studio";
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
            ? (state.layers[node.userData.layer]?.name || "Clay piece") +
              (node.userData.contact ? " (contact join)" : "")
            : "Printed artwork";
    root.add(copy);
  });
  if (!root.children.length) throw new Error("No mug geometry was found.");
  return root;
}
function downloadModel(item) {
  const link = document.createElement("a"),
    u = URL.createObjectURL(item.blob);
  link.href = u;
  link.download = item.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}
$("export-3d").onclick = async () => {
  const button = $("export-3d"),
    format = $("export-format").value,
    status = $("export-status");
  button.disabled = true;
  status.textContent = "Preparing the 3D model…";
  let root;
  try {
    if (state.decal && !decalTexture && format !== "stl")
      throw new Error("Artwork is still loading. Try again in a moment.");
    root = createExportModel(format);
    const item = await exportScene3D(root, format, state.name);
    downloadModel(item);
    status.textContent = "Downloaded " + item.name;
  } catch (e) {
    status.textContent = "Export could not finish. " + e.message;
  } finally {
    button.disabled = false;
    root?.traverse((o) => o.material?.dispose());
  }
};
