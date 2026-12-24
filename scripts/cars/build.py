"""Turns a body field into labelled parts: skin split into panels, shut lines, recesses and add-on pieces."""
import numpy as np
from lib import *


class View:
    """Pinhole view a panel line is drawn in: f in image widths, axes, eye; side -1 looks at the left flank."""
    def __init__(self, f, R, e, size, side):
        self.f, self.R, self.e, self.size, self.side = f * max(size), np.array(R).reshape(3, 3), np.array(e), size, side

    def px(self, p):
        q = p * [self.side, 1, 1]
        c = (q - self.e) @ self.R.T
        z = np.maximum(c[:, 2], .05)
        return np.c_[c[:, 0] / z * self.f + self.size[0] / 2, c[:, 1] / z * self.f + self.size[1] / 2], z / self.f

    def ray(self, uv):
        d = np.array([(uv[0] - self.size[0] / 2) / self.f, (uv[1] - self.size[1] / 2) / self.f, 1]) @ self.R
        return self.e * [self.side, 1, 1], d / np.linalg.norm(d) * [self.side, 1, 1]

    def facing(self, p, n):
        return ((self.e * [self.side, 1, 1] - p) * n).sum(1) > 0


class Flat:
    """Orthographic view on two axes, for lines given in metres."""
    def __init__(self, a, b, look=None):
        self.a, self.b, self.look = a, b, look

    def px(self, p):
        return np.c_[p[:, self.a], p[:, self.b]], np.ones(len(p))

    def facing(self, p, n):
        return np.ones(len(p), bool) if self.look is None else (n * self.look).sum(1) > .05


SIDE, FRONT, REAR, TOP = Flat(2, 1, (1, 0, 0)), Flat(0, 1, (0, 0, -1)), Flat(0, 1, (0, 0, 1)), Flat(0, 2, (0, 1, 0))


class Body:
    def __init__(self, field, lo, hi, h):
        self.f = forked(field)
        self.p, self.t = mesh(forked(unit(field)), lo, hi, h, self.f)
        self.h = h
        self.names = ['paint']
        self.lab = np.zeros(len(self.t), int)
        self.parts = []   # (material, points, triangles, normals, mirrored?)
        self.sunk = {}

    def id(self, name):
        if name not in self.names:
            self.names.append(name)
        return self.names.index(name)

    def _where(self, view, near=None, on=None):
        c = self.p[self.t].mean(1)
        n = np.cross(self.p[self.t[:, 1]] - self.p[self.t[:, 0]], self.p[self.t[:, 2]] - self.p[self.t[:, 0]])
        w = view.facing(c, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12))
        if near is not None:
            w &= near(c[:, 0], c[:, 1], c[:, 2])
        if on is not None:
            w &= np.isin(self.lab, [i for i, m in enumerate(self.names) if m.split('~')[0] in on])
        return w

    def region(self, name, view, pts, near=None, on=None, grow=0.0, smooth=True, soft=6):
        """Gives the skin inside a closed outline its own material."""
        L = rounded(pts, soft) if smooth else np.array([q[:2] for q in pts], float)
        def g(q):
            uv, k = view.px(q)
            return poly_sd(uv, L) * k - grow
        w = self._where(view, near, on)
        self.p, self.t, self.lab, side = split(self.p, self.t, self.lab, g, self.f, w)
        w = self._where(view, near, on)
        self.lab[side & w] = self.id(name)

    def cut(self, name, g, on=None, near=None):
        """Gives the skin where g(p) < 0 its own material."""
        w = self._where(Flat(0, 1), near, on)
        self.p, self.t, self.lab, side = split(self.p, self.t, self.lab, g, self.f, w)
        self.lab[side & self._where(Flat(0, 1), near, on)] = self.id(name)

    def crease(self, tag, g, near=None):
        """Lines mesh edges up with a sharp edge of the field (g = 0) so it stays crisp."""
        w = self._where(Flat(0, 1), near)
        self.p, self.t, self.lab, side = split(self.p, self.t, self.lab, g, self.f, w)
        m = side & self._where(Flat(0, 1), near)
        for i in np.unique(self.lab[m]):
            self.lab[m & (self.lab == i)] = self.id(self.names[i] + '~' + tag)

    def seam(self, view, pts, w=.0022, near=None, on=('paint',), closed=False, deep=.007):
        """A real shut line: a narrow V cut into the skin."""
        L = rounded(pts, 8, closed)
        a, b = (L, np.roll(L, -1, 0)) if closed else (L[:-1], L[1:])
        def both(q):
            uv, k = view.px(q)
            k = k * .7 if isinstance(view, View) else k   # slanted skin looks narrower than it is
            best, sg = np.full(len(q), 1e9), np.ones(len(q))
            for s, e in zip(a, b):
                d, v = e - s, uv - s
                u = np.clip((v @ d) / max(d @ d, 1e-12), 0, 1)
                r = np.hypot(*(v - d * u[:, None]).T)
                m = r < best
                best = np.where(m, r, best)
                sg = np.where(m, np.sign(d[0] * v[:, 1] - d[1] * v[:, 0]), sg)
            return best * k, sg
        def signed(q):
            r, s = both(q)
            return r * np.where(s == 0, 1, s)
        def close():
            z = np.zeros(len(self.t), bool)
            m = np.flatnonzero(self._where(view, near, on))
            z[m] = both(self.p[self.t[m]].mean(1))[0] < self.h * 1.6
            return z
        for off in (0, -w, w):
            self.p, self.t, self.lab, _ = split(self.p, self.t, self.lab, lambda q: signed(q) - off, self.f, close())
        m = np.flatnonzero(close())
        c = both(self.p[self.t[m]].mean(1))[0]
        self.lab[m[c < w]] = self.id('gap')
        self.deep = getattr(self, 'deep', []) + [(both, w, deep)]

    def sink(self, name, depth, to=None, wall='trim', cover=None, dirn=None):
        """Pushes a region inwards behind a real edge; cover keeps the old skin as glass."""
        self.sunk[name] = (depth, to or name, wall, cover, dirn)

    def finish(self, simplify=None):
        """Emits the skin as parts, with normals from the field."""
        import pyfqmr
        p, t, lab = self.p, self.t, self.lab
        for i, full in enumerate(self.names):
            name = full.split('~')[0]
            m = lab == i
            if not m.any():
                continue
            u, inv = np.unique(t[m], return_inverse=True)
            P, T = p[u], inv.reshape(-1, 3)
            if name != 'gap':
                s = pyfqmr.Simplify()
                s.setMesh(P, T)
                n = max(200, int(len(T) * (simplify or {}).get(name, .22)))
                s.simplify_mesh(target_count=n, aggressiveness=3, preserve_border=True, verbose=False)
                P, T, _ = s.getMesh()
                T = T.astype(int)
            # at the rim of a patch, read the normal a little inside it: sharp edges then shade sharply
            c, k = np.zeros_like(P), np.zeros(len(P))
            np.add.at(c, T.ravel(), np.repeat(P[T].mean(1), 3, 0))
            np.add.at(k, T.ravel(), 1)
            c = c / np.maximum(k, 1)[:, None] - P
            rim = border(T, len(P)) & (P[:, 0] > 1e-3)
            c *= (rim * np.minimum(1, .0025 / np.maximum(np.linalg.norm(c, axis=1), 1e-9)))[:, None]
            N = grad(self.f, P + c)
            N[P[:, 0] < 1e-3, 0] = 0   # no fold down the middle
            N /= np.linalg.norm(N, axis=1, keepdims=True)
            if name == 'gap':
                d = np.zeros(len(P))
                for both, w, deep in self.deep:
                    r = both(P)[0]
                    d = np.maximum(d, np.where(r < w * .4, deep, 0))
                P = P - N * d[:, None]
            if name in self.sunk:
                depth, to, wall, cover, dirn = self.sunk[name]
                D = -N if dirn is None else np.broadcast_to(np.array(dirn, float), N.shape)
                Q = P + D * depth
                e = edges(T)
                e = e[~((P[e[:, 0], 0] < 1e-5) & (P[e[:, 1], 0] < 1e-5))]
                k = len(e)
                W = np.concatenate([P[e[:, 0]], P[e[:, 1]], Q[e[:, 1]], Q[e[:, 0]]])
                r = np.arange(k)
                WT = np.concatenate([np.c_[r, r + 3 * k, r + 2 * k], np.c_[r, r + 2 * k, r + k]])
                # the wall faces into the opening, or outwards when the region stands proud
                into = np.cross(N[e[:, 0]], P[e[:, 1]] - P[e[:, 0]]) * np.sign(depth)
                fn = np.cross(W[WT[:, 1]] - W[WT[:, 0]], W[WT[:, 2]] - W[WT[:, 0]])
                WT = np.where(((fn * np.r_[into, into]).sum(1) < 0)[:, None], WT[:, ::-1], WT)
                self.add(wall, W, WT)
                if cover:
                    self.add(cover, P, T, N)
                if to != 'none':
                    self.add(to, Q, T, N)
            else:
                self.add(name, P, T, N)
        return self

    def add(self, mat, p, t, n=None, mirror=True):
        p, t = np.asarray(p, float), np.asarray(t, int)
        if n is None:
            n = normals(p, t)
            if n[1] is not None:
                p, t, n = n[1], n[2], n[0]
            else:
                n = n[0]
        self.parts.append((mat, p, t, n, mirror))

    def hit(self, view, uv):
        """Point of the skin seen at a pixel (for authoring)."""
        o, d = view.ray(uv)
        s = np.linspace(.5, 25, 3000)
        v = self.f(o + s[:, None] * d)
        i = np.flatnonzero(v < 0)[0]
        a, b = s[i - 1], s[i]
        for _ in range(30):
            m = (a + b) / 2
            a, b = (a, m) if self.f((o + m * d)[None])[0] < 0 else (m, b)
        return o + b * d

    def save(self, path, mats):
        out, n = {}, 0
        far = [(m, p + at, t, q, True) for w, at in getattr(self, 'wheels', []) for m, p, t, q, _ in w.parts]
        for mat, p, t, nn, mir in self.parts + far:
            for s in ((1, -1) if mir else (1,)):
                out[f'p{n}'], out[f'n{n}'] = p * [s, 1, 1], nn * [s, 1, 1]
                out[f't{n}'], out[f'm{n}'] = (t if s > 0 else t[:, ::-1]), mat
                n += 1
        np.savez(path, n=n, mats=mats, **out)
        print('triangles', sum(len(x[2]) * (2 if x[4] else 1) for x in self.parts), 'wheels', [sum(len(x[2]) for x in w.parts) for w, _ in getattr(self, 'wheels', [])])
        for m in sorted({x[0] for x in self.parts}):
            print('  ', m, sum(len(x[2]) * (2 if x[4] else 1) for x in self.parts if x[0] == m), end='')
        print()


def bend(parts, w):
    """Moves finished parts through w(points), turning the normals along."""
    out = []
    for mat, p, t, n, mir in parts:
        q, e = w(p), 1e-4
        J = np.stack([(w(p + d) - q) / e for d in np.eye(3) * e], -1)   # rows: output axis, columns: input axis
        m = np.linalg.solve(np.swapaxes(J, 1, 2), n[..., None])[..., 0]
        out.append((mat, q, t, m / np.linalg.norm(m, axis=1, keepdims=True), mir))
    return out


def edges(t):
    """Directed outline edges of a triangle patch."""
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    key = set(map(tuple, e))
    return np.array([x for x in e if (x[1], x[0]) not in key])


def normals(p, t, angle=35):
    """Vertex normals, split at edges sharper than angle."""
    fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    u = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    _, w = np.unique(np.round(p, 5), axis=0, return_inverse=True)
    w = w.ravel()
    c = w[t].ravel()
    f = np.repeat(np.arange(len(t)), 3)
    o = np.argsort(c, kind='stable')
    cs, fs = c[o], f[o]
    start = np.flatnonzero(np.r_[True, cs[1:] != cs[:-1]])
    end = np.r_[start[1:], len(cs)]
    N = np.zeros((len(c), 3))
    co = np.cos(np.radians(angle))
    for a, b in zip(start, end):
        k = fs[a:b]
        s = (u[k] @ u[k].T) > co
        N[o[a:b]] = s @ fn[k]
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    P = p[t].reshape(-1, 3)
    q = np.c_[np.round(P, 6), np.round(N, 3)]
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    return N[first], P[first], inv.reshape(-1, 3)


def ao(parts, reach=.9, rays=96):
    """Ambient light reaching each vertex, with the ground as a wall, baked per part."""
    import trimesh
    P = np.vstack([p[1] for p in parts])
    k = np.cumsum([0] + [len(p[1]) for p in parts])
    solid = [np.asarray(p[2]) + a for p, a in zip(parts, k) if p[0] not in ('glass', 'lens')]
    g = 6.0
    G = np.array([[-g, 0, -g], [g, 0, -g], [g, 0, g], [-g, 0, g]])
    m = trimesh.Trimesh(np.vstack([P, G]), np.vstack(solid + [np.array([[0, 2, 1], [0, 3, 2]]) + len(P)]), process=False)
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    cast = RayMeshIntersector(m)
    N = np.vstack([p[3] for p in parts])
    i = np.arange(rays) + .5
    z = np.sqrt(1 - i / rays)
    a = np.pi * (1 + 5**.5) * i
    D = np.c_[np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z]
    up = np.where(np.abs(N[:, 1:2]) > .9, [[1., 0, 0]], [[0, 1., 0]])
    U = np.cross(up, N)
    U /= np.linalg.norm(U, axis=1, keepdims=True)
    V = np.cross(N, U)
    out = np.zeros(len(P))
    for d in D:
        w = U * d[0] + V * d[1] + N * d[2]
        loc, r, _ = cast.intersects_location(P + N * .004, w, multiple_hits=False)
        t = np.full(len(P), 9.0)
        t[r] = np.linalg.norm(loc - P[r], axis=1)
        out += np.clip(t / reach, 0, 1)**.6
    out /= rays
    return [out[a:b] for a, b in zip(k[:-1], k[1:])]


def export(b, path, mats):
    """Writes the game file: gzip of a small JSON head and packed vertices (see src/car/model.ts)."""
    import gzip, json, struct
    names = list(mats)
    whole = []
    for mat, p, t, n, mir in b.parts:
        for s in ((1, -1) if mir else (1,)):
            whole.append((mat, p * [s, 1, 1], t if s > 0 else t[:, ::-1], n * [s, 1, 1]))
    shade = ao(whole)
    see = ('glass', 'lens')
    groups = {'body': [(w, a) for w, a in zip(whole, shade) if w[0] not in see], 'glass': [(w, a) for w, a in zip(whole, shade) if w[0] in see]}
    for i, (w, at) in enumerate(b.wheels):
        q = [(m, p, t, n) for m, p, t, n, _ in w.parts]
        groups[f'wheel{i}'] = list(zip(q, ao([(m, p + [0, 9, 0], t, n) for m, p, t, n in q], .25)))
    head, blob = {'mats': names, 'groups': {}, 'wheels': [list(map(float, at)) for _, at in b.wheels]}, b''
    for g, items in groups.items():
        P = np.vstack([w[1] for w, _ in items])
        N = np.vstack([w[3] for w, _ in items])
        M = np.concatenate([np.full(len(w[1]), names.index(w[0])) for w, _ in items])
        A = np.concatenate([a for _, a in items])
        k = np.cumsum([0] + [len(w[1]) for w, _ in items])
        T = np.vstack([np.asarray(w[2]) + o for (w, _), o in zip(items, k)])
        # weld what is identical, then order vertices as the triangles use them
        lo, hi = P.min(0), P.max(0)
        Q = np.round((P - lo) / (hi - lo) * 65535).astype(np.int64)
        O = np.round(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9) * 1023).astype(np.int64)
        S = np.round(np.clip(A, 0, 1) * 255).astype(np.int64)
        K = np.c_[Q, O, M]
        _, first, inv = np.unique(K, axis=0, return_index=True, return_inverse=True)
        T = inv.ravel()[T]
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])]
        T = T[np.lexsort((Q[first][T[:, 0], 0] // 4096, Q[first][T[:, 0], 1] // 4096, Q[first][T[:, 0], 2] // 2048, M[first][T[:, 0]]))]
        flat_ = T.ravel()
        u, fi = np.unique(flat_, return_index=True)
        order = u[np.argsort(fi)]
        new = np.zeros(len(first), int)
        new[order] = np.arange(len(order))
        T = new[T]
        f = first[order]
        d = lambda a: np.diff(a, prepend=0)
        idx = d(T.ravel())
        head['groups'][g] = dict(v=len(order), i=T.size, lo=lo.tolist(), hi=hi.tolist())
        for c in range(3):
            blob += (d(Q[f, c]) & 0xffff).astype('<u2').tobytes()
        for c in range(3):
            blob += (O[f, c] & 0xffff).astype('<u2').tobytes()
        blob += M[f].astype('u1').tobytes() + S[f].astype('u1').tobytes()
        z = ((idx << 1) ^ (idx >> 63)).astype('<u4')   # small steps, sign folded into the lowest bit
        blob += b''.join(((z >> s) & 0xff).astype('u1').tobytes() for s in (0, 8, 16))
        print(g, len(order), 'vertices', T.shape[0], 'triangles')
    j = json.dumps(head).encode()
    data = gzip.compress(struct.pack('<I', len(j)) + j + blob, 9)
    open(path, 'wb').write(data)
    print(path, len(data) // 1024, 'KB')
