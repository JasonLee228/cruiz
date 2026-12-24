"""엔진 녹음(CC0)을 엔진 사이클(크랭크 두 바퀴) 단위로 잘라 쓸 수 있게 표시한다.
결과: public/assets/engine/<차종>.mp3 + src/engineCycles.json

    pip install numpy scipy
    python scripts/engine-cycles.py <녹음 폴더>    # 폴더에는 Freesound 번호로 된 파일 (예: 457560.ogg)

방법: 녹음에서 폭발음 주파수가 변하는 길을 따라가며(손으로 찍은 점 → 자동 보정) 사이클이 시작하는
시각을 모두 구한다. 소리 자체는 음량만 고르게 할 뿐 늘이거나 겹치지 않는다. 게임은 이 표를 보고
지금 회전수에 맞는 곳에서 재생을 시작한다(src/engineTape.js). ffmpeg이 필요하다.
"""
import json, multiprocessing, pathlib, subprocess, sys
import numpy as np, scipy.signal as sg
from scipy.ndimage import gaussian_filter1d

SR = 44100
ROOT = pathlib.Path(__file__).resolve().parent.parent
MARGIN = 0.06  # 구간 앞뒤에 더 붙이는 길이(s)

# k: 따라가는 선 / 엔진 사이클(크랭크 두 바퀴) 주파수. rpm = 선 / k * 120
# 차마다 (녹음, k, [(초, Hz), ...])
CARS = {
    # 크로스플레인 8기통 Challenger 배기음 하나로만 만든다.
    'sports': [
        ('760645', 8, [(41.0, 57), (43.2, 53), (45.8, 48), (48.5, 45)]),
        ('760645', 8, [(126.5, 41), (131.0, 40.5), (136.2, 41)]),
        ('760645', 8, [(144.4, 47), (147.0, 46), (150.0, 47)]),
        ('760645', 8, [(57.4, 94), (58.5, 105), (59.3, 110), (60.0, 102), (61.0, 93), (62.0, 88)]),
        ('760645', 8, [(62.8, 101), (63.5, 118), (64.5, 143), (65.5, 157), (66.5, 165), (67.5, 158), (68.5, 144), (70.0, 129), (71.0, 116), (72.0, 100), (73.0, 89), (74.0, 82), (75.5, 83)]),
        ('760645', 8, [(90.6, 84), (91.5, 98), (92.5, 120), (93.15, 128)]),
        ('760645', 8, [(94.2, 111), (95.0, 103), (96.0, 90), (97.0, 74)]),
        ('760645', 8, [(98.6, 70), (99.3, 76), (100.2, 78), (101.0, 72), (102.2, 63), (104.0, 63), (105.6, 62)]),
        ('760645', 8, [(106.4, 74), (107.0, 83), (107.6, 95), (108.2, 112), (109.0, 130), (109.7, 150), (110.3, 175), (110.9, 202), (111.65, 221), (112.0, 178), (112.4, 152), (113.2, 140), (113.6, 139), (114.5, 125), (115.5, 110), (116.5, 96), (118.0, 89), (119.0, 84), (120.5, 77)]),
        ('760645', 8, [(152.0, 92), (152.9, 109), (153.5, 121), (154.4, 139), (155.3, 158), (156.1, 178), (156.45, 150), (156.9, 137), (157.4, 145), (158.1, 162), (158.8, 182), (159.6, 197), (160.7, 185), (162.0, 162), (163.3, 137), (164.3, 113)]),
        ('760645', 8, [(167.7, 93), (168.5, 97), (169.5, 86), (170.5, 78), (171.0, 76)]),
        ('760645', 8, [(177.9, 87), (178.6, 93), (179.2, 92), (180.0, 84), (181.0, 85), (182.0, 81)]),
        ('760645', 8, [(183.0, 94), (184.0, 108), (185.0, 120), (186.0, 132), (187.0, 133), (188.0, 126), (189.5, 121), (190.5, 107), (191.5, 100), (192.5, 97), (193.6, 104)]),
    ],
    # 4기통 터보 해치백 Golf R의 실제 주행. 낮은 회전과 공회전만 비슷한 4기통인 Peugeot 308.
    # Golf에서 가속을 뗀 구간은 배기음의 가장 굵은 선이 사이클과 같다 (k=1).
    'hatch': [
        ('522221', 4, [(3.2, 122), (3.6, 102), (4.0, 83), (4.5, 59), (5.0, 38), (5.4, 26), (5.7, 24.5), (6.9, 24.5)]),
        ('522221', 4, [(7.6, 59), (8.1, 59), (8.5, 63), (9.0, 72), (9.5, 90), (10.05, 106), (10.5, 86), (11.0, 64), (11.5, 45), (12.0, 28), (12.4, 24.6), (14.1, 24.5)]),
        ('522221', 4, [(28.2, 24.5), (28.9, 24.5), (29.2, 30), (29.8, 33), (30.3, 40), (30.7, 48), (31.0, 56), (31.4, 63.5), (32.0, 67), (33.0, 75.5), (34.0, 75), (34.5, 84), (35.2, 89), (35.7, 85), (36.2, 66), (36.6, 51), (37.0, 38), (37.4, 27), (37.7, 24.5), (38.1, 24.5)]),
        ('522221', 4, [(44.2, 78), (44.6, 62), (45.0, 48), (45.4, 34), (45.7, 25), (46.0, 24.5), (47.1, 24.5), (47.4, 30), (47.8, 31), (48.3, 33), (48.7, 43), (49.0, 53), (49.4, 63), (49.8, 69), (50.3, 78), (50.7, 93), (51.1, 112), (51.5, 127), (51.8, 119), (52.3, 93), (52.8, 72), (53.3, 50), (53.8, 33), (54.1, 26), (54.4, 24.5), (55.5, 24.5)]),
        ('522221', 4, [(56.2, 65), (56.6, 92), (56.9, 108), (57.3, 92), (57.8, 70), (58.3, 49), (58.8, 33), (59.1, 27), (59.5, 24.5), (60.1, 24.5)]),
        ('268622', 4, [(0.3, 91), (2.3, 92), (3.8, 105), (5.5, 130), (7.7, 171), (8.8, 184)]),
        ('268622', 4, [(12.3, 118), (15.5, 140), (17.6, 177), (20.1, 209)]),
        ('268622', 1, [(20.5, 50), (21.5, 44), (23.0, 34.5)]),
        ('268622', 4, [(30.7, 102), (31.5, 103), (33.0, 114), (36.0, 159), (39.0, 198), (41.0, 224)]),
        ('268622', 1, [(42.7, 43), (44.0, 40.5), (45.4, 36)]),
        ('268622', 4, [(48.8, 112), (50.0, 113), (52.0, 117), (54.4, 123)]),
        ('268622', 4, [(55.3, 176), (57.0, 201), (58.6, 220)]),
        ('268622', 1, [(59.6, 52), (61.0, 38), (62.3, 29)]),
        ('268622', 4, [(63.0, 118), (65.0, 122), (66.5, 131), (68.0, 156), (71.2, 212)]),
        ('268622', 4, [(96.3, 95), (98.0, 95), (100.4, 104), (102.0, 134), (104.0, 170), (107.2, 222)]),
        ('268622', 1, [(131.4, 50), (132.5, 44), (133.8, 38)]),
    ],
    # 옛 수평대향 4기통
    'classic': [
        ('808983', 4, [(10.4, 72), (11.0, 75), (11.5, 82), (12.0, 75), (12.5, 60), (13.0, 60), (13.5, 60), (14.0, 63), (14.5, 58), (15.0, 53.6), (16.0, 51), (16.5, 53.5), (17.0, 72), (17.5, 82), (18.0, 78), (18.5, 91), (19.0, 96), (19.5, 90), (20.0, 88), (20.5, 80), (21.0, 76), (22.0, 72.5), (23.0, 71), (24.0, 71), (25.0, 69.5), (26.0, 66), (27.0, 64), (28.0, 63.5), (29.0, 61.5), (30.0, 61), (32.0, 61), (35.0, 61.5), (37.0, 60)]),
        ('808983', 4, [(46.5, 74), (47.5, 75), (48.5, 72), (49.5, 71.7), (50.0, 66.6), (50.5, 60), (51.0, 52), (51.5, 57.6), (52.0, 67), (53.0, 68), (53.5, 73), (54.5, 73.5), (55.5, 78), (56.3, 80)]),
        ('808983', 4, [(59.4, 95), (60.0, 97.5), (60.5, 96.5), (61.0, 90), (61.5, 85.6), (62.5, 85), (63.5, 83), (64.5, 81), (65.5, 78.8), (66.0, 77), (66.5, 72.5), (67.0, 69), (68.0, 66), (69.5, 64.5), (71.5, 61.3)]),
        ('808983', 4, [(73.6, 70), (74.0, 67), (75.0, 65.6), (77.0, 64), (78.5, 60), (80.0, 60.5), (82.0, 58.6), (83.5, 56.7), (86.4, 58)]),
    ],
    # 묵직한 8기통. 공회전과 낮은 회전은 Chevrolet Caprice, 달리는 소리는 1969년식 Dodge Charger의 실제 주행(변속 포함).
    'suv': [
        ('391671', 8, [(44.0, 41), (45.0, 42), (46.0, 43.5), (48.0, 41.5), (48.7, 45), (50.0, 45), (52.0, 44.5), (53.0, 45)]),
        ('391671', 8, [(16.2, 59.5), (17.0, 59.5), (18.4, 56), (19.5, 57), (21.0, 60), (22.5, 56), (24.0, 58), (26.3, 58.5), (27.5, 54), (29.0, 55), (31.0, 51)]),
        ('391671', 8, [(11.3, 91), (12.0, 99), (12.7, 103), (13.5, 97), (14.0, 91), (14.5, 84), (15.0, 75), (15.6, 65)]),
        ('391671', 8, [(55.8, 64), (57.0, 64), (58.0, 66), (59.7, 67.5)]),
        ('391671', 8, [(60.4, 80), (61.0, 90), (62.0, 95), (63.0, 98.5), (64.0, 100), (64.5, 96), (65.8, 96)]),
        ('652466', 8, [(3.2, 71), (4.0, 73.6), (4.5, 80), (5.0, 88), (5.5, 93), (6.0, 101), (6.5, 112), (7.0, 124), (7.5, 134), (7.9, 143), (8.2, 113), (8.5, 111), (9.0, 115), (10.0, 121), (11.0, 128), (12.0, 134), (14.0, 141), (16.0, 147), (18.0, 153), (20.0, 157), (22.4, 159)]),
        ('652466', 8, [(24.0, 150), (27.0, 150), (30.0, 150), (32.0, 157), (34.0, 159), (36.0, 161), (38.0, 170), (39.8, 173)]),
        ('652466', 8, [(40.6, 128), (41.0, 123), (42.0, 125), (43.0, 119), (44.0, 118), (46.0, 114), (48.8, 109)]),
    ],
    # 공랭식 옛 폭스바겐
    'van': [
        ('331707', 4, [(54.0, 55), (56.0, 54.5), (58.0, 56), (61.0, 56.4)]),
        ('331707', 4, [(64.9, 56.4), (66.0, 56.3), (67.0, 54.6), (69.0, 55.5)]),
        ('331707', 4, [(27.6, 54), (29.0, 69), (30.5, 92), (31.6, 107)]),
        ('331707', 4, [(32.9, 66), (35.0, 78), (37.0, 87.5), (38.0, 86.3), (40.0, 82), (42.2, 80)]),
        ('331707', 4, [(75.0, 53), (75.8, 63), (76.8, 81), (77.8, 95)]),
        ('331707', 4, [(79.9, 64), (81.3, 72), (82.8, 81.4), (84.3, 90.5), (86.0, 98)]),
    ],
}


def load(folder, sid, ch=1):
    f = next(pathlib.Path(folder).glob(f'{sid}.*'))
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float).reshape(-1, ch).T
    x = sg.sosfiltfilt(sg.butter(2, 28, 'high', fs=SR, output='sos'), x)
    return x if ch > 1 else x[0]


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
    tracks, cache = CARS[car], {}
    parts, table, at, shapes = [], [], 0, []
    m = int(MARGIN * SR)
    wide = car in ('sports', 'suv')  # 나머지 녹음은 모노다
    for sid, k, guide in tracks:
        if sid not in cache:
            y = load(folder, sid, 2)
            cache[sid] = y / np.sqrt((y * y).mean())  # 녹음끼리 음량을 맞춘다
        stereo = cache[sid] if wide else cache[sid][:1]
        x = stereo.mean(axis=0)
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
        # 음색은 건드리지 않고 음량 차이만 천천히, 4분의 3만 줄인다. 폭발 사이의 강약과 힘줄 때의 세기가 남는다.
        env = np.sqrt(gaussian_filter1d(seg * seg, 0.35 * SR, mode='nearest', truncate=3))
        seg = stereo[:, max(0, a - m):b + m] / env ** 0.75
        parts.append(seg)
        times = (marks - a + lead + at) / SR
        table.append([round(float(v), 5) for v in times])
        at += seg.shape[1]
        print(f'{car:8s} {sid}  {len(marks) - 1:3d}사이클  {rpm.min():.0f}~{rpm.max():.0f}rpm', flush=True)
    pcm = np.concatenate(parts, axis=1)
    pcm *= 0.9 / np.abs(pcm).max()
    ch = len(pcm)
    pcm = pcm.T.astype(np.float32).tobytes()
    dst = ROOT / 'public/assets/engine' / f'{car}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-b:a', '128k' if ch > 1 else '96k', '-map_metadata', '-1', dst], input=pcm, check=True)
    # 구간마다 [녹음 번호(차 안에서 0부터), 첫 시각(s), 이후 사이클 길이(0.01ms) ...]
    sids = list(dict.fromkeys(sid for sid, _, _ in tracks))
    return car, [[sids.index(sid), t[0], *(round((b - a) * 1e5) for a, b in zip(t, t[1:]))] for (sid, _, _), t in zip(tracks, table)]


def main(folder, *only):
    (ROOT / 'public/assets/engine').mkdir(parents=True, exist_ok=True)
    out = ROOT / 'src/engineCycles.json'
    meta = json.loads(out.read_text()) if only else {}
    with multiprocessing.Pool() as pool:
        meta.update(pool.map(build, [(car, folder) for car in only or CARS], 1))
    out.write_text('{\n' + ',\n'.join(f'  "{c}": {json.dumps(meta[c], separators=(",", ":"))}' for c in CARS if c in meta) + '\n}\n')


if __name__ == '__main__':
    main(*sys.argv[1:])
