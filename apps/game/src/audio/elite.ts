// Tiếng phó bản tinh anh. Tab Tinh Anh (screens/Elite.tsx, components/EliteStage.tsx) và màn kết quả
// trận Tinh Anh (components/BattleResult.tsx) gọi các hàm này. Âm sinh bằng code (recipes.ts, nhóm el_*).
// starPlan, eliteSweepPlan là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playPlan, sweepPlan } from './shop';
import type { SfxStep } from './shop';

const semis = (n: number) => Math.pow(2, n / 12);

/** Cao độ sao đạt theo thứ tự: Rê, Fa thăng, La (hợp âm Rê trưởng đi lên). */
const STAR_STEPS = [0, 4, 7];

/** Chuỗi tiếng sao thứ n (1 đến 3). Sao đạt cao dần theo n, sao thứ ba đạt thêm lớp lấp lánh; sao không đạt là tiếng tắt nhẹ. */
export function starPlan(n: number, lit = true): SfxStep[] {
  const k = Math.min(3, Math.max(1, Math.floor(n) || 1)) - 1;
  if (!lit) return [{ id: 'el_star_off', rate: semis(-k), at: 0 }];
  const out: SfxStep[] = [{ id: 'el_star', rate: semis(STAR_STEPS[k]!), at: 0 }];
  if (k === 2) out.push({ id: 'el_star_full', rate: 1, at: 0.08 });
  return out;
}

/** Càn quét Tinh Anh count lượt: cùng nhịp với phó bản thường (tối đa SWEEP_MAX_TICKS nhịp), tiếng kiếm thay tiếng xu. */
export function eliteSweepPlan(count = 1): SfxStep[] {
  return sweepPlan(count, 'el_sweep', 'el_sweep_end');
}

export const eliteSfx = {
  /** Sao thứ n (1 đến 3) hiện ra ở màn kết quả, gọi lần lượt từng sao; lit false là sao không đạt (xám). */
  star(n: number, lit = true): void {
    playPlan(starPlan(n, lit));
  },
  /** Nhận rương sao chương. */
  chest(): void {
    audio.play('el_chest');
    audio.duckMusic(-3, 0.7);
  },
  /** Càn quét count lượt xong. Gọi một lần cho cả lô. */
  sweep(count = 1): void {
    playPlan(eliteSweepPlan(count));
  },
  /** Bảng luật biến đổi hiện lên (mở ải, đầu trận). */
  rule(): void {
    audio.play('el_rule');
  },
  /** Vào trận Tinh Anh (nút Đánh). Nút nên đặt data-sfx="none". */
  enter(): void {
    audio.play('el_enter');
  }
};
