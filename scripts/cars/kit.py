"""Add-on pieces: small implicit solids, revolved shapes, wheels and seats."""
import numpy as np
import pyfqmr
from lib import *
from build import normals


def solid(b, mat, f, lo, hi, h, keep=.25, mirror=True, sharp=False):
    """Meshes a whole small solid. Fields take x, y, z arrays and are negative inside."""
    g = lambda p: f(p[:, 0], p[:, 1], p[:, 2])
    p, t = blob(g, lo, hi, h)
    s = pyfqmr.Simplify()
    s.setMesh(p, t)
    s.simplify_mesh(target_count=max(60, int(len(t) * keep)), aggressiveness=4, preserve_border=True, verbose=False)
    p, t, _ = s.getMesh()
    b.add(mat, p, t.astype(int), None if sharp else grad(g, p, h * .15), mirror)


def blob(g, lo, hi, h):
    from skimage.measure import marching_cubes
    ax = [np.arange(l - h, u + 2 * h, h) for l, u in zip(lo, hi)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    v = forked(g)(G.reshape(-1, 3)).reshape(G.shape[:3])
    p, t, _, _ = marching_cubes(v, 0, spacing=(h,) * 3)
    p = p + [a[0] for a in ax]
    keep = p[:, 0] < 0
    p, t = relax_free(g, p, t, h)
    return p, t


def relax_free(g, p, t, h):
    from scipy.sparse import coo_matrix
    n = len(p)
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)).tocsr()
    A = A + A.T
    A.data[:] = 1
    deg = np.asarray(A.sum(1)).ravel()
    for _ in range(3):
        d = A @ p / deg[:, None] - p
        q = grad(g, p, h * .15)
        p = project(g, p + .5 * (d - q * (d * q).sum(1, keepdims=True)), 2, h * .5)
    return p, t


def ellipsoid(x, y, z, c, r, k=2.0):
    q = np.abs(x - c[0]) / r[0], np.abs(y - c[1]) / r[1], np.abs(z - c[2]) / r[2]
    return ((q[0]**k + q[1]**k + q[2]**k)**(1 / k) - 1) * min(r)


def box(x, y, z, c, r, k):
    return smax(smax(np.abs(x - c[0]) - r[0], np.abs(y - c[1]) - r[1], k), np.abs(z - c[2]) - r[2], k)


def capsule(x, y, z, a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    q = np.stack([x, y, z], -1) - a
    t = np.clip(q @ d / (d @ d), 0, 1)
    return np.linalg.norm(q - t[..., None] * d, axis=-1) - r


def plate(x, u, v, outline, x0, w, k=.004):
    """Outline drawn on (u, v), extruded along x."""
    return smax(poly_sd(np.c_[u, v], outline), np.abs(x - x0) - w, k)


def revolve(b, mat, prof, c=(0, 0, 0), seg=64, mirror=False, angle=35, arc=(0, 2 * np.pi)):
    """Profile of (x along axle, radius) turned around the axle; add-on goes to b as one part."""
    prof = np.array(prof, float)
    full = arc[1] - arc[0] > 6.28
    a = np.linspace(arc[0], arc[1], seg, endpoint=not full)
    P = np.stack([np.repeat(prof[:, 0][None], seg, 0), np.outer(np.cos(a), prof[:, 1]), np.outer(np.sin(a), prof[:, 1])], -1)
    m = len(prof)
    i, j = np.meshgrid(np.arange(seg if full else seg - 1), np.arange(m - 1), indexing='ij')
    i, j = i.ravel(), j.ravel()
    i2 = (i + 1) % seg
    A, B, C, D = i * m + j, i * m + j + 1, i2 * m + j + 1, i2 * m + j
    b.add(mat, P.reshape(-1, 3) + c, np.concatenate([np.c_[A, B, C], np.c_[A, C, D]]), None if angle else None, mirror)


class Bag:
    """Collects parts like a Body does (for wheels)."""
    def __init__(self):
        self.parts = []

    def add(self, mat, p, t, n=None, mirror=False):
        p, t = np.asarray(p, float), np.asarray(t, int)
        a = p[t]
        keep = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1) > 1e-10
        t = t[keep]
        if n is None:
            n, p, t = normals(p, t)
        self.parts.append((mat, p, t, n, False))


def tyre(b, R, r, w, x=0.0):
    """Sidewall with a rim guard, rounded shoulders and four grooves. Outer face at +x."""
    h = w / 2
    s = [(-h * .80, r), (-h * .93, r + .012), (-h * 1.0, r + (R - r) * .45), (-h * .97, R - .022), (-h * .90, R - .008), (-h * .80, R - .002)]
    tread = []
    for c in (-.52, -.18, .18, .52):
        tread += [(c * h - .006, R), (c * h - .005, R - .007), (c * h + .005, R - .007), (c * h + .006, R)]
    out = [(h * .80, R - .002), (h * .90, R - .008), (h * .965, R - .020), (h * .985, R - .032), (h * 1.0, r + (R - r) * .50), (h * .985, r + .030), (h * 1.0, r + .024), (h * .99, r + .012), (h * .90, r + .004), (h * .84, r)]
    revolve(b, 'tyre', [(a + x, q) for a, q in s + tread + out], seg=60)


def wheel(R, r, w, spokes, hub, x=0.0, disc=.19, paint='rim', seg=60):
    """A full wheel around the axle at the origin, outer face towards +x."""
    b = Bag()
    b.rim = r
    tyre(b, R, r, w, x)
    h = w / 2
    revolve(b, paint, [(h * .86 + x, r + .004), (h * .93 + x, r + .002), (h * .93 + x, r - .006), (h * .86 + x, r - .013), (h * .55 + x, r - .022), (-h * .5 + x, r - .028), (-h * .85 + x, r - .004)], seg=seg)
    spokes(b, x)
    hub(b, x)
    revolve(b, 'disc', [(x - .035, .055), (x - .035, disc), (x - .065, disc), (x - .065, .055)], seg=56)
    revolve(b, 'dark', [(x - .034, .0), (x - .034, .115), (x - .036, .118)], seg=40)
    return b


def fold(y, z, n, turn=0.0):
    """Repeats a spoke pattern n times: returns radius and sideways distance from the nearest spoke."""
    r, a = np.hypot(y, z), np.arctan2(z, y) + turn
    s = 2 * np.pi / n
    a = (a + s / 2) % s - s / 2
    return r, a


def seat(b, x0, zc, y0, mat='seat', wings=True, bucket=True):
    """Front seat: cushion, shoulder-wide back and head part. z grows backwards."""
    def f(x, y, z):
        u = x - x0
        q = smin(box(u, y, z - .10 * u * u, (0, y0, zc), (.235, .065, .25), .06),
                 box(u, y, z - .30 * (y - y0) - .5 * u * u * -1, (0, y0 + .30, zc + .22), (.225 - .02, .30, .055), .07), .05)
        q = smin(q, box(np.abs(u), y, z - .30 * (y - y0), (.215, y0 + .30, zc + .175), (.028, .17, .07), .03), .03)
        q = smin(q, box(np.abs(u), y, z, (.225, y0 + .05, zc), (.03, .05, .22), .03), .02)
        return smin(q, box(u, y, z - .30 * (y - y0), (0, y0 + .66, zc + .205), (.125, .10, .05), .05), .03)
    solid(b, mat, f, (x0 - .30, y0 - .1, zc - .3), (x0 + .30, y0 + .80, zc + .60), .02, .22, mirror=True)


FONT = '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'   # Inter, SIL Open Font License


def lettering(text, height, slant=0.0, track=0.0, font=FONT):
    """Outlines of a word as a shapely shape, lower left at the origin."""
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    tt = TTFont(font)
    gs, cmap = tt.getGlyphSet(), tt.getBestCmap()
    k = height / tt['OS/2'].sCapHeight
    x, shapes = 0.0, []
    for ch in text:
        g = cmap[ord(ch)]
        pen = DecomposingRecordingPen(gs)
        gs[g].draw(pen)
        loops, cur = [], []
        for op, a in pen.value:
            if op == 'moveTo':
                cur = [a[0]]
            elif op == 'lineTo':
                cur.append(a[0])
            elif op == 'curveTo':
                p0, (c1, c2, p1) = np.array(cur[-1]), map(np.array, a)
                for s in np.linspace(0, 1, 7)[1:]:
                    cur.append(tuple((1 - s)**3 * p0 + 3 * (1 - s)**2 * s * c1 + 3 * (1 - s) * s * s * c2 + s**3 * p1))
            elif op in ('closePath', 'endPath'):
                loops.append(cur)
        glyph = Polygon()
        for l in loops:
            if len(l) > 2:
                glyph = glyph.symmetric_difference(Polygon(l).buffer(0))
        from shapely.affinity import affine_transform
        shapes.append(affine_transform(glyph, [k, slant * k, 0, k, x, 0]))
        x += gs[g].width * k + track
    return unary_union(shapes)


def flat(shape, size=.02):
    """Triangles of a flat shape, small enough to follow a curved skin."""
    import mapbox_earcut as ear
    import trimesh
    V, T, n = [], [], 0
    for g in (shape.geoms if hasattr(shape, 'geoms') else [shape]):
        if g.is_empty:
            continue
        rings = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]
        v = np.vstack(rings)
        t = np.asarray(ear.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32))).reshape(-1, 3)
        V.append(v)
        T.append(t.astype(int) + n)
        n += len(v)
    v, t = np.vstack(V), np.vstack(T)
    v, t = trimesh.remesh.subdivide_to_size(np.c_[v, np.zeros(len(v))], t, size)
    return v[:, :2], t


def sticker(b, field, mat, shape=None, mirror_of=None, lift=.0009, near=.5, size=.02):
    """Lays a flat shape drawn in (z, y) on both flanks, readable from both sides."""
    for s in (1, -1):
        v, t = flat(shape, size)
        z, y = v[:, 0] if s < 0 else mirror_of - v[:, 0], v[:, 1]
        lo, hi = np.full(len(v), near), np.full(len(v), 1.2)
        for _ in range(26):
            m = (lo + hi) / 2
            inside = field(np.c_[m, y, z]) < 0
            lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
        p = np.c_[lo, y, z]
        n = grad(field, p)
        p = (p + n * lift) * [s, 1, 1]
        n = n * [s, 1, 1]
        a = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        t = np.where(((a * n[t[:, 0]]).sum(1) < 0)[:, None], t[:, ::-1], t)
        b.add(mat, p, t, n, False)


def board(b, mat, shape, c, u, v, lift=0.0, size=1.0):
    """Lays a flat shape on a plane through c with axes u and v."""
    q, t = flat(shape, size)
    u, v = np.array(u, float), np.array(v, float)
    n = np.cross(u, v)
    p = np.array(c) + q[:, :1] * u + q[:, 1:] * v + n * lift
    a = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    t = np.where(((a @ n) < 0)[:, None], t[:, ::-1], t)
    b.add(mat, p, t, np.broadcast_to(n, p.shape).copy(), False)


def number_plate(b, c, u, v, text='CRZ 2026', w=.44, h=.105):
    from shapely.geometry import box as rect
    from shapely.affinity import translate
    r = rect(-w / 2, -h / 2, w / 2, h / 2)
    board(b, 'trim', r.buffer(.008), c, u, v)
    board(b, 'plate', r.buffer(-.004).buffer(.004), c, u, v, .003)
    s = lettering(text, h * .56, 0, .004)
    x0, y0, x1, y1 = s.bounds
    board(b, 'ink', translate(s, -(x0 + x1) / 2, -(y0 + y1) / 2), c, u, v, .004)


def wing(b, mat, xs, at, n=18, thick=.12, camber=.10, mirror=True):
    """An aerofoil between stations xs; at(x) gives (z, y, chord, tilt) of its leading edge."""
    u = (1 - np.cos(np.linspace(0, np.pi, n))) / 2
    t = thick * 5 * (.2969 * np.sqrt(u) - .126 * u - .3516 * u**2 + .2843 * u**3 - .1015 * u**4) + .006 * u
    c = -camber * 4 * u * (1 - u)
    U = np.r_[u[::-1], u[1:]]
    V = np.r_[(c + t)[::-1], (c - t)[1:]]
    P = []
    for x in xs:
        z, y, k, a = at(x)
        P.append(np.c_[np.full(len(U), x), y + k * (V * np.cos(a) + U * np.sin(a)), z + k * (U * np.cos(a) - V * np.sin(a))])
    m = len(U)
    P = np.array(P)
    T = []
    for i in range(len(xs) - 1):
        for j in range(m):
            k = (j + 1) % m
            A, B, C, D = i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j
            T += [(A, C, B), (A, D, C)]
    P, T = P.reshape(-1, 3), np.array(T)
    c = P.reshape(len(xs), m, 3).mean(1)[np.minimum(T[:, 0] // m, len(xs) - 1)]
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    if (fn * (P[T].mean(1) - c)).sum() < 0:
        T = T[:, ::-1]
    b.add(mat, P, T, None, mirror)


def bar(b, mat, path, wide, deep, bevel=.004, mirror=False):
    """A bevelled beam in a wheel: path gives (face x, y, z) points; wide and deep are half sizes per point."""
    P = np.array(path, float)
    d = np.gradient(P, axis=0)
    d[:, 0] = 0
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    side = np.cross(d, [1, 0, 0])
    V = []
    for p, s, w, h in zip(P, side, wide, deep):
        k = min(bevel, w * .6)
        ring = [(-w * 1.25, -2 * h), (-w, -k * 1.6), (-w + k, 0), (w - k, 0), (w, -k * 1.6), (w * 1.25, -2 * h)]
        V += [p + s * a + np.array([1, 0, 0]) * c for a, c in ring]
    m, T = 6, []
    for i in range(len(P) - 1):
        for j in range(m):
            k = (j + 1) % m
            A, B, C, D = i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j
            T += [(A, B, C), (A, C, D)]
    V, T = np.array(V), np.array(T)
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    c = V[T].mean(1) - V.mean(0)
    face = (np.abs(n[:, 0]) > .8 * np.linalg.norm(n, axis=1)) & (c[:, 0] > 0)
    if face.any() and n[face, 0].mean() < 0:
        T = T[:, ::-1]
    b.add(mat, V, T, None, mirror)
