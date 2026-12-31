// Worker cho server-merge.test.ts: route thật /v1/servers, /v1/roles, /v1/state, /v1/cmd, /v1/guild/* qua
// requireSession (bản dev nhận X-Dev-Player, X-Role chọn nhân vật), route admin gộp (adminEmail gắn sẵn, bỏ Access), ServerOpsActor
// thật chạy việc gộp, mọi DO thế giới thật. Lối riêng cho test:
//   POST /test/sql { sql, params? }                 -> { results }  câu D1 rồi forgetRegistry()
//   GET  /test/peek?id=                              -> PlayerState
//   POST /test/forget-actor?id=                      -> { ok }       PlayerActor bỏ đệm cụm 30 giây (giả lập hết đệm sau khi gộp)
//   POST /test/board?name= { playerId, name, score } -> { rank }     ghi điểm thẳng vào bảng
//   GET  /test/board-top?name=                       -> BoardEntry[]
//   POST /test/ladder?world=&m=  { args }            -> kết quả RPC của ArenaLadder cụm world (join, lock, resolve, info, check, board)
//   GET  /test/probe?ns=&name=                       -> ObjectProbe
import { Hono } from 'hono';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { requireSession } from '../src/auth';
import { playerRoutes } from '../src/routes/player';
import { guildRoutes } from '../src/routes/guild';
import { serversRoutes } from '../src/servers/routes';
import { forgetRegistry } from '../src/servers/registry';
import { adminServerOpsRoutes } from '../src/routes/admin-server-ops';
import { adminServerMergeRoutes } from '../src/routes/admin-server-merge';
import { ladderName } from '../src/arena/ladder';
import { PlayerActor as BasePlayerActor } from '../src/objects/PlayerActor';

export { ServerOpsActor } from '../src/objects/ServerOpsActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';
export { GuildActor } from '../src/objects/GuildActor';
export { GuildWarHub } from '../src/objects/GuildWarHub';
export { GuildWarActor } from '../src/objects/GuildWarActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { WorldChat } from '../src/objects/WorldChat';
export { SummitActor } from '../src/objects/SummitActor';

/** PlayerActor thật, thêm lối bỏ đệm cụm (srv) để test không phải chờ 30 giây sau khi gộp. */
export class PlayerActor extends BasePlayerActor {
  async testForget(): Promise<void> {
    (this as unknown as { srv: unknown }).srv = null;
  }
}

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

for (const p of ['/v1/state', '/v1/cmd', '/v1/roles', '/v1/roles/*', '/v1/guild', '/v1/guild/*']) app.use(p, requireSession);
app.use('/v1/admin/*', async (c, next) => {
  c.set('adminEmail', 'test@nxt');
  await next();
});
app.route('/v1', adminServerOpsRoutes);
app.route('/v1', adminServerMergeRoutes);
app.route('/v1', serversRoutes);
app.route('/v1', playerRoutes);
app.route('/v1', guildRoutes);

type Ns = 'BOARD' | 'LADDER' | 'WORLD_CHAT' | 'GUILD_WAR_HUB' | 'WORLD_BOSS' | 'SUMMIT';
type Callable = Record<string, (...a: unknown[]) => Promise<unknown>>;

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  forgetRegistry();
  return c.json({ results });
});
app.get('/test/peek', async c => c.json(await c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('id') ?? '')).peekState()));
app.post('/test/forget-actor', async c => {
  const stub = c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('id') ?? '')) as unknown as Callable;
  await stub['testForget']!();
  forgetRegistry();
  return c.json({ ok: true });
});
app.post('/test/board', async c => {
  const b = await c.req.json<{ playerId: string; name: string; score: number }>();
  const s = c.env.BOARD.get(c.env.BOARD.idFromName(c.req.query('name') ?? ''));
  return c.json({ rank: await s.submit({ playerId: b.playerId, name: b.name, score: b.score, at: Date.now() }) });
});
app.get('/test/board-top', async c => c.json(await c.env.BOARD.get(c.env.BOARD.idFromName(c.req.query('name') ?? '')).top(100)));
app.post('/test/ladder', async c => {
  const { args } = await c.req.json<{ args?: unknown[] }>();
  const stub = c.env.LADDER.get(c.env.LADDER.idFromName(ladderName(c.req.query('world') ?? ''))) as unknown as Callable;
  return c.json((await stub[c.req.query('m') ?? 'info']!(...(args ?? []))) ?? null);
});
app.get('/test/probe', async c => {
  const ns = c.req.query('ns') as Ns;
  const b = c.env[ns] as unknown as DurableObjectNamespace;
  const stub = b.get(b.idFromName(c.req.query('name') ?? '')) as unknown as Callable;
  return c.json(await stub['opsProbe']!());
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, ctx);
  }
};
