"""Fine wall-clearance field for the Skeld walkers (AO, 6 Dec 2026).

blender -b blender/skeld.blend -P blender/skeld_clearance.py -- public/models/skeld-clear.json
Rays the floor every 5 cm over the walkable area (desk sets hidden, same
floor test as skeld_export.py), then stores, every 15 cm (3 x 3 per nav cell),
how far that point is from the nearest non-floor (wall, prop, edge), in cm,
up to 90. The game walks agents along the middle of the corridors with it.
Touches no other file.
"""
import bpy, sys, json, math
import numpy as np
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1]
sc = bpy.context.scene
for o in bpy.data.objects:
    if o.name.startswith('au_set_'): o.hide_viewport = True
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
ORIGIN, SPAN = -16.2, 32.4          # nav grid: 72 cells x 0.45 m
FINE = 0.05; N = int(round(SPAN / FINE))   # 648
SUB = 3; M = 72 * SUB; STEP = SPAN / M     # 216 points, 0.15 m
CAP = 0.9
floor = np.zeros((N, N), dtype=bool)
for r in range(N):
    z = ORIGIN + (r + 0.5) * FINE
    for c in range(N):
        x = ORIGIN + (c + 0.5) * FINE
        hit, loc, nrm, _, _, _ = sc.ray_cast(dg, Vector((x, -z, 30)), Vector((0, 0, -1)))
        floor[r, c] = bool(hit and -0.4 <= loc.z <= 0.12 and nrm.z >= 0.9)
print('floor samples', int(floor.sum()))
# Euclidean distance to the nearest non-floor sample (brute force over the
# boundary, fine at this size): two-pass separable transform.
INF = 1e9
def edt_1d(f):
    n = len(f); d = np.empty(n); v = np.zeros(n, dtype=int); zb = np.empty(n + 1); k = 0
    v[0] = 0; zb[0] = -INF; zb[1] = INF
    for q in range(1, n):
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        while s <= zb[k]:
            k -= 1
            s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        k += 1; v[k] = q; zb[k] = s; zb[k + 1] = INF
    k = 0
    for q in range(n):
        while zb[k + 1] < q: k += 1
        d[q] = (q - v[k]) ** 2 + f[v[k]]
    return d
g = np.where(floor, INF, 0.0)
for r in range(N): g[r] = edt_1d(g[r])
for c in range(N): g[:, c] = edt_1d(g[:, c])
dist = np.sqrt(g) * FINE
out = []
for r in range(M):
    for c in range(M):
        fr = min(N - 1, int((r + 0.5) * STEP / FINE)); fc = min(N - 1, int((c + 0.5) * STEP / FINE))
        out.append(int(round(min(dist[fr, fc], CAP) * 100)))
json.dump({'size': M, 'step': STEP, 'origin': ORIGIN, 'capCm': int(CAP * 100), 'c': out},
          open(OUT, 'w'), separators=(',', ':'))
print('wrote', OUT, M, 'x', M, 'nonzero', sum(1 for v in out if v))
