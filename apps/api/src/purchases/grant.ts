// Cấp quyền lợi sau thanh toán. Dùng chung cho RevenueCat (routes/iap.ts),
// cổng web (routes/payment.ts) và cấp tay của admin. Hợp đồng:
//   grantPurchase(env, msg): ghi biên lai D1 (bảng purchases, migration 0008, khóa chính txId) rồi gọi
//   PlayerActor.grantPurchase(product, txId, at) chạy grant_product với ctx.purchase chỉ đúng cho product đó.
//   Trùng txId thì { ok: true, duplicate: true }, không cấp lại. Gói không có trong products.json thì { ok: false }.
//   enqueuePurchase(env, msg): có env.PURCHASES thì đẩy vào hàng đợi (queue.ts gọi grantPurchase), không thì cấp thẳng.
// Luồng một biên lai:
//   1. Thiếu trường hay sai kiểu: { ok: false } không ghi gì (tin rác).
//   2. msg.refund: ghi refunded_at (chưa có dòng thì tạo dòng failed) rồi thu hồi quyền lợi (purchases/refund.ts). { ok: true }.
//   3. Ghi dòng pending (đã có thì giữ). Dòng đã granted: duplicate. Dòng failed: trả lại lỗi cũ (duplicate). Đã bị hoàn tiền
//      trước khi cấp: failed, không cấp.
//   4. Gói lạ hay nhân vật không có: failed. Còn lại gọi PlayerActor; DO ném lỗi thì ném tiếp để hàng đợi thử lại (dòng vẫn
//      pending), DO trả lời thì ghi granted hoặc failed theo kết quả (DO trùng txId cũng tính granted).
// playerId là roleId (nhân vật). Biên lai ghi server_id của nhân vật (bảng roles, migration 0022) để lọc và xóa theo
// máy chủ. RevenueCat dùng roleId làm app user id (iap/revenuecat.ts).
import { defaultContent } from '@nxt/core';
import type { Env, PurchaseMessage } from '../env';
import { roleServerSql } from '../account/roles';
import { refundPurchase } from './refund';

export type PurchaseGrant = PurchaseMessage;

export interface GrantResult {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
}

export type PurchaseStatus = 'pending' | 'granted' | 'failed';

export interface PurchaseRow {
  tx_id: string;
  player_id: string;
  /** Máy chủ của nhân vật lúc ghi biên lai. */
  server_id: string;
  product: string;
  source: string;
  amount_vnd: number;
  at: number;
  status: PurchaseStatus;
  error: string;
  refunded_at: number | null;
  created_at: number;
  updated_at: number;
}

// 'beta' là gói cấp trong chế độ Beta test (routes/beta.ts), amountVnd luôn 0, không tính doanh thu.
const SOURCES: ReadonlySet<string> = new Set(['revenuecat', 'web', 'fake', 'admin', 'beta']);
const TX_MAX = 200;

/** Lỗi định dạng của tin (rỗng là hợp lệ). */
export function purchaseMessageError(msg: unknown): string {
  if (!msg || typeof msg !== 'object') return 'tin không phải object';
  const m = msg as Partial<PurchaseMessage>;
  if (typeof m.playerId !== 'string' || m.playerId.length === 0 || m.playerId.length > 200) return 'playerId không hợp lệ';
  if (typeof m.product !== 'string' || m.product.length === 0 || m.product.length > 200) return 'product không hợp lệ';
  if (typeof m.txId !== 'string' || m.txId.length === 0 || m.txId.length > TX_MAX) return 'txId không hợp lệ';
  if (typeof m.source !== 'string' || !SOURCES.has(m.source)) return 'source không hợp lệ';
  if (typeof m.amountVnd !== 'number' || !Number.isFinite(m.amountVnd) || m.amountVnd < 0) return 'amountVnd không hợp lệ';
  if (typeof m.at !== 'number' || !Number.isFinite(m.at)) return 'at không hợp lệ';
  return '';
}

/** Gói có trong products.json (bản nội dung đang dùng, có thể từ KV) không. */
export function knownProduct(product: string): boolean {
  return defaultContent().products.products.some(p => p.id === product);
}

/**
 * Nhân vật có thật: có dòng trong roles, hoặc là nhân vật cũ roleId = userId (có dòng trong bảng user của auth, phòng
 * tài khoản tạo sau migration 0020 mà chưa ghi roles). Bản dev cho cả id dev_* của X-Dev-Player (auth/index.ts).
 */
export async function playerExists(env: Env, playerId: string): Promise<boolean> {
  if (env.ENV_NAME === 'dev' && playerId.startsWith('dev_')) return true;
  const row = await env.DB.prepare('SELECT 1 AS x FROM roles WHERE role_id = ?1 UNION ALL SELECT 1 AS x FROM "user" WHERE "id" = ?1 LIMIT 1')
    .bind(playerId).first<{ x: number }>();
  return row !== null;
}

async function readRow(db: D1Database, txId: string): Promise<PurchaseRow | null> {
  return db.prepare('SELECT * FROM purchases WHERE tx_id = ?1').bind(txId).first<PurchaseRow>();
}

async function setStatus(db: D1Database, txId: string, status: PurchaseStatus, error: string, now: number): Promise<void> {
  await db.prepare('UPDATE purchases SET status = ?2, error = ?3, updated_at = ?4 WHERE tx_id = ?1').bind(txId, status, error.slice(0, 300), now).run();
}

async function recordRefund(env: Env, msg: PurchaseGrant, now: number): Promise<GrantResult> {
  await env.DB.prepare(
    `INSERT INTO purchases (tx_id, player_id, product, source, amount_vnd, at, status, error, refunded_at, created_at, updated_at, server_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'failed', 'hoàn tiền trước khi cấp', ?7, ?7, ?7, ${roleServerSql('?2')})
     ON CONFLICT (tx_id) DO UPDATE SET refunded_at = COALESCE(purchases.refunded_at, excluded.refunded_at), updated_at = excluded.updated_at`
  ).bind(msg.txId, msg.playerId, msg.product, msg.source, Math.floor(msg.amountVnd), Math.floor(msg.at), now).run();
  // Thu hồi theo dòng đã ghi (người chơi, gói của lần mua), DO chống trùng; DO lỗi thì ném để thử lại.
  const row = await readRow(env.DB, msg.txId);
  await refundPurchase(env, { txId: msg.txId, playerId: row?.player_id ?? msg.playerId, product: row?.product ?? msg.product }, 'cửa hàng hoàn tiền', 'store', now);
  return { ok: true };
}

export async function grantPurchase(env: Env, msg: PurchaseGrant): Promise<GrantResult> {
  const bad = purchaseMessageError(msg);
  if (bad) return { ok: false, error: bad };
  const now = Date.now();
  if (msg.refund) return recordRefund(env, msg, now);

  await env.DB.prepare(
    `INSERT INTO purchases (tx_id, player_id, product, source, amount_vnd, at, status, error, refunded_at, created_at, updated_at, server_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pending', '', NULL, ?7, ?7, ${roleServerSql('?2')}) ON CONFLICT (tx_id) DO NOTHING`
  ).bind(msg.txId, msg.playerId, msg.product, msg.source, Math.floor(msg.amountVnd), Math.floor(msg.at), now).run();
  const row = await readRow(env.DB, msg.txId);
  if (!row) throw new Error(`không ghi được biên lai ${msg.txId}`);
  if (row.status === 'granted') return { ok: true, duplicate: true };
  if (row.status === 'failed') return { ok: false, duplicate: true, error: row.error || 'đã từ chối' };
  // Dòng pending của lần trước (DO lỗi tạm): chạy tiếp theo dòng đã ghi, không theo tin mới (txId trùng là cùng giao dịch).
  const playerId = row.player_id;
  const product = row.product;

  const fail = async (error: string): Promise<GrantResult> => {
    await setStatus(env.DB, msg.txId, 'failed', error, now);
    console.error(`purchases: không cấp ${msg.txId} (${product}, ${playerId}): ${error}`);
    return { ok: false, error };
  };
  if (row.refunded_at !== null) return fail('đã hoàn tiền');
  if (!knownProduct(product)) return fail(`gói lạ ${product}`);
  if (!(await playerExists(env, playerId))) return fail('không có người chơi');

  const stub = env.PLAYER.get(env.PLAYER.idFromName(playerId));
  const res = await stub.grantPurchase(product, msg.txId, row.at);
  if (!res.ok) return fail(res.error);
  await setStatus(env.DB, msg.txId, 'granted', '', now);
  return res.duplicate ? { ok: true, duplicate: true } : { ok: true };
}

export async function enqueuePurchase(env: Env, msg: PurchaseGrant): Promise<GrantResult> {
  if (env.PURCHASES) {
    await env.PURCHASES.send(msg);
    return { ok: true };
  }
  return grantPurchase(env, msg);
}

/**
 * Trạng thái giao dịch của người chơi (GET /v1/iap/status, cổng web cũng dùng được). Tìm cả txId trần lẫn có tiền tố prefixes;
 * dòng của người khác coi như chưa có (không lộ). Hoàn tiền tính failed.
 */
export async function purchaseStatus(
  db: D1Database,
  playerId: string,
  txId: string,
  prefixes: readonly string[] = []
): Promise<{ status: PurchaseStatus; product?: string; error?: string; txId: string }> {
  const ids = [txId, ...prefixes.filter(p => !txId.startsWith(p)).map(p => p + txId)];
  for (const id of ids) {
    const row = await readRow(db, id);
    if (!row || row.player_id !== playerId) continue;
    if (row.refunded_at !== null) return { txId: id, status: 'failed', product: row.product, error: 'đã hoàn tiền' };
    return { txId: id, status: row.status, product: row.product, ...(row.error ? { error: row.error } : {}) };
  }
  return { txId, status: 'pending' };
}
