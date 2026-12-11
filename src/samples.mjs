// Starter designs. The sample artwork is drawn here in code, so the app bundles no third-party art.
import { piece, shapes } from "./shapes.mjs";
import { DEFAULTS } from "./draft.mjs";

export const blankDesign = () => ({ ...DEFAULTS, layers: [] });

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
  return {
    name: "Storm Club",
    diameter: 84,
    height: 94,
    glaze: "#33476f",
    decal: { src: drawSampleArt(), width: 70.4, height: 88, x: -10, y: 0, wrap: true },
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
  };
}
