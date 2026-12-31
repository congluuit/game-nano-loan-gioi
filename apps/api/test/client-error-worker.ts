// Worker tối thiểu cho client-error.test.ts: POST /v1/errors và /v1/admin/errors* trên D1 thật (đủ migration).
// Admin không qua Access: gắn thẳng adminEmail. Lối riêng cho test: POST /test/sql { sql, params? } -> { results }.
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { clientErrorRoutes } from '../src/routes/client-errors';
import { adminErrorRoutes } from '../src/routes/admin-errors';
import { purgeClientErrors } from '../src/errors/store';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/admin/*', async (c, next) => {
  c.set('adminEmail', 'test@nxt.local');
  await next();
});
app.route('/v1', clientErrorRoutes);
app.route('/v1', adminErrorRoutes);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
app.post('/test/purge', async c => c.json({ n: await purgeClientErrors(c.env.DB, Number(c.req.query('now'))) }));

export default app;
