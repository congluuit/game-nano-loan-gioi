// Phần thuần của Mã Trận ở client: đội trong mã xếp được tới đâu với kho tướng và luật của chế độ đang xếp.
import { heroAway } from '@nxt/core';
import type { PlayerState, Slot, TeamCode } from '@nxt/core';
import { content } from '@nxt/data';
import { ruleBans } from '@nxt/sim';
import type { LineupRule } from '@nxt/sim';

export interface TeamPlan {
  slots: Slot[];
  /** Id tướng không xếp được, theo lý do. */
  missing: string[];
  away: string[];
  banned: string[];
  over: string[];
  pet: { id: string; owned: boolean; active: boolean } | null;
}

export function planTeam(state: PlayerState, team: TeamCode, rules: readonly LineupRule[], max: number): TeamPlan {
  const out: TeamPlan = { slots: [], missing: [], away: [], banned: [], over: [], pet: null };
  for (const s of team.slots) {
    const def = content.heroes[s.heroId];
    if (!def || !state.heroes[s.heroId]) out.missing.push(s.heroId);
    else if (heroAway(state, s.heroId)) out.away.push(s.heroId);
    else if (rules.some(r => ruleBans(r, def))) out.banned.push(s.heroId);
    else if (out.slots.length >= max) out.over.push(s.heroId);
    else out.slots.push({ heroId: s.heroId, cell: s.cell });
  }
  if (team.petId) out.pet = { id: team.petId, owned: !!state.pets?.owned[team.petId], active: state.pets?.active === team.petId };
  return out;
}

/** Ba mã của lượt ba đội: tướng đã ở đội trước thì bỏ khỏi đội sau, ghi vào dup. */
export function planTeams(state: PlayerState, teams: readonly TeamCode[], max: number): { plans: TeamPlan[]; dup: string[] } {
  const used = new Set<string>();
  const dup: string[] = [];
  const plans = teams.map(team => {
    const slots = team.slots.filter(s => !used.has(s.heroId) || (dup.push(s.heroId), false));
    for (const s of slots) used.add(s.heroId);
    return planTeam(state, { ...team, slots }, [], max);
  });
  return { plans, dup };
}

export const heroNames = (ids: readonly string[]): string => ids.map(id => content.heroes[id]?.name ?? 'tướng lạ').join(', ');

/** Mã chờ màn Xếp trận mở hộp Dán mã (nút Chép Đội ở màn khác). */
let pending: string | null = null;
export const setPendingTeam = (code: string): void => { pending = code; };
export const peekPendingTeam = (): string | null => pending;
export const clearPendingTeam = (): void => { pending = null; };

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
