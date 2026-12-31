// Xếp đội trong lượt Giải Cân Não, thuần để test được: thả một tướng vào ô, đưa ra vào sân.
import { duelData, duelFreeCell } from '@nxt/data';
import type { DuelSlot } from '@nxt/data';

/** Thả tướng vào ô; ô có người thì đổi chỗ, tướng từ dự bị thì người đang đứng về dự bị. null là sân đã đủ người. */
export function dropAt(slots: readonly DuelSlot[], heroId: string, cell: number): DuelSlot[] | null {
  const from = slots.find(s => s.h === heroId);
  const there = slots.find(s => s.c === cell);
  if (from) return slots.map(s => (s.h === heroId ? { ...s, c: cell } : s.c === cell ? { ...s, c: from.c } : s));
  if (there) return slots.map(s => (s.c === cell ? { h: heroId, c: cell } : s));
  return slots.length >= duelData.team ? null : [...slots, { h: heroId, c: cell }];
}

export const benchHero = (slots: readonly DuelSlot[], heroId: string): DuelSlot[] => slots.filter(s => s.h !== heroId);

/** Ra sân nhanh vào ô hợp vai còn trống. */
export const fieldHero = (slots: readonly DuelSlot[], heroId: string): DuelSlot[] | null =>
  dropAt(slots, heroId, duelFreeCell(heroId, slots));
