"""Bước 1.5 của pipeline rig: dò vị trí, góc xoay, tỉ lệ của từng mảnh trên hình mẫu đã ráp sẵn
(khối lớn nhất bên trái sheet), để rig dựng ra khớp đúng tư thế trong art gốc.

Dùng:  python tools/rig/fit_reference.py <hero_id> [...]
Ra:    art/work/<id>/fit.json (phép biến đổi của từng mảnh vào hệ tọa độ hình mẫu)
       art/work/<id>/fit.png  (đường viền các mảnh đặt lên hình mẫu, để soát bằng mắt)

Cách dò (mỗi mảnh dùng cách đầu tiên đạt yêu cầu):
  1. SIFT + RANSAC (phép đồng dạng: xoay, co giãn đều, dời). Chịu được việc sheet vẽ lại mảnh hơi khác hình mẫu.
  2. So khớp mẫu có mask, tỉ lệ cố định lấy từ các mảnh đã khớp, góc giới hạn, chỉ tìm trong vùng hợp lý.
  3. Đặt theo giải phẫu: chân đặt lên bàn chân dò được ở đáy hình mẫu, tay sau gắn vào vai sau của thân.
Ghi đè bằng tay trong rig-map.json: "fit": { "<mảnh>": { "method": "anatomy" } } để bỏ qua dò tự động;
"fit": { "hand": [x, y], "shoulder": [x, y] } để ép bàn tay trên cán, vai tay cầm vũ khí; "grip_band": [lo, hi] để chặn đoạn
dò bàn tay dọc vũ khí. Tướng tay không: bỏ "weapon" khỏi "parts", cả hai tay đều là tay buông.
Khóa tay thêm (tọa độ hình mẫu; không khai thì hành vi như cũ):
  "fit": { "back_shoulder": [x, y] }    ép vai tay buông khi tay buông phải giải IK (ống tay áo trơn, SIFT trượt)
  "fit": { "frontArm": { "elbow": 0.44 } } hoặc [0.38, 0.44]   tỉ lệ khuỷu IK của tay cầm vũ khí thử (mặc định ELBOW_RATIOS)
  "fit": { "elbow": [x, y] }            ép khuỷu tay cầm vũ khí: giữ vai và bàn tay, đặt lại hai đoạn cho khuỷu đúng điểm này
  "fit": { "<tay buông>": { "elbow_at": [x, y], "tip_at": [x, y], "anchor": [px, py], "elbow": tỉ lệ } }   ghim tay buông:
        mảnh tay thẳng đặt bằng hai mốc, anchor (tọa độ mảnh, mặc định điểm khuỷu theo "elbow") tới elbow_at, mút nắm
        đấm tới tip_at; hai đoạn chung một ma trận, cắt khuỷu theo "elbow" (mặc định FREE_ELBOW)
"""
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_rig import cut_part, load, segment  # noqa: E402

BONES = ['torso', 'head', 'weapon', 'frontArm', 'frontFore', 'backArm', 'backFore', 'frontLeg', 'backLeg']
MIN_INLIERS = 10
SCALE_RANGE = (0.8, 1.35)
MAX_ANGLE = {'head': 25, 'torso': 20, 'frontLeg': 40, 'backLeg': 40, 'frontArm': 140, 'backArm': 140, 'weapon': 80}
TEMPLATE_ANGLES = {'frontLeg': 30, 'backLeg': 30, 'frontArm': 90, 'backArm': 60}
TEMPLATE_MIN_SCORE = 0.35
ELBOW_RATIOS = (0.38, 0.44, 0.5, 0.56, 0.62)      # khuỷu nằm ở đâu trên đoạn vai tới nắm đấm của mảnh tay thẳng
ARM_SCALES = (0.86, 0.93, 1.0, 1.07, 1.15)  # tay trong hình mẫu có thể ngắn, dài hơn mảnh vẽ riêng
SHOULDER_DX = (-30, -15, 0, 15, 30, 45, 60)   # dò vai quanh điểm ước lượng (px hình mẫu)
SHOULDER_DY = (-20, -10, 0)   # không dời vai xuống: bắp tay trần không khớp giáp vai nên điểm số thích kéo vai xuống, bắp tay ngắn lại
HIDDEN_ARM = 0.45   # tỉ lệ vùng bắp tay mà thân giải thích tốt hơn hẳn, quá ngưỡng thì xếp tay sau thân (Lữ Bố 39%, Trư Bát Giới 50%)
FREE_ELBOW = 0.46   # tay buông: khuỷu ở chừng 46% đoạn vai tới nắm đấm (chibi: bắp tay ngắn hơn cẳng tay kèm nắm đấm)


def similarity(scale, angle_cw, tx, ty):
    r = math.radians(angle_cw)
    c, s = math.cos(r) * scale, math.sin(r) * scale
    return np.array([[c, -s, tx], [s, c, ty]], dtype=np.float64)


def apply(m, pt):
    return (m[0, 0] * pt[0] + m[0, 1] * pt[1] + m[0, 2], m[1, 0] * pt[0] + m[1, 1] * pt[1] + m[1, 2])


def decompose(m):
    return math.hypot(m[0, 0], m[1, 0]), math.degrees(math.atan2(m[1, 0], m[0, 0]))


def sift_fit(sift, bf, part, kr, dr, region_ok):
    g = cv2.cvtColor(part[..., :3], cv2.COLOR_RGB2GRAY)
    mask = (part[..., 3] > 128).astype(np.uint8) * 255
    kp, dp = sift.detectAndCompute(g, mask)
    if dp is None or len(kp) < 4:
        return None
    good = [a for a, b in (x for x in bf.knnMatch(dp, dr, k=2) if len(x) == 2) if a.distance < 0.75 * b.distance]
    good = [g_ for g_ in good if region_ok(*kr[g_.trainIdx].pt)]
    if len(good) < 4:
        return None
    sp = np.float32([kp[x.queryIdx].pt for x in good])
    dpt = np.float32([kr[x.trainIdx].pt for x in good])
    m, inl = cv2.estimateAffinePartial2D(sp, dpt, method=cv2.RANSAC, ransacReprojThreshold=6.0, maxIters=5000, confidence=0.995)
    if m is None:
        return None
    return m, int(inl.sum())


def warp(part, m_sim):
    """Đặt mảnh theo phép đồng dạng vào khung nhỏ nhất chứa nó. Trả ảnh và ma trận đã dời gốc."""
    h, w = part.shape[:2]
    pts = np.array([apply(m_sim, p) for p in [(0, 0), (w, 0), (0, h), (w, h)]])
    x0, y0 = pts[:, 0].min(), pts[:, 1].min()
    m2 = m_sim.copy(); m2[0, 2] -= x0; m2[1, 2] -= y0
    nw, nh = int(math.ceil(pts[:, 0].max() - x0)) + 1, int(math.ceil(pts[:, 1].max() - y0)) + 1
    return cv2.warpAffine(part, m2, (nw, nh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0)), m2


def template_fit(ref, part, scale, angles, window):
    best = (-1.0, None)
    for a in angles:
        t, m2 = warp(part, similarity(scale, a, 0, 0))
        th, tw = t.shape[:2]
        if th >= ref.shape[0] or tw >= ref.shape[1]:
            continue
        mk = (t[..., 3] > 128).astype(np.float32)
        res = cv2.matchTemplate(ref, t[..., :3].astype(np.float32), cv2.TM_CCOEFF_NORMED, mask=np.dstack([mk] * 3))
        res = np.nan_to_num(res, nan=-1.0, posinf=-1.0, neginf=-1.0)
        ys, xs = np.mgrid[0:res.shape[0], 0:res.shape[1]]
        res = np.where(window(xs + tw / 2, ys + th / 2), res, -1.0)
        _, sc, _, loc = cv2.minMaxLoc(res)
        if sc > best[0]:
            m = m2.copy(); m[0, 2] += loc[0]; m[1, 2] += loc[1]
            best = (float(sc), m)
    return best


def feet_from_reference(ref_mask):
    """Hai bàn chân: các khối điểm ảnh trong dải 7% dưới cùng của hình mẫu, lấy 2 khối lớn nhất (trái, phải)."""
    h = ref_mask.shape[0]
    rows = np.nonzero(ref_mask.any(axis=1))[0]
    bottom = rows.max()
    band = ref_mask[int(bottom - h * 0.07):bottom + 1]
    lab, n = ndimage.label(band)
    if n == 0:
        return []
    areas = ndimage.sum(band, lab, index=np.arange(1, n + 1))
    idx = np.argsort(areas)[::-1][:2] + 1
    feet = []
    for k in idx:
        ys, xs = np.nonzero(lab == k)
        feet.append((float(xs.mean()), float(bottom)))
    return sorted(feet)


def col_mean(mask, r0, r1):
    rows = mask[max(0, r0):max(r0 + 1, r1)]
    ys, xs = np.nonzero(rows)
    return float(xs.mean()) if len(xs) else mask.shape[1] / 2


def find_hand(ref, weapon, m, grip_default):
    """Chỗ bàn tay trên cán vũ khí: dọc trục vũ khí, đoạn mà hình mẫu khác hẳn mảnh vũ khí (bàn tay che cán)."""
    H, W = ref.shape[:2]
    wimg = cv2.warpAffine(weapon, m, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    wm = wimg[..., 3] > 160
    diff = np.abs(ref - wimg[..., :3].astype(np.float32)).mean(axis=2)
    occ = wm & (diff > 60)
    ys, xs = np.nonzero(wm)
    fallback = apply(m, (weapon.shape[1] / 2, weapon.shape[0] * grip_default))
    if len(xs) < 50:
        return fallback
    pts = np.stack([xs, ys], 1).astype(np.float64)
    c = pts.mean(0)
    _, _, vt = np.linalg.svd(pts - c, full_matrices=False)
    axis = vt[0]
    if axis[1] < 0:
        axis = -axis
    proj = (pts - c) @ axis
    perp = (pts - c) @ np.array([-axis[1], axis[0]])
    bins = np.linspace(proj.min(), proj.max(), 80)
    ratio = np.zeros(len(bins) - 1)
    for i in range(len(bins) - 1):
        sel = (proj >= bins[i]) & (proj < bins[i + 1]) & (np.abs(perp) < 25)
        if sel.sum() > 5:
            ratio[i] = occ[ys[sel], xs[sel]].mean()
    # Chỉ tìm ở đoạn giữa (20% đến 85% chiều dài), lấy đoạn liên tục dài nhất bị che nhiều.
    best, cur, rng, start = 0, 0, None, 0
    for i in range(len(ratio)):
        if ratio[i] > 0.45 and 0.2 <= i / len(ratio) <= 0.85:
            if cur == 0:
                start = i
            cur += 1
            if cur > best:
                best, rng = cur, (start, i)
        else:
            cur = 0
    if rng is None or best < 2:
        return fallback
    t = (bins[rng[0]] + bins[rng[1] + 1]) / 2
    p = c + axis * t
    return float(p[0]), float(p[1])


def weapon_axis(weapon, m, shape):
    H, W = shape
    wimg = cv2.warpAffine(weapon, m, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    ys, xs = np.nonzero(wimg[..., 3] > 160)
    pts = np.stack([xs, ys], 1).astype(np.float64)
    c = pts.mean(0)
    _, _, vt = np.linalg.svd(pts - c, full_matrices=False)
    axis = vt[0] if vt[0][1] >= 0 else -vt[0]
    proj = (pts - c) @ axis
    return c, axis, proj.min(), proj.max()


def find_hand_skin(ref, weapon, m, arm, band_frac=(0.1, 0.9)):
    """Bàn tay nắm vũ khí = vùng màu da (lấy từ nắm đấm của mảnh tay) nằm đè lên thân vũ khí trong hình mẫu.
    Chỉ xét điểm ảnh thuộc vùng vũ khí, nên bụng, mặt cùng màu da ở cạnh không bị lẫn.
    band_frac: đoạn dọc vũ khí được tìm (tính từ đầu mũi). Kiếm cầm ở chuôi, sát mút dưới, nên phải nới quá 0,9; hoa văn
    lửa cam trên lưỡi kiếm Chu Du cùng tông da nên phải chặn cả đầu trên ("grip_band" trong rig-map.json)."""
    H, W = ref.shape[:2]
    wimg = cv2.warpAffine(weapon, m, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    wm = cv2.dilate((wimg[..., 3] > 160).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    c, axis, lo, hi = weapon_axis(weapon, m, (H, W))
    L = hi - lo
    ah = arm.shape[0]
    fist = arm[int(ah * 0.84):]
    rgbf = fist[..., :3][fist[..., 3] > 128].astype(np.float32)
    rgbf = rgbf[rgbf.mean(axis=1) > 70]
    if len(rgbf) < 30:
        return None
    skin = np.median(rgbf, axis=0)
    yy, xx = np.mgrid[0:H, 0:W]
    pr = (xx - c[0]) * axis[0] + (yy - c[1]) * axis[1]
    band = (pr > lo + band_frac[0] * L) & (pr < lo + band_frac[1] * L)
    skin_like = np.linalg.norm(ref - skin, axis=2) < 50
    # Phải khác hẳn chính vũ khí ở cùng chỗ (thứ đang che vũ khí), để loại phần trang trí màu gần da của vũ khí.
    occluding = np.abs(ref - wimg[..., :3].astype(np.float32)).mean(axis=2) > 55
    cand = wm & band & skin_like & occluding & (ref.min(axis=2) < 250)
    lab, n = ndimage.label(cand)
    if n == 0:
        return None
    areas = ndimage.sum(cand, lab, index=np.arange(1, n + 1))
    k = int(np.argmax(areas)) + 1
    if areas[k - 1] < 120:
        return None
    ys, xs = np.nonzero(lab == k)
    return float(xs.mean()), float(ys.mean())


def find_fist(ref, weapon, m, arm, scale):
    """Dò nắm đấm (32% dưới của mảnh tay) dọc thân vũ khí, trong hành lang 50 px quanh trục, đoạn 10% đến 90% chiều dài."""
    H, W = ref.shape[:2]
    c, axis, lo, hi = weapon_axis(weapon, m, (H, W))
    L = hi - lo
    ah = arm.shape[0]
    fist = arm[int(ah * 0.68):]
    ys_, xs_ = np.nonzero(fist[..., 3] > 128)
    if len(xs_) < 50:
        return None
    fist = fist[ys_.min():ys_.max() + 1, xs_.min():xs_.max() + 1]
    best = (-1.0, None)
    for ang in range(-120, 121, 15):
        t, _ = warp(fist, similarity(scale, ang, 0, 0))
        th, tw = t.shape[:2]
        mk = (t[..., 3] > 128).astype(np.float32)
        res = cv2.matchTemplate(ref, t[..., :3].astype(np.float32), cv2.TM_CCOEFF_NORMED, mask=np.dstack([mk] * 3))
        res = np.nan_to_num(res, nan=-1.0, posinf=-1.0, neginf=-1.0)
        yy, xx = np.mgrid[0:res.shape[0], 0:res.shape[1]]
        cx, cy = xx + tw / 2 - c[0], yy + th / 2 - c[1]
        pr = cx * axis[0] + cy * axis[1]
        pe = -cx * axis[1] + cy * axis[0]
        ok = (np.abs(pe) < 50) & (pr > lo + 0.1 * L) & (pr < lo + 0.9 * L)
        res = np.where(ok, res, -1.0)
        _, sc, _, loc = cv2.minMaxLoc(res)
        if sc > best[0]:
            best = (float(sc), (loc[0] + tw / 2, loc[1] + th / 2))
    return best[1] if best[0] >= 0.3 else None


def find_free_fist(ref, rmask, arm, side, tcx, tcy, body=None):
    """Nắm đấm tay buông ở một bên thân (side -1 trái, +1 phải): khối màu da (lấy từ nắm đấm của mảnh tay) nằm dưới tâm
    thân, ngoài mảnh thân, màu gần da nhất. Dùng khi SIFT không khớp được mảnh tay (tay bên xa vẽ lật, tay áo trơn ít chi tiết).
    body: vùng mảnh thân đã đặt; nắm đấm tay buông nằm ngoài mép thân, còn hoa văn vàng trên vạt áo (Lưu Bị) gần màu da."""
    H, W = ref.shape[:2]
    ah = arm.shape[0]
    fist = arm[int(ah * 0.84):]
    rgbf = fist[..., :3][fist[..., 3] > 128].astype(np.float32)
    rgbf = rgbf[rgbf.mean(axis=1) > 70]
    if len(rgbf) < 30:
        return None
    skin = np.median(rgbf, axis=0)
    yy, xx = np.mgrid[0:H, 0:W]
    cand = rmask & (np.linalg.norm(ref - skin, axis=2) < 50) & ((xx - tcx) * side > 0) & (yy > tcy)
    if body is not None:
        cand &= ~body
    cand = ndimage.binary_opening(cand, iterations=2)
    lab, n = ndimage.label(cand)
    if n == 0:
        return None
    idx = np.arange(1, n + 1)
    areas = ndimage.sum(cand, lab, index=idx)
    # Chọn khối có màu trung bình gần màu da nhất, không phải khối to nhất: hoa văn vàng (233, 174, 82) cách màu da nắm đấm
    # Sheet (221, 146, 97) chỉ khoảng 34 nên lọt ngưỡng 50 và có khối to hơn nắm đấm thật (cách 16).
    dist = ndimage.mean(np.linalg.norm(ref - skin, axis=2), lab, index=idx)
    ok = areas >= 200
    if not ok.any():
        return None
    k = int(idx[ok][np.argmin(dist[ok])])
    ys, xs = np.nonzero(lab == k)
    return float(xs.mean()), float(ys.mean())


def arm_points(A, ratio):
    """Vai, khuỷu, nắm đấm trên mảnh tay thẳng (tọa độ mảnh). Khuỷu nằm trên đoạn vai tới nắm đấm theo tỉ lệ ratio."""
    m = A[..., 3] > 128
    ah = A.shape[0]
    sh = (col_mean(m, 0, int(ah * 0.18)), ah * 0.1)
    fist = (col_mean(m, int(ah * 0.72), ah), ah * 0.84)
    ey = sh[1] + (fist[1] - sh[1]) * ratio
    el = (col_mean(m, int(ey) - 6, int(ey) + 6), ey)
    return sh, el, fist


def fist_tip(A):
    """Mút dưới nắm đấm của mảnh tay thẳng (tọa độ mảnh)."""
    m = A[..., 3] > 128
    ah = A.shape[0]
    return (col_mean(m, int(ah * 0.9), ah), ah * 0.97)


def map_two(p, q, P, Q):
    """Phép đồng dạng đưa điểm p tới P và q tới Q."""
    vp = (q[0] - p[0], q[1] - p[1])
    vP = (Q[0] - P[0], Q[1] - P[1])
    sc = math.hypot(*vP) / max(1e-6, math.hypot(*vp))
    ang = math.degrees(math.atan2(vP[1], vP[0]) - math.atan2(vp[1], vp[0]))
    m = similarity(sc, ang, 0, 0)
    q0 = apply(m, p)
    m[0, 2] = P[0] - q0[0]
    m[1, 2] = P[1] - q0[1]
    return m


def elbow_ik(S, Hd, L1, L2, bend):
    """IK hai đoạn: khuỷu E sao cho |SE| = L1, |EH| = L2. bend chọn một trong hai nghiệm (khuỷu chĩa về hai phía)."""
    dx, dy = Hd[0] - S[0], Hd[1] - S[1]
    d = math.hypot(dx, dy)
    if d >= L1 + L2:
        k = L1 / (L1 + L2)
        return (S[0] + dx * k, S[1] + dy * k)
    d = max(d, abs(L1 - L2) + 1e-3)
    a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
    h = math.sqrt(max(0.0, L1 * L1 - a * a))
    ux, uy = dx / d, dy / d
    return (S[0] + ux * a - bend * uy * h, S[1] + uy * a + bend * ux * h)


def explained_diff(ref, rmask, parts, fits):
    """Với mỗi điểm ảnh của hình mẫu: sai màu nhỏ nhất mà các mảnh đã đặt (thân, đầu, chân, vũ khí, tay buông) đạt được ở đó.
    Điểm không mảnh nào phủ thì coi như chưa được giải thích (120)."""
    H, W = ref.shape[:2]
    best = np.full((H, W), 120.0, np.float32)
    for f in fits.values():
        w = cv2.warpAffine(segment(parts[f['part']], f.get('rows')), np.array(f['matrix']), (W, H),
                           flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
        mk = w[..., 3] > 128
        d = np.abs(w[..., :3].astype(np.float32) - ref).mean(axis=2)
        best = np.where(mk & (d < best), d, best)
    best[~rmask] = 0.0
    return best


def fit_held_arm(ref, rmask, A, S0, Hd, limb_scale, base, side=1, search=True, ratios=ELBOW_RATIOS):
    """Tay cầm vũ khí: tách mảnh tay thẳng thành bắp tay và cẳng tay, giải IK hai đoạn từ vai tới bàn tay Hd.
    Thử vài vị trí vai quanh điểm ước lượng S0, vài vị trí khuỷu, vài cỡ tay, hai chiều gập. Điểm của một phương án: tổng
    phần mà hai đoạn tay giải thích hình mẫu tốt hơn các mảnh khác (base). Nhờ vậy cẳng tay không chiếm bụng cùng màu da,
    vì thân đã giải thích bụng tốt hơn. Điểm ảnh rơi ra ngoài hình mẫu bị phạt nặng.
    Vai phải được dò vì ước lượng từ mảnh thân hay trượt vào giữa ngực khi thân hẹp ở cổ (Trư Bát Giới lệch 60 px).
    Khuỷu không được cao hơn vai: tay cầm vũ khí lúc đứng nghỉ luôn có khuỷu chĩa xuống."""
    H, W = ref.shape[:2]
    # Chỉ tính trong vùng quanh vai và bàn tay cho nhanh (hơn nghìn phương án).
    R = A.shape[0] * limb_scale * 1.3
    rx0, ry0 = int(max(0, min(S0[0], Hd[0]) - R)), int(max(0, min(S0[1], Hd[1]) - R))
    rx1, ry1 = int(min(W, max(S0[0], Hd[0]) + R)), int(min(H, max(S0[1], Hd[1]) + R))
    ref_c, rm_c, base_c = ref[ry0:ry1, rx0:rx1], rmask[ry0:ry1, rx0:rx1], base[ry0:ry1, rx0:rx1]
    size = (rx1 - rx0, ry1 - ry0)
    best = None
    for dx in (SHOULDER_DX if search else (0,)):
        for dy in (SHOULDER_DY if search else (0,)):
            S = (S0[0] + dx * side, S0[1] + dy)
            if not (0 <= int(S[1]) < H and 0 <= int(S[0]) < W) or not rmask[int(S[1]), int(S[0])]:
                continue
            for ratio in ratios:
                sh, el, fist = arm_points(A, ratio)
                segs = (segment(A, (0, el[1])), segment(A, (el[1], A.shape[0])))
                for ks in ARM_SCALES:
                    sc = limb_scale * ks
                    L1, L2 = math.dist(sh, el) * sc, math.dist(el, fist) * sc
                    for bend in (1, -1):
                        E = elbow_ik(S, Hd, L1, L2, bend)
                        if E[1] < S[1] - 10:
                            continue
                        ms = (map_two(sh, el, S, E), map_two(el, fist, E, Hd))
                        gain = 0.0
                        for seg, m in zip(segs, ms):
                            mc = m.copy(); mc[0, 2] -= rx0; mc[1, 2] -= ry0
                            w = cv2.warpAffine(seg, mc, size, flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
                            mk = w[..., 3] > 128
                            d = np.abs(w[..., :3].astype(np.float32) - ref_c).mean(axis=2)
                            d[~rm_c] = 120.0
                            gain += float((d - base_c)[mk].sum())
                        if best is None or gain < best[0]:
                            best = (gain, ratio, sc, E, ms[0], ms[1], S)
    return best


def refine_weapon(ref, rmask, part, m0):
    """Sheet hay vẽ vũ khí dài hơn hoặc dựng đứng hơn hình mẫu một chút. SIFT khớp chắc phần đầu (lưỡi kích, đầu cào) nhưng
    cán dài nên lệch vài độ là mũi cán trượt xa, rồi khúc cán đó bị giao nhầm cho thân, chân và đứt khi vung.
    Xoay, co giãn, dời nhẹ quanh phần đầu đã khớp; chọn phương án có nhiều điểm ảnh trùng màu hình mẫu nhất
    (điểm rơi ra ngoài hình mẫu bị trừ)."""
    H, W = ref.shape[:2]

    w0 = cv2.warpAffine(part, m0, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    good = (w0[..., 3] > 128) & rmask & (np.abs(w0[..., :3].astype(np.float32) - ref).mean(axis=2) < 30)
    if good.sum() < 50:
        return m0, 0.0, 1.0
    ys, xs = np.nonzero(good)
    px, py = float(xs.mean()), float(ys.mean())
    # Điểm ảnh càng xa đầu vũ khí càng nặng ký: cán mảnh mới là chỗ nhạy với góc xoay, lưỡi to ở đầu thì gần như không đổi.
    yy, xx = np.mgrid[0:H, 0:W]
    weight = 1.0 + np.hypot(xx - px, yy - py) / 60.0

    def score(m):
        w = cv2.warpAffine(part, m, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
        mk = w[..., 3] > 128
        d = np.abs(w[..., :3].astype(np.float32) - ref).mean(axis=2)
        return float(weight[mk & rmask & (d < 35)].sum() - weight[mk & ~rmask].sum())

    M0 = np.vstack([m0, [0, 0, 1]])

    def about(ang, sc, dx=0.0, dy=0.0):
        r = similarity(sc, ang, 0, 0)
        R = np.vstack([r, [0, 0, 1]])
        T = np.array([[1, 0, px + dx], [0, 1, py + dy], [0, 0, 1]]) @ R @ np.array([[1, 0, -px], [0, 1, -py], [0, 0, 1]])
        return (T @ M0)[:2]

    best = (score(m0), 0.0, 1.0, 0.0, 0.0)
    for ang in np.arange(-8, 8.01, 0.5):
        for sc in np.arange(0.8, 1.101, 0.02):
            v = score(about(ang, sc))
            if v > best[0]:
                best = (v, float(ang), float(sc), 0.0, 0.0)
    _, a0, s0, _, _ = best
    for ang in np.arange(a0 - 0.4, a0 + 0.41, 0.2):
        for sc in np.arange(s0 - 0.015, s0 + 0.016, 0.0075):
            for dx in (-3, 0, 3):
                for dy in (-3, 0, 3):
                    v = score(about(ang, sc, dx, dy))
                    if v > best[0]:
                        best = (v, float(ang), float(sc), float(dx), float(dy))
    _, ang, sc, dx, dy = best
    return about(ang, sc, dx, dy), ang, sc


def draw_order(ref, parts, fits, pairs):
    """Phân tích che khuất (ý tưởng từ spine-animation-ai, tự viết lại): ở vùng hai mảnh chồng nhau, mảnh nào có màu
    khớp hình mẫu hơn thì nằm trên. Trả về {(a, b): True nếu a nằm trên b}."""
    H, W = ref.shape[:2]
    imgs = {}
    for bone, f in fits.items():
        imgs[bone] = cv2.warpAffine(segment(parts[f['part']], f.get('rows')), np.array(f['matrix']), (W, H),
                                    flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    out = {}
    for a, b in pairs:
        ov = (imgs[a][..., 3] > 200) & (imgs[b][..., 3] > 200)
        if ov.sum() < 200:
            continue
        ea = np.abs(imgs[a][..., :3].astype(np.float32) - ref)[ov].mean()
        eb = np.abs(imgs[b][..., :3].astype(np.float32) - ref)[ov].mean()
        out[f'{a}>{b}'] = bool(ea < eb)
    return out


def main(hero):
    src, work, comps, labels, rgb, rmap = load(hero)
    ref_id = rmap.get('reference', max(comps, key=lambda k: comps[k]['area']))
    rc = comps[ref_id]
    x0, y0, x1, y1 = rc['bbox']
    ref_mask = labels[y0:y1, x0:x1] == rc['label']
    ref8 = rgb[y0:y1, x0:x1].astype(np.uint8).copy()
    ref8[~ref_mask] = 255
    ref = ref8.astype(np.float32)
    parts = {name: cut_part(rgb, labels, comps, ids)[0] for name, ids in rmap['parts'].items()}
    forced = rmap.get('fit', {})

    sift = cv2.SIFT_create(nfeatures=8000)
    kr, dr = sift.detectAndCompute(cv2.cvtColor(ref8, cv2.COLOR_RGB2GRAY), ref_mask.astype(np.uint8) * 255)
    bf = cv2.BFMatcher(cv2.NORM_L2)
    W, H = ref_mask.shape[1], ref_mask.shape[0]

    fits = {}
    def accept_as(bone, part, m, method, score):
        sc_, a_ = decompose(m)
        fits[bone] = {'part': part, 'matrix': m.tolist(), 'scale': round(sc_, 4), 'angle': round(a_, 2), 'method': method, 'score': score}
    def accept(name, m, method, score):
        accept_as(name, name, m, method, score)

    # 0. Đặt tay từ trình chỉnh rig (apps/game/src/rig-lab, tools/rig/editor_apply.py): "fit": { "<mảnh>": { "matrix":
    # [[a, b, tx], [c, d, ty]] } } ép phép biến đổi của cả mảnh đã cắt sát sang hệ hình mẫu, bỏ dò tự động và bỏ tinh chỉnh
    # vũ khí. Chỉ cho mảnh đặt nguyên khối (thân, đầu, vũ khí, chân); tay vẫn ghim bằng shoulder, elbow, hand, elbow_at, tip_at.
    torso_c = None
    for name in ('torso', 'head', 'weapon', 'frontLeg', 'backLeg'):
        mtx = forced.get(name, {}).get('matrix')
        if name in parts and mtx:
            accept(name, np.array(mtx, dtype=np.float64), 'tay', 0)
            if name == 'torso':
                ph, pw = parts['torso'].shape[:2]
                torso_c = apply(np.array(mtx, dtype=np.float64), (pw / 2, ph / 2))

    # 1. SIFT cho mọi mảnh, theo thứ tự thân trước để có vùng tìm cho các mảnh sau.
    arm_sift = {}
    has_weapon = 'weapon' in parts   # tướng tay không (Lưu Bị) không có mảnh vũ khí: cả hai tay đều là tay buông
    for name in ['torso', 'head', 'weapon', 'frontArm', 'backArm', 'frontLeg', 'backLeg']:
        if name not in parts or name in fits or forced.get(name, {}).get('method') in ('anatomy', 'template'):
            continue
        def region_ok(x, y, name=name):
            if torso_c is None:
                return True
            tcx, tcy = torso_c
            return {'head': y < tcy, 'frontLeg': y > tcy, 'backLeg': y > tcy}.get(name, True)
        r = sift_fit(sift, bf, parts[name], kr, dr, region_ok)
        if r is None:
            continue
        m, inl = r
        s, a = decompose(m)
        if inl >= MIN_INLIERS and SCALE_RANGE[0] <= s <= SCALE_RANGE[1] and abs(a) <= MAX_ANGLE[name]:
            if name in ('frontArm', 'backArm'):
                arm_sift[name] = (m, inl)   # tay xử lý riêng ở dưới (tay buông và tay cầm vũ khí)
                continue
            accept(name, m, 'sift', inl)
            if name == 'torso':
                ph, pw = parts['torso'].shape[:2]
                torso_c = apply(m, (pw / 2, ph / 2))
    if 'torso' not in fits:
        raise RuntimeError(f'{hero}: không dò được thân trên hình mẫu, cần chỉnh tay')
    tm = np.array(fits['torso']['matrix'])
    T = parts['torso']; th_, tw_ = T.shape[:2]
    tcx, tcy = apply(tm, (tw_ / 2, th_ / 2))
    t_scale = fits['torso']['scale']
    def shoulder_point(sign):
        tmask = T[..., 3] > 128
        rows = tmask[int(th_ * 0.06):int(th_ * 0.3)]
        cols = np.nonzero(rows.any(axis=0))[0]
        sx = (cols.max() - tw_ * 0.13) if sign > 0 else (cols.min() + tw_ * 0.13)
        return apply(tm, (sx, th_ * 0.18))
    def anatomy_arm(A, sign):
        ah_, aw_ = A.shape[:2]
        sh = shoulder_point(sign)
        ang_ = 8.0 if sign < 0 else -10.0
        q_ = apply(similarity(limb_scale, ang_, 0, 0), (aw_ / 2, ah_ * 0.1))
        return similarity(limb_scale, ang_, sh[0] - q_[0], sh[1] - q_[1])
    limb_scales = [fits[n]['scale'] for n in ('frontLeg', 'backLeg') if n in fits] + [decompose(m_)[0] for m_, _ in arm_sift.values()]
    limb_scale = float(np.median(limb_scales)) if limb_scales else float(np.median([f['scale'] for f in fits.values()]))
    # Vũ khí ít chi tiết (lưỡi kiếm trơn) có thể trượt SIFT: so khớp mẫu ở bên phải thân, góc gần đứng.
    if has_weapon and 'weapon' not in fits:
        sc, m = template_fit(ref, parts['weapon'], limb_scale, list(range(-30, 31, 3)), lambda cx, cy: cx > tcx)
        if m is None or sc < TEMPLATE_MIN_SCORE:
            # Sheet hay vẽ vũ khí dài hơn hình mẫu 10 đến 25% và dựng đứng hơn vài độ (Hoa Vinh, Công Tôn Thắng, Cố Đại Tẩu
            # dừng ở đây): thử thêm cỡ nhỏ hơn, lớn hơn quanh góc đứng trước khi bỏ cuộc.
            for k in (0.8, 0.88, 0.94, 1.06, 1.12):
                sc2, m2 = template_fit(ref, parts['weapon'], limb_scale * k, list(range(-12, 13, 2)), lambda cx, cy: cx > tcx)
                if m2 is not None and sc2 > sc:
                    sc, m = sc2, m2
        if m is None or sc < TEMPLATE_MIN_SCORE:
            raise RuntimeError(f'{hero}: không dò được vũ khí trên hình mẫu. Dựng lại vũ khí từ hình mẫu trước '
                               f'(tools/rig/rebuild_weapon.py chạy được khi chưa có fit.json) rồi dò lại')
        accept('weapon', m, 'template', round(sc, 3))
    if 'weapon' in fits and fits['weapon']['method'] != 'tay' and forced.get('weapon', {}).get('refine', True):
        m, ang, sc = refine_weapon(ref, ref_mask, parts['weapon'], np.array(fits['weapon']['matrix']))
        if ang or sc != 1.0:
            accept('weapon', m, fits['weapon']['method'] + '+tinh', fits['weapon']['score'])
            print(f'{hero} vũ khí tinh chỉnh: xoay {ang:+.1f} độ, co giãn {sc:.3f}')

    # 2. So khớp mẫu cho mảnh SIFT trượt.
    windows = {
        'frontLeg': lambda cx, cy: cy > tcy,
        'backLeg': lambda cx, cy: cy > tcy,
        'frontArm': lambda cx, cy: (cx > tcx - tw_ * 0.1 * t_scale) & (cy > tcy - th_ * 0.5 * t_scale),
        'backArm': lambda cx, cy: (cx < tcx + tw_ * 0.1 * t_scale) & (cy > tcy - th_ * 0.5 * t_scale),
    }
    for name in []:  # so khớp mẫu cho chân đã bỏ: đặt nhầm giữa hai chân khi chân bị che
        if name in fits or forced.get(name, {}).get('method') == 'anatomy':
            continue
        lim = TEMPLATE_ANGLES[name]
        sc, m = template_fit(ref, parts[name], limb_scale, list(range(-lim, lim + 1, 5)), windows[name])
        if m is not None and sc >= TEMPLATE_MIN_SCORE:
            accept(name, m, 'template', round(sc, 3))
        # Mảnh chân đã đặt che phần hình mẫu bên dưới, để chân còn lại không khớp vào cùng chỗ.
        if name == 'frontLeg' and name in fits:
            t, m2 = warp(parts[name], np.array(fits[name]['matrix']))
            ox, oy = int(round(np.array(fits[name]['matrix'])[0, 2] - m2[0, 2])), int(round(np.array(fits[name]['matrix'])[1, 2] - m2[1, 2]))
            sub = ref[max(0, oy):oy + t.shape[0], max(0, ox):ox + t.shape[1]]
            occ = t[: sub.shape[0], : sub.shape[1], 3] > 128
            sub[occ] = 255

    # 3. Giải phẫu cho mảnh vẫn còn thiếu.
    feet = feet_from_reference(ref_mask)
    for name in ['frontLeg', 'backLeg']:
        if name in fits:
            continue
        L = parts[name]; lh, lw = L.shape[:2]
        other = 'backLeg' if name == 'frontLeg' else 'frontLeg'
        if other in fits and len(feet) == 2:
            om = np.array(fits[other]['matrix']); ol = parts[other]
            ofoot = apply(om, (ol.shape[1] / 2, ol.shape[0]))
            foot = max(feet, key=lambda f: abs(f[0] - ofoot[0]))
        elif feet:
            foot = feet[-1] if name == 'frontLeg' else feet[0]
        else:
            foot = (tcx, H - 1)
        # Bàn chân của mảnh (giữa mép dưới) đặt lên bàn chân dò được, chân dựng thẳng.
        m = similarity(limb_scale, 0, foot[0] - lw / 2 * limb_scale, foot[1] - lh * limb_scale)
        accept(name, m, 'anatomy', 0)
    # Tay. sheet vẽ cả hai mảnh tay ở dạng buông thõng, còn hình mẫu có một tay buông (bên trái) và một tay nắm vũ khí
    # (bên phải, trước thân). Mảnh khớp tốt nhất với tay buông làm tay buông (xương backArm); mảnh còn lại làm tay cầm
    # vũ khí (xương frontArm): vai đặt ở vai phải của thân, nắm đấm đặt đúng chỗ bàn tay trên cán vũ khí.
    # Tướng tay không: cả hai tay đều buông, tay bên phải làm xương frontArm.
    def arm_center(name, m):
        A = parts[name]
        return apply(m, (A.shape[1] / 2, A.shape[0] / 2))

    def free_ratio(up):
        """Tỉ lệ khuỷu của tay buông: "fit": {"<tay>": {"elbow": x}} (danh sách thì lấy số đầu), mặc định FREE_ELBOW."""
        r = forced.get(up, {}).get('elbow', FREE_ELBOW)
        return float(r[0] if isinstance(r, (list, tuple)) else r)

    def split_free(up, fore, piece):
        """Tay buông: hai đoạn giữ đúng phép biến đổi của cả mảnh, khuỷu riêng ở FREE_ELBOW. Dùng chung tỉ lệ của tay cầm
        vũ khí (0,56 đến 0,62) thì khuỷu tụt xuống gần cổ tay, gập khuỷu là cả nắm đấm lật lên bụng."""
        B = parts[piece]
        bm = np.array(fits[up]['matrix'])
        bsh, bel, bfist = arm_points(B, free_ratio(up))
        accept_as(fore, piece, bm, fits[up]['method'], fits[up]['score'])
        bj, be = apply(bm, bsh), apply(bm, bel)
        fits[up].update(rows=[0, round(bel[1], 2)], joint=[round(bj[0], 2), round(bj[1], 2)], width=round(float(B.shape[1]) * fits[up]['scale'], 2))
        fits[fore].update(rows=[round(bel[1], 2), B.shape[0]], joint=[round(be[0], 2), round(be[1], 2)], width=fits[up]['width'])
        btip = apply(bm, fist_tip(B))
        fits[fore]['tip'] = [round(btip[0], 2), round(btip[1], 2)]
        return apply(bm, bfist)

    def ik_arm(up, fore, piece, side, hand, ratios=ELBOW_RATIOS):
        """Tay hai đoạn giải IK từ vai thật trên thân tới bàn tay (xem fit_held_arm)."""
        A = parts[piece]; ah, aw = A.shape[:2]
        base = explained_diff(ref, ref_mask, parts, {b: f for b, f in fits.items() if b not in (up, fore)})
        # Ép vai bằng tay ("fit": {"shoulder": [x, y]}) khi dò sai: Gia Cát Lượng vai trượt vào giữa ngực áo khoác. Tay buông
        # giải IK ép bằng "back_shoulder": mảnh thân hẹp vai hơn hình mẫu thì vai ước lượng rơi vào ngực (Khương Tử Nha,
        # Thái Thượng Lão Quân, ống tay áo trơn).
        S_forced = forced.get('shoulder') if up == 'frontArm' else forced.get('back_shoulder')
        S0 = tuple(S_forced) if S_forced else shoulder_point(side)
        score, ratio, sc, E, mu, mf, S = fit_held_arm(ref, ref_mask, A, S0, hand, limb_scale, base, side, search=not S_forced, ratios=ratios)
        score /= 1000.0
        sh, el, _ = arm_points(A, ratio)
        accept_as(up, piece, mu, 'ik', round(score, 1))
        accept_as(fore, piece, mf, 'ik', round(score, 1))
        fits[up].update(rows=[0, round(el[1], 2)], joint=[round(S[0], 2), round(S[1], 2)], width=round(float(aw) * sc, 2))
        fits[fore].update(rows=[round(el[1], 2), ah], joint=[round(E[0], 2), round(E[1], 2)], width=round(float(aw) * sc, 2))
        tip = apply(mf, fist_tip(A))
        fits[fore]['tip'] = [round(tip[0], 2), round(tip[1], 2)]
        return ratio, sc, score

    def free_fallback(up, fore, piece, side):
        """Tay buông mà SIFT không khớp: dò nắm đấm bằng màu da rồi giải IK như tay cầm vũ khí. So khớp mẫu dễ nhận nhầm
        (tay trái Gia Cát Lượng khớp vào vạt áo trắng cùng màu tay áo), nên chỉ dùng khi không thấy nắm đấm."""
        tw_ = cv2.warpAffine(parts['torso'], np.array(fits['torso']['matrix']), (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
        body = cv2.erode((tw_[..., 3] > 128).astype(np.uint8), np.ones((3, 3), np.uint8), iterations=4) > 0
        fist_c = find_free_fist(ref, ref_mask, parts[piece], side, tcx, tcy, body)
        if fist_c is not None:
            # Tay buông thẳng thì khuỷu đặt đâu cũng giải thích hình mẫu như nhau, IK có thể chọn khuỷu sát cổ tay áo (tay phải
            # Lưu Bị: bắp tay dài gần hết tay, gập khuỷu chỉ lật mỗi nắm đấm). Dùng cùng tỉ lệ khuỷu với tay buông khớp SIFT.
            ik_arm(up, fore, piece, side, fist_c, ratios=(free_ratio(up),))
            fits[up]['free_ik'] = fits[fore]['free_ik'] = True   # build_rig dọn thêm vạt áo dính vào tay này
            return fist_c
        sc, m = template_fit(ref, parts[piece], limb_scale, list(range(-60, 61, 5)),
                             lambda cx, cy: ((cx - tcx) * side > 0) & (cy > tcy - th_ * 0.5 * t_scale))
        if m is not None and sc >= TEMPLATE_MIN_SCORE:
            accept_as(up, piece, m, 'template', round(sc, 3))
        else:
            accept_as(up, piece, anatomy_arm(parts[piece], side), 'anatomy', 0)
        return split_free(up, fore, piece)

    def pinned(up):
        return 'elbow_at' in forced.get(up, {}) and 'tip_at' in forced.get(up, {})

    def pin_arm(up, fore, piece):
        """Tay buông ghim bằng hai mốc đo tay (thay fit_fix.py của Tấm, Trạng Quỳnh): tay áo trơn một màu không khớp SIFT,
        nắm đấm dò bằng màu da rồi giải IK đặt vai vào trong thân. Mốc rất tốt là dải vá, nếp gấp, cổ tay áo khác màu."""
        A = parts[piece]
        cfg = forced[up]
        sh, el, _ = arm_points(A, free_ratio(up))
        tip = fist_tip(A)
        m = map_two(tuple(cfg.get('anchor', el)), tip, tuple(cfg['elbow_at']), tuple(cfg['tip_at']))
        accept_as(up, piece, m, 'pin', 0)
        accept_as(fore, piece, m, 'pin', 0)
        S, Ej, tt = apply(m, sh), apply(m, el), apply(m, tip)
        w = round(float(A.shape[1]) * fits[up]['scale'], 2)
        fits[up].update(rows=[0, round(el[1], 2)], joint=[round(S[0], 2), round(S[1], 2)], width=w)
        fits[fore].update(rows=[round(el[1], 2), A.shape[0]], joint=[round(Ej[0], 2), round(Ej[1], 2)], width=w)
        fits[fore]['tip'] = [round(tt[0], 2), round(tt[1], 2)]
        return apply(m, arm_points(A, free_ratio(up))[2])

    def force_elbow(piece, hand):
        """"fit": {"elbow": [x, y]}: giữ vai và bàn tay của tay cầm vũ khí, đặt lại hai đoạn cho khuỷu đúng điểm đo trên hình
        mẫu (thay tools/rig/force_elbow.py chạy sau). Tay rút ngắn theo phối cảnh thì điểm giải thích luôn thích tay dài gập
        nhiều, khuỷu rơi xuống giữa cẳng tay thật. Giữ method "ik+khuyu" như bản cũ (build_rig không chia tay theo ống IK)."""
        up, fore = fits['frontArm'], fits['frontFore']
        A = parts[piece]
        S, E, Hd = tuple(up['joint']), tuple(float(v) for v in forced['elbow']), tuple(hand)
        L1, L2 = math.dist(S, E), math.dist(E, Hd)
        ratio = L1 / (L1 + L2)
        sh, el, _ = arm_points(A, ratio)
        mu, mf = map_two(sh, el, S, E), map_two(el, arm_points(A, ratio)[2], E, Hd)
        for f, m in ((up, mu), (fore, mf)):
            sc_, ang_ = decompose(m)
            f.update(matrix=m.tolist(), scale=round(sc_, 4), angle=round(ang_, 2), method=f['method'] + '+khuyu')
        w = round(float(A.shape[1]) * (up['scale'] + fore['scale']) / 2, 2)
        up.update(rows=[0, round(el[1], 2)], width=w)
        fore.update(rows=[round(el[1], 2), A.shape[0]], joint=[round(E[0], 2), round(E[1], 2)], width=w)
        tt = apply(mf, fist_tip(A))
        fore['tip'] = [round(tt[0], 2), round(tt[1], 2)]
        print(f'{hero} khuỷu ép {E}, tỉ lệ {ratio:.3f}, cỡ bắp tay {up["scale"]:.3f}, cẳng tay {fore["scale"]:.3f}')
        return ratio

    if has_weapon:
        cands = [(inl, n, m) for n, (m, inl) in arm_sift.items() if arm_center(n, m)[0] < tcx]
        if pinned('backArm'):
            free = 'backArm'
            pin_arm('backArm', 'backFore', free)
        elif cands:
            inl, free, fm = max(cands, key=lambda c: c[0])
            accept_as('backArm', free, fm, 'sift', inl)
        else:
            free = 'backArm'
            free_fallback('backArm', 'backFore', free, -1)
        held = 'frontArm' if free == 'backArm' else 'backArm'
        band_frac = rmap.get('grip_band', (0.1, max(0.9, rmap.get('grip', 0.55) + 0.1)))   # kiếm cầm ở chuôi thì tìm tới gần mút dưới
        hand = find_hand_skin(ref, parts['weapon'], np.array(fits['weapon']['matrix']), parts[held], band_frac)
        if hand is None:
            hand = find_fist(ref, parts['weapon'], np.array(fits['weapon']['matrix']), parts[held], limb_scale)
        if hand is None:
            hand = find_hand(ref, parts['weapon'], np.array(fits['weapon']['matrix']), rmap.get('grip', 0.55))
        if 'hand' in forced:
            hand = tuple(forced['hand'])
        # Tay chia hai đoạn (bắp tay, cẳng tay) để gập được khuỷu. Tay cầm vũ khí: IK hai đoạn từ vai thật trên thân
        # tới bàn tay trên cán. Tay buông: hai đoạn giữ đúng phép biến đổi SIFT của cả mảnh, khuỷu ở cùng tỉ lệ.
        A = parts[held]
        # Bắp tay khuất trên 50% thì điểm giải thích gần như không phân biệt được chỗ khuỷu (Kiếm Khách, Bang Chủ, Ni Cô):
        # "fit": {"frontArm": {"elbow": x hoặc [x, ...]}} chặn các tỉ lệ khuỷu IK được thử.
        held_r = forced.get('frontArm', {}).get('elbow')
        held_r = ELBOW_RATIOS if held_r is None else tuple(held_r) if isinstance(held_r, (list, tuple)) else (held_r,)
        ratio, sc, score = ik_arm('frontArm', 'frontFore', held, 1, hand, ratios=held_r)
        if 'backFore' not in fits:   # tay buông khớp SIFT (dò nắm đấm, so khớp mẫu đã tự tách hai đoạn)
            split_free('backArm', 'backFore', free)
        fits['weapon']['hand'] = [round(hand[0], 2), round(hand[1], 2)]
        fits['weapon']['joint'] = fits['weapon']['hand']
        if 'elbow' in forced:
            ratio = force_elbow(held, fits['weapon']['hand'])
        mu = np.array(fits['frontArm']['matrix'])
        arm_note = f"khuỷu tỉ lệ {ratio}, cỡ tay {sc / limb_scale:.2f}, điểm giải thích {score:.0f}, tay buông {fits['backArm']['method']}"
    else:
        # Hai mảnh tay giống hệt nhau nên SIFT trên cả hình mẫu có thể khớp cả hai vào cùng một tay. Dò riêng từng bên
        # (chỉ lấy điểm đặc trưng bên trái hoặc bên phải tâm thân), chọn cách ghép mảnh với bên có tổng số điểm khớp cao nhất.
        side_fit = {}
        for n in ('frontArm', 'backArm'):
            for side in (-1, 1):
                r = sift_fit(sift, bf, parts[n], kr, dr, lambda x, y, side=side: (x - tcx) * side > 0)
                if r is None:
                    continue
                m, inl = r
                s, a = decompose(m)
                if inl >= MIN_INLIERS and SCALE_RANGE[0] <= s <= SCALE_RANGE[1] and abs(a) <= MAX_ANGLE[n] and (arm_center(n, m)[0] - tcx) * side > 0:
                    side_fit[(n, side)] = (m, inl)
        plans = [('backArm', 'frontArm'), ('frontArm', 'backArm')]   # (mảnh cho tay trái, mảnh cho tay phải)
        free, held = max(plans, key=lambda p: side_fit.get((p[0], -1), (None, 0))[1] + side_fit.get((p[1], 1), (None, 0))[1])
        arms = (('backArm', 'backFore', free, -1), ('frontArm', 'frontFore', held, 1))
        fists = {}
        for up, fore, piece, side in arms:   # tay khớp SIFT hay ghim mốc trước, để IK của tay kia có đủ mảnh khác mà so điểm
            if pinned(up):
                fists[up] = pin_arm(up, fore, up)   # mốc "anchor" đo trên mảnh mang tên của chính xương đó
            elif (piece, side) in side_fit:
                m, inl = side_fit[(piece, side)]
                accept_as(up, piece, m, 'sift', inl)
                fists[up] = split_free(up, fore, piece)
        for up, fore, piece, side in arms:
            if up not in fists:
                fists[up] = free_fallback(up, fore, piece, side)
        A = parts[fits['frontArm']['part']]
        mu = np.array(fits['frontArm']['matrix'])
        # Không có vũ khí nhưng vẫn giữ xương weapon (không ảnh) ở giữa nắm đấm, làm chỗ bám cho hiệu ứng theo tay.
        fc = fists['frontArm']
        fits['frontFore']['hand'] = [round(fc[0], 2), round(fc[1], 2)]
        arm_note = f"tay phải {fits['frontArm']['method']}, tay trái {fits['backArm']['method']}"
    # Bắp tay bên phải có lộ ra trong hình mẫu không. Nếu phần lớn vùng của nó được thân giải thích tốt (bụng to che tay)
    # thì lúc nghỉ bắp tay nằm sau thân; animation ra đòn sẽ đưa nó ra trước.
    tw = cv2.warpAffine(parts['torso'], np.array(fits['torso']['matrix']), (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    uw = cv2.warpAffine(segment(A, fits['frontArm']['rows']), mu, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    um = (uw[..., 3] > 128) & ref_mask & (tw[..., 3] > 128)
    d_torso = np.abs(tw[..., :3].astype(np.float32) - ref).mean(axis=2)
    d_arm = np.abs(uw[..., :3].astype(np.float32) - ref).mean(axis=2)
    # Ở vùng bắp tay chồng lên thân: thân giải thích hình mẫu tốt hơn hẳn thì tay đang khuất sau thân.
    torso_ok = um & (d_torso < 45) & (d_torso < d_arm - 10)
    hidden = float(torso_ok.sum()) / max(1, int(um.sum()))
    fits['frontArm']['front'] = bool(hidden < HIDDEN_ARM)
    print(f'{hero} {arm_note}, bắp tay bị thân che {hidden:.0%}')

    feet_c = (float(np.mean([f[0] for f in feet])) if feet else tcx, float(max(f[1] for f in feet)) if feet else float(H - 1))
    pairs = [('frontLeg', 'backLeg'), ('torso', 'frontLeg'), ('torso', 'backLeg'), ('backArm', 'torso'), ('backFore', 'torso'),
             ('frontArm', 'torso'), ('frontFore', 'torso'), ('weapon', 'frontFore'), ('weapon', 'torso'), ('head', 'torso')]
    pairs = [p for p in pairs if p[0] in fits and p[1] in fits]
    order = draw_order(ref, parts, fits, pairs)
    out = {'reference': {'bbox': rc['bbox'], 'size': [W, H], 'feet': feet_c}, 'parts': fits, 'order': order}
    (work / 'fit.json').write_text(json.dumps(out, indent=1), encoding='utf-8')
    for n in BONES:
        if n not in fits:
            continue
        f = fits[n]
        print(f"{hero} {n:9s} <- {f['part']:9s} {f['method']:8s} điểm {f['score']!s:>6} tỉ lệ {f['scale']:.2f} góc {f['angle']:7.1f}")

    # Ảnh soát: hình mẫu mờ và đường viền từng mảnh đặt theo phép biến đổi tìm được.
    base = Image.fromarray((ref8 * 0.5 + 127).astype(np.uint8)).convert('RGBA')
    colors = {'torso': (255, 50, 50), 'head': (255, 190, 0), 'frontArm': (0, 190, 255), 'frontFore': (0, 255, 230),
              'backArm': (40, 70, 255), 'backFore': (150, 110, 255), 'frontLeg': (0, 210, 110), 'backLeg': (0, 120, 50),
              'weapon': (220, 0, 220)}
    for name, f in fits.items():
        m = np.array(f['matrix'])
        alpha = cv2.warpAffine((segment(parts[f['part']], f.get('rows'))[..., 3] > 128).astype(np.uint8) * 255, m, (W, H), flags=cv2.INTER_NEAREST)
        edge = cv2.morphologyEx(alpha, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
        layer = np.zeros((H, W, 4), np.uint8)
        layer[edge > 0] = (*colors[name], 255)
        base.alpha_composite(Image.fromarray(layer))
    print(hero, 'thứ tự vẽ', order)
    d = ImageDraw.Draw(base)
    for b in ('frontArm', 'frontFore', 'backArm', 'backFore', 'weapon'):
        if b not in fits:
            continue
        jx, jy = fits[b]['joint']
        d.ellipse([jx - 9, jy - 9, jx + 9, jy + 9], outline=(255, 0, 0, 255) if b == 'weapon' else (255, 255, 255, 255), width=3)
    base.convert('RGB').save(work / 'fit.png')


if __name__ == '__main__':
    for h in sys.argv[1:]:
        main(h)
