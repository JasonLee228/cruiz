"""엔진 녹음(CC0)을 엔진 사이클(크랭크 두 바퀴) 단위로 잘라 쓸 수 있게 표시한다.
결과: public/assets/engine/<차종>.mp3 + src/engineCycles.json

    pip install numpy scipy
    python scripts/engine-cycles.py <녹음 폴더>    # 폴더에는 Freesound 번호로 된 파일 (예: 457560.ogg)

방법: 녹음에서 폭발음 주파수가 변하는 길을 따라가며(손으로 찍은 점 → 자동 보정) 사이클이 시작하는
시각을 모두 구한다. 소리 자체는 음량만 고르게 할 뿐 늘이거나 겹치지 않는다. 게임은 이 표를 보고
지금 회전수에 맞는 사이클을 골라 이어 재생한다(src/engineWorklet.js). ffmpeg이 필요하다.
"""
import json, multiprocessing, pathlib, subprocess, sys
import numpy as np, scipy.signal as sg
from scipy.ndimage import gaussian_filter1d

SR = 44100
ROOT = pathlib.Path(__file__).resolve().parent.parent
MARGIN = 0.06  # 구간 앞뒤에 더 붙이는 길이(s)

# k: 따라가는 선 / 엔진 사이클(크랭크 두 바퀴) 주파수. rpm = 선 / k * 120
# tracks: (녹음, k, [(초, Hz), ...]),  loops: (rpm, 쓸 녹음 번호들)
CARS = {
    # 크로스플레인 8기통. 낮은 회전은 Challenger 배기음, 높은 회전은 전력 가속하는 Camaro의 실제 주행음.
    # 두 녹음의 음색 차이는 match로 줄인다 (맞출 녹음, 기준 녹음).
    'sports': dict(match=('760645', '370277'), tracks=[
        ('370277', 8, [(3.75, 255), (3.9, 285), (4.15, 315), (4.4, 290), (4.7, 250), (5.0, 215)]),
        ('370277', 8, [(5.9, 312), (6.25, 345), (6.6, 388), (7.0, 425)]),
        ('370277', 8, [(8.0, 312), (9.0, 365), (9.75, 407)]),
        ('370277', 8, [(10.45, 280), (12.5, 345), (14.6, 401)]),
        ('370277', 8, [(15.35, 309), (17.6, 346)]),
        ('760645', 8, [(41.0, 57), (43.2, 53), (45.8, 48), (48.5, 45)]),
        ('760645', 8, [(98.6, 72), (99.3, 77), (100.2, 78), (101.0, 73), (102.2, 66)]),
        ('760645', 8, [(167.5, 90), (168.5, 97), (169.8, 90), (171.1, 77)]),
        ('760645', 8, [(91.5, 106), (92.5, 119), (93.15, 129)]),
        ('760645', 8, [(106.4, 74), (107.0, 83), (107.6, 95), (108.2, 112), (109.0, 130), (109.7, 150), (110.3, 175), (110.9, 202), (111.65, 221)]),
        ('760645', 8, [(152.9, 117), (153.5, 128), (154.4, 140), (155.3, 160), (156.1, 178)]),
        ('760645', 8, [(156.8, 137), (157.4, 145), (158.1, 162), (158.8, 185), (159.6, 197), (160.7, 189), (162.0, 172), (163.3, 148), (164.3, 123)]),
    ]),
    # 4기통 터보 해치백 (공회전만 다른 해치백)
    'hatch': dict(tracks=[
        ('522221', 12, [(5.9, 73.5), (7.0, 73.5)]),
        ('522221', 12, [(12.7, 73.5), (14.1, 73.5)]),
        ('268622', 4, [(10.0, 62), (11.4, 59)]),
        ('268622', 4, [(0.3, 91), (2.3, 92), (3.8, 105), (5.5, 130), (7.7, 171), (8.8, 184)]),
        ('268622', 4, [(12.3, 118), (15.5, 140), (17.6, 177), (20.1, 209)]),
        ('268622', 4, [(30.7, 102), (31.5, 103), (33.0, 114), (36.0, 159), (39.0, 198), (41.0, 224)]),
    ]),
    # 옛 수평대향 4기통
    'classic': dict(tracks=[
        ('808983', 4, [(50.2, 60), (51.1, 49.5), (52.0, 61)]),
        ('808983', 4, [(12.9, 58), (14.1, 63), (15.5, 53), (16.4, 52)]),
        ('808983', 4, [(22, 71), (25, 66), (28, 62.5), (36, 61)]),
        ('808983', 4, [(46.8, 69), (48.5, 73), (49.8, 71)]),
        ('808983', 4, [(53, 71), (56.3, 80)]),
        ('808983', 4, [(17.2, 76), (17.6, 85), (18.0, 79), (18.9, 97), (19.2, 95)]),
        ('808983', 4, [(59.6, 97), (60.7, 95), (61.2, 87), (64, 84)]),
    ]),
    # 6기통 대형 SUV
    'suv': dict(tracks=[
        ('840317', 6, [(0.1, 33), (9, 33)]),
        ('840305', 6, [(0.3, 40), (0.6, 63), (0.9, 105), (1.2, 128), (1.5, 151), (1.78, 168)]),
        ('840333', 6, [(0.1, 36), (0.55, 60), (1.1, 92), (1.65, 124), (2.15, 149)]),
    ]),
    # 공랭식 옛 폭스바겐. 보닛에 붙인 마이크라 잡음이 많아, 낮은 바람 소리를 걸러 낸다
    'van': dict(tracks=[
        ('331707', 4, [(27.6, 54), (29.0, 72), (30.5, 94), (31.6, 107)]),
        ('331707', 4, [(32.9, 69), (35.0, 83), (37.0, 88)]),
        ('331707', 4, [(38.0, 86), (40.0, 82), (42.2, 80)]),
        ('331707', 4, [(23.3, 50), (24.5, 62), (25.2, 70), (26.2, 80)]),
    ]),
}


def load(folder, sid):
    f = next(pathlib.Path(folder).glob(f'{sid}.*'))
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    return sg.sosfiltfilt(sg.butter(2, 28, 'high', fs=SR, output='sos'), x)


def warp(x, t, f, k):
    """선 주파수 f(t)를 따라 시간축을 펴서 엔진 사이클마다 표본 수가 같은 신호로 만든다."""
    ts = np.arange(int(t[0] * SR), min(int(t[-1] * SR), len(x)))
    cyc = np.cumsum(np.interp(ts / SR, t, f)) / k / SR
    n = 4096
    grid = np.arange(0, cyc[-1], 1 / n)
    pos = np.interp(grid, cyc, ts)
    return np.interp(pos, np.arange(len(x)), x), pos / SR, n


def track(x, guide, k):
    """손으로 찍은 점 사이를 채운 뒤, 편 신호에서 남은 음정 오차를 두 번 보정한다."""
    t = np.linspace(guide[0][0], guide[-1][0], max(20, int((guide[-1][0] - guide[0][0]) * 50)))
    f = np.interp(t, *zip(*guide))
    f = gaussian_filter1d(f, 2, mode='nearest')
    for width in (0.07, 0.03):
        y, ty, n = warp(x, t, f, k)
        win = 12 * n if len(y) > 30 * n else 6 * n
        dec = 16
        yd = sg.decimate(sg.decimate(y, 4, ftype='fir'), 4, ftype='fir')
        w = win // dec
        ratios = np.linspace(1 - width, 1 + width, 61)
        hop = n // dec // 2
        centers, best = [], []
        cost = []
        tt = np.arange(w) * dec / n
        base = np.hanning(w)
        orders = k * np.arange(1, 6)
        basis = np.exp(-2j * np.pi * orders[:, None, None] * ratios[None, :, None] * tt) * base
        for i in range(0, len(yd) - w, hop):
            mag = np.abs(basis @ yd[i:i + w])
            cost.append(np.log(mag / mag.max(axis=1, keepdims=True) + 0.05).sum(axis=0))
            centers.append(ty[min((i + w // 2) * dec, len(ty) - 1)])
        cost = np.array(cost)
        # 비터비: 이웃 프레임끼리 급하게 뛰지 않는 길
        idx = np.arange(61)
        pen = 0.02 * (idx[:, None] - idx[None]) ** 2
        s = cost[0]; back = []
        for c in cost[1:]:
            m = s[None] - pen
            back.append(m.argmax(1)); s = m.max(1) + c
        path = [int(s.argmax())]
        for b in back[::-1]: path.append(int(b[path[-1]]))
        r = ratios[path[::-1]]
        f = f * gaussian_filter1d(np.interp(t, centers, r), 2, mode='nearest')
    return t, f


def a_rms(y):
    f = np.fft.rfftfreq(len(y), 1 / SR)
    a = 12194**2 * f**4 / ((f**2 + 20.6**2) * np.sqrt((f**2 + 107.7**2) * (f**2 + 737.9**2)) * (f**2 + 12194**2) + 1e-9)
    Y = np.abs(np.fft.rfft(y))
    return np.sqrt(((Y * (0.7 * a + 0.3)) ** 2).sum() * 2) / len(y)


def cut(x, a, b, n):
    q = np.linspace(a, b, n, endpoint=False)
    i = np.clip(q.astype(int), 0, len(x) - 2)
    return x[i] + (x[i + 1] - x[i]) * (q - i)


def refine(x, marks):
    """사이클 표시를 앞선 사이클들의 평균 모양에 맞춰 조금씩 옮긴다. 이어 붙여도 폭발 박자가 어긋나지 않는다."""
    n = 512
    tmpl, off, offs = cut(x, marks[0], marks[1], n), 0.0, []
    for a, b in zip(marks[:-1], marks[1:]):
        d = b - a
        lags = np.arange(-n // 24, n // 24 + 1)
        y = cut(x, a + off * d, b + off * d, n)
        off += 0.5 * lags[np.argmax([np.roll(y, -l) @ tmpl for l in lags])] / n
        offs.append(off)
        y = cut(x, a + off * d, b + off * d, n)
        tmpl = 0.85 * tmpl + 0.15 * y / (np.sqrt((y * y).mean()) + 1e-9)
    offs = gaussian_filter1d(np.array(offs + [offs[-1]]), 3, mode='nearest')
    return marks + offs * np.gradient(marks)


def build(job):
    car, folder = job
    spec, cache = CARS[car], {}
    parts, table, at, shapes = [], [], 0, []
    m = int(MARGIN * SR)
    if 'match' in spec:
        src, ref = spec['match']
        for sid in (src, ref): cache[sid] = load(folder, sid)
        # 비슷한 회전수의 소리끼리 대역별 세기를 비교해 차이의 60%만큼 보정한다
        def tone(sid):
            g = [(t[0][0], t[-1][0]) for i, k, t in spec['tracks'] if i == sid and max(f for _, f in t) > 190 and min(f for _, f in t) < 330]
            y = np.concatenate([cache[sid][int(a * SR):int(b * SR)] for a, b in g])
            f, P = sg.welch(y / np.sqrt((y * y).mean()), SR, nperseg=4096)
            return f, gaussian_filter1d(10 * np.log10(np.interp(np.geomspace(40, 20000, 200), f, P) + 1e-15), 8, mode='nearest')
        diff = np.clip(0.6 * (tone(ref)[1] - tone(src)[1]), -9, 9)
        spectrum = np.fft.rfft(cache[src])
        hz = np.fft.rfftfreq(len(cache[src]), 1 / SR)
        cache[src] = np.fft.irfft(spectrum * 10 ** (np.interp(hz, np.geomspace(40, 20000, 200), diff) / 20), len(cache[src]))
    for sid, k, guide in spec['tracks']:
        if sid not in cache:
            cache[sid] = load(folder, sid)
        x = cache[sid]
        t, f = track(x, guide, k)
        ts = np.arange(int(t[0] * SR), min(int(t[-1] * SR), len(x) - m))
        cyc = np.cumsum(np.interp(ts / SR, t, f)) / k / SR
        marks = refine(x, np.interp(np.arange(0, int(cyc[-1]) + 1), cyc, ts))
        # 다른 구간과 폭발 박자를 맞춘다: 회전수가 가장 비슷한 구간의 평균 모양을 기준으로 시작점을 민다
        def shape(ms, i):
            i = int(np.clip(i, 2, max(2, len(ms) - 5)))
            y = sum(cut(x, a, b, 1024) for a, b in zip(ms[i - 2:i + 3], ms[i - 1:i + 4]))
            return y / np.sqrt((y * y).mean())
        rpm = 120 * SR / np.gradient(marks)
        best = None
        for r, y in shapes:
            i = int(np.argmin(np.abs(rpm - r)))
            if best is None or abs(np.log(rpm[i] / r)) < best[0]: best = (abs(np.log(rpm[i] / r)), i, y)
        if best:
            c = np.fft.irfft(np.fft.rfft(shape(marks, best[1])) * np.conj(np.fft.rfft(best[2])), 1024)
            marks = marks + np.argmax(c) / 1024 * np.gradient(marks)
        a, b = int(marks[0]), int(marks[-1])
        marks = marks[marks < min(ts[-1], len(x) - m)]
        b = int(marks[-1])
        for i in range(0, len(marks), max(1, len(marks) // 12)): shapes.append((rpm[min(i, len(rpm) - 1)], shape(marks, i)))
        seg = x[max(0, a - m):b + m]
        lead = a - max(0, a - m)
        # 천천히 변하는 음량(멀어지는 차 등)만 고르게 한다. 사이클마다 다른 세기는 그대로 둔다.
        env = np.sqrt(gaussian_filter1d(seg * seg, 0.12 * SR, mode='nearest', truncate=3))
        seg = np.tanh(seg / env * 0.12 / (a_rms(seg / env) + 1e-9))
        parts.append(seg)
        times = (marks - a + lead + at) / SR
        table.append([round(float(v), 5) for v in times])
        at += len(seg)
        print(f'{car:8s} {sid}  {len(marks) - 1:3d}사이클  {rpm.min():.0f}~{rpm.max():.0f}rpm', flush=True)
    pcm = np.concatenate(parts).astype(np.float32).tobytes()
    dst = ROOT / 'public/assets/engine' / f'{car}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '128k', '-map_metadata', '-1', dst], input=pcm, check=True)
    # 구간마다 [녹음 번호(차 안에서 0부터), 첫 시각(s), 이후 사이클 길이(0.01ms) ...]
    sids = list(dict.fromkeys(sid for sid, _, _ in spec['tracks']))
    return car, [[sids.index(sid), t[0], *(round((b - a) * 1e5) for a, b in zip(t, t[1:]))] for (sid, _, _), t in zip(spec['tracks'], table)]


def main(folder, *only):
    (ROOT / 'public/assets/engine').mkdir(parents=True, exist_ok=True)
    out = ROOT / 'src/engineCycles.json'
    meta = json.loads(out.read_text()) if only else {}
    with multiprocessing.Pool() as pool:
        meta.update(pool.map(build, [(car, folder) for car in only or CARS], 1))
    out.write_text('{\n' + ',\n'.join(f'  "{c}": {json.dumps(meta[c], separators=(",", ":"))}' for c in CARS if c in meta) + '\n}\n')


if __name__ == '__main__':
    main(*sys.argv[1:])
