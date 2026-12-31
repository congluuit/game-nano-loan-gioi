// GET /v1/stages/:stage/teams (Bearer) -> StageTeamsResponse: 3 đội qua ải này nhiều nhất trong cụm của người gọi.
import { Hono } from 'hono';
import type { StageTeamsResponse } from '@nxt/core';
import { MAX_STAGE } from '@nxt/data';
import type { AppEnv } from '../env';
import { topStageTeams } from '../stage-teams';
import { ApiError } from './errors';

export const stageTeamRoutes = new Hono<AppEnv>();

stageTeamRoutes.get('/stages/:stage/teams', async c => {
  const stage = Number(c.req.param('stage'));
  if (!Number.isInteger(stage) || stage < 1 || stage > MAX_STAGE) throw new ApiError(404, 'Không có ải này');
  const out: StageTeamsResponse = { stage, teams: await topStageTeams(c.env.DB, c.var.worldId, stage, Date.now()) };
  return c.json(out);
});
