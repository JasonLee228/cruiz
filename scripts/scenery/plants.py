"""나무와 덤불 사진(plants.webp)에 잎과 가지 사이 그늘을 굽는다.
Poly Haven 원본 모델에 Blender(Cycles)로 하늘빛만 비춰 밝기를 구하고, 사진의 같은 칸에 곱한다.

    pip install bpy pillow numpy
    git show 847dc0a:public/assets/plants.webp > /tmp/plants.webp    # 그늘을 넣기 전 사진. 두 번 구우면 두 번 어두워진다
    python3 scripts/scenery/plants.py /tmp/plants.webp /tmp/work public/assets/plants.webp
    python3 scripts/small-textures.py
"""
import hashlib, json, math, os, sys
import urllib.request
import numpy as np
from PIL import Image

# 사진 칸 (src/world/plants.ts CELLS와 같다): 왼쪽, 위, 너비, 높이 / 원본 모델, 그 안의 물체
CELLS = {
    'oak': (0, 0, 384, 338, 'island_tree_01', 'island_tree_01_LOD1'),
    'wide': (0, 342, 384, 288, 'jacaranda_tree', 'jacaranda_tree_LOD1'),
    'round': (0, 634, 384, 300, 'tree_small_02', 'tree_small_02_LOD1'),
    'firA': (0, 938, 192, 516, 'fir_tree_01', 'fir_tree_01_a_LOD1'),
    'firB': (1536, 938, 192, 426, 'fir_tree_01', 'fir_tree_01_b_LOD1'),
    'firC': (0, 1458, 240, 360, 'fir_sapling_medium', 'fir_sapling_medium_a_LOD0'),
    'bushB': (1920, 1458, 144, 144, 'searsia_lucida', 'searsia_lucida_a_LOD0'),
    'bushA': (0, 1822, 240, 136, 'searsia_burchellii', 'searsia_burchellii_large_LOD0'),
    'bushC': (1920, 1822, 144, 72, 'wild_rooibos_bush', 'wild_rooibos_bush_a'),
}
VIEWS = 8
# 가장 깊은 그늘에 남기는 밝기와, 트인 잎이 원래보다 밝아지는 정도
DEEP, OPEN = 0.30, 1.10


def fetch(name, work):
    """원본 모델과 색·투명도 사진을 받는다."""
    agent = {'User-Agent': 'asset-fetch'}
    get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers=agent), timeout=120).read()
    d = json.loads(get(f'https://api.polyhaven.com/files/{name}'))['blend']['1k']['blend']
    files = {f'{name}.blend': d, **{k: v for k, v in d['include'].items() if 'alpha' in k or 'diff' in k}}
    for path, v in files.items():
        out = os.path.normpath(os.path.join(work, name, path))
        assert out.startswith(os.path.join(work, name))
        if os.path.exists(out):
            continue
        data = get(v['url'])
        assert hashlib.md5(data).hexdigest() == v['md5'], path
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, 'wb') as f:
            f.write(data)
    return os.path.join(work, name, f'{name}.blend')


def bake(blend, name, w, h, out):
    """회색으로 칠한 모델을 하늘빛 아래에서 여덟 방향으로 찍는다."""
    import bpy
    from mathutils import Vector
    bpy.ops.wm.open_mainfile(filepath=blend, use_scripts=False)
    sc = bpy.context.scene
    ob = bpy.data.objects[name]
    for o in bpy.data.objects:
        o.hide_render = o is not ob
    if ob.name not in sc.collection.objects:
        sc.collection.objects.link(ob)
    for m in {s.material for s in ob.material_slots}:
        N, L = m.node_tree.nodes, m.node_tree.links
        gray = N.new('ShaderNodeBsdfDiffuse')
        gray.inputs[0].default_value = (.5, .5, .5, 1)
        shader = gray.outputs[0]
        alpha = next((n for n in N if n.type == 'TEX_IMAGE' and n.image and 'alpha' in n.image.name), None)
        if alpha:  # 잎: 빛이 조금 비쳐 들고, 사진의 빈 곳은 뚫려 있다
            through, leaf = N.new('ShaderNodeBsdfTranslucent'), N.new('ShaderNodeMixShader')
            through.inputs[0].default_value = (.5, .5, .5, 1)
            leaf.inputs[0].default_value = .35
            L.new(shader, leaf.inputs[1])
            L.new(through.outputs[0], leaf.inputs[2])
            hole, cut = N.new('ShaderNodeBsdfTransparent'), N.new('ShaderNodeMixShader')
            L.new(alpha.outputs[0], cut.inputs[0])
            L.new(hole.outputs[0], cut.inputs[1])
            L.new(leaf.outputs[0], cut.inputs[2])
            shader = cut.outputs[0]
        L.new(shader, next(n for n in N if n.type == 'OUTPUT_MATERIAL').inputs[0])

    # 하늘은 밝고 땅에서 올라오는 빛은 1/4
    world = sc.world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    N, L = world.node_tree.nodes, world.node_tree.links
    at, xyz, ramp = N.new('ShaderNodeTexCoord'), N.new('ShaderNodeSeparateXYZ'), N.new('ShaderNodeMapRange')
    for i, v in enumerate((-.05, .2, .25, 1), 1):
        ramp.inputs[i].default_value = v
    L.new(at.outputs['Generated'], xyz.inputs[0])
    L.new(xyz.outputs[2], ramp.inputs[0])
    L.new(ramp.outputs[0], next(n for n in N if n.type == 'BACKGROUND').inputs[0])

    r = sc.render
    r.engine, r.film_transparent, r.use_compositing, r.use_persistent_data = 'CYCLES', True, False, True
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
    sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising = 'CPU', 48, False
    sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = 4, 24
    sc.view_settings.view_transform = 'Raw'

    p = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('co', p)
    M = np.array(ob.matrix_world)
    p = p.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    lo, hi = p.min(0), p.max(0)
    reach = np.hypot(*(p - (lo + hi) / 2)[:, :2].T).max() * 2
    cam = sc.camera = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type, cam.data.clip_end = 'ORTHO', 500
    cam.data.ortho_scale = max(reach, (hi[2] - lo[2]) * w / h) * max(1, h / w)
    for k in range(VIEWS):
        a = k * 2 * math.pi / VIEWS
        cam.location = Vector((lo + hi) / 2) + Vector((math.sin(a), -math.cos(a), 0)) * 100
        cam.rotation_euler = (math.pi / 2, 0, a)
        r.filepath = f'{out}_{k}.png'
        bpy.ops.render.render(write_still=True)


def soften(v, times=2):
    for _ in range(times):
        for ax in (0, 1):
            v = (np.roll(v, 1, ax) + v * 2 + np.roll(v, -1, ax)) / 4
    return v


def bounds(a):
    y, x = np.where((a > 90).any(1))[0], np.where((a > 90).any(0))[0]
    return y[0], y[-1] + 1, x[0], x[-1] + 1


def fit(img, cell):
    """구운 그림을 사진 속 나무와 같은 자리, 같은 크기로 맞춘다."""
    a, b, c, d = bounds(img[..., 3])
    e, f, g, h = bounds(cell[..., 3])
    out = np.zeros_like(cell)
    out[e:f, g:h] = np.array(Image.fromarray(img[a:b, c:d]).resize((h - g, f - e), Image.BOX))
    return out


def main(src, work, dst):
    work = os.path.abspath(work)
    atlas = np.array(Image.open(src).convert('RGBA')).astype(float)
    for kind, (x, y, w, h, model, name) in CELLS.items():
        out = os.path.join(work, name)
        if not os.path.exists(f'{out}_{VIEWS - 1}.png'):
            bake(fetch(model, work), name, w, h, out)
        cells = [atlas[y:y + h, x + k * w:x + (k + 1) * w] for k in range(VIEWS)]
        lit = [fit(np.array(Image.open(f'{out}_{k}.png')), c) for k, c in enumerate(cells)]
        solid = [(l[..., 3] > 90, c[..., 3] > 90) for l, c in zip(lit, cells)]
        match = np.mean([(a & b).sum() / (a | b).sum() for a, b in solid])
        print(f'{kind:6} 윤곽이 겹치는 정도 {match:.2f}', flush=True)
        assert match > .6, '사진과 모델의 방향이 다르다'
        bright = np.percentile(np.concatenate([l[..., 0][l[..., 3] > 200] for l in lit]), 92)
        for l, c in zip(lit, cells):
            a = l[..., 3] / 255
            cover = soften(a)
            light = np.where(cover < .03, 1, np.clip(soften(l[..., 0] * a) / np.maximum(cover, .02) / bright, 0, 1.1))
            c[..., :3] *= (DEEP + (OPEN - DEEP) * light)[..., None]
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8)).save(dst, quality=88, method=6, exact=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
