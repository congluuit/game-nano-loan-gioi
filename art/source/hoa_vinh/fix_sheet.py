"""Sửa tay trên parts.png của hoa_vinh (chạy trên bản trên sheet gốc art/work/hoa_vinh/parts_gpt.png, ghi parts.png).
Lỗ tay xám tối trên mảnh thân (điểm 13, 102): nằm dưới bắp tay, vung tay là lộ mảng tối trên vai áo. Tô các khối
xám trung tính (sáng 18 đến 50, lệch kênh dưới 10) lớn hơn 150 điểm trong hai hộp lỗ tay thành màu áo vàng mù tạt;
nét viền đen gần như 0 nên giữ nguyên."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
a = np.array(Image.open(root + 'art/work/hoa_vinh/parts_gpt.png').convert('RGB')).astype(int)
lum = (a[..., 0] * 299 + a[..., 1] * 587 + a[..., 2] * 114) // 1000
neutral = (a.max(axis=2) - a.min(axis=2)) < 10
MUSTARD = (221, 157, 63)
for x0, y0, x1, y1 in [(836, 380, 925, 505), (1085, 395, 1136, 490)]:
    m = np.zeros(lum.shape, bool)
    m[y0:y1, x0:x1] = (lum[y0:y1, x0:x1] > 18) & (lum[y0:y1, x0:x1] < 50) & neutral[y0:y1, x0:x1]
    lab, n = ndi.label(m)
    area = ndi.sum(m, lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, s in enumerate(area) if s >= 150])
    a[keep] = MUSTARD
    print((x0, y0), int(keep.sum()))
Image.fromarray(a.astype(np.uint8)).save(root + 'art/source/hoa_vinh/parts.png')
