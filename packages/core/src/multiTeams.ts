// Ba đội của lượt thắng 2 trên 3. Đội tấn công: attack (rỗng thì đội chiến dịch), attack2, attack3. Đội phòng thủ:
// defense (rỗng thì đội chiến dịch), defense2, defense3. Hàm thuần, client xem trước và server chụp cùng ra một kết quả.
import { MAX_ON_FIELD, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import type { GameContent } from './ctx';
import { heroInput, playerCodexBonus, teamInputOf } from './heroInput';
import { lineupOf } from './lineups';
import type { LineupKey } from './lineups';
import { heroAway } from './reducers/expedition';
import type { HeroId, PlayerState, Slot } from './state';

export type MultiSide = 'attack' | 'defense';
export const MULTI_TEAMS = 3;
/** Số trận thắng để thắng cả lượt. */
export const MULTI_WINS = 2;
export const MULTI_KEYS: Readonly<Record<MultiSide, readonly LineupKey[]>> = {
  attack: ['attack', 'attack2', 'attack3'],
  defense: ['defense', 'defense2', 'defense3']
};

/** Nhóm ba đội và thứ tự đội (từ 0) của khóa key; khóa khác thì null. */
export function multiGroupOf(key: string): { side: MultiSide; index: number } | null {
  for (const side of ['attack', 'defense'] as const) {
    const index = (MULTI_KEYS[side] as readonly string[]).indexOf(key);
    if (index >= 0) return { side, index };
  }
  return null;
}

/** Ba đội như người chơi xếp: đội 1 trống thì là đội chiến dịch, đội 2 và 3 trống thì rỗng. */
export function multiSlots(state: PlayerState, side: MultiSide): Slot[][] {
  return MULTI_KEYS[side].map((k, i) => {
    const own = lineupOf(state, k);
    return own.length || i > 0 ? own : lineupOf(state, 'campaign');
  });
}

/**
 * Lý do heroId không vào đội key được vì đang ở đội khác cùng nhóm, rỗng là được. Khóa 'defense' luôn cho qua: client cũ chỉ biết đội
 * này, multiTeams tự gỡ tướng trùng khỏi đội sau.
 */
export function multiClash(state: PlayerState, key: LineupKey, heroId: HeroId, content: GameContent): string {
  const g = multiGroupOf(key);
  if (!g || key === 'defense') return '';
  const at = multiSlots(state, g.side).findIndex((t, i) => i !== g.index && t.some(s => s.heroId === heroId));
  return at < 0 ? '' : `${content.sim.heroes[heroId]?.name ?? heroId} đang ở Đội ${at + 1}, gỡ ra trước`;
}

const FRONT = [1, 0, 2, 4, 3, 5, 7, 6, 8];
const BACK = [7, 6, 8, 4, 3, 5, 1, 0, 2];
const MELEE: ReadonlySet<string> = new Set(['tank', 'warrior', 'assassin']);

/** Ô trống hợp vai cho tướng tự điền: cận chiến lấp hàng trước, đánh xa lấp hàng sau. */
function freeCell(team: readonly Slot[], heroId: HeroId, content: GameContent): number {
  const order = MELEE.has(content.sim.heroes[heroId]?.role ?? '') ? FRONT : BACK;
  return order.find(c => !team.some(s => s.cell === c))!;
}

export interface MultiTeams {
  teams: Slot[][];
  /** Tướng tự điền của từng đội. */
  filled: HeroId[][];
}

/**
 * Ba đội thật sự ra trận, null là không đủ tướng để mỗi đội có một người. Đội 1 giữ đúng như đang xếp. Đội 2 và 3 bỏ tướng đã ở đội
 * trước, rồi điền cho đủ người: lần lượt tướng mạnh nhất còn rảnh vào đội đang yếu hơn.
 */
export function multiTeams(state: PlayerState, side: MultiSide, content: GameContent): MultiTeams | null {
  const used = new Set<HeroId>();
  const teams = multiSlots(state, side).map(t => t.filter(s => {
    if (used.has(s.heroId) || !state.heroes[s.heroId] || !content.sim.heroes[s.heroId]) return false;
    used.add(s.heroId);
    return true;
  }));
  const filled: HeroId[][] = teams.map(() => []);
  const short = [1, 2].filter(i => teams[i]!.length < MAX_ON_FIELD);
  if (short.length) {
    const codex = playerCodexBonus(state, content);
    const power = (id: HeroId) => teamPower([heroInput(state, id, 0, content, codex)], content.sim);
    const sum = teams.map((t, i) => (short.includes(i) ? t.reduce((n, s) => n + power(s.heroId), 0) : 0));
    const free = Object.keys(state.heroes)
      .filter(id => !used.has(id) && content.sim.heroes[id] && !heroAway(state, id))
      .map(id => ({ id, power: power(id) }))
      .sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
    for (const h of free) {
      const open = short.filter(i => teams[i]!.length < MAX_ON_FIELD);
      if (!open.length) break;
      const i = open.reduce((a, b) => (sum[b]! < sum[a]! ? b : a));
      teams[i] = [...teams[i]!, { heroId: h.id, cell: freeCell(teams[i]!, h.id, content) }];
      filled[i]!.push(h.id);
      sum[i]! += h.power;
    }
  }
  return teams.every(t => t.length > 0) ? { teams, filled } : null;
}

/** multiTeams dạng đầu vào sim. */
export function multiTeamInputs(state: PlayerState, side: MultiSide, content: GameContent): UnitInput[][] | null {
  return multiTeams(state, side, content)?.teams.map(t => teamInputOf(state, t, content)) ?? null;
}

/** Đội 2, đội 3 đã chụp của bên phòng thủ (ext hay save): đúng hai đội, đội nào cũng có người, không trùng tướng với đội 1. Sai thì undefined. */
export function cleanExtra(x: unknown, first: readonly UnitInput[]): UnitInput[][] | undefined {
  if (!Array.isArray(x) || x.length !== MULTI_TEAMS - 1) return undefined;
  const seen = new Set(first.map(u => u.heroId));
  for (const t of x as unknown[]) {
    if (!Array.isArray(t) || t.length === 0 || t.length > MAX_ON_FIELD) return undefined;
    for (const u of t as unknown[]) {
      const v = u as Partial<UnitInput> | null;
      if (!v || typeof v.heroId !== 'string' || typeof v.cell !== 'number' || !Number.isFinite(v.cell) || seen.has(v.heroId)) return undefined;
      seen.add(v.heroId);
    }
  }
  return x as UnitInput[][];
}

/** Lượt đã phân thắng thua chưa: true, false là thắng, thua; null là còn trận kế. */
export function multiWinner(results: readonly boolean[]): boolean | null {
  const wins = results.filter(Boolean).length;
  return wins >= MULTI_WINS ? true : results.length - wins >= MULTI_WINS ? false : null;
}
