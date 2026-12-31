// Ghép: xóa mức nhân vật (máy chủ đã gộp) gỡ nhân vật khỏi Giải Đỉnh Cao và Bang chiến của cụm, để không thư thưởng nào gửi
// tới id đã xóa (thư dựng lại PlayerActor). Chạy lõi SQL thật (SummitCore, HubCore, WarCore) trên node:sqlite qua lớp giả SqlStorage.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { SummitCore } from '../src/summit/core';
import { HubCore } from '../src/guildwar/hub-core';
import { WarCore } from '../src/guildwar/war-core';
import { forgetWarRows } from '../src/guildwar/forget';

const require = createRequire(import.meta.url);

interface Db {
  prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[]; run(...b: unknown[]): { changes: number | bigint } };
}

/** SqlStorage tối thiểu đủ cho các lõi: exec trả toArray, one, rowsWritten, columnNames. */
function sqlStorage(): { sql: SqlStorage; db: Db } {
  const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (p: string) => Db };
  const db = new DatabaseSync(':memory:');
  const exec = (q: string, ...b: unknown[]) => {
    const st = db.prepare(q);
    const read = /^\s*(select|pragma|with)/i.test(q);
    const rows = read ? st.all(...b) : [];
    const written = read ? 0 : Number(st.run(...b).changes);
    const table = /from\s+([A-Za-z0-9_]+)/i.exec(q)?.[1];
    const columnNames = read && table ? db.prepare(`PRAGMA table_info("${table}")`).all().map(r => String(r['name'])) : [];
    return { toArray: () => rows, one: () => rows[0], rowsWritten: written, columnNames, [Symbol.iterator]: () => rows[Symbol.iterator]() };
  };
  return { sql: { exec } as unknown as SqlStorage, db };
}

const count = (db: Db, q: string, ...b: unknown[]) => Number(db.prepare(q).all(...b)[0]!['n']);

describe('gỡ nhân vật đã xóa', () => {
  it('Giải Đỉnh Cao: suất thành bot giữ đội, bỏ dự đoán và thư chờ; người khác giữ nguyên', () => {
    const { sql, db } = sqlStorage();
    const core = new SummitCore(sql);
    const entrant = (seed: number, id: string) => JSON.stringify({ seed, playerId: id, name: id, power: 100, team: [] });
    db.prepare('INSERT INTO sm_entrants (seed, player_id, json) VALUES (?, ?, ?)').run(0, 'r_gone', entrant(0, 'r_gone'));
    db.prepare('INSERT INTO sm_entrants (seed, player_id, json) VALUES (?, ?, ?)').run(1, 'r_stay', entrant(1, 'r_stay'));
    db.prepare('INSERT INTO sm_preds (player_id, match_id, pick, amount, at) VALUES (?, ?, ?, ?, ?)').run('r_gone', 'm1', 0, 10, 1);
    db.prepare('INSERT INTO sm_preds (player_id, match_id, pick, amount, at) VALUES (?, ?, ?, ?, ?)').run('r_stay', 'm1', 1, 10, 1);
    db.prepare('INSERT INTO sm_mail (player_id, mail_id, mail, due_at) VALUES (?, ?, ?, ?)').run('r_gone', 'x', '{}', 1);
    expect(core.forget(['r_gone'])).toBe(3);
    const rows = db.prepare('SELECT seed, player_id, json FROM sm_entrants ORDER BY seed').all();
    expect(rows[0]!['player_id']).toBeNull();
    expect(JSON.parse(String(rows[0]!['json']))).toMatchObject({ seed: 0, bot: true, name: 'r_gone' });
    expect(JSON.parse(String(rows[0]!['json'])).playerId).toBeUndefined();
    expect(rows[1]!['player_id']).toBe('r_stay');
    expect(count(db, "SELECT COUNT(*) AS n FROM sm_preds WHERE player_id = 'r_gone'")).toBe(0);
    expect(count(db, "SELECT COUNT(*) AS n FROM sm_preds WHERE player_id = 'r_stay'")).toBe(1);
    expect(count(db, 'SELECT COUNT(*) AS n FROM sm_mail')).toBe(0);
    expect(core.forget([])).toBe(0);
  });

  it('Bang chiến: hub bỏ ảnh chụp và thư chờ, cặp đấu bỏ đóng góp, lượt, phiên; ô phòng thủ giữ', () => {
    const hub = sqlStorage();
    const hc = new HubCore(hub.sql);
    for (const id of ['r_gone', 'r_stay']) {
      hub.db.prepare("INSERT INTO gw_snap (week, gen, guild_id, player_id, name, power, team) VALUES ('w', 0, 'g', ?, ?, 1, '[]')").run(id, id);
      hub.db.prepare("INSERT INTO gw_mail (player_id, mail_id, mail, next_at) VALUES (?, 'm', '{}', 1)").run(id);
    }
    expect(hc.forget(['r_gone'])).toBe(2);
    expect(count(hub.db, 'SELECT COUNT(*) AS n FROM gw_snap')).toBe(1);
    expect(count(hub.db, "SELECT COUNT(*) AS n FROM gw_mail WHERE player_id = 'r_stay'")).toBe(1);

    const war = sqlStorage();
    new WarCore(war.sql);
    const cols = (t: string) => war.db.prepare(`PRAGMA table_info("${t}")`).all();
    // Chèn tối thiểu theo cột bắt buộc của từng bảng (giá trị mặc định cho cột còn lại).
    const insert = (t: string, playerId: string) => {
      const c = cols(t).filter(r => r['name'] === 'player_id' || (Number(r['notnull']) === 1 && r['dflt_value'] === null));
      const names = c.map(r => String(r['name']));
      const vals = names.map(n => (n === 'player_id' ? playerId : n === 'token' || n === 'id' ? `${t}_${playerId}` : String(r0(n))));
      war.db.prepare(`INSERT INTO ${t} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...vals);
    };
    const r0 = (n: string) => (/(at|used|gate|ord|stars|power|attacks)$/.test(n) ? 1 : 'x');
    for (const id of ['r_gone', 'r_stay']) for (const t of ['w_contrib', 'w_att', 'w_res', 'w_cell']) insert(t, id);
    expect(forgetWarRows(war.sql, ['r_gone'])).toBe(3);
    for (const t of ['w_contrib', 'w_att', 'w_res']) {
      expect(count(war.db, `SELECT COUNT(*) AS n FROM ${t} WHERE player_id = 'r_gone'`), t).toBe(0);
      expect(count(war.db, `SELECT COUNT(*) AS n FROM ${t} WHERE player_id = 'r_stay'`), t).toBe(1);
    }
    expect(count(war.db, "SELECT COUNT(*) AS n FROM w_cell WHERE player_id = 'r_gone'")).toBe(1);
  });
});
