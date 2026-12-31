// Bằng chứng xem xong quảng cáo thưởng. Client gửi opts.adToken cùng lệnh (claim_idle { ad: true });
// PlayerActor.command gọi verifyAdProof trước khi chạy lệnh, đúng thì ctx.ad trả đúng cho placement đó (CommandFlags.adProof).
// Token do server cấp (routes/ads.ts, ads/token.ts) sau callback SSV của AdMob hoặc luồng web đã kiểm, ký HMAC kèm playerId, có hạn.
// Dùng một lần: nonce của token ghi vào bảng ad_proof_used trong SQLite của DO người chơi (DO chạy đơn luồng, SELECT rồi INSERT
// liền nhau không có await ở giữa nên không bị chen). Token bị tiêu ngay khi kiểm, kể cả khi lệnh sau đó bị core từ chối (ví dụ
// rương rỗng); UI chỉ cho xem quảng cáo khi lệnh chạy được nên trường hợp này hiếm.
import type { AdPlacement } from '@nxt/core';
import type { Env } from '../env';
import { adTokenSecret, checkAdToken } from '../ads/token';

/** Giữ dòng đã dùng thêm một lúc sau hạn token (đồng hồ lệch) rồi mới xóa. */
const KEEP_AFTER_EXP_MS = 3_600_000;

export function ensureAdProofTable(sql: SqlStorage): void {
  sql.exec('CREATE TABLE IF NOT EXISTS ad_proof_used (nonce TEXT PRIMARY KEY, placement TEXT NOT NULL, exp INTEGER NOT NULL, used_at INTEGER NOT NULL)');
}

export async function verifyAdProof(env: Env, sql: SqlStorage, playerId: string, token: string, now: number): Promise<AdPlacement | null> {
  const secret = adTokenSecret(env);
  if (!secret) return null;
  const check = await checkAdToken(secret, playerId, token, now);
  if (!check.ok) return null;
  const { nonce, placement, exp } = check.claims;
  ensureAdProofTable(sql);
  sql.exec('DELETE FROM ad_proof_used WHERE exp < ?', now - KEEP_AFTER_EXP_MS);
  if (sql.exec('SELECT 1 AS x FROM ad_proof_used WHERE nonce = ?', nonce).toArray().length > 0) return null;
  sql.exec('INSERT INTO ad_proof_used (nonce, placement, exp, used_at) VALUES (?, ?, ?, ?)', nonce, placement, exp, now);
  return placement;
}
