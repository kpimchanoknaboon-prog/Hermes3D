"""Build public/office-assets/symbols/symbols.glb: the little 3D symbols that
pop up beside an agent's name in the office (talking, working, done) and
its "good bot" hearts. Run headless:

  blender -b -P blender/symbols_build.py -- <source dir> <out.glb> [preview dir]

Each source is a Sketchfab download (CC-BY-4.0; authors in
src/features/retro-office/objects/agentSymbols.tsx). Every one is joined
into a single mesh, merged and decimated to a light poly count, turned to
face the camera (-Y here, +Z in three.js), centred on the origin and scaled
so its largest side is 1. Materials are left plain: the app colours and
outlines them. With a preview dir, a front render of each is written there.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

src, out, *rest = sys.argv[sys.argv.index("--") + 1 :]
preview = rest[0] if rest else None

# name: (file, target triangles, extra rotation (x, y, z) degrees, split dots)
# With "split dots", the small loose parts (the typing dots) get their own
# material "dots" and the rest "body", so the app can colour them apart.
SYMBOLS = {
    "typing": ("typing_bubble_3d_icon.glb", 5000, (90, 0, 0), True),
    "cloud": ("cloudsculpt2.glb", 1800, (0, 0, 0), False),
    "thumb": ("thumb-up.fbx.glb", 2600, (0, 0, 0), False),
    "heart": ("heart_symbol_3d.glb", 600, (0, 0, 0), False),
}


def split_dots(obj):
    """Small loose parts -> material "dots", the rest -> "body"."""
    me = obj.data
    me.materials.clear()
    for label, colour in (("body", (1, 1, 1, 1)), ("dots", (0.02, 0.02, 0.03, 1))):
        mat = bpy.data.materials.get(label) or bpy.data.materials.new(label)
        mat.diffuse_color = colour
        me.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(me)
    seen = set()
    parts = []
    for face in bm.faces:
        if face.index in seen:
            continue
        stack, part = [face], []
        seen.add(face.index)
        while stack:
            f = stack.pop()
            part.append(f)
            for edge in f.edges:
                for other in edge.link_faces:
                    if other.index not in seen:
                        seen.add(other.index)
                        stack.append(other)
        parts.append(part)
    sizes = []
    for part in parts:
        pts = [v.co for f in part for v in f.verts]
        sizes.append(max(max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)))
    biggest = max(sizes)
    dots = 0
    big = parts[sizes.index(biggest)]
    mid_z = sum(v.co.z for f in big for v in f.verts) / sum(len(f.verts) for f in big)
    for part, size in zip(parts, sizes):
        # The dots sit in a row across the middle; a small part low down is
        # the tail.
        centre_z = sum(v.co.z for f in part for v in f.verts) / sum(len(f.verts) for f in part)
        small = size < biggest * 0.35 and abs(centre_z - mid_z) < biggest * 0.15
        dots += small
        for f in part:
            f.material_index = 1 if small else 0
    if dots == 0:
        # One piece with the dots sunk into its face (the typing bubble): the
        # faces of the dot row that lie behind the front surface (-Y).
        front = min(v.co.y for v in bm.verts)
        for f in bm.faces:
            c = f.calc_center_median()
            if front + 0.012 < c.y < 0 and abs(c.x) < 0.32 and 0.0 < c.z < 0.2:
                f.material_index = 1
                dots += 1
    bm.to_mesh(me)
    bm.free()
    print(f"[symbols] {obj.name}: {len(parts)} parts, {dots} dot faces")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def bounds(obj):
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices]
    mn = Vector([min(p[i] for p in pts) for i in range(3)])
    mx = Vector([max(p[i] for p in pts) for i in range(3)])
    return mn, mx


built = []
for name, (file, target, rot, dotted) in SYMBOLS.items():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, file))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    select_only(meshes)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    select_only(meshes)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = f"sym_{name}"

    # Weld the split vertices so the decimator keeps the surface closed.
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=max(obj.dimensions) * 1e-4)
    bpy.ops.object.mode_set(mode="OBJECT")
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris > target:
        dec = obj.modifiers.new("decimate", "DECIMATE")
        dec.ratio = target / tris
        bpy.ops.object.modifier_apply(modifier=dec.name)

    # Straight on the mesh: transform_apply skips a mesh the importer left shared.
    obj.data.transform(Euler([math.radians(a) for a in rot]).to_matrix().to_4x4())
    mn, mx = bounds(obj)
    centre = (mn + mx) / 2
    size = max(mx - mn)
    for v in obj.data.vertices:
        v.co = (v.co - centre) / size
    bpy.ops.object.shade_smooth()
    obj.location = (0, 0, 0)
    if dotted:
        split_dots(obj)
    after = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"[symbols] {name}: {tris} -> {after} tris, materials {[m.name for m in obj.data.materials]}")
    built.append(obj)

if preview:
    os.makedirs(preview, exist_ok=True)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.3
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0, -5, 0)
    cam.rotation_euler = (math.radians(90), 0, 0)
    scene.camera = cam
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "MATERIAL"
    scene.render.resolution_x = scene.render.resolution_y = 256
    for obj in built:
        for other in built:
            other.hide_render = other is not obj
        scene.render.filepath = os.path.join(preview, f"{obj.name}.png")
        bpy.ops.render.render(write_still=True)
        # and from the side, to see its depth
        cam.location = (5, 0, 0)
        cam.rotation_euler = (math.radians(90), 0, math.radians(90))
        scene.render.filepath = os.path.join(preview, f"{obj.name}_side.png")
        bpy.ops.render.render(write_still=True)
        cam.location = (0, -5, 0)
        cam.rotation_euler = (math.radians(90), 0, 0)
    bpy.data.objects.remove(cam)

select_only(built)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_texcoords=False,
    export_materials="EXPORT",
)
print("[symbols] wrote", out)
