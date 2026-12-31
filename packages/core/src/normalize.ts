// Đội ở mức chuẩn (Giải Cân Não Ra Đề): chỉ đọc tướng và ô, không đọc save, nên hai tài khoản bất kỳ xếp cùng đội
// là ra cùng chỉ số. Hợp Kích và thưởng phe bật; Linh Thú, Bảo Vật, Binh Khí, kỹ năng bang không có.
import { standardData } from '@nxt/data';
import type { Bonus, TeamInput, UnitInput } from '@nxt/sim';
import type { GameContent } from './ctx';

export interface StandardSlot {
  heroId: string;
  cell: number;
  /** Bậc sao cộng thêm trên standard.star (mua trùng tướng ở Quầy Tuyển). */
  up?: number;
  /** Trang phục, chỉ để vẽ. */
  skin?: string;
}

export function normalizeUnit(slot: StandardSlot, content: GameContent, extra: readonly Bonus[] = []): UnitInput {
  const def = content.sim.heroes[slot.heroId];
  if (!def || def.monster) throw new Error(`Không có tướng ${slot.heroId}`);
  const adj = standardData.adjust[slot.heroId] ?? 0;
  return {
    heroId: slot.heroId, cell: slot.cell, level: standardData.level,
    star: Math.min(standardData.maxStar, standardData.star + (slot.up ?? 0)), awakened: standardData.awakened,
    bonus: [...standardData.gear[def.role], ...(adj ? [{ stat: 'hp', value: adj }, { stat: 'atk', value: adj }] as Bonus[] : []), ...extra],
    ...(slot.skin ? { skin: slot.skin } : {})
  };
}

export function normalizeTeam(slots: readonly StandardSlot[], content: GameContent, extra?: (heroId: string) => readonly Bonus[]): TeamInput {
  return { units: slots.map(s => normalizeUnit(s, content, extra?.(s.heroId))), combo: true, synergy: true };
}
