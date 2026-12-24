"""Sports: homage to a track-bred rear-engine coupe. All numbers are metres."""
import numpy as np
from lib import *
from build import *
from kit import *

ZF, ZR, RF, RR = -1.229, 1.228, .350, .367
AF, AR = .364, .379

side = sheet([-1.95, -1.6, -1.23, -.9, -.55, -.15, .25, .6, .9, 1.22, 1.5, 1.9], [.1, .25, .4, .55, .65, .75, .85, .95], [
    [.85, .87, .88, .87, .85, .81, .75, .68],
    [.86, .878, .888, .885, .868, .832, .775, .70],
    [.87, .895, .915, .927, .920, .888, .815, .72],
    [.80, .835, .855, .872, .870, .842, .775, .69],
    [.775, .81, .835, .855, .857, .815, .722, .62],
    [.765, .80, .83, .852, .856, .812, .736, .65],
    [.765, .80, .83, .850, .848, .806, .744, .66],
    [.79, .82, .842, .856, .852, .818, .758, .68],
    [.88, .90, .918, .930, .922, .882, .805, .69],
    [.915, .935, .95, .957, .950, .918, .838, .70],
    [.90, .92, .935, .942, .935, .89, .80, .66],
    [.88, .90, .92, .93, .92, .87, .78, .64]])
tail = sheet([0, .3, .5, .6, .7, .8, .9, .97], [.15, .25, .45, .62, .70, .75, .80, .89], [
    [2.12, 2.20, 2.225, 2.215, 2.145, 2.085, 2.050, 2.105],
    [2.10, 2.175, 2.20, 2.19, 2.125, 2.065, 2.030, 2.080],
    [2.02, 2.08, 2.135, 2.14, 2.085, 2.02, 1.975, 2.005],
    [1.93, 1.98, 2.06, 2.09, 2.035, 1.965, 1.905, 1.905],
    [1.77, 1.83, 1.93, 1.985, 1.91, 1.825, 1.755, 1.70],
    [1.57, 1.63, 1.74, 1.805, 1.73, 1.645, 1.575, 1.49],
    [1.31, 1.37, 1.49, 1.56, 1.49, 1.405, 1.335, 1.24],
    [1.08, 1.14, 1.27, 1.34, 1.27, 1.185, 1.115, 1.02]])
nose = sheet([0, .3, .5, .64, .72, .8, .87, .94], [.1, .25, .4, .45, .52, .6, .75], [
    [2.105, 2.125, 2.158, 2.165, 2.155, 2.13, 2.06],
    [2.08, 2.10, 2.13, 2.137, 2.125, 2.095, 2.02],
    [2.03, 2.045, 2.07, 2.075, 2.06, 2.025, 1.95],
    [1.96, 1.975, 2.003, 2.005, 1.985, 1.945, 1.86],
    [1.90, 1.91, 1.925, 1.925, 1.905, 1.865, 1.78],
    [1.78, 1.785, 1.785, 1.782, 1.765, 1.72, 1.63],
    [1.60, 1.60, 1.59, 1.585, 1.565, 1.52, 1.42],
    [1.36, 1.36, 1.34, 1.335, 1.31, 1.26, 1.15]])
top = sheet([-2.2, -2.08, -1.95, -1.8, -1.62, -1.4, -1.2, -1.0, -.8, -.4, .2, .8, 1.2, 1.5, 1.8, 2.0, 2.15], [0, .2, .35, .5, .62, .75, .9], [
    [.43, .43, .42, .385, .33, .25, .1],
    [.545, .545, .535, .50, .45, .36, .2],
    [.63, .628, .615, .592, .556, .48, .33],
    [.692, .69, .676, .668, .652, .60, .46],
    [.752, .748, .732, .745, .755, .72, .58],
    [.797, .791, .777, .793, .806, .786, .66],
    [.826, .820, .808, .815, .826, .812, .70],
    [.850, .845, .836, .837, .846, .824, .72],
    [.862, .858, .851, .849, .851, .826, .74],
    [.87, .87, .865, .862, .858, .835, .76],
    [.89, .89, .885, .88, .874, .85, .78],
    [.92, .92, .915, .91, .90, .875, .81],
    [.95, .95, .945, .935, .915, .875, .80],
    [.94, .94, .93, .905, .870, .815, .73],
    [.868, .868, .866, .848, .81, .74, .63],
    [.862, .862, .860, .838, .785, .70, .58],
    [.890, .890, .886, .850, .775, .68, .55]])
roofline = curve([(-1.0, .73), (-.79, .845), (-.611, .943), (-.386, 1.062), (-.184, 1.170), (-.05, 1.221), (.177, 1.250), (.404, 1.241), (.858, 1.174),
                  (1.086, 1.111), (1.314, 1.045), (1.553, .974), (1.86, .874), (2.1, .79)])
glass = sheet([-.9, -.4, 0, .4, .8, 1.1, 1.4, 1.75, 2.0], [.8, .9, 1.0, 1.1, 1.2, 1.3], [
    [.735, .69, .645, .595, .53, .46],
    [.745, .70, .657, .608, .548, .48],
    [.757, .712, .668, .620, .563, .50],
    [.765, .72, .675, .625, .568, .50],
    [.752, .70, .640, .575, .50, .42],
    [.715, .65, .575, .485, .39, .29],
    [.665, .59, .50, .41, .31, .21],
    [.57, .48, .39, .30, .20, .1],
    [.50, .41, .32, .23, .13, .03]])
crease = curve([(-1.1, .565), (-.9, .593), (-.7, .608), (-.487, .625), (-.264, .643), (0, .658), (.4, .67)])
tuck = curve([(-1.3, .055), (-.9, .055), (-.7, .042), (-.45, .024), (-.2, .010), (0, 0), (3, 0)], False)
belt2 = curve([(1.4, .60), (1.51, .607), (1.631, .615), (1.86, .629), (2.07, .640), (2.25, .645)])


def body(p):
    x, y, z = np.hypot(p[..., 0], .06), p[..., 1], p[..., 2]   # rounded at 0: no fold down the middle
    s = side(z, y)
    d = crease(z) - y
    s = s - tuck(z) * step(-.002, .035, d) * (1 - step(.10, .38, d))
    s = s - .004 * step(-.35, .1, 0)
    fs = x - s
    t = tail(x, y) - .035 * step(-.002, .03, belt2(z) - y) * (1 - step(.12, .4, belt2(z) - y)) * step(1.42, 1.6, z)
    f = smax(fs, y - top(z, x), .10 + .08 * step(-1.2, -.9, z) * step(1.6, 1.0, z))
    f = smax(f, -z - nose(x, y), .05)
    f = smax(f, z - t, .05 - .035 * step(.79, .84, y))
    f = smax(f, .10 - y, .03)
    return f


def house(p):
    x, y, z = np.hypot(p[..., 0], .06), p[..., 1], p[..., 2]   # rounded at 0: no fold down the middle
    fw = step(.6, -.2, z)
    r = roofline(z - .30 * x * x * fw) - (.13 + .10 * step(.6, 1.6, z)) * x * x - .25 * x**4
    f = smax(x - glass(z, y), y - r, .07 + .05 * step(.5, 1.3, z))
    f = smax(f, .72 - y, .02)
    return smax(f, np.maximum(z - tail(x, y) + .03, -z - 1.1), .02)


def arches(f, p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    for zc, yc, r in ((ZF, RF, AF), (ZR, RR, AR)):
        # below the hub the opening runs straight down
        up = y - yc
        q = np.hypot(z - zc, np.where(up > 0, up * 1.02, up * .22)) - r
        band = .040 - q   # flat lip turned a little inwards around the opening
        f = smax(f, (x - side(z, y) + .012 + .45 * np.maximum(band, -.2)) / 1.1, .003)
        f = smax(f, smin(-q, .56 - x, .01), .008)
    return f


def field(p):
    return smin(arches(body(p), p), house(p), .03 + .12 * step(.7, 1.5, p[..., 2]))


F = forked(unit(field))
FAST = forked(field)
LO, HI = (0, .06, -2.3), (1.05, 1.34, 2.32)

# Views the panel lines are drawn in (focal length, axes, eye), solved from wheelbase and wheel size.
S = View(5.18424, [-0.0043, 0.01501, 0.99988, -0.01077, -0.99983, 0.01496, 0.99993, -0.0107, 0.00446], [-32.0601, 1.3904, -0.1198], (2160, 2700), -1)
Q = View(1.06800, [-0.75159, 0.01338, 0.65949, -0.1724, -0.96903, -0.1768, 0.6367, -0.24658, 0.73062], [-2.6602, 1.4572, -3.6172], (1920, 1080), -1)
R = View(0.93840, [0.69035, 0.00357, -0.72347, 0.19712, -0.96308, 0.18335, -0.69611, -0.26918, -0.66557], [2.5313, 1.4105, 3.1838], (1920, 1080), 1)


def grid(ox, oy, k, *pts):
    return [(ox + p[0] / k, oy + p[1] / k, *p[2:]) for p in pts]


f1 = lambda *p: grid(80, 60, 1.9, *p)
f2 = lambda *p: grid(900, 60, 1.9, *p)
r1 = lambda *p: grid(0, 60, 1.9, *p)
r2 = lambda *p: grid(860, 60, 1.9, *p)
s2 = lambda *p: grid(60, 1130, 1.8, *p)
s3 = lambda *p: grid(1050, 1130, 1.75, *p)

DLO = [(836, 1437, 0), (900, 1396), (1000, 1330), (1050, 1311), (1100, 1300), (1150, 1296), (1200, 1295), (1310, 1308), (1450, 1340), (1550, 1375),
       (1585, 1392), (1594, 1404), (1580, 1412), (1500, 1420), (1300, 1428), (1000, 1434)]


SCOOP = s3((583, 770), (600, 725), (632, 650), (665, 608), (710, 592), (755, 590), (768, 603), (765, 625), (735, 690), (680, 750), (640, 782), (600, 787))


def skin(b):
    up = lambda x, y, z: y > .7
    pt = lambda x, y, z: np.stack([x, y, z], -1)
    for zc, yc, r in ((ZF, RF, AF), (ZR, RR, AR)):
        ring = lambda p, o: np.hypot(p[:, 2] - zc, np.where(p[:, 1] > yc, (p[:, 1] - yc) * 1.02, (p[:, 1] - yc) * .22)) - r - o
        by = lambda x, y, z: (np.abs(z - zc) < .5) & (x > .6)
        b.crease('lip', lambda p: ring(p, .013), by)
        b.crease('arch', lambda p: ring(p, 0), by)
    b.crease('belt', lambda p: belt2(p[:, 2]) - p[:, 1], lambda x, y, z: z > 1.5)
    b.crease('belt+', lambda p: belt2(p[:, 2]) - p[:, 1] - .03, lambda x, y, z: z > 1.5)
    b.crease('tuck+', lambda p: crease(p[:, 2]) - p[:, 1] - .035, lambda x, y, z: (z > -1.0) & (z < -.05) & (x > .5) & (y > .3))
    b.crease('tuck', lambda p: crease(p[:, 2]) - p[:, 1], lambda x, y, z: (z > -1.0) & (z < -.05) & (x > .5) & (y > .3))
    b.crease('duck', lambda p: top(p[:, 2], p[:, 0]) - .004 - p[:, 1], lambda x, y, z: (z > 1.95) & (y > .78))
    b.crease('house', lambda p: house(p) - body(p), lambda x, y, z: (y > .7) & (z < .9))
    on_house = lambda x, y, z: (y > .7) & ((house(pt(x, y, z)) < body(pt(x, y, z))) | (z > .9))
    b.cut('under', lambda p: p[:, 1] - .162 - .03 * step(1.4, 1.7, p[:, 2]))
    b.cut('well', lambda p: np.where(np.abs(p[:, 2] - ZF) < .7, p[:, 0] - np.minimum(side(p[:, 2], p[:, 1]) - .03, .86), 1), near=lambda x, y, z: (np.hypot(z - ZF, np.where(y > RF, y - RF, (y - RF) * .22)) < AF + .012))
    b.cut('well', lambda p: np.where(np.abs(p[:, 2] - ZR) < .7, p[:, 0] - np.minimum(side(p[:, 2], p[:, 1]) - .03, .89), 1), near=lambda x, y, z: (np.hypot(z - ZR, np.where(y > RR, y - RR, (y - RR) * .22)) < AR + .012))
    # glass
    b.region('frame', S, DLO, on_house)
    b.region('glass', S, DLO, up, on=['frame'], grow=-.016)
    b.region('frame', S, [(1322, 1290, 0), (1336, 1290, 0), (1304, 1440, 0), (1288, 1440, 0)], up, on=['glass'], smooth=False)
    WS = f2((637, 612, 0), (660, 560), (760, 330), (793, 248), (788, 228), (760, 216), (600, 195), (400, 178), (190, 168), (0, 172)) + [(700, 200), (640, 300)] + f2((-250, 505), (0, 562), (200, 590), (330, 603), (450, 612), (560, 613))
    b.region('frame', Q, WS, lambda x, y, z: on_house(x, y, z) & (z < .2))
    b.region('glass', Q, WS, lambda x, y, z: on_house(x, y, z) & (z < .2), on=['frame'], grow=-.022)
    RW = r2((100, 178), (150, 188), (225, 205), (240, 220), (225, 245), (100, 305)) + r1((1550, 540), (1400, 620), (1232, 690), (1180, 712), (1100, 718), (950, 705), (800, 680), (680, 640), (610, 590)) + [(290, 300), (600, 140), (820, 150)]
    back = lambda x, y, z: (z > .6) & (y > .7)
    b.region('frame', R, RW, back)
    b.region('glass', R, RW, lambda x, y, z: (z > .6) & (y > .7) & (z < 1.47), on=['frame'], grow=-.018)
    b.region('grille', R, RW, lambda x, y, z: z > 1.47, on=['frame'], grow=-.018)
    # lamps
    HEAD = f1((1100, 1125), (1110, 1080), (1150, 1010), (1220, 930), (1300, 870), (1380, 832), (1450, 820), (1510, 828), (1550, 862), (1556, 905), (1535, 960),
              (1490, 1020), (1420, 1085), (1340, 1140), (1260, 1182), (1180, 1198), (1125, 1180))
    b.region('frame', Q, HEAD, lambda x, y, z: z < -1.3)
    b.region('head', Q, HEAD, lambda x, y, z: z < -1.3, on=['frame'], grow=-.011)
    tail_ = lambda x, y, z: (z > 1.4) & (y > .5)
    b.region('lampdark', R, r1((340, 690), (420, 742), (480, 780), (600, 825), (760, 870), (950, 912), (1100, 925), (1300, 930), (1470, 926), (1715, 913, 0), (1690, 950), (1640, 1000), (1580, 1025), (1450, 1042),
                               (1300, 1053), (1150, 1058), (1000, 1050), (900, 1035), (855, 1015), (850, 985), (885, 972), (700, 932), (560, 885), (400, 808), (340, 750)), tail_)
    b.region('taillight', R, r1((340, 690), (420, 745), (480, 780), (600, 825), (760, 870), (950, 912), (1100, 925), (1300, 930), (1470, 927, 0), (1440, 940), (1380, 955), (1200, 960), (1000, 950), (800, 910),
                                (650, 862), (500, 805), (420, 775), (340, 735)), tail_, on=['lampdark'])
    b.region('chrome', R, r1((862, 996), (1000, 1026), (1150, 1035), (1300, 1031), (1440, 1018), (1500, 985), (1552, 938), (1566, 940), (1512, 995), (1452, 1031), (1300, 1046), (1150, 1050), (1000, 1041), (866, 1012)), tail_, on=['lampdark'])
    # openings
    b.region('frame', S, SCOOP, grow=.009)
    b.region('scoop', S, SCOOP, on=['frame'])
    b.region('nostril', Q, f1((672, 937, 0), (760, 860), (900, 770), (1130, 683, 0), (1137, 705), (1115, 735), (1118, 755), (1150, 803, 0), (1225, 828, 0), (960, 958, 0), (890, 990), (850, 988), (760, 965)), lambda x, y, z: x > .03)
    b.region('louvre', Q, f2((240, 765), (260, 745), (340, 712), (400, 693), (432, 700), (425, 715), (470, 805), (560, 850), (625, 915, 0), (550, 875), (490, 860), (420, 868), (350, 895), (300, 918), (280, 910), (260, 850)))
    b.region('intake', Q, f1((-120, 1180), (0, 1245), (100, 1305), (200, 1365), (300, 1410), (400, 1448), (520, 1480), (640, 1492), (1000, 1497), (1030, 1510), (1080, 1590), (1130, 1700), (1172, 1795, 0), (1200, 2300, 0), (-120, 2300, 0)),
             lambda x, y, z: z < -1.5, on=['paint', 'under'])
    b.region('mouth', FRONT, [(-.3, .335), (.30, .335), (.385, .315), (.43, .19), (.40, .172), (-.3, .172)], lambda x, y, z: z < -1.5, on=['intake'], soft=4)
    b.region('mouth', FRONT, [(.475, .30), (.60, .315), (.655, .185), (.505, .185)], lambda x, y, z: z < -1.5, on=['intake'], soft=4)
    b.region('drl', Q, f1((655, 1480), (672, 1452), (900, 1452), (960, 1458), (1000, 1475), (990, 1486), (700, 1488)), lambda x, y, z: z < -1.6, on=['paint', 'intake'])
    b.region('valance', R, r1((-200, 860), (240, 965), (310, 1030), (400, 1080), (550, 1160), (700, 1230), (850, 1275), (1000, 1297), (1100, 1310), (1230, 1318), (1270, 1335), (1310, 1370), (1350, 1450), (1400, 1540),
                             (1440, 1605), (1460, 1618, 0), (1620, 1605, 0), (1620, 2300, 0), (-200, 2300, 0)), lambda x, y, z: z > 1.5, on=['paint', 'under'])
    b.region('mouth', REAR, [(.30, .455), (.60, .455), (.625, .405), (.62, .385), (.30, .385)], lambda x, y, z: z > 1.5, on=['valance'], soft=4)
    b.region('reflector', R, r1((900, 1430, 0), (1000, 1447), (1150, 1452), (1290, 1452), (1330, 1465), (1362, 1480, 0), (1200, 1495), (1000, 1497), (930, 1475)), lambda x, y, z: z > 1.5, on=['valance'])
    low = lambda x, y, z: y < .62
    b.region('blade', S, [(366, 1589), (303, 1597), (285, 1650), (268, 1742, 0), (350, 1780, 0), (420, 1600, 0)], low, soft=4)
    b.region('blade', S, [(655, 1552, 0), (690, 1562), (712, 1586), (733, 1605), (754, 1674), (771, 1760, 0), (650, 1770, 0), (630, 1600, 0)], low, soft=4)
    b.region('blade', S, [(1740, 1562, 0), (1770, 1587), (1819, 1586), (1841, 1621), (1873, 1721), (1880, 1770, 0), (1760, 1770, 0)], low, soft=4)
    # shut lines
    b.seam(S, [(798, 1438), (775, 1462), (757, 1500), (751, 1546), (752, 1600), (757, 1700), (764, 1711), (900, 1712), (1050, 1711), (1130, 1704), (1200, 1685), (1260, 1645), (1300, 1580), (1322, 1520), (1326, 1490), (1318, 1460), (1302, 1430)])
    b.seam(Q, f1((560, 1206), (640, 1217), (700, 1190), (800, 1130), (900, 1067), (1000, 1010)), near=lambda x, y, z: z < -1.5)
    b.seam(Q, f1((300, 1155), (400, 1185), (500, 1205), (640, 1217), (690, 1212), (800, 1230), (900, 1245), (1000, 1250), (1100, 1253), (1200, 1253), (1300, 1245), (1450, 1222), (1600, 1190), (1700, 1165)), near=lambda x, y, z: z < -1.4)
    b.seam(R, r1((1700, 914)) + r2((90, 912), (300, 908), (462, 905)), near=lambda x, y, z: z > 1.3)
    b.seam(R, r1((1232, 690), (1300, 730), (1345, 790), (1365, 850), (1368, 925)), near=lambda x, y, z: z > 1.4)
    b.sink('scoop', .07, 'black', 'trim')
    b.sink('nostril', .07, 'black', 'trim')
    b.sink('louvre', .03, 'black', 'trim')
    b.sink('head', .055, 'black', 'trim', 'lens')
    b.sink('intake', .012, 'trim', 'trim')
    b.sink('mouth', .10, 'grille', 'trim')
    b.sink('glass', .003, 'glass', 'black')
    b.sink('blade', -.013, 'blade', 'trim')
    b.sink('lampdark', .006, 'lampdark', 'black')


def extras(b):
    """Everything bolted on to the shell."""
    ax = np.abs
    # front splitter, following the nose
    def split_(x, y, z):
        d = np.maximum(-z - nose(x, np.full_like(x, .1)) - .045 * step(.95, .55, x), z + 1.60)
        return smax(smax(d, np.abs(y - .108 - .02 * step(.75, .95, x)) - .008, .008), x - .905, .01)
    solid(b, 'trim', split_, (0, .09, -2.24), (.93, .14, -1.5), .008, .2)
    # side skirt with a turned-up blade at the rear
    solid(b, 'trim', lambda x, y, z: smax(box(x, y, z, (.78 + .03 * step(-.2, .8, z), .135, .06), (.055, .022, .76), .012), .0 * x - 1, .01), (.68, .1, -.75), (.9, .18, .86), .009, .15)
    solid(b, 'trim', lambda x, y, z: smax(box(x, y, z, (.852, .165 + .02 * step(.4, .82, z), .58), (.007, .035, .24), .006), y * 0 - 1, .01), (.83, .1, .3), (.88, .23, .85), .006, .15)
    # big wing on swan necks
    EP = rounded([(1.81, 1.255), (1.94, 1.281), (2.194, 1.305), (2.215, 1.293), (2.212, 1.246), (2.177, 1.216), (2.018, 1.131), (1.968, 1.12), (1.834, 1.111), (1.751, 1.116, 0)])
    solid(b, 'wing', lambda x, y, z: plate(x, z, y, EP, .835, .007, .008), (.82, 1.10, 1.74), (.85, 1.32, 2.23), .005, .15)
    xs = [0, .2, .4, .55, .7, .834]
    wing(b, 'wing', xs, lambda x: (1.775, 1.168 - .022 * step(.35, .8, x), .235, .17))
    wing(b, 'wing', xs, lambda x: (1.990, 1.212 - .022 * step(.35, .8, x), .212, .40), thick=.10)
    NECK = rounded([(1.565, .95, 0), (1.625, .94, 0), (1.70, 1.09), (1.752, 1.180), (1.800, 1.222), (1.87, 1.232), (1.98, 1.222, 0), (1.99, 1.245, 0), (1.90, 1.272), (1.80, 1.268), (1.72, 1.235), (1.655, 1.16), (1.61, 1.06)])
    solid(b, 'wing', lambda x, y, z: plate(x, z, y, NECK, .345, .012, .006), (.325, .92, 1.54), (.365, 1.30, 2.02), .005, .15)
    PROP = rounded([(1.73, .90, 0), (1.835, .87, 0), (1.808, 1.02), (1.80, 1.16, 0), (1.755, 1.16, 0), (1.75, 1.04)])
    solid(b, 'wing', lambda x, y, z: plate(x, z, y, PROP, .345, .010, .006), (.33, .85, 1.7), (.36, 1.18, 1.86), .005, .15)
    # roof fins
    FIN = rounded([(.30, 1.20, 0), (.384, 1.234), (.45, 1.247), (.60, 1.238), (.843, 1.200), (.855, 1.187), (.855, 1.13, 0)])
    solid(b, 'wing', lambda x, y, z: plate(x, z, y, FIN, .365, .006, .005), (.35, 1.12, .28), (.38, 1.26, .87), .005, .15)
    # mirrors: painted cap, dark foot and glass
    pod = lambda x, y, z: ellipsoid(x, y - .10 * (x - .93), z, (.925, .912, -.325), (.118, .068, .112), 2.6)
    back = lambda x, z: z + .272 - .12 * (x - .93)
    cap = lambda x, y, z: smax(pod(x, y, z), back(x, z), .012)
    solid(b, 'paint', lambda x, y, z: smax(cap(x, y, z), .868 - y + .1 * (x - .93), .008), (.80, .84, -.45), (1.05, 1.0, -.2), .006, .22)
    solid(b, 'trim', lambda x, y, z: smin(smax(cap(x, y, z) + .002, y - .868 - .1 * (x - .93), .006), capsule(x, y, z, (.70, .80, -.415), (.87, .872, -.35), .021), .02), (.66, .76, -.46), (1.05, .9, -.2), .006, .22)
    solid(b, 'mirror', lambda x, y, z: smax(pod(x, y, z) + .016, np.abs(back(x, z) + .004) - .008, .002), (.80, .84, -.31), (1.05, 1.0, -.24), .005, .3)
    # door pulls
    h0, h1 = np.array((.836, .683, .262)), np.array((.829, .704, .478))
    solid(b, 'paint', lambda x, y, z: ellipsoid(x - (.836 - .032 * (z - .262)), y - .683 - .097 * (z - .262), z, (0, 0, .37), (.017, .017, .122), 2.6), (.79, .65, .23), (.87, .74, .51), .005, .3)
    # lamp insides: one projector and four light bars around it, deep in the bowl
    c = np.array((.668, .676, -1.690))
    solid(b, 'chrome', lambda x, y, z: smax(np.abs(np.hypot(x - c[0], y - c[1]) - .040) - .004, np.abs(z - c[2]) - .02, .004), c - (.06, .06, .03), c + (.06, .06, .03), .004, .2)
    solid(b, 'bulb', lambda x, y, z: ellipsoid(x, y, z, c + (0, 0, .008), (.037, .037, .024)), c - (.05, .05, .03), c + (.05, .05, .04), .006, .3)
    for dx, dy, dz in ((-.062, .032, .045), (.045, .058, .062), (-.062, -.052, -.035), (.040, -.050, -.012)):
        q = c + (dx, dy, dz)
        solid(b, 'daylight', lambda x, y, z: box(x, y, z, q, (.019, .0045, .012), .004), q - .03, q + .03, .004, .25)
    # stripe with the name, plates, badge
    from shapely.geometry import Polygon
    word = lettering('CRUIZ', .125, .28, .012)
    from shapely.affinity import translate, scale
    word = scale(word, 1.32, 1, origin=(0, 0))
    word = translate(word, -.30, .2515)
    bar = Polygon([(-.625, .270), (.70, .270), (.715, .358), (-.645, .358)])
    sticker(b, body, 'stripe', size=.06, shape= bar.difference(word.convex_hull.buffer(.026)).union(word).simplify(.0012), mirror_of=.07)
    number_plate(b, (0, .43, 2.236), (1, 0, 0), (0, 1, 0))
    solid(b, 'chrome', lambda x, y, z: ellipsoid(x, y - .52 * 0, z, (0, .604, -2.02), (.026, .016, .03)), (0, .57, -2.06), (.03, .64, -1.98), .004, .3)
    # twin centre pipes and diffuser blades
    revolve(b, 'steel', [(0, .040), (.10, .043), (.10, .039), (.0, .036)], seg=28)
    m, p, t, n, _ = b.parts.pop()
    q = np.c_[p[:, 2], p[:, 1], p[:, 0]]
    b.add(m, q + (.062, .262, 2.135), t[:, ::-1], np.c_[n[:, 2], n[:, 1], n[:, 0]])
    DZ = {.22: .04, .38: 0.0, .54: -.08}
    for x0 in DZ:
        solid(b, 'trim', lambda x, y, z: plate(x, z - DZ[x0], y, [(1.75, .115), (2.05, .105), (2.10, .16), (2.06, .22), (1.9, .22)], x0, .005, .004), (x0 - .02, .08, 1.65), (x0 + .02, .26, 2.18), .006, .15)
    # engine lid slats
    for i in range(6):
        z0 = 1.50 + i * .052
        solid(b, 'wing', lambda x, y, z: smax(box(x, y - roofline(z0) + .15 * x * x, z, (0, -.012, z0), (.31 + .015 * i, .004, .015), .003), 0 * x - 1, .01), (0, .80, z0 - .03), (.45, 1.02, z0 + .03), .006, .2)
    # intake blades
    for y0 in (.212, .252, .292):
        wing(b, 'wing', [0, .1, .2, .3, .37, .42], lambda x: (.030 - nose(np.array([x]), np.array([y0]))[0], y0, .045, .12), thick=.18, camber=.03)
    # wipers
    for a, c in (((.05, .868, -.905), (.50, .905, -.70)),):
        solid(b, 'trim', lambda x, y, z: capsule(x, y, z, a, c, .007), (0, .84, -.93), (.52, .93, -.66), .005, .2)
    # cabin
    solid(b, 'cabin', lambda x, y, z: smax(smin(smax(box(x, y, z, (0, .42, .25), (.72, .34, 1.0), .05), -box(x, y, z, (0, .75, .15), (.66, .40, .85), .06), .04), box(x, y, z, (0, .60, 1.05), (.62, .24, .22), .08), .05), 0 * x - 1, .01), (0, .05, -.8), (.75, .88, 1.3), .025, .12)
    solid(b, 'cabin', lambda x, y, z: smax(ellipsoid(x, y, z, (0, .70, -.52), (.70, .155, .27), 3), 0 * x - 1, .01), (0, .5, -.85), (.72, .88, -.2), .02, .15)
    seat(b, .36, .18, .42)
    solid(b, 'cabin', lambda x, y, z: smax(np.abs(np.hypot(np.hypot(x + .36, (y - .74) * .94 + (z + .16) * .34) - .175, (z + .16) * .94 - (y - .74) * .34) ) - .016, 0 * x - 1, .001), (-.58, .52, -.3), (-.14, .95, 0), .009, .2, mirror=False)
    for u in (-1, 1):
        solid(b, 'cabin', lambda x, y, z: capsule(x, y, z, (-.36 - .16 * u, .75, -.16), (-.36, .72, -.19), .012), (-.55, .68, -.22), (-.17, .78, -.12), .008, .2, mirror=False)
    # roll hoop behind the seats
    solid(b, 'cabin', lambda x, y, z: smin(capsule(x, y, z, (0, 1.12, .60), (.42, 1.09, .60), .02), capsule(x, y, z, (.42, 1.09, .60), (.60, .5, .60), .02), .02), (0, .45, .56), (.64, 1.16, .64), .012, .15)


def brakes(b):
    for zc, yc, a0 in ((ZF, RF, 0.25), (ZR, RR, np.pi - .25)):
        def f(x, y, z):
            r, a = np.hypot(y - yc, z - zc), np.arctan2(y - yc, z - zc)
            d = np.abs((a - a0 + np.pi) % (2 * np.pi) - np.pi)
            return smax(smax(np.abs(r - .165) - .045, (d - .42) * .16, .015), np.abs(x - .855) - .035, .012)
        solid(b, 'caliper', f, (.81, yc - .22, zc - .22), (.90, yc + .22, zc + .22), .007, .2)


def spokes(b, x):
    """Ten slim forked spokes, dished towards the hub."""
    end = b.rim - .008
    for i in range(10):
        a0 = 2 * np.pi * (i + .5) / 10
        for q in (-1, 1):
            r = np.array([.040, .075, .110, .145, .19, .235, end])
            a = a0 + q * np.array([.05, .030, .024, .055, .098, .128, .138])
            f = x + np.array([.046, .046, .050, .058, .074, .092, .100])
            bar(b, 'rim', np.c_[f, r * np.sin(a), r * np.cos(a)], [.0085, .0075, .0065, .006, .0055, .0055, .0065], [.013] * 5 + [.012, .010])
    revolve(b, 'rim', [(x + .046, .030), (x + .050, .040), (x + .049, .062), (x + .040, .072), (x + .0, .072)], seg=40)


def hub(b, x):
    revolve(b, 'dark', [(x + .056, 0), (x + .056, .020), (x + .062, .022), (x + .062, .036), (x + .054, .041), (x + .02, .041)], seg=32)


MATS = dict(paint=dict(color=(.78, .78, .77), rough=.3, coat=1), gap=dict(color=(.01, .01, .01), rough=.8), black=dict(color=(.012, .012, .013), rough=.6),
            trim=dict(color=(.02, .02, .022), rough=.45), frame=dict(color=(.008, .008, .009), rough=.12, coat=1), glass=dict(color=(.30, .33, .33), alpha=1, rough=0),
            under=dict(color=(.02, .02, .02), rough=.8), well=dict(color=(.01, .01, .01), rough=.9), grille=dict(color=(.015, .015, .016), rough=.5),
            mouth=dict(color=(.01, .01, .01), rough=.6),
            lampdark=dict(color=(.015, .012, .012), rough=.15, coat=1), taillight=dict(color=(1, .03, .02), glow=1.2), drl=dict(color=(1, 1, 1), glow=2),
            valance=dict(color=(.03, .03, .032), rough=.4), reflector=dict(color=(.4, .01, .01), rough=.2, coat=1), blade=dict(color=(.02, .02, .022), rough=.4),
            lens=dict(color=(1, 1, 1), alpha=1, rough=0), rim=dict(color=(.45, .01, .015), rough=.3, metal=.6, coat=1), tyre=dict(color=(.02, .02, .02), rough=.85),
            stripe=dict(color=(.55, .01, .015), rough=.3, coat=1), plate=dict(color=(.8, .8, .78), rough=.4), ink=dict(color=(.01, .01, .02), rough=.5),
            wing=dict(color=(.022, .022, .024), rough=.32, coat=.6), mirror=dict(color=(.8, .8, .8), rough=.03, metal=1), chrome=dict(color=(.8, .8, .8), rough=.12, metal=1),
            bulb=dict(color=(.8, .85, .9), rough=.05, metal=1), daylight=dict(color=(1, 1, 1), glow=2), steel=dict(color=(.6, .58, .55), rough=.2, metal=1), cabin=dict(color=(.02, .02, .021), rough=.8),
            seat=dict(color=(.035, .035, .037), rough=.8), disc=dict(color=(.55, .55, .56), rough=.4, metal=1), dark=dict(color=(.03, .03, .032), rough=.4, metal=.5), caliper=dict(color=(.75, .45, .02), rough=.3, coat=1))


def stretch(p):
    """The body above was measured with too long a lens: open it up towards the centre line to the true length and width."""
    k = 1 - np.minimum(np.hypot(p[:, 0], .06), 1)
    return np.c_[p[:, 0] * 1.03, .13 + (p[:, 1] - .13) * (1 + .030 * k), .85 + (p[:, 2] - .85) * (1 + .0317 * k)]


if __name__ == '__main__':
    import sys
    b = Body(field, LO, HI, float(sys.argv[1]))
    skin(b)
    b.finish(dict(well=.04, under=.08, black=.12, trim=.12, frame=.16, glass=.14))
    extras(b)
    b.parts = bend(b.parts, stretch)
    brakes(b)
    WF = wheel(RF, .272, .262, spokes, hub, disc=.204)
    WR = wheel(RR, .286, .300, spokes, hub, disc=.195)
    b.wheels = [(WF, (.795, RF, ZF)), (WR, (.812, RR, ZR))]
    if sys.argv[2].endswith('.car'):
        export(b, sys.argv[2], MATS)
    else:
        b.save(sys.argv[2], MATS)
