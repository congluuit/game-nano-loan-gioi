// Worker cho pieces.test.ts: referral-worker cộng route sự kiện (/ev, X-Player).
import { Hono } from 'hono';
import base from './referral-worker';
import type { AppEnv, Env } from '../src/env';
import { onError } from '../src/routes/errors';
import { eventsRoutes } from '../src/routes/events';

export { ArenaLadder, GuildActor, PlayerActor, SeasonLeaderboard, WorldBoss } from './friends-worker';

const ev = new Hono<AppEnv>();
ev.onError(onError);
ev.use('*', async (c, next) => {
  const id = c.req.header('X-Player') ?? 'nobody';
  c.set('playerId', id);
  c.set('userId', id);
  c.set('worldId', '');
  c.set('serverId', 'alpha');
  await next();
});
ev.route('/ev', eventsRoutes);

export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> =>
    new URL(request.url).pathname.startsWith('/ev/') ? ev.fetch(request, env, ctx) : base.fetch(request, env, ctx)
};
