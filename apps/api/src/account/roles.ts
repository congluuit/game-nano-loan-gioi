// Tài khoản và nhân vật trên D1. Bảng roles do servers/** ghi (migration 0020);
// file này chỉ đọc và xóa phục vụ tài khoản: chủ của nhân vật, mọi nhân vật của tài khoản, nhân vật đầu tiên, máy chủ của nhân vật.
// Nhân vật cũ trước đây có role_id = user.id (máy chủ alpha). Id không có dòng roles (dev_*, nhân vật cũ chưa ghi) coi như
// nhân vật cũ ở Alpha: chủ là chính nó.
import { ALPHA_SERVER_ID } from '@nxt/core';

/**
 * Biểu thức SQL máy chủ của nhân vật ở tham số `param` (ví dụ `?2`), dùng trong INSERT để ghi cột server_id của bảng theo nhân vật
 * mà không cần đọc trước. Không có dòng roles thì alpha.
 */
export function roleServerSql(param: string): string {
  return `COALESCE((SELECT server_id FROM roles WHERE role_id = ${param}), '${ALPHA_SERVER_ID}')`;
}

/** Tài khoản sở hữu nhân vật (roles.user_id); không có dòng roles thì chính roleId (nhân vật cũ). */
export async function roleOwner(db: D1Database, roleId: string): Promise<string> {
  const row = await db.prepare('SELECT user_id FROM roles WHERE role_id = ?1').bind(roleId).first<{ user_id: string }>();
  return row?.user_id || roleId;
}

export interface AccountRole {
  roleId: string;
  serverId: string;
}

/**
 * Mọi nhân vật của tài khoản (cũ trước), luôn kèm nhân vật cũ roleId = userId ở Alpha dù chưa có dòng roles (DO của nó có thể đã có
 * dữ liệu từ trước đây). Xóa tài khoản duyệt danh sách này.
 */
export async function accountRoles(db: D1Database, userId: string): Promise<AccountRole[]> {
  const { results } = await db.prepare('SELECT role_id, server_id FROM roles WHERE user_id = ?1 ORDER BY created_at, role_id')
    .bind(userId).all<{ role_id: string; server_id: string }>();
  const out = (results ?? []).map(r => ({ roleId: r.role_id, serverId: r.server_id }));
  if (!out.some(r => r.roleId === userId)) out.unshift({ roleId: userId, serverId: ALPHA_SERVER_ID });
  return out;
}

/**
 * Nhân vật được nhận save máy chuyển lên (POST /v1/account/import): nhân vật cũ roleId = userId, hoặc nhân vật tạo
 * đầu tiên của tài khoản (created_at nhỏ nhất).
 */
export async function importAllowed(db: D1Database, userId: string, roleId: string): Promise<boolean> {
  if (roleId === userId) return true;
  const first = await db.prepare('SELECT role_id FROM roles WHERE user_id = ?1 ORDER BY created_at, role_id LIMIT 1')
    .bind(userId).first<{ role_id: string }>();
  return first?.role_id === roleId;
}

/** Tuổi và điều khoản đã khai của tài khoản (bảng user_legal, migration 0020). Chưa khai thì 0. */
export interface UserLegal {
  birthYear: number;
  legalVersion: number;
  acceptedAt: number;
}

export async function getUserLegal(db: D1Database, userId: string): Promise<UserLegal> {
  const row = await db.prepare('SELECT birth_year, legal_version, accepted_at FROM user_legal WHERE user_id = ?1')
    .bind(userId).first<{ birth_year: number; legal_version: number; accepted_at: number }>();
  return { birthYear: Number(row?.birth_year ?? 0), legalVersion: Number(row?.legal_version ?? 0), acceptedAt: Number(row?.accepted_at ?? 0) };
}

/**
 * Ghi tuổi và bản điều khoản cho tài khoản. Năm sinh đã khai thì giữ (core cũng không cho đổi), bản điều khoản chỉ tăng.
 */
export async function putUserLegal(db: D1Database, userId: string, legal: UserLegal): Promise<void> {
  await db.prepare(
    `INSERT INTO user_legal (user_id, birth_year, legal_version, accepted_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (user_id) DO UPDATE SET
       birth_year = CASE WHEN user_legal.birth_year = 0 THEN excluded.birth_year ELSE user_legal.birth_year END,
       accepted_at = CASE WHEN excluded.legal_version > user_legal.legal_version THEN excluded.accepted_at ELSE user_legal.accepted_at END,
       legal_version = max(user_legal.legal_version, excluded.legal_version)`
  ).bind(userId, legal.birthYear, legal.legalVersion, legal.acceptedAt).run();
}
