// Mốc thời gian và bố cục của "Tuyệt đối điện ảnh". Thuần, không Pixi, để test và để
// để âm thanh khớp tiếng nện dấu (FLAWLESS.hitAt).
import type { Rect } from '../../director/types';

/** Mốc theo giây thật tính từ lúc gọi playFlawless. */
export const FLAWLESS = {
  /** Lớp mực mờ phủ khung (để chữ đọc được trên nền sáng lẫn tối). */
  veilIn: 0.25,
  veilAlpha: 0.38,
  /** Nét bút lông quệt từ trái sang. */
  strokeAt: 0.06,
  strokeDur: 0.24,
  /** Bốn chữ bật lần lượt. */
  wordsAt: 0.24,
  wordGap: 0.09,
  wordDur: 0.2,
  /** Dấu son rơi từ to xuống, chạm giấy ở hitAt (rung, hạt mực văng). */
  stampAt: 0.6,
  hitAt: 0.84,
  shake: 0.26,
  /** Giữ hình tới holdTo rồi mờ dần fadeDur. */
  holdTo: 1.95,
  fadeDur: 0.38
} as const;

/** Tổng thời gian hiệu ứng (giây), dưới 2,5. */
export const FLAWLESS_SECONDS = FLAWLESS.holdTo + FLAWLESS.fadeDur;

export const FLAWLESS_WORDS = ['Tuyệt', 'đối', 'điện', 'ảnh'] as const;

export interface FlawlessLayout {
  /** Đơn vị cỡ: 1 ở khung rộng 390 px. */
  u: number;
  /** Tâm cụm chữ. */
  cx: number;
  cy: number;
  /** Cỡ chữ (px màn hình). */
  font: number;
  /** Hai dòng chữ: tâm dòng, và nét bút lông lót dưới dòng (mép trái, tâm dọc, dài, cao). */
  lines: [FlawlessLine, FlawlessLine];
  /** Dấu son: tâm, cạnh, góc nghiêng lúc đóng (radian). */
  seal: { x: number; y: number; size: number; rot: number };
}

export interface FlawlessLine {
  x: number;
  y: number;
  stroke: { x: number; y: number; w: number; h: number };
}

/**
 * Bố cục trong khung 9:16 (px màn hình). Cụm chữ ở 40% chiều cao khung (trên caption cuối trận của Theater ở đáy khung),
 * hai dòng lệch nhau như chữ viết tay, mỗi dòng một nét bút lông lót, dấu son dưới đuôi nét dòng hai (không che chữ).
 */
export function flawlessLayout(frame: Rect): FlawlessLayout {
  const u = Math.min(frame.w / 390, frame.h / 693);
  const cx = frame.x + frame.w / 2;
  const cy = frame.y + frame.h * 0.4;
  const font = 52 * u;
  const sw = Math.min(frame.w * 0.84, 330 * u);
  const sh = 82 * u;
  const line = (x: number, y: number): FlawlessLine => ({ x, y, stroke: { x: x - sw / 2, y: y + 4 * u, w: sw, h: sh } });
  const lines: FlawlessLayout['lines'] = [line(cx - 20 * u, cy - 40 * u), line(cx + 20 * u, cy + 40 * u)];
  const size = 72 * u;
  const seal = { x: cx + 128 * u, y: cy + 106 * u, size, rot: -0.14 };
  return { u, cx, cy, font, lines, seal };
}

/** Tiến độ 0 đến 1 của đoạn [a, a + d] tại t. */
export function span(t: number, a: number, d: number): number {
  return d <= 0 ? (t >= a ? 1 : 0) : Math.max(0, Math.min(1, (t - a) / d));
}

export const easeOutCubic = (k: number) => 1 - (1 - k) ** 3;
export const easeInCubic = (k: number) => k * k * k;
/** Vượt nhẹ rồi về (bật chữ). */
export const easeOutBack = (k: number) => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
