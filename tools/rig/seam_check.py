"""Soát đường nối khi vung tay (sau lô 5): vẽ các tư thế tay sau, tay trước, gập khuỷu ở cỡ lớn trên nền tối.

  python tools/rig/seam_check.py <id> [<id> ...]            ghi art/work/<id>/seams.png (một hàng mỗi tướng)
  python tools/rig/seam_check.py <id> --piece "<tư thế>"    ghi art/work/<id>/seam_pieces.png: tư thế đó, mỗi ô chỉ một mảnh
                                                             rõ (các mảnh khác mờ), để biết mẩu lạ thuộc mảnh nào
  --rigs <thư mục>                                           đọc rig từ thư mục khác (bản sao lưu để so trước, sau)

Đọc rig đã xuất ở apps/game/public/rigs/<id>, không dựng lại. Thấy vệt da, mẩu áo, khe ở vai, khúc bao tay rời ở khuỷu thì
phóng to vai và khuỷu trong ảnh này trước khi báo xong.
"""
import importlib.util
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
spec = importlib.util.spec_from_file_location('build_rig', HERE / 'build_rig.py')
br = importlib.util.module_from_spec(spec)
spec.loader.exec_module(br)

POSES = {
    'nghi': {},
    'tay sau ra truoc': {'backArm': -70, 'backFore': -10},
    'tay sau gap 90': {'backArm': -30, 'backFore': -90},
    'tay sau gap 130': {'backArm': -20, 'backFore': -130},
    'tay sau ra sau': {'backArm': 50, 'backFore': -20},
    'tay sau gio cao': {'backArm': -150, 'backFore': -20},
    'tay truoc gap': {'frontArm': -20, 'frontFore': -70, 'aim': 0},
    'tay truoc gio cao': {'frontArm': -140, 'aim': -95},
}
SCALE = 1.4


def load(base, hero):
    base = Path(base) / hero
    rig = json.loads((base / 'rig.json').read_text(encoding='utf-8'))
    sheet = json.loads((base / rig.get('atlas', 'atlas.json')).read_text(encoding='utf-8'))
    atlas = Image.open(base / sheet['meta']['image']).convert('RGBA')
    images = {}
    for b in rig['bones']:
        f = b.get('frame')
        if f:
            r = sheet['frames'][f]['frame']
            images[b['name']] = atlas.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']))
    return rig, images


def render(rig, images, name):
    H = rig['height']
    posed, _ = br.pose_rig(rig, images, POSES[name])
    # Tay trước ra đòn được kênh front đưa lên trên cùng, như runtime.
    if name.startswith('tay truoc') and posed.get('draw'):
        arm = [n for n in posed['draw'] if n in ('frontArm', 'frontFore', 'weapon')]
        posed['draw'] = [n for n in posed['draw'] if n not in arm] + arm
    size = (int(H * 1.25 * SCALE), int(H * 0.8 * SCALE))
    return posed, size, (H * 0.62 * SCALE, H * 1.05 * SCALE)


def row(base, hero):
    rig, images = load(base, hero)
    tiles = []
    for name in POSES:
        posed, size, origin = render(rig, images, name)
        im = br.render_rig(posed, images, size, origin, SCALE, (40, 32, 74, 255))
        ImageDraw.Draw(im).text((6, 6), f'{hero} {name}', fill=(255, 255, 255, 255))
        tiles.append(im)
    w, h = tiles[0].size
    out = Image.new('RGB', (w * len(tiles), h), (24, 18, 48))
    for i, t in enumerate(tiles):
        out.paste(t.convert('RGB'), (i * w, 0))
    return out


def pieces(base, hero, name):
    rig, images = load(base, hero)
    posed, size, origin = render(rig, images, name)
    tiles = []
    for n in [b['name'] for b in rig['bones'] if b.get('frame')]:
        imgs = {}
        for k, im in images.items():
            if k == n:
                imgs[k] = im
            else:
                faded = im.copy()
                faded.putalpha(faded.getchannel('A').point(lambda v: v // 5))
                imgs[k] = faded
        t = br.render_rig(posed, imgs, size, origin, SCALE, (40, 32, 74, 255))
        ImageDraw.Draw(t).text((6, 6), n, fill=(255, 255, 255, 255))
        tiles.append(t.convert('RGB'))
    w, h = tiles[0].size
    cols = 5
    out = Image.new('RGB', (w * cols, h * ((len(tiles) + cols - 1) // cols)), (24, 18, 48))
    for i, t in enumerate(tiles):
        out.paste(t, ((i % cols) * w, (i // cols) * h))
    return out


def main(argv):
    base = ROOT / 'apps/game/public/rigs'
    if '--rigs' in argv:
        i = argv.index('--rigs')
        base = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    if '--piece' in argv:
        i = argv.index('--piece')
        name = argv[i + 1]
        hero = [a for a in argv[:i] + argv[i + 2:]][0]
        dst = ROOT / 'art/work' / hero / 'seam_pieces.png'
        dst.parent.mkdir(parents=True, exist_ok=True)
        pieces(base, hero, name).save(dst)
        print(dst)
        return
    for hero in argv:
        dst = ROOT / 'art/work' / hero / 'seams.png'
        dst.parent.mkdir(parents=True, exist_ok=True)
        row(base, hero).save(dst)
        print(dst)


if __name__ == '__main__':
    main(sys.argv[1:])
