// 3D export: chooses which meshes go into a file (whole mug or selected clay pieces), names them
// for Blender, then hands them to the export3d.mjs encoders. The export chooser UI lives here too.
import * as T from "three";
import { app } from "./app.mjs";
import { $, download, txt } from "./util.mjs";
import { artworkReady, mugGroup } from "./scene.mjs";

export const FORMAT_NOTES = {
  glb: "One file with named parts, colours and the artwork packed in. Metres, Y-up. Blender: File › Import › glTF 2.0, or Convert to Blender for a .blend.",
  gltf: "Same content as GLB as one readable text file (data embedded). Larger than GLB.",
  obj: "ZIP with the OBJ, its .mtl and artwork PNGs: unzip first. Named parts and basic colours; millimetre numbers, so set Scale 0.001 when importing into a metre-based Blender scene.",
  stl: "Geometry only, in millimetres, Z-up, base on the ground. No colours, artwork or part names, and the flat printed layer is left out. Not checked for 3D printing.",
};
const EXPORT_NAMES = { body: "Mug body", handle: "Mug handle", artwork: "Printed artwork" };
const MATERIAL_NAMES = { body: "Mug glaze", handle: "Handle finish", artwork: "Artwork print" };

/** Name of clay layer i, unique and stable for Blender: "Clay 03 Bolt". */
export function pieceName(i, layer) {
  return "Clay " + String(i + 1).padStart(2, "0") + " " + (layer?.name || "piece");
}

/**
 * Copy the scene meshes that belong in an export (never the pedestal, lights or camera).
 * @param {string} format glb | gltf | obj | stl
 * @param {{pieces?: number[]}} [choice] pieces = clay layer indexes to export instead of the whole mug
 */
export function createExportModel(format, choice = {}) {
  const mug = mugGroup();
  if (!mug)
    throw new Error(
      "The 3D preview is not available in this browser (WebGL), so there is nothing to export.",
    );
  const only = Array.isArray(choice.pieces) ? new Set(choice.pieces) : null;
  if (only && !only.size) throw new Error("Choose at least one clay piece to export.");
  const root = new T.Group();
  root.name = app.state.name || "Clay Cup Studio";
  root.userData = {
    application: "Clay Cup Studio",
    units: format === "glb" || format === "gltf" ? "metres" : "millimetres",
    contents: only ? "selected clay pieces, positioned as on the mug" : "whole mug",
    source: "Design preview; not checked for fabrication or 3D printing",
  };
  let ground = Infinity;
  for (const node of mug.children) {
    const role = node.userData.role;
    if (!node.isMesh || !role || role === "pedestal") continue;
    if (role === "body") ground = new T.Box3().setFromObject(node).min.y;
    if (format === "stl" && role === "artwork") continue;
    const isClay = role === "clay" || role === "join";
    if (only && !(isClay && only.has(node.userData.layer))) continue;
    const copy = node.clone();
    copy.material = node.material.clone();
    copy.material.emissive?.setHex(0);
    copy.material.emissiveIntensity = 0;
    const base = isClay
      ? pieceName(node.userData.layer, app.state.layers[node.userData.layer])
      : EXPORT_NAMES[role];
    copy.name = base + (role === "join" ? " contact join" : "");
    copy.material.name = isClay ? base : MATERIAL_NAMES[role] || base;
    if (role === "handle" && copy.material.map) copy.material.name = "Handle artwork";
    copy.userData = { role, ...(isClay ? { layer: node.userData.layer } : {}) };
    root.add(copy);
  }
  if (!root.children.length)
    throw new Error(only ? "Those pieces have no geometry to export." : "No mug geometry was found.");
  // Ground everything on the mug's foot, so separately exported pieces line up with a whole-mug export.
  root.userData.groundY = Number.isFinite(ground) ? ground : null;
  return root;
}

/** Build the export copy and encode it. Lazy-loads the exporters. */
export async function exportModel(format, choice = {}) {
  if (!artworkReady() && format !== "stl")
    throw new Error("Artwork is still loading. Try again in a moment.");
  const root = createExportModel(format, choice);
  const suffix = Array.isArray(choice.pieces) ? "-pieces" : "";
  try {
    const { exportScene3D } = await import("./export3d.mjs");
    return await exportScene3D(root, format, (app.state.name || "clay-mug") + suffix);
  } finally {
    root.traverse((o) => o.material?.dispose());
  }
}

// ---------- export chooser ----------
const chosen = new Set();
function exportChoice() {
  return $("export-some")?.checked
    ? { pieces: [...chosen].filter((i) => i < app.state.layers.length).sort((a, b) => a - b) }
    : {};
}
function syncChooser() {
  const list = $("export-pieces");
  if (!list) return;
  const some = $("export-some").checked;
  list.hidden = !some;
  $("export-format-note").textContent = FORMAT_NOTES[$("export-format").value] || "";
  if (!some) return;
  if (!chosen.size && app.state.layers[app.selected]) chosen.add(app.selected);
  list.replaceChildren();
  if (!app.state.layers.length) list.append(txt("small", "This mug has no clay pieces yet."));
  app.state.layers.forEach((p, i) => {
    const label = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.value = String(i);
    box.checked = chosen.has(i);
    box.onchange = () => (box.checked ? chosen.add(i) : chosen.delete(i));
    label.append(box, " " + (i + 1) + ". " + p.name);
    list.append(label);
  });
  list.append(txt("small", "Pieces keep their place on the mug, so they line up with a whole-mug export."));
}
if ($("export-3d")) {
  for (const id of ["export-whole", "export-some", "export-format"])
    $(id).addEventListener("change", syncChooser);
  document.querySelector(".export-panel")?.addEventListener("toggle", syncChooser);
  syncChooser();
  $("export-3d").onclick = async () => {
    const button = $("export-3d"),
      format = $("export-format").value,
      status = $("export-status");
    button.disabled = true;
    status.textContent = "Preparing the 3D model…";
    try {
      const item = await exportModel(format, exportChoice());
      download(item.blob, item.name);
      status.textContent =
        "Downloaded " +
        item.name +
        (format === "glb" ? ". For a .blend file, run Convert to Blender on it." : "");
    } catch (e) {
      status.textContent = "Export could not finish. " + e.message;
    } finally {
      button.disabled = false;
    }
  };
}
