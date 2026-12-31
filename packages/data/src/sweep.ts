// Càn quét theo cấp VIP và bảng Việc hôm nay. Số liệu ở sweep.json, logic chặn ở
// @nxt/core reducers/entitlements.ts (sweepLock) và các reducer càn quét.
import sweepJson from './sweep.json';

/** Các loại càn quét có cấp VIP riêng. */
export type SweepKind = 'dungeon' | 'elite' | 'maze' | 'boss' | 'gate' | 'guild_boss' | 'event_boss' | 'arena';

export const SWEEP_KINDS: readonly SweepKind[] = ['dungeon', 'elite', 'maze', 'boss', 'gate', 'guild_boss', 'event_boss', 'arena'];

export interface SweepData {
  /** Cấp VIP thấp nhất mở từng loại (0 là ai cũng dùng được). */
  vip: Record<SweepKind, number>;
  /** Cấp VIP mở bảng Việc hôm nay. */
  dailyVip: number;
  /** Mức đóng góp bang bảng Việc hôm nay dùng (id trong guild.json contribute). */
  dailyContribute: string;
}

export const sweepData = sweepJson as unknown as SweepData;

/** Cấp VIP cần cho loại càn quét kind. */
export function sweepVip(kind: SweepKind, d: SweepData = sweepData): number {
  return d.vip[kind] ?? 0;
}

/** Lỗi số liệu (rỗng là hợp lệ). maxVip là cấp VIP cao nhất của vip.json, contributeIds là id mức đóng góp của guild.json. */
export function validateSweep(d: SweepData, maxVip: number, contributeIds: readonly string[]): string[] {
  const errs: string[] = [];
  for (const k of SWEEP_KINDS) {
    const v = d.vip[k];
    if (!Number.isInteger(v) || v < 0 || v > maxVip) errs.push(`sweep.vip.${k} phải là số nguyên 0 đến ${maxVip}`);
  }
  for (const k of Object.keys(d.vip)) if (!SWEEP_KINDS.includes(k as SweepKind)) errs.push(`sweep.vip có loại lạ ${k}`);
  if (!Number.isInteger(d.dailyVip) || d.dailyVip < 0 || d.dailyVip > maxVip) errs.push(`sweep.dailyVip phải là số nguyên 0 đến ${maxVip}`);
  if (!contributeIds.includes(d.dailyContribute)) errs.push(`sweep.dailyContribute ${d.dailyContribute} không có trong guild.json`);
  return errs;
}
