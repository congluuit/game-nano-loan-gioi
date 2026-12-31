// Worker cho dorm.test.ts: dùng lại các cửa thử của referral-worker, thêm
//   /d/dorm/... (X-Player)      -> routes/dorm.ts
//   POST /dorm-purge { now }    dọn như cron
import { Hono } from 'hono';
import base from './referral-worker';
import { purgeDormPoints } from '../src/dorm/store';
import type { AppEnv, Env } from '../src/env';
import { dormRoutes } from '../src/routes/dorm';
import { onError } from '../src/routes/errors';

export { ArenaLadder, GuildActor, PlayerActor, SeasonLeaderboard, WorldBoss } from './referral-worker';

const app = new Hono<AppEnv>();
app.onError(onError);
app.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', '');
  c.set('serverId', 'alpha');
  await next();
});
app.route('/d', dormRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/d/')) return app.fetch(request, env, ctx);
    if (url.pathname === '/dorm-purge') return Response.json({ n: await purgeDormPoints(env.DB, (await request.json<{ now: number }>()).now) });
    return base.fetch(request, env, ctx);
  }
};
