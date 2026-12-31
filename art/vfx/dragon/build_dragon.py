# Dựng atlas rồng lửa từ sheet bộ phận (nền xanh lá phẳng.txt).
#   python art/vfx/dragon/build_dragon.py [art/vfx/dragon/sheet_v1.png]
# Ghi apps/game/public/vfx/dragon.webp + dragon.json (atlas Pixi: đầu kèm khúc cổ, chân trước, chân sau, chóp đuôi, cùng
# điểm neo và kích thước chỗ nối trong meta.dragon) và apps/game/public/vfx/dragon_body.webp (dải thân lặp ngang, texture
# riêng để dùng address mode repeat). Soát: art/vfx/dragon/preview.png (mảnh trên nền tối, chấm đỏ là điểm neo, vạch đỏ
# là ranh vây lưng và thân, dải thân lặp 3 lần để soát mối nối).
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'game', 'public', 'vfx')
HERE = os.path.dirname(os.path.abspath(__file__))
# Khoang miệng của đầu rồng trên sheet_v1.png (pixel), giữa hai hàm răng.
MOUTH = (640, 345)


def key_green(img):
    """Tách nền xanh lá: alpha theo độ xanh trội; rồng không có màu xanh lá nên kẹp kênh g để khử viền xanh."""
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dom = g - np.maximum(r, b)
    alpha = np.clip(1.0 - (dom - 40.0) / 70.0, 0, 1)   # trội trên 110 là nền hẳn, dưới 40 là vật hẳn
    g = np.minimum(g, np.maximum(r, b))
    return np.dstack([r, g, b, alpha * 255]).astype(np.uint8)


def components(rgba, min_area=300):
    mask = ndimage.binary_closing(rgba[..., 3] > 40, iterations=2)
    lab, _ = ndimage.label(mask)
    parts = []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        area = int((lab[sl] == i).sum())
        if area < min_area:
            continue
        ys, xs = sl
        parts.append({'id': i, 'x0': xs.start, 'y0': ys.start, 'x1': xs.stop, 'y1': ys.stop, 'area': area})
    return lab, parts


def crop(rgba, lab, part, extra=(), pad=4):
    ids = [part['id']] + [e['id'] for e in extra]
    h, w = lab.shape
    x0 = max(0, min([part['x0']] + [e['x0'] for e in extra]) - pad)
    y0 = max(0, min([part['y0']] + [e['y0'] for e in extra]) - pad)
    x1 = min(w, max([part['x1']] + [e['x1'] for e in extra]) + pad)
    y1 = min(h, max([part['y1']] + [e['y1'] for e in extra]) + pad)
    sub = rgba[y0:y1, x0:x1].copy()
    keep = ndimage.binary_dilation(np.isin(lab[y0:y1, x0:x1], ids), iterations=2)
    sub[..., 3] = np.where(keep, sub[..., 3], 0)
    return Image.fromarray(sub), (x0, y0)


def classify(parts, W):
    """Gán tên mảnh theo vị trí prompt đã đặt: thân dài nhất ở đáy, đầu lớn bên trái trên, hai chân bên phải, đuôi trái giữa."""
    body = max(parts, key=lambda p: p['x1'] - p['x0'])
    rest = [p for p in parts if p is not body]
    top = max(q['area'] for q in rest)
    big = [p for p in rest if p['area'] > 0.08 * top]
    small = [p for p in rest if p not in big]
    head = max([p for p in big if (p['x0'] + p['x1']) / 2 < W * 0.6], key=lambda p: p['area'])
    others = [p for p in big if p is not head]
    right = sorted([p for p in others if (p['x0'] + p['x1']) / 2 >= W * 0.6], key=lambda p: p['y0'])
    left = [p for p in others if (p['x0'] + p['x1']) / 2 < W * 0.6]
    named = {'body': body, 'head': head, 'legFront': right[0], 'legBack': right[1] if len(right) > 1 else right[0]}
    if left:
        named['tail'] = max(left, key=lambda p: p['area'])
    extras = {k: [] for k in named}
    for s in small:   # mẩu nhỏ (đầu râu, vây rời) nhập vào mảnh lớn gần nhất
        cx, cy = (s['x0'] + s['x1']) / 2, (s['y0'] + s['y1']) / 2
        best, bd = None, 1e9
        for k, p in named.items():
            dx, dy = max(p['x0'] - cx, 0, cx - p['x1']), max(p['y0'] - cy, 0, cy - p['y1'])
            if (dx * dx + dy * dy) ** 0.5 < bd:
                best, bd = k, (dx * dx + dy * dy) ** 0.5
        if best and bd < 80:
            extras[best].append(s)
    return named, extras


def edge_span(img, side):
    """
    Mép cắt phẳng để nối với thân (cổ, vai, gốc đuôi): trong 35% bề ngang phía side, cột có đoạn mép thẳng đứng liền dài
    nhất (điểm đặc mà cách 4 px ra ngoài là nền). Ngọn bờm, vây thò ra xa hơn nhưng không tạo đoạn mép thẳng dài.
    Trả (cột, hàng đầu, hàng cuối) của đoạn đó.
    """
    a = np.asarray(img)[..., 3] > 40
    w = a.shape[1]
    span = range(4, int(w * 0.35)) if side == 'left' else range(w - 5, int(w * 0.65), -1)
    best = (0, 0, 0, 0)
    for c in span:
        out = c - 4 if side == 'left' else c + 4
        edge = a[:, c] & ~a[:, out]
        # Đoạn liền dài nhất (cho phép hở 3 px do viền răng cưa).
        run = start = gap = 0
        cur0 = None
        for y, e in enumerate(edge):
            if e:
                if cur0 is None:
                    cur0 = y
                gap = 0
                if y - cur0 + 1 > run:
                    run, start = y - cur0 + 1, cur0
            elif cur0 is not None:
                gap += 1
                if gap > 3:
                    cur0, gap = None, 0
        if run > best[0]:
            best = (run, c, start, start + run - 1)
    _, c, y0, y1 = best
    return c, y0, y1


def clear_cut(img, side, c, y0, y1, depth=6):
    """Xóa viền đen ở mép cắt (cổ, vai, gốc đuôi): khi ghép, mép này nằm đè lên thân nên viền sẽ thành một vạch thẳng.
    Bỏ một dải depth px ở mép cắt trong các hàng của đoạn cắt; trả cột mới của mép."""
    a = np.asarray(img).copy()
    r0, r1 = max(0, y0 - 2), min(a.shape[0], y1 + 3)
    if side == 'left':
        a[r0:r1, max(0, c - 4):c + depth, 3] = 0
        c2 = c + depth
    else:
        a[r0:r1, c - depth + 1:c + 5, 3] = 0
        c2 = c - depth
    return Image.fromarray(a), c2


def period_of(strip):
    """Chu kỳ lặp của vảy, tấm bụng theo chiều ngang (tự tương quan độ sáng của dải bụng)."""
    lum = np.asarray(strip.convert('L')).astype(np.float32)
    al = np.asarray(strip)[..., 3] > 40
    rows = np.where(al.mean(axis=1) > 0.95)[0]
    sig = lum[rows[len(rows) // 2]:rows[-1]].mean(axis=0)
    sig = sig - sig.mean()
    ac = np.correlate(sig, sig, mode='full')[len(sig) - 1:]
    lo = 20
    return lo + int(np.argmax(ac[lo:len(sig) // 3]))


def body_strip(img, target_h=192):
    """Dải thân: cắt sát chiều dọc, lấy một đoạn giữa dài đúng bội số chu kỳ vảy, trộn chéo 10% hai đầu để lặp liền."""
    a = np.asarray(img)[..., 3] > 40
    rows = np.where(a.any(axis=1))[0]
    img = img.crop((0, rows[0], img.width, rows[-1] + 1))
    per = period_of(img)
    w = img.width
    n = max(2, int(w * 0.62 / per))
    length = n * per
    x0 = (w - length) // 2
    ov = max(8, int(length * 0.1))
    core = np.asarray(img.crop((x0, 0, x0 + length + ov, img.height))).astype(np.float32)
    out = core[:, :length].copy()
    t = np.linspace(0, 1, ov)[None, :, None]
    out[:, :ov] = core[:, :ov] * t + core[:, length:length + ov] * (1 - t)
    strip = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
    strip = strip.resize((round(strip.width * target_h / strip.height), target_h), Image.LANCZOS)
    fill = (np.asarray(strip)[..., 3] > 40).mean(axis=1)
    fin = int(np.argmax(fill > 0.75))   # trên hàng này là vùng vây lưng răng cưa
    return strip, fin / strip.height, per


def fit(img, longest):
    k = longest / max(img.width, img.height)
    return img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'sheet_v1.png')
    sheet = Image.open(src)
    W, H = sheet.size
    rgba = key_green(sheet)
    lab, parts = components(rgba)
    named, extras = classify(parts, W)
    pieces, offs = {}, {}
    for k, p in named.items():
        pieces[k], offs[k] = crop(rgba, lab, p, extras[k])
    pieces_raw_w = {k: v.width for k, v in pieces.items()}

    body, fin_frac, per = body_strip(pieces.pop('body'))
    os.makedirs(OUT, exist_ok=True)
    body.save(os.path.join(OUT, 'dragon_body.webp'), quality=92)
    meta = {'finFrac': round(fin_frac, 3), 'bodyAspect': round(body.width / body.height, 4), 'parts': {}}

    # Đầu kèm khúc cổ: neo giữa mép cắt bên trái; neck là bề dày cổ ở mép cắt (phần thân, không tính vây) so với cao ảnh.
    head = fit(pieces['head'], 420)
    c, y0, y1 = edge_span(head, 'left')
    head, c = clear_cut(head, 'left', c, y0, y1)
    pieces['head'] = head
    meta['parts']['head'] = {'anchor': [round(c / head.width, 4), round((y0 + y1) / 2 / head.height, 4)], 'neck': round((y1 - y0) / head.height, 4)}
    # Miệng (chỗ phun lửa): đặt tay theo tọa độ trên sheet vì dò tự động hay trúng chóp mũi. Sheet khác thì sửa MOUTH.
    hk = head.width / pieces_raw_w['head']
    mx, my = (MOUTH[0] - offs['head'][0]) * hk, (MOUTH[1] - offs['head'][1]) * hk
    meta['parts']['head']['mouth'] = [round(mx / head.width, 4), round(my / head.height, 4)]

    # Chân: neo giữa mép cắt bên trái (vai), góc từ neo tới điểm xa nhất (móng).
    for k in ('legFront', 'legBack'):
        leg = fit(pieces[k], 220)
        c, y0, y1 = edge_span(leg, 'left')
        leg, c = clear_cut(leg, 'left', c, y0, y1, depth=4)
        pieces[k] = leg
        hx, hy = c, (y0 + y1) / 2
        al = np.asarray(leg)[..., 3] > 40
        ys, xs = np.nonzero(al)
        i = int(np.argmax((xs - hx) ** 2 + (ys - hy) ** 2))
        meta['parts'][k] = {'anchor': [round(hx / leg.width, 4), round(hy / leg.height, 4)], 'angle': round(float(np.arctan2(ys[i] - hy, xs[i] - hx)), 4), 'joint': round((y1 - y0) / leg.height, 4)}

    # Đuôi: neo giữa mép cắt bên phải, base là bề dày ở mép cắt so với cao ảnh; đuôi chĩa sang trái.
    if 'tail' in pieces:
        tail = fit(pieces['tail'], 360)
        c, y0, y1 = edge_span(tail, 'right')
        tail, c = clear_cut(tail, 'right', c, y0, y1)
        pieces['tail'] = tail
        meta['parts']['tail'] = {'anchor': [round(c / tail.width, 4), round((y0 + y1) / 2 / tail.height, 4)], 'base': round((y1 - y0) / tail.height, 4)}

    # Đóng atlas theo kệ, cách nhau 4 px.
    order = sorted(pieces.items(), key=lambda kv: -kv[1].height)
    aw, x, y, rowh, pos = 1024, 0, 0, 0, {}
    for k, p in order:
        if x + p.width + 4 > aw:
            x, y, rowh = 0, y + rowh + 4, 0
        pos[k] = (x, y)
        x += p.width + 4
        rowh = max(rowh, p.height)
    ah = y + rowh
    atlas = Image.new('RGBA', (aw, ah), (0, 0, 0, 0))
    frames = {}
    for k, p in pieces.items():
        px, py = pos[k]
        atlas.alpha_composite(p, (px, py))
        frames[k] = {'frame': {'x': px, 'y': py, 'w': p.width, 'h': p.height}, 'rotated': False, 'trimmed': False,
                     'spriteSourceSize': {'x': 0, 'y': 0, 'w': p.width, 'h': p.height}, 'sourceSize': {'w': p.width, 'h': p.height}}
    atlas.save(os.path.join(OUT, 'dragon.webp'), quality=92)
    data = {'frames': frames, 'meta': {'image': 'dragon.webp', 'format': 'RGBA8888', 'size': {'w': aw, 'h': ah}, 'scale': '1', 'dragon': meta}}
    with open(os.path.join(OUT, 'dragon.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

    pv = Image.new('RGBA', (aw, ah + body.height + 20), (24, 20, 48, 255))
    pv.alpha_composite(atlas, (0, 0))
    d = ImageDraw.Draw(pv)
    for k, m in meta['parts'].items():
        fr = frames[k]['frame']
        for key in ('anchor', 'mouth'):
            if key in m:
                ax, ay = fr['x'] + m[key][0] * fr['w'], fr['y'] + m[key][1] * fr['h']
                d.ellipse([ax - 6, ay - 6, ax + 6, ay + 6], fill=(255, 40, 40, 255) if key == 'anchor' else (40, 200, 255, 255))
    for i in range(0, aw, body.width):
        pv.alpha_composite(body, (i, ah + 10))
    d.line([(0, ah + 10 + fin_frac * body.height), (aw, ah + 10 + fin_frac * body.height)], fill=(255, 40, 40, 255))
    pv.save(os.path.join(HERE, 'preview.png'))
    print(json.dumps({'period': per, **meta}, ensure_ascii=False))


if __name__ == '__main__':
    main()
