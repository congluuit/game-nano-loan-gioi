# Biểu cảm mặt cho con rối. Mảnh đầu của rig chỉ có một nét mặt; tool này thêm ba khung đầu cùng
# cỡ, cùng điểm xoay, chỉ khác vùng mặt: head_hit (nhăn mặt khi trúng đòn), head_shout (há miệng hét lúc ra đòn), head_blink
# (nhắm mắt, để chớp mắt lúc đứng nghỉ). Runtime (Puppet.ts) đổi texture mảnh đầu theo tình huống.
#
#   python tools/rig/add_faces.py ref <id>     cắt mảnh đầu từ atlas, phóng 4 lần trên nền trắng: art/work/<id>/faces/ref.png
#   vẽ ba đầu xếp hàng ngang theo ref.png, lưu ở art/source/<id>/faces.png
#   python tools/rig/add_faces.py pack <id>    cắt ba đầu, khớp vào mảnh đầu gốc, chỉ lấy vùng mặt, ghi thêm ba khung vào
#                                              atlas.webp, atlas.json và khóa "faces" trong rig.json; ảnh soát faces/check.png
#
# Vùng mặt: khóa "face_box": [x0, y0, x1, y1] trong art/source/<id>/rig-map.json (pixel của mảnh đầu trong atlas). Ngoài hộp
# giữ nguyên điểm ảnh gốc (mũ, tóc, râu ngoài hộp không đổi nên đổi khung không giật); mép hộp pha mềm 6 px.
import json, os, sys

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')   # console Windows cp1252 không in được tiếng Việt
import numpy as np
from PIL import Image
import cv2

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NAMES = ['head_hit', 'head_shout', 'head_blink']
UP = 4


def paths(hid):
    rig_dir = os.path.join(ROOT, 'apps', 'game', 'public', 'rigs', hid)
    work = os.path.join(ROOT, 'art', 'work', hid, 'faces')
    os.makedirs(work, exist_ok=True)
    return rig_dir, work


def head_piece(rig_dir):
    atlas = json.load(open(os.path.join(rig_dir, 'atlas.json'), encoding='utf-8'))
    img = Image.open(os.path.join(rig_dir, atlas['meta']['image'])).convert('RGBA')
    f = atlas['frames']['head']['frame']
    return atlas, img, f, img.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))


def cmd_ref(hid):
    rig_dir, work = paths(hid)
    _, _, f, head = head_piece(rig_dir)
    big = head.resize((f['w'] * UP, f['h'] * UP), Image.LANCZOS)
    bg = Image.new('RGBA', (big.width + 160, big.height + 160), (255, 255, 255, 255))
    bg.alpha_composite(big, (80, 80))
    out = os.path.join(work, 'ref.png')
    bg.convert('RGB').save(out)
    print(out, big.size)


def components(sheet):
    """Ba khối lớn nhất không phải nền trắng, trái sang phải."""
    rgb = np.asarray(sheet.convert('RGB')).astype(np.int16)
    fg = (np.abs(rgb - 255).sum(axis=2) > 40).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    order = sorted(range(1, n), key=lambda i: -stats[i, cv2.CC_STAT_AREA])[:3]
    order.sort(key=lambda i: stats[i, cv2.CC_STAT_LEFT])
    out = []
    for i in order:
        x, y, w, h = stats[i, :4]
        crop = np.asarray(sheet.convert('RGB'))[y:y + h, x:x + w].copy()
        mask = (lab[y:y + h, x:x + w] == i)
        out.append((crop, mask))
    return out


def align(crop, mask, head, box):
    """Đưa một đầu trên sheet về hệ của mảnh đầu gốc: co theo hộp bao rồi tinh chỉnh bằng ECC trên ảnh xám."""
    H, W = head.shape[:2]
    a = head[:, :, 3] > 40
    ys, xs = np.where(a)
    hx0, hy0, hx1, hy1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    s = ((hx1 - hx0) / crop.shape[1] + (hy1 - hy0) / crop.shape[0]) / 2
    M = np.array([[s, 0, hx0], [0, s, hy0]], np.float32)
    gray_c = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY)
    gray_c[~mask] = 255
    # Khớp đặc trưng (SIFT + RANSAC, phép đồng dạng) thay cho khớp theo hộp bao khi đủ điểm: sheet vẽ lại dải mũ, lông mũ dài
    # ngắn khác bản gốc thì hộp bao lệch cả chục px (Gia Cát Lượng: dải mũ thứ hai hiện giữa trán).
    try:
        sift = cv2.SIFT_create()
        hb0 = cv2.cvtColor((head[:, :, :3].astype(np.float32) * (head[:, :, 3:4] / 255.0) + 255 * (1 - head[:, :, 3:4] / 255.0)).astype(np.uint8), cv2.COLOR_RGB2GRAY)
        up = cv2.resize(hb0, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
        k1, d1 = sift.detectAndCompute(gray_c, None)
        k2, d2 = sift.detectAndCompute(up, None)
        good = [m for m, n in cv2.BFMatcher().knnMatch(d1, d2, k=2) if m.distance < 0.72 * n.distance]
        if len(good) >= 12:
            src = np.float32([k1[m.queryIdx].pt for m in good])
            dst = np.float32([k2[m.trainIdx].pt for m in good]) / UP
            Ms, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.5)
            if Ms is not None and inl is not None and int(inl.sum()) >= 10 and 0.5 * s < float(np.hypot(Ms[0, 0], Ms[1, 0])) < 2 * s:
                M = Ms.astype(np.float32)
    except cv2.error as e:
        print('  SIFT lỗi, giữ khớp theo hộp bao:', e)
    white = np.full((H, W, 3), 255, np.uint8)
    hb = (head[:, :, :3].astype(np.float32) * (head[:, :, 3:4] / 255.0) + white * (1 - head[:, :, 3:4] / 255.0)).astype(np.uint8)
    gray_h = cv2.cvtColor(hb, cv2.COLOR_RGB2GRAY)
    warped = cv2.warpAffine(gray_c, M, (W, H), flags=cv2.INTER_AREA, borderValue=255)
    try:
        W2 = np.eye(2, 3, dtype=np.float32)
        crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5)
        # Chỉ khớp quanh mặt (hộp mặt nới ra tai, tóc, mũ): lông mũ, tóc xa mặt sheet vẽ lại lệch, kéo cả phép khớp đi sai.
        x0, y0, x1, y1 = box
        em = np.zeros((H, W), np.uint8)
        px, py = int((x1 - x0) * 0.7), int((y1 - y0) * 0.5)
        em[max(0, y0 - py):min(H, y1 + py // 2), max(0, x0 - px):min(W, x1 + px // 3)] = 255
        _, W2 = cv2.findTransformECC(cv2.GaussianBlur(gray_h, (5, 5), 0), cv2.GaussianBlur(warped, (5, 5), 0), W2, cv2.MOTION_AFFINE, crit, em, 5)
        A = np.vstack([M, [0, 0, 1]])
        B = np.vstack([cv2.invertAffineTransform(W2), [0, 0, 1]])
        M = (B @ A)[:2].astype(np.float32)
    except cv2.error as e:
        print('  ECC không hội tụ, giữ khớp theo hộp bao:', e)
    out = cv2.warpAffine(crop, M, (W, H), flags=cv2.INTER_AREA, borderValue=(255, 255, 255))
    # Mặt nạ phần có hình của đầu trên sheet sau khi khớp (co vào 1 px): chỗ là nền trắng thì giữ điểm ảnh gốc, không thì mép mặt
    # dính viền trắng.
    fg = cv2.warpAffine(mask.astype(np.uint8) * 255, M, (W, H), flags=cv2.INTER_AREA, borderValue=0)
    fg = cv2.erode((fg > 200).astype(np.uint8), np.ones((3, 3), np.uint8))
    return out, fg


def auto_box(comps, head):
    """Hộp mặt tự dò: ba đầu chỉ khác nhau ở mắt, mày, miệng, nên vùng ba bản khớp thô lệch nhau nhiều nhất là mặt."""
    H, W = head.shape[:2]
    full = [0, 0, W, H]
    grays = [cv2.GaussianBlur(cv2.cvtColor(align(c, m, head, full)[0], cv2.COLOR_RGB2GRAY), (0, 0), 2.5).astype(np.float32) for c, m in comps]
    var = np.std(np.stack(grays), axis=0)
    # Chỉ xét bên trong mảnh (cách mép 6 px): mép tóc, lông mũ sheet vẽ lại lệch vài px cũng thành khác biệt.
    inner = cv2.erode((head[:, :, 3] > 200).astype(np.uint8), np.ones((13, 13), np.uint8))
    var = var * inner
    hot = (var > max(12.0, var.max() * 0.45)).astype(np.uint8)
    hot = cv2.morphologyEx(hot, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(hot, 8)
    if n < 2:
        sys.exit('không tự dò được hộp mặt, ghi "face_box" vào rig-map.json')
    i = max(range(1, n), key=lambda k: var[lab == k].sum())
    x, y, w, h = stats[i, :4]
    pad = 9
    return [max(0, int(x - pad)), max(0, int(y - pad)), min(W, int(x + w + pad)), min(H, int(y + h + pad))]


def cmd_pack(hid):
    rig_dir, work = paths(hid)
    atlas, img, f, head_img = head_piece(rig_dir)
    head = np.asarray(head_img).copy()
    H, W = head.shape[:2]
    rmap = json.load(open(os.path.join(ROOT, 'art', 'source', hid, 'rig-map.json'), encoding='utf-8'))
    box = rmap.get('face_box')
    sheet = Image.open(os.path.join(ROOT, 'art', 'source', hid, 'faces.png'))
    comps = components(sheet)
    if len(comps) != 3:
        sys.exit('faces.png phải có đúng ba đầu rời nhau, tìm được %d' % len(comps))
    if not box:
        box = auto_box(comps, head)
        print('  hộp mặt tự dò:', box, '(ghi "face_box" vào rig-map.json nếu cần ép)')
    x0, y0, x1, y1 = [int(v) for v in box]
    m = np.zeros((H, W), np.float32)
    m[y0:y1, x0:x1] = 1
    m = cv2.GaussianBlur(m, (0, 0), 3)[:, :, None]
    frames = []
    for name, (crop, mask) in zip(NAMES, comps):
        al, fg = align(crop, mask, head, [int(v) for v in box])
        mm = m * fg[:, :, None]
        out = head.copy().astype(np.float32)
        out[:, :, :3] = out[:, :, :3] * (1 - mm) + al.astype(np.float32) * mm
        out = out.astype(np.uint8)
        # Ngoài nét của mảnh gốc không vẽ gì thêm: alpha giữ của mảnh gốc.
        frames.append((name, Image.fromarray(out, 'RGBA')))
    # Xếp ba khung mới xuống dưới atlas (nới chiều cao), bỏ khung cũ nếu chạy lại.
    for name in NAMES:
        atlas['frames'].pop(name, None)
    used_h = max(v['frame']['y'] + v['frame']['h'] for v in atlas['frames'].values()) + 3
    need_w = 3 * (W + 3) + 3
    AW = max(img.width, need_w)
    new = Image.new('RGBA', (AW, used_h + H + 3), (0, 0, 0, 0))
    new.alpha_composite(img.crop((0, 0, img.width, min(img.height, used_h))), (0, 0))
    x = 3
    for name, im in frames:
        new.alpha_composite(im, (x, used_h))
        atlas['frames'][name] = {'frame': {'x': x, 'y': used_h, 'w': W, 'h': H}, 'rotated': False, 'trimmed': False,
                                 'spriteSourceSize': {'x': 0, 'y': 0, 'w': W, 'h': H}, 'sourceSize': {'w': W, 'h': H}}
        x += W + 3
    atlas['meta']['size'] = {'w': new.width, 'h': new.height}
    new.save(os.path.join(rig_dir, atlas['meta']['image']), lossless=False, quality=92, method=6)
    json.dump(atlas, open(os.path.join(rig_dir, 'atlas.json'), 'w', encoding='utf-8'), indent=1)
    rig_path = os.path.join(rig_dir, 'rig.json')
    rig = json.load(open(rig_path, encoding='utf-8'))
    rig['faces'] = {'hit': 'head_hit', 'shout': 'head_shout', 'blink': 'head_blink'}
    json.dump(rig, open(rig_path, 'w', encoding='utf-8'), indent=1)
    # Ảnh soát trên nền tối: gốc và ba khung, phóng 2 lần.
    chk = Image.new('RGBA', ((W + 8) * 4, H + 8), (36, 28, 72, 255))
    for i, im in enumerate([head_img] + [fr[1] for fr in frames]):
        chk.alpha_composite(im, (4 + i * (W + 8), 4))
    chk = chk.resize((chk.width * 2, chk.height * 2), Image.LANCZOS)
    chk.save(os.path.join(work, 'check.png'))
    print('xong', hid, 'atlas', new.size, os.path.join(work, 'check.png'))


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('ref', 'pack'):
        sys.exit(__doc__ or 'python tools/rig/add_faces.py ref|pack <id>')
    (cmd_ref if sys.argv[1] == 'ref' else cmd_pack)(sys.argv[2])
