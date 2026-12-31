// Bộ chọn máy chủ của admin. Các route admin nhận query `server=<id>` (rỗng hay thiếu là mọi máy
// chủ) và lọc khi dữ liệu biết máy chủ: bảng roles (role_id, server_id), admin_audit.server_id, cột server_id mà các task khác thêm.
// Nhân vật không có dòng roles (người chơi ảo cũ, dev_<x>) tính là của Alpha, giống servers/registry.ts roleServer.
import type { Context } from 'hono';
import { ALPHA_SERVER_ID } from '@nxt/core';
import type { AppEnv } from '../env';
import { WORLD_ID_RE } from '../names';
import { bad } from './validate';

/** Đọc query server; sai khuôn id máy chủ thì 400. Rỗng là mọi máy chủ. */
export function serverQuery(c: Context<AppEnv>): string {
  const s = (c.req.query('server') ?? '').trim();
  if (!s) return '';
  if (!WORLD_ID_RE.test(s)) bad('server phải là id máy chủ (chữ thường, số, gạch dưới, tối đa 16 ký tự)');
  return s;
}

/**
 * Mệnh đề SQL: cột id người chơi `col` thuộc máy chủ ở tham số `p` (ví dụ '?2'). Không có dòng roles thì coi là Alpha.
 * Dùng được cho mọi bảng có player_id mà chưa có cột server_id riêng.
 */
export function playerInServerSql(col: string, p: string): string {
  return `(${col} IN (SELECT role_id FROM roles WHERE server_id = ${p}) OR (${p} = '${ALPHA_SERVER_ID}' AND NOT EXISTS (SELECT 1 FROM roles WHERE role_id = ${col})))`;
}

const known = new Set<string>();

/** Bảng có cột này không (PRAGMA table_info). Chỉ nhớ kết quả có, để migration chạy sau vẫn được nhận ra. */
export async function hasColumn(db: D1Database, table: string, column: string): Promise<boolean> {
  const key = `${table}.${column}`;
  if (known.has(key)) return true;
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) return false;
  try {
    const { results } = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    if (results.some(r => r.name === column)) {
      known.add(key);
      return true;
    }
  } catch {
    /* bảng chưa có */
  }
  return false;
}
