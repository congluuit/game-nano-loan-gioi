"""Bước 2 của pipeline rig: dựng rig rối cắt ghép từ các mảnh đã tách.

Dùng:  python tools/rig/build_rig.py <hero_id>
Vào:   art/source/<id>/parts.png, art/source/<id>/rig-map.json, art/work/<id>/{components.json,labels.npy}
Ra:    apps/game/public/rigs/<id>/{atlas.webp,atlas.json,rig.json}, art/work/<id>/preview.png,
       cập nhật apps/game/public/rigs/manifest.json

Tự động: tách alpha có khử viền trắng, tìm điểm khớp (cổ, vai, hông, chỗ cầm vũ khí) từ hình dạng mảnh,
ráp theo mẫu xương chibi, thu nhỏ, đóng gói atlas. Chỉnh tay bằng "overrides" trong rig-map.json:
  "overrides": { "<bone>": { "pivot": [dx, dy], "pos": [dx, dy], "rot": độ, "z": số } }
  pivot cộng theo tỷ lệ kích thước mảnh; pos cộng theo tỷ lệ kích thước thân (torso).
Đặt biến môi trường RIG_DEBUG=1 để ghi thêm art/work/<id>/debug_weapon.png (điểm ảnh của vũ khí: tím là phần lấy từ hình mẫu,
đỏ là phần sáng màu trong đó, xanh là phần lấp bằng mảnh) và debug_trim.png (bước siết cán: đỏ là điểm bị cắt).
"""
import json
import math
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

TARGET_HEIGHT = 460      # chiều cao nhân vật trong atlas (pixel), đủ nét cho cut-in
PAD = 3
EDGE_BAND = 2            # số pixel viền được khử nền trắng
HOLE_WHITE_MIN = 225     # vùng gần trắng bị kẹp kín (khe giữa lông, tóc) và rộng hơn HOLE_AREA thì coi là nền
HOLE_SAT = 30
HOLE_AREA = 800          # lòng trắng mắt lớn nhất đo được khoảng 260 px, khe lông mũ Lữ Bố khoảng 3000 px
HOLE_BG_LUM = 249.5      # khe nền thật sáng trung bình 251,6 đến 252,7; áo trắng, lông quạt, lưỡi kiếm 242 đến 247,5
HOLE_BG_CHROMA = 4.0     # khe nền xám trung tính (lệch kênh khoảng 0,1), áo trắng ngả ấm (R hơn B 6 đến 9)

ROOT = Path(__file__).resolve().parents[2]


def load(hero):
    src = ROOT / 'art/source' / hero
    work = ROOT / 'art/work' / hero
    comps = {c['id']: c for c in json.loads((work / 'components.json').read_text(encoding='utf-8'))['components']}
    labels = np.load(work / 'labels.npy')
    rgb = np.asarray(Image.open(src / 'parts.png').convert('RGB')).astype(np.float32)
    rmap = json.loads((src / 'rig-map.json').read_text(encoding='utf-8'))
    # Chỉnh tay: "clear_holes": [[x0, y0, x1, y1], ...] theo tọa độ sheet. Khe trắng kín trùng màu nền trong hộp được bỏ dù
    # nhỏ hơn HOLE_AREA (lòng các khoen nhỏ trên tích trượng Đường Tăng, 30 đến 370 px). Đặt hộp sát vật cần đục để không đụng
    # lòng trắng mắt, áo trắng.
    for bx0, by0, bx1, by1 in rmap.get('clear_holes', []):
        c = rgb[by0:by1, bx0:bx1]
        white = (c.min(axis=2) >= HOLE_WHITE_MIN) & ((c.max(axis=2) - c.min(axis=2)) <= HOLE_SAT)
        labels[by0:by1, bx0:bx1][white] = 0
    return src, work, comps, labels, rgb, rmap


def cut_part(rgb, labels, comps, ids):
    """Trả về ảnh RGBA đã cắt sát và mask, cho một mảnh gồm một hoặc nhiều khối."""
    boxes = [comps[i]['bbox'] for i in ids]
    x0 = max(0, min(b[0] for b in boxes) - PAD); y0 = max(0, min(b[1] for b in boxes) - PAD)
    x1 = min(rgb.shape[1], max(b[2] for b in boxes) + PAD); y1 = min(rgb.shape[0], max(b[3] for b in boxes) + PAD)
    lab = labels[y0:y1, x0:x1]
    mask = np.isin(lab, [comps[i]['label'] for i in ids])
    c = rgb[y0:y1, x0:x1]
    rgba, mask = clean_region(c, mask)
    alpha = rgba[..., 3].astype(np.float32) / 255.0
    # Cắt sát theo alpha.
    ys, xs = np.nonzero(alpha > 0.02)
    ty0, ty1, tx0, tx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return rgba[ty0:ty1, tx0:tx1], mask[ty0:ty1, tx0:tx1]


def clean_region(c, mask):
    """Bỏ khe trắng bị kẹp kín và khử viền trắng ở mép. Trả RGBA uint8 cùng kích thước và mask đã sửa."""
    mask = mask.copy()
    # Khe trắng tinh bị kẹp kín (giữa lông, giữa tóc): bỏ nếu đủ rộng. Lòng trắng mắt nhỏ nên được giữ.
    # Chỉ xóa khe có màu trùng nền (trung bình khoảng 252, xám trung tính). Áo trắng, lông quạt, lưỡi kiếm sáng màu cũng
    # là mảng trắng kẹp kín rộng hơn ngưỡng nhưng tối hơn và ngả ấm (khoảng 246, 241, 238): xóa là thủng áo Gia Cát Lượng.
    white = mask & (c.min(axis=2) >= HOLE_WHITE_MIN) & ((c.max(axis=2) - c.min(axis=2)) <= HOLE_SAT)
    wl, n = ndimage.label(white)
    if n:
        idx = np.arange(1, n + 1)
        areas = ndimage.sum(white, wl, index=idx)
        lum = ndimage.mean(c.mean(axis=2), wl, index=idx)
        chroma = ndimage.mean(c.max(axis=2) - c.min(axis=2), wl, index=idx)
        for k, (a, l_, ch) in enumerate(zip(areas, lum, chroma), start=1):
            if a > HOLE_AREA and l_ >= HOLE_BG_LUM and ch <= HOLE_BG_CHROMA:
                mask[wl == k] = False
    # Khử viền: dải ngoài cùng là chỗ viền đen hòa vào nền trắng; tính alpha theo độ tối và tách màu khỏi nền trắng.
    inner = ndimage.binary_erosion(mask, iterations=EDGE_BAND)
    band = mask & ~inner
    lum = c.mean(axis=2)
    alpha = mask.astype(np.float32)
    a_band = np.clip((255.0 - lum) / 200.0, 0.0, 1.0)
    alpha[band] = a_band[band]
    out = c.copy()
    safe = np.maximum(alpha, 1e-3)[..., None]
    unmixed = (c - (1.0 - alpha[..., None]) * 255.0) / safe
    out[band] = np.clip(unmixed[band], 0, 255)
    rgba = np.dstack([out, alpha * 255.0]).astype(np.uint8)
    return rgba, mask


def segment(A, rows):
    """Chỉ giữ các hàng [r0, r1) của mảnh (alpha 0 ở ngoài), giữ nguyên hệ tọa độ để ma trận vẫn đúng."""
    if not rows:
        return A
    out = A.copy()
    out[:max(0, int(round(rows[0]))), :, 3] = 0
    out[int(round(rows[1])):, :, 3] = 0
    return out


def mean_x(mask, r0, r1):
    rows = mask[max(0, r0):max(r0 + 1, r1)]
    ys, xs = np.nonzero(rows)
    return float(xs.mean()) if len(xs) else mask.shape[1] / 2


def side_x(mask, r0, r1, right):
    rows = mask[max(0, r0):max(r0 + 1, r1)]
    cols = np.nonzero(rows.any(axis=0))[0]
    if not len(cols):
        return mask.shape[1] / 2
    return float(cols.max() if right else cols.min())


def build(hero):
    src, work, comps, labels, rgb, rmap = load(hero)
    if (work / 'fit.json').exists() and not rmap.get('template_layout'):
        fit = json.loads((work / 'fit.json').read_text(encoding='utf-8'))
        return build_composite(hero, src, work, comps, labels, rgb, rmap, fit)
    parts = {}
    for name, ids in rmap['parts'].items():
        img, mask = cut_part(rgb, labels, comps, ids)
        parts[name] = {'img': img, 'mask': mask, 'w': img.shape[1], 'h': img.shape[0]}
    T = parts['torso']; H = parts['head']; FA = parts['frontArm']; BA = parts['backArm']; FL = parts['frontLeg']; BL = parts['backLeg']; W = parts['weapon']
    tw, th = T['w'], T['h']
    ov = rmap.get('overrides', {})

    bones = {}
    def bone(name, parent, pivot, pos, z, rot=0.0):
        o = ov.get(name, {})
        p = parts.get(name)
        if p and 'pivot' in o:
            pivot = (pivot[0] + o['pivot'][0] * p['w'], pivot[1] + o['pivot'][1] * p['h'])
        if 'pos' in o:
            pos = (pos[0] + o['pos'][0] * tw, pos[1] + o['pos'][1] * th)
        bones[name] = {'name': name, 'parent': parent, 'frame': name if p else None,
                       'pivot': [float(pivot[0]), float(pivot[1])], 'pos': [float(pos[0]), float(pos[1])],
                       'rot': float(o.get('rot', rot)), 'z': int(o.get('z', z))}

    # Chân: điểm xoay ở hông (tâm phần trên), bàn chân chạm y = 0.
    def leg_pivot(L):
        top = int(L['h'] * 0.16)
        return (mean_x(L['mask'], 0, top), L['h'] * 0.1)
    flp, blp = leg_pivot(FL), leg_pivot(BL)
    hip_y = -((FL['h'] - flp[1]) + (BL['h'] - blp[1])) / 2
    # Thân: điểm xoay ở hông, gần đáy thân; phần váy, giáp dưới phủ lên đầu chân.
    torso_pivot = (mean_x(T['mask'], int(th * 0.8), th), th * 0.84)
    neck = (mean_x(T['mask'], 0, int(th * 0.08)), th * 0.05)
    sh_y0, sh_y1 = int(th * 0.06), int(th * 0.3)
    front_sh = (side_x(T['mask'], sh_y0, sh_y1, True) - tw * 0.13, th * 0.18)
    back_sh = (side_x(T['mask'], sh_y0, sh_y1, False) + tw * 0.13, th * 0.18)
    rel = lambda p: (p[0] - torso_pivot[0], p[1] - torso_pivot[1])

    def arm_pivot(A):
        return (mean_x(A['mask'], 0, int(A['h'] * 0.18)), A['h'] * 0.1)
    fap, bap = arm_pivot(FA), arm_pivot(BA)
    fist = (mean_x(FA['mask'], int(FA['h'] * 0.72), FA['h']), FA['h'] * 0.84)
    head_pivot = (mean_x(H['mask'], H['h'] - int(th * 0.08), H['h']), H['h'] - th * 0.07)
    gy = int(W['h'] * rmap.get('grip', 0.55))
    grip = (mean_x(W['mask'], gy - 4, gy + 4), float(gy))

    bone('root', None, (0, 0), (0, 0), 0)
    bone('backLeg', 'root', blp, (-tw * 0.17, hip_y), 0)
    bone('frontLeg', 'root', flp, (tw * 0.17, hip_y), 1)
    bone('torso', 'root', torso_pivot, (0, hip_y + th * 0.04), 2)
    # Tư thế nghỉ: tay trước đưa ra trước để vũ khí không che mặt, cán nghiêng nhẹ về phía trước (giống hình mẫu).
    bone('backArm', 'torso', bap, rel(back_sh), -1, rot=8)
    bone('head', 'torso', head_pivot, rel(neck), 1)
    bone('frontArm', 'torso', fap, rel(front_sh), 2, rot=-28)
    bone('weapon', 'frontArm', grip, (fist[0] - fap[0], fist[1] - fap[1]), -1, rot=38)

    # Chiều cao nhân vật ở tư thế nghỉ, tính bằng dựng thử.
    world = compute_world(bones)
    top = min(world_bounds(bones[n], parts[n], world[n])[1] for n in parts)
    height_src = -top
    s = TARGET_HEIGHT / height_src

    # Thu nhỏ mảnh và tọa độ.
    scaled = {}
    for n, p in parts.items():
        im = Image.fromarray(p['img'])
        im = im.resize((max(1, round(p['w'] * s)), max(1, round(p['h'] * s))), Image.LANCZOS)
        scaled[n] = im
    for b in bones.values():
        b['pivot'] = [round(b['pivot'][0] * s, 2), round(b['pivot'][1] * s, 2)]
        b['pos'] = [round(b['pos'][0] * s, 2), round(b['pos'][1] * s, 2)]

    write_outputs(hero, work, bones, scaled)


def write_outputs(hero, work, bones, scaled, compare=None, draw=None, two_hand=False, bow=None):
    out = ROOT / 'apps/game/public/rigs' / hero
    out.mkdir(parents=True, exist_ok=True)
    frames, size = pack(scaled)
    atlas = Image.new('RGBA', size, (0, 0, 0, 0))
    for n, (x, y) in frames.items():
        atlas.paste(scaled[n], (x, y))
    atlas.save(out / 'atlas.webp', 'WEBP', quality=92, method=6)
    sheet = {'frames': {n: {'frame': {'x': x, 'y': y, 'w': scaled[n].width, 'h': scaled[n].height}, 'rotated': False, 'trimmed': False,
                            'spriteSourceSize': {'x': 0, 'y': 0, 'w': scaled[n].width, 'h': scaled[n].height},
                            'sourceSize': {'w': scaled[n].width, 'h': scaled[n].height}} for n, (x, y) in frames.items()},
             'meta': {'image': 'atlas.webp', 'format': 'RGBA8888', 'size': {'w': size[0], 'h': size[1]}, 'scale': '1'}}
    (out / 'atlas.json').write_text(json.dumps(sheet, indent=1), encoding='utf-8')
    order = ['root', 'backLeg', 'frontLeg', 'torso', 'backArm', 'backFore', 'head', 'frontArm', 'frontCap', 'frontFore', 'weapon']
    rig = {'id': hero, 'height': TARGET_HEIGHT, 'atlas': 'atlas.json',
           'bones': [{k: v for k, v in bones[n].items() if v is not None} for n in order if n in bones]}
    if draw:
        rig['draw'] = draw
    if two_hand:
        # Chỉnh tay: "two_hand": true trong rig-map.json cho vũ khí cán dài; đòn đánh có grip2 thì tay kia nắm lên cán.
        rig['twoHand'] = True
    if bow:
        rig['bow'] = bow
        aw = np.asarray(scaled['weapon'])[..., 3]
        for key in ('top', 'bottom'):
            x, y = bow[key]
            # Soát: hai đầu dây phải nằm trong đầu bịt cung (điểm đặc trong frame weapon).
            print(f'  dây cung {key} {bow[key]} alpha {int(aw[int(y), int(x)]) if 0 <= y < aw.shape[0] and 0 <= x < aw.shape[1] else -1}')
    (out / 'rig.json').write_text(json.dumps(rig, indent=1, ensure_ascii=False), encoding='utf-8')

    manifest_path = ROOT / 'apps/game/public/rigs/manifest.json'
    ids = json.loads(manifest_path.read_text(encoding='utf-8')) if manifest_path.exists() else []
    if hero not in ids:
        ids.append(hero)
    manifest_path.write_text(json.dumps(sorted(ids)), encoding='utf-8')

    render_preview(rig, scaled, work / 'preview.png')
    if compare:
        compare(rig, scaled)
    kb = (out / 'atlas.webp').stat().st_size / 1024
    print(f'{hero}: atlas {size[0]}x{size[1]} {kb:.0f} KB, cao {TARGET_HEIGHT}px')


FILL_HIDDEN = {'torso', 'backLeg', 'frontLeg', 'backArm', 'backFore'}
ARMS = (('frontArm', 'frontFore'), ('backArm', 'backFore'))   # (bắp tay, cẳng tay)

PARENT = {'backLeg': 'root', 'frontLeg': 'root', 'torso': 'root', 'backArm': 'torso', 'backFore': 'backArm',
          'head': 'torso', 'frontArm': 'torso', 'frontFore': 'frontArm', 'weapon': 'frontFore'}


def draw_list(order, fp):
    """Thứ tự vẽ phẳng (dưới lên trên), độc lập với cây xương như slot của Spine, suy từ phân tích che khuất.
    Nhờ tách khỏi cây xương, bắp tay có thể nằm sau thân trong khi cẳng tay của nó vẫn ở trước."""
    def above(a, b, default):
        if f'{a}>{b}' in order:
            return order[f'{a}>{b}']
        if f'{b}>{a}' in order:
            return not order[f'{b}>{a}']
        return default
    seq = ['backLeg', 'frontLeg', 'torso'] if above('torso', 'frontLeg', True) else ['backLeg', 'torso', 'frontLeg']

    def put_before_torso(items):
        i = seq.index('torso')
        seq[i:i] = items
    back = ['backArm', 'backFore']   # cẳng tay đè lên bắp tay, che chỗ nối ở khuỷu
    # Bắp tay chồng lên thân quá ít để phân xử thì hỏi cẳng tay.
    back_above = above('backArm', 'torso', None)
    fore_above = above('backFore', 'torso', None)
    if back_above is None:
        back_above = bool(fore_above)
    if back_above:
        seq.extend(back)
    elif fore_above:
        # Bắp tay khuất dưới giáp vai của thân nhưng cẳng tay, nắm đấm nằm trước vạt áo (Chu Du): tách hai đoạn. Xếp chung sau
        # thân thì vạt áo trên sheet phủ lên nắm đấm, thân giữ luôn nắm đấm, vung tay là còn một nắm đấm dính trên bụng.
        put_before_torso(['backArm'])
        seq.append('backFore')
    else:
        put_before_torso(back)
    seq.append('head')
    # Vũ khí đang cầm luôn nằm dưới nắm tay (ngón tay ôm lấy cán). Phân tích che khuất giữa hai mảnh ở chỗ này không
    # đáng tin vì nắm tay vẽ khác hình mẫu; để vũ khí đè lên thì vũ khí ôm luôn mẩu da tay và lỗ dưới nắm tay không được lấp.
    fore = ['weapon', 'frontFore']
    # Tay cầm vũ khí ở trước thân và trước cả đầu để đòn đánh nhìn thấy được, trừ khi hình mẫu vẽ nó khuất sau thân.
    # Nắm tay và vũ khí đang cầm luôn ở trên thân: cán vũ khí trong hình mẫu luôn nằm trước áo, xếp sau thân thì khúc cán
    # đè lên áo bị giao cho thân, vung đi là đứt.
    if fp.get('frontArm', {}).get('front', above('frontArm', 'torso', True)):
        seq.extend(['frontArm'] + fore)
    else:
        put_before_torso(['frontArm'])
        seq.extend(fore)
    return [b for b in seq if b in fp]


def joint_points(fp, parts):
    """Khớp của từng xương trong hệ hình mẫu: hông của thân, cổ, vai, hông của chân, chỗ cầm vũ khí."""
    def aff(f):
        return np.vstack([np.array(f['matrix'], dtype=np.float64), [0, 0, 1]])
    pts = {}
    for bone, f in fp.items():
        if 'joint' in f:
            pts[bone] = tuple(f['joint'])
            continue
        P = parts[f['part']]
        m = P[..., 3] > 128
        h = m.shape[0]
        if bone == 'torso':
            pv = (mean_x(m, int(h * 0.8), h), h * 0.84)
        elif bone == 'head':
            pv = (mean_x(m, h - max(4, int(h * 0.06)), h), h * 0.95)
        elif bone in ('frontArm', 'backArm'):
            pv = (mean_x(m, 0, int(h * 0.18)), h * 0.1)
        elif bone in ('frontLeg', 'backLeg'):
            pv = (mean_x(m, 0, int(h * 0.16)), h * 0.1)
        else:
            pts[bone] = tuple(fp['weapon']['hand'])
            continue
        q = aff(f) @ np.array([pv[0], pv[1], 1.0])
        pts[bone] = (float(q[0]), float(q[1]))
    return pts


def match_tone(warped, ref_rgba, overlap):
    """Chỉnh màu mảnh cho khớp hình mẫu bằng hệ số nhân từng kênh, đo ở vùng mảnh trùng phần nhìn thấy của chính nó.
    Mảnh vẽ riêng hay lệch tông (prompt cũ dặn tay, chân sau tối hơn); không chỉnh thì cử động là lộ mảng tối."""
    out = warped.copy()
    if overlap.sum() < 200:
        return out
    g = warped[..., :3][overlap].astype(np.float32)
    r = ref_rgba[..., :3][overlap].astype(np.float32)
    gain = np.clip((r.mean(axis=0) + 1.0) / (g.mean(axis=0) + 1.0), 0.7, 1.8)
    # Hệ số các kênh lệch nhau quá nhiều là mảnh đặt lệch (tay áo đỏ đè lên vạt áo xanh), không phải lệch tông: chỉnh như
    # vậy xoay luôn sắc độ, chỏm vai xanh của Lưu Bị thành xanh nõn chuối. Khi đó chỉ chỉnh độ sáng. Lô 1 lệch tối đa 1,32 lần.
    if gain.max() / gain.min() > 1.4:
        gain = np.full(3, float(gain.mean()))
    if os.environ.get('RIG_DEBUG'):
        print('    chỉnh tông', np.round(gain, 2), 'trên', int(overlap.sum()), 'điểm')
    out[..., :3] = np.clip(warped[..., :3].astype(np.float32) * gain, 0, 255).astype(np.uint8)
    return out


def near_diff(warped, ref_f, rad):
    """Sai màu nhỏ nhất giữa mỗi điểm hình mẫu và các điểm của mảnh trong ô lân cận bán kính rad (bước 2 px).
    Điểm không có mảnh nào gần thì coi là 255."""
    H, W = ref_f.shape[:2]
    best = np.full((H, W), 255.0, np.float32)
    rgb = warped[..., :3].astype(np.float32)
    on = warped[..., 3] > 128
    for dy in range(-rad, rad + 1, 2):
        for dx in range(-rad, rad + 1, 2):
            sh = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            ok = np.roll(np.roll(on, dy, axis=0), dx, axis=1)
            d = np.abs(sh - ref_f).mean(axis=2)
            best = np.where(ok & (d < best), d, best)
    return best


def build_composite(hero, src, work, comps, labels, rgb, rmap, fit):
    """Dựng rig mà tư thế nghỉ trùng art gốc: mọi phần nhìn thấy lấy điểm ảnh từ hình mẫu, giao cho mảnh nằm trên
    cùng ở chỗ đó; phần bị che (chỉ lộ khi cử động) lấp bằng mảnh vẽ riêng đã đặt đúng vị trí."""
    fp = fit['parts']
    x0, y0, x1, y1 = fit['reference']['bbox']
    W, H = x1 - x0, y1 - y0
    ref_id = rmap.get('reference', max(comps, key=lambda c: comps[c]['area']))
    rmask0 = labels[y0:y1, x0:x1] == comps[ref_id]['label']
    ref_rgba, rmask = clean_region(rgb[y0:y1, x0:x1], rmask0)
    rmask = ref_rgba[..., 3] > 8
    parts = {name: cut_part(rgb, labels, comps, ids)[0] for name, ids in rmap['parts'].items()}
    warped = {b: cv2.warpAffine(segment(parts[f['part']], f.get('rows')), np.array(f['matrix']), (W, H), flags=cv2.INTER_LINEAR,
                                borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0)) for b, f in fp.items()}
    seq = rmap.get('draw') or draw_list(fit.get('order', {}), fp)   # chỉnh tay: "draw": [...] trong rig-map.json
    rank = {b: i for i, b in enumerate(seq)}

    # Chủ sở hữu từng điểm ảnh: mảnh nằm trên cùng mà vùng (co 2 px) phủ điểm đó; điểm chưa ai phủ giao cho mảnh gần nhất.
    owner = np.full((H, W), -1, np.int32)
    kernel = np.ones((3, 3), np.uint8)
    held_behind = rank['frontArm'] < rank['torso']
    held_ik = fp.get('frontArm', {}).get('method') == 'ik' and not held_behind
    # Tay nằm sau thân lúc nghỉ thì phần bị che phải lấp đủ, vì khi ra đòn nó được đưa ra trước thân.
    fill_hidden = FILL_HIDDEN | ({'frontArm', 'frontFore'} if held_behind else set())
    for b in seq:
        # Tay cầm vũ khí nhận điểm ảnh ở bước riêng bên dưới (dải quanh xương bắp tay, cẳng tay).
        if held_ik and b in ('frontArm', 'frontFore'):
            continue
        core = cv2.erode((warped[b][..., 3] > 128).astype(np.uint8), kernel, iterations=2) > 0
        owner[core & rmask] = rank[b]
    un = rmask & (owner < 0)
    if un.any():
        dist = np.stack([ndimage.distance_transform_edt(~(warped[b][..., 3] > 128)) for b in seq])
        owner[un] = np.argmin(dist, axis=0)[un]
    owner_override = rmap.get('owner_boxes', {})   # chỉnh tay: {"head": [[x0,y0,x1,y1], ...]} theo tọa độ hình mẫu
    for b, boxes in owner_override.items():
        for bx0, by0, bx1, by1 in boxes:
            sub = owner[by0:by1, bx0:bx1]
            m = rmask[by0:by1, bx0:bx1]
            sub[m] = rank[b]

    joints = joint_points(fp, parts)
    # Tay cầm vũ khí: mỗi đoạn nhận dải quanh xương của nó (vai tới khuỷu, khuỷu tới bàn tay) cộng phần lõi của mảnh
    # đã đặt theo IK, trừ vùng đầu. Cẳng tay vẽ trên bắp tay nên giao sau, thắng ở chỗ chồng nhau.
    # Điểm ảnh mà mảnh vũ khí giải thích tốt hơn mảnh cẳng tay thì thuộc về vũ khí, kể cả cán sát nắm tay.
    # Cán chỉ rộng chừng 10 px, mảnh lệch vài px là so màu trượt hết, nên so với điểm khớp nhất trong ô lân cận 4 px.
    ref_f = ref_rgba[..., :3].astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    # Tướng tay không (Lưu Bị) không có vũ khí: bỏ qua mọi bước giao điểm ảnh cho vũ khí, hai tay đều là tay buông.
    has_weapon = 'weapon' in fp
    hx, hy = joints['weapon'] if has_weapon else fp['frontFore'].get('hand', joints['frontFore'])
    # Khối nắm tay: điểm màu da quanh chỗ cầm (màu da lấy từ nắm đấm ở đáy mảnh tay), đóng kín cả viền tối giữa
    # các ngón, nới thêm 3 px cho viền ngoài. Mọi bước giao điểm ảnh cho vũ khí đều tránh khối này.
    fist = np.zeros((H, W), bool)
    skin_like = np.zeros((H, W), bool)
    arm_part = parts[fp['frontFore']['part']]
    fist_px = arm_part[int(arm_part.shape[0] * 0.84):]
    fist_rgb = fist_px[..., :3][fist_px[..., 3] > 128].astype(np.float32)
    fist_rgb = fist_rgb[fist_rgb.mean(axis=1) > 70]   # bỏ viền đen
    if has_weapon and len(fist_rgb) > 30:
        skin = np.median(fist_rgb, axis=0)
        skin_like = np.linalg.norm(ref_f - skin, axis=2) <= 45
        fist = ndimage.binary_closing(skin_like & ((xx - hx) ** 2 + (yy - hy) ** 2 <= 55 ** 2) & rmask, iterations=4)
        fist = ndimage.binary_fill_holes(fist)
        lab, n = ndimage.label(fist)
        if n:
            areas = ndimage.sum(fist, lab, index=np.arange(1, n + 1))
            fist = lab == (int(np.argmax(areas)) + 1)
        fist = cv2.dilate(fist.astype(np.uint8), kernel, iterations=3) > 0
    weapon_fit = np.zeros((H, W), bool)
    if has_weapon:
        dw = near_diff(warped['weapon'], ref_f, 4)
        # Đối thủ: các mảnh khác. Viền áo sát cán (cùng tông sáng với vệt bóng trên cán) phải thuộc về thân.
        rivals = [b for b in seq if b != 'weapon']
        dr = np.stack([near_diff(warped[b], ref_f, 2) for b in rivals])
        dother = dr.min(axis=0)
        near_w = cv2.dilate((warped['weapon'][..., 3] > 128).astype(np.uint8), kernel, iterations=5) > 0
        weapon_fit = near_w & rmask & (dw < 38) & (dw < dother - 8) & (owner != rank['head']) & ~fist
        owner[weapon_fit] = rank['weapon']
        # Ngược lại: điểm đang thuộc vũ khí (do mảnh vũ khí trên sheet phủ hơi rộng) mà một mảnh khác giải thích rõ ràng tốt hơn
        # (mẩu da nắm tay, viền áo) thì trả về mảnh đó, để vũ khí vung đi không kéo theo.
        best_rival = np.array([rank[b] for b in rivals])[dr.argmin(axis=0)]
        give_back = (owner == rank['weapon']) & (dother < 30) & (dother < dw - 10)
        owner[give_back] = best_rival[give_back]
        # Điểm vũ khí không giải thích được (mẩu ngón tay, mép áo mà mảnh vẽ khác) nằm sát mảnh khác: trả về mảnh gần nhất.
        # Chỉ xét trong 8 px quanh mảnh khác để không lột mất chi tiết lưỡi kích, lá tre ở xa thân.
        others = (owner >= 0) & (owner != rank['weapon'])
        dist, (iy, ix) = ndimage.distance_transform_edt(~others, return_indices=True)
        bad = (owner == rank['weapon']) & (dw > 45) & (dist <= 8)
        owner[bad] = owner[iy[bad], ix[bad]]
    if held_ik:
        head_zone = cv2.dilate((warped['head'][..., 3] > 128).astype(np.uint8), kernel, iterations=4) > 0
        r = max(8.0, fp['frontArm'].get('width', 60) * 0.32)
        for b, a, c in (('frontArm', joints['frontArm'], joints['frontFore']), ('frontFore', joints['frontFore'], (hx, hy))):
            vx, vy = c[0] - a[0], c[1] - a[1]
            t = np.clip(((xx - a[0]) * vx + (yy - a[1]) * vy) / max(1e-6, vx * vx + vy * vy), 0, 1)
            d2 = (xx - (a[0] + t * vx)) ** 2 + (yy - (a[1] + t * vy)) ** 2
            core = cv2.erode((warped[b][..., 3] > 128).astype(np.uint8), kernel, iterations=2) > 0
            take = ((d2 <= r * r) | core) & rmask & ~head_zone & ~weapon_fit
            owner[take] = rank[b]
    # Mỗi đoạn tay chỉ giữ điểm ảnh trong ống bao quanh xương của nó (vai tới khuỷu, khuỷu tới mút nắm đấm), bán kính nửa
    # bề ngang tay. Vạt áo, đuôi dải lụa nằm sát nắm tay buông mà mảnh phủ lên thì trả về mảnh gần nhất không phải tay,
    # để tay vung đi không kéo theo một mảnh áo.
    arm_bones = [b for b in ('backArm', 'backFore', 'frontArm', 'frontFore') if b in fp]
    arm_rank = {rank[b] for b in arm_bones}
    yy2, xx2 = np.mgrid[0:H, 0:W]
    outside = np.zeros((H, W), bool)
    for up, fore in ARMS:
        if up not in fp or fore not in fp or 'tip' not in fp[fore]:
            continue
        rr = max(10.0, fp[up].get('width', 60) * 0.55)
        for b, a_, c_ in ((up, joints[up], joints[fore]), (fore, joints[fore], tuple(fp[fore]['tip']))):
            vx, vy = c_[0] - a_[0], c_[1] - a_[1]
            t_raw = ((xx2 - a_[0]) * vx + (yy2 - a_[1]) * vy) / max(1e-6, vx * vx + vy * vy)
            t = np.clip(t_raw, 0, 1)
            inside = (xx2 - (a_[0] + t * vx)) ** 2 + (yy2 - (a_[1] + t * vy)) ** 2 <= rr * rr
            if b == fore:
                # Đầu ống phía nắm đấm phẳng (chỉ nới 6 px): vạt áo, dải lụa ngay dưới nắm tay buông không bị ôm theo.
                inside &= t_raw <= 1.0 + 6.0 / max(1.0, math.hypot(vx, vy))
            outside |= (owner == rank[b]) & ~inside & ~fist
    if outside.any():
        keep = (owner >= 0) & ~np.isin(owner, list(arm_rank))
        _, (iy, ix) = ndimage.distance_transform_edt(~keep, return_indices=True)
        owner[outside] = owner[iy[outside], ix[outside]]

    # Tay: điểm đang thuộc một đoạn tay mà thân hoặc chân giải thích rõ ràng tốt hơn (mép vạt áo, viền áo nằm dưới nắm tay
    # buông) thì trả về thân, chân. Không thì đánh trúng đòn, tay vung ra kéo theo một mảnh áo.
    body = [b for b in ('torso', 'frontLeg', 'backLeg') if b in warped]
    dbody = np.stack([near_diff(warped[b], ref_f, 2) for b in body])
    body_best = np.array([rank[b] for b in body])[dbody.argmin(axis=0)]
    dbody_min = dbody.min(axis=0)
    for b in ('backArm', 'backFore', 'frontArm', 'frontFore'):
        if b not in warped:
            continue
        mine = owner == rank[b]
        if not mine.any():
            continue
        darm = near_diff(warped[b], ref_f, 2)
        back = mine & (dbody_min < 28) & (dbody_min < darm - 12) & ~fist
        owner[back] = body_best[back]
    # Bắp tay cầm vũ khí ở trước thân ôm ống quanh xương nên ôm luôn mép áo sát tay (Gia Cát Lượng: mép áo khoác trắng viền
    # xanh sát tay áo chàm). So vị trí với mảnh thân không bắt được vì mảnh thân lệch vài px. So bảng màu: điểm sáng
    # không trùng màu nào của đoạn bắp tay (lấy đúng các hàng của đoạn đó, không lẫn cổ tay áo) mà trùng màu mảnh thân thì
    # trả về thân. Bỏ qua điểm tối (viền đen, bóng) vì mảnh nào cũng có.
    if held_ik:
        def palette(img, rows=None):
            a = segment(img, rows)
            px = a[..., :3][a[..., 3] > 200].astype(np.float32)
            px = px[px.mean(axis=1) > 70]
            return px[:: max(1, len(px) // 600)]
        fa = fp['frontArm']
        pal_up = palette(parts[fa['part']], fa.get('rows'))
        pal_tor = palette(parts[fp['torso']['part']])
        cand = (owner == rank['frontArm']) & (ref_f.mean(axis=2) > 120)   # chỉ điểm sáng: mép áo trắng, viền xanh; giáp đỏ tối Lữ Bố giữ nguyên
        cy_, cx_ = np.nonzero(cand)
        if len(cy_) and len(pal_up) and len(pal_tor):
            col = ref_f[cy_, cx_]
            d_up = np.full(len(col), 1e9, np.float32)
            d_to = np.full(len(col), 1e9, np.float32)
            for i in range(0, len(col), 4000):
                c = col[i:i + 4000][:, None, :]
                d_up[i:i + 4000] = np.abs(c - pal_up[None]).mean(axis=2).min(axis=1)
                d_to[i:i + 4000] = np.abs(c - pal_tor[None]).mean(axis=2).min(axis=1)
            off_pal = (d_up > 35) & (d_to < 18)
            # Chỉ nhận khối liền từ 60 điểm chạm vùng thân: mép áo là dải liền sát thân, còn chấm vàng rải rác trên giáp tay
            # Lữ Bố (màu vàng không có trên bắp tay trần trên sheet) vẫn là của tay.
            m = np.zeros((H, W), bool)
            m[cy_[off_pal], cx_[off_pal]] = True
            lab, n = ndimage.label(m, structure=np.ones((3, 3), bool))
            near_torso = cv2.dilate((owner == rank['torso']).astype(np.uint8), kernel, iterations=1) > 0
            take_back = np.zeros((H, W), bool)
            for i, sl in enumerate(ndimage.find_objects(lab), start=1):
                comp = lab[sl] == i
                if comp.sum() >= 60 and near_torso[sl][comp].any():
                    take_back[sl] |= comp
            if os.environ.get('RIG_DEBUG'):
                print(f'  bắp tay trả mép áo khác màu về thân: {int(take_back.sum())} trong {int(off_pal.sum())} điểm')
            owner[take_back] = rank['torso']
    # Bắp tay cầm vũ khí xếp sau thân (Chu Du: bắp tay nằm dưới giáp vai): mảnh thân rộng phủ qua tay áo nên thân giữ
    # luôn tay áo, vung tay đi còn trơ vụn tay áo ở mép thân. Điểm trong mảnh bắp tay đã đặt mà bắp tay giải thích rõ ràng
    # tốt hơn thân thì trả cho bắp tay; mép thân ở đó thành chỗ trống, đúng dáng thân trong hình mẫu.
    if held_behind and 'frontArm' in warped:
        up_core = cv2.erode((warped['frontArm'][..., 3] > 128).astype(np.uint8), kernel, iterations=2) > 0
        dup = near_diff(warped['frontArm'], ref_f, 2)
        dtor = dbody[body.index('torso')]
        gain = (owner == rank['torso']) & up_core & (dup < 28) & (dup < dtor - 12)
        if os.environ.get('RIG_DEBUG'):
            print(f'  bắp tay sau thân nhận lại {int(gain.sum())} điểm tay áo từ thân')
        owner[gain] = rank['frontArm']

    # Hành lang cán quanh nắm tay: dọc trục vũ khí, trong bề ngang cán, cách bàn tay tới 70 px. Điểm nào trong đó không mang
    # màu da (của nắm tay) là cán, thuộc về vũ khí. Không có bước này, vòng tròn bàn tay giữ lại một mẩu cán ngay dưới nắm,
    # vũ khí xoay đi thì mẩu cán vẫn dính trên tay.
    wm = warped['weapon'][..., 3] > 128 if has_weapon else np.zeros((H, W), bool)
    grip_info = None
    if wm.sum() > 100:
        ys_, xs_ = np.nonzero(wm)
        pts = np.stack([xs_, ys_], 1).astype(np.float64)
        _, _, vt = np.linalg.svd(pts - pts.mean(0), full_matrices=False)
        ax, ay = vt[0]
        along = (xx - hx) * ax + (yy - hy) * ay
        perp = -(xx - hx) * ay + (yy - hy) * ax
        # Điểm xoay của vũ khí đặt ở tâm lỗ nắm: chiếu trọng tâm khối nắm tay lên đường giữa cán (đường giữa đo ở hai đoạn
        # 30 đến 70 px trên, dưới chỗ cầm). Chỗ cầm dò bằng màu da hay rơi vào mép nắm tay (Lữ Bố: góc dưới phía ngón út,
        # lệch tâm 20 đến 30 px dọc cán); lúc nghỉ không thấy gì, nhưng khi cổ tay bẻ (ném, niệm chú, tối đa 40 độ) cán quay
        # quanh một điểm ở mép nên quét ra rìa nắm tay, trông như không cầm. Xoay quanh tâm thì cán luôn xuyên giữa nắm tay.
        # Chỉ đổi điểm xoay (pivot và pos đổi cùng nhau), tư thế nghỉ giữ nguyên.
        # Tính ở bước dựng xương (grip_info), khi đã biết điểm ảnh nào thật sự thuộc vũ khí.
        if fist.any():
            core_f = cv2.erode(fist.astype(np.uint8), kernel, iterations=3) > 0
            fy, fx = np.nonzero(core_f if core_f.any() else fist)
            grip_info = (float(fx.mean()), float(fy.mean()), ax, ay)
        band = wm & (np.abs(along) >= 30) & (np.abs(along) <= 70)
        half = float(np.clip(band.sum() / 80.0, 6, 30)) / 2 + 1
        # Hành lang không vượt quá hai đầu vũ khí: kiếm cầm ở chuôi chỉ có núm chuôi dưới nắm tay, đi tiếp xuống là vạt áo, chân.
        wa_all = along[wm]
        if fist.any():
            corridor = (np.abs(perp) <= half) & (np.abs(along) <= 70) & (along >= wa_all.min() - 3) & (along <= wa_all.max() + 3) \
                & rmask & ~skin_like & ~fist & (owner != rank['head'])
            owner[corridor] = rank['weapon']
            # Viền chuôi kiếm ngay dưới nắm tay nằm ngoài hành lang (bề ngang đo lẫn cả đốc kiếm) mà vẫn trong ống cẳng tay:
            # điểm của cẳng tay nằm trong mảnh vũ khí đã đặt, không mang màu da, ngoài khối nắm tay là vũ khí.
            stub = (owner == rank['frontFore']) & wm & ~skin_like & ~fist & (np.abs(along) <= 70)
            if os.environ.get('RIG_DEBUG'):
                print(f'  viền cán dính cẳng tay: {int(stub.sum())} điểm')
            owner[stub] = rank['weapon']

    # Khóa tay áp thêm một lần ở đây (và lần cuối như cũ): các bước chia tay theo xương, theo bảng màu dưới đây cần thấy giáp
    # vai, mép áo đã khóa về thân, không thì bảng màu bắp tay lẫn màu giáp vai.
    for b, boxes in rmap.get('lock_boxes', {}).items():
        for bx0, by0, bx1, by1 in boxes:
            sub = owner[by0:by1, bx0:bx1]
            sub[rmask[by0:by1, bx0:bx1]] = rank[b]

    def color_cut(band, sv, qv, pu, pl, light, pe):
        """Trong dải band, mỗi cột 2 px (theo qv) chọn chỗ cắt dọc sv sao cho điểm phía trước giống bảng màu pu (bắp tay), phía
        sau giống pl (cẳng tay) nhất; nét tối không tính, hòa thì cắt sớm nhất; làm mượt giữa các cột. Trả mặt nạ điểm thuộc
        cẳng tay trong dải và chỗ cắt đã làm mượt."""
        by_, bx_ = np.nonzero(band)
        col = ref_f[by_, bx_]
        # Trung bình 10 điểm gần nhất chứ không lấy điểm gần nhất: bảng màu lẫn vài điểm của đoạn kia (mép tay áo ló cạnh bao
        # tay) không làm hòa cả dải.
        du = np.sort(np.abs(col[:, None, :] - pu[None, :, :]).mean(axis=2), axis=1)[:, :10].mean(axis=1)
        dl = np.sort(np.abs(col[:, None, :] - pl[None, :, :]).mean(axis=2), axis=1)[:, :10].mean(axis=1)
        pref = np.where(light[by_, bx_], du - dl, 0.0)   # dương: giống cẳng tay
        sb, qb = sv[by_, bx_], np.floor(qv[by_, bx_] / 2).astype(int)
        cuts = {}
        for qi in np.unique(qb):
            sel_ = qb == qi
            ss, pp = sb[sel_], pref[sel_]
            order = np.argsort(ss)
            ss, pp = ss[order], pp[order]
            # Chi phí cắt trước điểm i: điểm phía trên giống cẳng tay cộng điểm phía dưới giống bắp tay.
            above_cost = np.concatenate([[0.0], np.cumsum(np.maximum(pp, 0))])
            below_cost = np.concatenate([np.cumsum(np.maximum(-pp, 0)[::-1])[::-1], [0.0]])
            cost = above_cost + below_cost
            i_ = int(np.argmin(cost))   # argmin lấy chỗ đầu tiên: hòa thì cắt cao nhất
            cuts[qi] = ss[i_] if i_ < len(ss) else ss[-1] + 1
        qs = sorted(cuts)
        vals = np.array([cuts[q_] for q_ in qs])
        sm_ = np.array([np.median(vals[max(0, i - 3):i + 4]) for i in range(len(vals))])
        cut_of = dict(zip(qs, sm_))
        cut_px = np.array([cut_of.get(q_, pe) for q_ in qb])
        tf = np.zeros_like(band)
        tf[by_, bx_] = sb >= cut_px
        return tf, sm_

    # Chia bắp tay, cẳng tay theo xương gần nhất. Ống bao quanh hai xương chồng nhau ở khuỷu, tay cầm vũ khí giải IK còn nhận
    # thêm phần lõi của mảnh đặt lệch, nên cẳng tay giữ những mẩu da của bắp tay và ngược lại (Trương Phi: một dải da
    # khuỷu thuộc cẳng tay); gập khuỷu là mẩu đó đi theo đoạn kia. Chia theo khoảng cách tới đoạn xương thì đường cắt luôn là
    # đường phân giác ở khuỷu, liền một nét. Khối nắm tay giữ nguyên cho cẳng tay.
    for up, fore in ARMS:
        if up not in rank or fore not in rank or fore not in joints or up not in joints:
            continue
        tip = tuple(fp[fore].get('tip') or fp[fore].get('hand') or joints[fore])
        segs = {}
        for b, a_, c_ in ((up, joints[up], joints[fore]), (fore, joints[fore], tip)):
            vx, vy = c_[0] - a_[0], c_[1] - a_[1]
            t = np.clip(((xx - a_[0]) * vx + (yy - a_[1]) * vy) / max(1e-6, vx * vx + vy * vy), 0, 1)
            segs[b] = (xx - (a_[0] + t * vx)) ** 2 + (yy - (a_[1] + t * vy)) ** 2
        arm_px = ((owner == rank[up]) | (owner == rank[fore])) & ~(fist if up == 'frontArm' else np.zeros_like(fist))
        # Chỉ chia lại trong vùng quanh khuỷu (bán kính bằng nửa đoạn ngắn hơn): điểm xa khuỷu giữ chủ cũ, không thì lót tay
        # áo, mẩu cán cạnh cẳng tay (Trư Bát Giới) bị kéo sang bắp tay vì hình học gần đoạn bắp tay hơn.
        ex_, ey_ = joints[fore]
        rad_ = 0.5 * min(math.hypot(joints[fore][0] - joints[up][0], joints[fore][1] - joints[up][1]),
                         math.hypot(tip[0] - ex_, tip[1] - ey_))
        arm_px &= (xx - ex_) ** 2 + (yy - ey_) ** 2 <= rad_ * rad_
        to_fore = arm_px & (segs[fore] < segs[up])
        # Tay gần thẳng lúc nghỉ (tay buông): khuỷu đặt theo tỉ lệ cố định có thể rơi giữa bao tay, cổ tay áo, và mép bao tay
        # thường xiên (Quan Vũ: nửa trên bao tay vàng thuộc bắp tay, gập khuỷu là bao tay gãy đôi). Cắt theo màu: bảng màu bắp
        # tay lấy ở khúc giữa bắp tay (15 đến 30% chiều dài tay phía trên khuỷu), bảng màu cẳng tay ở khúc giữa cẳng tay; trong
        # dải 12% quanh khuỷu, mỗi cột 2 px chọn chỗ cắt sao cho điểm phía trên giống bắp tay, phía dưới giống cẳng tay nhất
        # (nét tối không tính, hòa thì cắt cao nhất để nét viền mép bao tay đi theo cẳng tay), rồi làm mượt giữa các cột. Tâm xoay
        # ở khuỷu giữ nguyên. Hai bảng màu gần nhau (tay áo trơn một màu) thì giữ đường phân giác.
        a_, e_ = np.array(joints[up], float), np.array(joints[fore], float)
        tp_ = np.array(tip, float)
        u1, u2 = e_ - a_, tp_ - e_
        cosang = float(np.dot(u1, u2) / max(1e-6, np.linalg.norm(u1) * np.linalg.norm(u2)))
        if cosang > math.cos(math.radians(30)) and arm_px.sum() > 500:
            ax_ = (tp_ - a_) / max(1e-6, np.linalg.norm(tp_ - a_))
            sv = (xx - a_[0]) * ax_[0] + (yy - a_[1]) * ax_[1]
            qv = -(xx - a_[0]) * ax_[1] + (yy - a_[1]) * ax_[0]
            pe = float(np.dot(e_ - a_, ax_))
            L = float(np.linalg.norm(tp_ - a_))
            light = ref_f.mean(axis=2) > 32   # chỉ bỏ nét viền gần đen; tay áo xanh sẫm, bao tay xám vẫn tính

            def pal(lo, hi):
                m_ = arm_px & light & (sv >= lo) & (sv < hi)
                px_ = ref_f[m_]
                return px_[:: max(1, len(px_) // 300)]
            pu, pl = pal(pe - 0.3 * L, pe - 0.08 * L), pal(pe + 0.08 * L, pe + 0.3 * L)
            if len(pu) > 30 and len(pl) > 30:
                sep = float(np.abs(pu.mean(axis=0) - pl.mean(axis=0)).mean())
                band = arm_px & (np.abs(sv - pe) <= 0.12 * L)
                if sep > 30 and band.any():
                    tf, sm_ = color_cut(band, sv, qv, pu, pl, light, pe)
                    to_fore = arm_px & ((sv > pe + 0.12 * L) | (to_fore & ~band))
                    to_fore |= tf
                    if os.environ.get('RIG_DEBUG'):
                        print(f'  {up}: cắt khuỷu theo màu, lệch so với khuỷu {np.median(sm_) - pe:+.0f} px '
                              f'(từ {sm_.min() - pe:+.0f} tới {sm_.max() - pe:+.0f}), hai bảng màu cách {sep:.0f}')
        elif up == 'frontArm' and rmap.get('held_cut') == 'color' and arm_px.sum() > 500:
            # Chỉnh tay: "held_cut": "color" trong rig-map. Tay cầm vũ khí gập gần 90 độ có bao tay to (Nhị Lang Thần, Bạch Cốt
            # Tinh, cả): khuỷu IK rơi vào giữa bao tay, chia theo xương thì bắp tay giữ nửa bao tay, giơ tay là
            # một khúc bao tay treo trên bắp tay. Cắt theo màu như tay buông nhưng dọc trục cẳng tay: mép bao tay gần vuông góc
            # với cẳng tay, mỗi hàng 2 px song song cẳng tay chọn chỗ cắt giữa tay áo (bảng màu khúc giữa bắp tay) và bao tay
            # (khúc giữa cẳng tay), trong dải từ 40% cẳng tay phía sau khuỷu tới 25% phía trước.
            light = ref_f.mean(axis=2) > 32
            Lf = float(np.linalg.norm(u2))
            ax_ = u2 / max(1e-6, Lf)
            sv = (xx - e_[0]) * ax_[0] + (yy - e_[1]) * ax_[1]
            qv = -(xx - e_[0]) * ax_[1] + (yy - e_[1]) * ax_[0]

            def seg_pal(b_, a0, c0, lo, hi):
                v_ = np.array(c0, float) - np.array(a0, float)
                t_ = ((xx - a0[0]) * v_[0] + (yy - a0[1]) * v_[1]) / max(1e-6, float(v_ @ v_))
                m_ = (owner == rank[b_]) & light & (t_ >= lo) & (t_ <= hi) & (segs[b_] <= (0.6 * Lf) ** 2)
                if b_ == fore:
                    m_ &= ~fist
                px_ = ref_f[m_]
                return px_[:: max(1, len(px_) // 300)]
            pu, pl = seg_pal(up, joints[up], joints[fore], 0.35, 0.8), seg_pal(fore, joints[fore], tip, 0.3, 0.7)
            if len(pu) > 30 and len(pl) > 30:
                sep = float(np.abs(pu.mean(axis=0) - pl.mean(axis=0)).mean())
                band = arm_px & (sv >= -0.4 * Lf) & (sv <= 0.25 * Lf)
                if sep > 30 and band.any():
                    tf, sm_ = color_cut(band, sv, qv, pu, pl, light, 0.0)
                    to_fore = (to_fore & ~band) | tf
                    print(f'  {up}: cắt bao tay theo màu, mép lệch khuỷu {np.median(sm_):+.0f} px dọc cẳng tay '
                          f'(từ {sm_.min():+.0f} tới {sm_.max():+.0f}), hai bảng màu cách {sep:.0f}')
        owner[arm_px] = rank[up]
        owner[to_fore] = rank[fore]

    # Mép tay chỉnh theo bảng màu. Ở dải 10 px quanh ranh giới giữa một đoạn tay và thân, chân (hoặc đoạn tay kia), điểm
    # không tối được giao cho mảnh có bảng màu (mảnh của chính đoạn đó) giải thích màu điểm ấy tốt hơn hẳn: da, tay áo
    # mà thân đang giữ thì về tay; mẩu dải đai, vạt giáp mà bắp tay đang giữ thì về thân. Bảng màu tính theo tần suất (lược
    # đồ màu 16 mức mỗi kênh, làm nhòe một mức) nên mẩu cổ da ở mảnh thân không làm thân "giải thích" được da tay. Chỉ đổi
    # khi một trong hai bên là đoạn tay, thân và chân giữ nguyên như các bước trên.
    def color_hist(img, rows=None):
        a = segment(img, rows)
        px = a[..., :3][a[..., 3] > 200].astype(np.int32)
        px = px[px.mean(axis=1) > 60]
        hist = np.zeros((16, 16, 16), np.float32)
        if len(px):
            q = px // 16
            np.add.at(hist, (q[:, 0], q[:, 1], q[:, 2]), 1.0)
            hist = ndimage.uniform_filter(hist, size=3, mode='constant')
            hist /= max(1e-6, hist.sum())
        return hist
    pal_bones = [b for b in ('torso', 'frontLeg', 'backLeg', 'backArm', 'backFore', 'frontArm', 'frontFore') if b in fp and b in rank]
    arm_set = {'backArm', 'backFore', 'frontArm', 'frontFore'}
    if any(b in arm_set for b in pal_bones):
        hists = {b: color_hist(parts[fp[b]['part']], fp[b].get('rows')) for b in pal_bones}
        qref = (ref_rgba[..., :3].astype(np.int32) // 16)
        lik = {b: hists[b][qref[..., 0], qref[..., 1], qref[..., 2]] for b in pal_bones}
        not_dark = ref_f.mean(axis=2) > 60
        protect = fist | (owner == rank.get('weapon', -99)) | (owner == rank['head']) | ~rmask
        near = {b: cv2.dilate((owner == rank[b]).astype(np.uint8), np.ones((21, 21), np.uint8)) > 0 for b in pal_bones}
        new_owner = owner.copy()
        best_gain = np.ones((H, W), np.float32)
        for b in pal_bones:
            mine = owner == rank[b]
            for c in pal_bones:
                if c == b or (b not in arm_set and c not in arm_set):
                    continue
                if {b, c} in ({'frontArm', 'frontFore'}, {'backArm', 'backFore'}):
                    continue   # đoạn trên, đoạn dưới cùng một tay đã chia theo xương ở trên
                cand_px = mine & near[c] & not_dark & ~protect
                gain = (lik[c] + 1e-4) / (lik[b] + 1e-4)
                # Chủ hiện tại gần như không có màu này (dưới 0,0006): bạc, vàng, đen có ở cả thân lẫn bao tay nên không đổi.
                take = cand_px & (gain > 4.0) & (lik[c] > 0.0015) & (lik[b] < 0.0006) & (gain > best_gain)
                new_owner[take] = rank[c]
                best_gain[take] = gain[take]
        if os.environ.get('RIG_DEBUG'):
            print(f'  mép tay chỉnh theo bảng màu: {int((new_owner != owner).sum())} điểm')
        owner = new_owner
        # Nét viền tối ở ranh giới tay với thân, chân: chia theo phía gần hơn (khoảng cách tới điểm không tối của mỗi bên),
        # trong 5 px quanh ranh giới. Bản cũ để nguyên nên thân giữ cả nét viền ngoài của bắp tay, tay vung đi là một dải
        # mẩu đen rách dưới giáp vai.
        for b in [x for x in pal_bones if x in arm_set]:
            arm_light = (owner == rank[b]) & not_dark
            if not arm_light.any():
                continue
            d_arm = ndimage.distance_transform_edt(~arm_light)
            for c in pal_bones:
                if c in arm_set:
                    continue
                c_light = (owner == rank[c]) & not_dark
                if not c_light.any():
                    continue
                d_c = ndimage.distance_transform_edt(~c_light)
                dark_c = (owner == rank[c]) & ~not_dark & ~protect & (d_arm <= 5) & (d_arm + 1.0 < d_c)
                dark_a = (owner == rank[b]) & ~not_dark & ~protect & (d_c <= 5) & (d_c + 1.0 < d_arm)
                owner[dark_c] = rank[b]
                owner[dark_a] = rank[c]

    # Dọn vụn: mỗi mảnh chỉ giữ các khối lớn (từ 12% khối lớn nhất); vụn rời trả về mảnh kề gần nhất,
    # để khi vung tay không kéo theo mẩu lông hay mẩu áo của mảnh khác. Vũ khí chỉ bỏ vụn thật nhỏ (1,5%): nắm tay chia cán
    # làm hai khúc, khúc dưới nhỏ nhưng là thật.
    for _ in range(2):
        stray = np.zeros_like(rmask)
        for b in seq:
            lab, n = ndimage.label(owner == rank[b])
            if n <= 1:
                continue
            areas = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
            keep = areas >= areas.max() * (0.015 if b == 'weapon' else 0.12)
            for i, kp in enumerate(keep, start=1):
                if not kp:
                    stray |= lab == i
        if not stray.any():
            break
        owner[stray] = -1
        _, (iy, ix) = ndimage.distance_transform_edt(owner < 0, return_indices=True)
        owner[stray] = owner[iy[stray], ix[stray]]

    # Chạy sau bước dọn vụn: mẩu vạt áo vừa trả về thân là khối nhỏ rời của thân, dọn vụn sẽ trả ngược nó cho tay.
    # Tay buông giải IK (SIFT không khớp, đặt theo nắm đấm dò bằng màu da) kém chính xác hơn tay khớp SIFT, nên ôm cả dải vạt
    # áo sát cổ tay (tay phải Lưu Bị: vạt áo xanh viền vàng cùng màu cổ tay áo, so màu không tách được). Bỏ điểm tối (nét viền)
    # rồi chia khối: khối phụ nhỏ (dưới 15% khối chính) mà từ 30% điểm nằm sát thân, chân là vạt áo, trả về mảnh thân, chân gần
    # nhất. Chỉ áp cho tay này: tay khớp SIFT và tay cầm vũ khí của sáu tướng hiện có cũng có mẩu như vậy nhưng là chi tiết thật
    # của tay (khoanh vàng, mép giáp).
    free_ik = [b for b in ('backArm', 'backFore', 'frontArm', 'frontFore') if fp.get(b, {}).get('free_ik')]
    if free_ik:
        body_px = np.isin(owner, [rank[b] for b in ('torso', 'frontLeg', 'backLeg') if b in rank])
        near_body_px = ndimage.binary_dilation(body_px, iterations=2)
        dark_px = ref_f.mean(axis=2) < 70
        islands = np.zeros((H, W), bool)
        for b in free_ik:
            lab, n = ndimage.label((owner == rank[b]) & ~dark_px)
            if n <= 1:
                continue
            areas = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
            touch = ndimage.sum(near_body_px, lab, index=np.arange(1, n + 1))
            for i, (a, tch) in enumerate(zip(areas, touch), start=1):
                if a < areas.max() * 0.15 and tch >= a * 0.3:
                    islands |= lab == i
        if os.environ.get('RIG_DEBUG'):
            print(f'  tay buông IK trả vạt áo về thân: {int(islands.sum())} điểm')
        if islands.any():
            _, (iy, ix) = ndimage.distance_transform_edt(~body_px, return_indices=True)
            owner[islands] = owner[iy[islands], ix[islands]]
        # Khe nền trắng kẹp giữa vạt áo và nắm tay (nhỏ hơn HOLE_AREA nên còn trong hình) mà tay ôm theo: vung tay là một vệt
        # trắng đi theo cổ tay. Khe đó là nền, không mảnh nào vẽ nó.
        lum_px = ref_f.mean(axis=2)
        bg_like = (lum_px >= 244) & ((ref_f.max(axis=2) - ref_f.min(axis=2)) <= 8)
        gap = np.zeros((H, W), bool)
        for b in free_ik:
            # Tay áo, cổ tay áo, nắm đấm không có màu trắng xám trung tính (vệt sáng trên da, trên viền vàng đều ngả màu), nên
            # mọi khối như vậy từ 4 điểm trong tay này là khe nền. Khe nằm cách thân một nét viền đen nên không đòi chạm thân.
            lab, n = ndimage.label((owner == rank[b]) & bg_like)
            if n:
                sizes = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
                gap |= np.isin(lab, np.nonzero(sizes >= 4)[0] + 1)
        if os.environ.get('RIG_DEBUG'):
            print(f'  khe nền trắng trong tay buông IK: {int(gap.sum())} điểm')
        owner[gap] = -1
        # Nét viền đen giữa vạt áo và cổ tay áo là hai nét liền nhau; tay đang giữ cả hai. Chia theo phía: điểm tối gần phần
        # màu của thân, chân hơn phần màu của tay thì về thân, chân.
        body_px = np.isin(owner, [rank[b] for b in ('torso', 'frontLeg', 'backLeg') if b in rank])
        d_body, (iy, ix) = ndimage.distance_transform_edt(~(body_px & ~dark_px), return_indices=True)
        for b in free_ik:
            d_arm = ndimage.distance_transform_edt(~((owner == rank[b]) & ~dark_px))
            split = (owner == rank[b]) & dark_px & (d_body < d_arm)
            owner[split] = owner[iy[split], ix[split]]

    # Siết cán (chạy sau bước dọn vụn, để vụn vừa cắt không bị trả ngược về cán): dọc trục vũ khí, ở các đoạn mảnh vũ khí trên sheet
    # hẹp (cán, không phải lưỡi kích, đầu cào, lá tre), điểm thuộc vũ khí nằm ngoài dải cán thật là viền áo, mép ống tay sát
    # cán: trả về mảnh gần nhất khác.
    if wm.sum() > 100:
        wys, wxs = np.nonzero(wm)
        wa = (wxs - hx) * ax + (wys - hy) * ay
        edges = np.arange(wa.min(), wa.max() + 8, 8)
        idx = np.clip(np.digitize(wa, edges) - 1, 0, len(edges) - 2)
        cnt = np.bincount(idx, minlength=len(edges) - 1).astype(np.float32)
        width = cnt / 8.0
        shaft_w = float(np.median(width[width > 0])) if (width > 0).any() else 0.0
        # Quạt lông: đầu lông dài hơn cán nên trung vị là bề ngang chùm lông, cả chùm lông bị coi là cán và bị siết. Khi đó lấy
        # bề ngang ở đoạn cầm (30 đến 70 px quanh nắm tay). Cán kích, cào, tre đều như nhau ở hai chỗ đo nên không đổi.
        centers = (edges[:-1] + 4.0)
        grip_bins = (np.abs(centers) >= 30) & (np.abs(centers) <= 70) & (width > 0)
        if grip_bins.any():
            grip_w = float(np.median(width[grip_bins]))
            if os.environ.get('RIG_DEBUG'):
                print(f'  bề ngang cán: trung vị {shaft_w:.1f}, chỗ cầm {grip_w:.1f}')
            if shaft_w > grip_w * 2.5:   # Lữ Bố 31,9 so với 17,4 (dải lụa đỏ) vẫn giữ trung vị
                shaft_w = grip_w
        ob = owner == rank['weapon']
        oys, oxs = np.nonzero(ob)
        # Chỉ siết chỗ cán nằm sát mảnh khác (thân, tay, chân): mũi kích, lưỡi chĩa ra nền trắng không bao giờ bị cắt.
        other_px = (owner >= 0) & ~ob
        near_body = (ndimage.distance_transform_edt(~other_px) <= 8)[oys, oxs]
        oa = (oxs - hx) * ax + (oys - hy) * ay
        op = -(oxs - hx) * ay + (oys - hy) * ax
        oi = np.clip(np.digitize(oa, edges) - 1, 0, len(edges) - 2)
        narrow = (width[oi] > 0) & (width[oi] <= shaft_w * 2.2)   # khoanh vàng, đai buộc trên cán rộng gấp đôi cán vẫn tính là cán
        # Vị trí cán thật: trong mỗi đoạn 8 px dọc trục, trượt mặt cắt ngang của cán (viền đen, thân, vệt sáng) sang hai
        # bên tới 16 px, chọn độ lệch có màu khớp hình mẫu nhất, rồi làm mượt độ lệch dọc trục. Không dùng độ tối của hình
        # mẫu vì vạt áo đen nằm sát cán liền một dải với cán; không dùng thẳng vị trí trên sheet vì nó có thể lệch cả chục px.
        # Bề ngang cán lấy theo cán. Điểm thuộc vũ khí nằm ngoài dải cán cộng 3 px là viền áo, mép ống tay.
        nx_, ny_ = -ay, ax
        wrgb = warped['weapon'][..., :3].astype(np.float32)
        wpp = -(wxs - hx) * ay + (wys - hy) * ax
        shift = np.zeros(len(edges) - 1)
        has = np.zeros(len(edges) - 1, bool)
        for bi in np.unique(idx):
            if not (0 < width[bi] <= shaft_w * 2.2):
                continue
            sel = idx == bi
            gx, gy = wxs[sel], wys[sel]
            best = (1e9, 0)
            for dd in range(-16, 17):
                sx_ = np.clip(np.round(gx + dd * nx_).astype(int), 0, W - 1)
                sy_ = np.clip(np.round(gy + dd * ny_).astype(int), 0, H - 1)
                err = np.abs(ref_f[sy_, sx_] - wrgb[gy, gx]).mean()
                if err < best[0]:
                    best = (err, dd)
            shift[bi], has[bi] = best[1], True
        # Làm mượt: trung vị 5 đoạn liền kề (cán thẳng nên độ lệch đổi chậm).
        sm = shift.copy()
        for bi in np.nonzero(has)[0]:
            nb = [j for j in range(bi - 2, bi + 3) if 0 <= j < len(shift) and has[j]]
            sm[bi] = float(np.median(shift[nb]))
        lo_b = np.full(len(edges) - 1, np.inf)
        hi_b = np.full(len(edges) - 1, -np.inf)
        np.minimum.at(lo_b, idx, wpp)
        np.maximum.at(hi_b, idx, wpp)
        ok_b = has[oi] & narrow
        a0 = lo_b[oi] + sm[oi] - 3
        a1 = hi_b[oi] + sm[oi] + 3
        out_band = ok_b & ((op < a0) | (op > a1))
        # Tua, khoanh vàng, dải buộc treo cạnh cán: giữ nếu màu có trong mảnh vũ khí trên sheet ở cùng đoạn (cộng hai đoạn kề).
        # So bảng màu chứ không so vị trí: tua sheet vẽ ôm cán khác hình mẫu, nhưng vẫn cùng màu đỏ; viền áo kem thì không
        # trùng màu nào của cán đen, khoanh vàng.
        keep_pal = np.zeros(len(oys), bool)
        cand = np.nonzero(out_band)[0]
        if len(cand):
            gcol = wrgb[wys, wxs]
            # Bảng màu chỉ lấy phần treo ngoài thân cán của chính nó (tua, dải buộc), không lấy màu thân cán: lớp lót xám
            # của ống tay trùng màu thân cán xám.
            gcenter = np.zeros(len(edges) - 1)
            for bi in np.unique(idx):
                gcenter[bi] = float(np.median(wpp[idx == bi]))
            hang = np.abs(wpp - gcenter[idx]) > shaft_w / 2 + 1
            for bi in np.unique(oi[cand]):
                pal = gcol[(idx >= bi - 1) & (idx <= bi + 1) & hang]
                if len(pal) == 0:
                    continue
                if len(pal) > 300:
                    pal = pal[:: len(pal) // 300 + 1]
                ci = cand[oi[cand] == bi]
                d = np.abs(ref_f[oys[ci], oxs[ci]][:, None, :] - pal[None, :, :]).mean(axis=2).min(axis=1)
                # Phải khớp vũ khí tốt hơn khớp các mảnh khác, và phải là màu đậm (tua đỏ, khoanh vàng). Màu nhạt (viền áo kem,
                # lớp lót xám, nét viền đen) không bao giờ được bảo vệ ở đoạn cán.
                cc = ref_f[oys[ci], oxs[ci]]
                vivid = (cc.max(axis=1) - cc.min(axis=1)) > 60
                keep_pal[ci] = (d < 15) & (d <= dother[oys[ci], oxs[ci]] - 3) & vivid
        off = out_band & ~keep_pal
        # Trong dải cán (lề 3 px): điểm sai màu cán quá xa (mẩu viền áo kem dính mép cán) cũng trả về. Không đòi mảnh khác giải
        # thích tốt hơn, vì ở mép áo thường không mảnh nào phủ tới.
        in_band = ok_b & ~out_band
        # So với đúng điểm tương ứng trên cán (đã biết độ lệch từng đoạn), chỉ nới 1 px: viền áo kem sát cán không còn
        # mượn được vệt sáng trên cán như khi cho trượt tự do 4 px.
        bi_idx = np.nonzero(in_band)[0]
        if len(bi_idx):
            walpha = warped['weapon'][..., 3] > 128
            d_al = np.full(len(bi_idx), 255.0)
            qx = oxs[bi_idx] - sm[oi[bi_idx]] * nx_
            qy = oys[bi_idx] - sm[oi[bi_idx]] * ny_
            for ddy in (-1, 0, 1):
                for ddx in (-1, 0, 1):
                    xi = np.clip(np.round(qx + ddx).astype(int), 0, W - 1)
                    yi = np.clip(np.round(qy + ddy).astype(int), 0, H - 1)
                    d = np.abs(ref_f[oys[bi_idx], oxs[bi_idx]] - wrgb[yi, xi]).mean(axis=1)
                    d = np.where(walpha[yi, xi], d, 255.0)
                    d_al = np.minimum(d_al, d)
            # Chỉ cắt điểm sáng (viền áo kem, da tay): thân cán tối và viền đen tô khác cán vẫn là cán thật, cắt là thủng.
            light = ref_f[oys[bi_idx], oxs[bi_idx]].mean(axis=1) > 140
            off[bi_idx] |= (d_al >= 45) & light
        # Cán có thể rộng hơn cán thật nên dải trên vẫn chứa mép áo. Trong dải, khoảng giữa hai đường viền tối của cán thật
        # (phân vị 5 đến 95 của các điểm tối) mới là cán; điểm sáng nằm ngoài khoảng đó cộng 2 px là mép áo. Vệt sáng thật
        # của cán nằm giữa hai đường viền nên được giữ.
        lum = ref_f[oys, oxs].mean(axis=1)
        for bi in np.unique(oi[in_band]):
            in_bin = in_band & (oi == bi)
            dk = in_bin & (lum < 100)
            if dk.sum() < 6:
                continue
            lo_d, hi_d = np.percentile(op[dk], [5, 95])
            off |= in_bin & (lum > 120) & ((op < lo_d - 2) | (op > hi_d + 2))
        # Cụm điểm sáng ở đoạn cán chạm mép vùng vũ khí là đồ bên ngoài dính vào (mũi lớp lót ống tay, mép áo kem). Vệt sáng thật
        # của cán nằm lọt giữa hai viền tối nên không chạm mép.
        lm = np.zeros((H, W), bool)
        lsel = ok_b & (lum > 110) & ~off   # lớp lót ống tay xám nhạt cũng tính
        lm[oys[lsel], oxs[lsel]] = True
        if lm.any():
            lab_l, _ = ndimage.label(lm)
            edge_w = ob & ~ndimage.binary_erosion(ob)   # mọi mép (mũi kích xa thân đã được near_body bảo vệ)
            touch = np.unique(lab_l[edge_w & lm])
            touch = touch[touch > 0]
            if len(touch):
                off |= lsel & np.isin(lab_l[oys, oxs], touch)
        # Điểm sáng ở đoạn cán nằm sát mép vùng vũ khí (trong 4 px) cũng là đồ dính vào: cán có viền đen dày 2 đến 3 px nên vệt
        # sáng thật luôn nằm sâu bên trong.
        edge_dist = ndimage.distance_transform_edt(ob)[oys, oxs]
        off |= ok_b & (lum > 140) & (edge_dist <= 4)
        # Chỉ cắt trong 8 px quanh thân, tay, chân; đoạn đúng bề ngang cán thì nới ra 20 px, vì mép áo bám cán có thể giáp nền
        # trắng chứ không giáp thân (mép ống tay Trư Bát Giới). Lưỡi kích, lá tre ở xa thân không bao giờ bị cắt.
        near_wide = (ndimage.distance_transform_edt(~other_px) <= 20)[oys, oxs]
        off &= near_body | ((width[oi] <= shaft_w * 1.3) & near_wide)
        if os.environ.get('RIG_DEBUG'):
            dbg = (ref_rgba[..., :3] * 0.35).astype(np.uint8)
            dbg[oys, oxs] = (230, 0, 230)
            dbg[oys[narrow], oxs[narrow]] = (120, 0, 255)
            dbg[oys[out_band & keep_pal], oxs[out_band & keep_pal]] = (0, 255, 255)
            dbg[oys[off], oxs[off]] = (255, 40, 40)
            Image.fromarray(dbg).save(work / 'debug_trim.png')
        if off.any():
            stray_px = np.zeros((H, W), bool)
            stray_px[oys[off], oxs[off]] = True
            keep = (owner >= 0) & (owner != rank['weapon'])
            _, (iy, ix) = ndimage.distance_transform_edt(~keep, return_indices=True)
            owner[stray_px] = owner[iy[stray_px], ix[stray_px]]

    # Gọt tay theo ống xương đo trên hình mẫu: điểm của một đoạn tay nằm xa xương hơn bán kính ống cộng 5 px (bán kính là
    # phân vị 85 khoảng cách tới xương ở khúc giữa đoạn) là mẩu áo, mẩu viền giáp dính vào; trả về mảnh gần nhất không phải
    # tay. Bước ống bao ở trên dùng bề ngang mảnh (gồm chỏm vai, nắm đấm) nên rộng quá, để lọt mẩu vụn bay theo tay.
    yy_t, xx_t = np.mgrid[0:H, 0:W]
    arm_rank_set = [rank[x] for x in ('backArm', 'backFore', 'frontArm', 'frontFore') if x in rank]
    loose = np.zeros((H, W), bool)
    for up, fore in ARMS:
        if up not in rank or fore not in rank or up not in joints or fore not in joints:
            continue
        tip = tuple(fp[fore].get('tip') or fp[fore].get('hand') or joints[fore])
        for bb, a_, c_ in ((up, joints[up], joints[fore]), (fore, joints[fore], tip)):
            vx, vy = c_[0] - a_[0], c_[1] - a_[1]
            t_raw = ((xx_t - a_[0]) * vx + (yy_t - a_[1]) * vy) / max(1e-6, vx * vx + vy * vy)
            t_ = np.clip(t_raw, 0, 1)
            d_ = np.sqrt((xx_t - (a_[0] + t_ * vx)) ** 2 + (yy_t - (a_[1] + t_ * vy)) ** 2)
            mine = owner == rank[bb]
            sel = mine & (t_raw > 0.1) & (t_raw < 0.9)
            if sel.sum() < 50:
                continue
            # Đo riêng từng phía xương (xương không nằm giữa tay), lấy phân vị 98: mép tay thật không bao giờ bị gọt.
            side = np.sign((xx_t - a_[0]) * vy - (yy_t - a_[1]) * vx)
            lim = np.zeros((H, W), np.float32)
            for sg in (-1, 1):
                ss = sel & (side == sg)
                hw = float(np.percentile(d_[ss], 98)) if ss.sum() > 20 else float(np.percentile(d_[sel], 98))
                lim[side == sg] = hw + 4
            # Nắm đấm to hơn cổ tay: ở đầu cẳng tay nới thêm 40%.
            if bb == fore:
                lim = lim * (1 + 0.4 * np.clip((t_raw - 0.7) / 0.3, 0, 1))
            loose |= mine & (d_ > lim) & ~fist
    if loose.any():
        keep = (owner >= 0) & ~np.isin(owner, arm_rank_set)
        d_keep, (iy, ix) = ndimage.distance_transform_edt(~keep, return_indices=True)
        # Chỉ trả điểm nằm sát mảnh khác: mẩu xa mọi mảnh là viền ngoài của tay giáp nền, phải đi theo tay.
        loose &= d_keep <= 6
        owner[loose] = owner[iy[loose], ix[loose]]
        if os.environ.get('RIG_DEBUG'):
            print(f'  gọt tay theo ống xương: {int(loose.sum())} điểm')

    # Chỉnh tay sau cùng: "lock_boxes" ép chủ điểm ảnh sau mọi bước giao điểm ở trên. owner_boxes chạy trước nên bị bước tay
    # cầm vũ khí giải IK và bước giao vũ khí ghi đè: nét ngón cái chạy dọc mép cán (gậy Ngộ Không), viền nách áo sát bắp tay
    # cầm vũ khí, đáy nắm tay buông bị ống bao cắt phẳng đều phải ép ở đây.
    for b, boxes in rmap.get('lock_boxes', {}).items():
        for bx0, by0, bx1, by1 in boxes:
            sub = owner[by0:by1, bx0:bx1]
            sub[rmask[by0:by1, bx0:bx1]] = rank[b]

    # Dọn vụn lần cuối (sau khóa tay): khối dưới 30 điểm của mảnh nào cũng là vụn, trả về mảnh kề gần nhất. Không có bước này,
    # các bước giao điểm sau bước dọn vụn chính (siết cán, gọt tay, khóa tay) để lại chấm rời bay theo tay.
    for b in seq:
        lab, n = ndimage.label(owner == rank[b], structure=np.ones((3, 3)))
        if n <= 1:
            continue
        areas = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
        tiny = np.isin(lab, np.nonzero(areas < 30)[0] + 1) & (lab != int(np.argmax(areas)) + 1)
        if tiny.any():
            keep = (owner >= 0) & (owner != rank[b])
            _, (iy, ix) = ndimage.distance_transform_edt(~keep, return_indices=True)
            owner[tiny] = owner[iy[tiny], ix[tiny]]

    # Ảnh soát: mỗi xương một màu trên nền hình mẫu mờ.
    pal = {'torso': (230, 60, 60), 'head': (250, 200, 0), 'frontArm': (0, 190, 255), 'frontFore': (0, 255, 220),
           'backArm': (60, 80, 255), 'backFore': (160, 110, 255), 'frontLeg': (0, 210, 110), 'backLeg': (0, 120, 60),
           'weapon': (220, 0, 220)}
    vis_img = (ref_rgba[..., :3].astype(np.float32) * 0.45).astype(np.uint8)
    for b in seq:
        m = owner == rank[b]
        vis_img[m] = (vis_img[m] * 0.4 + np.array(pal[b]) * 0.6).astype(np.uint8)
    vis_img[~rmask] = (30, 26, 50)
    Image.fromarray(vis_img).save(work / 'owners.png')
    if os.environ.get('RIG_DEBUG'):
        np.save(work / 'owner.npy', owner)
        (work / 'owner_seq.json').write_text(json.dumps(seq), encoding='utf-8')
    feet = tuple(fit['reference']['feet'])
    # Chiều cao chuẩn hóa: từ bàn chân tới đỉnh đầu (gồm tóc, mũ, lông trĩ), không tính vũ khí nhô cao hơn,
    # để thân hình các tướng to đều nhau trong trận.
    body = (owner == rank['head']) | (owner == rank['torso'])
    top = float(np.nonzero(body.any(axis=1))[0].min()) if body.any() else float(np.nonzero(rmask.any(axis=1))[0].min())
    k = TARGET_HEIGHT / (feet[1] - top)

    images, crops = {}, {}
    # Đoạn tay luôn được lấp phần khuất, kể cả tay cầm vũ khí nằm trước thân: phần bắp tay nằm dưới cẳng tay chỉ lộ ra khi
    # gập khuỷu, không lấp thì gập khuỷu là bắp tay thủng một khoảng đúng chỗ cẳng tay vừa rời đi.
    fill_hidden = fill_hidden | {'frontArm', 'frontFore', 'backArm', 'backFore'}
    yy_g, xx_g = np.mgrid[0:H, 0:W]

    def seg_dist(a_, c_):
        vx, vy = c_[0] - a_[0], c_[1] - a_[1]
        t_ = np.clip(((xx_g - a_[0]) * vx + (yy_g - a_[1]) * vy) / max(1e-6, vx * vx + vy * vy), 0, 1)
        return np.sqrt((xx_g - (a_[0] + t_ * vx)) ** 2 + (yy_g - (a_[1] + t_ * vy)) ** 2), t_

    # Ống của từng đoạn tay: bán kính đo trên chính hình mẫu (phân vị 85 khoảng cách tới xương của các điểm thuộc đoạn đó,
    # ở khúc giữa đoạn), không lấy bề ngang mảnh (mảnh có cả chỏm vai, nắm đấm nên rộng gấp đôi). Phần lấp và nắp khuỷu
    # của tay chỉ nằm trong ống: bản cũ lấp bằng nguyên mảnh, nên chỏm tay áo trên sheet rộng hơn tay thật trùm lên giáp vai khi
    # tay được đưa lên trên thân (kênh front), còn bắp tay sau lộ một mảng áo trên sheet không viền khi vung ra.
    tubes = {}
    for up, fore in ARMS:
        if up not in rank or fore not in rank or up not in joints or fore not in joints:
            continue
        tip = tuple(fp[fore].get('tip') or fp[fore].get('hand') or joints[fore])
        for bb, a_, c_ in ((up, joints[up], joints[fore]), (fore, joints[fore], tip)):
            d_, t_ = seg_dist(a_, c_)
            sel = (owner == rank[bb]) & (t_ > 0.2) & (t_ < 0.8)
            hw = float(np.percentile(d_[sel], 85)) if sel.sum() > 50 else max(10.0, fp[up].get('width', 60) * 0.3)
            # Tay khuất phần lớn (bắp tay Trư Bát Giới sau bụng) thì phần nhìn thấy chỉ là một mép mỏng: lấy thêm bề dày đo trên
            # mảnh đã đặt, ở cùng khúc giữa đoạn, chọn số lớn hơn.
            if bb in warped:
                gsel = (warped[bb][..., 3] > 128) & (t_ > 0.2) & (t_ < 0.8)
                if gsel.sum() > 50:
                    hw = max(hw, float(np.percentile(d_[gsel], 85)))
            tubes[bb] = (d_ <= hw + 3, hw, a_, c_, t_)

    def smooth_fill(img, region, own):
        """Lấp vùng bằng màu điểm gần nhất của chính mảnh rồi làm nhòe trong vùng, cho mép lấp không thành sọc tia."""
        if not region.any() or not own.any():
            return
        # Chỉ lấy màu từ điểm sáng: nét viền, mép bao tay đen làm nguồn thì kéo thành sọc tối trong vùng lấp.
        src = own & (img[..., :3].astype(np.float32).mean(axis=2) > 60)
        if src.sum() < 50:
            src = own
        _, (iy, ix) = ndimage.distance_transform_edt(~src, return_indices=True)
        tmp = img[..., :3].copy()
        tmp[region] = img[iy[region], ix[region], :3]
        blur = cv2.GaussianBlur(tmp, (0, 0), 2.0)
        img[region, :3] = blur[region]
        img[region, 3] = 255

    arm_ranks_all = [rank[x] for x in ('backArm', 'backFore', 'frontArm', 'frontFore') if x in rank]
    for b in seq:
        r = rank[b]
        img = np.zeros((H, W, 4), np.uint8)
        vis = owner == r
        img[vis] = ref_rgba[vis]
        synth = np.zeros((H, W), bool)
        # Phần bị mảnh cao hơn che: lấp bằng mảnh vẽ riêng để khi cử động không lộ lỗ. Đầu và vũ khí không lấp: lấp cho
        # chúng chỉ làm lộ phần thừa của mảnh (ví dụ má thứ hai cạnh mặt khi tay rời đi).
        if b in fill_hidden:
            hid = (warped[b][..., 3] > 128) & rmask & (owner > r) & ~vis
            if b in tubes and b in ('frontArm', 'frontFore'):
                # Tay cầm vũ khí được kênh front đưa lên trên thân khi ra đòn: phần lấp chỉ trong ống quanh xương, không thì chỏm
                # tay áo trên sheet rộng hơn tay thật trùm lên giáp vai. Tay sau không bao giờ lên trên thân ở chỗ vai nên lấp đủ mảnh: giới hạn ống ở tay sau làm vung
                # tay ra sau là hở một lỗ ở vai (Lữ Bố, Trư Bát Giới).
                if b == 'frontArm':
                    _, hw_, a_, c_, t_ = tubes[b]
                    vx, vy = c_[0] - a_[0], c_[1] - a_[1]
                    tt = np.clip(((xx_g - a_[0]) * vx + (yy_g - a_[1]) * vy) / max(1e-6, vx * vx + vy * vy), 0, 1)
                    dd = np.sqrt((xx_g - (a_[0] + tt * vx)) ** 2 + (yy_g - (a_[1] + tt * vy)) ** 2)
                    # Không lấp phần nằm dưới thân (giáp vai): tay ra đòn được kênh front đưa lên trên thân, phần lấp dưới giáp vai
                    # khi đó trùm mất giáp vai (Quan Vũ đâm là mất đầu rồng vai phải, thử cả lõi ống 70% vẫn mất).
                    # Ngoại lệ: tay khuất sau thân lúc nghỉ (Trư Bát Giới sau bụng) phải lấp đủ, vì phần nhìn thấy chỉ là một mép.
                    ball = (dd <= hw_ + 3) & rmask & (owner > r) & ~vis & ((owner != rank['torso']) | held_behind)
                    hid &= ball
                else:
                    hid &= tubes[b][0]
            if b in tubes and b in ('frontArm', 'backArm'):
                # Bắp tay chỉ lấp bằng mảnh tới 85% đoạn: đoạn bắp tay cắt theo tỉ lệ của chính nó nên hay mang đầu bao
                # tay, cổ tay áo; quanh khuỷu để nắp khuỷu lấp bằng màu bắp tay thật.
                hid &= tubes[b][4] <= 0.85
            if b not in tubes and arm_ranks_all:
                # Thân, chân dưới tay: chỉ lấp dải 14 px sát phần nhìn thấy. Mảnh thân thường rộng hơn hình mẫu, lấp cả mảnh
                # thì tay vung đi để lại một mảng vạt giáp trên sheet ngoài đường bao thân (Quan Vũ: khối viền vàng chỗ cẳng tay buông).
                # Vùng thân hợp lệ: dải 14 px sát phần nhìn thấy, cộng phần nằm giữa các mảng thân nhìn thấy (khép 25 px), nên
                # thân sau tay cầm vũ khí vắt ngang ngực, vai (Thánh Gióng, Lữ Bố) vẫn lấp đủ.
                # Dưới bắp tay cầm vũ khí (vai) thì lấp đủ mảnh thân: tướng có giáp vai thuộc tay (Thánh Gióng) giơ tay lên
                # là lộ cả vùng vai của thân.
                # Dưới bắp tay (vai, nách) cũng lấp đủ: đó là phần giáp vai, ngực thật bị tay che (Lưu Bị: giới hạn ở đây làm vung
                # tay là hở khe dưới giáp vai). Chỉ dưới cẳng tay (cạnh hông, vạt áo) mới giới hạn.
                under_arm = np.isin(owner, [rank[x] for x in ('backFore', 'frontFore') if x in rank])
                zone = ndimage.distance_transform_edt(~vis) <= 14
                zone |= ndimage.binary_fill_holes(ndimage.binary_closing(vis, structure=np.ones((3, 3)), iterations=25))
                hid &= ~under_arm | zone
            # "no_tone": ["<xương>"] trong rig-map: lấp bằng mảnh giữ nguyên màu. Bắp tay khuất gần hết (Gia Cát Lượng Ông
            # Đồ 90% dưới vòng tay áo xắn) chỉ lộ một mép tối nên hệ số chỉnh tông đo sai, tay áo kem lấp thành xám xanh.
            tone_ok = b not in rmap.get('no_tone', [])
            img[hid] = (match_tone(warped[b], ref_rgba, vis & (warped[b][..., 3] > 128)) if tone_ok else warped[b])[hid]
            img[hid, 3] = 255
            synth |= hid
            # Chỉ tay sau: tay cầm vũ khí khuất sau bụng (Trư Bát Giới) có phần nhìn thấy quá ít để làm bảng màu, tô lại là
            # tô sai cả vai.
            if b in tubes and b in ('backArm', 'backFore') and vis.sum() > 200:
                # Điểm lấp sáng của tay mang màu hiếm gặp ở phần tay nhìn thấy (lược đồ màu 16 mức, làm nhòe một mức, tần suất
                # dưới 0,002) là chi tiết mảnh vẽ khác (Trương Phi: sheet vẽ chỏm vai xám ở đầu bắp tay trần): lấp lại bằng
                # màu tay thật, vung tay ra sau không còn khúc xám trên đầu bắp tay. Dùng tần suất chứ không dùng điểm gần nhất:
                # phần nhìn thấy có lẫn vài điểm bạc của mép bao tay thì màu xám vẫn hiếm. Nét tối giữ nguyên (nếp áo, viền).
                vh = np.zeros((16, 16, 16), np.float32)
                qv_ = ref_rgba[..., :3][vis & (ref_f.mean(axis=2) > 60)].astype(np.int32) // 16
                if len(qv_) > 100:
                    np.add.at(vh, (qv_[:, 0], qv_[:, 1], qv_[:, 2]), 1.0)
                    vh = ndimage.uniform_filter(vh, size=3, mode='constant')
                    vh /= max(1e-6, vh.sum())
                    qh = img[..., :3].astype(np.int32) // 16
                    lk = vh[qh[..., 0], qh[..., 1], qh[..., 2]]
                    off_ = hid & (img[..., :3].astype(np.float32).mean(axis=2) > 60) & (lk < 0.002)
                    if off_.any():
                        img[off_] = 0
                        smooth_fill(img, off_, img[..., 3] > 0)
                        if os.environ.get('RIG_DEBUG'):
                            print(f'  {b}: lấp lại {int(off_.sum())} điểm lấp lệch màu tay')
            if b == 'frontArm' and b in tubes:
                # Phần lõi ống ở vai mà mảnh không phủ tới: lấp bằng màu bắp tay.
                rest = ball & (tt <= 0.5) & ~(img[..., 3] > 0)
                smooth_fill(img, rest, img[..., 3] > 0)
                synth |= rest
        # Dải lấn 2 px chống đường nứt sau khi thu nhỏ: chỉ lấn xuống dưới mảnh cao hơn, và tô bằng màu của chính mảnh này
        # (kéo dài điểm sát mép), không lấy điểm ảnh gốc của mảnh kia. Bản cũ lấn cả hai chiều bằng điểm ảnh gốc: mép thân
        # mang một dải da của bắp tay, mép đầu mang dải cổ áo, mép bắp tay mang dải viền giáp vai; mảnh kia cử động là dải đó
        # ở lại thành vệt da, vệt áo 1 đến 2 px. Mảnh nằm dưới đã có dải lấn của chính nó (hoặc phần lấp) đỡ mép mảnh trên,
        # nên lúc nghỉ vẫn liền.
        if b != 'weapon':
            under = cv2.dilate(vis.astype(np.uint8), kernel, iterations=2).astype(bool) & rmask & (owner > r) & ~(img[..., 3] > 0)
            if under.any() and vis.any():
                _, (iy, ix) = ndimage.distance_transform_edt(~vis, return_indices=True)
                img[under] = ref_rgba[iy[under], ix[under]]
        # Thân, chân: khe hở trong phần bị che mà mảnh không phủ tới (mảnh hẹp hơn hình mẫu, như thân dưới tay cầm
        # vũ khí) được lấp kín trong đường bao đã khép (khép 9 px), để tay vung đi không lộ một mép thân rách.
        if b in ('torso', 'frontLeg', 'backLeg'):
            own = img[..., 3] > 0
            closed = ndimage.binary_fill_holes(ndimage.binary_closing(own, structure=np.ones((3, 3)), iterations=9))
            gap = closed & ~own & rmask & (owner > r)
            smooth_fill(img, gap, own)
            synth |= gap
        # Nắp khuỷu: đầu dưới bắp tay khép tròn theo ống của nó, tô bằng màu chính bắp tay, nằm dưới cẳng tay nên lúc nghỉ
        # không thấy, gập khuỷu thì lấp mặt ngoài khớp. Bản cũ lấy điểm ảnh gốc của cẳng tay quanh khuỷu (bán kính 28% bề
        # ngang mảnh), gập khuỷu là lộ một mẩu bao tay rời trên đầu bắp tay, còn mép ngoài khớp vẫn hở.
        for up, fore in ARMS:
            if b == up and up in tubes and fore in joints:
                ex, ey = joints[fore]
                hw = tubes[up][1]
                own = img[..., 3] > 0
                # Chỉ ở chỗ cẳng tay che lúc nghỉ (chỗ sẽ lộ ra khi gập khuỷu); thân, giáp vai che thì không cần nắp.
                cover = owner == rank[fore]
                if fore in warped:
                    cover |= (warped[fore][..., 3] > 128) & rmask & (owner >= rank[fore])
                cap = tubes[up][0] & ((xx_g - ex) ** 2 + (yy_g - ey) ** 2 <= (hw + 3) ** 2) & ~own & rmask & cover
                # Tô phẳng bằng màu trung vị của điểm sáng ở khúc giữa bắp tay (tô cel), không kéo màu điểm gần nhất: gần khuỷu
                # có mép bao tay, viền vàng, kéo ra thành sọc.
                mid = vis & (tubes[up][4] >= 0.4) & (tubes[up][4] <= 0.85) & (ref_f.mean(axis=2) > 60)
                # Chỉnh tay: "elbow_cap": "mode" (cả hai tay) hoặc {"<bắp tay>": "mode" | [r, g, b]} trong rig-map. Khúc giữa bắp
                # tay có thể là vai trần, mép bao tay, mép giáp vai (Hoa Vinh ra đĩa nâu, Nhị Lang Thần ra xám bạc trên tay áo
                # chàm): "mode" lấy màu chiếm nhiều nhất của cả bắp tay như chỏm vai frontCap, [r, g, b] ép hẳn màu.
                cap_rule = rmap.get('elbow_cap')
                cap_rule = cap_rule.get(up) if isinstance(cap_rule, dict) else cap_rule
                cap_px = ref_rgba[..., :3][(owner == rank[up]) & (ref_f.mean(axis=2) > 32)].astype(np.int32)
                if cap.any() and isinstance(cap_rule, list):
                    img[cap, :3] = np.array(cap_rule, np.uint8)
                    img[cap, 3] = 255
                elif cap.any() and cap_rule == 'mode' and len(cap_px) > 30:
                    qa = cap_px // 16
                    key = qa[:, 0] * 256 + qa[:, 1] * 16 + qa[:, 2]
                    img[cap, :3] = np.median(cap_px[key == np.bincount(key).argmax()], axis=0).astype(np.uint8)
                    img[cap, 3] = 255
                elif cap.any() and mid.sum() > 30:
                    img[cap, :3] = np.median(ref_rgba[..., :3][mid], axis=0).astype(np.uint8)
                    img[cap, 3] = 255
                else:
                    smooth_fill(img, cap, own)
                synth |= cap
        # Đảo nhỏ của phần lấp (dưới 60 điểm, không dính khối chính của mảnh) là vụn: mảnh lệch vài px để lại mẩu rời
        # quanh mép, viền mực xong thành chấm đen bay theo tay.
        if synth.any():
            lab_s, n_s = ndimage.label(img[..., 3] > 0, structure=np.ones((3, 3)))
            if n_s > 1:
                sizes = ndimage.sum(np.ones_like(lab_s), lab_s, index=np.arange(1, n_s + 1))
                vis_cnt = ndimage.sum(vis, lab_s, index=np.arange(1, n_s + 1))
                main = int(np.argmax(sizes)) + 1
                drop = [i + 1 for i in range(n_s) if i + 1 != main and sizes[i] < 60 and vis_cnt[i] == 0]
                if drop:
                    dm = np.isin(lab_s, drop)
                    img[dm] = 0
                    synth &= ~dm
        # Làm mượt đường bao phần lấp: gai mảnh dưới 7 px của phần lấp bị bỏ, khe nhỏ trong vùng bị che được khép lại (khép
        # 4 px) và lấp bằng màu mảnh. Mép phần lấp bám theo mép mảnh răng cưa, viền mực theo đó thành tua rách.
        if b != 'weapon' and synth.any():
            alpha = img[..., 3] > 0
            opened = ndimage.binary_opening(alpha, structure=np.ones((3, 3)), iterations=3)
            # Dải lấp mỏng sát phần nhìn thấy (trong 8 px) là chỗ đỡ mép thật, không phải gai: gọt nó thì vung tay hở khe dưới
            # giáp vai (Lưu Bị, Gia Cát Lượng).
            spike = synth & alpha & ~opened & ~vis & (ndimage.distance_transform_edt(~vis) > 8)
            img[spike] = 0
            synth &= ~spike
            alpha = img[..., 3] > 0
            notch = ndimage.binary_closing(alpha, structure=np.ones((3, 3)), iterations=4) & ~alpha & rmask & (owner > r)
            smooth_fill(img, notch, alpha)
            synth |= notch
        # Viền mực cho mọi mép của phần lấp giáp chỗ trong suốt (lúc nghỉ nằm dưới mảnh khác nên không thấy): tay vung ra,
        # gập khuỷu là thấy mép lấp, không viền thì thành mảng màu nhòe trên nền tối.
        if b != 'weapon' and synth.any():
            alpha = img[..., 3] > 0
            edge = alpha & (ndimage.distance_transform_edt(alpha) <= 2.5) & synth
            lum_v = ref_rgba[..., :3][vis].astype(np.float32).mean(axis=1)
            dark_v = ref_rgba[..., :3][vis][lum_v < 55]
            ink = np.median(dark_v, axis=0) if len(dark_v) >= 20 else np.array([22, 18, 26])
            img[edge, :3] = ink.astype(np.uint8)
        if b == 'weapon':
            # Vũ khí xoay quanh nắm tay khi ra đòn nên phần nằm dưới nắm tay phải đủ. Ghi đè cả dải lấn 2 px
            # (dải đó mang màu nắm tay, xoay đi sẽ thành vệt da trên cán).
            # Cả phần vũ khí nằm trong khối nắm tay cũng lấy từ mảnh: lúc nghỉ nắm tay che kín, còn khi vũ khí xoay đi thì
            # nét viền ngón tay không bị mang theo trên cán.
            hid = (warped[b][..., 3] > 128) & rmask & ((owner > r) | (vis & fist))
            img[hid] = warped[b][hid]
            img[hid, 3] = 255
            if os.environ.get('RIG_DEBUG'):
                dbg = (ref_rgba[..., :3] * 0.35).astype(np.uint8)
                dbg[vis] = (230, 0, 230)
                lumv = ref_rgba[..., :3].astype(np.float32).mean(axis=2)
                dbg[vis & (lumv > 140)] = (255, 60, 60)
                dbg[hid] = (0, 220, 255)
                Image.fromarray(dbg).save(work / 'debug_weapon.png')
        ys, xs = np.nonzero(img[..., 3] > 0)
        if len(xs) == 0:
            continue
        cx0, cy0 = max(0, xs.min() - 2), max(0, ys.min() - 2)
        cx1, cy1 = min(W, xs.max() + 3), min(H, ys.max() + 3)
        crops[b] = (cx0, cy0)
        im = Image.fromarray(img[cy0:cy1, cx0:cx1])
        images[b] = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)

    # Chỏm vai của tay cầm vũ khí (mảnh frontCap, theo xương frontArm, luôn vẽ ngay dưới thân, kênh front không nâng). Bắp tay
    # cầm vũ khí nằm trên thân và không có phần dưới giáp vai (lấp vào thì kênh front trùm mất giáp vai, mục 5 điểm 37), nên
    # giơ tay quá đầu là đầu bắp tay tách khỏi vai một khe. Chỏm vai là khúc đầu ống bắp tay (tới 60% đoạn) vẽ dưới thân: lúc
    # nghỉ, lúc đâm bị thân và bắp tay che hết; giơ tay lên thì nó lộ ra đúng chỗ khe, nối bắp tay vào vai. Điểm ảnh: phần bắp tay
    # nhìn thấy lấy từ hình mẫu, phần khuất tô phẳng màu bắp tay, mép có viền mực. Nằm dưới thân và bắp tay nên tư thế nghỉ
    # không đổi.
    cap_ok = has_weapon and held_ik and 'frontArm' in tubes and 'frontArm' in images and 'torso' in rank
    if cap_ok:
        _, hw_c, a_c, c_c, _ = tubes['frontArm']
        vx, vy = c_c[0] - a_c[0], c_c[1] - a_c[1]
        t_raw = ((xx_g - a_c[0]) * vx + (yy_g - a_c[1]) * vy) / max(1e-6, vx * vx + vy * vy)
        tt = np.clip(t_raw, 0, 1)
        dd = np.sqrt((xx_g - (a_c[0] + tt * vx)) ** 2 + (yy_g - (a_c[1] + tt * vy)) ** 2)
        below = [rank[x] for x in seq if rank[x] < rank['torso']]
        # Hình chỏm: viên nang theo trục bắp tay, bề ngang đúng bằng tay thật đo ở khúc giữa bắp tay (mép trái, mép phải lấy
        # trung vị qua các lát 2 px), từ vai tới 60% đoạn, đầu phía vai tròn. Ống đo theo khoảng cách (bản trước) rộng hơn tay
        # nên giơ tay là lộ một khối ngoài mép tay; hẹp hơn thì thành bậc chỗ nối. Cắt theo vùng các mảnh vẽ trên nó che lúc
        # nghỉ (để tư thế nghỉ không đổi), rồi làm tròn bằng phép mở 3 px cho không lộ gai giáp vai khi giơ tay.
        L_c = max(1e-6, math.hypot(vx, vy))
        ux_, uy_ = vx / L_c, vy / L_c
        s_ax = (xx_g - a_c[0]) * ux_ + (yy_g - a_c[1]) * uy_
        q_ax = -(xx_g - a_c[0]) * uy_ + (yy_g - a_c[1]) * ux_
        mid_arm = (owner == rank['frontArm']) & (t_raw >= 0.3) & (t_raw <= 0.8)
        lo_l, hi_l = [], []
        for s0 in np.arange(0.3 * L_c, 0.8 * L_c, 2.0):
            sl = mid_arm & (s_ax >= s0) & (s_ax < s0 + 2)
            if sl.sum() >= 4:
                lo_l.append(float(q_ax[sl].min())); hi_l.append(float(q_ax[sl].max()))
        if len(lo_l) >= 3:
            q_lo, q_hi = float(np.median(lo_l)), float(np.median(hi_l))
        else:
            q_lo, q_hi = -hw_c, hw_c
        q_mid, q_r = (q_lo + q_hi) / 2, (q_hi - q_lo) / 2
        capsule = ((s_ax >= 0) & (s_ax <= 0.6 * L_c) & (q_ax >= q_lo) & (q_ax <= q_hi)) |                   ((s_ax < 0) & (s_ax ** 2 + (q_ax - q_mid) ** 2 <= q_r ** 2))
        region = capsule & rmask & ~np.isin(owner, below) & (owner >= 0)
        region = ndimage.binary_opening(region, structure=np.ones((3, 3)), iterations=3)
        arm_vis = region & (owner == rank['frontArm'])
        img = np.zeros((H, W, 4), np.uint8)
        img[arm_vis] = ref_rgba[arm_vis]
        # Phần khuất tô phẳng bằng màu chiếm nhiều nhất của bắp tay nhìn thấy (lược đồ 16 mức, bỏ nét viền gần đen), tô cel.
        # Không lấy mảnh (Sheet hay vẽ chỏm vai khác màu ở đầu mảnh tay, Trương Phi chỏm xám trên tay trần); không lấy
        # trung vị điểm sáng (tay áo xanh sẫm Quan Vũ bị coi là tối, trung vị ra màu vàng nâu của bao tay).
        arm_px_c = ref_rgba[..., :3][(owner == rank['frontArm']) & (ref_f.mean(axis=2) > 32)].astype(np.int32)
        fill_c = region & ~arm_vis
        if len(arm_px_c) > 30:
            qa = arm_px_c // 16
            key = qa[:, 0] * 256 + qa[:, 1] * 16 + qa[:, 2]
            top_key = np.bincount(key).argmax()
            img[fill_c, :3] = np.median(arm_px_c[key == top_key], axis=0).astype(np.uint8)
            img[fill_c, 3] = 255
        else:
            smooth_fill(img, fill_c, img[..., 3] > 0)
        synth_c = region & ~arm_vis
        alpha_c = img[..., 3] > 0
        edge_c = alpha_c & (ndimage.distance_transform_edt(alpha_c) <= 2.5) & synth_c
        lum_c = ref_rgba[..., :3][owner == rank['frontArm']].astype(np.float32).mean(axis=1)
        dark_c = ref_rgba[..., :3][owner == rank['frontArm']][lum_c < 55]
        img[edge_c, :3] = (np.median(dark_c, axis=0) if len(dark_c) >= 20 else np.array([22, 18, 26])).astype(np.uint8)
        ys, xs = np.nonzero(img[..., 3] > 0)
        if len(xs) > 200:
            cx0, cy0 = max(0, xs.min() - 2), max(0, ys.min() - 2)
            cx1, cy1 = min(W, xs.max() + 3), min(H, ys.max() + 3)
            crops['frontCap'] = (cx0, cy0)
            im = Image.fromarray(img[cy0:cy1, cx0:cx1])
            images['frontCap'] = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
            seq = [x for x in seq if x != 'frontCap']
            seq.insert(seq.index('torso'), 'frontCap')
            if os.environ.get('RIG_DEBUG'):
                print(f'  chỏm vai tay cầm vũ khí: {len(xs)} điểm')

    world = dict(joints)
    world['root'] = feet
    if has_weapon and grip_info is not None and 'weapon' in world:
        # Đường giữa cán đo trên điểm ảnh vũ khí thật của hình mẫu (mảnh có thể lệch vài px), ở hai đoạn 30 đến 70 px trên,
        # dưới chỗ cầm, chỉ lấy dải 25 px quanh trục để tua, lưỡi rộng không kéo lệch.
        cxf, cyf, ax_g, ay_g = grip_info
        al = (xx - hx) * ax_g + (yy - hy) * ay_g
        pp = -(xx - hx) * ay_g + (yy - hy) * ax_g
        sides = (owner == rank['weapon']) & (np.abs(al) >= 30) & (np.abs(al) <= 70) & (np.abs(pp) <= 25)
        off = float(np.median(pp[sides])) if sides.sum() > 20 else 0.0
        t_c = (cxf - hx) * ax_g + (cyf - hy) * ay_g
        world['weapon'] = (hx - off * ay_g + t_c * ax_g, hy + off * ax_g + t_c * ay_g)
        if os.environ.get('RIG_DEBUG'):
            print(f'  tâm nắm: dời điểm xoay vũ khí {t_c:+.1f} px dọc cán, {off:+.1f} px ngang cán')
    bones = {'root': {'name': 'root', 'parent': None, 'frame': None, 'pivot': [0.0, 0.0], 'pos': [0.0, 0.0], 'rot': 0.0, 'z': 0}}
    for b in seq:
        if b not in images:
            continue
        if b == 'frontCap':
            # Cùng biến đổi với bắp tay: điểm xoay ở vai, gốc trùng gốc xương frontArm.
            jx, jy = world['frontArm']
            cx0, cy0 = crops[b]
            bones[b] = {'name': b, 'parent': 'frontArm', 'frame': b,
                        'pivot': [round((jx - cx0) * k, 2), round((jy - cy0) * k, 2)], 'pos': [0.0, 0.0], 'rot': 0.0}
            continue
        jx, jy = world[b]
        px, py = world[PARENT[b]]
        cx0, cy0 = crops[b]
        bones[b] = {'name': b, 'parent': PARENT[b], 'frame': b,
                    'pivot': [round((jx - cx0) * k, 2), round((jy - cy0) * k, 2)],
                    'pos': [round((jx - px) * k, 2), round((jy - py) * k, 2)], 'rot': 0.0}
    if 'weapon' not in bones and 'hand' in fp.get('frontFore', {}) and 'frontFore' in bones:
        # Tướng tay không: xương weapon không ảnh ở giữa nắm đấm, để hiệu ứng bám theo tay như các tướng có vũ khí.
        jx, jy = fp['frontFore']['hand']
        px, py = world['frontFore']
        bones['weapon'] = {'name': 'weapon', 'parent': 'frontFore', 'frame': None, 'pivot': [0.0, 0.0],
                           'pos': [round((jx - px) * k, 2), round((jy - py) * k, 2)], 'rot': 0.0}

    # Cung (Hoa Vinh): "bow": {"top": [x, y], "bottom": [x, y], "draw", "width", "color", "core", "arrow"} trong rig-map, hai đầu
    # dây theo tọa độ sheet (lùi vào trong đầu bịt cung vài hàng điểm 136). Đổi sang tọa độ frame weapon trong atlas;
    # runtime (Puppet.ts) vẽ dây và mũi tên từ khối này. Thay art/source/hoa_vinh/bow_rig.py chạy sau build.
    bow = None
    if 'bow' in rmap and 'weapon' in crops:
        rbx, rby = fit['reference']['bbox'][:2]
        wx0, wy0 = crops['weapon']
        def to_frame(p):
            return [round(float((p[0] - rbx - wx0) * k), 2), round(float((p[1] - rby - wy0) * k), 2)]
        bow = {**rmap['bow'], 'top': to_frame(rmap['bow']['top']), 'bottom': to_frame(rmap['bow']['bottom'])}

    def compare(rig, imgs):
        render_compare(rig, imgs, src, comps, labels, rgb, fit, k, work / 'compare.png')
        render_poses(rig, imgs, work / 'poses.png')
    write_outputs(hero, work, bones, images, compare, draw=[b for b in seq if b in images], two_hand=bool(rmap.get('two_hand')),
                  bow=bow)


POSES = {
    # Góc lấy theo các khóa thật trong apps/game/src/battle/puppet/anims.ts để ảnh soát giống trong trận. Khóa aim, slide,
    # grip2 giải như runtime (Puppet.ts): cẳng tay đặt theo góc nắm của art gốc, cổ tay tối đa 40 độ, rig twoHand thì tay
    # sau nắm lên cán (pose_rig bên dưới).
    'nghi': {},
    'gio cao': {'frontArm': -140, 'aim': -95, 'torso': -9, 'backArm': 25, 'backFore': -25},
    'chem xuong': {'frontArm': -20, 'aim': 110, 'grip2': 1, 'torso': 13, 'backArm': -30, 'backFore': -10, 'frontLeg': -14, 'backLeg': 12},
    'dam toi': {'frontArm': -30, 'aim': 88, 'slide': 0.3, 'grip2': 1, 'torso': 11, 'backArm': 30, 'backFore': -15, 'frontLeg': -22, 'backLeg': 18},
    'gap khuyu': {'frontArm': -20, 'frontFore': -70, 'backArm': 15, 'backFore': -35},
    'chay': {'frontLeg': -30, 'backLeg': 30, 'frontArm': 25, 'frontFore': -35, 'backArm': -30, 'backFore': -35, 'weapon': 30, 'torso': 9},
    'trung don': {'torso': -12, 'head': -16, 'frontArm': 25, 'frontFore': -15, 'backArm': 25, 'backFore': -10},
    # Đòn phép, lấy khóa ở mốc chạm: cast (Gia Cát Lượng, tuyệt kỹ Chu Du), shoot (Chu Du), bless (Lưu Bị).
    'niem chu': {'torso': 6, 'head': 4, 'frontArm': -85, 'aim': 15, 'backArm': -70, 'backFore': -10},
    'nem': {'torso': 12, 'head': 4, 'frontArm': -110, 'aim': 40, 'backArm': 30, 'backFore': -10, 'frontLeg': -12, 'backLeg': 10},
    'ban phuoc': {'torso': -10, 'head': -16, 'frontArm': -160, 'aim': -40, 'backArm': -138, 'backFore': -26},
    # Đòn riêng lô 2: point (Chu Du), fan (Gia Cát Lượng) ở mốc chạm, cry (Lưu Bị) lúc dụi mắt. Khóa _front: các xương đưa lên
    # trên cùng như kênh front trong anims.ts (point không dùng kênh front, cry đưa cả hai tay).
    'chi kiem': {'_front': [], 'torso': 12, 'head': 6, 'frontArm': -27, 'frontFore': 33, 'weapon': 40, 'backArm': 28, 'backFore': -15, 'frontLeg': -14, 'backLeg': 10},
    'quat': {'torso': 8, 'head': 5, 'frontArm': -40, 'frontFore': 49, 'weapon': 40, 'backArm': 22, 'backFore': -28, 'frontLeg': -8, 'backLeg': 6},
    'khoc': {'torso': 6, 'head': 8, 'frontArm': -44, 'frontFore': -128, 'backArm': -49, 'backFore': -118, '_front': ['backArm', 'backFore', 'frontArm', 'frontFore']},
    # Bộ lõi (anim-engine): mỗi animation một tư thế đặc trưng, lấy giữa lúc quay hoặc ở mốc chạm. spin lệch bội
    # của 360 để thấy vũ khí đang quay (cán dài trượt tay vào giữa cán); frontBend, backBend là kênh bend.
    'xoay thuong': {'frontArm': -70, 'aim': 0, 'spin': 300, 'torso': -4, 'head': -4, 'backArm': -32, 'backFore': -25, 'frontLeg': -8, 'backLeg': 6},
    'mua gay': {'frontArm': -150, 'aim': -70, 'spin': 430, 'torso': -7, 'head': -11, 'backArm': 37, 'backFore': -25, 'frontLeg': -10, 'backLeg': 8},
    'xoay nguoi': {'_sx': {'root': -1}, '_move': {'root': [0, -16]}, 'frontArm': -40, 'aim': 80, 'torso': 6, 'backArm': 30, 'backFore': -20, 'frontLeg': -24, 'backLeg': 20},
    'lien hoan': {'frontArm': -150, 'aim': -45, 'grip2': 1, 'torso': -8, 'head': -6, 'backArm': 20, 'backFore': -20, 'frontLeg': -6, 'backLeg': 6},
    'luot chem': {'_move': {'root': [70, 2]}, 'frontArm': -30, 'aim': 95, 'grip2': 1, 'torso': 26, 'head': -6, 'backArm': 50, 'backFore': -10, 'frontLeg': -36, 'backLeg': 40},
    'nhay bo': {'_move': {'root': [40, -110]}, 'frontArm': -170, 'aim': -120, 'slide': 0.4, 'torso': -14, 'head': -12, 'backArm': -150, 'backFore': -30, 'frontLeg': -40, 'backLeg': 34},
    'huc': {'_move': {'root': [72, 2]}, 'torso': 32, 'head': 22, 'frontArm': 20, 'aim': 70, 'backArm': -25, 'backFore': -15, 'frontLeg': -20, 'backLeg': 30},
    'dam': {'frontArm': -88, 'frontBend': -5, 'backArm': -40, 'backBend': -110, 'torso': 14, 'head': 6, 'frontLeg': -18, 'backLeg': 14},
    'da': {'root': -12, '_move': {'root': [0, -14], 'frontLeg': [0, -12]}, 'torso': -18, 'head': -6, 'frontLeg': -105, 'backLeg': 14, 'frontArm': 40, 'aim': 30, 'backArm': -60, 'backBend': -40, '_front': []},
    'moc ham': {'_move': {'root': [10, -36]}, 'torso': -14, 'head': -14, 'frontArm': -140, 'frontBend': -60, 'backArm': 30, 'backBend': -30, 'frontLeg': 10, 'backLeg': -6},
    'nem qua vai': {'frontArm': 150, 'frontBend': -120, 'torso': -14, 'head': -8, 'backArm': -60, 'backBend': -50, 'frontLeg': -16, 'backLeg': 12, '_front': []},
    'giuong cung': {'frontArm': -88, 'aim': 0, 'backArm': 52, 'backBend': -152, 'torso': -6, 'head': 4, 'frontLeg': -14, 'backLeg': 12},
    'thoi sao': {'frontArm': -55, 'aim': 75, 'backArm': -50, 'backBend': -110, 'torso': -4, 'head': -6},
    'gam': {'_sx': {'root': 1.08}, 'torso': -14, 'head': -24, 'frontArm': -125, 'aim': -30, 'backArm': 70, 'backBend': -30, 'frontLeg': -14, 'backLeg': 12},
    'trieu hoi': {'_move': {'root': [0, -16]}, 'frontArm': -155, 'aim': -25, 'backArm': -165, 'backBend': -15, 'torso': -12, 'head': -18},
    'dam dat': {'_move': {'frontLeg': [0, -30]}, 'frontLeg': -65, 'backLeg': 6, 'torso': -8, 'head': -8, 'frontArm': -60, 'aim': 20, 'backArm': -50, 'backBend': -40, '_front': []},
    'lon nguoc': {'root': -180, '_move': {'root': [-20, -470]}, 'torso': 20, 'head': 16, 'frontLeg': -70, 'backLeg': -50, 'frontArm': -60, 'aim': 40, 'backArm': -60, 'backBend': -100, '_front': []},
    'niem phat': {'frontArm': -60, 'aim': 0, 'backArm': -40, 'backBend': -130, 'torso': 8, 'head': 14},
    'noc ruou': {'backArm': -80, 'backBend': -145, 'head': -22, 'torso': -11, 'frontArm': 15, 'aim': 0, '_front': ['backArm', 'backFore']},
    'tao dang': {'frontArm': 35, 'aim': 25, 'backArm': 35, 'backBend': -80, 'torso': -6, 'head': 10, 'frontLeg': -12, 'backLeg': 4, '_front': []},
}


WRIST_MAX, BEND_MIN, GRIP2_SPAN, SHOULDER_REACH, SPIN_HOLD = 60.0, -150.0, 0.17, 0.06, 25.0   # như Puppet.ts
WRIST_SOFT, SHOULDER_FIX_MAX = 30.0, 100.0   # đòn có aim: cổ tay bẻ tới mức này, phần thiếu do vai xoay bù tối đa (Puppet.ts)


def _wrap(a):
    return a - 360.0 * round(a / 360.0)


def _ang(m):
    return math.degrees(math.atan2(m[1, 0], m[0, 0]))


def _back_hand(images, bf):
    """Tâm nắm đấm tay sau trong hệ xương backFore: trọng tâm phần ảnh cách khuỷu từ 70% khoảng xa nhất trở ra (như rigs.ts)."""
    a = np.asarray(images['backFore'])[..., 3] > 128
    ys, xs = np.nonzero(a)
    d = np.hypot(xs - bf['pivot'][0], ys - bf['pivot'][1])
    sel = d >= d.max() * 0.7
    return xs[sel].mean() - bf['pivot'][0], ys[sel].mean() - bf['pivot'][1]


def pose_rig(rig, images, rots):
    """Rig ở một tư thế POSES: cộng góc từng xương, giải cẳng tay theo aim, kẹp cổ tay, tay sau nắm cán (grip2). Cùng thuật
    toán với Puppet.ts (solveFore, bendRot, spin, solveBackHand) để poses.png giống trong trận.
    Khóa thêm: frontBend, backBend (góc khuỷu tuyệt đối như kênh bend), spin (độ, cộng sau khi kẹp cổ tay; rig twoHand trượt
    tay vào giữa cán, tay kia nhả), _move {xương: [dx, dy]} (dời như kênh x, y), _sx {xương: hệ số} (root -1 là đang xoay người)."""
    posed = json.loads(json.dumps(rig))
    B = {b['name']: b for b in posed['bones']}
    for b in posed['bones']:
        b['rot'] = b.get('rot', 0.0) + rots.get(b['name'], 0.0)
    for n, (dx, dy) in rots.get('_move', {}).items():
        if n in B:
            B[n]['pos'] = [B[n]['pos'][0] + dx, B[n]['pos'][1] + dy]
    for n, v in rots.get('_sx', {}).items():
        if n in B:
            B[n]['sx'] = v
    # Góc khuỷu tuyệt đối: rot = bend + hướng bắp tay - hướng cẳng tay (cả hai đo trong hệ cục bộ).
    if 'frontBend' in rots and 'frontFore' in B and 'weapon' in B:
        ff, w0 = B['frontFore'], B['weapon']
        up = math.degrees(math.atan2(ff['pos'][1], ff['pos'][0]))
        fo = math.degrees(math.atan2(w0['pos'][1], w0['pos'][0]))
        ff['rot'] = rots['frontBend'] + up - fo
    if 'backBend' in rots and 'backFore' in images:
        bf = B['backFore']
        hx, hy = _back_hand(images, bf)
        bf['rot'] = rots['backBend'] + math.degrees(math.atan2(bf['pos'][1], bf['pos'][0])) - math.degrees(math.atan2(hy, hx))
    w = B.get('weapon')
    if not w:
        return posed, False
    tip, butt = (0.0, -1.0), 0.0
    if 'weapon' in images:
        a = np.asarray(images['weapon'])[..., 3] > 128
        ys, xs = np.nonzero(a)
        top = ys.min()
        tip = (xs[ys < top + 4].mean() - w['pivot'][0], top - w['pivot'][1])
        butt = max(0.0, a.shape[0] - w['pivot'][1])
    g_shaft = math.degrees(math.atan2(tip[1], tip[0]))
    g_fore = math.degrees(math.atan2(w['pos'][1], w['pos'][0]))
    g_upper = math.degrees(math.atan2(B['frontFore']['pos'][1], B['frontFore']['pos'][0]))
    if 'aim' in rots:
        # Tính trong hệ thân như runtime (không đọc góc thế giới, suy biến khi root sx qua 0).
        th_t = 0.0
        th_a = B['frontArm']['rot']
        S = g_shaft + rots['aim'] + th_t
        grip = g_shaft - g_fore
        # Vai bù phần khuỷu không gập ngược được, cổ tay chỉ bẻ tới WRIST_SOFT (như Puppet.shoulderFix).
        need = _wrap(S - grip - (g_upper + th_a))
        fix = need - WRIST_SOFT if need > WRIST_SOFT else (need - (BEND_MIN - WRIST_SOFT) if need < BEND_MIN - WRIST_SOFT else 0.0)
        fix = min(SHOULDER_FIX_MAX, max(-SHOULDER_FIX_MAX, fix))
        if fix:
            B['frontArm']['rot'] += fix
            th_a = B['frontArm']['rot']
        U = g_upper + th_a
        left = need - fix   # tư thế tĩnh nên không theo dõi qua khung như runtime (needPrev)
        F = U + min(0.0, max(BEND_MIN, left))
        wrist = min(WRIST_MAX, max(-WRIST_MAX, left - (F - U)))
        B['frontFore']['rot'] = F - g_fore - th_a
        w['rot'] = wrist
    else:
        w['rot'] = min(WRIST_MAX, max(-WRIST_MAX, w['rot']))
    slide = rots.get('slide', 0.0) * butt
    hold = 1.0
    if 'spin' in rots:
        w['rot'] += rots['spin']
        # Tư thế tĩnh nên chỉ xét độ lệch góc cầm (runtime xét thêm tốc độ quay).
        hold = min(1.0, max(0.0, 1 - abs(_wrap(rots['spin'])) / SPIN_HOLD))
        mid = -(math.hypot(*tip) - butt) / 2 if rig.get('twoHand') and 'weapon' in images else 0.0
        slide += (mid - slide) * (1 - hold)
    if slide:
        r = math.radians(w['rot'])
        w['pos'] = [w['pos'][0] + math.sin(r) * slide, w['pos'][1] - math.cos(r) * slide]
    root_sx = B['root'].get('sx', 1.0) if 'root' in B else 1.0
    hold *= min(1.0, max(0.0, (root_sx - 0.4) / 0.4))
    top_back = bool(rots.get('grip2')) and hold >= 0.5 and bool(rig.get('twoHand')) and 'weapon' in images and 'backFore' in images
    if top_back:
        world = compute_world(B)
        ba, bf = B['backArm'], B['backFore']
        hx, hy = _back_hand(images, bf)
        L1, L2 = math.hypot(*bf['pos']), math.hypot(hx, hy)
        up_ang, fore_ang = math.degrees(math.atan2(bf['pos'][1], bf['pos'][0])), math.degrees(math.atan2(hy, hx))
        H = rig['height']
        n = math.hypot(*tip) or 1
        ux, uy = -tip[0] / n, -tip[1] / n
        room = butt - slide - 0.03 * H
        below = room >= 0.09 * H
        S0 = world['backArm'][:2, 2]
        reach = L1 + L2 - 1
        best, T = float('inf'), None
        for add in (0, 0.04, -0.04, 0.08, 0.12):
            want = H * (GRIP2_SPAN + add)
            dd = slide + min(room, max(0.09 * H, want)) if below else slide - want
            p = world['weapon'] @ np.array([ux * dd, uy * dd, 1.0])
            dist = math.hypot(p[0] - S0[0], p[1] - S0[1])
            if dist <= reach:
                best, T = 0.0, p
                break
            if dist < best:
                best, T = dist, p
        if best > 0:
            shift = min(best - reach + 2, SHOULDER_REACH * H)
            P = world['torso']
            wx, wy = (T[0] - S0[0]) / best * shift, (T[1] - S0[1]) / best * shift
            det = P[0, 0] * P[1, 1] - P[1, 0] * P[0, 1] or 1
            ba['pos'] = [ba['pos'][0] + (P[1, 1] * wx - P[0, 1] * wy) / det, ba['pos'][1] + (P[0, 0] * wy - P[1, 0] * wx) / det]
            world = compute_world(B)
            S0 = world['backArm'][:2, 2]
        dist = min(reach, max(abs(L1 - L2) + 1, math.hypot(T[0] - S0[0], T[1] - S0[1])))
        base = math.atan2(T[1] - S0[1], T[0] - S0[0])
        A = math.acos(min(1, max(-1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist))))
        up = base + A if math.sin(base + A) >= math.sin(base - A) else base - A
        ex, ey = S0[0] + math.cos(up) * L1, S0[1] + math.sin(up) * L1
        fore = math.degrees(math.atan2(T[1] - ey, T[0] - ex))
        ba['rot'] = math.degrees(up) - up_ang - _ang(world['torso'])
        bf['rot'] = fore - fore_ang - (math.degrees(up) - up_ang)
    return posed, top_back


def render_poses(rig, images, path, cols=11):
    """Dựng thử các tư thế POSES (lưới cols cột) để soát đường cắt giữa các mảnh khi cử động."""
    H = rig['height']
    tiles = []
    for name, rots in POSES.items():
        posed, two = pose_rig(rig, images, rots)
        # Tư thế ra đòn: đưa cả tay cầm vũ khí lên trên cùng, như kênh "front" của animation ở runtime; tay sau nắm cán thì
        # bắp tay lên trước thân, nắm đấm trên cùng.
        if name != 'nghi' and posed.get('draw'):
            lift = rots.get('_front', ('frontArm', 'frontFore', 'weapon'))
            arm = [n for n in posed['draw'] if n in lift]
            posed['draw'] = [n for n in posed['draw'] if n not in arm] + arm
            if two:
                posed['draw'] = [n for n in posed['draw'] if n not in ('backArm', 'backFore')]
                posed['draw'] = posed['draw'][:-3] + ['backArm'] + posed['draw'][-3:] + ['backFore']
        im = render_rig(posed, images, (int(H * 1.25), int(H * 1.2)), (H * 0.62, H * 1.12), 1.0, (40, 32, 74, 255))
        ImageDraw.Draw(im).text((8, 8), name, fill=(255, 255, 255, 255))
        tiles.append(im)
    tw, th = tiles[0].width, tiles[0].height
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new('RGBA', (tw * min(cols, len(tiles)), th * rows), (24, 18, 48, 255))
    for i, t in enumerate(tiles):
        out.paste(t, ((i % cols) * tw, (i // cols) * th))
    out.convert('RGB').save(path)


def poses_from_public(hero, path=None):
    """Vẽ lại poses.png từ rig đã xuất (public/rigs/<id>), không dựng lại rig: dùng khi chỉ đổi bảng POSES."""
    base = ROOT / 'apps/game/public/rigs' / hero
    rig = json.loads((base / 'rig.json').read_text(encoding='utf-8'))
    sheet = json.loads((base / rig.get('atlas', 'atlas.json')).read_text(encoding='utf-8'))
    atlas = Image.open(base / sheet['meta']['image']).convert('RGBA')
    images = {}
    for b in rig['bones']:
        f = b.get('frame')
        if f:
            r = sheet['frames'][f]['frame']
            images[b['name']] = atlas.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']))
    out = Path(path) if path else ROOT / 'art/work' / hero / 'poses.png'
    out.parent.mkdir(parents=True, exist_ok=True)
    render_poses(rig, images, out)
    print(f'{hero}: {out}')


def slot_order(rig):
    """Thứ tự vẽ các mảnh (dưới lên trên): danh sách 'draw' nếu có, không thì suy từ cây xương và z (rig cũ)."""
    if rig.get('draw'):
        return list(rig['draw'])
    bones = {b['name']: b for b in rig['bones']}
    children = {}
    for b in rig['bones']:
        children.setdefault(b.get('parent'), []).append(b['name'])
    seq = []

    def visit(n):
        items = [(bones[c]['z'], c) for c in children.get(n, [])]
        if bones[n].get('frame'):
            items.append((0, None))
        for _, c in sorted(items, key=lambda t: (t[0], t[1] is not None)):
            if c is None:
                seq.append(n)
            else:
                visit(c)
    visit('root')
    return seq


def render_rig(rig, images, size, origin_xy, scale, bg=(0, 0, 0, 0)):
    """Vẽ rig lên canvas: gốc (bàn chân) đặt tại origin_xy, phóng theo scale, theo thứ tự vẽ phẳng."""
    bones = {b['name']: b for b in rig['bones']}
    world = compute_world(bones)
    canvas = Image.new('RGBA', size, bg)
    origin = np.array([[scale, 0, origin_xy[0]], [0, scale, origin_xy[1]], [0, 0, 1]])
    for n in slot_order(rig):
        b = bones[n]
        m = origin @ world[n] @ np.array([[1, 0, -b['pivot'][0]], [0, 1, -b['pivot'][1]], [0, 0, 1]])
        inv = np.linalg.inv(m)
        layer = images[n].transform(size, Image.AFFINE, data=tuple(inv[:2].flatten()), resample=Image.BILINEAR)
        canvas.alpha_composite(layer)
    return canvas


def render_compare(rig, images, src, comps, labels, rgb, fit, k, path):
    """Ba cột cùng tỉ lệ: hình mẫu gốc, rig dựng lại, bản đồ sai khác (đỏ là lệch nhiều)."""
    x0, y0, x1, y1 = fit['reference']['bbox']
    W, H = x1 - x0, y1 - y0
    ref_id = max(comps, key=lambda c: comps[c]['area'])
    rmask = labels[y0:y1, x0:x1] == comps[ref_id]['label']
    ref = rgb[y0:y1, x0:x1].copy()
    ref[~rmask] = 255
    feet = fit['reference']['feet']
    rig_img = render_rig(rig, images, (W, H), feet, 1.0 / k, (255, 255, 255, 255))
    # Dáng của rig lấy theo alpha chứ không theo độ sáng: áo trắng (Gia Cát Lượng) sáng như nền, đo theo độ sáng thì tụt còn 86%.
    rig_alpha = np.asarray(render_rig(rig, images, (W, H), feet, 1.0 / k))[..., 3] > 128
    got = np.asarray(rig_img.convert('RGB')).astype(np.float32)
    diff = np.abs(got - ref).mean(axis=2)
    heat = np.zeros((H, W, 3), np.uint8)
    heat[..., 0] = np.clip(diff * 2.2, 0, 255)
    heat[..., 1] = np.clip(120 - diff, 0, 120)
    union = rmask | rig_alpha
    heat[~union] = (20, 20, 30)
    sil_ref = rmask
    sil_got = rig_alpha
    iou = (sil_ref & sil_got).sum() / max(1, (sil_ref | sil_got).sum())
    if os.environ.get('RIG_DEBUG'):
        print(f'  dáng: hình mẫu {sil_ref.sum()}, rig {sil_got.sum()}, chung {(sil_ref & sil_got).sum()}')
    pix = (diff[union] < 40).mean()
    panel = Image.new('RGB', (W * 3 + 20, H + 40), (24, 22, 40))
    panel.paste(Image.fromarray(ref.astype(np.uint8)), (0, 40))
    panel.paste(rig_img.convert('RGB'), (W + 10, 40))
    panel.paste(Image.fromarray(heat), (W * 2 + 20, 40))
    d = ImageDraw.Draw(panel)
    d.text((8, 8), 'Art goc', fill=(255, 255, 255))
    d.text((W + 18, 8), 'Rig dung lai', fill=(255, 255, 255))
    d.text((W * 2 + 28, 8), f'Sai khac: trung khop dang {iou*100:.0f}%, diem anh gan dung {pix*100:.0f}%', fill=(255, 255, 255))
    panel.save(path)
    print(f'  so với art gốc: trùng khớp dáng {iou*100:.1f}%, điểm ảnh gần đúng {pix*100:.1f}%')


# Hình học

def mat(pos, rot_deg, sx=1.0, sy=1.0):
    """Ma trận cục bộ dời, xoay, co giãn (như setTransform của Pixi)."""
    r = math.radians(rot_deg)
    c, s_ = math.cos(r), math.sin(r)
    return np.array([[c * sx, -s_ * sy, pos[0]], [s_ * sx, c * sy, pos[1]], [0, 0, 1]], dtype=np.float64)


def compute_world(bones):
    world = {}
    def get(n):
        if n in world:
            return world[n]
        b = bones[n]
        local = mat(b['pos'], b['rot'], b.get('sx', 1.0), b.get('sy', 1.0))
        world[n] = local if b.get('parent') is None else get(b['parent']) @ local
        return world[n]
    for n in bones:
        get(n)
    return world


def world_bounds(b, p, wm):
    w, h = p['w'], p['h']
    px, py = b['pivot']
    corners = np.array([[-px, -py, 1], [w - px, -py, 1], [-px, h - py, 1], [w - px, h - py, 1]]).T
    pts = wm @ corners
    return pts[0].min(), pts[1].min(), pts[0].max(), pts[1].max()


def pack(images):
    """Xếp kệ đơn giản, ra kích thước lũy thừa 2."""
    items = sorted(images.items(), key=lambda kv: -kv[1].height)
    for width in (512, 1024, 2048):
        x = y = row_h = 0
        pos = {}
        ok = True
        for n, im in items:
            w, h = im.width + PAD * 2, im.height + PAD * 2
            if w > width:
                ok = False; break
            if x + w > width:
                x, y, row_h = 0, y + row_h, 0
            pos[n] = (x + PAD, y + PAD)
            x += w; row_h = max(row_h, h)
        if not ok:
            continue
        total_h = y + row_h
        hp = 1
        while hp < total_h:
            hp *= 2
        if hp <= width * 2:
            return pos, (width, hp)
    raise RuntimeError('Mảnh quá lớn để xếp atlas')


def render_preview(rig, images, path):
    bones = {b['name']: b for b in rig['bones']}
    world = compute_world(bones)
    H = rig['height']
    size = (int(H * 1.6), int(H * 1.35))
    canvas = render_rig(rig, images, size, (size[0] * 0.5, size[1] * 0.92), 1.0, (38, 30, 72, 255))
    origin = np.array([[1, 0, size[0] * 0.5], [0, 1, size[1] * 0.92], [0, 0, 1]])
    d = ImageDraw.Draw(canvas)
    for n, wm in world.items():
        p = origin @ wm @ np.array([0, 0, 1])
        d.ellipse([p[0] - 5, p[1] - 5, p[0] + 5, p[1] + 5], outline=(0, 255, 160, 255), width=2)
    gy = size[1] * 0.92
    d.line([0, gy, size[0], gy], fill=(255, 255, 255, 90), width=1)
    canvas.convert('RGB').save(path)


if __name__ == '__main__':
    # python build_rig.py <id>...          dựng lại rig
    # python build_rig.py --poses <id>...  chỉ vẽ lại art/work/<id>/poses.png từ rig đã xuất (khi đổi bảng POSES)
    args = sys.argv[1:]
    if args and args[0] == '--poses':
        for h in args[1:]:
            poses_from_public(h)
    else:
        for h in args:
            build(h)
