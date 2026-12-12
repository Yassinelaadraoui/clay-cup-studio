// First-run walkthrough: four short steps from a picture to a printed guide. Dismissible, shown once.
import { $ } from "./util.mjs";
import { tab } from "./editor.mjs";

const KEY = "clay-cup-studio-tour-done";
const STEPS = [
  {
    title: "Choose your cup",
    text: "In Design mug, open “Mug shape”, pick the cup closest to yours and enter its real size and glaze.",
    tab: "pieces",
  },
  {
    title: "Bring your picture",
    text: "Under “Printed artwork”, add your picture. It wraps around the cup; the original is kept, and crops or rotations can be undone.",
    tab: "pieces",
  },
  {
    title: "Sculpt clay details",
    text: "In Sculpt clay, start from a lump or draw an outline, shape it, then drag it onto the mug wall or handle.",
    tab: "clay",
  },
  {
    title: "Make it",
    text: "In Make, print the worktable guide at 100% and check the 50 mm line, or export a 3D model for Blender.",
    tab: "guide",
  },
];

let step = 0;
function show() {
  const s = STEPS[step];
  $("tour-step").textContent = "Step " + (step + 1) + " of " + STEPS.length;
  $("tour-title").textContent = s.title;
  $("tour-text").textContent = s.text;
  $("tour-next").textContent = step === STEPS.length - 1 ? "Start designing" : "Next";
  tab(s.tab);
}
function done() {
  $("tour").hidden = true;
  try {
    localStorage.setItem(KEY, "1");
  } catch {}
  tab("pieces");
}

export function startTour(force = false) {
  let seen = false;
  try {
    seen = !!localStorage.getItem(KEY);
  } catch {}
  if (seen && !force) return;
  step = 0;
  $("tour").hidden = false;
  show();
  $("tour-next").focus();
}

$("tour-skip").onclick = done;
$("tour-next").onclick = () => (step < STEPS.length - 1 ? (step++, show()) : done());
document.addEventListener("keydown", (e) => e.key === "Escape" && !$("tour").hidden && done());
