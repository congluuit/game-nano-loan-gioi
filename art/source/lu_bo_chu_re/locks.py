"""Khóa và sửa sheet cho lu_bo_chu_re. Chạy lại được: đọc art/work/<id>/fit.json, ghi rig-map.json.
1. Đỉnh hai mảnh tay (khối 2, 6 trên sheet): nét viền đen ở nắp đỉnh tô bằng màu tay áo mận. Phần lấp bắp tay cầm kích
   lấy từ mảnh này; viền đỉnh sau chỉnh tông thành một vòng xám xanh lộ ở vai khi gập tay (điểm 48, 13).
   Sửa thẳng trên art/source/<id>/parts.png (bản trên sheet gốc ở art/work/<id>/parts_gpt.png, kích dựng lại bằng weapon.json).
2. lock_boxes torso:
   - chỏm vai gấm đỏ trên bắp tay buông (vung tay sau là một mảng gấm bay theo, điểm 62);
   - vạt áo dài gấm phủ lên đỉnh hai chân (chạy là mẩu vạt bay theo chân, điểm 29): mọi điểm màu gấm, viền đồng từ hàng
     640 trở xuống; nét viền tối giữa vạt và quần chia theo phía gần hơn.
Chạy: python art/source/lu_bo_chu_re/locks.py --sheet (chỉ bước 1, trước cut_sheet), không tham số (bước 2, sau
fit_reference), --atlas (bước 3, sau build_rig: tô viền sáng bắp tay cầm kích trong atlas)."""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
hero = 'lu_bo_chu_re'
PLUM = (82, 26, 39)

if '--sheet' in sys.argv:
    p = root + f'art/source/{hero}/parts.png'
    im = np.array(Image.open(p).convert('RGB')).astype(int)
    for (x0, y0, x1, y1) in [(704, 460, 830, 520), (1165, 461, 1291, 520)]:
        reg = im[y0:y1, x0:x1]
        nb = reg.min(axis=2) < 250
        lum = (reg[..., 0] * 299 + reg[..., 1] * 587 + reg[..., 2] * 114) // 1000
        # Cột nào: điểm tối đầu tiên từ trên xuống tới điểm mận đầu tiên là viền đỉnh.
        for x in range(reg.shape[1]):
            col = np.nonzero(nb[:, x])[0]
            if not len(col):
                continue
            # Từ điểm không nền đầu tiên (cả viền chống răng cưa sáng) qua hết dải tối của nét viền.
            y = int(np.nonzero(reg[:, x].min(axis=1) < 250)[0][0])
            e = y
            while e < reg.shape[0] and lum[e, x] >= 40 and e - y < 4:
                e += 1
            while e < reg.shape[0] and lum[e, x] < 40:
                e += 1
            # Chỉ viền nằm ngang ở đỉnh (bỏ hai mép dọc: dải tối dài quá 14 hàng là viền mép).
            if e - y <= 14 and e < reg.shape[0]:
                reg[y:e, x] = PLUM
        im[y0:y1, x0:x1] = reg
    Image.fromarray(im.astype(np.uint8)).save(p)
    print('đã tô viền đỉnh hai mảnh tay')
    sys.exit(0)

if '--atlas' in sys.argv:
    # Chạy sau build_rig.py. Mảnh bắp tay cầm kích (dưới thân, phần khuất lấp bằng mảnh) còn viền xám hồng 1 đến 2 px ở
    # đầu vai và mép trái: viền chống răng cưa sáng của mảnh sau chỉnh tông và thu nhỏ, lộ khi giơ hay gập tay. Điểm sáng
    # không phải đồng (sáng trên 95, đỏ hơn lam dưới 60; dải đồng khuỷu đỏ hơn lam trên 90) tô lại bằng màu tay áo của chính mảnh.
    ap = root + f'apps/game/public/rigs/{hero}/'
    fr = json.load(open(ap + 'atlas.json', encoding='utf-8'))['frames']['frontArm']['frame']
    at = np.array(Image.open(ap + 'atlas.webp').convert('RGBA')).astype(int)
    x, y, w, h = fr['x'], fr['y'], fr['w'], fr['h']
    reg = at[y:y + h, x:x + w]
    rr, gg, bb, aa = reg[..., 0], reg[..., 1], reg[..., 2], reg[..., 3]
    lm = (rr * 299 + gg * 587 + bb * 114) // 1000
    sleeve = (aa > 200) & (lm > 40) & (lm < 90) & (rr - bb > 25)
    col = np.median(reg[sleeve][:, :3], axis=0).astype(int)
    # Mép mảnh (trong 2,5 px tới chỗ trong suốt) thành viền mực như phần lấp của tool, trong mảnh thành màu
    # tay áo. Đồng ở dải khuỷu (đỏ hơn lam trên 60) giữ nguyên.
    notcu = (rr - bb < 60)
    edge = (aa > 0) & (ndi.distance_transform_edt(aa > 0) <= 2.5)
    bad_edge = edge & (lm > 58) & notcu
    bad = (aa > 0) & ~edge & (lm > 68) & notcu
    ink = np.median(reg[(aa > 200) & (lm < 30)][:, :3], axis=0).astype(int)
    reg[bad, :3] = col
    reg[bad_edge, :3] = ink
    bad = bad | bad_edge
    at[y:y + h, x:x + w] = reg
    Image.fromarray(at.astype(np.uint8), 'RGBA').save(ap + 'atlas.webp', 'WEBP', quality=92, method=6)
    print('tô lại', int(bad.sum()), 'điểm sáng ở bắp tay cầm kích, màu', col.tolist())
    sys.exit(0)

fit = json.load(open(root + f'art/work/{hero}/fit.json', encoding='utf-8'))
bx = fit['reference']['bbox']
W, H = fit['reference']['size']
ref = np.array(Image.open(root + f'art/source/{hero}/parts.png').convert('RGB')).astype(int)[bx[1]:bx[1] + H, bx[0]:bx[0] + W]
r, g, b = ref[..., 0], ref[..., 1], ref[..., 2]
bg = ref.min(axis=2) > 235
lum = (r * 299 + g * 587 + b * 114) // 1000
dark = (lum < 50) & ~bg
yy, xx = np.mgrid[0:H, 0:W]


def zone(x0, y0, x1, y1):
    return (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)


def mask_to_boxes(mask, out):
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return
    for x in range(xs.min(), xs.max() + 1):
        col = mask[:, x]
        y = 0
        while y < len(col):
            if col[y]:
                e = y
                while e < len(col) and col[e]:
                    e += 1
                out.append([int(x), int(y), int(x) + 1, int(e)])
                y = e
            else:
                y += 1


def split_dark(a, bmask, z):
    """Điểm tối trong z gần khối a hơn khối bmask thì về a."""
    da = ndi.distance_transform_edt(~a)
    db = ndi.distance_transform_edt(~bmask)
    return dark & z & (da <= db) & (da <= 8)


boxes = {'torso': []}
# Gấm đỏ (lam thấp) và hoa văn đồng trên gấm; tay áo mận có lam 33 đến 45.
brocade = ~bg & ~dark & (((b < 31) & (r > 55) & (r - g > 40)) | ((r > 110) & (r - b > 60) & (lum < 175)))
plum = ~bg & ~dark & (b >= 31) & (r < 130) & (r - g > 35) & ~brocade
# 1. Chỏm vai gấm trên bắp tay buông.
zs = zone(95, 385, 225, 478)
cap = brocade & zs
lab, n = ndi.label(cap)
if n:
    sizes = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
    cap = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 30])
cap = ndi.binary_closing(cap, iterations=2) & zs & ~bg & ~plum
cap |= split_dark(cap, plum & zs, zs)
mask_to_boxes(cap, boxes['torso'])
# 1b. Chỏm vai gấm trên bắp tay cầm kích (tay vẽ trên thân như rig gốc Lữ Bố, chỏm ở lại thân, frontCap lấp khe).
zf = zone(360, 395, 470, 505)
capf = brocade & zf
lab, n = ndi.label(capf)
if n:
    sizes = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
    capf = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 30])
capf = ndi.binary_closing(capf, iterations=2) & zf & ~bg & ~plum
capf |= split_dark(capf, plum & zf, zf)
mask_to_boxes(capf, boxes['torso'])
# 2. Vạt áo trên đỉnh hai chân.
zl = zone(90, 640, 480, 790) & ~zone(85, 590, 182, 702) & (xx < 478 - (yy - 640) * 0.227)
# Quần kem kể cả phần bóng (sáng từ 140, đỏ hơn lam dưới 75; viền đồng của vạt đỏ hơn lam trên 100). Ngưỡng cũ (sáng 185)
# để bước lấp kín nuốt phần quần bóng lộ ở khe giữa hai vạt áo dài, chạy là một mẩu kem đứng yên trên thân.
cream = ~bg & (lum >= 140) & (r - b < 75) & zl
shoe = dark & zl & (yy > 770)
hem = brocade & zl
hem = ndi.binary_fill_holes(ndi.binary_closing(hem, iterations=2)) & zl & ~cream & ~bg
hem |= split_dark(hem, cream, zl)
hem &= ~shoe
mask_to_boxes(hem, boxes['torso'])
# Khe giữa hai vạt áo dài: quần lộ ra thuộc chân sau (chân vẽ dưới thân nên lúc nghỉ không đổi, chạy thì đi theo chân).
boxes['backLeg'] = []
zk = zone(200, 660, 262, 770)
slit = cream & zk
slit |= split_dark(slit, hem, zk) & ~hem
mask_to_boxes(slit & ~shoe, boxes['backLeg'])

p = root + f'art/source/{hero}/rig-map.json'
rm = json.load(open(p, encoding='utf-8'))
rm['lock_boxes'] = boxes
json.dump(rm, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
print({k: len(v) for k, v in boxes.items()}, int(cap.sum()), int(hem.sum()), int(slit.sum()))
