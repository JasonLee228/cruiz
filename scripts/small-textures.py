"""배경 사진을 가로세로 절반으로 줄여 public/assets/small에 담는다. 첫 화면은 이것으로 먼저 띄운다 (src/world/textures.ts).
사진을 바꾸면 다시 돌린다: pip install pillow && python3 scripts/small-textures.py"""
from pathlib import Path
from PIL import Image

src = Path(__file__).parent.parent / 'public/assets'
(src / 'small').mkdir(exist_ok=True)
for f in src.glob('*.webp'):
    im = Image.open(f)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(src / 'small' / f.name, quality=72, alpha_quality=70, method=6)
