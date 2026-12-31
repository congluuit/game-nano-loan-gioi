// /v1/iap/*. Hợp đồng route ở @nxt/core net-iap.ts.
// Webhook RevenueCat không qua phiên (index.ts gắn requireSession cho mọi /v1/iap/* trừ /v1/iap/revenuecat).
//   POST /iap/revenuecat: kiểm Authorization (secret REVENUECAT_WEBHOOK_AUTH; chưa đặt là 503 để RevenueCat gửi lại sau),
//     đọc sự kiện (iap/revenuecat.ts), cấp hay hoàn tiền thì đẩy hàng đợi PURCHASES (purchases/grant.ts enqueuePurchase), trả 200.
//     Đẩy hàng đợi lỗi thì 500 để RevenueCat gửi lại (txId trùng không cấp hai lần).
//   GET /iap/status?txId=: trạng thái biên lai của chính người chơi (purchaseStatus), txId trần hay có "rc:".
//   GET /iap/products: online/iap.json cho game.
import { Hono } from 'hono';
import type { IapProductsResponse, IapStatusResponse, IapWebhookResponse } from '@nxt/core';
import { onlineIap } from '@nxt/data';
import type { AppEnv } from '../env';
import { decideRevenueCat, rcAuthOk } from '../iap/revenuecat';
import { enqueuePurchase, purchaseStatus } from '../purchases/grant';
import { errorJson } from './errors';

export const iapRoutes = new Hono<AppEnv>();

iapRoutes.post('/iap/revenuecat', async c => {
  const secret = c.env.REVENUECAT_WEBHOOK_AUTH ?? '';
  if (!secret) return errorJson(c, 503, 'Chưa cấu hình webhook RevenueCat');
  if (!rcAuthOk(c.req.header('Authorization'), secret)) return errorJson(c, 401, 'Sai Authorization');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return errorJson(c, 400, 'Thân không phải JSON');
  }
  const d = decideRevenueCat(body, Date.now());
  const project = c.env.REVENUECAT_PROJECT || 'revenuecat';
  if (d.action === 'ignored') {
    console.log(`iap ${project}: bỏ qua ${d.event}: ${d.reason}`);
    return c.json<IapWebhookResponse>({ ok: true, action: 'ignored', reason: d.reason });
  }
  try {
    await enqueuePurchase(c.env, d.msg);
  } catch (e) {
    console.error(`iap ${project}: không đẩy được ${d.msg.txId}: ${e instanceof Error ? e.message : String(e)}`);
    return errorJson(c, 500, 'Không ghi được giao dịch, gửi lại sau');
  }
  console.log(`iap ${project}: ${d.event} ${d.msg.txId} ${d.msg.product} ${d.msg.playerId}${d.sandbox ? ' (sandbox)' : ''}`);
  return c.json<IapWebhookResponse>({ ok: true, action: d.action === 'refund' ? 'refund' : 'queued' });
});

iapRoutes.get('/iap/status', async c => {
  const txId = (c.req.query('txId') ?? '').trim();
  if (!txId || txId.length > 200) return errorJson(c, 400, 'Thiếu txId');
  const r = await purchaseStatus(c.env.DB, c.get('playerId'), txId, ['rc:']);
  const out: IapStatusResponse = { txId: r.txId, status: r.status };
  if (r.product) out.product = r.product;
  if (r.error) out.error = r.error;
  return c.json(out);
});

iapRoutes.get('/iap/products', c => c.json<IapProductsResponse>({ products: onlineIap.products }));

iapRoutes.all('/iap/*', c => errorJson(c, 404, 'Không có route này'));
