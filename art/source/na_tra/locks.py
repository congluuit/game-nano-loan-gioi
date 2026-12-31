"""Sinh lock_boxes cho na_tra bằng dò màu trên hình mẫu (tọa độ hình mẫu), ghi vào rig-map.json.
- torso: hai giáp vai vàng mà bắp tay đang giữ (vung tay là giáp vai bay theo điểm 62). Mỗi cột 2 px đi từ
  đỉnh giáp xuống tới trước điểm da đầu tiên, nhưng không quá mép dưới giáp (đường viền đen ngang ở hàng 497 tay sau,
  499 tay trước): ngay dưới mép giáp là vòng vàng bắp tay cùng màu giáp, phải ở lại với tay.
Chạy lại script là ra đúng rig-map (chỉ thay lock_boxes)."""
import json
import numpy as np
from PIL import Image

root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
fit = json.load(open(root + 'art/work/na_tra/fit.json', encoding='utf-8'))
bx = fit['reference']['bbox']
W, H = fit['reference']['size']
ref = np.array(Image.open(root + 'art/source/na_tra/parts.png').convert('RGB')).astype(int)[bx[1]:bx[1] + H, bx[0]:bx[0] + W]
r, g, b = ref[..., 0], ref[..., 1], ref[..., 2]
bg = ref.min(axis=2) > 235
# Da sáng có lam cao, vàng của giáp có lam thấp và lục hơn lam nhiều.
skin = (r > 170) & (g - b < 60) & (b > 90)
boxes = {'torso': []}


def pad(x0, x1, top, bottom):
    for x in range(x0, x1, 2):
        col = ~bg[top:bottom, x:x + 2].all(axis=1)
        ys = np.nonzero(col)[0]
        if not len(ys):
            continue
        y0 = top + int(ys[0])
        # da thật là một đoạn dài; điểm sáng lẻ trên giáp vàng (ánh kim) cũng lọt màu da nên cần 3 hàng liền
        c = skin[y0:bottom, x:x + 2].all(axis=1).astype(int)
        run = np.convolve(c, np.ones(3, int), 'valid')
        sk = np.nonzero(run == 3)[0]
        y1 = y0 + int(sk[0]) - 1 if len(sk) else bottom
        if y1 > y0:
            boxes['torso'].append([int(x), int(y0), int(x + 2), int(y1)])


pad(34, 150, 398, 498)    # giáp vai tay sau
pad(300, 374, 418, 500)   # giáp vai tay cầm thương


def color_runs(mask, x0, x1, y0, y1):
    """Mỗi cột 2 px khóa về thân các đoạn liền của mặt nạ màu trong dải hàng [y0, y1)."""
    for x in range(x0, x1, 2):
        col = mask[y0:y1, x:x + 2].any(axis=1)
        y = 0
        while y < len(col):
            if col[y]:
                e = y
                while e < len(col) and col[e]:
                    e += 1
                boxes['torso'].append([int(x), int(y0 + y), int(x + 2), int(y0 + e)])
                y = e
            else:
                y += 1


# Vòng Càn Khôn Quyển vàng dưới cằm: mảnh đầu vẽ trên thân nên giữ luôn phần vòng lộ giữa cằm và vai,
# cúi đầu là vòng cổ đi theo. Chỉ lấy điểm vàng, nét viền cằm vẫn thuộc đầu.
gold = (r > 150) & (g > 110) & (b < 110)
color_runs(gold, 140, 340, 390, 446)
# Mũi cánh sen xanh, hồng của váy phủ lên đỉnh hai chân: bước chân là mẩu cánh sen bay theo chân.
lotus = ((g > r + 15) & (g > b)) | ((r > 200) & (b > 130) & (g < 170) & (r - g > 60))
color_runs(lotus, 120, 420, 600, 760)

p = root + 'art/source/na_tra/rig-map.json'
d = json.load(open(p, encoding='utf-8'))
d['lock_boxes'] = boxes
json.dump(d, open(p, 'w', encoding='utf-8'))
print({k: len(v) for k, v in boxes.items()})
