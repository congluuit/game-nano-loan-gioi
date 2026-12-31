// Hook: chọn đối thủ người thật cho trận kế ở Giải Cân Não và lưu ảnh chụp đội sau mỗi trận (src/duel.ts).
import { duelTeamOf, isVirtualId } from '@nxt/core';
import type { Command, PlayerState } from '@nxt/core';
import { duelData } from '@nxt/data';
import { pickDuelGhost, saveDuelGhost } from '../../duel';
import type { CmdHook } from './types';

/** Số trận thắng của trận kế sau lệnh này, null là lệnh không cần đối thủ. Kết quả client khai sai thì core từ chối cả lệnh. */
export function nextDuelWins(cmd: Command, state: PlayerState): number | null {
  const run = state.duel?.run;
  if (!run || run.practice) return null;
  if (cmd.kind === 'duel_pick') return run.phase === 'pick' ? 0 : null;
  if (cmd.kind !== 'submit_battle' || state.battle?.session?.spec.mode !== 'duel' || run.fight === null) return null;
  const win = cmd.summary?.winner === 0;
  const wins = run.wins + (win ? 1 : 0);
  return wins >= duelData.wins || run.losses + (win ? 0 : 1) >= duelData.losses ? null : wins;
}

const hasDb = (env: unknown) => !!(env as { DB?: unknown }).DB;

export const duelHook: CmdHook = {
  name: 'duel',
  async prepare(cmd, state, h) {
    const wins = nextDuelWins(cmd, state);
    if (wins === null || !hasDb(h.env)) return undefined;
    const run = state.duel!.run!;
    return { duel: { ghost: await pickDuelGhost(h.env.DB, h.playerId, { week: run.week, wins, worldId: h.worldId }, run.met) } };
  },
  async publish(cmd, before, _after, _result, h) {
    const run = before.duel?.run;
    if (cmd.kind !== 'submit_battle' || before.battle?.session?.spec.mode !== 'duel' || !run || run.practice || run.fight === null) return;
    if (!hasDb(h.env) || isVirtualId(h.playerId)) return;
    await saveDuelGhost(h.env.DB, h.playerId, h.serverId, { week: run.week, wins: run.wins, worldId: h.worldId }, duelTeamOf(run), h.now);
  }
};
