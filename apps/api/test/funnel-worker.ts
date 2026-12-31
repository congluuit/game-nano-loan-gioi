// Worker tối thiểu cho funnel.test.ts (funnels): /v1/state, /v1/cmd qua PlayerActor thật (ghi D1 phễu), route admin
// phễu sau requireAdmin (token dev). Lối riêng cho test:
//   POST /test/sql { sql, params? }                -> { results }
//   POST /test/variants { playerId, variants }      -> { written }   (gọi recordVariants như ab-flags sẽ gọi)
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { adminFunnelRoutes } from '../src/routes/admin-funnels';
import { playerRoutes } from '../src/routes/player';
import { recordVariants } from '../src/funnels/store';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminFunnelRoutes);
// Trang admin hỏi /me lúc đăng nhập (chạy worker này bằng wrangler dev để xem trang Phễu với người chơi giả).
app.get('/v1/admin/me', c => c.json({ email: 'dev' }));

const fakeSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('playerId', c.req.header('X-Dev-Player') ?? '');
  await next();
};
app.use('/v1/state', fakeSession);
app.use('/v1/cmd', fakeSession);
app.route('/v1', playerRoutes);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
app.post('/test/variants', async c => {
  const { playerId, variants } = await c.req.json<{ playerId: string; variants: Record<string, string> }>();
  return c.json({ written: await recordVariants(c.env.DB, playerId, variants) });
});

export default { fetch: app.fetch };
