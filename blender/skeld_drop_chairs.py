"""Take the chairs in front of the agents' computers out of the Skeld map
(AO, 3 Dec 2026: crewmates have no sitting pose, so they stand at the screen
where the chair was). Run once on blender/skeld.blend, then skeld_export.py.

blender -b blender/skeld.blend -P blender/skeld_drop_chairs.py -- [apply]
Without "apply" it only counts the faces it would remove.
"""
import bpy, bmesh, sys, math

APPLY = 'apply' in sys.argv[sys.argv.index('--') + 1:]
# (object, material, world x, world z): the chair's centre; faces wholly within R go.
CHAIRS = [
    ('Object_32', 'Color_B0', 3.82, 0.78),   # Admin, three wall screens
    ('Object_32', 'Color_B0', 4.50, 0.78),
    ('Object_32', 'Color_B0', 5.18, 0.78),
    ('Object_128', 'Color_I', 13.62, -0.62),  # Navigation, middle chair
    ('Object_118', 'Color01', -7.50, -1.86),  # Security
    ('Object_84', 'Color_02', -7.50, -1.86),  # Security chair stem
]
R = 0.3
for name in sorted({c[0] for c in CHAIRS}):
    ob = bpy.data.objects[name]; mw = ob.matrix_world
    slots = [s.name for s in ob.material_slots]
    bm = bmesh.new(); bm.from_mesh(ob.data)
    kill = []
    for f in bm.faces:
        mat = slots[f.material_index] if slots else ''
        pts = [mw @ v.co for v in f.verts]
        for o, m, sx, sz in CHAIRS:
            if o == name and m == mat and all(math.hypot(p.x - sx, -p.y - sz) < R for p in pts):
                kill.append(f); break
    print('CHAIR', name, 'faces', len(kill))
    if APPLY and kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bm.to_mesh(ob.data); ob.data.update()
    bm.free()
if APPLY:
    bpy.ops.wm.save_mainfile()
    print('SAVED')
