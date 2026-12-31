// Worker cho referral.test.ts: dùng lại PlayerActor thử và các cửa của friends-worker, thêm
//   POST /patch?name= { patch }  gộp nông vào state (rồi chạy hook như một lệnh khi run true)
//   POST /purge { now }          dọn referral_source như cron
//   /ref/referral/... (X-Player, X-User, CF-Connecting-IP) -> routes/referral.ts
import { Hono } from 'hono';
import { freshState } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import base from './friends-worker';
import type { AppEnv, Env } from '../src/env';
import { purgeReferralSource } from '../src/referral/store';
import { onError } from '../src/routes/errors';
import { referralRoutes } from '../src/routes/referral';

export { ArenaLadder, GuildActor, PlayerActor, SeasonLeaderboard, WorldBoss } from './friends-worker';

const ref = new Hono<AppEnv>();
ref.onError(onError);
ref.use('*', async (c, next) => {
  const id = c.req.header('X-Player') ?? 'nobody';
  c.set('playerId', id);
  c.set('userId', c.req.header('X-User') ?? id);
  c.set('worldId', '');
  c.set('serverId', 'alpha');
  await next();
});
ref.route('/ref', referralRoutes);

type PutStub = { testPut(s: PlayerState): Promise<string>; peekState(): Promise<PlayerState> };

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/ref/')) return ref.fetch(request, env, ctx);
    if (url.pathname === '/patch') {
      const st = env.PLAYER.get(env.PLAYER.idFromName(url.searchParams.get('name') ?? '')) as unknown as PutStub;
      const { patch, fresh } = await request.json<{ patch: Partial<PlayerState>; fresh?: boolean }>();
      await st.testPut({ ...(fresh ? freshState(Date.now()) : await st.peekState()), ...patch });
      return Response.json({ ok: true });
    }
    if (url.pathname === '/purge') return Response.json(await purgeReferralSource(env.DB, (await request.json<{ now: number }>()).now));
    return base.fetch(request, env, ctx);
  }
};
