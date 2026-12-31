// Worker tối thiểu cho experiment.test.ts: GET /v1/experiments, /v1/state, /v1/cmd với phiên giả
// (X-Dev-Player), route admin thử nghiệm sau requireAdmin (token dev), cấp gói qua grantPurchase như webhook thật. Lối riêng:
//   POST /test/sql { sql, params? }   -> { results }
//   POST /test/grant PurchaseMessage  -> GrantResult
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, PurchaseMessage } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { adminExperimentRoutes, experimentRoutes } from '../src/routes/experiments';
import { playerRoutes } from '../src/routes/player';
import { grantPurchase } from '../src/purchases/grant';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminExperimentRoutes);
app.get('/v1/admin/me', c => c.json({ email: 'dev' }));

const fakeSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('playerId', c.req.header('X-Dev-Player') ?? '');
  await next();
};
app.use('/v1/experiments', fakeSession);
app.use('/v1/state', fakeSession);
app.use('/v1/cmd', fakeSession);
app.route('/v1', experimentRoutes);
app.route('/v1', playerRoutes);

app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
app.post('/test/grant', async c => c.json(await grantPurchase(c.env, await c.req.json<PurchaseMessage>())));

export default { fetch: app.fetch };
