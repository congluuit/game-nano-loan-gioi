"""Xuất dữ liệu cho trình chỉnh rig (apps/game/src/rig-lab, mở từ Admin, mục Công cụ test, "Chỉnh rig").

Dùng:  python tools/rig/editor_export.py <hero_id> [...]
Cần:   art/work/<id>/fit.json (chạy fit_reference.py trước), components.json, labels.npy.
Ra:    art/work/<id>/editor/ref.png         hình mẫu ráp sẵn, nền trong suốt
       art/work/<id>/editor/<mảnh>.png mảnh đã cắt sát, đúng ảnh mà fit.json đặt (cut_part của build_rig)
       art/work/<id>/editor/editor.json     phép biến đổi, khớp, thứ tự vẽ, khóa "fit" đang có trong rig-map.json
       art/work/_editor_index.json          danh sách tướng đã xuất (trang chỉnh đọc để hiện ô chọn tướng)

Trang chỉnh chỉ đọc các file này qua Vite (/@fs). Sửa xong, trang xuất một bản vá rig-map.json; áp bằng
tools/rig/editor_apply.py rồi chạy lại fit_reference.py và build_rig.py.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_rig import ROOT, cut_part, load  # noqa: E402

# Mảnh đặt nguyên khối (kéo, xoay, co giãn được trong trang chỉnh) và khớp tay (ghim được).
WHOLE = ['torso', 'head', 'weapon', 'frontLeg', 'backLeg']
ARM_SEGMENTS = ['backArm', 'backFore', 'frontArm', 'frontFore']


def export(hero):
    src, work, comps, labels, rgb, rmap = load(hero)
    fit_path = work / 'fit.json'
    if not fit_path.exists():
        raise SystemExit(f'{hero}: chưa có {fit_path}, chạy fit_reference.py trước')
    fit = json.loads(fit_path.read_text(encoding='utf-8'))
    out = work / 'editor'
    out.mkdir(exist_ok=True)

    # Hình mẫu: cùng khung với fit.json (bbox của khối tham chiếu), ngoài khối là trong suốt.
    ref_id = rmap.get('reference', max(comps, key=lambda k: comps[k]['area']))
    rc = comps[ref_id]
    x0, y0, x1, y1 = rc['bbox']
    mask = labels[y0:y1, x0:x1] == rc['label']
    ref = np.dstack([rgb[y0:y1, x0:x1].astype(np.uint8), (mask * 255).astype(np.uint8)])
    Image.fromarray(ref).save(out / 'ref.png')

    images = {}
    for name, ids in rmap['parts'].items():
        rgba = cut_part(rgb, labels, comps, ids)[0]
        Image.fromarray(rgba).save(out / f'{name}.png')
        images[name] = {'file': f'{name}.png', 'w': int(rgba.shape[1]), 'h': int(rgba.shape[0])}

    parts = {}
    for bone, f in fit['parts'].items():
        p = {'part': f['part'], 'matrix': f['matrix'], 'method': f.get('method'), 'score': f.get('score')}
        for k in ('rows', 'joint', 'tip', 'hand', 'front', 'free_ik'):
            if k in f:
                p[k] = f[k]
        parts[bone] = p

    # Thứ tự vẽ: rig.json đã dựng nếu có (đúng thứ tự trong trận), không thì để trống cho trang tự xếp.
    rig_json = ROOT / 'apps/game/public/rigs' / hero / 'rig.json'
    draw = []
    if rig_json.exists():
        draw = json.loads(rig_json.read_text(encoding='utf-8')).get('draw', [])

    data = {
        'hero': hero,
        'ref': {'file': 'ref.png', 'w': int(x1 - x0), 'h': int(y1 - y0), 'feet': fit['reference'].get('feet')},
        'images': images,
        'parts': parts,
        'order': fit.get('order', {}),
        'draw': rmap.get('draw') or draw,
        'drawForced': bool(rmap.get('draw')),
        'rigmap': {'fit': rmap.get('fit', {}), 'two_hand': rmap.get('two_hand', False), 'grip': rmap.get('grip')},
        'whole': [n for n in WHOLE if n in parts],
        'arms': [n for n in ARM_SEGMENTS if n in parts],
    }
    (out / 'editor.json').write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')

    index_path = ROOT / 'art/work/_editor_index.json'
    index = json.loads(index_path.read_text(encoding='utf-8')) if index_path.exists() else []
    if hero not in index:
        index = sorted(index + [hero])
    index_path.write_text(json.dumps(index, ensure_ascii=False), encoding='utf-8')
    print(f'{hero}: đã xuất {len(images)} mảnh vào {out.relative_to(ROOT)}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) < 2:
        raise SystemExit('Dùng: python tools/rig/editor_export.py <hero_id> [...]')
    for h in sys.argv[1:]:
        export(h)
