"""Tô lỗ tay màu da trên mảnh thân (vai trái hình, nằm dưới bắp tay sau) thành màu áo nâu ô liu, ghi thẳng parts.png.
Lỗ da đó nằm trong vùng lấp dưới bắp tay sau, vung tay là lộ một mảng da trên vai áo."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

root = __import__('pathlib').Path(__file__).resolve().parents[3].as_posix() + '/'
src = root + 'art/source/thach_sanh/parts.png'
a = np.array(Image.open(src).convert('RGB')).astype(int)
X0, X1, Y0, Y1 = 852, 910, 396, 482
r, g, b = (a[Y0:Y1, X0:X1, i] for i in range(3))
skin = (r > 150) & (g > 80) & (r - b > 55)
skin = ndi.binary_fill_holes(ndi.binary_closing(skin, iterations=2))
# nở 2 px vào điểm không tối để lấy cả dải chống răng cưa cam ở mép lỗ
lumz = (r * 299 + g * 587 + b * 114) // 1000
skin = ndi.binary_dilation(skin, iterations=2) & (lumz > 70)
# màu áo: trung vị điểm nâu ô liu ở giữa ngực mảnh thân
patch = a[430:470, 930:960].reshape(-1, 3)
cloth = np.median(patch[(patch.max(axis=1) < 140) & (patch.max(axis=1) > 60)], axis=0).astype(int)
a[Y0:Y1, X0:X1][skin] = cloth
print('tô', int(skin.sum()), 'điểm bằng', cloth.tolist())
Image.fromarray(a.astype(np.uint8)).save(src)
