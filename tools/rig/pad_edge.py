"""Dò mép dưới giáp vai theo màu: mỗi cột 2 px, quét xuống từ y_start, hàng da đầu tiên (sau ít nhất một điểm không phải da)
là mép. In hộp khóa torso [x, top, x+2, mép] và hộp khóa tay [x, mép, x+2, mép+depth].
Dùng: python pad_edge.py <id> x0 x1 y_start y_max top depth"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

hero = sys.argv[1]
x0, x1, ys, ymax, top, depth = map(int, sys.argv[2:8])
root = Path(__file__).resolve().parents[2].as_posix() + '/'
fit = json.load(open(root + f'art/work/{hero}/fit.json', encoding='utf-8'))
bx = fit['reference']['bbox']
sh = np.array(Image.open(root + f'art/source/{hero}/parts.png').convert('RGB')).astype(int)
ref = sh[bx[1]:bx[3], bx[0]:bx[2]]
r, g, b = ref[..., 0], ref[..., 1], ref[..., 2]
skin = (r > 170) & (g > 100) & (g < 215) & (b < 160) & (r - b > 60)
torso, arm = [], []
for x in range(x0, x1, 2):
    col = skin[ys:ymax, x:x + 2].all(axis=1)
    idx = np.nonzero(col)[0]
    if len(idx) == 0:
        continue
    e = ys + int(idx[0])
    torso.append([x, top, x + 2, e])
    arm.append([x, e, x + 2, e + depth])
print(json.dumps(torso))
print(json.dumps(arm))
