// Người xem của một trận (xem lại trận Giải Đỉnh Cao, components/summit/ReplayBattle.tsx): một trong hai bên (0 trái, 1 phải)
// hay trung lập (null, xem trận người khác). Phần thuần để màn kết quả (BattleResult), chữ dập cuối trận (BattleView) và Rạp
// (director/Theater.ts) cùng chấm thắng thua theo một cách: người xem là một bên thì chấm theo bên đó, trung lập thì không
// chấm cho ai, chỉ nói bên nào thắng.
import type { StampKind } from './stage/Stamp';

/** 0 trái, 1 phải, null trung lập. */
export type ViewerSide = 0 | 1 | null;

/** Phía của người xem trong một ván: me là hạt giống (hay id bất kỳ) của người xem, left, right là hai bên của ván. */
export function viewerSideOf(left: number, right: number, me: number | null | undefined): ViewerSide {
  if (me === null || me === undefined || me < 0) return null;
  return me === left ? 0 : me === right ? 1 : null;
}

export interface ResultView {
  /** Bên màn kết quả lấy làm "phe ta" (chỉ số, tướng chạy, MVP). Trung lập thì là bên thắng. */
  side: 0 | 1;
  neutral: boolean;
  /** Người xem thắng (trung lập luôn true để màn mở theo bố cục bên thắng: tranh MVP, đội chạy). */
  won: boolean;
  /** Tiêu đề thay "Chiến Thắng", "Thất Bại" khi trung lập: "<tên> thắng". */
  title?: string;
  /** Tên bên thắng khi trung lập (màn kết quả tách tên và chữ "thắng" thành hai dòng). */
  name?: string;
}

/** Tên bên thắng để hiện: tên người chơi, thiếu thì gọi theo phía. */
export function winnerName(winner: 0 | 1, names?: readonly [string, string]): string {
  return names?.[winner]?.trim() || (winner === 0 ? 'Bên trái' : 'Bên phải');
}

/** Tiêu đề trung lập: tên bên thắng và chữ "thắng". */
export function neutralTitle(winner: 0 | 1, names?: readonly [string, string]): string {
  return `${winnerName(winner, names)} thắng`;
}

/** Cách màn kết quả hiện một trận có bên thắng winner cho người xem viewer. */
export function resultView(winner: 0 | 1, viewer: ViewerSide, names?: readonly [string, string]): ResultView {
  if (viewer === null) return { side: winner, neutral: true, won: true, title: neutralTitle(winner, names), name: winnerName(winner, names) };
  return { side: viewer, neutral: false, won: winner === viewer };
}

/**
 * Chữ dập cuối trận theo người xem: hết giờ (trừ Giữ Cổng ta thắng) là Hết Giờ; người xem là một bên thì Chiến Thắng hay Thất
 * Bại theo bên đó; trung lập thì không dập chữ thắng thua (null).
 */
export function endStampFor(winner: 0 | 1 | null, viewer: ViewerSide, timedOut: boolean, defense = false): StampKind | null {
  if (timedOut && !(defense && winner === 0)) return 'timeout';
  if (viewer === null) return null;
  return winner === viewer ? 'win' : 'lose';
}

/**
 * Kết cục cuối trận của Rạp theo người xem (chọn caption, chiếu "Tuyệt đối điện ảnh"): trung lập thì không thắng không thua,
 * không chiếu; người xem là một bên thì thắng khi bên đó thắng, tuyệt đối khi bên đó không mất tướng (flawlessOf).
 */
export function viewerOutcome(winner: 0 | 1 | null, viewer: ViewerSide, flawlessOf: (side: 0 | 1) => boolean): { neutral: boolean; win: boolean; flawless: boolean } {
  if (viewer === null) return { neutral: true, win: false, flawless: false };
  const win = winner === viewer;
  return { neutral: false, win, flawless: win && flawlessOf(viewer) };
}

/** Tiếng kết trận theo người xem: thắng, thua, hay không kêu (trung lập). */
export function resultSoundFor(winner: 0 | 1 | null, viewer: ViewerSide): 'win' | 'lose' | null {
  if (viewer === null) return null;
  return winner === viewer ? 'win' : 'lose';
}

/** Cỡ chữ (px) dòng tên bên thắng ở màn kết quả trung lập: tên dài thì nhỏ lại cho vừa một dòng trên màn 390, từ 16 tới 30. */
export function titleNameSize(name: string): number {
  return Math.round(Math.max(16, Math.min(30, 560 / Math.max(1, [...name].length))));
}
