// Worker cho guild.test.ts: PlayerActor thật (kèm mọi hook), GuildActor thật, D1 có migration.
//   GET  /state?name=<người>                    -> StateResponse
//   POST /cmd?name=<người> (CmdRequest)         -> CmdResponse (trustClient bật để dùng lệnh dev_*)
//   /route/guild/... (X-Player)                 -> routes/guild.ts với playerId gắn sẵn
//   POST /call?id=<bang>&m=<hàm> { args }       -> gọi thẳng RPC của GuildActor `g:<bang>` (thử phần DO)
//   POST /db { sql, params }                    -> D1 all()
import { Hono } from 'hono';
import type { CmdRequest } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { guildName } from '../src/names';
import { guildRoutes } from '../src/routes/guild';
import { onError, onNotFound } from '../src/routes/errors';

export { PlayerActor } from '../src/objects/PlayerActor';
export { GuildActor } from '../src/objects/GuildActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

const route = new Hono<AppEnv>();
route.onError(onError);
route.notFound(onNotFound);
// Header X-World gắn c.var.worldId (thiếu là cụm Alpha '').
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
route.route('/route', guildRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    if (p.startsWith('/route/')) return route.fetch(request, env, ctx);
    if (p === '/state') return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).getState());
    if (p === '/cmd') {
      const req = await request.json<CmdRequest>();
      return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).command(req, { trustClient: true }));
    }
    if (p === '/call') {
      const { args } = await request.json<{ args: unknown[] }>();
      const stub = env.GUILD.get(env.GUILD.idFromName(guildName(q('id')))) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
      try {
        return Response.json((await stub[q('m')]!(...args)) ?? null);
      } catch (e) {
        return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
      }
    }
    if (p === '/db') {
      const { sql, params } = await request.json<{ sql: string; params?: unknown[] }>();
      return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
    }
    return new Response('không có route', { status: 404 });
  }
};
