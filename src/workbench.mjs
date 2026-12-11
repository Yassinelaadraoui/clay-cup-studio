// Clay workbench and clay tray: shape flat clay outlines, keep several of them in a tray that is
// saved with the project, preview one in 3D, and drag the actual shape onto the mug.
// The bench edits the active tray piece; every finished stroke is written back to
// app.state.tray and saved (so project undo / redo, files and backups include the tray).
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { app } from "./app.mjs";
import { $, clamp, notice, txt } from "./util.mjs";
import { piece } from "./shapes.mjs";
import { LIMITS } from "./draft.mjs";
import { dropSpot, material } from "./scene.mjs";
import { add, tab } from "./editor.mjs";
import { persist } from "./drafts.mjs";
import {
  BOARD,
  fromLegacyBench,
  lump as lumpMM,
  mirrorOutline,
  newTrayId,
  onBoard,
  outlineArea,
  outlineSize,
  rotateOutline,
  toPiecePoints,
} from "./tray.mjs";
import { refreshMount } from "./mount.mjs";

const stage = $("stage");
const bench = $("clay-board"),
  bc = bench.getContext("2d"),
  BW = 480,
  BH = 310,
  PX = BW / BOARD.width;
let clay = [],
  clayUndo = [],
  clayTool = "stretch",
  clayPress = null,
  clayDrag = null,
  activeId = null,
  migrated = false;
const toPx = (pts) => pts.map(([x, y]) => [x * PX, y * PX]);
const toMM = (pts) => pts.map(([x, y]) => onBoard([x / PX, y / PX]));
function lump() {
  return toPx(lumpMM());
}
clay = lump();
const tray = () => app.state?.tray ?? [];
const active = () => tray().find((t) => t.id === activeId) ?? null;

/** Copy a tray piece onto the bench. */
function loadPiece(t) {
  activeId = t?.id ?? null;
  if (!t) return;
  clay = toPx(t.points);
  $("clay-color").value = t.color;
  $("clay-thick").value = t.depth;
  $("clay-name").value = t.name === "Clay piece" ? "" : t.name;
}
const benchRecord = () => ({
  name: $("clay-name").value.trim() || "Clay piece",
  color: $("clay-color").value,
  depth: Number($("clay-thick").value),
  points: toMM(clay),
});
const sameRecord = (t, r) =>
  t.name === r.name &&
  t.color === r.color &&
  t.depth === r.depth &&
  JSON.stringify(t.points) === JSON.stringify(r.points);

/**
 * Write the bench into the tray (adding it if the tray has no active piece yet) and save.
 * Returns false if the tray is full.
 */
function commit(message = "Clay tray saved") {
  if (!app.state || clay.length < 3) return false;
  const r = benchRecord();
  let t = active();
  if (t && sameRecord(t, r)) return true;
  if (!t) {
    if (tray().length >= LIMITS.tray) {
      notice("The clay tray holds " + LIMITS.tray + " pieces. Remove one to add another.");
      return false;
    }
    t = { id: newTrayId() };
    app.state.tray = [...tray(), t];
    activeId = t.id;
  }
  Object.assign(t, r);
  renderTray();
  persist(message);
  return true;
}

/** Put a new outline (workbench mm) in the tray and make it the piece on the bench. */
export function addToTray(points, name = "Clay piece", color = $("clay-color").value, depth = 4) {
  if (tray().length >= LIMITS.tray) {
    notice("The clay tray holds " + LIMITS.tray + " pieces. Remove one to add another.");
    return false;
  }
  const t = { id: newTrayId(), name, color, depth, points: points.map(onBoard) };
  app.state.tray = [...tray(), t];
  clayUndo = [];
  loadPiece(t);
  renderTray();
  paintClay();
  persist("Added to the clay tray");
  return true;
}

/** Move the version 1 single workbench outline into the tray once. The old copy is kept. */
function migrateLegacyBench() {
  if (migrated) return;
  migrated = true;
  try {
    const old = localStorage.getItem("clay-bench-v1");
    if (!old || localStorage.getItem("clay-bench-v1-migrated")) return;
    const t = fromLegacyBench(JSON.parse(old));
    localStorage.setItem("clay-bench-v1-migrated", new Date().toISOString());
    if (!t || tray().some((x) => JSON.stringify(x.points) === JSON.stringify(t.points))) return;
    if (tray().length >= LIMITS.tray) return;
    app.state.tray = [...tray(), t];
    activeId = t.id;
    persist("Your workbench clay is now in the clay tray");
  } catch {
    // storage unavailable or an unreadable old draft: nothing to move
  }
}

/** Called whenever the design is (re)loaded or synced: keep the bench and tray in step. */
export function syncClay() {
  if (!app.state) return;
  migrateLegacyBench();
  const list = tray();
  const t = active() ?? list[0] ?? null;
  if (t && (t.id !== activeId || !sameRecord(t, benchRecord()))) {
    clayUndo = [];
    loadPiece(t);
  } else if (!t && activeId) {
    activeId = null;
    clay = lump();
    clayUndo = [];
  }
  renderTray();
  if (!$("clay").hidden) paintClay();
  refreshMount();
}

function drawOutline(ctx, pts, color, w, h, pad = 4) {
  if (pts.length < 3) return;
  const xs = pts.map((q) => q[0]),
    ys = pts.map((q) => q[1]),
    l = Math.min(...xs),
    t = Math.min(...ys),
    k = Math.min(
      (w - pad * 2) / Math.max(1e-6, Math.max(...xs) - l),
      (h - pad * 2) / Math.max(1e-6, Math.max(...ys) - t),
    ),
    ox = (w - (Math.max(...xs) - l) * k) / 2,
    oy = (h - (Math.max(...ys) - t) * k) / 2;
  ctx.beginPath();
  pts.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"]((x - l) * k + ox, (y - t) * k + oy));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "#80594ecc";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function paintThumb(b, t) {
  const size = outlineSize(t.points),
    c = b.querySelector("canvas"),
    key = JSON.stringify([t.name, t.color, t.points]);
  b.title = t.name + " · " + Math.round(size.width) + " × " + Math.round(size.height) + " mm";
  b.setAttribute("aria-selected", String(t.id === activeId));
  if (b.dataset.key === key) return;
  b.dataset.key = key;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  drawOutline(ctx, toPx(t.points), t.color, c.width, c.height, 8);
  b.querySelector("span").textContent = t.name;
}

/** Draw the tray. Buttons are reused while the same pieces are in it, so a drag in progress survives. */
function renderTray() {
  const box = $("clay-tray"),
    list = tray(),
    ids = list.map((t) => t.id).join("|");
  $("tray-count").textContent = list.length ? list.length + " of " + LIMITS.tray : "";
  if (box.dataset.ids !== ids || !list.length) {
    box.dataset.ids = ids;
    box.replaceChildren();
    if (!list.length) {
      const empty = txt("small", "Your shaped pieces wait here. Shape the lump above, or tap New lump.");
      empty.className = "tray-empty";
      box.append(empty);
    }
    for (const t of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tray-piece";
      b.setAttribute("role", "option");
      b.dataset.id = t.id;
      const c = document.createElement("canvas");
      c.width = 144;
      c.height = 96;
      b.append(c, txt("span", t.name));
      installTrayDrag(b, t.id);
      box.append(b);
    }
  }
  list.forEach((t, i) => paintThumb(box.children[i], t));
  const has = !!active();
  $("tray-duplicate").disabled = $("tray-remove").disabled = !has;
}

function selectTray(t) {
  if (t.id === activeId) return;
  commit();
  clayUndo = [];
  loadPiece(t);
  renderTray();
  paintClay();
}

function installTrayDrag(b, id) {
  let start = null;
  const piece = () => tray().find((x) => x.id === id);
  b.onpointerdown = (e) => {
    if (e.button !== 0) return;
    b.setPointerCapture(e.pointerId);
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
  };
  b.onpointermove = (e) => {
    if (start?.id !== e.pointerId) return;
    if (!start.dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
    if (!start.dragging && piece()) selectTray(piece());
    start.dragging = true;
    dragGlow(e);
  };
  b.onpointerup = (e) => {
    if (start?.id !== e.pointerId) return;
    const dragging = start.dragging;
    start = null;
    if (!dragging) {
      if (piece()) selectTray(piece());
      return;
    }
    endDrag(e);
  };
  b.onpointercancel = () => {
    start = null;
    cancelDrag();
  };
  b.onkeydown = (e) => {
    const list = tray(),
      i = list.indexOf(piece());
    const next =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!next || !list[i + next]) return;
    e.preventDefault();
    selectTray(list[i + next]);
    $("clay-tray")
      .querySelector(`[data-id="${CSS.escape(list[i + next].id)}"]`)
      ?.focus();
  };
  b.onclick = (e) => {
    // Keyboard activation (Enter / Space); pointer taps are handled on pointerup.
    if (e.detail === 0 && piece()) selectTray(piece());
  };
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
function sizeText(pts = toMM(clay)) {
  if (pts.length < 3) return "";
  const s = outlineSize(pts);
  return Math.round(s.width) + " × " + Math.round(s.height) + " mm · " + $("clay-thick").value + " mm thick";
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
  $("clay-size").textContent = sizeText();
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
  paintClay();
  commit();
}
bench.onpointerup = bench.onpointercancel = endClay;
document
  .querySelectorAll("[data-clay-tool]")
  .forEach((b) => (b.onclick = () => setClayTool(b.dataset.clayTool)));
$("clay-lump").onclick = () => {
  commit();
  if (addToTray(lumpMM(), "Clay piece", $("clay-color").value, Number($("clay-thick").value) || 4)) {
    $("clay-name").value = "";
    setClayTool("stretch");
  }
};
$("clay-undo").onclick = () => {
  if (clayUndo.length) {
    clay = clayUndo.pop();
    paintClay();
    commit("Undone · clay tray saved");
  }
};
for (const k of ["clay-color", "clay-thick", "clay-name"]) {
  $(k).oninput = () => paintClay();
  $(k).onchange = () => commit();
}
function reshape(fn, message) {
  if (clay.length < 3) return;
  checkpoint();
  clay = toPx(fn(toMM(clay)).map(onBoard));
  paintClay();
  commit(message);
}
$("tray-mirror").onclick = () => reshape(mirrorOutline, "Mirrored · clay tray saved");
$("tray-rotate-left").onclick = () => reshape((p) => rotateOutline(p, -15), "Rotated · clay tray saved");
$("tray-rotate-right").onclick = () => reshape((p) => rotateOutline(p, 15), "Rotated · clay tray saved");
$("tray-duplicate").onclick = () => {
  if (!commit()) return;
  const t = active();
  if (t)
    addToTray(
      t.points.map(([x, y]) => [x + 3, y + 3]),
      (t.name + " copy").slice(0, 60),
      t.color,
      t.depth,
    );
};
$("tray-remove").onclick = () => {
  const t = active();
  if (!t || !confirm("Remove “" + t.name + "” from the clay tray? You can undo this.")) return;
  const list = tray(),
    i = list.indexOf(t),
    rest = list.filter((x) => x !== t);
  if (rest.length) app.state.tray = rest;
  else delete app.state.tray;
  activeId = null;
  clayUndo = [];
  const next = rest[Math.min(i, rest.length - 1)];
  if (next) loadPiece(next);
  else clay = lump();
  renderTray();
  paintClay();
  persist("Removed from the clay tray · you can undo this");
};
function benchPiece() {
  if (clay.length < 3) return null;
  const mm = toMM(clay);
  if (outlineArea(mm) < 3.6) return null;
  return piece(
    $("clay-name").value.trim() || "Hand-shaped clay",
    $("clay-color").value,
    Number($("clay-thick").value),
    toPiecePoints(mm),
  );
}
function addBench(spot = {}) {
  commit();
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
  if (ghost.hidden) {
    // Show the actual outline under the finger, at roughly its size on the mug.
    const s = outlineSize(toMM(clay)),
      k = clamp(56 / Math.max(s.width, s.height, 1), 1.2, 3.2),
      c = document.createElement("canvas");
    c.width = Math.max(16, s.width * k + 8);
    c.height = Math.max(16, s.height * k + 8);
    drawOutline(c.getContext("2d"), clay, $("clay-color").value, c.width, c.height, 4);
    ghost.replaceChildren(c);
    ghost.classList.add("shape");
  }
  ghost.hidden = false;
  ghost.style.left = e.clientX + "px";
  ghost.style.top = e.clientY + "px";
}
function cancelDrag() {
  clayDrag = null;
  $("clay-ghost").hidden = true;
  stage.classList.remove("clay-target");
}
function endDrag(e) {
  const spot = dropSpot(e);
  cancelDrag();
  if (spot) addBench(spot);
  else notice("Drop it on the mug wall or handle, or use Add to front.");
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
  endDrag(e);
};
dragBrick.onpointercancel = cancelDrag;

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
    ? sizeText() + " · flat relief, even thickness · drag to turn"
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
