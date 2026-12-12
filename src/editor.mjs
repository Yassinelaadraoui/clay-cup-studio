// Editor panels: piece list and controls, mug size, tabs, and the Sketch (trace) tab.
import { app } from "./app.mjs";
import { $, clamp, notice, txt } from "./util.mjs";
import { piece, shapes } from "./shapes.mjs";
import { LIMITS } from "./draft.mjs";
import { redraw, render, camera, highlight, previewHint } from "./scene.mjs";
import { persist } from "./drafts.mjs";
import { syncArt } from "./artwork.mjs";
import { addToTray, paintClay, syncClay } from "./workbench.mjs";
import { fitOnBoard } from "./tray.mjs";

let stroke = [],
  photo = null,
  drawing = false;

export function syncMount(p) {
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
    const p = app.state.layers[app.selected];
    if (!p) return;
    p[k] = ["lean", "turn"].includes(k) ? Number($(k).value) : $(k).value;
    syncMount(p);
    redraw();
    persist();
  };
export function controlsFor(p) {
  syncMount(p);
  $("x").disabled = $("y").disabled = p.surface === "handle";
  $("x").min = -Math.ceil((Math.PI * app.state.diameter) / 2);
  $("x").max = Math.ceil((Math.PI * app.state.diameter) / 2);
  $("y").min = -Math.max(Math.ceil(app.state.height / 2), Math.abs(p.y));
  $("y").max = -Number($("y").min);
  $("x").value = p.x;
  $("y").value = p.y;
  labels(p);
}
$("front").onclick = () => camera(0);
$("side").onclick = () => camera(0.58);
$("back").onclick = () => camera(Math.PI);
export function sync() {
  $("name").value = app.state.name;
  $("preview-name").textContent = app.state.name;
  $("diameter").value = app.state.diameter;
  $("height").value = app.state.height;
  $("glaze").value = app.state.glaze;
  const list = $("layers");
  list.replaceChildren();
  if (!app.state.layers.length) list.append(txt("small", "No pieces yet. Add a shape or trace a sketch."));
  app.state.layers.forEach((p, i) => {
    const b = txt("button", p.name);
    b.setAttribute("aria-pressed", String(i === app.selected));
    const c = document.createElement("span");
    c.className = "swatch";
    c.style.backgroundColor = p.color;
    b.prepend(c);
    b.onclick = () => {
      app.selected = i;
      app.previewPicked = true;
      sync();
      highlight();
      render();
      previewHint();
    };
    list.append(b);
  });
  const p = app.state.layers[app.selected];
  $("layer-controls").hidden = !p;
  if (p) {
    $("selected-name").textContent = p.name;
    for (const k of ["color", "depth", "scale", "x", "y"]) $(k).value = p[k];
    controlsFor(p);
  }
  syncArt();
  guide();
  syncClay();
}
export function labels(p) {
  for (const k of ["depth", "scale", "x", "y"])
    $(k + "-out").textContent = p[k] + (k === "scale" ? "%" : " mm");
}
export function changed(msg) {
  sync();
  redraw();
  persist(msg);
}
$("name").oninput = () => {
  app.state.name = $("name").value;
  $("preview-name").textContent = app.state.name;
  persist();
};
for (const [id, min, max] of [
  ["diameter", ...LIMITS.diameter],
  ["height", ...LIMITS.height],
])
  $(id).onchange = () => {
    app.state[id] = clamp(Number($(id).value) || app.state[id], min, max);
    changed();
  };
$("glaze").oninput = () => {
  app.state.glaze = $("glaze").value;
  redraw();
  persist();
};
for (const k of ["color", "depth", "scale", "x", "y"])
  $(k).oninput = () => {
    const p = app.state.layers[app.selected];
    if (!p) return;
    p[k] = k === "color" ? $(k).value : Number($(k).value);
    labels(p);
    if (k === "color") {
      const c = $("layers").children[app.selected]?.firstChild;
      if (c) c.style.backgroundColor = p.color;
    }
    redraw();
    persist();
  };
$("remove").onclick = () => {
  const p = app.state.layers[app.selected];
  if (!p || !confirm("Remove “" + p.name + "” from the mug? You can undo this.")) return;
  app.state.layers.splice(app.selected, 1);
  app.selected = Math.max(0, app.selected - 1);
  changed();
};
export function add(p) {
  if (app.state.layers.length >= LIMITS.layers) {
    notice("This mug already has 36 pieces. Remove one before adding another.");
    return false;
  }
  app.state.layers.push(p);
  app.selected = app.state.layers.length - 1;
  changed("Piece added · saved on this device");
  return true;
}
$("add").onclick = () => {
  const k = $("shape").value;
  add(piece($("shape").selectedOptions[0].text, "#ffc66c", 2, shapes[k], 0, 0));
};
const PANELS = ["pieces", "clay", "sketch", "guide"];
export function tab(name) {
  app.selectedTab = name;
  for (const id of PANELS) $(id).hidden = id !== name;
  // Sketch tracing lives under the Sculpt clay step.
  const step = name === "sketch" ? "clay" : name;
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === step)));
  if (name === "sketch") paintTrace();
  if (name === "clay") paintClay();
  if (name === "guide") guide();
}
$("to-sketch").onclick = () => tab("sketch");
$("to-clay").onclick = () => tab("clay");
document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
const canvas = $("trace"),
  ctx = canvas.getContext("2d");
export function paintTrace() {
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
  $("trace-add").disabled = $("trace-tray").disabled = drawing || stroke.length < 3;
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
    notice("Choose a sketch under 14 MB.");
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
    notice("Could not read this image.");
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
    notice("Draw a wider closed outline.");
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
$("trace-tray").onclick = () => {
  if (stroke.length < 3) return;
  const name = $("trace-name").value.trim() || "Traced piece";
  if (addToTray(fitOnBoard(stroke, 40), name, "#efacb5", 2)) {
    stroke = [];
    paintTrace();
    $("trace-name").value = "";
    tab("clay");
  }
};
export function stepText(p) {
  return (
    p.name +
    (p.surface === "handle" ? " · handle" : "") +
    (p.mount === "point"
      ? " · contact: " +
        (p.pin === "picked" && p.pinAt
          ? "picked spot " + p.pinAt.map((n) => Math.round(n)).join(", ") + " mm from the middle"
          : p.pin || "center") +
        " · tilt " +
        (p.lean ?? 45) +
        "° · turn " +
        (p.turn ?? 0) +
        "°"
      : "") +
    " · " +
    p.depth +
    " mm relief" +
    ((p.base || 0) > 0 ? " · layered on top" : "")
  );
}
export function guide() {
  const target = $("steps");
  target.replaceChildren(
    txt(
      "p",
      app.state.diameter +
        " mm diameter × " +
        app.state.height +
        " mm tall. Dry-fit the paper shapes before making the decorative pieces.",
    ),
  );
  const ol = document.createElement("ol");
  app.state.layers.forEach((p) => ol.append(txt("li", stepText(p))));
  if (app.state.art?.some((l) => !l.hidden))
    target.append(
      txt(
        "p",
        "Printed artwork: print the artwork strips from the guide (actual size where the guide says so). Make the raised pieces using the cutouts.",
      ),
    );
  target.append(ol);
  if (!app.state.layers.length) target.append(txt("p", "Add at least one piece to make cutout templates."));
}

// Keyboard on the 3D view: arrows nudge the selected piece (Shift = 5 mm), Delete removes it.
$("stage").addEventListener("keydown", (e) => {
  const p = app.state.layers[app.selected];
  if (!p) return;
  const step = e.shiftKey ? 5 : 1,
    move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (move && p.surface !== "handle") {
    p.x += move[0];
    p.y += move[1];
    app.previewPicked = true;
    controlsFor(p);
    redraw();
    persist("Piece nudged · saved on this device");
    e.preventDefault();
  } else if (e.key === "Delete" || e.key === "Backspace") {
    $("remove").click();
    e.preventDefault();
  }
});
