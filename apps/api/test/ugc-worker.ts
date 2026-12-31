// Worker cho ugc.test.ts: dùng lại PlayerActor thử và các cửa của friends-worker, thêm
//   POST /weekly { now }, /purge { now }                 chạy phần cron của Ra Đề
//   /u/ugc/... (X-Player, X-World)                       -> routes/ugc.ts
//   /u/admin/ugc...                                      -> routes/admin-ugc.ts
import { Hono } from 'hono';
import base from './friends-worker';
import type { AppEnv, Env } from '../src/env';
import { adminUgcRoutes } from '../src/routes/admin-ugc';
import { onError } from '../src/routes/errors';
import { ugcRoutes } from '../src/routes/ugc';
import { purgeUgc } from '../src/ugc/store';
import { runUgcWeekly } from '../src/ugc/weekly';

export { ArenaLadder, GuildActor, PlayerActor, SeasonLeaderboard, WorldBoss } from './friends-worker';

const app = new Hono<AppEnv>();
app.onError(onError);
app.use('*', async (c, next) => {
  const id = c.req.header('X-Player') ?? 'nobody';
  c.set('playerId', id);
  c.set('userId', id);
  c.set('worldId', c.req.header('X-World') ?? '');
  c.set('serverId', 'alpha');
  c.set('adminEmail', 'admin@test');
  await next();
});
app.route('/u', ugcRoutes);
app.route('/u', adminUgcRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/u/')) return app.fetch(request, env, ctx);
    if (url.pathname === '/weekly') return Response.json({ out: await runUgcWeekly(env, (await request.json<{ now: number }>()).now, '') });
    if (url.pathname === '/purge') return Response.json({ n: await purgeUgc(env.DB, (await request.json<{ now: number }>()).now) });
    return base.fetch(request, env, ctx);
  }
};
