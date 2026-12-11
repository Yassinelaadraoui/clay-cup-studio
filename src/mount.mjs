// Single-point attachment: pick the contact point visually on the piece, and show placement
// checks (clipping, floating, handle grip) for the selected clay piece.
// The checks are visual sanity checks only: they never claim a joint is strong or safe to fire.
import { app } from "./app.mjs";
import { $, txt } from "./util.mjs";
import { createSurface } from "./vessel.mjs";
import { buildPiece } from "./pieces.mjs";
import { clampToOutline, pinPoint, placementIssues } from "./geometry.mjs";
import { redraw } from "./scene.mjs";
import { persist } from "./drafts.mjs";

const pad = $("pin-pad"),
  pc = pad.getContext("2d"),
  PW = pad.width,
  PH = pad.height,
  PRESETS = ["center", "top", "bottom", "left", "right"];
let view = null,
  pressing = null;

// The contact select lives in the shared piece controls; add the "picked" choice once.
if (!$("pin").querySelector('option[value="picked"]')) {
  const o = document.createElement("option");
  o.value = "picked";
  o.textContent = "Picked on the piece";
  $("pin").append(o);
}
$("pin").addEventListener("input", () => {
  const p = selected();
  if (!p) return;
  if (p.pin === "picked" && !p.pinAt) {
    p.pinAt = contactOf(p);
    redraw();
  } else if (p.pin !== "picked") delete p.pinAt;
  paintPad();
});

const selected = () => app.state?.layers[app.selected] ?? null;
const unscaled = (p) => p.points;
/** Contact point of p in unscaled outline units. */
function contactOf(p) {
  const k = (p.scale ?? 100) / 100,
    q = pinPoint(
      p,
      p.points.map(([x, y]) => [x * k, y * k]),
    );
  return [q[0] / k, q[1] / k];
}

function fit(points) {
  const xs = points.map((q) => q[0]),
    ys = points.map((q) => q[1]),
    l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys),
    k = Math.min((PW - 36) / Math.max(1e-6, r - l), (PH - 36) / Math.max(1e-6, b - t));
  return { k, ox: PW / 2 - ((l + r) / 2) * k, oy: PH / 2 - ((t + b) / 2) * k };
}
const toPad = ([x, y]) => [x * view.k + view.ox, y * view.k + view.oy];
const fromPad = ([x, y]) => [(x - view.ox) / view.k, (y - view.oy) / view.k];

export function paintPad() {
  const p = selected();
  pc.clearRect(0, 0, PW, PH);
  pc.fillStyle = "#f4e6dc";
  pc.fillRect(0, 0, PW, PH);
  if (!p || p.mount !== "point") return;
  const pts = unscaled(p);
  view = fit(pts);
  pc.beginPath();
  pts.forEach((q, i) => pc[i ? "lineTo" : "moveTo"](...toPad(q)));
  pc.closePath();
  pc.fillStyle = p.color;
  pc.fill();
  pc.strokeStyle = "#80594e";
  pc.lineWidth = 1.5;
  pc.stroke();
  for (const pin of PRESETS) {
    const [x, y] = toPad(contactOf({ ...p, pin, scale: 100 }));
    pc.beginPath();
    pc.arc(x, y, 4, 0, Math.PI * 2);
    pc.fillStyle = "#ffffffcc";
    pc.fill();
    pc.strokeStyle = "#6c408f";
    pc.lineWidth = 1.2;
    pc.stroke();
  }
  const [cx, cy] = toPad(contactOf(p));
  pc.beginPath();
  pc.arc(cx, cy, 9, 0, Math.PI * 2);
  pc.strokeStyle = "#472f65";
  pc.lineWidth = 3;
  pc.stroke();
  pc.beginPath();
  pc.arc(cx, cy, 3.5, 0, Math.PI * 2);
  pc.fillStyle = "#472f65";
  pc.fill();
}

function padXY(e) {
  const r = pad.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * PW, ((e.clientY - r.top) / r.height) * PH];
}
/** Set the contact from a pad position; snaps to a preset dot when the tap is on one. */
function pick(xy, snap) {
  const p = selected();
  if (!p || !view) return;
  if (snap)
    for (const pin of PRESETS) {
      const [x, y] = toPad(contactOf({ ...p, pin, scale: 100 }));
      if (Math.hypot(x - xy[0], y - xy[1]) < 11) {
        p.pin = pin;
        delete p.pinAt;
        return apply(p);
      }
    }
  p.pin = "picked";
  p.pinAt = clampToOutline(unscaled(p), fromPad(xy)).map((n) => Math.round(n * 10) / 10);
  apply(p);
}
function apply(p) {
  $("pin").value = p.pin;
  redraw();
  paintPad();
}
pad.onpointerdown = (e) => {
  if (e.button !== 0) return;
  pad.setPointerCapture(e.pointerId);
  pressing = e.pointerId;
  pick(padXY(e), true);
};
pad.onpointermove = (e) => {
  if (pressing === e.pointerId) pick(padXY(e), false);
};
pad.onpointerup = pad.onpointercancel = (e) => {
  if (pressing !== e.pointerId) return;
  pressing = null;
  persist("Contact point set · saved on this device");
  refreshMount();
};
pad.onkeydown = (e) => {
  const p = selected(),
    step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!p || !step || p.mount !== "point") return;
  e.preventDefault();
  const q = contactOf(p),
    k = e.shiftKey ? 2 : 0.5;
  p.pin = "picked";
  p.pinAt = clampToOutline(unscaled(p), [q[0] + step[0] * k, q[1] + step[1] * k]).map(
    (n) => Math.round(n * 10) / 10,
  );
  apply(p);
  persist("Contact point set · saved on this device");
  refreshMount();
};

/** Placement checks for every piece on the current design. */
export function designIssues(design = app.state) {
  const surface = createSurface(design);
  return design.layers.map((p, i) => {
    const meshes = buildPiece(p, i, surface),
      issues = placementIssues(p, meshes, surface);
    for (const m of meshes) m.geometry.dispose();
    return issues;
  });
}

let pending = 0;
/** Recompute the checks and the contact pad for the selected piece (batched to one per frame). */
export function refreshMount() {
  if (pending) return;
  pending = requestAnimationFrame(() => {
    pending = 0;
    paint();
  });
}
function paint() {
  const box = $("clay-checks"),
    p = selected();
  paintPad();
  if (!p) {
    box.hidden = true;
    return;
  }
  const all = designIssues(),
    mine = all[app.selected] ?? [],
    others = all
      .map((list, i) => (i !== app.selected && list.length ? app.state.layers[i].name : null))
      .filter(Boolean);
  box.hidden = false;
  box.classList.toggle("ok", !mine.length);
  box.replaceChildren();
  if (mine.length) {
    box.append(txt("strong", "Check this placement"));
    const ul = document.createElement("ul");
    for (const i of mine) ul.append(txt("li", i.text));
    box.append(ul);
  } else box.append(txt("span", "No clipping or floating spotted for this piece."));
  if (others.length)
    box.append(
      txt("small", "Also worth a look: " + others.slice(0, 4).join(", ") + (others.length > 4 ? "…" : "")),
    );
  box.append(
    txt(
      "small",
      "These are visual checks only. They can't tell whether a joint will hold or survive firing.",
    ),
  );
}

// Any edit in the editor (sliders, drags on the mug, selection) can change a placement.
for (const type of ["input", "change", "pointerup", "keyup"])
  document.addEventListener(type, () => app.state && refreshMount(), { passive: true });
