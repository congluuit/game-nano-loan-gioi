// Giá quy đổi ra kim cương và điểm một tuần chơi đều không nạp, dùng chung cho events-balance.test.ts và
// holidays-balance.test.ts (trước đây mỗi test giữ một bản riêng).
import { chests, items } from '../src';
import type { Reward } from '../src';

/**
 * Giá quy đổi ra kim cương: phù Thiên Thư 300 (giá quay), phù Phe 360, phù Thường 80 (Chợ Đen 3 phù 240), 375 vàng 1 kim cương
 * (Tạp Hóa 30.000 vàng 80 kim cương); vật liệu theo giá vàng ở Tạp Hóa; xu sự kiện 1 (giá cửa hàng sự kiện đặt theo kim cương);
 * Ấn Thiên Mệnh 60 (Đổi Thưởng Tuần 30 xu tuần, xu tuần cỡ 2 kim cương).
 * Mảnh vạn năng SR 40 (Chợ Đen 5 mảnh 200), Danh Vọng 1 và Vảy Boss 300/350, Trang Thiên Thư 300/400 (5 mảnh SSR ở các
 * cửa hàng đó), Gạch Cổng 1, vé Đấu Trường 20 (không bán bằng kim cương, ước theo Danh Vọng một trận), Trứng Linh Thú 150 (giá ấp
 * bằng kim cương), Linh Thực 60 cho 10.000 vàng, kinh nghiệm 0,005 (Tạp Hóa 10.000 cho 60, Chợ Đen 50.000 cho 200), mảnh tướng riêng
 * theo bậc (SSR 60, SR 40, R 20; tính cao để trần giá trị chặt).
 */
export const GEM: Record<string, number> = {
  kimcuong: 1, vang: 1 / 375, phu_thienthu: 300, phu_phe: 360, phu_thuong: 80, xu_sukien: 1,
  da_cuonghoa: 1000 / 375, bui_tinhluyen: 400 / 375, da_dotpha: 4000 / 375, manh_ssr: 60, an_thienmenh: 60,
  manh_sr: 40, xu_dautruong: 1, xu_thuthanh: 1, xu_thap: 300 / 400, xu_boss: 300 / 350, ve_dautruong: 20,
  trung_linhthu: 150, linh_thuc: 10000 / 375 / 60, kinhnghiem: 0.005
};

const SHARD_BY_RARITY: Record<number, number> = { 4: 60, 3: 40, 2: 20 };

/**
 * Giá một đơn vị item (mảnh tướng riêng theo bậc); không có giá là NaN để test lộ ra. Rương chỉ có phần cố định (quà lễ
 * qua_<lễ>) tính bằng tổng giá phần cố định; rương có bảng quay chưa tính (NaN).
 */
export function gemOf(item: string): number {
  if (GEM[item] !== undefined) return GEM[item]!;
  const it = items[item];
  if (it?.type === 'shard' && it.hero) return SHARD_BY_RARITY[it.rarity] ?? NaN;
  const c = it?.type === 'chest' ? chests[item] : undefined;
  if (c && !c.pool?.length && c.fixed?.length) return c.fixed.reduce((s, x) => s + x.qty * gemOf(x.item), 0);
  return NaN;
}

/** Giá trị Reward theo kim cương; skip là item không tính (xu lễ tính riêng). */
export const value = (r: Reward, skip?: string): number => r.filter(x => x.item !== skip).reduce((s, x) => s + x.qty * gemOf(x.item), 0);

/**
 * Điểm một tuần chơi đều không nạp (ước): Tuần Rương 42 lượt phó bản, Chợ Đen 30 lượt mua, Chiêu Mộ 30 lượt quay, Trận Pháp 7 câu
 * đố, 5 tầng tháp, 20 trận thắng. Đấu Trường 35 trận (5 vé một ngày) và 14 lượt Giữ Cổng; Leo Tháp 5 tầng, 14 lượt Săn
 * Boss, 21 lượt Tinh Anh; Linh Thú 7 trứng miễn phí và 15 cấp thú; Giang Hồ 45 nhiệm vụ, 21 lượt công tác, 7 mini game.
 */
export const FREE_POINTS: Record<string, number> = {
  tuan_ruong: 42 * 20,
  tuan_cho_den: 30 * 10,
  tuan_chieu_mo: 30,
  tuan_tran_phap: 7 * 30 + 5 * 10 + 20 * 2,
  tuan_dau_truong: 35 * 5 + 14 * 10,
  tuan_leo_thap: 5 * 15 + 14 * 10 + 21 * 5,
  tuan_linh_thu: 7 * 10 + 15 * 6,
  tuan_giang_ho: 45 * 3 + 21 * 5 + 7 * 5
};
