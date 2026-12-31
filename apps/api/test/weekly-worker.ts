// Worker cho weekly.test.ts: route admin thật (adminCors, requireAdmin, adminRoutes, biên lai), GET /v1/live,
// /v1/beta/*, /v1/state, /v1/cmd, PlayerActor thật, D1 và KV cục bộ, TRUST_CLIENT_FLAGS tắt. Phiên giả bằng header x-player.
// Đồng hồ giả: Date.now của isolate (worker và PlayerActor cùng isolate) cộng độ lệch, để thử tuần trở đi. Lối riêng:
//   PUT /test/clock?at=<ms>   -> { now }   đặt Date.now
//   PUT /test/flags (cờ live) -> { ok }    ghi KV live:flags rồi bỏ cờ beta giữ trong isolate
//   PUT /test/kv?key=         -> { ok }    ghi thẳng một khóa KV
//   GET /test/kv?key=         -> { value }
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { adminRoutes } from '../src/routes/admin';
import { adminPurchaseRoutes } from '../src/routes/admin-purchases';
import { liveRoutes } from '../src/routes/live';
import { betaRoutes } from '../src/routes/beta';
import { playerRoutes } from '../src/routes/player';
import { LIVE_FLAGS_KEY } from '../src/admin/live-kv';
import { resetBetaCache } from '../src/objects/player-beta';

export { PlayerActor } from '../src/objects/PlayerActor';

const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.put('/test/clock', c => {
  offset = Number(c.req.query('at')) - realNow();
  return c.json({ now: Date.now() });
});
app.put('/test/flags', async c => {
  await c.env.CONTENT.put(LIVE_FLAGS_KEY, JSON.stringify(await c.req.json()));
  resetBetaCache();
  return c.json({ ok: true });
});
app.put('/test/kv', async c => {
  await c.env.CONTENT.put(c.req.query('key') ?? '', await c.req.text());
  return c.json({ ok: true });
});
app.get('/test/kv', async c => c.json({ value: await c.env.CONTENT.get(c.req.query('key') ?? '') }));

app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminPurchaseRoutes); // trước adminRoutes: adminRoutes có lối bắt mọi route admin lạ trả 404
app.route('/v1', adminRoutes);
app.route('/v1', liveRoutes);
app.use('/v1/*', async (c, next) => {
  const id = c.req.header('x-player');
  if (!id) return c.json({ error: 'thiếu x-player' }, 401);
  c.set('playerId', id);
  await next();
});
app.route('/v1', betaRoutes);
app.route('/v1', playerRoutes);

export default app;
