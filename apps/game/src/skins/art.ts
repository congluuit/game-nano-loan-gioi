// Trang phục ở client. Art của skin dùng chính id skin làm khóa ở mọi manifest có sẵn như một tướng riêng:
//   - rig: public/rigs/<skinId>/ (rig.json, atlas.json, atlas.webp), khóa trong rigs/manifest.json; cùng tên xương với rig gốc nên
//     động tác của tướng (anims theo heroId) chạy nguyên.
//   - tranh ngầu: public/ui/splash/<skinId>.webp, khóa trong ui/splash/manifest.json; ảnh động tùy chọn ui/splash/idle/<skinId>*.
//   - ảnh nhỏ: public/ui/avatars/<skinId>.webp, public/ui/card-thumbs/<skinId>.webp (khóa trong manifest của từng thư mục).
//   - ảnh thẻ Phòng Thay Đồ và icon vật phẩm: public/ui/skins/<skinId>.webp (dọc 3:4, có viền).
// Vì vậy chỗ nào đang vẽ theo heroId chỉ cần đổi khóa art sang skinArtId(heroId, skin); dữ liệu (tên, chiêu, phe) vẫn theo heroId.
// Chưa có art của skin (manifest thiếu) thì các thành phần tự rơi về art gốc của tướng (ui-skin giữ luật này).
import { skinDef } from '@nxt/data';
import { assetUrl } from '../assets/url';

/** Khóa art: id skin khi đang mặc, không thì heroId. */
export const skinArtId = (heroId: string, skin?: string | null): string => (skin && skinDef(skin)?.heroId === heroId ? skin : heroId);

/** Ảnh thẻ Phòng Thay Đồ (cũng là icon vật phẩm skin_<id>). */
export const skinCardUrl = (skinId: string): string => assetUrl(`/ui/skins/${skinId}.webp`);

/** Dải 4 màu thay màu VFX tuyệt kỹ và Chiêu Thiên Mệnh khi mặc skin; không mặc thì undefined (màu gốc). */
export function skinUltRamp(skin?: string | null): readonly [string, string, string, string] | undefined {
  return skin ? skinDef(skin)?.ultRamp : undefined;
}
