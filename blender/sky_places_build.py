# Sky Station equipment (AO, 3 Dec 2026): builds the sky_place_* objects in
# blender/sky-station.blend. Run inside Blender: exec(open(path).read()).
# Positions are web world (x, z); Blender is (x, -z). They must match
# src/features/retro-office/core/skyPlaces.ts.
import bpy, bmesh, math
from mathutils import Vector, Matrix

HILLS = ['hill_1_GEO_hills_MAT_0', 'hill_2_GEO_hills_MAT_0', 'hill_3_GEO_hills_MAT_0', 'hill_4_GEO_hills_MAT_0.001']


def ground(x, y):
    best = None
    for name in HILLS:
        o = bpy.data.objects[name]
        mi = o.matrix_world.inverted()
        ok, loc, n, i = o.ray_cast(mi @ Vector((x, y, 30)), (mi.to_3x3() @ Vector((0, 0, -1))).normalized())
        if ok:
            z = (o.matrix_world @ loc).z
            best = z if best is None or z > best else best
    return best


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def R(deg, axis):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def S(x, y, z):
    return Matrix.Diagonal((x, y, z, 1))


class Part:
    def __init__(self, mats):
        self.bm = bmesh.new()
        self.mats = mats

    def _tag(self, verts, mat):
        mi = self.mats.index(mat)
        vs = set(verts)
        for f in self.bm.faces:
            if all(v in vs for v in f.verts):
                f.material_index = mi
                f.smooth = False

    def cone(self, r1, r2, depth, mat, m=Matrix(), segs=16):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segs,
                                    radius1=r1, radius2=r2, depth=depth, matrix=m)
        self._tag(res['verts'], mat)

    def sphere(self, r, mat, m=Matrix(), u=16, v=10):
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=r, matrix=m)
        self._tag(res['verts'], mat)
        for f in self.bm.faces:
            if all(vv in set(res['verts']) for vv in f.verts):
                f.smooth = True

    def box(self, sx, sy, sz, mat, m=Matrix()):
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m @ S(sx, sy, sz))
        self._tag(res['verts'], mat)

    def torus(self, R0, r, mat, m=Matrix(), segs=32, ring=8, arc=2 * math.pi):
        closed = arc >= 2 * math.pi - 1e-6
        n = segs if closed else segs + 1
        rings = []
        for i in range(n):
            a = arc * i / segs
            c, s = math.cos(a), math.sin(a)
            row = []
            for j in range(ring):
                b = 2 * math.pi * j / ring
                rr = R0 + r * math.cos(b)
                row.append(self.bm.verts.new(m @ Vector((rr * c, rr * s, r * math.sin(b)))))
            rings.append(row)
        verts = [v for row in rings for v in row]
        for i in range(n if closed else n - 1):
            a, b2 = rings[i], rings[(i + 1) % n]
            for j in range(ring):
                self.bm.faces.new((a[j], a[(j + 1) % ring], b2[(j + 1) % ring], b2[j]))
        if not closed:
            self.bm.faces.new(list(reversed(rings[0])))
            self.bm.faces.new(rings[-1])
        self._tag(verts, mat)
        for f in self.bm.faces:
            if all(vv in set(verts) for vv in f.verts):
                f.smooth = True

    def crystal(self, r, up, down, mat, m=Matrix(), sides=4):
        # A bipyramid gem (4 or 8 sides: never 6).
        ring = [self.bm.verts.new(m @ Vector((r * math.cos(2 * math.pi * i / sides + math.pi / sides),
                                              r * math.sin(2 * math.pi * i / sides + math.pi / sides), 0)))
                for i in range(sides)]
        top = self.bm.verts.new(m @ Vector((0, 0, up)))
        bot = self.bm.verts.new(m @ Vector((0, 0, -down)))
        for i in range(sides):
            a, b = ring[i], ring[(i + 1) % sides]
            self.bm.faces.new((a, b, top))
            self.bm.faces.new((b, a, bot))
        self._tag(ring + [top, bot], mat)

    def disc_on_ground(self, centre, bands, lift=0.025, segs=48):
        # A flat round floor that follows the hill: bands = [(r_out, mat), ...] from the middle out.
        cx, cy = centre
        radii = [0.0] + [b[0] for b in bands]
        rows = []
        for k, rad in enumerate(radii):
            if rad == 0:
                rows.append([self.bm.verts.new((cx, cy, ground(cx, cy) + lift))])
                continue
            row = []
            for i in range(segs):
                a = 2 * math.pi * i / segs
                x, y = cx + rad * math.cos(a), cy + rad * math.sin(a)
                g = ground(x, y)
                row.append(self.bm.verts.new((x, y, (g if g is not None else ground(cx, cy)) + lift)))
            rows.append(row)
        for k in range(1, len(rows)):
            inner, outer = rows[k - 1], rows[k]
            mi = self.mats.index(bands[k - 1][1])
            for i in range(segs):
                if len(inner) == 1:
                    f = self.bm.faces.new((inner[0], outer[i], outer[(i + 1) % segs]))
                else:
                    f = self.bm.faces.new((inner[i], outer[i], outer[(i + 1) % segs], inner[(i + 1) % segs]))
                f.material_index = mi
        # A short skirt down at the rim so the edge never floats over a dip.
        rim = rows[-1]
        low = [self.bm.verts.new((v.co.x, v.co.y, v.co.z - 0.06)) for v in rim]
        mi = self.mats.index(bands[-1][1])
        for i in range(segs):
            f = self.bm.faces.new((rim[i], low[i], low[(i + 1) % segs], rim[(i + 1) % segs]))
            f.material_index = mi

    def finish(self, name, origin):
        old = bpy.data.objects.get(name)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
        me = bpy.data.meshes.new(name)
        for mname in self.mats:
            me.materials.append(bpy.data.materials[mname])
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        bmesh.ops.translate(self.bm, verts=self.bm.verts, vec=-Vector(origin))
        self.bm.to_mesh(me)
        self.bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.data.collections['Collection'].objects.link(obj)
        root = bpy.data.objects['sky_root']
        obj.parent = root
        obj.matrix_world = Matrix.Translation(origin)
        return obj


def frame(web_at, web_front, sink_r=0.25):
    # Local frame at the equipment: origin on the lowest ground under it, +Y towards the front.
    x, y = web_at[0], -web_at[1]
    fx, fy = web_front[0] - x, -web_front[1] - y
    rot = math.atan2(-fx, fy)
    gs = [ground(x + sink_r * math.cos(a), y + sink_r * math.sin(a)) for a in [i * math.pi / 4 for i in range(8)]]
    gs = [g for g in gs if g is not None] + [ground(x, y)]
    z = min(gs)
    return T(x, y, z) @ Matrix.Rotation(rot, 4, 'Z'), Vector((x, y, z))


# Everything is built at 2/3 size (AO, 3 Dec 2026: smaller agents and props).
K = 2.0 / 3.0

MATS = ['mg_stone', 'mg_gold', 'mg_goldglow', 'mg_crystal', 'mg_holo', 'mg_holo2', 'mg_wood', 'mg_starfloor', 'mg_velvet']


def build_comms():
    F, o = frame((3.2, 3.6), (2.71, 3.6), 0.3 * K)
    F = F @ S(K, K, K)
    p = Part(MATS)
    p.cone(0.34, 0.36, 0.24, 'mg_stone', F @ T(0, 0, 0.0), 32)
    p.torus(0.345, 0.025, 'mg_gold', F @ T(0, 0, 0.12))
    for sx in (-0.26, 0.26):
        p.cone(0.05, 0.04, 1.2, 'mg_stone', F @ T(sx, 0, 0.72), 12)
        p.torus(0.055, 0.018, 'mg_gold', F @ T(sx, 0, 0.3), 16, 6)
        p.torus(0.05, 0.018, 'mg_gold', F @ T(sx, 0, 1.12), 16, 6)
    p.torus(0.26, 0.035, 'mg_gold', F @ T(0, 0, 1.3) @ R(90, 'X'), 24, 8, math.pi)
    p.sphere(0.065, 'mg_goldglow', F @ T(0, 0, 1.6))
    p.crystal(0.12, 0.34, 0.24, 'mg_crystal', F @ T(0, 0, 0.8))
    p.torus(0.2, 0.012, 'mg_goldglow', F @ T(0, 0, 0.82) @ R(22, 'Y'), 32, 6)
    for a in (40, 160, 280):
        c, s = math.cos(math.radians(a)) * 0.2, math.sin(math.radians(a)) * 0.2
        p.crystal(0.04, 0.13, 0.03, 'mg_holo2', F @ T(c, s, 0.13) @ R(a, 'Z') @ R(12, 'X'))
    return p.finish('sky_place_comms', o)


def build_gym():
    x, y = 5.35, -1.6
    p = Part(MATS)
    p.disc_on_ground((x, y), [(0.56 * K, 'mg_stone'), (0.63 * K, 'mg_goldglow'), (0.71 * K, 'mg_stone'), (0.78 * K, 'mg_gold')])
    o = Vector((x, y, ground(x, y)))
    for a in (100, 190, 280, 10):
        cx, cy = x + 0.95 * K * math.cos(math.radians(a)), y + 0.95 * K * math.sin(math.radians(a))
        g = ground(cx, cy)
        p.cone(0.07 * K, 0.05 * K, 0.22 * K, 'mg_stone', T(cx, cy, g + 0.02 * K), 10)
        p.crystal(0.055 * K, 0.2 * K, 0.06 * K, 'mg_holo', T(cx, cy, g + 0.36 * K) @ R(a, 'Z'))
    return p.finish('sky_place_gym', o)


def build_qa():
    F, o = frame((6.9, 2.15), (6.42, 1.85), 0.26 * K)
    F = F @ S(K, K, K)
    p = Part(MATS)
    p.cone(0.26, 0.24, 0.22, 'mg_stone', F, 32)
    p.torus(0.25, 0.022, 'mg_gold', F @ T(0, 0, 0.11))
    p.cone(0.12, 0.085, 0.62, 'mg_stone', F @ T(0, 0, 0.42), 16)
    p.torus(0.115, 0.02, 'mg_gold', F @ T(0, 0, 0.2), 20, 6)
    p.torus(0.09, 0.02, 'mg_gold', F @ T(0, 0, 0.7), 20, 6)
    p.cone(0.07, 0.15, 0.1, 'mg_gold', F @ T(0, 0, 0.78), 20)
    p.sphere(0.17, 'mg_holo', F @ T(0, 0, 0.99), 20, 12)
    p.torus(0.24, 0.01, 'mg_goldglow', F @ T(0, 0, 0.99) @ R(16, 'X'), 36, 6)
    return p.finish('sky_place_qa', o)


def build_vault():
    F, o = frame((9.2, -1.95), (8.7, -1.95), 0.15)
    F = F @ S(1.25 * K, 1.25 * K, 1.25 * K)
    p = Part(MATS)
    p.box(0.66, 0.44, 0.42, 'mg_wood', F @ T(0, 0, 0.11))
    p.cone(0.22, 0.22, 0.66, 'mg_wood', F @ T(0, 0, 0.32) @ R(90, 'Y') @ S(0.8, 1, 1), 16)
    p.box(0.64, 0.46, 0.03, 'mg_goldglow', F @ T(0, 0, 0.325))
    for sx in (-0.25, 0.25):
        p.box(0.05, 0.46, 0.44, 'mg_gold', F @ T(sx, 0, 0.11))
        p.cone(0.225, 0.225, 0.05, 'mg_gold', F @ T(sx, 0, 0.32) @ R(90, 'Y') @ S(0.8, 1, 1), 16)
    p.box(0.68, 0.46, 0.04, 'mg_gold', F @ T(0, 0, -0.06))
    p.box(0.11, 0.05, 0.13, 'mg_gold', F @ T(0, 0.235, 0.3))
    p.crystal(0.025, 0.04, 0.04, 'mg_crystal', F @ T(0, 0.265, 0.3) @ R(90, 'X'))
    return p.finish('sky_place_vault', o)


def build_server_link():
    F, o = frame((7.3, -3.05), (7.65, -2.6), 0.2)
    F = F @ S(1.4 * K, 1.4 * K, 1.4 * K)
    p = Part(MATS)
    p.cone(0.2, 0.18, 0.3, 'mg_stone', F, 24)
    p.torus(0.19, 0.02, 'mg_gold', F @ T(0, 0, 0.15))
    p.crystal(0.1, 0.55, 0.18, 'mg_holo', F @ T(0, 0, 0.55) @ R(45, 'Z'))
    p.torus(0.2, 0.012, 'mg_holo', F @ T(0, 0, 0.6) @ R(20, 'X'), 32, 6)
    return p.finish('sky_place_server_link', o)


def build_server_core(at=(3.15, -3.45)):
    x, y = at[0], -at[1]
    g = ground(x, y)
    base = g + 0.45
    # Built full size, then shrunk round its ground point.
    p = Part(MATS)
    p.cone(0.06, 0.5, 0.55, 'mg_stone', T(x, y, base), 10)
    p.torus(0.5, 0.03, 'mg_gold', T(x, y, base + 0.28))
    p.crystal(0.16, 0.75, 0.1, 'mg_holo', T(x, y, base + 0.3) @ R(45, 'Z'))
    p.crystal(0.09, 0.42, 0.06, 'mg_holo', T(x + 0.22, y + 0.08, base + 0.28) @ R(-18, 'Y'))
    p.crystal(0.08, 0.36, 0.06, 'mg_holo2', T(x - 0.2, y - 0.1, base + 0.28) @ R(20, 'X'))
    p.torus(0.72, 0.02, 'mg_holo', T(x, y, base + 0.75) @ R(18, 'X'), 48, 6)
    p.torus(0.86, 0.015, 'mg_holo2', T(x, y, base + 0.65) @ R(-24, 'Y'), 48, 6)
    obj = p.finish('sky_place_server_core', Vector((x, y, g)))
    obj.scale = (K, K, K)
    return obj, g


def build_standup():
    x, y = 2.5, -1.75
    p = Part(MATS)
    p.disc_on_ground((x, y), [(0.2 * K, 'mg_goldglow'), (0.68 * K, 'mg_starfloor'), (0.75 * K, 'mg_goldglow'), (0.84 * K, 'mg_stone')])
    return p.finish('sky_place_standup', Vector((x, y, ground(x, y))))


def shrink_desks():
    # Each desk set shrinks round its chair, so the seats stay where they are.
    for i in range(4):
        chair = bpy.data.objects['mg_set_%d_chair' % i]
        desk = bpy.data.objects['mg_set_%d_desk' % i]
        if chair.get('k_done'):
            continue
        c = chair.matrix_world.translation.copy()
        desk_world = desk.matrix_world.copy()
        offset = desk_world.translation - c
        for obj, pos in ((chair, c), (desk, c + offset * K)):
            mw = obj.matrix_world.copy()
            loc, rot, scl = mw.decompose()
            obj.matrix_world = Matrix.LocRotScale(pos, rot, scl * K)
        chair['k_done'] = 1


def build_all():
    shrink_desks()
    build_comms(); build_gym(); build_qa(); build_vault(); build_server_link(); build_server_core(); build_standup()
