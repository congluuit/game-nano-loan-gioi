// Worker tối thiểu cho refund.test.ts: đăng nhập khách thật, PlayerActor thật, D1 cục bộ,
// /v1/admin/purchases* gắn thẳng (bỏ Access, adminEmail cố định).
//   GET  /test/state?name=<playerId>   -> StateResponse
//   POST /test/grant (PurchaseMessage) -> GrantResult (grantPurchase, cả tin refund)
//   GET  /test/refund?tx=<txId>        -> dòng refunds hoặc null
import { Hono } from 'hono';
import type { AppEnv, PurchaseMessage } from '../src/env';
import { authRoutes } from '../src/auth';
import { onError, onNotFound } from '../src/routes/errors';
import { adminPurchaseRoutes } from '../src/routes/admin-purchases';
import { grantPurchase } from '../src/purchases/grant';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);
app.route('/v1/auth', authRoutes);
app.use('/v1/admin/*', async (c, next) => {
  c.set('adminEmail', 'qa@nanoxeptran.test');
  await next();
});
app.route('/v1', adminPurchaseRoutes);

app.get('/test/state', async c => {
  const stub = c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('name') ?? ''));
  return c.json(await stub.getState());
});
app.post('/test/grant', async c => c.json(await grantPurchase(c.env, await c.req.json<PurchaseMessage>())));
app.get('/test/refund', async c => c.json(await c.env.DB.prepare('SELECT * FROM refunds WHERE tx_id = ?1').bind(c.req.query('tx') ?? '').first()));

export default app;
