// Canh biên lai kẹt (sửa sau duyệt). Webhook đã trả 200 cho cửa hàng nên tin bị bỏ là người chơi trả tiền mà không nhận.
//   deadLetter(env, msg): tin của hàng đợi chết (dead_letter_queue trong wrangler.toml, sau max_retries lần thử): ghi log lớn
//     tiền tố DEAD_PREFIX, giữ dòng purchases pending kèm lỗi (trang Biên lai của admin lọc pending và bấm Cấp lại được), ghi
//     admin_audit purchase_dlq.
//   watchStuckPurchases(env, now): cron PURCHASE_WATCH_CRON: dòng pending lâu hơn STUCK_MS thì log tiền tố STUCK_PREFIX và ghi
//     admin_audit purchase_stuck một lần mỗi biên lai.
import type { Env, PurchaseMessage } from '../env';
import { roleServerSql } from '../account/roles';
import { writeAudit } from '../admin/audit';

export const DEAD_PREFIX = '[NXT-PURCHASE-DLQ]';
export const STUCK_PREFIX = '[NXT-PURCHASE-STUCK]';
/** Biên lai pending lâu hơn chừng này là kẹt (hàng đợi thử 5 lần chỉ mất vài phút). */
export const STUCK_MS = 30 * 60_000;
/** Không soát dòng cũ hơn chừng này (đã báo từ trước, admin xem ở trang Biên lai). */
const LOOKBACK_MS = 7 * 86_400_000;
const STUCK_MAX = 50;

export async function deadLetter(env: Env, msg: PurchaseMessage, attempts: number, now = Date.now()): Promise<void> {
  const tx = typeof msg?.txId === 'string' ? msg.txId : '';
  console.error(`${DEAD_PREFIX} bỏ cuộc sau ${attempts} lần: tx=${tx} player=${msg?.playerId ?? ''} product=${msg?.product ?? ''} refund=${!!msg?.refund}`);
  if (!tx) return;
  if (!msg.refund && typeof msg.playerId === 'string' && typeof msg.product === 'string') {
    await env.DB.prepare(
      `INSERT INTO purchases (tx_id, player_id, product, source, amount_vnd, at, status, error, refunded_at, created_at, updated_at, server_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pending', ?7, NULL, ?8, ?8, ${roleServerSql('?2')})
       ON CONFLICT (tx_id) DO UPDATE SET error = CASE WHEN purchases.status = 'pending' THEN excluded.error ELSE purchases.error END`
    ).bind(tx, msg.playerId, msg.product, String(msg.source ?? ''), Math.floor(Number(msg.amountVnd) || 0), Math.floor(Number(msg.at) || now),
      'hàng đợi bỏ cuộc, bấm Cấp lại', now).run();
  }
  await writeAudit(env.DB, 'system', 'purchase_dlq', tx, { ...msg, attempts }, { now });
}

export async function watchStuckPurchases(env: Env, now = Date.now()): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT tx_id, player_id, product, updated_at FROM purchases
     WHERE status = 'pending' AND refunded_at IS NULL AND updated_at < ?1 AND updated_at > ?2
       AND NOT EXISTS (SELECT 1 FROM admin_audit WHERE action = 'purchase_stuck' AND target = purchases.tx_id)
     ORDER BY updated_at LIMIT ?3`
  ).bind(now - STUCK_MS, now - LOOKBACK_MS, STUCK_MAX).all<{ tx_id: string; player_id: string; product: string; updated_at: number }>();
  for (const r of results) {
    const mins = Math.round((now - Number(r.updated_at)) / 60_000);
    console.error(`${STUCK_PREFIX} pending ${mins} phút: tx=${r.tx_id} player=${r.player_id} product=${r.product}`);
    await writeAudit(env.DB, 'system', 'purchase_stuck', r.tx_id, { playerId: r.player_id, product: r.product, minutes: mins }, { now });
  }
  return results.length;
}
