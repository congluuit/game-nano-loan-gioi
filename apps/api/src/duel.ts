// Ảnh chụp đội Giải Cân Não (bảng ở migrations/0029_duel.sql).
//   - Ghi: sau mỗi trận tính thưởng, đội vừa ra sân lưu theo tuần và số trận thắng lúc vào trận, mỗi người một dòng mỗi mốc.
//   - Đọc: bốc ngẫu nhiên một người cùng cụm, cùng tuần, cùng số trận thắng; bỏ chính mình, người đã gặp và hai chiều chặn nhau.
//     Tên, ảnh, khung lấy từ player_card lúc bốc, nên đổi tên hay xóa tài khoản là ảnh chụp theo ngay.
import type { DuelFoe } from '@nxt/core';
import { duelData, gameWeekStartOfDay } from '@nxt/data';
import type { DuelTeam } from '@nxt/data';

const WEEK_MS = 7 * 86_400_000;

export interface GhostKey { week: string; wins: number; worldId: string }

export async function saveDuelGhost(db: D1Database, playerId: string, serverId: string, key: GhostKey, team: DuelTeam, now: number, r = Math.random()): Promise<void> {
  await db.prepare(`INSERT INTO duel_ghosts (week, player_id, wins, world_id, server_id, team, r, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
    ON CONFLICT (week, player_id, wins) DO UPDATE SET world_id = ?4, server_id = ?5, team = ?6, r = ?7, at = ?8`)
    .bind(key.week, playerId, key.wins, key.worldId, serverId, JSON.stringify(team), r, now).run();
}

interface Row { player_id: string; team: string; name: string; avatar: string; frame: string; flag: string }

export async function pickDuelGhost(db: D1Database, me: string, key: GhostKey, met: readonly string[], r = Math.random()): Promise<DuelFoe | null> {
  const find = (op: '>=' | '<') => db.prepare(`SELECT g.player_id, g.team, c.name, c.avatar, c.frame, c.flag
    FROM duel_ghosts g JOIN player_card c ON c.player_id = g.player_id
    WHERE g.world_id = ?1 AND g.week = ?2 AND g.wins = ?3 AND g.r ${op} ?4 AND g.player_id <> ?5
      AND g.player_id NOT IN (SELECT value FROM json_each(?6))
      AND NOT EXISTS (SELECT 1 FROM friend_blocks b WHERE (b.player_id = ?5 AND b.blocked_id = g.player_id) OR (b.player_id = g.player_id AND b.blocked_id = ?5))
    ORDER BY g.r LIMIT 1`).bind(key.worldId, key.week, key.wins, r, me, JSON.stringify(met)).first<Row>();
  const row = (await find('>=')) ?? (await find('<'));
  if (!row) return null;
  const team = JSON.parse(row.team) as DuelTeam;
  return {
    ...team, name: row.name, playerId: row.player_id,
    ...(row.avatar ? { avatar: row.avatar } : {}), ...(row.frame ? { frame: row.frame } : {}), ...(row.flag ? { flag: row.flag } : {})
  };
}

/** Gỡ ảnh chụp của người chơi (xóa tài khoản). */
export async function removeDuelGhosts(db: D1Database, playerId: string): Promise<void> {
  await db.prepare('DELETE FROM duel_ghosts WHERE player_id = ?1').bind(playerId).run();
}

/** Xóa ảnh chụp của các tuần đã qua, giữ lại keepWeeks tuần gần nhất. */
export async function purgeDuelGhosts(db: D1Database, now: number): Promise<number> {
  const { results } = await db.prepare('SELECT DISTINCT week FROM duel_ghosts').all<{ week: string }>();
  const old = results.map(x => x.week).filter(w => !(gameWeekStartOfDay(w) + duelData.keepWeeks * WEEK_MS > now));
  let n = 0;
  for (const w of old) n += (await db.prepare('DELETE FROM duel_ghosts WHERE week = ?1').bind(w).run()).meta.changes ?? 0;
  return n;
}
