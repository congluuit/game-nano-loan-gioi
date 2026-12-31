// Đơn hàng thanh toán web trên D1 (bảng pay_orders, migration 0010) và luồng chung của mọi cổng.
//   createOrder: giá lấy từ products.json phía server, hạn theo online/payment.json orderMinutes.
//   handleWebhook: cổng kiểm chữ ký (401), đơn phải có (404), số tiền khớp (400), chưa hết hạn (410), chỉ chuyển created sang
//     paid một lần (UPDATE có điều kiện), rồi enqueuePurchase với txId "<cổng>:<mã của cổng>". Webhook lặp lại khi đơn đã paid
//     thì không cấp nữa, trừ khi lần trước đẩy cấp lỗi (granted_at trống) thì đẩy lại; grant tự chống trùng theo txId.
import { onlinePayment, productById } from '@nxt/data';
import { defaultContent } from '@nxt/core';
import type { PayOrderStatus, PayOrderView } from '@nxt/core';
import type { Env } from '../env';
import { enqueuePurchase } from '../purchases/grant';
import type { GatewayOrder, PaymentGateway, WebhookOutcome } from './gateway';
import { WebhookSignatureError } from './sign';
import { roleServerSql } from '../account/roles';

export interface OrderRow {
  order_id: string;
  player_id: string;
  product: string;
  amount_vnd: number;
  gateway: string;
  status: PayOrderStatus;
  return_to: string;
  created_at: number;
  expires_at: number;
  gateway_tx: string | null;
  paid_at: number | null;
  granted_at: number | null;
  grant_error: string | null;
}

export type Enqueue = typeof enqueuePurchase;

export function toGatewayOrder(r: OrderRow): GatewayOrder {
  return {
    orderId: r.order_id,
    playerId: r.player_id,
    product: r.product,
    amountVnd: r.amount_vnd,
    returnTo: r.return_to,
    createdAt: r.created_at,
    expiresAt: r.expires_at
  };
}

/** Trạng thái người chơi thấy: đơn created quá hạn hiện là expired dù chưa ghi lại. */
export function viewStatus(r: OrderRow, now: number): PayOrderStatus {
  return r.status === 'created' && now > r.expires_at ? 'expired' : r.status;
}

export function orderView(r: OrderRow, now: number): PayOrderView {
  return { orderId: r.order_id, product: r.product, status: viewStatus(r, now), amountVnd: r.amount_vnd };
}

export async function getOrder(db: D1Database, orderId: string): Promise<OrderRow | null> {
  return db.prepare('SELECT * FROM pay_orders WHERE order_id = ?').bind(orderId).first<OrderRow>();
}

function newOrderId(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return `po_${s}`;
}

/** Origin của returnTo phải thuộc ALLOWED_ORIGINS (chặn chuyển hướng mở sang trang lạ). */
export function returnToAllowed(env: Env, returnTo: string): boolean {
  let origin: string;
  try {
    const u = new URL(returnTo);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    origin = u.origin;
  } catch {
    return false;
  }
  return (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean).includes(origin);
}

export type CreateOrderResult = { ok: true; order: OrderRow } | { ok: false; status: 400; error: string; code: string };

export async function createOrder(
  env: Env,
  gateway: PaymentGateway,
  playerId: string,
  product: string,
  returnTo: string,
  now: number
): Promise<CreateOrderResult> {
  const def = productById(product, defaultContent().products);
  if (!def) return { ok: false, status: 400, error: 'Không có gói này', code: 'product' };
  if (!returnToAllowed(env, returnTo)) return { ok: false, status: 400, error: 'Trang quay về không hợp lệ', code: 'return_to' };
  const order: OrderRow = {
    order_id: newOrderId(),
    player_id: playerId,
    product: def.id,
    amount_vnd: def.price,
    gateway: gateway.id,
    status: 'created',
    return_to: returnTo,
    created_at: now,
    expires_at: now + onlinePayment.orderMinutes * 60_000,
    gateway_tx: null,
    paid_at: null,
    granted_at: null,
    grant_error: null
  };
  await env.DB.prepare(
    // server_id theo nhân vật (bảng roles) để lọc và xóa đơn theo máy chủ.
    `INSERT INTO pay_orders (order_id, player_id, product, amount_vnd, gateway, status, return_to, created_at, expires_at, server_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ${roleServerSql('?2')})`
  )
    .bind(order.order_id, order.player_id, order.product, order.amount_vnd, order.gateway, order.status, order.return_to, order.created_at, order.expires_at)
    .run();
  return { ok: true, order };
}

const out = (status: WebhookOutcome['status'], code: WebhookOutcome['code'], message: string, orderId?: string, extra: Partial<WebhookOutcome> = {}): WebhookOutcome => ({
  ok: status === 200,
  status,
  code,
  message,
  orderId,
  ...extra
});

async function grant(env: Env, gateway: PaymentGateway, r: OrderRow, txId: string, at: number, enqueue: Enqueue): Promise<WebhookOutcome> {
  let error: string | undefined;
  try {
    const g = await enqueue(env, {
      playerId: r.player_id,
      product: r.product,
      txId: `${gateway.id}:${txId}`,
      source: gateway.id === 'fake' ? 'fake' : 'web',
      amountVnd: r.amount_vnd,
      at
    });
    if (!g.ok) error = g.error ?? 'Cấp quyền lợi lỗi';
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  if (error) {
    await env.DB.prepare('UPDATE pay_orders SET grant_error = ? WHERE order_id = ?').bind(error.slice(0, 300), r.order_id).run();
    console.error(`pay: cấp lỗi đơn ${r.order_id}: ${error}`);
    return out(500, 'grant_error', 'Chưa cấp được quyền lợi, cổng gửi lại sau', r.order_id, { retry: true });
  }
  await env.DB.prepare('UPDATE pay_orders SET granted_at = ?, grant_error = NULL WHERE order_id = ?').bind(Date.now(), r.order_id).run();
  return out(200, 'ok', 'Đã nhận', r.order_id);
}

/** Xử lý webhook của cổng; không ném lỗi, mọi kết quả thành WebhookOutcome để cổng trả lời theo kiểu của nó. */
export async function handleWebhook(
  env: Env,
  gateway: PaymentGateway,
  req: Request,
  now: number,
  enqueue: Enqueue = enqueuePurchase
): Promise<WebhookOutcome> {
  let w;
  try {
    w = await gateway.parseWebhook(env, req);
  } catch (e) {
    if (e instanceof WebhookSignatureError) return out(401, 'bad_signature', e.message);
    return out(400, 'bad_body', e instanceof Error ? e.message : 'Thân webhook lỗi');
  }
  const r = await getOrder(env.DB, w.orderId);
  if (!r || r.gateway !== gateway.id) return out(404, 'not_found', 'Không có đơn này', w.orderId);

  if (r.status === 'paid') {
    if (r.gateway_tx !== w.gatewayTxId) return out(409, 'state', 'Đơn đã thanh toán bằng giao dịch khác', r.order_id);
    if (r.granted_at === null) return grant(env, gateway, r, w.gatewayTxId, r.paid_at ?? now, enqueue);
    return out(200, 'duplicate', 'Đã xử lý trước đó', r.order_id);
  }
  if (r.status !== 'created') return out(409, 'state', `Đơn đã ở trạng thái ${r.status}`, r.order_id);

  if (!w.paid) {
    await env.DB.prepare("UPDATE pay_orders SET status = 'failed', gateway_tx = ? WHERE order_id = ? AND status = 'created'").bind(w.gatewayTxId, r.order_id).run();
    return out(200, 'failed', 'Đã ghi đơn thất bại', r.order_id);
  }
  if (w.amountVnd !== r.amount_vnd) {
    console.error(`pay: đơn ${r.order_id} lệch tiền ${w.amountVnd} khác ${r.amount_vnd}`);
    return out(400, 'amount_mismatch', 'Số tiền không khớp đơn', r.order_id);
  }
  if (now > r.expires_at) {
    await env.DB.prepare("UPDATE pay_orders SET status = 'expired' WHERE order_id = ? AND status = 'created'").bind(r.order_id).run();
    console.error(`pay: đơn ${r.order_id} trả sau hạn, cần đối soát hoàn tiền (gateway_tx ${w.gatewayTxId})`);
    return out(410, 'expired', 'Đơn đã hết hạn', r.order_id);
  }

  // Chỉ một webhook thắng được bước created sang paid; webhook song song thua thì coi như trùng.
  let changes = 0;
  try {
    const res = await env.DB.prepare("UPDATE pay_orders SET status = 'paid', gateway_tx = ?, paid_at = ? WHERE order_id = ? AND status = 'created'")
      .bind(w.gatewayTxId, now, r.order_id)
      .run();
    changes = res.meta.changes ?? 0;
  } catch {
    // Trùng (gateway, gateway_tx) với đơn khác: cùng một giao dịch không trả cho hai đơn.
    return out(409, 'state', 'Mã giao dịch đã dùng cho đơn khác', r.order_id);
  }
  if (changes !== 1) return out(200, 'duplicate', 'Đã xử lý trước đó', r.order_id);
  return grant(env, gateway, { ...r, status: 'paid', gateway_tx: w.gatewayTxId, paid_at: now }, w.gatewayTxId, now, enqueue);
}
