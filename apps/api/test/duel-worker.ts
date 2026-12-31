// Worker cho duel.test.ts: dùng lại các cửa thử của referral-worker, thêm
//   POST /ghost { me, week, wins, met? }  bốc đối thủ như hook
//   POST /ghost-purge { now }             dọn như cron
import base from './referral-worker';
import type { Env } from '../src/env';
import { pickDuelGhost, purgeDuelGhosts } from '../src/duel';
import { boardName, boardPeriod } from '../src/names';

export { ArenaLadder, GuildActor, PlayerActor, SeasonLeaderboard, WorldBoss } from './referral-worker';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/ghost') {
      const b = await request.json<{ me: string; week: string; wins: number; met?: string[] }>();
      return Response.json({ foe: await pickDuelGhost(env.DB, b.me, { week: b.week, wins: b.wins, worldId: '' }, b.met ?? []) });
    }
    if (url.pathname === '/ghost-purge') return Response.json({ n: await purgeDuelGhosts(env.DB, (await request.json<{ now: number }>()).now) });
    if (url.pathname === '/duel-board') {
      const now = Date.now();
      return Response.json(await env.BOARD.get(env.BOARD.idFromName(boardName('duel', boardPeriod('duel', now)))).top(10));
    }
    return base.fetch(request, env, ctx);
  }
};
