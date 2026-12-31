// Lời xin mảnh Ghép Tranh ở D1 event_piece_asks (migration 0032).
// Tặng mảnh đi qua hai kho (state người tặng và D1) nên làm theo thứ tự: giữ chỗ, trừ mảnh ở state, đánh dấu given. Đứt giữa chừng
// thì chỗ giữ hết hạn sau CLAIM_MS; lúc đó hỏi state người giữ chỗ đã trừ mảnh chưa rồi mới đánh dấu given hay nhả chỗ.
import { pieceAskId } from '@nxt/core';
import type { PlayerState } from '@nxt/core';

const DAY_MS = 86_400_000;
export const CLAIM_MS = 10 * 60_000;
/** Lời xin hiện với bạn bè, bang trong hai ngày. */
export const ASK_SHOW_MS = 2 * DAY_MS;
const KEEP_MS = 30 * DAY_MS;

export interface AskRow { player_id: string; run: string; day: string; piece: number; asked_at: number; giver_id: string | null; claimed_at: number | null; given_at: number | null; taken_at: number | null }
export interface PieceAsk { to: string; name: string; avatar: string; piece: number; day: string; from: 'friend' | 'guild' }

/** Đọc state người khác, null khi không đọc được. */
export type Peek = (playerId: string) => Promise<PlayerState | null>;

export async function putAsk(db: D1Database, playerId: string, run: string, day: string, piece: number, now: number): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM event_piece_asks WHERE asked_at < ?1').bind(now - KEEP_MS),
    db.prepare('INSERT OR IGNORE INTO event_piece_asks (player_id, run, day, piece, asked_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(playerId, run, day, piece, now)
  ]);
}

/** Bạn bè hay cùng bang, không chặn nhau. */
const LINKED = `SELECT friend_id AS id, 'friend' AS via FROM friends WHERE player_id = ?1
  UNION ALL SELECT b.player_id, 'guild' FROM guild_players a JOIN guild_players b ON b.guild_id = a.guild_id WHERE a.player_id = ?1 AND b.player_id != ?1`;
const NOT_BLOCKED = `NOT EXISTS (SELECT 1 FROM friend_blocks k WHERE (k.player_id = ?1 AND k.blocked_id = q.player_id) OR (k.player_id = q.player_id AND k.blocked_id = ?1))`;

export async function openAsks(db: D1Database, me: string, run: string, now: number, limit = 30): Promise<PieceAsk[]> {
  const { results } = await db.prepare(`SELECT q.player_id AS "to", c.name, c.avatar, q.piece, q.day, MIN(l.via) AS "from"
    FROM (${LINKED}) l JOIN event_piece_asks q ON q.player_id = l.id AND q.run = ?2 JOIN player_card c ON c.player_id = q.player_id
    WHERE q.given_at IS NULL AND q.asked_at > ?3 AND (q.claimed_at IS NULL OR q.claimed_at < ?4) AND ${NOT_BLOCKED}
    GROUP BY q.player_id, q.day ORDER BY q.asked_at LIMIT ?5`).bind(me, run, now - ASK_SHOW_MS, now - CLAIM_MS, limit).all<PieceAsk>();
  return results;
}

async function linked(db: D1Database, me: string, other: string): Promise<boolean> {
  return !!(await db.prepare(`SELECT 1 AS x FROM (${LINKED}) l JOIN (SELECT ?2 AS player_id) q ON q.player_id = l.id WHERE ${NOT_BLOCKED} LIMIT 1`).bind(me, other).first());
}

const readAsk = (db: D1Database, to: string, run: string, day: string) =>
  db.prepare('SELECT * FROM event_piece_asks WHERE player_id = ?1 AND run = ?2 AND day = ?3').bind(to, run, day).first<AskRow>();

/** Chỗ giữ quá hạn: người giữ đã trừ mảnh thì đánh dấu given, chưa trừ thì nhả. Trả true khi lời xin còn trống. */
async function settleClaim(db: D1Database, r: AskRow, event: string, peek: Peek): Promise<boolean> {
  const s = r.giver_id ? await peek(r.giver_id) : null;
  if (r.giver_id && !s) return false;
  const paid = [s?.events[event], s?.events[`${event}~prev`]].some(p => p?.run === r.run && p.game?.pieces?.gaveIds.includes(pieceAskId(r.player_id, r.day)));
  const key = [r.player_id, r.run, r.day, r.giver_id, r.claimed_at] as const;
  const where = 'WHERE player_id = ?1 AND run = ?2 AND day = ?3 AND giver_id IS ?4 AND claimed_at = ?5 AND given_at IS NULL';
  await db.prepare(paid ? `UPDATE event_piece_asks SET given_at = claimed_at ${where}` : `UPDATE event_piece_asks SET giver_id = NULL, claimed_at = NULL ${where}`).bind(...key).run();
  return !paid;
}

export async function claimAsk(db: D1Database, me: string, to: string, event: string, run: string, day: string, now: number, peek: Peek): Promise<{ piece: number } | { error: string }> {
  if (me === to) return { error: 'Không tự tặng mình được' };
  const row = await readAsk(db, to, run, day);
  if (!row || row.asked_at <= now - ASK_SHOW_MS) return { error: 'Lời xin này không còn nữa' };
  if (!(await linked(db, me, to))) return { error: 'Chỉ tặng được cho bạn bè và người cùng bang' };
  const taken = { error: 'Có người tặng mảnh này rồi' };
  if (row.given_at !== null) return taken;
  if (row.claimed_at !== null && row.claimed_at >= now - CLAIM_MS) return taken;
  if (row.claimed_at !== null && !(await settleClaim(db, row, event, peek))) return taken;
  const res = await db.prepare(`UPDATE event_piece_asks SET giver_id = ?4, claimed_at = ?5
    WHERE player_id = ?1 AND run = ?2 AND day = ?3 AND given_at IS NULL AND claimed_at IS NULL`).bind(to, run, day, me, now).run();
  return (res.meta.changes ?? 0) > 0 ? { piece: row.piece } : taken;
}

export async function markGiven(db: D1Database, me: string, to: string, run: string, day: string, now: number): Promise<void> {
  await db.prepare('UPDATE event_piece_asks SET given_at = ?5 WHERE player_id = ?1 AND run = ?2 AND day = ?3 AND giver_id = ?4 AND given_at IS NULL')
    .bind(to, run, day, me, now).run();
}

/** Nhả chỗ do chính lệnh vừa bị từ chối giữ (claimed_at là giờ của lệnh đó). */
export async function releaseAsk(db: D1Database, me: string, to: string, day: string, now: number): Promise<void> {
  await db.prepare('UPDATE event_piece_asks SET giver_id = NULL, claimed_at = NULL WHERE player_id = ?1 AND day = ?2 AND giver_id = ?3 AND claimed_at = ?4 AND given_at IS NULL')
    .bind(to, day, me, now).run();
}

/** Mảnh đã được tặng mà chưa nhận; tiện thể chốt các chỗ giữ quá hạn. */
export async function readyPieces(db: D1Database, me: string, event: string, run: string, now: number, peek: Peek): Promise<{ id: string; run: string; piece: number }[]> {
  const read = async () => (await db.prepare('SELECT * FROM event_piece_asks WHERE player_id = ?1 AND run = ?2 AND taken_at IS NULL ORDER BY day').bind(me, run).all<AskRow>()).results;
  let rows = await read();
  const stale = rows.filter(r => r.given_at === null && r.claimed_at !== null && r.claimed_at < now - CLAIM_MS);
  for (const r of stale) await settleClaim(db, r, event, peek);
  if (stale.length) rows = await read();
  return rows.filter(r => r.given_at !== null).map(r => ({ id: pieceAskId(me, r.day), run, piece: r.piece }));
}

export async function markTaken(db: D1Database, me: string, run: string, days: string[], now: number): Promise<void> {
  await db.prepare('UPDATE event_piece_asks SET taken_at = ?4 WHERE player_id = ?1 AND run = ?2 AND day IN (SELECT value FROM json_each(?3))').bind(me, run, JSON.stringify(days), now).run();
}

/** Xóa tài khoản: bỏ lời xin của người này, giữ mảnh họ đã tặng nhưng không còn tên. */
export async function removePieceRows(db: D1Database, playerId: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM event_piece_asks WHERE player_id = ?1').bind(playerId),
    db.prepare('UPDATE event_piece_asks SET giver_id = NULL, claimed_at = NULL WHERE giver_id = ?1 AND given_at IS NULL').bind(playerId),
    db.prepare('UPDATE event_piece_asks SET giver_id = NULL WHERE giver_id = ?1').bind(playerId)
  ]);
}
