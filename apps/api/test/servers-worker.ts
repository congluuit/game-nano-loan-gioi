// Worker cho servers.test.ts: route thật /v1/servers, /v1/roles, /v1/roles/*, /v1/state, /v1/cmd qua
// requireSession (bản dev nhận X-Dev-Player thành dev_<id>, header X-Role chọn nhân vật), PlayerActor thật, D1 đủ migration, KV.
// Lối riêng cho test:
//   POST /test/sql { sql, params? }   -> { results }   chạy câu D1 rồi forgetRegistry() để sổ máy chủ đọc lại ngay
//   POST /test/forget                 -> { ok }        forgetRegistry()
//   GET  /test/peek?id=               -> PlayerState   PlayerActor.peekState
//   POST /test/name?world=&id=&name=  -> ServerExt?    roleHook.prepare của name_start (tra trùng và giữ tên trong cụm)
import { Hono } from 'hono';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { requireSession } from '../src/auth';
import { playerRoutes } from '../src/routes/player';
import { serversRoutes } from '../src/servers/routes';
import { forgetRegistry } from '../src/servers/registry';
import { roleHook } from '../src/objects/hooks/role';
import type { HookEnv } from '../src/objects/hooks/types';

export { PlayerActor } from '../src/objects/PlayerActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/state', requireSession);
app.use('/v1/cmd', requireSession);
app.use('/v1/roles', requireSession);
app.use('/v1/roles/*', requireSession);
app.route('/v1', serversRoutes);
app.route('/v1', playerRoutes);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  forgetRegistry();
  return c.json({ results });
});
app.post('/test/forget', c => {
  forgetRegistry();
  return c.json({ ok: true });
});
app.get('/test/peek', async c => c.json(await c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('id') ?? '')).peekState()));
app.post('/test/name', async c => {
  const id = c.req.query('id') ?? '';
  const state = await c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).peekState();
  const h = { env: c.env, playerId: id, serverId: '', worldId: c.req.query('world') ?? '', now: Date.now() } as unknown as HookEnv;
  const ext = await roleHook.prepare!({ kind: 'name_start', name: c.req.query('name') ?? '' }, state, h);
  return c.json({ ext: ext ?? null });
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, ctx);
  }
};
