# Dựng con rối Linh Thú từ sheet bộ phận (nền xanh lá phẳng #00FF00, hình mẫu ráp sẵn ở 1/3 trái, mảnh rời bên phải;
# txt). Định dạng rig và quy trình mục Linh Thú.
#
#   python tools/pet/build_pet.py <id> --comps   tách nền, đánh số mảnh: art/pets/<id>/components.png (soát số để ghi rig.json)
#   python tools/pet/build_pet.py <id>           dựng: apps/game/public/pets/<id>/pet.webp + pet.json, ảnh soát
#                                                art/pets/<id>/preview.png (nền tối: hình mẫu, rối ráp lại có xương, atlas)
#
# art/pets/<id>/rig.json mô tả con đó (mọi tọa độ mảnh là tỉ lệ 0..1 trên ảnh mảnh, tọa độ hình mẫu là pixel sheet):
#   sheet        tên file sheet trong art/pets/<id>/
#   kind         hồ sơ động tác của runtime: quad (bốn chân), bird, toad, dog (đứng trên mây), turtle
#   atlasHeight  chiều cao hình mẫu trong atlas (px), mặc định 380
#   color        hệ số bão hòa khi xuất (ImageEnhance.Color), mặc định 0.85 (giảm bão hòa)
#   ref          số mảnh của hình mẫu ráp sẵn (mặc định mọi mảnh có tâm ở 34% trái)
#   parts        { tên: mô tả } với:
#     comp       [số mảnh trên components.png] (một mảnh nhiều khối thì liệt kê nhiều số)
#     parent     xương cha (mặc định body; body thì root)
#     pivot      "cut" (tự dò mép cắt phẳng), "cut:left|right|top|bottom", hay [u, v]
#     z          thứ tự vẽ (nhỏ vẽ trước)
#     fit        cách đặt lên hình mẫu: "sift" (mặc định), "template"; region [x0,y0,x1,y1] tỉ lệ trong khung hình mẫu
#     place      [x, y, độ, tỉ lệ] ép chỗ đặt: pivot nằm ở (x, y) pixel sheet, xoay độ (chiều kim đồng hồ), co
#     placeRig   [x, y, độ, tỉ lệ] như place nhưng (x, y) theo tọa độ rig (gốc giữa chân, px atlas; xem pet.json)
#     attach     { at: [u, v] trên ảnh cha, rot: độ so với cha, scale } đặt theo cha thay vì dò (đuôi, lưỡi, mảnh thiếu trong hình mẫu)
#     variantOf  mảnh gốc (head_cast, head_blink thay ảnh của head); role: cast | blink (mặc định phần sau dấu _)
#     cutFrom    xóa phần mảnh này khỏi ảnh mảnh khác (tai rời trên đầu đã vẽ tai), giữ đĩa quanh gốc; cutBox [u0, v0, u1, v1]
#                chỉ xóa trong khung đó của ảnh kia, cutWarm (chỉ xóa điểm đồng, kem và viền sát chúng), cutKeep (0 là không giữ đĩa), cutGrow (px nở mặt nạ, mặc định 3),
#                cutWithin tên mảnh: chỉ xóa chỗ mảnh đó cũng phủ (đầu rùa xóa vành mai chỉ trên khúc cổ gốc),
#                cutSlide [px trái, px phải] chỉ xóa chỗ mảnh vẫn che khi trượt ngang trong khoảng đó
#     spring     { stiff, damp, inertia, limit (độ), gravity } lò xo xoay của xương (tai, cánh, râu, mào)
#     rope       { segments, angle (độ, so với cha), curl (độ mỗi khúc), stiff, damp, inertia, limit } mảnh dây uốn
#                theo chuỗi lò xo (đuôi, lưỡi). Ảnh dây phải vẽ thẳng nằm ngang.
#     free       true: chỉ đưa vào atlas (hạt, đồng xu nhỏ), không có xương
#     drive      { kênh: độ } kênh động tác lái thêm góc xương (motion.ts CH: fold, sweep, wing, tail...); có drive thì bỏ kênh
#                mặc định theo tên xương
#     sheet      sheet bổ sung chứa mảnh này (mảnh sinh lại); comp theo components_<sheet>.png (--comps --sheet <tên>)
#     fadeAlpha  số px: như fadeCut nhưng chỉ mờ alpha, không tối màu
#     crop       [u0, v0, u1, v1] chỉ lấy phần này của mảnh (trước mọi bước khác)
#     matchColor tên mảnh: khớp màu da (trung bình, độ lệch Lab) theo mảnh đó (mảnh sinh lại lệch tông)
#     lips       { box: [u0, v0, u1, v1], z } trên mảnh đầu: tách lớp môi (đầu trừ khoang miệng) vẽ trên đồng xu
#     erase      [[u0, v0, u1, v1] hay [[u, v], ...]] xóa hẳn các vùng này khỏi ảnh mảnh (trước hole, overlay); eraseLine
#                số px nét viền mực kẻ lại dọc mép xóa
#     hole       { box: [u0, v0, u1, v1], dark } khoét khối tối lớn nhất trong box (miệng mai) cho mảnh nằm sau lộ ra
#     overlay    { box: [u0, v0, u1, v1], warm, z } tách một phần mảnh thành lớp phủ <tên>_front vẽ ở z riêng (vành mai trên cổ)
#     stub       "keep": không xóa cuống cổ của head (cổ dài của rùa)
#     bite       phần chiều cao (0..1): thêm khung <tên>_bite chỉ giữ phần dưới, runtime vẽ khi đang ngậm (xu của cóc)
#     fadeCut    số px: mép cắt mờ dần vào trong (cổ rùa chui ra từ dưới mai, không lộ vạch viền)
#   points       { cast: { part, at: [u, v] }, center: { part, at } } điểm phóng chiêu và tâm thân
import argparse
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFont
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ART = os.path.join(ROOT, 'art', 'pets')
PUB = os.path.join(ROOT, 'apps', 'game', 'public', 'pets')
DARK = (24, 22, 34, 255)


# Tách nền, mảnh

def key_green(img):
    """Alpha theo độ xanh lá trội (g - max(r, b)); kẹp kênh g để khử viền xanh. Thú không có màu xanh lá tươi (prompt cấm)."""
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dom = g - np.maximum(r, b)
    alpha = np.clip(1.0 - (dom - 35.0) / 65.0, 0, 1)
    g = np.minimum(g, np.maximum(r, b) + 8)
    return np.dstack([r, g, b, alpha * 255]).astype(np.uint8)


def components(rgba, min_area=120):
    mask = ndimage.binary_closing(rgba[..., 3] > 60, iterations=2)
    mask = ndimage.binary_fill_holes(mask)
    lab, _ = ndimage.label(mask)
    parts = []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        area = int((lab[sl] == i).sum())
        if area < min_area:
            continue
        ys, xs = sl
        parts.append({'lab': i, 'x0': xs.start, 'y0': ys.start, 'x1': xs.stop, 'y1': ys.stop, 'area': area})
    # Số đọc theo hàng (dải 140 px) rồi trái sang phải, để sinh lại cùng bố cục thì số gần như giữ nguyên.
    parts.sort(key=lambda p: (round(((p['y0'] + p['y1']) / 2) / 140), p['x0']))
    for n, p in enumerate(parts, start=1):
        p['n'] = n
    return lab, parts


def crop(rgba, lab, comps, pad=6):
    h, w = lab.shape
    x0 = max(0, min(c['x0'] for c in comps) - pad)
    y0 = max(0, min(c['y0'] for c in comps) - pad)
    x1 = min(w, max(c['x1'] for c in comps) + pad)
    y1 = min(h, max(c['y1'] for c in comps) + pad)
    sub = rgba[y0:y1, x0:x1].copy()
    keep = ndimage.binary_dilation(np.isin(lab[y0:y1, x0:x1], [c['lab'] for c in comps]), iterations=2)
    sub[..., 3] = np.where(keep, sub[..., 3], 0)
    return sub, (x0, y0)


def font(size):
    for f in ('arial.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def write_comps(pid, rgba, parts, name='components.png'):
    img = Image.new('RGBA', (rgba.shape[1], rgba.shape[0]), DARK)
    img.alpha_composite(Image.fromarray(rgba))
    d = ImageDraw.Draw(img)
    f = font(28)
    for p in parts:
        d.rectangle([p['x0'], p['y0'], p['x1'], p['y1']], outline=(255, 80, 80, 255), width=2)
        d.text((p['x0'] + 4, p['y0'] + 2), str(p['n']), fill=(255, 230, 90, 255), font=f, stroke_width=3, stroke_fill=(0, 0, 0, 255))
    out = os.path.join(ART, pid, name)
    img.convert('RGB').save(out)
    for p in parts:
        print(f"{p['n']:>3}  x {p['x0']:>4}..{p['x1']:<4} y {p['y0']:>4}..{p['y1']:<4} area {p['area']}")
    print('ghi', out)


# Hình học

def sim(scale, ang, tx, ty):
    c, s = math.cos(ang) * scale, math.sin(ang) * scale
    return np.array([[c, -s, tx], [s, c, ty], [0, 0, 1]], dtype=np.float64)


def ap(m, p):
    return (m[0, 0] * p[0] + m[0, 1] * p[1] + m[0, 2], m[1, 0] * p[0] + m[1, 1] * p[1] + m[1, 2])


def dec(m):
    return math.hypot(m[0, 0], m[1, 0]), math.atan2(m[1, 0], m[0, 0])


def to3(m2):
    return np.vstack([m2, [0, 0, 1]])


def edge_cut(alpha, side):
    """Mép cắt phẳng của mảnh (cổ, đầu chân, gốc đuôi): trong 35% kích thước phía side, đường thẳng có đoạn mép liền dài nhất.
    Trả (điểm giữa đoạn, độ dài đoạn) theo pixel mảnh; điểm lùi vào trong 1/6 độ dài để mảnh xoay quanh phần đè lên cha."""
    a = alpha > 60
    if side in ('top', 'bottom'):
        a = a.T
    h, w = a.shape
    rng = range(4, int(w * 0.35)) if side in ('left', 'top') else range(w - 5, int(w * 0.65), -1)
    best = (0, 0, 0)
    for c in rng:
        out = c - 4 if side in ('left', 'top') else c + 4
        edge = a[:, c] & ~a[:, out]
        run = start = gap = 0
        cur = None
        for y, e in enumerate(edge):
            if e:
                if cur is None:
                    cur = y
                gap = 0
                if y - cur + 1 > run:
                    run, start = y - cur + 1, cur
            elif cur is not None:
                gap += 1
                if gap > 3:
                    cur, gap = None, 0
        if run > best[0]:
            best = (run, c, start)
    run, c, y0 = best
    inward = run / 6 * (1 if side in ('left', 'top') else -1)
    px, py = c + inward, y0 + run / 2
    if side in ('top', 'bottom'):
        px, py = py, px
    return (px, py), run


def pivot_of(spec, img):
    h, w = img.shape[:2]
    if isinstance(spec, list):
        return (spec[0] * w, spec[1] * h), None
    if spec and spec.startswith('cut'):
        sides = [spec.split(':')[1]] if ':' in spec else ['left', 'right', 'top', 'bottom']
        best = None
        for s in sides:
            p, run = edge_cut(img[..., 3], s)
            span = h if s in ('left', 'right') else w
            score = run / span
            if best is None or score > best[0]:
                best = (score, p, s)
        return best[1], best[2]
    return (w / 2, h / 2), None


# Dò mảnh trên hình mẫu

def sift_fit(sift, bf, part, kr, dr, ok):
    g = cv2.cvtColor(np.ascontiguousarray(part[..., :3]), cv2.COLOR_RGB2GRAY)
    mask = (part[..., 3] > 128).astype(np.uint8) * 255
    kp, dp = sift.detectAndCompute(g, mask)
    if dp is None or len(kp) < 4 or dr is None:
        return None
    good = [a for a, b in (x for x in bf.knnMatch(dp, dr, k=2) if len(x) == 2) if a.distance < 0.75 * b.distance]
    good = [m for m in good if ok(*kr[m.trainIdx].pt)]
    if len(good) < 6:
        return None
    sp = np.float32([kp[m.queryIdx].pt for m in good])
    dp2 = np.float32([kr[m.trainIdx].pt for m in good])
    m, inl = cv2.estimateAffinePartial2D(sp, dp2, method=cv2.RANSAC, ransacReprojThreshold=5.0, maxIters=5000, confidence=0.995)
    if m is None or int(inl.sum()) < 6:
        return None
    s, _ = dec(to3(m))
    if not 0.6 < s < 1.6:
        return None
    return to3(m), int(inl.sum())


def warp(part, m):
    h, w = part.shape[:2]
    pts = np.array([ap(m, p) for p in [(0, 0), (w, 0), (0, h), (w, h)]])
    x0, y0 = pts[:, 0].min(), pts[:, 1].min()
    m2 = m.copy()
    m2[0, 2] -= x0
    m2[1, 2] -= y0
    nw, nh = int(math.ceil(pts[:, 0].max() - x0)) + 1, int(math.ceil(pts[:, 1].max() - y0)) + 1
    return cv2.warpAffine(part, m2[:2], (nw, nh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0)), m2


def template_fit(ref, part, ok_mask):
    """So khớp mẫu có mặt nạ: thử co 0,85 tới 1,15, xoay -24 tới 24 độ. ref là ảnh RGB float của khung hình mẫu."""
    best = (-1.0, None)
    for sc in (0.85, 0.92, 1.0, 1.08, 1.15):
        for deg in range(-24, 25, 6):
            t, m2 = warp(part, sim(sc, math.radians(deg), 0, 0))
            th, tw = t.shape[:2]
            if th >= ref.shape[0] or tw >= ref.shape[1]:
                continue
            mk = (t[..., 3] > 128).astype(np.float32)
            res = cv2.matchTemplate(ref, t[..., :3].astype(np.float32), cv2.TM_CCOEFF_NORMED, mask=np.dstack([mk] * 3))
            res = np.nan_to_num(res, nan=-1.0, posinf=-1.0, neginf=-1.0)
            cy, cx = th // 2, tw // 2
            win = ok_mask[cy:cy + res.shape[0], cx:cx + res.shape[1]]
            res = np.where(win[:res.shape[0], :res.shape[1]], res, -1.0)
            _, s, _, loc = cv2.minMaxLoc(res)
            if s > best[0]:
                m = m2.copy()
                m[0, 2] += loc[0]
                m[1, 2] += loc[1]
                best = (float(s), m)
    return best


# Dựng

ROLE_Z = {'tail': 5, 'wing_far': 8, 'leg_back_far': 10, 'leg_front_far': 12, 'ear_far': 14, 'foot_back': 18, 'body': 20,
          'shell': 22, 'belly': 19, 'leg_back_near': 16, 'leg_front_near': 17, 'tongue': 38, 'head': 40, 'ear_near': 44,
          'crest': 46, 'coin': 48, 'wing_near': 50, 'cloud': 1}
SPRING = {'ear': {'stiff': 160, 'damp': 9, 'inertia': 0.8, 'limit': 22}, 'crest': {'stiff': 140, 'damp': 8, 'inertia': 0.9, 'limit': 25},
          'wing': {'stiff': 90, 'damp': 9, 'inertia': 0.5, 'limit': 18}}


def main():
    ap_ = argparse.ArgumentParser()
    ap_.add_argument('pid')
    ap_.add_argument('--comps', action='store_true')
    ap_.add_argument('--sheet', help='sheet bổ sung để đánh số (ghi components_<tên>.png)')
    args = ap_.parse_args()
    pid = args.pid
    here = os.path.join(ART, pid)
    rig_path = os.path.join(here, 'rig.json')
    rig = json.load(open(rig_path, encoding='utf-8')) if os.path.exists(rig_path) else {}
    sheet_name = rig.get('sheet', 'sheet_v1.png')
    if args.sheet:   # đánh số sheet bổ sung (mảnh sinh lại), không dựng
        rgba2 = key_green(Image.open(os.path.join(here, args.sheet)).convert('RGB'))
        _, comps2 = components(rgba2)
        write_comps(pid, rgba2, comps2, 'components_' + os.path.splitext(args.sheet)[0] + '.png')
        return
    sheet = Image.open(os.path.join(here, sheet_name)).convert('RGB')
    rgba = key_green(sheet)
    lab, comps = components(rgba)
    if args.comps or not rig.get('parts'):
        write_comps(pid, rgba, comps)
        return
    byn = {c['n']: c for c in comps}
    W = rgba.shape[1]

    color = rig.get('color', 0.85)
    if color != 1:
        rgb = Image.fromarray(rgba[..., :3])
        rgb = np.asarray(ImageEnhance.Color(rgb).enhance(color))
        rgba = np.dstack([rgb, rgba[..., 3]])

    # Sheet bổ sung (mảnh): part có "sheet" thì comp đánh số theo components_<sheet>.png của sheet đó.
    extra_sheets = {}

    def sheet_of(sp):
        sn = sp.get('sheet')
        if not sn or sn == sheet_name:
            return rgba, lab, byn
        if sn not in extra_sheets:
            r2 = key_green(Image.open(os.path.join(here, sn)).convert('RGB'))
            l2, c2 = components(r2)
            if color != 1:
                r2 = np.dstack([np.asarray(ImageEnhance.Color(Image.fromarray(r2[..., :3])).enhance(color)), r2[..., 3]])
            extra_sheets[sn] = (r2, l2, {c['n']: c for c in c2})
        return extra_sheets[sn]

    # Hình mẫu: các khối ở 34% trái (hay số ghi trong rig.json).
    ref_comps = [byn[n] for n in rig['ref']] if 'ref' in rig else [c for c in comps if (c['x0'] + c['x1']) / 2 < W * 0.34]
    ref_img, ref_off = crop(rgba, lab, ref_comps, pad=12)
    ref_alpha = ref_img[..., 3] > 128
    ys, xs = np.nonzero(ref_alpha)
    ref_box = (xs.min() + ref_off[0], ys.min() + ref_off[1], xs.max() + ref_off[0], ys.max() + ref_off[1])
    ref_h = ref_box[3] - ref_box[1]
    K = rig.get('atlasHeight', 380) / ref_h
    origin = ((ref_box[0] + ref_box[2]) / 2, ref_box[3])   # gốc rig: giữa đáy hình mẫu (chân chạm đất), pixel sheet

    sift = cv2.SIFT_create(nfeatures=6000)
    bf = cv2.BFMatcher()
    ref_gray = cv2.cvtColor(np.ascontiguousarray(ref_img[..., :3]), cv2.COLOR_RGB2GRAY)
    kr, dr = sift.detectAndCompute(ref_gray, (ref_alpha * 255).astype(np.uint8))
    ref_f = np.where(ref_alpha[..., None], ref_img[..., :3], 0).astype(np.float32)
    claimed = np.zeros_like(ref_alpha)

    specs = rig['parts']
    pieces, pivots, cut_side, M = {}, {}, {}, {}
    report = {}
    for name, sp in specs.items():
        r_, l_, b_ = sheet_of(sp)
        img, _ = crop(r_, l_, [b_[n] for n in sp['comp']])
        if sp.get('crop'):   # chỉ lấy một phần mảnh (tỉ lệ 0..1), ví dụ khúc gốc của cổ rùa sinh lại quá dài
            h0, w0 = img.shape[:2]
            c0, r0, c1, r1 = sp['crop']
            img = np.ascontiguousarray(img[int(r0 * h0):int(r1 * h0), int(c0 * w0):int(c1 * w0)])
        if sp.get('rope') and (sp.get('pivot', 'cut:right') in ('cut:right',)):
            img = img[::-1, ::-1].copy()     # dây: xoay 180 độ để gốc nằm bên trái (u = 0), xem runtime
            sp = {**sp, 'pivot': 'cut:left'}
            specs[name] = sp
        pieces[name] = img
        pivots[name], cut_side[name] = pivot_of(sp.get('pivot', 'cut' if name != 'body' else [0.5, 0.55]), img)

    # Khớp màu (matchColor: tên mảnh): mảnh sinh lại lệch tông (cổ rùa nâu hơn da) thì dời trung bình và độ lệch chuẩn từng kênh
    # Lab của điểm da (bỏ nét viền tối) về theo mảnh đích.
    def skin_stats(img):
        on = img[..., 3] > 200
        lab_ = cv2.cvtColor(np.ascontiguousarray(img[..., :3]), cv2.COLOR_RGB2LAB).astype(np.float32)
        sel = on & (lab_[..., 0] > 70)
        px = lab_[sel]
        return lab_, sel, px.mean(axis=0), px.std(axis=0) + 1e-3

    for name, sp in specs.items():
        tgt = sp.get('matchColor')
        if not tgt or tgt not in pieces:
            continue
        lab_s, sel_s, ms, ss = skin_stats(pieces[name])
        _, _, mt, st = skin_stats(pieces[tgt])
        out = (lab_s - ms) / ss * st + mt
        out = np.clip(out, 0, 255).astype(np.uint8)
        rgb = cv2.cvtColor(out, cv2.COLOR_LAB2RGB)
        keep = ~sel_s   # nét viền tối giữ nguyên
        pieces[name][..., :3] = np.where(keep[..., None], pieces[name][..., :3], rgb)

    # Mép cắt mờ dần (fadeCut: số px): cổ rùa nằm trên mai thì mép cắt có viền thành vạch thẳng; làm alpha tăng dần từ mép cắt
    # vào trong để cổ như chui ra từ dưới mai. Biến thể của mảnh đó mờ cùng phía.
    def fade_cut(img, side, n, shade_on=True):
        a = img[..., 3].astype(np.float32)
        on = a > 60
        if side in ('left', 'right'):
            cols = np.nonzero(on.any(axis=0))[0]
            edge = cols[0] if side == 'left' else cols[-1]
            d = (np.arange(a.shape[1]) - edge) if side == 'left' else (edge - np.arange(a.shape[1]))
            ramp = np.clip(d / n, 0, 1)[None, :]
        else:
            rows = np.nonzero(on.any(axis=1))[0]
            edge = rows[0] if side == 'top' else rows[-1]
            d = (np.arange(a.shape[0]) - edge) if side == 'top' else (edge - np.arange(a.shape[0]))
            ramp = np.clip(d / n, 0, 1)[:, None]
        # Tối dần và mờ dần về phía mép (như chui ra từ bóng trong mai). Dùng kèm lớp phủ vành mai (overlay) che phần trên của mép.
        sm = ramp * ramp * (3 - 2 * ramp)
        shade = 0.55 + 0.45 * sm if shade_on else np.ones_like(sm)
        img[..., :3] = (img[..., :3].astype(np.float32) * shade[..., None]).astype(np.uint8)
        img[..., 3] = (a * np.clip(sm * 1.6, 0, 1)).astype(np.uint8)

    for name, sp in specs.items():
        base = sp.get('variantOf', name)
        n_ = specs[base].get('fadeCut')
        if n_:
            fade_cut(pieces[name], cut_side.get(base) or 'left', n_)
        n2 = specs[base].get('fadeAlpha')   # chỉ mờ alpha (nối lên một mảnh cùng màu nằm dưới, như cổ rùa lên khúc cổ gốc)
        if n2:
            fade_cut(pieces[name], cut_side.get(base) or 'left', n2, shade_on=False)

    # Khúc cổ của đầu (mảnh có cuống cổ cắt phẳng) lộ thành một ô vuông có viền dưới cằm khi đầu nằm trên thân: xóa các
    # hàng phía mép cắt hẹp hơn 45% bề ngang lớn nhất. Pivot giữ ở mép cắt cũ (đầu vẫn xoay quanh cổ); thân che chỗ hở.
    def trim_stub(img, side):
        a = img[..., 3] > 60
        if side in ('left', 'right'):
            a = a.T
        widths = a.sum(axis=1)
        rows = range(a.shape[0] - 1, -1, -1) if side in ('bottom', 'right') else range(a.shape[0])
        lim = widths.max() * 0.45
        cut = []
        for r_ in rows:
            if widths[r_] == 0:
                continue
            if widths[r_] >= lim:
                break
            cut.append(r_)
        if not cut:
            return
        if side in ('left', 'right'):
            img[:, cut, 3] = 0
        else:
            img[cut, :, 3] = 0

    for name, sp in specs.items():
        base = sp.get('variantOf', name)
        if specs[base].get('stub', 'trim' if base.startswith('head') else None) == 'trim':
            side = cut_side.get(base) or 'bottom'
            trim_stub(pieces[name], side)

    def region_ok(sp):
        r = sp.get('fit', {}).get('region') if isinstance(sp.get('fit'), dict) else None
        h, w = ref_alpha.shape
        if not r:
            return lambda x, y: not claimed[min(h - 1, int(y)), min(w - 1, int(x))]
        return lambda x, y: (r[0] * w <= x <= r[2] * w and r[1] * h <= y <= r[3] * h and not claimed[min(h - 1, int(y)), min(w - 1, int(x))])

    def claim(name, m):
        t, m2 = warp(pieces[name], m)
        x0, y0 = int(round(m[0, 2] - m2[0, 2])), int(round(m[1, 2] - m2[1, 2]))
        h, w = claimed.shape
        a = t[..., 3] > 128
        ya, xa = np.nonzero(a)
        ya, xa = ya + y0, xa + x0
        k = (ya >= 0) & (ya < h) & (xa >= 0) & (xa < w)
        claimed[ya[k], xa[k]] = True

    off = np.array([[1, 0, -ref_off[0]], [0, 1, -ref_off[1]], [0, 0, 1]], dtype=np.float64)
    inv_off = np.linalg.inv(off)
    # Thứ tự dò: thân, đầu, rồi mảnh gần trước mảnh xa (mảnh gần chiếm chỗ, mảnh xa giống hệt dò phần còn lại).
    order = sorted(specs, key=lambda n: (0 if n in ('body', 'shell') else 1 if n == 'head' else 2 if 'near' in n else 3 if 'far' in n else 2))
    for name in order:
        sp = specs[name]
        if sp.get('free') or sp.get('variantOf') or sp.get('attach'):
            continue
        if 'place' in sp or 'placeRig' in sp:
            if 'placeRig' in sp:   # tọa độ rig (như bonepos, gốc giữa chân, px atlas) đổi về pixel sheet
                rx, ry, deg, sc = sp['placeRig']
                x, y = origin[0] + rx / K, origin[1] + ry / K
            else:
                x, y, deg, sc = sp['place']
            px, py = pivots[name]
            m = sim(sc, math.radians(deg), 0, 0)
            qx, qy = ap(m, (px, py))
            m[0, 2], m[1, 2] = x - qx, y - qy
            M[name] = m
            report[name] = 'place'
            continue
        method = sp.get('fit', 'sift') if isinstance(sp.get('fit'), str) else sp.get('fit', {}).get('method', 'sift')
        got = None
        if method == 'sift':
            got = sift_fit(sift, bf, pieces[name], kr, dr, region_ok(sp))
            if got:
                report[name] = f'sift {got[1]}'
                got = got[0]
        if got is None:
            # So khớp mẫu: có region thì chỉ xét tâm mảnh trong region, ảnh hình mẫu giữ nguyên (chân khuất dưới thân vẫn khớp
            # phần lộ ra); không có region thì tránh chỗ mảnh khác đã chiếm.
            h, w = ref_alpha.shape
            r = sp['fit'].get('region') if isinstance(sp.get('fit'), dict) else None
            if r:
                okm = np.zeros((h, w), bool)
                okm[int(r[1] * h):int(r[3] * h) + 1, int(r[0] * w):int(r[2] * w) + 1] = True
                s, m = template_fit(ref_f, pieces[name], okm)
            else:
                s, m = template_fit(np.where(claimed[..., None], 0, ref_f), pieces[name], ~claimed)
            if m is None:
                raise SystemExit(f'không đặt được mảnh {name}: thêm place hay attach trong rig.json')
            report[name] = f'template {s:.2f}'
            got = m
        M[name] = inv_off @ got
        claim(name, got)

    # Đặt theo cha (attach) sau khi cha đã có chỗ.
    def parent_of(n):
        return specs[n].get('parent', 'root' if n in ('body', 'cloud') else 'body')

    pending = [n for n in specs if specs[n].get('attach') and not specs[n].get('free')]
    while pending:
        progressed = False
        for n in list(pending):
            par = parent_of(n)
            if par not in M:
                continue
            at = specs[n]['attach']
            ph, pw = pieces[par].shape[:2]
            ax, ay = ap(M[par], (at['at'][0] * pw, at['at'][1] * ph))
            ps, pr = dec(M[par])
            m = sim(ps * at.get('scale', 1), pr + math.radians(at.get('rot', 0)), 0, 0)
            qx, qy = ap(m, pivots[n])
            m[0, 2], m[1, 2] = ax - qx, ay - qy
            M[n] = m
            report[n] = 'attach'
            pending.remove(n)
            progressed = True
        if not progressed:
            raise SystemExit(f'attach không có cha đã đặt: {pending}')

    # Biến thể (head_cast, head_blink): dò lên ảnh mảnh gốc; trượt thì canh khung bao theo bề ngang.
    variants = {}
    for name, sp in specs.items():
        base = sp.get('variantOf')
        if not base:
            continue
        b = pieces[base]
        bg = cv2.cvtColor(np.ascontiguousarray(b[..., :3]), cv2.COLOR_RGB2GRAY)
        kb, db = sift.detectAndCompute(bg, (b[..., 3] > 128).astype(np.uint8) * 255)
        got = sift_fit(sift, bf, pieces[name], kb, db, lambda x, y: True)
        if got:
            V = got[0]
            report[name] = f'variant sift {got[1]}'
        else:
            v = pieces[name]
            sc = b.shape[1] / v.shape[1]
            V = sim(sc, 0, (b.shape[1] - v.shape[1] * sc) / 2, (b.shape[0] - v.shape[0] * sc) / 2)
            report[name] = 'variant bbox'
        variants[name] = (base, V)

    # Tai rời: xóa tai đã vẽ trên ảnh cha, giữ đĩa quanh gốc để xoay không hở.
    for name, sp in specs.items():
        if not sp.get('cutFrom') or name not in M:
            continue
        par = sp['cutFrom']
        rel = np.linalg.inv(M[par]) @ M[name]
        ph, pw = pieces[par].shape[:2]
        mask = cv2.warpAffine((pieces[name][..., 3] > 100).astype(np.uint8) * 255, rel[:2], (pw, ph), flags=cv2.INTER_NEAREST)
        if sp.get('cutSlide'):   # mảnh trượt ngang khi diễn (đầu rùa vươn, rụt): chỉ xóa chỗ mảnh che ở mọi vị trí trượt
            lft, rgt = sp['cutSlide']
            m0 = mask > 0
            for d in range(-int(lft), int(rgt) + 1, 4):
                m0 &= np.roll(mask > 0, d, axis=1)
            mask = m0.astype(np.uint8) * 255
        if sp.get('cutWithin') in M:   # chỉ xóa chỗ mảnh kia (khúc cổ gốc nằm sau) cũng phủ: mảnh này trượt đi vẫn không hở
            on = sp['cutWithin']
            rel2 = np.linalg.inv(M[par]) @ M[on]
            m2 = cv2.warpAffine((pieces[on][..., 3] > 100).astype(np.uint8) * 255, rel2[:2], (pw, ph), flags=cv2.INTER_NEAREST)
            mask = ((mask > 0) & ndimage.binary_erosion(m2 > 0, iterations=2)).astype(np.uint8) * 255
        grow = sp.get('cutGrow', 3)
        mask = ndimage.binary_dilation(mask > 0, iterations=grow) if grow else mask > 0
        px, py = ap(rel, pivots[name])
        yy, xx = np.mgrid[0:ph, 0:pw]
        keep_r = sp.get('cutKeep', 0.3) * max(pieces[name].shape[:2]) * dec(rel)[0]
        if keep_r > 0:
            mask &= (xx - px) ** 2 + (yy - py) ** 2 > keep_r ** 2
        if sp.get('cutBox'):   # chỉ xóa trong khung này của ảnh cha (tỉ lệ 0..1)
            boxes = sp['cutBox'] if isinstance(sp['cutBox'][0], list) else [sp['cutBox']]
            inb = np.zeros_like(mask)
            for u0, v0, u1, v1 in boxes:
                inb |= (xx >= u0 * pw) & (xx <= u1 * pw) & (yy >= v0 * ph) & (yy <= v1 * ph)
            mask &= inb
        if sp.get('cutWarm'):   # chỉ xóa điểm màu ấm sáng (vành mai đồng, dải kem) cùng nét viền tối sát chúng; vòm xám giữ lại
            rgb = pieces[par][..., :3].astype(np.int32)
            warm = (rgb[..., 0] > rgb[..., 1] + 10) & (rgb.sum(axis=2) > 250) & mask
            near = ndimage.binary_dilation(warm, iterations=5) & mask & (rgb.sum(axis=2) < 250)
            mask = warm | near
        pieces[par][..., 3] = np.where(mask, 0, pieces[par][..., 3])
        for vn, (vb, V) in variants.items():   # biến thể của cha cũng bỏ tai
            if vb == par:
                vh, vw = pieces[vn].shape[:2]
                mv = cv2.warpAffine(mask.astype(np.uint8) * 255, np.linalg.inv(V)[:2], (vw, vh), flags=cv2.INTER_NEAREST) > 0
                pieces[vn][..., 3] = np.where(mv, 0, pieces[vn][..., 3])

    # Xóa tay (erase: [[u0, v0, u1, v1], ...] hay đa giác [[u, v], ...]): bỏ hẳn phần ảnh của mảnh trong các vùng này (mép trước
    # vành mai vẽ đè lên gốc cổ). Chạy trước lớp phủ nên lớp phủ cũng mất phần đó.
    for name, sp in specs.items():
        er = sp.get('erase')
        if not er or name not in pieces:
            continue
        img = pieces[name]
        h, w = img.shape[:2]
        mimg = Image.new('L', (w, h), 0)
        dr = ImageDraw.Draw(mimg)
        for reg in er:
            if len(reg) == 4 and not isinstance(reg[0], list):
                dr.rectangle([reg[0] * w, reg[1] * h, reg[2] * w, reg[3] * h], fill=255)
            else:
                dr.polygon([(u * w, v * h) for u, v in reg], fill=255)
        cut = np.asarray(mimg) > 0
        if sp.get('eraseLine'):   # kẻ lại nét viền mực dọc mép xóa: phần còn lại kết thúc gọn như vẽ tay
            n_ = int(sp['eraseLine'])
            rim = ndimage.binary_dilation(cut, iterations=n_) & ~cut & (img[..., 3] > 100)
            img[..., :3] = np.where(rim[..., None], np.array([22, 20, 18], np.uint8), img[..., :3])
        img[..., 3] = np.where(cut, 0, img[..., 3])

    # Khoét lỗ (hole: { box: [u0, v0, u1, v1] }): xóa khối tối lớn nhất trong box của chính mảnh (miệng mai rùa), để mảnh nằm
    # sau (khúc cổ) lộ ra lấp đúng chỗ đó, gốc cổ khuất trong mai.
    for name, sp in specs.items():
        hl = sp.get('hole')
        if not hl or name not in pieces:
            continue
        img = pieces[name]
        h, w = img.shape[:2]
        u0, v0, u1, v1 = hl['box']
        x0, y0, x1, y1 = int(u0 * w), int(v0 * h), int(u1 * w), int(v1 * h)
        rgb = img[y0:y1, x0:x1, :3].astype(np.int32)
        dark = (rgb.sum(axis=2) < hl.get('dark', 200)) & (img[y0:y1, x0:x1, 3] > 128)
        core = ndimage.binary_opening(dark, iterations=3)
        lab_, n_ = ndimage.label(core)
        if n_:
            sizes = ndimage.sum(core, lab_, range(1, n_ + 1))
            big = lab_ == int(np.argmax(sizes)) + 1
            big = ndimage.binary_dilation(big, iterations=2) & dark | big
            img[y0:y1, x0:x1, 3] = np.where(big, 0, img[y0:y1, x0:x1, 3])
            ys, xs = np.nonzero(big)
            print(f'  lỗ {name}: x {(xs.min() + x0) / w:.2f}..{(xs.max() + x0) / w:.2f} y {(ys.min() + y0) / h:.2f}..{(ys.max() + y0) / h:.2f}')

    # Lớp phủ (overlay: { box: [u0, v0, u1, v1], warm: true, z }): tách phần của mảnh trong khung box (lọc thêm điểm màu ấm
    # r > g + 12 nếu warm) thành mảnh <tên>_front cùng xương, vẽ ở z riêng. Vành mai đồng của rùa phủ lên khúc cổ để cổ chui
    # xuống dưới vành như hình mẫu, không lộ mép cắt.
    fronts = {}
    for name, sp in specs.items():
        ov = sp.get('overlay')
        if not ov or name not in pieces:
            continue
        img = pieces[name]
        h, w = img.shape[:2]
        u0, v0, u1, v1 = ov['box']
        x0, y0, x1, y1 = int(u0 * w), int(v0 * h), int(u1 * w), int(v1 * h)
        sub = img[y0:y1, x0:x1].copy()
        if ov.get('warm'):
            rgb = sub[..., :3].astype(np.int32)
            warm = (rgb[..., 0] > rgb[..., 1] + 12) & (rgb.sum(axis=2) > 260)   # đồng ấm và sáng (bỏ lòng mai tối); viền lấy bằng nở 3 px
            warm = ndimage.binary_opening(warm, iterations=1)
            lab_, n_ = ndimage.label(warm)
            if n_:
                sizes = ndimage.sum(warm, lab_, range(1, n_ + 1))
                keep = np.isin(lab_, [i + 1 for i, sz in enumerate(sizes) if sz > 400])
                warm = ndimage.binary_dilation(keep, iterations=3)
            sub[..., 3] = np.where(warm, sub[..., 3], 0)
        pieces[name + '_front'] = sub
        fronts[name] = (name + '_front', x0, y0, ov.get('z', 45))

    # Mảnh ngậm (bite: phần trăm chiều cao): thêm khung <tên>_bite chỉ giữ phần dưới đường cắt ngang, để lúc ngậm vẽ nó trên đầu mà
    # nửa trên như khuất sau môi (đồng xu của cóc). Mép cắt không viền, đặt trùng đường miệng.
    bites = {}
    for name, sp in specs.items():
        f = sp.get('bite')
        if f and name in pieces:
            img = pieces[name].copy()
            img[:int(round(img.shape[0] * f)), :, 3] = 0
            pieces[name + '_bite'] = img
            bites[name] = name + '_bite'

    # Lớp môi (lips: { box: [u0, v0, u1, v1] } ở mảnh đầu): mỗi ảnh đầu (và biến thể) trừ khoang miệng (khối tối hay hồng lớn
    # nhất trong box, sau khi mở 3 px để bỏ nét viền) thành mảnh <tên>_lips cùng cỡ, vẽ trên đồng xu: xu chỉ lộ qua khoang miệng và
    # ngoài viền đầu, môi trên môi dưới kẹp lấy xu.
    lips = {}
    for name, sp in specs.items():
        lp = sp.get('lips')
        if not lp or name not in pieces:
            continue
        for src in [name] + [v for v, s2 in specs.items() if s2.get('variantOf') == name]:
            img = pieces[src].copy()
            h, w = img.shape[:2]
            u0, v0, u1, v1 = lp['box']
            x0, y0, x1, y1 = int(u0 * w), int(v0 * h), int(u1 * w), int(v1 * h)
            rgb = img[y0:y1, x0:x1, :3].astype(np.int32)
            dark = (rgb.sum(axis=2) < 125) | ((rgb[..., 0] > rgb[..., 1] + 60) & (rgb[..., 0] > rgb[..., 2] + 50))   # khoang tối, lưỡi hồng
            dark &= img[y0:y1, x0:x1, 3] > 128
            core = ndimage.binary_opening(dark, iterations=3)
            lab_, n_ = ndimage.label(core)
            cav = np.zeros((h, w), bool)
            if n_:
                sizes = ndimage.sum(core, lab_, range(1, n_ + 1))
                big = int(np.argmax(sizes)) + 1
                cav[y0:y1, x0:x1] = ndimage.binary_dilation(lab_ == big, iterations=2) & dark | (lab_ == big)
                ys, xs = np.nonzero(cav)
                print(f'  khoang miệng {src}: tâm ({xs.mean() / w:.3f}, {ys.mean() / h:.3f}) cao {(ys.max() - ys.min()) / h:.3f} rộng {(xs.max() - xs.min()) / w:.3f}')
            img[..., 3] = np.where(cav, 0, img[..., 3])
            pieces[src + '_lips'] = img
            lips[src] = src + '_lips'

    # Co toàn bộ theo K: ảnh mảnh px nhân K, sheet px nhân K, gốc rig dời về origin.
    S = np.diag([K, K, 1.0])
    Si = np.diag([1 / K, 1 / K, 1.0])
    O = np.array([[1, 0, -origin[0] * K], [0, 1, -origin[1] * K], [0, 0, 1]])
    scaled = {}
    for n, img in pieces.items():
        h, w = img.shape[:2]
        nw, nh = max(1, round(w * K)), max(1, round(h * K))
        scaled[n] = np.asarray(Image.fromarray(img).resize((nw, nh), Image.LANCZOS))
    Mw = {n: O @ S @ m @ Si for n, m in M.items()}          # mảnh (px atlas) -> rig
    piv = {n: (p[0] * K, p[1] * K) for n, p in pivots.items()}
    Vk = {n: (b, S @ V @ Si) for n, (b, V) in variants.items()}

    # Xương: mỗi mảnh có chỗ là một xương, gốc ở pivot. Thế giới: vị trí pivot, góc, tỉ lệ của mảnh.
    world = {'root': np.eye(3)}
    for n, m in Mw.items():
        s, r = dec(m)
        x, y = ap(m, piv[n])
        world[n] = sim(s, r, x, y)
    bones, done = [{'name': 'root', 'parent': None, 'x': 0, 'y': 0, 'rot': 0, 's': 1}], {'root'}
    names = [n for n in Mw]
    while len(done) < len(names) + 1:
        moved = False
        for n in names:
            if n in done or parent_of(n) not in done:
                continue
            par = parent_of(n)
            loc = np.linalg.inv(world[par]) @ world[n]
            s, r = dec(loc)
            b = {'name': n, 'parent': par, 'x': round(loc[0, 2], 2), 'y': round(loc[1, 2], 2), 'rot': round(r, 4), 's': round(s, 4)}
            sp = specs[n]
            pre = next((k for k in SPRING if n.startswith(k)), None)
            if sp.get('spring') or (pre and not sp.get('rope')):
                b['spring'] = {**SPRING.get(pre, SPRING['ear']), **(sp.get('spring') or {})}
            if sp.get('drive'):
                b['drive'] = sp['drive']
            bones.append(b)
            done.add(n)
            moved = True
        if not moved:
            raise SystemExit(f'cây xương hở: {[n for n in names if n not in done]}')

    # Đóng atlas theo kệ.
    order_pk = sorted(scaled, key=lambda n: -scaled[n].shape[0])
    aw = 1024
    x = y = rowh = 0
    pos = {}
    for n in order_pk:
        h, w = scaled[n].shape[:2]
        if x + w + 4 > aw:
            x, y, rowh = 0, y + rowh + 4, 0
        pos[n] = (x, y)
        x += w + 4
        rowh = max(rowh, h)
    ah = int(math.ceil((y + rowh) / 4) * 4)
    atlas = Image.new('RGBA', (aw, ah), (0, 0, 0, 0))
    frames = {}
    for n, img in scaled.items():
        atlas.alpha_composite(Image.fromarray(img), pos[n])
        frames[n] = [pos[n][0], pos[n][1], img.shape[1], img.shape[0]]
    os.makedirs(os.path.join(PUB, pid), exist_ok=True)
    atlas.save(os.path.join(PUB, pid, 'pet.webp'), quality=90, method=6)

    slots = []
    for n in Mw:
        sp = specs[n]
        sl = {'name': n, 'bone': n, 'frame': n, 'px': round(piv[n][0], 2), 'py': round(piv[n][1], 2), 'z': sp.get('z', ROLE_Z.get(n, 25))}
        if sp.get('rope'):
            r = sp['rope']
            sl['rope'] = {'segments': r.get('segments', 8), 'angle': r.get('angle', 180), 'curl': r.get('curl', 0),
                          'stiff': r.get('stiff', 70), 'damp': r.get('damp', 7), 'inertia': r.get('inertia', 1), 'limit': r.get('limit', 35)}
            # Dây không có ảnh đặt theo xương: gốc xương là pivot (mép gốc), chiều dài từ pivot tới mép ngọn.
            sl['rope']['length'] = round(scaled[n].shape[1] - piv[n][0], 2)
        vs = {}
        for vn, (vb, V) in Vk.items():
            if vb != n:
                continue
            role = specs[vn].get('role', vn.split('_', 1)[1] if '_' in vn else vn)
            # Biến thể đặt trong khung của xương gốc: ảnh biến thể -> ảnh gốc (V) -> xương (dời pivot gốc).
            rel = np.array([[1, 0, -piv[n][0]], [0, 1, -piv[n][1]], [0, 0, 1]]) @ V
            s, r = dec(rel)
            vs[role] = {'frame': vn, 'x': round(rel[0, 2], 2), 'y': round(rel[1, 2], 2), 'rot': round(r, 4), 's': round(s, 4)}
        if vs:
            sl['variants'] = vs
        if n in bites:
            sl['bite'] = bites[n]
        slots.append(sl)
        if n in lips:
            lz = specs[n]['lips'].get('z', sl['z'] + 2)
            ls = {'name': n + '_lips', 'bone': n, 'frame': lips[n], 'px': sl['px'], 'py': sl['py'], 'z': lz}
            if 'variants' in sl:
                ls['variants'] = {role: {**v, 'frame': lips.get(v['frame'], v['frame'])} for role, v in sl['variants'].items()}
            slots.append(ls)
        if n in fronts:
            fn, fx, fy, fz = fronts[n]
            slots.append({'name': fn, 'bone': n, 'frame': fn, 'px': round(piv[n][0] - fx * K, 2), 'py': round(piv[n][1] - fy * K, 2), 'z': fz})
    slots.sort(key=lambda s: s['z'])

    def point(spec, fallback):
        if not spec:
            return fallback
        n = spec['part']
        base = specs[n].get('variantOf')
        img = scaled[n]
        u, v = spec['at'][0] * img.shape[1], spec['at'][1] * img.shape[0]
        if base:
            u, v = ap(Vk[n][1], (u, v))
            n = base
        return {'bone': n, 'x': round(u - piv[n][0], 2), 'y': round(v - piv[n][1], 2)}

    pts = rig.get('points', {})
    body_name = 'body' if 'body' in Mw else 'shell'
    bh, bw = scaled[body_name].shape[:2]
    data = {
        'id': pid, 'version': 1, 'kind': rig.get('kind', 'quad'), 'image': 'pet.webp', 'size': [aw, ah],
        'height': round(ref_h * K, 1), 'width': round((ref_box[2] - ref_box[0]) * K, 1),
        'frames': frames, 'bones': bones, 'slots': slots,
        'points': {
            'cast': point(pts.get('cast'), {'bone': 'head', 'x': 0, 'y': 0}),
            'center': point(pts.get('center'), {'bone': body_name, 'x': round(bw / 2 - piv[body_name][0], 2), 'y': round(bh / 2 - piv[body_name][1], 2)})
        },
        'free': [n for n in specs if specs[n].get('free')]
    }
    with open(os.path.join(PUB, pid, 'pet.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

    preview(pid, here, ref_img, K, ref_off, origin, scaled, Mw, piv, slots, data, atlas)
    for n in specs:
        print(f'{n:>16}: {report.get(n, "free" if specs[n].get("free") else "")}  pivot {cut_side.get(n) or ""}')
    print('atlas', aw, 'x', ah, 'cao', data['height'])


def preview(pid, here, ref_img, K, ref_off, origin, scaled, Mw, piv, slots, data, atlas):
    """Ảnh soát trên nền tối: hình mẫu, rối ráp lại (có xương, pivot đỏ, castPoint xanh), rối đè lên hình mẫu, atlas."""
    rh, rw = ref_img.shape[:2]
    ref = Image.fromarray(ref_img).resize((max(1, round(rw * K)), max(1, round(rh * K))), Image.LANCZOS)
    pad = 40
    cw = ref.width + 2 * pad
    ch = ref.height + 2 * pad
    ox, oy = (origin[0] - ref_off[0]) * K + pad, (origin[1] - ref_off[1]) * K + pad   # gốc rig trong khung
    T = np.array([[1, 0, ox], [0, 1, oy], [0, 0, 1]])

    def render(bg_ref):
        c = Image.new('RGBA', (cw, ch), DARK)
        if bg_ref:
            r = ref.copy()
            r.putalpha(Image.fromarray((np.asarray(r)[..., 3] * 0.55).astype(np.uint8)))
            c.alpha_composite(r, (pad, pad))
        for sl in slots:
            n = sl['name']
            if n in Mw:
                m = T @ Mw[n]
            else:   # lớp phủ: cùng xương, dời theo pivot riêng
                bn = sl['bone']
                m = T @ Mw[bn] @ np.array([[1, 0, piv[bn][0] - sl['px']], [0, 1, piv[bn][1] - sl['py']], [0, 0, 1]])
            img = np.ascontiguousarray(scaled[sl['frame']])
            if sl.get('rope'):
                # Dây ở tư thế nghỉ: cắt ảnh thẳng thành từng khúc, khúc k xoay angle + curl * (k + 0.5) như runtime.
                rp = sl['rope']
                s, r = dec(m)
                px, py = piv[n]
                x, y = ap(m, (px, py))
                seg = rp['length'] / rp['segments']
                for k in range(rp['segments']):
                    a = r + math.radians(rp['angle'] + rp['curl'] * (k + 0.5))
                    u0 = px + k * seg
                    mk = sim(s, a, 0, 0)
                    qx, qy = ap(mk, (u0, py))
                    mk[0, 2], mk[1, 2] = x - qx, y - qy
                    part = img.copy()
                    lo, hi = int(max(0, u0 - (2 if k else px))), int(min(img.shape[1], u0 + seg + 2))
                    part[:, :lo, 3] = 0
                    part[:, hi:, 3] = 0
                    w = cv2.warpAffine(part, mk[:2], (cw, ch), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
                    if bg_ref:
                        w[..., 3] = (w[..., 3] * 0.6).astype(np.uint8)
                    c.alpha_composite(Image.fromarray(w))
                    x, y = x + s * seg * math.cos(a), y + s * seg * math.sin(a)
                continue
            w = cv2.warpAffine(img, m[:2], (cw, ch), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
            if bg_ref:
                w = w.copy()
                w[..., 3] = (w[..., 3] * 0.6).astype(np.uint8)
            c.alpha_composite(Image.fromarray(w))
        return c

    a = render(False)
    d = ImageDraw.Draw(a)
    world = {}
    for b in data['bones']:
        loc = sim(b['s'], b['rot'], b['x'], b['y'])
        world[b['name']] = (world[b['parent']] if b['parent'] else T) @ loc
        x, y = world[b['name']][0, 2], world[b['name']][1, 2]
        if b['parent']:
            px, py = world[b['parent']][0, 2], world[b['parent']][1, 2]
            d.line([(px, py), (x, y)], fill=(255, 220, 80, 255), width=2)
        d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(255, 60, 60, 255))
    for key, col in (('cast', (60, 200, 255, 255)), ('center', (120, 255, 120, 255))):
        p = data['points'][key]
        x, y = ap(world[p['bone']], (p['x'], p['y']))
        d.ellipse([x - 7, y - 7, x + 7, y + 7], outline=col, width=3)
    o = render(True)
    r0 = Image.new('RGBA', (cw, ch), DARK)
    r0.alpha_composite(ref, (pad, pad))
    W = cw * 3 + max(atlas.width, 0)
    H = max(ch, atlas.height)
    out = Image.new('RGBA', (W, H), DARK)
    out.alpha_composite(r0, (0, 0))
    out.alpha_composite(a, (cw, 0))
    out.alpha_composite(o, (cw * 2, 0))
    out.alpha_composite(atlas, (cw * 3, 0))
    f = font(18)
    dd = ImageDraw.Draw(out)
    for i, t in enumerate(('hình mẫu', 'rối ráp lại, xương, pivot, cast', 'rối đè hình mẫu', 'atlas')):
        dd.text((i * cw + 8, 6), t, fill=(230, 230, 230, 255), font=f)
    out.convert('RGB').save(os.path.join(here, 'preview.png'))


if __name__ == '__main__':
    main()
