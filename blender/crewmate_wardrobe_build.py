"""The crewmate with the bought pack's hats and outfits, for the office.

blender -b -t 4 "ultimate-among-us-blender-asset-pack/among us.blend" -P blender/crewmate_wardrobe_build.py -- \
    public/office-assets/models/characters/crewmate2.glb \
    public/office-assets/models/characters/crewmate-wardrobe.glb [preview_dir]

The pack (CGTrader "Ultimate Among Us Blender Asset Pack") is a bought asset:
it stays out of git (see .git/info/exclude), and so does the GLB this script
makes from it. The office loads that GLB when it is there and crewmate2.glb
otherwise.

Takes our crewmate (crewmate2.glb: rig, clips, the 12 hats it already has),
adds the pack's 19 hats as "hat_p<n>" and its 8 outfits as "outfit_<id>",
fitted onto our crewmate and skinned to its rig, all hidden by default, and
writes it all out as one GLB.
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix, geometry

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]
PREVIEW = args[2] if len(args) > 2 else None

# --- the pack's crewmates in their rest pose
for a in [o for o in bpy.data.objects if o.type == 'ARMATURE']:
    a.data.pose_position = 'REST'
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

def world_points(o, mats=None):
    e = o.evaluated_get(dg); me = e.data
    idx = None if mats is None else {i for i, s in enumerate(o.material_slots) if s.material and s.material.name in mats}
    return [e.matrix_world @ me.vertices[v].co for p in me.polygons if idx is None or p.material_index in idx for v in p.vertices]

def baked_copy(o, name):
    """A plain mesh object of o as it stands (modifiers applied, world space)."""
    e = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=dg)
    me.transform(o.matrix_world)
    c = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(c)
    return c

# the pack faces +X; ours faces -Y (glTF +Z): turn the pack's points by -90 degrees
TURN = Matrix.Rotation(-math.pi / 2, 4, 'Z')

PACK_BODY = bpy.data.objects['Cube.128']   # BODY1, the plain crewmate on 'pelvis'
pb = world_points(PACK_BODY)

HATS = {  # pack object -> our id (the number in its material name)
    'Cube.127': 'p1', 'Circle.024': 'p2', 'Circle.023': 'p3', 'Sphere': 'p4', 'Circle.022': 'p5',
    'Circle.021': 'p6', 'Circle.020': 'p7', 'Circle.019': 'p8', 'Circle.018': 'p9', 'Circle.017': 'p11',
    'Circle.016': 'p12', 'Circle.015': 'p13', 'Sphere.002': 'p14', 'BézierCurve.038': 'p15',
    'Sphere.003': 'p16', 'Circle.014': 'p17', 'Cube.092': 'p18', 'Plane.021': 'p19', 'Circle.013': 'p20',
}
OUTFITS = {  # outfit meshes (by their pack armature) -> our id
    'pelvis.002': ('pilot', ['Cube.122']),
    'pelvis.003': ('mechanic', ['Cube.120']),
    'pelvis.004': ('officer', ['Cube.118']),
    'pelvis.005': ('police', ['Cube.116', 'Cube.125']),
    'pelvis.006': ('scientist', ['Cube.114']),
    'pelvis.007': ('suit', ['Cube.112']),
    'pelvis.008': ('flashy', ['Cube.095']),
    'pelvis.009': ('guard', ['Cube.093']),
}
missing = [n for n in list(HATS) + [m for _, ms in OUTFITS.values() for m in ms] if n not in bpy.data.objects]
if missing: raise SystemExit(f'pack objects not found: {missing}')

# bake every cosmetic before our crewmate comes in (its import resets the depsgraph)
hat_src = {hid: baked_copy(bpy.data.objects[n], 'src_hat_' + hid) for n, hid in HATS.items()}
outfit_src = {}
pack_bodies = {}   # oid -> the pack crewmate wearing it, as a plain mesh (for the skin fit)
for arm_name, (oid, parts) in OUTFITS.items():
    body = next(c for c in bpy.data.objects[arm_name].children if c.type == 'MESH'
                and any(s.material and s.material.name.startswith('BODY') for s in c.material_slots))
    outfit_src[oid] = ([baked_copy(bpy.data.objects[p], f'src_outfit_{oid}_{i}') for i, p in enumerate(parts)],
                       world_points(body))
    pack_bodies[oid] = baked_copy(body, f'src_body_{oid}')
# the same cloth again, left untouched on the pack's crewmate: the paint for
# the shells below
clean_cloth = {oid: [baked_copy(bpy.data.objects[p], f'src_clean_{oid}_{i}') for i, p in enumerate(parts)]
               for oid, parts in OUTFITS.values()}
# the hats stand in two columns, each on the head of an unseen crewmate in a row of them
col_x = {}
for hid, c in hat_src.items():
    cx = sum(v.co.x for v in c.data.vertices) / len(c.data.vertices)
    col_x[hid] = 'a' if cx > -40.4 else 'b'
xs_a = [sum(v.co.x for v in c.data.vertices) / len(c.data.vertices) for h, c in hat_src.items() if col_x[h] == 'a']
xs_b = [sum(v.co.x for v in c.data.vertices) / len(c.data.vertices) for h, c in hat_src.items() if col_x[h] == 'b']
xs_a.sort(); xs_b.sort()
COLUMN_SHIFT = xs_b[len(xs_b) // 2] - xs_a[len(xs_a) // 2]
print('HAT COLUMN SHIFT', round(COLUMN_SHIFT, 3))

# --- our crewmate
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC)
ours = [o for o in bpy.data.objects if o not in before]
rig = next(o for o in ours if o.type == 'ARMATURE')
crew = next(o for o in ours if o.type == 'MESH' and any(s.material and s.material.name == 'crew_body' for s in o.material_slots))
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
cb = world_points(crew)

def box(points):
    return Vector([min(p[i] for p in points) for i in range(3)]), Vector([max(p[i] for p in points) for i in range(3)])

HEAD_BAND = 0.12   # of the body's height, from the top
def head(points):
    lo, hi = box(points)
    top = hi.z; pts = [p for p in points if p.z > top - HEAD_BAND * (hi.z - lo.z)]
    a, b = box(pts)
    return (a + b) / 2, b - a, top

pack_lo, pack_hi = box(pb)
our_lo, our_hi = box(cb)
K = (our_hi.z - our_lo.z) / (pack_hi.z - pack_lo.z)   # pack -> ours, uniform
pack_mid = (pack_lo + pack_hi) / 2
def to_ours_uniform(p, origin):
    """A pack point near a crewmate standing at origin (its body box centre): our frame, uniform scale."""
    q = TURN @ Vector((p.x - origin.x, p.y - origin.y, p.z - pack_lo.z))
    return Vector((q.x * K, q.y * K, our_lo.z + q.z * K))
their_head_c, their_head_s, their_top = head([to_ours_uniform(p, pack_mid) for p in pb])
our_head_c, our_head_s, our_top = head(cb)
HAT_MARGIN = 1.04
fx = our_head_s.x / their_head_s.x * HAT_MARGIN
fy = our_head_s.y / their_head_s.y * HAT_MARGIN
our_mid = (our_lo + our_hi) / 2
print('FIT K', round(K, 3), 'head scale', round(fx, 3), round(fy, 3))

def finish(obj, name, budget):
    obj.name = name; obj.data.name = name
    n = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if n > budget:
        m = obj.modifiers.new('cut', 'DECIMATE'); m.ratio = budget / n
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=m.name)
    for poly in obj.data.polygons: poly.use_smooth = True
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    mod = obj.modifiers.new('rig', 'ARMATURE'); mod.object = rig

lifts = {}
for hid, c in hat_src.items():
    origin = Vector((pack_mid.x + (COLUMN_SHIFT if col_x[hid] == 'b' else 0.0),
                     sum(v.co.y for v in c.data.vertices) / len(c.data.vertices), 0))
    for v in c.data.vertices:
        p = to_ours_uniform(v.co, origin)
        v.co = Vector((our_head_c.x + (p.x - their_head_c.x) * fx,
                       our_head_c.y + (p.y - their_head_c.y) * fy,
                       p.z + (our_top - their_top)))
    c.data.update()
    finish(c, 'hat_' + hid, 3000)
    c.vertex_groups.new(name='body').add(list(range(len(c.data.vertices))), 1.0, 'REPLACE')
    lifts[hid] = max(v.co.z for v in c.data.vertices) - our_top
    print('HAT', hid, len(c.data.polygons), 'faces, top above head', round(lifts[hid], 3))

OUTFIT_MARGIN = 1.035   # a shell just outside the body, so the body never shows through
pack_boxes = {}   # oid -> its pack body's box, turned to our frame (undoes this fit later)
for oid, (parts, body_pts) in outfit_src.items():
    b_lo, b_hi = box([TURN @ p for p in body_pts])
    pack_boxes[oid] = (b_lo, b_hi)
    for c in parts:
        for v in c.data.vertices:
            q = TURN @ v.co
            t = Vector([(q[i] - b_lo[i]) / (b_hi[i] - b_lo[i]) for i in range(3)])
            p = Vector([our_lo[i] + t[i] * (our_hi[i] - our_lo[i]) for i in range(3)])
            v.co = Vector((our_mid.x + (p.x - our_mid.x) * OUTFIT_MARGIN,
                           our_mid.y + (p.y - our_mid.y) * OUTFIT_MARGIN, p.z))
        c.data.update()
    bpy.ops.object.select_all(action='DESELECT')
    for c in parts: c.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    finish(obj, 'outfit_' + oid, 6000)
    # the body's weights (body / leg_l / leg_r), from the nearest point of the body
    for g in crew.vertex_groups: obj.vertex_groups.new(name=g.name)
    dt = obj.modifiers.new('weights', 'DATA_TRANSFER'); dt.object = crew
    dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_move_to_index(modifier='weights', index=0)
    bpy.ops.object.modifier_apply(modifier='weights')
    print('OUTFIT', oid, len(obj.data.polygons), 'faces')
print('LIFTS', {k: round(v, 3) for k, v in lifts.items()})

# --- fit everything to our crewmate's actual surface (AO, 5 Dec 2026)
# The box fit above only matches sizes, and our crewmate is shaped unlike
# the pack's: outfits sank up to 8% of the height into the body (legs and
# sides showed through), hats sank into the head or hovered over it.
# Measured against our crewmate's surface at rest:
#   hats     sat down on the head (lowered or raised until they just touch,
#            a little wider if they would perch), then any part still
#            inside the head pushed out to its surface
#   outfits  pushed out of the body and legs to a thin shell over them
# The backpack and visor are left out of the outfits' target: the backpack
# sits over the clothes, the visor in front of the collar.
import bmesh
from mathutils.bvhtree import BVHTree

H = our_hi.z - our_lo.z
HAT_OFFSET = 0.004 * H      # hats: just over the head
OUTFIT_OFFSET = 0.012 * H   # outfits: a thin cloth over the body
SEAT_DEPTH = 0.005 * H      # hats may sink this far at a few points...
SEAT_SHARE = 0.01           # ...this share of their vertices
SEAT_MAX_LIFT = 0.07 * H    # a hat that would need more wraps down the head

def crew_targets():
    """BVH trees of our crewmate at rest: all of it, and body + legs only."""
    me = crew.data; mw = crew.matrix_world
    visor = {i for i, s in enumerate(crew.material_slots) if s.material and s.material.name == 'crew_visor'}
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    seen, parts = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        stack, part = [f], []; seen.add(f.index)
        while stack:
            g = stack.pop(); part.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); stack.append(h)
        parts.append(part)
    depth = our_hi.y - our_lo.y
    allv = [mw @ v.co for v in bm.verts]
    every, body = [], []
    for part in parts:
        polys = [tuple(v.index for v in f.verts) for f in part]
        every += polys
        is_visor = sum(f.material_index in visor for f in part) > len(part) / 2
        is_pack = min(allv[v.index].y for f in part for v in f.verts) > our_mid.y + 0.1 * depth
        if not is_visor and not is_pack: body += polys
    bm.free()
    return BVHTree.FromPolygons(allv, every), BVHTree.FromPolygons(allv, body)

whole_tree, body_tree = crew_targets()

def signed(tree, p):
    loc, normal, _, dist = tree.find_nearest(p)
    if loc is None: return 1e9, None, None
    return (dist if (p - loc).dot(normal) >= 0 else -dist), loc, normal

def world_verts(objs):
    return [(o, i, o.matrix_world @ v.co) for o in objs for i, v in enumerate(o.data.vertices)]

def write_back(entries, positions):
    inv = {}
    for (o, i, _), p in zip(entries, positions):
        m = inv.get(o.name) or inv.setdefault(o.name, o.matrix_world.inverted())
        o.data.vertices[i].co = m @ p
    for o in {e[0] for e in entries}: o.data.update()

def push_out(objs, tree, offset, passes=4):
    """Move every vertex inside (or nearer than offset to) the target out to
    offset over it, then spread the push over the neighbours so the surface
    bends smoothly instead of creasing; the limit is kept after each pass."""
    entries = world_verts(objs)
    start = [p.copy() for _, _, p in entries]
    index = {(o.name, i): k for k, (o, i, _) in enumerate(entries)}
    near = [[] for _ in entries]
    for o in objs:
        for e in o.data.edges:
            a, b = index[(o.name, e.vertices[0])], index[(o.name, e.vertices[1])]
            near[a].append(b); near[b].append(a)
    def limit(pos):
        moved = 0
        for k, p in enumerate(pos):
            s, loc, normal = signed(tree, p)
            if normal is not None and s < offset:
                pos[k] = p + normal * (offset - s); moved += 1
        return moved
    pos = [p.copy() for p in start]
    first = limit(pos)
    for _ in range(passes):
        push = [pos[k] - start[k] for k in range(len(pos))]
        pos = [start[k] + (push[k] + (sum((push[j] for j in near[k]), Vector()) / len(near[k]))) / 2 if near[k] else pos[k]
               for k in range(len(pos))]
        limit(pos)
    write_back(entries, pos)
    return first

def sunk(points, tree, dz):
    lift = Vector((0, 0, dz))
    return sum(signed(tree, p + lift)[0] < -SEAT_DEPTH for p in points)

def seat_lift(points, tree):
    """The least lift (negative: lower) at which the hat only just touches."""
    allowed = SEAT_SHARE * len(points)
    lo, hi = -0.12 * H, SEAT_MAX_LIFT
    if sunk(points, tree, hi) > allowed: return hi
    for _ in range(16):
        mid = (lo + hi) / 2
        if sunk(points, tree, mid) > allowed: lo = mid
        else: hi = mid
    return hi

def widen(points, k):
    return [Vector((our_head_c.x + (p.x - our_head_c.x) * k, our_head_c.y + (p.y - our_head_c.y) * k, p.z)) for p in points]

def hat_groups():
    groups = {}
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        for node in (o.parent, o):
            if node is not None and node.name.startswith('hat_'):
                groups.setdefault(node.name, []).append(o); break
    return groups

def outfit_objects():
    return [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('outfit_')]

def fit_report(tag):
    print('FIT', tag)
    for name, objs in sorted(hat_groups().items()) + [(o.name, [o]) for o in sorted(outfit_objects(), key=lambda o: o.name)]:
        tree = body_tree if name.startswith('outfit_') else whole_tree
        values = [signed(tree, p)[0] for _, _, p in world_verts(objs)]
        inside = [s for s in values if s < -0.001 * H]
        print(f'  {name:18s} inside {len(inside):5d} deepest {100 * -min(values + [0]) / H:5.2f}% '
              f'closest {100 * min(values) / H:6.2f}%')

fit_report('before')
# The pack's hats came out big beside ours (the top hat 1.6x as wide as
# the body) (AO, 6 Dec 2026). What fits round the head stays as it is, so
# they still sit down on it; what reaches out past the head (brims, crests)
# comes in by half, and what stands above the head drops to 3/4.
PACK_HAT_OUT = 0.5
PACK_HAT_UP = 0.75
def shrink(points):
    rx, ry = our_head_s.x / 2, our_head_s.y / 2
    out = []
    for p in points:
        dx, dy = p.x - our_head_c.x, p.y - our_head_c.y
        r = math.hypot(dx / rx, dy / ry)
        k = (1 + (r - 1) * PACK_HAT_OUT) / r if r > 1 else 1.0
        z = our_top + (p.z - our_top) * PACK_HAT_UP if p.z > our_top else p.z
        out.append(Vector((our_head_c.x + dx * k, our_head_c.y + dy * k, z)))
    return out

for name, objs in sorted(hat_groups().items()):
    entries = world_verts(objs)
    points = [p for _, _, p in entries]
    pack_hat = name[len('hat_'):] in HATS.values()
    if pack_hat: points = shrink(points)
    k, dz = 1.0, seat_lift(points, whole_tree)
    # It would perch on top: a little wider (at most 15%) so it sits down.
    # Not the pack's hats: that would undo their shrinking.
    while not pack_hat and dz > 0.035 * H and k < 1.15:
        k = round(k + 0.03, 2)
        dz = seat_lift(widen(points, k), whole_tree)
    if dz >= SEAT_MAX_LIFT - 1e-6:
        # It wraps down round the head (hair with a beard): lifting it off
        # would leave it standing on top, and pushing it out spreads the
        # beard over the visor. It is left as the box fit placed it, the
        # beard tucked away behind the visor.
        print(f'WRAP {name}: left as it is')
        continue
    moved = widen(points, k) if k != 1.0 else points
    write_back(entries, [p + Vector((0, 0, dz)) for p in moved])
    pushed = push_out(objs, whole_tree, HAT_OFFSET)
    print(f'SEAT {name}: lift {100 * dz / H:+.2f}% wider x{k:.2f}, {pushed} vertices pushed out')
def body_weights(obj):
    """The body's bone weights (body / leg_l / leg_r), each vertex from the
    nearest point of the body as it now stands, so the cloth over a leg
    moves with that leg."""
    for g in list(obj.vertex_groups): obj.vertex_groups.remove(g)
    for g in crew.vertex_groups: obj.vertex_groups.new(name=g.name)
    dt = obj.modifiers.new('weights', 'DATA_TRANSFER'); dt.object = crew
    dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_move_to_index(modifier='weights', index=0)
    bpy.ops.object.modifier_apply(modifier='weights')

OUTFIT_MIN = 0.009 * H   # the thinnest the cloth may lie over the body

def skin_fit(obj, oid):
    """Lay the outfit on our body as it lies on the pack's crewmate: the box
    fit above only matched sizes, so where the bodies differ in shape the
    cloth came out smaller than ours (the body bulged out of it). Each
    vertex is taken back to where it was on the pack (undoing that box
    fit), measured there (the nearest point of the pack body and how far
    off it the cloth lies), and put at the same point of our body, the same
    distance off."""
    b_lo, b_hi = pack_boxes[oid]
    pack = pack_bodies[oid]
    pack_tree = BVHTree.FromPolygons([TURN @ v.co for v in pack.data.vertices],
                                     [tuple(p.vertices) for p in pack.data.polygons])
    span, ours = b_hi - b_lo, our_hi - our_lo
    entries = world_verts([obj])
    out = []
    for _, _, p in entries:
        # undo the box fit: back to the pack, in our frame's axes
        flat = Vector((our_mid.x + (p.x - our_mid.x) / OUTFIT_MARGIN,
                       our_mid.y + (p.y - our_mid.y) / OUTFIT_MARGIN, p.z))
        q = Vector([b_lo[i] + (flat[i] - our_lo[i]) / ours[i] * span[i] for i in range(3)])
        s, loc, normal = signed(pack_tree, q)
        if normal is None:
            out.append(p); continue
        anchor = Vector([our_lo[i] + (loc[i] - b_lo[i]) / span[i] * ours[i] for i in range(3)])
        _, on_ours, our_normal = signed(body_tree, anchor)
        out.append(on_ours + our_normal * max(s * K, OUTFIT_MIN))
    write_back(entries, out)

for o in outfit_objects():
    oid = o.name[len('outfit_'):]
    skin_fit(o, oid)
    pushed = push_out([o], body_tree, OUTFIT_MIN)
    body_weights(o)
    print(f'CLOTH {o.name}: laid on the body, {pushed} vertices pushed out after, weights again')
fit_report('after')

# --- outfits as a shell of our own crewmate (AO, 6 Dec 2026)
# However well the pack's cloth is bent onto our crewmate, the two bodies
# are shaped differently: the back of the legs showed through, and the
# shoes and collar stretched into streaks. So each outfit is now a copy of
# our own body's lower half, a thin step out from it, skinned exactly as
# the body is (it cannot leave a gap in any pose), and painted by baking
# the fitted pack cloth onto it. The fitted cloth above is only the paint.
SHELL_OFFSET = 0.012 * H   # how far the shell stands off the body

def body_shell(oid, cloth):
    """Our crewmate's body faces that this outfit covers, a step out."""
    shell = crew.copy(); shell.data = crew.data.copy()
    bpy.context.scene.collection.objects.link(shell)
    shell.name = shell.data.name = 'shell_' + oid
    for m in [m for m in shell.modifiers if m.type != 'ARMATURE']: shell.modifiers.remove(m)
    mw = shell.matrix_world
    cloth_pts = [cloth.matrix_world @ v.co for v in cloth.data.vertices]
    visor = {i for i, s in enumerate(shell.material_slots) if s.material and s.material.name == 'crew_visor'}
    bm = bmesh.new(); bm.from_mesh(shell.data)
    bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    # the backpack: the island behind the body (as in crew_targets)
    seen, pack_faces = set(), set()
    depth = our_hi.y - our_lo.y
    for f in bm.faces:
        if f.index in seen: continue
        stack, part = [f], []; seen.add(f.index)
        while stack:
            g = stack.pop(); part.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); stack.append(h)
        if min((mw @ v.co).y for g in part for v in g.verts) > our_mid.y + 0.1 * depth:
            pack_faces |= {g.index for g in part}
    # the cloth's top edge all round, as a smooth line: the highest point of
    # the fitted cloth in each of 48 directions round the body, eased
    BINS = 48
    def azimuth(p):
        return (math.atan2(p.y - our_mid.y, p.x - our_mid.x) / (2 * math.pi)) % 1.0
    top = [None] * BINS
    for p in cloth_pts:
        b = int(azimuth(p) * BINS) % BINS
        top[b] = p.z if top[b] is None else max(top[b], p.z)
    known = [z for z in top if z is not None]
    top = [z if z is not None else min(known) for z in top]
    for _ in range(2):
        top = [(top[i - 1] + 2 * top[i] + top[(i + 1) % BINS]) / 4 for i in range(BINS)]
    def edge_at(p):
        t = azimuth(p) * BINS - 0.5
        i = math.floor(t); f = t - i
        return top[i % BINS] * (1 - f) + top[(i + 1) % BINS] * f
    over = lambda v: (mw @ v.co).z > edge_at(mw @ v.co)
    def cut():
        """Drop the visor, the backpack and every face wholly over the edge."""
        bmesh.ops.delete(bm, context='FACES', geom=[
            f for f in bm.faces if f.material_index in visor or f.index in pack_faces
            or all(over(v) for v in f.verts)])
    cut()
    # Points that share a place (the model's seams) become one, or pushing
    # them out along their own normals would open the seams into cracks.
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    # one cut more, so the cloth's pattern follows it closely (the weights
    # are carried over to the new points), then the edge again, finer
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    bm.faces.ensure_lookup_table(); pack_faces = set()
    cut()
    # the points still over the edge slide down onto it, over the body, so
    # the cloth ends in a clean line instead of the faces' saw teeth
    inv = mw.inverted()
    for v in bm.verts:
        p = mw @ v.co
        z = edge_at(p)
        if p.z > z:
            loc, _, _, _ = body_tree.find_nearest(Vector((p.x, p.y, z)))
            if loc is not None: v.co = inv @ Vector((loc.x, loc.y, z))
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * SHELL_OFFSET   # the copy's scale is 1
    bm.to_mesh(shell.data); bm.free()
    shell.data.materials.clear()
    while shell.data.uv_layers: shell.data.uv_layers.remove(shell.data.uv_layers[0])
    for poly in shell.data.polygons: poly.use_smooth = True
    return shell

BAKE_PX = 1024

def pack_proxy(shell, oid):
    """The shell moved onto the pack's crewmate, point for point (same UVs):
    each vertex to where it sits in the body's box, then to the nearest
    point of the pack body. In the pack's size, turned to our axes."""
    b_lo, b_hi = pack_boxes[oid]
    pack = pack_bodies[oid]
    pack_tree = BVHTree.FromPolygons([TURN @ v.co for v in pack.data.vertices],
                                     [tuple(p.vertices) for p in pack.data.polygons])
    span, ours = b_hi - b_lo, our_hi - our_lo
    me = shell.data.copy()
    mw = shell.matrix_world
    for v in me.vertices:
        p = mw @ v.co
        q = Vector([b_lo[i] + (p[i] - our_lo[i]) / ours[i] * span[i] for i in range(3)])
        loc, _, _, _ = pack_tree.find_nearest(q)
        v.co = loc if loc is not None else q
    me.update()
    return bpy.data.objects.new('src_proxy_' + oid, me), span.z

def paint_shell(shell, oid):
    """The pack's own cloth, as it lies on the pack's crewmate, baked onto
    the shell's own UVs through its proxy there: sharp to the pixel, where
    reading the cloth's UVs per vertex left saw-toothed pattern edges.
    The bake runs in a scene of its own (only the cloth and the proxy), on
    4 CPU threads, one sample: colour only, no light. In the pack's full
    scene a bake froze the PC (AO, 6 Dec 2026)."""
    me = shell.data
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = shell; shell.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new('outfit_' + oid, BAKE_PX, BAKE_PX, alpha=False)
    mat = bpy.data.materials.new('outfit_' + oid); mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nodes.new('ShaderNodeTexImage'); tex.image = img
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    nodes.active = tex
    me.materials.clear(); me.materials.append(mat)

    proxy, pack_h = pack_proxy(shell, oid)
    parts = clean_cloth[oid]
    for c in parts: c.data.transform(TURN); c.data.update()
    scene = bpy.data.scenes.new('bake_' + oid)
    for o in parts + [proxy]: scene.collection.objects.link(o)
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'; scene.cycles.samples = 1
    scene.render.threads_mode = 'FIXED'; scene.render.threads = 4
    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.cage_extrusion = 0.10 * pack_h     # rays start outside the cloth...
    bake.max_ray_distance = 0.30 * pack_h   # ...and come in to it
    bake.margin = 8
    layer = scene.view_layers[0]
    with bpy.context.temp_override(scene=scene, view_layer=layer, active_object=proxy,
                                   object=proxy, selected_objects=parts + [proxy]):
        for o in parts + [proxy]: o.select_set(True, view_layer=layer)
        layer.objects.active = proxy
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    img.pack()
    bpy.data.scenes.remove(scene)
    bpy.data.objects.remove(proxy, do_unlink=True)

rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
for cloth in outfit_objects():
    oid = cloth.name[len('outfit_'):]
    cloth.modifiers.clear()   # the cloth as fitted, at rest: where the shell is kept
    shell = body_shell(oid, cloth)
    paint_shell(shell, oid)
    bpy.data.objects.remove(cloth, do_unlink=True)
    shell.name = shell.data.name = 'outfit_' + oid
    print(f'SHELL outfit_{oid}: {len(shell.data.polygons)} faces')

rig.data.pose_position = 'POSE'

# --- preview: each item on our crewmate, front 3/4 view
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    keep = set(ours) | {o for o in bpy.data.objects if o.name.startswith(('hat_', 'outfit_'))}
    for o in bpy.data.objects:
        if o not in keep: o.hide_render = True
    # Cycles on 4 CPU threads: EEVEE's GPU renders crashed the graphics
    # driver here, and a full-speed bake froze the whole PC (AO, 6 Dec 2026)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 16
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 4
    sc.render.resolution_x = 300; sc.render.resolution_y = 340
    cam = bpy.data.objects.new('pv_cam', bpy.data.cameras.new('pv_cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.9 * (our_hi.z - our_lo.z)
    t = Vector((our_mid.x, our_mid.y, our_lo.z + 0.62 * (our_hi.z - our_lo.z)))
    cam.location = t + Vector((1.6, -2.6, 1.4)) * (our_hi.z - our_lo.z)
    cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('pv_sun', bpy.data.lights.new('pv_sun', 'SUN')); sc.collection.objects.link(sun)
    sun.data.energy = 3; sun.rotation_euler = (math.radians(40), 0, math.radians(30))
    w = bpy.data.worlds.new('pv_w'); sc.world = w; w.use_nodes = True
    bg = next((n for n in w.node_tree.nodes if n.type == 'BACKGROUND'), None)
    if bg: bg.inputs[0].default_value = (0.5, 0.52, 0.58, 1)
    items = sorted(o.name for o in bpy.data.objects if o.name.startswith(('hat_', 'outfit_')))
    for name in items:
        for o in bpy.data.objects:
            if o.name.startswith(('hat_', 'outfit_')): o.hide_render = o.name != name
        sc.render.filepath = os.path.join(PREVIEW, name + '.png')
        bpy.ops.render.render(write_still=True)

# --- export: our crewmate, its old hats and the new things
for o in [o for o in bpy.data.objects if o.name.startswith('src_')]:
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for o in ours: o.select_set(True)
for o in bpy.data.objects:
    if o.name.startswith(('hat_', 'outfit_')): o.select_set(True); o.hide_render = False
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_image_format='WEBP', export_draco_mesh_compression_enable=True,
                          export_cameras=False, export_lights=False)
print('EXPORTED', OUT)
