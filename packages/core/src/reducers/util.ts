// Tiện ích chung cho reducers: dựng ApplyResult gọn, kiểm tra số.
import type { ApplyResult, CommandResult } from '../commands';
import type { PlayerState } from '../state';

export function ok(state: PlayerState, result: CommandResult): ApplyResult {
  return { ok: true, state, result };
}

export function fail(error: string): ApplyResult {
  return { ok: false, error };
}

/** Số nguyên hữu hạn (không nhận NaN, Infinity, số lẻ). */
export function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}

/** Trần số lượt của một lệnh nhiều lượt (mua, đổi, mở rương, càn quét): chặn vòng lặp khổng lồ trước khi trừ tiền. */
export const MAX_COUNT = 999;

/** count là số nguyên từ 1 tới MAX_COUNT: rỗng là hợp lệ, không thì câu lỗi (what là tên lượt, ví dụ "lượt mua"). */
export function countError(count: unknown, what: string): string {
  if (!isInt(count) || count < 1) return `Số ${what} phải là số nguyên dương, nhận ${String(count)}`;
  if (count > MAX_COUNT) return `Mỗi lần tối đa ${MAX_COUNT} ${what}, nhận ${count}`;
  return '';
}
