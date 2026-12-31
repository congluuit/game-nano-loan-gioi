// Kiểm thân yêu cầu của /v1/admin/*. Sai thì ném ApiError 400 với câu dễ hiểu cho người vận hành.
import { defaultContent } from '@nxt/core';
import type { GameContent } from '@nxt/core';
import { mergeReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { ApiError } from '../routes/errors';

let content: GameContent | null = null;
/** Nội dung đóng gói (cùng bản PlayerActor đang dùng) để kiểm id vật phẩm, sự kiện. */
export function bundledContent(): GameContent {
  return (content ??= defaultContent());
}

export const REWARD_MAX_LINES = 20;
export const REWARD_MAX_QTY = 1_000_000_000;

export function bad(message: string): never {
  throw new ApiError(400, message);
}

export function checkReward(raw: unknown): Reward {
  if (!Array.isArray(raw) || raw.length === 0) bad('reward phải là danh sách vật phẩm, ít nhất một dòng');
  if (raw.length > REWARD_MAX_LINES) bad(`reward tối đa ${REWARD_MAX_LINES} dòng`);
  const items = bundledContent().items;
  const out: Reward = [];
  for (const r of raw as unknown[]) {
    const x = (r ?? {}) as Record<string, unknown>;
    const item = x['item'];
    const qty = x['qty'];
    if (typeof item !== 'string' || !items[item]) bad(`Không có vật phẩm ${String(item)}`);
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty <= 0 || qty > REWARD_MAX_QTY) bad(`Số lượng ${item} không hợp lệ: ${String(qty)}`);
    out.push({ item, qty });
  }
  return mergeReward(out);
}

export function checkText(raw: unknown, field: string, max: number, required: boolean): string {
  if (raw === undefined || raw === null) {
    if (required) bad(`Thiếu ${field}`);
    return '';
  }
  if (typeof raw !== 'string') bad(`${field} phải là chuỗi`);
  const s = raw.trim();
  if (required && !s) bad(`Thiếu ${field}`);
  if (s.length > max) bad(`${field} tối đa ${max} ký tự`);
  return s;
}

export function checkInt(raw: unknown, field: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) bad(`${field} phải là số nguyên từ ${min} tới ${max}`);
  return raw;
}

/** Đọc thân JSON; hỏng thì 400. */
export async function jsonBody(req: { json<T>(): Promise<T> }): Promise<Record<string, unknown>> {
  let v: unknown;
  try {
    v = await req.json<unknown>();
  } catch {
    bad('Thân yêu cầu phải là JSON');
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) bad('Thân yêu cầu phải là object JSON');
  return v as Record<string, unknown>;
}

/** Id người chơi: chuỗi ngắn không khoảng trắng (user.id của better-auth, hoặc dev_<x> ở bản dev). */
export function checkPlayerId(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw)) bad('Id người chơi sai');
  return raw;
}
