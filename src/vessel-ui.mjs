// Mug shape library and handle controls. Silhouettes are drawn from the same surface model as the
// 3D mug, so what the card shows is what you get.
import { app } from "./app.mjs";
import { $, clamp, svg } from "./util.mjs";
import { createSurface, VESSEL_KINDS, VESSEL_PRESETS } from "./vessel.mjs";
import { LIMITS } from "./draft.mjs";
import { fitHeight } from "./layers.mjs";
import { changed } from "./editor.mjs";

/** SVG silhouette (side view, handle on the right) of a design's vessel. */
export function silhouette(design, size = 64) {
  const s = createSurface(design),
    el = svg("svg", { viewBox: "-75 -80 160 160", width: size, height: size, "aria-hidden": "true" });
  const right = [],
    left = [];
  for (let i = 0; i <= 24; i++) {
    const y = s.bottom + ((s.top - s.bottom) * i) / 24;
    right.push([s.radiusAt(y), -y]);
    left.unshift([-s.radiusAt(y), -y]);
  }
  svg(
    "path",
    {
      d: "M" + [...right, ...left].map((p) => p.map((v) => v.toFixed(1)).join(" ")).join(" L") + " Z",
      class: "body",
    },
    el,
  );
  if (s.handle) {
    const pts = s.handle.curve.getPoints(30);
    svg(
      "path",
      {
        d: "M" + pts.map((p) => p.x.toFixed(1) + " " + (-p.y).toFixed(1)).join(" L"),
        class: "handle",
        "stroke-width": s.handle.tubeRadius * 1.6,
      },
      el,
    );
  }
  return el;
}

const library = $("vessel-library");
for (const kind of VESSEL_KINDS) {
  const preset = VESSEL_PRESETS[kind],
    b = document.createElement("button");
  b.dataset.vessel = kind;
  b.setAttribute("aria-pressed", "false");
  b.append(silhouette({ vessel: kind, ...preset }), document.createTextNode(preset.label));
  b.onclick = () => chooseVessel(kind);
  library.append(b);
}

/** Switch to a vessel from the library with its starting dimensions. Artwork that fills the wrap is refitted. */
export function chooseVessel(kind) {
  const { diameter, height, foot, belly, wall, label } = VESSEL_PRESETS[kind];
  Object.assign(app.state, { vessel: kind, diameter, height, foot, belly, wall });
  const s = createSurface(app.state);
  for (const a of app.state.art || []) if (a.fill === "wrap") fitHeight(a, s.printBand);
  changed(label + " · undo goes back");
}

for (const [id, range] of [
  ["foot", LIMITS.foot],
  ["belly", LIMITS.belly],
  ["wall", LIMITS.wall],
])
  $(id).onchange = () => {
    const v = Number($(id).value);
    if (Number.isFinite(v)) app.state[id] = clamp(v, ...range);
    changed();
  };

document.querySelectorAll("[data-handle]").forEach(
  (b) =>
    (b.onclick = () => {
      app.state.handle = b.dataset.handle;
      changed(b.dataset.handle === "none" ? "Handle removed" : b.textContent + " handle");
    }),
);

export function syncVessel() {
  const d = app.state,
    kind = d.vessel || "straight",
    straight = kind === "straight",
    s = createSurface(d);
  library
    .querySelectorAll("[data-vessel]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vessel === kind)));
  document
    .querySelectorAll("[data-handle]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.handle === (d.handle || "loop"))));
  $("foot").value = straight ? d.diameter : d.foot;
  $("belly").value = straight ? 0 : d.belly;
  $("foot").disabled = $("belly").disabled = straight;
  $("wall").value = d.wall ?? 4.3;
  const u = s.unroll();
  $("vessel-note").textContent =
    VESSEL_PRESETS[kind].label +
    " · " +
    Math.round(s.circumference) +
    " mm round at mid-height · " +
    (u.exact
      ? u.bands[0].shape === "rect"
        ? "the print unrolls to a true-size rectangle."
        : "the print unrolls exactly to a curved arc."
      : "the curved wall does not unroll flat: print strips are cut in " +
        u.bands.length +
        " bands and are a placement reference (up to " +
        u.error.toFixed(1) +
        " mm off).") +
    (straight ? " Choose another shape to change the foot or belly." : "");
}
