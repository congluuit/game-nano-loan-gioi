"""Đóng atlas VFX riêng của trang phục lu_bo_chu_re, cùng mã hóa với atlas v2.

Đầu vào: sheet_*_v1.png, đơn sắc trắng
xám trên nền đen, lưới 3 x 2 ô vuông:
  hàng trên: 3 khung của một vật lật theo thời gian (cùng chỗ trong ô): cắt chung một hộp, chuẩn hóa cường độ chung;
  hàng dưới: 3 mảnh rời. Mảnh có trong SPLIT còn được tách thêm từng mẩu (thành phần liên thông lớn nhất) thành mảnh nhỏ;
  mảnh trong fills lấp kín hình (giấy sáng chữ tối).
Đầu ra apps/game/public/vfx/skins/<skinId>/atlas.webp (R cường độ, G hình), atlas.json {size, frames, meta}; preview.png cạnh
script. Atlas riêng của skin, không đụng atlas v2 dùng chung; custom/skins/<skinId>.ts xin V2Fx ghi vào lưới chung (v2With).
Chạy: python art/vfx/skins/lu_bo_chu_re/build.py (numpy, scipy, Pillow). Kết quả tất định.
gia_cat_luong_ong_do/build.py dùng lại hàm build() ở đây với bảng của nó.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'vfx-tex'))
from build_v2 import resize, smooth  # noqa: E402

PAD = 4
W = 2048
THR = 0.04

# (sheet, ba khung hàng trên hoặc None, ba mảnh hàng dưới, cạnh dài khung trên, cạnh dài từng mảnh dưới, gamma)
SHEETS = [
    ('sheet_horse_v1.png', ['lbcr_horse0', 'lbcr_horse1', 'lbcr_horse2'], ['lbcr_tray', 'lbcr_hy', 'lbcr_pop'], 440, [260, 300, 260], 1.1),
    ('sheet_silk_v1.png', ['lbcr_silk0', 'lbcr_silk1', 'lbcr_silk2'], ['lbcr_sweep', 'lbcr_bow', 'lbcr_confetti'], 460, [420, 240, 240], 1.1),
]
# mảnh hàng dưới tách thêm thành n mẩu nhỏ: tên mảnh -> (tiền tố, số mẩu, cạnh dài mỗi mẩu, số mẩu lớn nhất bỏ qua)
SPLIT = {'lbcr_confetti': ('lbcr_conf', 6, 72, 0)}


def cells(a):
    h, w = a.shape
    cw, ch = w / 3, h / 2
    return [(int(round(c * cw)), int(round(r * ch)), int(round((c + 1) * cw)), int(round((r + 1) * ch))) for r in range(2) for c in range(3)]


def window(h, w, f=0.04):
    wy = smooth(0, f, np.linspace(0, 1, h)) * smooth(0, f, np.linspace(1, 0, h))
    wx = smooth(0, f, np.linspace(0, 1, w)) * smooth(0, f, np.linspace(1, 0, w))
    return wy[:, None] * wx[None, :]


def encode(a, hi, gamma, max_dim, fill=False):
    inten = np.clip(a / hi, 0, 1) ** gamma
    shape = smooth(0.02, 0.32, a)
    if fill:
        # Giấy sáng chữ tối (câu đối): lấp kín hình giấy để chữ còn trong hình (cường độ thấp, tô thành mực) thay vì thành lỗ.
        solid = ndimage.binary_fill_holes(ndimage.binary_closing(a > 0.18, iterations=3))
        solid = ndimage.binary_opening(solid, iterations=2)
        shape = np.maximum(shape, ndimage.gaussian_filter(solid.astype(np.float32), 1.2))
    arr = np.stack([inten, shape], -1)
    s = min(1.0, max_dim / max(a.shape))
    if s < 1:
        arr = resize(arr, (max(1, int(round(a.shape[1] * s))), max(1, int(round(a.shape[0] * s)))))
    return arr


def clean(a, box):
    x0, y0, x1, y1 = box
    c = a[y0:y1, x0:x1].copy()
    return np.clip(c * window(*c.shape) - 0.03, 0, None) / 0.97


def anim_frames(a, boxes, max_dim, gamma):
    crops = [clean(a, b) for b in boxes]
    h = min(c.shape[0] for c in crops)
    w = min(c.shape[1] for c in crops)
    stack = np.stack([c[:h, :w] for c in crops])
    ys, xs = np.where(stack.max(0) > THR)
    stack = stack[:, ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    hi = np.percentile(stack[stack > THR], 99.5)
    return [encode(f, hi, gamma, max_dim) for f in stack]


def trim(c):
    ys, xs = np.where(c > THR)
    return c[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def piece(a, box, max_dim, gamma, fill=False):
    c = trim(clean(a, box))
    return encode(c, np.percentile(c[c > THR], 99.5), gamma, max_dim, fill), c


def split(c, n, max_dim, gamma, skip=0):
    """n thành phần liên thông lớn nhất của mảnh (mẩu giấy, giọt mực), bỏ skip mẩu lớn nhất (nét chính), mỗi mẩu một mảnh."""
    lab, k = ndimage.label(c > 0.12)
    if k == 0:
        return []
    sizes = ndimage.sum(np.ones_like(c), lab, range(1, k + 1))
    out = []
    for i in np.argsort(-sizes)[skip:skip + n]:
        sl = ndimage.find_objects((lab == i + 1).astype(np.int32))[0]
        y0, y1 = max(0, sl[0].start - 3), min(c.shape[0], sl[0].stop + 3)
        x0, x1 = max(0, sl[1].start - 3), min(c.shape[1], sl[1].stop + 3)
        m = ndimage.binary_dilation(lab[y0:y1, x0:x1] == i + 1, iterations=2)
        p = c[y0:y1, x0:x1] * m
        out.append(encode(p, np.percentile(p[p > THR], 99.5), gamma, max_dim))
    return out


def dot(n=64):
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    r = np.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2
    return np.stack([np.clip(1 - r, 0, 1) ** 2.2, smooth(1.0, 0.2, r)], -1)


def build(here, out, sheets, splits, fills=()):
    os.makedirs(out, exist_ok=True)
    frames = {'dot': dot()}
    for fn, top, bottom, smax, pmax, gamma in sheets:
        path = os.path.join(here, fn)
        if not os.path.exists(path):
            print('thiếu', path)
            continue
        a = np.asarray(Image.open(path).convert('L'), dtype=np.float32) / 255.0
        cs = cells(a)
        if top:
            for name, arr in zip(top, anim_frames(a, cs[:3], smax, gamma)):
                frames[name] = arr
        for name, box, mx in zip(bottom, cs[3:], pmax):
            arr, raw = piece(a, box, mx, gamma, name in fills)
            frames[name] = arr
            if name in splits:
                pre, n, mdim, skip = splits[name]
                for j, p in enumerate(split(raw, n, mdim, gamma, skip)):
                    frames[f'{pre}{j}'] = p
    order = sorted(frames, key=lambda k: (-frames[k].shape[0], k))
    atlas = np.zeros((W, W, 3), np.float32)
    x = y = row_h = 0
    rects = {}
    for k in order:
        h, w = frames[k].shape[:2]
        if x + w + PAD > W:
            x, y, row_h = 0, y + row_h + PAD, 0
        atlas[y:y + h, x:x + w, :2] = frames[k]
        rects[k] = {'x': x, 'y': y, 'w': w, 'h': h}
        x += w + PAD
        row_h = max(row_h, h)
    hgt = 1 << int(np.ceil(np.log2(y + row_h)))
    atlas = atlas[:hgt]
    Image.fromarray((atlas * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, 'atlas.webp'), quality=92, method=6)
    with open(os.path.join(out, 'atlas.json'), 'w', encoding='utf-8') as fh:
        json.dump({'size': [W, hgt], 'frames': rects, 'meta': {}}, fh, indent=1)
    prev = (atlas[..., 0] * atlas[..., 1] * 255).astype(np.uint8)
    Image.fromarray(prev).save(os.path.join(here, 'preview.png'))
    print('atlas', W, hgt, {k: (v['w'], v['h']) for k, v in rects.items()})


if __name__ == '__main__':
    build(HERE, os.path.join(ROOT, 'apps', 'game', 'public', 'vfx', 'skins', 'lu_bo_chu_re'), SHEETS, SPLIT)
