// Gộp bậc thang Đấu trường cụm nguồn vào cụm đích (bước 5). Hàm đồng bộ trên SQLite của
// ArenaLadder (bảng của ladder-core.ts: ladder_seats, ladder_players, ladder_daily, ladder_season, ladder_locks, ladder_meta);
// ArenaLadder.mergeExport, mergeStage, mergeCommit gọi các hàm ở đây. Tách khỏi ladder-core.ts để không đụng lõi bậc thang.
// Luật đã chọn:
//   - Chỉ người (không phải bot) của cụm nguồn được chuyển; 1.000 ghế bot của cụm nguồn bỏ (ghế bot dư coi như đẩy xuống cuối rồi
//     cắt, vì mỗi cụm chỉ giữ đúng một bộ bot `b:<ghế gốc>`). Bot của cụm đích giữ nguyên id.
//   - Xếp xen theo hạng hiện tại: mọi ghế cụm đích (người và bot) và mọi người cụm nguồn xếp theo hạng cũ tăng dần, cùng hạng thì
//     cụm đích đứng trước; rồi đánh số lại 1..N liền mạch.
//   - Hồ sơ người nguồn chép nguyên (đội phòng thủ, Linh Thú, kỷ lục best của cụm cũ), tên đổi theo bảng đổi tên khi gộp.
//   - Ảnh chụp hạng 21:00 (ladder_daily) và hết mùa (ladder_season) giữ theo người (chép dòng của người nguồn, không đè dòng có sẵn).
//   - Khóa cặp đang mở (ladder_locks) của cụm đích bỏ hết vì hạng đã đổi (khóa sống 10 phút, máy chủ đang Bảo trì).
// Chuyển theo lô: mergeExport trang người nguồn theo hạng; mergeStage ghi vào bảng tạm ladder_merge_in của cụm đích (khóa theo id
// nên gửi lại một trang vô hại); mergeCommit xếp xen trong một giao dịch, ghi mốc merged:<mergeId> nên gọi lại không làm hai lần.

type Row = Record<string, SqlStorageValue>;

export interface LadderMergeRow {
  /** Hạng ở cụm nguồn. */
  rank: number;
  id: string;
  /** Dòng ladder_players (mọi cột). */
  player: Row;
  daily: { day: string; rank: number }[];
  season: { season: number; rank: number }[];
}

export interface LadderExportPage {
  rows: LadderMergeRow[];
  /** Hạng cuối của trang (con trỏ cho trang sau). */
  last: number;
  done: boolean;
}

export interface LadderCommitResult {
  /** Đã gộp từ trước (cùng mergeId). */
  dup: boolean;
  added: number;
  seats: number;
}

const STAGE = 'ladder_merge_in';
const BOT_LIKE = 'b:%';

function stageTable(sql: SqlStorage): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS ${STAGE} (id TEXT PRIMARY KEY, job TEXT NOT NULL, src_rank INTEGER NOT NULL, player TEXT NOT NULL,
    daily TEXT NOT NULL, season TEXT NOT NULL)`);
}

/** Một trang người (không phải bot) của bậc thang nguồn có hạng lớn hơn afterRank. */
export function ladderExport(sql: SqlStorage, afterRank: number, limit: number): LadderExportPage {
  const n = Math.max(1, Math.min(1000, Math.floor(limit) || 1));
  const seats = sql.exec<{ rank: number; id: string }>(
    'SELECT rank, id FROM ladder_seats WHERE rank > ? AND id NOT LIKE ? ORDER BY rank LIMIT ?', Math.max(0, Math.floor(afterRank) || 0), BOT_LIKE, n
  ).toArray();
  const rows: LadderMergeRow[] = [];
  for (const s of seats) {
    const player = sql.exec<Row>('SELECT * FROM ladder_players WHERE id = ?', s.id).toArray()[0];
    if (!player) continue;
    const daily = sql.exec<{ day: string; rank: number }>('SELECT day, rank FROM ladder_daily WHERE player_id = ?', s.id).toArray()
      .map(r => ({ day: r.day, rank: r.rank }));
    const season = sql.exec<{ season: number; rank: number }>('SELECT season, rank FROM ladder_season WHERE player_id = ?', s.id).toArray()
      .map(r => ({ season: r.season, rank: r.rank }));
    rows.push({ rank: s.rank, id: s.id, player: { ...player }, daily, season });
  }
  const last = seats.length ? seats[seats.length - 1]!.rank : afterRank;
  return { rows, last, done: seats.length < n };
}

/** Ghi một trang vào bảng tạm của bậc thang đích. Trả số dòng đã ghi. */
export function ladderStage(sql: SqlStorage, mergeId: string, rows: readonly LadderMergeRow[]): number {
  stageTable(sql);
  let n = 0;
  for (const r of rows ?? []) {
    if (!r || typeof r.id !== 'string' || !r.id || r.id.startsWith('b:') || !Number.isFinite(r.rank)) continue;
    sql.exec(`INSERT OR REPLACE INTO ${STAGE} (id, job, src_rank, player, daily, season) VALUES (?, ?, ?, ?, ?, ?)`,
      r.id, mergeId, Math.floor(r.rank), JSON.stringify(r.player ?? {}), JSON.stringify(r.daily ?? []), JSON.stringify(r.season ?? []));
    n++;
  }
  return n;
}

/** Thứ tự xếp xen: a là ghế đích, b là người nguồn, cùng hạng thì đích trước. Hàm thuần (test). */
export function interleave<A extends { rank: number }, B extends { rank: number }>(a: readonly A[], b: readonly B[]): (A | B)[] {
  const out: (A | B)[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && a[i]!.rank <= b[j]!.rank)) out.push(a[i++]!);
    else out.push(b[j++]!);
  }
  return out;
}

/**
 * Xếp xen người đã ghi tạm vào bậc thang đích (một giao dịch qua tx). renames: tên mới theo playerId (nhân vật nguồn bị đổi tên khi
 * gộp). Gọi lại cùng mergeId thì dup.
 */
export function ladderCommit(sql: SqlStorage, tx: <T>(fn: () => T) => T, mergeId: string, renames: Record<string, string>): LadderCommitResult {
  stageTable(sql);
  const mark = `merged:${mergeId}`;
  const seatsNow = () => sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM ladder_seats').one().n;
  if (sql.exec('SELECT 1 FROM ladder_meta WHERE k = ?', mark).toArray().length) return { dup: true, added: 0, seats: seatsNow() };
  const cols = new Set(sql.exec('SELECT * FROM ladder_players LIMIT 0').columnNames);
  return tx(() => {
    const dest = sql.exec<{ rank: number; id: string }>('SELECT rank, id FROM ladder_seats ORDER BY rank').toArray().map(r => ({ rank: r.rank, id: r.id }));
    const have = new Set(dest.map(d => d.id));
    const staged = sql.exec<{ id: string; src_rank: number; player: string; daily: string; season: string }>(
      `SELECT id, src_rank, player, daily, season FROM ${STAGE} WHERE job = ? ORDER BY src_rank`, mergeId
    ).toArray().filter(r => !have.has(r.id));
    const src = staged.map(r => ({ rank: r.src_rank, id: r.id }));
    const order = interleave(dest, src);
    sql.exec('DELETE FROM ladder_seats');
    order.forEach((s, i) => sql.exec('INSERT INTO ladder_seats (rank, id) VALUES (?, ?)', i + 1, s.id));
    for (const r of staged) {
      let player: Row = {};
      try { player = JSON.parse(r.player) as Row; } catch { player = {}; }
      player['id'] = r.id;
      const newName = renames[r.id];
      if (newName) player['name'] = newName;
      const keys = Object.keys(player).filter(k => cols.has(k) && /^[a-z_]+$/.test(k));
      if (!keys.includes('name') || !keys.includes('team')) continue;
      sql.exec(`INSERT OR REPLACE INTO ladder_players (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map(k => player[k] ?? null));
      for (const d of parseList<{ day: string; rank: number }>(r.daily)) {
        sql.exec('INSERT OR IGNORE INTO ladder_daily (day, player_id, rank) VALUES (?, ?, ?)', d.day, r.id, d.rank);
      }
      for (const s of parseList<{ season: number; rank: number }>(r.season)) {
        sql.exec('INSERT OR IGNORE INTO ladder_season (season, player_id, rank) VALUES (?, ?, ?)', s.season, r.id, s.rank);
      }
    }
    // Người có ghế mà không có hồ sơ (dòng hỏng): bỏ ghế rồi dồn hạng.
    const orphan = sql.exec<{ id: string }>(`SELECT s.id FROM ladder_seats s LEFT JOIN ladder_players p ON p.id = s.id
      WHERE s.id NOT LIKE ? AND p.id IS NULL`, BOT_LIKE).toArray();
    if (orphan.length) {
      for (const o of orphan) sql.exec('DELETE FROM ladder_seats WHERE id = ?', o.id);
      const rows = sql.exec<{ rank: number }>('SELECT rank FROM ladder_seats ORDER BY rank').toArray();
      rows.forEach((x, i) => { if (x.rank !== i + 1) sql.exec('UPDATE ladder_seats SET rank = ? WHERE rank = ?', i + 1, x.rank); });
    }
    sql.exec('DELETE FROM ladder_locks');
    sql.exec(`DELETE FROM ${STAGE} WHERE job = ?`, mergeId);
    sql.exec('INSERT OR REPLACE INTO ladder_meta (k, v) VALUES (?, ?)', mark, '1');
    return { dup: false, added: staged.length - orphan.length, seats: seatsNow() };
  });
}

function parseList<T>(raw: string): T[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}
