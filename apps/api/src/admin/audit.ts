// Nhật ký admin (bảng admin_audit, migrations/0005_admin.sql). Mọi route ghi của /v1/admin/* gọi writeAudit sau khi làm xong.
import type { AdminAuditRow } from '@nxt/core';
import { onlineAdmin } from '@nxt/data';
import { hasColumn } from './server-filter';

const DETAIL_MAX = 2000;

/** Tùy chọn của writeAudit. serverId: máy chủ của thao tác (cột admin_audit.server_id), rỗng là việc chung. */
export interface AuditOpts {
  now?: number;
  serverId?: string;
}

/** opts là số thì là now (chữ ký cũ). */
export async function writeAudit(db: D1Database, actor: string, action: string, target: string, detail: unknown, opts: number | AuditOpts = {}): Promise<void> {
  const now = typeof opts === 'number' ? opts : (opts.now ?? Date.now());
  const serverId = typeof opts === 'number' ? '' : (opts.serverId ?? '');
  let text = typeof detail === 'string' ? detail : JSON.stringify(detail ?? '');
  if (text.length > DETAIL_MAX) text = `${text.slice(0, DETAIL_MAX)}...`;
  // Việc chung giữ câu cũ (chạy cả trên D1 chưa có migration 0020).
  const res = serverId
    ? await db.prepare('INSERT INTO admin_audit (at, actor, action, target, detail, server_id) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(now, actor, action, target, text, serverId).run()
    : await db.prepare('INSERT INTO admin_audit (at, actor, action, target, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(now, actor, action, target, text).run();
  const id = Number(res.meta.last_row_id ?? 0);
  // Dọn theo id (khóa chính) nên rẻ; chỉ làm mỗi 100 dòng.
  if (id > onlineAdmin.auditKeep && id % 100 === 0) {
    await db.prepare('DELETE FROM admin_audit WHERE id <= ?').bind(id - onlineAdmin.auditKeep).run();
  }
}

/**
 * Xóa nhật ký, trả số dòng đã xóa. Route ghi lại một dòng audit_clear ngay sau đó để còn dấu ai đã xóa. before > 0: chỉ xóa dòng
 * cũ hơn mốc đó (production giữ AUDIT_KEEP_DAYS ngày gần nhất).
 */
export async function clearAudit(db: D1Database, before = 0): Promise<number> {
  const res = before > 0
    ? await db.prepare('DELETE FROM admin_audit WHERE at < ?1').bind(before).run()
    : await db.prepare('DELETE FROM admin_audit').run();
  return Number(res.meta.changes ?? 0);
}

/** serverId khác rỗng: chỉ dòng của máy chủ đó (bộ chọn máy chủ của admin). */
export async function listAudit(db: D1Database, limit: number, action?: string, serverId?: string): Promise<AdminAuditRow[]> {
  const n = Math.min(500, Math.max(1, Math.floor(limit) || 100));
  const withServer = await hasColumn(db, 'admin_audit', 'server_id');
  const where: string[] = [];
  const args: unknown[] = [];
  if (action) {
    where.push(`action = ?${args.length + 1}`);
    args.push(action);
  }
  if (serverId) {
    if (!withServer) return [];
    where.push(`server_id = ?${args.length + 1}`);
    args.push(serverId);
  }
  args.push(n);
  const sql = `SELECT id, at, actor, action, target, detail${withServer ? ', server_id' : ''} FROM admin_audit${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?${args.length}`;
  const { results } = await db.prepare(sql).bind(...args).all<AdminAuditRow & { server_id?: string }>();
  return results.map(r => ({
    id: Number(r.id), at: Number(r.at), actor: r.actor, action: r.action, target: r.target, detail: r.detail,
    ...(r.server_id ? { serverId: r.server_id } : {})
  }));
}
