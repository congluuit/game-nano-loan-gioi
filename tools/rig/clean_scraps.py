"""Dọn vụn thừa trong atlas rig. Hai loại:
  roi    mảng điểm ảnh rời khỏi mảng lớn nhất của mảnh (viền áo, mẩu cán cắt sót).
  trang  nền trắng của ảnh gốc còn kẹt giữa hai chân hay dưới tay, dính vào mảnh, không có viền đen bao.
Dựng dáng nghỉ có và không có mẩu: mẩu lớn mà bỏ đi làm hở hình thì giữ lại và báo ra.

  python tools/rig/clean_scraps.py --sheet anh.png [id ...]      chỉ dò, vẽ tờ soát (đỏ là bỏ, xanh là giữ)
  python tools/rig/clean_scraps.py --write [id ...]              ghi lại atlas.webp
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

RIGS = Path(__file__).resolve().parents[2] / "apps/game/public/rigs"
FULL = np.ones((3, 3))
# Mẩu cố ý, hoặc cần cho khớp: vòng tải của Bản Cập Nhật, nắp khuỷu Ông Già Tuyệt Nhai, dải lụa Thánh Gióng, cổ áo trong trắng
# của Gia Cát Lượng.
KEEP = {("ban_cap_nhat_2", "*"), ("ong_gia_tuyet_nhai", "backArm"), ("thanh_giong", "frontLeg"), ("gia_cat_luong", "torso")}
SMALL = 120         # mẩu rời nhỏ hơn chừng này thì bỏ luôn
SHOWN = 0.35        # mẩu lớn: phần nhìn thấy ở dáng nghỉ vượt mức này thì giữ


def load(rid):
    d = RIGS / rid
    rig = json.loads((d / "rig.json").read_text("utf8"))
    atlas = json.loads((d / rig.get("atlas", "atlas.json")).read_text("utf8"))
    path = d / atlas["meta"]["image"]
    return rig, atlas["frames"], path, np.asarray(Image.open(path).convert("RGBA")).copy()


def view(img, fr):
    f = fr["frame"]
    return img[f["y"]:f["y"] + f["h"], f["x"]:f["x"] + f["w"]]


def owner(rig, frames, img):
    """Dáng nghỉ: mỗi điểm trên màn thuộc về mảnh nào (mảnh vẽ sau đè mảnh trước), kèm gốc đặt của từng mảnh."""
    pos, S, O = {}, 1000, 500
    for b in rig["bones"]:
        p = pos.get(b.get("parent"), (0, 0))
        pos[b["name"]] = (p[0] + b["pos"][0], p[1] + b["pos"][1])
    own, at = np.full((S, S), -1), {}
    bones = {b["name"]: b for b in rig["bones"]}
    for i, n in enumerate(rig["draw"]):
        b = bones[n]
        if b.get("frame") not in frames:
            continue
        a = view(img, frames[b["frame"]])[..., 3] > 128
        x, y = round(O + pos[n][0] - b["pivot"][0]), round(O + 250 + pos[n][1] - b["pivot"][1])
        if x < 0 or y < 0 or x + a.shape[1] > S or y + a.shape[0] > S:
            continue
        own[y:y + a.shape[0], x:x + a.shape[1]][a] = i
        at[b["frame"]] = (i, x, y)
    return own, at


def find(rid):
    rig, frames, _, img = load(rid)
    own, at = owner(rig, frames, img)
    out = []
    for name, fr in frames.items():
        a = view(img, fr)
        solid = a[..., 3] > 24
        keep_all = (rid, "*") in KEEP or (rid, name) in KEEP

        def shown(mask):
            if name not in at:
                return 0.0
            i, x, y = at[name]
            return float((own[y:y + mask.shape[0], x:x + mask.shape[1]][mask] == i).mean())

        lab, n = ndimage.label(solid, structure=FULL)
        if n > 1:
            area = np.bincount(lab.ravel())[1:]
            main = int(area.argmax())
            for i in range(n):
                if i == main:
                    continue
                m, s = lab == i + 1, int(area[i])
                v = shown(m)
                drop = not keep_all and (s < SMALL or v < SHOWN)
                out.append(("roi", name, m, s, v, drop))
        if name.startswith("head") or name == "weapon":
            continue
        rgb = a[..., :3].astype(int)
        # Nền gốc trắng tinh, không ngả màu; vải trắng vẽ tay luôn ngả kem hoặc xám.
        white = (rgb.min(axis=2) >= 240) & (np.ptp(rgb, axis=2) <= 8) & (a[..., 3] > 200)
        dark = (rgb.max(axis=2) < 90) & solid
        lab, n = ndimage.label(white)
        for i, box in enumerate(ndimage.find_objects(lab)):
            m = lab == i + 1
            s = int(m.sum())
            if s < 25:
                continue
            ring = ndimage.binary_dilation(m, structure=FULL, iterations=3) & ~m
            # Nền sót nằm lọt giữa viền đen và khoảng trống, không có bóng đổ như vải.
            open_ = float((~solid)[ring].mean())
            edge = float(dark[ring].mean())
            if rgb[m].mean() >= 249.5 and open_ + edge > 0.55:
                out.append(("trang", name, m, s, shown(m), not keep_all))
    return rid, out


def erase(a, kind, m):
    grown = ndimage.binary_dilation(m, structure=FULL, iterations=2)
    if kind == "roi":
        a[grown & ndimage.binary_dilation(m, structure=FULL) & ((a[..., 3] <= 24) | m), 3] = 0
    else:
        # Viền răng cưa quanh nền trắng: điểm sáng, nhạt màu sát mẩu cũng là nền.
        light = a[..., :3].min(axis=2) > 170
        a[m | (grown & light), 3] = 0


def main():
    args = sys.argv[1:]
    write = "--write" in args
    if write:
        args.remove("--write")
    sheet = None
    if "--sheet" in args:
        i = args.index("--sheet")
        sheet = args[i + 1]
        del args[i:i + 2]
    ids = args or sorted(p.parent.name for p in RIGS.glob("*/rig.json"))
    with ProcessPoolExecutor(6) as ex:
        found = [r for r in ex.map(find, ids) if r[1]]
    tiles = []
    for rid, items in found:
        _, frames, path, img = load(rid)
        for kind, name, m, s, v, drop in items:
            print(f"{'bo ' if drop else 'giu'} {kind:5} {rid} {name} {s} px, thay {v:.0%}")
            if sheet and (kind == "trang" or s >= 60):
                a = view(img, frames[name]).copy()
                tiles.append((f"{rid} {name} {s}", a, m, drop))
        if write and any(i[5] for i in items):
            for kind, name, m, s, v, drop in items:
                if drop:
                    erase(view(img, frames[name]), kind, m)
            Image.fromarray(img).save(path, "WEBP", quality=92, method=6)
    if sheet:
        T, C = 200, 9
        o = Image.new("RGBA", (T * C, T * max(1, -(-len(tiles) // C))), (60, 90, 140, 255))
        dr = ImageDraw.Draw(o)
        for i, (label, a, m, drop) in enumerate(tiles):
            t = Image.fromarray(a)
            ys, xs = np.nonzero(m)
            t.thumbnail((T - 10, T - 24))
            k = t.width / a.shape[1]
            x, y = i % C * T + 4, i // C * T + 16
            o.alpha_composite(t, (x, y))
            dr.rectangle((x + xs.min() * k - 2, y + ys.min() * k - 2, x + xs.max() * k + 2, y + ys.max() * k + 2), outline="red" if drop else "lime", width=2)
            dr.text((x, y - 13), label, fill="white")
        o.save(sheet)
        print(sheet, len(tiles))


if __name__ == "__main__":
    main()
