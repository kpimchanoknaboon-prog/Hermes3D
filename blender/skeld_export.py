"""Export the Skeld from blender/skeld.blend as it is (AO edits it by hand).

blender -b blender/skeld.blend -P blender/skeld_export.py -- out.glb out-ground.json
Prints the chair seats (au_set_*_chair, world x/z) for core/skeld.ts, rays
the walkable floor with the desk sets hidden, blocks each desk top, keeps
the area that holds the chairs, and exports Draco + WebP.
"""
import bpy, sys, json
from mathutils import Vector

OUTGLB, OUTJSON = sys.argv[sys.argv.index('--') + 1:]
sc = bpy.context.scene
W = 72
chairs = sorted(o for o in bpy.data.objects if o.name.startswith('au_set_') and o.name.endswith('_chair'))
chairs = sorted(chairs, key=lambda o: o.name)
seats = []
for o in chairs:
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    x = sum(v.x for v in bb) / 8; z = -sum(v.y for v in bb) / 8
    seats.append((round(x, 3), round(z, 3)))
print('SEATS', seats)
for o in bpy.data.objects:
    if o.name.startswith('au_set_'): o.hide_viewport = True
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
h = [None] * W * W
for r in range(W):
    for c in range(W):
        wx = (c + 0.5) * 0.45 - 16.2; wz = (r + 0.5) * 0.45 - 16.2
        ok = True; zs = []
        for dx in (-0.06, 0, 0.06):
            for dz in (-0.06, 0, 0.06):
                hit, loc, nrm, _, _, _ = sc.ray_cast(dg, Vector((wx + dx, -(wz + dz), 30)), Vector((0, 0, -1)))
                if not hit or not (-0.4 <= loc.z <= 0.12) or nrm.z < 0.9: ok = False; break
                zs.append(loc.z)
            if not ok: break
        if ok: h[r * W + c] = round(max(zs), 3)
for o in bpy.data.objects:
    if o.name.startswith('au_set_'): o.hide_viewport = False
cell = lambda x, z: int((z + 16.2) / 0.45) * W + int((x + 16.2) / 0.45)
# desk tops: every cell under a desk's footprint except the chair's own
for o in bpy.data.objects:
    if not (o.name.startswith('au_set_') and o.name.endswith('_desk')): continue
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    x0, x1 = min(v.x for v in bb), max(v.x for v in bb); z0, z1 = min(-v.y for v in bb), max(-v.y for v in bb)
    for r in range(W):
        for c in range(W):
            wx = (c + 0.5) * 0.45 - 16.2; wz = (r + 0.5) * 0.45 - 16.2
            if x0 - 0.05 < wx < x1 + 0.05 and z0 - 0.05 < wz < z1 + 0.05: h[r * W + c] = None
for x, z in seats:
    i = cell(x, z)
    cy = z / 0.018 + 900
    print('chair', (x, z), 'walkable' if h[i] is not None else 'NOT WALKABLE', 'canvas y mod 25 =', round(cy % 25, 1), '(need >= 20)')
ids = [-1] * W * W; comps = []
for s in range(W * W):
    if h[s] is None or ids[s] >= 0: continue
    st = [s]; ids[s] = len(comps); cells = []
    while st:
        i = st.pop(); cells.append(i); c, r = i % W, i // W
        for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nc, nr = c + dc, r + dr
            if 0 <= nc < W and 0 <= nr < W:
                j = nr * W + nc
                if h[j] is not None and ids[j] < 0: ids[j] = len(comps); st.append(j)
    comps.append(cells)
comps.sort(key=len, reverse=True); main = set(comps[0])
print('AREAS', [len(c) for c in comps[:6]])
H = [h[i] if i in main else None for i in range(W * W)]; K = [3 if i in main else 0 for i in range(W * W)]
# Wall clearance (AO, 6 Dec 2026): a cell is walkable when its middle is
# floor, but a wall can stand a few cm off it and the agent standing there
# sank into it. Per cell: the point within it farthest from walls and props
# (o: world dx, dz) and how far that is from them (c: cm, up to 30). Agents
# walk through those points and paths keep off cells under 25 cm.
import math
floor_cache = {}
def floor_at(x, z):
    key = (round(x, 3), round(z, 3))
    if key not in floor_cache:
        hit, loc, nrm, _, _, _ = sc.ray_cast(dg, Vector((x, -z, 30)), Vector((0, 0, -1)))
        floor_cache[key] = bool(hit and -0.4 <= loc.z <= 0.12 and nrm.z >= 0.9)
    return floor_cache[key]
DIRS = [(math.cos(i * math.pi / 8), math.sin(i * math.pi / 8)) for i in range(16)]
def clearance(x, z):
    if not floor_at(x, z): return 0.0
    best = 0.0
    for r in (0.05, 0.1, 0.15, 0.2, 0.25, 0.3):
        if all(floor_at(x + r * cx, z + r * cz) for cx, cz in DIRS): best = r
        else: break
    return best
for o in bpy.data.objects:
    if o.name.startswith('au_set_'): o.hide_viewport = True
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
O = [0.0] * (2 * W * W); C = [0] * (W * W)
steps = (-0.18, -0.09, 0, 0.09, 0.18)
for i in main:
    wx = (i % W + 0.5) * 0.45 - 16.2; wz = (i // W + 0.5) * 0.45 - 16.2
    base = clearance(wx, wz); best = (min(base, 0.3), 0.0, 0.0, base)
    if base < 0.3:
        for dx in steps:
            for dz in steps:
                if dx == 0 and dz == 0: continue
                cl = clearance(wx + dx, wz + dz)
                if min(cl, 0.3) - 0.02 * math.hypot(dx, dz) > best[0] - 0.02 * math.hypot(best[1], best[2]) + 1e-9:
                    best = (min(cl, 0.3), dx, dz, cl)
    O[2 * i] = round(best[1], 3); O[2 * i + 1] = round(best[2], 3); C[i] = int(round(best[3] * 100))
for o in bpy.data.objects:
    if o.name.startswith('au_set_'): o.hide_viewport = False
print('CLEARANCE under 20 cm:', sum(1 for i in main if C[i] < 20), 'of', len(main))
json.dump({'cols': W, 'rows': W, 'h': H, 'k': K, 'o': O, 'c': C}, open(OUTJSON, 'w'), separators=(',', ':'))
bpy.ops.export_scene.gltf(filepath=OUTGLB, export_format='GLB', export_draco_mesh_compression_enable=True,
                          export_image_format='WEBP', export_apply=True, export_cameras=False, export_lights=False)
# The fine clearance field (agents walk mid-corridor) is rebuilt with every
# export, next to the ground file: <out>-ground.json -> skeld-clear.json.
import os
_clear_out = os.path.join(os.path.dirname(os.path.abspath(OUTJSON)), 'skeld-clear.json')
sys.argv = [sys.argv[0], '--', _clear_out]
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'skeld_clearance.py'), encoding='utf-8').read())
