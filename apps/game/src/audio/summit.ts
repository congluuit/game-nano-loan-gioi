// Tiếng Giải Đỉnh Cao. Màn Giải Đỉnh Cao (screens/Summit.tsx, components/summit/**) gọi:
//   summitSfx.fanfare()          mở chung kết (Chủ Nhật 20:00) hay lúc bấm xem trận chung kết: trống chầu dồn, kèn bầu, chiêng
//   summitSfx.stage(stage)       lên vòng mới (huy hiệu vòng hiện ra): dấu son và khánh, vòng càng sâu nốt càng cao
//   summitSfx.bet()              đặt dự đoán thành công: xu rơi vào ống tre
//   summitSfx.predict(results)   công bố kết quả dự đoán: mỗi phần tử true là đoán trúng, false là đoán trật, kêu nối nhau
//   summitSfx.predictWin()       một lần đoán trúng
//   summitSfx.predictLose()      một lần đoán trật
//   summitSfx.champion()         công bố nhà vô địch tuần
// Nhạc nền: musicForScreen('summit') trả 'summit' ("Đỉnh Mây Tranh Hùng", music.ts), App.tsx tự đổi khi vào màn.
// Âm sinh bằng code (recipes.ts, nhóm sm_*). stagePlan, predictPlan là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);

/** Các vòng theo thứ tự, khớp SummitStage của packages/data (summit.ts). */
export const SUMMIT_STAGE_ORDER = ['group', 'top32', 'top16', 'quarter', 'semi', 'final', 'champion'] as const;
export type SummitSfxStage = (typeof SUMMIT_STAGE_ORDER)[number];
/** Cao độ sm_stage theo vòng (nửa cung), Rê trưởng ngũ cung đi lên: Rê Mi Fa# La Si Rê Mi. */
export const STAGE_STEPS = [0, 2, 4, 7, 9, 12, 14] as const;
/** Khoảng cách giữa hai kết quả dự đoán (giây). */
export const PREDICT_GAP = 0.42;
/** Tối đa bao nhiêu kết quả dự đoán kêu liền (nhiều hơn thì gộp: đủ một tiếng trúng nếu có trúng, một tiếng trật nếu có trật). */
export const PREDICT_MAX = 4;

/** Lên vòng: một tiếng sm_stage cao dần theo vòng; vòng lạ thì như vòng bảng. Bán kết trở lên to hơn chút. */
export function stagePlan(stage: string, at = 0): BossStep[] {
  const i = Math.max(0, SUMMIT_STAGE_ORDER.indexOf(stage as SummitSfxStage));
  return [{ id: 'sm_stage', rate: semis(STAGE_STEPS[i]!), at, gain: i >= 4 ? 1.2 : 1 }];
}

/**
 * Kết quả dự đoán theo thứ tự, mỗi cái cách nhau PREDICT_GAP. Quá PREDICT_MAX thì gộp còn tối đa hai tiếng: trật trước, trúng
 * sau (kết thúc bằng tiếng vui nếu có trúng). Danh sách rỗng thì im.
 */
export function predictPlan(results: readonly boolean[], delay = 0): BossStep[] {
  const list = results.length > PREDICT_MAX
    ? [...(results.includes(false) ? [false] : []), ...(results.includes(true) ? [true] : [])]
    : results;
  return list.map((won, i) => ({ id: won ? 'sm_predict_win' : 'sm_predict_lose', rate: 1, at: delay + i * PREDICT_GAP }));
}

export const summitSfx = {
  /** Kèn mở chung kết. Hạ nhạc 8 dB 3 giây. */
  fanfare(): void {
    audio.duckMusic(-8, 3);
    audio.play('sm_fanfare');
  },
  /** Lên vòng mới (group, top32, top16, quarter, semi, final, champion). */
  stage(stage: SummitSfxStage | string): () => void { return playBoss(stagePlan(stage)); },
  /** Đặt dự đoán thành công. */
  bet(): void { audio.play('sm_bet'); },
  /** Công bố kết quả nhiều dự đoán (true trúng, false trật). Trả hàm hủy các tiếng chưa kêu. */
  predict(results: readonly boolean[], delay = 0): () => void {
    if (results.length) audio.duckMusic(-4, 0.8 + Math.min(results.length, 2) * PREDICT_GAP);
    return playBoss(predictPlan(results, delay));
  },
  /** Một lần đoán trúng. */
  predictWin(): void {
    audio.duckMusic(-4, 1.2);
    audio.play('sm_predict_win');
  },
  /** Một lần đoán trật. */
  predictLose(): void { audio.play('sm_predict_lose'); },
  /** Công bố nhà vô địch tuần. Hạ nhạc 10 dB 4 giây. */
  champion(): void {
    audio.duckMusic(-10, 4);
    audio.play('sm_champion');
  }
};
