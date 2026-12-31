// /v1/pay/*. Hợp đồng route ở @nxt/core net-payment.ts.
// Webhook /v1/pay/webhook/* và trang giả /v1/pay/fake/* không qua phiên (index.ts gắn requireSession cho phần còn lại).
//   POST /v1/pay/order { product, returnTo }   -> PayOrderResponse  400 gói lạ hay returnTo ngoài ALLOWED_ORIGINS, 503 chưa bật cổng
//   GET  /v1/pay/order/:id                     -> PayOrderView      đơn của người khác hay không có thì 404
//   POST /v1/pay/webhook/:gateway              -> gateway.webhookAck(...)  luồng chung ở payment/orders.ts handleWebhook
//   GET  /v1/pay/fake/checkout?order=          -> trang HTML "Thanh toán thử" (chỉ khi cổng đang bật là fake)
//   POST /v1/pay/fake/submit?order=&act=pay|cancel -> ký webhook giả, chạy handleWebhook, 303 về returnTo?pay=<orderId>
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { PayOrderResponse } from '@nxt/core';
import { monetizeTextOf } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { errorJson } from './errors';
import { getGateway } from '../payment/gateway';
import { createOrder, getOrder, handleWebhook, orderView, toGatewayOrder, viewStatus } from '../payment/orders';
import type { OrderRow } from '../payment/orders';
import { fakeWebhookRequest } from '../payment/fake';

export const paymentRoutes = new Hono<AppEnv>();

function apiBase(c: Context<AppEnv>): string {
  return (c.env.PUBLIC_API_URL || new URL(c.req.url).origin).replace(/\/+$/, '');
}

paymentRoutes.post('/pay/order', async c => {
  const gateway = getGateway(c.env);
  if (!gateway) return errorJson(c, 503, 'Chưa bật thanh toán web');
  let body: unknown = null;
  try {
    body = await c.req.json();
  } catch {
    body = null;
  }
  const b = (body && typeof body === 'object' ? body : {}) as { product?: unknown; returnTo?: unknown };
  if (typeof b.product !== 'string' || typeof b.returnTo !== 'string') return c.json({ error: 'Thiếu product hoặc returnTo', code: 'body' }, 400);
  const r = await createOrder(c.env, gateway, c.var.playerId, b.product, b.returnTo, Date.now());
  if (!r.ok) return c.json({ error: r.error, code: r.code }, r.status);
  let checkoutUrl: string;
  try {
    checkoutUrl = await gateway.checkoutUrl(c.env, toGatewayOrder(r.order), { apiBase: apiBase(c) });
  } catch (e) {
    console.error('pay: cổng không tạo được trang thanh toán', e);
    await c.env.DB.prepare("UPDATE pay_orders SET status = 'failed' WHERE order_id = ?").bind(r.order.order_id).run();
    return errorJson(c, 502, 'Cổng thanh toán không phản hồi');
  }
  const res: PayOrderResponse = { orderId: r.order.order_id, checkoutUrl, amountVnd: r.order.amount_vnd, expiresAt: r.order.expires_at };
  return c.json(res);
});

paymentRoutes.get('/pay/order/:id', async c => {
  const r = await getOrder(c.env.DB, c.req.param('id'));
  if (!r || r.player_id !== c.var.playerId) return errorJson(c, 404, 'Không có đơn này');
  return c.json(orderView(r, Date.now()));
});

paymentRoutes.post('/pay/webhook/:gateway', async c => {
  const gateway = getGateway(c.env);
  if (!gateway || gateway.id !== c.req.param('gateway')) return errorJson(c, 404, 'Cổng không bật');
  const o = await handleWebhook(c.env, gateway, c.req.raw, Date.now());
  if (!o.ok) console.log(`pay: webhook ${gateway.id} ${o.code} đơn ${o.orderId ?? '?'}`);
  return gateway.webhookAck(o);
});

// Cổng giả

const esc = (s: string) => s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;

function backUrl(r: OrderRow): string {
  const u = new URL(r.return_to);
  u.searchParams.set('pay', r.order_id);
  return u.toString();
}

function fakeOnly(env: Env): boolean {
  return getGateway(env)?.id === 'fake';
}

function page(title: string, inner: string): string {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#14181c;color:#e4e0d6;font:16px/1.5 system-ui,sans-serif;padding:16px;box-sizing:border-box}
.box{width:100%;max-width:380px;background:#1e252b;border:1px solid #39434b;border-radius:14px;padding:24px}
.tag{display:inline-block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#d9a86a;border:1px solid #6b5536;border-radius:6px;padding:2px 8px}
h1{font-size:20px;margin:12px 0 4px}.muted{color:#97a1a8;font-size:14px}
.amount{font-size:28px;font-weight:700;margin:16px 0}
.row{display:flex;gap:12px;margin-top:20px}form{flex:1;margin:0}
button,a.btn{display:block;width:100%;box-sizing:border-box;text-align:center;padding:12px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
.pay{background:#4f7a5c;color:#f2efe6;border:1px solid #5f8f6c}.cancel{background:transparent;color:#c9c3b6;border:1px solid #4a545c}
</style></head><body><main class="box"><span class="tag">Thanh toán thử</span>${inner}</main></body></html>`;
}

paymentRoutes.get('/pay/fake/checkout', async c => {
  if (!fakeOnly(c.env)) return errorJson(c, 404, 'Cổng giả không bật');
  const id = c.req.query('order') ?? '';
  const r = id ? await getOrder(c.env.DB, id) : null;
  if (!r || r.gateway !== 'fake') return c.html(page('Thanh toán thử', '<h1>Không có đơn này</h1>'), 404);
  const name = monetizeTextOf().products[r.product]?.name ?? r.product;
  const status = viewStatus(r, Date.now());
  const head = `<h1>${esc(name)}</h1><p class="muted">Mã đơn ${esc(r.order_id)}. Đây là cổng giả của bản thử, không trừ tiền thật.</p><div class="amount">${esc(vnd(r.amount_vnd))}</div>`;
  if (status !== 'created') {
    const label: Record<string, string> = { paid: 'Đơn đã thanh toán.', failed: 'Đơn đã hủy.', expired: 'Đơn đã hết hạn.' };
    return c.html(page('Thanh toán thử', `${head}<p>${esc(label[status] ?? status)}</p><a class="btn cancel" href="${esc(backUrl(r))}">Quay về game</a>`));
  }
  const act = (a: string) => `/v1/pay/fake/submit?order=${encodeURIComponent(r.order_id)}&act=${a}`;
  return c.html(page('Thanh toán thử', `${head}<div class="row">
<form method="post" action="${esc(act('cancel'))}"><button class="cancel" type="submit">Hủy</button></form>
<form method="post" action="${esc(act('pay'))}"><button class="pay" type="submit">Trả tiền</button></form></div>`));
});

paymentRoutes.post('/pay/fake/submit', async c => {
  if (!fakeOnly(c.env)) return errorJson(c, 404, 'Cổng giả không bật');
  const gateway = getGateway(c.env)!;
  const r = await getOrder(c.env.DB, c.req.query('order') ?? '');
  if (!r || r.gateway !== 'fake') return errorJson(c, 404, 'Không có đơn này');
  const paid = c.req.query('act') === 'pay';
  const req = await fakeWebhookRequest(c.env, `${apiBase(c)}/v1/pay/webhook/fake`, {
    orderId: r.order_id,
    txId: `t${Date.now().toString(36)}${r.order_id.slice(-6)}`,
    paid,
    amountVnd: r.amount_vnd
  });
  const o = await handleWebhook(c.env, gateway, req, Date.now());
  if (!o.ok) console.log(`pay: cổng giả ${o.code} đơn ${r.order_id}`);
  return c.redirect(backUrl(r), 303);
});
