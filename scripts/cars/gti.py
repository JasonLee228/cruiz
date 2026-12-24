"""Hatch: homage to a hot front-drive five-door. All numbers are metres."""
import numpy as np
from lib import *
from build import *
from kit import *

ZF, ZR, RT = -1.3155, 1.3155, .324
AR = .352

crease = curve([(-1.6, .780), (-1.2, .802), (-.866, .819), (0, .866), (1.0, .914), (1.9, .955)])
flank = sheet([-2.0, -1.8, -1.6, -1.32, -1.0, -.7, -.2, .3, .8, 1.05, 1.32, 1.6, 1.8, 2.0], [.18, .27, .36, .48, .60, .72, .84, .92], [
    [.80, .84, .860, .868, .860, .850, .830, .82],
    [.83, .862, .876, .882, .872, .858, .842, .83],
    [.85, .878, .889, .892, .882, .862, .848, .84],
    [.86, .885, .894, .8945, .888, .872, .858, .85],
    [.84, .868, .880, .886, .884, .876, .864, .855],
    [.83, .858, .872, .882, .884, .880, .871, .865],
    [.825, .854, .868, .880, .884, .881, .874, .868],
    [.825, .854, .868, .880, .884, .881, .875, .869],
    [.83, .858, .871, .882, .886, .882, .872, .865],
    [.84, .867, .880, .888, .890, .884, .870, .862],
    [.86, .885, .894, .8945, .892, .884, .864, .855],
    [.85, .876, .888, .890, .886, .874, .848, .834],
    [.84, .866, .878, .880, .872, .856, .826, .808],
    [.83, .855, .866, .868, .858, .840, .806, .785]])
XT, XN = [0, .3, .5, .63, .72, .79, .85, .9], [0, .15, .3, .42, .51, .60, .68, .74, .79, .84, .88]
bumper = sheet(XT, [.18, .30, .42, .54, .60, .66], [
    [1.99, 2.050, 2.080, 2.090, 2.086, 2.078], [1.98, 2.038, 2.068, 2.078, 2.074, 2.066], [1.955, 2.010, 2.042, 2.052, 2.048, 2.040],
    [1.915, 1.965, 2.000, 2.012, 2.008, 2.000], [1.85, 1.895, 1.930, 1.945, 1.942, 1.935], [1.75, 1.790, 1.825, 1.842, 1.840, 1.832],
    [1.60, 1.640, 1.670, 1.690, 1.690, 1.685], [1.42, 1.460, 1.490, 1.510, 1.510, 1.505]])
gate = sheet(XT, [.55, .70, .82, .92, .965, 1.0, 1.05], [
    [2.000, 2.014, 2.016, 2.004, 1.985, 1.935, 1.860], [1.988, 2.002, 2.003, 1.990, 1.970, 1.920, 1.848], [1.965, 1.977, 1.973, 1.950, 1.925, 1.880, 1.822],
    [1.938, 1.947, 1.935, 1.905, 1.878, 1.840, 1.785], [1.900, 1.900, 1.872, 1.825, 1.795, 1.768, 1.725], [1.830, 1.815, 1.765, 1.705, 1.672, 1.640, 1.595],
    [1.685, 1.665, 1.600, 1.530, 1.490, 1.450, 1.395], [1.505, 1.480, 1.410, 1.330, 1.280, 1.235, 1.175]])
chin = sheet(XN, [.19, .30, .39, .48, .56], [
    [2.158, 2.182, 2.193, 2.192, 2.172], [2.152, 2.175, 2.186, 2.184, 2.162], [2.136, 2.158, 2.169, 2.168, 2.145], [2.102, 2.126, 2.140, 2.142, 2.119],
    [2.052, 2.082, 2.100, 2.106, 2.084], [1.990, 2.030, 2.052, 2.056, 2.028], [1.910, 1.970, 2.000, 2.000, 1.968], [1.830, 1.915, 1.955, 1.950, 1.905],
    [1.740, 1.850, 1.900, 1.888, 1.835], [1.600, 1.740, 1.815, 1.796, 1.740], [1.450, 1.590, 1.680, 1.660, 1.600]])
brow = sheet(XN, [.56, .60, .645, .71, .78], [
    [2.172, 2.138, 2.110, 2.092, 2.060], [2.162, 2.130, 2.104, 2.088, 2.055], [2.145, 2.114, 2.091, 2.077, 2.043], [2.119, 2.090, 2.069, 2.056, 2.020],
    [2.084, 2.052, 2.032, 2.020, 1.982], [2.028, 1.990, 1.967, 1.955, 1.912], [1.968, 1.928, 1.906, 1.892, 1.845], [1.905, 1.874, 1.850, 1.805, 1.750],
    [1.835, 1.810, 1.782, 1.700, 1.640], [1.740, 1.710, 1.676, 1.590, 1.520], [1.600, 1.560, 1.526, 1.440, 1.360]])
def nose(x, y):
    return np.where(y < .56, chin(x, y), brow(x, y) - 1.2 * np.maximum(y - .78, 0))


top = sheet([-2.2, -2.1, -2.02, -1.93, -1.8, -1.6, -1.4, -1.2, -1.0, -.7], [0, .2, .4, .55, .65, .72, .78, .86, .92], [
    [.655, .650, .640, .620, .59, .56, .53, .47, .42],
    [.728, .724, .714, .700, .68, .655, .63, .58, .53],
    [.812, .808, .795, .770, .738, .712, .685, .64, .59],
    [.873, .869, .853, .823, .786, .755, .722, .675, .62],
    [.918, .914, .897, .868, .833, .795, .755, .705, .65],
    [.953, .949, .935, .910, .882, .850, .805, .760, .71],
    [.974, .971, .959, .940, .918, .895, .850, .800, .75],
    [.988, .985, .977, .964, .948, .932, .890, .825, .77],
    [1.00, .998, .992, .985, .975, .965, .935, .855, .79],
    [1.01, 1.01, 1.01, 1.01, 1.00, .99, .97, .88, .81]])
roofline = curve([(-1.153, .998), (-1.0, 1.087), (-.8, 1.200), (-.6, 1.306), (-.43, 1.385), (-.27, 1.426), (0, 1.451), (.3, 1.463), (.6, 1.462), (.9, 1.451), (1.2, 1.431), (1.45, 1.408), (1.65, 1.385), (1.9, 1.352)])
glass = sheet([-1.0, -.8, -.6, -.4, -.1, .2, .5, .8, 1.05, 1.25, 1.5, 1.75], [.92, .98, 1.04, 1.12, 1.20, 1.28, 1.36, 1.44], [
    [.815, .790, .770, .742, .712, .680, .645, .60],
    [.808, .782, .760, .733, .705, .675, .640, .60],
    [.806, .784, .762, .735, .705, .672, .636, .60],
    [.808, .788, .765, .738, .708, .674, .634, .59],
    [.812, .794, .770, .742, .712, .676, .630, .57],
    [.812, .794, .770, .742, .712, .676, .628, .57],
    [.808, .787, .764, .737, .707, .672, .622, .56],
    [.800, .772, .749, .724, .694, .658, .606, .55],
    [.792, .762, .738, .711, .680, .640, .585, .53],
    [.785, .755, .729, .700, .665, .620, .562, .50],
    [.775, .742, .712, .680, .642, .595, .537, .47],
    [.760, .722, .690, .655, .614, .565, .507, .44]])
rear = curve([(.90, 1.99), (1.0, 1.875), (1.04, 1.842), (1.1, 1.795), (1.2, 1.712), (1.3, 1.630), (1.4, 1.545)])


def body(p):
    x, y, z = np.hypot(p[..., 0], .06), p[..., 1], p[..., 2]   # rounded at 0: no fold down the middle
    u = y - crease(z)
    ease = step(-1.75, -1.0, z) * step(2.1, 1.75, z)
    s = flank(z, y) - ease * .006 * step(0, .06, -u) * (1 - step(.05, .20, -u))
    s = s - .74 * np.maximum(u, 0) * (.35 + .65 * ease)
    front = smax(-z - chin(x, y), -z - brow(x, y) - .75 * np.maximum(.56 - y, 0) + 1.2 * np.maximum(y - .78, 0), .008)
    f = smax(x - s, front, .05)
    f = smax(f, y - top(z, x), .05)
    f = smax(f, y - 1.02, .02)
    shelf = y - .612 - .55 * (bumper(x, np.full_like(y, .60)) - z)   # top of the bumper runs in under the tailgate
    f = smax(f, smin(z - gate(x, y), smax(z - bumper(x, y), shelf, .007), .010), .045)
    return smax(f, .17 - y, .03)


def house(p):
    x, y, z = np.hypot(p[..., 0], .06), p[..., 1], p[..., 2]   # rounded at 0: no fold down the middle
    fw = step(.2, -.4, z)
    f = y - roofline(z - .20 * x * x * fw) + (.052 + .02 * fw) * x * x + .05 * x**4
    f = smax(x - glass(z, y), f, .055)
    f = smax(f, z - np.minimum(rear(y) - .13 * x * x - .22 * x**6, gate(x, y) + .02 * step(.94, 1.03, y) - .01), .03)
    return smax(f, .80 - y, .02)


def arches(f, p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    for zc in (ZF, ZR):
        up = y - RT
        q = np.hypot(z - zc, np.where(up > 0, up * 1.01, up * .30)) - AR
        band = .022 - q
        f = smax(f, (x - flank(z, y) + .004 + .35 * np.maximum(band, -.2)) / 1.06, .003)
        f = smax(f, smin(-q, .60 - x, .01), .008)
    return f


def field(p):
    return smin(arches(body(p), p), house(p), .02 + .03 * step(1.4, 1.75, p[..., 2]))


F = forked(unit(field))
FAST = forked(field)
LO, HI = (0, .10, -2.26), (.96, 1.52, 2.16)

# Views the panel lines are drawn in, solved from wheelbase and wheel size.
Q = View(0.68317, [-0.74273, -0.01215, 0.66948, -0.11536, -0.98256, -0.14581, 0.65957, -0.18553, 0.72838], [-2.2319, 1.3546, -3.1717], (1920, 1080), -1)
R = View(0.68406, [0.70481, 0.012, 0.7093, -0.12144, -0.98306, 0.1373, 0.69893, -0.1829, -0.69141], [-2.2909, 1.3501, 2.9677], (1920, 1080), -1)
S = View(1.66327, [-0.66623, 0.00972, -0.74568, -0.02841, -0.99952, 0.01235, -0.7452, 0.02942, 0.66619], [6.1659, 0.6433, -5.7943], (1340, 752), 1)


def grid(ox, oy, k):
    return lambda *pts: [(ox + p[0] / k, oy + p[1] / k, *p[2:]) for p in pts]


q1, q2, q3 = grid(320, 560, 2.6), grid(900, 420, 2.4), grid(640, 240, 1.9)
r1, r2, r3 = grid(260, 230, 2.5), grid(940, 230, 2.6), grid(700, 640, 1.95)
s1, s2 = grid(140, 210, 3.2), grid(640, 210, 3.1)

DLO = s1((1650, 458, 0), (1600, 385), (1500, 287), (1350, 170), (1250, 115), (1150, 93), (1000, 84), (850, 95), (700, 118), (560, 145), (500, 163), (430, 245), (362, 340), (350, 412, 0), (600, 416), (860, 425), (1150, 440), (1400, 458))
LAMP = q1((688, 475, 0), (730, 430), (805, 385, 0), (1000, 380), (1240, 360), (1500, 303), (1735, 249, 0), (1752, 262, 0), (1712, 312), (1590, 352), (1500, 450), (1430, 520), (1360, 568), (1260, 590), (1150, 580), (1050, 555), (850, 548), (760, 515))
REARLAMP = r2((440, 848, 0), (650, 855), (840, 850), (1000, 832), (1130, 819), (1143, 830, 0), (1060, 965, 0), (850, 1022), (765, 1106, 0), (600, 1127), (400, 1118), (233, 1091, 0))
MOUTH = [(-.3, .468), (.45, .470), (.62, .488), (.755, .512, 0), (.800, .455), (.790, .375), (.735, .300, 0), (.62, .272), (.45, .262), (-.3, .258)]


def skin(b):
    front, back = lambda x, y, z: z < -1.45, lambda x, y, z: z > 1.4
    for zc in (ZF, ZR):
        ring = lambda p, o: np.hypot(p[:, 2] - zc, np.where(p[:, 1] > RT, (p[:, 1] - RT) * 1.01, (p[:, 1] - RT) * .30)) - AR - o
        by = lambda x, y, z: (np.abs(z - zc) < .5) & (x > .6)
        b.crease('lip', lambda p: ring(p, -.0), by)
        b.crease('arch', lambda p: ring(p, .010), by)
    pt = lambda x, y, z: np.stack([x, y, z], -1)
    b.crease('line', lambda p: crease(p[:, 2]) - p[:, 1], lambda x, y, z: (z > -1.6) & (z < 1.75) & (x > .6))
    b.crease('band', lambda p: crease(p[:, 2]) - p[:, 1] - .06, lambda x, y, z: (z > -1.2) & (z < 1.75) & (x > .6))
    b.crease('brow', lambda p: .56 - p[:, 1], lambda x, y, z: z < -1.7)
    b.crease('shelf', lambda p: p[:, 1] - .612 - .55 * (bumper(p[:, 0], np.full(len(p), .60)) - p[:, 2]), lambda x, y, z: (z > 1.8) & (y > .55))
    b.crease('house', lambda p: house(p) - body(p), lambda x, y, z: (y > .85) & (z < 1.5))
    on_house = lambda x, y, z: (y > .85) & ((house(pt(x, y, z)) < body(pt(x, y, z))) | (z > 1.4))
    b.cut('under', lambda p: p[:, 1] - .205)
    for zc in (ZF, ZR):
        b.cut('well', lambda p: np.where(np.abs(p[:, 2] - zc) < .7, p[:, 0] - np.minimum(flank(p[:, 2], p[:, 1]) - .03, .85), 1), near=lambda x, y, z: np.hypot(z - zc, np.where(y > RT, y - RT, (y - RT) * .30)) < AR + .012)
    # glass
    b.region('frame', S, DLO, on_house)
    b.region('glass', S, DLO, on_house, on=['frame'], grow=-.017)
    for bar_ in ([(905, 90, 0), (977, 90, 0), (928, 425, 0), (833, 425, 0)], [(557, 140, 0), (576, 140, 0), (514, 420, 0), (497, 420, 0)], [(1476, 270, 0), (1500, 270, 0), (1500, 460, 0), (1476, 460, 0)]):
        b.region('frame', S, s1(*bar_), lambda x, y, z: y > .85, on=['glass'], smooth=False)
    WS = q3((90, 350), (250, 388), (450, 413), (650, 438), (800, 450), (928, 457, 0), (985, 415), (1060, 285), (1140, 130), (1152, 112, 0), (1000, 92), (850, 84), (540, 78, 0), (100, 300))
    ws = lambda x, y, z: on_house(x, y, z) & (z < .1)
    b.region('frame', Q, WS, ws)
    b.region('glass', Q, WS, ws, on=['frame'], grow=-.028)
    RW = r2((352, 250, 0), (390, 350), (440, 480), (500, 650), (519, 722, 0), (680, 725), (860, 710), (1000, 690), (1180, 660), (1350, 615), (1525, 565, 0), (1410, 440), (1300, 310), (1210, 150, 0), (800, 130), (500, 190))
    b.region('frame', R, RW, lambda x, y, z: (z > 1.4) & (y > .95))
    b.region('glass', R, RW, lambda x, y, z: (z > 1.4) & (y > .95), on=['frame'], grow=-.03)
    b.cut('frame', lambda p: .57 - .36 * (p[:, 1] - 1.05) - p[:, 0], on=['glass'], near=lambda x, y, z: (z > 1.4) & (y > .95) & (x < .64))
    # front: grille slot with the red line, lamps, the wide honeycomb mouth
    SLOT = q1((-300, 40), (112, 137), (200, 187), (290, 243), (390, 283), (470, 312), (600, 356), (700, 380), (805, 387, 0), (730, 430), (688, 477, 0), (600, 452), (470, 410), (380, 382), (240, 302), (125, 252), (-300, 160))
    b.region('slot', Q, SLOT, front)
    b.region('redline', FRONT, [(-.3, .692, 0), (.45, .692, 0), (.45, .682, 0), (-.3, .682, 0)], front, on=['slot'], smooth=False)
    b.region('drl', FRONT, [(-.3, .672, 0), (.44, .672, 0), (.43, .662, 0), (-.3, .662, 0)], front, on=['slot'], smooth=False)
    b.region('frame', Q, LAMP, front)
    b.region('head', Q, LAMP, front, on=['frame'], grow=-.008)
    b.region('frame', FRONT, MOUTH, front, on=['paint', 'under'], soft=4)
    b.region('mouth', FRONT, MOUTH, front, on=['frame'], grow=-.012, soft=4)
    b.cut('trim', lambda p: p[:, 1] - .236, on=['paint'], near=front)
    # rear
    b.region('lampdark', R, REARLAMP, back)
    b.region('taillight', R, r2((452, 860, 0), (830, 872, 0), (825, 892, 0), (690, 917), (560, 905), (434, 892, 0)), back, on=['lampdark'])
    b.region('taillight', R, r2((548, 930, 0), (650, 938, 0), (588, 1030, 0), (478, 1016, 0)), back, on=['lampdark'], smooth=False)
    b.region('taillight', R, r2((456, 1058, 0), (820, 1040, 0), (755, 1098, 0), (590, 1112), (420, 1104, 0)), back, on=['lampdark'])
    b.region('taillight', R, r2((858, 868, 0), (1128, 830, 0), (1040, 955, 0), (862, 1002, 0), (862, 975, 0), (985, 935, 0), (1052, 862, 0), (862, 892, 0)), back, on=['lampdark'], smooth=False)
    b.region('gap', R, r2((835, 845, 0), (846, 845, 0), (853, 1030, 0), (842, 1035, 0)), back, on=['lampdark', 'taillight'], smooth=False)
    b.region('valance', R, r3((560, 720, 0), (800, 706), (950, 641), (1080, 571), (1200, 526), (1380, 456), (1500, 391), (1640, 301), (1755, 190), (1900, 100, 0), (1900, 900, 0), (560, 900, 0)), back, on=['paint', 'under'])
    b.region('reflector', R, r3((1008, 402), (1060, 370), (1200, 345), (1318, 318), (1300, 342), (1200, 386), (1100, 410), (1015, 414)), back, on=['paint'])
    # door pull recesses
    for ox, oy in ((0, 0), (-496, -27)):
        b.region('dip', S, s1(*[(x + ox, y + oy) for x, y in ((849, 536), (872, 514), (920, 507), (970, 514), (992, 535), (972, 558), (920, 569), (872, 561))]))
    # shut lines
    side_ = lambda x, y, z: (x > .6) & (np.abs(z) < 1.9)
    b.seam(S, s1((862, 424), (855, 470), (832, 518), (826, 600), (825, 750), (832, 930), (830, 1046)), near=side_)
    b.seam(S, s1((1566, 458), (1560, 500), (1550, 600), (1545, 750), (1540, 900), (1530, 1105)), near=side_)
    b.seam(S, s1((350, 410), (331, 490), (330, 560), (345, 630), (400, 780), (470, 940), (500, 985), (545, 1018), (620, 1030), (830, 1046), (1100, 1070), (1530, 1105), (1640, 1113)), near=side_)
    b.seam(Q, q2((555, 146), (550, 180), (535, 215), (500, 280), (410, 325), (250, 400), (100, 470), (0, 521)) + q1((1500, 216), (1370, 284), (1250, 362)), near=lambda x, y, z: (z < -.95) & (y > .6))
    b.seam(Q, q2((555, 146), (615, 95), (680, 125)), near=lambda x, y, z: (z < -.6) & (y > .8))
    b.seam(Q, q2((225, 570), (290, 583), (380, 626), (400, 640)), near=front)
    b.seam(R, r2((300, -60), (333, 130), (345, 200), (390, 350), (440, 480), (500, 650), (515, 722), (500, 765), (440, 840), (430, 850)), near=lambda x, y, z: (z > 1.3) & (y > .9))
    b.seam(R, r2((770, 1100), (747, 1160), (738, 1240)) + r3((1022, 130), (1027, 172), (1058, 208), (1120, 228), (1200, 217), (1400, 149), (1600, 59)), near=lambda x, y, z: (z > 1.7) & (y > .55))
    b.seam(R, r3((640, 18), (585, 88), (540, 160), (490, 232), (440, 300)), near=lambda x, y, z: (z > 1.3) & (x > .7))
    b.sink('slot', .018, 'frame', 'trim')
    b.sink('redline', .012, 'redline', 'redline')
    b.sink('drl', .012, 'drl', 'drl')
    b.sink('head', .055, 'black', 'trim', 'lens')
    b.sink('mouth', .045, 'black', 'trim')
    b.sink('glass', .003, 'glass', 'black')
    b.sink('dip', .014, 'paint', 'paint')
    b.sink('lampdark', .004, 'lampdark', 'black')
    b.sink('taillight', .002, 'taillight', 'taillight')
    b.sink('valance', .006, 'valance', 'trim')
    b.sink('reflector', .006, 'reflector', 'trim')


def tube(b, mat, pts, r, h=.0045, keep=.3):
    """A round bar through points."""
    P = np.array(pts, float)
    f = lambda x, y, z: np.min([capsule(x, y, z, a, c, r) for a, c in zip(P[:-1], P[1:])], 0)
    solid(b, mat, f, P.min(0) - r * 1.6, P.max(0) + r * 1.6, h, keep)


def emblem(b, c, n, up, r=.052):
    """Round badge with our own letter."""
    from shapely.geometry import Point
    from shapely.affinity import translate
    n, up = np.array(n, float) / np.linalg.norm(n), np.array(up, float)
    u = np.cross(up, n)
    v = np.cross(n, u)
    disc_, letter = Point(0, 0).buffer(r, 24), lettering('C', r * 1.05)
    x0, y0, x1, y1 = letter.bounds
    board(b, 'frame', disc_, c, u, v, .004)
    board(b, 'chrome', disc_.difference(Point(0, 0).buffer(r * .87, 24)), c, u, v, .007)
    board(b, 'chrome', translate(letter, -(x0 + x1) / 2, -(y0 + y1) / 2), c, u, v, .007)


def honeycomb(b, mat, inside, surface, cell, w=.0035, deep=.012):
    """Hexagon mesh in a front opening: strips between cell corners, set on -surface(x, y)."""
    from shapely.geometry import Polygon, LineString
    area = Polygon(inside)
    s, seen, V, T = cell / np.sqrt(3), set(), [], []
    for i in range(-2, 40):
        for j in range(-2, 24):
            cx, cy = (i + .5 * (j % 2)) * cell, .24 + j * s * 1.5
            c = [(cx + s * np.sin(a), cy + s * np.cos(a)) for a in np.arange(6) * np.pi / 3]
            for p, q in zip(c, c[1:] + c[:1]):
                key = tuple(sorted((tuple(np.round(p, 4)), tuple(np.round(q, 4)))))
                if key in seen:
                    continue
                seen.add(key)
                l = LineString([p, q]).intersection(area)
                if l.is_empty or l.length < .003 or l.geom_type != 'LineString':
                    continue
                a, e = map(np.array, l.coords)
                if max(a[0], e[0]) <= 1e-4:
                    continue
                a[0], e[0] = max(a[0], 0), max(e[0], 0)
                d = (e - a) / max(np.linalg.norm(e - a), 1e-9)
                k = np.array([-d[1], d[0]]) * w
                ring = [a + k, a - k, e - k, e + k]
                z = [-surface(np.array([r[0]]), np.array([r[1]]))[0] for r in ring]
                o = len(V)
                V += [(*r, u) for r, u in zip(ring, z)] + [(*r, u + deep) for r, u in zip(ring, z)]
                T += [(o, o + 1, o + 2), (o, o + 2, o + 3), (o, o + 4, o + 5), (o, o + 5, o + 1), (o + 3, o + 2, o + 6), (o + 3, o + 6, o + 7)]
    V, T = np.array(V), np.array(T)
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    c = V[T[:, 0] // 8 * 8 + np.arange(8)[:, None]].mean(0)
    T = np.where(((n * (V[T].mean(1) - c)).sum(1) < 0)[:, None], T[:, ::-1], T)
    b.add(mat, V, T)


def extras(b):
    # sill skirt, turned up in front of the rear wheel
    lift = lambda z: .262 + .125 * step(.66, .95, z)
    solid(b, 'paint', lambda x, y, z: smax(smax(np.abs(x - .835 - .010 * step(.6, .95, np.abs(z))) - .040, y - lift(z), .012), smax(.212 - y, np.abs(z) - .952, .01), .01), (.78, .19, -.97), (.90, .41, .97), .009, .15)
    solid(b, 'trim', lambda x, y, z: box(x, y, z, (.835, .200, 0), (.034, .018, .945), .01), (.79, .17, -.96), (.88, .23, .96), .010, .12)
    # lower lip
    def lip(x, y, z):
        return smax(smax(np.maximum(-z - chin(x, np.full_like(x, .22)) - .016, z + 1.62), np.abs(y - .200 - .015 * step(.6, .85, x)) - .010, .008), x - .862, .01)
    solid(b, 'trim', lip, (0, .175, -2.20), (.88, .24, -1.6), .0085, .18)
    solid(b, 'under', lambda x, y, z: box(x, y, z, (0, .200, 0), (.78, .02, 1.9), .01), (0, .17, -1.92), (.8, .23, 1.92), .02, .05)
    # roof spoiler with side blades
    def spoiler(x, y, z):
        m = roofline(np.minimum(z, 1.60)) - .052 * x * x - .05 * x**4 - .10 * np.maximum(z - 1.60, 0) + .004
        t = .017 - .010 * step(1.55, 1.83, z)
        return smax(smax(np.abs(y - m + .010) - t, z - 1.815 + .10 * x * x, .01), smax(1.50 - z, x - .605 + .02 * step(1.6, 1.8, z), .02), .012)
    solid(b, 'paint', spoiler, (0, 1.30, 1.48), (.63, 1.44, 1.84), .0065, .2)
    BLADE = rounded([(1.60, 1.375, 0), (1.775, 1.350, 0), (1.725, 1.28), (1.715, 1.18), (1.735, 1.09, 0), (1.70, 1.12), (1.62, 1.25)])
    solid(b, 'frame', lambda x, y, z: plate(x - .598 + .30 * (y - 1.35), z, y, BLADE, 0, .008, .005), (.56, 1.06, 1.57), (.72, 1.40, 1.80), .0055, .2)
    solid(b, 'lampdark', lambda x, y, z: box(x, y + .05 * x * x, z, (0, 1.352, 1.775), (.17, .006, .012), .004), (0, 1.33, 1.75), (.19, 1.37, 1.80), .005, .2)
    # aerial fin
    solid(b, 'frame', lambda x, y, z: smax(smax(x - .021 + .29 * (y - 1.42), smax(y - 1.425 - .62 * (z - 1.20), z - 1.315 - .15 * (y - 1.42), .012), .01), y - 1.482, .008), (0, 1.40, 1.13), (.03, 1.50, 1.35), .004, .3)
    # mirrors
    pod = lambda x, y, z: ellipsoid(x, y - .06 * (x - .95), z, (.945, 1.0, -.655), (.128, .070, .108), 2.5)
    back = lambda x, z: z + .602 - .30 * (x - .95)
    cap = lambda x, y, z: smax(pod(x, y, z), back(x, z), .012)
    low = lambda x, y, z: y - .975 - .05 * (x - .95) + .10 * (z + .65)
    solid(b, 'paint', lambda x, y, z: smax(cap(x, y, z), -low(x, y, z), .006), (.80, .92, -.78), (1.09, 1.09, -.5), .006, .25)
    solid(b, 'frame', lambda x, y, z: smin(smax(cap(x, y, z) + .002, low(x, y, z), .006), smax(capsule(x, y, z, (.77, .855, -.735), (.89, .955, -.665), .026), .6 - x, .01), .025), (.74, .81, -.79), (1.09, 1.0, -.5), .006, .22)
    solid(b, 'mirror', lambda x, y, z: smax(pod(x, y, z) + .014, np.abs(back(x, z) + .004) - .008, .002), (.80, .92, -.68), (1.09, 1.09, -.53), .005, .3)
    # door pulls over the recesses
    for y0, z0, x0 in ((.861, .085, .878), (.906, .998, .866)):
        solid(b, 'paint', lambda x, y, z: smin(ellipsoid(x, y - .05 * (z - z0), z, (x0 - .001, y0, z0), (.012, .0125, .098), 3), capsule(x, y, z, (x0 - .03, y0 - .004, z0 - .085), (x0 - .005, y0 - .003, z0 - .08), .010), .01), (x0 - .04, y0 - .03, z0 - .11), (x0 + .02, y0 + .03, z0 + .11), .005, .3)
    # lamp insides, placed by looking through the lens
    def at(depth, *pts):
        P = [b.hit(Q, uv) for uv in q1(*pts)]
        return [p + np.array([-.15, 0, 1]) * depth for p in P]
    tube(b, 'daylight', at(.016, (775, 492), (870, 536), (1030, 541), (1085, 497)), .0042)
    tube(b, 'daylight', at(.014, (1262, 412), (1130, 490), (1092, 527), (1185, 573), (1320, 558), (1400, 522), (1470, 445), (1552, 366)), .0055)
    tube(b, 'daylight', at(.012, (752, 424), (1000, 409), (1240, 391), (1440, 360), (1565, 338)), .0035)
    for uv, r in (((1022, 465), .029), ((1335, 445), .031)):
        c = at(.030, uv)[0]
        solid(b, 'chrome', lambda x, y, z: smax(np.abs(np.maximum(np.abs(x - c[0]) * .95, np.abs(y - c[1])) - r - .004) - .003, np.abs(z - c[2]) - .02, .004), c - .045, c + .045, .005, .2)
        solid(b, 'bulb', lambda x, y, z: ellipsoid(x, y, z, c + (0, 0, .006), (r, r, .022), 3), c - .042, c + .042, .006, .3)
    # honeycomb with five fog lights each side
    INNER = [(max(x, -.05) if x < 0 else x * .985, .372 + (y - .372) * .93) for x, y in map(tuple, rounded(MOUTH, 8))]
    honeycomb(b, 'mesh', INNER, lambda x, y: chin(x, y) - .012, .052)
    s = .052 / np.sqrt(3)
    for i, j in ((11, 4), (13, 4), (12, 3), (11, 2), (13, 2)):
        cx, cy = (i + .5 * (j % 2)) * .052 - (.026 if j % 2 else 0), .24 + j * s * 1.5
        c = np.array([cx, cy, -chin(np.array([cx]), np.array([cy]))[0] + .020])
        solid(b, 'daylight', lambda x, y, z: ellipsoid(x, y, z, c, (.0125, .0125, .009)), c - .017, c + .017, .004, .35)
    # badges and plate
    zf = -brow(np.array([0.]), np.array([.66]))[0]
    emblem(b, (0, .668, zf - .008), (0, .12, -1), (0, 1, 0), .055)
    zr = gate(np.array([0.]), np.array([.875]))[0]
    emblem(b, (0, .875, zr + .001), (0, .08, 1), (0, 1, 0), .052)
    from shapely.affinity import translate
    word = lettering('CRUIZ', .030, 0, .016)
    x0, _, x1, _ = word.bounds
    board(b, 'chrome', translate(word, -(x0 + x1) / 2, 0), (0, .762, gate(np.array([0.]), np.array([.775]))[0] + .003), (1, 0, 0), (0, 1, 0), .003)
    number_plate(b, (0, .505, 2.093), (1, 0, 0), (0, 1, 0))
    # one pipe each side
    revolve(b, 'steel', [(-.05, .046), (.09, .049), (.095, .047), (.09, .044), (-.05, .040)], seg=32)
    m, p, t, n, _ = b.parts.pop()
    q = np.c_[p[:, 2], p[:, 1], p[:, 0]]
    b.add(m, q + (.535, .262, 1.965), t[:, ::-1], np.c_[n[:, 2], n[:, 1], n[:, 0]])
    for x0 in (.12, .30):
        solid(b, 'trim', lambda x, y, z: plate(x, z, y, [(1.75, .19), (2.03, .185), (2.055, .25), (2.03, .30), (1.9, .30)], x0, .005, .004), (x0 - .02, .16, 1.72), (x0 + .02, .32, 2.08), .006, .15)
    # wipers
    for a, c in (((.10, 1.012, -1.150), (.62, 1.030, -1.03)), ((-.52, 1.012, -1.085), (.06, 1.045, -1.105))):
        solid(b, 'trim', lambda x, y, z: capsule(x, y, z, a, c, .007), np.minimum(a, c) - .02, np.maximum(a, c) + .02, .005, .2, mirror=False)
    solid(b, 'trim', lambda x, y, z: capsule(x, y, z, (.02, 1.045, 1.862), (.34, 1.075, 1.825), .008), (0, 1.02, 1.79), (.36, 1.10, 1.89), .005, .2, mirror=False)
    # cabin: tub, dash, wheel, two seats and a bench
    solid(b, 'cabin', lambda x, y, z: smax(box(x, y, z, (0, .50, .35), (.76, .40, 1.25), .05), -box(x, y, z, (0, .90, .35), (.70, .50, 1.12), .06), .04), (0, .08, -.95), (.80, .95, 1.65), .025, .12)
    solid(b, 'cabin', lambda x, y, z: ellipsoid(x, y, z, (0, .80, -.66), (.74, .165, .34), 3), (0, .6, -1.05), (.77, .99, -.28), .02, .15)
    seat(b, .37, -.05, .50)
    solid(b, 'seat', lambda x, y, z: smin(box(x, y, z, (0, .52, .92), (.62, .08, .26), .06), box(x, y, z - .28 * (y - .55), (0, .82, 1.16), (.62, .28, .07), .06), .05), (0, .4, .62), (.66, 1.14, 1.42), .022, .15)
    solid(b, 'seat', lambda x, y, z: box(x, y, z, (.36, 1.15, 1.26), (.13, .075, .045), .05), (.2, 1.05, 1.19), (.52, 1.25, 1.33), .018, .2)
    solid(b, 'cabin', lambda x, y, z: np.abs(np.hypot(np.hypot(x + .37, (y - .90) * .94 + (z + .33) * .34) - .175, (z + .33) * .94 - (y - .90) * .34)) - .016, (-.59, .68, -.47), (-.15, 1.11, -.17), .009, .2, mirror=False)
    for u in (-1, 1):
        solid(b, 'cabin', lambda x, y, z: capsule(x, y, z, (-.37 - .16 * u, .91, -.33), (-.37, .88, -.36), .012), (-.56, .84, -.39), (-.18, .94, -.29), .008, .2, mirror=False)


def brakes(b):
    for zc, a0 in ((ZF, np.pi - .25), (ZR, .25)):
        def f(x, y, z):
            r, a = np.hypot(y - RT, z - zc), np.arctan2(y - RT, z - zc)
            d = np.abs((a - a0 + np.pi) % (2 * np.pi) - np.pi)
            return smax(smax(np.abs(r - .150) - .040, (d - .42) * .15, .015), np.abs(x - .805) - .035, .012)
        solid(b, 'caliper', f, (.76, RT - .2, zc - .2), (.85, RT + .2, zc + .2), .007, .2)


def spokes(b, x):
    """Five trunks, each splitting into two arms; machined faces on dark spokes."""
    end = b.rim - .010
    for i in range(5):
        a0 = 2 * np.pi * i / 5 + .3
        for q, sp in ((-1, .33), (1, .21)):
            r = np.array([.045, .085, .115, .165, end])
            a = a0 + q * np.array([.06, .055, .09, sp * .72, sp])
            f = x + np.array([.072, .080, .086, .096, .101])
            path = np.c_[f, r * np.sin(a), r * np.cos(a)]
            bar(b, 'rim', path, [.017, .014, .013, .012, .013], [.018, .018, .016, .014, .012])
            bar(b, 'alloy', path + (.0016, 0, 0), [.0125, .0105, .0095, .0085, .0095], [.0005] * 5, .001)
    revolve(b, 'rim', [(x + .070, .030), (x + .074, .040), (x + .073, .060), (x + .062, .074), (x + .0, .076)], seg=40)


def hub(b, x):
    revolve(b, 'dark', [(x + .081, 0), (x + .081, .026), (x + .078, .031), (x + .05, .033)], seg=32)
    revolve(b, 'alloy', [(x + .101, b.rim - .012), (x + .106, b.rim - .008), (x + .106, b.rim - .001)], seg=60)
    for i in range(5):
        a = 2 * np.pi * i / 5 + .3 + np.pi / 5
        revolve(b, 'dark', [(x + .078, 0), (x + .078, .007), (x + .070, .009)], (0, .053 * np.sin(a), .053 * np.cos(a)), seg=8)


MATS = dict(paint=dict(color=(.42, .008, .012), rough=.3, coat=1), gap=dict(color=(.01, .01, .01), rough=.8), black=dict(color=(.012, .012, .013), rough=.6),
            trim=dict(color=(.02, .02, .022), rough=.45), frame=dict(color=(.008, .008, .009), rough=.12, coat=1), glass=dict(color=(.30, .33, .33), alpha=1, rough=0),
            under=dict(color=(.02, .02, .02), rough=.8), well=dict(color=(.01, .01, .01), rough=.9), mesh=dict(color=(.02, .02, .021), rough=.3, coat=1),
            lampdark=dict(color=(.10, .004, .005), rough=.12, coat=1), taillight=dict(color=(1, .03, .02), glow=1.2), drl=dict(color=(1, 1, 1), glow=2), redline=dict(color=(.8, .01, .015), rough=.3, coat=1),
            valance=dict(color=(.02, .02, .022), rough=.35, coat=.5), reflector=dict(color=(.4, .01, .01), rough=.2, coat=1), lens=dict(color=(1, 1, 1), alpha=1, rough=0),
            rim=dict(color=(.02, .02, .022), rough=.25, metal=.5, coat=1), alloy=dict(color=(.72, .72, .73), rough=.22, metal=1), tyre=dict(color=(.02, .02, .02), rough=.85),
            plate=dict(color=(.8, .8, .78), rough=.4), ink=dict(color=(.01, .01, .02), rough=.5), mirror=dict(color=(.8, .8, .8), rough=.03, metal=1), chrome=dict(color=(.8, .8, .8), rough=.12, metal=1),
            bulb=dict(color=(.8, .85, .9), rough=.05, metal=1), daylight=dict(color=(1, 1, 1), glow=2), steel=dict(color=(.6, .58, .55), rough=.2, metal=1), cabin=dict(color=(.02, .02, .021), rough=.8),
            seat=dict(color=(.035, .035, .037), rough=.8), disc=dict(color=(.55, .55, .56), rough=.4, metal=1), dark=dict(color=(.03, .03, .032), rough=.4, metal=.5), caliper=dict(color=(.55, .01, .015), rough=.3, coat=1))


if __name__ == '__main__':
    import sys
    b = Body(field, LO, HI, float(sys.argv[1]))
    skin(b)
    b.finish(dict(paint=.3, well=.04, under=.08, black=.12, trim=.12, frame=.16, glass=.14))
    extras(b)
    brakes(b)
    w = wheel(RT, .249, .235, spokes, hub, disc=.180)
    b.wheels = [(w, (.768, RT, ZF)), (w, (.764, RT, ZR))]
    if sys.argv[2].endswith('.car'):
        export(b, sys.argv[2], MATS)
    else:
        b.save(sys.argv[2], MATS)
