// Đọc ghi D1 cho tài khoản: thông tin user và provider của better-auth (bảng user, account của
// migrations/0002_auth.sql), hẹn xóa (account_deletions của 0006_account.sql), xóa thật và nhật ký xóa.
// better-auth lưu cột ngày dạng chuỗi ISO trên D1; đọc cả hai kiểu (chuỗi hoặc số) cho chắc.
import type { AuthProvider, LinkedProvider } from '@nxt/core';
import { onlineAccount } from '@nxt/data';

export const DAY_MS = 86_400_000;
export const AUTH_PROVIDERS: readonly AuthProvider[] = ['google', 'apple', 'zalo'];

export interface UserInfo {
  id: string;
  /** Cột user.isGuest của plugin khách (1 là tạo theo thiết bị). */
  guestFlag: boolean;
  createdAt: number;
}

export interface Deletion {
  userId: string;
  requestedAt: number;
  deleteAt: number;
}

/** Số ngày chờ trước khi xóa thật (online/account.json deleteDays, sàn 1). */
export function deleteDelayMs(): number {
  return Math.max(1, Math.floor(onlineAccount.deleteDays)) * DAY_MS;
}

export function toMs(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Date.parse(v);
    if (Number.isFinite(n)) return n;
    const k = Number(v);
    if (Number.isFinite(k)) return k;
  }
  return 0;
}

export async function getUser(db: D1Database, userId: string): Promise<UserInfo | null> {
  const row = await db
    .prepare('select "id", "isGuest", "createdAt" from "user" where "id" = ?1')
    .bind(userId)
    .first<{ id: string; isGuest: unknown; createdAt: unknown }>();
  if (!row) return null;
  return { id: row.id, guestFlag: Number(row.isGuest) === 1, createdAt: toMs(row.createdAt) };
}

/**
 * Provider OAuth đã gắn (dòng account của better-auth có providerId là google, apple, zalo). Bảng account không giữ email,
 * nên email, name chỉ có khi auth-providers lưu kèm; ở đây không đọc user.email vì tài khoản khách có email giả.
 */
export async function getProviders(db: D1Database, userId: string): Promise<LinkedProvider[]> {
  const { results } = await db
    .prepare('select "providerId", "createdAt" from "account" where "userId" = ?1 order by "createdAt"')
    .bind(userId)
    .all<{ providerId: string; createdAt: unknown }>();
  const out: LinkedProvider[] = [];
  for (const r of results ?? []) {
    if ((AUTH_PROVIDERS as readonly string[]).includes(r.providerId)) {
      out.push({ provider: r.providerId as AuthProvider, linkedAt: toMs(r.createdAt) });
    }
  }
  return out;
}

export async function getDeletion(db: D1Database, userId: string): Promise<Deletion | null> {
  return db
    .prepare('select "userId", "requestedAt", "deleteAt" from "account_deletions" where "userId" = ?1')
    .bind(userId)
    .first<Deletion>();
}

/** Hẹn xóa; đã hẹn thì giữ nguyên hạn cũ. Trả dòng hiện có sau khi ghi. */
export async function scheduleDeletion(db: D1Database, userId: string, now: number): Promise<Deletion> {
  await db
    .prepare('insert into "account_deletions" ("userId", "requestedAt", "deleteAt") values (?1, ?2, ?3) on conflict ("userId") do nothing')
    .bind(userId, now, now + deleteDelayMs())
    .run();
  const row = await getDeletion(db, userId);
  if (!row) throw new Error('Không ghi được hẹn xóa');
  return row;
}

/** Hủy hẹn xóa, trả true nếu có hẹn để hủy. */
export async function cancelDeletion(db: D1Database, userId: string): Promise<boolean> {
  const r = await db.prepare('delete from "account_deletions" where "userId" = ?1').bind(userId).run();
  return (r.meta.changes ?? 0) > 0;
}

/** Các hẹn đã tới hạn tại now, cũ trước. */
export async function dueDeletions(db: D1Database, now: number, limit: number): Promise<Deletion[]> {
  const { results } = await db
    .prepare('select "userId", "requestedAt", "deleteAt" from "account_deletions" where "deleteAt" <= ?1 order by "deleteAt" limit ?2')
    .bind(now, limit)
    .all<Deletion>();
  return results ?? [];
}

/**
 * Xóa thật mọi dữ liệu của user trong D1 trong một batch (một giao dịch): phiên, liên kết provider, thiết bị khách, user,
 * Dòng roles của mọi nhân vật (rồi đếm lại servers.role_count của các máy chủ đó) và user_legal; dòng hẹn xóa; rồi ghi
 * một dòng nhật ký không có định danh. Xóa tường minh từng bảng, không dựa vào on delete cascade.
 * Chỉ xóa khi dòng hẹn vẫn còn và đã tới hạn (người chơi hủy ngay trước đó thì không xóa gì), trả false khi đó.
 */
export async function purgeUser(
  db: D1Database,
  d: Deletion,
  now: number,
  wasGuest: boolean,
  providers: AuthProvider[],
  serverIds: readonly string[] = []
): Promise<boolean> {
  const cond = 'exists (select 1 from "account_deletions" where "userId" = ?1 and "deleteAt" <= ?2)';
  const res = await db.batch([
    db.prepare(`insert into "account_deletion_log" ("requestedAt", "deletedAt", "wasGuest", "providers") select ?3, ?2, ?4, ?5 where ${cond}`)
      .bind(d.userId, now, d.requestedAt, wasGuest ? 1 : 0, providers.join(',')),
    db.prepare(`delete from "session" where "userId" = ?1 and ${cond}`).bind(d.userId, now),
    db.prepare(`delete from "account" where "userId" = ?1 and ${cond}`).bind(d.userId, now),
    db.prepare(`delete from "guest_device" where "userId" = ?1 and ${cond}`).bind(d.userId, now),
    db.prepare(`delete from "user" where "id" = ?1 and ${cond}`).bind(d.userId, now),
    db.prepare(`delete from "user_legal" where "user_id" = ?1 and ${cond}`).bind(d.userId, now),
    db.prepare(`delete from "roles" where ("user_id" = ?1 or "role_id" = ?1) and ${cond}`).bind(d.userId, now),
    ...[...new Set(serverIds)].map(sid => db.prepare(
      `update "servers" set "role_count" = (select count(*) from "roles" where "server_id" = ?3) where "id" = ?3 and ${cond}`
    ).bind(d.userId, now, sid)),
    db.prepare('delete from "account_deletions" where "userId" = ?1 and "deleteAt" <= ?2').bind(d.userId, now)
  ]);
  return (res[0]?.meta.changes ?? 0) > 0;
}
