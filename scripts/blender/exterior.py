"""
The CT 200h F Sport's body, late-2017 facelift, white, at mid detail: for the car park
intro (the walk round the bonnet, the door, the low tracking shot out of the exit).

Car space, not eye space: origin on the ground midway between the axles, X right, Y
forward, Z up (Blender), metres. The glTF exporter turns that into three.js's +Y up,
-Z forward. The driver's eye sits at (0.37, -0.20, 1.10) here (EYE in the drive), so
the cabin model drops in at that offset; the A-pillar and belt line below follow the
cabin's traced ones.

Real dimensions (Lexus UK spec): 4,355 long (915 front overhang, 840 rear), 1,765 wide, 1,440 high (F Sport), 2,600
wheelbase, 1,535 / 1,530 track, 215/45 R17 tyres.

Built from lofted sections:
- the lower body, nose to tail, closed over the bonnet and the hatch, open over the
  cabin so it never boxes in the driver's view;
- the greenhouse on top of it: windscreen, roof, side glass and rear window, with
  materials by region (glass, black pillar trim, white roof);
- separate parts for what moves or lights: the driver's door, the wheels, the lamps.
"""

import itertools
import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

from lib import clear_collection, collection, material

# Wheel centres, the tyre's radius and where the wheels sit across the car.
AXLE_F, AXLE_R = 1.30, -1.30
TYRE_R = 0.3127
TRACK = 1.535 / 2
NOSE, TAIL = 2.24, -2.11
EYE = (0.37, -0.20, 1.10)

EXTERIOR_COLOURS = {
    "carPaint": (0.86, 0.87, 0.88),
    "carGlass": (0.012, 0.014, 0.018),
    "carTrim": (0.02, 0.02, 0.022),
    "carChrome": (0.75, 0.77, 0.8),
    "carGrille": (0.012, 0.012, 0.014),
    "carLamp": (0.6, 0.62, 0.66),
    "carDrl": (1.0, 1.0, 1.0),
    "carTail": (0.5, 0.0, 0.02),
    "carTailLit": (1.0, 0.05, 0.05),
    "carAmber": (1.0, 0.45, 0.05),
    "tyre": (0.02, 0.02, 0.02),
    "rim": (0.22, 0.23, 0.25),
    "brake": (0.15, 0.15, 0.16),
    "plateWhite": (0.9, 0.9, 0.88),
    "plateYellow": (0.95, 0.75, 0.05),
    "interior": (0.008, 0.008, 0.009),
    "leather": (0.155, 0.006, 0.009),
}


def mat(key):
    m = material(key)
    if key in EXTERIOR_COLOURS:
        c = EXTERIOR_COLOURS[key]
        m.diffuse_color = (*c, 1.0)
        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m.use_nodes else None
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*c, 1.0)
    return m


def spline(table):
    """Catmull-Rom through (y, value) pairs, sorted by y; clamped at the ends."""
    pts = sorted(table)

    def f(y):
        if y <= pts[0][0]:
            return pts[0][1]
        if y >= pts[-1][0]:
            return pts[-1][1]
        i = max(k for k in range(len(pts) - 1) if pts[k][0] <= y)
        p0 = pts[max(i - 1, 0)]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[min(i + 2, len(pts) - 1)]
        t = (y - p1[0]) / (p2[0] - p1[0])
        # Tangents scaled to each segment's length, so uneven spacing doesn't overshoot.
        m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * (p2[0] - p1[0]) if p2[0] != p0[0] else 0
        m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * (p2[0] - p1[0]) if p3[0] != p1[0] else 0
        t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2

    return f


# --- Profiles (car space) ------------------------------------------------------------

# Half-width of the body: blunt at the nose (the spindle grille's face is nearly
# flat), full over both arches, tucked at the tail lamps.
WIDTH = spline(
    [
        (NOSE, 0.30),
        (2.215, 0.43),
        (2.18, 0.475),
        (2.15, 0.515),
        (2.10, 0.59),
        (2.04, 0.677),
        (1.98, 0.752),
        (1.92, 0.80),
        (1.86, 0.828),
        (1.78, 0.849),
        (1.69, 0.869),
        (1.60, 0.878),
        (1.45, 0.8825),
        (1.0, 0.881),
        (0.80, 0.874),
        (0.40, 0.876),
        (0.0, 0.88),
        (-0.40, 0.878),
        (-0.75, 0.875),
        (-0.95, 0.881),
        (-1.20, 0.8825),
        (-1.40, 0.877),
        (-1.60, 0.870),
        (-1.72, 0.853),
        (-1.84, 0.833),
        (-1.93, 0.806),
        (-1.98, 0.764),
        (-2.01, 0.712),
        (-2.04, 0.635),
        (-2.07, 0.53),
        (-2.095, 0.44),
        (TAIL, 0.36),
    ]
)
# Underside (from the blueprint): the front lip, the sills, the bumper rising at the back.
BOTTOM = spline([(NOSE, 0.40), (2.225, 0.25), (2.20, 0.212), (2.15, 0.205), (2.10, 0.19), (2.0, 0.178), (1.9, 0.165), (1.7, 0.166), (1.0, 0.163), (0.9, 0.16), (-0.95, 0.16), (-1.65, 0.195), (-1.78, 0.19), (-1.85, 0.202), (-1.95, 0.232), (-2.05, 0.272), (-2.095, 0.29), (TAIL, 0.33)])
# The lower body's top (from the blueprint's side view): the nose rolling down into the
# grille, the bonnet climbing all the way to the cowl, the belt rising gently along the
# doors to the hatch, the hatch below the glass falling to the tail lamps and the bumper.
TOP = spline(
    [
        (NOSE, 0.47),
        (2.225, 0.52),
        (2.20, 0.555),
        (2.175, 0.59),
        (2.15, 0.635),
        (2.126, 0.68),
        (2.10, 0.712),
        (2.05, 0.755),
        (2.0, 0.785),
        (1.93, 0.818),
        (1.83, 0.85),
        (1.73, 0.876),
        (1.61, 0.90),
        (1.49, 0.922),
        (1.37, 0.94),
        (1.17, 0.955),
        (1.0, 0.94),
        (0.86, 0.918),
        (0.70, 0.928),
        (0.30, 0.952),
        (-0.20, 0.975),
        (-0.80, 1.0),
        (-1.10, 1.015),
        (-1.40, 1.03),
        (-1.60, 1.04),
        (-1.75, 1.05),
        (-1.86, 1.048),
        (-1.91, 1.0),
        (-1.95, 0.95),
        (-1.97, 0.88),
        (-1.99, 0.78),
        (-2.02, 0.70),
        (-2.06, 0.645),
        (-2.09, 0.60),
        (-2.103, 0.52),
        (TAIL, 0.44),
    ]
)
# Height of the widest line: the shoulder over the arches.
WAIST = spline([(NOSE, 0.50), (2.0, 0.60), (1.3, 0.64), (0.0, 0.63), (-1.3, 0.66), (-1.9, 0.66), (TAIL, 0.62)])

# The greenhouse spans the windscreen base to the rear window base. The windscreen's base
# wraps forward: it meets the A-pillars at WS_BASE and the centreline at WS_CENTRE.
WS_BASE, WS_CENTRE, RW_BASE = 0.86, 1.17, -1.86
# The roof's centreline (from the blueprint): up the windscreen, over the roof peaking
# behind the B-pillar, under the spoiler and down the rear glass.
ROOF = spline(
    [
        (WS_CENTRE, 0.975),
        (1.0, 1.045),
        (0.9, 1.10),
        (0.8, 1.155),
        (0.7, 1.207),
        (0.6, 1.256),
        (0.5, 1.30),
        (0.4, 1.342),
        (0.33, 1.364),
        (0.25, 1.38),
        (0.10, 1.40),
        (0.0, 1.41),
        (-0.25, 1.423),
        (-0.45, 1.427),
        (-0.70, 1.421),
        (-0.90, 1.41),
        (-1.10, 1.397),
        (-1.30, 1.38),
        (-1.45, 1.355),
        (-1.52, 1.31),
        (-1.56, 1.262),
        (-1.65, 1.195),
        (-1.75, 1.122),
        (RW_BASE, 1.05),
    ]
)
# How far out the roof edge sits (the top of the side glass's lean), and along the
# windscreen the A-pillar's outer line, out to the belt at its foot.
ROOF_EDGE = spline([(WS_BASE, 0.787), (0.6, 0.668), (0.33, 0.566), (0.0, 0.556), (-0.5, 0.552), (-1.0, 0.545), (-1.3, 0.53), (-1.5, 0.51), (-1.7, 0.49), (RW_BASE, 0.475)])
CROWN = 0.03  # the roof's rise from its edge to the centreline


def ws_wrap(y):
    """How far the windscreen's sides sit behind its centreline: much at the base, little at the header."""
    if y >= WS_BASE:
        return 0.31
    if y <= 0.1:
        return 0.0
    if y <= 0.33:
        return 0.03 * (y - 0.1) / 0.23
    return 0.03 + (0.31 - 0.03) * ((y - 0.33) / (WS_BASE - 0.33)) ** 1.3


def belt_x(y):
    """Where the side glass rises from the body: just inboard of the belt's edge."""
    return 0.90 * WIDTH(y) - 0.005


def top_z(x, y):
    """The greenhouse's top surface at (x, y): the windscreen wrapping back toward its sides, the roof crowned."""
    xa = belt_x(WS_BASE)
    u = min(1.0, abs(x) / xa)
    return ROOF(y + ws_wrap(y) * u**2.2) - CROWN * (abs(x) / 0.556) ** 2


def ws_half(y):
    """The windscreen base's half-width at y, between the A-pillars' feet and the centreline."""
    u = min(1.0, max(0.0, (WS_CENTRE - y) / (WS_CENTRE - WS_BASE)))
    return belt_x(WS_BASE) * u ** (1 / 2.2)


def bonnet_z(x, y):
    """The lower body's top surface height at x across the section at y."""
    pts = lower_section(y)
    top = [pts[-1]]
    for p in reversed(pts[:-1]):
        if p[0] < top[-1][0]:
            break
        top.append(p)
    x = abs(x)
    for (x0, z0), (x1, z1) in zip(top, top[1:]):
        if x0 <= x <= x1:
            f = (x - x0) / (x1 - x0) if x1 > x0 else 0.0
            return z0 + (z1 - z0) * f
    return top[-1][1]


def bonnet_crease(y):
    """How far out the bonnet's crease runs: from beside the A-pillar's foot, converging on the grille's top corners."""
    t = min(1.0, max(0.0, (y - WS_BASE) / (NOSE - 0.06 - WS_BASE)))
    return 0.50 + (0.30 - 0.50) * t


def lean_nose(o, back=0.11, length=0.5):
    """Lay the face back: the higher up the nose, the further back, so the fascia leans
    from the lip up to the bonnet's edge as on the car, instead of standing upright."""
    for v in o.data.vertices:
        y, z = v.co.y, v.co.z
        t = (y - (NOSE - length)) / length
        if t <= 0:
            continue
        w = t * t * (3 - 2 * t)
        k = min(1.0, max(0.0, (z - 0.36) / 0.44)) ** 1.25
        v.co.y = y - back * w * k


def lower_section(y):
    """
    Half-profile from the bottom centre round the side to the top centre: the rocker
    tucked under, the door's lower scallop, the full shoulder over the arches, the side
    tumbling in to a crisp edge at the belt or the bonnet's shut line, and over the
    bonnet two creases with a raised centre between them, the outer panels falling
    away to the wings. Resampled piece by piece, so the edge and the creases stay crisp.
    """
    w, zb, zt = WIDTH(y), BOTTOM(y), TOP(y)
    h = zt - zb
    # The widest line stays inside the section where the bumpers get low.
    zw = min(WAIST(y), zb + h * 0.62)
    bonnet = y > WS_BASE - 0.02
    crown = 0.03 if bonnet else 0.012
    cx = min(bonnet_crease(y), 0.8 * w) if bonnet else 0.5 * w
    ridge = crown * 0.9 if bonnet else crown * 0.85
    lower = [
        (0.0, zb),
        (0.6 * w, zb),
        (0.88 * w, zb + 0.008),
        (0.945 * w, zb + min(0.05, h * 0.12)),
        (0.97 * w, zb + min(0.16, h * 0.3)),
        (0.985 * w, zw - min(0.10, h * 0.15)),
        (w, zw),
    ]
    # The wings stand proud of the bonnet toward the nose, over the headlamps.
    lift = 0.03 * min(1.0, max(0.0, (y - 1.25) / 0.6)) if bonnet else 0.0
    # Toward the nose and the tail the belt's crisp edge rounds off into the bumpers.
    r = max(min(1.0, max(0.0, (-1.95 - y) / 0.1)), min(1.0, max(0.0, (y - 2.08) / 0.1)))
    side = [
        (w, zw),
        (0.992 * w, zw + (zt - zw) * 0.45),
        ((0.965 - 0.03 * r) * w, zt - 0.035 - 0.05 * r + lift * 0.6),
        ((0.925 - 0.08 * r) * w, zt - 0.008 - 0.004 * r + lift),
    ]
    edge = side[-1]
    outer = [edge, ((edge[0] + cx) / 2 + 0.01, zt + ridge * 0.45 - lift * 0.5), (cx, zt + ridge)]
    inner = [(cx, zt + ridge), (cx * 0.55, zt + crown * 0.985 + lift * 0.4), (0.0, zt + crown + lift * 0.5)]
    if bonnet:
        top = resample(outer, 6)[1:] + resample(inner, 8)[1:]
    else:
        # No creases off the bonnet: one smooth curve from the belt's edge to the centre.
        top = resample([edge, (0.5 * w, zt + crown * 0.85), (0.0, zt + crown)], 13)[1:]
    pts = resample(lower, 10) + resample(side, 6)[1:] + top
    pts[0] = (0.0, pts[0][1])
    pts[-1] = (0.0, pts[-1][1])
    return pts


def greenhouse_section(y):
    """
    Half-section from the belt (or, ahead of the A-pillars, the windscreen's base on the
    bonnet) up to the top centre: the side glass leaning in to the roof edge, then the
    windscreen or the crowned roof across.
    """
    if y > WS_BASE:
        xb = max(0.004, ws_half(y))
        zb = bonnet_z(xb, y) - 0.008
        pts = [(xb, zb)]
        for k in range(1, 9):
            x = xb * (1 - k / 9)
            pts.append((x, max(top_z(x, y), zb + 0.002 * k)))
        pts.append((0.0, max(top_z(0.0, y), zb + 0.02)))
        return pts
    xb, zb = belt_x(y), TOP(y)
    xe = min(ROOF_EDGE(y), xb - 0.01)
    ze = max(top_z(xe, y), zb + 0.01)
    pts = [(xb, zb), (xb + (xe - xb) * 0.45 + 0.01, zb + (ze - zb) * 0.45), (xe, ze)]
    for k in range(1, 7):
        x = xe * (1 - k / 7)
        pts.append((x, top_z(x, y)))
    pts.append((0.0, top_z(0.0, y)))
    return pts


def resample(pts, n):
    """`n` points evenly spaced along a centripetal Catmull-Rom curve through 2D `pts`."""
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    dense = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        t0 = 0.0
        t1 = t0 + max((p1 - p0).length, 1e-6) ** 0.5
        t2 = t1 + max((p2 - p1).length, 1e-6) ** 0.5
        t3 = t2 + max((p3 - p2).length, 1e-6) ** 0.5
        for k in range(16):
            t = t1 + (t2 - t1) * k / 16
            a1 = p0 * ((t1 - t) / (t1 - t0)) + p1 * ((t - t0) / (t1 - t0))
            a2 = p1 * ((t2 - t) / (t2 - t1)) + p2 * ((t - t1) / (t2 - t1))
            a3 = p2 * ((t3 - t) / (t3 - t2)) + p3 * ((t - t2) / (t3 - t2))
            b1 = a1 * ((t2 - t) / (t2 - t0)) + a2 * ((t - t0) / (t2 - t0))
            b2 = a2 * ((t3 - t) / (t3 - t1)) + a3 * ((t - t1) / (t3 - t1))
            dense.append(b1 * ((t2 - t) / (t2 - t1)) + b2 * ((t - t1) / (t2 - t1)))
    dense.append(P[-2])
    acc = [0.0]
    for a, b in zip(dense, dense[1:]):
        acc.append(acc[-1] + (b - a).length)
    out, j = [], 0
    for k in range(n):
        target = acc[-1] * k / (n - 1)
        while j < len(acc) - 2 and acc[j + 1] < target:
            j += 1
        seg = acc[j + 1] - acc[j]
        f = (target - acc[j]) / seg if seg > 0 else 0
        p = dense[j].lerp(dense[j + 1], f)
        out.append((p.x, p.y))
    return out


def dense_stations(y0, y1, step, fine=(), fine_step=0.006):
    """Stations from y0 to y1 about `step` apart, `fine_step` apart inside each (a, b) of `fine`."""
    ys = set()
    n = max(2, math.ceil(abs(y1 - y0) / step) + 1)
    ys.update(y0 + (y1 - y0) * i / (n - 1) for i in range(n))
    for a, b in fine:
        m = max(2, math.ceil(abs(b - a) / fine_step) + 1)
        ys.update(a + (b - a) * i / (m - 1) for i in range(m))
    return sorted(round(y, 5) for y in ys if min(y0, y1) <= y <= max(y0, y1))


def stations(y0, y1, n, ends=0):
    """Stations from y0 to y1, `n` evenly, plus `ends` extra close to each end."""
    ys = [y0 + (y1 - y0) * i / (n - 1) for i in range(n)]
    extra = []
    for k in range(1, ends + 1):
        f = (k / (ends + 1)) ** 2 / (n - 1)
        extra += [y0 + (y1 - y0) * f, y1 - (y1 - y0) * f]
    return sorted(set(round(y, 5) for y in ys + extra))


def loft(name, ys, section, closed_ring, cap_ends, mat_key, coll, materials=None, classify=None, samples=None):
    """
    A surface through the half-sections at `ys`, mirrored across X = 0. `classify(i, y)`
    picks a material slot (from `materials`) for the face in ring column `i` between
    stations, `y` being the middle of the two.
    """
    bm = bmesh.new()
    rows = []
    for y in ys:
        half = section(y)
        if samples:
            half = resample(half, samples)
            half[0] = (0.0, half[0][1])
            half[-1] = (0.0, half[-1][1])
        if closed_ring:
            # Bottom centre … right side … top centre … left side, back to the start.
            ring = half + [(-x, z) for x, z in reversed(half[1:-1])]
        else:
            # Left belt, up and over the top, down to the right belt.
            ring = [(-x, z) for x, z in half[:-1]] + list(reversed(half))
        rows.append([bm.verts.new((x, y, z)) for x, z in ring])
    n = len(rows[0])
    for (ya, a), (yb, b) in zip(zip(ys, rows), zip(ys[1:], rows[1:])):
        for i in range(n if closed_ring else n - 1):
            j = (i + 1) % n
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            if classify:
                f.material_index = classify(i, (ya + yb) / 2)
    if cap_ends:
        bm.faces.new(list(reversed(rows[-1])) if ys[-1] > ys[0] else rows[-1])
        bm.faces.new(rows[0] if ys[-1] > ys[0] else list(reversed(rows[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # An open surface can come out facing either way: make it face out from the car's axis.
    out = sum(f.normal.dot(f.calc_center_median() - Vector((0, f.calc_center_median().y, 0.6))) * f.calc_area() for f in bm.faces)
    if out < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    for key in materials or [mat_key]:
        o.data.materials.append(mat(key))
    return o


# The greenhouse's glass, drawn in side view (y along the car, z up) and laid on the
# subdivided skin face by face, so the window line can taper and rise like the real one.
SIDE_GLASS_FRONT = (0.70, 0.945)  # the side glass's front lower corner, behind the mirror sail
A_PILLAR_TOP = (0.31, 1.31)  # where the side glass's front edge meets its top
B_PILLAR = (-0.36, -0.20)
QUARTER_GAP = (-0.865, -0.83)  # the bar between the rear door's glass and the fixed quarter glass
QUARTER_END = -1.105  # the quarter glass's rounded rear end
FRAME = 0.03  # the black window surround
ROOF_FRONT, ROOF_REAR = 0.33, -1.50
GREENHOUSE_BREAKS = [SIDE_GLASS_FRONT[0], *B_PILLAR, *QUARTER_GAP, ROOF_FRONT, ROOF_REAR, QUARTER_END]


def glass_top(y):
    """The side glass's upper edge: under the body-coloured roof rail."""
    return top_z(ROOF_EDGE(y), y) - 0.065


def glass_bottom(y):
    """The side glass's lower edge: the belt."""
    return TOP(y) + 0.012


def glass_front(z):
    """The side glass's leading edge, along the A-pillar."""
    (y0, z0), (y1, z1) = SIDE_GLASS_FRONT, A_PILLAR_TOP
    return y0 + (z - z0) / (z1 - z0) * (y1 - y0)


def _front_top():
    """Where the A-pillar line meets the glass's upper edge."""
    y = A_PILLAR_TOP[0]
    for _ in range(30):
        y = glass_front(glass_top(y))
    return y


def _along(y0, y1, f, step=0.02):
    n = max(2, math.ceil(abs(y1 - y0) / step) + 1)
    return [(y0 + (y1 - y0) * i / (n - 1), f(y0 + (y1 - y0) * i / (n - 1))) for i in range(n)]


SAIL = 0.13  # the mirror sail's length along the belt


def window_outlines():
    """Side view (y, z) outlines of the front door, rear door and quarter windows."""
    lo = glass_bottom(SIDE_GLASS_FRONT[0])
    sail_y = glass_front(lo) - SAIL
    sail_z = lo + 0.11
    yt = _front_top()
    front = (
        _along(B_PILLAR[1], sail_y, glass_bottom)
        + [(glass_front(sail_z), sail_z)]
        + [(glass_front(z), z) for z in (sail_z + (glass_top(yt) - sail_z) * k / 6 for k in range(1, 6))]
        + _along(yt, B_PILLAR[1], glass_top)
    )
    rear = _along(QUARTER_GAP[1], B_PILLAR[0], glass_bottom) + _along(B_PILLAR[0], QUARTER_GAP[1], glass_top)
    # The quarter glass: a D, its rear end rounded under the roof rail.
    qb = QUARTER_END + 0.045
    bot = _along(qb, QUARTER_GAP[0], glass_bottom, 0.015)
    top = _along(QUARTER_GAP[0], -1.0, glass_top, 0.015)
    z0, z1 = glass_bottom(qb), glass_top(-1.0)
    end = []
    for k in range(1, 12):
        a = math.pi * k / 12
        end.append((QUARTER_END + 0.105 - 0.105 * math.sin(a) - 0.0 * k, z1 + (z0 - z1) * (1 - math.cos(a)) / 2))
    quarter = bot + top + end
    sail = [(sail_y, glass_bottom(sail_y)), (glass_front(lo), lo), (glass_front(sail_z), sail_z)]
    return {"front": front, "rear": rear, "quarter": quarter, "sail": sail}


def offset_outline(poly, d):
    """Grow a counter-clockwise (y, z) polygon outward by `d` (mitred, capped at 3d)."""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    sgn = 1 if area > 0 else -1
    out = []
    for i in range(n):
        a, b, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e1, e2 = (b - a).normalized(), (c - b).normalized()
        n1 = Vector((e1.y, -e1.x)) * sgn
        n2 = Vector((e2.y, -e2.x)) * sgn
        m = (n1 + n2)
        if m.length < 1e-6:
            m = n1
        m.normalize()
        k = min(2.0, 1.0 / max(m.dot(n1), 1e-3))
        p = b + m * d * k
        out.append((p.x, p.y))
    return out


def roof_z(x, y):
    """The roof's height at x across the section at y."""
    return top_z(min(abs(x), ROOF_EDGE(y)), y)


def side_x(y, z):
    """Where the greenhouse's skin is at (y, z) on its side, from its section curve: (x, outward normal in x, z)."""
    pts = resample(greenhouse_section(y), 24)
    seg = None
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        if z1 < z0:
            break
        seg = (x0, z0, x1, z1)
        if z0 <= z <= z1:
            break
    x0, z0, x1, z1 = seg
    f = min(1.0, max(0.0, (z - z0) / (z1 - z0))) if z1 > z0 else 0.0
    n = Vector((z1 - z0, -(x1 - x0))).normalized()
    if n.x < 0:
        n = -n
    return x0 + (x1 - x0) * f, n


def side_patch(name, outline, sx, offset, mat_key, coll, holes=(), grid=0.03):
    """A patch on the greenhouse's side: a (y, z) outline, its holes cut out, laid on the skin."""
    pts = densify([Vector(p) for p in outline], grid / 2)
    hole_pts = [densify([Vector(p) for p in h], grid / 2) for h in holes]

    def inside(q):
        return point_in(q, pts) and not any(point_in(q, h) for h in hole_pts)

    verts = list(pts)
    edges = [(i, (i + 1) % len(pts)) for i in range(len(pts))]
    for h in hole_pts:
        k = len(verts)
        verts += h
        edges += [(k + i, k + (i + 1) % len(h)) for i in range(len(h))]
    ys = [p.x for p in pts]
    zs = [p.y for p in pts]
    gy = min(ys) + grid / 2
    while gy < max(ys):
        gz = min(zs) + grid / 2
        while gz < max(zs):
            q = Vector((gy, gz))
            if inside(q) and all((q - p).length > grid * 0.3 for p in verts):
                verts.append(q)
            gz += grid
        gy += grid
    out = delaunay_2d_cdt([v.to_2d() for v in verts], edges, [], 0, 1e-7)
    coords = out[0]
    bm = bmesh.new()
    bv = []
    for c in coords:
        x, n = side_x(c[0], c[1])
        bv.append(bm.verts.new((sx * (x + n.x * offset), c[0], c[1] + n.y * offset)))
    for f in out[2]:
        if inside(sum((Vector(coords[i]) for i in f), Vector((0, 0))) / len(f)):
            try:
                bm.faces.new([bv[i] for i in f])
            except ValueError:
                pass
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    for f in bm.faces:
        if f.normal.x * sx < 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat(mat_key))
    for p in o.data.polygons:
        p.use_smooth = True
    coll.objects.link(o)
    return o


def side_windows(proj, coll):
    """The side windows and their black surrounds, laid on the greenhouse's skin; returns the outlines for cutting."""
    shapes = window_outlines()
    for sx in (1, -1):
        tag = "r" if sx > 0 else "l"
        for name in ("front", "rear", "quarter"):
            poly = shapes[name]
            side_patch(f"window-frame-{name}-{tag}", offset_outline(poly, FRAME), sx, 0.006, "carTrim", coll, holes=[poly])
            side_patch(f"window-{name}-{tag}", offset_outline(poly, 0.012), sx, 0.002, "carGlass", coll)
        side_patch(f"window-sail-{tag}", shapes["sail"], sx, 0.007, "carTrim", coll, grid=0.015)
        bp = B_PILLAR
        pillar = [(bp[0], glass_bottom(bp[0])), (bp[1], glass_bottom(bp[1])), (bp[1], glass_top(bp[1]) + FRAME), (bp[0], glass_top(bp[0]) + FRAME)]
        side_patch(f"b-pillar-{tag}", pillar, sx, 0.008, "carTrim", coll, grid=0.02)
    return shapes


def cut_windows(green, shapes):
    """Open the greenhouse's side along the window outlines (the glass and its surround cover the cut)."""
    for sx in (1, -1):
        d = Vector((-sx, 0, 0))
        c = Vector((sx * 2.0, 0, 0))
        right, up = Vector((0, sx, 0)), Vector((0, 0, 1))
        for name in ("front", "rear", "quarter"):
            pts = [Vector((sx * y, z)) for y, z in shapes[name]]
            # Only through the side: stop short of the windscreen and the roof inboard of the glass.
            prism_cut(green, pts, c, d, right, up, 0.6, 1.4)


def paint_greenhouse(o):
    """
    Slots: 0 paint, 1 glass, 2 black trim, chosen per face. The windscreen is picked here,
    with gloss-black A-pillars beside it (as on the car) so the faces' steps don't show;
    the side and rear windows are traced patches (side_windows, rear_window).
    """
    for p in o.data.polygons:
        c, n = p.center, p.normal
        edge = ROOF_EDGE(c.y)
        if c.y > ROOF_FRONT:
            if abs(n.x) > 0.5:
                # The A-pillar's flank, ahead of the side glass: black.
                p.material_index = 2 if c.y > glass_front(c.z) - 0.02 and c.z > TOP(c.y) + 0.005 else 0
            else:
                p.material_index = 1 if abs(c.x) < edge * 0.9 - 0.012 else 2
        else:
            p.material_index = 0


def top_point(x, y):
    """The greenhouse's skin over (x, y), from its section curve (the roof side of it)."""
    pts = resample(greenhouse_section(y), 24)
    top = max(range(len(pts)), key=lambda i: pts[i][1])
    for i in range(len(pts) - 1):
        (x0, z0), (x1, z1) = pts[i], pts[i + 1]
        if (x0 - x) * (x1 - x) <= 0 and x0 != x1 and z0 > (pts[0][1] + pts[top][1]) / 2 - 0.05:
            f = (x - x0) / (x1 - x0)
            return Vector((x, y, z0 + (z1 - z0) * f))
    return Vector((x, y, pts[-1][1]))


REAR_DIR = Vector((0, 0.72, -0.69)).normalized()  # looking at the rear window, from behind and above


def rear_window(proj, green, coll):
    """The rear window under the spoiler: a traced patch with a black surround, cut into the skin."""
    d, right, up = view_frame(REAR_DIR)
    c = Vector((0, -1.85, 1.2)) - REAR_DIR * 1.5

    def plane(p):
        q = p - c
        return (q.dot(right), q.dot(up))

    ys = [RW_BASE + 0.035 + (ROOF_REAR + 0.02 - RW_BASE - 0.035) * i / 12 for i in range(13)]
    half = [ROOF_EDGE(y) * (0.80 + 0.04 * (y - RW_BASE) / (ROOF_REAR - RW_BASE)) for y in ys]
    right_side = [plane(top_point(w, y)) for w, y in zip(half, ys)]
    left_side = [plane(top_point(-w, y)) for w, y in zip(half, ys)]
    outline = right_side + list(reversed(left_side))
    window_patch("window-rear", outline, c, REAR_DIR, proj, green, coll)


def window_patch(name, outline, centre, direction, proj, body, coll):
    """Glass in `outline` with a black surround, the skin under it cut away."""
    d, right, up = view_frame(direction)
    c = Vector(centre)
    ring = offset_outline(outline, FRAME)
    decal(name + "-frame", ring, c, d, proj, "carTrim", coll, offset=0.004, grid=0.03, holes=[outline])
    decal(name, offset_outline(outline, 0.012), c, d, proj, "carGlass", coll, offset=0.002, grid=0.03)
    pts = densify([Vector(p) for p in outline], 0.01)
    hits = [proj.hit(c + right * q.x + up * q.y - d * 1.5, d)[0] for q in pts]
    deps = [(h - c).dot(d) for h in hits if h is not None]
    if deps:
        prism_cut(body, pts, c, d, right, up, min(deps) - 0.08, max(deps) + 0.08)


def prism_cut(body, pts, c, d, right, up, t0, t1):
    """Cut `body` with a straight prism: the plane outline `pts`, from depth t0 to t1 along `d`."""
    bm = bmesh.new()
    outer = [bm.verts.new(c + right * q.x + up * q.y + d * t0) for q in pts]
    inner = [bm.verts.new(c + right * q.x + up * q.y + d * t1) for q in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((outer[i], outer[j], inner[j], inner[i]))
    bm.faces.new(outer)
    bm.faces.new(list(reversed(inner)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("_cut")
    bm.to_mesh(me)
    bm.free()
    marker = bpy.data.materials.get("_cutter") or bpy.data.materials.new("_cutter")
    me.materials.append(marker)
    cutter = bpy.data.objects.new("_cut", me)
    bpy.context.scene.collection.objects.link(cutter)
    m = body.modifiers.new("cut", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.solver = "EXACT"
    m.material_mode = "TRANSFER"
    m.use_hole_tolerant = True
    m.object = cutter
    with bpy.context.temp_override(object=body, active_object=body):
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    bpy.data.meshes.remove(me)
    # Faces the cutter leaves behind (closing the cut over) carry its marker: drop them, and the slot.
    bm = bmesh.new()
    bm.from_mesh(body.data)
    marked = {i for i, m_ in enumerate(body.data.materials) if m_ is not None and m_.name == "_cutter"}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in marked], context="FACES")
    bm.to_mesh(body.data)
    bm.free()


def strip(pts, width):
    """A polyline thickened into a closed outline `width` across."""
    P = [Vector(p) for p in pts]
    left, right = [], []
    for i, p in enumerate(P):
        a = P[max(i - 1, 0)]
        b = P[min(i + 1, len(P) - 1)]
        t = (b - a).normalized()
        n = Vector((-t.y, t.x)) * (width / 2)
        left.append(tuple(p + n))
        right.append(tuple(p - n))
    return left + list(reversed(right))


def seams(proj, coll):
    """Panel gaps: the doors, the bonnet's shut lines and the hatch's."""
    for sx in (1, -1):
        tag = "r" if sx > 0 else "l"
        d, c = (-sx, 0, 0), (sx * 2.0, 0, 0)
        lines = {
            "front": [(DOOR_FRONT, TOP(DOOR_FRONT) - 0.01), (DOOR_FRONT + 0.005, 0.70), (DOOR_FRONT, 0.45), (DOOR_FRONT - 0.01, 0.24)],
            "b": [(-0.26, TOP(-0.26) - 0.01), (-0.265, 0.24)],
            "rear": [(-1.0, TOP(-1.0) - 0.01), (-1.0, 0.74), (-0.965, 0.63), (-0.91, 0.52), (-0.895, 0.40), (-0.895, 0.24)],
            "sill": [(DOOR_FRONT - 0.01, 0.245), (-0.895, 0.245)],
        }
        for name, line in lines.items():
            pts = densify([Vector(p) for p in line], 0.03)
            decal(f"seam-{name}-{tag}", [(sx * u, v) for u, v in strip([tuple(p) for p in pts], 0.005)], c, d, proj, "carTrim", coll, offset=0.0015, grid=0.01)
    # The bonnet: along the headlamps' tops and the wings' crests, seen from above.
    above = (0, 0, -1)
    top_c = (0, 0, 3.0)
    for sx in (1, -1):
        line = [(sx * 0.9 * WIDTH(y), y) for y in (1.98, 1.85, 1.70, 1.50, 1.30, 1.10, WS_BASE + 0.02)]
        pts = densify([Vector(p) for p in line], 0.03)
        decal(f"seam-bonnet-{'r' if sx > 0 else 'l'}", strip([tuple(p) for p in pts], 0.006), top_c, above, proj, "carTrim", coll, offset=0.0025, grid=0.012)


def wheel_centres():
    return [(sx * TRACK, y, TYRE_R) for y in (AXLE_F, AXLE_R) for sx in (1, -1)]


def rocker(body):
    """The sills and the bumpers' lower edges in black, below a line along the bottom."""
    names = [m.name if m else None for m in body.data.materials]
    if "carTrim" not in names:
        body.data.materials.append(mat("carTrim"))
        names.append("carTrim")
    k = names.index("carTrim")
    for p in body.data.polygons:
        c = p.center
        if c.z < BOTTOM(c.y) + 0.065 and (abs(c.x) > 0.55 * WIDTH(c.y) or c.y < TAIL + 0.15):
            p.material_index = k


def cut_arches(body, coll):
    """Wheel arches: a cylinder through each side of each axle, its inside left as the well."""
    for x, y, z in wheel_centres():
        bpy.ops.mesh.primitive_cylinder_add(vertices=72, radius=0.372, depth=0.5, location=(math.copysign(0.82, x), y, z + 0.012), rotation=(0, math.pi / 2, 0))
        cutter = bpy.context.active_object
        cutter.data.materials.append(mat("carTrim"))
        b = body.modifiers.new("arch", "BOOLEAN")
        b.operation = "DIFFERENCE"
        b.solver = "EXACT"
        b.object = cutter
        with bpy.context.temp_override(object=body, active_object=body):
            bpy.ops.object.modifier_apply(modifier=b.name)
        bpy.data.objects.remove(cutter, do_unlink=True)


def lathe(bm, profile, segments, axis_x=0.0):
    """Spin a closed (r, w) profile round the X axis; w runs along X. Returns the new faces."""
    rings = []
    for k in range(segments):
        a = 2 * math.pi * k / segments
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((axis_x + w, r * ca, r * sa)) for r, w in profile])
    faces = []
    n = len(profile)
    for k in range(segments):
        a, b = rings[k], rings[(k + 1) % segments]
        for i in range(n - 1):
            faces.append(bm.faces.new((a[i], a[i + 1], b[i + 1], b[i])))
    return faces


def wheel(name, centre, coll):
    """A 215/45 R17 on a dark five split-spoke rim, the spokes on the outboard face."""
    x, y, z = centre
    side = 1 if x > 0 else -1
    bm = bmesh.new()
    slots = {"tyre": 0, "rim": 1, "brake": 2}
    tread = [
        (0.216, -0.092),
        (0.245, -0.104),
        (0.292, -0.107),
        (0.306, -0.1),
        (0.3127, -0.082),
        (0.3127, 0.082),
        (0.306, 0.1),
        (0.292, 0.107),
        (0.245, 0.104),
        (0.216, 0.092),
    ]
    for f in lathe(bm, tread, 64):
        f.material_index = slots["tyre"]
    # Rim: barrel and outer lip; the face sits 40 mm outboard of the tyre's centre line.
    barrel = [(0.212, 0.085), (0.205, 0.07), (0.2, -0.08), (0.212, -0.09)]
    for f in lathe(bm, [(r, w * side) for r, w in barrel], 64):
        f.material_index = slots["rim"]
    lip = [(0.2165, 0.088), (0.2165, 0.072), (0.19, 0.066), (0.19, 0.08)]
    for f in lathe(bm, [(r, w * side) for r, w in lip], 64):
        f.material_index = slots["rim"]
    hub = [(0.0, 0.066), (0.03, 0.066), (0.034, 0.06), (0.078, 0.056), (0.08, 0.045), (0.07, 0.03), (0.0, 0.03)]
    for f in lathe(bm, [(r, w * side) for r, w in hub], 32):
        f.material_index = slots["rim"]
    # Five pairs of spokes (the F Sport's twin-spoke 17s), dished: deep at the hub, flush
    # at the lip, each pair splitting from one root and widening toward the rim.
    for k in range(5):
        root = 2 * math.pi * k / 5
        for off in (-1, 1):
            segs = 6
            pts = []
            for i in range(segs + 1):
                t = i / segs
                r = 0.072 + (0.205 - 0.072) * t
                a = root + off * (0.035 + 0.13 * t**0.85)
                half = 0.013 + 0.006 * t
                w = 0.052 + 0.03 * t**1.5
                tang = Vector((0, -math.sin(a), math.cos(a)))
                rad = Vector((0, math.cos(a), math.sin(a)))
                ring = []
                for sgn in (-1, 1):
                    for dep in (0.0, -0.024):
                        p = rad * r + tang * (half * sgn)
                        ring.append(bm.verts.new((side * (w + dep), p.y, p.z)))
                pts.append(ring)  # [s- front, s- back, s+ front, s+ back]
            for A, B in zip(pts, pts[1:]):
                for ids in ((0, 2), (3, 1), (1, 0), (2, 3)):
                    f = bm.faces.new((A[ids[0]], A[ids[1]], B[ids[1]], B[ids[0]]))
                    f.material_index = slots["rim"]
            for q in (pts[0], pts[-1]):
                f = bm.faces.new((q[0], q[1], q[3], q[2]))
                f.material_index = slots["rim"]
    # Wheel nuts round the centre cap.
    for k in range(5):
        a = 2 * math.pi * (k + 0.5) / 5
        cy, cz = 0.05 * math.cos(a), 0.05 * math.sin(a)
        nut = [(0.0, 0.0), (0.011, 0.0), (0.011, 0.012), (0.0, 0.012)]
        ring_f = []
        for j in range(8):
            b = 2 * math.pi * j / 8
            ring_f.append([bm.verts.new((side * (0.058 + w_), cy + r_ * math.cos(b), cz + r_ * math.sin(b))) for r_, w_ in nut])
        for j in range(8):
            A, B = ring_f[j], ring_f[(j + 1) % 8]
            for i in range(3):
                f = bm.faces.new((A[i], A[i + 1], B[i + 1], B[i]))
                f.material_index = slots["rim"]
    # Brake disc and caliper (behind the spokes, toward the car's rear at the top).
    disc = [(0.075, 0.012 * side), (0.165, 0.012 * side), (0.165, -0.012 * side), (0.075, -0.012 * side)]
    for f in lathe(bm, [(r, w) for r, w in disc], 48):
        f.material_index = slots["brake"]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    for key in ("tyre", "rim", "brake"):
        o.data.materials.append(mat(key))
    for p in o.data.polygons:
        p.use_smooth = True
    o.location = (x, y, z)
    coll.objects.link(o)
    return o


def smooth(o, angle=42):
    """Smooth shading, with edges sharper than `angle` degrees kept crisp."""
    for p in o.data.polygons:
        p.use_smooth = True
    try:
        o.data.set_sharpness_by_angle(angle=math.radians(angle))
    except (AttributeError, TypeError):
        pass


def subdivide(o, levels=2):
    m = o.modifiers.new("subsurf", "SUBSURF")
    m.levels = levels
    m.render_levels = levels
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_apply(modifier=m.name)
    for p in o.data.polygons:
        p.use_smooth = True


# --- Details projected onto the body -------------------------------------------------


def open_cabin_top(body):
    """Delete the lower body's lid over the cabin, so it never boxes in the driver's view."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    doomed = []
    for f in bm.faces:
        c = f.calc_center_median()
        if RW_BASE + 0.04 < c.y < WS_BASE - 0.04 and abs(c.x) < 0.86 * WIDTH(c.y) and c.z > TOP(c.y) - 0.01:
            doomed.append(f)
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bm.to_mesh(body.data)
    bm.free()


class Projector:
    """Rays onto the body, to lay lamps, badges and trim on its curved skin."""

    def __init__(self, *objects):
        bm = bmesh.new()
        for o in objects:
            part = bmesh.new()
            part.from_mesh(o.data)
            part.transform(o.matrix_world)
            tmp = bpy.data.meshes.new("_proj")
            part.to_mesh(tmp)
            bm.from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
            part.free()
        self.tree = BVHTree.FromBMesh(bm)
        bm.free()

    def hit(self, origin, direction):
        loc, normal, _, _ = self.tree.ray_cast(origin, direction, 10.0)
        return (loc, normal) if loc else (None, None)


def view_frame(direction):
    """Right and up vectors for a plane facing `direction` (up stays world Z)."""
    d = Vector(direction).normalized()
    up = Vector((0, 0, 1))
    right = d.cross(up).normalized()
    if right.length < 1e-6:
        right = Vector((1, 0, 0))
    return d, right, right.cross(d).normalized()


def decal(name, outline, centre, direction, proj, mat_key, coll, offset=0.003, depth=0.0, grid=0.02, holes=(), inset=0.0):
    """
    A patch of `outline` (2D, metres, in the plane facing `direction` through `centre`)
    laid on the body: every vertex cast along `direction` onto the skin and lifted
    `offset` off it. `depth` > 0 gives it a lip, for lamps that stand proud. `inset` > 0
    sinks it that far behind the skin along `direction` instead (inside a recess).
    """
    d, right, up = view_frame(direction)
    # Split long edges, so the boundary follows the skin's curve instead of cutting a chord through it.
    pts = densify([Vector(p) for p in outline], grid / 2)
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    inner = []
    gx = min(xs) + grid / 2
    while gx < max(xs):
        gy = min(ys) + grid / 2
        while gy < max(ys):
            inner.append(Vector((gx, gy)))
            gy += grid
        gx += grid
    hole_pts = [densify([Vector(p) for p in h], grid / 2) for h in holes]

    def inside(q):
        return point_in(q, pts) and not any(point_in(q, h) for h in hole_pts)

    n = len(pts)
    edges = [(i, (i + 1) % n) for i in range(n)]
    verts = list(pts)
    for h in hole_pts:
        k = len(verts)
        verts += h
        edges += [(k + i, k + (i + 1) % len(h)) for i in range(len(h))]
    verts += [q for q in inner if inside(q) and all((q - p).length > grid * 0.3 for p in pts)]
    out = delaunay_2d_cdt([v.to_2d() for v in verts], edges, [], 0, 1e-7)
    coords = out[0]
    faces = [f for f in out[2] if inside(sum((Vector(coords[i]) for i in f), Vector((0, 0))) / len(f))]
    bm = bmesh.new()
    bverts = []
    c = Vector(centre)
    for co in coords:
        p = c + right * co[0] + up * co[1]
        loc, normal = proj.hit(p - d * 1.5, d)
        # A ray that misses the body leaves its vertex out, and the faces that use it.
        if loc is None:
            bverts.append(None)
        else:
            bverts.append(bm.verts.new(loc + d * inset if inset > 0 else loc + normal * offset))
    for f in faces:
        if any(bverts[i] is None for i in f):
            continue
        try:
            bm.faces.new([bverts[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Face away from the body.
    for f in bm.faces:
        if f.normal.dot(d) > 0:
            f.normal_flip()
    if depth > 0:
        rim = bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if e.is_boundary])
        for v in [g for g in rim["geom"] if isinstance(g, bmesh.types.BMVert)]:
            v.co += d * depth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat(mat_key))
    for p in o.data.polygons:
        p.use_smooth = True
    coll.objects.link(o)
    return o


def densify(poly, step):
    """`poly` with points added along each edge, none more than `step` apart."""
    out = []
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        k = max(1, math.ceil((b - a).length / step))
        out += [a.lerp(b, j / k) for j in range(k)]
    return out


def point_in(q, poly):
    """Even-odd test: is 2D point `q` inside polygon `poly`?"""
    hit = False
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        if (a.y > q.y) != (b.y > q.y) and q.x < a.x + (q.y - a.y) * (b.x - a.x) / (b.y - a.y):
            hit = not hit
    return hit


def mirrored(outline):
    """A right-half outline (x ≥ 0, listed top centre → bottom centre) closed across X = 0."""
    return outline + [(-x, z) for x, z in reversed(outline) if x > 0]


def ellipse_pts(cx, cy, rx, ry, n=24):
    return [(cx + rx * math.cos(2 * math.pi * k / n), cy + ry * math.sin(2 * math.pi * k / n)) for k in range(n)]


def recess(name, outline, centre, direction, proj, body, depth, back_key, wall_key, coll, grid=0.02):
    """
    An opening in `body` along `outline` (plane coordinates, as for `decal`), sunk `depth`
    behind the skin: the cut, its walls, and a back following the skin's shape.
    """
    d, right, up = view_frame(direction)
    c = Vector(centre)
    pts = densify([Vector(p) for p in outline], 0.008)
    hits = []
    for q in pts:
        loc, _ = proj.hit(c + right * q.x + up * q.y - d * 1.5, d)
        hits.append(loc)
    good = [h for h in hits if h is not None]
    if not good:
        return None
    for i, h in enumerate(hits):  # a miss borrows its nearest neighbour's depth
        if h is None:
            near = min((j for j in range(len(hits)) if hits[j] is not None), key=lambda j: abs(j - i))
            q = pts[i]
            plane = c + right * q.x + up * q.y
            hits[i] = plane + d * (hits[near] - plane).dot(d)
    n = len(pts)
    deps = [(h - c).dot(d) for h in hits]
    prism_cut(body, pts, c, d, right, up, min(deps) - 0.12, max(deps) + depth + 0.03)
    # The walls.
    bm = bmesh.new()
    front = [bm.verts.new(h + d * 0.002) for h in hits]
    back = [bm.verts.new(h + d * depth) for h in hits]
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name + "-wall")
    bm.to_mesh(me)
    bm.free()
    wall = bpy.data.objects.new(name + "-wall", me)
    wall.data.materials.append(mat(wall_key))
    coll.objects.link(wall)
    # The back.
    decal(name + "-back", outline, centre, direction, proj, back_key, coll, grid=grid, inset=depth)
    return wall


def lattice(name, outline, centre, direction, proj, inset, pitch, coll, mat_key="carGrille", holes=()):
    """A diamond mesh filling `outline`, `inset` behind the skin: the F Sport grille's mesh."""
    d, right, up = view_frame(direction)
    c = Vector(centre)
    poly = [Vector(p) for p in outline]
    us = [p.x for p in poly]
    vs = [p.y for p in poly]
    bm = bmesh.new()
    h = pitch * 0.40
    row = 0
    v = min(vs) + pitch / 2
    while v < max(vs):
        u = min(us) + pitch / 2 + (pitch / 2 if row % 2 else 0)
        while u < max(us):
            q = Vector((u, v))
            corners = [q + Vector(o) for o in ((h, 0), (0, h), (-h, 0), (0, -h))]
            if point_in(q, poly) and all(point_in(k, poly) for k in corners) and not any(point_in(q, [Vector(p) for p in h]) for h in holes):
                loc, _ = proj.hit(c + right * u + up * v - d * 1.5, d)
                if loc is not None:
                    base = loc + d * inset
                    tip = bm.verts.new(base - d * h * 0.7)
                    ring = [bm.verts.new(base + right * k.x - right * u + up * k.y - up * v) for k in corners]
                    for i in range(4):
                        bm.faces.new((ring[i], ring[(i + 1) % 4], tip))
            u += pitch
        v += pitch / 2
        row += 1
    for f in bm.faces:
        if f.normal.dot(d) > 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat(mat_key))
    coll.objects.link(o)
    return o


def front(pts):
    """Real (x, z) points to the front plane's (u, v): its right vector is the car's -X."""
    return [(-x, z) for x, z in pts]


# The spindle grille (right half, top centre round to bottom centre): the upper
# trapezoid under the bonnet's edge, its top corners meeting the headlamps, pinched where
# the bumper line crosses it, and the lower mouth flaring out between the bumper's blades.
GRILLE = [(0.0, 0.738), (0.238, 0.738), (0.272, 0.726), (0.282, 0.706), (0.212, 0.584), (0.212, 0.566), (0.352, 0.37), (0.372, 0.305), (0.35, 0.24), (0.27, 0.218), (0.0, 0.214)]
# The corner intakes (right side): the inner edge parallel to the grille's flank, a
# level top, the outer edge down the bumper's corner; the fog lamp low in each.
INTAKE = [(0.44, 0.255), (0.425, 0.32), (0.47, 0.40), (0.53, 0.47), (0.62, 0.50), (0.72, 0.505), (0.785, 0.485), (0.795, 0.40), (0.79, 0.30), (0.75, 0.255), (0.60, 0.243)]
FOG = (0.665, 0.335, 0.042)
# The F Sport's L blade, dark chrome, along each intake's inner and upper edge.
BLADE = [(0.405, 0.30), (0.455, 0.40), (0.52, 0.487), (0.61, 0.522), (0.735, 0.527)]


def front_details(proj, body, coll):
    ahead = (0, -1, 0)
    centre = (0, 3.0, 0)
    grille = front(mirrored(GRILLE))
    recess("grille", grille, centre, ahead, proj, body, 0.06, "carTrim", "carTrim", coll, grid=0.03)
    lattice("grille-mesh", offset_outline(grille, -0.012), centre, ahead, proj, 0.03, 0.03, coll, "carGrille")
    # The frame round the opening: dark chrome.
    decal("grille-frame", offset_outline(grille, 0.018), centre, ahead, proj, "rim", coll, offset=0.004, grid=0.02, holes=[offset_outline(grille, -0.004)])
    # The badge: an ellipse ring with the L, standing on the upper grille.
    bz = 0.658
    ring = ellipse_pts(0, bz, 0.068, 0.05, 36)
    decal("badge-front-back", ellipse_pts(0, bz, 0.058, 0.041, 36), centre, ahead, proj, "carGrille", coll, offset=0.007, grid=0.012)
    decal("badge-front", ring, centre, ahead, proj, "carChrome", coll, offset=0.009, grid=0.012, holes=[ellipse_pts(0, bz, 0.057, 0.04, 36)])
    ell = [(0.016, bz + 0.03), (0.029, bz + 0.03), (0.029, bz - 0.017), (-0.028, bz - 0.017), (-0.028, bz - 0.006), (0.016, bz - 0.006)]
    decal("badge-front-l", front(ell), centre, ahead, proj, "carChrome", coll, offset=0.009, grid=0.01)
    for sx in (1, -1):
        tag = "r" if sx > 0 else "l"
        intake = [(sx * x, z) for x, z in INTAKE]
        recess(f"intake-{tag}", front(intake), centre, ahead, proj, body, 0.05, "carTrim", "carTrim", coll, grid=0.02)
        decal(f"intake-frame-{tag}", offset_outline(front(intake), 0.01), centre, ahead, proj, "carGrille", coll, offset=0.003, grid=0.02, holes=[offset_outline(front(intake), -0.004)])
        fx, fz, fr = FOG
        lattice(f"intake-mesh-{tag}", offset_outline(front(intake), -0.01), centre, ahead, proj, 0.035, 0.028, coll, "carGrille", holes=[front(ellipse_pts(sx * fx, fz, fr + 0.034, fr + 0.03, 24))])
        decal(f"fog-housing-{tag}", front(ellipse_pts(sx * fx, fz, fr + 0.03, fr + 0.026, 32)), centre, ahead, proj, "carGrille", coll, grid=0.01, inset=0.028)
        decal(f"fog-bezel-{tag}", front(ellipse_pts(sx * fx, fz, fr + 0.012, fr + 0.012, 32)), centre, ahead, proj, "carChrome", coll, grid=0.01, inset=0.014, holes=[front(ellipse_pts(sx * fx, fz, fr, fr, 32))])
        decal(f"fog-{tag}", front(ellipse_pts(sx * fx, fz, fr, fr, 32)), centre, ahead, proj, "carLamp", coll, grid=0.01, inset=0.019)
        blade = strip([(sx * x, z) for x, z in BLADE], 0.016)
        decal(f"intake-blade-{tag}", front(blade), centre, ahead, proj, "rim", coll, offset=0.005, grid=0.01)
    # The silver lip across the bottom of the bumper.
    lip = mirrored([(0.0, 0.212), (0.40, 0.212), (0.62, 0.228), (0.78, 0.245), (0.80, 0.222), (0.62, 0.202), (0.0, 0.196)])
    decal("front-lip", front(lip), centre, ahead, proj, "rim", coll, offset=0.004, grid=0.03)
    # The front plate (Hong Kong: white), on the lower grille.
    decal("plate-front", [(-0.26, 0.375), (0.26, 0.375), (0.26, 0.265), (-0.26, 0.265)], centre, ahead, proj, "plateWhite", coll, offset=0.01, grid=0.05)


def corner(sx, front, theta):
    """Direction and plane centre for a lamp wrapping round one of the car's corners."""
    t = math.radians(theta)
    if front:
        d = (-sx * math.sin(t), -math.cos(t), 0)
        c = Vector((sx * 0.58, 2.0, 0)) - Vector(d) * 1.2
    else:
        d = (-sx * math.sin(t), math.cos(t), 0)
        c = Vector((sx * 0.60, -2.0, 0)) - Vector(d) * 1.2
    return d, c


# The headlamp, in front view (right side, x, z): its inner end tucked into the grille's
# top corner, its top edge the bonnet's shut line sweeping out and back onto the wing,
# its lower edge rising to meet it at the outer end.
HEADLAMP = [
    (0.282, 0.745), (0.36, 0.758), (0.46, 0.772), (0.56, 0.783), (0.65, 0.79), (0.72, 0.792), (0.77, 0.788),
    (0.792, 0.775), (0.795, 0.752),
    (0.775, 0.73), (0.70, 0.712), (0.60, 0.692), (0.50, 0.675), (0.42, 0.664), (0.36, 0.66), (0.315, 0.666), (0.29, 0.69), (0.278, 0.72),
]
# The LED running light along its lower edge, kinking up at the inner end: the check mark.
HEAD_DRL = [(0.778, 0.74), (0.60, 0.704), (0.45, 0.682), (0.36, 0.673), (0.30, 0.698)]
PROJECTORS = [(0.47, 0.728, 0.04), (0.605, 0.745, 0.035)]
INDICATOR = [(0.67, 0.781), (0.765, 0.782)]


def lamps(proj, body, coll):
    for sx in (1, -1):
        tag = "r" if sx > 0 else "l"
        d, c = corner(sx, True, 34)
        _, right, up = view_frame(d)

        def uv(pts):
            """Front-view (x, z) points, found on the skin and put in the corner plane."""
            out = []
            for x, z in pts:
                hit = proj.hit(Vector((sx * x, 3.0, z)), Vector((0, -1, 0)))[0]
                if hit is None:
                    hit = Vector((sx * x, 2.0, z))
                q = hit - Vector(c)
                out.append((q.dot(right), q.dot(up)))
            return out

        recess(f"headlight-{tag}", uv(HEADLAMP), c, d, proj, body, 0.045, "carGrille", "carLamp", coll, grid=0.015)
        decal(f"headlight-rim-{tag}", offset_outline(uv(HEADLAMP), 0.006), c, d, proj, "carGrille", coll, offset=0.003, grid=0.015, holes=[offset_outline(uv(HEADLAMP), -0.003)])
        decal(f"drl-{tag}", uv(strip(HEAD_DRL, 0.012)), c, d, proj, "carDrl", coll, grid=0.008, inset=0.012)
        for i, (x, z, r) in enumerate(PROJECTORS):
            decal(f"projector-bowl-{tag}{i}", uv(ellipse_pts(x, z, r, r * 0.85, 28)), c, d, proj, "carChrome", coll, grid=0.01, inset=0.03)
            decal(f"projector-{tag}{i}", uv(ellipse_pts(x, z, r * 0.45, r * 0.42, 20)), c, d, proj, "carLamp", coll, grid=0.01, inset=0.022)
        decal(f"indicator-{tag}", uv(strip(INDICATOR, 0.01)), c, d, proj, "carAmber", coll, grid=0.008, inset=0.02)


# The tail lamp (corner-plane u, z, u running inboard from the rear corner): an L, its
# long arm across the hatch toward the badge, its short leg down the wing's corner.
TAIL_LAMP = [(0.36, 0.982), (0.36, 0.922), (0.05, 0.912), (-0.10, 0.90), (-0.12, 0.83), (-0.20, 0.825), (-0.26, 0.86), (-0.27, 0.958), (-0.2, 0.98), (0.05, 0.988)]
TAIL_LIT = [(0.33, 0.968), (0.33, 0.955), (0.03, 0.945), (-0.17, 0.94), (-0.19, 0.85), (-0.205, 0.855), (-0.21, 0.96), (0.03, 0.966)]


def rear_lamps(proj, coll):
    for sx in (1, -1):
        tag = "r" if sx > 0 else "l"
        d, c = corner(sx, False, 40)
        k = 1 if sx > 0 else -1
        flip = lambda pts: [(-k * u, z) for u, z in pts]
        decal(f"tail-{tag}", flip(TAIL_LAMP), c, d, proj, "carTail", coll, offset=0.004, depth=0.01, grid=0.015)
        decal(f"tail-lit-{tag}", flip(TAIL_LIT), c, d, proj, "carTailLit", coll, offset=0.007, grid=0.008)


def rear_details(proj, coll):
    behind = (0, 1, 0)
    centre = (0, -3.0, 0)
    decal("plate-rear", [(-0.186, 0.855), (0.186, 0.855), (0.186, 0.745), (-0.186, 0.745)], centre, behind, proj, "plateYellow", coll, offset=0.008, grid=0.04)
    decal("plate-recess", [(-0.22, 0.875), (0.22, 0.875), (0.22, 0.725), (-0.22, 0.725)], centre, behind, proj, "carTrim", coll, offset=0.002, grid=0.04)
    ring = ellipse_pts(0, 0.95, 0.06, 0.044, 32)
    decal("badge-rear", ring, centre, behind, proj, "carChrome", coll, offset=0.005, grid=0.012, holes=[ellipse_pts(0, 0.95, 0.05, 0.036, 32)])
    # The bumper's black lower section, with a red reflector at each end.
    decal("diffuser", mirrored([(0.0, 0.40), (0.55, 0.40), (0.64, 0.385), (0.70, 0.35), (0.68, 0.30), (0.0, 0.30)]), centre, behind, proj, "carTrim", coll, offset=0.003, grid=0.04)
    for sx in (1, -1):
        decal(f"reflector-{'r' if sx > 0 else 'l'}", [(sx * x, z) for x, z in ((0.62, 0.445), (0.72, 0.44), (0.725, 0.418), (0.62, 0.422))], centre, behind, proj, "carTail", coll, offset=0.005, grid=0.01)


# The lamps' sweeps along the wings, in side view (y, z), from the blueprint: the
# headlamp running back over the front wheel to a point, the tail lamp forward along the shoulder.
HEAD_SIDE = [(1.99, 0.742), (1.80, 0.758), (1.66, 0.774), (1.575, 0.796), (1.68, 0.80), (1.84, 0.80), (1.99, 0.796)]
HEAD_SIDE_DRL = [(1.99, 0.748), (1.80, 0.762), (1.66, 0.778), (1.655, 0.786), (1.80, 0.771), (1.99, 0.758)]
TAIL_SIDE = [(-1.55, 0.948), (-1.84, 0.95), (-1.84, 0.85), (-1.62, 0.905)]
TAIL_SIDE_LIT = [(-1.60, 0.938), (-1.84, 0.938), (-1.84, 0.926), (-1.62, 0.928)]


def side_details(proj, coll):
    for sx in (1, -1):
        tag = "r" if sx > 0 else "l"
        d = (-sx, 0, 0)
        c = (sx * 2.0, 0, 0)
        k = sx  # the plane's right vector runs forward on the right side, back on the left
        side = lambda pts: [(k * y, z) for y, z in pts]
        decal(f"headlight-side-{tag}", side(HEAD_SIDE), c, d, proj, "carGrille", coll, offset=0.004, grid=0.015)
        decal(f"drl-side-{tag}", side(HEAD_SIDE_DRL), c, d, proj, "carDrl", coll, offset=0.006, grid=0.008)
        decal(f"tail-side-{tag}", side(TAIL_SIDE), c, d, proj, "carTail", coll, offset=0.004, grid=0.015)
        decal(f"tail-side-lit-{tag}", side(TAIL_SIDE_LIT), c, d, proj, "carTailLit", coll, offset=0.006, grid=0.008)
        for name, y, z in (("handle-front", -0.12, 0.935), ("handle-rear", -0.86, 0.965)):
            pts = [(k * (y + dy), z + dz) for dy, dz in ((-0.065, -0.014), (0.065, -0.014), (0.07, 0.0), (0.065, 0.014), (-0.065, 0.014), (-0.07, 0.0))]
            decal(f"{name}-{tag}", pts, c, d, proj, "carPaint", coll, offset=0.01, depth=0.008, grid=0.02)


MIRROR_AT = (0.93, 0.635, 1.02)  # housing centre (right side), on the window's front corner


def mirror(sx, coll):
    """
    The door mirror: a white wedge, rounded at the front and squared off at the back
    round the glass, deeper at the inboard end, on a short black base at the sail.
    """
    cx, cy, cz = MIRROR_AT
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=16, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        # Superellipse-ish: boxier than a sphere.
        k = 0.55
        x = math.copysign(abs(x) ** k, x)
        z = math.copysign(abs(z) ** k, z)
        y = math.copysign(abs(y) ** 0.8, y)
        t = (x + 1) / 2  # 0 inboard … 1 outboard
        half_h = 0.058 - 0.008 * t
        depth_f = 0.085 - 0.02 * t  # how far the shell bulges ahead of the glass
        yy = y * depth_f if y > 0 else y * 0.012
        v.co = Vector((sx * (cx + x * 0.115), cy + 0.012 + yy, cz + z * half_h + 0.01 * t))
    me = bpy.data.meshes.new("m")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(f"mirror-{'r' if sx > 0 else 'l'}", me)
    o.data.materials.append(mat("carPaint"))
    for p in o.data.polygons:
        p.use_smooth = True
    coll.objects.link(o)
    # The glass, inset in the back face, and the base from the sail.
    bm = bmesh.new()
    rows = []
    for j in range(7):
        row = []
        for i in range(13):
            u, w = -1 + 2 * i / 12, -1 + 2 * j / 6
            x = math.copysign(abs(u) ** 0.6, u) * 0.104
            z = math.copysign(abs(w) ** 0.6, w) * (0.05 - 0.007 * (u + 1) / 2)
            row.append(bm.verts.new((sx * (cx + x), cy - 0.002, cz + z + 0.01 * (u + 1) / 2)))
        rows.append(row)
    for a_, b_ in zip(rows, rows[1:]):
        for i in range(12):
            f = bm.faces.new((a_[i], a_[i + 1], b_[i + 1], b_[i]))
            if f.normal.y > 0:
                f.normal_flip()
    base = bmesh.ops.create_cube(bm, size=1.0)
    for v in base["verts"]:
        x, y, z = v.co
        v.co = Vector((sx * (0.835 + x * 0.06 + (0.01 if x > 0 else 0)), cy + 0.04 + y * (0.1 if x < 0 else 0.06), cz - 0.035 + z * 0.045))
    me = bpy.data.meshes.new("g")
    bm.to_mesh(me)
    bm.free()
    a = bpy.data.objects.new(f"mirror-glass-{'r' if sx > 0 else 'l'}", me)
    a.data.materials.append(mat("carChrome"))
    a.data.materials.append(mat("carTrim"))
    for p in a.data.polygons:
        p.material_index = 0 if p.center.y < cy + 0.001 and abs(p.normal.y) > 0.8 else 1
    coll.objects.link(a)


def spoiler(coll):
    """The roof spoiler, overhanging the rear window, its underside black; the brake lamp under its lip; the aerial."""
    y0, y1 = ROOF_REAR + 0.04, ROOF_REAR - 0.23
    n = 10
    bm = bmesh.new()
    tops, bots = [], []
    for i in range(n):
        t = i / (n - 1)
        y = y0 + (y1 - y0) * t
        drop = 0.004 - 0.045 * t * t
        th = 0.035 * (1 - t) + 0.01
        w = ROOF_EDGE(y0) + 0.01 - 0.03 * t * t
        xs = [-w, -w * 0.97, -w * 0.6, 0.0, w * 0.6, w * 0.97, w]
        # The spoiler carries on the roof's own crown.
        zs = [roof_z(x * ROOF_EDGE(y0) / w, y0) + drop for x in xs]
        tops.append([bm.verts.new((x, y, z)) for x, z in zip(xs, zs)])
        bots.append([bm.verts.new((x * 0.995, y, z - th)) for x, z in zip(xs, zs)])
    paint, black = [], []
    for k in range(n - 1):
        for i in range(6):
            paint.append(bm.faces.new((tops[k][i], tops[k][i + 1], tops[k + 1][i + 1], tops[k + 1][i])))
            black.append(bm.faces.new((bots[k + 1][i], bots[k + 1][i + 1], bots[k][i + 1], bots[k][i])))
    for k in range(n - 1):  # the ends
        for e in (0, 6):
            black.append(bm.faces.new((tops[k][e], tops[k + 1][e], bots[k + 1][e], bots[k][e])))
    for i in range(6):  # the trailing edge
        black.append(bm.faces.new((tops[-1][i], bots[-1][i], bots[-1][i + 1], tops[-1][i + 1])))
    for f in black:
        f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("spoiler")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("spoiler", me)
    o.data.materials.append(mat("carPaint"))
    o.data.materials.append(mat("carTrim"))
    for p in o.data.polygons:
        p.use_smooth = True
    coll.objects.link(o)
    # The high-mounted brake lamp, under the trailing edge.
    bm = bmesh.new()
    yb = y1 + 0.02
    zb = ROOF(y0) + 0.004 - 0.045 * 0.85 - 0.02
    q = [bm.verts.new((x, yb, z)) for x, z in ((-0.30, zb), (0.30, zb), (0.30, zb - 0.012), (-0.30, zb - 0.012))]
    bm.faces.new(q)
    me = bpy.data.meshes.new("brake-lamp")
    bm.to_mesh(me)
    bm.free()
    hb = bpy.data.objects.new("brake-lamp", me)
    hb.data.materials.append(mat("carTailLit"))
    coll.objects.link(hb)
    bm = bmesh.new()
    fin = [(0.0, 0.0), (0.16, 0.0), (0.03, 0.055), (0.0, 0.05)]
    top = [bm.verts.new((dx, -1.24 - y, ROOF(-1.24) + z)) for dx in (-0.018, 0.018) for (y, z) in fin]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((top[i], top[j], top[4 + j], top[4 + i]))
    bm.faces.new(top[:4])
    bm.faces.new(list(reversed(top[4:])))
    me = bpy.data.meshes.new("fin")
    bm.to_mesh(me)
    bm.free()
    f = bpy.data.objects.new("aerial", me)
    f.data.materials.append(mat("carTrim"))
    coll.objects.link(f)


# --- The driver's door, the interior behind it, joining up for export ----------------

DOOR_FRONT, DOOR_REAR = 0.90, -0.26
HINGE = (0.86, 0.88)


def split_faces(o, keep, name, coll):
    """Move the faces `keep(centre)` picks out of `o` into a new object."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    picked = [f for f in bm.faces if keep(f.calc_center_median())]
    other = bm.copy()
    # The new object: delete everything not picked.
    picked_idx = {f.index for f in picked}
    other.faces.ensure_lookup_table()
    bmesh.ops.delete(other, geom=[f for f in other.faces if f.index not in picked_idx], context="FACES")
    bmesh.ops.delete(bm, geom=picked, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    me = bpy.data.meshes.new(name)
    other.to_mesh(me)
    other.free()
    n = bpy.data.objects.new(name, me)
    for m in o.data.materials:
        n.data.materials.append(m)
    coll.objects.link(n)
    return n


def solidify(o, thickness, inner_key, rim_key):
    """Give a skin an inside: the inner faces and the rim get their own materials."""
    base = len(o.data.materials)
    o.data.materials.append(mat(inner_key))
    o.data.materials.append(mat(rim_key))
    m = o.modifiers.new("solidify", "SOLIDIFY")
    m.thickness = thickness
    m.offset = -1
    m.use_rim = True
    m.material_offset = base
    m.material_offset_rim = base + 1
    # Only the outer skin's materials exist so far, so offsets land on the new slots per face.
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_apply(modifier=m.name)


def driver_door(lower, green, coll):
    """The front right door: its skin, glass and frame, hinged at its leading edge."""

    def in_door_lower(c):
        return c.x > 0.45 and DOOR_REAR < c.y < DOOR_FRONT and 0.27 < c.z <= TOP(c.y) + 0.005

    def in_door_glass(c):
        # The greenhouse's side only (outboard of the roof edge, below the rail), never the windscreen.
        edge = ROOF_EDGE(c.y)
        return c.x > edge + 0.003 and DOOR_REAR < c.y < SIDE_GLASS_FRONT[0] + 0.1 and c.z > TOP(c.y) - 0.005 and c.z < top_z(edge, c.y) - 0.02

    skin = split_faces(lower, in_door_lower, "door-skin", coll)
    glass = split_faces(green, in_door_glass, "door-glass", coll)
    solidify(skin, 0.07, "interior", "carTrim")
    solidify(glass, 0.006, "carGlass", "carTrim")
    return skin, glass


def interior(coll):
    """
    A dark shell where the cabin model doesn't reach, and the front seats. Seen from
    outside the intro draws this in place of the cabin model (which doesn't fit inside
    this body everywhere), so it also has a plain dash and wheel under the windscreen.
    """
    # Floor, headlining, the far door and the back: open in front (the cabin model is
    # there) and on the driver's side (the door opening).
    bm = bmesh.new()
    box = bmesh.ops.create_cube(bm, size=1.0)
    for v in box["verts"]:
        v.co = Vector((v.co.x * 1.2, -0.51 + v.co.y * 1.7, 0.78 + v.co.z * 0.9))
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().y > 0.29 or f.calc_center_median().x > 0.55], context="FACES")
    me = bpy.data.meshes.new("interior-shell")
    bm.to_mesh(me)
    bm.free()
    shell = bpy.data.objects.new("interior-shell", me)
    shell.data.materials.append(mat("interior"))
    coll.objects.link(shell)

    # The seat: cushion, backrest and headrest, each a rounded box; red centres, black bolsters.
    parts = []

    def block(name, centre, size, tilt, key):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(tilt), 3, "X"))
        bmesh.ops.translate(bm, verts=bm.verts, vec=centre)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(name, me)
        o.data.materials.append(mat(key))
        coll.objects.link(o)
        m = o.modifiers.new("bevel", "BEVEL")
        m.width = min(size) * 0.3
        m.segments = 3
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier=m.name)
        for p in o.data.polygons:
            p.use_smooth = True
        parts.append(o)

    for x in (EYE[0], -EYE[0]):
        block("seat-cushion", (x, -0.24, 0.42), (0.36, 0.5, 0.11), -6, "leather")
        for sx in (1, -1):
            block("seat-bolster", (x + sx * 0.22, -0.24, 0.45), (0.09, 0.5, 0.15), -6, "interior")
            block("seat-back-bolster", (x + sx * 0.22, -0.56, 0.8), (0.09, 0.14, 0.62), -18, "interior")
        block("seat-back", (x, -0.58, 0.78), (0.36, 0.1, 0.6), -18, "leather")
        block("headrest", (x, -0.71, 1.2), (0.26, 0.09, 0.18), -12, "interior")
    return [shell, dash(coll), steering_wheel(coll)] + parts


def dash(coll):
    """A plain dash from the steering wheel to the windscreen base, its top just under the glass."""
    bm = bmesh.new()
    ys = [0.54 + 0.05 * i for i in range(int((WS_BASE - 0.02 - 0.54) / 0.05) + 1)]
    half, low = 0.72, 0.58

    def top(x, y):
        # Under the windscreen, which wraps down toward its sides.
        return max(low + 0.05, min(1.0, top_z(x, y) - 0.04, bonnet_z(min(abs(x), 0.7), y) + 0.05 if y > WS_BASE else 9))

    xs = [half * (2 * k / 12 - 1) for k in range(13)]
    rows = [[bm.verts.new((-half, y, low))] + [bm.verts.new((x, y, top(x, y))) for x in xs] + [bm.verts.new((half, y, low))] for y in ys]
    for a, b in itertools.pairwise(rows):
        for i in range(len(xs) + 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bm.faces.new(rows[0])
    bm.faces.new(list(reversed(rows[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("dash-plain")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("dash-plain", me)
    o.data.materials.append(mat("interior"))
    coll.objects.link(o)
    return o


def steering_wheel(coll, segments=28, sides=8):
    """A plain rim where the cabin model's wheel is (370 mm across, facing the driver)."""
    centre = Vector((0.392, 0.426, 0.918))
    facing = (Vector(EYE) - centre).normalized()
    turn = facing.to_track_quat("Z", "Y").to_matrix()
    bm = bmesh.new()
    rings = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        ring = []
        for j in range(sides):
            b = 2 * math.pi * j / sides
            r = 0.17 + 0.016 * math.cos(b)
            ring.append(bm.verts.new(centre + turn @ Vector((r * math.cos(a), r * math.sin(a), 0.016 * math.sin(b)))))
        rings.append(ring)
    for i in range(segments):
        a, b = rings[i], rings[(i + 1) % segments]
        for j in range(sides):
            bm.faces.new((a[j], a[(j + 1) % sides], b[(j + 1) % sides], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("wheel-plain")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("wheel-plain", me)
    o.data.materials.append(mat("interior"))
    for p in o.data.polygons:
        p.use_smooth = True
    coll.objects.link(o)
    return o


def join(objects, name):
    objects = [o for o in objects if o]
    with bpy.context.temp_override(active_object=objects[0], object=objects[0], selected_objects=objects, selected_editable_objects=objects):
        bpy.ops.object.join()
    objects[0].name = name
    objects[0].data.name = name
    return objects[0]


def main():
    clear_collection("exterior")
    coll = collection("exterior")

    ys = dense_stations(TAIL, NOSE, 0.03, fine=((TAIL, TAIL + 0.1), (NOSE - 0.12, NOSE)))
    lower = loft("body-lower", ys, lower_section, True, True, "carPaint", coll)
    smooth(lower)
    cut_arches(lower, coll)
    smooth(lower)
    rocker(lower)
    ys = sorted(set(dense_stations(RW_BASE, WS_CENTRE - 0.004, 0.025, fine=((RW_BASE, RW_BASE + 0.05), (WS_CENTRE - 0.06, WS_CENTRE - 0.004))) + GREENHOUSE_BREAKS + [WS_BASE]))
    green = loft("body-greenhouse", ys, greenhouse_section, False, False, "carPaint", coll, ["carPaint", "carGlass", "carTrim"], samples=24)
    smooth(green)
    paint_greenhouse(green)
    open_cabin_top(lower)
    proj = Projector(lower, green)
    windows = side_windows(proj, coll)
    cut_windows(green, windows)
    rear_window(proj, green, coll)
    seams(proj, coll)
    front_details(proj, lower, coll)
    lamps(proj, lower, coll)
    rear_lamps(proj, coll)
    rear_details(proj, coll)
    side_details(proj, coll)
    for sx in (1, -1):
        mirror(sx, coll)
    spoiler(coll)
    skin, glass = driver_door(lower, green, coll)
    inside = interior(coll)

    # Join for export: the door (hinged at its leading edge), the interior, and the rest.
    named = {o.name: o for o in coll.objects}
    door = join([skin, glass, named.get("mirror-r"), named.get("mirror-glass-r"), named.get("handle-front-r"), named.get("window-front-r"), named.get("window-frame-front-r"), named.get("window-sail-r")], "door-driver")
    hinge = Vector((HINGE[0], HINGE[1], 0.75))
    door.data.transform(Matrix.Translation(-hinge))
    door.location = hinge
    join(inside, "interior")
    wheels = {"wheel-fr", "wheel-fl", "wheel-rr", "wheel-rl"}
    rest = [o for o in coll.objects if o.name not in wheels | {"door-driver", "interior"}]
    rest.sort(key=lambda o: o.name != "body-lower")
    join(rest, "body")
    for (x, y, z), name in zip(wheel_centres(), ("wheel-fr", "wheel-fl", "wheel-rr", "wheel-rl")):
        wheel(name, (x, y, z), coll)
    for o in sorted(coll.objects, key=lambda o: o.name):
        print(f"{o.name}: {len(o.data.polygons)} faces, {len(o.data.materials)} materials")


if __name__ == "__main__":
    main()
