"""Floor shadows for the HD Skeld, like the classic map's painted-in shading.

blender -b blender/skeld_hd.blend -P blender/skeld_hd_ao.py

Copies every floor face into one mesh ("floor_shadow") a few millimetres
above the floor, bakes ambient occlusion onto it (walls, crates, consoles and
the hull darken the floor near them) and turns that into a black, see-through
layer: dark where something stands close, clear in the open. Saves the .blend.
"""
import bpy, bmesh
import numpy as np

SIZE = 2048
DIST = 0.55          # how far the shading reaches (office units)
LIFT = 0.004
MAX_ALPHA = 0.72
GAIN = 1.5

sc = bpy.context.scene
old = bpy.data.objects.get('floor_shadow')
if old: bpy.data.objects.remove(old, do_unlink=True)

# --- every floor face of the ship in one mesh
bm = bmesh.new()
for o in sc.objects:
    if o.type != 'MESH' or o.name == 'classic_hull' or not o.visible_get(): continue
    src = bmesh.new(); src.from_mesh(o.data); src.transform(o.matrix_world)
    src.normal_update()
    keep = [f for f in src.faces if f.normal.z > 0.9 and -0.4 <= f.calc_center_median().z <= 0.12]
    vmap = {}
    for f in keep:
        vs = []
        for v in f.verts:
            if v not in vmap: vmap[v] = bm.verts.new((v.co.x, v.co.y, v.co.z + LIFT))
            vs.append(vmap[v])
        try: bm.faces.new(vs)
        except ValueError: pass
    src.free()
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
me = bpy.data.meshes.new('floor_shadow'); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('floor_shadow', me); sc.collection.objects.link(ob)
print('FLOOR FACES', len(me.polygons))

# --- lightmap UVs
me.uv_layers.new(name='UVMap')
for o in sc.objects: o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.002, area_weight=1.0, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')

# --- bake AO
img = bpy.data.images.new('floor_shadow_ao', SIZE, SIZE, alpha=True)
mat = bpy.data.materials.new('floor_shadow'); mat.use_nodes = True
nt = mat.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; nt.nodes.active = tex
me.materials.append(mat)
try: sc.render.engine = 'CYCLES'
except TypeError as e: print('ENGINE', e)
sc.cycles.device = 'CPU'; sc.cycles.samples = 64
sc.world = sc.world or bpy.data.worlds.new('w')
sc.world.light_settings.distance = DIST
sc.render.bake.margin = 4
bpy.ops.object.bake(type='AO')
print('BAKED')

# --- AO (1 open .. 0 closed in) -> black with alpha
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
ao = px[:, 0]
out = np.zeros_like(px)
out[:, 3] = np.clip((1 - ao) * GAIN, 0, MAX_ALPHA)
img.pixels[:] = out.ravel()
img.pack()
print('ALPHA mean', round(float(out[:, 3].mean()), 3), 'max', round(float(out[:, 3].max()), 3))

# --- the material the office gets: black, see-through by the baked alpha, unlit-looking
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
bsdf.inputs['Roughness'].default_value = 1.0
if 'Specular IOR Level' in bsdf.inputs: bsdf.inputs['Specular IOR Level'].default_value = 0.0
try: mat.surface_render_method = 'BLENDED'
except Exception: mat.blend_method = 'BLEND'
bpy.ops.wm.save_mainfile(compress=True)
