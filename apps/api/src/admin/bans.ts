// Khóa tài khoản (bảng player_bans). banCheck (middleware/ban.ts) đọc qua getBan có cache trong isolate onlineAdmin.banCacheSec giây
// (cả kết quả "không bị khóa"), nên mỗi request có phiên không phải chờ D1. Khóa, mở khóa xóa cache của isolate đang chạy; isolate
// khác thấy sau tối đa banCacheSec.
import { onlineAdmin } from '@nxt/data';

export interface BanInfo {
  reason: string;
  at: number;
  by: string;
}

const cache = new Map<string, { ban: BanInfo | null; until: number }>();
const CACHE_MAX = 5000;

export function forgetBan(playerId: string): void {
  cache.delete(playerId);
}

export async function readBan(db: D1Database, playerId: string): Promise<BanInfo | null> {
  const row = await db.prepare('SELECT reason, at, banned_by FROM player_bans WHERE player_id = ?').bind(playerId)
    .first<{ reason: string; at: number; banned_by: string }>();
  return row ? { reason: row.reason, at: Number(row.at), by: row.banned_by } : null;
}

export async function getBan(db: D1Database, playerId: string, now = Date.now()): Promise<BanInfo | null> {
  const hit = cache.get(playerId);
  if (hit && hit.until > now) return hit.ban;
  const ban = await readBan(db, playerId);
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(playerId, { ban, until: now + onlineAdmin.banCacheSec * 1000 });
  return ban;
}

export async function setBan(db: D1Database, playerId: string, ban: BanInfo | null): Promise<void> {
  if (ban) {
    await db.prepare('INSERT INTO player_bans (player_id, reason, at, banned_by) VALUES (?, ?, ?, ?) ON CONFLICT (player_id) DO UPDATE SET reason = excluded.reason, at = excluded.at, banned_by = excluded.banned_by')
      .bind(playerId, ban.reason, ban.at, ban.by).run();
  } else {
    await db.prepare('DELETE FROM player_bans WHERE player_id = ?').bind(playerId).run();
  }
  forgetBan(playerId);
}
