// Worker cho server-account.test.ts: route thật /v1/beta/*, /v1/state, /v1/cmd, /v1/account, import, PlayerActor
// thật, D1 và KV cục bộ. Phiên giả bằng header: x-player (nhân vật, playerId), x-user (tài khoản, mặc định bằng x-player),
// x-server (máy chủ, mặc định alpha). banCheck thật trên /v1/state. Đường chỉ cho test:
//   POST /test/init { id, serverId, skipTutorial?, legal? } -> InitRoleResponse   PlayerActor.initRole
//   PUT  /test/kv?key=<khóa> (thân là chuỗi)               -> { ok }             ghi KV rồi bỏ cờ beta và sổ máy chủ trong isolate
//   POST /test/sql { sql, params }                          -> { results }
//   GET  /test/peek?id=<roleId>                             -> PlayerState        peekState
//   POST /test/cron?now=<ms>                                -> AccountCronReport
//   POST /test/mail { target, serverId, title, reward }     -> AdminMailJob       tạo thư hàng loạt rồi chạy hết
import { Hono } from 'hono';
import type { RoleInit } from '@nxt/core';
import type { AppEnv } from '../src/env';
import { onError } from '../src/routes/errors';
import { betaRoutes } from '../src/routes/beta';
import { playerRoutes } from '../src/routes/player';
import { accountRoutes } from '../src/routes/account';
import { importRoutes } from '../src/routes/import';
import { banCheck } from '../src/middleware/ban';
import { resetBetaCache } from '../src/objects/player-beta';
import { forgetRegistry } from '../src/servers/registry';
import { accountCronDeps, runAccountDeletions } from '../src/cron/account';
import { createMailJob, stepMailJob } from '../src/admin/mail-jobs';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);

app.post('/test/init', async c => {
  const b = await c.req.json<RoleInit & { id: string }>();
  const { id, ...init } = b;
  return c.json(await c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).initRole(init));
});
app.put('/test/kv', async c => {
  await c.env.CONTENT.put(c.req.query('key') ?? '', await c.req.text());
  resetBetaCache();
  forgetRegistry();
  return c.json({ ok: true });
});
app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
app.get('/test/peek', async c => c.json(await c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('id') ?? '')).peekState()));
app.post('/test/cron', async c => c.json(await runAccountDeletions(Number(c.req.query('now')), accountCronDeps(c.env))));
app.post('/test/mail', async c => {
  const { jobId } = await createMailJob(c.env.DB, await c.req.json(), 'test');
  let job = await stepMailJob(c.env, jobId, 20_000);
  for (let i = 0; i < 20 && job && !job.done; i++) job = await stepMailJob(c.env, jobId, 20_000);
  return c.json(job);
});

app.use('/v1/*', async (c, next) => {
  const id = c.req.header('x-player');
  if (!id) return c.json({ error: 'thiếu x-player' }, 401);
  c.set('playerId', id);
  c.set('userId', c.req.header('x-user') || id);
  c.set('serverId', c.req.header('x-server') || 'alpha');
  c.set('worldId', '');
  await next();
});
app.use('/v1/state', banCheck);
app.route('/v1', betaRoutes);
app.route('/v1', importRoutes);
app.route('/v1', accountRoutes);
app.route('/v1', playerRoutes);

export default app;
