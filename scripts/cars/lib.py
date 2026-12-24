"""Car body tools: a body is an implicit field made of a few smooth sheets, blended with fillets.

Axes match the game: x right, y up, z back. Every body is symmetric, so only x >= 0 is described.
"""
import numpy as np
from scipy.interpolate import RectBivariateSpline, PchipInterpolator, CubicSpline
from skimage.measure import marching_cubes


def curve(pts, smooth=True):
    """1D curve through (t, v) points, held flat in slope outside them."""
    t, v = np.array(sorted(pts), float).T
    f = CubicSpline(t, v, bc_type='natural') if smooth else PchipInterpolator(t, v)
    d = f.derivative()
    a, b = t[0], t[-1]
    return lambda q: np.where(q < a, f(a) + d(a) * (q - a), np.where(q > b, f(b) + d(b) * (q - b), f(np.clip(q, a, b))))


def sheet(rows, cols, table, s=0.0, kx=3, ky=3):
    """Smooth sheet v(row, col) through a table; clamped outside it."""
    rows, cols = np.array(rows, float), np.array(cols, float)
    f = RectBivariateSpline(rows, cols, np.array(table, float), kx=min(kx, len(rows) - 1), ky=min(ky, len(cols) - 1), s=s)
    return lambda a, b: f.ev(np.clip(a, rows[0], rows[-1]), np.clip(b, cols[0], cols[-1]))


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smax(a, b, k):
    """Union of outsides (intersection of solids) with a fillet of size k."""
    h = np.maximum(k - np.abs(a - b), 0) / np.maximum(k, 1e-6)
    return np.maximum(a, b) + h * h * h * k / 6


def smin(a, b, k):
    return -smax(-a, -b, k)


def forked(f):
    """Evaluates a field on all cores; only worth it for big arrays."""
    import multiprocessing as mp
    def g(p):
        if len(p) < 20000:
            return f(p)
        global _job
        _job = f
        n = mp.cpu_count()
        parts = np.array_split(p, n * 2)
        with mp.get_context('fork').Pool(n) as pool:
            return np.concatenate(pool.map(_run, parts))
    return g


def _run(p):
    return _job(p)


def unit(f, eps=1.5e-3):
    """Makes a field roughly a distance, so fillets and offsets are in metres."""
    def g(p):
        v = f(p)
        e = np.eye(3) * eps
        n = np.stack([f(p + e[i]) - v for i in range(3)], -1) / eps
        return v / np.maximum(np.linalg.norm(n, axis=-1), .3)
    return g


def grad(f, p, eps=1e-3):
    e = np.eye(3) * eps
    n = np.stack([f(p + e[i]) - f(p - e[i]) for i in range(3)], -1)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def project(f, p, n=6, limit=.004, hold=None):
    p = p.copy()
    for _ in range(n):
        v = f(p)
        g = np.stack([f(p + e) - f(p - e) for e in np.eye(3) * 1e-3], -1) / 2e-3
        d = g * (v / np.maximum((g * g).sum(1), .05))[:, None]
        L = np.linalg.norm(d, axis=1, keepdims=True)
        d *= np.minimum(1, limit / np.maximum(L, 1e-9))
        if hold is not None:
            d[hold, 0] = 0
        p -= d
    return p


def mesh(f, lo, hi, h, fast=None, chunk=1200000):
    """Half body surface (x >= 0) as triangles, vertices exactly on the field."""
    # a coarse pass first, then full detail only near the surface
    from scipy.ndimage import zoom
    K = 4
    m = [int(np.ceil((u - l) / h / K)) for l, u in zip(lo, hi)]
    def at(ax):
        G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
        return G.reshape(-1, 3), G.shape[:3]
    G, shape = at([l + np.arange(k + 1) * h * K for l, k in zip(lo, m)])
    c = f(G).reshape(shape)
    v = zoom(c, [(k * K + 1) / (k + 1) for k in m], order=1, grid_mode=False)
    G, shape = at([l + np.arange(k * K + 1) * h for l, k in zip(lo, m)])
    v = v.ravel()
    near = np.flatnonzero(np.abs(v) < h * K * .9)
    for i in range(0, len(near), chunk):
        j = near[i:i + chunk]
        v[j] = f(G[j])
    v = v.reshape(shape)
    p, t, _, _ = marching_cubes(v, 0, spacing=(h, h, h))
    p = p + np.array(lo)
    p[p[:, 0] < 1e-6, 0] = 0
    return relax(fast or f, p, t)


def relax(f, p, t, rounds=4):
    """Evens out the triangles along the surface, then lands every vertex on it."""
    from scipy.sparse import coo_matrix
    n = len(p)
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    A.data[:] = 1
    deg = np.asarray(A.sum(1)).ravel()
    mid = p[:, 0] < 1e-6
    rim = border(t, n) & ~mid
    p = project(f, p, 4, hold=mid)
    for _ in range(rounds):
        c = A @ p / deg[:, None]
        g = grad(f, p)
        d = c - p
        d -= g * (d * g).sum(1, keepdims=True)
        d[rim] = 0
        d[mid, 0] = 0
        p = project(f, p + .6 * d, 2, hold=mid)
    return p, t


def border(t, n):
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    b = np.zeros(n, bool)
    b[u[c == 1].ravel()] = True
    return b


def split(p, t, lab, g, f=None, where=None):
    """Cuts triangles along g(p) = 0. Returns points, triangles, labels and, per triangle, whether g < 0."""
    v = g(p)
    tol = 2e-5
    v = np.where(np.abs(v) < tol, 0, v)
    ok = np.ones(len(t), bool) if where is None else where
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    es = np.sort(e, 1)
    key = es[:, 0].astype(np.int64) * len(p) + es[:, 1]
    cross = (v[e[:, 0]] * v[e[:, 1]] < 0) & np.tile(ok, 3)
    u, inv = np.unique(key[cross], return_inverse=True)
    a, b = (u // len(p)).astype(int), (u % len(p)).astype(int)
    lo, hi, vl, vh = np.zeros(len(u)), np.ones(len(u)), v[a], v[b]
    s = vl / (vl - vh)
    for _ in range(8):  # regula falsi with bisection guard
        q = p[a] + (p[b] - p[a]) * s[:, None]
        m = g(q)
        same = m * vl > 0
        lo, vl = np.where(same, s, lo), np.where(same, m, vl)
        hi, vh = np.where(same, hi, s), np.where(same, vh, m)
        s = np.clip(vl / np.where(vl - vh == 0, 1, vl - vh), .05, .95) * (hi - lo) + lo
    s = np.clip(s, 1e-3, 1 - 1e-3)
    q = p[a] + (p[b] - p[a]) * s[:, None]
    mid = (p[a, 0] < 1e-6) & (p[b, 0] < 1e-6)
    if f is not None and len(q):
        q = project(f, q, 2, hold=mid)
    mark = np.full(len(e), -1)
    mark[cross] = inv + len(p)
    m = mark.reshape(3, -1).T  # per triangle: cut vertex on edges 01, 12, 20
    P = np.vstack([p, q])
    V = np.r_[v, np.zeros(len(q))]
    n = (m >= 0).sum(1)
    T, L = [t[n == 0]], [lab[n == 0]]
    for i in range(3):
        j, k = (i + 1) % 3, (i + 2) % 3
        s1 = (n == 1) & (m[:, i] >= 0)   # one edge cut: through the opposite corner
        A, B, C, M = t[s1, i], t[s1, j], t[s1, k], m[s1, i]
        T += [np.c_[A, M, C], np.c_[M, B, C]]
        L += [lab[s1]] * 2
        s2 = (n == 2) & (m[:, j] < 0)    # edges ij and ki cut: corner i alone
        A, B, C, M, N = t[s2, i], t[s2, j], t[s2, k], m[s2, i], m[s2, k]
        T += [np.c_[A, M, N], np.c_[M, B, C], np.c_[M, C, N]]
        L += [lab[s2]] * 3
    T, L = np.vstack(T), np.concatenate(L)
    side = V[T].sum(1) < 0
    return P, T, L, side


def poly_sd(q, pts, closed=True):
    """Signed distance in the plane to a polyline (closed: negative inside)."""
    a = np.asarray(pts, float)
    b = np.roll(a, -1, 0) if closed else a[1:]
    a = a if closed else a[:-1]
    best = np.full(len(q), 1e9)
    sign = np.ones(len(q))
    for s, e in zip(a, b):
        w, d = q - s, e - s
        t = np.clip((w @ d) / max(d @ d, 1e-12), 0, 1)
        best = np.minimum(best, np.hypot(*(w - d * t[:, None]).T))
        if closed:
            c1, c2 = q[:, 1] >= s[1], q[:, 1] < e[1]
            x = d[0] * w[:, 1] - d[1] * w[:, 0]
            sign = np.where((c1 & c2 & (x > 0)) | (~c1 & ~c2 & (x < 0)), -sign, sign)
    return best * sign


def rounded(pts, n=8, closed=True, tension=.5):
    """Catmull-Rom curve through points; a point given as (x, y, 0) stays a corner."""
    P = np.array([p[:2] for p in pts], float)
    sharp = [len(p) > 2 for p in pts]
    m = len(P)
    out = []
    for i in range(m if closed else m - 1):
        a, b = P[i], P[(i + 1) % m]
        p0 = P[(i - 1) % m] if closed or i else a
        p3 = P[(i + 2) % m] if closed or i + 2 < m else b
        L = np.linalg.norm(b - a)
        ta = (b - a) if sharp[i] else (b - p0) / max(np.linalg.norm(b - a) + np.linalg.norm(a - p0), 1e-9) * L
        tb = (b - a) if sharp[(i + 1) % m] else (p3 - a) / max(np.linalg.norm(p3 - b) + L, 1e-9) * L
        s = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append((2 * s**3 - 3 * s**2 + 1) * a + (s**3 - 2 * s**2 + s) * ta + (-2 * s**3 + 3 * s**2) * b + (s**3 - s**2) * tb)
    if not closed:
        out.append(P[-1:])
    return np.vstack(out)
