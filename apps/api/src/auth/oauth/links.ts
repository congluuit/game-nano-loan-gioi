// Liên kết provider nằm ở bảng account của better-auth: providerId 'google' | 'apple' | 'zalo', accountId là sub ở provider,
// userId là playerId. Cột providerEmail, providerName (migrations/0007_oauth.sql) giữ email và tên để hiện ở màn Tài khoản;
// better-auth không khai hai cột này, chỉ file này đọc ghi bằng SQL. user.email vẫn là địa chỉ giả (better-auth bắt email
// duy nhất, một người có thể dùng cùng email cho Google và Apple). Chỉ mục duy nhất (providerId, accountId) và (userId, providerId): một tài khoản provider
// gắn tối đa một người chơi, mỗi người chơi gắn tối đa một tài khoản mỗi provider.
import type { AuthProvider, LinkedProvider } from '@nxt/core';
import { PROVIDERS } from './providers';
import type { Identity } from './providers';

interface AccountRow {
  userId: string;
  providerId: string;
  accountId: string;
  providerEmail: string | null;
  providerName: string | null;
  createdAt: unknown;
}

const PROVIDER_LIST = PROVIDERS.map(() => '?').join(', ');

function ms(v: unknown): number {
  const t = typeof v === 'number' ? v : Date.parse(String(v));
  return Number.isFinite(t) ? t : 0;
}

function toLinked(r: AccountRow): LinkedProvider {
  const out: LinkedProvider = { provider: r.providerId as AuthProvider, linkedAt: ms(r.createdAt) };
  if (r.providerEmail) out.email = r.providerEmail;
  if (r.providerName) out.name = r.providerName;
  return out;
}

export async function findLink(db: D1Database, provider: AuthProvider, sub: string): Promise<{ userId: string } | null> {
  return db
    .prepare('select "userId" from "account" where "providerId" = ? and "accountId" = ?')
    .bind(provider, sub)
    .first<{ userId: string }>();
}

export async function findUserLink(db: D1Database, userId: string, provider: AuthProvider): Promise<{ accountId: string } | null> {
  return db
    .prepare('select "accountId" from "account" where "userId" = ? and "providerId" = ?')
    .bind(userId, provider)
    .first<{ accountId: string }>();
}

/** Provider đã gắn với người chơi, theo thứ tự gắn. api-account (GET /v1/account) dùng hàm này. */
export async function listLinkedProviders(db: D1Database, userId: string): Promise<LinkedProvider[]> {
  const res = await db
    .prepare(
      `select "userId", "providerId", "accountId", "providerEmail", "providerName", "createdAt" from "account"
       where "userId" = ? and "providerId" in (${PROVIDER_LIST}) order by "createdAt"`,
    )
    .bind(userId, ...PROVIDERS)
    .all<AccountRow>();
  return (res.results ?? []).map(toLinked);
}

/** Ghi liên kết. Trả false khi vấp chỉ mục duy nhất (người khác vừa gắn, hoặc người chơi đã có provider này). */
export async function insertLink(db: D1Database, userId: string, provider: AuthProvider, id: Identity, now = Date.now()): Promise<boolean> {
  const at = new Date(now).toISOString();
  try {
    await db.batch([
      db
        .prepare(
          `insert into "account" ("id", "accountId", "providerId", "userId", "providerEmail", "providerName", "createdAt", "updatedAt")
           values (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), id.sub, provider, userId, id.email ?? null, id.name ?? null, at, at),
      db.prepare('update "user" set "isGuest" = 0, "updatedAt" = ? where "id" = ?').bind(at, userId),
    ]);
    return true;
  } catch (err) {
    if (/UNIQUE constraint failed/i.test(String((err as Error)?.message ?? err))) return false;
    throw err;
  }
}

/** Cập nhật email, tên khi người chơi đăng nhập lại (người dùng đổi tên ở provider). Thiếu thì giữ cũ. */
export async function touchLink(db: D1Database, provider: AuthProvider, id: Identity, now = Date.now()): Promise<void> {
  await db
    .prepare(
      `update "account" set "providerEmail" = coalesce(?, "providerEmail"), "providerName" = coalesce(?, "providerName"), "updatedAt" = ?
       where "providerId" = ? and "accountId" = ?`,
    )
    .bind(id.email ?? null, id.name ?? null, new Date(now).toISOString(), provider, id.sub)
    .run();
}

/** Gỡ liên kết. Không còn provider nào thì user.isGuest về 1 (chỉ còn đường đăng nhập bằng thiết bị). */
export async function deleteLink(db: D1Database, userId: string, provider: AuthProvider, now = Date.now()): Promise<void> {
  const at = new Date(now).toISOString();
  await db.batch([
    db.prepare('delete from "account" where "userId" = ? and "providerId" = ?').bind(userId, provider),
    db
      .prepare(
        `update "user" set "isGuest" = 1, "updatedAt" = ? where "id" = ?
         and not exists (select 1 from "account" where "userId" = ? and "providerId" in (${PROVIDER_LIST}, 'username'))`,
      )
      .bind(at, userId, userId, ...PROVIDERS),
  ]);
}

/** Số thiết bị khách còn trỏ vào người chơi (mỗi thiết bị là một đường đăng nhập không cần provider). */
export async function countDevices(db: D1Database, userId: string): Promise<number> {
  const row = await db.prepare('select count(*) as n from "guest_device" where "userId" = ?').bind(userId).first<{ n: number }>();
  return Number(row?.n ?? 0);
}
