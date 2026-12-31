# Cắt sheet (nền xanh lá phẳng.txt) thành atlas VFX của tướng.
#   python art/vfx/<heroId>/build.py
# Ghi apps/game/public/vfx/<heroId>_fx.webp + <heroId>_fx.json (atlas Pixi, tên mảnh <heroId>_<tên>), các ảnh lẻ trong SINGLE
# (đầu đạn dùng trường tex của ProjectileSpec) và preview.png trên nền tối để soát. Mảnh nhận theo thứ tự đọc: hàng trên
# xuống, trong hàng trái sang phải. Giống hệt nhau ở mọi tướng Thần Ma, chỉ khác khối CẤU HÌNH.
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

# CẤU HÌNH
HERO = 'ton_ngo_khong'
NAMES = ['clone0', 'clone1', 'clone2', 'staff']
MAX_H = {'clone0': 300, 'clone1': 260, 'clone2': 300, 'staff': 60}
SINGLE = {}
# -------------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'game', 'public', 'vfx')


def key_green(img):
    """Alpha theo độ xanh trội; kẹp kênh g để khử viền xanh."""
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dom = g - np.maximum(r, b)
    alpha = np.clip(1.0 - (dom - 40.0) / 70.0, 0, 1)
    g = np.minimum(g, np.maximum(r, b))
    return np.dstack([r, g, b, alpha * 255]).astype(np.uint8)


def parts(rgba, n):
    mask = ndimage.binary_closing(rgba[..., 3] > 40, iterations=2)
    lab, _ = ndimage.label(mask)
    found = []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        area = int((lab[sl] == i).sum())
        found.append((area, i, sl))
    found.sort(reverse=True)
    big = found[:n]
    # Thứ tự đọc: gom hàng theo tâm y (lệch dưới 1/4 chiều cao ảnh là cùng hàng), trong hàng xếp theo x.
    H = rgba.shape[0]
    big.sort(key=lambda p: (p[2][0].start + p[2][0].stop) / 2)
    rows, cur = [], []
    for p in big:
        cy = (p[2][0].start + p[2][0].stop) / 2
        if cur and cy - (cur[0][2][0].start + cur[0][2][0].stop) / 2 > H / 4:
            rows.append(cur)
            cur = []
        cur.append(p)
    rows.append(cur)
    ordered = [p for row in rows for p in sorted(row, key=lambda p: p[2][1].start)]
    out = []
    for _, i, (ys, xs) in ordered:
        sub = rgba[ys, xs].copy()
        keep = ndimage.binary_dilation(lab[ys, xs] == i, iterations=2)
        sub[..., 3] = np.where(keep, sub[..., 3], 0)
        out.append(Image.fromarray(sub))
    return out


def fit(im, max_h):
    if im.height <= max_h:
        return im
    return im.resize((max(1, round(im.width * max_h / im.height)), max_h), Image.LANCZOS)


def pack(images, width=1024, pad=4):
    x = y = row = 0
    pos = []
    for im in images:
        if x + im.width + pad > width:
            x, y, row = 0, y + row + pad, 0
        pos.append((x, y))
        x += im.width + pad
        row = max(row, im.height)
    h = y + row
    sheet = Image.new('RGBA', (width, h), (0, 0, 0, 0))
    for im, p in zip(images, pos):
        sheet.paste(im, p)
    return sheet, pos


def main():
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    src = Image.open(os.path.join(HERE, 'sheet_v1.png'))
    rgba = key_green(src)
    pieces = parts(rgba, len(NAMES))
    if len(pieces) != len(NAMES):
        raise SystemExit(f'cần {len(NAMES)} mảnh, tìm được {len(pieces)}')
    pieces = [fit(p, MAX_H.get(n, 256)) for p, n in zip(pieces, NAMES)]
    sheet, pos = pack(pieces)
    os.makedirs(OUT, exist_ok=True)
    img_name = f'{HERO}_fx.webp'
    sheet.save(os.path.join(OUT, img_name), 'WEBP', quality=88, method=6)
    frames = {}
    for n, im, (x, y) in zip(NAMES, pieces, pos):
        frames[f'{HERO}_{n}'] = {
            'frame': {'x': x, 'y': y, 'w': im.width, 'h': im.height},
            'sourceSize': {'w': im.width, 'h': im.height},
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': im.width, 'h': im.height}
        }
    meta = {'image': img_name, 'size': {'w': sheet.width, 'h': sheet.height}, 'scale': 1}
    with open(os.path.join(OUT, f'{HERO}_fx.json'), 'w', encoding='utf-8') as f:
        json.dump({'frames': frames, 'meta': meta}, f, indent=1)
    for n, h in SINGLE.items():
        fit(pieces[NAMES.index(n)], h).save(os.path.join(OUT, f'{HERO}_{n}.webp'), 'WEBP', quality=90, method=6)
    bg = Image.new('RGBA', sheet.size, (22, 24, 44, 255))
    bg.alpha_composite(sheet)
    bg.convert('RGB').save(os.path.join(HERE, 'preview.png'))
    print(f'{HERO}: {len(NAMES)} mảnh, atlas {sheet.width}x{sheet.height}')


if __name__ == '__main__':
    main()
