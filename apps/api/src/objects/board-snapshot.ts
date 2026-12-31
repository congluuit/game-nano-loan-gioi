// Chụp bảng xếp hạng sang D1 (migration 0003_board_snapshots.sql). Mỗi lần chụp thay trọn ảnh của (board, period) trong một
// batch (xóa rồi chèn, nguyên tử): board_snapshots giữ từng hạng, board_periods giữ số người, lúc đổi, lúc chốt, lúc chụp.
// Khóa có thêm world_id (cụm của bảng, Alpha là ''), migration 0021_world.sql.
// Chèn bằng json_each theo lô SNAPSHOT_CHUNK dòng để mỗi câu chỉ có vài tham số (D1 giới hạn số tham số mỗi câu).
// Không code nào đọc board_snapshots (chỉ gộp, xóa máy chủ xóa nó), nên từng hạng chỉ chụp khi kỳ đã
// chốt (info.closedAt khác 0). Kỳ đang mở chỉ ghi dòng board_periods (một dòng): gộp máy chủ đọc nó để chặn kỳ cũ chưa chốt, xóa
// máy chủ đọc nó để dò tên DO bảng. Trước đây mỗi lần alarm xóa rồi chèn tới onlineBoards.size dòng cho mọi bảng có thay đổi.
import type { BoardEntry } from '@nxt/core';

const SNAPSHOT_CHUNK = 250;

export interface SnapshotInfo {
  updatedAt: number;
  closedAt: number;
  takenAt: number;
}

export async function writeSnapshot(
  db: D1Database, board: string, period: string, entries: readonly BoardEntry[], info: SnapshotInfo, worldId = ''
): Promise<void> {
  const stmts: D1PreparedStatement[] = [];
  const ranks = info.closedAt > 0;
  if (ranks) stmts.push(db.prepare('DELETE FROM board_snapshots WHERE world_id = ?3 AND board = ?1 AND period = ?2').bind(board, period, worldId));
  for (let i = 0; ranks && i < entries.length; i += SNAPSHOT_CHUNK) {
    const rows = entries.slice(i, i + SNAPSHOT_CHUNK).map(e => ({
      rank: e.rank, playerId: e.playerId, name: e.name, score: e.score, power: e.power ?? null, at: e.at
    }));
    stmts.push(db.prepare(
      `INSERT INTO board_snapshots (world_id, board, period, rank, player_id, name, score, power, at, taken_at)
       SELECT ?5, ?1, ?2, json_extract(value, '$.rank'), json_extract(value, '$.playerId'), json_extract(value, '$.name'),
              json_extract(value, '$.score'), json_extract(value, '$.power'), json_extract(value, '$.at'), ?3
       FROM json_each(?4)`
    ).bind(board, period, info.takenAt, JSON.stringify(rows), worldId));
  }
  stmts.push(db.prepare(
    `INSERT INTO board_periods (world_id, board, period, count, updated_at, closed_at, taken_at) VALUES (?7, ?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(world_id, board, period) DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at,
       closed_at = excluded.closed_at, taken_at = excluded.taken_at`
  ).bind(board, period, entries.length, info.updatedAt, info.closedAt || null, info.takenAt, worldId));
  await db.batch(stmts);
}
