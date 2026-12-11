// The paper worktable guide: placement map, actual-size wrap strips and clay cutouts.
import { app } from "./app.mjs";
import { $, clamp, notice, svg, txt } from "./util.mjs";
import { coords } from "./shapes.mjs";
import { artworkImage, buildWrap, readyPrintArtwork, wrapSize } from "./scene.mjs";
import { stepText } from "./editor.mjs";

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
function polygon(points, fill, el) {
  svg(
    "polygon",
    { points: points.map((p) => p.join(",")).join(" "), fill, stroke: "#201b20", "stroke-width": 0.35 },
    el,
  );
}
export function buildPrintPlan() {
  const paper = $("paper");
  paper.replaceChildren(
    txt("h1", app.state.name || "Clay mug"),
    txt("p", "Worktable guide · " + app.state.diameter + " mm diameter · " + app.state.height + " mm tall."),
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
  const w = Math.PI * app.state.diameter,
    h = app.state.height;
  const view = svg("svg", { width: "155mm", viewBox: [-w / 2, -h / 2, w, h].join(" ") }, plan);
  svg(
    "rect",
    { x: -w / 2, y: -h / 2, width: w, height: h, fill: app.state.glaze, stroke: "#222", "stroke-width": 0.7 },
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
  if (app.state.decal) {
    const d = app.state.decal,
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
  app.state.layers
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
  const handleParts = app.state.layers.filter((p) => p.surface === "handle");
  if (handleParts.length) {
    const section = document.createElement("section");
    section.className = "plan";
    paper.append(section);
    section.append(txt("h2", "Handle placement · schematic"));
    const map = svg("svg", { width: "58mm", height: "43mm", viewBox: "0 -36 64 72" }, section),
      r = app.state.diameter / 2,
      q = app.state.height / 2;
    svg(
      "path",
      {
        d: "M8 -31v62 M8 " + -q * 0.54 + " C44 " + -q * 0.6 + " 46 " + q * 0.56 + " 8 " + q * 0.56,
        fill: "none",
        stroke: app.state.glaze,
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
  if (app.state.decal?.wrap) printWrap(app.state.decal, paper);
  else if (app.state.decal) {
    const d = app.state.decal,
      area = document.createElement("section");
    area.className = "plan";
    paper.append(area);
    area.append(txt("h2", "Flat artwork · actual size"));
    const { c, g } = printCanvas(d.width, d.height);
    g.drawImage(artworkImage(), 0, 0, d.width, d.height);
    paperImage(area, c.toDataURL("image/png"), d.width, d.height, "Flat printable artwork");
  }
  if (app.state.decal?.handleStyle === "art")
    paper.append(
      txt(
        "p",
        "Handle artwork is a 3D preview only. The cylindrical print strips do not include a transfer template for the curved handle.",
      ),
    );
  paper.append(txt("h2", "Clay cutout templates · actual size"));
  app.state.layers.forEach((p, i) => {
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
  notice("Preparing artwork and templates for printing…");
  try {
    await readyPrintArtwork();
    const paper = buildPrintPlan();
    await Promise.all([...paper.querySelectorAll("img")].map((i) => i.decode()));
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    window.print();
    notice("Print guide ready · use Save as PDF at 100% scale");
  } catch (e) {
    notice("The guide could not print: " + e.message);
  } finally {
    printBusy = false;
    $("print").disabled = $("print2").disabled = false;
  }
}
$("print").onclick = $("print2").onclick = printPlan;
