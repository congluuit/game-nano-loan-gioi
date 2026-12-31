// Ghi D1 cho phễu. Bảng ở migrations/0012_funnels.sql. Mọi hàm ở đây chỉ ghi, không đọc lại; ai gọi
// tự lo chống ghi lặp (PlayerActor nhớ trong funnel_mark, xem actor.ts).
// Id người chơi ảo (v_) không bao giờ được ghi (lưới đỡ sau noteFunnel).
// Mỗi dòng kèm server_id của nhân vật (bảng roles, không có dòng là alpha) để phễu lọc và xóa theo máy chủ.
import type { ExperimentId } from '@nxt/core';
import { FUNNEL_VARIANT_RE, isVirtualId } from '@nxt/core';
import { roleServerSql } from '../account/roles';

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Một ngày hoạt động: tạo hàng người chơi nếu chưa có (giữ created_day cũ), cập nhật last_day, thêm hàng ngày. */
export async function writeActiveDay(db: D1Database, playerId: string, createdAt: number, day: string): Promise<void> {
  if (isVirtualId(playerId)) return;
  await db.batch([
    db.prepare(
      `INSERT INTO funnel_players (player_id, created_day, created_at, last_day, server_id) VALUES (?1, ?2, ?3, ?4, ${roleServerSql('?1')}) ` +
      'ON CONFLICT (player_id) DO UPDATE SET last_day = excluded.last_day WHERE funnel_players.last_day < excluded.last_day'
    ).bind(playerId, utcDay(createdAt), createdAt, day),
    db.prepare(`INSERT OR IGNORE INTO funnel_days (player_id, day, server_id) VALUES (?1, ?2, ${roleServerSql('?1')})`).bind(playerId, day)
  ]);
}

/** Bước tutorial lần đầu tới. Trùng thì giữ giờ cũ. */
export async function writeFtueSteps(db: D1Database, playerId: string, steps: string[], at: number): Promise<void> {
  if (steps.length === 0 || isVirtualId(playerId)) return;
  await db.batch(steps.map(s => db.prepare(`INSERT OR IGNORE INTO funnel_ftue (player_id, step, at, server_id) VALUES (?1, ?2, ?3, ${roleServerSql('?1')})`).bind(playerId, s, at)));
}

/**
 * Nhóm thử nghiệm của người chơi (gọi khi chia nhóm, ví dụ trong GET /v1/experiments). Gọi lặp cùng nhóm không
 * tốn dòng ghi (UPDATE có WHERE). Cặp sai khuôn (FUNNEL_VARIANT_RE) bị bỏ. Lỗi D1 để người gọi bắt.
 */
export async function recordVariants(db: D1Database, playerId: string, variants: Partial<Record<ExperimentId, string>>): Promise<number> {
  const pairs = Object.entries(variants).filter((e): e is [string, string] => typeof e[1] === 'string' && FUNNEL_VARIANT_RE.test(`${e[0]}=${e[1]}`));
  if (pairs.length === 0 || !playerId || isVirtualId(playerId)) return 0;
  await db.batch(pairs.map(([exp, variant]) => db.prepare(
    `INSERT INTO funnel_exps (player_id, exp, variant, server_id) VALUES (?1, ?2, ?3, ${roleServerSql('?1')}) ` +
    'ON CONFLICT (player_id, exp) DO UPDATE SET variant = excluded.variant WHERE funnel_exps.variant <> excluded.variant'
  ).bind(playerId, exp, variant)));
  return pairs.length;
}
