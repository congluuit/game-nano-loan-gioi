"""Đọc mọi atlas rig một lần, ghi hai thứ:
  points.json  mũi vũ khí và tâm nắm đấm tay sau của từng rig, tính y như analyzeAtlas trong puppet/rigs.ts. Công cụ chấm động
               tác (puppet/critique) chạy trong Node nên không đọc được điểm ảnh của atlas.
  scraps.json  vụn thừa: mảng điểm ảnh rời khỏi mảng lớn nhất của từng mảnh (cắt sót viền áo, mẩu cán, mẩu kem).

points.json nằm trong repo (apps/game/src/battle/puppet/critique.points.json) vì critique.test.ts đọc, chạy lại sau khi đổi atlas.

  python tools/rig/rig_points.py [--out thư_mục]
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
RIGS = ROOT / "apps/game/public/rigs"
SCRAP_MIN = 3


def crop(img, fr):
    f = fr["frame"]
    return img[f["y"]:f["y"] + f["h"], f["x"]:f["x"] + f["w"]]


def one(rid):
    d = RIGS / rid
    rig = json.loads((d / "rig.json").read_text("utf8"))
    atlas = json.loads((d / rig.get("atlas", "atlas.json")).read_text("utf8"))
    img = np.asarray(Image.open(d / atlas["meta"]["image"]).convert("RGBA"))
    frames = atlas["frames"]
    bones = {b["name"]: b for b in rig["bones"]}
    pts = {}
    wf = bones.get("weapon", {}).get("frame")
    if wf in frames:
        solid = crop(img, frames[wf])[..., 3] > 128
        rows = np.flatnonzero(solid.any(axis=1))
        if len(rows):
            top = int(rows[0])
            xs = np.nonzero(solid[top:top + 4])[1]
            pts["weaponTip"] = [round(float(xs.mean()), 2), top]
    bf = bones.get("backFore")
    if bf and bf.get("frame") in frames:
        ys, xs = np.nonzero(crop(img, frames[bf["frame"]])[..., 3] > 128)
        if len(xs):
            r = np.hypot(xs - bf["pivot"][0], ys - bf["pivot"][1])
            far = r >= r.max() * 0.7
            pts["backHand"] = [round(float(xs[far].mean()), 2), round(float(ys[far].mean()), 2)]
    size = {n: [f["sourceSize"]["w"], f["sourceSize"]["h"]] for n, f in frames.items()}
    scraps = []
    for name, fr in frames.items():
        a = crop(img, fr)
        lab, n = ndimage.label(a[..., 3] > 24, structure=np.ones((3, 3)))
        if n < 2:
            continue
        area = np.bincount(lab.ravel())[1:]
        main = int(area.argmax())
        for i, box in enumerate(ndimage.find_objects(lab)):
            if i == main or area[i] < SCRAP_MIN:
                continue
            y, x = box
            scraps.append({"frame": name, "area": int(area[i]), "share": round(float(area[i] / area[main]), 4),
                           "box": [x.start, y.start, x.stop, y.stop]})
    return rid, {"points": pts, "size": size}, scraps


sys.stdout.reconfigure(encoding='utf-8')


def main():
    args = sys.argv[1:]
    out, points = ROOT / "art/work/critique", ROOT / "apps/game/src/battle/puppet/critique.points.json"
    if "--out" in args:
        i = args.index("--out")
        out = Path(args[i + 1])
        points = out / "points.json"
    ids = sorted(p.parent.name for p in RIGS.glob("*/rig.json"))
    out.mkdir(parents=True, exist_ok=True)
    pts, scr = {}, {}
    with ProcessPoolExecutor(6) as ex:
        for rid, p, s in ex.map(one, ids):
            pts[rid] = p
            if s:
                scr[rid] = s
    points.write_text("{\n" + ",\n".join(f'"{k}": {json.dumps(v)}' for k, v in pts.items()) + "\n}\n", "utf8")
    (out / "scraps.json").write_text(json.dumps(scr, ensure_ascii=False, indent=1), "utf8")
    n = sum(len(s) for s in scr.values())
    print(f"{len(pts)} rig, {n} mẩu rời ở {len(scr)} rig")


if __name__ == "__main__":
    main()
