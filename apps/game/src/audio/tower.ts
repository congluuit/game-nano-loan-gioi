// Tiếng Tháp Thiên Thư và Thử Thách Trận Pháp (làm ở). TowerFx.tsx gọi towerSfx khi
// hiệu ứng lên tầng chiếu, Puzzle.tsx gọi puzzleSfx. Âm sinh bằng code (recipes.ts, nhóm tw_*, pz_*).
// towerFloorPlan, puzzleOutcome là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playPlan } from './shop';
import type { SfxStep } from './shop';

const semis = (n: number) => Math.pow(2, n / 12);

/** Lên tầng thường: mỗi tầng cao hơn tầng trước một nửa cung, về gốc sau mỗi tầng mốc (tầng 1 và 11 cùng cao độ). */
export function floorRate(floor: number, every = 10) {
  const f = Math.max(1, Math.floor(floor) || 1);
  return semis((f - 1) % Math.max(2, every));
}

/**
 * Chuỗi tiếng cho hiệu ứng lên tầng (components/TowerFx.tsx). Tầng mốc khớp nhịp hình: rương chạm đất lúc
 * 0,5 giây (âm tw_chest_land có 0,3 giây gió rơi trước cú nện nên hẹn ở 0,2), bật mở lúc 0,9 giây. Giảm chuyển động thì
 * không có rương rơi: tầng mốc chỉ còn tiếng mở rương ngay.
 */
export function towerFloorPlan(floor: number, milestone: boolean, reduced = false): SfxStep[] {
  if (!milestone) return [{ id: 'tw_floor', rate: floorRate(floor), at: 0 }];
  if (reduced) return [{ id: 'tw_chest_open', rate: 1, at: 0 }];
  return [{ id: 'tw_chest_land', rate: 1, at: 0.2 }, { id: 'tw_chest_open', rate: 1, at: 0.88 }];
}

export const towerSfx = {
  /**
   * Hiệu ứng lên tầng bắt đầu chiếu. Trả hàm hủy tiếng chưa kêu (gọi khi hiệu ứng gỡ, ví dụ người chơi chạm bỏ qua trước lúc
   * rương mở).
   */
  floor(floor: number, milestone: boolean, reduced = false): () => void {
    if (milestone) audio.duckMusic(-4, reduced ? 0.8 : 1.6);
    return playPlan(towerFloorPlan(floor, milestone, reduced));
  }
};

/** Trạng thái câu đố hôm nay mà màn Câu đố thấy. */
export interface PuzzleSeen { id: string; attempts: number; solved: boolean }

/**
 * So trạng thái lúc nộp (prev) với lúc quay lại màn (cur): vừa giải được thì 'solved', đã thử thêm mà chưa giải thì 'fail',
 * khác câu hoặc chưa đổi gì (chưa đánh xong, rời trận giữa chừng) thì null.
 */
export function puzzleOutcome(prev: PuzzleSeen | null, cur: PuzzleSeen): 'solved' | 'fail' | null {
  if (!prev || prev.id !== cur.id) return null;
  if (!prev.solved && cur.solved) return 'solved';
  if (cur.attempts > prev.attempts && !cur.solved) return 'fail';
  return null;
}

/** Trạng thái lúc bấm Thử, chờ màn Câu đố mở lại để báo kết quả. */
let pending: PuzzleSeen | null = null;

export const puzzleSfx = {
  /** Bấm Thử (nộp cách xếp). Ghi trạng thái hiện tại để khi quay về màn biết vừa giải được hay chưa. */
  submit(seen: PuzzleSeen): void {
    pending = { ...seen };
    audio.play('pz_submit');
  },
  /**
   * Màn Câu đố hiện với trạng thái này (gọi trong effect mỗi khi đổi). Nếu vừa quay về từ trận đã nộp: giải được thì đóng
   * dấu, chưa thì "hừm" nhỏ; rồi quên lần nộp đó.
   */
  seen(cur: PuzzleSeen): void {
    const out = puzzleOutcome(pending, cur);
    if (!pending || pending.id !== cur.id || out) pending = null;
    if (out === 'solved') audio.play('pz_solved');
    else if (out === 'fail') audio.play('pz_fail');
  }
};
