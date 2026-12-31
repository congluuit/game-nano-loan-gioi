// Worker cho market.test.ts: dùng lại các cửa thử của referral-worker, thêm
//   /m/market/... (X-Player, X-World)   -> routes/market.ts
//   POST /market-purge { now }          dọn như cron
//   POST /marks?name= { user, ip }      ghi tài khoản và mạng của người chơi như lúc nhập mã giới thiệu
import { Hono } from 'hono';
import base from './referral-worker';
import type { AppEnv, Env } from '../src/env';
import { purgeMarketStalls } from '../src/market/store';
import { onError } from '../src/routes/errors';
import { marketRoutes } from '../src/routes/market';

export { ArenaLadder, GuildActor, PlayerActor, SeasonLeaderboard, WorldBoss } from './referral-worker';

const app = new Hono<AppEnv>();
app.onError(onError);
app.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  c.set('serverId', 'alpha');
  await next();
});
app.route('/m', marketRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/m/')) return app.fetch(request, env, ctx);
    if (url.pathname === '/market-purge') return Response.json({ n: await purgeMarketStalls(env.DB, (await request.json<{ now: number }>()).now, ['']) });
    return base.fetch(request, env, ctx);
  }
};
