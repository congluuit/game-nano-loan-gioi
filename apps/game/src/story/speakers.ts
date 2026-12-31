// Người nói trong kịch bản. Tướng lấy tên, màu phe từ packages/data; nhân vật phụ khai báo ở đây.
import { content } from '@nxt/data';
import type { SpeakerId } from './types';

export interface Speaker {
  id: SpeakerId;
  name: string;
  color: string;
  /** Rig để cắt chân dung từ atlas (public/rigs/<rig>/atlas.json, khung "head"); chưa có trong manifest thì hiện chữ. */
  rig?: string;
  /** Chân dung vẽ riêng public/ui/avatars/<avatar>.webp, ưu tiên hơn rig. Dùng cho nhân vật phụ không có rig. */
  avatar?: string;
  /** Chữ hiện trong khung chân dung khi chưa có art. */
  initials: string;
  /** Giọng máy: chữ đơn cách, không chân dung người. */
  robot?: boolean;
  /** Phe phản diện: khung viền đỏ, đứng bên phải. */
  villain?: boolean;
}

const EXTRA: Record<string, Omit<Speaker, 'id'>> = {
  tts: { name: 'Thực Tập Sinh', color: '#5fae9c', avatar: 'tts', initials: 'TTS' },
  he_thong: { name: 'Hệ Thống', color: '#a39a86', initials: 'HT', robot: true },
  chot_rut: { name: 'Chốt Rút', color: '#c4452f', avatar: 'chot_rut', initials: 'CR', villain: true },
  dem_nguoi: { name: 'Thằng Đếm Người', color: '#c4452f', avatar: 'thang_dem_nguoi', initials: 'ĐN', villain: true },
  xe_keo: { name: 'Xe Kéo Ngược', color: '#c4452f', avatar: 'xe_keo_nguoc', initials: 'XK', villain: true },
  // Boss chương mượn thân tướng có sẵn nhưng mang tên riêng (khớp CHAPTERS ở packages/data/src/stages.ts).
  boss_lu_bo: { name: 'Lữ Bố Mập', color: '#c8553a', rig: 'lu_bo', initials: 'LB', villain: true },
  boss_giat_lag: { name: 'Yêu Quái Giật Lag', color: '#d4a23a', rig: 'ton_ngo_khong', initials: 'GL', villain: true },
  boss_vo_tong: { name: 'Võ Tòng Say Xỉn', color: '#c98a3e', rig: 'vo_tong', initials: 'VT', villain: true },
  boss_nqt: { name: 'Ngụy Quân Tử Minh Chủ', color: '#7d8fb5', rig: 'nguy_quan_tu', initials: 'NQT', villain: true },
  boss_cuoi: { name: 'Cuội Cấp Độ Boss', color: '#8fae6a', rig: 'chu_cuoi', initials: 'CC', villain: true },
  // Boss chương 6 đến 10 là quái trong monsters.json (chapters.json): chưa có rig nên dùng chân dung vẽ riêng của quái.
  // Chương 8 và 9 dùng thẳng dem_nguoi, xe_keo vì tên boss trùng tên quái.
  boss_chan_tinh: { name: 'Chằn Tinh Kiểm Duyệt', color: '#7d5f99', avatar: 'chan_tinh', initials: 'CT', villain: true },
  boss_ho: { name: 'Hổ Đại Sứ Thương Hiệu', color: '#c27a2a', avatar: 'ho_canh_duong_cuong', initials: 'HỔ', villain: true },
  boss_chot_rut: { name: 'Chốt Rút Chủ Tịch', color: '#b8506a', avatar: 'chot_rut', initials: 'CR', villain: true },
  // Lý Thông: là tướng gacha R, nhưng trong cảnh truyện (chương 6) vẫn là phản diện nên giữ mục riêng ở đây (EXTRA thắng heroes).
  ly_thong: { name: 'Lý Thông', color: '#c9a86a', rig: 'ly_thong', avatar: 'ly_thong', initials: 'LT', villain: true },
  tong_giang: { name: 'Tống Giang', color: '#5d9a5f', avatar: 'tong_giang', initials: 'TG' },
  thuy_tinh: { name: 'Thủy Tinh', color: '#5a87b5', avatar: 'thuy_tinh', initials: 'TT', villain: true },
  // Mùa 2: boss chương 11, 13, 14 là tướng bị Bản Cập Nhật 2 dắt mũi, đứng khung phản diện, mượn rig tướng gốc.
  // Bảng tên ngắn theo nhân vật cho khỏi tràn biển tên; tên boss đầy đủ (chapters.json) hiện ở thanh máu trận.
  // Chương 12 dùng thẳng thuy_tinh. Thân Công Báo là tướng gacha, cảnh chương 14 vẫn dùng mục phản diện này.
  boss_nhi_lang: { name: 'Nhị Lang Thần', color: '#d4a23a', rig: 'nhi_lang_than', initials: 'NL', villain: true },
  boss_nguu_ma: { name: 'Ngưu Ma Vương', color: '#c8553a', rig: 'nguu_ma_vuong', initials: 'NM', villain: true },
  boss_than_cong_bao: { name: 'Thân Công Báo', color: '#8a3a3a', rig: 'than_cong_bao', initials: 'CB', villain: true },
  // Quái của mùa 2 trong monsters.json: chưa có art thì chân dung hiện chữ (rig chưa vào manifest) vẽ.
  ban_cap_nhat_2: { name: 'Bản Cập Nhật 2', color: '#6f9fb0', rig: 'ban_cap_nhat_2', initials: 'BCN', villain: true },
  nien_thu: { name: 'Niên Thú', color: '#b8503a', rig: 'nien_thu', initials: 'NT', villain: true },
  ong_gia_tuyet_nhai: { name: 'Ông Già Tuyết Hàng Nhái', color: '#b8506a', rig: 'ong_gia_tuyet_nhai', initials: 'GT', villain: true },
  thien_binh_tang_ca: { name: 'Thiên Binh Tăng Ca', color: '#8f8a7a', rig: 'thien_binh_tang_ca', initials: 'TB', villain: true },
  thien_tuong_cham_cong: { name: 'Thiên Tướng Chấm Công', color: '#8f8a7a', rig: 'thien_tuong_cham_cong', initials: 'TC', villain: true },
  thong_bao_cap_nhat: { name: 'Thông Báo Cập Nhật', color: '#6f9fb0', rig: 'thong_bao_cap_nhat', initials: 'TB', villain: true }
};

function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return words.slice(-2).map(w => w[0]!.toUpperCase()).join('');
}

const cache = new Map<SpeakerId, Speaker>();

/** Màu phe bản trầm cho khung hội thoại (token); factions.json giữ màu neon cho VFX trận. Phải là mã hex vì nơi dùng nối thêm độ đục. */
const FACTION_UI: Record<string, string> = { tamquoc: '#c8553a', giangho: '#5a87b5', luongson: '#5d9a5f', thanma: '#d4a23a', datviet: '#b65a96' };

export function speaker(id: SpeakerId): Speaker {
  const hit = cache.get(id);
  if (hit) return hit;
  let s: Speaker;
  const extra = EXTRA[id];
  const hero = content.heroes[id];
  if (extra) s = { id, ...extra };
  else if (hero) {
    s = {
      id,
      name: hero.name,
      color: FACTION_UI[hero.faction] ?? content.factions[hero.faction]?.color ?? hero.tint,
      rig: id,
      initials: initialsOf(hero.name)
    };
  } else s = { id, name: id, color: '#c8b896', initials: initialsOf(id) };
  cache.set(id, s);
  return s;
}

/** Kiểm tra trong test và trang thử: mọi id người nói trong kịch bản phải tồn tại. */
export function isKnownSpeaker(id: SpeakerId): boolean {
  return id in EXTRA || id in content.heroes;
}
