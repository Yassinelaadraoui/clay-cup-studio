// The flat wrap view: the whole mug wall unrolled in design coordinates, exactly as the 3D artwork
// is mapped (x around the wall at the reference radius, front centre in the middle; y down from the
// middle). Shows the front centre, the seam, the handle joints and the areas to keep clear, with
// the composite artwork and the clay pieces on the wall. Pictures can be dragged here.
import { wrapX } from "./layers.mjs";
import { coords } from "./shapes.mjs";

const PAD = 22; // label strip above the wall (canvas px)

/** Canvas layout: design mm <-> canvas px. Front centre is in the middle. */
function layout(canvas, surface) {
  const C = surface.circumference,
    W = canvas.width,
    s = W / C,
    h = surface.top - surface.bottom,
    H = Math.round(PAD + h * s + 4);
  return {
    C,
    s,
    W,
    H,
    px: (x) => (wrapX(x, C) + C / 2) * s,
    // design y is measured down from the middle; the wall top (rim) is at canvas y = PAD
    py: (y) => PAD + (surface.top + y) * s,
    toDesign: (u, v) => [u / s - C / 2, (v - PAD) / s - surface.top],
  };
}

export function paintWrapView(canvas, { design, surface, wrap, selected }) {
  const f = layout(canvas, surface);
  if (canvas.height !== f.H) canvas.height = f.H;
  const g = canvas.getContext("2d"),
    { W, s } = f,
    band = surface.printBand,
    rimY = f.py(-surface.top),
    footY = f.py(-surface.bottom);
  g.clearRect(0, 0, W, f.H);
  g.fillStyle = "#fffaf6";
  g.fillRect(0, 0, W, f.H);
  // the wall
  g.fillStyle = design.glaze;
  g.fillRect(0, rimY, W, footY - rimY);
  // artwork composite: its left edge is the seam
  if (wrap) {
    const top = f.py(-band.top),
      hh = (band.top - band.bottom) * s,
      x0 = f.px(surface.seamX);
    for (const dx of [-W, 0, W]) g.drawImage(wrap, x0 + dx, top, W, hh);
  }
  // keep-clear areas: rim and foot margins outside the print band, and the handle joints
  g.save();
  g.fillStyle = hatch(g);
  g.fillRect(0, rimY, W, f.py(-band.top) - rimY);
  g.fillRect(0, f.py(-band.bottom), W, footY - f.py(-band.bottom));
  const handle = surface.handle;
  if (handle) {
    const hx = f.px(surface.handleX),
      half = (handle.tubeRadius + 3) * s,
      top = f.py(-handle.joints.top) - half,
      bottom = f.py(-handle.joints.bottom) + half;
    g.fillRect(hx - half, top, half * 2, bottom - top);
    g.strokeStyle = "#7d3d2a";
    g.lineWidth = 1.5;
    g.strokeRect(hx - half, top, half * 2, bottom - top);
    g.fillStyle = "#7d3d2a";
    for (const y of [handle.joints.top, handle.joints.bottom]) {
      g.beginPath();
      g.arc(hx, f.py(-y), Math.max(3, handle.tubeRadius * s * 0.8), 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
  // clay pieces on the wall (outlines only)
  g.lineWidth = 1;
  g.strokeStyle = "#30231fb0";
  for (const p of design.layers || []) {
    if (p.surface === "handle") continue;
    const pts = coords(p),
      cx = pts.reduce((a, q) => a + q[0], 0) / pts.length,
      shift = f.px(cx) - (wrapX(cx, f.C) + f.C / 2) * s;
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const u = (wrapX(x, f.C) + f.C / 2) * s + shift,
        v = f.py(y);
      i ? g.lineTo(u, v) : g.moveTo(u, v);
    });
    g.closePath();
    g.stroke();
  }
  // guides
  const line = (x, color, dash, label, align) => {
    const u = f.px(x);
    g.save();
    g.strokeStyle = color;
    g.setLineDash(dash);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(u, rimY - 4);
    g.lineTo(u, footY);
    g.stroke();
    g.restore();
    g.fillStyle = color;
    g.font = "600 12px system-ui, sans-serif";
    g.textAlign = align ?? (u < 40 ? "left" : u > W - 40 ? "right" : "center");
    g.fillText(label, u, 14);
  };
  line(0, "#472f65", [6, 4], "Front centre");
  const together = Math.abs(wrapX(surface.seamX - surface.handleX, f.C)) < 12;
  if (handle) line(surface.handleX, "#7d3d2a", [2, 3], "Handle ", together ? "right" : undefined);
  line(surface.seamX, "#c0392b", [], " Seam", together ? "left" : undefined);
  g.fillStyle = "#79574e";
  g.font = "11px system-ui, sans-serif";
  g.textAlign = "left";
  g.fillText(Math.round(f.C) + " mm round", 4, f.H - 6 > footY ? f.H - 6 : footY - 4);
  // selected picture outline
  if (selected) {
    g.save();
    g.strokeStyle = "#7959b4";
    g.lineWidth = 2;
    g.setLineDash([5, 3]);
    for (const dx of [-W, 0, W]) {
      g.save();
      g.translate(f.px(selected.x) + dx, f.py(selected.y));
      g.rotate((selected.rotation * Math.PI) / 180);
      g.strokeRect(
        (-selected.width * s) / 2,
        (-selected.height * s) / 2,
        selected.width * s,
        selected.height * s,
      );
      g.restore();
    }
    g.restore();
  }
}

let pattern = null;
function hatch(g) {
  if (pattern) return pattern;
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const q = c.getContext("2d");
  q.fillStyle = "#ffffff55";
  q.fillRect(0, 0, 8, 8);
  q.strokeStyle = "#7d3d2a88";
  q.lineWidth = 1.5;
  q.beginPath();
  q.moveTo(0, 8);
  q.lineTo(8, 0);
  q.stroke();
  pattern = g.createPattern(c, "repeat");
  return pattern;
}

/**
 * Pointer and keyboard handling. Dragging a picture moves it (wrapping round the mug); arrow keys
 * nudge the selected picture by 1 mm (5 mm with Shift).
 */
export function installWrapView(canvas, { surface, pick, selected, moved, done }) {
  let drag = null;
  const point = (e) => {
    const r = canvas.getBoundingClientRect(),
      f = layout(canvas, surface());
    return f.toDesign(
      ((e.clientX - r.left) / r.width) * canvas.width,
      ((e.clientY - r.top) / r.height) * canvas.height,
    );
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || drag) return;
    const [x, y] = point(e),
      a = pick(x, y);
    if (!a) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, a, x0: x, y0: y, ax: a.x, ay: a.y, moved: false };
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const [x, y] = point(e),
      C = surface().circumference;
    drag.a.x = Math.round(wrapX(drag.ax + x - drag.x0, C) * 2) / 2;
    drag.a.y = Math.round((drag.ay + y - drag.y0) * 2) / 2;
    drag.moved = true;
    moved();
  });
  const end = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.moved) {
      if (e.type === "pointercancel") {
        drag.a.x = drag.ax;
        drag.a.y = drag.ay;
        moved();
      } else done("Picture moved");
    }
    drag = null;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("keydown", (e) => {
    const a = selected();
    const step = e.shiftKey ? 5 : 1,
      d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!a || !d) return;
    a.x = wrapX(a.x + d[0], surface().circumference);
    a.y += d[1];
    moved();
    done("Picture nudged");
    e.preventDefault();
  });
}
