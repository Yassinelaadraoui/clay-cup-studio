// The paper worktable guide: build plan, notes, reference views, placement map, artwork strips
// and clay cutouts. Paper maths lives in printlayout.mjs (pure, unit-tested); this module draws.
//
// Contract with the rest of the app:
//   - geometry comes from the shared surface (vessel.mjs): print band, radius, handle curve, unroll
//   - printed artwork comes from scene.buildWrap(): one canvas over the whole band, left edge = seam
//   - settings live in design.guide = {paper:"a4"|"letter", notes} (see draft.mjs normalizeGuide)
import * as T from "three";
import { app } from "./app.mjs";
import { $, clamp, notice, svg, txt } from "./util.mjs";
import { pinPoint } from "./geometry.mjs";
import { createSurface } from "./vessel.mjs";
import * as scene from "./scene.mjs";
import { stepText } from "./editor.mjs";
import { persist } from "./drafts.mjs";
import {
  MARK_SPACE,
  PAGE_MARGIN,
  PAPER,
  cutoutBox,
  developBand,
  isPale,
  paperFor,
  sectorPoint,
  splitBand,
  stripOutline,
} from "./printlayout.mjs";

const INK = "#2a2523";
const mm = (n) => Number(n.toFixed(1));
const el = (tag, cls, ...kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};
const guideSettings = () => ({ paper: "a4", notes: "", ...(app.state.guide || {}) });

/** True if the design has any visible printed artwork (old single decal or new artwork layers). */
export function hasArtwork(d = app.state) {
  if (Array.isArray(d.art)) return d.art.some((l) => !l.hidden);
  return !!d.decal;
}
/** The design-x position (mm) of the wrap seam. Defaults to the handle side, as in version 1. */
function seamX(surface) {
  return typeof app.state.seam === "number" ? app.state.seam : surface.circumference / 4;
}
/** Fraction 0..1 across the printed band (left edge = seam) for a design x position. */
function uOf(x, surface) {
  return ((((x - seamX(surface)) / surface.circumference) % 1) + 1) % 1;
}
/** Canvas of the printed band (left edge = seam), or null when there is nothing to print as strips. */
function bandImage() {
  if (Array.isArray(app.state.art)) return scene.buildWrap(app.state)?.image ?? null;
  if (app.state.decal?.wrap) return scene.buildWrap(app.state.decal)?.image ?? null;
  return null;
}

function printCanvas(width, height, perMm) {
  const c = document.createElement("canvas"),
    density = perMm ?? Math.min(12, 2300 / Math.max(width, height, 1));
  c.width = Math.max(1, Math.round(width * density));
  c.height = Math.max(1, Math.round(height * density));
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(c.width / width, 0, 0, c.height / height, 0, 0);
  return { c, g };
}
function paperImage(parent, src, w, h, label) {
  const img = document.createElement("img");
  img.className = "paper-art";
  img.alt = label;
  img.loading = "eager";
  img.decoding = "sync";
  img.style.width = w + "mm";
  img.style.height = h + "mm";
  img.src = src;
  parent.append(img);
  return img;
}
function swatch(color, parent) {
  const s = svg("svg", { width: "5mm", height: "5mm", viewBox: "0 0 5 5", class: "swatch-print" }, parent);
  svg("rect", { x: 0.3, y: 0.3, width: 4.4, height: 4.4, fill: color, stroke: INK, "stroke-width": 0.3 }, s);
  return s;
}
function section(paper, title, cls = "plan") {
  const s = el("section", cls);
  if (title) s.append(txt("h2", title));
  paper.append(s);
  return s;
}

// ---------- cover: instructions, calibration and dimensions ----------
function calibration(parent) {
  const box = el("div", "calibration");
  const line = svg(
    "svg",
    { width: "60mm", height: "9mm", viewBox: "0 0 60 9", "data-mm": "50", "aria-label": "50 mm line" },
    box,
  );
  for (let i = 0; i <= 5; i++)
    svg(
      "rect",
      { x: 5 + i * 10 - 0.15, y: i % 5 ? 2.4 : 0.6, width: 0.3, height: i % 5 ? 3.6 : 7.6, fill: INK },
      line,
    );
  // Drawn last, over the ticks: the 50 mm line is the only pure-black long line on the page and the
  // PDF test measures it.
  svg("rect", { x: 5, y: 3.6, width: 50, height: 0.6, fill: "#000" }, line);
  box.append(
    txt("strong", "Calibration: this line must measure exactly 50 mm."),
    txt("span", " If it does not, the printer scaled the page: reprint at 100%."),
  );
  parent.append(box);
}
function cover(paper, surface, dev, settings) {
  const p = paperFor(settings.paper);
  paper.append(txt("h1", app.state.name || "Clay mug"), txt("p", "Worktable guide · Clay Cup Studio"));
  const how = el("div", "print-howto");
  how.append(
    txt("strong", "Before you cut anything"),
    el(
      "ol",
      "",
      txt(
        "li",
        "Paper: " +
          p.label +
          " (" +
          p.width +
          " × " +
          p.height +
          " mm), portrait. Change it in Make › Print settings if your printer uses the other size.",
      ),
      txt(
        "li",
        "Scale: Actual size / 100%. Turn off “Fit to page” or “Shrink to fit”. Background graphics may be on or off.",
      ),
      txt("li", "Measure the calibration line below with a ruler before you use any template."),
    ),
  );
  paper.append(how);
  calibration(paper);
  const dims = el("table", "dims"),
    row = (k, v) => dims.append(el("tr", "", txt("th", k), txt("td", v)));
  const rTop = surface.radiusAt(surface.top),
    rFoot = surface.radiusAt(surface.bottom);
  row("Vessel", (app.state.vessel || surface.kind || "straight") + " mug");
  row("Height", mm(surface.height) + " mm");
  row("Rim diameter", mm(rTop * 2) + " mm");
  if (Math.abs(rTop - rFoot) > 0.05) row("Foot diameter", mm(rFoot * 2) + " mm");
  if (typeof app.state.wall === "number") row("Wall", app.state.wall + " mm");
  row(
    "Printed band",
    mm(dev.height) +
      " mm tall, " +
      mm(surface.printBand.top < surface.top ? surface.top - surface.printBand.top : 0) +
      " mm clear below the rim",
  );
  row(
    "Wrap length",
    dev.kind === "sector"
      ? mm(2 * Math.PI * dev.rTop) +
          " mm at the top edge, " +
          mm(2 * Math.PI * dev.rBottom) +
          " mm at the bottom"
      : mm(dev.width) + " mm round",
  );
  row("Handle", surface.handle ? app.state.handle || "loop" : "none");
  row("Clay pieces", String(app.state.layers.length));
  paper.append(dims);
  if (!dev.exact)
    paper.append(
      txt(
        "p",
        "This mug's wall curves, so a flat paper strip cannot match it exactly. Strips in this guide are a placement reference; trim them on the mug.",
      ),
    );
}

// ---------- numbered build plan ----------
function buildPlan(paper, surface, dev, art, strips) {
  const s = section(paper, "Build plan");
  const ol = el("ol", "build-steps"),
    step = (t) => ol.append(txt("li", t));
  step("Print this guide at 100% and check the 50 mm calibration line on the first page.");
  step(
    "Compare your mug with the dimensions above. If it differs by more than a few millimetres, change the mug in the studio and print again.",
  );
  if (art) {
    step(
      "Cut out the " +
        strips +
        " artwork strip" +
        (strips > 1 ? "s" : "") +
        " along the solid outline (the corner marks show where the outline ends).",
    );
    step(
      strips > 1
        ? "Join the strips edge to edge by matching letters (A to A, B to B…), without overlap. Strip 1 starts at the seam by the handle."
        : "Wrap the strip round the mug: its two A edges meet at the seam by the handle.",
    );
    step(
      dev.exact
        ? "Dry-fit the artwork on the mug, then apply it with the transfer method you normally use."
        : "Dry-fit the strips on the curved wall and trim where they overlap, then apply them with your usual transfer method.",
    );
  }
  app.state.layers.forEach((p, i) => {
    const where = p.surface === "handle" ? "on the handle" : "on the wall (see the placement map)";
    step(
      "Clay piece " +
        (i + 1) +
        ", " +
        p.name +
        ": roll clay to " +
        p.depth +
        " mm, cut it from cutout " +
        (i + 1) +
        ", and attach it " +
        where +
        (p.mount === "point"
          ? " by its single contact point (marked ✕ on the cutout), tilted " +
            (p.lean ?? 45) +
            "° outward and turned " +
            (p.turn ?? 0) +
            "°."
          : ", flat against the surface."),
    );
  });
  if (!app.state.layers.length) step("No clay pieces yet: add them in Sculpt clay to get cutouts.");
  step("Compare the result with the reference views before the piece dries.");
  s.append(ol);
  s.append(
    txt(
      "p",
      "This is a planning aid. Clay bodies, glazes, transfers and firing vary: follow your material supplier's instructions. Nothing here confirms food safety, firing compatibility or joint strength.",
    ),
  );
}

// ---------- materials and colour notes ----------
function materials(paper, settings) {
  const s = section(paper, "Materials and colour notes");
  const ul = el("ul", "materials");
  const item = (color, label) => {
    const li = el("li");
    swatch(color, li);
    li.append(txt("span", " " + label + " · " + color));
    ul.append(li);
  };
  item(app.state.glaze, "Mug glaze");
  const byColor = new Map();
  app.state.layers.forEach((p, i) => {
    const list = byColor.get(p.color) || [];
    list.push(i + 1 + ". " + p.name);
    byColor.set(p.color, list);
  });
  for (const [color, names] of byColor) item(color, "Clay: " + names.join(", "));
  s.append(ul);
  const handle = app.state.handleStyle ?? app.state.decal?.handleStyle;
  if (handle === "art")
    s.append(
      txt(
        "p",
        "Handle finish: artwork. This shows in the 3D preview only; the strips here cover the body, not the curved handle.",
      ),
    );
  s.append(txt("h3", "Your notes"));
  if (settings.notes.trim()) {
    const n = txt("p", settings.notes);
    n.className = "notes";
    s.append(n);
  } else {
    s.append(txt("p", "Add clay body, underglaze and transfer notes in Make › Print settings."));
    for (let i = 0; i < 3; i++) s.append(el("div", "write-line"));
  }
}

// ---------- front / side / back reference views (orthographic, to scale) ----------
function renderViews() {
  const mug = scene.mugGroup?.();
  if (!mug) return null;
  let r;
  try {
    r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
  } catch {
    return null;
  }
  const px = 720,
    made = [];
  try {
    r.setPixelRatio(1);
    r.setSize(px, px, false);
    r.outputColorSpace = T.SRGBColorSpace;
    r.setClearColor("#ffffff", 1);
    const sc = new T.Scene();
    sc.add(new T.HemisphereLight("#ffffff", "#c9c2c9", 2.4));
    const sun = new T.DirectionalLight("#ffffff", 1.6);
    sun.position.set(-1, 1.4, 1.6);
    sc.add(sun);
    const group = new T.Group();
    for (const node of mug.children) {
      if (!node.isMesh || node.userData.role === "pedestal") continue;
      const copy = node.clone();
      copy.material = node.material.clone();
      copy.material.emissive?.setHex(0);
      made.push(copy.material);
      group.add(copy);
    }
    sc.add(group);
    const box = new T.Box3().setFromObject(group),
      size = box.getSize(new T.Vector3()),
      centre = box.getCenter(new T.Vector3()),
      extent = Math.max(size.x, size.y, size.z) * 1.06;
    const cam = new T.OrthographicCamera(-extent / 2, extent / 2, extent / 2, -extent / 2, 1, 4000);
    const views = [];
    for (const [name, dir] of [
      ["Front", [0, 0, 1]],
      ["Handle side", [1, 0, 0]],
      ["Back", [0, 0, -1]],
      ["Opposite side", [-1, 0, 0]],
    ]) {
      cam.position.copy(centre).add(new T.Vector3(...dir).multiplyScalar(1200));
      cam.up.set(0, 1, 0);
      cam.lookAt(centre);
      sun.position.copy(cam.position).add(new T.Vector3(-300, 500, 0));
      r.render(sc, cam);
      views.push({ name, src: r.domElement.toDataURL("image/png") });
    }
    return { extent, views };
  } catch {
    return null;
  } finally {
    made.forEach((m) => m.dispose());
    r.dispose();
    r.forceContextLoss?.();
  }
}
function references(paper) {
  const shots = renderViews();
  const s = section(paper, "Reference views");
  if (!shots) {
    s.append(
      txt("p", "Reference views need the 3D preview (WebGL), which is not available in this browser."),
    );
    return;
  }
  const ratio = shots.extent / 2 <= 84 ? 2 : 3,
    size = shots.extent / ratio;
  s.append(
    txt(
      "p",
      "Drawn to scale 1:" +
        ratio +
        " (1 mm on paper = " +
        ratio +
        " mm on the mug), seen straight on. The scale bar is 20 mm on the mug.",
    ),
  );
  const grid = el("div", "views");
  for (const v of shots.views) {
    const fig = el("figure", "view");
    paperImage(fig, v.src, size, size, v.name + " view");
    fig.append(txt("figcaption", v.name));
    grid.append(fig);
  }
  s.append(grid);
  const bar = svg(
    "svg",
    { width: 20 / ratio + 4 + "mm", height: "4mm", viewBox: `0 0 ${20 / ratio + 4} 4` },
    s,
  );
  svg("rect", { x: 2, y: 1.6, width: 20 / ratio, height: 0.6, fill: INK }, bar);
}

// ---------- placement map ----------
function placementMap(paper, surface, dev, art) {
  const s = section(paper, "Placement map");
  const W = surface.circumference,
    top = -surface.top,
    H = surface.height,
    band = { top: -surface.printBand.top, bottom: -surface.printBand.bottom };
  const shown = Math.min(180, W),
    ratio = W / shown;
  s.append(
    txt(
      "p",
      "The whole wall unrolled, starting at the seam by the handle. Scaled to fit: about 1:" +
        ratio.toFixed(1) +
        ", not actual size. Numbers match the clay cutouts.",
    ),
  );
  const view = svg(
    "svg",
    {
      width: shown + "mm",
      height: H / ratio + 8 + "mm",
      viewBox: [0, top - 8 * ratio, W, H + 8 * ratio].join(" "),
      class: "placement",
    },
    s,
  );
  const clip = svg("clipPath", { id: "map-clip" }, svg("defs", {}, view));
  svg("rect", { x: 0, y: top, width: W, height: H }, clip);
  svg("rect", { x: 0, y: top, width: W, height: H, fill: app.state.glaze }, view);
  const inner = svg("g", { "clip-path": "url(#map-clip)" }, view);
  const image = art ? bandImage() : null;
  if (image)
    svg(
      "image",
      {
        href: image.toDataURL("image/jpeg", 0.85),
        x: 0,
        y: band.top,
        width: W,
        height: band.bottom - band.top,
        preserveAspectRatio: "none",
      },
      inner,
    );
  // protected margins above and below the printed band
  for (const [y0, y1] of [
    [top, band.top],
    [band.bottom, top + H],
  ])
    if (y1 - y0 > 0.2)
      svg("rect", { x: 0, y: y0, width: W, height: y1 - y0, fill: "#ffffff", opacity: 0.55 }, inner);
  const font = 3.2 * ratio;
  const vline = (x, label, dash) => {
    svg(
      "line",
      {
        x1: x,
        x2: x,
        y1: top,
        y2: top + H,
        stroke: INK,
        "stroke-width": 0.35 * ratio,
        "stroke-dasharray": dash ? `${2 * ratio} ${1.5 * ratio}` : "none",
      },
      view,
    );
    svg(
      "text",
      { x, y: top - 2 * ratio, "font-size": font, "text-anchor": "middle", fill: INK },
      view,
    ).textContent = label;
  };
  vline(uOf(0, surface) * W, "front centre", true);
  vline(uOf(surface.circumference / 2, surface) * W, "back", true);
  const handleX = uOf(surface.circumference / 4, surface) * W;
  if (surface.handle && Math.abs(handleX) > 0.5 && Math.abs(handleX - W) > 0.5)
    vline(handleX, "handle", false);
  svg("text", { x: 1 * ratio, y: top - 2 * ratio, "font-size": font, fill: INK }, view).textContent =
    "seam" + (surface.handle && Math.abs(handleX) <= 0.5 ? " · handle" : "");
  app.state.layers.forEach((p, i) => {
    if (p.surface === "handle") return;
    const cx = uOf(p.x, surface) * W;
    for (const off of [-W, 0, W]) {
      const x = cx + off;
      if (p.mount === "point") {
        svg(
          "circle",
          { cx: x, cy: p.y, r: 2.2 * ratio, fill: p.color, stroke: INK, "stroke-width": 0.3 * ratio },
          inner,
        );
      } else {
        const pts = p.points.map(([px, py]) => [x + (px * p.scale) / 100, p.y + (py * p.scale) / 100]);
        svg(
          "polygon",
          {
            points: pts.map((q) => q.join(",")).join(" "),
            fill: p.color,
            stroke: INK,
            "stroke-width": 0.3 * ratio,
          },
          inner,
        );
      }
      svg(
        "text",
        {
          x,
          y: p.y + font * 0.35,
          "font-size": font,
          "font-weight": 700,
          "text-anchor": "middle",
          fill: "#fff",
          stroke: INK,
          "stroke-width": 0.25 * ratio,
        },
        inner,
      ).textContent = String(i + 1);
    }
  });
  svg(
    "rect",
    { x: 0, y: top, width: W, height: H, fill: "none", stroke: INK, "stroke-width": 0.4 * ratio },
    view,
  );
  s.append(
    txt(
      "p",
      "Pale bands above and below the artwork are the protected margins near the rim and foot. Dots mark pieces attached by one contact point.",
    ),
  );
  const handleParts = app.state.layers.map((p, i) => [p, i]).filter(([p]) => p.surface === "handle");
  if (handleParts.length && surface.handle) handleMap(s, surface, handleParts);
}
function handleMap(s, surface, parts) {
  s.append(txt("h3", "Handle pieces"));
  const curve = surface.handle.curve,
    pts = curve.getPoints(40),
    xs = pts.map((p) => p.x),
    ys = pts.map((p) => -p.y);
  const r = surface.handle.tubeRadius + 3,
    x0 = Math.min(...xs) - r,
    y0 = Math.min(...ys) - r,
    w = Math.max(...xs) + r - x0,
    h = Math.max(...ys) + r - y0;
  const map = svg(
    "svg",
    { width: w * 0.6 + "mm", height: h * 0.6 + "mm", viewBox: [x0, y0, w, h].join(" ") },
    s,
  );
  svg(
    "polyline",
    {
      points: pts.map((p) => p.x + "," + -p.y).join(" "),
      fill: "none",
      stroke: app.state.glaze,
      "stroke-width": surface.handle.tubeRadius * 2,
      "stroke-linecap": "round",
    },
    map,
  );
  svg(
    "polyline",
    { points: pts.map((p) => p.x + "," + -p.y).join(" "), fill: "none", stroke: INK, "stroke-width": 0.4 },
    map,
  );
  for (const [p, i] of parts) {
    const q = curve.getPoint(clamp(p.handleT ?? 0.5, 0, 1));
    svg("circle", { cx: q.x, cy: -q.y, r: 3, fill: p.color, stroke: INK, "stroke-width": 0.4 }, map);
    svg(
      "text",
      { x: q.x, y: -q.y + 1.2, "font-size": 3.4, "text-anchor": "middle", fill: INK },
      map,
    ).textContent = String(i + 1);
    s.append(
      txt(
        "p",
        i +
          1 +
          ". " +
          p.name +
          " · " +
          Math.round(clamp(p.handleT ?? 0.5, 0, 1) * 100) +
          "% of the way from the upper to the lower handle joint, on the " +
          (Math.cos(p.handleAngle ?? 0) >= 0 ? "front-facing" : "back-facing") +
          " side.",
      ),
    );
  }
  s.append(txt("p", "Side view of the handle, scale about 1:1.7."));
}

// ---------- artwork strips ----------
const edgeLetter = (i, n) => String.fromCharCode(65 + (((i % n) + n) % n));
function stripPixels(strip, image) {
  const density = Math.min(12, 2300 / Math.max(strip.width, strip.height, 1));
  const { c, g } = printCanvas(strip.width, strip.height, density);
  const sx = strip.u0 * image.width,
    sw = (strip.u1 - strip.u0) * image.width;
  if (strip.shape !== "sector") {
    g.drawImage(image, sx, 0, sw, image.height, 0, 0, strip.width, strip.height);
    return c;
  }
  // Annular sector: draw the band in thin radial slices so the artwork follows the true transfer shape.
  g.fillStyle = "#fff";
  const ro = Math.max(strip.rhoTop, strip.rhoBottom),
    slices = clamp(Math.ceil(strip.angle * ro * 2), 24, 900),
    step = strip.angle / slices,
    widthAt = step * ro * 1.15;
  g.save();
  const path = new Path2D();
  stripOutline(strip).forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  g.clip(path);
  const wider = strip.rhoTop >= strip.rhoBottom,
    apex = wider ? [strip.width / 2, ro] : [strip.width / 2, sectorPoint(strip, 0.5, 0)[1] - strip.rhoTop];
  for (let k = 0; k < slices; k++) {
    const a = -strip.angle / 2 + (k + 0.5) * step,
      src = sx + ((k + 0.5) / slices) * sw;
    g.save();
    g.translate(apex[0], apex[1]);
    if (wider) {
      g.rotate(a);
      g.drawImage(
        image,
        src - sw / slices / 2,
        0,
        sw / slices,
        image.height,
        -widthAt / 2,
        -strip.rhoTop,
        widthAt,
        strip.rhoTop - strip.rhoBottom,
      );
    } else {
      g.rotate(-a);
      g.drawImage(
        image,
        src - sw / slices / 2,
        0,
        sw / slices,
        image.height,
        -widthAt / 2,
        strip.rhoTop,
        widthAt,
        strip.rhoBottom - strip.rhoTop,
      );
    }
    g.restore();
  }
  g.restore();
  return c;
}
function stripFigure(parent, strip, canvas) {
  const M = MARK_SPACE,
    W = strip.width + 2 * M,
    H = strip.height + 2 * M,
    n = strip.count;
  const fig = el("div", "strip-fig");
  fig.style.width = W + "mm";
  fig.style.height = H + "mm";
  const img = paperImage(
    fig,
    canvas.toDataURL("image/png"),
    strip.width,
    strip.height,
    "Artwork strip " + (strip.index + 1),
  );
  img.style.left = M + "mm";
  img.style.top = M + "mm";
  const over = svg(
    "svg",
    { width: W + "mm", height: H + "mm", viewBox: `0 0 ${W} ${H}`, class: "marks" },
    fig,
  );
  const outline = stripOutline(strip).map(([x, y]) => [x + M, y + M]);
  svg(
    "polygon",
    {
      points: outline.map((q) => q.map(mm).join(",")).join(" "),
      fill: "none",
      stroke: "#333",
      "stroke-width": 0.3,
    },
    over,
  );
  // trim (crop) marks at the bounding box corners, in the gutter so they never print on the art
  const cm = (x1, y1, x2, y2) => svg("line", { x1, y1, x2, y2, stroke: INK, "stroke-width": 0.25 }, over);
  for (const [x, sx] of [
    [M, -1],
    [M + strip.width, 1],
  ])
    for (const [y, sy] of [
      [M, -1],
      [M + strip.height, 1],
    ]) {
      cm(x + sx * 1.5, y, x + sx * 6, y);
      cm(x, y + sy * 1.5, x, y + sy * 6);
    }
  // assembly letters on the joining edges
  const left = sectorOr(strip, 0, 0.5, M),
    right = sectorOr(strip, 1, 0.5, M);
  const letter = (x, y, t, anchor) =>
    (svg(
      "text",
      { x, y, "font-size": 3.6, "font-weight": 700, "text-anchor": anchor, fill: INK },
      over,
    ).textContent = t);
  letter(left[0] - 2, left[1] + 1.2, edgeLetter(strip.index, n), "end");
  letter(right[0] + 2, right[1] + 1.2, edgeLetter(strip.index + 1, n), "start");
  const topMid = sectorOr(strip, 0.5, 0, M);
  svg(
    "text",
    { x: topMid[0], y: Math.max(3.5, topMid[1] - 2.5), "font-size": 2.8, "text-anchor": "middle", fill: INK },
    over,
  ).textContent = "▲ rim side" + (strip.index === 0 ? " · left edge A = seam by the handle" : "");
  // a pale or background-only strip is labelled so it is never mistaken for a blank page
  const sample = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  if (isPale(sample)) {
    fig.dataset.pale = "true";
    svg(
      "text",
      { x: W / 2, y: H / 2, "font-size": 3.4, "text-anchor": "middle", fill: "#6b5f5a" },
      over,
    ).textContent = "Strip " + (strip.index + 1) + " · pale background only · cut on the outline";
  }
  parent.append(fig);
  return fig;
}
const sectorOr = (strip, u, v, M) => {
  const [x, y] = strip.shape === "sector" ? sectorPoint(strip, u, v) : [u * strip.width, v * strip.height];
  return [x + M, y + M];
};
function artworkStrips(paper, dev, settings) {
  const image = bandImage();
  if (!image) return 0;
  const strips = splitBand(dev, settings.paper);
  strips.forEach((strip, i) => {
    const s = section(
      paper,
      i === 0 ? (dev.exact ? "Artwork strips · actual size" : "Artwork strips · placement reference") : "",
      "plan strip",
    );
    s.dataset.widthMm = String(strip.width);
    s.dataset.heightMm = String(strip.height);
    s.dataset.shape = strip.shape;
    s.dataset.exact = String(dev.exact);
    const head =
      "Strip " +
      (i + 1) +
      " of " +
      strips.length +
      " · " +
      (strip.shape === "sector"
        ? "curved transfer, " +
          mm(strip.topArc) +
          " mm along the top edge, " +
          mm(strip.bottomArc) +
          " mm along the bottom"
        : mm(strip.width) + " × " + mm(strip.height) + " mm") +
      (dev.exact ? " · actual size" : " · approximate: trim on the mug");
    s.append(txt("strong", head));
    stripFigure(s, strip, stripPixels(strip, image), dev);
  });
  return strips.length;
}
function flatArtwork(paper, surface, dev) {
  const d = app.state.decal;
  const image = scene.artworkImage?.();
  if (!d || !image) return 0;
  const exact = dev.kind === "rect";
  const s = section(paper, exact ? "Flat artwork · actual size" : "Flat artwork · placement reference");
  s.dataset.widthMm = String(d.width);
  s.dataset.heightMm = String(d.height);
  s.append(
    txt(
      "strong",
      mm(d.width) + " × " + mm(d.height) + " mm · centre it " + mm(d.x) + " mm from the front centre",
    ),
  );
  const { c, g } = printCanvas(d.width, d.height);
  g.drawImage(image, 0, 0, d.width, d.height);
  stripFigure(
    s,
    { index: 0, count: 1, shape: "rect", width: d.width, height: d.height, u0: 0, u1: 1 },
    c,
    dev,
  );
  return 1;
}

// ---------- clay cutouts ----------
function cutouts(paper) {
  const s = section(paper, "Clay cutouts · actual size", "plan cutouts");
  if (!app.state.layers.length) {
    s.append(txt("p", "No clay pieces on this mug yet."));
    return;
  }
  s.append(
    txt(
      "p",
      "Cut on the solid line. Each outline is the flat shape of the piece at full size; pieces on the handle bend along it.",
    ),
  );
  const grid = el("div", "cutout-grid");
  app.state.layers.forEach((p, i) => {
    const box = cutoutBox(p.points, p.scale, 2);
    const part = el("div", "piece");
    part.dataset.widthMm = String(box.size.width);
    part.dataset.heightMm = String(box.size.height);
    part.append(
      txt("strong", i + 1 + ". " + p.name),
      txt("small", mm(box.size.width) + " × " + mm(box.size.height) + " mm · " + p.depth + " mm thick"),
    );
    const fig = svg(
      "svg",
      {
        width: box.width + "mm",
        height: box.height + "mm",
        viewBox: [box.left, box.top, box.width, box.height].map(mm).join(" "),
        class: "cutout",
      },
      part,
    );
    svg(
      "polygon",
      {
        points: box.pts.map((q) => q.map((n) => n.toFixed(2)).join(",")).join(" "),
        fill: "none",
        stroke: "#111",
        "stroke-width": 0.4,
        "stroke-linejoin": "round",
      },
      fig,
    );
    if (p.mount === "point") {
      const [x, y] = pinPoint(p, box.pts);
      svg(
        "path",
        { d: `M${x - 1.6} ${y - 1.6}l3.2 3.2m0 -3.2l-3.2 3.2`, stroke: "#b0302a", "stroke-width": 0.45 },
        fig,
      );
    }
    const meta = el("small", "");
    swatch(p.color, meta);
    meta.append(" " + stepText(p));
    part.append(meta);
    grid.append(part);
  });
  s.append(grid);
}

/** Set the printed page size (@page) for the chosen paper. */
function pageStyle(paperId) {
  let tag = document.getElementById("print-page-size");
  if (!tag) {
    tag = document.createElement("style");
    tag.id = "print-page-size";
    document.head.append(tag);
  }
  tag.textContent = `@page { size: ${PAPER[paperId]?.css || "A4"} portrait; margin: ${PAGE_MARGIN}mm; }`;
}

/**
 * Build the guide into #paper. `options.surface` replaces the vessel surface (tests use it to
 * print a shape the vessel library may not have yet).
 */
export function buildPrintPlan(options = {}) {
  const paper = $("paper"),
    settings = guideSettings(),
    surface = options.surface || scene.currentSurface?.() || createSurface(app.state),
    dev = developBand(surface),
    art = hasArtwork();
  paper.replaceChildren();
  paper.dataset.paper = paperFor(settings.paper).id;
  pageStyle(paperFor(settings.paper).id);
  cover(paper, surface, dev, settings);
  const holder = document.createElement("div");
  paper.append(holder);
  materials(paper, settings);
  references(paper);
  placementMap(paper, surface, dev, art);
  let count = 0;
  if (art) count = bandImage() ? artworkStrips(paper, dev, settings) : flatArtwork(paper, surface, dev);
  if (art && !count)
    section(paper, "Artwork").append(
      txt("p", "Artwork is still loading. Close this preview and print again."),
    );
  cutouts(paper);
  // The build plan goes on the first page but needs to know how many strips were made.
  const plan = document.createElement("div");
  buildPlan(plan, surface, dev, art && count > 0, count);
  holder.replaceWith(...plan.children);
  paper.append(
    txt(
      "p",
      "Clay Cup Studio · " +
        new Date().toLocaleDateString() +
        " · a layout aid, not a food-safety, firing or structural guide.",
    ),
  );
  return paper;
}

let printBusy = false;
/** Prepare the guide and wait until every printed picture has decoded. Returns #paper. */
export async function preparePrint(options) {
  delete $("paper").dataset.ready;
  await scene.readyPrintArtwork();
  const paper = buildPrintPlan(options);
  await Promise.all([...paper.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  // A stable "finished" flag (the status line can be replaced by autosave messages).
  paper.dataset.ready = "true";
  return paper;
}
async function printPlan() {
  if (printBusy) return;
  printBusy = true;
  const buttons = [$("print"), $("print2")].filter(Boolean);
  buttons.forEach((b) => (b.disabled = true));
  notice("Preparing artwork and templates for printing…");
  try {
    await preparePrint();
    window.print();
    notice("Print guide ready · print or save as PDF at 100% scale");
  } catch (e) {
    notice("The guide could not print: " + e.message);
  } finally {
    printBusy = false;
    buttons.forEach((b) => (b.disabled = false));
  }
}
for (const id of ["print", "print2"]) if ($(id)) $(id).onclick = printPlan;

// ---------- print settings in the Make panel ----------
function syncSettings() {
  const s = guideSettings();
  if ($("print-paper") && $("print-paper").value !== s.paper) $("print-paper").value = s.paper;
  if ($("print-notes") && document.activeElement !== $("print-notes") && $("print-notes").value !== s.notes)
    $("print-notes").value = s.notes;
}
function saveSettings(change, message) {
  app.state.guide = { ...guideSettings(), ...change };
  persist(message);
}
if ($("print-paper")) {
  $("print-paper").onchange = () => saveSettings({ paper: $("print-paper").value }, "Paper size saved");
  $("print-notes").oninput = () =>
    saveSettings({ notes: $("print-notes").value }, "Notes saved on this device");
  // editor.sync() re-renders #steps whenever the design changes (load, undo, edits): refresh with it.
  if ($("steps"))
    new MutationObserver(() => app.state && syncSettings()).observe($("steps"), { childList: true });
}

// Hook for the automated print tests (see test/e2e/print-pdf.spec.mjs).
globalThis.claycupPrint = { preparePrint, buildPrintPlan };
