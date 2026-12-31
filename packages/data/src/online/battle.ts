// Trận do server xác thực.
import data from './battle.json';

export interface OnlineBattleData {
  /** Phiên trận sống bao lâu sau start_battle (mili giây). Quá hạn thì submit_battle bị từ chối. */
  sessionMs: number;
  /** Số lệnh tung tay tối đa trong một lần nộp (chặn thân lệnh phình to). */
  maxInputs: number;
  /** Sai số cho phép khi so duration (giây) giữa client và sim chạy lại. */
  durationEps: number;
  /** Sai số cho phép khi so từng số của score (máu Cổng, sóng, sát thương boss): client có thể làm tròn trước khi gửi. */
  scoreEps: number;
}

export const onlineBattle: OnlineBattleData = data;
