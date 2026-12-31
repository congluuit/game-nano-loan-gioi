// PlayerStore trên SQLite storage của Durable Object (ctx.storage.sql). Hai bảng:
//   player_state: một dòng (id = 1) giữ PlayerState dạng JSON;
//   player_cmds: phản hồi của CMD_MEMORY cmdId gần nhất (seq tăng dần, dọn dòng cũ sau mỗi lần ghi).
// Mọi lệnh exec đồng bộ; các lần ghi trong cùng một lệnh không xen await nên được gộp và ghi bền cùng lúc (write coalescing).
import { CMD_MEMORY } from './player-core';
import type { PlayerStore, StoredCmd } from './player-core';

export class SqlStore implements PlayerStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS player_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS player_cmds (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      cmd_id TEXT NOT NULL UNIQUE,
      rec TEXT NOT NULL,
      at INTEGER NOT NULL
    )`);
  }

  loadState(): string | null {
    const rows = this.sql.exec<{ json: string }>('SELECT json FROM player_state WHERE id = 1').toArray();
    return rows[0]?.json ?? null;
  }

  saveState(json: string, now: number): void {
    this.sql.exec(
      'INSERT INTO player_state (id, json, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at',
      json, now
    );
  }

  findCmd(cmdId: string): StoredCmd | null {
    const rows = this.sql.exec<{ rec: string }>('SELECT rec FROM player_cmds WHERE cmd_id = ?', cmdId).toArray();
    return rows[0] ? (JSON.parse(rows[0].rec) as StoredCmd) : null;
  }

  saveCmd(cmdId: string, rec: StoredCmd, now: number): void {
    this.sql.exec('INSERT OR REPLACE INTO player_cmds (cmd_id, rec, at) VALUES (?, ?, ?)', cmdId, JSON.stringify(rec), now);
    this.sql.exec('DELETE FROM player_cmds WHERE seq <= (SELECT MAX(seq) FROM player_cmds) - ?', CMD_MEMORY);
  }
}
