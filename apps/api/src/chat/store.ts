// D1 của chat (bảng ở migrations/0019_chat.sql): cấm chat, báo cáo, chỉ mục hội thoại riêng, kiểm bạn bè.
// migrations/0021_world.sql: chat_reports có world_id (id tin `<phòng>.<seq>` trùng giữa các cụm); chat_mutes,
// dm_threads có server_id (máy chủ của người ở cột player_id, lấy từ thẻ player_card, thiếu thẻ thì alpha) để lọc và xóa nhanh.
import { ALPHA_SERVER_ID } from '@nxt/core';
import type { AdminChatReport, ChatChannel, ChatMessage, ChatReportBody, DmThread } from '@nxt/core';

const DAY_MS = 86_400_000;

/** server_id của người ở tham số p (theo thẻ, thiếu thẻ thì alpha). */
const SRV = (p: string): string => `COALESCE((SELECT server_id FROM player_card WHERE player_id = ${p}), '${ALPHA_SERVER_ID}')`;

// Cấm chat

/** Mốc hết cấm chat của người chơi (0 là không bị cấm). */
export async function muteUntil(db: D1Database, playerId: string, now: number): Promise<number> {
  const r = await db.prepare('SELECT until FROM chat_mutes WHERE player_id = ?1').bind(playerId).first<{ until: number }>();
  return r && r.until > now ? Number(r.until) : 0;
}

/** Đặt cấm tới until (0 là gỡ). */
export async function setMute(db: D1Database, playerId: string, until: number, reason: string, actor: string, now: number): Promise<void> {
  if (until <= now) {
    await db.prepare('DELETE FROM chat_mutes WHERE player_id = ?1').bind(playerId).run();
    return;
  }
  await db.prepare(`INSERT INTO chat_mutes (player_id, until, reason, actor, at, server_id) VALUES (?1, ?2, ?3, ?4, ?5, ${SRV('?1')})
    ON CONFLICT (player_id) DO UPDATE SET until = excluded.until, reason = excluded.reason, actor = excluded.actor, at = excluded.at`)
    .bind(playerId, until, reason, actor, now).run();
}

export interface ChatMuteRow {
  playerId: string;
  name?: string;
  until: number;
  reason?: string;
}

/**
 * Người đang bị cấm chat (tên lấy từ thẻ người chơi), hết hạn sớm nhất trước. serverId (bộ chọn máy chủ của admin) thì chỉ
 * người của máy chủ đó, theo bảng roles (không có dòng roles là Alpha, như admin/server-filter.ts playerInServerSql).
 */
export async function listMutes(db: D1Database, now: number, limit = 200, serverId = ''): Promise<ChatMuteRow[]> {
  const where = serverId
    ? ` AND (m.player_id IN (SELECT role_id FROM roles WHERE server_id = ?3)
        OR (?3 = '${ALPHA_SERVER_ID}' AND NOT EXISTS (SELECT 1 FROM roles WHERE role_id = m.player_id)))`
    : '';
  const stmt = db.prepare(`SELECT m.player_id, m.until, m.reason, c.name FROM chat_mutes m
      LEFT JOIN player_card c ON c.player_id = m.player_id WHERE m.until > ?1${where} ORDER BY m.until ASC LIMIT ?2`);
  const { results } = await (serverId ? stmt.bind(now, limit, serverId) : stmt.bind(now, limit))
    .all<{ player_id: string; until: number; reason: string; name: string | null }>();
  return results.map(r => ({
    playerId: r.player_id, ...(r.name ? { name: r.name } : {}), until: Number(r.until), ...(r.reason ? { reason: r.reason } : {})
  }));
}

// Quan hệ (bảng)

/** a và b có là bạn không, có ai chặn ai không (một câu D1). */
export async function dmAllowed(db: D1Database, a: string, b: string): Promise<{ friends: boolean; blocked: boolean }> {
  const r = await db.prepare(`SELECT
      EXISTS (SELECT 1 FROM friends WHERE player_id = ?1 AND friend_id = ?2) AS f,
      EXISTS (SELECT 1 FROM friend_blocks WHERE (player_id = ?1 AND blocked_id = ?2) OR (player_id = ?2 AND blocked_id = ?1)) AS b`)
    .bind(a, b).first<{ f: number; b: number }>();
  return { friends: !!r?.f, blocked: !!r?.b };
}

/** Lỗi khi hai người không chat riêng được; null là được. */
export function dmDenied(r: { friends: boolean; blocked: boolean }): string | null {
  if (r.blocked) return 'Không nhắn được cho người này';
  if (!r.friends) return 'Chỉ nhắn riêng được với bạn bè';
  return null;
}

// Báo cáo

export async function reportsToday(db: D1Database, reporterId: string, now: number): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM chat_reports WHERE reporter_id = ?1 AND at > ?2').bind(reporterId, now - DAY_MS).first<{ n: number }>();
  return Number(r?.n ?? 0);
}

/** Ghi báo cáo (worldId là cụm của tin, Alpha ''); đã báo tin này rồi thì thôi (trả false). */
export async function addReport(
  db: D1Database, reporterId: string, body: ChatReportBody, message: ChatMessage, now: number, worldId = ''
): Promise<boolean> {
  const res = await db.prepare(`INSERT OR IGNORE INTO chat_reports (at, reporter_id, msg_id, channel, target_id, reason, json, handled, world_id)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8)`)
    .bind(now, reporterId, body.id, body.channel, message.playerId ?? '', body.reason, JSON.stringify(message), worldId).run();
  return (res.meta.changes ?? 0) > 0;
}

type ReportRow = { id: number; at: number; reporter_id: string; reason: string; json: string; handled: number };

/** Báo cáo cho admin; worldId có thì chỉ báo cáo của cụm đó. */
export async function listReports(db: D1Database, limit = 200, worldId?: string): Promise<AdminChatReport[]> {
  const n = Math.min(500, Math.max(1, limit));
  const stmt = worldId === undefined
    ? db.prepare('SELECT id, at, reporter_id, reason, json, handled FROM chat_reports ORDER BY handled ASC, at DESC LIMIT ?1').bind(n)
    : db.prepare('SELECT id, at, reporter_id, reason, json, handled FROM chat_reports WHERE world_id = ?2 ORDER BY handled ASC, at DESC LIMIT ?1')
      .bind(n, worldId);
  const { results } = await stmt.all<ReportRow>();
  const out: AdminChatReport[] = [];
  for (const r of results) {
    try {
      out.push({
        id: String(r.id), at: Number(r.at), reporterId: r.reporter_id, reason: r.reason as AdminChatReport['reason'],
        message: JSON.parse(r.json) as ChatMessage, handled: !!r.handled
      });
    } catch {
      // dòng hỏng: bỏ
    }
  }
  return out;
}

/** Đánh dấu đã xử lý theo tin (worldId có thì chỉ tin của cụm đó) hay theo người gửi. */
export async function markReports(db: D1Database, by: { msgId?: string; targetId?: string; worldId?: string }): Promise<void> {
  if (by.msgId && by.worldId !== undefined) {
    await db.prepare('UPDATE chat_reports SET handled = 1 WHERE msg_id = ?1 AND world_id = ?2 AND handled = 0').bind(by.msgId, by.worldId).run();
  } else if (by.msgId) await db.prepare('UPDATE chat_reports SET handled = 1 WHERE msg_id = ?1 AND handled = 0').bind(by.msgId).run();
  if (by.targetId) await db.prepare('UPDATE chat_reports SET handled = 1 WHERE target_id = ?1 AND handled = 0').bind(by.targetId).run();
}

// Hội thoại riêng

/** Ghi tin cuối cho hai chiều; người nhận cộng unread khi họ không mở hội thoại. */
export async function dmIndex(db: D1Database, from: string, to: string, m: ChatMessage, receiverOpen: boolean): Promise<void> {
  const json = JSON.stringify(m);
  await db.batch([
    db.prepare(`INSERT INTO dm_threads (player_id, other_id, last_at, last_json, unread, server_id) VALUES (?1, ?2, ?3, ?4, 0, ${SRV('?1')})
      ON CONFLICT (player_id, other_id) DO UPDATE SET last_at = excluded.last_at, last_json = excluded.last_json, unread = 0`)
      .bind(from, to, m.at, json),
    db.prepare(`INSERT INTO dm_threads (player_id, other_id, last_at, last_json, unread, server_id) VALUES (?1, ?2, ?3, ?4, ?5, ${SRV('?1')})
      ON CONFLICT (player_id, other_id) DO UPDATE SET last_at = excluded.last_at, last_json = excluded.last_json,
        unread = dm_threads.unread + excluded.unread`)
      .bind(to, from, m.at, json, receiverOpen ? 0 : 1)
  ]);
}

/** Người chơi vừa mở hội thoại với other: hết chưa đọc. */
export async function dmRead(db: D1Database, playerId: string, other: string): Promise<void> {
  await db.prepare('UPDATE dm_threads SET unread = 0 WHERE player_id = ?1 AND other_id = ?2 AND unread > 0').bind(playerId, other).run();
}

/** Tin cuối bị admin xóa: cập nhật hai dòng chỉ mục (last thành tin trước đó hay rỗng). */
export async function dmIndexReplaceLast(db: D1Database, a: string, b: string, removedId: string, prev: ChatMessage | null): Promise<void> {
  const json = prev ? JSON.stringify(prev) : '';
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const row = await db.prepare('SELECT last_json FROM dm_threads WHERE player_id = ?1 AND other_id = ?2').bind(x, y).first<{ last_json: string }>();
    if (!row) continue;
    let lastId = '';
    try {
      lastId = (JSON.parse(row.last_json) as ChatMessage).id;
    } catch {
      // bỏ
    }
    if (lastId === removedId) await db.prepare('UPDATE dm_threads SET last_json = ?3 WHERE player_id = ?1 AND other_id = ?2').bind(x, y, json).run();
  }
}

type ThreadRow = { other_id: string; last_json: string; unread: number; name: string | null; avatar: string | null; frame: string | null; code: string | null };

export const DM_LIST_LIMIT = 50;

export async function dmThreads(db: D1Database, playerId: string): Promise<DmThread[]> {
  const { results } = await db.prepare(`SELECT t.other_id, t.last_json, t.unread, c.name, c.avatar, c.frame, c.code
      FROM dm_threads t LEFT JOIN player_card c ON c.player_id = t.other_id
      WHERE t.player_id = ?1 ORDER BY t.last_at DESC LIMIT ?2`).bind(playerId, DM_LIST_LIMIT).all<ThreadRow>();
  return results.map(r => {
    let last: ChatMessage | undefined;
    try {
      last = r.last_json ? (JSON.parse(r.last_json) as ChatMessage) : undefined;
    } catch {
      last = undefined;
    }
    return {
      with: {
        playerId: r.other_id, name: r.name || last?.name || 'Vô danh',
        ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {}), ...(r.code ? { code: r.code } : {})
      },
      ...(last ? { last } : {}),
      unread: Math.max(0, Number(r.unread) || 0)
    };
  });
}

export type { ChatChannel };
