// Đội hình theo chế độ: mọi lệnh xếp trận (place, remove, set_lineup) và mọi chỗ đọc đội của một chế độ đi qua đây.
// Khóa: 'campaign' (lineups.campaign), 'tower' (lineups.tower, tháp chính), 'gate' (lineups.defenseGate, Giữ Cổng),
// 'boss' (lineups.boss, Săn Boss), 'defense' (lineups.defense, đội phòng thủ Đấu trường), 'maze'
// (lineups.maze, Mê Cung),
// 'attack', 'attack2', 'attack3', 'defense2', 'defense3' (lượt ba đội: multiTeams.ts; chưa xếp thì save không có nhánh),
// 'faction:<id phe>' (tower.factionLineups[phe]). Chế độ sau thêm khóa ở LINEUP_KEYS và nhánh trong lineupOf, withLineup.
import type { GameContent } from './ctx';
import type { Lineups, PlayerState, Slot } from './state';

export type LineupKey = 'campaign' | 'tower' | 'gate' | 'boss' | 'defense' | 'maze'
  | 'attack' | 'attack2' | 'attack3' | 'defense2' | 'defense3' | `faction:${string}`;

/** Khóa đội cố định (không theo phe). */
export const LINEUP_KEYS = ['campaign', 'tower', 'gate', 'boss', 'defense', 'maze', 'attack', 'attack2', 'attack3', 'defense2', 'defense3'] as const;

/** Nhánh của lineups giữ đội của khóa cố định. */
const FIELD: Record<(typeof LINEUP_KEYS)[number], keyof Lineups> = {
  campaign: 'campaign', tower: 'tower', gate: 'defenseGate', boss: 'boss', defense: 'defense', maze: 'maze',
  attack: 'attack', attack2: 'attack2', attack3: 'attack3', defense2: 'defense2', defense3: 'defense3'
};

/** Khóa đội của Tháp Phe faction. */
export const factionLineupKey = (faction: string): LineupKey => `faction:${faction}`;

/** Id phe của khóa 'faction:<id>', khóa khác thì null. */
export function lineupFaction(key: string): string | null {
  return key.startsWith('faction:') ? key.slice('faction:'.length) : null;
}

/** Khóa hợp lệ với nội dung hiện tại (phe phải có trong factions.json). */
export function isLineupKey(key: unknown, content: GameContent): key is LineupKey {
  if (typeof key !== 'string') return false;
  if ((LINEUP_KEYS as readonly string[]).includes(key)) return true;
  const f = lineupFaction(key);
  return f !== null && f in content.sim.factions;
}

/** Khóa đội cố định (một nhánh của lineups). */
const isFixed = (key: string): key is (typeof LINEUP_KEYS)[number] => (LINEUP_KEYS as readonly string[]).includes(key);

/** Đội của khóa key (đội chưa xếp thì rỗng). */
export function lineupOf(state: PlayerState, key: LineupKey): Slot[] {
  if (isFixed(key)) return state.lineups[FIELD[key]] ?? [];
  const f = lineupFaction(key);
  return f !== null ? state.tower.factionLineups[f] ?? [] : [];
}

/** State mới với đội của khóa key thay bằng slots (sao chép nông đúng nhánh). */
export function withLineup(state: PlayerState, key: LineupKey, slots: Slot[]): PlayerState {
  if (isFixed(key)) return { ...state, lineups: { ...state.lineups, [FIELD[key]]: slots } };
  const f = lineupFaction(key);
  if (f === null) return state;
  return { ...state, tower: { ...state.tower, factionLineups: { ...state.tower.factionLineups, [f]: slots } } };
}
