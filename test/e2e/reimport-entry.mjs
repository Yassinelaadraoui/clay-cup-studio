// Bundled into the test page (see export-reimport.spec.mjs): re-imports exported files with the
// standard Three.js loaders and reports what came back, so the test checks the files themselves.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { unzipSync, strFromU8 } from "three/addons/libs/fflate.module.js";

const box = (o) => {
  const b = new T.Box3().setFromObject(o);
  return { min: b.min.toArray(), max: b.max.toArray(), size: b.getSize(new T.Vector3()).toArray() };
};

/** Winding check for a (closed) triangle soup: signed volume > 0 means faces point outward. */
function signedVolume(geometry, matrix) {
  const p = geometry.getAttribute("position"),
    idx = geometry.getIndex(),
    n = idx ? idx.count : p.count,
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  let v = 0;
  for (let i = 0; i < n; i += 3) {
    const at = (k) => (idx ? idx.getX(i + k) : i + k);
    a.fromBufferAttribute(p, at(0)).applyMatrix4(matrix);
    b.fromBufferAttribute(p, at(1)).applyMatrix4(matrix);
    c.fromBufferAttribute(p, at(2)).applyMatrix4(matrix);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
}
/** Do the stored vertex normals agree with the triangle winding? Returns the fraction that agree. */
function normalAgreement(geometry) {
  const p = geometry.getAttribute("position"),
    nrm = geometry.getAttribute("normal"),
    idx = geometry.getIndex();
  if (!nrm) return 0;
  const n = idx ? idx.count : p.count,
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    f = new T.Vector3(),
    m = new T.Vector3();
  let ok = 0,
    total = 0;
  for (let i = 0; i < n; i += 3) {
    const at = (k) => (idx ? idx.getX(i + k) : i + k);
    a.fromBufferAttribute(p, at(0));
    b.fromBufferAttribute(p, at(1));
    c.fromBufferAttribute(p, at(2));
    f.subVectors(b, a).cross(c.clone().sub(a));
    if (f.lengthSq() < 1e-14) continue;
    m.fromBufferAttribute(nrm, at(0))
      .add(b.fromBufferAttribute(nrm, at(1)))
      .add(c.fromBufferAttribute(nrm, at(2)));
    total++;
    if (f.dot(m) > 0) ok++;
  }
  return total ? ok / total : 0;
}
/** Fraction of outer-wall vertices whose normal points away from the mug axis (y-up model). */
function outwardWall(mesh) {
  mesh.updateMatrixWorld(true);
  const p = mesh.geometry.getAttribute("position"),
    nrm = mesh.geometry.getAttribute("normal"),
    nm = new T.Matrix3().getNormalMatrix(mesh.matrixWorld),
    v = new T.Vector3(),
    n = new T.Vector3();
  let maxR = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    maxR = Math.max(maxR, Math.hypot(v.x, v.z));
  }
  let ok = 0,
    total = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    const r = Math.hypot(v.x, v.z);
    if (r < maxR * 0.985) continue;
    n.fromBufferAttribute(nrm, i).applyMatrix3(nm);
    total++;
    if ((n.x * v.x + n.z * v.z) / r > 0.2) ok++;
  }
  return total ? ok / total : 0;
}
function describe(root) {
  root.updateMatrixWorld(true);
  const meshes = [],
    other = [];
  root.traverse((o) => {
    if (o.isCamera || o.isLight) other.push(o.type);
    if (!o.isMesh) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    meshes.push({
      name: o.name,
      material: m?.name || "",
      color: m?.color ? "#" + m.color.getHexString() : null,
      map: m?.map?.image ? [m.map.image.width, m.map.image.height] : null,
      normals: !!o.geometry.getAttribute("normal"),
      uvs: !!o.geometry.getAttribute("uv"),
      vertices: o.geometry.getAttribute("position").count,
      volume: signedVolume(o.geometry, o.matrixWorld),
      agree: normalAgreement(o.geometry),
      outward: /body/i.test(o.name) ? outwardWall(o) : null,
      box: box(o),
    });
  });
  return { meshes, other, box: box(root) };
}
async function gltf(bytes) {
  const data = await new GLTFLoader().parseAsync(bytes.buffer, "");
  await new Promise((ok) => setTimeout(ok, 50));
  return { ...describe(data.scene), cameras: data.cameras.length };
}
async function obj(bytes) {
  const files = unzipSync(bytes),
    names = Object.keys(files);
  const objName = names.find((n) => n.endsWith(".obj")),
    mtlName = names.find((n) => n.endsWith(".mtl"));
  const mtl = new MTLLoader();
  const urls = {};
  for (const n of names.filter((n) => n.endsWith(".png")))
    urls[n] = URL.createObjectURL(new Blob([files[n]], { type: "image/png" }));
  const manager = new T.LoadingManager();
  manager.setURLModifier((u) => urls[u.split("/").pop()] || u);
  mtl.manager = manager;
  const materials = mtl.parse(strFromU8(files[mtlName]), "");
  materials.preload();
  const textures = Object.values(materials.materials)
    .map((m) => m.map)
    .filter(Boolean);
  await Promise.all(
    textures.map(
      (t) => new Promise((ok) => (t.image?.complete ? ok() : manager.onLoad ? setTimeout(ok, 300) : ok())),
    ),
  );
  await new Promise((ok) => setTimeout(ok, 300));
  const root = new OBJLoader().setMaterials(materials).parse(strFromU8(files[objName]));
  const mtlText = strFromU8(files[mtlName]);
  const missing = [...mtlText.matchAll(/map_Kd (\S+)/g)].map((m) => m[1]).filter((f) => !files[f]);
  return { ...describe(root), files: names, missing };
}
function stl(bytes) {
  const g = new STLLoader().parse(bytes.buffer);
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial());
  return { ...describe(mesh), triangles: g.getAttribute("position").count / 3 };
}
window.reimport = { gltf, obj, stl };
