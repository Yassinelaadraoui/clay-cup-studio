// Starter designs. The sample artwork is drawn here in code, so the app bundles no third-party art.
import { circle, piece, shapes } from "./shapes.mjs";
import { DEFAULTS, normalizeDesign } from "./draft.mjs";

export const blankDesign = () => normalizeDesign({ ...DEFAULTS, layers: [], art: [] });

let sampleArt = null;

/** Original "Storm Club" illustration: a cloud with a lightning bolt, rain and sparkles. */
export function drawSampleArt() {
  if (sampleArt) return sampleArt;
  const W = 560,
    H = 700,
    c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  // soft round badge
  const badge = g.createRadialGradient(W / 2, 300, 40, W / 2, 330, 300);
  badge.addColorStop(0, "#4d6aa8");
  badge.addColorStop(1, "#2b3d68");
  g.fillStyle = badge;
  g.beginPath();
  g.ellipse(W / 2, 330, 255, 300, 0, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = "#f6e7c8";
  g.stroke();
  // stars
  const star = (x, y, r, fill) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2,
        rr = i % 2 ? r * 0.42 : r;
      g.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  star(150, 150, 22, "#fff3ae");
  star(420, 120, 15, "#fff3ae");
  star(450, 250, 10, "#b9dfff");
  star(120, 300, 12, "#b9dfff");
  // cloud
  g.fillStyle = "#f4f1fb";
  g.shadowColor = "#1b2440aa";
  g.shadowBlur = 18;
  g.shadowOffsetY = 8;
  g.beginPath();
  for (const [x, y, r] of [
    [190, 300, 70],
    [280, 250, 95],
    [375, 300, 72],
    [235, 335, 62],
    [330, 340, 66],
  ]) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, Math.PI * 2);
  }
  g.fill();
  g.shadowColor = "transparent";
  // lightning bolt
  g.fillStyle = "#ffce61";
  g.strokeStyle = "#a8641f";
  g.lineWidth = 6;
  g.lineJoin = "round";
  g.beginPath();
  for (const [x, y] of [
    [270, 360],
    [330, 360],
    [300, 430],
    [345, 430],
    [255, 560],
    [280, 465],
    [240, 465],
  ])
    g.lineTo(x, y);
  g.closePath();
  g.fill();
  g.stroke();
  // rain
  g.strokeStyle = "#b9dfff";
  g.lineWidth = 8;
  g.lineCap = "round";
  for (const [x, y] of [
    [180, 420],
    [205, 490],
    [380, 410],
    [360, 485],
    [400, 520],
  ]) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - 8, y + 28);
    g.stroke();
  }
  // title
  g.fillStyle = "#f6e7c8";
  g.font = "700 46px Georgia, serif";
  g.textAlign = "center";
  g.fillText("Storm Club", W / 2, 615);
  sampleArt = c.toDataURL("image/png");
  return sampleArt;
}

export function sampleDesign() {
  return normalizeDesign({
    name: "Storm Club",
    diameter: 84,
    height: 94,
    glaze: "#33476f",
    art: [
      {
        id: "storm-club",
        name: "Storm Club",
        src: drawSampleArt(),
        iw: 560,
        ih: 700,
        width: 70.4,
        height: 88,
        x: -10,
        y: 0,
        fill: "wrap",
      },
    ],
    layers: [
      {
        ...piece("Electric bolt", "#ffce61", 3, shapes.bolt, 29, -1),
        surface: "handle",
        handleT: 0.49,
        handleAngle: 0.18,
        scale: 91,
      },
      piece("Small electric spark", "#fff3ae", 1.5, shapes.star, 36, 22),
      piece("Flare", "#b9dfff", 1.4, shapes.star, 35, -21),
    ],
  });
}

// ---------------------------------------------------------------------------------------------
// Starter designs: the physical composition is the preset; the portrait is a placeholder that is
// meant to be replaced with her own picture (select it, then Replace picture). All art is drawn here.

const placeholders = new Map();
/** An original placeholder portrait card: a simple round character and "Your picture here". */
export function drawPlaceholder(bg = "#f3e3d3", ink = "#472f65") {
  const key = bg + ink;
  if (placeholders.has(key)) return placeholders.get(key);
  const W = 480,
    H = 600,
    c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = ink;
  g.lineWidth = 8;
  g.setLineDash([22, 14]);
  g.strokeRect(18, 18, W - 36, H - 36);
  g.setLineDash([]);
  // head and shoulders
  g.fillStyle = ink + "33";
  g.beginPath();
  g.ellipse(W / 2, H - 60, 170, 120, 0, Math.PI, 0);
  g.fill();
  g.beginPath();
  g.arc(W / 2, 250, 112, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = ink;
  for (const dx of [-40, 40]) {
    g.beginPath();
    g.ellipse(W / 2 + dx, 245, 13, 19, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 8;
  g.lineCap = "round";
  g.beginPath();
  g.arc(W / 2, 285, 34, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.font = "700 40px Georgia, serif";
  g.textAlign = "center";
  g.fillText("Your picture", W / 2, 110);
  g.font = "26px system-ui, sans-serif";
  g.fillText("tap Replace picture", W / 2, 520);
  const src = c.toDataURL("image/png");
  placeholders.set(key, src);
  return src;
}

const lens = (w, h) =>
  Array.from({ length: 28 }, (_, i) => {
    const t = (i / 28) * Math.PI * 2;
    return [w * Math.cos(t), h * Math.sin(t) * (0.55 + 0.45 * Math.abs(Math.sin(t)))];
  });
/** A curved, tapering horn; its base (the attachment) is the bottom of the outline. */
const horn = (length = 26, width = 9, bend = 0.6) => {
  const left = [],
    right = [],
    n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      cx = bend * length * 0.35 * t * t,
      cy = length / 2 - length * t,
      w = (width / 2) * (1 - t) ** 0.8;
    left.push([cx - w, cy]);
    right.unshift([cx + w, cy]);
  }
  return [...left, ...right.slice(1)];
};
const butterfly = (r = 11) =>
  Array.from({ length: 64 }, (_, i) => {
    const t = (i / 64) * Math.PI * 2,
      rr = r * (0.32 + 0.68 * Math.abs(Math.sin(2 * t)) ** 0.7) * (Math.sin(t) > 0 ? 0.78 : 1);
    return [rr * Math.cos(t), rr * Math.sin(t)];
  });
const leaf = (l = 14, w = 6) =>
  Array.from({ length: 24 }, (_, i) => {
    const t = (i / 24) * Math.PI * 2;
    return [w * Math.sin(t) * (0.5 + 0.5 * Math.cos(t / 2) ** 2), (-l / 2) * Math.cos(t)];
  });

const portrait = (bg, ink, height = 66) => ({
  id: "portrait",
  name: "Portrait · replace me",
  src: drawPlaceholder(bg, ink),
  iw: 480,
  ih: 600,
  width: (height * 480) / 600,
  height,
  x: 0,
  y: 0,
  fill: "none",
});
const posed = (p, pin, lean, turn = 0) => ({ ...p, mount: "point", pin, lean, turn });

export const STARTERS = [
  {
    id: "bolt",
    name: "Bolt by its tail",
    text: "A lightning bolt that sticks out from one small joint at its tail.",
    build: () =>
      normalizeDesign({
        name: "Bolt by its tail",
        vessel: "straight",
        diameter: 84,
        height: 94,
        glaze: "#2f3d62",
        handle: "loop",
        art: [portrait("#dfe7f5", "#2f3d62")],
        layers: [
          {
            ...posed(piece("Electric bolt", "#ffce61", 3.5, shapes.bolt, 36, 4), "bottom", 38, 15),
            scale: 120,
          },
          piece("Spark", "#fff3ae", 1.5, shapes.star, -34, -24),
        ],
      }),
  },
  {
    id: "eyes",
    name: "Raised eyes",
    text: "A pair of raised eyes with layered pupils over the portrait.",
    build: () =>
      normalizeDesign({
        name: "Raised eyes",
        vessel: "belly",
        diameter: 80,
        height: 92,
        foot: 68,
        belly: 9,
        glaze: "#e9d6c4",
        handle: "d",
        art: [portrait("#f5e9dc", "#6b3e2e")],
        layers: [
          piece("Left eye", "#fffaf2", 2.5, lens(9, 6), -11, -10),
          piece("Right eye", "#fffaf2", 2.5, lens(9, 6), 11, -10),
          piece("Left pupil", "#30231f", 1.5, circle(0, 0, 3.4), -10, -10, 2.5),
          piece("Right pupil", "#30231f", 1.5, circle(0, 0, 3.4), 12, -10, 2.5),
        ],
      }),
  },
  {
    id: "horns",
    name: "Horns near the rim",
    text: "Two curved horns rising from single joints just under the rim.",
    build: () =>
      normalizeDesign({
        name: "Horns near the rim",
        vessel: "tapered",
        diameter: 90,
        height: 98,
        foot: 66,
        glaze: "#5a2f3a",
        handle: "loop",
        art: [portrait("#f2dcd5", "#5a2f3a", 60)],
        layers: [
          posed(piece("Left horn", "#efe3cf", 4, horn(22, 7, -0.8), -17, -26), "bottom", 18, 0),
          posed(piece("Right horn", "#efe3cf", 4, horn(22, 7, 0.8), 17, -26), "bottom", 18, 0),
        ],
      }),
  },
  {
    id: "butterflies",
    name: "Layered butterflies",
    text: "Three butterflies at different sizes, two lifted from their bodies.",
    build: () =>
      normalizeDesign({
        name: "Layered butterflies",
        vessel: "latte",
        diameter: 82,
        height: 128,
        foot: 66,
        glaze: "#dfe9e1",
        handle: "loop",
        art: [portrait("#eef4ef", "#3d5a4a", 78)],
        layers: [
          { ...piece("Big butterfly", "#e79bb3", 2, butterfly(13), -24, 34), scale: 110 },
          piece("Big butterfly body", "#4a2c3a", 1.5, lens(2, 8), -24, 34, 2),
          posed(piece("Lifted butterfly", "#f3c66b", 2, butterfly(11), 26, -36), "center", 30, 10),
          posed(piece("Little butterfly", "#9cc3e6", 1.5, butterfly(8), 22, 44), "center", 25, 340),
        ],
      }),
  },
  {
    id: "handle",
    name: "Sculpted-handle accent",
    text: "A swept handle with clay leaves wrapped onto it.",
    build: () =>
      normalizeDesign({
        name: "Sculpted-handle accent",
        vessel: "teacup",
        diameter: 94,
        height: 60,
        foot: 52,
        belly: 7,
        wall: 3.6,
        glaze: "#f1e6d2",
        handle: "sculpt",
        art: [portrait("#f6eee0", "#4f6b3a", 44)],
        layers: [
          {
            ...piece("Handle leaf", "#7fa35a", 2, leaf(14, 6), 0, 0),
            surface: "handle",
            handleT: 0.18,
            handleAngle: 0,
          },
          {
            ...piece("Second leaf", "#94b86e", 2, leaf(11, 5), 0, 0),
            surface: "handle",
            handleT: 0.34,
            handleAngle: 0.35,
          },
        ],
      }),
  },
];
