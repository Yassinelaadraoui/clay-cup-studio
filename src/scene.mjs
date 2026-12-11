// The live 3D mug: renderer, geometry, printed artwork texture, and touch placement on the mug.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { app } from "./app.mjs";
import { $, clamp, notice } from "./util.mjs";
import { createSurface } from "./vessel.mjs";
import { hasArtwork } from "./layers.mjs";
import { artReady, composeWrap, onPictureLoaded, pictureFailed, processed, readyAll } from "./wrap.mjs";
import { buildPiece } from "./pieces.mjs";
import { material } from "./materials.mjs";
import { tab, sync, controlsFor } from "./editor.mjs";
import { persist } from "./drafts.mjs";

let drag = null;
const fingers = new Set(),
  ray = new T.Raycaster();
const stage = $("stage");
let renderer, scene, cam, controls, mug, handleCurve, handleMesh;
/** The composite print wrap (canvas) at print resolution, or null if there is no artwork. Kept for print.mjs. */
export const artworkImage = () => (hasArtwork(app.state) ? buildWrap()?.image : null) ?? null;
try {
  renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor("#ecdeed");
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  stage.append(renderer.domElement);
  // Tablets can drop the GPU context when memory is low or the app is in the background.
  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    notice(
      "The 3D view paused (graphics memory was reclaimed). Your project is safe; it will come back shortly.",
    );
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    // Textures must be uploaded again: drop the cached ones so redraw() rebuilds them.
    for (const slot of Object.values(wraps)) slot.key = null;
    handleTexture = null;
    redraw();
    notice("3D view restored.");
  });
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
export { material };
/** The current vessel's shared surface model (see vessel.mjs). Rebuilt on every redraw. */
export const currentSurface = () => surface;
let surface = null,
  body = null;

export function redraw() {
  if (!scene) return;
  dispose(mug);
  mug = new T.Group();
  scene.add(mug);
  surface = createSurface(app.state);
  body = new T.Mesh(new T.LatheGeometry(surface.profile, 96), material(app.state.glaze, 0.27));
  body.userData.role = "body";
  mug.add(body);
  handleMesh = null;
  handleCurve = surface.handle?.curve ?? null;
  if (handleCurve) {
    handleMesh = new T.Mesh(
      new T.TubeGeometry(handleCurve, 42, surface.handle.tubeRadius, 14, false),
      material(app.state.glaze, 0.32),
    );
    handleMesh.userData.role = "handle";
    mug.add(handleMesh);
  }
  const r = surface.radiusAt(surface.bottom);
  const slab = new T.Mesh(new T.CylinderGeometry(r + 15, r + 16, 4, 80), material("#e2c9dd", 0.8));
  slab.position.y = surface.bottom - 2.4;
  slab.userData.role = "pedestal";
  mug.add(slab);
  app.state.layers.forEach((p, i) => buildPiece(p, i, surface).forEach((m) => mug.add(m)));
  drawArtwork();
  highlight();
  render();
}
/** Size (mm) of the full 360° artwork wrap: design x all the way round, by the printable band. */
export function wrapSize() {
  const sf = surface || createSurface(app.state);
  return { width: sf.circumference, height: Math.max(1, sf.printBand.top - sf.printBand.bottom) };
}
/** Cache key for a composite: every layer setting, the seam and the vessel (pictures compared by identity). */
function wrapKey(sf, px) {
  const art = app.state.art || [];
  return {
    text: JSON.stringify([
      px,
      sf.circumference,
      sf.printBand,
      sf.seamX,
      art.map((a) => ({ ...a, src: undefined, ready: !!processed(a) })),
    ]),
    srcs: art.map((a) => a.src),
  };
}
const sameKey = (a, b) =>
  !!a && a.text === b.text && a.srcs.length === b.srcs.length && a.srcs.every((s, i) => s === b.srcs[i]);
const wraps = { preview: { key: null, texture: null }, print: { key: null, texture: null } };
function wrapTexture(kind, px) {
  const sf = surface || createSurface(app.state),
    slot = wraps[kind],
    key = wrapKey(sf, px);
  if (slot.texture && sameKey(slot.key, key)) return slot.texture;
  const { canvas, glaze } = composeWrap(app.state, sf, px);
  slot.texture?.dispose();
  slot.texture = new T.CanvasTexture(canvas);
  slot.texture.colorSpace = T.SRGBColorSpace;
  slot.texture.userData.glaze = glaze;
  slot.key = key;
  return slot.texture;
}
/**
 * The composite of every visible artwork layer over the whole printed band at about 300 DPI.
 * The canvas (texture.image) starts at the seam (surface.seamX) and runs once round the mug.
 * The argument is ignored (kept for older callers).
 */
// eslint-disable-next-line no-unused-vars
export function buildWrap(_ignored) {
  if (!hasArtwork(app.state)) return null;
  const dims = wrapSize();
  return wrapTexture("print", clamp((dims.width / 25.4) * 300, 1536, 6000));
}
/** The composite used by the 3D preview and the flat wrap view (lower resolution, fast to redraw). */
export function previewWrap() {
  return wrapTexture("preview", Math.min(2048, maxTexture()));
}
let pendingRedraw = 0;
onPictureLoaded(() => {
  cancelAnimationFrame(pendingRedraw);
  pendingRedraw = requestAnimationFrame(() => {
    redraw();
    for (const fn of artListeners) fn();
  });
});
const artListeners = new Set();
/** Run fn after a picture finished loading and the mug was redrawn (e.g. to repaint the flat view). */
export const onArtworkRedrawn = (fn) => artListeners.add(fn);

let handleTexture = null;
function handleArtCanvas() {
  const art = (app.state.art || []).filter((a) => !a.hidden),
    layer = art.find((a) => a.id === app.state.handleArt) || art.at(-1);
  return layer ? processed(layer) : null;
}
function drawArtwork() {
  const art = app.state.art || [];
  for (const a of art)
    if (!a.hidden && pictureFailed(a.src)) notice("“" + a.name + "” could not be displayed.");
  const style = app.state.handleStyle || "match";
  const handleArt = style === "art" && handleMesh ? handleArtCanvas() : null;
  if (handleArt) {
    const uv = handleMesh.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const along = uv.getX(i),
        around = uv.getY(i);
      uv.setXY(i, 1 - around, 1 - along);
    }
    uv.needsUpdate = true;
    if (handleTexture?.image !== handleArt) {
      handleTexture?.dispose();
      handleTexture = new T.CanvasTexture(handleArt);
      handleTexture.colorSpace = T.SRGBColorSpace;
    }
    const tex = handleTexture;
    handleMesh.material.color.set("#ffffff");
    handleMesh.material.map = tex;
    handleMesh.material.roughness = 0.46;
    handleMesh.material.needsUpdate = true;
  }
  if (!hasArtwork(app.state)) return;
  const map = previewWrap();
  if (map.userData.glaze && app.state.matchGlaze !== false) {
    const glaze = body.material;
    glaze.color.set(map.userData.glaze);
    glaze.roughness = 0.46;
    if (style === "match" && handleMesh) {
      handleMesh.material.color.copy(glaze.color);
      handleMesh.material.roughness = 0.46;
    }
  }
  const dims = wrapSize(),
    band = surface.printBand;
  // Curved walls need vertical subdivisions so the print follows the profile.
  const rows = surface.developable && surface.rimRadius === surface.footRadius ? 1 : 32;
  const g = new T.PlaneGeometry(dims.width, dims.height, 160, rows),
    a = g.attributes.position,
    mid = (band.top + band.bottom) / 2,
    v = new T.Vector3();
  for (let i = 0; i < a.count; i++) {
    // Plane x runs -w/2..w/2; texture u = 0 is the seam.
    const theta = surface.thetaOf(surface.seamX + a.getX(i) + dims.width / 2);
    surface.point(theta, a.getY(i) + mid, 0.17, v);
    a.setXYZ(i, v.x, v.y, v.z);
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
  m.userData.role = "artwork";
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
/** [theta, design y (downward)] where the pointer ray meets the wall, or null. */
export function mugPoint(e, el) {
  const hit = surface?.intersect(pointRay(e, el));
  return hit ? [hit.theta, -hit.y] : null;
}
export function handlePoint(e, el) {
  if (!handleMesh) return null;
  pointRay(e, el);
  const tube = ray.intersectObject(handleMesh, false)[0];
  if (!tube) return null;
  const wall = ray.intersectObject(body, false)[0];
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
        if (!ray.intersectObject(body, false).length) return;
        delete p.surface;
        delete p.handleT;
        delete p.handleAngle;
        if (drag.original.surface === "handle") {
          drag.bodyAgain = { angle: hit[0], v: hit[1], x: surface.xOf(hit[0]), y: hit[1] };
        }
      }
      const anchor = drag.bodyAgain || drag,
        period = surface.circumference,
        rad = hit[0] - anchor.angle;
      const ys = p.points.map((q) => (q[1] * p.scale) / 100);
      let offset = anchor.x + surface.xOf(Math.atan2(Math.sin(rad), Math.cos(rad)));
      offset = ((((offset + period / 2) % period) + period) % period) - period / 2;
      // Keep the piece between the foot and the rim (p.y is measured downwards).
      const low = -(surface.top - 2) - Math.min(...ys),
        high = -(surface.bottom + 2) - Math.max(...ys);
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
/** Current camera distance and angle around the mug (for tests). */
export const viewState = () =>
  cam ? { distance: cam.position.length(), azimuth: Math.atan2(cam.position.x, cam.position.z) } : null;
export function camera(angle) {
  if (!controls) return;
  const d = Math.max(app.state.diameter, app.state.height) * 2.55;
  cam.position.set(Math.sin(angle) * d, d * 0.23, Math.cos(angle) * d);
  controls.update();
  render();
}
/** Small JPEG of the current view for the project gallery, or "" without WebGL. */
export function thumbnail(width = 192) {
  if (!renderer || !mug) return "";
  try {
    render();
    const src = renderer.domElement,
      c = document.createElement("canvas");
    c.width = width;
    c.height = Math.round((width * src.height) / Math.max(1, src.width)) || width;
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return "";
  }
}

/** Client (CSS pixel) position of a clay layer's centre, for tests and accessibility helpers. */
export function screenPointOfLayer(index) {
  const mesh = mug?.children.find((m) => m.userData.role === "clay" && m.userData.layer === index);
  if (!mesh) return null;
  mesh.geometry.computeBoundingBox();
  const c = mesh.geometry.boundingBox.getCenter(new T.Vector3()).project(cam),
    rect = renderer.domElement.getBoundingClientRect();
  return { x: rect.left + ((c.x + 1) / 2) * rect.width, y: rect.top + ((1 - c.y) / 2) * rect.height };
}

/** Return to the standard three-quarter view and default zoom. */
export function resetView() {
  camera(0.26);
}

/** The live mug group (body, handle, pedestal, artwork, clay). Read-only for other modules. */
export const mugGroup = () => mug;
/** True once every visible artwork picture is decoded (or there is no artwork). */
export const artworkReady = () => artReady(app.state);

/** Make sure every artwork picture is decoded before printing (they load asynchronously). */
export async function readyPrintArtwork() {
  if (artReady(app.state)) return;
  await readyAll(app.state);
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
  if (!ray.intersectObject(body, false).length) return null;
  const q = mugPoint(e, el);
  return q
    ? {
        x: Math.round(surface.xOf(q[0])),
        y: Math.round(clamp(q[1], -(surface.top - 5), -(surface.bottom + 5))),
      }
    : null;
}
