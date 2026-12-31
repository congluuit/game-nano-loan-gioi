"""Áp bản vá của trình chỉnh rig (apps/game/src/rig-lab) vào art/source/<id>/rig-map.json.

Dùng:  python tools/rig/editor_apply.py <hero_id> <file bản vá .json>
       python tools/rig/editor_apply.py <hero_id> '{"fit": {"hand": [496, 598]}}'

Luật gộp: khóa trong "fit" có giá trị null thì bỏ khỏi rig-map; giá trị là object thì gộp vào object đang có (mỗi khóa con
null là bỏ khóa con đó, object rỗng sau khi gộp thì bỏ luôn); giá trị khác thì ghi đè. "draw" null là bỏ thứ tự vẽ ép.
Bản cũ lưu ở art/work/<id>/rig-map.before-edit.json để quay lại được. Áp xong chạy lại fit_reference.py rồi build_rig.py.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def dump(v, ind=0):
    """JSON giữ kiểu viết gọn của rig-map: object xuống dòng, mảng số và mảng lồng ngắn viết trên một dòng."""
    nl = chr(10)
    pad = '  ' * (ind + 1)
    if isinstance(v, dict):
        if not v:
            return '{}'
        # Object nhỏ chỉ chứa số, chuỗi, mảng phẳng (như "parts") viết trên một dòng như bản gốc.
        if all(not isinstance(x, dict) and not (isinstance(x, list) and any(isinstance(y, (list, dict)) for y in x)) for x in v.values()):
            one = '{ ' + ', '.join(f'{json.dumps(k, ensure_ascii=False)}: {dump(x)}' for k, x in v.items()) + ' }'
            if len(one) + len(pad) <= 120:
                return one
        items = [f'{pad}{json.dumps(k, ensure_ascii=False)}: {dump(x, ind + 1)}' for k, x in v.items()]
        return '{' + nl + (',' + nl).join(items) + nl + '  ' * ind + '}'
    if isinstance(v, list) and all(not isinstance(x, dict) for x in v):
        return json.dumps(v, ensure_ascii=False, separators=(', ', ': '))
    if isinstance(v, list):
        return '[' + nl + (',' + nl).join(pad + dump(x, ind + 1) for x in v) + nl + '  ' * ind + ']'
    return json.dumps(v, ensure_ascii=False)


def merge_fit(fit, patch):
    for key, val in patch.items():
        if val is None:
            fit.pop(key, None)
        elif isinstance(val, dict):
            cur = fit.get(key) if isinstance(fit.get(key), dict) else {}
            for k2, v2 in val.items():
                if v2 is None:
                    cur.pop(k2, None)
                else:
                    cur[k2] = v2
            if cur:
                fit[key] = cur
            else:
                fit.pop(key, None)
        else:
            fit[key] = val


def main(hero, arg):
    path = ROOT / 'art/source' / hero / 'rig-map.json'
    if not path.exists():
        raise SystemExit(f'không có {path}')
    p = Path(arg)
    patch = json.loads(p.read_text(encoding='utf-8') if p.exists() else arg)
    raw = path.read_text(encoding='utf-8')
    rmap = json.loads(raw)
    backup = ROOT / 'art/work' / hero / 'rig-map.before-edit.json'
    backup.parent.mkdir(parents=True, exist_ok=True)
    backup.write_text(raw, encoding='utf-8')
    if 'fit' in patch:
        fit = rmap.get('fit', {})
        merge_fit(fit, patch['fit'] or {})
        if fit:
            rmap['fit'] = fit
        else:
            rmap.pop('fit', None)
    if 'draw' in patch:
        if patch['draw'] is None:
            rmap.pop('draw', None)
        else:
            rmap['draw'] = patch['draw']
    eol = '\r\n' if '\r\n' in raw else '\n'
    text = dump(rmap) + '\n'
    path.write_text(text.replace('\n', eol), encoding='utf-8', newline='')
    print(f'{hero}: đã áp bản vá vào {path.relative_to(ROOT)} (bản cũ: {backup.relative_to(ROOT)})')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) != 3:
        raise SystemExit('Dùng: python tools/rig/editor_apply.py <hero_id> <file bản vá .json hoặc chuỗi JSON>')
    main(sys.argv[1], sys.argv[2])
