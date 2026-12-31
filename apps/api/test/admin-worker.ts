// Worker tối thiểu cho admin.test.ts, giftcode.test.ts: route admin thật (adminCors, requireAdmin, adminRoutes), GET
// /v1/live, /v1/state và /v1/cmd qua banCheck, PlayerActor (hook giftcode). Không kéo better-auth: X-Dev-Player gắn thẳng playerId
// (không thêm tiền tố dev_), như requireSession bản dev. Thêm lối riêng cho test:
//   POST /test/sql { sql, params? }      -> { results }       (chèn dòng user, sửa giftcodes)
//   PUT  /test/kv?key=  (thân là giá trị) -> { ok }
//   GET  /test/kv?key=                    -> { value }
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { banCheck } from '../src/middleware/ban';
import { adminRoutes } from '../src/routes/admin';
import { liveRoutes } from '../src/routes/live';
import { playerRoutes } from '../src/routes/player';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminRoutes);
app.route('/v1', liveRoutes);

const fakeSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('playerId', c.req.header('X-Dev-Player') ?? '');
  await next();
};
app.use('/v1/state', fakeSession, banCheck);
app.use('/v1/cmd', fakeSession, banCheck);
app.route('/v1', playerRoutes);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
app.put('/test/kv', async c => {
  await c.env.CONTENT.put(c.req.query('key') ?? '', await c.req.text());
  return c.json({ ok: true });
});
app.get('/test/kv', async c => c.json({ value: await c.env.CONTENT.get(c.req.query('key') ?? '') }));

export default app;
