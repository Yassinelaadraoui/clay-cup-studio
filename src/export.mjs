// 3D export: chooses which meshes go into a file, then hands them to export3d.mjs encoders.
import * as T from "three";
import { app } from "./app.mjs";
import { artworkReady, mugGroup } from "./scene.mjs";

const EXPORT_NAMES = { body: "Mug body", handle: "Mug handle", artwork: "Printed artwork" };
/** Copy the scene meshes that belong in an export (never the pedestal, lights or camera). */
function createExportModel(format) {
  const mug = mugGroup();
  if (!mug) throw new Error("Open the 3D preview before exporting.");
  const root = new T.Group();
  root.name = app.state.name || "Clay Cup Studio";
  root.userData = {
    application: "Clay Cup Studio",
    units: format === "glb" || format === "gltf" ? "metres" : "millimetres",
    source: "Design preview; not certified for fabrication",
  };
  for (const node of mug.children) {
    const role = node.userData.role;
    if (!node.isMesh || !role || role === "pedestal") continue;
    if (format === "stl" && role === "artwork") continue;
    const copy = node.clone();
    copy.material = node.material.clone();
    copy.material.emissive?.setHex(0);
    copy.material.emissiveIntensity = 0;
    copy.name =
      role === "clay" || role === "join"
        ? (app.state.layers[node.userData.layer]?.name || "Clay piece") +
          (role === "join" ? " (contact join)" : "")
        : EXPORT_NAMES[role];
    root.add(copy);
  }
  if (!root.children.length) throw new Error("No mug geometry was found.");
  return root;
}
/** Build the export copy of the mug and encode it. Lazy-loads the exporters. */
export async function exportModel(format) {
  if (!artworkReady() && format !== "stl")
    throw new Error("Artwork is still loading. Try again in a moment.");
  const root = createExportModel(format);
  try {
    const { exportScene3D } = await import("./export3d.mjs");
    return await exportScene3D(root, format, app.state.name);
  } finally {
    root.traverse((o) => o.material?.dispose());
  }
}
