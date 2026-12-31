"""Dựng lại mảnh vũ khí cán thẳng từ hình mẫu: lấy điểm ảnh cây vũ khí trong hình mẫu (lưỡi ở trên, hành lang quanh trục
cán ở dưới), khúc cán bị nắm tay che lấp bằng mặt cắt cán ngay trên nắm tay trượt theo trục. Dán đè vào chỗ mảnh vũ khí
trên sheet (xóa trắng mảnh cũ). Mảnh vũ khí trên sheet gần như luôn lệch dài hoặc lệch góc so với hình mẫu (cả 47 tướng
đều phải dựng lại), nên đây là bước mặc định sau lần dò đầu.

Dùng: python tools/rig/rebuild_weapon.py art/source/<id>/weapon.json
Cần art/work/<id>/components.json, labels.npy (cut_sheet.py). Khung hình mẫu lấy từ art/work/<id>/fit.json nếu có, không
thì từ components.json (khối "reference" của rig-map, mặc định khối lớn nhất), nên chạy được cả khi fit_reference.py dừng
ở "không dò được vũ khí". Ghi art/work/<id>/wpiece.png (mảnh mới trên nền tối) để soát.

Khóa bắt buộc (tọa độ hình mẫu, y trước x như mảng numpy ở axis):
- hero
- top_cut, blade_x0: trên hàng top_cut lấy mọi điểm không trắng có x > blade_x0 (lưỡi, đầu vũ khí)
- axis [[y_a, x_a], [y_b, x_b]]: hai tâm cán, nên lấy sát hai mép nắm tay để khúc lấp nối liền
- half: nửa bề ngang hành lang quanh trục cán dưới top_cut; half_spike [[y, nửa bề ngang], ...]: đổi bề ngang từ hàng y
- hand [y0, y1]: khúc cán bị nắm tay che; tpl_y: hàng mẫu mặt cắt cán dùng để lấp khúc đó
- dest [x, y]: góc trên trái chỗ dán trên sheet

Khóa chọn điểm hình mẫu:
- "labels": true          mặt nạ lấy theo khối hình mẫu trong labels.npy thay cho ngưỡng sáng 235 (vũ khí trắng ngà: lòng
                          cán sáng 234 đến 247 bị coi là nền, mảnh thủng ruột điểm 167)
- "ref_block": true       giữ ngưỡng sáng nhưng chỉ lấy điểm thuộc khối hình mẫu (khung hình mẫu lấn sang mảnh tay rời bên
                          cạnh). Mặc định bật khi có "old_ids", vì các tướng xóa mảnh cũ theo khối đều dùng cách này.
- "clip": [y, x]          từ hàng y trở xuống bỏ điểm có x >= x
- "drop": [[y0, y1, x0, x1], ...]   bỏ điểm trong hộp (mép vai áo, ngọn tóc, mũi giày lọt vào hành lang)
- "clip_boxes": [[x0, y0, x1, y1], ...]  như drop nhưng hộp ghi x trước (khóa của rebuild_weapon_ex.py cũ)
- "extra": [[y0, y1, x0, x1], ...]  lấy thêm mọi điểm không nền trong hộp (nan quạt xếp dưới top_cut, điểm 124)
- "x_max": x              bỏ mọi điểm có x >= x sau khi dựng mặt nạ (vụn chống răng cưa nối ra mép khung, điểm 183)
- "fill_holes": true      lấp kín lỗ trong mặt nạ (lưỡi sáng, đốm sáng trên núm bị coi là nền, điểm 237)
- "tpl_run": true         hàng mẫu cán chỉ lấy đoạn liền chứa trục (viền xám nắm tay dính hàng mẫu, điểm 303)
- "keep_largest": true    chỉ giữ khối liền lớn nhất (mũi đuôi sát mũi giày)

Khóa sửa sheet:
- "src": đường dẫn sheet đầu vào (mặc định art/source/<id>/parts.png), ví dụ art/work/<id>/parts_gpt.png
- "old_box": [x0, y0, x1, y1]; "old_boxes": [...]   xóa trắng mảnh cũ theo hộp
- "old_ids": [id, ...]    xóa mảnh cũ theo khối trong labels.npy (cả viền khử răng cưa), khi hộp mảnh cũ chồng lên mảnh khác
                          (xóa theo hộp là mất nửa mảnh bên cạnh, điểm 95, 185). Soát diện tích các mảnh sau khi cắt lại.
- "extend": n (hoặc "pad_right")  nới sheet sang phải n px nền trắng trước khi dán (mảnh mới rộng hơn chỗ trống, điểm 109)
- "move": [[x0, y0, x1, y1, dx, dy], ...]  sau khi dán, dời khối liền lớn nhất trong hộp đi (dx, dy) (tay rời chạm cán)
- "out": đường dẫn        ghi bản thử thay vì ghi đè sheet đầu vào
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

cfg = json.load(open(sys.argv[1], encoding='utf-8'))
root = Path(__file__).resolve().parents[2].as_posix() + '/'
hero = cfg['hero']
work = root + f'art/work/{hero}/'
src = root + cfg['src'] if 'src' in cfg else root + f'art/source/{hero}/parts.png'
sheet = np.array(Image.open(src).convert('RGB')).astype(np.int32)
use_ref_block = cfg.get('ref_block', 'old_ids' in cfg)
need_labels = cfg.get('labels') or use_ref_block or 'old_ids' in cfg
comps = labels = None
if need_labels or not Path(work + 'fit.json').exists():
    comps = json.load(open(work + 'components.json', encoding='utf-8'))['components']
if need_labels:
    labels = np.load(work + 'labels.npy')
if Path(work + 'fit.json').exists():
    bx = json.load(open(work + 'fit.json', encoding='utf-8'))['reference']['bbox']
else:
    rmap = json.load(open(root + f'art/source/{hero}/rig-map.json', encoding='utf-8'))
    rc = [c for c in comps if c['id'] == rmap['reference']][0] if 'reference' in rmap else max(comps, key=lambda c: c['area'])
    bx = rc['bbox']
    print('chưa có fit.json, khung hình mẫu lấy từ components.json', bx)
W, H = bx[2] - bx[0], bx[3] - bx[1]
ref = sheet[bx[1]:bx[1] + H, bx[0]:bx[0] + W].copy()
nonwhite = (ref.min(axis=2) < 235)
if need_labels:
    # Số trong labels.npy là trường label của components.json, không phải id + 1.
    ref_label = max(comps, key=lambda c: c['area'])['label']
    ref_lab = labels[bx[1]:bx[1] + H, bx[0]:bx[0] + W] == ref_label
    if cfg.get('labels'):
        nonwhite = ref_lab
    elif use_ref_block:
        nonwhite &= ref_lab
if 'clip' in cfg:
    nonwhite[cfg['clip'][0]:, cfg['clip'][1]:] = False
for x0, y0, x1, y1 in cfg.get('clip_boxes', []):
    nonwhite[y0:y1, x0:x1] = False
for y0, y1, x0, x1 in cfg.get('drop', []):
    nonwhite[y0:y1, x0:x1] = False

(ya, xa), (yb, xb) = cfg['axis']
slope = (xb - xa) / (yb - ya)


def axis_x(y):
    return xa + slope * (y - ya)


mask = np.zeros((H, W), bool)
ys, xs = np.mgrid[0:H, 0:W]
top = cfg['top_cut']
mask[:top] = nonwhite[:top] & (xs[:top] > cfg['blade_x0'])
half = np.full(H, cfg['half'], float)
for y, h in cfg.get('half_spike', []):
    half[y:] = h
corr = np.abs(xs - axis_x(ys)) <= half[:, None]
mask[top:] = (nonwhite & corr)[top:]
if cfg.get('x_max'):
    mask[:, cfg['x_max']:] = False
for y0, y1, x0, x1 in cfg.get('extra', []):
    mask[y0:y1, x0:x1] |= nonwhite[y0:y1, x0:x1]
if cfg.get('fill_holes'):
    mask = ndi.binary_fill_holes(mask)

out = np.full((H, W, 3), 255, np.int32)
out[mask] = ref[mask]
h0, h1 = cfg['hand']
ty = cfg['tpl_y']
tx = axis_x(ty)
r = cfg['half']
tpl = ref[ty, int(round(tx - r)):int(round(tx + r)) + 1]
tmask = nonwhite[ty, int(round(tx - r)):int(round(tx + r)) + 1].copy()
if cfg.get('tpl_run'):
    # Chỉ giữ đoạn liền chứa trục cán: hàng mẫu ngay trên nắm tay có thể dính viền chống răng cưa hay mép nắm tay ở bên,
    # lấp xuống cả khúc bị che thành một sợi xám dọc cán.
    c = int(round(tx - int(round(tx - r))))
    lo_, hi_ = c, c
    while lo_ > 0 and tmask[lo_ - 1]:
        lo_ -= 1
    while hi_ < len(tmask) - 1 and tmask[hi_ + 1]:
        hi_ += 1
    tmask[:lo_] = False
    tmask[hi_ + 1:] = False
for y in range(h0, h1):
    # Xóa mọi thứ cũ trong hành lang ở hàng này rồi đặt mặt cắt cán.
    cx = int(round(axis_x(y) - r))
    lo, hi = int(round(axis_x(y) - half[y])), int(round(axis_x(y) + half[y])) + 1
    out[y, lo:hi] = 255
    mask[y, lo:hi] = False
    seg = out[y, cx:cx + len(tpl)]
    seg[tmask] = tpl[tmask]
    mask[y, cx:cx + len(tpl)] |= tmask
if cfg.get('keep_largest'):
    lab, n = ndi.label(mask)
    if n > 1:
        main = lab == (1 + int(np.argmax(ndi.sum(mask, lab, range(1, n + 1)))))
        print('bỏ', int((mask & ~main).sum()), 'điểm rời')
        mask = main
        out[~mask] = 255

ys_, xs_ = np.nonzero(mask)
y0, y1, x0, x1 = ys_.min(), ys_.max() + 1, xs_.min(), xs_.max() + 1
piece = out[y0:y1, x0:x1]
pmask = mask[y0:y1, x0:x1]
print('mảnh mới', piece.shape, 'từ hình mẫu', (int(x0), int(y0), int(x1), int(y1)), 'trục cán ở x', round(axis_x(y0) - x0, 1),
      'trên đỉnh mảnh')

Image.fromarray(np.where(pmask[..., None], piece, 40).astype(np.uint8)).save(work + 'wpiece.png')
for ob in ([cfg['old_box']] if cfg.get('old_box') else []) + cfg.get('old_boxes', []):
    sheet[ob[1]:ob[3], ob[0]:ob[2]] = 255
if 'old_ids' in cfg:
    by_id = {c['id']: c['label'] for c in comps}
    for i in cfg['old_ids']:
        gone = labels == by_id[i]
        gone = np.pad(gone, 2)[:-4, :-4] | np.pad(gone, 2)[4:, 4:] | gone   # cả viền khử răng cưa quanh khối
        sheet[gone] = 255
pad = int(cfg.get('extend', cfg.get('pad_right', 0)))
if pad:
    sheet = np.pad(sheet, ((0, 0), (0, pad), (0, 0)), constant_values=255)
dx, dy = cfg['dest']
if dx + piece.shape[1] > sheet.shape[1] or dy + piece.shape[0] > sheet.shape[0]:
    raise SystemExit(f'mảnh tràn mép sheet: dest {dx, dy}, mảnh {piece.shape[1]}x{piece.shape[0]}, '
                     f'sheet {sheet.shape[1]}x{sheet.shape[0]}, sửa dest hoặc thêm "extend"')
reg = sheet[dy:dy + piece.shape[0], dx:dx + piece.shape[1]]
reg[pmask] = piece[pmask]
for mx0, my0, mx1, my1, mdx, mdy in cfg.get('move', []):
    sub = sheet[my0:my1, mx0:mx1].copy()
    m = sub.min(axis=2) < 250
    lab2, n2 = ndi.label(m)
    blk = lab2 == 1 + int(np.argmax(ndi.sum(m, lab2, range(1, n2 + 1))))
    sheet[my0:my1, mx0:mx1][blk] = 255
    sheet[my0 + mdy:my1 + mdy, mx0 + mdx:mx1 + mdx][blk] = sub[blk]
Image.fromarray(sheet.astype(np.uint8)).save(root + cfg['out'] if 'out' in cfg else src)
print('đã ghi', cfg.get('out', src), 'sheet', sheet.shape[1], 'x', sheet.shape[0])
