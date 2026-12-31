// Thu nhập Đi Công Tác cho script expedition và test/expeditions.test.ts.
// Mô hình một ngày chơi đều: 3 ô (slots) mỗi ô 8 giờ công tác (gửi 2 vòng 4 giờ hay 1 vòng 8 giờ), tức DAY_SLOT_HOURS giờ-ô.
// Đơn trên bảng: mẫu đều nhau, thời lượng theo trọng số durations; thu nhập mỗi giờ-ô là kỳ vọng thưởng của một đơn chia kỳ
// vọng số giờ của một đơn (đơn dài, đơn ngắn tính đúng tỷ lệ thời gian chiếm ô). So với treo máy cùng ải: vàng, kinh nghiệm ra
// "giờ treo máy", vật liệu so với lượng treo máy rơi trong 24 giờ.
import { expeditionData, expeditionReward } from '../src/expeditions';
import type { ExpeditionData } from '../src/expeditions';
import { idleRate } from '../src/idle';
import { stageChapterId, STAGES_PER_CHAPTER } from '../src/stages';

/** Giờ-ô của một ngày chơi đều (3 ô x 8 giờ). */
export const DAY_SLOT_HOURS = 24;
/** Mục tiêu vàng và kinh nghiệm một ngày, tính bằng giờ treo máy cùng ải: không đủ yêu cầu, đủ yêu cầu. */
export const TARGET_IDLE_HOURS = { miss: [2.6, 3.6], met: [3.9, 5.2] } as const;

export interface ExpeditionDay {
  stage: number;
  met: boolean;
  /** Tổng thưởng một ngày (kỳ vọng, chưa làm tròn). */
  items: Record<string, number>;
  /** Vàng, kinh nghiệm quy ra giờ treo máy cùng ải. */
  goldHours: number;
  expHours: number;
}

/** Kỳ vọng thưởng một ngày chơi đều ở ải đã qua stage, mọi đơn đủ (met true) hoặc không đủ yêu cầu. */
export function expeditionDay(stage: number, met: boolean, d: ExpeditionData = expeditionData): ExpeditionDay {
  const wTotal = d.durations.reduce((s, x) => s + x.weight, 0);
  const pm = 1 / d.missions.length;
  let hours = 0;
  const per: Record<string, number> = {};
  for (const x of d.durations) {
    const p = x.weight / wTotal;
    hours += p * x.hours;
    for (const m of d.missions) {
      for (const r of expeditionReward(m, x.hours, stage, met, d)) per[r.item] = (per[r.item] ?? 0) + p * pm * r.qty;
    }
  }
  const k = DAY_SLOT_HOURS / hours;
  const items: Record<string, number> = {};
  for (const [id, q] of Object.entries(per)) items[id] = q * k;
  const rate = idleRate(stage, stageChapterId(stage), STAGES_PER_CHAPTER);
  return { stage, met, items, goldHours: (items['vang'] ?? 0) / (rate.gold * 60), expHours: (items['kinhnghiem'] ?? 0) / (rate.exp * 60) };
}

/** Vật liệu treo máy rơi trong 24 giờ ở ải stage (để so). */
export function idleDayMaterials(stage: number): Record<string, number> {
  const rate = idleRate(stage, stageChapterId(stage), STAGES_PER_CHAPTER);
  return { da_dotpha: rate.breakStones * 1440, da_cuonghoa: rate.stones * 1440 };
}

/** Ải mẫu: ải cuối mỗi chương từ chương mở Đi Công Tác (ải mở cộng thêm cho chương đầu). */
export function sampleStages(open: number, maxStage: number): number[] {
  const out = [open];
  for (let s = Math.ceil(open / STAGES_PER_CHAPTER) * STAGES_PER_CHAPTER; s <= maxStage; s += STAGES_PER_CHAPTER) if (s > open) out.push(s);
  return out;
}
