"""Re-import Clay Cup Studio exports into Blender and report what came back, as JSON.

Run with Blender's Python (the `bpy` module from PyPI works too):
    python scripts/check-blender.py --report out.json --height 94 --diameter 84 model.glb model.gltf model-obj.zip model.stl
or  blender -b --python scripts/check-blender.py -- --report out.json ...

For a GLB it also runs the real converter (glb-to-blend.py), reopens the saved .blend and checks it.
Checks per file: no cameras or lights, named mesh parts, image textures present and packed (glTF/.blend)
or found next to the OBJ, overall size in metres, Z-up with the foot on the ground, mug wall normals
facing outward and clay pieces wound outward (positive volume).
"""
import argparse
import json
import math
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--report", required=True)
    p.add_argument("--height", type=float, required=True, help="mug body height in mm")
    p.add_argument("--diameter", type=float, required=True, help="mug body diameter in mm")
    p.add_argument("files", nargs="+")
    return p.parse_args(argv)


def empty():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def world_box(objs):
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(min(a, b) for a, b in zip(lo, w))
            hi = Vector(max(a, b) for a, b in zip(hi, w))
    return [list(lo), list(hi)]


def images_of(obj):
    out = []
    for slot in obj.material_slots:
        m = slot.material
        if not m or not m.use_nodes:
            continue
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                img = n.image
                out.append(
                    {
                        "name": img.name,
                        "size": list(img.size),
                        "packed": img.packed_file is not None,
                        "has_data": bool(img.has_data) or img.size[0] > 0,
                    }
                )
    return out


def mesh_report(o):
    me = o.data
    mw = o.matrix_world
    # Signed volume from polygon winding (positive = faces point outward for a closed part).
    vol = 0.0
    for poly in me.polygons:
        vs = [mw @ me.vertices[i].co for i in poly.vertices]
        for k in range(1, len(vs) - 1):
            vol += vs[0].dot(vs[k].cross(vs[k + 1])) / 6
    r = {
        "name": o.name,
        "materials": [s.material.name for s in o.material_slots if s.material],
        "images": images_of(o),
        "vertices": len(me.vertices),
        "polygons": len(me.polygons),
        "volume": vol,
        "box": world_box([o]),
    }
    if "body" in o.name.lower():
        # Outer wall faces should point away from the vertical (Z) axis.
        rs = [math.hypot(*(mw @ p.center).xy) for p in me.polygons]
        rmax = max(rs) if rs else 0
        ok = total = 0
        for p, rr in zip(me.polygons, rs):
            if rr < rmax * 0.985:
                continue
            c = mw @ p.center
            n = (mw.to_3x3() @ p.normal).normalized()
            total += 1
            if (n.x * c.x + n.y * c.y) / max(rr, 1e-9) > 0.2:
                ok += 1
        r["outward"] = ok / total if total else 0
    return r


def scene_report(label, path):
    objs = list(bpy.context.scene.objects)
    meshes = [o for o in objs if o.type == "MESH"]
    return {
        "label": label,
        "file": str(path),
        "object_types": sorted({o.type for o in objs}),
        "cameras": sum(o.type == "CAMERA" for o in objs),
        "lights": sum(o.type == "LIGHT" for o in objs),
        "meshes": [mesh_report(o) for o in meshes],
        "box": world_box(meshes) if meshes else None,
        "unit_system": bpy.context.scene.unit_settings.system,
    }


def check(rep, height_mm, diameter_mm, *, textures, names=True):
    """Return a list of problems (empty = passed)."""
    problems = []
    if rep["cameras"] or rep["lights"]:
        problems.append("contains cameras or lights")
    if not rep["meshes"]:
        return problems + ["no meshes"]
    lo, hi = rep["box"]
    h = (hi[2] - lo[2]) * 1000
    if abs(lo[2]) > 0.0005:
        problems.append(f"foot is not on the ground (z min {lo[2]:.5f} m)")
    if h < height_mm - 0.5 or h > height_mm + 40:
        problems.append(f"height {h:.1f} mm does not match the {height_mm} mm mug")
    body = [m for m in rep["meshes"] if "body" in m["name"].lower()]
    if names:
        if not body:
            problems.append("no 'Mug body' part")
        if not any(m["name"].startswith("Clay ") for m in rep["meshes"]):
            problems.append("no named clay parts")
    for b in body:
        d = (b["box"][1][0] - b["box"][0][0]) * 1000
        if abs(d - diameter_mm) > 1:
            problems.append(f"body diameter {d:.1f} mm, expected {diameter_mm}")
        if b.get("outward", 0) < 0.95:
            problems.append(f"body wall normals face inward ({b.get('outward')})")
    for m in rep["meshes"]:
        if m["name"].startswith("Clay ") and m["volume"] <= 0:
            problems.append(f"{m['name']} is wound inside out")
    if textures:
        art = [m for m in rep["meshes"] if "artwork" in m["name"].lower()]
        if not art or not any(i["has_data"] for m in art for i in m["images"]):
            problems.append("printed artwork texture is missing")
        handle = [m for m in rep["meshes"] if "handle" in m["name"].lower()]
        if textures == "handle" and not any(i["has_data"] for m in handle for i in m["images"]):
            problems.append("handle artwork texture is missing")
    return problems


def main():
    a = args()
    results = []
    tmp = Path(tempfile.mkdtemp(prefix="claycup-blender-"))
    for f in a.files:
        path = Path(f).resolve()
        empty()
        name = path.name.lower()
        handle_art = "handleart" in name
        if name.endswith((".glb", ".gltf")):
            bpy.ops.import_scene.gltf(filepath=str(path))
            rep = scene_report(path.suffix[1:], path)
            rep["problems"] = check(rep, a.height, a.diameter, textures="handle" if handle_art else True)
            results.append(rep)
            if name.endswith(".glb"):
                # The real Windows converter, then reopen the .blend it saved.
                out = subprocess.run(
                    [sys.executable, str(ROOT / "glb-to-blend.py"), "--", str(path)],
                    capture_output=True,
                    text=True,
                )
                blend = path.with_suffix(".blend")
                rep2 = {"label": "blend (converter)", "file": str(blend), "converter": out.stdout.strip()[-300:]}
                if out.returncode or not blend.exists():
                    rep2["problems"] = ["converter failed: " + (out.stderr or out.stdout)[-500:]]
                else:
                    bpy.ops.wm.open_mainfile(filepath=str(blend))
                    rep2.update(scene_report("blend", blend))
                    rep2["problems"] = check(rep2, a.height, a.diameter, textures="handle" if handle_art else True)
                    imgs = [i for m in rep2["meshes"] for i in m["images"]]
                    if imgs and not all(i["packed"] for i in imgs):
                        rep2["problems"].append("textures are not packed into the .blend")
                results.append(rep2)
        elif name.endswith(".zip"):
            folder = tmp / path.stem
            zipfile.ZipFile(path).extractall(folder)
            obj = next(folder.glob("*.obj"))
            bpy.ops.wm.obj_import(filepath=str(obj), global_scale=0.001, forward_axis="NEGATIVE_Z", up_axis="Y")
            rep = scene_report("obj", obj)
            rep["problems"] = check(rep, a.height, a.diameter, textures=True, names=False)
            if not any(m["name"].lower().startswith("mug-body") for m in rep["meshes"]):
                rep["problems"].append("no Mug-body object in the OBJ")
            results.append(rep)
        elif name.endswith(".stl"):
            bpy.ops.wm.stl_import(filepath=str(path), global_scale=0.001)
            rep = scene_report("stl", path)
            rep["problems"] = check(rep, a.height, a.diameter, textures=False, names=False)
            results.append(rep)
        else:
            results.append({"label": "unknown", "file": str(path), "problems": ["unsupported file"]})
    Path(a.report).write_text(json.dumps({"blender": bpy.app.version_string, "results": results}, indent=1))
    bad = [r for r in results if r.get("problems")]
    for r in results:
        print(r["label"], "OK" if not r.get("problems") else "; ".join(r["problems"]))
    sys.exit(1 if bad else 0)


main()
