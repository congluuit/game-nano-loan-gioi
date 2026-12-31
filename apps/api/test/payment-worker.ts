// Worker tối thiểu cho payment.test.ts: /v1/pay/* thật trên D1 cục bộ, phiên giả qua header X-Dev-Player (playerId dev_<id>),
// hàng đợi PURCHASES thay bằng bộ ghi trong bộ nhớ (enqueuePurchase thật đẩy vào đó). Đường chỉ cho test:
//   GET  /test/grants              -> PurchaseMessage[]  các tin đã đẩy cấp
//   POST /test/grant-fail?on=1|0   -> {}                 bật thì hàng đợi ném lỗi (thử đẩy lại khi webhook lặp)
//   POST /test/expire?order=<id>   -> {}                 đẩy hạn đơn về quá khứ
import { Hono } from 'hono';
import type { AppEnv, Env, PurchaseMessage } from '../src/env';
import { paymentRoutes } from '../src/routes/payment';
import { onError, onNotFound } from '../src/routes/errors';

const grants: PurchaseMessage[] = [];
let failGrant = false;

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/pay/*', async (c, next) => {
  const p = c.req.path;
  if (p.startsWith('/v1/pay/webhook/') || p.startsWith('/v1/pay/fake/')) return next();
  const dev = c.req.header('X-Dev-Player');
  if (!dev) return c.json({ error: 'Chưa đăng nhập' }, 401);
  c.set('playerId', `dev_${dev}`);
  return next();
});
app.route('/v1', paymentRoutes);

app.get('/test/grants', c => c.json(grants));
app.post('/test/grant-fail', c => {
  failGrant = c.req.query('on') === '1';
  return c.json({});
});
app.post('/test/expire', async c => {
  await c.env.DB.prepare('UPDATE pay_orders SET expires_at = ? WHERE order_id = ?').bind(Date.now() - 1000, c.req.query('order') ?? '').run();
  return c.json({});
});

const queue = {
  async send(m: PurchaseMessage) {
    if (failGrant) throw new Error('hàng đợi hỏng (test)');
    grants.push(m);
  }
} as unknown as Queue<PurchaseMessage>;

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    return app.fetch(req, { ...env, PURCHASES: queue }, ctx);
  }
};
