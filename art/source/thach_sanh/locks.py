"""Sinh lock_boxes cho thach_sanh bằng dò màu trên hình mẫu (tọa độ hình mẫu), ghi vào rig-map.json.
- torso: chỏm vai xanh xám trên bắp tay sau (tay gần người xem, vẽ trên thân). Bắp tay sau giữ nửa trái chỏm vai, vung tay là
  một vạt xanh bay theo. Mỗi cột 2 px đi từ đỉnh chỏm qua điểm xanh xám thấp nhất tới hết nét viền tối
  bên dưới, dừng trước điểm da (điểm 86, 105).
- frontFore: cả dải băng nâu sẫm ở cẳng tay cầm rìu. Tay gập gần 95 độ, chia theo khoảng cách xương thì mép trái dải băng
  thuộc bắp tay, giơ rìu là một khúc băng treo trên bắp tay. Khối liền lớn nhất của màu băng nở 2 px, bỏ da.
- frontFore: cả khối nắm tay quanh cán rìu (điểm 30, 104): điểm da nở 3 px trong dải hàng của nắm tay, không thì nét viền
  đốt ngón thuộc vũ khí, vung rìu là một mẩu viền treo giữa cán.
- frontArm: dải da mép trái bắp tay cầm rìu mà mảnh thân (rộng hơn hình mẫu) phủ qua.
- backArm: dải da mép phải bắp tay sau mà thân giữ dưới chỏm vai.
Chạy lại script là ra đúng rig-map (chỉ thay lock_boxes)."""
import json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
hero = 'thach_sanh'
fit = json.load(open(root + f'art/work/{hero}/fit.json', encoding='utf-8'))
bx = fit['reference']['bbox']
W, H = fit['reference']['size']
ref = np.array(Image.open(root + f'art/source/{hero}/parts.png').convert('RGB')).astype(int)[bx[1]:bx[1] + H, bx[0]:bx[0] + W]
r, g, b = ref[..., 0], ref[..., 1], ref[..., 2]
bg = ref.min(axis=2) > 235
lum = (r * 299 + g * 587 + b * 114) // 1000
skin = (r > 170) & (g > 95) & (r - b > 60)
sage = (g >= r - 4) & (g - b > 25) & (lum > 90)
wrapc = (lum < 95) & (lum > 25) & (r - b > 15) & (r - b < 50)
boxes = {'torso': [], 'frontFore': [], 'frontArm': [], 'backArm': []}


def mask_to_boxes(mask, bone, x0, x1, y0, y1, step=2):
    for x in range(x0, x1, step):
        col = mask[y0:y1, x:x + step].any(axis=1)
        y = 0
        while y < len(col):
            if col[y]:
                e = y
                while e < len(col) and col[e]:
                    e += 1
                boxes[bone].append([int(x), int(y0 + y), int(x + step), int(y0 + e)])
                y = e
            else:
                y += 1


# Chỏm vai sau: cột 2 px từ đỉnh chỏm tới hết nét viền dưới điểm xanh xám thấp nhất, dừng trước da.
SX0, SX1, SY0, SY1 = 40, 180, 200, 310
cap = np.zeros(bg.shape, bool)
for x in range(SX0, SX1, 2):
    ys = np.nonzero(sage[SY0:SY1, x:x + 2].any(axis=1))[0]
    if not len(ys):
        continue
    nb = np.nonzero(~bg[SY0:SY1, x:x + 2].all(axis=1))[0]
    y0 = SY0 + int(nb[0])
    y1 = SY0 + int(ys[-1]) + 1
    lim = y1 + 8   # chỉ hết nét viền ngang dưới chỏm; ở mép ngoài viền tay chạy dọc xuống, đi tiếp là lấy viền tay
    while y1 < min(SY1, lim) and lum[y1, x:x + 2].min() < 90 and not skin[y1, x:x + 2].any():
        y1 += 1
    cap[y0:y1, x:x + 2] = True
cap &= ~bg & ~skin
mask_to_boxes(cap, 'torso', SX0, SX1, SY0, SY1)

# Mép trái bắp tay cầm rìu: mảnh thân rộng phủ qua bắp tay nên thân giữ một dải da, vung tay là vệt da ở mép áo.
AX0, AX1, AY0, AY1 = 330, 420, 262, 400
az = np.zeros(bg.shape, bool)
az[AY0:AY1, AX0:AX1] = True
lab, n = ndi.label(skin & az)
arm = lab == lab[330, 380]
arm = ndi.binary_dilation(arm, iterations=1) & az & ~bg & ~sage
mask_to_boxes(arm, 'frontArm', AX0, AX1, AY0, AY1)

# Mép phải bắp tay sau (sát thân): thân giữ một dải da dưới chỏm vai, vung tay sau là mảng da ở lại trên áo.
BX0, BX1, BY0, BY1 = 60, 180, 262, 400
bz = np.zeros(bg.shape, bool)
bz[BY0:BY1, BX0:BX1] = True
lab, n = ndi.label(skin & bz)
barm = lab == lab[320, 100]
barm = ndi.binary_dilation(barm, iterations=1) & bz & ~bg & ~sage
mask_to_boxes(barm, 'backArm', BX0, BX1, BY0, BY1)

# Dải băng cẳng tay cầm rìu.
X0, X1, Y0, Y1 = 370, 480, 340, 460
zone = np.zeros(bg.shape, bool)
zone[Y0:Y1, X0:X1] = True
lab, n = ndi.label(wrapc & zone)
big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
wrap = ndi.binary_dilation(lab == big, iterations=2) & zone & ~bg & ~skin
mask_to_boxes(wrap, 'frontFore', X0, X1, Y0, Y1)

# Khối nắm tay quanh cán.
FX0, FX1, FY0, FY1 = 455, 565, 345, 462
fz = np.zeros(bg.shape, bool)
fz[FY0:FY1, FX0:FX1] = True
fist = ndi.binary_dilation(skin & fz, iterations=3) & fz & ~bg
mask_to_boxes(fist, 'frontFore', FX0, FX1, FY0, FY1, step=1)

rm_path = root + f'art/source/{hero}/rig-map.json'
rm = json.load(open(rm_path, encoding='utf-8'))
rm['lock_boxes'] = boxes
json.dump(rm, open(rm_path, 'w', encoding='utf-8'))
print({k: len(v) for k, v in boxes.items()})
