// D1 của Khu Tập Thể (migration 0035). Luật ở @nxt/core features/dorm.ts.
import type { DormRankRow } from '@nxt/core';

const DAY_MS = 86_400_000;
/** Điểm không đổi thì chừng này mới ghi lại ngày một lần, đủ thưa để rẻ và đủ dày để purge không xóa nhầm người còn chơi. */
export const DORM_TOUCH_MS = 7 * DAY_MS;
export const DORM_KEEP_MS = 60 * DAY_MS;

export interface DormPerson { id: string; name: string; avatar?: string; frame?: string }
interface PersonRow { id: string; name: string | null; avatar: string | null; frame: string | null }

const PERSON = 'COALESCE(c.name, r.name) AS name, c.avatar, c.frame';
const JOINS = (id: string) => `LEFT JOIN player_card c ON c.player_id = ${id} LEFT JOIN roles r ON r.role_id = ${id}`;
const NOT_BLOCKED = (id: string) => `NOT EXISTS (SELECT 1 FROM friend_blocks b WHERE (b.player_id = ?1 AND b.blocked_id = ${id})
  OR (b.player_id = ${id} AND b.blocked_id = ?1))`;

const person = (r: PersonRow): DormPerson => ({ id: r.id, name: r.name ?? '', ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {}) });

export class DormDb {
  constructor(private readonly db: D1Database, private readonly now: number) {}

  async save(playerId: string, serverId: string, points: number): Promise<void> {
    await this.db.prepare(`INSERT INTO dorm_points (player_id, server_id, points, updated_at) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT (player_id) DO UPDATE SET server_id = ?2, points = ?3, updated_at = ?4`).bind(playerId, serverId, points, this.now).run();
  }

  /** me xem khu của id với tư cách gì; chặn nhau hay không quen thì null. */
  async relation(me: string, id: string): Promise<'friend' | 'guild' | null> {
    const r = await this.db.prepare(`SELECT ${NOT_BLOCKED('?2')} AS open,
        EXISTS (SELECT 1 FROM friends WHERE player_id = ?1 AND friend_id = ?2) AS friend,
        EXISTS (SELECT 1 FROM guild_players a JOIN guild_players b ON b.guild_id = a.guild_id WHERE a.player_id = ?1 AND b.player_id = ?2) AS guild`)
      .bind(me, id).first<{ open: number; friend: number; guild: number }>();
    if (!r?.open) return null;
    return r.friend ? 'friend' : r.guild ? 'guild' : null;
  }

  /** Người theo id, bỏ người đã xóa tài khoản và người chặn nhau với me. */
  async people(me: string, ids: readonly string[]): Promise<Map<string, DormPerson>> {
    if (!ids.length) return new Map();
    const rows = await this.db.prepare(`SELECT j.value AS id, ${PERSON} FROM json_each(?2) j ${JOINS('j.value')} WHERE ${NOT_BLOCKED('j.value')}`)
      .bind(me, JSON.stringify([...new Set(ids)])).all<PersonRow>();
    return new Map(rows.results.filter(r => r.name !== null).map(r => [r.id, person(r)]));
  }

  /** Xếp hạng Tiện Nghi trong bang của me; null là chưa vào bang. Đi từ chỉ mục thành viên bang nên chỉ đọc đúng số người trong bang. */
  async guildRank(me: string): Promise<DormRankRow[] | null> {
    const g = await this.db.prepare('SELECT guild_id FROM guild_players WHERE player_id = ?1').bind(me).first<{ guild_id: string }>();
    if (!g) return null;
    const rows = await this.db.prepare(DORM_RANK_SQL).bind(me, g.guild_id).all<PersonRow & { points: number }>();
    return rows.results.map(r => ({ ...person(r), points: r.points, ...(r.id === me ? { mine: true as const } : {}) }));
  }
}

export const DORM_RANK_SQL = `SELECT m.player_id AS id, ${PERSON}, COALESCE(d.points, 0) AS points
  FROM guild_players m LEFT JOIN dorm_points d ON d.player_id = m.player_id ${JOINS('m.player_id')}
  WHERE m.guild_id = ?2 AND ${NOT_BLOCKED('m.player_id')} ORDER BY points DESC, d.updated_at, m.player_id`;

export async function removeDormPoints(db: D1Database, playerId: string): Promise<void> {
  await db.prepare('DELETE FROM dorm_points WHERE player_id = ?1').bind(playerId).run();
}

/** Bỏ dòng của người lâu không chơi; họ ra lệnh lại thì hook ghi dòng mới. */
export async function purgeDormPoints(db: D1Database, now: number): Promise<number> {
  return (await db.prepare('DELETE FROM dorm_points WHERE updated_at < ?1').bind(now - DORM_KEEP_MS).run()).meta.changes ?? 0;
}
