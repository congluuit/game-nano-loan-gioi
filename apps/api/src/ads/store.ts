// Bảng ad_sessions trên D1 (ads, migrations/0011_ads.sql). Vì sao D1 mà không phải SQLite của PlayerActor:
// callback SSV đến từ máy chủ Google, không có phiên, và phải ghi trạng thái để route /v1/ads/token (một request khác) thấy ngay;
// D1 nhất quán mạnh và route nào cũng với tới được mà không phải thêm RPC vào PlayerActor. Phần cần chặt (tiêu token một lần)
// nằm trong SQLite của DO người chơi (objects/ad-proof.ts) nên lệnh không phải đợi D1.
import type { AdPlacement } from '@nxt/core';
import { roleServerSql } from '../account/roles';

export type AdPlatform = 'android' | 'ios' | 'web';

export interface AdSessionRow {
  nonce: string;
  player_id: string;
  placement: AdPlacement;
  platform: AdPlatform;
  day: string;
  created_at: number;
  expires_at: number;
  rewarded_at: number | null;
  tx_id: string | null;
  ad_unit: string | null;
}

/** Giữ phiên cũ bao lâu trước khi xóa (đủ để đếm lượt trong ngày game và tra lại khi cần). */
const KEEP_MS = 3 * 86_400_000;

export async function insertSession(db: D1Database, row: Omit<AdSessionRow, 'rewarded_at' | 'tx_id' | 'ad_unit'>): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM ad_sessions WHERE player_id = ? AND created_at < ?').bind(row.player_id, row.created_at - KEEP_MS),
    db
      // server_id theo nhân vật (bảng roles).
      .prepare(`INSERT INTO ad_sessions (nonce, player_id, placement, platform, day, created_at, expires_at, server_id)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ${roleServerSql('?2')})`)
      .bind(row.nonce, row.player_id, row.placement, row.platform, row.day, row.created_at, row.expires_at)
  ]);
}

export function getSession(db: D1Database, nonce: string): Promise<AdSessionRow | null> {
  return db.prepare('SELECT * FROM ad_sessions WHERE nonce = ?').bind(nonce).first<AdSessionRow>();
}

export interface DayStats {
  /** Số phiên đã tạo trong ngày game. */
  sessions: number;
  /** Số lượt web đã được thưởng trong ngày game. */
  webRewarded: number;
  /** Lần được thưởng gần nhất (mọi nền tảng), 0 nếu chưa có. */
  lastRewardedAt: number;
}

export async function dayStats(db: D1Database, playerId: string, day: string): Promise<DayStats> {
  const r = await db
    .prepare(
      `SELECT COUNT(*) AS sessions,
              COALESCE(SUM(CASE WHEN platform = 'web' AND rewarded_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS web_rewarded,
              (SELECT COALESCE(MAX(rewarded_at), 0) FROM ad_sessions WHERE player_id = ?1) AS last_rewarded
         FROM ad_sessions WHERE player_id = ?1 AND day = ?2`
    )
    .bind(playerId, day)
    .first<{ sessions: number; web_rewarded: number; last_rewarded: number }>();
  return { sessions: r?.sessions ?? 0, webRewarded: r?.web_rewarded ?? 0, lastRewardedAt: r?.last_rewarded ?? 0 };
}

/**
 * Đánh dấu được thưởng (một lần). Trả true nếu hàng này vừa chuyển sang được thưởng; false nếu đã thưởng trước đó, hết hạn,
 * sai người hoặc transaction_id đã dùng cho phiên khác.
 */
export async function markRewarded(
  db: D1Database,
  nonce: string,
  playerId: string,
  now: number,
  txId: string | null,
  adUnit: string | null
): Promise<boolean> {
  try {
    const r = await db
      .prepare(
        `UPDATE ad_sessions SET rewarded_at = ?, tx_id = ?, ad_unit = ?
          WHERE nonce = ? AND player_id = ? AND rewarded_at IS NULL AND expires_at > ?`
      )
      .bind(now, txId, adUnit, nonce, playerId, now)
      .run();
    return (r.meta.changes ?? 0) === 1;
  } catch (e) {
    // UNIQUE tx_id: callback lặp của cùng giao dịch cho phiên khác.
    if (e instanceof Error && /UNIQUE/i.test(e.message)) return false;
    throw e;
  }
}

/** Callback SSV với transaction_id này đã ghi chưa (Google gửi lại khi không nhận được 200). */
export async function txSeen(db: D1Database, txId: string): Promise<boolean> {
  if (!txId) return false;
  return (await db.prepare('SELECT 1 AS x FROM ad_sessions WHERE tx_id = ?').bind(txId).first()) !== null;
}
