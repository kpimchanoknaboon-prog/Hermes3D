"""Crewmate v2 from "Among US [Red]" by YourBoy (Sketchfab, CC-BY-4.0).

blender -b -P blender/crewmate2_build.py -- <src.glb> <out.glb> [preview.png]

- Body faces get a plain white "crew_body" the office tints per agent;
  the visor/rim keep their texture ("crew_visor").
- Rig: root > body, root > leg_l / leg_r, weights by height.
- Clips: idle, walk, sit (sit plays once and holds; the seat is 0.17-0.2
  world high and the crewmate is 0.7 world tall).
- Faces +glTF Z (Blender -Y), feet at 0, 1.0 tall.
"""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]
PREVIEW = args[2] if len(args) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
mw = ob.matrix_world.copy()
ob.parent = None
ob.matrix_world = mw
for o in list(bpy.data.objects):
    if o is not ob:
        bpy.data.objects.remove(o)
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

me = ob.data
vs = [v.co for v in me.vertices]
x0, x1 = min(v.x for v in vs), max(v.x for v in vs)
y0, y1 = min(v.y for v in vs), max(v.y for v in vs)
z0, z1 = min(v.z for v in vs), max(v.z for v in vs)
k = 1.0 / (z1 - z0)
for v in me.vertices:
    v.co = Vector(((v.co.x - (x0 + x1) / 2) * k, (v.co.y - (y0 + y1) / 2) * k, (v.co.z - z0) * k))
me.update()

# --- materials. Body: plain white "crew_body" (no texture: the office tints
# it, the light shades it, so no blotches). Visor/rim: the original texture
# with its red turned black, so any red at the rim's edge reads as rim.
src = bpy.data.images['Image_0']
W, H = src.size
px = list(src.pixels)
def is_red(r, g, b):
    return r > 0.08 and r > g * 1.8 and r > b * 1.8
def is_visor(r, g, b):
    # the black rim, the blue glass, its white highlight
    return max(r, g, b) < 0.18 or b > r + 0.1 or min(r, g, b) > 0.55
out = px[:]
for i in range(0, len(px), 4):
    if is_red(px[i], px[i + 1], px[i + 2]):
        out[i] = out[i + 1] = out[i + 2] = 0.03
visor_img = bpy.data.images.new('crew_visor_tex', W, H, alpha=False)
visor_img.pixels = out
visor_img.pack()

base = me.materials[0]
mat_visor = base.copy(); mat_visor.name = 'crew_visor'
for n in mat_visor.node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image is src:
        n.image = visor_img
mat_body = bpy.data.materials.new('crew_body')
mat_body.use_nodes = True
bsdf = next(n for n in mat_body.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1)
bsdf.inputs['Roughness'].default_value = 0.5
me.materials.clear()
me.materials.append(mat_body)
me.materials.append(mat_visor)
uv = me.uv_layers.active.data
def sample(u, v):
    x = min(W - 1, int((u % 1) * W)); y = min(H - 1, int((v % 1) * H)); i = (y * W + x) * 4
    return px[i], px[i + 1], px[i + 2]
nb = 0
for p in me.polygons:
    votes = sum(1 for l in p.loop_indices if is_visor(*sample(uv[l].uv.x, uv[l].uv.y)))
    cu = sum(uv[l].uv.x for l in p.loop_indices) / p.loop_total
    cv = sum(uv[l].uv.y for l in p.loop_indices) / p.loop_total
    votes += 1 if is_visor(*sample(cu, cv)) else 0
    # the visor sits on the upper body; dark spots lower down (soles) are body
    p.material_index = 1 if votes >= 2 and p.center.z > 0.45 else 0
    nb += p.material_index == 0
print('BODY faces', nb, 'of', len(me.polygons))

# --- rig
vs = [v.co for v in me.vertices]
CROTCH = 0.176
legs = [v for v in vs if v.z < CROTCH - 0.02]
lx = sum(abs(v.x) for v in legs) / len(legs)
ly = sum(v.y for v in legs) / len(legs)
HIP = CROTCH + 0.03
print('LEGS x', round(lx, 3), 'y', round(ly, 3))
arm_data = bpy.data.armatures.new('crew_rig')
arm = bpy.data.objects.new('crew_rig', arm_data)
bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm_data.edit_bones
root = eb.new('root'); root.head = (0, 0, 0); root.tail = (0, 0.15, 0); root.use_deform = False
body = eb.new('body'); body.head = (0, 0, HIP); body.tail = (0, 0, 0.95); body.parent = root
for side, sx in (('leg_l', lx), ('leg_r', -lx)):
    b = eb.new(side); b.head = (sx, ly, HIP); b.tail = (sx, ly, 0.0); b.parent = root
bpy.ops.object.mode_set(mode='OBJECT')
ob.parent = arm
mod = ob.modifiers.new('rig', 'ARMATURE'); mod.object = arm
groups = {n: ob.vertex_groups.new(name=n) for n in ('body', 'leg_l', 'leg_r')}
LO, HI = CROTCH - 0.05, CROTCH + 0.07
for v in me.vertices:
    z = v.co.z
    t = 1.0 if z >= HI else 0.0 if z <= LO else (z - LO) / (HI - LO)
    t = t * t * (3 - 2 * t)
    if v.co.y > ly + 0.1: t = 1.0  # the backpack stays with the body
    # The back of the hip follows the body a little, so sitting doesn't fold it.
    if z > LO and v.co.y > ly:
        t = max(t, min(1.0, (v.co.y - ly) / 0.1) * min(1.0, (z - LO) / (HI - LO) + 0.4))
    leg = 'leg_l' if v.co.x >= 0 else 'leg_r'
    if t > 0: groups['body'].add([v.index], t, 'REPLACE')
    if t < 1: groups[leg].add([v.index], 1 - t, 'REPLACE')

# --- hats (AO, 3 Dec 2026): accessories from "Among Us characters with
# accessories" by Martha_3D (OBJ, 3D-print models). Each hat is fitted onto
# our crewmate's head, cut to ~1500 faces (~3000 tris), given a plain colour, skinned to
# the body bone and exported hidden-by-default as "hat_<id>"; the office
# shows the one picked per agent. HATS_DIR = the unzipped folder.
import os
HATS_DIR = os.environ.get('HATS_DIR')
HEAD_BAND = 0.12   # the top of the head: this far down from its highest point
HAT_MARGIN = 1.04  # hats a touch wider than the head so no skin pokes through
HATS = [
    ('beanie', 'Among Us Astronauta.obj', ['Casco_Astronauta', 'Trayectoria_NURBS'], (0.85, 0.28, 0.28)),
    ('jester', 'Among Us Bufon.obj', ['Duende'], (0.56, 0.27, 0.68)),
    ('cap', 'Among Us Gorra.obj', ['Gorra'], (0.17, 0.44, 0.82)),
    ('glove', 'Among Us Guante.obj', ['Guante'], (0.95, 0.78, 0.29)),
    ('plunger', 'Among Us Destapacaños.obj', ['Destapacaños'], (0.71, 0.21, 0.18)),
    ('egg', 'Among Us Huevito.obj', ['Huevito'], (1.0, 0.95, 0.84)),
    ('paper', 'Among Us Papel de Baño.obj', ['Papel_de_baño'], (0.96, 0.96, 0.96)),
    ('crown', 'Among Us Rey.obj', ['Corona'], (0.95, 0.72, 0.12)),
    ('viking', 'Among Us Vikingo.obj', ['Casco_Vikingo', 'Esfera.002'], (0.66, 0.66, 0.68)),
    ('fez', 'Among Us Arabe.obj', ['Cilindro'], (0.75, 0.22, 0.17)),
    ('hardhat', 'Among Us Ingeniero.obj', ['Casco'], (0.96, 0.77, 0.09)),
    ('antenna', 'Among Us Ojitos.obj', ['Gusano'], (0.2, 0.2, 0.2)),
]
if HATS_DIR:
    cvs = [v.co for v in me.vertices]
    crew_w = max(v.x for v in cvs) - min(v.x for v in cvs)
    for hat_id, fname, names, colour in HATS:
        before = set(bpy.data.objects)
        bpy.ops.wm.obj_import(filepath=os.path.join(HATS_DIR, fname))
        new = [o for o in bpy.data.objects if o not in before]
        parts = [o for o in new if o.name in names]
        # the body: the tallest object standing on the ground
        body_src = max((o for o in new if o not in parts), key=lambda o: o.dimensions.z)
        bv = [body_src.matrix_world @ Vector(c) for c in body_src.bound_box]
        bz0, bz1 = min(v.z for v in bv), max(v.z for v in bv)
        bcx = (min(v.x for v in bv) + max(v.x for v in bv)) / 2
        bcy = (min(v.y for v in bv) + max(v.y for v in bv)) / 2
        k = 1.0 / (bz1 - bz0)
        s = crew_w / ((max(v.x for v in bv) - min(v.x for v in bv)) * k)
        # Fit to the HEAD, not the whole body (AO 3 Dec 2026: the viking hat
        # stuck out behind and the hard hat let the head show through, as the
        # whole-body box, backpack and all, put the hats too far back). Map
        # Martha's body the same way, then move/scale the hat so her head top
        # lands on ours.
        def to_ours(w):
            return Vector(((w.x - bcx) * k * s, (w.y - bcy) * k * s, 1.0 + ((w.z - bz0) * k - 1.0) * s))
        their = [to_ours(body_src.matrix_world @ v.co) for v in body_src.data.vertices]
        def head(points):
            top = max(p.z for p in points)
            pts = [p for p in points if p.z > top - HEAD_BAND]
            xs = [p.x for p in pts]; ys = [p.y for p in pts]
            return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys), top
        hx, hy, hwx, hwy, htop = head(cvs)
        tx, ty, twx, twy, ttop = head(their)
        fx, fy = hwx / twx * HAT_MARGIN, hwy / twy * HAT_MARGIN
        print('HEADFIT', hat_id, 'shift', round(hx - tx, 3), round(hy - ty, 3), 'scale', round(fx, 3), round(fy, 3), 'top', round(htop - ttop, 3))
        for o in parts:
            bpy.context.view_layer.objects.active = o
            if len(o.data.polygons) > 1500:
                m = o.modifiers.new('cut', 'DECIMATE'); m.ratio = 1500 / len(o.data.polygons)
                bpy.ops.object.modifier_apply(modifier=m.name)
            mw = o.matrix_world.copy()
            for v in o.data.vertices:
                p = to_ours(mw @ v.co)
                v.co = Vector((hx + (p.x - tx) * fx, hy + (p.y - ty) * fy, p.z + (htop - ttop)))
            o.matrix_world = Matrix()
        for o in new:
            if o not in parts:
                bpy.data.objects.remove(o)
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts: o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1: bpy.ops.object.join()
        hat = bpy.context.view_layer.objects.active
        hat.name = 'hat_' + hat_id; hat.data.name = 'hat_' + hat_id
        mat = bpy.data.materials.new('hat_' + hat_id); mat.use_nodes = True
        hb = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        hb.inputs['Base Color'].default_value = (*colour, 1); hb.inputs['Roughness'].default_value = 0.55
        mat.diffuse_color = (*colour, 1)  # workbench previews
        hat.data.materials.clear(); hat.data.materials.append(mat)
        for poly in hat.data.polygons: poly.use_smooth = True
        hat.parent = arm
        hm = hat.modifiers.new('rig', 'ARMATURE'); hm.object = arm
        hat.vertex_groups.new(name='body').add(list(range(len(hat.data.vertices))), 1.0, 'REPLACE')
        print('HAT', hat_id, len(hat.data.polygons), 'faces')
    bpy.ops.object.select_all(action='DESELECT')

# --- clips (30 fps)
sc = bpy.context.scene
sc.render.fps = 30
arm.animation_data_create()
pb = arm.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
def key(frame, **pose):
    for name, (loc, rot, scl) in pose.items():
        b = pb[name]
        b.location = loc; b.rotation_euler = rot; b.scale = scl
        b.keyframe_insert('location', frame=frame)
        b.keyframe_insert('rotation_euler', frame=frame)
        b.keyframe_insert('scale', frame=frame)
REST = ((0, 0, 0), (0, 0, 0), (1, 1, 1))
def clip(name, frames):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f, pose in frames:
        full = {n: REST for n in ('root', 'body', 'leg_l', 'leg_r')}
        full.update(pose)
        key(f, **full)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, int(frames[0][0]), act)
    arm.animation_data.action = None
    return act
# Leg bones point down (bone +Y = world -Z); +X rotation swings the foot to
# the back; -X swings it to the front (checked in the preview render).
SW = 0.5
# Bones' local axes: root +Y = world +Y; body +Y = world +Z.
clip('idle', [
    (1, {'body': ((0, 0, 0), (0, 0, 0), (1, 1, 1))}),
    (30, {'body': ((0, 0, 0), (0, 0, 0.03), (1.01, 1.025, 1.01))}),
    (60, {'body': ((0, 0, 0), (0, 0, 0), (1, 1, 1))}),
])
walk = []
for i in range(5):
    f = 1 + i * 6
    s = math.sin(i * math.pi / 2)
    bob = abs(math.cos(i * math.pi / 2)) * 0.025
    walk.append((f, {
        'leg_l': ((0, 0, 0), (SW * s, 0, 0), (1, 1, 1)),
        'leg_r': ((0, 0, 0), (-SW * s, 0, 0), (1, 1, 1)),
        'root': ((0, 0, bob), (0, 0, 0), (1, 1, 1)),
        'body': ((0, 0, 0), (0, 0.06 * s, 0), (1, 1, 1)),
    }))
clip('walk', walk)
# sit: legs straight forward, whole body lifted onto the seat, a small lean back.
SEAT = 0.25       # seat top in body units (0.17-0.2 world / 0.7)
LEG_R = 0.07      # half the leg's thickness
lift = SEAT + LEG_R - HIP
clip('sit', [
    (1, {}),
    (12, {
        'root': ((0, 0, lift), (0, 0, 0), (1, 1, 1)),
        'leg_l': ((0, 0, 0), (-1.5, 0, 0), (1, 1, 1)),
        'leg_r': ((0, 0, 0), (-1.5, 0, 0), (1, 1, 1)),
        'body': ((0, 0, 0), (0.12, 0, 0), (1, 1, 1)),
    }),
])
print('SIT lift', round(lift, 3))

if PREVIEW:
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = "MATERIAL"
    sc.render.resolution_x = 360; sc.render.resolution_y = 360
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.6
    for o in bpy.data.objects:
        if o.name.startswith('hat_') and o.name != os.environ.get('HAT_PREVIEW', 'hat_crown'): o.hide_render = True
    for act_name, frame in (('idle', 1), ('walk', 7), ('sit', 12)):
        arm.animation_data.action = bpy.data.actions[act_name]
        sc.frame_set(frame)
        for view, loc in (('front', (0, -4, 0.55)), ('side', (4, 0, 0.55)), ('back', (2.6, 2.6, 2.6))):
            cam.location = loc
            cam.rotation_euler = (Vector((0, 0, 0.55)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = f'{PREVIEW}_{act_name}_{view}.png'
            bpy.ops.render.render(write_still=True)
    arm.animation_data.action = None

bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True); ob.select_set(True)
for o in bpy.data.objects:
    if o.name.startswith('hat_'): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_skins=True, export_image_format='WEBP', export_draco_mesh_compression_enable=True,
                          export_cameras=False, export_lights=False)
print('EXPORTED', OUT)
