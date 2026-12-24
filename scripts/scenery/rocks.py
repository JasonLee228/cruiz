"""바위(rocks.bin)의 틈마다 하늘빛이 덜 드는 정도를 Blender(Cycles)로 구워 파일 끝에 붙인다. 꼭짓점마다 1바이트.

    pip install bpy numpy
    python3 scripts/scenery/rocks.py public/assets/rocks.bin
"""
import sys
import bpy
import numpy as np

# src/world/rocks.ts LAYOUT과 같다: 시작, 꼭짓점 수, 인덱스 수, 최솟값, 크기 / 땅에 묻히는 높이
LAYOUT = {
    'cliffWide': (0, 3703, 13497, (-9.667, -.16, -4.302), 20.2133, 1.15),
    'cliffTall': (75140, 2543, 12000, (-5.022, -.161, -3.644), 10.4812, 1.15),
    'cliffRound': (132204, 2159, 8988, (-3.862, -.407, -3.611), 8.2629, 1.15),
    'boulderA': (178252, 421, 2100, (-1.327, -.014, -1.013), 2.5042, 0),
    'boulderB': (187928, 650, 1500, (-1.148, -.05, -.522), 2.4565, 0),
}
BURIED = .4  # 땅에 묻힌 꼭짓점. 까맣게 두면 땅과 닿는 자리가 검은 띠로 보인다
pad = lambda n: -(-n // 4) * 4


def bake(p, faces, ground):
    # 사진 이음매에서 갈라진 꼭짓점을 합쳐야 그늘에 선이 생기지 않는다
    at, back = np.unique(np.round(p, 4), axis=0, return_inverse=True)
    back = back.ravel()
    f = back[faces]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    mesh = bpy.data.meshes.new('rock')
    mesh.from_pydata(np.c_[at[:, 0], -at[:, 2], at[:, 1]].tolist(), [], f.tolist())
    mesh.shade_smooth()
    rock = bpy.data.objects.new('rock', mesh)
    bpy.context.collection.objects.link(rock)
    mesh.color_attributes.active_color = mesh.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, ground))
    plane = bpy.context.object
    bpy.ops.object.select_all(action='DESELECT')
    rock.select_set(True)
    bpy.context.view_layer.objects.active = rock
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    c = np.zeros(len(at) * 4, np.float32)
    mesh.color_attributes['ao'].data.foreach_get('color', c)
    for o in (rock, plane):
        bpy.data.objects.remove(o)
    ao = np.where(at[:, 1] < ground + .02, BURIED, c[::4])
    return np.clip(ao[back] * 255, 0, 255).astype(np.uint8)


def main(path):
    data = open(path, 'rb').read()
    start, v, i = LAYOUT['boulderB'][:3]
    data = data[:start + pad(v * 6) + pad(v * 3) + pad(v * 4) + pad(i * 2)]  # 전에 붙인 그늘은 버린다
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.device, sc.cycles.samples = 'CYCLES', 'CPU', 256
    sc.world = bpy.data.worlds.new('sky')
    sc.world.light_settings.distance = 4
    out = data
    for name, (o, v, i, lo, size, ground) in LAYOUT.items():
        p = np.frombuffer(data, '<u2', v * 3, o).reshape(-1, 3) / 65535 * size + np.array(lo)
        faces = np.frombuffer(data, '<u2', i, o + pad(v * 6) + pad(v * 3) + pad(v * 4)).reshape(-1, 3).astype(int)
        ao = bake(p, faces, ground)
        print(name, '밝기 중간값', round(float(np.median(ao)) / 255, 2))
        out += ao.tobytes()
    open(path, 'wb').write(out)


if __name__ == '__main__':
    main(*sys.argv[1:])
