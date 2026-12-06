"""Build the HD Skeld (the paid "Ultimate Among Us Blender Asset Pack") for the office.

blender -b "ultimate-among-us-blender-asset-pack/among us.blend" -P blender/skeld_hd_build.py -- OUT.blend

The pack itself is a bought asset: it stays out of git (see .git/info/exclude),
and so do the .blend and .glb this script makes from it.

Puts the pack's ship on the same world frame as public/models/skeld.glb (the
Sketchfab Skeld, x3.6), so core/skeld.ts keeps its numbers: scale S, shift T,
floor at z 0. Drops the pack's crewmates (rigged, lined up at x -40), its
lights, the sky sphere and the ceiling, shrinks the heaviest meshes and the
textures, then saves OUT.blend for blender/skeld_export.py.
"""
import bpy, sys, os, bmesh
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index('--') + 1]
S = 0.4035                  # pack units -> office units (Reactor..Navigation and the Cafeteria width agree)
FLOOR = -0.854              # the pack's main floor height
T = Vector((-2.85, -0.9, -FLOOR * S))
TRI_BUDGET = 8000           # meshes above this many triangles are decimated towards it
TEX_MAX = 1024

base = os.path.dirname(bpy.data.filepath)
for im in bpy.data.images:
    if im.filepath.startswith('//..\\textures') or im.filepath.startswith('//../textures'):
        im.filepath = os.path.join(base, 'textures', im.filepath.replace('/', '\\').split('\\')[-1])
        im.reload()

# --- drop what the office does not use
drop = set()
for o in bpy.data.objects:
    if o.type in {'ARMATURE', 'LIGHT', 'CAMERA'}: drop.add(o)
    if o.type == 'ARMATURE': drop.update(o.children_recursive)
    if o.name == 'Sphere.001': drop.add(o)
    # the pack's hats and props laid out beside the ship (x < -37)
    if o.type == 'MESH' and max((o.matrix_world @ Vector(v)).x for v in o.bound_box) < -37: drop.add(o)
print('DROP', len(drop), sorted(o.name for o in drop if o.type == 'MESH')[:40])
for o in drop: bpy.data.objects.remove(o, do_unlink=True)

# --- make every mesh real (modifiers applied, curves/text to mesh), then move into the office frame
bpy.ops.object.select_all(action='DESELECT')
for o in list(bpy.context.scene.objects):
    if o.type in {'CURVE', 'FONT', 'SURFACE', 'META'}:
        o.select_set(True)
bpy.context.view_layer.objects.active = next((o for o in bpy.context.scene.objects if o.select_get()), None)
if bpy.context.view_layer.objects.active: bpy.ops.object.convert(target='MESH')
dg = bpy.context.evaluated_depsgraph_get()
M = Matrix.Translation(T) @ Matrix.Scale(S, 4)
tris_before = tris_after = 0
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': continue
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old = o.data; o.data = me
    if old.users == 0: bpy.data.meshes.remove(old)
for o in list(bpy.context.scene.objects):
    if o.type == 'EMPTY':
        continue
    if o.type != 'MESH': continue
    mw = M @ o.matrix_world
    o.parent = None
    o.data = o.data.copy() if o.data.users > 1 else o.data
    o.data.transform(mw)
    o.matrix_world = Matrix.Identity(4)
for o in [o for o in bpy.context.scene.objects if o.type == 'EMPTY']:
    bpy.data.objects.remove(o, do_unlink=True)

# --- the ceiling: faces with the "ceiling" material (they share meshes with floors and walls)
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    idx = {i for i, sl in enumerate(o.material_slots) if sl.material and sl.material.name.lower().startswith('ceiling')}
    if not idx: continue
    bm = bmesh.new(); bm.from_mesh(o.data)
    gone = [f for f in bm.faces if f.material_index in idx]
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(o.data); bm.free()
    print('CEILING', o.name, len(gone))

# --- the shell's floors face down in the pack (fine in Cycles, dark and unwalkable in the office): flip them up
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    floorish = o.name.startswith('Plane') or any(sl.material and 'floor' in sl.material.name.lower() for sl in o.material_slots)
    if not floorish: continue
    bm = bmesh.new(); bm.from_mesh(o.data)
    down = [f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 0.2]
    for f in down: f.normal_flip()
    bm.to_mesh(o.data); bm.free()
    if down: print('FLIPPED', o.name, len(down))

# --- decimate the heavy ones
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    tris_before += n
    # the ship's shell (floors and walls, objects named Plane*) keeps its shape and UVs
    # chairs (Navigation's, Admin's, Security's) lost their shape at the budget: they keep half
    chair = any(sl.material and (sl.material.name == 'Material.008' or 'chair' in sl.material.name.lower())
                for sl in o.material_slots)
    if n > TRI_BUDGET and not o.name.startswith('Plane'):
        d = o.modifiers.new('dec', 'DECIMATE')
        d.ratio = max(0.5, TRI_BUDGET / n) if chair else max(0.15, TRI_BUDGET / n)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='dec')
    tris_after += sum(len(p.vertices) - 2 for p in o.data.polygons)
print('TRIS', tris_before, '->', tris_after)

# --- textures down to TEX_MAX
for im in bpy.data.images:
    if im.size[0] > TEX_MAX or im.size[1] > TEX_MAX:
        k = TEX_MAX / max(im.size)
        im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))
        im.pack()

# --- procedural colours (noise -> colour ramp) do not survive glTF: flatten them to the ramp's
# average colour; a ramp driving Emission Strength becomes a fixed faint glow
def ramp_avg(node):
    els = node.color_ramp.elements
    return tuple(sum(e.color[i] for e in els) / len(els) for i in range(4))
for m in bpy.data.materials:
    if not m.node_tree: continue
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b: continue
    for name in ('Base Color', 'Emission Color', 'Emission Strength'):
        sock = b.inputs[name]
        if not sock.is_linked: continue
        src = sock.links[0].from_node
        if src.type == 'TEX_IMAGE': continue
        val = ramp_avg(src) if src.type == 'VALTORGB' else None
        if src.type == 'VALTORGB' and src.inputs[0].is_linked and src.inputs[0].links[0].from_node.type == 'TEX_IMAGE':
            # an image through a ramp (MedBay's scan screen): the ramp baked into a copy of the image,
            # or the screen's picture is lost to one flat colour
            tex = src.inputs[0].links[0].from_node
            key = tex.image.name + '|ramp|' + m.name
            baked = bpy.data.images.get(key)
            if baked is None:
                w, h = tex.image.size
                px = list(tex.image.pixels)
                out = [0.0] * len(px)
                for q in range(0, len(px), 4):
                    lum = 0.2126 * px[q] + 0.7152 * px[q + 1] + 0.0722 * px[q + 2]
                    c = src.color_ramp.evaluate(lum)
                    out[q:q + 4] = (c[0], c[1], c[2], 1.0)
                baked = bpy.data.images.new(key, w, h); baked.pixels = out; baked.pack()
            node = m.node_tree.nodes.new('ShaderNodeTexImage'); node.image = baked
            if tex.inputs['Vector'].is_linked:
                m.node_tree.links.new(tex.inputs['Vector'].links[0].from_socket, node.inputs['Vector'])
            m.node_tree.links.remove(sock.links[0]); m.node_tree.links.new(node.outputs['Color'], sock)
            print('RAMP BAKED', m.name, name); continue
        if src.type == 'TEX_BRICK':
            # brick floors (MedBay, O2, Reactor, Security): the two brick colours' average
            c1, c2 = src.inputs['Color1'].default_value, src.inputs['Color2'].default_value
            val = tuple((c1[i] + c2[i]) / 2 for i in range(4))
        image = None
        if src.type == 'MIX':
            # "engines hallway": mix(image, dark brown, factor = the image) is mostly the brown;
            # the bare image would make the Security/Reactor hallway floor white
            bin_ = next((i for i in src.inputs if i.enabled and i.name == 'B'), None)
            fac = next((i for i in src.inputs if i.enabled and i.name == 'Factor'), None)
            a = next((i for i in src.inputs if i.enabled and i.name == 'A'), None)
            if bin_ is not None and not bin_.is_linked and fac is not None and fac.is_linked and a is not None \
                    and a.is_linked and fac.links[0].from_node == a.links[0].from_node:
                val = tuple(bin_.default_value)
        if val is None and src.type in ('MIX', 'HUE_SAT', 'MIX_RGB', 'MATH', 'RGB_CURVE', 'BRIGHTCONTRAST'):
            # a tint over an image (engine floors, hallway walls): keep the image itself
            stack, seen = [src], set()
            while stack and image is None:
                n = stack.pop()
                if n in seen: continue
                seen.add(n)
                for i in n.inputs:
                    for l in i.links:
                        if l.from_node.type == 'TEX_IMAGE': image = l.from_node
                        else: stack.append(l.from_node)
        m.node_tree.links.remove(sock.links[0])
        if name == 'Emission Strength': sock.default_value = 0.25
        elif image is not None: m.node_tree.links.new(image.outputs['Color'], sock)
        elif val: sock.default_value = val
        print('FLATTENED', m.name, name)

# --- consoles taller than the low walls (Admin's screens, Security's servers, Comms' racks) hid
# the rooms behind them: squashed down to just above the walls, standing where they stood
TALL_PROPS = ('admin material', 'admin machinery', 'security server', 'comms instrument', 'comms innstrument',
              'commst instrument', 'shields instruments')
PROP_TOP = 0.8
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    mats = [sl.material.name.lower() for sl in o.material_slots if sl.material]
    if not any(any(t in m for t in TALL_PROPS) for m in mats): continue
    zs = [v[2] for v in o.bound_box]; zmin, zmax = min(zs), max(zs)
    if zmax <= PROP_TOP or zmin > 0.3: continue
    k = (PROP_TOP - zmin) / (zmax - zmin)
    o.data.transform(Matrix.Translation((0, 0, zmin)) @ Matrix.Diagonal((1, 1, k, 1)) @ Matrix.Translation((0, 0, -zmin)))
    print('SQUASHED', o.name, round(zmax, 2), '->', PROP_TOP, mats[:2])

# --- the agents' seats (core/skeld.ts SKELD_DESK_SEATS) and the janitors' gate stand on the pack's
# chairs and consoles: those objects do not block the walkable floor (skeld_export.py skips nav_ignore)
SPOTS = [(3.82, 0.819), (4.5, 0.819), (5.18, 0.819), (13.62, -0.531), (-7.5, -1.86), (13.05, -0.68)]
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    xs = [v[0] for v in o.bound_box]; ys = [v[1] for v in o.bound_box]; zs = [v[2] for v in o.bound_box]
    if max(zs) > 0.8 or (max(xs) - min(xs)) > 3 or (max(ys) - min(ys)) > 3: continue
    if any(min(xs) - 0.1 <= x <= max(xs) + 0.1 and min(ys) - 0.1 <= -z <= max(ys) + 0.1 for x, z in SPOTS):
        o['nav_ignore'] = True
        print('NAV_IGNORE', o.name, [s.material.name for s in o.material_slots if s.material][:3])
# a seat's nav cell can still reach under the console in front of it: skeld_export.py opens those cells
bpy.context.scene['nav_force'] = [list(p) for p in SPOTS]

# --- the classic map's look (AO, 4 Dec 2026): low walls, its hull, its glow
WALL_TOP = 0.58             # the classic map's wall height (office units)
WALLISH = ('wall', 'door', 'windows', 'glass')
# pipes and wires that run from the floor up the old high walls: cut with the walls
WALL_CUT = ('hallway pipes', 'engine pipe', 'antenna', 'electricals wire', 'power div wire', 'o2 pipes',
            'pipe reactor', 'pipes weapons')
# the room-name signs stood on the high walls; with low walls they float, so they go
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH' and any(s.material and 'text' in s.material.name.lower() for s in o.material_slots):
        bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': continue
    mats = [s.material.name.lower() if s.material else '' for s in o.material_slots]
    whole = o.name.startswith('Plane') or any(any(w in m for w in WALL_CUT) for m in mats)
    wall_idx = {i for i, m in enumerate(mats) if whole or any(w in m for w in WALLISH)}
    if not wall_idx: continue
    bm = bmesh.new(); bm.from_mesh(o.data)
    faces = [f for f in bm.faces if f.material_index in wall_idx]
    if not any(v.co.z > WALL_TOP for f in faces for v in f.verts):
        bm.free(); continue
    geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, WALL_TOP), plane_no=(0, 0, 1))
    above = [f for f in bm.faces if f.material_index in wall_idx and f.calc_center_median().z > WALL_TOP + 1e-4]
    bmesh.ops.delete(bm, geom=above, context='FACES')
    bm.to_mesh(o.data); bm.free()
# what hung on the high walls (wall screens, wall boxes, lamps) comes down to the low walls instead
# of being cut or dropped (AO, 4 Dec 2026): its top just under the wall top, never into the floor.
# MedBay's wall beds come down too. Anything else left floating above the walls goes.
LOWER = ('electric box', 'power diversion', 'outside lights', 'communications box', 'monitor security')
# MedBay's scan screen stands on its desk at the pack's own height: lowered, it sank into the desk
KEEP_HIGH = ('medbay screen', 'medbay green')
# screens and instruments hung above the low walls (Comms' back wall) come down as one group each
# instead of being dropped, so their layout holds (AO, 4 Dec 2026)
GEAR = ('screen', 'monitor', 'instrument', 'innstrument')
hung = []
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH' or o.name.startswith('Plane'): continue
    mats = [s.material.name.lower() for s in o.material_slots if s.material]
    zs = [v[2] for v in o.bound_box]
    zmin, zmax = min(zs), max(zs)
    if 'bed' in mats and zmin > 0.08:
        o.data.transform(Matrix.Translation((0, 0, -(zmin - 0.06))))
        print('BED', o.name, round(zmin, 2), '->', 0.06); continue
    if zmax <= WALL_TOP + 0.02: continue
    if any(any(w in m for w in KEEP_HIGH) for m in mats): print('KEPT HIGH', o.name); continue
    if any(any(w in m for w in LOWER) for m in mats) and zmin > 0.12:
        drop = min(zmax - (WALL_TOP - 0.01), zmin - 0.03)
        o.data.transform(Matrix.Translation((0, 0, -drop)))
        print('LOWERED', o.name, round(drop, 2), mats[:3])
    elif zmin > WALL_TOP + 0.05:
        if any(any(w in m for w in GEAR) for m in mats): hung.append(o)
        else: bpy.data.objects.remove(o, do_unlink=True)
# hung gear plus the wires and parts beside it, grouped by distance
def centre(o):
    bb = [Vector(v) for v in o.bound_box]; return sum(bb, Vector()) / 8
groups = []
for o in hung:
    g = next((g for g in groups if any((centre(o) - centre(q)).xy.length < 1.0 for q in g)), None)
    if g: g.append(o)
    else: groups.append([o])
for g in groups:
    top = max(max(v[2] for v in o.bound_box) for o in g); low = min(min(v[2] for v in o.bound_box) for o in g)
    # never below what they stand on (Comms' back screens sit on its table: they stay where they are)
    gx0 = min(min(v[0] for v in o.bound_box) for o in g); gx1 = max(max(v[0] for v in o.bound_box) for o in g)
    gy0 = min(min(v[1] for v in o.bound_box) for o in g); gy1 = max(max(v[1] for v in o.bound_box) for o in g)
    support = 0.0
    for q in bpy.context.scene.objects:
        if q.type != 'MESH' or q in g or q.name.startswith('Plane'): continue
        qx = [v[0] for v in q.bound_box]; qy = [v[1] for v in q.bound_box]; qz = max(v[2] for v in q.bound_box)
        if min(qx) < gx1 and max(qx) > gx0 and min(qy) < gy1 and max(qy) > gy0 and qz <= low + 0.05:
            support = max(support, qz)
    drop = max(0.0, min(top - (WALL_TOP - 0.01), low - max(support, 0.12)))
    for o in g: o.data.transform(Matrix.Translation((0, 0, -drop)))
    print('HUNG LOWERED', round(drop, 2), 'support', round(support, 2), [o.name for o in g])
# the Reactor's curved floor grids stand up out of the hallway floor like black tyres
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH' and not o.name.startswith('Plane') and max(v[2] for v in o.bound_box) > 0.1             and [s.material.name for s in o.material_slots if s.material] == ['REACTOR GRID']:
        print('GRID removed', o.name); bpy.data.objects.remove(o, do_unlink=True)
# below the floor (supports, the pack's own blue hull plate): the classic hull replaces them
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': continue
    zmax = max(v[2] for v in o.bound_box)
    names = [s.material.name for s in o.material_slots if s.material]
    # Weapons' pits show their pipes and lights through the open floor: those stay
    pit = any('weapons' in n.lower() for n in names)
    if (zmax < -0.02 and not pit) or names == ['SHIP BLUE']: bpy.data.objects.remove(o, do_unlink=True)
# the hull from the classic map (same world frame): its dark slab with the room openings
CLASSIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models', 'skeld.glb')
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=CLASSIC)
bpy.context.view_layer.update()
new = set(bpy.data.objects) - before
kept = [o for o in new if o.type == 'MESH' and any(m and m.name == '0080_Dar' for m in o.data.materials)
        and min((o.matrix_world @ Vector(v)).z for v in o.bound_box) < -1]
for o in kept:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw; o.name = 'classic_hull'
for o in new - set(kept): bpy.data.objects.remove(o, do_unlink=True)
print('HULL', len(kept))
# the wall tops: one dark lid at wall height over the whole ship except the rooms' floors, so the
# joins between the pack's walls and the classic hull show no gaps (the classic map is one slab too)
def floor_faces_bm(z):
    bm = bmesh.new()
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.name in ('classic_hull', 'wall_lid'): continue
        # props standing in a room (engines, consoles, crates) hide the floor under them: their
        # upward faces count as room too, or the lid would cover them
        prop = not o.name.startswith('Plane') and min(v[2] for v in o.bound_box) < 0.15
        src = bmesh.new(); src.from_mesh(o.data); src.transform(o.matrix_world); src.normal_update()
        for f in src.faces:
            # down to -1: the rooms' pits (Weapons' corners, the engines) are room, not wall top
            if (f.normal.z > 0.9 and -1.0 <= f.calc_center_median().z <= 0.12) or (prop and f.normal.z > 0.3):
                vs = [bm.verts.new((v.co.x, v.co.y, z)) for v in f.verts]
                try: bm.faces.new(vs)
                except ValueError: pass
        src.free()
    return bm
def slab(bm, z0, z1):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    for v in bm.verts: v.co.z = z0
    ext = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    bmesh.ops.translate(bm, vec=(0, 0, z1 - z0), verts=[e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
hull = bpy.data.objects.get('classic_hull')
if hull:
    # drawn on a 3 cm grid (a boolean on this many overlapping faces crashed Blender): a cell is lid
    # when it lies inside the ship's outline and over no room floor or standing prop
    from mathutils.bvhtree import BVHTree
    hb = bmesh.new(); hb.from_mesh(hull.data); hb.transform(hull.matrix_world); hb.normal_update()
    bmesh.ops.delete(hb, geom=[f for f in hb.faces if f.normal.z > -0.9], context='FACES')   # the bottom: the ship's outline
    for v in hb.verts: v.co.z = 0
    outline = BVHTree.FromBMesh(hb)
    xs = [v.co.x for v in hb.verts]; ys = [v.co.y for v in hb.verts]; hb.free()
    fb = floor_faces_bm(0); rooms = BVHTree.FromBMesh(fb); fb.free()
    G = 0.03
    x0, y0 = min(xs), min(ys); nx = int((max(xs) - x0) / G) + 1; ny = int((max(ys) - y0) / G) + 1
    down = Vector((0, 0, -1))
    def inside(x, y):
        p = Vector((x, y, 1))
        return outline.ray_cast(p, down, 2)[0] is not None and rooms.ray_cast(p, down, 2)[0] is None
    # sampled at the grid's corners, then contoured (marching squares, each crossing found by
    # bisection): a cell grid gave the diagonal walls a staircase edge (AO, 4 Dec 2026)
    cx, cy = nx + 1, ny + 1
    cells = bytearray(cx * cy)
    for j in range(cy):
        for i in range(cx):
            if inside(x0 + i * G, y0 + j * G): cells[j * cx + i] = 1
    # small islands (over a crate or a console the footprint missed) are not wall tops
    seen = bytearray(cx * cy); dropped = 0
    for s0 in range(cx * cy):
        if not cells[s0] or seen[s0]: continue
        part = [s0]; seen[s0] = 1; k = 0
        while k < len(part):
            c = part[k]; k += 1; i, j = c % cx, c // cx
            for ni, nj in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if 0 <= ni < cx and 0 <= nj < cy:
                    n = nj * cx + ni
                    if cells[n] and not seen[n]: seen[n] = 1; part.append(n)
        if len(part) * G * G < 1.5:
            for c in part: cells[c] = 0
            dropped += 1
    def crossing(pa, pb):
        # pa is lid, pb is not: the edge between them, 5 halvings (~1 mm)
        if inside(*pb): return ((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)   # a dropped island
        for _ in range(5):
            m = ((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)
            if inside(*m): pa = m
            else: pb = m
        return ((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)
    bm = bmesh.new(); z = WALL_TOP + 0.008
    on = lambda i, j: cells[j * cx + i]
    for j in range(ny):
        i = 0
        while i < nx:
            full = on(i, j) and on(i + 1, j) and on(i, j + 1) and on(i + 1, j + 1)
            if full:
                a = i
                while i < nx and on(i, j) and on(i + 1, j) and on(i, j + 1) and on(i + 1, j + 1): i += 1
                xa, xb, ya, yb = x0 + a * G, x0 + i * G, y0 + j * G, y0 + (j + 1) * G
                bm.faces.new([bm.verts.new((xa, ya, z)), bm.verts.new((xb, ya, z)), bm.verts.new((xb, yb, z)), bm.verts.new((xa, yb, z))])
                continue
            ring = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if any(on(*c) for c in ring):
                pts = []
                for k in range(4):
                    c0, c1 = ring[k], ring[(k + 1) % 4]
                    p0 = (x0 + c0[0] * G, y0 + c0[1] * G); p1 = (x0 + c1[0] * G, y0 + c1[1] * G)
                    if on(*c0): pts.append(p0)
                    if on(*c0) != on(*c1):
                        pts.append(crossing(p0, p1) if on(*c0) else crossing(p1, p0))
                if len(pts) >= 3:
                    try: bm.faces.new([bm.verts.new((px, py, z)) for px, py in pts])
                    except ValueError: pass
            i += 1
    me = bpy.data.meshes.new('wall_lid'); bm.to_mesh(me); bm.free()
    lid = bpy.data.objects.new('wall_lid', me); bpy.context.scene.collection.objects.link(lid)
    me.materials.append(hull.data.materials[0])
    print('LID faces', len(lid.data.polygons), 'islands dropped', dropped)
    # the pack's outside of the ship (Comms' dish and antennas, hull lamps): over neither the classic
    # hull's slab nor a room floor of the pack's shell. The slab has holes where the rooms are, so the
    # slab alone took the Lower Engine, the Reactor core and Navigation's consoles with it.
    sb = bmesh.new()
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or not o.name.startswith('Plane'): continue
        src = bmesh.new(); src.from_mesh(o.data); src.transform(o.matrix_world); src.normal_update()
        for f in src.faces:
            # down to -1: the engines stand in pits ("engine down" floors at -0.82)
            if f.normal.z > 0.9 and -1.0 <= f.calc_center_median().z <= 0.12:
                try: sb.faces.new([sb.verts.new((v.co.x, v.co.y, 0)) for v in f.verts])
                except ValueError: pass
        src.free()
    shell_floor = BVHTree.FromBMesh(sb); sb.free()
    gone = []
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH' or o.name in ('classic_hull', 'wall_lid') or o.name.startswith('Plane'): continue
        bb = [o.matrix_world @ Vector(v) for v in o.bound_box]
        c = Vector((sum(v.x for v in bb) / 8, sum(v.y for v in bb) / 8, 1))
        if outline.ray_cast(c, down, 2)[0] is None and shell_floor.ray_cast(c, down, 2)[0] is None:
            gone.append((o.name, [s.material.name for s in o.material_slots if s.material][:2]))
            bpy.data.objects.remove(o, do_unlink=True)
    print('OUTSIDE removed', len(gone), gone)

# glow: lamps, screens and panels light up like the classic map's emissive parts
GLOW = ('light', 'glow', 'emision', 'screen', 'monitor', 'navigation panel blue', 'medbay green', 'comms green')
for m in bpy.data.materials:
    if not m.node_tree or not any(g in m.name.lower() for g in GLOW): continue
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b: continue
    src = b.inputs['Base Color']
    if src.is_linked: m.node_tree.links.new(src.links[0].from_socket, b.inputs['Emission Color'])
    else: b.inputs['Emission Color'].default_value = src.default_value
    # big lamps glow softly, screens a bit more (the office doubles every emissive and adds bloom)
    # a soft bloom like the classic map (AO, 4 Dec 2026): the small lamps just pass the bloom
    # threshold (0.9, after the office's x2), big glowing surfaces stay under it
    n = m.name.lower()
    big = n in ('shields light 2', 'reactor emision', 'engine glow')
    lamp = any(w in n for w in ('hallway light', 'outside lights', 'shields lights', 'weapons light'))
    b.inputs['Emission Strength'].default_value = 0.3 if big else (0.65 if lamp else 0.5)
    print('GLOW', m.name)
# the pack's own emitters (Security's servers, O2's algae at x7, MedBay and Admin panels) burned white
# under the office's bloom: they keep a faint glow of their own colour, the algae none
for m in bpy.data.materials:
    if not m.node_tree or any(g in m.name.lower() for g in GLOW): continue
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b or b.inputs['Emission Strength'].default_value <= 0: continue
    col = b.inputs['Emission Color']
    if col.is_linked and col.links[0].from_node.type != 'TEX_IMAGE':
        m.node_tree.links.remove(col.links[0])
    if not col.is_linked and tuple(col.default_value[:3]) == (1.0, 1.0, 1.0):
        col.default_value = b.inputs['Base Color'].default_value
    b.inputs['Emission Strength'].default_value = 0.0 if 'algae' in m.name.lower() else 0.25
    print('TAMED', m.name)
# separate Emission shader nodes (Security's servers) export too: same faint glow
for m in bpy.data.materials:
    if not m.node_tree: continue
    for n in m.node_tree.nodes:
        if n.type == 'EMISSION':
            n.inputs['Strength'].default_value = min(n.inputs['Strength'].default_value, 0.2)
            print('TAMED NODE', m.name)
# white lamp bodies (Shields' pillars, Reactor, outside lamps) passed the bloom threshold just by
# catching the top light: a softer grey-blue body, the faint glow stays
for m in bpy.data.materials:
    if m.name.lower() in ('shields light 2', 'outside lights 2', 'reactor emision', 'engine glow', 'material.011'):
        b = m.node_tree and next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b and not b.inputs['Base Color'].is_linked:
            b.inputs['Base Color'].default_value = (0.5, 0.56, 0.62, 1)
            b.inputs['Emission Color'].default_value = (0.5, 0.56, 0.62, 1)
# procedural materials export as flat white (MedBay's floor burned white): plain colours instead
FLAT = {'medbay floor 1': (0.42, 0.5, 0.55), 'medbay floor 2': (0.34, 0.42, 0.47), 'o2 floor': (0.36, 0.4, 0.4),
        'o2 algae': (0.18, 0.4, 0.2), 'hallway light1': (0.75, 0.85, 0.9), 'hallway light 3': (0.75, 0.85, 0.9)}
for m in bpy.data.materials:
    c = FLAT.get(m.name.lower())
    b = m.node_tree and next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not c or not b: continue
    for l in list(b.inputs['Base Color'].links): m.node_tree.links.remove(l)
    b.inputs['Base Color'].default_value = (*c, 1)

mn = Vector((1e9,) * 3); mx = -mn
for o in bpy.context.scene.objects:
    if o.type == 'MESH':
        for v in o.bound_box:
            mn = Vector(map(min, mn, v)); mx = Vector(map(max, mx, v))
print('BOUNDS', tuple(round(x, 2) for x in mn), tuple(round(x, 2) for x in mx))
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
