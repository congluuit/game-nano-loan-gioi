"""Đóng atlas VFX v2.

Đầu vào: hai sheet trên nền đen (art/vfx/v2/dragon_sheet_v1.png, wisps_sheet_v1.png, prompt cạnh
ảnh) cộng các mảnh vẽ bằng numpy (chấm mềm, lưỡi lửa, dải, vòng, vệt, khói).
Đầu ra (apps/game/public/vfx/v2/):
  atlas.webp  RGB: R là cường độ (độ sáng, chuẩn hóa), G là hình (mask). Không dùng alpha để khỏi premultiply khi nạp.
  atlas.json  toạ độ từng mảnh và điểm neo (theo phần của mảnh, 0..1).
  noise.webp  256x256 lặp liền: R là fbm, G là thớ kéo dài theo trục x, B là fbm tần số cao.
Chạy: python tools/vfx-tex/build_v2.py (cần numpy, Pillow). Kết quả tất định.
"""
import json
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'art', 'vfx', 'v2')
OUT = os.path.join(ROOT, 'apps', 'game', 'public', 'vfx', 'v2')
SIZE = 2048
PAD = 4


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def from_sheet(img, box, max_dim, gamma=0.95, fade_left=0.04, fade_y=0.04):
    """Cắt một ô của sheet, đổi sang cường độ và hình, xén sát, thu nhỏ. Trả về (mảng HxWx2, hộp đã xén trong ảnh gốc)."""
    x0, y0, x1, y1 = box
    a = np.asarray(img.convert('L').crop(box), dtype=np.float32) / 255.0
    h, w = a.shape
    # Cửa sổ mềm ở mép ô để không có vạch cắt.
    wy = smooth(0, fade_y, np.linspace(0, 1, h)) * smooth(0, fade_y, np.linspace(1, 0, h))
    wx = smooth(0, fade_left, np.linspace(0, 1, w)) * smooth(0, 0.04, np.linspace(1, 0, w))
    a = a * wy[:, None] * wx[None, :]
    a = np.clip(a - 0.03, 0, None) / 0.97
    ys, xs = np.where(a > 0.04)
    cy0, cy1, cx0, cx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    a = a[cy0:cy1, cx0:cx1]
    hi = np.percentile(a[a > 0.04], 99.5)
    inten = np.clip(a / hi, 0, 1) ** gamma
    shape = smooth(0.02, 0.32, a)
    s = min(1.0, max_dim / max(a.shape))
    out = np.stack([inten, shape], -1)
    if s < 1:
        out = resize(out, (int(round(a.shape[1] * s)), int(round(a.shape[0] * s))))
    return out, (x0 + cx0, y0 + cy0, x0 + cx1, y0 + cy1)


def resize(arr, wh):
    chans = [np.asarray(Image.fromarray((arr[..., i] * 255).astype(np.uint8)).resize(wh, Image.LANCZOS), dtype=np.float32) / 255 for i in range(arr.shape[-1])]
    return np.stack(chans, -1)


def grid(w, h):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return (x + 0.5) / w, (y + 0.5) / h


def proc_frames():
    f = {}
    # dot: chấm mềm có lõi.
    u, v = grid(128, 128)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    f['dot'] = np.stack([np.clip(1 - r, 0, 1) ** 2.2, smooth(1.0, 0.2, r)], -1)
    # lick: lưỡi lửa (đáy tròn sáng, vuốt nhọn lên trên), trục đứng, đáy ở dưới.
    u, v = grid(96, 192)
    y = 1 - v                                   # 0 đáy, 1 ngọn
    half = 0.42 * np.sqrt(np.clip(np.sin(np.clip(y, 0, 1) * np.pi * 0.92 + 0.12), 0, 1)) * (1 - y) ** 0.55
    d = np.abs(u - 0.5) / np.maximum(half, 1e-3)
    body = smooth(1.0, 0.35, d) * smooth(0.0, 0.08, y) * smooth(1.0, 0.8, y)
    f['lick'] = np.stack([body * (1 - y * 0.6), body], -1)
    # band: mặt cắt ngang của dải (v ngang), sáng giữa, mờ hai mép; u không đổi.
    u, v = grid(16, 128)
    p = np.abs(v - 0.5) * 2
    f['band'] = np.stack([np.clip(1 - p, 0, 1) ** 1.6, smooth(1.0, 0.15, p)], -1)
    # edge: mặt cắt lệch (mép trước sắc, đuôi mềm), cho vệt quét.
    q = v
    f['edge'] = np.stack([smooth(1.0, 0.85, q) * q ** 1.4, smooth(1.0, 0.9, q) * smooth(0.0, 0.5, q)], -1)
    # ring: vòng mềm.
    u, v = grid(256, 256)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    k = np.exp(-((r - 0.78) / 0.12) ** 2)
    f['ring'] = np.stack([k, smooth(0.0, 0.25, k)], -1)
    # streak: vệt ngang kéo dài (tia, mảnh văng).
    u, v = grid(192, 32)
    k = np.exp(-((v - 0.5) / 0.18) ** 2) * np.sin(np.clip(u, 0, 1) * np.pi) ** 0.8 * (0.35 + 0.65 * u)
    f['streak'] = np.stack([k, smooth(0.0, 0.2, k)], -1)
    # puff: khối khói mềm hình tròn (nhiễu làm vân ở shader).
    u, v = grid(128, 128)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    k = smooth(1.0, 0.0, r)
    f['puff'] = np.stack([k * 0.8, k], -1)
    return f


def tileable_noise(n, octaves, rng, stretch=(1, 1)):
    """Nhiễu giá trị lặp liền: tổng các tần số, mỗi tần số là lưới ngẫu nhiên tuần hoàn nội suy cosin."""
    acc = np.zeros((n, n), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gx, gy = (4 * stretch[0]) << o, (4 * stretch[1]) << o
        g = rng.random((gy, gx)).astype(np.float32)
        y = np.linspace(0, gy, n, endpoint=False)
        x = np.linspace(0, gx, n, endpoint=False)
        y0 = np.floor(y).astype(int); x0 = np.floor(x).astype(int)
        ty = (1 - np.cos((y - y0) * np.pi)) / 2; tx = (1 - np.cos((x - x0) * np.pi)) / 2
        y1 = (y0 + 1) % gy; x1 = (x0 + 1) % gx
        a = g[y0][:, x0]; b = g[y0][:, x1]; c = g[y1][:, x0]; d = g[y1][:, x1]
        top = a + (b - a) * tx[None, :]; bot = c + (d - c) * tx[None, :]
        acc += amp * (top + (bot - top) * ty[:, None])
        tot += amp; amp *= 0.5
    acc /= tot
    lo, hi = np.percentile(acc, 1), np.percentile(acc, 99)
    return np.clip((acc - lo) / (hi - lo), 0, 1)


def main():
    os.makedirs(OUT, exist_ok=True)
    frames, meta = {}, {}
    dragon = Image.open(os.path.join(SRC, 'dragon_sheet_v1.png'))
    wisps = Image.open(os.path.join(SRC, 'wisps_sheet_v1.png'))

    # Cổ mờ dần trên 30% bên trái để chỗ nối với thân (dải lửa) không lộ vạch.
    head, hb = from_sheet(dragon, (0, 0, 990, 920), 520, fade_left=0.22, fade_y=0.14)
    frames['dragonHead'] = head
    # Điểm neo theo toạ độ sheet gốc, đổi ra phần của mảnh đã xén: gốc cổ (bên trái) và miệng.
    def frac(pt, b):
        return [round((pt[0] - b[0]) / (b[2] - b[0]), 4), round((pt[1] - b[1]) / (b[3] - b[1]), 4)]
    meta['dragonHead'] = {'neck': frac((330, 540), hb), 'mouth': frac((800, 640), hb), 'eye': frac((720, 470), hb)}
    c1, b1 = from_sheet(dragon, (900, 0, 1536, 490), 300)
    frames['dragonClaw'] = c1
    meta['dragonClaw'] = {'hip': frac((1000, 110), b1)}
    c2, b2 = from_sheet(dragon, (980, 480, 1536, 1024), 300)
    frames['dragonClaw2'] = c2
    meta['dragonClaw2'] = {'hip': frac((1420, 560), b2)}

    # Rồng liền khối (art/vfx/v2/dragon_full_v1.png, prompt_dragon_full.txt): cả con nằm thẳng, đầu bên phải. Dragon.ts
    # dán cả mảnh lên lưới bám xương (u dọc thân, v ngang), chỉ tô dải màu, nên đầu và thân cùng một nét.
    full = Image.open(os.path.join(SRC, 'dragon_full_v1.png'))
    df, fb = from_sheet(full, (0, 330, 1536, 640), 1024, 0.95, 0.02, 0.06)
    frames['dragonFull'] = df
    # headStart: phần dọc mảnh (từ trái) nơi bờm đầu bắt đầu; axis: trục thân theo phần chiều cao mảnh.
    meta['dragonFull'] = {'head': frac((1110, 515), fb), 'mouth': frac((1480, 525), fb)}

    names = ['wisp', 'wispThin', 'vortex', 'slashArc', 'flameRing', 'sigil']
    for i, name in enumerate(names):
        cx, cy = i % 3, i // 3
        arr, _ = from_sheet(wisps, (cx * 512, cy * 512, cx * 512 + 512, cy * 512 + 512), 340)
        frames[name] = arr

    frames.update(proc_frames())

    # Mảnh riêng của từng phe (VFX v2 bước V3): art/vfx/v2/<phe>/frames.json
    #   {"frames": [{"name": "tq_xxx", "sheet": "sheet_v1.png", "box": [x0, y0, x1, y1], "max": 256,
    #                "fadeLeft": 0.04, "gamma": 0.95, "anchors": {"tip": [x, y]}}]}
    # Toạ độ box và anchors theo ảnh sheet gốc; anchors đổi ra phần của mảnh đã xén, ghi vào meta[name].
    for phe in sorted(os.listdir(SRC)):
        fj = os.path.join(SRC, phe, 'frames.json')
        if not os.path.isfile(fj):
            continue
        spec = json.load(open(fj, encoding='utf-8'))
        sheets = {}
        for fr in spec['frames']:
            name = fr['name']
            if name in frames:
                raise SystemExit('trùng tên mảnh: ' + name)
            sp = os.path.join(SRC, phe, fr['sheet'])
            if sp not in sheets:
                sheets[sp] = Image.open(sp)
            arr, bb = from_sheet(sheets[sp], tuple(fr['box']), fr.get('max', 256), fr.get('gamma', 0.95), fr.get('fadeLeft', 0.04), fr.get('fadeY', 0.04))
            frames[name] = arr
            if fr.get('anchors'):
                meta[name] = {k: frac(v, bb) for k, v in fr['anchors'].items()}

    # Xếp kệ: cao trước.
    order = sorted(frames, key=lambda k: -frames[k].shape[0])
    atlas = np.zeros((SIZE, SIZE, 3), np.float32)
    x = y = row_h = 0
    rects = {}
    for k in order:
        h, w = frames[k].shape[:2]
        if x + w + PAD > SIZE:
            x, y, row_h = 0, y + row_h + PAD, 0
        if y + h > SIZE:
            raise SystemExit('atlas đầy: ' + k)
        atlas[y:y + h, x:x + w, :2] = frames[k]
        rects[k] = {'x': x, 'y': y, 'w': w, 'h': h}
        x += w + PAD
        row_h = max(row_h, h)
    used = y + row_h
    hgt = 1 << int(np.ceil(np.log2(used)))
    atlas = atlas[:hgt]
    Image.fromarray((atlas * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'atlas.webp'), quality=94, method=6)
    with open(os.path.join(OUT, 'atlas.json'), 'w', encoding='utf-8') as fh:
        json.dump({'size': [SIZE, hgt], 'frames': rects, 'meta': meta}, fh, indent=1)

    rng = np.random.default_rng(1404)
    n = 256
    fbm = tileable_noise(n, 5, rng)
    streak = tileable_noise(n, 4, rng, stretch=(1, 6))
    fine = tileable_noise(n, 3, rng, stretch=(4, 4))
    noise = np.stack([fbm, streak, fine], -1)
    Image.fromarray((noise * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'noise.webp'), lossless=True)
    print('atlas', SIZE, hgt, len(rects), 'frames, noise', n)


if __name__ == '__main__':
    main()
