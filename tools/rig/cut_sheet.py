"""Bước 1 của pipeline rig: tách nền trắng và đánh số các mảnh trên sprite sheet.

Dùng:  python tools/rig/cut_sheet.py art/source/<id>/parts.png
Ra:    art/work/<id>/components.json và art/work/<id>/components.png (ảnh có khung và số để gán tên mảnh).

Cách tách nền: các điểm gần trắng, ít bão hòa, nối liền với mép ảnh là nền. Viền đen dày của
phong cách art chặn vùng tô, nên phần trắng bên trong nhân vật (mắt, răng) vẫn được giữ.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

MIN_AREA = 250          # mảnh nhỏ hơn thì coi là bụi, bỏ
WHITE_MIN = 222         # kênh thấp nhất >= ngưỡng này thì là "gần trắng"
WHITE_SAT = 26          # chênh lệch kênh tối đa để coi là không màu


def background_mask(rgb: np.ndarray) -> np.ndarray:
    mn = rgb.min(axis=2)
    mx = rgb.max(axis=2)
    near_white = (mn >= WHITE_MIN) & ((mx - mn) <= WHITE_SAT)
    labels, _ = ndimage.label(near_white)
    border = np.unique(np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]]))
    border = border[border != 0]
    return np.isin(labels, border)


def main():
    src = Path(sys.argv[1])
    hero = src.parent.name
    out = Path('art/work') / hero
    out.mkdir(parents=True, exist_ok=True)
    rgb = np.asarray(Image.open(src).convert('RGB')).astype(np.int16)
    bg = background_mask(rgb)
    fg = ~bg
    labels, n = ndimage.label(fg, structure=np.ones((3, 3), dtype=bool))
    comps = []
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        if sl is None:
            continue
        area = int((labels[sl] == i).sum())
        if area < MIN_AREA:
            continue
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        comps.append({'label': i, 'bbox': [x0, y0, x1, y1], 'area': area})
    # Đánh số lại theo thứ tự đọc: trái sang phải theo cột, trên xuống dưới.
    comps.sort(key=lambda c: (round(c['bbox'][0] / 120), c['bbox'][1]))
    for idx, c in enumerate(comps):
        c['id'] = idx
    np.save(out / 'labels.npy', labels.astype(np.int32))
    (out / 'components.json').write_text(json.dumps({'source': str(src).replace('\\', '/'), 'size': [rgb.shape[1], rgb.shape[0]], 'components': comps}, indent=1), encoding='utf-8')

    # Ảnh xem trước: nền tối để thấy rõ chỗ tách nền hỏng, khung và số cho từng mảnh.
    preview = Image.open(src).convert('RGBA')
    dark = Image.new('RGBA', preview.size, (40, 30, 70, 255))
    alpha = Image.fromarray((fg * 255).astype(np.uint8))
    dark.paste(preview, (0, 0), alpha)
    d = ImageDraw.Draw(dark)
    try:
        font = ImageFont.truetype('arialbd.ttf', 30)
    except OSError:
        font = ImageFont.load_default()
    for c in comps:
        x0, y0, x1, y1 = c['bbox']
        d.rectangle([x0, y0, x1, y1], outline=(0, 255, 160, 255), width=3)
        d.rectangle([x0, y0, x0 + 44, y0 + 34], fill=(0, 0, 0, 220))
        d.text((x0 + 6, y0 + 1), str(c['id']), fill=(255, 255, 0, 255), font=font)
    dark.convert('RGB').save(out / 'components.png')
    print(f'{hero}: {len(comps)} mảnh -> {out}/components.png')
    for c in comps:
        print(c['id'], c['bbox'], c['area'])


if __name__ == '__main__':
    main()
