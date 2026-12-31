# Cắt art VFX Đất Việt từ sheet (prompt.txt cùng thư mục) thành ảnh rời ở apps/game/public/vfx/.
#   python art/vfx/<heroId>/build.py
# Mỗi thư mục tướng có một bản build.py giống hệt nhau; script đọc tên thư mục để chọn cấu hình trong CONFIG.
# Tách nền theo màu khóa (xanh lá, tím hồng hoặc xanh dương, chọn màu không có trong vật), tìm các mảng liền, xếp trái sang phải,
# cắt sát kèm lề, thu nhỏ cho cạnh dài nhất không quá max, ghi WebP. Soát preview.png (mảnh trên nền tối của trận).
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'game', 'public', 'vfx')

# key: màu nền; items: tên ảnh theo thứ tự trái sang phải; max: cạnh dài nhất (px).
CONFIG = {
    'son_tinh': {'key': 'magenta', 'items': ['son_tinh_mountain'], 'max': 640},
    'tam': {'key': 'green', 'items': ['tam_bird_up', 'tam_bird_down', 'tam_thi'], 'max': 360},
    'thuy_tinh': {'key': 'green', 'items': ['thuy_tinh_serpent'], 'max': 640},
    'thach_sanh': {'key': 'green', 'items': ['thach_sanh_lute'], 'max': 420},
    'mai_an_tiem': {'key': 'blue', 'items': ['mai_an_tiem_melon', 'mai_an_tiem_slice'], 'max': 360},
    'lang_lieu': {'key': 'magenta', 'items': ['lang_lieu_banh_chung', 'lang_lieu_banh_giay'], 'max': 300},
    'coc_kien_troi': {'key': 'green', 'items': ['coc_kien_troi_cloud'], 'max': 560},
    'so_dua': {'key': 'green', 'items': ['so_dua_shell'], 'max': 300},
}


def key_alpha(rgb, key):
    """Alpha theo độ trội của màu khóa so với hai kênh còn lại (trội trên 110 là nền hẳn, dưới 40 là vật hẳn). Ở viền bán
    trong suốt thì kẹp kênh của màu khóa xuống để khử viền màu nền; lòng vật giữ nguyên màu."""
    r, g, b = rgb[..., 0].copy(), rgb[..., 1].copy(), rgb[..., 2].copy()
    if key == 'green':
        dom = g - np.maximum(r, b)
    elif key == 'blue':
        dom = b - np.maximum(r, g)
    else:  # magenta: r và b cùng cao, g thấp
        dom = np.minimum(r, b) - g
    alpha = np.clip(1.0 - (dom - 40.0) / 70.0, 0, 1)
    edge = alpha < 0.98
    if key == 'green':
        g[edge] = np.minimum(g, np.maximum(r, b))[edge]
    elif key == 'blue':
        b[edge] = np.minimum(b, np.maximum(r, g))[edge]
    else:
        r[edge] = np.minimum(r, g + 40)[edge]
        b[edge] = np.minimum(b, g + 40)[edge]
    return np.dstack([r, g, b, alpha * 255]).astype(np.uint8)


def main():
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    hero = os.path.basename(HERE)
    cfg = CONFIG[hero]
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'sheet_v1.png')
    rgb = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
    rgba = key_alpha(rgb, cfg['key'])
    mask = ndimage.binary_closing(rgba[..., 3] > 60, iterations=3)
    lab, n = ndimage.label(mask)
    objs = []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        area = int((lab[sl] == i).sum())
        if area > mask.size * 0.004:
            objs.append((sl, i, area))
    # Giữ đúng số vật lớn nhất, xếp trái sang phải.
    objs = sorted(objs, key=lambda o: -o[2])[:len(cfg['items'])]
    objs.sort(key=lambda o: o[0][1].start)
    if len(objs) != len(cfg['items']):
        raise SystemExit(f'{hero}: tìm thấy {len(objs)} vật, cần {len(cfg["items"])}')
    os.makedirs(OUT, exist_ok=True)
    tiles = []
    for (sl, i, _), name in zip(objs, cfg['items']):
        ys, xs = sl
        pad = 6
        y0, y1 = max(0, ys.start - pad), min(lab.shape[0], ys.stop + pad)
        x0, x1 = max(0, xs.start - pad), min(lab.shape[1], xs.stop + pad)
        sub = rgba[y0:y1, x0:x1].copy()
        keep = ndimage.binary_dilation(lab[y0:y1, x0:x1] == i, iterations=3)
        sub[..., 3] = np.where(keep, sub[..., 3], 0)
        im = Image.fromarray(sub)
        k = cfg['max'] / max(im.size)
        if k < 1:
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        im.save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=90, method=6)
        tiles.append(im)
        print(name, im.size)
    w = sum(t.width for t in tiles) + 20 * (len(tiles) + 1)
    h = max(t.height for t in tiles) + 40
    prev = Image.new('RGBA', (w, h), (18, 16, 32, 255))
    x = 20
    for t in tiles:
        prev.alpha_composite(t, (x, 20))
        x += t.width + 20
    prev.convert('RGB').save(os.path.join(HERE, 'preview.png'))


if __name__ == '__main__':
    main()
