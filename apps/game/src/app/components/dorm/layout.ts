// Chỗ đứng của trạm và ô nội thất, theo bề ngang dải sân (x) và chiều cao cảnh (foot là chân đồ, top là mép trên tranh).
// Ô sân nằm ở bốn khoảng giữa các trạm nên không che trạm, biển tên hay người đang làm; tranh treo trên hai vách giữa sân.
import type { DormStationId } from '@nxt/data';

export const STATION_X: Record<DormStationId, number> = { bep: 0.16, vuon: 0.5, san: 0.84 };
/** Tâm hai tấm vách. */
export const WALL_X = [0.33, 0.67] as const;

const BACK = 0.775, FRONT = 0.905;
export const YARD_SLOTS: Record<string, { x: number; foot: number }> = {
  s1: { x: 0.385, foot: BACK }, s2: { x: 0.615, foot: BACK }, s3: { x: 0.33, foot: BACK }, s4: { x: 0.67, foot: BACK },
  s5: { x: 0.385, foot: FRONT }, s6: { x: 0.615, foot: FRONT }, s7: { x: 0.275, foot: BACK }, s8: { x: 0.725, foot: BACK },
  s9: { x: 0.33, foot: FRONT }, s10: { x: 0.67, foot: FRONT }, s11: { x: 0.037, foot: BACK }, s12: { x: 0.963, foot: BACK }
};
/** Đồ cao: cỡ so với một ô sân (tướng cao chừng 1,5 ô). Món không có ở đây vừa đúng một ô. */
export const YARD_SIZE: Record<string, number> = {
  nt_tu_lanh: 1.65, nt_tra_da: 1.5, nt_loa_phuong: 1.6, nt_su_tu_da: 1.45, nt_may_photo: 1.4, nt_chau_quat: 1.25, nt_quat_may: 1.25, nt_long_lo_to: 1.2
};
export const WALL_SLOTS: Record<string, { x: number }> = {
  t1: { x: 0.385 }, t2: { x: 0.615 }, t3: { x: 0.33 }, t4: { x: 0.67 }, t5: { x: 0.275 }, t6: { x: 0.725 }
};
