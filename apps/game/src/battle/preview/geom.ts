// Hình học của sân xem trước: khung nhìn cắt từ sân logic 720x1280 và tâm ô theo FIELD của sim. Thuần, không Pixi,
// để màn Xếp trận và test dùng mà không kéo renderer.
import { FIELD } from '@nxt/sim';
import type { PreviewSide } from './types';

/** Khung logic được vẽ vào host: từ hàng sau của địch tới hàng sau của ta, chừa lề. */
export const PREVIEW_TOP = 230;
export const PREVIEW_BOTTOM = 1110;
/** Bán kính bắt ô (pixel logic) của pickCell. */
export const PREVIEW_PICK_R = 95;

/** Tỉ lệ và gốc của khung nhìn theo cỡ host (CSS px): vừa khít chiều nào hẹp hơn, căn giữa chiều kia. Host có data-preview-top
 *  thì khung bắt đầu từ mép đó (Giải Cân Não chừa chỗ cho đầu hàng sau của địch). */
export function previewScale(host: HTMLElement): { s: number; ox: number; oy: number } {
  const w = host.clientWidth || 390;
  const h = host.clientHeight || 440;
  const top = Number(host.dataset?.['previewTop']) || PREVIEW_TOP;
  const s = Math.min(w / FIELD.w, h / (PREVIEW_BOTTOM - top));
  return { s, ox: (w - FIELD.w * s) / 2, oy: (h - (PREVIEW_BOTTOM - top) * s) / 2 - top * s };
}

export function logicalCellCenter(cell: number, side: PreviewSide): { x: number; y: number } {
  const row = Math.min(2, Math.max(0, Math.floor(cell / 3))) as 0 | 1 | 2;
  const col = (cell % 3) as 0 | 1 | 2;
  return { x: FIELD.cols[col], y: FIELD.rows[side === 'ally' ? 0 : 1][row] };
}
