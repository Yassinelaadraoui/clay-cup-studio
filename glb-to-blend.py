"""Local Clay Cup Studio converter. Invoke via the Windows launcher."""
import sys
from pathlib import Path
import bpy

source = Path(sys.argv[sys.argv.index("--") + 1]).resolve(strict=True)
if source.suffix.lower() not in {".glb", ".gltf"}:
    raise SystemExit("Choose a GLB or glTF model.")
target = source.with_suffix(".blend")
if target.exists():
    for n in range(2, 10000):
        candidate = source.with_name(f"{source.stem} ({n}).blend")
        if not candidate.exists():
            target = candidate
            break
    else:
        raise SystemExit("Too many Blender files with this name.")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError("The model did not import any meshes.")
bpy.ops.file.pack_all()
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.clip_start = 0.001
            space.clip_end = 100
            space.region_3d.view_distance = 0.24
            space.region_3d.view_location = (0.006, 0, 0.045)
            space.shading.type = "MATERIAL"
bpy.ops.wm.save_as_mainfile(filepath=str(target), check_existing=True)
print(f"Clay Cup Studio saved: {target}")
