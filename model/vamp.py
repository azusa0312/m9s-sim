# M9S 致命美人：用 Blender 腳本從零產生的人形模型（單位公分，臉朝 -y，她的左手在 +x）
# 執行：blender -b --factory-startup -P model/vamp.py -- <預覽圖資料夾> [只算哪幾張，逗號分隔]
import math, os, random, sys
import bpy, bmesh
from mathutils import Matrix, Vector, noise

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(ARGS[0])
ONLY = ARGS[1].split(',') if len(ARGS) > 1 else None
random.seed(9)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
sin, cos, pi, tau, exp = math.sin, math.cos, math.pi, math.tau, math.exp


# ---------- 工具 ----------
def lin(h):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return Vector([f(int(h[i:i + 2], 16)) for i in (0, 2, 4)])


def mix(a, b, t):
    return a.lerp(b, max(0.0, min(1.0, t)))


def catmull(pts, t):
    n = len(pts) - 1
    x = max(0.0, min(0.999999, t)) * n
    i = int(x)
    u = x - i
    p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n)]
    return [0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3)
            for a, b, c, d in zip(p0, p1, p2, p3)]


def table(rows, z):
    """依第一欄（遞增）做平滑內插"""
    if z <= rows[0][0]:
        return rows[0][1:]
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        if z <= b[0]:
            p, n = rows[max(i - 1, 0)], rows[min(i + 2, len(rows) - 1)]
            h = b[0] - a[0]
            u = (z - a[0]) / h
            out = []
            for k in range(1, len(a)):
                m0 = (b[k] - p[k]) / (b[0] - p[0]) * h
                m1 = (n[k] - a[k]) / (n[0] - a[0]) * h
                out.append((2 * u ** 3 - 3 * u * u + 1) * a[k] + (u ** 3 - 2 * u * u + u) * m0 +
                           (-2 * u ** 3 + 3 * u * u) * b[k] + (u ** 3 - u * u) * m1)
            return out
    return rows[-1][1:]


def spow(v, p):
    return math.copysign(abs(v) ** p, v)


def material(name, rough, metal=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name = 'col'
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    return m


MAT = {'skin': material('skin', 0.5), 'leather': material('leather', 0.52, 0.0, 0.08), 'cloth': material('cloth', 0.6),
       'hair': material('hair', 0.5), 'metal': material('metal', 0.25, 0.9), 'wing': material('wing', 0.5),
       'horn': material('horn', 0.28, 0.1), 'eye': material('eye', 0.15)}
PART = 'body'


def obj(verts, faces, cols, mat, sharp=38, thick=0.0):
    me = bpy.data.meshes.new(mat)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(cols):
        ca.data[i].color = (max(c[0], 0), max(c[1], 0), max(c[2], 0), 1)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = sharp > 0
    me.materials.append(MAT[mat])
    o = bpy.data.objects.new(mat, me)
    o['part'] = PART
    scene.collection.objects.link(o)
    if thick:
        s = o.modifiers.new('s', 'SOLIDIFY')
        s.thickness, s.offset = thick, 0
    if sharp > 0:
        e = o.modifiers.new('e', 'EDGE_SPLIT')
        e.split_angle = math.radians(sharp)
    return o


def grid(fn, nu, nv, col, mat, wrap=False, cap=False, **kw):
    """fn(u, v) → 點；col 是顏色或 col(u, v, p)"""
    verts, cols, faces = [], [], []
    w = nu if wrap else nu + 1
    for j in range(nv + 1):
        for i in range(w):
            p = Vector(fn(i / nu, j / nv))
            verts.append(p)
            cols.append(col(i / nu, j / nv, p) if callable(col) else col)
    for j in range(nv):
        for i in range(nu):
            a, b = j * w + i, j * w + (i + 1) % w
            faces.append((a, b, b + w, a + w))
    if cap:
        faces.append(tuple(range(w))[::-1])
        faces.append(tuple(nv * w + i for i in range(w)))
    return obj(verts, faces, cols, mat, **kw)


def sweep(pts, radius, col, mat, seg=16, ring=8, flat=1.0, face=(0, -1, 0), ridge=0.0, folds=3, **kw):
    """沿曲線掃出管子；radius(t) 半徑，flat 壓扁比例，ridge 稜紋深度"""
    path = [Vector(catmull(pts, i / seg)) for i in range(seg + 1)]
    face = Vector(face).normalized()
    frames = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, seg)] - path[max(i - 1, 0)]).normalized()
        n = face - t * face.dot(t)
        if n.length < 1e-3:
            n = t.orthogonal()
        n.normalize()
        frames.append((p, n, t.cross(n)))

    def fn(u, v):
        p, n, w = frames[round(v * seg)]
        a = u * tau
        r = radius(v) if callable(radius) else radius
        r *= 1 + ridge * cos(folds * a)
        return p + w * cos(a) * r + n * sin(a) * r * flat
    c = (lambda u, v, p: col(u, v)) if callable(col) else col
    return grid(fn, ring, seg, c, mat, wrap=True, cap=True, **kw)


def poly(pts, thick, col, mat, bevel=0.35, edge=None):
    """有厚度、中央隆起的片狀飾件：pts 是空間中的外框"""
    pts = [Vector(p) for p in pts]
    c = sum(pts, Vector()) / len(pts)
    n = Vector()
    for i in range(len(pts)):
        n += (pts[i] - c).cross(pts[(i + 1) % len(pts)] - c)
    n.normalize()
    k = len(pts)
    inner = [c + (p - c) * (1 - bevel) + n * thick for p in pts]
    inner2 = [c + (p - c) * (1 - bevel) - n * thick for p in pts]
    faces = [tuple(range(k, 2 * k)), tuple(range(2 * k, 3 * k))[::-1]]
    for i in range(k):
        j = (i + 1) % k
        faces += [(i, j, k + j, k + i), (j, i, 2 * k + i, 2 * k + j)]
    return obj(pts + inner + inner2, faces, [edge or col] * k + [col] * 2 * k, mat, sharp=20)


BLACK, DARK, GREY = lin('17141c'), lin('0b090f'), lin('3b3644')
RED, DRED, HOT = lin('8f0c18'), lin('38050c'), lin('c81e2a')
SILVER, STEEL = lin('c9c6d2'), lin('77737f')
SKIN, SHADE = lin('ecd2cd'), lin('c79a98')

# ---------- 軀幹：所有上衣都是同一個曲面往外長 ----------
TORSO = [(86, 6.5, 6.5, 8.0, 0), (90, 14.0, 8.6, 10.8, 0), (97, 17.0, 9.8, 12.2, 0), (104, 14.8, 9.2, 9.8, 0),
         (111, 10.4, 7.6, 7.2, 0), (118, 11.3, 8.5, 7.8, 0), (125, 13.8, 9.4, 9.2, 0), (132, 15.0, 9.2, 10.4, 0),
         (138, 15.2, 8.6, 10.2, 0), (143, 14.4, 7.4, 9.0, 0.2), (146.5, 11.4, 5.8, 7.4, 0.6), (149, 7.4, 5.0, 6.0, 0.8),
         (152, 5.2, 4.7, 5.0, 0.6), (158, 4.8, 4.6, 4.8, 0.0), (163, 5.0, 4.8, 5.0, 0.0)]


TORSO = [(z, w * (0.94 if 113 < z < 148 else 1.0), f, b, c) for z, w, f, b, c in TORSO]
GOLD = lin('b8893a')


def bust(x, z):
    r2 = ((abs(x) - 6.7) / 6.6) ** 2 + ((z - 131.5) / (7.2 if z < 131.5 else 9.5)) ** 2
    return 5.4 * max(0.0, 1 - r2) ** 0.75


def torso(z, th, off=0.0):
    w, f, b, cy = table(TORSO, z)
    s, c = sin(th), cos(th)
    x = spow(s, 0.9) * w
    y = -spow(c, 0.9) * (f if c > 0 else b)
    y -= bust(x, z) * max(0.0, min(1.0, c * 2.5)) if c > 0 else 0
    # 肩胛與背溝
    if c < 0:
        y -= 0.9 * exp(-(x / 2.2) ** 2) * exp(-((z - 122) / 18) ** 2)
    n = Vector((s / w, -c / (f if c > 0 else b), 0)).normalized()
    return Vector((x, y + cy, z)) + n * off


def front_y(x, z):
    """軀幹在 (x, z) 的正面 y，用來避免頭髮穿進胸口"""
    w, f, b, cy = table(TORSO, z)
    u = min(0.98, abs(x) / (w + 0.01)) ** (1 / 0.9)
    return -(1 - u * u) ** 0.45 * f - bust(x, z) + cy


grid(lambda u, v: torso(87 + 75 * v, u * tau), 56, 60,
     lambda u, v, p: mix(SHADE, SKIN, 0.55 + 0.45 * noise.noise(p * 0.05) + 0.3 * (p.y < 0)), 'skin', wrap=True)

# 內搭：只在 V 領口露出一點黑邊
def inner_top(th):
    x = torso(135, th).x
    return 134.5 - 3.0 * exp(-(x / 2.4) ** 2) + 1.0 * exp(-((abs(x) - 7) / 3) ** 2)


grid(lambda u, v: torso(121 + (inner_top((u - 0.5) * tau) - 121) * v, (u - 0.5) * tau, 0.5 + 0.3 * (v > 0.9)), 90, 14,
     lambda u, v, p: DRED if v > 0.93 else BLACK, 'leather', wrap=True)

# 皮外套：腰部扣合、胸口 V 領、下襬在肚臍前往兩側斜開
OPEN = [(100, 0.015), (125, 0.02), (130, 0.13), (135, 0.32), (141, 0.55), (146, 0.85), (151, 1.1)]


def jacket_hem(th):
    a = abs(th)
    return 106.5 + 13.0 * max(0.0, 1 - a / 0.95) ** 0.8 - 1.5 * exp(-((a - 0.95) / 0.25) ** 2)


def jacket(u, v, off=1.5):
    side = 1 if u >= 0.5 else -1
    k = abs(u - 0.5) * 2  # 0 = 背中線，1 = 前緣
    z = 125
    for _ in range(5):
        th = pi - k * (pi - table(OPEN, z)[0])
        z = jacket_hem(th) + (148.5 - jacket_hem(th)) * v
    seam = min(abs(abs(th) - q) for q in (0.55, 1.45, 2.4))
    flare = 1.6 * max(0, 1 - v / 0.16) ** 1.5
    return torso(z, side * th, off + flare - 0.35 * max(0, 1 - seam / 0.05))


def jacket_col(u, v, p):
    if v < 0.035:
        return SILVER * 0.8
    if abs(u - 0.5) > 0.492:
        return DARK
    return mix(DARK, GREY, 0.3 + 0.35 * noise.noise(p * 0.12))


grid(jacket, 150, 44, jacket_col, 'leather', sharp=45, thick=0.6)
for s in (-1, 1):
    # 胸下的紅色弧線與腰側線條
    for line, rad in (([(127.5, 0.05), (124.0, 0.35), (123.5, 0.75), (126.5, 1.15), (125.0, 1.5)], 0.42),
                      ([(124.0, 0.5), (119.0, 0.62), (113.5, 0.95), (109.0, 1.3)], 0.32),
                      ([(125.0, 1.5), (121.0, 2.0), (124.0, 2.5), (119.0, 2.9)], 0.38)):
        pts = [torso(*[a + (b - a) * 1.0 for a, b in ((0, q[0]), (0, s * q[1]))], 1.95) for q in line]
        sweep(pts, lambda t: rad * (0.35 + sin(pi * min(1, t * 0.9 + 0.08))), HOT, 'cloth', 22, 5, sharp=40)
    for z, a in ((121.5, 0.16), (125.0, 0.16)):
        c = torso(z, s * a, 2.1)
        poly([c + Vector((x, 0, q)) for x, q in ((0, 0.9), (0.7, 0), (0, -0.9), (-0.7, 0))], 0.45, SILVER, 'metal')

    # 翻領：外緣鋸齒、像蝠翼
    def lapel(u, v, s=s):
        z = 126.5 + 23.5 * v
        w = 0.1 + 0.62 * min(1, v / 0.62) if v < 0.62 else 0.6 - 0.35 * (v - 0.62)
        w *= 0.72 + 0.42 * ((v * 4.0) % 1.0)
        return torso(z, s * (table(OPEN, z)[0] - 0.03 + w * u), 2.3 + 1.3 * (1 - abs(u - 0.2) / 0.8))
    grid(lapel, 9, 56, lambda u, v, p: DRED if u > 0.88 or u < 0.06 else mix(DRED, RED, 0.75 + 0.5 * noise.noise(p * 0.25)),
         'cloth', sharp=22, thick=0.45)

    def collar(u, v, s=s):
        th = pi - u * (pi - 0.85)
        w, f, b, cy = table(TORSO, 150)
        q = 1.6 + 2.2 * v
        return Vector((s * sin(th) * (w + q), -cos(th) * ((f if cos(th) > 0 else b) + q) + cy,
                       147.3 + (5.0 + 2.5 * exp(-((u - 0.95) / 0.12) ** 2)) * v))
    grid(collar, 22, 5, lambda u, v, p: mix(DRED, RED, 0.5 + v * 0.5), 'cloth', sharp=40, thick=0.5)

# 高頸飾：黑底紅紋，前面往下收成尖墜
def neckband(u, v):
    th = (u - 0.5) * tau
    lo = 149.2 - 3.6 * exp(-(th / 0.45) ** 2)
    return torso(lo + (155.6 - lo) * v, th, 0.55)


grid(neckband, 72, 12, lambda u, v, p: RED if abs(sin((u - 0.5) * tau * 5) * 0.32 + 0.5 - v) < 0.07 or v > 0.93 else BLACK, 'leather', wrap=True, thick=0.4)
c = torso(149.0, 0, 1.3)
poly([c + Vector(d) for d in ((0, 0, 1.5), (-0.9, 0, 0), (0, 0, -2.6), (0.9, 0, 0))], 0.6, lin('2fae6a'), 'eye', edge=SILVER)

# 短褲與皮帶
grid(lambda u, v: torso(86.5 + 15 * v, u * tau, 0.9), 56, 14,
     lambda u, v, p: GREY * 1.2 if abs(p.x) < 0.35 and p.y < 0 else mix(DARK, GREY, 0.3 + 0.5 * noise.noise(p * 0.3)), 'leather', wrap=True)
grid(lambda u, v: torso(99.3 + 3.0 * v - 1.6 * cos(u * tau) * 0.6, u * tau, 1.7), 56, 3, lambda u, v, p: GREY if 0.2 < v < 0.8 else DARK,
     'leather', wrap=True, thick=0.6)
# 蝙蝠圖樣（帽徽、腰側、靴口共用）
BAT = [(0, 1.2), (0.55, 2.0), (0.9, 1.0), (2.2, 1.9), (4.6, 1.3), (3.8, 0.1), (3.0, 0.4), (2.4, -0.7), (1.5, -0.2), (0, -2.0)]
BAT = BAT + [(-x, z) for x, z in BAT[-2:0:-1]]


def emblem(c, a, size, col, mat, shape=BAT, thick=0.4):
    """貼在曲面上的圖樣；a 是朝向（0 = 正面）"""
    t, n = Vector((cos(a), sin(a), 0)), Vector((sin(a), -cos(a), 0))
    poly([c + t * x * size + Vector((0, 0, z * size)) - n * abs(x) * size * 0.18 for x, z in shape], thick, col, mat, 0.2)


# 方形金釦與腰側銀蝙蝠
c = torso(99.9, 0, 2.6)
q = [c + Vector((x, 0, z)) for x, z in ((-2.6, -1.9), (2.6, -1.9), (2.6, 1.9), (-2.6, 1.9))]
for k in range(4):
    d = (q[(k + 1) % 4] - q[k]).normalized() * 0.4
    sweep([q[k] - d, q[(k + 1) % 4] + d], 0.5, GOLD, 'metal', 1, 4, sharp=10)
sweep([c + Vector((x, -0.1, z)) for x, z in ((-1.4, -1.1), (-0.8, 1.0), (0, -0.6), (0.8, 1.0), (1.4, -1.1))], 0.3, GOLD, 'metal', 14, 4)
for s in (-1, 1):
    emblem(torso(96.5, s * 0.95, 1.6), s * 0.95, 0.8, SILVER, 'metal')

# ---------- 腿 ----------
LEG = [(10, 7.5, 2.1, 3.0, 3.5, 3.5), (17, 7.6, 1.8, 3.2, 3.5, 3.8), (27, 7.7, 1.2, 4.5, 4.4, 5.3), (36, 7.8, 0.6, 5.2, 4.8, 6.3),
       (44, 7.9, 0.0, 5.0, 5.2, 5.2), (50, 8.0, -0.5, 5.4, 6.1, 4.9), (55, 8.1, -0.6, 5.8, 6.1, 5.4), (64, 8.4, -0.7, 7.0, 7.2, 6.8),
       (76, 8.7, -0.5, 8.0, 8.1, 8.2), (86, 8.8, -0.2, 8.7, 8.6, 9.6), (94, 8.6, 0, 8.4, 8.2, 10.0)]


def leg(s, z, th, off=0.0):
    cx, cy, rw, rf, rb = table(LEG, z)
    x, y = sin(th), -cos(th)
    return Vector((s * cx + x * (rw + off), cy + y * ((rf if y < 0 else rb) + off), z))


def strap(s, z, tilt=0.0, h=1.7, off=1.7):
    grid(lambda u, v: leg(s, z + h * (v - 0.5) + tilt * sin(u * tau) * s, u * tau, off), 28, 1, GREY * 0.8, 'leather', wrap=True, thick=0.7)
    a = s * 0.55
    c = leg(s, z + tilt * sin(a) * s, a, off + 0.7)
    n = Vector((sin(a), -cos(a), 0))
    t = Vector((cos(a), sin(a), 0))
    up = Vector((0, 0, 1))
    for q in ((1.3, 1.5), ):
        o = [c + t * q[0] * i + up * q[1] * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for k in range(4):
            sweep([o[k], o[(k + 1) % 4]], 0.32, SILVER, 'metal', 1, 4, sharp=10)
    sweep([c - t * 0.2 + n * 0.1, c + t * 1.6 + n * 0.2], 0.22, SILVER, 'metal', 1, 4)


for s, k in ((1, 'L'), (-1, 'R')):
    PART = 'leg' + k
    grid(lambda u, v: leg(s, 50 + 44 * v, u * tau), 32, 26, lambda u, v, p: mix(SHADE, SKIN, 0.6 + 0.4 * (p.y < 0)), 'skin', wrap=True)
    # 網襪：兩組斜線
    for i in range(16):
        for d in (-1, 1):
            f = lambda t: leg(s, 72 + 17 * t, i / 16 * tau + d * t * 0.95, 0.12)
            sweep([f(j / 6) for j in range(7)], 0.13, DARK, 'cloth', 8, 3, sharp=0)
    # 短褲褲管（前高後低）與紅邊
    grid(lambda u, v: leg(s, 84.0 - 1.8 * cos(u * tau) * -1 + (93 - 84) * v, u * tau, 1.0), 40, 6,
         lambda u, v, p: RED if v < 0.12 else mix(DARK, GREY, 0.3 + 0.5 * noise.noise(p * 0.3)), 'leather', wrap=True, thick=0.6)
    # 吊帶與蕾絲襪口
    for a in (0.35, -0.75):
        sweep([leg(s, 85, a * s, 0.7), leg(s, 81, a * s, 0.5), leg(s, 76, a * s, 0.8)], lambda t: 0.45 + 0.9 * t * t, DRED * 1.6, 'cloth', 8, 4, flat=0.3,
              face=(sin(a * s), -cos(a * s), 0), sharp=20)
    grid(lambda u, v: leg(s, 73 + (3.6 + 0.8 * abs(sin(u * pi * 11))) * v, u * tau, 0.45), 66, 2, DRED * 1.7, 'cloth', wrap=True)

    def trim(z, wave, n, rad=0.45, off=1.4, col=SILVER):
        """繞腿一圈的銀邊，正面往下成尖角"""
        pts = [leg(s, z + wave(q / n * tau), q / n * tau, off) for q in range(n + 1)]
        sweep(pts, rad, col, 'metal', n * 2, 5, sharp=30)
    dip = lambda d, w=0.6: lambda a: -d * exp(-(sin(a / 2) / w) ** 2 * 2.2)

    # 靴口：黑皮外翻、銀邊、紅色蝙蝠十字
    def cuff(u, v):
        th = u * tau
        return leg(s, 65.5 + dip(3.0)(th) + (74.5 - 65.5 - dip(3.0)(th)) * v, th, 2.3 - 0.5 * v)
    grid(cuff, 40, 6, lambda u, v, p: mix(DARK, GREY, 0.35 + 0.4 * noise.noise(p * 0.2)), 'leather', wrap=True, thick=0.6, sharp=30)
    trim(74.4, lambda a: 0, 24, 0.35, 2.0)
    trim(65.6, dip(3.0), 24, 0.35, 2.6)
    c = leg(s, 69.3, 0, 2.9)
    emblem(c, 0, 0.95, HOT, 'cloth')
    emblem(c + Vector((0, -0.2, 0)), 0, 1.0, HOT, 'cloth', [(0, 4.2), (0.9, 2.4), (0.5, 0.6), (0.7, -2.6), (0, -5.0), (-0.7, -2.6), (-0.5, 0.6), (-0.9, 2.4)])

    LEATHER = lambda u, v, p: mix(DARK, GREY, 0.3 + 0.4 * noise.noise(p * 0.18))
    grid(lambda u, v: leg(s, 47 + 25 * v, u * tau, 0.9 + 0.12 * sin((47 + 25 * v) * 1.5 + sin(u * tau)) * exp(-((v * 25 - 8) / 5) ** 2)), 30, 18, LEATHER, 'leather', wrap=True)

    def plate(z0, h, w, off, belly, col=STEEL):
        """有中脊的銀甲片，上緣三尖、下緣一尖"""
        def fn(u, v):
            a = (u - 0.5) * 2
            up = z0 + h * (0.42 + 0.16 * cos(a * pi * 2)) * (1 - 0.25 * abs(a))
            lo = z0 - h * 0.55 * (1 - abs(a)) ** 0.8
            return leg(s, lo + (up - lo) * v, a * w, off + belly * (1 - abs(a)) * sin(pi * min(1, 0.15 + v * 0.8)))
        grid(fn, 16, 6, lambda u, v, p: SILVER if v > 0.8 or v < 0.15 or abs(u - 0.5) > 0.44 else col * 0.55, 'metal', sharp=20, thick=0.5)
    plate(61.0, 8.0, 1.0, 1.4, 1.2)

    PART = 'shin' + k
    grid(lambda u, v: leg(s, 11 + 42 * v, u * tau, 0.8), 30, 26,
         lambda u, v, p: mix(DRED, lin('2a060b'), 0.4 + noise.noise(p * 0.2)) if p.y > 2.2 and 15 < p.z < 44 else LEATHER(u, v, p), 'leather', wrap=True)
    # 膝蓋的新月與上下甲片
    pts = [leg(s, 52.0 + 4.7 * cos(q), 0.72 * sin(q), 2.3) for q in [0.75 + (tau - 1.5) * i / 12 for i in range(13)]]
    sweep(pts, lambda t: 0.25 + 1.15 * sin(pi * t), SILVER, 'metal', 36, 6, flat=0.7, sharp=25)
    poly([leg(s, 52 + dz, da, 2.0) for dz, da in ((2.4, 0), (0, 0.3), (-2.6, 0), (0, -0.3))], 0.6, RED, 'eye', edge=SILVER)
    plate(43.0, 8.5, 1.05, 1.3, 1.0)
    for z in (36.5, 32.0, 27.5):
        for a in ((0.0,) if z != 32.0 else (-0.42, 0.42)):
            poly([leg(s, z + dz, a + da, 1.4) for dz, da in ((1.4, 0), (0, 0.16), (-1.4, 0), (0, -0.16))], 0.4, SILVER, 'metal')
    plate(21.0, 7.0, 1.1, 1.3, 0.7)
    trim(15.0, dip(-2.5), 20, 0.4, 1.3)
    # 腳：高跟尖頭
    FOOT = [(-6.5, 9.5, 13.0, 1.4), (-4.0, 8.2, 16.0, 3.0), (1.0, 7.0, 15.5, 3.5), (6.0, 4.0, 11.5, 3.9), (11.0, 1.4, 7.6, 4.3),
            (15.5, 1.0, 5.2, 3.7), (19.5, 1.0, 3.5, 2.1), (22.5, 1.2, 2.0, 0.3)]

    def foot(u, v):
        y = -6.5 + 29 * v
        zb, zt, w = table(FOOT, y)
        a = u * tau
        return Vector((s * 7.5 + cos(a) * w, -y + 0.5, (zb + zt) / 2 + spow(sin(a), 0.8) * (zt - zb) / 2))
    grid(foot, 20, 26, LEATHER, 'leather', wrap=True, cap=True)

    def sole(u, v):
        y = -5.5 + 28 * v
        zb, zt, w = table(FOOT, y)
        a = u * tau
        return Vector((s * 7.5 + cos(a) * (w * 0.96 + 0.2), -y + 0.5, zb - 0.1 + spow(sin(a), 0.4) * 0.7))
    grid(sole, 12, 20, DARK, 'leather', wrap=True, cap=True)
    sweep([(s * 7.5, 5.0, 10), (s * 7.5, 5.9, 5), (s * 7.5, 6.0, 0)], lambda t: 2.2 - 1.6 * t ** 0.6, SILVER, 'metal', 6, 6, sharp=25)

# ---------- 手臂（靜止姿勢自然下垂，掌心朝身體） ----------
SH, EL, WR, AX = 144.0, 117.0, 94.0, 16.4
ARM = [(92, 2.2, 2.6), (97, 2.4, 2.9), (106, 3.0, 3.2), (113, 3.2, 3.4), (117, 3.1, 3.3), (124, 3.3, 3.6), (134, 3.6, 4.0), (141, 4.3, 4.8), (144.5, 4.2, 4.7), (147, 3.1, 3.6), (148.6, 1.2, 1.5), (149, 0.1, 0.1)]


def arm(s, z, th, off=0.0):
    rx, ry = table(ARM, z)
    return Vector((s * (AX - 0.12 * max(0, z - 138)) + sin(th) * (rx + off), 0.8 - cos(th) * (ry + off), z))


for s, k in ((1, 'L'), (-1, 'R')):
    fold = lambda z, th: 0.24 * abs(sin(z * 0.75 + 0.9 * sin(th + z * 0.1)))
    SLEEVE = lambda u, v, p: mix(DARK, GREY, 0.3 + 0.65 * noise.noise(p * 0.3))
    PART = 'arm' + k
    grid(lambda u, v: arm(s, 114.5 + 35 * v, u * tau, (0.8 + fold(114.5 + 35 * v, u * tau) * (v < 0.8)) * min(1, (1 - v) * 9)), 28, 44, SLEEVE,
         'leather', wrap=True, cap=True, sharp=32)
    # 上臂的銀色尖甲：尖端朝上外側
    for wd, lo, hi, off in ((1.55, 126.5, 143.5, 1.2), (1.1, 124.0, 135.0, 2.0)):
        def pauldron(u, v):
            a = (u - 0.5) * 2
            top = lo + 3.5 + (hi - lo - 3.5) * (1 - abs(a)) ** 1.5
            return arm(s, lo - 1.5 * (1 - abs(a)) + (top - lo) * v, s * pi / 2 + a * wd, off + 1.8 * v * (1 - abs(a)) + 0.7 * (1 - abs(a)))
        grid(pauldron, 18, 7, lambda u, v, p: SILVER if v > 0.85 or v < 0.12 or abs(u - 0.5) < 0.05 else STEEL * (0.75 + 0.6 * noise.noise(p * 0.5)),
             'metal', sharp=20, thick=0.5)
    PART = 'fore' + k
    grid(lambda u, v: arm(s, 100 + 19 * v, u * tau, 0.8 + fold(100 + 19 * v, u * tau)), 28, 26, SLEEVE, 'leather', wrap=True, cap=True, sharp=32)
    # 紅色反摺大袖口與銀釦
    grid(lambda u, v: arm(s, 98.0 + (8.2 + 1.2 * cos(u * tau * 2)) * v, u * tau, 1.2 + 1.9 * v ** 0.8), 32, 4,
         lambda u, v, p: DRED if v > 0.88 or v < 0.1 else mix(DRED, RED, 0.8 + 0.5 * noise.noise(p * 0.3)), 'cloth', wrap=True, sharp=30, thick=0.6)
    for z in (101.0, 104.0):
        c = arm(s, z, s * 1.0, 2.7)
        sweep([c, c + Vector((s * 0.7, -0.4, 0))], 0.7, SILVER, 'metal', 1, 6, sharp=20)
    # 手套：手掌加五指，指尖是爪
    GLOVE = mix(BLACK, GREY, 0.35)
    PALM = [(84.5, 1.15, 3.7), (88, 1.45, 4.0), (92, 1.6, 3.3), (95, 1.8, 2.5), (100, 2.3, 2.7)]

    def palm(u, v):
        z = 84.5 + 15.5 * v
        rx, ry = table(PALM, z)
        a = u * tau
        return Vector((s * AX + spow(sin(a), 0.8) * rx, 0.8 - spow(cos(a), 0.8) * ry, z))
    grid(palm, 20, 14, GLOVE, 'leather', wrap=True, cap=True)
    fingers = [((0, -2.1, 85.2), (0, -0.16, -1), 7.6), ((0, -0.1, 84.8), (0, -0.03, -1), 8.6), ((0, 1.8, 85.0), (0, 0.1, -1), 8.0),
               ((0, 3.4, 85.8), (0, 0.24, -1), 6.6), ((0, -2.4, 91.5), (-0.25, -0.85, -0.8), 6.6)]
    for i, (b, d, ln) in enumerate(fingers):
        b, d = Vector((s * AX + b[0], b[1], b[2])), Vector((s * d[0], d[1], d[2])).normalized()
        curl = Vector((-s, 0, 0)) * ((0.10 + 0.05 * i) if i < 4 else 0.02)
        pts = [b - d * 1.2, b + d * ln * 0.4 + curl * ln * 0.25, b + d * ln * 0.72 + curl * ln * 0.9, b + d * ln + curl * ln * 1.9]
        sweep(pts, lambda t: (1.0 if i == 4 else 0.92) * (1 - 0.35 * t) * (1 + 0.1 * cos(t * 3 * tau)), GLOVE, 'leather', 12, 8)
        e = Vector(pts[-1])
        dd = (e - Vector(pts[-2])).normalized()
        sweep([e - dd * 0.9, e + dd * 1.0, e + dd * 2.7 + curl * 2], lambda t: 0.68 * (1 - t) + 0.02, lambda u, v: mix(RED, HOT, v), 'horn', 5, 6)

# ---------- 頭：正面是 (x, z) 的高度場，五官貼片可以貼合 ----------
PART = 'head'
CH = 155.0  # 下巴高度
HY = -1.5
HEAD = [(-0.2, 0.7, 7.2, -6.0, 6.5), (0.5, 1.75, 7.9, -4.2, 5.6), (2.0, 3.15, 8.1, -1.4, 3.6), (4.4, 4.75, 8.3, 2.6, 1.6),
        (7.0, 5.85, 8.5, 6.4, 0.3), (10.0, 6.65, 8.6, 8.6, 0.0), (13.0, 7.1, 8.8, 9.4, 0.0), (16.0, 7.1, 8.7, 9.6, 0.0),
        (19.0, 6.2, 7.2, 8.6, 0.3), (21.4, 4.0, 4.2, 5.8, 0.6), (22.4, 0.4, 0.4, 0.6, 0.8)]
g2 = lambda x, z, x0, z0, sx, sz: exp(-((x - x0) / sx) ** 2 - ((z - z0) / sz) ** 2)
EX, EZ = 3.15, 10.7


def feature(x, z):
    a = abs(x)
    d = -0.75 * g2(a, z, 2.9, 10.9, 1.9, 1.15) + 0.42 * g2(a, z, EX, EZ, 1.5, 0.8)
    d += 0.35 * g2(a, z, 2.9, 12.9, 2.2, 0.7) + 0.4 * g2(a, z, 4.5, 8.3, 1.5, 1.3) - 0.35 * g2(a, z, 4.4, 5.4, 1.3, 1.6)
    if z > 7.7:
        nose = 0.3 + 1.75 * max(0, min(1, (12.2 - z) / 4.5)) ** 1.25
        nose *= max(0, min(1, (13.5 - z) / 1.5))
    else:
        nose = 2.05 * exp(-((7.7 - z) / 0.42) ** 2)
    wid = 0.62 + 0.2 * max(0, min(1, (10.5 - z) / 2.8))
    d += nose * exp(-(a / wid) ** 2) + 0.5 * g2(a, z, 0.95, 7.45, 0.42, 0.45)
    d += 0.5 * g2(a, z, 0.5, 5.35, 1.15, 0.38) + 0.62 * g2(a, z, 0, 4.45, 1.25, 0.42) - 0.4 * g2(a, z, 0, 4.92, 1.7, 0.16)
    d += -0.22 * g2(a, z, 0, 3.5, 1.5, 0.45) + 0.3 * g2(a, z, 0, 1.4, 1.1, 1.0) - 0.15 * g2(a, z, 0, 6.3, 0.25, 0.5)
    return d


def face(x, z, off=0.0):
    w, f, b, mid = table(HEAD, z)
    q = max(0.0, 1 - min(1, abs(x) / w) ** 2.3) ** (1 / 2.3)
    return Vector((x, HY - (mid + (f - mid) * q + feature(x, z)) - off, CH + z))


def head(u, v):
    z = -0.2 + 22.6 * v
    w, f, b, mid = table(HEAD, z)
    th = (u - 0.5) * tau
    th = th - 0.35 * sin(th)  # 正面分得比較密
    x = sin(th) * w
    if cos(th) >= 0:
        return face(x, z)
    return Vector((x, HY + (-mid + (b + mid) * abs(cos(th)) ** 0.9), CH + z))


def head_col(u, v, p):
    z, a = p.z - CH, abs(p.x)
    c = mix(SHADE, SKIN, 0.85)
    if p.y < 0:
        c = mix(c, lin('d9807f'), 0.35 * g2(a, z, 4.6, 7.9, 1.5, 1.2))
        c = mix(c, SHADE, 0.5 * g2(a, z, 0, 7.0, 1.2, 0.35))
    return c


grid(head, 84, 76, head_col, 'skin', wrap=True, sharp=0 or 80)


def decal(lo, hi, x0, x1, off, col, mat, nx=22, nz=5):
    """貼在臉上的色塊：lo(x)、hi(x) 是上下邊"""
    def fn(u, v):
        x = x0 + (x1 - x0) * u
        return face(x, lo(x) + (hi(x) - lo(x)) * v, off)
    return grid(fn, nx, nz, col, mat, sharp=80)


for s in (-1, 1):
    # 蝙蝠狀眼妝：上緣貼眉、下緣三個尖角
    MASK = [(1.0, 9.6), (1.5, 8.6), (1.9, 9.2), (2.6, 6.6), (3.2, 8.4), (3.9, 7.7), (4.5, 5.4), (5.0, 8.0), (5.9, 9.0), (6.35, 11.6)]

    def mask_lo(x):
        x = abs(x)
        for (x0, z0), (x1, z1) in zip(MASK, MASK[1:]):
            if x <= x1:
                return z0 + (z1 - z0) * (x - x0) / (x1 - x0)
        return MASK[-1][1]
    mask_hi = lambda x: 10.6 + 2.6 * min(1, (abs(x) - 1.0) / 1.6) ** 0.6 - 0.9 * max(0, (abs(x) - 4.6) / 1.75) ** 2
    decal(mask_lo, lambda x: max(mask_lo(x), mask_hi(x)), s * 1.0, s * 6.3, 0.05,
          lambda u, v, p: mix(lin('6e1020'), lin('1c0509'), 1.25 * exp(-((p.z - CH - 10.9) / 1.5) ** 2 - ((abs(p.x) - 3.1) / 2.3) ** 2)), 'cloth', 64, 12)
    # k: 0 內眼角 → 1 外眼角（外側上揚）
    I, O = 1.45, 5.0
    K = lambda x: max(0, min(1, (abs(x) - I) / (O - I)))
    base = lambda x: EZ - 0.35 + 0.75 * K(x)
    up = lambda x: base(x) + 1.3 * max(0, sin(pi * K(x) ** 0.85)) ** 0.75
    dn = lambda x: base(x) - 0.5 * max(0, sin(pi * K(x) ** 1.2)) ** 0.9
    decal(dn, up, s * I, s * O, 0.10, lambda u, v, p: mix(lin('f3ecea'), lin('a98e94'), (v - 0.55) * 1.6), 'eye', 24, 6)
    ic = (s * 3.15, EZ + 0.42)

    def disc(r, off, col, rz=1.0, dx=0, dz=0):
        def fn(u, v):
            x, z = ic[0] + dx + cos(u * tau) * r * v, ic[1] + dz + sin(u * tau) * r * v * rz
            return face(x, max(dn(x), min(up(x), z)), off)
        grid(fn, 24, 4, col, 'eye', wrap=True, sharp=80)
    disc(0.92, 0.15, lambda u, v, p: DARK if v > 0.9 else mix(lin('d3dce0'), lin('55646c'), 0.5 + (p.z - CH - ic[1]) * 0.8))
    disc(0.36, 0.19, DARK, 1.35)
    disc(0.17, 0.23, Vector((1, 1, 1)), 1.0, -0.28, 0.32)
    # 眼線：上緣粗、外側拉長上翹；下緣細
    E = O + 1.25
    lash_lo = lambda x: up(x) - 0.06 if abs(x) < O else base(O) + (abs(x) - O) * 0.55
    lash_hi = lambda x: (up(x) + 0.16 + 0.3 * K(x)) if abs(x) < O else lash_lo(x) + 0.46 * (E - abs(x)) / (E - O) + 0.01
    decal(lash_lo, lash_hi, s * (I - 0.15), s * E, 0.2, DARK, 'eye', 34, 2)
    decal(lambda x: dn(x) - 0.14, lambda x: dn(x) + 0.03, s * I, s * O, 0.17, lin('2a0a12'), 'eye', 24, 1)
    # 眉：高挑細長
    brow = lambda x: 12.75 + 1.25 * sin(min(1, (abs(x) - 1.4) / 4.6) * 2.2)
    decal(lambda x: brow(x) - 0.26 * (1 - ((abs(x) - 1.4) / 4.7) ** 2), brow, s * 1.4, s * 6.0, 0.16, lin('2c060b'), 'hair', 18, 2)
# 嘴唇：深酒紅，唇峰與唇線
MW = 1.95
m_mid = lambda x: 4.93 + 0.16 * (abs(x) / MW) ** 2 - 0.05 * exp(-(x / 0.4) ** 2)
m_up = lambda x: m_mid(x) + 0.78 * (1 - (abs(x) / MW) ** 1.7) - 0.16 * exp(-(x / 0.32) ** 2)
m_dn = lambda x: m_mid(x) - 1.0 * (1 - (abs(x) / MW) ** 2) ** 0.8 if abs(x) < MW else m_mid(x)
decal(m_mid, m_up, -MW, MW, 0.22, lambda u, v, p: mix(lin('0c0508'), lin('2b0f15'), v), 'eye', 26, 4)
decal(m_dn, m_mid, -MW, MW, 0.22, lambda u, v, p: mix(lin('33141b'), lin('10070a'), v * v), 'eye', 26, 4)
decal(lambda x: m_mid(x) - 0.07, lambda x: m_mid(x) + 0.05, -MW - 0.15, MW + 0.15, 0.3, DARK, 'eye', 26, 1)
for s in (-1, 1):  # 尖耳朵與耳環
    sweep([(s * 6.4, 0.2, CH + 9.5), (s * 8.4, 1.6, CH + 11.2), (s * 11.2, 3.4, CH + 13.4)], lambda t: 1.7 * (1 - t ** 1.4) + 0.05, SKIN, 'skin', 8, 8,
          flat=0.4, face=(0, -1, 0.2))
    sweep([(s * 7.4, -0.4, CH + 8.6), (s * 7.6, -0.5, CH + 6.0), (s * 7.6, -0.5, CH + 3.6)], lambda t: 0.12 + 0.55 * t ** 3 * (1.3 - t), SILVER, 'metal', 8, 5)

# ---------- 頭髮 ----------
SC, SR = Vector((0, HY + 0.6, CH + 12.6)), Vector((7.9, 10.0, 10.6))
H0, H1, H2 = lin('32030b'), lin('9c0c1e'), lin('d92c35')


def scalp(az, el, off=0.0):
    """az：0 正面、+ 往她左邊；el：0 水平、pi/2 頭頂"""
    return SC + Vector((sin(az) * cos(el) * (SR.x + off), -cos(az) * cos(el) * (SR.y + off), sin(el) * (SR.z + off)))


def strand(pts, width, tone, seg=14, flat=0.42, tip=3.2):
    path = [Vector(catmull([tuple(p) for p in pts], i / 6)) for i in range(7)]
    out = Vector((path[2].x, path[2].y - SC.y, 0.0))
    sweep(pts, lambda t: width * (0.72 + 0.4 * sin(pi * min(1, t * 1.05 + 0.08))) * (1 - t ** tip) + 0.03,
          lambda u, v: mix(H0, H1, v * 2.6 + 0.12) * tone * (1.08 if cos(3 * u * tau) > 0 else 0.84) if v < 0.6 else
          mix(H1, H2, (v - 0.6) * 1.5) * tone * (1.08 if cos(3 * u * tau) > 0 else 0.86),
          'hair', seg, 9, flat, out if out.length > 0.1 else (0, -1, 0), ridge=0.12, sharp=40)


grid(lambda u, v: scalp(0.62 + u * (tau - 1.24), -0.5 + v * (pi / 2 + 0.5), 0.2), 40, 16, H0 * 1.4, 'hair', sharp=80)
DIR = lambda az, el: Vector((sin(az) * cos(el), -cos(az) * cos(el), sin(el)))
on_scalp = lambda d, off: SC + Vector((d.x * (SR.x + off), d.y * (SR.y + off), d.z * (SR.z + off)))
BUN = DIR(pi, 0.12)
for i in range(38):  # 從髮際往後梳到髮髻
    a = i / 38 * tau
    front = 0.5 + 0.5 * cos(a)
    d0 = DIR(math.atan2(sin(a), cos(a)), -0.62 + 1.25 * front ** 0.8)
    off = 0.7 + 0.35 * (i % 2)
    pts = [on_scalp(d0.slerp(BUN, t, d0), off + 0.5 * sin(pi * t)) for t in (0, 0.25, 0.5, 0.75, 1.0)] if d0.dot(BUN) < 0.97 else None
    if pts:
        strand(pts, random.uniform(1.25, 1.6), random.uniform(0.8, 1.15), 12, 0.5, 6)
BC = on_scalp(BUN, 3.2)
grid(lambda u, v: BC + Vector((sin(v * pi) * cos(u * tau) * 4.3, -cos(v * pi) * 3.9, sin(v * pi) * sin(u * tau) * 4.3)), 16, 8, H0 * 1.5, 'hair', wrap=True)
for i in range(11):  # 髮髻：螺旋包起的髮束
    pts = []
    for j in range(6):
        t = j / 5
        q = i / 11 * tau + t * 2.7
        rr = 4.6 * max(0.12, 1 - (2 * t - 1) ** 2 * 0.93) ** 0.5
        pts.append(BC + Vector((cos(q) * rr, -3.6 + 8.0 * t, sin(q) * rr)))
    strand(pts, random.uniform(1.15, 1.5), random.uniform(0.8, 1.2), 16, 0.6, 5)
for s in (-1, 1):  # 臉側垂到胸前的直髮
    for i in range(9):
        k = i / 8
        lay = 0.5 * (i % 2)
        a, b = scalp(s * (0.35 + 0.5 * k), 1.05, 1.0 + lay), scalp(s * (0.86 + 0.42 * k), 0.42, 1.2 + lay)
        x = 7.9 + 0.7 * sin(pi * k) + lay * 0.5
        y = -6.9 + 5.6 * k
        end = CH - 19 + 5.0 * k - 1.6 * ((i * 4) % 3)
        c = Vector((s * (x + 0.2), y + HY * 0.3, CH + 10))
        d = Vector((s * x, y - 0.6, CH + 1))
        z2 = (CH + end) / 2
        e = Vector((s * (x - 0.1), min(front_y(x, z2) - 3.6, y - 0.8) + 0.4 * lay, z2))
        f = Vector((s * (x - 1.2), front_y(x - 1.2, end) - 3.6 + lay, end))
        strand([a, b, c, d, e, f], random.uniform(1.25, 1.6), random.uniform(0.85, 1.15), 22, 0.4, 6)
for i in range(11):  # 她左側的齊瀏海
    k = i / 10
    x = -1.6 + 8.2 * k
    a, b = scalp(-0.2 + 0.5 * k, 1.15, 0.9), scalp(-0.22 + 1.0 * k, 0.72, 1.3)
    c, d = face(x * 0.97, 16.0, 1.6), face(min(x, 6.6), 12.7 - 1.0 * k ** 2 + 0.3 * (i % 2) - 1.3 * max(0, k - 0.75) * 4, 1.1)
    strand([a, b, c, d], random.uniform(0.95, 1.2), random.uniform(0.85, 1.2), 12, 0.42, 6)
for i in range(4):  # 右側貼著太陽穴往下的瀏海
    k = i / 3
    a, b = scalp(-0.3 - 0.3 * k, 1.1, 1.0), scalp(-0.45 - 0.5 * k, 0.6, 1.4)
    strand([a, b, face(-4.4 - 1.6 * k, 13.5, 1.4), face(-5.6 - 0.75 * k, 7.5, 1.2), Vector((-6.4 - 0.9 * k, -7.2, CH - 2 - 4 * k))],
           random.uniform(1.0, 1.25), random.uniform(0.85, 1.15), 16, 0.42, 4)
for dx, w in ((0.0, 0.62), (0.75, 0.4)):  # 斜劃過右眼的一撮
    strand([scalp(-0.15, 1.1, 1.1), scalp(-0.18, 0.7, 1.7), face(-1.3 - dx, 13.6, 1.5), face(-2.7 - dx, 8.8, 1.6), face(-4.4 - dx, 3.8, 1.7),
            Vector((-5.6 - dx, -8.8, CH - 3))], w, 1.05, 20, 0.45, 3)

# ---------- 小軍帽 ----------
HAT = Matrix.Translation((-3.0, HY - 3.0, CH + 20.6)) @ Matrix.Rotation(-0.3, 4, 'Y') @ Matrix.Rotation(0.2, 4, 'X') @ Matrix.Scale(0.8, 4)


def ring(prof, col, mat, n=40, **kw):
    def fn(u, v):
        z, rx, ry, dy = prof[round(v * (len(prof) - 1))]
        a = u * tau
        return HAT @ Vector((sin(a) * rx, -cos(a) * ry + dy, z + 1.3 * cos(a) * (z / 7) ** 2 * min(1, rx / 10)))
    return grid(fn, n, len(prof) - 1, col, mat, wrap=True, **kw)


ring([(0, 8.0, 9.3, 0), (0.5, 8.3, 9.6, 0), (3.2, 8.1, 9.4, 0), (3.7, 8.4, 9.7, 0), (5.6, 10.2, 11.2, 0), (6.8, 10.8, 11.8, 0),
      (7.6, 10.0, 11.0, 0), (8.0, 6.0, 7.0, 0), (8.1, 0.05, 0.05, 0)],
     lambda u, v, p: SILVER * 0.45 if 0.3 < v < 0.42 else DARK, 'cloth', sharp=25)


def visor(u, v):
    a = (u - 0.5) * 2.3
    r = 1 + (0.42 * cos(a * 1.25)) * v
    return HAT @ Vector((sin(a) * 8.4 * r, -cos(a) * 9.7 * r, 0.6 - 2.4 * v * v * cos(a) - 0.4 * v))


grid(visor, 24, 6, lambda u, v, p: GREY if v > 0.9 else DARK, 'cloth', thick=0.5)
sweep([HAT @ Vector((sin(a) * 8.6, -cos(a) * 9.9, 3.0)) for a in (-1.5, -0.75, 0, 0.75, 1.5)], 0.22, SILVER, 'metal', 24, 5)
sweep([HAT @ Vector((sin(a) * 8.9, -cos(a) * 10.2, 1.7 - 0.8 * cos(a))) for a in (-1.4, -0.7, 0, 0.7, 1.4)], 0.26, SILVER, 'metal', 24, 5)
poly([HAT @ Vector((x * 0.95, -10.9 + abs(x) * 0.22, 4.6 + z * 1.05)) for x, z in BAT], 0.45, SILVER, 'metal', 0.18)

# ---------- 長彎角 ----------
for s in (-1, 1):
    pts = [(s * 5.6, 1.0, CH + 17), (s * 9.6, 1.6, CH + 20.5), (s * 14.0, 2.6, CH + 27), (s * 14.6, 2.6, CH + 36), (s * 11.6, 1.0, CH + 45),
           (s * 10.2, -1.0, CH + 52), (s * 12.0, -2.4, CH + 59)]
    sweep(pts, lambda t: 2.15 * (1 - t ** 1.5) * (1 + 0.09 * abs(sin(t * 34)) * (1 - t)) + 0.05,
          lambda u, v: mix(lin('2b2530'), lin('8c1220'), (v - 0.72) * 3) * (1.6 if sin(v * 34) ** 2 > 0.7 else 0.8), 'horn', 50, 9, ridge=0.1, folds=5, sharp=30)

    def web(u, v, s=s, pts=pts):
        t = 0.1 + 0.72 * v
        q = Vector(catmull(pts, t))
        saw = ((v * 3) % 1.0) if v < 0.999 else 0
        d = (1.2 + 6.8 * saw ** 1.6) * (1.05 - 0.6 * v) * min(1, (1 - v) * 6)
        return q + Vector((s * 0.95, 0.55, 0.45 * u)) * (d * u + 0.8 * (1 - v))
    grid(web, 6, 48, lambda u, v, p: mix(lin('5a0a1c'), lin('b01632'), u * 1.1), 'wing', sharp=50, thick=0.35)

# ---------- 蝙蝠翼：骨架加有弧度的翼膜 ----------
W0, W1, W2 = lin('1e0206'), lin('7a0a15'), lin('b81a26')


def quadpt(a, b, c, t):
    return a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t


def membrane(fa, fb, sag, billow, normal, nu=12, nv=18, tail=False):
    """fa、fb 是兩根指骨曲線（0 根 → 1 尖）；外緣往內凹"""
    def fn(u, v):
        w = v * (1 - sag * sin(pi * u) * v)
        return fa(w).lerp(fb(w), u) + normal * (billow * sin(pi * u) * sin(pi * min(1, v * 0.85 + 0.1)))

    def col(u, v, p):
        if tail:
            return SILVER * 0.8 if v > 0.95 else mix(DARK, GREY, 0.3 + 0.4 * noise.noise(p * 0.15))
        vein = abs(sin(u * pi * 4 + 3 * noise.noise(p * 0.05)))
        c = mix(W0, W1, 0.25 + v * 1.0) if v < 0.75 else mix(W1, W2, (v - 0.75) * 3)
        return c * (0.62 if vein < 0.16 else 1.0) * (0.85 + 0.5 * noise.noise(p * 0.12))
    grid(fn, nu, nv, col, 'leather' if tail else 'wing', sharp=50, thick=0.4)


for s, k in ((1, 'L'), (-1, 'R')):
    PART = 'wing' + k
    m = lambda x, y, z: Vector((s * x, y, z))
    root, elbow, wrist = m(4.5, 11.0, 134), m(29, 21, 147), m(50, 18, 163)
    normal = m(0.15, -1, 0.1).normalized()
    BONE = lambda u, v: mix(lin('2a0a10'), lin('6e0f1a'), v)
    sweep([root, m(16, 18, 138.5), elbow], lambda t: 2.5 - 0.7 * t, BONE, 'horn', 10, 8, ridge=0.12)
    sweep([elbow, m(40, 21, 155), wrist], lambda t: 1.9 - 0.5 * t, BONE, 'horn', 10, 8, ridge=0.12)
    sweep([wrist, wrist + m(1, -1, 5), wrist + m(-2.5, -4, 11)], lambda t: 1.5 * (1 - t) + 0.04, DARK * 1.5, 'horn', 8, 7)
    sweep([elbow, elbow + m(-1, 1, 4), elbow + m(-3, 0, 8)], lambda t: 1.3 * (1 - t) + 0.04, DARK * 1.5, 'horn', 6, 7)
    # 指骨：從腕部放射
    tips = [(m(88, 16, 180), m(128, 4, 177)), (m(80, 20, 164), m(95, 13, 136)), (m(60, 22, 151), m(63, 17, 124))]
    curves = []
    for c1, c2 in tips:
        f = (lambda c1, c2: lambda t: quadpt(wrist, c1, c2, t))(c1, c2)
        curves.append(f)
        sweep([f(i / 6) for i in range(7)], lambda t: 1.15 * (1 - t) ** 0.8 + 0.1, BONE, 'horn', 18, 6, ridge=0.1)
        e, d = f(1.0), (f(1.0) - f(0.93)).normalized()
        sweep([e - d * 1.0, e + d * 2.0, e + d * 4.5], lambda t: 0.6 * (1 - t) + 0.02, DARK * 1.5, 'horn', 4, 5)
    for i, sg in enumerate((0.36, 0.26)):
        membrane(curves[i], curves[i + 1], sg, 4.0, normal)
    # 手肘內側到身體的翼膜
    armline = lambda t: wrist.lerp(elbow, t * 2) if t < 0.5 else elbow.lerp(root, t * 2 - 1)
    low = lambda t: curves[-1](1.0).lerp(m(6, 12.0, 121), t)

    def inner(u, v):
        a = armline(u)
        b = low(u) + Vector((0, 0, 1)) * (7 * abs(sin(pi * u * 2)) ** 0.8)
        b = a.lerp(b, v) + (curves[-1](v) - wrist.lerp(curves[-1](1.0), v)) * (1 - u) ** 3
        return b + normal * 3.0 * sin(pi * v) * abs(sin(pi * u * 2))
    grid(inner, 28, 14, lambda u, v, p: (mix(W0, W1, 0.25 + v) if v < 0.75 else mix(W1, W2, (v - 0.75) * 3)) * (0.85 + 0.5 * noise.noise(p * 0.12)),
         'wing', sharp=50, thick=0.4)
    f = lambda t: elbow.lerp(low(0.5), t)
    sweep([f(i / 4) + normal * -0.2 for i in range(5)], lambda t: 0.95 * (1 - t) + 0.1, BONE, 'horn', 10, 6)

    # 後擺：從腰後垂下的紅色尖擺，像收起的小翼
    PART = 'coat' + k
    ribs = []
    for j, (th0, x1, ye, ze) in enumerate(((3.0, 6, 26, 50), (2.65, 15, 32, 30), (2.25, 22, 27, 45), (1.85, 24, 17, 64))):
        a = torso(108.5, th0, 2.0)
        a = m(abs(a.x), a.y, a.z)
        c = m(x1, ye, ze)
        b = (a + c) / 2 + m(1.0, 5.0, 5)
        f = (lambda a, b, c: lambda t: quadpt(a, b, c, t))(a, b, c)
        ribs.append(f)
        sweep([f(i / 6) for i in range(7)], lambda t: 0.62 * (1 - t) ** 0.6 + 0.1, lambda u, v: mix(HOT, RED, v) if v < 0.86 else SILVER, 'cloth', 16, 5)
        if j in (1, 2):  # 分岔的紅紋
            g = ribs[-1]
            e = m(x1 + (4 if j == 2 else -4), ye - 1.5, ze + 24)
            sweep([g(0.35), (g(0.55) + e) / 2 + m(0, 1.6, 0), e], lambda t: 0.45 * (1 - t) + 0.06, RED, 'cloth', 8, 5)
    for j in range(3):
        membrane(ribs[j], ribs[j + 1], 0.1, 1.2, m(0.3, 1, 0).normalized(), 7, 18, True)

# ---------- 姿勢 ----------
RIG = {'body': (None, (0, 0, 100)), 'head': ('body', (0, 0, 154)), 'hair': ('head', (0, 5, 166)),
       'armL': ('body', (AX, 0.8, SH)), 'armR': ('body', (-AX, 0.8, SH)), 'foreL': ('armL', (AX, 0.8, EL)), 'foreR': ('armR', (-AX, 0.8, EL)),
       'legL': ('body', (8.6, 0, 92)), 'legR': ('body', (-8.6, 0, 92)), 'shinL': ('legL', (8, 0, 50)), 'shinR': ('legR', (-8, 0, 50)),
       'wingL': ('body', (4.5, 11.5, 138)), 'wingR': ('body', (-4.5, 11.5, 138)), 'coatL': ('body', (4, 9, 103)), 'coatR': ('body', (-4, 9, 103))}
# 角度（度）：依 X、Y、Z 順序。右手舉起托掌、左手垂在身側，雙腳略交錯
POSE = {'body': (0, -3, 0), 'head': (4, 3, -6), 'armR': (-28, 42, 0), 'foreR': (-62, 18, -40), 'armL': (12, -17, 0), 'foreL': (-22, -5, 0),
        'legL': (-5, 2, 0), 'legR': (-13, 0, 0), 'shinL': (8, 0, 0), 'shinR': (30, 0, 0), 'wingL': (0, -3, -4), 'wingR': (0, 3, 4)}
cache = {}


def world(part):
    if part not in cache:
        parent, piv = RIG[part]
        e = [math.radians(a) for a in POSE.get(part, (0, 0, 0))]
        r = Matrix.Rotation(e[2], 4, 'Z') @ Matrix.Rotation(e[1], 4, 'Y') @ Matrix.Rotation(e[0], 4, 'X')
        loc = Matrix.Translation(piv) @ r @ Matrix.Translation(-Vector(piv))
        cache[part] = (world(parent) if parent else Matrix()) @ loc
    return cache[part]


for o in scene.objects:
    if o.type == 'MESH':
        o.matrix_world = world(o['part'])
dg = bpy.context.evaluated_depsgraph_get()
tris = {}
for o in scene.objects:
    if o.type == 'MESH':
        me = o.evaluated_get(dg).to_mesh()
        tris[o['part']] = tris.get(o['part'], 0) + sum(len(p.vertices) - 2 for p in me.polygons)
print('TRIANGLES', sum(tris.values()), tris)

# ---------- 匯出給網頁用：model/vamp.py -- --export js/boss_data.js ----------
if ARGS[0] == '--export':
    import base64, json
    import numpy as np
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    KIND = {'metal': 'metal', 'eye': 'gloss', 'horn': 'gloss'}
    groups = {}
    for o in scene.objects:
        if o.type != 'MESH':
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        g = groups.setdefault((o['part'], KIND.get(o.name.split('.')[0], 'matte')), [[], [], [], 0])
        col = me.color_attributes['col']
        assert len(col.data) == len(me.vertices)
        piv = world(o['part']) @ Vector(RIG[o['part']][1])
        for v, c in zip(me.vertices, col.data):
            p = o.matrix_world @ v.co - piv
            g[0].append((p.x, p.z, -p.y))  # Blender z 朝上 → three.js y 朝上
            g[1].append(c.color[:3])
        for tri in me.loop_triangles:
            g[2].extend(i + g[3] for i in tri.vertices)
        g[3] += len(me.vertices)
    parts = {}
    for name, (parent, piv) in RIG.items():
        p = world(name) @ Vector(piv)
        parts[name] = {'parent': parent, 'pivot': [round(p.x, 3), round(p.z, 3), round(-p.y, 3)]}
    meshes = []
    for (part, kind), (pos, col, idx, _) in groups.items():
        P = np.round(np.array(pos) * 100).astype('<i2')  # 單位 0.01 公分
        C = np.round(np.sqrt(np.clip(col, 0, 1)) * 255).astype('u1')  # 開根號存，暗色才不會斷層
        meshes.append({'part': part, 'kind': kind, 'p': b64(P), 'c': b64(C), 'i': b64(np.array(idx, '<u4'))})
    with open(ARGS[1], 'w', encoding='utf-8') as f:
        f.write('/* 由 model/vamp.py 產生，不要手改 */\nwindow.BOSS_DATA=' +
                json.dumps({'parts': parts, 'meshes': meshes}, separators=(',', ':')) + ';\n')
    sys.exit(0)

# ---------- 預覽圖 ----------
wd = bpy.data.worlds.new('w')
scene.world = wd
wd.use_nodes = True
nt = wd.node_tree
bg = nt.nodes['Background']
bg.inputs['Color'].default_value = (0.36, 0.36, 0.42, 1)
lit = nt.nodes.new('ShaderNodeBackground')
lit.inputs['Color'].default_value = (0.75, 0.75, 0.85, 1)
lit.inputs['Strength'].default_value = 0.8
ray, sw = nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeMixShader')
nt.links.new(ray.outputs['Is Camera Ray'], sw.inputs['Fac'])
nt.links.new(lit.outputs['Background'], sw.inputs[1])
nt.links.new(bg.outputs['Background'], sw.inputs[2])
nt.links.new(sw.outputs['Shader'], nt.nodes['World Output'].inputs['Surface'])
for d, energy, color in (((0.6, -1, 0.9), 2.7, (1, 0.96, 0.93)), ((-1, -0.4, 0.3), 1.3, (0.8, 0.75, 1)), ((-0.5, 1, 0.7), 2.6, (1, 0.45, 0.6))):
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy, l.color, l.angle = energy, color, 0.12
    lo = bpy.data.objects.new('sun', l)
    lo.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(lo)
cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
scene.collection.objects.link(co)
scene.camera = co
cam.clip_end = 5000
scene.render.engine = 'CYCLES'
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'


def shoot(name, d, dist, target, lens, res):
    if ONLY and name not in ONLY:
        return
    t = Vector(target)
    co.location = t + Vector(d).normalized() * dist
    co.rotation_euler = (co.location - t).to_track_quat('Z', 'Y').to_euler()
    cam.lens = lens
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT, 'vamp_%s.png' % name)
    bpy.ops.render.render(write_still=True)


shoot('front', (0, -1, 0.04), 800, (0, 0, 108), 100, (1100, 1000))
shoot('front34', (0.6, -1, 0.12), 800, (0, 0, 108), 100, (1100, 1000))
shoot('back34', (-0.55, 1, 0.2), 800, (0, 0, 108), 100, (1100, 1000))
shoot('face', (0.28, -1, 0.02), 220, (0, 0, 166), 110, (900, 900))
