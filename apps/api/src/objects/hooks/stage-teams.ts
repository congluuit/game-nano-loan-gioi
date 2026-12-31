// Hook: qua ải chiến dịch mới thì ghi đội vào D1 (stage-teams.ts).
import { isVirtualId } from '@nxt/core';
import { saveStageTeam, stageTeamOf } from '../../stage-teams';
import type { CmdHook } from './types';

export const stageTeamsHook: CmdHook = {
  name: 'stage-teams',
  async publish(cmd, before, after, _result, h) {
    if (!(h.env as { DB?: unknown }).DB || isVirtualId(h.playerId)) return;
    const row = stageTeamOf(cmd, before, after);
    if (row) await saveStageTeam(h.env.DB, h.playerId, h.worldId, h.serverId, row, h.now);
  }
};
