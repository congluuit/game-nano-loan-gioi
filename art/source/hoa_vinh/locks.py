"""Sinh lock_boxes cho hoa_vinh bằng dò màu trên hình mẫu (tọa độ hình mẫu), ghi vào rig-map.json.
- frontArm: tay áo xanh rêu của tay cầm cung, là khối xanh liền chứa điểm (355, 400) (hoa văn chữ xanh trên áo vàng không
  liền với tay áo vì cách bởi màu vàng và nét viền), nở 2 px lấy nét viền nhưng không lấn vào màu vàng áo, bao tay nâu.
- torso: phần áo bên trái tay áo ở các hàng vai, nách (điểm không trắng trước điểm đầu tiên của khối tay áo), để hoa văn xanh
  trên áo và mép áo không theo bắp tay.
- backArm: bắp tay sau (vai trần màu da lộ dưới chỏm áo vàng, cùng tay áo xanh): khối da cộng xanh liền nhau chứa (90, 360)
  trong hàng 296 đến 396, nở 2 px lấy nét viền nhưng không lấn màu vàng. Không khóa thì thân giữ nửa trên vai trần (nằm
  dưới chỏm áo, đi từ mép ngoài vào gặp màu vàng trước), vung tay sau là một mảng da ở lại trên vai áo.
- frontFore: bao tay nâu từ x 350 tới nắm tay (khuỷu dò ở x 385 nằm giữa bao tay, nên phần bao tay bên trái khuỷu cũng phải
  thuộc cẳng tay, không thì gập khuỷu là bao tay gãy đôi).
Chạy lại script là ra đúng rig-map (chỉ thay lock_boxes)."""
import json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERO = 'hoa_vinh'
root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
fit = json.load(open(root + f'art/work/{HERO}/fit.json', encoding='utf-8'))
bx = fit['reference']['bbox']
W, H = fit['reference']['size']
ref = np.array(Image.open(root + f'art/source/{HERO}/parts.png').convert('RGB')).astype(int)[bx[1]:bx[1] + H, bx[0]:bx[0] + W]
r, g, b = ref[..., 0], ref[..., 1], ref[..., 2]
lum = (r * 299 + g * 587 + b * 114) // 1000
bg = ref.min(axis=2) > 235
green = (g >= r) & (g > b) & (lum < 120) & (lum > 25)
mustard = (r > 150) & (g > 100) & (r - b > 90) & (lum > 120) & (b < 85)   # da tối ở vai có lam trên 90
brown = (r > g) & (g > b) & (lum < 130) & ~green
boxes = {'torso': [], 'frontArm': [], 'frontFore': [], 'backArm': []}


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


# Tay áo tay cầm cung.
Y0, Y1, X0, X1 = 300, 500, 280, 420
zone = np.zeros_like(green)
zone[Y0:Y1, X0:X1] = green[Y0:Y1, X0:X1]
lab, n = ndi.label(zone)
sleeve = lab == lab[400, 355]
assert lab[400, 355] > 0, 'không thấy tay áo ở (355, 400)'
arm = ndi.binary_dilation(sleeve, iterations=2) & ~mustard & ~bg
arm[:, 352:] &= ~brown[:, 352:]
# Bao tay và mọi thứ từ x 350 tới nắm tay ở các hàng cẳng tay.
fore = np.zeros_like(arm)
fore[425:520, 350:482] = ~bg[425:520, 350:482] & ~arm[425:520, 350:482]
# Áo bên trái tay áo.
body = np.zeros_like(arm)
for y in range(Y0, Y1):
    xs = np.nonzero(arm[y, X0:X1])[0]
    if not len(xs):
        continue
    left = X0 + int(xs[0])
    body[y, 260:left] = ~bg[y, 260:left]
mask_to_boxes(body, 'torso', 260, X1, Y0, Y1, step=1)
mask_to_boxes(arm, 'frontArm', X0, X1, Y0, Y1, step=1)
mask_to_boxes(fore, 'frontFore', 350, 482, 425, 520, step=1)
# Bắp tay sau: khối da vai trần cộng tay áo xanh liền nhau chứa (90, 360), nở 2 px lấy nét viền, không lấn màu vàng.
skin = (r > 180) & (g > 100) & (b > 85) & (r - b > 50) & (r > g)
zb = np.zeros_like(arm)
zb[296:396, :160] = (skin | green)[296:396, :160]
lab, n = ndi.label(zb)
assert lab[360, 90] > 0, 'không thấy bắp tay sau ở (90, 360)'
back = ndi.binary_dilation(lab == lab[360, 90], iterations=2) & ~mustard & ~bg
back[:296] = False
back[396:] = False
mask_to_boxes(back, 'backArm', 0, 160, 300, 396, step=1)
print('bắp tay sau', int(back.sum()))
print('tay áo', int(sleeve.sum()), 'bắp tay', int(arm.sum()), 'cẳng tay', int(fore.sum()), 'thân', int(body.sum()))

rm_path = root + f'art/source/{HERO}/rig-map.json'
rm = json.load(open(rm_path, encoding='utf-8'))
rm['lock_boxes'] = {k: v for k, v in boxes.items() if v}
json.dump(rm, open(rm_path, 'w', encoding='utf-8'))
print({k: len(v) for k, v in boxes.items()})
