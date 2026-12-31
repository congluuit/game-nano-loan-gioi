"""Cung của hoa_vinh: lật thân cung về đúng hướng, bỏ dây khỏi ảnh, dựng lại mảnh cung từ hình mẫu (điểm 36, 67).

Sheet vẽ cung cầm ngược: lưng cung (phía cong) quay về người bắn, dây ở phía địch. Cung cầm đúng thì lưng cung quay về phía
địch, dây ở phía người bắn, chạy ngay sau nắm tay cầm cung. Dây cung không vẽ trong ảnh: runtime (Puppet.ts, khối "bow" trong
rig.json) vẽ dây nối hai đầu cung để tay sau móc, kéo, buông được. Các bước (tọa độ sheet, chạy sau fix_sheet.py, đọc và ghi
art/source/hoa_vinh/parts.png):
- Nắm tay cầm cung: mọi khối màu da từ 30 điểm trong hộp quanh (520, 600), nở 5 px lấy nét viền, lấp kín. Không bao giờ bị xóa hay vẽ đè.
- Vùng cung trên hình mẫu: điểm không trắng ngoài nắm tay, x từ 490 ở trên hàng 530, từ 492 ở hàng 530 đến 660 (bên trái là
  cẳng tay), từ 450 ở dưới hàng 660 (cánh dưới cong vào tới x 475), tới hàng 893 (dưới nữa là mũi ủng).
- Dây cung: dải x 573 đến 586, hàng 249 đến 844 (giữa hai đầu bịt vàng; từ 246 là ăn vào mép dưới đầu bịt).
- Xóa cả cung cũ trên hình mẫu (nở 6 px lấy viền khử răng cưa, trừ nắm tay), vẽ lại thân cung lật ngang quanh trục đứng
  x = 541 (tâm cán ngay trên nắm tay), chỉ lên điểm trắng. Khúc cán khuất trong nắm tay lấp bằng mặt cắt hàng 546 (khúc quấn
  da ngay trên nắm tay) lật, trượt theo đường nối tâm cán trên nắm tay (546, 541) và dưới nắm tay sau khi lật (655, 560):
  phần ló ra mép phải nắm tay cũng vẽ lên hình mẫu.
- Đầu dây cũ ở x 579 sang x 503; đầu dây đặt lùi vào trong đầu bịt vàng (hàng 238 và 852) để đầu nét dây (vẽ dưới thân
  cung) không ló ra mép đầu bịt: trên (503, 238), dưới (503, 852), ghi bow_nock.json (chép vào khối "bow" của rig-map, build_rig ghi vào rig.json).
- Mảnh cung rời = thân cung lật cộng khúc cán trong nắm tay, dán vào chỗ mảnh cung trên sheet cũ."""
import json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
path = root + 'art/source/hoa_vinh/parts.png'
a = np.array(Image.open(path).convert('RGB')).astype(np.int32)
old = a.copy()
AX = 541                       # trục lật
STR = (573, 587, 249, 845)     # dải dây cung x0, x1, y0, y1
TOP, BOT = (546, 541.0), (655, 2 * AX - 522.0)
G0, G1 = 540, 660              # khúc có thể bị nắm tay che
OLD = (1385, 80, 1530, 945)    # hộp mảnh cung trên sheet trên sheet
DEST = (1390, 170)

r, g, b = a[..., 0], a[..., 1], a[..., 2]
nonwhite = a.min(axis=2) < 235
skin = (r > 200) & (g > 130) & (b > 90) & (r - b > 60)
fz = np.zeros_like(skin)
fz[540:660, 478:575] = skin[540:660, 478:575]
lab, n = ndi.label(fz)
area = ndi.sum(fz, lab, range(1, n + 1))
keep = np.isin(lab, [i + 1 for i, s in enumerate(area) if s >= 30])   # nét viền chia nắm tay thành nhiều khối da
fist = ndi.binary_fill_holes(ndi.binary_dilation(keep, iterations=5))

bow = np.zeros_like(nonwhite)
bow[126:530, 490:600] = nonwhite[126:530, 490:600]
bow[530:660, 492:600] = nonwhite[530:660, 492:600]
bow[660:893, 450:600] = nonwhite[660:893, 450:600]
bow &= ~fist
string = np.zeros_like(bow)
sx0, sx1, sy0, sy1 = STR
string[sy0:sy1, sx0:sx1] = bow[sy0:sy1, sx0:sx1]
stave = bow & ~string

# Hình mẫu: xóa cung cũ, vẽ thân cung lật.
halo = ndi.binary_dilation(bow, iterations=6) & (a.min(axis=2) < 254) & ~fist
halo[530:660, :486] = False   # cạnh cẳng tay
a[halo] = 255
ys, xs = np.nonzero(stave)
mx = 2 * AX - xs
piece = np.zeros_like(bow)
img = np.full_like(a, 255)
piece[ys, mx] = True
img[ys, mx] = old[ys, xs]
# Khúc cán trong nắm tay.
tpl = old[TOP[0], 516:568][::-1].copy()
tm = nonwhite[TOP[0], 516:568][::-1]
txs = np.arange(2 * AX - 567, 2 * AX - 516 + 1)
for y in range(G0, G1):
    c = TOP[1] + (BOT[1] - TOP[1]) * (y - TOP[0]) / (BOT[0] - TOP[0])
    xx = txs + int(round(c - TOP[1]))
    sel = tm & ~piece[y, xx]
    img[y, xx[sel]] = tpl[sel]
    piece[y, xx[sel]] = True
free = (a.min(axis=2) >= 235) & ~fist
put = piece & free
a[put] = img[put]
ys, xs = np.nonzero(piece)
by0, by1, bx0, bx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
crop, cm = img[by0:by1, bx0:bx1], piece[by0:by1, bx0:bx1]
ox, oy, ox1, oy1 = OLD
a[oy:oy1, ox:ox1] = 255
dx, dy = DEST
h, w = cm.shape
assert dy + h < a.shape[0] and dx + w < a.shape[1], 'tràn mép sheet'
a[dy:dy + h, dx:dx + w][cm] = crop[cm]
Image.fromarray(a.astype(np.uint8)).save(path)
nock = {'top': [2 * AX - 579, 238], 'bottom': [2 * AX - 579, 852], 'piece_box': [int(bx0), int(by0), int(bx1), int(by1)],
        'dest': list(DEST)}
json.dump(nock, open(root + 'art/source/hoa_vinh/bow_nock.json', 'w'))
print('nắm tay', int(fist.sum()), 'điểm; mảnh cung', (int(bx0), int(by0), int(bx1), int(by1)), 'cỡ', (w, h), nock)
