// Hoàn tiền thu hồi quyền lợi. Gọi từ purchases/grant.ts (tin refund của webhook
// RevenueCat qua hàng đợi) và routes/admin-purchases.ts (admin hoàn tay, ví dụ đơn web).
//   revokeRefund(env, row, reason, actor): người chơi có thật thì gọi PlayerActor.revokePurchase (luật ở objects/player-purchase.ts,
//   chống trùng theo txId trong DO), rồi ghi bảng refunds (migration 0015). DO ném lỗi thì ném tiếp để hàng đợi thử lại.
//   Người chơi không có: ghi not_granted, không tạo DO.
//   refundPurchase: revokeRefund cho txId gốc và các lần cấp lại thành công của admin ("admin:re<n>:<txId>"), gộp vào một dòng.
import type { AdminRefundInfo, RefundRevoke } from '@nxt/core';
import { mergeReward, type Reward } from '@nxt/data';
import type { Env } from '../env';
import { playerExists } from './grant';
import { roleServerSql } from '../account/roles';

export interface RefundTarget {
  txId: string;
  playerId: string;
  product: string;
}

export interface RefundDbRow {
  tx_id: string;
  player_id: string;
  product: string;
  reason: string;
  actor: string;
  outcome: string;
  revoked: string;
  shortfall: string;
  debt: number;
  notes: string;
  at: number;
}

export async function revokeRefund(env: Env, t: RefundTarget, reason: string, actor: string, now = Date.now()): Promise<RefundRevoke & { duplicate?: boolean }> {
  let out: RefundRevoke & { duplicate?: boolean };
  if (!(await playerExists(env, t.playerId))) {
    out = { outcome: 'not_granted', revoked: [], shortfall: [], notes: ['không có người chơi'] };
  } else {
    const stub = env.PLAYER.get(env.PLAYER.idFromName(t.playerId));
    const r = await stub.revokePurchase(t.txId, reason);
    if (!r.ok) throw new Error(`thu hồi ${t.txId} lỗi: ${r.error}`);
    out = { outcome: r.outcome, revoked: r.revoked, shortfall: r.shortfall, notes: r.notes, ...(r.duplicate ? { duplicate: true } : {}) };
  }
  // Lần đầu ghi; lần sau (DO báo trùng) giữ lý do, người làm và giờ của lần đầu.
  await env.DB.prepare(
    `INSERT INTO refunds (tx_id, player_id, product, reason, actor, outcome, revoked, shortfall, debt, notes, at, server_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ${roleServerSql('?2')}) ON CONFLICT (tx_id) DO NOTHING`
  ).bind(
    t.txId,
    t.playerId,
    t.product,
    reason.slice(0, 300),
    actor.slice(0, 200),
    out.outcome,
    JSON.stringify(out.revoked),
    JSON.stringify(out.shortfall),
    out.shortfall.length > 0 ? 1 : 0,
    JSON.stringify(out.notes),
    now
  ).run();
  const short = out.shortfall.map(x => `${x.item} ${x.qty}`).join(', ');
  console.warn(`purchases: hoàn tiền ${t.txId} (${t.product}, ${t.playerId}): ${out.outcome}${short ? `, nợ ${short}` : ''}${out.duplicate ? ' (đã thu trước đó)' : ''}`);
  return out;
}

/** Số lần cấp lại tối đa của admin cho một biên lai và mã của lần thứ n (routes/admin-purchases.ts). */
export const REGRANT_MAX = 5;
export const regrantTxId = (n: number, txId: string) => `admin:re${n}:${txId}`;
export const regrantTxIds = (txId: string) => Array.from({ length: REGRANT_MAX }, (_, i) => regrantTxId(i + 1, txId));

/**
 * Hoàn tiền một biên lai: thu hồi txId gốc và mọi lần cấp lại đã thành công của admin (cùng là quyền lợi của lần trả tiền đó), gộp
 * kết quả vào dòng refunds của txId gốc. duplicate khi mọi phần đã thu từ trước.
 */
export async function refundPurchase(env: Env, t: RefundTarget, reason: string, actor: string, now = Date.now()): Promise<{ duplicate: boolean; txIds: string[] }> {
  const ids = regrantTxIds(t.txId);
  const { results } = await env.DB.prepare(`SELECT tx_id FROM purchases WHERE status = 'granted' AND tx_id IN (${ids.map((_, i) => `?${i + 1}`).join(', ')})`)
    .bind(...ids)
    .all<{ tx_id: string }>();
  const txIds = [t.txId, ...results.map(r => r.tx_id)];
  let duplicate = true;
  for (const tx of txIds) {
    const r = await revokeRefund(env, { ...t, txId: tx }, reason, actor, now);
    if (r.duplicate) continue;
    duplicate = false;
    if (tx !== t.txId) await mergeInto(env, t.txId, tx);
  }
  return { duplicate, txIds };
}

/** Cộng revoked, shortfall, notes của lần cấp lại vào dòng refunds của biên lai gốc. */
async function mergeInto(env: Env, mainTx: string, regrantTx: string): Promise<void> {
  const [a, b] = await Promise.all([
    env.DB.prepare('SELECT * FROM refunds WHERE tx_id = ?1').bind(mainTx).first<RefundDbRow>(),
    env.DB.prepare('SELECT * FROM refunds WHERE tx_id = ?1').bind(regrantTx).first<RefundDbRow>()
  ]);
  if (!a || !b) return;
  const x = refundInfo(a);
  const y = refundInfo(b);
  const shortfall = mergeReward([...x.shortfall, ...y.shortfall]);
  await env.DB.prepare('UPDATE refunds SET outcome = ?2, revoked = ?3, shortfall = ?4, debt = ?5, notes = ?6 WHERE tx_id = ?1')
    .bind(
      mainTx,
      x.outcome === 'revoked' || y.outcome === 'revoked' ? 'revoked' : 'not_granted',
      JSON.stringify(mergeReward([...x.revoked, ...y.revoked])),
      JSON.stringify(shortfall),
      shortfall.length > 0 ? 1 : 0,
      JSON.stringify([...x.notes, ...y.notes.map(n => `lần cấp lại ${regrantTx}: ${n}`)])
    )
    .run();
}

function parse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Dòng refunds sang kiểu admin. */
export function refundInfo(r: RefundDbRow): AdminRefundInfo {
  return {
    outcome: r.outcome === 'revoked' ? 'revoked' : 'not_granted',
    revoked: parse<Reward>(r.revoked, []),
    shortfall: parse<Reward>(r.shortfall, []),
    notes: parse<string[]>(r.notes, []),
    reason: r.reason,
    by: r.actor,
    at: Number(r.at)
  };
}
