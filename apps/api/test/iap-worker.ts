// Worker tối thiểu cho iap.test.ts: đăng nhập khách thật, /v1/iap/* như index.ts (webhook không phiên), PlayerActor thật,
// D1 cục bộ. Không gắn PURCHASES nên webhook cấp thẳng (enqueuePurchase); hàng đợi thử qua /test/queue gọi queue() với lô giả.
//   GET  /test/state?name=<playerId>          -> StateResponse
//   GET  /test/purchase?tx=<txId>             -> dòng purchases hoặc null
//   POST /test/queue?queue=<tên>&attempts=<n> (PurchaseMessage[]) -> { acked: string[], retried: string[] } (tên kết thúc -dlq là
//                                                hàng đợi chết)
//   POST /test/stuck?now=<ms>                  -> { n } (watchStuckPurchases, cron soát biên lai kẹt)
//   POST /test/grant (PurchaseMessage) -> GrantResult (grantPurchase trực tiếp, như web-payment gọi)
import { Hono } from 'hono';
import type { AppEnv, Env, PurchaseMessage } from '../src/env';
import { authRoutes, requireSession } from '../src/auth';
import { iapRoutes } from '../src/routes/iap';
import { onError, onNotFound } from '../src/routes/errors';
import { grantPurchase } from '../src/purchases/grant';
import { queue } from '../src/queue';
import { watchStuckPurchases } from '../src/purchases/watch';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);
app.route('/v1/auth', authRoutes);
app.use('/v1/iap/*', (c, next) => (c.req.path === '/v1/iap/revenuecat' ? next() : requireSession(c, next)));
app.route('/v1', iapRoutes);

app.get('/test/state', async c => {
  const stub = c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('name') ?? ''));
  return c.json(await stub.getState());
});
app.get('/test/purchase', async c => {
  return c.json(await c.env.DB.prepare('SELECT * FROM purchases WHERE tx_id = ?1').bind(c.req.query('tx') ?? '').first());
});
app.post('/test/grant', async c => c.json(await grantPurchase(c.env, await c.req.json<PurchaseMessage>())));
app.post('/test/queue', async c => {
  const msgs = await c.req.json<PurchaseMessage[]>();
  const acked: string[] = [];
  const retried: string[] = [];
  const messages = msgs.map((body, i) => ({
    id: String(i), timestamp: new Date(), attempts: Number(c.req.query('attempts') ?? 1), body,
    ack: () => { acked.push(body.txId); },
    retry: () => { retried.push(body.txId); }
  }));
  const batch = { queue: c.req.query('queue') ?? 'test', messages, ackAll() {}, retryAll() {} } as unknown as MessageBatch<PurchaseMessage>;
  await queue(batch, c.env as Env, c.executionCtx as ExecutionContext);
  return c.json({ acked, retried });
});
app.post('/test/stuck', async c => c.json({ n: await watchStuckPurchases(c.env, Number(c.req.query('now') ?? Date.now())) }));

export default app;
