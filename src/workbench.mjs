// Clay workbench: draw and shape a flat outline, preview it in 3D, then place it on the mug.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { $, clamp, notice } from "./util.mjs";
import { piece } from "./shapes.mjs";
import { dropSpot, material } from "./scene.mjs";
import { add, tab } from "./editor.mjs";

const stage = $("stage");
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
export function paintClay() {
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
function addBench(spot = {}) {
  const p = benchPiece();
  if (!p) {
    notice("Draw a larger closed shape to place it.");
    return;
  }
  Object.assign(p, spot);
  if (add(p)) {
    tab("pieces");
    notice("Custom clay placed · saved on this device");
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
  else notice("Drop it on the mug wall or handle, or use Add to front.");
};
dragBrick.onpointercancel = () => {
  clayDrag = null;
  $("clay-ghost").hidden = true;
  stage.classList.remove("clay-target");
};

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

setClayTool("stretch");
