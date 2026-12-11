import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { zipSync, strToU8 } from "three/addons/libs/fflate.module.js";
const safe = (s) =>
  String(s)
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 68) || "clay-mug";
const fmt = (n) => Number(n.toFixed(6));
const message =
  "Clay Cup Studio model. Artwork and files are local. This is design geometry, not a manifold-certified print mesh.";
async function pngBytes(image) {
  let c = image;
  if (!c?.toBlob) {
    c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    c.getContext("2d").drawImage(image, 0, 0);
  }
  const b = await new Promise((ok, no) =>
    c.toBlob((v) => (v ? ok(v) : no(new Error("Could not encode a texture."))), "image/png"),
  );
  return new Uint8Array(await b.arrayBuffer());
}
async function objPack(model, name) {
  model.updateMatrixWorld(true);
  const obj = [
      "# " + message,
      "# Y-up; vertex coordinates in millimetres (OBJ is unitless).",
      "mtllib " + name + ".mtl",
    ],
    mtl = ["# diffuse materials and embedded-in-archive artwork"],
    files = {};
  const p = new T.Vector3(),
    n = new T.Vector3(),
    nm = new T.Matrix3(),
    rgb = new T.Color();
  let pv = 1,
    uv = 1,
    nv = 1,
    count = 0;
  const meshes = [];
  model.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  for (const o of meshes) {
    const g = o.geometry,
      v = g.getAttribute("position"),
      t = g.getAttribute("uv"),
      norm = g.getAttribute("normal"),
      idx = g.getIndex(),
      m = o.material;
    if (!v || Array.isArray(m)) continue;
    nm.getNormalMatrix(o.matrixWorld);
    const mat = safe(m.name || "material") + "_" + ++count,
      label = safe(o.name) + "_" + count;
    obj.push("o " + label, "usemtl " + mat);
    for (let i = 0; i < v.count; i++) {
      p.fromBufferAttribute(v, i).applyMatrix4(o.matrixWorld);
      obj.push("v " + [p.x, p.y, p.z].map(fmt).join(" "));
    }
    if (t) for (let i = 0; i < t.count; i++) obj.push("vt " + [t.getX(i), t.getY(i)].map(fmt).join(" "));
    if (norm)
      for (let i = 0; i < norm.count; i++) {
        n.fromBufferAttribute(norm, i).applyMatrix3(nm).normalize();
        obj.push("vn " + [n.x, n.y, n.z].map(fmt).join(" "));
      }
    const face = (i) => [pv + i, t ? uv + i : "", norm ? nv + i : ""].join("/").replace(/\/+$/, "");
    for (let i = 0; i < (idx?.count || v.count); i += 3)
      obj.push("f " + [0, 1, 2].map((k) => face(idx ? idx.getX(i + k) : i + k)).join(" "));
    pv += v.count;
    uv += t?.count || 0;
    nv += norm?.count || 0;
    m.color.getRGB(rgb, T.SRGBColorSpace);
    mtl.push(
      "newmtl " + mat,
      "Kd " + [rgb.r, rgb.g, rgb.b].map(fmt).join(" "),
      "Ka 0 0 0",
      "Ks 0.12 0.12 0.12",
      "d " + m.opacity,
      "illum 2",
    );
    if (m.map?.image) {
      const img = mat + ".png";
      files[img] = await pngBytes(m.map.image);
      mtl.push("map_Kd " + img);
      if (m.transparent) mtl.push("map_d " + img);
    }
    mtl.push("");
  }
  files[name + ".obj"] = strToU8(obj.join("\n") + "\n");
  files[name + ".mtl"] = strToU8(mtl.join("\n"));
  files["README.txt"] = strToU8(
    message +
      "\nOpen the OBJ after extracting all files into the same folder. Y-up, millimetre coordinates.\n",
  );
  return zipSync(files, { level: 4 });
}
/**
 * Put the model in the file's convention. groundY (mm, from the mug foot) keeps separately exported
 * pieces aligned with the mug; otherwise the model's own lowest point goes on the ground.
 */
function prepare(model, format) {
  model.updateMatrixWorld(true);
  const ground = Number.isFinite(model.userData.groundY)
    ? model.userData.groundY
    : new T.Box3().setFromObject(model).min.y;
  if (format === "stl") {
    // Z-up, millimetres: Y-up y becomes Z.
    model.rotation.x = Math.PI / 2;
    model.position.z = -ground;
  } else {
    const unit = format === "glb" || format === "gltf" ? 0.001 : 1;
    model.scale.setScalar(unit);
    model.position.y = -ground * unit;
  }
  model.updateMatrixWorld(true);
}
export async function exportScene3D(model, format, title) {
  const name = safe(title);
  prepare(model, format);
  if (format === "obj") {
    const bytes = await objPack(model, name);
    return { name: name + "-obj.zip", blob: new Blob([bytes], { type: "application/zip" }) };
  }
  if (format === "stl") {
    const data = new STLExporter().parse(model, { binary: true });
    return { name: name + ".stl", blob: new Blob([data], { type: "model/stl" }) };
  }
  if (format !== "glb" && format !== "gltf") throw new Error("Unknown export format");
  const encoded = await new GLTFExporter().parseAsync(model, {
    binary: format === "glb",
    onlyVisible: true,
    maxTextureSize: 2048,
  });
  return {
    name: name + "." + format,
    blob: new Blob([format === "glb" ? encoded : JSON.stringify(encoded, null, 2)], {
      type: format === "glb" ? "model/gltf-binary" : "model/gltf+json",
    }),
  };
}
