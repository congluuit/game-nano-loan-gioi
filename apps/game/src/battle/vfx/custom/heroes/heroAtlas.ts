// Atlas VFX riêng của một tướng, cùng mã hóa với atlas v2 (R cường độ, G hình), theo
// mẫu custom/skins/na_tra_ruoc_den.ts: nạp lười ở lần gọi hiệu ứng đầu (trận không có tướng này thì không tải), V2Fx của atlas ghi
// vào lưới chung của sân (FxStage.v2With) nên không thêm draw call. Chưa nạp xong thì hàm trả null, hiệu ứng dùng mảnh chung
// của atlas v2 thay.
// Ảnh: art/vfx/p51/<heroId>/sheet_*.png, đóng bằng build.py cùng thư mục thành
// public/vfx/p51/<heroId>/atlas.webp + atlas.json.
import type { FxStage } from '../../FxStage';
import type { V2Fx } from '../../material/V2Fx';
import type { V2Rect, V2Tex } from '../../material/tex';
import { atlasPack } from '../../packs';
import type { V2Atlas } from '../../packs';
import { registerRamp } from '../../material/ramps';

// Dải màu dùng chung giữa các tướng (đăng ký ở đây để thứ tự nạp module không làm lệch chỉ số dải). Mốc 0 đen, hạ
// bão hòa: cá chép gạch cam xỉn, nước xám lam, giấy sổ ngà, mực son trầm.
registerRamp('p51_ca', [[0, 0x000000], [0.2, 0x2a0e06], [0.45, 0x8a3c1e], [0.7, 0xc87a4c], [0.88, 0xe8c4a0], [1, 0xfaf0e2]]);
registerRamp('p51_nuoc', [[0, 0x000000], [0.2, 0x0e1c22], [0.45, 0x3c6470], [0.7, 0x86aab0], [0.88, 0xc8dcdc], [1, 0xf4faf8]]);
registerRamp('p51_so', [[0, 0x000000], [0.2, 0x221a10], [0.45, 0x6e5a3c], [0.7, 0xb8a27a], [0.88, 0xe2d6b8], [1, 0xfaf6ea]]);
registerRamp('p51_son', [[0, 0x000000], [0.2, 0x2a0806], [0.45, 0x80281c], [0.7, 0xb85a42], [0.88, 0xdca88e], [1, 0xf8e8de]]);

export interface HeroAtlas {
  /** V2Fx của atlas trên sân này (tạo lười), null khi v2 tắt hoặc atlas chưa về. */
  fx(stage: FxStage): V2Fx | null;
  /** Khung theo tên (để đổi khung chuỗi lật), undefined khi chưa nạp. */
  frame(name: string): V2Rect | undefined;
  /** Bắt đầu nạp (gọi sớm được). */
  preload(): void;
}

export function heroAtlas(heroId: string, cap = 160): HeroAtlas {
  // Gói nạp theo trận (vfx/packs.ts, chủ là chính tướng này trong packOwners.ts); fx() cũng tự xin lần gọi đầu.
  let atlas: V2Atlas | null = null;
  const pack = atlasPack(`/vfx/p51/${heroId}/atlas`, a => { atlas = a; });
  const perStage = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();

  function preload() { void pack.ensure(); }

  function fx(stage: FxStage): V2Fx | null {
    preload();
    const base = stage.v2;
    if (!base || !atlas) return null;
    let s = perStage.get(stage);
    if (!s) {
      const tex = { main: atlas.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: atlas.frames, meta: {} } as unknown as V2Tex;
      s = { fx: stage.v2With(tex, cap), run: false };
      perStage.set(stage, s);
    }
    const st = s;
    if (!st.run) {
      st.run = true;
      stage.addUpdater(dt => { st.fx.update(dt); return st.fx.count > 0; }, () => { st.run = false; st.fx.clear(); });
    }
    return st.fx;
  }

  return { fx, preload, frame: name => atlas?.frames[name] };
}
