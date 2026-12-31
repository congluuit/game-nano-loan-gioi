"""Như pad_edge.py nhưng dò màu tay áo xanh lục (Quan Vũ). Mỗi cột 2 px: mép = hàng tay áo đầu tiên từ y_start (cần 3 hàng
liền), torso [x, top, x+2, mép]; tay: các đoạn màu tay áo trong [mép, mép+depth] thành hộp 2 hàng.
Dùng: python pad_edge2.py <id> x0 x1 y_start y_max top depth"""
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
sleeve = (g > r + 20) & (g > b + 5)
torso, arm = [], []
for x in range(x0, x1, 2):
    col = sleeve[ys:ymax, x:x + 2].all(axis=1)
    run = np.convolve(col.astype(int), np.ones(3, int), 'valid') == 3
    idx = np.nonzero(run)[0]
    if len(idx) == 0:
        continue
    e = ys + int(idx[0])
    torso.append([x, top, x + 2, e])
    arm.append([x, e, x + 2, min(e + depth, ymax)])
print(json.dumps(torso))
print(json.dumps(arm))
