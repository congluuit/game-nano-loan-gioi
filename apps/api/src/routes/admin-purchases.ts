// /v1/admin/purchases*. Đã qua adminCors, requireAdmin ở index.ts. Hợp đồng route và
// kiểu ở @nxt/core net-receipts.ts.
//   Danh sách: biên lai D1 purchases (trừ dòng cấp lại của admin, gắn vào biên lai gốc) cộng đơn web pay_orders chưa có biên lai
//   (txId "order:<orderId>"). Lọc status, player (playerId đúng), days (1 tới 90, mặc định 7), source (iap, web), server (máy chủ
//   của nhân vật qua bảng roles).
//   Cấp lại (regrant), chống trùng:
//     - biên lai pending (DO lỗi tạm, hàng đợi bỏ cuộc): chạy lại grantPurchase đúng tin gốc (txId gốc, DO tự chống trùng);
//     - biên lai failed (core từ chối, người chơi chưa có lúc đó...): cấp bằng txId "admin:re<n>:<txId gốc>", n là số lần thử
//       trước cộng 1 (tối đa 5), số tiền 0 để doanh thu không đếm hai lần. Hai admin bấm cùng lúc ra cùng txId nên chỉ cấp một lần;
//       đã có lần cấp lại thành công thì trả duplicate;
//     - đơn web đã trả mà chưa có biên lai: grantPurchase với txId "<cổng>:<mã cổng>" như webhook.
//     Cấp xong ghi granted_at của đơn web. Biên lai đã hoàn tiền thì không cấp lại.
//   Hoàn tay (refund): ghi refunded_at rồi thu hồi (purchases/refund.ts), dùng cho đơn web hay khi cửa hàng không gửi sự kiện.
//   Mỗi thao tác ghi admin_audit: purchase_regrant, purchase_refund (target là txId gốc).
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AdminAuditRow, AdminPurchaseAction, AdminPurchaseDetail, AdminPurchaseList, AdminPurchaseRow, AdminPurchaseSource, AdminPurchaseStatus } from '@nxt/core';
import type { AppEnv, Env, PurchaseMessage } from '../env';
import { writeAudit } from '../admin/audit';
import { checkText, jsonBody } from '../admin/validate';
import { playerInServerSql, serverQuery } from '../admin/server-filter';
import { grantPurchase, knownProduct } from '../purchases/grant';
import type { PurchaseRow } from '../purchases/grant';
import { REGRANT_MAX, refundInfo, refundPurchase, regrantTxId, regrantTxIds } from '../purchases/refund';
import type { RefundDbRow } from '../purchases/refund';
import type { OrderRow } from '../payment/orders';
import { ApiError } from './errors';

export const adminPurchaseRoutes = new Hono<AppEnv>();

const DAY = 86_400_000;
const LIST_MAX = 300;
const TX_MAX = 200;
const ORDER_PREFIX = 'order:';
const STATUSES: ReadonlySet<string> = new Set(['granted', 'pending', 'failed', 'refunded', 'unpaid']);

const actor = (c: Context<AppEnv>) => c.var.adminEmail ?? 'unknown';

export const sourceOf = (raw: string): AdminPurchaseSource => (raw === 'revenuecat' ? 'iap' : raw === 'beta' ? 'beta' : 'web');
const REGRANT_RE = /^admin:re(\d+):(.+)$/;

/** Mã biên lai của đơn web đã trả (trùng txId mà payment/orders.ts gửi cấp). */
const orderTx = (o: OrderRow) => (o.gateway_tx ? `${o.gateway}:${o.gateway_tx}` : '');

interface Bundle {
  p: PurchaseRow | null;
  order: OrderRow | null;
  refund: RefundDbRow | null;
  /** Các lần cấp lại, n tăng dần. */
  regrants: PurchaseRow[];
}

export function toAdminRow(b: Bundle): AdminPurchaseRow {
  const { p, order, refund } = b;
  const last = b.regrants[b.regrants.length - 1];
  const regrantOk = b.regrants.some(r => r.status === 'granted');
  if (p) {
    const refunded = p.refunded_at !== null;
    let status: AdminPurchaseStatus = refunded ? 'refunded' : p.status === 'granted' || regrantOk ? 'granted' : p.status === 'failed' ? 'failed' : 'pending';
    if (!refunded && p.status === 'pending' && order && order.granted_at === null && order.grant_error) status = 'failed';
    const row: AdminPurchaseRow = {
      txId: p.tx_id,
      source: sourceOf(p.source),
      rawSource: p.source,
      playerId: p.player_id,
      product: p.product,
      amountVnd: Number(p.amount_vnd),
      at: Number(p.at),
      status,
      error: p.error || order?.grant_error || '',
      refundedAt: p.refunded_at === null ? null : Number(p.refunded_at),
      refund: refund ? refundInfo(refund) : null,
      canRegrant: !refunded && !regrantOk && p.status !== 'granted' && knownProduct(p.product) && b.regrants.length < REGRANT_MAX,
      canRefund: !refunded
    };
    if (order) Object.assign(row, { orderId: order.order_id, orderStatus: order.status, gateway: order.gateway });
    if (last) {
      row.regrantTxId = last.tx_id;
      row.regrantStatus = regrantOk ? 'granted' : last.status;
      if (!regrantOk && last.error) row.regrantError = last.error;
    }
    return row;
  }
  const o = order!;
  const paid = o.status === 'paid';
  return {
    txId: ORDER_PREFIX + o.order_id,
    source: 'web',
    rawSource: o.gateway === 'fake' ? 'fake' : 'web',
    playerId: o.player_id,
    product: o.product,
    amountVnd: Number(o.amount_vnd),
    at: Number(o.paid_at ?? o.created_at),
    status: !paid ? 'unpaid' : o.granted_at !== null ? 'granted' : o.grant_error ? 'failed' : 'pending',
    error: o.grant_error ?? (paid ? '' : `đơn ${o.status}`),
    refundedAt: null,
    refund: null,
    orderId: o.order_id,
    orderStatus: o.status,
    gateway: o.gateway,
    canRegrant: paid && o.granted_at === null && !!o.gateway_tx,
    canRefund: false
  };
}

function regrantsOf(rows: PurchaseRow[]): Map<string, PurchaseRow[]> {
  const m = new Map<string, PurchaseRow[]>();
  for (const r of rows) {
    const x = REGRANT_RE.exec(r.tx_id);
    if (!x) continue;
    const list = m.get(x[2]!) ?? [];
    list.push(r);
    m.set(x[2]!, list);
  }
  for (const list of m.values()) list.sort((a, b) => Number(REGRANT_RE.exec(a.tx_id)![1]) - Number(REGRANT_RE.exec(b.tx_id)![1]));
  return m;
}

export interface ListQuery {
  status?: AdminPurchaseStatus;
  player?: string;
  days: number;
  source?: AdminPurchaseSource;
  /** Chỉ biên lai của nhân vật thuộc máy chủ này (bộ chọn máy chủ của admin). */
  server?: string;
}

export async function listPurchases(env: Env, q: ListQuery, now = Date.now()): Promise<AdminPurchaseList> {
  const since = now - q.days * DAY;
  const args: unknown[] = [since];
  let byPlayer = '';
  if (q.player) {
    args.push(q.player);
    byPlayer += ` AND player_id = ?${args.length}`;
  }
  if (q.server) {
    args.push(q.server);
    byPlayer += ` AND ${playerInServerSql('player_id', `?${args.length}`)}`;
  }
  const [ps, rf, os] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM purchases WHERE at >= ?1${byPlayer} ORDER BY at DESC LIMIT ${LIST_MAX * 2 + 1}`).bind(...args),
    env.DB.prepare(`SELECT * FROM refunds WHERE tx_id IN (SELECT tx_id FROM purchases WHERE at >= ?1${byPlayer} AND refunded_at IS NOT NULL)`).bind(...args),
    env.DB.prepare(`SELECT * FROM pay_orders WHERE created_at >= ?1${byPlayer} ORDER BY created_at DESC LIMIT ${LIST_MAX + 1}`).bind(...args)
  ]);
  const purchases = (ps!.results ?? []) as unknown as PurchaseRow[];
  const refunds = new Map(((rf!.results ?? []) as unknown as RefundDbRow[]).map(r => [r.tx_id, r]));
  const orders = (os!.results ?? []) as unknown as OrderRow[];
  const regrants = regrantsOf(purchases.filter(p => p.source === 'admin'));
  const orderByTx = new Map(orders.filter(o => o.gateway_tx).map(o => [orderTx(o), o]));
  const used = new Set<string>();

  const rows: AdminPurchaseRow[] = [];
  for (const p of purchases) {
    if (p.source === 'admin' && REGRANT_RE.test(p.tx_id)) continue;
    const order = orderByTx.get(p.tx_id) ?? null;
    if (order) used.add(order.order_id);
    rows.push(toAdminRow({ p, order, refund: refunds.get(p.tx_id) ?? null, regrants: regrants.get(p.tx_id) ?? [] }));
  }
  for (const o of orders) if (!used.has(o.order_id)) rows.push(toAdminRow({ p: null, order: o, refund: null, regrants: [] }));

  const shown = rows
    .filter(r => (!q.status || r.status === q.status) && (!q.source || r.source === q.source))
    .sort((a, b) => b.at - a.at);
  const truncated = shown.length > LIST_MAX || purchases.length > LIST_MAX * 2 || orders.length > LIST_MAX;
  return { rows: shown.slice(0, LIST_MAX), since, truncated };
}

async function loadBundle(env: Env, txId: string): Promise<Bundle | null> {
  if (txId.startsWith(ORDER_PREFIX)) {
    const order = await env.DB.prepare('SELECT * FROM pay_orders WHERE order_id = ?1').bind(txId.slice(ORDER_PREFIX.length)).first<OrderRow>();
    if (!order) return null;
    // Đơn đã có biên lai thì xem theo biên lai.
    if (order.gateway_tx) {
      const b = await loadBundle(env, orderTx(order));
      if (b) return b;
    }
    return { p: null, order, refund: null, regrants: [] };
  }
  const ids = regrantTxIds(txId);
  const cut = txId.indexOf(':');
  const [p, rf, rg, od] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM purchases WHERE tx_id = ?1').bind(txId),
    env.DB.prepare('SELECT * FROM refunds WHERE tx_id = ?1').bind(txId),
    env.DB.prepare(`SELECT * FROM purchases WHERE tx_id IN (${ids.map((_, i) => `?${i + 1}`).join(', ')})`).bind(...ids),
    env.DB.prepare('SELECT * FROM pay_orders WHERE gateway = ?1 AND gateway_tx = ?2').bind(cut > 0 ? txId.slice(0, cut) : '', cut > 0 ? txId.slice(cut + 1) : '')
  ]);
  const purchase = ((p!.results ?? [])[0] ?? null) as PurchaseRow | null;
  if (!purchase) return null;
  return {
    p: purchase,
    refund: ((rf!.results ?? [])[0] ?? null) as RefundDbRow | null,
    regrants: regrantsOf((rg!.results ?? []) as unknown as PurchaseRow[]).get(txId) ?? [],
    order: ((od!.results ?? [])[0] ?? null) as OrderRow | null
  };
}

function checkTxParam(raw: string | undefined): string {
  const tx = (raw ?? '').trim();
  if (!tx || tx.length > TX_MAX) throw new ApiError(400, 'Mã biên lai không hợp lệ');
  return tx;
}

async function mustLoad(env: Env, txId: string): Promise<Bundle> {
  const b = await loadBundle(env, txId);
  if (!b) throw new ApiError(404, 'Không có biên lai này');
  return b;
}

const keyOf = (b: Bundle) => (b.p ? b.p.tx_id : ORDER_PREFIX + b.order!.order_id);

async function markOrderGranted(env: Env, order: OrderRow | null): Promise<void> {
  if (!order) return;
  await env.DB.prepare('UPDATE pay_orders SET granted_at = ?1, grant_error = NULL WHERE order_id = ?2 AND granted_at IS NULL').bind(Date.now(), order.order_id).run();
}

/** Cấp lại một biên lai cấp lỗi (luật ở đầu file). Trả txId đã dùng và kết quả. */
export async function regrant(env: Env, b: Bundle): Promise<{ txId: string; ok: boolean; duplicate?: boolean; error?: string }> {
  const p = b.p;
  if (!p) {
    const o = b.order!;
    if (o.status !== 'paid' || !o.gateway_tx) throw new ApiError(409, 'Đơn chưa thanh toán, không có gì để cấp');
    if (o.granted_at !== null) return { txId: orderTx(o), ok: true, duplicate: true };
    const txId = orderTx(o);
    const r = await grantPurchase(env, { playerId: o.player_id, product: o.product, txId, source: o.gateway === 'fake' ? 'fake' : 'web', amountVnd: Number(o.amount_vnd), at: Number(o.paid_at ?? o.created_at) });
    if (r.ok) await markOrderGranted(env, o);
    return { txId, ...r };
  }
  if (p.refunded_at !== null) throw new ApiError(409, 'Biên lai đã hoàn tiền, không cấp lại');
  const done = b.regrants.find(r => r.status === 'granted');
  if (p.status === 'granted' || done) return { txId: done?.tx_id ?? p.tx_id, ok: true, duplicate: true };
  let r;
  let txId: string;
  if (p.status === 'pending') {
    txId = p.tx_id;
    r = await grantPurchase(env, { playerId: p.player_id, product: p.product, txId, source: p.source as PurchaseMessage['source'], amountVnd: Number(p.amount_vnd), at: Number(p.at) });
  } else {
    const waiting = b.regrants.find(x => x.status === 'pending');
    if (!waiting && b.regrants.length >= REGRANT_MAX) throw new ApiError(409, `Đã thử cấp lại ${REGRANT_MAX} lần, xử lý tay (gửi thư bù)`);
    txId = waiting?.tx_id ?? regrantTxId(b.regrants.length + 1, p.tx_id);
    if (txId.length > TX_MAX) throw new ApiError(400, 'Mã biên lai quá dài để cấp lại');
    r = await grantPurchase(env, { playerId: p.player_id, product: p.product, txId, source: 'admin', amountVnd: 0, at: Number(p.at) });
  }
  if (r.ok) await markOrderGranted(env, b.order);
  return { txId, ...r };
}

function parseQuery(c: Context<AppEnv>): ListQuery {
  const status = c.req.query('status') ?? '';
  const source = c.req.query('source') ?? '';
  const player = (c.req.query('player') ?? '').trim();
  const daysRaw = Number(c.req.query('days') ?? 7);
  if (status && !STATUSES.has(status)) throw new ApiError(400, 'status không hợp lệ');
  if (source && source !== 'iap' && source !== 'web') throw new ApiError(400, 'source không hợp lệ');
  if (player.length > 200) throw new ApiError(400, 'player quá dài');
  const days = Number.isFinite(daysRaw) ? Math.min(90, Math.max(1, Math.floor(daysRaw))) : 7;
  const server = serverQuery(c);
  return {
    days, ...(status ? { status: status as AdminPurchaseStatus } : {}), ...(source ? { source: source as AdminPurchaseSource } : {}), ...(player ? { player } : {}),
    ...(server ? { server } : {})
  };
}

adminPurchaseRoutes.get('/admin/purchases', async c => c.json<AdminPurchaseList>(await listPurchases(c.env, parseQuery(c))));

adminPurchaseRoutes.get('/admin/purchases/:txId', async c => {
  const b = await mustLoad(c.env, checkTxParam(c.req.param('txId')));
  const key = keyOf(b);
  const { results } = await c.env.DB.prepare('SELECT id, at, actor, action, target, detail FROM admin_audit WHERE target = ?1 ORDER BY id DESC LIMIT 50')
    .bind(key)
    .all<AdminAuditRow>();
  const out: AdminPurchaseDetail = {
    row: toAdminRow(b),
    raw: { purchase: b.p, order: b.order, refund: b.refund, regrants: b.regrants },
    audit: results.map(r => ({ ...r, id: Number(r.id), at: Number(r.at) }))
  };
  return c.json(out);
});

adminPurchaseRoutes.post('/admin/purchases/:txId/regrant', async c => {
  const body = await jsonBody(c.req);
  const reason = checkText(body['reason'], 'reason', 300, false);
  const b = await mustLoad(c.env, checkTxParam(c.req.param('txId')));
  const key = keyOf(b);
  const r = await regrant(c.env, b);
  if (!r.duplicate) await writeAudit(c.env.DB, actor(c), 'purchase_regrant', key, { regrantTxId: r.txId, ok: r.ok, ...(r.error ? { error: r.error } : {}), ...(reason ? { reason } : {}) });
  if (!r.ok) throw new ApiError(409, `Cấp lại không được: ${r.error ?? 'không rõ'}`);
  const out: AdminPurchaseAction = { ok: true, row: toAdminRow(await mustLoad(c.env, key)), regrantTxId: r.txId, ...(r.duplicate ? { duplicate: true } : {}) };
  return c.json(out);
});

adminPurchaseRoutes.post('/admin/purchases/:txId/refund', async c => {
  const body = await jsonBody(c.req);
  const reason = checkText(body['reason'], 'reason', 300, true);
  const b = await mustLoad(c.env, checkTxParam(c.req.param('txId')));
  const p = b.p;
  if (!p) throw new ApiError(409, 'Đơn chưa có biên lai, không có gì để hoàn');
  const now = Date.now();
  await c.env.DB.prepare('UPDATE purchases SET refunded_at = COALESCE(refunded_at, ?2), updated_at = ?2 WHERE tx_id = ?1').bind(p.tx_id, now).run();
  // Lần cấp lại thành công cũng là quyền lợi của biên lai này: refundPurchase thu cả nó (mỗi txId một lần trong DO).
  const { duplicate, txIds: targets } = await refundPurchase(c.env, { txId: p.tx_id, playerId: p.player_id, product: p.product }, reason, actor(c), now);
  if (!duplicate) await writeAudit(c.env.DB, actor(c), 'purchase_refund', p.tx_id, { reason, revokedTx: targets });
  const out: AdminPurchaseAction = { ok: true, row: toAdminRow(await mustLoad(c.env, p.tx_id)), ...(duplicate ? { duplicate: true } : {}) };
  return c.json(out);
});
