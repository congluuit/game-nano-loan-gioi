"""Vẽ từng mảnh atlas trên nền tối, phóng to, để soát mẩu vụn. Dùng: python dark_atlas.py <id> [scale]"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw

hero = sys.argv[1]
scale = float(sys.argv[2]) if len(sys.argv) > 2 else 1.5
root = Path(__file__).resolve().parents[2].as_posix() + '/'
base = root + f'apps/game/public/rigs/{hero}/'
atlas = json.load(open(base + 'atlas.json', encoding='utf-8'))
img = Image.open(base + atlas['meta'].get('image', 'atlas.webp')).convert('RGBA')
frames = atlas['frames']
tiles = []
for name, f in frames.items():
    r = f['frame']
    crop = img.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']))
    crop = crop.resize((int(r['w'] * scale), int(r['h'] * scale)), Image.LANCZOS)
    tiles.append((name, crop))
W = sum(t.width for _, t in tiles) + 20 * (len(tiles) + 1)
H = max(t.height for _, t in tiles) + 50
out = Image.new('RGBA', (W, H), (24, 22, 40, 255))
d = ImageDraw.Draw(out)
x = 20
for name, t in tiles:
    out.alpha_composite(t, (x, 40))
    d.text((x, 10), name, fill=(220, 220, 220, 255))
    x += t.width + 20
out.convert('RGB').save(root + f'art/work/{hero}/atlas_dark.png')
print(out.size)
