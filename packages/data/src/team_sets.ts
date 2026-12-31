// Binh Thư: bộ đội hình gợi ý từ khởi đầu tới cao thủ, thưởng một lần khi sở hữu đủ 5 tướng.
import type { Reward } from './items';
import teamSetData from './team_sets.json';

export type TeamSetTier = 'khoidau' | 'trungky' | 'caothu';

export interface TeamSetDef {
  id: string;
  name: string;
  tier: TeamSetTier;
  sub: string;
  /** 5 tướng và ô đứng gợi ý (0 đến 8, hàng 0 là hàng trước). */
  heroes: { heroId: string; cell: number }[];
  /** Id Hợp Kích bật được khi đủ bộ (combos.json). */
  combos: string[];
  /** Lời khuyên: vai từng người, cách nâng cấp, tướng thay thế. */
  tips: string[];
  reward: Reward;
}

export const TEAM_SET_TIER_NAMES: Record<TeamSetTier, string> = { khoidau: 'Khởi Đầu', trungky: 'Trung Kỳ', caothu: 'Cao Thủ' };

export const teamSets: readonly TeamSetDef[] = (teamSetData as unknown as { sets: TeamSetDef[] }).sets;

export function teamSetOf(id: string): TeamSetDef | undefined {
  return teamSets.find(s => s.id === id);
}
