// BoardStore trên SQLite storage của SeasonLeaderboard (ctx.storage.sql). Hai bảng:
//   board_rows: một dòng mỗi người trong bảng (json là BoardRow, score và at để soát tay);
//   board_meta: khóa, giá trị (BoardMeta từng trường, cùng board, period của instance vì ctx.id.name không có trong alarm()).
// Mọi lệnh exec đồng bộ; các lần ghi trong cùng một RPC không xen await nên được gộp và ghi bền cùng lúc.
import type { BoardMeta, BoardRow, BoardStore } from './board-core';

export class SqlBoardStore implements BoardStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS board_rows (
      player_id TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      score REAL NOT NULL,
      at INTEGER NOT NULL
    )`);
    sql.exec('CREATE TABLE IF NOT EXISTS board_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }

  loadRows(): BoardRow[] {
    return this.sql.exec<{ json: string }>('SELECT json FROM board_rows').toArray().map(r => JSON.parse(r.json) as BoardRow);
  }

  saveRow(row: BoardRow): void {
    this.sql.exec(
      'INSERT INTO board_rows (player_id, json, score, at) VALUES (?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET json = excluded.json, score = excluded.score, at = excluded.at',
      row.playerId, JSON.stringify(row), row.score, row.at
    );
  }

  deleteRow(playerId: string): void {
    this.sql.exec('DELETE FROM board_rows WHERE player_id = ?', playerId);
  }

  loadMeta(): Partial<BoardMeta> {
    const m = this.readMeta();
    const num = (k: string) => (m[k] !== undefined ? Number(m[k]) : undefined);
    const out: Partial<BoardMeta> = {};
    for (const k of ['updatedAt', 'closedAt', 'settledAt', 'snapshotAt'] as const) {
      const v = num(k);
      if (v !== undefined && Number.isFinite(v)) out[k] = v;
    }
    if (m['dirty'] !== undefined) out.dirty = m['dirty'] === '1';
    return out;
  }

  saveMeta(meta: BoardMeta): void {
    this.put('updatedAt', String(meta.updatedAt));
    this.put('closedAt', String(meta.closedAt));
    this.put('settledAt', String(meta.settledAt));
    this.put('snapshotAt', String(meta.snapshotAt));
    this.put('dirty', meta.dirty ? '1' : '0');
  }

  /** Tên instance `<board>:<period>` đã ghi (alarm() không đọc được ctx.id.name). */
  loadName(): string | null {
    return this.readMeta()['name'] ?? null;
  }

  saveName(name: string): void {
    this.put('name', name);
  }

  private readMeta(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const r of this.sql.exec<{ key: string; value: string }>('SELECT key, value FROM board_meta').toArray()) out[r.key] = r.value;
    return out;
  }

  private put(key: string, value: string): void {
    this.sql.exec('INSERT INTO board_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  }
}
