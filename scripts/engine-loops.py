"""엔진 녹음(CC0)에서 회전수별 반복음을 만든다. 결과: public/assets/engine/<차종>.mp3 + src/engineLoops.json

    pip install numpy scipy
    python scripts/engine-loops.py <녹음 폴더>    # 폴더에는 Freesound 번호로 된 파일 (예: 457560.ogg)

방법: 녹음에서 폭발음 주파수가 변하는 길을 따라가며(손으로 찍은 점 → 자동 보정) 시간을 늘이고 줄여
회전수가 일정한 소리로 편다. 목표 회전수 근처의 구간들을 엔진 한 사이클 단위로 맞춰 이어 붙이면
이음매도 음정 변화도 없는 반복음이 된다. ffmpeg이 필요하다.
"""
import json, multiprocessing, pathlib, subprocess, sys
import numpy as np, scipy.signal as sg
from scipy.ndimage import gaussian_filter1d

SR = 44100
ROOT = pathlib.Path(__file__).resolve().parent.parent
MARGIN = 0.12   # 반복음 앞뒤로 더 붙이는 길이(s). MP3가 앞을 조금 밀어도 반복 구간은 그대로 이어진다.

# k: 따라가는 선 / 엔진 사이클(크랭크 두 바퀴) 주파수. rpm = 선 / k * 120
# tracks: (녹음, k, [(초, Hz), ...]),  loops: (rpm, 쓸 녹음 번호들)
CARS = {
    # 10기통 슈퍼카, 전력 가속
    'sports': dict(tracks=[
        ('457560', 5, [(0.02, 50), (0.62, 50)]),
        ('457560', 5, [(0.86, 88), (1.0, 91), (1.4, 125), (1.9, 160), (2.15, 195), (2.65, 216), (3.0, 257), (3.55, 324)]),
        ('457560', 5, [(3.95, 230), (4.25, 247), (4.6, 270), (5.0, 295), (5.6, 326)]),
    ], loops=[(1200, [0]), (2450, [1]), (3050, [1]), (3750, [1]), (4700, [1]), (5700, [1, 2]), (6600, [1, 2]), (7600, [1, 2])]),
    # 4기통 터보 해치백 (공회전만 다른 해치백)
    'hatch': dict(tracks=[
        ('522221', 12, [(5.9, 73.5), (7.0, 73.5)]),
        ('522221', 12, [(12.7, 73.5), (14.1, 73.5)]),
        ('268622', 4, [(10.0, 62), (11.4, 59)]),
        ('268622', 4, [(0.3, 91), (2.3, 92), (3.8, 105), (5.5, 130), (7.7, 171), (8.8, 184)]),
        ('268622', 4, [(12.3, 118), (15.5, 140), (17.6, 177), (20.1, 209)]),
        ('268622', 4, [(30.7, 102), (31.5, 103), (33.0, 114), (36.0, 159), (39.0, 198), (41.0, 224)]),
    ], loops=[(735, [0, 1]), (1800, [2]), (2750, [3]), (3500, [3, 4, 5]), (4350, [3, 4, 5]), (5300, [3, 4, 5]), (6250, [4, 5])]),
    # 옛 수평대향 4기통
    'classic': dict(tracks=[
        ('808983', 4, [(50.2, 60), (51.1, 49.5), (52.0, 61)]),
        ('808983', 4, [(12.9, 58), (14.1, 63), (15.5, 53), (16.4, 52)]),
        ('808983', 4, [(22, 71), (25, 66), (28, 62.5), (36, 61)]),
        ('808983', 4, [(46.8, 69), (48.5, 73), (49.8, 71)]),
        ('808983', 4, [(53, 71), (56.3, 80)]),
        ('808983', 4, [(17.2, 76), (17.6, 85), (18.0, 79), (18.9, 97), (19.2, 95)]),
        ('808983', 4, [(59.6, 97), (60.7, 95), (61.2, 87), (64, 84)]),
    ], loops=[(1550, [0, 1]), (1900, [2]), (2250, [3, 4]), (2560, [5, 6]), (2880, [5, 6])]),
    # 6기통 대형 SUV
    'suv': dict(tracks=[
        ('840317', 6, [(0.1, 33), (27, 33)]),
        ('840305', 6, [(0.3, 40), (0.6, 63), (0.9, 105), (1.2, 128), (1.5, 151), (1.78, 168)]),
        ('840333', 6, [(0.1, 36), (0.55, 60), (1.1, 92), (1.65, 124), (2.15, 149)]),
    ], loops=[(660, [0]), (1150, [1, 2]), (1550, [1, 2]), (2050, [1, 2]), (2550, [1, 2]), (3050, [1, 2])]),
    # 공랭식 옛 폭스바겐. 보닛에 붙인 마이크라 잡음이 많아, 이웃 사이클과 섞어 엔진음만 남긴다
    'van': dict(clean=0.7, tracks=[
        ('331707', 4, [(27.6, 54), (29.0, 72), (30.5, 94), (31.6, 107)]),
        ('331707', 4, [(32.9, 69), (35.0, 83), (37.0, 88)]),
        ('331707', 4, [(38.0, 86), (40.0, 82), (42.2, 80)]),
        ('331707', 4, [(23.3, 50), (24.5, 62), (25.2, 70), (26.2, 80)]),
    ], loops=[(1650, [0, 3]), (2100, [0, 1, 3]), (2500, [0, 1, 2]), (3050, [0])]),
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


def make_loop(sources, rpm, seconds, rng):
    """sources: [(신호, 시각, 선 주파수 함수, k)]. 목표 회전수 근처 사이클을 모아 길이가 사이클의 정수배인 반복음을 만든다."""
    P = round(SR * 120 / rpm)
    pool = []
    for x, t, f, k in sources:
        # 목표 주파수로 다시 표본화: 음정 변화가 전혀 남지 않는다
        ts = np.arange(int(t[0] * SR), min(int(t[-1] * SR), len(x)))
        rr = np.interp(ts / SR, t, f) / k * 120
        cyc = np.cumsum(rr) / 120 / SR
        grid = np.arange(0, cyc[-1], 1 / P)
        pos = np.interp(grid, cyc, ts)
        spl = sg.resample_poly(x[ts[0]:ts[-1] + 1], 4, 1)
        y = np.interp((pos - ts[0]) * 4, np.arange(len(spl)), spl)
        r = np.interp(pos / SR, t, f) / k * 120
        # 사이클마다 크기를 고르게
        env = np.sqrt(gaussian_filter1d(y * y, P, mode='nearest')) + 1e-6
        pool.append((y / env, r))
    M = max(8, round(seconds * SR / P))
    def candidates(tol, run):
        c = []
        for s, (y, r) in enumerate(pool):
            for i in range(P // 4, len(y) - (run + 1) * P - P // 4, P // 2):
                if abs(r[i + 2 * P] / rpm - 1) < tol: c.append((s, i))
        return c
    tol, run = 0.05, 3
    while len(cand := candidates(tol, run)) < 14 and tol < 0.2: tol += 0.01
    while len(cand) < 8 and run > 1:  # 녹음이 짧으면 더 잘게 섞는다
        run -= 1
        cand = candidates(tol, run)
    if len(cand) < 3: raise SystemExit(f'{rpm}rpm: 쓸 구간이 부족하다')
    fade = np.sin(np.linspace(0, np.pi / 2, P)) ** 2
    out = np.zeros(M * P)
    at, last, uses = 0, None, {}
    while at < M:
        n = min(run, M - at)
        if M - at - n == 1: n += 1
        def score(c):
            near = last is not None and c[0] == last[0] and abs(c[1] - last[1]) < 2 * P
            return uses.get(c, 0) * 2 + near + rng.random()
        c = min(cand, key=score); uses[c] = uses.get(c, 0) + 1; last = c
        y = pool[c[0]][0]
        i = c[1]
        if at > 0:
            ref = out[at * P:at * P + P]  # 앞 구간의 꼬리와 폭발 박자를 맞춘다
            lags = range(-(P // 4), P // 4 + 1, 4)
            i += max(lags, key=lambda d: float(ref @ y[i + d:i + d + P]))
        seg = y[i:i + (n + 1) * P].copy()
        if len(seg) < (n + 1) * P: continue
        seg[:P] *= fade; seg[-P:] *= 1 - fade
        out[np.arange(at * P, (at + n + 1) * P) % len(out)] += seg
        at += n
    return out, P, M, tol, len(cand)


def build(job):
    car, folder = job
    spec, cache, log = CARS[car], {}, []
    rng = np.random.default_rng(7)
    srcs = []
    for sid, k, guide in spec['tracks']:
        if sid not in cache: cache[sid] = load(folder, sid)
        t, f = track(cache[sid], guide, k)
        srcs.append((cache[sid], t, f, k))
    parts, rows, at, prev = [], [], 0, None
    m = int(MARGIN * SR)
    for rpm, ids in spec['loops']:
        y, P, M, tol, nc = make_loop([srcs[i] for i in ids], rpm, 1.5, rng)
        if clean := spec.get('clean'):
            y = (1 - clean) * y + clean * gaussian_filter1d(y.reshape(M, P), 2.5, axis=0, mode='wrap').ravel()
        # 이웃 반복음과 위상을 맞춘다: 섞이는 동안 서로 지우지 않게
        mean = y.reshape(M, P).mean(0)
        if prev is not None:
            q = np.interp(np.arange(P) / P, np.arange(len(prev)) / len(prev), prev)
            y = np.roll(y, -int(np.argmax(np.fft.irfft(np.fft.rfft(mean) * np.conj(np.fft.rfft(q)), P))))
        prev = y.reshape(M, P).mean(0)
        y = np.tanh(y * 0.12 / a_rms(y))
        parts.append(np.concatenate([y[-m:], y, y[:m]]))
        rows.append([round(SR * 120 / P, 2), round((at + m) / SR, 5), round(len(y) / SR, 5)])
        at += len(y) + 2 * m
        log.append(f'{car:8s} {rpm:5d}rpm  구간 {nc:3d}개  허용 ±{tol:.0%}  {len(y) / SR:.2f}s  최대 {np.abs(y).max():.2f}')
    pcm = np.concatenate(parts).astype(np.float32).tobytes()
    dst = ROOT / 'public/assets/engine' / f'{car}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', '-map_metadata', '-1', dst], input=pcm, check=True)
    print('\n'.join(log), f'\n{car}: {dst.stat().st_size // 1024}KB', flush=True)
    return car, rows


def main(folder):
    (ROOT / 'public/assets/engine').mkdir(parents=True, exist_ok=True)
    with multiprocessing.Pool() as pool:
        meta = pool.map(build, [(car, folder) for car in CARS], 1)
    # [회전수, 시작(s), 길이(s)]
    (ROOT / 'src/engineLoops.json').write_text('{\n' + ',\n'.join(f'  "{c}": {json.dumps(r)}' for c, r in meta) + '\n}\n')


if __name__ == '__main__':
    main(sys.argv[1])
