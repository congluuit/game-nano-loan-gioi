// Worker cho server-wipe.test.ts: route thật /v1/servers, /v1/roles, /v1/state qua requireSession (bản dev nhận
// X-Dev-Player thành dev_<id>, X-Role chọn nhân vật), route bang qua /route (X-Player, X-World gắn sẵn như guild-worker.ts), route
// admin Xóa sạch, Dò rác, Đóng và tiến độ việc nền (adminEmail gắn sẵn, không qua Access), mọi DO thật. Lối riêng cho test:
//   POST /test/sql { sql, params? }          -> { results }   chạy câu D1 rồi forgetRegistry()
//   POST /test/dev?id= { cmd }               -> CmdResponse   lệnh dev_* trên PlayerActor (trustClient)
//   POST /test/touch?ns=&name= { playerId? } -> { ok }        ghi chút dữ liệu vào DO thế giới (xem touch)
//   GET  /test/probe?ns=&name=               -> ObjectProbe
//   GET  /test/top?name=                     -> BoardEntry[] bảng xếp hạng
//   POST /test/kv { put?: {k: v}, list? }    -> { keys }      ghi khóa KV, liệt kê mọi khóa
import { Hono } from 'hono';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { requireSession } from '../src/auth';
import { playerRoutes } from '../src/routes/player';
import { serversRoutes } from '../src/servers/routes';
import { forgetRegistry } from '../src/servers/registry';
import { guildRoutes } from '../src/routes/guild';
import { adminServerOpsRoutes } from '../src/routes/admin-server-ops';
import { adminServerWipeRoutes } from '../src/routes/admin-server-wipe';
import { opsObject } from '../src/servers/ops/leftovers';
import type { OpsNs } from '../src/servers/ops/legacy';
import type { Command } from '@nxt/core';

export { PlayerActor } from '../src/objects/PlayerActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';
export { WorldChat } from '../src/objects/WorldChat';
export { DirectChat } from '../src/objects/DirectChat';
export { GuildActor } from '../src/objects/GuildActor';
export { GuildWarHub } from '../src/objects/GuildWarHub';
export { GuildPartyActor } from '../src/objects/GuildPartyActor';
export { GuildWarActor } from '../src/objects/GuildWarActor';
export { SummitActor } from '../src/objects/SummitActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { ServerOpsActor } from '../src/objects/ServerOpsActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/state', requireSession);
app.use('/v1/cmd', requireSession);
app.use('/v1/roles', requireSession);
app.use('/v1/roles/*', requireSession);
app.use('/v1/admin/*', async (c, next) => {
  c.set('adminEmail', 'qa@test');
  await next();
});
app.route('/v1', adminServerOpsRoutes);
app.route('/v1', adminServerWipeRoutes);
app.route('/v1', serversRoutes);
app.route('/v1', playerRoutes);

const route = new Hono<AppEnv>();
route.onError(onError);
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
route.route('/', guildRoutes);
app.route('/route', route);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  forgetRegistry();
  return c.json({ results });
});
app.post('/test/dev', async c => {
  const { cmd } = await c.req.json<{ cmd: Command }>();
  const id = c.req.query('id') ?? '';
  const res = await c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).command(
    { cmdId: `t-${Math.random().toString(36).slice(2)}`, cmd, baseHash: '' } as never, { trustClient: true }
  );
  return c.json(res);
});

/** Ghi dữ liệu vào một DO thế giới theo binding. */
async function touch(env: Env, ns: string, name: string, playerId: string): Promise<void> {
  const now = Date.now();
  switch (ns) {
    case 'BOARD':
      await env.BOARD.get(env.BOARD.idFromName(name)).submit({ playerId, name: playerId, score: 10, at: now } as never);
      return;
    case 'WORLD_BOSS':
      await env.WORLD_BOSS.get(env.WORLD_BOSS.idFromName(name)).hit(playerId, playerId, 1000, now);
      return;
    case 'LADDER':
      await env.LADDER.get(env.LADDER.idFromName(name)).board(playerId);
      return;
    case 'WORLD_CHAT':
      await env.WORLD_CHAT.get(env.WORLD_CHAT.idFromName(name)).postSystem('Chào cả phòng');
      return;
    case 'DIRECT_CHAT':
      await env.DIRECT_CHAT.get(env.DIRECT_CHAT.idFromName(name)).getMessage(1);
      return;
    case 'GUILD_WAR_HUB':
      await env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(name)).info();
      return;
    case 'GUILD_PARTY':
      await env.GUILD_PARTY.get(env.GUILD_PARTY.idFromName(name)).devStart();
      return;
    case 'SUMMIT': {
      const week = name.slice(name.indexOf('summit:') + 'summit:'.length);
      await env.SUMMIT.get(env.SUMMIT.idFromName(name)).touch(week);
      return;
    }
    default:
      throw new Error(`touch: không có ${ns}`);
  }
}

app.post('/test/touch', async c => {
  const b = await c.req.json<{ playerId?: string }>().catch(() => ({} as { playerId?: string }));
  await touch(c.env, c.req.query('ns') ?? '', c.req.query('name') ?? '', b.playerId ?? 'p_test');
  return c.json({ ok: true });
});
app.get('/test/probe', async c => c.json(await opsObject(c.env, c.req.query('ns') as OpsNs, c.req.query('name') ?? '').opsProbe()));
app.get('/test/top', async c => c.json(await c.env.BOARD.get(c.env.BOARD.idFromName(c.req.query('name') ?? '')).top(100)));
app.post('/test/kv', async c => {
  const b = await c.req.json<{ put?: Record<string, string> }>();
  for (const [k, v] of Object.entries(b.put ?? {})) await c.env.CONTENT.put(k, v);
  const keys: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    const r: KVNamespaceListResult<unknown, string> = await c.env.CONTENT.list(cursor ? { cursor } : {});
    keys.push(...r.keys.map(k => k.name));
    if (r.list_complete) break;
    cursor = r.cursor;
  }
  return c.json({ keys });
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, ctx);
  }
};
