// Lượt ba đội ở client: đội từng trận để vẽ bảng tỉ số, sát thương từng tướng cho bục, và mở trận kế.
import { defaultContent, multiFoe, multiPending, multiTeams } from '@nxt/core';
import type { MultiPending, MultiSide, PlayerState, Slot } from '@nxt/core';
import { teamPower } from '@nxt/sim';
import type { BattleLog, UnitInput } from '@nxt/sim';
import { gameNow, lineupInput, useGame } from '../../store';
import { startGuildWarBattle } from '../guildwar/battle';

export interface RoundUnit { heroId: string; cell: number; level?: number; star?: number; skin?: string }
export interface RunBoard {
  id: string;
  foe: string;
  mine: UnitInput[][];
  theirs: UnitInput[][];
  results: boolean[];
}

/** Lượt đang mở của state, null là không có. */
export function runBoard(state: PlayerState): RunBoard | null {
  const run = state.battle.multi;
  const foe = run ? multiFoe(state, run.spec) : null;
  return run && foe ? { id: run.id, foe: foe.name, mine: run.teams, theirs: foe.teams, results: run.results } : null;
}

export const score = (results: readonly boolean[]) => {
  const a = results.filter(Boolean).length;
  return { a, b: results.length - a };
};

export interface PodiumRow { heroId: string; skin?: string; damage: number }

// Chỉ giữ ở máy cho màn kết quả; tải lại trang giữa lượt thì bục chỉ còn tính các trận sau đó.
let kept: { id: string; rounds: Map<number, PodiumRow[]> } | null = null;

export function keepRound(id: string, round: number, log: BattleLog, mine: readonly UnitInput[]): void {
  if (kept?.id !== id) kept = { id, rounds: new Map() };
  const rows = new Map<string, PodiumRow>();
  for (const u of log.units) {
    if (u.side !== 0) continue;
    const unit = mine.find(m => m.heroId === u.heroId);
    if (!unit) continue;
    const row = rows.get(u.heroId) ?? { heroId: u.heroId, ...(unit.skin ? { skin: unit.skin } : {}), damage: 0 };
    row.damage += log.damageDealt[u.uid] ?? 0;
    rows.set(u.heroId, row);
  }
  kept.rounds.set(round, [...rows.values()]);
}

/** Ba tướng gây nhiều sát thương nhất lượt. Một tướng chỉ đánh một trận nên không phải cộng dồn. */
export function podiumOf(id: string): PodiumRow[] {
  if (kept?.id !== id) return [];
  return [...kept.rounds.values()].flat().filter(r => r.damage > 0).sort((a, b) => b.damage - a.damage).slice(0, 3);
}

/** Lực chiến từng đội trong ba đội thật sự ra trận, null là chưa đủ tướng. */
export function sideTeams(state: PlayerState, side: MultiSide): { teams: Slot[][]; filled: string[][]; power: number[] } | null {
  const c = defaultContent();
  const m = multiTeams(state, side, c);
  return m && { ...m, power: m.teams.map(x => teamPower(lineupInput(state, x), c.sim)) };
}

export const pendingRun = (state: PlayerState): MultiPending | null => multiPending(state, gameNow());

/** Mở trận kế của lượt đang nghỉ. Trả lỗi hoặc null. */
export function startNextRound(p: MultiPending): string | null {
  if (p.mode === 'arena') return useGame.getState().startArena(p.slot ?? 0, p.results.length);
  return startGuildWarBattle(p.war ?? '', p.cell ?? '', undefined, p.results.length);
}

/** "4 phút 05 giây". */
export function waitText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)} phút ${String(s % 60).padStart(2, '0')} giây` : `${s} giây`;
}
