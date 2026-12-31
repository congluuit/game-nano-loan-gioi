// Worker cho admin-servers.test.ts: adminCors, requireAdmin, adminServersRoutes gắn trước adminRoutes (như index.ts) để
// thử trang Máy chủ, nhật ký có server_id, bộ lọc server= của người chơi. Lối riêng cho test như admin-worker.ts:
//   POST /test/sql { sql, params? } -> { results }
//   GET  /test/kv?key=              -> { value }
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { adminServersRoutes } from '../src/routes/admin-servers';
import { adminRoutes } from '../src/routes/admin';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminServersRoutes);
app.route('/v1', adminRoutes);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
app.get('/test/kv', async c => c.json({ value: await c.env.CONTENT.get(c.req.query('key') ?? '') }));

export default app;
